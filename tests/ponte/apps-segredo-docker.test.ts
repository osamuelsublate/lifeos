import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import { gerarCompose } from "../../ponte/src/apps/infra.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * O aceite da onda 3.4 com o Docker de verdade (só com `LIFEOS_TESTE_DOCKER=1`): o app de teste
 * (`lifeos-teste-segredo`, imagem python:3.12-alpine) lê `CHAVE_DO_TEMPO` do ambiente e responde só o tamanho e o
 * sha256. Sem o segredo, não liga; preenchido pela API, sobe com ele; trocado, o app reinicia e passa a ver o novo.
 * O compose (o `env_file` igual ao gerado) nunca traz o valor, e nem a saída da subida. Pastas temporárias; ponte na
 * 9670, containers na 9672–9675; apaga tudo no fim.
 */

const real = process.env.LIFEOS_TESTE_DOCKER === "1";
const PORTA = 9670;
const TOKEN = "f".repeat(64);
const PROJETO = "lifeos-teste-segredo";
const VALOR = "lifeos-teste-valor-'secreto'\"$HOME\\#1";
const NOVO = "lifeos-teste-valor-novo-2";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

const SERVIDOR = `import hashlib, http.server, json, os
class Oi(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        v = os.environ.get("CHAVE_DO_TEMPO", "")
        corpo = json.dumps({"tamanho": len(v), "sha256": hashlib.sha256(v.encode()).hexdigest()}).encode()
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(corpo)
    def log_message(self, *a): pass
http.server.HTTPServer(("0.0.0.0", 8080), Oi).serve_forever()
`;

const COMPOSE = `services:
  app:
    image: python:3.12-alpine
    command: ["python", "/srv/main.py"]
    restart: unless-stopped
    user: "\${LIFEOS_UID:-1000}:\${LIFEOS_GID:-1000}"
    env_file:
      - path: \${LIFEOS_SEGREDOS:?o LifeOS dá o arquivo dos segredos}
        required: true
    volumes:
      - "../servidor:/srv:ro"
    ports:
      - "127.0.0.1:\${LIFEOS_PORTA:?}:8080"
    networks: [rede]
    security_opt: ["no-new-privileges:true"]
networks:
  rede:
    name: \${LIFEOS_REDE:?}
`;

