// O banco do app: o SQLite em LIFEOS_DB (/dados/app.db, uma pasta da máquina montada no container). As tabelas vêm das
// migrações de servidor/migracoes/NNN-nome.sql, que o LifeOS aplica antes de subir, uma vez cada: aqui o servidor só
// abre e usa. Fora do LifeOS (npm start direto), sem LIFEOS_DB, o banco é um arquivo app.db nesta pasta.
import { DatabaseSync } from "node:sqlite";

export const ARQUIVO_DO_BANCO = process.env.LIFEOS_DB || new URL("./app.db", import.meta.url).pathname;

export const db = new DatabaseSync(ARQUIVO_DO_BANCO);
db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
