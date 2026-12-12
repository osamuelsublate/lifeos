// O app plugin (docs/reestruturacao/spec.md §3, §4.1): um app que o LifeOS sobe num container pelo Docker da máquina,
// com a tela atrás do portão (`http://127.0.0.1:7731/apps/<slug>/`). Aqui ficam a barra (o estado, Ligar / Desligar /
// Reiniciar, Abrir em nova aba, Logs), a tela (o iframe do portão, ou o estado vazio, ou o erro com as últimas linhas
// do log, ou o aviso do Docker), a gaveta dos logs (por serviço), o ponto de estado da lista e o aviso do Docker parado.
//
// O guarda-chuva (onda 3.1): um app com mais de um serviço (`app`, `worker`, `fila`…) mostra um ponto por serviço na
// barra (o estado de cada um vem em `servicos`); clicar num serviço abre os logs só dele. Com o principal ligado e um
// serviço fora do ar, o estado geral é "Ligado em parte".
//
// O estado chega da ponte (`GET /api/apps`, a resposta de cada botão e o SSE `app` `{ slug, app }`, que vem dos eventos
// do Docker: o container caiu e voltou, alguém ligou) e fica em `APPS` (`clientes/apps.js`). O iframe vem do portão,
// na origem dos artefatos (outra origem que a do LifeOS): o app não vê o token nem os cookies do LifeOS.
//
// A internet (onda 3.3): o botão Internet abre o painel do app (`GET|POST /api/apps/:slug/internet`): ligar e
// desligar, os endereços públicos das rotas públicas e a chave (`X-API-Key`), cada um com "Copiar". O túnel do ngrok é
// um só para todos os apps (o domínio fixo fica em Configurações › Servidor local).
import { acaoNoPlugin, DOCKER, logsDoPlugin } from '../clientes/apps.js';
import { ponte } from '../ponte.js';
import { abrirPermissoes } from './_apps-permissoes.js';
import { abrirExportar } from './_apps-importar.js';
import { abrirSegredos } from './_apps-segredo.js';

/** O tema do LifeOS agora; a tela do app recebe `?tema=` ao abrir e `{ tipo: "tema", tema }` a cada troca (spec §8). */
const tema = () => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');
const comTema = (u) => { try { const x = new URL(u); x.searchParams.set('tema', tema()); return x.href; } catch { return u; } };
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** O sandbox do iframe do app (o portão é outra origem: `allow-same-origin` é a do próprio app, nunca a do LifeOS). */
export const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals';

/** Só um endereço do portão dos apps, no próprio computador, entra no iframe. */
export function urlLocal(u) {
  if (typeof u !== 'string') return null;
  try { const x = new URL(u); return x.protocol === 'http:' && x.hostname === '127.0.0.1' && x.port && x.pathname.startsWith('/apps/') ? x.href : null; } catch { return null; }
}

export const ESTADOS = {
  ligado: { nome: 'Ligado', cls: 'sucesso' },
  ligando: { nome: 'Ligando', cls: 'atencao' },
  parcial: { nome: 'Ligado em parte', cls: 'atencao' },
  desligado: { nome: 'Desligado', cls: 'neutro' },
  erro: { nome: 'Com erro', cls: 'perigo' },
};

/** O pontinho de estado (o de "ligando" pulsa). */
export const ponto = (estado, titulo = '') => `<i class="pj-ponto e-${atr(estado)}"${titulo ? ` title="${atr(titulo)}"` : ''} aria-hidden="true"></i>`;
const POLL_LOGS = 2000;
const LINHAS_DA_GAVETA = 2000;
const LINHAS_DO_ERRO = 15;
const hora = (iso) => { const d = new Date(iso); return iso && Number.isFinite(+d) ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''; };

/** O estado do app plugin (`ligado` | `ligando` | `desligado` | `erro`). */
export const estadoDoPlugin = (a) => (ESTADOS[a?.plugin?.estado] ? a.plugin.estado : 'desligado');

