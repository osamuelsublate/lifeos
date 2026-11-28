// LifeOS v2 — a casca: cabeçalho global, abas, roteador por hash, paleta de comando, tema, menus e avisos.
// As páginas ficam em assets/paginas/*.js e se registram exportando `paginas` (ver docs/arquitetura.md).
import { svg, hidratar } from './icons.js';
import { loja } from './loja.js';
import { capturar, entradaPendente } from './dados/cofre.js';
import { DOMINIOS, dominio } from './dados/dominios.js';
import { precisamDeVoce } from './dados/email.js';
import { APPS, fixados } from './paginas/_apps.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ------------------------------------------------------------------ utilidades que as páginas usam
const ha = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`; };
const dur = (r) => { const s = Math.max(0, Math.round(((r.fim || Date.now()) - r.inicio) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
// o uso do Claude vem do plano (não de cartão): tudo é mostrado como fração do limite da semana, como nos limites do plano.
// As execuções guardam o consumo numa unidade interna; LIMITE é a semana inteira nessa unidade.
const LIMITE = 15;
const pctTxt = (p) => (p <= 0 ? '0%' : p < 0.1 ? '<0,1%' : (p < 10 ? p.toFixed(1).replace('.', ',').replace(/,0$/, '') : Math.round(p)) + '%');
const usd = (v) => pctTxt((v / LIMITE) * 100); // nome antigo mantido: as páginas chamam app.usd
const ESTADOS = {
  feito: ['okc', 'sucesso', 'Concluída'], rodando: ['giro', 'atencao gira', 'Rodando'], fila: ['pontoc', 'neutro', 'Na fila'],
  erro: ['xc', 'perigo', 'Falhou'], aguardando: ['relc', 'feito', 'Aguardando você'], cancelado: ['parc', 'neutro', 'Cancelada'],
};
const st = (estado) => { const [ic, cls, nome] = ESTADOS[estado] || ESTADOS.fila; return `<span title="${nome}">${svg(ic, 'st ' + cls)}</span>`; };

function toast(html, ms = 3200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = svg('sparkle') + `<span>${html}</span>`;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('sai'); setTimeout(() => t.remove(), 260); }, ms);
}

// menu suspenso ancorado num botão
let menuAberto = null;
function fecharMenu() { menuAberto?.remove(); menuAberto = null; }
function menu(ancora, html, { direita = true } = {}) {
  const era = menuAberto?.dataset.de === ancora.id;
  fecharMenu();
  if (era) return null;
  const m = document.createElement('div');
  m.className = 'menu'; m.dataset.de = ancora.id; m.innerHTML = html;
  document.body.append(m);
  const r = ancora.getBoundingClientRect();
  m.style.position = 'fixed';
  m.style.top = r.bottom + 6 + 'px';
  if (direita) m.style.right = Math.max(8, innerWidth - r.right) + 'px'; else m.style.left = r.left + 'px';
  // perto da borda de baixo, o menu abre para cima (ou cabe rolando)
  const alt = m.offsetHeight;
  if (r.bottom + 6 + alt > innerHeight - 8) { if (r.top - 6 - alt >= 8) m.style.top = r.top - 6 - alt + 'px'; else { m.style.top = '8px'; m.style.maxHeight = innerHeight - 16 + 'px'; m.style.overflowY = 'auto'; } }
  m.addEventListener('click', (e) => { if (e.target.closest('a, button')) setTimeout(fecharMenu, 0); });
  menuAberto = m;
  return m;
}
document.addEventListener('click', (e) => { if (menuAberto && !e.target.closest('.menu') && !document.getElementById(menuAberto.dataset.de)?.contains(e.target)) fecharMenu(); });

// janela (diálogo). devolve { el, fechar }
function janela(html, { classe = '' } = {}) {
  const v = document.createElement('div');
  v.className = 'veu';
  v.innerHTML = `<div class="janela ${classe}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.append(v);
  const esc2 = (e) => { if (e.key === 'Escape' && v.isConnected && v === [...document.querySelectorAll('.veu')].pop()) { e.stopPropagation(); fechar(); } }; // Esc fecha a janela de cima, mesmo com o foco fora dela
  const fechar = () => { v.remove(); removeEventListener('keydown', esc2, true); };
  v.addEventListener('mousedown', (e) => { if (e.target === v) fechar(); });
  addEventListener('keydown', esc2, true);
  v.addEventListener('click', (e) => { if (e.target.closest('[data-fechar]')) fechar(); });
  return { el: v.firstElementChild, fechar };
}

// ------------------------------------------------------------------ tema
function definirTema(t, { guardar = true } = {}) {
  document.documentElement.dataset.tema = t;
  if (guardar) { try { localStorage.setItem('lifeos-tema', t); } catch { /* ok */ } } // ao iniciar não grava: sem escolha sua, o app segue o tema do sistema
  $('#btn-tema').innerHTML = svg(t === 'escuro' ? 'sol' : 'moon');
  $('#btn-tema').title = t === 'escuro' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro';
}
const temaAtual = () => document.documentElement.dataset.tema;

// ------------------------------------------------------------------ áreas (as abas) e páginas
const AREAS = [
  // o que é de todo mundo é nativo (tempo, diário, e-mail, resultados, memória); Apps é para o que é seu;
  // Claude é a máquina: como ele trabalha (skills, rotinas, atividade, insights)
  { id: '', nome: 'Início', ic: 'home' },
  { id: 'agenda', nome: 'Agenda', ic: 'calcheck', n: () => loja.tarefas.filter((t) => !t.feita).length },
  { id: 'diario', nome: 'Diário', ic: 'notebook' },
  { id: 'email', nome: 'E-mail', ic: 'mail', n: () => precisamDeVoce() },
  { id: 'entregas', nome: 'Entregas', ic: 'box', n: () => loja.novas().length, marca: true },
  { id: 'aprovacoes', nome: 'Aprovações', ic: 'inbox', n: () => loja.aguardando().length, marca: true },
  { id: 'memoria', nome: 'Memória', ic: 'book', n: () => entradaPendente().length },
  { id: 'apps', nome: 'Apps', ic: 'apps' },
  { id: 'claude', nome: 'Claude', ic: 'sparkle', n: () => loja.rodando().length },
  { id: 'config', nome: 'Configurações', ic: 'gear', oculta: true }, // fica no menu do perfil, não nas abas
];
// as quatro partes da aba Claude (cada uma continua com a sua rota)
const SUB_CLAUDE = [['claude', 'Visão geral', 'sparkle'], ['skills', 'Skills', 'zap'], ['rotinas', 'Rotinas', 'clock'], ['atividade', 'Atividade', 'play'], ['insights', 'Insights', 'bars']];
const naClaude = (area) => SUB_CLAUDE.some(([id]) => id === area);
// endereços de antes da reorganização continuam funcionando
const MUDOU = [[/^hoje$/, 'agenda/hoje'], [/^hoje\/(.+)$/, 'agenda/item/$1'], [/^apps\/agenda$/, 'agenda/semana'], [/^apps\/email(\/.*)?$/, 'email$1'], [/^apps\/diario(\/.*)?$/, 'diario$1']];
const paginas = []; // { rota: 'atividade/:id', area, titulo, render(el, ctx) → limpar?, tour? }
const TOURS = {};   // área/rota → tour

