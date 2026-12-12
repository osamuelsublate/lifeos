// O gravador do microfone do chat: captura no navegador, converte para WAV 16 kHz mono (`voz-wav.ts`) e a ponte
// transcreve com o Whisper, na própria máquina (`POST /api/voz/transcrever`). Quem liga ao botão é `voz.ts`.
//
// O áudio nunca sai da máquina: vai do navegador para a ponte em 127.0.0.1 e é descartado depois de transcrito.
// O processador de áudio fica em `/assets/voz-worklet.js` (um arquivo próprio: a CSP não deixa worklet de `blob:`).
import { ErroDaPonte, ponte } from "../ponte.ts";
import { MAX_SEGUNDOS, TAXA, codificarWav, juntar, nivelDe, reamostrar } from "./voz-wav.ts";

const ONDAS = 14;

/** 'granted' | 'denied' | 'prompt', sem pedir nada ao usuário. */
export async function permissaoDoMicrofone(): Promise<string> {
  try {
    return (await navigator.permissions.query({ name: "microphone" as PermissionName })).state;
  } catch {
    return "prompt";
  }
}

type Contexto = typeof AudioContext;
const Audio = (): Contexto | undefined => globalThis.AudioContext || (globalThis as unknown as { webkitAudioContext?: Contexto }).webkitAudioContext;

export interface Gravacao {
  texto: string;
  ms: number;
  segundos: number;
  wav: Blob;
}

/** Um gravador por botão. `aoLimite` é chamado quando chega em 2 min (a captura já parou; chame `parar()`). */
export function gravador({ aoLimite }: { aoLimite?: () => void } = {}) {
  let estado: "parado" | "gravando" | "limite" | "transcrevendo" = "parado";
  let fluxo: MediaStream | null = null,
    ctx: AudioContext | null = null,
    fonte: MediaStreamAudioSourceNode | null = null,
    no: AudioWorkletNode | ScriptProcessorNode | null = null;
  let pedacos: Float32Array[] = [],
    total = 0,
    taxa = 48000,
    inicio = 0;
  let nivel = 0;
  const niveis: number[] = new Array(ONDAS).fill(0);

  function receber(p: Float32Array) {
    if (estado !== "gravando") return;
    const resta = MAX_SEGUNDOS * taxa - total;
    if (p.length > resta) p = p.subarray(0, Math.max(0, resta));
    pedacos.push(p);
    total += p.length;
    nivel = nivelDe(p);
    niveis.push(nivel);
    niveis.shift();
    if (total >= MAX_SEGUNDOS * taxa) {
      estado = "limite";
      try {
        aoLimite?.();
      } catch (e) {
        console.error("[voz]", e);
      }
    }
  }

  async function soltar() {
    try {
      fonte?.disconnect();
      no?.disconnect();
    } catch {
      /* ok */
    }
    fluxo?.getTracks().forEach((t) => t.stop());
    await ctx?.close().catch(() => {});
    fluxo = ctx = fonte = no = null;
    nivel = 0;
    niveis.fill(0);
  }

  async function esvaziarWorklet() {
    const n = no;
    if (!(n && "port" in n)) return;
    await new Promise<void>((ok) => {
      const fim = setTimeout(ok, 60);
      const antes = n.port.onmessage;
      n.port.onmessage = (e) => {
        antes?.call(n.port, e);
        clearTimeout(fim);
        ok();
      };
      n.port.postMessage("esvaziar");
    });
  }

  return {
    get estado() {
      return estado === "limite" ? "gravando" : estado;
    },
    /** O nível do último pedaço (0…1). */
    get nivel() {
      return nivel;
    },
    /** Os últimos 14 níveis, do mais antigo ao mais novo: a onda do botão. */
    get niveis() {
      return niveis.slice();
    },
    get segundos() {
      return estado === "parado" ? 0 : total / taxa || (inicio ? (performance.now() - inicio) / 1000 : 0);
    },

    async iniciar() {
      if (estado !== "parado") return;
      const AC = Audio();
      if (!navigator.mediaDevices?.getUserMedia || !AC) throw new ErroDaPonte("sem_suporte", "Este navegador não deixa gravar áudio aqui.");
      try {
        fluxo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        throw erroDoMicrofone(e);
      }
      try {
        ctx = new AC();
        await ctx.resume();
        taxa = ctx.sampleRate;
        fonte = ctx.createMediaStreamSource(fluxo);
        pedacos = [];
        total = 0;
        inicio = performance.now();
        estado = "gravando";
        if (ctx.audioWorklet && globalThis.AudioWorkletNode) {
          await ctx.audioWorklet.addModule(new URL("/assets/voz-worklet.js", location.href));
          const w = new AudioWorkletNode(ctx, "lifeos-captura");
          w.port.onmessage = (e) => receber(e.data as Float32Array);
          no = w;
        } else {
          // reserva para navegadores sem AudioWorklet
          const sp = ctx.createScriptProcessor(4096, 1, 1);
          sp.onaudioprocess = (e) => receber(new Float32Array(e.inputBuffer.getChannelData(0)));
          no = sp;
        }
        fonte.connect(no);
        no.connect(ctx.destination); // a saída é silêncio; ligar ao destino faz o navegador processar o nó
      } catch (e) {
        estado = "parado";
        await soltar();
        throw e instanceof ErroDaPonte ? e : new ErroDaPonte("sem_suporte", "Não deu para abrir o áudio do navegador.");
      }
    },

    /** Para, converte para WAV 16 kHz e transcreve. */
    async parar(): Promise<Gravacao> {
      if (estado !== "gravando" && estado !== "limite") throw new ErroDaPonte("parado", "Não há gravação em curso.");
      await esvaziarWorklet();
      estado = "transcrevendo";
      const taxaDaGravacao = taxa;
      await soltar();
      try {
        const amostras = juntar(pedacos);
        pedacos = [];
        const segundos = amostras.length / taxaDaGravacao;
        if (segundos < 0.3) throw new ErroDaPonte("curto_demais", "O áudio ficou curto demais.");
        const wav = new Blob([codificarWav(await para16k(amostras, taxaDaGravacao)) as BlobPart], { type: "audio/wav" });
        const r = await ponte.api<{ texto: string; ms: number }>("POST", "/api/voz/transcrever", wav);
        return { texto: r.texto, ms: r.ms, segundos, wav };
      } finally {
        estado = "parado";
        total = 0;
        inicio = 0;
      }
    },

    /** Solta o microfone e descarta o que foi gravado. */
    cancelar() {
      if (estado === "parado") return;
      estado = "parado";
      pedacos = [];
      total = 0;
      inicio = 0;
      void soltar();
    },
  };
}

