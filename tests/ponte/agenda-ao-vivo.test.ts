import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aplicarNoEspelho, escritaNaAgenda, mudancaNaAgenda, type ArquivoDoMes } from "../../ponte/src/integracoes/espelho-agenda.ts";
import { ObservadorDaAgenda } from "../../ponte/src/motor/claude/agenda-ao-vivo.ts";
import { AGENDA, ponteDeTeste, type PonteDeTeste } from "./_integracoes.ts";
import { PedidoDeExecucao } from "../../ponte/src/contrato/execucao.ts";

// Uso real de 30/11/2026: o chat passou a Reunião de Conteúdo das 11h para as 13h30 no Google, e a Agenda do LifeOS
// continuou mostrando 11h (o espelho só se atualizava a cada 15 min ou no botão).

const FUSO = "America/Sao_Paulo";
const CAL = "mcp__claude_ai_Google_Calendar__";
const PRINCIPAL = "pessoa@exemplo.com";
const REUNIOES = "c_reunioes@group.calendar.google.com";
const OCORRENCIA = "07oar75bklqjd44c401fsvi58u_20261130T140000Z";

/** A resposta do `update_event` como o conector devolve (horário em UTC, sem a agenda). */
const respostaDoUpdate = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: OCORRENCIA,
    summary: "Reunião de Conteúdo",
    status: "confirmed",
    start: { dateTime: "2026-11-30T16:30:00Z", timeZone: FUSO },
    end: { dateTime: "2026-11-30T17:30:00Z", timeZone: FUSO },
    conferenceUrl: "https://meet.google.com/hxu-qepv-ysc",
    recurringEventId: "07oar75bklqjd44c401fsvi58u",
    originalStartTime: { dateTime: "2026-11-30T14:00:00Z" },
    ...extra,
  });

const evento = (id: string, inicio: string, fim: string, agenda = PRINCIPAL, extra: Record<string, unknown> = {}) => ({
  id: `g-${id}`,
  externo_id: id,
  origem: "google",
  agenda,
  titulo: id,
  inicio,
  fim,
  dia_todo: false,
  repete: null,
  rrule: null,
  local: null,
  link: null,
  ...extra,
});

const mes = (m: string, eventos: Array<Record<string, unknown>>): ArquivoDoMes => ({
  tipo: "espelho-agenda",
  mes: m,
  atualizado: "2026-11-30T10:00:00.000Z",
  agendas: [
    { id: PRINCIPAL, nome: PRINCIPAL },
    { id: REUNIOES, nome: "Reuniões" },
  ],
  principal: PRINCIPAL,
  eventos,
});

describe("o que é escrita na agenda", () => {
  it("separa leitura, gravar, apagar e o resto", () => {
    for (const f of ["list_events", "list_calendars", "get_event", "search_events", "suggest_time", "find_free_time"]) expect(escritaNaAgenda(CAL + f)).toBeNull();
    for (const f of ["create_event", "update_event", "patch_event", "move_event"]) expect(escritaNaAgenda(CAL + f)).toBe("gravar");
    expect(escritaNaAgenda(CAL + "delete_event")).toBe("apagar");
    expect(escritaNaAgenda(CAL + "respond_to_event")).toBe("outra");
    expect(escritaNaAgenda("mcp__claude_ai_Gmail__create_draft")).toBeNull();
    expect(escritaNaAgenda("mcp__lifeos__espelho_agenda_gravar")).toBeNull();
  });

  it("lê a resposta do Google: o evento, a série inteira, um erro", () => {
    const m = mudancaNaAgenda(CAL + "update_event", { eventId: OCORRENCIA, startTime: "2026-11-30T13:30:00" }, respostaDoUpdate());
    expect(m).toMatchObject({ op: "gravar", agenda: null, evento: { id: OCORRENCIA } });
    // em blocos, como o tool_result traz
    expect(mudancaNaAgenda(CAL + "update_event", {}, [{ type: "text", text: respostaDoUpdate() }])).toMatchObject({ op: "gravar" });
    // a série inteira: só uma cópia nova traz as ocorrências
    expect(mudancaNaAgenda(CAL + "update_event", {}, respostaDoUpdate({ id: "serie", recurrence: ["RRULE:FREQ=WEEKLY"] }))).toEqual({ op: "conferir" });
    expect(mudancaNaAgenda(CAL + "update_event", {}, "Error: event not found")).toEqual({ op: "conferir" });
    expect(mudancaNaAgenda(CAL + "delete_event", { eventId: "abc", calendarId: REUNIOES }, "")).toEqual({ op: "apagar", externo: "abc", agenda: REUNIOES });
    expect(mudancaNaAgenda(CAL + "delete_event", { eventId: "abc" }, "Error: forbidden")).toEqual({ op: "conferir" });
    expect(mudancaNaAgenda(CAL + "respond_to_event", { eventId: "abc" }, "{}")).toEqual({ op: "conferir" });
    expect(mudancaNaAgenda(CAL + "list_events", {}, "{}")).toBeNull();
  });
});

