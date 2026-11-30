import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Evento } from "../../ponte/src/contrato/notas.ts";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { montarEspelho, paginasQueFaltam, respostasDaTranscricao, type ArquivoDoMes } from "../../ponte/src/integracoes/espelho-agenda.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * O espelho da agenda montado pela ponte a partir das respostas do Google na transcrição da sessão (uso real, 30/11: o
 * modelo copiava evento por evento, passava do teto e gravava `link: null` com o Meet na resposta).
 */
const SESSAO = "e8ee5dd9-284a-4143-8cf2-df4d86a96fc5";
const FUSO = "America/Sao_Paulo";
const CAL = "mcp__claude_ai_Google_Calendar__";
let pastas: string[] = [];
const tmp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  pastas.push(d);
  return d;
};
afterEach(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  pastas = [];
});

const meet = (id: string, dia: string, h: string, extra: Record<string, unknown> = {}) => ({
  id,
  summary: `Reunião ${id}`,
  status: "confirmed",
  start: { dateTime: `${dia}T${h}:00:00-03:00`, timeZone: "America/Sao_Paulo" },
  end: { dateTime: `${dia}T${String(+h + 1).padStart(2, "0")}:00:00-03:00` },
  attendees: Array.from({ length: 3 }, (_, k) => ({ email: `p${k}@exemplo.com` })),
  ...extra,
});

/** Uma transcrição como a do Claude Code: cada `tool_use` e o `tool_result` dele (repetidos, como no arquivo real). */
function transcricao(chamadas: Array<{ nome: string; entrada: Record<string, unknown>; resultado: string; erro?: boolean }>): string[] {
  const l: string[] = [];
  chamadas.forEach((c, k) => {
    const id = `toolu_${k}`;
    const uso = JSON.stringify({ type: "assistant", sessionId: SESSAO, message: { role: "assistant", content: [{ type: "tool_use", id, name: c.nome, input: c.entrada }] } });
    const res = JSON.stringify({ type: "user", sessionId: SESSAO, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text: c.resultado }], ...(c.erro ? { is_error: true } : {}) }] } });
    l.push(uso, res, res);
  });
  return l;
}

