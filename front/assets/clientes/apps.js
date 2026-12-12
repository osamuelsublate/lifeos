// O cliente dos apps (docs/frentes-do-front.md, docs/08-apps.md): a lista vem da fatia `apps` de `GET /api/estado`
// (os apps plugin de `~/lifeos-apps/*/lifeos-app.json`, com o estado vindo do Docker, e os apps em planejamento). Sem
// a ponte, a lista fica vazia (só o cartão "Novo app").
//
// Um app plugin (docs/reestruturacao/spec.md §3) traz o estado do container; o mais novo chega na lista, na resposta de
// cada botão e no SSE `app` `{ slug, app }`; quem desenha ouve `muda` de `apps` com `op: 'plugin'`.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { APPS, appDoManifesto } from '../paginas/_apps.js';

export const INVALIDOS = [];
/** A situação do Docker (os apps plugin): `{ ok, mensagem, como }`, ou `null` sem nenhum app plugin. */
export const DOCKER = { situacao: null };
/** A lista já chegou da ponte? (sem a ponte, ela é vazia desde o começo) */
export const LISTA = { carregada: !ponte.ligada };
/** Os slugs criados nesta visita (a etiqueta "novo"). */
const NOVOS = new Set();

/** Troca a lista dos apps (no lugar: quem importou `APPS` continua vendo a mesma lista). */
function porLista(apps) {
  const antes = new Set(APPS.map((a) => a.id));
  APPS.splice(0, APPS.length, ...apps.filter((m) => m?.tipo === 'plugin' && m.slug).map((m) => ({ ...appDoManifesto(m), novo: NOVOS.has(m.slug) })));
  return APPS.filter((a) => !antes.has(a.id));
}

if (ponte.ligada) {
  loja.recurso('apps', {
    carregar(fatia) {
      const f = fatia && typeof fatia === 'object' ? fatia : { apps: [] };
      porLista(Array.isArray(f.apps) ? f.apps : []);
      LISTA.carregada = true;
      INVALIDOS.splice(0, INVALIDOS.length, ...(Array.isArray(f.invalidos) ? f.invalidos : []));
      DOCKER.situacao = f.docker && typeof f.docker === 'object' ? f.docker : null;
    },
    aplicar({ op, id }) {
      if (!id) return recarregarLista();
      if (op === 'removeu') { const k = APPS.findIndex((a) => a.id === id); if (k >= 0) APPS.splice(k, 1); return; }
      if (op === 'criou') NOVOS.add(id);
      recarregarLista().then((novos) => { if (novos.length) document.dispatchEvent(new CustomEvent('lifeos:app-novo', { detail: novos.map((a) => a.id) })); });
    },
  });
  // um app plugin mudou de estado (o Docker religou o container, alguém ligou ou desligou)
  ponte.em('app', (d) => { if (d && typeof d.slug === 'string') aplicarPlugin(d.app); });
}

let recarregando = null;
async function recarregarLista() {
  recarregando ||= ponte.get('/api/apps').then((r) => {
    const novos = porLista(r?.apps || []);
    LISTA.carregada = true;
    INVALIDOS.splice(0, INVALIDOS.length, ...(r?.invalidos || []));
    DOCKER.situacao = r?.docker && typeof r.docker === 'object' ? r.docker : null;
    loja.avisar('muda', { recurso: 'apps', op: 'recarregar' });
    // um app novo entra no Início com o widget (a casca do Início desenha quando abrir)
    if (novos.length) import('../paginas/_widgets.js').then((w) => w.completar?.()).catch(() => {});
    return novos;
  }).catch(() => []).finally(() => { recarregando = null; });
  return recarregando;
}

/** Fixa ou solta um app no menu: `PATCH /api/apps/:slug` (grava `apps_fixados` nas preferências). */
export async function fixarNaPonte(slug, fixado) {
  return ponte.patch(`/api/apps/${encodeURIComponent(slug)}`, { fixado });
}

export const ligada = () => ponte.ligada;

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
