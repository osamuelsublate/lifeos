import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Voz } from "../../ponte/src/voz/transcritor.ts";
import { lerWav, MAX_BYTES } from "../../ponte/src/voz/wav.ts";
import { CABECALHOS, comCampo, ponteDeTeste, wavDeTom } from "./voz-ajuda.ts";

describe("lerWav", () => {
  it("lê o WAV do front: 16 kHz mono 16-bit em −1…1", () => {
    const a = lerWav(wavDeTom(1));
    expect(a.taxa).toBe(16000);
    expect(a.amostras.length).toBe(16000);
    expect(a.segundos).toBe(1);
    const pico = a.amostras.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(pico).toBeGreaterThan(0.29);
    expect(pico).toBeLessThan(0.31);
  });

  it("pula pedaços extras antes do data (ex.: LIST do ffmpeg)", () => {
    const wav = wavDeTom(0.5);
    const list = Buffer.concat([Buffer.from("LIST"), Buffer.from([5, 0, 0, 0]), Buffer.from("abcde"), Buffer.from([0])]);
    const comList = Buffer.concat([wav.subarray(0, 36), list, wav.subarray(36)]);
    comList.writeUInt32LE(comList.length - 8, 4);
    expect(lerWav(comList).amostras.length).toBe(8000);
  });

  it.each([
    ["sem RIFF", (w: Buffer) => Buffer.concat([Buffer.from("OggS"), w.subarray(4)]), /cabeçalho RIFF\/WAVE/],
    ["não é WAVE", (w: Buffer) => Buffer.concat([w.subarray(0, 8), Buffer.from("AVI "), w.subarray(12)]), /cabeçalho RIFF\/WAVE/],
    ["comprimido (formato 3, float)", (w: Buffer) => comCampo(w, 20, 3, 2), /PCM sem compressão/],
    ["estéreo", (w: Buffer) => comCampo(w, 22, 2, 2), /mono/],
    ["44,1 kHz", (w: Buffer) => comCampo(w, 24, 44100, 4), /16 kHz \(veio em 44100 Hz\)/],
    ["8 bits", (w: Buffer) => comCampo(w, 34, 8, 2), /16 bits/],
    ["sem bloco de dados", (w: Buffer) => w.subarray(0, 36), /bloco de dados/],
    ["curto demais", () => wavDeTom(0.05), /curto demais/],
  ])("recusa %s com mensagem em português", (_nome, mexer, msg) => {
    expect(() => lerWav(mexer(wavDeTom(1)))).toThrow(msg);
  });

  it("recusa mais de 2 minutos", () => {
    expect(() => lerWav(wavDeTom(122))).toThrow(/passa de 2 minutos/);
    expect(() => lerWav(wavDeTom(120)).segundos).not.toThrow();
  });
});

describe("POST /api/voz/transcrever: validação", () => {
  let p: Awaited<ReturnType<typeof ponteDeTeste>>;
  beforeAll(async () => {
    p = await ponteDeTeste();
    // nada de modelo de verdade aqui: um reconhecedor falso que só diz quantas amostras recebeu
    p.ctx.servicos.set(
      "voz",
      new Voz({
        modelo: "falso",
        dtype: "q8",
        pasta: p.raiz,
        carregador: async () => ({ reconhecer: async (a) => `ouvi ${a.length} amostras` }),
      }),
    );
  });
  afterAll(() => p.fechar());

  const enviar = (corpo: Buffer | string, tipo = "audio/wav") =>
    p.app.inject({ method: "POST", url: "/api/voz/transcrever", headers: { ...CABECALHOS, "content-type": tipo }, payload: corpo });

  it("aceita o WAV certo e devolve { texto, ms }", async () => {
    const r = await enviar(wavDeTom(2));
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ texto: "ouvi 32000 amostras", segundos: 2 });
    expect(typeof r.json().ms).toBe("number");
  });

  it("aceita application/octet-stream também", async () => {
    expect((await enviar(wavDeTom(1), "application/octet-stream")).statusCode).toBe(200);
  });

  it("cabeçalho errado → 400 em português", async () => {
    const r = await enviar(Buffer.concat([Buffer.from("ID3\u0004"), wavDeTom(1).subarray(4)]), "audio/mpeg");
    expect(r.statusCode).toBe(400);
    expect(r.json().erro.mensagem).toMatch(/precisa ser um arquivo WAV/);
  });

  it("taxa errada → 400 em português", async () => {
    const r = await enviar(comCampo(wavDeTom(1), 24, 48000, 4));
    expect(r.statusCode).toBe(400);
    expect(r.json().erro).toEqual({ codigo: "invalido", mensagem: "O áudio precisa estar em 16 kHz (veio em 48000 Hz)." });
  });

  it("grande demais (passa o limite do corpo) → 400 em português, não 413", async () => {
    const r = await enviar(Buffer.concat([wavDeTom(1), Buffer.alloc(MAX_BYTES)]));
    expect(r.statusCode).toBe(400);
    expect(r.json().erro.mensagem).toBe("O áudio passa de 2 minutos. Grave em partes menores.");
  });

  it("grande demais pela duração do cabeçalho → 400", async () => {
    const r = await enviar(wavDeTom(121.5));
    expect(r.statusCode).toBe(400);
    expect(r.json().erro.mensagem).toMatch(/2 minutos/);
  });

  it("JSON ou corpo vazio → 400 pedindo o WAV", async () => {
    const j = await enviar(JSON.stringify({ audio: "x" }), "application/json");
    expect(j.statusCode).toBe(400);
    expect(j.json().erro.mensagem).toMatch(/Envie o áudio/);
    const v = await p.app.inject({ method: "POST", url: "/api/voz/transcrever", headers: CABECALHOS });
    expect(v.statusCode).toBe(400);
  });

  it("sem token → 401 (a trava de sempre vale aqui)", async () => {
    const r = await p.app.inject({
      method: "POST",
      url: "/api/voz/transcrever",
      headers: { host: CABECALHOS.host, "content-type": "audio/wav" },
      payload: wavDeTom(1),
    });
    expect(r.statusCode).toBe(401);
  });

  it("o leitor binário fica só nesta rota: fora dela, áudio é tipo não suportado (415)", async () => {
    const r = await p.app.inject({ method: "POST", url: "/api/voz/preparar", headers: { ...CABECALHOS, "content-type": "audio/wav" }, payload: wavDeTom(0.5) });
    expect(r.statusCode).toBe(415);
  });
});
