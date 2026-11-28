// A voz do chat: grava o microfone no navegador e a ponte transcreve com o Whisper, na própria máquina.
//
// ─── Como a casca liga isto ao botão do microfone (`#chat-mic`, `gravar()` em app.js) ───────────────────────────
//
//   import { gravador, estadoDaVoz, prepararVoz, acompanharVoz, permissaoDoMicrofone } from './clientes/voz.js';
//
//   const g = gravador({ aoLimite: () => enviar() });   // aos 2 min ele para sozinho e chama aoLimite
//
//   1. Ao abrir o app (ou no primeiro foco do chat): `estadoDaVoz()` e `acompanharVoz(fn)`. A situação é
//      `{ estado: 'desligado'|'baixando'|'pronto'|'erro', progresso?, modelo, tamanhoMB?, baixado, erro? }`.
//      `permissaoDoMicrofone()` diz 'granted' | 'denied' | 'prompt' (sem a API de permissões, 'prompt').
//
//   2. Clique no microfone:
//      - `estado === 'desligado'` → `prepararVoz()` (começa a baixar o modelo; não precisa esperar para gravar:
//        a transcrição espera o modelo sozinha). Se `!baixado`, avise uma vez: "Baixando o modelo de voz
//        (~<tamanhoMB> MB), só desta vez."
//      - `await g.iniciar()` → a barra entra em "gravando" (ponto vermelho, tempo, onda). Erros (`ErroDaPonte`):
//          · `sem_permissao` → estado SEM PERMISSÃO: o botão fica riscado, título "Microfone bloqueado", toast com
//            `e.message` (diz como liberar no cadeado da barra de endereço). Não tente de novo sozinho.
//          · `sem_microfone`, `microfone_ocupado`, `sem_suporte` → toast com `e.message`, volta ao repouso.
//      - Enquanto grava, a onda lê `g.niveis` (os últimos 14 níveis, 0…1; um por `<em>` da `.chat-onda`) num
//        `requestAnimationFrame`, e o tempo lê `g.segundos`.
//
//   3. Enviar (Enter, Espaço, botão) ou parar sem enviar (microfone de novo):
//        const r = await g.parar();   // { texto, ms, segundos, wav }
//      Entre o `parar()` e o fim, o estado é TRANSCREVENDO ("transcrevendo…" no lugar do tempo; ~2 s para 5 s de
//      fala). Se o modelo ainda está baixando, o estado é BAIXANDO O MODELO: mostre "baixando o modelo de voz · NN%"
//      com o `progresso` que chega por `acompanharVoz`; a transcrição sai quando ele terminar. Com `baixado: true`,
//      "baixando" é só a carga do disco (1–3 s, sem %): mostre "preparando a voz…".
//      - enviar: o texto vai na mensagem (`r.texto`), e o anexo de áudio mostra "Áudio m:ss · transcrito".
//      - parar sem enviar: o anexo "Áudio m:ss" leva `r.texto` (e o campo volta para escrever junto).
//      - `r.texto === ''`: nada foi ouvido ("Não ouvi nada no áudio."). Erros de `parar()`:
//          · `curto_demais` → toast, sem anexo · `voz_indisponivel` (503) → ERRO: toast com `e.message` e o
//            anexo fica "Áudio m:ss · não transcrito"; o próximo clique chama `prepararVoz()` de novo.
//
//   4. Esc, trocar de conversa, sair da página: `g.cancelar()` (solta o microfone, descarta o áudio).
//
// O áudio nunca sai da máquina: vai do navegador para a ponte em 127.0.0.1, em WAV 16 kHz mono, e é descartado
// depois de transcrito. A única rede é o download do modelo do Hugging Face, na primeira vez.

import { ErroDaPonte, ponte } from '../ponte.js';
import { MAX_SEGUNDOS, TAXA, codificarWav, juntar, nivelDe, reamostrar } from './voz-wav.js';

export { ErroDaPonte };

const ONDAS = 14;

/** A situação do modelo de voz na ponte. */
export const estadoDaVoz = () => ponte.get('/api/voz');
/** Começa a baixar/carregar o modelo (volta na hora; o progresso chega por `acompanharVoz`). */
export const prepararVoz = () => ponte.post('/api/voz/preparar');
/** Assina as mudanças da situação (o download emite o progresso). Devolve a função que cancela. */
export const acompanharVoz = (fn) => ponte.em('muda', (m) => { if (m?.recurso === 'voz' && m.dado) fn(m.dado); });

/** 'granted' | 'denied' | 'prompt', sem pedir nada ao usuário. */
export async function permissaoDoMicrofone() {
  try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch { return 'prompt'; }
}

