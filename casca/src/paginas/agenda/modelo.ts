// O modelo da Agenda na casca nova: tarefas, listas, agendas, eventos, hábitos, foco, conflitos e propostas, lidos da
// ponte (as fatias de `GET /api/estado`, depois o SSE `muda`) e gravados pelos mesmos endpoints que a página antiga
// usa (clientes/agenda.js da casca antiga): `/api/tarefas`, `/api/listas`, `/api/agendas`, `/api/agenda/eventos`,
// `/api/habitos`, `/api/foco`, `/api/conflitos`, `/api/triagem` e `/api/preferencias`.
//
// Escrita otimista: a tela muda na hora e a ponte confirma; se ela recusar, só os campos daquela edição voltam e sai o
// aviso de erro. Um evento de uma agenda do Google vai pela fila de ações (a ponte responde `pendente: true`); o SSE
// `acoes` confirma ou desfaz.
//
// Os dias são contados como números inteiros (dias desde 1970-01-01, sem fuso): `dn("2026-12-12")`. A semana começa
// na segunda (`sem(d)`: 0 = segunda … 6 = domingo), como na página antiga.
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

// ====================================================================================================== datas
export const DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const SEMANA_CHEIA = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
export const MES_CHEIO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const H0 = 7;
export const H1 = 23;
export const ALT = 48; // px por hora na grade

export const dn = (iso: string | null | undefined): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? Math.round(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) / 864e5) : null;
};
const p2 = (n: number) => String(n).padStart(2, "0");
export const isoDe = (d: number) => {
  const x = new Date(d * 864e5);
  return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`;
};
/** As partes de um dia: ano, mês (0–11), dia do mês. */
export const partes = (d: number) => {
  const x = new Date(d * 864e5);
  return { ano: x.getUTCFullYear(), mes: x.getUTCMonth(), dia: x.getUTCDate() };
};
export const deParts = (ano: number, mes: number, dia: number) => Math.round(Date.UTC(ano, mes, dia) / 864e5);
export const sem = (d: number) => (((d + 3) % 7) + 7) % 7;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const hh = (h: number) => `${p2(Math.floor(h + 1e-6))}:${p2(Math.round(((h + 1e-6) % 1) * 60))}`;
export const emH = (s: string | null | undefined): number | null => (s && /^\d{1,2}:\d{2}/.test(s) ? +s.slice(0, s.indexOf(":")) + +s.slice(s.indexOf(":") + 1, s.indexOf(":") + 3) / 60 : null);

let desvio = 0; // o relógio da ponte menos o daqui
export const agora = () => Date.now() + desvio;
export function hoje(): number {
  return dn(loja.hoje()) ?? Math.floor(agora() / 864e5);
}
export const dataCurta = (d: number) => `${partes(d).dia} ${MESES[partes(d).mes]}`;
export const dataCheia = (d: number) => `${SEMANA_CHEIA[sem(d)]}, ${partes(d).dia} de ${MES_CHEIO[partes(d).mes]}`;
export function rotData(d: number | null): string {
  if (d === null) return "";
  const H = hoje();
  return d === H ? "Hoje" : d === H + 1 ? "Amanhã" : d === H - 1 ? "Ontem" : d > H && d <= H + 6 ? cap(DIAS[sem(d)]!) : dataCurta(d);
}
/** A hora de agora em horas (10.5 = 10:30), no fuso da ponte; `null` fora da grade. */
export function agoraH(): number | null {
  try {
    const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: loja.estado?.fuso || undefined, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .format(agora())
      .split(":")
      .map(Number);
    const x = (h ?? 0) + (m ?? 0) / 60;
    return x >= H0 && x < H1 ? x : null;
  } catch {
    return null;
  }
}

// ====================================================================================================== cores
export const CORES: Array<[string, string]> = [
  ["azul", "var(--link)"],
  ["verde", "var(--sucesso)"],
  ["amarelo", "var(--atencao)"],
  ["roxo", "var(--feito)"],
  ["laranja", "var(--marca)"],
  ["vermelho", "var(--perigo)"],
  ["rosa", "#e87ba4"],
  ["água", "#1baf7a"],
  ["cinza", "var(--fg-suave)"],
];
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Uma cor que pode ir para `style`: `#rgb…` ou `var(--nome)`; o resto vira a neutra. */
export const corSegura = (c: unknown) => {
  const n = String(c ?? "").trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(n) || /^var\(--[a-z0-9-]+\)$/.test(n) ? n : "var(--neutro)";
};
export function corDaPaleta(c: unknown) {
  const n = String(c ?? "").trim();
  if (!n) return "var(--neutro)";
  const k = semAcento(n.toLowerCase());
  return CORES.find(([nome]) => semAcento(nome) === k)?.[1] || corSegura(n);
}
export const nomeDaCor = (c: string) => semAcento(CORES.find(([, v]) => v === c)?.[0] ?? c);

export const PRIORIDADES: Record<number, [string, string]> = { 0: ["Sem prioridade", "neutro"], 1: ["Baixa", "link"], 2: ["Média", "atencao"], 3: ["Alta", "perigo"] };
export const LEMBRETES: Array<[string, string]> = [
  ["", "Sem lembrete"],
  ["0", "Na hora"],
  ["5", "5 min antes"],
  ["30", "30 min antes"],
  ["1440", "1 dia antes"],
];
export const REPETE: Record<string, string> = { "": "Não repete", dia: "Todo dia", uteis: "Dias úteis", semana: "Toda semana" };

// ====================================================================================================== tipos
export interface Sub {
  txt: string;
  feita: boolean;
}
export interface Tarefa {
  id: string;
  caminho?: string;
  titulo: string;
  lista: string | null;
  prioridade: number;
  data: string | null;
  hora: string | null;
  fim: string | null;
  repete: string | null;
  lembrete: number | null;
  feita: boolean;
  feita_em: string | null;
  tags: string[];
  subtarefas: Sub[];
  skill: string | null;
  descartada: boolean;
  ordem: number | null;
  quando: string;
  desc: string;
  anexos: string[];
  criada?: string;
  por?: string;
}
export interface Lista {
  id: string;
  nome: string;
  ic: string;
  cor: string;
  ordem: number;
}
export interface Agenda {
  id: string;
  nome: string;
  cor: string;
  tipo: string;
  demo: boolean;
}
export interface Rep {
  freq: "dia" | "semana" | "mes" | "ano";
  cada: number;
  dias?: number[];
  ate?: string | null;
  vezes?: number | null;
}
export interface Evento {
  id: string;
  titulo: string;
  agenda: string;
  data: string;
  ini: number | null;
  fim: number | null;
  local: string;
  link: string;
  pessoas: string[];
  descricao: string;
  anexos: string[];
  rep: Rep | null;
  excecoes: string[];
  proposto: boolean;
  origem: string;
  dominio: string | null;
  nota?: string;
  pendente?: boolean;
  /** Uma proposta de evento da triagem (o id dela). */
  proposta?: string;
  conflito?: string;
}
export interface Habito {
  id: string;
  nome: string;
  ic: string;
  meta: string;
  lista: string | null;
  repete: string;
  dias?: number[];
  inicio?: string;
  fim?: string;
  semanal: boolean;
  pausado: boolean;
  nota?: string;
  seq: number;
  hoje: boolean;
  hojeNaPonte: boolean;
  hist: number[];
  numeros?: { atual?: number; melhor?: number; total?: number; taxa?: number };
}
export interface Sessao {
  tarefa: string;
  ini: string;
  min: number;
  tipo: string;
  inicio?: string;
}
export interface Conflito {
  id: string;
  quando: string;
  a: string;
  b: string;
  dia: number;
  itens: Array<{ tipo: string; id: string; titulo?: string }>;
  resolvido: boolean;
  manual?: boolean;
  porChat?: boolean;
  sugestao: string;
  sug: { alvo: { tipo: string; id: string }; ini: number; fim: number } | null;
}

// ====================================================================================================== o estado
export const A = {
  tarefas: [] as Tarefa[],
  listas: [] as Lista[],
  agendas: [] as Agenda[],
  eventos: [] as Evento[],
  habitos: [] as Habito[],
  foco: { sessoes: [] as Sessao[], total: { pomos: 0, minutos: 0, sequencia: 0 } },
  conflitos: [] as Conflito[],
  carregado: false,
};

let versao = 0;
const ouvintes = new Set<() => void>();
const erros = new Set<(m: string) => void>();
let agendado = false;
export function mudou() {
  if (agendado) return;
  agendado = true;
  queueMicrotask(() => {
    agendado = false;
    versao++;
    ouvintes.forEach((f) => f());
  });
}
export const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
};
export const versaoAtual = () => versao;
export const aoErro = (f: (m: string) => void) => {
  erros.add(f);
  return () => {
    erros.delete(f);
  };
};
const falhou = (texto: string, e: any) => erros.forEach((f) => f(`${texto}: ${e?.message || "a ponte recusou."}`));

const CAIXA = "caixa-de-entrada";
const enc = encodeURIComponent;
const json = (v: unknown) => JSON.stringify(v);
const copia = <T>(o: T): T => JSON.parse(JSON.stringify(o));

let escritas = 0;
function escrever<T>(p: Promise<T>): Promise<T> {
  escritas++;
  const fim = () => {
    escritas--;
    if (!escritas) agendarConflitos();
  };
  p.then(fim, fim);
  return p;
}

