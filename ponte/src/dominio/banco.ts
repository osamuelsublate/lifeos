import { createHash } from "node:crypto";
import type { SQLInputValue } from "node:sqlite";
import type { ServicoEntregas } from "../contrato/servicos.ts";
import type { Banco } from "../db/index.ts";
import type { Contexto } from "../nucleo/contexto.ts";

/**
 * O que os domínios estruturados nativos (tarefas, hábitos, foco) usam para morar no `lifeos.db` (reestruturação,
 * ondas 6.3 e 6.4): a troca entre o frontmatter de antes e as colunas, e o livro da importação das notas.
 *
 * A importação **só lê** o cofre: as notas e os `.jsonl` de antes ficam como estavam, sem marca nenhuma (nada a
 * commitar, nada a desfazer). O que já foi visto fica em `importacao_origens`; rodar de novo não duplica.
 */

export type TipoDeColuna = "texto" | "numero" | "bool" | "json";
export type Colunas = Record<string, TipoDeColuna>;

const cabe = (v: unknown, t: TipoDeColuna) =>
  t === "texto" ? typeof v === "string" : t === "numero" ? typeof v === "number" && Number.isFinite(v) : t === "bool" ? typeof v === "boolean" : true;

/**
 * O frontmatter vira colunas. Um valor que não cabe na coluna (um `meta: "10 min"` na coluna numérica, uma data
 * escrita como número) vai para `extras` com o mesmo nome, e volta igual na leitura: nada se perde.
 */
export function paraColunas(fm: Record<string, unknown>, colunas: Colunas, fora: string[] = ["tipo"]) {
  const valores: Record<string, SQLInputValue> = {};
  const extras: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fm)) {
    if (fora.includes(k) || v === undefined) continue;
    const t = colunas[k];
    if (!t) extras[k] = v;
    else if (v === null) valores[k] = null;
    else if (!cabe(v, t)) extras[k] = v;
    else valores[k] = t === "json" ? JSON.stringify(v) : t === "bool" ? (v ? 1 : 0) : (v as string | number);
  }
  for (const k of Object.keys(colunas)) if (!(k in valores)) valores[k] = null;
  return { valores, extras: JSON.stringify(extras) };
}

/** A linha volta a ser frontmatter: os extras e, por cima, as colunas preenchidas (`null` é "não tem"). */
export function deColunas(linha: Record<string, unknown>, colunas: Colunas, tipo: string): Record<string, unknown> {
  let extras: Record<string, unknown> = {};
  try {
    extras = JSON.parse(String(linha.extras ?? "{}")) as Record<string, unknown>;
  } catch {
    /* extras ilegível: fica só o que está nas colunas */
  }
  const fm: Record<string, unknown> = { tipo, ...extras };
  for (const [k, t] of Object.entries(colunas)) {
    const v = linha[k];
    if (v === null || v === undefined) continue;
    if (t === "json") {
      try {
        fm[k] = JSON.parse(String(v));
      } catch {
        /* coluna JSON quebrada: fica de fora */
      }
    } else if (t === "bool") fm[k] = Number(v) === 1;
    else fm[k] = v;
  }
  return fm;
}

/** `INSERT` com as colunas pedidas, na ordem do objeto. */
export function inserir(db: Banco, tabela: string, valores: Record<string, SQLInputValue>, ou = "") {
  const nomes = Object.keys(valores);
  const sql = `INSERT ${ou} INTO ${tabela} (${nomes.join(", ")}) VALUES (${nomes.map(() => "?").join(", ")})`;
  return db.prepare(sql).run(...nomes.map((n) => valores[n]!));
}

export function atualizarLinha(db: Banco, tabela: string, onde: string, chave: SQLInputValue, valores: Record<string, SQLInputValue>) {
  const nomes = Object.keys(valores);
  db.prepare(`UPDATE ${tabela} SET ${nomes.map((n) => `${n} = ?`).join(", ")} WHERE ${onde} = ?`).run(...nomes.map((n) => valores[n]!), chave);
}

// ------------------------------------------------------------------ o livro da importação

export type Recurso = "tarefas" | "habitos" | "habitos_registros" | "foco";

export function origensVistas(db: Banco, recurso: Recurso): Set<string> {
  const r = db.prepare("SELECT origem FROM importacao_origens WHERE recurso = ?").all(recurso) as Array<{ origem: string }>;
  return new Set(r.map((x) => x.origem));
}

