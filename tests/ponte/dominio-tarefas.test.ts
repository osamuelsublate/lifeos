import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ServicoTarefas } from "../../ponte/src/contrato/servicos.ts";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { hoje, somarDias } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, escreverArquivo, existeArquivo, lerArquivo, montar, multipart, type Montado } from "./dominio-dubles.ts";

let m: Montado;
const linha = (id: string) => m.ctx.db.prepare("SELECT * FROM tarefas WHERE id = ?").get(id) as Record<string, unknown> | undefined;
beforeEach(async () => {
  m = await montar();
});
afterEach(async () => {
  await m.fechar();
});

describe("listas", () => {
  it("cria, lista, renomeia e recusa nome repetido", async () => {
    const r = await m.pedir("POST", "/api/listas", { nome: "mudança", cor: "var(--link)" });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ id: "mudanca", nome: "Mudança", cor: "var(--link)", arquivada: false });
    const fm = analisarNota(await lerArquivo(m.raiz, "tarefas/mudanca/_lista.md")).fm;
    expect(fm).toMatchObject({ tipo: "lista", nome: "Mudança" });

    expect((await m.pedir("POST", "/api/listas", { nome: "MUDANÇA" })).status).toBe(409);
    expect((await m.pedir("POST", "/api/listas", { nome: "  " })).status).toBe(400);

    const p = await m.pedir("PATCH", "/api/listas/mudanca", { nome: "Casa nova", cor: "var(--sucesso)" });
    expect(p.corpo).toMatchObject({ id: "mudanca", nome: "Casa nova", cor: "var(--sucesso)" });
    const l = await m.pedir("GET", "/api/listas");
    expect(l.corpo.map((x: { id: string }) => x.id)).toEqual(["mudanca"]);
    expect((await m.pedir("PATCH", "/api/listas/nao-existe", { nome: "x" })).status).toBe(404);
  });

  it("arquivar devolve as tarefas para a Caixa de entrada, sem apagar nada", async () => {
    await m.pedir("POST", "/api/listas", { nome: "Viagem" });
    const t = (await m.pedir("POST", "/api/tarefas", { titulo: "Passaporte", lista: "viagem" })).corpo;
    expect(t.caminho).toBe(`tarefas/viagem/${t.id}.md`);
    const a = await m.pedir("PATCH", "/api/listas/viagem", { arquivada: true });
    expect(a.corpo.arquivada).toBe(true);
    const depois = (await m.pedir("GET", `/api/tarefas/${t.id}`)).corpo;
    expect(depois).toMatchObject({ lista: "caixa-de-entrada", dominio: null, caminho: `tarefas/caixa-de-entrada/${t.id}.md` });
    expect(await existeArquivo(m.raiz, "tarefas/viagem/_lista.md")).toBe(true);
  });
});

