// O build da biblioteca: dist/index.js, dist/tokens.js e dist/tokens.css.
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const ler = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  build: {
    lib: { entry: { index: "src/index.ts", tokens: "src/tokens.ts" }, formats: ["es"] },
    rolldownOptions: { external: [/^react(-dom)?(\/.*)?$/] },
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
  },
  plugins: [
    {
      name: "lifeos-css-do-kit",
      generateBundle() {
        const tokens = ler("./src/tokens.css");
        this.emitFile({ type: "asset", fileName: "tokens.css", source: tokens });
      },
    },
  ],
});
