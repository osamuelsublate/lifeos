// A caixa do E-mail na casca nova: a mesma lógica de clientes/email.js, da casca antiga em TypeScript, sobre a ponte.
//
// - O cache começa pela fatia `email` de `GET /api/estado` (os cabeçalhos da caixa de entrada; a loja da casca guarda o
//   estado). As outras pastas, a busca e as páginas seguintes vêm de `GET /api/email?pasta=&grupo=&q=&pagina=`, sob
//   demanda; o corpo, de `GET /api/email/:id`.
// - As ações (arquivar, adiar, estrela, lido, feito) são otimistas: mudam o cache na hora e vão a
//   `POST /api/email/acoes`; com o Gmail, cada uma fica "pendente" até o lote confirmar (SSE `recurso: "acoes"`). Se a
//   ponte recusar, o cache volta e sai o aviso de erro.
// - Enviar é `POST /api/email/enviar`, só no clique da pessoa (o clique é o ok). O que uma rotina quer enviar espera em
//   Aprovações.
//
// O conteúdo de um e-mail é de terceiros: aqui ele é só dado. Os pedidos ao Claude levam o id e o endereço (`limpo`),
// nunca o texto do e-mail.
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

export interface Email {
  id: string;
  de: string;
  end: string;
  assunto: string;
  trecho: string;
  grupo: string;
  hora: string;
  dia?: string;
  lido?: boolean;
  feito?: boolean;
  arquivado?: boolean;
  estrela?: boolean;
  adiado?: string | null;
  adiadoAte?: number | null;
  dominio?: string | null;
  triado?: boolean;
  quando?: number;
  resumo?: string;
  rascunho?: string;
  curto?: string;
  formal?: string;
  semRascunho?: string;
  corpo?: string[];
  anexos?: string[];
  decisoes?: Array<{ txt: string; rascunho?: string }>;
  liga?: Array<{ txt: string; rota?: string }>;
  suspeito?: boolean;
  respondido?: boolean;
  exec?: string;
  [k: string]: unknown;
}

export interface Enviado {
  para?: string;
  assunto?: string;
  trecho?: string;
  hora?: string;
  estado?: string;
  id?: string;
}

export interface Envio {
  id?: string;
  estado: string;
  texto: string;
  quando: number;
  erro: string | null;
}

export interface Dominio {
  id: string;
  nome: string;
  cor: string;
}

export const GRUPOS = [
  { id: "precisa", nome: "Precisa de você", ic: "flag", cls: "marca" },
  { id: "pessoal", nome: "Pessoal", ic: "heart", cls: "feito" },
  { id: "trabalho", nome: "Trabalho", ic: "laptop", cls: "link" },
  { id: "financas", nome: "Finanças", ic: "wallet", cls: "sucesso" },
  { id: "news", nome: "Newsletters", ic: "file", cls: "" },
] as const;
export const grupoDe = (id?: string) => GRUPOS.find((g) => g.id === id) ?? GRUPOS[1];

export type Pasta = "entrada" | "estrela" | "adiados" | "rascunhos" | "enviados" | "todos";
export const PASTAS: Array<[Pasta, string, string]> = [
  ["entrada", "Caixa de entrada", "inbox"],
  ["estrela", "Com estrela", "sparkle"],
  ["adiados", "Adiados", "clock"],
  ["rascunhos", "Rascunhos do Claude", "pencil"],
  ["enviados", "Enviados", "send"],
  ["todos", "Todos os e-mails", "mail"],
];
export const POR_PAGINA = 50;
export const UM_ANO = 365 * 864e5;

const TERMINAIS = new Set(["feito", "erro", "cancelado", "interrompida", "aguardando"]);
const DETALHE = ["corpo", "curto", "formal", "decisoes", "liga"];

const emails: Email[] = [];
const porId = new Map<string, Email>();

interface Lista {
  ids?: string[];
  itens?: Enviado[];
  total?: number;
  paginas?: number;
  geracao: number;
  carregando: boolean;
  erro?: string | null;
}

