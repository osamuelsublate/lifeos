import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { escreverArquivo, lerArquivo, montar, multipart, type Montado } from "./dominio-dubles.ts";

/**
 * O mínimo que a frente agenda do front pediu ao domínio: o id novo de tarefa nunca repete um `t-NNNN` do cofre de
 * demonstração, tirar um anexo (tarefa e evento) grava a lista sem ele, e o conflito de dois eventos marcados com o
 * mesmo rótulo no cofre leva esse nome.
 */

let m: Montado;
beforeEach(async () => {
  m = await montar();
});
afterEach(async () => {
  await m.fechar();
});

const tarefa = (id: string, titulo: string) =>
  `---\ntipo: tarefa\nid: ${id}\nlista: caixa-de-entrada\ntitulo: ${titulo}\nprioridade: 0\nfeita: false\ntags: []\nsubtarefas: []\nanexos: []\n---\n# ${titulo}\n`;

describe("tarefas", () => {
  it("o id novo vem depois do maior número, também nos ids t-NNNN", async () => {
    await escreverArquivo(m.raiz, "tarefas/caixa-de-entrada/t-0041.md", tarefa("t-0041", "Velha"));
    const r = await m.pedir("POST", "/api/tarefas", { titulo: "Nova" });
    expect(r.status).toBe(201);
    expect(r.corpo.id).toBe(42);
  });

  it("tirar um anexo grava a lista sem ele (e não aceita caminho que não estava)", async () => {
    const t = (await m.pedir("POST", "/api/tarefas", { titulo: "Com anexo" })).corpo;
    const { corpo, tipo } = await multipart([
      { nome: "a.txt", tipo: "text/plain", conteudo: "a" },
      { nome: "b.txt", tipo: "text/plain", conteudo: "b" },
    ]);
    const com = await m.pedir("POST", `/api/tarefas/${t.id}/anexos`, corpo, { "content-type": tipo });
    expect(com.corpo.anexos).toHaveLength(2);
    const fica = com.corpo.anexos[1];
    const r = await m.pedir("PATCH", `/api/tarefas/${t.id}`, { anexos: [fica, "../../etc/passwd"] });
    expect(r.status).toBe(200);
    expect(r.corpo.anexos).toEqual([fica]);
  });
});

describe("agenda", () => {
  beforeEach(async () => {
    await escreverArquivo(m.raiz, "agenda/agendas.yaml", "agendas:\n  - id: pessoal\n    nome: Pessoal\n    tipo: local\n");
  });
  const evento = (id: string, ini: string, fim: string, rotulo?: string) =>
    `---\ntipo: evento\nid: ${id}\nagenda: pessoal\ntitulo: ${id}\ninicio: '2026-11-29T${ini}:00-03:00'\nfim: '2026-11-29T${fim}:00-03:00'\ndia_todo: false\norigem: local\n${rotulo ? `conflito: ${rotulo}\n` : ""}---\n`;

  it("o conflito de dois eventos com o mesmo rótulo leva o rótulo; sem rótulo, o id calculado", async () => {
    await escreverArquivo(m.raiz, "agenda/eventos/e-mae.md", evento("e-mae", "12:30", "15:00", "c3"));
    await escreverArquivo(m.raiz, "agenda/eventos/e-futebol.md", evento("e-futebol", "14:00", "15:30", "c3"));
    await escreverArquivo(m.raiz, "agenda/eventos/e-cafe.md", evento("e-cafe", "15:00", "16:00"));
    const r = await m.pedir("GET", "/api/conflitos?de=2026-11-29&ate=2026-11-29");
    const ids = r.corpo.map((c: { id: string }) => c.id);
    expect(ids).toContain("c3");
    expect(ids.filter((x: string) => x !== "c3").every((x: string) => /^c-[0-9a-f]{10}$/.test(x))).toBe(true);
    const ev = (await m.pedir("GET", "/api/agenda/eventos/e-mae")).corpo;
    expect(ev.conflito).toBe("c3");
  });

  it("tirar um anexo de um evento local grava a lista sem ele", async () => {
    await escreverArquivo(m.raiz, "agenda/eventos/e-x.md", evento("e-x", "10:00", "11:00"));
    const { corpo, tipo } = await multipart([{ nome: "pauta.pdf", tipo: "application/pdf", conteudo: "%PDF" }]);
    const com = await m.pedir("POST", "/api/agenda/eventos/e-x/anexos", corpo, { "content-type": tipo });
    expect(com.corpo.anexos).toHaveLength(1);
    const r = await m.pedir("PATCH", "/api/agenda/eventos/e-x", { anexos: [] });
    expect(r.status).toBe(200);
    expect(r.corpo.anexos).toEqual([]);
    expect(analisarNota(await lerArquivo(m.raiz, "agenda/eventos/e-x.md")).fm.anexos ?? []).toEqual([]);
  });
});
