// Entregas: o RESULTADO do que o Claude fez (o plano, o resumo, o achado), morando no LifeOS. É a caixa de entrada dos
// resultados e a página de cada um. Como ele chegou lá (execução, custo, registros) é controle: fica num link discreto.
import { TIPOS_ENTREGA } from '../dados/entregas.js';
import { DOMINIOS, dominio, pilulaDominio } from '../dados/dominios.js';
import { loja as LOJA } from '../loja.js';
import { ARQUIVOS } from '../dados/memoria.js';
import { caminhoDaEntrega } from '../dados/cofre.js';

const acharNota = (n) => ARQUIVOS.find((a) => a.c === n || a.c === n + '.md' || a.c.endsWith('/' + n + '.md') || a.c.endsWith('/' + n))?.c;

const ORIGEM = { rotina: 'feito sozinho, numa rotina', tarefa: 'a partir de uma tarefa', 'você': 'você pediu' };
const icTipo = (t) => (TIPOS_ENTREGA[t] || TIPOS_ENTREGA.resposta)[1];

// markdown mínimo (mesmas marcas e classes do leitor da Memória): títulos, tabelas, listas, caixas de marcar
function md(txt, esc) {
  const linha = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, n, ap) => { const c = acharNota(n.trim()); return c ? `<a href="#/memoria/${c}">${ap || n.split('/').pop().replace(/\.md$/, '')}</a>` : `<i>${ap || n}</i>`; })
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>');
  const ls = txt.split('\n'), out = [];
  let i = 0;
  while (i < ls.length) {
    const l = ls[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = /^(#{2,3})\s+(.*)/.exec(l))) { out.push(`<h${m[1].length}>${linha(m[2])}</h${m[1].length}>`); i++; continue; }
    if (l.startsWith('|')) {
      const linhas = [];
      while (i < ls.length && ls[i].startsWith('|')) linhas.push(ls[i++]);
      const cels = (s) => s.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const corpo = linhas.filter((s, k) => !(k === 1 && /^[\s|:-]+$/.test(s))), cab = cels(corpo[0]);
      out.push(`<div class="mem-rolagem"><table>${cab.some(Boolean) ? `<thead><tr>${cab.map((c) => `<th>${linha(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${corpo.slice(1).map((s) => `<tr>${cels(s).map((c) => `<td>${linha(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^(- |\d+\. )/.test(l)) {
      const ord = /^\d/.test(l), itens = [];
      while (i < ls.length && /^(- |\d+\. )/.test(ls[i])) {
        const s = ls[i++].replace(/^(- |\d+\. )/, ''), c = /^\[( |x)\]\s+(.*)/.exec(s);
        itens.push(c ? `<li class="chk"><input type="checkbox" ${c[1] === 'x' ? 'checked' : ''}><span>${linha(c[2])}</span></li>` : `<li>${linha(s)}</li>`);
      }
      out.push(`<${ord ? 'ol' : 'ul'}>${itens.join('')}</${ord ? 'ol' : 'ul'}>`);
      continue;
    }
    out.push(`<p>${linha(l)}</p>`); i++;
  }
  return out.join('');
}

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
    const todas = loja.entregas().filter((r) => loja.naLente(loja.dominioDe(r)));
    const casa = (r) => (!f.tipo || r.entrega.tipo === f.tipo) && (!f.q || (r.entrega.titulo + r.entrega.resumo + r.fluxo).toLowerCase().includes(f.q));
    const base = todas.filter(casa);
    const grupos = { novas: base.filter((r) => !r.entrega.lida), ok: base.filter((r) => r.estado === 'aguardando'), todas: base };
    const COR = { novas: 'marca', ok: 'feito' };
    el.querySelectorAll('#en-ver button').forEach((b) => b.classList.toggle('on', b.dataset.v === f.ver));
    el.querySelectorAll('#en-ver [data-pot]').forEach((s) => { const n = grupos[s.dataset.pot].length; s.textContent = n; s.className = 'pot ' + (n ? COR[s.dataset.pot] || '' : 'zero'); });
    el.querySelector('#en-menu').innerHTML = `<button class="${f.tipo ? '' : 'on'}" data-t="">${svg('box')}<span class="t">Todas as entregas</span><span class="contador">${todas.length}</span></button><h4>Por tipo</h4>` +
      
      Object.entries(TIPOS_ENTREGA).map(([k, [nome, ic]]) => { const n = todas.filter((r) => r.entrega.tipo === k).length;
        return n ? `<button class="${f.tipo === k ? 'on' : ''}" data-t="${k}">${svg(ic)}<span class="t">${nome}</span><span class="contador">${n}</span></button>` : ''; }).join('') +
      `<h4>Por domínio</h4>` + DOMINIOS.map((d) => { const n = loja.entregas().filter((r) => loja.dominioDe(r) === d.id).length;
        return n ? `<button class="${loja.lente === d.id ? 'on' : ''}" data-lente="${d.id}">${svg(d.ic)}<span class="t">${d.nome}</span><span class="contador">${n}</span></button>` : ''; }).join('') +
      (lente ? `<p class="p suave en-lente">Vendo só ${lente.nome}. <a href="#" data-lente="${lente.id}">Ver tudo</a></p>` : '');
    const vis = grupos[f.ver];
    el.querySelector('#en-lista').innerHTML = vis.map((r) => {
      const en = r.entrega, ap = r.estado === 'aguardando' && r.etapas.find((x) => x.estado === 'aguardando');
      return `<div class="item en-item ${en.lida ? 'lida' : ''}">${svg(icTipo(en.tipo), 'en-ic ' + en.tipo)}
        <div class="corpo"><a class="tit" href="#/entregas/${r.id}">${esc(en.titulo)}</a><div class="en-resumo">${esc(en.resumo)}</div>
          <div class="meta">${pilulaDominio(loja.dominioDe(r), { lente: true })}<span>${esc(r.fluxo.startsWith('/') || r.gatilho === 'rotina' ? r.fluxo : 'pedido seu')}</span><span>${ORIGEM[r.gatilho] || ''}</span>
            ${ap ? `<a class="rotulo feito" href="#/aprovacoes/${r.id}">falta o seu ok: ${esc(ap.aprova)}</a>` : ''}${r.decisao?.tipo === 'recusado' ? '<span class="rotulo">você recusou</span>' : ''}</div></div>
        <div class="fim">${en.lida ? '' : '<i class="en-nova" title="Nova"></i>'}<span>${ha(en.quando)}</span></div></div>`;
    }).join('') || `<div class="vazio">${svg('box')}<h3>${f.ver === 'novas' ? 'Você já viu tudo' : 'Nada por aqui'}</h3><p>${f.ver === 'novas' ? 'Não há entregas novas. As anteriores continuam em "Todas".' : 'Nenhuma entrega bate com esse filtro.'}</p></div>`;
    // o que ainda está sendo preparado: aparece antes de ficar pronto, sem virar aviso
    const prep = loja.execucoes.filter((r) => !r.entrega && ['rodando', 'fila'].includes(r.estado));
    el.querySelector('#en-preparo').innerHTML = prep.length ? `<div class="caixa en-prep"><div class="caixa-cab">${svg('giro', 'st atencao gira')}O Claude está preparando</div>${prep.map((r) => {
      const feitas = r.etapas.filter((e) => e.estado === 'feito').length, agora = r.etapas.find((e) => e.estado === 'rodando');
      return `<a class="item compacto" href="#/entregas/${r.id}"><div class="corpo"><span class="tit">${esc(r.titulo)}</span><div class="meta"><span>${r.estado === 'fila' ? 'na fila' : esc(agora?.nome || 'começando')}</span></div></div>
        <div class="fim"><div class="barra" style="width:120px"><i style="width:${(feitas / r.etapas.length) * 100}%"></i></div></div></a>`; }).join('')}</div>` : '';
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
  const { loja, svg, st, ha, dur, usd, esc, params } = app;
  const r = loja.exec(params.id);
  if (!r) { el.innerHTML = `<div class="caixa"><div class="vazio">${svg('search')}<h3>Essa entrega não existe</h3><a class="btn" href="#/entregas">Ver as entregas</a></div></div>`; return null; }
  let tinha = null;
  const desenhar = () => {
    const en = r.entrega;
    if (en && tinha === en) { lateral(); aviso(); return; } // o documento não é redesenhado a cada batida
    tinha = en;
    if (!en) { // ainda não há resultado: mostra que está a caminho, sem jargão
      const feitas = r.etapas.filter((e) => e.estado === 'feito').length, parou = r.estado === 'cancelado';
      el.innerHTML = `<div class="titulo-pag"><div><h1>${esc(r.titulo)}</h1><p class="suave">${parou ? 'Você cancelou este pedido antes de ficar pronto.' : 'O Claude está preparando. O resultado aparece aqui e você recebe um aviso quando estiver pronto.'}</p></div></div>
        <div class="caixa en-espera" data-tour="entrega.preparo"><div class="caixa-cab">${parou ? svg('parc', 'st neutro') + 'Cancelado' : svg('giro', 'st atencao gira') + 'Em preparo'}<span class="suave p" style="font-weight:400">${feitas} de ${r.etapas.length} passos</span>
            <div class="barra direita" style="width:160px"><i style="width:${(feitas / r.etapas.length) * 100}%"></i></div></div>
          ${r.etapas.map((e) => `<div class="item compacto">${st(e.estado)}<div class="corpo"><span class="tit">${esc(e.nome)}</span></div></div>`).join('')}</div>
        <p class="p suave" style="margin-top:12px" data-tour="entrega.registros">Quer ver os registros? <a href="#/atividade/${r.id}">Abrir a execução #${r.id}</a>.</p>`;
      app.hidratar(el);
      return;
    }
    loja.lerEntrega(r.id);
    app.trilha([en.titulo]); // a trilha mostra o nome do resultado, e não o número da execução
    el.innerHTML = `
      <div class="titulo-pag en-cab"><div data-tour="entrega.cabecalho"><span class="rotulo en-tipo ${en.tipo}">${svg(icTipo(en.tipo))}${(TIPOS_ENTREGA[en.tipo] || TIPOS_ENTREGA.resposta)[0].split(' ').map((w) => w.replace(/s$/, '')).join(' ')}</span>
          <h1>${esc(en.titulo)}</h1><p class="suave">${esc(en.resumo)} · ${ha(en.quando)}</p></div>
        <div class="acoes" data-tour="entrega.onde">${en.tipo === 'problema' ? `<button class="btn" id="en-denovo">${svg('repetir')}Tentar de novo</button>` : ''}${en.onde.map(([nome, rota], k) => `<a class="btn ${k ? '' : 'pri'}" href="#/${rota}">${k ? svg('file') : ''}${esc(nome)}</a>`).join('')}</div></div>
      <div id="en-aviso" data-tour="entrega.ok"></div>
      <div class="colunas">
        <div class="pilha">${en.artefato ? `<section class="caixa en-art" data-tour="entrega.artefato"><iframe class="art-frame" data-art="${esc(en.artefato)}" title="O artefato"></iframe></section>` : ''}
        <article class="caixa" data-tour="entrega.doc"><div class="mem-md en-doc" id="en-doc">${md(en.md, esc)}</div></article></div>
        <aside class="lateral">
          <section data-tour="entrega.ajuste"><h3>Não era bem isso?</h3>
            <textarea class="entrada" id="en-ajuste" rows="3" placeholder="Diga o que mudar: mais curto, outro dia, incluir…"></textarea>
            <button class="btn" id="en-refazer" style="margin-top:8px">${svg('sparkle')}Pedir ajuste</button></section>
          <section data-tour="entrega.como"><h3>Como foi feito</h3><dl class="pares" id="en-como"></dl>
            <p class="p" style="margin-top:8px"><a href="#/atividade/${r.id}">Ver o passo a passo (execução #${r.id})</a></p></section>
          ${caminhoDaEntrega(r) ? `<section data-tour="entrega.nota"><h3>No cofre</h3><p class="p suave">Esta entrega também é uma nota da Memória, ligada às notas que ela cita.</p><a class="btn p" href="#/memoria/${caminhoDaEntrega(r)}" style="margin-top:8px">${svg('book')}Abrir como nota</a></section>` : ''}
        </aside>
      </div>`;
    app.hidratar(el);
    lateral(); aviso();
  };
  function aviso() {
    const a = el.querySelector('#en-aviso'); if (!a) return;
    const e = r.etapas.find((x) => x.estado === 'aguardando'), chave = e ? 'ok' : r.decisao ? r.decisao.tipo + r.estado : '';
    if (a.dataset.k === chave) return;
    a.dataset.k = chave;
    const ok = r.etapas.find((x) => x.aprova);
    a.innerHTML = e ? `<div class="aviso feito aprov">${svg('relc', 'st feito')}<div style="flex:1 1 220px;min-width:0"><b>Falta o seu ok: ${esc(e.aprova)}</b><div class="p suave">O resultado acima já está pronto. Isto é o que o Claude quer fazer fora do LifeOS; nada foi feito ainda.</div></div>
        <div class="acoes"><a class="btn" href="#/aprovacoes/${r.id}">Revisar</a><button class="btn ok" id="en-aprovar">${svg('check')}Aprovar</button></div></div>`
      : r.decisao?.tipo === 'aprovado' ? `<div class="aviso">${svg('okc', 'st sucesso')}<div>Você aprovou: <b>${esc(ok?.aprova || '')}</b>${r.estado === 'feito' ? '. Já foi feito.' : '. O Claude está fazendo agora.'}</div></div>`
      : r.decisao?.tipo === 'recusado' ? `<div class="aviso">${svg('parc', 'st neutro')}<div>Você recusou: <b>${esc(ok?.aprova || '')}</b>. Nada foi feito fora do LifeOS.</div></div>` : '';
    if (a.innerHTML) a.style.marginBottom = '16px';
  }
  function lateral() {
    const c = el.querySelector('#en-como'); if (!c) return;
    c.innerHTML = `${loja.dominioDe(r) ? `<dt>Domínio</dt><dd>${pilulaDominio(loja.dominioDe(r), { lente: true })}</dd>` : ''}<dt>Quem fez</dt><dd>${r.fluxo.startsWith('/') ? `<a href="#/skills/${encodeURIComponent(r.fluxo.slice(1))}">${esc(r.fluxo)}</a>` : esc(r.fluxo)}</dd>
      <dt>Por quê</dt><dd>${ORIGEM[r.gatilho] || r.gatilho}</dd><dt>Modelo</dt><dd><i class="bolinha ${r.modelo.toLowerCase()}"></i> ${r.modelo}</dd>
      <dt>Levou</dt><dd>${r.fim ? dur(r) : 'em andamento'}</dd><dt>Usou do plano</dt><dd class="mono" title="do limite da semana">${usd(r.custo)}</dd>`;
  }
  desenhar();
  el.addEventListener('click', (e) => {
    if (e.target.closest('#en-aprovar')) { loja.aprovar(r.id); document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'aprovar' })); app.toast('Aprovado. O Claude segue de onde parou.'); }
    else if (e.target.closest('#en-refazer')) {
      const t = el.querySelector('#en-ajuste').value.trim(); if (!t) { el.querySelector('#en-ajuste').focus(); return; }
      // sem dois-pontos colados (a loja reconhece a skill pela primeira palavra); o ajuste mantém a origem da entrega: o que era de rotina para de novo em Aprovações
      const n = loja.criar(`${r.fluxo.startsWith('/') ? r.fluxo : r.titulo} ${t}`, { modelo: r.modelo, gatilho: r.gatilho }); app.toast('Pedido de ajuste enviado. Aviso quando estiver pronto.'); app.ir('entregas/' + n.id);
    } else if (e.target.closest('#en-denovo')) { const n = loja.reexecutar(r.id); app.toast('Tentando de novo. Aviso quando estiver pronto.'); app.ir('entregas/' + n.id); }
  });
  return loja.em('muda', desenhar);
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'entregas', area: 'entregas', titulo: null, render: lista,
    tour: { nome: 'Entregas', resumo: 'A caixa de entrada dos resultados: planos, resumos, achados, relatórios, rascunhos, respostas, coisas novas, artefatos e problemas que o Claude deixou prontos. Uma entrega é o resultado em si, e não o aviso de que uma skill rodou. É aqui que você lê o que ele fez; nada disso vai para fora do LifeOS.', regioes: [
      { sel: '#abas a[data-area="entregas"]', titulo: 'A aba e o contador', tipo: ['A'], voce: 'Chega aqui pela aba Entregas ou pelo atalho `g` e depois `e`. O número laranja é quantas entregas você ainda não abriu.', claude: 'Nada: é contagem. O número sobe quando ele publica um resultado e desce quando você abre.', como: 'conta as entregas não lidas de todos os domínios; sem nenhuma, o número some' },
      { sel: '#btn-notif', titulo: 'O aviso de cada resultado', tipo: ['A', 'B', 'C'], voce: 'Clica no sino para ver os 6 avisos mais recentes; cada um leva à entrega (ou à aprovação) de que fala. Abrir o sino marca todos como lidos. No fim, "Ver todas as entregas" volta para cá.', claude: 'Avisa quando há um resultado: a manchete e o resumo, nunca "a skill rodou". Também avisa quando uma rotina parou esperando o seu ok e quando terminou o que você aprovou.', como: 'além do sino, um aviso rápido aparece no canto por 6 segundos, com "Abrir"; se o pedido saiu do chat, o chat também avisa' },
      { sel: '[data-tour="entregas.lidas"]', titulo: 'Marcar tudo como lido', tipo: ['A'], voce: 'Um clique marca todas as entregas como lidas (todas mesmo, não só as do filtro) e zera o contador da aba. Para marcar uma só, basta abri-la.', claude: 'Nada: é só o front.' },
      { sel: '[data-tour="entregas.pedir"]', titulo: 'Pedir algo', tipo: ['B'], voce: 'Leva o cursor para o chat flutuante (o mesmo que `/` ou `Ctrl` `K`). Escreva o pedido, ou `/` e o nome de uma skill, e aperte Enter.', claude: 'Recebe o pedido, trabalha e publica o resultado aqui. O chat mostra "Acompanhar o pedido" e avisa quando ficar pronto. Num pedido seu ele não para em Aprovações: o seu pedido já é o ok.', como: 'o pedido precisa começar com um verbo de ação (resuma, planeje, crie…) ou com `/`; uma pergunta solta é respondida no próprio chat' },
      { sel: '[data-tour="entregas.preparo"]', titulo: 'O que está a caminho', tipo: ['B', 'C'], voce: 'Vê o que o Claude ainda está preparando: o nome do pedido, o passo atual (ou "na fila") e a barra de progresso. Clique numa linha para acompanhar os passos. Não precisa ficar olhando: quando ficar pronto, vira uma entrega e você recebe o aviso.', claude: 'Trabalha no pedido. Só avisa quando há um resultado para ler.', como: 'neste protótipo, até dois pedidos rodam ao mesmo tempo e os outros esperam na fila; a caixa some quando não há nada em preparo' },
      { sel: '[data-tour="entregas.tipos"]', titulo: 'Por tipo e por domínio', tipo: ['A'], voce: 'Filtra por tipo de resultado (planos, resumos, achados, relatórios, rascunhos, respostas, coisas novas, artefatos, problemas; só aparecem os que têm entrega) ou por domínio da vida (trabalho, saúde, finanças…). "Todas as entregas" tira o filtro de tipo. Clicar de novo no domínio, ou em "Ver tudo", tira o de domínio.', claude: 'Nada: é um filtro.', como: 'o filtro de domínio vale só nesta tela e não fica guardado: ao trocar de área ele some', experimente: 'Clique em "Achados" e depois em "Todas as entregas".' },
      { sel: '[data-tour="entregas.busca"]', titulo: 'Buscar', tipo: ['A'], voce: 'Digita e a lista filtra na hora, pela manchete, pelo resumo e pelo nome da skill ou rotina que fez. A busca soma com o tipo, o domínio e a aba escolhida.', claude: 'Nada: é um filtro.' },
      { sel: '[data-tour="entregas.ver"]', titulo: 'Novas, esperando seu ok e todas', tipo: ['A'], voce: 'Alterna entre o que você ainda não leu, o que depende de uma aprovação sua e tudo. O número pequeno no alto é a quantidade em cada um, já com os outros filtros.', claude: 'Nada: é um filtro.', como: 'a tela abre em "Novas"; se não houver nenhuma, abre em "Todas"', experimente: 'Clique em "Todas".' },
      { sel: '[data-tour="entregas.lista"]', titulo: 'Os resultados', tipo: ['B', 'C'], voce: 'Lê a manchete e o resumo de cada entrega, da mais nova para a mais antiga, e clica na manchete para abrir. Se nada bate com o filtro, a lista diz "Nada por aqui"; com "Novas" vazia, "Você já viu tudo".', claude: 'Escreve cada entrega quando termina um trabalho: o que ele achou ou preparou, em linguagem de gente.', como: 'cada entrega é um arquivo de texto na memória; a página só o mostra', experimente: 'Abra a primeira entrega da lista.' },
      { sel: '#en-lista .en-item', titulo: 'Uma entrega na lista', tipo: ['A'], voce: 'Em cada linha: o ícone do tipo, a manchete (em negrito enquanto não lida), o resumo, o domínio (clique para ver só ele), quem fez (a skill, a rotina ou "pedido seu") e por quê (você pediu, a partir de uma tarefa, ou feito sozinho numa rotina). À direita, o ponto laranja das novas e há quanto tempo chegou.', claude: 'Nada: são os dados da entrega.' },
      { sel: '#en-lista .en-item a.rotulo.feito', titulo: 'Falta o seu ok', tipo: ['C'], voce: 'Quando a entrega traz esta etiqueta roxa, o resultado já está pronto para ler, mas uma rotina (ou uma tarefa que você delegou) parou antes de agir fora do LifeOS e espera você. Clique nela para ir direto à revisão em Aprovações. Depois de recusar, a linha passa a dizer "você recusou".', claude: 'Publica o resultado e para antes de agir. Só segue depois da sua resposta.' },
      { sel: '[data-tour="topo.comando"]', titulo: 'O chat conhece esta tela', tipo: ['B'], voce: 'O chat flutuante mostra "Entregas" como contexto. Pergunte ou peça algo sobre os resultados; o × na etiqueta tira a tela do contexto.', claude: 'Responde olhando esta tela e o LifeOS inteiro. Um pedido vira trabalho e volta para cá como entrega.' },
    ] } },
  { classe: 'tela-cheia', rota: 'entregas/:id', area: 'entregas', titulo: (p) => { const r = LOJA.exec(p.id); return [r?.entrega?.titulo || r?.titulo || `#${p.id}`]; }, render: entrega,
    tour: { nome: 'Uma entrega', resumo: 'O resultado em si: o plano, o resumo ou o achado, escrito para você ler. Abrir a página já marca a entrega como lida. Os dados de controle (modelo, uso do plano, passo a passo) ficam de lado.', regioes: [
      { sel: '[data-tour="entrega.preparo"]', titulo: 'Ainda em preparo', tipo: ['B', 'C'], voce: 'Acompanha os passos enquanto o resultado não chega: quantos já foram, a barra e o estado de cada um. Pode sair da página: o aviso vem quando estiver pronto. Se o pedido foi cancelado, a caixa diz "Cancelado" e fica assim.', claude: 'Segue os passos da skill. Quando termina, esta mesma página vira o resultado.' },
      { sel: '[data-tour="entrega.registros"]', titulo: 'Abrir a execução', tipo: ['A'], voce: 'Clica para ver os registros deste pedido em Atividade (é lá que dá para cancelar).', claude: 'Nada: é um link.' },
      { sel: '[data-tour="entrega.cabecalho"]', titulo: 'O que é esta entrega', tipo: ['B', 'C'], voce: 'Lê o tipo (plano, resumo, achado, relatório, rascunho, resposta, coisa nova, artefato ou problema), a manchete, o resumo em uma linha e há quanto tempo chegou. A trilha no alto mostra o nome do resultado, e não o número da execução.', claude: 'Escreve a manchete e o resumo: são os mesmos textos do aviso.', como: 'abrir a página marca a entrega como lida e baixa o contador da aba; não há como voltar para não lida' },
      { sel: '#en-denovo', titulo: 'Tentar de novo', tipo: ['B'], voce: 'Só aparece quando a entrega é um problema. Um clique pede o mesmo trabalho de novo e leva você à página do pedido novo.', claude: 'Roda de novo, do começo, e publica outra entrega. Esta continua guardada.', como: 'a nova tentativa mantém a origem da primeira: o que veio de uma rotina continua sendo de rotina e, se tiver uma ação fora do LifeOS, para de novo em Aprovações' },
      { sel: '[data-tour="entrega.onde"]', titulo: 'Onde isto mora', tipo: ['A'], voce: 'Abre o lugar do app onde o resultado é usado (a Agenda, o E-mail, Finanças…) ou a nota da memória onde ele ficou guardado. O primeiro botão, em laranja, é o destino principal; os outros, com ícone de arquivo, são as notas.', claude: 'Guarda o resultado na memória e atualiza o app correspondente.' },
      { sel: '[data-tour="entrega.ok"]', titulo: 'Falta o seu ok', tipo: ['C'], voce: 'Aparece quando uma rotina (ou uma tarefa que você delegou) parou antes de agir fora do LifeOS (enviar, pagar, criar um evento). Num pedido que você mesmo fez, a faixa não aparece: o pedido já é o ok. "Aprovar" libera na hora; "Revisar" abre a página completa em Aprovações, onde dá para editar ou recusar. Depois da decisão, a faixa passa a dizer o que você decidiu e se já foi feito.', claude: 'Espera. Só age depois da sua resposta; se você recusar, nada sai do LifeOS.' },
      { sel: '[data-tour="entrega.artefato"]', titulo: 'O artefato, rodando aqui', tipo: ['B', 'C'], voce: 'Quando o resultado é ou traz um artefato (um gráfico, uma página, uma linha do tempo), você o usa aqui mesmo, sem sair da entrega.', claude: 'Monta o artefato a partir das suas notas e o embute acima do texto.', como: 'o artefato mora em Memória, em Artefatos; os botões do alto levam até ele' },
      { sel: '[data-tour="entrega.doc"]', titulo: 'O resultado', tipo: ['B', 'C'], voce: 'Lê o que o Claude preparou: títulos, listas, tabelas e caixas de marcar. Os nomes de notas em azul abrem a nota na Memória. É o conteúdo, e não um aviso de que algo rodou.', claude: 'Escreve o resultado completo aqui, e não em outro aplicativo.', como: 'as caixas de marcar são só para a leitura: a marca não fica guardada' },
      { sel: '[data-tour="entrega.ajuste"]', titulo: 'Pedir ajuste', tipo: ['B'], voce: 'Escreve o que mudar e clica em "Pedir ajuste". Com o campo vazio, nada é enviado.', claude: 'Refaz com o seu ajuste, no mesmo modelo, e publica uma entrega nova. Se o resultado veio de uma skill, é ela que roda de novo, com o que você escreveu. Esta entrega não é apagada.', como: 'o ajuste é um pedido seu: você é levado à página do pedido novo e, se a skill tiver uma ação fora do LifeOS, ela segue sem parar em Aprovações', experimente: 'Escreva "mais curto" e clique em Pedir ajuste.' },
      { sel: '[data-tour="entrega.como"]', titulo: 'Como foi feito', tipo: ['A'], voce: 'Se quiser, confere o domínio (clique para ver só ele), quem fez (o nome da skill abre a página dela), por que rodou, o modelo, quanto levou e quanto usou do limite da semana. O link abre o passo a passo da execução em Atividade.', claude: 'Registra tudo, mas não te incomoda com isso.', como: 'o passo a passo completo fica em Skills e em Atividade' },
      { sel: '[data-tour="entrega.nota"]', titulo: 'No cofre', tipo: ['A'], voce: 'Abre a mesma entrega como nota da Memória, na pasta `entregas/`, com as propriedades e as ligações para as notas que ela cita.', claude: 'Guarda cada entrega como um arquivo de texto e mantém o status da nota em dia (nova, lida, esperando ok, recusada, feito).' },
      { sel: '[data-tour="topo.comando"]', titulo: 'Perguntar sobre esta entrega', tipo: ['B'], voce: 'O chat flutuante mostra "Entregas › nome da entrega" como contexto. Pergunte sobre o resultado ou peça algo a partir dele; o × na etiqueta tira a tela do contexto.', claude: 'Lê o começo do texto desta entrega junto com a sua pergunta. Um pedido vira outra entrega.' },
    ] } },
];
