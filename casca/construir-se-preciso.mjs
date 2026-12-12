// Roda antes do `npm start` (e do `npm run dev`) da raiz, depois do do kit: constrói a casca (casca/dist, a tela que a
// ponte serve em /) quando falta o build ou quando algum fonte dela ou do kit (ui/src, que ela usa direto) é mais novo
// que ele. Nunca impede a ponte de subir: se o build falhar, só avisa (e um build antigo, se houver, continua servido).
import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const mtime = (p) => { try { return statSync(p).mtimeMs; } catch { return 0; } };
const maisNovo = (p) => {
  let st;
  try { st = statSync(p); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...readdirSync(p).map((f) => maisNovo(join(p, f))));
};
const fontes = Math.max(
  maisNovo(join(AQUI, "src")),
  maisNovo(join(AQUI, "public")),
  maisNovo(join(AQUI, "..", "ui", "src")),
  ...["index.html", "package.json", "vite.config.ts", "tsconfig.json"].map((f) => mtime(join(AQUI, f))),
);
const build = mtime(join(AQUI, "dist", "index.html"));
if (build && build >= fontes) process.exit(0);
try {
  execFileSync("npm", ["run", "build", "--silent"], { cwd: AQUI, stdio: ["ignore", "ignore", "inherit"], timeout: 120000 });
  console.log("[casca] tela construída em casca/dist");
} catch {
  console.warn("[casca] não deu para construir a tela (npm run build -w casca): a ponte sobe com o build que houver");
}
