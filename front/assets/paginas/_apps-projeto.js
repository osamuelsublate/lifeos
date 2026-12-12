// O app de projeto (docs/apps-projeto.md): um app web de verdade que a ponte liga como processo (backend, front,
// worker), todos atrás do portão da ponte (`http://127.0.0.1:7731/apps/<slug>/`). A tela do app é o próprio app web num iframe; aqui ficam a barra
// (o estado de cada processo, Ligar / Desligar / Reiniciar, Abrir em nova aba, Logs e Internet), a gaveta dos logs, o
// painel do túnel (ngrok), o widget do Início e o ponto de estado da lista.
//
// O estado chega da ponte (`projeto` em `GET /api/apps*`, a resposta de cada botão e o SSE `app-projeto`) e fica em
// `clientes/apps.js`; quem desenha ouve `muda` de `apps` com `op: 'projeto'`.
//
// O iframe vem do portão, na origem dos artefatos (outra origem que a do LifeOS): o app não vê o token nem os cookies
// do LifeOS. Só entra em iframe um endereço `http://127.0.0.1:<porta>/apps/…`; a URL do túnel só aparece se for
// `https://`. As portas internas dos processos não aparecem na tela.
import { acaoNoProjeto, conferirProjeto, logsDoProjeto, projetoDe, tunelDoProjeto } from '../clientes/apps.js';

export const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals';
const LINK_NGROK = 'https://ngrok.com/download';
const PAINEL_NGROK = 'https://dashboard.ngrok.com/get-started/your-authtoken';
const POLL_LOGS = 1500;

const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tema = () => (document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro');

/** Só um endereço do portão dos apps, no próprio computador, entra no iframe. */
export function urlLocal(u) {
  if (typeof u !== 'string') return null;
  try { const x = new URL(u); return x.protocol === 'http:' && x.hostname === '127.0.0.1' && x.port && x.pathname.startsWith('/apps/') ? x.href : null; } catch { return null; }
}
/** A URL pública do túnel: só `https://`. */
export function urlPublica(u) {
  if (typeof u !== 'string') return null;
  try { const x = new URL(u); return x.protocol === 'https:' ? x.href.replace(/\/$/, '') : null; } catch { return null; }
}
const origemDe = (u) => { try { return new URL(u).origin; } catch { return null; } };
const comTema = (u) => { try { const x = new URL(u); x.searchParams.set('tema', tema()); return x.href; } catch { return u; } };

// ------------------------------------------------------------------ o estado
export const ESTADOS = {
  ligado: { nome: 'Ligado', cls: 'sucesso' },
  ligando: { nome: 'Ligando', cls: 'atencao' },
  parcial: { nome: 'Ligado em parte', cls: 'atencao' },
  desligado: { nome: 'Desligado', cls: 'neutro' },
  erro: { nome: 'Com erro', cls: 'perigo' },
};
const ESTADO_DO_PROCESSO = { ligado: 'ligado', ligando: 'ligando', desligado: 'desligado', erro: 'erro' };
export const processos = (p) => (Array.isArray(p?.processos) ? p.processos.filter((x) => x && typeof x.nome === 'string') : []);
const estadoDe = (x) => ESTADO_DO_PROCESSO[x?.estado] || 'desligado';
export const principal = (p) => processos(p).find((x) => x.principal) || processos(p)[0] || null;

/** O estado do app inteiro: erro ganha de tudo, depois ligando; todos ligados = ligado; todos desligados = desligado. */
export function estadoGeral(p) {
  const es = processos(p).map(estadoDe);
  if (!es.length) return 'desligado';
  if (es.includes('erro')) return 'erro';
  if (es.includes('ligando')) return 'ligando';
  if (es.every((e) => e === 'ligado')) return 'ligado';
  if (es.every((e) => e === 'desligado')) return 'desligado';
  return 'parcial';
}

/** O pontinho de estado (o de "ligando" pulsa). */
export const ponto = (estado, titulo = '') => `<i class="pj-ponto e-${atr(estado)}"${titulo ? ` title="${atr(titulo)}"` : ''} aria-hidden="true"></i>`;

/** O ponto do app na lista de Apps (com o nome do estado para leitores de tela). */
export function pontoDaLista(p) {
  const e = estadoGeral(p), n = ESTADOS[e].nome;
  return `<span class="pj-ponto-lista e-${e}" title="${atr(n)}" data-pj-estado="${e}">${ponto(e)}<span class="so-leitor">${atr(n)}</span></span>`;
}

const hora = (iso) => { const d = new Date(iso); return Number.isFinite(+d) ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''; };
const desdeTexto = (iso) => { const d = new Date(iso); if (!Number.isFinite(+d)) return ''; const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); return new Date().toDateString() === d.toDateString() ? `desde ${h}` : `desde ${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}, ${h}`; };
function tituloDoProcesso(x) {
  const e = estadoDe(x), partes = [`${x.nome}: ${ESTADOS[e].nome.toLowerCase()}`];
  if (e === 'ligado' && x.desde) partes.push(desdeTexto(x.desde));
  if (x.erro) partes.push(String(x.erro));
  return partes.join(' · ');
}

