import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { NOME_DO_CONTRATO, SLUG_DO_APP, validarContrato, type ContratoDoApp } from "./contrato.ts";
import { pastasDoApp } from "./dados-app.ts";

/**
 * O Claude dentro dos apps plugin (docs/reestruturacao/spec.md §6.1, onda 5.1): ver as tabelas (`app_esquema`),
 * consultar (`app_consultar`, só leitura) e alterar (`app_alterar`, numa transação) o banco de um app, sobre o arquivo
 * que `dados-app.ts` cria (`<pastaDeDados>/apps/<slug>/dados/app.db`). As ferramentas ficam em
 * `motor/claude/ferramentas.ts`; aqui, só a lógica, sem o SDK.
 *
 * Quem para em Aprovações não é este módulo: `app_alterar` está em `NUNCA_LIVRES` e em `ESPERAM_DEPOIS_DE_CONECTOR`
 * (contrato/aprovacao.ts). Num pedido seu, roda; numa sugestão, rotina ou tarefa, ou depois de ler um conector, para
 * em Aprovações com a prévia das linhas afetadas (`comPreviaDaAlteracao`, que a ponte põe na `entrada` mostrada).
 *
 * Por enquanto, **ainda só SQLite**: um app com `dados.banco` `tinydb` ou `postgres` recebe a recusa `AINDA_SO_SQLITE`
 * (o contrato aceita os dois; as ferramentas vêm depois).
 */

export const LIMITE_DE_LINHAS = 500;
export const TEMPO_MAXIMO_MS = 5_000;
/** Quantas linhas a prévia de uma alteração e a resposta de `app_alterar` mostram. */
export const LINHAS_NA_PREVIA = 20;
export const FERRAMENTA_APP_ALTERAR = "mcp__lifeos__app_alterar";

export interface PastasDoClaude {
  /** Onde moram as pastas dos apps (`LIFEOS_APPS_PASTA`). */
  pastaDosApps: string;
  /** A pasta de dados do LifeOS (`LIFEOS_DADOS`), com `apps/<slug>/dados/app.db`. */
  pastaDeDados: string;
}

export interface AppDoClaude {
  slug: string;
  nome: string;
  descricao: string;
  banco: ContratoDoApp["dados"]["banco"];
  /** A pasta do código, spec e plan (`<pastaDosApps>/<slug>/`). */
  pasta: string;
  /** O arquivo do banco SQLite na máquina (pode ainda não existir: o app nunca subiu). */
  arquivoDoBanco: string;
}

export class ErroDoApp extends Error {}

export const aindaSoSqlite = (app: Pick<AppDoClaude, "nome" | "slug" | "banco">) =>
  `O app ${app.nome} (${app.slug}) usa ${app.banco}: as ferramentas de banco do LifeOS ainda só SQLite (TinyDB e Postgres vêm depois). Para entender os dados, leia a pasta do app.`;

