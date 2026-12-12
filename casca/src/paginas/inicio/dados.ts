// O que os widgets do Início leem da ponte (a mesma lógica de clientes/inicio.js, da casca antiga em TypeScript).
//
// Os widgets não registram os recursos das outras áreas: leem as fatias de `GET /api/estado` (`loja.estado`) e as
// mantêm frescas pelo SSE `muda`, num cache só deles. O que é pesado vem sob demanda: a galáxia (`GET /api/galaxia`),
// as contagens da Memória (`GET /api/entrada`, `GET /api/triagem`) e o uso do plano (`GET /api/uso`).
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

// ------------------------------------------------------------------ quem ouve
const ouvintes = new Set<() => void>();
let versao = 0;
let agendado = false;
/** Avisa os widgets (as rajadas viram um aviso a cada 60 ms). */
export function avisar() {
  if (agendado) return;
  agendado = true;
  setTimeout(() => {
    agendado = false;
    versao++;
    ouvintes.forEach((f) => f());
  }, 60);
}
export const dados = {
  get versao() {
    return versao;
  },
  assinar(f: () => void) {
    ouvintes.add(f);
    return () => ouvintes.delete(f);
  },
};

// ------------------------------------------------------------------ o relógio (o da ponte, no fuso dela)
let desvio = 0;
const estado = () => loja.estado || {};
export const agoraDaPonte = () => Date.now() + desvio;
export const hojeDaPonte = () => loja.hoje();
/** A hora de agora, em horas decimais (10,5 = 10:30), no fuso da ponte. */
export function agoraEmHoras(): number {
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: estado().fuso || undefined, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(agoraDaPonte()))
        .map((x) => [x.type, x.value]),
    );
    return +p.hour! + +p.minute! / 60;
  } catch {
    const d = new Date(agoraDaPonte());
    return d.getHours() + d.getMinutes() / 60;
  }
}

// ------------------------------------------------------------------ o cache (fatias + SSE)
type Mapa = Map<string, any>;
const C: { tarefas: Mapa; eventos: Mapa; emails: Mapa; rotinas: Mapa; artefatos: Mapa; entregas: Mapa; grade: number[][] | null; habitos: any[]; uso: any; origemArt: string | null } = {
  tarefas: new Map(),
  eventos: new Map(),
  emails: new Map(),
  rotinas: new Map(),
  artefatos: new Map(),
  entregas: new Map(),
  grade: null,
  habitos: [],
  uso: null,
  origemArt: null,
};
const porId = (lista: unknown): Mapa => new Map((Array.isArray(lista) ? lista : []).filter((x) => x && x.id !== undefined).map((x) => [String(x.id), x]));
function aplicarEm(mapa: Mapa, { op, id, dado }: any) {
  if (op === "removeu") return mapa.delete(String(id ?? dado?.id));
  if (dado && dado.id !== undefined) {
    mapa.set(String(dado.id), { ...(mapa.get(String(dado.id)) || {}), ...dado });
    return true;
  }
  return false;
}
/** A entrega principal de cada execução (a de id igual ao da execução ganha). */
function guardarEntrega(e: any) {
  if (!e || e.execucao === undefined) return;
  const k = String(e.execucao);
  const atual = C.entregas.get(k);
  if (!atual || String(atual.id) === String(e.id) || String(e.id) === k) C.entregas.set(k, { ...(atual || {}), ...e });
}

