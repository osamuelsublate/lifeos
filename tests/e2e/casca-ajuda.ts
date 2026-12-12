import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { semearAppsEmPlanejamento, type AppDeTeste } from "./apps-planejamento.ts";

/** O que a casca deixa à mão dos testes (casca/src/main.tsx e onboarding/Onboarding.tsx). */
interface RegiaoDoTour {
  sel: string;
  titulo: string;
  tipo: string[];
  voce: string;
  claude: string;
  como?: string;
}
interface TourDaTela {
  nome: string;
  resumo: string;
  regioes: RegiaoDoTour[];
}
declare global {
  interface Window {
    lifeosTour?: { pagina: () => TourDaTela | null; casca: () => TourDaTela; roteiro: () => Array<{ id: string; grupo: string; nome: string; rota: string }> };
    __lifeos?: { loja: any; chat: any };
  }
}

/** Ajuda dos testes de navegador da frente casca (portas 8250–8259, fora da faixa interna dos containers, 7800–7899): uma ponte isolada com o cofre de demonstração. */

const AQUI = fileURLToPath(new URL(".", import.meta.url));

export interface PonteDeTeste {
  url: string;
  /** A origem isolada dos artefatos desta ponte (a porta dela + 1000). */
  artefatos: string;
  token: string;
  dados: string;
  cofre: string;
  api: (metodo: string, caminho: string, corpo?: unknown) => Promise<any>;
  /** Derruba o processo (a ponte "cai"). */
  derrubar: () => Promise<void>;
  /** Sobe de novo, na mesma porta, com as mesmas pastas. */
  subir: () => Promise<void>;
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

/**
 * `comeco`: o cofre de demonstração (padrão) ou o vazio (o `cofre-modelo/`, como na instalação com "cofre vazio").
 * `servidor`: o script da ponte (padrão `casca-servidor.ts`; `uso-servidor.ts` tem um motor do Claude de teste).
 * `apps`: apps em planejamento na pasta dos apps desta ponte (temporária, nunca `~/lifeos-apps`).
 */
export async function subirPonte(
  porta: number,
  { comeco = "demonstracao", servidor = "casca-servidor.ts", apps = [] }: { comeco?: "demonstracao" | "vazio"; servidor?: string; apps?: AppDeTeste[] } = {},
): Promise<PonteDeTeste> {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-casca-"));
  const config = join(raiz, "config");
  const dados = join(raiz, "dados");
  const cofre = join(raiz, "cofre");
  const pastaDosApps = join(raiz, "apps");
  semearAppsEmPlanejamento(pastaDosApps, apps);
  const url = `http://127.0.0.1:${porta}`;
  let proc: ChildProcess | null = null;

  const subir = async () => {
    // node direto, com o carregador do tsx: um processo só (matar o processo derruba a porta junto). LIFEOS_COFRE fixa
    // a pasta temporária desde o começo: sem ela, a ponte abria o cofre padrão (~/lifeos, o de verdade) até a instalação
    // trocar (achado em 29/11/2026, quando a pessoa já tinha o cofre dela)
    proc = spawn(process.execPath, ["--import", "tsx", "--disable-warning=ExperimentalWarning", join(AQUI, servidor)], {
      cwd: AQUI,
      env: { ...process.env, LIFEOS_PORTA: String(porta), LIFEOS_PORTA_ARTEFATOS: String(porta + 1000), LIFEOS_COFRE: cofre, LIFEOS_APPS_PASTA: pastaDosApps, LIFEOS_CONFIG: config, LIFEOS_DADOS: dados, LIFEOS_CLAUDE_JSON: join(config, "claude.json"), LIFEOS_MOTOR: "simulado", LIFEOS_TIQUE_MS: "150", LIFEOS_LOG: "warn" },
      stdio: ["ignore", "ignore", "inherit"],
    });
    const morreu = new Promise<never>((_, nao) => proc!.once("exit", (c) => nao(new Error(`a ponte de teste saiu (código ${c}); a porta ${porta} está ocupada?`))));
    morreu.catch(() => {}); // depois de subir, sair é o derrubar() de propósito
    await Promise.race([esperar(url), morreu]);
  };
  const derrubar = async () => {
    const p = proc;
    proc = null;
    if (!p || p.exitCode !== null) return;
    await new Promise<void>((ok) => {
      p.once("exit", () => ok());
      p.kill("SIGKILL");
    });
  };

  await subir();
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
  await api("POST", "/api/instalacao", { pasta: cofre, comeco });
  return {
    url,
    artefatos: `http://127.0.0.1:${porta + 1000}`,
    token,
    dados,
    cofre,
    api,
    derrubar,
    subir,
    async fechar() {
      await derrubar();
      rmSync(raiz, { recursive: true, force: true });
    },
  };
}

/** Abre o app sem as boas-vindas e espera a casca hidratar (as abas desenhadas e a primeira leitura da ponte). */
export async function abrir(page: Page, ponte: PonteDeTeste, rota = "") {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await esperarCasca(page);
}

/** Depois de um `goto` ou de um `reload`: as abas desenhadas e a loja hidratada (`body[data-pronta]`). */
export async function esperarCasca(page: Page) {
  await page.locator("#abas a").first().waitFor();
  await page.waitForFunction(() => !!document.querySelector("#abas a") && document.body.dataset.pronta === "1", undefined, { timeout: 30_000 });
}

/** O contador de uma aba (0 quando não há). */
export async function contador(page: Page, area: string): Promise<number> {
  const t = await page.locator(`#abas a[data-area="${area}"] .contador`).textContent({ timeout: 500 }).catch(() => null);
  return t ? Number(t) : 0;
}
