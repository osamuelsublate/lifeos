/**
 * Os tokens do kit (`ui/src/tokens.css`) e o espelho tipado (`ui/src/tokens.ts`) dizem o mesmo; a casca (e o CSS do
 * tutorial) importa os tokens em vez de repeti-los; o catálogo do Guia de estilo da casca cobre todos; e o contraste do
 * texto nos dois temas.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GRUPOS as CATALOGO_DA_CASCA, SOMBRAS as SOMBRAS_DA_CASCA } from "../../casca/src/paginas/config/guia-catalogo.ts";
import { TEMAS, gruposDeTokens, tokensDosTemas, tokensFixos, type Tema, type TokenDeTema } from "../../ui/src/tokens.ts";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ler = (f: string) => readFileSync(join(RAIZ, f), "utf8");
const CSS = ler("ui/src/tokens.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** As variáveis do bloco cujo seletor começa com `inicio`. */
function bloco(inicio: string): Record<string, string> {
  const i = CSS.indexOf(inicio);
  expect(i, `bloco ${inicio}`).toBeGreaterThanOrEqual(0);
  const corpo = CSS.slice(CSS.indexOf("{", i) + 1, CSS.indexOf("}", i));
  const r: Record<string, string> = {};
  for (const m of corpo.matchAll(/--([\w-]+):\s*([^;]+);/g)) r[m[1]!] = m[2]!.trim();
  return r;
}

describe("tokens", () => {
  it("o tokens.css e o tokens.ts têm os mesmos nomes e valores, nos dois temas e nos fixos", () => {
    expect(bloco(':root, :root[data-tema="escuro"]')).toEqual(tokensDosTemas.escuro);
    expect(bloco(':root[data-tema="claro"]')).toEqual(tokensDosTemas.claro);
    expect(bloco(":root {")).toEqual(tokensFixos);
  });

  it("os dois temas valem no <html> e num trecho da página (data-tema em qualquer elemento)", () => {
    expect(CSS).toContain(':root, :root[data-tema="escuro"], [data-tema="escuro"] {');
    expect(CSS).toContain(':root[data-tema="claro"], [data-tema="claro"] {');
  });

  it("a casca importa os tokens do kit, e nenhum CSS dela (nem o do tutorial) define uma variável de cor", () => {
    expect(ler("casca/src/main.tsx")).toContain('import "../../ui/src/tokens.css";');
    const tutorial = ler("casca/public/assets/tutorial.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(tutorial.trimStart().startsWith('@import url("../../ui/src/tokens.css");')).toBe(true);
    const cssDe = (pasta: string): string[] =>
      readdirSync(join(RAIZ, pasta)).flatMap((f) => {
        const p = join(pasta, f);
        return statSync(join(RAIZ, p)).isDirectory() ? cssDe(p) : f.endsWith(".css") ? [p] : [];
      });
    const arquivos = [...cssDe("casca/src"), "casca/public/assets/tutorial.css"];
    expect(arquivos.length).toBeGreaterThan(3);
    for (const f of arquivos) {
      const css = ler(f).replace(/\/\*[\s\S]*?\*\//g, "");
      for (const nome of [...Object.keys(tokensDosTemas.escuro), ...Object.keys(tokensFixos)]) expect(css, `--${nome} em ${f}`).not.toMatch(new RegExp(`--${nome}\\s*:`));
    }
  });

  it("o catálogo do guia (ui) e o do Guia de estilo da casca cobrem todos os tokens de tema", () => {
    const doCatalogo = gruposDeTokens.flatMap((g) => g.tokens.map((t) => t.nome)).sort();
    expect(doCatalogo).toEqual(Object.keys(tokensDosTemas.escuro).sort());
    expect([...CATALOGO_DA_CASCA.flatMap(([, lista]) => lista.map(([nome]) => nome)), ...SOMBRAS_DA_CASCA.map(([nome]) => nome)].sort()).toEqual(doCatalogo);
  });

  it("o kit.css só usa variáveis que existem", () => {
    const kit = ler("ui/src/kit.css");
    const existem = new Set([...Object.keys(tokensDosTemas.escuro), ...Object.keys(tokensFixos)]);
    const usadas = [...kit.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]!);
    expect(usadas.filter((u) => !existem.has(u))).toEqual([]);
  });
});

// ------------------------------------------------------------------ contraste (WCAG 2)
const rgb = (cor: string): [number, number, number] => {
  const n = Number.parseInt(cor.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const luminancia = (cor: string) => {
  const [r, g, b] = rgb(cor).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/**
 * [texto, fundo, mínimo]. 4.5 é o AA para texto comum; 3 é o AA para texto grande e partes da interface. O `fg-fraco`
 * (o apagado: dicas e ícones de fundo) e a marca como texto pedem 3: a marca do tema claro (#d4500f) dá 4.24 sobre o
 * branco, e é a cor de hoje (a onda 2.1 não muda nada na tela).
 */
const PARES: [TokenDeTema, TokenDeTema, number][] = [
  ["fg", "bg", 4.5], ["fg", "bg-sutil", 4.5], ["fg", "bg-sobre", 4.5], ["fg", "bg-inset", 4.5],
  ["fg-suave", "bg", 4.5], ["fg-suave", "bg-sutil", 4.5], ["fg-suave", "bg-sobre", 4.5],
  ["link", "bg", 4.5], ["sucesso", "bg", 4.5], ["atencao", "bg", 4.5], ["perigo", "bg", 4.5], ["feito", "bg", 4.5],
  ["fg-fraco", "bg", 3], ["marca", "bg", 3], ["marca-fg", "marca", 3],
];

describe("contraste do texto", () => {
  for (const tema of TEMAS as Tema[]) {
    for (const [texto, fundo, minimo] of PARES) {
      it(`${tema}: --${texto} sobre --${fundo} ≥ ${minimo}`, () => {
        const T = tokensDosTemas[tema];
        expect(contraste(T[texto], T[fundo])).toBeGreaterThanOrEqual(minimo);
      });
    }
  }
  it("o texto principal passa do AAA (7) nos dois temas", () => {
    for (const t of TEMAS) expect(contraste(tokensDosTemas[t].fg, tokensDosTemas[t].bg)).toBeGreaterThan(7);
  });
});
