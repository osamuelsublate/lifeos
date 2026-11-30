// Entregas: o RESULTADO do que o Claude fez (o plano, o resumo, o achado), morando no LifeOS. É a caixa de entrada dos
// resultados e a página de cada um. Como ele chegou lá (execução, custo, registros) é controle: fica num link discreto.
//
// Com a ponte, cada entrega é uma nota do cofre (`entregas/AAAA-MM-DD-<slug>.md`, gravada pela ferramenta
// `mcp__lifeos__entregar` ou pela ponte no fim da execução) e chega pela loja (`GET /api/estado` e o SSE). Ler é
// `POST /api/entregas/:id/lida`; pedir ajuste, `POST /api/entregas/:id/ajuste` (ver `clientes/entregas.js`). A
// aprovação da faixa "Falta o seu ok" usa o mesmo cliente de Aprovações (`clientes/aprovacoes.js`).
import { TIPOS_ENTREGA } from '../dados/entregas.js';
import '../dados/artefatos.js'; // acrescenta o tipo "Artefatos"
import { DOMINIOS, dominio, pilulaDominio } from '../dados/dominios.js';
import { loja as LOJA } from '../loja.js';
import { caminhoDaEntrega } from '../dados/cofre.js';
import { LIGADA, garantir, markdown, pedirAjuste } from '../clientes/entregas.js';
import * as AP from '../clientes/aprovacoes.js';
import { usoTxt, tituloDoUso } from '../clientes/claude.js';

// o estilo próprio destas duas áreas (fora do index.html, que é da casca)
if (!document.querySelector('link[data-css="entregas"]')) {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assets/paginas/entregas.css'; l.dataset.css = 'entregas'; document.head.appendChild(l);
}

const ORIGEM = { rotina: 'feito sozinho, numa rotina', tarefa: 'a partir de uma tarefa', 'você': 'você pediu', 'sugestão': 'uma sugestão sua' };
const icTipo = (t) => (TIPOS_ENTREGA[t] || TIPOS_ENTREGA.resposta)[1];
const escA = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const dominioDa = (r) => r.entrega?.dominio || LOJA.dominioDe(r);
/** Parada esperando o seu ok de verdade (a pergunta do chat não conta: ela se responde no chat). */
const esperaOk = (r) => (LIGADA ? !!r.aprovacao && (r.estado === 'aguardando' || r.estado === 'interrompida') : r.estado === 'aguardando' && !!r.etapas.find((x) => x.estado === 'aguardando' && x.aprova));
const etapaParada = (r) => [...r.etapas].reverse().find((x) => x.estado === 'aguardando' && x.aprova);
/** O caminho da nota da entrega no cofre: o da ponte; sem ela, o da Memória de exemplo. */
const notaDa = (r) => r.entrega?.caminho || caminhoDaEntrega(r);

