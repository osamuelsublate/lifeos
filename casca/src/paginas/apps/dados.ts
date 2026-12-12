// Os apps na casca nova (a mesma lógica de clientes/apps.js da casca antiga e paginas/_apps.js, em TypeScript): a lista
// vem da fatia `apps` de `GET /api/estado` e de `GET /api/apps`; o estado de um app plugin chega na resposta de cada
// botão e no SSE `app` `{ slug, app }` (os eventos do Docker); `muda` de `apps` relê a lista.
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

export type EstadoDoPlugin = "ligado" | "ligando" | "desligado" | "erro";
export type EstadoGeral = EstadoDoPlugin | "parcial";
export const ESTADOS: Record<EstadoGeral, { nome: string; cls: string }> = {
  ligado: { nome: "Ligado", cls: "sucesso" },
  ligando: { nome: "Ligando", cls: "atencao" },
  parcial: { nome: "Ligado em parte", cls: "atencao" },
  desligado: { nome: "Desligado", cls: "neutro" },
  erro: { nome: "Com erro", cls: "perigo" },
};
/** O sandbox do iframe de um app (a tela e o cartão do Início). */
export const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals";

export interface App {
  id: string;
  nome: string;
  ic: string;
  desc: string;
  categoria: string;
  pasta: string | null;
  skill: string | null;
  skills: string[];
  notas: number | null;
  manifesto: any;
  novo?: boolean;
  /** Um app de projeto (o Criativos): ainda abre pela compatibilidade. */
  projeto: any | null;
  /** O widget desenhado pelo Claude (`widget.html`). */
  widgetVista: boolean;
  plugin: { estado: EstadoDoPlugin; erro: string | null; url: string | null; widget: string | null; versao: string } | null;
  planejamento: { etapa: number; plano: boolean; onda: string | null } | null;
}

/** Um manifesto na forma da lista. */
export function appDoManifesto(m: any): App {
  const base = { id: String(m.slug), nome: String(m.nome ?? m.slug), ic: String(m.icone || "apps"), desc: String(m.descricao || ""), manifesto: m, widgetVista: false, projeto: null, plugin: null, planejamento: null };
  if (m?.tipo === "plugin") {
    if (m.estado === "planejamento")
      return { ...base, categoria: "", pasta: null, skill: null, skills: [], notas: null, planejamento: { etapa: Number(m.planejamento?.etapa) || 1, plano: !!m.planejamento?.plano, onda: m.planejamento?.onda || null } };
    return { ...base, categoria: "", pasta: null, skill: null, skills: [], notas: null, plugin: { estado: (["ligado", "ligando", "desligado", "erro"].includes(m.estado) ? m.estado : "desligado") as EstadoDoPlugin, erro: m.erro || null, url: m.url || null, widget: m.widget || null, versao: m.versao || "" } };
  }
  return {
    ...base,
    categoria: String(m.categoria || ""),
    pasta: m.pasta || null,
    skill: m.skill || null,
    skills: m.skills?.length ? m.skills : m.skill ? [m.skill] : [],
    notas: m.notas ?? null,
    widgetVista: !!(m.widget_vista ?? m.widgetVista),
    projeto: m.projeto && typeof m.projeto === "object" ? m.projeto : null,
  };
}

export const textoDoPlanejamento = (a: App) => `em planejamento · ${a.planejamento?.plano ? "plano pronto" : `etapa ${a.planejamento?.etapa || 1} de 7`}`;
export const estadoDoPlugin = (a: App): EstadoDoPlugin => a.plugin?.estado || "desligado";
/** Os serviços do app (`{ nome, estado, erro }`, o principal primeiro). */
export const servicosDoPlugin = (a: App): Array<{ nome: string; estado: EstadoDoPlugin; erro: string | null }> =>
  (Array.isArray(a.manifesto?.servicos) ? a.manifesto.servicos : [])
    .filter((x: any) => x && typeof x.nome === "string")
    .map((x: any) => ({ nome: x.nome, estado: ["ligado", "ligando", "desligado", "erro"].includes(x.estado) ? x.estado : "desligado", erro: x.erro || null }));
