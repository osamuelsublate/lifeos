import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { contarAntes, deRrule, ocorrencias, repParaFront, repeticaoDeEntrada } from "../../ponte/src/dominio/repeticao.ts";
import { hoje, somarDias } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, acoesDeTeste, escreverArquivo, existeArquivo, lerArquivo, montar, multipart, type Montado } from "./dominio-dubles.ts";

describe("repetição", () => {
  it("diária, a cada 2 dias", () => {
    expect(ocorrencias({ freq: "diaria", intervalo: 2 }, "2026-12-01", "2026-12-01", "2026-12-07")).toEqual(["2026-12-01", "2026-12-03", "2026-12-05", "2026-12-07"]);
  });
  it("semanal com dias (terça e quinta), e a cada 2 semanas", () => {
    expect(ocorrencias({ freq: "semanal", intervalo: 1, dias: ["ter", "qui"] }, "2026-12-01", "2026-11-25", "2026-12-10")).toEqual([
      "2026-12-01",
      "2026-12-03",
      "2026-12-08",
      "2026-12-10",
    ]);
    expect(ocorrencias({ freq: "semanal", intervalo: 2 }, "2026-11-30", "2026-11-30", "2026-12-31")).toEqual(["2026-11-30", "2026-12-14", "2026-12-28"]);
  });
  it("mensal no dia 31 pula os meses sem 31; anual", () => {
    expect(ocorrencias({ freq: "mensal", intervalo: 1 }, "2026-01-31", "2026-01-01", "2026-06-30")).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
    expect(ocorrencias({ freq: "anual", intervalo: 1 }, "2024-02-29", "2024-01-01", "2029-01-01")).toEqual(["2024-02-29", "2028-02-29"]);
  });
  it("até uma data e depois de N vezes (contando as de fora da janela e as exceções)", () => {
    expect(ocorrencias({ freq: "diaria", intervalo: 1, ate: "2026-12-03" }, "2026-12-01", "2026-11-01", "2026-12-31")).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    const r = { freq: "semanal" as const, intervalo: 1, vezes: 3 };
    expect(ocorrencias(r, "2026-12-01", "2026-12-01", "2027-01-31")).toEqual(["2026-12-01", "2026-12-08", "2026-12-15"]);
    expect(ocorrencias(r, "2026-12-01", "2026-12-10", "2027-01-31")).toEqual(["2026-12-15"]);
    expect(ocorrencias(r, "2026-12-01", "2026-12-01", "2027-01-31", ["2026-12-08"])).toEqual(["2026-12-01", "2026-12-15"]);
    expect(contarAntes(r, "2026-12-01", "2026-12-15")).toBe(2);
  });
  it("aceita a forma do front, a simples e RRULE", () => {
    expect(repeticaoDeEntrada({ freq: "semana", cada: 2, dias: [1, 3], ate: "2026-12-30", vezes: null })).toEqual({ freq: "semanal", intervalo: 2, dias: ["ter", "qui"], ate: "2026-12-30" });
    expect(repeticaoDeEntrada("uteis")).toMatchObject({ freq: "semanal", dias: ["seg", "ter", "qua", "qui", "sex"] });
    expect(repeticaoDeEntrada("")).toBeNull();
    expect(deRrule("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20261230T000000Z")).toEqual({ freq: "semanal", intervalo: 2, dias: ["ter", "qui"], ate: "2026-12-30" });
    expect(repParaFront({ freq: "mensal", intervalo: 1, vezes: 4 })).toEqual({ freq: "mes", cada: 1, ate: null, vezes: 4 });
    expect(() => repeticaoDeEntrada({ freq: "hora" })).toThrow();
  });
});

let m: Montado;
let acoes: ReturnType<typeof acoesDeTeste>;
beforeEach(async () => {
  acoes = acoesDeTeste();
  m = await montar({ acoes });
});
afterEach(async () => {
  await m.fechar();
});

const datas = (l: Array<{ data: string }>) => l.map((x) => x.data);

async function agendaLocal(nome = "Trabalho") {
  return (await m.pedir("POST", "/api/agendas", { nome, cor: "var(--link)" })).corpo;
}
async function serie(campos: Record<string, unknown> = {}) {
  await agendaLocal();
  return (
    await m.pedir("POST", "/api/agenda/eventos", {
      titulo: "Inglês",
      agenda: "trabalho",
      data: "2026-12-01",
      ini: "10:00",
      fim: "11:00",
      repete: { freq: "semanal", dias: ["ter", "qui"] },
      ...campos,
    })
  ).corpo;
}

