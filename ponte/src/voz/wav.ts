import { invalido } from "../nucleo/erros.ts";

/** O formato único que a ponte aceita: o front já grava assim (ver `front/assets/clientes/voz-wav.js`). */
export const TAXA = 16000;
export const CANAIS = 1;
export const BITS = 16;
/** Até 2 minutos de fala; o segundo a mais é folga para o tempo de parar do navegador. */
export const MAX_SEGUNDOS = 121;
export const MIN_SEGUNDOS = 0.2;
/** Cabeçalho mínimo (44 bytes) + 2 min de PCM 16-bit mono a 16 kHz + folga para pedaços extras (`LIST`). */
export const MAX_BYTES = 44 + MAX_SEGUNDOS * TAXA * 2 + 4096;

export interface AudioLido {
  amostras: Float32Array;
  taxa: number;
  segundos: number;
}

/**
 * Lê um WAV PCM 16-bit mono 16 kHz e devolve as amostras em `Float32Array` (−1…1), o que o Whisper espera.
 * Tudo o que não for isso vira 400 com a mensagem pronta para o toast.
 */
export function lerWav(buf: Buffer): AudioLido {
  if (buf.length > MAX_BYTES) throw grandeDemais();
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw invalido("O áudio precisa ser um arquivo WAV (cabeçalho RIFF/WAVE não encontrado).");
  }

  let fmt: { formato: number; canais: number; taxa: number; bits: number; alinhamento: number } | null = null;
  let dados: { inicio: number; tamanho: number } | null = null;
  let o = 12;
  while (o + 8 <= buf.length) {
    const id = buf.toString("ascii", o, o + 4);
    const tam = buf.readUInt32LE(o + 4);
    const corpo = o + 8;
    if (id === "fmt ") {
      if (tam < 16 || corpo + 16 > buf.length) throw invalido("O cabeçalho do WAV está incompleto.");
      fmt = {
        formato: buf.readUInt16LE(corpo),
        canais: buf.readUInt16LE(corpo + 2),
        taxa: buf.readUInt32LE(corpo + 4),
        alinhamento: buf.readUInt16LE(corpo + 12),
        bits: buf.readUInt16LE(corpo + 14),
      };
      // WAVE_FORMAT_EXTENSIBLE (0xFFFE) com subtipo PCM também é PCM
      if (fmt.formato === 0xfffe && tam >= 40 && corpo + 26 <= buf.length) fmt.formato = buf.readUInt16LE(corpo + 24);
    } else if (id === "data") {
      // gravadores em fluxo às vezes deixam o tamanho em 0 ou 0xFFFFFFFF: vale o que veio
      const tamanho = tam === 0 || tam === 0xffffffff || corpo + tam > buf.length ? buf.length - corpo : tam;
      dados = { inicio: corpo, tamanho };
      break;
    }
    o = corpo + tam + (tam & 1);
  }

  if (!fmt) throw invalido("O cabeçalho do WAV não tem o bloco de formato (fmt).");
  if (fmt.formato !== 1) throw invalido("O áudio precisa ser WAV PCM sem compressão.");
  if (fmt.canais !== CANAIS) throw invalido(`O áudio precisa ser mono (veio com ${fmt.canais} canais).`);
  if (fmt.taxa !== TAXA) throw invalido(`O áudio precisa estar em 16 kHz (veio em ${fmt.taxa} Hz).`);
  if (fmt.bits !== BITS || fmt.alinhamento !== 2) throw invalido(`O áudio precisa ser PCM de 16 bits (veio com ${fmt.bits} bits).`);
  if (!dados) throw invalido("O WAV não tem o bloco de dados (data).");

  const n = Math.floor(dados.tamanho / 2);
  const segundos = n / TAXA;
  if (segundos > MAX_SEGUNDOS) throw grandeDemais();
  if (segundos < MIN_SEGUNDOS) throw invalido("O áudio está vazio ou curto demais para transcrever.");

  const amostras = new Float32Array(n);
  for (let i = 0, p = dados.inicio; i < n; i++, p += 2) amostras[i] = buf.readInt16LE(p) / 32768;
  return { amostras, taxa: TAXA, segundos };
}

export const grandeDemais = () => invalido("O áudio passa de 2 minutos. Grave em partes menores.");