/** Os apps plugin instalados (pasta com um `lifeos-app.json` válido). Os inválidos ficam de fora. Síncrono e sem Docker. */
export function listarAppsDoClaude(p: Pick<PastasDoClaude, "pastaDosApps"> & Partial<PastasDoClaude>): AppDoClaude[] {
  let nomes: string[];
  try {
    nomes = readdirSync(p.pastaDosApps, { withFileTypes: true })
      .filter((d) => d.isDirectory() && SLUG_DO_APP.test(d.name))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
  const apps: AppDoClaude[] = [];
  for (const slug of nomes) {
    const a = lerApp(p, slug);
    if (a) apps.push(a);
  }
  return apps;
}

function lerApp(p: Pick<PastasDoClaude, "pastaDosApps"> & Partial<PastasDoClaude>, slug: string): AppDoClaude | null {
  const pasta = join(p.pastaDosApps, slug);
  const arquivo = join(pasta, NOME_DO_CONTRATO);
  if (!existsSync(arquivo)) return null;
  let texto: string;
  try {
    texto = readFileSync(arquivo, "utf8");
  } catch {
    return null;
  }
  const r = validarContrato(texto, slug);
  if (!r.ok) return null;
  const c = r.contrato;
  return {
    slug,
    nome: c.nome,
    descricao: c.descricao,
    banco: c.dados.banco,
    pasta,
    arquivoDoBanco: p.pastaDeDados ? pastasDoApp(p.pastaDeDados, slug).banco : "",
  };
}

/** O app com banco SQLite pronto para as ferramentas, ou lança `ErroDoApp` com o motivo para o Claude. */
export function exigirAppSqlite(p: PastasDoClaude, slug: string): AppDoClaude {
  if (!SLUG_DO_APP.test(slug)) throw new ErroDoApp("slug: só minúsculas, números e hífens.");
  const app = lerApp(p, slug);
  if (!app) {
    const nomes = listarAppsDoClaude(p).map((a) => a.slug);
    throw new ErroDoApp(`Não há app plugin ${slug} instalado${nomes.length ? ` (os instalados: ${nomes.join(", ")})` : ""}.`);
  }
  if (app.banco === "nenhum") throw new ErroDoApp(`O app ${app.nome} (${slug}) não tem banco (dados.banco: nenhum).`);
  if (app.banco !== "sqlite") throw new ErroDoApp(aindaSoSqlite(app));
  if (!existsSync(app.arquivoDoBanco)) throw new ErroDoApp(`O banco do app ${app.nome} ainda não existe: o app nunca subiu (ligue o app uma vez).`);
  return app;
}

// ------------------------------------------------------------------ o SQL: um comando, e de que tipo

/**
 * O esqueleto do SQL: sem comentários, com as cadeias (`'…'`) e os nomes entre aspas (`"…"`, `[…]`, `` `…` ``)
 * trocados por marcadores. Serve para contar os comandos e achar as palavras-chave sem cair num `;` dentro de uma
 * cadeia. Um comentário ou uma cadeia sem fim lança.
 */
export function esqueletoDoSql(sql: string): string {
  let s = "";
  for (let i = 0; i < sql.length; ) {
    const c = sql[i]!;
    const d = sql[i + 1];
    if (c === "-" && d === "-") {
      const f = sql.indexOf("\n", i);
      i = f < 0 ? sql.length : f + 1;
      s += " ";
    } else if (c === "/" && d === "*") {
      const f = sql.indexOf("*/", i + 2);
      if (f < 0) throw new ErroDoApp("Um comentário /* sem fim.");
      i = f + 2;
      s += " ";
    } else if (c === "'" || c === '"' || c === "`" || c === "[") {
      const fim = c === "[" ? "]" : c;
      let j = i + 1;
      for (;;) {
        const k = sql.indexOf(fim, j);
        if (k < 0) throw new ErroDoApp(c === "'" ? "Uma cadeia de texto sem fim." : "Um nome entre aspas sem fim.");
        // aspas dobradas ('' ou "") escapam a aspa
        if (fim !== "]" && sql[k + 1] === fim) {
          j = k + 2;
          continue;
        }
        i = k + 1;
        break;
      }
      s += c === "'" ? "''" : '"_"';
    } else {
      s += c;
      i++;
    }
  }
  return s.trim();
}

/** Sem o `;` do fim. Mais de um comando lança. */
function umComando(sql: string): { sql: string; esqueleto: string } {
  const esq = esqueletoDoSql(sql).replace(/[;\s]+$/, "");
  if (!esq) throw new ErroDoApp("O SQL está vazio.");
  if (esq.includes(";")) throw new ErroDoApp("Um comando por vez (sem ; no meio).");
  return { sql: sql.trim().replace(/[;\s]+$/, ""), esqueleto: esq };
}

const PRAGMA_TABLE_INFO = /^PRAGMA\s+table_info\s*\(\s*(?:"_"|''|[A-Za-z_]\w*)\s*\)$/i;
const ESCRITA = /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|ATTACH|DETACH|VACUUM|REINDEX|PRAGMA)\b/i;

