// O cliente dos apps (docs/frentes-do-front.md): a lista dos apps vem da fatia `apps` de `GET /api/estado` (os
// manifestos de `.lifeos/apps/*/app.yaml`), e a tela de cada um, de `GET /api/apps/:slug` (o manifesto e os dados
// já resolvidos de cada bloco), carregada sob demanda e guardada aqui. Mudou um manifesto (`muda` apps) ou um arquivo
// da pasta de um app (`muda` nota), a tela é buscada de novo.
//
// Sem a ponte, os apps são os de exemplo (Finanças e Treino, `dados/apps-exemplo.js`), como no protótipo.
//
// Um app de projeto (docs/apps-projeto.md) traz `projeto` (o estado dos processos e do túnel; `null` nos apps de
// notas). O estado mais novo de cada um fica em `PROJETOS`: chega na lista, na tela, na resposta de cada botão e no SSE
// `app-projeto` `{ slug, projeto }`; quem desenha ouve `muda` de `apps` com `op: 'projeto'`.
//
// Um app plugin (docs/reestruturacao/spec.md §3) traz o estado do container; o mais novo chega na lista, na resposta de
// cada botão e no SSE `app` `{ slug, app }`; quem desenha ouve `muda` de `apps` com `op: 'plugin'`.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { APPS, appDoManifesto } from '../paginas/_apps.js';
import { INSTALADOS, EXEMPLO } from '../dados/apps.js';

const TELAS = new Map(); // slug → { estado: 'carregando' | 'pronto' | 'erro', dado, erro, promessa }
const PROJETOS = new Map(); // slug → o `projeto` mais novo (processos, túnel, ngrok)
export const INVALIDOS = [];
/** A situação do Docker (os apps plugin): `{ ok, mensagem, como }`, ou `null` sem nenhum app plugin. */
export const DOCKER = { situacao: null };
/** Os slugs criados nesta visita (a etiqueta "novo"). */
const NOVOS = new Set();

/** Troca a lista dos apps (no lugar: quem importou `APPS` continua vendo a mesma lista). */
function porLista(manifestos) {
  const antes = new Set(APPS.map((a) => a.id));
  for (const m of manifestos) if (m?.slug && m.projeto && typeof m.projeto === 'object') PROJETOS.set(m.slug, m.projeto);
  APPS.splice(0, APPS.length, ...manifestos.map((m) => ({ ...appDoManifesto(m), novo: NOVOS.has(m.slug), projeto: PROJETOS.get(m.slug) || null })));
  for (const k of Object.keys(INSTALADOS)) if (!APPS.some((a) => a.id === k)) delete INSTALADOS[k];
  for (const m of manifestos) if (m?.tipo !== 'plugin') INSTALADOS[m.slug] = { ...(INSTALADOS[m.slug] || {}), pasta: m.pasta, skills: m.skills?.length ? m.skills : [m.skill], dominio: dominioDe(m.categoria), notas: m.notas ?? 0, entrevista: m.combinado || null };
  return APPS.filter((a) => !antes.has(a.id));
}
const sem = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const DOM = { financas: 'financas', saude: 'saude', casa: 'casa', trabalho: 'trabalho', pessoas: 'pessoas', estudos: 'estudos', lazer: 'lazer' };
export const dominioDe = (categoria) => DOM[sem(categoria)] || null;

if (ponte.ligada) {
  loja.recurso('apps', {
    carregar(fatia) {
      const f = fatia && typeof fatia === 'object' ? fatia : { apps: [] };
      porLista(Array.isArray(f.apps) ? f.apps : []);
      INVALIDOS.splice(0, INVALIDOS.length, ...(Array.isArray(f.invalidos) ? f.invalidos : []));
      DOCKER.situacao = f.docker && typeof f.docker === 'object' ? f.docker : null;
      TELAS.clear();
    },
    aplicar({ op, id, dado }) {
      if (!id) return recarregarLista();
      if (dado && dado.dados) { esquecer(id); return; } // um registro mudou (tipo A, importação): a tela busca de novo
      if (op === 'removeu') { const k = APPS.findIndex((a) => a.id === id); if (k >= 0) APPS.splice(k, 1); delete INSTALADOS[id]; esquecer(id); return; }
      if (op === 'criou') NOVOS.add(id);
      esquecer(id);
      recarregarLista().then((novos) => { if (novos.length) document.dispatchEvent(new CustomEvent('lifeos:app-novo', { detail: novos.map((a) => a.id) })); });
    },
  });
  // um arquivo da pasta de um app mudou (a skill escreveu, a pessoa editou fora): a tela daquele app fica velha
  ponte.em('muda', (m) => {
    if (m?.recurso !== 'nota' || typeof m.id !== 'string') return;
    for (const a of APPS) if (a.pasta && m.id.startsWith(a.pasta)) esquecer(a.id);
  });
  // um processo (ou o túnel) de um app de projeto mudou de estado
  ponte.em('app-projeto', (d) => { if (d && typeof d.slug === 'string') aplicarProjeto(d.slug, d.projeto); });
  // um app plugin mudou de estado (o Docker religou o container, alguém ligou ou desligou)
  ponte.em('app', (d) => { if (d && typeof d.slug === 'string') aplicarPlugin(d.app); });
} else {
  porLista(EXEMPLO.map((x) => x.manifesto));
}