function casar(caminho) {
  const partes = caminho.split('/').filter(Boolean);
  for (const p of paginas) {
    const mol = p.rota.split('/').filter(Boolean);
    if (mol.length !== partes.length) continue;
    const params = {};
    if (mol.every((m, i) => (m[0] === ':' ? ((params[m.slice(1)] = decodeURIComponent(partes[i])), true) : m === partes[i]))) return { p, params };
  }
  return null;
}

let limpar = null, rotaAtual = '', tourAtual = null;
function ir(caminho) { location.hash = '#/' + String(caminho).replace(/^#?\/?/, ''); }
function renderizar() {
  const caminho = location.hash.replace(/^#\/?/, '').split('?')[0];
  for (const [de, para] of MUDOU) if (de.test(caminho)) { location.replace('#/' + caminho.replace(de, para).replace(/undefined$/, '')); return; }
  if (loja.lente && caminho.split('/')[0] !== rotaAtual.split('/')[0]) loja.lente = null; // o filtro de domínio vale só na tela em que foi escolhido
  rotaAtual = caminho;
  try { limpar?.(); } catch (e) { console.error(e); }
  limpar = null;
  fecharMenu();
  const el = $('#conteudo');
  el.innerHTML = '';
  const achou = casar(caminho);
  tourAtual = achou?.p.tour || null;
  const area = achou?.p.area ?? caminho.split('/')[0];
  let trilha = [];
  if (achou) {
    if (naClaude(area)) { // a faixa interna da aba Claude
      const sub = document.createElement('div');
      sub.className = 'sub-nav';
      sub.innerHTML = `<nav class="abas internas" data-tour="claude.nav">${SUB_CLAUDE.map(([id, nome, ic]) => `<a href="#/${id}" class="${id === area ? 'on' : ''}">${svg(ic)}${nome}</a>`).join('')}</nav>`;
      el.append(sub);
    }
    const pag = document.createElement('div');
    pag.className = 'pagina ' + (achou.p.classe || '');
    el.append(pag);
    const ctx = { ...app, params: achou.params, trilha: (t) => desenharTrilha(area, t) };
    limpar = achou.p.render(pag, ctx) || null;
    trilha = typeof achou.p.titulo === 'function' ? achou.p.titulo(achou.params) : achou.p.titulo ? [achou.p.titulo] : [];
    hidratar(pag);
  } else {
    el.innerHTML = `<div class="pagina"><div class="caixa"><div class="vazio">${svg('search')}<h3>Página não encontrada</h3><p>Esse endereço não existe no LifeOS.</p><a class="btn" href="#/">Voltar ao Início</a></div></div></div>`;
  }
  CH.comTela = true;
  document.body.dataset.area = area || 'inicio';
  desenharTrilha(area, trilha);
  desenharAbas(area);
  scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent('lifeos:pagina', { detail: { caminho, area } }));
}
function desenharTrilha(area, extra = []) {
  const a = AREAS.find((x) => x.id === area), sub = naClaude(area) && area !== 'claude' ? SUB_CLAUDE.find(([id]) => id === area) : null;
  const itens = [`<a href="#/">LifeOS</a>`]; // o nível começa no LifeOS (sem "você /" antes)
  if (sub) itens.push(`<span class="sep">/</span>`, `<a href="#/claude">Claude</a>`, `<span class="sep">/</span>`, `<a href="#/${sub[0]}">${sub[1]}</a>`);
  else if (a && a.id) itens.push(`<span class="sep">/</span>`, `<a href="#/${a.id}">${a.nome}</a>`);
  const nome = sub ? sub[1] : a?.nome;
  extra.filter((t) => t && t !== nome).forEach((t) => itens.push(`<span class="sep">/</span>`, `<a>${esc(t)}</a>`));
  $('#trilha').innerHTML = itens.join('');
  document.title = [...extra, nome, 'LifeOS'].filter(Boolean).join(' · ');
  if (typeof desenharCtx === 'function' && $('#chat-ctx')) desenharCtx(); // o chat sabe em que tela você está
}

function desenharAbas(area = rotaAtual.split('/')[0]) {
  if (naClaude(area)) area = 'claude';
  // os apps que você fixou entram antes da aba Apps; dentro de um deles, é a aba dele que fica acesa (não a Apps)
  const fx = fixados().map((id) => APPS.find((x) => x.id === id)).filter(Boolean);
  const noApp = area === 'apps' ? fx.find((x) => rotaAtual === 'apps/' + x.id || rotaAtual.startsWith('apps/' + x.id + '/')) : null;
  const abas = [];
  for (const a of AREAS.filter((x) => !x.oculta)) {
    if (a.id === 'apps') for (const f of fx) abas.push({ id: 'apps/' + f.id, nome: f.nome, ic: f.ic, on: f === noApp, fixado: true });
    abas.push({ ...a, on: a.id === area && !noApp });
  }
  $('#abas').innerHTML = abas.map((a) => {
    const n = a.n?.();
    return `<a href="#/${a.id}" class="${a.on ? 'on' : ''}" data-area="${a.id}"${a.fixado ? ' data-fixado' : ''}>${svg(a.ic)}${esc(a.nome)}${n ? `<span class="contador ${a.marca ? 'marca' : ''}">${n}</span>` : ''}</a>`;
  }).join('') + `<button class="aba-mais" id="abas-mais" hidden aria-haspopup="menu">Mais${svg('chevdown')}</button>`;
  ajustarAbas();
  const ap = loja.aguardando().length, nn = loja.notificacoes.filter((x) => !x.lida).length;

  $('#n-notif').hidden = !nn; $('#n-notif').textContent = nn;
}

// quando as abas não cabem na largura, as últimas vão para o "Mais" (um menu que abre embaixo dele)
function ajustarAbas() {
  const nav = $('#abas'), mais = $('#abas-mais'); if (!nav || !mais) return;
  const itens = [...nav.querySelectorAll('a')];
  itens.forEach((a) => { a.hidden = false; }); mais.hidden = true;
  if (nav.scrollWidth <= nav.clientWidth + 1) return;
  mais.hidden = false;
  for (let i = itens.length - 1; i > 0 && nav.scrollWidth > nav.clientWidth + 1; i--) itens[i].hidden = true;
  const fora = itens.filter((a) => a.hidden);
  mais.classList.toggle('on', fora.some((a) => a.classList.contains('on')));
  const n = fora.reduce((t, a) => t + (parseInt(a.querySelector('.contador')?.textContent, 10) || 0), 0);
  mais.querySelector('.contador')?.remove();
  if (n) mais.insertAdjacentHTML('beforeend', `<span class="contador">${n}</span>`);
  for (let i = itens.length - 1; i > 0 && nav.scrollWidth > nav.clientWidth + 1; i--) if (!itens[i].hidden) itens[i].hidden = true; // o contador alargou o botão: esconde mais uma, se preciso
}
$('#abas').addEventListener('click', (e) => {
  const mais = e.target.closest('#abas-mais'); if (!mais) return;
  const fora = [...$('#abas').querySelectorAll('a[hidden]')];
  menu(mais, fora.map((a) => `<a href="${a.getAttribute('href')}" class="${a.classList.contains('on') ? 'on' : ''}">${a.innerHTML}</a>`).join(''), { direita: true });
});
new ResizeObserver(() => ajustarAbas()).observe($('#abas'));
document.addEventListener('lifeos:apps-fixados', () => desenharAbas());

// ------------------------------------------------------------------ captura rápida: joga na caixa de entrada sem decidir onde vai
function guardar(texto) {
  if (!capturar(texto)) return;
  toast('Guardado na caixa de entrada. <a href="#/memoria/entrada">Abrir</a>');
  desenharAbas();
}
function abrirCaptura() {
  if ($('.captura')) return;
  const j = janela(`<div class="janela-cab">${svg('inbox')}<b>Capturar</b><span class="suave p">vai para a caixa de entrada; o Claude sugere o destino depois</span></div>
    <div class="janela-corpo"><textarea class="entrada" id="cap-txt" rows="4" placeholder="Uma ideia, um lembrete, um link, um gasto… escreva sem pensar onde guardar"></textarea></div>
    <div class="janela-pe"><span class="suave p"><kbd>Ctrl</kbd> <kbd>Enter</kbd> guarda</span><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="cap-ok">Guardar</button></div>`, { classe: 'captura' });
  const t = $('#cap-txt', j.el), ok = () => { const v = t.value.trim(); if (!v) { t.focus(); return; } j.fechar(); guardar(v); };
  $('#cap-ok', j.el).addEventListener('click', ok);
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ok(); } });
  t.focus();
}

