import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { Esforco, Modelo } from "../contrato/execucao.ts";
import { VOCE, cofreDe, emFila } from "../dominio/comum.ts";
import { criarServicoPreferencias } from "../dominio/preferencias.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { conflito, invalido } from "../nucleo/erros.ts";

/**
 * As seções de Configurações (prompt §8.11) que não têm dono em outro arquivo:
 *
 * - `.lifeos/config.json` do cofre (vai junto com o cofre e entra no git): geral (menos o fuso e a pasta), aparência,
 *   a tabela de notificações, modelos e roteamento, e o aviso do uso do plano (a seção antiga `tetos` é ignorada).
 * - `<pastaDeConfig>/config.json` (o da ponte, fora do cofre): o fuso e o motor, que são da máquina. A variável de
 *   ambiente (`LIFEOS_FUSO`, `LIFEOS_MOTOR`) vence o arquivo.
 * - `.lifeos/preferencias.json`, chave `notificacoes.silencio` (`{ inicio, fim }`): o horário de silêncio, que a casca
 *   já lê para os avisos do sistema.
 *
 * Permissões editam o `.claude/settings.json` (permissoes.ts); conectores são de `GET /api/conectores`.
 */

export const ARQUIVO = ".lifeos/config.json";
export const CHAVE_DO_SILENCIO = "notificacoes.silencio";

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM");

/** Um fuso IANA que o `Intl` conhece. */
export function fusoValido(f: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: f });
    return /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(f);
  } catch {
    return false;
  }
}

export const IDIOMAS = ["pt-BR", "pt-PT", "en", "es"] as const;

export const Geral = z.object({
  nome: z.string().trim().min(1, "dê um nome").max(40).default("LifeOS"),
  chama: z.string().trim().min(1).max(40).default("você"),
  idioma: z.enum(IDIOMAS).default("pt-BR"),
  semana: z.enum(["domingo", "segunda"]).default("segunda"),
});

export const Aparencia = z.object({ movimento: z.boolean().default(true) });

/** Os tipos de aviso da tabela (docs/10 §6.1): no sino e espelhado no celular. */
export const TIPOS_DE_AVISO = ["aprovacao", "problema", "teto", "rotina", "recomendacao", "resumo"] as const;
const Canal = z.object({ lifeos: z.boolean(), celular: z.boolean() });
const PADRAO_DOS_AVISOS: Record<(typeof TIPOS_DE_AVISO)[number], { lifeos: boolean; celular: boolean }> = {
  aprovacao: { lifeos: true, celular: true },
  problema: { lifeos: true, celular: true },
  teto: { lifeos: true, celular: false },
  rotina: { lifeos: false, celular: false },
  recomendacao: { lifeos: true, celular: false },
  resumo: { lifeos: false, celular: true },
};
export const Notificacoes = z.object({
  tipos: z
    .object(Object.fromEntries(TIPOS_DE_AVISO.map((t) => [t, Canal.default(PADRAO_DOS_AVISOS[t])])) as Record<(typeof TIPOS_DE_AVISO)[number], z.ZodDefault<typeof Canal>>)
    .prefault({}),
});

export const RegraDeModelo = z.object({
  /** A skill (`/diario`) ou o id da rotina (`resumo-do-dia`). */
  alvo: z.string().trim().min(1, "diga a skill (/nome) ou a rotina").max(80).regex(/^(\/[a-z0-9][a-z0-9-]*|[a-z0-9][a-z0-9-]*)$/, "a skill (/nome) ou o id da rotina"),
  modelo: Modelo,
  esforco: Esforco.optional(),
});
export const Modelos = z.object({
  /** O modelo que o chat abre selecionado (Opus no esforço padrão desde 12/12). */
  padrao: Modelo.default("opus"),
  /** Ligado: as regras valem. Desligado: cada execução usa o modelo de quem disparou. */
  roteador: z.boolean().default(true),
  regras: z.array(RegraDeModelo).max(100).default([]),
});

/**
 * O uso do plano (Configurações → Uso do plano). Desde 12/12 não há teto nem trava de uso (a pessoa não quer: se o plano
 * acabar, acabou), então só sobra o aviso: o sino avisa uma vez por semana do plano quando ela passa de `avisarEmPct`
 * (0 = não avisa). Não segura nada.
 */
