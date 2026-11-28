import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador da frente e-mail (`tests/e2e/email-*.spec.ts`), sem a ponte da bateria: cada arquivo sobe
 * a sua (email-ajuda.ts), com o cofre de demonstração e o motor simulado, numa porta da faixa 7890–7899.
 *
 *   npx playwright test --config tests/e2e/email.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /email-.*\.spec\.ts$/,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