const S = {
  modo: null as string | null, // 'demonstracao' | 'espelho'
  resumo: null as any, // GET /api/email/caixas
  atualizando: false,
  geracao: 0,
  listas: new Map<string, Lista>(),
  detalhes: new Set<string>(),
  buscandoDetalhe: new Map<string, Promise<void> | null>(),
  ausentes: new Set<string>(),
  pendentes: new Map<string, Set<string>>(),
  antes: new Map<string, { email: string; campos: Record<string, unknown> }>(),
  envios: new Map<string, Envio>(),
  ultimaLeitura: 0,
  dominios: [] as Dominio[],
  estadoVisto: null as unknown,
};

// ---------------------------------------------------------------- quem ouve (useSyncExternalStore)
const ouvintes = new Set<() => void>();
let versao = 0;
let agendado = false;
function avisar() {
  if (agendado) return;
  agendado = true;
  queueMicrotask(() => {
    agendado = false;
    versao++;
    ouvintes.forEach((f) => f());
  });
}
function erro(mensagem: string) {
  ouvintesDeErro.forEach((f) => f(mensagem));
}
const ouvintesDeErro = new Set<(m: string) => void>();

export const limpo = (s: unknown) => String(s ?? "").replace(/[^\w.@:+-]/g, "").slice(0, 200);

function reindexar() {
  porId.clear();
  for (const m of emails) porId.set(m.id, m);
}
function trocar(novos: Email[]) {
  const velhos = new Map(emails.map((m) => [m.id, m]));
  emails.length = 0;
  for (const n of novos) {
    const v = velhos.get(n.id);
    if (v) {
      for (const k of Object.keys(v)) if (!(k in n) && !DETALHE.includes(k)) delete v[k];
      Object.assign(v, n);
      emails.push(v);
    } else emails.push({ ...n });
  }
  reindexar();
}
function upsert(dado: any): Email | null {
  if (!dado?.id) return null;
  let m = porId.get(dado.id);
  if (m) Object.assign(m, dado);
  else {
    m = { ...dado } as Email;
    emails.push(m);
    porId.set(m.id, m);
  }
  S.ausentes.delete(m.id);
  return m;
}
function tirar(id: string) {
  const k = emails.findIndex((m) => m.id === id);
  if (k >= 0) emails.splice(k, 1);
  porId.delete(id);
}

// ---------------------------------------------------------------- as pastas (o mesmo filtro da ponte, para o otimista)
export const naCaixa = (m: Email) => !m.feito && !m.arquivado;
export const FILTRO: Record<Pasta, (m: Email) => boolean> = {
  entrada: (m) => naCaixa(m) && !m.adiado,
  estrela: (m) => !!m.estrela,
  adiados: (m) => !!m.adiado && naCaixa(m),
  rascunhos: (m) => !!m.rascunho && naCaixa(m),
  enviados: () => false,
  todos: () => true,
};
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const bate = (m: Email, q: string) => !q || semAcento(`${m.de} ${m.end} ${m.assunto} ${m.trecho}`).includes(semAcento(q));

