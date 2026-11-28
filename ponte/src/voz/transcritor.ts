import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * A voz do chat: o Whisper rodando na própria ponte (transformers.js + ONNX Runtime no Node), sem conta e sem
 * mandar o áudio a lugar nenhum. A única rede é o download do modelo do Hugging Face, uma vez, para
 * `<pastaDeDados>/modelos/` (nunca no cofre nem no repositório).
 *
 * O modelo carrega no primeiro uso (preguiçoso), um carregamento por vez; as transcrições entram numa fila.
 */

export type EstadoDaVoz = "desligado" | "baixando" | "pronto" | "erro";

export interface SituacaoDaVoz {
  estado: EstadoDaVoz;
  /** 0–100, só em "baixando". */
  progresso?: number;
  modelo: string;
  /** O tamanho do download (ou do que já está na pasta), em MB. */
  tamanhoMB?: number;
  /** Os arquivos do modelo já estão na pasta: "preparar" só carrega, sem baixar. */
  baixado: boolean;
  /** Em "erro": a mensagem para o toast. */
  erro?: string;
}

export interface ResultadoDaTranscricao {
  texto: string;
  /** Tempo da transcrição (sem contar a carga do modelo). */
  ms: number;
}

/** `ctx.servicos.get("voz")`: para quem mais quiser transcrever (ex.: um anexo de áudio). */
export interface ServicoVoz {
  situacao(): SituacaoDaVoz;
  preparar(): Promise<void>;
  /** Amostras mono 16 kHz em −1…1. Carrega o modelo se preciso (e espera). */
  transcrever(amostras: Float32Array): Promise<ResultadoDaTranscricao>;
}

export type TiposDoModelo = string | Record<string, string>;

export interface Reconhecedor {
  reconhecer(amostras: Float32Array): Promise<string>;
  fechar?(): Promise<void> | void;
}

export type Carregador = (op: {
  modelo: string;
  dtype: TiposDoModelo;
  pasta: string;
  /** Os arquivos já estão na pasta: carregar sem nenhum acesso à rede. */
  soLocal: boolean;
  aoProgresso: (carregado: number, total: number) => void;
}) => Promise<Reconhecedor>;

/**
 * Os modelos conhecidos e o peso do download de cada um (os dois `.onnx` usados, conferidos no Hugging Face em
 * 28/11/2026, mais ~3 MB de tokenizador e configuração).
 *
 * O padrão é o `whisper-small` com codificador e decodificador em 8 bits (~250 MB): numa CPU de 16 núcleos, 5 s de
 * fala saem em ~2,3 s e 100 s em ~19 s, com pontuação e acentos. O codificador em fp32 (+260 MB) não melhorou o
 * texto nos testes; o `large-v3-turbo` em 4 bits (~760 MB) erra menos palavras, mas é ~1,5× mais lento e devolve
 * o texto sem pontuação; o `base` (~140 MB) é 3× mais rápido e erra bem mais.
 */
export const MODELOS: Record<string, { dtype: TiposDoModelo; tamanhoMB: number }> = {
  "onnx-community/whisper-base": { dtype: { encoder_model: "fp32", decoder_model_merged: "q8" }, tamanhoMB: 139 },
  "onnx-community/whisper-small": { dtype: { encoder_model: "q8", decoder_model_merged: "q8" }, tamanhoMB: 252 },
  "onnx-community/whisper-large-v3-turbo": { dtype: { encoder_model: "q4", decoder_model_merged: "q4" }, tamanhoMB: 762 },
};
export const MODELO_PADRAO = "onnx-community/whisper-small";

export function lerConfigDaVoz(env: NodeJS.ProcessEnv = process.env): { modelo: string; dtype: TiposDoModelo; tamanhoMB?: number } {
  const modelo = env.LIFEOS_VOZ_MODELO?.trim() || MODELO_PADRAO;
  const conhecido = MODELOS[modelo];
  let dtype: TiposDoModelo = conhecido?.dtype ?? { encoder_model: "q8", decoder_model_merged: "q8" };
  const bruto = env.LIFEOS_VOZ_DTYPE?.trim();
  if (bruto) dtype = bruto.startsWith("{") ? (JSON.parse(bruto) as Record<string, string>) : bruto;
  return { modelo, dtype, tamanhoMB: conhecido?.tamanhoMB };
}

