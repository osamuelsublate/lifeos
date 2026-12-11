import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Ajuda dos testes de navegador da frente apps (portas 7920–7929): uma ponte isolada com o cofre de demonstração e o
 * motor de `apps-servidor.ts` (o simulado de sempre, mais a entrevista do `/criar-app` com perguntas de verdade).
 */

const AQUI = fileURLToPath(new URL(".", import.meta.url));

export interface PonteDeApps {
  url: string;
  token: string;
  cofre: string;
  api: (metodo: string, caminho: string, corpo?: unknown) => Promise<any>;
  /** Manda um arquivo em multipart, como o front. */
  enviar: (caminho: string, arquivo: { nome: string; conteudo: string }) => Promise<any>;
  fechar: () => Promise<void>;
}

async function esperar(url: string, ms = 60000) {
  const fim = Date.now() + ms;
  for (;;) {
    try {
      const r = await fetch(`${url}/api/saude`);
      if (r.status === 401 || r.ok) return;
    } catch {
      /* ainda não subiu */
    }
    if (Date.now() > fim) throw new Error(`a ponte não subiu em ${url}`);
    await new Promise((ok) => setTimeout(ok, 200));
  }
}

/**
 * `comeco`: o cofre de demonstração (padrão) ou o vazio (o `cofre-modelo/`, mais rápido de subir). `servidor`: outro
 * arquivo de ponte de teste (padrão `apps-servidor.ts`), com `env` a mais.
 */
export async function subirPonteDeApps(porta: number, op: { relogio?: string; comeco?: "demonstracao" | "vazio"; servidor?: string; env?: Record<string, string> } = {}): Promise<PonteDeApps> {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-apps-e2e-"));
  const config = join(raiz, "config"), dados = join(raiz, "dados"), cofre = join(raiz, "cofre");
  const url = `http://127.0.0.1:${porta}`;
  const proc: ChildProcess = spawn(process.execPath, ["--import", "tsx", "--disable-warning=ExperimentalWarning", join(AQUI, op.servidor ?? "apps-servidor.ts")], {
    cwd: AQUI,
    env: {
      ...process.env,
      LIFEOS_PORTA: String(porta),
      LIFEOS_PORTA_ARTEFATOS: String(porta + 1),
      LIFEOS_COFRE: cofre, // nunca o cofre padrão (~/lifeos, o de verdade), nem até a instalação trocar
      LIFEOS_CONFIG: config,
      LIFEOS_DADOS: dados,
      LIFEOS_MOTOR: "simulado",
      LIFEOS_CLAUDE_JSON: join(config, "claude.json"), // nunca o ~/.claude.json de verdade
      LIFEOS_TIQUE_MS: "150",
      LIFEOS_LOG: "warn",
      ...(op.relogio ? { LIFEOS_RELOGIO: op.relogio } : {}),
      ...(op.env ?? {}),
    },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const morreu = new Promise<never>((_, nao) => proc.once("exit", (c) => nao(new Error(`a ponte de teste saiu (código ${c}); a porta ${porta} está ocupada?`))));
  morreu.catch(() => {});
  await Promise.race([esperar(url), morreu]);
  const token = readFileSync(join(config, "token"), "utf8").trim();
  const api = async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await fetch(url + caminho, {
      method: metodo,
      headers: { "X-LifeOS-Token": token, ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const t = await r.text();
    if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${t}`);
    return t ? JSON.parse(t) : null;
  };
  // o cofre de demonstração, gerado na hora (no dia do relógio da ponte), ou o vazio
  await api("POST", "/api/instalacao", { pasta: cofre, comeco: op.comeco ?? "demonstracao" });
  return {
    url,
    token,
    cofre,
    api,
    async enviar(caminho, arquivo) {
      const fd = new FormData();
      fd.append("arquivo", new Blob([arquivo.conteudo], { type: "text/csv" }), arquivo.nome);
      const r = await fetch(url + caminho, { method: "POST", headers: { "X-LifeOS-Token": token }, body: fd });
      return r.json();
    },
    async fechar() {
      if (proc.exitCode === null) {
        await new Promise<void>((ok) => {
          proc.once("exit", () => ok());
          proc.kill("SIGKILL");
        });
      }
      rmSync(raiz, { recursive: true, force: true });
    },
  };
}
