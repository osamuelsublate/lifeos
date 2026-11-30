import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador do cofre vazio (`tests/e2e/vazio-*.spec.ts`): cada arquivo sobe a sua ponte com o cofre vazio
 * (`subirPonte(porta, { comeco: "vazio" })`, casca-ajuda.ts) e o motor simulado, numa porta da faixa 7900–7919.
 *
 *   npx playwright test --config tests/e2e/vazio.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /vazio-.*\.spec\.ts$/,
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