describe.skipIf(!real)("segredos com o Docker de verdade (LIFEOS_TESTE_DOCKER=1)", () => {
  // criada só quando o teste roda (no describe, a pasta nasceria mesmo pulado, e o afterAll não apagaria)
  let raiz = "";
  beforeAll(() => {
    raiz = mkdtempSync(join(tmpdir(), "lifeos-teste-segredo-docker-"));
  });
  let p: Awaited<ReturnType<typeof criarServidor>> | null = null;
  const dockerAntes = process.env.LIFEOS_DOCKER;

  afterAll(async () => {
    try {
      execFileSync("docker", ["compose", "-p", PROJETO, "down", "-v", "--remove-orphans", "-t", "1"], { stdio: "ignore" });
    } catch {
      /* já não existe */
    }
    await p?.app.close();
    if (raiz) rmSync(raiz, { recursive: true, force: true });
    if (dockerAntes === undefined) delete process.env.LIFEOS_DOCKER;
    else process.env.LIFEOS_DOCKER = dockerAntes;
  }, 60_000);

  it("o compose gerado com segredos passa no docker compose", () => {
    const r = validarContrato({ contrato: 1, slug: "segredo", nome: "S", servidor: { runtime: "node" }, segredos: ["CHAVE_DO_TEMPO"] });
    if (!r.ok) throw new Error(r.motivos.join());
    const pasta = join(raiz, "gerado", "infra");
    mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, "compose.yaml"), gerarCompose(r.contrato));
    writeFileSync(join(raiz, "gerado", "s.env"), 'CHAVE_DO_TEMPO="x"\n');
    const env = { ...process.env, LIFEOS_SEGREDOS: join(raiz, "gerado", "s.env"), LIFEOS_PORTA: "9672", LIFEOS_REDE: "x", LIFEOS_PASTA_DADOS: raiz, LIFEOS_PASTA_ARQUIVOS: raiz };
    execFileSync("docker", ["compose", "-p", PROJETO, "-f", join(pasta, "compose.yaml"), "config", "-q"], { env, stdio: "pipe" });
  });

  it("sem o segredo não liga; preenchido, o app vê o valor; trocado, reinicia com o novo", async () => {
    process.env.LIFEOS_DOCKER = "docker";
    const app = join(raiz, "apps", "segredo");
    mkdirSync(join(app, "infra"), { recursive: true });
    mkdirSync(join(app, "servidor"), { recursive: true });
    writeFileSync(join(app, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug: "segredo", nome: "Segredo de teste", infra: "manual", segredos: [{ nome: "CHAVE_DO_TEMPO", descricao: "A chave do tempo" }] }));
    writeFileSync(join(app, "infra", "compose.yaml"), COMPOSE);
    writeFileSync(join(app, "servidor", "main.py"), SERVIDOR);
    const env: NodeJS.ProcessEnv = {
      LIFEOS_PORTA: String(PORTA),
      LIFEOS_PORTA_ARTEFATOS: String(PORTA + 10),
      LIFEOS_CONFIG: join(raiz, "config"),
      LIFEOS_DADOS: join(raiz, "dados"),
      LIFEOS_COFRE: join(raiz, "cofre"),
      LIFEOS_MOTOR: "simulado",
      LIFEOS_APPS_PASTA: join(raiz, "apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9672-9675",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
      LIFEOS_APPS_API_PORTA: "9671",
    };
    p = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
    await p.app.ready();
    const pedir = (metodo: "GET" | "PUT" | "POST", url: string, corpo?: unknown) =>
      p!.app.inject({ method: metodo, url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN }, ...(corpo === undefined ? {} : { payload: corpo as object }) });
    const plugins = p.ctx.servicos.get("apps-plugin") as ServicoAppsPlugin;

    const sem = await pedir("POST", "/api/apps/segredo/ligar");
    expect(sem.statusCode).toBe(409);
    expect(sem.json().erro.mensagem).toMatch(/^Falta preencher CHAVE_DO_TEMPO/);
    expect(execFileSync("docker", ["compose", "-p", PROJETO, "ps", "-a", "-q"], { encoding: "utf8" }).trim()).toBe("");

    const put = await pedir("PUT", "/api/apps/segredo/segredos", { valores: { CHAVE_DO_TEMPO: VALOR } });
    expect(put.statusCode).toBe(200);
    expect(put.body).not.toContain("valor-");
    const ligado = await plugins.ligar("segredo", { esperar: true });
    expect(ligado.erro ?? null).toBeNull();
    const porta = (await plugins.obter("segredo"))!.porta ?? 9672;
    const ver = async () => ((await (await fetch(`http://127.0.0.1:${porta}/`)).json()) as { tamanho: number; sha256: string });
    const ate = async (cond: () => Promise<boolean>, ms: number) => {
      const fim = Date.now() + ms;
      while (Date.now() < fim) {
        if (await cond().catch(() => false)) return true;
        await new Promise((r) => setTimeout(r, 500));
      }
      return false;
    };
    expect(await ate(async () => (await ver()).sha256 === sha(VALOR), 60_000)).toBe(true);
    expect((await ver()).tamanho).toBe(VALOR.length);
    const id1 = execFileSync("docker", ["compose", "-p", PROJETO, "ps", "-q", "app"], { encoding: "utf8" }).trim();

    const troca = await pedir("PUT", "/api/apps/segredo/segredos", { valores: { CHAVE_DO_TEMPO: NOVO } });
    expect(troca.json()).toMatchObject({ reiniciado: true });
    expect(await ate(async () => (await ver()).sha256 === sha(NOVO), 90_000)).toBe(true);
    const id2 = execFileSync("docker", ["compose", "-p", PROJETO, "ps", "-q", "app"], { encoding: "utf8" }).trim();
    expect(id2).not.toBe(id1);

    // nem a API, nem os logs, nem a saída da subida trazem o valor
    for (const url of ["/api/apps/segredo/segredos", "/api/apps/segredo", "/api/apps/segredo/logs", "/api/apps"]) {
      const b = (await pedir("GET", url)).body;
      expect(b, url).not.toContain("valor-");
    }
  }, 240_000);
});
