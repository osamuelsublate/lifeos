import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { enc, escrever, montar, type Montagem } from "./cofre-ajuda.ts";

describe("gravar e ler notas", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  it("cria, lê e grava, emitindo muda no SSE", async () => {
    const criada = await m.pedir("POST", "/api/nota", { pasta: "ideias", nome: "Encanador da casa" });
    expect(criada.status).toBe(201);
    expect(criada.corpo.caminho).toBe("ideias/encanador-da-casa.md");
    expect(criada.corpo.fm).toMatchObject({ tipo: "nota", titulo: "Encanador da casa", tags: ["ideias"] });
    expect(criada.corpo.validacao.ok).toBe(true);

    const gravada = await m.pedir("PUT", `/api/nota?c=${enc("ideias/encanador-da-casa.md")}`, {
      fm: { tipo: "nota", titulo: "Encanador", tags: ["casa"] },
      corpo: "# Encanador\n\nLigar para o [[pessoas/joao|João]].\n",
    });
    expect(gravada.status).toBe(200);
    expect(gravada.corpo.corpo).toContain("Ligar para");
    expect(gravada.corpo.ligacoes).toEqual(["pessoas/joao"]);

    const lida = await m.pedir("GET", `/api/nota?c=${enc("ideias/encanador-da-casa.md")}`);
    expect(lida.corpo.fm.titulo).toBe("Encanador");
    expect(readFileSync(join(m.cofre, "ideias/encanador-da-casa.md"), "utf8")).toMatch(/^---\ntipo: nota/);

    const ops = m.mudancas("nota").map((x) => `${x.op} ${x.id}`);
    expect(ops).toEqual(["criou ideias/encanador-da-casa.md", "mudou ideias/encanador-da-casa.md"]);
  });

  it("grava de forma atômica (sem temporário sobrando)", async () => {
    await m.pedir("POST", "/api/nota", { caminho: "a/b.md", corpo: "x" });
    const { readdirSync } = await import("node:fs");
    expect(readdirSync(join(m.cofre, "a"))).toEqual(["b.md"]);
  });

  it("nota inválida grava, mas volta com validacao.ok=false e os motivos", async () => {
    const r = await m.pedir("POST", "/api/nota", { caminho: "tarefas/casa/x.md", fm: { tipo: "tarefa", titulo: "Sem id", data: "amanhã" }, corpo: "" });
    expect(r.status).toBe(201);
    expect(existsSync(join(m.cofre, "tarefas/casa/x.md"))).toBe(true);
    expect(r.corpo.validacao.ok).toBe(false);
    expect(r.corpo.validacao.motivos.join(" | ")).toMatch(/id/);
    expect(r.corpo.validacao.motivos.join(" | ")).toMatch(/data: data no formato AAAA-MM-DD/);
  });

  it("datas sem aspas no YAML voltam como texto e validam", async () => {
    escrever(m.cofre, "diario/2026-11-28.md", "---\ntipo: diario\ndata: 2026-11-28\n---\nhoje\n");
    const r = await m.pedir("GET", `/api/nota?c=${enc("diario/2026-11-28.md")}`);
    expect(r.corpo.fm.data).toBe("2026-11-28");
    expect(r.corpo.validacao.ok).toBe(true);
  });

  it("frontmatter quebrado não derruba a leitura", async () => {
    escrever(m.cofre, "ideias/quebrada.md", "---\ntitulo: [aberta\n---\ntexto\n");
    const r = await m.pedir("GET", `/api/nota?c=${enc("ideias/quebrada.md")}`);
    expect(r.status).toBe(200);
    expect(r.corpo.validacao.ok).toBe(false);
  });

  it("resolve as ligações pelo nome da nota", async () => {
    escrever(m.cofre, "pessoas/ana.md", "# Ana\n");
    escrever(m.cofre, "ideias/x.md", "Falar com [[ana]] e [[ninguem]].\n");
    const r = await m.pedir("GET", `/api/nota?c=${enc("ideias/x.md")}`);
    expect(r.corpo.ligacoes).toEqual(["pessoas/ana.md", "ninguem"]);
  });

  it("recusa criar por cima e gravar quando a nota mudou fora do app", async () => {
    await m.pedir("POST", "/api/nota", { caminho: "ideias/a.md", corpo: "1" });
    expect((await m.pedir("POST", "/api/nota", { caminho: "ideias/a.md", corpo: "2" })).status).toBe(409);
    const lida = await m.pedir("GET", `/api/nota?c=${enc("ideias/a.md")}`);
    const r = await m.pedir("PUT", `/api/nota?c=${enc("ideias/a.md")}`, { fm: {}, corpo: "3", mtime: lida.corpo.mtime - 5000 });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/mudou fora do app/);
  });

  it("corpo inválido volta 400 com a mensagem em português", async () => {
    const r = await m.pedir("PUT", `/api/nota?c=${enc("ideias/a.md")}`, { fm: "não é objeto" });
    expect(r.status).toBe(400);
    expect(r.corpo.erro.codigo).toBe("invalido");
  });

  it("nota de app é somente leitura pela API do usuário", async () => {
    escrever(m.cofre, ".lifeos/apps/leituras/app.yaml", "nome: Leituras\nslug: leituras\npasta: leituras/\n");
    escrever(m.cofre, "leituras/duna.md", "---\ntitulo: Duna\nstatus: lendo\n---\n");
    escrever(m.cofre, "leituras/CLAUDE.md", "# regras\n");
    const lida = await m.pedir("GET", `/api/nota?c=${enc("leituras/duna.md")}`);
    expect(lida.corpo.donoApp).toBe("leituras");

    const put = await m.pedir("PUT", `/api/nota?c=${enc("leituras/duna.md")}`, { fm: { titulo: "x" }, corpo: "" });
    expect(put.status).toBe(403);
    expect(put.corpo.erro.codigo).toBe("somente_leitura");
    expect((await m.pedir("POST", "/api/nota", { caminho: "leituras/nova.md" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/excluir", { c: "leituras/duna.md" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/mover", { de: "leituras/duna.md", pasta: "ideias" })).status).toBe(403);

    // o CLAUDE.md da pasta do app não é do app
    const regras = await m.pedir("GET", `/api/nota?c=${enc("leituras/CLAUDE.md")}`);
    expect(regras.corpo.donoApp).toBeNull();
    // "Editar o arquivo mesmo assim"
    const mesmoAssim = await m.pedir("PUT", `/api/nota?c=${enc("leituras/duna.md")}`, { fm: { titulo: "Duna" }, corpo: "relido\n", mesmoAssim: true });
    expect(mesmoAssim.status).toBe(200);
  });

  it("cria pasta com CLAUDE.md dentro", async () => {
    const r = await m.pedir("POST", "/api/pasta", { pai: "casa", nome: "reforma" });
    expect(r.status).toBe(201);
    expect(r.corpo).toEqual({ caminho: "casa/reforma", claude: "casa/reforma/CLAUDE.md" });
    expect(existsSync(join(m.cofre, "casa/reforma/CLAUDE.md"))).toBe(true);
    expect((await m.pedir("POST", "/api/pasta", { caminho: "casa/reforma" })).status).toBe(409);
  });

  it("favoritos ficam em .lifeos/preferencias.json, sem apagar as outras chaves", async () => {
    escrever(m.cofre, ".lifeos/preferencias.json", JSON.stringify({ tema: "escuro" }));
    await m.pedir("POST", "/api/nota", { caminho: "ideias/a.md", corpo: "1" });
    let r = await m.pedir("POST", "/api/favoritos", { c: "ideias/a.md" });
    expect(r.corpo).toEqual({ favoritos: ["ideias/a.md"], favorito: true });
    const prefs = JSON.parse(readFileSync(join(m.cofre, ".lifeos/preferencias.json"), "utf8"));
    expect(prefs).toEqual({ tema: "escuro", favoritos: ["ideias/a.md"] });
    expect((await m.pedir("GET", "/api/estado")).corpo.favoritos).toEqual(["ideias/a.md"]);
    // acompanham o mover e saem com o excluir
    const mv = await m.pedir("POST", "/api/mover", { de: "ideias/a.md", pasta: "casa" });
    expect(mv.corpo).toMatchObject({ para: "casa/a.md" });
    expect((await m.pedir("GET", "/api/estado")).corpo.favoritos).toEqual(["casa/a.md"]);
    await m.pedir("POST", "/api/excluir", { c: "casa/a.md" });
    expect((await m.pedir("GET", "/api/estado")).corpo.favoritos).toEqual([]);
    r = await m.pedir("POST", "/api/favoritos", { c: "ideias/b.md", favorito: false });
    expect(r.corpo.favoritos).toEqual([]);
  });
});

describe("sem cofre configurado", () => {
  it("as rotas do cofre dizem que falta a instalação", async () => {
    const m = await montar({ cofre: null });
    try {
      // o padrão (~/lifeos) pode até existir na máquina; o que conta é que nada foi escolhido
      const r = await m.pedir("GET", "/api/instalacao");
      expect(r.corpo.configurado).toBe(false);
      expect(r.corpo.origem).toBe("padrao");
    } finally {
      await m.fechar();
    }
  });
});
