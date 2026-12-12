// A loja da casca nova: o estado que o topo, as abas, o sino e o chat leem, hidratado por `GET /api/estado` e mantido
// fresco pelo SSE global. É a parte central de loja.js da casca antiga (execuções, entregas, aprovações, notificações,
// skills, config e preferências) mais o mínimo das áreas para os contadores das abas (tarefas, e-mail e a caixa de
// entrada). As páginas antigas, abertas pela compatibilidade, continuam com a loja delas.
import { ponte } from "./ponte.ts";

export type EstadoDaExecucao = "fila" | "rodando" | "aguardando" | "feito" | "erro" | "cancelado" | "interrompida" | string;

export interface Execucao {
  id: string;
  titulo?: string;
  estado: EstadoDaExecucao;
  aprovacao?: unknown;
  entrega?: EntregaResumida | null;
  [k: string]: unknown;
}

export interface EntregaResumida {
  id: string;
  execucao?: string;
  titulo: string;
  resumo?: string;
  caminho?: string;
  lida: boolean;
}

export interface Notificacao {
  id?: number | string;
  txt?: string;
  titulo?: string;
  texto?: string;
  tipo?: string;
  rota?: string;
  quando: number;
  lida: boolean;
}

export interface Skill {
  nome: string;
  desc?: string;
  usos?: number;
}

type Evento = "muda" | "entrega" | "notif" | "erro";

const alvo = new EventTarget();
let versao = 0;
let agendado = false;

/** Avisa quem ouve. Os `muda` seguidos (um tique do motor manda vários) viram um a cada 120 ms. */
function avisar(tipo: Evento = "muda", detalhe?: unknown) {
  if (tipo !== "muda") {
    alvo.dispatchEvent(new CustomEvent(tipo, { detail: detalhe }));
    return;
  }
  if (agendado) return;
  agendado = true;
  setTimeout(() => {
    agendado = false;
    versao++;
    alvo.dispatchEvent(new CustomEvent("muda"));
  }, 120);
}

const execucoes = new Map<string, Execucao>();
/** A entrega principal de cada execução (o id dela é o da execução; é ela que conta como "nova"). */
const entregas = new Map<string, EntregaResumida>();
const notificacoes: Notificacao[] = [];
const skills: Skill[] = [];
const tarefas = new Map<string, { feita?: boolean }>();
const emails = new Map<string, { grupo?: string; feito?: boolean; arquivado?: boolean }>();
let entradaPendente = 0;
let hidratada = false;
let marcarHidratada: () => void = () => {};
const HIDRATADA = new Promise<void>((ok) => (marcarHidratada = ok));

const daEntrega = (e: any): EntregaResumida => ({ id: String(e.id), execucao: e.execucao !== undefined ? String(e.execucao) : undefined, titulo: String(e.titulo ?? ""), resumo: e.resumo ? String(e.resumo) : "", caminho: typeof e.caminho === "string" ? e.caminho : undefined, lida: !!e.lida });

function guardarExec(x: any) {
  if (!x || x.id === undefined) return;
  const id = String(x.id);
  const r: Execucao = { ...x, id };
  execucoes.set(id, r);
  if (x.entrega) entregas.set(id, daEntrega({ execucao: id, ...x.entrega }));
}

function trocar<T>(arr: T[], novos: T[]) {
  arr.length = 0;
  arr.push(...novos);
}

async function lerEntrada() {
  try {
    const r = await ponte.get<{ esperando?: unknown[] }>("/api/entrada");
    entradaPendente = Array.isArray(r?.esperando) ? r.esperando.length : 0;
    avisar();
  } catch {
    /* fica o último número */
  }
}
let entradaT: ReturnType<typeof setTimeout> | undefined;
const lerEntradaLogo = () => {
  clearTimeout(entradaT);
  entradaT = setTimeout(lerEntrada, 200);
};

let inicioDoEstado = Date.now();
function aplicarEstado(estado: any) {
  loja.estado = estado;
  inicioDoEstado = Date.now();
  execucoes.clear();
  entregas.clear();
  // a lista das entregas cobre as execuções antigas; a das execuções traz a entrega de cada uma, mais nova
  for (const e of Array.isArray(estado?.entregas) ? estado.entregas : []) {
    const k = String(e.execucao);
    if (!entregas.has(k) || String(e.id) === k) entregas.set(k, daEntrega(e));
  }
  for (const x of Array.isArray(estado?.execucoes) ? estado.execucoes : []) guardarExec(x);
  trocar(notificacoes, Array.isArray(estado?.notificacoes) ? estado.notificacoes : []);
  trocar(skills, (Array.isArray(estado?.skills) ? estado.skills : []).filter((s: any) => s && typeof s.nome === "string"));
  tarefas.clear();
  for (const t of Array.isArray(estado?.tarefas) ? estado.tarefas : []) if (t?.id !== undefined) tarefas.set(String(t.id), t);
  emails.clear();
  for (const m of Array.isArray(estado?.email?.emails) ? estado.email.emails : []) if (m?.id !== undefined) emails.set(String(m.id), m);
}

