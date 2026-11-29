import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador da frente casca (`tests/e2e/casca-*.spec.ts`). Cada arquivo sobe a sua ponte isolada
 * (casca-ajuda.ts), com o cofre de demonstração e o motor simulado, numa porta da faixa 7850–7859.
 *
 *   npx playwright test --config tests/e2e/casca.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /(casca|seguranca)-.*\.spec\.ts$/,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
