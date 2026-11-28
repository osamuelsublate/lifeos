import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { alucinacao, lerConfigDaVoz, MODELO_PADRAO, segmentar, Voz, type Carregador, type SituacaoDaVoz } from "../../ponte/src/voz/transcritor.ts";
import { CABECALHOS, ponteDeTeste, wavDeTom } from "./voz-ajuda.ts";

/** Um carregador falso controlado pelo teste: emite progresso e só termina quando `liberar()` é chamado. */
function carregadorFalso() {
  let liberar!: () => void;
  let falhar!: (e: Error) => void;
  const pedidos: Array<{ modelo: string; pasta: string }> = [];
  const recebidos: number[] = [];
  const carregador: Carregador = (op) => {
    pedidos.push({ modelo: op.modelo, pasta: op.pasta });
    return new Promise((ok, erro) => {
      op.aoProgresso(0, 250e6);
      op.aoProgresso(125e6, 250e6);
      liberar = () => {
        op.aoProgresso(250e6, 250e6);
        ok({ reconhecer: async (a) => (recebidos.push(a.length), "olá, mundo") });
      };
      falhar = erro;
    });
  };
  return { carregador, pedidos, recebidos, liberar: () => liberar(), falhar: (e: Error) => falhar(e) };
}

describe("estado da voz", () => {
  let p: Awaited<ReturnType<typeof ponteDeTeste>>;
  let eventos: SituacaoDaVoz[];
  let falso: ReturnType<typeof carregadorFalso>;
  const get = async () => (await p.app.inject({ method: "GET", url: "/api/voz", headers: CABECALHOS })).json() as SituacaoDaVoz;
  const esperar = async (f: () => boolean) => {
    for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 5));
  };

  beforeEach(async () => {
    p = await ponteDeTeste();
    falso = carregadorFalso();
    eventos = [];
    // a Voz de verdade, com o carregador falso e o mesmo aviso ao barramento do api/voz.ts
    p.ctx.servicos.set(
      "voz",
      new Voz({
        modelo: "onnx-community/whisper-small",
        dtype: "q8",
        tamanhoMB: 250,
        pasta: join(p.ctx.config.pastaDeDados, "modelos"),
        carregador: falso.carregador,
        aoMudar: (s) => p.ctx.eventos.mudou({ recurso: "voz", op: "mudou", dado: s }),
      }),
    );
    p.ctx.eventos.ouvir((e: EventoGlobal) => {
      const m = e.dado as { recurso?: string; dado?: SituacaoDaVoz };
      if (e.canal === "muda" && m.recurso === "voz" && m.dado) eventos.push(m.dado);
    });
  });
  afterEach(() => p.fechar());

  it("começa desligado, com o modelo e o tamanho, sem nada baixado", async () => {
    expect(await get()).toEqual({ estado: "desligado", modelo: "onnx-community/whisper-small", tamanhoMB: 250, baixado: false });
  });

  it("a voz entra no GET /api/estado", async () => {
    const r = await p.app.inject({ method: "GET", url: "/api/estado", headers: CABECALHOS });
    expect(r.json().voz).toMatchObject({ estado: "desligado" });
  });

  it("preparar: 202 na hora, 'baixando' com progresso pelo SSE, depois 'pronto'", async () => {
    const r = await p.app.inject({ method: "POST", url: "/api/voz/preparar", headers: CABECALHOS });
    expect(r.statusCode).toBe(202);
    expect(r.json()).toMatchObject({ estado: "baixando" });
    expect(await get()).toMatchObject({ estado: "baixando", progresso: 50 });

    falso.liberar();
    await esperar(() => eventos.at(-1)?.estado === "pronto");
    expect(eventos.map((e) => [e.estado, e.progresso])).toEqual([
      ["baixando", 0],
      ["baixando", 50],
      ["baixando", 100],
      ["pronto", undefined],
    ]);
    expect(await get()).toMatchObject({ estado: "pronto", baixado: true, tamanhoMB: 250 });
  });

  it("o cache vai para <pastaDeDados>/modelos, fora do cofre", async () => {
    await p.app.inject({ method: "POST", url: "/api/voz/preparar", headers: CABECALHOS });
    expect(falso.pedidos).toEqual([{ modelo: "onnx-community/whisper-small", pasta: join(p.ctx.config.pastaDeDados, "modelos") }]);
    expect(falso.pedidos[0]!.pasta.startsWith(p.ctx.config.pastaDoCofre)).toBe(false);
  });

  it("um carregamento por vez: preparar duas vezes e transcrever no meio não carregam de novo", async () => {
    await p.app.inject({ method: "POST", url: "/api/voz/preparar", headers: CABECALHOS });
    await p.app.inject({ method: "POST", url: "/api/voz/preparar", headers: CABECALHOS });
    const transcrevendo = p.app.inject({
      method: "POST",
      url: "/api/voz/transcrever",
      headers: { ...CABECALHOS, "content-type": "audio/wav" },
      payload: wavDeTom(1),
    });
    await new Promise((r) => setTimeout(r, 20));
    falso.liberar();
    const r = await transcrevendo;
    expect(r.statusCode).toBe(200);
    expect(r.json().texto).toBe("olá, mundo");
    expect(falso.pedidos).toHaveLength(1);
  });

  it("transcrever sem preparar carrega no primeiro uso (preguiçoso)", async () => {
    expect((await get()).estado).toBe("desligado");
    const transcrevendo = p.app.inject({
      method: "POST",
      url: "/api/voz/transcrever",
      headers: { ...CABECALHOS, "content-type": "audio/wav" },
      payload: wavDeTom(1),
    });
    await esperar(() => falso.pedidos.length > 0);
    falso.liberar();
    expect((await transcrevendo).json().texto).toBe("olá, mundo");
  });

  it("silêncio não roda o modelo: texto vazio", async () => {
    const silencio = Buffer.from(wavDeTom(1));
    silencio.fill(0, 44);
    const r = await p.app.inject({ method: "POST", url: "/api/voz/transcrever", headers: { ...CABECALHOS, "content-type": "audio/wav" }, payload: silencio });
    expect(r.json()).toMatchObject({ texto: "", ms: 0 });
    expect(falso.pedidos).toHaveLength(0);
  });

  it("áudio longo vai em pedaços de até 28 s (o Whisper ouve 30 s por vez)", async () => {
    const transcrevendo = p.app.inject({
      method: "POST",
      url: "/api/voz/transcrever",
      headers: { ...CABECALHOS, "content-type": "audio/wav" },
      payload: wavDeTom(70),
    });
    await esperar(() => falso.pedidos.length > 0);
    falso.liberar();
    const r = await transcrevendo;
    expect(falso.recebidos.length).toBeGreaterThanOrEqual(3);
    expect(r.json().texto).toBe(Array(falso.recebidos.length).fill("olá, mundo").join(" "));
    expect(falso.recebidos.reduce((a, b) => a + b, 0)).toBe(70 * 16000);
    expect(Math.max(...falso.recebidos)).toBeLessThanOrEqual(28 * 16000);
  });

  it("erro no download: estado 'erro' com mensagem, transcrever dá 503, e preparar tenta de novo", async () => {
    await p.app.inject({ method: "POST", url: "/api/voz/preparar", headers: CABECALHOS });
    falso.falhar(new TypeError("fetch failed"));
    await esperar(() => eventos.at(-1)?.estado === "erro");
    const s = await get();
    expect(s.estado).toBe("erro");
    expect(s.erro).toMatch(/sem conexão com o Hugging Face/);

    const transcrevendo = p.app.inject({
      method: "POST",
      url: "/api/voz/transcrever",
      headers: { ...CABECALHOS, "content-type": "audio/wav" },
      payload: wavDeTom(1),
    });
    await esperar(() => falso.pedidos.length === 2);
    falso.falhar(new Error("ENOSPC: no space left on device"));
    const r = await transcrevendo;
    expect(r.statusCode).toBe(503);
    expect(r.json().erro).toEqual({ codigo: "voz_indisponivel", mensagem: "Não deu para baixar o modelo de voz: o disco está cheio." });
  });

  it("'baixado' reconhece os arquivos já na pasta de modelos", async () => {
    const dir = join(p.ctx.config.pastaDeDados, "modelos", "onnx-community", "whisper-small");
    mkdirSync(join(dir, "onnx"), { recursive: true });
    writeFileSync(join(dir, "config.json"), "{}");
    writeFileSync(join(dir, "onnx", "encoder_model_quantized.onnx"), "");
    expect((await get()).baixado).toBe(true);
  });
});

