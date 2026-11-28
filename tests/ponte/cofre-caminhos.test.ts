import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normalizar, resolverNoCofre } from "../../ponte/src/cofre/caminhos.ts";
import { enc, escrever, montar, pastaTemporaria, type Montagem } from "./cofre-ajuda.ts";

describe("caminhos do cofre (unidade)", () => {
  it("normaliza o que é seguro", () => {
    expect(normalizar("ideias/sono.md")).toBe("ideias/sono.md");
    expect(normalizar("./ideias//sono.md")).toBe("ideias/sono.md");
    expect(normalizar("")).toBe("");
  });
  for (const ruim of ["../fora.md", "a/../../fora.md", "/etc/passwd", "C:/Windows/x", "~/x.md", "a\\b.md", ".git/config", "a/.GIT/x", "x\0.md", ".lixeira/1/x.md"]) {
    it(`recusa ${JSON.stringify(ruim)}`, () => expect(() => normalizar(ruim)).toThrow());
  }
  it("a lixeira só pelo próprio serviço", () => expect(normalizar(".lixeira/1/x.md", { lixeira: true })).toBe(".lixeira/1/x.md"));
});

describe("caminhos maliciosos pela API", () => {
  let m: Montagem;
  let fora: string;
  beforeAll(async () => {
    m = await montar();
    fora = pastaTemporaria("fora");
    writeFileSync(join(fora, "segredo.md"), "# segredo\n");
    symlinkSync(fora, join(m.cofre, "atalho"));
    symlinkSync(join(fora, "segredo.md"), join(m.cofre, "link.md"));
    mkdirSync(join(m.cofre, ".git"));
    writeFileSync(join(m.cofre, ".git", "config"), "[core]\n");
    escrever(m.cofre, "ideias/ok.md", "# ok\n");
    mkdirSync(join(m.cofre, "dentro"));
    symlinkSync(join(m.cofre, "ideias"), join(m.cofre, "dentro", "ideias-de-novo"));
  });
  afterAll(() => m.fechar());

  const casos = ["../fora.md", "ideias/../../fora.md", "/etc/passwd", "atalho/segredo.md", "atalho/novo.md", "link.md", ".git/config", ".lixeira/x/y.md"];
  for (const c of casos) {
    it(`GET e PUT recusam ${c}`, async () => {
      const g = await m.pedir("GET", `/api/nota?c=${enc(c)}`);
      expect(g.status).toBe(403);
      expect(g.corpo.erro.codigo).toBe("caminho_proibido");
      const p = await m.pedir("POST", "/api/nota", { caminho: c, corpo: "x" });
      expect(p.status).toBe(403);
    });
  }

  it("mover para fora e excluir .git também são recusados", async () => {
    expect((await m.pedir("POST", "/api/mover", { de: "ideias/ok.md", para: "atalho/ok.md" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/excluir", { c: ".git" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/mover", { de: "ideias/ok.md", para: "../ok.md" })).status).toBe(403);
  });

  it("um link simbólico que aponta para dentro do cofre vale", async () => {
    const r = await m.pedir("GET", `/api/nota?c=${enc("dentro/ideias-de-novo/ok.md")}`);
    expect(r.status).toBe(200);
    expect(r.corpo.corpo).toContain("# ok");
  });

  it("resolverNoCofre devolve o caminho absoluto dentro da raiz", () => {
    expect(resolverNoCofre(m.cofre, "ideias/ok.md").abs).toBe(join(m.cofre, "ideias", "ok.md"));
    expect(() => resolverNoCofre(m.cofre, "atalho/segredo.md")).toThrow(/fora do cofre/);
  });
});
