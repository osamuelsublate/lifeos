// E-mail (aba nativa do LifeOS), no molde do Gmail e em tela cheia: à esquerda o Escrever, as pastas e os marcadores
// (os domínios); no meio a lista com as abas da triagem do Claude; abrir um e-mail troca a lista pela leitura, com o resumo
// do Claude no topo e a resposta sugerida embaixo. Quando é você quem clica em Enviar, o e-mail sai na hora (o clique é o ok); só o envio preparado por uma rotina espera em Aprovações.
import { GRUPOS, emails, naCaixa, grupoDe } from '../dados/email.js';
import { DOMINIOS, dominio, corDe } from '../dados/dominios.js';

const feitoPasso = (k) => document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: k }));
const iniciais = (nome) => nome.replace(/[()]/g, '').split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]/.test(p)).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || nome[0].toUpperCase();
const COR_AVATAR = ['#1a73e8', '#d93025', '#188038', '#e37400', '#9334e6', '#c5221f', '#129eaf', '#b06000'];
const corAvatar = (s) => COR_AVATAR[[...s].reduce((n, c) => n + c.charCodeAt(0), 0) % COR_AVATAR.length];
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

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
// como está o envio que uma execução segura: null | 'andando' | 'aguardando' | 'feito' | 'recusado'
function estadoExec(loja, id) {
  const r = id && loja.exec(id);
  if (!r) return null;
  if (r.estado === 'aguardando') return 'aguardando';
  if (r.estado === 'feito') return 'feito';
  if (r.estado === 'cancelado' || r.estado === 'erro') return 'recusado';
  return 'andando';
}

// ------------------------------------------------------------------ o estado da caixa (fica entre visitas) e algumas sementes
const S = { pasta: 'entrada', aba: 'precisa', q: '', sel: new Set(), lado: true };
for (const [id, k, v] of [['marina-proposta', 'estrela', true], ['imobiliaria-lar', 'estrela', true], ['luisa-lisboa', 'estrela', true], ['carla-orcamento', 'adiado', 'amanhã, 08:00'], ['ti-senha', 'adiado', 'seg, 08:00']])
  { const m = emails.find((x) => x.id === id); if (m && m[k] === undefined) m[k] = v; }
const ENVIADOS = [
  { para: 'Escola Aurora', assunto: 'Re: Reunião de pais: pauta', trecho: 'Olá! Sugiro incluir na pauta o passeio de dezembro…', hora: 'qua 09:12', id: 'escola-reuniao-ontem' },
  { para: 'Pedro Almeida', assunto: 'Re: churrasqueira emprestada', trecho: 'Pode ficar até domingo, sem pressa!', hora: 'seg 19:40', id: 'pedro-obrigado' },
];
const PASTAS = [
  ['entrada', 'Caixa de entrada', 'inbox', (m) => naCaixa(m) && !m.adiado], ['estrela', 'Com estrela', 'sparkle', (m) => m.estrela], ['adiados', 'Adiados', 'clock', (m) => !!m.adiado && naCaixa(m)],
  ['rascunhos', 'Rascunhos do Claude', 'pencil', (m) => !!m.rascunho && naCaixa(m)], ['enviados', 'Enviados', 'send', () => false], ['todos', 'Todos os e-mails', 'mail', () => true],
];
const pastaDe = (id) => PASTAS.find((p) => p[0] === id) || PASTAS[0];
const noDominio = (loja, m) => !loja.lente || m.dominio === loja.lente;

// as etiquetas de uma linha: o estado do envio, o rascunho e o domínio (a cor dele, como marcador)
function etiquetas(loja, m, { dom = true } = {}) {
  const ex = estadoExec(loja, m.exec), d = dominio(m.dominio);
  return `${ex === 'aguardando' ? '<span class="gm-et feito">envio espera o seu ok</span>' : ex === 'feito' ? '<span class="gm-et ok">respondido</span>' : ex === 'andando' ? '<span class="gm-et">enviando</span>'
    : m.rascunho && !m.feito ? '<span class="gm-et marca">rascunho pronto</span>' : ''}${dom && d ? `<span class="gm-et dom" style="--dc:${corDe(d.id)}" data-lente="${d.id}" title="Ver só os e-mails de ${atr(d.nome)}">${d.nome}</span>` : ''}`;
}