describe("respostasDaTranscricao + montarEspelho", () => {
  let home: string;
  let raiz: string;
  let guardado: string;
  beforeEach(() => {
    home = tmp("lifeos-home-");
    raiz = join(tmp("lifeos-cofre-"), "lifeos");
    mkdirSync(raiz, { recursive: true });
    const pasta = join(home, ".claude", "projects", raiz.replace(/[^a-zA-Z0-9]/g, "-"), SESSAO, "tool-results");
    mkdirSync(pasta, { recursive: true });
    guardado = join(pasta, "mcp-claude_ai_Google_Calendar-list_events-1-abc.txt");
  });

  const ler = (linhas: string[]) => respostasDaTranscricao(linhas, { raiz, sessao: SESSAO, agora: Date.parse("2026-11-30T11:00:00Z"), fuso: FUSO, home, env: {} });

  it("converte com o link da chamada, o local, o dia inteiro e a série; lê a resposta guardada em arquivo; pula sala e cancelado", () => {
    writeFileSync(
      guardado,
      JSON.stringify({
        summary: "pessoa@exemplo.com",
        events: [
          meet("abre_20261130T120000Z", "2026-11-30", "09", { recurringEventId: "abre", conferenceUrl: "https://meet.google.com/vwx-pnib-gwp", conferenceData: { videoEntryPoint: { uri: "https://meet.google.com/vwx-pnib-gwp" } } }),
          meet("zoom", "2026-12-02", "14", { conferenceData: { entryPoints: [{ entryPointType: "phone", uri: "tel:+55" }, { entryPointType: "video", uri: "https://zoom.us/j/9" }] }, location: "Sala 3" }),
          meet("velho", "2026-12-03", "10", { hangoutLink: "https://meet.google.com/old-link" }),
          meet("cancelado", "2026-12-04", "10", { status: "cancelled" }),
          { id: "feriado", summary: "Feriado", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } },
        ],
      }),
    );
    const r = ler(
      transcricao([
        { nome: `${CAL}list_calendars`, entrada: {}, resultado: JSON.stringify({ calendars: [{ id: "pessoa@exemplo.com", summary: "Pessoa", primary: true, backgroundColor: "#1a73e8" }, { id: "sala1@resource.calendar.google.com", summary: "Estúdio" }] }) },
        {
          nome: `${CAL}list_events`,
          entrada: { calendarId: "pessoa@exemplo.com", startTime: "2026-11-23T00:00:00", endTime: "2026-12-31T23:59:59" },
          resultado: `Error: result (235,610 characters) exceeds maximum allowed tokens. Output has been saved to ${guardado}. Format: JSON with schema: {…}`,
          erro: true,
        },
        { nome: `${CAL}list_events`, entrada: { calendarId: "sala1@resource.calendar.google.com", startTime: "2026-11-23T00:00:00", endTime: "2026-12-31T23:59:59" }, resultado: JSON.stringify({ events: [meet("sala", "2026-12-01", "10")] }) },
      ]),
    );
    expect(r.agendas).toEqual([{ id: "pessoa@exemplo.com", nome: "Pessoa", cor: "#1a73e8" }]);
    const arqs = montarEspelho(r, new Map(), "2026-11-30T11:00:00.000Z", FUSO);
    expect([...arqs.keys()]).toEqual(["2026-11", "2026-12"]);
    const todos = [...arqs.values()].flatMap((a) => a.eventos) as Array<Record<string, unknown>>;
    const por = Object.fromEntries(todos.map((e) => [e.id, e]));
    expect(Object.keys(por).sort()).toEqual(["g-abre_20261130T120000Z", "g-feriado", "g-velho", "g-zoom"]);
    expect(por["g-abre_20261130T120000Z"]).toMatchObject({ externo_id: "abre_20261130T120000Z", agenda: "pessoa@exemplo.com", link: "https://meet.google.com/vwx-pnib-gwp", serie_google: "abre", repete: null, dia_todo: false, inicio: "2026-11-30T09:00:00-03:00" });
    expect(por["g-zoom"]).toMatchObject({ link: "https://zoom.us/j/9", local: "Sala 3" });
    expect(por["g-velho"]!.link).toBe("https://meet.google.com/old-link");
    expect(por["g-feriado"]).toMatchObject({ dia_todo: true, inicio: "2026-12-25", fim: "2026-12-26", link: null });
    // os convidados ficam no Google, e cada evento vale pelo schema
    for (const e of todos) {
      expect(e).not.toHaveProperty("attendees");
      const v = Evento.safeParse({ tipo: "evento", ...e });
      expect(v.success, JSON.stringify(v.error?.issues)).toBe(true);
    }
  });

  it("troca só a janela consultada daquela agenda: o resto do mês e as outras agendas ficam", () => {
    const antes: ArquivoDoMes = {
      tipo: "espelho-agenda",
      mes: "2026-11",
      atualizado: "2026-11-01T00:00:00Z",
      agendas: [],
      eventos: [
        { id: "g-comeco", agenda: "pessoa@exemplo.com", titulo: "Antes da janela", inicio: "2026-11-05T10:00:00-03:00" },
        { id: "g-sumiu", agenda: "pessoa@exemplo.com", titulo: "Apagado no Google", inicio: "2026-11-25T10:00:00-03:00" },
        { id: "g-outra", agenda: "trabalho", titulo: "Outra agenda", inicio: "2026-11-25T10:00:00-03:00" },
      ],
    };
    const r = ler(transcricao([{ nome: `${CAL}list_events`, entrada: { calendarId: "pessoa@exemplo.com", startTime: "2026-11-23T00:00:00", endTime: "2026-11-30T23:59:59" }, resultado: JSON.stringify({ events: [meet("novo", "2026-11-26", "15")] }) }]));
    const nov = montarEspelho(r, new Map([["2026-11", antes]]), "agora", FUSO).get("2026-11")!;
    expect(nov.eventos.map((e) => e.id)).toEqual(["g-comeco", "g-outra", "g-novo"]);
  });

  it("primary vira o id da agenda principal; página que faltou pedir é avisada", () => {
    const r = ler(
      transcricao([
        { nome: `${CAL}list_calendars`, entrada: {}, resultado: JSON.stringify({ calendars: [{ id: "pessoa@exemplo.com", summary: "Pessoa", primary: true }] }) },
        { nome: `${CAL}list_events`, entrada: { startTime: "2026-11-30T00:00:00", endTime: "2026-12-06T23:59:59" }, resultado: JSON.stringify({ events: [meet("a", "2026-11-30", "10")], nextPageToken: "p2" }) },
      ]),
    );
    expect(r.consultas[0]!.agenda).toBe("pessoa@exemplo.com");
    expect(paginasQueFaltam(r)).toEqual([{ agenda: "pessoa@exemplo.com", pageToken: "p2" }]);
    const r2 = ler(
      transcricao([
        { nome: `${CAL}list_events`, entrada: { calendarId: "x@y.com", startTime: "2026-11-30T00:00:00", endTime: "2026-12-06T23:59:59" }, resultado: JSON.stringify({ events: [], nextPageToken: "p2" }) },
        { nome: `${CAL}list_events`, entrada: { calendarId: "x@y.com", startTime: "2026-11-30T00:00:00", endTime: "2026-12-06T23:59:59", pageToken: "p2" }, resultado: JSON.stringify({ events: [] }) },
      ]),
    );
    expect(paginasQueFaltam(r2)).toEqual([]);
  });

  it("um arquivo guardado fora da pasta desta sessão não é lido", () => {
    const fora = join(tmp("lifeos-fora-"), "x.txt");
    writeFileSync(fora, JSON.stringify({ events: [meet("intruso", "2026-11-30", "10")] }));
    const r = ler(transcricao([{ nome: `${CAL}list_events`, entrada: { calendarId: "a@b.com", startTime: "2026-11-30T00:00:00", endTime: "2026-11-30T23:59:59" }, resultado: `Output has been saved to ${fora}. Format: JSON`, erro: true }]));
    expect(r.consultas).toEqual([]);
    expect(r.falhas).toEqual(["os eventos de a@b.com"]);
  });
});

