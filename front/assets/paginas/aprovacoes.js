// Aprovações: o que uma ROTINA automática (ou uma tarefa delegada) preparou e parou para você revisar antes de agir fora do LifeOS, no molde de
// Pull Requests — lista Pendentes/Resolvidas e a página de revisão de cada uma (conversa, o que vai acontecer, sua decisão).
// O que você mesmo pede ou clica vale na hora (o pedido já é o ok: a etapa passa direto); uma sugestão acionada na tela vira conversa no chat
// flutuante. A exceção é publicar um artefato por link, que sempre para, pela revisão de privacidade.
//
// Com a ponte, cada parada é uma aprovação de `GET /api/aprovacoes` (o `canUseTool` do Claude parou na ferramenta e
// espera): o rascunho é montado a partir da `entrada` da ferramenta, e a decisão é `POST /api/aprovacoes/:id`
// (`{ decisao, entradaEditada?, nota? }`). O modelo de cada uma está em `clientes/aprovacoes.js`.
import { REGRAS } from '../dados/agenda.js';
import { loja as lojaBase } from '../loja.js';
import { artefato } from '../dados/artefatos.js';
import * as AP from '../clientes/aprovacoes.js';
import { pedirAjuste } from '../clientes/entregas.js';

if (!document.querySelector('link[data-css="entregas"]')) {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assets/paginas/entregas.css'; l.dataset.css = 'entregas'; document.head.appendChild(l);
}

// Sem a ponte, conserto local de uma semente: a #1045 (/agendar dentista) nasce na loja com as etapas do fluxo genérico,
// sem a etapa de aprovação. Aqui ela ganha as etapas do /agendar. Se a loja for corrigida, isto não faz nada.
if (!AP.LIGADA) {
  const r = lojaBase.exec('1045'), f = lojaBase.FLUXOS['/agendar'];
  if (r && f && r.estado === 'aguardando' && !r.etapas.some((e) => e.aprova)) {
    r.etapas = f.etapas.map((e, k) => ({ ...e, estado: k < 2 ? 'feito' : k === 2 ? 'aguardando' : 'fila', t: k < 2 ? e.dur : 0, linhas: k <= 2 ? [...e.log] : [] }));
    Object.assign(r, { modelo: f.modelo, esforco: f.esforco, custoAlvo: f.custo });
  }
}

const SIT = { // ícone, cor, nome
  pendente: ['relc', 'feito', 'Aguardando você'], aprovado: ['okc', 'sucesso', 'Aprovada'], recusado: ['xc', 'perigo', 'Recusada'],
  cancelada: ['parc', 'neutro', 'Cancelada'], acaminho: ['giro', 'atencao', 'A caminho'], interrompida: ['parc', 'atencao', 'Interrompida: espera você'],
};
const escA = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const por = (raiz, sel, html) => { const n = raiz.querySelector(sel); if (n && n.__h !== html) { n.innerHTML = html; n.__h = html; } };
const semTecnico = (l) => !/^(\$|mcp__|cron|conector:)/.test(l);
const AJUSTES = new Map(); // execução → [{ txt, quando, exec (a execução nova) }]: os ajustes pedidos nesta sessão
const respostaTxt = (r) => { const a = r?.answers ?? r; return a && typeof a === 'object' ? Object.values(a).filter((v) => typeof v === 'string').join(' · ') : typeof a === 'string' ? a : ''; };

