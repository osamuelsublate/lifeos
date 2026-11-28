import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador da frente claude (`tests/e2e/claude-*.spec.ts`). Cada arquivo sobe a sua ponte isolada
 * (casca-ajuda.ts), com o cofre de demonstração e o motor simulado, numa porta da faixa 7910–7919.
 *
 *   npx playwright test --config tests/e2e/claude.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /claude-.*\.spec\.ts$/,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