// ---------------------------------------------------------------- da ponte para a tela
export const daTarefa = (t: any): Tarefa => ({
  id: String(t.id),
  caminho: t.caminho,
  titulo: String(t.titulo ?? t.txt ?? ""),
  lista: t.lista && t.lista !== CAIXA ? String(t.lista) : null,
  prioridade: Number(t.prioridade) || 0,
  data: t.data || null,
  hora: t.hora || null,
  fim: t.hora ? t.fim || null : null,
  repete: t.repete || null,
  lembrete: t.lembrete === null || t.lembrete === undefined || t.lembrete === "" ? null : Number(t.lembrete),
  feita: !!t.feita,
  feita_em: t.feita_em || null,
  tags: Array.isArray(t.tags) ? t.tags.map(String) : [],
  subtarefas: (Array.isArray(t.subtarefas) ? t.subtarefas : []).map((s: any) => ({ txt: String(s.txt ?? ""), feita: !!(s.feita ?? s.feito) })),
  skill: t.skill || null,
  descartada: !!t.descartada,
  ordem: typeof t.ordem === "number" ? t.ordem : null,
  quando: t.quando === "agora" ? "agora" : "depois",
  desc: String(t.desc ?? ""),
  anexos: Array.isArray(t.anexos) ? t.anexos.map(String) : [],
  criada: t.criada,
  por: t.por,
});
const daLista = (l: any): Lista => ({ id: String(l.id), nome: String(l.nome ?? l.id), ic: String(l.icone || l.ic || "list"), cor: corDaPaleta(l.cor), ordem: Number(l.ordem) || 0 });
const daAgenda = (a: any): Agenda => ({ id: String(a.id), nome: String(a.nome ?? a.id), cor: corDaPaleta(a.cor), tipo: a.tipo || "local", demo: !!a.demonstracao });
const repDoApi = (r: any): Rep | null =>
  !r || !r.freq ? null : { freq: r.freq, cada: Number(r.cada) || 1, ...(r.dias?.length ? { dias: r.dias.map(Number) } : {}), ate: r.ate || null, vezes: r.vezes || null };
const semTitulo = (corpo: unknown) =>
  String(corpo || "")
    .replace(/\r/g, "")
    .replace(/^\s*# [^\n]*\n?/, "")
    .trim();
export const daEvento = (e: any): Evento => ({
  id: String(e.id),
  titulo: String(e.titulo ?? e.nome ?? ""),
  agenda: String(e.agenda ?? e.cal ?? ""),
  data: String(e.data),
  ini: e.dia_todo || e.ini === null || e.ini === undefined ? null : Number(e.ini),
  fim: e.dia_todo || e.fim === null || e.fim === undefined ? null : Number(e.fim),
  local: e.local || "",
  link: e.link || "",
  pessoas: (Array.isArray(e.pessoas) ? e.pessoas : []).map((p: any) => String(typeof p === "string" ? p : (p?.nome ?? ""))).filter(Boolean),
  descricao: semTitulo(e.descricao),
  anexos: Array.isArray(e.anexos) ? e.anexos.map(String) : [],
  rep: repDoApi(e.rep),
  excecoes: Array.isArray(e.excecoes) ? e.excecoes.map(String) : [],
  proposto: !!e.proposto,
  origem: e.origem || "local",
  dominio: e.dominio ?? null,
  nota: e.nota || undefined,
  pendente: e.pendente || undefined,
});
const daHabito = (h: any): Habito => ({
  id: String(h.id),
  nome: String(h.nome ?? h.id),
  ic: String(h.ic || h.icone || "sprout"),
  meta: String(h.meta || ""),
  lista: h.lista ?? h.dominio ?? null,
  repete: h.repete || "dia",
  ...(h.dias?.length ? { dias: h.dias.map(Number) } : {}),
  ...(h.inicio ? { inicio: h.inicio, fim: h.fim || undefined } : {}),
  semanal: !!h.semanal,
  pausado: !!h.pausado,
  nota: h.nota || undefined,
  seq: Number(h.seq) || 0,
  hoje: !!h.hoje,
  hojeNaPonte: !!h.hoje,
  hist: Array.isArray(h.hist) ? h.hist.map(Number) : [],
  numeros: h.numeros,
});
const tituloDaTarefaPorCaminho = (c: string) => A.tarefas.find((t) => t.caminho === c)?.titulo || String(c || "Foco").split("/").pop()!.replace(/\.md$/, "");
const daSessao = (s: any): Sessao => ({ tarefa: s.tarefa ? tituloDaTarefaPorCaminho(s.tarefa) : "Foco", ini: String(s.ini ?? ""), min: Number(s.min) || 0, tipo: s.tipo || "pomo", inicio: s.inicio });

// ---------------------------------------------------------------- hidratar e ouvir
let estadoVisto: unknown = null;
let JANELA = { de: "", ate: "" };
function hidratar(estado: any) {
  estadoVisto = estado;
  if (typeof estado?.agora === "number") desvio = estado.agora - Date.now();
  if (Array.isArray(estado?.tarefas)) A.tarefas = estado.tarefas.map(daTarefa);
  if (Array.isArray(estado?.listas)) A.listas = estado.listas.filter((l: any) => !l.arquivada).map(daLista).sort((a: Lista, b: Lista) => a.ordem - b.ordem);
  if (Array.isArray(estado?.agendas)) A.agendas = estado.agendas.map(daAgenda);
  if (Array.isArray(estado?.eventos)) A.eventos = [...estado.eventos.filter((e: any) => !e.removido).map(daEvento), ...A.eventos.filter((x) => x.proposta)];
  if (Array.isArray(estado?.habitos)) A.habitos = estado.habitos.filter((h: any) => !h.arquivado).map(daHabito);
  if (estado?.foco && Array.isArray(estado.foco.sessoes)) {
    A.foco.sessoes = estado.foco.sessoes.map(daSessao);
    A.foco.total = { pomos: estado.foco.total?.pomos ?? 0, minutos: estado.foco.total?.minutos ?? 0, sequencia: estado.foco.total?.sequencia ?? 0 };
  }
  const H = hoje();
  JANELA = { de: isoDe(H - 35), ate: isoDe(H + 70) };
  const v = estado?.preferencias?.["agenda-cal"];
  if (["mes", "semana", "dia"].includes(v)) {
    try {
      if (!localStorage.getItem("lifeos-agenda-cal")) localStorage.setItem("lifeos-agenda-cal", v);
    } catch {
      /* sem armazenamento */
    }
  }
  A.carregado = true;
  marcarConflitos();
  mudou();
}

const versaoT = new Map<string, number>(); // tarefa → edições em voo
const versaoE = new Map<string, number>(); // evento → edições em voo
const versaoH = new Map<string, number>();
const criando = new Set<string>(); // títulos de tarefas/eventos sendo criados (o SSE chega antes da resposta)

function aplicarMuda(m: any) {
  const { recurso, op, id, dado } = m || {};
  switch (recurso) {
    case "tarefas": {
      const k = String(dado?.id ?? id ?? "");
      const i = A.tarefas.findIndex((t) => t.id === k);
      if (op === "removeu") {
        if (i >= 0) A.tarefas.splice(i, 1);
      } else if (dado && dado.titulo !== undefined) {
        if (versaoT.get(k)) return;
        if (i >= 0) A.tarefas[i] = daTarefa(dado);
        else if (!criando.has("t:" + dado.titulo)) A.tarefas.push(daTarefa(dado));
      }
      agendarConflitos();
      break;
    }
    case "listas":
      if (dado?.id) {
        const l = daLista(dado);
        const i = A.listas.findIndex((x) => x.id === l.id);
        if (dado.arquivada) {
          if (i >= 0) A.listas.splice(i, 1);
        } else if (i >= 0) A.listas[i] = l;
        else A.listas.push(l);
      }
      break;
    case "agendas":
      if (dado?.id) {
        const a = daAgenda(dado);
        const i = A.agendas.findIndex((x) => x.id === a.id);
        if (i >= 0) A.agendas[i] = a;
        else A.agendas.push(a);
      }
      break;
    case "eventos": {
      const k = String(dado?.id ?? id ?? "");
      const i = A.eventos.findIndex((x) => x.id === k);
      if (op === "removeu" || dado?.removido === true) {
        if (i >= 0 && !versaoE.get(k)) A.eventos.splice(i, 1);
      } else if (dado && dado.titulo !== undefined) {
        if (versaoE.get(k)) return;
        if (i >= 0) {
          const pend = A.eventos[i]!.pendente;
          A.eventos[i] = { ...daEvento(dado), ...(pend ? { pendente: true } : {}) };
        } else if (!adotarDoGoogle(dado) && !criando.has("e:" + dado.titulo)) A.eventos.push(daEvento(dado));
      }
      agendarConflitos();
      break;
    }
    case "habitos":
      if (dado?.id) {
        const k = String(dado.id);
        if (versaoH.get(k)) return;
        const i = A.habitos.findIndex((h) => h.id === k);
        if (dado.arquivado) {
          if (i >= 0) A.habitos.splice(i, 1);
        } else if (i >= 0) A.habitos[i] = daHabito(dado);
        else if (!criando.has("h:" + dado.nome)) A.habitos.push(daHabito(dado));
      }
      break;
    case "foco":
      if (op === "criou" && dado?.inicio && !focoEmVoo && !A.foco.sessoes.some((s) => s.inicio === dado.inicio) && dado.data === isoDe(hoje())) {
        A.foco.sessoes.unshift(daSessao(dado));
        A.foco.total.pomos += dado.tipo === "pomo" ? 1 : 0;
        A.foco.total.minutos += Number(dado.min) || 0;
      }
      break;
    case "acoes":
      if (dado?.id) aoMudarAcao(dado);
      break;
    case "espelho-agenda":
      recarregarEventos();
      return;
    case "propostas":
      if (!dado || dado.tipo === "evento") lerPropostas();
      return;
    default:
      return;
  }
  mudou();
}

let ligado = false;
/** Liga a Agenda à ponte (uma vez): hidrata com o estado da loja e ouve o SSE. */
export function ligar() {
  if (ligado) return;
  ligado = true;
  ponte.em("muda", (m) => {
    if (m?.op === "recarregar" && ["tarefas", "eventos", "habitos", "listas", "agendas", "foco"].includes(m.recurso)) {
      void ponte.get("/api/estado").then(hidratar, () => {});
      return;
    }
    aplicarMuda(m);
  });
  // a loja recarrega o estado inteiro (a ponte voltou): a Agenda acompanha
  loja.em("muda", () => {
    if (loja.estado && loja.estado !== estadoVisto) hidratar(loja.estado);
  });
  void loja.hidratada().then(() => {
    if (loja.estado && loja.estado !== estadoVisto) hidratar(loja.estado);
    setTimeout(() => {
      lerConflitos();
      lerPropostas();
    }, 500);
  });
  if (loja.estado) hidratar(loja.estado);
}

// ====================================================================================================== tarefas
export const naCaixa = (t: Tarefa) => !t.lista;
export const diaDaTarefa = (t: Tarefa) => dn(t.data);

/** O que vai para a ponte de cada campo da tela. */
function paraApi(c: Partial<Tarefa>): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) {
    if (k === "lista") o.lista = v || CAIXA;
    else if (k === "subtarefas") o.subtarefas = (v as Sub[]).map((s) => ({ txt: s.txt, feita: !!s.feita }));
    else if (["titulo", "prioridade", "data", "hora", "fim", "repete", "lembrete", "feita", "tags", "skill", "descartada", "ordem", "desc", "quando", "anexos"].includes(k)) o[k] = v;
  }
  if ("data" in c || "hora" in c || "fim" in c) Object.assign(o, { data: c.data !== undefined ? c.data : null, hora: c.hora ?? null, fim: c.hora ? (c.fim ?? null) : null });
  return o;
}

