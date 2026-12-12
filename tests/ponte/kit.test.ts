/**
 * O kit `@lifeos/ui` servido pela ponte (reestruturação, onda 2.1): o build de `ui/dist` em `/apps/_kit/` na origem
 * isolada (`artefatos/kit.ts`, antes do portão dos apps) e os tokens (`ui/src/tokens.css`) na origem do LifeOS, que o
 * CSS do tutorial em página (`casca/public/assets/tutorial.css`) importa. Sem porta aberta: o tratador recebe pedidos falsos e a ponte responde por `inject`.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { ehDoKit, tratarNoKit } from "../../ponte/src/artefatos/kit.ts";
import { tratadorDaOrigem } from "../../ponte/src/artefatos/origem.ts";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// nenhuma porta é aberta: só o Host dos pedidos usa estes números
const PORTA = 9480;
const CONFIG = { porta: PORTA, portaArtefatos: PORTA + 1 };
const HOST = `127.0.0.1:${PORTA + 1}`;

interface Resposta { status: number; cabecalhos: Record<string, string | number>; corpo: string }
function pedir(url: string, op: { metodo?: string; host?: string; extra?: Record<string, string>; pasta?: string; tratar?: (req: IncomingMessage, res: ServerResponse) => void } = {}): Promise<Resposta> {
  return new Promise((ok) => {
    const req = { url, method: op.metodo ?? "GET", headers: { host: op.host ?? HOST, ...op.extra } } as unknown as IncomingMessage;
    const r: Resposta = { status: 0, cabecalhos: {}, corpo: "" };
    const res = {
      writeHead(s: number, h: Record<string, string | number> = {}) { r.status = s; r.cabecalhos = h; return res; },
      end(c?: string | Buffer) { if (c) r.corpo = c.toString(); ok(r); },
      setHeader() {}, getHeader() {}, on() { return res; }, once() { return res; },
    } as unknown as ServerResponse;
    (op.tratar ?? ((a, b) => tratarNoKit(a, b, CONFIG, op.pasta ?? pasta)))(req, res);
  });
}

let tmp: string;
let pasta: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-kit-"));
  pasta = join(tmp, "dist");
  mkdirSync(join(pasta, "guia", "assets"), { recursive: true });
  writeFileSync(join(pasta, "kit.css"), ":root{--marca:#ff6a2b}");
  writeFileSync(join(pasta, "index.js"), "export const x = 1;");
  writeFileSync(join(pasta, "guia", "index.html"), "<!doctype html><title>guia</title>");
  writeFileSync(join(pasta, "guia", "assets", "a.js"), "console.log(1)");
  writeFileSync(join(pasta, ".segredo"), "não");
  writeFileSync(join(tmp, "fora.txt"), "fora");
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("o kit na origem isolada", () => {
  it("reconhece só o prefixo do kit", () => {
    expect(ehDoKit("/apps/_kit/kit.css")).toBe(true);
    expect(ehDoKit("/apps/_kit")).toBe(true);
    expect(ehDoKit("/apps/_kitx/")).toBe(false);
    expect(ehDoKit("/apps/exemplo/")).toBe(false);
  });

  it("serve os arquivos com o tipo certo, nosniff e sem cache velho", async () => {
    const css = await pedir("/apps/_kit/kit.css");
    expect(css.status).toBe(200);
    expect(css.cabecalhos["Content-Type"]).toBe("text/css; charset=utf-8");
    expect(css.cabecalhos["X-Content-Type-Options"]).toBe("nosniff");
    expect(css.cabecalhos["Cache-Control"]).toBe("no-cache");
    expect(css.corpo).toContain("--marca");
    expect((await pedir("/apps/_kit/index.js")).cabecalhos["Content-Type"]).toBe("text/javascript; charset=utf-8");
    expect((await pedir("/apps/_kit/guia/assets/a.js?v=1")).status).toBe(200);
  });

  it("a pasta abre o index.html, com a CSP que só deixa o LifeOS pôr num iframe", async () => {
    const r = await pedir("/apps/_kit/guia/");
    expect(r.status).toBe(200);
    expect(r.corpo).toContain("<title>guia</title>");
    expect(String(r.cabecalhos["Content-Security-Policy"])).toContain(`frame-ancestors http://127.0.0.1:${PORTA}`);
    expect(String(r.cabecalhos["Content-Security-Policy"])).toContain("script-src 'self'");
    const sem = await pedir("/apps/_kit");
    expect(sem.status).toBe(301);
    expect(sem.cabecalhos.Location).toBe("/apps/_kit/");
  });

  it("nada fora de ui/dist, nenhum arquivo com ponto, só leitura, só o Host local", async () => {
    expect((await pedir("/apps/_kit/../fora.txt")).status).toBe(404);
    expect((await pedir("/apps/_kit/%2e%2e/fora.txt")).status).toBe(404);
    expect((await pedir("/apps/_kit/.segredo")).status).toBe(404);
    expect((await pedir("/apps/_kit/nao-existe.js")).corpo).toBe("Nada aqui.");
    expect((await pedir("/apps/_kit/kit.css", { metodo: "POST" })).status).toBe(405);
    expect((await pedir("/apps/_kit/kit.css", { metodo: "HEAD" })).corpo).toBe("");
    expect((await pedir("/apps/_kit/kit.css", { host: "localhost:9481" })).status).toBe(421);
    expect((await pedir("/apps/_kit/kit.css", { extra: { "x-forwarded-for": "1.2.3.4" } })).status).toBe(421);
  });

  it("sem o build, diz como construir", async () => {
    const r = await pedir("/apps/_kit/kit.css", { pasta: join(tmp, "nao-construido") });
    expect(r.status).toBe(404);
    expect(r.corpo).toContain("npm run build -w ui");
  });

  it("a origem manda /apps/_kit/ para o kit antes do portão dos apps", async () => {
    const ctx = { config: { ...CONFIG, pastaDoCofre: tmp } } as unknown as Parameters<typeof tratadorDaOrigem>[0];
    const r = await pedir("/apps/_kit/kit.css", { tratar: tratadorDaOrigem(ctx) });
    // o tratador da origem usa o ui/dist de verdade: com ou sem build, quem responde é o kit (texto do kit, nunca o portão)
    expect([200, 404]).toContain(r.status);
    if (r.status === 404) expect(r.corpo).toMatch(/Nada aqui|npm run build -w ui/);
    else expect(r.cabecalhos["Content-Type"]).toBe("text/css; charset=utf-8");
  });
});

describe("os tokens na origem do LifeOS", () => {
  it("GET /ui/src/tokens.css devolve o arquivo do kit, sem token", async () => {
    const d = mkdtempSync(join(tmpdir(), "lifeos-kit-ponte-"));
    const config = lerConfig({
      LIFEOS_PORTA: String(PORTA), LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1), LIFEOS_CONFIG: join(d, "config"),
      LIFEOS_DADOS: join(d, "dados"), LIFEOS_COFRE: join(d, "cofre"), LIFEOS_MOTOR: "simulado",
    });
    const { app } = await criarServidor({ config, db: abrirBanco(":memory:"), token: "t".repeat(32), registrar: false });
    try {
      const r = await app.inject({ method: "GET", url: "/ui/src/tokens.css", headers: { host: `127.0.0.1:${PORTA}` } });
      expect(r.statusCode).toBe(200);
      expect(r.headers["content-type"]).toBe("text/css; charset=utf-8");
      expect(r.body).toBe(readFileSync(join(RAIZ, "ui", "src", "tokens.css"), "utf8"));
      // o tutorial (servido de /assets/tutorial.css) chega nos tokens por este caminho
      expect(readFileSync(join(RAIZ, "casca", "public", "assets", "tutorial.css"), "utf8")).toContain('@import url("../../ui/src/tokens.css");');
    } finally {
      await app.close();
      rmSync(d, { recursive: true, force: true });
    }
  });
});