// ------------------------------------------------------------------ o tour
export const REGIOES_DO_PROJETO = [
  { sel: '[data-tour="app.projeto.estado"]', titulo: 'Os processos do app', tipo: ['A', 'C'], voce: 'Vê se o app está no ar: um ponto por processo (verde ligado, amarelo ligando, cinza desligado, vermelho com erro). Clique num processo para ligar, desligar ou reiniciar só ele, ou ver os logs dele.', claude: 'Nada sozinho: a ponte do LifeOS vigia os processos e religa um que cair.', como: 'cada processo roda com `bash -lc "<comando>"` na pasta do projeto, atrás do portão `/apps/<slug>/` da ponte; o estado chega pelo SSE `app-projeto`' },
  { sel: '[data-tour="app.projeto.ligar"]', titulo: 'Ligar, desligar, reiniciar', tipo: ['A'], voce: 'Liga o app inteiro, desliga ou reinicia. Reiniciar ajuda quando o app travou ou depois de mudar uma configuração.', claude: 'Também liga e reinicia quando ajusta o app, para conferir o resultado.', como: '`POST /api/apps/<app>/projeto/ligar|desligar|reiniciar`' },
  { sel: '[data-tour="app.projeto.abrir"]', titulo: 'Abrir em nova aba', tipo: ['A'], voce: 'Abre o app sozinho numa aba do navegador, com a tela inteira.', claude: 'Nada.' },
  { sel: '[data-tour="app.projeto.logs"]', titulo: 'Logs', tipo: ['A'], voce: 'Abre a gaveta com o que os processos escrevem, ao vivo. Escolha um processo para ver só ele; as linhas de erro ficam em vermelho.', claude: 'Lê os mesmos logs quando você pede para consertar algo.', como: '`GET /api/apps/<app>/projeto/logs`: as últimas 2000 linhas de cada processo' },
  { sel: '[data-tour="app.projeto.internet"]', titulo: 'Internet', tipo: ['A'], voce: 'Põe o app na internet: um processo dele ganha um endereço público (https://<domínio>/apps/<app>/…), para receber pedidos de fora (uma automação, um webhook). Copie o endereço com "Copiar". Sem o ngrok, o painel mostra como instalar e autenticar.', claude: 'Liga o túnel só quando você pede.', como: 'um túnel só do ngrok para o portão dos apps, compartilhado por todos; pela internet só passa o processo que o app declarou em `tunel`. A proteção do endereço é do app: uma chave no cabeçalho, no `.env` do projeto' },
  { sel: '[data-tour="app.projeto.tela"]', titulo: 'A tela do app', tipo: ['A'], voce: 'Usa o app como ele é. Ele roda noutra origem (o portão dos apps), então não vê o seu token nem os cookies do LifeOS.', claude: 'Construiu este app com o terminal, na pasta do projeto; confere cada mudança pelo print e pelos logs.' },
];

// ------------------------------------------------------------------ a página do app
/**
 * Monta a área do app de projeto dentro de `raiz` (o título fica com quem chama). `op`: { app (o da casca), manifesto,
 * slug }. Devolve `{ atualizar(projeto), trocarManifesto(m), parar() }`.
 */