// ------------------------------------------------------------------ a caixa de entregas
function lista(el, app) {
  const { loja, svg, ha, esc } = app;
  let f = { tipo: null, ver: 'novas', q: '' };
  if (!loja.novas().length) f.ver = 'todas';
  el.innerHTML = `
    <div class="titulo-pag"><div><h1>Entregas</h1><p class="suave">O que o Claude deixou pronto para você. Os resultados moram aqui, no LifeOS.</p></div>
      <div class="acoes"><button class="btn" id="en-lidas" data-tour="entregas.lidas">${svg('check')}Marcar tudo como lido</button><button class="btn pri" id="en-pedir" data-tour="entregas.pedir">${svg('sparkle')}Pedir algo</button></div></div>
    <div id="en-preparo" data-tour="entregas.preparo"></div>
    <div class="colunas esq">
      <aside data-tour="entregas.tipos"><nav class="menu-lat" id="en-menu"></nav></aside>
      <div>
        <div class="filtros" data-tour="entregas.filtros">
          <label class="campo" data-tour="entregas.busca">${svg('search')}<input id="en-q" placeholder="Buscar nas entregas" autocomplete="off"></label>
          <div class="seg" id="en-ver" data-tour="entregas.ver"><button data-v="novas">Novas<sup class="pot" data-pot="novas"></sup></button><button data-v="ok">Esperam seu ok<sup class="pot" data-pot="ok"></sup></button><button data-v="todas">Todas<sup class="pot" data-pot="todas"></sup></button></div>
        </div>
        <div class="caixa" data-tour="entregas.lista"><div id="en-lista"></div></div>
      </div>
    </div>`;
  const desenhar = () => {
    const lente = dominio(loja.lente);
    const todas = loja.entregas().filter((r) => loja.naLente(dominioDa(r)));
    const casa = (r) => (!f.tipo || r.entrega.tipo === f.tipo) && (!f.q || `${r.entrega.titulo} ${r.entrega.resumo} ${r.fluxo || ''}`.toLowerCase().includes(f.q));
    const base = todas.filter(casa);
    const grupos = { novas: base.filter((r) => !r.entrega.lida), ok: base.filter(esperaOk), todas: base };
    const COR = { novas: 'marca', ok: 'feito' };
    el.querySelectorAll('#en-ver button').forEach((b) => b.classList.toggle('on', b.dataset.v === f.ver));
    el.querySelectorAll('#en-ver [data-pot]').forEach((s) => { const n = grupos[s.dataset.pot].length; s.textContent = n; s.className = 'pot ' + (n ? COR[s.dataset.pot] || '' : 'zero'); });
    // a lateral conta o que a vista de cima mostra (Novas, Esperam seu ok ou Todas, e a busca): em "Novas" sem nada
    // novo, nada fica marcado. O tipo ou o domínio escolhido continua aparecendo, mesmo com zero.
    const daVista = (r) => (f.ver === 'novas' ? !r.entrega.lida : f.ver === 'ok' ? esperaOk(r) : true) && (!f.q || `${r.entrega.titulo} ${r.entrega.resumo} ${r.fluxo || ''}`.toLowerCase().includes(f.q));
    const naVista = todas.filter(daVista);
    const cont = (n) => (n ? `<span class="contador">${n}</span>` : '');
    el.querySelector('#en-menu').innerHTML = `<button class="${f.tipo ? '' : 'on'}" data-t="">${svg('box')}<span class="t">Todas as entregas</span>${cont(naVista.length)}</button><h4>Por tipo</h4>` +
      Object.entries(TIPOS_ENTREGA).map(([k, [nome, ic]]) => { const n = naVista.filter((r) => r.entrega.tipo === k).length;
        return n || f.tipo === k ? `<button class="${f.tipo === k ? 'on' : ''}" data-t="${k}">${svg(ic)}<span class="t">${nome}</span>${cont(n)}</button>` : ''; }).join('') +
      `<h4>Por domínio</h4>` + DOMINIOS.map((d) => { const n = loja.entregas().filter((r) => dominioDa(r) === d.id && daVista(r)).length;
        return n || loja.lente === d.id ? `<button class="${loja.lente === d.id ? 'on' : ''}" data-lente="${d.id}">${svg(d.ic)}<span class="t">${esc(d.nome)}</span>${cont(n)}</button>` : ''; }).join('') +
      (lente ? `<p class="p suave en-lente">Vendo só ${esc(lente.nome)}. <a href="#" data-lente="${lente.id}">Ver tudo</a></p>` : '');
    const vis = grupos[f.ver];
    el.querySelector('#en-lista').innerHTML = vis.map((r) => {
      const en = r.entrega, ap = esperaOk(r) && etapaParada(r);
      return `<div class="item en-item ${en.lida ? 'lida' : ''}">${svg(icTipo(en.tipo), 'en-ic ' + escA(en.tipo))}
        <div class="corpo"><a class="tit" href="#/entregas/${escA(r.id)}">${esc(en.titulo)}</a><div class="en-resumo">${esc(en.resumo)}</div>
          <div class="meta">${pilulaDominio(dominioDa(r), { lente: true })}<span>${esc(r.fluxo?.startsWith('/') || r.gatilho === 'rotina' ? r.fluxo : 'pedido seu')}</span><span>${ORIGEM[r.gatilho] || ''}</span>
            ${ap ? `<a class="rotulo feito" href="#/aprovacoes/${escA(r.id)}">falta o seu ok: ${esc(ap.aprova)}</a>` : ''}${r.decisao?.tipo === 'recusado' ? '<span class="rotulo">você recusou</span>' : ''}</div></div>
        <div class="fim">${en.lida ? '' : '<i class="en-nova" title="Nova"></i>'}<span>${ha(en.quando)}</span></div></div>`;
    }).join('') || `<div class="vazio">${svg('box')}<h3>${f.ver === 'novas' ? 'Você já viu tudo' : 'Nada por aqui'}</h3><p>${f.ver === 'novas' ? 'Não há entregas novas. As anteriores continuam em "Todas".' : 'Nenhuma entrega bate com esse filtro.'}</p></div>`;
    // o que ainda está sendo preparado: aparece antes de ficar pronto, sem virar aviso
    const prep = loja.execucoes.filter((r) => !r.entrega && ['rodando', 'fila'].includes(r.estado));
    el.querySelector('#en-preparo').innerHTML = prep.length ? `<div class="caixa en-prep"><div class="caixa-cab">${svg('giro', 'st atencao gira')}O Claude está preparando</div>${prep.map((r) => {
      const feitas = r.etapas.filter((e) => e.estado === 'feito').length, agora = r.etapas.find((e) => e.estado === 'rodando'), n = r.etapas.length;
      return `<a class="item compacto" href="#/entregas/${escA(r.id)}"><div class="corpo"><span class="tit">${esc(r.titulo)}</span><div class="meta"><span>${r.estado === 'fila' ? 'na fila' : esc(agora?.nome || 'começando')}</span></div></div>
        <div class="fim"><div class="barra" style="width:120px"><i style="width:${n ? (feitas / n) * 100 : 8}%"></i></div></div></a>`; }).join('')}</div>` : '';
  };
  desenhar();
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-t]'); if (t) { f.tipo = t.dataset.t || null; desenhar(); return; }
    const v = e.target.closest('#en-ver button'); if (v) { f.ver = v.dataset.v; desenhar(); return; }
    if (e.target.closest('#en-lidas')) { loja.lerTodas(); app.toast('Tudo marcado como lido'); }
    if (e.target.closest('#en-pedir')) app.abrirPaleta();
  });
  el.querySelector('#en-q').addEventListener('input', (e) => { f.q = e.target.value.trim().toLowerCase(); desenhar(); });
  return loja.em('muda', desenhar);
}

