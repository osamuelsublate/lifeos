import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { escrever, montar, type Montagem } from "./cofre-ajuda.ts";

/** Achado 3: excluir um arquivo chamado `indice.json` destruía o conteúdo (o índice do item caía por cima). */

const ler = (m: Montagem, rel: string) => readFileSync(join(m.cofre, rel), "utf8");

describe("lixeira guarda o item numa subpasta", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  it("excluir e restaurar `indice.json` mantém o conteúdo", async () => {
    escrever(m.cofre, "dados/indice.json", '{"meu":"conteudo"}\n');
    const r = await m.pedir("POST", "/api/excluir", { c: "dados/indice.json" });
    expect(r.status).toBe(200);
    expect(r.corpo.item).toMatchObject({ caminho: "dados/indice.json", nome: "indice.json", tipo: "nota" });
    const lista = await m.pedir("GET", "/api/lixeira");
    expect(lista.corpo.map((i: { caminho: string }) => i.caminho)).toEqual(["dados/indice.json"]);
    const v = await m.pedir("POST", "/api/restaurar", { id: r.corpo.idLixeira });
    expect(v.status).toBe(200);
    expect(v.corpo.caminho).toBe("dados/indice.json");
    expect(ler(m, "dados/indice.json")).toBe('{"meu":"conteudo"}\n');
    expect(existsSync(join(m.cofre, ".lixeira", r.corpo.idLixeira))).toBe(false);
  });

  it("uma pasta chamada `item` também volta inteira", async () => {
    escrever(m.cofre, "item/indice.json", "a\n");
    escrever(m.cofre, "item/nota.md", "# n\n");
    const r = await m.pedir("POST", "/api/excluir", { c: "item" });
    expect(r.corpo.item).toMatchObject({ tipo: "pasta", notas: 1 });
    await m.pedir("POST", "/api/restaurar", { id: r.corpo.idLixeira });
    expect(ler(m, "item/indice.json")).toBe("a\n");
    expect(ler(m, "item/nota.md")).toBe("# n\n");
  });

  it("o formato antigo (`.lixeira/<id>/<nome>` ao lado do `indice.json`) ainda restaura", async () => {
    const id = "20261127120000-abcdef";
    escrever(m.cofre, `.lixeira/${id}/velha.md`, "# velha\n");
    escrever(
      m.cofre,
      `.lixeira/${id}/indice.json`,
      JSON.stringify({ id, caminho: "ideias/velha.md", nome: "velha.md", tipo: "nota", notas: 1, excluidoEm: "2026-11-27T12:00:00.000Z" }),
    );
    const lista = await m.pedir("GET", "/api/lixeira");
    expect(lista.corpo.map((i: { id: string }) => i.id)).toContain(id);
    const v = await m.pedir("POST", "/api/restaurar", { id });
    expect(v.status).toBe(200);
    expect(ler(m, "ideias/velha.md")).toBe("# velha\n");
  });
});
