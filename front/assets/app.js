// LifeOS v2 — a casca: cabeçalho global, abas, roteador por hash, paleta de comando, tema, menus e avisos.
// As páginas ficam em assets/paginas/*.js e se registram exportando `paginas` (ver docs/arquitetura.md).
import { svg, hidratar } from './icons.js';
import { loja } from './loja.js';
import { capturar, entradaPendente } from './dados/cofre.js';
import { DOMINIOS, dominio } from './dados/dominios.js';
import { precisamDeVoce } from './dados/email.js';
import { APPS, fixados } from './paginas/_apps.js';
import { ponte } from './ponte.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// escapa também `>` e as aspas: `esc` é usado dentro de atributos em muitas páginas (revisão de segurança de 29/11)
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** Para valor de atributo (`title="…"`, `data-x="…"`): escapa também as aspas. */
const escA = (s = '') => esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const LIGADA = ponte.ligada;

// ------------------------------------------------------------------ texto que vem de fora (Claude, conectores, ponte)
// Nada que vem do Claude entra como HTML cru. O aviso da ponte é `<b>título</b><br>texto` com o conteúdo já escapado:
// só `<b>`, `</b>` e `<br>`, sem atributos, passam (lista branca); o resto vira texto. As entidades são lidas e
// escapadas de novo, então `&lt;img…&gt;` continua texto e um `<img onerror>` cru também.
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", nbsp: ' ' };
const desentidade = (s) => s.replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (_, e) => ENTIDADES[e]);
const PEDACOS_DO_AVISO = /(<\/?b>|<br\s*\/?>)/i;
function htmlRestrito(txt = '') {
  return String(txt).split(PEDACOS_DO_AVISO).map((p, k) => (k % 2 ? (/^<br/i.test(p) ? '<br>' : p.toLowerCase()) : esc(desentidade(p)))).join('');
}
/** O mesmo aviso como texto puro (Web Notifications): `[título, resto]`. */
function textoDoAviso(txt = '') {
  const partes = String(txt).split(/<br\s*\/?>/i).map((p) => desentidade(p.replace(/<[^>]*>/g, '')).trim()).filter(Boolean);
  return [partes[0] || 'LifeOS', partes.slice(1).join(' ')];
}
/** O Markdown das respostas do Claude, sanitizado: escapa tudo e só então aplica negrito, itálico, código, títulos, listas e quebras. */
function mdSeguro(md = '') {
  const linhas = esc(String(md).replace(/\r/g, '')).split('\n');
  const inline = (s) => s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  const saida = []; let lista = false;
  for (const l of linhas) {
    const item = /^\s*[-*]\s+(.*)$/.exec(l), tit = /^#{1,4}\s+(.*)$/.exec(l);
    if (item) { if (!lista) { saida.push('<ul>'); lista = true; } saida.push(`<li>${inline(item[1])}</li>`); continue; }
    if (lista) { saida.push('</ul>'); lista = false; }
    if (tit) saida.push(`<b class="chat-tit">${inline(tit[1])}</b>`);
    else if (l.trim()) saida.push(`<p>${inline(l)}</p>`);
  }
  if (lista) saida.push('</ul>');
  return saida.join('');
}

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
  interrompida: ['parc', 'atencao', 'Interrompida'], // a ponte reiniciou no meio; a aprovação, se havia, continua pendente
};
const st = (estado) => { const [ic, cls, nome] = ESTADOS[estado] || ESTADOS.fila; return `<span title="${nome}">${svg(ic, 'st ' + cls)}</span>`; };

function toast(html, ms = 3200, { erro = false } = {}) {
  const t = document.createElement('div');
  t.className = 'toast' + (erro ? ' erro' : '');
  if (erro) t.setAttribute('role', 'alert');
  t.innerHTML = svg(erro ? 'info' : 'sparkle') + `<span>${html}</span>`;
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
    if (mol.every((m, i) => (m[0] === ':' ? ((params[m.slice(1)] = decodificar(partes[i])), true) : m === partes[i]))) return { p, params };
  }
  return null;
}

/** `decodeURIComponent` sem quebrar a tela: um `%` malformado no hash fica como veio. */
function decodificar(x) { try { return decodeURIComponent(x); } catch { return x; } }

