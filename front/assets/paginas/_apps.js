// O que as páginas de app compartilham: a lista dos apps e quais estão fixados no menu principal.
// Só o que é personalizado é app. Agenda, Diário e E-mail são partes nativas do LifeOS, com aba própria.
//
// Um app é um manifesto (`.lifeos/apps/<slug>/app.yaml`): a lista vem da ponte (`clientes/apps.js` a preenche, no
// lugar) e, sem a ponte, dos manifestos de exemplo. Cada item tem a forma que as páginas já usam: `{ id, nome, ic,
// desc, skill }`, mais a categoria, a pasta e o manifesto inteiro.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';

export const APPS = [];

/** Um manifesto na forma da lista. Um app plugin (docs/reestruturacao/spec.md §3) vem com `tipo: 'plugin'`. */
export const appDoManifesto = (m) => (m?.tipo === 'plugin' ? (m.estado === 'planejamento' ? appEmPlanejamento(m) : appDoPlugin(m)) : {
  id: m.slug, nome: m.nome, ic: m.icone || 'apps', desc: m.descricao, skill: m.skill, categoria: m.categoria || '', pasta: m.pasta,
  skills: m.skills?.length ? m.skills : [m.skill], notas: m.notas ?? null, manifesto: m,
  // a tela e o widget desenhados pelo Claude (docs/apps-vista.md): `vista.html` e `widget.html` do app
  vista: !!m.vista, widgetVista: !!(m.widget_vista ?? m.widgetVista),
  // o app de projeto (docs/apps-projeto.md): o estado dos processos e do túnel; `null` num app de notas
  projeto: m.projeto && typeof m.projeto === 'object' ? m.projeto : null,
});

/**
 * Um app plugin na forma da lista: um container que o LifeOS subiu, com a tela atrás do portão. `plugin` traz o estado
 * (`ligado` | `ligando` | `desligado` | `erro`), o erro, o endereço no portão (`url`) e o do cartão do Início
 * (`widget`, ou `null`).
 */
export const appDoPlugin = (m) => ({
  id: m.slug, nome: m.nome, ic: m.icone || 'apps', desc: m.descricao || '', skill: null, skills: [], categoria: '', pasta: null, notas: null,
  manifesto: m, vista: false, widgetVista: false, projeto: null,
  plugin: { estado: m.estado || 'desligado', erro: m.erro || null, url: m.url || null, widget: m.widget || null, versao: m.versao || '' },
});

/**
 * Um app em planejamento (onda 4.1): a pasta `~/lifeos-apps/<slug>/` com `spec/` e sem `infra/` (a entrevista do
 * `/spec-plan` ainda não acabou, ou o app ainda não foi construído). `planejamento` traz a etapa da entrevista (1 a 7)
 * e se o `plan/indice.md` já existe (com a onda ativa dele, onda 4.2); a tela do app mostra o plano
 * (`GET /api/apps/:slug/plano`) e o botão "Construir a próxima onda".
 */
export const appEmPlanejamento = (m) => ({
  id: m.slug, nome: m.nome, ic: m.icone || 'apps', desc: m.descricao || '', skill: null, skills: [], categoria: '', pasta: null, notas: null,
  manifesto: m, vista: false, widgetVista: false, projeto: null, plugin: null,
  planejamento: { etapa: Number(m.planejamento?.etapa) || 1, plano: !!m.planejamento?.plano, onda: m.planejamento?.onda || null },
});

/** "em planejamento · etapa 3 de 7" ou "em planejamento · plano pronto". */
export const textoDoPlanejamento = (a) => `em planejamento · ${a.planejamento?.plano ? 'plano pronto' : `etapa ${a.planejamento?.etapa || 1} de 7`}`;

// apps fixados no menu principal (entram antes da aba Apps). Com a ponte, a lista mora nas preferências
// (`apps_fixados`, gravada por `PATCH /api/apps/:slug`); sem ela, neste navegador.
const CH_FIX = 'lifeos-apps-fixados';
const prefs = () => loja.estadoDaPonte?.preferencias || null;
function lidos() {
  const p = prefs()?.apps_fixados;
  if (ponte.ligada && Array.isArray(p)) return p;
  try { const v = JSON.parse(localStorage.getItem(CH_FIX) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export const fixados = () => lidos().filter((id) => typeof id === 'string' && APPS.some((a) => a.id === id));

function guardarLocal(v) { try { localStorage.setItem(CH_FIX, JSON.stringify(v)); } catch { /* sem armazenamento: vale só nesta visita */ } }
function avisarCasca(v) {
  // a casca redesenha as abas; com a ponte, as preferências já têm a lista nova (ela não grava de novo)
  const p = prefs(); if (p) p.apps_fixados = v;
  guardarLocal(v);
  document.dispatchEvent(new CustomEvent('lifeos:apps-fixados', { detail: v }));
}

/** Um app excluído sai do menu fixado na hora (a ponte já tirou das preferências). */
export function esquecerFixado(id) { if (lidos().includes(id)) avisarCasca(lidos().filter((x) => x !== id)); }

/**
 * Fixa ou solta um app. Otimista: o menu muda na hora; com a ponte, `PATCH /api/apps/:slug` grava, e se a ponte
 * recusar, volta como estava e `aoFalhar` recebe o erro.
 */
export function fixar(id, sim, { aoFalhar } = {}) {
  const antes = lidos().filter((x) => typeof x === 'string');
  const v = antes.filter((x) => x !== id); if (sim) v.push(id);
  avisarCasca(v);
  if (ponte.ligada) {
    import('../clientes/apps.js').then((c) => c.fixarNaPonte(id, sim)).then((r) => {
      if (Array.isArray(r?.apps_fixados) && JSON.stringify(r.apps_fixados) !== JSON.stringify(lidos())) avisarCasca(r.apps_fixados);
    }, (e) => { avisarCasca(antes); aoFalhar?.(e); });
  }
  return v;
}
