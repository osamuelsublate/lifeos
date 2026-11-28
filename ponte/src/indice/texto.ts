/**
 * Utilidades de texto do índice: normalizar sem acento, achar e marcar os termos de uma busca, o título e o resumo
 * de uma nota (as mesmas regras de `tituloDe` e `resumoDe` do front, em `paginas/_widgets.js`).
 */

import { substituirLigacoes } from "../cofre/formato.ts";

const LETRA =/[\p{L}\p{N}]/u;

/** Sem acento e em minúsculas: "Coração" → "coracao". */
export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Os termos de uma busca livre, já normalizados (só letras e números; o resto separa). */
export function termosDe(q: string): string[] {
  return [...new Set(normalizar(q).match(/[\p{L}\p{N}]+/gu) ?? [])];
}

export function escaparHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** A versão normalizada e, para cada caractere dela, onde ele começa e termina no original. */
function normalizarComMapa(s: string): { norm: string; ini: number[]; fim: number[] } {
  let norm = "";
  const ini: number[] = [];
  const fim: number[] = [];
  let i = 0;
  for (const ch of s) {
    const n = normalizar(ch);
    for (let k = 0; k < n.length; k++) {
      ini.push(i);
      fim.push(i + ch.length);
    }
    norm += n;
    i += ch.length;
  }
  return { norm, ini, fim };
}

/** Os trechos `[ini, fim)` do original onde algum termo começa uma palavra (busca por prefixo, sem acento). */
export function acharTermos(linha: string, termos: string[]): Array<[number, number]> {
  if (!termos.length) return [];
  const { norm, ini, fim } = normalizarComMapa(linha);
  const achados: Array<[number, number]> = [];
  for (const t of termos) {
    let p = norm.indexOf(t);
    while (p >= 0) {
      if (p === 0 || !LETRA.test(norm[p - 1]!)) achados.push([ini[p]!, fim[p + t.length - 1]!]);
      p = norm.indexOf(t, p + 1);
    }
  }
  achados.sort((a, b) => a[0] - b[0]);
  const juntos: Array<[number, number]> = [];
  for (const a of achados) {
    const u = juntos[juntos.length - 1];
    if (u && a[0] <= u[1]) u[1] = Math.max(u[1], a[1]);
    else juntos.push([a[0], a[1]]);
  }
  return juntos;
}

/** A linha com os termos em `<mark>`, já escapada, recortada em volta do primeiro achado (como o painel Buscar). */
export function marcarLinha(linha: string, termos: string[], antes = 28, depois = 90): string | null {
  const achados = acharTermos(linha, termos);
  if (!achados.length) return null;
  const ini = Math.max(0, achados[0]![0] - antes);
  const fim = Math.min(linha.length, achados[achados.length - 1]![1] + depois);
  let out = ini > 0 ? "…" : "";
  let pos = ini;
  for (const [a, b] of achados) {
    if (b <= ini || a >= fim) continue;
    out += escaparHtml(linha.slice(pos, Math.max(pos, a))) + "<mark>" + escaparHtml(linha.slice(Math.max(pos, a), Math.min(b, fim))) + "</mark>";
    pos = Math.min(b, fim);
  }
  out += escaparHtml(linha.slice(pos, fim)) + (fim < linha.length ? "…" : "");
  return out.trim();
}

/** As até `max` linhas do corpo onde algum termo aparece, marcadas. */
export function linhasComTermos(corpo: string, termos: string[], max = 3): string[] {
  const out: string[] = [];
  if (!termos.length) return out;
  for (const l of corpo.split("\n")) {
    const m = marcarLinha(l, termos);
    if (m) out.push(m);
    if (out.length >= max) break;
  }
  return out;
}

/** O nome do arquivo sem pasta e sem `.md`. */
export const nomeCurto = (caminho: string) => caminho.split("/").pop()!.replace(/\.md$/i, "");

/** `# Título` do corpo, se houver; senão, o nome do arquivo. */
export function tituloDoCorpo(corpo: string, caminho: string): string {
  return (/^#\s+(.+)$/m.exec(corpo)?.[1] ?? nomeCurto(caminho)).trim();
}

/**
 * `[[pasta/nota|rótulo]]` → `rótulo`; `[[pasta/nota.md]]` → `nota`. Pelo varredor linear de `formato.ts` (a regex
 * de antes era cúbica numa linha com `[[a` repetido).
 */
function ligacoesComoTexto(linha: string): string {
  return substituirLigacoes(
    linha,
    (l) => {
      const barra = l.dentro.indexOf("|");
      const x = barra < 0 ? l.dentro : l.dentro.slice(0, barra);
      const y = barra < 0 ? "" : l.dentro.slice(barra + 1);
      return y || x.split("/").pop()!.replace(/\.md$/, "");
    },
    (primeiro) => primeiro !== "|",
  );
}

/** A primeira linha com pelo menos quatro palavras que não é "chave: valor", sem Markdown, até 120 caracteres. */
export function resumoDe(corpo: string): string {
  for (const l of corpo.split("\n")) {
    const t = ligacoesComoTexto(l.replace(/^[#>\-*\d.\s]+/, ""))
      .replace(/[*_`]/g, "")
      .trim();
    if (t.split(/\s+/).length >= 4 && !/^\w+:\s/.test(t)) return t.length > 120 ? t.slice(0, 117).trimEnd() + "…" : t;
  }
  return "";
}

/** As `#tags` escritas no texto (fora de blocos de código), em minúsculas. */
export function tagsDoCorpo(corpo: string): string[] {
  const out = new Set<string>();
  let codigo = false;
  for (const l of corpo.split("\n")) {
    if (/^\s*(```|~~~)/.test(l)) codigo = !codigo;
    if (codigo) continue;
    for (const m of l.matchAll(/(^|[\s(])#([\p{L}][\p{L}\p{N}_/-]*)/gu)) out.add(m[2]!.toLowerCase());
  }
  return [...out];
}
