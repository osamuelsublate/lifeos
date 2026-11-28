import { describe, expect, it } from "vitest";
// a parte pura do gravador do front (sem API do navegador)
import { codificarWav, juntar, misturarMono, nivelDe, reamostrar, TAXA, wavDosPedacos } from "../../front/assets/clientes/voz-wav.js";
import { lerWav } from "../../ponte/src/voz/wav.ts";

const tom = (hz: number, taxa: number, segundos: number, amp = 0.5) => {
  const a = new Float32Array(Math.round(taxa * segundos));
  for (let i = 0; i < a.length; i++) a[i] = amp * Math.sin((2 * Math.PI * hz * i) / taxa);
  return a;
};
const rms = (a: Float32Array, de = 0, ate = a.length) => {
  let s = 0;
  for (let i = de; i < ate; i++) s += a[i]! * a[i]!;
  return Math.sqrt(s / (ate - de));
};

describe("codificador WAV do front", () => {
  it("escreve o cabeçalho PCM 16-bit mono 16 kHz de 44 bytes", () => {
    const b = Buffer.from(codificarWav(new Float32Array(16000)));
    expect(b.length).toBe(44 + 32000);
    expect(b.toString("ascii", 0, 4)).toBe("RIFF");
    expect(b.readUInt32LE(4)).toBe(b.length - 8);
    expect(b.toString("ascii", 8, 16)).toBe("WAVEfmt ");
    expect([b.readUInt32LE(16), b.readUInt16LE(20), b.readUInt16LE(22)]).toEqual([16, 1, 1]);
    expect([b.readUInt32LE(24), b.readUInt32LE(28), b.readUInt16LE(32), b.readUInt16LE(34)]).toEqual([16000, 32000, 2, 16]);
    expect(b.toString("ascii", 36, 40)).toBe("data");
    expect(b.readUInt32LE(40)).toBe(32000);
  });

  it("converte e corta os extremos: −1 → −32768, 1 → 32767, fora de −1…1 é cortado", () => {
    const b = Buffer.from(codificarWav(Float32Array.from([0, 1, -1, 2, -2, 0.5])));
    expect([0, 1, 2, 3, 4, 5].map((i) => b.readInt16LE(44 + i * 2))).toEqual([0, 32767, -32768, 32767, -32768, 16384]);
  });

  it("a ponte lê o que o front escreve (ida e volta)", () => {
    const a = tom(300, TAXA, 1);
    const lido = lerWav(Buffer.from(codificarWav(a)));
    expect(lido.amostras.length).toBe(a.length);
    for (let i = 0; i < a.length; i += 997) expect(lido.amostras[i]).toBeCloseTo(a[i]!, 3);
  });
});

describe("reamostragem para 16 kHz", () => {
  it.each([48000, 44100, 22050, 16000])("de %i Hz: duração certa e um tom de 440 Hz passa inteiro", (taxa) => {
    const r = reamostrar(tom(440, taxa, 1), taxa, TAXA);
    expect(r.length).toBe(16000);
    // longe das bordas, a amplitude se mantém (0,5 de pico → RMS 0,354)
    expect(rms(r, 1000, 15000)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    // e a frequência também: conta as passagens por zero (440 Hz → 880 por segundo)
    let zeros = 0;
    for (let i = 1; i < r.length; i++) if (r[i - 1]! < 0 !== r[i]! < 0) zeros++;
    expect(Math.abs(zeros - 880)).toBeLessThanOrEqual(2);
  });

  it("corta o que passa de 8 kHz (sem aliasing): um tom de 12 kHz a 48 kHz quase some", () => {
    const r = reamostrar(tom(12000, 48000, 0.5), 48000, TAXA);
    expect(rms(r, 500, r.length - 500)).toBeLessThan(0.02);
  });

  it("mesma taxa devolve o mesmo array", () => {
    const a = tom(440, TAXA, 0.1);
    expect(reamostrar(a, TAXA, TAXA)).toBe(a);
  });
});

describe("utilitários", () => {
  it("juntar e misturar em mono", () => {
    expect(Array.from(juntar([Float32Array.from([1, 2]), Float32Array.from([3])]))).toEqual([1, 2, 3]);
    expect(Array.from(misturarMono([Float32Array.from([1, 0]), Float32Array.from([0, 1])]))).toEqual([0.5, 0.5]);
  });

  it("nível: silêncio 0, fala normal no meio, cheio 1", () => {
    expect(nivelDe(new Float32Array(100))).toBe(0);
    expect(nivelDe(tom(440, TAXA, 0.05, 0.05))).toBeGreaterThan(0.4);
    expect(nivelDe(tom(440, TAXA, 0.05, 0.05))).toBeLessThan(0.8);
    expect(nivelDe(new Float32Array(100).fill(1))).toBe(1);
  });

  it("pedaços de 48 kHz viram um WAV que a ponte aceita", () => {
    const pedacos = [tom(440, 48000, 0.5), tom(440, 48000, 0.5)];
    const lido = lerWav(Buffer.from(wavDosPedacos(pedacos, 48000)));
    expect(lido.segundos).toBe(1);
  });
});