/** Confere um SQL de `app_consultar`: só `SELECT`, `WITH … SELECT` e `PRAGMA table_info(tabela)`. Lança com o motivo. */
export function conferirConsulta(sql: string): string {
  const { sql: limpo, esqueleto } = umComando(sql);
  if (PRAGMA_TABLE_INFO.test(esqueleto)) return limpo;
  const primeira = (/^\(*\s*([A-Za-z]+)/.exec(esqueleto)?.[1] ?? "").toUpperCase();
  if (primeira !== "SELECT" && primeira !== "WITH") {
    throw new ErroDoApp("app_consultar só lê: aceita SELECT, WITH … SELECT e PRAGMA table_info(tabela). Para mudar dados, use mcp__lifeos__app_alterar.");
  }
  if (ESCRITA.test(esqueleto)) throw new ErroDoApp("app_consultar só lê: este SQL tem um comando de escrita. Para mudar dados, use mcp__lifeos__app_alterar.");
  return limpo;
}

export type TipoDeAlteracao = "INSERT" | "UPDATE" | "DELETE";

/** Confere um SQL de `app_alterar`: um INSERT, UPDATE ou DELETE, sem RETURNING, fora das tabelas internas. */
export function conferirAlteracao(sql: string): { sql: string; tipo: TipoDeAlteracao; tabela: string } {
  const { sql: limpo, esqueleto } = umComando(sql);
  const primeira = (/^([A-Za-z]+)/.exec(esqueleto)?.[1] ?? "").toUpperCase();
  const tipo: TipoDeAlteracao | null = primeira === "INSERT" || primeira === "REPLACE" ? "INSERT" : primeira === "UPDATE" ? "UPDATE" : primeira === "DELETE" ? "DELETE" : null;
  if (!tipo) throw new ErroDoApp("app_alterar aceita um INSERT, UPDATE ou DELETE por vez (para ler, use mcp__lifeos__app_consultar; o esquema muda pelas migrações do app).");
  if (/\bRETURNING\b/i.test(esqueleto)) throw new ErroDoApp("Sem RETURNING: a ponte devolve as linhas que mudaram.");
  const tabela = tabelaDoComando(limpo);
  if (!tabela) throw new ErroDoApp("Não achei a tabela do comando.");
  if (/^(sqlite_|_migracoes$)/i.test(tabela)) throw new ErroDoApp(`A tabela ${tabela} é interna: não se altera por aqui.`);
  return { sql: limpo, tipo, tabela };
}

/** A tabela de um INSERT/UPDATE/DELETE (sem o esquema `main.`), ou `null`. */
export function tabelaDoComando(sql: string): string | null {
  const semComentarios = sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").trim();
  const m = /^(?:DELETE\s+FROM|UPDATE(?:\s+OR\s+[A-Za-z]+)?|(?:INSERT(?:\s+OR\s+[A-Za-z]+)?|REPLACE)\s+INTO)\s+(?:(?:"[^"]+"|\[[^\]]+\]|`[^`]+`|[\w]+)\s*\.\s*)?("([^"]+)"|\[([^\]]+)\]|`([^`]+)`|([\w]+))/i.exec(semComentarios);
  if (!m) return null;
  return m[2] ?? m[3] ?? m[4] ?? m[5] ?? null;
}

// ------------------------------------------------------------------ as três operações

type Linha = Record<string, unknown>;

export interface TabelaDoEsquema {
  nome: string;
  tipo: "table" | "view";
  colunas: Array<{ nome: string; tipo: string; chave: boolean; obrigatoria: boolean }>;
  linhas: number | null;
}

/** As tabelas (e visões) do banco do app, com as colunas e a quantidade de linhas. Sem `_migracoes` nem `sqlite_*`. */
export function esquemaDoApp(app: AppDoClaude): TabelaDoEsquema[] {
  const db = new DatabaseSync(app.arquivoDoBanco, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 2000");
    const objs = db
      .prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name <> '_migracoes' ORDER BY type, name")
      .all() as Array<{ name: string; type: "table" | "view" }>;
    return objs.map((o) => {
      const q = `"${o.name.replace(/"/g, '""')}"`;
      const cols = db.prepare(`PRAGMA table_info(${q})`).all() as Array<{ name: string; type: string; pk: number; notnull: number }>;
      let linhas: number | null = null;
      try {
        linhas = Number((db.prepare(`SELECT count(*) AS n FROM ${q}`).get() as { n: number }).n);
      } catch {
        /* uma visão quebrada: sem a contagem */
      }
      return { nome: o.name, tipo: o.type, colunas: cols.map((c) => ({ nome: c.name, tipo: c.type || "?", chave: c.pk > 0, obrigatoria: !!c.notnull })), linhas };
    });
  } finally {
    db.close();
  }
}

export interface ResultadoDaConsulta {
  colunas: string[];
  linhas: Linha[];
  /** Havia mais linhas que o limite. */
  cortada: boolean;
}

