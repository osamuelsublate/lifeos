import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { montar, type Montagem } from "./indice-ajuda.ts";

let m: Montagem;
beforeAll(async () => {
  m = await montar();
});
afterAll(() => m.limpar());

const caminhos = (q: string, f = {}) => m.indice.buscarComTotal(q, f).resultados.map((r) => r.caminho);

describe("busca do índice", () => {
  it("ignora acento e maiúscula, nos dois sentidos", () => {
    expect(caminhos("CORACAO")).toContain("ideias/Coração tranquilo.md");
    expect(caminhos("ceramica")).toEqual(["pessoas/ana.md"]);
    expect(caminhos("CERÂMICA")).toEqual(["pessoas/ana.md"]);
  });

  it("acha por prefixo", () => {
    expect(caminhos("plan")).toContain("ideias/Planejamento semanal.md");
    expect(caminhos("retros")).toEqual(["trabalho/reunioes/retro.md"]);
    expect(caminhos("cora tranq")[0]).toBe("ideias/Coração tranquilo.md");
    expect(caminhos("tranq walk")).toEqual([]);
  });

  it("título pesa mais que corpo", () => {
    // "Coração" está no título de uma nota e só no corpo da outra (o link com rótulo da Ana)
    expect(caminhos("coracao")[0]).toBe("ideias/Coração tranquilo.md");
  });

  it("busca nas propriedades", () => {
    expect(caminhos("walker")).toEqual(["leituras/Por que nós dormimos.md"]);
  });

  it("marca o termo no trecho e nas linhas, com o HTML escapado", () => {
    const [r] = m.indice.buscarComTotal("ceramica").resultados;
    expect(r!.trecho).toContain("<mark>cerâmica</mark>");
    expect(r!.linhas).toHaveLength(1);
    expect(r!.linhas[0]).toContain("<mark>cerâmica</mark>");
    expect(r!.titulo).toBe("Ana");
  });

  it("não indexa .git, .lixeira, node_modules nem pastas ocultas", () => {
    expect(caminhos("velha")).toEqual([]);
    expect(caminhos("escondido")).toEqual([]);
    expect(caminhos("dependencia")).toEqual([]);
    expect(caminhos("obsidian")).toEqual([]);
    expect(caminhos("coracao").every((c) => !c.startsWith("."))).toBe(true);
  });

  it("tag: pega a propriedade tags e a #tag do texto", () => {
    expect(caminhos("tag:saude")).toEqual(["ideias/Coração tranquilo.md"]);
    expect(caminhos("tag:sono")).toEqual(["ideias/Coração tranquilo.md"]);
    expect(caminhos("", { tag: "ROTINA" })).toEqual(["ideias/Planejamento semanal.md"]);
    expect(caminhos("tag:saude ceramica")).toEqual([]);
    expect(caminhos("tag:saude dormir")).toEqual(["ideias/Coração tranquilo.md"]);
  });

  it("path: e pasta filtram pelo caminho", () => {
    expect(caminhos("path:reunioes")).toEqual(["trabalho/reunioes/retro.md"]);
    expect(caminhos("", { pasta: "trabalho" }).sort()).toEqual(["trabalho/proposta.md", "trabalho/reunioes/retro.md"]);
    expect(caminhos("retrospectiva", { pasta: "ideias" })).toEqual([]);
    // "trab" não é a pasta "trabalho"
    expect(caminhos("", { pasta: "trab" })).toEqual([]);
  });

  it("tipo, de e ate", () => {
    expect(caminhos("", { tipo: "diario" }).sort()).toEqual(["diario/2026-11-24.md", "diario/2026-11-25.md"]);
    expect(caminhos("dia", { tipo: "diario", de: "2026-11-24", ate: "2026-11-24" })).toEqual(["diario/2026-11-24.md"]);
    expect(caminhos("", { tipo: "pessoa,leitura" }).sort()).toEqual(["leituras/Por que nós dormimos.md", "pessoas/ana.md"]);
    expect(caminhos("", { de: "2026-11-15", ate: "2026-11-21" })).toEqual(["ideias/Planejamento semanal.md"]);
  });

  it("domínio e gaveta", () => {
    expect(caminhos("", { dominio: "pessoas" })).toEqual(["pessoas/ana.md"]);
    expect(caminhos("sono", { gaveta: "registros" }).sort()).toEqual(["diario/2026-11-25.md"]);
    expect(caminhos("sono", { gaveta: "notas" })).toContain("leituras/Por que nós dormimos.md");
  });

  it("conta o total mesmo com limite", () => {
    const r = m.indice.buscarComTotal("", { gaveta: "notas", limite: 2 });
    expect(r.resultados).toHaveLength(2);
    expect(r.total).toBeGreaterThan(2);
  });

  it("sem texto nem filtro, não devolve nada; aspas e operadores do FTS não quebram", () => {
    expect(m.indice.buscarComTotal("").total).toBe(0);
    expect(() => caminhos('"ana" OR NEAR( * -')).not.toThrow();
    expect(caminhos('"ana"')).toContain("pessoas/ana.md");
  });

  it("cumpre a interface ServicoIndice.buscar", async () => {
    const r = await m.indice.buscar("lisboa");
    expect(r.map((x) => x.caminho)).toContain("viagens/lisboa.md");
    expect(r[0]).toHaveProperty("trecho");
  });
});
