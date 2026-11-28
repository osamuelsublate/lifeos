// O cliente dos apps (docs/frentes-do-front.md): a lista dos apps vem da fatia `apps` de `GET /api/estado` (os
// manifestos de `.lifeos/apps/*/app.yaml`), e a tela de cada um, de `GET /api/apps/:slug` (o manifesto e os dados
// já resolvidos de cada bloco), carregada sob demanda e guardada aqui. Mudou um manifesto (`muda` apps) ou um arquivo
// da pasta de um app (`muda` nota), a tela é buscada de novo.
//
// Sem a ponte, os apps são os de exemplo (Finanças e Treino, `dados/apps-exemplo.js`), como no protótipo.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { APPS, appDoManifesto } from '../paginas/_apps.js';
import { INSTALADOS, EXEMPLO } from '../dados/apps.js';

const TELAS = new Map(); // slug → { estado: 'carregando' | 'pronto' | 'erro', dado, erro, promessa }
export const INVALIDOS = [];
/** Os slugs criados nesta visita (a etiqueta "novo"). */
const NOVOS = new Set();

/** Troca a lista dos apps (no lugar: quem importou `APPS` continua vendo a mesma lista). */
function porLista(manifestos) {
  const antes = new Set(APPS.map((a) => a.id));
  APPS.splice(0, APPS.length, ...manifestos.map((m) => ({ ...appDoManifesto(m), novo: NOVOS.has(m.slug) })));
  for (const k of Object.keys(INSTALADOS)) if (!APPS.some((a) => a.id === k)) delete INSTALADOS[k];
  for (const m of manifestos) INSTALADOS[m.slug] = { ...(INSTALADOS[m.slug] || {}), pasta: m.pasta, skills: m.skills?.length ? m.skills : [m.skill], dominio: dominioDe(m.categoria), notas: m.notas ?? 0, entrevista: m.combinado || null };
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
} else {
  porLista(EXEMPLO.map((x) => x.manifesto));
}

let recarregando = null;
async function recarregarLista() {
  recarregando ||= ponte.get('/api/apps').then((r) => {
    const novos = porLista(r?.apps || []);
    INVALIDOS.splice(0, INVALIDOS.length, ...(r?.invalidos || []));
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
  t.promessa = ponte.get(`/api/apps/${encodeURIComponent(slug)}`).then((d) => { t.estado = 'pronto'; t.dado = d; t.erro = null; }, (e) => { t.estado = 'erro'; t.erro = e.message; t.status = e.status; })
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
