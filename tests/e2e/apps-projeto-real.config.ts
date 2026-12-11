import { defineConfig } from "@playwright/test";

/**
 * O teste de ponta a ponta do app de projeto com a ponte de verdade (`tests/e2e/apps-projeto-real.spec.ts`,
 * docs/apps-projeto.md): o arquivo sobe a sua ponte (portas 8110–8111) e os processos do app ficam na faixa 8100–8109.
 *
 *   npx playwright test --config tests/e2e/apps-projeto-real.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /apps-projeto-real\.spec\.ts$/,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" },
});
