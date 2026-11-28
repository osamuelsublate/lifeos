// Diário: a tela de escrever, e só isso. Tela cheia, sem bordas. No meio, uma folha em branco com uma pergunta aberta
// e o humor do dia em carinhas; à esquerda, o humor ao longo do tempo (gráfico) e o histórico dos dias.
// O que você escreve vai para `diario/AAAA-MM-DD.md`, a mesma nota do dia da Memória (tudo sai de dados/cofre.js).
import * as D from '../dados/diario.js';
import { diaDe, notaDoDia, responderHoje, salvarReflexao, marcarNoDia } from '../dados/cofre.js';

const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const NOMES = { 1: 'Difícil', 2: 'Cansado', 3: 'Neutro', 4: 'Bom', 5: 'Ótimo' };
const isoDe = (t) => new Date(t).toISOString().slice(0, 10);
const T0 = Date.UTC(2026, 10, 26); // hoje, no protótipo
const diaSem = (iso) => SEM[new Date(iso + 'T12:00:00Z').getUTCDay()];
// a barra lateral (humor e histórico) recolhida ou não: fica lembrado entre as visitas
const LADO = { fechado: (() => { try { return localStorage.getItem('lifeos-diario-lado') === '0'; } catch { return false; } })() };
const palavras = (t) => (String(t).trim().match(/\S+/g) || []).length;

// o humor de um dia: o que está na nota (as entradas), senão o mapa das semanas anteriores; hoje, só se você marcou
function humorDe(iso) {
  if (iso === D.HOJE) return D.diarioHoje.humor;
  if (D.entrada(iso)) return diaDe(iso).humor;
  const off = Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(2026, 10, 23)) / 864e5), s = 11 + Math.floor(off / 7), d = off - 7 * Math.floor(off / 7);
  const n = D.humorMapa[s]?.[d] || 0;
  return n ? n + 1 : null; // o mapa vai de 1 (fraco) a 4 (forte): vira cansado … ótimo
}
const serie = (dias) => Array.from({ length: dias }, (_, k) => { const iso = isoDe(T0 - (dias - 1 - k) * 864e5); return { iso, h: humorDe(iso) }; });

// ------------------------------------------------------------------ o gráfico: uma linha, 5 níveis com as carinhas no eixo
function grafico(dias, sel) {
  const pts = serie(dias), W = 260, H = 150, esq = 26, dir = 8, cima = 8, baixo = 20;
  const x = (k) => esq + (k * (W - esq - dir)) / Math.max(1, pts.length - 1), y = (h) => cima + ((5 - h) * (H - cima - baixo)) / 4;
  let caminho = '', aberto = false;
  pts.forEach((p, k) => { if (p.h) { caminho += `${aberto ? 'L' : 'M'}${x(k).toFixed(1)} ${y(p.h).toFixed(1)}`; aberto = true; } else aberto = false; });
  const grade = [1, 2, 3, 4, 5].map((h) => `<line x1="${esq}" x2="${W - dir}" y1="${y(h)}" y2="${y(h)}" class="dia-g-linha"/>${D.carinha(h).replace('<svg ', `<svg x="0" y="${y(h) - 9}" width="18" height="18" `)}`).join('');
  const r = dias > 45 ? 2.6 : 4;
  const marcas = pts.map((p, k) => (p.h ? `<circle cx="${x(k)}" cy="${y(p.h)}" r="${p.iso === sel ? r + 1.5 : r}" class="dia-g-pt h${p.h} ${p.iso === sel ? 'sel' : ''}" data-ponto="${p.iso}" ${D.entrada(p.iso) || p.iso === D.HOJE ? 'data-abre="1"' : ''}/>` : '')).join('');
  const rot = [0, Math.floor((pts.length - 1) / 2), pts.length - 1].map((k) => `<text x="${x(k)}" y="${H - 4}" text-anchor="${k === 0 ? 'start' : k === pts.length - 1 ? 'end' : 'middle'}" class="dia-g-rot">${k === pts.length - 1 ? 'hoje' : `${+pts[k].iso.slice(8)}/${pts[k].iso.slice(5, 7)}`}</text>`).join('');
  const com = pts.filter((p) => p.h), media = com.length ? com.reduce((s, p) => s + p.h, 0) / com.length : 0;
  const conta = [5, 4, 3, 2, 1].map((h) => [h, com.filter((p) => p.h === h).length]);
  return { svg: `<svg viewBox="0 0 ${W} ${H}" class="dia-g" role="img" aria-label="Humor nos últimos ${dias} dias: média ${media ? NOMES[Math.round(media)].toLowerCase() : 'sem registro'}">${grade}<path d="${caminho}" class="dia-g-traco"/>${marcas}${rot}</svg>`,
    media, dist: conta.map(([h, n]) => `<span class="dia-dist-i" title="${NOMES[h]}: ${n} ${n === 1 ? 'dia' : 'dias'}">${D.carinha(h)}<b>${n}</b></span>`).join(''), n: com.length };
}

