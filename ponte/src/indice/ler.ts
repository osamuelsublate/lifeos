import { posix } from "node:path";
import { analisarNota, acharLigacoes } from "../cofre/formato.ts";
import { validarFrontmatter } from "../contrato/notas.ts";
import { nomeCurto, resumoDe, tagsDoCorpo, tituloDoCorpo } from "./texto.ts";

/**
 * De um arquivo do cofre para a linha do índice: o que é nota, o que é componente (skill, rotina, app), e como cada
 * um vira dado. Funções puras: quem lê o disco é o serviço.
 */

/** Pastas que nunca entram no índice. Além delas, toda pasta oculta (`.claude`, `.lifeos`…) fica fora das notas. */
export const IGNORADAS = new Set([".git", ".lixeira", "node_modules"]);

/** As pastas de Registros (o dado das telas). As pastas dos apps entram junto, pelo manifesto. */
export const REGISTROS_FIXOS = ["agenda", "diario", "email", "entregas", "habitos", "foco", "tarefas", "hoje", "financas", "treino"];

/** O domínio padrão de cada pasta, quando a nota não diz (`dados/dominios.js` da casca antiga). */
const DOMINIO_DA_PASTA: Record<string, string> = {
  trabalho: "trabalho", agenda: "trabalho", email: "trabalho", hoje: "trabalho", financas: "financas", casa: "casa", treino: "saude",
  habitos: "saude", diario: "saude", pessoas: "pessoas", viagens: "lazer", ideias: "estudos", leituras: "estudos",
};

/** O tamanho máximo de corpo que vai para a busca (o resto do arquivo continua no cofre). */
const MAX_CORPO = 512 * 1024;

export type TipoDeComponente = "skill" | "rotina" | "app";

/** Normaliza o caminho: `/`, sem `./` no começo nem `/` no fim. (O nome fica como está no disco.) */
export function normalizarCaminho(c: string): string {
  return c.replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/^\/+/, "").replace(/\/+$/, "");
}

const segmentos = (c: string) => c.split("/");

export function ignorado(caminho: string): boolean {
  return segmentos(caminho).some((s) => IGNORADAS.has(s));
}

/** Uma nota do índice: `.md` ou `.csv`, fora de pastas ocultas e das ignoradas. */
export function ehNota(caminho: string): boolean {
  if (!/\.(md|csv)$/i.test(caminho)) return false;
  return !segmentos(caminho).some((s) => s.startsWith(".") || IGNORADAS.has(s));
}

export function componenteDe(caminho: string): { tipo: TipoDeComponente; slug: string } | null {
  let m = /^\.claude\/skills\/([^/]+)\/SKILL\.md$/.exec(caminho);
  if (m) return { tipo: "skill", slug: m[1]! };
  m = /^\.lifeos\/rotinas\/([^/]+)\.ya?ml$/.exec(caminho);
  if (m) return { tipo: "rotina", slug: m[1]! };
  m = /^\.lifeos\/apps\/([^/]+)\/app\.ya?ml$/.exec(caminho);
  if (m) return { tipo: "app", slug: m[1]! };
  return null;
}

/** A chave de resolução de uma nota: o caminho sem `.md`, em minúsculas. */
export const chaveDaNota = (caminho: string) => caminho.normalize("NFC").replace(/\.md$/i, "").toLowerCase();
export const ultimoPedaco = (chave: string) => chave.split("/").pop()!;

/** A chave de uma ligação escrita em `de`: sem `.md`, em minúsculas, com `./` e `../` resolvidos. */
export function chaveDoAlvo(de: string, alvo: string): string {
  let a = alvo.trim().replace(/\\/g, "/").normalize("NFC");
  if (a.startsWith("/")) a = a.slice(1);
  if (a.startsWith("./") || a.startsWith("../")) a = posix.normalize(posix.join(posix.dirname(de), a));
  return a.replace(/\.md$/i, "").toLowerCase();
}

// ------------------------------------------------------------------ propriedades

/** O YAML do gray-matter transforma `2026-11-26` sem aspas em `Date`: volta para o texto que a pessoa escreveu. */
export function normalizarValor(v: unknown): unknown {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    const iso = v.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso;
  }
  if (Array.isArray(v)) return v.map(normalizarValor);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalizarValor(x)]));
  return v;
}

/** Uma propriedade na forma que o front usa (`P(k, t, v)` em `dados/memoria.js`). */
export interface Propriedade {
  k: string;
  t: "texto" | "lista" | "numero" | "caixa" | "data" | "link" | "objeto";
  v: unknown;
}

const RE_LINK_PROP = /^\s*!?\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]\s*$/;