describe("agendas", () => {
  it("cria, recusa nome repetido, muda cor e visível, e grava em agendas.yaml", async () => {
    expect((await m.pedir("GET", "/api/agendas")).corpo).toEqual([]);
    const a = await agendaLocal();
    expect(a).toEqual({ id: "trabalho", nome: "Trabalho", cor: "var(--link)", visivel: true, tipo: "local" });
    expect((await m.pedir("POST", "/api/agendas", { nome: "trabalho" })).status).toBe(409);
    const p = await m.pedir("PATCH", "/api/agendas/trabalho", { cor: "var(--perigo)", visivel: false });
    expect(p.corpo).toMatchObject({ cor: "var(--perigo)", visivel: false });
    const yaml = await lerArquivo(m.raiz, "agenda/agendas.yaml");
    expect(yaml).toContain("agendas:");
    expect(yaml).toContain("id: trabalho");
    expect((await m.pedir("POST", "/api/agendas/casa", { nome: "Casa" })).corpo.id).toBe("casa");
    expect((await m.pedir("PATCH", "/api/agendas/nada", { cor: "x" })).status).toBe(404);
    expect((await m.pedir("GET", "/api/estado")).corpo.agendas.map((x: { id: string }) => x.id)).toEqual(["trabalho", "casa"]);
  });
});

