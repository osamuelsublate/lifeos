/**
 * Os testes de navegador (porte dos scripts Python de `tests/` do protótipo).
 *
 * O `webServer` sobe a ponte isolada: pastas temporárias para config, dados e cofre, motor simulado, porta de
 * `LIFEOS_PORTA_TESTE` (padrão 7740). Nunca as pastas reais do usuário, nunca a porta 7730, nunca `localhost`.
 *
 *   npm run test:e2e                     # na raiz: os 15
 *   npm run test:e2e -- calendario       # só um (ou alguns: filtro pelo nome do arquivo)
 */
import { defineConfig } from "@playwright/test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ARGS } from "./e2e/_comum.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PORTA = Number(process.env.LIFEOS_PORTA_TESTE ?? 7740);
const ORIGEM = `http://127.0.0.1:${PORTA}`;

// O config é lido no processo principal e em cada worker; só o principal cria (e apaga no fim) as pastas.
if (!process.env.LIFEOS_E2E_TMP) {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-e2e-"));
  process.env.LIFEOS_E2E_TMP = raiz;
  process.on("exit", () => rmSync(raiz, { recursive: true, force: true }));
}
const TMP = process.env.LIFEOS_E2E_TMP;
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
      LIFEOS_COFRE: pasta("cofre"),
      LIFEOS_MOTOR: "simulado",
      LIFEOS_LOG: "warn",
    },
  },
});
