// A casca do LifeOS (React). O build sai em casca/dist e a ponte serve em 127.0.0.1:7730/ (com o token injetado no
// index.html). O kit entra direto da fonte (ui/src): a casca não depende do build do ui/dist. O que fica fora do build
// (o 3D, o worklet da voz, o tutorial) mora em public/ e vai para a raiz do dist como está.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@lifeos/ui": fileURLToPath(new URL("../ui/src/index.ts", import.meta.url)) } },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false, target: "es2022" },
});
