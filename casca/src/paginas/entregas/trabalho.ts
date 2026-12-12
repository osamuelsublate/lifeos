// O trabalho do Claude na casca nova: o que Entregas, Aprovações e a aba Claude leem da ponte além da loja central.
//
// A loja da casca (`loja.ts`) já guarda as execuções (com a entrega de cada uma), as notificações e os contadores. Aqui
// fica o resto, com as mesmas regras dos clientes da casca de hoje (clientes/{entregas,aprovacoes,claude, da casca antiga
// uso}.js):
// - as aprovações (`GET /api/aprovacoes`), as entregas completas (`GET /api/entregas`, inclusive as de execuções fora
//   das 100 recentes), as rotinas, as skills e o uso do plano, hidratados pelo `GET /api/estado` e frescos pelo SSE
//   (`muda`); o que chega pelo SSE antes da hidratação fica guardado e é aplicado depois dela;
// - as execuções que a loja não tem (antigas, ou recém-criadas) buscadas sob demanda, sem pedir um endereço que dá 404
//   (o navegador anota o 404 no console);
// - as escritas (ler, aprovar, recusar, rodar de novo, ajustar, ligar/pausar, salvar rotina, gravar skill), otimistas
//   quando a tela muda na hora: se a ponte recusar, volta ao que era e a promessa rejeita com a mensagem da ponte.
import { useSyncExternalStore } from "react";
import { loja, type Execucao } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Qualquer = any;

const alvo = new EventTarget();
let versao = 0;
let agendado = false;
function avisar() {
  if (agendado) return;
  agendado = true;
  setTimeout(() => {
    agendado = false;
    versao++;
    alvo.dispatchEvent(new Event("muda"));
  }, 60);
}

const aprovacoes: Qualquer[] = [];
const entregas = new Map<string, Qualquer>();
const extras = new Map<string, Qualquer>();
const rotinas: Qualquer[] = [];
const skills: Qualquer[] = [];
const uso: Qualquer = {};
const plano: Qualquer = { sessao: null, semana: null, opus: null, sonnet: null, modelos: [] };
let avisoDasRotinas = "O LifeOS precisa estar ligado para a rotina rodar.";
let semeado = false;
let fila: Array<() => void> | null = [];

const PAGINAS = new Map<string, Promise<Qualquer>>();
const HISTORICOS = new Map<string, Promise<Qualquer[]>>();
const COMANDOS = new Map<string, Promise<Qualquer>>();
const DIFFS = new Map<string, Promise<Qualquer>>();

function trocar<T>(arr: T[], novos: T[]) {
  arr.length = 0;
  arr.push(...novos);
}
function upsert(arr: Qualquer[], chave: string, dado: Qualquer, noComeco = false) {
  const k = arr.findIndex((x) => x[chave] === dado[chave]);
  if (k >= 0) Object.assign(arr[k], dado);
  else if (noComeco) arr.unshift(dado);
  else arr.push(dado);
}
const copia = <T>(o: T): T => {
  try {
    return structuredClone(o);
  } catch {
    return JSON.parse(JSON.stringify(o));
  }
};
function restaurar(obj: Qualquer, antes: Qualquer) {
  for (const k of Object.keys(obj)) if (!(k in antes)) delete obj[k];
  Object.assign(obj, antes);
}

