// A tela do app. `base` é o prefixo do app no portão (LIFEOS_BASE, ex.: /apps/meu-app/), que o Dockerfile passa no
// build: os arquivos e a API ficam todos embaixo dele. No `npm run dev`, a API vai para o servidor em 127.0.0.1:8080.
import { defineConfig } from "vite";

const base = (process.env.LIFEOS_BASE || "/").replace(/\/?$/, "/");

export default defineConfig({
  base,
  oxc: { jsx: { runtime: "automatic" } },
  build: { outDir: "dist", emptyOutDir: true, sourcemap: false },
  server: { host: "127.0.0.1", proxy: { [`${base}api`]: { target: "http://127.0.0.1:8080" } } },
});