// ------------------------------------------------------------------ lista
function lista(el, app) {
  const { loja, svg, esc, ha } = app;
  let aba = 'pendentes', tipo = '', q = '';
  el.innerHTML = `
    <div class="titulo-pag hoje-topo"><div data-tour="aprov.titulo"><h1>Aprovações</h1><p class="suave">O que uma rotina automática (ou uma tarefa que você delegou) preparou e parou para você revisar. O que você mesmo pede ou clica vale na hora.</p></div></div>
    <div class="colunas">
      <div>
        <div class="filtros" data-tour="aprov.filtros">
          <label class="campo" data-tour="aprov.busca">${svg('search')}<input id="ap-q" placeholder="Filtrar aprovações" autocomplete="off"></label>
          <div class="seg" id="ap-tipo" data-tour="aprov.tipo"><button class="on" data-t="">Tudo</button><button data-t="enviar">${svg('mail')}Enviar</button><button data-t="pagar">${svg('wallet')}Pagar</button><button data-t="agendar">${svg('calendar')}Agendar</button><button data-t="publicar">${svg('globe')}Publicar</button></div>
        </div>
        <div class="caixa" data-tour="aprov.lista"><div class="caixa-cab hoje-cab" id="ap-cab" data-tour="aprov.abas"></div><div id="ap-lista"></div></div>
      </div>
      <aside class="lateral">
        <section data-tour="aprov.regra">
          <h3>${svg('shield')}A regra de ouro</h3>
          <p class="p suave">O Claude nunca age fora do LifeOS sem você. Ler e anotar é livre. Quando uma rotina automática (ou uma tarefa que você delegou) quer enviar, agendar ou pagar, ela para aqui; o que você mesmo pede ou clica já é o seu ok.</p>
          <ul class="aprov-regras">${REGRAS.map(([n, r, c]) => `<li><span>${esc(n)}</span><span class="rotulo ${c}">${esc(r)}</span></li>`).join('')}</ul>
          <a class="p" href="#/config">Mudar as permissões</a>
        </section>
        <section data-tour="aprov.caminho"><h3>A caminho</h3><ul class="mini-lista" id="ap-caminho"></ul></section>
        <section data-tour="aprov.numeros"><h3>Nos últimos 7 dias</h3><dl class="pares" id="ap-num"></dl></section>
      </aside>
    </div>`;

  const linha = (x) => {
    const [ic, cls] = SIT[x.sit] || SIT.pendente, a = x.desc, pend = x.sit === 'pendente' || x.sit === 'interrompida';
    const ok = x.tipo === 'pergunta' ? `<a class="btn p ok" href="#/${escA(AP.rotaDe(x))}">${svg('ajuda')}Responder</a>`
      : x.sit === 'interrompida' ? `<button class="btn p ok" data-a="rodar" data-k="${escA(x.chave)}">${svg('repetir')}Rodar de novo</button>`
      : `<button class="btn p ok" data-a="aprovar" data-k="${escA(x.chave)}">${svg('check')}Aprovar</button>`;
    return `<div class="item aprov-item">${svg(ic, 'st ' + cls)}
      <div class="corpo"><a class="tit" href="#/${escA(AP.rotaDe(x))}">${esc(x.acao)}</a>
        <div class="meta"><span class="rotulo ${a.cls}">${svg(a.ic)}${esc(a.acao)}</span><span>#${esc(x.exec)} · <b>${esc(x.fluxo)}</b> preparou ${ha(x.criada)}</span>
          <span>${esc(AP.gatilhoTxt(x.gatilho))}</span><span>${esc(a.conector)}</span>
          ${x.sit === 'interrompida' ? '<span class="rotulo atencao">a ponte reiniciou</span>' : ''}${!pend && x.editado ? '<span class="rotulo">você editou antes</span>' : ''}</div></div>
      <div class="fim">${pend
        ? `<button class="btn p" data-a="recusar" data-k="${escA(x.chave)}">Recusar</button>${ok}`
        : `<span>${x.sit === 'aprovado' ? (x.tipo === 'pergunta' ? 'você respondeu' : 'você aprovou') : 'você recusou'} ${x.decidida ? ha(x.decidida) : ''}</span>`}</div></div>`;
  };
  const desenhar = () => {
    const pend = AP.pendentes(), res = AP.resolvidas();
    por(el, '#ap-cab', `<button class="${aba === 'pendentes' ? 'on' : ''}" data-aba="pendentes">${svg('relc')}${pend.length} Pendentes</button>
      <button class="${aba === 'resolvidas' ? 'on' : ''}" data-aba="resolvidas">${svg('check')}${res.length} Resolvidas</button>`);
    const vis = (aba === 'pendentes' ? pend : res).filter((x) => (!tipo || x.desc.tipo === tipo)
      && (!q || `${x.acao} ${x.fluxo} ${x.exec} ${x.desc.conector}`.toLowerCase().includes(q)));
    por(el, '#ap-lista', vis.map(linha).join('') || (tipo || q
      ? `<div class="vazio">${svg('search')}<h3>Nenhuma aprovação</h3><p>Nada bate com esse filtro.</p></div>`
      : aba === 'pendentes'
        ? `<div class="vazio">${svg('okc', 'aprov-ok')}<h3>Nada esperando você</h3><p>O Claude não tem nenhuma ação parada. Quando uma rotina automática (ou uma tarefa que você delegou) precisar enviar, agendar ou pagar algo fora do LifeOS, ela para e avisa aqui. O que você mesmo pede ou clica vale na hora.</p><button class="btn" data-aba="resolvidas">Ver as resolvidas</button></div>`
        : `<div class="vazio">${svg('inbox')}<h3>Nenhuma decisão ainda</h3><p>O que você aprovar ou recusar fica guardado aqui.</p></div>`));
    por(el, '#ap-caminho', AP.aCaminho().map((r) => `<li>${app.st(r.estado)}<span><a href="#/atividade/${escA(r.id)}">${esc(AP.etapaAprov(r).aprova)}</a></span><small>#${esc(r.id)}</small></li>`).join('')
      || '<li class="suave p">Nenhuma execução em andamento vai pedir aprovação.</li>');
    const n = AP.numerosDaSemana();
    por(el, '#ap-num', `<dt>Aprovadas</dt><dd>${n.aprovadas}</dd><dt>Editadas antes de aprovar</dt><dd>${n.editadas}</dd><dt>Recusadas</dt><dd>${n.recusadas}</dd><dt>Tempo médio até decidir</dt><dd>${n.tempo}</dd>`);
  };
  desenhar();

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]'); if (b) { aba = b.dataset.aba; desenhar(); return; }
    const t = e.target.closest('#ap-tipo button'); if (t) { tipo = t.dataset.t; el.querySelectorAll('#ap-tipo button').forEach((x) => x.classList.toggle('on', x === t)); desenhar(); return; }
    const a = e.target.closest('button[data-a]'); if (!a) return;
    const x = AP.pendentes().find((y) => y.chave === a.dataset.k); if (!x) return;
    const alvo = esc(x.acao);
    if (a.dataset.a === 'aprovar') { const ed = AP.aprovar(x); app.toast(`Aprovado${ed ? ', com a sua edição' : ''}: ${alvo}. O Claude segue em <a href="#/atividade/${escA(x.exec)}">#${esc(x.exec)}</a>`); }
    else if (a.dataset.a === 'rodar') { const n = AP.rodarDeNovo(x); app.toast(`Rodando de novo com esta decisão: ${alvo}.${n ? ` <a href="#/entregas/${escA(n.id)}">acompanhar</a>` : ''}`); }
    else { AP.recusar(x); app.toast(`Recusado: ${alvo}. Nada foi feito.`); }
  });
  el.querySelector('#ap-q').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); desenhar(); });
  return loja.em('muda', desenhar);
}

// ------------------------------------------------------------------ uma aprovação (a revisão)
function revisao(el, app) {
  const { svg, esc, params } = app;
  const id = String(params.id);
  let parar = null, vivo = true;
  const naoHa = (r) => {
    el.innerHTML = `<div class="caixa" data-tour="rev.vazia"><div class="vazio">${svg('search')}<h3>Não há aprovação na execução #${esc(id)}</h3>
      <p>${r ? 'Esta execução não precisa agir fora do LifeOS, então não para para pedir o seu ok.' : 'Essa execução não existe.'}</p>
      <a class="btn" href="#/aprovacoes">Ver as aprovações</a></div></div>`;
  };
  const abrir = (item) => { if (!vivo) return; if (!item) { naoHa(lojaBase.exec(id)); return; } parar = montarRevisao(el, app, item); };
  const item = AP.itemDe(id);
  if (item && (item.r || !AP.LIGADA)) abrir(item);
  else if (AP.LIGADA) {
    el.innerHTML = `<div class="caixa"><div class="vazio">${svg('giro', 'gira')}<h3>Abrindo a aprovação…</h3></div></div>`;
    AP.buscar(id).then((x) => abrir(x || item));
  } else naoHa(null);
  return () => { vivo = false; parar?.(); };
}

