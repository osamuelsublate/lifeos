// Memória: o Second Brain no molde do Obsidian. Três colunas: o cofre (árvore, busca, tags, favoritos), a nota em abas
// (propriedades + corpo, leitura ⇄ edição) e os painéis (backlinks, links de saída, tags, sumário, grafo local, histórico).
// Uma pasta abre como TABELA das notas com as propriedades em colunas: é o que um app mostra de outro jeito.
// Vistas do cofre inteiro: grafo 3D (com ajustes) e histórico (commits por dia, quem mexeu: você ou o Claude).
// O lado vivo (tela inicial, caixa de entrada, triagem, perguntar à memória, nota do dia) fica em _memoria-vistas.js.
import { ARQUIVOS, COMMITS, PASTAS, TIPOS_PROP, APP_DA_PASTA, FAVORITOS, arquivo, conteudo, commitsVivos, grafoDados, saidas, entradas, mencoes, tagsDe,
  yaml, lerFonte, diffLinhas, registrar, criarNota, rotaDaSkill, GAVETAS, gavetaDe, ESTAGIOS, ehNativa, COFRE } from '../dados/memoria.js';
import * as C from '../clientes/memoria.js';
import { loja as LOJA } from '../loja.js';
import { ponte } from '../ponte.js';
import { DOMINIOS, dominio, pilulaDominio, DOMINIO_DA_PASTA } from '../dados/dominios.js';
import { notaDoDia, continuar } from '../dados/cofre.js';
import { vistasDoCofre } from './_memoria-vistas.js';
import { I as TODOS_ICONES } from '../icons.js';
import { APPS } from './_apps.js';
import { artefatosDoCofre, embutidoHtml, novoArtefato } from './_memoria-artefatos.js';
import { artefatoDaNota, criarArtefato, definirRenderNota, artefatos as listaArtefatos, TIPOS_ART } from '../dados/artefatos.js';

/** O ícone de uma pasta: a de um app usa o `icone` do manifesto do app dono; as outras, o de PASTAS (ou a pasta). */
const icPasta = (c) => APPS.find((a) => a.pasta && String(a.pasta).replace(/\/+$/, '') === c)?.ic || PASTAS[c]?.[0] || 'pasta';

const RAIZ = '~/lifeos';
// as notas que são o dado de uma tela (Agenda, E-mail, Diário, Finanças, Treino, Entregas): você muda por lá, ou pede ao Claude.
// Na Memória elas abrem só para leitura; o ⋯ tem "Editar o arquivo mesmo assim", que confere o formato ao salvar.
// a gaveta Notas é sua: dá para arrastar e criar pastas e subpastas. A caixa de entrada e ideias/ ficam no lugar.
const FIXAS = ['entrada', 'ideias'];
// os ícones que uma pasta sua pode ter: do mesmo conjunto (mesmo traço) dos ícones do LifeOS
const ICONES_PASTA = ['pasta', 'home', 'users', 'heart', 'laptop', 'plane', 'grad', 'book', 'notebook', 'wallet', 'coins', 'cart', 'dumbbell', 'heartpulse', 'pill', 'bed', 'lotus',
  'chef', 'coffee', 'sprout', 'flame', 'drop', 'camera', 'image', 'headphones', 'playbox', 'code', 'cpu', 'flask', 'rocket', 'target', 'flag', 'globe', 'pin', 'route', 'calendar', 'board', 'box', 'card', 'trend', 'zap', 'cloud'];
/** As pastas de primeiro nível da gaveta Notas: com a ponte, só as que existem no cofre (a árvore dela); sem ela, as do
 * protótipo. A lista fixa `PASTAS` traz pastas de exemplo (financas, hoje, treino) que não existem num cofre de verdade. */
