// A vista de um app (docs/apps-vista.md): a tela e o widget que o Claude desenhou em HTML, rodando na origem isolada
// (`http://127.0.0.1:<portaArtefatos>/app/<slug>/vista|widget`) num `<iframe sandbox="allow-scripts">` sem
// `allow-same-origin`. A vista não age sozinha: ela PEDE por `postMessage`, e aqui o app confere cada pedido (a mensagem
// vem daquele iframe, o tipo é da lista fechada, a skill é do app, a nota é da pasta do app) antes de agir.
//
//   altura  { px }       a vista cresce sem barra de rolagem própria (só a tela, nunca o widget), entre 120 e 20000
//   rodar   { skill }    só a `skill` do app ou uma de `skills`: abre a execução (como o botão de skill) e avisa
//   abrir   { caminho }  só um caminho dentro da `pasta` do app: vai para #/memoria/<caminho>
//   ajustar { texto }    abre o chat flutuante com "Ajustar o app <nome>: <texto>" (até 500 caracteres)
//
// O app reenvia `{ tema }` quando o tema muda e recarrega o iframe quando uma nota da pasta muda (SSE `muda` de
// recurso `nota`, com espera de 1 s para juntar rajadas).
import { origemDosArtefatos } from '../dados/artefatos.js';
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';

export const ESPERA_RECARGA = 1000;
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tema = () => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A origem isolada (`http://127.0.0.1:<portaArtefatos>`): a da fatia de artefatos, ou a do estado da ponte. */
export function origemIsolada() {
  return origemDosArtefatos() || loja.estadoDaPonte?.artefatos?.origem || null;
}

/** O endereço da vista (`tela: 'vista'`) ou do widget (`tela: 'widget'`, com o tamanho em colunas × linhas). */
export function urlDaVista(slug, { tela = 'vista', largura = 3, altura = 3 } = {}) {
  const o = origemIsolada();
  if (!o || !SLUG.test(String(slug))) return null;
  const q = new URLSearchParams({ tema: tema() });
  if (tela === 'widget') { q.set('largura', String(Math.max(1, Math.round(largura)))); q.set('altura', String(Math.max(1, Math.round(altura)))); }
  return `${o}/app/${slug}/${tela === 'widget' ? 'widget' : 'vista'}?${q}`;
}

/** O `<iframe>` (ainda sem `src`: quem liga é `ligarVista`, que sabe o tamanho e o tema da hora). */
export const iframeDaVista = ({ nome, classe = 'ap-vista', tour = '', widget = false }) =>
  `<iframe class="${classe}" sandbox="allow-scripts" referrerpolicy="no-referrer" title="${atr(widget ? `O widget do app ${nome}` : `A tela do app ${nome}`)}"${tour ? ` data-tour="${tour}"` : ''}></iframe>`;

/** As skills que a vista pode pedir: a `skill` do app e as de `skills`. */
export const skillsDoApp = (m) => [m?.skill, ...(Array.isArray(m?.skills) ? m.skills : [])].filter((s) => typeof s === 'string' && s);

/** O caminho de uma nota, se ele fica dentro da pasta do app (sem `..`, sem barra no começo, sem pasta oculta). */
export function caminhoNaPasta(caminho, pasta) {
  const p = String(pasta || '').replace(/^\/+|\/+$/g, '');
  if (typeof caminho !== 'string' || !p) return null;
  const c = caminho.trim().replace(/\\/g, '/');
  if (!c || c.length > 400 || c.startsWith('/') || /[\0-\x1f]/.test(c)) return null;
  const partes = c.split('/');
  if (partes.some((x) => !x || x === '.' || x === '..' || x.startsWith('.'))) return null;
  if (!c.startsWith(p + '/') || c === p + '/') return null;
  return c;
}

/**
 * Liga um iframe de vista: põe o `src`, ouve os pedidos dele, manda o tema e recarrega quando a pasta muda.
 * `op`: { app (o da casca), manifesto, tela: 'vista' | 'widget', largura, altura, aoMudarAltura? }.
 * Devolve `{ recarregar(), parar() }`.
 */
export function ligarVista(iframe, op) {
  const { app } = op;
  let m = op.manifesto || {};
  const slug = m.slug, pasta = String(m.pasta || '').replace(/\/+$/, '');
  const url = () => urlDaVista(slug, { tela: op.tela, largura: op.largura, altura: op.altura });
  const montarSrc = () => { const u = url(); if (u) iframe.src = u; else iframe.removeAttribute('src'); };
  montarSrc();

  function aoReceber(e) {
    if (!iframe.contentWindow || e.source !== iframe.contentWindow) return; // só daquele iframe
    const d = e.data;
    if (!d || typeof d !== 'object' || typeof d.lifeos !== 'string') return;
    if (d.lifeos === 'altura') {
      if (op.tela === 'widget') return;
      const px = Number(d.px);
      if (!Number.isFinite(px)) return;
      const h = Math.round(Math.min(20000, Math.max(120, px)));
      iframe.style.height = h + 'px';
      op.aoMudarAltura?.(h);
      return;
    }
    if (d.lifeos === 'rodar') {
      const skill = typeof d.skill === 'string' ? d.skill.trim() : '';
      if (!skill || !skillsDoApp(m).includes(skill)) return; // skill alheia: ignora
      const r = loja.criar(skill, { modelo: 'Sonnet', origem: 'voce', tela: `Apps › ${m.nome}` });
      app.toast(`Pedido enviado ao Claude: <code>${app.esc(skill)}</code>. Aviso quando estiver pronto.`);
      if (r?.id) app.ir('entregas/' + r.id);
      return;
    }
    if (d.lifeos === 'abrir') {
      const c = caminhoNaPasta(d.caminho, pasta);
      if (c) app.ir('memoria/' + c);
      return;
    }
    if (d.lifeos === 'ajustar') {
      const t = typeof d.texto === 'string' ? d.texto.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
      app.abrirPaleta(`Ajustar o app ${m.nome}: ${t}`);
    }
    // qualquer outra coisa: ignora
  }
  addEventListener('message', aoReceber);

  // o tema: a vista ouve { tema } (o script da ponte troca o data-tema), sem recarregar
  const mo = new MutationObserver(() => { try { iframe.contentWindow?.postMessage({ tema: tema() }, '*'); } catch { /* sem janela ainda */ } });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  // uma nota da pasta mudou (a skill escreveu, a pessoa editou): recarrega, juntando as rajadas
  let espera = null;
  const recarregar = () => { clearTimeout(espera); espera = setTimeout(() => { espera = null; if (iframe.isConnected) montarSrc(); }, ESPERA_RECARGA); };
  const pararSse = ponte.ligada ? ponte.em('muda', (x) => {
    if (x?.recurso === 'nota' && typeof x.id === 'string' && pasta && x.id.startsWith(pasta + '/')) recarregar();
  }) : () => {};

  return {
    recarregar,
    trocarManifesto(novo) { if (novo) m = novo; },
    parar() { removeEventListener('message', aoReceber); mo.disconnect(); pararSse(); clearTimeout(espera); },
  };
}
