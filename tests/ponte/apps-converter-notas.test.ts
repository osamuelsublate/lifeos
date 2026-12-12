import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import Fastify from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import { converterAppDeNotas, nomeDeColuna, tipoDosValores } from "../../ponte/src/apps/converter-notas.ts";
import { migrarBancoDoApp } from "../../ponte/src/apps/dados-app.ts";

/**
 * Onda 6.2: o conversor dos apps de notas (`apps/converter-notas.ts`). Um app de notas (o manifesto `.lifeos/apps/<slug>/
 * app.yaml` com `pasta:`) vira um app plugin a partir de `modelos/app-react/`: as entidades saem das propriedades das
 * notas, cada nota vira uma linha (a migração `002-notas.sql`), as notas originais ficam como estão e o manifesto vai
 * para o backup. Tudo em pastas temporárias (nunca ~/lifeos nem ~/lifeos-apps); nada de Docker: o banco é migrado aqui
 * com `migrarBancoDoApp` (o mesmo que o LifeOS roda antes de subir) e a API gerada roda num Fastify em memória.
 */

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODELOS = join(RAIZ, "modelos");
let tmp: string;

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-teste-conversor-"));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function escrever(raiz: string, rel: string, texto: string) {
  mkdirSync(dirname(join(raiz, rel)), { recursive: true });
  writeFileSync(join(raiz, rel), texto);
}

/** Um cofre com o app de notas Leituras: duas entidades (livro e citação), uma nota sem tipo, um CLAUDE.md e um oculto. */
function cofreDeLeituras(nome: string) {
  const cofre = join(tmp, nome);
  escrever(cofre, ".lifeos/apps/leituras/app.yaml", "nome: Leituras\nslug: leituras\nicone: book\ncategoria: Estudos\ndescricao: Os livros que li.\npasta: leituras/\nskill: /leituras\ntela:\n  - bloco: tabela-notas\n");
  escrever(cofre, "leituras/CLAUDE.md", "# Leituras\n");
  escrever(cofre, "leituras/.oculto/x.md", "---\ntipo: livro\n---\nnão entra\n");
  escrever(cofre, "leituras/duna.md", "---\ntipo: livro\ntitulo: Duna\nautor: Frank Herbert\npaginas: 680\nlido: true\nterminado: 2026-10-01\ntags: [ficcao, classico]\n---\n# Duna\n\nO deserto e a especiaria. Isso é 'bom'.\n");
  escrever(cofre, "leituras/2026/neuromancer.md", "---\ntipo: livro\ntitulo: Neuromancer\nautor: William Gibson\npaginas: 271\nlido: false\n---\nCiberespaço.\n");
  escrever(cofre, "leituras/citacoes/medo.md", "---\ntipo: citacao\nlivro: Duna\n---\n# O medo mata a mente\n");
  escrever(cofre, "leituras/solta.md", "Uma nota sem propriedades.\n");
  return cofre;
}

describe("conversor de apps de notas: as peças", () => {
  it("nome de coluna e tipo inferido dos valores", () => {
    expect(nomeDeColuna("Data de início")).toBe("data_de_inicio");
    expect(nomeDeColuna("2º lugar")).toBe("c_2_lugar");
    expect(nomeDeColuna("!!!")).toBe("campo");
    expect(tipoDosValores([1, 2.5, null])).toBe("numero");
    expect(tipoDosValores([true, false])).toBe("sim-nao");
    expect(tipoDosValores(["2026-01-02", undefined])).toBe("data");
    expect(tipoDosValores([["a"], "b"])).toBe("lista");
    expect(tipoDosValores([1, "dois"])).toBe("texto");
    expect(tipoDosValores([])).toBe("texto");
  });
});