const pastasDeNotas = () => {
  const reais = COFRE.gavetaDaPasta instanceof Map && COFRE.gavetaDaPasta.size ? [...COFRE.gavetaDaPasta].filter(([, g]) => g === 'notas').map(([p]) => p) : null;
  return reais ?? Object.keys(PASTAS).filter((p) => ehLivre(p));
};
const ehLivre = (c) => !!c && c.includes('/') ? gavetaDe(c.split('/')[0]) === 'notas' : gavetaDe(c) === 'notas';
const PREP = { Agenda: 'na', 'Diário': 'no', 'E-mail': 'no', Treino: 'no', 'Finanças': 'em', Entregas: 'em' };
function donoDe(a) {
  if (!a || !a.c.includes('/') || a.c.endsWith('CLAUDE.md')) return null;
  const pasta = a.c.split('/')[0], ap = APP_DA_PASTA[pasta];
  // um app criado por você (`.lifeos/apps/<slug>/app.yaml`): a ponte diz quem é o dono ao ler a nota
  if (!ap) return a.donoApp ? { nome: a.donoApp, rota: 'apps/' + a.donoApp, abrir: `Abrir em ${a.donoApp}` } : null;
  const dia = /^diario\/(\d{4}-\d{2}-\d{2})\.md$/.exec(a.c)?.[1];
  const exec = a.exec || a.props?.find((p) => p.k === 'execucao')?.v;
  const rota = pasta === 'diario' ? (dia ? (dia === LOJA.hoje() ? 'diario' : 'diario/' + dia) : 'diario') : pasta === 'entregas' ? (exec ? 'entregas/' + String(exec).replace(/^#/, '') : 'entregas') : ap[1];
  return { nome: ap[0], rota, abrir: `Abrir ${PREP[ap[0]] || 'em'} ${ap[0]}` };
}
// as três gavetas do cofre, explicadas no fundo da Memória
const EXPLICA = {
  notas: ['Notas', 'A sua parte do cofre, do seu jeito: crie pastas e subpastas e arraste as notas de uma para outra. O que você captura cai primeiro na <b>caixa de entrada</b>, sem escolher pasta. As ideias amadurecem com o tempo, <b>rabisco → leitura → permanente</b>, e a triagem do Claude liga umas às outras.', 'pencil'],
  artefatos: ['Artefatos', 'Objetos prontos feitos das notas: páginas, gráficos, calculadoras. Ficam entre a nota e o app, e são os únicos que podem sair do LifeOS, sempre com o seu ok.', 'board'],
  registros: ['Registros', 'O dado das telas: uma nota por dia, por gasto, por treino, por e-mail. A Agenda, o Diário, o E-mail e os apps leem e mudam estas notas; aqui elas são só para ler, buscar e ligar.', 'list'],
};
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const diaDe = (t) => { const d = new Date(t), h = new Date(); const dd = Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return `${dd === 0 ? 'hoje' : dd === 1 ? 'ontem' : DIAS[d.getDay()]}, ${d.getDate()} ${MESES[d.getMonth()]}`; };
const chaveDia = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const dataBr = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${+m[3]} ${MESES[+m[2] - 1]} ${m[1]}` : s || ''; };
const num = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : v);
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// nome curto de uma nota (sem pasta e sem .md), como o Obsidian mostra
const curto = (c) => { const n = c.split('/').pop(); return n === 'CLAUDE.md' ? (c.includes('/') ? c.replace(/\.md$/, '') : 'CLAUDE') : n.replace(/\.md$/, ''); };
const icArq = (c) => (c.endsWith('CLAUDE.md') ? 'book' : c.endsWith('.csv') ? 'list' : 'file');
const ehPasta = (c) => !c || ARQUIVOS.some((a) => a.c.startsWith(c + '/'));
const estreito = () => matchMedia('(max-width: 760px)').matches;
// telas do cofre que não são nota nem pasta
const ESPECIAIS = { entrada: ['inbox', 'Caixa de entrada'], triagem: ['sprout', 'Triagem'], perguntar: ['sparkle', 'Perguntar à memória'] };

// ícones dos tipos de propriedade (desenhados aqui: o texto, a lista, o número, a caixa, a data e o link)
const svgp = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC_PROP = {
  texto: svgp('<path d="M5 7h14M5 12h14M5 17h9"/>'), lista: svgp('<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01" stroke-width="2.4"/>'),
  numero: svgp('<path d="M9.5 4 8 20M16 4l-1.5 16M4.5 9h15M4 15h15"/>'), caixa: svgp('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>'),
  data: svgp('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'), link: svgp('<path d="M10 13.5a4 4 0 0 0 5.7.3l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6"/><path d="M14 10.5a4 4 0 0 0-5.7-.3l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6"/>'),
};
const IC_CALLOUT = { note: 'pencil', tip: 'flame', warning: 'info', info: 'info', important: 'flag' };
const NOME_CALLOUT = { note: 'Nota', tip: 'Dica', warning: 'Atenção', info: 'Informação', important: 'Importante' };

// ------------------------------------------------------------------ o estado do cofre (sobrevive à troca de rota)
const E = {
  abas: [], ativa: 0, nova: false, painel: 'arquivos', q: '', pastas: new Set(), ordem: 'nome', esq: true, dir: null, fechadas: new Set(['mencoes']),
  propsFechadas: false, quemHist: '', base: {}, editar: false, rolagem: 0,
  gavFechadas: new Set((() => { try { return JSON.parse(localStorage.getItem('lifeos-mem-gavetas') || '[]'); } catch { return []; } })()),
  grafo: { q: '', fora: new Set(), tag: '', estrutura: true, orfas: true, tamanho: 1, aberto: null },
};

// ------------------------------------------------------------------ markdown com as marcações do Obsidian
// [[ligações]] (com apelido e "nota que ainda não existe"), #tags, caixas de marcar que marcam, callouts, tabela, código, ![[incorporação]]
function md(txt, o) {
  const { esc, nota = null, semH1 = false, prof = 0, loja = null } = o;
  // com a ponte, `[[Nome]]` sem a pasta vale pelo que o índice resolveu (as ligações da nota aberta)
  const res = o.res || null, achar = (c) => arquivo(c) || arquivo(res?.get(c) || '') || arquivo(c + '.md');
  const wl = (c0, al) => { const a = achar(c0), c = a ? a.c : c0;
    return `<a class="mem-wl ${a || ehPasta(c) ? '' : 'falta'}" href="#/memoria/${atr(c)}" data-nota="${atr(c)}"${a ? '' : ' title="Esta nota ainda não existe: clique para criar"'}>${esc(al || curto(c))}</a>`; };
  const linha = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>')
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, c, al) => wl(c.trim(), al))
    .replace(/(^|[\s(])#([a-zà-ú][\wà-ú-]*)/gi, (_, p, t) => `${p}<a class="mem-tag" data-tag="${t.toLowerCase()}" href="#/memoria">#${t}</a>`)
    .replace(/execução #(\d{4})/g, '<a href="#/atividade/$1">execução #$1</a>');
  const ls = txt.replace(/\s+$/, '').split('\n'), out = [];
  let i = 0, h1 = false, nh = 0;
  while (i < ls.length) {
    const l = ls[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = /^(#{1,3})\s+(.*)/.exec(l))) {
      i++;
      if (m[1].length === 1 && semH1 && !h1) { h1 = true; continue; }
      out.push(`<h${m[1].length}${prof || m[1].length === 1 ? '' : ` id="mem-h-${nh++}"`}>${linha(m[2])}</h${m[1].length}>`);
      continue;
    }
    if ((m = /^!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l))) { // incorporação: a outra nota aparece aqui dentro
      const a = achar(m[1].trim()); i++;
      if (a?.daPonte && !a.carregada && prof < 1) { C.garantir([a.c]); out.push(`<div class="mem-embutida"><a class="mem-embutida-cab" href="#/memoria/${atr(a.c)}">${o.svg(icArq(a.c))}${esc(curto(a.c))}</a><p class="mem-dica">Carregando…</p></div>`); continue; }
      const art = a && artefatoDaNota(a.c);
      if (art && prof < 1) { out.push(embutidoHtml(art, o.svg)); continue; }
      out.push(a && prof < 1 ? `<div class="mem-embutida"><a class="mem-embutida-cab" href="#/memoria/${atr(a.c)}">${o.svg(icArq(a.c))}${esc(curto(a.c))}</a><div class="mem-md">${md(conteudo(a, loja), { ...o, nota: null, semH1: true, prof: prof + 1 })}</div></div>` : `<p>${wl(m[1].trim())}</p>`);
      continue;
    }
    if (l.startsWith('|')) {
      const linhas = [];
      while (i < ls.length && ls[i].startsWith('|')) linhas.push(ls[i++]);
      const cels = (s) => s.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const corpo = linhas.filter((s, k) => !(k === 1 && /^[\s|:-]+$/.test(s)));
      out.push(`<div class="mem-rolagem"><table><thead><tr>${cels(corpo[0]).map((c) => `<th>${linha(c)}</th>`).join('')}</tr></thead><tbody>${corpo.slice(1).map((s) => `<tr>${cels(s).map((c) => `<td>${linha(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^- /.test(l)) {
      const itens = [];
      while (i < ls.length && /^- /.test(ls[i])) {
        const t = ls[i].slice(2), c = /^\[( |x)\]\s+(.*)/.exec(t);
        itens.push(c ? `<li class="chk"><input type="checkbox" ${nota ? `data-l="${i}"` : 'disabled'} ${c[1] === 'x' ? 'checked' : ''}><span>${linha(c[2])}</span></li>` : `<li>${linha(t)}</li>`);
        i++;
      }
      out.push(`<ul>${itens.join('')}</ul>`);
      continue;
    }
    if (/^\d+\. /.test(l)) {
      const itens = [];
      while (i < ls.length && /^\d+\. /.test(ls[i])) itens.push(`<li>${linha(ls[i++].replace(/^\d+\. /, ''))}</li>`);
      out.push(`<ol>${itens.join('')}</ol>`);
      continue;
    }
    if (l.startsWith('>')) {
      const bloco = [];
      while (i < ls.length && ls[i].startsWith('>')) bloco.push(ls[i++].replace(/^>\s?/, ''));
      const c = /^\[!(\w+)\]\s*(.*)$/.exec(bloco[0]);
      if (c) { const t = c[1].toLowerCase();
        out.push(`<div class="mem-callout ${IC_CALLOUT[t] ? t : 'note'}"><div class="mem-callout-t">${o.svg(IC_CALLOUT[t] || 'pencil')}${linha(c[2] || NOME_CALLOUT[t] || 'Nota')}</div>${bloco.slice(1).length ? `<p>${bloco.slice(1).map(linha).join('<br>')}</p>` : ''}</div>`); }
      else out.push(`<blockquote>${bloco.map(linha).join('<br>')}</blockquote>`);
      continue;
    }
    const par = [];
    while (i < ls.length && ls[i].trim() && !/^(#{1,3}\s|- |\||>|\d+\. |!\[\[)/.test(ls[i])) par.push(linha(ls[i++]));
    out.push(`<p>${par.join('<br>')}</p>`);
  }
  return out.join('');
}
function csv(txt, esc) {
  const ls = txt.trim().split('\n').map((l) => l.split(','));
  return `<div class="mem-rolagem"><table class="mem-csv"><thead><tr><th class="n"></th>${ls[0].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${ls.slice(1).map((l, k) => `<tr><td class="n">${k + 1}</td>${l.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function render(el, app) {
  const { loja, svg, esc, ha, params } = app;
  const segs = [params.a, params.b, params.c, params.d].filter(Boolean);
  const id = segs.join('/');
  const vista = segs[0] === 'historico' ? 'historico' : segs[0] === 'grafo' ? 'grafo' : segs.length === 1 && ESPECIAIS[segs[0]] ? segs[0] : 'arquivos';
  const caminho = (vista === 'arquivos' ? segs : segs.slice(1)).join('/');
  const arq = vista === 'arquivos' ? arquivo(caminho) : null;
  const pastaAtual = vista === 'arquivos' && !arq && ehPasta(caminho);
  const mdo = { esc, svg, loja };
  let cena = null, local = null, vivo = true, editando = false, previa = null, tPrevia = 0;
  const abertos = new Set();

  // ---------------------------------------------------------------- abas: a rota é a aba ativa
  // A raiz do cofre (lifeos) não é aba: é o fundo, o que aparece quando nenhuma nota está aberta. Toda aba pode ser fechada.
  if (!E.iniciado) { E.iniciado = true; E.abas = id ? [id] : ['agenda/semana-48.md', 'viagens/lisboa-2027.md'].filter((x) => arquivo(x)); E.ativa = id ? 0 : -1; }
  else if (!id) E.ativa = -1;
  else if (E.abas.includes(id)) E.ativa = E.abas.indexOf(id);
  else if (E.nova || E.ativa < 0) { E.abas.push(id); E.ativa = E.abas.length - 1; }
  else E.abas[E.ativa] = id;
  E.nova = false;
  if (E.dir === null) E.dir = innerWidth >= 1180;
  if (E.grafo.aberto === null) E.grafo.aberto = innerWidth >= 1100;
  if (arq) { const p = arq.c.split('/'); for (let k = 1; k < p.length; k++) E.pastas.add(p.slice(0, k).join('/')); }
  else if (pastaAtual && caminho) { const p = caminho.split('/'); for (let k = 1; k <= p.length; k++) E.pastas.add(p.slice(0, k).join('/')); }
  if (arq) E.vistos = [arq.c, ...(E.vistos || []).filter((c) => c !== arq.c)].slice(0, 6);
  if (arq && E.editar && arq.c.endsWith('.md')) { editando = true; E.fonte = null; }
  E.editar = false;

  // o histórico: sem a ponte, os commits de exemplo; com ela, o git log do cofre (ou de uma nota/pasta), sob demanda
  const commits = (c = '') => {
    if (!COFRE.ligado) return [...commitsVivos(loja), ...COMMITS].sort((a, b) => b.quando - a.quando);
    const l = COFRE.historico.get(c);
    if (!l) { C.carregarHistorico(c).catch((err) => console.warn('[memória] histórico', err)); return []; }
    return l;
  };
  const histCarregando = (c = '') => COFRE.ligado && !COFRE.historico.has(c);
  /** As linhas de um arquivo num commit (com a ponte, o diff chega sob demanda). */
  const diffDe = (k) => { if (!COFRE.ligado || !k.hash) return k.arqs; const d = COFRE.diffs.get(k.hash); if (!d) { C.carregarDiff(k.hash).catch(() => {}); return null; } return d; };
  if (arq?.daPonte) {
    app.aberto?.([arq.c]);
    if (!arq.carregada) C.carregarNota(arq.c).then((a) => { if (!vivo) return; if (a) C.avisar({ op: 'lida', id: a.c }); else { app.toast(`<b>${esc(curto(caminho))}</b> não está mais no cofre.`); app.ir('memoria'); } }).catch((err) => app.toast(`Não deu para ler a nota: ${esc(err.message)}`, 6000));
    if (arq.c.endsWith('.md')) { C.carregarLigacoes(arq.c).catch(() => {}); C.carregarMencoes(arq.c).catch(() => {}); }
  }
  const dentro = (c) => (x) => !c || x === c || x.startsWith(c + '/');
  const ultima = (c, lista = commits()) => {
    const k = lista.find((x) => x.arqs.some((a) => dentro(c)(a.c)));
    const reserva = ARQUIVOS.filter((a) => dentro(c)(a.c)).sort((a, b) => b.quando - a.quando)[0];
    return k && (!reserva || k.quando >= reserva.quando) ? k : reserva ? { quando: reserva.quando, autor: reserva.autor, via: reserva.via, exec: reserva.exec, msg: reserva.msg } : null;
  };
  const via = (v) => (v ? (rotaDaSkill(v) ? `<a href="#/${rotaDaSkill(v)}">${esc(v)}</a>` : esc(v)) : '');
  const quem = (k, comVia = true) => (k.autor === 'l' ? `<span class="mem-quem"><span class="avatar p">${svg('database')}</span><b>${esc(k.nome || 'LifeOS')}</b></span>` : k.autor === 'c'
    ? `<span class="mem-quem"><span class="avatar p claude">${svg('sparkle')}</span><b>Claude</b>${k.via && comVia ? ` <span class="suave">via</span> ${via(k.via)}` : ''}</span>`
    : `<span class="mem-quem"><span class="avatar p">${svg('user')}</span><b>você</b></span>`);
  const texto = () => (arq ? conteudo(arq, loja) : '');
  const rotuloAba = (x) => (x === '' ? ['database', 'Cofre'] : ESPECIAIS[x] ? [ESPECIAIS[x][0], ESPECIAIS[x][1].split(' ')[0] === 'Caixa' ? 'Entrada' : ESPECIAIS[x][1].split(' ')[0]] : x === 'grafo' || x.startsWith('grafo/') ? ['cubo3', 'Grafo'] : x === 'historico' || x.startsWith('historico/') ? ['clock', 'Histórico']
    : arquivo(x) ? [icArq(x), curto(x)] : ['pasta', x.split('/').pop()]);

  // ---------------------------------------------------------------- a casca: cofre · abas + nota · painéis
  el.innerHTML = `
    <div class="mem-app ${E.esq ? '' : 'sem-esq'} ${E.dir ? '' : 'sem-dir'}" id="mem-app">
      <aside class="mem-esq" data-tour="mem.cofre" aria-label="Cofre">
        <div class="mem-faixa" id="mem-faixa"></div>
        <div class="mem-painel" id="mem-painel"></div>
        <div class="mem-cofre-pe" data-tour="mem.cofre-pe"><span class="mem-cofre-nome" title="A pasta do LifeOS no seu computador">${svg('database')}<b>lifeos</b><small class="mono">${RAIZ}</small></span>
          <a class="btn-ic nu ${vista === 'grafo' ? 'on' : ''}" href="#/memoria/grafo" title="Grafo 3D do cofre">${svg('cubo3')}</a>
          <a class="btn-ic nu ${vista === 'historico' ? 'on' : ''}" href="#/memoria/historico" title="Histórico do cofre">${svg('clock')}</a></div>
      </aside>
      <section class="mem-centro">
        <div class="mem-abas" data-tour="mem.abas">
          <button class="btn-ic nu" id="mem-alt-esq" data-tour="mem.alt-esq" title="Mostrar ou esconder o cofre">${svg('menu')}</button>
          <div class="mem-abas-rolo" id="mem-abas"></div>
          <button class="btn-ic nu" id="mem-aba-mais" data-tour="mem.aba-mais" title="Abrir outra nota em uma aba nova (Ctrl+O)">${svg('plus')}</button>
          <button class="btn-ic nu direita" id="mem-alt-dir" data-tour="mem.alt-dir" title="Mostrar ou esconder os painéis">${svg('layers')}</button>
        </div>
        <div class="mem-barra" id="mem-barra" data-tour="mem.barra"></div>
        <div class="mem-rolo" id="mem-rolo"><div id="mem-corpo"></div></div>
        <div class="mem-status" id="mem-status" data-tour="mem.status"></div>
      </section>
      <aside class="mem-dir" id="mem-dir" data-tour="mem.paineis" aria-label="Painéis da nota"></aside>
      <div class="mem-veu" id="mem-veu"></div>
      <div class="mem-divisor esq" data-divisor="esq" data-tour="mem.divisor" title="Arraste para mudar a largura (duplo clique: tamanho padrão)"></div>
      <div class="mem-divisor dir" data-divisor="dir" title="Arraste para mudar a largura (duplo clique: tamanho padrão)"></div>
    </div>`;
  const $ = (s) => el.querySelector(s);
  const appEl = $('#mem-app'), corpo = $('#mem-corpo');
  const topo = document.getElementById('topo');
  const medir = () => appEl.style.setProperty('--mem-topo', (topo?.offsetHeight || 98) + 'px');
  medir();
  const roTopo = new ResizeObserver(medir); if (topo) roTopo.observe(topo);
  // só para o tour: no celular o cofre e os painéis são gavetas que começam fechadas; o tour pula o que está dentro de uma gaveta fechada
  const mqTour = matchMedia('(max-width: 760px)'), marcarTela = () => { appEl.dataset.tourTela = mqTour.matches ? 'estreita' : 'larga'; };
  marcarTela(); mqTour.addEventListener('change', marcarTela);
  // a largura das barras laterais: puxando a borda; fica lembrada entre as visitas
  const LARG = { esq: [180, 520], dir: [220, 600] };
  try { const l = JSON.parse(localStorage.getItem('lifeos-mem-larguras') || '{}'); for (const k of ['esq', 'dir']) if (l[k]) appEl.style.setProperty(`--${k}-u`, l[k] + 'px'); } catch { /* padrão */ }
  const guardarLarguras = () => { try { localStorage.setItem('lifeos-mem-larguras', JSON.stringify({ esq: parseInt(appEl.style.getPropertyValue('--esq-u')) || null, dir: parseInt(appEl.style.getPropertyValue('--dir-u')) || null })); } catch { /* só nesta visita */ } };
  appEl.addEventListener('pointerdown', (e) => {
    const d = e.target.closest('[data-divisor]'); if (!d || e.button !== 0) return;
    e.preventDefault(); const lado = d.dataset.divisor, r = appEl.getBoundingClientRect(); d.classList.add('puxando'); document.body.classList.add('mem-puxando'); d.setPointerCapture(e.pointerId);
    const mover = (ev) => { const [min, max] = LARG[lado], w = lado === 'esq' ? ev.clientX - r.left : r.right - ev.clientX;
      appEl.style.setProperty(`--${lado}-u`, Math.round(Math.max(min, Math.min(max, w))) + 'px'); };
    const soltar = () => { d.classList.remove('puxando'); document.body.classList.remove('mem-puxando'); d.removeEventListener('pointermove', mover); d.removeEventListener('pointerup', soltar); d.removeEventListener('pointercancel', soltar); guardarLarguras(); };
    d.addEventListener('pointermove', mover); d.addEventListener('pointerup', soltar); d.addEventListener('pointercancel', soltar);
  });
  appEl.addEventListener('dblclick', (e) => { const d = e.target.closest('[data-divisor]'); if (!d) return; appEl.style.removeProperty(`--${d.dataset.divisor}-u`); guardarLarguras(); });

  // ---------------------------------------------------------------- esquerda: arquivos · busca · tags · favoritos
  // a lente do LifeOS (o domínio escolhido no cabeçalho) também filtra o cofre: árvore e busca
  const dominioDe = (a) => a.props?.find((x) => x.k === 'dominio')?.v || DOMINIO_DA_PASTA[a.c.includes('/') ? a.c.split('/')[0] : ''] || null;
  const naLente = (a) => !loja.lente || dominioDe(a) === loja.lente;
  const avisoLente = () => (loja.lente && dominio(loja.lente) ? `<div class="mem-lente" data-tour="mem.lente">vendo só ${pilulaDominio(loja.lente)}<button class="btn p nu" data-lente="${atr(loja.lente)}">ver tudo</button></div>` : '');
  function arvore() {
    const filhos = (pre) => {
      const m = new Map();
      for (const a of ARQUIVOS) {
        if (!a.c.startsWith(pre) || !naLente(a)) continue;
        const resto = a.c.slice(pre.length), nome = resto.split('/')[0], dir = resto.includes('/');
        const x = m.get(nome) || { nome, dir, n: 0, quando: 0 };
        x.n++; x.quando = Math.max(x.quando, a.quando); m.set(nome, x);
      }
      return [...m.values()].sort((a, b) => (b.dir - a.dir) || (E.ordem === 'recente' ? b.quando - a.quando : ((b.nome === 'CLAUDE.md') - (a.nome === 'CLAUDE.md')) || a.nome.localeCompare(b.nome)));
    };
    const no = (pre, f, n) => {
      const c = pre + f.nome, on = c === caminho && vista === 'arquivos' || (!pre && vista === f.nome), livre = ehLivre(c);
      const fixa = FIXAS.includes(c); // a caixa de entrada e ideias/ não saem do lugar (mas recebem notas)
      if (f.dir) { const ab = E.pastas.has(c);
        return `<a class="mem-no ${on ? 'on' : ''}" href="#/memoria/${atr(c)}" style="--n:${n}" title="${atr(PASTAS[c]?.[1] || c)}" ${livre ? `data-solta="${atr(c)}" ${fixa ? '' : `draggable="true" data-mover="${atr(c)}"`}` : ''}><button class="mem-chev ${ab ? 'ab' : ''}" data-pasta="${atr(c)}" title="${ab ? 'Recolher' : 'Abrir'}">${svg('seta')}</button>${livre && !pre && !fixa ? `<button class="mem-ic-btn" id="mem-ic-${atr(c.replace(/[^\w-]/g, '-'))}" data-icone="${atr(c)}" title="Trocar o ícone da pasta">${svg(icPasta(c), 'mem-ic-pasta')}</button>` : svg(icPasta(c), 'mem-ic-pasta')}<span>${esc(f.nome)}</span>${livre ? `<button class="mem-sub" data-subpasta="${atr(c)}" title="Nova subpasta em ${atr(f.nome)}">${svg('plus')}</button>` : ''}<small>${f.n}</small></a>${ab ? nivel(c + '/', n + 1) : ''}`; }
      const inval = COFRE.ligado && arquivo(c)?.valida === false; // a nota que não passa no schema do tipo: o aviso, com o motivo na dica
      return `<a class="mem-no arq ${on ? 'on' : ''}" href="#/memoria/${atr(c)}" style="--n:${n}" ${livre && !c.endsWith('CLAUDE.md') ? `draggable="true" data-mover="${atr(c)}"` : ''}>${svg(icArq(c))}<span>${esc(f.nome.replace(/\.md$/, ''))}</span>${f.nome.endsWith('.csv') ? '<small class="mem-ext">CSV</small>' : ''}${inval ? `<i class="mem-no-aviso" title="${atr('Propriedades inválidas: ' + (arquivo(c).motivos || []).join('; '))}">${svg('info')}</i>` : ''}</a>`;
    };
    // no topo, as pastas vêm nas gavetas (Notas, Artefatos, Registros); dentro de cada pasta, a ordem de sempre
    const nivel = (pre, n) => { const fs = filhos(pre);
      if (pre) return fs.map((f) => no(pre, f, n)).join('');
      // cada gaveta tem título com setinha (recolhe e abre, fica lembrado); Artefatos aberta lista os artefatos direto, sem a pasta no meio
      const cab = (k, nome, dica, n, extra = '') => { const fechada = E.gavFechadas.has(k);
        return `<div class="mem-gaveta ${fechada ? 'fechada' : ''}" data-tour="mem.gaveta-${k}" title="${atr(dica)}" ${k === 'notas' ? 'data-solta=""' : ''}><button class="mem-gav-alt" data-gaveta="${k}" aria-expanded="${!fechada}" title="${fechada ? 'Abrir' : 'Recolher'} ${atr(nome)}">${svg('seta', 'mem-gav-seta')}<span>${nome}</span></button><small>${n}</small>${extra}</div>`; };
      return GAVETAS.map(([k, nome, dica]) => {
        if (k === 'artefatos') { const arts = listaArtefatos().filter((a) => naLente(arquivo(a.nota) || { c: a.nota, props: [] }));
          // uma pasta só, a Galeria: clicar mostra a galeria; a setinha abre e recolhe a lista dos artefatos
          const ab = E.pastas.has('artefatos');
          return cab(k, nome, dica, arts.length) + (E.gavFechadas.has(k) ? '' : `<a class="mem-no ${vista === 'arquivos' && caminho === 'artefatos' ? 'on' : ''}" href="#/memoria/artefatos" style="--n:0" title="A galeria dos artefatos"><button class="mem-chev ${ab ? 'ab' : ''}" data-pasta="artefatos" title="${ab ? 'Recolher' : 'Abrir'}">${svg('seta')}</button>${svg('board', 'mem-ic-pasta')}<span>Galeria</span><small>${arts.length}</small></a>`
            + (ab ? arts.map((a) => `<a class="mem-no arq ${arq?.c === a.nota ? 'on' : ''}" href="#/memoria/${atr(a.nota)}" style="--n:1" data-nota="${atr(a.nota)}">${svg(TIPOS_ART[a.tipo][1])}<span>${esc(a.titulo)}</span></a>`).join('') : '')); }
        const ps = fs.filter((f) => f.dir && gavetaDe(f.nome) === k).sort((x, y) => (k === 'notas' ? (FIXAS.includes(y.nome) - FIXAS.includes(x.nome)) || FIXAS.indexOf(x.nome) - FIXAS.indexOf(y.nome) : 0));
        if (!ps.length) return '';
        const total = ps.reduce((n2, f) => n2 + f.n, 0);
        return cab(k, nome, dica, total, k === 'notas' ? `<button class="mem-sub" data-subpasta="" title="Nova pasta em Notas">${svg('plus')}</button>` : '')
          + (E.gavFechadas.has(k) ? '' : ps.map((f) => no('', f, 0)).join('') + (k === 'notas' && lixo().length ? `<button class="mem-no mem-lixeira" id="mem-lixeira" data-tour="mem.lixeira" style="--n:0">${svg('trash')}<span>Lixeira</span><small>${lixo().length}</small></button>` : ''));
      }).join('') + fs.filter((f) => !f.dir).map((f) => no('', f, 0)).join(''); };
    return `<div class="mem-painel-cab" data-tour="mem.arvore-acoes"><span>Arquivos</span>
        <button class="btn-ic nu" id="mem-nova" title="Nova nota">${svg('pencil')}</button><button class="btn-ic nu" id="mem-nova-pasta" title="Nova pasta">${svg('pasta')}</button>
        <button class="btn-ic nu" id="mem-ordem" title="Ordenar: ${E.ordem === 'nome' ? 'por nome (clique para ver as mais recentes primeiro)' : 'mais recentes primeiro (clique para ordenar por nome)'}">${svg(E.ordem === 'nome' ? 'list' : 'clock')}</button>
        <button class="btn-ic nu" id="mem-recolher" title="Recolher todas as pastas">${svg('minus')}</button></div>
      <nav class="mem-arvore" id="mem-arvore" data-tour="mem.arvore"><a class="mem-no raiz ${!caminho && vista === 'arquivos' ? 'on' : ''}" href="#/memoria" style="--n:0">${svg('database')}<span>lifeos</span><small>${ARQUIVOS.filter((a) => naLente(a) && (!COFRE.ligado || a.daPonte)).length}</small></a>${avisoLente()}${nivel('', 0)}</nav>`;
  }
  // a busca: com a ponte, `GET /api/busca` (FTS5 no índice, com `tag:` e `path:` e o filtro de domínio); sem ela, aqui mesmo
  const marcas = (h) => String(h || '').replace(/<(?!\/?mark>)/g, '&lt;'); // a ponte já escapou o texto: só o <mark> passa
  let tBusca = 0;
  function buscarNaPonte(q, alvo, limite = 50) {
    const k = q + '|' + (loja.lente || '') + '|' + limite;
    if (alvo.k === k) return alvo.r;
    if (alvo.pedindo !== k) {
      alvo.pedindo = k; clearTimeout(tBusca);
      tBusca = setTimeout(() => C.buscar(q, { limite, dominio: loja.lente }).then((r) => {
        if (alvo.pedindo !== k) return; alvo.k = k; alvo.pedindo = null;
        alvo.r = r.resultados.map((x) => ({ a: arquivo(x.caminho) || { c: x.caminho, props: [] }, linhas: (x.linhas || []).slice(0, 3).map(marcas), total: r.total }));
        alvo.apps = r.apps || []; // os registros dos apps plugin (onda 5.2), com o selo do app
        if (vivo) alvo.depois?.();
      }, (err) => { alvo.pedindo = null; alvo.k = k; alvo.r = []; alvo.apps = []; alvo.erro = err.message; if (vivo) alvo.depois?.(); }), 180);
    }
    return null;
  }
  E.busca ||= {};
  function achar(q) {
    if (COFRE.ligado) { E.busca.depois = () => { if (E.painel !== 'busca') return; const el2 = $('#mem-q'), foco = !!el2 && document.activeElement === el2, pos = el2?.selectionStart ?? 0; desenharEsq(); if (foco) { const n2 = $('#mem-q'); n2?.focus(); n2?.setSelectionRange(pos, pos); } }; return buscarNaPonte(q, E.busca); }
    const tag = /(?:^|\s)tag:#?([\wà-ú-]+)/i.exec(q)?.[1]?.toLowerCase(), path = /(?:^|\s)path:(\S+)/i.exec(q)?.[1]?.toLowerCase();
    const livre = q.replace(/(?:^|\s)(tag|path):\S+/gi, ' ').trim().toLowerCase();
    return ARQUIVOS.map((a) => {
      if (!naLente(a)) return null;
      if (tag && !tagsDe(a, loja).includes(tag)) return null;
      if (path && !a.c.toLowerCase().includes(path)) return null;
      const linhas = [];
      if (livre) {
        const noNome = a.c.toLowerCase().includes(livre);
        for (const l of conteudo(a, loja).split('\n')) {
          const k = l.toLowerCase().indexOf(livre);
          if (k >= 0 && linhas.length < 3) linhas.push(`${esc(l.slice(Math.max(0, k - 28), k))}<mark>${esc(l.slice(k, k + livre.length))}</mark>${esc(l.slice(k + livre.length, k + livre.length + 60))}`);
        }
        if (!linhas.length && !noNome) return null;
      }
      return { a, linhas };
    }).filter(Boolean);
  }
  // um registro de app na busca: o título, o selo do app e o trecho; clicar abre a tela do app (`#/apps/<slug>?id=`)
  const seloDoApp = (x) => `<em class="rotulo" data-selo-app="${atr(x.app)}" style="font-style:normal">${esc(x.nome)}</em>`;
  const resDoApp = (x) => `<a class="mem-res" data-res-app="${atr(x.app)}" href="${atr(x.href)}"><b>${svg('apps')}${esc(x.titulo || 'Registro ' + x.id)} ${seloDoApp(x)}</b><small>registro do app ${esc(x.nome)}</small>${x.trecho ? `<span>${marcas(x.trecho)}</span>` : ''}</a>`;
  function painelBusca() {
    const ach = E.q.trim() ? achar(E.q.trim()) : null; // com a ponte, null enquanto a resposta não chega
    const doApp = ach && COFRE.ligado ? E.busca.apps || [] : [];
    const nNotas = ach?.length ? ach[0].total ?? ach.length : 0;
    return `<div class="mem-painel-cab"><span>Buscar</span></div>
      <div class="mem-painel-corpo"><label class="campo">${svg('search')}<input id="mem-q" placeholder="Buscar nas notas" autocomplete="off" value="${atr(E.q)}"></label>
        <p class="mem-dica">Use <button data-op="tag:">tag:</button> e <button data-op="path:">path:</button> para filtrar. Ex.: <code>tag:diario treino</code></p>${avisoLente()}</div>
      <div class="mem-resultados" id="mem-resultados">${ach === null ? (E.q.trim() ? '<p class="mem-res-n">Buscando…</p>' : '') : ach.length || doApp.length ? `<p class="mem-res-n">${nNotas} ${nNotas === 1 ? 'nota' : 'notas'}${doApp.length ? ` · ${doApp.length} ${doApp.length === 1 ? 'registro de app' : 'registros de apps'}` : ''}</p>` + ach.map(({ a, linhas }) =>
        `<a class="mem-res" href="#/memoria/${atr(a.c)}"><b>${svg(icArq(a.c))}${esc(curto(a.c))}</b><small>${esc(a.c)}</small>${linhas.map((l) => `<span>${l}</span>`).join('')}</a>`).join('') + doApp.map(resDoApp).join('')
        : `<div class="mem-res-vazio"><p>Nenhuma nota com isso.</p><button class="btn p" id="mem-perg">${svg('sparkle')}Perguntar ao Claude</button></div>`}</div>`;
  }
  function todasTags() {
    const n = {};
    for (const a of ARQUIVOS) for (const t of tagsDe(a, loja)) n[t] = (n[t] || 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }
  function painelTags() {
    return `<div class="mem-painel-cab"><span>Tags</span></div>
      <nav class="mem-lista-tags">${todasTags().map(([t, n]) => `<button data-tag="${atr(t)}"><span>#${esc(t)}</span><small>${n}</small></button>`).join('')}</nav>`;
  }
  function painelFav() {
    const fs = [...FAVORITOS].filter((c) => arquivo(c) || ehPasta(c));
    return `<div class="mem-painel-cab"><span>Favoritos</span></div>
      <nav class="mem-arvore">${fs.map((c) => `<a class="mem-no arq ${c === caminho ? 'on' : ''}" href="#/memoria/${atr(c)}" style="--n:0">${svg('flag', 'mem-ic-fav')}<span>${esc(curto(c))}</span><small class="mem-ext">${esc(c.includes('/') ? c.split('/')[0] : '')}</small></a>`).join('')
        || '<p class="mem-dica" style="padding:8px 12px">Nenhuma nota favorita. Abra uma nota e clique na bandeira.</p>'}</nav>`;
  }
  function desenharEsq(foco = false) {
    const P = [['arquivos', 'pasta', 'Arquivos'], ['busca', 'search', 'Buscar'], ['tags', 'tag', 'Tags'], ['favoritos', 'flag', 'Favoritos']];
    const cont = V.contadores(), hojeC = notaDoDia();
    const A = [['calgrid', 'Nota de hoje', 'memoria/' + hojeC, 0, arq?.c === hojeC], ['inbox', 'Caixa de entrada', 'memoria/entrada', cont.entrada, vista === 'entrada'],
      ['sprout', 'Triagem: as propostas do Claude', 'memoria/triagem', cont.jardim, vista === 'triagem'], ['sparkle', 'Perguntar à memória', 'memoria/perguntar', 0, vista === 'perguntar'],
      ['board', 'Artefatos: o que já está pronto para ver e mostrar', 'memoria/artefatos', 0, vista === 'arquivos' && (caminho === 'artefatos' || !!(arq && artefatoDaNota(arq.c)))]];
    $('#mem-faixa').innerHTML = `<div class="mem-faixa-g" data-tour="mem.faixa">${P.map(([k, ic, n]) => `<button class="${E.painel === k ? 'on' : ''}" data-painel="${k}" title="${n}">${svg(ic)}</button>`).join('')}</div>
      <div class="mem-faixa-g at" data-tour="mem.atalhos">${A.map(([ic, n, rota, k, on]) => `<a class="${on ? 'on' : ''}" href="#/${atr(rota)}" title="${n}${k ? ` (${k} esperando)` : ''}">${svg(ic)}${k ? `<em>${k}</em>` : ''}</a>`).join('')}</div>`;
    const p = $('#mem-painel');
    p.dataset.tour = 'mem.painel-' + E.painel; // só para o tour: o painel aberto (arquivos, busca, tags ou favoritos)
    p.innerHTML = E.painel === 'busca' ? painelBusca() : E.painel === 'tags' ? painelTags() : E.painel === 'favoritos' ? painelFav() : arvore();
    const arv = p.querySelector('#mem-arvore'); if (arv) { arv.scrollTop = E.rolagem; arv.addEventListener('scroll', () => { E.rolagem = arv.scrollTop; }); }
    const q = p.querySelector('#mem-q');
    if (q) {
      q.addEventListener('input', () => { E.q = q.value; const pos = q.selectionStart; desenharEsq(); const n = $('#mem-q'); n.focus(); n.setSelectionRange(pos, pos); });
      if (foco) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    }
  }
  const buscar = (q) => { E.painel = 'busca'; E.q = q; if (estreito()) appEl.classList.add('gav-esq'); else { E.esq = true; appEl.classList.remove('sem-esq'); } desenharEsq(true); };

  // ---------------------------------------------------------------- abas e barra da nota
  function desenharAbas() {
    $('#mem-abas').innerHTML = E.abas.map((x, k) => { const [ic, nome] = rotuloAba(x);
      return `<a class="mem-aba ${k === E.ativa ? 'on' : ''}" href="#/memoria${x ? '/' + atr(x) : ''}" data-aba="${k}" title="${atr(x || RAIZ)}">${svg(ic)}<span>${esc(nome)}</span>${true ? `<button class="mem-aba-x" data-fecha="${k}" title="Fechar a aba">${svg('x')}</button>` : ''}</a>`; }).join('');
    $('#mem-abas .mem-aba.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const trilha = (c, base = 'memoria') => { const p = c ? c.split('/') : [];
    return `<nav class="mem-caminho" aria-label="Caminho"><a href="#/${base}">lifeos</a>${p.map((s, k) => `<span class="sep">/</span><a href="#/${base}/${atr(p.slice(0, k + 1).join('/'))}" class="${k === p.length - 1 ? 'on' : ''}">${esc(k === p.length - 1 ? s.replace(/\.md$/, '') : s)}</a>`).join('')}</nav>`; };
  function desenharBarra() {
    const b = $('#mem-barra');
    b.dataset.tour = vista === 'historico' ? 'mem.filtro' : arq ? 'mem.barra' : ESPECIAIS[vista] ? 'mem.barra-vista' : 'mem.barra-pasta';
    if (vista === 'grafo') b.innerHTML = `<nav class="mem-caminho"><a href="#/memoria">lifeos</a><span class="sep">/</span><a class="on">Grafo 3D</a></nav><span class="direita suave p">arraste para girar · clique numa nota para abrir</span>`;
    else if (vista === 'historico') b.innerHTML = `${caminho ? trilha(caminho, 'memoria/historico') + `<a class="btn p nu" data-tour="mem.tirar-filtro" href="#/memoria/historico">${svg('x')}tirar filtro</a>` : `<nav class="mem-caminho"><a href="#/memoria">lifeos</a><span class="sep">/</span><a class="on">Histórico</a></nav>`}
      <div class="seg direita" id="mem-quem" data-tour="mem.quem"><button class="${E.quemHist === '' ? 'on' : ''}" data-q="">Tudo</button><button class="${E.quemHist === 'c' ? 'on' : ''}" data-q="c">Claude</button><button class="${E.quemHist === 'v' ? 'on' : ''}" data-q="v">Você</button></div>`;
    else if (ESPECIAIS[vista]) b.innerHTML = `<nav class="mem-caminho"><a href="#/memoria">lifeos</a><span class="sep">/</span><a class="on">${ESPECIAIS[vista][1]}</a></nav>`;
    else if (arq && AR.ehArtefato(arq) && !editando) { b.dataset.tour = 'mem.art-barra'; b.innerHTML = trilha(arq.c) + AR.barra(arq); }
    else if (arq) {
      const fav = FAVORITOS.has(arq.c), ehMd = arq.c.endsWith('.md') && !V.ehDia(arq), dono = donoDe(arq);
      b.innerHTML = `${trilha(arq.c)}<div class="mem-barra-acoes">
        ${editando ? `<span class="suave p mem-so-g">Ctrl+S salva</span><button class="btn p" id="mem-cancelar">Cancelar</button><button class="btn p ok" id="mem-salvar" data-tour="mem.salvar">${svg('check')}Salvar</button>`
          : `${dono ? `<a class="btn p pri" data-tour="mem.abrir-no" href="#/${atr(dono.rota)}" title="Esta nota é ${PREP[dono.nome] === 'na' ? 'da' : PREP[dono.nome] === 'no' ? 'do' : 'de'} ${esc(dono.nome)}: você muda por lá">${svg('external')}<span class="mem-so-g">${esc(dono.abrir)}</span></a>`
            : ehMd ? `<div class="seg" id="mem-modo" data-tour="mem.modo" title="Leitura ⇄ Edição (Ctrl+E)"><button class="on" data-m="ler" title="Leitura">${svg('book')}</button><button data-m="editar" title="Edição: o markdown e o frontmatter">${svg('pencil')}</button></div>` : ''}
          <button class="btn-ic nu ${fav ? 'mem-fav' : ''}" id="mem-fav" data-tour="mem.fav" title="${fav ? 'Tirar dos favoritos' : 'Pôr nos favoritos'}">${svg('flag')}</button>
          <button class="btn p ${dono ? '' : 'pri'}" id="mem-pedir" data-tour="mem.pedir" title="${dono ? 'O Claude pode mudar esta nota por você' : 'Pedir algo ao Claude sobre esta nota'}">${svg('sparkle')}<span class="mem-so-g">Pedir ao Claude</span></button>
          <button class="btn-ic nu" id="mem-mais" data-tour="mem.mais" title="Mais">${svg('dots')}</button>`}</div>`;
    } else if (pastaAtual && (caminho === 'artefatos' || !caminho)) b.innerHTML = trilha(caminho); // o fundo do cofre já tem a busca e o Nova nota
    else if (pastaAtual) {
      const ap = APP_DA_PASTA[caminho.split('/')[0]];
      b.innerHTML = `${trilha(caminho)}<div class="mem-barra-acoes">${ap ? `<a class="btn p" data-tour="mem.abrir-app" href="#/${ap[1]}">${svg('apps')}<span class="mem-so-g">Abrir o app ${esc(ap[0])}</span></a>` : ''}
        <button class="btn p" id="mem-nova-aqui" data-tour="mem.nova-aqui">${svg('plus')}<span class="mem-so-g">Nova nota${caminho ? ' aqui' : ''}</span></button></div>`;
    } else b.innerHTML = trilha(caminho);
  }

  // ---------------------------------------------------------------- propriedades (o frontmatter da nota)
  let novaProp = false;
  const estagioHtml = (v) => `<span class="mem-est ${atr(v)}">${esc(ESTAGIOS[v]?.[0] || v)}</span>`;
  function valorProp(p) {
    if (p.k === 'estagio') return `<button class="mem-est-b" id="mem-est" title="Mudar o estágio">${estagioHtml(p.v)}${svg('chevbaixo')}</button><span class="mem-est-d">${esc(ESTAGIOS[p.v]?.[1] || '')}</span>`;
    if (p.k === 'dominio') return `${pilulaDominio(p.v, { lente: true }) || `<span class="suave">${esc(p.v || 'sem domínio')}</span>`}<button class="mem-prop-ed" id="mem-dom" title="Trocar o domínio">${svg('pencil')}</button><span class="mem-est-d">a área da vida</span>`;
    if (p.t === 'caixa') return `<input type="checkbox" class="mem-in-caixa" data-p="${atr(p.k)}" ${p.v ? 'checked' : ''} aria-label="${atr(p.k)}">`;
    if (p.t === 'lista') return `<span class="mem-pilulas">${(p.v || []).map((v, k) => `<span class="mem-pil ${p.k === 'tags' ? 'tag' : ''}">${p.k === 'tags' ? `<a class="mem-tag" data-tag="${atr(v)}" href="#/memoria">#${esc(v)}</a>` : esc(v)}<button data-tira="${atr(p.k)}" data-i="${k}" title="Tirar">${svg('x')}</button></span>`).join('')}<input class="mem-in mem-in-lista" data-junta="${atr(p.k)}" placeholder="${(p.v || []).length ? '+' : 'vazio'}" aria-label="Acrescentar em ${atr(p.k)}"></span>`;
    if (p.t === 'link') {
      if (p.href) return `<a class="mem-wl lugar" href="#/${atr(p.href)}">${svg(p.href.startsWith('apps') ? 'apps' : p.href.startsWith('agenda') ? 'calcheck' : p.href.startsWith('diario') ? 'notebook' : p.href.startsWith('email') ? 'mail' : p.href.startsWith('rotinas') ? 'clock' : p.href.startsWith('entregas') ? 'box' : p.href.startsWith('atividade') ? 'play' : p.href.startsWith('memoria') ? 'calgrid' : 'zap')}${esc(p.v)}</a>`;
      const a = arquivo(p.v);
      return p.v ? `<a class="mem-wl ${a ? '' : 'falta'}" href="#/memoria/${atr(p.v)}" data-nota="${atr(p.v)}">${esc(curto(p.v))}</a><button class="mem-prop-ed" data-troca="${atr(p.k)}" title="Trocar a nota">${svg('pencil')}</button>`
        : `<input class="mem-in" data-p="${atr(p.k)}" list="mem-notas" placeholder="pasta/nota.md">`;
    }
    if (p.t === 'objeto') return `<code class="mem-in mem-obj" title="Um valor composto: mude no modo Edição">${esc(JSON.stringify(p.v))}</code>`;
    if (p.t === 'numero') return `<input class="mem-in mono" type="number" step="any" data-p="${atr(p.k)}" value="${atr(p.v)}">`;
    if (p.t === 'data') return donoDe(arq) && !editando ? `<span class="mem-data-txt">${esc(dataBr(p.v))}</span>` : `<input class="mem-in" type="date" data-p="${atr(p.k)}" value="${atr(p.v)}">`;
    return `<input class="mem-in" data-p="${atr(p.k)}" value="${atr(p.v)}" placeholder="vazio">`;
  }
  function desenharProps(focar) {
    const s = $('#mem-props'); if (!s) return;
    s.classList.toggle('so-leitura', !!donoDe(arq) && !editando);
    s.classList.toggle('fechada', E.propsFechadas);
    s.innerHTML = `<button class="mem-props-cab" id="mem-props-alt" aria-expanded="${!E.propsFechadas}">${svg('seta', 'seta')}Propriedades<span class="contador">${arq.props.length}</span></button>
      <div class="mem-props-linhas">${arq.props.map((p) => `<div class="mem-prop" data-k="${atr(p.k)}"><span class="mem-prop-k" title="${TIPOS_PROP[p.t]}">${IC_PROP[p.t]}<span>${esc(p.k)}</span></span>
          <div class="mem-prop-v">${valorProp(p)}</div><button class="mem-prop-x" data-rm="${atr(p.k)}" title="Remover a propriedade">${svg('x')}</button></div>`).join('')}
        ${novaProp ? `<form class="mem-prop nova" id="mem-prop-form"><input class="mem-in" id="mem-prop-nome" placeholder="nome" autocomplete="off" aria-label="Nome da propriedade">
            <select class="mem-in" id="mem-prop-tipo" aria-label="Tipo">${Object.entries(TIPOS_PROP).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
            <button class="btn p ok" type="submit">Adicionar</button><button class="btn p nu" type="button" id="mem-prop-desiste">Cancelar</button></form>`
          : `<button class="mem-prop-mais" id="mem-prop-mais">${svg('plus')}Adicionar propriedade</button>`}
        <datalist id="mem-notas">${(COFRE.ligado ? ARQUIVOS.filter((a) => a.c.endsWith('.md') && a.gaveta === 'notas').slice(0, 3000) : ARQUIVOS).map((a) => `<option value="${atr(a.c)}">`).join('')}</datalist></div>`;
    if (s.classList.contains('so-leitura')) s.querySelectorAll('.mem-props-linhas input, .mem-props-linhas select, .mem-props-linhas button').forEach((x) => { x.disabled = true; });
    if (focar) s.querySelector(focar)?.focus();
  }
  const mostra = (p) => (p.t === 'lista' ? `[${(p.v || []).join(', ')}]` : p.t === 'link' && !p.href ? `[[${p.v}]]` : String(p.v ?? ''));
  function mudarProp(k, fn, msg) {
    const p = arq.props.find((x) => x.k === k); if (!p) return;
    const copia = C.copiaDaNota(arq), antes = mostra(p); fn(p); const depois = mostra(p);
    if (antes === depois) return;
    registrar(arq.c, msg || `${k}: ${antes || 'vazio'} → ${depois || 'vazio'}`, [`-${k}: ${antes}`, `+${k}: ${depois}`]);
    persistir(copia, 'A propriedade não foi gravada');
    depoisDeMudar();
  }
  // com a ponte, toda mudança feita na nota aberta (propriedade, caixa do corpo, ligação) vai para o arquivo: PUT /api/nota
  // (otimista: se a ponte recusar, a nota volta ao que era e sai o aviso)
  function persistir(copia, erro) { if (COFRE.ligado && arq?.daPonte) C.gravarNota(arq, copia, { erro, mesmoAssim: !!donoDe(arq) }); }
  // depois de uma mudança sua: o que depende dela (painéis, status, árvore) é redesenhado; o corpo da nota fica como está
  function depoisDeMudar({ tudo = false } = {}) {
    if (tudo) desenharCentro(); else desenharProps();
    desenharDir(); desenharStatus(); desenharEsq();
  }

  // ---------------------------------------------------------------- a nota
  function nota() {
    const txt = texto();
    if (arq.c.endsWith('.csv')) return `<article class="mem-folha larga"><h1 class="mem-titulo">${esc(arq.c.split('/').pop())}</h1>
      <p class="suave" style="margin-bottom:16px">Tabela de dados. Uma skill acrescenta linhas; os apps e o Claude leem daqui.</p><div class="caixa mem-csv-corpo" data-tour="mem.csv">${csv(txt, esc)}</div></article>`;
    if (editando) { const fonte = fonteDoEditor();
      return `<article class="mem-folha"><p class="mem-edit-dica">${svg('pencil')}Edição: o que fica entre <code>---</code> são as propriedades (o frontmatter). Embaixo, o markdown da nota.</p>
      <textarea class="mem-editor" id="mem-editor" data-tour="mem.editor" spellcheck="false" aria-label="Fonte da nota" ${fonte === null ? 'disabled placeholder="Abrindo o arquivo…"' : ''}>${esc(fonte ?? '')}</textarea></article>`; }
    if (arq.daPonte && !arq.carregada) return `<article class="mem-folha"><h1 class="mem-titulo">${esc(arq.titulo || curto(arq.c))}</h1>
      <section class="mem-props" id="mem-props" data-tour="mem.props"></section><div class="mem-md" id="mem-md" data-tour="mem.corpo"><p class="mem-dica mem-carregando">${svg('giro', 'gira')}Abrindo a nota…</p></div></article>`;
    const h1 = /^#\s+(.*)$/m.exec(txt)?.[1];
    const dia = V.ehDia(arq), dono = donoDe(arq);
    return `<article class="mem-folha">
      ${dia ? V.navDia(arq) : ''}
      <h1 class="mem-titulo">${esc(h1 || curto(arq.c))}</h1>
      ${arq.daPonte && arq.valida === false ? `<div class="aviso mem-invalida" data-tour="mem.invalida">${svg('info', 'st atencao')}<div><b>As propriedades não batem com o tipo ${esc(arq.tipo || 'nota')}.</b> ${esc((arq.motivos || []).join('; ') || 'Confira o frontmatter.')} A nota está em <a href="#/memoria">Para rever</a>; corrija no modo Edição.</div></div>` : ''}
      ${dono && !dia ? `<div class="mem-dono" data-tour="mem.dono">${svg('shield')}<span>Esta nota é ${PREP[dono.nome] === 'na' ? 'da' : PREP[dono.nome] === 'no' ? 'do' : 'de'} <b>${esc(dono.nome)}</b>: você muda por lá. O Claude também pode mudar, se você pedir no chat ou em <b>Pedir ao Claude</b>.</span><a class="btn p" href="#/${atr(dono.rota)}">${esc(dono.abrir)}</a></div>` : ''}
      <section class="mem-props" id="mem-props" data-tour="mem.props"></section>
      <div class="mem-md" id="mem-md" data-tour="${dia ? 'mem.corpo-dia' : 'mem.corpo'}">${md(txt, { ...mdo, nota: dia || dono ? null : arq, semH1: !!h1, res: resolvidas() })}</div>
    </article>`;
  }
  // com a ponte, o editor mostra o arquivo de verdade (GET /api/nota/fonte) e salvar manda o texto inteiro (PUT): a ponte
  // lê o frontmatter, valida pelo tipo e grava; se o YAML não se lê, recusa e o texto continua no editor
  const resolvidas = () => { const l = arq && COFRE.ligacoes.get(arq.c); return l ? new Map(l.saidas.filter((x) => x.para).map((x) => [x.alvo, x.para])) : null; };
  function fonteDoEditor() {
    if (!arq.daPonte) return yaml(arq.props) + texto();
    if (E.fonte?.c === arq.c) return E.fonte.texto;
    C.lerFonte(arq.c).then((f) => { E.fonte = { c: arq.c, texto: f.texto, mtime: f.mtime }; if (vivo && editando) { desenharCentro(); $('#mem-editor')?.focus(); } },
      (err) => { app.toast(`Não deu para abrir o arquivo: ${esc(err.message)}`, 6000); editando = false; if (vivo) { desenharBarra(); desenharCentro(); desenharStatus(); } });
    return null;
  }
  function entrarEdicao({ mesmoAssim = false } = {}) {
    editando = true; E.fonte = null; E.mesmoAssim = mesmoAssim;
    desenharBarra(); desenharCentro(); desenharStatus(); $('#mem-editor')?.focus();
  }
  let salvando = false;
  function salvarNaPonte(ed) {
    if (salvando || ed.disabled) return;
    const dono = donoDe(arq), antes = arq.props.map((p) => ({ ...p })), texto = ed.value.replace(/\r/g, '');
    if (E.fonte && texto === E.fonte.texto) { editando = false; desenharBarra(); depoisDeMudar({ tudo: true }); return; }
    salvando = true;
    C.gravarFonte(arq.c, texto, { mtime: E.fonte?.mtime, mesmoAssim: !!dono || E.mesmoAssim }).then(({ nota: n }) => {
      salvando = false; E.fonte = null; editando = false;
      const props = arq.props, sumiu = dono ? antes.filter((p) => !props.some((q) => q.k === p.k)).map((p) => p.k) : [], virou = dono ? antes.filter((p) => props.some((q) => q.k === p.k && q.t !== p.t)).map((p) => p.k) : [];
      if (sumiu.length || virou.length) setTimeout(() => app.toast(`Atenção: ${sumiu.length ? `${sumiu.map((k) => `<b>${esc(k)}</b>`).join(', ')} ${sumiu.length === 1 ? 'sumiu' : 'sumiram'}` : ''}${sumiu.length && virou.length ? ' e ' : ''}${virou.length ? `${virou.map((k) => `<b>${esc(k)}</b>`).join(', ')} mudou de tipo` : ''}. ${esc(dono.nome)} pode não mostrar esta nota direito.`, 8000), 50);
      else if (n.validacao && !n.validacao.ok) app.toast(`Nota salva, mas as propriedades não batem com o tipo <b>${esc(n.validacao.tipo)}</b>: ${esc(n.validacao.motivos.join('; '))}. Ela fica em Para rever.`, 8000);
      else app.toast(`Nota salva. Fica no <a href="#/memoria/historico/${atr(arq.c)}">histórico</a> como sua.`);
      if (vivo) { desenharBarra(); depoisDeMudar({ tudo: true }); }
    }, (err) => { salvando = false; app.toast(`Não salvei: ${esc(err.message)}`, 8000); $('#mem-editor')?.focus(); });
  }
  function salvar() {
    const ed = $('#mem-editor'); if (!ed) return;
    if (arq.daPonte) { salvarNaPonte(ed); return; }
    const antes = yaml(arq.props) + texto(), { props, txt } = lerFonte(ed.value.replace(/\r/g, ''), arq.props);
    const d = diffLinhas(antes, yaml(props) + txt), dono = donoDe(arq);
    const sumiu = dono ? arq.props.filter((p) => !props.some((q) => q.k === p.k)).map((p) => p.k) : [], virou = dono ? arq.props.filter((p) => props.some((q) => q.k === p.k && q.t !== p.t)).map((p) => p.k) : [];
    arq.props = props; arq.txt = txt; arq.editada = true;
    if (sumiu.length || virou.length) setTimeout(() => app.toast(`Atenção: ${sumiu.length ? `${sumiu.map((k) => `<b>${esc(k)}</b>`).join(', ')} ${sumiu.length === 1 ? 'sumiu' : 'sumiram'}` : ''}${sumiu.length && virou.length ? ' e ' : ''}${virou.length ? `${virou.map((k) => `<b>${esc(k)}</b>`).join(', ')} mudou de tipo` : ''}. ${esc(dono.nome)} pode não mostrar esta nota direito.`, 8000), 50);
    const art = artefatoDaNota(arq.c);
    if (art) { // a nota companheira continua viva: o que você escreveu em Anotações (e a descrição) passa para o artefato
      art.livre = (/## Anotações\n([\s\S]*)$/.exec(txt)?.[1] || '').trim().replace(/^\*Nada ainda[^\n]*\*$/, '');
      const desc = /^#[^\n]*\n+([^\n#][^\n]*)/.exec(txt)?.[1]?.trim(); if (desc) art.descricao = desc;
      arq.editada = false;
    }
    editando = false;
    if (d.some((l) => l[0] !== ' ')) { registrar(arq.c, `editei ${curto(arq.c)}`, d.slice(0, 14)); app.toast(`Nota salva. Ficou no <a href="#/memoria/historico/${atr(arq.c)}">histórico</a> como sua.`); }
    desenharBarra(); depoisDeMudar({ tudo: true });
  }

  // ---------------------------------------------------------------- uma pasta: as notas como tabela, com as propriedades em colunas
  const OCULTAS = ['app', 'skill', 'criada', 'aliases', 'tipo', 'dominio'];
  function celula(p) {
    if (!p) return '<td class="vazia">—</td>';
    if (p.k === 'estagio') return `<td>${estagioHtml(p.v)}</td>`;
    if (p.k === 'dominio') return `<td>${pilulaDominio(p.v, { lente: true }) || esc(p.v)}</td>`;
    if (p.t === 'caixa') return `<td class="c">${p.v ? svg('check', 'mem-sim') : '<span class="mem-nao">—</span>'}</td>`;
    if (p.t === 'numero') return `<td class="num">${num(p.v)}</td>`;
    if (p.t === 'data') return `<td class="data">${dataBr(p.v)}</td>`;
    if (p.t === 'lista') return `<td><span class="mem-pilulas">${(p.v || []).map((v) => `<span class="mem-pil ${p.k === 'tags' ? 'tag' : ''}">${p.k === 'tags' ? '#' : ''}${esc(v)}</span>`).join('')}</span></td>`;
    if (p.t === 'link') return `<td>${p.href ? `<a href="#/${atr(p.href)}">${esc(p.v)}</a>` : `<a class="mem-wl ${arquivo(p.v) ? '' : 'falta'}" href="#/memoria/${atr(p.v)}" data-nota="${atr(p.v)}">${esc(curto(p.v))}</a>`}</td>`;
    return `<td>${esc(p.v)}</td>`;
  }
  function pasta() {
    const pre = caminho ? caminho + '/' : '', cs = commits();
    const notas = ARQUIVOS.filter((a) => a.c.startsWith(pre) && !a.c.slice(pre.length).includes('/'));
    const subs = [...new Set(ARQUIVOS.filter((a) => a.c.startsWith(pre) && a.c.slice(pre.length).includes('/')).map((a) => a.c.slice(pre.length).split('/')[0]))].sort();
    const leia = arquivo(pre + 'CLAUDE.md'), ap = APP_DA_PASTA[caminho.split('/')[0]];
    if (leia?.daPonte && !leia.carregada) C.garantir([leia.c]); // as regras da pasta (ou "O que o Claude sabe sobre você") chegam sob demanda
    const regras = leia ? `<section class="caixa mem-regras" data-tour="mem.readme"><div class="caixa-cab">${svg('book')}<a href="#/memoria/${atr(leia.c)}" style="color:inherit">CLAUDE.md</a>
        <span class="suave p" style="font-weight:400">as regras ${caminho ? 'desta pasta' : 'do LifeOS'}: o Claude lê antes de trabalhar aqui</span></div>
        <div class="mem-md">${md(conteudo(leia, loja), { ...mdo, semH1: true, prof: 1 })}</div></section>` : '';
    if (!caminho) { // o fundo do cofre: aparece quando nenhuma nota está aberta
      const bytes = ARQUIVOS.reduce((s2, a) => s2 + a.bytes, 0), semana = cs.filter((k) => k.quando > Date.now() - 7 * 864e5);
      const nEnt = V.contadores().entrada, nJar = V.contadores().jardim;
      const trechoDe = (a) => conteudo(a, loja).split('\n').map((l) => l.replace(/^[-*>#\s|]+/, '').replace(/\*\*|`|\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, (m, c) => (c ? curto(c) : '')).trim()).find((l) => l.length > 12 && !/^-+$/.test(l)) || '';
      // só o que é seu (a gaveta Notas): os registros têm as telas deles e os artefatos, a galeria; as capturas ficam na caixa de entrada
      const daNota = (a) => a.c.endsWith('.md') && !a.c.endsWith('CLAUDE.md') && a.c.includes('/') && ehLivre(a.c) && !a.c.startsWith('entrada/');
      const vistos = (E.vistos || []).map(arquivo).filter((a) => a && daNota(a));
      // a nota que você acabou de abrir vem primeiro; o resto é o que a triagem viu que ficou pela metade
      const escolhas = continuar(), motivo = Object.fromEntries(escolhas.map((x) => [x.caminho, x.motivo]));
      const recentes = [...vistos.slice(0, 1), ...escolhas.map((x) => arquivo(x.caminho))].filter((a, k, l) => a && l.indexOf(a) === k).slice(0, 6);
      if (COFRE.ligado) C.garantir(recentes.map((a) => a.c));
      const legivel = (c) => (/^\d{4}-\d{2}/.test(curto(c)) ? c.replace(/\.(md|csv)$/, '') : curto(c));
      const nPasta = (pp) => ARQUIVOS.filter((a) => a.c.startsWith(pp + '/')).length;
      const topo = [...new Set(ARQUIVOS.filter((a) => a.c.includes('/')).map((a) => a.c.split('/')[0]))];
      const gav = GAVETAS.map(([g, nome, , pastas]) => { const ex = EXPLICA[g] || [nome, '', 'pasta'];
        const ps = g === 'notas' ? [...FIXAS.filter((x) => topo.includes(x)), ...topo.filter((x) => gavetaDe(x) === 'notas' && !FIXAS.includes(x)).sort()] : pastas.filter((pp) => nPasta(pp));
        const ult = ps.map((pp) => ultima(pp, cs)).filter(Boolean).sort((a, b) => b.quando - a.quando)[0];
        return `<section class="mem-gav ${g}"><div class="mem-gav-cab">${svg(ex[2])}<h3>${esc(nome)}</h3><small>${ps.reduce((n, pp) => n + nPasta(pp), 0)} notas</small></div>
          <p>${ex[1]}</p>
          <div class="mem-gav-pastas">${ps.map((pp) => `<a href="#/memoria/${atr(pp)}">${svg(icPasta(pp))}<span>${esc(pp)}</span><small>${nPasta(pp)}</small></a>`).join('')}</div>
          ${ult ? `<div class="mem-gav-ult">${ult.autor === 'c' ? svg('sparkle', 'mem-ic-claude') : ''}<span>${esc(ult.msg || '')}</span><small>${ha(ult.quando)}</small></div>` : ''}</section>`; }).join('');
      return `<article class="mem-folha larga mem-casa">
        <form class="mem-casa-busca" id="mem-casa-busca" data-tour="mem.casa-busca" autocomplete="off">${svg('search')}<input id="mem-casa-q" placeholder="Abrir ou buscar uma nota…" aria-label="Abrir ou buscar uma nota">
          <button type="button" class="btn p" id="mem-casa-nova">${svg('pencil')}<span class="mem-so-g">Nova nota</span></button><div class="mem-casa-res" id="mem-casa-res" hidden></div></form>
        ${nEnt || nJar ? `<p class="mem-casa-espera" data-tour="mem.casa-espera">${nEnt ? `<a href="#/memoria/entrada">${svg('inbox')}<b>${nEnt}</b> na caixa de entrada</a>` : ''}${nJar ? `<a href="#/memoria/triagem">${svg('sprout')}<b>${nJar}</b> propostas da triagem</a>` : ''}</p>` : ''}
        <section class="mem-continuar" data-tour="mem.continuar"><div class="mem-secao-cab">${svg('clock')}<h2>Continuar de onde parou</h2><span class="suave p">o que a <a href="#/memoria/triagem">triagem</a> viu que ficou pela metade</span></div>
          <div class="mem-cont-g">${recentes.map((a) => `<a class="mem-cont" href="#/memoria/${atr(a.c)}" data-nota="${atr(a.c)}"><b>${svg(icArq(a.c))}<span>${esc(legivel(a.c))}</span></b>
            <p>${motivo[a.c] ? `${svg('sprout', 'mem-cont-ic')}${esc(motivo[a.c])}` : esc(trechoDe(a).slice(0, 110))}</p><small>${esc(a.c.includes('/') ? a.c.split('/').slice(0, -1).join('/') + '/' : 'raiz')} · ${vistos[0] === a.c || vistos[0] === a ? 'você abriu há pouco' : `${a.autor === 'c' ? 'o Claude mexeu' : a.autor === 'v' || !a.daPonte ? 'você mexeu' : 'mudou'} ${ha(a.quando)}`}</small></a>`).join('') || '<p class="mem-dica">Nada pela metade. A triagem olha de novo no domingo, às 18:00.</p>'}</div></section>
        ${V.reverHtml()}
        <section class="mem-gavetas" data-tour="mem.gavetas"><div class="mem-secao-cab">${svg('database')}<h2>As três gavetas</h2></div>
          <p class="mem-gav-intro">Notas é a sua parte, organizada do seu jeito. Artefatos são o que já está pronto para mostrar. Registros são o dado das telas, e mudam por lá.</p>
          <div class="mem-gav-g">${gav}</div></section>
        ${leia ? `<details class="mem-sabe" data-tour="mem.readme"><summary>${svg('book')}O que o Claude sabe sobre você<small>as regras gerais, no CLAUDE.md da raiz</small><a class="p direita" href="#/memoria/CLAUDE.md">editar</a></summary>
          <div class="mem-md">${md(conteudo(leia, loja), { ...mdo, semH1: true, prof: 1 })}</div></details>` : ''}
        <p class="mem-casa-pe" data-tour="mem.casa-pe">${COFRE.ligado ? ARQUIVOS.filter((a) => a.daPonte).length : ARQUIVOS.length} notas · ${subs.length} pastas · ${(bytes / 1024).toFixed(0)} KB de texto no seu computador · ${semana.length} alterações em 7 dias</p>
      </article>`;
    }
    // colunas: as propriedades que as notas desta pasta têm (as do assunto primeiro)
    const st = (E.base[caminho] ||= { ord: null, dir: 1, f: '', fora: null });
    const freq = {}; for (const a of notas) if (!a.c.endsWith('CLAUDE.md')) for (const p of a.props) freq[p.k] = (freq[p.k] || 0) + 1;
    const chaves = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
    if (st.fora === null) { const vis = chaves.filter((k) => !OCULTAS.includes(k) && k !== 'tags' && k !== 'atualizada').slice(0, 5); st.fora = new Set(chaves.filter((k) => !vis.includes(k) && k !== 'atualizada')); if (vis.length > 4) st.fora.add('atualizada'); }
    const cols = chaves.filter((k) => !st.fora.has(k));
    if (st.ord === null) { st.ord = cols.includes('data') ? 'data' : cols.includes('semana') ? 'semana' : '_nome'; st.dir = st.ord === '_nome' ? 1 : -1; }
    const val = (a, k) => (k === '_nome' ? curto(a.c) : a.props.find((p) => p.k === k)?.v);
    const linhas = notas.filter((a) => !a.c.endsWith('CLAUDE.md')).filter((a) => !st.f || (curto(a.c) + ' ' + a.props.map((p) => mostra(p)).join(' ')).toLowerCase().includes(st.f.toLowerCase()))
      .sort((a, b) => { const x = val(a, st.ord), y = val(b, st.ord); return (x === undefined) - (y === undefined) || (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'pt', { numeric: true })) * st.dir; });
    const th = (k, nome, cls = '') => `<th class="${cls}"><button data-ord="${atr(k)}" title="Ordenar por ${atr(nome)}">${esc(nome)}${st.ord === k ? svg('arrowup', 'mem-ord ' + (st.dir < 0 ? 'desc' : '')) : ''}</button></th>`;
    const tipoDe = (k) => notas.map((a) => a.props.find((p) => p.k === k)).find(Boolean)?.t;
    return `<article class="mem-folha larga">
      <header class="mem-pasta-cab" data-tour="mem.pasta-cab">${svg(icPasta(caminho))}<div><h1 class="mem-titulo">${esc(caminho.split('/').pop())}</h1>
        <p class="suave">${esc(PASTAS[caminho]?.[1] || 'Pasta')} · ${notas.length} ${notas.length === 1 ? 'arquivo' : 'arquivos'}${subs.length ? ` · ${subs.length} ${subs.length === 1 ? 'subpasta' : 'subpastas'}` : ''}</p></div></header>
      ${ap ? `<div class="aviso mem-app-dica" data-tour="mem.app-dica">${svg('apps', 'st marca')}<div>${ehNativa(ap[1]) ? 'A aba' : 'O app'} <a href="#/${ap[1]}"><b>${esc(ap[0])}</b></a> é uma tela sobre estas notas: cada linha abaixo é uma nota, cada coluna é uma propriedade dela.</div></div>` : ''}
      <div class="mem-base" data-tour="mem.tabela">
        <div class="mem-base-barra"><span class="mem-base-vista">${svg('list')}Tabela</span>
          <label class="campo mem-base-filtro" data-tour="mem.tabela-filtro">${svg('search')}<input id="mem-base-f" placeholder="Filtrar" value="${atr(st.f)}" autocomplete="off"></label>
          ${chaves.some((k) => tipoDe(k) === 'numero') ? `<button class="btn p" id="mem-virar-graf" data-tour="mem.virar-graf" title="Uma coluna de número destas notas vira um gráfico (um artefato)">${svg('bars')}<span class="mem-so-g">Virar gráfico</span></button>` : ''}
          <button class="btn p" id="mem-base-cols" data-tour="mem.tabela-cols">${svg('gear')}Propriedades<span class="contador">${cols.length}</span></button></div>
        <div class="mem-rolagem"><table class="mem-base-t"><thead><tr>${th('_nome', 'Nota')}${cols.map((k) => th(k, k, tipoDe(k) === 'numero' ? 'num' : '')).join('')}</tr></thead><tbody id="mem-base-corpo">
          ${subs.map((s) => `<tr class="sub"><td class="nome" colspan="${cols.length + 1}"><a href="#/memoria/${atr(pre + s)}">${svg('pasta', 'mem-ic-pasta')}${esc(s)}<small>${ARQUIVOS.filter((a) => a.c.startsWith(pre + s + '/')).length} notas</small></a></td></tr>`).join('')}
          ${linhas.map((a) => `<tr><td class="nome"><a href="#/memoria/${atr(a.c)}" data-nota="${atr(a.c)}">${svg(icArq(a.c))}${esc(curto(a.c).split('/').pop())}</a></td>${cols.map((k) => celula(a.props.find((p) => p.k === k))).join('')}</tr>`).join('')
            || `<tr><td colspan="${cols.length + 1}" class="vazia" style="text-align:center;padding:24px">Nenhuma nota com esse filtro.</td></tr>`}
        </tbody></table></div></div>
      ${regras}</article>`;
  }

  // ---------------------------------------------------------------- histórico (commits por dia)
  function historico() {
    const todos = (COFRE.ligado ? commits(caminho) : commits().filter((k) => !caminho || k.arqs.some((a) => dentro(caminho)(a.c)))).filter((k) => !E.quemHist || k.autor === E.quemHist);
    if (histCarregando(caminho)) return `<article class="mem-folha larga" data-tour="mem.historico"><h1 class="mem-titulo">Histórico${caminho ? ` de ${esc(curto(caminho))}` : ''}</h1><p class="mem-dica mem-carregando">${svg('giro', 'gira')}Lendo o git do cofre…</p></article>`;
    const grupos = [];
    for (const k of todos) { const d = chaveDia(k.quando); if (grupos[grupos.length - 1]?.d !== d) grupos.push({ d, t: k.quando, ks: [] }); grupos[grupos.length - 1].ks.push(k); }
    return `<article class="mem-folha larga" data-tour="mem.historico"><h1 class="mem-titulo">Histórico${caminho ? ` de ${esc(curto(caminho))}` : ''}</h1>
      <p class="suave" style="margin-bottom:20px">O que mudou na memória, quem mudou e por quê. Clique numa alteração para ver o que entrou e o que saiu.</p>
      ${grupos.map((g) => `<div class="mem-dia">${svg('branch')}Alterações de ${diaDe(g.t)}</div>
        <div class="caixa mem-commits">${g.ks.map((k) => {
          const ab = abertos.has(k.h), arqs = ab ? diffDe(k) : COFRE.ligado ? COFRE.diffs.get(k.hash) : k.arqs, temN = !!arqs;
          const mais = temN ? arqs.reduce((s, a) => s + a.mais, 0) : 0, menos = temN ? arqs.reduce((s, a) => s + a.menos, 0) : 0;
          return `<div class="mem-commit ${ab ? 'aberto' : ''}" data-h="${k.h}" data-tour="mem.commit">
            <div class="item"><div class="corpo"><button class="tit mem-commit-tit" data-abre="${k.h}">${esc(k.msg)}</button>
                <div class="meta">${quem(k)}${k.exec ? `<a href="#/entregas/${k.exec}">ver a entrega</a>` : ''}<span>${ha(k.quando)}</span>${k.vivo || k.seu || k.novo ? `<span class="rotulo marca">agora há pouco</span>` : ''}</div></div>
              <div class="fim">${temN ? `<span class="mem-pm"><b class="mais">+${mais}</b> <b class="menos">−${menos}</b></span>` : `<span class="mem-pm suave">${k.arqs.length} ${k.arqs.length === 1 ? 'arquivo' : 'arquivos'}</span>`}<code class="some-p">${k.h}</code>
                <button class="btn-ic nu" data-abre="${k.h}" title="${ab ? 'Fechar' : 'Ver o que mudou'}">${svg('seta', 'seta')}</button></div></div>
            ${ab ? !arqs ? `<div class="mem-diffs"><p class="mem-dica mem-carregando">${svg('giro', 'gira')}Lendo o que mudou…</p></div>` : `<div class="mem-diffs">${arqs.slice(0, 40).map((a) => `<div class="diff"><div class="cab">${svg('file')} <a href="#/memoria/${atr(a.c)}">${esc(a.c)}</a> <span class="mem-pm"><b class="mais">+${a.mais}</b> <b class="menos">−${a.menos}</b></span></div>
              ${a.d.map((l) => `<div class="${l[0] === '+' ? 'mais' : l[0] === '-' ? 'menos' : ''}">${esc(l[0] === ' ' ? '  ' + l.slice(1) : l[0] + ' ' + l.slice(1))}</div>`).join('')}</div>`).join('')}${arqs.length > 40 ? `<p class="mem-dica">e mais ${arqs.length - 40} arquivos</p>` : ''}</div>` : ''}
          </div>`; }).join('')}</div>`).join('')
        || `<div class="caixa"><div class="vazio">${svg('clock')}<h3>Nenhuma alteração</h3><p>Nada mudou aqui com esse filtro.</p></div></div>`}</article>`;
  }

  // ---------------------------------------------------------------- grafo 3D do cofre, com ajustes
  const G = E.grafo;
  G.cor ||= 'pasta'; G.foraEst ||= new Set();
  const ORDEM_EST = ['permanente', 'leitura', 'rabisco', 'sem estágio'], foraG = () => (G.cor === 'estagio' ? G.foraEst : G.fora);
  function dadosGrafo() {
    const base = grafoDados({ estrutura: G.estrutura, loja }); // com a ponte: GET /api/grafo (o índice), sob demanda
    if (base.carregando) C.carregarGrafo(G.estrutura).catch((err) => console.warn('[memória] grafo', err));
    G.carregando = !!base.carregando;
    const todos = [...new Set(base.nos.map((n) => n.grupo))];
    const tagsDoNo = (n) => n.tags || tagsDe(arquivo(n.id) || { c: n.id, props: [] }, loja);
    let nos = base.nos.filter((n) => !G.fora.has(n.grupo) && (!G.q || n.id.toLowerCase().includes(G.q.toLowerCase())) && (!G.tag || tagsDoNo(n).includes(G.tag)));
    // colorir por estágio: o grupo de cada nota passa a ser o estágio dela (permanente, leitura, rabisco) e a legenda filtra por ele
    if (G.cor === 'estagio') nos = nos.map((n) => ({ ...n, grupo: n.estagio || 'sem estágio' })).filter((n) => !G.foraEst.has(n.grupo));
    const tem = new Set(nos.map((n) => n.id)), elos = base.elos.filter(([a, b]) => tem.has(a) && tem.has(b));
    const grau = {}; elos.forEach(([a, b]) => { grau[a] = (grau[a] || 0) + 1; grau[b] = (grau[b] || 0) + 1; });
    const orfas = nos.filter((n) => !grau[n.id]).length;
    if (!G.orfas) nos = nos.filter((n) => grau[n.id]);
    return { nos, elos, grupos: G.cor === 'estagio' ? ORDEM_EST : todos, orfas, total: base.nos.length };
  }
  function grafoHtml() {
    const d = dadosGrafo();
    return `<div class="mem-grafo-centro ${G.aberto ? 'aj-aberto' : ''}" id="mem-grafo-centro" data-tour="mem.grafo"><div class="cena mem-grafo" id="mem-cena"></div>
      <div class="mem-ajustes ${G.aberto ? '' : 'fechado'}" id="mem-ajustes" data-tour="mem.ajustes">
        <button class="mem-ajustes-cab" id="mem-aj-alt">${svg('gear')}Ajustes do grafo${svg('seta', 'seta')}</button>
        <div class="mem-ajustes-corpo">
          <h4>Filtros</h4>
          <label class="campo">${svg('search')}<input id="mem-g-q" placeholder="Filtrar notas pelo nome" value="${atr(G.q)}" autocomplete="off"></label>
          <label class="mem-aj-linha">Tag<select class="mem-in" id="mem-g-tag"><option value="">todas</option>${todasTags().map(([t]) => `<option ${G.tag === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
          <label class="mem-aj-linha"><span>Ligações de pasta <small>cada nota ao CLAUDE.md da pasta</small></span><input type="checkbox" id="mem-g-est" ${G.estrutura ? 'checked' : ''}></label>
          <label class="mem-aj-linha"><span>Notas órfãs <small>${d.orfas} sem nenhuma ligação</small></span><input type="checkbox" id="mem-g-orf" ${G.orfas ? 'checked' : ''}></label>
          <h4>Cores</h4>
          <label class="mem-aj-linha">Colorir por<select class="mem-in" id="mem-g-cor"><option value="pasta" ${G.cor === 'pasta' ? 'selected' : ''}>pasta</option><option value="estagio" ${G.cor === 'estagio' ? 'selected' : ''}>estágio</option></select></label>
          <div class="mem-legenda" id="mem-leg" data-tour="mem.legenda"></div>
          <h4>Exibição</h4>
          <label class="mem-aj-linha">Tamanho dos nós<input type="range" id="mem-g-tam" min="0.6" max="1.8" step="0.1" value="${G.tamanho}"></label>
          <p class="mem-dica" id="mem-g-n">${d.nos.length} de ${d.total} notas · ${d.elos.length} ligações</p>
        </div></div></div>`;
  }
  let fixo = null;
  const noHtml = (idNo, d) => { const a = arquivo(idNo);
    if (!a) return `<p class="mem-dica">Passe o mouse sobre um ponto para ver a nota; clique para abrir. Os pontos maiores têm mais ligações. As linhas saem das <code>[[ligações]]</code> no texto e nas propriedades.</p>`;
    const lig = d.elos.filter(([x, y]) => x === idNo || y === idNo).map(([x, y]) => (x === idNo ? y : x));
    return `<div class="mem-no-card"><a class="neg" href="#/memoria/${atr(a.c)}">${svg(icArq(a.c))}${esc(curto(a.c))}</a><p class="p suave">${esc(a.c)}</p><p class="p suave">${a.msg ? esc(a.msg) + ' · ' : 'alterada '}${ha(a.quando)}</p>
      <p class="p"><b>${lig.length}</b> ${lig.length === 1 ? 'ligação' : 'ligações'}</p><div class="mem-lista-p">${lig.slice(0, 7).map((c) => `<button data-foco="${atr(c)}">${svg('link')}<span>${esc(curto(c))}</span></button>`).join('')}${lig.length > 7 ? `<span class="p suave">e mais ${lig.length - 7}</span>` : ''}</div></div>`; };
  function ligarGrafo() {
    cena?.destruir(); cena = null;
    const d = dadosGrafo(), alvo = $('#mem-cena'); if (!alvo) return;
    const n = $('#mem-g-n'); if (n) n.textContent = `${d.nos.length} de ${d.total} notas · ${d.elos.length} ligações`;
    const mostrar = (idNo) => { const s = $('#mem-no'); if (s) s.innerHTML = noHtml(idNo, d); };
    if (fixo === null && caminho && arquivo(caminho)) fixo = caminho;
    mostrar(fixo);
    desenharStatus();
    import('../tres-grafo.js').then((t) => {
      if (!vivo || !alvo.isConnected) return;
      cena = t.grafo(alvo, { nos: d.nos, elos: d.elos, grupos: d.grupos, tamanho: G.tamanho,
        coresFixas: G.cor === 'estagio' ? { permanente: 'sucesso', leitura: 'link', rabisco: 'atencao', 'sem estágio': 'fgFraco' } : null,
        aoClicar: (no) => app.ir('memoria/' + no.id),
        aoPassar: (no) => mostrar(no ? no.id : fixo),
        aoCores: (cores) => { const leg = $('#mem-leg'); if (leg) leg.innerHTML = d.grupos.map((g) => `<button class="${foraG().has(g) ? 'fora' : ''}" data-grupo="${atr(g)}" title="${foraG().has(g) ? 'Mostrar' : 'Esconder'} ${atr(g)}"><i class="mem-pt" style="background:${cores[g] || 'var(--fg-fraco)'}"></i>${g === 'raiz' ? 'raiz' : esc(g)}</button>`).join(''); },
      });
      if (fixo) cena.focar(fixo);
      cena.aoFoco = (x) => { fixo = x; cena.focar(x); mostrar(x); };
    }).catch((err) => { console.warn('grafo 3D', err); alvo.classList.add('sem-3d'); });
  }

  // ---------------------------------------------------------------- direita: os painéis
  const secao = (k, ic, nome, n, html, extra = '') => `<details class="mem-sec" data-sec="${k}" data-tour="mem.sec-${k}" ${E.fechadas.has(k) ? '' : 'open'}><summary>${svg('seta', 'seta')}${svg(ic)}<span>${nome}</span>${n === null ? '' : `<small class="contador">${n}</small>`}${extra}</summary><div class="mem-sec-corpo">${html}</div></details>`;
  const limpa = (l) => l.replace(/^[-*>\s]+/, '').replace(/^\[.\]\s*/, '').replace(/\*\*|`/g, '');
  const contexto = (l, c) => esc(limpa(l)).replace(new RegExp(`\\[\\[${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\|[^\\]]*)?\\]\\]`, 'g'), `<mark>${esc(curto(c))}</mark>`).replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, (_, x) => esc(curto(x)));
  const V = vistasDoCofre({ app, loja, svg, esc, ha, atr, curto, icArq, md: (x) => md(x, { ...mdo, prof: 1 }), secao, E,
    redesenhar: { centro: () => desenharCentro(), dir: () => desenharDir(), esq: () => desenharEsq(), tudo: () => { desenharEsq(); desenharCentro(); desenharDir(); desenharStatus(); } } });
  const AR = artefatosDoCofre({ app, svg, esc, ha, secao, E,
    editar: () => { editando = true; desenharBarra(); desenharCentro(); desenharStatus(); $('#mem-editor')?.focus(); },
    redesenhar: { centro: () => desenharCentro(), dir: () => desenharDir(), esq: () => desenharEsq(), tudo: () => { desenharEsq(); desenharBarra(); desenharCentro(); desenharDir(); desenharStatus(); } } });
  // a nota que vira página (Transformar em artefato) usa este mesmo leitor de markdown, sem os links do cofre
  definirRenderNota((c) => { const a = arquivo(c); return a ? md(conteudo(a, loja), { ...mdo, semH1: true, prof: 1 }).replace(/<a\b[^>]*>([\s\S]*?)<\/a>/g, '$1').replace(/<input[^>]*>/g, '') : ''; });
  const naGaleria = () => vista === 'arquivos' && pastaAtual && caminho === 'artefatos';
  const vistaViva = () => (ESPECIAIS[vista] ? vista : vista === 'arquivos' && !arq && pastaAtual && !caminho ? 'inicio' : vista);
  function sobreHtml() {
    const cs = commits(), semana = cs.filter((k) => k.quando > Date.now() - 7 * 864e5 && k.arqs.some((a) => dentro(pastaAtual ? caminho : '')(a.c)));
    const doisLados = semana.filter((k) => k.autor === 'c' || k.autor === 'v'); // o commit inicial (LifeOS) não é de nenhum dos dois
    const pc = Math.round((doisLados.filter((k) => k.autor === 'c').length / Math.max(doisLados.length, 1)) * (doisLados.length ? 100 : 0)), pv = doisLados.length ? 100 - pc : 0;
    const ativas = Object.entries(semana.flatMap((k) => k.arqs.map((a) => (a.c.includes('/') ? a.c.split('/')[0] : 'raiz'))).reduce((o, p) => ((o[p] = (o[p] || 0) + 1), o), {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const ap = pastaAtual && caminho ? APP_DA_PASTA[caminho.split('/')[0]] : null;
    return secao('sobre', 'info', pastaAtual && caminho ? 'Sobre a pasta' : 'Sobre o cofre', null, `<p class="suave">${pastaAtual && caminho ? esc(PASTAS[caminho]?.[1] || 'Uma pasta do cofre') + '.' + (ap ? ` O app <a href="#/${ap[1]}">${esc(ap[0])}</a> mostra estas notas.` : '')
        : 'Tudo o que o LifeOS sabe sobre a sua vida, em arquivos de texto no seu computador. O Claude lê daqui o contexto e guarda aqui o que faz.'}</p>
        <h4>Quem escreveu (7 dias)</h4><div class="prop"><i style="width:${pc}%;background:var(--marca)"></i><i style="width:${pv}%;background:var(--link)"></i></div>
        <div class="prop-leg"><span><i class="mem-pt" style="background:var(--marca)"></i> <b>Claude</b> ${pc}%</span><span><i class="mem-pt" style="background:var(--link)"></i> <b>você</b> ${pv}%</span></div>`)
      + (pastaAtual && caminho ? '' : secao('ativas', 'pulso', 'Pastas mais ativas', null, `<div class="mem-lista-p">${ativas.map(([p, n]) => `<a href="#/memoria${p === 'raiz' ? '' : '/' + p}">${svg(icPasta(p))}<span>${p}</span><small>${n}</small></a>`).join('')}</div>`))
      + secao('recentes', 'clock', 'Últimas alterações', null, `<div class="mem-hist">${semana.slice(0, 6).map((k) => `<a href="#/memoria/${atr(k.arqs[0].c)}"><span>${esc(k.msg)}</span><small>${k.autor === 'c' ? 'Claude' : k.autor === 'l' ? esc(k.nome || 'LifeOS') : 'você'} · ${ha(k.quando)}</small></a>`).join('') || '<p class="mem-dica">Nada mudou nesta semana.</p>'}</div>`);
  }
  function desenharDir() {
    const d = $('#mem-dir');
    d.dataset.tour = vista === 'grafo' ? 'mem.no-grafo' : arq && arq.c.endsWith('.md') ? 'mem.paineis' : 'mem.sobre';
    local?.destruir(); local = null;
    if (ESPECIAIS[vista]) { d.dataset.tour = 'mem.sobre-vista'; d.innerHTML = V.dir(vista); return; }
    if (naGaleria()) { d.dataset.tour = 'mem.art-sobre'; d.innerHTML = AR.dir(null); return; }
    if (arq && AR.ehArtefato(arq)) { d.dataset.tour = 'mem.art-paineis'; d.innerHTML = AR.dir(arq); return; }
    if (vista === 'grafo') { d.innerHTML = `<div class="mem-dir-cab">${svg('cubo3')}Nota no grafo</div><div class="mem-sec-corpo" id="mem-no">${noHtml(fixo || (caminho && arquivo(caminho) ? caminho : null), dadosGrafo())}</div>`; return; }
    if (!arq || !arq.c.endsWith('.md')) { d.innerHTML = `<div class="mem-dir-cab">${vista === 'historico' ? 'Histórico' : arq ? 'Tabela' : 'Pasta'}</div>` + sobreHtml(); return; }
    const txt = texto(), ent = entradas(arq.c, loja), men = mencoes(arq.c, loja), sai = saidas(arq, loja), tags = tagsDe(arq, loja);
    const hs = [...txt.matchAll(/^(#{2,3})\s+(.*)$/gm)].map((m) => [m[1].length, m[2]]);
    const hist = (COFRE.ligado ? commits(arq.c) : commits().filter((k) => k.arqs.some((a) => a.c === arq.c))).slice(0, 5);
    // só as notas do cofre têm ligações no índice (as de exemplo que outra área ainda semeia, não)
    const lendoLig = !!arq.daPonte && !COFRE.ligacoes.has(arq.c), lendo = '<p class="mem-dica">Lendo as ligações…</p>';
    if (lendoLig) C.carregarLigacoes(arq.c).catch(() => {}); // depois de uma mudança, as ligações são lidas de novo
    if (arq.daPonte && !COFRE.mencoes.has(arq.c)) C.carregarMencoes(arq.c).catch(() => {});
    // a linha do diff desta nota num commit (com a ponte, o diff chega quando você abre)
    const linhasDe = (k) => { const d = diffDe(k); if (!d) return null; return d.find((a) => a.c === arq.c)?.d || []; };
    d.innerHTML = `<div class="mem-dir-cab">${svg(icArq(arq.c))}<span>${esc(curto(arq.c))}</span></div>`
      + (V.ehDia(arq) ? V.calendario(arq) : '')
      + secao('local', 'cubo3', 'Grafo local', null, `<div class="cena mem-local" id="mem-local" data-tour="mem.local"></div><a class="p" href="#/memoria/grafo/${atr(arq.c)}">ver no grafo do cofre</a>`)
      + secao('backlinks', 'link', 'Backlinks', lendoLig ? null : ent.length, lendoLig ? lendo : ent.map(({ a, linhas }) => `<div class="mem-bl"><a href="#/memoria/${atr(a.c)}" data-nota="${atr(a.c)}">${svg(icArq(a.c))}${esc(curto(a.c))}</a>${linhas.map((l) => `<p>${contexto(l, arq.c)}</p>`).join('')}</div>`).join('')
        || '<p class="mem-dica">Nenhuma nota aponta para esta ainda.</p>')
      + (men.length ? secao('mencoes', 'at', 'Menções não ligadas', men.length, men.map((m) => `<div class="mem-bl"><a href="#/memoria/${atr(m.a.c)}" data-nota="${atr(m.a.c)}">${svg(icArq(m.a.c))}${esc(curto(m.a.c))}</a><p>${m.html ? marcas(m.linha) : esc(limpa(m.linha)).replace(esc(m.nome), `<mark>${esc(m.nome)}</mark>`)}</p>
          <button class="btn p" data-ligar="${atr(m.a.c)}" data-nome="${atr(m.nome)}">${svg('link')}Ligar</button></div>`).join('')) : '')
      + V.relacionadasHtml(arq, !!donoDe(arq))
      + secao('saida', 'external', 'Links de saída', lendoLig ? null : sai.length, lendoLig ? lendo : `<div class="mem-lista-p">${sai.map((c) => `<a class="${arquivo(c) ? '' : 'falta'}" href="#/memoria/${atr(c)}" data-nota="${atr(c)}">${svg(arquivo(c) ? icArq(c) : 'plus')}<span>${esc(curto(c))}</span>${arquivo(c) ? '' : '<small>não existe</small>'}</a>`).join('') || '<p class="mem-dica">Esta nota não aponta para nenhuma outra.</p>'}</div>`)
      + secao('tags', 'tag', 'Tags', tags.length, `<div class="mem-pilulas">${tags.map((t) => `<a class="mem-pil tag mem-tag" data-tag="${atr(t)}" href="#/memoria">#${esc(t)}</a>`).join('') || '<span class="mem-dica">Sem tags.</span>'}</div>`)
      + secao('sumario', 'list', 'Sumário', hs.length, `<nav class="mem-sumario">${hs.map(([n, t], k) => `<button data-h="${k}" class="n${n}">${esc(t.replace(/\*\*|`/g, ''))}</button>`).join('') || '<p class="mem-dica">A nota não tem seções.</p>'}</nav>`)
      + secao('hist', 'clock', 'Histórico desta nota', null, `<div class="mem-hist">${hist.map((k) => `<div class="mem-hist-i ${abertos.has(k.h) ? 'aberto' : ''}"><button data-abre="${k.h}"><span>${esc(k.msg)}</span><small>${k.autor === 'c' ? `Claude${k.via ? ' · ' + esc(k.via) : ''}` : k.autor === 'l' ? esc(k.nome || 'LifeOS') : 'você'} · ${ha(k.quando)}</small></button>
          ${abertos.has(k.h) ? !linhasDe(k) ? '<p class="mem-dica">Lendo o que mudou…</p>' : `<div class="diff">${linhasDe(k).map((l) => `<div class="${l[0] === '+' ? 'mais' : l[0] === '-' ? 'menos' : ''}">${esc(l[0] === ' ' ? '  ' + l.slice(1) : l[0] + ' ' + l.slice(1))}</div>`).join('')}</div>${k.exec ? `<a class="p" href="#/entregas/${k.exec}">ver a entrega que escreveu isto</a>` : ''}` : ''}</div>`).join('')
        || (histCarregando(arq.c) ? '<p class="mem-dica">Lendo o histórico…</p>' : arq.daPonte ? `<p class="mem-dica">Nenhuma alteração no git do cofre ainda (mudou ${ha(arq.quando)}; as suas entram num commit depois de 30 s sem mexer).</p>`
          : `<p class="mem-dica">${arq.autor === 'c' ? 'Escrita pelo Claude' : 'Escrita por você'}: ${esc(arq.msg)}, ${ha(arq.quando)}.</p>`)}</div><a class="p" href="#/memoria/historico/${atr(arq.c)}">ver todo o histórico</a>`);
    ligarLocal();
  }
  function ligarLocal() {
    const alvo = $('#mem-local'); if (!alvo || E.fechadas.has('local') || alvo.dataset.ligado) return;
    alvo.dataset.ligado = '1'; // o <details open> dispara "toggle" ao nascer: sem isto a cena seria montada duas vezes
    let base;
    if (COFRE.ligado) { // as vizinhas saem das ligações da nota (GET /api/ligacoes) e do CLAUDE.md da pasta, sem ler o grafo inteiro
      const l = COFRE.ligacoes.get(arq.c); if (!l) { delete alvo.dataset.ligado; return; }
      const pasta = arq.c.includes('/') ? arq.c.split('/')[0] : null, regras = pasta && arquivo(pasta + '/CLAUDE.md') ? pasta + '/CLAUDE.md' : 'CLAUDE.md';
      const viz = [...new Set([...l.saidas.map((x) => x.para).filter(Boolean), ...l.entradas.map((x) => x.c), ...(arq.c === regras ? [] : [regras])])].filter((c) => c !== arq.c && arquivo(c)).slice(0, 60);
      const grupo = (c) => (c.includes('/') ? c.split('/')[0] : 'raiz');
      base = { nos: [arq.c, ...viz].map((c) => ({ id: c, nome: c, grupo: grupo(c), peso: 1 })), elos: viz.map((c) => [arq.c, c]) };
    } else base = grafoDados({ estrutura: true, loja });
    const viz = new Set([arq.c]);
    base.elos.forEach(([a, b]) => { if (a === arq.c) viz.add(b); if (b === arq.c) viz.add(a); });
    const nos = base.nos.filter((n) => viz.has(n.id)), elos = base.elos.filter(([a, b]) => viz.has(a) && viz.has(b));
    import('../tres-grafo.js').then((t) => {
      if (!vivo || !alvo.isConnected) return;
      local = t.grafo(alvo, { nos, elos, centro: arq.c, grupos: [...new Set(base.nos.map((n) => n.grupo))], aoClicar: (no) => { if (no.id !== arq.c) app.ir('memoria/' + no.id); } });
    }).catch((err) => { console.warn('grafo local', err); alvo.classList.add('sem-3d'); });
  }

  // ---------------------------------------------------------------- status e centro
  // quem mexeu por último: o que esta tela sabe (você, agora), o último commit da nota, ou só quando
  const quemMexeu = (a) => {
    const k = a.daPonte && a.autor === undefined ? COFRE.historico.get(a.c)?.[0] : null, autor = k ? k.autor : a.autor, via = k ? k.via : a.via;
    return autor === 'c' ? `por Claude${via ? ` (${esc(via)})` : ''} ` : autor === 'v' || !a.daPonte ? 'por você ' : autor === 'l' ? `por ${esc(k?.nome || 'LifeOS')} ` : '';
  };
  function desenharStatus() {
    const s = $('#mem-status');
    if (ESPECIAIS[vista]) s.innerHTML = V.status(vista);
    else if (naGaleria()) s.innerHTML = AR.status(null);
    else if (arq && AR.ehArtefato(arq) && !editando) s.innerHTML = AR.status(arq);
    else if (vista === 'grafo') { const d = dadosGrafo(); s.innerHTML = `<span>${d.nos.length} notas</span><span>${d.elos.length} ligações</span><span>${d.orfas} órfãs</span>`; }
    else if (vista === 'historico') { const ks = commits(COFRE.ligado ? caminho : ''); s.innerHTML = `<span>${ks.length} alterações</span><span>${ks.filter((k) => k.autor === 'c').length} do Claude</span>`; }
    else if (arq) {
      const txt = texto(), pal = arq.c.endsWith('.csv') ? null : (txt.replace(/[#*`>|\[\]-]/g, ' ').match(/\S+/g) || []).length;
      s.innerHTML = `${arq.c.endsWith('.md') ? `<span>${entradas(arq.c, loja).length} backlinks</span>` : `<span>${txt.trim().split('\n').length - 1} linhas</span>`}${pal === null ? '' : `<span>${pal} palavras</span>`}<span class="some-p">${txt.length} caracteres</span>
        <span class="direita mem-status-quem">${editando ? 'editando' : `alterada ${quemMexeu(arq)}${ha(arq.quando)}`}</span>`;
    } else if (pastaAtual) { const pre = caminho ? caminho + '/' : ''; s.innerHTML = `<span>${ARQUIVOS.filter((a) => a.c.startsWith(pre)).length} notas</span><span>${RAIZ}${caminho ? '/' + esc(caminho) : ''}</span>`; }
    else s.innerHTML = '';
  }
  function desenharCentro() {
    cena?.destruir(); cena = null;
    corpo.className = vista === 'grafo' ? 'mem-cheio' : '';
    if (ESPECIAIS[vista]) corpo.innerHTML = V[vista]();
    else if (vista === 'historico') corpo.innerHTML = historico();
    else if (vista === 'grafo') { corpo.innerHTML = grafoHtml(); ligarGrafo(); }
    else if (arq && AR.ehArtefato(arq) && !editando) { corpo.innerHTML = AR.pagina(arq, (t) => md(t, { ...mdo, nota: null, semH1: true })); desenharProps(); }
    else if (arq) { corpo.innerHTML = nota(); desenharProps(); if (editando) { const ed = $('#mem-editor'); ed.style.height = Math.max(420, ed.scrollHeight + 4) + 'px'; } }
    else if (naGaleria()) corpo.innerHTML = AR.galeria();
    else if (pastaAtual) corpo.innerHTML = pasta();
    else corpo.innerHTML = `<article class="mem-folha"><div class="vazio" data-tour="mem.nao-existe">${svg('file')}<h3>${esc(curto(caminho))} ainda não existe</h3><p>Nenhuma nota em <code>${esc(caminho)}</code>. No Obsidian, um link para uma nota que não existe a cria quando você clica.</p>
      <div class="linha-flex" style="justify-content:center"><button class="btn pri" id="mem-criar-esta">${svg('plus')}Criar esta nota</button><a class="btn" href="#/memoria">Voltar ao cofre</a></div></div></article>`;
  }
  function tudo() { desenharEsq(); desenharAbas(); desenharBarra(); desenharCentro(); desenharDir(); desenharStatus(); }
  tudo();
  if (editando) $('#mem-editor')?.focus();

  // ---------------------------------------------------------------- janelas: nova nota, nova pasta, troca rápida
  function novaNota(pastaIni = '') {
    const j = app.janela(`<div class="janela-cab">${svg('pencil')}Nova nota</div>
      <div class="janela-corpo"><label class="p suave" for="mem-nn-nome">Nome</label><input class="entrada" id="mem-nn-nome" placeholder="Ex.: encanador" autocomplete="off">
        <label class="p suave" style="display:block;margin-top:12px" for="mem-nn-pasta">Pasta</label>
        <select class="entrada" id="mem-nn-pasta">${[...new Set([...pastasDeNotas(), ...ARQUIVOS.filter((a) => a.c.includes('/') && ehLivre(a.c)).flatMap((a) => { const p2 = a.c.split('/').slice(0, -1); return p2.map((_, k) => p2.slice(0, k + 1).join('/')); })])].sort()
          .map((p) => `<option ${(pastaIni && ehLivre(pastaIni) ? pastaIni : 'entrada') === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
        <p class="p suave" style="margin-top:12px">Crie em branco e escreva você, ou diga o que guardar e deixe o Claude escrever a nota, escolher as propriedades e ligar com as outras.</p>
        <textarea class="entrada" id="mem-nn-txt" rows="3" placeholder="Para o Claude (opcional): o encanador vem na terça às 9 h, cobrar o orçamento" style="margin-top:8px"></textarea></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn" id="mem-nn-claude">${svg('sparkle')}Pedir ao Claude</button><button class="btn pri" id="mem-nn-ok">Criar em branco</button></div>`);
    const nome = j.el.querySelector('#mem-nn-nome'); nome.focus();
    j.el.querySelector('#mem-nn-ok').addEventListener('click', () => {
      const n = nome.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); if (!n) { nome.focus(); return; }
      const p = j.el.querySelector('#mem-nn-pasta').value, c = `${p ? p + '/' : ''}${n}.md`;
      if (COFRE.ligado) { // POST /api/nota: a ponte faz o arquivo, as propriedades (tipo, tags, criada) e o commit seu
        const ok = j.el.querySelector('#mem-nn-ok'); ok.disabled = true;
        C.criarNota({ pasta: p, nome: nome.value.trim() }).then((a) => { j.fechar(); E.editar = true; E.nova = true; app.ir('memoria/' + a.c); },
          (err) => { ok.disabled = false; app.toast(esc(err.message), 6000); nome.focus(); });
        return;
      }
      criarNota(c, `# ${nome.value.trim()}\n\n`); j.fechar(); E.editar = true; E.nova = true; app.ir('memoria/' + c);
    });
    j.el.querySelector('#mem-nn-claude').addEventListener('click', () => {
      const t = j.el.querySelector('#mem-nn-txt').value.trim() || nome.value.trim(), p = j.el.querySelector('#mem-nn-pasta').value;
      if (!t) { j.el.querySelector('#mem-nn-txt').focus(); return; }
      const r = loja.criar(`Guardar nota${p ? ' em ' + p + '/' : ''}: ${t}`, { modelo: 'Haiku', tela: 'Memória' });
      j.fechar(); app.toast('O Claude está guardando a nota. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id);
    });
  }
  function novaPasta(pai = null) {
    if (pai === null) pai = pastaAtual && caminho && ehLivre(caminho) ? caminho : arq && ehLivre(arq.c) && arq.c.includes('/') ? arq.c.split('/').slice(0, -1).join('/') : '';
    const livres = [...new Set(ARQUIVOS.filter((a) => a.c.includes('/') && ehLivre(a.c)).flatMap((a) => { const p2 = a.c.split('/').slice(0, -1); return p2.map((_, k) => p2.slice(0, k + 1).join('/')); }))].sort();
    const j = app.janela(`<div class="janela-cab">${svg('pasta')}Nova pasta</div>
      <div class="janela-corpo pilha"><label class="pilha"><span class="neg">Nome</span><input class="entrada" id="mem-np-nome" placeholder="Ex.: receitas" autocomplete="off"></label>
        <label class="pilha"><span class="neg">Dentro de</span><select class="entrada" id="mem-np-pai"><option value="">Notas (primeiro nível)</option>${livres.map((x) => `<option value="${atr(x)}" ${x === pai ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
        <p class="p suave">Fica na gaveta Notas, que é sua. Depois é só arrastar notas para ela. Ela nasce com um <code>CLAUDE.md</code>: as regras que o Claude segue ali, se você quiser escrever alguma.</p></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="mem-np-ok">Criar a pasta</button></div>`);
    const nome = j.el.querySelector('#mem-np-nome'); nome.focus();
    const ok = () => { const n = nome.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); if (!n) { nome.focus(); return; }
      const base = j.el.querySelector('#mem-np-pai').value, c = (base ? base + '/' : '') + n;
      if (ARQUIVOS.some((a) => a.c.startsWith(c + '/'))) { app.toast(`Já existe a pasta <b>${esc(c)}</b>.`); nome.focus(); return; }
      if (COFRE.ligado) { // POST /api/pasta: nasce com o CLAUDE.md dentro
        C.criarPasta(base, n).then((r) => { j.fechar(); String(r.caminho).split('/').forEach((_, k, l) => E.pastas.add(l.slice(0, k + 1).join('/')));
          app.toast(`Pasta <b>${esc(r.caminho)}</b> criada. Arraste notas para ela.`); app.ir('memoria/' + r.caminho); }, (err) => { app.toast(esc(err.message), 6000); nome.focus(); });
        return;
      }
      criarNota(`${c}/CLAUDE.md`, `# ${nome.value.trim()}\n\n- Escreva aqui as regras desta pasta, se quiser.\n`); j.fechar();
      String(c).split('/').forEach((_, k, l) => E.pastas.add(l.slice(0, k + 1).join('/')));
      app.toast(`Pasta <b>${esc(c)}</b> criada. Arraste notas para ela.`); app.ir('memoria/' + c); };
    j.el.querySelector('#mem-np-ok').addEventListener('click', ok);
    nome.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
  }
  // mover uma nota (ou uma pasta inteira) para outra pasta de Notas: as ligações que apontam para ela passam a apontar para o lugar novo
  function mover(orig, dest, nomeNovo = null) { // nomeNovo: renomear no mesmo lugar
    const ehP = !arquivo(orig), nome = nomeNovo || orig.split('/').pop(), novo = (dest ? dest + '/' : '') + nome, aqui = arq ? arq.c : caminho; // onde você está, antes de o caminho mudar
    if (!ehP && !dest) { app.toast('Uma nota fica sempre dentro de uma pasta de Notas.'); return false; }
    if (novo === orig || (ehP && (dest === orig || dest.startsWith(orig + '/')))) return false;
    if (ehP ? ARQUIVOS.some((a) => a.c.startsWith(novo + '/')) : arquivo(novo)) { app.toast(`Já existe ${ehP ? 'uma pasta' : 'uma nota'} <b>${esc(nome.replace(/\.md$/, ''))}</b> em ${esc(dest || 'Notas')}.`); return false; }
    const pares = ehP ? ARQUIVOS.filter((a) => a.c.startsWith(orig + '/')).map((a) => [a.c, novo + a.c.slice(orig.length)]) : [[orig, novo]];
    const aviso = nomeNovo ? `Agora se chama <b>${esc(nome.replace(/\.md$/, ''))}</b>. As ligações foram atualizadas.` : `${ehP ? 'Pasta' : 'Nota'} <b>${esc(nome.replace(/\.md$/, ''))}</b> movida para <b>${esc(dest || 'Notas')}</b>. As ligações foram atualizadas.`;
    if (COFRE.ligado) { // POST /api/mover ou /api/renomear: a ponte move e reescreve as [[ligações]] das outras notas, num commit só
      const troca = (x) => (x === orig || x.startsWith(orig + '/') ? novo + x.slice(orig.length) : x);
      const abas0 = [...E.abas], vistos0 = [...(E.vistos || [])], ida = aqui && (aqui === orig || aqui.startsWith(orig + '/')) ? troca(aqui) : null;
      E.abas = E.abas.map(troca); E.vistos = (E.vistos || []).map(troca);
      for (const pp of [dest, ehP ? novo : ''].filter(Boolean)) String(pp).split('/').forEach((_, k, l) => E.pastas.add(l.slice(0, k + 1).join('/')));
      C.mover(orig, novo, { nome: nomeNovo, aoDesfazer: () => { E.abas = abas0; E.vistos = vistos0; if (ida && location.hash.slice(2).startsWith('memoria/' + ida)) app.ir('memoria/' + aqui); } })
        .then((r) => { if (r) app.toast(aviso); });
      if (ida) app.ir('memoria/' + ida); else { desenharEsq(); desenharAbas(); if (pastaAtual) desenharCentro(); desenharDir(); }
      return true;
    }
    for (const [de, para] of pares) {
      arquivo(de).c = para;
      for (const x of ARQUIVOS) {
        if (x.txt.includes('[[' + de)) { x.txt = x.txt.split('[[' + de + ']]').join('[[' + para + ']]').split('[[' + de + '|').join('[[' + para + '|'); }
        for (const pp of x.props || []) if (pp.t === 'link' && !pp.href && pp.v === de) pp.v = para;
      }
      if (FAVORITOS.has(de)) { FAVORITOS.delete(de); FAVORITOS.add(para); }
      E.abas = E.abas.map((x) => (x === de ? para : x)); E.vistos = (E.vistos || []).map((x) => (x === de ? para : x));
    }
    if (ehP) E.abas = E.abas.map((x) => (x === orig || x.startsWith(orig + '/') ? novo + x.slice(orig.length) : x));
    registrar(pares[0][1], nomeNovo ? `renomeei ${orig} para ${novo}` : `movi ${orig} para ${dest || 'Notas'}`, ['-' + orig, '+' + novo]);
    for (const pp of [dest, ehP ? novo : ''].filter(Boolean)) String(pp).split('/').forEach((_, k, l) => E.pastas.add(l.slice(0, k + 1).join('/'))); // o destino (e a pasta movida) abrem na árvore
    app.toast(aviso);
    const nova = pares.find(([de]) => de === aqui)?.[1] || (ehP && aqui && (aqui === orig || aqui.startsWith(orig + '/')) ? novo + aqui.slice(orig.length) : null);
    if (nova) app.ir('memoria/' + nova); else { desenharEsq(); desenharAbas(); if (pastaAtual) desenharCentro(); desenharDir(); }
    loja.avisar(); return true;
  }
  function janelaMover(orig) {
    const livres = [...new Set(ARQUIVOS.filter((a) => a.c.includes('/') && ehLivre(a.c)).flatMap((a) => { const p2 = a.c.split('/').slice(0, -1); return p2.map((_, k) => p2.slice(0, k + 1).join('/')); }))]
      .filter((x) => x !== orig && !x.startsWith(orig + '/')).sort();
    const j = app.janela(`<div class="janela-cab">${svg('pasta')}Mover ${esc(orig.split('/').pop().replace(/\.md$/, ''))}</div>
      <div class="janela-corpo"><select class="entrada" id="mem-mv-dest">${arquivo(orig) ? '' : '<option value="">Notas (primeiro nível)</option>'}${livres.map((x) => `<option value="${atr(x)}">${esc(x)}</option>`).join('')}</select></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="mem-mv-ok">Mover</button></div>`);
    j.el.querySelector('#mem-mv-ok').addEventListener('click', () => { if (mover(orig, j.el.querySelector('#mem-mv-dest').value)) j.fechar(); });
  }
  function renomear(c) {
    const ehP = !arquivo(c), atual = c.split('/').pop().replace(/\.md$/, '');
    const j = app.janela(`<div class="janela-cab">${svg('pencil')}Renomear ${ehP ? 'a pasta' : 'a nota'}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo"><input class="entrada" id="mem-rn-nome" autocomplete="off" value="${atr(atual)}"><p class="p suave" style="margin-top:8px">As ligações <code>[[…]]</code> que apontam para ${ehP ? 'as notas dela' : 'ela'} são atualizadas.</p></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="mem-rn-ok">Renomear</button></div>`);
    const nome = j.el.querySelector('#mem-rn-nome'); nome.focus(); nome.select();
    const ok = () => { const n = nome.value.trim().replace(/[\/\\]/g, '-'); if (!n) return nome.focus(); if (n === atual) return j.fechar(); if (mover(c, c.split('/').slice(0, -1).join('/'), ehP ? n : n + '.md')) j.fechar(); };
    j.el.querySelector('#mem-rn-ok').addEventListener('click', ok);
    nome.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } });
  }
  function trocaRapida(novaAba = false) {
    if (document.querySelector('.mem-troca')) return;
    const j = app.janela(`<div class="paleta-topo">${svg('search')}<input id="mem-tr" placeholder="Abrir nota pelo nome…" autocomplete="off" spellcheck="false">${novaAba ? '<span class="rotulo">em aba nova</span>' : ''}</div>
      <div class="paleta-lista" id="mem-tr-lista"></div><div class="paleta-pe"><span><kbd>↑</kbd> <kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Ctrl</kbd> <kbd>Enter</kbd> em aba nova</span></div>`, { classe: 'mem-troca' });
    const inp = j.el.querySelector('#mem-tr'), lista = j.el.querySelector('#mem-tr-lista');
    let itens = [], foco = 0;
    const des = () => { const q = inp.value.trim().toLowerCase();
      itens = ARQUIVOS.filter((a) => !q || a.c.toLowerCase().includes(q)).sort((a, b) => (q ? curto(a.c).toLowerCase().indexOf(q) - curto(b.c).toLowerCase().indexOf(q) : 0) || b.quando - a.quando).slice(0, 9);
      foco = Math.min(foco, Math.max(0, itens.length - 1));
      lista.innerHTML = itens.map((a, k) => `<button class="${k === foco ? 'foco' : ''}" data-k="${k}">${svg(icArq(a.c))}<span>${esc(curto(a.c))}</span><small>${esc(a.c)}</small></button>`).join('') || '<p class="mem-dica" style="padding:12px">Nenhuma nota com esse nome.</p>'; };
    const abrir = (k, nova) => { const a = itens[k]; if (!a) return; j.fechar(); E.nova = nova; app.ir('memoria/' + a.c); };
    inp.addEventListener('input', () => { foco = 0; des(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); foco = (foco + 1) % Math.max(1, itens.length); des(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); foco = (foco - 1 + itens.length) % Math.max(1, itens.length); des(); }
      else if (e.key === 'Enter') { e.preventDefault(); abrir(foco, novaAba || e.ctrlKey || e.metaKey); }
    });
    lista.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) abrir(+b.dataset.k, novaAba || e.ctrlKey || e.metaKey); });
    des(); inp.focus();
  }

  // ---------------------------------------------------------------- arrastar notas e pastas de Notas para outra pasta
  let arrastado = null;
  el.addEventListener('dragstart', (e) => { const x = e.target.closest?.('[data-mover]'); if (!x) return; arrastado = x.dataset.mover; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastado); x.classList.add('arrastando'); });
  el.addEventListener('dragend', () => { arrastado = null; el.querySelectorAll('.arrastando, .solta-aqui').forEach((x) => x.classList.remove('arrastando', 'solta-aqui')); });
  const podeSoltar = (dest) => { if (arrastado === null || dest === undefined) return false; const pai = arrastado.split('/').slice(0, -1).join('/');
    return dest !== pai && dest !== arrastado && !dest.startsWith(arrastado + '/'); };
  el.addEventListener('dragover', (e) => { const t = e.target.closest?.('[data-solta]'); if (!t || !podeSoltar(t.dataset.solta)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    el.querySelectorAll('.solta-aqui').forEach((x) => x !== t && x.classList.remove('solta-aqui')); t.classList.add('solta-aqui'); });
  el.addEventListener('dragleave', (e) => { const t = e.target.closest?.('[data-solta]'); if (t && !t.contains(e.relatedTarget)) t.classList.remove('solta-aqui'); });
  el.addEventListener('drop', (e) => { const t = e.target.closest?.('[data-solta]'); if (!t || !podeSoltar(t.dataset.solta)) return; e.preventDefault(); const o = arrastado; arrastado = null; t.classList.remove('solta-aqui'); mover(o, t.dataset.solta); });
  el.addEventListener('contextmenu', (e) => {
    const x = e.target.closest?.('#mem-arvore a.mem-no:not(.raiz), #mem-arvore .mem-gaveta[data-solta]'); if (!x) return;
    const c = x.classList.contains('mem-gaveta') ? '' : decodeURIComponent((x.getAttribute('href') || '').replace(/^#\/memoria\/?/, ''));
    if (c && (!ehLivre(c) || c.endsWith('CLAUDE.md'))) return; // Registros, Artefatos e as regras (CLAUDE.md): o menu normal do navegador
    e.preventDefault();
    const ehPasta = !c || !arquivo(c), fixa = FIXAS.includes(c), raiz = !c;
    const m = app.menu(x, `${!raiz && !fixa && !c.endsWith('CLAUDE.md') ? `<button data-cm="renomear">${svg('pencil')}Renomear</button><button data-cm="mover">${svg('pasta')}Mover para…</button>` : ''}
      ${ehPasta ? `<button data-cm="sub">${svg('plus')}${raiz ? 'Nova pasta' : 'Nova subpasta'}</button>` : ''}
      ${!raiz && !fixa && !c.endsWith('CLAUDE.md') ? `<hr><button data-cm="excluir" class="perigo">${svg('trash')}Excluir${ehPasta ? ' a pasta' : ''}</button>` : ''}
      ${fixa ? `<p class="p suave" style="padding:4px 12px 8px;max-width:220px">${c === 'entrada' ? 'A caixa de entrada' : 'A pasta ideias'} é do sistema: não sai do lugar nem pode ser excluída. As notas dentro dela podem.</p>` : ''}`, { direita: false });
    m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-cm]'); if (!b) return;
      if (b.dataset.cm === 'mover') janelaMover(c); else if (b.dataset.cm === 'renomear') renomear(c); else if (b.dataset.cm === 'sub') novaPasta(c); else excluir(c); });
  });
  // excluir: vai para a lixeira (dá para desfazer e restaurar); entrada/ e ideias/ não saem
  E.lixeira ||= [];
  function lixo() { return COFRE.ligado ? COFRE.lixeira : E.lixeira || []; }
  function excluir(c, pronto = false) {
    const ehP = !arquivo(c), itens = ehP ? ARQUIVOS.filter((a) => a.c.startsWith(c + '/')) : [arquivo(c)].filter(Boolean);
    if (!itens.length || FIXAS.includes(c) || c.endsWith('CLAUDE.md')) return; // as pastas do sistema e as regras (CLAUDE.md) não se excluem
    // com a ponte, quem aponta para a nota vem do índice (as ligações de volta)
    if (COFRE.ligado && !ehP && !pronto && !COFRE.ligacoes.has(c)) { C.carregarLigacoes(c).catch(() => {}).finally(() => excluir(c, true)); return; }
    const nome = c.split('/').pop().replace(/\.md$/, ''), lig = COFRE.ligado ? (ehP ? 0 : (COFRE.ligacoes.get(c)?.entradas || []).length)
      : ARQUIVOS.filter((a) => !itens.includes(a) && itens.some((i2) => a.txt.includes('[[' + i2.c))).length;
    const j = app.janela(`<div class="janela-cab">${svg('trash')}Excluir ${ehP ? 'a pasta' : 'a nota'} ${esc(nome)}?</div>
      <div class="janela-corpo pilha"><p>${ehP ? `A pasta e ${itens.length === 1 ? 'a nota dentro dela vão' : `as ${itens.length} notas dentro dela vão`}` : 'A nota vai'} para a <b>lixeira</b>. Dá para restaurar depois.</p>
        ${lig ? `<p class="p suave">${lig} ${lig === 1 ? 'nota aponta' : 'notas apontam'} para ${ehP ? 'notas desta pasta' : 'esta nota'}: as ligações ficam marcadas como "nota que não existe" até você restaurar.</p>` : ''}</div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn perigo" id="mem-ex-ok">${svg('trash')}Excluir</button></div>`);
    j.el.querySelector('#mem-ex-ok').addEventListener('click', () => {
      j.fechar();
      if (COFRE.ligado) { // POST /api/excluir: vai para .lixeira/ (nada se apaga de verdade); otimista, desfaz se a ponte recusar
        const saiu = (x) => x === c || x.startsWith(c + '/'), abas0 = [...E.abas], ativa0 = E.ativa, vistos0 = [...(E.vistos || [])], aqui = arq ? arq.c : caminho;
        E.abas = E.abas.filter((x) => !saiu(x)); if (E.ativa >= E.abas.length) E.ativa = E.abas.length - 1;
        E.vistos = (E.vistos || []).filter((x) => !saiu(x));
        C.excluir(c, { aoDesfazer: () => { E.abas = abas0; E.ativa = ativa0; E.vistos = vistos0; } }).then((r) => {
          if (r) app.toast(`${ehP ? 'Pasta' : 'Nota'} <b>${esc(nome)}</b> foi para a lixeira. <a href="#" data-restaurar="${atr(r.idLixeira)}">Desfazer</a>`, 8000);
        });
        if (aqui && saiu(aqui)) app.ir('memoria'); else { desenharEsq(); desenharAbas(); if (pastaAtual) desenharCentro(); desenharDir(); }
        return;
      }
      for (const a of itens) ARQUIVOS.splice(ARQUIVOS.indexOf(a), 1);
      const item = { c, ehP, itens, quando: Date.now() }; E.lixeira.unshift(item);
      registrar(itens[0].c, `excluí ${ehP ? 'a pasta' : 'a nota'} ${c} (foi para a lixeira)`, itens.slice(0, 8).map((a) => '-' + a.c));
      const saiu = (x) => x === c || x.startsWith(c + '/');
      E.abas = E.abas.filter((x) => !saiu(x)); if (E.ativa >= E.abas.length) E.ativa = E.abas.length - 1;
      for (const a of itens) FAVORITOS.delete(a.c);
      E.vistos = (E.vistos || []).filter((x) => !saiu(x));
      const aqui = arq ? arq.c : caminho;
      app.toast(`${ehP ? 'Pasta' : 'Nota'} <b>${esc(nome)}</b> foi para a lixeira. <a href="#" data-restaurar="${item.quando}">Desfazer</a>`, 8000);
      if (aqui && saiu(aqui)) app.ir('memoria'); else { desenharEsq(); desenharAbas(); if (pastaAtual) desenharCentro(); desenharDir(); }
      loja.avisar();
    });
  }
  function restaurar(quando) {
    if (COFRE.ligado) { // POST /api/restaurar: volta para o mesmo caminho (ou um ao lado, se ele foi ocupado)
      const item = COFRE.lixeira.find((x) => x.id === quando);
      C.restaurar(quando).then((r) => {
        const c = r.caminho || item?.caminho || '';
        app.toast(`<b>${esc(c.split('/').pop().replace(/\.md$/, ''))}</b> voltou para ${esc(c.includes('/') ? c.split('/').slice(0, -1).join('/') : 'Notas')}.`);
        if (vivo) { desenharEsq(); if (pastaAtual) desenharCentro(); desenharDir(); }
      }, (err) => app.toast(`Não deu para restaurar: ${esc(err.message)}`, 6000));
      return;
    }
    const k = E.lixeira.findIndex((x) => String(x.quando) === String(quando)); if (k < 0) return;
    const [item] = E.lixeira.splice(k, 1);
    for (const a of item.itens) if (!arquivo(a.c)) ARQUIVOS.push(a);
    registrar(item.itens[0].c, `restaurei ${item.c} da lixeira`, item.itens.slice(0, 8).map((a) => '+' + a.c));
    app.toast(`<b>${esc(item.c.split('/').pop().replace(/\.md$/, ''))}</b> voltou para ${esc(item.c.includes('/') ? item.c.split('/').slice(0, -1).join('/') : 'Notas')}.`);
    desenharEsq(); if (pastaAtual) desenharCentro(); desenharDir(); loja.avisar();
  }
  function aoRestaurar(e) { const r = e.target.closest?.('[data-restaurar]'); if (!r) return; e.preventDefault(); restaurar(r.dataset.restaurar); r.closest('.toast')?.remove(); }
  document.addEventListener('click', aoRestaurar);
  function janelaLixeira() {
    const j = app.janela(`<div class="janela-cab">${svg('trash')}Lixeira<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo"><div class="mem-lixo" id="mem-lixo">${COFRE.ligado ? COFRE.lixeira.map((x) => `<div class="mem-lixo-i">${svg(x.tipo === 'pasta' ? 'pasta' : 'file')}<span><b>${esc(x.nome.replace(/\.md$/, ''))}</b><small>${esc(x.caminho)}${x.tipo === 'pasta' ? ` · ${x.notas} notas` : ''} · ${ha(Date.parse(x.excluidoEm))}</small></span><button class="btn p" data-restaurar="${atr(x.id)}">Restaurar</button></div>`).join('') || '<p class="p suave">A lixeira está vazia.</p>' : E.lixeira.map((x) => `<div class="mem-lixo-i">${svg(x.ehP ? 'pasta' : 'file')}<span><b>${esc(x.c.split('/').pop().replace(/\.md$/, ''))}</b><small>${esc(x.c)}${x.ehP ? ` · ${x.itens.length} notas` : ''} · ${ha(x.quando)}</small></span><button class="btn p" data-restaurar="${x.quando}">Restaurar</button></div>`).join('') || '<p class="p suave">A lixeira está vazia.</p>'}</div></div>`);
    j.el.addEventListener('click', (e) => { if (e.target.closest('[data-restaurar]')) setTimeout(() => j.fechar(), 0); });
  }

  // ---------------------------------------------------------------- prévia de uma [[ligação]] ao passar o mouse
  const fecharPrevia = () => { clearTimeout(tPrevia); previa?.remove(); previa = null; };
  el.addEventListener('mouseover', (e) => {
    const a = e.target.closest('a[data-nota]'); if (!a || a.closest('.mem-previa') || estreito()) return;
    const n = arquivo(a.dataset.nota); if (!n || n === arq || !n.c.endsWith('.md')) return;
    clearTimeout(tPrevia);
    tPrevia = setTimeout(async () => {
      if (!vivo || !a.isConnected) return;
      if (n.daPonte && !n.carregada) { try { await C.carregarNota(n.c); } catch { return; } if (!vivo || !a.isConnected || !a.matches(':hover')) return; }
      previa?.remove();
      previa = document.createElement('div'); previa.className = 'mem-previa';
      const txt = conteudo(n, loja);
      previa.innerHTML = `<div class="mem-previa-cab">${svg(icArq(n.c))}<b>${esc(/^#\s+(.*)$/m.exec(txt)?.[1] || curto(n.c))}</b><small>${esc(n.c)}</small></div><div class="mem-md">${md(txt.split('\n').slice(0, 16).join('\n'), { ...mdo, semH1: true, prof: 1 })}</div>`;
      document.body.append(previa);
      const r = a.getBoundingClientRect(), w = previa.offsetWidth, h = previa.offsetHeight;
      previa.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
      previa.style.top = (r.bottom + h + 12 > innerHeight ? Math.max(8, r.top - h - 8) : r.bottom + 8) + 'px';
    }, 380);
  });
  el.addEventListener('mouseout', (e) => { if (e.target.closest('a[data-nota]')) fecharPrevia(); });

  // ---------------------------------------------------------------- cliques
  // fechar uma aba do cofre (pelo × ou pelo botão do meio, como no navegador); a última aba não fecha
  function fecharAba(k) {
    if (!(k in E.abas)) return;
    E.abas.splice(k, 1);
    if (k < E.ativa) E.ativa--;
    else if (k === E.ativa) { E.ativa = E.abas.length ? Math.min(k, E.abas.length - 1) : -1; app.ir('memoria' + (E.ativa >= 0 ? '/' + E.abas[E.ativa] : '')); return; } // sem abas: o fundo (lifeos)
    desenharAbas();
  }
  // botão do meio numa aba: fecha (e não liga a rolagem automática do navegador)
  el.addEventListener('mousedown', (e) => { if (e.button === 1 && e.target.closest('.mem-aba')) e.preventDefault(); });
  el.addEventListener('auxclick', (e) => { const ab = e.target.closest('.mem-aba'); if (e.button !== 1 || !ab) return; e.preventDefault(); e.stopImmediatePropagation(); fecharPrevia(); fecharAba(+ab.dataset.aba); }, true);
  // Ctrl/⌘+clique ou botão do meio numa nota: abre em aba nova (a do navegador não: a do cofre)
  const emAbaNova = (e) => {
    const a = e.target.closest('a[href^="#/memoria"]'); if (!a || e.target.closest('[data-fecha]')) return false;
    if (!(e.ctrlKey || e.metaKey || e.button === 1)) return false;
    e.preventDefault(); fecharPrevia(); E.nova = true; location.hash = a.getAttribute('href'); return true;
  };
  el.addEventListener('auxclick', emAbaNova);
  el.addEventListener('click', (e) => {
    const alvo = (s) => e.target.closest(s);
    if (emAbaNova(e)) return;
    fecharPrevia();
    let x;
    if (V.clique(e, arq)) return;
    if (AR.clique(e, arq)) return;
    if ((x = alvo('#mem-virar-graf'))) { // uma coluna de número da tabela vira um artefato (gráfico de barras)
      const st = E.base[caminho], ks = []; for (const a of ARQUIVOS.filter((a) => a.c.startsWith(caminho + '/') && !a.c.slice(caminho.length + 1).includes('/'))) for (const p of a.props) if (p.t === 'numero' && !ks.includes(p.k)) ks.push(p.k);
      const m = app.menu(x, `<h4>Qual coluna vira gráfico?</h4>${ks.map((k) => `<button data-col="${atr(k)}">${svg('bars')}${esc(k)}${st?.fora?.has(k) ? '<small class="suave">escondida na tabela</small>' : ''}</button>`).join('')}`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-col]'); if (!b) return; const k = b.dataset.col, pasta = caminho.split('/').pop();
        const fontes = ARQUIVOS.filter((a) => a.c.startsWith(caminho + '/') && !a.c.endsWith('CLAUDE.md') && !a.c.slice(caminho.length + 1).includes('/')).map((a) => a.c);
        const r = criarArtefato({ titulo: `${k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())} em ${pasta}`, tipo: 'grafico', fontes, gerador: { kind: 'tabela', pasta: caminho, coluna: k }, dominio: DOMINIO_DA_PASTA[caminho.split('/')[0]] || null });
        app.toast('O Claude está fazendo o gráfico. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id); });
      return;
    }
    if ((x = alvo('#mem-dom'))) { // o domínio da nota (a área da vida)
      const m = app.menu(x, `<h4>Domínio da nota</h4>${DOMINIOS.map((d) => `<button data-d="${d.id}">${svg(d.ic)}${d.nome}</button>`).join('')}`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-d]'); if (b) mudarProp('dominio', (p) => { p.v = b.dataset.d; }); });
      return;
    }
    if ((x = alvo('#mem-est'))) { // o estágio da nota: rabisco → leitura → permanente
      const m = app.menu(x, `<h4>Estágio da nota</h4>${Object.entries(ESTAGIOS).map(([k, [n, d]]) => `<button data-e="${k}">${estagioHtml(k)}<small class="suave">${d}</small></button>`).join('')}`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-e]'); if (b) mudarProp('estagio', (p) => { p.v = b.dataset.e; }); });
      return;
    }
    if ((x = alvo('[data-fecha]'))) { e.preventDefault(); e.stopPropagation(); fecharAba(+x.dataset.fecha); return; } // fechar uma aba
    if ((x = alvo('[data-pasta]'))) { e.preventDefault(); e.stopPropagation(); const c = x.dataset.pasta; E.pastas.has(c) ? E.pastas.delete(c) : E.pastas.add(c); desenharEsq(); return; }
    if ((x = alvo('.mem-tag[data-tag], .mem-lista-tags [data-tag]'))) { e.preventDefault(); buscar('tag:' + x.dataset.tag); return; }
    if ((x = alvo('[data-painel]'))) { E.painel = x.dataset.painel; desenharEsq(E.painel === 'busca'); return; }
    if ((x = alvo('[data-op]'))) { E.q = (E.q.trim() + ' ' + x.dataset.op).trim(); desenharEsq(true); return; }
    if (alvo('#mem-alt-esq')) { if (estreito()) { appEl.classList.toggle('gav-esq'); appEl.classList.remove('gav-dir'); } else { E.esq = !E.esq; appEl.classList.toggle('sem-esq', !E.esq); } return; }
    if (alvo('#mem-alt-dir')) { if (estreito()) { appEl.classList.toggle('gav-dir'); appEl.classList.remove('gav-esq'); } else { E.dir = !E.dir; appEl.classList.toggle('sem-dir', !E.dir); } return; }
    if (alvo('#mem-veu')) { appEl.classList.remove('gav-esq', 'gav-dir'); return; }
    if (alvo('#mem-aba-mais')) { trocaRapida(true); return; }
    if (alvo('#mem-nova')) { novaNota(pastaAtual ? caminho : arq ? arq.c.split('/').slice(0, -1).join('/') : ''); return; }
    if (alvo('#mem-nova-aqui') || alvo('#mem-casa-nova')) { novaNota(caminho); return; }
    if ((x = alvo('[data-criar-nota]'))) { novaNota(''); setTimeout(() => { const n = document.getElementById('mem-nn-nome'); if (n) n.value = x.dataset.criarNota; }, 0); return; }
    if (alvo('#mem-nova-pasta')) { novaPasta(); return; }
    if ((x = alvo('[data-icone]'))) { // o ícone de uma pasta sua do primeiro nível
      e.preventDefault(); e.stopPropagation(); const c = x.dataset.icone, atual = PASTAS[c]?.[0] || 'pasta';
      // todos os ícones do conjunto: os mais úteis para pasta primeiro, depois o resto; a busca filtra pelo nome
      const todos = [...ICONES_PASTA, ...Object.keys(TODOS_ICONES).filter((k) => !ICONES_PASTA.includes(k))];
      const m = app.menu(x, `<h4>Ícone de ${esc(c)}<small class="suave">${todos.length}</small></h4><label class="campo mem-ic-busca">${svg('search')}<input id="mem-ic-q" placeholder="Buscar ícone" autocomplete="off"></label>
        <div class="mem-icones" id="mem-icones">${todos.map((ic) => `<button data-ic="${ic}" class="${ic === atual ? 'on' : ''}" title="${ic}">${svg(ic)}</button>`).join('')}</div>`, { direita: false });
      m?.querySelector('#mem-ic-q')?.addEventListener('input', (ev) => { const q = ev.target.value.trim().toLowerCase(); m.querySelectorAll('#mem-icones [data-ic]').forEach((b) => { b.hidden = !!q && !b.dataset.ic.includes(q); }); });
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-ic]'); if (!b) return; PASTAS[c] = [b.dataset.ic, PASTAS[c]?.[1] || 'Uma pasta sua'];
        desenharEsq(); if (pastaAtual && caminho === c) desenharCentro(); });
      return;
    }
    if (alvo('#mem-lixeira')) { janelaLixeira(); return; }
    if ((x = alvo('[data-gaveta]'))) { const k = x.dataset.gaveta; E.gavFechadas.has(k) ? E.gavFechadas.delete(k) : E.gavFechadas.add(k);
      try { localStorage.setItem('lifeos-mem-gavetas', JSON.stringify([...E.gavFechadas])); } catch { /* só nesta visita */ } desenharEsq(); return; }
    if ((x = alvo('[data-subpasta]'))) { e.preventDefault(); e.stopPropagation(); novaPasta(x.dataset.subpasta); return; }
    if (alvo('#mem-ordem')) { E.ordem = E.ordem === 'nome' ? 'recente' : 'nome'; desenharEsq(); return; }
    if (alvo('#mem-recolher')) { E.pastas.clear(); desenharEsq(); return; }
    if (alvo('#mem-perg')) { app.abrirPaleta(`procure na memória: ${E.q}`); return; }
    if (alvo('#mem-criar-esta')) { // a nota passa a existir e abre em edição (a rota pode ser a mesma: aí é só redesenhar)
      const c = caminho.endsWith('.md') ? caminho : caminho + '.md';
      if (COFRE.ligado) {
        const nome = curto(c).split('/').pop(), pasta = c.includes('/') ? c.split('/')[0] : '', hoje = loja.hoje();
        C.criarNota({ caminho: c, fm: { tipo: 'nota', titulo: nome, tags: [pasta || 'notas'], criada: hoje, atualizada: hoje }, corpo: `# ${nome}\n\n` }).then((a) => {
          E.editar = true; if (a.c === caminho) dispatchEvent(new HashChangeEvent('hashchange')); else app.ir('memoria/' + a.c);
        }, (err) => app.toast(esc(err.message), 6000));
        return;
      }
      criarNota(c, `# ${curto(c).split('/').pop()}\n\n`); E.editar = true;
      if (c === caminho) dispatchEvent(new HashChangeEvent('hashchange')); else app.ir('memoria/' + c);
      return;
    }
    // barra da nota
    if ((x = alvo('#mem-modo button'))) { if (x.dataset.m === 'editar') entrarEdicao(); return; }
    if (alvo('#mem-cancelar')) { editando = false; E.fonte = null; desenharBarra(); desenharCentro(); desenharStatus(); return; }
    if (alvo('#mem-salvar')) { salvar(); return; }
    if (alvo('#mem-fav')) {
      if (COFRE.ligado) C.favoritar(arq.c, !FAVORITOS.has(arq.c)); // .lifeos/preferencias.json (POST /api/favoritos), otimista
      else FAVORITOS.has(arq.c) ? FAVORITOS.delete(arq.c) : FAVORITOS.add(arq.c);
      desenharBarra(); desenharEsq(); app.toast(FAVORITOS.has(arq.c) ? 'Nos favoritos' : 'Saiu dos favoritos'); return;
    }
    if ((x = alvo('#mem-pedir'))) {
      const pedir = (t) => { const r = loja.criar(`${t}: ${arq.c}`, { contexto: [arq.c], tela: `Memória › ${arq.c}` }); app.toast('Pedido enviado ao Claude. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id); };
      const m = app.menu(x, `<h4>Sobre ${esc(curto(arq.c))}</h4>
        <button data-p="Resumir a nota">${svg('list')}Resumir</button><button data-p="Atualizar com o que mudou desde a última alteração">${svg('refresh')}Atualizar</button>
        <button data-p="Preencher as propriedades que faltam">${svg('tag')}Preencher propriedades</button><button data-p="Achar notas relacionadas e ligar">${svg('link')}Ligar com outras notas</button>
        <button data-art="1">${svg('board')}Transformar em artefato</button>
        <hr><button data-p="">${svg('sparkle')}Outro pedido…<kbd>/</kbd></button>`);
      m?.addEventListener('click', (ev) => { if (ev.target.closest('[data-art]')) { novoArtefato(app, { nota: arq.c }); return; } const b = ev.target.closest('[data-p]'); if (!b) return; b.dataset.p ? pedir(b.dataset.p) : app.abrirPaleta(`sobre ${arq.c}: `); });
      return;
    }
    if ((x = alvo('#mem-mais'))) {
      const m = app.menu(x, `<h4>${esc(arq.c)}</h4><button data-m="copiar">${svg('copy')}Copiar o caminho</button><a href="#/memoria/historico/${atr(arq.c)}">${svg('clock')}Histórico da nota</a>
        <a href="#/memoria/grafo/${atr(arq.c)}">${svg('cubo3')}Ver no grafo</a><button data-m="aba">${svg('plus')}Abrir outra nota em aba nova<kbd>Ctrl O</kbd></button>
        ${donoDe(arq) && arq.c.endsWith('.md') ? `<hr><button data-m="forcar">${svg('pencil')}Editar o arquivo mesmo assim</button>` : ''}`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return;
        if (b.dataset.m === 'copiar') { navigator.clipboard?.writeText(`${RAIZ}/${arq.c}`).catch(() => {}); app.toast(`Caminho copiado: <code>${RAIZ}/${esc(arq.c)}</code>`); }
        else if (b.dataset.m === 'forcar') { entrarEdicao({ mesmoAssim: true }); app.toast(`Cuidado: esta nota é ${esc(donoDe(arq).nome === 'Agenda' ? 'da Agenda' : 'de ' + donoDe(arq).nome)}. Mantenha as propriedades e o formato; ao salvar, eu confiro.`, 7000); }
        else trocaRapida(true); });
      return;
    }
    // propriedades
    if (alvo('#mem-props-alt')) { E.propsFechadas = !E.propsFechadas; desenharProps(); return; }
    if (alvo('#mem-prop-mais')) { novaProp = true; desenharProps('#mem-prop-nome'); return; }
    if (alvo('#mem-prop-desiste')) { novaProp = false; desenharProps(); return; }
    if ((x = alvo('[data-rm]'))) { const k = x.dataset.rm, p = arq.props.find((y) => y.k === k), copia = C.copiaDaNota(arq); arq.props = arq.props.filter((y) => y.k !== k); registrar(arq.c, `tirei a propriedade ${k}`, [`-${k}: ${mostra(p)}`]); persistir(copia, 'A propriedade não foi tirada'); depoisDeMudar(); return; }
    if ((x = alvo('[data-tira]'))) { mudarProp(x.dataset.tira, (p) => { p.v = p.v.filter((_, k) => k !== +x.dataset.i); }); return; }
    if ((x = alvo('[data-troca]'))) { const p = arq.props.find((y) => y.k === x.dataset.troca); const v = x.closest('.mem-prop-v');
      v.innerHTML = `<input class="mem-in" data-p="${atr(p.k)}" list="mem-notas" value="${atr(p.v)}" placeholder="pasta/nota.md">`; v.querySelector('input').focus(); v.querySelector('input').select(); return; }
    // tabela da pasta
    if ((x = alvo('[data-ord]'))) { const st = E.base[caminho], k = x.dataset.ord; if (st.ord === k) st.dir *= -1; else { st.ord = k; st.dir = 1; } desenharCentro(); return; }
    if ((x = alvo('#mem-base-cols'))) {
      const st = E.base[caminho], chaves = []; for (const a of ARQUIVOS.filter((a) => a.c.startsWith(caminho + '/') && !a.c.slice(caminho.length + 1).includes('/') && !a.c.endsWith('CLAUDE.md'))) for (const p of a.props) if (!chaves.includes(p.k)) chaves.push(p.k);
      const m = app.menu(x, `<h4>Propriedades na tabela</h4>${chaves.map((k) => `<button data-col="${atr(k)}">${svg(st.fora.has(k) ? 'pontoc' : 'okc', st.fora.has(k) ? '' : 'st sucesso')}${esc(k)}</button>`).join('')}`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-col]'); if (!b) return; st.fora.has(b.dataset.col) ? st.fora.delete(b.dataset.col) : st.fora.add(b.dataset.col); desenharCentro(); });
      return;
    }
    // painéis, histórico, grafo
    if ((x = alvo('.mem-sumario [data-h]'))) { $(`#mem-h-${x.dataset.h}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (estreito()) appEl.classList.remove('gav-dir'); return; }
    if ((x = alvo('[data-ligar]'))) { // menção não ligada → vira [[ligação]] na outra nota
      if (COFRE.ligado) {
        const bc = x.dataset.ligar, nome = x.dataset.nome, re = new RegExp(`(^|[^\\wà-ú\\[])(${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\wà-ú\\]])`);
        C.mudarNota(bc, (b) => { const novo = b.txt.replace(re, `$1[[${arq.c}|$2]]`); if (novo === b.txt) return false; b.txt = novo; }, { erro: 'A ligação não foi escrita' })
          .then((r) => { if (r) { COFRE.mencoes.delete(arq.c); COFRE.ligacoes.delete(arq.c); app.toast(`Ligado: <b>${esc(curto(bc))}</b> agora aponta para <b>${esc(curto(arq.c))}</b>.`); } });
        return;
      }
      const b = arquivo(x.dataset.ligar), nome = x.dataset.nome, antes = conteudo(b, loja);
      b.txt = antes.replace(new RegExp(`(^|[^\\wà-ú\\[])(${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\wà-ú\\]])`), `$1[[${arq.c}|$2]]`); b.editada = true;
      registrar(b.c, `liguei "${nome}" a ${curto(arq.c)}`, diffLinhas(antes, b.txt)); app.toast(`Ligado: <b>${esc(curto(b.c))}</b> agora aponta para <b>${esc(curto(arq.c))}</b>.`); desenharDir(); desenharStatus(); return;
    }
    if ((x = alvo('#mem-quem button'))) { E.quemHist = x.dataset.q; desenharBarra(); desenharCentro(); return; }
    // com a ponte, o diff chega quando a alteração abre (GET /api/historico/:commit)
    if ((x = alvo('[data-abre]'))) { const h = x.dataset.abre; abertos.has(h) ? abertos.delete(h) : abertos.add(h); if (vista === 'historico') desenharCentro(); else desenharDir(); return; }
    if ((x = alvo('[data-foco]'))) { cena?.aoFoco?.(x.dataset.foco); return; }
    if ((x = alvo('[data-grupo]'))) { const g = x.dataset.grupo, f = foraG(); f.has(g) ? f.delete(g) : f.add(g); ligarGrafo(); return; }
    if (alvo('#mem-aj-alt')) { G.aberto = !G.aberto; $('#mem-ajustes').classList.toggle('fechado', !G.aberto); $('#mem-grafo-centro').classList.toggle('aj-aberto', G.aberto); return; }
    // ao navegar no celular, as gavetas fecham
    if (alvo('a[href^="#/"]')) appEl.classList.remove('gav-esq', 'gav-dir');
  });

  // mudanças nos campos: propriedades, caixas de marcar do corpo, filtro da tabela, ajustes do grafo
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('#mem-md input[type=checkbox][data-l]')) { // a caixa marca de verdade: muda a linha da nota
      const antes = texto(), ls = antes.split('\n'), i = +t.dataset.l, copia = C.copiaDaNota(arq);
      ls[i] = ls[i].replace(/^- \[( |x)\]/, t.checked ? '- [x]' : '- [ ]');
      arq.txt = ls.join('\n'); arq.editada = true;
      persistir(copia, 'A caixa não foi marcada no arquivo');
      registrar(arq.c, `${t.checked ? 'marquei' : 'desmarquei'} "${ls[i].replace(/^- \[.\]\s+/, '').replace(/\[\[[^\]]*\]\]|[`*→]/g, '').trim().slice(0, 48)}"`, diffLinhas(antes, arq.txt));
      desenharDir(); desenharStatus(); desenharEsq(); return;
    }
    if (t.matches('#mem-props [data-p]')) { const k = t.dataset.p;
      mudarProp(k, (p) => { p.v = p.t === 'caixa' ? t.checked : p.t === 'numero' ? (t.value === '' ? '' : +t.value) : t.value.trim(); }); return; }
    if (t.matches('#mem-props [data-junta]')) { const v = t.value.trim().replace(/^#/, ''); if (!v) return; const k = t.dataset.junta;
      mudarProp(k, (p) => { if (!p.v.includes(v)) p.v = [...p.v, v]; }); $(`#mem-props [data-junta="${k}"]`)?.focus(); return; }
    if (t.id === 'mem-g-tag') { G.tag = t.value; ligarGrafo(); return; }
    if (t.id === 'mem-g-cor') { G.cor = t.value; ligarGrafo(); return; }
    if (t.id === 'mem-g-est') { G.estrutura = t.checked; ligarGrafo(); return; }
    if (t.id === 'mem-g-orf') { G.orfas = t.checked; ligarGrafo(); return; }
    if (t.id === 'mem-g-tam') { G.tamanho = +t.value; ligarGrafo(); }
  });
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'mem-base-f') { E.base[caminho].f = t.value; const pos = t.selectionStart; desenharCentro(); const n = $('#mem-base-f'); n.focus(); n.setSelectionRange(pos, pos); }
    else if (t.id === 'mem-perg-in') E.perg.rascunho = t.value;
    else if (t.id === 'mem-casa-q') { // a busca do fundo: o nome primeiro, depois o texto
      const q = t.value.trim(), box = $('#mem-casa-res'), ql = q.toLowerCase();
      if (!q) { box.hidden = true; return; }
      const porNome = ARQUIVOS.filter((a) => curto(a.c).toLowerCase().includes(ql)).slice(0, 7);
      // com a ponte, o texto vem da busca do índice (chega um instante depois e completa a lista)
      E.buscaCasa ||= {};
      if (COFRE.ligado) E.buscaCasa.depois = () => { const i2 = $('#mem-casa-q'); if (i2 && i2.value.trim() === q) i2.dispatchEvent(new Event('input', { bubbles: true })); };
      const porTexto = (COFRE.ligado ? buscarNaPonte(q, E.buscaCasa, 7) || [] : achar(q)).map((x) => x.a).filter((a) => !porNome.includes(a));
      // os registros dos apps (onda 5.2) entram depois das notas, até 3, com o selo do app
      const doApp = COFRE.ligado && E.buscaCasa.k === q + '|' + (loja.lente || '') + '|7' ? (E.buscaCasa.apps || []).slice(0, 3) : [];
      const res = [...porNome, ...porTexto].slice(0, 7 - doApp.length);
      box.hidden = false;
      box.innerHTML = res.map((a, k) => `<a href="#/memoria/${atr(a.c)}" class="${k ? '' : 'foco'}">${svg(icArq(a.c))}<span>${esc(curto(a.c))}</span><small>${esc(a.c)}</small></a>`).join('')
        + doApp.map((x, k) => `<a href="${atr(x.href)}" data-res-app="${atr(x.app)}" class="${res.length || k ? '' : 'foco'}">${svg('apps')}<span>${esc(x.titulo || 'Registro ' + x.id)}</span>${seloDoApp(x)}</a>`).join('')
        + `<button type="button" data-criar-nota="${atr(q)}">${svg('plus')}<span>Criar a nota “${esc(q)}”</span></button>`;
    }
    else if (t.id === 'mem-g-q') { G.q = t.value; clearTimeout(ligarGrafo.t); ligarGrafo.t = setTimeout(ligarGrafo, 250); }
  });
  el.addEventListener('submit', (e) => {
    if (e.target.id === 'mem-casa-busca') { e.preventDefault(); const pri = $('#mem-casa-res a'); if (pri) app.ir(pri.getAttribute('href').slice(2)); else if ($('#mem-casa-q').value.trim()) $('#mem-casa-res [data-criar-nota]')?.click(); return; }
    if (V.enviar(e, arq)) return;
    if (e.target.id !== 'mem-prop-form') return;
    e.preventDefault();
    const k = $('#mem-prop-nome').value.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^\wà-ú-]/g, ''), t = $('#mem-prop-tipo').value;
    if (!k) { $('#mem-prop-nome').focus(); return; }
    if (arq.props.some((p) => p.k === k)) { app.toast(`Já existe a propriedade <b>${esc(k)}</b>.`); return; }
    const p = { k, t, v: t === 'lista' ? [] : t === 'caixa' ? false : t === 'data' ? loja.hoje() : '' };
    const fim = arq.props.findIndex((x) => ['app', 'skill', 'criada', 'atualizada'].includes(x.k)), copia = C.copiaDaNota(arq);
    arq.props.splice(fim < 0 ? arq.props.length : fim, 0, p);
    persistir(copia, 'A propriedade não foi criada');
    registrar(arq.c, `nova propriedade: ${k}`, [`+${k}: ${mostra(p)}`]);
    novaProp = false; depoisDeMudar();
    $(`#mem-props [data-k="${k}"] input`)?.focus();
  });
  el.addEventListener('keydown', (e) => {
    if (e.target.matches?.('#mem-props [data-junta]') && e.key === 'Enter') { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); }
    else if (e.target.matches?.('#mem-props [data-p]') && e.key === 'Enter') e.target.blur();
    else if (e.target.id === 'mem-editor' && e.key === 'Tab') { e.preventDefault(); e.target.setRangeText('  ', e.target.selectionStart, e.target.selectionEnd, 'end'); }
  });
  el.addEventListener('toggle', (e) => { const k = e.target.dataset?.sec; if (!k) return; e.target.open ? E.fechadas.delete(k) : E.fechadas.add(k); if (k === 'local' && e.target.open && !local) ligarLocal(); }, true);

  // atalhos do cofre: Ctrl/⌘+O troca rápida · Ctrl/⌘+E leitura ⇄ edição · Ctrl/⌘+S salva
  const tecla = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'o') { e.preventDefault(); trocaRapida(e.shiftKey); }
    else if (k === 's' && editando) { e.preventDefault(); salvar(); }
    else if (k === 'e' && arq?.c.endsWith('.md') && !V.ehDia(arq) && donoDe(arq) && !editando) { e.preventDefault(); app.toast(`Esta nota é de ${esc(donoDe(arq).nome)}: mude por lá, peça ao Claude ou use ⋯ → Editar o arquivo mesmo assim.`); }
    else if (k === 'e' && arq?.c.endsWith('.md') && !V.ehDia(arq)) { e.preventDefault(); if (editando) salvar(); else entrarEdicao(); }
  };
  addEventListener('keydown', tecla);

  // a memória muda quando uma execução escreve arquivos: redesenha só então (sem perder o que você está editando)
  const assin = () => V.assinatura(vistaViva(), arq) + '|' + (naGaleria() || AR.ehArtefato(arq) ? AR.assinatura(AR.ehArtefato(arq) ? arq : null) : '');
  let marca = commitsVivos(loja).length, nArq = ARQUIVOS.length, sinal = assin(), conta = JSON.stringify(V.contadores());
  // redesenha o centro sem perder o que você está digitando nem a rolagem
  const centroVivo = () => {
    const at = document.activeElement, idA = at && corpo.contains(at) && at.id ? at.id : '', val = idA ? at.value : null, pos = idA ? at.selectionStart : 0, rol = $('#mem-rolo').scrollTop;
    const rasc = $('#mem-anotar-in')?.value || ''; // a anotação do dia que você está escrevendo não some quando algo chega
    desenharCentro(); desenharStatus();
    $('#mem-rolo').scrollTop = rol;
    if (rasc && $('#mem-anotar-in')) $('#mem-anotar-in').value = rasc;
    if (idA) { const n = document.getElementById(idA); if (n) { n.value = val; n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* campo sem cursor */ } } }
  };
  const parar = loja.em('muda', () => {
    const n = commitsVivos(loja).length;
    if (n !== marca) {
      marca = n;
      if (!editando && vista !== 'grafo') { centroVivo(); desenharDir(); }
      desenharEsq();
      app.toast(`A memória mudou: o Claude escreveu ${n === 1 ? 'arquivos' : 'mais arquivos'} · <a href="#/memoria/historico">ver no histórico</a>`);
    }
    const s2 = assin();
    if (s2 !== sinal) { sinal = s2; if (!editando) { centroVivo(); if (AR.ehArtefato(arq) || naGaleria()) { desenharBarra(); desenharDir(); } } }
    const c2 = JSON.stringify(V.contadores());
    if (c2 !== conta || ARQUIVOS.length !== nArq) { conta = c2; nArq = ARQUIVOS.length; desenharEsq(); }
  });
  const pararLente = loja.em('lente', () => desenharEsq());
  // com a ponte: o cache da Memória mudou (uma nota chegou, foi lida, mudou fora do app, o Claude escreveu): redesenha o que
  // depende disso, sem perder o que você está digitando nem a rolagem (o editor aberto e o grafo ficam como estão)
  let tMem = 0, avisouFora = false;
  const pararMem = loja.em('muda', (e) => {
    const m = e.detail; if (!COFRE.ligado || !m || (m.recurso !== 'memoria' && m.recurso !== 'favoritos')) return;
    if (m.op === 'ligou') { if (!editando) dispatchEvent(new HashChangeEvent('hashchange')); return; } // os dados de exemplo dão lugar ao cofre
    if (m.op === 'claude') app.toast('A memória mudou: o Claude escreveu arquivos · <a href="#/memoria/historico">ver no histórico</a>');
    clearTimeout(tMem); tMem = setTimeout(() => {
      if (!vivo) return;
      // a nota que esta tela dizia "ainda não existe" chegou (criada fora, pelo Claude ou restaurada): abre
      if (vista === 'arquivos' && !arq && !pastaAtual && caminho && arquivo(caminho)) { dispatchEvent(new HashChangeEvent('hashchange')); return; }
      const grafoEsperava = G.carregando;
      if (arq && !arquivo(arq.c) && ARQUIVOS.indexOf(arq) < 0) { app.toast(`<b>${esc(curto(arq.c))}</b> saiu do cofre.`); app.ir('memoria'); return; }
      if (arq && editando && arq.mudouFora && !avisouFora) { avisouFora = true; app.toast('Esta nota mudou fora do app enquanto você editava. Ao salvar, eu aviso se der conflito.', 7000); }
      desenharEsq(); desenharAbas(); desenharStatus();
      if (editando) return;
      if (vista === 'grafo') { if (grafoEsperava) { desenharCentro(); desenharDir(); desenharStatus(); } return; }
      centroVivo(); desenharBarra(); desenharDir();
    }, 60);
  });
  return () => { vivo = false; clearTimeout(tMem); clearTimeout(tBusca); document.removeEventListener('click', aoRestaurar); AR.parar(); parar(); pararLente(); pararMem(); fecharPrevia(); removeEventListener('keydown', tecla); mqTour.removeEventListener('change', marcarTela); roTopo.disconnect(); cena?.destruir(); local?.destruir(); };
}

// ------------------------------------------------------------------ tours (o mesmo texto vira o tutorial em página)
// Cada região aponta para um data-tour que existe na tela; o que não estiver na tela é pulado sozinho pelo motor.
// Por isso as listas abaixo se repetem entre os tours: a CASCA do cofre (a coluna da esquerda e as abas) entra em todos,
// e as regiões de NOTA e de PASTA entram em toda rota que pode abrir uma nota ou uma pasta.
const NADA = 'Nada: é só o front.';
const dt = (nome) => `[data-tour="mem.${nome}"]`;
// o que mora na coluna do cofre (esq) ou na dos painéis (dir): no celular só entra no tour com a gaveta aberta
const naGav = (lado, nome) => `#mem-app:not([data-tour-tela="estreita"]) ${dt(nome)}, #mem-app.gav-${lado} ${dt(nome)}`;
const naEsq = (nome) => naGav('esq', nome), naDir = (nome) => naGav('dir', nome);
const R = {
  // ---------------------------------------------------------------- a casca: a coluna do cofre e as abas (em todas as rotas)
  faixa: { sel: naEsq('faixa'), titulo: 'Os painéis do cofre', tipo: ['A'], voce: 'Troca o que a coluna da esquerda mostra: **Arquivos** (a árvore), **Buscar** (no texto das notas), **Tags** (todas, com a contagem) e **Favoritos** (as notas marcadas com a bandeira). O ícone laranja é o painel aberto.', claude: NADA, como: 'o painel escolhido vale enquanto a página estiver aberta' },
  atalhos: { sel: naEsq('atalhos'), titulo: 'Os cinco atalhos', tipo: ['A', 'C'], voce: 'Vai direto para a **nota de hoje**, a **caixa de entrada**, a **triagem**, **perguntar à memória** e a **galeria de artefatos**. O número pequeno na caixa de entrada e na triagem é quanto espera você. O ícone laranja marca onde você está.', claude: 'Os números sobem quando chega uma captura ou quando a triagem dele traz propostas novas.' },
  arvoreAcoes: { sel: naEsq('arvore-acoes'), titulo: 'Nova nota, nova pasta e a ordem', tipo: ['A', 'B'], voce: 'O **lápis** abre "Nova nota": o nome, a pasta de Notas (com as subpastas; sem pasta de partida, começa em `entrada`) e, se quiser, um pedido para o Claude escrever. A **pasta** cria uma pasta (ou subpasta) em Notas. O terceiro botão alterna a ordem da árvore: por nome ou as mais recentes primeiro. O **–** recolhe todas as pastas.', claude: 'Só entra se, na janela da nota, você escolher "Pedir ao Claude": ele escreve a nota, escolhe as propriedades e liga com as outras. O resultado chega em Entregas.', como: '"Criar em branco" é só o front: a nota nasce com `tipo`, `tags`, `criada` e `atualizada`, e abre em edição numa aba nova' },
  arvore: { sel: naEsq('arvore'), titulo: 'A árvore de arquivos', tipo: ['A', 'C'], voce: 'Clique numa nota para abrir e numa pasta para ver a tabela dela; a setinha abre e recolhe. **Ctrl+clique** (ou o botão do meio) abre em aba nova. Em **Notas**: arraste uma nota ou pasta para outra pasta, use o **+** para criar subpasta, clique no ícone de uma pasta sua para trocá-lo e use o **botão direito** para "Renomear", "Mover para…", "Nova subpasta" e "Excluir". O número é quantas notas há dentro. `lifeos`, no topo, volta ao fundo do cofre.', claude: 'As notas que ele escreve aparecem aqui sozinhas, na pasta certa.', como: 'uma pasta comum no computador (`~/lifeos`), com um arquivo de texto por nota', experimente: 'Arraste uma nota de Notas para outra pasta, ou renomeie com o botão direito: as ligações que apontam para ela são atualizadas.' },
  gavNotas: { sel: naEsq('gaveta-notas'), titulo: 'Gaveta Notas', tipo: ['A', 'C'], voce: 'A sua parte do cofre: pastas e subpastas do seu jeito. O título recolhe e abre a gaveta. O **+** cria uma pasta de primeiro nível (o botão direito também). `entrada` (a caixa de entrada) e `ideias` vêm sempre primeiro e são fixas: recebem e soltam notas, mas não podem ser renomeadas, movidas nem excluídas, porque é nelas que o LifeOS grava as capturas e as ideias.', claude: 'Sugere o destino de cada captura e, na triagem, propõe ligações e notas novas. Só escreve aqui o que você aceitar ou pedir.', como: 'toda pasta que não é de Registros nem de Artefatos mora em Notas; as gavetas recolhidas ficam em `localStorage` (`lifeos-mem-gavetas`)' },
  gavArtefatos: { sel: naEsq('gaveta-artefatos'), titulo: 'Gaveta Artefatos', tipo: ['A', 'C'], voce: 'Os objetos prontos feitos das notas. Tem uma pasta só, a **Galeria**: clicar abre a galeria; a setinha lista os artefatos um a um, com o ícone da forma de cada um. Aqui não dá para arrastar nem criar pasta. O título recolhe e abre a gaveta.', claude: 'Cria os artefatos (quando você pede ou por uma skill) e mantém a nota companheira de cada um.', como: 'cada artefato tem uma nota companheira na pasta `artefatos/`' },
  gavRegistros: { sel: naEsq('gaveta-registros'), titulo: 'Gaveta Registros', tipo: ['A', 'C'], voce: 'O dado das telas: uma nota por dia, por gasto, por treino, por e-mail, por entrega. Abra, busque e ligue à vontade. Para mudar, use a tela dona (Agenda, Diário, E-mail, Finanças, Treino, Entregas) ou peça ao Claude. Aqui não dá para arrastar, criar pasta nem excluir. O título recolhe e abre a gaveta.', claude: 'Escreve nestas pastas o resultado das skills e das rotinas, no formato que cada tela espera.', como: 'as pastas `diario`, `hoje`, `agenda`, `email`, `financas`, `habitos`, `treino` e `entregas`' },
  lixeira: { sel: naEsq('lixeira'), titulo: 'Lixeira', tipo: ['A'], voce: 'Aparece no fim de Notas depois que você exclui algo. Clique para ver o que saiu (uma nota ou uma pasta inteira, com a hora) e **Restaurar**: volta para o mesmo lugar. Logo depois de excluir, o aviso também traz "Desfazer".', claude: NADA, como: 'no protótipo a lixeira vale enquanto a página estiver aberta' },
  lente: { sel: naEsq('lente'), titulo: 'Filtro por domínio', tipo: ['A'], voce: 'Você clicou numa pílula de domínio (numa nota, numa tabela ou num artefato): a árvore, a busca e a galeria mostram só as notas daquela área da vida. "ver tudo" tira o filtro.', claude: NADA, como: 'o filtro vale só enquanto você está na Memória' },
  painelBusca: { sel: naEsq('painel-busca'), titulo: 'Buscar nas notas', tipo: ['A', 'B'], voce: 'Digite e os resultados aparecem na hora: o nome da nota, o caminho e até três linhas com o trecho marcado. `tag:` e `path:` filtram por tag e por pasta (os dois botões escrevem o filtro para você). Clique num resultado para abrir. Sem resultado, "Perguntar ao Claude" leva a busca para o chat.', claude: 'Só entra se você clicar em "Perguntar ao Claude": o texto `procure na memória: …` vai para o chat flutuante.', como: 'procura no nome e no texto de cada nota, sem diferenciar maiúsculas de minúsculas', experimente: 'Digite `tag:diario treino`.' },
  painelTags: { sel: naEsq('painel-tags'), titulo: 'Todas as tags', tipo: ['A'], voce: 'Vê todas as tags do cofre, da mais usada para a menos usada, com o número de notas. Clique numa para abrir a busca já filtrada por ela.', claude: NADA, como: 'conta as tags da propriedade `tags` e as `#tags` escritas no texto' },
  painelFav: { sel: naEsq('painel-favoritos'), titulo: 'Favoritos', tipo: ['A'], voce: 'Abre as notas que você marcou com a bandeira; ao lado do nome vem a pasta. Para tirar uma, abra a nota e clique na bandeira de novo.', claude: NADA, como: 'no protótipo os favoritos valem enquanto a página estiver aberta' },
  cofrePe: { sel: naEsq('cofre-pe'), titulo: 'O cofre, o grafo e o histórico', tipo: ['A'], voce: 'Vê o nome do cofre e a pasta dele no computador (`~/lifeos`). O **cubo** abre o grafo 3D do cofre inteiro; o **relógio** abre o histórico de tudo o que mudou.', claude: NADA },
  divisor: { sel: dt('divisor'), titulo: 'Largura das colunas', tipo: ['A'], voce: 'Arraste esta borda para alargar ou estreitar a coluna do cofre (de 180 a 520 px). A borda da coluna da direita funciona igual (de 220 a 600 px). Duplo clique volta ao tamanho padrão.', claude: NADA, como: 'as larguras ficam em `localStorage` (`lifeos-mem-larguras`) e valem nas próximas visitas' },
  abas: { sel: dt('abas'), titulo: 'Abas', tipo: ['A'], voce: 'Mantém várias notas (e telas do cofre) abertas. Clique numa aba para voltar a ela; o **×** fecha, e o **botão do meio** do mouse também. Um clique simples numa nota troca o conteúdo da aba atual; **Ctrl+clique** (ou o botão do meio) abre em aba nova. Sem nenhuma aba, aparece o fundo do cofre (`lifeos`).', claude: 'Nada: é navegação.', como: 'as abas valem enquanto a página estiver aberta', experimente: 'Segure Ctrl e clique numa nota da árvore.' },
  abaMais: { sel: dt('aba-mais'), titulo: 'Troca rápida', tipo: ['A'], voce: 'O **+** abre a busca de notas pelo nome e abre a escolhida numa aba nova. **Ctrl+O** abre a mesma busca para trocar a nota da aba atual; **Ctrl+Shift+O**, em aba nova. Use ↑ e ↓ para escolher, Enter para abrir e Ctrl+Enter para abrir em aba nova.', claude: NADA },
  altEsq: { sel: dt('alt-esq'), titulo: 'Esconder o cofre', tipo: ['A'], voce: 'Mostra ou esconde a coluna do cofre, para a nota ganhar espaço. No celular, este botão abre o cofre como uma gaveta por cima da nota.', claude: NADA },
  altDir: { sel: dt('alt-dir'), titulo: 'Esconder os painéis', tipo: ['A'], voce: 'Mostra ou esconde a coluna da direita. Em telas com menos de 1180 px ela começa escondida; no celular, abre como gaveta.', claude: NADA },

  // ---------------------------------------------------------------- o fundo do cofre (nenhuma nota aberta)
  casaBusca: { sel: dt('casa-busca'), titulo: 'Abrir ou buscar', tipo: ['A', 'B'], voce: 'Escreva o nome de uma nota ou uma palavra do texto: aparecem até sete resultados (pelo nome primeiro, depois pelo texto). Enter abre o primeiro; um clique abre qualquer um. A última linha cria uma nota com esse nome. **Nova nota** abre a janela de criar.', claude: 'Nada na busca. Só entra se, em "Nova nota", você escolher "Pedir ao Claude".', como: 'este é o fundo do cofre: aparece quando nenhuma aba está aberta' },
  casaEspera: { sel: dt('casa-espera'), titulo: 'O que espera você', tipo: ['A', 'C'], voce: 'Vê quantas capturas estão na caixa de entrada e quantas propostas a triagem tem, e vai direto para cada uma. A linha some quando não há nada esperando.', claude: 'Sugere o destino das capturas e escreve as propostas da triagem.' },
  continuar: { sel: dt('continuar'), titulo: 'Continuar de onde parou', tipo: ['A', 'C'], voce: 'Volta ao que ficou pela metade, em até seis cartões. O primeiro é a nota de Notas que você abriu por último nesta visita; os outros vêm da triagem, com o motivo de cada um. Embaixo, a pasta e quem mexeu por último.', claude: 'Na triagem, escolhe as notas que ficaram pela metade e escreve o motivo.', como: 'no protótipo a lista da triagem é fixa; no produto, sai da rotina de domingo às 18:00' },
  rever: { sel: dt('rever'), titulo: 'Para rever hoje', tipo: ['A', 'C'], voce: 'Relê as notas antigas que voltaram hoje; cada uma vem com o motivo. Só entram notas da gaveta Notas. Quando você revê todas, a lista dá lugar a um aviso de que está tudo revisto.', claude: 'Na triagem, escolhe o que volta: o que você escreveu há um ano, o que tem a ver com o seu dia, o que anda esquecido e o que se repetiu ontem.', como: 'no protótipo a lista é fixa; no produto, a rotina cruza as datas e as ligações das notas com a agenda e as tarefas do dia' },
  reverItem: { sel: dt('rever-item'), titulo: 'Abrir, Revi e Adiar', tipo: ['A'], voce: '**Abrir** leva à nota (passe o mouse no nome para ver a prévia). **Revi** tira da lista e grava a data de hoje na propriedade `revista` da nota. **Adiar** tira da lista sem marcar: ela volta outro dia.', claude: NADA },
  gavetas: { sel: dt('gavetas'), titulo: 'As três gavetas', tipo: ['A', 'C'], voce: 'Entende onde cada coisa mora, uma gaveta abaixo da outra: **Notas** (a sua parte, com a caixa de entrada e as ideias), **Artefatos** (o que já está pronto para mostrar) e **Registros** (o dado da Agenda, do Diário, do E-mail e dos apps). Cada uma traz as pastas (clique para abrir), quantas notas tem e a última alteração.', claude: 'Sugere para onde vai cada captura e mantém os registros em dia. A faísca marca a alteração feita por ele.', como: 'cada gaveta é um conjunto de pastas em `~/lifeos`' },
  sabe: { sel: dt('readme'), titulo: 'O que o Claude sabe sobre você', tipo: ['A', 'B'], voce: 'Clique para abrir e ler as regras gerais: o `CLAUDE.md` da raiz. "editar" abre o arquivo como nota; mude no modo Edição.', claude: 'Lê este arquivo antes de qualquer trabalho e acrescenta uma linha quando aprende algo com as suas correções.', como: 'o Claude Code carrega o `CLAUDE.md` da raiz e o da pasta em que está trabalhando' },
  casaPe: { sel: dt('casa-pe'), titulo: 'O tamanho do cofre', tipo: ['A'], voce: 'Vê quantas notas e pastas existem, quanto texto isso ocupa no computador e quantas alterações houve em 7 dias.', claude: 'Nada: são contagens.' },

  // ---------------------------------------------------------------- uma nota
  caminhoNota: { sel: dt('barra'), titulo: 'Barra de caminho', tipo: ['A'], voce: 'Mostra onde a nota está: `lifeos / pasta / nota`. Clique em qualquer parte para subir até a pasta ou voltar ao fundo do cofre. À direita ficam as ações da nota.', claude: 'Nada: é navegação.' },
  modo: { sel: dt('modo'), titulo: 'Leitura ⇄ Edição', tipo: ['A'], voce: 'O **livro** é a leitura. O **lápis** abre a edição: o arquivo inteiro, com as propriedades entre `---` no topo e o markdown embaixo. **Ctrl+E** alterna (e salva, se você estiver editando); **Ctrl+S** salva; Tab recua dois espaços.', claude: NADA, como: 'ao salvar, o que mudou entra no histórico como seu', experimente: 'Clique no lápis, mude uma linha e salve.' },
  salvar: { sel: dt('salvar'), titulo: 'Salvar ou cancelar', tipo: ['A'], voce: 'Você está editando. **Salvar** (ou Ctrl+S, ou Ctrl+E) grava e registra a alteração no histórico como sua. **Cancelar** volta à leitura sem gravar.', claude: NADA, como: 'numa nota de app, o LifeOS avisa se uma propriedade sumiu ou mudou de tipo' },
  editor: { sel: dt('editor'), titulo: 'A fonte da nota', tipo: ['A'], voce: 'Edita o arquivo como texto. O bloco entre `---` são as propriedades, uma por linha (`nome: valor`): `[a, b]` é lista, `"[[nota]]"` é link, `true` ou `false` é caixa, um número é número e `AAAA-MM-DD` é data. Embaixo vai o markdown: `[[nota]]`, `![[nota]]`, `#tag`, `- [ ]`, `> [!note]`.', claude: NADA, como: 'se você apagar o bloco `---` inteiro, a nota fica sem propriedades' },
  abrirNo: { sel: dt('abrir-no'), titulo: 'Abrir na tela dona', tipo: ['A'], voce: 'Esta nota é o dado de uma tela (Agenda, Diário, E-mail, Finanças, Treino ou Entregas). O botão leva para lá, que é onde se muda. Nas notas comuns, no lugar dele fica o botão Leitura ⇄ Edição.', claude: NADA },
  fav: { sel: dt('fav'), titulo: 'Favoritar', tipo: ['A'], voce: 'A bandeira põe a nota nos favoritos, ou tira. As favoritas ficam no painel **Favoritos** do cofre.', claude: NADA },
  pedir: { sel: dt('pedir'), titulo: 'Pedir ao Claude', tipo: ['B'], voce: 'Abre o menu de pedidos sobre esta nota: **Resumir**, **Atualizar**, **Preencher propriedades**, **Ligar com outras notas**, **Transformar em artefato** (abre a janela do artefato) e **Outro pedido…** (escreve no chat).', claude: 'Lê a nota, faz o que foi pedido e grava. O resultado chega em **Entregas**; você é levado para a entrega na hora.', como: 'cada item vira uma execução do Claude Code com o caminho da nota' },
  mais: { sel: dt('mais'), titulo: 'Mais (⋯)', tipo: ['A'], voce: 'Copia o caminho da nota no computador, abre o **histórico** só dela, mostra a nota **no grafo** e abre outra nota em aba nova (Ctrl+O). Numa nota de app aparece também **Editar o arquivo mesmo assim**.', claude: NADA, como: 'ao salvar uma nota de app editada à mão, o LifeOS confere se alguma propriedade sumiu ou mudou de tipo e avisa' },
  dono: { sel: dt('dono'), titulo: 'Nota de uma tela', tipo: ['A', 'B', 'C'], voce: 'Lê, busca, liga e favorita à vontade; as propriedades e as caixas de marcar ficam travadas. Para mudar, use a tela dona (o botão ao lado) ou **Pedir ao Claude**. Se precisar mesmo, ⋯ → "Editar o arquivo mesmo assim".', claude: 'Mantém estas notas pelas skills e rotinas, e muda quando você pede: ele conhece o formato que a tela espera.' },
  props: { sel: `.mem-folha:not(.art-pag) > ${dt('props')}`, titulo: 'Propriedades', tipo: ['A', 'C'], voce: 'Clique no título para recolher. Cada linha é um campo: texto, número e data editam no lugar (Enter confirma); lista ganha itens com Enter e perde no **×**; caixa marca; link abre a nota (o lápis troca). `estagio` e `dominio` abrem um menu. O **×** da linha remove; **Adicionar propriedade** pede nome e tipo. Numa nota de app, tudo isso fica travado.', claude: 'Preenche as propriedades ao escrever a nota. É por elas que um app sabe o que mostrar.', como: 'o frontmatter: um bloco YAML entre `---` no topo do arquivo; cada mudança sua entra no histórico', experimente: 'Mude um valor e veja a alteração em "Histórico desta nota".' },
  corpo: { sel: dt('corpo'), titulo: 'O corpo da nota', tipo: ['A', 'C'], voce: 'Lê o texto. As `[[ligações]]` abrem outra nota (passe o mouse para ver a prévia; Ctrl+clique abre em aba nova); as tracejadas apontam para notas que ainda não existem. As `#tags` abrem a busca. As caixas `- [ ]` marcam de verdade e entram no histórico. `![[nota]]` mostra outra nota, ou um artefato rodando, aqui dentro.', claude: 'Escreve o texto e põe as ligações quando uma nota cita outra.', como: 'markdown, com negrito, itálico, `[[nota]]`, `![[nota]]`, `#tag`, `- [ ]`, `> [!note]`, tabelas e código' },
  csv: { sel: dt('csv'), titulo: 'Tabela de dados (CSV)', tipo: ['A', 'C'], voce: 'Lê o arquivo como tabela, com as linhas numeradas. Aqui é só leitura: um CSV não tem modo de edição nem propriedades.', claude: 'Uma skill acrescenta linhas; os apps e o Claude leem daqui.' },
  paineis: { sel: naDir('paineis'), titulo: 'Os painéis da nota', tipo: ['A'], voce: 'A coluna da direita mostra o que cerca a nota. Cada seção recolhe e abre com um clique no título. O botão de camadas, no fim das abas, esconde a coluna inteira; a borda dela arrasta para mudar a largura.', claude: NADA },
  local: { sel: naDir('local'), titulo: 'Grafo local', tipo: ['A'], voce: 'Vê em 3D esta nota no centro e as vizinhas em volta, cada uma com o nome. Arraste para girar; clique numa vizinha para abrir. "ver no grafo do cofre" abre o grafo inteiro com esta nota em foco.', claude: 'Nada: é uma visualização das ligações que já existem.' },
  secBacklinks: { sel: naDir('sec-backlinks'), titulo: 'Backlinks: quem aponta para cá', tipo: ['A', 'C'], voce: 'Vê as notas que apontam para esta, com a linha em que a ligação aparece. Clique para abrir; passe o mouse para a prévia.', claude: 'Quando ele escreve uma nota que cita esta, ela aparece aqui sozinha.', como: 'conta `[[esta nota]]` no texto e nas propriedades do tipo link das outras notas' },
  secMencoes: { sel: naDir('sec-mencoes'), titulo: 'Menções não ligadas', tipo: ['A'], voce: 'Vê as notas que citam o nome desta (ou um apelido da propriedade `aliases`) sem `[[ ]]`. **Ligar** transforma a citação em ligação na outra nota. Esta seção começa recolhida.', claude: NADA, como: 'a outra nota é alterada e a mudança entra no histórico como sua' },
  secRelacionadas: { sel: naDir('sec-relacionadas'), titulo: 'Relacionadas sem ligação', tipo: ['A'], voce: 'Vê até três notas que dividem tags com esta e ainda não estão ligadas. **Ligar** escreve a ligação nesta nota, numa linha "Ver também".', claude: NADA, como: 'compara as tags das notas, sem contar as genéricas (a da pasta, `ideia`, `lista`…)' },
  secSaida: { sel: naDir('sec-saida'), titulo: 'Links de saída', tipo: ['A'], voce: 'Vê para onde esta nota aponta. As que ainda não existem vêm marcadas "não existe": clique para criar.', claude: NADA },
  secTags: { sel: naDir('sec-tags'), titulo: 'Tags da nota', tipo: ['A'], voce: 'Vê as tags da nota: as da propriedade `tags` e as `#tags` do texto. Clique numa para buscar todas as notas com ela.', claude: NADA },
  secSumario: { sel: naDir('sec-sumario'), titulo: 'Sumário', tipo: ['A'], voce: 'Pula para uma seção da nota: os títulos de nível 2 e 3.', claude: NADA },
  secHist: { sel: naDir('sec-hist'), titulo: 'Histórico desta nota', tipo: ['A', 'C'], voce: 'Vê as cinco últimas alterações da nota e quem fez cada uma. Clique numa para abrir o diff: verde entrou, vermelho saiu. "ver todo o histórico" abre o histórico filtrado por esta nota.', claude: 'Aparece com a skill ou a rotina que escreveu, e um link para a entrega.', experimente: 'Abra uma alteração para ver o que mudou.' },

  // ---------------------------------------------------------------- a nota do dia
  diaNav: { sel: dt('dia-nav'), titulo: 'De um dia para o outro', tipo: ['A'], voce: 'Anda para o dia anterior ou o seguinte (apagado quando não há nota naquele dia), volta para hoje e abre a mesma nota na aba Diário. Com a reflexão de hoje em aberto, o botão vira "Responder no Diário".', claude: 'Nada: é navegação.' },
  diaDica: { sel: dt('dia-dica'), titulo: 'Uma nota só para o dia', tipo: ['A', 'C'], voce: 'Lê a regra: esta é a nota do dia e a entrada do diário, numa só. Aqui ela é só leitura; escreve-se na aba Diário.', claude: 'Mantém a parte "O dia" sozinho. A reflexão e as anotações são suas.' },
  corpoDia: { sel: dt('corpo-dia'), titulo: 'A nota do dia é a entrada do diário', tipo: ['A', 'C'], voce: 'Lê o dia num lugar só: a **Reflexão** (a pergunta do dia e o que você escreveu), **O dia** (o que você capturou, as entregas que chegaram, o que foi feito) e as suas **Anotações**. As ligações abrem as capturas e as entregas.', claude: 'Faz a pergunta e mantém "O dia" sozinho: uma entrega nova aparece aqui na hora. As respostas e as anotações são suas.', como: 'o texto é montado na hora; a mesma nota aparece na aba Diário, que é a tela boa de escrever e reler' },
  anotar: { sel: dt('anotar'), titulo: 'Anotações do dia', tipo: ['A'], voce: 'Escreve o que quiser sobre o dia e guarda na nota: fica em Anotações, aqui e na aba Diário.', claude: 'Não mexe nesta parte. Na triagem, pode propor que uma anotação vire nota.' },
  secCal: { sel: naDir('sec-cal'), titulo: 'Calendário', tipo: ['A'], voce: 'Vê o mês da nota aberta. Os dias com nota são clicáveis; o dia aberto fica preenchido e hoje fica contornado.', claude: NADA },

  // ---------------------------------------------------------------- uma pasta (as notas como tabela)
  barraPasta: { sel: dt('barra-pasta'), titulo: 'Barra de caminho', tipo: ['A'], voce: 'Mostra onde você está no cofre. Clique em `lifeos` para voltar ao fundo, ou numa pasta do caminho para subir até ela. No fundo do cofre o caminho é só `lifeos`.', claude: 'Nada: é navegação.' },
  abrirApp: { sel: dt('abrir-app'), titulo: 'Abrir o app da pasta', tipo: ['A'], voce: 'Esta pasta é o dado de uma tela. O botão abre a tela que mostra estas mesmas notas do jeito feito para o assunto.', claude: NADA },
  novaAqui: { sel: dt('nova-aqui'), titulo: 'Nova nota aqui', tipo: ['A', 'B'], voce: 'Abre "Nova nota" já com esta pasta escolhida (numa pasta de Registros, a nota começa em `entrada`): crie em branco, ou escreva o que guardar e peça ao Claude.', claude: 'Se você pedir, escreve a nota, escolhe as propriedades e liga com as outras. O resultado chega em Entregas.' },
  pastaCab: { sel: dt('pasta-cab'), titulo: 'A pasta', tipo: ['A'], voce: 'Vê o ícone, o nome, o que a pasta guarda e quantos arquivos e subpastas ela tem.', claude: NADA },
  appDica: { sel: dt('app-dica'), titulo: 'A tela desta pasta', tipo: ['A'], voce: 'Abre a tela (uma aba do LifeOS ou um app) que mostra estas mesmas notas: cada linha da tabela abaixo é uma nota, cada coluna é uma propriedade.', claude: NADA },
  tabela: { sel: dt('tabela'), titulo: 'A pasta como tabela', tipo: ['A'], voce: 'Vê as notas da pasta em linhas e as propriedades em colunas; as subpastas vêm primeiro. Clique no título de uma coluna para ordenar por ela (de novo, inverte). Clique numa nota para abrir (Ctrl+clique: aba nova).', claude: 'Nada: é uma vista. Um app é esta mesma tabela, mostrada de um jeito feito para o assunto.', experimente: 'Clique no título de uma coluna para ordenar por ela.' },
  tabelaFiltro: { sel: dt('tabela-filtro'), titulo: 'Filtrar a tabela', tipo: ['A'], voce: 'Digite para ficar só com as notas que têm esse texto no nome ou em alguma propriedade.', claude: NADA },
  virarGraf: { sel: dt('virar-graf'), titulo: 'Virar gráfico', tipo: ['B'], voce: 'Escolha uma coluna de número: ela vira um gráfico de barras, um artefato feito das notas desta pasta. Você é levado para a entrega.', claude: 'Monta o artefato e avisa em Entregas. Ele nasce vivo: muda quando as notas mudarem.', como: 'uma execução da skill `/artefato`' },
  tabelaCols: { sel: dt('tabela-cols'), titulo: 'Propriedades na tabela', tipo: ['A'], voce: 'Escolhe quais propriedades viram coluna. De início aparecem até cinco, as mais comuns da pasta; o número no botão é quantas estão à mostra.', claude: NADA },
  readme: { sel: dt('readme'), titulo: 'CLAUDE.md: as regras da pasta', tipo: ['A', 'B'], voce: 'Lê as regras que o Claude segue nesta pasta. Para mudar uma, clique em `CLAUDE.md`, abra o arquivo e edite.', claude: 'Lê este arquivo antes de trabalhar na área e acrescenta uma linha quando aprende algo com as suas correções.', como: 'o Claude Code carrega o `CLAUDE.md` da raiz e o da pasta em que está trabalhando' },
  naoExiste: { sel: dt('nao-existe'), titulo: 'Nota que ainda não existe', tipo: ['A'], voce: 'Você chegou por uma ligação para uma nota que ninguém escreveu. **Criar esta nota** a cria com esse nome e abre em edição; "Voltar ao cofre" desiste.', claude: NADA },
  secSobre: { sel: naDir('sec-sobre'), titulo: 'Sobre o cofre ou a pasta', tipo: ['A'], voce: 'Lê o que é este lugar e vê, na barra de duas cores, quanto das alterações dos últimos 7 dias foi do Claude e quanto foi seu.', claude: 'Nada: são contagens.' },
  secAtivas: { sel: naDir('sec-ativas'), titulo: 'Pastas mais ativas', tipo: ['A'], voce: 'Vê as cinco pastas que mais mudaram em 7 dias e abre qualquer uma.', claude: 'Nada: são contagens.' },
  secRecentes: { sel: naDir('sec-recentes'), titulo: 'Últimas alterações', tipo: ['A', 'C'], voce: 'Vê as seis alterações mais recentes dos últimos 7 dias e abre a nota de cada uma.', claude: 'O que ele escreve aparece aqui com o nome dele.' },

  // ---------------------------------------------------------------- caixa de entrada
  captura: { sel: dt('captura'), titulo: 'Capturar', tipo: ['A', 'C'], voce: 'Escreve qualquer coisa e dá Enter (ou clica em Capturar), sem escolher pasta nem formato. Um endereço `http…` entra como link. A tecla `c`, em qualquer tela, abre a mesma captura. No produto também chega pelo celular (texto, áudio, foto) e pelo navegador.', claude: 'Sugere na hora para onde a captura vai. No produto, transcreve o áudio e descreve a foto.', como: 'cada captura vira uma nota em `entrada/`, com `estagio: rabisco`', experimente: 'Escreva "Comprar pilhas para o controle" e dê Enter.' },
  entVer: { sel: dt('ent-ver'), titulo: 'Esperando destino ou Triadas', tipo: ['A'], voce: 'Alterna entre o que ainda espera destino e o que já foi triado, com o destino que cada captura teve. O número é quantas há de cada lado.', claude: NADA },
  triarTudo: { sel: dt('triar-tudo'), titulo: 'Triar tudo com as sugestões', tipo: ['B'], voce: 'Um clique manda o Claude aplicar a sugestão dele em todas as capturas que esperam. Você é levado para a entrega.', claude: 'Lê a caixa, decide o destino de cada captura, guarda no lugar certo e entrega a lista do que foi para onde.', como: 'a skill `/triar-entrada` (modelo Haiku), em três etapas' },
  entradaLista: { sel: dt('entrada'), titulo: 'As capturas', tipo: ['A', 'C'], voce: 'Vê cada captura com o formato (texto, link, áudio, foto), de onde veio e há quanto tempo. Clique no texto para abrir a nota da captura. Sem nada esperando, a caixa mostra "Caixa vazia".', claude: 'Escreve, embaixo de cada uma, a sugestão de destino e o porquê.' },
  cap: { sel: dt('cap'), titulo: 'Triar uma captura', tipo: ['A', 'C'], voce: '**Aceitar** aplica a sugestão. **Mudar destino** abre o menu: virar tarefa na Agenda, gasto em Finanças, carga em Treino, rabisco em ideias, juntar a uma nota (você escolhe qual) ou descartar. A **lixeira** descarta direto. A captura vai para "Triadas" e continua guardada em `entrada/`.', claude: 'Propõe o destino e diz por quê. Nada sai da caixa sem você.', como: 'aceitar vale na hora, sem passar pelo Claude: o front escreve a tarefa, a linha do registro ou a nota nova', experimente: 'Aceite a primeira sugestão e veja para onde ela foi.' },
  secEntDestinos: { sel: naDir('sec-ent-destinos'), titulo: 'Para onde o Claude sugere', tipo: ['A'], voce: 'Vê quantas das capturas que esperam têm cada destino sugerido: tarefa, registro, rabisco, juntar a uma nota ou descartar.', claude: 'Nada: é a contagem das sugestões dele.' },
  secEntComo: { sel: naDir('sec-ent-como'), titulo: 'Como a caixa funciona', tipo: ['A'], voce: 'Lê a regra: capturar é rápido de propósito, e a captura fica em `entrada/` mesmo depois de triada.', claude: 'Nada: é explicação.' },
  barraVista: { sel: dt('barra-vista'), titulo: 'Barra de caminho', tipo: ['A'], voce: 'Mostra em que tela do cofre você está. `lifeos` volta ao fundo do cofre.', claude: 'Nada: é navegação.' },

  // ---------------------------------------------------------------- triagem
  jardimRodar: { sel: dt('jardim-rodar'), titulo: 'Rodar a triagem agora', tipo: ['B'], voce: 'Manda o Claude reler o cofre agora, sem esperar o domingo. O botão fica "Relendo o cofre…" até ele terminar; as propostas novas aparecem nesta tela.', claude: 'Relê os rabiscos, procura ligações, duplicatas e notas soltas, escolhe o que rever e o que continuar, e escreve as propostas. Não muda nenhuma nota.', como: 'a skill `/triagem` (modelo Sonnet), a mesma que a rotina roda todo domingo às 18:00; o relatório chega em Entregas' },
  jardim: { sel: dt('jardim'), titulo: 'O que espera você', tipo: ['A', 'C'], voce: 'Vê quantas propostas há em cada grupo (ligações, notas novas, duplicatas, soltas) e clica para rolar até ele. À direita, o total que espera você e quantas já foram resolvidas.', claude: 'Relê todas as pastas de Notas todo domingo e escreve as propostas. Ele não muda nenhuma nota, e os Registros ficam de fora.', como: 'a rotina de triagem roda a skill `/triagem`' },
  jLiga: { sel: dt('jardim-liga'), titulo: 'Ligações sugeridas', tipo: ['A', 'C'], voce: 'Lê as duas notas e o motivo. **Aceitar** escreve a ligação na primeira nota, numa linha "Ver também". **Dispensar** some com a proposta sem mudar nada.', claude: 'Aponta duas notas que falam da mesma coisa e não se citam, e explica por quê.', como: 'a ligação é escrita sempre na nota de Notas; um registro só é apontado', experimente: 'Passe o mouse numa das notas para ver a prévia e aceite a ligação.' },
  jNota: { sel: dt('jardim-nota'), titulo: 'Notas permanentes propostas', tipo: ['A', 'C'], voce: 'Lê a nota que o Claude escreveu a partir dos seus rabiscos. **Criar a nota** cria como está; **Ajustar** abre o título e o texto para você mudar antes de criar; **Descartar** dispensa.', claude: 'Transforma um rabisco em uma ideia lapidada, com título que é uma afirmação e as ligações já postas.', como: 'a nota nasce em `ideias/`, com `estagio: permanente` e `nasceu_de` apontando para o rabisco; a captura de origem sai da caixa de entrada' },
  jDup: { sel: dt('jardim-dup'), titulo: 'Duplicatas para juntar', tipo: ['A', 'C'], voce: 'Compara as duas lado a lado: a da esquerda fica; a da direita entra nela e sai. **Juntar** leva o texto da segunda para a primeira, refaz as ligações que apontavam para ela e a tira do cofre. **Manter as duas** dispensa.', claude: 'Acha notas que dizem o mesmo e propõe qual fica.', como: 'a nota que sai não vai para a lixeira: o texto dela passa a morar na outra' },
  jSolta: { sel: dt('jardim-solta'), titulo: 'Notas soltas', tipo: ['A', 'C'], voce: '**Ligar** liga à nota que o Claude sugeriu; **Ligar a outra…** deixa você escolher a nota pelo nome; **Deixar solta** tira da lista. Aparecem no máximo cinco por vez.', claude: 'Lista as notas que ninguém cita e que não citam ninguém, com uma sugestão de ligação.' },
  secJdComo: { sel: naDir('sec-jd-como'), titulo: 'Como a triagem funciona', tipo: ['A', 'C'], voce: 'Lê a regra e abre a rotina (domingo, 18:00), a skill `/triagem` e as regras do Zettelkasten (`ideias/CLAUDE.md`).', claude: 'Roda a triagem toda semana e só propõe: quem aceita, ajusta ou descarta é você.' },
  secJdFeitas: { sel: naDir('sec-jd-feitas'), titulo: 'Já resolvidas', tipo: ['A'], voce: 'Vê as propostas que você aceitou ou dispensou e abre a nota de cada uma.', claude: 'Nada: é a contagem do que você decidiu.' },

  // ---------------------------------------------------------------- perguntar à memória
  pergunta: { sel: dt('pergunta'), titulo: 'A pergunta', tipo: ['B'], voce: 'Escreve a pergunta e dá Enter (ou clica em Perguntar).', claude: 'Procura nas notas, lê as que servem e monta a resposta. Só leitura: nenhuma nota é alterada.', como: 'a pergunta vira uma execução da skill `/perguntar-memoria` (modelo Sonnet), em quatro etapas' },
  exemplos: { sel: dt('exemplos'), titulo: 'Perguntas de exemplo', tipo: ['B'], voce: 'Clique num exemplo para fazer a pergunta sem digitar.', claude: 'Responde do mesmo jeito: lendo as notas e citando cada uma.', experimente: 'Clique no primeiro exemplo.' },
  pergVazio: { sel: dt('perg-vazio'), titulo: 'Antes da primeira pergunta', tipo: ['A'], voce: 'Vê quantas notas o Claude vai ler. Escolha um exemplo acima ou escreva a sua pergunta.', claude: 'Lê as notas do cofre e responde só com o que está nelas.' },
  lendo: { sel: dt('lendo'), titulo: 'O Claude está lendo', tipo: ['B'], voce: 'Acompanha as etapas enquanto a resposta é montada (ou "Na fila", se ele está terminando outra coisa). A resposta aparece aqui sozinha.', claude: 'Entende a pergunta, procura nas notas, lê as que servem e monta a resposta com as citações.' },
  resposta: { sel: dt('resposta'), titulo: 'A resposta, com citação', tipo: ['B'], voce: 'Lê a resposta. Cada afirmação termina com a nota de onde saiu: passe o mouse para ver a prévia ou clique para abrir.', claude: 'Responde só com o que está escrito. Quando as notas não falam do assunto, ele diz isso em vez de completar por conta própria.' },
  respostaPe: { sel: dt('resposta-pe'), titulo: 'Salvar como nota', tipo: ['A'], voce: '**Salvar como nota** guarda a resposta em `ideias/`, como rabisco, já com as ligações, e abre a nota; depois o botão vira "Abrir a nota salva". **Ver como entrega** abre a mesma resposta em Entregas. À direita, de quantas notas ela foi montada e quando.', claude: NADA },
  usadas: { sel: dt('usadas'), titulo: 'Notas usadas', tipo: ['A'], voce: 'Confere de quais notas a resposta veio e abre qualquer uma (passe o mouse para a prévia).', claude: 'Nada: é a lista das fontes.' },
  secPgHist: { sel: naDir('sec-pg-hist'), titulo: 'Perguntas anteriores', tipo: ['A'], voce: 'Volta a uma pergunta já feita e à resposta dela. "virou nota" marca as que você salvou.', claude: NADA },
  secPgComo: { sel: naDir('sec-pg-como'), titulo: 'Como a pergunta funciona', tipo: ['A'], voce: 'Lê a regra: a resposta cita cada nota, e uma boa resposta pode virar nota em `ideias/`.', claude: 'Nada: é explicação.' },

  // ---------------------------------------------------------------- artefatos: a galeria
  artNovo: { sel: dt('art-novo'), titulo: 'Novo artefato', tipo: ['B'], voce: 'Abre a janela: diga o que quer ver, escolha a forma (ou deixe o Claude escolher) e as notas de onde ele sai. Você é levado para a entrega.', claude: 'Lê as notas, escolhe a forma, monta, confere nos dois temas e avisa em Entregas. O artefato nasce vivo e fica só no LifeOS.', como: 'a skill `/artefato` (modelo Sonnet), em cinco etapas' },
  lenteGaleria: { sel: dt('lente-galeria'), titulo: 'Filtro por domínio', tipo: ['A'], voce: 'A galeria está mostrando só os artefatos de uma área da vida. "ver tudo" tira o filtro.', claude: NADA },
  artF: { sel: dt('art-f'), titulo: 'Filtrar por estado', tipo: ['A'], voce: 'Vê **Tudo**, só os **Fixados**, os **Vivos**, os **Retratos** ou os **Compartilhados** (os que têm link ativo ou esperam o seu ok para sair). O número pequeno é quantos há em cada um.', claude: NADA },
  artT: { sel: dt('art-t'), titulo: 'Filtrar pela forma', tipo: ['A'], voce: 'Fica só com uma forma: página, gráfico, calculadora, linha do tempo, 3D ou imagem. Clique de novo na forma, ou na grade, para ver todas.', claude: NADA },
  artGaleria: { sel: dt('art-galeria'), titulo: 'A galeria', tipo: ['A', 'C'], voce: 'Vê cada artefato em miniatura, rodando de verdade. Os fixados vêm primeiro; depois, os mexidos há menos tempo.', claude: 'Faz os artefatos a partir das notas e mantém os vivos em dia: uma skill que roda sempre dá ao dela uma versão nova a cada leitura.', como: 'cada artefato é um arquivo HTML sem nada de fora, com uma nota companheira em `artefatos/`' },
  artCard: { sel: dt('art-card'), titulo: 'Um cartão', tipo: ['A'], voce: 'Clique para abrir o artefato (Ctrl+clique: aba nova). O **alfinete** fixa no topo da galeria. Os selos dizem se é vivo ou retrato (e de quando), a versão, com quem está compartilhado, se espera o seu ok e se uma versão nova está sendo feita.', claude: NADA },
  artNascer: { sel: dt('art-nascer'), titulo: 'Como nasce um artefato', tipo: ['B'], voce: 'Lê os quatro caminhos: pelo chat (o `+` do chat → Artefato) ou por Memória › Artefatos → Novo artefato; de uma nota (Pedir ao Claude → Transformar em artefato); de uma tabela (Virar gráfico, numa pasta); ou de uma skill que mantém o dela.', claude: 'Lê as notas, escolhe a forma, monta e confere nos dois temas. O artefato chega em Entregas.' },
  secArtTipos: { sel: naDir('sec-art-g-tipos'), titulo: 'Por forma', tipo: ['A'], voce: 'Vê quantos artefatos há de cada forma. Clique numa para filtrar a galeria por ela (de novo, tira o filtro).', claude: 'Nada: é contagem.' },
  secArtFora: { sel: naDir('sec-art-g-comp'), titulo: 'Fora do LifeOS', tipo: ['A'], voce: 'Vê quais artefatos têm link ativo e com quem cada um foi compartilhado, e abre qualquer um.', claude: 'Nada: é contagem. Publicar sempre passa por Aprovações.' },
  secArtRegra: { sel: naDir('sec-art-g-regra'), titulo: 'A regra de publicar', tipo: ['A', 'B'], voce: 'Lê a regra: ver, ajustar e congelar é livre; publicar é agir fora do LifeOS.', claude: 'Faz a revisão de privacidade e para em Aprovações. O que sai é sempre um retrato, e você pode revogar o link.' },
  secArtApp: { sel: naDir('sec-art-g-app'), titulo: 'Quando vira app', tipo: ['A'], voce: 'Lê quando vale promover um artefato a app: você abre toda semana e as notas dele se repetem no mesmo formato.', claude: 'Nada aqui. Promover a app fica em Mais (⋯), na página do artefato.' },

  // ---------------------------------------------------------------- artefatos: a página de um
  artCab: { sel: dt('art-cab'), titulo: 'O que é este artefato', tipo: ['A'], voce: 'Lê a forma (página, gráfico…), os selos (vivo ou retrato, a versão, com quem está compartilhado), o domínio, o título e a descrição. O selo "esperando o seu ok" leva a Aprovações.', claude: 'Nada: é leitura.' },
  artPalco: { sel: dt('art-palco'), titulo: 'O artefato', tipo: ['A'], voce: 'Usa o artefato aqui mesmo: passa o mouse nos gráficos, troca gráfico por tabela, mexe nas calculadoras, gira o 3D.', claude: 'Nada enquanto você usa. Um artefato vivo lê as notas de novo toda vez que abre.', como: 'roda numa caixa isolada do navegador: não lê nem muda nada fora dele, e acompanha o tema claro ou escuro' },
  artVersoes: { sel: dt('art-versoes'), titulo: 'Trocar de versão', tipo: ['A'], voce: 'Troca para uma das cinco últimas versões, para comparar. Ao lado vêm a nota e a data da versão que você vê. Numa versão antiga aparece o aviso com "Voltar para a atual".', claude: NADA },
  artCheia: { sel: dt('art-cheia'), titulo: 'Tela cheia', tipo: ['A'], voce: 'Abre o artefato em tela cheia. Esc, ou o mesmo botão, volta.', claude: NADA },
  artVelha: { sel: dt('art-velha'), titulo: 'Versão antiga', tipo: ['A'], voce: 'Você está vendo uma versão anterior. "Voltar para a atual" mostra a última.', claude: NADA },
  artBarra: { sel: dt('art-barra'), titulo: 'Barra de caminho', tipo: ['A'], voce: 'Mostra `lifeos / artefatos / nome`: clique em `artefatos` para voltar à galeria. À direita ficam as ações do artefato.', claude: 'Nada: é navegação.' },
  artAjuste: { sel: dt('art-ajuste'), titulo: 'Pedir ajuste', tipo: ['B'], voce: 'Diga o que mudar. O pedido vira a próxima versão; a atual continua guardada. Enquanto ele trabalha, o botão fica travado e aparece o selo "fazendo a vN".', claude: 'Lê a versão atual, aplica o ajuste, confere nos dois temas e avisa em Entregas.', como: 'a skill `/ajustar-artefato`; no protótipo a versão nova entra na lista, mas o desenho do artefato não muda' },
  artModo: { sel: dt('art-modo'), titulo: 'Congelar ou atualizar', tipo: ['A'], voce: '**Congelar** transforma o vivo em retrato: ele para de acompanhar as notas. **Atualizar** faz o retrato voltar a ser vivo, com as notas de hoje, numa versão nova. Vale na hora.', claude: NADA, como: 'a troca entra no histórico da nota companheira como sua' },
  artPublicar: { sel: dt('art-publicar'), titulo: 'Publicar por link', tipo: ['B'], voce: '**Publicar** pergunta para quem e por quanto tempo (7 dias, 30 dias ou sem prazo). Depois o botão vira "Esperando o seu ok" (leva a Aprovações) e, aprovado, "Compartilhado": copiar o link, ver como sai ou revogar.', claude: 'Faz a revisão de privacidade (tira caminhos de notas, preços e nomes que não são o assunto), gera um retrato e para em **Aprovações** com a prévia exata. Nada sai sem o seu ok.', como: 'publicar é a única ação daqui que sai do LifeOS, por isso sempre exige aprovação; revogar é seu e vale na hora', experimente: 'Num artefato que ainda não saiu, clique em Publicar e leia os três passos antes de confirmar.' },
  artExportar: { sel: dt('art-exportar'), titulo: 'Exportar', tipo: ['A'], voce: 'Baixa um arquivo `.html` que abre em qualquer navegador: **o retrato revisado** (sem as fontes) ou **como está** (com os caminhos das notas, para você).', claude: NADA },
  artMais: { sel: dt('art-mais'), titulo: 'Mais (⋯)', tipo: ['A', 'B'], voce: '**Incorporar numa nota** (o artefato passa a aparecer dentro dela), **Promover a app** (abre "Novo app" já preenchido), **Fixar na galeria**, **Editar a nota companheira** (Ctrl+E), o histórico e a galeria.', claude: 'Só entra em "Promover a app": é ele quem monta o app, se você seguir.' },
  propsArt: { sel: `.art-pag > ${dt('props')}`, titulo: 'Propriedades do artefato', tipo: ['A', 'C'], voce: 'Vê os campos da nota companheira: `formato`, `modo`, `versao`, `feito_por`, `fontes`, `compartilhado`, `dominio`. Dá para editar e acrescentar os seus, como em qualquer nota.', claude: 'Mantém `modo`, `versao`, `compartilhado` e `atualizada` em dia a cada mudança do artefato.' },
  artNota: { sel: dt('art-nota'), titulo: 'A nota companheira', tipo: ['A', 'C'], voce: 'Lê de onde o artefato saiu, as versões, com quem foi compartilhado e as suas anotações. Para escrever em Anotações, use Mais (⋯) → Editar a nota companheira.', claude: 'Mantém esta nota em dia a cada versão, publicação ou revogação.', como: 'uma nota comum em `artefatos/`: aparece no grafo, no histórico e na busca' },
  secArtFontes: { sel: naDir('sec-art-fontes'), titulo: 'Feito de', tipo: ['A'], voce: 'Abre as notas de onde o artefato saiu. Embaixo, a regra do modo: vivo muda junto com elas; retrato, não.', claude: NADA },
  secArtVersoes: { sel: naDir('sec-art-versoes'), titulo: 'Todas as versões', tipo: ['A', 'B'], voce: 'Vê todas as versões, quem fez cada uma (você ou o Claude) e quando. Clique numa para vê-la no palco.', claude: 'Cada ajuste que você pede vira uma versão nova, assinada por ele.' },
  secArtComp: { sel: naDir('sec-art-comp'), titulo: 'Compartilhamento', tipo: ['A'], voce: 'Com link ativo: copia o link e vê com quem, desde quando, qual versão saiu, quantas visitas e a validade; **Ver como sai** mostra a versão pública; **Revogar o link** tira do ar na hora. Sem link: **Ver como sairia**. Embaixo, o histórico das publicações.', claude: 'Nada aqui: revogar é só seu. Publicar é que passa por ele e por Aprovações.' },
  secArtOnde: { sel: naDir('sec-art-onde'), titulo: 'Aparece em', tipo: ['A'], voce: 'Vê as notas que incorporam este artefato com `![[…]]` e abre qualquer uma.', claude: NADA },

  // ---------------------------------------------------------------- grafo 3D
  grafo: { sel: dt('grafo'), titulo: 'Grafo 3D do cofre', tipo: ['A'], voce: 'Arraste para girar (parado, ele gira devagar sozinho). Cada ponto é uma nota, colorida pela pasta; os maiores têm mais ligações; as linhas são as ligações. Passe o mouse para destacar a nota e as vizinhas e ver o nome; clique para abrir a nota.', claude: 'Nada: é uma visualização do que já está escrito.', como: 'as linhas saem das `[[ligações]]` do texto e das propriedades do tipo link' },
  ajustes: { sel: dt('ajustes'), titulo: 'Ajustes do grafo', tipo: ['A'], voce: 'O título recolhe o painel. **Filtros:** pelo nome, por tag, com ou sem as ligações de pasta (cada nota ao `CLAUDE.md` da pasta) e com ou sem as notas órfãs. **Cores:** por pasta ou por estágio (rabisco, leitura, permanente). **Exibição:** o tamanho dos nós. Embaixo, quantas notas e ligações estão à mostra.', claude: 'Nada: são filtros.', experimente: 'Desmarque "Ligações de pasta" para ver só as ligações escritas no texto.' },
  legenda: { sel: dt('legenda'), titulo: 'Legenda', tipo: ['A'], voce: 'Vê a cor de cada pasta (ou de cada estágio). Clique numa para esconder ou mostrar as notas dela.', claude: NADA },
  noGrafo: { sel: naDir('no-grafo'), titulo: 'A nota em foco', tipo: ['A'], voce: 'Vê a nota sob o ponteiro: o caminho, a última alteração e as ligações dela (até sete). Clique numa ligação para girar o grafo até lá e fixar o foco; clique no nome para abrir a nota.', claude: 'Nada: é leitura.' },
  barraGrafo: { sel: dt('barra-pasta'), titulo: 'Barra de caminho', tipo: ['A'], voce: '`lifeos` volta ao fundo do cofre. À direita, o lembrete: arraste para girar, clique numa nota para abrir.', claude: 'Nada: é navegação.' },

  // ---------------------------------------------------------------- histórico
  historico: { sel: dt('historico'), titulo: 'Histórico', tipo: ['A', 'C'], voce: 'Vê cada alteração da memória, agrupada por dia, da mais nova para a mais antiga.', claude: 'Cada vez que ele grava na memória, a alteração entra aqui com a skill ou a rotina e um link para a entrega.', como: '`git log` e `git diff` da pasta do LifeOS' },
  commit: { sel: dt('commit'), titulo: 'Uma alteração', tipo: ['A', 'C'], voce: 'Lê a mensagem, quem fez (você, ou o Claude e por qual skill), há quanto tempo, quantas linhas entraram (+) e saíram (−) e o código. Clique na mensagem ou na seta para ver o diff de cada arquivo: verde entrou, vermelho saiu. O nome do arquivo abre a nota; "ver a entrega" abre o resultado que escreveu aquilo.', claude: 'Assina o que escreveu com o nome da skill ou da rotina.', experimente: 'Clique na primeira alteração para abrir o diff.' },
  filtroHist: { sel: dt('filtro'), titulo: 'De quem é o histórico', tipo: ['A'], voce: 'O caminho mostra o que você está vendo: o cofre todo, uma pasta ou uma nota. Num histórico filtrado, clique numa parte do caminho para ver o daquela pasta.', claude: 'Nada: é navegação.' },
  tirarFiltro: { sel: dt('tirar-filtro'), titulo: 'Tirar filtro', tipo: ['A'], voce: 'Você está vendo o histórico de uma nota ou de uma pasta. "tirar filtro" volta ao histórico do cofre inteiro.', claude: NADA },
  quem: { sel: dt('quem'), titulo: 'Tudo, Claude ou Você', tipo: ['A'], voce: 'Filtra as alterações por quem fez. O que você muda pelo app (uma propriedade, uma caixa marcada, uma edição, mover, excluir) entra como seu.', claude: 'Nada: é um filtro.' },
};
// a barra de status muda de texto conforme a tela: uma região por tour, sempre no mesmo lugar
R.invalida = { sel: dt('invalida'), titulo: 'Propriedades que não batem com o tipo', tipo: ['A'], voce: 'Aparece quando o frontmatter da nota não passa nas regras do tipo dela (o `tipo:`), com o motivo de cada campo. A nota abre e funciona normalmente; ela só fica na lista "Para rever" do fundo do cofre até você corrigir no modo Edição.', claude: 'Nada: quem confere é a ponte, ao gravar e ao indexar. Se ele escreveu errado, peça para corrigir.', como: 'o schema do tipo (`ponte/src/contrato/notas.ts`); a lista sai de `GET /api/para-rever` e da árvore (`valida: false`)' };
// com a ponte, o tour descreve o mecanismo de verdade: o arquivo no cofre, a rota da ponte, a skill
const REAIS = {
  arvore: { claude: 'As notas que ele escreve (e as que mudam fora do app, num editor ou num `git pull`) aparecem aqui sozinhas.', como: 'a árvore é o índice da ponte (`GET /api/arvore`, a fatia `notas` do estado); as mudanças chegam pelo SSE (`/api/eventos`); arrastar é `POST /api/mover`, que reescreve as `[[ligações]]` das outras notas num commit só' },
  arvoreAcoes: { como: 'criar em branco é `POST /api/nota` (o arquivo, as propriedades `tipo`, `tags`, `criada`); nova pasta é `POST /api/pasta`, com o `CLAUDE.md` dentro' },
  lixeira: { como: 'excluir é `POST /api/excluir`: o item vai para `.lixeira/` do cofre (nada se apaga de verdade); restaurar é `POST /api/restaurar`, de volta ao mesmo caminho' },
  painelBusca: { como: 'a busca do índice da ponte (`GET /api/busca`, FTS5 no título, nas propriedades e no texto, sem acento e sem maiúscula), com `tag:`, `path:` e o filtro de domínio' },
  painelFav: { como: 'os favoritos ficam em `.lifeos/preferencias.json` do cofre (`POST /api/favoritos`): valem em qualquer navegador' },
  casaBusca: { como: 'o nome vem da árvore; o texto, da busca do índice (`GET /api/busca`)' },
  continuar: { como: 'as propostas `continuar` que a skill `/triagem` grava com `mcp__lifeos__propor` (`GET /api/triagem`)' },
  rever: { voce: 'Relê as notas que a triagem escolheu para hoje, cada uma com o motivo, e as notas cujas propriedades não batem com o tipo (com o motivo do erro). Quando não sobra nada, a lista dá lugar a um aviso de que está tudo revisto.', como: 'as propostas `rever` da triagem (`mcp__lifeos__propor`) e as notas inválidas do índice (`valida: false`)' },
  reverItem: { como: '**Revi** aceita a proposta (`POST /api/triagem/:id`) e grava `revista` na nota (`PUT /api/nota`); **Adiar** recusa a proposta' },
  sabe: { como: 'o `CLAUDE.md` da raiz do cofre, que o Claude Code carrega em toda execução; editar grava o arquivo (`PUT /api/nota/fonte`) e ele não pode ser excluído nem movido' },
  salvar: { como: '`PUT /api/nota/fonte`: a ponte lê o frontmatter, confere o tipo e grava; se o YAML não se lê, nada é salvo e o texto fica aqui; as suas mudanças entram num commit depois de 30 s sem mexer' },
  editor: { voce: 'Edita o arquivo de verdade, como texto. O bloco entre `---` são as propriedades, em YAML: `nome: valor`, listas com `- item` ou `[a, b]`, link como `"[[pasta/nota.md]]"`, `true`/`false`, números e datas `AAAA-MM-DD`. Embaixo vai o markdown: `[[nota]]`, `![[nota]]`, `#tag`, `- [ ]`, `> [!note]`.', como: '`GET /api/nota/fonte` traz o arquivo; se ele mudar fora do app enquanto você edita, salvar avisa do conflito em vez de sobrescrever' },
  fav: { como: '`POST /api/favoritos` (em `.lifeos/preferencias.json`)' },
  mais: { como: '"Editar o arquivo mesmo assim" grava com `mesmoAssim` (a ponte só aceita assim numa nota de app); ao salvar, o LifeOS confere se alguma propriedade sumiu ou mudou de tipo' },
  props: { como: 'o frontmatter do arquivo; cada mudança vai na hora para `PUT /api/nota` (se a ponte recusar, a nota volta ao que era e sai o aviso)' },
  corpo: { como: 'o corpo chega da ponte quando a nota abre (`GET /api/nota`); marcar uma caixa grava a linha no arquivo (`PUT /api/nota`)' },
  secBacklinks: { como: 'as ligações de volta do índice (`GET /api/ligacoes`), no texto e nas propriedades do tipo link' },
  secMencoes: { como: 'a busca do índice pelos apelidos (`aliases`); **Ligar** grava a outra nota (`PUT /api/nota`), como sua' },
  secHist: { como: '`git log` do arquivo (`GET /api/historico?c=`) e o diff de cada commit (`GET /api/historico/:commit`); a execução do Claude que escreveu vem no trailer `LifeOS-Execucao`' },
  captura: { claude: 'A skill `/triar-entrada` (pela rotina ou por "Triar agora") sugere o destino de cada captura, com o porquê.', como: '`POST /api/captura` grava `entrada/AAAA-MM-DD-HHMMSS-<slug>.md` com `tipo: captura`, `estagio: rabisco` e `triada: false`' },
  triarTudo: { voce: '**Triar agora** pede ao Claude as sugestões das capturas que ainda não têm (nada muda sem você aceitar); o botão fica "Lendo a caixa…" enquanto ele trabalha. **Triar tudo com as sugestões** manda o Claude aplicar a sugestão em todas e leva você para a entrega.', como: 'a skill `/triar-entrada` (modelo Haiku): as sugestões são propostas `destino` (`mcp__lifeos__propor`); aplicar grava as tarefas por `mcp__lifeos__tarefas_criar`' },
  cap: { como: 'aceitar é tipo A, sem o Claude: `POST /api/entrada/:id/destino` cria a tarefa, a linha do registro, o rabisco em `ideias/` ou junta à nota, e marca a captura `triada: true`' },
  jardimRodar: { como: 'a skill `/triagem` (modelo Sonnet), a mesma da rotina de domingo às 18:00; as propostas chegam por `mcp__lifeos__propor` e aparecem aqui pelo SSE' },
  jardim: { como: 'as propostas pendentes da ponte (`GET /api/triagem`); aceitar, ajustar ou dispensar é `POST /api/triagem/:id` (tipo A), que escreve nas notas como você' },
  pergunta: { como: 'a pergunta vira uma execução da skill `/perguntar-memoria` (modelo Sonnet, `POST /api/execucoes`); a resposta é a entrega dela' },
  respostaPe: { como: 'salvar é `POST /api/nota` em `ideias/`, com `tipo: resposta`, `estagio: rabisco` e `notas_usadas`' },
  grafo: { como: 'os nós e as ligações vêm do índice da ponte (`GET /api/grafo`): as `[[ligações]]` do texto e as propriedades do tipo link' },
  historico: { como: '`git log` do cofre (`GET /api/historico`): um commit por execução do Claude e os seus agrupados (um a cada 30 s de silêncio, "você: …")' },
};
if (ponte.ligada) for (const [k, v] of Object.entries(REAIS)) if (R[k]) Object.assign(R[k], v);
const st = (voce) => ({ sel: dt('status'), titulo: 'Barra de status', tipo: ['A'], voce, claude: 'Nada: são contagens.' });
const CASCA = [R.faixa, R.atalhos, R.arvoreAcoes, R.arvore, R.gavNotas, R.gavArtefatos, R.gavRegistros, R.lixeira, R.lente, R.painelBusca, R.painelTags, R.painelFav, R.cofrePe, R.divisor, R.abas, R.abaMais, R.altEsq, R.altDir];
const NOTA = [R.caminhoNota, R.modo, R.salvar, R.editor, R.abrirNo, R.fav, R.pedir, R.mais, R.diaNav, R.diaDica, R.dono, R.invalida, R.props, R.corpo, R.corpoDia, R.anotar, R.csv, R.paineis, R.secCal, R.local, R.secBacklinks, R.secMencoes, R.secRelacionadas, R.secSaida, R.secTags, R.secSumario, R.secHist];
const PASTA = [R.barraPasta, R.abrirApp, R.novaAqui, R.pastaCab, R.appDica, R.tabela, R.tabelaFiltro, R.virarGraf, R.tabelaCols, R.readme, R.naoExiste, R.secSobre, R.secAtivas, R.secRecentes];
const ST_NOTA = st('Numa nota: quantas notas apontam para ela (backlinks), as palavras, os caracteres e quem alterou por último (ou "editando"). Num CSV: o número de linhas. Numa pasta: quantas notas há nela e o caminho no computador.');

const tour = {
  nome: 'Memória',
  resumo: 'O Second Brain, no molde do Obsidian: tudo o que o LifeOS sabe sobre a sua vida, em notas de texto no seu computador. Este é o fundo do cofre, o que aparece quando nenhuma aba está aberta: a busca, o que continuar, o que rever hoje e as três gavetas (Notas, Artefatos e Registros).',
  regioes: [R.casaBusca, R.casaEspera, R.continuar, R.rever, R.reverItem, R.gavetas, R.sabe, R.casaPe, R.barraPasta, R.secSobre, R.secAtivas, R.secRecentes, st('Vê quantas notas o cofre tem e o caminho dele no computador.'), ...CASCA],
};
// uma nota, uma pasta (as notas como tabela) ou uma nota que ainda não existe: o que não estiver na tela é pulado
const tourNota = {
  nome: 'Notas e pastas',
  resumo: 'Uma nota tem propriedades (os campos que os apps e o Claude usam), o texto e as ligações com outras notas. Uma pasta abre como tabela: as notas nas linhas, as propriedades nas colunas. As notas de Registros são de uma tela (Agenda, Diário, E-mail, Finanças, Treino, Entregas): aqui, só leitura.',
  regioes: [...NOTA, ...PASTA, ST_NOTA, ...CASCA],
};
const tourDia = { nome: 'Nota do dia', resumo: 'Uma nota por dia, e só uma: ela é a entrada do diário e o ponto de encontro do dia. Tem a reflexão (perguntas e respostas), o que aconteceu (capturas, entregas, o que foi feito) e as suas anotações. Humor, sono e treino são propriedades. É a mesma nota que a aba Diário mostra, e é lá que se escreve.',
  regioes: [...NOTA, ...PASTA, ST_NOTA, ...CASCA] };
const tourEntrada = { nome: 'Caixa de entrada', resumo: 'O lugar único para jogar qualquer coisa sem pensar onde vai: uma frase, um link, um áudio, uma foto. O Claude sugere o destino de cada captura e você decide, uma a uma ou todas de uma vez.',
  regioes: [R.captura, R.entVer, R.triarTudo, R.entradaLista, R.cap, R.secEntDestinos, R.secEntComo, R.barraVista, st('Vê quantas capturas esperam destino, quantas já foram triadas e a pasta onde elas ficam (`~/lifeos/entrada`).'), ...CASCA] };
const tourJardim = { nome: 'Triagem', resumo: 'As propostas do Claude para as suas notas: ligar duas que falam da mesma coisa, lapidar um rabisco, juntar duplicatas, dar destino às soltas. É também a triagem que escolhe o "Continuar de onde parou" e o "Para rever hoje" do fundo do cofre. Nada muda sem você aceitar.',
  regioes: [R.jardimRodar, R.jardim, R.jLiga, R.jNota, R.jDup, R.jSolta, R.secJdComo, R.secJdFeitas, R.barraVista, st('Vê quantas propostas esperam você e quantas já foram resolvidas. À direita, a regra: nada muda sem o seu ok.'), ...CASCA] };
const tourPerg = { nome: 'Perguntar à memória', resumo: 'Você pergunta e a resposta vem montada das suas notas, com cada afirmação citando a nota de onde saiu. É onde o acúmulo de notas começa a devolver valor.',
  regioes: [R.pergunta, R.exemplos, R.pergVazio, R.lendo, R.resposta, R.respostaPe, R.usadas, R.secPgHist, R.secPgComo, R.barraVista, st('Vê quantas notas o cofre tem e quantas perguntas você já fez.'), ...CASCA] };
const tourGaleria = { nome: 'Artefatos', resumo: 'Objetos prontos feitos das notas: páginas, gráficos, calculadoras, linhas do tempo, 3D. Ficam entre a nota (o dado) e o app (a tela de todo dia). São os únicos que podem sair do LifeOS, e só depois do seu ok em Aprovações.',
  regioes: [R.artNovo, R.lenteGaleria, R.artF, R.artT, R.artGaleria, R.artCard, R.artNascer, R.secArtTipos, R.secArtFora, R.secArtRegra, R.secArtApp, R.barraPasta, st('Vê quantos artefatos existem, quantos são vivos, quantos estão compartilhados e a pasta onde ficam (`~/lifeos/artefatos`).'), ...CASCA] };
// a rota de um artefato também abre o CLAUDE.md da pasta artefatos/ e a nota companheira em edição: por isso leva as regiões de NOTA
const tourArtefato = { nome: 'Um artefato', resumo: 'O artefato rodando, as versões dele e a nota companheira. Vivo lê as notas toda vez que abre; retrato fica congelado. Publicar passa por Aprovações, com revisão de privacidade, e sai sempre como retrato.',
  regioes: [R.artCab, R.artPalco, R.artVersoes, R.artCheia, R.artVelha, R.artBarra, R.artAjuste, R.artModo, R.artPublicar, R.artExportar, R.artMais, R.propsArt, R.artNota, R.secArtFontes, R.secArtVersoes, R.secArtComp, R.secArtOnde, ...NOTA,
    st('Num artefato: a versão atual, o modo (vivo ou retrato), quantas notas de origem e quem fez a última versão. Numa nota comum: os backlinks, as palavras, os caracteres e quem alterou por último.'), ...CASCA] };
const tourGrafo = { nome: 'Grafo 3D', resumo: 'As notas do cofre como um grafo: cada ponto (nó) é uma nota e cada linha (elo), uma ligação. Serve para ver o que se conecta com o quê e achar notas soltas.',
  regioes: [R.grafo, R.ajustes, R.legenda, R.noGrafo, R.barraGrafo, st('Vê quantas notas e ligações o grafo mostra agora e quantas notas estão órfãs (sem nenhuma ligação).'), ...CASCA] };
const tourHist = { nome: 'Histórico', resumo: 'Tudo o que mudou na memória, por dia: o que o Claude escreveu (e por qual skill ou rotina) e o que você mudou. Dá para ver o cofre inteiro, uma pasta ou uma nota só.',
  regioes: [R.historico, R.commit, R.filtroHist, R.tirarFiltro, R.quem, R.secSobre, R.secAtivas, R.secRecentes, st('Vê o total de alterações do cofre e quantas delas são do Claude.'), ...CASCA] };

const resto = ['', '/:b', '/:b/:c', '/:b/:c/:d'];
const fixa = (a) => (el, app) => render(el, { ...app, params: { a, ...app.params } });
export const paginas = [
  { rota: 'memoria', area: 'memoria', titulo: null, render, tour, classe: 'mem-larga' },
  // as telas vivas do cofre
  { rota: 'memoria/entrada', area: 'memoria', render: (el, app) => render(el, { ...app, params: { a: 'entrada' } }), tour: tourEntrada, classe: 'mem-larga', titulo: () => ['Caixa de entrada'] },
  { rota: 'memoria/jardim', area: 'memoria', render: () => { location.replace('#/memoria/triagem'); return null; }, classe: 'mem-larga', titulo: () => [] },
  { rota: 'memoria/triagem', area: 'memoria', render: (el, app) => render(el, { ...app, params: { a: 'triagem' } }), tour: tourJardim, classe: 'mem-larga', titulo: () => ['Triagem'] },
  { rota: 'memoria/perguntar', area: 'memoria', render: (el, app) => render(el, { ...app, params: { a: 'perguntar' } }), tour: tourPerg, classe: 'mem-larga', titulo: () => ['Perguntar à memória'] },
  // os artefatos: a pasta artefatos/ abre como galeria; cada nota companheira abre como a página do artefato
  { rota: 'memoria/artefatos', area: 'memoria', render: (el, app) => render(el, { ...app, params: { a: 'artefatos' } }), tour: tourGaleria, classe: 'mem-larga', titulo: () => ['artefatos'] },
  { rota: 'memoria/artefatos/:b', area: 'memoria', render: fixa('artefatos'), tour: tourArtefato, classe: 'mem-larga', titulo: (p) => ['artefatos/' + p.b.replace(/\.md$/, '')] },
  // no cofre real, a nota companheira é artefatos/<slug>/artefato.md (frente artefatos)
  { rota: 'memoria/artefatos/:b/:c', area: 'memoria', render: fixa('artefatos'), tour: tourArtefato, classe: 'mem-larga', titulo: (p) => ['artefatos/' + p.b + '/' + p.c.replace(/\.md$/, '')] },
  // a nota do dia mora em diario/ (é a entrada do Diário); o endereço antigo, dia/, leva para lá
  { rota: 'memoria/diario/:b', area: 'memoria', render: fixa('diario'), tour: tourDia, classe: 'mem-larga', titulo: (p) => ['diario/' + p.b.replace(/\.md$/, '')] },
  { rota: 'memoria/dia/:b', area: 'memoria', render: (el, app) => { location.replace('#/memoria/diario/' + app.params.b); return null; }, classe: 'mem-larga', titulo: () => [] },
  { rota: 'memoria/dia', area: 'memoria', render: () => { location.replace('#/memoria/diario'); return null; }, classe: 'mem-larga', titulo: () => [] },
  // o grafo e o histórico do cofre (com a nota ou a pasta em foco no resto do caminho)
  ...resto.map((r) => ({ rota: 'memoria/grafo' + r, area: 'memoria', render: fixa('grafo'), tour: tourGrafo, classe: 'mem-larga', titulo: () => ['Grafo 3D'] })),
  ...resto.map((r) => ({ rota: 'memoria/historico' + r, area: 'memoria', render: fixa('historico'), tour: tourHist, classe: 'mem-larga', titulo: (p) => ['Histórico', ...(p.b ? [p.b] : [])] })),
  ...['memoria/:a', 'memoria/:a/:b', 'memoria/:a/:b/:c', 'memoria/:a/:b/:c/:d'].map((rota) => ({ rota, area: 'memoria', render, tour: tourNota, classe: 'mem-larga',
    titulo: (p) => [[p.a, p.b, p.c, p.d].filter(Boolean).join('/').replace(/\.md$/, '')] })),
];