describe("aplicar no espelho", () => {
  const agora = "2026-11-30T15:00:00.000Z";

  it("move o evento na mesma agenda, com o link, e o resto fica", () => {
    const antes = new Map([["2026-11", mes("2026-11", [evento(OCORRENCIA, "2026-11-30T11:00:00-03:00", "2026-11-30T12:00:00-03:00", REUNIOES), evento("outro", "2026-11-30T09:00:00-03:00", "2026-11-30T10:00:00-03:00")])]]);
    const m = mudancaNaAgenda(CAL + "update_event", { eventId: OCORRENCIA }, respostaDoUpdate())!;
    const r = aplicarNoEspelho(antes, m as never, agora, FUSO);
    const nov = r.get("2026-11")!;
    expect(nov.atualizado).toBe(agora);
    expect(nov.eventos.map((e) => e.id)).toEqual(["g-outro", `g-${OCORRENCIA}`]);
    expect(nov.eventos[1]).toMatchObject({ agenda: REUNIOES, inicio: "2026-11-30T16:30:00Z", link: "https://meet.google.com/hxu-qepv-ysc", serie_google: "07oar75bklqjd44c401fsvi58u" });
  });

  it("muda de mês: sai de um arquivo e entra no outro (criado, se não havia)", () => {
    const antes = new Map<string, ArquivoDoMes | null>([["2026-11", mes("2026-11", [evento("x", "2026-11-30T11:00:00-03:00", "2026-11-30T12:00:00-03:00")])]]);
    const g = { id: "x", summary: "x", start: { dateTime: "2027-01-05T10:00:00-03:00" }, end: { dateTime: "2027-01-05T11:00:00-03:00" } };
    const r = aplicarNoEspelho(antes, { op: "gravar", evento: g, agenda: null }, agora, FUSO);
    expect(r.get("2026-11")!.eventos).toEqual([]);
    expect(r.get("2027-01")).toMatchObject({ mes: "2027-01", principal: PRINCIPAL, agendas: [{ id: PRINCIPAL }, { id: REUNIOES }] });
    expect(r.get("2027-01")!.eventos.map((e) => e.id)).toEqual(["g-x"]);
  });

  it("criado sem agenda vai para a principal; com agenda, para ela", () => {
    const antes = new Map([["2026-12", mes("2026-12", [])]]);
    const g = { id: "novo", summary: "Dentista", start: { dateTime: "2026-12-02T15:00:00-03:00" }, end: { dateTime: "2026-12-02T16:00:00-03:00" } };
    expect(aplicarNoEspelho(antes, { op: "gravar", evento: g, agenda: null }, agora, FUSO).get("2026-12")!.eventos[0]).toMatchObject({ agenda: PRINCIPAL, titulo: "Dentista" });
    expect(aplicarNoEspelho(antes, { op: "gravar", evento: g, agenda: "primary" }, agora, FUSO).get("2026-12")!.eventos[0]).toMatchObject({ agenda: PRINCIPAL });
    expect(aplicarNoEspelho(antes, { op: "gravar", evento: g, agenda: REUNIOES }, agora, FUSO).get("2026-12")!.eventos[0]).toMatchObject({ agenda: REUNIOES });
  });

  it("apagar tira o evento; apagar a série tira as ocorrências; cancelado no Google também sai", () => {
    const antes = new Map([
      [
        "2026-12",
        mes("2026-12", [
          evento("s_20261201T120000Z", "2026-12-01T09:00:00-03:00", "2026-12-01T10:00:00-03:00", PRINCIPAL, { serie_google: "s" }),
          evento("s_20261208T120000Z", "2026-12-08T09:00:00-03:00", "2026-12-08T10:00:00-03:00", PRINCIPAL, { serie_google: "s" }),
          evento("solto", "2026-12-03T09:00:00-03:00", "2026-12-03T10:00:00-03:00"),
        ]),
      ],
    ]);
    expect(aplicarNoEspelho(antes, { op: "apagar", externo: "solto", agenda: null }, agora, FUSO).get("2026-12")!.eventos).toHaveLength(2);
    expect(aplicarNoEspelho(antes, { op: "apagar", externo: "s", agenda: null }, agora, FUSO).get("2026-12")!.eventos.map((e) => e.id)).toEqual(["g-solto"]);
    const cancelado = { id: "solto", status: "cancelled", start: { dateTime: "2026-12-03T09:00:00-03:00" } };
    expect(aplicarNoEspelho(antes, { op: "gravar", evento: cancelado, agenda: null }, agora, FUSO).get("2026-12")!.eventos).toHaveLength(2);
    // nada a mudar: nenhum arquivo
    expect(aplicarNoEspelho(antes, { op: "apagar", externo: "nao-existe", agenda: null }, agora, FUSO).size).toBe(0);
  });
});

