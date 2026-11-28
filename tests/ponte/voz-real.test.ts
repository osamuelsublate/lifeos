import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SituacaoDaVoz } from "../../ponte/src/voz/transcritor.ts";
import { CABECALHOS, ponteDeTeste } from "./voz-ajuda.ts";

/**
 * O teste de verdade: baixa o modelo do Hugging Face e transcreve uma fala em pt-BR. Só roda com
 * `LIFEOS_TESTE_VOZ=1` (baixa ~250 MB na primeira vez):
 *
 *   LIFEOS_TESTE_VOZ=1 npx vitest run --config tests/vitest.config.ts voz-real
 *
 * Os modelos ficam em `$TMPDIR/lifeos-teste-voz/modelos` (ou `LIFEOS_TESTE_VOZ_DADOS`), para não baixar de novo a
 * cada rodada e nunca tocar nas pastas do usuário. `LIFEOS_VOZ_MODELO` troca o modelo.
 *
 * A fala: os 5 primeiros segundos do aviso de abertura do capítulo 1 de "Dom Casmurro" (Machado de Assis), na
 * gravação do LibriVox (https://archive.org/details/dom_casmurro_2102_librivox), em domínio público
 * (Public Domain Mark 1.0). O aviso diz: "Esta é uma gravação LibriVox. Todas as gravações LibriVox estão em
 * domínio público." Convertida com ffmpeg para WAV PCM 16 kHz mono (160 KB).
 */
const real = process.env.LIFEOS_TESTE_VOZ === "1";
const FALA = join(import.meta.dirname, "..", "fixtures", "voz", "librivox-dom-casmurro-5s.wav");

describe.skipIf(!real)("voz de verdade (LIFEOS_TESTE_VOZ=1)", () => {
  let p: Awaited<ReturnType<typeof ponteDeTeste>>;
  beforeAll(async () => {
    p = await ponteDeTeste({ LIFEOS_DADOS: process.env.LIFEOS_TESTE_VOZ_DADOS ?? join(tmpdir(), "lifeos-teste-voz") });
  });
  afterAll(() => p?.fechar());

  it("baixa o modelo e transcreve a fala em português", { timeout: 30 * 60_000 }, async () => {
    const antes = (await p.app.inject({ method: "GET", url: "/api/voz", headers: CABECALHOS })).json() as SituacaoDaVoz;
    const progressos: number[] = [];
    p.ctx.eventos.ouvir((e) => {
      const m = e.dado as { recurso?: string; dado?: SituacaoDaVoz };
      if (m.recurso === "voz" && m.dado?.progresso !== undefined) progressos.push(m.dado.progresso);
    });

    const t0 = performance.now();
    expect((await p.app.inject({ method: "POST", url: "/api/voz/preparar", headers: CABECALHOS })).statusCode).toBe(202);
    let s: SituacaoDaVoz = antes;
    while (s.estado !== "pronto" && s.estado !== "erro") {
      await new Promise((r) => setTimeout(r, 250));
      s = (await p.app.inject({ method: "GET", url: "/api/voz", headers: CABECALHOS })).json();
    }
    const carga = Math.round(performance.now() - t0);
    expect(s.erro).toBeUndefined();
    expect(s.estado).toBe("pronto");

    const r = await p.app.inject({
      method: "POST",
      url: "/api/voz/transcrever",
      headers: { ...CABECALHOS, "content-type": "audio/wav" },
      payload: readFileSync(FALA),
    });
    expect(r.statusCode).toBe(200);
    const { texto, ms, segundos } = r.json() as { texto: string; ms: number; segundos: number };

    console.log(
      [
        `[voz] modelo: ${s.modelo}`,
        `[voz] já estava baixado: ${antes.baixado ? "sim" : "não"} · download: ${s.tamanhoMB} MB · eventos de progresso: ${progressos.length}`,
        `[voz] carga (download + ONNX): ${carga} ms`,
        `[voz] transcrição de ${segundos} s: ${ms} ms`,
        `[voz] texto: ${texto}`,
      ].join("\n"),
    );

    const t = texto.toLowerCase();
    expect(t).toContain("gravação");
    expect(t).toContain("domínio público");
    if (!antes.baixado) expect(progressos.at(-1)).toBe(100);
  });
});
