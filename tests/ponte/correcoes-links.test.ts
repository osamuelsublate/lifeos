import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolverNoCofre } from "../../ponte/src/cofre/caminhos.ts";
import type { CofreDoDisco } from "../../ponte/src/cofre/cofre.ts";
import type { IndiceDoCofre } from "../../ponte/src/indice/servico.ts";
import { escrever, montar, pastaTemporaria, type Montagem } from "./cofre-ajuda.ts";

/**
 * Achado 8: um link simbólico pendurado (o alvo ainda não existe) passava pela conferência (o `existsSync` segue o
 * link e diz "não existe"; a conferência subia para o pai, que está dentro) e a escrita criava o arquivo fora do
 * cofre. E o índice seguia link para fora.
 */

describe("link simbólico pendurado", () => {
  let m: Montagem;
  let fora: string;
  beforeEach(async () => {
    m = await montar();
    fora = pastaTemporaria("fora");
    symlinkSync(join(fora, "novo.md"), join(m.cofre, "pendurado.md"));
    symlinkSync(join(fora, "registro.jsonl"), join(m.cofre, "pendurado.jsonl"));
    symlinkSync(join(fora, "pasta-que-nao-existe"), join(m.cofre, "pasta-pendurada"));
    // um link pendurado que aponta para outro link pendurado, que aponta para fora
    symlinkSync(join(m.cofre, "pendurado.md"), join(m.cofre, "duplo.md"));
  });
  afterEach(async () => {
    await m.fechar();
    rmSync(fora, { recursive: true, force: true });
  });

  it("a API recusa criar a nota pelo link (e nada aparece fora)", async () => {
    for (const c of ["pendurado.md", "duplo.md", "pasta-pendurada/x.md"]) {
      const r = await m.pedir("POST", "/api/nota", { caminho: c, corpo: "vazou" });
      expect(r.status, c).toBe(403);
    }
    expect(existsSync(join(fora, "novo.md"))).toBe(false);
    expect(existsSync(join(fora, "pasta-que-nao-existe"))).toBe(false);
  });

  it("acrescentarLinha e gravarTexto também recusam", async () => {
    const cofre = m.ctx.servicos.get("cofre") as CofreDoDisco;
    await expect(cofre.acrescentarLinha("pendurado.jsonl", { a: 1 })).rejects.toMatchObject({ status: 403 });
    await expect(cofre.gravarTexto("pendurado.md", "x")).rejects.toMatchObject({ status: 403 });
    expect(existsSync(join(fora, "registro.jsonl"))).toBe(false);
    expect(existsSync(join(fora, "novo.md"))).toBe(false);
  });

  it("resolverNoCofre recusa o link pendurado para fora", () => {
    expect(() => resolverNoCofre(m.cofre, "pendurado.md")).toThrow(/fora do cofre/);
    expect(() => resolverNoCofre(m.cofre, "pasta-pendurada/a/b.md")).toThrow(/fora do cofre/);
  });

  it("um link pendurado que aponta para dentro continua valendo", () => {
    symlinkSync(join(m.cofre, "ideias", "ainda-nao.md"), join(m.cofre, "atalho-dentro.md"));
    expect(resolverNoCofre(m.cofre, "atalho-dentro.md").rel).toBe("atalho-dentro.md");
  });
});

describe("o índice não segue link para fora", () => {
  let m: Montagem;
  let fora: string;
  beforeEach(async () => {
    m = await montar();
    fora = pastaTemporaria("fora");
    mkdirSync(join(fora, "docs"));
    writeFileSync(join(fora, "docs", "segredo.md"), "# segredo de fora\n");
    writeFileSync(join(fora, "solto.md"), "# solto de fora\n");
    escrever(m.cofre, "ideias/ok.md", "# ok\n");
    symlinkSync(join(fora, "docs"), join(m.cofre, "atalho"));
    symlinkSync(join(fora, "solto.md"), join(m.cofre, "link.md"));
  });
  afterEach(async () => {
    await m.fechar();
    rmSync(fora, { recursive: true, force: true });
  });

  it("atualizar pelo caminho do link (arquivo, pasta e arquivo dentro da pasta) não indexa nada de fora", async () => {
    const indice = m.ctx.servicos.get("indice") as IndiceDoCofre;
    await indice.reindexar();
    const antes = indice.contar();
    await indice.atualizar("link.md");
    await indice.atualizar("atalho");
    await indice.atualizar("atalho/segredo.md");
    await indice.atualizar(join(m.cofre, "atalho", "segredo.md"));
    expect(indice.contar()).toBe(antes);
    const busca = await m.pedir("GET", "/api/busca?q=segredo");
    expect(JSON.stringify(busca.corpo)).not.toContain("segredo de fora");
    const solto = await m.pedir("GET", "/api/busca?q=solto");
    expect(JSON.stringify(solto.corpo)).not.toContain("solto de fora");
  });
});