function upsertOuTira<T>(mapa: Map<string, T>, op: string, id: unknown, dado: any) {
  const k = String(dado?.id ?? id ?? "");
  if (!k) return;
  if (op === "removeu") mapa.delete(k);
  else if (dado && typeof dado === "object") mapa.set(k, { ...(mapa.get(k) || {}), ...dado });
}

async function recarregar() {
  try {
    aplicarEstado(await ponte.get("/api/estado"));
    avisar();
  } catch (err) {
    console.warn("[loja] recarregar", err);
  }
}

function aplicarMuda(m: any) {
  const { recurso, op, id, dado } = m || {};
  if (op === "recarregar" && ["execucoes", "entregas", "notificacoes", "skills", "tarefas", "email"].includes(recurso)) {
    void recarregar();
    return;
  }
  switch (recurso) {
    case "execucoes":
      if (op === "removeu") execucoes.delete(String(id));
      else guardarExec(dado);
      break;
    case "entregas":
      if (dado?.execucao !== undefined) {
        const k = String(dado.execucao);
        const atual = entregas.get(k);
        if (!atual || atual.id === String(dado.id) || String(dado.id) === k) entregas.set(k, daEntrega({ ...(atual || {}), ...dado }));
      }
      break;
    case "notificacoes":
      if (dado && dado.id !== undefined) {
        const k = notificacoes.findIndex((n) => n.id === dado.id);
        if (k >= 0) notificacoes[k] = { ...notificacoes[k], ...dado };
        else notificacoes.unshift(dado);
      }
      break;
    case "skills":
      if (dado?.nome) {
        const k = skills.findIndex((s) => s.nome === dado.nome);
        if (op === "removeu") {
          if (k >= 0) skills.splice(k, 1);
        } else if (k >= 0) skills[k] = { ...skills[k], ...dado };
        else skills.unshift(dado);
      } else if (op === "removeu" && id) {
        const k = skills.findIndex((s) => s.nome === id || s.nome === `/${id}`);
        if (k >= 0) skills.splice(k, 1);
      }
      break;
    case "tarefas":
      upsertOuTira(tarefas, op, id, dado);
      break;
    case "email":
      if (dado && typeof dado === "object" && "envio" in dado) break;
      upsertOuTira(emails, op, id, dado);
      break;
    case "config":
      // o evento traz uma seção (`id`: modelos, servidor, permissões…) com o valor novo dela
      if (dado && typeof dado === "object" && loja.estado) loja.estado.config = { ...(loja.estado.config || {}), ...(typeof id === "string" && id ? { [id]: dado } : dado) };
      break;
    case "preferencias":
      if (dado && loja.estado) loja.estado.preferencias = dado;
      break;
    case "nota":
      if (typeof id === "string" && id.startsWith("entrada/")) lerEntradaLogo();
      if (op === "recarregar") lerEntradaLogo();
      break;
    case "notas":
      lerEntradaLogo();
      break;
    default:
      return;
  }
  avisar();
}

let sseLigado = false;
/** As mudanças do SSE que chegaram durante uma leitura do estado (aplicadas depois dela). */
let fila: Array<() => void> | null = null;

