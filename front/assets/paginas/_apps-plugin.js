// O app plugin (docs/reestruturacao/spec.md §3, §4.1): um app que o LifeOS sobe num container pelo Docker da máquina,
// com a tela atrás do portão (`http://127.0.0.1:7731/apps/<slug>/`). Aqui ficam a barra (o estado, Ligar / Desligar,
// Abrir em nova aba, Logs), a tela (o iframe do portão, ou o estado vazio, ou o erro, ou o aviso do Docker), o ponto de
// estado da lista e o aviso do Docker parado.
//
// O estado chega da ponte (`GET /api/apps`, a resposta de cada botão e o SSE `muda` de `apps`) e fica em `APPS`
// (`clientes/apps.js`). Reaproveita do app de projeto o sandbox do iframe, a regra do endereço local e o visual.
import { acaoNoPlugin, DOCKER, logsDoPlugin } from '../clientes/apps.js';
import { ESTADOS, SANDBOX, ponto, urlLocal } from './_apps-projeto.js';

/** O tema do LifeOS agora; a tela do app recebe `?tema=` ao abrir e `{ tipo: "tema", tema }` a cada troca (spec §8). */
const tema = () => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');
const comTema = (u) => { try { const x = new URL(u); x.searchParams.set('tema', tema()); return x.href; } catch { return u; } };
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const POLL_LOGS = 2000;

/** O estado do app plugin (`ligado` | `ligando` | `desligado` | `erro`). */
export const estadoDoPlugin = (a) => (ESTADOS[a?.plugin?.estado] ? a.plugin.estado : 'desligado');

/** O ponto do app plugin na lista de Apps (com o nome do estado para leitores de tela). */
export function pontoDoPlugin(a) {
  const e = estadoDoPlugin(a), n = ESTADOS[e].nome;
  return `<span class="pj-ponto-lista e-${e}" title="${atr(n)}" data-plugin-estado="${e}">${ponto(e)}<span class="so-leitor">${atr(n)}</span></span>`;
}

/** O aviso do Docker parado ou ausente (a lista de Apps e a tela do app), ou `''` quando ele responde. */
export function avisoDoDocker(svg, esc) {
  const d = DOCKER.situacao;
  if (!d || d.ok) return '';
  return `<div class="aviso perigo" data-docker="parado" role="status">${svg('info', 'st perigo')}<div><b>${esc(d.mensagem || 'O Docker não está respondendo.')}</b>
    <div class="p suave">${esc(d.como || 'Abra o Docker Desktop e recarregue esta tela.')}</div></div></div>`;
}

/**
 * Monta a tela de um app plugin em `raiz`. Devolve `{ atualizar(a), parar(), ajustarAltura() }`: `atualizar` troca o
 * estado sem recarregar o iframe enquanto o app segue ligado.
 */