// roda num processo à parte: o node:sqlite não tem como interromper uma consulta presa no SQLite (um worker não para
// enquanto o código nativo roda), e um processo se encerra no prazo com SIGKILL
const CODIGO_DA_CONSULTA = `
let entrada = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (entrada += c));
process.stdin.on("end", () => {
  const w = JSON.parse(entrada);
  const { DatabaseSync } = require("node:sqlite");
  let db;
  let saida;
  try {
    db = new DatabaseSync(w.arquivo, { readOnly: true });
    db.exec("PRAGMA query_only = ON; PRAGMA busy_timeout = 2000;");
    const st = db.prepare(w.sql);
    const colunas = st.columns().map((c) => c.name);
    if (!colunas.length) throw new Error("este SQL não devolve linhas");
    const linhas = [];
    let cortada = false;
    for (const l of st.iterate()) {
      if (linhas.length >= w.limite) { cortada = true; break; }
      const o = {};
      for (const k of Object.keys(l)) {
        const v = l[k];
        o[k] = v instanceof Uint8Array ? { blob: v.byteLength } : typeof v === "bigint" ? String(v) : v;
      }
      linhas.push(o);
    }
    saida = { ok: true, colunas, linhas, cortada };
  } catch (e) {
    saida = { ok: false, erro: String((e && e.message) || e) };
  } finally {
    try { db && db.close(); } catch {}
  }
  process.stdout.write(JSON.stringify(saida));
});`;

/**
 * `app_consultar`: o banco aberto só para leitura (`readOnly` e `query_only`), um comando que lê, até `limite` linhas
 * (500) e no máximo `tempoMs` (5 s; passou, o processo da consulta é encerrado e a consulta recusada).
 */
export async function consultarApp(app: AppDoClaude, sql: string, o: { limite?: number; tempoMs?: number } = {}): Promise<ResultadoDaConsulta> {
  const conferido = conferirConsulta(sql);
  const limite = Math.min(Math.max(1, o.limite ?? LIMITE_DE_LINHAS), LIMITE_DE_LINHAS);
  const tempoMs = o.tempoMs ?? TEMPO_MAXIMO_MS;
  return new Promise((ok, falhou) => {
    const filho = spawn(process.execPath, ["--no-warnings", "-e", CODIGO_DA_CONSULTA], { stdio: ["pipe", "pipe", "pipe"], env: { PATH: process.env.PATH ?? "" } });
    let saida = "";
    let erro = "";
    let feito = false;
    const acabar = (f: () => void) => {
      if (feito) return;
      feito = true;
      clearTimeout(prazo);
      if (filho.exitCode === null) filho.kill("SIGKILL");
      f();
    };
    const prazo = setTimeout(() => acabar(() => falhou(new ErroDoApp(`A consulta passou do tempo máximo (${Math.round(tempoMs / 1000)} s) e foi interrompida. Use um filtro (WHERE) ou LIMIT.`))), tempoMs);
    filho.stdout.setEncoding("utf8").on("data", (c: string) => (saida += c));
    filho.stderr.setEncoding("utf8").on("data", (c: string) => (erro += c));
    filho.once("error", (e) => acabar(() => falhou(new ErroDoApp(`A consulta não rodou: ${e.message}`))));
    filho.once("close", () =>
      acabar(() => {
        let m: { ok: true; colunas: string[]; linhas: Linha[]; cortada: boolean } | { ok: false; erro: string };
        try {
          m = JSON.parse(saida);
        } catch {
          return falhou(new ErroDoApp(`A consulta terminou sem resposta${erro.trim() ? `: ${erro.trim().slice(0, 300)}` : "."}`));
        }
        if (!m.ok) return falhou(new ErroDoApp(`O SQLite recusou: ${m.erro}`));
        ok({ colunas: m.colunas, linhas: m.linhas, cortada: m.cortada });
      }),
    );
    filho.stdin.end(JSON.stringify({ arquivo: app.arquivoDoBanco, sql: conferido, limite }));
  });
}

export interface PreviaDaAlteracao {
  tipo: TipoDeAlteracao;
  tabela: string;
  /** Quantas linhas o comando muda. */
  afetadas: number;
  /** INSERT: as que entram; DELETE: as que saem; UPDATE: como ficam. */
  linhas: Linha[];
  /** Só no UPDATE (numa tabela com rowid): como as linhas estão hoje. */
  antes?: Linha[];
}

const ROWID = "__lifeos_rowid";

