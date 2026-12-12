// Roda antes do `npm start` da raiz: constrói o kit (ui/dist, servido em /apps/_kit/) quando falta o build ou quando
// algum fonte é mais novo que ele. Nunca impede a ponte de subir: se o build falhar, só avisa (o LifeOS funciona sem
// o kit; só o guia dos componentes e os apps que o buscam ficam sem ele).
import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const mtime = (p) => { try { return statSync(p).mtimeMs; } catch { return 0; } };
const maisNovo = (p) => {
  const st = statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...readdirSync(p).map((f) => maisNovo(join(p, f))));
};
const fontes = Math.max(maisNovo(join(AQUI, "src")), ...["package.json", "vite.config.ts", "vite.guia.config.ts", "tsconfig.json", "tsconfig.tipos.json"].map((f) => mtime(join(AQUI, f))));
const build = Math.min(...["index.js", "tokens.css", "kit.css", join("guia", "index.html")].map((f) => mtime(join(AQUI, "dist", f))));
if (build && build >= fontes) process.exit(0);
try {
  execFileSync("npm", ["run", "build", "--silent"], { cwd: AQUI, stdio: ["ignore", "ignore", "inherit"], timeout: 120000 });
  console.log("[ui] kit construído em ui/dist");
} catch {
  console.warn("[ui] não deu para construir o kit (npm run build -w ui): a ponte sobe sem ele");
}