function montarRevisao(el, app, inicial) {
  const { loja, svg, esc, ha } = app;
  const chave = inicial.ap ? inicial.ap.id : inicial.exec;
  const atual = () => AP.itemDe(chave) || inicial;
  let aba = 'conversa', editando = false, valores = { ...AP.valoresEditados(inicial.exec) };
  const escolhas = {}; // pergunta: índice → [rótulos]
  const x0 = inicial, a0 = x0.desc;
  const publicar = x0.tipo === 'publicar', pergunta = x0.tipo === 'pergunta';
  const slug = publicar ? (x0.entrada.slug || x0.r?.artId || '') : '';
  const notaDoArtefato = AP.LIGADA ? (slug ? `artefatos/${slug}/artefato.md` : 'artefatos') : artefato(x0.r?.artId)?.nota || 'artefatos';
  el.innerHTML = `
    <div class="titulo-pag hoje-topo" data-tour="rev.titulo"><h1><span id="ap-tit">${esc(x0.acao)}</span> <span class="n">#${esc(x0.exec)}</span></h1>
      <div class="acoes"><a class="btn" href="#/aprovacoes">${svg('arrowleft')}Todas</a></div></div>
    <div class="linha-flex quebra hoje-sub" data-tour="rev.estado"><span id="ap-estado"></span><span class="suave" id="ap-sub"></span></div>
    <nav class="abas internas" id="ap-abas" data-tour="rev.abas">
      <button class="on" data-aba="conversa">${svg('calchat')}Conversa</button>
      <button data-aba="efeito">${svg('olho')}O que vai acontecer</button>
      <a href="#/atividade/${escA(x0.exec)}">${svg('fluxo')}Pipeline e registros</a>
    </nav>
    <div class="colunas">
      <div>
        <div id="ap-conversa" class="pilha">
          <ol class="tempo hoje-tempo" id="ap-antes" data-tour="rev.conversa"></ol>
          <section class="caixa aprov-rasc" id="ap-rasc-caixa" data-tour="rev.rascunho">
            <div class="caixa-cab hoje-autor"><span class="avatar p claude">${svg('sparkle')}</span>${pergunta ? 'O Claude perguntou' : 'O Claude preparou'}<span class="rotulo ${a0.cls} direita">${svg(a0.ic)}${esc(a0.acao)}</span></div>
            <div class="caixa-corpo" id="ap-rasc-c"></div>
          </section>
          ${publicar || x0.r?.artId ? `<section class="caixa aprov-art" data-tour="rev.artefato"><div class="caixa-cab">${svg('olho')}O que quem tiver o link vai ver<a class="p direita" href="#/memoria/${escA(notaDoArtefato)}" style="font-weight:400">abrir o artefato</a></div>
            <div id="ap-previa"></div></section>` : ''}
          <ol class="tempo hoje-tempo" id="ap-depois" data-tour="rev.depois"></ol>
          <div id="ap-decisao" data-tour="rev.decisao"></div>
        </div>
        <div id="ap-efeito" class="pilha" hidden></div>
      </div>
      <aside class="lateral" data-tour="rev.lateral">
        <section data-tour="rev.exec"><h3>Execução</h3><div id="ap-exec"></div></section>
        <section data-tour="rev.permissao"><h3>Conector e permissão</h3><div id="ap-perm"></div>
          <p class="p suave" style="margin-top:8px">É por esta permissão que o Claude parou. Dá para mudar em <a href="#/config">Configurações</a>.</p></section>
        <section data-tour="rev.resto"><h3>Depois do seu ok</h3><ul class="mini-lista" id="ap-resto"></ul></section>
        <section data-tour="rev.porque"><h3>Por que ele parou</h3><p class="p suave" id="ap-porque"></p></section>
      </aside>
    </div>`;

  // ---- o rascunho, a partir da `entrada` da ferramenta
  const editaveis = (x) => !publicar && !pergunta && AP.camposDe(x.entrada).some((c) => !c.fixo);
  const valoresDe = (campos, v) => campos.map((c) => ({ ...c, valor: !c.fixo && Object.hasOwn(v, c.id) ? v[c.id] : c.valor }));
  const campoHtml = (c, editar) => {
    if (!editar || c.fixo) return c.grupo === 'lista' ? `<ul class="aprov-lista">${String(c.valor).split('\n').filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : esc(c.valor);
    const linhas = Math.min(14, Math.max(2, String(c.valor).split('\n').length + 1));
    return c.multi ? `<textarea class="entrada" data-campo="${escA(c.id)}" rows="${linhas}" aria-label="${escA(c.rotulo)}">${esc(c.valor)}</textarea>`
      : `<input class="entrada" data-campo="${escA(c.id)}" value="${escA(c.valor)}" aria-label="${escA(c.rotulo)}">`;
  };
  const rascunhoHtml = (x, editar, entrada, v) => {
    if (pergunta) return perguntaHtml(x);
    const cs = valoresDe(AP.camposDe(entrada, { fixo: publicar }), v);
    if (!cs.length) return `<p class="suave">${esc(x.acao)}</p>`;
    const env = cs.filter((c) => c.grupo === 'envelope'), dados = cs.filter((c) => c.grupo === 'dados' || c.grupo === 'pares' || c.grupo === 'lista'), corpo = cs.filter((c) => c.grupo === 'corpo');
    const dl = (lst, cls) => lst.length ? `<dl class="aprov-pares ${cls}">${lst.map((c) => `<dt>${esc(c.rotulo)}</dt><dd>${campoHtml(c, editar)}</dd>`).join('')}</dl>` : '';
    return dl(env, corpo.length || dados.length ? 'aprov-env' : '') + dl(dados, corpo.length ? 'aprov-env' : '')
      + corpo.map((c) => editar ? `<div class="aprov-corpo">${campoHtml(c, true)}</div>` : `<pre class="rascunho aprov-texto" ${c === corpo[0] ? 'id="ap-rasc"' : ''}>${esc(c.valor)}</pre>`).join('');
  };
  const perguntaHtml = (x) => {
    const qs = Array.isArray(x.entrada.questions) ? x.entrada.questions : [], pend = x.sit === 'pendente' || x.sit === 'interrompida';
    if (!qs.length) return `<p>${esc(x.acao)}</p>`;
    return qs.map((q, i) => `<div class="aprov-perg"><p>${q.header ? `<span class="rotulo">${esc(q.header)}</span> ` : ''}<b>${esc(q.question || '')}</b>${q.multiSelect ? ' <span class="suave p">(pode marcar mais de uma)</span>' : ''}</p>
      <div class="aprov-opcoes">${(q.options || []).map((o, j) => `<button class="btn p ${(escolhas[i] || []).includes(o.label) ? 'on' : ''}" data-op="${i}:${j}" ${pend ? '' : 'disabled'} title="${escA(o.description || '')}">${esc(o.label)}</button>`).join('')}</div>
      ${pend ? `<input class="entrada" data-outra="${i}" placeholder="Ou escreva a sua resposta" aria-label="Outra resposta">` : ''}</div>`).join('')
      + (!pend && x.resposta ? `<p class="p" style="margin-top:8px">${svg('check')} você respondeu: <b>${esc(respostaTxt(x.resposta))}</b></p>` : '');
  };

  const desenhar = () => {
    const x = atual(), r = x.r, a = x.desc, s = x.sit || 'aprovado', [ic, cls, nome0] = SIT[s] || SIT.aprovado, nome = pergunta && s === 'aprovado' ? 'Respondida' : nome0;
    const pendente = s === 'pendente' || s === 'interrompida', etapas = r?.etapas || [];
    const e = AP.etapaDa(x), idx = e ? etapas.indexOf(e) : etapas.length;
    por(el, '#ap-tit', esc(x.acao));
    por(el, '#ap-estado', `<span class="estado ${cls === 'neutro' ? '' : cls}">${svg(ic)}${nome}</span>`);
    por(el, '#ap-sub', `<b style="color:var(--fg)">Claude</b> ${pergunta ? 'perguntou numa rotina' : `quer ${esc(a.acao.toLowerCase())} pelo <b style="color:var(--fg)">${esc(a.conector)}</b>`} · preparado por <a href="#/atividade/${escA(x.exec)}">${esc(x.fluxo)}</a> ${ha(x.criada)}`);

    // conversa: antes do rascunho
    const g = x.gatilho;
    const antes = [`<li><span class="marca-t">${svg(g === 'rotina' ? 'clock' : g === 'tarefa' ? 'calcheck' : 'user')}</span>
      <div class="txt"><b>${g === 'rotina' ? 'Rotina agendada' : g === 'tarefa' ? 'Uma tarefa' : 'Você'}</b> ${g === 'rotina' || g === 'tarefa' ? 'disparou' : 'pediu'} <a href="#/atividade/${escA(x.exec)}">${esc(x.titulo)}</a> <span class="p fraco">· ${ha(r?.inicio || x.criada)}</span></div></li>`];
    etapas.slice(0, idx).filter((y) => y.estado === 'feito').forEach((y) => {
      const det = (y.linhas || []).filter(semTecnico).join(' · ');
      antes.push(`<li class="aprov-mini"><span class="marca-t">${svg('check')}</span><div class="txt"><b>Claude</b> · ${esc(y.nome)}${det ? `: <span>${esc(det.replace(/^\+ /, 'gravou '))}</span>` : ''}</div></li>`);
    });
    por(el, '#ap-antes', antes.join(''));

    // o rascunho: a versão que vale (a sua, se você editou); não é redesenhado enquanto você edita
    const editada = pendente ? AP.entradaEditada(x) : x.entradaEditada;
    if (!editando) {
      const mostrar = pendente ? x.entrada : (x.entradaEditada || x.entrada);
      por(el, '#ap-rasc-c', rascunhoHtml(x, false, mostrar, pendente ? valores : {})
        + ((pendente ? editada : x.editado) ? `<p class="p suave" style="margin-top:8px">${svg('pencil')} Você editou este texto. A diferença está em “O que vai acontecer”.</p>` : ''));
    }
    el.querySelector('#ap-rasc-caixa')?.classList.toggle('editando', editando);
    por(el, '#ap-previa', previaPublica(x, esc)); // a revisão de privacidade (some do ar depois da decisão)

    // conversa: depois do rascunho
    const depois = [];
    const nota = x.nota && !/^decisão tomada antes/.test(x.nota) ? x.nota : null;
    if (s === 'pendente') depois.push(`<li><span class="marca-t feito">${svg('relc')}</span><div class="txt"><b>Claude</b> parou aqui. <b>${esc(a.perm)}.</b> ${pergunta ? 'A rotina espera a sua resposta.' : 'Nada foi feito ainda.'}</div></li>`);
    if (s === 'interrompida' || (r?.estado === 'interrompida' && s === 'aprovado')) depois.push(`<li><span class="marca-t atencao">${svg('parc')}</span><div class="txt"><b>A ponte reiniciou</b> enquanto o Claude esperava. A espera não sobrevive ao processo: nada foi feito, e a sua decisão vale numa execução nova (“Rodar de novo com esta decisão”).</div></li>`);
    (AJUSTES.get(x.exec) || []).forEach((j) => depois.push(`<li><span class="marca-t">${svg('pencil')}</span><div class="txt"><b>você</b> pediu um ajuste: “${esc(j.txt)}” · o Claude está refazendo em <a href="#/entregas/${escA(j.exec.id)}">#${esc(j.exec.id)}</a> <span class="p fraco">· ${ha(j.quando)}</span></div></li>`));
    if (s === 'aprovado') {
      depois.push(`<li><span class="marca-t sucesso">${svg('check')}</span><div class="txt"><b>você</b> ${x.direto ? 'pediu: o seu pedido já é o ok, então a etapa seguiu sem passar por Aprovações' : pergunta ? `respondeu${x.resposta ? `: “${esc(respostaTxt(x.resposta))}”` : ''}` : `aprovou${x.editado ? ' depois de editar o texto' : ''}`}${nota ? ` · “${esc(nota)}”` : ''}${x.decidida ? ` <span class="p fraco">· ${ha(x.decidida)}</span>` : ''}</div></li>`);
      etapas.slice(idx + 1).filter((y) => y.estado !== 'fila').forEach((y) => {
        const det = (y.linhas || []).filter(semTecnico).join(' · ');
        depois.push(`<li class="aprov-mini"><span class="marca-t">${svg(y.estado === 'rodando' ? 'giro' : y.estado === 'erro' ? 'x' : 'check', y.estado === 'rodando' ? 'hoje-gira' : '')}</span><div class="txt"><b>Claude</b> · ${esc(y.nome)}${det ? `: <span>${esc(det.replace(/^\+ /, 'gravou '))}</span>` : ''}</div></li>`);
      });
      if (r?.estado === 'feito') depois.push(`<li><span class="marca-t sucesso">${svg('okc')}</span><div class="txt"><b>Execução concluída</b> · ${app.usd(r.custo || 0)} do limite semanal (estimativa) · <a href="#/atividade/${escA(x.exec)}">ver os registros</a></div></li>`);
    } else if (s === 'recusado') {
      depois.push(`<li><span class="marca-t perigo">${svg('x')}</span><div class="txt"><b>você</b> recusou${nota ? `: “${esc(nota)}”` : ''}. Nada saiu do LifeOS e a execução foi encerrada${x.decidida ? ` <span class="p fraco">· ${ha(x.decidida)}</span>` : ''}</div></li>`);
    } else if (s === 'cancelada') {
      depois.push(`<li><span class="marca-t">${svg('parc')}</span><div class="txt">A execução foi cancelada antes da sua decisão. Nada foi feito.</div></li>`);
    } else if (s === 'acaminho') {
      depois.push(`<li><span class="marca-t">${svg('giro', 'hoje-gira')}</span><div class="txt">O Claude ainda está preparando. Quando chegar nesta etapa, ele para e avisa.</div></li>`);
    }
    por(el, '#ap-depois', depois.join(''));

    // a decisão (não contém nada que mude com o tempo: o comentário não se perde)
    const verbo = s === 'interrompida' ? `${svg('repetir')}Rodar de novo com esta decisão` : pergunta ? `${svg('check')}Responder` : `${svg('check')}Aprovar e ${esc(a.verbo)}`;
    por(el, '#ap-decisao', pendente ? `
      <section class="caixa aprov-rev"><div class="caixa-cab hoje-autor"><span class="avatar p">${svg('user')}</span>Sua decisão</div>
        <div class="caixa-corpo">
          <textarea class="entrada" id="ap-coment" rows="2" placeholder="${pergunta ? 'Por que você não quer responder? (vai com “Recusar”)' : 'Diga ao Claude o que ajustar (“Pedir ajuste”) ou por que recusa (“Recusar”)'}"></textarea>
          <div class="aprov-botoes"><button class="btn perigo" data-a="recusar">${svg('x')}Recusar</button>${pergunta ? '' : `<button class="btn" data-a="ajuste">${svg('repetir')}Pedir ajuste</button>`}
            ${editaveis(x) ? `<button class="btn" data-a="editar">${svg('pencil')}Editar o texto</button>` : ''}<button class="btn ok" data-a="${s === 'interrompida' ? 'rodar' : pergunta ? 'responder' : 'aprovar'}">${verbo}</button></div>
          <p class="p suave">${s === 'interrompida' ? 'A ponte reiniciou enquanto esperava: “Rodar de novo” abre uma execução nova que, ao chegar aqui, segue com esta decisão (e o seu texto, se você editou). Recusar encerra sem fazer nada.'
            : pergunta ? 'Responder faz a rotina seguir de onde parou. Recusar encerra a execução sem fazer nada.' : 'Aprovar faz o Claude seguir de onde parou. Recusar encerra a execução sem fazer nada.'}</p>
        </div></section>`
      : s === 'aprovado' && r?.estado === 'interrompida' ? `<div class="aviso">${svg('okc', 'st sucesso')}<div><b>Aprovada por você.</b> <span class="suave">A ponte reiniciou antes de seguir.</span></div><div class="acoes"><button class="btn p ok" data-a="rodar">${svg('repetir')}Rodar de novo com esta decisão</button></div></div>`
      : s === 'aprovado' ? `<div class="aviso">${svg('okc', 'st sucesso')}<div><b>${x.direto ? 'O seu pedido já era o ok.' : pergunta ? 'Respondida por você.' : 'Aprovada por você.'}</b> <span class="suave">${r?.estado === 'feito' ? 'O Claude já terminou o que faltava.' : r?.estado === 'erro' ? 'Não deu para terminar: veja os registros.' : 'O Claude está terminando o que faltava.'}</span></div><div class="acoes"><a class="btn p" href="#/atividade/${escA(x.exec)}">Ver a execução</a></div></div>`
      : s === 'recusado' ? `<div class="aviso">${svg('xc', 'st perigo')}<div><b>Recusada por você.</b> <span class="suave">Nada foi feito fora do LifeOS.</span></div><div class="acoes"><button class="btn p" data-a="refazer">${svg('repetir')}Pedir de novo</button></div></div>`
      : '');

    // aba "o que vai acontecer"
    const resto = etapas.filter((y, k) => y !== e && (k > idx || ((y.estado === 'fila' || y.estado === 'rodando') && !(pendente && y.estado === 'rodando' && pergunta)))); // a etapa "Aguardar você" de uma pergunta é aberta no fim da lista
    const fora = resto.flatMap((y) => (y.log || y.linhas || []).filter((l) => !l.startsWith('+ ') && !l.startsWith('conector:')));
    const mem = [...new Set([...resto.flatMap((y) => (y.log || y.linhas || []).filter((l) => l.startsWith('+ ')).map((l) => l.slice(2))), ...(a.memoria || []), ...(AP.LIGADA && r?.entrega?.caminho ? [r.entrega.caminho] : [])])];
    const orig = AP.linhasDe(x.entrada), nova = editada ? AP.linhasDe(editada) : null;
    por(el, '#ap-efeito', `
      <section class="caixa"><div class="caixa-cab">${svg(a.ic)}${esc(a.acao)}: a prévia</div><div class="caixa-corpo">${rascunhoHtml(x, false, editada || x.entrada, {})}</div></section>
      ${nova ? `<div class="diff"><div class="cab">sua edição no texto</div>${orig.filter((l) => !nova.includes(l)).map((l) => `<div class="menos">- ${esc(l)}</div>`).join('')}${nova.filter((l) => !orig.includes(l)).map((l) => `<div class="mais">+ ${esc(l)}</div>`).join('')}</div>` : ''}
      <div class="diff"><div class="cab">fora do LifeOS · ${esc(a.conector)}</div>${fora.map((l) => `<div class="mais">+ ${esc(l)}</div>`).join('') || `<div class="mais">+ ${esc(x.acao)}</div>`}
        ${x.ferramenta ? `<div>  pela ferramenta ${esc(x.ferramenta)}</div>` : ''}
        <div class="cab">na memória</div>${mem.map((l) => `<div class="mais">+ ${esc(l)}</div>`).join('') || '<div>  nada</div>'}
        <div class="cab">não muda</div><div>  nenhum outro e-mail, evento ou pagamento</div><div>  nada é apagado</div></div>
      <p class="p suave">${pendente ? 'É isto, e só isto, que acontece se você aprovar.' : s === 'aprovado' ? 'Foi isto que aconteceu depois da sua aprovação.' : 'Nada disto aconteceu.'}</p>`);

    // lateral
    por(el, '#ap-exec', r ? `<div class="hoje-exec">${app.st(r.estado)}<div><a href="#/atividade/${escA(r.id)}">${esc(r.titulo)} #${esc(r.id)}</a>
        <div class="p suave">${esc(AP.gatilhoTxt(r.gatilho))}</div></div></div>
      <dl class="pares" style="margin-top:12px"><dt>Modelo</dt><dd><i class="bolinha ${escA((r.modelo || '').toLowerCase())}"></i> ${esc(r.modelo || '')}${r.esforco ? ` · ${esc(r.esforco)}` : ''}</dd><dt>Uso do plano até agora</dt><dd class="mono" title="uma estimativa, a partir do custo informado pelo Claude">${app.usd(r.custo || 0)}</dd><dt>Etapas</dt><dd>${etapas.filter((y) => y.estado === 'feito').length} de ${etapas.length}</dd></dl>`
      : `<p class="p suave">#${esc(x.exec)} · ${esc(AP.gatilhoTxt(x.gatilho))}</p>`);
    por(el, '#ap-perm', `<p>${svg(a.ic)} ${esc(a.conector)}</p><p style="margin-top:6px"><span class="rotulo feito">${esc(a.perm)}</span></p>${x.ferramenta ? `<p class="p suave mono" style="margin-top:6px;overflow-wrap:anywhere">${esc(x.ferramenta)}</p>` : ''}`);
    por(el, '#ap-resto', resto.map((y) => `<li>${app.st(y.estado)}<span>${esc(y.nome)}</span></li>`).join('') || '<li class="suave p">Nada: a execução termina.</li>');
    por(el, '#ap-porque', pergunta ? 'Numa rotina ninguém está no chat para responder, então a pergunta do Claude espera aqui. Nada segue sem a sua resposta.'
      : `Ler, pensar e escrever na memória o Claude faz sozinho. ${esc(a.acao)} mexe no mundo fora do LifeOS e não tem volta fácil, então a decisão é sua.`);
  };
  desenhar();

  const trocar = (qual) => {
    aba = qual;
    el.querySelectorAll('#ap-abas [data-aba]').forEach((b) => b.classList.toggle('on', b.dataset.aba === aba));
    el.querySelector('#ap-conversa').hidden = aba !== 'conversa'; el.querySelector('#ap-efeito').hidden = aba !== 'efeito';
  };
  const caixa = el.querySelector('#ap-rasc-caixa');
  // a edição: os campos ficam abertos até você clicar fora da caixa; cada mudança vale na hora
  caixa.addEventListener('input', (ev) => { const c = ev.target.closest('[data-campo]'); if (c) valores[c.dataset.campo] = c.value; });
  caixa.addEventListener('change', (ev) => {
    if (!ev.target.closest('[data-campo]')) return;
    // com o botão do mouse apertado, o aviso espera o clique: aparecer no meio dele roubaria o clique (o aviso cobre o "Aprovar")
    const avisar = () => { if (atual().sit === 'pendente' || atual().sit === 'interrompida') app.toast('Texto atualizado. É esta versão que vale se você aprovar.'); };
    if (AP.guardarEdicao(atual(), valores)) { if (apertado) document.addEventListener('click', () => setTimeout(avisar, 0), { once: true }); else avisar(); }
    desenhar();
  });
  // fechar a edição muda a altura da caixa: com o botão do mouse apertado (um clique em "Aprovar"), espera ele soltar,
  // senão o botão sai de baixo do cursor e o clique se perde
  let apertado = false;
  const aoApertar = () => { apertado = true; }, aoSoltar = () => { apertado = false; };
  document.addEventListener('pointerdown', aoApertar, true); document.addEventListener('pointerup', aoSoltar, true);
  const fecharEdicao = () => { if (!editando || caixa.contains(document.activeElement)) return; editando = false; el.querySelector('#ap-rasc-c').__h = null; desenhar(); };
  caixa.addEventListener('focusout', (ev) => {
    if (!editando || (ev.relatedTarget && caixa.contains(ev.relatedTarget))) return;
    if (apertado) document.addEventListener('click', () => setTimeout(fecharEdicao, 0), { once: true, capture: false });
    else fecharEdicao();
  });
  const comentario = () => el.querySelector('#ap-coment')?.value.trim() || '';
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('#ap-abas [data-aba]'); if (b) { trocar(b.dataset.aba); return; }
    const op = ev.target.closest('[data-op]');
    if (op) { // a pergunta de uma rotina: marcar a opção (várias, se a pergunta deixa)
      const [i, j] = op.dataset.op.split(':').map(Number), q = atual().entrada.questions?.[i], o = q?.options?.[j]; if (!o) return;
      const ja = escolhas[i] || [];
      escolhas[i] = q.multiSelect ? (ja.includes(o.label) ? ja.filter((l) => l !== o.label) : [...ja, o.label]) : [o.label];
      el.querySelector('#ap-rasc-c').__h = null; desenhar(); return;
    }
    const acao = ev.target.closest('[data-a]')?.dataset.a; if (!acao) return;
    const x = atual();
    if (acao === 'aprovar') {
      if (editando) { editando = false; AP.guardarEdicao(x, valores); }
      const ed = AP.aprovar(x);
      app.toast(ed ? 'Aprovado, com a sua edição. O Claude segue de onde parou.' : 'Aprovado. O Claude segue de onde parou.');
    } else if (acao === 'responder') {
      const qs = x.entrada.questions || [], answers = {};
      qs.forEach((q, i) => { const outra = el.querySelector(`[data-outra="${i}"]`)?.value.trim(); const v = outra || (escolhas[i] || []).join(', '); if (v) answers[q.question || `pergunta ${i + 1}`] = v; });
      if (Object.keys(answers).length < qs.length) { app.toast('Escolha uma opção (ou escreva a resposta) em cada pergunta.'); return; }
      AP.aprovar(x, { resposta: { answers } }); app.toast('Respondido. A rotina segue de onde parou.');
    } else if (acao === 'recusar') {
      const nota = comentario(); AP.recusar(x, nota ? { nota } : {});
      app.toast(nota ? 'Recusado, com a sua nota. Nada foi feito fora do LifeOS.' : 'Recusado. Nada foi feito fora do LifeOS.');
    } else if (acao === 'rodar') {
      if (editando) { editando = false; AP.guardarEdicao(x, valores); }
      const n = AP.rodarDeNovo(x, comentario() ? { nota: comentario() } : {}); app.toast('Rodando de novo com esta decisão. Aviso quando estiver pronto.'); if (n) app.ir('entregas/' + n.id);
    } else if (acao === 'editar') {
      trocar('conversa');
      editando = true; valores = { ...AP.valoresEditados(x.exec) };
      por(el, '#ap-rasc-c', rascunhoHtml(x, true, x.entrada, valores));
      caixa.classList.add('editando');
      (el.querySelector('#ap-rasc-c textarea[data-campo]') || el.querySelector('#ap-rasc-c [data-campo]'))?.focus();
    } else if (acao === 'ajuste') {
      const ta = el.querySelector('#ap-coment'), txt = ta.value.trim();
      if (!txt) { ta.focus(); app.toast('Escreva o que o Claude deve ajustar.'); return; }
      const r = x.r;
      const feito = (n) => { if (!n?.id) return; (AJUSTES.get(x.exec) || AJUSTES.set(x.exec, []).get(x.exec)).push({ txt, quando: Date.now(), exec: n }); ta.value = '';
        app.toast(`Ajuste pedido ao Claude · <a href="#/entregas/${escA(n.id)}">acompanhar</a>`); el.querySelector('#ap-depois').__h = null; desenhar(); };
      // a mesma skill de novo, com a mesma origem (o que veio de uma rotina para de novo aqui); a aprovação continua pendente
      if (r?.entrega) pedirAjuste(r, txt).then(feito, (err) => app.toast(`O ajuste não chegou ao Claude: ${esc(err?.message || 'a ponte recusou.')}`, 6000, { erro: true }));
      else feito(loja.criar(`${x.fluxo.startsWith('/') ? x.fluxo : x.titulo} ${txt}`, { modelo: r?.modelo, gatilho: x.gatilho, ...(r?.origem ? { origem: r.origem } : {}) }));
    } else if (acao === 'refazer') {
      const n = loja.reexecutar(x.exec); app.toast('Tentando de novo. Aviso quando o resultado estiver pronto.'); if (n) app.ir('entregas/' + n.id);
    }
  });
  const pararMuda = loja.em('muda', desenhar);
  return () => { pararMuda(); document.removeEventListener('pointerdown', aoApertar, true); document.removeEventListener('pointerup', aoSoltar, true); };
}