export const Uso = z.object({
  avisarEmPct: z.number().min(0, "o aviso não pode ser negativo").max(100, "o aviso vai até 100% da semana").default(80),
});

/**
 * A seção antiga `tetos` (em US$ ou em %: `porExecucaoPct`, `semanaPct`, `aoBater`, `rotinasPct`…) não trava mais nada:
 * é aceita sem erro e ignorada, a não ser pelo `semanaPct`, que vira o `avisarEmPct` enquanto não houver a seção `uso`.
 * Ela sai do arquivo na primeira vez que o aviso é gravado.
 */
export function migrarUso(v: unknown, todo: Record<string, unknown>): unknown {
  if (todo.uso !== undefined) return v;
  const t = todo.tetos;
  const semana = t && typeof t === "object" && !Array.isArray(t) ? (t as Record<string, unknown>).semanaPct : undefined;
  return typeof semana === "number" && semana >= 0 && semana <= 100 ? { avisarEmPct: semana } : v;
}
const MIGRACOES: Partial<Record<string, (v: unknown, todo: Record<string, unknown>) => unknown>> = { uso: migrarUso };

export const SECOES_DO_ARQUIVO = { geral: Geral, aparencia: Aparencia, notificacoes: Notificacoes, modelos: Modelos, uso: Uso } as const;
export type SecaoDoArquivo = keyof typeof SECOES_DO_ARQUIVO;
export type ConfigDoCofre = { [K in SecaoDoArquivo]: z.infer<(typeof SECOES_DO_ARQUIVO)[K]> };

export const padrao = (): ConfigDoCofre =>
  Object.fromEntries(Object.entries(SECOES_DO_ARQUIVO).map(([k, s]) => [k, s.parse({})])) as ConfigDoCofre;

/** Junta o que está no arquivo com os padrões; uma seção inválida volta ao padrão (e não derruba as outras). */
export function completar(bruto: unknown): ConfigDoCofre {
  const o = bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {};
  const r = padrao() as Record<string, unknown>;
  for (const [k, s] of Object.entries(SECOES_DO_ARQUIVO)) {
    const v = s.safeParse((MIGRACOES[k] ?? ((x: unknown) => x))(o[k] ?? {}, o));
    if (v.success) r[k] = v.data;
  }
  return r as ConfigDoCofre;
}

// ------------------------------------------------------------------ leitura (síncrona, com cache pelo mtime)

let cache: { arq: string; mtime: number; valor: ConfigDoCofre | null } | null = null;

/** `null` = o arquivo existe e não dá para ler. */
function lerDoCofre(ctx: Contexto): ConfigDoCofre | null {
  const arq = join(ctx.config.pastaDoCofre, ARQUIVO);
  if (!existsSync(arq)) return padrao();
  let mtime = 0;
  try {
    mtime = statSync(arq).mtimeMs;
  } catch {
    return padrao();
  }
  if (cache && cache.arq === arq && cache.mtime === mtime) return cache.valor;
  let valor: ConfigDoCofre | null;
  try {
    const t = readFileSync(arq, "utf8");
    const v = t.trim() ? (JSON.parse(t) as unknown) : {};
    valor = v && typeof v === "object" && !Array.isArray(v) ? completar(v) : null;
  } catch {
    valor = null;
  }
  cache = { arq, mtime, valor };
  return valor;
}

/** A configuração do cofre (um arquivo ilegível vale os padrões: o LifeOS segue funcionando). */
export function configDoCofre(ctx: Contexto): ConfigDoCofre {
  return lerDoCofre(ctx) ?? padrao();
}
export const configLegivel = (ctx: Contexto) => lerDoCofre(ctx) !== null;

/** Grava uma seção (merge raso com o que já está). 409 se o arquivo existe e está quebrado: nada é gravado. */
export function gravarSecao<K extends SecaoDoArquivo>(ctx: Contexto, secao: K, campos: Record<string, unknown>): Promise<ConfigDoCofre[K]> {
  return emFila("config-do-cofre", async () => {
    const atual = lerDoCofre(ctx);
    if (!atual) throw conflito(`Não consegui ler ${ARQUIVO} (o JSON está quebrado). Corrija o arquivo, ou volte a versão pelo histórico: nada foi gravado.`);
    const esquema = SECOES_DO_ARQUIVO[secao];
    const novo = esquema.parse({ ...(atual[secao] as Record<string, unknown>), ...campos }) as ConfigDoCofre[K];
    let bruto: Record<string, unknown> = {};
    try {
      const t = readFileSync(join(ctx.config.pastaDoCofre, ARQUIVO), "utf8");
      bruto = t.trim() ? (JSON.parse(t) as Record<string, unknown>) : {};
    } catch {
      bruto = {};
    }
    bruto[secao] = novo;
    // a seção antiga dos tetos (sem efeito desde 12/12) sai quando o aviso é gravado
    if (secao === "uso") delete bruto.tetos;
    await cofreDe(ctx).gravarTexto(ARQUIVO, JSON.stringify(bruto, null, 2) + "\n", VOCE);
    cache = null;
    ctx.eventos.mudou({ recurso: "config", id: secao, op: "mudou", dado: novo });
    return novo;
  });
}

