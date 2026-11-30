import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { normalizarComoClaudeCode, respostaGuardadaPeloClaudeCode } from "../contrato/aprovacao.ts";
import { instanteDe, partes } from "../dominio/tempo.ts";

/**
 * O espelho da agenda montado pela ponte, sem o modelo copiar evento por evento (uso real, 30/11/2026: o haiku levou
 * 49 mil tokens de saída para transcrever 34 eventos, passou do teto e gravou `link: null` em todos, com o Meet na
 * resposta do Google).
 *
 * O `/espelhar-agenda` só chama o conector (`list_calendars`, `list_events`); no fim chama
 * `mcp__lifeos__espelho_agenda_gravar`, e a ponte lê as respostas do Google da transcrição desta sessão do Claude Code
 * (`<config>/projects/<cofre>/<sessão>.jsonl`), inclusive as grandes, que o Claude Code guarda em `tool-results/` e o
 * modelo nem precisa ler. A conversão é daqui: o id, o início e o fim, o dia inteiro, o local, o link da chamada, a
 * série. Cada agenda consultada troca, nos meses tocados, só os eventos dentro das janelas que foram pedidas; o resto
 * do arquivo do mês fica.
 */

export interface AgendaDoGoogle {
  id: string;
  nome: string;
  cor?: string;
}

export type EventoDoEspelho = {
  id: string;
  externo_id: string;
  origem: "google";
  agenda: string;
  titulo: string;
  inicio: string;
  fim: string;
  dia_todo: boolean;
  repete: null;
  rrule: null;
  local: string | null;
  link: string | null;
  serie_google?: string;
};

/** Uma consulta `list_events` com a resposta já lida. */
export interface ConsultaDeEventos {
  agenda: string;
  /** A janela pedida, em instantes (ms): `de` incluído, `ate` não (como o `timeMax` do Google). */
  de: number;
  ate: number;
  /**
   * A resposta é tudo o que a agenda tem na janela? Só com `startTime` dado e sem filtro (`fullText`, `q`, um `eventType`
   * que deixa tipos de fora). Só uma consulta completa tira do espelho o que não veio (apagado no Google).
   */
  completa: boolean;
  eventos: Array<Record<string, unknown>>;
  pageToken: string | null;
  proxima: string | null;
}

export interface RespostasDaSessao {
  agendas: AgendaDoGoogle[] | null;
  /** O id da agenda principal (o `primary` do Google), se o `list_calendars` disse. */
  principal: string | null;
  consultas: ConsultaDeEventos[];
  /** Consultas cuja resposta não deu para ler (erro do conector, arquivo que sumiu). */
  falhas: string[];
}

