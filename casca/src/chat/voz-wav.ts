// A parte pura da voz: juntar, misturar, reamostrar e codificar em WAV. Sem nenhuma API do navegador, para rodar
// (e ser testada) também no Node. Quem usa é `gravador.ts`.
//
// O formato de saída é o único que a ponte aceita: WAV PCM 16-bit, mono, 16 kHz (ver `ponte/src/voz/wav.ts`).

export const TAXA = 16000;
/** A ponte aceita até 2 min (com um segundo de folga); o gravador para sozinho aqui. */
export const MAX_SEGUNDOS = 120;

/** Junta os pedaços capturados num `Float32Array` só. */
export function juntar(pedacos: Float32Array[]): Float32Array {
  let n = 0;
  for (const p of pedacos) n += p.length;
  const saida = new Float32Array(n);
  let o = 0;
  for (const p of pedacos) { saida.set(p, o); o += p.length; }
  return saida;
}

/** A média dos canais (um `Float32Array` por canal) num canal só. */
export function misturarMono(canais: Float32Array[]): Float32Array {
  if (canais.length === 1) return canais[0]!;
  const n = Math.min(...canais.map((c) => c.length));
  const saida = new Float32Array(n);
  for (const c of canais) for (let i = 0; i < n; i++) saida[i]! += c[i]! / canais.length;
  return saida;
}

/**
 * Reamostra de `de` Hz para `para` Hz com um filtro sinc janelado (Blackman), que corta o que passaria da metade da
 * taxa nova: sem ele, os agudos de 48 kHz viram chiado ("aliasing") em 16 kHz. No navegador o `gravador.ts` prefere o
 * `OfflineAudioContext`, que faz o mesmo em código nativo; isto é a reserva e o que os testes conferem.
 */
export function reamostrar(amostras: Float32Array, de: number, para = TAXA): Float32Array {
  if (de === para) return amostras;
  const razao = para / de;
  const n = Math.floor(amostras.length * razao);
  const saida = new Float32Array(n);
  const corte = Math.min(1, razao) * 0.95; // em fração da taxa de origem (Nyquist = 1)
  const meia = 16; // meia largura do filtro, em amostras da origem (escala com a redução)
  const largura = Math.ceil(meia / Math.min(1, razao));
  for (let i = 0; i < n; i++) {
    const centro = i / razao;
    const ini = Math.max(0, Math.ceil(centro - largura));
    const fim = Math.min(amostras.length - 1, Math.floor(centro + largura));
    let soma = 0, pesos = 0;
    for (let j = ini; j <= fim; j++) {
      const x = j - centro;
      const s = x === 0 ? 1 : Math.sin(Math.PI * corte * x) / (Math.PI * corte * x);
      const w = 0.42 + 0.5 * Math.cos((Math.PI * x) / (largura + 1)) + 0.08 * Math.cos((2 * Math.PI * x) / (largura + 1));
      const p = s * w;
      soma += amostras[j]! * p;
      pesos += p;
    }
    saida[i] = pesos ? soma / pesos : 0;
  }
  return saida;
}

/** Codifica amostras −1…1 em WAV PCM 16-bit mono. Devolve os bytes (`Uint8Array`). */
export function codificarWav(amostras: Float32Array, taxa = TAXA): Uint8Array {
  const bytes = new Uint8Array(44 + amostras.length * 2);
  const v = new DataView(bytes.buffer);
  const texto = (o: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i); };
  texto(0, 'RIFF');
  v.setUint32(4, 36 + amostras.length * 2, true);
  texto(8, 'WAVE');
  texto(12, 'fmt ');
  v.setUint32(16, 16, true); // tamanho do bloco fmt
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, taxa, true);
  v.setUint32(28, taxa * 2, true); // bytes por segundo
  v.setUint16(32, 2, true); // bytes por amostra
  v.setUint16(34, 16, true); // bits
  texto(36, 'data');
  v.setUint32(40, amostras.length * 2, true);
  for (let i = 0, o = 44; i < amostras.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, amostras[i]!));
    v.setInt16(o, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }
  return bytes;
}

/** O nível de um pedaço (0…1), para a onda do botão: RMS em escala que deixa a fala normal perto do meio. */
export function nivelDe(amostras: Float32Array): number {
  if (!amostras.length) return 0;
  let s = 0;
  for (let i = 0; i < amostras.length; i++) s += amostras[i]! * amostras[i]!;
  const rms = Math.sqrt(s / amostras.length);
  // −60 dB → 0, 0 dB → 1
  const db = 20 * Math.log10(rms || 1e-9);
  return Math.max(0, Math.min(1, (db + 60) / 60));
}

/** Tudo de uma vez: os pedaços capturados (a `taxa` do microfone) → WAV 16 kHz mono, sem limite de tamanho. */
export function wavDosPedacos(pedacos: Float32Array[], taxa: number): Uint8Array {
  return codificarWav(reamostrar(juntar(pedacos), taxa, TAXA), TAXA);
}
