/**
 * CSV dos apps (`financas/lancamentos/AAAA-MM.csv`, `treino/registro.csv`): RFC 4180, com aspas, vírgula ou ponto e
 * vírgula (o separador é o que aparece mais na primeira linha). Os valores que parecem número viram número.
 */

export function separadorDe(texto: string): string {
  const primeira = texto.split(/\r?\n/, 1)[0] ?? "";
  const conta = (c: string) => primeira.split(c).length - 1;
  return [",", ";", "\t"].sort((a, b) => conta(b) - conta(a))[0]!;
}

/** As linhas cruas (listas de células). */
export function lerCelulas(texto: string, sep = separadorDe(texto)): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let cel = "";
  let aspas = false;
  const t = texto.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (aspas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cel += '"';
          i++;
        } else aspas = false;
      } else cel += c;
      continue;
    }
    if (c === '"' && cel === "") aspas = true;
    else if (c === sep) {
      linha.push(cel);
      cel = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      linha.push(cel);
      cel = "";
      if (linha.some((x) => x !== "")) linhas.push(linha);
      linha = [];
    } else cel += c;
  }
  linha.push(cel);
  if (linha.some((x) => x !== "")) linhas.push(linha);
  return linhas;
}

const NUM = /^-?\d+(?:\.\d+)?$/;

/** Linhas com cabeçalho, como objetos. `numeros: false` deixa tudo texto. */
export function lerCsv(texto: string, op: { numeros?: boolean } = {}): { colunas: string[]; linhas: Array<Record<string, unknown>> } {
  const [cab, ...resto] = lerCelulas(texto);
  if (!cab) return { colunas: [], linhas: [] };
  const colunas = cab.map((c) => c.trim());
  const linhas = resto.map((cels) => {
    const o: Record<string, unknown> = {};
    colunas.forEach((c, i) => {
      const v = (cels[i] ?? "").trim();
      o[c] = op.numeros !== false && NUM.test(v) ? Number(v) : v;
    });
    return o;
  });
  return { colunas, linhas };
}

const celula = (v: unknown): string => {
  const s = v === null || v === undefined ? "" : typeof v === "number" ? String(v) : String(v);
  return /[",;\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function escreverCsv(colunas: string[], linhas: Array<Record<string, unknown>>): string {
  return [colunas.map(celula).join(","), ...linhas.map((l) => colunas.map((c) => celula(l[c])).join(","))].join("\n") + "\n";
}
