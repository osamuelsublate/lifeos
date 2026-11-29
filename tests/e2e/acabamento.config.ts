import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador da frente acabamento (`tests/e2e/instalacao-*.spec.ts`): cada arquivo sobe a sua ponte, numa
 * porta da faixa 7970–7979, sem a ponte da bateria (`playwright.config.ts`).
 *
 *   npx playwright test --config tests/e2e/acabamento.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /instalacao-.*\.spec\.ts$/,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
