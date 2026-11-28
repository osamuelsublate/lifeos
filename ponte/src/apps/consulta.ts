import { z } from "zod";
import { diaDaSemana, somarDias } from "../dominio/tempo.ts";

/**
 * A consulta de um bloco de app (prompt §8.9): o que o bloco mostra, sobre as propriedades das notas da pasta do app.
 * É **dado**, nunca código: um objeto validado por zod e resolvido aqui, sem `eval` e sem caminho de fora da pasta.
 *
 * | Campo | O que faz |
 * |---|---|
 * | `fonte` | quais arquivos da pasta: um padrão relativo (`*.md`, `contas/*.md`, `lancamentos/*.csv`). Padrão: as notas da pasta inteira. `.md` dá uma linha por nota (o frontmatter); `.csv`, uma por linha. |
 * | `onde` | o filtro: `{ campo: valor }` ou `{ campo: { igual, diferente, maior, menor, maior_igual, menor_igual, em, contem, existe, vazio } }`. Datas aceitam `@hoje`, `@hoje-7d`, `@semana`, `@semana+6d`, `@mes`, `@mes-1`. |
 * | `desdobrar` | um campo lista (ex.: `exercicios`): cada item vira uma linha, com os campos da nota em `pai.*`. Aí `onde`, `ordenar` e `limite` escolhem as notas, antes de desdobrar |
 * | `agrupar` | junta as linhas pelo valor do campo; com `por` (`dia`, `semana`, `mes`), por período de uma data |
 * | `somar` · `contar` · `maximo` | o que vale cada grupo (ou a consulta inteira, sem `agrupar`) |
 * | `ordenar` | `campo` (crescente) ou `-campo` (decrescente) |
 * | `limite` | quantas linhas, no máximo |
 */

export const Campo = z
  .string()
  .regex(/^[\p{L}_][\p{L}\p{N}_-]*(?:\.[\p{L}_][\p{L}\p{N}_-]*)?$/u, "campo: letras, números, _ e -, com no máximo um ponto (pai.campo)");

const Valor = z.union([z.string().max(200), z.number(), z.boolean(), z.null()]);

const Comparacao = z
  .object({
    igual: Valor,
    diferente: Valor,
    maior: Valor,
    menor: Valor,
    maior_igual: Valor,
    menor_igual: Valor,
    em: z.array(Valor).max(100),
    contem: z.string().max(200),
    existe: z.boolean(),
    vazio: z.boolean(),
  })
  .partial()
  .strict();

export const Condicao = z.union([Valor, Comparacao]);

/** Um padrão de arquivos dentro da pasta do app: relativo, sem `..`, sem pasta oculta, `.md` ou `.csv`. */
export const Fonte = z
  .string()
  .max(120)
  .refine(
    (f) =>
      /^[\p{L}\p{N}_*.\-/]+$/u.test(f) &&
      !f.startsWith("/") &&
      f.split("/").every((s) => s !== "" && s !== "." && s !== ".." && !s.startsWith(".")) &&
      /\.(md|csv)$/.test(f),
    "fonte: um padrão relativo à pasta do app (ex.: *.md, contas/*.md, lancamentos/*.csv), sem .. e sem pasta oculta",
  );

export const Consulta = z
  .object({
    fonte: Fonte.optional(),
    onde: z.record(Campo, Condicao).optional(),
    desdobrar: Campo.optional(),
    agrupar: Campo.optional(),
    por: z.enum(["dia", "semana", "mes"]).optional(),
    somar: Campo.optional(),
    contar: z.boolean().optional(),
    maximo: Campo.optional(),
    ordenar: z
      .string()
      .regex(/^-?[\p{L}_][\p{L}\p{N}_.-]*$/u, "ordenar: campo ou -campo")
      .optional(),
    limite: z.number().int().min(1).max(2000).optional(),
  })
  .strict()
  .refine((c) => [c.somar, c.contar, c.maximo].filter(Boolean).length <= 1, "consulta: use só um de somar, contar ou maximo")
  .refine((c) => !c.por || c.agrupar, "consulta: por só vale junto com agrupar");