describe("eventos locais", () => {
  it("cria com a forma do front e devolve a forma do protótipo", async () => {
    await agendaLocal();
    const r = await m.pedir("POST", "/api/agenda/eventos", {
      nome: "Reunião",
      cal: "trabalho",
      data: "2026-12-01",
      ini: 10,
      fim: 11.5,
      onde: "Sala Ipê",
      pessoas: ["Ana", "ana", { nome: "Bruno" }],
      desc: "Pauta: Q4.",
    });
    expect(r.status).toBe(201);
    const e = r.corpo;
    expect(e).toMatchObject({
      titulo: "Reunião",
      nome: "Reunião",
      agenda: "trabalho",
      cal: "trabalho",
      cor: "var(--link)",
      data: "2026-12-01",
      ini: 10,
      fim: 11.5,
      inicio: "2026-12-01T10:00:00-03:00",
      termino: "2026-12-01T11:30:00-03:00",
      dia_todo: false,
      duracao: 90,
      onde: "Sala Ipê",
      pessoas: [{ nome: "Ana" }, { nome: "Bruno" }],
      desc: "Pauta: Q4.",
      origem: "local",
      editavel: true,
      serie: false,
      rep: null,
    });
    expect(e.id).toMatch(/^e-/);
    const n = analisarNota(await lerArquivo(m.raiz, `agenda/eventos/${e.id}.md`));
    expect(n.fm).toMatchObject({ tipo: "evento", agenda: "trabalho", inicio: "2026-12-01T10:00:00-03:00", fim: "2026-12-01T11:30:00-03:00", local: "Sala Ipê", pessoas: ["Ana", "Bruno"] });
    expect(n.corpo.trim()).toBe("Pauta: Q4.");
    expect(m.eventos.some((x) => (x.dado as { recurso: string; op: string }).recurso === "eventos")).toBe(true);
  });

  it("sem agenda, nasce a Pessoal; sem fim, ganha 1 hora; dia todo usa o fim exclusivo", async () => {
    const e = (await m.pedir("POST", "/api/agenda/eventos", { titulo: "Dentista", inicio: "2026-12-02T09:30:00-03:00" })).corpo;
    expect(e).toMatchObject({ agenda: "pessoal", ini: 9.5, fim: 10.5 });
    expect((await m.pedir("GET", "/api/agendas")).corpo).toMatchObject([{ id: "pessoal", tipo: "local" }]);
    const d = (await m.pedir("POST", "/api/agenda/eventos", { titulo: "Feriado", inicio: "2026-12-25" })).corpo;
    expect(d).toMatchObject({ dia_todo: true, data: "2026-12-25", termino: "2026-12-26", ini: null, fim: null });
  });

  it("recusa título vazio, fim antes do começo, sem horário e agenda que não existe", async () => {
    await agendaLocal();
    const base = { titulo: "X", agenda: "trabalho", data: "2026-12-01", ini: 10 };
    expect((await m.pedir("POST", "/api/agenda/eventos", { ...base, titulo: " " })).corpo.erro.mensagem).toBe("Dê um título para salvar.");
    expect((await m.pedir("POST", "/api/agenda/eventos", { ...base, fim: 9 })).corpo.erro.mensagem).toBe("O fim precisa ser depois do começo.");
    expect((await m.pedir("POST", "/api/agenda/eventos", { titulo: "X", agenda: "trabalho", data: "2026-12-01" })).corpo.erro.mensagem).toBe(
      "Um evento precisa de dia e de horário.",
    );
    expect((await m.pedir("POST", "/api/agenda/eventos", { ...base, agenda: "nada" })).status).toBe(400);
    expect((await m.pedir("GET", "/api/agenda/eventos?de=2026-01-01&ate=2030-01-01")).status).toBe(400);
  });

  it("PATCH muda campos e mantém a duração ao mover; DELETE manda para a lixeira", async () => {
    await agendaLocal();
    const e = (await m.pedir("POST", "/api/agenda/eventos", { titulo: "Call", agenda: "trabalho", data: "2026-12-01", ini: 14, fim: 15 })).corpo;
    const p = (await m.pedir("PATCH", `/api/agenda/eventos/${e.id}`, { data: "2026-12-02", ini: 16, link: "https://exemplo.com/sala" })).corpo;
    expect(p).toMatchObject({ data: "2026-12-02", ini: 16, fim: 17, link: "https://exemplo.com/sala" });
    expect(datas((await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-07")).corpo)).toEqual(["2026-12-02"]);
    const d = await m.pedir("DELETE", `/api/agenda/eventos/${e.id}`);
    expect(d.corpo).toMatchObject({ removido: true, idLixeira: expect.any(String) });
    expect(await existeArquivo(m.raiz, `agenda/eventos/${e.id}.md`)).toBe(false);
    expect((await m.pedir("GET", `/api/agenda/eventos/${e.id}`)).status).toBe(404);
  });

  it("GET expande a série na janela; expandir=0 traz a série uma vez", async () => {
    const s = await serie({ repete: { freq: "semanal", dias: ["ter", "qui"], vezes: 5 } });
    expect(s).toMatchObject({ serie: true, rep: { freq: "semana", cada: 1, dias: [1, 3], vezes: 5, ate: null } });
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-11-25&ate=2026-12-31")).corpo;
    expect(datas(l)).toEqual(["2026-12-01", "2026-12-03", "2026-12-08", "2026-12-10", "2026-12-15"]);
    expect(l[2]).toMatchObject({ id: s.id, ocorrencia: "2026-12-08", inicio: "2026-12-08T10:00:00-03:00", serie_inicio: "2026-12-01" });
    const cru = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-09&ate=2026-12-31&expandir=0")).corpo;
    expect(cru).toHaveLength(1);
    expect(cru[0]).toMatchObject({ data: "2026-12-01", ocorrencia: null });
    // diária até uma data e mensal
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Remédio", agenda: "trabalho", data: "2026-12-01", ini: 8, repete: { freq: "diaria", ate: "2026-12-03" } });
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Aluguel", agenda: "trabalho", data: "2026-12-05", ini: 9, rep: { freq: "mes", cada: 1 } });
    const l2 = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2027-02-28")).corpo.filter((x: { titulo: string }) => x.titulo !== "Inglês");
    expect(l2.map((x: { titulo: string; data: string }) => `${x.titulo} ${x.data}`)).toEqual([
      "Remédio 2026-12-01",
      "Remédio 2026-12-02",
      "Remédio 2026-12-03",
      "Aluguel 2026-12-05",
      "Aluguel 2027-01-05",
      "Aluguel 2027-02-05",
    ]);
  });
});

describe("editar uma série", () => {
  const janela = "/api/agenda/eventos?de=2026-11-30&ate=2026-12-13";

  it("todos: mover uma ocorrência move a série inteira (dias da semana andam junto)", async () => {
    const s = await serie();
    const p = await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "todos", ocorrencia: "2026-12-03", data: "2026-12-04", ini: 14, fim: 15 });
    expect(p.status).toBe(200);
    expect(p.corpo).toMatchObject({ data: "2026-12-02", ini: 14, fim: 15, rep: { dias: [2, 4] } });
    const l = (await m.pedir("GET", janela)).corpo;
    expect(datas(l)).toEqual(["2026-12-02", "2026-12-04", "2026-12-09", "2026-12-11"]);
    expect(l.every((x: { ini: number }) => x.ini === 14)).toBe(true);
    // sem ocorrência, o título muda para todas
    await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { titulo: "Inglês (B2)" });
    expect((await m.pedir("GET", janela)).corpo.every((x: { titulo: string }) => x.titulo === "Inglês (B2)")).toBe(true);
  });

  it("este: a ocorrência sai da série e vira um evento solto", async () => {
    const s = await serie();
    const p = await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "este", ocorrencia: "2026-12-08", ini: 15, fim: 16, titulo: "Inglês (reposição)" });
    expect(p.corpo).toMatchObject({ titulo: "Inglês (reposição)", data: "2026-12-08", ini: 15, serie: false, serie_de: s.id });
    expect(p.corpo.id).not.toBe(s.id);
    const l = (await m.pedir("GET", janela)).corpo;
    expect(l.map((x: { data: string; ini: number; id: string }) => [x.data, x.ini, x.id === s.id])).toEqual([
      ["2026-12-01", 10, true],
      ["2026-12-03", 10, true],
      ["2026-12-08", 15, false],
      ["2026-12-10", 10, true],
    ]);
    expect(analisarNota(await lerArquivo(m.raiz, `agenda/eventos/${s.id}.md`)).fm.excecoes).toEqual(["2026-12-08"]);
  });

  it("seguintes: a série antiga para na véspera e uma nova começa na ocorrência", async () => {
    const s = await serie();
    const p = await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "seguintes", ocorrencia: "2026-12-08", ini: 9, fim: 10 });
    expect(p.corpo).toMatchObject({ data: "2026-12-08", ini: 9, serie: true, serie_de: s.id, rep: { dias: [1, 3] } });
    const velha = (await m.pedir("GET", `/api/agenda/eventos/${s.id}`)).corpo;
    expect(velha.repete).toMatchObject({ ate: "2026-12-07" });
    const l = (await m.pedir("GET", janela)).corpo;
    expect(l.map((x: { data: string; ini: number }) => [x.data, x.ini])).toEqual([
      ["2026-12-01", 10],
      ["2026-12-03", 10],
      ["2026-12-08", 9],
      ["2026-12-10", 9],
    ]);
  });

  it("seguintes numa série com limite de vezes reparte as vezes", async () => {
    await agendaLocal();
    const s = (await m.pedir("POST", "/api/agenda/eventos", { titulo: "Fisio", agenda: "trabalho", data: "2026-12-01", ini: 7, repete: { freq: "diaria", vezes: 5 } })).corpo;
    const n = (await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "seguintes", ocorrencia: "2026-12-03", ini: 8 })).corpo;
    expect(n.repete).toMatchObject({ vezes: 3 });
    expect((await m.pedir("GET", `/api/agenda/eventos/${s.id}`)).corpo.repete).toMatchObject({ vezes: 2 });
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-31")).corpo;
    expect(l.map((x: { data: string; ini: number }) => `${x.data} ${x.ini}`)).toEqual(["2026-12-01 7", "2026-12-02 7", "2026-12-03 8", "2026-12-04 8", "2026-12-05 8"]);
  });

  it("este e seguintes exigem uma ocorrência que é da série", async () => {
    const s = await serie();
    expect((await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "este", ini: 9 })).status).toBe(400);
    expect((await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "este", ocorrencia: "2026-12-02", ini: 9 })).corpo.erro.mensagem).toBe(
      "A série não acontece nesse dia.",
    );
  });

  it("excluir só este, este e os seguintes, ou todos", async () => {
    const s = await serie();
    await m.pedir("DELETE", `/api/agenda/eventos/${s.id}?escopo=este&ocorrencia=2026-12-03`);
    expect(datas((await m.pedir("GET", janela)).corpo)).toEqual(["2026-12-01", "2026-12-08", "2026-12-10"]);
    await m.pedir("DELETE", `/api/agenda/eventos/${s.id}?escopo=seguintes&ocorrencia=2026-12-08`);
    expect(datas((await m.pedir("GET", janela)).corpo)).toEqual(["2026-12-01"]);
    const t = await m.pedir("DELETE", `/api/agenda/eventos/${s.id}?escopo=todos`);
    expect(t.corpo.removido).toBe(true);
    expect((await m.pedir("GET", janela)).corpo).toEqual([]);
  });
});

