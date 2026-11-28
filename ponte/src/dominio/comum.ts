import matter from "gray-matter";
import { randomBytes } from "node:crypto";
import { servico, type Autor, type NotaLida, type ServicoCofre, type ServicoGit } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";
import type { Operacao } from "../nucleo/eventos.ts";

/** O que as rotas do domínio gravam em nome de quem clicou. */
export const VOCE: Autor = { tipo: "voce" };

/** O cofre, pego na hora (a frente cofre registra o serviço; nos testes, um dublê). */
export function cofreDe(ctx: Contexto): ServicoCofre {
  const c = ctx.servicos.get("cofre") as ServicoCofre | undefined;
  if (!c) throw new ErroDaPonte(503, "cofre_indisponivel", "O cofre ainda não está pronto. Confira a pasta em Configurações.");
  return c;
}

export const gitDe = (ctx: Contexto) => ctx.servicos.get("git") as ServicoGit | undefined;

export function emitir(ctx: Contexto, recurso: string, op: Operacao, id: string | number | undefined, dado?: unknown) {
  ctx.eventos.mudou({ recurso, id: id === undefined ? undefined : String(id), op, dado });
}

/** Os arquivos de uma pasta do cofre (caminhos a partir da raiz), com a extensão pedida. Pasta que não existe: nada. */
export async function arquivosDe(cofre: ServicoCofre, pasta: string, extensao: string, recursivo = true): Promise<string[]> {
  try {
    if (!(await cofre.existe(pasta))) return [];
    const lista = await cofre.listar(pasta, { recursivo });
    return lista
      .map((c) => c.replace(/\\/g, "/").replace(/^\.\//, ""))
      .map((c) => (c.startsWith(pasta + "/") ? c : `${pasta}/${c}`))
      .filter((c) => c.endsWith(extensao))
      .sort();
  } catch {
    return [];
  }
}

/** Lê várias notas em paralelo; a que falhar fica de fora (aparece na Memória como "para rever"). */
export async function lerNotas(cofre: ServicoCofre, caminhos: string[]): Promise<NotaLida[]> {
  const lidas = await Promise.all(caminhos.map((c) => cofre.lerNota(c).then((n) => normalizarNota(n), () => null)));
  return lidas.filter((n): n is NotaLida => n !== null);
}

export async function lerNotaSeExiste(cofre: ServicoCofre, caminho: string): Promise<NotaLida | null> {
  if (!(await cofre.existe(caminho).catch(() => false))) return null;
  try {
    return normalizarNota(await cofre.lerNota(caminho));
  } catch {
    return null;
  }
}

export async function lerTextoSeExiste(cofre: ServicoCofre, caminho: string): Promise<string | null> {
  if (!(await cofre.existe(caminho).catch(() => false))) return null;
  try {
    return await cofre.lerTexto(caminho);
  } catch {
    return null;
  }
}

/** Linhas de um `.jsonl`; a linha quebrada é pulada. */
export async function lerJsonl<T = Record<string, unknown>>(cofre: ServicoCofre, caminho: string): Promise<T[]> {
  const t = await lerTextoSeExiste(cofre, caminho);
  if (!t) return [];
  const r: T[] = [];
  for (const linha of t.split("\n")) {
    if (!linha.trim()) continue;
    try {
      r.push(JSON.parse(linha) as T);
    } catch {
      /* linha quebrada: o resto do registro continua valendo */
    }
  }
  return r;
}

function normalizarNota(n: NotaLida): NotaLida {
  return { ...n, fm: normalizarValor(n.fm) as Record<string, unknown> };
}

/** O YAML transforma `2026-11-28` (sem aspas) em `Date`; aqui volta a ser texto. */
export function normalizarValor(v: unknown): unknown {
  if (v instanceof Date) {
    const iso = v.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso;
  }
  if (Array.isArray(v)) return v.map(normalizarValor);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalizarValor(x)]));
  return v;
}

/** Tira `undefined` em qualquer nível (o YAML não sabe gravar). */
export function limpar<T>(v: T): T {
  if (Array.isArray(v)) return v.filter((x) => x !== undefined).map(limpar) as T;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return Object.fromEntries(
      Object.entries(v)
        .filter(([, x]) => x !== undefined)
        .map(([k, x]) => [k, limpar(x)]),
    ) as T;
  }
  return v;
}

/** YAML solto (fora de uma nota), com o mesmo motor do frontmatter. */
export function lerYaml(texto: string): unknown {
  const m = matter(`---\n${texto}\n---\n`, {});
  return normalizarValor(structuredClone(m.data));
}
export function escreverYaml(dado: Record<string, unknown>): string {
  const s = matter.stringify("", limpar(dado));
  return s.replace(/^---\n/, "").replace(/\n---\n*$/, "\n");
}

export function slug(s: string, padrao = "item"): string {
  return (
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || padrao
  );
}

export const idAleatorio = (prefixo: string) => `${prefixo}${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;

/** Fila por chave: duas gravações no mesmo recurso nunca se cruzam (ids sequenciais, merge de preferências). */
const filas = new Map<string, Promise<unknown>>();
export function emFila<T>(chave: string, f: () => Promise<T>): Promise<T> {
  const antes = filas.get(chave) ?? Promise.resolve();
  const agora = antes.then(f, f);
  filas.set(
    chave,
    agora.catch(() => undefined),
  );
  return agora;
}

/** Primeira maiúscula, como o protótipo grava nomes de lista e agenda. */
export const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const naoAchou = (oque: string) => new ErroDaPonte(404, "nao_encontrado", `${oque} não encontrado.`);
export const invalido = (m: string) => new ErroDaPonte(400, "invalido", m);
export const conflito = (m: string) => new ErroDaPonte(409, "conflito", m);

/** Usa um serviço opcional sem lançar. */
export function talvez<T>(ctx: Contexto, chave: string): T | undefined {
  try {
    return servico<T>(ctx, chave);
  } catch {
    return undefined;
  }
}
