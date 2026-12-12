import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { analisarNota, partesDaLigacao } from "../cofre/formato.ts";
import { resolverNoCofre } from "../cofre/caminhos.ts";
import type { Banco } from "../db/index.ts";
import { invalido, naoAchou } from "../nucleo/erros.ts";

/**
 * A galeria dos artefatos lida do cofre (docs/07-memoria.md §4.22, `cofre-modelo/artefatos/CLAUDE.md`):
 * `artefatos/<slug>/artefato.md` (a nota companheira) e as versões `vN.html`. Nada aqui escreve.
 *
 * A forma devolvida é a que `dados/artefatos.js` da casca antiga do protótipo já usa (`id`, `titulo`, `tipo`, `modo`,
 * `versoes[{ n, quando, autor: 'c'|'v', nota }]`, `fontes`, `compartilhado`…), para a página mudar o mínimo.
 */

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PASTA = "artefatos";

/** `linha-do-tempo` é `linha` no protótipo. */
const TIPO_DO_FORMATO: Record<string, string> = { pagina: "pagina", grafico: "grafico", calculadora: "calculadora", "linha-do-tempo": "linha", linha: "linha", "3d": "3d", imagem: "imagem" };

export interface VersaoDoArtefato {
  n: number;
  quando: number;
  autor: "c" | "v";
  nota: string;
}

export interface Compartilhado {
  link: string;
  url: string;
  com: string;
  desde: number;
  versao: number | null;
  vistas: number;
  expira: string | null;
}

export interface ArtefatoDaGaleria {
  id: string;
  titulo: string;
  tipo: string;
  formato: string;
  dominio: string | null;
  feito: string;
  fixado: boolean;
  modo: "vivo" | "retrato";
  retratoEm: number | null;
  descricao: string;
  /** As notas de origem (`de`), já como caminhos do cofre. */
  fontes: string[];
  versoes: VersaoDoArtefato[];
  compartilhado: Compartilhado | null;
  /** A nota companheira. */
  nota: string;
  criado: number;
  /** O que a pessoa escreveu em `## Anotações`. */
  livre: string;
  historico: Array<{ quando: number; txt: string }>;
  /** A publicação pendente em Aprovações (`mcp__lifeos__publicar_artefato`), se houver. */
  esperando: { aprovacao: string; execucao: string; com: string } | null;
  /** Há retrato revisado gravado pela ponte (`publico-vN.html`) para estas versões. */
  publicos: number[];
}

export interface ArtefatoDetalhado extends ArtefatoDaGaleria {
  fm: Record<string, unknown>;
  corpo: string;
  de: string[];
  publicado: string | false;
}

/** `[[financas/2026-11.md|nov]]` → `financas/2026-11.md`. Sem extensão nem barra no fim, vale `.md`. */
export function caminhoDaFonte(bruto: string): string | null {
  let s = String(bruto ?? "").trim();
  if (!s) return null;
  const m = /^!?\[\[([\s\S]+)\]\]$/.exec(s);
  if (m) s = partesDaLigacao(m[1]!).alvo;
  s = s.split("#")[0]!.trim().normalize("NFC");
  if (!s) return null;
  if (!s.endsWith("/") && !/\.[a-z0-9]{1,6}$/i.test(s)) s += ".md";
  return s;
}