describe("revisão de 30/11: a mescla não perde nem duplica eventos", () => {
  let raiz: string;
  beforeEach(() => {
    raiz = join(tmp("lifeos-rev-"), "lifeos");
    mkdirSync(raiz, { recursive: true });
  });
  const ler = (linhas: string[]) => respostasDaTranscricao(linhas, { raiz, sessao: SESSAO, agora: Date.parse("2026-11-23T13:00:00Z"), fuso: FUSO, home: tmp("lifeos-rev-home-"), env: {} });
  const mes = (m: string, eventos: Array<Record<string, unknown>>): ArquivoDoMes => ({ tipo: "espelho-agenda", mes: m, atualizado: "x", agendas: [], eventos });
  const ev = (id: string, inicio: string, agenda = "a@x.com") => ({ id, agenda, titulo: id, inicio });
  const lista = (entrada: Record<string, unknown>, eventos: unknown[] = [], extra: Record<string, unknown> = {}) => ({
    nome: `${CAL}list_events`,
    entrada: { calendarId: "a@x.com", ...entrada },
    resultado: JSON.stringify({ events: eventos, ...extra }),
  });

  it("sem endTime, a janela é startTime + 7 dias exatos, e o fim não entra (como o timeMax do Google)", () => {
    const r = ler(transcricao([lista({ startTime: "2026-11-23T00:00:00" })]));
    const nov = montarEspelho(r, new Map([["2026-11", mes("2026-11", [ev("g-dentro", "2026-11-29T10:00:00-03:00"), ev("g-30", "2026-11-30T10:00:00-03:00")])]]), "x", FUSO).get("2026-11")!;
    expect(nov.eventos.map((e) => e.id)).toEqual(["g-30"]);
    const r2 = ler(transcricao([lista({ startTime: "2026-11-23", endTime: "2026-11-30" })]));
    const nov2 = montarEspelho(r2, new Map([["2026-11", mes("2026-11", [ev("g-dia", "2026-11-30")])]]), "x", FUSO).get("2026-11")!;
    expect(nov2.eventos.map((e) => e.id)).toEqual(["g-dia"]);
  });

  it("consulta sem startTime, com fullText ou com só alguns tipos não apaga o que não veio", () => {
    const antes = () => new Map([["2026-11", mes("2026-11", [ev("g-fica", "2026-11-25T10:00:00-03:00")])]]);
    for (const entrada of [{ endTime: "2026-11-30T00:00:00" }, { startTime: "2026-11-23T00:00:00", endTime: "2026-11-30T00:00:00", fullText: "zzz" }, { startTime: "2026-11-23T00:00:00", endTime: "2026-11-30T00:00:00", eventType: ["DEFAULT"] }]) {
      const nov = montarEspelho(ler(transcricao([lista(entrada)])), antes(), "x", FUSO).get("2026-11")!;
      expect(nov.eventos.map((e) => e.id), JSON.stringify(entrada)).toEqual(["g-fica"]);
    }
    // com todos os tipos do padrão, é completa
    const todos = lista({ startTime: "2026-11-23T00:00:00", endTime: "2026-11-30T00:00:00", eventType: ["DEFAULT", "OUT_OF_OFFICE", "FOCUS_TIME", "FROM_GMAIL"] });
    expect(montarEspelho(ler(transcricao([todos])), antes(), "x", FUSO).get("2026-11")!.eventos).toEqual([]);
  });

  it("um evento com 'saved to /…' no título não faz a resposta parecer guardada em arquivo", () => {
    const r = ler(transcricao([lista({ startTime: "2026-11-23T00:00:00", endTime: "2026-11-30T00:00:00" }, [meet("isca", "2026-11-25", "10", { summary: "Output has been saved to /a.json. Format" })])]));
    expect(r.falhas).toEqual([]);
    expect(r.consultas[0]!.eventos).toHaveLength(1);
  });

  it("um evento que mudou de mês não fica nos dois; a agenda primary antiga vira a principal", () => {
    const r = ler(
      transcricao([
        { nome: `${CAL}list_calendars`, entrada: {}, resultado: JSON.stringify({ calendars: [{ id: "a@x.com", summary: "A", primary: true }] }) },
        lista({ startTime: "2026-11-23T00:00:00", endTime: "2026-12-31T00:00:00" }, [meet("mv", "2026-12-05", "10")]),
      ]),
    );
    const anteriores = new Map([
      ["2026-11", mes("2026-11", [ev("g-mv", "2026-11-20T10:00:00-03:00"), ev("g-velho", "2026-11-25T10:00:00-03:00", "primary")])],
      ["2026-12", mes("2026-12", [])],
    ]);
    const arqs = montarEspelho(r, anteriores, "x", FUSO);
    expect(arqs.get("2026-11")!.eventos).toEqual([]);
    expect(arqs.get("2026-12")!.eventos.map((e) => e.id)).toEqual(["g-mv"]);
  });

  it("horários em outro fuso e startTime com Z são comparados como instantes; o mês é o do fuso da pessoa", () => {
    // 23:30 do dia 30/11 em São Paulo = 02:30 Z do dia 1º: fica em novembro
    const r = ler(transcricao([lista({ startTime: "2026-11-30T03:00:00Z", endTime: "2026-12-02T03:00:00Z" }, [meet("tarde", "2026-12-01", "02", { start: { dateTime: "2026-12-01T02:30:00Z" }, end: { dateTime: "2026-12-01T03:30:00Z" } })])]));
    const arqs = montarEspelho(r, new Map(), "x", FUSO);
    expect(arqs.get("2026-11")!.eventos.map((e) => e.id)).toEqual(["g-tarde"]);
    expect(arqs.get("2026-12")!.eventos).toEqual([]);
  });

  it("a página 2 pedida só com o pageToken vale pela janela da página 1", () => {
    const r = ler(
      transcricao([
        lista({ startTime: "2026-11-23T00:00:00", endTime: "2026-12-31T00:00:00" }, [meet("p1", "2026-11-25", "10")], { nextPageToken: "T" }),
        { nome: `${CAL}list_events`, entrada: { calendarId: "a@x.com", pageToken: "T" }, resultado: JSON.stringify({ events: [meet("p2", "2026-12-20", "10")] }) },
      ]),
    );
    expect(paginasQueFaltam(r)).toEqual([]);
    const arqs = montarEspelho(r, new Map([["2026-12", mes("2026-12", [ev("g-p2", "2026-12-20T10:00:00-03:00")])]]), "x", FUSO);
    expect(arqs.get("2026-11")!.eventos.map((e) => e.id)).toEqual(["g-p1"]);
    expect(arqs.get("2026-12")!.eventos.map((e) => e.id)).toEqual(["g-p2"]);
  });

  it("janela inválida ou longa demais não vira arquivo", () => {
    for (const entrada of [{ startTime: "amanhã", endTime: "2026-12-01T00:00:00" }, { startTime: "2000-01-01T00:00:00", endTime: "2099-12-31T00:00:00" }, { startTime: "2026-12-01T00:00:00", endTime: "2026-11-01T00:00:00" }]) {
      const r = ler(transcricao([lista(entrada)]));
      expect(r.consultas, JSON.stringify(entrada)).toEqual([]);
      expect(r.falhas[0]).toMatch(/janela inválida/);
    }
  });
});