// ====================================================================================================== a página
function render(el, app) {
  const { loja, svg, esc, ha, params } = app;
  const aberto = params.id ? emails.find((x) => x.id === params.id) : null;
  if (params.id && !aberto) { el.innerHTML = `<div class="gm-app"><main class="gm-centro"><div class="vazio" data-tour="email.vazio">${svg('search')}<h3>Este e-mail não existe</h3><a class="btn" href="#/email">Voltar para a caixa</a></div></main></div>`; return null; }
  el.innerHTML = `<div class="gm-app ${S.lado ? '' : 'sem-lado'}" id="gm-app">
    <aside class="gm-lado" id="gm-lado" data-tour="email.pastas"></aside>
    <main class="gm-centro">
      <div class="gm-busca" data-tour="email.filtros"><button class="btn-ic nu" id="gm-menu" data-tour="email.menu" title="Mostrar ou esconder as pastas">${svg('menu')}</button>
        <label class="gm-busca-campo" data-tour="email.busca">${svg('search')}<input id="gm-q" placeholder="Pesquisar e-mail" autocomplete="off" value="${atr(S.q)}"></label>
        <button class="btn p" id="gm-triar" data-tour="email.rodar" title="Rodar a triagem agora, fora do horário da rotina">${svg('sparkle')}<span class="some-m">Triar agora</span></button></div>
      <div class="gm-folha" id="gm-folha"></div>
    </main>
    <div class="gm-veu" id="gm-veu"></div>
  </div>`;
  const raiz = el.querySelector('#gm-app'), topo = document.getElementById('topo'), $ = (s) => el.querySelector(s);
  const medir = () => raiz.style.setProperty('--gm-topo', (topo?.offsetHeight || 98) + 'px');
  medir(); const ro = new ResizeObserver(medir); if (topo) ro.observe(topo);
  const estreito = () => matchMedia('(max-width: 760px)').matches;

  // ---------------------------------------------------------------- a coluna da esquerda
  function lado() {
    const n = (f) => emails.filter((m) => f(m) && noDominio(loja, m)).length;
    const naoLidos = emails.filter((m) => naCaixa(m) && !m.adiado && !m.lido && noDominio(loja, m)).length;
    $('#gm-lado').innerHTML = `<button class="gm-escrever" id="gm-escrever" data-tour="email.escrever">${svg('pencil')}Escrever</button>
      <nav class="gm-pastas" data-tour="email.caixas">${PASTAS.map(([id, nome, ic, f]) => { const k = id === 'entrada' ? naoLidos : id === 'enviados' ? 0 : id === 'todos' ? 0 : n(f);
        return `<a class="gm-pasta ${!aberto && S.pasta === id ? 'on' : ''}" href="#/email" data-pasta="${id}">${svg(ic)}<span>${nome}</span>${k ? `<b>${k}</b>` : ''}</a>`; }).join('')}</nav>
      <div class="gm-sec">Marcadores<small title="Os marcadores são os domínios da sua vida: os mesmos da lente do LifeOS">domínios</small></div>
      <nav class="gm-pastas" data-tour="email.marcadores">${DOMINIOS.map((d) => { const k = emails.filter((m) => naCaixa(m) && m.dominio === d.id).length;
        return `<button class="gm-pasta gm-marcador ${loja.lente === d.id ? 'on' : ''}" data-lente="${d.id}" title="Ver só os e-mails de ${atr(d.nome)}"><i style="--dc:${corDe(d.id)}"></i><span>${esc(d.nome)}</span>${k ? `<small>${k}</small>` : ''}</button>`; }).join('')}</nav>`;
  }

  // ---------------------------------------------------------------- a lista (com as abas da triagem na caixa de entrada)
  function lista() {
    const [pid, pnome, , f] = pastaDe(S.pasta), q = S.q.toLowerCase();
    const bate = (m) => !q || `${m.de} ${m.end} ${m.assunto} ${m.trecho}`.toLowerCase().includes(q);
    const base = emails.filter((m) => f(m) && noDominio(loja, m) && bate(m));
    const comAbas = pid === 'entrada' && !q;
    if (comAbas && !base.some((m) => m.grupo === S.aba)) S.aba = GRUPOS.find((g) => base.some((m) => m.grupo === g.id))?.id || 'precisa';
    const vis = pid === 'enviados' ? [] : comAbas ? base.filter((m) => m.grupo === S.aba) : base;
    const todosSel = vis.length && vis.every((m) => S.sel.has(m.id));
    const r1041 = loja.exec('1041');
    $('#gm-folha').innerHTML = `
      <div class="gm-barra" data-tour="email.lista-barra">
        <label class="gm-chk" title="Selecionar"><input type="checkbox" id="gm-todos" ${todosSel ? 'checked' : ''}></label>
        ${S.sel.size ? `<button class="btn-ic nu" data-lote="arquivar" title="Arquivar">${svg('box')}</button><button class="btn-ic nu" data-lote="lido" title="Marcar como lido">${svg('okc')}</button>
          <button class="btn-ic nu" data-lote="feito" title="Feito: sai da caixa">${svg('check')}</button><button class="btn-ic nu" data-lote="adiar" title="Adiar para amanhã, 08:00">${svg('clock')}</button><span class="gm-n">${S.sel.size} selecionado${S.sel.size === 1 ? '' : 's'}</span>`
          : `<button class="btn-ic nu" id="gm-atualizar" data-tour="email.atualizar" title="Atualizar">${svg('refresh')}</button>`}
        <span class="gm-pag" data-tour="email.pag">${vis.length ? `1–${vis.length} de ${vis.length}` : ''}<button class="btn-ic nu" disabled title="Mais novos">${svg('arrowleft')}</button><button class="btn-ic nu" disabled title="Mais antigos">${svg('chevright')}</button></span></div>
      ${comAbas ? `<nav class="gm-abas" data-tour="email.grupos">${GRUPOS.map((g) => { const es = base.filter((m) => m.grupo === g.id), nn = es.filter((m) => !m.lido).length;
        return `<button class="gm-aba ${S.aba === g.id ? 'on' : ''} ${g.cls}" data-aba="${g.id}">${svg(g.ic)}<span>${g.nome}</span>${nn ? `<b class="gm-novos">${nn} ${nn === 1 ? 'novo' : 'novos'}</b>` : `<small>${es.length || ''}</small>`}</button>`; }).join('')}</nav>` : `<div class="gm-tit-pasta" data-tour="email.titulo-pasta">${q ? `Resultados para “${esc(S.q)}”` : pnome}</div>`}
      ${comAbas && S.aba === 'precisa' ? `<div class="gm-aviso" data-tour="email.aviso">${svg('sparkle')}<span>O Claude triou a caixa às 08:30: leu 23 e-mails, escreveu 2 rascunhos e deixou 3 aqui.${r1041?.estado === 'aguardando' ? ' Um envio espera o seu ok.' : ''}</span><a href="#/entregas/1041">Ler a entrega</a></div>` : ''}
      <div class="gm-lista" data-tour="email.lista">${pid === 'enviados' ? ENVIADOS.map((x) => `<a class="gm-linha lido" href="#/email/${x.id}"><span class="gm-chk"></span><span class="gm-est"></span><span class="gm-de">Para: ${esc(x.para)}</span>
          <span class="gm-txt"><b>${esc(x.assunto)}</b><span> — ${esc(x.trecho)}</span></span><span class="gm-ets"></span><span class="gm-hora">${esc(x.hora)}</span></a>`).join('')
        : vis.map((m) => `<a class="gm-linha ${m.lido ? 'lido' : ''} ${S.sel.has(m.id) ? 'sel' : ''}" href="#/email/${m.id}" data-m="${m.id}">
          <label class="gm-chk" title="Selecionar"><input type="checkbox" data-sel="${m.id}" ${S.sel.has(m.id) ? 'checked' : ''}></label>
          <button class="gm-est ${m.estrela ? 'on' : ''}" data-estrela="${m.id}" title="${m.estrela ? 'Tirar a estrela' : 'Marcar com estrela'}">${m.estrela ? '★' : '☆'}</button>
          <span class="gm-de">${esc(m.de)}</span>
          <span class="gm-txt"><b>${esc(m.assunto)}</b><span> — ${esc(m.trecho)}</span></span>
          <span class="gm-ets">${etiquetas(loja, m)}${m.anexos ? `<span class="gm-clip" title="${m.anexos.length} anexo${m.anexos.length > 1 ? 's' : ''}">${svg('file')}</span>` : ''}</span>
          <span class="gm-hora">${m.adiado ? `<span class="gm-adiado">${svg('clock')}${esc(m.adiado)}</span>` : esc(m.hora)}</span>
          <span class="gm-rap"><button class="btn-ic nu" data-um="arquivar" data-id="${m.id}" title="Arquivar">${svg('box')}</button><button class="btn-ic nu" data-um="lido" data-id="${m.id}" title="${m.lido ? 'Marcar como não lido' : 'Marcar como lido'}">${svg(m.lido ? 'mail' : 'okc')}</button>
            <button class="btn-ic nu" data-um="adiar" data-id="${m.id}" title="Adiar">${svg('clock')}</button><button class="btn-ic nu" data-um="tarefa" data-id="${m.id}" title="Virar tarefa na Agenda">${svg('calcheck')}</button></span></a>`).join('')
        || `<div class="gm-vazio">${svg(q ? 'search' : 'okc')}<p>${q ? 'Nenhum e-mail com isso.' : pid === 'entrada' ? 'Nada aqui. Bom trabalho!' : 'Nada nesta pasta.'}</p></div>`}</div>`;
  }

  // ---------------------------------------------------------------- a leitura de um e-mail
  let variante = 'original', respondendo = false;
  const corpoPadrao = (m) => [`Olá!`, m.trecho, `Um abraço,\n${m.de}`];
  const rascunhoPadrao = (m) => `Olá!\n\nRecebi a sua mensagem sobre “${m.assunto}”. Obrigado pelo aviso — vi os detalhes e volto a falar com você até amanhã.\n\nUm abraço!`;
  const encurtar = (t) => { const f = t.replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean); return f.slice(0, 2).join(' ') + '\n\nAbraço!'; };
  const formalizar = (t) => t.replace(/^(Olá|Oi+)[^\n]*\n/, 'Prezados,\n').replace(/\n(Um abraço|Abraço|Beijo)!?\s*$/, '\nAtenciosamente,').replace(/ — /g, '. ').replace(/:\)/g, '');
  function leitura() {
    const m = aberto; m.lido = true;
    const g = grupoDe(m.grupo), lst = emails.filter((x) => naCaixa(x) && !x.adiado), k = lst.indexOf(m);
    $('#gm-folha').innerHTML = `
      <div class="gm-barra"><a class="btn-ic nu" href="#/email" data-tour="email.voltar" title="Voltar para a caixa">${svg('arrowleft')}</a>
        <button class="btn-ic nu" data-a="arquivar" data-tour="email.arquivar" title="Arquivar">${svg('box')}</button><button class="btn-ic nu" data-a="feito" data-tour="email.feito" title="${m.feito ? 'Voltar para a caixa' : 'Feito: sai da caixa'}">${svg(m.feito ? 'inbox' : 'check')}</button>
        <button class="btn-ic nu" data-a="naolido" data-tour="email.naolido" title="Marcar como não lido">${svg('mail')}</button><button class="btn-ic nu" data-a="adiar" data-tour="email.adiar" title="Adiar para amanhã, 08:00">${svg('clock')}</button>
        <button class="btn-ic nu" data-a="tarefa" data-tour="email.tarefa" title="Virar tarefa na Agenda">${svg('calcheck')}</button><button class="btn-ic nu" id="cv-regra" data-tour="email.regra" title="Mudar o grupo deste remetente">${svg('tag')}</button>
        <span class="gm-pag" data-tour="email.ler-pag">${k >= 0 ? `${k + 1} de ${lst.length}` : ''}${k > 0 ? `<a class="btn-ic nu" href="#/email/${lst[k - 1].id}" title="Mais novo">${svg('arrowleft')}</a>` : ''}${k >= 0 && k < lst.length - 1 ? `<a class="btn-ic nu" href="#/email/${lst[k + 1].id}" title="Mais antigo">${svg('chevright')}</a>` : ''}</span></div>
      <article class="gm-ler">
        <h1 class="gm-assunto" data-tour="email.assunto">${esc(m.assunto)} <span class="gm-et ${g.cls}">${g.nome}</span>${etiquetas(loja, m)}</h1>
        <div class="gm-resumo" data-tour="email.resumo">${svg('sparkle')}<div><b>Resumo do Claude</b><span>${esc(m.resumo || m.trecho)}</span></div></div>
        <section class="gm-msg" data-tour="email.mensagem">
          <div class="gm-rem" data-tour="email.remetente"><span class="gm-av" style="background:${corAvatar(m.de)}">${iniciais(m.de)}</span>
            <div class="gm-rem-txt"><div><b>${esc(m.de)}</b> <span class="gm-end">&lt;${esc(m.end)}&gt;</span></div><small>para mim</small></div>
            <span class="gm-quando">${m.dia === 'hoje' ? 'hoje, ' : ''}${esc(m.hora)}</span>
            <button class="gm-est ${m.estrela ? 'on' : ''}" data-estrela="${m.id}" data-tour="email.estrela" title="${m.estrela ? 'Tirar a estrela' : 'Marcar com estrela'}">${m.estrela ? '★' : '☆'}</button>
            <button class="btn-ic nu" data-a="responder" data-tour="email.responder" title="Responder">${svg('arrowleft')}</button></div>
          <div class="gm-corpo" data-tour="email.corpo">${(m.corpo || corpoPadrao(m)).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</div>
          ${m.anexos ? `<div class="gm-anexos" data-tour="email.anexos">${m.anexos.map((a) => `<span class="gm-anexo">${svg('file')}<span>${esc(a)}</span><small>${esc((/\.([a-z0-9]{2,5})$/i.exec(a)?.[1] || 'arquivo').toUpperCase())}</small></span>`).join('')}</div>` : ''}
          ${m.liga ? `<div class="gm-liga" data-tour="email.ligacoes">${m.liga.map((l) => `<a href="#/${l.rota}">${svg('link')}${esc(l.txt)}</a>`).join('')}</div>` : ''}
        </section>
        <section class="gm-resp" id="cv-resp" data-tour="email.resposta"></section>
      </article>`;
    resposta();
  }
  function resposta() {
    const m = aberto, ex = estadoExec(loja, m.exec), r = m.exec && loja.exec(m.exec), c = $('#cv-resp'); if (!c) return;
    const textoDe = (v) => (v === 'curto' ? m.curto || encurtar(m.rascunho) : v === 'formal' ? m.formal || formalizar(m.rascunho) : m.rascunho);
    const cab = (ic, t, extra = '') => `<div class="gm-resp-cab">${ic}<span>${t}</span>${extra}</div>`;
    if (m.grupo === 'news') c.innerHTML = `<div class="gm-caixa">${cab(svg('file'), 'Newsletter')}<p class="suave">O Claude não responde newsletters: só resume em uma linha e guarda o que for útil.</p>
      <div class="gm-botoes"><button class="btn" data-a="guardar" data-tour="email.guardar">${svg('book')}Guardar o resumo na memória</button><button class="btn perigo" data-a="descadastrar" data-tour="email.descadastrar">Cancelar a inscrição</button></div></div>`;
    else if (ex === 'aguardando') c.innerHTML = `<div class="gm-caixa espera">${cab(svg('relc', 'st feito'), 'Resposta pronta, esperando o seu ok')}<pre class="gm-rasc">${esc(r.rascunho || m.rascunho)}</pre>
      <p class="p suave">Enviar é agir fora do LifeOS, então o Claude parou aqui. Nada saiu ainda.</p>
      <div class="gm-botoes"><a class="btn" href="#/aprovacoes/${r.id}" data-tour="email.revisar">${svg('inbox')}Revisar em Aprovações</a><span class="direita"><button class="btn" data-a="recusar" data-tour="email.recusar">Recusar</button><button class="btn ok" data-a="aprovar" data-tour="email.aprovar">${svg('check')}Aprovar e enviar</button></span></div></div>`;
    else if (ex === 'andando') c.innerHTML = `<div class="gm-caixa">${cab(svg('giro', 'st atencao gira'), 'Enviando…')}<pre class="gm-rasc">${esc(r.rascunho || m.rascunho)}</pre></div>`;
    else if (ex === 'feito') c.innerHTML = `<div class="gm-caixa">${cab(svg('okc', 'st sucesso'), 'Enviado', `<span class="p suave direita">${ha(r.fim || Date.now())} · <a href="#/entregas/${r.id}">ver a entrega</a></span>`)}<pre class="gm-rasc">${esc(r.rascunho || m.rascunho)}</pre></div>`;
    else if (m.rascunho || respondendo) {
      if (!m.rascunho) m.rascunho = '';
      c.innerHTML = `<div class="gm-caixa gm-compor">${cab(svg('arrowleft'), `Responder para ${esc(m.de)}`, m.rascunho ? `<span class="gm-sug">${svg('sparkle')}o Claude escreveu no seu tom</span>` : '')}
        ${ex === 'recusado' ? `<div class="aviso">${svg('info')}<span>Você recusou o envio anterior. O rascunho continua aqui.</span></div>` : ''}
        <div class="gm-rasc-ed" id="cv-rasc" data-tour="email.rascunho" contenteditable="true" spellcheck="false" data-ph="Escreva a resposta, ou peça ao Claude">${esc(textoDe(variante) || '')}</div>
        <div class="gm-botoes"><button class="btn pri gm-enviar" data-a="enviar" data-tour="email.enviar">${svg('send')}Enviar</button>
          ${m.rascunho ? `<div class="seg" id="cv-var" data-tour="email.variantes"><button data-v="original" class="${variante === 'original' ? 'on' : ''}">Original</button><button data-v="curto" class="${variante === 'curto' ? 'on' : ''}">Mais curta</button><button data-v="formal" class="${variante === 'formal' ? 'on' : ''}">Mais formal</button></div>`
            : `<button class="btn" data-a="redigir" data-tour="email.pedir">${svg('sparkle')}Pedir ao Claude</button>`}
          <span class="p suave direita gm-aviso-env">Enviar manda na hora</span></div></div>`;
    } else c.innerHTML = `<div class="gm-botoes gm-resp-vazio"><button class="btn" data-a="responder" data-tour="email.resp-responder">${svg('arrowleft')}Responder</button><button class="btn" data-a="encaminhar" data-tour="email.encaminhar">${svg('send')}Encaminhar</button>
      ${(m.decisoes || []).map((d, k) => `<button class="btn" data-dec="${k}" data-tour="email.decisao">${svg('sparkle')}${esc(d.txt)}</button>`).join('')}<span class="p suave">${esc(m.semRascunho || 'Este e-mail só informa: o Claude não escreveu resposta.')}</span></div>`;
  }

  // ---------------------------------------------------------------- escrever (a janela flutuante do canto)
  function escrever({ para = '', assunto = '', corpo = '' } = {}) {
    document.querySelector('.gm-janela')?.remove();
    const j = document.createElement('div'); j.className = 'gm-janela';
    j.innerHTML = `<div class="gm-j-cab"><span>Nova mensagem</span><button class="btn-ic nu" data-j="min" title="Minimizar">${svg('minus')}</button><button class="btn-ic nu" data-j="x" title="Fechar e descartar">${svg('x')}</button></div>
      <div class="gm-j-corpo"><label class="gm-j-campo"><span>Para</span><input id="gm-j-para" value="${atr(para)}" autocomplete="off"></label>
        <label class="gm-j-campo"><input id="gm-j-assunto" placeholder="Assunto" value="${atr(assunto)}" autocomplete="off"></label>
        <textarea id="gm-j-txt" placeholder="Escreva, ou diga ao Claude o que quer dizer e clique em Pedir ao Claude">${esc(corpo)}</textarea></div>
      <div class="gm-j-pe"><button class="btn pri gm-enviar" data-j="enviar">${svg('send')}Enviar</button><button class="btn" data-j="claude">${svg('sparkle')}Pedir ao Claude</button>
        <span class="p suave direita">Enviar manda na hora</span></div>`;
    document.body.append(j);
    j.querySelector(para ? '#gm-j-txt' : '#gm-j-para').focus();
    j.addEventListener('click', (e) => {
      const b = e.target.closest('[data-j]'); if (!b) return;
      if (b.dataset.j === 'x') { j.remove(); return; }
      if (b.dataset.j === 'min') { j.classList.toggle('min'); return; }
      const p = j.querySelector('#gm-j-para').value.trim(), a = j.querySelector('#gm-j-assunto').value.trim(), t = j.querySelector('#gm-j-txt');
      if (b.dataset.j === 'claude') { if (!t.value.trim() && !a) { t.focus(); app.toast('Diga em poucas palavras o que você quer dizer.'); return; }
        t.value = `Olá${p ? `, ${p.split(/[@\s]/)[0]}` : ''}!\n\n${t.value.trim() ? t.value.trim().replace(/^./, (c2) => c2.toUpperCase()).replace(/([^.!?])$/, '$1.') : `Escrevo sobre ${a.toLowerCase()}.`} Qualquer coisa, me avise.\n\nUm abraço!`;
        app.toast('Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.'); return; }
      if (!p) { j.querySelector('#gm-j-para').focus(); app.toast('Para quem vai?'); return; }
      const r = pararNaAprovacao(loja, loja.criar('/triagem-email', { modelo: 'Haiku' }), `Enviar e-mail: ${a || '(sem assunto)'}`, `Para: ${p}\nAssunto: ${a || '(sem assunto)'}\n\n${t.value.trim()}`);
      r.titulo = `Enviar: ${a || p}`.slice(0, 60); loja.aprovar(r.id); feitoPasso('pedir'); loja.avisar(); j.remove(); // o seu clique em Enviar já é o ok
      app.toast('Enviando. O e-mail sai agora.');
    });
  }

  // ---------------------------------------------------------------- desenhar e os cliques
  const tudo = () => { lado(); if (aberto) leitura(); else lista(); };
  tudo();
  const acao = (m, a) => {
    if (a === 'arquivar') { m.arquivado = true; return 'Arquivado. Continua em Todos os e-mails.'; }
    if (a === 'lido') { m.lido = !m.lido; return null; }
    if (a === 'feito') { m.feito = !m.feito; return m.feito ? 'Marcado como feito.' : 'De volta à caixa.'; }
    if (a === 'adiar') { m.adiado = 'amanhã, 08:00'; return 'Adiado para amanhã, 08:00. Está em Adiados.'; }
    if (a === 'tarefa') { const txt = `Responder: ${m.assunto}`; if (loja.tarefas.some((t) => t.txt === txt)) return 'Essa tarefa já existe na <a href="#/agenda/tarefas">Agenda</a>.';
      loja.tarefas.push({ id: Math.max(...loja.tarefas.map((t) => t.id)) + 1, txt, quando: 'depois', feita: false, dominio: m.dominio, origem: 'email' }); return 'Tarefa criada na <a href="#/agenda/tarefas">Agenda</a>.'; }
    return null;
  };
  el.addEventListener('click', (e) => {
    const alvo = (s) => e.target.closest(s);
    let x;
    if (alvo('#gm-menu')) { if (estreito()) raiz.classList.toggle('gav'); else { S.lado = !S.lado; raiz.classList.toggle('sem-lado', !S.lado); } return; }
    if (alvo('#gm-veu')) { raiz.classList.remove('gav'); return; }
    if (alvo('#gm-escrever')) { raiz.classList.remove('gav'); escrever(); return; }
    if (alvo('#gm-triar')) { const r = loja.criar('/triagem-email', { modelo: 'Haiku' }); app.toast('O Claude está triando a caixa. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id); return; }
    if ((x = alvo('[data-pasta]'))) { e.preventDefault(); S.pasta = x.dataset.pasta; S.sel.clear(); raiz.classList.remove('gav'); if (aberto) app.ir('email'); else tudo(); return; }
    if ((x = alvo('[data-aba]'))) { S.aba = x.dataset.aba; S.sel.clear(); lista(); return; }
    if ((x = alvo('[data-estrela]'))) { e.preventDefault(); e.stopPropagation(); const m = emails.find((y) => y.id === x.dataset.estrela); m.estrela = !m.estrela; tudo(); return; }
    if ((x = alvo('.gm-linha .gm-chk'))) { e.stopPropagation(); if (e.target.tagName !== 'INPUT') e.preventDefault(); return; }
    if ((x = alvo('[data-um]'))) { e.preventDefault(); e.stopPropagation(); const m = emails.find((y) => y.id === x.dataset.id), t = acao(m, x.dataset.um); if (t) app.toast(t); loja.avisar(); tudo(); return; }
    if ((x = alvo('[data-lote]'))) { const n = S.sel.size, sel = [...S.sel].map((id) => emails.find((y) => y.id === id)).filter(Boolean);
      if (x.dataset.lote === 'lido') sel.forEach((m) => { m.lido = true; }); // em lote, marca todos como lidos (na linha, o mesmo botão alterna)
      else for (const m of sel) acao(m, x.dataset.lote); S.sel.clear(); loja.avisar(); tudo();
      app.toast(`${n} e-mail${n === 1 ? '' : 's'}: ${{ arquivar: 'arquivados', lido: 'marcados como lidos', feito: 'marcados como feitos', adiar: 'adiados para amanhã' }[x.dataset.lote]}.`); return; }
    if (alvo('#gm-atualizar')) { app.toast('Caixa atualizada. Nada novo desde as 08:30.'); return; }
    if (!aberto) return;
    const m = aberto;
    const v = alvo('#cv-var button'); if (v) { variante = v.dataset.v; resposta(); if (variante !== 'original') app.toast(`Reescrito pelo Claude: ${variante === 'curto' ? 'mais curta' : 'mais formal'}`); return; }
    const d = alvo('[data-dec]'); if (d) { const dec = m.decisoes?.[+d.dataset.dec]; m.rascunho = dec?.rascunho || rascunhoPadrao(m); variante = 'original'; app.toast('Rascunho escrito pelo Claude. Revise antes de enviar.'); resposta(); return; }
    if (alvo('#cv-regra')) {
      const mn = app.menu(alvo('#cv-regra'), `<h4>E-mails de ${esc(m.de)} vão para</h4>` + GRUPOS.map((gg) => `<button data-novo="${gg.id}">${svg(gg.id === m.grupo ? 'check' : gg.ic)}${gg.nome}</button>`).join(''));
      mn?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-novo]'); if (!b || b.dataset.novo === m.grupo) return; const novo = grupoDe(b.dataset.novo);
        loja.criar(`Aprender: e-mails de ${m.de} são “${novo.nome}”`, { modelo: 'Haiku' }); emails.filter((y) => y.end === m.end).forEach((y) => (y.grupo = novo.id));
        app.toast('O Claude vai lembrar disso na próxima triagem.'); S.aba = novo.id; app.ir('email'); });
      return;
    }
    const a = alvo('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'enviar') {
      const texto = $('#cv-rasc').innerText.trim(); if (!texto) { $('#cv-rasc').focus(); app.toast('Escreva a resposta antes de enviar.'); return; }
      const r = pararNaAprovacao(loja, loja.criar('/triagem-email', { modelo: 'Haiku' }), `Enviar e-mail: ${m.assunto}`, texto);
      r.titulo = `Responder: ${m.assunto}`.slice(0, 60); m.exec = r.id; m.rascunho = texto; respondendo = false;
      loja.aprovar(r.id); feitoPasso('pedir'); loja.avisar(); app.toast('Enviando. O e-mail sai agora.'); resposta(); // o seu clique em Enviar já é o ok
    } else if (a === 'aprovar') { loja.aprovar(m.exec); feitoPasso('aprovar'); app.toast('Aprovado. O Claude está enviando.'); }
    else if (a === 'recusar') { loja.recusar(m.exec); app.toast('Recusado. Nada foi enviado.'); }
    else if (a === 'responder') { respondendo = true; resposta(); $('#cv-rasc')?.focus(); $('#cv-resp')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    else if (a === 'redigir') { m.rascunho = rascunhoPadrao(m); variante = 'original'; app.toast('Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.'); resposta(); }
    else if (a === 'encaminhar') escrever({ assunto: `Enc: ${m.assunto}`, corpo: `\n\n---------- Mensagem encaminhada ----------\nDe: ${m.de} <${m.end}>\nAssunto: ${m.assunto}\n\n${(m.corpo || corpoPadrao(m)).join('\n\n')}` });
    else if (a === 'naolido') { m.lido = false; app.toast('Marcado como não lido.'); app.ir('email'); }
    else if (a === 'guardar') { const r = loja.criar(`Guardar na memória o resumo de “${m.assunto}”`, { modelo: 'Haiku' }); app.toast(`O Claude está guardando. <a href="#/entregas/${r.id}">Acompanhar</a>`); }
    else if (a === 'descadastrar') { const r = loja.criar(`Cancelar a inscrição da newsletter ${m.de}`, { modelo: 'Haiku' }); app.toast('Pedido enviado. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id); }
    else { const t = acao(m, a); if (t) app.toast(t); loja.avisar(); if (['arquivar', 'feito', 'adiar'].includes(a) && (m.arquivado || m.feito || m.adiado)) app.ir('email'); else leitura(); }
  });
  el.addEventListener('change', (e) => {
    const s = e.target.closest('[data-sel]');
    if (s) { s.checked ? S.sel.add(s.dataset.sel) : S.sel.delete(s.dataset.sel); lista(); return; }
    if (e.target.id === 'gm-todos') { const [, , , f] = pastaDe(S.pasta); const q = S.q.toLowerCase(), vis = emails.filter((m) => f(m) && noDominio(loja, m) && (S.pasta !== 'entrada' || S.q || m.grupo === S.aba) && (!q || `${m.de} ${m.end} ${m.assunto} ${m.trecho}`.toLowerCase().includes(q)));
      if (e.target.checked) vis.forEach((m) => S.sel.add(m.id)); else S.sel.clear(); lista(); }
  });
  el.addEventListener('input', (e) => {
    if (e.target.id !== 'gm-q') return;
    S.q = e.target.value.trim();
    if (aberto) { if (S.q) app.ir('email'); return; }
    const pos = e.target.selectionStart; lista(); const n = $('#gm-q'); n.focus(); n.setSelectionRange(pos, pos);
  });
  let sinal = aberto ? estadoExec(loja, aberto.exec) : '';
  const parar = [loja.em('muda', () => { if (aberto) { const s = estadoExec(loja, aberto.exec); if (s !== sinal) { sinal = s; resposta(); } } lado(); }),
    loja.em('lente', () => tudo())];
  return () => { ro.disconnect(); parar.forEach((f) => f()); setTimeout(() => { if (!location.hash.startsWith('#/email')) document.querySelector('.gm-janela')?.remove(); }, 0); }; // a janela de escrever acompanha você dentro do E-mail e some ao sair dele
}

// ====================================================================================================== rotas e tours
// A coluna das pastas continua no HTML quando está recolhida (no computador) ou fora da tela (a gaveta fechada, no celular):
// o seletor das regiões dela só casa com a coluna à vista, para o tour não iluminar o que não aparece.
const naColuna = (nome) => `${matchMedia('(max-width: 760px)').matches ? '.gm-app.gav' : '.gm-app:not(.sem-lado)'} [data-tour="email.${nome}"]`;
const R = {
  // ---- a coluna da esquerda
  escrever: { get sel() { return naColuna('escrever'); }, titulo: 'Escrever', tipo: ['A', 'B'], voce: 'Clica para abrir a janela "Nova mensagem", que flutua no canto de baixo, à direita. Preencha **Para**, **Assunto** e o texto. Na janela: o `−` minimiza (fica só a barra do título; clique de novo no `−` para abrir), o `×` fecha e descarta o que estava escrito, sem perguntar; **Pedir ao Claude** transforma em rascunho o que você escreveu no texto (ou só o assunto); **Enviar** manda na hora (sem "Para", ele pergunta para quem vai). Só existe uma janela por vez, e ela se fecha, descartando o texto, quando você abre um e-mail ou vai para outra tela.', claude: 'Escreve o rascunho quando você pede e envia pelo conector de e-mail quando você clica em Enviar. O seu clique já é o ok: não passa por Aprovações.', como: 'o envio vira uma execução do Claude Code (modelo Haiku); o resultado chega em Entregas', experimente: 'Abra a janela, escreva um assunto e clique em "Pedir ao Claude".' },
  caixas: { get sel() { return naColuna('caixas'); }, titulo: 'As pastas', tipo: ['A', 'C'], voce: 'Clica para trocar de pasta: **Caixa de entrada** (o que está na caixa e não foi adiado), **Com estrela**, **Adiados**, **Rascunhos do Claude** (os e-mails da caixa que já têm resposta escrita), **Enviados** e **Todos os e-mails** (inclui os arquivados e os feitos). O número ao lado: na Caixa de entrada são os não lidos; em Com estrela, Adiados e Rascunhos, quantos há; Enviados e Todos não têm número. Trocar de pasta limpa a seleção; com um e-mail aberto, leva de volta à lista.', claude: 'Na triagem, deixa as respostas prontas, que aparecem em "Rascunhos do Claude".', experimente: 'Clique em "Rascunhos do Claude".' },
  marcadores: { get sel() { return naColuna('marcadores'); }, titulo: 'Marcadores: os domínios', tipo: ['A', 'C'], voce: 'Clica num marcador para ver só os e-mails daquele domínio da sua vida; clica nele de novo para tirar o filtro. O filtro se soma à pasta, à aba e à busca, e vale só nesta tela: sair do E-mail limpa. O número é quantos e-mails daquele domínio estão na caixa. A etiqueta colorida de domínio em cada linha faz o mesmo.', claude: 'Na triagem, marca cada e-mail com um domínio.', como: 'o filtro não fica guardado: some ao trocar de tela ou recarregar' },
  // ---- a barra de cima
  menu: { sel: '[data-tour="email.menu"]', titulo: 'Mostrar ou esconder as pastas', tipo: ['A'], voce: 'Clica para recolher a coluna das pastas e dar a largura toda para a lista; clica de novo para mostrar. No celular, o mesmo botão abre a coluna (Escrever, pastas e marcadores) como uma gaveta por cima da lista: toque na parte escura para fechar.', claude: 'Nada: é só o front.', como: 'vale enquanto a página está aberta; recarregar traz a coluna de volta' },
  busca: { sel: '[data-tour="email.busca"]', titulo: 'Pesquisar', tipo: ['A'], voce: 'Digita e a lista filtra na hora, sem apertar Enter: procura no nome e no endereço do remetente, no assunto e no trecho, dentro da pasta em que você está. Durante a busca as abas somem e aparece "Resultados para …". Apague o texto para voltar. Com um e-mail aberto, digitar aqui volta para a lista já filtrada.', claude: 'Nada: a busca é do front, sem IA.', experimente: 'Digite "reunião".' },
  rodar: { sel: '[data-tour="email.rodar"]', titulo: 'Triar agora', tipo: ['B'], voce: 'Clica para rodar a triagem fora do horário da rotina. O LifeOS abre a entrega desse pedido para você acompanhar.', claude: 'Roda a mesma skill da rotina das 08:30: lê a caixa pelo conector, classifica cada e-mail e escreve os rascunhos. Como o pedido é seu, não para em Aprovações. O resultado chega em Entregas.', como: '`claude -p "/triagem-email" --model haiku`' },
  // ---- a lista
  barra: { sel: '[data-tour="email.lista-barra"]', titulo: 'Selecionar tudo e agir em lote', tipo: ['A'], voce: 'Marca a caixinha para selecionar todos os e-mails da lista (numa busca, só os resultados); desmarca para limpar a seleção. Com um ou mais selecionados aparecem aqui a contagem ("3 selecionados") e quatro botões que valem para todos de uma vez: **Arquivar**, **Marcar como lido**, **Feito** (sai da caixa) e **Adiar para amanhã, 08:00**. Depois da ação a seleção é limpa.', claude: 'Nada: é só o front.', experimente: 'Marque a caixinha e veja os botões aparecerem.' },
  atualizar: { sel: '[data-tour="email.atualizar"]', titulo: 'Atualizar', tipo: ['A'], voce: 'Clica para conferir se chegou algo novo. O botão dá lugar às ações em lote enquanto houver e-mails selecionados.', claude: 'Nada: atualizar não roda a triagem. Para isso, use "Triar agora".' },
  pag: { sel: '[data-tour="email.pag"]', titulo: 'Quantos e-mails', tipo: ['A'], voce: 'Lê quantos e-mails a lista mostra ("1–3 de 3"). As setas "Mais novos" e "Mais antigos" ficam apagadas: a lista vem inteira, numa página só. No celular este contador não aparece.', claude: 'Nada: é só o front.' },
  abas: { sel: '[data-tour="email.grupos"]', titulo: 'As abas da triagem', tipo: ['A', 'C'], voce: 'Clica numa aba para ver um grupo por vez: **Precisa de você**, **Pessoal**, **Trabalho**, **Finanças** e **Newsletters**. Cada aba mostra quantos não lidos tem ("3 novos") ou, sem novos, o total. As abas só existem na Caixa de entrada e somem durante uma busca. Trocar de aba limpa a seleção.', claude: 'Decide a aba de cada e-mail pelas regras de `email/CLAUDE.md` e pelo que aprendeu com as suas correções (o botão de etiqueta, com um e-mail aberto).', experimente: 'Clique em Trabalho.' },
  tituloPasta: { sel: '[data-tour="email.titulo-pasta"]', titulo: 'A pasta ou a busca', tipo: ['A'], voce: 'Fora da Caixa de entrada, ou durante uma busca, as abas dão lugar ao nome da pasta ou a "Resultados para …".', claude: 'Nada: é só o front.' },
  aviso: { sel: '[data-tour="email.aviso"]', titulo: 'O que a triagem deixou pronto', tipo: ['C'], voce: 'Lê o que a triagem da manhã fez: quando rodou, quantos e-mails leu, quantos rascunhos escreveu, quantos deixou aqui e se há um envio esperando o seu ok. Clique em "Ler a entrega" para abrir o resultado completo em Entregas. O aviso aparece só na aba "Precisa de você".', claude: 'Triou sozinho, na rotina `/triagem-email` (08:30, dias úteis). Se preparou um envio por conta própria, parou e espera a sua aprovação.' },
  lista: { sel: '[data-tour="email.lista"]', titulo: 'A caixa', tipo: ['A', 'C'], voce: 'Clica numa linha para abrir o e-mail. Não lido fica em negrito; ao abrir, vira lido. Cada linha traz a caixinha de seleção, a estrela, o remetente, o assunto com o trecho, as etiquetas, um clipe quando há anexo e a hora. Sem nada para mostrar, a lista avisa ("Nada aqui. Bom trabalho!", "Nada nesta pasta." ou "Nenhum e-mail com isso."). Em Enviados as linhas mostram "Para: …" e não têm seleção nem estrela. No celular cada linha vira três: remetente e hora, assunto e trecho, etiquetas.', claude: 'Classificou cada e-mail na triagem e escreveu as etiquetas.', experimente: 'Clique na primeira linha.' },
  linhaSel: { sel: '[data-tour="email.lista"] label.gm-chk', titulo: 'Selecionar um e-mail', tipo: ['A'], voce: 'Marca a caixinha da linha para selecionar sem abrir o e-mail; marque quantas quiser. As ações em lote aparecem na barra de cima. No celular a caixinha da linha não aparece: use a da barra para selecionar todos.', claude: 'Nada: é só o front.' },
  linhaEstrela: { sel: '[data-tour="email.lista"] button.gm-est', titulo: 'A estrela', tipo: ['A'], voce: 'Clica na estrela para guardar o e-mail na pasta "Com estrela"; clica de novo para tirar. Não abre o e-mail.', claude: 'Nada: é só o front.' },
  linhaEtiquetas: { sel: '[data-tour="email.lista"] .gm-et', titulo: 'As etiquetas', tipo: ['A', 'C'], voce: 'Lê o estado da resposta: **rascunho pronto** (o Claude já escreveu), **envio espera o seu ok** (uma rotina preparou o envio e parou), **enviando** e **respondido**. A etiqueta colorida é o domínio: clicar nela filtra a lista por ele, como o marcador da coluna (clique de novo para tirar).', claude: 'Escreve as etiquetas na triagem; a do envio muda sozinha conforme ele anda.' },
  linhaRapidas: { sel: '[data-tour="email.lista"] .gm-linha[data-m] .gm-hora', titulo: 'A hora e as ações rápidas', tipo: ['A'], voce: 'Vê quando o e-mail chegou; se foi adiado, um relógio com o dia e a hora em que ele volta. Ao passar o mouse na linha, a hora dá lugar a quatro botões: **Arquivar**, **Marcar como lido**, **Adiar** (amanhã, 08:00) e **Virar tarefa na Agenda**. No celular esses botões não aparecem: abra o e-mail e use a barra de cima.', claude: 'Nada: é só o front.', experimente: 'Passe o mouse numa linha e clique no relógio.' },
  // ---- um e-mail aberto: a barra de cima
  vazio: { sel: '[data-tour="email.vazio"]', titulo: 'E-mail que não existe', tipo: ['A'], voce: 'Este endereço não é de nenhum e-mail. Clique em "Voltar para a caixa".', claude: 'Nada: é só o front.' },
  voltar: { sel: '[data-tour="email.voltar"]', titulo: 'Voltar para a caixa', tipo: ['A'], voce: 'Clica na seta para voltar à lista, na pasta e na aba em que você estava.', claude: 'Nada: é só o front.' },
  arquivar: { sel: '[data-tour="email.arquivar"]', titulo: 'Arquivar', tipo: ['A'], voce: 'Clica para tirar o e-mail da caixa sem apagar: ele continua em "Todos os e-mails". Você volta para a lista.', claude: 'Nada: é só o front. Ele também nunca apaga e-mail: no máximo arquiva.' },
  feito: { sel: '[data-tour="email.feito"]', titulo: 'Feito', tipo: ['A'], voce: 'Clica para marcar como feito: o e-mail sai da caixa (fica só em "Todos os e-mails") e você volta para a lista. Num e-mail já feito, o mesmo botão o devolve para a caixa.', claude: 'Nada: é só o front.' },
  naolido: { sel: '[data-tour="email.naolido"]', titulo: 'Marcar como não lido', tipo: ['A'], voce: 'Clica para o e-mail voltar a ficar em negrito na lista e contar de novo nos não lidos. Você volta para a lista.', claude: 'Nada: é só o front.' },
  adiar: { sel: '[data-tour="email.adiar"]', titulo: 'Adiar', tipo: ['A'], voce: 'Clica para adiar para amanhã, 08:00 (o horário é fixo). O e-mail sai da Caixa de entrada e fica na pasta "Adiados", com um relógio no lugar da hora.', claude: 'Nada: é só o front.' },
  tarefa: { sel: '[data-tour="email.tarefa"]', titulo: 'Virar tarefa', tipo: ['A'], voce: 'Clica para criar a tarefa "Responder: (assunto)" na Agenda, sem data e com o domínio do e-mail. O aviso traz o link para a Agenda. Se a tarefa já existe, ele só avisa.', claude: 'Nada: a tarefa é criada direto, sem IA.' },
  regra: { sel: '[data-tour="email.regra"]', titulo: 'Ensinar uma regra de triagem', tipo: ['B'], voce: 'Clica na etiqueta para abrir o menu "E-mails de (remetente) vão para", com os cinco grupos; o atual vem com ✓. Escolher outro muda na hora todos os e-mails desse endereço e leva você à lista, já na aba nova. Clicar fora fecha o menu sem mudar nada.', claude: 'Recebe o pedido "Aprender: e-mails de … são …" e passa a usar a regra nas próximas triagens.', como: 'vira uma execução do Claude Code (modelo Haiku); o resultado chega em Entregas' },
  lerPag: { sel: '[data-tour="email.ler-pag"]', titulo: 'Anterior e próximo', tipo: ['A'], voce: 'Vê a posição deste e-mail na caixa ("2 de 40") e usa as setas para ir ao mais novo ou ao mais antigo sem voltar à lista. A conta é da Caixa de entrada inteira, sem considerar aba, marcador nem busca. No celular não aparece.', claude: 'Nada: é só o front.' },
  // ---- um e-mail aberto: a mensagem
  assunto: { sel: '[data-tour="email.assunto"]', titulo: 'O assunto e as etiquetas', tipo: ['A', 'C'], voce: 'Lê o assunto e, ao lado, o grupo da triagem, o estado da resposta e o domínio. Clicar na etiqueta do domínio liga o filtro daquele marcador.', claude: 'Escolheu o grupo e o domínio na triagem.' },
  resumo: { sel: '[data-tour="email.resumo"]', titulo: 'Resumo do Claude', tipo: ['C'], voce: 'Lê em uma linha o que o e-mail pede e o que mais importa, antes de ler a mensagem inteira.', claude: 'Escreveu o resumo na triagem. Quando não há resumo, aparece o começo do e-mail.' },
  remetente: { sel: '[data-tour="email.remetente"]', titulo: 'Quem mandou', tipo: ['A'], voce: 'Vê as iniciais, o nome e o endereço de quem mandou, para quem foi ("para mim") e quando chegou.', claude: 'Nada: é só o front.' },
  estrela: { sel: '[data-tour="email.estrela"]', titulo: 'A estrela', tipo: ['A'], voce: 'Clica para marcar ou tirar a estrela deste e-mail. Com estrela, ele aparece na pasta "Com estrela".', claude: 'Nada: é só o front.' },
  responder: { sel: '[data-tour="email.responder"]', titulo: 'Responder', tipo: ['A'], voce: 'Clica na seta para ir à resposta, embaixo. Se ainda não há rascunho, abre uma resposta em branco com o cursor pronto para digitar.', claude: 'Nada: é só o front.' },
  corpo: { sel: '[data-tour="email.corpo"]', titulo: 'A mensagem', tipo: ['A'], voce: 'Lê o e-mail como chegou.', claude: 'Nada: é o original, sem alteração.' },
  anexos: { sel: '[data-tour="email.anexos"]', titulo: 'Os anexos', tipo: ['A'], voce: 'Vê o nome e o tipo (PDF, JPG…) de cada arquivo que veio com o e-mail.', claude: 'Nada: é só o front.' },
  ligacoes: { sel: '[data-tour="email.ligacoes"]', titulo: 'O que este e-mail liga', tipo: ['A'], voce: 'Clica num link para ir ao que tem a ver com este e-mail em outra tela do LifeOS: uma entrega, um compromisso ou uma tarefa da Agenda.', claude: 'Nada ao clicar: são atalhos para outras telas.' },
  // ---- um e-mail aberto: a resposta (muda conforme o e-mail)
  resp: { sel: '[data-tour="email.resposta"]', titulo: 'A resposta', tipo: ['B', 'C'], voce: 'Esta área muda conforme o e-mail. Com rascunho do Claude: a resposta vem pronta para editar e enviar. Sem rascunho: Responder, Encaminhar e as decisões que ele sugere. Newsletter: só guardar o resumo ou cancelar a inscrição. Envio que uma rotina preparou: espera você aprovar ou recusar. Depois de enviar: "Enviando…" e "Enviado", com o link da entrega.', claude: 'Escreveu o rascunho no seu tom, na triagem. Quando você clica em Enviar, ele envia na hora. Quando é ele que quer enviar (numa rotina), para e espera o seu ok.', como: 'enviar pelo conector: direto quando você clica; com aprovação quando parte de uma rotina' },
  rascunho: { sel: '[data-tour="email.rascunho"]', titulo: 'O texto da resposta', tipo: ['A'], voce: 'Clica no texto e edita à vontade antes de enviar. Vazio, ele mostra "Escreva a resposta, ou peça ao Claude". Escolha a variante antes de editar: trocar de variante refaz o texto e descarta o que você mudou.', claude: 'Escreveu a primeira versão no seu tom (por isso o aviso "o Claude escreveu no seu tom" no título).' },
  enviar: { sel: '[data-tour="email.enviar"]', titulo: 'Enviar', tipo: ['B'], voce: 'Clica em Enviar: o seu clique já é o ok, e o e-mail sai na hora, sem passar por Aprovações. A resposta vira "Enviando…" e depois "Enviado", com o link da entrega; na lista, a etiqueta vira "respondido". Com o texto vazio, ele pede para escrever antes.', claude: 'Envia pelo conector de e-mail, com o texto exatamente como está na caixa.', como: 'vira uma execução do Claude Code (modelo Haiku) que chama o conector; o resultado chega em Entregas' },
  variantes: { sel: '[data-tour="email.variantes"]', titulo: 'Original, mais curta, mais formal', tipo: ['B'], voce: 'Clica numa das três para trocar o texto da resposta na hora: **Original**, **Mais curta** ou **Mais formal**. Dá para ir e voltar; a que sai é a que está na tela quando você clica em Enviar.', claude: 'Reescreve a resposta mais curta ou mais formal.', experimente: 'Clique em "Mais curta".' },
  pedir: { sel: '[data-tour="email.pedir"]', titulo: 'Pedir ao Claude', tipo: ['B'], voce: 'Numa resposta que você abriu em branco, clica para o Claude escrever um rascunho. Depois disso aparecem as três variantes no lugar deste botão.', claude: 'Escreve um rascunho de resposta no seu tom para você revisar.' },
  revisar: { sel: '[data-tour="email.revisar"]', titulo: 'Revisar em Aprovações', tipo: ['C'], voce: 'Clica para abrir este mesmo envio na tela de Aprovações, com os detalhes do que a rotina fez até parar.', claude: 'Preparou o envio numa rotina e parou antes de agir fora do LifeOS. Nada saiu ainda.' },
  recusar: { sel: '[data-tour="email.recusar"]', titulo: 'Recusar', tipo: ['A', 'C'], voce: 'Clica para recusar o envio que a rotina preparou: nada é enviado. O rascunho continua aqui, com o aviso de que você recusou, e você pode editar e enviar por conta própria.', claude: 'Cancela o envio: a execução termina sem enviar nada.' },
  aprovar: { sel: '[data-tour="email.aprovar"]', titulo: 'Aprovar e enviar', tipo: ['A', 'C'], voce: 'Clica para liberar o envio que a rotina preparou. A resposta vira "Enviando…" e depois "Enviado", com o link da entrega. É o mesmo ok que você daria na tela de Aprovações.', claude: 'Estava parado esperando; com o seu ok, envia pelo conector.' },
  guardar: { sel: '[data-tour="email.guardar"]', titulo: 'Guardar o resumo na memória', tipo: ['B'], voce: 'Clica para pedir que o resumo desta newsletter vire uma nota na Memória. O aviso traz o link para acompanhar o pedido.', claude: 'Não responde newsletters: só resume. Com o seu pedido, guarda o resumo na memória e avisa em Entregas.' },
  descadastrar: { sel: '[data-tour="email.descadastrar"]', titulo: 'Cancelar a inscrição', tipo: ['B'], voce: 'Clica para pedir o cancelamento da inscrição desta newsletter. O LifeOS abre a entrega do pedido para você acompanhar.', claude: 'Cuida do cancelamento e avisa em Entregas quando terminar.' },
  respResponder: { sel: '[data-tour="email.resp-responder"]', titulo: 'Responder do zero', tipo: ['A'], voce: 'Neste e-mail o Claude não escreveu resposta (o texto ao lado diz por quê). Clique em Responder para abrir uma resposta em branco, com "Enviar" e "Pedir ao Claude".', claude: 'Nada até você pedir.' },
  encaminhar: { sel: '[data-tour="email.encaminhar"]', titulo: 'Encaminhar', tipo: ['A'], voce: 'Clica para abrir a janela "Nova mensagem" já com o assunto "Enc: …" e o e-mail original citado no texto. Falta só preencher o "Para" e enviar.', claude: 'Nada até você clicar em Enviar ou em Pedir ao Claude na janela.' },
  decisao: { sel: '[data-tour="email.decisao"]', titulo: 'As decisões sugeridas', tipo: ['B'], voce: 'Quando a resposta depende de uma escolha sua, cada botão é um caminho. Clique em um e o rascunho daquele caminho aparece na caixa de resposta, para você revisar e enviar.', claude: 'Não respondeu sozinho porque a decisão é sua. Com o clique, escreve o rascunho do caminho escolhido.' },
};
const R_LADO = [R.escrever, R.caixas, R.marcadores], R_TOPO = [R.menu, R.busca, R.rodar];
export const paginas = [
  { rota: 'email', area: 'email', titulo: null, render, classe: 'gm-larga',
    tour: { nome: 'E-mail', resumo: 'A sua caixa de entrada depois que o Claude passou por ela, no molde de sempre: pastas à esquerda, a caixa em abas no meio. Os que pedem resposta já têm rascunho. Quando você clica em Enviar, o e-mail sai na hora; só o que uma rotina quer enviar sozinha espera o seu ok.',
      regioes: [...R_LADO, ...R_TOPO, R.barra, R.atualizar, R.pag, R.abas, R.tituloPasta, R.aviso, R.lista, R.linhaSel, R.linhaEstrela, R.linhaEtiquetas, R.linhaRapidas] } },
  { rota: 'email/:id', area: 'email', titulo: (p) => [emails.find((m) => m.id === p.id)?.de || 'Conversa'], render, classe: 'gm-larga',
    tour: { nome: 'Um e-mail', resumo: 'Um e-mail aberto: em cima as ações (arquivar, feito, adiar, virar tarefa, ensinar uma regra), depois o resumo do Claude, a mensagem original e a resposta. Você edita e envia: o seu clique em Enviar já é o ok. Só o envio que uma rotina preparou sozinha espera a sua aprovação.',
      regioes: [R.vazio, R.voltar, R.arquivar, R.feito, R.naolido, R.adiar, R.tarefa, R.regra, R.lerPag, R.assunto, R.resumo, R.remetente, R.estrela, R.responder, R.corpo, R.anexos, R.ligacoes,
        R.resp, R.rascunho, R.enviar, R.variantes, R.pedir, R.revisar, R.recusar, R.aprovar, R.guardar, R.descadastrar, R.respResponder, R.encaminhar, R.decisao, ...R_LADO, ...R_TOPO] } },
];