export type Consulta = z.infer<typeof Consulta>;

export type Registro = Record<string, unknown>;

/** O resultado: linhas, grupos ou um número. */
export type Resultado =
  | { tipo: "linhas"; linhas: Registro[] }
  | { tipo: "grupos"; grupos: Array<{ grupo: unknown; valor: number; n: number }> }
  | { tipo: "valor"; valor: number; n: number };

/** Lê um campo: `pai.x` é o campo da nota de um item desdobrado. */
export function campo(r: Registro, nome: string): unknown {
  if (nome.startsWith("pai.")) return (r._pai as Registro | undefined)?.[nome.slice(4)];
  return r[nome];
}

const MES_RE = /^\d{4}-\d{2}$/;

/** `@hoje`, `@hoje-7d`, `@semana` (a segunda desta semana), `@semana+6d`, `@mes` (AAAA-MM), `@mes-1`. */
export function resolverData(v: unknown, hoje: string): unknown {
  if (typeof v !== "string" || !v.startsWith("@")) return v;
  const m = /^@(hoje|semana|mes)(?:([+-])(\d{1,4})(d)?)?$/.exec(v);
  if (!m) return v;
  const n = m[3] ? Number(m[3]) * (m[2] === "-" ? -1 : 1) : 0;
  if (m[1] === "mes") {
    const [a, mm] = hoje.slice(0, 7).split("-").map(Number) as [number, number];
    const t = a * 12 + (mm - 1) + n;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  }
  const base = m[1] === "semana" ? somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7)) : hoje;
  return somarDias(base, n);
}

const vazio = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

function comparar(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const na = typeof a === "number" ? a : Number(a), nb = typeof b === "number" ? b : Number(b);
  const numerico = (x: unknown) => typeof x === "number" || (typeof x === "string" && x.trim() !== "");
  if (numerico(a) && numerico(b) && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a ?? "").localeCompare(String(b ?? ""), "pt-BR");
}

function igual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a)) return a.some((x) => igual(x, b));
  if (a === b) return true;
  if (a === undefined || a === null || b === null) return a === b || (vazio(a) && b === null);
  // "2026-11" casa com "2026-11-24" (mês contra data)
  if (typeof b === "string" && MES_RE.test(b) && typeof a === "string") return a.startsWith(b);
  return String(a) === String(b);
}

function passa(r: Registro, onde: Record<string, unknown>, hoje: string): boolean {
  for (const [k, cond] of Object.entries(onde)) {
    const v = campo(r, k);
    if (cond === null || typeof cond !== "object") {
      if (!igual(v, resolverData(cond, hoje))) return false;
      continue;
    }
    const c = cond as z.infer<typeof Comparacao>;
    const d = (x: unknown) => resolverData(x, hoje);
    if (c.existe !== undefined && (v !== undefined && v !== null) !== c.existe) return false;
    if (c.vazio !== undefined && vazio(v) !== c.vazio) return false;
    if (c.igual !== undefined && !igual(v, d(c.igual))) return false;
    if (c.diferente !== undefined && igual(v, d(c.diferente))) return false;
    if (c.em !== undefined && !c.em.some((x) => igual(v, d(x)))) return false;
    if (c.contem !== undefined && !String(Array.isArray(v) ? v.join(" ") : (v ?? "")).toLowerCase().includes(c.contem.toLowerCase())) return false;
    const ordenaveis: Array<[unknown, (n: number) => boolean]> = [
      [c.maior, (n) => n > 0],
      [c.menor, (n) => n < 0],
      [c.maior_igual, (n) => n >= 0],
      [c.menor_igual, (n) => n <= 0],
    ];
    for (const [alvo, ok] of ordenaveis) {
      if (alvo === undefined) continue;
      if (vazio(v)) return false;
      if (!ok(comparar(v, d(alvo)))) return false;
    }
  }
  return true;
}

/** A segunda-feira da semana da data (AAAA-MM-DD). */
export const segundaDe = (data: string) => somarDias(data, -((diaDaSemana(data) + 6) % 7));