describe("o observador das mensagens do Agent SDK", () => {
  it("leva ao espelho só as escritas na agenda que deram certo", async () => {
    const vistas: unknown[][] = [];
    const o = new ObservadorDaAgenda(async (...a) => vistas.push(a));
    const assistente = (blocos: unknown[]) => ({ type: "assistant", message: { content: blocos } });
    const usuario = (blocos: unknown[]) => ({ type: "user", message: { content: blocos } });
    await o.mensagem(
      assistente([
        { type: "tool_use", id: "a", name: CAL + "update_event", input: { eventId: OCORRENCIA } },
        { type: "tool_use", id: "b", name: CAL + "list_events", input: {} },
        { type: "tool_use", id: "c", name: CAL + "delete_event", input: { eventId: "z" } },
      ]),
    );
    await o.mensagem(
      usuario([
        { type: "tool_result", tool_use_id: "a", content: respostaDoUpdate() },
        { type: "tool_result", tool_use_id: "b", content: "{}" },
        { type: "tool_result", tool_use_id: "c", content: "negado", is_error: true },
      ]),
    );
    expect(vistas).toEqual([[CAL + "update_event", { eventId: OCORRENCIA }, respostaDoUpdate()]]);
    // um erro do espelho não derruba a execução
    const quebrado = new ObservadorDaAgenda(async () => {
      throw new Error("disco cheio");
    });
    await quebrado.mensagem(assistente([{ type: "tool_use", id: "a", name: CAL + "create_event", input: {} }]));
    await expect(quebrado.mensagem(usuario([{ type: "tool_result", tool_use_id: "a", content: "{}" }]))).resolves.toBeUndefined();
  });
});