export function propriedadesDe(fm: Record<string, unknown>): Propriedade[] {
  const out: Propriedade[] = [];
  for (const [k, v] of Object.entries(fm)) {
    if (k.startsWith("__")) continue;
    if (Array.isArray(v)) out.push({ k, t: "lista", v });
    else if (typeof v === "boolean") out.push({ k, t: "caixa", v });
    else if (typeof v === "number") out.push({ k, t: "numero", v });
    else if (typeof v === "string") {
      const l = RE_LINK_PROP.exec(v);
      if (l) out.push({ k, t: "link", v: l[1]!.trim() });
      else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) out.push({ k, t: "data", v });
      else out.push({ k, t: "texto", v });
    } else if (v && typeof v === "object") out.push({ k, t: "objeto", v });
    else out.push({ k, t: "texto", v: v ?? "" });
  }
  return out;
}

/** As propriedades como texto corrido, para a busca. */
function textoDasPropriedades(fm: Record<string, unknown>): string {
  const plano = (v: unknown): string =>
    Array.isArray(v) ? v.map(plano).join(" ") : v && typeof v === "object" ? Object.values(v).map(plano).join(" ") : String(v ?? "");
  return Object.entries(fm)
    .filter(([k]) => !k.startsWith("__"))
    .map(([k, v]) => `${k}: ${plano(v).replace(/\[\[|\]\]/g, "")}`)
    .join("\n");
}

// ------------------------------------------------------------------ a nota

export interface LigacaoLida {
  alvo: string;
  origem: "corpo" | "propriedade";
  linha: string;
}

export interface NotaDoIndice {
  caminho: string;
  chave: string;
  nome: string;
  pasta: string;
  tipo: string;
  titulo: string;
  fm: Record<string, unknown>;
  tags: string[];
  dominio: string | null;
  data: string | null;
  resumo: string;
  mtime: number;
  bytes: number;
  linhas: number;
  valida: boolean;
  motivos: string[];
  /** Para a busca. */
  textoTitulo: string;
  textoPropriedades: string;
  corpo: string;
  ligacoes: LigacaoLida[];
}

/** `AAAA-MM-DD` do instante no fuso dado (o da config); sem fuso, o do processo. */
function dataNoFuso(t: number, fuso?: string): string {
  const d = new Date(t);
  if (!fuso) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  return `${p.year}-${p.month}-${p.day}`;
}

function dataDe(fm: Record<string, unknown>, mtime: number, fuso?: string): string {
  for (const k of ["data", "criada", "inicio"]) {
    const v = fm[k];
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  }
  return dataNoFuso(mtime, fuso);
}