function periodo(v: unknown, por: "dia" | "semana" | "mes"): unknown {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v)) return v;
  const d = v.slice(0, 10);
  return por === "dia" ? d : por === "mes" ? d.slice(0, 7) : segundaDe(d);
}

export const numero = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** Desdobra um campo lista: cada item (objeto) vira uma linha, com a nota em `_pai` e a posição em `_indice`. */
export function desdobrar(linhas: Registro[], nome: string): Registro[] {
  const out: Registro[] = [];
  for (const r of linhas) {
    const lista = r[nome];
    if (!Array.isArray(lista)) continue;
    lista.forEach((item, i) => {
      const base = item && typeof item === "object" && !Array.isArray(item) ? (item as Registro) : { valor: item };
      out.push({ ...base, _pai: r, _indice: i, _caminho: r._caminho });
    });
  }
  return out;
}

/** Aplica a consulta às linhas já lidas da pasta do app. */
export function aplicarConsulta(linhasDaFonte: Registro[], c: Consulta, hoje: string): Resultado {
  let linhas = linhasDaFonte;
  if (c.onde) linhas = linhas.filter((r) => passa(r, c.onde!, hoje));
  // com `desdobrar`, o filtro, a ordem e o limite escolhem as notas; o resto vale para os itens
  if (c.desdobrar) {
    linhas = ordenarELimitar(linhas, c.ordenar, c.limite);
    linhas = desdobrar(linhas, c.desdobrar);
  }
  const agregado = c.somar ?? c.maximo;
  const valorDe = (rs: Registro[]) =>
    c.somar ? rs.reduce((s, r) => s + numero(campo(r, c.somar!)), 0) : c.maximo ? rs.reduce((m, r) => Math.max(m, numero(campo(r, c.maximo!))), rs.length ? -Infinity : 0) : rs.length;
  if (c.agrupar) {
    const grupos = new Map<string, { grupo: unknown; linhas: Registro[] }>();
    for (const r of linhas) {
      const g = c.por ? periodo(campo(r, c.agrupar), c.por) : campo(r, c.agrupar);
      const chaves = Array.isArray(g) ? g : [g];
      for (const k of chaves) {
        const chave = JSON.stringify(k ?? null);
        if (!grupos.has(chave)) grupos.set(chave, { grupo: k ?? null, linhas: [] });
        grupos.get(chave)!.linhas.push(r);
      }
    }
    let lista = [...grupos.values()].map((g) => ({ grupo: g.grupo, valor: arred(valorDe(g.linhas)), n: g.linhas.length }));
    if (c.ordenar && !c.desdobrar) {
      const desc = c.ordenar.startsWith("-"), k = c.ordenar.replace(/^-/, "");
      const chave = (x: (typeof lista)[number]) => (k === "valor" || k === agregado || k === "n" ? (k === "n" ? x.n : x.valor) : x.grupo);
      lista.sort((a, b) => comparar(chave(a), chave(b)) * (desc ? -1 : 1));
    } else lista.sort((a, b) => comparar(a.grupo, b.grupo));
    if (c.limite && !c.desdobrar) lista = lista.slice(0, c.limite);
    return { tipo: "grupos", grupos: lista };
  }
  if (c.contar || agregado) return { tipo: "valor", valor: arred(valorDe(linhas)), n: linhas.length };
  return { tipo: "linhas", linhas: c.desdobrar ? linhas : ordenarELimitar(linhas, c.ordenar, c.limite) };
}

function ordenarELimitar(linhas: Registro[], ordenar?: string, limite?: number): Registro[] {
  let r = linhas;
  if (ordenar) {
    const desc = ordenar.startsWith("-"), k = ordenar.replace(/^-/, "");
    r = [...r].sort((a, b) => comparar(campo(a, k), campo(b, k)) * (desc ? -1 : 1));
  }
  return limite ? r.slice(0, limite) : r;
}

const arred = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);

/** Um padrão de `fonte` como expressão regular sobre o caminho relativo à pasta (`**` atravessa pastas). */
export function padraoDaFonte(fonte: string): RegExp {
  const re = fonte
    .split(/(\*\*\/|\*\*|\*)/)
    .map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
    .join("");
  return new RegExp(`^${re}$`, "u");
}
