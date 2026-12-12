import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migracoesDoApp, migrarBancoDoApp, pastasDoApp, prepararDados } from "../../ponte/src/apps/dados-app.ts";
import { criarDocker, type OpcoesDaChamada, type SaidaDoDocker } from "../../ponte/src/apps/docker.ts";

/**
 * Os dados de um app plugin (docs/reestruturacao/spec.md §4.3, §5; onda 1.2): as pastas `dados/` e `arquivos/`, as
 * migrações do app aplicadas uma vez só no `app.db` (tabela `_migracoes`), uma migração nova por cima sem perder
 * linhas, e o reconstruir do docker sem tocar nos volumes. Tudo em pastas temporárias; nunca chama o Docker.
 */

let raiz: string;
let app: string;
let dadosDoLifeos: string;
const contrato = { dados: { banco: "sqlite" as const, arquivos: false } };

const migracao = (nome: string, sql: string) => writeFileSync(join(app, "servidor/migracoes", nome), sql);
const consultar = (arquivo: string, sql: string) => {
  const db = new DatabaseSync(arquivo, { readOnly: true });
  try {
    return db.prepare(sql).all() as Array<Record<string, unknown>>;
  } finally {
    db.close();
  }
};
const inserir = (arquivo: string, texto: string) => {
  const db = new DatabaseSync(arquivo);
  db.prepare("INSERT INTO itens (texto, criado_em) VALUES (?, ?)").run(texto, new Date().toISOString());
  db.close();
};

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-dados-app-"));
  app = join(raiz, "apps/exemplo");
  dadosDoLifeos = join(raiz, "dados");
  mkdirSync(join(app, "servidor/migracoes"), { recursive: true });
  migracao("001-itens.sql", "CREATE TABLE itens (id INTEGER PRIMARY KEY AUTOINCREMENT, texto TEXT NOT NULL, criado_em TEXT NOT NULL);");
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe("dados-app.ts", () => {
  it("prepararDados cria dados/ e arquivos/ em <pastaDeDados>/apps/<slug>/ e devolve as variáveis do compose", () => {
    const r = prepararDados({ pastaDeDados: dadosDoLifeos, slug: "exemplo", pastaDoApp: app, contrato });
    const p = pastasDoApp(dadosDoLifeos, "exemplo");
    expect(r.pastas).toEqual(p);
    expect(p.banco).toBe(join(dadosDoLifeos, "apps/exemplo/dados/app.db"));
    expect(statSync(p.dados).isDirectory() && statSync(p.arquivos).isDirectory()).toBe(true);
    expect(statSync(p.dados).mode & 0o777).toBe(0o700);
    expect(existsSync(p.banco)).toBe(true);
    expect(r.aplicadas).toEqual(["001-itens.sql"]);
    expect(r.env).toMatchObject({ LIFEOS_PASTA_DADOS: p.dados, LIFEOS_PASTA_ARQUIVOS: p.arquivos, LIFEOS_DB: "/dados/app.db", LIFEOS_ARQUIVOS: "/arquivos" });
    expect(r.env.LIFEOS_UID).toBe(String(process.getuid!()));
  });

  it("sem banco sqlite no contrato: cria as pastas, mas nenhum app.db", () => {
    const r = prepararDados({ pastaDeDados: dadosDoLifeos, slug: "exemplo", pastaDoApp: app, contrato: { dados: { banco: "nenhum", arquivos: true } } });
    expect(r.aplicadas).toEqual([]);
    expect(existsSync(r.pastas.arquivos)).toBe(true);
    expect(existsSync(r.pastas.banco)).toBe(false);
  });

  it("as migrações são aplicadas uma vez só", () => {
    const { banco } = prepararDados({ pastaDeDados: dadosDoLifeos, slug: "exemplo", pastaDoApp: app, contrato }).pastas;
    inserir(banco, "comprar pão");
    for (let i = 0; i < 3; i++) expect(prepararDados({ pastaDeDados: dadosDoLifeos, slug: "exemplo", pastaDoApp: app, contrato }).aplicadas).toEqual([]);
    expect(consultar(banco, "SELECT nome FROM _migracoes")).toEqual([{ nome: "001-itens.sql" }]);
    expect(consultar(banco, "SELECT texto FROM itens")).toEqual([{ texto: "comprar pão" }]);
  });

  it("uma migração nova é aplicada por cima sem perder linhas; arquivos fora do padrão NNN-nome.sql ficam de fora", () => {
    const { banco } = prepararDados({ pastaDeDados: dadosDoLifeos, slug: "exemplo", pastaDoApp: app, contrato }).pastas;
    inserir(banco, "comprar pão");
    inserir(banco, "regar as plantas");
    migracao("002-feito.sql", "ALTER TABLE itens ADD COLUMN feito INTEGER NOT NULL DEFAULT 0;");
    migracao("rascunho.sql", "DROP TABLE itens;");
    migracao("003-leia.txt", "DROP TABLE itens;");
    expect(migracoesDoApp(app)).toEqual(["001-itens.sql", "002-feito.sql"]);
    expect(migrarBancoDoApp(app, banco)).toEqual(["002-feito.sql"]);
    expect(consultar(banco, "SELECT texto, feito FROM itens ORDER BY id")).toEqual([
      { texto: "comprar pão", feito: 0 },
      { texto: "regar as plantas", feito: 0 },
    ]);
    expect(consultar(banco, "SELECT nome FROM _migracoes ORDER BY nome").map((r) => r.nome)).toEqual(["001-itens.sql", "002-feito.sql"]);
  });

  it("uma migração que falha é desfeita inteira, lança com o nome e não leva o banco junto", () => {
    const { banco } = prepararDados({ pastaDeDados: dadosDoLifeos, slug: "exemplo", pastaDoApp: app, contrato }).pastas;
    inserir(banco, "comprar pão");
    migracao("002-quebrada.sql", "CREATE TABLE outra (x INTEGER); ALTER TABLE nao_existe ADD COLUMN y INTEGER;");
    expect(() => migrarBancoDoApp(app, banco)).toThrow(/a migração 002-quebrada\.sql falhou/);
    expect(consultar(banco, "SELECT name FROM sqlite_master WHERE name = 'outra'")).toEqual([]);
    expect(consultar(banco, "SELECT nome FROM _migracoes")).toEqual([{ nome: "001-itens.sql" }]);
    expect(consultar(banco, "SELECT texto FROM itens")).toEqual([{ texto: "comprar pão" }]);
  });

  it("um app sem servidor/migracoes/ ganha um banco vazio, só com _migracoes", () => {
    rmSync(join(app, "servidor"), { recursive: true });
    const r = prepararDados({ pastaDeDados: dadosDoLifeos, slug: "exemplo", pastaDoApp: app, contrato });
    expect(r.aplicadas).toEqual([]);
    expect(consultar(r.pastas.banco, "SELECT count(*) AS n FROM _migracoes")).toEqual([{ n: 0 }]);
  });
});