/** Abre o banco para escrever, roda `f` numa transação e desfaz (`desfazer`) ou grava. */
function naTransacao<T>(app: AppDoClaude, desfazer: boolean, f: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(app.arquivoDoBanco);
  try {
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    db.exec("BEGIN IMMEDIATE");
    try {
      const r = f(db);
      db.exec(desfazer ? "ROLLBACK" : "COMMIT");
      return r;
    } catch (e) {
      try {
        db.exec("ROLLBACK");
      } catch {
        /* já desfeita */
      }
      throw e;
    }
  } finally {
    db.close();
  }
}

const recusaDoSqlite = (e: unknown) => (e instanceof ErroDoApp ? e : new ErroDoApp(`O SQLite recusou: ${e instanceof Error ? e.message : String(e)}`));

/**
 * A prévia de `app_alterar`, sem mudar nada: roda o comando com `RETURNING` numa transação e desfaz. No UPDATE, pega
 * também os `rowid` para mostrar como as linhas estão hoje.
 */
export function previaDaAlteracao(app: AppDoClaude, sql: string): PreviaDaAlteracao {
  const c = conferirAlteracao(sql);
  try {
    const { linhas, rowids } = naTransacao(app, true, (db) => {
      let rs: Linha[];
      try {
        rs = db.prepare(`${c.sql} RETURNING ${c.tipo === "UPDATE" ? `rowid AS ${ROWID}, ` : ""}*`).all() as Linha[];
      } catch (e) {
        // uma tabela WITHOUT ROWID: sem o "antes"
        if (c.tipo !== "UPDATE" || !/rowid/i.test(String((e as Error).message))) throw e;
        rs = db.prepare(`${c.sql} RETURNING *`).all() as Linha[];
      }
      const rowids = rs.map((l) => l[ROWID]).filter((x) => typeof x === "number" || typeof x === "bigint");
      return { linhas: rs.map(({ [ROWID]: _r, ...resto }) => ({ ...resto })), rowids };
    });
    const previa: PreviaDaAlteracao = { tipo: c.tipo, tabela: c.tabela, afetadas: linhas.length, linhas };
    if (c.tipo === "UPDATE" && rowids.length) {
      const db = new DatabaseSync(app.arquivoDoBanco, { readOnly: true });
      try {
        const alvo = rowids.slice(0, LINHAS_NA_PREVIA);
        previa.antes = (db.prepare(`SELECT * FROM "${c.tabela.replace(/"/g, '""')}" WHERE rowid IN (${alvo.map(() => "?").join(", ")})`).all(...(alvo as number[])) as Linha[]).map((l) => ({ ...l }));
      } finally {
        db.close();
      }
    }
    return previa;
  } catch (e) {
    throw recusaDoSqlite(e);
  }
}

/** `app_alterar`: o comando numa transação; devolve as linhas que mudaram (pelo `RETURNING`). */
export function alterarApp(app: AppDoClaude, sql: string): { tipo: TipoDeAlteracao; tabela: string; afetadas: number; linhas: Linha[] } {
  const c = conferirAlteracao(sql);
  try {
    const linhas = naTransacao(app, false, (db) => (db.prepare(`${c.sql} RETURNING *`).all() as Linha[]).map((l) => ({ ...l })));
    return { tipo: c.tipo, tabela: c.tabela, afetadas: linhas.length, linhas };
  } catch (e) {
    throw recusaDoSqlite(e);
  }
}

// ------------------------------------------------------------------ o texto para o Claude e para Aprovações

const valorEmTexto = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (v instanceof Uint8Array) return `<blob de ${v.byteLength} bytes>`;
  if (typeof v === "object" && typeof (v as { blob?: unknown }).blob === "number") return `<blob de ${(v as { blob: number }).blob} bytes>`;
  const s = typeof v === "string" ? v : String(v);
  const uma = s.replace(/\s+/g, " ");
  return uma.length > 200 ? `${uma.slice(0, 199)}…` : uma;
};

/** As linhas como uma tabela de texto (`a | b`), até `max` linhas. */
export function tabelaEmTexto(linhas: Linha[], colunas = linhas[0] ? Object.keys(linhas[0]) : [], max = linhas.length): string {
  if (!linhas.length) return "(nenhuma linha)";
  const corpo = linhas.slice(0, max).map((l) => colunas.map((c) => valorEmTexto(l[c])).join(" | "));
  const resto = linhas.length > max ? [`… e mais ${linhas.length - max} linha(s)`] : [];
  return [colunas.join(" | "), ...corpo, ...resto].join("\n");
}