export const tarefa = (id: string) => A.tarefas.find((t) => t.id === String(id));

/** Muda campos de uma tarefa (vale na hora; a ponte confirma). Data, hora e fim vão sempre juntos. */
export function mudarTarefa(id: string, campos: Partial<Tarefa>) {
  const t = tarefa(id);
  if (!t) return;
  if ("data" in campos || "hora" in campos || "fim" in campos) campos = { data: t.data, hora: t.hora, fim: t.fim, ...campos };
  if (campos.hora && !campos.data) campos.data = isoDe(hoje());
  if (campos.hora && !campos.fim) campos.fim = hh((emH(campos.hora) ?? 9) + 1);
  if ("hora" in campos && !campos.hora) campos.fim = null;
  if (campos.feita === true && !t.feita) campos.feita_em = new Date(agora()).toISOString();
  const antes: Partial<Tarefa> = {};
  for (const k of Object.keys(campos) as Array<keyof Tarefa>) (antes as any)[k] = copia(t[k]);
  Object.assign(t, campos);
  mudou();
  if (t.id.startsWith("novo-")) return; // ainda nascendo: a criação leva o que estiver na tela
  const ver = (versaoT.get(t.id) || 0) + 1;
  versaoT.set(t.id, ver);
  escrever(ponte.api("PATCH", `/api/tarefas/${enc(t.id)}`, paraApi(campos))).then(
    (api) => {
      if (versaoT.get(t.id) === ver) {
        versaoT.delete(t.id);
        const i = A.tarefas.findIndex((x) => x.id === t.id);
        if (i >= 0 && api) A.tarefas[i] = daTarefa(api);
        mudou();
      }
    },
    (e) => {
      if (versaoT.get(t.id) === ver) versaoT.delete(t.id);
      for (const k of Object.keys(antes) as Array<keyof Tarefa>) if (json(t[k]) === json((campos as any)[k])) (t as any)[k] = (antes as any)[k];
      falhou(`Não deu para salvar “${t.titulo}”`, e);
      mudou();
    },
  );
}

let seqNova = 1;
/** O que ainda está nascendo: o id provisório → a promessa do id da ponte ("" se não nasceu). */
const nascendo = new Map<string, Promise<string>>();
function nascer(id: string) {
  let fim: (v: string) => void = () => {};
  nascendo.set(id, new Promise<string>((ok) => (fim = ok)));
  return (v: string) => {
    fim(v);
    setTimeout(() => nascendo.delete(id), 60e3);
  };
}
/** Sobe arquivos para o anexo de um evento ou de uma tarefa (esperando o id da ponte, se ele ainda está nascendo). */
export async function anexar(tipo: "evento" | "tarefa", id: string, arquivos: File[]) {
  const real = nascendo.has(id) ? await nascendo.get(id)! : (idsTrocados.get(id) ?? id);
  if (!real || !arquivos.length) return;
  const fd = new FormData();
  for (const f of arquivos) fd.append("arquivo", f, f.name);
  try {
    const r = await escrever(ponte.post(`/api/${tipo === "evento" ? "agenda/eventos" : "tarefas"}/${enc(real)}/anexos`, fd));
    const alvo = tipo === "evento" ? evento(real) : tarefa(real);
    if (alvo && Array.isArray(r?.anexos)) alvo.anexos = r.anexos.map(String);
    if (tipo === "evento") acompanhar(r, real, null, "mudar");
    mudou();
  } catch (e) {
    falhou("O anexo não subiu", e);
  }
}
/** O nome de um anexo a partir do caminho no cofre (sem o prefixo do id). */
export const nomeDoAnexo = (caminho: string, id: string) => {
  const b = String(caminho).split("/").pop() || caminho;
  return b.startsWith(id + "-") ? b.slice(id.length + 1) || b : b;
};
/** Cria uma tarefa. Devolve o id provisório (o da ponte chega na resposta). */
export function criarTarefa(c: Partial<Tarefa> & { titulo: string }): string {
  const id = `novo-${seqNova++}`;
  const t: Tarefa = {
    id,
    titulo: c.titulo.trim(),
    lista: c.lista ?? null,
    prioridade: c.prioridade ?? 0,
    data: c.data ?? null,
    hora: c.hora ?? null,
    fim: c.hora ? (c.fim ?? hh((emH(c.hora) ?? 9) + 1)) : null,
    repete: null,
    lembrete: null,
    feita: false,
    feita_em: null,
    tags: c.tags ?? [],
    subtarefas: [],
    skill: (/(^|\s)(\/[a-z-]+)/.exec(c.titulo) || [])[2] || null,
    descartada: false,
    ordem: null,
    quando: "depois",
    desc: `# ${c.titulo.trim()}\n`,
    anexos: [],
    criada: new Date(agora()).toISOString(),
    por: "você",
  };
  if (t.hora && !t.data) t.data = isoDe(hoje());
  A.tarefas.push(t);
  mudou();
  const nasceu = nascer(id);
  criando.add("t:" + t.titulo);
  const { anexos: _a, ...corpo } = paraApi({ ...t, lista: t.lista });
  escrever(ponte.post("/api/tarefas", corpo)).then(
    (api) => {
      criando.delete("t:" + t.titulo);
      const i = A.tarefas.indexOf(t);
      // o SSE pode ter trazido a mesma tarefa: fica uma só
      A.tarefas = A.tarefas.filter((x) => x === t || x.id !== String(api.id));
      const j = A.tarefas.indexOf(t);
      if (j >= 0) {
        const nova = daTarefa(api);
        // o que mudou na tela enquanto ela nascia vai junto
        const dif: Partial<Tarefa> = {};
        for (const k of ["titulo", "lista", "prioridade", "data", "hora", "fim", "feita", "tags", "subtarefas", "descartada"] as const) if (json(t[k]) !== json(nova[k])) (dif as any)[k] = t[k];
        A.tarefas[j] = nova;
        idsTrocados.set(id, nova.id);
        if (Object.keys(dif).length) mudarTarefa(nova.id, dif);
      } else if (i < 0) idsTrocados.set(id, String(api.id));
      nasceu(String(api.id));
      mudou();
    },
    (e) => {
      nasceu("");
      criando.delete("t:" + t.titulo);
      A.tarefas = A.tarefas.filter((x) => x !== t);
      falhou(`A tarefa “${t.titulo}” não foi criada`, e);
      mudou();
    },
  );
  return id;
}
/** O id da ponte de uma tarefa que nasceu com um id provisório. */
export const idsTrocados = new Map<string, string>();

export const concluir = (id: string) => {
  const t = tarefa(id);
  if (t) mudarTarefa(id, { feita: !t.feita, ...(t.feita ? { feita_em: null } : {}) });
};