describe("tarefas", () => {
  it("cria com os nomes do front e devolve a forma que as páginas leem", async () => {
    await m.pedir("POST", "/api/listas", { nome: "Casa" });
    const d = somarDias(hoje(FUSO), 1);
    const r = await m.pedir("POST", "/api/tarefas", {
      txt: "Trocar a lâmpada",
      dominio: "casa",
      dia: d,
      inicio: "09:30",
      prioridade: 3,
      tags: ["#Casa", "obra"],
      sub: [{ txt: "Comprar", feito: true }],
      desc: "A do corredor.",
    });
    expect(r.status).toBe(201);
    const t = r.corpo;
    expect(t).toMatchObject({
      id: 1,
      titulo: "Trocar a lâmpada",
      txt: "Trocar a lâmpada",
      lista: "casa",
      dominio: "casa",
      data: d,
      dia: d,
      hora: "09:30",
      inicio: "09:30",
      fim: "10:30",
      duracao: 60,
      prioridade: 3,
      tags: ["casa", "obra"],
      sub: [{ txt: "Comprar", feito: true }],
      subtarefas: [{ txt: "Comprar", feita: true }],
      feita: false,
      quando: "depois",
      desc: "A do corredor.",
      por: "você",
    });
    // desde a onda 6.3, a tarefa mora no banco: nenhuma nota nova no cofre
    expect(linha("1")).toMatchObject({ id: "1", lista: "casa", titulo: "Trocar a lâmpada", data: d, hora: "09:30", prioridade: 3, descricao: "A do corredor." });
    expect(JSON.parse(String(linha("1")!.tags))).toEqual(["casa", "obra"]);
    expect(await existeArquivo(m.raiz, "tarefas/casa/1.md")).toBe(false);

    // o próximo id continua a sequência
    expect((await m.pedir("POST", "/api/tarefas", { titulo: "Outra" })).corpo.id).toBe(2);
    expect(m.eventos.filter((e) => e.canal === "muda" && (e.dado as { recurso: string }).recurso === "tarefas")).toHaveLength(2);
  });

  it("recusa título vazio, lista inexistente e campo errado", async () => {
    expect((await m.pedir("POST", "/api/tarefas", { titulo: "" })).status).toBe(400);
    expect((await m.pedir("POST", "/api/tarefas", { titulo: "x", lista: "nao-tem" })).status).toBe(400);
    expect((await m.pedir("POST", "/api/tarefas", { titulo: "x", data: "2026-02-30" })).status).toBe(400);
    expect((await m.pedir("POST", "/api/tarefas", { titulo: "x", prioridade: 9 })).status).toBe(400);
  });

  it("horário sem data vale para hoje; concluir grava feita_em; reabrir limpa", async () => {
    const t = (await m.pedir("POST", "/api/tarefas", { titulo: "Ligar", hora: "15:00", fim: "15:30" })).corpo;
    expect(t).toMatchObject({ data: hoje(FUSO), duracao: 30, fim: "15:30" });
    const f = (await m.pedir("PATCH", `/api/tarefas/${t.id}`, { feita: true })).corpo;
    expect(f.feita).toBe(true);
    expect(f.feita_em).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    const a = (await m.pedir("PATCH", `/api/tarefas/${t.id}`, { feita: false })).corpo;
    expect(a).toMatchObject({ feita: false, feita_em: null });
    // tirar a hora tira a duração
    const s = (await m.pedir("PATCH", `/api/tarefas/${t.id}`, { inicio: null })).corpo;
    expect(s).toMatchObject({ hora: null, fim: null, duracao: null });
    expect((await m.pedir("PATCH", `/api/tarefas/${t.id}`, { hora: "10:00", fim: "09:00" })).status).toBe(400);
  });

  it("mudar de lista move o arquivo; repetir e descartar ficam na nota", async () => {
    await m.pedir("POST", "/api/listas", { nome: "Trabalho" });
    const t = (await m.pedir("POST", "/api/tarefas", { titulo: "Relatório" })).corpo;
    expect(t.caminho).toBe("tarefas/caixa-de-entrada/1.md");
    const p = (await m.pedir("PATCH", "/api/tarefas/1", { dominio: "trabalho", repete: "uteis", descartada: true })).corpo;
    expect(p).toMatchObject({ lista: "trabalho", caminho: "tarefas/trabalho/1.md", repete: "uteis", descartada: true });
    expect(p.repeticao).toMatchObject({ freq: "semanal", dias: ["seg", "ter", "qua", "qui", "sex"] });
    expect(await existeArquivo(m.raiz, "tarefas/caixa-de-entrada/1.md")).toBe(false);
    const volta = (await m.pedir("PATCH", "/api/tarefas/1", { dominio: null, repete: "" })).corpo;
    expect(volta).toMatchObject({ lista: "caixa-de-entrada", dominio: null, repete: null });
  });

  it("lista com filtros e 404 para quem não existe", async () => {
    const d = hoje(FUSO);
    await m.pedir("POST", "/api/tarefas", { titulo: "A", data: d });
    await m.pedir("POST", "/api/tarefas", { titulo: "B", data: somarDias(d, 5), feita: true });
    await m.pedir("POST", "/api/tarefas", { titulo: "C" });
    expect((await m.pedir("GET", "/api/tarefas")).corpo.map((t: { txt: string }) => t.txt)).toEqual(["A", "B", "C"]);
    expect((await m.pedir("GET", "/api/tarefas?feita=true")).corpo.map((t: { txt: string }) => t.txt)).toEqual(["B"]);
    expect((await m.pedir("GET", `/api/tarefas?de=${d}&ate=${d}`)).corpo.map((t: { txt: string }) => t.txt)).toEqual(["A"]);
    expect((await m.pedir("GET", "/api/tarefas/99")).status).toBe(404);
    expect((await m.pedir("PATCH", "/api/tarefas/99", { feita: true })).status).toBe(404);
  });

  it("DELETE tira a tarefa das listas e a guarda no banco (nada se apaga)", async () => {
    await m.pedir("POST", "/api/tarefas", { titulo: "Some" });
    const r = await m.pedir("DELETE", "/api/tarefas/1");
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ id: 1, idLixeira: null });
    expect(linha("1")!.excluida).toEqual(expect.any(Number));
    expect((await m.pedir("GET", "/api/tarefas")).corpo).toEqual([]);
    expect((await m.pedir("GET", "/api/tarefas/1")).status).toBe(404);
    // o id excluído não volta a ser usado
    expect((await m.pedir("POST", "/api/tarefas", { titulo: "Nova" })).corpo.id).toBe(2);
  });

  it("anexos por multipart vão para tarefas/anexos/ e ficam ligados à tarefa", async () => {
    await m.pedir("POST", "/api/tarefas", { titulo: "Contrato" });
    const { corpo, tipo } = await multipart([
      { nome: "contrato.pdf", tipo: "application/pdf", conteudo: "%PDF-1.4 teste" },
      { nome: "../../fora.txt", tipo: "text/plain", conteudo: "oi" },
    ]);
    const r = await m.pedir("POST", "/api/tarefas/1/anexos", corpo, { "content-type": tipo });
    expect(r.status).toBe(201);
    expect(r.corpo.anexos).toEqual(["tarefas/anexos/1-contrato.pdf", "tarefas/anexos/1-fora.txt"]);
    expect(r.corpo.adicionados[0]).toMatchObject({ nome: "contrato.pdf", tamanho: 14, tipo: "application/pdf" });
    expect(await lerArquivo(m.raiz, "tarefas/anexos/1-contrato.pdf")).toBe("%PDF-1.4 teste");
    // o mesmo nome de novo não sobrescreve
    const de_novo = await multipart([{ nome: "contrato.pdf", tipo: "application/pdf", conteudo: "v2" }]);
    const r2 = await m.pedir("POST", "/api/tarefas/1/anexos", de_novo.corpo, { "content-type": de_novo.tipo });
    expect(r2.corpo.anexos).toContain("tarefas/anexos/1-contrato-2.pdf");
    expect((await m.pedir("POST", "/api/tarefas/9/anexos", de_novo.corpo, { "content-type": de_novo.tipo })).status).toBe(404);
  });

  it("lê as formas do cofre-modelo (prioridade em texto, título no corpo, subtarefa com texto)", async () => {
    await escreverArquivo(
      m.raiz,
      "tarefas/caixa-de-entrada/t-0142.md",
      "---\ntipo: tarefa\nid: t-0142\nlista: caixa-de-entrada\nprioridade: alta\ndata: 2026-11-26\nlembrete: 30min\nsubtarefas:\n  - { texto: Revisar, feita: true }\n---\n# Revisar a proposta\n\nDescrição.\n",
    );
    const t = (await m.pedir("GET", "/api/tarefas/t-0142")).corpo;
    expect(t).toMatchObject({ id: "t-0142", titulo: "Revisar a proposta", prioridade: 3, data: "2026-11-26", lembrete: 30, sub: [{ txt: "Revisar", feito: true }], desc: "Descrição." });
    const p = (await m.pedir("PATCH", "/api/tarefas/t-0142", { feita: true })).corpo;
    expect(p.feita).toBe(true);
    // a mudança vai para o banco, na forma do schema; a nota de antes fica como estava
    expect(linha("t-0142")).toMatchObject({ prioridade: 3, titulo: "Revisar a proposta", feita: 1, origem: "tarefas/caixa-de-entrada/t-0142.md" });
    const original = analisarNota(await lerArquivo(m.raiz, "tarefas/caixa-de-entrada/t-0142.md")).fm;
    expect(original.prioridade).toBe("alta");
    expect(original).not.toHaveProperty("feita");
  });

  it("registra o serviço `tarefas` para o servidor MCP e as fatias do estado", async () => {
    const s = m.ctx.servicos.get("tarefas") as ServicoTarefas;
    const t = await s.criar({ titulo: "Pelo Claude" }, { tipo: "execucao", id: "x1", titulo: "/triagem-email" });
    expect(t).toMatchObject({ titulo: "Pelo Claude", por: "Claude, por /triagem-email" });
    const u = await s.atualizar(String(t.id), { prioridade: 2 });
    expect(u.prioridade).toBe(2);
    await expect(s.criar({ titulo: "" })).rejects.toThrow();

    await m.pedir("POST", "/api/listas", { nome: "Casa" });
    const e = (await m.pedir("GET", "/api/estado")).corpo;
    expect(e.tarefas.map((x: { titulo: string }) => x.titulo)).toEqual(["Pelo Claude"]);
    expect(e.listas.map((x: { id: string }) => x.id)).toEqual(["casa"]);
  });

  it("sem cofre, a rota responde 503 e o estado não quebra", async () => {
    m.ctx.servicos.delete("cofre");
    const r = await m.pedir("GET", "/api/tarefas");
    expect(r.status).toBe(503);
    expect(r.corpo.erro.codigo).toBe("cofre_indisponivel");
    const e = await m.pedir("GET", "/api/estado");
    expect(e.status).toBe(200);
    expect(e.corpo.tarefas).toEqual([]);
  });
});