const ms = (v: unknown): number | null => {
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null;
  // só datas ISO (`2026-11-26` ou um instante): "21 nov" viraria 2001 no `Date` do V8
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  const t = new Date(v.length === 10 ? `${v}T12:00:00` : v).getTime();
  return Number.isFinite(t) ? t : null;
};
const texto = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** A seção `## <nome>` do corpo (sem o título), ou `""`. */
export function secao(corpo: string, nome: string): string {
  const linhas = corpo.split("\n");
  const i = linhas.findIndex((l) => new RegExp(`^##\\s+${nome}\\s*$`, "i").test(l.trim()));
  if (i < 0) return "";
  const fim = linhas.findIndex((l, k) => k > i && /^##?\s/.test(l));
  return linhas.slice(i + 1, fim < 0 ? undefined : fim).join("\n").trim();
}

/** A primeira linha de texto depois do `# Título` (a descrição, como o protótipo escreve). */
function primeiraLinha(corpo: string): string {
  for (const l of corpo.split("\n")) {
    const t = l.trim();
    if (!t || t.startsWith("#")) {
      if (t.startsWith("## ")) return "";
      continue;
    }
    return t;
  }
  return "";
}

/** As versões no disco: os `vN.html` da pasta. */
function versoesNoDisco(pasta: string): Map<number, number> {
  const r = new Map<number, number>();
  let nomes: string[] = [];
  try {
    nomes = readdirSync(pasta);
  } catch {
    return r;
  }
  for (const n of nomes) {
    const m = /^v([1-9]\d{0,4})\.html$/.exec(n);
    if (!m) continue;
    try {
      r.set(Number(m[1]), statSync(join(pasta, n)).mtimeMs);
    } catch {
      /* sumiu */
    }
  }
  return r;
}

function publicosNoDisco(pasta: string): number[] {
  try {
    return readdirSync(pasta)
      .map((n) => /^publico-v([1-9]\d{0,4})\.html$/.exec(n))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => Number(m[1]))
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

/**
 * As versões: o disco diz quais existem; o frontmatter (`versoes:`, o formato da semente) ou as linhas de
 * `## Versões` (`- v2 · 2026-11-26 · Claude · o ajuste`, o formato das skills) dizem quando, quem e o quê.
 */
function montarVersoes(fm: Record<string, unknown>, corpo: string, disco: Map<number, number>): VersaoDoArtefato[] {
  const info = new Map<number, Partial<VersaoDoArtefato>>();
  for (const l of secao(corpo, "Versões").split("\n")) {
    const m = /^[-*]\s*\**v(\d+)\**\s*·\s*([^·]+?)\s*·\s*(?:(Claude|você|voce)\s*[:·]\s*)?(.*)$/i.exec(l.trim());
    if (!m) continue;
    const autor = /claude/i.test(m[3] ?? "") ? "c" : m[3] ? "v" : undefined;
    info.set(Number(m[1]), { quando: ms(m[2]!.trim()) ?? undefined, ...(autor ? { autor } : {}), nota: m[4]!.trim() } as Partial<VersaoDoArtefato>);
  }
  if (Array.isArray(fm.versoes)) {
    for (const v of fm.versoes as Array<Record<string, unknown>>) {
      const n = Number(v?.n);
      if (!Number.isInteger(n) || n < 1) continue;
      info.set(n, {
        ...info.get(n),
        ...(ms(v.quando) ? { quando: ms(v.quando)! } : {}),
        autor: v.autor === "voce" || v.autor === "v" ? "v" : "c",
        ...(typeof v.nota === "string" ? { nota: v.nota } : {}),
      });
    }
  }
  return [...disco.keys()]
    .sort((a, b) => a - b)
    .map((n) => {
      const i = info.get(n) ?? {};
      return { n, quando: i.quando ?? disco.get(n)!, autor: i.autor ?? "c", nota: i.nota || (n === 1 ? "primeira versão" : `versão ${n}`) };
    });
}

/** As publicações pendentes em Aprovações, por slug (o SQLite das execuções). */
export function publicacoesPendentes(db: Banco | undefined): Map<string, { aprovacao: string; execucao: string; com: string }> {
  const r = new Map<string, { aprovacao: string; execucao: string; com: string }>();
  if (!db) return r;
  let linhas: Array<{ id: string; execucao: string; entrada: string }> = [];
  try {
    linhas = db
      .prepare("SELECT id, execucao, entrada FROM aprovacoes WHERE estado = 'pendente' AND ferramenta = 'mcp__lifeos__publicar_artefato' ORDER BY num")
      .all() as typeof linhas;
  } catch {
    return r; // sem a tabela (um banco de teste sem as migrações das execuções)
  }
  for (const l of linhas) {
    try {
      const e = JSON.parse(l.entrada) as { slug?: unknown; para?: unknown };
      if (typeof e.slug === "string") r.set(e.slug, { aprovacao: l.id, execucao: l.execucao, com: typeof e.para === "string" && e.para.trim() ? e.para.trim() : "quem tiver o link" });
    } catch {
      /* entrada ilegível */
    }
  }
  return r;
}

function compartilhadoDe(fm: Record<string, unknown>, mtime: number): Compartilhado | null {
  const p = fm.publicado;
  if (typeof p !== "string" || !/^https?:\/\//.test(p)) return null;
  return {
    url: p,
    link: p.replace(/^https?:\/\//, ""),
    com: texto(fm.compartilhado_com) || "quem tiver o link",
    desde: ms(fm.compartilhado_em) ?? mtime,
    versao: typeof fm.publicado_versao === "number" ? fm.publicado_versao : null,
    vistas: typeof fm.visitas === "number" ? fm.visitas : 0,
    expira: texto(fm.compartilhado_ate) || null,
  };
}

/** Um artefato a partir da pasta. `null` se a pasta não tem `artefato.md` ou nenhuma versão. */
export function lerArtefato(raiz: string, slug: string, pendentes = new Map<string, { aprovacao: string; execucao: string; com: string }>()): ArtefatoDetalhado | null {
  if (!SLUG.test(slug)) return null;
  const pasta = join(raiz, PASTA, slug);
  const arq = join(pasta, "artefato.md");
  let bruto: string;
  let mtime: number;
  try {
    bruto = readFileSync(arq, "utf8");
    mtime = statSync(arq).mtimeMs;
  } catch {
    return null;
  }
  const { fm, corpo } = analisarNota(bruto);
  const disco = versoesNoDisco(pasta);
  if (!disco.size) return null;
  const versoes = montarVersoes(fm, corpo, disco);
  const de = (Array.isArray(fm.de) ? fm.de : typeof fm.de === "string" ? [fm.de] : []).map((x) => texto(x));
  const fontes = de.map(caminhoDaFonte).filter((x): x is string => !!x);
  const formato = texto(fm.formato) || "pagina";
  const vivo = fm.vivo !== false;
  const titulo = texto(fm.titulo) || /^#\s+(.+)$/m.exec(corpo)?.[1]?.trim() || slug;
  const livre = secao(corpo, "Anotações").replace(/^_?\*?Nada ainda[^\n]*$/i, "").trim();
  return {
    id: slug,
    titulo,
    tipo: TIPO_DO_FORMATO[formato] ?? "pagina",
    formato,
    dominio: texto(fm.dominio) || null,
    feito: texto(fm.feito_por) || "pedido seu",
    fixado: fm.fixado === true,
    modo: vivo ? "vivo" : "retrato",
    retratoEm: vivo ? null : (ms(fm.retrato_de) ?? mtime),
    descricao: texto(fm.descricao).trim() || primeiraLinha(corpo),
    fontes,
    versoes,
    compartilhado: compartilhadoDe(fm, mtime),
    nota: `${PASTA}/${slug}/artefato.md`,
    criado: ms(fm.criada) ?? versoes[0]!.quando,
    livre,
    historico: [],
    esperando: pendentes.get(slug) ?? null,
    publicos: publicosNoDisco(pasta),
    fm,
    corpo,
    de,
    publicado: typeof fm.publicado === "string" ? fm.publicado : false,
  };
}

/** Todos os artefatos, sem o corpo (a galeria e a fatia do `/api/estado`), do mais recente para o mais antigo, fixados primeiro. */
export function listarArtefatos(raiz: string, db?: Banco): ArtefatoDaGaleria[] {
  const base = join(raiz, PASTA);
  if (!existsSync(base)) return [];
  const pendentes = publicacoesPendentes(db);
  const r: ArtefatoDaGaleria[] = [];
  for (const d of readdirSync(base, { withFileTypes: true })) {
    if (!d.isDirectory() || !SLUG.test(d.name)) continue;
    const a = lerArtefato(raiz, d.name, pendentes);
    if (!a) continue;
    const { fm: _fm, corpo: _corpo, de: _de, publicado: _p, ...leve } = a;
    r.push(leve);
  }
  const ultima = (a: ArtefatoDaGaleria) => a.versoes[a.versoes.length - 1]!.quando;
  return r.sort((x, y) => Number(y.fixado) - Number(x.fixado) || ultima(y) - ultima(x));
}

export function exigirArtefato(raiz: string, slug: string, db?: Banco): ArtefatoDetalhado {
  if (!SLUG.test(slug)) throw invalido(`Slug inválido: "${slug}".`);
  const a = lerArtefato(raiz, slug, publicacoesPendentes(db));
  if (!a) throw naoAchou(`O artefato "${slug}" não existe (falta artefatos/${slug}/artefato.md ou a v1.html).`);
  return a;
}

/** O HTML de uma versão (`vN.html`) ou do retrato revisado (`publico-vN.html`), ou `null`. */
export function lerVersao(raiz: string, slug: string, n: number, publico = false): string | null {
  if (!SLUG.test(slug) || !Number.isInteger(n) || n < 1 || n > 99999) return null;
  try {
    const { abs } = resolverNoCofre(raiz, `${PASTA}/${slug}/${publico ? "publico-" : ""}v${n}.html`);
    return readFileSync(abs, "utf8");
  } catch {
    return null;
  }
}