// ---------------------------------------------------------------- o corpo da nota: descrição, pedido ao Claude, linha do tempo
export interface LinhaDoTempo {
  quem: "voce" | "claude" | "rotina";
  txt: string;
  quando: number;
  exec?: string;
}
export function lerCorpo(corpo: string) {
  let c = String(corpo || "")
    .replace(/\r/g, "")
    .replace(/^\s*# [^\n]*\n?/, "");
  const linha: LinhaDoTempo[] = [];
  let exec: string | null = null;
  let pedido: string | null = null;
  const k = c.search(/^## Linha do tempo\s*$/m);
  if (k >= 0) {
    for (const l of c.slice(k).split("\n").slice(1)) {
      const m = /^- (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))? · ([^:]+): (.*)$/.exec(l.trim());
      if (!m) continue;
      let txt = m[4]!;
      const ex = /\s*\(execução ([\w-]+)\)\s*$/.exec(txt);
      if (ex) {
        txt = txt.slice(0, ex.index);
        exec = ex[1]!;
      }
      const q = m[3]!.trim().toLowerCase();
      const quem = q === "você" || q === "voce" ? "voce" : q === "claude" ? "claude" : "rotina";
      linha.push({ quem, txt, quando: new Date(`${m[1]}T${m[2] || "12:00"}:00`).getTime() || Date.now(), ...(ex ? { exec: ex[1] } : {}) });
    }
    c = c.slice(0, k);
  }
  c = c.replace(/^\*\*Pedido ao Claude:\*\*\s*(.+)$/m, (_, p: string) => {
    pedido = p.trim();
    return "";
  });
  return { desc: c.trim(), pedido: pedido as string | null, linha, exec: exec as string | null };
}
const quandoTxt = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export function montarCorpo(titulo: string, { desc, pedido, linha }: { desc: string; pedido: string | null; linha: LinhaDoTempo[] }) {
  const partesC: string[] = [];
  if (desc.trim()) partesC.push(desc.trim());
  if (pedido) partesC.push(`**Pedido ao Claude:** ${pedido}`);
  if (linha.length) partesC.push("## Linha do tempo\n" + linha.map((l) => `- ${quandoTxt(l.quando)} · ${l.quem === "voce" ? "você" : l.quem}: ${l.txt.replace(/\s+/g, " ").trim()}${l.exec ? ` (execução ${l.exec})` : ""}`).join("\n"));
  return `# ${titulo}\n${partesC.length ? "\n" + partesC.join("\n\n") + "\n" : ""}`;
}

// ---------------------------------------------------------------- a adição rápida: o que ela entende no texto
const SEMANA_NOMES: Array<[string, number]> = [
  ["segunda", 0],
  ["terça", 1],
  ["terca", 1],
  ["quarta", 2],
  ["quinta", 3],
  ["sexta", 4],
  ["sábado", 5],
  ["sabado", 5],
  ["domingo", 6],
];
export interface Entendido {
  titulo: string;
  dia: number | null;
  inicio: string | null;
  prioridade: number;
  lista: string | null;
  tags: string[];
  fichas: Array<[string, string, string?]>;
}
export function entender(txt: string): Entendido {
  const H = hoje();
  let t = " " + txt + " ";
  let dia: number | null = null;
  let inicio: string | null = null;
  let prioridade = 0;
  let lista: string | null = null;
  const tags: string[] = [];
  const fichas: Array<[string, string, string?]> = [];
  const tira = (re: RegExp, fn: (...m: string[]) => void) => {
    t = t.replace(re, (...m: any[]) => {
      fn(...m);
      return " ";
    });
  };
  tira(/\s(depois de amanhã|depois de amanha)(?=\s)/i, () => {
    dia = H + 2;
    fichas.push(["calendar", rotData(dia)]);
  });
  tira(/\s(hoje)(?=\s)/i, () => {
    dia = H;
    fichas.push(["calendar", "Hoje"]);
  });
  tira(/\s(amanhã|amanha)(?=\s)/i, () => {
    dia = H + 1;
    fichas.push(["calendar", "Amanhã"]);
  });
  for (const [n, w] of SEMANA_NOMES)
    tira(new RegExp(`\\s(${n})(-feira)?(?=\\s)`, "i"), () => {
      let d = H + 1;
      while (sem(d) !== w) d++;
      dia = d;
      fichas.push(["calendar", rotData(d)]);
    });
  tira(/\s(?:às\s)?(\d{1,2})(?:h(\d{2})?|:(\d{2}))(?=\s)/i, (_, h, m1, m2) => {
    if (+h! > 23) return;
    inicio = `${p2(+h!)}:${m1 || m2 || "00"}`;
    fichas.push(["clock", inicio]);
  });
  tira(/\s!(alta|média|media|baixa)(?=\s)/i, (_, p) => {
    prioridade = /alta/i.test(p!) ? 3 : /baixa/i.test(p!) ? 1 : 2;
    fichas.push(["flag", PRIORIDADES[prioridade]![0], "p" + prioridade]);
  });
  tira(/\s~([\wà-úÀ-Ú-]+)(?=\s)/, (_, l) => {
    const n = semAcento(l!.toLowerCase());
    const d = A.listas.find((x) => x.id === n || semAcento(x.nome.toLowerCase()) === n);
    if (d) {
      lista = d.id;
      fichas.push(["pasta", d.nome, "dom"]);
    }
  });
  tira(/\s#([\wà-úÀ-Ú-]+)/g, (_, g) => {
    const n = g!.toLowerCase();
    tags.push(n);
    fichas.push(["tag", "#" + n]);
    const d = A.listas.find((x) => x.id === semAcento(n));
    if (d && !lista) lista = d.id;
  });
  if (inicio && dia === null) dia = H;
  return { titulo: t.replace(/\s+/g, " ").trim(), dia, inicio, prioridade, lista, tags, fichas };
}

// ====================================================================================================== listas
export const lista = (id: string | null) => (id ? A.listas.find((l) => l.id === id) || null : null);
export const corDaLista = (id: string | null) => corSegura(lista(id)?.cor || "var(--neutro)");
const slug = (s: string) =>
  semAcento(s.toLowerCase())
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "lista";
export function criarLista(nome: string, cor: string): Lista | null {
  const n = nome.trim();
  if (!n || A.listas.some((d) => d.nome.toLowerCase() === n.toLowerCase())) return null;
  let id = slug(n);
  let k = 2;
  while (lista(id)) id = slug(n) + "-" + k++;
  const d: Lista = { id, nome: cap(n), ic: "list", cor, ordem: A.listas.length + 1 };
  A.listas.push(d);
  mudou();
  escrever(ponte.post("/api/listas", { nome: d.nome, cor: nomeDaCor(cor), icone: d.ic })).then(
    (l) => {
      if (String(l.id) !== d.id) for (const t of A.tarefas) if (t.lista === d.id) t.lista = String(l.id);
      Object.assign(d, daLista(l));
      mudou();
    },
    (e) => {
      A.listas = A.listas.filter((x) => x !== d);
      falhou(`A lista ${d.nome} não foi criada`, e);
      mudou();
    },
  );
  return d;
}
export function editarLista(id: string, { nome, cor }: { nome?: string; cor?: string }): Lista | null {
  const d = lista(id);
  if (!d) return null;
  const n = String(nome ?? d.nome).trim();
  if (n && n.toLowerCase() !== d.nome.toLowerCase() && A.listas.some((x) => x.nome.toLowerCase() === n.toLowerCase())) return null;
  const antes = { nome: d.nome, cor: d.cor };
  if (n) d.nome = cap(n);
  if (cor) d.cor = cor;
  mudou();
  escrever(ponte.api("PATCH", `/api/listas/${enc(d.id)}`, { nome: d.nome, cor: nomeDaCor(d.cor) })).then(
    (l) => {
      Object.assign(d, daLista(l));
      mudou();
    },
    (e) => {
      Object.assign(d, antes);
      falhou(`A lista ${d.nome} não mudou`, e);
      mudou();
    },
  );
  return d;
}
export function arquivarLista(id: string) {
  const k = A.listas.findIndex((d) => d.id === id);
  if (k < 0) return;
  const [d] = A.listas.splice(k, 1);
  // quem leva as tarefas para a Caixa de entrada no cofre é a ponte
  const movidas = A.tarefas.filter((t) => t.lista === id);
  movidas.forEach((t) => (t.lista = null));
  mudou();
  escrever(ponte.api("PATCH", `/api/listas/${enc(id)}`, { arquivada: true })).catch((e) => {
    A.listas.splice(Math.min(k, A.listas.length), 0, d!);
    movidas.forEach((t) => (t.lista = id));
    falhou(`A lista ${d!.nome} não foi arquivada`, e);
    mudou();
  });
}