let hidratadoDe: unknown = null;
function hidratar() {
  const e = loja.estado;
  if (!e || e === hidratadoDe) return;
  hidratadoDe = e;
  if (typeof e.agora === "number") desvio = e.agora - Date.now();
  C.tarefas = porId(e.tarefas);
  C.eventos = porId(e.eventos);
  C.emails = porId(e.email?.emails);
  C.rotinas = porId(e.rotinas);
  C.artefatos = porId(e.artefatos?.itens);
  C.origemArt = typeof e.artefatos?.origem === "string" ? e.artefatos.origem : null;
  C.grade = Array.isArray(e.grade_habitos) ? e.grade_habitos : null;
  C.habitos = Array.isArray(e.habitos) ? e.habitos : [];
  C.uso = e.uso && typeof e.uso === "object" && !Array.isArray(e.uso) ? e.uso : null;
  C.entregas = new Map();
  for (const x of Array.isArray(e.entregas) ? e.entregas : []) guardarEntrega(x);
  for (const x of Array.isArray(e.execucoes) ? e.execucoes : []) if (x?.entrega) guardarEntrega({ execucao: x.id, ...x.entrega });
  avisar();
}

let tGrade: ReturnType<typeof setTimeout> | undefined;
let tContas: ReturnType<typeof setTimeout> | undefined;
let ligado = false;
/** Liga o cache (uma vez): a loja hidratada e o SSE. */
export function ligarDados() {
  hidratar();
  if (ligado || !ponte.ligada) return;
  ligado = true;
  loja.em("muda", () => {
    hidratar();
    avisar(); // as execuções e as entregas da loja também mudam o que os widgets mostram
  });
  ponte.em("entrega", (d) => {
    if (d?.id && d.entrega) guardarEntrega({ execucao: d.id, ...d.entrega });
    avisar();
  });
  ponte.em("muda", (m) => {
    if (!m?.recurso) return;
    hidratar();
    let mudou = false;
    switch (m.recurso) {
      case "tarefas":
        mudou = aplicarEm(C.tarefas, m);
        break;
      case "eventos":
        mudou = aplicarEm(C.eventos, m);
        break;
      case "email":
        mudou = m.dado?.de !== undefined || m.op === "removeu" ? aplicarEm(C.emails, m) : false;
        break;
      case "rotinas":
        mudou = aplicarEm(C.rotinas, m);
        break;
      case "artefatos":
        mudou = aplicarEm(C.artefatos, m);
        break;
      case "entregas":
        guardarEntrega(m.dado);
        mudou = true;
        break;
      case "execucoes":
        if (m.dado?.entrega) guardarEntrega({ execucao: m.dado.id, ...m.dado.entrega });
        mudou = true;
        break;
      case "habitos":
        if (m.dado?.id) {
          const k = C.habitos.findIndex((h) => h.id === m.dado.id);
          if (k >= 0) C.habitos[k] = { ...C.habitos[k], ...m.dado };
          else C.habitos.push(m.dado);
        }
        // a grade é uma conta da ponte: busca de novo (uma vez, depois da rajada)
        clearTimeout(tGrade);
        tGrade = setTimeout(
          () =>
            ponte.get("/api/habitos/grade").then(
              (g) => {
                C.grade = Array.isArray(g) ? g : C.grade;
                avisar();
              },
              () => {},
            ),
          400,
        );
        break;
      case "uso":
        if (m.dado && typeof m.dado === "object") C.uso = m.dado;
        else void lerUso();
        mudou = true;
        break;
      case "diario":
        if (m.dado?.data === hojeDaPonte() || m.id === hojeDaPonte()) void lerDiario(true);
        break;
      case "preferencias":
        mudou = true;
        break;
      case "propostas":
        clearTimeout(tContas);
        tContas = setTimeout(() => void contarMemoria(true), 400);
        break;
      case "nota":
        if (String(m.id || "").startsWith("entrada/")) {
          clearTimeout(tContas);
          tContas = setTimeout(() => void contarMemoria(true), 400);
        }
        if (typeof m.id === "string" && m.id.startsWith("diario/") && m.id.includes(hojeDaPonte())) void lerDiario(true);
        break;
    }
    if (mudou) avisar();
  });
}