describe("docker.reconstruir", () => {
  it("build --no-cache e up --force-recreate com as variáveis; nunca down nem -v", async () => {
    const chamadas: Array<{ args: string[]; o?: OpcoesDaChamada }> = [];
    const docker = criarDocker({
      executar: async (args, o): Promise<SaidaDoDocker> => {
        chamadas.push({ args, ...(o ? { o } : {}) });
        return { codigo: 0, saida: "", erro: "" };
      },
    });
    await docker.reconstruir("lifeos-exemplo", "/x/exemplo/infra/compose.yaml", { LIFEOS_PORTA: "7801", LIFEOS_PASTA_DADOS: "/d" }, "/x/exemplo");
    expect(chamadas.map((c) => c.args.join(" "))).toEqual([
      "compose -p lifeos-exemplo -f /x/exemplo/infra/compose.yaml build --no-cache",
      "compose -p lifeos-exemplo -f /x/exemplo/infra/compose.yaml up -d --force-recreate --remove-orphans",
    ]);
    expect(chamadas[1]!.o).toMatchObject({ env: { LIFEOS_PORTA: "7801", LIFEOS_PASTA_DADOS: "/d" }, cwd: "/x/exemplo" });
  });

  it("um build que falha não chega ao up e lança com o resumo", async () => {
    const chamadas: string[][] = [];
    const docker = criarDocker({
      executar: async (args): Promise<SaidaDoDocker> => {
        chamadas.push(args);
        return args.includes("build") ? { codigo: 1, saida: "", erro: "failed to solve: Dockerfile not found" } : { codigo: 0, saida: "", erro: "" };
      },
    });
    await expect(docker.reconstruir("lifeos-exemplo", "/x/c.yaml", {})).rejects.toThrow(/Dockerfile not found/);
    expect(chamadas).toHaveLength(1);
  });
});