/** 16 kHz pelo `OfflineAudioContext` (nativo, com filtro); sem ele, o reamostrador de `voz-wav.ts`. */
async function para16k(amostras: Float32Array, taxa: number): Promise<Float32Array> {
  if (taxa === TAXA) return amostras;
  const Offline = globalThis.OfflineAudioContext || (globalThis as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) return reamostrar(amostras, taxa, TAXA);
  try {
    const off = new Offline(1, Math.ceil((amostras.length * TAXA) / taxa), TAXA);
    const buf = off.createBuffer(1, amostras.length, taxa);
    buf.copyToChannel(amostras as Float32Array<ArrayBuffer>, 0);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  } catch {
    return reamostrar(amostras, taxa, TAXA);
  }
}

function erroDoMicrofone(e: unknown) {
  const nome = (e as { name?: string })?.name || "";
  if (nome === "NotAllowedError" || nome === "SecurityError" || nome === "PermissionDeniedError") {
    return new ErroDaPonte("sem_permissao", "O LifeOS não tem permissão para usar o microfone. Libere no cadeado ao lado do endereço e tente de novo.");
  }
  if (nome === "NotFoundError" || nome === "OverconstrainedError") return new ErroDaPonte("sem_microfone", "Nenhum microfone encontrado.");
  if (nome === "NotReadableError" || nome === "AbortError") return new ErroDaPonte("microfone_ocupado", "O microfone está ocupado por outro programa.");
  return new ErroDaPonte("sem_suporte", "Não deu para abrir o microfone.");
}
