// Aprovações: o que uma ROTINA automática (ou uma tarefa delegada) preparou e parou para você revisar antes de agir fora do LifeOS, no molde de
// Pull Requests — lista Pendentes/Resolvidas e a página de revisão de cada uma (conversa, o que vai acontecer, sua decisão).
// O que você mesmo pede ou clica vale na hora (o pedido já é o ok: a loja pula a etapa); uma sugestão acionada na tela vira conversa no chat
// flutuante. A exceção é o fluxo marcado com `revisar` (publicar um artefato por link), que sempre para, pela revisão de privacidade.
import { ACOES, ENVELOPES, PREVIAS, REGRAS } from '../dados/agenda.js';
import { loja as lojaBase } from '../loja.js';
import { artefato } from '../dados/artefatos.js';

// Conserto local de uma semente: a #1045 (/agendar dentista) nasce na loja com as etapas do fluxo genérico, sem a etapa
// de aprovação. Aqui ela ganha as etapas do /agendar. Se a loja for corrigida, isto não faz nada.
{
  const r = lojaBase.exec('1045'), f = lojaBase.FLUXOS['/agendar'];
  if (r && f && r.estado === 'aguardando' && !r.etapas.some((e) => e.aprova)) {
    r.etapas = f.etapas.map((e, k) => ({ ...e, estado: k < 2 ? 'feito' : k === 2 ? 'aguardando' : 'fila', t: k < 2 ? e.dur : 0, linhas: k <= 2 ? [...e.log] : [] }));
    Object.assign(r, { modelo: f.modelo, esforco: f.esforco, custoAlvo: f.custo });
  }
}

const GATILHO = { rotina: 'rotina agendada', tarefa: 'de uma tarefa', 'você': 'você pediu' };
const etapaAprov = (r) => r.etapas.find((e) => e.aprova);
const acaoDe = (r) => ACOES[r.fluxo] || ACOES[r.fluxo.split(' ')[0]] || ACOES.padrao;
// o pedido feito por você passa direto pela etapa de aprovação (não é pendência nem decisão): só entra aqui o que para de verdade
const passaDireto = (r) => r.gatilho === 'você' && !(r.revisar || lojaBase.FLUXOS[r.fluxo]?.revisar);
const situacao = (r) => {
  const e = etapaAprov(r); if (!e) return null;
  if (passaDireto(r) && !r.decisao && e.estado !== 'aguardando') return null;
  if (e.estado === 'aguardando') return 'pendente';
  if (r.decisao) return r.decisao.tipo;
  if (e.estado === 'feito') return 'aprovado';
  return e.estado === 'erro' ? 'cancelada' : 'acaminho';
};
const SIT = { // ícone, cor, nome
  pendente: ['relc', 'feito', 'Aguardando você'], aprovado: ['okc', 'sucesso', 'Aprovada'], recusado: ['xc', 'perigo', 'Recusada'],
  cancelada: ['parc', 'neutro', 'Cancelada'], acaminho: ['giro', 'atencao', 'A caminho'],
};
const previa = (r) => r.rascunho || PREVIAS[r.id] || PREVIAS[r.fluxo] || etapaAprov(r)?.aprova || '';
const por = (raiz, sel, html) => { const n = raiz.querySelector(sel); if (n && n.__h !== html) { n.innerHTML = html; n.__h = html; } };
const marcarAprovar = () => document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'aprovar' }));

