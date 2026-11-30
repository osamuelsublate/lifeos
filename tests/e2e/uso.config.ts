import { defineConfig } from "@playwright/test";

/**
 * Os testes de navegador do uso do plano (`uso-*`, `insights-*`, `config-ajustes`): cada arquivo sobe a sua ponte
 * isolada (casca-ajuda.ts), com pastas temporárias, `LIFEOS_COFRE` e `LIFEOS_CLAUDE_JSON` próprios. O `uso-plano`
 * usa um motor do Claude de teste (uso-servidor.ts): nada chama o Claude.
 *
 *   npx playwright test --config tests/e2e/uso.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /(uso|insights)-.*\.spec\.ts$|config-ajustes\.spec\.ts$/,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