let recarregando = null;
async function recarregarLista() {
  recarregando ||= ponte.get('/api/apps').then((r) => {
    const novos = porLista(r?.apps || []);
    INVALIDOS.splice(0, INVALIDOS.length, ...(r?.invalidos || []));
    DOCKER.situacao = r?.docker && typeof r.docker === 'object' ? r.docker : null;
    loja.avisar('muda', { recurso: 'apps', op: 'recarregar' });
    // um app novo entra no Início com o widget (a casca do Início desenha quando abrir)
    if (novos.length) import('../paginas/_widgets.js').then((w) => w.completar?.()).catch(() => {});
    return novos;
  }).catch(() => []).finally(() => { recarregando = null; });
  return recarregando;
}

function esquecer(slug) {
  const t = TELAS.get(slug);
  if (!t) return;
  if (t.estado === 'carregando') { t.velha = true; return; } // chega e busca de novo
  if (t.estado === 'erro') { TELAS.delete(slug); return; }
  carregarTela(slug); // quem está vendo recebe a versão nova (e o `muda` avisa), sem passar pelo "carregando"
}

/** A tela de um app: `{ estado, dado: { manifesto, blocos, hoje }, erro }`. Pede à ponte na primeira vez. */
export function telaDoApp(slug) {
  if (!ponte.ligada) {
    const ex = EXEMPLO.find((x) => x.manifesto.slug === slug);
    return ex ? { estado: 'pronto', dado: ex } : { estado: 'erro', erro: 'Esse app não existe.' };
  }
  return TELAS.get(slug) || carregarTela(slug);
}

function carregarTela(slug) {
  const velho = TELAS.get(slug);
  const t = { estado: velho?.dado ? 'pronto' : 'carregando', dado: velho?.dado || null, erro: null };
  t.promessa = ponte.get(`/api/apps/${encodeURIComponent(slug)}`).then((d) => { t.estado = 'pronto'; t.dado = d; t.erro = null; if (d?.projeto && typeof d.projeto === 'object') guardarProjeto(slug, d.projeto); }, (e) => { t.estado = 'erro'; t.erro = e.message; t.status = e.status; })
    .finally(() => { if (t.velha && TELAS.get(slug) === t) { t.velha = false; carregarTela(slug); } else loja.avisar('muda', { recurso: 'apps', id: slug, op: 'tela' }); });
  TELAS.set(slug, t);
  return t;
}

/** Tipo A: muda um registro pela tela (marcar, escolher a categoria). Devolve a resposta da ponte. */
export async function mudarRegistro(slug, corpo) {
  if (!ponte.ligada) return { ok: true, local: true };
  return ponte.patch(`/api/apps/${encodeURIComponent(slug)}/registros`, corpo);
}

/** Tipo A: o extrato (CSV ou OFX) vai para `POST /api/apps/:slug/importar`. */
export async function importarExtrato(slug, arquivo) {
  const fd = new FormData();
  fd.append('arquivo', arquivo, arquivo.name || 'extrato.csv');
  return ponte.api('POST', `/api/apps/${encodeURIComponent(slug)}/importar`, fd);
}

/** Fixa ou solta um app no menu: `PATCH /api/apps/:slug` (grava `apps_fixados` nas preferências). */
export async function fixarNaPonte(slug, fixado) {
  return ponte.patch(`/api/apps/${encodeURIComponent(slug)}`, { fixado });
}

export const ligada = () => ponte.ligada;

// ------------------------------------------------------------------ apps de projeto (docs/apps-projeto.md)
/** O estado mais novo do projeto de um app (ou `null`: um app de notas). */
export const projetoDe = (slug) => PROJETOS.get(slug) || null;

/** Guarda sem avisar (a lista e a tela trazem o estado junto). */
function guardarProjeto(slug, p) {
  if (!p || typeof p !== 'object') return;
  PROJETOS.set(slug, p);
  const a = APPS.find((x) => x.id === slug); if (a) a.projeto = p;
}