describe("configuração e corte", () => {
  it("LIFEOS_VOZ_MODELO e LIFEOS_VOZ_DTYPE", () => {
    expect(lerConfigDaVoz({}).modelo).toBe(MODELO_PADRAO);
    expect(lerConfigDaVoz({ LIFEOS_VOZ_MODELO: "onnx-community/whisper-base" })).toMatchObject({ modelo: "onnx-community/whisper-base", tamanhoMB: expect.any(Number) });
    expect(lerConfigDaVoz({ LIFEOS_VOZ_MODELO: "eu/meu-whisper", LIFEOS_VOZ_DTYPE: "q4" })).toEqual({ modelo: "eu/meu-whisper", dtype: "q4", tamanhoMB: undefined });
    expect(lerConfigDaVoz({ LIFEOS_VOZ_DTYPE: '{"encoder_model":"fp16"}' }).dtype).toEqual({ encoder_model: "fp16" });
  });

  it("descarta as frases que o Whisper inventa no quase silêncio, mas não a fala de verdade", () => {
    const fraco = new Float32Array(16000).fill(0.005);
    const forte = new Float32Array(16000).fill(0.1);
    expect(alucinacao("Obrigado.", fraco)).toBe(true);
    expect(alucinacao("Legendas pela comunidade Amara.org", fraco)).toBe(true);
    expect(alucinacao("Obrigado.", forte)).toBe(false);
    expect(alucinacao("Marca o dentista na terça.", fraco)).toBe(false);
  });

  it("corta no silêncio mais próximo, sem perder amostra", () => {
    const taxa = 16000;
    const a = new Float32Array(45 * taxa).fill(0.5);
    a.fill(0, 20 * taxa, 20 * taxa + 1600); // 100 ms de silêncio aos 20 s
    const partes = segmentar(a, taxa);
    expect(partes).toHaveLength(2);
    expect(partes[0]!.length / taxa).toBeGreaterThan(20);
    expect(partes[0]!.length / taxa).toBeLessThan(20.1);
    expect(partes[0]!.length + partes[1]!.length).toBe(a.length);
    expect(segmentar(new Float32Array(28 * taxa))).toHaveLength(1);
  });
});
