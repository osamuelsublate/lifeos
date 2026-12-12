/**
 * As travas da ponte: Host, Origin, token, SSE, estático e o arquivo do token.
 *
 * Quase tudo por `app.inject` (sem abrir porta). As duas exceções abrem a ponte em 127.0.0.1 numa porta da faixa
 * desta frente (9348), porque o `inject` não deixa mandar um pedido sem `Host` nem um caminho com `..` cru.
 *
 * O caminho da API codificado (`/%61pi/...`) e o token fora do registro ficam em `seguranca-extra.test.ts`; aqui não se
 * repetem. Os `%2e%2e` daqui são do estático (sair de `casca/dist`), não da API.
 */
import type { FastifyInstance } from "fastify";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig, type Config } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const RAIZ_DO_REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORTA = 9348;
const HOST = `127.0.0.1:${PORTA}`;
const ORIGEM = `http://${HOST}`;

let tmp: string;
const abertos: FastifyInstance[] = [];

function configEm(pasta: string, extra: Record<string, string> = {}): Config {
  return lerConfig({
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_CONFIG: join(pasta, "config"),
    LIFEOS_DADOS: join(pasta, "dados"),
    LIFEOS_COFRE: join(pasta, "cofre"),
    LIFEOS_MOTOR: "simulado",
    ...extra,
  });
}

async function servidor(config: Config) {
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), registrar: false });
  abertos.push(app);
  return { app, token: ctx.token, config };
}

/** Um pedido HTTP escrito à mão, para o que o `inject` normaliza (Host ausente, `..` cru no caminho). */
function pedidoCru(porta: number, texto: string): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const s = connect(porta, "127.0.0.1", () => s.write(texto));
    let resposta = "";
    s.setEncoding("utf8");
    s.on("data", (d) => (resposta += d));
    s.on("end", () => resolver(resposta));
    s.on("error", rejeitar);
    s.setTimeout(5000, () => {
      s.destroy();
      resolver(resposta);
    });
  });
}
const statusDe = (resposta: string) => Number(/^HTTP\/1\.[01] (\d{3})/.exec(resposta)?.[1] ?? NaN);

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-seguranca-"));
});