// ------------------------------------------------------------------ o chat com o Claude, embaixo e no meio da tela
// Vê o LifeOS inteiro e, além disso, a tela em que você está (a etiqueta à esquerda; dá para tirar). Enquanto você digita,
// sugere atalhos (ir para, rodar uma skill, capturar); Enter conversa. Um pedido vira trabalho: o resultado chega em Entregas
// e o próprio chat avisa quando ficar pronto.
const MODELOS = ['Sonnet 5.5', 'Opus 5.5', 'Haiku 5.5', 'Fable 5.2'];
let modeloPedido = 0;
const CH = { comTela: true, conversa: [], aberto: false, foco: 0, itens: [], runs: new Map() };
document.body.insertAdjacentHTML('beforeend', `<div class="chat" id="chat" data-tour="topo.comando">
  <section class="chat-painel" id="chat-painel" hidden aria-label="Conversa com o Claude">
    <div class="chat-cab">${svg('sparkle')}<b>Claude</b><span class="chat-cab-ctx" id="chat-cab-ctx"></span>
      <button class="btn-ic nu" id="chat-nova" title="Nova conversa">${svg('plus')}</button><button class="btn-ic nu" id="chat-rec" title="Recolher a conversa">${svg('chevdown')}</button></div>
    <div class="chat-msgs" id="chat-msgs"></div></section>
  <div class="chat-sug" id="chat-sug" hidden></div>
  <div class="chat-anexos" id="chat-anexos" hidden></div>
  <form class="chat-barra" id="chat-form" autocomplete="off">
    <button type="button" class="btn-ic nu chat-mais" id="chat-mais" title="Anexar: arquivos, imagens, uma nota da Memória ou pedir um artefato">${svg('plus')}</button>
    <button type="button" class="chat-ctx" id="chat-ctx"></button>
    <input id="chat-in" placeholder="Pergunte ao Claude ou peça algo…" spellcheck="false" aria-label="Mensagem para o Claude">
    <span class="chat-grava" id="chat-grava" hidden><i></i><b id="chat-grava-t">0:00</b><span class="chat-onda">${'<em></em>'.repeat(14)}</span>gravando · envie quando terminar</span>
    <button type="button" class="btn-ic nu chat-mic" id="chat-mic" title="Gravar áudio">${svg('mic')}</button>
    <button type="button" class="chat-modelo" id="chat-modelo" title="Modelo deste pedido">${MODELOS[0]}</button>
    <kbd class="chat-kbd">/</kbd><button class="btn-ic chat-env" id="chat-env" title="Enviar">${svg('send')}</button>
    <button type="button" class="btn-ic nu chat-min" id="chat-min" title="Minimizar o chat">${svg('minus')}</button>
    <input type="file" id="chat-arq" multiple hidden></form></div>
  <button class="chat-bolinha" id="chat-bolinha" title="Abrir o chat com o Claude ( / )" aria-label="Abrir o chat com o Claude" hidden>${svg('sparkle')}<em hidden></em></button>`);