// ------------------------------------------------------------------ lista
function lista(el, app) {
  const { loja, svg, esc, ha } = app;
  let aba = 'pendentes', tipo = '', q = '';
  el.innerHTML = `
    <div class="titulo-pag hoje-topo"><div data-tour="aprov.titulo"><h1>Aprovações</h1><p class="suave">O que uma rotina automática preparou e parou para você revisar. O que você mesmo pede ou clica vale na hora.</p></div></div>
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
          <p class="p suave">O Claude nunca age fora do LifeOS sem você. Ler e anotar é livre. Quando uma rotina automática quer enviar, agendar ou pagar, ela para aqui; o que você mesmo pede ou clica já é o seu ok.</p>
          <ul class="aprov-regras">${REGRAS.map(([n, r, c]) => `<li><span>${n}</span><span class="rotulo ${c}">${r}</span></li>`).join('')}</ul>
          <a class="p" href="#/config">Mudar as permissões</a>
        </section>
        <section data-tour="aprov.caminho"><h3>A caminho</h3><ul class="mini-lista" id="ap-caminho"></ul></section>
        <section data-tour="aprov.numeros"><h3>Nos últimos 7 dias</h3><dl class="pares" id="ap-num"></dl></section>
      </aside>
    </div>`;

  const linha = (r) => {
    const e = etapaAprov(r), a = acaoDe(r), s = situacao(r), [ic, cls] = SIT[s];
    return `<div class="item aprov-item">${svg(ic, 'st ' + cls)}
      <div class="corpo"><a class="tit" href="#/aprovacoes/${r.id}">${esc(e.aprova)}</a>
        <div class="meta"><span class="rotulo ${a.cls}">${svg(a.ic)}${a.acao}</span><span>#${r.id} · <b>${esc(r.fluxo)}</b> preparou ${ha(r.inicio)}</span>
          <span>${GATILHO[r.gatilho] || r.gatilho}</span><span>${a.conector}</span>
          ${r.decisao?.editado ? '<span class="rotulo">você editou antes</span>' : ''}</div></div>
      <div class="fim">${s === 'pendente'
        ? `<button class="btn p" data-a="recusar" data-id="${r.id}">Recusar</button><button class="btn p ok" data-a="aprovar" data-id="${r.id}">${svg('check')}Aprovar</button>`
        : `<span>${s === 'aprovado' ? 'você aprovou' : 'você recusou'} ${r.decisao ? ha(r.decisao.quando) : ''}</span>`}</div></div>`;
  };
  const desenhar = () => {
    const pend = loja.aguardando().filter(etapaAprov);
    const res = loja.execucoes.filter((r) => r.decisao && etapaAprov(r)).sort((a, b) => b.decisao.quando - a.decisao.quando);
    por(el, '#ap-cab', `<button class="${aba === 'pendentes' ? 'on' : ''}" data-aba="pendentes">${svg('relc')}${pend.length} Pendentes</button>
      <button class="${aba === 'resolvidas' ? 'on' : ''}" data-aba="resolvidas">${svg('check')}${res.length} Resolvidas</button>`);
    const vis = (aba === 'pendentes' ? pend : res).filter((r) => (!tipo || acaoDe(r).tipo === tipo)
      && (!q || (etapaAprov(r).aprova + ' ' + r.fluxo + ' ' + r.id + ' ' + acaoDe(r).conector).toLowerCase().includes(q)));
    por(el, '#ap-lista', vis.map(linha).join('') || (tipo || q
      ? `<div class="vazio">${svg('search')}<h3>Nenhuma aprovação</h3><p>Nada bate com esse filtro.</p></div>`
      : aba === 'pendentes'
        ? `<div class="vazio">${svg('okc', 'aprov-ok')}<h3>Nada esperando você</h3><p>O Claude não tem nenhuma ação parada. Quando uma rotina automática (ou uma tarefa que você delegou) precisar enviar, agendar ou pagar algo fora do LifeOS, ela para e avisa aqui. O que você mesmo pede ou clica vale na hora.</p><button class="btn" data-aba="resolvidas">Ver as resolvidas</button></div>`
        : `<div class="vazio">${svg('inbox')}<h3>Nenhuma decisão ainda</h3><p>O que você aprovar ou recusar fica guardado aqui.</p></div>`));
    const cam = loja.rodando().filter((r) => situacao(r) === 'acaminho' && !passaDireto(r));
    por(el, '#ap-caminho', cam.map((r) => `<li>${app.st(r.estado)}<span><a href="#/atividade/${r.id}">${esc(etapaAprov(r).aprova)}</a></span><small>#${r.id}</small></li>`).join('')
      || '<li class="suave p">Nenhuma execução em andamento vai pedir aprovação.</li>');
    const ap = res.filter((r) => r.decisao.tipo === 'aprovado').length, rc = res.length - ap, ed = res.filter((r) => r.decisao.editado).length;
    por(el, '#ap-num', `<dt>Aprovadas</dt><dd>${ap + 6}</dd><dt>Editadas antes de aprovar</dt><dd>${ed + 1}</dd><dt>Recusadas</dt><dd>${rc}</dd><dt>Tempo médio até decidir</dt><dd>14 min</dd>`);
  };
  desenhar();

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]'); if (b) { aba = b.dataset.aba; desenhar(); return; }
    const t = e.target.closest('#ap-tipo button'); if (t) { tipo = t.dataset.t; el.querySelectorAll('#ap-tipo button').forEach((x) => x.classList.toggle('on', x === t)); desenhar(); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const r = loja.exec(a.dataset.id), alvo = esc(etapaAprov(r).aprova);
    if (a.dataset.a === 'aprovar') { loja.aprovar(r.id); marcarAprovar(); app.toast(`Aprovado: ${alvo}. O Claude segue em <a href="#/atividade/${r.id}">#${r.id}</a>`); }
    else { loja.recusar(r.id); app.toast(`Recusado: ${alvo}. Nada foi feito.`); }
  });
  el.querySelector('#ap-q').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); desenhar(); });
  return loja.em('muda', desenhar);
}

