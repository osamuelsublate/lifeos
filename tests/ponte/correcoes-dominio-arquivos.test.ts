import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gravarAnexos } from "../../ponte/src/dominio/anexos.ts";
import { escreverArquivo, lerArquivo, montar, multipart, type Montado } from "./dominio-dubles.ts";

/** Correções da revisão independente (28/11): anexos (item 16) e preferências (item 17). */

let m: Montado;
beforeEach(async () => {
  m = await montar();
});
afterEach(async () => {
  await m.fechar();
});

const bytes = (s: string) => Buffer.byteLength(s, "utf8");

describe("item 16: nome de anexo cortado por bytes", () => {
  it("um nome longo com acentos não dá 500: cabe em 255 bytes, sem partir caractere", async () => {
    const t = (await m.pedir("POST", "/api/tarefas", { titulo: "Pagar a conta" })).corpo;
    const nome = "relatório-".repeat(5) + "€".repeat(150) + ".pdf";
    const { corpo, tipo } = await multipart([{ nome, tipo: "application/pdf", conteudo: "PDF" }]);
    const r = await m.pedir("POST", `/api/tarefas/${t.id}/anexos`, corpo, { "content-type": tipo });
    expect(r.status).toBe(201);
    const caminho: string = r.corpo.adicionados[0].caminho;
    const arquivo = caminho.split("/").pop()!;
    expect(bytes(arquivo)).toBeLessThanOrEqual(255);
    expect(arquivo.endsWith(".pdf")).toBe(true);
    expect(arquivo).not.toContain("�");
    expect(await lerArquivo(m.raiz, caminho)).toBe("PDF");
  });

  it("emoji não é partido ao meio", async () => {
    const [g] = await gravarAnexos(m.ctx, "tarefas/anexos", "t-1", [{ nome: "a" + "😀".repeat(100) + ".txt", tipo: "text/plain", dados: Buffer.from("x") }]);
    const arquivo = g!.caminho.split("/").pop()!;
    expect(Buffer.from(arquivo, "utf8").toString("utf8")).toBe(arquivo);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(arquivo)).toBe(false);
  });

  it("dois anexos de mesmo nome ao mesmo tempo não se sobrescrevem", async () => {
    const um = { nome: "foto.jpg", tipo: "image/jpeg", dados: Buffer.from("um") };
    const dois = { nome: "foto.jpg", tipo: "image/jpeg", dados: Buffer.from("dois") };
    const [a, b] = await Promise.all([gravarAnexos(m.ctx, "tarefas/anexos", "t-1", [um]), gravarAnexos(m.ctx, "tarefas/anexos", "t-1", [dois])]);
    expect(a![0]!.caminho).not.toBe(b![0]!.caminho);
    expect(await readFile(join(m.raiz, a![0]!.caminho), "utf8")).toBe("um");
    expect(await readFile(join(m.raiz, b![0]!.caminho), "utf8")).toBe("dois");
  });
});

describe("item 17: preferências com o JSON ilegível", () => {
  it("o PUT responde 409 e não apaga o arquivo", async () => {
    const quebrado = '{ "lifeos-inicio-v2": { "cartoes": ["agenda"] }, "favoritos": [1, 2,, }';
    await escreverArquivo(m.raiz, ".lifeos/preferencias.json", quebrado);
    const r = await m.pedir("PUT", "/api/preferencias", { tema: "escuro" });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/preferencias\.json/);
    expect(await lerArquivo(m.raiz, ".lifeos/preferencias.json")).toBe(quebrado);
  });

  it("um JSON que não é objeto também é recusado", async () => {
    await escreverArquivo(m.raiz, ".lifeos/preferencias.json", "[1, 2]");
    expect((await m.pedir("PUT", "/api/preferencias", { tema: "escuro" })).status).toBe(409);
    expect(await lerArquivo(m.raiz, ".lifeos/preferencias.json")).toBe("[1, 2]");
  });
});