/** A skill da ponte, com os campos que as páginas leem garantidos (como em clientes/claude.js). */
function normalSkill(s: Qualquer) {
  s.slug ??= String(s.nome || "").replace(/^\//, "");
  for (const k of ["conectores", "le", "escreve", "rotinas", "regras", "exemplos", "perms", "ferramentas", "semanas", "aprendizados"]) if (!Array.isArray(s[k])) s[k] = [];
  if (!s.semanas.length) s.semanas = Array(12).fill(0);
  s.usos ??= 0;
  s.custoMedio ??= 0;
  s.desc ??= "";
  s.fluxo ??= s.nome;
  return s;
}
function normalRotina(r: Qualquer) {
  for (const k of ["livre", "aprova", "nunca", "hist"]) if (!Array.isArray(r[k])) r[k] = [];
  r.colunas ??= { livre: [], aprovacao: [], nunca: [] };
  r.ag ??= { freq: "dia", hora: "09:00" };
  r.modelo ||= "Sonnet";
  r.custoMes ??= 0;
  r.desc ??= "";
  r.tipo ||= "ativa";
  return r;
}
function aplicarUso(f: Qualquer) {
  if (!f || typeof f !== "object" || Array.isArray(f)) return;
  const { limites, ...resto } = f;
  Object.assign(uso, resto);
  if (limites && typeof limites === "object") {
    const janela = (j: Qualquer) => ({ pct: j?.pct ?? null, reinicia: j?.reinicia ?? null, status: j?.status ?? null });
    Object.assign(plano, {
      nome: limites.nome || "",
      sessao: janela(limites.sessao),
      semana: janela(limites.semana),
      opus: janela(limites.opus),
      sonnet: janela(limites.sonnet),
      modelos: Array.isArray(limites.modelos) ? limites.modelos.map((m: Qualquer) => ({ nome: String(m.nome || ""), ...janela(m) })) : [],
      origem: limites.origem ?? null,
      quando: limites.quando ?? null,
      explicacao: limites.explicacao || "",
      motivo: limites.motivo || "",
    });
  }
}

function semear(estado: Qualquer) {
  if (!estado) return;
  if (Array.isArray(estado.aprovacoes)) trocar(aprovacoes, estado.aprovacoes);
  if (Array.isArray(estado.entregas)) {
    entregas.clear();
    for (const e of estado.entregas) if (e?.id) entregas.set(String(e.id), e);
  }
  if (Array.isArray(estado.rotinas)) trocar(rotinas, estado.rotinas.map(normalRotina));
  if (Array.isArray(estado.skills)) trocar(skills, estado.skills.filter((s: Qualquer) => s && typeof s.nome === "string").map(normalSkill));
  aplicarUso(estado.uso);
}

const RECARGA: Record<string, () => Promise<void>> = {
  aprovacoes: async () => trocar(aprovacoes, [...(await ponte.get("/api/aprovacoes?estado=pendente")), ...(await ponte.get("/api/aprovacoes?estado=resolvidas&limite=50"))]),
  entregas: async () => {
    const lista = await ponte.get("/api/entregas?limite=200");
    entregas.clear();
    for (const e of lista) entregas.set(String(e.id), e);
  },
  rotinas: async () => {
    const r = await ponte.get("/api/rotinas");
    if (r?.aviso) avisoDasRotinas = r.aviso;
    trocar(rotinas, (r?.rotinas || []).map(normalRotina));
  },
  skills: async () => trocar(skills, ((await ponte.get("/api/skills"))?.skills || []).map(normalSkill)),
};
async function recarregar(nome: string) {
  try {
    await RECARGA[nome]?.();
    avisar();
  } catch (err) {
    console.warn("[trabalho] recarregar", nome, err);
  }
}

function aplicarMuda(m: Qualquer) {
  const { recurso, op, id, dado } = m || {};
  switch (recurso) {
    case "aprovacoes":
      if (op === "recarregar") return void recarregar("aprovacoes");
      if (dado?.id) upsert(aprovacoes, "id", dado, true);
      break;
    case "entregas":
      if (op === "recarregar") return void recarregar("entregas");
      if (dado?.id) entregas.set(String(dado.id), { ...(entregas.get(String(dado.id)) || {}), ...dado });
      break;
    case "rotinas":
      HISTORICOS.delete(String(id));
      if (op === "recarregar") return void recarregar("rotinas");
      if (op === "removeu") {
        const k = rotinas.findIndex((x) => x.id === id);
        if (k >= 0) rotinas.splice(k, 1);
      } else if (dado?.id) upsert(rotinas, "id", normalRotina(dado));
      break;
    case "skills": {
      if (op === "recarregar") {
        PAGINAS.clear();
        return void recarregar("skills");
      }
      const slug = String(id || dado?.slug || dado?.nome || "").replace(/^\//, "");
      PAGINAS.delete(slug);
      if (op === "removeu") {
        const k = skills.findIndex((s) => s.slug === slug);
        if (k >= 0) skills.splice(k, 1);
      } else if (dado?.nome) upsert(skills, "nome", normalSkill(dado));
      break;
    }
    case "uso":
      aplicarUso(dado);
      break;
    case "execucoes":
      if (dado?.id !== undefined && extras.has(String(dado.id))) extras.set(String(dado.id), { ...extras.get(String(dado.id)), ...dado, id: String(dado.id) });
      if (op === "criou" && dado) {
        PAGINAS.delete(String(dado.fluxo || "").replace(/^\//, ""));
        if (dado.rotina) HISTORICOS.delete(String(dado.rotina));
      }
      break;
    case "lixeira":
      if (op === "removeu") {
        void recarregar("skills");
        void recarregar("rotinas");
      }
      return;
    default:
      return;
  }
  avisar();
}

let ligado = false;
/** Assina o SSE (com a fila até a hidratação) e semeia do `GET /api/estado` da loja. Chamado ao abrir a primeira página. */
function ligar() {
  if (ligado || !ponte.ligada) return;
  ligado = true;
  // a primeira página do trabalho pode abrir bem depois da carga (a pessoa estava no Início): o `GET /api/estado` da
  // loja já envelheceu e o que mudou antes deste SSE não chegou aqui; então as listas são relidas da ponte
  const tarde = loja.estaHidratada;
  ponte.em("muda", (m) => (fila ? fila.push(() => aplicarMuda(m)) : aplicarMuda(m)));
  void loja.hidratada().then(() => {
    semear(loja.estado);
    semeado = true;
    if (tarde) for (const nome of Object.keys(RECARGA)) void recarregar(nome);
    const guardadas = fila || [];
    fila = null;
    for (const f of guardadas) {
      try {
        f();
      } catch (err) {
        console.error("[trabalho] SSE", err);
      }
    }
    avisar();
  });
}

/** A página redesenha quando a loja central ou este trabalho mudam. */
export function useTrabalho() {
  ligar();
  useSyncExternalStore(
    (f) => loja.em("muda", f),
    () => loja.versao,
  );
  useSyncExternalStore(
    (f) => {
      alvo.addEventListener("muda", f);
      return () => alvo.removeEventListener("muda", f);
    },
    () => versao,
  );
}

const erroDe = (e: Qualquer) => String(e?.message || "a ponte recusou.");

// ------------------------------------------------------------------ execuções
/** A execução da loja, ou a que veio sob demanda. */
export function exec(id: string | number | undefined | null): Qualquer | undefined {
  if (id === undefined || id === null) return undefined;
  return loja.exec(String(id)) ?? extras.get(String(id));
}
/** As execuções da loja (as 100 recentes) mais as buscadas, da mais nova para a mais antiga. */
export function execucoes(): Qualquer[] {
  const base: Qualquer[] = loja.execucoes;
  const ids = new Set(base.map((x) => String(x.id)));
  return [...base, ...[...extras.values()].filter((x) => !ids.has(String(x.id)))].sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
}
const normalExec = (x: Qualquer) => {
  x.id = String(x.id);
  x.etapas = Array.isArray(x.etapas) ? x.etapas : [];
  x.arquivos ||= [];
  for (const e of x.etapas) {
    e.deps ||= [];
    e.linhas ||= [];
  }
  return x;
};
/** Busca de novo uma execução na ponte (depois de uma decisão, ou fora do cache). */
export async function atualizarExec(id: string) {
  try {
    const x = normalExec(await ponte.get(`/api/execucoes/${encodeURIComponent(id)}`));
    extras.set(String(x.id), x);
    avisar();
    return x;
  } catch {
    return null;
  }
}
/** Se a execução existe na ponte, sem pedir um endereço que pode dar 404: pela entrega dela e, sem entrega, pelas recentes. */
async function existeNaPonte(id: string) {
  try {
    if ((await ponte.get(`/api/entregas?execucao=${encodeURIComponent(id)}&limite=1`)).length) return true;
    return (await ponte.get("/api/execucoes?limite=200")).some((x: Qualquer) => String(x.id) === String(id));
  } catch {
    return false;
  }
}
const BUSCAS = new Map<string, Promise<Qualquer>>();
/** A execução de um endereço, buscada na ponte se não está no cache. Resolve com ela, ou `null`. */
export function garantirExec(id: string): Promise<Qualquer | null> {
  const ja = exec(id);
  if (ja) return Promise.resolve(ja);
  if (!/^[\w-]{1,40}$/.test(id)) return Promise.resolve(null);
  if (!BUSCAS.has(id)) {
    BUSCAS.set(
      id,
      existeNaPonte(id)
        .then(async (sim) => (sim ? atualizarExec(id) : null))
        .finally(() => setTimeout(() => BUSCAS.delete(id), 3000)),
    );
  }
  return BUSCAS.get(id)!;
}
/** As execuções com os filtros da Atividade (`GET /api/execucoes?skill=&rotina=&estado=&q=`), além do cache. */
export async function buscarExecucoes(f: { skill?: string; rotina?: string; estado?: string; q?: string }) {
  const p = new URLSearchParams({ limite: "200" });
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const lista = await ponte.get(`/api/execucoes?${p}`);
  return (Array.isArray(lista) ? lista : []).map(normalExec);
}
export function comandoDaExecucao(id: string) {
  if (!COMANDOS.has(id))
    COMANDOS.set(
      id,
      ponte.get(`/api/execucoes/${encodeURIComponent(id)}/comando`).catch((e) => {
        COMANDOS.delete(id);
        throw e;
      }),
    );
  return COMANDOS.get(id)!;
}
export async function cancelar(id: string) {
  const x = await ponte.post(`/api/execucoes/${encodeURIComponent(id)}/cancelar`);
  if (x?.id) extras.set(String(x.id), normalExec(x));
  avisar();
}
/** "Rodar de novo" (mesmo pedido, mesma origem; `opcoes`: `decisao`, `entradaEditada`, `nota`). Devolve a execução nova. */
export async function reexecutar(id: string, opcoes?: Qualquer): Promise<Qualquer> {
  const x = await ponte.post(`/api/execucoes/${encodeURIComponent(id)}/reexecutar`, opcoes || {});
  if (x?.id) extras.set(String(x.id), normalExec(x));
  avisar();
  return x;
}
/** Um pedido novo pelo `POST /api/execucoes` (Nova rotina, Nova skill, Pedir recomendações). */
export async function pedir(pedido: string, corpo: Record<string, unknown> = {}): Promise<Execucao | null> {
  return loja.criar(pedido, { origem: "voce", contexto: [], anexos: [], ...corpo });
}

// ------------------------------------------------------------------ entregas
/** A entrega completa da ponte (a da execução, se a loja tem; senão a da lista das entregas). */
export function entregaDe(r: Qualquer): Qualquer | null {
  if (r?.entrega && typeof r.entrega === "object") return r.entrega;
  const k = String(r?.id ?? "");
  return entregas.get(k) || [...entregas.values()].find((e) => String(e.execucao) === k) || null;
}
/**
 * As entregas, da mais nova para a mais antiga, cada uma com a execução dela (a da loja; senão uma mínima, montada da
 * entrega, como a casca de hoje faz com as execuções fora das recentes).
 */
export function listaDeEntregas(): Array<{ r: Qualquer; en: Qualquer }> {
  const saida = new Map<string, { r: Qualquer; en: Qualquer }>();
  for (const r of execucoes()) if (r.entrega && typeof r.entrega === "object") saida.set(String(r.id), { r, en: r.entrega });
  const principal = new Map<string, Qualquer>();
  for (const e of entregas.values()) {
    const k = String(e.execucao);
    if (!principal.has(k) || String(e.id) === k) principal.set(k, e);
  }
  for (const [k, e] of principal) {
    if (saida.has(k)) continue;
    const r = exec(k) || { id: k, titulo: e.titulo, fluxo: e.fluxo || "pedido avulso", gatilho: e.gatilho || "você", modelo: "", estado: e.tipo === "problema" ? "erro" : "feito", inicio: e.quando, fim: e.quando, decisao: e.decisao || null, etapas: [], arquivos: [], parcial: true };
    saida.set(k, { r, en: e });
  }
  return [...saida.values()].sort((a, b) => (b.en.quando || 0) - (a.en.quando || 0));
}
/** Abrir a entrega marca como lida (otimista). */
export function lerEntrega(r: Qualquer) {
  const en = entregaDe(r);
  if (!en || en.lida) return;
  const alvos = [en, entregas.get(String(en.id)), loja.entrega(String(r.id))].filter(Boolean) as Qualquer[];
  alvos.forEach((x) => (x.lida = true));
  avisar();
  ponte.post(`/api/entregas/${encodeURIComponent(en.id || r.id)}/lida`).catch((e) => {
    alvos.forEach((x) => (x.lida = false));
    avisar();
    console.warn("[trabalho] lida", e);
  });
}
/** "Marcar tudo como lido" (todas, não só as do filtro). */
export async function lerTodas() {
  const alvos = [...listaDeEntregas().map((x) => x.en), ...entregas.values(), ...loja.execucoes.map((r) => loja.entrega(String(r.id)))].filter((x: Qualquer) => x && !x.lida);
  alvos.forEach((x: Qualquer) => (x.lida = true));
  avisar();
  try {
    await ponte.post("/api/entregas/lidas", {});
  } catch (e) {
    alvos.forEach((x: Qualquer) => (x.lida = false));
    avisar();
    throw new Error(`Não deu para marcar tudo como lido: ${erroDe(e)}`);
  }
}
/** "Não era bem isso?": a mesma skill de novo, com o ajuste, no mesmo modelo e com a mesma origem. Devolve a execução nova. */
export async function pedirAjuste(r: Qualquer, texto: string): Promise<Qualquer> {
  const en = entregaDe(r);
  if (en) {
    const x = await ponte.post(`/api/entregas/${encodeURIComponent(en.id || r.id)}/ajuste`, { texto });
    void atualizarExec(String(x.id));
    return x;
  }
  const base = String(r.fluxo || "").startsWith("/") ? r.fluxo : r.titulo;
  const x = await loja.criar(`${base} ${texto}`, { modelo: String(r.modelo || "").toLowerCase() || undefined, origem: r.origem || "voce", contexto: [], anexos: [] });
  if (!x) throw new Error("a ponte recusou.");
  return x;
}

// ------------------------------------------------------------------ aprovações
export const listaDeAprovacoes = () => {
  const vistos = new Set<string>();
  return aprovacoes.filter((a) => a?.id && !vistos.has(a.id) && vistos.add(a.id));
};
/** Guarda na lista as aprovações que vieram de uma busca (uma antiga, fora das 50 resolvidas). */
export function guardarAprovacoes(lista: Qualquer[]) {
  for (const ap of lista) if (!aprovacoes.some((a) => a.id === ap.id)) aprovacoes.push(ap);
  avisar();
}
/**
 * A decisão (`POST /api/aprovacoes/:id`, `{ decisao, entradaEditada?, nota?, resposta? }`). Otimista: a aprovação sai
 * das pendentes na hora; se a ponte recusar, volta e a promessa rejeita.
 */
export async function decidir(execucao: string, apId: string | null, decisao: "aprovar" | "recusar", corpo: Record<string, unknown> = {}) {
  const ap = aprovacoes.find((a) => (apId ? a.id === apId : String(a.execucao) === execucao && a.estado === "pendente"));
  const r = exec(execucao);
  const antesAp = ap ? copia(ap) : null;
  const antesR = r ? { estado: r.estado, aprovacao: r.aprovacao, decisao: r.decisao } : null;
  const agora = Date.now();
  if (ap) Object.assign(ap, { estado: decisao === "aprovar" ? "aprovada" : "recusada", decidida: agora, editado: !!corpo.entradaEditada, ...(corpo.entradaEditada ? { entradaEditada: corpo.entradaEditada } : {}), ...(corpo.nota ? { nota: corpo.nota } : {}), ...(corpo.resposta ? { resposta: corpo.resposta } : {}) });
  if (r && r.estado !== "interrompida") Object.assign(r, { aprovacao: null, decisao: { tipo: decisao === "aprovar" ? "aprovado" : "recusado", quando: agora, editado: !!corpo.entradaEditada, ...(corpo.nota ? { nota: corpo.nota } : {}) }, estado: r.estado === "aguardando" ? (decisao === "aprovar" ? "rodando" : "cancelado") : r.estado });
  avisar();
  try {
    await ponte.post(`/api/aprovacoes/${encodeURIComponent(r ? execucao : apId || execucao)}`, { decisao, ...corpo });
    document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "aprovar" }));
    void atualizarExec(execucao);
  } catch (e) {
    if (ap && antesAp) restaurar(ap, antesAp);
    if (r && antesR) Object.assign(r, antesR);
    avisar();
    void recarregar("aprovacoes");
    throw new Error(`A decisão não foi registrada: ${erroDe(e)}`);
  }
}

// ------------------------------------------------------------------ rotinas
export const listaDeRotinas = () => rotinas;
export const rotinaDe = (id: string) => rotinas.find((r) => r.id === id) || rotinas.find((r) => r.nome === id) || null;
export const textoDoAvisoDasRotinas = () => avisoDasRotinas;
export const lerRotinas = () => recarregar("rotinas");
export function historicoDaRotina(id: string, { forcar = false } = {}) {
  if (forcar) HISTORICOS.delete(id);
  if (!HISTORICOS.has(id))
    HISTORICOS.set(
      id,
      ponte
        .get(`/api/rotinas/${encodeURIComponent(id)}`)
        .then((r: Qualquer) => {
          if (r?.aviso) avisoDasRotinas = r.aviso;
          return r?.historico || [];
        })
        .catch((e) => {
          HISTORICOS.delete(id);
          throw e;
        }),
    );
  return HISTORICOS.get(id)!;
}
/** Uma escrita tipo A numa rotina: `mudar` aplica na hora; a resposta da ponte substitui a do cache; se recusar, volta. */
async function escreverRotina(r: Qualquer, mudar: (x: Qualquer) => void, chamada: () => Promise<Qualquer>, mensagem: string) {
  const antes = copia(r);
  mudar(r);
  avisar();
  try {
    const nova = await chamada();
    if (nova?.id) restaurar(r, normalRotina(nova));
    avisar();
    return r;
  } catch (e) {
    restaurar(r, antes);
    avisar();
    throw new Error(`${mensagem}: ${erroDe(e)}`);
  }
}
export const salvarRotina = (r: Qualquer, campos: Qualquer, mudar: (x: Qualquer) => void = () => {}) =>
  escreverRotina(r, mudar, () => ponte.put(`/api/rotinas/${encodeURIComponent(r.id)}`, campos), "A rotina não foi salva");
export const ligarRotina = (r: Qualquer, ligada: boolean) =>
  escreverRotina(
    r,
    (x) => (x.ligada = ligada),
    () => ponte.post(`/api/rotinas/${encodeURIComponent(r.id)}/${ligada ? "ligar" : "pausar"}`),
    ligada ? "A rotina não foi ligada" : "A rotina não foi pausada",
  );
/** "Rodar agora" (tipo C): `POST /api/rotinas/:id/rodar`, uma execução com `origem: rotina`. Devolve a execução. */
export async function rodarRotina(r: Qualquer) {
  try {
    const { execucao, rotina } = await ponte.post(`/api/rotinas/${encodeURIComponent(r.id)}/rodar`);
    if (rotina?.id) restaurar(r, normalRotina(rotina));
    HISTORICOS.delete(r.id);
    if (execucao?.id) extras.set(String(execucao.id), normalExec(execucao));
    avisar();
    return execucao;
  } catch (e) {
    throw new Error(`${r.nome} não rodou: ${erroDe(e)}`);
  }
}
async function excluirDaLista(arr: Qualquer[], item: Qualquer, chamada: () => Promise<Qualquer>) {
  const k = arr.indexOf(item);
  if (k >= 0) arr.splice(k, 1);
  avisar();
  try {
    return await chamada();
  } catch (e) {
    if (k >= 0 && !arr.includes(item)) arr.splice(Math.min(k, arr.length), 0, item);
    avisar();
    throw e;
  }
}
export const excluirRotina = (r: Qualquer) => excluirDaLista(rotinas, r, () => ponte.api("DELETE", `/api/rotinas/${encodeURIComponent(r.id)}`));
export async function restaurarDaLixeira(id: string) {
  const r = await ponte.post("/api/restaurar", { id });
  await Promise.all([recarregar("skills"), recarregar("rotinas")]);
  return r;
}

// ------------------------------------------------------------------ skills
export const listaDeSkills = () => skills;
export const skillDe = (slug: string) => skills.find((s) => s.slug === slug || s.nome === `/${slug}` || s.nome === slug) || null;
/** A página da skill (`GET /api/skills/:nome`): o SKILL.md inteiro, as execuções, os aprendizados, as rotinas. */
export function lerSkill(slug: string, { forcar = false } = {}) {
  if (forcar) PAGINAS.delete(slug);
  if (!PAGINAS.has(slug))
    PAGINAS.set(
      slug,
      ponte.get(`/api/skills/${encodeURIComponent(slug)}`).catch((e) => {
        PAGINAS.delete(slug);
        throw e;
      }),
    );
  return PAGINAS.get(slug)!;
}
/** Grava o SKILL.md (tipo A, `PUT /api/skills/:nome`). A ponte confere o cabeçalho e recusa `model`/`effort`. */
export async function gravarSkill(slug: string, texto: string, pagina: Qualquer) {
  const nova = await ponte.put(`/api/skills/${encodeURIComponent(slug)}`, { texto });
  PAGINAS.set(slug, Promise.resolve(nova));
  if (pagina) restaurar(pagina, nova);
  const { texto: _t, corpo: _c, fm: _f, aprendizados: _a, execucoes: _e, rotinasQueUsam: _r, linhas: _l, bytes: _b, ...resumo } = nova;
  const s = skillDe(slug);
  if (s) Object.assign(s, normalSkill(resumo));
  else skills.push(normalSkill(resumo));
  avisar();
  return nova;
}
export const excluirSkill = (s: Qualquer) =>
  excluirDaLista(skills, s, async () => {
    const x = await ponte.api("DELETE", `/api/skills/${encodeURIComponent(s.slug)}`);
    PAGINAS.delete(s.slug);
    return x;
  });
/** O diff de um commit (`GET /api/historico/:commit`), só a parte do SKILL.md. */
export function diffDoAprendizado(commit: string, caminho: string) {
  if (!DIFFS.has(commit))
    DIFFS.set(
      commit,
      ponte
        .get(`/api/historico/${encodeURIComponent(commit)}`)
        .then((r: Qualquer) => blocosDoDiff(r?.diff, caminho))
        .catch((e) => {
          DIFFS.delete(commit);
          throw e;
        }),
    );
  return DIFFS.get(commit)!;
}
/** As linhas `-`/`+` do diff de um arquivo, em blocos (`@@`). */
export function blocosDoDiff(diff: string, caminho: string) {
  const partes = String(diff || "").split(/^diff --git /m);
  const doArq = partes.find((p) => p.startsWith(`a/${caminho} `) || p.includes(` b/${caminho}\n`));
  if (!doArq) return { novo: false, blocos: [] as Array<{ antes: string[]; depois: string[] }> };
  const novo = /^new file mode|^--- \/dev\/null/m.test(doArq);
  const blocos: Array<{ antes: string[]; depois: string[] }> = [];
  let atual: { antes: string[]; depois: string[] } | null = null;
  for (const l of doArq.split("\n")) {
    if (l.startsWith("@@")) {
      atual = { antes: [], depois: [] };
      blocos.push(atual);
      continue;
    }
    if (!atual || l.startsWith("\\")) continue;
    if (l.startsWith("-")) atual.antes.push(l.slice(1));
    else if (l.startsWith("+")) atual.depois.push(l.slice(1));
    else if (l.startsWith(" ")) {
      atual.antes.push(l.slice(1));
      atual.depois.push(l.slice(1));
    }
  }
  return { novo, blocos };
}
/** Aplica os blocos (de `de` para `para`) no texto; `null` se algum bloco não casa mais (o arquivo mudou depois). */
export function aplicarBlocos(texto: string, blocos: Array<{ antes: string[]; depois: string[] }>, de: "antes" | "depois", para: "antes" | "depois") {
  let saida = texto;
  for (const b of blocos) {
    const a = b[de].join("\n");
    const d = b[para].join("\n");
    if (!a) return null;
    const k = saida.indexOf(a);
    if (k < 0 || saida.indexOf(a, k + 1) >= 0) return null;
    saida = saida.slice(0, k) + d + saida.slice(k + a.length);
  }
  return saida;
}

// ------------------------------------------------------------------ uso do plano
export const usoAtual = () => uso;
export const planoAtual = () => plano;
/** `GET /api/uso?periodo=7|30|mes`: os agregados de Insights. */
export const buscarUso = (periodo = "7") => ponte.get(`/api/uso?periodo=${encodeURIComponent(periodo)}`);
/** `POST /api/uso/ler`: uma leitura do plano agora (sem chamar o modelo). */
export const lerPlanoAgora = () =>
  ponte.post("/api/uso/ler", {}).then((r: Qualquer) => {
    if (r?.limites) aplicarUso({ limites: r.limites });
    avisar();
    return r;
  });

export const trabalhoSemeado = () => semeado;