/** O carregador de verdade. O import é dinâmico: o ONNX Runtime só entra na memória no primeiro uso da voz. */
export const carregarWhisper: Carregador = async ({ modelo, dtype, pasta, soLocal, aoProgresso }) => {
  const { pipeline, env } = await import("@huggingface/transformers");
  // O cache do transformers.js guarda em `<pasta>/<dono>/<modelo>/…`, o mesmo formato de uma pasta de modelos
  // locais: com o modelo já baixado, ele é lido como local e a rede fica desligada. Nunca em node_modules.
  env.cacheDir = pasta;
  env.localModelPath = pasta;
  env.allowLocalModels = soLocal;
  env.allowRemoteModels = !soLocal;
  // O progresso é somado aqui, arquivo por arquivo. O `progress_total` do transformers.js 4.3.2 conta no total um
  // arquivo que não baixa (o codificador fp32, quando o dtype é por sessão) e para em ~41%. E ele faz HEAD de cada
  // arquivo no Hugging Face para estimar o total; por isso, com o modelo já na pasta, nem passamos o callback.
  const arquivos = new Map<string, { carregado: number; total: number }>();
  const asr = (await pipeline("automatic-speech-recognition", modelo, {
    // os tipos do transformers.js listam só os nomes conhecidos; aqui o dtype vem da configuração
    dtype: dtype as never,
    device: "cpu",
    cache_dir: pasta,
    ...(soLocal
      ? {}
      : {
          progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
            if (p.status !== "progress" || !p.file || !p.total) return;
            arquivos.set(p.file, { carregado: p.loaded ?? 0, total: p.total });
            let carregado = 0;
            let total = 0;
            for (const a of arquivos.values()) {
              carregado += a.carregado;
              total += a.total;
            }
            aoProgresso(carregado, total);
          },
        }),
  })) as unknown as {
    (a: Float32Array, op: Record<string, unknown>): Promise<{ text: string } | Array<{ text: string }>>;
    dispose(): Promise<void>;
  };
  return {
    async reconhecer(amostras) {
      // sem `chunk_length_s`: o Voz já manda pedaços de até 28 s, cortados no silêncio (a junção de pedaços do
      // transformers.js perdia frases inteiras na emenda)
      const r = await asr(amostras, { language: "portuguese", task: "transcribe" });
      return (Array.isArray(r) ? r.map((x) => x.text).join(" ") : r.text).trim();
    },
    fechar: () => asr.dispose(),
  };
};

/** Abaixo disto (pico do sinal), é silêncio: nem roda o modelo, que costuma "ouvir" frases inventadas no silêncio. */
const PICO_MINIMO = 0.01;

export class Voz implements ServicoVoz {
  private estado: EstadoDaVoz = "desligado";
  private progresso = 0;
  private erro: string | undefined;
  private tamanhoMB: number | undefined;
  private carregando: Promise<void> | null = null;
  private reconhecedor: Reconhecedor | null = null;
  private fila: Promise<unknown> = Promise.resolve();
  private fechada = false;

  constructor(
    private readonly op: {
      modelo: string;
      dtype: TiposDoModelo;
      /** `<pastaDeDados>/modelos` */
      pasta: string;
      tamanhoMB?: number;
      carregador?: Carregador;
      aoMudar?: (s: SituacaoDaVoz) => void;
    },
  ) {
    this.tamanhoMB = op.tamanhoMB;
  }

  situacao(): SituacaoDaVoz {
    return {
      estado: this.estado,
      ...(this.estado === "baixando" ? { progresso: this.progresso } : {}),
      modelo: this.op.modelo,
      ...(this.tamanhoMB !== undefined ? { tamanhoMB: this.tamanhoMB } : {}),
      baixado: this.estado === "pronto" || this.baixado(),
      ...(this.estado === "erro" && this.erro ? { erro: this.erro } : {}),
    };
  }

  /** Os arquivos ficam em `<pasta>/<dono>/<modelo>/` (o formato do cache do transformers.js). */
  private baixado(): boolean {
    const dir = join(this.op.pasta, this.op.modelo);
    try {
      return existsSync(join(dir, "config.json")) && readdirSync(join(dir, "onnx")).some((f) => f.endsWith(".onnx"));
    } catch {
      return false;
    }
  }

  /** Começa (ou espera) o carregamento. Idempotente: chamadas ao mesmo tempo dividem o mesmo carregamento. */
  preparar(): Promise<void> {
    if (this.reconhecedor) return Promise.resolve();
    if (this.carregando) return this.carregando;
    this.carregando = this.carregar().finally(() => (this.carregando = null));
    return this.carregando;
  }

