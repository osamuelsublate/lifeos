/**
 * A casca (React, `casca/dist`) servida pela ponte em `/` (onda 7.5): o token entra pelas metas do index.html, a CSP é
 * a do app (sem iframe da própria origem, sem ser embutida), `/nova/` (o endereço da prévia) leva a `/` e o
 * `?embutida=1` da compatibilidade não existe mais.
 *
 * Por `app.inject`, com um `casca/dist` de mentira numa pasta temporária (`LIFEOS_CASCA`).
 */
import type { FastifyInstance } from "fastify";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const PORTA = 9612;
const HOST = `127.0.0.1:${PORTA}`;
let tmp: string;
const abertos: FastifyInstance[] = [];

async function servidor(casca: string) {
  const config = lerConfig({
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_CONFIG: join(tmp, "config"),
    LIFEOS_DADOS: join(tmp, "dados"),
    LIFEOS_COFRE: join(tmp, "cofre"),
    LIFEOS_MOTOR: "simulado",
    LIFEOS_CASCA: casca,
  });
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), registrar: false });
  abertos.push(app);
  return { app, token: ctx.token };
}
const com = { host: HOST };

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-casca-"));
  const dist = join(tmp, "dist");
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), '<!doctype html>\n<html><head>\n<title>LifeOS</title>\n<script type="module" src="/assets/a.js"></script>\n</head><body><div id="raiz"></div></body></html>\n');
  writeFileSync(join(dist, "assets", "a.js"), "console.log('casca');\n");
  writeFileSync(join(dist, ".oculto"), "segredo-de-fora\n");
  writeFileSync(join(tmp, "segredo.txt"), "segredo-de-fora\n");
});
afterAll(async () => {
  for (const a of abertos) await a.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe("a casca em /", () => {
  it("o index.html leva o token e a origem da ponte, sem cache, com a CSP do app", async () => {
    const { app, token } = await servidor(join(tmp, "dist"));
    for (const url of ["/", "/index.html", "/?embutida=1"]) {
      const r = await app.inject({ method: "GET", url, headers: com });
      expect(r.statusCode).toBe(200);
      expect(r.headers["content-type"]).toMatch(/^text\/html/);
      expect(r.body).toContain(`<meta name="lifeos-token" content="${token}">`);
      expect(r.body).toContain(`<meta name="lifeos-ponte" content="http://${HOST}">`);
      expect(r.body).toContain('<div id="raiz">');
      expect(r.body).not.toContain("embutida.css");
      expect(r.headers["cache-control"]).toBe("no-store");
      const csp = String(r.headers["content-security-policy"]);
      expect(csp).toContain(`frame-src http://127.0.0.1:${PORTA + 1}`);
      expect(csp).not.toContain("frame-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("script-src 'self'");
      expect(csp).not.toContain("unsafe-eval");
      expect(r.headers["x-frame-options"]).toBe("DENY");
    }
  });

  it("/nova/ (o endereço da prévia) leva a /", async () => {
    const { app } = await servidor(join(tmp, "dist"));
    for (const url of ["/nova", "/nova/", "/nova/index.html", "/nova/assets/a.js"]) {
      const r = await app.inject({ method: "GET", url, headers: com });
      expect(r.statusCode, url).toBe(302);
      expect(r.headers.location, url).toBe("/");
    }
  });

  it("os arquivos do build saem de casca/dist; o de fora, não", async () => {
    const { app } = await servidor(join(tmp, "dist"));
    const js = await app.inject({ method: "GET", url: "/assets/a.js", headers: com });
    expect(js.statusCode).toBe(200);
    expect(js.body).toContain("casca");
    for (const url of ["/../segredo.txt", "/%2e%2e/segredo.txt", "/..%2fsegredo.txt", "/assets/%2e%2e/%2e%2e/segredo.txt", "/.oculto"]) {
      const r = await app.inject({ method: "GET", url, headers: com });
      expect(r.body, url).not.toContain("segredo-de-fora");
    }
    const semHost = await app.inject({ method: "GET", url: "/", headers: { host: `localhost:${PORTA}` } });
    expect(semHost.statusCode).toBe(421);
  });

  it("sem o build, / explica o que fazer", async () => {
    const { app } = await servidor(join(tmp, "nao-existe"));
    const r = await app.inject({ method: "GET", url: "/", headers: com });
    expect(r.statusCode).toBe(503);
    expect(r.body).toContain("npm run build -w casca");
  });
});