/** Os serviços do app (`{ nome, estado, erro }`, o principal primeiro), como a ponte mandou. */
export const servicosDoPlugin = (a) => (Array.isArray(a?.manifesto?.servicos) ? a.manifesto.servicos : [])
  .filter((x) => x && typeof x.nome === 'string')
  .map((x) => ({ nome: x.nome, estado: ESTADOS[x.estado] && x.estado !== 'parcial' ? x.estado : 'desligado', erro: x.erro || null }));

/** O estado geral para a barra e a lista: o do principal, ou `parcial` quando ele está ligado e outro serviço não. */
export function estadoGeralDoPlugin(a) {
  const e = estadoDoPlugin(a);
  return e === 'ligado' && servicosDoPlugin(a).some((x) => x.estado !== 'ligado') ? 'parcial' : e;
}

/** Uma linha do `docker compose logs --timestamps` (`app-1  | 2026-…Z texto`) em `{ t, servico, texto }`. */
export function lerLinhaDoLog(l) {
  const m = /^(\S+?)(?:-\d+)?\s+\|\s?(?:(\d{4}-\d\d-\d\dT\S+)\s)?(.*)$/.exec(String(l ?? ''));
  return m ? { servico: m[1], t: m[2] || null, texto: m[3] } : { servico: '', t: null, texto: String(l ?? '') };
}

/** O ponto do app plugin na lista de Apps (com o nome do estado para leitores de tela). */
export function pontoDoPlugin(a) {
  const e = estadoGeralDoPlugin(a), n = ESTADOS[e].nome;
  return `<span class="pj-ponto-lista e-${e}" title="${atr(n)}" data-plugin-estado="${e}">${ponto(e)}<span class="so-leitor">${atr(n)}</span></span>`;
}

/** O aviso do Docker parado ou ausente (a lista de Apps e a tela do app), ou `''` quando ele responde. */
export function avisoDoDocker(svg, esc) {
  const d = DOCKER.situacao;
  if (!d || d.ok) return '';
  return `<div class="aviso perigo" data-docker="parado" role="status">${svg('info', 'st perigo')}<div><b>${esc(d.mensagem || 'O Docker não está respondendo.')}</b>
    <div class="p suave">${esc(d.como || 'Abra o Docker Desktop e recarregue esta tela.')}</div></div></div>`;
}

const FALHOU = { ligar: 'O app não ligou', desligar: 'O app não desligou', reiniciar: 'O app não reiniciou' };

/**
 * Monta a tela de um app plugin em `raiz`. Devolve `{ atualizar(a), parar(), ajustarAltura() }`: `atualizar` troca o
 * estado sem recarregar o iframe enquanto o app segue ligado.
 */
