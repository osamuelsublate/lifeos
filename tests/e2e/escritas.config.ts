import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador das escritas otimistas (`tests/e2e/escritas-*.spec.ts`): duas edições seguidas de uma
 * tarefa, duas gravações seguidas de uma nota, e a aprovação já decidida em outra aba. Cada arquivo sobe a sua ponte
 * isolada (casca-ajuda.ts), com o cofre de demonstração e o motor simulado, numa porta da faixa 7960–7969.
 *
 *   npx playwright test --config tests/e2e/escritas.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /escritas-.*\.spec\.ts$/,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
