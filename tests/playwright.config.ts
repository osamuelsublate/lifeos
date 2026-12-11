/**
 * Os testes de navegador (porte dos scripts Python de `tests/` do protótipo).
 *
 * O `webServer` sobe a ponte isolada: pastas temporárias para config, dados e cofre, motor simulado, porta de
 * `LIFEOS_PORTA_TESTE` (padrão 8200; os artefatos na seguinte e os processos dos apps de projeto nas oito depois). Nunca as
 * pastas reais do usuário (nem `~/lifeos-apps` nem o `~/.claude.json`), nunca a porta 7730 nem a faixa 7740–7799 dos apps
 * da ponte de verdade, nunca `localhost`.
 *
 *   npm run test:e2e                     # na raiz: os 15
 *   npm run test:e2e -- calendario       # só um (ou alguns: filtro pelo nome do arquivo)
 */
import { defineConfig } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ARGS } from "./e2e/_comum.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PORTA = Number(process.env.LIFEOS_PORTA_TESTE ?? 8200);
const ORIGEM = `http://127.0.0.1:${PORTA}`;

// O config é lido no processo principal e em cada worker; só o principal cria (e apaga no fim) as pastas.
if (!process.env.LIFEOS_E2E_TMP) {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-e2e-"));
  process.env.LIFEOS_E2E_TMP = raiz;
  process.on("exit", () => rmSync(raiz, { recursive: true, force: true }));
}
const TMP = process.env.LIFEOS_E2E_TMP;

/**
 * O "hoje" do protótipo (quinta, 26/11/2026, 09:05 em São Paulo). A ponte do teste roda com esse relógio
 * (`LIFEOS_RELOGIO`, ponte/src/nucleo/relogio.ts) e o cofre de demonstração é gerado nesse dia, então as datas do
 * cofre são as do protótipo e os testes portados conferem as mesmas telas.
 */
export const HOJE_DO_PROTOTIPO = "2026-11-26";
const RELOGIO = `${HOJE_DO_PROTOTIPO}T09:05:00-03:00`;

/**
 * O cofre do teste: o de demonstração (padrão), gerado uma vez por bateria; `LIFEOS_E2E_COFRE=vazio` usa uma pasta
 * vazia (as telas ficam vazias: com a ponte, o front nunca mostra os dados de exemplo do protótipo).
 */
const COFRE = join(TMP, "cofre");
if (process.env.LIFEOS_E2E_COFRE !== "vazio" && !existsSync(COFRE)) {
  execFileSync("npm", ["run", "semente", "--", "--destino", COFRE, "--hoje", HOJE_DO_PROTOTIPO], {
    cwd: join(AQUI, ".."),
    stdio: ["ignore", "ignore", "inherit"],
    timeout: 5 * 60 * 1000,
  });
}
const pasta = (nome: string) => {
  const p = join(TMP, nome);
  mkdirSync(p, { recursive: true });
  return p;
};

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  // por porta: duas baterias em portas diferentes não apagam os artefatos uma da outra
  outputDir: join(AQUI, "saida", `resultados-${PORTA}`),
  // os scripts do protótipo rodavam um depois do outro e medem tempos e gestos: sem paralelismo
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // cada script é um teste só, que segue até o fim; a varredura e o tour passam por centenas de telas
  timeout: 20 * 60 * 1000,
  reporter: [["list"], ["html", { outputFolder: join(AQUI, "saida", `relatorio-${PORTA}`), open: "never" }]],
  use: {
    baseURL: ORIGEM,
    // o padrão do Playwright em Python: 30 s por ação e por navegação
    actionTimeout: 30000,
    navigationTimeout: 30000,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        // como o `p.chromium.launch()` do protótipo: Chromium puro, sem perfil de dispositivo
        browserName: "chromium",
        launchOptions: { args: ARGS, ...(process.env.LIFEOS_CHROME ? { executablePath: process.env.LIFEOS_CHROME } : {}) },
      },
    },
  ],
  webServer: {
    command: "npm start",
    cwd: join(AQUI, ".."),
    url: `${ORIGEM}/index.html`,
    reuseExistingServer: false,
    timeout: 60000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      LIFEOS_PORTA: String(PORTA),
      LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
      LIFEOS_CONFIG: pasta("config"),
      LIFEOS_DADOS: pasta("dados"),
      LIFEOS_COFRE: existsSync(COFRE) ? COFRE : pasta("cofre"),
      LIFEOS_MOTOR: "simulado",
      // os apps de projeto: o código numa pasta temporária, os processos numa faixa de teste, e o aceite de confiança
      // do Claude Code num .claude.json de mentira
      LIFEOS_APPS_PASTA: pasta("apps"),
      LIFEOS_APPS_PORTAS: `${PORTA + 2}-${PORTA + 9}`,
      LIFEOS_CLAUDE_JSON: join(TMP, "claude.json"),
      LIFEOS_RELOGIO: RELOGIO,
      LIFEOS_LOG: "warn",
    },
  },
});