// ------------------------------------------------------------------ uma entrega: o resultado em si
function entrega(el, app) {
  const { loja, svg, params } = app;
  let r = loja.exec(params.id), parar = null, vivo = true;
  const montar = () => { if (!vivo) return; parar?.(); parar = mostrar(el, app, r); };
  if (r && !r.parcial) montar();
  else if (LIGADA && !String(params.id).startsWith('novo-')) {
    // fora do cache (uma entrega antiga, ou um pedido que acabou de nascer): busca na ponte
    el.innerHTML = `<div class="caixa"><div class="vazio">${svg('giro', 'gira')}<h3>Abrindo a entrega…</h3></div></div>`;
    garantir(params.id).then((x) => { r = x || r; if (r) montar(); else if (vivo) naoExiste(el, svg); });
  } else if (r) montar();
  else naoExiste(el, svg);
  return () => { vivo = false; parar?.(); };
}
const naoExiste = (el, svg) => { el.innerHTML = `<div class="caixa" data-tour="entrega.vazia"><div class="vazio">${svg('search')}<h3>Essa entrega não existe</h3><a class="btn" href="#/entregas">Ver as entregas</a></div></div>`; };

function mostrar(el, app, r) {
  const { loja, svg, st, ha, dur, usd, esc } = app;
  let tinha = null, lidaPedida = false;
  const desenhar = () => {
    const en = r.entrega, k = en ? JSON.stringify([en.id, en.tipo, en.titulo, en.resumo, en.md, en.onde, en.artefato, en.caminho]) : r.estado + r.etapas.map((e) => e.estado).join();
    if (tinha === k) { lateral(); aviso(); return; } // o documento não é redesenhado a cada batida (nem quando a ponte manda a mesma entrega de novo)
    tinha = k;
    if (!en) { // ainda não há resultado: mostra que está a caminho, sem jargão
      const feitas = r.etapas.filter((e) => e.estado === 'feito').length, n = r.etapas.length, parou = r.estado === 'cancelado', caiu = r.estado === 'interrompida', falhou = r.estado === 'erro';
      el.innerHTML = `<div class="titulo-pag"><div><h1>${esc(r.titulo)}</h1><p class="suave">${parou ? 'Você cancelou este pedido antes de ficar pronto.' : caiu ? 'A ponte reiniciou no meio deste pedido, antes de ficar pronto.' : falhou ? 'Este pedido parou antes de ficar pronto.' : 'O Claude está preparando. O resultado aparece aqui e você recebe um aviso quando estiver pronto.'}</p></div></div>
        <div class="caixa en-espera" data-tour="entrega.preparo"><div class="caixa-cab">${parou ? svg('parc', 'st neutro') + 'Cancelado' : caiu ? svg('parc', 'st atencao') + 'Interrompido' : falhou ? svg('xc', 'st perigo') + 'Falhou' : svg('giro', 'st atencao gira') + 'Em preparo'}<span class="suave p" style="font-weight:400">${feitas} de ${n} passos</span>
            <div class="barra direita" style="width:160px"><i style="width:${n ? (feitas / n) * 100 : 0}%"></i></div></div>
          ${r.etapas.map((e) => `<div class="item compacto">${st(e.estado)}<div class="corpo"><span class="tit">${esc(e.nome)}</span></div></div>`).join('')}</div>
        <p class="p suave" style="margin-top:12px" data-tour="entrega.registros">Quer ver os registros? <a href="#/atividade/${escA(r.id)}">Abrir a execução #${esc(r.id)}</a>.</p>`;
      app.hidratar(el);
      return;
    }
    if (!lidaPedida) { lidaPedida = true; loja.lerEntrega(r.id); }
    app.trilha([en.titulo]); // a trilha mostra o nome do resultado, e não o número da execução
    const nota = notaDa(r);
    if (nota) app.aberto?.([nota]); // o chat sabe que esta nota está aberta
    el.innerHTML = `
      <div class="titulo-pag en-cab"><div data-tour="entrega.cabecalho"><span class="rotulo en-tipo ${escA(en.tipo)}">${svg(icTipo(en.tipo))}${(TIPOS_ENTREGA[en.tipo] || TIPOS_ENTREGA.resposta)[0].split(' ').map((w) => w.replace(/s$/, '')).join(' ')}</span>
          <h1>${esc(en.titulo)}</h1><p class="suave">${esc(en.resumo)} · ${ha(en.quando)}</p></div>
        <div class="acoes" data-tour="entrega.onde">${en.tipo === 'problema' ? `<button class="btn" id="en-denovo">${svg('repetir')}Tentar de novo</button>` : ''}${(en.onde || []).map(([nome, rota], k) => `<a class="btn ${k ? '' : 'pri'}" href="#/${escA(String(rota).replace(/^#?\/?/, ''))}">${k ? svg('file') : ''}${esc(nome)}</a>`).join('')}</div></div>
      <div id="en-aviso" data-tour="entrega.ok"></div>
      <div class="colunas">
        <div class="pilha">${en.artefato ? `<section class="caixa en-art" data-tour="entrega.artefato">${artefatoEmbutido(en.artefato)}</section>` : ''}
        <article class="caixa" data-tour="entrega.doc"><div class="mem-md en-doc" id="en-doc">${markdown(en.md, esc, escA)}</div></article></div>
        <aside class="lateral">
          <section data-tour="entrega.ajuste"><h3>Não era bem isso?</h3>
            <textarea class="entrada" id="en-ajuste" rows="3" placeholder="Diga o que mudar: mais curto, outro dia, incluir…"></textarea>
            <button class="btn" id="en-refazer" style="margin-top:8px">${svg('sparkle')}Pedir ajuste</button></section>
          <section data-tour="entrega.como"><h3>Como foi feito</h3><dl class="pares" id="en-como"></dl>
            <details class="en-etapas" id="en-etapas"><summary>Os passos</summary><ul class="mini-lista" id="en-passos"></ul></details>
            <p class="p" style="margin-top:8px"><a href="#/atividade/${escA(r.id)}">Ver o passo a passo (execução #${esc(r.id)})</a></p></section>
          ${nota ? `<section data-tour="entrega.nota"><h3>No cofre</h3><p class="p suave">Esta entrega também é uma nota da Memória, ligada às notas que ela cita.</p><a class="btn p" href="#/memoria/${escA(nota)}" style="margin-top:8px">${svg('book')}Abrir como nota</a></section>` : ''}
        </aside>
      </div>`;
    app.hidratar(el);
    lateral(); aviso();
  };
  function aviso() {
    const a = el.querySelector('#en-aviso'); if (!a) return;
    const parada = esperaOk(r) ? etapaParada(r) : null, ok = r.etapas.find((x) => x.aprova);
    const caiu = r.estado === 'interrompida';
    const chave = parada ? 'ok' + r.estado : r.decisao ? [r.decisao.tipo, r.estado, r.decisao.editado ? 'e' : '', r.decisao.nota || ''].join('|') : '';
    if (a.dataset.k === chave) return;
    a.dataset.k = chave;
    const nota = r.decisao?.nota && !/^decisão tomada antes/.test(r.decisao.nota) ? ` Sua nota: “${esc(r.decisao.nota)}”.` : '';
    a.innerHTML = parada ? `<div class="aviso feito aprov">${svg('relc', 'st feito')}<div style="flex:1 1 220px;min-width:0"><b>Falta o seu ok: ${esc(parada.aprova)}</b><div class="p suave">${caiu
        ? 'A ponte reiniciou enquanto o Claude esperava você. Nada foi feito fora do LifeOS; aprovar roda de novo com esta decisão.'
        : 'O resultado acima já está pronto. Isto é o que o Claude quer fazer fora do LifeOS; nada foi feito ainda.'}</div></div>
        <div class="acoes"><a class="btn" href="#/aprovacoes/${escA(r.id)}">Revisar</a><button class="btn ok" id="en-aprovar">${svg('check')}${caiu ? 'Rodar de novo com esta decisão' : 'Aprovar'}</button></div></div>`
      : r.decisao?.tipo === 'aprovado' ? `<div class="aviso" id="en-decisao">${svg('okc', 'st sucesso')}<div>Você aprovou${r.decisao.editado ? ', com a sua edição' : ''}: <b>${esc(ok?.aprova || '')}</b>${r.estado === 'feito' ? '. Já foi feito.' : r.estado === 'interrompida' ? '. A ponte reiniciou antes de terminar.' : r.estado === 'erro' ? '. Não deu para terminar.' : '. O Claude está fazendo agora.'}${nota}</div></div>`
      : r.decisao?.tipo === 'recusado' ? `<div class="aviso" id="en-decisao">${svg('parc', 'st neutro')}<div>Você recusou: <b>${esc(ok?.aprova || '')}</b>. Nada foi feito fora do LifeOS.${nota}</div></div>` : '';
    a.style.marginBottom = a.innerHTML ? '16px' : '';
  }
  function lateral() {
    const c = el.querySelector('#en-como'); if (!c) return;
    const dom = dominioDa(r), modelo = r.modelo || '';
    c.innerHTML = `${dom ? `<dt>Domínio</dt><dd>${pilulaDominio(dom, { lente: true })}</dd>` : ''}<dt>Quem fez</dt><dd>${r.fluxo?.startsWith('/') ? `<a href="#/skills/${escA(encodeURIComponent(r.fluxo.slice(1)))}">${esc(r.fluxo)}</a>` : esc(r.fluxo || 'pedido seu')}</dd>
      <dt>Por quê</dt><dd>${ORIGEM[r.gatilho] || esc(r.gatilho || '')}</dd>${modelo ? `<dt>Modelo</dt><dd><i class="bolinha ${escA(modelo.toLowerCase())}"></i> ${esc(modelo)}</dd>` : ''}
      <dt>Levou</dt><dd>${r.fim ? dur(r) : 'em andamento'}</dd><dt>Usou do plano</dt><dd class="mono" title="${esc(tituloDoUso(r))}">${usoTxt({ usd }, r)}${LIGADA && usoTxt({ usd }, r) !== '—' ? ' <span class="suave">da semana</span>' : ''}</dd>`;
    const p = el.querySelector('#en-passos'), d = el.querySelector('#en-etapas');
    if (p) {
      const html = r.etapas.map((e) => `<li>${st(e.estado)}<span>${esc(e.nome)}</span></li>`).join('') || '<li class="suave p">Sem passos registrados.</li>';
      if (p.__h !== html) { p.innerHTML = html; p.__h = html; }
      d.querySelector('summary').textContent = `Os passos (${r.etapas.filter((e) => e.estado === 'feito').length} de ${r.etapas.length})`;
    }
  }
  desenhar();
  el.addEventListener('click', (e) => {
    if (e.target.closest('#en-aprovar')) {
      const item = AP.itemDe(r.id); if (!item) return;
      if (item.sit === 'interrompida') { const n = AP.rodarDeNovo(item); app.toast('Rodando de novo com esta decisão. Aviso quando estiver pronto.'); if (n) app.ir('entregas/' + n.id); return; }
      const editou = AP.aprovar(item);
      app.toast(editou ? 'Aprovado, com a sua edição. O Claude segue de onde parou.' : 'Aprovado. O Claude segue de onde parou.');
    } else if (e.target.closest('#en-refazer')) {
      const ta = el.querySelector('#en-ajuste'), t = ta.value.trim(); if (!t) { ta.focus(); return; }
      const b = e.target.closest('#en-refazer'); b.disabled = true;
      pedirAjuste(r, t).then((n) => { app.toast('Pedido de ajuste enviado. Aviso quando estiver pronto.'); if (n?.id) app.ir('entregas/' + n.id); },
        (err) => { b.disabled = false; app.toast(`O ajuste não chegou ao Claude: ${esc(err?.message || 'a ponte recusou.')}`, 6000, { erro: true }); });
    } else if (e.target.closest('#en-denovo')) { const n = loja.reexecutar(r.id); app.toast('Tentando de novo. Aviso quando estiver pronto.'); if (n) app.ir('entregas/' + n.id); }
  });
  return loja.em('muda', desenhar);
}