/** O do principal, ou `parcial` quando ele está ligado e outro serviço não. */
export function estadoGeralDoPlugin(a: App): EstadoGeral {
  const e = estadoDoPlugin(a);
  return e === "ligado" && servicosDoPlugin(a).some((x) => x.estado !== "ligado") ? "parcial" : e;
}
/**
 * O erro inteiro do app, para o cartão (onda 8.1): o do app quando ele está com erro; ligado em parte, o de cada serviço
 * que caiu (`nome: erro`). `null` quando não há.
 */
export function erroDoPlugin(a: App): string | null {
  if (!a.plugin) return null;
  const e = estadoGeralDoPlugin(a);
  if (e === "erro") return a.plugin.erro || servicosDoPlugin(a).find((x) => x.erro)?.erro || null;
  if (e === "parcial")
    return (
      servicosDoPlugin(a)
        .filter((x) => x.estado !== "ligado" && x.erro)
        .map((x) => `${x.nome}: ${x.erro}`)
        .join("\n") || null
    );
  return null;
}
/** Só um endereço do portão dos apps, no próprio computador, entra no iframe. */
export function urlLocal(u: unknown): string | null {
  if (typeof u !== "string") return null;
  try {
    const x = new URL(u);
    return x.protocol === "http:" && x.hostname === "127.0.0.1" && x.port && x.pathname.startsWith("/apps/") ? x.href : null;
  } catch {
    return null;
  }
}
/** O tema do LifeOS agora: a tela e o cartão de um app recebem `?tema=` ao abrir e `{ tipo: "tema", tema }` a cada troca. */
export const temaAgora = () => (document.documentElement.dataset.tema === "claro" ? "claro" : "escuro");
export function comTema(u: string) {
  try {
    const x = new URL(u);
    x.searchParams.set("tema", temaAgora());
    return x.href;
  } catch {
    return u;
  }
}

// ------------------------------------------------------------------ a lista
let apps: App[] = [];
let invalidos: Array<{ slug: string; tipo?: string; motivos: string[] }> = [];
let docker: { ok: boolean; mensagem?: string; como?: string } | null = null;
let lido = false;
const novos = new Set<string>();
const ouvintes = new Set<() => void>();
let versao = 0;
function avisar() {
  versao++;
  ouvintes.forEach((f) => f());
}
function porLista(manifestos: any[]) {
  apps = manifestos.filter((m) => m?.slug).map((m) => ({ ...appDoManifesto(m), novo: novos.has(m.slug) }));
}
let hidratadoDe: unknown = null;
function hidratar() {
  const e = loja.estado;
  if (!e || e === hidratadoDe) return;
  hidratadoDe = e;
  const f = e.apps && typeof e.apps === "object" ? e.apps : { apps: [] };
  porLista(Array.isArray(f.apps) ? f.apps : []);
  invalidos = Array.isArray(f.invalidos) ? f.invalidos : [];
  docker = f.docker && typeof f.docker === "object" ? f.docker : null;
  lido = true;
  avisar();
}

let recarregando: Promise<void> | null = null;
/** Pede a lista de novo à ponte (e o estado do Docker). */
export function recarregarApps() {
  recarregando ||= ponte
    .get("/api/apps")
    .then(
      (r) => {
        porLista(Array.isArray(r?.apps) ? r.apps : []);
        invalidos = Array.isArray(r?.invalidos) ? r.invalidos : [];
        docker = r?.docker && typeof r.docker === "object" ? r.docker : null;
        lido = true;
        avisar();
      },
      () => {},
    )
    .finally(() => {
      recarregando = null;
    });
  return recarregando;
}
/** Um estado novo de um app plugin (a resposta de um botão ou o SSE): troca na lista. */
function aplicarPlugin(r: any) {
  if (!r || r.tipo !== "plugin" || !r.slug) return;
  const novo = appDoManifesto(r);
  const k = apps.findIndex((x) => x.id === r.slug);
  apps = k >= 0 ? apps.map((x, i) => (i === k ? { ...x, ...novo, novo: x.novo } : x)) : [...apps, novo];
  avisar();
}