// ====================================================================================================== agendas
export const agenda = (id: string) => A.agendas.find((c) => c.id === id) || null;
export const corDaAgenda = (id: string) => corSegura(agenda(id)?.cor || "var(--neutro)");
export function criarAgenda(nome: string, cor: string): Agenda | null {
  const n = nome.trim();
  if (!n || A.agendas.some((c) => c.nome.toLowerCase() === n.toLowerCase())) return null;
  let id = slug(n);
  let k = 2;
  while (agenda(id)) id = slug(n) + "-" + k++;
  const c: Agenda = { id, nome: cap(n), cor, tipo: "local", demo: false };
  A.agendas.push(c);
  mudou();
  escrever(ponte.post("/api/agendas", { nome: c.nome, cor })).then(
    (a) => {
      Object.assign(c, daAgenda(a));
      mudou();
    },
    (e) => {
      A.agendas = A.agendas.filter((x) => x !== c);
      falhou(`A agenda ${c.nome} não foi criada`, e);
      mudou();
    },
  );
  return c;
}
export function corDeAgenda(id: string, cor: string) {
  const c = agenda(id);
  if (!c) return;
  const antes = c.cor;
  c.cor = cor;
  mudou();
  escrever(ponte.api("PATCH", `/api/agendas/${enc(id)}`, { cor })).then(
    (a) => {
      Object.assign(c, daAgenda(a));
      mudou();
    },
    (e) => {
      c.cor = antes;
      falhou(`A agenda ${c.nome} não mudou`, e);
      mudou();
    },
  );
}

/** De onde é um evento, para o rótulo: 'google', 'demo', 'local' ou 'proposta'. */
export function deOnde(x: Evento, cal = x.agenda): "google" | "demo" | "local" | "proposta" {
  if (x.proposta || x.proposto) return "proposta";
  const c = agenda(cal);
  return c?.demo ? "demo" : c?.tipo === "google" || (!c && x.origem === "google") ? "google" : "local";
}
export const ROTULO_DE = { google: "Google Agenda", demo: "Google Agenda · demonstração", local: "LifeOS", proposta: "proposto pelo Claude" };
export const SINC_DE = {
  google: "Sincronizado com o Google Agenda: o que você muda aqui vai para lá pelo Claude (pendente até ele confirmar).",
  demo: "Agenda de demonstração: faz o papel do Google Agenda enquanto ele não está conectado. O que você muda fica no cofre, em agenda/eventos/.",
  local: "Agenda local do LifeOS: o evento fica no cofre, em agenda/eventos/.",
  proposta: "Proposta do Claude: vira um evento quando você aprova.",
};

// ====================================================================================================== eventos
export const evento = (id: string) => A.eventos.find((x) => x.id === id);
const naRegra = (x: Evento, d: number) => {
  const rp = x.rep!;
  const d0 = dn(x.data)!;
  const n = d - d0;
  const c = Math.max(1, rp.cada || 1);
  if (n < 0) return false;
  if (rp.freq === "dia") return n % c === 0;
  if (rp.freq === "semana") {
    const dias = rp.dias?.length ? rp.dias : [sem(d0)];
    return dias.includes(sem(d)) && Math.floor((d - (d0 - sem(d0))) / 7) % c === 0;
  }
  const a = partes(d0);
  const b = partes(d);
  if (a.dia !== b.dia) return false;
  const meses = (b.ano - a.ano) * 12 + b.mes - a.mes;
  return rp.freq === "mes" ? meses % c === 0 : a.mes === b.mes && (b.ano - a.ano) % c === 0;
};
/** O evento acontece no dia d? */
export function ocorreEm(x: Evento, d: number): boolean {
  const d0 = dn(x.data);
  if (d0 === null) return false;
  if (!x.rep) return d0 === d;
  if (x.excecoes.includes(isoDe(d))) return false;
  const ate = dn(x.rep.ate);
  if (d < d0 || d - d0 > 3700 || (ate !== null && d > ate) || !naRegra(x, d)) return false;
  if (!x.rep.vezes) return true;
  let n = 0;
  for (let t = d0; t <= d && n <= x.rep.vezes; t++) if (naRegra(x, t)) n++;
  return n <= x.rep.vezes;
}
/** A repetição em palavras: "toda semana, ter, qui, até 30 dez". */
export function repeticaoTxt(x: Evento): string {
  const rp = x.rep;
  if (!rp) return "";
  const d0 = dn(x.data)!;
  const c = Math.max(1, rp.cada || 1);
  const U = { dia: ["todo dia", "dias"], semana: ["toda semana", "semanas"], mes: ["todo mês", "meses"], ano: ["todo ano", "anos"] }[rp.freq];
  let t = c === 1 ? U[0]! : `a cada ${c} ${U[1]}`;
  if (rp.freq === "semana") {
    const dias = (rp.dias?.length ? rp.dias : [sem(d0)]).slice().sort((a, b) => a - b);
    t = dias.join() === "0,1,2,3,4" && c === 1 ? "dias úteis" : `${t}, ${dias.map((k) => DIAS[k]).join(", ")}`;
  }
  if (rp.freq === "mes") t += `, no dia ${partes(d0).dia}`;
  const ate = dn(rp.ate);
  if (rp.vezes) t += `, ${rp.vezes} vezes`;
  else if (ate !== null) t += `, até ${dataCurta(ate)}`;
  return t;
}

export interface CamposDoEvento {
  titulo: string;
  agenda: string;
  data: string;
  ini: number;
  fim: number;
  local?: string;
  link?: string;
  pessoas?: string[];
  descricao?: string;
  rep?: Rep | null;
}
const corpoDoEvento = (x: Evento) => ({
  titulo: x.titulo,
  agenda: x.agenda,
  data: x.data,
  ini: x.ini,
  fim: x.fim ?? (x.ini ?? 9) + 1,
  local: x.local || null,
  link: x.link || null,
  pessoas: x.pessoas,
  descricao: x.descricao || "",
  rep: x.rep ? { freq: x.rep.freq, cada: x.rep.cada || 1, ...(x.rep.freq === "semana" && x.rep.dias?.length ? { dias: x.rep.dias } : {}), ate: x.rep.ate || null, vezes: x.rep.vezes || null } : null,
  dominio: x.dominio ?? null,
  anexos: x.anexos,
});
function diferenca(a: Evento, b: Evento) {
  const ca = corpoDoEvento(a) as Record<string, unknown>;
  const cb = corpoDoEvento(b) as Record<string, unknown>;
  const dif: Record<string, unknown> = {};
  for (const k of Object.keys(cb)) if (json(ca[k]) !== json(cb[k])) dif[k] = cb[k];
  if ("data" in dif || "ini" in dif || "fim" in dif) Object.assign(dif, { data: cb.data, ini: cb.ini, fim: cb.fim });
  return dif;
}

// a fila de ações (eventos do Google): o "antes" para desfazer
const ACOES = new Map<string, { id: string; antes: Evento | null; tipo: "criar" | "mudar" | "remover" }>();
function acompanhar(api: any, id: string, antes: Evento | null, tipo: "criar" | "mudar" | "remover") {
  if (!api?.pendente || !api.acao) return;
  const x = evento(id);
  if (x) x.pendente = true;
  if (!ACOES.has(api.acao)) ACOES.set(api.acao, { id, antes, tipo });
}
/**
 * O evento que você criou na tela vai ao Google pela fila e fica "pendente" com o id daqui; o espelho recebe o do
 * Google (`g-…`) assim que o Claude cria, antes de ele confirmar a ação. Os dois são o mesmo: o cartão daqui passa a
 * responder pelo id do Google (continuando pendente), em vez de aparecer um segundo cartão (uso real, 30/11).
 */
function adotarDoGoogle(api: any): boolean {
  if (api?.origem !== "google" || api.removido) return false;
  const novo = daEvento(api);
  for (const reg of ACOES.values()) {
    if (reg.tipo !== "criar" || reg.id.startsWith("g-")) continue;
    const x = A.eventos.find((y) => y.id === reg.id);
    if (!x?.pendente) continue;
    if (x.titulo !== novo.titulo || x.data !== novo.data || (x.ini ?? null) !== (novo.ini ?? null) || (x.fim ?? null) !== (novo.fim ?? null)) continue;
    if (x.agenda && novo.agenda && x.agenda !== novo.agenda) continue;
    A.eventos = A.eventos.filter((y) => y.id !== novo.id);
    const j = A.eventos.findIndex((y) => y.id === reg.id);
    A.eventos[j] = { ...novo, pendente: true };
    reg.id = novo.id;
    return true;
  }
  return false;
}
function aoMudarAcao(a: any) {
  const reg = ACOES.get(String(a.id));
  if (!reg) return;
  const x = evento(reg.id);
  if (a.estado === "aplicada" || a.estado === "desfeita") {
    ACOES.delete(String(a.id));
    if (x) delete x.pendente;
    if (reg.tipo === "criar") recarregarEventos();
    return;
  }
  if (a.estado !== "falhou") return;
  ACOES.delete(String(a.id));
  if (reg.tipo === "criar") A.eventos = A.eventos.filter((y) => y.id !== reg.id);
  else if (reg.antes) {
    A.eventos = A.eventos.filter((y) => y.id !== reg.id);
    A.eventos.push(reg.antes);
  }
  erros.forEach((f) => f(`O Google Agenda não aceitou a mudança em “${x?.titulo ?? reg.antes?.titulo ?? ""}”${a.erro ? `: ${a.erro}` : ""}. Voltei como estava.`));
}