document.documentElement.style.setProperty('--chat-res', '0px'); // o chat flutua por cima: as telas vão até o pé da janela
const chatIn = $('#chat-in');
// minimizado: o chat vira o ícone do Claude no canto de baixo, à direita (fica lembrado entre as visitas)
CH.min = (() => { try { return localStorage.getItem('lifeos-chat-min') === '1'; } catch { return false; } })();
function minimizar(sim) {
  CH.min = sim; $('#chat').hidden = sim; $('#chat-bolinha').hidden = !sim;
  if (!sim) $('#chat-bolinha em').hidden = true;
  try { localStorage.setItem('lifeos-chat-min', sim ? '1' : '0'); } catch { /* fica só nesta visita */ }
}
minimizar(CH.min);
// o que é "esta tela": a área e o que está aberto nela (a trilha), sem o LifeOS
const contexto = () => { const t = document.title.split(' · ').filter((x) => x && x !== 'LifeOS').reverse(); return t.length ? t.join(' › ') : 'Início'; };
const trechoDaTela = () => { for (const s of ['.gm-resumo span', '.en-doc', '.art-nota', '#mem-md', '.dia-texto', '.dia-lido', '.agd-det-corpo']) { const e = document.querySelector(s); const t = (e?.value ?? e?.innerText ?? '').replace(/\s+/g, ' ').trim(); if (t.length > 20) return t.slice(0, 220) + (t.length > 220 ? '…' : ''); } return ''; };
function desenharCtx() {
  const c = contexto();
  $('#chat-ctx').innerHTML = CH.comTela ? `${svg('olho')}<span>${esc(c)}</span><i title="Tirar esta tela do contexto">${svg('x')}</i>` : `${svg('globe')}<span>LifeOS inteiro</span>`;
  $('#chat-ctx').title = CH.comTela ? `O Claude vê esta tela (${c}) e o LifeOS inteiro. Clique no × para tirar a tela.` : 'O Claude vê só o LifeOS inteiro. Clique para pôr esta tela de volta.';
  $('#chat-cab-ctx').textContent = CH.comTela ? `vendo ${c}` : 'vendo o LifeOS inteiro';
}
// o chat é só conversa; a única lista é a das skills, quando a mensagem começa com "/" (como no Claude Code)
function sugestoes() {
  const v = chatIn.value, box = $('#chat-sug');
  if (!v.startsWith('/') || /\s/.test(v) || document.activeElement !== chatIn) { CH.itens = []; box.hidden = true; return; }
  const q = v.slice(1).toLowerCase();
  CH.itens = loja.skills.filter((sk) => !q || sk.nome.slice(1).toLowerCase().includes(q) || (sk.desc || '').toLowerCase().includes(q))
    .sort((a, b) => (b.nome.slice(1).startsWith(q) - a.nome.slice(1).startsWith(q)) || (b.usos || 0) - (a.usos || 0));
  CH.foco = Math.min(CH.foco, Math.max(0, CH.itens.length - 1));
  box.hidden = false;
  box.innerHTML = `<div class="chat-sug-t">Skills<small>rodam no ${esc(MODELOS[modeloPedido])}, o modelo escolhido aqui</small></div>${CH.itens.map((sk, k) => `<button type="button" class="${k === CH.foco ? 'foco' : ''}" data-k="${k}">${svg('zap')}<span><code>${esc(sk.nome)}</code> ${esc(sk.desc || '')}</span></button>`).join('')
    || '<p class="p suave" style="padding:8px 10px">Nenhuma skill com esse nome.</p>'}
    <div class="chat-sug-pe"><span><kbd>↑</kbd> <kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> ou <kbd>Tab</kbd> completar</span><span><kbd>Esc</kbd> fechar</span></div>`;
  box.querySelector('.foco')?.scrollIntoView({ block: 'nearest' });
}
// completa a skill escolhida na barra (você pode escrever mais depois do nome antes de enviar)
function completarSkill(k = CH.foco) { const sk = CH.itens[k]; if (!sk) return false; chatIn.value = sk.nome + ' '; CH.itens = []; $('#chat-sug').hidden = true; chatIn.focus(); return true; }
const fecharSug = () => { $('#chat-sug').hidden = true; };
function desenharConversa() {
  const p = $('#chat-painel'); p.hidden = !CH.aberto || !CH.conversa.length;
  $('#chat').classList.toggle('conversando', !p.hidden);
  $('#chat-msgs').innerHTML = CH.conversa.map((m) => (m.quem === 'v'
    ? `<div class="chat-m eu">${m.anexos?.length ? `<div class="chat-m-anexos">${m.anexos.map((a) => (a.url ? `<img src="${a.url}" alt="${esc(a.nome)}" title="${esc(a.nome)}">` : `<span>${svg(TIPO_IC[a.tipo])}${esc(a.nome)}</span>`)).join('')}</div>` : ''}${m.txt ? `<div>${esc(m.txt)}</div>` : ''}${m.ctx ? `<small>${svg('olho')}${esc(m.ctx)}</small>` : ''}</div>`
    : `<div class="chat-m claude"><span class="avatar p claude">${svg('sparkle')}</span><div>${m.html}</div></div>`)).join('');
  const msgs = $('#chat-msgs'); msgs.scrollTop = msgs.scrollHeight;
}
const VERBO = /^(?:(?:marque|marca|crie|cria|resuma|resume|planeje|planeja|responda|responde|fa[çc]a|faz|mande|manda|agende|organize|organiza|escreva|escreve|pague|paga|compre|compra|guarde|lembre|traduza|revise|revisa|prepare|prepara|monte|monta|rode|roda|liste|lista|compare|compara|procure|procura|pesquise|pesquisa|aplique|aplica|mova|move|cancele|cancela)(?=[\s,.:;!?]|$)|\/)/i; // palavra inteira ("Criei…" não é pedido); "/" é sempre skill
function responder(q, ctx, modelo) {
  if (VERBO.test(q)) {
    const r = loja.criar(q.startsWith('/') ? q : ctx ? `${q} (sobre ${ctx})` : q, { modelo: modelo || MODELOS[modeloPedido].split(' ')[0] });
    if (q.startsWith('/')) r.titulo = q;
    CH.runs.set(r.id, true);
    document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'pedir' }));
    return `Combinado. Estou fazendo <b>${esc(q)}</b>${ctx ? `, olhando ${esc(ctx)}` : ''}. Quando ficar pronto, o resultado chega em Entregas e eu aviso aqui.
      <a class="chat-card" href="#/entregas/${r.id}">${svg('giro', 'gira')}<span>Acompanhar o pedido</span>${svg('chevright')}</a>`;
  }
  const t = ctx ? trechoDaTela() : '', ag = loja.aguardando().length, nov = loja.novas().length, tar = loja.tarefas.filter((x) => !x.feita).length;
  return `${ctx ? `Olhando <b>${esc(ctx)}</b>${t ? `: “${esc(t)}”` : '.'}` : 'Olhando o LifeOS inteiro.'}
    <br><br>No geral: ${nov} ${nov === 1 ? 'entrega nova' : 'entregas novas'}, ${ag} ${ag === 1 ? 'coisa espera' : 'coisas esperam'} o seu ok e ${tar} tarefas abertas. Quer que eu faça algo com isso?
    <div class="chat-acoes"><button type="button" class="btn p" data-chat-faz="${esc(q)}">${svg('sparkle')}Pesquisar e responder direito</button><button type="button" class="btn p" data-chat-tarefa="${esc(q)}">${svg('calcheck')}Virar tarefa</button></div>`;
}
function conversar(q, modelo) {
  if (gravacao) gravar(); // enviar no meio da gravação: para e o áudio vai junto
  const anexos = CH.anexos.splice(0);
  const txt = String(q || '').trim() || (anexos.length ? 'O que você tira disto?' : ''); if (!txt) return;
  const ctx = CH.comTela ? contexto() : '';
  // só anexo, sem texto: a bolha mostra só o anexo (a pergunta padrão fica interna)
  CH.conversa.push({ quem: 'v', txt: String(q || '').trim(), ctx, anexos }, { quem: 'c', html: `<span class="chat-pensa">${svg('giro', 'gira')}${anexos.length ? 'lendo os anexos…' : 'pensando…'}</span>` });
  CH.aberto = true; chatIn.value = ''; fecharSug(); desenharAnexos(); desenharConversa();
  setTimeout(() => { CH.conversa[CH.conversa.length - 1].html = sobreAnexos(anexos) + responder(txt, ctx, modelo); desenharConversa(); }, anexos.length ? 1100 : 700);
}
// Uma sugestão que você acionou na tela vira conversa aqui: o Claude explica e você aplica (ou responde) no próprio chat.
// Nada disso vai para Aprovações: lá só cai o que uma ROTINA automática parou para você revisar.
const ACOES_CHAT = new Map(); let seqAcao = 0;
function discutir({ pergunta, html, acoes = [] }) {
  if (CH.min) minimizar(false);
  const m = { quem: 'c', html: '' }, bts = acoes.map((a) => { const k = 'a' + ++seqAcao; ACOES_CHAT.set(k, { fn: a.fn, m }); return `<button type="button" class="btn p ${a.pri ? 'pri' : ''}" data-chat-acao="${k}">${a.ic ? svg(a.ic) : ''}${esc(a.rotulo)}</button>`; }).join('');
  m.html = `${html}${bts ? `<div class="chat-acoes">${bts}</div>` : ''}`;
  CH.conversa.push({ quem: 'v', txt: pergunta, ctx: contexto() }, m);
  CH.aberto = true; desenharConversa(); chatIn.focus();
}
// o que o Claude diz de cada anexo, antes da resposta
function sobreAnexos(an) {
  if (!an.length) return '';
  const linha = (a) => ({ imagem: `vi a imagem <b>${esc(a.nome)}</b>`, print: `vi o print de <b>${esc(contexto())}</b>`, nota: `li a nota <b>${esc(a.nome)}</b>`,
    audio: `transcrevi o <b>${esc(a.nome.toLowerCase())}</b>: “quero resolver isso ainda hoje, se der”`, arquivo: `li o arquivo <b>${esc(a.nome)}</b>` }[a.tipo]);
  return `<p class="chat-lidos">${svg('check')}${an.map(linha).join('; ')}.</p>`;
}
// ---------------------------------------------------------------- anexos: arquivo, imagem, print, nota e áudio
CH.anexos = [];
const TIPO_IC = { arquivo: 'file', imagem: 'image', print: 'monitor', nota: 'book', audio: 'wave' };
const tamTxt = (b) => (b > 1e6 ? (b / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
function desenharAnexos() {
  const box = $('#chat-anexos'); box.hidden = !CH.anexos.length;
  box.innerHTML = CH.anexos.map((a, k) => `<span class="chat-anexo ${a.tipo}">${a.url ? `<img src="${a.url}" alt="">` : svg(TIPO_IC[a.tipo])}<span><b>${esc(a.nome)}</b><small>${esc(a.info || '')}</small></span><button type="button" data-tira-anexo="${k}" title="Tirar">${svg('x')}</button></span>`).join('');
  $('#chat').classList.toggle('com-anexo', !!CH.anexos.length);
}
function anexar(a) { if (CH.min) minimizar(false); CH.anexos.push(a); desenharAnexos(); chatIn.focus(); }
function anexarArquivos(files) {
  for (const f of files) { const img = f.type.startsWith('image/');
    anexar({ tipo: img ? 'imagem' : f.type.startsWith('audio/') ? 'audio' : 'arquivo', nome: f.name, info: tamTxt(f.size), url: img ? URL.createObjectURL(f) : null }); }
}
$('#chat-arq').addEventListener('change', (e) => { anexarArquivos(e.target.files); e.target.value = ''; });
$('#chat-mais').addEventListener('click', (e) => {
  const m = menu(e.currentTarget, `<button data-an="arquivo">${svg('fileup')}Arquivos</button>
    <button data-an="imagem">${svg('image')}Imagens</button>
    <button data-an="nota">${svg('book')}Memória</button>
    <button data-an="artefato">${svg('board')}Artefato</button>`, { direita: false });
  fecharSug();
  if (m) { const r = e.currentTarget.getBoundingClientRect(); Object.assign(m.style, { top: 'auto', bottom: innerHeight - r.top + 8 + 'px', zIndex: 90, maxHeight: '' }); }
  m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-an]'); if (!b) return; const t = b.dataset.an; // arquivo · imagem · nota · artefato
    if (t === 'arquivo' || t === 'imagem') { const i = $('#chat-arq'); i.accept = t === 'imagem' ? 'image/*' : '.pdf,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.json'; i.click(); }
    else if (t === 'artefato') import('./paginas/_memoria-artefatos.js').then((mod) => { const q = chatIn.value.trim(); chatIn.value = ''; mod.novoArtefato(app, { texto: q }); });
    else if (t === 'print') anexar({ tipo: 'print', nome: `Print de ${contexto()}`, info: 'esta tela, agora' });
    else if (t === 'nota') import('./dados/memoria.js').then(({ ARQUIVOS }) => {
      const j = janela(`<div class="janela-cab">${svg('book')}Anexar uma nota da Memória</div>
        <div class="janela-corpo"><input class="entrada" id="chat-nota" list="chat-notas" placeholder="Comece a digitar o nome da nota" autocomplete="off">
          <datalist id="chat-notas">${ARQUIVOS.filter((x) => x.c.endsWith('.md')).map((x) => `<option value="${esc(x.c)}">`).join('')}</datalist></div>
        <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="chat-nota-ok">Anexar</button></div>`);
      const inp = $('#chat-nota', j.el); inp.focus();
      const ok = () => { const c = inp.value.trim(), x = ARQUIVOS.find((y) => y.c === c || y.c.split('/').pop().replace(/\.md$/, '').toLowerCase() === c.toLowerCase()); if (!x) { toast('Escolha uma nota da lista.'); inp.focus(); return; }
        j.fechar(); anexar({ tipo: 'nota', nome: x.c.split('/').pop().replace(/\.md$/, ''), info: x.c }); };
      $('#chat-nota-ok', j.el).addEventListener('click', ok); inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); setTimeout(ok, 0); } });
    });
    else gravar(); });
});
// gravar: o tempo corre e a onda mexe; parar vira um anexo de áudio (no produto, o Claude transcreve)
let gravacao = null;
function gravar() {
  if (gravacao) { clearInterval(gravacao.t); const seg = Math.max(1, Math.round((Date.now() - gravacao.ini) / 1000)); gravacao = null;
    $('#chat').classList.remove('gravando'); $('#chat-grava').hidden = true; $('#chat-mic').title = 'Gravar áudio'; $('#chat-mic').innerHTML = svg('mic');
    anexar({ tipo: 'audio', nome: `Áudio ${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`, info: 'transcrito ao enviar' }); return; }
  if (CH.min) minimizar(false);
  gravacao = { ini: Date.now(), t: setInterval(() => { const seg = Math.round((Date.now() - gravacao.ini) / 1000); $('#chat-grava-t').textContent = `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`; }, 250) };
  $('#chat').classList.add('gravando'); $('#chat-grava').hidden = false; $('#chat-grava-t').textContent = '0:00';
  $('#chat-mic').title = 'Parar sem enviar (para escrever algo junto)'; $('#chat-mic').innerHTML = svg('pausa'); $('#chat-env').focus();
}
$('#chat-mic').addEventListener('click', gravar);
$('#chat-anexos').addEventListener('click', (e) => { const b = e.target.closest('[data-tira-anexo]'); if (!b) return; const [a] = CH.anexos.splice(+b.dataset.tiraAnexo, 1); if (a?.url) URL.revokeObjectURL(a.url); desenharAnexos(); });
chatIn.addEventListener('paste', (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); anexarArquivos(fs); } });
// arrastar arquivos para qualquer lugar da tela: o chat acende e recebe
let arrastando = 0;
addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { arrastando++; $('#chat').classList.add('soltar'); if (CH.min) minimizar(false); } });
addEventListener('dragleave', () => { if (--arrastando <= 0) { arrastando = 0; $('#chat').classList.remove('soltar'); } });
addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); arrastando = 0; $('#chat').classList.remove('soltar'); anexarArquivos(e.dataTransfer.files); });