// ================================================================== a página (hoje ou um dia do histórico)
function render(el, app) {
  const { svg, esc, params, loja } = app;
  const sel = params.data && params.data !== D.HOJE ? params.data : D.HOJE, hoje = sel === D.HOJE;
  if (!hoje && !D.entrada(sel)) {
    el.innerHTML = `<div class="dia-app"><main class="dia-zona"><div class="vazio" data-tour="diario.vazio">${svg('notebook')}<h3>Não há nada escrito neste dia</h3><a class="btn" href="#/diario">Escrever hoje</a></div></main></div>`;
    return null;
  }
  const E = { dias: 30, q: '' };
  const e = D.entrada(sel), x = diaDe(sel);
  el.innerHTML = `<div class="dia-app ${LADO.fechado ? 'sem-lado' : ''}" id="dia-app">
    <aside class="dia-lado">
      <section class="dia-humor" data-tour="diario.humor">
        <div class="dia-sec-t"><span>Humor</span><div class="seg dia-per" id="dia-per" data-tour="diario.periodo">${[14, 30, 90].map((n) => `<button class="${n === E.dias ? 'on' : ''}" data-dias="${n}">${n} dias</button>`).join('')}</div></div>
        <div id="dia-graf" data-tour="diario.grafico"></div><div class="dia-dist" id="dia-dist" data-tour="diario.dist"></div><div class="dia-dica" id="dia-dica" hidden></div>
      </section>
      <section class="dia-hist" data-tour="diario.entradas">
        <div class="dia-sec-t" data-tour="diario.hist-cab"><span>Histórico</span><small id="dia-hist-n"></small></div>
        <label class="campo dia-busca" data-tour="diario.busca">${svg('search')}<input id="dia-q" placeholder="Buscar no que você escreveu" autocomplete="off"></label>
        <nav class="dia-lista" id="dia-lista" data-tour="diario.lista"></nav>
      </section>
    </aside>
    <main class="dia-zona"><button class="btn-ic nu dia-alt" id="dia-alt" data-tour="diario.alt" title="${LADO.fechado ? 'Mostrar o humor e o histórico' : 'Recolher o humor e o histórico'}" aria-expanded="${!LADO.fechado}">${svg('menu')}</button>
      <article class="dia-folha" data-tour="diario.folha">
      <div class="dia-topo" data-tour="diario.topo"><span class="dia-data">${hoje ? 'Hoje, ' : ''}${D.dataLonga(sel)}</span><span class="dia-salvo" id="dia-salvo"></span></div>
      <div class="dia-faces" id="dia-faces" role="radiogroup" aria-label="Como foi o dia?" data-tour="diario.faces"></div>
      ${hoje ? `<h1 class="dia-pergunta" data-tour="diario.pergunta">${esc(D.PERGUNTA)}</h1>
        <textarea class="dia-texto" id="dia-texto" data-tour="diario.texto" placeholder="Escreva à vontade. Uma frase já vale." aria-label="${atr(D.PERGUNTA)}">${esc(D.diarioHoje.respostas[0] || '')}</textarea>`
      : `<h1 class="dia-pergunta" data-tour="diario.titulo">${esc(e.titulo)}</h1>
        <div class="dia-lido" data-tour="diario.lido">${e.qa.map((q) => `<p class="dia-lido-q">${esc(q.p)}</p><p>${esc(q.r)}</p>`).join('')}${x.anotacoes.map((l) => `<p>${esc(l)}</p>`).join('')}</div>`}
    </article></main>
  </div>`;
  const raiz = el.querySelector('#dia-app'), topo = document.getElementById('topo');
  const medir = () => raiz.style.setProperty('--dia-topo', (topo?.offsetHeight || 98) + 'px');
  medir(); const ro = new ResizeObserver(medir); if (topo) ro.observe(topo);
  const $ = (s) => el.querySelector(s);

  const humorAtual = () => (hoje ? D.diarioHoje.humor : diaDe(sel).humor);
  const faces = () => { const h = humorAtual();
    $('#dia-faces').innerHTML = [1, 2, 3, 4, 5].map((n) => `<button role="radio" aria-checked="${h === n}" class="dia-face ${h === n ? 'on' : ''}" data-h="${n}" title="${NOMES[n]}">${D.carinha(n)}<span>${NOMES[n]}</span></button>`).join(''); };
  const desenharGrafico = () => { const g = grafico(E.dias, sel);
    $('#dia-graf').innerHTML = g.svg;
    $('#dia-dist').innerHTML = g.dist + `<span class="dia-media">${g.n ? `média <b>${NOMES[Math.round(g.media)].toLowerCase()}</b> em ${g.n} dias` : 'sem registro'}</span>`; };
  const desenharLista = () => {
    const q = E.q.toLowerCase(), txtHoje = D.diarioHoje.respostas[0] || '';
    const itens = [{ data: D.HOJE, titulo: 'Hoje', trecho: txtHoje.trim() || 'ainda em branco', h: D.diarioHoje.humor },
      ...D.entradas.map((en) => ({ data: en.data, titulo: en.titulo, trecho: en.qa[0].r, h: diaDe(en.data).humor, tudo: en.titulo + ' ' + en.qa.map((k) => k.r).join(' ') }))]
      .filter((it) => !q || (it.tudo || it.trecho).toLowerCase().includes(q));
    $('#dia-hist-n').textContent = `${D.entradas.length + (txtHoje.trim() ? 1 : 0)} dias escritos`;
    $('#dia-lista').innerHTML = itens.map((it) => `<a class="dia-it ${it.data === sel ? 'on' : ''}" href="#/diario${it.data === D.HOJE ? '' : '/' + it.data}">
        <span class="dia-it-d"><b>${+it.data.slice(8)}</b><small>${diaSem(it.data)}</small></span>
        <span class="dia-it-t"><b>${esc(it.titulo)}</b><small>${esc(it.trecho)}</small></span>${it.h ? D.carinha(it.h) : '<i class="dia-it-vazio"></i>'}</a>`).join('')
      || '<p class="p suave dia-nada">Nada com essa palavra.</p>';
  };
  const rodape = () => {}; // sem rodapé: a folha termina no texto
  faces(); desenharGrafico(); desenharLista(); rodape();

  // escrever: guarda enquanto você digita e grava na nota quando você para (um registro por pausa, não por tecla)
  let tSalvar = 0;
  const salvo = (s) => { $('#dia-salvo').innerHTML = s; };
  let ultimoSalvo = null; // não grava duas vezes o mesmo texto (ao clicar fora e de novo ao sair da tela)
  const gravar = () => { const t = $('#dia-texto')?.value ?? ''; if (t === ultimoSalvo) return; ultimoSalvo = t; if (salvarReflexao()) salvo(`${svg('check')}salvo na nota de hoje`); };
  const texto = $('#dia-texto');
  if (texto) {
    const crescer = () => { texto.style.height = 'auto'; texto.style.height = Math.max(texto.scrollHeight, 260) + 'px'; };
    crescer(); if (!matchMedia('(max-width: 760px)').matches) texto.focus({ preventScroll: true });
    texto.addEventListener('input', () => { responderHoje(0, texto.value); crescer(); rodape(); salvo(texto.value.trim() ? 'escrevendo…' : ''); clearTimeout(tSalvar); tSalvar = setTimeout(() => { gravar(); desenharLista(); }, 1200); });
    texto.addEventListener('blur', () => { clearTimeout(tSalvar); if (texto.value.trim()) { gravar(); desenharLista(); } });
  }
  el.addEventListener('click', (ev) => {
    const alt = ev.target.closest('#dia-alt');
    if (alt) { LADO.fechado = !LADO.fechado; raiz.classList.toggle('sem-lado', LADO.fechado); alt.title = LADO.fechado ? 'Mostrar o humor e o histórico' : 'Recolher o humor e o histórico'; alt.setAttribute('aria-expanded', String(!LADO.fechado));
      try { localStorage.setItem('lifeos-diario-lado', LADO.fechado ? '0' : '1'); } catch { /* fica só nesta visita */ } return; }
    const f = ev.target.closest('[data-h]');
    if (f) { const n = +f.dataset.h;
      if (hoje) D.diarioHoje.humor = n;
      marcarNoDia(sel, 'humor', n); faces(); desenharGrafico(); desenharLista();
      salvo(`${svg('check')}${NOMES[n].toLowerCase()}, anotado`); return; }
    const p = ev.target.closest('[data-dias]'); if (p) { E.dias = +p.dataset.dias; el.querySelectorAll('#dia-per button').forEach((b) => b.classList.toggle('on', b === p)); desenharGrafico(); return; }
    const pt = ev.target.closest('[data-abre]'); if (pt) app.ir(pt.dataset.ponto === D.HOJE ? 'diario' : 'diario/' + pt.dataset.ponto);
  });
  // passar o mouse num ponto do gráfico: o dia e o humor
  el.addEventListener('pointerover', (ev) => {
    const pt = ev.target.closest('[data-ponto]'), dica = $('#dia-dica');
    if (!pt) { dica.hidden = true; return; }
    const h = +pt.classList[1].slice(1), iso = pt.dataset.ponto, r = pt.getBoundingClientRect(), base = $('.dia-humor').getBoundingClientRect();
    dica.innerHTML = `${D.carinha(h)}<b>${NOMES[h]}</b><span>${iso === D.HOJE ? 'hoje' : `${diaSem(iso)}, ${+iso.slice(8)}/${iso.slice(5, 7)}`}${D.entrada(iso) ? ' · clique para reler' : ''}</span>`;
    dica.hidden = false; dica.style.left = Math.min(base.width - 170, Math.max(4, r.left - base.left - 60)) + 'px'; dica.style.top = r.top - base.top - 40 + 'px';
  });
  el.addEventListener('input', (ev) => { if (ev.target.id === 'dia-q') { E.q = ev.target.value.trim(); desenharLista(); } });
  const parar = loja.em('muda', () => { if (!hoje) rodape(); });
  return () => { clearTimeout(tSalvar); if (texto?.value.trim()) gravar(); ro.disconnect(); parar(); };
}