let limpar = null, rotaAtual = '', tourAtual = null;
function ir(caminho) { location.hash = '#/' + String(caminho).replace(/^#?\/?/, ''); }
function renderizar() {
  const caminho = location.hash.replace(/^#\/?/, '').split('?')[0];
  for (const [de, para] of MUDOU) if (de.test(caminho)) { location.replace('#/' + caminho.replace(de, para).replace(/undefined$/, '')); return; }
  if (loja.lente && caminho.split('/')[0] !== rotaAtual.split('/')[0]) loja.lente = null; // o filtro de domínio vale só na tela em que foi escolhido
  rotaAtual = caminho;
  try { limpar?.(); } catch (e) { console.error(e); }
  limpar = null; CH.abertos = []; // o que a página nova abrir, ela declara com app.aberto()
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
  const fx = fixadosAgora().map((id) => APPS.find((x) => x.id === id)).filter(Boolean);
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
  const nn = loja.notificacoes.filter((x) => !x.lida).length;
  $('#n-notif').hidden = !nn; $('#n-notif').textContent = nn;
  $('#topo-demo').hidden = loja.motor !== 'simulado';
}

// ------------------------------------------------------------------ preferências da ponte (apps fixados, horário de silêncio)
// Com a ponte, a lista de apps fixados mora em `.lifeos/preferencias.json` (chave `apps_fixados`), para valer em
// qualquer navegador; sem ela, no localStorage (`lifeos-apps-fixados`, de paginas/_apps.js).
let PREFS = {};
const prefs = () => loja.estadoDaPonte?.preferencias || PREFS;
function fixadosAgora() {
  const p = prefs().apps_fixados;
  return LIGADA && Array.isArray(p) ? p.filter((x) => typeof x === 'string') : fixados();
}
async function lerPreferencias() {
  if (!LIGADA) return;
  try { PREFS = (await ponte.get('/api/preferencias')) || {}; if (loja.estadoDaPonte) loja.estadoDaPonte.preferencias = PREFS; } catch { /* fica com o que veio no estado */ }
  const p = prefs().apps_fixados;
  if (Array.isArray(p)) { try { localStorage.setItem('lifeos-apps-fixados', JSON.stringify(p)); } catch { /* ok */ } } // a tela Apps lê os alfinetes daqui
}
// a tela Apps fixou ou soltou um app: com a ponte, a lista vai para as preferências (otimista; desfaz se a ponte recusar)
async function guardarFixados(e) {
  if (!LIGADA) return;
  const lista = Array.isArray(e?.detail) ? e.detail : fixados();
  const antes = prefs().apps_fixados;
  if (JSON.stringify(antes) === JSON.stringify(lista)) return;
  const p = prefs(); p.apps_fixados = lista; desenharAbas();
  try { await ponte.put('/api/preferencias', { apps_fixados: lista }); } catch (err) {
    if (antes === undefined) delete p.apps_fixados; else p.apps_fixados = antes;
    try { localStorage.setItem('lifeos-apps-fixados', JSON.stringify(antes || [])); } catch { /* ok */ }
    desenharAbas(); toast(`Não deu para guardar os apps fixados: ${esc(err.message)}`, 5000, { erro: true });
  }
}
/** O horário de silêncio (`notificacoes.silencio` nas preferências): `{ inicio: '22:00', fim: '07:00' }`, `"22:00-07:00"` ou `['22:00', '07:00']`. Sem a chave, não há silêncio. */
function emSilencio(agora = new Date()) {
  const p = prefs();
  const s = p['notificacoes.silencio'] ?? p.notificacoes?.silencio;
  if (!s || s.ligado === false) return false;
  const [ini, fim] = Array.isArray(s) ? s : typeof s === 'string' ? s.split(/\s*[-–]\s*/) : [s.inicio ?? s.de, s.fim ?? s.ate];
  const min = (h) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
  const a = min(ini), b = min(fim); if (a === null || b === null || a === b) return false;
  const t = agora.getHours() * 60 + agora.getMinutes();
  return a < b ? t >= a && t < b : t >= a || t < b; // atravessa a meia-noite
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
document.addEventListener('lifeos:apps-fixados', (e) => { desenharAbas(); guardarFixados(e); });

// ------------------------------------------------------------------ captura rápida: joga na caixa de entrada sem decidir onde vai
// Com a ponte: `POST /api/captura` grava `entrada/<data>-<slug>.md` (otimista: o aviso sai na hora; se a ponte recusar,
// o aviso de erro traz o texto de volta para a janela).
function guardar(texto) {
  if (LIGADA) {
    toast('Guardado na caixa de entrada. <a href="#/memoria/entrada">Abrir</a>');
    ponte.post('/api/captura', { texto, origem: 'captura' }).then(() => desenharAbas(), (e) => {
      toast(`A captura não foi guardada: ${esc(e.message)} <button type="button" class="btn p" data-recapturar>Tentar de novo</button>`, 8000, { erro: true });
      ultimaCaptura = texto;
    });
    return;
  }
  if (!capturar(texto)) return;
  toast('Guardado na caixa de entrada. <a href="#/memoria/entrada">Abrir</a>');
  desenharAbas();
}
let ultimaCaptura = '';
document.addEventListener('click', (e) => { if (e.target.closest('[data-recapturar]')) { e.target.closest('.toast')?.remove(); abrirCaptura(ultimaCaptura); } });
function abrirCaptura(inicial = '') {
  if ($('.captura')) return;
  const j = janela(`<div class="janela-cab">${svg('inbox')}<b>Capturar</b><span class="suave p">vai para a caixa de entrada; o Claude sugere o destino depois</span></div>
    <div class="janela-corpo"><textarea class="entrada" id="cap-txt" rows="4" placeholder="Uma ideia, um lembrete, um link, um gasto… escreva sem pensar onde guardar"></textarea></div>
    <div class="janela-pe"><span class="suave p"><kbd>Ctrl</kbd> <kbd>Enter</kbd> guarda</span><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="cap-ok">Guardar</button></div>`, { classe: 'captura' });
  const t = $('#cap-txt', j.el);
  if (inicial) t.value = inicial;
  const ok = () => { const v = t.value.trim(); if (!v) { t.focus(); return; } j.fechar(); guardar(v); };
  $('#cap-ok', j.el).addEventListener('click', ok);
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ok(); } });
  t.focus();
}

// ------------------------------------------------------------------ o chat com o Claude, embaixo e no meio da tela
// Vê o LifeOS inteiro e, além disso, a tela em que você está (a etiqueta à esquerda; dá para tirar).
// - Com a ponte: cada envio é uma execução (`POST /api/execucoes`) na sessão da conversa (`sessao`, que volta da
//   execução; "Nova conversa" descarta). O texto chega aos poucos pelo SSE da execução, as etapas aparecem resumidas,
//   uma pergunta do Claude (`AskUserQuestion`) vira botões, "Parar" cancela, e o "Pronto" leva à entrega.
// - Sem a ponte: o protótipo (o `VERBO` separa pedido de pergunta, `responder()` monta a resposta, o áudio é simulado).
const MODELOS = LIGADA ? [['Sonnet', 'sonnet'], ['Opus', 'opus'], ['Haiku', 'haiku'], ['Fable', 'fable']]
  : [['Sonnet 5.5', 'sonnet'], ['Opus 5.5', 'opus'], ['Haiku 5.5', 'haiku'], ['Fable 5.2', 'fable']];
let modeloPedido = 0;
const nomeDoModelo = () => MODELOS[modeloPedido][0];
const CH = { comTela: true, conversa: [], aberto: false, foco: 0, itens: [], runs: new Map(), sessao: null, geracao: 0, abertos: [] };
document.body.insertAdjacentHTML('beforeend', `<div class="chat" id="chat" data-tour="topo.comando">
  <section class="chat-painel" id="chat-painel" hidden aria-label="Conversa com o Claude">
    <div class="chat-cab">${svg('sparkle')}<b>Claude</b><span class="chat-cab-ctx" id="chat-cab-ctx"></span>
      <button class="btn-ic nu" id="chat-nova" title="Nova conversa">${svg('plus')}</button><button class="btn-ic nu" id="chat-rec" title="Recolher a conversa">${svg('chevdown')}</button></div>
    <div class="chat-msgs" id="chat-msgs" aria-live="polite"></div></section>
  <div class="chat-sug" id="chat-sug" hidden></div>
  <div class="chat-anexos" id="chat-anexos" hidden></div>
  <form class="chat-barra" id="chat-form" autocomplete="off">
    <button type="button" class="btn-ic nu chat-mais" id="chat-mais" title="Anexar: arquivos, imagens, uma nota da Memória ou pedir um artefato">${svg('plus')}</button>
    <button type="button" class="chat-ctx" id="chat-ctx"></button>
    <input id="chat-in" placeholder="Pergunte ao Claude ou peça algo…" spellcheck="false" aria-label="Mensagem para o Claude">
    <span class="chat-grava" id="chat-grava" hidden><i></i><b id="chat-grava-t">0:00</b><span class="chat-onda">${'<em></em>'.repeat(14)}</span><span id="chat-grava-txt">gravando · envie quando terminar</span></span>
    <button type="button" class="btn-ic nu chat-mic" id="chat-mic" title="Gravar áudio">${svg('mic')}</button>
    <button type="button" class="chat-modelo" id="chat-modelo" title="Modelo deste pedido">${nomeDoModelo()}</button>
    <kbd class="chat-kbd">/</kbd><button class="btn-ic chat-env" id="chat-env" title="Enviar">${svg('send')}</button>
    <button type="button" class="btn-ic chat-env chat-parar" id="chat-parar" title="Parar a resposta (cancela a execução)" hidden>${svg('parc')}</button>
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
/**
 * Os caminhos (no cofre) do que está aberto nesta tela, para o campo `contexto` do pedido: o que a página declarou
 * com `app.aberto([...])` e o que dá para tirar da rota (a nota da Memória, o dia do Diário, a entrega, a skill, a rotina).
 */
function caminhosAbertos() {
  const c = new Set(CH.abertos);
  const p = rotaAtual.split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (p[0] === 'memoria' && p.length > 1 && p[1] !== 'artefatos' && /\.(md|ya?ml|json|jsonl|csv|txt)$/i.test(p[p.length - 1])) c.add(p.slice(1).join('/'));
  if (p[0] === 'diario') c.add(`diario/${/^\d{4}-\d{2}-\d{2}$/.test(p[1] || '') ? p[1] : loja.hoje()}.md`);
  if (p[0] === 'entregas' && p[1]) { const en = loja.exec(p[1])?.entrega; if (en?.caminho) c.add(en.caminho); }
  if (p[0] === 'skills' && p[1]) c.add(`.claude/skills/${p[1]}/SKILL.md`);
  if (p[0] === 'rotinas' && p[1]) { const r = loja.rotinas.find((x) => x.id === p[1]); if (r?.arquivo) c.add(r.arquivo); }
  return [...c].filter((x) => typeof x === 'string' && x).slice(0, 20);
}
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
  CH.itens = loja.skills.filter((sk) => sk?.nome && (!q || sk.nome.slice(1).toLowerCase().includes(q) || (sk.desc || '').toLowerCase().includes(q)))
    .sort((a, b) => (b.nome.slice(1).startsWith(q) - a.nome.slice(1).startsWith(q)) || (b.usos || 0) - (a.usos || 0));
  CH.foco = Math.min(CH.foco, Math.max(0, CH.itens.length - 1));
  box.hidden = false;
  box.innerHTML = `<div class="chat-sug-t">Skills<small>rodam no ${esc(nomeDoModelo())}, o modelo escolhido aqui</small></div>${CH.itens.map((sk, k) => `<button type="button" class="${k === CH.foco ? 'foco' : ''}" data-k="${k}">${svg('zap')}<span><code>${esc(sk.nome)}</code> ${esc(sk.desc || '')}</span></button>`).join('')
    || '<p class="p suave" style="padding:8px 10px">Nenhuma skill com esse nome.</p>'}
    <div class="chat-sug-pe"><span><kbd>↑</kbd> <kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> ou <kbd>Tab</kbd> completar</span><span><kbd>Esc</kbd> fechar</span></div>`;
  box.querySelector('.foco')?.scrollIntoView({ block: 'nearest' });
}
// completa a skill escolhida na barra (você pode escrever mais depois do nome antes de enviar)
function completarSkill(k = CH.foco) { const sk = CH.itens[k]; if (!sk) return false; chatIn.value = sk.nome + ' '; CH.itens = []; $('#chat-sug').hidden = true; chatIn.focus(); return true; }
const fecharSug = () => { $('#chat-sug').hidden = true; };

// ---------------------------------------------------------------- a conversa: desenhar (sempre com escape)
const TERMINAIS = new Set(['feito', 'erro', 'cancelado', 'interrompida']);
const IC_ETAPA = { feito: ['okc', ''], rodando: ['giro', 'gira'], erro: ['xc', ''], aguardando: ['relc', ''], fila: ['pontoc', ''] };
const novoRun = () => ({ estado: 'enviando', texto: '', fimTexto: '', etapas: [], pergunta: null, escolhas: {}, respondendo: false, respostas: [], aprovacao: null, entrega: null, erro: null });
/** As perguntas do `AskUserQuestion`: `{ questions: [{ question, header, options: [{ label, description }], multiSelect }] }`. */
function perguntasDe(p) {
  const lista = Array.isArray(p?.questions) ? p.questions : Array.isArray(p) ? p : p?.question ? [p] : [];
  return lista.map((q) => ({ question: String(q.question ?? q.pergunta ?? ''), header: q.header ? String(q.header) : '', multiSelect: !!q.multiSelect,
    options: (Array.isArray(q.options) ? q.options : []).map((o) => (typeof o === 'string' ? { label: o, description: '' } : { label: String(o.label ?? ''), description: String(o.description ?? '') })) }));
}
function htmlDaExecucao(m) {
  const r = m.run, id = m.exec, terminal = TERMINAIS.has(r.estado), partes = [];
  if (r.texto) partes.push(`<div class="chat-texto">${mdSeguro(r.texto)}</div>`);
  else if (terminal && r.estado === 'feito' && r.fimTexto && !r.entrega) partes.push(`<div class="chat-texto">${mdSeguro(r.fimTexto)}</div>`);
  else if (!terminal && !r.pergunta) {
    const fala = r.estado === 'enviando' ? (m.comAnexos ? 'enviando os anexos…' : 'enviando…') : r.estado === 'fila' ? 'na fila: outras duas execuções estão rodando…' : r.estado === 'aguardando' ? 'esperando o seu ok…' : 'pensando…';
    partes.push(`<span class="chat-pensa">${svg('giro', 'gira')}${fala}</span>`);
  }
  for (const x of r.respostas) partes.push(`<p class="chat-respondeu">${svg('check')}você respondeu: <b>${esc(x)}</b></p>`);
  if (r.pergunta) {
    const qs = perguntasDe(r.pergunta.perguntas), multi = qs.some((q) => q.multiSelect);
    partes.push(`<div class="chat-pergunta" data-tour="chat.pergunta">${qs.map((q, i) => `<div class="chat-perg">${q.header ? `<small>${esc(q.header)}</small>` : ''}<b>${esc(q.question)}</b>
      <div class="chat-opcoes">${q.options.map((o, j) => `<button type="button" class="btn p ${(r.escolhas[i] || []).includes(o.label) ? 'on' : ''}" data-chat-resp="${escA(id)}" data-q="${i}" data-o="${j}"${o.description ? ` title="${escA(o.description)}"` : ''}${r.respondendo ? ' disabled' : ''}>${esc(o.label)}</button>`).join('')}</div></div>`).join('')}
      ${multi ? `<button type="button" class="btn p pri" data-chat-resp-ok="${escA(id)}"${r.respondendo ? ' disabled' : ''}>${svg('send')}Responder</button>` : ''}
      <small class="suave">${r.respondendo ? 'mandando a sua resposta…' : 'ou escreva a resposta na barra e aperte Enter'}</small></div>`);
  }
  if (r.etapas.length) {
    const vis = r.etapas.slice(-6), fora = r.etapas.length - vis.length;
    partes.push(`<div class="chat-etapas" title="As etapas desta execução">${fora ? `<span class="chat-etapa">+${fora}</span>` : ''}${vis.map((e) => { const [ic, cls] = IC_ETAPA[e.estado] || IC_ETAPA.fila; return `<span class="chat-etapa ${esc(e.estado)}">${svg(ic, cls)}${esc(e.nome)}</span>`; }).join('')}</div>`);
  }
  if (r.aprovacao) partes.push(`<p class="chat-parou">${svg('relc')}Parou para o seu ok: <b>${esc(r.aprovacao)}</b> <a href="#/aprovacoes/${escA(id)}">Abrir em Aprovações</a></p>`);
  if (r.estado === 'erro') partes.push(`<p class="chat-erro">${svg('xc')}Não deu certo: ${esc(r.erro || 'a execução falhou.')}</p>`);
  if (r.estado === 'cancelado') partes.push(`<p class="chat-parou">${svg('parc')}Parado. Nada mais foi feito.</p>`);
  if (r.estado === 'interrompida') partes.push(`<p class="chat-erro">${svg('parc')}A ponte reiniciou no meio desta execução. <a href="#/atividade/${escA(id)}">Ver a execução</a></p>`);
  if (id && !terminal && r.estado !== 'enviando') partes.push(`<div class="chat-rodape"><button type="button" class="btn p chat-parar-m" data-chat-parar="${escA(id)}">${svg('parc')}Parar</button><a href="#/atividade/${escA(id)}">ver a execução</a></div>`);
  return `<div class="chat-m claude" data-exec="${escA(id || '')}"><span class="avatar p claude">${svg('sparkle')}</span><div>${partes.join('')}</div></div>`;
}
function desenharConversa({ rolar = true } = {}) {
  const p = $('#chat-painel'); p.hidden = !CH.aberto || !CH.conversa.length;
  $('#chat').classList.toggle('conversando', !p.hidden);
  const msgs = $('#chat-msgs'), perto = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
  msgs.innerHTML = CH.conversa.map((m) => (m.quem === 'v'
    ? `<div class="chat-m eu">${m.anexos?.length ? `<div class="chat-m-anexos">${m.anexos.map((a) => (a.url ? `<img src="${escA(a.url)}" alt="${escA(a.nome)}" title="${escA(a.nome)}">` : `<span>${svg(TIPO_IC[a.tipo] || 'file')}${esc(a.nome)}</span>`)).join('')}</div>` : ''}${m.txt ? `<div>${esc(m.txt)}</div>` : ''}${m.ctx ? `<small>${svg('olho')}${esc(m.ctx)}</small>` : ''}</div>`
    : m.run ? htmlDaExecucao(m)
      : `<div class="chat-m claude"><span class="avatar p claude">${svg('sparkle')}</span><div>${m.html}</div></div>`)).join('');
  if (rolar || perto) msgs.scrollTop = msgs.scrollHeight;
  desenharEnviar();
}
let conversaAgendada = false;
function agendarConversa() {
  if (conversaAgendada) return;
  conversaAgendada = true;
  requestAnimationFrame(() => { conversaAgendada = false; desenharConversa({ rolar: false }); guardarConversa(); });
}
// a conversa fica guardada (com a ponte): recarregar a página continua de onde parou, na mesma sessão
const CHAVE_CONVERSA = 'lifeos-chat-conversa';
let guardarT = 0;
function guardarConversa({ agora = false } = {}) {
  if (!LIGADA || (guardarT && !agora)) return; // no máximo uma gravação a cada 300 ms, mesmo com o texto chegando sem parar
  clearTimeout(guardarT);
  const gravar = () => {
    guardarT = 0;
    const conversa = CH.conversa.slice(-60).map((m) => (m.quem === 'v' ? { quem: 'v', txt: m.txt, ctx: m.ctx, anexos: (m.anexos || []).map(({ tipo, nome, info }) => ({ tipo, nome, info })) }
      : m.run ? { quem: 'c', exec: m.exec, run: { ...m.run, respondendo: false } } : { quem: 'c', html: String(m.html).replace(/<div class="chat-acoes">[\s\S]*<\/div>$/, '') }));
    try { localStorage.setItem(CHAVE_CONVERSA, JSON.stringify({ sessao: CH.sessao, conversa })); } catch { /* fica só nesta visita */ }
  };
  if (agora) gravar(); else guardarT = setTimeout(gravar, 300);
}
addEventListener('pagehide', () => guardarConversa({ agora: true }));
function restaurarConversa() {
  if (!LIGADA) return;
  let g = null;
  try { g = JSON.parse(localStorage.getItem(CHAVE_CONVERSA) || 'null'); } catch { /* nada guardado */ }
  if (!g || !Array.isArray(g.conversa) || CH.conversa.length) return;
  CH.sessao = typeof g.sessao === 'string' ? g.sessao : null;
  // o que veio do armazenamento passa pelo mesmo escape: uma mensagem guardada nunca vira HTML do Claude
  CH.conversa = g.conversa.filter((m) => m && (m.quem === 'v' || m.quem === 'c')).map((m) => (m.quem === 'v' ? { quem: 'v', txt: String(m.txt || ''), ctx: String(m.ctx || ''), anexos: Array.isArray(m.anexos) ? m.anexos : [] }
    : m.run ? { quem: 'c', exec: m.exec ? String(m.exec) : null, run: { ...novoRun(), ...m.run, escolhas: {}, respondendo: false }, geracao: CH.geracao } : { quem: 'c', html: String(m.html || '') }));
  for (const m of CH.conversa) if (m.run && m.exec && !TERMINAIS.has(m.run.estado)) { CH.runs.set(m.exec, true); acompanhar(m); }
  desenharConversa();
}

// ---------------------------------------------------------------- com a ponte: cada envio é uma execução
const FONTES = new Map(); // execução → fecha o SSE dela
/** Assina o SSE da execução; ele manda o passo a passo desde o começo, então o estado da mensagem é refeito do zero. */
function acompanhar(m) {
  if (!m.exec || FONTES.has(m.exec)) return;
  m.run = { ...novoRun(), estado: 'fila' };
  FONTES.set(m.exec, ponte.execucao(m.exec, (ev) => aplicarNoChat(m, ev)));
}
function pararDeAcompanhar(id) { FONTES.get(id)?.(); FONTES.delete(id); }
function etapaNoChat(r, id, nome) { let e = r.etapas.find((x) => x.id === id); if (!e) { e = { id, nome: nome || id, estado: 'fila' }; r.etapas.push(e); } if (nome) e.nome = nome; return e; }
function respostaEmTexto(resp) {
  const a = resp?.answers ?? resp;
  if (typeof a === 'string') return a;
  if (a && typeof a === 'object') return Object.values(a).map((v) => (Array.isArray(v) ? v.join(', ') : String(v))).join(' · ');
  return '';
}
function aplicarNoChat(m, ev) {
  const r = m.run;
  switch (ev.tipo) {
    case 'inicio':
      if (ev.sessao && m.geracao === CH.geracao) CH.sessao = ev.sessao;
      for (const e of ev.etapas || []) etapaNoChat(r, e.id, e.nome);
      break;
    case 'etapa_abriu': etapaNoChat(r, ev.etapa.id, ev.etapa.nome).estado = 'rodando'; break;
    case 'etapa_fechou': etapaNoChat(r, ev.etapa).estado = ev.estado; break;
    case 'texto': r.texto += ev.delta || ''; break;
    case 'pergunta': {
      r.pergunta = { id: ev.id, perguntas: ev.perguntas }; r.escolhas = {}; r.respondendo = false;
      const e = [...r.etapas].reverse().find((x) => x.estado === 'rodando'); if (e) e.estado = 'aguardando';
      if (CH.min) $('#chat-bolinha em').hidden = false;
      CH.aberto = true;
      break;
    }
    case 'resposta': r.pergunta = null; r.respondendo = false; { const t = respostaEmTexto(ev.respostas); if (t) r.respostas.push(t); } break;
    case 'aprovacao': r.aprovacao = ev.resumo || 'uma ação fora do LifeOS'; break;
    case 'decisao': r.aprovacao = null; break;
    case 'entrega': r.entrega = ev.entrega; break;
    case 'erro': r.erro = ev.mensagem; break;
    case 'fim':
      if (ev.sessao && m.geracao === CH.geracao) CH.sessao = ev.sessao;
      if (ev.texto) r.fimTexto = ev.texto;
      break;
    case 'estado':
      r.estado = ev.estado;
      if (ev.erro) r.erro = ev.erro;
      if (TERMINAIS.has(ev.estado)) {
        r.pergunta = null;
        for (const e of r.etapas) if (e.estado === 'rodando' || e.estado === 'aguardando') e.estado = ev.estado === 'feito' ? 'feito' : 'erro';
        setTimeout(() => pararDeAcompanhar(m.exec), 400);
      }
      break;
  }
  agendarConversa();
}
async function subirAnexos(arquivos) {
  const fd = new FormData();
  for (const f of arquivos) fd.append('arquivos', f, f.name || 'anexo');
  const r = await ponte.api('POST', '/api/anexos', fd);
  return r?.caminhos || [];
}
const perguntaPendente = () => [...CH.conversa].reverse().find((m) => m.run?.pergunta && !m.run.respondendo);
async function enviarResposta(m, answers, mostrar) {
  const r = m.run; if (!r.pergunta || r.respondendo) return;
  r.respondendo = true; agendarConversa();
  try {
    await ponte.post(`/api/execucoes/${encodeURIComponent(m.exec)}/responder`, { pergunta: r.pergunta.id, respostas: { answers } });
  } catch (e) {
    r.respondendo = false; agendarConversa();
    toast(`A resposta não chegou ao Claude: ${esc(e.message)}`, 6000, { erro: true });
    if (mostrar) chatIn.value = mostrar;
  }
}
/** Um clique numa opção: numa pergunta simples, já responde; com escolha múltipla, marca e espera o "Responder". */
function escolherOpcao(m, i, j) {
  const r = m.run, qs = perguntasDe(r.pergunta?.perguntas), q = qs[i], o = q?.options[j]; if (!o) return;
  const atual = r.escolhas[i] || [];
  r.escolhas[i] = q.multiSelect ? (atual.includes(o.label) ? atual.filter((x) => x !== o.label) : [...atual, o.label]) : [o.label];
  if (qs.some((x) => x.multiSelect) || qs.some((_, k) => !(r.escolhas[k] || []).length)) { agendarConversa(); return; }
  enviarResposta(m, Object.fromEntries(qs.map((x, k) => [x.question, r.escolhas[k][0]])));
}
function confirmarEscolhas(m) {
  const r = m.run, qs = perguntasDe(r.pergunta?.perguntas);
  if (qs.some((_, k) => !(r.escolhas[k] || []).length)) { toast('Escolha uma opção em cada pergunta.'); return; }
  enviarResposta(m, Object.fromEntries(qs.map((x, k) => [x.question, x.multiSelect ? r.escolhas[k] : r.escolhas[k][0]])));
}
/** Envia pela ponte. `origem: 'sugestao'` quando vem de "Pode aplicar" numa sugestão discutida. */
async function conversarReal(q, { origem = 'voce', sessao = CH.sessao, balao = true } = {}) {
  const anexos = CH.anexos.splice(0);
  const texto = String(q || '').trim();
  const pend = !anexos.length && texto && balao ? perguntaPendente() : null;
  if (pend) { // o Claude perguntou: o que você escreve é a resposta
    const qs = perguntasDe(pend.run.pergunta.perguntas);
    chatIn.value = ''; fecharSug();
    enviarResposta(pend, Object.fromEntries((qs.length ? qs : [{ question: 'resposta' }]).map((x) => [x.question, texto])), texto);
    return;
  }
  const txt = texto || (anexos.length ? 'O que você tira disto?' : ''); if (!txt) return;
  const ctx = CH.comTela ? contexto() : '';
  const notas = anexos.filter((a) => a.tipo === 'nota' && a.info).map((a) => a.info);
  const arquivos = anexos.filter((a) => a.arquivo).map((a) => a.arquivo);
  if (balao) CH.conversa.push({ quem: 'v', txt: texto, ctx, anexos: anexos.map(({ tipo, nome, info, url }) => ({ tipo, nome, info, url })) });
  const m = { quem: 'c', exec: null, run: novoRun(), geracao: CH.geracao, comAnexos: arquivos.length > 0 };
  CH.conversa.push(m);
  CH.aberto = true; chatIn.value = ''; fecharSug(); desenharAnexos(); desenharConversa(); guardarConversa();
  await loja.hidratada();
  let caminhos = [];
  if (arquivos.length) {
    try { caminhos = await subirAnexos(arquivos); } catch (e) { m.run.estado = 'erro'; m.run.erro = `os anexos não subiram (${e.message})`; agendarConversa(); return; }
  }
  const r = loja.criar(txt, { modelo: MODELOS[modeloPedido][1], origem, tela: ctx || undefined, contexto: [...(CH.comTela ? caminhosAbertos() : []), ...notas], anexos: caminhos, sessao });
  document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'pedir' }));
  const x = await r.pronto;
  if (!x) { m.run.estado = 'erro'; m.run.erro = 'o pedido não chegou ao Claude.'; agendarConversa(); return; }
  m.exec = x.id; CH.runs.set(x.id, true);
  acompanhar(m); agendarConversa();
}
/** A execução do chat que ainda está rodando (o botão Parar da barra). */
const rodandoNoChat = () => [...CH.conversa].reverse().find((m) => m.run && m.exec && !TERMINAIS.has(m.run.estado));
function desenharEnviar() {
  const parar = LIGADA && !!rodandoNoChat() && !chatIn.value.trim() && !CH.anexos.length && VOZ.estado === 'repouso';
  $('#chat-parar').hidden = !parar; $('#chat-env').hidden = parar;
}

// ---------------------------------------------------------------- sem a ponte: o protótipo
const VERBO = /^(?:(?:marque|marca|crie|cria|resuma|resume|planeje|planeja|responda|responde|fa[çc]a|faz|mande|manda|agende|organize|organiza|escreva|escreve|pague|paga|compre|compra|guarde|lembre|traduza|revise|revisa|prepare|prepara|monte|monta|rode|roda|liste|lista|compare|compara|procure|procura|pesquise|pesquisa|aplique|aplica|mova|move|cancele|cancela)(?=[\s,.:;!?]|$)|\/)/i; // palavra inteira ("Criei…" não é pedido); "/" é sempre skill
function responder(q, ctx, modelo) {
  if (VERBO.test(q)) {
    const r = loja.criar(q.startsWith('/') ? q : ctx ? `${q} (sobre ${ctx})` : q, { modelo: modelo || nomeDoModelo().split(' ')[0] });
    if (q.startsWith('/')) r.titulo = q;
    CH.runs.set(r.id, true);
    document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'pedir' }));
    return `Combinado. Estou fazendo <b>${esc(q)}</b>${ctx ? `, olhando ${esc(ctx)}` : ''}. Quando ficar pronto, o resultado chega em Entregas e eu aviso aqui.
      <a class="chat-card" href="#/entregas/${escA(r.id)}">${svg('giro', 'gira')}<span>Acompanhar o pedido</span>${svg('chevright')}</a>`;
  }
  const t = ctx ? trechoDaTela() : '', ag = loja.aguardando().length, nov = loja.novas().length, tar = loja.tarefas.filter((x) => !x.feita).length;
  return `${ctx ? `Olhando <b>${esc(ctx)}</b>${t ? `: “${esc(t)}”` : '.'}` : 'Olhando o LifeOS inteiro.'}
    <br><br>No geral: ${nov} ${nov === 1 ? 'entrega nova' : 'entregas novas'}, ${ag} ${ag === 1 ? 'coisa espera' : 'coisas esperam'} o seu ok e ${tar} tarefas abertas. Quer que eu faça algo com isso?
    <div class="chat-acoes"><button type="button" class="btn p" data-chat-faz="${escA(q)}">${svg('sparkle')}Pesquisar e responder direito</button><button type="button" class="btn p" data-chat-tarefa="${escA(q)}">${svg('calcheck')}Virar tarefa</button></div>`;
}
function conversar(q, modelo) {
  if (LIGADA) return conversarReal(q);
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
// Cada ação é `{ rotulo, ic?, pri?, fn }` (tipo A: `fn` age direto, pela ponte, e devolve o HTML da resposta, ou uma
// promessa dele) ou `{ rotulo, pedir: true | 'texto' }` (tipo B: manda "Pode aplicar" ao Claude, na mesma sessão, com
// `origem: 'sugestao'`). `sessao`, se a sugestão veio de uma execução, é a sessão dela.
const ACOES_CHAT = new Map(); let seqAcao = 0;
function discutir({ pergunta, html, acoes = [], sessao = null }) {
  if (CH.min) minimizar(false);
  const m = { quem: 'c', html: '' }, bts = acoes.map((a) => { const k = 'a' + ++seqAcao; ACOES_CHAT.set(k, { fn: a.fn, pedir: a.pedir, m, sessao, pergunta, html }); return `<button type="button" class="btn p ${a.pri ? 'pri' : ''}" data-chat-acao="${k}">${a.ic ? svg(a.ic) : ''}${esc(a.rotulo)}</button>`; }).join('');
  m.html = `${html}${bts ? `<div class="chat-acoes">${bts}</div>` : ''}`;
  CH.conversa.push({ quem: 'v', txt: pergunta, ctx: contexto() }, m);
  CH.aberto = true; desenharConversa(); guardarConversa(); chatIn.focus();
}
const textoDoHtml = (h) => { const d = document.createElement('div'); d.innerHTML = String(h); return d.innerText.replace(/\s+\n/g, '\n').trim(); };
function rodarAcao(a, rotulo) {
  CH.conversa.push({ quem: 'v', txt: rotulo });
  if (a.pedir) {
    const pede = typeof a.pedir === 'string' ? a.pedir : 'Pode aplicar';
    // sem a sessão da sugestão, o pedido leva a sugestão junto (o Claude precisa saber o que aplicar)
    const pedido = a.sessao ? pede : `${pede}.\n\nA sugestão, sobre “${a.pergunta}”:\n${textoDoHtml(a.html)}`;
    if (LIGADA) { desenharConversa(); conversarReal(pedido, { origem: 'sugestao', sessao: a.sessao || CH.sessao, balao: false }); return; }
    if (!a.fn) { const r = loja.criar(pedido, { gatilho: 'sugestão', modelo: nomeDoModelo() }); CH.runs.set(r.id, true); CH.conversa.push({ quem: 'c', html: `Combinado: estou aplicando. <a class="chat-card" href="#/entregas/${escA(r.id)}">${svg('giro', 'gira')}<span>Acompanhar</span>${svg('chevright')}</a>` }); desenharConversa(); return; }
  }
  let resp;
  try { resp = a.fn?.(); } catch (e) { resp = `<p class="chat-erro">${svg('xc')}Não deu certo: ${esc(e.message)}</p>`; }
  if (resp && typeof resp.then === 'function') {
    const m = { quem: 'c', html: `<span class="chat-pensa">${svg('giro', 'gira')}aplicando…</span>` };
    CH.conversa.push(m);
    resp.then((h) => { m.html = h || 'Feito.'; }, (e) => { m.html = `<p class="chat-erro">${svg('xc')}Não deu certo: ${esc(e?.message || 'a ponte recusou.')}</p>`; }).finally(() => { desenharConversa(); guardarConversa(); });
  } else if (resp) CH.conversa.push({ quem: 'c', html: resp });
  desenharConversa(); guardarConversa(); chatIn.focus();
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
  box.innerHTML = CH.anexos.map((a, k) => `<span class="chat-anexo ${escA(a.tipo)}">${a.url ? `<img src="${escA(a.url)}" alt="">` : svg(TIPO_IC[a.tipo] || 'file')}<span><b>${esc(a.nome)}</b><small>${esc(a.info || '')}</small></span><button type="button" data-tira-anexo="${k}" title="Tirar">${svg('x')}</button></span>`).join('');
  $('#chat').classList.toggle('com-anexo', !!CH.anexos.length);
  desenharEnviar();
}
function anexar(a) { if (CH.min) minimizar(false); CH.anexos.push(a); desenharAnexos(); chatIn.focus(); }
const LIMITE_DO_ANEXO = 20e6; // o mesmo de POST /api/anexos
function anexarArquivos(files) {
  for (const f of files) { const img = f.type.startsWith('image/');
    if (LIGADA && f.size > LIMITE_DO_ANEXO) { toast(`“${esc(f.name)}” passa de 20 MB e não foi anexado.`, 5000, { erro: true }); continue; }
    anexar({ tipo: img ? 'imagem' : f.type.startsWith('audio/') ? 'audio' : 'arquivo', nome: f.name || (img ? 'imagem colada' : 'arquivo'), info: tamTxt(f.size), url: img ? URL.createObjectURL(f) : null, ...(LIGADA ? { arquivo: f } : {}) }); }
}
$('#chat-arq').addEventListener('change', (e) => { anexarArquivos(e.target.files); e.target.value = ''; });
// as notas do cofre para "Anexar uma nota": com a ponte, a árvore do índice (`GET /api/estado` → notas); sem ela, a do protótipo
const notasDoCofre = async () => {
  const daPonte = loja.estadoDaPonte?.notas?.arquivos;
  if (LIGADA && Array.isArray(daPonte)) return daPonte;
  return (await import('./dados/memoria.js')).ARQUIVOS;
};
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
    else if (t === 'nota') notasDoCofre().then((ARQUIVOS) => {
      const j = janela(`<div class="janela-cab">${svg('book')}Anexar uma nota da Memória</div>
        <div class="janela-corpo"><input class="entrada" id="chat-nota" list="chat-notas" placeholder="Comece a digitar o nome da nota" autocomplete="off">
          <datalist id="chat-notas">${ARQUIVOS.filter((x) => String(x.c).endsWith('.md')).map((x) => `<option value="${escA(x.c)}">`).join('')}</datalist></div>
        <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="chat-nota-ok">Anexar</button></div>`);
      const inp = $('#chat-nota', j.el); inp.focus();
      const ok = () => { const c = inp.value.trim(), x = ARQUIVOS.find((y) => y.c === c || y.c.split('/').pop().replace(/\.md$/, '').toLowerCase() === c.toLowerCase()); if (!x) { toast('Escolha uma nota da lista.'); inp.focus(); return; }
        j.fechar(); anexar({ tipo: 'nota', nome: x.c.split('/').pop().replace(/\.md$/, ''), info: x.c }); };
      $('#chat-nota-ok', j.el).addEventListener('click', ok); inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); setTimeout(ok, 0); } });
    });
    else gravar(); });
});
// gravar (sem a ponte): o tempo corre e a onda mexe; parar vira um anexo de áudio simulado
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

// ---------------------------------------------------------------- o microfone de verdade (com a ponte): assets/clientes/voz.js
// Estados: repouso · sem permissão (botão riscado) · baixando o modelo (a % no botão e na faixa) · gravando (o tempo e
// a onda com o nível do microfone) · transcrevendo · erro (toast; o próximo clique prepara a voz de novo). O texto
// transcrito entra na barra, para você revisar antes de enviar: nada é enviado sozinho.
const VOZ = { mod: null, g: null, sit: null, estado: 'repouso', bloqueado: false, avisou: false, raf: 0 };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
async function ligarVoz() {
  try {
    VOZ.mod = await import('./clientes/voz.js');
    VOZ.g = VOZ.mod.gravador({ aoLimite: () => transcreverVoz() });
    VOZ.mod.acompanharVoz((s) => { VOZ.sit = s; desenharMic(); });
    VOZ.sit = loja.estadoDaPonte?.voz || await VOZ.mod.estadoDaVoz().catch(() => null);
    VOZ.bloqueado = (await VOZ.mod.permissaoDoMicrofone()) === 'denied';
  } catch (e) { console.warn('[voz]', e); }
  desenharMic();
}
function desenharMic() {
  if (!LIGADA) return;
  const b = $('#chat-mic'), sit = VOZ.sit || {}, baixando = sit.estado === 'baixando';
  const pct = baixando && typeof sit.progresso === 'number' ? Math.round(sit.progresso) : null;
  const doModelo = baixando ? (sit.baixado ? 'preparando a voz…' : `baixando o modelo de voz${pct !== null ? ` · ${pct}%` : '…'}`) : '';
  const ativo = VOZ.estado === 'gravando' || VOZ.estado === 'transcrevendo';
  $('#chat').classList.toggle('gravando', ativo);
  $('#chat-grava').hidden = !ativo; $('#chat-grava').dataset.voz = VOZ.estado;
  b.classList.toggle('bloqueado', VOZ.bloqueado && !ativo);
  b.classList.toggle('erro', sit.estado === 'erro' && !ativo);
  b.dataset.pct = baixando && pct !== null && !ativo ? `${pct}%` : '';
  b.disabled = VOZ.estado === 'transcrevendo';
  if (VOZ.estado === 'gravando') {
    b.innerHTML = svg('pausa'); b.title = 'Parar e transcrever (o texto entra na barra para você revisar)';
    $('#chat-grava-txt').textContent = doModelo ? `gravando · ${doModelo}` : 'gravando · clique no microfone (ou Enter) para transcrever';
  } else if (VOZ.estado === 'transcrevendo') {
    b.innerHTML = svg('giro', 'gira'); b.title = 'Transcrevendo…';
    $('#chat-grava-txt').textContent = doModelo || 'transcrevendo…';
  } else {
    b.innerHTML = svg('mic');
    b.title = VOZ.bloqueado ? 'Microfone bloqueado: libere no cadeado ao lado do endereço e clique de novo'
      : sit.estado === 'erro' ? `A voz não está disponível${sit.erro ? `: ${sit.erro}` : ''}. Clique para tentar de novo.`
        : doModelo ? `Gravar áudio (${doModelo})` : 'Gravar áudio: a transcrição é feita aqui mesmo, no seu computador';
  }
  desenharEnviar();
}
function animarOnda() {
  cancelAnimationFrame(VOZ.raf);
  const ems = $$('#chat-grava .chat-onda em');
  const passo = () => {
    if (VOZ.estado !== 'gravando') { ems.forEach((em) => { em.style.height = ''; }); return; }
    VOZ.g.niveis.forEach((n, k) => { if (ems[k]) ems[k].style.height = `${Math.round(3 + Math.min(1, n * 4) * 14)}px`; });
    $('#chat-grava-t').textContent = mmss(VOZ.g.segundos);
    VOZ.raf = requestAnimationFrame(passo);
  };
  passo();
}
async function clicarMic() {
  if (!VOZ.g) { toast('A voz ainda está carregando. Tente de novo em instantes.'); return; }
  if (VOZ.estado === 'gravando') return transcreverVoz();
  if (VOZ.estado === 'transcrevendo') return;
  if (CH.min) minimizar(false);
  const sit = VOZ.sit;
  if (!sit || sit.estado === 'desligado' || sit.estado === 'erro') {
    if (sit && !sit.baixado && !VOZ.avisou) { VOZ.avisou = true; toast(`Baixando o modelo de voz (~${esc(sit.tamanhoMB ?? '?')} MB), só desta vez.`, 5000); }
    VOZ.mod.prepararVoz().then((s) => { if (s) { VOZ.sit = s; desenharMic(); } }).catch(() => { /* o erro vem pela situação */ });
  }
  try {
    await VOZ.g.iniciar();
    VOZ.bloqueado = false; VOZ.estado = 'gravando';
    desenharMic(); animarOnda(); chatIn.focus();
  } catch (e) {
    if (e?.codigo === 'sem_permissao') VOZ.bloqueado = true;
    VOZ.estado = 'repouso'; desenharMic();
    toast(esc(e?.message || 'Não deu para abrir o microfone.'), 6000, { erro: true });
  }
}
async function transcreverVoz() {
  if (VOZ.estado !== 'gravando') return;
  VOZ.estado = 'transcrevendo'; desenharMic();
  try {
    const r = await VOZ.g.parar(), t = String(r?.texto || '').trim();
    if (!t) toast('Não ouvi nada no áudio.');
    else { const v = chatIn.value; chatIn.value = v + (v && !/\s$/.test(v) ? ' ' : '') + t; }
  } catch (e) {
    if (e?.codigo === 'voz_indisponivel' || e?.status === 503) VOZ.sit = { ...(VOZ.sit || {}), estado: 'erro', erro: e.message };
    toast(esc(e?.message || 'A transcrição falhou.'), 6000, { erro: e?.codigo !== 'curto_demais' });
  } finally {
    VOZ.estado = 'repouso'; desenharMic();
    chatIn.focus(); chatIn.setSelectionRange(chatIn.value.length, chatIn.value.length);
  }
}
function cancelarVoz() { if (VOZ.estado !== 'gravando') return; VOZ.g.cancelar(); VOZ.estado = 'repouso'; desenharMic(); }
$('#chat-mic').addEventListener('click', () => (LIGADA ? clicarMic() : gravar()));
$('#chat-anexos').addEventListener('click', (e) => { const b = e.target.closest('[data-tira-anexo]'); if (!b) return; const [a] = CH.anexos.splice(+b.dataset.tiraAnexo, 1); if (a?.url) URL.revokeObjectURL(a.url); desenharAnexos(); });
chatIn.addEventListener('paste', (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); anexarArquivos(fs); } });
// arrastar arquivos para qualquer lugar da tela: o chat acende e recebe
let arrastando = 0;
addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { arrastando++; $('#chat').classList.add('soltar'); if (CH.min) minimizar(false); } });
addEventListener('dragleave', () => { if (--arrastando <= 0) { arrastando = 0; $('#chat').classList.remove('soltar'); } });
addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); arrastando = 0; $('#chat').classList.remove('soltar'); anexarArquivos(e.dataTransfer.files); });

// abrirPaleta (usado pelas páginas) agora é: põe o texto no chat e foca
function abrirPaleta(inicial = '') { if (CH.min) minimizar(false); chatIn.value = inicial; chatIn.focus(); chatIn.setSelectionRange(inicial.length, inicial.length); CH.foco = 0; sugestoes(); desenharEnviar(); }
chatIn.addEventListener('focus', () => { $('#chat').classList.add('foco'); sugestoes(); });
chatIn.addEventListener('blur', () => setTimeout(() => { if (!$('#chat').contains(document.activeElement)) { $('#chat').classList.remove('foco'); fecharSug(); } }, 150));
chatIn.addEventListener('input', () => { CH.foco = 0; sugestoes(); desenharEnviar(); });
chatIn.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && CH.itens.length) { e.preventDefault(); CH.foco = (CH.foco + 1) % CH.itens.length; sugestoes(); }
  else if (e.key === 'ArrowUp' && CH.itens.length) { e.preventDefault(); CH.foco = (CH.foco - 1 + CH.itens.length) % CH.itens.length; sugestoes(); }
  else if (e.key === 'Tab' && !$('#chat-sug').hidden && CH.itens.length) { e.preventDefault(); completarSkill(); }
  else if (e.key === 'Escape') { if (VOZ.estado === 'gravando') cancelarVoz(); else if (!$('#chat-sug').hidden) fecharSug(); else { CH.aberto = false; desenharConversa(); chatIn.blur(); } }
});
$('#chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!$('#chat-sug').hidden && CH.itens.length && completarSkill()) return;
  if (LIGADA && VOZ.estado === 'gravando') { transcreverVoz(); return; } // Enter na gravação: transcreve na barra, para você revisar
  if (LIGADA && VOZ.estado === 'transcrevendo') return;
  if (gravacao || CH.anexos.length || chatIn.value.trim()) conversar(chatIn.value);
});
$('#chat-parar').addEventListener('click', () => { const m = rodandoNoChat(); if (m) loja.cancelar(m.exec); chatIn.focus(); });
$('#chat-sug').addEventListener('mousedown', (e) => e.preventDefault());
$('#chat-sug').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) completarSkill(+b.dataset.k); });
$('#chat-ctx').addEventListener('click', () => { CH.comTela = !CH.comTela; desenharCtx(); sugestoes(); chatIn.focus(); });
$('#chat-modelo').addEventListener('click', (e) => { modeloPedido = (modeloPedido + 1) % MODELOS.length; e.currentTarget.textContent = nomeDoModelo(); chatIn.focus(); });
$('#chat-min').addEventListener('click', () => { fecharSug(); chatIn.blur(); minimizar(true); });
$('#chat-bolinha').addEventListener('click', () => { minimizar(false); if (CH.conversa.length) { CH.aberto = true; desenharConversa(); } chatIn.focus(); });
$('#chat-nova').addEventListener('click', () => {
  // as execuções em andamento continuam; o "Pronto" delas chega na conversa nova. A sessão do Claude é descartada.
  for (const id of [...FONTES.keys()]) pararDeAcompanhar(id);
  CH.conversa = []; CH.sessao = null; CH.geracao++; CH.aberto = false; cancelarVoz();
  desenharConversa(); guardarConversa(); chatIn.focus();
});
$('#chat-rec').addEventListener('click', () => { CH.aberto = false; desenharConversa(); });
$('#chat-msgs').addEventListener('click', (e) => {
  const ac = e.target.closest('[data-chat-acao]');
  if (ac) { const a = ACOES_CHAT.get(ac.dataset.chatAcao); if (!a) return;
    for (const [k, v] of ACOES_CHAT) if (v.m === a.m) ACOES_CHAT.delete(k);
    a.m.html = a.m.html.replace(/<div class="chat-acoes">[\s\S]*<\/div>$/, '');
    rodarAcao(a, ac.textContent.trim()); return; }
  const doExec = (id) => CH.conversa.find((m) => m.run && m.exec === id);
  const resp = e.target.closest('[data-chat-resp]'); if (resp) { const m = doExec(resp.dataset.chatResp); if (m) escolherOpcao(m, +resp.dataset.q, +resp.dataset.o); return; }
  const ok = e.target.closest('[data-chat-resp-ok]'); if (ok) { const m = doExec(ok.dataset.chatRespOk); if (m) confirmarEscolhas(m); return; }
  const pa = e.target.closest('[data-chat-parar]'); if (pa) { loja.cancelar(pa.dataset.chatParar); return; }
  const f = e.target.closest('[data-chat-faz]'); if (f) { conversar(`Pesquise e responda: ${f.dataset.chatFaz}`); return; }
  const t = e.target.closest('[data-chat-tarefa]'); if (t) { loja.tarefas.push({ id: Math.max(...loja.tarefas.map((x) => x.id)) + 1, txt: t.dataset.chatTarefa, quando: 'depois', feita: false }); loja.avisar();
    CH.conversa.push({ quem: 'c', html: `Virou tarefa na <a href="#/agenda/tarefas">Agenda</a>: <b>${esc(t.dataset.chatTarefa)}</b>.` }); desenharConversa(); }
});
// abrir a conversa de novo: clicar na barra quando há conversa
chatIn.addEventListener('click', () => { if (CH.conversa.length && !CH.aberto) { CH.aberto = true; desenharConversa(); } });
// o pedido feito pelo chat ficou pronto: o próprio chat avisa, com o link da entrega
loja.em('entrega', (e) => { const r = e.detail; if (!r?.entrega || !CH.runs.has(r.id)) return; CH.runs.delete(r.id);
  CH.conversa.push({ quem: 'c', html: `Pronto: <b>${esc(r.entrega.titulo)}</b>. ${esc(r.entrega.resumo || '')}<a class="chat-card" href="#/entregas/${escA(r.id)}">${svg('box')}<span>Abrir o resultado</span>${svg('chevright')}</a>` });
  CH.aberto = true; desenharConversa(); guardarConversa(); if (CH.min) $('#chat-bolinha em').hidden = false; });
// a conversa guardada volta antes de qualquer clique (as execuções que ainda rodam voltam a ser acompanhadas)
if (LIGADA) restaurarConversa();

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
  // o texto do aviso pode vir do Claude: só `<b>` e `<br>` passam (htmlRestrito); a rota só pode ser uma rota do app
  const pedir = LIGADA && 'Notification' in window && Notification.permission === 'default';
  const m = menu(e.currentTarget, `<h4>Notificações</h4>` + loja.notificacoes.slice(0, 6).map((n, k) =>
    `<a href="#/${escA(rotaDoAviso(n))}" data-k="${k}" style="align-items:flex-start">${svg(n.lida ? 'pontoc' : 'bell')}<span style="flex:1">${n.titulo || n.texto ? `<b>${esc(n.titulo || '')}</b>${n.texto ? `<br>${esc(n.texto)}` : ''}` : htmlRestrito(n.txt)}<br><small class="suave">${ha(n.quando)}</small></span></a>`).join('') +
    `<hr><a href="#/entregas">${svg('box')}Ver todas as entregas</a>${pedir ? `<button type="button" id="notif-permitir">${svg('bell')}Avisar também fora da aba</button>` : ''}`);
  if (m) {
    m.style.width = '340px'; loja.lerNotificacoes(); desenharAbas();
    m.querySelector('#notif-permitir')?.addEventListener('click', () => Notification.requestPermission().then((p) => toast(p === 'granted' ? 'Combinado: entregas prontas e pedidos de ok também aparecem fora da aba.' : 'Sem permissão: os avisos ficam só aqui no sino.')));
  }
});
/** A rota de um aviso: só caminhos do app (`entregas/1051`), nunca um endereço de fora. */
const rotaDoAviso = (n) => (typeof n.rota === 'string' && /^[\w\-/.%À-ÿ ]*$/.test(n.rota) && !n.rota.includes('//') ? n.rota : '');

// ------------------------------------------------------------------ avisos do sistema (Web Notifications)
// Com permissão do navegador, "entrega pronta" e "falta o seu ok" aparecem também fora da aba (quando ela não está à
// vista), respeitando o horário de silêncio das preferências. O texto vai como texto puro.
const TIPOS_DO_SISTEMA = new Set(['entrega', 'aprovacao', 'problema']);
function avisarNoSistema(n) {
  if (!LIGADA || !n || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (!TIPOS_DO_SISTEMA.has(n.tipo) || !document.hidden || emSilencio()) return;
  const [titulo, corpo] = n.titulo ? [String(n.titulo), String(n.texto || '')] : textoDoAviso(n.txt);
  try {
    const x = new Notification(titulo, { body: corpo, tag: `lifeos-${n.id ?? rotaDoAviso(n)}` });
    x.onclick = () => { window.focus(); ir(rotaDoAviso(n)); x.close(); };
  } catch { /* o navegador recusou: o aviso fica no sino */ }
}

// ------------------------------------------------------------------ a ponte fora do ar
// Se a ponte não responde, a casca mostra o estado "fora do ar" com o comando para subi-la e tenta de novo sozinha a
// cada 3 s. Quando ela volta, o cache é recarregado e a tela é desenhada de novo.
let foraT = 0, foraTentativas = 0, foraMostrarT = 0;
function desenharForaDoAr(fora) {
  let el = $('#fora-do-ar');
  if (!fora) { clearTimeout(foraMostrarT); if (el) el.hidden = true; document.body.classList.remove('sem-ponte'); return; }
  if (!el) {
    document.body.insertAdjacentHTML('beforeend', `<div class="fora-do-ar" id="fora-do-ar" role="alert" data-tour="casca.fora" hidden><div class="caixa fora-caixa">
      <div class="vazio">${svg('pulso')}<h3>A ponte do LifeOS não está respondendo</h3>
      <p>Este painel precisa do servidor local para ler o cofre e falar com o Claude. Num terminal, na pasta do LifeOS, rode:</p>
      <div class="fora-cmd"><code>npm run dev</code><button type="button" class="btn p" id="fora-copiar">${svg('copy')}Copiar</button></div>
      <p class="suave p" id="fora-tentativa">Tentando de novo sozinho…</p>
      <button type="button" class="btn pri" id="fora-agora">${svg('refresh')}Tentar agora</button></div></div></div>`);
    el = $('#fora-do-ar');
    $('#fora-agora').addEventListener('click', () => tentarPonte());
    $('#fora-copiar').addEventListener('click', () => navigator.clipboard?.writeText('npm run dev').then(() => toast('Comando copiado.'), () => toast('Não deu para copiar: selecione o comando.')));
  }
  clearTimeout(foraMostrarT);
  foraMostrarT = setTimeout(() => { if (ponte.foraDoAr) { el.hidden = false; document.body.classList.add('sem-ponte'); } }, 1500); // um soluço do SSE não pisca a tela
}
async function tentarPonte() {
  clearTimeout(foraT);
  foraTentativas++;
  const t = $('#fora-tentativa'); if (t) t.textContent = `Tentando de novo sozinho a cada 3 s… (tentativa ${foraTentativas})`;
  try { await ponte.get('/api/saude'); } catch { foraT = setTimeout(tentarPonte, 3000); }
}
async function ponteVoltou() {
  foraTentativas = 0; clearTimeout(foraT);
  try { await loja.carregar(); await lerPreferencias(); } catch (err) { console.warn('[ponte]', err); }
  for (const m of CH.conversa) if (m.run && m.exec && !TERMINAIS.has(m.run.estado) && !FONTES.has(m.exec)) acompanhar(m);
  if (!document.querySelector('.veu, .tour')) renderizar(); else desenharAbas();
  toast('A ponte voltou. Tudo em dia de novo.');
}
if (LIGADA) ponte.aoMudarConexao((fora) => { desenharForaDoAr(fora); if (fora) foraT = setTimeout(tentarPonte, 3000); else ponteVoltou(); });
$('#btn-eu').addEventListener('click', (e) => {
  menu(e.currentTarget, `<h4>você${loja.plano.nome ? ` · plano ${esc(loja.plano.nome)}` : ''}</h4>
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
/** Uma página diz o que está aberto nela (caminhos no cofre): vai no campo `contexto` do próximo pedido do chat. */
const aberto = (caminhos) => { CH.abertos = (Array.isArray(caminhos) ? caminhos : [caminhos]).filter((c) => typeof c === 'string' && c); };
const app = { loja, svg, hidratar, esc, ha, dur, usd, LIMITE, pctTxt, st, ESTADOS, ir, toast, menu, janela, abrirPaleta, discutir, abrirCaptura, temaAtual, definirTema, AREAS, TOURS,
  aberto, hoje: (d) => loja.hoje(d), ponte,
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
// hidratar antes de desenhar: os dados reais chegam da ponte (sem ponte, segue com o que já tem)
try { await loja.carregar(); } catch (err) { console.warn('[ponte]', err); toast(`Não deu para ler o LifeOS da ponte: ${esc(err.message)}`, 8000, { erro: true }); }
await lerPreferencias();
// um "Novo app" que ficou esperando você (a página recarregou no meio): a janela volta com a pergunta
if (ponte.ligada) setTimeout(() => import('./paginas/apps.js').then((m) => m.retomarNovoAppPendente(app)).catch(() => {}), 800);

// o tour do que aparece em TODAS as telas: o cabeçalho, o menu principal e o chat flutuante (é o primeiro capítulo do tour completo)
const REGIOES_DA_CASCA = [
  { sel: '[data-tour="topo.marca"]', titulo: 'A marca', tipo: ['A'], voce: 'Clica no hexágono para voltar ao Início de qualquer lugar. Pelo teclado: `g` e depois `i`.', claude: 'Nada: é navegação.' },
  { sel: '#trilha', titulo: 'Onde você está', tipo: ['A'], voce: 'Lê o caminho da tela atual (LifeOS / área / item) e clica em qualquer parte dele para subir um nível.', claude: 'Nada: é navegação. O chat usa este mesmo caminho como contexto da tela.' },
  { sel: '#topo-demo', titulo: 'Modo de demonstração', tipo: ['A'], voce: 'Avisa que este LifeOS está com o motor simulado: o cofre é de demonstração e nada é enviado ao Claude. As etapas e as entregas são feitas pela própria ponte, no mesmo formato das de verdade.', claude: 'Nada: no modo de demonstração o Claude não é chamado.', como: '`LIFEOS_MOTOR=simulado` na ponte; o `GET /api/estado` traz `motor: "simulado"`' },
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
  { sel: '#chat-grava', titulo: 'A gravação', tipo: ['A'], voce: 'Enquanto você grava, a faixa mostra o tempo e a onda com o nível da sua voz; depois, "transcrevendo…" (ou "baixando o modelo de voz · NN%", na primeira vez). O texto transcrito entra na barra para você revisar antes de enviar.', claude: 'Nada: a transcrição é feita no seu computador, sem o Claude.', como: '`POST /api/voz/transcrever` (Whisper na própria ponte); o áudio não sai da máquina' },
  { sel: '#chat-mic', titulo: 'Gravar áudio', tipo: ['A', 'B'], voce: 'Grava um áudio. Para enviar, é só apertar Enter ou o botão de enviar durante a gravação: ela para e o áudio vai junto. Clicar de novo no microfone para a gravação sem enviar, e o áudio fica como anexo. Uma mensagem só de áudio mostra apenas o anexo.', claude: 'Transcreve o áudio e responde como a uma mensagem escrita.' },
  { sel: '#chat-modelo', titulo: 'O modelo do pedido', tipo: ['A'], voce: 'Clica para trocar o modelo deste pedido (Sonnet, Opus, Haiku ou Fable). O botão aparece quando o chat está em foco. No pedido avulso vale o modelo que está aqui; na rotina, o modelo que a rotina define.', claude: 'Trabalha no modelo escolhido.' },
  { sel: '#chat-env', titulo: 'Enviar', tipo: ['B'], voce: 'Envia a mensagem (o mesmo que Enter).', claude: 'Começa a responder; a conversa abre acima da barra.' },
  { sel: '#chat-parar', titulo: 'Parar', tipo: ['A'], voce: 'Aparece no lugar do Enviar enquanto uma resposta está chegando e a barra está vazia: cancela o trabalho, e nada mais é feito. Cada resposta em andamento também tem o seu **Parar**, na conversa.', claude: 'Para onde está.', como: '`POST /api/execucoes/<id>/cancelar` (aborta a execução do Agent SDK)' },
  { sel: '#chat-min', titulo: 'Minimizar o chat', tipo: ['A'], voce: 'Recolhe o chat para a bolinha do Claude, no canto de baixo à direita; clicar nela (ou `/`) traz o chat de volta. Fica lembrado entre as visitas. Com a conversa aberta, o cabeçalho dela tem "Nova conversa" e "Recolher".', claude: 'Nada: é só o front.' },
  { sel: '#chat-painel', titulo: 'A conversa', tipo: ['B'], voce: 'Lê a conversa com o Claude, acima da barra. No cabeçalho dela: "Nova conversa" (o +) limpa e começa outra, e a seta recolhe o painel; clicar na barra abre de novo. Os botões dentro de uma resposta (aplicar uma sugestão, virar tarefa) agem na hora.', claude: 'Responde aqui e, quando um pedido feito pelo chat fica pronto, avisa com um atalho para a entrega.' },
  { sel: '[data-tour="chat.pergunta"]', titulo: 'Uma pergunta do Claude', tipo: ['B'], voce: 'Às vezes o Claude precisa de uma escolha sua no meio do trabalho: a pergunta aparece na conversa com as opções em botões. Clique numa (ou marque várias e clique em "Responder"), ou escreva a resposta na barra e aperte Enter. O trabalho continua de onde parou.', claude: 'Pergunta com a ferramenta `AskUserQuestion` e espera a resposta.', como: 'evento `pergunta` no SSE da execução; a resposta vai por `POST /api/execucoes/<id>/responder`. Numa rotina, ninguém está no chat: a pergunta vai para Aprovações' },
  { sel: '#chat-bolinha', titulo: 'A bolinha do Claude', tipo: ['A'], voce: 'Com o chat minimizado, clica na bolinha (ou aperta `/`) para trazê-lo de volta, com a conversa onde parou.', claude: 'Quando um pedido feito pelo chat fica pronto com o chat minimizado, a bolinha ganha um ponto.' },
  { sel: '#fora-do-ar', titulo: 'A ponte fora do ar', tipo: ['A'], voce: 'Aparece quando o servidor local (a ponte) para de responder: diz o comando para subi-la (`npm run dev`, com o botão de copiar) e tenta de novo sozinho a cada 3 s; "Tentar agora" não espera. Quando ela volta, tudo é recarregado sozinho.', claude: 'Nada: sem a ponte, o Claude não roda.', como: 'o SSE `/api/eventos` caiu ou um pedido ficou sem resposta; a casca chama `GET /api/saude` até a ponte voltar' },
];
/** Com a ponte, o tour descreve o mecanismo real (o arquivo, a rota, a ferramenta `mcp__lifeos__…`, a rotina). */
function textosReais(demo) {
  return {
    '#btn-novo': { como: 'capturar: `POST /api/captura` grava `entrada/AAAA-MM-DD-HHMMSS-<slug>.md` e a rotina `/triar-entrada` sugere o destino; pedido, artefato e app abrem uma execução (`POST /api/execucoes`)' },
    '#btn-notif': { voce: 'Abre os últimos avisos; cada um leva ao resultado (a entrega) ou ao que pede atenção. São os 6 mais recentes. Ao abrir, todos ficam marcados como lidos (inclusive os que não couberam) e o número laranja some. Embaixo: "Ver todas as entregas" e, se o navegador ainda não deixou, "Avisar também fora da aba": com a permissão, "entrega pronta" e "falta o seu ok" aparecem também fora da aba, menos no horário de silêncio de Configurações → Notificações.',
      como: 'a tabela `notificacoes` da ponte: o aviso nasce quando o Claude entrega (`mcp__lifeos__entregar`), quando uma rotina para em Aprovações ou por `mcp__lifeos__notificar`; chega na hora pelo SSE `/api/eventos` e `POST /api/notificacoes/lidas` marca como lidos' },
    '#abas': { claude: 'Mantém os contadores em dia: eles saem do que a ponte sabe (`GET /api/estado`) e mudam pelo SSE quando uma execução anda, termina ou para em Aprovações.' },
    '#abas a[data-fixado]': { como: 'a lista fica em `.lifeos/preferencias.json`, na chave `apps_fixados` (`PUT /api/preferencias`), e vale em qualquer navegador' },
    '#chat-form': { voce: 'Fala com o Claude de qualquer tela: escreve e aperta Enter. Cada mensagem é um trabalho do Claude: a resposta chega aos poucos, com as etapas resumidas embaixo, e, quando vira um resultado, o aviso "Pronto" traz o link da entrega. A conversa é uma sessão: a mensagem seguinte continua de onde a anterior parou ("Nova conversa" começa outra). As sugestões que você aciona nas telas também se resolvem aqui. Para focar o chat: `/` ou Ctrl+K.',
      claude: 'Lê o pedido, a tela e a memória, faz o trabalho e, quando é um resultado, deixa em Entregas.',
      como: '`POST /api/execucoes` com `pedido`, `modelo`, `tela`, `contexto` (os caminhos abertos), `anexos` e `sessao`; o Agent SDK retoma a sessão (`resume`); o texto e as etapas chegam pelo SSE `/api/execucoes/<id>/eventos`; a entrega é a ferramenta `mcp__lifeos__entregar`, gravada em `entregas/`' + (demo ? '. No modo de demonstração, o motor simulado faz as etapas sem chamar o Claude' : '') },
    '#chat-mais': { claude: 'Lê os anexos, já gravados no cofre, antes de responder.', como: '`POST /api/anexos` grava em `entrada/anexos/AAAA-MM-DD/` (até 20 MB por arquivo) e o pedido leva os caminhos em `anexos`; a nota da Memória vai como caminho em `contexto`' },
    '#chat-ctx': { como: 'o nome da tela vai em `tela`; o que está aberto nela (a nota, o dia do diário, a entrega, a skill) vai como caminho em `contexto`' },
    '#chat-in': { claude: 'Roda a skill pedida (`.claude/skills/<nome>/SKILL.md`, a lista é a do seu cofre) no modelo escolhido. Skill não define modelo: no pedido avulso vale o do chat; na rotina, o da rotina.' },
    '#chat-mic': { tipo: ['A'], voce: 'Clica para gravar. Na primeira vez, o navegador pede o microfone; bloqueado, o botão fica riscado e o título diz como liberar. Na primeira gravação, o modelo de voz é baixado uma vez (a porcentagem aparece no botão e na faixa). Clicar de novo (ou Enter) para e transcreve: o texto entra na barra para você revisar antes de enviar. Esc descarta a gravação.',
      claude: 'Nada: a transcrição é local, sem o Claude. Quem lê o texto é você, antes de enviar.', como: 'o navegador grava em WAV 16 kHz (`assets/clientes/voz.js`) e `POST /api/voz/transcrever` transcreve com o Whisper na própria ponte; o áudio não sai da máquina' },
    '#chat-modelo': { voce: 'Clica para trocar o modelo deste pedido: Sonnet, Opus, Haiku ou Fable (os apelidos do Claude, sempre a versão mais nova de cada família). O botão aparece quando o chat está em foco. No pedido avulso vale o modelo que está aqui; na rotina, o modelo que a rotina define.' },
    '#chat-env': { voce: 'Envia a mensagem (o mesmo que Enter). Enquanto uma resposta está chegando e a barra está vazia, o botão vira **Parar**.' },
    '#chat-painel': { voce: 'Lê a conversa com o Claude, acima da barra. Cada resposta mostra as etapas do trabalho (feita, rodando, parada) e, enquanto roda, **Parar** e "ver a execução". No cabeçalho: "Nova conversa" (o +) começa outra sessão, e a seta recolhe o painel; clicar na barra abre de novo. A conversa fica guardada neste navegador: recarregar a página continua de onde parou.',
      claude: 'Responde aqui, aos poucos; quando o trabalho vira um resultado, avisa com o link da entrega.' },
  };
}
function montarTourDaCasca() {
  const sel = (r) => r.sel;
  if (!LIGADA) { // o protótipo: os textos e as regiões de antes
    const novas = new Set(['#topo-demo', '#chat-grava', '#chat-parar', '[data-tour="chat.pergunta"]', '#fora-do-ar']);
    return { nome: 'O LifeOS em todas as telas',
      resumo: 'Três coisas acompanham você em qualquer tela: o cabeçalho (onde você está, criar, avisos, ajuda, tema e perfil), o menu principal (as áreas) e o chat flutuante do Claude, embaixo.',
      regioes: REGIOES_DA_CASCA.filter((r) => !novas.has(sel(r))) };
  }
  const demo = loja.motor === 'simulado', reais = textosReais(demo);
  return { nome: 'O LifeOS em todas as telas',
    resumo: `Três coisas acompanham você em qualquer tela: o cabeçalho (onde você está, criar, avisos, ajuda, tema e perfil), o menu principal (as áreas) e o chat flutuante do Claude, embaixo. Tudo vem da ponte, o servidor local que lê o seu cofre${demo ? ' (aqui, no modo de demonstração, com o motor simulado)' : ''}.`,
    regioes: REGIOES_DA_CASCA.filter((r) => demo || sel(r) !== '#topo-demo').map((r) => ({ ...r, ...(reais[sel(r)] || {}) })) };
}
const TOUR_CASCA = montarTourDaCasca();
// sem cofre ainda, o assistente da primeira vez abre antes das boas-vindas (que esperam por ele)
if (LIGADA) { try { await (await import('./instalacao.js')).abrirSeFaltar(app); } catch (err) { console.warn('instalação', err); } }
try { const ob = await import('./onboarding.js'); ob.definirTourDaCasca(TOUR_CASCA); ob.ligar(app); } catch (err) { console.warn('onboarding', err); }
addEventListener('hashchange', renderizar);
loja.em('muda', () => desenharAbas());
loja.em('notif', (e) => { desenharAbas(); avisarNoSistema(e.detail); });
// uma escrita que a ponte recusou: a loja já desfez a mudança; aqui sai o aviso
loja.em('erro', (e) => toast(esc(e.detail?.mensagem || 'A ponte recusou.'), 6000, { erro: true }));
// resultado pronto: o aviso anuncia a entrega e leva a ela (se você já não estiver nela)
loja.em('entrega', (e) => { const r = e.detail; if (r?.entrega && rotaAtual !== 'entregas/' + r.id) toast(`<b>${esc(r.entrega.titulo)}</b> <a href="#/entregas/${escA(r.id)}">Abrir</a>`, 6000); });
if (LIGADA) ligarVoz();
renderizar();