const ehDaAgenda = (nome: string, op: string) => /^mcp__.*calendar.*__/i.test(nome) && nome.toLowerCase().endsWith(`__${op}`);
const ehSala = (id: string) => /@resource\.calendar\.google\.com$/i.test(id);
const http = (v: unknown) => (typeof v === "string" && /^https?:\/\//i.test(v.trim()) ? v.trim() : null);
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** A transcrição desta sessão do Claude Code: `<config>/projects/<cofre com - no lugar do que não é letra>/<sessão>.jsonl`. */
export function transcricaoDaSessao(raiz: string, sessao: string, home = homedir(), env = process.env): string | null {
  if (!/^[0-9a-f-]{8,}$/i.test(sessao)) return null;
  const projeto = resolve(raiz).replace(/[^a-zA-Z0-9]/g, "-");
  const config = env.CLAUDE_CONFIG_DIR ? resolve(normalizarComoClaudeCode(env.CLAUDE_CONFIG_DIR, home) ?? "") : resolve(home, ".claude");
  return resolve(config, "projects", projeto, `${sessao}.jsonl`);
}

/** O texto de um `tool_result` (string, ou a lista de blocos de texto). */
function textoDoResultado(c: unknown): string {
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((b) => (b && typeof b === "object" && typeof (b as { text?: unknown }).text === "string" ? (b as { text: string }).text : "")).join("");
  return "";
}

/**
 * O aviso do Claude Code quando a resposta passa do limite e vai para um arquivo. Só o aviso inteiro, desde o começo:
 * um evento com "saved to /x" no título não transforma uma resposta normal em arquivo (revisão de 30/11).
 */
const AVISO_DE_ARQUIVO = /^Error: result \([\d.,]+ characters\) exceeds maximum allowed tokens\. Output has been saved to (\/\S+?)\.(?:\s|$)/;

/** Os tipos que o `list_events` devolve sem `eventType` (o padrão do conector). */
const TIPOS_PADRAO = ["DEFAULT", "OUT_OF_OFFICE", "FOCUS_TIME", "FROM_GMAIL"];
const DIA = 86_400_000;
/** A janela mais longa que vale (o resto é engano do modelo, como 2000–2099). */
const JANELA_MAXIMA = 400 * DIA;

/** O instante de um horário do Google: com deslocamento (ou `Z`), como está; sem, no fuso; uma data, a meia-noite no fuso. */
export function instanteDoGoogle(v: string, fuso: string): number | null {
  const t = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return instanteDe(t, "00:00", fuso);
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(t);
  if (!m) return null;
  if (m[5]) {
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = instanteDe(m[1]!, `${m[2]}:${m[3]}`, fuso) + Number(m[4] ?? 0) * 1000;
  return Number.isFinite(ms) ? ms : null;
}

/**
 * As respostas do Google Agenda nesta sessão, da transcrição. `lerArquivo` lê a resposta grande guardada em
 * `tool-results/` (só a desta sessão, conferido por `respostaGuardadaPeloClaudeCode`).
 */
export function respostasDaTranscricao(
  linhas: string[],
  o: { raiz: string; sessao: string; agora: number; fuso: string; home?: string; env?: NodeJS.ProcessEnv; lerArquivo?: (p: string) => string },
): RespostasDaSessao {
  const usos = new Map<string, { nome: string; entrada: Record<string, unknown> }>();
  const vistos = new Set<string>();
  const r: RespostasDaSessao = { agendas: null, principal: null, consultas: [], falhas: [] };
  const ler = o.lerArquivo ?? ((p: string) => readFileSync(p, "utf8"));
  for (const linha of linhas) {
    let m: { message?: { content?: unknown } };
    try {
      m = JSON.parse(linha);
    } catch {
      continue;
    }
    const blocos = Array.isArray(m?.message?.content) ? (m.message!.content as Array<Record<string, unknown>>) : [];
    for (const b of blocos) {
      if (b?.type === "tool_use" && typeof b.id === "string" && typeof b.name === "string") {
        usos.set(b.id, { nome: b.name, entrada: (b.input as Record<string, unknown>) ?? {} });
        continue;
      }
      if (b?.type !== "tool_result" || typeof b.tool_use_id !== "string" || vistos.has(b.tool_use_id)) continue;
      const uso = usos.get(b.tool_use_id);
      if (!uso || !(ehDaAgenda(uso.nome, "list_events") || ehDaAgenda(uso.nome, "list_calendars"))) continue;
      vistos.add(b.tool_use_id);
      const t = textoDoResultado(b.content);
      let json: Record<string, unknown> | null = null;
      try {
        json = JSON.parse(t) as Record<string, unknown>;
      } catch {
        const guardado = AVISO_DE_ARQUIVO.exec(t.trim())?.[1];
        try {
          if (guardado && respostaGuardadaPeloClaudeCode(guardado, o.raiz, o.home, o.sessao, o.env) && existsSync(guardado)) json = JSON.parse(ler(guardado));
        } catch {
          json = null;
        }
      }
      if (!json || typeof json !== "object" || Array.isArray(json)) json = null;
      const nomeDaAgenda = typeof uso.entrada.calendarId === "string" && uso.entrada.calendarId.trim() ? uso.entrada.calendarId.trim() : "primary";
      if (!json) {
        r.falhas.push(ehDaAgenda(uso.nome, "list_calendars") ? "a lista de agendas" : `os eventos de ${nomeDaAgenda}`);
        continue;
      }
      if (ehDaAgenda(uso.nome, "list_calendars")) {
        const cals = Array.isArray(json.calendars) ? (json.calendars as Array<Record<string, unknown>>) : Array.isArray(json.items) ? (json.items as Array<Record<string, unknown>>) : [];
        r.agendas = [];
        for (const c of cals) {
          const id = texto(c?.id);
          if (!id || ehSala(id)) continue;
          if (c.primary === true) r.principal = id;
          const cor = texto(c.backgroundColor);
          r.agendas.push({ id, nome: texto(c.summaryOverride) ?? texto(c.summary) ?? id, ...(cor ? { cor } : {}) });
        }
        continue;
      }
      // a página seguinte vale pela janela da consulta que deu o token (o modelo pode mandar só o pageToken; revisão de 30/11)
      const token = texto(uso.entrada.pageToken);
      const mae = token ? r.consultas.find((c) => c.proxima === token) : undefined;
      if (mae) {
        r.consultas.push({
          ...mae,
          eventos: Array.isArray(json.events) ? (json.events as Array<Record<string, unknown>>) : Array.isArray(json.items) ? (json.items as Array<Record<string, unknown>>) : [],
          pageToken: token,
          proxima: texto(json.nextPageToken),
        });
        continue;
      }
      // a janela, como o conector entende: sem startTime, agora; sem endTime, startTime + 7 dias; o fuso do pedido
      const fuso = texto(uso.entrada.timeZone) ?? o.fuso;
      const inicioPedido = texto(uso.entrada.startTime);
      const de = inicioPedido ? instanteDoGoogle(inicioPedido, fuso) : o.agora;
      const fimPedido = texto(uso.entrada.endTime);
      const ate = fimPedido ? instanteDoGoogle(fimPedido, fuso) : de === null ? null : de + 7 * DIA;
      if (de === null || ate === null || ate <= de || ate - de > JANELA_MAXIMA) {
        r.falhas.push(`os eventos de ${nomeDaAgenda} (janela inválida)`);
        continue;
      }
      const tipos = [uso.entrada.eventType, uso.entrada.eventTypeFilter].flatMap((x) => (Array.isArray(x) ? x.map(String) : typeof x === "string" ? [x] : []));
      const filtrada = !!texto(uso.entrada.fullText) || !!texto(uso.entrada.q) || (tipos.length > 0 && !TIPOS_PADRAO.every((x) => tipos.includes(x)));
      r.consultas.push({
        agenda: nomeDaAgenda === "primary" && typeof json.summary === "string" && json.summary.includes("@") ? json.summary : nomeDaAgenda,
        de,
        ate,
        completa: !!inicioPedido && !filtrada,
        eventos: Array.isArray(json.events) ? (json.events as Array<Record<string, unknown>>) : Array.isArray(json.items) ? (json.items as Array<Record<string, unknown>>) : [],
        pageToken: texto(uso.entrada.pageToken),
        proxima: texto(json.nextPageToken),
      });
    }
  }
  if (r.principal) for (const c of r.consultas) if (c.agenda === "primary") c.agenda = r.principal;
  return r;
}

/** Os meses (`AAAA-MM`, no fuso) de `de` até o último instante antes de `ate`. */
function mesesEntre(de: number, ate: number, fuso: string): string[] {
  const fim = partes(ate - 1, fuso).data.slice(0, 7);
  let [a, m] = partes(de, fuso).data.split("-").map(Number) as [number, number];
  const r: string[] = [];
  for (let i = 0; i < 24; i++) {
    const k = `${a}-${String(m).padStart(2, "0")}`;
    r.push(k);
    if (k >= fim) break;
    m++;
    if (m > 12) [a, m] = [a + 1, 1];
  }
  return r;
}

/** Um evento do Google na forma do espelho, ou `null` (cancelado, sem início). */
export function eventoDoGoogle(g: Record<string, unknown>, agenda: string): EventoDoEspelho | null {
  if (g.status === "cancelled") return null;
  const id = texto(g.id);
  const ini = g.start as { dateTime?: unknown; date?: unknown } | undefined;
  const fim = g.end as { dateTime?: unknown; date?: unknown } | undefined;
  const inicio = texto(ini?.dateTime) ?? texto(ini?.date);
  if (!id || !inicio) return null;
  const diaTodo = !texto(ini?.dateTime) && !!texto(ini?.date);
  const cd = g.conferenceData && typeof g.conferenceData === "object" ? (g.conferenceData as Record<string, unknown>) : null;
  const entradas = Array.isArray(cd?.entryPoints) ? (cd.entryPoints as Array<Record<string, unknown>>) : [];
  const video = (cd?.videoEntryPoint as Record<string, unknown> | undefined)?.uri ?? entradas.find((e) => e?.entryPointType === "video")?.uri;
  const lugar = texto(g.location);
  const serie = texto(g.recurringEventId);
  return {
    id: `g-${id}`,
    externo_id: id,
    origem: "google",
    agenda,
    titulo: texto(g.summary) ?? "(sem título)",
    inicio,
    fim: texto(fim?.dateTime) ?? texto(fim?.date) ?? inicio,
    dia_todo: diaTodo,
    repete: null,
    rrule: null,
    local: lugar,
    link: http(g.conferenceUrl) ?? http(g.hangoutLink) ?? http(video) ?? http(lugar),
    ...(serie ? { serie_google: serie } : {}),
  };
}

export interface ArquivoDoMes {
  tipo: "espelho-agenda";
  mes: string;
  atualizado: string;
  agendas: AgendaDoGoogle[];
  /** O id da agenda principal (o `primary` do Google), para o espelho ao vivo pôr ali o que foi criado sem agenda. */
  principal?: string;
  eventos: Array<Record<string, unknown>>;
}

/**
 * Os arquivos de mês novos. `anteriores`: o que está gravado (por mês). Em cada mês tocado por uma consulta, saem os
 * eventos daquela agenda que começam dentro de uma janela consultada por inteiro (o resto da agenda no Google não tem
 * mais), e os que mudaram de mês; entram os que o Google deu; o resto fica. As datas são comparadas como instantes, e o
 * mês é o do fuso da pessoa.
 */
export function montarEspelho(r: RespostasDaSessao, anteriores: Map<string, ArquivoDoMes | null>, atualizado: string, fuso: string): Map<string, ArquivoDoMes> {
  const consultas = r.consultas.filter((c) => !ehSala(c.agenda));
  const agendaDe = (a: unknown) => (a === "primary" && r.principal ? r.principal : a);
  const completas = new Map<string, Array<[number, number]>>();
  for (const c of consultas) if (c.completa) completas.set(c.agenda, [...(completas.get(c.agenda) ?? []), [c.de, c.ate]]);
  const dentroDeUmaCompleta = (agenda: unknown, inicio: unknown) => {
    const t = typeof inicio === "string" ? instanteDoGoogle(inicio, fuso) : null;
    const ag = agendaDe(agenda);
    return t !== null && typeof ag === "string" && (completas.get(ag) ?? []).some(([de, ate]) => t >= de && t < ate);
  };
  const mesDe = (inicio: string) => (/^\d{4}-\d{2}-\d{2}$/.test(inicio) ? inicio.slice(0, 7) : partes(instanteDoGoogle(inicio, fuso) ?? 0, fuso).data.slice(0, 7));
  const novos = new Map<string, EventoDoEspelho>();
  for (const c of consultas)
    for (const g of c.eventos) {
      const e = g && typeof g === "object" ? eventoDoGoogle(g, c.agenda) : null;
      const t = e ? instanteDoGoogle(e.inicio, fuso) : null;
      if (e && t !== null && t >= c.de && t < c.ate) novos.set(e.id, e);
    }
  const meses = new Set(consultas.flatMap((c) => mesesEntre(c.de, c.ate, fuso)));
  const saida = new Map<string, ArquivoDoMes>();
  for (const mes of [...meses].sort()) {
    const antes = anteriores.get(mes) ?? null;
    const ficam = (Array.isArray(antes?.eventos) ? antes.eventos : [])
      .filter((e) => e && typeof e === "object" && !novos.has(String(e.id)) && !dentroDeUmaCompleta(e.agenda, e.inicio))
      .map((e) => (e.agenda === "primary" && r.principal ? { ...e, agenda: r.principal } : e));
    const entram = [...novos.values()].filter((e) => mesDe(e.inicio) === mes);
    const eventos = [...ficam, ...entram].sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)) || String(a.titulo).localeCompare(String(b.titulo)));
    const agendas = r.agendas ?? (Array.isArray(antes?.agendas) ? antes.agendas : []);
    const principal = r.principal ?? (typeof antes?.principal === "string" ? antes.principal : null);
    saida.set(mes, { tipo: "espelho-agenda", mes, atualizado, agendas, ...(principal ? { principal } : {}), eventos });
  }
  return saida;
}

