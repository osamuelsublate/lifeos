import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrar } from "../db/index.ts";
import type { ContratoDoApp } from "./contrato.ts";

/**
 * Os dados de um app plugin (docs/reestruturacao/spec.md §4.3, §5): cada app tem a sua pasta
 * `<pastaDeDados>/apps/<slug>/` (`~/.local/share/lifeos/apps/<slug>/`), com `dados/` (o banco) e `arquivos/`. As duas
 * são montadas no container em `/dados` e `/arquivos` pelo `infra/compose.yaml` do app, que recebe os caminhos da
 * máquina em `LIFEOS_PASTA_DADOS` e `LIFEOS_PASTA_ARQUIVOS`; dentro do container, o app lê `LIFEOS_DB=/dados/app.db`
 * e `LIFEOS_ARQUIVOS=/arquivos`.
 *
 * O banco SQLite do app (`dados.banco: "sqlite"`) recebe as migrações de `servidor/migracoes/NNN-nome.sql` antes de o
 * app subir, uma vez cada, registradas na tabela `_migracoes` do próprio banco (o mesmo esquema do banco do LifeOS).
 * O banco nunca é apagado nem recriado: só aberto e migrado. Um app não vê o banco de outro nem o do LifeOS.
 *
 * O guarda-chuva (onda 3.1, `infra.ts`): com `dados.banco: "postgres"`, a pasta `postgres/` (os dados do Postgres do
 * app, `LIFEOS_PASTA_POSTGRES`) e a senha do banco, gerada uma vez e guardada em `postgres.senha` (600, fora da pasta
 * do banco; `LIFEOS_PG_SENHA`); com um serviço `redis`, a pasta `redis/` (`LIFEOS_PASTA_REDIS`). As migrações do
 * Postgres ficam com o app nesta onda.
 */

export const PASTA_DAS_MIGRACOES = join("servidor", "migracoes");
export const NOME_DO_BANCO = "app.db";
/** Onde as pastas ficam dentro do container. */
export const DADOS_NO_CONTAINER = "/dados";
export const ARQUIVOS_NO_CONTAINER = "/arquivos";

export interface PastasDoApp {
  /** `<pastaDeDados>/apps/<slug>/` */
  raiz: string;
  dados: string;
  arquivos: string;
  /** O arquivo do banco na máquina (`<raiz>/dados/app.db`). */
  banco: string;
  /** Os dados do Postgres do app (`<raiz>/postgres/`) e a senha (`<raiz>/postgres.senha`), e os do redis (`<raiz>/redis/`). */
  postgres: string;
  senhaDoPostgres: string;
  redis: string;
  /** O cache dos serviços (`<raiz>/cache/`, montado em `/cache`): modelos baixados; não entra na exportação. */
  cache: string;
}

export const pastasDoApp = (pastaDeDados: string, slug: string): PastasDoApp => {
  const raiz = join(pastaDeDados, "apps", slug);
  return {
    raiz,
    dados: join(raiz, "dados"),
    arquivos: join(raiz, "arquivos"),
    banco: join(raiz, "dados", NOME_DO_BANCO),
    postgres: join(raiz, "postgres"),
    senhaDoPostgres: join(raiz, "postgres.senha"),
    redis: join(raiz, "redis"),
    cache: join(raiz, "cache"),
  };
};

/** Cria (se faltar) as pastas `dados/` e `arquivos/` do app. Nunca apaga nada. */
export function prepararPastas(pastaDeDados: string, slug: string): PastasDoApp {
  const p = pastasDoApp(pastaDeDados, slug);
  mkdirSync(p.dados, { recursive: true, mode: 0o700 });
  mkdirSync(p.arquivos, { recursive: true, mode: 0o700 });
  mkdirSync(p.cache, { recursive: true, mode: 0o700 });
  return p;
}

/** As migrações da pasta do app, em ordem (`NNN-nome.sql`). */
export function migracoesDoApp(pastaDoApp: string): string[] {
  const pasta = join(pastaDoApp, PASTA_DAS_MIGRACOES);
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta)
    .filter((f) => /^\d{3}-.+\.sql$/.test(f))
    .sort();
}

