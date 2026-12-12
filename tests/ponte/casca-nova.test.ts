/**
 * A casca nova (onda 7.1) servida pela ponte em `/nova/`, sem mexer na de hoje em `/`: o token entra do mesmo jeito
 * (as metas no index.html), a CSP deixa a casca nova embutir a de hoje (frame-src 'self') e a de hoje só aceita ser
 * embutida com `?embutida=1` (frame-ancestors 'self', com o CSS que esconde o topo e o chat dela).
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
  process.env.LIFEOS_CASCA = casca;
  const config = lerConfig({
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_CONFIG: join(tmp, "config"),
    LIFEOS_DADOS: join(tmp, "dados"),
    LIFEOS_COFRE: join(tmp, "cofre"),
    LIFEOS_MOTOR: "simulado",
  });
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), registrar: false });
  abertos.push(app);
  return { app, token: ctx.token };
}
const com = { host: HOST };

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-casca-nova-"));
  const dist = join(tmp, "dist");
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), '<!doctype html>\n<html><head>\n<title>LifeOS</title>\n<script type="module" src="/nova/assets/a.js"></script>\n</head><body><div id="raiz"></div></body></html>\n');
  writeFileSync(join(dist, "assets", "a.js"), "console.log('casca nova');\n");
  writeFileSync(join(dist, "embutida.css"), "#topo { display: none !important; }\n");
  writeFileSync(join(dist, ".oculto"), "segredo-de-fora\n");
  writeFileSync(join(tmp, "segredo.txt"), "segredo-de-fora\n");
});
afterAll(async () => {
  for (const a of abertos) await a.close();
  delete process.env.LIFEOS_CASCA;
  rmSync(tmp, { recursive: true, force: true });
});

describe("a casca nova em /nova/", () => {
  it("o index.html leva o token e a origem da ponte, sem cache, com a CSP que deixa embutir a própria origem", async () => {
    const { app, token } = await servidor(join(tmp, "dist"));
    for (const url of ["/nova/", "/nova/index.html"]) {
      const r = await app.inject({ method: "GET", url, headers: com });
      expect(r.statusCode).toBe(200);
      expect(r.headers["content-type"]).toMatch(/^text\/html/);
      expect(r.body).toContain(`<meta name="lifeos-token" content="${token}">`);
      expect(r.body).toContain(`<meta name="lifeos-ponte" content="http://${HOST}">`);
      expect(r.body).toContain('<div id="raiz">');
      expect(r.headers["cache-control"]).toBe("no-store");
      const csp = String(r.headers["content-security-policy"]);
      expect(csp).toContain(`frame-src 'self' http://127.0.0.1:${PORTA + 1}`);
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("script-src 'self'");
      expect(csp).not.toContain("unsafe-eval");
      expect(r.headers["x-frame-options"]).toBe("DENY");
    }
    const sem = await app.inject({ method: "GET", url: "/nova", headers: com });
    expect(sem.statusCode).toBe(302);
    expect(sem.headers.location).toBe("/nova/");
  });

  it("os arquivos do build saem de casca/dist; o de fora, não", async () => {
    const { app } = await servidor(join(tmp, "dist"));
    const js = await app.inject({ method: "GET", url: "/nova/assets/a.js", headers: com });
    expect(js.statusCode).toBe(200);
    expect(js.body).toContain("casca nova");
    // sair da pasta: nada de fora dela (o tmp tem um segredo ao lado de dist/)
    for (const url of ["/nova/../segredo.txt", "/nova/%2e%2e/segredo.txt", "/nova/..%2fsegredo.txt", "/nova/assets/%2e%2e/%2e%2e/segredo.txt", "/nova/.oculto"]) {
      const r = await app.inject({ method: "GET", url, headers: com });
      expect(r.body, url).not.toContain("segredo-de-fora");
    }
    const semHost = await app.inject({ method: "GET", url: "/nova/", headers: { host: `localhost:${PORTA}` } });
    expect(semHost.statusCode).toBe(421);
  });

  it("a casca de hoje continua em /, sem poder ser embutida; com ?embutida=1, só pela própria origem e sem o topo", async () => {
    const { app, token } = await servidor(join(tmp, "dist"));
    const hoje = await app.inject({ method: "GET", url: "/", headers: com });
    expect(hoje.body).toContain(`<meta name="lifeos-token" content="${token}">`);
    expect(hoje.body).not.toContain("embutida.css");
    expect(hoje.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(String(hoje.headers["content-security-policy"])).not.toContain("frame-src 'self'");
    expect(hoje.headers["x-frame-options"]).toBe("DENY");

    const embutida = await app.inject({ method: "GET", url: "/?embutida=1", headers: com });
    expect(embutida.statusCode).toBe(200);
    expect(embutida.body).toContain(`<meta name="lifeos-token" content="${token}">`);
    expect(embutida.body).toContain('<link rel="stylesheet" href="/nova/embutida.css">');
    expect(embutida.headers["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(embutida.headers["x-frame-options"]).toBe("SAMEORIGIN");
  });

  it("sem o build, /nova/ explica o que fazer (e a de hoje segue de pé)", async () => {
    const { app } = await servidor(join(tmp, "nao-existe"));
    const r = await app.inject({ method: "GET", url: "/nova/", headers: com });
    expect(r.statusCode).toBe(503);
    expect(r.body).toContain("npm run build -w casca");
    expect((await app.inject({ method: "GET", url: "/", headers: com })).statusCode).toBe(200);
  });
});