/** Os meses que as consultas tocam. */
export const mesesDasConsultas = (r: RespostasDaSessao, fuso: string) => [...new Set(r.consultas.flatMap((c) => mesesEntre(c.de, c.ate, fuso)))].sort();

/** As páginas que faltam pedir: uma resposta com `nextPageToken` que nenhuma consulta pediu depois. */
export function paginasQueFaltam(r: RespostasDaSessao): Array<{ agenda: string; pageToken: string }> {
  const pedidas = new Set(r.consultas.map((c) => c.pageToken).filter(Boolean));
  return r.consultas.filter((c) => c.proxima && !pedidas.has(c.proxima)).map((c) => ({ agenda: c.agenda, pageToken: c.proxima! }));
}

// ------------------------------------------------------------------------------------------------- ao vivo

/**
 * O que uma chamada a um conector de agenda escreve no Google. `null` = só leitura (listar, consultar, sugerir).
 * `gravar`: a resposta é o evento como ficou; `apagar`: o evento saiu; `outra`: mudou algo (responder a um convite, uma
 * ferramenta nova) que a resposta não basta para refletir.
 */
export function escritaNaAgenda(ferramenta: string): "gravar" | "apagar" | "outra" | null {
  if (!/^mcp__.*calendar.*__/i.test(ferramenta)) return null;
  const op = (ferramenta.split("__").pop() ?? "").toLowerCase();
  if (/^(list|get|search|suggest|find|query|read|check|free)/.test(op) || !op) return null;
  if (/event/.test(op) && /^(delete|remove|trash|cancel|apagar|excluir|remover)/.test(op)) return "apagar";
  if (/^(create|update|patch|move|insert|import|quick_?add|edit)_?event$/.test(op)) return "gravar";
  return "outra";
}