let seqEv = 1;
/** Cria um evento. Devolve o id provisório. */
export function criarEvento(c: CamposDoEvento): string {
  const id = `e-novo-${seqEv++}`;
  const x: Evento = {
    id,
    titulo: c.titulo,
    agenda: c.agenda,
    data: c.data,
    ini: c.ini,
    fim: c.fim,
    local: c.local || "",
    link: c.link || "",
    pessoas: c.pessoas || [],
    descricao: c.descricao || "",
    anexos: [],
    rep: c.rep || null,
    excecoes: [],
    proposto: false,
    origem: agenda(c.agenda)?.tipo === "google" ? "google" : "local",
    dominio: null,
  };
  A.eventos.push(x);
  const enviado = copia(x);
  reverConflitos();
  mudou();
  versaoE.set(id, 1);
  criando.add("e:" + x.titulo);
  const nasceu = nascer(id);
  const { anexos: _sem, ...corpoNovo } = corpoDoEvento(x);
  escrever(ponte.post("/api/agenda/eventos", corpoNovo)).then(
    (api) => {
      versaoE.delete(id);
      nasceu(String(api.id));
      criando.delete("e:" + x.titulo);
      const novo = daEvento(api);
      A.eventos = A.eventos.filter((y) => y.id !== novo.id);
      const i = A.eventos.findIndex((y) => y.id === id);
      const local = i >= 0 ? A.eventos[i]! : null;
      if (i >= 0) A.eventos[i] = novo;
      else A.eventos.push(novo);
      acompanhar(api, novo.id, null, "criar");
      // o que mudou na tela enquanto ele nascia (arrastou, editou) vai agora
      if (local) {
        const dif: Partial<Evento> = {};
        for (const k of ["titulo", "agenda", "data", "ini", "fim", "local", "link", "pessoas", "descricao", "rep", "anexos"] as const) if (json(local[k]) !== json(enviado[k])) (dif as any)[k] = local[k];
        if (Object.keys(dif).length) mudarEvento(novo.id, dif);
      }
      reverConflitos();
      mudou();
    },
    (e) => {
      nasceu("");
      versaoE.delete(id);
      criando.delete("e:" + x.titulo);
      A.eventos = A.eventos.filter((y) => y.id !== id);
      reverConflitos();
      falhou(`O evento “${x.titulo}” não foi criado`, e);
      mudou();
    },
  );
  return id;
}

/**
 * Muda um evento. Numa série, `escopo` diz o alcance ('todos', 'este' ou 'seguintes') e `de` o dia da ocorrência
 * aberta (a ponte desloca a regra sozinha).
 */
export function mudarEvento(id: string, campos: Partial<Evento>, { escopo = "todos", de = null as number | null } = {}) {
  const x = evento(id);
  if (!x) return;
  if (x.proposta) return editarProposta(x, campos);
  const antes = copia(x);
  let corpo: Record<string, unknown>;
  if (x.rep && de !== null && escopo !== "todos") {
    // a ocorrência sai da série: na tela, a série ganha a exceção e a cópia aparece já mudada
    const era: Evento = { ...antes, data: isoDe(de) };
    const novo: Evento = { ...era, ...campos, id: `e-novo-${seqEv++}`, rep: escopo === "este" ? null : campos.rep !== undefined ? campos.rep : x.rep, excecoes: [] };
    corpo = { ...diferenca(era, novo), escopo, ocorrencia: isoDe(de) };
    if (escopo === "este" || campos.rep === undefined || json(campos.rep) === json(antes.rep)) delete corpo.rep;
    if (escopo === "este") x.excecoes = [...new Set([...x.excecoes, isoDe(de)])];
    else x.rep = { ...x.rep, ate: isoDe(de - 1), vezes: null };
    A.eventos.push(novo);
    reverConflitos();
    mudou();
    enviar(x, corpo, antes, novo.id);
    return;
  }
  if (x.rep && de !== null && campos.data !== undefined && campos.data !== x.data && "data" in campos) {
    // mover uma ocorrência move a série inteira: o dia da série anda o mesmo tanto
    const k = dn(campos.data)! - de;
    const d0 = dn(x.data)! + k;
    const novo = { ...campos, data: isoDe(d0) };
    const rep = x.rep.dias?.length ? { ...x.rep, dias: x.rep.dias.map((w) => (((w + k) % 7) + 7) % 7) } : x.rep;
    Object.assign(x, novo, { rep: campos.rep !== undefined ? campos.rep : rep });
    corpo = { ...diferenca(antes, x), escopo: "todos", ocorrencia: isoDe(de), data: campos.data };
    if (campos.rep === undefined) delete corpo.rep;
  } else {
    Object.assign(x, campos);
    corpo = diferenca(antes, x);
    if (x.rep && de !== null && ("ini" in corpo || "fim" in corpo)) Object.assign(corpo, { escopo: "todos", ocorrencia: isoDe(de), data: isoDe(de) });
  }
  reverConflitos();
  mudou();
  if (!Object.keys(corpo).filter((k) => k !== "escopo" && k !== "ocorrencia").length) return;
  enviar(x, corpo, antes, null);
}
function enviar(x: Evento, corpo: Record<string, unknown>, antes: Evento, idNovo: string | null) {
  if (x.id.startsWith("e-novo-")) return; // ainda nascendo
  const ver = (versaoE.get(x.id) || 0) + 1;
  versaoE.set(x.id, ver);
  escrever(ponte.api("PATCH", `/api/agenda/eventos/${enc(x.id)}`, corpo)).then(
    async (api) => {
      if (versaoE.get(x.id) === ver) versaoE.delete(x.id);
      if (idNovo) {
        // a ponte devolveu a ocorrência destacada (id novo); a série vem de novo pelo GET
        const novo = daEvento(api);
        A.eventos = A.eventos.filter((y) => y.id !== idNovo && (y.id !== novo.id || y === x));
        if (novo.id !== x.id) A.eventos.push(novo);
        try {
          const s = await ponte.get(`/api/agenda/eventos/${enc(x.id)}`);
          const i = A.eventos.findIndex((y) => y.id === x.id);
          if (i >= 0 && !versaoE.get(x.id)) A.eventos[i] = daEvento(s);
        } catch {
          /* fica o da tela */
        }
      } else if (!versaoE.get(x.id)) {
        const i = A.eventos.findIndex((y) => y.id === x.id);
        if (i >= 0) A.eventos[i] = daEvento(api);
        acompanhar(api, x.id, antes, "mudar");
      }
      reverConflitos();
      mudou();
    },
    (e) => {
      if (versaoE.get(x.id) === ver) versaoE.delete(x.id);
      A.eventos = A.eventos.filter((y) => y.id !== x.id && y.id !== idNovo);
      A.eventos.push(antes);
      reverConflitos();
      falhou(`Não deu para mudar “${x.titulo}”`, e);
      mudou();
    },
  );
}

const lixeira = new Map<string, Promise<string | null>>();
/** Exclui um evento (numa série, o alcance a partir do dia `de`). Devolve o que saiu (para desfazer). */
export function removerEvento(id: string, { escopo = "todos", de = null as number | null } = {}): Evento | null {
  const x = evento(id);
  if (!x) return null;
  const antes = copia(x);
  if (x.proposta) {
    A.eventos = A.eventos.filter((y) => y !== x);
    mudou();
    escrever(ponte.post(`/api/triagem/${enc(x.proposta)}`, { acao: "recusar" })).catch((e) => {
      A.eventos.push(antes);
      falhou("A proposta não foi recusada", e);
      mudou();
    });
    return antes;
  }
  if (x.rep && de !== null && escopo === "este") x.excecoes = [...new Set([...x.excecoes, isoDe(de)])];
  else if (x.rep && de !== null && escopo === "seguintes" && de > dn(x.data)!) x.rep = { ...x.rep, ate: isoDe(de - 1), vezes: null };
  else {
    escopo = "todos";
    A.eventos = A.eventos.filter((y) => y !== x);
  }
  reverConflitos();
  mudou();
  const q = escopo !== "todos" && de !== null ? `?escopo=${escopo}&ocorrencia=${isoDe(de)}` : "";
  const ver = (versaoE.get(id) || 0) + 1;
  versaoE.set(id, ver);
  const p = escrever(ponte.api("DELETE", `/api/agenda/eventos/${enc(id)}${q}`)).then(
    (r: any) => {
      if (versaoE.get(id) === ver) versaoE.delete(id);
      if (r?.pendente) acompanhar(r, id, antes, escopo === "todos" ? "remover" : "mudar");
      mudou();
      return (r?.idLixeira as string) || null;
    },
    (e) => {
      if (versaoE.get(id) === ver) versaoE.delete(id);
      A.eventos = A.eventos.filter((y) => y.id !== id);
      A.eventos.push(antes);
      reverConflitos();
      falhou(`Não deu para excluir “${antes.titulo}”`, e);
      mudou();
      return null;
    },
  );
  if (escopo === "todos") lixeira.set(id, p);
  return antes;
}
/** Desfaz a exclusão: restaura da lixeira do cofre (ou cria de novo, quando era do Google). */
export function devolverEvento(x: Evento) {
  const p = lixeira.get(x.id);
  lixeira.delete(x.id);
  if (!p) {
    criarEvento({ ...x, ini: x.ini ?? 9, fim: x.fim ?? 10 });
    return;
  }
  A.eventos.push(x);
  mudou();
  void p.then((idLixeira) => {
    if (!idLixeira) {
      A.eventos = A.eventos.filter((y) => y !== x);
      criarEvento({ ...x, ini: x.ini ?? 9, fim: x.fim ?? 10 });
      return;
    }
    escrever(ponte.post("/api/restaurar", { id: idLixeira }))
      .then(() => ponte.get(`/api/agenda/eventos/${enc(x.id)}`))
      .then(
        (api) => {
          const i = A.eventos.indexOf(x);
          if (i >= 0) A.eventos[i] = daEvento(api);
          reverConflitos();
          mudou();
        },
        (e) => {
          A.eventos = A.eventos.filter((y) => y !== x);
          falhou(`O evento “${x.titulo}” não voltou`, e);
          mudou();
        },
      );
  });
}