// ================================================================== rotas e tours
// A barra lateral recolhida continua no HTML (só fica invisível): as regiões dela só valem com a barra aberta.
const LADO_ABERTO = '.dia-app:not(.sem-lado) ';
const R = {
  topo: { sel: '[data-tour="diario.topo"]', titulo: 'O dia e o aviso de salvo', tipo: ['A'], voce: 'Confere de que dia é a folha: "Hoje, …" na de hoje, ou a data por extenso num dia do histórico. À direita aparece o aviso do que acabou de ser guardado: "escrevendo…", "salvo na nota de hoje" ou a carinha que você marcou ("bom, anotado").', claude: 'Nada: é só o front.', como: 'não existe botão Salvar: o aviso é a confirmação' },
  faces: { sel: '[data-tour="diario.faces"]', titulo: 'Como foi o dia', tipo: ['A'], voce: 'Clica numa das cinco carinhas: **Difícil**, **Cansado**, **Neutro**, **Bom** ou **Ótimo**. Vale na hora e o gráfico e o histórico se atualizam. Para mudar, clique em outra (não dá para desmarcar, só trocar). Num dia do histórico, a carinha daquele dia também pode ser trocada. Pelo teclado: `Tab` até a carinha e `Enter`.', claude: 'Nada: o humor é seu. O `/diario` só lê o que você marcou para achar padrões.', como: 'a propriedade `humor` da nota do dia, de 1 (difícil) a 5 (ótimo); a troca fica no histórico da nota', experimente: 'Clique em "Bom" e veja o ponto de hoje aparecer no gráfico.' },
  pergunta: { sel: '[data-tour="diario.pergunta"]', titulo: 'Uma pergunta só, aberta', tipo: ['A'], voce: 'Lê a pergunta do dia. Ela é sempre a mesma e serve só de ponto de partida: você responde como quiser, ou escreve sobre outra coisa.', claude: 'Nada: a pergunta é fixa e ele não dirige a escrita.' },
  texto: { sel: '[data-tour="diario.texto"]', titulo: 'A folha em branco', tipo: ['A', 'C'], voce: 'Clica e escreve à vontade: sem campo, regra, mínimo nem máximo (uma frase já vale). A folha cresce com o texto. Não existe botão de salvar: o texto é guardado 1,2 segundo depois que você para de digitar, quando clica fora e quando sai da tela.', claude: 'Não escreve aqui. Às 22:30 a rotina `/diario` lê o texto e o humor, resume sem reescrever as suas palavras e procura padrões.', como: 'vai para a Reflexão da nota do dia, `diario/AAAA-MM-DD.md`, a mesma da Memória; cada pausa vira um registro no histórico da nota', experimente: 'Escreva uma frase e espere o "salvo na nota de hoje".' },
  titulo: { sel: '[data-tour="diario.titulo"]', titulo: 'O título do dia', tipo: ['A'], voce: 'Lê o título daquele dia. É o mesmo que aparece na lista do histórico.', claude: 'Nada aqui: a tela só mostra o que está na nota.' },
  lido: { sel: '[data-tour="diario.lido"]', titulo: 'O que você escreveu', tipo: ['A'], voce: 'Relê o dia: cada pergunta daquele dia (em itálico) com a sua resposta e, embaixo, as anotações livres da nota. Aqui é só leitura: para escrever, volte para hoje. O que dá para mudar num dia antigo é a carinha.', claude: 'Fez as perguntas em itálico naquele dia; as respostas são suas, sem alteração. O resumo que ele escreveu ao fechar o dia fica na nota do dia, na Memória.', como: 'a mesma nota `diario/AAAA-MM-DD.md` da Memória' },
  vazio: { sel: '[data-tour="diario.vazio"]', titulo: 'Um dia sem nada escrito', tipo: ['A'], voce: 'Este endereço é de um dia que não tem entrada. Clique em "Escrever hoje" para ir à folha de hoje.', claude: 'Nada: é só o front.' },
  alt: { sel: '[data-tour="diario.alt"]', titulo: 'Recolher a barra', tipo: ['A'], voce: 'Clica para esconder o humor e o histórico e escrever só com a folha na tela. Clique de novo para mostrar. A escolha fica lembrada entre as visitas. No celular a barra fica embaixo da folha, e o botão a esconde por inteiro.', claude: 'Nada: é só o front.', como: 'guardado no navegador, em `lifeos-diario-lado` ("0" recolhida, "1" aberta)', experimente: 'Clique e veja a folha ficar sozinha.' },
  periodo: { sel: LADO_ABERTO + '[data-tour="diario.periodo"]', titulo: 'O período do gráfico', tipo: ['A'], voce: 'Escolhe quanto tempo o gráfico mostra: **14 dias**, **30 dias** ou **90 dias**. A contagem e a média embaixo acompanham. Toda vez que a tela abre, começa em 30 dias.', claude: 'Nada: é só o front.', experimente: 'Clique em "90 dias".' },
  grafico: { sel: LADO_ABERTO + '[data-tour="diario.grafico"]', titulo: 'O humor ao longo do tempo', tipo: ['A'], voce: 'Vê uma linha com um ponto por dia marcado; a altura é a carinha (as cinco ficam no eixo). Dia sem carinha fica sem ponto. Passe o mouse num ponto para ver o dia e o humor; clique para reler aquele dia. O ponto do dia aberto fica maior e de outra cor; o de hoje só aparece depois que você marca a carinha.', claude: 'Nada: é um gráfico das carinhas que estão nas notas.', experimente: 'Clique num ponto baixo para reler o dia.' },
  dist: { sel: LADO_ABERTO + '[data-tour="diario.dist"]', titulo: 'Quantos dias de cada carinha', tipo: ['A'], voce: 'Lê quantos dias do período tiveram cada humor (passe o mouse numa carinha para ver o nome) e a média do período, por exemplo "média bom em 29 dias". Sem nenhum dia marcado, aparece "sem registro".', claude: 'Nada: é uma conta feita na tela.' },
  histCab: { sel: LADO_ABERTO + '[data-tour="diario.hist-cab"]', titulo: 'Histórico', tipo: ['A'], voce: 'Confere quantos dias já têm algo escrito. Hoje entra na conta assim que você escreve a primeira frase.', claude: 'Nada: é a contagem das notas da pasta `diario/`.' },
  busca: { sel: LADO_ABERTO + '[data-tour="diario.busca"]', titulo: 'Buscar no que você escreveu', tipo: ['A'], voce: 'Digita uma palavra e a lista filtra na hora, sem apertar Enter: procura no título e nas respostas de cada dia. Apague o campo para ver tudo de novo. Sem resultado, aparece "Nada com essa palavra."', claude: 'Nada: a busca é do front, sem IA.', experimente: 'Digite "treino".' },
  lista: { sel: LADO_ABERTO + '[data-tour="diario.lista"]', titulo: 'Os dias', tipo: ['A'], voce: 'Clica num dia para reler: cada linha tem o dia do mês e o da semana, o título, o começo do texto e a carinha (um círculo tracejado quando o dia não tem humor). A primeira linha é sempre "Hoje" e leva de volta à folha de escrever. O dia aberto fica destacado. Role para ver os mais antigos.', claude: 'Nada: é a lista das notas da pasta `diario/`.', como: 'cada linha é uma nota `diario/AAAA-MM-DD.md`; abrir um dia muda o endereço para `#/diario/AAAA-MM-DD`' },
};
export const paginas = [
  { rota: 'diario', area: 'diario', titulo: null, render, classe: 'dia-larga',
    tour: { nome: 'Diário', resumo: 'Um lugar para escrever, e só isso: uma pergunta aberta, uma folha em branco e como foi o dia. Ao lado, o humor ao longo do tempo e os dias anteriores. Tudo vai para a nota do dia, a mesma da Memória.', regioes: [R.topo, R.faces, R.pergunta, R.texto, R.alt, R.periodo, R.grafico, R.dist, R.histCab, R.busca, R.lista] } },
  { rota: 'diario/:data', area: 'diario', titulo: (p) => [D.entrada(p.data) ? D.dataCurta(p.data) : p.data], render, classe: 'dia-larga',
    tour: { nome: 'Um dia do diário', resumo: 'Um dia para reler: o que você escreveu e como foi o dia. O texto é só leitura; a carinha dá para mudar.', regioes: [R.vazio, R.topo, R.faces, R.titulo, R.lido, R.alt, R.periodo, R.grafico, R.dist, R.histCab, R.busca, R.lista] } },
];