export function montarPlugin(raiz, op) {
  const { app } = op, { svg, esc } = app;
  let a = op.app_;
  const slug = a.id;
  let pedindo = null, logsAbertos = false, timerLogs = null, frameChave = '';

  raiz.innerHTML = `
    <div class="pj" data-plugin="${atr(slug)}">
      <div class="pj-barra" data-tour="app.plugin.barra">
        <div class="pj-estado" data-tour="app.plugin.estado"></div>
        <div class="pj-acoes"></div>
      </div>
      <div class="pj-palco">
        <div class="pj-area" data-tour="app.plugin.tela"></div>
        <aside class="pj-logs" id="pg-logs" hidden aria-label="Logs do app"><div class="pj-logs-cab"><b>${svg('terminal')}Logs</b></div><div class="pj-logs-corpo"><pre class="pg-logs-linhas" style="margin:0;white-space:pre-wrap"></pre></div></aside>
      </div>
    </div>`;
  const $ = (s) => raiz.querySelector(s);
  const area = $('.pj-area'), palco = $('.pj-palco');

  function ajustarAltura() {
    if (!palco.isConnected) return;
    const topo = palco.getBoundingClientRect().top + scrollY;
    const celular = matchMedia('(max-width: 760px)').matches;
    palco.style.height = Math.max(celular ? 420 : 380, innerHeight - topo - (celular ? 76 : 72)) + 'px';
  }
  addEventListener('resize', ajustarAltura);

  function desenharBarra() {
    const e = estadoDoPlugin(a), E = ESTADOS[e], url = urlLocal(a.plugin?.url), noAr = e === 'ligado' && !!url;
    $('.pj-estado').innerHTML = `<span class="pj-geral e-${e}" data-pj-geral="${e}" title="${atr(a.plugin?.erro || '')}">${ponto(e)}<b>${E.nome}</b></span><span class="p suave">container</span>`;
    const desligado = e === 'desligado' || e === 'erro';
    const esp = (x) => (pedindo === x ? ' aria-busy="true" disabled' : pedindo ? ' disabled' : '');
    const gira = (x, ic) => (pedindo === x ? svg('giro', 'st gira') : svg(ic));
    $('.pj-acoes').innerHTML = `
      ${desligado
        ? `<button type="button" class="btn pri" data-pg="ligar"${esp('ligar')}>${gira('ligar', 'play')}Ligar</button>`
        : `<button type="button" class="btn" data-pg="desligar"${esp('desligar')}>${gira('desligar', 'pausa')}Desligar</button>`}
      <a class="btn${noAr ? '' : ' desligado'}" data-pg="abrir" ${noAr ? `href="${atr(url)}" target="_blank" rel="noopener noreferrer"` : 'aria-disabled="true" tabindex="-1"'} title="${noAr ? 'Abrir o app numa aba nova' : 'O app está desligado'}">${svg('external')}<span class="some-640">Abrir em nova aba</span></a>
      <button type="button" class="btn${logsAbertos ? ' on' : ''}" data-pg="logs" aria-expanded="${logsAbertos}" aria-controls="pg-logs">${svg('terminal')}Logs</button>`;
  }

  function desenharArea() {
    const e = estadoDoPlugin(a), url = urlLocal(a.plugin?.url), nome = esc(a.nome || slug);
    if (e === 'ligado' && url) {
      if (frameChave === url && area.querySelector('iframe.pj-tela')) return; // segue ligado: o iframe fica
      frameChave = url;
      area.innerHTML = `<div class="pj-moldura"><iframe class="pj-tela" sandbox="${SANDBOX}" allow="clipboard-write" referrerpolicy="no-referrer" title="${atr(`A tela do app ${a.nome || slug}`)}"></iframe><div class="pj-carregando">${svg('giro', 'st gira')}<span>Abrindo o app…</span></div></div>`;
      const f = area.querySelector('iframe.pj-tela'), c = area.querySelector('.pj-carregando');
      f.addEventListener('load', () => { c.hidden = true; mandarTema(); });
      setTimeout(() => { c.hidden = true; }, 8000);
      f.src = comTema(url);
      return;
    }
    frameChave = '';
    const d = DOCKER.situacao;
    if (d && !d.ok) {
      area.innerHTML = `<div class="pj-vazio pj-erro" data-pg-vazio="docker"><span class="pj-icone e-erro">${svg('xc')}</span><h3>${esc(d.mensagem || 'O Docker não está respondendo.')}</h3>
        <p>${esc(d.como || 'Abra o Docker Desktop e recarregue esta tela.')}</p>
        <div class="pj-vazio-acoes"><button type="button" class="btn pri" data-pg="recarregar">${svg('refresh')}Conferir de novo</button></div></div>`;
      return;
    }
    if (e === 'ligando') {
      area.innerHTML = `<div class="pj-vazio" data-pg-vazio="ligando"><span class="pj-icone e-ligando">${svg('rocket')}</span><h3>Ligando o ${nome}…</h3>
        <p>Na primeira vez o Docker monta a imagem do app; pode levar um pouco.</p>
        <button type="button" class="btn" data-pg="logs">${svg('terminal')}Acompanhar nos logs</button></div>`;
      return;
    }
    if (e === 'erro') {
      area.innerHTML = `<div class="pj-vazio pj-erro" data-pg-vazio="erro"><span class="pj-icone e-erro">${svg('xc')}</span><h3>O ${nome} parou com um erro</h3>
        ${a.plugin?.erro ? `<p class="pj-erro-msg">${esc(String(a.plugin.erro))}</p>` : ''}
        <div class="pj-vazio-acoes"><button type="button" class="btn pri" data-pg="ligar"${pedindo ? ' disabled' : ''}>${svg('refresh')}Tentar de novo</button>
          <button type="button" class="btn" data-pg="logs">${svg('terminal')}Ver os logs</button></div></div>`;
      return;
    }
    area.innerHTML = `<div class="pj-vazio" data-pg-vazio="desligado"><span class="pj-icone">${svg('monitor')}</span><h3>O ${nome} está desligado</h3>
      <p>Ligue para usar. Ele roda num container aqui no seu computador.</p>
      <div class="pj-vazio-acoes"><button type="button" class="btn pri g" data-pg="ligar"${pedindo ? ' disabled' : ''}>${svg('play')}Ligar o app</button></div></div>`;
  }

  // o tema do LifeOS mudou (ou a tela acabou de carregar): o app recebe `{ tipo: "tema", tema }`, só na origem dele
  function mandarTema() {
    const f = area.querySelector('iframe.pj-tela');
    try { if (f?.contentWindow) f.contentWindow.postMessage({ tipo: 'tema', tema: tema() }, new URL(f.src).origin); } catch { /* ainda carregando */ }
  }
  const moTema = new MutationObserver(mandarTema);
  moTema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  async function lerLogs() {
    if (!logsAbertos) return;
    try {
      const linhas = await logsDoPlugin(slug, 300);
      const pre = $('.pg-logs-linhas'); if (!pre) return;
      pre.textContent = linhas.length ? linhas.join('\n') : 'O log está vazio.';
      const corpo = $('.pj-logs-corpo'); corpo.scrollTop = corpo.scrollHeight;
    } catch (e) {
      const pre = $('.pg-logs-linhas'); if (pre) pre.textContent = `Não deu para ler os logs: ${e.message}`;
    }
    clearTimeout(timerLogs);
    if (logsAbertos) timerLogs = setTimeout(lerLogs, POLL_LOGS);
  }

  async function acao(x) {
    if (pedindo) return;
    pedindo = x; desenharBarra(); desenharArea();
    try { const r = await acaoNoPlugin(slug, x); if (r) a = { ...a, plugin: { ...a.plugin, estado: r.estado, erro: r.erro, url: r.url } }; }
    catch (e) { app.toast(`${x === 'ligar' ? 'O app não ligou' : 'O app não desligou'}: ${esc(e.message)}`, 7000, { erro: true }); }
    finally { pedindo = null; desenharBarra(); desenharArea(); }
  }

  raiz.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pg]'); if (!b) return;
    const x = b.dataset.pg;
    if (x === 'ligar' || x === 'desligar') return void acao(x);
    if (x === 'logs') {
      logsAbertos = !logsAbertos; $('#pg-logs').hidden = !logsAbertos; desenharBarra();
      if (logsAbertos) lerLogs(); else clearTimeout(timerLogs);
      return;
    }
    if (x === 'recarregar') import('../clientes/apps.js').then((c) => c.recarregarApps());
  });

  desenharBarra(); desenharArea();
  requestAnimationFrame(ajustarAltura);
  return {
    atualizar(novo) { if (!novo) return; a = novo; desenharBarra(); desenharArea(); },
    ajustarAltura,
    parar() { clearTimeout(timerLogs); logsAbertos = false; removeEventListener('resize', ajustarAltura); moTema.disconnect(); },
  };
}