export const loja = {
  /** O `GET /api/estado` mais recente (motor, fuso, config, preferências…). */
  estado: null as any,
  get versao() {
    return versao;
  },
  get motor(): string | null {
    return loja.estado?.motor ?? null;
  },
  em(tipo: Evento, fn: (e: CustomEvent) => void) {
    const h = (e: Event) => fn(e as CustomEvent);
    alvo.addEventListener(tipo, h);
    return () => alvo.removeEventListener(tipo, h);
  },
  exec: (id: string) => execucoes.get(String(id)),
  entrega: (id: string) => entregas.get(String(id)),
  /** Dispara um evento da loja (`entrega`, `notif`…) como se viesse do SSE: os testes de tela usam. */
  avisar,
  /** A data de hoje (`AAAA-MM-DD`) no fuso e no relógio da ponte. */
  hoje(): string {
    const desvio = typeof loja.estado?.agora === "number" ? loja.estado.agora - inicioDoEstado : 0;
    const quando = new Date(Date.now() + desvio);
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: loja.estado?.fuso || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(quando);
    } catch {
      return `${quando.getFullYear()}-${String(quando.getMonth() + 1).padStart(2, "0")}-${String(quando.getDate()).padStart(2, "0")}`;
    }
  },
  get execucoes() {
    return [...execucoes.values()];
  },
  get notificacoes() {
    return notificacoes;
  },
  get skills() {
    return skills;
  },

  // ── os contadores das abas (as mesmas regras da casca de hoje)
  tarefasAbertas: () => [...tarefas.values()].filter((t) => !t.feita).length,
  emailsPrecisam: () => [...emails.values()].filter((x) => x.grupo === "precisa" && !x.feito && !x.arquivado).length,
  entradaPendente: () => entradaPendente,
  entregasNovas: () => [...entregas.values()].filter((e) => !e.lida).length,
  aguardando: () => [...execucoes.values()].filter((r) => r.aprovacao && (r.estado === "aguardando" || r.estado === "interrompida")).length,
  rodando: () => [...execucoes.values()].filter((r) => r.estado === "rodando" || r.estado === "fila").length,
  naoLidas: () => notificacoes.filter((n) => !n.lida).length,

  hidratada: () => HIDRATADA,
  get estaHidratada() {
    return hidratada;
  },

  async carregar() {
    if (!ponte.ligada) return;
    // O SSE abre antes da leitura do estado, e o que chega por ele enquanto a leitura não volta fica guardado e é
    // aplicado depois dela: o estado pode ter sido montado antes dessas mudanças (sem isto, elas se perdiam).
    fila = [];
    if (!sseLigado) {
      sseLigado = true;
      const ouvir = (canal: string, fn: (d: any) => void) => ponte.em(canal, (d) => (fila ? fila.push(() => fn(d)) : fn(d)));
      ouvir("muda", aplicarMuda);
      ouvir("entrega", (d) => {
        if (!d?.id) return;
        if (d.etapas) guardarExec(d);
        else if (d.entrega) entregas.set(String(d.id), daEntrega({ execucao: d.id, ...d.entrega }));
        const r = execucoes.get(String(d.id));
        const en = entregas.get(String(d.id));
        if (en) avisar("entrega", { id: String(d.id), titulo: r?.titulo, entrega: en });
        avisar();
      });
      ouvir("notif", (d) => {
        if (d && d.id !== undefined && !notificacoes.some((n) => n.id === d.id)) notificacoes.unshift(d);
        avisar("notif", d);
        avisar();
      });
    }
    try {
      aplicarEstado(await ponte.get("/api/estado"));
    } finally {
      const guardadas = fila;
      fila = null;
      for (const f of guardadas) {
        try {
          f();
        } catch (err) {
          console.error("[loja] SSE", err);
        }
      }
    }
    if (!hidratada) {
      hidratada = true;
      marcarHidratada();
    }
    void lerEntrada();
    avisar();
  },

  /** `POST /api/execucoes`. Devolve a execução da ponte (ou `null`, com o evento `erro`). */
  async criar(pedido: string, corpo: Record<string, unknown>): Promise<Execucao | null> {
    try {
      const x = await ponte.post("/api/execucoes", { pedido, ...corpo });
      guardarExec(x);
      avisar();
      return execucoes.get(String(x.id)) ?? null;
    } catch (e: any) {
      avisar("erro", { mensagem: `O pedido não chegou ao Claude: ${e?.message || "a ponte recusou."}` });
      return null;
    }
  },

  async cancelar(id: string) {
    try {
      guardarExec(await ponte.post(`/api/execucoes/${encodeURIComponent(id)}/cancelar`));
      avisar();
    } catch (e: any) {
      avisar("erro", { mensagem: `Não deu para cancelar: ${e?.message || "a ponte recusou."}` });
    }
  },

  /** Abrir o sino marca todos os avisos como lidos (otimista: se a ponte recusar, voltam). */
  async lerNotificacoes() {
    const alvos = notificacoes.filter((n) => !n.lida);
    if (!alvos.length) return;
    alvos.forEach((n) => (n.lida = true));
    avisar();
    try {
      await ponte.post("/api/notificacoes/lidas", {});
    } catch (e: any) {
      alvos.forEach((n) => (n.lida = false));
      avisar();
      avisar("erro", { mensagem: `Não deu para marcar os avisos como lidos: ${e?.message || "a ponte recusou."}` });
    }
  },
};