export function esquemaEmTexto(app: AppDoClaude, tabelas: TabelaDoEsquema[]): string {
  const cab = `App ${app.nome} (${app.slug}), banco SQLite (só leitura por mcp__lifeos__app_consultar; até ${LIMITE_DE_LINHAS} linhas por consulta).`;
  if (!tabelas.length) return `${cab}\nO banco ainda não tem tabelas.`;
  const partes = tabelas.map((t) => {
    const cols = t.colunas.map((c) => `${c.nome} ${c.tipo}${c.chave ? " (chave)" : ""}${c.obrigatoria && !c.chave ? " (obrigatória)" : ""}`).join(", ");
    return `- ${t.tipo === "view" ? "visão" : "tabela"} ${t.nome}: ${t.linhas ?? "?"} linha(s). Colunas: ${cols}`;
  });
  return [cab, ...partes].join("\n");
}

const VERBO: Record<TipoDeAlteracao, [string, string]> = { INSERT: ["entrar", "entra"], UPDATE: ["mudar", "muda"], DELETE: ["sair", "sai"] };

export function previaEmTexto(app: AppDoClaude, p: PreviaDaAlteracao): string {
  const n = p.afetadas;
  const cab = `App ${app.nome} (${app.slug}), tabela ${p.tabela}: ${n === 0 ? `nenhuma linha vai ${VERBO[p.tipo][0]}` : `${n} linha(s) vão ${VERBO[p.tipo][0]}`}.`;
  if (!n) return cab;
  if (p.tipo === "UPDATE" && p.antes?.length) {
    return `${cab}\n\nComo estão hoje:\n${tabelaEmTexto(p.antes, undefined, LINHAS_NA_PREVIA)}\n\nComo ficam:\n${tabelaEmTexto(p.linhas, undefined, LINHAS_NA_PREVIA)}`;
  }
  return `${cab}\n\n${p.tipo === "DELETE" ? "As que saem" : p.tipo === "INSERT" ? "As que entram" : "Como ficam"}:\n${tabelaEmTexto(p.linhas, undefined, LINHAS_NA_PREVIA)}`;
}

/**
 * A `entrada` de `app_alterar` como Aprovações mostra: com `app` (o nome) e `previa` (as linhas afetadas, sem mudar
 * nada). Se a prévia não sai (o SQL está errado, o app sumiu), o motivo vai no lugar dela. Nunca lança.
 */
export function comPreviaDaAlteracao(p: Partial<PastasDoClaude>, entrada: Record<string, unknown>): Record<string, unknown> {
  const slug = typeof entrada.slug === "string" ? entrada.slug : "";
  const sql = typeof entrada.sql === "string" ? entrada.sql : "";
  try {
    if (!p.pastaDosApps || !p.pastaDeDados) throw new ErroDoApp("a ponte não sabe onde ficam os apps");
    const app = exigirAppSqlite({ pastaDosApps: p.pastaDosApps, pastaDeDados: p.pastaDeDados }, slug);
    return { ...entrada, app: app.nome, previa: previaEmTexto(app, previaDaAlteracao(app, sql)) };
  } catch (e) {
    return { ...entrada, previa: `Não deu para montar a prévia: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** A seção do prompt com os apps instalados (vazia se não há nenhum). */
export function appsEmTexto(apps: AppDoClaude[]): string {
  if (!apps.length) return "";
  const linhas = apps.map((a) => {
    const banco = a.banco === "sqlite" ? "SQLite" : a.banco === "nenhum" ? "sem banco" : `${a.banco} (ainda só SQLite nas ferramentas)`;
    return `- ${a.nome} (\`${a.slug}\`)${a.descricao ? `: ${a.descricao.replace(/\s+/g, " ").trim()}` : ""} Banco: ${banco}. Pasta: ${a.pasta}`;
  });
  return [
    "# Apps instalados",
    "",
    "Os apps plugin desta máquina, cada um com o seu banco. Para uma pergunta sobre os dados de um app, veja as tabelas com mcp__lifeos__app_esquema e consulte com mcp__lifeos__app_consultar (só leitura); para mudar dados, mcp__lifeos__app_alterar (numa rotina ou depois de ler um conector, para em Aprovações com a prévia). O código, a spec e o plan ficam na pasta de cada app.",
    "",
    ...linhas,
  ].join("\n");
}
