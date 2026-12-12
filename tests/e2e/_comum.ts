/**
 * O que os testes de navegador compartilham (porte de `tests/_comum.py` do protótipo): a URL da casca servida pela
 * ponte, o contador de verificações e a abertura de páginas.
 *
 * Cada teste do protótipo era um script que seguia até o fim mesmo com verificações falhando e só no fim saía com
 * código 1. Aqui é igual: `t.checa()` anota e imprime, e `t.fim()` reprova o teste se houve falha ou erro de página.
 */
import { expect, type Browser, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

/** A porta da ponte de teste (a mesma que o `playwright.config.ts` sobe). Nunca `localhost`: a ponte recusa com 421. */
export const PORTA = Number(process.env.LIFEOS_PORTA_TESTE ?? 8200);
export const ORIGEM = `http://127.0.0.1:${PORTA}`;
/** O `index.html` servido pela ponte (no protótipo era `http://localhost:8765/index.html`). */
export const BASE = `${ORIGEM}/index.html`;

/** WebGL por software: os gráficos 3D montam sem placa de vídeo. (Ficam no `launchOptions` do config.) */
export const ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

/** Os prints vão para `tests/saida/` (fora do git), como no protótipo. */
export const SAIDA = join(dirname(fileURLToPath(import.meta.url)), "..", "saida");
export function pastaDeSaida(sub = ""): string {
  const p = sub ? join(SAIDA, sub) + "/" : SAIDA + "/";
  mkdirSync(p, { recursive: true });
  return p;
}

export class Teste {
  ok: string[] = [];
  falhas: string[] = [];
  erros: string[] = [];
  constructor(public nome: string) {}

  checa(descricao: string, condicao: unknown): boolean {
    (condicao ? this.ok : this.falhas).push(descricao);
    console.log((condicao ? "ok    " : "FALHA ") + descricao);
    return Boolean(condicao);
  }

  /** Imprime o resumo e reprova se houve falha ou erro de página (o `sys.exit(1)` do protótipo). */
  fim(limiteDeErros = 15) {
    const erros = [...new Set(this.erros)].sort();
    console.log(`\n${this.nome}: ${this.ok.length} ok, ${this.falhas.length} falhas, ${erros.length} erros de página`);
    for (const e of erros.slice(0, limiteDeErros)) console.log("  ERRO", e);
    expect(this.falhas, "verificações que falharam").toEqual([]);
    expect(erros, "erros de página ou de console").toEqual([]);
  }

  /**
   * Ouve os erros da página como cada script do protótipo que não usava `pagina()`: `pageerror` sempre e, quando o
   * script também ouvia, as mensagens de erro do console (sem filtro de favicon, como lá).
   */
  ouvir(pg: Page, comConsole: boolean) {
    pg.on("pageerror", (e) => this.erros.push(String(e).slice(0, 300)));
    if (comConsole) pg.on("console", (m) => m.type() === "error" && this.erros.push(m.text().slice(0, 300)));
  }
}

export interface OpcoesDaPagina {
  largura?: number;
  altura?: number;
  tema?: string;
  semtour?: boolean;
  celular?: boolean;
}

/** `pagina()` do `_comum.py`: 1440 × 900, sem boas-vindas; erros de página e de console (menos favicon) vão para `t.erros`. */
export async function pagina(b: Browser, t: Teste, op: OpcoesDaPagina = {}): Promise<Page> {
  const { largura = 1440, altura = 900, tema, semtour = true, celular = false } = op;
  const ctx = await b.newContext({ viewport: { width: largura, height: altura }, ...(celular ? { isMobile: true, hasTouch: true } : {}) });
  if (tema) await ctx.addInitScript(`try { localStorage.setItem('lifeos-tema', '${tema}') } catch (e) {}`);
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => t.erros.push(String(e).slice(0, 260)));
  pg.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("favicon")) t.erros.push("console: " + m.text().slice(0, 260));
  });
  await pg.goto(BASE + (semtour ? "?semtour" : "") + "#/");
  await pg.waitForSelector("#conteudo > *", { timeout: 60000 });
  await pg.waitForFunction(() => document.body.dataset.pronta === "1", undefined, { timeout: 60000 }); // a loja hidratada
  await pg.waitForTimeout(1500);
  return pg;
}

/** `ir()` do `_comum.py`: troca a rota pelo hash e espera. */
export async function ir(pg: Page, rota: string, espera = 900) {
  await pg.evaluate((r) => {
    location.hash = "#/" + r;
  }, rota);
  await pg.waitForTimeout(espera);
}

/** Uma caixa que tem de existir (no Python, `bounding_box()['x']` de `None` derrubava o script). */
export async function caixa(l: import("@playwright/test").Locator) {
  const c = await l.boundingBox();
  if (!c) throw new Error(`sem caixa: ${l.toString()}`);
  return c;
}

/** Comparação por valor, como o `==` do Python entre listas, tuplas e dicionários. */
export const igual = (a: unknown, b: unknown): boolean => isDeepStrictEqual(a, b);

/** `len()` do Python: conta caracteres (pontos de código), não unidades UTF-16. */
export const tamanho = (s: string) => [...s].length;

/**
 * Chama na página uma função escrita como texto, com um argumento. No Python, `pg.evaluate("x => ...", arg)` detectava
 * que o texto era uma função e a chamava; no Node um texto é sempre uma expressão, então a chamada é montada aqui.
 */
export function chamar<T>(pg: Page, funcao: string, arg?: unknown): Promise<T> {
  return pg.evaluate<T>(`(${funcao})(${arg === undefined ? "" : JSON.stringify(arg)})`);
}

/** Pares de widgets do Início que se sobrepõem (mais de 2 px), pelo retângulo na tela. Use com `chamar(pg, SOBRE)`. */
export const SOBRE = `() => { const r = [...document.querySelectorAll('.wd')].map(e => [e.dataset.w, e.getBoundingClientRect()]); const out = [];
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i][1], b = r[j][1]; if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) out.push(r[i][0] + '×' + r[j][0]); } return out; }`;
