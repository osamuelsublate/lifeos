import { defineConfig } from "vitest/config";
// ponte/: os testes da ponte (node). ui/: os do kit @lifeos/ui (os de componente pedem jsdom no próprio arquivo).
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  test: { include: ["ponte/**/*.test.ts", "ui/**/*.test.{ts,tsx}"], setupFiles: ["ponte/_ambiente.ts"], environment: "node", testTimeout: 15000 },
});