export function montarProjeto(raiz, op) {
  const { app } = op, { svg, esc } = app, slug = op.slug;
  let m = op.manifesto || {};
  let p = projetoDe(slug) || op.projeto || {};
  let pedindo = null; // a ação em curso ('ligar', 'desligar', 'reiniciar', 'tunel'): o botão fica esperando
  const estado = { logs: false, net: false, filtro: '', seguir: true, erroLinhas: null, erroChave: '' };
  let timerLogs = null, chaveLogs = '', frameChave = '';

  raiz.innerHTML = `
    <div class="pj" data-pj="${atr(slug)}">
      <div class="pj-barra" data-tour="app.projeto.barra">
        <div class="pj-estado" data-tour="app.projeto.estado"></div>
        <div class="pj-acoes"></div>
      </div>
      <div class="pj-net" id="pj-net" hidden></div>
      <div class="pj-palco">
        <div class="pj-area" data-tour="app.projeto.tela"></div>
        <aside class="pj-logs" id="pj-logs" hidden aria-label="Logs do app"></aside>
      </div>
    </div>`;
  const $ = (s) => raiz.querySelector(s);
  const area = $('.pj-area'), palco = $('.pj-palco');

  // ---------------------------------------------------------------- a altura: o palco vai até o fim da janela
  function ajustarAltura() {
    if (!palco.isConnected) return;
    const topo = palco.getBoundingClientRect().top + scrollY;
    const celular = matchMedia('(max-width: 760px)').matches;
    palco.style.height = Math.max(celular ? 420 : 380, innerHeight - topo - (celular ? 76 : 72)) + 'px';
  }
  addEventListener('resize', ajustarAltura);

  // ---------------------------------------------------------------- a barra
  function desenharBarra() {
    const ps = processos(p), g = estadoGeral(p), E = ESTADOS[g];
    const url = urlLocal(p.url), pr = principal(p), noAr = !!url && estadoDe(pr) === 'ligado';
    const t = p.tunel || null, tl = t ? (t.estado || 'desligado') : null;
    $('.pj-estado').innerHTML = `
      <span class="pj-geral e-${g}" data-pj-geral="${g}">${ponto(g)}<b>${E.nome}</b></span>
      <span class="pj-procs">${ps.map((x) => { const e = estadoDe(x); return `<button type="button" class="pj-proc e-${e}" id="pj-proc-${atr(x.nome)}" data-pj-proc="${atr(x.nome)}" data-estado="${e}" title="${atr(tituloDoProcesso(x))}" aria-haspopup="menu">${ponto(e)}<span>${esc(x.nome)}</span></button>`; }).join('')}</span>`;
    const desligado = g === 'desligado' || (g === 'erro' && !ps.some((x) => ['ligado', 'ligando'].includes(estadoDe(x))));
    const esp = (a) => (pedindo === a ? ' aria-busy="true" disabled' : pedindo ? ' disabled' : '');
    const gira = (a, ic) => (pedindo === a ? svg('giro', 'st gira') : svg(ic));
    $('.pj-acoes').innerHTML = `
      <span class="pj-grupo" data-tour="app.projeto.ligar">
        ${desligado
          ? `<button type="button" class="btn pri" data-pj="ligar"${esp('ligar')}>${gira('ligar', 'play')}Ligar</button>`
          : `<button type="button" class="btn" data-pj="desligar"${esp('desligar')}>${gira('desligar', 'pausa')}Desligar</button>`}
        <button type="button" class="btn" data-pj="reiniciar"${esp('reiniciar')}${desligado ? ' hidden' : ''} title="Reiniciar o app">${gira('reiniciar', 'refresh')}<span class="some-640">Reiniciar</span></button>
      </span>
      <a class="btn${noAr ? '' : ' desligado'}" data-pj="abrir" data-tour="app.projeto.abrir" ${noAr ? `href="${atr(url)}" target="_blank" rel="noopener noreferrer"` : 'aria-disabled="true" tabindex="-1"'} title="${noAr ? 'Abrir o app numa aba nova' : 'O app está desligado'}">${svg('external')}<span class="some-640">Abrir em nova aba</span></a>
      <button type="button" class="btn${estado.logs ? ' on' : ''}" data-pj="logs" data-tour="app.projeto.logs" aria-expanded="${estado.logs}" aria-controls="pj-logs">${svg('terminal')}Logs</button>
      <button type="button" class="btn pj-btn-net${estado.net ? ' on' : ''}${tl ? ' t-' + atr(tl) : ''}" data-pj="internet" data-tour="app.projeto.internet" aria-expanded="${estado.net}" aria-controls="pj-net">${svg('globe')}Internet${tl === 'ligado' ? ponto('ligado', 'O túnel está ligado') : tl === 'ligando' ? ponto('ligando', 'Ligando o túnel') : tl === 'erro' ? ponto('erro', 'O túnel deu erro') : ''}</button>`;
  }

  // ---------------------------------------------------------------- a tela (o iframe, ou o estado vazio, ou o erro)
  function desenharArea() {
    const pr = principal(p), e = estadoDe(pr), url = urlLocal(p.url) || urlLocal(pr?.url);
    if (e === 'ligado' && url) {
      // o mesmo endereço e o mesmo processo: o iframe fica (não recarrega a cada mudança da barra)
      const chave = `${url}|${pr?.desde || ''}`;
      const atual = area.querySelector('iframe.pj-tela');
      if (atual && frameChave === chave) { desenharAvisoDeErro(); return; }
      frameChave = chave;
      area.innerHTML = `<div class="pj-aviso-proc" hidden></div><div class="pj-moldura"><iframe class="pj-tela" sandbox="${SANDBOX}" allow="clipboard-write" referrerpolicy="no-referrer" title="${atr(`A tela do app ${m.nome || slug}`)}"></iframe><div class="pj-carregando">${svg('giro', 'st gira')}<span>Abrindo o app…</span></div></div>`;
      const f = area.querySelector('iframe.pj-tela'), c = area.querySelector('.pj-carregando');
      f.addEventListener('load', () => { c.hidden = true; mandarTema(); }, { once: true });
      setTimeout(() => { c.hidden = true; }, 8000); // um app que nunca termina de carregar não fica com o aviso para sempre
      f.src = url;
      desenharAvisoDeErro();
      return;
    }
    frameChave = '';
    const nome = esc(m.nome || slug);
    if (e === 'ligando') {
      area.innerHTML = `<div class="pj-vazio" data-pj-vazio="ligando"><span class="pj-icone e-ligando">${svg('rocket')}</span><h3>Ligando o ${nome}…</h3>
        <p>Na primeira vez pode levar um pouco: o app instala e compila antes de abrir.</p>
        <button type="button" class="btn" data-pj="logs">${svg('terminal')}Acompanhar nos logs</button></div>`;
      return;
    }
    if (e === 'erro') {
      const chave = `${pr?.nome}|${pr?.erro || ''}|${pr?.desde || ''}`;
      if (estado.erroChave !== chave) { estado.erroChave = chave; estado.erroLinhas = null; buscarLinhasDoErro(pr); }
      const linhas = estado.erroLinhas;
      area.innerHTML = `<div class="pj-vazio pj-erro" data-pj-vazio="erro"><span class="pj-icone e-erro">${svg('xc')}</span><h3>O ${nome} parou com um erro</h3>
        <p>O processo <code>${esc(pr?.nome || '')}</code> não ficou de pé${pr?.erro ? ':' : '.'}</p>
        ${pr?.erro ? `<p class="pj-erro-msg">${esc(String(pr.erro))}</p>` : ''}
        <div class="pj-erro-log" aria-label="As últimas linhas do log">${linhas === null ? `<span class="suave p">${svg('giro', 'st gira')} Lendo o log…</span>` : linhas.length ? linhas.map(linhaHtml).join('') : '<span class="suave p">O log está vazio.</span>'}</div>
        <div class="pj-vazio-acoes"><button type="button" class="btn pri" data-pj="reiniciar">${svg('refresh')}Tentar de novo</button>
          <button type="button" class="btn" data-pj="logs">${svg('terminal')}Ver os logs</button>
          <button type="button" class="btn" data-pj="consertar">${svg('sparkle')}Pedir ao Claude para consertar</button></div></div>`;
      return;
    }
    area.innerHTML = `<div class="pj-vazio" data-pj-vazio="desligado"><span class="pj-icone">${svg('monitor')}</span><h3>O ${nome} está desligado</h3>
      <p>Ligue para usar. Ele roda aqui no seu computador${processos(p).length > 1 ? `, em ${processos(p).length} processos` : ''}.</p>
      <div class="pj-vazio-acoes"><button type="button" class="btn pri g" data-pj="ligar"${pedindo ? ' disabled' : ''}>${svg('play')}Ligar o app</button></div></div>`;
  }

  // o principal está no ar, mas outro processo caiu: uma faixa em cima da tela
  function desenharAvisoDeErro() {
    const faixa = area.querySelector('.pj-aviso-proc'); if (!faixa) return;
    const caidos = processos(p).filter((x) => estadoDe(x) === 'erro');
    faixa.hidden = !caidos.length;
    faixa.innerHTML = caidos.length ? `${svg('info', 'st perigo')}<span>${caidos.map((x) => `<b>${esc(x.nome)}</b>${x.erro ? `: ${esc(String(x.erro))}` : ' parou'}`).join(' · ')}</span>
      <button type="button" class="btn p" data-pj="logs" data-pj-filtro="${atr(caidos[0].nome)}">Ver os logs</button><button type="button" class="btn p" data-pj="reiniciar" data-pj-processo="${atr(caidos[0].nome)}">Reiniciar ${esc(caidos[0].nome)}</button>` : '';
  }

  async function buscarLinhasDoErro(pr) {
    const chave = estado.erroChave;
    let linhas = [];
    try { linhas = await logsDoProjeto(slug, { processo: pr?.nome || null, linhas: 30 }); } catch { /* sem log: mostra vazio */ }
    if (estado.erroChave !== chave || !raiz.isConnected) return;
    estado.erroLinhas = linhas.slice(-30);
    if (estadoDe(principal(p)) === 'erro') desenharArea();
  }

  // ---------------------------------------------------------------- o túnel (Internet)
  const cmd = (texto) => `<span class="pj-cmd"><code>${esc(texto)}</code><button type="button" class="btn-ic nu" data-pj-copiar="${atr(texto)}" title="Copiar o comando" aria-label="Copiar o comando">${svg('copy')}</button></span>`;
  function desenharNet() {
    const el = $('#pj-net'); el.hidden = !estado.net;
    if (!estado.net) return;
    const t = p.tunel || null, ng = p.ngrok || { instalado: true, autenticado: true };
    const nome = esc(m.nome || slug);
    if (!t) {
      el.innerHTML = `<div class="pj-net-corpo"><span class="pj-net-ic">${svg('globe')}</span><div><h4>Este app ainda não vai para a internet</h4>
        <p class="suave">Para um processo receber pedidos de fora (uma automação, um webhook), o app precisa de um túnel. Peça ao Claude: ele configura e cria a chave que protege o endereço.</p>
        <div class="pj-net-acoes"><button type="button" class="btn" data-pj="pedir-tunel">${svg('sparkle')}Pedir ao Claude</button></div></div></div>`;
      return;
    }
    if (!ng.instalado || !ng.autenticado) {
      const passos = [];
      if (!ng.instalado) passos.push(`<li><b>Instale o ngrok.</b> No Linux: ${cmd('sudo snap install ngrok')} No Mac: ${cmd('brew install ngrok')} Ou baixe em <a href="${LINK_NGROK}" target="_blank" rel="noopener noreferrer">ngrok.com/download</a>.</li>`);
      passos.push(`<li><b>Copie o seu token</b> no <a href="${PAINEL_NGROK}" target="_blank" rel="noopener noreferrer">painel do ngrok</a> (a conta grátis serve).</li>`);
      passos.push(`<li><b>Autentique</b> no terminal, com o token no lugar de <code>&lt;seu-token&gt;</code>: ${cmd('ngrok config add-authtoken <seu-token>')}</li>`);
      passos.push('<li>Volte aqui e clique em <b>Conferir de novo</b>.</li>');
      el.innerHTML = `<div class="pj-net-corpo" data-pj-ngrok="${ng.instalado ? 'sem-token' : 'sem-ngrok'}"><span class="pj-net-ic e-atencao">${svg('globe')}</span><div>
        <h4>${ng.instalado ? 'O ngrok está instalado, falta autenticar' : 'Para pôr o app na internet, falta o ngrok'}</h4>
        <p class="suave">O LifeOS usa o ngrok para dar ao processo <code>${esc(t.processo || '')}</code> um endereço público. É uma vez só:</p>
        <ol class="pj-passos">${passos.join('')}</ol>
        <p class="p suave">O LifeOS nunca pede nem guarda o seu token: ele fica na configuração do ngrok.</p>
        <div class="pj-net-acoes"><button type="button" class="btn" data-pj="conferir">${svg('refresh')}Conferir de novo</button></div></div></div>`;
      return;
    }
    const e = t.estado || 'desligado', pub = urlPublica(t.url);
    if (e === 'ligado' && pub) {
      el.innerHTML = `<div class="pj-net-corpo" data-pj-tunel="ligado"><span class="pj-net-ic e-ligado">${svg('globe')}</span><div>
        <h4>O ${nome} está na internet</h4>
        <div class="pj-url"><code data-pj-url>${esc(pub)}</code><button type="button" class="btn p" data-pj-copiar="${atr(pub)}">${svg('copy')}Copiar</button><a class="btn p nu" href="${atr(pub)}" target="_blank" rel="noopener noreferrer" title="Abrir o endereço público">${svg('external')}</a></div>
        <p class="p suave">Os pedidos para este endereço chegam ao processo <code>${esc(t.processo || '')}</code>; o resto do app não fica visível pela internet. O túnel é um só para todos os apps (o mesmo domínio), cada um no seu caminho. Quem protege é o app: a chave no cabeçalho, guardada no <code>.env</code> do projeto.</p>
        <div class="pj-net-acoes"><button type="button" class="btn" data-pj="tunel-desligar"${pedindo ? ' disabled' : ''}>${pedindo === 'tunel' ? svg('giro', 'st gira') : svg('x')}Tirar da internet</button></div></div></div>`;
      return;
    }
    if (e === 'ligando') {
      el.innerHTML = `<div class="pj-net-corpo" data-pj-tunel="ligando"><span class="pj-net-ic e-ligando">${svg('globe')}</span><div><h4>${svg('giro', 'st gira')} Abrindo o túnel…</h4>
        <p class="suave">O ngrok está pedindo o endereço público para o processo <code>${esc(t.processo || '')}</code>.</p></div></div>`;
      return;
    }
    el.innerHTML = `<div class="pj-net-corpo" data-pj-tunel="${e === 'erro' ? 'erro' : 'desligado'}"><span class="pj-net-ic${e === 'erro' ? ' e-erro' : ''}">${svg('globe')}</span><div>
      <h4>${e === 'erro' ? 'O túnel não abriu' : 'Pôr o app na internet'}</h4>
      ${e === 'erro' && t.erro ? `<p class="pj-erro-msg">${esc(String(t.erro))}</p>` : ''}
      <p class="suave">O processo <code>${esc(t.processo || '')}</code> ganha um endereço público no túnel do LifeOS (<code>https://&lt;domínio&gt;/apps/${esc(slug)}/…</code>), para receber pedidos de fora (uma automação, um webhook). Fica no ar até você tirar ou a ponte reiniciar.</p>
      <div class="pj-net-acoes"><button type="button" class="btn pri" data-pj="tunel-ligar"${pedindo ? ' disabled' : ''}>${pedindo === 'tunel' ? svg('giro', 'st gira') : svg('globe')}${e === 'erro' ? 'Tentar de novo' : 'Ligar o túnel'}</button></div></div></div>`;
  }

  // ---------------------------------------------------------------- os logs (a gaveta, com as linhas ao vivo)
  function linhaHtml(l) {
    const err = l?.fluxo === 'err';
    return `<div class="pj-l${err ? ' err' : ''}"><time>${esc(hora(l?.t))}</time>${l?.processo ? `<b>${esc(String(l.processo))}</b>` : ''}<span>${esc(String(l?.texto ?? ''))}</span></div>`;
  }
  function desenharGaveta() {
    const g = $('#pj-logs'); g.hidden = !estado.logs;
    palco.classList.toggle('com-logs', estado.logs);
    if (!estado.logs) { pararLogs(); return; }
    const ps = processos(p);
    if (estado.filtro && !ps.some((x) => x.nome === estado.filtro)) estado.filtro = '';
    if (!g.firstElementChild) {
      g.innerHTML = `<div class="pj-logs-cab"><b>${svg('terminal')}Logs</b><div class="seg pj-logs-filtro" role="group" aria-label="Processo"></div>
          <button type="button" class="btn-ic nu" data-pj="logs-copiar" title="Copiar as linhas">${svg('copy')}</button><button type="button" class="btn-ic nu" data-pj="logs-fechar" title="Fechar os logs">${svg('x')}</button></div>
        <div class="pj-logs-corpo" tabindex="0"><div class="pj-logs-linhas"><span class="suave p">${svg('giro', 'st gira')} Lendo…</span></div></div>
        <button type="button" class="btn p pj-logs-fim" data-pj="logs-fim" hidden>${svg('chevdown')}Ir para o fim</button>`;
      g.querySelector('.pj-logs-corpo').addEventListener('scroll', (e) => {
        const c = e.currentTarget; estado.seguir = c.scrollHeight - c.scrollTop - c.clientHeight < 24;
        g.querySelector('.pj-logs-fim').hidden = estado.seguir;
      });
    }
    g.querySelector('.pj-logs-filtro').innerHTML = [['', 'Todos'], ...ps.map((x) => [x.nome, x.nome])]
      .map(([k, n]) => `<button type="button" data-pj-filtro="${atr(k)}" class="${estado.filtro === k ? 'on' : ''}" aria-pressed="${estado.filtro === k}">${k ? ponto(estadoDe(ps.find((x) => x.nome === k))) : ''}${esc(n)}</button>`).join('');
    if (!timerLogs) lerLogs();
  }
  let ultimasLinhas = [];
  async function lerLogs() {
    clearTimeout(timerLogs); timerLogs = null;
    if (!estado.logs || !raiz.isConnected) return;
    const filtro = estado.filtro;
    try {
      const linhas = await logsDoProjeto(slug, { processo: filtro || null, linhas: 200 });
      if (!estado.logs || filtro !== estado.filtro) return;
      const ult = linhas[linhas.length - 1], chave = `${filtro}|${linhas.length}|${ult?.t}|${ult?.texto}`;
      if (chave !== chaveLogs) {
        chaveLogs = chave; ultimasLinhas = linhas;
        const caixa = $('.pj-logs-linhas');
        if (caixa) caixa.innerHTML = linhas.length ? linhas.map(linhaHtml).join('') : `<span class="suave p">Nada por aqui ainda${filtro ? ` no processo ${esc(filtro)}` : ''}.</span>`;
        const c = $('.pj-logs-corpo'); if (c && estado.seguir) c.scrollTop = c.scrollHeight;
      }
    } catch (err) {
      const caixa = $('.pj-logs-linhas');
      if (caixa && !ultimasLinhas.length) caixa.innerHTML = `<span class="pj-l err"><span>Não deu para ler os logs: ${esc(err.message)}</span></span>`;
    } finally {
      if (estado.logs && raiz.isConnected) timerLogs = setTimeout(() => (document.hidden ? (timerLogs = setTimeout(lerLogs, POLL_LOGS)) : lerLogs()), POLL_LOGS);
    }
  }
  function pararLogs() { clearTimeout(timerLogs); timerLogs = null; chaveLogs = ''; }
  function abrirLogs(filtro) {
    estado.logs = true; estado.seguir = true;
    if (typeof filtro === 'string') { estado.filtro = filtro; chaveLogs = ''; }
    desenharBarra(); desenharGaveta(); lerLogs();
  }

  // ---------------------------------------------------------------- tudo
  function desenhar() { desenharBarra(); desenharNet(); desenharArea(); if (estado.logs) desenharGaveta(); ajustarAltura(); }

  // o tema do LifeOS mudou: o app recebe `{ tema }` (como a vista), se quiser seguir
  function mandarTema() {
    const f = area.querySelector('iframe.pj-tela'), o = origemDe(f?.src);
    try { if (f?.contentWindow && o) f.contentWindow.postMessage({ tema: tema() }, o); } catch { /* ainda carregando */ }
  }
  const mo = new MutationObserver(mandarTema);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  async function agir(acao, processo = null) {
    if (pedindo) return;
    pedindo = acao; desenharBarra(); desenharArea();
    try {
      p = await acaoNoProjeto(slug, acao, processo);
      if (acao === 'ligar') app.toast(`Ligando o <b>${esc(m.nome || slug)}</b>.`);
    } catch (e) {
      app.toast(`Não deu para ${acao} ${processo ? `o processo ${esc(processo)}` : 'o app'}: ${esc(e.message)}`, 6000, { erro: true });
    } finally { pedindo = null; desenhar(); }
  }
  async function tunel(ligar) {
    if (pedindo) return;
    pedindo = 'tunel'; desenharNet();
    try {
      p = await tunelDoProjeto(slug, ligar);
      if (!ligar) app.toast('O app saiu da internet.');
    } catch (e) {
      app.toast(`O túnel não ${ligar ? 'ligou' : 'desligou'}: ${esc(e.message)}`, 6000, { erro: true });
    } finally { pedindo = null; desenhar(); }
  }
  function copiar(texto, aviso) {
    const ok = () => app.toast(aviso), nao = () => app.toast('Não deu para copiar: selecione o texto e copie.', 4000, { erro: true });
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texto).then(ok, nao); else nao();
  }
  function menuDoProcesso(botao) {
    const x = processos(p).find((y) => y.nome === botao.dataset.pjProc); if (!x) return;
    const e = estadoDe(x), u = urlLocal(x.url);
    const menu = app.menu(botao, `<h4>${ponto(e)} ${esc(x.nome)}${x.principal ? ' <span class="rotulo">a tela</span>' : ''}</h4>
      <p class="pj-menu-info p suave">${esc(ESTADOS[e].nome)}${e === 'ligado' && x.desde ? ` · ${esc(desdeTexto(x.desde))}` : ''}${x.pid ? ` · pid ${esc(String(x.pid))}` : ''}</p>
      ${x.erro ? `<p class="pj-menu-info pj-erro-msg p">${esc(String(x.erro))}</p>` : ''}
      ${e === 'desligado' || e === 'erro' ? `<button data-pj-m="ligar">${svg('play')}Ligar ${esc(x.nome)}</button>` : `<button data-pj-m="desligar">${svg('pausa')}Desligar ${esc(x.nome)}</button>`}
      ${e !== 'desligado' ? `<button data-pj-m="reiniciar">${svg('refresh')}Reiniciar ${esc(x.nome)}</button>` : ''}
      <button data-pj-m="logs">${svg('terminal')}Ver os logs de ${esc(x.nome)}</button>
      ${u && e === 'ligado' ? `<a href="${atr(u)}" target="_blank" rel="noopener noreferrer">${svg('external')}Abrir ${esc(x.nome)} em nova aba</a>` : ''}`);
    menu?.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-pj-m]'); if (!b) return;
      if (b.dataset.pjM === 'logs') abrirLogs(x.nome); else agir(b.dataset.pjM, x.nome);
    });
  }

  function aoClicar(e) {
    const cp = e.target.closest('[data-pj-copiar]');
    if (cp) return copiar(cp.dataset.pjCopiar, cp.dataset.pjCopiar.startsWith('https://') ? 'Endereço copiado.' : 'Comando copiado.');
    const pc = e.target.closest('[data-pj-proc]'); if (pc) return menuDoProcesso(pc);
    const f = e.target.closest('.pj-logs-filtro [data-pj-filtro]');
    if (f) { estado.filtro = f.dataset.pjFiltro; estado.seguir = true; chaveLogs = ''; desenharGaveta(); lerLogs(); return; }
    const b = e.target.closest('[data-pj]'); if (!b || !raiz.contains(b)) return;
    const a = b.dataset.pj;
    if (a === 'ligar' || a === 'desligar' || a === 'reiniciar') return agir(a, b.dataset.pjProcesso || null);
    if (a === 'abrir') { if (b.classList.contains('desligado')) e.preventDefault(); return; }
    if (a === 'logs') { if (estado.logs && !b.dataset.pjFiltro && b.closest('.pj-acoes')) { estado.logs = false; desenharBarra(); desenharGaveta(); return; } return abrirLogs(b.dataset.pjFiltro); }
    if (a === 'logs-fechar') { estado.logs = false; desenharBarra(); desenharGaveta(); return; }
    if (a === 'logs-fim') { const c = $('.pj-logs-corpo'); estado.seguir = true; c.scrollTop = c.scrollHeight; b.hidden = true; return; }
    if (a === 'logs-copiar') return copiar(ultimasLinhas.map((l) => `${hora(l.t)} ${l.processo || ''} ${l.texto}`).join('\n'), 'Linhas copiadas.');
    if (a === 'internet') { estado.net = !estado.net; desenharBarra(); desenharNet(); ajustarAltura(); return; }
    if (a === 'tunel-ligar') return tunel(true);
    if (a === 'tunel-desligar') return tunel(false);
    if (a === 'conferir') {
      b.disabled = true;
      return conferirProjeto(slug).then((x) => { if (x) p = x; desenhar(); const ng = p.ngrok; if (ng && (!ng.instalado || !ng.autenticado)) app.toast(ng.instalado ? 'O ngrok ainda não está autenticado.' : 'O ngrok ainda não foi encontrado.'); },
        (err) => { b.disabled = false; app.toast(`Não deu para conferir: ${esc(err.message)}`, 5000, { erro: true }); });
    }
    if (a === 'consertar') {
      const pr = principal(p);
      return app.abrirPaleta(`Ajustar o app ${m.nome || slug}: o processo ${pr?.nome || ''} parou com erro${pr?.erro ? ` (${String(pr.erro).slice(0, 200)})` : ''}. Veja os logs e conserte.`);
    }
    if (a === 'pedir-tunel') return app.abrirPaleta(`Ajustar o app ${m.nome || slug}: pôr na internet pelo túnel o processo `);
  }
  raiz.addEventListener('click', aoClicar);
  const aoTeclar = (e) => { if (e.key === 'Escape' && estado.logs && !document.querySelector('.veu, .menu')) { estado.logs = false; desenharBarra(); desenharGaveta(); } };
  addEventListener('keydown', aoTeclar);

  desenhar();
  requestAnimationFrame(ajustarAltura);

  return {
    atualizar(novo) { if (novo && typeof novo === 'object') { p = novo; desenhar(); } },
    trocarManifesto(novo) { if (novo) m = novo; },
    ajustarAltura,
    parar() { pararLogs(); mo.disconnect(); removeEventListener('resize', ajustarAltura); removeEventListener('keydown', aoTeclar); raiz.removeEventListener('click', aoClicar); },
  };
}

