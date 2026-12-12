// A casca nova do LifeOS (fase 7). O build sai em casca/dist e a ponte serve em 127.0.0.1:7730/nova/ (com o token
// injetado no index.html, como no front de hoje). O kit entra direto da fonte (ui/src): a casca não depende do build
// do ui/dist.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/nova/",
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@lifeos/ui": fileURLToPath(new URL("../ui/src/index.ts", import.meta.url)) } },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false, target: "es2022" },
});
