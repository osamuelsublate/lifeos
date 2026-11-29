import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador da frente entregas e aprovações (`entregas-*.spec.ts`, `aprovacoes-*.spec.ts`). Cada arquivo
 * sobe a sua ponte isolada (casca-ajuda.ts), com o cofre de demonstração e o motor simulado, numa porta da faixa
 * 7900–7909.
 *
 *   npx playwright test --config tests/e2e/entregas.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /(entregas|aprovacoes)-.*\.spec\.ts$/,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