// ------------------------------------------------------------------ o widget do Início
/**
 * O widget de um app de projeto: com `widget_url` e o app no ar, um iframe da rota do app; senão, um cartão com o
 * estado, os processos e os botões de abrir (e de ligar, se está desligado).
 */
export function widgetDeProjeto(a) {
  // o catálogo do Início é refeito a cada consulta: a chave do último desenho fica no próprio elemento
  const atual = () => projetoDe(a.id) || a.projeto || {};
  function desenhar(el, ctx, forcar = false) {
    const { app } = ctx, { svg, esc } = app, p = atual(), pr = principal(p), e = estadoDe(pr), g = estadoGeral(p);
    const wurl = urlLocal(p.widget_url), noAr = e === 'ligado';
    if (wurl && noAr) {
      const k = `f|${wurl}|${pr?.desde || ''}|${tema()}`;
      if (!forcar && k === el.dataset.chave) return;
      el.dataset.chave = k;
      el.innerHTML = `<iframe class="wd-pj-frame" sandbox="${SANDBOX}" referrerpolicy="no-referrer" title="${atr(`O widget do app ${a.nome}`)}"></iframe>`;
      el.querySelector('iframe').src = comTema(wurl);
      return;
    }
    const ps = processos(p), url = urlLocal(p.url);
    const k = `c|${g}|${ctx.t}|${ctx.h}|${ps.map((x) => `${x.nome}:${estadoDe(x)}:${x.porta}`).join(',')}|${p.tunel?.estado || ''}`;
    if (!forcar && k === el.dataset.chave) return;
    el.dataset.chave = k;
    const E = ESTADOS[g], tun = p.tunel?.estado === 'ligado' && urlPublica(p.tunel.url);
    el.innerHTML = `<div class="wd-pj" data-pj-widget="${g}">
      <div class="wd-pj-estado e-${g}">${ponto(g)}<b>${E.nome}</b>${tun ? `<span class="wd-pj-net" title="Na internet: ${atr(tun)}">${svg('globe')}na internet</span>` : ''}</div>
      ${ctx.t === 'p' ? '' : `<p class="p suave wd-pj-desc">${esc(a.desc || '')}</p>`}
      ${ctx.h >= 3 && ps.length ? `<ul class="wd-pj-procs">${ps.slice(0, ctx.h >= 4 ? 6 : 3).map((x) => `<li title="${atr(tituloDoProcesso(x))}">${ponto(estadoDe(x))}<span>${esc(x.nome)}</span></li>`).join('')}</ul>` : ''}
      <div class="wd-pj-acoes">
        <a class="btn p pri" href="#/apps/${atr(a.id)}">${svg('apps')}Abrir</a>
        ${g === 'desligado' || (g === 'erro' && !ps.some((x) => ['ligado', 'ligando'].includes(estadoDe(x)))) ? `<button type="button" class="btn p" data-pj-w="ligar">${svg('play')}Ligar</button>`
          : url && noAr ? `<a class="btn p" href="${atr(url)}" target="_blank" rel="noopener noreferrer" title="Abrir em nova aba">${svg('external')}<span class="some-p">Nova aba</span></a>` : ''}
      </div></div>`;
  }
  return {
    id: 'app:' + a.id, nome: a.nome, ic: a.ic, de: 'app', rota: 'apps/' + a.id, tam: [3, 3], min: [3, 2], tour: 'inicio.app',
    html: () => '<div class="wd-pj-caixa"></div>',
    atualizar(el, ctx) { const c = el.querySelector('.wd-pj-caixa'); if (c) desenhar(c, ctx); },
    ligar(el, ctx) {
      const c = el.querySelector('.wd-pj-caixa');
      const aoClicar = async (e) => {
        const b = e.target.closest('[data-pj-w="ligar"]'); if (!b) return;
        b.disabled = true;
        try { await acaoNoProjeto(a.id, 'ligar'); ctx.app.toast(`Ligando o <b>${ctx.app.esc(a.nome)}</b>.`); } catch (err) { b.disabled = false; ctx.app.toast(`Não deu para ligar: ${ctx.app.esc(err.message)}`, 6000, { erro: true }); }
      };
      c?.addEventListener('click', aoClicar);
      // o tema mudou: o widget do app abre de novo com o tema novo (`?tema=`), e recebe `{ tema }` antes
      const mo = new MutationObserver(() => {
        const f = c?.querySelector('iframe.wd-pj-frame'), o = origemDe(f?.src);
        try { if (f?.contentWindow && o) f.contentWindow.postMessage({ tema: tema() }, o); } catch { /* ok */ }
        if (f && c) desenhar(c, ctx);
      });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
      return () => { c?.removeEventListener('click', aoClicar); mo.disconnect(); };
    },
  };
}