describe("conversor de apps de notas: um app de notas vira app plugin", () => {
  it("as entidades saem das propriedades, a contagem de linhas bate com a de notas, e as notas ficam como estão", async () => {
    const cofre = cofreDeLeituras("cofre-a");
    const antes = Object.fromEntries(["leituras/duna.md", "leituras/2026/neuromancer.md", "leituras/citacoes/medo.md", "leituras/solta.md"].map((c) => [c, readFileSync(join(cofre, c), "utf8")]));
    const apps = join(tmp, "apps-a");
    const backup = join(tmp, "backup-a");
    const r = await converterAppDeNotas({ cofre, slug: "leituras", pastaDosApps: apps, pastaDosModelos: MODELOS, backup, hoje: "2026-12-12" });

    expect(r).toMatchObject({ slug: "leituras", nome: "Leituras", origem: "leituras", notas: 4, pasta: join(apps, "leituras") });
    expect(r.entidades.map((e) => [e.tabela, e.linhas])).toEqual([
      ["livro", 2],
      ["citacao", 1],
      ["registros", 1],
    ]);
    expect(r.entidades[0]!.campos).toEqual([
      { coluna: "autor", propriedade: "autor", tipo: "texto" },
      { coluna: "paginas", propriedade: "paginas", tipo: "numero" },
      { coluna: "lido", propriedade: "lido", tipo: "sim-nao" },
      { coluna: "terminado", propriedade: "terminado", tipo: "data" },
      { coluna: "tags", propriedade: "tags", tipo: "lista" },
    ]);

    // um app plugin válido, feito do modelo, com git próprio e sem o que é construído
    const pasta = r.pasta;
    const contrato = JSON.parse(readFileSync(join(pasta, "lifeos-app.json"), "utf8"));
    expect(validarContrato(contrato, "leituras")).toMatchObject({ ok: true });
    expect(contrato).toMatchObject({ slug: "leituras", nome: "Leituras", icone: "book", dados: { banco: "sqlite" }, widget: "/widget" });
    expect(contrato.memoria).toEqual([
      { tabela: "livro", titulo: "titulo", texto: ["corpo"] },
      { tabela: "citacao", titulo: "titulo", texto: ["corpo"] },
      { tabela: "registros", titulo: "titulo", texto: ["corpo"] },
    ]);
    for (const f of ["infra/compose.yaml", "infra/Dockerfile", "servidor/index.mjs", "servidor/entidades.json", "tela/src/App.tsx", "tela/src/Widget.tsx", "tela/src/main.tsx", ".git"]) expect(existsSync(join(pasta, f)), f).toBe(true);
    expect(existsSync(join(pasta, "tela/vendor"))).toBe(false);
    expect(readdirSync(join(pasta, "servidor/migracoes")).sort()).toEqual(["001-entidades.sql", "002-notas.sql"]);
    expect(readFileSync(join(pasta, "tela/index.html"), "utf8")).toContain("<title>Leituras</title>");

    // as linhas: o banco migrado como o LifeOS faz antes de subir
    const banco = join(tmp, "a.db");
    expect(migrarBancoDoApp(pasta, banco)).toEqual(["001-entidades.sql", "002-notas.sql"]);
    const db = new DatabaseSync(banco);
    const contar = (t: string) => Number((db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n);
    expect(contar("livro") + contar("citacao") + contar("registros")).toBe(r.notas);
    expect(db.prepare("SELECT nota, titulo, autor, paginas, lido, terminado, tags, corpo FROM livro WHERE nota = 'leituras/duna.md'").get()).toEqual({
      nota: "leituras/duna.md",
      titulo: "Duna",
      autor: "Frank Herbert",
      paginas: 680,
      lido: 1,
      terminado: "2026-10-01",
      tags: '["ficcao","classico"]',
      corpo: "# Duna\n\nO deserto e a especiaria. Isso é 'bom'.",
    });
    expect(db.prepare("SELECT titulo FROM citacao").get()).toEqual({ titulo: "O medo mata a mente" });
    expect(db.prepare("SELECT titulo, nota FROM registros").get()).toEqual({ titulo: "solta", nota: "leituras/solta.md" });
    db.close();
    // migrar de novo não duplica (cada migração roda uma vez)
    expect(migrarBancoDoApp(pasta, banco)).toEqual([]);

    // as notas ficam como estavam; o manifesto foi para o backup (nunca apagado)
    for (const [c, texto] of Object.entries(antes)) expect(readFileSync(join(cofre, c), "utf8")).toBe(texto);
    expect(existsSync(join(cofre, ".lifeos/apps/leituras"))).toBe(false);
    expect(readFileSync(join(backup, "manifesto", "app.yaml"), "utf8")).toContain("pasta: leituras/");
  });

  it("o app convertido abre com os dados, e um registro novo fica salvo no banco (a API gerada)", async () => {
    const cofre = cofreDeLeituras("cofre-b");
    const r = await converterAppDeNotas({ cofre, slug: "leituras", pastaDosApps: join(tmp, "apps-b"), pastaDosModelos: MODELOS, backup: null, git: false });
    expect(existsSync(join(cofre, ".lifeos/apps/leituras/app.yaml")), "sem backup, o manifesto fica").toBe(true);
    const banco = join(tmp, "b.db");
    migrarBancoDoApp(r.pasta, banco);
    const abrir = async () => {
      const db = new DatabaseSync(banco);
      const { rotas } = (await import(`${join(r.pasta, "servidor/rotas.mjs")}?v=${Math.random()}`)) as { rotas: (api: unknown, o: { db: DatabaseSync }) => Promise<void> };
      const api = Fastify();
      await api.register(async (a) => rotas(a, { db }));
      return { api, db };
    };
    let { api, db } = await abrir();
    const esquema = (await api.inject({ url: "/esquema" })).json();
    expect(esquema).toMatchObject({ app: "Leituras", origem: "leituras/", entidades: [{ tabela: "livro" }, { tabela: "citacao" }, { tabela: "registros" }] });
    const livros = (await api.inject({ url: "/registros/livro" })).json().registros;
    expect(livros).toHaveLength(2);
    expect(livros.find((l: { titulo: string }) => l.titulo === "Duna")).toMatchObject({ lido: true, tags: ["ficcao", "classico"], paginas: 680 });
    expect((await api.inject({ url: "/registros/nada" })).statusCode).toBe(404);
    expect((await api.inject({ method: "POST", url: "/registros/livro", payload: { autor: "x" } })).json()).toMatchObject({ erro: "Escreva o título" });
    expect((await api.inject({ method: "POST", url: "/registros/livro", payload: { titulo: "X", paginas: "muitas" } })).statusCode).toBe(400);
    const novo = await api.inject({ method: "POST", url: "/registros/livro", payload: { titulo: "Fundação", autor: "Isaac Asimov", paginas: "255", lido: false, tags: "ficcao, serie", terminado: "" } });
    expect(novo.statusCode).toBe(201);
    expect(novo.json().registro).toMatchObject({ titulo: "Fundação", paginas: 255, lido: false, tags: ["ficcao", "serie"], terminado: null, nota: null });
    await api.close();
    db.close();
    // reiniciar o app: o registro novo continua lá
    ({ api, db } = await abrir());
    expect((await api.inject({ url: "/registros/livro" })).json().registros.map((l: { titulo: string }) => l.titulo)).toEqual(["Fundação", "Duna", "Neuromancer"]);
    expect((await api.inject({ url: "/resumo" })).json().entidades).toEqual([
      { tabela: "livro", nome: "livro", total: 3 },
      { tabela: "citacao", nome: "citacao", total: 1 },
      { tabela: "registros", nome: "Registros", total: 1 },
    ]);
    await api.close();
    db.close();
  });

  it("o app de notas do cofre de teste (Finanças): uma linha por nota", async () => {
    const cofre = join(tmp, "cofre-teste");
    cpSync(join(RAIZ, "tests/cofre-teste"), cofre, { recursive: true });
    const notas = readdirSync(join(cofre, "financas"), { recursive: true }).filter((f) => String(f).endsWith(".md") && !String(f).endsWith("CLAUDE.md")).length;
    const r = await converterAppDeNotas({ cofre, slug: "financas", pastaDosApps: join(tmp, "apps-c"), pastaDosModelos: MODELOS, backup: join(tmp, "backup-c"), git: false });
    expect(r.notas).toBe(notas);
    const banco = join(tmp, "c.db");
    migrarBancoDoApp(r.pasta, banco);
    const db = new DatabaseSync(banco);
    const total = r.entidades.reduce((s, e) => s + Number((db.prepare(`SELECT count(*) AS n FROM ${e.tabela}`).get() as { n: number }).n), 0);
    db.close();
    expect(total).toBe(notas);
    expect(r.entidades[0]!.campos.map((c) => [c.coluna, c.tipo])).toEqual(expect.arrayContaining([["orcamento", "numero"], ["gasto", "numero"], ["categorias", "lista"]]));
  });

  it("recusa o que não é app de notas, o destino ocupado, e não deixa nada pela metade", async () => {
    const cofre = cofreDeLeituras("cofre-d");
    const o = { cofre, pastaDosApps: join(tmp, "apps-d"), pastaDosModelos: MODELOS, backup: join(tmp, "backup-d"), git: false };
    await expect(converterAppDeNotas({ ...o, slug: "nada" })).rejects.toThrow(/Não há app de notas nada/);
    await expect(converterAppDeNotas({ ...o, slug: "Errado" })).rejects.toThrow(/slug/);
    escrever(cofre, ".lifeos/apps/sem-pasta/app.yaml", "nome: Sem pasta\nslug: sem-pasta\n");
    await expect(converterAppDeNotas({ ...o, slug: "sem-pasta" })).rejects.toThrow(/não tem uma pasta de notas/);
    mkdirSync(join(o.pastaDosApps, "leituras"), { recursive: true });
    await expect(converterAppDeNotas({ ...o, slug: "leituras" })).rejects.toThrow(/Já existe/);
    expect(existsSync(join(cofre, ".lifeos/apps/leituras/app.yaml"))).toBe(true);
    // um modelo que não existe: nada é criado e o manifesto fica
    await expect(converterAppDeNotas({ ...o, pastaDosApps: join(tmp, "apps-d2"), pastaDosModelos: join(tmp, "sem-modelos"), slug: "leituras" })).rejects.toThrow(/modelo/);
    expect(existsSync(join(tmp, "apps-d2", "leituras"))).toBe(false);
    expect(existsSync(join(cofre, ".lifeos/apps/leituras/app.yaml"))).toBe(true);
  });
});
