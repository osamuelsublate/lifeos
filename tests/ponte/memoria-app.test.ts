import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import { migrarBancoDoApp, pastasDoApp } from "../../ponte/src/apps/dados-app.ts";
import { MemoriaDosApps, lerRegistrosDoApp } from "../../ponte/src/apps/memoria-app.ts";
import { abrirBanco, type Banco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { criarCofre } from "./indice-ajuda.ts";

/** Onda 5.2: os registros dos apps plugin na busca da Memória (docs/reestruturacao/spec.md §6.2). */

const temporarias: string[] = [];
const tmp = (nome: string) => {
  const p = mkdtempSync(join(tmpdir(), `lifeos-memapp-${nome}-`));
  temporarias.push(p);
  return p;
};
afterAll(() => {
  for (const p of temporarias) rmSync(p, { recursive: true, force: true });
});

const contratoBase = (o: Record<string, unknown> = {}) => ({
  contrato: 1,
  slug: "diario-de-bordo",
  nome: "Diário de bordo",
  dados: { banco: "sqlite" },
  memoria: [{ tabela: "notas", titulo: "assunto", texto: ["corpo"] }],
  ...o,
});

/** Uma pasta de apps com um app e o banco dele, com a tabela `notas` (uma coluna fora do `memoria`: `segredo`). */
function criarApp(pastaDosApps: string, pastaDeDados: string, contrato = contratoBase()) {
  const slug = contrato.slug as string;
  mkdirSync(join(pastaDosApps, slug), { recursive: true });
  writeFileSync(join(pastaDosApps, slug, "lifeos-app.json"), JSON.stringify(contrato));
  const p = pastasDoApp(pastaDeDados, slug);
  mkdirSync(p.dados, { recursive: true });
  const db = new DatabaseSync(p.banco);
  db.exec("CREATE TABLE IF NOT EXISTS notas (id INTEGER PRIMARY KEY, assunto TEXT, corpo TEXT, segredo TEXT)");
  return { banco: p.banco, db };
}

describe("o campo memoria do contrato", () => {
  it("aceita id, link com {id} e nomes de coluna com _", () => {
    const r = validarContrato(contratoBase({ memoria: [{ tabela: "minhas_notas", id: "codigo", titulo: "assunto", texto: ["corpo_longo"], link: "notas/{id}" }] }));
    expect(r.ok).toBe(true);
  });

  it("recusa uma coluna que não é um nome simples (nada de SQL no contrato)", () => {
    const r = validarContrato(contratoBase({ memoria: [{ tabela: "notas", titulo: "assunto; DROP TABLE notas", texto: [] }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivos.join(" ")).toMatch(/memoria\.0\.titulo/);
  });

  it("o app de exemplo declara os itens", async () => {
    const { readFileSync } = await import("node:fs");
    const r = validarContrato(readFileSync(join(import.meta.dirname, "../../modelos/app-exemplo/lifeos-app.json"), "utf8"), "exemplo");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.contrato.memoria).toEqual([{ tabela: "itens", titulo: "texto", texto: [] }]);
  });
});

describe("MemoriaDosApps", () => {
  let pastaDosApps: string;
  let pastaDeDados: string;
  let db: Banco;
  let memoria: MemoriaDosApps;

  beforeEach(() => {
    pastaDosApps = tmp("apps");
    pastaDeDados = tmp("dados");
    db = abrirBanco(":memory:");
    memoria = new MemoriaDosApps(db, () => ({ pastaDosApps, pastaDeDados }));
  });
  afterEach(async () => {
    await memoria.fechar();
    db.close();
  });

  it("indexa só as colunas declaradas, com o app, o id e o link para a tela do app", async () => {
    const app = criarApp(pastaDosApps, pastaDeDados);
    app.db.prepare("INSERT INTO notas (id, assunto, corpo, segredo) VALUES (?, ?, ?, ?)").run(7, "Consulta no dentista", "Levar os exames de sangue", "senha-do-cofre-forte");
    app.db.close();
    expect(await memoria.reindexar()).toEqual({ apps: 1, registros: 1 });

    const r = memoria.buscar("dentista");
    expect(r.total).toBe(1);
    expect(r.resultados[0]).toMatchObject({ tipo: "app", app: "diario-de-bordo", appNome: "Diário de bordo", tabela: "notas", id: "7", titulo: "Consulta no dentista", rota: "apps/diario-de-bordo?id=7", link: null });
    expect(r.resultados[0]!.trecho).toContain("<mark>dentista</mark>");
    // a coluna de texto declarada entra; a que não foi declarada, não
    expect(memoria.buscar("exames").total).toBe(1);
    expect(memoria.buscar("senha").total).toBe(0);
    expect(memoria.buscar("cofre forte").total).toBe(0);
    // sem acento, por prefixo
    expect(memoria.buscar("DENT").total).toBe(1);
  });

  it("lê o banco em modo leitura (funciona com o arquivo só de leitura e não escreve nada)", () => {
    const app = criarApp(pastaDosApps, pastaDeDados, contratoBase({ memoria: [{ tabela: "notas", titulo: "assunto", texto: [], link: "notas/{id}" }] }));
    app.db.prepare("INSERT INTO notas (assunto) VALUES ('Trocar o óleo')").run();
    app.db.close();
    chmodSync(app.banco, 0o444);
    try {
      const c = validarContrato(contratoBase({ memoria: [{ tabela: "notas", titulo: "assunto", texto: [], link: "notas/{id}" }] }));
      if (!c.ok) throw new Error("contrato");
      expect(lerRegistrosDoApp(c.contrato, app.banco)).toEqual([
        { tabela: "notas", registro: "1", titulo: "Trocar o óleo", texto: "", rota: "apps/diario-de-bordo?id=1", link: "notas/1" },
      ]);
    } finally {
      chmodSync(app.banco, 0o644);
    }
  });

  it("uma tabela ou coluna declarada que não existe é pulada; sem coluna id, usa o rowid", async () => {
    const app = criarApp(pastaDosApps, pastaDeDados, contratoBase({
      memoria: [
        { tabela: "nao_existe", titulo: "x" },
        { tabela: "notas", titulo: "nao_existe" },
        { tabela: "tags", titulo: "nome", texto: ["nao_existe"] },
      ],
    }));
    app.db.exec("CREATE TABLE tags (nome TEXT); INSERT INTO tags VALUES ('pescaria'), ('montanha');");
    app.db.close();
    await memoria.reindexar();
    expect(memoria.contar()).toBe(2);
    expect(memoria.buscar("pescaria").resultados.map((r) => r.rota)).toEqual(["apps/diario-de-bordo?id=1"]);
  });

  it("registro apagado sai do índice; registro mudado é regravado", async () => {
    const app = criarApp(pastaDosApps, pastaDeDados);
    app.db.exec("INSERT INTO notas (id, assunto, corpo) VALUES (1, 'Dentista', 'quinta'), (2, 'Mecânico', 'sábado')");
    await memoria.reindexar();
    expect(memoria.contar()).toBe(2);

    app.db.exec("DELETE FROM notas WHERE id = 1; UPDATE notas SET corpo = 'domingo' WHERE id = 2");
    expect(await memoria.reindexarApp("diario-de-bordo")).toBe(1);
    expect(memoria.buscar("dentista").total).toBe(0);
    expect(memoria.buscar("sabado").total).toBe(0);
    expect(memoria.buscar("domingo").resultados.map((r) => r.id)).toEqual(["2"]);
    // o FTS acompanha a tabela (nada sobra para trás)
    expect(Number((db.prepare("SELECT count(*) AS n FROM indice_apps_fts").get() as { n: number }).n)).toBe(1);
    app.db.close();
  });

  it("app desinstalado sai inteiro (e o app que deixa de declarar memoria também)", async () => {
    const a = criarApp(pastaDosApps, pastaDeDados);
    a.db.exec("INSERT INTO notas (assunto) VALUES ('Dentista'), ('Feira')");
    a.db.close();
    const b = criarApp(pastaDosApps, pastaDeDados, contratoBase({ slug: "outro", nome: "Outro" }));
    b.db.exec("INSERT INTO notas (assunto) VALUES ('Dentista do Outro')");
    b.db.close();
    await memoria.reindexar();
    expect(memoria.buscar("dentista").resultados.map((r) => r.app).sort()).toEqual(["diario-de-bordo", "outro"]);

    rmSync(join(pastaDosApps, "diario-de-bordo"), { recursive: true });
    await memoria.reindexar();
    expect(memoria.contar("diario-de-bordo")).toBe(0);
    expect(memoria.buscar("dentista").resultados.map((r) => r.app)).toEqual(["outro"]);

    writeFileSync(join(pastaDosApps, "outro", "lifeos-app.json"), JSON.stringify(contratoBase({ slug: "outro", nome: "Outro", memoria: [] })));
    await memoria.reindexarApp("outro");
    expect(memoria.contar()).toBe(0);
    expect(Number((db.prepare("SELECT count(*) AS n FROM indice_apps_fts").get() as { n: number }).n)).toBe(0);
  });

  it("o aviso do app (gancho da 5.3) reindexa só ele, um instante depois", async () => {
    const app = criarApp(pastaDosApps, pastaDeDados);
    await memoria.reindexar();
    app.db.exec("INSERT INTO notas (assunto) VALUES ('Dentista')");
    app.db.close();
    memoria.avisar("diario-de-bordo");
    memoria.avisar("diario-de-bordo");
    expect(memoria.contar()).toBe(0);
    await new Promise((r) => setTimeout(r, 1800));
    await memoria.reindexarApp("nada"); // espera a fila
    expect(memoria.contar("diario-de-bordo")).toBe(1);
  });

  it("a busca relê só o app cujo banco mudou", async () => {
    const app = criarApp(pastaDosApps, pastaDeDados);
    app.db.exec("INSERT INTO notas (assunto) VALUES ('Dentista')");
    await memoria.reindexar();
    // mexer no índice por fora: sem o banco mudar, a busca não relê (fica como estava)
    db.exec("DELETE FROM indice_apps_fts; DELETE FROM indice_apps;");
    expect(memoria.buscar("dentista").total).toBe(0);
    app.db.exec("INSERT INTO notas (assunto) VALUES ('Feira de domingo com muito texto para o arquivo crescer um pouco')");
    app.db.close();
    expect(memoria.buscar("dentista").total).toBe(1);
    expect(memoria.buscar("feira").total).toBe(1);
  });

  it("um app sem banco SQLite ou que nunca subiu não entra", async () => {
    criarApp(pastaDosApps, pastaDeDados, contratoBase({ slug: "postgres", dados: { banco: "postgres" } })).db.close();
    mkdirSync(join(pastaDosApps, "novo"), { recursive: true });
    writeFileSync(join(pastaDosApps, "novo", "lifeos-app.json"), JSON.stringify(contratoBase({ slug: "novo" })));
    expect(await memoria.reindexar()).toEqual({ apps: 0, registros: 0 });
  });
});

describe("GET /api/busca: notas e registros de apps juntos", () => {
  let app: FastifyInstance;
  let ctx: Contexto;
  const TOKEN = "m".repeat(64);
  const PORTA = 9417;

  afterEach(async () => {
    await app?.close();
  });

  it("buscar uma palavra que está numa nota e num item do Exemplo traz os dois, com os links certos", async () => {
    const cofre = criarCofre(); // tem "entrada/Ligar para o dentista.md"
    temporarias.push(cofre);
    const pastaDosApps = tmp("apps");
    const dados = tmp("dados");
    const config = tmp("config");
    // o app de exemplo de verdade (o contrato e as migrações do modelo), com o banco migrado como ao subir
    cpSync(join(import.meta.dirname, "../../modelos/app-exemplo"), join(pastaDosApps, "exemplo"), { recursive: true });
    const p = pastasDoApp(dados, "exemplo");
    mkdirSync(p.dados, { recursive: true });
    migrarBancoDoApp(join(pastaDosApps, "exemplo"), p.banco);
    const bd = new DatabaseSync(p.banco);
    bd.prepare("INSERT INTO itens (texto, criado_em) VALUES (?, ?)").run("consulta no dentista", "2026-12-12T10:00:00Z");
    bd.close();

    const base = lerConfig({
      LIFEOS_PORTA: String(PORTA), LIFEOS_COFRE: cofre, LIFEOS_DADOS: dados, LIFEOS_CONFIG: config, LIFEOS_APPS_PASTA: pastaDosApps, LIFEOS_MOTOR: "simulado",
    });
    ({ app, ctx } = await criarServidor({ config: base, db: abrirBanco(":memory:"), token: TOKEN, registrar: false }));
    await app.ready();
    await (ctx.servicos.get("memoriaApps") as MemoriaDosApps).reindexar();

    const pedir = async (url: string) => {
      const r = await app.inject({ method: "GET", url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN } });
      expect(r.statusCode).toBe(200);
      return r.json() as any;
    };
    const r = await pedir("/api/busca?q=dentista");
    expect(r.resultados.map((x: any) => x.caminho)).toContain("entrada/Ligar para o dentista.md");
    expect(r.apps.total).toBe(1);
    expect(r.apps.resultados[0]).toMatchObject({ tipo: "app", app: "exemplo", appNome: "Exemplo", titulo: "consulta no dentista", id: "1", rota: "apps/exemplo?id=1" });

    // com filtro de nota (tag, pasta…), só notas
    expect((await pedir("/api/busca?q=dentista&pasta=entrada")).apps.total).toBe(0);
    expect((await pedir("/api/busca?q=tag:saude%20dentista")).apps.total).toBe(0);

    // um item novo já aparece na busca seguinte (o banco mudou: relido antes de buscar, sem esperar os 5 minutos)
    const bd2 = new DatabaseSync(p.banco);
    bd2.prepare("INSERT INTO itens (texto, criado_em) VALUES (?, ?)").run("dentista de novo", "2026-12-12T11:00:00Z");
    bd2.close();
    const r2 = await pedir("/api/busca?q=dentista");
    expect(r2.apps.total).toBe(2);
    expect(r2.apps.resultados.map((x: any) => x.rota).sort()).toEqual(["apps/exemplo?id=1", "apps/exemplo?id=2"]);

    // instalar, ligar ou desligar o app (o SSE muda de apps) avisa a memória dos apps
    const m = ctx.servicos.get("memoriaApps") as MemoriaDosApps;
    const avisados: string[] = [];
    const original = m.avisar.bind(m);
    m.avisar = (slug: string) => {
      avisados.push(slug);
      original(slug);
    };
    ctx.eventos.mudou({ recurso: "apps", id: "exemplo", op: "mudou" });
    ctx.eventos.mudou({ recurso: "notas", id: "x.md", op: "mudou" });
    expect(avisados).toEqual(["exemplo"]);
  });
});