/**
 * A revisão de privacidade: a prévia **exata** do HTML que vai sair. Com a ponte, `iframe[data-art-previa]`, que o
 * módulo de artefatos monta da origem isolada (`GET /api/artefatos/previa/:id` → `/previa/aprovacao/<token>`); o token
 * só vale enquanto a aprovação espera, então, depois da decisão, fica o HTML como texto. Sem a ponte, o retrato do protótipo.
 */
function previaPublica(x, esc) {
  if (!AP.LIGADA) return `<iframe class="art-frame publico" data-art="${escA(x.r?.artId || '')}" data-publico="1" title="Prévia do que vai sair"></iframe>`;
  const html = typeof x.entrada.html === 'string' ? x.entrada.html : '';
  // sem o HTML na entrada (as publicações de exemplo da demonstração), a origem isolada não tem prévia a mostrar: 404
  if ((x.sit === 'pendente' || x.sit === 'interrompida') && x.ap && html.trim()) return `<iframe class="art-frame publico" data-art-previa="${escA(x.ap.id)}" title="Prévia do que vai sair"></iframe>`;
  const espera = x.sit === 'pendente' || x.sit === 'interrompida';
  return `<div class="caixa-corpo"><p class="p suave">${espera ? '' : 'A prévia só fica no ar enquanto a aprovação espera. '}${html ? 'Este é o HTML que foi revisado, como texto:' : 'Esta publicação não trouxe o HTML.'}</p>
    ${html ? `<pre class="rascunho aprov-html" id="ap-html">${esc(html)}</pre>` : ''}</div>`;
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'aprovacoes', area: 'aprovacoes', titulo: null, render: lista,
    tour: {
      nome: 'Aprovações',
      resumo: 'A fila do que uma rotina automática (ou uma tarefa que você delegou) preparou e parou para você revisar antes de agir fora do LifeOS: enviar, agendar, pagar. O que você mesmo pede ou clica vale na hora e não espera aqui; uma sugestão acionada na tela se resolve no chat flutuante. A única exceção é publicar um artefato por link, que sempre para. Abra quando o contador da aba acender.',
      regioes: [
        { sel: '#abas a[data-area="aprovacoes"]', titulo: 'A aba e o contador', tipo: ['A'], voce: 'Chega aqui pela aba Aprovações ou pelo atalho `g` e depois `p`. O número laranja é quantas execuções estão paradas esperando você.', claude: 'Nada: é contagem. Sobe quando uma rotina para e desce a cada decisão sua.' },
        { sel: '#btn-notif', titulo: 'O aviso de que algo parou', tipo: ['C'], voce: 'Quando uma rotina para, o sino ganha um aviso "Falta o seu ok: …". Clicar nele abre direto a revisão daquela aprovação.', claude: 'Publica primeiro o resultado em Entregas e só então avisa que falta o seu ok. Depois de aprovado e terminado, avisa de novo: "Feito: …".' },
        { sel: '[data-tour="aprov.titulo"]', titulo: 'O que cai aqui', tipo: ['C'], voce: 'Só revisa o que uma rotina automática, ou uma tarefa que você delegou, quer fazer fora do LifeOS. Um pedido seu pelo chat, enviar um e-mail que você escreveu, mostrar uma tarefa no Google ou aplicar uma sugestão pelo chat não ficam esperando na fila: o seu pedido já é o ok.', claude: 'Nas rotinas, prepara tudo, para e espera. Não envia, não paga e não marca nada antes da sua resposta. Num pedido seu, segue direto e registra que o pedido foi o ok.', como: 'a exceção é publicar um artefato por link: mesmo pedido por você, sempre para aqui, por causa da revisão de privacidade' },
        { sel: '[data-tour="aprov.busca"]', titulo: 'Filtrar pelo texto', tipo: ['A'], voce: 'Digita e a lista filtra na hora pelo que o Claude quer fazer, pela skill, pelo número da execução ou pelo conector.', claude: 'Nada: é um filtro.' },
        { sel: '[data-tour="aprov.tipo"]', titulo: 'Tipo de ação', tipo: ['A'], voce: 'Mostra só um tipo: Enviar, Pagar (inclui comprar), Agendar (criar eventos) ou Publicar (um artefato por link). "Tudo" tira o filtro. Vale para Pendentes e para Resolvidas.', claude: 'Nada: é um filtro.', como: 'no celular esta faixa rola para o lado' },
        { sel: '[data-tour="aprov.abas"]', titulo: 'Pendentes e Resolvidas', tipo: ['A'], voce: 'Troca entre a fila do que espera você e o histórico das suas decisões. O número em cada uma é o total, sem os filtros.', claude: 'Nada: são duas vistas da mesma lista.', experimente: 'Clique em "Resolvidas".' },
        { sel: '[data-tour="aprov.lista"]', titulo: 'A fila e o histórico', tipo: ['B', 'C'], voce: 'Em Pendentes, lê o que o Claude quer fazer e decide. Em Resolvidas, vê o que você aprovou ou recusou, da decisão mais recente para a mais antiga, com "você editou antes" quando mudou o texto. O que você mesmo mandou fazer numa tela entra no histórico já aprovado. Com a fila vazia, a caixa diz "Nada esperando você" e oferece "Ver as resolvidas".', claude: 'Fica parado em cada pendente até a sua resposta. Só depois do ok ele envia, cria ou paga.', como: 'a ponte segura o Claude no `canUseTool` da ferramenta que pede aprovação: a parada vira uma aprovação em `GET /api/aprovacoes` e o Claude espera a sua decisão (`POST /api/aprovacoes/<id>`)' },
        { sel: '#ap-lista .aprov-item', titulo: 'Uma aprovação', tipo: ['A'], voce: 'Lê, numa linha: o que vai ser feito (clique para abrir a revisão), o tipo de ação, o número da execução, a skill que preparou e há quanto tempo, de onde veio (rotina agendada, de uma tarefa, você pediu) e por qual conector sai.', claude: 'Nada: são os dados da execução parada.', experimente: 'Clique no título de uma aprovação para ver a revisão.' },
        { sel: '#ap-lista .aprov-item .fim', titulo: 'Decidir na própria linha', tipo: ['C'], voce: 'Clica em "Aprovar" para liberar ou em "Recusar" para encerrar, sem abrir a revisão. Para editar o texto ou pedir um ajuste antes, abra a aprovação pelo título. Em Resolvidas, este canto mostra o que você decidiu e quando.', claude: 'Aprovado: segue de onde parou e termina as etapas que faltam. Recusado: encerra a execução sem fazer nada fora do LifeOS.', como: 'a entrega do resultado continua em Entregas nos dois casos; recusada, ganha a etiqueta "você recusou"' },
        { sel: '[data-tour="aprov.regra"]', titulo: 'A regra de ouro', tipo: ['A'], voce: 'Confere o que o Claude faz livre (ler, escrever na memória), o que requer aprovação (enviar, criar ou mudar eventos) e o que sempre requer (pagar ou comprar, compartilhar um artefato). "Mudar as permissões" leva a Configurações.', claude: 'Segue estas permissões nas rotinas automáticas e nas tarefas delegadas: no que exige aprovação, para aqui. Quando é você quem pede ou clica, o pedido já é o ok. Compartilhar um artefato para sempre.', como: 'permissões por conector, em Configurações' },
        { sel: '[data-tour="aprov.caminho"]', titulo: 'A caminho', tipo: ['B', 'C'], voce: 'Vê as execuções em andamento (ou na fila) que ainda vão parar para pedir o seu ok: as de rotina, as de tarefa e a publicação de um artefato. Clique para abrir a execução em Atividade.', claude: 'Está preparando: lendo, comparando, escrevendo o rascunho. Quando chegar na etapa de aprovação, para e avisa.', como: 'um pedido seu em andamento não entra nesta lista: nele o pedido já é o ok' },
        { sel: '[data-tour="aprov.numeros"]', titulo: 'Nos últimos 7 dias', tipo: ['A'], voce: 'Vê quantas você aprovou, quantas editou antes de aprovar, quantas recusou e o tempo médio até decidir.', claude: 'Nada: é contagem.', como: 'contados das suas decisões dos últimos 7 dias; o tempo é da parada até a decisão' },
        { sel: '[data-tour="topo.comando"]', titulo: 'O chat conhece esta tela', tipo: ['B'], voce: 'O chat flutuante mostra "Aprovações" como contexto. Pergunte sobre o que está parado; é também no chat que se resolvem as sugestões que você aciona nas outras telas.', claude: 'Responde olhando esta tela e o LifeOS inteiro. O que ele sugerir e você aplicar ali vale na hora, sem passar por esta fila.' },
      ],
    } },
  { classe: 'tela-cheia', rota: 'aprovacoes/:id', area: 'aprovacoes', titulo: (p) => [`#${p.id}`], render: revisao,
    tour: {
      nome: 'Revisar uma aprovação',
      resumo: 'A página de uma ação que uma rotina automática (ou uma tarefa que você delegou) quer fazer fora do LifeOS: como o Claude chegou até ali, o que exatamente vai acontecer e a sua decisão. Nada sai antes do seu ok.',
      regioes: [
        { sel: '[data-tour="rev.vazia"]', titulo: 'Sem aprovação aqui', tipo: ['A'], voce: 'O endereço aponta para uma execução que não existe, ou que não precisa agir fora do LifeOS (então nunca para para pedir o seu ok). "Ver as aprovações" volta para a fila.', claude: 'Nada: não há parada com esse número.', como: 'a página procura a aprovação no cache e, se não achar, pergunta à ponte (`GET /api/aprovacoes/<id>`)' },
        { sel: '[data-tour="rev.titulo"]', titulo: 'O que o Claude quer fazer', tipo: ['C'], voce: 'Lê a ação em uma frase e o número da execução. "Todas" volta para a fila.', claude: 'Escreve a frase da ação quando para: é a mesma do aviso e da etiqueta "falta o seu ok" em Entregas.' },
        { sel: '[data-tour="rev.estado"]', titulo: 'Estado', tipo: ['A'], voce: 'Vê se ainda espera você, se foi aprovada, recusada ou cancelada (ou se ainda está a caminho), por qual conector a ação sai, qual skill preparou e há quanto tempo. O nome da skill abre a execução.', claude: 'Nada: é o estado da aprovação.' },
        { sel: '[data-tour="rev.abas"]', titulo: 'Conversa · O que vai acontecer', tipo: ['A'], voce: 'Troca entre a história (Conversa) e o efeito exato da ação (O que vai acontecer): a prévia, a diferença da sua edição, o que sai do LifeOS, o que é gravado na memória e o que não muda. O terceiro item leva ao pipeline e aos registros da execução, em Atividade.', claude: 'Nada: são duas vistas da mesma aprovação.', experimente: 'Clique em "O que vai acontecer".' },
        { sel: '[data-tour="rev.conversa"]', titulo: 'Como ele chegou até aqui', tipo: ['B', 'C'], voce: 'Lê, em ordem, o que disparou a execução (a rotina agendada, uma tarefa ou você) e o que o Claude fez em cada etapa antes de parar. O nome em azul abre a execução.', claude: 'Registra cada etapa que concluiu: o que leu e o que decidiu.', como: 'as etapas da execução (do stream do Claude), uma por linha; as linhas técnicas ficam em Atividade' },
        { sel: '[data-tour="rev.rascunho"]', titulo: 'O que o Claude preparou', tipo: ['C'], voce: 'Lê o que vai sair: num e-mail, o destinatário, o assunto e o texto; num pagamento, evento ou compra, os dados em pares (valor, data, lugar). A etiqueta no canto diz o tipo de ação. Se você editou, um aviso aparece embaixo. Quando é uma pergunta de uma rotina, aqui ficam as opções: escolha uma (ou escreva a resposta) e clique em "Responder".', claude: 'Escreveu isto no seu tom e deixou pronto para sair, mas não enviou.', como: 'é a `entrada` da ferramenta que o Claude chamou (o e-mail, o evento, o pagamento); se você editar, é a sua versão que vai como `entradaEditada`' },
        { sel: '[data-tour="rev.artefato"]', titulo: 'A revisão de privacidade', tipo: ['B'], voce: 'Só aparece quando a ação é publicar um artefato por link. Mostra exatamente o que quem tiver o link vai ver: um retrato, já sem o que a revisão tirou. "abrir o artefato" leva ao original na Memória.', claude: 'Antes de parar, tira caminhos de notas, preços e nomes de terceiros e congela os dados de hoje. O texto acima lista o que vai, o que foi tirado e o que nunca sai.' },
        { sel: '[data-tour="rev.depois"]', titulo: 'Onde ele parou e o que veio depois', tipo: ['C'], voce: 'Vê a marca de onde o Claude parou e por qual permissão. Depois da sua decisão, a linha do tempo continua aqui: os ajustes que você pediu, a aprovação (ou a recusa) e cada etapa que ele terminou em seguida.', claude: 'Parado, não faz nada. Aprovado, registra aqui as etapas que faltavam, até "Execução concluída".' },
        { sel: '[data-tour="rev.decisao"]', titulo: 'Sua decisão', tipo: ['C'], voce: '"Aprovar e …" libera a ação como está. "Recusar" encerra a execução sem fazer nada; o que estiver escrito no campo vai junto, como a sua nota para o Claude. Se a ponte reiniciou enquanto esperava, o botão vira "Rodar de novo com esta decisão". Depois de decidir, a caixa vira um aviso: aprovada, com "Ver a execução"; recusada, com "Pedir de novo".', claude: 'Depois do ok, termina as etapas que faltam e avisa "Feito: …". Recusado, não faz nada fora do LifeOS.', como: 'a entrega do resultado já está em Entregas desde que ele parou; ela continua lá nos dois casos. "Pedir de novo" roda tudo outra vez com a mesma origem: o que veio de uma rotina para de novo aqui', experimente: 'Clique em "Aprovar".' },
        { sel: '#ap-coment', titulo: 'Pedir ajuste', tipo: ['B'], voce: 'Escreve o que mudar e clica em "Pedir ajuste" (ou por que recusa, e clica em "Recusar": o texto vai como nota). Vazio, "Pedir ajuste" pede que você escreva.', claude: 'Refaz em uma execução nova, com a mesma skill e a mesma origem, que aparece na conversa com o link para acompanhar. Esta aprovação continua pendente até você decidir.', como: '`POST /api/entregas/<id>/ajuste`: a rotina que parou aqui roda de novo com o seu ajuste e, se tiver de novo uma ação fora do LifeOS, para de novo aqui' },
        { sel: '#ap-decisao [data-a="editar"]', titulo: 'Aprovar com edição', tipo: ['A'], voce: 'Clica em "Editar o texto" e muda ali mesmo o que for preciso: o destinatário, o assunto e o corpo de um e-mail, ou os dados de um evento ou pagamento. Clique fora para guardar. Depois aprove: vale a sua versão. O botão não aparece numa publicação (o que sai é o retrato revisado) nem numa pergunta.', claude: 'Nada: a edição é sua. Ao aprovar, ele usa o texto editado.', como: 'a diferença entre o texto dele e o seu fica em "O que vai acontecer"; no histórico, a decisão ganha "você editou antes"' },
        { sel: '[data-tour="rev.exec"]', titulo: 'A execução', tipo: ['A'], voce: 'Confere a execução que está parada (o nome abre os registros), de onde veio, o modelo e o esforço, quanto do limite da semana já usou e em que etapa está.', claude: 'Nada: são os dados da execução.' },
        { sel: '[data-tour="rev.permissao"]', titulo: 'Conector e permissão', tipo: ['A'], voce: 'Vê por qual conector a ação sai e qual permissão fez o Claude parar. O link leva a Configurações, onde a permissão pode ser mudada.', claude: 'Lê a permissão do conector antes de agir. Se ela pede aprovação, para.', como: 'as colunas de permissão (livre, pede aprovação, nunca) da skill e da rotina, em Configurações' },
        { sel: '[data-tour="rev.resto"]', titulo: 'Depois do seu ok', tipo: ['C'], voce: 'Vê as etapas que ainda faltam e o estado de cada uma. Se não falta nenhuma, a execução termina ao aprovar.', claude: 'Só faz estas etapas depois da aprovação, uma por uma.' },
        { sel: '[data-tour="rev.porque"]', titulo: 'Por que ele parou', tipo: ['A'], voce: 'Lê a razão: ler, pensar e escrever na memória o Claude faz sozinho; o que mexe no mundo fora do LifeOS e não tem volta fácil é decisão sua.', claude: 'Nada: é a explicação da regra.' },
        { sel: '[data-tour="topo.comando"]', titulo: 'Perguntar sobre esta aprovação', tipo: ['B'], voce: 'O chat flutuante mostra "Aprovações › número da execução" como contexto. Pergunte antes de decidir; o × na etiqueta tira a tela do contexto.', claude: 'Responde olhando esta tela e o LifeOS inteiro. A decisão continua sendo sua, nos botões desta página.' },
      ],
    } },
];