// abrirPaleta (usado pelas páginas) agora é: põe o texto no chat e foca
function abrirPaleta(inicial = '') { if (CH.min) minimizar(false); chatIn.value = inicial; chatIn.focus(); chatIn.setSelectionRange(inicial.length, inicial.length); CH.foco = 0; sugestoes(); }
chatIn.addEventListener('focus', () => { $('#chat').classList.add('foco'); sugestoes(); });
chatIn.addEventListener('blur', () => setTimeout(() => { if (!$('#chat').contains(document.activeElement)) { $('#chat').classList.remove('foco'); fecharSug(); } }, 150));
chatIn.addEventListener('input', () => { CH.foco = 0; sugestoes(); });
chatIn.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && CH.itens.length) { e.preventDefault(); CH.foco = (CH.foco + 1) % CH.itens.length; sugestoes(); }
  else if (e.key === 'ArrowUp' && CH.itens.length) { e.preventDefault(); CH.foco = (CH.foco - 1 + CH.itens.length) % CH.itens.length; sugestoes(); }
  else if (e.key === 'Tab' && !$('#chat-sug').hidden && CH.itens.length) { e.preventDefault(); completarSkill(); }
  else if (e.key === 'Escape') { if (!$('#chat-sug').hidden) fecharSug(); else { CH.aberto = false; desenharConversa(); chatIn.blur(); } }
});
$('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); if (!$('#chat-sug').hidden && CH.itens.length && completarSkill()) return; if (gravacao || CH.anexos.length || chatIn.value.trim()) conversar(chatIn.value); });
$('#chat-sug').addEventListener('mousedown', (e) => e.preventDefault());
$('#chat-sug').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) completarSkill(+b.dataset.k); });
$('#chat-ctx').addEventListener('click', () => { CH.comTela = !CH.comTela; desenharCtx(); sugestoes(); chatIn.focus(); });
$('#chat-modelo').addEventListener('click', (e) => { modeloPedido = (modeloPedido + 1) % MODELOS.length; e.currentTarget.textContent = MODELOS[modeloPedido]; chatIn.focus(); });
$('#chat-min').addEventListener('click', () => { fecharSug(); chatIn.blur(); minimizar(true); });
$('#chat-bolinha').addEventListener('click', () => { minimizar(false); if (CH.conversa.length) { CH.aberto = true; desenharConversa(); } chatIn.focus(); });
$('#chat-nova').addEventListener('click', () => { CH.conversa = []; CH.aberto = false; desenharConversa(); chatIn.focus(); });
$('#chat-rec').addEventListener('click', () => { CH.aberto = false; desenharConversa(); });
$('#chat-msgs').addEventListener('click', (e) => {
  const ac = e.target.closest('[data-chat-acao]');
  if (ac) { const a = ACOES_CHAT.get(ac.dataset.chatAcao); if (!a) return;
    for (const [k, v] of ACOES_CHAT) if (v.m === a.m) ACOES_CHAT.delete(k);
    a.m.html = a.m.html.replace(/<div class="chat-acoes">[\s\S]*<\/div>$/, '');
    const resp = a.fn(); CH.conversa.push({ quem: 'v', txt: ac.textContent.trim() }, ...(resp ? [{ quem: 'c', html: resp }] : [])); desenharConversa(); chatIn.focus(); return; }
  const f = e.target.closest('[data-chat-faz]'); if (f) { conversar(`Pesquise e responda: ${f.dataset.chatFaz}`); return; }
  const t = e.target.closest('[data-chat-tarefa]'); if (t) { loja.tarefas.push({ id: Math.max(...loja.tarefas.map((x) => x.id)) + 1, txt: t.dataset.chatTarefa, quando: 'depois', feita: false }); loja.avisar();
    CH.conversa.push({ quem: 'c', html: `Virou tarefa na <a href="#/agenda/tarefas">Agenda</a>: <b>${esc(t.dataset.chatTarefa)}</b>.` }); desenharConversa(); }
});
// abrir a conversa de novo: clicar na barra quando há conversa
chatIn.addEventListener('click', () => { if (CH.conversa.length && !CH.aberto) { CH.aberto = true; desenharConversa(); } });
// o pedido feito pelo chat ficou pronto: o próprio chat avisa
loja.em('entrega', (e) => { const r = e.detail; if (!r || !CH.runs.has(r.id)) return; CH.runs.delete(r.id);
  CH.conversa.push({ quem: 'c', html: `Pronto: <b>${esc(r.entrega.titulo)}</b>. ${esc(r.entrega.resumo || '')}<a class="chat-card" href="#/entregas/${r.id}">${svg('box')}<span>Abrir o resultado</span>${svg('chevright')}</a>` });
  CH.aberto = true; desenharConversa(); if (CH.min) $('#chat-bolinha em').hidden = false; });