describe("a Agenda do LifeOS reflete o que o Claude mudou no Google", () => {
  let p: PonteDeTeste;
  beforeEach(async () => {
    p = await ponteDeTeste();
    p.conectar(AGENDA);
    p.gravar("agenda/espelho/2026-11.json", mes("2026-11", [evento(OCORRENCIA, "2026-11-30T11:00:00-03:00", "2026-11-30T12:00:00-03:00", REUNIOES, { titulo: "Reunião de Conteúdo" })]));
  });
  afterEach(async () => {
    await p.fechar();
  });

  const conteudo = async () => {
    const l = (await p.pedir("GET", "/api/agenda/eventos?de=2026-11-30&ate=2026-11-30")).corpo as Array<Record<string, unknown>>;
    return l.find((e) => e.titulo === "Reunião de Conteúdo");
  };

  it("na hora: o evento muda de horário, a tela recarrega; quando o chat acaba, uma cópia nova confere (mesmo dentro do intervalo)", async () => {
    // uma cópia acabou de rodar: o intervalo de 15 min não pode segurar a conferência
    await p.pedir("POST", "/api/espelho/agenda/atualizar", { motivo: "manual" });
    await p.execucoes.abertas[0]!.terminar("feito");
    const chat = p.execucoes.abrir(PedidoDeExecucao.parse({ pedido: "passa a reunião de conteúdo para 13:30" }));
    expect(await conteudo()).toMatchObject({ data: "2026-11-30", ini: 11, fim: 12 });

    p.eventos.length = 0;
    expect(await p.it.espelhos.refletirNaAgenda(CAL + "update_event", { eventId: OCORRENCIA }, respostaDoUpdate(), chat.id)).toBe(true);
    expect(await conteudo()).toMatchObject({ data: "2026-11-30", ini: 13.5, fim: 14.5, agenda: REUNIOES, link: "https://meet.google.com/hxu-qepv-ysc" });
    expect(p.eventos.some((e) => (e.dado as any)?.recurso === "espelho-agenda" && (e.dado as any)?.op === "recarregar")).toBe(true);

    expect(p.execucoes.abertas).toHaveLength(2);
    await p.execucoes.abertas[1]!.terminar("feito");
    await new Promise((r) => setTimeout(r, 10));
    expect(p.execucoes.abertas).toHaveLength(3);
    expect(p.execucoes.abertas[2]!.pedido.pedido).toBe('/espelhar-agenda {"de":"2026-10-22","ate":"2027-02-04"}'); // a janela da tela: 35 dias para trás, 70 para a frente
  });

  it("uma cópia que já rodava (pode ter lido o Google antes) ganha outra depois; várias mudanças, uma conferência", async () => {
    const chat = p.execucoes.abrir(PedidoDeExecucao.parse({ pedido: "mexe na agenda" }));
    await p.it.espelhos.refletirNaAgenda(CAL + "update_event", {}, respostaDoUpdate(), chat.id);
    await p.it.espelhos.refletirNaAgenda(CAL + "delete_event", { eventId: "outro" }, "", chat.id);
    await p.pedir("POST", "/api/espelho/agenda/atualizar", { motivo: "manual" }); // a tela pediu uma cópia no meio
    expect(p.execucoes.abertas.map((a) => a.pedido.pedido)).toEqual(["mexe na agenda", "/espelhar-agenda"]);
    await p.execucoes.abertas[0]!.terminar("feito"); // o chat acaba com a cópia rodando
    await new Promise((r) => setTimeout(r, 10));
    expect(p.execucoes.abertas).toHaveLength(2);
    await p.execucoes.abertas[1]!.terminar("feito");
    await new Promise((r) => setTimeout(r, 10));
    expect(p.execucoes.abertas.map((a) => a.pedido.pedido)).toEqual(["mexe na agenda", "/espelhar-agenda", '/espelhar-agenda {"de":"2026-10-22","ate":"2027-02-04"}']);
  });

  it("uma série inteira ou um convite respondido não mexe no arquivo agora, mas confere no fim", async () => {
    const chat = p.execucoes.abrir(PedidoDeExecucao.parse({ pedido: "aceita o convite" }));
    expect(await p.it.espelhos.refletirNaAgenda(CAL + "respond_to_event", { eventId: "x" }, "{}", chat.id)).toBe(false);
    expect(await p.it.espelhos.refletirNaAgenda(CAL + "list_events", {}, "{}", chat.id)).toBe(false);
    await p.execucoes.abertas[0]!.terminar("feito");
    await new Promise((r) => setTimeout(r, 10));
    expect(p.execucoes.abertas.map((a) => a.pedido.pedido)).toEqual(["aceita o convite", '/espelhar-agenda {"de":"2026-10-22","ate":"2027-02-04"}']);
  });
});

