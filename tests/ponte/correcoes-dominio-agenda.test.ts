import { utimes } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { acoesDeTeste, escreverArquivo, existeArquivo, lerArquivo, montar, type Montado } from "./dominio-dubles.ts";

/** Correções da revisão independente (28/11): agenda. */

let m: Montado;
let acoes: ReturnType<typeof acoesDeTeste>;
beforeEach(async () => {
  acoes = acoesDeTeste();
  m = await montar({ acoes });
});
afterEach(async () => {
  await m.fechar();
});

/** Um espelho como o `/espelhar-agenda` grava: com as agendas do Google, que ninguém põe em `agendas.yaml`. */
function espelho(mes: string, eventos: unknown[], atualizado = `${mes}-01T07:00:00-03:00`) {
  return JSON.stringify({ tipo: "espelho-agenda", mes, atualizado, agendas: [{ id: "primary", nome: "Pessoal", cor: "#1a73e8" }], eventos });
}
const daily = {
  id: "g-daily",
  externo_id: "daily",
  origem: "google",
  agenda: "primary",
  titulo: "Daily",
  inicio: "2026-11-30T09:00:00-03:00",
  fim: "2026-11-30T09:15:00-03:00",
  dia_todo: false,
  repete: { freq: "semanal", intervalo: 1, dias: ["seg", "ter", "qua", "qui", "sex"] },
  rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  descricao: "Pauta do time, com o link secreto da sala.",
};

describe("item 1: evento do espelho do Google nunca é editado como local", () => {
  const ev = { id: "g-1", externo_id: "abc", origem: "google", agenda: "primary", titulo: "Dentista", inicio: "2026-12-02T10:00:00-03:00", fim: "2026-12-02T11:00:00-03:00", dia_todo: false };

  it("PATCH num evento do espelho vai para a fila e não cria agenda/eventos/<id>.md", async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", espelho("2026-12", [ev]));
    const r = await m.pedir("PATCH", "/api/agenda/eventos/g-1", { ini: 11, fim: 12 });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ id: "g-1", pendente: true, origem: "google", editavel: false });
    expect(acoes.fila).toHaveLength(1);
    expect(acoes.fila[0]).toMatchObject({ op: "evento.mover", alvo: "g-1", externo_id: "abc" });
    expect(await existeArquivo(m.raiz, "agenda/eventos/g-1.md")).toBe(false);
    // o espelho continua aparecendo
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-03")).corpo;
    expect(l.map((x: { id: string; caminho: string | null }) => [x.id, x.caminho])).toEqual([["g-1", null]]);
  });

  it("as agendas vistas no espelho entram na lista de agendas como do Google", async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", espelho("2026-12", [ev]));
    const ags = (await m.pedir("GET", "/api/agendas")).corpo;
    expect(ags).toContainEqual(expect.objectContaining({ id: "primary", nome: "Pessoal", tipo: "google", cor: "#1a73e8" }));
    // criar na agenda do espelho também passa pela fila
    const c = await m.pedir("POST", "/api/agenda/eventos", { titulo: "Almoço", agenda: "primary", data: "2026-12-03", ini: 12 });
    expect(c.status).toBe(201);
    expect(c.corpo).toMatchObject({ pendente: true });
    expect(await existeArquivo(m.raiz, `agenda/eventos/${c.corpo.id}.md`)).toBe(false);
  });

  it("um evento com origem google sem agenda conhecida também vai para a fila (DELETE e anexos)", async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", JSON.stringify({ eventos: [{ ...ev, agenda: "outra" }] }));
    const d = await m.pedir("DELETE", "/api/agenda/eventos/g-1");
    expect(d.status).toBe(200);
    expect(d.corpo).toMatchObject({ pendente: true });
    expect(acoes.fila[0]).toMatchObject({ op: "evento.apagar", alvo: "g-1" });
    const p = await m.pedir("PATCH", "/api/agenda/eventos/g-1", { titulo: "Outro" });
    expect(p.corpo).toMatchObject({ pendente: true });
    expect(await existeArquivo(m.raiz, "agenda/eventos/g-1.md")).toBe(false);
  });
});

