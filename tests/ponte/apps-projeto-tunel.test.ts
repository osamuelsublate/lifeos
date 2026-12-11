import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { binarioDoNgrok, COMO_AUTENTICAR, COMO_INSTALAR, GerenteDeTuneis, lerLinhaDoNgrok } from "../../ponte/src/apps/tunel.ts";
import { ngrokFalso } from "./apps-projeto-ajuda.ts";

/** O túnel pelo ngrok (docs/apps-projeto.md, "O túnel"), com um ngrok de mentira. Nunca o de verdade. */

let raiz: string;
const gerentes: GerenteDeTuneis[] = [];
const novo = (env: NodeJS.ProcessEnv, prazoMs = 5000) => {
  const g = new GerenteDeTuneis({ env: { PATH: "", HOME: raiz, ...env }, prazoMs });
  gerentes.push(g);
  return g;
};

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-tunel-"));
});
afterAll(async () => {
  await Promise.all(gerentes.map((g) => g.desligarTudo()));
  rmSync(raiz, { recursive: true, force: true });
});

describe("apps de projeto: o túnel (ngrok)", () => {
  it("lê o log JSON do ngrok: a URL pública e os erros", () => {
    expect(lerLinhaDoNgrok('{"lvl":"info","msg":"started tunnel","url":"https://x.ngrok-free.app"}')).toEqual({ url: "https://x.ngrok-free.app" });
    expect(lerLinhaDoNgrok('{"lvl":"info","msg":"started tunnel","url":"http://x"}')).toEqual({});
    expect(lerLinhaDoNgrok('{"lvl":"eror","msg":"session closed","err":"ERR_NGROK_108: limited"}')).toEqual({ erro: "ERR_NGROK_108: limited" });
    expect(lerLinhaDoNgrok("ERROR:  authentication failed: ERR_NGROK_105")).toEqual({ erro: "authentication failed: ERR_NGROK_105" });
    expect(lerLinhaDoNgrok("qualquer coisa")).toEqual({});
  });

  it("instalado = LIFEOS_NGROK (ou ngrok no PATH); autenticado = config check passa e há authtoken", async () => {
    expect(binarioDoNgrok({ PATH: "" })).toBeNull();
    expect(await novo({}).ngrok()).toEqual({ instalado: false, autenticado: false });
    const ok = ngrokFalso(join(raiz, "ok"));
    expect(binarioDoNgrok({ LIFEOS_NGROK: ok.bin })).toBe(ok.bin);
    expect(binarioDoNgrok({ PATH: join(raiz, "ok") })).toBe(ok.bin);
    expect(await novo({ LIFEOS_NGROK: ok.bin }).ngrok()).toEqual({ instalado: true, autenticado: true });
    const semToken = ngrokFalso(join(raiz, "sem-token"), "sem-token");
    expect(await novo({ LIFEOS_NGROK: semToken.bin }).ngrok()).toEqual({ instalado: true, autenticado: false });
  });

  it("liga: passa a porta e o domínio ao ngrok e devolve a URL pública; desligar mata o processo", async () => {
    const f = ngrokFalso(join(raiz, "liga"));
    const mudancas: string[] = [];
    const g = new GerenteDeTuneis({ env: { PATH: "", HOME: raiz, LIFEOS_NGROK: f.bin }, prazoMs: 5000, aoMudar: (s) => mudancas.push(s) });
    gerentes.push(g);
    const r = await g.ligar("app", 8855);
    expect(r).toEqual({ estado: "ligado", url: "https://abc123.ngrok-free.app", erro: null });
    expect(JSON.parse(readFileSync(f.args, "utf8"))).toEqual(["http", "127.0.0.1:8855", "--log", "stdout", "--log-format", "json"]);
    expect(mudancas).toContain("app");
    // com domínio fixo: --url https://<dominio>
    const r2 = await g.ligar("app", 8855, "meu-app.ngrok-free.app");
    expect(r2.url).toBe("https://meu-app.ngrok-free.app");
    expect(JSON.parse(readFileSync(f.args, "utf8"))).toEqual(["http", "127.0.0.1:8855", "--log", "stdout", "--log-format", "json", "--url", "https://meu-app.ngrok-free.app"]);
    expect(await g.desligar("app")).toEqual({ estado: "desligado", url: null, erro: null });
    expect(g.estado("app").estado).toBe("desligado");
  });

  it("o erro do ngrok (o plano grátis) vira erro com a mensagem dele", async () => {
    const f = ngrokFalso(join(raiz, "falha"), "falha");
    const r = await novo({ LIFEOS_NGROK: f.bin }).ligar("app", 8856);
    expect(r.estado).toBe("erro");
    expect(r.erro).toContain("ERR_NGROK_108");
    expect(r.url).toBeNull();
  });

  it("sem ngrok, ou sem autenticar: erro que explica o que a pessoa faz, sem rodar nada", async () => {
    expect(await novo({}).ligar("app", 8857)).toEqual({ estado: "erro", url: null, erro: COMO_INSTALAR });
    const semToken = ngrokFalso(join(raiz, "sem-token-2"), "sem-token");
    expect(await novo({ LIFEOS_NGROK: semToken.bin }).ligar("app", 8857)).toEqual({ estado: "erro", url: null, erro: COMO_AUTENTICAR });
    expect(existsSync(semToken.args)).toBe(false);
  });
});