afterAll(async () => {
  for (const app of abertos) await app.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe("a ponte com a casca de verdade", () => {
  let app: FastifyInstance;
  let token: string;
  let config: Config;
  const com = (headers: Record<string, string> = {}) => ({ host: HOST, ...headers });

  beforeAll(async () => {
    ({ app, token, config } = await servidor(configEm(join(tmp, "real"))));
  });

  describe("Host", () => {
    it("recusa localhost com 421", async () => {
      const r = await app.inject({ method: "GET", url: "/", headers: { host: `localhost:${PORTA}` } });
      expect(r.statusCode).toBe(421);
      expect(r.json().erro.codigo).toBe("host_invalido");
    });

    it("recusa localhost com 421 também na API, mesmo com o token", async () => {
      const r = await app.inject({ method: "GET", url: "/api/saude", headers: { host: `localhost:${PORTA}`, "x-lifeos-token": token } });
      expect(r.statusCode).toBe(421);
    });

    it("recusa 127.0.0.1 em outra porta com 421", async () => {
      for (const host of ["127.0.0.1:7730", `127.0.0.1:${PORTA + 1}`, "127.0.0.1"]) {
        const r = await app.inject({ method: "GET", url: "/", headers: { host } });
        expect(r.statusCode, host).toBe(421);
      }
    });

    it("recusa nomes que apontam para 127.0.0.1 (DNS rebinding) com 421", async () => {
      for (const host of [`exemplo.com:${PORTA}`, `127.0.0.1.nip.io:${PORTA}`, `[::1]:${PORTA}`, `0.0.0.0:${PORTA}`]) {
        const r = await app.inject({ method: "GET", url: "/", headers: { host, "x-lifeos-token": token } });
        expect(r.statusCode, host).toBe(421);
      }
    });

    it("aceita exatamente 127.0.0.1:<porta>", async () => {
      const r = await app.inject({ method: "GET", url: "/", headers: com() });
      expect(r.statusCode).toBe(200);
    });
  });

  describe("Origin", () => {
    it("recusa origem estranha com 403", async () => {
      for (const origin of ["http://exemplo.com", `http://localhost:${PORTA}`, "http://127.0.0.1:7730", `https://${HOST}`, "null"]) {
        const r = await app.inject({ method: "GET", url: "/api/saude", headers: com({ origin, "x-lifeos-token": token }) });
        expect(r.statusCode, origin).toBe(403);
        expect(r.json().erro.codigo).toBe("origem_invalida");
        expect(r.headers["access-control-allow-origin"]).toBeUndefined();
      }
    });

    it("recusa origem estranha também num POST", async () => {
      const r = await app.inject({ method: "POST", url: "/api/saude", headers: com({ origin: "http://exemplo.com", "x-lifeos-token": token }), payload: {} });
      expect(r.statusCode).toBe(403);
    });

    it("aceita a origem da própria ponte", async () => {
      const r = await app.inject({ method: "GET", url: "/api/saude", headers: com({ origin: ORIGEM, "x-lifeos-token": token }) });
      expect(r.statusCode).toBe(200);
      expect(r.json().ok).toBe(true);
    });
  });

  describe("token", () => {
    it("/api/saude sem token dá 401", async () => {
      const r = await app.inject({ method: "GET", url: "/api/saude", headers: com() });
      expect(r.statusCode).toBe(401);
      expect(r.json().erro.codigo).toBe("token_invalido");
    });

    it("/api/saude com token errado dá 401", async () => {
      for (const errado of ["x", token.slice(0, -1), token + "0", token.toUpperCase() === token ? token.toLowerCase() : token.toUpperCase(), ""]) {
        const r = await app.inject({ method: "GET", url: "/api/saude", headers: com({ "x-lifeos-token": errado }) });
        expect(r.statusCode, JSON.stringify(errado)).toBe(401);
      }
    });

    it("/api/saude com o token certo dá 200, sem cache", async () => {
      const r = await app.inject({ method: "GET", url: "/api/saude", headers: com({ "x-lifeos-token": token }) });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toMatchObject({ ok: true, motor: "simulado", porta: PORTA });
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
    });

    it("o token em ?t= NÃO vale fora do SSE", async () => {
      const r = await app.inject({ method: "GET", url: `/api/saude?t=${token}`, headers: com() });
      expect(r.statusCode).toBe(401);
    });

    it("o token em ?t= não vale num POST para o caminho do SSE", async () => {
      const r = await app.inject({ method: "POST", url: `/api/eventos?t=${token}`, headers: com(), payload: {} });
      expect(r.statusCode).toBe(401);
    });

    it("/api/eventos sem token, ou com ?t= errado, dá 401", async () => {
      expect((await app.inject({ method: "GET", url: "/api/eventos", headers: com() })).statusCode).toBe(401);
      expect((await app.inject({ method: "GET", url: "/api/eventos?t=errado", headers: com() })).statusCode).toBe(401);
    });

    it("o token em ?t= vale no SSE /api/eventos", async () => {
      const ab = new AbortController();
      const r = await app.inject({ method: "GET", url: `/api/eventos?t=${token}`, headers: com(), payloadAsStream: true, signal: ab.signal });
      try {
        expect(r.statusCode).toBe(200);
        expect(r.headers["content-type"]).toMatch(/^text\/event-stream/);
        expect(r.headers["cache-control"]).toBe("no-store");
        const primeiro = await new Promise<string>((resolver) => r.stream().once("data", (d: Buffer) => resolver(d.toString())));
        expect(primeiro).toContain("retry:");
      } finally {
        ab.abort();
      }
    });

    it("o SSE de uma execução também aceita ?t= (passa da trava e cai no 404 da execução inexistente)", async () => {
      const r = await app.inject({ method: "GET", url: `/api/execucoes/abc/eventos?t=${token}`, headers: com() });
      expect(r.statusCode).toBe(404);
      expect(r.json().erro.codigo).not.toBe("token_invalido");
      const r2 = await app.inject({ method: "GET", url: `/api/execucoes/abc/outra?t=${token}`, headers: com() });
      expect(r2.statusCode).toBe(401);
    });
  });

  describe("rotas e erros", () => {
    it("/api/rota-que-nao-existe dá 404 com {erro:{codigo,mensagem}}", async () => {
      const r = await app.inject({ method: "GET", url: "/api/rota-que-nao-existe", headers: com({ "x-lifeos-token": token }) });
      expect(r.statusCode).toBe(404);
      const corpo = r.json();
      expect(Object.keys(corpo)).toEqual(["erro"]);
      expect(typeof corpo.erro.codigo).toBe("string");
      expect(typeof corpo.erro.mensagem).toBe("string");
      expect(corpo.erro.mensagem.length).toBeGreaterThan(0);
    });

    it("rota inexistente na API sem token dá 401, não 404 (não revela o que existe)", async () => {
      const r = await app.inject({ method: "GET", url: "/api/rota-que-nao-existe", headers: com() });
      expect(r.statusCode).toBe(401);
    });
  });

  describe("index.html", () => {
    for (const url of ["/", "/index.html"]) {
      it(`${url} traz os metas do token e da ponte, sem cache`, async () => {
        const r = await app.inject({ method: "GET", url, headers: com() });
        expect(r.statusCode).toBe(200);
        expect(r.headers["content-type"]).toMatch(/^text\/html/);
        expect(r.body).toContain(`<meta name="lifeos-token" content="${token}">`);
        expect(r.body).toContain(`<meta name="lifeos-ponte" content="${ORIGEM}">`);
        expect(r.headers["cache-control"]).toBe("no-store");
        expect(r.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
        expect(r.headers["x-frame-options"]).toBe("DENY");
      });
    }

    it("sem o Host certo, o index.html (que leva o token) não sai", async () => {
      const r = await app.inject({ method: "GET", url: "/index.html", headers: { host: `localhost:${PORTA}` } });
      expect(r.statusCode).toBe(421);
      expect(r.body).not.toContain(token);
    });
  });

  describe("estático", () => {
    const raizPackage = readFileSync(join(RAIZ_DO_REPO, "package.json"), "utf8");
    const pontePackage = readFileSync(join(RAIZ_DO_REPO, "ponte", "package.json"), "utf8");

    it("tentativas de sair de casca/dist não servem nada de fora", async () => {
      const urls = [
        "/../package.json",
        "/%2e%2e/package.json",
        "/%2E%2E/package.json",
        "/..%2fpackage.json",
        "/..%2Fpackage.json",
        "/assets/../../package.json",
        "/assets/%2e%2e/%2e%2e/package.json",
        "/assets/..%2f..%2fpackage.json",
        "/..%5cpackage.json",
        "/../ponte/package.json",
        "/%2e%2e/ponte/package.json",
        "/..%2fponte%2fpackage.json",
        "/../ponte/src/nucleo/seguranca.ts",
        "/%2e%2e/ponte/src/nucleo/seguranca.ts",
        "/....//package.json",
        "/%252e%252e/package.json",
      ];
      for (const url of urls) {
        const r = await app.inject({ method: "GET", url, headers: com() });
        expect(r.body, url).not.toBe(raizPackage);
        expect(r.body, url).not.toBe(pontePackage);
        expect(r.body, url).not.toContain('"workspaces"');
        expect(r.body, url).not.toContain("tokenDaInstalacao");
      }
    });

    it("arquivos com ponto não são servidos", async () => {
      for (const url of ["/.git/config", "/.git/HEAD", "/.env", "/.gitignore", "/assets/.oculto", "/%2egit/config", "/%2egitignore"]) {
        const r = await app.inject({ method: "GET", url, headers: com() });
        expect(r.statusCode, url).toBeGreaterThanOrEqual(400);
        expect(r.body, url).not.toContain("[core]");
        expect(r.body, url).not.toContain("node_modules/");
      }
    });

    it.skipIf(!existsSync(join(RAIZ_DO_REPO, "casca", "dist", "tema.js")))("um arquivo normal da casca sai", async () => {
      const r = await app.inject({ method: "GET", url: "/tema.js", headers: com() });
      expect(r.statusCode).toBe(200);
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
    });
  });

  describe("o arquivo do token", () => {
    it("é criado com permissão 600, numa pasta 700, e guarda o token da ponte", () => {
      const arq = join(config.pastaDeConfig, "token");
      expect(statSync(arq).mode & 0o777).toBe(0o600);
      expect(statSync(config.pastaDeConfig).mode & 0o777).toBe(0o700);
      expect(readFileSync(arq, "utf8").trim()).toBe(token);
      expect(token).toMatch(/^[0-9a-f]{64}$/);
    });

    it("uma segunda ponte na mesma pasta usa o mesmo token", async () => {
      const outra = await servidor(config);
      expect(outra.token).toBe(token);
    });
  });
});

describe("a ponte com uma casca isolada (arquivos com ponto e um segredo do lado de fora)", () => {
  let app: FastifyInstance;
  let pastaDaCasca: string;

  beforeAll(async () => {
    const base = join(tmp, "isolado");
    pastaDaCasca = join(base, "casca");
    mkdirSync(join(pastaDaCasca, ".oculto"), { recursive: true });
    mkdirSync(join(pastaDaCasca, "assets"), { recursive: true });
    writeFileSync(join(pastaDaCasca, "index.html"), "<!doctype html><html><head><title>t</title></head><body>oi</body></html>");
    writeFileSync(join(pastaDaCasca, "assets", "a.js"), "export const a = 1;\n");
    writeFileSync(join(pastaDaCasca, ".env"), "SEGREDO_DO_PONTO=1\n");
    writeFileSync(join(pastaDaCasca, ".oculto", "config"), "SEGREDO_DA_PASTA=1\n");
    writeFileSync(join(base, "fora.txt"), "SEGREDO_DE_FORA=1\n");
    ({ app } = await servidor(configEm(base, { LIFEOS_CASCA: pastaDaCasca })));
  });

  it("não serve arquivo nem pasta com ponto", async () => {
    for (const url of ["/.env", "/.oculto/config", "/%2eenv", "/%2Eoculto/config", "/assets/../.env", "/assets/%2e%2e/.env"]) {
      const r = await app.inject({ method: "GET", url, headers: { host: HOST } });
      expect(r.statusCode, url).toBeGreaterThanOrEqual(400);
      expect(r.body, url).not.toContain("SEGREDO");
    }
  });

  it("não serve o que está ao lado de casca/dist", async () => {
    for (const url of ["/../fora.txt", "/%2e%2e/fora.txt", "/..%2ffora.txt", "/assets/../../fora.txt", "/assets/..%2f..%2ffora.txt", "/assets/%2e%2e%2f%2e%2e%2ffora.txt"]) {
      const r = await app.inject({ method: "GET", url, headers: { host: HOST } });
      expect(r.statusCode, url).toBeGreaterThanOrEqual(400);
      expect(r.body, url).not.toContain("SEGREDO");
    }
  });

  it("serve o que está dentro", async () => {
    const r = await app.inject({ method: "GET", url: "/assets/a.js", headers: { host: HOST } });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain("export const a");
  });

  describe("pela rede, em 127.0.0.1", () => {
    beforeAll(async () => {
      await app.listen({ host: "127.0.0.1", port: PORTA });
    });

    it("Host ausente dá 421 (HTTP/1.0, que permite pedido sem Host)", async () => {
      const r = await pedidoCru(PORTA, "GET /index.html HTTP/1.0\r\n\r\n");
      expect(statusDe(r)).toBe(421);
      expect(r).not.toContain("lifeos-token");
    });

    it("Host ausente em HTTP/1.1 nem chega na ponte (o Node recusa com 400)", async () => {
      const r = await pedidoCru(PORTA, "GET /index.html HTTP/1.1\r\nConnection: close\r\n\r\n");
      expect(statusDe(r)).toBe(400);
      expect(r).not.toContain("lifeos-token");
    });

    it("`..` cru no caminho (sem normalização do cliente) não sai de casca/dist", async () => {
      for (const caminho of ["/../fora.txt", "/assets/../../fora.txt", "/../../../../etc/passwd", "/..\\fora.txt", "/.env", "/./.env", "/assets/./../.env"]) {
        const r = await pedidoCru(PORTA, `GET ${caminho} HTTP/1.1\r\nHost: ${HOST}\r\nConnection: close\r\n\r\n`);
        expect(statusDe(r), caminho).toBeGreaterThanOrEqual(400);
        expect(r, caminho).not.toContain("SEGREDO");
        expect(r, caminho).not.toContain("root:");
      }
    });
  });
});

describe("o arquivo do token numa pasta nova", () => {
  it("cria a pasta de config com 700 e o token com 600", async () => {
    const base = join(tmp, "nova", "funda");
    const { config, token } = await servidor(configEm(base));
    const arq = join(config.pastaDeConfig, "token");
    expect(statSync(arq).mode & 0o777).toBe(0o600);
    expect(statSync(config.pastaDeConfig).mode & 0o777).toBe(0o700);
    expect(readFileSync(arq, "utf8")).toBe(token + "\n");
  });
});