describe("conflitos", () => {
  it("acha sobreposição de eventos e de tarefas com hora, e ignora o resto", async () => {
    await agendaLocal();
    const d = somarDias(hoje(FUSO), 2);
    const ev = (titulo: string, ini: number, fim: number, extra = {}) =>
      m.pedir("POST", "/api/agenda/eventos", { titulo, agenda: "trabalho", data: d, ini, fim, ...extra });
    await ev("Workshop de produto", 14, 15.5);
    await ev("Ligar para a imobiliária", 15, 15.5);
    await ev("Café", 16, 16.5); // encosta, não sobrepõe
    await ev("Outro", 15.5, 16);
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Feriado", agenda: "trabalho", inicio: d });
    await m.pedir("POST", "/api/tarefas", { titulo: "Revisar contrato", data: d, hora: "17:00" });
    await m.pedir("POST", "/api/tarefas", { titulo: "Pagar boleto", data: d, hora: "17:15", feita: true });
    await ev("Fechamento", 17, 18);

    const c = (await m.pedir("GET", "/api/conflitos")).corpo;
    expect(c.map((x: { a: string; b: string }) => [x.a, x.b])).toEqual([
      ["Workshop de produto (14:00–15:30)", "Ligar para a imobiliária (15:00–15:30)"],
      ["Fechamento (17:00–18:00)", "Revisar contrato (17:00)"],
    ]);
    expect(c[0]).toMatchObject({ data: d, inicio: expect.stringContaining(`${d}T15:00`), itens: [{ tipo: "evento" }, { tipo: "evento" }] });
    expect(c[0].quando).toMatch(/, 15:00$/);
    expect(c[1].itens.map((x: { tipo: string }) => x.tipo).sort()).toEqual(["evento", "tarefa"]);
    expect(c[0].id).toMatch(/^c-[0-9a-f]{10}$/);
    // fora da janela, nada
    expect((await m.pedir("GET", `/api/conflitos?de=${somarDias(d, 1)}&ate=${somarDias(d, 3)}`)).corpo).toEqual([]);
    // mover um deles resolve
    const lista = (await m.pedir("GET", `/api/agenda/eventos?de=${d}&ate=${d}`)).corpo;
    const ligar = lista.find((x: { titulo: string }) => x.titulo === "Ligar para a imobiliária");
    await m.pedir("PATCH", `/api/agenda/eventos/${ligar.id}`, { ini: 19, fim: 19.5 });
    expect((await m.pedir("GET", "/api/conflitos")).corpo).toHaveLength(1);
  });

  it("uma série conflita em cada ocorrência", async () => {
    await serie();
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Dentista", agenda: "trabalho", data: "2026-12-08", ini: 10.5, fim: 11.5 });
    const c = (await m.pedir("GET", "/api/conflitos?de=2026-12-01&ate=2026-12-14")).corpo;
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ data: "2026-12-08", a: "Inglês (10:00–11:00)", b: "Dentista (10:30–11:30)" });
  });
});

