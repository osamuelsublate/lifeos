import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { escrever, gitNoCofre, montar, type Montagem } from "./cofre-ajuda.ts";

const ler = (m: Montagem, rel: string) => readFileSync(join(m.cofre, rel), "utf8");

describe("mover e renomear reescrevem as ligações", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
    escrever(m.cofre, "CLAUDE.md", "# eu\n");
    escrever(m.cofre, "ideias/sono.md", "---\ntitulo: Sono\n---\n# Sono\n");
    escrever(
      m.cofre,
      "ideias/rotina.md",
      "---\nrelacionada: '[[ideias/sono]]'\n---\nVer [[ideias/sono|o sono]], [[sono#Antes de dormir]] e ![[sono]].\nOutra: [[cafe]].\n",
    );
    escrever(m.cofre, "casa/notas.md", "Nada aqui aponta para o sono.\n");
    escrever(m.cofre, "cafe.md", "[[ideias/sono.md|com extensão]]\n");
    gitNoCofre(m.cofre, "init", "-q", "-b", "main");
    gitNoCofre(m.cofre, "-c", "user.name=t", "-c", "user.email=t@t", "add", "-A");
    gitNoCofre(m.cofre, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "inicio");
  });
  afterEach(() => m.fechar());

  it("mover uma nota: rótulo, seção, embutido e propriedade, num commit só", async () => {
    const r = await m.pedir("POST", "/api/mover", { de: "ideias/sono.md", pasta: "saude" });
    expect(r.status).toBe(200);
    expect(r.corpo.para).toBe("saude/sono.md");
    expect(r.corpo.reescritas.sort()).toEqual(["cafe.md", "ideias/rotina.md"]);
    expect(r.corpo.nota.caminho).toBe("saude/sono.md");
    expect(existsSync(join(m.cofre, "ideias/sono.md"))).toBe(false);

    const rotina = ler(m, "ideias/rotina.md");
    expect(rotina).toContain("[[saude/sono|o sono]]");
    expect(rotina).toContain("[[saude/sono#Antes de dormir]]");
    expect(rotina).toContain("![[saude/sono]]");
    expect(rotina).toContain("[[cafe]]");
    expect(rotina).toContain("relacionada: '[[saude/sono]]'");
    expect(ler(m, "cafe.md")).toContain("[[saude/sono|com extensão]]");
    expect(ler(m, "casa/notas.md")).toBe("Nada aqui aponta para o sono.\n");

    const log = gitNoCofre(m.cofre, "log", "--format=%s", "-n2").trim().split("\n");
    expect(log[0]).toBe("você: movi ideias/sono.md para saude/sono.md");
    expect(log[1]).toBe("inicio");
    const arquivos = gitNoCofre(m.cofre, "show", "--name-status", "--no-renames", "--format=", "HEAD").trim().split("\n").sort();
    expect(arquivos).toEqual(["A\t.gitignore", "D\tideias/sono.md", "M\tcafe.md", "M\tideias/rotina.md", "A\tsaude/sono.md"].sort());
    expect(gitNoCofre(m.cofre, "status", "--porcelain").trim()).toBe("");
  });

  it("renomear mantém a pasta, acrescenta .md e reescreve as ligações", async () => {
    const r = await m.pedir("POST", "/api/renomear", { c: "ideias/sono.md", nome: "Dormir bem" });
    expect(r.corpo.para).toBe("ideias/Dormir bem.md");
    expect(ler(m, "ideias/rotina.md")).toContain("[[ideias/Dormir bem|o sono]]");
  });

  it("mover uma pasta leva as notas e as ligações para elas", async () => {
    const r = await m.pedir("POST", "/api/mover", { de: "ideias", para: "arquivo/ideias-velhas" });
    expect(r.status).toBe(403); // ideias é pasta fixa
    escrever(m.cofre, "projetos/casa/plano.md", "# Plano\n");
    escrever(m.cofre, "casa/ver.md", "Ver [[projetos/casa/plano]].\n");
    const p = await m.pedir("POST", "/api/mover", { de: "projetos", para: "arquivo/projetos" });
    expect(p.status).toBe(200);
    expect(existsSync(join(m.cofre, "arquivo/projetos/casa/plano.md"))).toBe(true);
    expect(ler(m, "casa/ver.md")).toContain("[[arquivo/projetos/casa/plano]]");
  });

  it("não move por cima, nem pasta para dentro dela mesma, nem CLAUDE.md", async () => {
    escrever(m.cofre, "saude/sono.md", "outra\n");
    const r = await m.pedir("POST", "/api/mover", { de: "ideias/sono.md", pasta: "saude" });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toBe("Já existe uma nota sono.md em saude.");
    escrever(m.cofre, "a/b/c.md", "x");
    expect((await m.pedir("POST", "/api/mover", { de: "a", para: "a/b/a" })).status).toBe(400);
    expect((await m.pedir("POST", "/api/renomear", { c: "CLAUDE.md", nome: "outro" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/renomear", { c: "entrada", nome: "caixa" })).status).toBe(403);
  });
});

describe("lixeira", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
    escrever(m.cofre, "CLAUDE.md", "# eu\n");
    escrever(m.cofre, "ideias/a.md", "# A\n");
    escrever(m.cofre, "casa/reforma/orcamento.md", "# Orçamento\n");
    escrever(m.cofre, "casa/reforma/CLAUDE.md", "# regras\n");
  });
  afterEach(() => m.fechar());

  it("excluir manda para .lixeira/<id>/item/ com indice.json, e restaurar devolve", async () => {
    const r = await m.pedir("POST", "/api/excluir", { c: "ideias/a.md" });
    expect(r.status).toBe(200);
    const id = r.corpo.idLixeira as string;
    expect(existsSync(join(m.cofre, "ideias/a.md"))).toBe(false);
    expect(existsSync(join(m.cofre, ".lixeira", id, "item", "a.md"))).toBe(true);
    const indice = JSON.parse(readFileSync(join(m.cofre, ".lixeira", id, "indice.json"), "utf8"));
    expect(indice).toMatchObject({ caminho: "ideias/a.md", tipo: "nota", notas: 1 });

    const lixeira = await m.pedir("GET", "/api/lixeira");
    expect(lixeira.corpo.map((i: { id: string }) => i.id)).toEqual([id]);
    // a lixeira não se abre pela API comum
    expect((await m.pedir("GET", `/api/nota?c=.lixeira/${id}/a.md`)).status).toBe(403);

    const v = await m.pedir("POST", "/api/restaurar", { id });
    expect(v.corpo.caminho).toBe("ideias/a.md");
    expect(v.corpo.nota.corpo).toContain("# A");
    expect(existsSync(join(m.cofre, ".lixeira", id))).toBe(false);
    expect((await m.pedir("GET", "/api/lixeira")).corpo).toEqual([]);
  });

  it("restaurar num caminho ocupado acrescenta sufixo", async () => {
    const { corpo } = await m.pedir("POST", "/api/excluir", { c: "ideias/a.md" });
    escrever(m.cofre, "ideias/a.md", "# A nova\n");
    const v = await m.pedir("POST", "/api/restaurar", { id: corpo.idLixeira });
    expect(v.corpo.caminho).toBe("ideias/a-2.md");
    expect(ler(m, "ideias/a.md")).toBe("# A nova\n");
    expect(ler(m, "ideias/a-2.md")).toBe("# A\n");
  });

  it("uma pasta vai inteira e volta inteira", async () => {
    const { corpo } = await m.pedir("POST", "/api/excluir", { c: "casa/reforma" });
    expect(corpo.item).toMatchObject({ tipo: "pasta", notas: 2, caminho: "casa/reforma" });
    expect(existsSync(join(m.cofre, "casa/reforma"))).toBe(false);
    await m.pedir("POST", "/api/restaurar", { id: corpo.idLixeira });
    expect(ler(m, "casa/reforma/orcamento.md")).toBe("# Orçamento\n");
  });

  it("o CLAUDE.md da raiz não sai, nem as pastas fixas", async () => {
    const r = await m.pedir("POST", "/api/excluir", { c: "CLAUDE.md" });
    expect(r.status).toBe(403);
    expect(r.corpo.erro.mensagem).toMatch(/não pode ser excluído/);
    expect(existsSync(join(m.cofre, "CLAUDE.md"))).toBe(true);
    // nem pelo serviço (outras frentes)
    const cofre = m.ctx.servicos.get("cofre") as { excluir: (c: string) => Promise<unknown> };
    await expect(cofre.excluir("CLAUDE.md")).rejects.toThrow(/não pode ser excluído/);
    expect((await m.pedir("POST", "/api/excluir", { c: "ideias" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/excluir", { c: "nao/existe.md" })).status).toBe(404);
    expect((await m.pedir("POST", "/api/restaurar", { id: "../../etc" })).status).toBe(400);
  });

  it("a lixeira fica fora do git", async () => {
    await m.pedir("POST", "/api/excluir", { c: "ideias/a.md" });
    const git = m.ctx.servicos.get("git") as { descarregar: () => Promise<string | null> };
    await git.descarregar();
    expect(ler(m, ".gitignore")).toContain(".lixeira/");
    expect(gitNoCofre(m.cofre, "ls-files").split("\n").some((l) => l.startsWith(".lixeira"))).toBe(false);
  });
});
