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
    return { fm: (m.data ?? {}) as Record<string, unknown>, corpo: m.content.replace(/^\n/, "") };
  } catch {
    // frontmatter quebrado: a nota aparece com o aviso, e o texto inteiro vira corpo
    return { fm: { __frontmatter_invalido: true }, corpo: texto };
  }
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