// ------------------------------------------------------------------ Entregas e Aprovações
export interface EntregaDoWidget {
  id: string;
  execucao: string;
  tipo: string;
  titulo: string;
  resumo: string;
  quando: number;
  lida: boolean;
}
/** As entregas, da mais nova para a mais velha (uma por execução). */
export function entregas(): EntregaDoWidget[] {
  hidratar();
  // as execuções da loja trazem a entrega delas (inclusive as que chegaram pelo SSE antes do estado)
  for (const x of loja.execucoes) if (x.entrega) guardarEntrega({ ...(C.entregas.get(String(x.id)) || {}), execucao: x.id, ...(x.entrega as object) });
  return [...C.entregas.values()]
    .map((e) => ({ id: String(e.id), execucao: String(e.execucao), tipo: String(e.tipo || "resposta"), titulo: String(e.titulo ?? ""), resumo: String(e.resumo ?? ""), quando: Number(e.quando) || 0, lida: !!e.lida }))
    .sort((a, b) => b.quando - a.quando);
}
/** As execuções que esperam o seu ok (com a etapa que falta aprovar). */
export function aguardando() {
  return loja.execucoes.filter((r) => r.aprovacao && (r.estado === "aguardando" || r.estado === "interrompida"));
}

// ------------------------------------------------------------------ Agenda de hoje
/** Os compromissos de hoje com horário, em ordem de início: `{ id, titulo, ini, fim }`. */
export function compromissosDeHoje() {
  hidratar();
  const h = hojeDaPonte();
  return [...C.eventos.values()]
    .filter((e) => !e.dia_todo && typeof e.ini === "number" && e.data <= h && h <= (e.data_fim || e.data))
    .map((e) => ({ id: String(e.id), titulo: String(e.titulo || e.nome || ""), ini: e.data < h ? 0 : (e.ini as number), fim: (e.data_fim || e.data) > h ? 24 : ((e.fim ?? e.ini) as number) }))
    .sort((a, b) => a.ini - b.ini);
}
/** As tarefas abertas: as de hoje primeiro, depois as atrasadas (a mais recente antes), as sem data e as próximas. */
export function tarefasAbertas(): Array<{ id: string; txt: string; skill?: string }> {
  hidratar();
  const h = hojeDaPonte();
  const grupo = (t: any) => (!t.dia ? 2 : t.dia === h ? 0 : t.dia < h ? 1 : 3);
  return [...C.tarefas.values()]
    .filter((t) => !t.feita && !t.descartada)
    .sort(
      (a, b) =>
        grupo(a) - grupo(b) ||
        (grupo(a) === 1 ? String(b.dia).localeCompare(String(a.dia)) : String(a.dia || "").localeCompare(String(b.dia || ""))) ||
        (b.prioridade || 0) - (a.prioridade || 0),
    )
    .map((t) => ({ ...t, id: String(t.id), txt: String(t.txt || t.titulo || "") }));
}
/** Conclui uma tarefa (tipo A): some da lista na hora; se a ponte recusar, volta (e quem chamou avisa). */
export async function concluirTarefa(id: string) {
  const t = C.tarefas.get(String(id));
  if (!t) return;
  t.feita = true;
  avisar();
  try {
    const n = await ponte.api("PATCH", `/api/tarefas/${encodeURIComponent(id)}`, { feita: true });
    if (n?.id !== undefined) C.tarefas.set(String(n.id), n);
  } catch (e) {
    t.feita = false;
    avisar();
    throw e;
  }
}
export const hh = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

// ------------------------------------------------------------------ E-mail
/** Os e-mails do grupo "Precisa de você" que ainda estão na caixa. */
export function emailsQuePrecisam(): Array<{ id: string; de: string; assunto: string; hora: string }> {
  hidratar();
  return [...C.emails.values()]
    .filter((x) => x.grupo === "precisa" && !x.feito && !x.arquivado && !x.adiado)
    .sort((a, b) => (b.quando || 0) - (a.quando || 0))
    .map((x) => ({ ...x, id: String(x.id), de: String(x.de ?? ""), assunto: String(x.assunto ?? ""), hora: String(x.hora ?? "") }));
}