describe("revisão de 30/11: a escrita ao vivo e a cópia não se desfazem", () => {
  let p: PonteDeTeste;
  beforeEach(async () => {
    p = await ponteDeTeste();
    p.conectar(AGENDA);
  });
  afterEach(async () => {
    await p.fechar();
  });
  const ler = (m: string) => JSON.parse(readFileSync(join(p.cofre, `agenda/espelho/${m}.json`), "utf8")) as ArquivoDoMes;

  it("uma cópia que leu o Google antes da mudança grava o velho, e a mudança ao vivo volta por cima", async () => {
    p.gravar("agenda/espelho/2026-11.json", mes("2026-11", [evento(OCORRENCIA, "2026-11-30T11:00:00-03:00", "2026-11-30T12:00:00-03:00", REUNIOES)]));
    const comecoDaCopia = Date.now() - 1000;
    const chat = p.execucoes.abrir(PedidoDeExecucao.parse({ pedido: "move" }));
    await p.it.espelhos.refletirNaAgenda(CAL + "update_event", {}, respostaDoUpdate(), chat.id);
    expect(ler("2026-11").eventos[0]).toMatchObject({ inicio: "2026-11-30T16:30:00Z" });
    // a cópia grava o que leu (11h), na fila, e reaplica o que veio depois do começo dela
    await p.it.espelhos.naFilaDaAgenda(async () => {
      p.gravar("agenda/espelho/2026-11.json", mes("2026-11", [evento(OCORRENCIA, "2026-11-30T11:00:00-03:00", "2026-11-30T12:00:00-03:00", REUNIOES)]));
      await p.it.espelhos.reaplicarAoVivo(comecoDaCopia, { tipo: "voce" });
    });
    expect(ler("2026-11").eventos).toHaveLength(1);
    expect(ler("2026-11").eventos[0]).toMatchObject({ inicio: "2026-11-30T16:30:00Z" });
    // uma cópia que começou depois da mudança já leu o Google novo: nada a reaplicar
    expect(await p.it.espelhos.reaplicarAoVivo(Date.now() + 1000, { tipo: "voce" })).toBe(false);
  });

  it("três escritas seguidas no mesmo mês: nenhuma desfaz a outra", async () => {
    p.gravar("agenda/espelho/2026-12.json", mes("2026-12", []));
    const chat = p.execucoes.abrir(PedidoDeExecucao.parse({ pedido: "cria três" }));
    const criar = (id: string, h: string) =>
      JSON.stringify({ id, summary: id, start: { dateTime: `2026-12-02T${h}:00:00-03:00` }, end: { dateTime: `2026-12-02T${h}:30:00-03:00` } });
    await Promise.all(["10", "11", "12"].map((h) => p.it.espelhos.refletirNaAgenda(CAL + "create_event", {}, criar(`e${h}`, h), chat.id)));
    expect(ler("2026-12").eventos.map((e) => e.id)).toEqual(["g-e10", "g-e11", "g-e12"]);
  });

  it("a conferência estende a janela até um dia mexido longe", async () => {
    p.gravar("agenda/espelho/2026-11.json", mes("2026-11", []));
    const chat = p.execucoes.abrir(PedidoDeExecucao.parse({ pedido: "marca em março" }));
    const g = JSON.stringify({ id: "m", summary: "m", start: { dateTime: "2027-03-10T10:00:00-03:00" }, end: { dateTime: "2027-03-10T11:00:00-03:00" } });
    await p.it.espelhos.refletirNaAgenda(CAL + "create_event", {}, g, chat.id);
    await p.execucoes.abertas[0]!.terminar("feito");
    await new Promise((r) => setTimeout(r, 10));
    expect(p.execucoes.abertas[1]!.pedido.pedido).toBe('/espelhar-agenda {"de":"2026-10-22","ate":"2027-03-11"}');
  });
});

describe("revisão de 30/11: regravar um mês não ressuscita uma cópia velha", () => {
  it("o evento que outro mês tem mais novo sai do mês regravado", () => {
    const velho = { ...mes("2027-02", [evento("x", "2027-02-03T10:00:00-03:00", "2027-02-03T11:00:00-03:00")]), atualizado: "2026-11-01T00:00:00.000Z" };
    const novo = { ...mes("2026-12", [evento("x", "2026-12-05T10:00:00-03:00", "2026-12-05T11:00:00-03:00")]), atualizado: "2026-11-30T00:00:00.000Z" };
    const antes = new Map<string, ArquivoDoMes | null>([["2027-02", velho], ["2026-12", novo]]);
    const y = { id: "y", summary: "y", start: { dateTime: "2027-02-10T10:00:00-03:00" }, end: { dateTime: "2027-02-10T11:00:00-03:00" } };
    const r = aplicarNoEspelho(antes, { op: "gravar", evento: y, agenda: null }, "2026-11-30T15:00:00.000Z", FUSO);
    expect(r.get("2027-02")!.eventos.map((e) => e.id)).toEqual(["g-y"]);
    expect(r.has("2026-12")).toBe(false);
  });
});