// ------------------------------------------------------------------ menus do cabeçalho
// clicar num domínio filtra a tela em que você está (trocar de tela limpa o filtro)
document.addEventListener('click', (e) => { const p = e.target.closest('[data-lente]'); if (p) { e.preventDefault(); loja.verPor(loja.lente === p.dataset.lente ? null : p.dataset.lente); } });
$('#btn-tema').addEventListener('click', () => { definirTema(temaAtual() === 'escuro' ? 'claro' : 'escuro'); document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'tema' })); });
$('#btn-ajuda').addEventListener('click', () => document.dispatchEvent(new CustomEvent('lifeos:ajuda')));
$('#btn-novo').addEventListener('click', (e) => {
  const m = menu(e.currentTarget, `<h4>Criar</h4>
    <button data-p="">${svg('sparkle')}Novo pedido ao Claude<kbd>/</kbd></button>
    <button data-c="">${svg('inbox')}Capturar algo<kbd>c</kbd></button>
    <a href="#/skills">${svg('zap')}Nova skill</a><a href="#/rotinas">${svg('clock')}Nova rotina</a>
    <a href="#/agenda/tarefas">${svg('calcheck')}Nova tarefa</a><a href="#/memoria">${svg('file')}Nova nota</a><button data-art="">${svg('board')}Novo artefato</button><button data-app="">${svg('apps')}Novo app</button>`);
  m?.querySelector('[data-app]').addEventListener('click', () => import('./paginas/apps.js').then((x) => x.novoApp(app))); // abre direto a entrevista
  m?.querySelector('[data-art]').addEventListener('click', () => import('./paginas/_memoria-artefatos.js').then((x) => x.novoArtefato(app)));
  m?.querySelector('[data-p]').addEventListener('click', () => abrirPaleta());
  m?.querySelector('[data-c]').addEventListener('click', () => abrirCaptura());
});
$('#btn-notif').addEventListener('click', (e) => {
  const m = menu(e.currentTarget, `<h4>Notificações</h4>` + loja.notificacoes.slice(0, 6).map((n, k) =>
    `<a href="#/${n.rota || ''}" data-k="${k}" style="align-items:flex-start">${svg(n.lida ? 'pontoc' : 'bell')}<span style="flex:1">${n.txt}<br><small class="suave">${ha(n.quando)}</small></span></a>`).join('') +
    `<hr><a href="#/entregas">${svg('box')}Ver todas as entregas</a>`);
  if (m) { m.style.width = '340px'; loja.notificacoes.forEach((n) => (n.lida = true)); desenharAbas(); }
});
$('#btn-eu').addEventListener('click', (e) => {
  menu(e.currentTarget, `<h4>você · plano Max</h4>
    <a href="#/insights">${svg('bars')}Uso do plano</a><a href="#/config">${svg('gear')}Configurações</a><a href="#/config/conectores">${svg('link')}Conectores</a><button id="m-guia">${svg('route')}Tour completo</button>
    <hr><button id="m-tema">${svg(temaAtual() === 'escuro' ? 'sol' : 'moon')}Tema ${temaAtual() === 'escuro' ? 'claro' : 'escuro'}</button>
    <button id="m-tour">${svg('ajuda')}Boas-vindas e tour</button><a href="tutorial.html" target="_blank">${svg('book')}Tutorial em página</a>`)
    ?.addEventListener('click', (ev) => {
      if (ev.target.closest('#m-tema')) { definirTema(temaAtual() === 'escuro' ? 'claro' : 'escuro'); document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'tema' })); }
      if (ev.target.closest('#m-tour')) document.dispatchEvent(new CustomEvent('lifeos:boasvindas'));
      if (ev.target.closest('#m-guia')) document.dispatchEvent(new CustomEvent('lifeos:tour-completo', { detail: 'mapa' }));
    });
});
addEventListener('keydown', (e) => {
  const digitando = e.target.matches('input, textarea, select, [contenteditable]');
  if (document.querySelector('.veu, .tour') && e.key !== 'Escape') return; // com uma janela ou o tour aberto, os atalhos de fundo ficam quietos
  if ((e.key === '/' && !digitando) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); abrirPaleta(); }
  else if (e.key === '?' && !digitando) { e.preventDefault(); document.dispatchEvent(new CustomEvent('lifeos:ajuda')); }
  else if (e.key === 'c' && !digitando && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); abrirCaptura(); }
  else if (e.key === 'Escape') fecharMenu();
  else if (e.key === 'g' && !digitando) { // "g" + letra, como no GitHub
    const prox = (ev) => { const a = { i: '', h: 'agenda', g: 'agenda', d: 'diario', l: 'email', e: 'entregas', a: 'atividade', p: 'aprovacoes', s: 'skills', r: 'rotinas', m: 'memoria', c: 'claude' }[ev.key]; if (a !== undefined) { ev.preventDefault(); ev.stopImmediatePropagation(); ir(a); } removeEventListener('keydown', prox, true); };
    addEventListener('keydown', prox, true); setTimeout(() => removeEventListener('keydown', prox, true), 1200);
  }
});

