// O guia de demonstração: os componentes vivos, servidos pela ponte em 127.0.0.1:7731/apps/_kit/guia/ e mostrados num
// iframe pela página "Guia de estilo" do LifeOS (front/assets/paginas/guia.js), que manda o tema por postMessage.
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/guia",
  base: "/apps/_kit/guia/",
  oxc: { jsx: { runtime: "automatic" } },
  build: { outDir: "../../dist/guia", emptyOutDir: true, sourcemap: false },
});
