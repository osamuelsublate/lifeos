import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aplicarConsulta, resolverData } from "../../ponte/src/apps/consulta.ts";
import { hoje } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, escrever, montar, semearLeituras, type Ponte } from "./apps-ajuda.ts";

/** Cada bloco da biblioteca resolve a consulta dele sobre as notas da pasta do app (GET /api/apps/:slug). */

const TELA = [
  { bloco: "botao-skill", id: "sugerir", rotulo: "Sugerir o próximo livro", skill: "/leituras" },
  { bloco: "cartoes-numero", id: "numeros", cartoes: [
    { rotulo: "Lendo", consulta: { contar: true, onde: { status: "lendo" } } },
    { rotulo: "Páginas lidas", consulta: { somar: "paginas", onde: { status: "lido" } }, de: 1000, nota: "{pct|pct} da meta" },
  ] },
  { bloco: "tabela-notas", id: "livros", colunas: ["autor", "status", { campo: "nota", rotulo: "Nota" }], consulta: { onde: { tipo: "livro" }, ordenar: "-paginas", limite: 2 } },
  { bloco: "grafico-barras", id: "status", consulta: { onde: { tipo: "livro" }, agrupar: "status", contar: true }, rotulo: "grupo", valor: "valor" },
  { bloco: "grafico-linha", id: "paginas", consulta: { fonte: "sessoes.csv" }, x: "data", y: "paginas", por: "semana", agregar: "soma" },
  { bloco: "lista-pendencias", id: "fila", titulo: "{titulo}", consulta: { onde: { tipo: "leituras-fila" }, desdobrar: "proximos" }, item: "titulo", detalhe: "depois de {antes}", marcar: "lido", ao_completar: { campo: "estado", valor: "lida", senao: "aberta" }, etiqueta: { se: "antes", texto: "em sequência" } },
  { bloco: "skyline-3d", id: "ano", consulta: { fonte: "sessoes.csv" }, data: "data", valor: "paginas", semanas: 8, titulo: "{sessoes} dias de leitura" },
  { bloco: "aneis-3d", id: "aneis", aneis: [{ rotulo: "Lidos", consulta: { contar: true, onde: { status: "lido" } }, de: 3, texto: "{valor} de 3" }] },
  { bloco: "texto", id: "nota", texto: "O último lido foi de **{autor}**.", consulta: { onde: { status: "lido" }, ordenar: "-terminei", limite: 1 } },
];

let p: Ponte;
beforeEach(async () => {
  p = await montar();
  semearLeituras(p.cofre, TELA);
});
afterEach(() => p.fechar());