export function montarPlugin(raiz, op) {
  const { app } = op, { svg, esc } = app;
  let a = op.app_;
  const slug = a.id;
  let pedindo = null, frameChave = '';
  const logs = { aberto: false, filtro: '', seguir: true, servicos: [], linhas: [], chave: '', timer: null };
  let erroChave = '', erroLinhas = null;

  raiz.innerHTML = `
    <div class="pj" data-plugin="${atr(slug)}">
      <div class="pj-barra" data-tour="app.plugin.barra">
        <div class="pj-estado" data-tour="app.plugin.estado"></div>
        <div class="pj-acoes"></div>
      </div>
      <div class="pj-palco">
        <div class="pj-area" data-tour="app.plugin.tela"></div>
        <aside class="pj-logs" id="pg-logs" hidden aria-label="Logs do app"></aside>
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
    const e = estadoDoPlugin(a), g = estadoGeralDoPlugin(a), url = urlLocal(a.plugin?.url), noAr = e === 'ligado' && !!url;
    const ss = servicosDoPlugin(a);
    // um ponto por serviço (o guarda-chuva); clicar abre os logs dele
    const servicos = ss.length > 1 ? `<span class="pj-procs" data-pg-servicos>${ss.map((x) => `<button type="button" class="pj-proc e-${x.estado}" data-pg-servico="${atr(x.nome)}" data-estado="${x.estado}" title="${atr(`${x.nome}: ${ESTADOS[x.estado].nome}${x.erro ? ` · ${x.erro}` : ''}. Clique para ver os logs dele.`)}">${ponto(x.estado)}<span>${esc(x.nome)}</span><span class="so-leitor">${atr(ESTADOS[x.estado].nome)}</span></button>`).join('')}</span>` : '<span class="p suave">container</span>';
    $('.pj-estado').innerHTML = `<span class="pj-geral e-${g}" data-pj-geral="${g}" title="${atr(a.plugin?.erro || '')}">${ponto(g)}<b>${ESTADOS[g].nome}</b></span>${servicos}`;
    const esp = (x) => (pedindo === x ? ' aria-busy="true" disabled' : pedindo ? ' disabled' : '');
    const gira = (x, ic) => (pedindo === x ? svg('giro', 'st gira') : svg(ic));
    const ligar = `<button type="button" class="btn pri" data-pg="ligar"${esp('ligar')}>${gira('ligar', 'play')}Ligar</button>`;
    const desligar = `<button type="button" class="btn" data-pg="desligar"${esp('desligar')}>${gira('desligar', 'pausa')}Desligar</button>`;
    const reiniciar = (pri) => `<button type="button" class="btn${pri ? ' pri' : ''}" data-pg="reiniciar"${esp('reiniciar')} title="Parar e ligar o app de novo">${gira('reiniciar', 'refresh')}Reiniciar</button>`;
    const botoes = e === 'desligado' ? ligar : e === 'erro' ? reiniciar(true) + desligar : desligar + reiniciar(false);
    $('.pj-acoes').innerHTML = `${botoes}
      <a class="btn${noAr ? '' : ' desligado'}" data-pg="abrir" ${noAr ? `href="${atr(url)}" target="_blank" rel="noopener noreferrer"` : 'aria-disabled="true" tabindex="-1"'} title="${noAr ? 'Abrir o app numa aba nova' : 'O app está desligado'}">${svg('external')}<span class="some-640">Abrir em nova aba</span></a>
      <button type="button" class="btn${logs.aberto ? ' on' : ''}" data-pg="logs" aria-expanded="${logs.aberto}" aria-controls="pg-logs">${svg('terminal')}Logs</button>
      <button type="button" class="btn" data-pg="internet" title="Receber pedidos da internet nas rotas públicas do app">${svg('globe')}<span class="some-640">Internet</span></button>
      <button type="button" class="btn" data-pg="permissoes" title="O que o app pode usar do LifeOS">${svg('shield')}<span class="some-640">Permissões</span></button>
      <button type="button" class="btn" id="pg-exportar-${atr(slug)}" data-pg="exportar" title="Baixar o app num .zip, com ou sem os dados" aria-haspopup="menu">${svg('box')}<span class="some-640">Exportar</span></button>
      <button type="button" class="btn" data-pg="segredos" title="As chaves de serviços de fora que o app usa">${svg('hex')}<span class="some-640">Segredos</span></button>`;
  }

  const linhaHtml = (l) => {
    const x = lerLinhaDoLog(l);
    return `<div class="pj-l"><time>${esc(hora(x.t))}</time>${x.servico ? `<b>${esc(x.servico)}</b>` : ''}<span>${esc(x.texto)}</span></div>`;
  };

  /** As últimas linhas do log no estado de erro (lidas uma vez a cada erro novo). */
  async function lerLinhasDoErro(chave) {
    try {
      const r = await logsDoPlugin(slug, { linhas: LINHAS_DO_ERRO });
      if (chave !== erroChave) return;
      erroLinhas = r.linhas;
    } catch (err) {
      if (chave !== erroChave) return;
      erroLinhas = [`Não deu para ler os logs: ${err.message}`];
    }
    const caixa = $('[data-pg-erro-log]');
    if (caixa) { caixa.innerHTML = erroLinhas.length ? erroLinhas.map(linhaHtml).join('') : '<span class="suave p">O log está vazio.</span>'; caixa.scrollTop = caixa.scrollHeight; }
  }

  function desenharArea() {
    const e = estadoDoPlugin(a), url = urlLocal(a.plugin?.url), nome = esc(a.nome || slug);
    if (e !== 'erro') erroChave = '';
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
        <p>Na primeira vez o Docker monta a imagem do app; pode levar um pouco. Se o app caiu, o Docker já está religando.</p>
        <button type="button" class="btn" data-pg="logs">${svg('terminal')}Acompanhar nos logs</button></div>`;
      return;
    }
    if (e === 'erro') {
      const chave = String(a.plugin?.erro || 'erro');
      if (chave !== erroChave) { erroChave = chave; erroLinhas = null; lerLinhasDoErro(chave); }
      const linhas = erroLinhas === null ? `<span class="suave p">${svg('giro', 'st gira')} Lendo as últimas linhas do log…</span>`
        : erroLinhas.length ? erroLinhas.map(linhaHtml).join('') : '<span class="suave p">O log está vazio.</span>';
      area.innerHTML = `<div class="pj-vazio pj-erro" data-pg-vazio="erro"><span class="pj-icone e-erro">${svg('xc')}</span><h3>O app parou com erro</h3>
        ${a.plugin?.erro ? `<p class="pj-erro-msg">${esc(String(a.plugin.erro))}</p>` : ''}
        <div class="pj-erro-log" data-pg-erro-log aria-label="As últimas linhas do log">${linhas}</div>
        <div class="pj-vazio-acoes"><button type="button" class="btn pri" data-pg="reiniciar"${pedindo ? ' disabled' : ''}>${svg('refresh')}Reiniciar</button>
          <button type="button" class="btn" data-pg="logs">${svg('terminal')}Ver todos os logs</button></div></div>`;
      const caixa = $('[data-pg-erro-log]'); caixa.scrollTop = caixa.scrollHeight; // as últimas linhas à vista
      return;
    }
    area.innerHTML = `<div class="pj-vazio" data-pg-vazio="desligado"><span class="pj-icone">${svg('monitor')}</span><h3>Desligado</h3>
      <p>O ${nome} está desligado. Ligue para usar: ele roda num container aqui no seu computador.</p>
      <div class="pj-vazio-acoes"><button type="button" class="btn pri g" data-pg="ligar"${pedindo ? ' disabled' : ''}>${svg('play')}Ligar</button></div></div>`;
  }

  // o tema do LifeOS mudou (ou a tela acabou de carregar): o app recebe `{ tipo: "tema", tema }`, só na origem dele
  function mandarTema() {
    const f = area.querySelector('iframe.pj-tela');
    try { if (f?.contentWindow) f.contentWindow.postMessage({ tipo: 'tema', tema: tema() }, new URL(f.src).origin); } catch { /* ainda carregando */ }
  }
  const moTema = new MutationObserver(mandarTema);
  moTema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });


  // ---------------------------------------------------------------- a gaveta dos logs (por serviço)
  function desenharGaveta() {
    const g = $('#pg-logs'); g.hidden = !logs.aberto;
    palco.classList.toggle('com-logs', logs.aberto);
    if (!logs.aberto) { pararLogs(); return; }
    if (!g.firstElementChild) {
      g.innerHTML = `<div class="pj-logs-cab"><b>${svg('terminal')}Logs</b><div class="seg pj-logs-filtro" role="group" aria-label="Serviço"></div>
          <button type="button" class="btn-ic nu" data-pg="logs-copiar" title="Copiar as linhas">${svg('copy')}</button><button type="button" class="btn-ic nu" data-pg="logs-fechar" title="Fechar os logs">${svg('x')}</button></div>
        <div class="pj-logs-corpo" tabindex="0"><div class="pj-logs-linhas"><span class="suave p">${svg('giro', 'st gira')} Lendo…</span></div></div>
        <button type="button" class="btn p pj-logs-fim" data-pg="logs-fim" hidden>${svg('chevdown')}Ir para o fim</button>`;
      g.querySelector('.pj-logs-corpo').addEventListener('scroll', (e) => {
        const c = e.currentTarget; logs.seguir = c.scrollHeight - c.scrollTop - c.clientHeight < 24;
        g.querySelector('.pj-logs-fim').hidden = logs.seguir;
      });
    }
    desenharFiltro();
  }
  function desenharFiltro() {
    const f = $('.pj-logs-filtro'); if (!f) return;
    // com um serviço só, o filtro não ajuda
    f.innerHTML = logs.servicos.length > 1 ? [['', 'Todos'], ...logs.servicos.map((s) => [s, s])]
      .map(([k, n]) => `<button type="button" data-pg-filtro="${atr(k)}" class="${logs.filtro === k ? 'on' : ''}" aria-pressed="${logs.filtro === k}">${esc(n)}</button>`).join('') : '';
  }
  async function lerLogs() {
    clearTimeout(logs.timer); logs.timer = null;
    if (!logs.aberto || !raiz.isConnected) return;
    const filtro = logs.filtro;
    try {
      const r = await logsDoPlugin(slug, { linhas: LINHAS_DA_GAVETA, servico: filtro || null });
      if (!logs.aberto || filtro !== logs.filtro) return;
      if (r.servicos.join() !== logs.servicos.join()) { logs.servicos = r.servicos; desenharFiltro(); }
      const chave = `${filtro}|${r.linhas.length}|${r.linhas[r.linhas.length - 1] || ''}`;
      if (chave !== logs.chave) {
        logs.chave = chave; logs.linhas = r.linhas;
        const caixa = $('.pj-logs-linhas');
        if (caixa) caixa.innerHTML = r.linhas.length ? r.linhas.map(linhaHtml).join('') : `<span class="suave p">Nada por aqui ainda${filtro ? ` no serviço ${esc(filtro)}` : ''}.</span>`;
        const c = $('.pj-logs-corpo'); if (c && logs.seguir) c.scrollTop = c.scrollHeight;
      }
    } catch (err) {
      const caixa = $('.pj-logs-linhas');
      if (caixa && !logs.linhas.length) caixa.innerHTML = `<span class="pj-l err"><span>Não deu para ler os logs: ${esc(err.message)}</span></span>`;
    } finally {
      if (logs.aberto && raiz.isConnected) logs.timer = setTimeout(lerLogs, document.hidden ? POLL_LOGS * 3 : POLL_LOGS);
    }
  }
  function pararLogs() { clearTimeout(logs.timer); logs.timer = null; logs.chave = ''; }
  function abrirLogs(abrir) {
    logs.aberto = abrir; logs.seguir = true;
    desenharBarra(); desenharGaveta();
    if (abrir) lerLogs();
  }
  function copiar(texto, aviso) {
    const ok = () => app.toast(aviso), nao = () => app.toast('Não deu para copiar: selecione o texto e copie.', 4000, { erro: true });
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texto).then(ok, nao); else nao();
  }

  async function acao(x) {
    if (pedindo) return;
    pedindo = x; desenharBarra(); desenharArea();
    try { const r = await acaoNoPlugin(slug, x); if (r) a = { ...a, manifesto: { ...a.manifesto, servicos: r.servicos ?? a.manifesto?.servicos }, plugin: { ...a.plugin, estado: r.estado, erro: r.erro, url: r.url } }; }
    catch (e) { app.toast(`${FALHOU[x]}: ${esc(e.message)}`, 7000, { erro: true }); }
    finally { pedindo = null; desenharBarra(); desenharArea(); }
  }

  raiz.addEventListener('click', (ev) => {
    const f = ev.target.closest('[data-pg-filtro]');
    if (f) { logs.filtro = f.dataset.pgFiltro; logs.chave = ''; logs.seguir = true; desenharFiltro(); lerLogs(); return; }
    const sv = ev.target.closest('[data-pg-servico]');
    if (sv) {
      logs.filtro = sv.dataset.pgServico; logs.chave = '';
      if (!logs.servicos.includes(logs.filtro)) logs.servicos = servicosDoPlugin(a).map((x) => x.nome).sort();
      if (logs.aberto) { logs.seguir = true; desenharFiltro(); lerLogs(); } else abrirLogs(true);
      return;
    }
    const b = ev.target.closest('[data-pg]'); if (!b) return;
    const x = b.dataset.pg;
    if (x === 'ligar' || x === 'desligar' || x === 'reiniciar') return void acao(x);
    if (x === 'permissoes') return void abrirPermissoes(app, slug, a.nome || slug);
    if (x === 'internet') return void abrirInternet(app, slug, a.nome || slug);
    if (x === 'exportar') return void abrirExportar(app, slug, a.nome || slug, b);
    if (x === 'segredos') return void abrirSegredos(app, slug, a.nome || slug);
    if (x === 'logs') return abrirLogs(!logs.aberto);
    if (x === 'logs-fechar') return abrirLogs(false);
    if (x === 'logs-fim') { const c = $('.pj-logs-corpo'); logs.seguir = true; c.scrollTop = c.scrollHeight; b.hidden = true; return; }
    if (x === 'logs-copiar') return copiar(logs.linhas.map((l) => { const y = lerLinhaDoLog(l); return `${hora(y.t)} ${y.servico} ${y.texto}`; }).join('\n'), 'Linhas copiadas.');
    if (x === 'recarregar') import('../clientes/apps.js').then((c) => c.recarregarApps());
  });

  desenharBarra(); desenharArea();
  requestAnimationFrame(ajustarAltura);
  return {
    atualizar(novo) { if (!novo) return; a = novo; desenharBarra(); desenharArea(); },
    ajustarAltura,
    parar() { pararLogs(); logs.aberto = false; removeEventListener('resize', ajustarAltura); moTema.disconnect(); },
  };
}

