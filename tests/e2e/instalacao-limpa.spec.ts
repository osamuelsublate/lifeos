import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * A instalação limpa (fase 9, frente acabamento, portas 7970–7979): uma ponte sem nenhuma variável LIFEOS_* e com uma
 * pasta pessoal nova (HOME temporário), como numa máquina que acabou de clonar o repositório. O README diz: abrir
 * http://127.0.0.1:7730/, o assistente da primeira vez cria o cofre, as boas-vindas abrem, e o menu do perfil leva ao
 * tour completo.
 *
 *   npx playwright test --config tests/playwright.config.ts instalacao-limpa
 *
 * O chromium que a semente usa vem da pasta de navegadores do Playwright desta máquina (`PLAYWRIGHT_BROWSERS_PATH`),
 * para o teste não baixar outro na pasta pessoal temporária.
 */

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const PORTA = 7976;
const URL_ = `http://127.0.0.1:${PORTA}`;
const NAVEGADORES =
  process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright");

let casa = "";
let proc: ChildProcess | null = null;

test.beforeAll(async () => {
  casa = mkdtempSync(join(tmpdir(), "lifeos-limpa-"));
  const env: NodeJS.ProcessEnv = {};
  // nada de CLAUDE_CONFIG_DIR: o .claude.json desta instalação é o da pasta pessoal temporária, nunca o de verdade
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith("LIFEOS_") && k !== "CLAUDE_CONFIG_DIR") env[k] = v;
  Object.assign(env, { HOME: casa, LIFEOS_PORTA: String(PORTA), LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1), LIFEOS_LOG: "warn", PLAYWRIGHT_BROWSERS_PATH: NAVEGADORES });
  proc = spawn(process.execPath, ["--import", "tsx", "--disable-warning=ExperimentalWarning", join(RAIZ, "ponte/src/cli.ts")], {
    cwd: RAIZ,
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const fim = Date.now() + 30_000;
  for (;;) {
    if (proc.exitCode !== null) throw new Error(`a ponte saiu (código ${proc.exitCode}); a porta ${PORTA} está ocupada?`);
    try {
      const r = await fetch(`${URL_}/api/saude`);
      if (r.status === 401) break;
    } catch {
      /* ainda não subiu */
    }
    if (Date.now() > fim) throw new Error("a ponte não subiu");
    await new Promise((ok) => setTimeout(ok, 200));
  }
});

test.afterAll(async () => {
  const p = proc;
  if (p && p.exitCode === null) await new Promise<void>((ok) => (p.once("exit", () => ok()), p.kill("SIGTERM")));
  if (casa) rmSync(casa, { recursive: true, force: true });
});

test("máquina limpa: o assistente cria o cofre de demonstração e o menu do perfil leva ao tour completo", async ({ page }) => {
  test.setTimeout(180_000);
  let recusasDaEntrada = 0;
  page.on("response", (r) => {
    if (r.url().includes("/api/entrada") && r.status() === 409) recusasDaEntrada++;
  });

  await page.goto(`${URL_}/`);
  const assistente = page.locator(".janela-corpo.instalacao");
  await expect(assistente).toBeVisible();
  await expect(page.locator("#ins-pasta")).toHaveValue("~/lifeos");
  await expect(page.locator("#ins-claude")).not.toHaveText("Conferindo…");
  await page.waitForTimeout(1500);
  expect(page.locator(".bv"), "as boas-vindas esperam o cofre").toHaveCount(0);
  expect(recusasDaEntrada, "sem cofre, o Início pede /api/entrada uma vez, não em laço").toBeLessThan(4);

  await page.locator('input[name="ins-comeco"][value="demonstracao"]').check();
  await page.click("#ins-criar");
  // pronto, a página recarrega e abre as boas-vindas
  await expect(page.locator(".bv h2", { hasText: "LifeOS" })).toBeVisible({ timeout: 120_000 });
  await expect(page.locator(".janela-corpo.instalacao")).toHaveCount(0);
  await expect(page.locator("#topo-demo"), "o cofre de demonstração liga o motor simulado").toBeVisible();

  expect(existsSync(join(casa, "lifeos", "CLAUDE.md"))).toBe(true);
  expect(existsSync(join(casa, "lifeos", ".git"))).toBe(true);
  expect(JSON.parse(readFileSync(join(casa, ".config", "lifeos", "config.json"), "utf8"))).toMatchObject({ motor: "simulado" });
  // a pasta do cofre ficou confiável no Claude Code (no .claude.json da pasta pessoal desta instalação)
  expect(JSON.parse(readFileSync(join(casa, ".claude.json"), "utf8")).projects[join(casa, "lifeos")]).toMatchObject({ hasTrustDialogAccepted: true });

  // fecha as boas-vindas pelo teclado (no viewport menor da bateria, o chat flutuante cobre o "Explorar sozinho")
  await page.keyboard.press("Escape");
  await expect(page.locator(".bv")).toHaveCount(0);
  await page.click("#btn-eu");
  await page.click("#m-guia");
  await expect(page.locator(".guia-cap")).toHaveCount(42);
  await page.click("#guia-ir");
  await expect(page.locator(".tour-card")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".guia-faixa")).toContainText("tela 1 de 42");
});