describe("a tela de um app: cada bloco resolve a consulta", () => {
  it("GET /api/apps/:slug devolve o manifesto e os dados de cada bloco", async () => {
    const r = await p.pedir("GET", "/api/apps/leituras");
    expect(r.status).toBe(200);
    expect(r.corpo.manifesto).toMatchObject({ nome: "Leituras", pasta: "leituras/", skill: "/leituras" });
    const b = Object.fromEntries(r.corpo.blocos.map((x: any) => [x.config.id, x]));
    for (const x of r.corpo.blocos) expect(x.erro, `${x.bloco}: ${x.erro}`).toBeUndefined();

    expect(b.sugerir).toMatchObject({ bloco: "botao-skill", onde: "titulo" });

    expect(b.numeros.onde).toBe("topo");
    expect(b.numeros.dados.cartoes[0]).toMatchObject({ rotulo: "Lendo", valor: 1 });
    expect(b.numeros.dados.cartoes[1]).toMatchObject({ rotulo: "Páginas lidas", valor: 600, total: 1000, pct: 0.6, nota: "60% da meta" });

    // a tabela: só os livros (o CSV e a fila não são `tipo: livro`), ordenada e limitada
    expect(b.livros.dados.colunas.map((c: any) => c.rotulo)).toEqual(["autor", "status", "Nota"]);
    expect(b.livros.dados.linhas.map((l: any) => l._nome)).toEqual(["duna", "neuromancer"]);
    expect(b.livros.dados.linhas[0]).toMatchObject({ autor: "Frank Herbert", _caminho: "leituras/duna.md" });

    expect(b.status.dados.barras).toEqual(
      expect.arrayContaining([expect.objectContaining({ rotulo: "lido", valor: 1 }), expect.objectContaining({ rotulo: "lendo", valor: 1 }), expect.objectContaining({ rotulo: "fila", valor: 1 })]),
    );

    // a linha: páginas por semana (a segunda de cada semana), somadas
    expect(b.paginas.dados.xs).toEqual(["16 nov", "23 nov"]);
    expect(b.paginas.dados.series[0].valores).toEqual([75, 70]);

    // a lista de pendências: um item por elemento da lista, com o detalhe só quando há o campo
    const fila = b.fila.dados;
    expect(fila.titulo).toBe("A fila");
    expect(fila.itens.map((i: any) => [i._titulo, i._detalhe, i._marcado, i._etiqueta, i._indice])).toEqual([
      ["Neuromancer", "", false, null, 0],
      ["Solaris", "depois de Duna", false, "em sequência", 1],
    ]);
    expect(b.fila.editavel).toBe("lido");

    expect(b.ano.dados.semanas).toHaveLength(8);
    expect(b.ano.dados.semanas.every((s: number[]) => s.length === 7)).toBe(true);
    expect(b.ano.dados.sessoes).toBeGreaterThan(0);
    expect(b.ano.dados.titulo).toMatch(/^\d+ dias de leitura$/);

    expect(b.aneis.dados.aneis[0]).toMatchObject({ nome: "Lidos", txt: "1 de 3" });
    expect(b.aneis.dados.aneis[0].valor).toBeCloseTo(1 / 3, 3);

    expect(b.nota.dados.texto).toBe("O último lido foi de **Frank Herbert**.");
  });

  it("um bloco que falha mostra o erro e não derruba a tela", async () => {
    escrever(p.cofre, "leituras/quebrada.md", "---\ntipo: livro\nstatus: [\n---\n# quebrada\n");
    const r = await p.pedir("GET", "/api/apps/leituras");
    expect(r.status).toBe(200);
    expect(r.corpo.blocos).toHaveLength(TELA.length);
  });

  it("a fatia apps do estado e GET /api/apps trazem o manifesto e a contagem de notas", async () => {
    const e = await p.pedir("GET", "/api/estado");
    expect(e.corpo.apps.apps.map((a: any) => a.slug)).toEqual(["leituras"]);
    const l = await p.pedir("GET", "/api/apps");
    expect(l.corpo.apps[0]).toMatchObject({ slug: "leituras", nome: "Leituras", notas: 5, tela: expect.any(Array) });
    expect(l.corpo.invalidos).toEqual([]);
  });

  it("marcar um item grava na nota e, com tudo marcado, a nota ganha o campo de ao_completar", async () => {
    const tela = (await p.pedir("GET", "/api/apps/leituras")).corpo.blocos;
    const fila = tela.find((x: any) => x.config.id === "fila");
    const marcar = (indice: number, valor: boolean) => p.pedir("PATCH", "/api/apps/leituras/registros", { bloco: fila.i, caminho: "leituras/fila.md", indice, valor });
    expect((await marcar(0, true)).corpo).toMatchObject({ ok: true, completo: false });
    const r = await marcar(1, true);
    expect(r.corpo).toMatchObject({ ok: true, completo: true });
    const texto = readFileSync(join(p.cofre, "leituras/fila.md"), "utf8");
    expect(texto).toMatch(/estado: lida/);
    expect(texto).toMatch(/lido: true[\s\S]*lido: true/);
    await marcar(1, false);
    expect(readFileSync(join(p.cofre, "leituras/fila.md"), "utf8")).toMatch(/estado: aberta/);
    expect(p.mudancas("apps").some((m) => m.id === "leituras")).toBe(true);
  });

  it("um campo que o bloco não declara, ou um bloco que só mostra, não grava", async () => {
    const tela = (await p.pedir("GET", "/api/apps/leituras")).corpo.blocos;
    const livros = tela.find((x: any) => x.config.id === "livros");
    const r = await p.pedir("PATCH", "/api/apps/leituras/registros", { bloco: livros.i, caminho: "leituras/duna.md", valor: "outro" });
    expect(r.status).toBe(403);
    const fila = tela.find((x: any) => x.config.id === "fila");
    expect((await p.pedir("PATCH", "/api/apps/leituras/registros", { bloco: fila.i, caminho: "leituras/fila.md", indice: 0, valor: "sim" })).status).toBe(400);
    expect((await p.pedir("PATCH", "/api/apps/leituras/registros", { bloco: fila.i, caminho: "leituras/fila.md", indice: 9, valor: true })).status).toBe(404);
  });
});

describe("a consulta sozinha", () => {
  const H = "2026-11-26"; // quinta
  it("datas relativas: @hoje, @semana, @mes", () => {
    expect(resolverData("@hoje", H)).toBe(H);
    expect(resolverData("@hoje-7d", H)).toBe("2026-11-19");
    expect(resolverData("@semana", H)).toBe("2026-11-23");
    expect(resolverData("@semana+6d", H)).toBe("2026-11-29");
    expect(resolverData("@mes", H)).toBe("2026-11");
    expect(resolverData("@mes-11", H)).toBe("2025-12");
    expect(resolverData("@outra", H)).toBe("@outra");
  });

  it("filtro, agrupar com por, somar, maximo, ordenar e limite", () => {
    const linhas = [
      { data: "2026-11-23", ex: "Supino", kg: 45, status: "feito" },
      { data: "2026-11-25", ex: "Supino", kg: 47.5, status: "feito" },
      { data: "2026-11-16", ex: "Supino", kg: 45, status: "feito" },
      { data: "2026-11-24", ex: "Terra", kg: 80, status: "" },
    ];
    expect(aplicarConsulta(linhas, { onde: { status: { vazio: true } }, contar: true }, H)).toMatchObject({ tipo: "valor", valor: 1 });
    expect(aplicarConsulta(linhas, { onde: { data: { maior_igual: "@semana" } }, maximo: "kg" }, H)).toMatchObject({ valor: 80 });
    expect(aplicarConsulta(linhas, { onde: { ex: "Supino" }, agrupar: "data", por: "semana", maximo: "kg" }, H)).toEqual({
      tipo: "grupos",
      grupos: [
        { grupo: "2026-11-16", valor: 45, n: 1 },
        { grupo: "2026-11-23", valor: 47.5, n: 2 },
      ],
    });
    expect(aplicarConsulta(linhas, { agrupar: "ex", somar: "kg", ordenar: "-valor", limite: 1 }, H)).toMatchObject({ grupos: [{ grupo: "Supino", valor: 137.5 }] });
    expect(aplicarConsulta(linhas, { onde: { data: "2026-11" }, ordenar: "-data", limite: 2 }, H)).toMatchObject({ linhas: [{ data: "2026-11-25" }, { data: "2026-11-24" }] });
    expect(aplicarConsulta(linhas, { onde: { ex: { em: ["Terra"] }, kg: { maior: 50 } } }, H)).toMatchObject({ linhas: [{ ex: "Terra" }] });
  });

  it("o hoje do fuso", () => {
    expect(hoje(FUSO)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