/** A mudança que uma escrita bem-sucedida no conector fez, para o espelho refletir na hora (sem esperar a cópia). */
export type MudancaNaAgenda =
  | { op: "gravar"; evento: Record<string, unknown>; agenda: string | null }
  | { op: "apagar"; externo: string; agenda: string | null }
  /** Mudou algo que só uma cópia nova mostra direito (a série inteira, uma resposta que não deu para ler). */
  | { op: "conferir" };

const PARECE_ERRO = /\b(error|erro|fail|falh|denied|negad|not found|não encontr|forbidden|invalid|inválid|unauthori)/i;

/** O texto de uma resposta de ferramenta: a do `tool_result` (string ou blocos), ou um `{ content }`. */
function textoDaResposta(r: unknown): string {
  if (r && typeof r === "object" && !Array.isArray(r) && "content" in r) return textoDoResultado((r as { content: unknown }).content);
  return textoDoResultado(r);
}

export function mudancaNaAgenda(ferramenta: string, entrada: unknown, resposta: unknown): MudancaNaAgenda | null {
  const tipo = escritaNaAgenda(ferramenta);
  if (!tipo) return null;
  const e = entrada && typeof entrada === "object" ? (entrada as Record<string, unknown>) : {};
  const agenda = texto(e.calendarId) ?? texto(e.calendar_id);
  if (tipo === "outra") return { op: "conferir" };
  const corpo = textoDaResposta(resposta).trim();
  if (tipo === "apagar") {
    const id = texto(e.eventId) ?? texto(e.event_id) ?? texto(e.id);
    return id && !PARECE_ERRO.test(corpo.slice(0, 300)) ? { op: "apagar", externo: id, agenda } : { op: "conferir" };
  }
  let g: unknown;
  try {
    g = JSON.parse(corpo);
  } catch {
    return { op: "conferir" };
  }
  const ev = g && typeof g === "object" && !Array.isArray(g) ? ((g as { event?: unknown }).event ?? g) : null;
  if (!ev || typeof ev !== "object" || Array.isArray(ev)) return { op: "conferir" };
  const o = ev as Record<string, unknown>;
  if (!texto(o.id) || !o.start) return { op: "conferir" };
  // a série inteira (a resposta é o evento-mãe, com a regra): as ocorrências só uma cópia nova traz
  if (Array.isArray(o.recurrence) && o.recurrence.length) return { op: "conferir" };
  return { op: "gravar", evento: o, agenda };
}