// ---------------------------------------------------------------- a internet (onda 3.3)
const LINK_NGROK = 'https://ngrok.com/download';
const PAINEL_NGROK = 'https://dashboard.ngrok.com/get-started/your-authtoken';

/** Abre o painel Internet do app `slug`: ligar e desligar, os endereços públicos e a chave, com "Copiar". */
export function abrirInternet(app, slug, nome = slug) {
  const { svg, esc } = app;
  const rota = `/api/apps/${encodeURIComponent(slug)}/internet`;
  const j = app.janela(`<div class="janela-cab">${svg('globe')}Internet de ${esc(nome)}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo" data-net><p class="p suave">${svg('giro', 'st gira')} Lendo…</p></div>
    <div class="janela-pe"><button class="btn" data-fechar>Fechar</button></div>`, { classe: 'net-app' });
  const corpo = j.el.querySelector('[data-net]');
  let d = null, pedindo = false;
  const copiavel = (texto, rotulo, aviso) => `<div class="pj-url" style="margin:4px 0"><code style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(texto)}</code><button type="button" class="btn p" data-net-copiar="${atr(texto)}" data-net-aviso="${atr(aviso)}" title="${atr(rotulo)}">${svg('copy')}Copiar</button></div>`;

  function desenhar() {
    if (!d) return;
    const t = d.tunel || { estado: 'desligado' }, ng = d.ngrok || { instalado: true, autenticado: true };
    const chave = `<h4 style="margin:14px 0 4px">A chave</h4><p class="p suave">Quem chama manda no cabeçalho <code>X-API-Key</code>. Sem ela, o app responde "chave faltando".</p>${copiavel(d.chave, 'Copiar a chave', 'Chave copiada.')}`;
    if (!d.publicas.length) {
      corpo.innerHTML = `<p class="p">${esc(d.nome)} não tem rotas públicas, então nada dele vai para a internet.</p>
        <p class="p suave">Um app diz o que pode receber pedidos de fora em <code>"rotas": { "publicas": ["api/webhook"] }</code> no <code>lifeos-app.json</code>. O resto do app (a tela, a API) nunca sai.</p>`;
      return;
    }
    if (!d.ligada && (!ng.instalado || !ng.autenticado)) {
      corpo.innerHTML = `<p class="p"><b>${ng.instalado ? 'O ngrok está instalado, falta autenticar.' : 'Para pôr o app na internet, falta o ngrok.'}</b> É uma vez só:</p>
        <ol class="p">${ng.instalado ? '' : `<li>Instale o ngrok (<a href="${LINK_NGROK}" target="_blank" rel="noopener noreferrer">ngrok.com/download</a>; no Linux: <code>sudo snap install ngrok</code>).</li>`}
          <li>Copie o seu token no <a href="${PAINEL_NGROK}" target="_blank" rel="noopener noreferrer">painel do ngrok</a> (a conta grátis serve).</li>
          <li>No terminal: <code>ngrok config add-authtoken &lt;seu-token&gt;</code></li></ol>
        <p class="p suave">O LifeOS nunca pede nem guarda o seu token.</p>
        <div class="pj-net-acoes"><button type="button" class="btn" data-net="conferir">${svg('refresh')}Já fiz, conferir</button></div>`;
      return;
    }
    const rotas = `<p class="p suave">Sai pela internet só ${d.publicas.length > 1 ? 'estas rotas' : 'esta rota'}: ${d.publicas.map((r) => `<code>${esc(r)}</code>`).join(', ')}. O resto do app dá "não encontrado" de fora.</p>`;
    if (d.ligada && t.estado === 'ligado') {
      corpo.innerHTML = `<p class="p" data-net-estado="ligado"><b>${esc(d.nome)} está na internet.</b>${d.appLigado ? '' : ' <span class="suave">O app está desligado: ligue para ele responder.</span>'}</p>${rotas}
        <h4 style="margin:14px 0 4px">${d.enderecos.length > 1 ? 'Os endereços' : 'O endereço'}</h4>${d.enderecos.map((u) => copiavel(u, 'Copiar o endereço', 'Endereço copiado.')).join('')}
        ${chave}
        <p class="p suave" style="margin-top:10px">O túnel é um só para todos os apps (o mesmo domínio), cada um no seu caminho.${d.dominio ? '' : ' Sem domínio fixo, o endereço muda a cada vez que o túnel liga: ponha o seu em Configurações › Servidor local.'}</p>
        <div class="pj-net-acoes"><button type="button" class="btn" data-net="desligar"${pedindo ? ' disabled' : ''}>${pedindo ? svg('giro', 'st gira') : svg('x')}Desligar a internet</button></div>`;
      return;
    }
    const erro = t.estado === 'erro' && t.erro;
    corpo.innerHTML = `<p class="p" data-net-estado="${erro ? 'erro' : 'desligado'}"><b>${erro ? 'O túnel não abriu.' : `${esc(d.nome)} não está na internet.`}</b></p>
      ${erro ? `<p class="pj-erro-msg">${esc(t.erro)}</p>` : ''}${rotas}
      ${chave}
      <div class="pj-net-acoes"><button type="button" class="btn pri" data-net="ligar"${pedindo ? ' disabled' : ''}>${pedindo ? svg('giro', 'st gira') : svg('globe')}${erro ? 'Tentar de novo' : 'Ligar'}</button></div>`;
  }

  async function carregar(conferir = false) {
    try { d = await ponte.get(`${rota}${conferir ? '?conferir=1' : ''}`); desenhar(); }
    catch (e) { corpo.innerHTML = `<p class="p">${svg('flag', 'st perigo')} Não deu para ler a internet do app: ${esc(e.message)}</p>`; }
  }

  corpo.addEventListener('click', async (ev) => {
    const cp = ev.target.closest('[data-net-copiar]');
    if (cp) {
      const nao = () => app.toast('Não deu para copiar: selecione o texto e copie.', 4000, { erro: true });
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(cp.dataset.netCopiar).then(() => app.toast(cp.dataset.netAviso), nao); else nao();
      return;
    }
    const b = ev.target.closest('[data-net]');
    if (!b || pedindo) return;
    const x = b.dataset.net;
    if (x === 'conferir') return void carregar(true);
    pedindo = true; desenhar();
    try {
      d = await ponte.post(rota, { ligar: x === 'ligar' });
      if (x === 'desligar') app.toast('O app saiu da internet.');
    } catch (e) { app.toast(`Não deu para ${x === 'ligar' ? 'ligar' : 'desligar'} a internet: ${esc(e.message)}`, 7000, { erro: true }); }
    finally { pedindo = false; desenhar(); }
  });

  carregar();
  return j;
}