/**
 * Abre o banco do app (cria o arquivo só se ainda não existe) e aplica as migrações pendentes. Devolve os nomes das
 * que aplicou agora. Uma migração que falha é desfeita inteira e lança com o nome do arquivo.
 */
export function migrarBancoDoApp(pastaDoApp: string, arquivoDoBanco: string): string[] {
  const pasta = join(pastaDoApp, PASTA_DAS_MIGRACOES);
  const db = new DatabaseSync(arquivoDoBanco);
  try {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    db.exec("CREATE TABLE IF NOT EXISTS _migracoes (nome TEXT PRIMARY KEY, aplicada_em TEXT NOT NULL)");
    const antes = new Set((db.prepare("SELECT nome FROM _migracoes").all() as Array<{ nome: string }>).map((r) => r.nome));
    const pendentes = migracoesDoApp(pastaDoApp).filter((f) => !antes.has(f));
    if (!pendentes.length) return [];
    try {
      migrar(db, pasta);
    } catch (e) {
      const feitas = new Set((db.prepare("SELECT nome FROM _migracoes").all() as Array<{ nome: string }>).map((r) => r.nome));
      const falhou = pendentes.find((f) => !feitas.has(f)) ?? "?";
      throw new Error(`a migração ${falhou} falhou: ${(e as Error).message}`);
    }
    return pendentes;
  } finally {
    db.close();
  }
}

/**
 * Antes de subir: cria as pastas, migra o banco (só `dados.banco: "sqlite"`) e devolve as variáveis do compose com os
 * caminhos da máquina e o dono dos arquivos (o container roda com o mesmo usuário, para escrever nas pastas).
 */
/** A senha do Postgres do app: a que já está em `postgres.senha`, ou uma nova (só letras e números, para caber na URL). */
export function senhaDoPostgres(arquivo: string): string {
  try {
    const s = readFileSync(arquivo, "utf8").trim();
    if (/^[A-Za-z0-9]{16,}$/.test(s)) return s;
  } catch {
    /* ainda não tem: gera */
  }
  const nova = randomBytes(24).toString("hex");
  writeFileSync(arquivo, nova + "\n", { mode: 0o600 });
  return nova;
}

export function prepararDados(o: { pastaDeDados: string; slug: string; pastaDoApp: string; contrato: Pick<ContratoDoApp, "dados"> & Partial<Pick<ContratoDoApp, "servicos">> }): {
  pastas: PastasDoApp;
  aplicadas: string[];
  env: Record<string, string>;
} {
  const pastas = prepararPastas(o.pastaDeDados, o.slug);
  const aplicadas = o.contrato.dados.banco === "sqlite" ? migrarBancoDoApp(o.pastaDoApp, pastas.banco) : [];
  const env: Record<string, string> = {
    LIFEOS_PASTA_DADOS: pastas.dados,
    LIFEOS_PASTA_ARQUIVOS: pastas.arquivos,
    LIFEOS_PASTA_CACHE: pastas.cache,
    LIFEOS_DB: `${DADOS_NO_CONTAINER}/${NOME_DO_BANCO}`,
    LIFEOS_ARQUIVOS: ARQUIVOS_NO_CONTAINER,
  };
  if (o.contrato.dados.banco === "postgres") {
    mkdirSync(pastas.postgres, { recursive: true, mode: 0o700 });
    env.LIFEOS_PASTA_POSTGRES = pastas.postgres;
    env.LIFEOS_PG_SENHA = senhaDoPostgres(pastas.senhaDoPostgres);
  }
  if ((o.contrato.servicos ?? []).some((s) => s.tipo === "redis")) {
    mkdirSync(pastas.redis, { recursive: true, mode: 0o700 });
    env.LIFEOS_PASTA_REDIS = pastas.redis;
  }
  if (typeof process.getuid === "function" && typeof process.getgid === "function") {
    env.LIFEOS_UID = String(process.getuid());
    env.LIFEOS_GID = String(process.getgid());
  }
  return { pastas, aplicadas, env };
}