describe("agenda do Google: passa pela fila de ações", () => {
  async function comEspelho() {
    await m.pedir("POST", "/api/agendas", { nome: "Google", tipo: "google", cor: "#1a73e8", externo_id: "primary" });
    const ev = { id: "g-1", agenda: "google", titulo: "Daily", inicio: "2026-12-01T09:00:00-03:00", fim: "2026-12-01T09:30:00-03:00", externo_id: "abc123", descricao: "Time." };
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", JSON.stringify({ eventos: [ev] }));
    return ev;
  }

  it("lê o espelho e mostra os eventos como do Google", async () => {
    await comEspelho();
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-02")).corpo;
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: "g-1", origem: "google", editavel: false, cor: "#1a73e8", ini: 9, fim: 9.5, desc: "Time.", caminho: null });
  });

  it("PATCH enfileira evento.mover, devolve o otimista e não escreve no espelho", async () => {
    await comEspelho();
    const antes = await lerArquivo(m.raiz, "agenda/espelho/2026-12.json");
    const r = await m.pedir("PATCH", "/api/agenda/eventos/g-1", { ini: 10, fim: 10.5 });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ id: "g-1", ini: 10, fim: 10.5, pendente: true, acao: "a1" });
    expect(acoes.fila).toHaveLength(1);
    expect(acoes.fila[0]).toMatchObject({
      op: "evento.mover",
      alvo: "g-1",
      externo_id: "abc123",
      dados: { inicio: "2026-12-01T10:00:00-03:00", fim: "2026-12-01T10:30:00-03:00", escopo: "todos" },
      antes: { inicio: "2026-12-01T09:00:00-03:00", fim: "2026-12-01T09:30:00-03:00" },
    });
    expect(await lerArquivo(m.raiz, "agenda/espelho/2026-12.json")).toBe(antes);

    await m.pedir("PATCH", "/api/agenda/eventos/g-1", { titulo: "Daily do time" });
    expect(acoes.fila[1]).toMatchObject({ op: "evento.editar", dados: { titulo: "Daily do time" }, antes: { titulo: "Daily" } });
  });

  it("POST e DELETE também vão para a fila; nada é gravado em agenda/eventos", async () => {
    await comEspelho();
    const c = await m.pedir("POST", "/api/agenda/eventos", { titulo: "Almoço", agenda: "google", data: "2026-12-02", ini: 12 });
    expect(c.status).toBe(201);
    expect(c.corpo).toMatchObject({ titulo: "Almoço", pendente: true, origem: "google" });
    expect(acoes.fila[0]).toMatchObject({ op: "evento.criar", alvo: c.corpo.id, dados: { titulo: "Almoço", agenda_externo_id: "primary" } });
    expect(await existeArquivo(m.raiz, `agenda/eventos/${c.corpo.id}.md`)).toBe(false);
    const d = await m.pedir("DELETE", "/api/agenda/eventos/g-1");
    expect(d.corpo).toMatchObject({ pendente: true, removido: true });
    expect(acoes.fila[1]).toMatchObject({ op: "evento.apagar", alvo: "g-1", externo_id: "abc123" });
  });

  it("renomear a agenda do Google enfileira agenda.editar; a cor fica só aqui", async () => {
    await comEspelho();
    const r = await m.pedir("PATCH", "/api/agendas/google", { nome: "Agenda principal", cor: "#000" });
    expect(r.corpo).toMatchObject({ nome: "Agenda principal", cor: "#000", pendente: true });
    expect(acoes.fila[0]).toMatchObject({ op: "agenda.editar", dados: { nome: "Agenda principal" } });
    await m.pedir("PATCH", "/api/agendas/google", { cor: "#111" });
    expect(acoes.fila).toHaveLength(1);
  });

  it("sem o serviço de ações: 503 com mensagem clara, e nada muda", async () => {
    await comEspelho();
    m.ctx.servicos.delete("acoes");
    const r = await m.pedir("PATCH", "/api/agenda/eventos/g-1", { ini: 11 });
    expect(r.status).toBe(503);
    expect(r.corpo.erro.codigo).toBe("acoes_indisponivel");
    expect(r.corpo.erro.mensagem).toContain("Nada foi mudado");
    expect((await m.pedir("POST", "/api/agenda/eventos", { titulo: "X", agenda: "google", data: "2026-12-02", ini: 12 })).status).toBe(503);
  });
});