export function marcarVista(db: Banco, recurso: Recurso, origem: string, estado: string, motivo: string | null = null) {
  db.prepare(
    "INSERT INTO importacao_origens (origem, recurso, estado, motivo, vista) VALUES (?, ?, ?, ?, ?) ON CONFLICT (origem) DO UPDATE SET estado = excluded.estado, motivo = excluded.motivo, vista = excluded.vista",
  ).run(origem, recurso, estado, motivo, Date.now());
}

export function marcaDoArquivo(db: Banco, caminho: string): string | null {
  const r = db.prepare("SELECT motivo FROM importacao_origens WHERE origem = ?").get(`arquivo:${caminho}`) as { motivo: string | null } | undefined;
  return r?.motivo ?? null;
}

export const hashDe = (s: string) => createHash("sha1").update(s).digest("hex");

/**
 * A chave de cada linha de um `.jsonl`: o arquivo, o hash da linha e quantas vezes a mesma linha já apareceu antes.
 * O registro só cresce (desfazer é outra linha), então a chave não muda entre uma leitura e outra.
 */
export function chavesDasLinhas(caminho: string, texto: string): Array<{ n: number; linha: string; origem: string }> {
  const vezes = new Map<string, number>();
  const r: Array<{ n: number; linha: string; origem: string }> = [];
  texto.split("\n").forEach((bruta, i) => {
    const linha = bruta.trim();
    if (!linha) return;
    const h = hashDe(linha);
    const k = vezes.get(h) ?? 0;
    vezes.set(h, k + 1);
    r.push({ n: i + 1, linha, origem: `${caminho}#${h}#${k}` });
  });
  return r;
}

export interface DeFora {
  origem: string;
  motivo: string;
}

export interface Relatorio {
  recurso: string;
  quando: string;
  /** Primeira importação (a da subida) ou uma passada depois (nota nova escrita fora da tela). */
  primeira: boolean;
  contagens: Record<string, number>;
  de_fora: DeFora[];
  conferencia: { ok: boolean; detalhes: string[] };
}

export function relatorioGuardado(db: Banco, recurso: string): Relatorio | null {
  const r = db.prepare("SELECT relatorio FROM importacoes_cofre WHERE recurso = ?").get(recurso) as { relatorio: string } | undefined;
  if (!r) return null;
  try {
    return JSON.parse(r.relatorio) as Relatorio;
  } catch {
    return null;
  }
}

export function guardarRelatorio(db: Banco, r: Relatorio) {
  db.prepare(
    "INSERT INTO importacoes_cofre (recurso, feita, relatorio) VALUES (?, ?, ?) ON CONFLICT (recurso) DO UPDATE SET feita = excluded.feita, relatorio = excluded.relatorio",
  ).run(r.recurso, Date.now(), JSON.stringify(r));
}

/**
 * O relatório da primeira importação vira uma entrega (tipo relatório) e uma linha no log. Falhar aqui não derruba a
 * importação: o relatório já está em `importacoes_cofre`.
 */
export async function entregarRelatorio(ctx: Contexto, titulo: string, resumo: string, md: string) {
  console.info(`[lifeos] ${titulo}: ${resumo}`);
  const e = ctx.servicos.get("entregas") as ServicoEntregas | undefined;
  if (!e || typeof e.criar !== "function") return;
  try {
    await e.criar({ execucao: "migracao-banco", tipo: "relatorio", titulo, resumo, md, onde: [["Agenda", "agenda"]], dominio: null });
  } catch (err) {
    console.warn(`[lifeos] o relatório "${titulo}" não virou entrega:`, err instanceof Error ? err.message : err);
  }
}

export function mdDoRelatorio(r: Relatorio, rotulos: Record<string, string>): string {
  const linhas = [
    "As notas de antes ficaram no cofre como estavam: a importação só leu.",
    "",
    "| | |",
    "|---|---|",
    ...Object.entries(r.contagens).map(([k, v]) => `| ${rotulos[k] ?? k} | ${v} |`),
    "",
    `**Conferência:** ${r.conferencia.ok ? "as contagens batem." : "há diferença; veja abaixo."}`,
    ...r.conferencia.detalhes.map((d) => `- ${d}`),
  ];
  if (r.de_fora.length) {
    linhas.push("", "## Ficaram de fora", "", ...r.de_fora.slice(0, 200).map((d) => `- \`${d.origem}\`: ${d.motivo}`));
    if (r.de_fora.length > 200) linhas.push(`- e mais ${r.de_fora.length - 200}.`);
  }
  return linhas.join("\n") + "\n";
}

/** `AAAA-MM-DD-HHMM` no fuso, para o nome de um arquivo exportado. */
export function carimbo(fuso: string, agora = Date.now()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(agora)
    .reduce<Record<string, string>>((a, x) => ((a[x.type] = x.value), a), {});
  return `${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}`;
}