// ---------------------------------------------------------------- a janela carregada e o que vem sob demanda
const buscando = new Set<string>();
/** Garante os eventos de d0 a d1 (outro mês chega sob demanda). */
export function garantirDias(d0: number, d1: number) {
  if (!A.carregado || !JANELA.de) return;
  const de = isoDe(d0);
  const ate = isoDe(d1);
  if (de >= JANELA.de && ate <= JANELA.ate) return;
  const a = de < JANELA.de ? isoDe(d0 - 28) : JANELA.ate;
  const b = ate > JANELA.ate ? isoDe(d1 + 28) : JANELA.de;
  const [x, y] = a < b ? [a, b] : [b, a];
  const chave = x + y;
  if (buscando.has(chave)) return;
  buscando.add(chave);
  ponte
    .get(`/api/agenda/eventos?de=${x}&ate=${y}&expandir=false`)
    .then(
      (lista: any[]) => {
        for (const api of lista) {
          if (api.removido) continue;
          const i = A.eventos.findIndex((e) => e.id === String(api.id));
          if (i >= 0) {
            if (!versaoE.get(String(api.id))) A.eventos[i] = daEvento(api);
          } else A.eventos.push(daEvento(api));
        }
        if (x < JANELA.de) JANELA.de = x;
        if (y > JANELA.ate) JANELA.ate = y;
        mudou();
      },
      () => {},
    )
    .finally(() => buscando.delete(chave));
}
let recarga: ReturnType<typeof setTimeout> | undefined;
function recarregarEventos() {
  clearTimeout(recarga);
  recarga = setTimeout(async () => {
    if (!JANELA.de) return;
    try {
      const [lista, ags] = await Promise.all([ponte.get(`/api/agenda/eventos?de=${JANELA.de}&ate=${JANELA.ate}&expandir=false`), ponte.get("/api/agendas")]);
      A.agendas = ags.map(daAgenda);
      for (const e of lista) adotarDoGoogle(e);
      const pend = new Set(A.eventos.filter((e) => e.pendente || versaoE.get(e.id)).map((e) => e.id));
      A.eventos = [...A.eventos.filter((e) => e.proposta || pend.has(e.id)), ...lista.filter((e: any) => !e.removido && !pend.has(String(e.id))).map(daEvento)];
      lerConflitos();
      mudou();
    } catch {
      /* fica o que está */
    }
  }, 300);
}
let ultimoEspelho = 0;
/** Ao abrir o calendário, o Claude atualiza o espelho do Google (sem conector, a ponte só responde que não há). */
export function abriuCalendario() {
  if (!A.carregado || Date.now() - ultimoEspelho < 120e3) return;
  ultimoEspelho = Date.now();
  const H = hoje();
  setTimeout(() => ponte.post("/api/espelho/agenda/atualizar", { motivo: "abrir", de: isoDe(H - 35), ate: isoDe(H + 70) }).catch(() => {}), 1000);
}
export function guardarVisao(v: string) {
  try {
    if (localStorage.getItem("lifeos-agenda-cal") === v) return;
    localStorage.setItem("lifeos-agenda-cal", v);
  } catch {
    /* fica só nesta visita */
  }
  if (A.carregado) ponte.put("/api/preferencias", { "agenda-cal": v }).catch(() => {});
}

// ---------------------------------------------------------------- propostas (triagem) e propostas gravadas
let propostasT: ReturnType<typeof setTimeout> | undefined;
function lerPropostas() {
  clearTimeout(propostasT);
  propostasT = setTimeout(
    () =>
      ponte.get("/api/triagem?estado=pendente&tipo=evento").then(
        (lista: any[]) => {
          const vistas = new Set<string>();
          for (const p of lista) {
            const d = p.dados || {};
            const ini = String(d.inicio || "");
            const fim = String(d.fim || "");
            if (!dn(ini.slice(0, 10))) continue;
            vistas.add(String(p.id));
            if (A.eventos.some((x) => x.proposta === String(p.id))) continue;
            const hI = emH(ini.slice(11, 16)) ?? 9;
            const hF = emH(fim.slice(11, 16)) ?? hI + 1;
            const cal = agenda(d.agenda) ? d.agenda : (A.agendas.find((c) => c.tipo === "google") || A.agendas[0])?.id || "";
            A.eventos.push({
              id: "prop-" + p.id,
              proposta: String(p.id),
              titulo: String(d.titulo || "Evento proposto"),
              agenda: cal,
              data: ini.slice(0, 10),
              ini: hI,
              fim: hF > hI ? hF : hI + 1,
              local: String(d.local || ""),
              link: "",
              pessoas: [],
              descricao: String(d.corpo || ""),
              anexos: [],
              rep: null,
              excecoes: [],
              proposto: true,
              origem: "lifeos",
              dominio: null,
              nota: p.motivo || undefined,
            });
          }
          A.eventos = A.eventos.filter((x) => !x.proposta || vistas.has(x.proposta));
          mudou();
        },
        () => {},
      ),
    150,
  );
}
/** Aprovar uma proposta: a da triagem é aceita; a gravada no cofre perde o tracejado. */
export function aceitarProposta(id: string) {
  const x = evento(id);
  if (!x) return;
  if (x.proposta) {
    const pid = x.proposta;
    const ajuste = { titulo: x.titulo, inicio: `${x.data}T${hh(x.ini ?? 9)}`, fim: `${x.data}T${hh(x.fim ?? 10)}`, ...(agenda(x.agenda) ? { agenda: x.agenda } : {}) };
    delete x.proposta;
    x.proposto = false;
    mudou();
    escrever(ponte.post(`/api/triagem/${enc(pid)}`, { acao: "aceitar", dados: ajuste })).then(
      () => {
        A.eventos = A.eventos.filter((y) => y !== x);
        recarregarEventos();
      },
      (e) => {
        x.proposta = pid;
        x.proposto = true;
        falhou(`A proposta “${x.titulo}” não virou evento`, e);
        mudou();
      },
    );
    return;
  }
  if (!x.proposto) return;
  const antes = copia(x);
  x.proposto = false;
  mudou();
  escrever(ponte.api("PATCH", `/api/agenda/eventos/${enc(x.id)}`, { proposto: false })).then(
    (api) => {
      const i = A.eventos.findIndex((y) => y.id === x.id);
      if (i >= 0) A.eventos[i] = daEvento(api);
      acompanhar(api, x.id, antes, "mudar");
      mudou();
    },
    (e) => {
      Object.assign(x, antes);
      falhou(`A proposta “${x.titulo}” não virou evento`, e);
      mudou();
    },
  );
}
function editarProposta(x: Evento, campos: Partial<Evento>) {
  const antes = copia(x);
  Object.assign(x, campos);
  mudou();
  const ajuste = { titulo: x.titulo, inicio: `${x.data}T${hh(x.ini ?? 9)}`, fim: `${x.data}T${hh(x.fim ?? 10)}`, agenda: x.agenda };
  escrever(ponte.post(`/api/triagem/${enc(x.proposta!)}`, { acao: "editar", dados: ajuste })).catch((e) => {
    Object.assign(x, antes);
    falhou("A proposta não mudou", e);
    mudou();
  });
}