describe("anexos de evento e a fatia do estado", () => {
  it("anexo de evento local vai para agenda/anexos/", async () => {
    await agendaLocal();
    const e = (await m.pedir("POST", "/api/agenda/eventos", { titulo: "Viagem", agenda: "trabalho", data: "2026-12-01", ini: 8 })).corpo;
    const { corpo, tipo } = await multipart([{ nome: "passagem.pdf", tipo: "application/pdf", conteudo: "PDF" }]);
    const r = await m.pedir("POST", `/api/agenda/eventos/${e.id}/anexos`, corpo, { "content-type": tipo });
    expect(r.status).toBe(201);
    expect(r.corpo.anexos).toEqual([`agenda/anexos/${e.id}-passagem.pdf`]);
    expect(analisarNota(await lerArquivo(m.raiz, `agenda/eventos/${e.id}.md`)).fm.anexos).toEqual([`agenda/anexos/${e.id}-passagem.pdf`]);
  });

  it("o estado traz os eventos da janela de −35 a +70 dias, sem expandir", async () => {
    await agendaLocal();
    const h = hoje(FUSO);
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Perto", agenda: "trabalho", data: somarDias(h, 3), ini: 9 });
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Longe", agenda: "trabalho", data: somarDias(h, 100), ini: 9 });
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Antigo", agenda: "trabalho", data: somarDias(h, -60), ini: 9 });
    await m.pedir("POST", "/api/agenda/eventos", { titulo: "Semanal", agenda: "trabalho", data: somarDias(h, -60), ini: 9, repete: "semana" });
    const e = (await m.pedir("GET", "/api/estado")).corpo;
    expect(e.eventos.map((x: { titulo: string }) => x.titulo).sort()).toEqual(["Perto", "Semanal"]);
  });
});