let ligado = false;
function ligar() {
  hidratar();
  if (ligado || !ponte.ligada) return;
  ligado = true;
  loja.em("muda", hidratar);
  ponte.em("muda", (m) => {
    if (m?.recurso !== "apps") return;
    if (m.op === "removeu" && m.id) {
      apps = apps.filter((a) => a.id !== m.id);
      avisar();
      return;
    }
    if (m.op === "criou" && m.id) novos.add(String(m.id));
    if (m.dado?.dados) return; // um registro de um app de notas mudou: a lista é a mesma
    void recarregarApps();
  });
  ponte.em("app", (d) => {
    if (d && typeof d.slug === "string") aplicarPlugin(d.app);
  });
}

export const listaDeApps = {
  get versao() {
    return versao;
  },
  assinar(f: () => void) {
    ligar();
    ouvintes.add(f);
    return () => ouvintes.delete(f);
  },
  /** A lista (vazia até a loja hidratar). */
  get apps(): App[] {
    ligar();
    return apps;
  },
  get invalidos() {
    return invalidos;
  },
  get docker() {
    return docker;
  },
  /** A lista já chegou da ponte. */
  get lido() {
    ligar();
    return lido;
  },
  app: (id: string) => {
    ligar();
    return apps.find((a) => a.id === id) || null;
  },
};

// ------------------------------------------------------------------ as ações
/** Ligar, desligar ou reiniciar um app plugin. Devolve o app com o estado novo, já aplicado. */
export async function acaoNoPlugin(slug: string, acao: "ligar" | "desligar" | "reiniciar") {
  const r = await ponte.post(`/api/apps/${encodeURIComponent(slug)}/${acao}`, {});
  aplicarPlugin(r);
  return r;
}
/** As últimas linhas do log (de todos os serviços ou só de `servico`) e os serviços do app. */
export async function logsDoPlugin(slug: string, { linhas = 200, servico = null as string | null } = {}) {
  const q = new URLSearchParams({ linhas: String(linhas) });
  if (servico) q.set("servico", servico);
  const r = await ponte.get(`/api/apps/${encodeURIComponent(slug)}/logs?${q}`);
  return { linhas: (Array.isArray(r?.linhas) ? r.linhas : []) as string[], servicos: (Array.isArray(r?.servicos) ? r.servicos : []) as string[] };
}
/** Instala um app plugin pelo modelo (`exemplo` ou `exemplo-worker`): a ponte copia e sobe; o estado chega pelo SSE. */
export async function instalarPlugin(slug: string) {
  const r = await ponte.post(`/api/apps/${encodeURIComponent(slug)}/instalar`, {});
  aplicarPlugin(r);
  void recarregarApps();
  return r;
}

/** Os apps fixados no menu principal (`apps_fixados` das preferências). */
export function fixados(): string[] {
  const p = loja.estado?.preferencias?.apps_fixados;
  return (Array.isArray(p) ? p : []).filter((id: unknown) => typeof id === "string" && apps.some((a) => a.id === id));
}
/** Fixa ou solta um app (otimista; se a ponte recusar, volta e `aoFalhar` recebe o erro). */
export async function fixar(id: string, sim: boolean, aoFalhar: (e: Error) => void) {
  const prefs = loja.estado?.preferencias;
  const antes: string[] = Array.isArray(prefs?.apps_fixados) ? [...prefs.apps_fixados] : [];
  const v = antes.filter((x) => x !== id);
  if (sim) v.push(id);
  if (prefs) prefs.apps_fixados = v;
  avisar();
  try {
    const r = await ponte.api("PATCH", `/api/apps/${encodeURIComponent(id)}`, { fixado: sim });
    if (prefs && Array.isArray(r?.apps_fixados)) prefs.apps_fixados = r.apps_fixados;
    avisar();
  } catch (e: any) {
    if (prefs) prefs.apps_fixados = antes;
    avisar();
    aoFalhar(e);
  }
}
