import { spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";

/**
 * Ajuda dos testes de navegador da frente e-mail (portas 8261–8267): uma ponte isolada (email-servidor.ts) com o
 * cofre de demonstração e o motor simulado. Sem `gmail`, a caixa é a de demonstração (`email/demonstracao.json`);
 * com `gmail`, o Claude "vê" o conector do Gmail, a caixa vem do espelho (`email/espelho/caixa.json`, uma cópia da
 * demonstração) e o lote `/aplicar-acoes` confirma ou recusa cada ação conforme `controlar()`.
 */

const AQUI = fileURLToPath(new URL(".", import.meta.url));

export interface PonteDoEmail {
  url: string;
  cofre: string;
  api: (metodo: string, caminho: string, corpo?: unknown) => Promise<any>;
  /** Diz ao Gmail de mentira quais operações falham e quanto ele demora. */
  controlar: (c: { falhar?: string[]; atraso?: number; confirmar?: number }) => void;
  fechar: () => Promise<void>;
}

async function esperar(url: string, ms = 30000) {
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

export async function subirPonteDoEmail(porta: number, { gmail = false, agenda = false } = {}): Promise<PonteDoEmail> {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-email-"));
  const config = join(raiz, "config");
  const dados = join(raiz, "dados");
  const cofre = join(raiz, "cofre");
  const controle = join(raiz, "controle.json");
  writeFileSync(controle, "{}");
  const url = `http://127.0.0.1:${porta}`;
  const proc: ChildProcess = spawn(process.execPath, ["--import", "tsx", "--disable-warning=ExperimentalWarning", join(AQUI, "email-servidor.ts")], {
    cwd: AQUI,
    env: {
      ...process.env,
      LIFEOS_PORTA: String(porta),
      LIFEOS_COFRE: cofre, // nunca o cofre padrão (~/lifeos, o de verdade), nem até a instalação trocar
      LIFEOS_CONFIG: config,
      LIFEOS_DADOS: dados,
      LIFEOS_MOTOR: "simulado",
      LIFEOS_CLAUDE_JSON: join(config, "claude.json"), // nunca o ~/.claude.json de verdade
      LIFEOS_TIQUE_MS: "150",
      LIFEOS_LOG: "warn",
      LIFEOS_EMAIL_GMAIL: gmail ? "1" : "0",
      LIFEOS_EMAIL_AGENDA: agenda ? "1" : "0",
      LIFEOS_EMAIL_CONTROLE: controle,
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
  await api("POST", "/api/instalacao", { pasta: cofre, comeco: "demonstracao" });
  if (gmail) {
    // o espelho que o /espelhar-email gravaria: a mesma caixa da demonstração
    mkdirSync(join(cofre, "email", "espelho"), { recursive: true });
    copyFileSync(join(cofre, "email", "demonstracao.json"), join(cofre, "email", "espelho", "caixa.json"));
  }
  return {
    url,
    cofre,
    api,
    controlar: (c) => writeFileSync(controle, JSON.stringify(c)),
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

/** Abre o app sem as boas-vindas, numa rota, e espera a casca hidratar. */
export async function abrir(page: Page, ponte: PonteDoEmail, rota = "email") {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor();
  // a loja hidratada (`body[data-pronta]`, como em casca-ajuda.ts): o primeiro /api/estado de um cofre novo demora
  await page.waitForFunction(() => document.body.dataset.pronta === "1", undefined, { timeout: 30_000 });
  await page.locator("#gm-folha").waitFor();
}

/** Uma linha da lista pelo id do e-mail. */
export const linha = (page: Page, id: string) => page.locator(`.gm-linha[data-m="${id}"]`);

/** Lê o e-mail como a ponte o vê. */
export const naPonte = (ponte: PonteDoEmail, id: string) => ponte.api("GET", `/api/email/${encodeURIComponent(id)}`);