// ---------------------------------------------------------------- o adiar (o mesmo rótulo da ponte)
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function rotuloDoAdiar(ms: number) {
  const d = new Date(ms);
  const hoje = new Date();
  const hh = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const dias = Math.round((+new Date(d.getFullYear(), d.getMonth(), d.getDate()) - +new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 864e5);
  if (dias === 0) return `hoje, ${hh}`;
  if (dias === 1) return `amanhã, ${hh}`;
  if (dias > 1 && dias < 7) return `${DIAS[d.getDay()]}, ${hh}`;
  return `${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== hoje.getFullYear() ? ` ${d.getFullYear()}` : ""}, ${hh}`;
}
export function amanhaAs8() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

export type Acao = "arquivar" | "lido" | "estrela" | "feito" | "adiar";
interface OpcoesDaAcao {
  valor?: boolean;
  ate?: number;
}
function mudancaDe(m: Email, acao: Acao, { valor, ate }: OpcoesDaAcao = {}): Record<string, unknown> | null {
  switch (acao) {
    case "arquivar":
      return m.arquivado && !m.adiado ? null : { arquivado: true, adiado: null };
    case "lido": {
      const v = valor ?? true;
      return m.lido === v ? null : { lido: v };
    }
    case "estrela": {
      const v = valor ?? !m.estrela;
      return m.estrela === v ? null : { estrela: v };
    }
    case "feito": {
      const v = valor ?? !m.feito;
      return m.feito === v ? null : v ? { feito: true, adiado: null } : { feito: false };
    }
    case "adiar": {
      const t = ate ?? amanhaAs8();
      return { adiado: rotuloDoAdiar(t), adiadoAte: t, arquivado: false };
    }
    default:
      return null;
  }
}
const copiaDe = (m: Email, campos: Record<string, unknown>) => Object.fromEntries(Object.keys(campos).map((k) => [k, m[k] ?? null]));
const VERBO: Record<string, string> = { arquivar: "Arquivar", lido: "Marcar como lido", estrela: "A estrela", feito: "Marcar como feito", adiar: "Adiar" };
const OP_DO_VERBO: Record<string, string> = { "email.arquivar": "arquivar", "email.lido": "marcar como lido", "email.estrela": "mudar a estrela", "email.marcador": "marcar como feito", "email.mover": "mover", "email.adiar": "adiar", "email.rascunho": "guardar o rascunho" };

// ---------------------------------------------------------------- as listas (os domínios, que são os marcadores)
const CORES: Record<string, string> = { azul: "var(--link)", verde: "var(--sucesso)", amarelo: "var(--atencao)", roxo: "var(--feito)", laranja: "var(--marca)", vermelho: "var(--perigo)", rosa: "#e87ba4", agua: "#1baf7a", cinza: "var(--fg-suave)" };
const COR_PADRAO: Record<string, string> = { trabalho: "var(--link)", saude: "var(--sucesso)", casa: "var(--atencao)", financas: "var(--feito)", pessoas: "var(--marca)", estudos: "var(--fg-suave)", lazer: "var(--perigo)" };
/** Uma cor que pode ir para `style`: `#rgb…` ou `var(--nome)`; o resto vira a neutra (a cor vem de um arquivo do cofre). */
export function corSegura(c: unknown) {
  const n = String(c || "").trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(n) || /^var\(--[a-z0-9-]+\)$/.test(n) ? n : "var(--neutro)";
}
function corDaPaleta(c: unknown, id: string) {
  const n = String(c || "").trim();
  if (!n) return COR_PADRAO[id] || "var(--neutro)";
  return CORES[semAcento(n)] || corSegura(n);
}
function lerDominios(listas: unknown) {
  if (!Array.isArray(listas)) return;
  S.dominios = listas
    .filter((l: any) => l && typeof l.id === "string" && !l.arquivada)
    .map((l: any) => ({ id: l.id, nome: String(l.nome ?? l.id), cor: corDaPaleta(l.cor, l.id) }));
}
export const dominio = (id?: string | null) => (id ? S.dominios.find((d) => d.id === id) ?? null : null);

// ---------------------------------------------------------------- buscar na ponte
function buscarLista(chave: string, f: { pasta: Pasta; grupo: string | null; q: string; dominio: string | null; pagina: number }, velha?: Lista): Lista {
  const e: Lista = { ...(velha || {}), carregando: true, geracao: S.geracao };
  S.listas.set(chave, e);
  const qs = new URLSearchParams({ pasta: f.pasta, pagina: String(f.pagina), porPagina: String(POR_PAGINA) });
  if (f.grupo) qs.set("grupo", f.grupo);
  if (f.dominio) qs.set("dominio", f.dominio);
  if (f.q) qs.set("q", f.q);
  const g = S.geracao;
  setTimeout(
    () => {
      if (S.listas.get(chave) !== e) return;
      ponte
        .get(`/api/email?${qs}`)
        .then(
          (r: any) => {
            if (f.pasta === "enviados") e.itens = r.emails || [];
            else {
              for (const m of r.emails || []) upsert(m);
              e.ids = (r.emails || []).map((m: Email) => m.id);
            }
            Object.assign(e, { total: r.total, paginas: r.paginas, erro: null });
          },
          (err) => {
            e.erro = err?.message || "a ponte não respondeu.";
          },
        )
        .finally(() => {
          e.carregando = false;
          e.geracao = g;
          avisar();
        });
    },
    f.q ? 220 : 0, // a busca espera a pessoa parar de digitar um instante
  );
  return e;
}

let resumoAgendado: ReturnType<typeof setTimeout> | null = null;
function lerResumo() {
  if (!ponte.ligada || resumoAgendado) return;
  resumoAgendado = setTimeout(async () => {
    resumoAgendado = null;
    try {
      S.resumo = await ponte.get("/api/email/caixas");
      S.modo = S.resumo?.modo ?? S.modo;
      avisar();
    } catch {
      /* fica o que tinha */
    }
  }, 150);
}

/** Lê de novo a caixa de entrada inteira (depois que o Claude atualizou o espelho). */
async function recarregar() {
  try {
    const todos: Email[] = [];
    for (let p = 1; p <= 6; p++) {
      const r: any = await ponte.get(`/api/email?pasta=todos&pagina=${p}&porPagina=200`).catch(() => null);
      if (!r) break;
      todos.push(...(r.emails || []).filter(naCaixa));
      if (p >= r.paginas) break;
    }
    const vieram = new Set(todos.map((m) => m.id));
    for (const m of [...emails]) if (naCaixa(m) && !vieram.has(m.id) && !S.pendentes.has(m.id)) tirar(m.id);
    for (const m of todos) upsert(m);
  } catch {
    /* a próxima leitura corrige */
  }
  S.listas.clear();
  S.geracao++;
  lerResumo();
  avisar();
}

function marcarPendente(email: string, acao: string) {
  if (!S.pendentes.has(email)) S.pendentes.set(email, new Set());
  S.pendentes.get(email)!.add(acao);
}
function soltarPendente(email: string, acao: string) {
  const s = S.pendentes.get(email);
  if (!s) return;
  s.delete(acao);
  if (!s.size) S.pendentes.delete(email);
}

/** A fatia `email` (e as `listas`) de um `GET /api/estado` novo. */
function carregar(estado: any) {
  S.estadoVisto = estado;
  lerDominios(estado?.listas);
  const fatia = estado?.email;
  if (!fatia) return;
  S.modo = fatia.modo || "demonstracao";
  S.atualizando = !!fatia.atualizando;
  trocar(Array.isArray(fatia.emails) ? fatia.emails : []);
  S.listas.clear();
  S.geracao++;
  S.pendentes.clear();
  for (const a of Array.isArray(estado?.acoes) ? estado.acoes : [])
    if (a.recurso === "email" && a.op !== "email.enviar" && (a.estado === "pendente" || a.estado === "enviada")) marcarPendente(a.alvo, a.id);
  lerResumo();
  avisar();
}

function aoMudarAcao(a: any) {
  if (a.op === "email.enviar") return; // o envio avisa pelo recurso `email` (`{ envio, estado }`)
  if (a.estado === "pendente" || a.estado === "enviada") {
    marcarPendente(a.alvo, a.id);
    avisar();
    return;
  }
  const alvo = a.op === "email.rascunho" ? null : a.alvo;
  if (alvo) soltarPendente(alvo, a.id);
  const antes = S.antes.get(a.id);
  S.antes.delete(a.id);
  if (a.estado === "falhou" || a.estado === "desfeita") {
    const m = alvo && porId.get(alvo);
    if (m && antes) Object.assign(m, antes.campos);
    const assunto = m?.assunto ? ` “${m.assunto.slice(0, 60)}”` : "";
    if (a.estado === "falhou") erro(`Não deu para ${OP_DO_VERBO[a.op] || "fazer isso"}${assunto} no Gmail${a.erro ? `: ${a.erro}` : "."} A mudança foi desfeita.`);
  }
  S.geracao++;
  lerResumo();
  avisar();
}

function aoMudarEnvio(d: any) {
  for (const [email, env] of S.envios) {
    if (env.id !== d.envio) continue;
    env.estado = d.estado;
    env.erro = d.erro || null;
    if (d.estado === "falhou") {
      const m = porId.get(email);
      erro(`O e-mail${m?.assunto ? ` para “${m.de}”` : ""} não saiu${d.erro ? `: ${d.erro}` : "."} O texto continua na resposta.`);
    }
  }
  S.geracao++;
  avisar();
}

let ligada = false;
/** Liga a caixa ao estado da loja e ao SSE (uma vez, na primeira vez que a página abre). */
function ligar() {
  if (ligada || !ponte.ligada) return;
  ligada = true;
  void loja.hidratada().then(() => {
    if (loja.estado && loja.estado !== S.estadoVisto) carregar(loja.estado);
  });
  // a loja leu o estado de novo (a ponte voltou): a caixa também
  loja.em("muda", () => {
    if (loja.estado && loja.estado !== S.estadoVisto) carregar(loja.estado);
    else avisar(); // as execuções (o envio que espera o ok, o rascunho pedido) mudaram
  });
  ponte.em("muda", (m: any) => {
    const { recurso, op, id, dado } = m || {};
    if (recurso === "email") {
      if (op === "recarregar") {
        void recarregar();
        return;
      }
      if (dado && typeof dado === "object" && "envio" in dado) {
        aoMudarEnvio(dado);
        return;
      }
      if (op === "removeu") tirar(String(id));
      else if (dado?.id) upsert(dado);
      S.geracao++;
      lerResumo();
      avisar();
    } else if (recurso === "acoes" && dado?.recurso === "email") aoMudarAcao(dado);
    else if (recurso === "espelho" && id === "email" && dado) {
      const era = S.atualizando;
      S.atualizando = !!dado.atualizando;
      if (era && !S.atualizando) void recarregar();
      else avisar();
    } else if (recurso === "listas") {
      if (dado?.id) {
        const k = S.dominios.findIndex((d) => d.id === dado.id);
        if (dado.arquivada || op === "removeu") {
          if (k >= 0) S.dominios.splice(k, 1);
        } else {
          const d = { id: dado.id, nome: String(dado.nome ?? dado.id), cor: corDaPaleta(dado.cor, dado.id) };
          if (k >= 0) S.dominios[k] = d;
          else S.dominios.push(d);
        }
        avisar();
      }
    }
  });
}

// ---------------------------------------------------------------- a fachada que a página usa
export const caixa = {
  ligar,
  assinar(f: () => void) {
    ouvintes.add(f);
    return () => ouvintes.delete(f);
  },
  get versao() {
    return versao;
  },
  aoErro(f: (m: string) => void) {
    ouvintesDeErro.add(f);
    return () => ouvintesDeErro.delete(f);
  },
  get emails() {
    return emails;
  },
  /** A caixa já leu o estado da ponte (antes disso, a lista mostra "Lendo a caixa…" em vez de uma parte dela). */
  get pronta() {
    return S.estadoVisto !== null || !ponte.ligada;
  },
  get dominios() {
    return S.dominios;
  },
  /** `demonstracao` (a ponte sem o Gmail) ou `espelho` (o Gmail pelo conector). */
  get modo() {
    return S.modo;
  },
  get atualizando() {
    return S.atualizando;
  },
  email: (id: string) => porId.get(id) || null,
  ausente: (id: string) => S.ausentes.has(id),
  pendente: (id: string) => (S.pendentes.get(id)?.size || 0) > 0,
  get nPendentes() {
    let n = 0;
    for (const s of S.pendentes.values()) n += s.size;
    return n;
  },
  envio: (id: string) => S.envios.get(id) || null,
  totalDaPasta: (id: string): number | null => S.resumo?.pastas?.find((p: any) => p.id === id)?.total ?? null,

  /** A lista de uma pasta: o que o cache já tem na hora, e a página da ponte quando chegar. */
  listar({ pasta = "entrada" as Pasta, grupo = null as string | null, q = "", dominio = null as string | null, pagina = 1 } = {}): { itens: Array<Email | Enviado>; total: number; paginas: number; carregando: boolean; erro?: string | null } {
    const f = FILTRO[pasta] || FILTRO.entrada;
    const local = () => emails.filter((m) => f(m) && (!grupo || m.grupo === grupo) && (!dominio || m.dominio === dominio) && bate(m, q));
    const chave = JSON.stringify([pasta, grupo, q, dominio, pagina]);
    let e = S.listas.get(chave);
    if (!e || (e.geracao !== S.geracao && !e.carregando)) e = buscarLista(chave, { pasta, grupo, q, dominio, pagina }, e);
    if (pasta === "enviados") return { itens: e.itens || [], total: e.total ?? 0, paginas: e.paginas ?? 1, carregando: e.carregando && !e.itens, erro: e.erro };
    if (!e.ids) {
      const l = pasta === "entrada" || pasta === "adiados" || pasta === "rascunhos" ? local() : [];
      return { itens: l.slice(0, POR_PAGINA), total: l.length, paginas: Math.max(1, Math.ceil(l.length / POR_PAGINA)), carregando: e.carregando, erro: e.erro };
    }
    const vistos = new Set(e.ids);
    const itens = e.ids.map((id) => porId.get(id)).filter((m): m is Email => !!m && f(m) && (!grupo || m.grupo === grupo) && (!dominio || m.dominio === dominio));
    if (pagina === 1 && !q) for (const m of local()) if (!vistos.has(m.id) && S.pendentes.has(m.id)) itens.unshift(m);
    return { itens, total: Math.max(itens.length, (e.total ?? 0) - (e.ids.length - itens.length)), paginas: e.paginas ?? 1, carregando: false, erro: e.erro };
  },

  /** O e-mail aberto: o cabeçalho do cache na hora, o corpo da ponte (`GET /api/email/:id`) quando chegar. */
  abrir(id: string): Email | null {
    const m = porId.get(id) || null;
    if (!ponte.ligada || S.detalhes.has(id) || S.buscandoDetalhe.has(id)) return m;
    const p = ponte
      .get(`/api/email/${encodeURIComponent(id)}`)
      .then(
        (d) => {
          upsert(d);
          S.detalhes.add(id);
        },
        (e) => {
          if (e?.status === 404) {
            S.ausentes.add(id);
            S.detalhes.add(id);
          } else S.buscandoDetalhe.set(id, null);
        },
      )
      .finally(() => {
        if (S.buscandoDetalhe.get(id)) S.buscandoDetalhe.delete(id);
        avisar();
      });
    S.buscandoDetalhe.set(id, p);
    return m;
  },
  carregandoCorpo: (id: string) => ponte.ligada && !S.detalhes.has(id),

  /** Uma ação tipo A em um ou mais e-mails. Otimista; se a ponte recusar, volta e sai o aviso. */
  async agir(acao: Acao, ids: string[], opcoes: OpcoesDaAcao = {}): Promise<{ ok: boolean; emails?: Email[] }> {
    const alvos = ids.map((id) => porId.get(id)).filter((m): m is Email => !!m);
    const planos = alvos.map((m) => ({ m, mud: mudancaDe(m, acao, opcoes) })).filter((x): x is { m: Email; mud: Record<string, unknown> } => !!x.mud);
    if (!planos.length) return { ok: true, emails: [] };
    const antes = planos.map(({ m, mud }) => ({ m, campos: copiaDe(m, mud) }));
    for (const { m, mud } of planos) Object.assign(m, mud);
    S.geracao++;
    avisar();
    const corpo = {
      acao,
      ids: planos.map((x) => x.m.id),
      ...(opcoes.valor !== undefined ? { valor: opcoes.valor } : {}),
      ...(acao === "adiar" && opcoes.ate ? { ate: new Date(opcoes.ate).toISOString() } : {}),
    };
    try {
      const r: any = await ponte.post("/api/email/acoes", corpo);
      for (const e of r.emails || []) upsert(e);
      for (const a of r.acoes || []) {
        if (a.estado !== "pendente" && a.estado !== "enviada") continue;
        const x = antes.find((y) => y.m.id === a.alvo);
        if (x) S.antes.set(a.id, { email: a.alvo, campos: x.campos });
        marcarPendente(a.alvo, a.id);
      }
      if (r.erro) erro(`Uma parte não foi: ${r.erro}`);
      S.geracao++;
      avisar();
      lerResumo();
      return { ok: true, emails: r.emails || [] };
    } catch (e: any) {
      for (const { m, campos } of antes) Object.assign(m, campos);
      S.geracao++;
      avisar();
      erro(`${VERBO[acao] || "A ação"} não foi: ${e?.message || "a ponte recusou."}`);
      return { ok: false };
    }
  },

  /** "Virar tarefa": `POST /api/email/:id/tarefa`. */
  async virarTarefa(id: string): Promise<{ ok: boolean; ja?: boolean }> {
    try {
      await ponte.post(`/api/email/${encodeURIComponent(id)}/tarefa`, {});
      return { ok: true };
    } catch (e: any) {
      if (e?.status === 409) return { ok: false, ja: true };
      erro(`A tarefa não foi criada: ${e?.message || "a ponte recusou."}`);
      return { ok: false };
    }
  },

  /** "Enviar": o clique da pessoa é o ok. `POST /api/email/enviar` (com o Gmail, vai para a fila e sai no próximo lote). */
  async enviar({ para, assunto = "", corpo, em_resposta_a = null }: { para: string | string[]; assunto?: string; corpo: string; em_resposta_a?: string | null }) {
    const r: any = await ponte.post("/api/email/enviar", { para, assunto, corpo, ...(em_resposta_a ? { em_resposta_a } : {}) });
    const env: Envio = { id: r?.enviado?.id, estado: r?.enviado?.estado || "enviando", texto: corpo, quando: Date.now(), erro: null };
    if (em_resposta_a) {
      S.envios.set(em_resposta_a, env);
      const m = porId.get(em_resposta_a);
      if (m) {
        m.respondido = true;
        m.rascunho = corpo;
      }
    }
    S.geracao++;
    avisar();
    return { ok: true, estado: env.estado };
  },

  /** Lê de novo a caixa: com o Gmail, pede ao Claude para atualizar o espelho (a ponte limita a frequência). */
  async atualizar(motivo: "abrir" | "manual" = "abrir"): Promise<{ situacao: string }> {
    if (!ponte.ligada) return { situacao: "erro" };
    if (motivo === "abrir" && Date.now() - S.ultimaLeitura < 60e3) return { situacao: "recente" };
    S.ultimaLeitura = Date.now();
    let r: any;
    try {
      r = await ponte.post("/api/espelho/email/atualizar", { motivo });
    } catch (e: any) {
      if (motivo === "manual") erro(`Não deu para atualizar a caixa: ${e?.message || "a ponte recusou."}`);
      return { situacao: "erro" };
    }
    if (r?.situacao === "aberta" || r?.situacao === "rodando") {
      S.atualizando = true;
      avisar();
    }
    if (r?.situacao === "sem_conector" && motivo === "manual") await recarregar();
    return r ?? { situacao: "erro" };
  },

  /** Um pedido curto ao Claude que devolve um texto (o rascunho, uma variante): abre a execução e espera o fim. */
  async pedirTexto(pedido: string, { tela = "E-mail" } = {}): Promise<string> {
    const x = await loja.criar(pedido, { modelo: "haiku", origem: "voce", tela });
    if (!x) throw new Error("o pedido não chegou ao Claude.");
    const id = x.id;
    await new Promise<void>((ok) => {
      if (TERMINAIS.has(String(loja.exec(id)?.estado))) {
        ok();
        return;
      }
      const fim = setTimeout(() => {
        parar();
        ok();
      }, 5 * 60e3);
      const parar = loja.em("muda", () => {
        if (TERMINAIS.has(String(loja.exec(id)?.estado))) {
          clearTimeout(fim);
          parar();
          ok();
        }
      });
    });
    const ex: any = await ponte.get(`/api/execucoes/${encodeURIComponent(id)}`);
    if (ex.estado === "aguardando") throw new Error("o Claude parou e espera o seu ok em Aprovações.");
    if (ex.estado !== "feito") throw new Error(ex.erro || "o Claude não terminou.");
    const t = String(ex.texto || "");
    const m = /<rascunho>\s*([\s\S]*?)\s*<\/rascunho>/i.exec(t);
    return (m ? (m[1] ?? "") : t).trim();
  },
  limpo,
};

/** Como está o envio que uma execução segura: null | 'andando' | 'aguardando' | 'feito' | 'recusado'. */
export function estadoExec(id?: string) {
  const r = id ? loja.exec(id) : undefined;
  if (!r) return null;
  if (r.estado === "aguardando") return "aguardando";
  if (r.estado === "feito") return "feito";
  if (r.estado === "cancelado" || r.estado === "erro") return "recusado";
  return "andando";
}