/** Um estado novo (SSE ou resposta de um botão): guarda e avisa quem desenha (a tela, a lista, o widget). */
export function aplicarProjeto(slug, p) {
  if (!p || typeof p !== 'object') return;
  guardarProjeto(slug, p);
  const t = TELAS.get(slug); if (t?.dado) t.dado = { ...t.dado, projeto: p };
  loja.avisar('muda', { recurso: 'apps', id: slug, op: 'projeto' });
}

const rotaDoProjeto = (slug, resto) => `/api/apps/${encodeURIComponent(slug)}/projeto/${resto}`;

/** Ligar, desligar ou reiniciar (o app inteiro, ou só `processo`). Devolve o `projeto` novo, já aplicado. */
export async function acaoNoProjeto(slug, acao, processo = null) {
  if (!['ligar', 'desligar', 'reiniciar'].includes(acao)) throw new Error('Ação desconhecida.');
  const p = await ponte.post(rotaDoProjeto(slug, acao), processo ? { processo } : {});
  aplicarProjeto(slug, p);
  return p;
}

/** Liga ou desliga o túnel (ngrok). Devolve o `projeto` novo, já aplicado. */
export async function tunelDoProjeto(slug, ligar) {
  const p = await ponte.post(rotaDoProjeto(slug, 'tunel'), { ligar: !!ligar });
  aplicarProjeto(slug, p);
  return p;
}

/** As últimas linhas do log (de um processo, ou de todos): `[{ t, processo, fluxo: 'out' | 'err', texto }]`. */
export async function logsDoProjeto(slug, { processo = null, linhas = 200 } = {}) {
  const q = new URLSearchParams({ linhas: String(linhas) });
  if (processo) q.set('processo', processo);
  const r = await ponte.get(`${rotaDoProjeto(slug, 'logs')}?${q}`);
  return Array.isArray(r?.linhas) ? r.linhas : [];
}

/** Pede o estado de novo à ponte (o "Conferir de novo" depois de instalar o ngrok: a ponte detecta o ngrok agora). */
export async function conferirProjeto(slug) {
  const d = await ponte.get(`/api/apps/${encodeURIComponent(slug)}?conferir=1`);
  if (d?.projeto) aplicarProjeto(slug, d.projeto);
  return d?.projeto || null;
}

// ------------------------------------------------------------------ apps plugin (docs/reestruturacao/spec.md §3)
/** Um estado novo de um app plugin (a resposta de um botão): troca na lista e avisa quem desenha. */
function aplicarPlugin(r) {
  if (!r || r.tipo !== 'plugin' || !r.slug) return;
  const novo = appDoManifesto(r), k = APPS.findIndex((x) => x.id === r.slug);
  if (k >= 0) APPS[k] = { ...APPS[k], ...novo }; else APPS.push(novo);
  loja.avisar('muda', { recurso: 'apps', id: r.slug, op: 'plugin' });
}

/** Instala um app plugin pelo modelo (nesta onda, só o `exemplo`): a ponte copia e sobe; o estado chega pelo SSE. */
export async function instalarPlugin(slug) {
  const r = await ponte.post(`/api/apps/${encodeURIComponent(slug)}/instalar`, {});
  aplicarPlugin(r);
  recarregarLista();
  return r;
}

/** Ligar, desligar ou reiniciar um app plugin. Devolve o app com o estado novo, já aplicado. */
export async function acaoNoPlugin(slug, acao) {
  if (!['ligar', 'desligar', 'reiniciar'].includes(acao)) throw new Error('Ação desconhecida.');
  const r = await ponte.post(`/api/apps/${encodeURIComponent(slug)}/${acao}`, {});
  aplicarPlugin(r);
  return r;
}

/**
 * As últimas linhas do log do app plugin (texto do `docker compose logs`, de todos os serviços ou só de `servico`) e
 * os serviços do app: `{ linhas: [texto], servicos: [nome] }`.
 */
export async function logsDoPlugin(slug, { linhas = 200, servico = null } = {}) {
  const q = new URLSearchParams({ linhas: String(linhas) });
  if (servico) q.set('servico', servico);
  const r = await ponte.get(`/api/apps/${encodeURIComponent(slug)}/logs?${q}`);
  return { linhas: Array.isArray(r?.linhas) ? r.linhas : [], servicos: Array.isArray(r?.servicos) ? r.servicos : [] };
}

/** Pede a lista de novo à ponte (recarregar o estado do Docker). */
export const recarregarApps = () => recarregarLista();