/** As ligações do corpo (fora de blocos de código), com a primeira linha onde cada uma aparece. */
function ligacoesDoCorpo(corpo: string): LigacaoLida[] {
  const vistas = new Map<string, LigacaoLida>();
  let codigo = false;
  for (const l of corpo.split("\n")) {
    if (/^\s*(```|~~~)/.test(l)) codigo = !codigo;
    if (codigo || !l.includes("[[")) continue;
    for (const alvo of acharLigacoes(l)) {
      if (!vistas.has(alvo)) vistas.set(alvo, { alvo, origem: "corpo", linha: l.trim().slice(0, 300) });
    }
  }
  return [...vistas.values()];
}

/** As ligações das propriedades: valores `"[[x]]"` (sozinhos ou em lista) e, num artefato, as notas de origem (`de`). */
function ligacoesDasPropriedades(fm: Record<string, unknown>): LigacaoLida[] {
  const out: LigacaoLida[] = [];
  for (const [k, v] of Object.entries(fm)) {
    if (k.startsWith("__")) continue;
    for (const x of Array.isArray(v) ? v : [v]) {
      if (typeof x !== "string") continue;
      const l = RE_LINK_PROP.exec(x);
      if (l) out.push({ alvo: l[1]!.trim(), origem: "propriedade", linha: `${k}: [[${l[1]!.trim()}]]` });
      else if (k === "de" && fm.tipo === "artefato" && x.trim()) out.push({ alvo: x.trim(), origem: "propriedade", linha: `de: ${x.trim()}` });
    }
  }
  return out;
}

/** `fuso`: o da config (`ctx.config.fuso`), para a data de uma nota sem `data:` (pelo `mtime`). */
export function lerNota(caminho: string, texto: string, mtime: number, fuso?: string): NotaDoIndice {
  const csv = /\.csv$/i.test(caminho);
  const pasta = caminho.includes("/") ? caminho.split("/")[0]! : "";
  const bruta = csv ? { fm: {}, corpo: texto } : analisarNota(texto);
  const quebrado = bruta.fm.__frontmatter_invalido === true;
  const fm = normalizarValor(quebrado ? {} : bruta.fm) as Record<string, unknown>;
  const corpo = bruta.corpo.length > MAX_CORPO ? bruta.corpo.slice(0, MAX_CORPO) : bruta.corpo;

  const validacao = csv ? { ok: true, motivos: [] as string[] } : validarFrontmatter(fm);
  const motivos = quebrado ? ["frontmatter: o bloco entre --- não é um YAML válido"] : validacao.motivos;
  const tipo = csv ? "csv" : typeof fm.tipo === "string" && fm.tipo ? fm.tipo : "nota";
  const titulo =
    (typeof fm.titulo === "string" && fm.titulo.trim()) || (typeof fm.nome === "string" && fm.nome.trim()) || (csv ? nomeCurto(caminho) : tituloDoCorpo(corpo, caminho));

  const tagsFm = (Array.isArray(fm.tags) ? fm.tags : typeof fm.tags === "string" ? fm.tags.split(/[,\s]+/) : [])
    .filter((t): t is string => typeof t === "string" && !!t.trim())
    .map((t) => t.trim().replace(/^#/, "").toLowerCase());
  const tags = [...new Set([...tagsFm, ...(csv ? [] : tagsDoCorpo(corpo))])];

  const dominio = (typeof fm.dominio === "string" && fm.dominio) || DOMINIO_DA_PASTA[pasta] || null;

  const ligacoes = new Map<string, LigacaoLida>();
  for (const l of [...(csv ? [] : ligacoesDoCorpo(corpo)), ...ligacoesDasPropriedades(fm)]) if (!ligacoes.has(l.alvo)) ligacoes.set(l.alvo, l);

  const chave = chaveDaNota(caminho);
  return {
    caminho,
    chave,
    nome: ultimoPedaco(chave),
    pasta,
    tipo,
    titulo,
    fm,
    tags,
    dominio,
    data: dataDe(fm, mtime, fuso),
    resumo: csv ? "" : resumoDe(corpo),
    mtime: Math.round(mtime),
    bytes: Buffer.byteLength(texto),
    linhas: texto.trimEnd().split("\n").length,
    valida: !quebrado && validacao.ok,
    motivos,
    textoTitulo: `${titulo}\n${caminho.replace(/[/_.-]+/g, " ")}`,
    textoPropriedades: textoDasPropriedades(fm),
    corpo,
    ligacoes: [...ligacoes.values()],
  };
}

// ------------------------------------------------------------------ componentes

export interface ComponenteDoIndice {
  caminho: string;
  tipo: TipoDeComponente;
  slug: string;
  nome: string;
  descricao: string;
  dados: Record<string, unknown>;
}

/** Um arquivo YAML inteiro (rotina, manifesto de app), pelo mesmo leitor das notas. */
function lerYaml(texto: string): Record<string, unknown> | null {
  const n = analisarNota(`---\n${texto.replace(/^﻿/, "")}\n---\n`);
  if (n.fm.__frontmatter_invalido) return null;
  return normalizarValor(n.fm) as Record<string, unknown>;
}

const FREQUENCIA: Record<string, string> = { diaria: "todo dia", dias_uteis: "dias úteis", semanal: "toda semana", mensal: "todo mês", anual: "todo ano" };

/** "07:00 · todo dia", como a lista de rotinas do protótipo escreve. */
export function quandoTxt(q: unknown): string {
  if (typeof q === "string") return q;
  if (!q || typeof q !== "object") return "";
  const o = q as Record<string, unknown>;
  const freq = typeof o.frequencia === "string" ? o.frequencia : "";
  const dias = Array.isArray(o.dias) ? o.dias.join(", ") : "";
  const quando = freq === "semanal" && dias ? dias : FREQUENCIA[freq] ?? freq;
  return [typeof o.hora === "string" ? o.hora : "", quando].filter(Boolean).join(" · ");
}

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function lerComponente(caminho: string, tipo: TipoDeComponente, slug: string, conteudo: string): ComponenteDoIndice {
  if (tipo === "skill") {
    const { fm, corpo } = analisarNota(conteudo);
    const f = normalizarValor(fm.__frontmatter_invalido ? {} : fm) as Record<string, unknown>;
    const nome = texto(f.name) || slug;
    return { caminho, tipo, slug, nome: "/" + nome.replace(/^\//, ""), descricao: texto(f.description) || resumoDe(corpo), dados: {} };
  }
  const y = lerYaml(conteudo) ?? {};
  if (tipo === "rotina") {
    return {
      caminho,
      tipo,
      slug,
      nome: texto(y.nome) || slug,
      descricao: texto(y.descricao),
      dados: { skill: texto(y.skill) || null, quando: quandoTxt(y.quando), ligada: y.ligada === true },
    };
  }
  // app: a pasta de notas (`pasta`, ou `pastas`), sem a barra do fim; sem pasta, a do slug
  const pastas = (Array.isArray(y.pastas) ? y.pastas : [y.pasta ?? slug])
    .filter((p): p is string => typeof p === "string" && !!p.trim())
    .map((p) => normalizarCaminho(p));
  return {
    caminho,
    tipo,
    slug,
    nome: texto(y.nome) || slug,
    descricao: texto(y.descricao) || texto(y.desc),
    dados: { pastas, icone: texto(y.icone) || null, categoria: texto(y.categoria) || null, skill: texto(y.skill) || null },
  };
}