/** O artefato embutido: o módulo de artefatos monta o `iframe[data-art]` (com a ponte, da origem isolada `/v/:slug/:n`). */
const artefatoEmbutido = (art) => `<iframe class="art-frame" data-art="${escA(String(art).split('@')[0])}" title="O artefato"></iframe>`;

export const paginas = [
  { classe: 'tela-cheia', rota: 'entregas', area: 'entregas', titulo: null, render: lista,
    tour: { nome: 'Entregas', resumo: 'A caixa de entrada dos resultados: planos, resumos, achados, relatórios, rascunhos, respostas, coisas novas, artefatos e problemas que o Claude deixou prontos. Uma entrega é o resultado em si, e não o aviso de que uma skill rodou. É aqui que você lê o que ele fez; nada disso vai para fora do LifeOS.', regioes: [
      { sel: '#abas a[data-area="entregas"]', titulo: 'A aba e o contador', tipo: ['A'], voce: 'Chega aqui pela aba Entregas ou pelo atalho `g` e depois `e`. O número laranja é quantas entregas você ainda não abriu.', claude: 'Nada: é contagem. O número sobe quando ele publica um resultado e desce quando você abre.', como: 'conta as entregas não lidas de todos os domínios (o campo `lida` de cada uma, guardado pela ponte); sem nenhuma, o número some' },
      { sel: '#btn-notif', titulo: 'O aviso de cada resultado', tipo: ['A', 'B', 'C'], voce: 'Clica no sino para ver os 6 avisos mais recentes; cada um leva à entrega (ou à aprovação) de que fala. Abrir o sino marca todos como lidos. No fim, "Ver todas as entregas" volta para cá.', claude: 'Avisa quando há um resultado: a manchete e o resumo, nunca "a skill rodou". Também avisa quando uma rotina parou esperando o seu ok e quando terminou o que você aprovou.', como: 'além do sino, um aviso rápido aparece no canto por 6 segundos, com "Abrir"; se o pedido saiu do chat, o chat também avisa' },
      { sel: '[data-tour="entregas.lidas"]', titulo: 'Marcar tudo como lido', tipo: ['A'], voce: 'Um clique marca todas as entregas como lidas (todas mesmo, não só as do filtro) e zera o contador da aba. Para marcar uma só, basta abri-la.', claude: 'Nada: é só o front.', como: '`POST /api/entregas/lidas`; a ponte guarda o lido e o contador desce na hora' },
      { sel: '[data-tour="entregas.pedir"]', titulo: 'Pedir algo', tipo: ['B'], voce: 'Leva o cursor para o chat flutuante (o mesmo que `/` ou `Ctrl` `K`). Escreva o pedido, ou `/` e o nome de uma skill, e aperte Enter.', claude: 'Recebe o pedido, trabalha e publica o resultado aqui. O chat mostra "Acompanhar o pedido" e avisa quando ficar pronto. Num pedido seu ele não para em Aprovações: o seu pedido já é o ok.', como: 'o pedido precisa começar com um verbo de ação (resuma, planeje, crie…) ou com `/`; uma pergunta solta é respondida no próprio chat' },
      { sel: '[data-tour="entregas.preparo"]', titulo: 'O que está a caminho', tipo: ['B', 'C'], voce: 'Vê o que o Claude ainda está preparando: o nome do pedido, o passo atual (ou "na fila") e a barra de progresso. Clique numa linha para acompanhar os passos. Não precisa ficar olhando: quando ficar pronto, vira uma entrega e você recebe o aviso.', claude: 'Trabalha no pedido. Só avisa quando há um resultado para ler.', como: 'cada pedido é uma execução da ponte (`POST /api/execucoes`); poucas rodam ao mesmo tempo e as outras esperam na fila; a caixa some quando não há nada em preparo' },
      { sel: '[data-tour="entregas.tipos"]', titulo: 'Por tipo e por domínio', tipo: ['A'], voce: 'Filtra por tipo de resultado (planos, resumos, achados, relatórios, rascunhos, respostas, coisas novas, artefatos, problemas; só aparecem os que têm entrega) ou por domínio da vida (trabalho, saúde, finanças…). "Todas as entregas" tira o filtro de tipo. Clicar de novo no domínio, ou em "Ver tudo", tira o de domínio.', claude: 'Nada: é um filtro.', como: 'o filtro de domínio vale só nesta tela e não fica guardado: ao trocar de área ele some', experimente: 'Clique em "Achados" e depois em "Todas as entregas".' },
      { sel: '[data-tour="entregas.busca"]', titulo: 'Buscar', tipo: ['A'], voce: 'Digita e a lista filtra na hora, pela manchete, pelo resumo e pelo nome da skill ou rotina que fez. A busca soma com o tipo, o domínio e a aba escolhida.', claude: 'Nada: é um filtro.' },
      { sel: '[data-tour="entregas.ver"]', titulo: 'Novas, esperando seu ok e todas', tipo: ['A'], voce: 'Alterna entre o que você ainda não leu, o que depende de uma aprovação sua e tudo. O número pequeno no alto é a quantidade em cada um, já com os outros filtros.', claude: 'Nada: é um filtro.', como: 'a tela abre em "Novas"; se não houver nenhuma, abre em "Todas"', experimente: 'Clique em "Todas".' },
      { sel: '[data-tour="entregas.lista"]', titulo: 'Os resultados', tipo: ['B', 'C'], voce: 'Lê a manchete e o resumo de cada entrega, da mais nova para a mais antiga, e clica na manchete para abrir. Se nada bate com o filtro, a lista diz "Nada por aqui"; com "Novas" vazia, "Você já viu tudo".', claude: 'Escreve cada entrega quando termina um trabalho: o que ele achou ou preparou, em linguagem de gente.', como: 'cada entrega é uma nota em `entregas/AAAA-MM-DD-<assunto>.md`, gravada pela ferramenta `mcp__lifeos__entregar` (ou pela ponte no fim da execução); a lista vem de `GET /api/entregas` e chega ao vivo pelo SSE', experimente: 'Abra a primeira entrega da lista.' },
      { sel: '#en-lista .en-item', titulo: 'Uma entrega na lista', tipo: ['A'], voce: 'Em cada linha: o ícone do tipo, a manchete (em negrito enquanto não lida), o resumo, o domínio (clique para ver só ele), quem fez (a skill, a rotina ou "pedido seu") e por quê (você pediu, a partir de uma tarefa, ou feito sozinho numa rotina). À direita, o ponto laranja das novas e há quanto tempo chegou.', claude: 'Nada: são os dados da entrega.' },
      { sel: '#en-lista .en-item a.rotulo.feito', titulo: 'Falta o seu ok', tipo: ['C'], voce: 'Quando a entrega traz esta etiqueta roxa, o resultado já está pronto para ler, mas uma rotina (ou uma tarefa que você delegou) parou antes de agir fora do LifeOS e espera você. Clique nela para ir direto à revisão em Aprovações. Depois de recusar, a linha passa a dizer "você recusou".', claude: 'Publica o resultado e para antes de agir. Só segue depois da sua resposta.' },
      { sel: '[data-tour="topo.comando"]', titulo: 'O chat conhece esta tela', tipo: ['B'], voce: 'O chat flutuante mostra "Entregas" como contexto. Pergunte ou peça algo sobre os resultados; o × na etiqueta tira a tela do contexto.', claude: 'Responde olhando esta tela e o LifeOS inteiro. Um pedido vira trabalho e volta para cá como entrega.' },
    ] } },
  { classe: 'tela-cheia', rota: 'entregas/:id', area: 'entregas', titulo: (p) => { const r = LOJA.exec(p.id); return [r?.entrega?.titulo || r?.titulo || `#${p.id}`]; }, render: entrega,
    tour: { nome: 'Uma entrega', resumo: 'O resultado em si: o plano, o resumo ou o achado, escrito para você ler. Abrir a página já marca a entrega como lida. Os dados de controle (modelo, uso do plano, passo a passo) ficam de lado.', regioes: [
      { sel: '[data-tour="entrega.vazia"]', titulo: 'Uma entrega que não existe', tipo: ['A'], voce: 'O endereço aponta para uma entrega que não está no LifeOS (o número está errado, ou a execução foi apagada). "Ver as entregas" volta para a lista.', claude: 'Nada: não há resultado com esse número.', como: 'a página procura a execução no cache e, se não achar, pergunta à ponte (`GET /api/execucoes/<id>`)' },
      { sel: '[data-tour="entrega.preparo"]', titulo: 'Ainda em preparo', tipo: ['B', 'C'], voce: 'Acompanha os passos enquanto o resultado não chega: quantos já foram, a barra e o estado de cada um. Pode sair da página: o aviso vem quando estiver pronto. Se o pedido foi cancelado, a caixa diz "Cancelado" e fica assim.', claude: 'Segue os passos da skill. Quando termina, esta mesma página vira o resultado.' },
      { sel: '[data-tour="entrega.registros"]', titulo: 'Abrir a execução', tipo: ['A'], voce: 'Clica para ver os registros deste pedido em Atividade (é lá que dá para cancelar).', claude: 'Nada: é um link.' },
      { sel: '[data-tour="entrega.cabecalho"]', titulo: 'O que é esta entrega', tipo: ['B', 'C'], voce: 'Lê o tipo (plano, resumo, achado, relatório, rascunho, resposta, coisa nova, artefato ou problema), a manchete, o resumo em uma linha e há quanto tempo chegou. A trilha no alto mostra o nome do resultado, e não o número da execução.', claude: 'Escreve a manchete e o resumo: são os mesmos textos do aviso.', como: 'abrir a página marca a entrega como lida (`POST /api/entregas/<id>/lida`) e baixa o contador da aba; não há como voltar para não lida' },
      { sel: '#en-denovo', titulo: 'Tentar de novo', tipo: ['B'], voce: 'Só aparece quando a entrega é um problema. Um clique pede o mesmo trabalho de novo e leva você à página do pedido novo.', claude: 'Roda de novo, do começo, e publica outra entrega. Esta continua guardada.', como: 'a nova tentativa mantém a origem da primeira: o que veio de uma rotina continua sendo de rotina e, se tiver uma ação fora do LifeOS, para de novo em Aprovações' },
      { sel: '[data-tour="entrega.onde"]', titulo: 'Onde isto mora', tipo: ['A'], voce: 'Abre o lugar do app onde o resultado é usado (a Agenda, o E-mail, Finanças…) ou a nota da memória onde ele ficou guardado. O primeiro botão, em laranja, é o destino principal; os outros, com ícone de arquivo, são as notas.', claude: 'Guarda o resultado na memória e atualiza o app correspondente.' },
      { sel: '[data-tour="entrega.ok"]', titulo: 'Falta o seu ok', tipo: ['C'], voce: 'Aparece quando uma rotina (ou uma tarefa que você delegou) parou antes de agir fora do LifeOS (enviar, pagar, criar um evento). Num pedido que você mesmo fez, a faixa não aparece: o pedido já é o ok. "Aprovar" libera na hora; "Revisar" abre a página completa em Aprovações, onde dá para editar ou recusar. Depois da decisão, a faixa passa a dizer o que você decidiu e se já foi feito.', claude: 'Espera. Só age depois da sua resposta; se você recusar, nada sai do LifeOS.' },
      { sel: '[data-tour="entrega.artefato"]', titulo: 'O artefato, rodando aqui', tipo: ['B', 'C'], voce: 'Quando o resultado é ou traz um artefato (um gráfico, uma página, uma linha do tempo), você o usa aqui mesmo, sem sair da entrega.', claude: 'Monta o artefato a partir das suas notas e o embute acima do texto.', como: 'o artefato mora em `artefatos/<slug>/` e roda numa caixa isolada (outra porta da ponte, sem acesso ao app); os botões do alto levam até ele' },
      { sel: '[data-tour="entrega.doc"]', titulo: 'O resultado', tipo: ['B', 'C'], voce: 'Lê o que o Claude preparou: títulos, listas, tabelas e caixas de marcar. Os nomes de notas em azul abrem a nota na Memória. É o conteúdo, e não um aviso de que algo rodou.', claude: 'Escreve o resultado completo aqui, e não em outro aplicativo.', como: 'o texto é o Markdown da nota, mostrado sem HTML cru; as caixas de marcar são só para a leitura: a marca não fica guardada' },
      { sel: '[data-tour="entrega.ajuste"]', titulo: 'Pedir ajuste', tipo: ['B'], voce: 'Escreve o que mudar e clica em "Pedir ajuste". Com o campo vazio, nada é enviado.', claude: 'Refaz com o seu ajuste, no mesmo modelo, e publica uma entrega nova. Se o resultado veio de uma skill, é ela que roda de novo, com o que você escreveu. Esta entrega não é apagada.', como: '`POST /api/entregas/<id>/ajuste` abre a execução nova com a mesma origem: o ajuste de um pedido seu segue direto; o de uma rotina para de novo em Aprovações se tiver uma ação fora do LifeOS', experimente: 'Escreva "mais curto" e clique em Pedir ajuste.' },
      { sel: '[data-tour="entrega.como"]', titulo: 'Como foi feito', tipo: ['A'], voce: 'Se quiser, confere o domínio (clique para ver só ele), quem fez (o nome da skill abre a página dela), por que rodou, o modelo, quanto levou e quanto usou do limite da semana (uma estimativa). "Os passos" abre a lista das etapas; o link abre o passo a passo da execução em Atividade.', claude: 'Registra tudo, mas não te incomoda com isso.', como: 'o uso é o custo que o Claude informa no fim da execução, como fração do limite da semana: é uma estimativa, não a conta do plano' },
      { sel: '[data-tour="entrega.nota"]', titulo: 'No cofre', tipo: ['A'], voce: 'Abre a mesma entrega como nota da Memória, na pasta `entregas/`, com as propriedades e as ligações para as notas que ela cita.', claude: 'Guarda cada entrega como um arquivo de texto e mantém a decisão em dia na nota (aprovada, editada, recusada).', como: 'é o arquivo que a ponte gravou no cofre; dá para abrir em qualquer editor' },
      { sel: '[data-tour="topo.comando"]', titulo: 'Perguntar sobre esta entrega', tipo: ['B'], voce: 'O chat flutuante mostra "Entregas › nome da entrega" como contexto. Pergunte sobre o resultado ou peça algo a partir dele; o × na etiqueta tira a tela do contexto.', claude: 'Lê o começo do texto desta entrega junto com a sua pergunta. Um pedido vira outra entrega.' },
    ] } },
];
