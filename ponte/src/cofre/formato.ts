import matter from "gray-matter";

/**
 * Ler e escrever o texto de uma nota (frontmatter YAML + corpo Markdown), e achar as ligações `[[...]]`.
 * Compartilhado pelas frentes cofre, índice, semente e domínio.
 */

export interface NotaBruta {
  fm: Record<string, unknown>;
  corpo: string;
}

export function analisarNota(texto: string): NotaBruta {
  try {
    // `{}` desliga o cache do gray-matter: com ele, um frontmatter quebrado lido pela segunda vez volta "válido" e vazio
    const m = matter(texto, {});
    return { fm: datasComoTexto((m.data ?? {}) as Record<string, unknown>), corpo: m.content.replace(/^\n/, "") };
  } catch {
    // frontmatter quebrado: a nota aparece com o aviso, e o texto inteiro vira corpo
    return { fm: { __frontmatter_invalido: true }, corpo: texto };
  }
}

/**
 * O YAML transforma `data: 2026-11-24` (sem aspas) num `Date`. Os schemas esperam texto: uma data pura volta a
 * `AAAA-MM-DD` e um instante vira ISO. Vale em qualquer profundidade (listas e objetos).
 */
function datasComoTexto<T>(v: T): T {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return v;
    const iso = v.toISOString();
    return (iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso) as T;
  }
  if (Array.isArray(v)) return v.map(datasComoTexto) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, datasComoTexto(x)])) as T;
  return v;
}

export function escreverNota(n: NotaBruta): string {
  const fm = Object.fromEntries(Object.entries(n.fm).filter(([k, v]) => v !== undefined && !k.startsWith("__")));
  if (!Object.keys(fm).length) return n.corpo.endsWith("\n") ? n.corpo : n.corpo + "\n";
  const corpo = n.corpo.endsWith("\n") ? n.corpo : n.corpo + "\n";
  return matter.stringify("\n" + corpo, fm);
}

/** `[[alvo]]`, `[[alvo|rótulo]]`, `[[alvo#seção]]`, `![[embutido]]`. Devolve os alvos, sem duplicar. */
export function acharLigacoes(corpo: string): string[] {
  const vistos = new Set<string>();
  for (const m of corpo.matchAll(/!?\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g)) {
    const alvo = m[1]?.trim();
    if (alvo) vistos.add(alvo);
  }
  return [...vistos];
}

/** Troca as ligações para `de` por `para` (sem extensão `.md`), mantendo seção e rótulo. */
export function reescreverLigacoes(corpo: string, de: string, para: string): string {
  const tira = (s: string) => s.replace(/\.md$/, "");
  const alvos = new Set([tira(de), tira(de).split("/").pop()!]);
  return corpo.replace(/(!?)\[\[([^\]|#\n]+)((?:#[^\]|\n]*)?(?:\|[^\]\n]*)?)\]\]/g, (todo, ex: string, alvo: string, resto: string) =>
    alvos.has(tira(alvo.trim())) ? `${ex}[[${tira(para)}${resto}]]` : todo,
  );
}