// ====================================================================================================== conflitos
function faixa(it: { tipo: string; id: string }, d: number): [number, number] | null {
  if (it.tipo === "evento") {
    const o = evento(String(it.id));
    return o && ocorreEm(o, d) && o.ini !== null ? [o.ini, o.fim ?? o.ini + 1] : null;
  }
  const t = tarefa(String(it.id));
  if (!t || t.feita || t.descartada || dn(t.data) !== d || !t.hora) return null;
  const i = emH(t.hora)!;
  return [i, t.fim ? emH(t.fim)! : i + 1];
}
const nomeDoItem = (it: { tipo: string; id: string; titulo?: string }) => (it.tipo === "evento" ? evento(String(it.id))?.titulo : tarefa(String(it.id))?.titulo) ?? it.titulo ?? "";
/** A saída que o LifeOS sugere (sem o Claude): passar o segundo para depois do primeiro, ou encurtar o primeiro. */
function sugerir(c: Conflito): (Conflito["sug"] & { texto: string }) | null {
  const [p, q] = c.itens;
  if (!p || !q) return null;
  const fp = faixa(p, c.dia);
  const fq = faixa(q, c.dia);
  if (!fp || !fq) return null;
  const [a, fa, b, fb] = fp[0] <= fq[0] ? [p, fp, q, fq] : [q, fq, p, fp];
  const dur = fb[1] - fb[0];
  const depois = Math.ceil((fa[1] + 0.25) * 2) / 2;
  if (depois + dur <= 23) return { alvo: b, ini: depois, fim: depois + dur, texto: `Passar “${nomeDoItem(b)}” para ${hh(depois)}–${hh(depois + dur)}, depois de “${nomeDoItem(a)}”.` };
  const termina = fb[0] - 0.25;
  if (fa[0] < termina) return { alvo: a, ini: fa[0], fim: termina, texto: `Encurtar “${nomeDoItem(a)}” para terminar às ${hh(termina)}.` };
  return null;
}
function marcarConflitos() {
  for (const x of A.eventos) delete x.conflito;
  for (const c of A.conflitos) {
    if (c.resolvido) continue;
    for (const it of c.itens) {
      const o = it.tipo === "evento" ? evento(String(it.id)) : null;
      if (o && !o.conflito) o.conflito = c.id;
    }
  }
}
/** Depois de uma mudança daqui: o conflito cujos dois itens já não se sobrepõem se resolve na hora. */
export function reverConflitos() {
  for (const c of A.conflitos) {
    if (c.resolvido) continue;
    const [p, q] = c.itens;
    const fp = p && faixa(p, c.dia);
    const fq = q && faixa(q, c.dia);
    if (fp && fq && fp[0] < fq[1] && fq[0] < fp[1]) continue;
    c.resolvido = true;
    c.manual = !c.porChat;
  }
  marcarConflitos();
}
let conflitosT: ReturnType<typeof setTimeout> | undefined;
let lendo: Promise<unknown> | null = null;
function agendarConflitos() {
  clearTimeout(conflitosT);
  conflitosT = setTimeout(lerConflitos, 400);
}
function lerConflitos() {
  if (!A.carregado || escritas) return;
  const H = hoje();
  const p = (lendo = ponte.get(`/api/conflitos?de=${isoDe(H - sem(H))}&ate=${isoDe(H + 21)}`).then(
    (lista: any[]) => {
      if (p !== lendo || escritas) return;
      const antes = new Map(A.conflitos.map((c) => [c.id, c]));
      const novos = lista.map((c) => {
        const velho = antes.get(String(c.id));
        const n: Conflito = { id: String(c.id), quando: String(c.quando ?? ""), a: String(c.a ?? ""), b: String(c.b ?? ""), dia: dn(c.data)!, itens: c.itens || [], resolvido: false, sugestao: "", sug: null };
        const s = sugerir(n);
        n.sug = s ? { alvo: s.alvo, ini: s.ini, fim: s.fim } : null;
        n.sugestao = s?.texto || "Mover um dos dois para outro horário.";
        return velho && !velho.resolvido ? Object.assign(velho, n) : n;
      });
      const ids = new Set(novos.map((c) => c.id));
      const resolvidos = [...antes.values()].filter((c) => !ids.has(c.id)).map((c) => (c.resolvido ? c : Object.assign(c, { resolvido: true, manual: !c.porChat })));
      A.conflitos = [...novos, ...resolvidos];
      marcarConflitos();
      mudou();
    },
    () => {},
  ));
}
/** Aplica a sugestão de um conflito (você aceitou): o horário muda direto. Devolve o que mudou. */
export function resolverConflito(id: string): { nome: string; ini: number; fim: number } | null {
  const c = A.conflitos.find((y) => y.id === id);
  if (!c || c.resolvido) return null;
  const s = c.sug;
  if (!s) return null;
  c.porChat = true;
  if (s.alvo.tipo === "evento") {
    const o = evento(String(s.alvo.id));
    if (!o) return null;
    mudarEvento(o.id, { ini: s.ini, fim: s.fim, ...(o.rep ? {} : { data: isoDe(c.dia) }) }, o.rep ? { escopo: "este", de: c.dia } : {});
    c.resolvido = true;
    reverConflitos();
    mudou();
    return { nome: o.titulo, ini: s.ini, fim: s.fim };
  }
  const t = tarefa(String(s.alvo.id));
  if (!t) return null;
  mudarTarefa(t.id, { data: isoDe(c.dia), hora: hh(s.ini), fim: hh(s.fim) });
  c.resolvido = true;
  reverConflitos();
  mudou();
  return { nome: t.titulo, ini: s.ini, fim: s.fim };
}

// ====================================================================================================== hábitos
export const habito = (id: string) => A.habitos.find((h) => h.id === id || "h-" + h.id === id);
export const habitoNoDia = (h: Habito, d: number) => !h.pausado && (h.dias ? h.dias.includes(sem(d)) : h.repete === "uteis" ? sem(d) < 5 : true);
/** O hábito no dia d: true (feito), false (não feito) ou null (não era dia, futuro, ou antes do histórico). */
export function checkin(h: Habito, d: number): boolean | null {
  const H = hoje();
  if (d > H) return null;
  if (d === H) return habitoNoDia(h, d) ? h.hoje : null;
  const k = 33 - (H - 1 - d);
  if (k < 0 || k >= h.hist.length) return null;
  return h.hist[k] === -1 || !habitoNoDia(h, d) ? null : h.hist[k] === 1;
}
export function numerosDoHabito(h: Habito) {
  const atual = h.seq + (h.hoje ? 1 : 0);
  if (h.numeros) {
    const mudouHoje = h.hoje !== h.hojeNaPonte;
    return { atual, melhor: Math.max(h.numeros.melhor || 0, atual), total: Math.max(0, (h.numeros.total || 0) + (mudouHoje ? (h.hoje ? 1 : -1) : 0)), taxa: h.numeros.taxa ?? 0 };
  }
  const dias = [...h.hist.filter((v) => v !== -1), ...(habitoNoDia(h, hoje()) ? [h.hoje ? 1 : 0] : [])];
  let melhor = 0;
  let run = 0;
  for (const v of dias) {
    run = v === 1 ? run + 1 : 0;
    melhor = Math.max(melhor, run);
  }
  return { atual, melhor: Math.max(melhor, atual), total: dias.filter((v) => v === 1).length, taxa: 0 };
}
export function marcarHabito(id: string) {
  const h = habito(id);
  if (!h) return;
  h.hoje = !h.hoje;
  mudou();
  const ver = (versaoH.get(h.id) || 0) + 1;
  versaoH.set(h.id, ver);
  escrever(ponte.post(`/api/habitos/${enc(h.id)}/checkin`, { feito: h.hoje })).then(
    (api) => {
      if (versaoH.get(h.id) !== ver) return;
      versaoH.delete(h.id);
      const i = A.habitos.indexOf(h);
      if (i >= 0 && api) A.habitos[i] = daHabito(api);
      mudou();
    },
    (e) => {
      if (versaoH.get(h.id) === ver) versaoH.delete(h.id);
      h.hoje = !h.hoje;
      falhou(`O check-in de ${h.nome} não foi gravado`, e);
      mudou();
    },
  );
}
export function criarHabito(nome: string, { lista: dom = null as string | null, inicio = null as string | null, repete = "dia" } = {}): string {
  const id = "novo-" + seqNova++;
  const h: Habito = { id, nome, ic: "sprout", meta: "novo", lista: dom, repete, ...(inicio ? { inicio, fim: hh((emH(inicio) ?? 9) + 0.5) } : {}), semanal: false, pausado: false, seq: 0, hoje: false, hojeNaPonte: false, hist: Array(34).fill(-1) };
  A.habitos.push(h);
  mudou();
  criando.add("h:" + nome);
  escrever(ponte.post("/api/habitos", { nome, repete, ...(inicio ? { inicio } : {}), ...(dom ? { lista: dom } : {}) })).then(
    (api) => {
      criando.delete("h:" + nome);
      A.habitos = A.habitos.filter((x) => x === h || x.id !== String(api.id));
      const i = A.habitos.indexOf(h);
      if (i >= 0) A.habitos[i] = daHabito(api);
      idsTrocados.set(id, String(api.id));
      mudou();
    },
    (e) => {
      criando.delete("h:" + nome);
      A.habitos = A.habitos.filter((x) => x !== h);
      falhou(`O hábito ${nome} não foi criado`, e);
      mudou();
    },
  );
  return id;
}

// ====================================================================================================== foco
let focoEmVoo = 0;
export function registrarFoco(min: number, tipo: string, t: Tarefa | undefined) {
  const n = new Date(agora() - min * 60e3);
  const s: Sessao = { tarefa: t?.titulo || "Foco", ini: `${p2(n.getHours())}:${p2(n.getMinutes())}`, min, tipo };
  A.foco.sessoes.unshift(s);
  A.foco.total.pomos += tipo === "pomo" ? 1 : 0;
  A.foco.total.minutos += min;
  mudou();
  focoEmVoo++;
  escrever(ponte.post("/api/foco", { min, tipo, tarefa: t?.caminho || s.tarefa }))
    .then(
      (api) => {
        s.inicio = api.inicio;
        s.ini = api.ini || s.ini;
        mudou();
      },
      (e) => {
        A.foco.sessoes = A.foco.sessoes.filter((x) => x !== s);
        A.foco.total.pomos -= tipo === "pomo" ? 1 : 0;
        A.foco.total.minutos -= min;
        falhou("A sessão de foco não foi registrada", e);
        mudou();
      },
    )
    .finally(() => focoEmVoo--);
}

// para os testes de tela: as escritas da Agenda (as mesmas que a tela chama), sem passar pelos cliques
declare global {
  interface Window {
    __lifeosAgenda?: { tarefa: typeof tarefa; mudarTarefa: typeof mudarTarefa; anexar: typeof anexar };
  }
}
if (typeof window !== "undefined") window.__lifeosAgenda = { tarefa, mudarTarefa, anexar };