describe("item 2: a mesma série em dois arquivos de mês do espelho", () => {
  it("aparece uma vez (a do arquivo mais novo) e /api/conflitos não acusa o evento contra ele mesmo", async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-11.json", espelho("2026-11", [daily], "2026-11-20T07:00:00-03:00"));
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", espelho("2026-12", [{ ...daily, titulo: "Daily do time" }], "2026-11-28T07:00:00-03:00"));
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-01")).corpo;
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: "g-daily", titulo: "Daily do time" });
    expect((await m.pedir("GET", "/api/agenda/eventos?de=2026-11-30&ate=2026-12-04&expandir=false")).corpo).toHaveLength(1);
    expect((await m.pedir("GET", "/api/conflitos?de=2026-11-30&ate=2026-12-04")).corpo).toEqual([]);
  });

  it("sem `atualizado`, vale o arquivo modificado por último", async () => {
    const semData = (mes: string, titulo: string) => JSON.stringify({ eventos: [{ ...daily, titulo }], mes });
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", semData("2026-12", "Antiga"));
    await escreverArquivo(m.raiz, "agenda/espelho/2026-11.json", semData("2026-11", "Nova"));
    const velho = new Date("2026-11-01T00:00:00Z");
    await utimes(join(m.raiz, "agenda/espelho/2026-12.json"), velho, velho);
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-01")).corpo;
    expect(l.map((x: { titulo: string }) => x.titulo)).toEqual(["Nova"]);
  });
});

describe("cada arquivo do espelho vale para o seu mês (uso real, 30/11: tudo aparecia duas vezes)", () => {
  // novembro e dezembro gravados ocorrência a ocorrência; outubro (gravado depois) com a série inteira
  const planning = { id: "g-plan", externo_id: "plan", origem: "google", agenda: "primary", titulo: "Planning", dia_todo: false, repete: { freq: "semanal", intervalo: 1, dias: ["seg"] }, rrule: null };
  const em = (dia: string) => ({ ...planning, id: `g-plan_${dia.replace(/-/g, "")}T120000Z`, externo_id: `plan_${dia.replace(/-/g, "")}T120000Z`, inicio: `${dia}T09:00:00-03:00`, fim: `${dia}T10:00:00-03:00` });
  beforeEach(async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-11.json", espelho("2026-11", [em("2026-11-23"), em("2026-11-30")], "2026-11-29T21:30:00-03:00"));
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", espelho("2026-12", [em("2026-12-07")], "2026-11-29T21:30:00-03:00"));
    await escreverArquivo(m.raiz, "agenda/espelho/2026-10.json", espelho("2026-10", [{ ...planning, inicio: "2026-10-26T09:00:00-03:00", fim: "2026-10-26T10:00:00-03:00" }], "2026-11-30T12:00:00-03:00"));
  });

  it("a série de outubro não repete por cima de novembro e dezembro", async () => {
    const semana = (await m.pedir("GET", "/api/agenda/eventos?de=2026-11-30&ate=2026-12-06")).corpo as Array<{ inicio: string }>;
    expect(semana.map((e) => e.inicio)).toEqual(["2026-11-30T09:00:00-03:00"]);
    // dezembro só lista o dia 7: o 14 não vem da série (ela saiu de lá)
    const dez = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-31")).corpo as Array<{ inicio: string }>;
    expect(dez.map((e) => e.inicio)).toEqual(["2026-12-07T09:00:00-03:00"]);
    expect((await m.pedir("GET", "/api/conflitos?de=2026-11-30&ate=2026-12-06")).corpo).toEqual([]);
  });

  it("em outubro e nos meses sem arquivo, a série continua repetindo", async () => {
    const out = (await m.pedir("GET", "/api/agenda/eventos?de=2026-10-26&ate=2026-10-31")).corpo as Array<{ inicio: string }>;
    expect(out.map((e) => e.inicio.slice(0, 10))).toEqual(["2026-10-26"]);
    const jan = (await m.pedir("GET", "/api/agenda/eventos?de=2027-01-01&ate=2027-01-10")).corpo as Array<{ inicio: string }>;
    expect(jan.map((e) => e.inicio.slice(0, 10))).toEqual(["2027-01-04"]);
  });
});