  private async carregar() {
    this.erro = undefined;
    this.progresso = 0;
    this.mudar("baixando");
    try {
      mkdirSync(this.op.pasta, { recursive: true });
      // os arquivos pequenos chegam primeiro: sem um piso no total, o progresso pularia para 100% e voltaria
      const piso = (this.op.tamanhoMB ?? 0) * 1e6 * 0.95;
      const carregar = (soLocal: boolean) =>
        (this.op.carregador ?? carregarWhisper)({
          modelo: this.op.modelo,
          dtype: this.op.dtype,
          pasta: this.op.pasta,
          soLocal,
          aoProgresso: (carregado, total) => {
            if (total >= piso) this.tamanhoMB = Math.round(total / 1e6);
            const p = Math.min(100, Math.floor((carregado / Math.max(total, piso)) * 100));
            if (p > this.progresso) {
              this.progresso = p;
              this.mudar("baixando");
            }
          },
        });
      let r: Reconhecedor;
      if (this.baixado()) {
        // já baixado: sem rede; se faltar algum arquivo (download interrompido), baixa o que falta
        r = await carregar(true).catch(() => carregar(false));
      } else {
        r = await carregar(false);
      }
      if (this.fechada) {
        await r.fechar?.();
        return;
      }
      this.reconhecedor = r;
      this.mudar("pronto");
    } catch (e) {
      this.erro = mensagemDeErro(e);
      this.mudar("erro");
      throw new ErroDaVoz(this.erro);
    }
  }

  transcrever(amostras: Float32Array): Promise<ResultadoDaTranscricao> {
    const vez = this.fila.then(async () => {
      if (silencio(amostras)) return { texto: "", ms: 0 };
      await this.preparar();
      const ini = performance.now();
      const textos: string[] = [];
      for (const parte of segmentar(amostras)) {
        if (silencio(parte)) continue;
        const t = (await this.reconhecedor!.reconhecer(parte)).trim();
        if (t && !alucinacao(t, parte)) textos.push(t);
      }
      return { texto: textos.join(" "), ms: Math.round(performance.now() - ini) };
    });
    this.fila = vez.catch(() => undefined);
    return vez;
  }

  async fechar() {
    this.fechada = true;
    const r = this.reconhecedor;
    this.reconhecedor = null;
    await r?.fechar?.();
  }

  private mudar(estado: EstadoDaVoz) {
    this.estado = estado;
    this.op.aoMudar?.(this.situacao());
  }
}

export class ErroDaVoz extends Error {}

/**
 * O Whisper ouve 30 s por vez. Áudio maior é cortado em pedaços de no máximo `maxS` segundos, cada corte no trecho
 * mais quieto (janela de 50 ms) entre `minS` e `maxS` depois do corte anterior, para não partir uma palavra.
 */
export function segmentar(a: Float32Array, taxa = 16000, maxS = 28, minS = 14): Float32Array[] {
  const max = Math.floor(maxS * taxa);
  const min = Math.floor(minS * taxa);
  const janela = Math.max(1, Math.round(0.05 * taxa));
  const passo = Math.max(1, Math.floor(janela / 2));
  const partes: Float32Array[] = [];
  let ini = 0;
  while (a.length - ini > max) {
    let corte = ini + max;
    let menor = Infinity;
    for (let p = ini + min; p + janela <= ini + max; p += passo) {
      let e = 0;
      for (let i = p; i < p + janela; i++) e += a[i]! * a[i]!;
      if (e < menor) {
        menor = e;
        corte = p + Math.floor(janela / 2);
      }
    }
    partes.push(a.subarray(ini, corte));
    ini = corte;
  }
  partes.push(a.subarray(ini));
  return partes;
}

/**
 * No quase silêncio (respiração, ruído de fundo), o Whisper costuma "ouvir" as frases que mais viu nas legendas de
 * vídeos. Só descartamos quando o pedaço inteiro é uma delas E o sinal é fraco: um "obrigado" falado de verdade fica.
 */
const ALUCINACOES = new Set([
  "obrigado",
  "obrigada",
  "obrigado por assistir",
  "obrigada por assistir",
  "tchau",
  "legendas pela comunidade amara.org",
  "inscreva-se no canal",
  "e aí",
  "você",
  "...",
]);
const RMS_DE_FALA = 0.015;

export function alucinacao(texto: string, a: Float32Array): boolean {
  const t = texto.toLowerCase().replace(/[.!?…\s]+$/u, "").trim();
  if (!ALUCINACOES.has(t) && t !== "") return false;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * a[i]!;
  return Math.sqrt(s / Math.max(1, a.length)) < RMS_DE_FALA;
}

function silencio(a: Float32Array): boolean {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]!) >= PICO_MINIMO) return false;
  return true;
}

function mensagemDeErro(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|network/i.test(m)) {
    return "Não deu para baixar o modelo de voz: sem conexão com o Hugging Face. Tente de novo quando a internet voltar.";
  }
  if (/ENOSPC/.test(m)) return "Não deu para baixar o modelo de voz: o disco está cheio.";
  if (/404|not found|Could not locate/i.test(m)) return "O modelo de voz configurado (LIFEOS_VOZ_MODELO) não foi encontrado no Hugging Face.";
  return `O modelo de voz não carregou: ${m}`;
}
