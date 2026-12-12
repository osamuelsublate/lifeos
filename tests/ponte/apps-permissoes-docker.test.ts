import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import type { ligarApiDosApps } from "../../ponte/src/apps/api-dos-apps.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * O aceite da onda 5.3 com o Docker de verdade (só com `LIFEOS_TESTE_DOCKER=1`): um container de teste
 * (`lifeos-teste-aviso`, imagem python:3.12-alpine) usa o cliente `modelos/_cliente/lifeos.py` para mandar um aviso
 * pela API dos apps, que escuta no endereço do host na rede do Docker. Sem a permissão, o app recebe 403; concedida,
 * o aviso chega ao sino. Pastas temporárias; API na 9541, container na 9542–9545; apaga tudo no fim.
 */

const real = process.env.LIFEOS_TESTE_DOCKER === "1";
const PORTA = 9540;
const TOKEN = "e".repeat(64);
const RAIZ_DO_REPO = join(import.meta.dirname, "..", "..");

const SERVIDOR = `import http.server, sys, time, threading
sys.path.insert(0, "/srv")
from lifeos import lifeos, ErroDoLifeos

def avisar():
    while True:
        try:
            r = lifeos.avisos.mandar("Aviso do container de teste")
            print("aviso ok", r["aviso"], flush=True)
            return
        except ErroDoLifeos as e:
            print("aviso recusado", e.status, e.codigo, "sem_permissao" if e.sem_permissao else "", flush=True)
        time.sleep(1)

class Oi(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.end_headers(); self.wfile.write(b"oi")

threading.Thread(target=avisar, daemon=True).start()
http.server.HTTPServer(("0.0.0.0", 8080), Oi).serve_forever()
`;

const COMPOSE = `services:
  app:
    image: python:3.12-alpine
    command: ["python", "/srv/main.py"]
    user: "\${LIFEOS_UID:-1000}:\${LIFEOS_GID:-1000}"
    environment:
      LIFEOS_API: \${LIFEOS_API:-}
      LIFEOS_CHAVE_APP: \${LIFEOS_CHAVE_APP:-}
    extra_hosts:
      - "host.docker.internal:host-gateway"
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

describe.skipIf(!real)("API dos apps com o Docker de verdade (LIFEOS_TESTE_DOCKER=1)", () => {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-teste-permissoes-docker-"));
  let p: Awaited<ReturnType<typeof criarServidor>> | null = null;
  const dockerAntes = process.env.LIFEOS_DOCKER;

  afterAll(async () => {
    try {
      execFileSync("docker", ["compose", "-p", "lifeos-teste-aviso", "down", "-v", "--remove-orphans", "-t", "1"], { stdio: "ignore" });
    } catch {
      /* já não existe */
    }
    await p?.app.close();
    rmSync(raiz, { recursive: true, force: true });
    if (dockerAntes === undefined) delete process.env.LIFEOS_DOCKER;
    else process.env.LIFEOS_DOCKER = dockerAntes;
  }, 60_000);

  it("o container manda um aviso: 403 sem a permissão; concedida, chega ao sino", async () => {
    process.env.LIFEOS_DOCKER = "docker";
    const app = join(raiz, "apps", "aviso");
    mkdirSync(join(app, "infra"), { recursive: true });
    mkdirSync(join(app, "servidor"), { recursive: true });
    writeFileSync(join(app, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug: "aviso", nome: "Aviso de teste", permissoes: ["avisos"] }));
    writeFileSync(join(app, "infra", "compose.yaml"), COMPOSE);
    writeFileSync(join(app, "servidor", "main.py"), SERVIDOR);
    copyFileSync(join(RAIZ_DO_REPO, "modelos", "_cliente", "lifeos.py"), join(app, "servidor", "lifeos.py"));
    const env: NodeJS.ProcessEnv = {
      LIFEOS_PORTA: String(PORTA),
      LIFEOS_PORTA_ARTEFATOS: String(PORTA + 10),
      LIFEOS_CONFIG: join(raiz, "config"),
      LIFEOS_DADOS: join(raiz, "dados"),
      LIFEOS_COFRE: join(raiz, "cofre"),
      LIFEOS_MOTOR: "simulado",
      LIFEOS_APPS_PASTA: join(raiz, "apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9542-9545",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
      LIFEOS_APPS_API_PORTA: "9541",
    };
    p = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
    await p.app.ready();
    const api = p.ctx.servicos.get("api-dos-apps") as ReturnType<typeof ligarApiDosApps>;
    await api.ligar();
    expect(api.estado()).toMatchObject({ escutando: true, erro: null });
    expect(api.estado().endereco).toMatch(/:9541$/);

    const plugins = p.ctx.servicos.get("apps-plugin") as ServicoAppsPlugin;
    await plugins.ligar("aviso", { esperar: true });
    const logs = async () => (await plugins.logs("aviso", 50)).linhas.join("\n");
    const ate = async (cond: () => Promise<boolean>, ms: number) => {
      const fim = Date.now() + ms;
      while (Date.now() < fim) {
        if (await cond()) return true;
        await new Promise((r) => setTimeout(r, 500));
      }
      return false;
    };
    expect(await ate(async () => (await logs()).includes("aviso recusado 403 sem_permissao sem_permissao"), 60_000)).toBe(true);

    const put = await p.app.inject({
      method: "PUT",
      url: "/api/apps/aviso/permissoes",
      headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN },
      payload: { permissao: "avisos", concedida: true },
    });
    expect(put.statusCode).toBe(200);
    const sino = async () =>
      (
        (await p!.app.inject({ method: "GET", url: "/api/notificacoes", headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN } })).json() as Array<{ txt: string; rota: string }>
      ).find((n) => n.rota === "apps/aviso");
    expect(await ate(async () => !!(await sino()), 30_000)).toBe(true);
    expect((await sino())!.txt).toBe("<b>Aviso de teste</b><br>Aviso do container de teste");
    expect(await logs()).toMatch(/aviso ok \d+/);

    // da máquina (fora da rede do app), com a chave certa: recusado
    const [host] = api.estado().endereco!.split(":");
    const chave = (await import("../../ponte/src/apps/permissoes-app.ts")).chaveExistente(p.ctx.config.pastaDeDados, "aviso")!;
    const r = await fetch(`http://${host}:9541/_lifeos/v1/`, { headers: { authorization: `Bearer ${chave}` } });
    expect(r.status).toBe(403);
    expect(((await r.json()) as any).erro.codigo).toBe("fora_da_rede");
  }, 240_000);
});