// ------------------------------------------------------------------ início
const app = { loja, svg, hidratar, esc, ha, dur, usd, LIMITE, pctTxt, st, ESTADOS, ir, toast, menu, janela, abrirPaleta, discutir, abrirCaptura, temaAtual, definirTema, AREAS, TOURS,
  rota: () => rotaAtual, tourAtual: () => tourAtual, tres: () => import('./tres.js') };
hidratar();
definirTema(temaAtual(), { guardar: false });
// as páginas de cada área (ver docs/arquitetura.md)
const MODULOS = ['inicio', 'agenda', 'diario', 'email', 'entregas', 'aprovacoes', 'memoria', 'apps', 'apps-vida', 'apps-novos', 'claude', 'skills', 'rotinas', 'atividade', 'insights', 'config'];
for (const m of MODULOS) {
  try {
    const mod = await import(`./paginas/${m}.js`);
    for (const p of mod.paginas) { paginas.push(p); if (p.tour) TOURS[p.rota] = p.tour; }
  } catch (err) { console.error('página', m, err); }
}
// o tour do que aparece em TODAS as telas: o cabeçalho, o menu principal e o chat flutuante (é o primeiro capítulo do tour completo)
const TOUR_CASCA = { nome: 'O LifeOS em todas as telas',
  resumo: 'Três coisas acompanham você em qualquer tela: o cabeçalho (onde você está, criar, avisos, ajuda, tema e perfil), o menu principal (as áreas) e o chat flutuante do Claude, embaixo.',
  regioes: [
    { sel: '[data-tour="topo.marca"]', titulo: 'A marca', tipo: ['A'], voce: 'Clica no hexágono para voltar ao Início de qualquer lugar. Pelo teclado: `g` e depois `i`.', claude: 'Nada: é navegação.' },
    { sel: '#trilha', titulo: 'Onde você está', tipo: ['A'], voce: 'Lê o caminho da tela atual (LifeOS / área / item) e clica em qualquer parte dele para subir um nível.', claude: 'Nada: é navegação. O chat usa este mesmo caminho como contexto da tela.' },
    { sel: '#btn-novo', titulo: 'Criar', tipo: ['A', 'B'], voce: 'Abre o menu de criação. "Novo pedido ao Claude" (`/`) leva o cursor ao chat; "Capturar algo" (`c`) abre a captura rápida, que guarda na caixa de entrada; "Novo artefato" abre a janela do artefato. "Novo app" abre a entrevista. Nova skill, rotina, tarefa e nota levam à tela onde cada uma é criada.', claude: 'Faz o que for pedido (um pedido, um artefato, um app). Tarefa, nota e captura são só o front.', experimente: 'Aperte `c` e capture uma ideia.' },
    { sel: '#btn-notif', titulo: 'Notificações', tipo: ['A', 'C'], voce: 'Abre os últimos avisos; cada um leva ao resultado (a entrega) ou ao que pede atenção. São os 6 mais recentes. Ao abrir, todos ficam marcados como lidos (inclusive os que não couberam) e o número laranja some. Embaixo: "Ver todas as entregas".', claude: 'Gera os avisos quando uma entrega fica pronta ou quando algo passa de um limite. O aviso é sobre o resultado, e não sobre a skill ter rodado.' },
    { sel: '#btn-ajuda', titulo: 'Ajuda: o tour desta página', tipo: ['A'], voce: 'Abre o tour da tela em que você está, região por região (o mesmo que a tecla `?`). No cartão do tour, as setas do teclado avançam e voltam, e Esc fecha. O tour completo, por todas as telas, fica no menu do perfil.', claude: 'Nada: é só o front.' },
    { sel: '#btn-tema', titulo: 'Tema claro ou escuro', tipo: ['A'], voce: 'Troca o tema na hora. A escolha fica guardada neste navegador; sem escolha, o app segue o tema do sistema.', claude: 'Nada: é só o front.' },
    { sel: '#btn-eu', titulo: 'Perfil', tipo: ['A'], voce: 'Abre o menu do perfil: uso do plano, Configurações, Conectores, o tour completo (com o mapa das telas e de onde você parou), trocar o tema, rever as boas-vindas e o tutorial em página.', claude: 'Nada: é navegação.' },
    { sel: '#abas', titulo: 'O menu principal', tipo: ['A'], voce: 'Troca de área: Início, Agenda, Diário, E-mail, Entregas, Aprovações, Memória, Apps e Claude. O número ao lado conta o que espera você ali (tarefas abertas, e-mails que precisam de você, entregas novas, aprovações, capturas sem destino, execuções rodando). Os apps que você fixar entram antes da aba Apps, e as abas que não couberem na largura vão para o "Mais". Pelo teclado: `g` e a letra da área (`g` `e` = Entregas, `g` `m` = Memória).', claude: 'Mantém os contadores em dia: eles mudam quando uma execução termina.' },
    { sel: '#abas a[data-fixado]', titulo: 'Um app fixado no menu', tipo: ['A'], voce: 'Abre direto o app que você fixou (pelo alfinete, na tela Apps). Os fixados ficam antes da aba Apps, na ordem em que foram fixados; dentro do app, é a aba dele que acende.', claude: 'Nada: é navegação.' },
    { sel: '#abas-mais', titulo: 'Mais', tipo: ['A'], voce: 'Quando as abas não cabem na largura, as últimas vêm para cá: clique para abrir a lista. O número é a soma dos contadores das abas escondidas, e o "Mais" acende quando a tela atual está dentro dele.', claude: 'Nada: é navegação.' },
    { sel: '#chat-form', titulo: 'O chat flutuante do Claude', tipo: ['B'], voce: 'Fala com o Claude de qualquer tela: escreve e aperta Enter. Um pedido com verbo ("resuma", "planeje", "monte") vira uma execução, e o resultado chega em Entregas com um aviso aqui mesmo. Uma pergunta é respondida na conversa, com botões para aprofundar ou virar tarefa. As sugestões que você aciona nas telas (por exemplo, resolver um conflito da agenda) também se resolvem aqui, com botões de aplicar. Para focar o chat: `/` ou Ctrl+K.', claude: 'Lê o pedido, o contexto da tela e a memória, faz o trabalho e deixa o resultado em Entregas.', como: '`claude -p "<pedido>"` com o contexto da tela e a pasta da memória como diretório de trabalho' },
    { sel: '#chat-mais', titulo: 'Anexar', tipo: ['A', 'B'], voce: 'Abre o menu de anexos: Arquivos, Imagens, Memória (escolher uma nota como referência) e Artefato (abre a janela "Novo artefato" com o texto que estiver na barra). Também dá para colar um arquivo ou uma imagem da área de transferência, ou arrastar arquivos para qualquer lugar da janela. Cada anexo aparece acima da barra, com um × para tirar.', claude: 'Lê os anexos antes de responder e diz o que tirou de cada um.' },
    { sel: '#chat-ctx', titulo: 'O contexto da tela', tipo: ['A', 'B'], voce: 'Mostra a tela que vai junto com a mensagem (o nome dela, com o que está aberto). Clique para ligar ou desligar: desligado, o Claude olha o LifeOS inteiro, sem partir desta tela.', claude: 'Usa a tela como ponto de partida ("isto" é o que você está vendo), mas sempre tem a memória inteira à mão.' },
    { sel: '#chat-in', titulo: 'A mensagem e as skills', tipo: ['B'], voce: 'Escreve a mensagem. Começando com `/`, abre acima a lista das skills: as setas escolhem, Tab ou Enter completam o nome, Esc fecha a lista, e você escreve o resto do pedido. Com o chat em foco aparece, à direita, o modelo deste pedido (Sonnet, Opus, Haiku ou Fable): clique para trocar.', claude: 'Roda a skill pedida no modelo escolhido. Skill não define modelo: no pedido avulso vale o do chat; na rotina, o da rotina.', experimente: 'Digite `/` e veja a lista de skills.' },
    { sel: '#chat-mic', titulo: 'Gravar áudio', tipo: ['A', 'B'], voce: 'Grava um áudio. Para enviar, é só apertar Enter ou o botão de enviar durante a gravação: ela para e o áudio vai junto. Clicar de novo no microfone para a gravação sem enviar, e o áudio fica como anexo. Uma mensagem só de áudio mostra apenas o anexo.', claude: 'Transcreve o áudio e responde como a uma mensagem escrita.' },
    { sel: '#chat-modelo', titulo: 'O modelo do pedido', tipo: ['A'], voce: 'Clica para trocar o modelo deste pedido (Sonnet, Opus, Haiku ou Fable). O botão aparece quando o chat está em foco. No pedido avulso vale o modelo que está aqui; na rotina, o modelo que a rotina define.', claude: 'Trabalha no modelo escolhido.' },
    { sel: '#chat-env', titulo: 'Enviar', tipo: ['B'], voce: 'Envia a mensagem (o mesmo que Enter).', claude: 'Começa a responder; a conversa abre acima da barra.' },
    { sel: '#chat-min', titulo: 'Minimizar o chat', tipo: ['A'], voce: 'Recolhe o chat para a bolinha do Claude, no canto de baixo à direita; clicar nela (ou `/`) traz o chat de volta. Fica lembrado entre as visitas. Com a conversa aberta, o cabeçalho dela tem "Nova conversa" e "Recolher".', claude: 'Nada: é só o front.' },
    { sel: '#chat-painel', titulo: 'A conversa', tipo: ['B'], voce: 'Lê a conversa com o Claude, acima da barra. No cabeçalho dela: "Nova conversa" (o +) limpa e começa outra, e a seta recolhe o painel; clicar na barra abre de novo. Os botões dentro de uma resposta (aplicar uma sugestão, virar tarefa) agem na hora.', claude: 'Responde aqui e, quando um pedido feito pelo chat fica pronto, avisa com um atalho para a entrega.' },
    { sel: '#chat-bolinha', titulo: 'A bolinha do Claude', tipo: ['A'], voce: 'Com o chat minimizado, clica na bolinha (ou aperta `/`) para trazê-lo de volta, com a conversa onde parou.', claude: 'Quando um pedido feito pelo chat fica pronto com o chat minimizado, a bolinha ganha um ponto.' },
  ] };
try { const ob = await import('./onboarding.js'); ob.definirTourDaCasca(TOUR_CASCA); ob.ligar(app); } catch (err) { console.warn('onboarding', err); }
addEventListener('hashchange', renderizar);
loja.em('muda', () => desenharAbas());
loja.em('notif', () => desenharAbas());
// resultado pronto: o aviso anuncia a entrega e leva a ela (se você já não estiver nela)
loja.em('entrega', (e) => { const r = e.detail; if (r && rotaAtual !== 'entregas/' + r.id) toast(`<b>${esc(r.entrega.titulo)}</b> <a href="#/entregas/${r.id}">Abrir</a>`, 6000); });
// hidratar antes de desenhar: os dados reais chegam da ponte (sem ponte, segue com o que já tem)
try { await loja.carregar(); } catch (err) { console.warn('[ponte]', err); }
renderizar();
