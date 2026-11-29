// E-mail (aba nativa do LifeOS), no molde do Gmail e em tela cheia: à esquerda o Escrever, as pastas e os marcadores
// (os domínios); no meio a lista com as abas da triagem do Claude; abrir um e-mail troca a lista pela leitura, com o resumo
// do Claude no topo e a resposta sugerida embaixo. Quando é você quem clica em Enviar, o e-mail sai na hora (o clique é o ok); só o envio preparado por uma rotina espera em Aprovações.
//
// Com a ponte, a caixa vem de `clientes/email.js` (o espelho do Gmail, que o Claude grava pelo conector, ou a caixa de
// demonstração do cofre). O conteúdo de um e-mail é de terceiros: todo texto entra escapado, e o HTML de um e-mail
// nunca é desenhado: vira texto (as imagens de fora ficam bloqueadas) e nada dele vai num pedido ao Claude.
import { GRUPOS, emails, naCaixa, grupoDe } from '../dados/email.js';
import { DOMINIOS, dominio, corDe } from '../dados/dominios.js';
import { caixa, LIGADA, FILTRO, amanhaAs8, UM_ANO } from '../clientes/email.js';

const feitoPasso = (k) => document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: k }));
const iniciais = (nome) => String(nome || '?').replace(/[()]/g, '').split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]/.test(p)).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || String(nome || '?')[0].toUpperCase();
const COR_AVATAR = ['#1a73e8', '#d93025', '#188038', '#e37400', '#9334e6', '#c5221f', '#129eaf', '#b06000'];
const corAvatar = (s) => COR_AVATAR[[...String(s || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % COR_AVATAR.length];
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rotaDe = (id) => atr(encodeURIComponent(id));
const POR_PAGINA = 50;

// ------------------------------------------------------------------ o corpo de um e-mail: só texto, nunca HTML cru
// Um trecho com cara de HTML é lido por um DOMParser (documento inerte: não roda script, não busca imagem) e vira texto.
// As imagens (de fora ou não) não aparecem: a tela diz quantas foram bloqueadas.
const TEM_HTML = /<\s*(?:[a-z][a-z0-9-]*|!--)[\s/>]/i;
function paraTexto(html) {
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  const imagens = doc.querySelectorAll('img, picture, svg image, [background]').length;
  doc.querySelectorAll('script, style, noscript, template, iframe, object, embed, head, svg, math').forEach((e) => e.remove());
  doc.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  doc.querySelectorAll('p, div, li, tr, h1, h2, h3, h4, h5, h6, blockquote, section, article, table').forEach((b) => b.append('\n\n'));
  return { texto: (doc.body?.textContent || '').replace(/[ \t ]+/g, ' ').replace(/\n[ \t]+/g, '\n'), imagens };
}
function corpoSeguro(partes) {
  let imagens = 0;
  const saida = [];
  for (const p of partes) {
    const s = String(p ?? '');
    if (TEM_HTML.test(s)) { const r = paraTexto(s); imagens += r.imagens; saida.push(...r.texto.split(/\n{2,}/)); } else saida.push(s);
  }
  return { paragrafos: saida.map((x) => x.replace(/^\n+|\s+$/g, '')).filter((x) => x.trim()), imagens };
}

// ------------------------------------------------------------------ sem a ponte: o protótipo (execuções e textos de exemplo)
// Leva uma execução recém-criada direto para a etapa de aprovação (o trabalho anterior já estava feito na página).
function pararNaAprovacao(loja, r, texto, rascunho) {
  const k = r.etapas.findIndex((x) => x.aprova);
  if (k < 0) return r;
  r.etapas.slice(0, k).forEach((x) => { x.estado = 'feito'; x.t = x.dur; x.linhas = [...x.log]; });
  Object.assign(r.etapas[k], { aprova: texto, estado: 'aguardando', linhas: [...r.etapas[k].log] });
  r.estado = 'aguardando'; r.inicio = Date.now(); r.custo = 0.004; r.tokens = 2400;
  if (rascunho) r.rascunho = rascunho;
  loja.avisar();
  return r;
}
const corpoPadrao = (m) => (LIGADA ? [m.trecho] : [`Olá!`, m.trecho, `Um abraço,\n${m.de}`]);
const rascunhoPadrao = (m) => `Olá!\n\nRecebi a sua mensagem sobre “${m.assunto}”. Obrigado pelo aviso — vi os detalhes e volto a falar com você até amanhã.\n\nUm abraço!`;
const encurtar = (t) => { const f = String(t).replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean); return f.slice(0, 2).join(' ') + '\n\nAbraço!'; };
const formalizar = (t) => String(t).replace(/^(Olá|Oi+)[^\n]*\n/, 'Prezados,\n').replace(/\n(Um abraço|Abraço|Beijo)!?\s*$/, '\nAtenciosamente,').replace(/ — /g, '. ').replace(/:\)/g, '');
for (const [id, k, v] of [['marina-proposta', 'estrela', true], ['imobiliaria-lar', 'estrela', true], ['luisa-lisboa', 'estrela', true], ['carla-orcamento', 'adiado', 'amanhã, 08:00'], ['ti-senha', 'adiado', 'seg, 08:00']])
  if (!LIGADA) { const m = emails.find((x) => x.id === id); if (m && m[k] === undefined) m[k] = v; }
const ENVIADOS = LIGADA ? [] : [
  { para: 'Escola Aurora', assunto: 'Re: Reunião de pais: pauta', trecho: 'Olá! Sugiro incluir na pauta o passeio de dezembro…', hora: 'qua 09:12', id: 'escola-reuniao-ontem' },
  { para: 'Pedro Almeida', assunto: 'Re: churrasqueira emprestada', trecho: 'Pode ficar até domingo, sem pressa!', hora: 'seg 19:40', id: 'pedro-obrigado' },
];

// como está o envio que uma execução segura: null | 'andando' | 'aguardando' | 'feito' | 'recusado'
function estadoExec(loja, id) {
  const r = id && loja.exec(id);
  if (!r) return null;
  if (r.estado === 'aguardando') return 'aguardando';
  if (r.estado === 'feito') return 'feito';
  if (r.estado === 'cancelado' || r.estado === 'erro') return 'recusado';
  return 'andando';
}

// ------------------------------------------------------------------ o estado da caixa (fica entre visitas)
const S = { pasta: 'entrada', aba: 'precisa', q: '', sel: new Set(), lado: true, pagina: 1, foco: -1 };
const PASTAS = [
  ['entrada', 'Caixa de entrada', 'inbox'], ['estrela', 'Com estrela', 'sparkle'], ['adiados', 'Adiados', 'clock'],
  ['rascunhos', 'Rascunhos do Claude', 'pencil'], ['enviados', 'Enviados', 'send'], ['todos', 'Todos os e-mails', 'mail'],
];
const pastaDe = (id) => PASTAS.find((p) => p[0] === id) || PASTAS[0];
const noDominio = (loja, m) => !loja.lente || m.dominio === loja.lente;
const porQuando = (a, b) => (b.quando ?? 0) - (a.quando ?? 0);
const VARIANTES = new Map(); // id do e-mail → { curto, formal } que o Claude reescreveu nesta visita

// as etiquetas de uma linha: o estado do envio, o rascunho, o "pendente" (a fila ainda não confirmou) e o domínio
function etiquetas(loja, m, { dom = true } = {}) {
  const ex = estadoExec(loja, m.exec), env = caixa.envio(m.id), d = dominio(m.dominio);
  const estado = ex === 'aguardando' ? '<span class="gm-et feito">envio espera o seu ok</span>'
    : env?.estado === 'enviando' || ex === 'andando' ? '<span class="gm-et">enviando</span>'
      : env?.estado === 'falhou' ? '<span class="gm-et perigo">o envio falhou</span>'
        : ex === 'feito' || m.respondido || env?.estado === 'enviado' ? '<span class="gm-et ok">respondido</span>'
          : m.rascunho && !m.feito ? '<span class="gm-et marca">rascunho pronto</span>' : '';
  const pend = caixa.pendente(m.id) ? '<span class="gm-et pend" title="A mudança já vale aqui; falta o Gmail confirmar">pendente</span>' : '';
  return `${pend}${estado}${dom && d ? `<span class="gm-et dom" style="--dc:${corDe(d.id)}" data-lente="${atr(d.id)}" title="Ver só os e-mails de ${atr(d.nome)}">${atr(d.nome)}</span>` : ''}`;
}

// as opções do adiar (a ponte aceita até um ano à frente)
function opcoesDoAdiar() {
  const agora = new Date(), em = (dias, h) => { const d = new Date(agora); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); return d.getTime(); };
  const op = [];
  if (agora.getHours() < 17) op.push(['Mais tarde hoje', '18:00', em(0, 18)]);
  op.push(['Amanhã', '08:00', amanhaAs8()]);
  const w = agora.getDay();
  if (w >= 1 && w <= 4) op.push(['Sábado', '08:00', em(6 - w, 8)]);
  op.push(['Próxima semana', 'seg, 08:00', em(((8 - w) % 7) || 7, 8)]);
  return op;
}
const localISO = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16); };