describe("mcp__lifeos__espelho_agenda_gravar", () => {
  const TOKEN = "t".repeat(64);
  const ex = (fluxo: string) =>
    ({ execucao: { id: "77", titulo: "espelho", origem: "voce", fluxo }, pedido: { pedido: fluxo }, colunas: { livre: [], aprovacao: [], nunca: [] } }) as unknown as ExecucaoEmCurso;

  it("grava os meses a partir da transcrição da sessão, e só no /espelhar-agenda", async () => {
    const cofre = join(tmp("lifeos-esp-"), "cofre");
    const home = tmp("lifeos-esp-home-");
    const config = lerConfig({ LIFEOS_PORTA: "7794", LIFEOS_COFRE: cofre, LIFEOS_DADOS: tmp("lifeos-esp-dados-"), LIFEOS_CONFIG: tmp("lifeos-esp-config-"), LIFEOS_MOTOR: "simulado" });
    const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
    try {
      await app.ready();
      const r = await app.inject({ method: "POST", url: "/api/instalacao", headers: { host: "127.0.0.1:7794", "x-lifeos-token": TOKEN }, payload: { pasta: cofre, comeco: "vazio" } });
      expect(r.statusCode).toBe(200);
      const projeto = join(home, ".claude", "projects", cofre.replace(/[^a-zA-Z0-9]/g, "-"));
      mkdirSync(projeto, { recursive: true });
      writeFileSync(
        join(projeto, `${SESSAO}.jsonl`),
        transcricao([{ nome: `${CAL}list_events`, entrada: { calendarId: "pessoa@exemplo.com", startTime: "2026-11-30T00:00:00", endTime: "2026-12-06T23:59:59" }, resultado: JSON.stringify({ events: [meet("abre", "2026-11-30", "09", { conferenceUrl: "https://meet.google.com/abc-defg-hij" })] }) }])
          .concat(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "toolu_fim", name: "mcp__lifeos__espelho_agenda_gravar", input: {} }] } }))
          .join("\n") + "\n",
      );
      const ferramenta = (fluxo: string) =>
        criarFerramentas({ ctx, ex: ex(fluxo), raiz: cofre, emitir: () => {}, licencas: undefined as never, exec: undefined as never, fuso: "America/Sao_Paulo", sessao: () => SESSAO, home, env: {} } as never).find((x) => x.name === "espelho_agenda_gravar")!;
      const recusa = (await ferramenta("/planejar-semana").handler({}, {})) as { isError?: boolean };
      expect(recusa.isError).toBe(true);
      // numa conversa retomada, respostas antigas entrariam junto: não grava
      const retomada = criarFerramentas({ ctx, ex: { ...ex("/espelhar-agenda"), pedido: { pedido: "/espelhar-agenda", sessao: SESSAO } } as never, raiz: cofre, emitir: () => {}, licencas: undefined as never, exec: undefined as never, fuso: "America/Sao_Paulo", sessao: () => SESSAO, home, env: {} } as never).find((x) => x.name === "espelho_agenda_gravar")!;
      expect(((await retomada.handler({}, {})) as { isError?: boolean; content: Array<{ text: string }> }).content[0]!.text).toMatch(/sessão nova/);
      const ok = (await ferramenta("/espelhar-agenda").handler({}, {})) as { isError?: boolean; content: Array<{ text: string }> };
      expect(ok.isError, ok.content[0]!.text).toBeFalsy();
      expect(ok.content[0]!.text).toMatch(/1 com link de chamada/);
      const nov = JSON.parse(readFileSync(join(cofre, "agenda/espelho/2026-11.json"), "utf8"));
      expect(nov.eventos).toEqual([expect.objectContaining({ id: "g-abre", link: "https://meet.google.com/abc-defg-hij" })]);
      // a API da Agenda mostra o link
      const l = await app.inject({ method: "GET", url: "/api/agenda/eventos?de=2026-11-30&ate=2026-11-30", headers: { host: "127.0.0.1:7794", "x-lifeos-token": TOKEN } });
      expect(l.json()[0]).toMatchObject({ id: "g-abre", link: "https://meet.google.com/abc-defg-hij" });
    } finally {
      await app.close();
    }
  });
});