/** Um gravador por botão. `aoLimite` é chamado quando chega em 2 min (a captura já parou; chame `parar()`). */
export function gravador({ aoLimite } = {}) {
  let estado = 'parado'; // parado · gravando · transcrevendo
  let fluxo = null, ctx = null, fonte = null, no = null;
  let pedacos = [], total = 0, taxa = 48000, inicio = 0;
  let nivel = 0;
  const niveis = new Array(ONDAS).fill(0);

  function receber(p) {
    if (estado !== 'gravando') return;
    const resta = MAX_SEGUNDOS * taxa - total;
    if (p.length > resta) p = p.subarray(0, Math.max(0, resta));
    pedacos.push(p); total += p.length;
    nivel = nivelDe(p); niveis.push(nivel); niveis.shift();
    if (total >= MAX_SEGUNDOS * taxa) { estado = 'limite'; try { aoLimite?.(); } catch (e) { console.error('[voz]', e); } }
  }

  async function soltar() {
    try { fonte?.disconnect(); no?.disconnect(); } catch { /* ok */ }
    fluxo?.getTracks().forEach((t) => t.stop());
    await ctx?.close().catch(() => {});
    fluxo = ctx = fonte = no = null;
    nivel = 0; niveis.fill(0);
  }

  async function esvaziarWorklet() {
    if (!(no && no.port)) return;
    await new Promise((ok) => {
      const fim = setTimeout(ok, 60);
      const antes = no.port.onmessage;
      no.port.onmessage = (e) => { antes?.(e); clearTimeout(fim); ok(); };
      no.port.postMessage('esvaziar');
    });
  }

  return {
    get estado() { return estado === 'limite' ? 'gravando' : estado; },
    /** O nível do último pedaço (0…1). */
    get nivel() { return nivel; },
    /** Os últimos 14 níveis, do mais antigo ao mais novo: a onda do botão. */
    get niveis() { return niveis.slice(); },
    get segundos() { return estado === 'parado' ? 0 : total / taxa || (inicio ? (performance.now() - inicio) / 1000 : 0); },

    async iniciar() {
      if (estado !== 'parado') return;
      if (!navigator.mediaDevices?.getUserMedia || !(globalThis.AudioContext || globalThis.webkitAudioContext)) {
        throw new ErroDaPonte('sem_suporte', 'Este navegador não deixa gravar áudio aqui.');
      }
      try {
        fluxo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        throw erroDoMicrofone(e);
      }
      try {
        ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
        await ctx.resume();
        taxa = ctx.sampleRate;
        fonte = ctx.createMediaStreamSource(fluxo);
        pedacos = []; total = 0; inicio = performance.now();
        estado = 'gravando';
        if (ctx.audioWorklet && globalThis.AudioWorkletNode) {
          await ctx.audioWorklet.addModule(new URL('./voz-worklet.js', import.meta.url));
          no = new AudioWorkletNode(ctx, 'lifeos-captura');
          no.port.onmessage = (e) => receber(e.data);
        } else {
          // reserva para navegadores sem AudioWorklet
          no = ctx.createScriptProcessor(4096, 1, 1);
          no.onaudioprocess = (e) => receber(new Float32Array(e.inputBuffer.getChannelData(0)));
        }
        fonte.connect(no);
        no.connect(ctx.destination); // a saída é silêncio; ligar ao destino faz o navegador processar o nó
      } catch (e) {
        estado = 'parado';
        await soltar();
        throw e instanceof ErroDaPonte ? e : new ErroDaPonte('sem_suporte', 'Não deu para abrir o áudio do navegador.');
      }
    },

    /** Para, converte para WAV 16 kHz e transcreve. Resolve com `{ texto, ms, segundos, wav }`. */
    async parar() {
      if (estado !== 'gravando' && estado !== 'limite') throw new ErroDaPonte('parado', 'Não há gravação em curso.');
      await esvaziarWorklet();
      estado = 'transcrevendo';
      const taxaDaGravacao = taxa;
      await soltar();
      try {
        const amostras = juntar(pedacos); pedacos = [];
        const segundos = amostras.length / taxaDaGravacao;
        if (segundos < 0.3) throw new ErroDaPonte('curto_demais', 'O áudio ficou curto demais.');
        const wav = new Blob([codificarWav(await para16k(amostras, taxaDaGravacao))], { type: 'audio/wav' });
        const r = await ponte.api('POST', '/api/voz/transcrever', wav);
        return { texto: r.texto, ms: r.ms, segundos, wav };
      } finally {
        estado = 'parado'; total = 0; inicio = 0;
      }
    },

    /** Solta o microfone e descarta o que foi gravado. */
    cancelar() {
      if (estado === 'parado') return;
      estado = 'parado'; pedacos = []; total = 0; inicio = 0;
      soltar();
    },
  };
}

/** 16 kHz pelo `OfflineAudioContext` (nativo, com filtro); sem ele, o reamostrador de `voz-wav.js`. */
async function para16k(amostras, taxa) {
  if (taxa === TAXA) return amostras;
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Offline) return reamostrar(amostras, taxa, TAXA);
  try {
    const off = new Offline(1, Math.ceil((amostras.length * TAXA) / taxa), TAXA);
    const buf = off.createBuffer(1, amostras.length, taxa);
    buf.copyToChannel(amostras, 0);
    const src = off.createBufferSource();
    src.buffer = buf; src.connect(off.destination); src.start();
    return (await off.startRendering()).getChannelData(0);
  } catch {
    return reamostrar(amostras, taxa, TAXA);
  }
}

function erroDoMicrofone(e) {
  const nome = e?.name || '';
  if (nome === 'NotAllowedError' || nome === 'SecurityError' || nome === 'PermissionDeniedError') {
    return new ErroDaPonte('sem_permissao', 'O LifeOS não tem permissão para usar o microfone. Libere no cadeado ao lado do endereço e tente de novo.');
  }
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return new ErroDaPonte('sem_microfone', 'Nenhum microfone encontrado.');
  if (nome === 'NotReadableError' || nome === 'AbortError') return new ErroDaPonte('microfone_ocupado', 'O microfone está ocupado por outro programa.');
  return new ErroDaPonte('sem_suporte', 'Não deu para abrir o microfone.');
}
