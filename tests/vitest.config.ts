import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["ponte/**/*.test.ts"], setupFiles: ["ponte/_ambiente.ts"], environment: "node", testTimeout: 15000 } });