// ====================================================================================================== a página
function render(el, app) {
  const { loja, svg, esc, ha, params } = app;
  let aberto = null;
  const achar = () => (params.id ? (LIGADA ? caixa.abrir(params.id) : emails.find((x) => x.id === params.id)) || null : null);
  aberto = achar();
  if (params.id && !aberto && (!LIGADA || caixa.ausente(params.id))) { el.innerHTML = `<div class="gm-app"><main class="gm-centro"><div class="vazio" data-tour="email.vazio">${svg('search')}<h3>Este e-mail não existe</h3><a class="btn" href="#/email">Voltar para a caixa</a></div></main></div>`; return null; }
  el.innerHTML = `<div class="gm-app ${S.lado ? '' : 'sem-lado'}" id="gm-app">
    <aside class="gm-lado" id="gm-lado" data-tour="email.pastas"></aside>
    <main class="gm-centro">
      <div class="gm-busca" data-tour="email.filtros"><button class="btn-ic nu" id="gm-menu" data-tour="email.menu" title="Mostrar ou esconder as pastas">${svg('menu')}</button>
        <label class="gm-busca-campo" data-tour="email.busca">${svg('search')}<input id="gm-q" placeholder="Pesquisar e-mail" autocomplete="off" value="${atr(S.q)}"></label>
        <button class="btn-ic nu some-m" id="gm-atalhos" data-tour="email.atalhos" title="Atalhos do teclado">${svg('zap')}</button>
        <button class="btn p" id="gm-triar" data-tour="email.rodar" title="Rodar a triagem agora, fora do horário da rotina">${svg('sparkle')}<span class="some-m">Triar agora</span></button></div>
      <div id="gm-faixa"></div>
      <div class="gm-folha" id="gm-folha"></div>
    </main>
    <div class="gm-veu" id="gm-veu"></div>
  </div>`;
  const raiz = el.querySelector('#gm-app'), topo = document.getElementById('topo'), $ = (s) => el.querySelector(s);
  const medir = () => raiz.style.setProperty('--gm-topo', (topo?.offsetHeight || 98) + 'px');
  medir(); const ro = new ResizeObserver(medir); if (topo) ro.observe(topo);
  const estreito = () => matchMedia('(max-width: 760px)').matches;

  // ---------------------------------------------------------------- a faixa do conector (sem o Gmail: a caixa de demonstração)
  function faixa() {
    const f = $('#gm-faixa'); if (!f) return;
    f.innerHTML = caixa.modo === 'demonstracao' ? `<div class="gm-faixa" data-tour="email.conector" role="status">${svg('link')}<span><b>Conecte o Gmail no Claude: claude.ai → Configurações → Conectores.</b>
      Até lá, esta é uma caixa de demonstração: o que você faz aqui vale só nela, e nada sai de verdade.</span><a href="#/config/conectores">Ver os conectores</a></div>` : '';
  }

  // ---------------------------------------------------------------- a coluna da esquerda
  function lado() {
    const n = (f) => emails.filter((m) => f(m) && noDominio(loja, m)).length;
    const naoLidos = emails.filter((m) => FILTRO.entrada(m) && !m.lido && noDominio(loja, m)).length;
    const estrelas = LIGADA && !loja.lente ? Math.max(caixa.totalDaPasta('estrela') ?? 0, n(FILTRO.estrela)) : n(FILTRO.estrela);
    $('#gm-lado').innerHTML = `<button class="gm-escrever" id="gm-escrever" data-tour="email.escrever">${svg('pencil')}Escrever</button>
      <nav class="gm-pastas" data-tour="email.caixas">${PASTAS.map(([id, nome, ic]) => { const k = id === 'entrada' ? naoLidos : id === 'estrela' ? estrelas : id === 'enviados' || id === 'todos' ? 0 : n(FILTRO[id]);
        return `<a class="gm-pasta ${!params.id && S.pasta === id ? 'on' : ''}" href="#/email" data-pasta="${id}">${svg(ic)}<span>${nome}</span>${k ? `<b>${k}</b>` : ''}</a>`; }).join('')}</nav>
      <div class="gm-sec">Marcadores<small title="Os marcadores são os domínios da sua vida: os mesmos da lente do LifeOS">domínios</small></div>
      <nav class="gm-pastas" data-tour="email.marcadores">${DOMINIOS.map((d) => { const k = emails.filter((m) => naCaixa(m) && m.dominio === d.id).length;
        return `<button class="gm-pasta gm-marcador ${loja.lente === d.id ? 'on' : ''}" data-lente="${atr(d.id)}" title="Ver só os e-mails de ${atr(d.nome)}"><i style="--dc:${corDe(d.id)}"></i><span>${esc(d.nome)}</span>${k ? `<small>${k}</small>` : ''}</button>`; }).join('')}</nav>`;
  }

  // ---------------------------------------------------------------- a lista (com as abas da triagem na caixa de entrada)
  let vis = [];
  function avisoDaTriagem(base) {
    const espera = emails.some((m) => naCaixa(m) && estadoExec(loja, m.exec) === 'aguardando') ? ' Um envio espera o seu ok.' : '';
    if (!LIGADA) { const r1041 = loja.exec('1041');
      return `<span>O Claude triou a caixa às 08:30: leu 23 e-mails, escreveu 2 rascunhos e deixou 3 aqui.${r1041?.estado === 'aguardando' ? ' Um envio espera o seu ok.' : ''}</span><a href="#/entregas/1041">Ler a entrega</a>`; }
    const t = loja.entregas().find((r) => r.fluxo === '/triagem-email');
    const aqui = base.filter((m) => m.grupo === 'precisa').length, sem = emails.filter((m) => naCaixa(m) && m.triado === false).length;
    const quando = t ? `A última triagem, ${ha(t.entrega.quando)}: ${esc(t.entrega.titulo)}.` : 'A triagem roda às 08:30 nos dias úteis (a rotina /triagem-email), ou quando você clica em Triar agora.';
    return `<span>${quando} ${aqui === 1 ? '1 e-mail precisa' : `${aqui} e-mails precisam`} de você.${sem ? ` ${sem} ainda sem triagem.` : ''}${espera}</span>${t ? `<a href="#/entregas/${rotaDe(t.id)}">Ler a entrega</a>` : ''}`;
  }
  function lista() {
    const [pid, pnome] = pastaDe(S.pasta), q = S.q;
    const comAbas = pid === 'entrada' && !q;
    // as abas contam pelo cache: a caixa de entrada vem inteira da ponte
    const base = emails.filter((m) => FILTRO.entrada(m) && noDominio(loja, m));
    if (comAbas && !base.some((m) => m.grupo === S.aba) && base.length) { S.aba = GRUPOS.find((g) => base.some((m) => m.grupo === g.id))?.id || 'precisa'; S.pagina = 1; }
    const r = pid === 'enviados' && !LIGADA ? { itens: ENVIADOS, total: ENVIADOS.length, paginas: 1 }
      : caixa.listar({ pasta: pid, grupo: comAbas ? S.aba : null, q, dominio: loja.lente, pagina: S.pagina });
    vis = pid === 'enviados' ? [] : (LIGADA ? r.itens : [...r.itens].sort((a, b) => (a.quando && b.quando ? porQuando(a, b) : 0)));
    if (!LIGADA && pid === 'entrada' && comAbas) vis = vis.filter((m) => m.grupo === S.aba);
    const enviados = pid === 'enviados' ? r.itens : [];
    if (S.foco >= vis.length) S.foco = vis.length - 1;
    const todosSel = vis.length && vis.every((m) => S.sel.has(m.id));
    const ini = r.total ? (S.pagina - 1) * POR_PAGINA + 1 : 0, fim = Math.min(r.total, ini + Math.max(vis.length, enviados.length) - 1);
    const np = caixa.nPendentes, rolou = $('.gm-lista')?.scrollTop || 0;
    $('#gm-folha').innerHTML = `
      <div class="gm-barra" data-tour="email.lista-barra">
        <label class="gm-chk" title="Selecionar"><input type="checkbox" id="gm-todos" ${todosSel ? 'checked' : ''}></label>
        ${S.sel.size ? `<button class="btn-ic nu" data-lote="arquivar" title="Arquivar">${svg('box')}</button><button class="btn-ic nu" data-lote="lido" title="Marcar como lido">${svg('okc')}</button>
          <button class="btn-ic nu" data-lote="feito" title="Feito: sai da caixa">${svg('check')}</button><button class="btn-ic nu" id="gm-lote-adiar" data-lote="adiar" title="Adiar">${svg('clock')}</button><span class="gm-n">${S.sel.size} selecionado${S.sel.size === 1 ? '' : 's'}</span>`
          : `<button class="btn-ic nu" id="gm-atualizar" data-tour="email.atualizar" title="Atualizar">${svg(caixa.atualizando ? 'giro' : 'refresh', caixa.atualizando ? 'gira' : '')}</button>`}
        ${caixa.atualizando ? '<span class="gm-n">O Claude está lendo a caixa pelo Gmail…</span>' : np ? `<span class="gm-n gm-sinc" title="As mudanças já valem aqui; o Claude aplica no Gmail em instantes">${svg('giro', 'gira')}${np} ${np === 1 ? 'mudança esperando' : 'mudanças esperando'} o Gmail</span>` : ''}
        <span class="gm-pag" data-tour="email.pag">${r.total ? `${ini}–${fim} de ${r.total}` : ''}<button class="btn-ic nu" data-pag="-1" ${S.pagina > 1 ? '' : 'disabled'} title="Mais novos">${svg('arrowleft')}</button><button class="btn-ic nu" data-pag="1" ${S.pagina < (r.paginas || 1) ? '' : 'disabled'} title="Mais antigos">${svg('chevright')}</button></span></div>
      ${comAbas ? `<nav class="gm-abas" data-tour="email.grupos">${GRUPOS.map((g) => { const es = base.filter((m) => m.grupo === g.id), nn = es.filter((m) => !m.lido).length;
        return `<button class="gm-aba ${S.aba === g.id ? 'on' : ''} ${g.cls}" data-aba="${g.id}">${svg(g.ic)}<span>${g.nome}</span>${nn ? `<b class="gm-novos">${nn} ${nn === 1 ? 'novo' : 'novos'}</b>` : `<small>${es.length || ''}</small>`}</button>`; }).join('')}</nav>` : `<div class="gm-tit-pasta" data-tour="email.titulo-pasta">${q ? `Resultados para “${esc(S.q)}”` : pnome}</div>`}
      ${comAbas && S.aba === 'precisa' ? `<div class="gm-aviso" data-tour="email.aviso">${svg('sparkle')}${avisoDaTriagem(base)}</div>` : ''}
      <div class="gm-lista" data-tour="email.lista">${pid === 'enviados' ? enviados.map((x) => { const abre = !LIGADA && x.id;
          return `<${abre ? `a href="#/email/${rotaDe(x.id)}"` : 'div'} class="gm-linha lido"><span class="gm-chk"></span><span class="gm-est"></span><span class="gm-de">Para: ${esc(x.para)}</span>
          <span class="gm-txt"><b>${esc(x.assunto || '(sem assunto)')}</b><span> — ${esc(x.trecho)}</span></span><span class="gm-ets">${x.estado === 'enviando' ? '<span class="gm-et">enviando</span>' : x.estado === 'falhou' ? '<span class="gm-et perigo">não saiu</span>' : ''}</span><span class="gm-hora">${esc(x.hora)}</span></${abre ? 'a' : 'div'}>`; }).join('')
        : vis.map((m, k) => `<a class="gm-linha ${m.lido ? 'lido' : ''} ${S.sel.has(m.id) ? 'sel' : ''} ${S.foco === k ? 'foco' : ''}" href="#/email/${rotaDe(m.id)}" data-m="${atr(m.id)}">
          <label class="gm-chk" title="Selecionar"><input type="checkbox" data-sel="${atr(m.id)}" ${S.sel.has(m.id) ? 'checked' : ''}></label>
          <button class="gm-est ${m.estrela ? 'on' : ''}" data-estrela="${atr(m.id)}" title="${m.estrela ? 'Tirar a estrela' : 'Marcar com estrela'}">${m.estrela ? '★' : '☆'}</button>
          <span class="gm-de">${esc(m.de)}</span>
          <span class="gm-txt"><b>${esc(m.assunto)}</b><span> — ${esc(m.trecho)}</span></span>
          <span class="gm-ets">${etiquetas(loja, m)}${m.anexos?.length ? `<span class="gm-clip" title="${m.anexos.length} anexo${m.anexos.length > 1 ? 's' : ''}">${svg('file')}</span>` : ''}</span>
          <span class="gm-hora">${m.adiado ? `<span class="gm-adiado">${svg('clock')}${esc(m.adiado)}</span>` : esc(m.hora)}</span>
          <span class="gm-rap"><button class="btn-ic nu" data-um="arquivar" data-id="${atr(m.id)}" title="Arquivar">${svg('box')}</button><button class="btn-ic nu" data-um="lido" data-id="${atr(m.id)}" title="${m.lido ? 'Marcar como não lido' : 'Marcar como lido'}">${svg(m.lido ? 'mail' : 'okc')}</button>
            <button class="btn-ic nu" id="gm-adiar-${k}" data-um="adiar" data-id="${atr(m.id)}" title="Adiar">${svg('clock')}</button><button class="btn-ic nu" data-um="tarefa" data-id="${atr(m.id)}" title="Virar tarefa na Agenda">${svg('calcheck')}</button></span></a>`).join('')}
        ${(pid === 'enviados' ? enviados.length : vis.length) ? '' : r.carregando ? `<div class="gm-vazio">${svg('giro', 'gira')}<p>Lendo a caixa…</p></div>`
          : r.erro ? `<div class="gm-vazio">${svg('info')}<p>Não deu para ler esta pasta: ${esc(r.erro)}</p><button class="btn" id="gm-de-novo">Tentar de novo</button></div>`
            : `<div class="gm-vazio">${svg(q ? 'search' : 'okc')}<p>${q ? 'Nenhum e-mail com isso.' : pid === 'entrada' ? 'Nada aqui. Bom trabalho!' : 'Nada nesta pasta.'}</p></div>`}</div>`;
    if (rolou) $('.gm-lista').scrollTop = rolou; // redesenhar (o SSE, uma ação) não tira você do lugar
  }

  // ---------------------------------------------------------------- a leitura de um e-mail
  let variante = 'original', respondendo = false, girando = null, marcouLido = false;
  function leitura() {
    const m = aberto;
    if (!m) { // com a ponte, o e-mail ainda está chegando (ou não existe mais)
      $('#gm-folha').innerHTML = caixa.ausente(params.id) ? `<div class="vazio" data-tour="email.vazio">${svg('search')}<h3>Este e-mail não está mais na caixa</h3><a class="btn" href="#/email">Voltar para a caixa</a></div>`
        : `<div class="gm-barra"><a class="btn-ic nu" href="#/email" data-tour="email.voltar" title="Voltar para a caixa">${svg('arrowleft')}</a></div><div class="gm-vazio">${svg('giro', 'gira')}<p>Abrindo o e-mail…</p></div>`;
      return;
    }
    if (!m.lido && !marcouLido) { marcouLido = true; caixa.agir('lido', [m.id], { valor: true }); } // abrir já marca como lido
    const g = grupoDe(m.grupo), lst = emails.filter((x) => FILTRO.entrada(x)).sort((a, b) => (a.quando && b.quando ? porQuando(a, b) : 0)), k = lst.indexOf(m);
    const { paragrafos, imagens } = corpoSeguro(m.corpo || corpoPadrao(m));
    // redesenhar (o corpo chegou, o SSE) mantém a rolagem e o que você já mudou no texto da resposta
    const rolou = $('.gm-ler')?.scrollTop || 0, ed = $('#cv-rasc'), manter = ed && ed.dataset.de === m.id + variante ? ed.innerText : null;
    $('#gm-folha').innerHTML = `
      <div class="gm-barra"><a class="btn-ic nu" href="#/email" data-tour="email.voltar" title="Voltar para a caixa">${svg('arrowleft')}</a>
        <button class="btn-ic nu" data-a="arquivar" data-tour="email.arquivar" title="Arquivar">${svg('box')}</button><button class="btn-ic nu" data-a="feito" data-tour="email.feito" title="${m.feito ? 'Voltar para a caixa' : 'Feito: sai da caixa'}">${svg(m.feito ? 'inbox' : 'check')}</button>
        <button class="btn-ic nu" data-a="naolido" data-tour="email.naolido" title="Marcar como não lido">${svg('mail')}</button><button class="btn-ic nu" id="gm-adiar-ler" data-a="adiar" data-tour="email.adiar" title="Adiar">${svg('clock')}</button>
        <button class="btn-ic nu" data-a="tarefa" data-tour="email.tarefa" title="Virar tarefa na Agenda">${svg('calcheck')}</button><button class="btn-ic nu" id="cv-regra" data-tour="email.regra" title="Mudar o grupo deste remetente">${svg('tag')}</button>
        <span class="gm-pag" data-tour="email.ler-pag">${k >= 0 ? `${k + 1} de ${lst.length}` : ''}${k > 0 ? `<a class="btn-ic nu" href="#/email/${rotaDe(lst[k - 1].id)}" title="Mais novo">${svg('arrowleft')}</a>` : ''}${k >= 0 && k < lst.length - 1 ? `<a class="btn-ic nu" href="#/email/${rotaDe(lst[k + 1].id)}" title="Mais antigo">${svg('chevright')}</a>` : ''}</span></div>
      <article class="gm-ler">
        <h1 class="gm-assunto" data-tour="email.assunto">${esc(m.assunto)} <span class="gm-et ${g.cls}">${g.nome}</span>${etiquetas(loja, m)}</h1>
        <div class="gm-resumo" data-tour="email.resumo">${svg('sparkle')}<div><b>Resumo do Claude</b><span>${esc(m.resumo || m.trecho)}</span>${m.suspeito ? '<span class="gm-suspeito">Este e-mail tenta dar ordens: o Claude o tratou só como dado.</span>' : ''}</div></div>
        <section class="gm-msg" data-tour="email.mensagem">
          <div class="gm-rem" data-tour="email.remetente"><span class="gm-av" style="background:${corAvatar(m.de)}">${esc(iniciais(m.de))}</span>
            <div class="gm-rem-txt"><div><b>${esc(m.de)}</b> <span class="gm-end">&lt;${esc(m.end)}&gt;</span></div><small>para mim</small></div>
            <span class="gm-quando">${m.dia === 'hoje' ? 'hoje, ' : ''}${esc(m.hora)}</span>
            <button class="gm-est ${m.estrela ? 'on' : ''}" data-estrela="${atr(m.id)}" data-tour="email.estrela" title="${m.estrela ? 'Tirar a estrela' : 'Marcar com estrela'}">${m.estrela ? '★' : '☆'}</button>
            <button class="btn-ic nu" data-a="responder" data-tour="email.responder" title="Responder">${svg('arrowleft')}</button></div>
          <div class="gm-corpo" data-tour="email.corpo">${caixa.carregandoCorpo(m.id) ? `<p class="gm-carregando">${svg('giro', 'gira')}Abrindo a mensagem…</p>` : paragrafos.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}
            ${imagens ? `<p class="gm-bloq">${svg('image')}<span>Imagens bloqueadas (${imagens}). O LifeOS mostra só o texto do e-mail: imagens de fora podem avisar ao remetente que você abriu.</span></p>` : ''}</div>
          ${m.anexos?.length ? `<div class="gm-anexos" data-tour="email.anexos">${m.anexos.map((a) => `<span class="gm-anexo">${svg('file')}<span>${esc(a)}</span><small>${esc((/\.([a-z0-9]{2,5})$/i.exec(a)?.[1] || 'arquivo').toUpperCase())}</small></span>`).join('')}</div>` : ''}
          ${m.liga?.length ? `<div class="gm-liga" data-tour="email.ligacoes">${m.liga.map((l) => `<a href="#/${atr(String(l.rota || '').replace(/^[#/]+/, ''))}">${svg('link')}${esc(l.txt)}</a>`).join('')}</div>` : ''}
        </section>
        <section class="gm-resp" id="cv-resp" data-tour="email.resposta"></section>
      </article>`;
    resposta();
    const novo = $('#cv-rasc'); if (manter !== null && novo && novo.dataset.de === m.id + variante) novo.innerText = manter;
    if (rolou) $('.gm-ler').scrollTop = rolou;
  }
  const variantePronta = (m, v) => (v === 'curto' ? m.curto || VARIANTES.get(m.id)?.curto : m.formal || VARIANTES.get(m.id)?.formal);
  function resposta() {
    const m = aberto, c = $('#cv-resp'); if (!m || !c) return;
    const ex = estadoExec(loja, m.exec), r = m.exec && loja.exec(m.exec), env = caixa.envio(m.id);
    const textoDe = (v) => (v === 'original' ? m.rascunho : variantePronta(m, v) || (LIGADA ? m.rascunho : v === 'curto' ? encurtar(m.rascunho) : formalizar(m.rascunho)));
    const cab = (ic, t, extra = '') => `<div class="gm-resp-cab">${ic}<span>${t}</span>${extra}</div>`;
    if (m.grupo === 'news') c.innerHTML = `<div class="gm-caixa">${cab(svg('file'), 'Newsletter')}<p class="suave">O Claude não responde newsletters: só resume em uma linha e guarda o que for útil.</p>
      <div class="gm-botoes"><button class="btn" data-a="guardar" data-tour="email.guardar">${svg('book')}Guardar o resumo na memória</button><button class="btn perigo" data-a="descadastrar" data-tour="email.descadastrar">Cancelar a inscrição</button></div></div>`;
    else if (ex === 'aguardando') c.innerHTML = `<div class="gm-caixa espera">${cab(svg('relc', 'st feito'), 'Resposta pronta, esperando o seu ok')}<pre class="gm-rasc">${esc(r.rascunho || m.rascunho)}</pre>
      <p class="p suave">Enviar é agir fora do LifeOS, então o Claude parou aqui. Nada saiu ainda.</p>
      <div class="gm-botoes"><a class="btn" href="#/aprovacoes/${rotaDe(r.id)}" data-tour="email.revisar">${svg('inbox')}Revisar em Aprovações</a><span class="direita"><button class="btn" data-a="recusar" data-tour="email.recusar">Recusar</button><button class="btn ok" data-a="aprovar" data-tour="email.aprovar">${svg('check')}Aprovar e enviar</button></span></div></div>`;
    else if (env?.estado === 'enviando' || ex === 'andando') c.innerHTML = `<div class="gm-caixa">${cab(svg('giro', 'st atencao gira'), 'Enviando…', caixa.modo === 'espelho' ? '<span class="p suave direita">o Claude manda pelo Gmail em instantes</span>' : '')}<pre class="gm-rasc">${esc(env?.texto || r?.rascunho || m.rascunho)}</pre></div>`;
    else if (env?.estado === 'enviado') c.innerHTML = `<div class="gm-caixa">${cab(svg('okc', 'st sucesso'), 'Enviado', `<span class="p suave direita">${ha(env.quando)}${caixa.modo === 'demonstracao' ? ' · na caixa de demonstração, nada sai de verdade' : ''} · <a href="#/email" data-pasta="enviados">ver em Enviados</a></span>`)}<pre class="gm-rasc">${esc(env.texto)}</pre></div>`;
    else if (ex === 'feito') c.innerHTML = `<div class="gm-caixa">${cab(svg('okc', 'st sucesso'), 'Enviado', `<span class="p suave direita">${ha(r.fim || Date.now())} · <a href="#/entregas/${rotaDe(r.id)}">ver a entrega</a></span>`)}<pre class="gm-rasc">${esc(r.rascunho || m.rascunho)}</pre></div>`;
    else if (m.rascunho || respondendo || env?.estado === 'falhou') {
      if (!m.rascunho) m.rascunho = env?.texto || '';
      const gira = girando && girando.id === m.id;
      c.innerHTML = `<div class="gm-caixa gm-compor ${gira ? 'girando' : ''}">${cab(svg('arrowleft'), `Responder para ${esc(m.de)}`, m.rascunho ? `<span class="gm-sug">${svg('sparkle')}o Claude escreveu no seu tom</span>` : '')}
        ${env?.estado === 'falhou' ? `<div class="aviso">${svg('info')}<span>O envio anterior não saiu${env.erro ? `: ${esc(env.erro)}` : ''}. O texto continua aqui.</span></div>` : ex === 'recusado' ? `<div class="aviso">${svg('info')}<span>Você recusou o envio anterior. O rascunho continua aqui.</span></div>` : ''}
        ${gira ? `<p class="gm-girando">${svg('giro', 'gira')}O Claude está ${girando.v === 'novo' ? 'escrevendo o rascunho' : `reescrevendo: ${girando.v === 'curto' ? 'mais curta' : 'mais formal'}`}…</p>` : ''}
        <div class="gm-rasc-ed" id="cv-rasc" data-de="${atr(m.id + variante)}" data-tour="email.rascunho" contenteditable="true" spellcheck="false" data-ph="Escreva a resposta, ou peça ao Claude">${esc(textoDe(variante) || '')}</div>
        <div class="gm-botoes"><button class="btn pri gm-enviar" data-a="enviar" data-tour="email.enviar">${svg('send')}Enviar</button>
          ${m.rascunho ? `<div class="seg" id="cv-var" data-tour="email.variantes"><button data-v="original" class="${variante === 'original' ? 'on' : ''}">Original</button><button data-v="curto" class="${variante === 'curto' ? 'on' : ''}">Mais curta</button><button data-v="formal" class="${variante === 'formal' ? 'on' : ''}">Mais formal</button></div>`
            : `<button class="btn" data-a="redigir" data-tour="email.pedir" ${gira ? 'disabled' : ''}>${svg('sparkle')}Pedir ao Claude</button>`}
          <span class="p suave direita gm-aviso-env">Enviar manda na hora</span></div></div>`;
    } else c.innerHTML = `<div class="gm-botoes gm-resp-vazio"><button class="btn" data-a="responder" data-tour="email.resp-responder">${svg('arrowleft')}Responder</button><button class="btn" data-a="encaminhar" data-tour="email.encaminhar">${svg('send')}Encaminhar</button>
      ${(m.decisoes || []).map((d, k) => `<button class="btn" data-dec="${k}" data-tour="email.decisao">${svg('sparkle')}${esc(d.txt)}</button>`).join('')}<span class="p suave">${esc(m.semRascunho || 'Este e-mail só informa: o Claude não escreveu resposta.')}</span></div>`;
  }

  // ---------------------------------------------------------------- pedir um texto ao Claude (rascunho, variante): uma execução curta de /rascunho
  async function pedirRascunho(m, v, pedido) {
    girando = { id: m.id, v }; resposta();
    try {
      const t = await caixa.pedirTexto(pedido, { tela: `E-mail › ${caixa.limpo(m.end)}` });
      if (!t) throw new Error('o Claude não devolveu texto.');
      if (v === 'novo') { m.rascunho = t; variante = 'original'; app.toast('Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.'); }
      else { VARIANTES.set(m.id, { ...(VARIANTES.get(m.id) || {}), [v]: t }); if (aberto === m && variante === v) app.toast(`Reescrito pelo Claude: ${v === 'curto' ? 'mais curta' : 'mais formal'}`); }
    } catch (e) {
      app.toast(`O Claude não escreveu: ${esc(e?.message || 'deu errado.')}`, 6000, { erro: true });
      if (v !== 'novo' && variante === v) variante = 'original';
    } finally { girando = null; if (aberto === m) resposta(); }
  }
  const pedidoDeVariante = (m, v, texto) => `/rascunho ${v === 'curto' ? 'mais curta' : 'mais formal'}: reescreva a minha resposta ao e-mail ${caixa.limpo(m.id)} (rota email/${caixa.limpo(m.id)}). `
    + `${v === 'curto' ? 'Só as frases essenciais, no máximo três.' : 'A mesma mensagem, com saudação e despedida formais.'} Não envie. No fim, ponha só o texto novo entre <rascunho> e </rascunho>.\n\nA resposta de agora:\n${texto}`;
  const pedidoDeResposta = (m, extra) => `/rascunho a resposta ao e-mail ${caixa.limpo(m.id)} (rota email/${caixa.limpo(m.id)}), no meu tom. ${extra} Não envie. No fim, ponha só o texto do rascunho entre <rascunho> e </rascunho>.`;

  // ---------------------------------------------------------------- escrever (a janela flutuante do canto)
  function escrever({ para = '', assunto = '', corpo = '' } = {}) {
    document.querySelector('.gm-janela')?.remove();
    const j = document.createElement('div'); j.className = 'gm-janela';
    j.innerHTML = `<div class="gm-j-cab"><span>Nova mensagem</span><button class="btn-ic nu" data-j="min" title="Minimizar">${svg('minus')}</button><button class="btn-ic nu" data-j="x" title="Fechar e descartar">${svg('x')}</button></div>
      <div class="gm-j-corpo"><label class="gm-j-campo"><span>Para</span><input id="gm-j-para" value="${atr(para)}" autocomplete="off"></label>
        <label class="gm-j-campo"><input id="gm-j-assunto" placeholder="Assunto" value="${atr(assunto)}" autocomplete="off"></label>
        <textarea id="gm-j-txt" placeholder="Escreva, ou diga ao Claude o que quer dizer e clique em Pedir ao Claude">${esc(corpo)}</textarea></div>
      <div class="gm-j-pe"><button class="btn pri gm-enviar" data-j="enviar">${svg('send')}Enviar</button><button class="btn" data-j="claude">${svg('sparkle')}Pedir ao Claude</button>
        <span class="p suave direita" id="gm-j-nota">Enviar manda na hora</span></div>`;
    document.body.append(j);
    j.querySelector(para ? '#gm-j-txt' : '#gm-j-para').focus();
    j.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-j]'); if (!b || b.disabled) return;
      if (b.dataset.j === 'x') { j.remove(); return; }
      if (b.dataset.j === 'min') { j.classList.toggle('min'); return; }
      const p = j.querySelector('#gm-j-para').value.trim(), a = j.querySelector('#gm-j-assunto').value.trim(), t = j.querySelector('#gm-j-txt');
      if (b.dataset.j === 'claude') {
        if (!t.value.trim() && !a) { t.focus(); app.toast('Diga em poucas palavras o que você quer dizer.'); return; }
        if (!LIGADA) {
          t.value = `Olá${p ? `, ${p.split(/[@\s]/)[0]}` : ''}!\n\n${t.value.trim() ? t.value.trim().replace(/^./, (c2) => c2.toUpperCase()).replace(/([^.!?])$/, '$1.') : `Escrevo sobre ${a.toLowerCase()}.`} Qualquer coisa, me avise.\n\nUm abraço!`;
          app.toast('Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.'); return;
        }
        b.disabled = true; j.querySelector('#gm-j-nota').textContent = 'O Claude está escrevendo…';
        try {
          const txt = await caixa.pedirTexto(`/rascunho um e-mail novo${p ? ` para ${caixa.limpo(p)}` : ''}, no meu tom.${a ? ` Assunto: ${a}.` : ''}${t.value.trim() ? ` O que eu quero dizer: ${t.value.trim()}` : ''} Não envie. No fim, ponha só o texto do e-mail entre <rascunho> e </rascunho>.`);
          if (j.isConnected && txt) { t.value = txt; app.toast('Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.'); }
        } catch (err) { app.toast(`O Claude não escreveu: ${esc(err?.message || 'deu errado.')}`, 6000, { erro: true }); }
        finally { b.disabled = false; const n = j.querySelector('#gm-j-nota'); if (n) n.textContent = 'Enviar manda na hora'; }
        return;
      }
      if (!p) { j.querySelector('#gm-j-para').focus(); app.toast('Para quem vai?'); return; }
      if (!LIGADA) {
        const r = pararNaAprovacao(loja, loja.criar('/triagem-email', { modelo: 'Haiku' }), `Enviar e-mail: ${a || '(sem assunto)'}`, `Para: ${p}\nAssunto: ${a || '(sem assunto)'}\n\n${t.value.trim()}`);
        r.titulo = `Enviar: ${a || p}`.slice(0, 60); loja.aprovar(r.id); feitoPasso('pedir'); loja.avisar(); j.remove(); // o seu clique em Enviar já é o ok
        app.toast('Enviando. O e-mail sai agora.'); return;
      }
      b.disabled = true;
      try {
        await caixa.enviar({ para: p, assunto: a || '(sem assunto)', corpo: t.value });
        feitoPasso('pedir'); j.remove();
        app.toast(caixa.modo === 'demonstracao' ? 'Enviado na caixa de demonstração: está em Enviados (nada sai de verdade).' : 'Enviando. O e-mail sai agora.');
      } catch (err) { app.toast(esc(err?.message || 'Não deu para enviar.'), 6000, { erro: true }); b.disabled = false; }
    });
  }

  // ---------------------------------------------------------------- adiar: o seletor de data
  function adiar(ancora, ids, depois) {
    const ops = opcoesDoAdiar(), agora = Date.now();
    const mn = app.menu(ancora, `<h4>Adiar até</h4>${ops.map(([n, h, t]) => `<button data-ate="${t}">${svg('clock')}<span>${n}</span><small class="suave">${esc(h)}</small></button>`).join('')}
      <hr><label class="gm-adiar-data"><span>Escolher a data e a hora</span><input type="datetime-local" id="gm-adiar-quando" min="${localISO(agora + 60e3)}" max="${localISO(agora + UM_ANO - 60e3)}" value="${localISO(amanhaAs8())}"></label>
      <button data-ate="escolher">${svg('calendar')}Adiar para essa data</button>`);
    mn?.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-ate]'); if (!b) return;
      let t = Number(b.dataset.ate);
      if (b.dataset.ate === 'escolher') {
        t = new Date(mn.querySelector('#gm-adiar-quando').value).getTime();
        if (!Number.isFinite(t) || t < Date.now() + 30e3) { app.toast('Escolha uma data no futuro.'); return; }
        if (t > Date.now() + UM_ANO) { app.toast('Dá para adiar por no máximo um ano.'); return; }
      }
      fazer('adiar', ids, { ate: t }).then(depois);
    });
  }

  // ---------------------------------------------------------------- desenhar e os cliques
  const tudo = () => { aberto = achar(); faixa(); lado(); if (params.id) leitura(); else lista(); };
  tudo();
  caixa.atualizar('abrir'); // a ponte limita: no máximo uma leitura a cada 15 min pela tela
  const AVISO = { arquivar: 'Arquivado. Continua em Todos os e-mails.', feito: 'Marcado como feito.', desfeito: 'De volta à caixa.' };
  /** Uma ação tipo A (otimista, pelo cliente); devolve o texto do aviso. */
  async function fazer(a, ids, opcoes = {}) {
    if (a === 'tarefa') {
      const r = await caixa.virarTarefa(ids[0]);
      if (r.ok) app.toast('Tarefa criada na <a href="#/agenda/tarefas">Agenda</a>.'); else if (r.ja) app.toast('Essa tarefa já existe na <a href="#/agenda/tarefas">Agenda</a>.');
      return r;
    }
    const m = caixa.email(ids[0]) || emails.find((x) => x.id === ids[0]);
    const eraFeito = m?.feito;
    const r = await (a === 'lido' && ids.length === 1 && opcoes.valor === undefined ? caixa.agir('lido', ids, { valor: !m.lido }) : caixa.agir(a, ids, opcoes));
    if (!r.ok || ids.length !== 1) return r;
    const n = caixa.email(ids[0]) || m;
    if (a === 'adiar') app.toast(`Adiado para ${esc(n?.adiado || 'amanhã, 08:00')}. Está em Adiados.`);
    else if (a === 'feito') app.toast(eraFeito ? AVISO.desfeito : AVISO.feito);
    else if (AVISO[a]) app.toast(AVISO[a]);
    return r;
  }
  const voltarSeSaiu = () => { if (params.id && aberto && (aberto.arquivado || aberto.feito || aberto.adiado)) app.ir('email'); };
  function lote(a) {
    const n = S.sel.size, ids = [...S.sel];
    const fim = (r) => { if (!r?.ok) return; S.sel.clear(); tudo();
      app.toast(`${n} e-mail${n === 1 ? '' : 's'}: ${{ arquivar: 'arquivados', lido: 'marcados como lidos', feito: 'marcados como feitos', adiar: 'adiados' }[a]}.`); };
    if (a === 'adiar') { adiar($('#gm-lote-adiar'), ids, fim); return; }
    caixa.agir(a, ids, a === 'lido' || a === 'feito' ? { valor: true } : {}).then(fim); // em lote, marca todos (na linha, o mesmo botão alterna)
  }
  function ensinar(m, novo) {
    if (!LIGADA) {
      loja.criar(`Aprender: e-mails de ${m.de} são “${novo.nome}”`, { modelo: 'Haiku' }); emails.filter((y) => y.end === m.end).forEach((y) => (y.grupo = novo.id));
      app.toast('O Claude vai lembrar disso na próxima triagem.'); S.aba = novo.id; app.ir('email'); return;
    }
    // o pedido leva só o endereço e o grupo: nada do conteúdo do e-mail. A regra entra por `mcp__lifeos__regra_ensinar`, depois do seu sim no chat
    const end = caixa.limpo(m.end);
    app.discutir({ pergunta: `E-mails de ${end} vão para “${novo.nome}”`,
      html: `<p>Vou pedir ao Claude para a triagem aprender: e-mails de <b>${esc(end)}</b> vão para <b>${esc(novo.nome)}</b>.</p><p>Ele escreve aqui a linha da regra e só a grava em <code>email/CLAUDE.md</code> depois do seu sim. Os e-mails desse remetente mudam de aba na próxima triagem.</p>`,
      acoes: [{ rotulo: 'Ensinar ao Claude', ic: 'sparkle', pri: true, pedir: `/triagem-email Aprender: e-mails de ${end} são “${novo.nome}”` }] });
  }
  el.addEventListener('click', (e) => {
    const alvo = (s) => e.target.closest(s);
    let x;
    if (alvo('#gm-menu')) { if (estreito()) raiz.classList.toggle('gav'); else { S.lado = !S.lado; raiz.classList.toggle('sem-lado', !S.lado); } return; }
    if (alvo('#gm-veu')) { raiz.classList.remove('gav'); return; }
    if (alvo('#gm-escrever')) { raiz.classList.remove('gav'); escrever(); return; }
    if (alvo('#gm-atalhos')) { atalhos(alvo('#gm-atalhos')); return; }
    if (alvo('#gm-triar')) { const r = loja.criar('/triagem-email', { modelo: 'Haiku', origem: 'voce', tela: 'E-mail' }); app.toast('O Claude está triando a caixa. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id); return; }
    if ((x = alvo('[data-pasta]'))) { e.preventDefault(); S.pasta = x.dataset.pasta; S.sel.clear(); S.pagina = 1; S.foco = -1; raiz.classList.remove('gav'); if (params.id) app.ir('email'); else tudo(); return; }
    if ((x = alvo('[data-aba]'))) { S.aba = x.dataset.aba; S.sel.clear(); S.pagina = 1; S.foco = -1; lista(); return; }
    if ((x = alvo('[data-pag]'))) { S.pagina = Math.max(1, S.pagina + Number(x.dataset.pag)); S.sel.clear(); S.foco = -1; lista(); $('.gm-lista')?.scrollTo(0, 0); return; }
    if ((x = alvo('[data-estrela]'))) { e.preventDefault(); e.stopPropagation(); fazer('estrela', [x.dataset.estrela]); return; }
    if ((x = alvo('.gm-linha .gm-chk'))) { e.stopPropagation(); if (e.target.tagName !== 'INPUT') e.preventDefault(); return; }
    if ((x = alvo('[data-um]'))) { e.preventDefault(); e.stopPropagation();
      if (x.dataset.um === 'adiar') adiar(x, [x.dataset.id]); else fazer(x.dataset.um, [x.dataset.id]); return; }
    if ((x = alvo('[data-lote]'))) { lote(x.dataset.lote); return; }
    if (alvo('#gm-de-novo')) { caixa.atualizar('manual').then(() => tudo()); tudo(); return; }
    if (alvo('#gm-atualizar')) {
      if (!LIGADA) { app.toast('Caixa atualizada. Nada novo desde as 08:30.'); return; }
      caixa.atualizar('manual').then((r) => {
        if (r.situacao === 'aberta') app.toast('O Claude está lendo a caixa pelo Gmail. A lista se atualiza sozinha.');
        else if (r.situacao === 'rodando') app.toast('O Claude já está lendo a caixa.');
        else if (r.situacao === 'recente') app.toast('A caixa foi lida há pouco.');
        else if (r.situacao === 'sem_conector') app.toast('Caixa de demonstração atualizada.');
      });
      return;
    }
    if (!aberto) return;
    const m = aberto;
    const v = alvo('#cv-var button'); if (v) {
      variante = v.dataset.v;
      if (variante !== 'original' && LIGADA && !variantePronta(m, variante)) { const atual = $('#cv-rasc')?.innerText.trim() || m.rascunho; resposta(); pedirRascunho(m, variante, pedidoDeVariante(m, variante, atual)); return; }
      resposta(); if (variante !== 'original') app.toast(`Reescrito pelo Claude: ${variante === 'curto' ? 'mais curta' : 'mais formal'}`); return;
    }
    const d = alvo('[data-dec]'); if (d) {
      const k = +d.dataset.dec, dec = m.decisoes?.[k];
      if (dec?.rascunho || !LIGADA) { m.rascunho = dec?.rascunho || rascunhoPadrao(m); variante = 'original'; app.toast('Rascunho escrito pelo Claude. Revise antes de enviar.'); resposta(); return; }
      respondendo = true; pedirRascunho(m, 'novo', pedidoDeResposta(m, `Siga o caminho nº ${k + 1} das decisões sugeridas na triagem deste e-mail.`)); return;
    }
    if (alvo('#cv-regra')) {
      const mn = app.menu(alvo('#cv-regra'), `<h4>E-mails de ${esc(m.de)} vão para</h4>` + GRUPOS.map((gg) => `<button data-novo="${gg.id}">${svg(gg.id === m.grupo ? 'check' : gg.ic)}${gg.nome}</button>`).join(''));
      mn?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-novo]'); if (!b || b.dataset.novo === m.grupo) return; ensinar(m, grupoDe(b.dataset.novo)); });
      return;
    }
    const a = alvo('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'enviar') {
      const texto = $('#cv-rasc').innerText.trim(); if (!texto) { $('#cv-rasc').focus(); app.toast('Escreva a resposta antes de enviar.'); return; }
      if (!LIGADA) {
        const r = pararNaAprovacao(loja, loja.criar('/triagem-email', { modelo: 'Haiku' }), `Enviar e-mail: ${m.assunto}`, texto);
        r.titulo = `Responder: ${m.assunto}`.slice(0, 60); m.exec = r.id; m.rascunho = texto; respondendo = false;
        loja.aprovar(r.id); feitoPasso('pedir'); loja.avisar(); app.toast('Enviando. O e-mail sai agora.'); resposta(); return; // o seu clique em Enviar já é o ok
      }
      const botao = alvo('[data-a="enviar"]'); botao.disabled = true;
      caixa.enviar({ para: [m.end], assunto: /^re:/i.test(m.assunto) ? m.assunto : `Re: ${m.assunto}`, corpo: texto, em_resposta_a: m.id }).then(() => {
        respondendo = false; feitoPasso('pedir');
        app.toast(caixa.modo === 'demonstracao' ? 'Enviado na caixa de demonstração (nada sai de verdade).' : 'Enviando. O e-mail sai agora.'); resposta();
      }, (err) => { botao.disabled = false; app.toast(esc(err?.message || 'Não deu para enviar.'), 6000, { erro: true }); });
    } else if (a === 'aprovar') { loja.aprovar(m.exec); feitoPasso('aprovar'); app.toast('Aprovado. O Claude está enviando.'); }
    else if (a === 'recusar') { loja.recusar(m.exec); app.toast('Recusado. Nada foi enviado.'); }
    else if (a === 'responder') { respondendo = true; resposta(); $('#cv-rasc')?.focus(); $('#cv-resp')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    else if (a === 'redigir') {
      if (!LIGADA) { m.rascunho = rascunhoPadrao(m); variante = 'original'; app.toast('Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.'); resposta(); return; }
      const ideia = $('#cv-rasc')?.innerText.trim();
      pedirRascunho(m, 'novo', pedidoDeResposta(m, ideia ? `O que eu quero dizer: ${ideia}` : ''));
    } else if (a === 'encaminhar') escrever({ assunto: `Enc: ${m.assunto}`, corpo: `\n\n---------- Mensagem encaminhada ----------\nDe: ${m.de} <${m.end}>\nAssunto: ${m.assunto}\n\n${corpoSeguro(m.corpo || corpoPadrao(m)).paragrafos.join('\n\n')}` });
    else if (a === 'naolido') { caixa.agir('lido', [m.id], { valor: false }).then((r) => { if (r.ok) app.toast('Marcado como não lido.'); }); app.ir('email'); }
    else if (a === 'guardar') { const r = loja.criar(LIGADA ? `Guardar na memória o resumo da newsletter do e-mail ${caixa.limpo(m.id)}` : `Guardar na memória o resumo de “${m.assunto}”`, { modelo: 'Haiku', origem: 'voce', tela: 'E-mail' }); app.toast(`O Claude está guardando. <a href="#/entregas/${rotaDe(r.id)}">Acompanhar</a>`); }
    else if (a === 'descadastrar') { const r = loja.criar(LIGADA ? `Cancelar a inscrição da newsletter de ${caixa.limpo(m.end)} (e-mail ${caixa.limpo(m.id)})` : `Cancelar a inscrição da newsletter ${m.de}`, { modelo: 'Haiku', origem: 'voce', tela: 'E-mail' }); app.toast('Pedido enviado. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id); }
    else if (a === 'adiar') adiar(alvo('[data-a="adiar"]'), [m.id], (r) => { if (r?.ok) voltarSeSaiu(); });
    else fazer(a, [m.id]).then((r) => { if (r?.ok && (a === 'arquivar' || a === 'feito')) voltarSeSaiu(); else if (aberto) leitura(); });
  });
  el.addEventListener('change', (e) => {
    const s = e.target.closest('[data-sel]');
    if (s) { s.checked ? S.sel.add(s.dataset.sel) : S.sel.delete(s.dataset.sel); lista(); return; }
    if (e.target.id === 'gm-todos') { if (e.target.checked) vis.forEach((m) => S.sel.add(m.id)); else S.sel.clear(); lista(); }
  });
  el.addEventListener('input', (e) => {
    if (e.target.id !== 'gm-q') return;
    S.q = e.target.value.trim(); S.pagina = 1; S.foco = -1;
    if (params.id) { if (S.q) app.ir('email'); return; }
    const pos = e.target.selectionStart; lista(); const n = $('#gm-q'); n.focus(); n.setSelectionRange(pos, pos);
  });

  // ---------------------------------------------------------------- atalhos do teclado (no molde do Gmail)
  const ATALHOS = [['j / k', 'próximo / anterior'], ['o ou Enter', 'abrir'], ['u', 'voltar para a caixa'], ['e', 'arquivar'], ['s', 'estrela'], ['x', 'selecionar'],
    ['Shift + i', 'marcar como lido'], ['Shift + u', 'marcar como não lido'], ['b', 'adiar para amanhã, 08:00'], ['t', 'virar tarefa'], ['r', 'responder']];
  function atalhos(ancora) { app.menu(ancora, `<h4>Atalhos do teclado</h4>${ATALHOS.map(([k, o]) => `<div class="gm-atalho"><kbd>${esc(k)}</kbd><span>${esc(o)}</span></div>`).join('')}`); }
  function tecla(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (e.target.matches?.('input, textarea, select, [contenteditable], [contenteditable] *') || document.querySelector('.veu, .tour, .gm-janela:not(.min)')) return;
    const k = e.key, alvoIds = () => (params.id ? (aberto ? [aberto.id] : []) : S.sel.size ? [...S.sel] : vis[S.foco] ? [vis[S.foco].id] : []);
    const lst = () => emails.filter((x) => FILTRO.entrada(x)).sort((a, b) => (a.quando && b.quando ? porQuando(a, b) : 0));
    if (k === 'j' || k === 'k') {
      e.preventDefault();
      if (params.id) { const l = lst(), i = l.indexOf(aberto), y = l[i + (k === 'j' ? 1 : -1)]; if (i >= 0 && y) app.ir('email/' + encodeURIComponent(y.id)); return; }
      S.foco = Math.max(0, Math.min(vis.length - 1, S.foco + (k === 'j' ? 1 : -1))); lista();
      $('.gm-linha.foco')?.scrollIntoView({ block: 'nearest' }); return;
    }
    if (k === 'Enter' && e.target.closest?.('a, button, label')) return;
    if ((k === 'o' || k === 'Enter') && !params.id && vis[S.foco]) { e.preventDefault(); app.ir('email/' + encodeURIComponent(vis[S.foco].id)); return; }
    if (k === 'u' && params.id) { e.preventDefault(); app.ir('email'); return; }
    if (k === 'x' && !params.id && vis[S.foco]) { e.preventDefault(); const id = vis[S.foco].id; S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); lista(); return; }
    if (k === 'r' && params.id && aberto) { e.preventDefault(); respondendo = true; resposta(); $('#cv-rasc')?.focus(); return; }
    const acao = { e: 'arquivar', s: 'estrela', b: 'adiar', t: 'tarefa', I: 'lido', U: 'naolido' }[k];
    if (!acao) return;
    const ids = alvoIds(); if (!ids.length) return;
    e.preventDefault();
    if (acao === 'tarefa') { fazer('tarefa', ids.slice(0, 1)); return; }
    if (acao === 'naolido') { caixa.agir('lido', ids, { valor: false }).then((r) => { if (r.ok) app.toast('Marcado como não lido.'); }); if (params.id) app.ir('email'); return; }
    const opc = acao === 'lido' ? { valor: true } : acao === 'adiar' ? { ate: amanhaAs8() } : {};
    (ids.length > 1 ? caixa.agir(acao, ids, opc) : fazer(acao, ids, opc)).then((r) => { if (ids.length > 1 && r?.ok) S.sel.clear(); voltarSeSaiu(); if (!params.id) lista(); });
  }
  addEventListener('keydown', tecla);

  // o que muda fora (o SSE, a resposta da ponte, outra aba): redesenha o que depende disso
  let sinal = aberto ? `${estadoExec(loja, aberto.exec)}|${caixa.envio(aberto.id)?.estado}` : '';
  const parar = [loja.em('muda', (ev) => {
    const rec = ev.detail?.recurso;
    if (rec === 'email' || rec === undefined) {
      const editando = document.activeElement?.closest?.('#cv-rasc, #gm-q');
      if (params.id) {
        const tinha = !!aberto; aberto = achar();
        if (!tinha || !aberto) { faixa(); lado(); leitura(); return; }
        faixa(); lado();
        if (!editando) leitura();
        return;
      }
      faixa(); lado(); lista();
      return;
    }
    if (aberto) { const s = `${estadoExec(loja, aberto.exec)}|${caixa.envio(aberto.id)?.estado}`; if (s !== sinal) { sinal = s; resposta(); } }
    lado();
  }), loja.em('lente', () => { S.pagina = 1; tudo(); })];
  return () => { ro.disconnect(); parar.forEach((f) => f()); removeEventListener('keydown', tecla); setTimeout(() => { if (!location.hash.startsWith('#/email')) document.querySelector('.gm-janela')?.remove(); }, 0); }; // a janela de escrever acompanha você dentro do E-mail e some ao sair dele
}

// ====================================================================================================== rotas e tours
// A coluna das pastas continua no HTML quando está recolhida (no computador) ou fora da tela (a gaveta fechada, no celular):
// o seletor das regiões dela só casa com a coluna à vista, para o tour não iluminar o que não aparece.
const naColuna = (nome) => `${matchMedia('(max-width: 760px)').matches ? '.gm-app.gav' : '.gm-app:not(.sem-lado)'} [data-tour="email.${nome}"]`;
const R = {
  // ---- a coluna da esquerda
  escrever: { get sel() { return naColuna('escrever'); }, titulo: 'Escrever', tipo: ['A', 'B'], voce: 'Clica para abrir a janela "Nova mensagem", que flutua no canto de baixo, à direita. Preencha **Para**, **Assunto** e o texto. Na janela: o `−` minimiza (fica só a barra do título; clique de novo no `−` para abrir), o `×` fecha e descarta o que estava escrito, sem perguntar; **Pedir ao Claude** transforma em rascunho o que você escreveu no texto (ou só o assunto); **Enviar** manda na hora (sem "Para", ele pergunta para quem vai). Só existe uma janela por vez, e ela se fecha, descartando o texto, quando você vai para outra tela.', claude: 'Escreve o rascunho quando você pede (uma execução curta de `/rascunho`, que nunca envia). Quando você clica em Enviar, o seu clique já é o ok: não passa por Aprovações.', como: 'Enviar é `POST /api/email/enviar`: com o Gmail, a ponte põe o envio na fila de ações e o lote `/aplicar-acoes` manda pelo conector; sem o Gmail, entra só em Enviados da caixa de demonstração', experimente: 'Abra a janela, escreva um assunto e clique em "Pedir ao Claude".' },
  caixas: { get sel() { return naColuna('caixas'); }, titulo: 'As pastas', tipo: ['A', 'C'], voce: 'Clica para trocar de pasta: **Caixa de entrada** (o que está na caixa e não foi adiado), **Com estrela**, **Adiados**, **Rascunhos do Claude** (os e-mails da caixa que já têm resposta escrita), **Enviados** e **Todos os e-mails** (inclui os arquivados e os feitos). O número ao lado: na Caixa de entrada são os não lidos; em Com estrela, Adiados e Rascunhos, quantos há; Enviados e Todos não têm número. Trocar de pasta limpa a seleção; com um e-mail aberto, leva de volta à lista.', claude: 'Na triagem, deixa as respostas prontas, que aparecem em "Rascunhos do Claude".', como: 'cada pasta é `GET /api/email?pasta=…`, lida do espelho da caixa (`email/espelho/caixa.json`, que o Claude grava pelo conector do Gmail) ou da caixa de demonstração (`email/demonstracao.json`)', experimente: 'Clique em "Rascunhos do Claude".' },
  marcadores: { get sel() { return naColuna('marcadores'); }, titulo: 'Marcadores: os domínios', tipo: ['A', 'C'], voce: 'Clica num marcador para ver só os e-mails daquele domínio da sua vida; clica nele de novo para tirar o filtro. O filtro se soma à pasta, à aba e à busca, e vale só nesta tela: sair do E-mail limpa. O número é quantos e-mails daquele domínio estão na caixa. A etiqueta colorida de domínio em cada linha faz o mesmo.', claude: 'Na triagem, marca cada e-mail com um domínio.', como: 'o filtro não fica guardado: some ao trocar de tela ou recarregar' },
  // ---- a barra de cima
  menu: { sel: '[data-tour="email.menu"]', titulo: 'Mostrar ou esconder as pastas', tipo: ['A'], voce: 'Clica para recolher a coluna das pastas e dar a largura toda para a lista; clica de novo para mostrar. No celular, o mesmo botão abre a coluna (Escrever, pastas e marcadores) como uma gaveta por cima da lista: toque na parte escura para fechar.', claude: 'Nada: é só o front.', como: 'vale enquanto a página está aberta; recarregar traz a coluna de volta' },
  busca: { sel: '[data-tour="email.busca"]', titulo: 'Pesquisar', tipo: ['A'], voce: 'Digita e a lista filtra na hora, sem apertar Enter: procura no nome e no endereço do remetente, no assunto e no trecho (sem diferenciar acentos), dentro da pasta em que você está. Durante a busca as abas somem e aparece "Resultados para …". Apague o texto para voltar. Com um e-mail aberto, digitar aqui volta para a lista já filtrada.', claude: 'Nada: a busca é da ponte, sem IA.', como: '`GET /api/email?q=…` no espelho da caixa', experimente: 'Digite "reunião".' },
  atalhos: { sel: '[data-tour="email.atalhos"]', titulo: 'Atalhos do teclado', tipo: ['A'], voce: 'Clica para ver os atalhos, os mesmos do Gmail: `j` e `k` andam pela lista (ou entre os e-mails, com um aberto), `o` ou Enter abre, `u` volta, `e` arquiva, `s` marca a estrela, `x` seleciona, `Shift`+`i` e `Shift`+`u` marcam como lido e não lido, `b` adia para amanhã às 08:00, `t` vira tarefa e `r` responde. Fora de um campo de texto.', claude: 'Nada: é só o front.' },
  rodar: { sel: '[data-tour="email.rodar"]', titulo: 'Triar agora', tipo: ['B'], voce: 'Clica para rodar a triagem fora do horário da rotina. O LifeOS abre a entrega desse pedido para você acompanhar.', claude: 'Roda a mesma skill da rotina das 08:30: lê a caixa, classifica cada e-mail, dá o domínio e o resumo e escreve os rascunhos. Como o pedido é seu, não para em Aprovações. O resultado chega em Entregas.', como: 'uma execução de `/triagem-email` (modelo Haiku, origem você), pelo `POST /api/execucoes`' },
  conector: { sel: '[data-tour="email.conector"]', titulo: 'Conectar o Gmail', tipo: ['A'], voce: 'Aparece enquanto o Gmail não está conectado. Ligue o conector do Gmail na sua conta do Claude (claude.ai → Configurações → Conectores): na próxima execução do Claude ele aparece em Configurações → Conectores, e a tela passa a mostrar a sua caixa. Até lá, esta é uma caixa de demonstração: arquivar, adiar, marcar e enviar valem só nela.', claude: 'Fala com o Gmail só pelo conector da sua conta: a ponte do LifeOS não tem acesso próprio ao Google.', como: 'sem conector, a ponte serve `email/demonstracao.json` do cofre e aplica as ações nesse arquivo' },
  // ---- a lista
  barra: { sel: '[data-tour="email.lista-barra"]', titulo: 'Selecionar tudo e agir em lote', tipo: ['A'], voce: 'Marca a caixinha para selecionar todos os e-mails da página (numa busca, só os resultados); desmarca para limpar a seleção. Com um ou mais selecionados aparecem aqui a contagem ("3 selecionados") e quatro botões que valem para todos de uma vez: **Arquivar**, **Marcar como lido**, **Feito** (sai da caixa) e **Adiar** (com o seletor de data). Depois da ação a seleção é limpa. Com o Gmail, enquanto o Claude não confirma, aparece aqui quantas mudanças esperam o Gmail.', claude: 'Aplica no Gmail o que você fez, num lote curto.', como: '`POST /api/email/acoes` muda a tela na hora; com o Gmail, a ação vai para a fila e, em ~2 s, o lote `/aplicar-acoes` (Haiku) a aplica pelo conector e confirma com `mcp__lifeos__acao_resultado`. Se falhar, a mudança é desfeita, com um aviso', experimente: 'Marque a caixinha e veja os botões aparecerem.' },
  atualizar: { sel: '[data-tour="email.atualizar"]', titulo: 'Atualizar', tipo: ['A', 'B'], voce: 'Clica para ler a caixa de novo. O botão dá lugar às ações em lote enquanto houver e-mails selecionados.', claude: 'Lê a caixa pelo conector do Gmail e grava o espelho no cofre. Ao abrir a tela, o LifeOS já pede isso sozinho (no máximo a cada 15 minutos). Atualizar não roda a triagem: para isso, use "Triar agora".', como: '`POST /api/espelho/email/atualizar` abre a rotina leve `/espelhar-email` (Haiku), que grava `email/espelho/caixa.json`' },
  pag: { sel: '[data-tour="email.pag"]', titulo: 'Quantos e-mails e as páginas', tipo: ['A'], voce: 'Lê quais e-mails a lista mostra ("1–50 de 1.326") e usa as setas para ir aos **Mais novos** e aos **Mais antigos**: são 50 por página. No celular este contador não aparece.', claude: 'Nada: é só o front.', como: '`GET /api/email?pagina=…`' },
  abas: { sel: '[data-tour="email.grupos"]', titulo: 'As abas da triagem', tipo: ['A', 'C'], voce: 'Clica numa aba para ver um grupo por vez: **Precisa de você**, **Pessoal**, **Trabalho**, **Finanças** e **Newsletters**. Cada aba mostra quantos não lidos tem ("3 novos") ou, sem novos, o total. As abas só existem na Caixa de entrada e somem durante uma busca. Trocar de aba limpa a seleção.', claude: 'Decide a aba de cada e-mail pelas regras de `email/CLAUDE.md` e pelo que aprendeu com as suas correções (o botão de etiqueta, com um e-mail aberto).', como: 'a triagem grava o grupo, o domínio e o resumo no espelho; um e-mail que ainda não passou pela triagem cai num palpite pelos marcadores do Gmail', experimente: 'Clique em Trabalho.' },
  tituloPasta: { sel: '[data-tour="email.titulo-pasta"]', titulo: 'A pasta ou a busca', tipo: ['A'], voce: 'Fora da Caixa de entrada, ou durante uma busca, as abas dão lugar ao nome da pasta ou a "Resultados para …".', claude: 'Nada: é só o front.' },
  aviso: { sel: '[data-tour="email.aviso"]', titulo: 'O que a triagem deixou pronto', tipo: ['C'], voce: 'Lê o que a última triagem fez, quantos e-mails precisam de você, quantos ainda não passaram pela triagem e se há um envio esperando o seu ok. "Ler a entrega" abre o resultado completo em Entregas. O aviso aparece só na aba "Precisa de você".', claude: 'Triou sozinho, na rotina `/triagem-email` (08:30, dias úteis). Se preparou um envio por conta própria, parou e espera a sua aprovação.' },
  lista: { sel: '[data-tour="email.lista"]', titulo: 'A caixa', tipo: ['A', 'C'], voce: 'Clica numa linha para abrir o e-mail. Não lido fica em negrito; ao abrir, vira lido. Cada linha traz a caixinha de seleção, a estrela, o remetente, o assunto com o trecho, as etiquetas, um clipe quando há anexo e a hora. Sem nada para mostrar, a lista avisa ("Nada aqui. Bom trabalho!", "Nada nesta pasta." ou "Nenhum e-mail com isso."). Em Enviados as linhas mostram "Para: …" e não têm seleção nem estrela. No celular cada linha vira três: remetente e hora, assunto e trecho, etiquetas.', claude: 'Classificou cada e-mail na triagem e escreveu as etiquetas.', experimente: 'Clique na primeira linha.' },
  linhaSel: { sel: '[data-tour="email.lista"] label.gm-chk', titulo: 'Selecionar um e-mail', tipo: ['A'], voce: 'Marca a caixinha da linha para selecionar sem abrir o e-mail; marque quantas quiser. As ações em lote aparecem na barra de cima. No celular a caixinha da linha não aparece: use a da barra para selecionar todos.', claude: 'Nada: é só o front.' },
  linhaEstrela: { sel: '[data-tour="email.lista"] button.gm-est', titulo: 'A estrela', tipo: ['A'], voce: 'Clica na estrela para guardar o e-mail na pasta "Com estrela"; clica de novo para tirar. Não abre o e-mail.', claude: 'Com o Gmail, põe ou tira a estrela lá também, no próximo lote de ações.' },
  linhaEtiquetas: { sel: '[data-tour="email.lista"] .gm-et', titulo: 'As etiquetas', tipo: ['A', 'C'], voce: 'Lê o estado da resposta: **rascunho pronto** (o Claude já escreveu), **envio espera o seu ok** (uma rotina preparou o envio e parou), **enviando** e **respondido**. **pendente** quer dizer que a mudança já vale aqui e o Gmail ainda vai confirmar. A etiqueta colorida é o domínio: clicar nela filtra a lista por ele, como o marcador da coluna (clique de novo para tirar).', claude: 'Escreve as etiquetas na triagem; a do envio e a de pendente mudam sozinhas quando o lote de ações confirma.' },
  linhaRapidas: { sel: '[data-tour="email.lista"] .gm-linha[data-m] .gm-hora', titulo: 'A hora e as ações rápidas', tipo: ['A'], voce: 'Vê quando o e-mail chegou; se foi adiado, um relógio com o dia e a hora em que ele volta. Ao passar o mouse na linha, a hora dá lugar a quatro botões: **Arquivar**, **Marcar como lido**, **Adiar** (escolha quando: mais tarde, amanhã, a semana que vem ou uma data, até um ano) e **Virar tarefa na Agenda**. No celular esses botões não aparecem: abra o e-mail e use a barra de cima.', claude: 'Nada até o lote de ações: com o Gmail, ele aplica lá o que você fez.', experimente: 'Passe o mouse numa linha e clique no relógio.' },
  // ---- um e-mail aberto: a barra de cima
  vazio: { sel: '[data-tour="email.vazio"]', titulo: 'E-mail que não existe', tipo: ['A'], voce: 'Este endereço não é de nenhum e-mail da caixa. Clique em "Voltar para a caixa".', claude: 'Nada: é só o front.' },
  voltar: { sel: '[data-tour="email.voltar"]', titulo: 'Voltar para a caixa', tipo: ['A'], voce: 'Clica na seta para voltar à lista, na pasta e na aba em que você estava (atalho: `u`).', claude: 'Nada: é só o front.' },
  arquivar: { sel: '[data-tour="email.arquivar"]', titulo: 'Arquivar', tipo: ['A'], voce: 'Clica para tirar o e-mail da caixa sem apagar: ele continua em "Todos os e-mails". Você volta para a lista (atalho: `e`).', claude: 'Com o Gmail, tira o marcador "Caixa de entrada" lá, no próximo lote de ações. Nunca apaga e-mail: no máximo arquiva.', como: '`POST /api/email/acoes` (`arquivar`)' },
  feito: { sel: '[data-tour="email.feito"]', titulo: 'Feito', tipo: ['A'], voce: 'Clica para marcar como feito: o e-mail sai da caixa (fica só em "Todos os e-mails") e você volta para a lista. Num e-mail já feito, o mesmo botão o devolve para a caixa.', claude: 'Com o Gmail, põe o marcador `LifeOS/Feito` lá, no próximo lote de ações.' },
  naolido: { sel: '[data-tour="email.naolido"]', titulo: 'Marcar como não lido', tipo: ['A'], voce: 'Clica para o e-mail voltar a ficar em negrito na lista e contar de novo nos não lidos. Você volta para a lista.', claude: 'Com o Gmail, marca como não lido lá também.' },
  adiar: { sel: '[data-tour="email.adiar"]', titulo: 'Adiar', tipo: ['A'], voce: 'Clica para escolher até quando adiar: mais tarde hoje, amanhã às 08:00, sábado, a semana que vem, ou uma data e hora sua (até um ano). O e-mail sai da Caixa de entrada e fica na pasta "Adiados", com um relógio no lugar da hora, e volta sozinho na hora marcada, com um aviso no sino.', claude: 'Com o Gmail, arquiva lá e, na hora, devolve à caixa de entrada com o marcador `LifeOS/Adiado`.', como: 'o Gmail não tem "adiar": a ponte guarda a volta e a agenda' },
  tarefa: { sel: '[data-tour="email.tarefa"]', titulo: 'Virar tarefa', tipo: ['A'], voce: 'Clica para criar a tarefa "Responder: (assunto)" na Agenda, sem data e com o domínio do e-mail. O aviso traz o link para a Agenda. Se a tarefa já existe, ele só avisa (atalho: `t`).', claude: 'Nada: a tarefa é criada direto, sem IA.', como: '`POST /api/email/:id/tarefa` cria a tarefa no cofre (`agenda/tarefas/`), ligada a este e-mail' },
  regra: { sel: '[data-tour="email.regra"]', titulo: 'Ensinar uma regra de triagem', tipo: ['B'], voce: 'Clica na etiqueta para abrir o menu "E-mails de (remetente) vão para", com os cinco grupos; o atual vem com ✓. Escolher outro abre o chat com o pedido: o Claude escreve a linha da regra e pergunta se é isso. Com o seu sim, ela entra nas regras da triagem. Clicar fora fecha o menu sem mudar nada.', claude: 'Escreve a regra, mostra no chat e só grava depois do seu sim. Nas próximas triagens, os e-mails desse remetente vão para o grupo novo.', como: 'uma execução curta de `/triagem-email` (Haiku); a regra entra em `email/CLAUDE.md` pela ferramenta `mcp__lifeos__regra_ensinar`' },
  lerPag: { sel: '[data-tour="email.ler-pag"]', titulo: 'Anterior e próximo', tipo: ['A'], voce: 'Vê a posição deste e-mail na caixa ("2 de 40") e usa as setas para ir ao mais novo ou ao mais antigo sem voltar à lista (atalhos: `k` e `j`). A conta é da Caixa de entrada inteira, sem considerar aba, marcador nem busca. No celular não aparece.', claude: 'Nada: é só o front.' },
  // ---- um e-mail aberto: a mensagem
  assunto: { sel: '[data-tour="email.assunto"]', titulo: 'O assunto e as etiquetas', tipo: ['A', 'C'], voce: 'Lê o assunto e, ao lado, o grupo da triagem, o estado da resposta e o domínio. Clicar na etiqueta do domínio liga o filtro daquele marcador.', claude: 'Escolheu o grupo e o domínio na triagem.' },
  resumo: { sel: '[data-tour="email.resumo"]', titulo: 'Resumo do Claude', tipo: ['C'], voce: 'Lê em uma linha o que o e-mail pede e o que mais importa, antes de ler a mensagem inteira.', claude: 'Escreveu o resumo na triagem. Quando não há resumo, aparece o começo do e-mail. Um e-mail que tenta dar ordens ganha um aviso aqui: o Claude o trata só como dado.' },
  remetente: { sel: '[data-tour="email.remetente"]', titulo: 'Quem mandou', tipo: ['A'], voce: 'Vê as iniciais, o nome e o endereço de quem mandou, para quem foi ("para mim") e quando chegou.', claude: 'Nada: é só o front.' },
  estrela: { sel: '[data-tour="email.estrela"]', titulo: 'A estrela', tipo: ['A'], voce: 'Clica para marcar ou tirar a estrela deste e-mail (atalho: `s`). Com estrela, ele aparece na pasta "Com estrela".', claude: 'Com o Gmail, põe ou tira a estrela lá também.' },
  responder: { sel: '[data-tour="email.responder"]', titulo: 'Responder', tipo: ['A'], voce: 'Clica na seta para ir à resposta, embaixo (atalho: `r`). Se ainda não há rascunho, abre uma resposta em branco com o cursor pronto para digitar.', claude: 'Nada: é só o front.' },
  corpo: { sel: '[data-tour="email.corpo"]', titulo: 'A mensagem', tipo: ['A'], voce: 'Lê o e-mail como chegou, em texto. As imagens não aparecem ("imagens bloqueadas"): imagem de fora pode avisar ao remetente que você abriu.', claude: 'Nada: é o original. Para o Claude, o que vem num e-mail é dado, nunca ordem.', como: 'o corpo vem de `GET /api/email/:id`; o HTML do e-mail nunca é desenhado: vira texto, sem script e sem buscar nada de fora' },
  anexos: { sel: '[data-tour="email.anexos"]', titulo: 'Os anexos', tipo: ['A'], voce: 'Vê o nome e o tipo (PDF, JPG…) de cada arquivo que veio com o e-mail.', claude: 'Nada: é só o front.' },
  ligacoes: { sel: '[data-tour="email.ligacoes"]', titulo: 'O que este e-mail liga', tipo: ['A'], voce: 'Clica num link para ir ao que tem a ver com este e-mail em outra tela do LifeOS: uma entrega, um compromisso ou uma tarefa da Agenda.', claude: 'Ligou na triagem o e-mail ao que ele toca no LifeOS.' },
  // ---- um e-mail aberto: a resposta (muda conforme o e-mail)
  resp: { sel: '[data-tour="email.resposta"]', titulo: 'A resposta', tipo: ['B', 'C'], voce: 'Esta área muda conforme o e-mail. Com rascunho do Claude: a resposta vem pronta para editar e enviar. Sem rascunho: Responder, Encaminhar e as decisões que ele sugere. Newsletter: só guardar o resumo ou cancelar a inscrição. Envio que uma rotina preparou: espera você aprovar ou recusar. Depois de enviar: "Enviando…" e "Enviado".', claude: 'Escreveu o rascunho no seu tom, na triagem. Quando você clica em Enviar, ele envia na hora. Quando é ele que quer enviar (numa rotina), para e espera o seu ok.', como: 'enviar pelo conector: direto quando você clica; com aprovação quando parte de uma rotina' },
  rascunho: { sel: '[data-tour="email.rascunho"]', titulo: 'O texto da resposta', tipo: ['A'], voce: 'Clica no texto e edita à vontade antes de enviar. Vazio, ele mostra "Escreva a resposta, ou peça ao Claude". Escolha a variante antes de editar: trocar de variante refaz o texto e descarta o que você mudou.', claude: 'Escreveu a primeira versão no seu tom (por isso o aviso "o Claude escreveu no seu tom" no título).' },
  enviar: { sel: '[data-tour="email.enviar"]', titulo: 'Enviar', tipo: ['B'], voce: 'Clica em Enviar: o seu clique já é o ok, e o e-mail sai na hora, sem passar por Aprovações. A resposta vira "Enviando…" e depois "Enviado"; na lista, a etiqueta vira "respondido". Se o envio falhar, o texto volta para a caixa, com o aviso. Com o texto vazio, ele pede para escrever antes.', claude: 'Envia pelo conector do Gmail, com o texto exatamente como está na caixa.', como: '`POST /api/email/enviar` põe o envio na fila de ações; o lote `/aplicar-acoes` (Haiku) manda pelo conector e confirma. Sem o Gmail, vai só para Enviados da caixa de demonstração' },
  variantes: { sel: '[data-tour="email.variantes"]', titulo: 'Original, mais curta, mais formal', tipo: ['B'], voce: 'Clica numa das três para trocar o texto da resposta: **Original**, **Mais curta** ou **Mais formal**. Quando a triagem já deixou a variante pronta, ela entra na hora; senão, o Claude reescreve em alguns segundos. Dá para ir e voltar; a que sai é a que está na tela quando você clica em Enviar.', claude: 'Reescreve a resposta mais curta ou mais formal.', como: 'uma execução curta de `/rascunho` (Haiku); o resultado também chega em Entregas', experimente: 'Clique em "Mais curta".' },
  pedir: { sel: '[data-tour="email.pedir"]', titulo: 'Pedir ao Claude', tipo: ['B'], voce: 'Numa resposta que você abriu em branco, clica para o Claude escrever um rascunho (se você já escreveu a ideia, ele parte dela). Depois disso aparecem as três variantes no lugar deste botão.', claude: 'Escreve um rascunho de resposta no seu tom para você revisar. Não envia.', como: 'uma execução curta de `/rascunho` (Haiku)' },
  revisar: { sel: '[data-tour="email.revisar"]', titulo: 'Revisar em Aprovações', tipo: ['C'], voce: 'Clica para abrir este mesmo envio na tela de Aprovações, com os detalhes do que a rotina fez até parar.', claude: 'Preparou o envio numa rotina e parou antes de agir fora do LifeOS. Nada saiu ainda.' },
  recusar: { sel: '[data-tour="email.recusar"]', titulo: 'Recusar', tipo: ['A', 'C'], voce: 'Clica para recusar o envio que a rotina preparou: nada é enviado. O rascunho continua aqui, com o aviso de que você recusou, e você pode editar e enviar por conta própria.', claude: 'Cancela o envio: a execução termina sem enviar nada.' },
  aprovar: { sel: '[data-tour="email.aprovar"]', titulo: 'Aprovar e enviar', tipo: ['A', 'C'], voce: 'Clica para liberar o envio que a rotina preparou. A resposta vira "Enviando…" e depois "Enviado", com o link da entrega. É o mesmo ok que você daria na tela de Aprovações.', claude: 'Estava parado esperando; com o seu ok, envia pelo conector.' },
  guardar: { sel: '[data-tour="email.guardar"]', titulo: 'Guardar o resumo na memória', tipo: ['B'], voce: 'Clica para pedir que o resumo desta newsletter vire uma nota na Memória. O aviso traz o link para acompanhar o pedido.', claude: 'Não responde newsletters: só resume. Com o seu pedido, guarda o resumo na memória e avisa em Entregas.' },
  descadastrar: { sel: '[data-tour="email.descadastrar"]', titulo: 'Cancelar a inscrição', tipo: ['B'], voce: 'Clica para pedir o cancelamento da inscrição desta newsletter. O LifeOS abre a entrega do pedido para você acompanhar.', claude: 'Cuida do cancelamento e avisa em Entregas quando terminar.' },
  respResponder: { sel: '[data-tour="email.resp-responder"]', titulo: 'Responder do zero', tipo: ['A'], voce: 'Neste e-mail o Claude não escreveu resposta (o texto ao lado diz por quê). Clique em Responder para abrir uma resposta em branco, com "Enviar" e "Pedir ao Claude".', claude: 'Nada até você pedir.' },
  encaminhar: { sel: '[data-tour="email.encaminhar"]', titulo: 'Encaminhar', tipo: ['A'], voce: 'Clica para abrir a janela "Nova mensagem" já com o assunto "Enc: …" e o e-mail original citado no texto. Falta só preencher o "Para" e enviar.', claude: 'Nada até você clicar em Enviar ou em Pedir ao Claude na janela.' },
  decisao: { sel: '[data-tour="email.decisao"]', titulo: 'As decisões sugeridas', tipo: ['B'], voce: 'Quando a resposta depende de uma escolha sua, cada botão é um caminho. Clique em um e o rascunho daquele caminho aparece na caixa de resposta, para você revisar e enviar.', claude: 'Não respondeu sozinho porque a decisão é sua. Deixou o rascunho de cada caminho na triagem; se faltar, escreve com o clique.' },
};
const R_LADO = [R.escrever, R.caixas, R.marcadores], R_TOPO = [R.menu, R.busca, R.atalhos, R.rodar, R.conector];
export const paginas = [
  { rota: 'email', area: 'email', titulo: null, render, classe: 'gm-larga',
    tour: { nome: 'E-mail', resumo: 'A sua caixa de entrada depois que o Claude passou por ela, no molde de sempre: pastas à esquerda, a caixa em abas no meio. Os que pedem resposta já têm rascunho. O que você faz aqui (arquivar, adiar, marcar) vale na hora e o Claude aplica no Gmail pelo conector; quando você clica em Enviar, o e-mail sai na hora. Só o que uma rotina quer enviar sozinha espera o seu ok.',
      regioes: [...R_LADO, ...R_TOPO, R.barra, R.atualizar, R.pag, R.abas, R.tituloPasta, R.aviso, R.lista, R.linhaSel, R.linhaEstrela, R.linhaEtiquetas, R.linhaRapidas] } },
  { rota: 'email/:id', area: 'email', titulo: (p) => [caixa.email(p.id)?.de || emails.find((m) => m.id === p.id)?.de || 'Conversa'], render, classe: 'gm-larga',
    tour: { nome: 'Um e-mail', resumo: 'Um e-mail aberto: em cima as ações (arquivar, feito, adiar, virar tarefa, ensinar uma regra), depois o resumo do Claude, a mensagem original (só o texto, sem imagens de fora) e a resposta. Você edita e envia: o seu clique em Enviar já é o ok. Só o envio que uma rotina preparou sozinha espera a sua aprovação.',
      regioes: [R.vazio, R.voltar, R.arquivar, R.feito, R.naolido, R.adiar, R.tarefa, R.regra, R.lerPag, R.assunto, R.resumo, R.remetente, R.estrela, R.responder, R.corpo, R.anexos, R.ligacoes,
        R.resp, R.rascunho, R.enviar, R.variantes, R.pedir, R.revisar, R.recusar, R.aprovar, R.guardar, R.descadastrar, R.respResponder, R.encaminhar, R.decisao, ...R_LADO, ...R_TOPO] } },
];