// ------------------------------------------------------------------ uma aprovação (a revisão)
function revisao(el, app) {
  const { loja, svg, esc, ha, params } = app;
  const r = loja.exec(params.id), e = r && etapaAprov(r);
  if (!e) {
    el.innerHTML = `<div class="caixa"><div class="vazio">${svg('search')}<h3>Não há aprovação na execução #${esc(params.id)}</h3>
      <p>${r ? 'Esta execução não precisa agir fora do LifeOS, então não para para pedir o seu ok.' : 'Essa execução não existe.'}</p>
      <a class="btn" href="#/aprovacoes">Ver as aprovações</a></div></div>`;
    return null;
  }
  const a = acaoDe(r), idx = r.etapas.indexOf(e);
  const env = a.tipo === 'enviar' ? (ENVELOPES[r.id] || ENVELOPES[1041]) : null;
  let aba = 'conversa';
  el.innerHTML = `
    <div class="titulo-pag hoje-topo" data-tour="rev.titulo"><h1>${esc(e.aprova)} <span class="n">#${r.id}</span></h1>
      <div class="acoes"><a class="btn" href="#/aprovacoes">${svg('arrowleft')}Todas</a></div></div>
    <div class="linha-flex quebra hoje-sub" data-tour="rev.estado"><span id="ap-estado"></span><span class="suave" id="ap-sub"></span></div>
    <nav class="abas internas" id="ap-abas" data-tour="rev.abas">
      <button class="on" data-aba="conversa">${svg('calchat')}Conversa</button>
      <button data-aba="efeito">${svg('olho')}O que vai acontecer</button>
      <a href="#/atividade/${r.id}">${svg('fluxo')}Pipeline e registros</a>
    </nav>
    <div class="colunas">
      <div>
        <div id="ap-conversa" class="pilha">
          <ol class="tempo hoje-tempo" id="ap-antes" data-tour="rev.conversa"></ol>
          <section class="caixa aprov-rasc" data-tour="rev.rascunho">
            <div class="caixa-cab hoje-autor"><span class="avatar p claude">${svg('sparkle')}</span>O Claude preparou<span class="rotulo ${a.cls} direita">${svg(a.ic)}${a.acao}</span></div>
            <div class="caixa-corpo" id="ap-rasc-c"></div>
          </section>
          ${r.artId ? `<section class="caixa aprov-art" data-tour="rev.artefato"><div class="caixa-cab">${svg('olho')}O que quem tiver o link vai ver<a class="p direita" href="#/memoria/${esc(artefato(r.artId)?.nota || 'artefatos')}" style="font-weight:400">abrir o artefato</a></div>
            <iframe class="art-frame publico" data-art="${esc(r.artId)}" data-publico="1" title="Prévia do que vai sair"></iframe></section>` : ''}
          <ol class="tempo hoje-tempo" id="ap-depois" data-tour="rev.depois"></ol>
          <div id="ap-decisao" data-tour="rev.decisao"></div>
        </div>
        <div id="ap-efeito" class="pilha" hidden></div>
      </div>
      <aside class="lateral" data-tour="rev.lateral">
        <section data-tour="rev.exec"><h3>Execução</h3><div id="ap-exec"></div></section>
        <section data-tour="rev.permissao"><h3>Conector e permissão</h3>
          <p>${svg(a.ic)} ${a.conector}</p><p style="margin-top:6px"><span class="rotulo feito">${a.perm}</span></p>
          <p class="p suave" style="margin-top:8px">É por esta permissão que o Claude parou. Dá para mudar em <a href="#/config">Configurações</a>.</p></section>
        <section data-tour="rev.resto"><h3>Depois do seu ok</h3><ul class="mini-lista" id="ap-resto"></ul></section>
        <section data-tour="rev.porque"><h3>Por que ele parou</h3><p class="p suave">Ler, pensar e escrever na memória o Claude faz sozinho. ${a.acao} mexe no mundo fora do LifeOS e não tem volta fácil, então a decisão é sua.</p></section>
      </aside>
    </div>`;

  const ehPares = (texto) => { const l = texto.split('\n').filter(Boolean); return !env && l.length > 1 && l.every((x) => /^[^:]{2,26}: .+/.test(x)); };
  const corpoPrevia = (texto, editavel) => {
    const linhas = texto.split('\n').filter(Boolean);
    if (ehPares(texto)) return `<dl class="aprov-pares">${linhas.map((l) => { const k = l.indexOf(': '); return `<dt>${esc(l.slice(0, k))}</dt><dd>${esc(l.slice(k + 2))}</dd>`; }).join('')}</dl>`;
    return (env ? `<dl class="aprov-pares aprov-env"><dt>Para</dt><dd>${env.para}</dd><dt>Assunto</dt><dd>${esc(env.assunto)}</dd></dl>` : '')
      + `<pre class="rascunho aprov-texto" ${editavel ? 'id="ap-rasc"' : ''}>${esc(texto)}</pre>`;
  };

  const desenhar = () => {
    const s = situacao(r) || 'aprovado', [ic, cls, nome] = SIT[s], pendente = s === 'pendente'; // um pedido seu que passou direto não tem decisão: mostra como seguiu
    por(el, '#ap-estado', `<span class="estado ${cls === 'neutro' ? '' : cls}">${svg(ic)}${nome}</span>`);
    por(el, '#ap-sub', `<b style="color:var(--fg)">Claude</b> quer ${a.acao.toLowerCase()} pelo <b style="color:var(--fg)">${a.conector}</b> · preparado por <a href="#/atividade/${r.id}">${esc(r.fluxo)}</a> ${ha(r.inicio)}`);

    // conversa: antes do rascunho
    const antes = [`<li><span class="marca-t">${svg(r.gatilho === 'rotina' ? 'clock' : r.gatilho === 'tarefa' ? 'calcheck' : 'user')}</span>
      <div class="txt"><b>${r.gatilho === 'rotina' ? 'Rotina agendada' : r.gatilho === 'tarefa' ? 'Uma tarefa' : 'Você'}</b> ${r.gatilho === 'você' ? 'pediu' : 'disparou'} <a href="#/atividade/${r.id}">${esc(r.titulo)}</a> <span class="p fraco">· ${ha(r.inicio)}</span></div></li>`];
    r.etapas.slice(0, idx).filter((x) => x.estado === 'feito').forEach((x) => {
      const det = x.linhas.filter((l) => !/^(\$|mcp__|cron|conector:)/.test(l)).join(' · ');
      antes.push(`<li class="aprov-mini"><span class="marca-t">${svg('check')}</span><div class="txt"><b>Claude</b> · ${esc(x.nome)}${det ? `: <span>${esc(det.replace(/^\+ /, 'gravou '))}</span>` : ''}</div></li>`);
    });
    por(el, '#ap-antes', antes.join(''));

    // o rascunho (só é redesenhado quando o texto muda: assim dá para editar em paz)
    por(el, '#ap-rasc-c', corpoPrevia(previa(r), true)
      + (r.rascunhoOriginal && r.rascunhoOriginal !== r.rascunho ? `<p class="p suave" style="margin-top:8px">${svg('pencil')} Você editou este texto. A diferença está em “O que vai acontecer”.</p>` : ''));

    // conversa: depois do rascunho
    const depois = [];
    if (pendente) depois.push(`<li><span class="marca-t feito">${svg('relc')}</span><div class="txt"><b>Claude</b> parou aqui. <b>${a.perm}.</b> Nada foi feito ainda.</div></li>`);
    (r.ajustes || []).forEach((j) => depois.push(`<li><span class="marca-t">${svg('pencil')}</span><div class="txt"><b>você</b> pediu um ajuste: “${esc(j.txt)}” · o Claude está refazendo em <a href="#/atividade/${j.id}">#${j.id}</a> <span class="p fraco">· ${ha(j.quando)}</span></div></li>`));
    if (s === 'aprovado') {
      depois.push(`<li><span class="marca-t sucesso">${svg('check')}</span><div class="txt"><b>você</b> aprovou${r.decisao?.editado ? ' depois de editar o texto' : ''}${r.decisao ? ` <span class="p fraco">· ${ha(r.decisao.quando)}</span>` : ''}</div></li>`);
      r.etapas.slice(idx + 1).filter((x) => x.estado !== 'fila').forEach((x) => {
        const det = x.linhas.filter((l) => !/^(\$|mcp__|cron|conector:)/.test(l)).join(' · ');
        depois.push(`<li class="aprov-mini"><span class="marca-t">${svg(x.estado === 'rodando' ? 'giro' : x.estado === 'erro' ? 'x' : 'check', x.estado === 'rodando' ? 'hoje-gira' : '')}</span><div class="txt"><b>Claude</b> · ${esc(x.nome)}${det ? `: <span>${esc(det.replace(/^\+ /, 'gravou '))}</span>` : ''}</div></li>`);
      });
      if (r.estado === 'feito') depois.push(`<li><span class="marca-t sucesso">${svg('okc')}</span><div class="txt"><b>Execução concluída</b> · ${app.usd(r.custo)} do limite semanal · <a href="#/atividade/${r.id}">ver os registros</a></div></li>`);
    } else if (s === 'recusado') {
      depois.push(`<li><span class="marca-t perigo">${svg('x')}</span><div class="txt"><b>você</b> recusou. Nada saiu do LifeOS e a execução foi encerrada${r.decisao ? ` <span class="p fraco">· ${ha(r.decisao.quando)}</span>` : ''}</div></li>`);
    } else if (s === 'cancelada') {
      depois.push(`<li><span class="marca-t">${svg('parc')}</span><div class="txt">A execução foi cancelada antes da sua decisão. Nada foi feito.</div></li>`);
    } else if (s === 'acaminho') {
      depois.push(`<li><span class="marca-t">${svg('giro', 'hoje-gira')}</span><div class="txt">O Claude ainda está preparando. Quando chegar nesta etapa, ele para e avisa.</div></li>`);
    }
    por(el, '#ap-depois', depois.join(''));

    // a decisão (não contém nada que mude com o tempo: o comentário não se perde)
    por(el, '#ap-decisao', pendente ? `
      <section class="caixa aprov-rev"><div class="caixa-cab hoje-autor"><span class="avatar p">${svg('user')}</span>Sua decisão</div>
        <div class="caixa-corpo">
          <textarea class="entrada" id="ap-coment" rows="2" placeholder="Quer mudar algo? Diga ao Claude o que ajustar (só para “Pedir ajuste”)"></textarea>
          <div class="aprov-botoes"><button class="btn perigo" data-a="recusar">${svg('x')}Recusar</button><button class="btn" data-a="ajuste">${svg('repetir')}Pedir ajuste</button>
            ${ehPares(previa(r)) ? '' : `<button class="btn" data-a="editar">${svg('pencil')}Editar o texto</button>`}<button class="btn ok" data-a="aprovar">${svg('check')}Aprovar e ${a.verbo}</button></div>
          <p class="p suave">Aprovar faz o Claude seguir de onde parou. Recusar encerra a execução sem fazer nada.</p>
        </div></section>`
      : s === 'aprovado' ? `<div class="aviso">${svg('okc', 'st sucesso')}<div><b>Aprovada por você.</b> <span class="suave">${r.estado === 'feito' ? 'O Claude já terminou o que faltava.' : 'O Claude está terminando o que faltava.'}</span></div><div class="acoes"><a class="btn p" href="#/atividade/${r.id}">Ver a execução</a></div></div>`
      : s === 'recusado' ? `<div class="aviso">${svg('xc', 'st perigo')}<div><b>Recusada por você.</b> <span class="suave">Nada foi feito fora do LifeOS.</span></div><div class="acoes"><button class="btn p" data-a="refazer">${svg('repetir')}Pedir de novo</button></div></div>`
      : '');

    // aba "o que vai acontecer"
    const resto = r.etapas.slice(idx + 1);
    const fora = resto.flatMap((x) => (x.log || []).filter((l) => !l.startsWith('+ ') && !l.startsWith('conector:')));
    const mem = [...new Set([...resto.flatMap((x) => (x.log || []).filter((l) => l.startsWith('+ ')).map((l) => l.slice(2))), ...a.memoria])];
    const editou = r.rascunhoOriginal && r.rascunhoOriginal !== r.rascunho;
    por(el, '#ap-efeito', `
      <section class="caixa"><div class="caixa-cab">${svg(a.ic)}${a.acao}: a prévia</div><div class="caixa-corpo">${corpoPrevia(previa(r), false)}</div></section>
      ${editou ? `<div class="diff"><div class="cab">sua edição no texto</div>${r.rascunhoOriginal.split('\n').filter((l) => !r.rascunho.split('\n').includes(l)).map((l) => `<div class="menos">- ${esc(l)}</div>`).join('')}${r.rascunho.split('\n').filter((l) => !r.rascunhoOriginal.split('\n').includes(l)).map((l) => `<div class="mais">+ ${esc(l)}</div>`).join('')}</div>` : ''}
      <div class="diff"><div class="cab">fora do LifeOS · ${a.conector}</div>${fora.map((l) => `<div class="mais">+ ${esc(l)}</div>`).join('') || `<div class="mais">+ ${esc(e.aprova)}</div>`}
        <div class="cab">na memória</div>${mem.map((l) => `<div class="mais">+ ${esc(l)}</div>`).join('') || '<div>  nada</div>'}
        <div class="cab">não muda</div><div>  nenhum outro e-mail, evento ou pagamento</div><div>  nada é apagado</div></div>
      <p class="p suave">${s === 'pendente' ? 'É isto, e só isto, que acontece se você aprovar.' : s === 'aprovado' ? 'Foi isto que aconteceu depois da sua aprovação.' : 'Nada disto aconteceu.'}</p>`);

    // lateral
    por(el, '#ap-exec', `<div class="hoje-exec">${app.st(r.estado)}<div><a href="#/atividade/${r.id}">${esc(r.titulo)} #${r.id}</a>
        <div class="p suave">${GATILHO[r.gatilho] || r.gatilho}</div></div></div>
      <dl class="pares" style="margin-top:12px"><dt>Modelo</dt><dd><i class="bolinha ${r.modelo.toLowerCase()}"></i> ${r.modelo} · ${r.esforco}</dd><dt>Uso do plano até agora</dt><dd class="mono">${app.usd(r.custo)}</dd><dt>Etapas</dt><dd>${r.etapas.filter((x) => x.estado === 'feito').length} de ${r.etapas.length}</dd></dl>`);
    por(el, '#ap-resto', resto.map((x) => `<li>${app.st(x.estado)}<span>${esc(x.nome)}</span></li>`).join('') || '<li class="suave p">Nada: a execução termina.</li>');
  };
  desenhar();

  const trocar = (qual) => {
    aba = qual;
    el.querySelectorAll('#ap-abas [data-aba]').forEach((b) => b.classList.toggle('on', b.dataset.aba === aba));
    el.querySelector('#ap-conversa').hidden = aba !== 'conversa'; el.querySelector('#ap-efeito').hidden = aba !== 'efeito';
  };
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('#ap-abas [data-aba]'); if (b) { trocar(b.dataset.aba); return; }
    const acao = ev.target.closest('[data-a]')?.dataset.a; if (!acao) return;
    if (acao === 'aprovar') {
      loja.aprovar(r.id); if (r.editado && r.decisao) r.decisao.editado = true;
      marcarAprovar(); app.toast('Aprovado. O Claude segue de onde parou.');
    } else if (acao === 'recusar') { loja.recusar(r.id); app.toast('Recusado. Nada foi feito fora do LifeOS.'); }
    else if (acao === 'editar') {
      trocar('conversa');
      const p = el.querySelector('#ap-rasc'); if (!p) return;
      const antes = p.textContent; p.contentEditable = 'true'; p.focus();
      p.addEventListener('blur', () => {
        p.contentEditable = 'false';
        const novo = p.textContent.trim();
        if (novo && novo !== antes) { r.rascunhoOriginal ??= antes; r.rascunho = novo; r.editado = true; app.toast('Texto atualizado. É esta versão que vale se você aprovar.'); loja.avisar(); }
      }, { once: true });
    } else if (acao === 'ajuste') {
      const ta = el.querySelector('#ap-coment'), txt = ta.value.trim();
      if (!txt) { ta.focus(); app.toast('Escreva o que o Claude deve ajustar.'); return; }
      const n = loja.criar(`Ajustar “${e.aprova}”: ${txt}`, { modelo: r.modelo });
      (r.ajustes ||= []).push({ txt, quando: Date.now(), id: n.id }); ta.value = '';
      app.toast(`Ajuste pedido ao Claude · <a href=\"#/entregas/${n.id}\">acompanhar</a>`); loja.avisar();
    } else if (acao === 'refazer') {
      const n = loja.reexecutar(r.id); app.toast(`Tentando de novo. Aviso quando o resultado estiver pronto.`); app.ir('entregas/' + n.id);
    }
  });
  return loja.em('muda', desenhar);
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
        { sel: '[data-tour="aprov.lista"]', titulo: 'A fila e o histórico', tipo: ['B', 'C'], voce: 'Em Pendentes, lê o que o Claude quer fazer e decide. Em Resolvidas, vê o que você aprovou ou recusou, da decisão mais recente para a mais antiga, com "você editou antes" quando mudou o texto. O que você mesmo mandou fazer numa tela entra no histórico já aprovado. Com a fila vazia, a caixa diz "Nada esperando você" e oferece "Ver as resolvidas".', claude: 'Fica parado em cada pendente até a sua resposta. Só depois do ok ele envia, cria ou paga.', como: 'o servidor local segura o `claude -p` na etapa marcada como "requer aprovação"' },
        { sel: '#ap-lista .aprov-item', titulo: 'Uma aprovação', tipo: ['A'], voce: 'Lê, numa linha: o que vai ser feito (clique para abrir a revisão), o tipo de ação, o número da execução, a skill que preparou e há quanto tempo, de onde veio (rotina agendada, de uma tarefa, você pediu) e por qual conector sai.', claude: 'Nada: são os dados da execução parada.', experimente: 'Clique no título de uma aprovação para ver a revisão.' },
        { sel: '#ap-lista .aprov-item .fim', titulo: 'Decidir na própria linha', tipo: ['C'], voce: 'Clica em "Aprovar" para liberar ou em "Recusar" para encerrar, sem abrir a revisão. Para editar o texto ou pedir um ajuste antes, abra a aprovação pelo título. Em Resolvidas, este canto mostra o que você decidiu e quando.', claude: 'Aprovado: segue de onde parou e termina as etapas que faltam. Recusado: encerra a execução sem fazer nada fora do LifeOS.', como: 'a entrega do resultado continua em Entregas nos dois casos; recusada, ganha a etiqueta "você recusou"' },
        { sel: '[data-tour="aprov.regra"]', titulo: 'A regra de ouro', tipo: ['A'], voce: 'Confere o que o Claude faz livre (ler, escrever na memória), o que requer aprovação (enviar, criar ou mudar eventos) e o que sempre requer (pagar ou comprar, compartilhar um artefato). "Mudar as permissões" leva a Configurações.', claude: 'Segue estas permissões nas rotinas automáticas e nas tarefas delegadas: no que exige aprovação, para aqui. Quando é você quem pede ou clica, o pedido já é o ok. Compartilhar um artefato para sempre.', como: 'permissões por conector, em Configurações' },
        { sel: '[data-tour="aprov.caminho"]', titulo: 'A caminho', tipo: ['B', 'C'], voce: 'Vê as execuções em andamento (ou na fila) que ainda vão parar para pedir o seu ok: as de rotina, as de tarefa e a publicação de um artefato. Clique para abrir a execução em Atividade.', claude: 'Está preparando: lendo, comparando, escrevendo o rascunho. Quando chegar na etapa de aprovação, para e avisa.', como: 'um pedido seu em andamento não entra nesta lista: nele o pedido já é o ok' },
        { sel: '[data-tour="aprov.numeros"]', titulo: 'Nos últimos 7 dias', tipo: ['A'], voce: 'Vê quantas você aprovou, quantas editou antes de aprovar, quantas recusou e o tempo médio até decidir.', claude: 'Nada: é contagem.', como: 'neste protótipo os números são de exemplo, somados às decisões que você tomar agora' },
        { sel: '[data-tour="topo.comando"]', titulo: 'O chat conhece esta tela', tipo: ['B'], voce: 'O chat flutuante mostra "Aprovações" como contexto. Pergunte sobre o que está parado; é também no chat que se resolvem as sugestões que você aciona nas outras telas.', claude: 'Responde olhando esta tela e o LifeOS inteiro. O que ele sugerir e você aplicar ali vale na hora, sem passar por esta fila.' },
      ],
    } },
  { classe: 'tela-cheia', rota: 'aprovacoes/:id', area: 'aprovacoes', titulo: (p) => [`#${p.id}`], render: revisao,
    tour: {
      nome: 'Revisar uma aprovação',
      resumo: 'A página de uma ação que uma rotina automática (ou uma tarefa que você delegou) quer fazer fora do LifeOS: como o Claude chegou até ali, o que exatamente vai acontecer e a sua decisão. Nada sai antes do seu ok.',
      regioes: [
        { sel: '[data-tour="rev.titulo"]', titulo: 'O que o Claude quer fazer', tipo: ['C'], voce: 'Lê a ação em uma frase e o número da execução. "Todas" volta para a fila.', claude: 'Escreve a frase da ação quando para: é a mesma do aviso e da etiqueta "falta o seu ok" em Entregas.' },
        { sel: '[data-tour="rev.estado"]', titulo: 'Estado', tipo: ['A'], voce: 'Vê se ainda espera você, se foi aprovada, recusada ou cancelada (ou se ainda está a caminho), por qual conector a ação sai, qual skill preparou e há quanto tempo. O nome da skill abre a execução.', claude: 'Nada: é o estado da aprovação.' },
        { sel: '[data-tour="rev.abas"]', titulo: 'Conversa · O que vai acontecer', tipo: ['A'], voce: 'Troca entre a história (Conversa) e o efeito exato da ação (O que vai acontecer): a prévia, a diferença da sua edição, o que sai do LifeOS, o que é gravado na memória e o que não muda. O terceiro item leva ao pipeline e aos registros da execução, em Atividade.', claude: 'Nada: são duas vistas da mesma aprovação.', experimente: 'Clique em "O que vai acontecer".' },
        { sel: '[data-tour="rev.conversa"]', titulo: 'Como ele chegou até aqui', tipo: ['B', 'C'], voce: 'Lê, em ordem, o que disparou a execução (a rotina agendada, uma tarefa ou você) e o que o Claude fez em cada etapa antes de parar. O nome em azul abre a execução.', claude: 'Registra cada etapa que concluiu: o que leu e o que decidiu.', como: 'eventos da execução, um por etapa do pipeline' },
        { sel: '[data-tour="rev.rascunho"]', titulo: 'O que o Claude preparou', tipo: ['C'], voce: 'Lê o que vai sair: num e-mail, o destinatário, o assunto e o texto; num pagamento, evento ou compra, os dados em pares (valor, data, lugar). A etiqueta no canto diz o tipo de ação. Se você editou o texto, um aviso aparece embaixo.', claude: 'Escreveu isto no seu tom e deixou pronto para sair, mas não enviou.', como: 'o rascunho fica em arquivo na memória até a sua decisão' },
        { sel: '[data-tour="rev.artefato"]', titulo: 'A revisão de privacidade', tipo: ['B'], voce: 'Só aparece quando a ação é publicar um artefato por link. Mostra exatamente o que quem tiver o link vai ver: um retrato, já sem o que a revisão tirou. "abrir o artefato" leva ao original na Memória.', claude: 'Antes de parar, tira caminhos de notas, preços e nomes de terceiros e congela os dados de hoje. O texto acima lista o que vai, o que foi tirado e o que nunca sai.' },
        { sel: '[data-tour="rev.depois"]', titulo: 'Onde ele parou e o que veio depois', tipo: ['C'], voce: 'Vê a marca de onde o Claude parou e por qual permissão. Depois da sua decisão, a linha do tempo continua aqui: os ajustes que você pediu, a aprovação (ou a recusa) e cada etapa que ele terminou em seguida.', claude: 'Parado, não faz nada. Aprovado, registra aqui as etapas que faltavam, até "Execução concluída".' },
        { sel: '[data-tour="rev.decisao"]', titulo: 'Sua decisão', tipo: ['C'], voce: '"Aprovar e …" libera a ação como está. "Recusar" encerra a execução sem fazer nada. Depois de decidir, a caixa vira um aviso: aprovada, com "Ver a execução"; recusada, com "Pedir de novo".', claude: 'Depois do ok, termina as etapas que faltam e avisa "Feito: …". Recusado, não faz nada fora do LifeOS.', como: 'a entrega do resultado já está em Entregas desde que ele parou; ela continua lá nos dois casos. "Pedir de novo" roda tudo outra vez com a mesma origem: o que veio de uma rotina para de novo aqui', experimente: 'Clique em "Aprovar".' },
        { sel: '#ap-coment', titulo: 'Pedir ajuste', tipo: ['B'], voce: 'Escreve o que mudar e clica em "Pedir ajuste". O campo só serve para esse botão; vazio, o app pede que você escreva.', claude: 'Refaz em uma execução nova, que aparece na conversa com o link para acompanhar. Esta aprovação continua pendente até você decidir.' },
        { sel: '#ap-decisao [data-a="editar"]', titulo: 'Aprovar com edição', tipo: ['A'], voce: 'Clica em "Editar o texto", muda o rascunho ali mesmo e clica fora para guardar. Depois aprove: vale a sua versão. O botão não aparece quando a prévia é uma lista de dados (pagamento, evento).', claude: 'Nada: a edição é sua. Ao aprovar, ele usa o texto editado.', como: 'a diferença entre o texto dele e o seu fica em "O que vai acontecer"; no histórico, a decisão ganha "você editou antes"' },
        { sel: '[data-tour="rev.exec"]', titulo: 'A execução', tipo: ['A'], voce: 'Confere a execução que está parada (o nome abre os registros), de onde veio, o modelo e o esforço, quanto do limite da semana já usou e em que etapa está.', claude: 'Nada: são os dados da execução.' },
        { sel: '[data-tour="rev.permissao"]', titulo: 'Conector e permissão', tipo: ['A'], voce: 'Vê por qual conector a ação sai e qual permissão fez o Claude parar. O link leva a Configurações, onde a permissão pode ser mudada.', claude: 'Lê a permissão do conector antes de agir. Se ela pede aprovação, para.', como: 'permissões por conector, em Configurações' },
        { sel: '[data-tour="rev.resto"]', titulo: 'Depois do seu ok', tipo: ['C'], voce: 'Vê as etapas que ainda faltam e o estado de cada uma. Se não falta nenhuma, a execução termina ao aprovar.', claude: 'Só faz estas etapas depois da aprovação, uma por uma.' },
        { sel: '[data-tour="rev.porque"]', titulo: 'Por que ele parou', tipo: ['A'], voce: 'Lê a razão: ler, pensar e escrever na memória o Claude faz sozinho; o que mexe no mundo fora do LifeOS e não tem volta fácil é decisão sua.', claude: 'Nada: é a explicação da regra.' },
        { sel: '[data-tour="topo.comando"]', titulo: 'Perguntar sobre esta aprovação', tipo: ['B'], voce: 'O chat flutuante mostra "Aprovações › número da execução" como contexto. Pergunte antes de decidir; o × na etiqueta tira a tela do contexto.', claude: 'Responde olhando esta tela e o LifeOS inteiro. A decisão continua sendo sua, nos botões desta página.' },
      ],
    } },
];