/**
 * Aplica uma mudança nos arquivos de mês. Devolve só os arquivos que mudaram. `gravar` tira o evento de onde estava
 * (pode ter mudado de mês) e põe no mês do novo início, na mesma agenda em que estava (ou a da chamada, ou a principal);
 * cancelado no Google = apagar. `apagar` tira o evento e, se era uma série, as ocorrências dela.
 */
export function aplicarNoEspelho(
  anteriores: Map<string, ArquivoDoMes | null>,
  m: Exclude<MudancaNaAgenda, { op: "conferir" }>,
  atualizado: string,
  fuso: string,
): Map<string, ArquivoDoMes> {
  const existentes = [...anteriores].filter((x): x is [string, ArquivoDoMes] => !!x[1] && Array.isArray(x[1].eventos));
  const externo = m.op === "apagar" ? m.externo : String(m.evento.id);
  const id = `g-${externo}`;
  const antigo = existentes.flatMap(([, a]) => a.eventos).find((e) => e && e.id === id);
  const principal = existentes.map(([, a]) => a.principal).find((p): p is string => typeof p === "string" && !!p) ?? null;
  const agendaPedida = m.agenda && m.agenda !== "primary" ? m.agenda : (principal ?? m.agenda ?? "primary");
  const agenda = typeof antigo?.agenda === "string" && antigo.agenda !== "primary" ? antigo.agenda : agendaPedida;
  const novo = m.op === "gravar" ? eventoDoGoogle(m.evento, agenda) : null;
  const sai = (e: Record<string, unknown>) => e?.id === id || (m.op === "apagar" && e?.serie_google === externo);
  // regravar um mês adianta o `atualizado` dele, e o leitor fica com a cópia do arquivo mais novo de cada id: uma cópia
  // velha de um evento que outro mês já tem mais nova sai junto, ou passaria a vencer (revisão de 30/11)
  const quando = (a: ArquivoDoMes | null | undefined) => {
    const t = Date.parse(String(a?.atualizado ?? ""));
    return Number.isFinite(t) ? t : 0;
  };
  const vencida = (e: Record<string, unknown>, mes: string, a: ArquivoDoMes | null | undefined) =>
    existentes.some(([outro, b]) => outro !== mes && quando(b) > quando(a) && b.eventos.some((x) => x && x.id === e?.id));
  const saida = new Map<string, ArquivoDoMes>();
  for (const [mes, a] of existentes) {
    const ficam = a.eventos.filter((e) => !sai(e));
    if (ficam.length !== a.eventos.length) saida.set(mes, { ...a, atualizado, eventos: ficam.filter((e) => !vencida(e, mes, a)) });
  }
  if (novo) {
    const t = instanteDoGoogle(novo.inicio, fuso);
    const mes = /^\d{4}-\d{2}-\d{2}$/.test(novo.inicio) ? novo.inicio.slice(0, 7) : t === null ? null : partes(t, fuso).data.slice(0, 7);
    if (mes) {
      const original = anteriores.get(mes) ?? null;
      const base = saida.get(mes) ?? original;
      const agendas = base?.agendas ?? existentes.find(([, a]) => a.agendas?.length)?.[1].agendas ?? [];
      const eventos = [...(base?.eventos ?? []).filter((e) => !sai(e) && !vencida(e, mes, original)), novo].sort(
        (a, b) => String(a.inicio).localeCompare(String(b.inicio)) || String(a.titulo).localeCompare(String(b.titulo)),
      );
      saida.set(mes, { tipo: "espelho-agenda", mes, atualizado, agendas, ...(principal ? { principal } : {}), eventos });
    }
  }
  return saida;
}
