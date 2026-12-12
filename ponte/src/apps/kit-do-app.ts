import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { PASTA_DO_KIT } from "../artefatos/kit.ts";

/**
 * Como o kit `@lifeos/ui` chega ao build de um app plugin (docs/reestruturacao/spec.md §8; onda 2.3). O app tem de ser
 * portátil (nada de caminho do repositório do LifeOS), então o kit mora DENTRO da pasta do app, em
 * `tela/vendor/lifeos-ui/` (o `package.json` do kit e o `dist/` sem o guia nem os mapas), e a tela depende dele por
 * `"@lifeos/ui": "file:vendor/lifeos-ui"` (com `install-links=true` no `tela/.npmrc`: o npm copia a pasta, como faria
 * com um pacote do registro). O Dockerfile copia `tela/vendor/` antes do `npm ci`: o build não precisa do LifeOS nem
 * da rede para o kit, e o app exportado leva o kit junto.
 *
 * Antes de cada subida (instalar, ligar, reconstruir), o LifeOS põe ali o kit que ele serve em `/apps/_kit/` (o build de
 * `ui/`), só quando mudou. Uma pasta e não um `.tgz`: o `package-lock.json` guarda o `integrity` de um `.tgz` e o
 * `npm ci` recusa (ou, com o cache, instala o velho) quando o kit muda; a pasta não tem `integrity`.
 *
 * Só para os apps cuja tela pede o kit assim; os outros ficam como estão. Sem o build do kit na máquina, a pasta que já
 * estiver no app fica (e, se não houver nenhuma, o Dockerfile do modelo para com o que fazer).
 */

export const KIT_NO_APP = join("tela", "vendor", "lifeos-ui");
export const DEPENDENCIA_DO_KIT = "file:vendor/lifeos-ui";

/** Os campos do `package.json` do kit que vão para o app (sem scripts nem dependências de desenvolvimento). */
const CAMPOS = ["name", "version", "description", "type", "main", "types", "exports", "files", "sideEffects", "peerDependencies"];

export type KitNoApp = "nao-usa" | "sem-kit" | "igual" | "copiado";

/** A tela do app pede o kit pela pasta `tela/vendor/lifeos-ui`? */
export function appUsaOKit(pastaDoApp: string): boolean {
  try {
    const pj = JSON.parse(readFileSync(join(pastaDoApp, "tela", "package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;
    return [pj.dependencies, pj.devDependencies].some((d) => d?.["@lifeos/ui"] === DEPENDENCIA_DO_KIT);
  } catch {
    return false;
  }
}

/** Os arquivos do kit que vão para o app: `dist/**` sem o guia de demonstração nem os `.map` (caminhos com `/`). */
function arquivosDoDist(dist: string): string[] {
  const fora: string[] = [];
  const andar = (p: string) => {
    for (const d of readdirSync(p, { withFileTypes: true })) {
      const c = join(p, d.name);
      const rel = relative(dist, c).split(sep).join("/");
      if (d.isDirectory()) {
        if (rel !== "guia") andar(c);
      } else if (d.isFile() && !d.name.endsWith(".map")) fora.push(rel);
    }
  };
  andar(dist);
  return fora.sort();
}

/** O conteúdo que o app deve ter: `caminho relativo → bytes`. `null` se o kit não está construído. */
function conteudoDoKit(dist: string): Map<string, Buffer> | null {
  const raiz = dirname(dist);
  if (!existsSync(join(dist, "index.js")) || !existsSync(join(dist, "kit.css")) || !existsSync(join(raiz, "package.json"))) return null;
  const pj = JSON.parse(readFileSync(join(raiz, "package.json"), "utf8")) as Record<string, unknown>;
  const enxuto = Object.fromEntries(CAMPOS.filter((k) => pj[k] !== undefined).map((k) => [k, pj[k]]));
  const m = new Map<string, Buffer>([["package.json", Buffer.from(`${JSON.stringify(enxuto, null, 2)}\n`)]]);
  for (const f of arquivosDoDist(dist)) m.set(`dist/${f}`, readFileSync(join(dist, ...f.split("/"))));
  return m;
}

/** A impressão de um conjunto de arquivos (nomes e bytes). */
function impressao(arquivos: Map<string, Buffer>): string {
  const h = createHash("sha256");
  for (const k of [...arquivos.keys()].sort()) h.update(k).update("\0").update(arquivos.get(k)!).update("\0");
  return h.digest("hex");
}

/** O que já está em `tela/vendor/lifeos-ui/` (todos os arquivos), ou `null`. */
function conteudoNoApp(destino: string): Map<string, Buffer> | null {
  if (!existsSync(destino)) return null;
  const m = new Map<string, Buffer>();
  const andar = (p: string) => {
    for (const d of readdirSync(p, { withFileTypes: true })) {
      const c = join(p, d.name);
      if (d.isDirectory()) andar(c);
      else if (d.isFile()) m.set(relative(destino, c).split(sep).join("/"), readFileSync(c));
    }
  };
  andar(destino);
  return m;
}

/**
 * Põe (ou atualiza) o kit em `<app>/tela/vendor/lifeos-ui/`. Devolve `nao-usa` (a tela não pede o kit), `sem-kit` (o
 * kit não está construído nesta máquina; o que houver no app fica), `igual` (já estava em dia) ou `copiado`.
 * `pastaDoKit`: o `dist/` do kit (padrão: o `ui/dist` que a ponte serve em `/apps/_kit/`).
 */
export function levarKitAoApp(pastaDoApp: string, pastaDoKit: string = PASTA_DO_KIT): KitNoApp {
  if (!appUsaOKit(pastaDoApp)) return "nao-usa";
  const novo = conteudoDoKit(pastaDoKit);
  if (!novo) return "sem-kit";
  const destino = join(pastaDoApp, KIT_NO_APP);
  const atual = conteudoNoApp(destino);
  if (atual && impressao(atual) === impressao(novo)) return "igual";
  // escreve ao lado e troca de uma vez: um build no meio nunca vê o kit pela metade
  const temp = `${destino}.novo-${process.pid}`;
  rmSync(temp, { recursive: true, force: true });
  for (const [rel, bytes] of novo) {
    const arq = join(temp, ...rel.split("/"));
    mkdirSync(dirname(arq), { recursive: true });
    writeFileSync(arq, bytes);
  }
  rmSync(destino, { recursive: true, force: true });
  renameSync(temp, destino);
  return "copiado";
}