// ------------------------------------------------------------------ Diário de hoje
export const PERGUNTA = "Me conta: como tem sido o seu dia até agora?";
const DIARIO: { texto: string; humor: number | null; lendo: Promise<void> | null; dia: string | null } = { texto: "", humor: null, lendo: null, dia: null };
export function lerDiario(deNovo = false) {
  const h = hojeDaPonte();
  if (!ponte.ligada || (!deNovo && (DIARIO.dia === h || DIARIO.lendo))) return DIARIO.lendo;
  DIARIO.dia = h;
  DIARIO.lendo = ponte
    .get(`/api/diario/${encodeURIComponent(h)}`)
    .then(
      (d) => {
        DIARIO.texto = String(d?.texto ?? d?.respostas?.[0] ?? "");
        DIARIO.humor = typeof d?.humor === "number" ? d.humor : null;
      },
      () => {},
    )
    .finally(() => {
      DIARIO.lendo = null;
      avisar();
    });
  return DIARIO.lendo;
}
export function diarioDeHoje() {
  void lerDiario();
  return { texto: DIARIO.texto, humor: DIARIO.humor };
}

// ------------------------------------------------------------------ Hábitos
export function gradeDeHabitos(): number[][] {
  hidratar();
  return C.grade && C.grade.length ? C.grade : Array.from({ length: 52 }, () => Array(7).fill(0));
}
/** Quantos hábitos diários estão valendo (o "de N" da dica). */
export const habitosDiarios = () => C.habitos.filter((h) => !h.semanal && !h.arquivado && !h.pausado).length || 1;
/** Dias seguidos com algum hábito feito, até hoje (ou até ontem, se hoje ainda não tem nenhum). */
export function sequenciaDeHabitos(grade: number[][]) {
  const dias = grade.flat();
  const [a, m, d] = hojeDaPonte().split("-").map(Number) as [number, number, number];
  let k = 51 * 7 + ((new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7);
  if (!((dias[k] ?? 0) > 0.02)) k--;
  let n = 0;
  while (k >= 0 && (dias[k] ?? 0) > 0.02) {
    n++;
    k--;
  }
  return n;
}

// ------------------------------------------------------------------ Próximas rotinas
export function rotinasProximas(): Array<{ id: string; nome: string; proxima: string }> {
  hidratar();
  return [...C.rotinas.values()]
    .filter((r) => r.proxima && r.ligada !== false)
    .sort((a, b) => (a.proximaEm ?? Infinity) - (b.proximaEm ?? Infinity))
    .map((r) => ({ id: String(r.id), nome: String(r.nome ?? ""), proxima: String(r.proxima) }));
}

// ------------------------------------------------------------------ Memória: a galáxia e as contagens
let GALAXIA: Promise<any[]> | null = null;
export function galaxia(deNovo = false) {
  if (!GALAXIA || deNovo)
    GALAXIA = ponte.get("/api/galaxia").then(
      (r) => (Array.isArray(r?.corpos) ? r.corpos : []),
      (e) => {
        GALAXIA = null;
        throw e;
      },
    );
  return GALAXIA;
}
const CONTAS: { entrada: number | null; triagem: number | null; lendo: Promise<void> | null; lido: boolean } = { entrada: null, triagem: null, lendo: null, lido: false };
/** As capturas que esperam destino e as propostas abertas da triagem (`null` enquanto não chegou). Lê uma vez. */
export function contasDaMemoria() {
  if (!CONTAS.lendo && !CONTAS.lido) void contarMemoria();
  return CONTAS;
}
function contarMemoria(deNovo = false) {
  if (CONTAS.lendo && !deNovo) return CONTAS.lendo;
  CONTAS.lendo = Promise.all([ponte.get("/api/entrada").catch(() => null), ponte.get("/api/triagem?estado=pendente").catch(() => null)]).then(([en, tr]) => {
    if (en) CONTAS.entrada = Array.isArray(en.esperando) ? en.esperando.length : Array.isArray(en) ? en.filter((x: any) => !x.triada).length : 0;
    if (tr) CONTAS.triagem = Array.isArray(tr) ? tr.length : Array.isArray(tr?.propostas) ? tr.propostas.length : 0;
    CONTAS.lendo = null;
    CONTAS.lido = true;
    avisar();
  });
  return CONTAS.lendo;
}

// ------------------------------------------------------------------ Uso do plano
let lendoUso: Promise<void> | null = null;
function lerUso() {
  lendoUso ||= ponte
    .get("/api/uso")
    .then(
      (d) => {
        C.uso = d && typeof d === "object" ? d : null;
      },
      () => {},
    )
    .finally(() => {
      lendoUso = null;
      avisar();
    });
  return lendoUso;
}
export interface Janela {
  pct: number | null;
  reinicia: string | null;
}
const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null);
function reinicio(v: unknown): string | null {
  if (typeof v === "string" && v.trim()) return v;
  if (typeof v !== "number") return null;
  const falta = Math.max(0, v - agoraDaPonte());
  if (falta < 12 * 36e5) {
    const h = Math.floor(falta / 36e5);
    const m = Math.round((falta % 36e5) / 6e4);
    return `em ${h ? `${h} h ` : ""}${m} min`;
  }
  const d = new Date(v);
  const hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}, ${hm}`;
}
/** Os medidores do plano: cada janela `{ pct, reinicia }`, com `pct: null` sem leitura (e `motivo` diz por quê). */
export function medidoresDoPlano() {
  hidratar();
  const d = C.uso || {};
  const lim = d.limites || d;
  const um = (x: any): Janela => ({ pct: pct(x?.pct ?? x?.percentual ?? x?.utilizacao), reinicia: reinicio(x?.reinicia ?? x?.resetsAt ?? x?.reiniciaEm) });
  const modelos = Array.isArray(lim.modelos) ? lim.modelos.filter((m: any) => m && m.nome).map((m: any) => ({ nome: String(m.nome), ...um(m) })) : [];
  return {
    nome: (lim.nome as string) || null,
    sessao: um(lim.sessao),
    semana: um(lim.semana),
    opus: um(lim.opus ?? lim.semanaOpus),
    sonnet: um(lim.sonnet),
    modelos: modelos as Array<Janela & { nome: string }>,
    motivo: String(lim.motivo || ""),
    lido: !!loja.estado,
  };
}
export const pctAproximado = (v: number) => `≈${String(Math.round((Number(v) || 0) * 10) / 10).replace(".", ",")}%`;
export function maisUsadosNaSemana(n = 3): Array<[string, number]> {
  const l = Array.isArray(C.uso?.maisUsou) ? C.uso.maisUsou : [];
  return l
    .filter((x: any) => x && Number(x.pct) > 0)
    .slice(0, n)
    .map((x: any) => [String(x.nome), Number(x.pct)] as [string, number]);
}

// ------------------------------------------------------------------ apps e artefatos
/** Quantas notas há numa pasta do cofre (sem os `CLAUDE.md`), ou `null` sem a árvore. */
export function notasNaPasta(pasta: string): number | null {
  const p = String(pasta || "").replace(/\/$/, "") + "/";
  const arq = estado().notas?.arquivos;
  return Array.isArray(arq) ? arq.filter((a: any) => a.c?.startsWith(p) && !a.c.endsWith("CLAUDE.md")).length : null;
}
export interface ArtefatoDoWidget {
  id: string;
  titulo: string;
  tipo: string;
  nota: string;
}
/** Os artefatos que existem (a fatia `artefatos`). */
export function artefatos(): ArtefatoDoWidget[] {
  hidratar();
  return [...C.artefatos.values()].map((a) => ({ id: String(a.id), titulo: String(a.titulo || a.id), tipo: String(a.tipo || "pagina"), nota: String(a.nota || `artefatos/${a.id}/artefato.md`) }));
}
/** O endereço da versão mais nova de um artefato na origem isolada (com o tema), ou `null`. */
export function urlDoArtefato(id: string, tema: string): string | null {
  const a = C.artefatos.get(id);
  if (!a || !C.origemArt) return null;
  const vs = Array.isArray(a.versoes) && a.versoes.length ? a.versoes : [{ n: 1 }];
  const n = vs[vs.length - 1]?.n || 1;
  return `${C.origemArt}/v/${encodeURIComponent(id)}/${n}?tema=${encodeURIComponent(tema)}`;
}
/**
 * Os artefatos que viraram widget: as chaves `inicio_artefatos` e `widgets_extra` das preferências (`"slug"`,
 * `"artefato:slug"` ou `{ id|slug, titulo?, tipo?, nota? }`).
 */
export function widgetsExtra(): ArtefatoDoWidget[] {
  const prefs = estado().preferencias || {};
  const lista = [...(Array.isArray(prefs.inicio_artefatos) ? prefs.inicio_artefatos : []), ...(Array.isArray(prefs.widgets_extra) ? prefs.widgets_extra : [])];
  const vistos = new Set<string>();
  const out: ArtefatoDoWidget[] = [];
  for (const x of lista) {
    const o = typeof x === "string" ? { id: x } : x && typeof x === "object" ? x : null;
    const slug = String(o?.slug || o?.id || "")
      .replace(/^artefato:/, "")
      .trim();
    if (!slug || !/^[\w.-]+$/.test(slug) || vistos.has(slug)) continue;
    vistos.add(slug);
    out.push({ id: slug, titulo: typeof o.titulo === "string" && o.titulo.trim() ? o.titulo.trim() : slug, tipo: typeof o.tipo === "string" ? o.tipo : "pagina", nota: typeof o.nota === "string" ? o.nota : `artefatos/${slug}/artefato.md` });
  }
  return out;
}

// ------------------------------------------------------------------ o arranjo nas preferências (outro navegador vê igual)
export const CHAVE_ARRANJO = "lifeos-inicio-v2";
export function arranjoDasPreferencias(): any {
  const a = estado().preferencias?.[CHAVE_ARRANJO];
  return a && typeof a === "object" && Array.isArray(a.itens) ? a : null;
}
let tGuardar: ReturnType<typeof setTimeout> | undefined;
let pendente: unknown = null;
/** Copia o arranjo para as preferências (um pouco depois do último gesto). `aoFalhar` recebe a mensagem. */
export function guardarArranjo(arranjo: unknown, aoFalhar: (msg: string) => void) {
  if (!ponte.ligada) return;
  pendente = JSON.parse(JSON.stringify(arranjo));
  const p = estado().preferencias;
  if (p) p[CHAVE_ARRANJO] = pendente;
  clearTimeout(tGuardar);
  tGuardar = setTimeout(async () => {
    const valor = pendente;
    pendente = null;
    try {
      await ponte.put("/api/preferencias", { [CHAVE_ARRANJO]: valor });
    } catch (e: any) {
      aoFalhar(`O arranjo do Início ficou só neste navegador: ${e?.message || "a ponte recusou."}`);
    }
  }, 500);
}
if (ponte.ligada)
  addEventListener("pagehide", () => {
    if (!pendente) return;
    const token = document.querySelector<HTMLMetaElement>('meta[name="lifeos-token"]')?.content || "";
    try {
      void fetch("/api/preferencias", { method: "PUT", keepalive: true, headers: { "X-LifeOS-Token": token, "Content-Type": "application/json" }, body: JSON.stringify({ [CHAVE_ARRANJO]: pendente }) }).catch(() => {});
    } catch {
      /* a página já foi */
    }
  });
