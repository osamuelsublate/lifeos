import { existsSync, lstatSync, readlinkSync, realpathSync as realpathJs } from "node:fs";

// o `realpath` do sistema (o mesmo resultado, links seguidos até o fim): o de JS faz um `lstat` por pedaço do caminho, e
// ler as 1.378 tarefas do cofre de demonstração passava a maior parte do tempo nele
const realpathSync = realpathJs.native;
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { ErroDaPonte } from "../nucleo/erros.ts";

/**
 * Caminhos do cofre. Todo caminho que entra pela API é relativo à raiz, com `/`. Aqui ele é conferido antes de
 * qualquer leitura ou escrita: nada de `..`, caminho absoluto, link simbólico para fora, `.git/` ou `.lixeira/`.
 */

export const PASTA_LIXEIRA = ".lixeira";

/** Pastas que a API do usuário nunca move, renomeia nem exclui (prompt §4.1, docs/07-memoria.md §4.3). */
export const PASTAS_FIXAS = new Set(["entrada", "ideias"]);

const proibido = (mensagem: string) => new ErroDaPonte(403, "caminho_proibido", mensagem);

/** Normaliza para o formato do cofre (`a/b/c.md`), sem resolver nada no disco. Lança se o caminho for perigoso. */
export function normalizar(caminho: string, opcoes: { lixeira?: boolean } = {}): string {
  if (typeof caminho !== "string") throw proibido("Caminho inválido.");
  if (caminho.includes("\0")) throw proibido("Caminho inválido.");
  if (caminho.includes("\\")) throw proibido("Use / nos caminhos do cofre.");
  if (caminho.startsWith("/") || /^[a-zA-Z]:/.test(caminho) || caminho.startsWith("~")) {
    throw proibido("O caminho precisa ser relativo à pasta do cofre.");
  }
  const partes = caminho.split("/").filter((p) => p !== "" && p !== ".");
  for (const p of partes) {
    if (p === "..") throw proibido("Esse caminho sai da pasta do cofre.");
    if (p.toLowerCase() === ".git") throw proibido("A pasta .git é do git: o LifeOS não mexe nela.");
  }
  if (!opcoes.lixeira && partes[0]?.toLowerCase() === PASTA_LIXEIRA) {
    throw proibido("A lixeira só muda por Excluir e Restaurar.");
  }
  return partes.join("/");
}

const lstatOuNulo = (c: string) => {
  try {
    return lstatSync(c);
  } catch {
    return null;
  }
};

/**
 * Onde o caminho cai de verdade no disco: o `realpath` da parte mais funda que existe (o próprio caminho, se existe;
 * senão o pai, o avô…), mais o resto. Pelo `lstat`, que não segue o link: um link simbólico pendurado (o alvo ainda
 * não existe) não some como "não existe" — ele é seguido à mão até o alvo, e uma escrita por ele cairia lá.
 */
export function realDoQueExiste(abs: string, saltos = 0): string {
  if (saltos > 40) throw proibido("Esse caminho tem links simbólicos demais.");
  let atual = abs;
  const resto: string[] = [];
  for (;;) {
    const st = lstatOuNulo(atual);
    if (st) {
      if (!st.isSymbolicLink()) return join(realpathSync(atual), ...resto);
      try {
        return join(realpathSync(atual), ...resto);
      } catch {
        // link pendurado: o alvo, a partir da pasta real do link
        const alvo = resolve(realpathSync(dirname(atual)), readlinkSync(atual));
        return join(realDoQueExiste(alvo, saltos + 1), ...resto);
      }
    }
    const pai = dirname(atual);
    if (pai === atual) return abs;
    resto.unshift(basename(atual));
    atual = pai;
  }
}

function dentro(raizReal: string, real: string): string | null {
  if (real === raizReal) return "";
  const rel = relative(raizReal, real);
  if (!rel || rel.startsWith("..") || rel.startsWith(sep + sep) || /^[a-zA-Z]:/.test(rel) || rel.startsWith("/")) return null;
  return rel.split(sep).join("/");
}

/**
 * Resolve um caminho do cofre para o caminho absoluto, conferindo no disco que ele (ou o pai mais fundo que existe)
 * não aponta para fora por um link simbólico, nem para dentro de `.git/`.
 */
export function resolverNoCofre(raiz: string, caminho: string, opcoes: { lixeira?: boolean } = {}): { abs: string; rel: string } {
  const rel = normalizar(caminho, opcoes);
  const raizReal = existsSync(raiz) ? realpathSync(raiz) : raiz;
  const abs = rel ? join(raiz, ...rel.split("/")) : raiz;
  const real = realDoQueExiste(abs);
  const relReal = dentro(raizReal, real);
  if (relReal === null) throw proibido("Esse caminho aponta para fora do cofre.");
  const primeiro = relReal.split("/")[0]?.toLowerCase();
  if (relReal.split("/").some((p) => p.toLowerCase() === ".git")) throw proibido("A pasta .git é do git: o LifeOS não mexe nela.");
  if (!opcoes.lixeira && primeiro === PASTA_LIXEIRA) throw proibido("A lixeira só muda por Excluir e Restaurar.");
  return { abs, rel };
}

/** Arquivos temporários (os nossos e os de editores), que o observador e o git ignoram. */
export function ehTemporario(nome: string): boolean {
  return (
    nome.includes(".lifeos-tmp-") ||
    nome.endsWith("~") ||
    nome.endsWith(".swp") ||
    nome.endsWith(".swx") ||
    nome.endsWith(".tmp") ||
    nome.startsWith(".#") ||
    nome === "4913" ||
    nome === ".DS_Store"
  );
}

/** O que o observador e as listagens nunca olham. */
export function ehIgnorado(rel: string): boolean {
  const partes = rel.split("/");
  if (partes[0] === PASTA_LIXEIRA) return true;
  return partes.some((p) => p === ".git" || p === "node_modules" || ehTemporario(p));
}

/** "Encanador da casa" → "encanador-da-casa" (sem acento, minúsculas, hífens). */
export function slug(texto: string, max = 60): string {
  const s = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
  return s || "nota";
}

export const nomeDe = (rel: string) => rel.split("/").pop() ?? rel;
export const pastaDe = (rel: string) => rel.split("/").slice(0, -1).join("/");
export const juntar = (...partes: string[]) => partes.filter(Boolean).join("/");