describe("o link da chamada do Google (uso real, 30/11: nenhum evento mostrava o Meet)", () => {
  const base = { origem: "google", agenda: "primary", titulo: "Abertura", inicio: "2026-11-30T09:00:00-03:00", fim: "2026-11-30T09:30:00-03:00", dia_todo: false };
  it("vem do `conferenceUrl`, do `hangoutLink` ou do `conferenceData`; o `location` vira local; o `link` gravado vence", async () => {
    await escreverArquivo(
      m.raiz,
      "agenda/espelho/2026-11.json",
      espelho("2026-11", [
        { ...base, id: "g-a", conferenceUrl: "https://meet.google.com/aaa-bbbb-ccc", location: "Sala 2" },
        { ...base, id: "g-b", hangoutLink: "https://meet.google.com/bbb-cccc-ddd" },
        { ...base, id: "g-c", conferenceData: { solutionName: "Zoom", entryPoints: [{ entryPointType: "phone", uri: "tel:+551100" }, { entryPointType: "video", uri: "https://zoom.us/j/1" }] } },
        { ...base, id: "g-d", link: "https://meet.google.com/ddd", conferenceUrl: "https://meet.google.com/outro" },
        { ...base, id: "g-e", link: null, conferenceUrl: "javascript:alert(1)" },
      ]),
    );
    const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-11-30&ate=2026-11-30")).corpo as Array<Record<string, unknown>>;
    const por = Object.fromEntries(l.map((e) => [e.id, e]));
    expect(por["g-a"]).toMatchObject({ link: "https://meet.google.com/aaa-bbbb-ccc", local: "Sala 2" });
    expect(por["g-b"]!.link).toBe("https://meet.google.com/bbb-cccc-ddd");
    expect(por["g-c"]!.link).toBe("https://zoom.us/j/1");
    expect(por["g-d"]!.link).toBe("https://meet.google.com/ddd");
    expect(por["g-e"]!.link).toBeNull();
    expect(por["g-a"]).not.toHaveProperty("conferenceUrl");
  });
});

describe("item 8: série do Google com 'todos', arrastando uma ocorrência", () => {
  it("move a série pelo deslocamento, sem trazer o começo da série para a ocorrência", async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", espelho("2026-12", [{ ...daily, repete: { freq: "semanal", intervalo: 1, dias: ["qua"] }, rrule: null, inicio: "2026-12-02T09:00:00-03:00", fim: "2026-12-02T09:15:00-03:00" }]));
    // arrasta a ocorrência de 16/12 (quarta) para 17/12 (quinta), às 10:00
    const r = await m.pedir("PATCH", "/api/agenda/eventos/g-daily", { escopo: "todos", ocorrencia: "2026-12-16", data: "2026-12-17", ini: 10 });
    expect(r.status).toBe(200);
    const a = acoes.fila[0]!;
    expect(a.dados).toMatchObject({ inicio: "2026-12-03T10:00:00-03:00", escopo: "todos" });
    expect((a.dados.repete as { dias: string[] }).dias).toEqual(["qui"]);
    expect(a.dados.inicio).not.toContain("2026-12-17");
  });

  it("editar só o título de uma série a partir de uma ocorrência não mexe no começo", async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", espelho("2026-12", [daily]));
    await m.pedir("PATCH", "/api/agenda/eventos/g-daily", { escopo: "todos", ocorrencia: "2026-12-09", titulo: "Daily nova" });
    expect(acoes.fila[0]!.dados).not.toHaveProperty("inicio");
    expect(acoes.fila[0]!.dados).toMatchObject({ titulo: "Daily nova" });
  });
});

