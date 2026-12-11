import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador do app de projeto (`tests/e2e/apps-projeto.spec.ts`, docs/apps-projeto.md): o arquivo sobe a
 * sua ponte (portas 8040–8049), sem a ponte da bateria (`playwright.config.ts`).
 *
 *   npx playwright test --config tests/e2e/apps-projeto.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /apps-projeto\.spec\.ts$/,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