describe("espelho do Google com cada ocorrência gravada (achado no uso real, 29/11/2026)", () => {
  // o /espelhar-agenda gravou as ocorrências como o Google lista (ids `<base>_<AAAAMMDDTHHMMSSZ>`), cada uma com o
  // `repete` da série: expandir cada uma repetia o evento (a "Reunião de Conteúdo" de segunda saía três vezes)
  const ocorrencia = (data: string, extra: Record<string, unknown> = {}) => ({
    id: `g-07oar75b_${data.replaceAll("-", "")}T140000Z`,
    externo_id: `07oar75b_${data.replaceAll("-", "")}T140000Z`,
    origem: "google",
    agenda: "trabalho",
    titulo: "Reunião de Conteúdo",
    inicio: `${data}T11:00:00-03:00`,
    fim: `${data}T12:00:00-03:00`,
    repete: { freq: "semanal", intervalo: 1, dias: ["seg", "qui"] },
    rrule: null,
    ...extra,
  });

  it("cada ocorrência aparece uma vez só, sem expandir o repete de cada uma", async () => {
    const eventos = ["2026-11-23", "2026-11-26", "2026-11-30", "2026-11-30", "2026-12-03"].map((d) => ocorrencia(d));
    await escreverArquivo(m.raiz, "agenda/espelho/2026-11.json", JSON.stringify({ atualizado: "2026-11-29T23:09:00-03:00", agendas: [{ id: "trabalho", nome: "Trabalho" }], eventos }));
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-11-30&ate=2026-12-06")).corpo as Array<{ data: string; titulo: string }>;
    expect(l.map((e) => [e.data, e.titulo])).toEqual([
      ["2026-11-30", "Reunião de Conteúdo"],
      ["2026-12-03", "Reunião de Conteúdo"],
    ]);
  });

  it("apagar ou mover uma ocorrência vai para a fila como 'só esta', nunca a série inteira", async () => {
    const eventos = ["2026-11-30", "2026-12-03"].map((d) => ocorrencia(d));
    await escreverArquivo(m.raiz, "agenda/espelho/2026-11.json", JSON.stringify({ agendas: [{ id: "trabalho", nome: "Trabalho" }], eventos }));
    const id = eventos[1]!.id;
    const d = await m.pedir("DELETE", `/api/agenda/eventos/${encodeURIComponent(id)}`);
    expect(d.status).toBe(200);
    expect(acoes.fila[0]).toMatchObject({ op: "evento.apagar", alvo: id, externo_id: eventos[1]!.externo_id, dados: { escopo: "este", ocorrencia: "2026-12-03" } });
    const p = await m.pedir("PATCH", `/api/agenda/eventos/${encodeURIComponent(eventos[0]!.id)}`, { ini: 15, fim: 16 });
    expect(p.status).toBe(200);
    expect(acoes.fila[1]).toMatchObject({ op: "evento.mover", dados: { escopo: "este", ocorrencia: "2026-11-30" } });
  });

  it("um id que termina em _ e 8 dígitos que não são data não vira ocorrência", async () => {
    const serie = { ...ocorrencia("2026-11-23"), id: "g-reuniao_12345678", externo_id: "reuniao_12345678" };
    await escreverArquivo(m.raiz, "agenda/espelho/2026-11.json", JSON.stringify({ eventos: [serie] }));
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-11-30&ate=2026-12-06")).corpo as Array<{ data: string }>;
    expect(l.map((e) => e.data)).toEqual(["2026-11-30", "2026-12-03"]);
  });

  it("uma série gravada uma vez só (o formato da skill) continua expandindo", async () => {
    const serie = { ...ocorrencia("2026-11-23"), id: "g-serie1", externo_id: "serie1" };
    await escreverArquivo(m.raiz, "agenda/espelho/2026-11.json", JSON.stringify({ eventos: [serie] }));
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-11-30&ate=2026-12-06")).corpo as Array<{ data: string }>;
    expect(l.map((e) => e.data)).toEqual(["2026-11-30", "2026-12-03"]);
  });
});