describe("item 20: apagar uma série local leva junto as ocorrências destacadas", () => {
  async function serie() {
    await m.pedir("POST", "/api/agendas", { nome: "Trabalho", cor: "var(--link)" });
    return (await m.pedir("POST", "/api/agenda/eventos", { titulo: "Inglês", agenda: "trabalho", data: "2026-12-01", ini: 10, fim: 11, repete: { freq: "semanal", dias: [1] } })).corpo;
  }

  it("apagar 'todos' tira também o evento solto que nasceu de 'só este'", async () => {
    const s = await serie();
    const solto = (await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "este", ocorrencia: "2026-12-08", ini: 14, fim: 15 })).corpo;
    expect(solto.serie_de).toBe(s.id);
    expect(await existeArquivo(m.raiz, `agenda/eventos/${solto.id}.md`)).toBe(true);
    const d = await m.pedir("DELETE", `/api/agenda/eventos/${s.id}?escopo=todos`);
    expect(d.status).toBe(200);
    expect(await existeArquivo(m.raiz, `agenda/eventos/${s.id}.md`)).toBe(false);
    expect(await existeArquivo(m.raiz, `agenda/eventos/${solto.id}.md`)).toBe(false);
    expect((await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-31")).corpo).toEqual([]);
    const mudancas = m.eventos.map((e) => e.dado as { recurso?: string; op?: string; id?: string });
    expect(mudancas.some((e) => e.recurso === "eventos" && e.op === "removeu" && e.id === solto.id)).toBe(true);
  });

  it("apagar 'este e os seguintes' tira os destacados dali em diante e deixa os de antes", async () => {
    const s = await serie();
    const antes = (await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "este", ocorrencia: "2026-12-08", ini: 14, fim: 15 })).corpo;
    const depois = (await m.pedir("PATCH", `/api/agenda/eventos/${s.id}`, { escopo: "este", ocorrencia: "2026-12-22", ini: 14, fim: 15 })).corpo;
    await m.pedir("DELETE", `/api/agenda/eventos/${s.id}?escopo=seguintes&ocorrencia=2026-12-15`);
    expect(await existeArquivo(m.raiz, `agenda/eventos/${antes.id}.md`)).toBe(true);
    expect(await existeArquivo(m.raiz, `agenda/eventos/${depois.id}.md`)).toBe(false);
    expect(analisarNota(await lerArquivo(m.raiz, `agenda/eventos/${s.id}.md`)).fm.repete).toMatchObject({ ate: "2026-12-14" });
  });
});

describe("uso real de 30/11: mexer num evento de outra agenda do Google leva a agenda junto", () => {
  // sem a agenda, o conector procura só na principal e responde "não encontrado" (excluir na tela um evento de Trabalho)
  const TRABALHO = "c_trabalho@group.calendar.google.com";
  const arquivo = JSON.stringify({
    tipo: "espelho-agenda",
    mes: "2026-12",
    atualizado: "2026-12-01T07:00:00-03:00",
    agendas: [
      { id: "eu@exemplo.com", nome: "Pessoal" },
      { id: TRABALHO, nome: "Trabalho" },
      { id: "google-demo", nome: "Demo", externo_id: "primary" },
    ],
    eventos: [
      { id: "g-t1", externo_id: "t1", origem: "google", agenda: TRABALHO, titulo: "Gravar Curso", inicio: "2026-12-02T15:00:00-03:00", fim: "2026-12-02T16:00:00-03:00", dia_todo: false },
      { id: "g-d1", externo_id: "d1", origem: "google", agenda: "google-demo", titulo: "Demo", inicio: "2026-12-03T15:00:00-03:00", fim: "2026-12-03T16:00:00-03:00", dia_todo: false },
    ],
  });

  it("apagar, mover e editar mandam a agenda em que o evento está (o calendarId)", async () => {
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", arquivo);
    expect((await m.pedir("DELETE", "/api/agenda/eventos/g-t1")).status).toBe(200);
    expect(acoes.fila.at(-1)).toMatchObject({ op: "evento.apagar", externo_id: "t1", dados: { agenda_externo_id: TRABALHO } });
    await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", arquivo);
    await m.pedir("PATCH", "/api/agenda/eventos/g-t1", { ini: 16, fim: 17 });
    expect(acoes.fila.at(-1)).toMatchObject({ op: "evento.mover", dados: { agenda_externo_id: TRABALHO } });
    await m.pedir("PATCH", "/api/agenda/eventos/g-t1", { titulo: "Gravar Curso 2" });
    expect(acoes.fila.at(-1)).toMatchObject({ op: "evento.editar", dados: { agenda_externo_id: TRABALHO, titulo: "Gravar Curso 2" } });
    // a agenda com outro id no Google: vai o de lá
    await m.pedir("DELETE", "/api/agenda/eventos/g-d1");
    expect(acoes.fila.at(-1)).toMatchObject({ op: "evento.apagar", dados: { agenda_externo_id: "primary" } });
  });
});
