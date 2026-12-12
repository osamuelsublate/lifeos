import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

/**
 * O SQLite embutido no Node 22 (`node:sqlite`), com FTS5. Sem dependência nativa para compilar.
 * (Troca do `better-sqlite3` do prompt: o node-gyp não compila em todas as máquinas, e a instalação limpa precisa
 * funcionar em Linux, WSL e macOS sem ferramentas de build.)
 */
export type Banco = DatabaseSync;

const PASTA_MIGRACOES = join(dirname(fileURLToPath(import.meta.url)), "migracoes");

/**
 * Abre o SQLite do estado operacional e aplica as migrações pendentes.
 *
 * Migrações: `db/migracoes/NNN-nome.sql`, aplicadas em ordem de nome, uma vez cada.
 * Faixas por módulo, para frentes paralelas não colidirem:
 *   000–099 núcleo · 100–199 cofre e índice · 200–299 execuções, eventos, aprovações, entregas lidas
 *   300–399 agendador e rotinas · 400–499 conectores e caches de agenda/e-mail · 500–599 uso do plano, notificações
 *   600–699 apps e artefatos · 700–799 configuração e instalação
 */
export function abrirBanco(arquivo: string): Banco {
  if (arquivo !== ":memory:") mkdirSync(dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrar(db);
  return db;
}

/** Roda `f` numa transação; desfaz tudo se lançar. */
export function transacao<T>(db: Banco, f: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = f();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function migrar(db: Banco, pasta = PASTA_MIGRACOES) {
  db.exec("CREATE TABLE IF NOT EXISTS _migracoes (nome TEXT PRIMARY KEY, aplicada_em TEXT NOT NULL)");
  const feitas = new Set((db.prepare("SELECT nome FROM _migracoes").all() as Array<{ nome: string }>).map((r) => r.nome));
  const arquivos = readdirSync(pasta).filter((f) => /^\d{3}-.+\.sql$/.test(f)).sort();
  const registrar = db.prepare("INSERT INTO _migracoes (nome, aplicada_em) VALUES (?, ?)");
  for (const f of arquivos) {
    if (feitas.has(f)) continue;
    const sql = readFileSync(join(pasta, f), "utf8");
    transacao(db, () => {
      db.exec(sql);
      registrar.run(f, new Date().toISOString());
    });
  }
}
