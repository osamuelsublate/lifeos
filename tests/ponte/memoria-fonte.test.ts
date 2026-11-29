import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { enc, escrever, montar, type Montagem } from "./cofre-ajuda.ts";

/** O modo Edição da Memória: `GET/PUT /api/nota/fonte` (ponte/src/api/memoria.ts). */
describe("a fonte de uma nota (modo Edição)", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  const url = (c: string) => `/api/nota/fonte?c=${enc(c)}`;

  it("devolve o arquivo inteiro, com o frontmatter em YAML", async () => {
    escrever(m.cofre, "ideias/sono.md", "---\ntipo: nota\ntags:\n  - sono\n---\n\n# Sono\n\nDormir cedo.\n");
    const r = await m.pedir("GET", url("ideias/sono.md"));
    expect(r.status).toBe(200);
    expect(r.corpo.texto).toContain("tags:\n  - sono");
    expect(r.corpo.texto).toContain("Dormir cedo.");
    expect(typeof r.corpo.mtime).toBe("number");
    expect(r.corpo.donoApp).toBeNull();
  });

  it("grava o texto editado, lendo o frontmatter, e emite muda", async () => {
    escrever(m.cofre, "ideias/sono.md", "---\ntipo: nota\n---\n\n# Sono\n");
    const antes = await m.pedir("GET", url("ideias/sono.md"));
    const r = await m.pedir("PUT", url("ideias/sono.md"), {
      texto: "---\ntipo: nota\ntags: [sono, saude]\nestagio: leitura\n---\n\n# Sono\n\nLigar com [[ideias/treino.md]].\n",
      mtime: antes.corpo.mtime,
    });
    expect(r.status).toBe(200);
    expect(r.corpo.fm).toMatchObject({ tipo: "nota", tags: ["sono", "saude"], estagio: "leitura" });
    expect(r.corpo.validacao.ok).toBe(true);
    expect(readFileSync(join(m.cofre, "ideias/sono.md"), "utf8")).toContain("Ligar com [[ideias/treino.md]].");
    expect(m.mudancas("nota").some((x) => x.op === "mudou" && x.id === "ideias/sono.md")).toBe(true);
  });

  it("recusa um frontmatter que não se lê, sem mudar o arquivo", async () => {
    const original = "---\ntipo: nota\n---\n\n# Sono\n";
    escrever(m.cofre, "ideias/sono.md", original);
    const r = await m.pedir("PUT", url("ideias/sono.md"), { texto: "---\ntipo: [nota\n  : x: y\n---\n\n# Sono\n" });
    expect(r.status).toBe(400);
    expect(r.corpo.erro.mensagem).toMatch(/propriedades/);
    expect(readFileSync(join(m.cofre, "ideias/sono.md"), "utf8")).toBe(original);
  });

  it("grava a nota que não passa no schema e devolve o motivo", async () => {
    escrever(m.cofre, "ideias/sono.md", "---\ntipo: nota\n---\n\n# Sono\n");
    const r = await m.pedir("PUT", url("ideias/sono.md"), { texto: "---\ntipo: nota\nestagio: maduro\n---\n\n# Sono\n" });
    expect(r.status).toBe(200);
    expect(r.corpo.validacao.ok).toBe(false);
    expect(r.corpo.validacao.motivos.join(" ")).toMatch(/estagio/);
  });

  it("recusa quando a nota mudou fora do app depois de aberta", async () => {
    escrever(m.cofre, "ideias/sono.md", "---\ntipo: nota\n---\n\n# Sono\n");
    const antes = await m.pedir("GET", url("ideias/sono.md"));
    await new Promise((ok) => setTimeout(ok, 20));
    escrever(m.cofre, "ideias/sono.md", "---\ntipo: nota\n---\n\n# Sono\n\nMudado no editor.\n");
    const r = await m.pedir("PUT", url("ideias/sono.md"), { texto: "# Sono\n\nO meu texto.\n", mtime: antes.corpo.mtime - 5000 });
    expect(r.status).toBe(409);
    expect(readFileSync(join(m.cofre, "ideias/sono.md"), "utf8")).toContain("Mudado no editor.");
  });

  it("nota de app só com mesmoAssim; e não abre o que não é .md", async () => {
    escrever(m.cofre, ".lifeos/apps/leituras/app.yaml", "slug: leituras\nnome: Leituras\npasta: leituras\n");
    escrever(m.cofre, "leituras/livro.md", "---\ntipo: nota\n---\n\n# Livro\n");
    const nao = await m.pedir("PUT", url("leituras/livro.md"), { texto: "# Livro\n\nmudei\n" });
    expect(nao.status).toBe(403);
    const sim = await m.pedir("PUT", url("leituras/livro.md"), { texto: "# Livro\n\nmudei\n", mesmoAssim: true });
    expect(sim.status).toBe(200);
    escrever(m.cofre, "treino/cargas.csv", "data,carga\n");
    expect((await m.pedir("GET", url("treino/cargas.csv"))).status).toBe(400);
    expect((await m.pedir("PUT", url("ideias/nao-existe.md"), { texto: "x" })).status).toBe(404);
  });
});