// ------------------------------------------------------------------ o arquivo da ponte (fuso e motor)

const arquivoDaPonte = (ctx: Contexto) => join(ctx.config.pastaDeConfig, "config.json");

export async function lerArquivoDaPonte(ctx: Contexto): Promise<Record<string, unknown>> {
  try {
    const v = JSON.parse(await readFile(arquivoDaPonte(ctx), "utf8")) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Grava chaves no `<pastaDeConfig>/config.json` (permissão 600), sem tocar nas outras (a pasta do cofre). */
export function gravarNoArquivoDaPonte(ctx: Contexto, campos: Record<string, unknown>): Promise<void> {
  return emFila("config-da-ponte", async () => {
    await mkdir(ctx.config.pastaDeConfig, { recursive: true, mode: 0o700 });
    const atual = await lerArquivoDaPonte(ctx);
    await writeFile(arquivoDaPonte(ctx), JSON.stringify({ ...atual, ...campos }, null, 2) + "\n", { mode: 0o600 });
  });
}

// ------------------------------------------------------------------ o horário de silêncio (nas preferências)

export const Silencio = z.object({ inicio: hora, fim: hora }).nullable();

export async function lerSilencio(ctx: Contexto): Promise<{ inicio: string; fim: string } | null> {
  const p = await criarServicoPreferencias(ctx).ler();
  const v = Silencio.safeParse(p[CHAVE_DO_SILENCIO] ?? null);
  return v.success ? v.data : null;
}

export async function gravarSilencio(ctx: Contexto, s: unknown) {
  const v = Silencio.safeParse(s);
  if (!v.success) throw invalido("O horário de silêncio é { inicio: 'HH:MM', fim: 'HH:MM' } (ou null para desligar).");
  await criarServicoPreferencias(ctx).gravar({ [CHAVE_DO_SILENCIO]: v.data }, VOCE);
  return v.data;
}

// ------------------------------------------------------------------ o domínio fixo do túnel (Configurações › Servidor local)

/** A chave do domínio fixo do ngrok no `<pastaDeConfig>/config.json` (é da conta do ngrok desta máquina, não do cofre). */
export const CHAVE_DO_DOMINIO = "tunelDominio";

/**
 * O domínio fixo da conta do ngrok (`meu-nome.ngrok-free.app`), que o túnel único dos apps usa (onda 3.3). Aceita com
 * `https://` e a barra do fim (como se copia do painel do ngrok) e guarda só o domínio. Vazio ou `null` tira.
 */
export const DominioDoTunel = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "") || null : v),
  z
    .string()
    .regex(/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/, "só o domínio, sem caminho (ex.: meu-nome.ngrok-free.app)")
    .nullable(),
);

/** O domínio fixo de Configurações, ou `null`. */
export async function lerDominioDoTunel(ctx: Contexto): Promise<string | null> {
  const v = DominioDoTunel.safeParse((await lerArquivoDaPonte(ctx))[CHAVE_DO_DOMINIO] ?? null);
  return v.success ? v.data : null;
}

/** Grava o domínio fixo (ou tira, com vazio ou `null`). 400 com o motivo se não é um domínio. */
export async function gravarDominioDoTunel(ctx: Contexto, d: unknown): Promise<string | null> {
  const v = DominioDoTunel.safeParse(d ?? null);
  if (!v.success) throw invalido(`O domínio fixo do ngrok é só o domínio, sem caminho (ex.: meu-nome.ngrok-free.app).`);
  await gravarNoArquivoDaPonte(ctx, { [CHAVE_DO_DOMINIO]: v.data });
  return v.data;
}
