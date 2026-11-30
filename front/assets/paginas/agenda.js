// Agenda: tarefas, calendário, hábitos e foco numa tela só, ocupando a largura toda (como a Memória), no molde dos bons apps
// de tarefas: um trilho de ícones à esquerda (Tarefas, Calendário, Hábitos, Foco), as listas (Hoje, Amanhã, Próximos 7 dias,
// Caixa de entrada, Todas, os domínios como listas, as tags e as concluídas), a lista no meio com a adição rápida que entende
// "amanhã 9h !alta #tag ~lista", e o detalhe da tarefa à direita (data, prioridade, descrição, subtarefas, lista, tags, Claude).
// Tarefa, hábito e compromisso continuam sendo o mesmo modelo (dados/agenda.js); o compromisso se edita no calendário, e a mudança vai para o Google.
import { loja } from '../loja.js';
import '../clientes/agenda.js'; // com a ponte: os dados reais e os ganchos que gravam (sem ela, não faz nada)
import { DOMINIOS, dominio, CORES, corDe, criarDominio, editarDominio, arquivarDominio } from '../dados/dominios.js';
import {
  HOJE, DIAS, MESES, REPETE, dataDe, isoDe, diaDe, hh, emH, extra, HABITOS, eventos, conflitos, pararNaAprovacao, estadoExec, estadoProposta,
  sincronizar, item, comHorario, darHorario, marcar, definir, novoHabito, habitoNoDia, PRIORIDADES, LEMBRETES, diaDaTarefa, defTarefa,
  novaTarefaCompleta, checkin, marcarHabito, numerosDoHabito, FOCO_LOG, FOCO_TOTAL, registrarFoco,
  novoEvento, editarEvento, removerEvento, devolverEvento, pessoasDe, resolverConflito, CALENDARIOS, calendario, corDoCal, criarCalendario, editarCalendario, ocorreEm, repeticaoTxt,
  ganchos, aceitarProposta,
} from '../dados/agenda.js';

const H0 = 7, H1 = 23, ALT = 48; // a grade de horas vai das 07 às 23 h; 48 px por hora
const SEMANA_CHEIA = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const MES_CHEIO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DC = { trabalho: 'var(--link)', saude: 'var(--sucesso)', casa: 'var(--atencao)', financas: 'var(--feito)', pessoas: 'var(--marca)', estudos: 'var(--fg-suave)', lazer: 'var(--perigo)' };
// o calendário abre na última vista que você escolheu (mês, semana ou dia), mesmo depois de sair da Agenda ou recarregar
const rotaDoCalendario = () => { let m = 'mes'; try { m = localStorage.getItem('lifeos-agenda-cal') || 'mes'; } catch { /* sem armazenamento */ }
  return m === 'semana' ? 'agenda/semana' : m === 'dia' ? 'agenda/dia/' + isoDe(HOJE) : 'agenda/calendario'; };
const cor = (dom) => (dominio(dom) ? corDe(dom) : DC[dom] || 'var(--neutro)');
const sem = (d) => ((d % 7) + 7) % 7;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const feitoPasso = (k) => document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: k }));
const por = (raiz, sel, html) => { const n = raiz.querySelector(sel); if (n && n.__h !== html) { n.innerHTML = html; n.__h = html; } };
/**
 * A hora de agora (em horas, 10.5 = 10:30). Com a ponte: o relógio dela, no fuso dela, e `null` fora da grade (a linha
 * do "agora" não aparece de madrugada). Sem a ponte, o protótipo: fora do horário da grade, as 10:40 dos exemplos.
 */
function agoraH() {
  if (ganchos.ligada) {
    try {
      const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: loja.estadoDaPonte?.fuso || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(loja.agora()).split(':').map(Number);
      const x = h + m / 60;
      return x >= H0 && x < H1 ? x : null;
    } catch { /* fuso inválido: o do navegador, abaixo */ }
  }
  const n = new Date(), h = n.getHours() + n.getMinutes() / 60;
  if (ganchos.ligada) return h >= H0 && h < H1 ? h : null;
  return h >= 7.5 && h <= 21.5 ? h : 10 + 40 / 60;
}
const dataCurta = (d) => `${dataDe(d).getDate()} ${MESES[dataDe(d).getMonth()]}`;
const rotData = (d) => (d === null ? '' : d === HOJE ? 'Hoje' : d === HOJE + 1 ? 'Amanhã' : d === HOJE - 1 ? 'Ontem' : d > HOJE && d <= HOJE + 6 ? cap(DIAS[sem(d)]) : dataCurta(d));
const dataCheia = (d) => `${SEMANA_CHEIA[sem(d)]}, ${dataDe(d).getDate()} de ${MES_CHEIO[dataDe(d).getMonth()]}`;
/** De onde vem o evento, para o rótulo: 'google', 'demo' (a agenda de demonstração faz o papel do Google), 'local' ou 'proposta'. */
function deOnde(x) {
  if (!ganchos.ligada) return x.origem === 'google' ? 'google' : 'proposta'; // o protótipo: do Google, ou proposto pelo Claude
  const p = estadoProposta(x); if (p && p !== 'criado') return 'proposta';
  const c = calendario(x.cal);
  return c?.demo ? 'demo' : c?.tipo === 'google' || (!c && x.origem === 'google') ? 'google' : 'local';
}
const ROTULO_DE = { google: 'Google Agenda', demo: 'Google Agenda · demonstração', local: 'LifeOS', proposta: 'proposto pelo Claude' };
const SINC_DE = {
  google: 'Sincronizado com o Google Agenda: o que você muda aqui vai para lá pelo Claude (pendente até ele confirmar).',
  demo: 'Agenda de demonstração: faz o papel do Google Agenda enquanto ele não está conectado. O que você muda fica no cofre, em agenda/eventos/.',
  local: 'Agenda local do LifeOS: o evento fica no cofre, em agenda/eventos/.',
  proposta: 'Proposta do Claude: vira um evento quando você aprova.',
};

// ------------------------------------------------------------------ o estado da tela (sobrevive à troca de rota)
const S = {
  lista: 'hoje', agrupar: 'data', verFeitas: false, lado: true, fechados: new Set(), pop: false, editDesc: false,
  cal: { base: null, fora: new Set(), foraCal: new Set(), habitos: false, sel: null },
  hab: { sel: 'h-meditar' },
  foco: { modo: 'pomo', tarefa: 1, estado: 'parado', inicio: 0, acum: 0, alvo: 25 * 60 },
};

// ------------------------------------------------------------------ as listas
const ve = (t) => !t.descartada && loja.naLente(t.dominio || null);
const feitaHoje = (t) => t.feita && (diaDaTarefa(t) === HOJE || (extra(t.id).feitaEm || 0) > Date.now() - 20 * 36e5);
const INTELIGENTES = [
  ['hoje', 'Hoje', 'calendar', (t, d) => d !== null && d <= HOJE],
  ['amanha', 'Amanhã', 'sol', (t, d) => d === HOJE + 1],
  ['semana', 'Próximos 7 dias', 'calgrid', (t, d) => d !== null && d <= HOJE + 7],
  ['entrada', 'Caixa de entrada', 'inbox', (t) => !t.dominio],
  ['todas', 'Todas', 'list', () => true],
];
function filtroDe(id) {
  const i = INTELIGENTES.find((x) => x[0] === id); if (i) return i[3];
  if (id.startsWith('tag-')) { const tg = id.slice(4); return (t) => (t.tags || []).includes(tg); }
  if (dominio(id)) return (t) => t.dominio === id;
  return () => true;
}
function nomeDaLista(id) {
  const i = INTELIGENTES.find((x) => x[0] === id); if (i) return [i[1], i[2]];
  if (id === 'feitas') return ['Concluídas', 'okc'];
  if (id.startsWith('tag-')) return ['#' + id.slice(4), 'tag'];
  const d = dominio(id); return d ? [d.nome, d.ic] : ['Todas', 'list'];
}
const rotaDaLista = (id) => (id === 'hoje' ? 'agenda/hoje' : id === 'todas' ? 'agenda/tarefas' : 'agenda/lista/' + id);
const abertasDa = (id) => { const f = filtroDe(id); return loja.tarefas.filter((t) => ve(t) && !t.feita && f(t, diaDaTarefa(t))); };
const todasTags = () => { const n = {}; for (const t of loja.tarefas) if (ve(t) && !t.feita) for (const g of t.tags || []) n[g] = (n[g] || 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };

// ------------------------------------------------------------------ grupos
const GRUPOS_DATA = [['atrasadas', 'Atrasadas'], ['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['semana', 'Próximos 7 dias'], ['depois', 'Depois'], ['semdata', 'Sem data']];
function chaveData(t) { const d = diaDaTarefa(t); return d === null ? 'semdata' : d < HOJE ? 'atrasadas' : d === HOJE ? 'hoje' : d === HOJE + 1 ? 'amanha' : d <= HOJE + 7 ? 'semana' : 'depois'; }
const ordemPadrao = (t) => t.ordem ?? ((3 - (t.prioridade || 0)) * 1000 + (t.inicio ? emH(t.inicio) * 10 : 900) + (diaDaTarefa(t) ?? 60) * 0.5 + t.id * 0.001);
const ordenar = (l) => l.sort((a, b) => ordemPadrao(a) - ordemPadrao(b));
function grupos(id) {
  if (id === 'feitas') {
    const fs = loja.tarefas.filter((t) => t.feita && !t.descartada && loja.naLente(t.dominio || null)), ds = loja.tarefas.filter((t) => t.descartada && loja.naLente(t.dominio || null));
    return [['feitas', 'Concluídas', fs.sort((a, b) => (extra(b.id).feitaEm || 0) - (extra(a.id).feitaEm || 0))], ['descartadas', 'Descartadas', ds]];
  }
  const ab = abertasDa(id), f = filtroDe(id);
  const fs = loja.tarefas.filter((t) => ve(t) && t.feita && f(t, diaDaTarefa(t)) && (id !== 'hoje' || feitaHoje(t)));
  let gs;
  if (S.agrupar === 'lista') gs = [...DOMINIOS.map((d) => ['dom:' + d.id, d.nome, ab.filter((t) => t.dominio === d.id)]), ['dom:', 'Caixa de entrada', ab.filter((t) => !t.dominio)]];
  else if (S.agrupar === 'prioridade') gs = [3, 2, 1, 0].map((p) => ['p:' + p, PRIORIDADES[p][0], ab.filter((t) => (t.prioridade || 0) === p)]);
  else if (id === 'semana') gs = [['atrasadas', 'Atrasadas', ab.filter((t) => diaDaTarefa(t) < HOJE)], ...Array.from({ length: 8 }, (_, k) => HOJE + k).map((d) => ['d:' + d, `${rotData(d)}${d <= HOJE + 1 ? ' · ' + DIAS[sem(d)] + ' ' + dataDe(d).getDate() : ', ' + dataCurta(d)}`, ab.filter((t) => diaDaTarefa(t) === d)])];
  else gs = GRUPOS_DATA.map(([k, n]) => [k, n, ab.filter((t) => chaveData(t) === k)]);
  gs = gs.filter((g) => g[2].length).map(([k, n, l]) => [k, n, ordenar(l)]);
  if (fs.length) gs.push(['feitas', 'Concluídas', fs]);
  return gs;
}

// ------------------------------------------------------------------ o que as vistas compartilham
function selo(app, r) {
  if (!r) return '';
  if (r.estado === 'aguardando') return `<a class="rotulo feito" href="#/aprovacoes/${r.id}">${app.svg('relc')}falta o seu ok</a>`;
  if (r.estado === 'rodando' || r.estado === 'fila') return `<a class="rotulo atencao" href="#/entregas/${r.id}">${app.svg('giro', 'agd-gira')}o Claude está nisso</a>`;
  if (r.estado === 'feito') return `<a class="rotulo sucesso" href="#/entregas/${r.id}">${app.svg('check')}o Claude entregou</a>`;
  return `<a class="rotulo" href="#/entregas/${r.id}">${r.estado === 'erro' ? 'não saiu' : 'cancelada'}</a>`;
}
function pedir(app, t, texto) {
  const x = extra(t.id);
  // uma tarefa delegada: origem 'tarefa', então o que ela quiser fazer fora do LifeOS para em Aprovações
  const r = loja.criar(texto, { gatilho: 'tarefa', origem: 'tarefa', ...(t.caminho ? { contexto: [t.caminho] } : {}) });
  r.dominio = t.dominio || null; x.exec = r.id;
  const l = { quem: 'voce', ic: 'sparkle', txt: `pediu ao Claude: “${app.esc(r.titulo)}”`, quando: Date.now(), exec: r.id };
  x.linha.push(l);
  r.pronto?.then((n) => { if (n && x.exec === r.id) { x.exec = n.id; l.exec = n.id; loja.avisar(); } });
  feitoPasso('pedir'); loja.avisar();
  app.toast('Pedido enviado ao Claude. Aviso quando o resultado estiver pronto.');
  app.ir('entregas/' + r.id);
}
// Ação que VOCÊ pede na tela não vai para Aprovações (lá só cai o que uma rotina automática parou para você revisar):
// mostrar no Google é um comando seu e vale na hora; uma sugestão do Claude vira conversa no chat flutuante, e você aplica ali.
function espelhar(app, t) {
  const d = diaDaTarefa(t), quando = `${d !== null ? rotData(d) : 'sem data'}${t.inicio ? `, ${t.inicio}–${t.fim || hh(emH(t.inicio) + 1)}` : ''}`;
  if (ganchos.ligada) { // o evento nasce numa agenda do Google (pela fila de ações do Claude) ou na de demonstração
    const cal = ganchos.agendaDoGoogle?.();
    if (!cal) return app.toast('Conecte o Google Agenda no Claude: claude.ai → Configurações → Conectores.', 6000, { erro: true });
    const ini = emH(t.inicio), fim = t.fim ? emH(t.fim) : ini + 1;
    t.noGoogle = novoEvento({ nome: t.txt, dia: d ?? HOJE, ini, fim, cal, dominio: t.dominio || null, desc: 'Da tarefa do LifeOS.' }); feitoPasso('pedir');
    return app.toast(`<b>${app.esc(t.txt)}</b> vai aparecer no Google Agenda (${quando}).`);
  }
  const r = pararNaAprovacao(loja.criar(`/agendar mostrar “${t.txt}” no Google Agenda`, { modelo: 'Haiku' }), `Criar evento no Google Agenda: ${t.txt} · ${quando}`);
  t.noGoogle = r.id; loja.aprovar(r.id); feitoPasso('pedir'); // o seu clique já é o ok
  app.toast(`<b>${app.esc(t.txt)}</b> vai aparecer no Google Agenda (${quando}).`);
}
function remarcar(app, x) {
  const livre = Math.min(H1 - 1, Math.ceil(x.fim + 0.5)), dur = x.fim - x.ini, { esc } = app;
  app.discutir({ pergunta: `Outro horário para “${x.nome}”`,
    html: `O primeiro horário livre depois do atual é <b>${rotData(x.dia).toLowerCase()}, ${hh(livre)}–${hh(livre + dur)}</b>.${pessoasDe(x).length ? ` Aviso ${esc(pessoasDe(x).map((p) => p.nome).join(', '))} da mudança.` : ''} Quer que eu mova?`,
    acoes: [{ rotulo: 'Mover', ic: 'check', pri: true, fn: () => { darHorario(x.id, x.dia, livre, livre + dur); return `Movi <b>${esc(x.nome)}</b> para ${hh(livre)}. Já está no Google Agenda.`; } },
      { rotulo: 'Outro horário', fn: () => 'Me diga qual horário prefere aqui embaixo, ou arraste o cartão no calendário.' }] });
}
function aplicarConflito(app, c) {
  const { esc } = app;
  app.discutir({ pergunta: `Resolver o conflito de ${c.quando.toLowerCase()}`,
    html: `<b>${esc(c.a)}</b> bate com <b>${esc(c.b)}</b>.<br>Minha sugestão: ${esc(c.sugestao)}`,
    acoes: [{ rotulo: 'Aplicar', ic: 'check', pri: true, fn: () => { const x = resolverConflito(c.id); feitoPasso('pedir'); return x ? `Pronto: <b>${esc(x.nome)}</b> agora vai das ${hh(x.ini)} às ${hh(x.fim)}. O conflito sumiu do calendário.` : c.resolvido ? 'Esse conflito já estava resolvido.' : 'Não achei um horário para mover sozinho: arraste um dos cartões no calendário.'; } },
      { rotulo: 'Pensar em outra saída', pedir: `Pensar em outra saída para o conflito de ${c.quando.toLowerCase()}: ${c.a} × ${c.b}`, fn: () => 'Me conta o que não funciona nessa sugestão, aqui embaixo, e eu procuro outra.' }] });
}
function conflitoHtml(app, c) {
  const ex = estadoExec(c.exec), { svg, esc } = app;
  return `<div class="agd-conf ${c.resolvido ? 'ok' : ''}"><div class="agd-conf-q">${c.resolvido ? svg('okc', 'st sucesso') : svg('flag', 'st perigo')}<b>${esc(c.quando)}</b></div>
    <p>${esc(c.a)} <span class="suave">×</span> ${esc(c.b)}</p><p class="suave">${svg('sparkle')} ${esc(c.sugestao)}</p>
    ${c.resolvido ? (c.manual || c.porChat ? `<span class="p suave">Resolvido${c.porChat ? ' pelo chat' : ': você mudou o horário'}.</span>` : `<a class="p" href="#/entregas/${c.exec}">Resolvido · ver o que mudou</a>`)
      : ex === 'aguardando' ? `<div class="linha-flex"><a class="p" href="#/aprovacoes/${c.exec}">falta o seu ok</a><button class="btn p ok direita" data-conf-ok="${c.id}">Aprovar</button></div>`
        : ex === 'andando' ? '<span class="rotulo atencao">aplicando…</span>' : `<button class="btn p" data-conf="${c.id}">${svg('sparkle')}${ex === 'recusado' ? 'Tentar de novo' : 'Resolver com o Claude'}</button>`}</div>`;
}
// markdown simples da descrição: **negrito**, *itálico*, `código`, listas com "- "
const mdSimples = (esc, s) => esc(s).split('\n').map((l) => (/^- /.test(l) ? `<li>${l.slice(2)}</li>` : l ? `<p>${l}</p>` : '')).join('')
  .replace(/(<li>.*?<\/li>)+/g, (m) => `<ul>${m}</ul>`).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>');

// ------------------------------------------------------------------ a adição rápida: o que ela entende no texto
const SEMANA_NOMES = [['segunda', 0], ['terça', 1], ['terca', 1], ['quarta', 2], ['quinta', 3], ['sexta', 4], ['sábado', 5], ['sabado', 5], ['domingo', 6]];
export function entender(txt) {
  let t = ' ' + txt + ' ', dia = null, inicio = null, prioridade = 0, dom = null; const tags = [], fichas = [];
  const tira = (re, fn) => { t = t.replace(re, (...m) => { fn(...m); return ' '; }); };
  tira(/\s(depois de amanhã|depois de amanha)(?=\s)/i, () => { dia = HOJE + 2; fichas.push(['calendar', rotData(dia)]); });
  tira(/\s(hoje)(?=\s)/i, () => { dia = HOJE; fichas.push(['calendar', 'Hoje']); });
  tira(/\s(amanhã|amanha)(?=\s)/i, () => { dia = HOJE + 1; fichas.push(['calendar', 'Amanhã']); });
  for (const [n, w] of SEMANA_NOMES) tira(new RegExp(`\\s(${n})(-feira)?(?=\\s)`, 'i'), () => { let d = HOJE + 1; while (sem(d) !== w) d++; dia = d; fichas.push(['calendar', rotData(d)]); });
  tira(/\s(?:às\s)?(\d{1,2})(?:h(\d{2})?|:(\d{2}))(?=\s)/i, (_, h, m1, m2) => { if (+h > 23) return; inicio = `${String(+h).padStart(2, '0')}:${m1 || m2 || '00'}`; fichas.push(['clock', inicio]); });
  tira(/\s!(alta|média|media|baixa)(?=\s)/i, (_, p) => { prioridade = /alta/i.test(p) ? 3 : /baixa/i.test(p) ? 1 : 2; fichas.push(['flag', PRIORIDADES[prioridade][0], 'p' + prioridade]); });
  tira(/\s~([\wà-úÀ-Ú-]+)(?=\s)/, (_, l) => { const n = l.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); const d = DOMINIOS.find((x) => x.id === n || x.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') === n); if (d) { dom = d.id; fichas.push(['pasta', d.nome, 'dom']); } });
  tira(/\s#([\wà-úÀ-Ú-]+)/g, (_, g) => { const n = g.toLowerCase(); tags.push(n); fichas.push(['tag', '#' + n]); const d = dominio(n.normalize('NFD').replace(/[̀-ͯ]/g, '')); if (d && !dom) dom = d.id; });
  if (inicio && dia === null) dia = HOJE;
  return { titulo: t.replace(/\s+/g, ' ').trim(), dia, inicio, prioridade, dominio: dom, tags, fichas };
}

// ------------------------------------------------------------------ um mês pequeno (popover de data, lateral do calendário, hábito)
function miniMes(app, ano, mes, { sel = null, attr = 'data-mini', marca = () => '', titulo = true, nav = '' } = {}) {
  const p1 = new Date(ano, mes, 1), ult = new Date(ano, mes + 1, 0).getDate(), off = (p1.getDay() + 6) % 7;
  const cels = [];
  for (let k = 0; k < off; k++) cels.push('<i></i>');
  for (let n = 1; n <= ult; n++) { const d = diaDe(`${ano}-${String(mes + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`);
    cels.push(`<button type="button" class="${d === HOJE ? 'hoje' : ''} ${d === sel ? 'sel' : ''} ${marca(d)}" ${attr}="${d}" title="${atr(dataCheia(d))}">${n}</button>`); }
  return `<div class="agd-mini">${titulo ? `<div class="agd-mini-cab"><b>${cap(MES_CHEIO[mes])} ${ano}</b>${nav}</div>` : ''}<div class="agd-mini-g">${DIAS.map((x) => `<span>${x[0]}</span>`).join('')}${cels.join('')}</div></div>`;
}

// ====================================================================================================== a página
function montar(el, app, vista) {
  const { svg, esc, ha, params } = app;
  sincronizar();
  if (S.cal.base === null) S.cal.base = HOJE; // o "hoje" só é certo depois de a loja hidratar
  // a rota decide a vista e o que fica aberto
  let selId = null; const folha = vista === 'item' || vista === 'habito';
  if (vista === 'item') {
    selId = params.id;
    if (/^h-/.test(selId)) { S.hab.sel = selId; vista = 'habitos'; selId = null; }
    else { vista = 'tarefas'; const t = loja.tarefas.find((x) => String(x.id) === selId);
      if (t && !t.feita && !filtroDe(S.lista)(t, diaDaTarefa(t))) S.lista = t.dominio && loja.naLente(t.dominio) ? t.dominio : 'todas';
      if (t?.feita && S.lista !== 'feitas' && !filtroDe(S.lista)(t, diaDaTarefa(t))) S.lista = 'feitas'; }
  } else if (vista === 'hoje') { S.lista = 'hoje'; vista = 'tarefas'; }
  else if (vista === 'todas') { S.lista = 'todas'; vista = 'tarefas'; }
  else if (vista === 'lista') { S.lista = params.id; vista = 'tarefas'; }
  else if (vista === 'mes' || vista === 'semana' || vista === 'dia') {
    S.cal.modo = vista;
    try { if (localStorage.getItem('lifeos-agenda-cal') !== vista) { localStorage.setItem('lifeos-agenda-cal', vista); ganchos.guardarVisao?.(vista); } } catch { /* fica só nesta visita */ }
    if (vista === 'dia' && params.data) S.cal.base = diaDe(params.data) ?? HOJE;
    vista = 'cal'; ganchos.abriuCalendario?.();
  }
  else if (vista === 'habito') { S.hab.sel = params.id; vista = 'habitos'; }
  if (vista !== 'tarefas') S.pop = false;
  if (vista === 'cal') S.cal.sel = null; // no calendário não há coluna de detalhe: clicar num cartão abre a janela dele
  const comDet = vista === 'tarefas' ? !!selId : vista !== 'cal';
  el.innerHTML = `<div class="agd v-${vista} ${S.lado ? '' : 'sem-lado'} ${folha ? 'com-item' : ''}" id="agd">
    <nav class="agd-trilho" id="agd-trilho" data-tour="agd.trilho" aria-label="Vistas da Agenda"></nav>
    ${vista === 'tarefas' || vista === 'cal' ? '<aside class="agd-lado" id="agd-lado" aria-label="Listas"></aside>' : ''}
    <section class="agd-centro" id="agd-centro"></section>
    ${comDet || vista === 'tarefas' ? '<aside class="agd-det" id="agd-det" data-tour="agd.detalhe"></aside>' : ''}
    <div class="agd-veu" id="agd-veu"></div></div>`;
  const raiz = el.querySelector('#agd');
  let gesto = null, sup = false, excluido = null; // o arrasto em curso no calendário; o clique a ignorar depois dele; o último evento excluído (para desfazer)
  const topo = document.getElementById('topo');
  const medir = () => raiz.style.setProperty('--agd-topo', (topo?.offsetHeight || 98) + 'px');
  medir(); const ro = new ResizeObserver(medir); if (topo) ro.observe(topo);

  // ---------------------------------------------------------------- trilho
  function trilho() {
    const hojeN = abertasDa('hoje').length, habN = HABITOS.filter((h) => !h.semanal && habitoNoDia(h, HOJE) && !h.hoje && loja.naLente(h.dominio)).length;
    const B = [['cal', rotaDoCalendario(), 'calgrid', 'Calendário', 0], ['tarefas', 'agenda/hoje', 'calcheck', 'Tarefas', hojeN], ['habitos', 'agenda/habitos', 'flame', 'Hábitos', habN], ['foco', 'agenda/foco', 'target', 'Foco', S.foco.estado === 'rodando' ? '•' : 0]];
    return B.map(([v, r, ic, n, k]) => `<a class="${vista === v ? 'on' : ''}" href="#/${v === 'tarefas' ? rotaDaLista(S.lista) : r}" title="${n}" aria-label="${n}">${svg(ic)}${k ? `<em>${k}</em>` : ''}<span>${n}</span></a>`).join('');
  }

  // ---------------------------------------------------------------- lateral das listas
  const avisoLente = () => (loja.lente && dominio(loja.lente) ? `<div class="agd-lente"><span>vendo só <i style="--dc:${cor(loja.lente)}"></i><b>${esc(dominio(loja.lente).nome)}</b></span><button class="btn p nu" data-lente="${atr(loja.lente)}">ver tudo</button></div>` : '');
  function ladoTarefas() {
    const it = (id, nome, ic, n, extraHtml = '') => `<a class="agd-li ${S.lista === id && vista === 'tarefas' ? 'on' : ''}" href="#/${rotaDaLista(id)}" data-drop-lista="${atr(id)}">${extraHtml || svg(ic)}<span>${esc(nome)}</span>${n ? `<small>${n}</small>` : ''}</a>`;
    const doms = DOMINIOS.filter((d) => loja.naLente(d.id));
    return `${avisoLente()}<nav class="agd-li-g" data-tour="agd.inteligentes">${INTELIGENTES.map(([id, n, ic]) => it(id, n, ic, abertasDa(id).length, id === 'hoje' ? `<span class="agd-dia-ic">${dataDe(HOJE).getDate()}</span>` : '')).join('')}</nav>
      <div class="agd-li-sec" data-tour="agd.listas-dom"><div class="agd-li-t"><span>Listas</span><button class="btn-ic nu agd-li-mais" id="agd-nova-lista" title="Nova lista">${svg('plus')}</button></div>
        ${doms.map((d) => it(d.id, d.nome, '', abertasDa(d.id).length, `<i class="agd-bola" style="--dc:${cor(d.id)}"></i>`).replace(/<\/a>$/, `<button class="btn-ic nu agd-li-acoes" id="agd-lm-${atr(d.id)}" data-lista-menu="${atr(d.id)}" title="Renomear, mudar a cor ou arquivar">${svg('dots')}</button></a>`)).join('')}</div>
      <div class="agd-li-sec" data-tour="agd.tags"><div class="agd-li-t"><span>Tags</span></div>${todasTags().slice(0, 9).map(([g, n]) => it('tag-' + g, '#' + g, 'tag', n)).join('') || '<p class="agd-vazio-p">Nenhuma tag.</p>'}</div>
      <div class="agd-li-sec" data-tour="agd.feitas">${it('feitas', 'Concluídas', 'okc', 0)}</div>`;
  }
  function ladoCal() {
    const b = dataDe(S.cal.base), semData = loja.tarefas.filter((t) => ve(t) && !t.feita && diaDaTarefa(t) === null);
    const tem = new Set([...eventos.map((x) => x.dia), ...loja.tarefas.filter((t) => !t.feita).map(diaDaTarefa)]);
    return `${avisoLente()}<div data-tour="agd.mini">${miniMes(app, b.getFullYear(), b.getMonth(), { sel: S.cal.base, attr: 'data-ir-dia', marca: (d) => (tem.has(d) ? 'tem' : ''), nav: `<span class="direita"><button class="btn-ic nu" data-mes="-1" title="Mês anterior">${svg('arrowleft')}</button><button class="btn-ic nu" data-mes="1" title="Próximo mês">${svg('seta')}</button></span>` })}</div>
      <div class="agd-li-sec agd-semdata" data-tour="agd.semdata"><div class="agd-li-t"><span>Sem data</span><small>${semData.length}</small></div>
        <p class="agd-vazio-p">Arraste para um dia ou um horário.</p>
        ${semData.map((t) => `<div class="agd-sd" draggable="true" data-arrasta="${t.id}" data-cal="${t.id}"><i class="agd-chk-mini prio-${t.prioridade || 0}"></i><span>${esc(t.txt)}</span></div>`).join('')}</div>
      <div class="agd-li-sec" data-tour="agd.cal-agendas"><div class="agd-li-t"><span>Agendas de eventos</span><button class="btn-ic nu" id="agd-nova-agenda" title="Nova agenda">${svg('plus')}</button></div>
        ${CALENDARIOS.map((c) => `<label class="agd-li agd-filtro"><input type="checkbox" data-fora-cal="${c.id}" style="accent-color:${c.cor}" ${S.cal.foraCal.has(c.id) ? '' : 'checked'}><span>${esc(c.nome)}</span><button type="button" class="agd-bola-b" id="agd-corcal-${c.id}" data-cor-cal="${c.id}" style="--dc:${c.cor}" title="Mudar a cor da agenda ${atr(c.nome)}"></button></label>`).join('')}</div>
      <div class="agd-li-sec" data-tour="agd.cal-listas"><div class="agd-li-t"><span>Listas de tarefas</span></div>
        ${DOMINIOS.filter((d) => loja.naLente(d.id)).map((d) => `<label class="agd-li agd-filtro"><input type="checkbox" data-fora="${atr(d.id)}" style="accent-color:${cor(d.id)}" ${S.cal.fora.has(d.id) ? '' : 'checked'}><span>${atr(d.nome)}</span><button type="button" class="agd-bola-b" id="agd-cor-${atr(d.id)}" data-cor-lista="${atr(d.id)}" style="--dc:${cor(d.id)}" title="Mudar a cor da lista ${atr(d.nome)}"></button></label>`).join('')}
        <label class="agd-li agd-filtro" data-tour="agd.cal-habitos"><input type="checkbox" id="agd-cal-hab" ${S.cal.habitos ? 'checked' : ''}>${svg('flame')}<span>Hábitos com horário</span></label>
        <div class="agd-legenda" data-tour="agd.cal-legenda"><span><i class="ev"></i>Evento</span><span><i class="t"></i>Tarefa</span><span><i class="prop"></i>Proposta do Claude</span></div></div>
      <div class="agd-li-sec" data-tour="agd.conflitos"><div class="agd-li-t"><span>Conflitos</span><small>${conflitos.filter((c) => !c.resolvido).length}</small></div>${conflitos.map((c) => conflitoHtml(app, c)).join('')}</div>`;
  }

  // ---------------------------------------------------------------- a lista de tarefas
  function linha(t, { mostraLista = true } = {}) {
    const d = diaDaTarefa(t), x = extra(t.id), subs = t.sub || [], sf = subs.filter((s) => s.feito).length, r = x.exec ? loja.exec(x.exec) : null;
    const atrasada = !t.feita && d !== null && d < HOJE;
    return `<div class="agd-t prio-${t.prioridade || 0} ${t.feita ? 'feita' : ''} ${String(t.id) === selId ? 'sel' : ''}" draggable="true" data-arrasta="${t.id}" data-t="${t.id}" data-tour="agd.linha">
      <button class="agd-chk prio-${t.prioridade || 0}" data-chk="${t.id}" title="${t.feita ? 'Reabrir' : 'Concluir'}" aria-label="${t.feita ? 'Reabrir' : 'Concluir'}">${t.feita ? svg('check') : ''}</button>
      <span class="agd-t-tit">${esc(t.txt)}</span>
      <span class="agd-t-ic">${subs.length ? `<span title="Subtarefas">${svg('list2')}${sf}/${subs.length}</span>` : ''}${x.desc ? `<span title="Tem descrição">${svg('doc')}</span>` : ''}${t.repete ? `<span title="${REPETE[t.repete]}">${svg('repetir')}</span>` : ''}${t.skill ? `<span class="agd-t-skill" title="O Claude pode fazer: ${atr(t.skill)}">${svg('zap')}</span>` : ''}${r?.estado === 'aguardando' ? `<span class="agd-t-ok" title="Falta o seu ok">${svg('relc')}</span>` : ''}</span>
      ${(t.tags || []).length ? `<span class="agd-t-tags">${t.tags.slice(0, 2).map((g) => `<span>#${esc(g)}</span>`).join('')}</span>` : ''}
      ${mostraLista && t.dominio ? `<span class="agd-t-lista" title="Lista"><i style="--dc:${cor(t.dominio)}"></i>${esc(dominio(t.dominio)?.nome || '')}</span>` : ''}
      <span class="agd-t-data ${atrasada ? 'atrasada' : ''}">${d !== null ? rotData(d) : ''}${t.inicio ? ` ${t.inicio}` : ''}</span></div>`;
  }
  function cabecalho() {
    const [nome, ic] = nomeDaLista(S.lista), n = S.lista === 'feitas' ? loja.tarefas.filter((t) => t.feita).length : abertasDa(S.lista).length;
    return `<button class="btn-ic nu agd-alt-lado" id="agd-alt-lado" data-tour="agd.alt-lado" title="Mostrar ou esconder as listas">${svg('menu')}</button>
      <h1>${S.lista === 'hoje' ? `<span class="agd-dia-ic">${dataDe(HOJE).getDate()}</span>` : dominio(S.lista) ? `<i class="agd-bola g" style="--dc:${cor(S.lista)}"></i>` : svg(ic)}${esc(nome)}</h1><span class="agd-cab-n">${n}</span>
      <span class="agd-cab-sub suave">${S.lista === 'hoje' ? esc(dataCheia(HOJE)) : S.lista === 'entrada' ? 'tarefas sem lista' : ''}</span>
      <div class="agd-cab-a"><button class="btn-ic nu" id="agd-agrupar" data-tour="agd.agrupar" title="Agrupar e mostrar">${svg('dots')}</button></div>`;
  }
  function listaHtml() {
    const gs = grupos(S.lista), naLista = dominio(S.lista) ? S.lista : null;
    if (!gs.length) return `<div class="agd-vazio">${svg('okc', 'st sucesso')}<h3>${S.lista === 'hoje' ? 'Nada para hoje' : 'Nenhuma tarefa aqui'}</h3><p>Escreva acima para adicionar. Dá para pôr data, hora e prioridade no próprio texto.</p></div>`;
    return gs.map(([k, n, l]) => { const fechado = S.fechados.has(S.lista + ':' + k) || (k === 'feitas' && S.lista !== 'feitas' && !S.verFeitas && !S.fechados.has(S.lista + ':feitas-aberto'));
      return `<section class="agd-g ${k === 'atrasadas' ? 'atrasadas' : ''}" data-grupo="${atr(k)}">
        <button class="agd-g-cab ${fechado ? 'fechado' : ''}" data-grupo-alt="${atr(k)}" data-tour="agd.grupo-cab">${svg('chevdown')}<span>${esc(n)}</span><small>${l.length}</small></button>
        ${fechado ? '' : `<div class="agd-g-l">${l.map((t) => linha(t, { mostraLista: !naLista })).join('')}</div>`}</section>`; }).join('');
  }
  function centroTarefas() {
    const ctx = S.lista === 'amanha' ? 'Amanhã' : dominio(S.lista) ? dominio(S.lista).nome : S.lista === 'hoje' ? 'Hoje' : 'Caixa de entrada'; // nas outras listas (Todas, 7 dias, tags) a tarefa nasce sem data, na caixa de entrada
    return `<header class="agd-cab" id="agd-cab" data-tour="agd.titulo"></header>
      ${S.lista === 'feitas' ? '' : `<form class="agd-rapida" id="agd-rapida" data-tour="agd.rapida" autocomplete="off">${svg('plus')}<input id="agd-rap" placeholder="Adicionar tarefa em ${ctx} · Enter para salvar" aria-label="Adicionar tarefa">
        <span class="agd-rap-dica" title="Escreva no texto: hoje, amanhã, sexta, 9h, 15:30, !alta, #tag, ~lista">amanhã 9h !alta #tag ~lista</span><div class="agd-rap-fichas" id="agd-rap-fichas"></div></form>`}
      <div class="agd-rolo" id="agd-grupos" data-tour="agd.grupos"></div>`;
  }

  // ---------------------------------------------------------------- o detalhe
  function popData(t) {
    const d = diaDaTarefa(t), m = dataDe(d ?? HOJE);
    const prox = (w) => { let x = HOJE + 1; while (sem(x) !== w) x++; return x; };
    return `<div class="agd-pop" id="agd-pop" data-tour="agd.pop">
      <div class="agd-pop-rap"><button data-pdia="${HOJE}" title="Hoje">${svg('calendar')}<small>Hoje</small></button><button data-pdia="${HOJE + 1}" title="Amanhã">${svg('sol')}<small>Amanhã</small></button>
        <button data-pdia="${prox(0)}" title="Próxima segunda">${svg('calgrid')}<small>Segunda</small></button><button data-pdia="" title="Sem data">${svg('x')}<small>Sem data</small></button></div>
      ${miniMes(app, m.getFullYear(), m.getMonth(), { sel: d, attr: 'data-pdia' })}
      <div class="agd-pop-l"><label>${svg('clock')}Horário</label><span><input type="time" id="agd-pop-ini" value="${atr(t.inicio || '')}" aria-label="Início"> – <input type="time" id="agd-pop-fim" value="${atr(t.fim || '')}" aria-label="Fim"></span></div>
      <div class="agd-pop-l"><label>${svg('repetir')}Repetir</label><select id="agd-pop-rep">${Object.entries(REPETE).map(([k, n]) => `<option value="${k}" ${(t.repete || '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="agd-pop-l"><label>${svg('bell')}Lembrete</label><select id="agd-pop-lem">${Object.entries(LEMBRETES).map(([k, n]) => `<option value="${k}" ${String(t.lembrete ?? '') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="agd-pop-pe"><button class="btn p" data-pdia="" data-limpa="1">Limpar</button><button class="btn p pri" id="agd-pop-ok">OK</button></div></div>`;
  }
  function detTarefa(t) {
    const d = diaDaTarefa(t), x = extra(t.id), subs = t.sub || [], r = x.exec ? loja.exec(x.exec) : null, p = t.prioridade || 0;
    const atrasada = !t.feita && d !== null && d < HOJE;
    return `<div class="agd-det-barra">
        <button class="agd-chk prio-${p} ${t.feita ? 'on' : ''}" data-chk="${t.id}" data-tour="agd.det-chk" title="${t.feita ? 'Reabrir' : 'Concluir'}">${t.feita ? svg('check') : ''}</button>
        <span class="agd-det-sep"></span>
        <button class="agd-det-data ${atrasada ? 'atrasada' : ''} ${d === null ? 'vazia' : ''}" id="agd-data" data-tour="agd.data">${svg('calendar')}${d === null ? 'Data e lembrete' : `${rotData(d)}${t.inicio ? `, ${t.inicio}${t.fim ? '–' + t.fim : ''}` : ''}`}${t.repete ? svg('repetir') : ''}${t.lembrete !== undefined && t.lembrete !== '' ? svg('bell') : ''}</button>
        <span class="direita"></span>
        <button class="btn-ic nu agd-flag prio-${p}" id="agd-prio" data-tour="agd.prio" title="Prioridade: ${PRIORIDADES[p][0]}">${svg('flag')}</button>
        <button class="btn-ic nu" id="agd-det-mais" data-tour="agd.det-mais" title="Mais">${svg('dots')}</button>
        <a class="btn-ic nu agd-det-fechar" href="#/${rotaDaLista(S.lista)}" title="Fechar">${svg('x')}</a>
        ${S.pop ? popData(t) : ''}</div>
      <div class="agd-det-corpo">
        <textarea class="agd-det-tit ${t.feita ? 'feita' : ''}" id="agd-tit" data-tour="agd.det-titulo" rows="1" aria-label="Título">${esc(t.txt)}</textarea>
        ${S.editDesc ? `<textarea class="agd-desc-ed" id="agd-desc-ed" data-tour="agd.desc" rows="5" placeholder="Descrição">${esc(x.desc || '')}</textarea>`
          : `<div class="agd-desc ${x.desc ? '' : 'vazia'}" id="agd-desc" data-tour="agd.desc" tabindex="0" title="Clique para editar">${x.desc ? mdSimples(esc, x.desc) : 'Descrição'}</div>`}
        <section class="agd-subs" data-tour="agd.subs"><h4>${svg('list2')}Subtarefas${subs.length ? ` <small>${subs.filter((s) => s.feito).length}/${subs.length}</small>` : ''}</h4>
          ${subs.map((s, k) => `<div class="agd-sub ${s.feito ? 'feito' : ''}"><input type="checkbox" data-sub="${k}" ${s.feito ? 'checked' : ''} aria-label="Concluir subtarefa"><input class="agd-sub-t" data-subtxt="${k}" value="${atr(s.txt)}" aria-label="Subtarefa"><button class="btn-ic nu" data-subx="${k}" title="Tirar">${svg('x')}</button></div>`).join('')}
          <input class="agd-sub-novo" id="agd-sub-novo" placeholder="+ Adicionar subtarefa" aria-label="Nova subtarefa"></section>
        <section class="agd-det-props" data-tour="agd.props">
          <div><span>${svg('pasta')}Lista</span><button class="agd-det-lista" id="agd-lista">${t.dominio ? `<i class="agd-bola" style="--dc:${cor(t.dominio)}"></i>${esc(dominio(t.dominio)?.nome)}` : `${svg('inbox')}Caixa de entrada`}${svg('chevdown')}</button></div>
          <div><span>${svg('tag')}Tags</span><span class="agd-det-tags">${(t.tags || []).map((g) => `<span class="agd-tag">#${esc(g)}<button data-tagx="${atr(g)}" title="Tirar">${svg('x')}</button></span>`).join('')}<input id="agd-tag-novo" list="agd-tags-l" placeholder="${(t.tags || []).length ? '+' : 'Adicionar tag'}" aria-label="Nova tag"><datalist id="agd-tags-l">${todasTags().map(([g]) => `<option value="${atr(g)}">`).join('')}</datalist></span></div>
          ${t.repete ? `<div><span>${svg('repetir')}Repete</span><b>${REPETE[t.repete]}</b></div>` : ''}
          ${t.lembrete !== undefined && t.lembrete !== '' ? `<div><span>${svg('bell')}Lembrete</span><b>${LEMBRETES[t.lembrete]}</b></div>` : ''}
          ${t.skill ? `<div><span>${svg('zap')}Skill</span><code>${esc(t.skill)}</code></div>` : ''}
        </section>
        <section class="agd-claude" data-tour="agd.claude"><h4>${svg('sparkle')}Claude</h4>
          <div class="linha-flex quebra">${selo(app, r)}<button class="btn p ${r ? '' : 'pri'}" id="agd-pedir">${svg('sparkle')}${t.skill ? `Rodar ${esc(t.skill)}` : 'Pedir ao Claude'}${svg('chevdown')}</button></div>
          ${x.pedido && !r ? `<p class="p suave">Sugestão: “${esc(x.pedido)}”</p>` : ''}</section>
        ${(x.linha || []).length ? `<section class="agd-ativ" data-tour="agd.ativ"><h4>${svg('clock')}Atividade</h4>${x.linha.map((l) => `<div class="agd-ativ-i ${l.quem}">${svg(l.ic)}<span>${l.quem === 'voce' ? '<b>Você</b> ' : l.quem === 'claude' ? '<b>Claude</b> ' : ''}${l.txt}<small> · ${ha(l.quando)}</small></span></div>`).join('')}</section>` : ''}
      </div>
      <footer class="agd-det-pe" data-tour="agd.det-pe"><span>Criada por ${esc(x.por || 'você')} · ${ha(x.criada || Date.now())}</span>${t.descartada ? '<span class="rotulo">descartada</span>' : ''}</footer>`;
  }
  function detEvento(x) {
    const prop = estadoProposta(x), c = x.conflito && conflitos.find((y) => y.id === x.conflito), r = x.exec ? loja.exec(x.exec) : null;
    return `<div class="agd-det-barra"><span class="agd-ev-ic" style="--dc:${cor(x.dominio)}">${svg('calendar')}</span>
        <span class="rotulo ${deOnde(x) === 'proposta' ? 'marca' : ''}">${ROTULO_DE[deOnde(x)]}</span>${x.pendente ? '<span class="rotulo atencao" title="Esperando o Claude confirmar no Google Agenda">pendente</span>' : ''}<span class="direita"></span>
        ${vista === 'cal' ? `<button class="btn-ic nu" data-cal-fecha title="Fechar">${svg('x')}</button>` : `<a class="btn-ic nu agd-det-fechar" href="#/${rotaDaLista(S.lista)}" title="Fechar">${svg('x')}</a>`}</div>
      <div class="agd-det-corpo" data-tour="agd.ev-corpo">
        <h2 class="agd-det-tit fixo">${esc(x.nome)}</h2>
        <div class="agd-det-props">
          <div><span>${svg('clock')}Quando</span><b>${cap(dataCheia(x.dia))}${x.ini === null || x.ini === undefined ? ', dia todo' : `, ${hh(x.ini)}–${hh(x.fim)}`}</b></div>
          ${x.onde ? `<div><span>${svg('pin')}Onde</span><b>${esc(x.onde)}</b></div>` : ''}${pessoasDe(x).length ? `<div><span>${svg('users')}Com</span><b>${esc(pessoasDe(x).map((p) => p.nome).join(', '))}</b></div>` : ''}
          <div><span>${svg('pasta')}Lista</span><b><i class="agd-bola" style="--dc:${cor(x.dominio)}"></i> ${esc(dominio(x.dominio)?.nome || '—')}</b></div></div>
        ${x.nota ? `<p class="agd-ev-nota">${svg('sparkle')}${esc(x.nota)}</p>` : ''}
        ${c ? conflitoHtml(app, c) : ''}
        ${deOnde(x) !== 'proposta' ? `<section class="agd-claude" data-tour="agd.ev-claude"><h4>${svg('shield')}${deOnde(x) === 'local' ? 'Da agenda do LifeOS' : 'Do Google Agenda'}</h4><p class="p suave">${deOnde(x) === 'local' ? 'Este compromisso é de uma agenda local do LifeOS. Para mudar o horário ou editar, abra-o no calendário: lá você arrasta, estica e edita.' : 'Este compromisso é do Google Agenda, sincronizado. Para mudar o horário ou editar, abra-o no calendário: lá você arrasta, estica e edita, e a mudança vai para o Google.'}</p>
            <button class="btn p" id="agd-remarcar" data-ev="${x.id}">${svg('sparkle')}Propor outro horário</button></section>`
          : `<section class="agd-claude" data-tour="agd.ev-claude"><h4>${svg('sparkle')}Proposta do Claude</h4>${selo(app, r)}
            <p class="p suave">${prop === 'criado' ? 'Aprovado: o bloco já está no Google Agenda.' : prop === 'aguarda' ? 'O bloco espera o seu ok para ir ao Google Agenda.' : prop === 'recusado' ? 'Você recusou este bloco.' : 'O Claude ainda está montando a semana.'}</p>
            ${prop === 'aguarda' ? `<div class="linha-flex"><a class="btn p" href="#/${x.exec ? 'aprovacoes/' + x.exec : x.proposta ? 'memoria/triagem' : 'agenda/dia/' + isoDe(x.dia)}">Revisar</a><button class="btn p ok" ${x.exec ? `data-aprova="${x.exec}"` : `data-aprova-ev="${atr(x.id)}"`}>${svg('check')}Aprovar</button></div>` : ''}</section>`}
        <a class="p" href="#/agenda/dia/${isoDe(x.dia)}">${svg('calgrid')} Ver o dia no calendário</a>
      </div>`;
  }
  function detVazio() {
    return `<div class="agd-det-vazio">${svg('calcheck')}<p>Clique numa tarefa para ver e mudar a data, a prioridade, as subtarefas e pedir ajuda ao Claude.</p></div>`;
  }
  function detalheHtml(id) {
    if (!id) return detVazio();
    const t = loja.tarefas.find((y) => String(y.id) === String(id)); if (t) return detTarefa(t);
    const x = eventos.find((y) => y.id === id); if (x) return detEvento(x);
    return detVazio();
  }

  // ---------------------------------------------------------------- calendário
  const naCal = (dom) => !S.cal.fora.has(dom) && loja.naLente(dom || null); // tarefas: pela lista
  const calVis = (c) => !S.cal.foraCal.has(c);                                  // eventos: pela agenda
  const corItem = (i) => (i.deposito === 'evento' ? corDoCal(i.cal ?? i.ref?.cal) : cor(i.dominio));
  function itensCal(d) {
    const evs = eventos.filter((x) => ocorreEm(x, d) && calVis(x.cal)).filter((x) => { const p = estadoProposta(x); return p !== 'recusado' && p !== 'montando'; });
    const ts = loja.tarefas.filter((t) => ve(t) && diaDaTarefa(t) === d && naCal(t.dominio) && !(t.inicio && false));
    const hs = S.cal.habitos ? HABITOS.filter((h) => h.inicio && habitoNoDia(h, d) && naCal(h.dominio)) : [];
    return { evs: evs.sort((a, b) => a.ini - b.ini), ts: ordenar(ts), hs };
  }
  const chip = (x, tipo) => {
    if (tipo === 'ev') { const p = estadoProposta(x); return `<button class="agd-chip ev ${p && p !== 'criado' ? 'prop' : ''} ${x.conflito ? 'conf' : ''} ${x.pendente ? 'pend' : ''} ${S.cal.sel === x.id ? 'sel' : ''}" style="--dc:${corDoCal(x.cal)}" draggable="true" data-arrasta="${atr(x.id)}" data-cal="${atr(x.id)}" data-tour="${p ? 'agd.cal-prop' : 'agd.cal-cartao'}" title="${atr(x.nome)} · evento${x.rep ? ' · ' + atr(repeticaoTxt(x)) : ''}${x.pendente ? ' · pendente: o Claude ainda não confirmou no Google Agenda' : ''}">${x.ini === null || x.ini === undefined ? '' : `<b>${hh(x.ini)}</b>`}${esc(x.nome)}</button>`; }
    if (tipo === 'h') return `<span class="agd-chip hab" style="--dc:${cor(x.dominio)}">${svg('flame')}${esc(x.nome)}</span>`;
    return `<button class="agd-chip t ${x.feita ? 'feita' : ''} ${S.cal.sel === String(x.id) ? 'sel' : ''}" style="--dc:${cor(x.dominio)}" draggable="true" data-arrasta="${x.id}" data-cal="${x.id}" data-tour="agd.cal-cartao" title="${atr(x.txt)} · tarefa"><i class="agd-chk-mini prio-${x.prioridade || 0}" data-feito="${x.id}" title="${x.feita ? 'Reabrir' : 'Concluir'}"></i>${x.inicio ? `<b>${x.inicio}</b>` : ''}${esc(x.txt)}</button>`;
  };
  function calBarra() {
    const b = dataDe(S.cal.base), m = S.cal.modo;
    const tit = m === 'mes' ? `${cap(MES_CHEIO[b.getMonth()])} de ${b.getFullYear()}` : m === 'semana' ? (() => { const s0 = S.cal.base - sem(S.cal.base); return `${dataDe(s0).getDate()} – ${dataCurta(s0 + 6)}`; })() : cap(dataCheia(S.cal.base));
    return `<header class="agd-cab agd-cal-cab" data-tour="agd.cal-barra"><button class="btn-ic nu agd-alt-lado" id="agd-alt-lado" data-tour="agd.alt-lado" title="Mostrar ou esconder a lateral">${svg('menu')}</button>
      <h1>${esc(tit)}</h1><div class="agd-cab-a"><button class="btn p" id="agd-cal-novo" data-tour="agd.cal-criar" title="Criar um evento ou uma tarefa">${svg('plus')}Criar</button><button class="btn-ic nu" data-cal-nav="-1" title="Anterior">${svg('arrowleft')}</button><button class="btn p" data-cal-hoje data-tour="agd.cal-hoje">Hoje</button><button class="btn-ic nu" data-cal-nav="1" title="Próximo">${svg('seta')}</button>
      <div class="seg" data-tour="agd.cal-modo"><a class="${m === 'mes' ? 'on' : ''}" href="#/agenda/calendario">Mês</a><a class="${m === 'semana' ? 'on' : ''}" href="#/agenda/semana">Semana</a><a class="${m === 'dia' ? 'on' : ''}" href="#/agenda/dia/${isoDe(S.cal.base)}">Dia</a></div></div></header>`;
  }
  function calMes() {
    const b = dataDe(S.cal.base), p1 = diaDe(`${b.getFullYear()}-${String(b.getMonth() + 1).padStart(2, '0')}-01`), ini = p1 - sem(p1), mes = b.getMonth();
    const ult = new Date(b.getFullYear(), mes + 1, 0).getDate(), semanas = Math.ceil((sem(p1) + ult) / 7);
    const cels = [];
    for (let k = 0; k < semanas * 7; k++) {
      const d = ini + k, fora = dataDe(d).getMonth() !== mes, { evs, ts, hs } = itensCal(d), todos = [...evs.map((x) => chip(x, 'ev')), ...ts.map((t) => chip(t, 't')), ...hs.map((h) => chip(h, 'h'))];
      const sw = 51 + Math.floor(d / 7), frac = sw >= 0 && sw <= 51 && d <= HOJE ? loja.habitos[sw]?.[sem(d)] : null;
      cels.push(`<div class="agd-mes-d ${fora ? 'fora' : ''} ${d === HOJE ? 'hoje' : ''} ${d < HOJE ? 'passou' : ''}" data-drop-dia="${d}" data-tour="agd.cal-dia">
        <div class="agd-mes-n"><a href="#/agenda/dia/${isoDe(d)}" title="${atr(cap(dataCheia(d)))}">${dataDe(d).getDate()}${dataDe(d).getDate() === 1 ? ' ' + MESES[dataDe(d).getMonth()] : ''}</a>${frac !== null && frac !== undefined ? `<i class="agd-hab-ind" title="${Math.round(frac * 6)} de 6 hábitos" style="--v:${frac.toFixed(2)}"></i>` : ''}</div>
        <div class="agd-mes-l">${todos.slice(0, 4).join('')}${todos.length > 4 ? `<a class="agd-mais" href="#/agenda/dia/${isoDe(d)}">+${todos.length - 4} mais</a>` : ''}</div></div>`);
    }
    return `${calBarra()}<div class="agd-mes" data-tour="agd.cal-grade"><div class="agd-mes-sem">${DIAS.map((x) => `<span>${x}</span>`).join('')}</div><div class="agd-mes-g" style="--sem:${semanas}">${cels.join('')}</div></div>`;
  }
  function calHoras(dias) {
    const agora = agoraH(), horas = Array.from({ length: H1 - H0 }, (_, k) => H0 + k);
    const col = (d) => {
      const { ts } = itensCal(d), soDia = ts.filter((t) => !t.inicio);
      const blocos = comHorario(d).filter((i) => (i.deposito === 'habito' ? S.cal.habitos : true) && (i.deposito === 'evento' ? calVis(i.cal) : naCal(i.dominio)) && i.ini < H1 && (i.fim ?? i.ini + 0.5) > H0 && (i.deposito !== 'tarefa' || ve(i.ref)));
      return { soDia, blocos };
    };
    const cols = dias.map((d) => ({ d, ...col(d) }));
    return `${calBarra()}<div class="agd-sem" data-tour="agd.cal-grade" style="--n:${dias.length}">
      <div class="agd-sem-cab" data-tour="agd.cal-dias"><span></span>${cols.map(({ d }) => `<a class="${d === HOJE ? 'hoje' : ''}" href="#/agenda/dia/${isoDe(d)}"><small>${DIAS[sem(d)]}</small><b>${dataDe(d).getDate()}</b></a>`).join('')}</div>
      <div class="agd-sem-dia" data-tour="agd.cal-diatodo"><span class="suave">dia todo</span>${cols.map(({ d, soDia }) => `<div data-drop-dia="${d}">${soDia.map((t) => chip(t, 't')).join('')}</div>`).join('')}</div>
      <div class="agd-sem-rolo" id="agd-sem-rolo" data-tour="agd.cal-horas"><div class="agd-sem-g" style="height:${(H1 - H0) * ALT}px">
        <div class="agd-horas">${horas.map((h) => `<span style="top:${(h - H0) * ALT}px">${String(h).padStart(2, '0')}:00</span>`).join('')}</div>
        ${cols.map(({ d, blocos }) => `<div class="agd-sem-col ${d === HOJE ? 'hoje' : ''}" data-drop-hora="${d}" data-tour="agd.cal-coluna">
          ${blocos.map((i) => { const fim = Math.min(H1, i.fim ?? i.ini + 0.5), ini = Math.max(H0, i.ini), w = 100 / (i.cols || 1), ev = i.deposito === 'evento';
            const p = ev ? estadoProposta(i.ref) : null, selv = S.cal.sel === String(i.id);
            const hab = i.deposito === 'habito', tar = i.deposito === 'tarefa', tipo = hab ? 'hábito' : tar ? 'tarefa' : p ? 'proposta do Claude' : 'evento';
            const ex = [i.rep ? svg('repetir') : '', ev && /^https?:\/\//i.test(i.ref.link || '') ? `<a class="agd-entrar" data-entrar href="${atr(i.ref.link)}" target="_blank" rel="noopener" title="Entrar na chamada: ${atr(i.ref.link)}">${svg('video')}</a>` : ev && i.ref.link ? svg('link') : '', ev && pessoasDe(i.ref).length ? svg('users') : '', i.ref.anexos?.length ? svg('fileup') : ''].join('');
            return `<div class="agd-bloco ${i.deposito} ${(fim - ini) * ALT < 36 ? 'curto' : ''} ${p && p !== 'criado' ? 'prop' : ''} ${i.conflito ? 'conf' : ''} ${ev && i.ref.pendente ? 'pend' : ''} ${i.feito && tar ? 'feita' : ''}" style="--dc:${corItem(i)};top:${(ini - H0) * ALT}px;height:${Math.max(20, (fim - ini) * ALT - 2)}px;left:calc(${(i.col || 0) * w}% + 2px);width:calc(${w}% - 4px)"
              ${hab ? '' : `role="button" tabindex="0" data-cal="${atr(i.id)}" data-bloco="${atr(i.id)}" data-tour="${p ? 'agd.cal-prop' : 'agd.cal-cartao'}"`} title="${atr(i.titulo)} · ${tipo}${i.rep ? ' · ' + atr(repeticaoTxt(i.ref)) : ''}${ev && i.ref.pendente ? ' · pendente: o Claude ainda não confirmou no Google Agenda' : ''}">
              <b>${tar ? `<i class="agd-chk-mini prio-${i.ref.prioridade || 0}" data-feito="${i.id}" title="${i.feito ? 'Reabrir' : 'Concluir'}"></i>` : ''}<span>${esc(i.titulo)}</span></b><small>${hh(i.ini)}–${hh(fim)}${p === 'aguarda' ? ' · falta o seu ok' : ''}${ev && i.ref.pendente ? ' · pendente' : ''}${ex}</small>${hab ? '' : '<i class="agd-alca" data-alca title="Arraste para mudar a duração"></i>'}</div>`; }).join('')}
          ${d === HOJE && agora !== null ? `<i class="agd-agora" style="top:${(agora - H0) * ALT}px" title="Agora"></i>` : ''}</div>`).join('')}
      </div></div></div>`;
  }
  function centroCal() {
    const b = dataDe(S.cal.base), p1 = diaDe(`${b.getFullYear()}-${String(b.getMonth() + 1).padStart(2, '0')}-01`);
    ganchos.garantirDias?.(p1 - sem(p1), p1 - sem(p1) + 41); // outro mês: a ponte manda sob demanda, e a grade se redesenha
    if (S.cal.modo === 'mes') return calMes();
    if (S.cal.modo === 'semana') { const s0 = S.cal.base - sem(S.cal.base); return calHoras(Array.from({ length: 7 }, (_, k) => s0 + k)); }
    return calHoras([S.cal.base]);
  }

  // ---------------------------------------------------------------- hábitos
  const s0 = HOJE - sem(HOJE);
  function centroHab() {
    const hs = HABITOS.filter((h) => loja.naLente(h.dominio)), hoje = hs.filter((h) => habitoNoDia(h, HOJE)), feitos = hoje.filter((h) => h.hoje).length;
    return `<header class="agd-cab" data-tour="agd.hab-cab"><h1>${svg('flame')}Hábitos</h1><span class="agd-cab-n">${feitos}/${hoje.length}</span><span class="agd-cab-sub suave">hoje, ${esc(dataCheia(HOJE))}</span>
        <div class="agd-cab-a"><button class="btn p pri" id="agd-hab-novo" data-tour="agd.hab-novo">${svg('plus')}Novo hábito</button></div></header>
      <div class="agd-rolo"><div class="agd-hab-sem" data-tour="agd.hab-semana"><span></span><span class="c-nome">esta semana</span>${Array.from({ length: 7 }, (_, k) => s0 + k).map((d) => `<span class="${d === HOJE ? 'hoje' : ''}"><small>${DIAS[sem(d)]}</small>${dataDe(d).getDate()}</span>`).join('')}<span class="c-seq">${svg('flame')}</span><span class="c-chk">hoje</span></div>
        <div class="agd-hab-l" data-tour="agd.hab-lista">${hs.map((h) => { const n = numerosDoHabito(h), cai = habitoNoDia(h, HOJE);
          return `<div class="agd-hab ${S.hab.sel === h.id ? 'sel' : ''} ${h.hoje ? 'feito' : ''}" data-hab="${h.id}" data-tour="agd.hab-linha">
            <span class="agd-hab-ic" style="--dc:${cor(h.dominio)}">${svg(h.ic || 'sprout')}</span>
            <span class="agd-hab-t"><b>${esc(h.nome)}</b><small>${esc(h.meta || '')}${h.inicio ? ` · ${h.inicio}` : ''}</small></span>
            ${Array.from({ length: 7 }, (_, k) => s0 + k).map((d) => { const c = checkin(h, d); return `<i class="agd-hab-d ${c === true ? 'sim' : c === false ? 'nao' : d > HOJE ? 'futuro' : 'fora'}" title="${atr(cap(dataCheia(d)))}: ${c === true ? 'feito' : c === false ? 'não feito' : d > HOJE ? 'ainda não' : 'não era dia'}"></i>`; }).join('')}
            <span class="agd-hab-seq" title="Sequência atual">${svg('flame')}${n.atual}</span>
            <button class="agd-hab-chk ${h.hoje ? 'on' : ''}" data-habchk="${h.id}" ${cai ? '' : 'disabled'} title="${cai ? (h.hoje ? 'Desfazer o de hoje' : 'Feito hoje') : 'Não é dia deste hábito'}" data-tour="agd.hab-chk">${svg('check')}</button></div>`; }).join('')}</div></div>`;
  }
  function detHab() {
    const h = HABITOS.find((x) => x.id === S.hab.sel) || HABITOS[0];
    // nenhum hábito ainda (um cofre novo): o estado vazio, no lugar do detalhe
    if (!h) return `<div class="agd-det-vazio">${svg('sprout')}<p>Nenhum hábito ainda. Crie um em “Novo hábito”: cada um vira uma nota em <code>habitos/</code>, e os check-ins, linhas em <code>habitos/registro.jsonl</code>.</p></div>`;
    const n = numerosDoHabito(h);
    return `<div class="agd-det-barra"><span class="agd-hab-ic g" style="--dc:${cor(h.dominio)}">${svg(h.ic || 'sprout')}</span><b class="agd-hab-nome">${esc(h.nome)}</b><span class="direita"></span>
        <a class="btn-ic nu agd-det-fechar" href="#/agenda/habitos" title="Fechar">${svg('x')}</a></div>
      <div class="agd-det-corpo" data-tour="agd.hab-detalhe">
        <p class="suave">${esc(h.meta || '')}${h.nota ? ` · ${esc(h.nota)}` : ''}</p>
        <div class="agd-hab-num" data-tour="agd.hab-num"><div><small>Sequência atual</small><b>${n.atual}</b><span>dias</span></div><div><small>Melhor sequência</small><b>${n.melhor}</b><span>dias</span></div>
          <div><small>Check-ins</small><b>${n.total}</b><span>no total</span></div><div><small>Taxa de ${MES_CHEIO[dataDe(HOJE).getMonth()]}</small><b>${n.taxa}%</b><span>dos dias</span></div></div>
        <div data-tour="agd.hab-mes">${miniMes(app, dataDe(HOJE).getFullYear(), dataDe(HOJE).getMonth(), { attr: 'data-nada', marca: (d) => { const c = checkin(h, d); return c === true ? 'sim' : c === false ? 'nao' : ''; } })}</div>
        <div class="agd-det-props" data-tour="agd.hab-props"><div><span>${svg('repetir')}Repete</span><b>${REPETE[h.repete] || '—'}${h.dias ? ' · ' + h.dias.map((d) => DIAS[d]).join(', ') : ''}</b></div>
          <div><span>${svg('clock')}Horário</span><b>${h.inicio ? `${h.inicio}–${h.fim}` : 'qualquer hora'}</b></div>
          <div><span>${svg('pasta')}Lista</span><b><i class="agd-bola" style="--dc:${cor(h.dominio)}"></i> ${esc(dominio(h.dominio)?.nome || '—')}</b></div></div>
        <p class="p suave" data-tour="agd.hab-arquivo">Cada check-in é uma linha em <code>habitos/registro.jsonl</code>, e o hábito mora em <code>habitos/${esc(String(h.id).replace(/^h-/, ''))}.md</code>. O Claude lê esse histórico quando planeja a sua semana.</p></div>`;
  }

  // ---------------------------------------------------------------- foco
  const F = S.foco;
  const decorrido = () => F.acum + (F.estado === 'rodando' ? (Date.now() - F.inicio) / 1000 : 0);
  const tarefaFoco = () => loja.tarefas.find((t) => t.id === F.tarefa) || loja.tarefas.find((t) => !t.feita);
  function relogio() {
    const e = decorrido(), resta = F.modo === 'pomo' ? Math.max(0, F.alvo - e) : e, frac = F.modo === 'pomo' ? e / F.alvo : (e % 3600) / 3600;
    const mm = String(Math.floor(resta / 60)).padStart(2, '0'), ss = String(Math.floor(resta % 60)).padStart(2, '0'), R = 118, C = 2 * Math.PI * R;
    return { txt: `${mm}:${ss}`, arco: `${(C * Math.min(1, frac)).toFixed(1)} ${C.toFixed(1)}` };
  }
  function centroFoco() {
    const r = relogio(), t = tarefaFoco();
    return `<header class="agd-cab"><h1>${svg('target')}Foco</h1><div class="agd-cab-a"><div class="seg" id="agd-foco-modo" data-tour="agd.foco-modo"><button class="${F.modo === 'pomo' ? 'on' : ''}" data-fmodo="pomo">Pomo</button><button class="${F.modo === 'crono' ? 'on' : ''}" data-fmodo="crono">Cronômetro</button></div></div></header>
      <div class="agd-foco">
        <button class="agd-foco-tarefa" id="agd-foco-tarefa" data-tour="agd.foco-tarefa">${svg('calcheck')}<span>${t ? `Focando em: <b>${esc(t.txt)}</b>` : 'Escolher uma tarefa'}</span>${svg('chevdown')}</button>
        <div class="agd-anel ${F.estado}" data-tour="agd.foco-relogio"><svg viewBox="0 0 260 260" aria-hidden="true"><circle cx="130" cy="130" r="118" class="trilho"/><circle cx="130" cy="130" r="118" class="arco" id="agd-arco" stroke-dasharray="${r.arco}" transform="rotate(-90 130 130)"/></svg>
          <div><b id="agd-tempo">${r.txt}</b><small>${F.estado === 'rodando' ? 'focando' : F.estado === 'pausado' ? 'pausado' : F.modo === 'pomo' ? '25 minutos' : 'cronômetro'}</small></div></div>
        <div class="agd-foco-bt" data-tour="agd.foco-botoes">${F.estado === 'rodando' ? `<button class="btn" id="agd-foco-pausa">${svg('pausa')}Pausar</button>` : `<button class="btn pri" id="agd-foco-vai">${svg('play')}${F.estado === 'pausado' ? 'Continuar' : 'Começar'}</button>`}
          ${F.estado !== 'parado' ? `<button class="btn" id="agd-foco-para">${svg('x')}Parar</button>` : ''}</div>
        <p class="p suave" data-tour="agd.foco-aviso">Durante o foco, os avisos do LifeOS esperam. O que o Claude terminar chega em Entregas depois.</p></div>`;
  }
  function detFoco() {
    const min = FOCO_LOG.reduce((s, x) => s + x.min, 0), pomos = FOCO_LOG.filter((x) => x.tipo === 'pomo').length;
    return `<div class="agd-det-barra"><b>Resumo</b></div><div class="agd-det-corpo">
      <div class="agd-hab-num" data-tour="agd.foco-stats"><div><small>Pomos hoje</small><b>${pomos}</b><span>sessões</span></div><div><small>Foco hoje</small><b>${Math.floor(min / 60) ? `${Math.floor(min / 60)} h ` : ''}${min % 60} min</b><span>no total</span></div>
        <div><small>Total de pomos</small><b>${FOCO_TOTAL.pomos}</b><span>no registro</span></div><div><small>Dias seguidos</small><b>${FOCO_TOTAL.sequencia}</b><span>com foco</span></div></div>
      <section class="agd-ativ" data-tour="agd.foco-log"><h4>${svg('clock')}Registro de hoje</h4>${[...FOCO_LOG].reverse().map((x) => `<div class="agd-ativ-i">${svg(x.tipo === 'pomo' ? 'target' : 'clock')}<span><b>${x.ini}</b> · ${x.min} min · ${esc(x.tarefa)}</span></div>`).join('')}</section></div>`;
  }

  // ---------------------------------------------------------------- desenhar
  function desenhar() {
    por(raiz, '#agd-trilho', trilho());
    if (vista === 'tarefas') {
      por(raiz, '#agd-lado', ladoTarefas());
      if (!raiz.querySelector('#agd-grupos')) por(raiz, '#agd-centro', centroTarefas());
      por(raiz, '#agd-cab', cabecalho());
      por(raiz, '#agd-grupos', listaHtml());
      por(raiz, '#agd-det', detalheHtml(selId));
      autoTit();
    } else if (vista === 'cal') {
      if (gesto) return; // no meio de um arrasto o calendário não se redesenha (redesenha ao soltar)
      por(raiz, '#agd-lado', ladoCal());
      const rolo = raiz.querySelector('#agd-sem-rolo'), top = rolo?.scrollTop;
      por(raiz, '#agd-centro', centroCal());
      const r2 = raiz.querySelector('#agd-sem-rolo'); if (r2) r2.scrollTop = top ?? Math.max(0, (Math.min(agoraH() ?? 9, 18) - H0 - 2) * ALT);
    } else if (vista === 'habitos') { por(raiz, '#agd-centro', centroHab()); por(raiz, '#agd-det', detHab()); }
    else { por(raiz, '#agd-centro', centroFoco()); por(raiz, '#agd-det', detFoco()); }
  }
  const autoTit = () => { const t = raiz.querySelector('#agd-tit'); if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
  const refazer = () => { // trocou a estrutura (lado, detalhe do calendário): monta de novo a página
    raiz.classList.toggle('sem-lado', !S.lado);
    desenhar();
  };
  desenhar();
  { const rol = raiz.querySelector('#agd-grupos'), s = raiz.querySelector('.agd-t.sel'); if (rol && S.rolLista !== undefined) rol.scrollTop = S.rolLista; if (s && rol && (s.offsetTop < rol.scrollTop || s.offsetTop > rol.scrollTop + rol.clientHeight - 40)) s.scrollIntoView({ block: 'center' }); }
  raiz.querySelector('#agd-grupos')?.addEventListener('scroll', (e) => { S.rolLista = e.target.scrollTop; });

  // ---------------------------------------------------------------- foco: o relógio anda
  let tic = null;
  if (vista === 'foco') tic = setInterval(() => {
    if (F.estado !== 'rodando') return;
    if (F.modo === 'pomo' && decorrido() >= F.alvo) { F.estado = 'parado'; F.acum = 0; registrarFoco(tarefaFoco()?.txt || 'Foco', 25, 'pomo', tarefaFoco()); app.toast('Pomo concluído: 25 minutos de foco. Faça uma pausa de 5.'); desenhar(); return; }
    const r = relogio(), t = raiz.querySelector('#agd-tempo'), a = raiz.querySelector('#agd-arco'); if (t) t.textContent = r.txt; if (a) a.setAttribute('stroke-dasharray', r.arco);
  }, 250);

  // ---------------------------------------------------------------- ações
  const tarefaSel = () => loja.tarefas.find((t) => String(t.id) === String(vista === 'cal' ? S.cal.sel : selId));
  const concluir = (id, linhaEl) => {
    const t = loja.tarefas.find((x) => String(x.id) === String(id)); if (!t) return;
    const ir = () => { marcar(String(t.id)); if (!t.feita) return; app.toast(`Concluída: <b>${esc(t.txt)}</b> <button class="btn p nu" data-desfaz="${t.id}">Desfazer</button>`); };
    if (linhaEl && !t.feita) { linhaEl.classList.add('saindo'); setTimeout(ir, 320); } else ir();
  };
  function menuAgrupar(b) {
    const m = app.menu(b, `<h4>Agrupar por</h4>${[['data', 'Data', 'calendar'], ['lista', 'Lista', 'pasta'], ['prioridade', 'Prioridade', 'flag']].map(([k, n, ic]) => `<button data-agr="${k}">${svg(S.agrupar === k ? 'okc' : ic, S.agrupar === k ? 'st sucesso' : '')}${n}</button>`).join('')}
      <hr><button data-agr-feitas="1">${svg(S.verFeitas ? 'okc' : 'olho', S.verFeitas ? 'st sucesso' : '')}${S.verFeitas ? 'Esconder' : 'Mostrar'} as concluídas</button><button data-agr-fecha="1">${svg('minus')}Recolher os grupos</button>`);
    m?.addEventListener('click', (ev) => { const x = ev.target.closest('button'); if (!x) return;
      if (x.dataset.agr) S.agrupar = x.dataset.agr; else if (x.dataset.agrFeitas) S.verFeitas = !S.verFeitas; else if (x.dataset.agrFecha) grupos(S.lista).forEach(([k]) => S.fechados.add(S.lista + ':' + k));
      desenhar(); });
  }
  function menuPrio(b, t) {
    const m = app.menu(b, `<h4>Prioridade</h4>${[3, 2, 1, 0].map((p) => `<button data-prio="${p}" class="agd-m-prio prio-${p}">${svg('flag')}${PRIORIDADES[p][0]}${(t.prioridade || 0) === p ? svg('check') : ''}</button>`).join('')}`);
    m?.addEventListener('click', (ev) => { const x = ev.target.closest('[data-prio]'); if (x) defTarefa(t.id, 'prioridade', +x.dataset.prio || 0); });
  }
  function menuLista(b, t) {
    const m = app.menu(b, `<h4>Mover para</h4><button data-mlista="">${svg('inbox')}Caixa de entrada</button>${DOMINIOS.map((d) => `<button data-mlista="${atr(d.id)}"><i class="agd-bola" style="--dc:${cor(d.id)}"></i>${atr(d.nome)}${t.dominio === d.id ? svg('check') : ''}</button>`).join('')}`);
    m?.addEventListener('click', (ev) => { const x = ev.target.closest('[data-mlista]'); if (x) { defTarefa(t.id, 'dominio', x.dataset.mlista || null); app.toast(`Movida para <b>${esc(dominio(x.dataset.mlista)?.nome || 'Caixa de entrada')}</b>.`); } });
  }
  function menuMais(b, t) {
    const m = app.menu(b, `<h4>${esc(t.txt)}</h4>${t.inicio ? `<button data-mm="google">${svg('calendar')}Mostrar no Google Agenda</button>` : ''}
      <button data-mm="dup">${svg('copy')}Duplicar</button><a href="#/agenda/dia/${isoDe(diaDaTarefa(t) ?? HOJE)}">${svg('calgrid')}Ver no calendário</a><hr>
      <button data-mm="desc">${svg(t.descartada ? 'refresh' : 'trash')}${t.descartada ? 'Restaurar' : 'Descartar'}</button>`);
    m?.addEventListener('click', (ev) => { const x = ev.target.closest('[data-mm]'); if (!x) return;
      if (x.dataset.mm === 'google') espelhar(app, t);
      else if (x.dataset.mm === 'dup') { const id = novaTarefaCompleta({ txt: t.txt + ' (cópia)', dominio: t.dominio, dia: diaDaTarefa(t), inicio: t.inicio, prioridade: t.prioridade, tags: [...(t.tags || [])] }); app.ir('agenda/item/' + id); }
      else { defTarefa(t.id, 'descartada', t.descartada ? null : true); app.toast(t.descartada ? 'Descartada. Ela continua em Concluídas → Descartadas; nada foi apagado.' : 'Restaurada.'); if (t.descartada) app.ir(rotaDaLista(S.lista)); } });
  }
  function menuPedir(b, t) {
    const x = extra(t.id), op = [...(t.skill ? [[t.skill, `Rodar ${t.skill}`, 'zap']] : []), ...(x.pedido ? [[x.pedido, x.pedido, 'sparkle']] : []),
      [`Dividir em subtarefas: ${t.txt}`, 'Dividir em subtarefas', 'list2'], [`/agendar achar um horário para “${t.txt}”`, 'Achar um horário na agenda', 'calendar'], [`Fazer por mim: ${t.txt}`, 'Fazer por mim', 'sparkle']];
    const m = app.menu(b, `<h4>Pedir ao Claude</h4>${op.map(([p, n, ic], k) => `<button data-ped="${k}">${svg(ic)}${esc(n)}</button>`).join('')}<hr><button data-ped="outro">${svg('sparkle')}Outro pedido…<kbd>/</kbd></button>`);
    m?.addEventListener('click', (ev) => { const y = ev.target.closest('[data-ped]'); if (!y) return; if (y.dataset.ped === 'outro') app.abrirPaleta(`sobre “${t.txt}”: `); else pedir(app, t, op[+y.dataset.ped][0]); });
  }
  function menuFocoTarefa(b) {
    const ts = abertasDa('hoje').concat(abertasDa('semana')).filter((t, k, l) => l.indexOf(t) === k).slice(0, 10);
    const m = app.menu(b, `<h4>Focar em</h4>${ts.map((t) => `<button data-ft="${t.id}"><i class="agd-chk-mini prio-${t.prioridade || 0}"></i>${esc(t.txt)}</button>`).join('')}`, { direita: false });
    m?.addEventListener('click', (ev) => { const y = ev.target.closest('[data-ft]'); if (y) { F.tarefa = +y.dataset.ft; desenhar(); } });
  }
  function janelaHabito() {
    const j = app.janela(`<div class="janela-cab">${svg('flame')}Novo hábito</div>
      <div class="janela-corpo pilha"><label class="pilha"><span class="neg">Nome</span><input class="entrada" id="agd-nh-nome" placeholder="Ex.: Alongar" autocomplete="off"></label>
        <div class="linha-flex quebra"><label class="pilha"><span class="neg">Repete</span><select class="entrada" id="agd-nh-rep"><option value="dia">Todo dia</option><option value="uteis">Dias úteis</option><option value="semana">Toda semana</option></select></label>
          <label class="pilha"><span class="neg">Horário (opcional)</span><input class="entrada" type="time" id="agd-nh-ini"></label>
          <label class="pilha"><span class="neg">Lista</span><select class="entrada" id="agd-nh-dom">${DOMINIOS.map((d) => `<option value="${atr(d.id)}" ${d.id === 'saude' ? 'selected' : ''}>${atr(d.nome)}</option>`).join('')}</select></label></div>
        <p class="p suave">Com horário, ele aparece no calendário. A sequência começa hoje.</p></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="agd-nh-ok">Criar</button></div>`);
    const nome = j.el.querySelector('#agd-nh-nome'); nome.focus();
    const ok = () => { const n = nome.value.trim(); if (!n) { nome.focus(); return; }
      const id = novoHabito(n, { dominio: j.el.querySelector('#agd-nh-dom').value, inicio: j.el.querySelector('#agd-nh-ini').value || null, repete: j.el.querySelector('#agd-nh-rep').value });
      j.fechar(); S.hab.sel = id; app.toast(`Hábito <b>${esc(n)}</b> criado.`); desenhar(); };
    j.el.querySelector('#agd-nh-ok').addEventListener('click', ok); nome.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
  }

  // ---------------------------------------------------------------- listas: criar, renomear, mudar a cor, arquivar
  function janelaLista(d = null) {
    let corSel = d?.cor || CORES.find(([, c]) => !DOMINIOS.some((x) => x.cor === c))?.[1] || CORES[0][1];
    const j = app.janela(`<div class="janela-cab">${svg(d ? 'pencil' : 'plus')}${d ? 'Editar a lista' : 'Nova lista'}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo pilha agd-nl">
        <label class="pilha"><span class="neg">Nome</span><input class="entrada" id="agd-nl-nome" placeholder="Ex.: Mudança, Viagem, Faculdade" autocomplete="off" value="${atr(d?.nome || '')}"></label>
        <div class="pilha"><span class="neg">Cor</span><div class="agd-cores" id="agd-nl-cores">${CORES.map(([n, c]) => `<button type="button" class="agd-cor ${c === corSel ? 'on' : ''}" data-cor="${atr(c)}" style="--dc:${c}" title="${n}" aria-label="${n}"></button>`).join('')}</div></div>
        <p class="p suave">${d ? 'O nome e a cor mudam em todo o LifeOS.' : 'Cada lista é um domínio da sua vida: aparece aqui, na lente do LifeOS e para mover tarefas.'}</p>
      </div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="agd-nl-ok">${d ? 'Salvar' : 'Criar a lista'}</button></div>`);
    const nome = j.el.querySelector('#agd-nl-nome'); nome.focus(); nome.select();
    j.el.querySelector('#agd-nl-cores').addEventListener('click', (ev) => { const b = ev.target.closest('[data-cor]'); if (!b) return; corSel = b.dataset.cor; j.el.querySelectorAll('.agd-cor').forEach((x) => x.classList.toggle('on', x === b)); });
    const ok = () => {
      const n = nome.value.trim(); if (!n) { nome.focus(); return; }
      const r = d ? editarDominio(d.id, { nome: n, cor: corSel }) : criarDominio(n, corSel);
      if (!r) { app.toast(`Já existe uma lista chamada <b>${esc(n)}</b>.`); nome.focus(); return; }
      j.fechar(); loja.avisar();
      if (d) { app.toast('Lista atualizada.'); refazer(); } else { app.toast(`Lista <b>${esc(r.nome)}</b> criada. Arraste tarefas para ela ou escreva <code>~${esc(r.nome.toLowerCase())}</code> ao adicionar.`); app.ir('agenda/lista/' + r.id); }
    };
    j.el.querySelector('#agd-nl-ok').addEventListener('click', ok);
    nome.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ok(); });
  }
  function menuDaLista(b, id) { // o ⋯ de uma lista: renomear, mudar a cor, arquivar
    const d = dominio(id); if (!d) return;
    const n = loja.tarefas.filter((t) => t.dominio === id && !t.feita).length;
    const m = app.menu(b, `<h4>${esc(d.nome)}</h4><button data-lm="editar">${svg('pencil')}Renomear ou mudar a cor</button><hr><button data-lm="arquivar">${svg('box')}Arquivar a lista<small class="suave">${n ? `${n} ${n === 1 ? 'tarefa volta' : 'tarefas voltam'} para a Caixa de entrada` : 'está vazia'}</small></button>`);
    m?.addEventListener('click', (ev) => { const x = ev.target.closest('[data-lm]'); if (!x) return;
      if (x.dataset.lm === 'editar') { janelaLista(d); return; }
      for (const t of loja.tarefas) if (t.dominio === id) t.dominio = null;
      arquivarDominio(id); if (loja.lente === id) loja.verPor(null); loja.avisar();
      app.toast(`Lista <b>${esc(d.nome)}</b> arquivada.${n ? ` ${n} ${n === 1 ? 'tarefa foi' : 'tarefas foram'} para a Caixa de entrada.` : ''} Nada foi apagado.`);
      if (S.lista === id) app.ir('agenda/lista/entrada'); else refazer(); });
  }
  el.addEventListener('click', (e) => {
    const alvo = (s) => e.target.closest(s);
    let x;
    if (alvo('#agd-nova-lista')) { e.preventDefault(); janelaLista(); return; }
    if ((x = alvo('[data-lista-menu]'))) { e.preventDefault(); e.stopPropagation(); menuDaLista(x, x.dataset.listaMenu); return; }
    if (S.pop && !alvo('#agd-pop') && !alvo('#agd-data')) { S.pop = false; desenhar(); }
    if ((x = alvo('[data-chk]'))) { e.preventDefault(); e.stopPropagation(); concluir(x.dataset.chk, x.closest('.agd-t')); return; }
    if (alvo('#agd-alt-lado')) { if (matchMedia('(max-width: 760px)').matches) raiz.classList.toggle('gav'); else { S.lado = !S.lado; refazer(); } return; }
    if (alvo('#agd-veu')) { raiz.classList.remove('gav'); return; }
    if ((x = alvo('[data-grupo-alt]'))) { const k = S.lista + ':' + x.dataset.grupoAlt;
      if (x.dataset.grupoAlt === 'feitas' && S.lista !== 'feitas' && !S.verFeitas) { const a = S.lista + ':feitas-aberto'; S.fechados.has(a) ? S.fechados.delete(a) : S.fechados.add(a); }
      else S.fechados.has(k) ? S.fechados.delete(k) : S.fechados.add(k);
      desenhar(); return; }
    if ((x = alvo('.agd-t[data-t]'))) { if (alvo('a, input, button')) return; app.ir('agenda/item/' + x.dataset.t); return; }
    if ((x = alvo('#agd-agrupar'))) { menuAgrupar(x); return; }
    // detalhe da tarefa
    const t = tarefaSel();
    if (t) {
      if (alvo('#agd-data')) { S.pop = !S.pop; desenhar(); return; }
      if ((x = alvo('[data-pdia]'))) { const v = x.dataset.pdia; if (v === '') { defTarefa(t.id, 'dia', null); defTarefa(t.id, 'inicio', null); defTarefa(t.id, 'fim', null); if (x.dataset.limpa) { defTarefa(t.id, 'repete', null); defTarefa(t.id, 'lembrete', null); } } else definir(String(t.id), 'dia', isoDe(+v)); S.pop = !!x.closest('.agd-mini') || false; if (x.closest('.agd-pop-rap')) S.pop = false; desenhar(); return; }
      if (alvo('#agd-pop-ok')) { S.pop = false; desenhar(); return; }
      if ((x = alvo('#agd-prio'))) { menuPrio(x, t); return; }
      if ((x = alvo('#agd-lista'))) { menuLista(x, t); return; }
      if ((x = alvo('#agd-det-mais'))) { menuMais(x, t); return; }
      if ((x = alvo('#agd-pedir'))) { menuPedir(x, t); return; }
      if (alvo('#agd-desc')) { S.editDesc = true; desenhar(); const d = raiz.querySelector('#agd-desc-ed'); d?.focus(); return; }
      if ((x = alvo('[data-subx]'))) { const s = [...(t.sub || [])]; s.splice(+x.dataset.subx, 1); defTarefa(t.id, 'sub', s); return; }
      if ((x = alvo('[data-tagx]'))) { defTarefa(t.id, 'tags', (t.tags || []).filter((g) => g !== x.dataset.tagx)); return; }
    }
    // calendário
    if (vista === 'cal' && sup) { sup = false; return; } // acabou de arrastar ou esticar: não é um clique
    if ((x = alvo('[data-feito]'))) { e.preventDefault(); e.stopPropagation(); marcar(x.dataset.feito); return; }
    if ((x = alvo('[data-cor-lista]'))) { e.preventDefault(); e.stopPropagation(); menuCorLista(x, x.dataset.corLista); return; }
    if ((x = alvo('[data-cor-cal]'))) { e.preventDefault(); e.stopPropagation(); menuCorLista(x, x.dataset.corCal, true); return; }
    if (alvo('#agd-nova-agenda')) { e.preventDefault(); janelaAgenda(); return; }
    if (alvo('#agd-cal-novo')) { const h = Math.min(H1 - 1, Math.ceil((agoraH() ?? 9) * 2) / 2); janelaCal({ novo: { dia: S.cal.modo === 'dia' ? S.cal.base : HOJE, ini: h, fim: h + 1 } }); return; }
    if (alvo('[data-entrar]')) return; // o link da chamada abre numa aba nova, sem abrir o evento
    if ((x = alvo('[data-cal]')) && vista === 'cal') { const dz = x.closest('[data-drop-hora], [data-drop-dia]'); janelaCal({ id: x.dataset.cal, de: dz ? +(dz.dataset.dropHora ?? dz.dataset.dropDia) : null }); return; }
    if (vista === 'cal' && (x = alvo('.agd-mes-d')) && !alvo('a, button, .agd-chip')) { janelaCal({ novo: { dia: +x.dataset.dropDia, ini: 9, fim: 10 } }); return; }
    if ((x = alvo('[data-cal]'))) { app.ir('agenda/item/' + x.dataset.cal); return; }
    if (alvo('[data-cal-fecha]')) { S.cal.sel = null; refazer(); return; }
    if ((x = alvo('[data-cal-nav]'))) { const k = +x.dataset.calNav, b = dataDe(S.cal.base);
      if (S.cal.modo === 'mes') S.cal.base = diaDe(`${new Date(b.getFullYear(), b.getMonth() + k, 1).getFullYear()}-${String(new Date(b.getFullYear(), b.getMonth() + k, 1).getMonth() + 1).padStart(2, '0')}-01`);
      else S.cal.base += S.cal.modo === 'semana' ? 7 * k : k;
      if (S.cal.modo === 'dia') app.ir('agenda/dia/' + isoDe(S.cal.base)); else desenhar(); return; }
    if (alvo('[data-cal-hoje]')) { S.cal.base = HOJE; if (S.cal.modo === 'dia') app.ir('agenda/dia/' + isoDe(HOJE)); else desenhar(); return; }
    if ((x = alvo('[data-mes]'))) { const b = dataDe(S.cal.base), n = new Date(b.getFullYear(), b.getMonth() + +x.dataset.mes, 1); S.cal.base = diaDe(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-01`); desenhar(); return; }
    if ((x = alvo('[data-ir-dia]'))) { S.cal.base = +x.dataset.irDia; if (S.cal.modo === 'dia') app.ir('agenda/dia/' + isoDe(S.cal.base)); else desenhar(); return; }
    if ((x = alvo('[data-conf]'))) { aplicarConflito(app, conflitos.find((c) => c.id === x.dataset.conf)); return; }
    if ((x = alvo('[data-conf-ok]'))) { const c = conflitos.find((y) => y.id === x.dataset.confOk); loja.aprovar(c.exec); app.toast('Aprovado. O Claude muda a agenda e avisa quando terminar.'); return; }
    if ((x = alvo('[data-aprova]'))) { loja.aprovar(x.dataset.aprova); feitoPasso('aprovar'); app.toast('Aprovado. Os blocos vão para o Google Agenda.'); return; }
    if ((x = alvo('[data-aprova-ev]'))) { aceitarProposta(x.dataset.aprovaEv); feitoPasso('aprovar'); app.toast('Aprovado: a proposta virou um evento.'); return; }
    if ((x = alvo('#agd-remarcar'))) { remarcar(app, eventos.find((y) => y.id === x.dataset.ev)); return; }
    // hábitos
    if ((x = alvo('[data-habchk]'))) { e.stopPropagation(); marcarHabito(x.dataset.habchk); const h = HABITOS.find((y) => y.id === x.dataset.habchk); if (h.hoje) app.toast(`${esc(h.nome)}: feito hoje. Sequência de ${numerosDoHabito(h).atual} ${numerosDoHabito(h).atual === 1 ? 'dia' : 'dias'}.`); desenhar(); return; }
    if ((x = alvo('[data-hab]'))) { S.hab.sel = x.dataset.hab; if (matchMedia('(max-width: 760px)').matches) app.ir('agenda/habito/' + x.dataset.hab); else desenhar(); return; }
    if (alvo('#agd-hab-novo')) { janelaHabito(); return; }
    // foco
    if ((x = alvo('[data-fmodo]'))) { if (F.estado === 'parado') { F.modo = x.dataset.fmodo; desenhar(); } else app.toast('Pare a sessão antes de trocar de modo.'); return; }
    if (alvo('#agd-foco-vai')) { F.inicio = Date.now(); F.estado = 'rodando'; feitoPasso('foco'); desenhar(); return; }
    if (alvo('#agd-foco-pausa')) { F.acum = decorrido(); F.estado = 'pausado'; desenhar(); return; }
    if (alvo('#agd-foco-para')) { const m = Math.round(decorrido() / 60); F.estado = 'parado'; F.acum = 0; if (m >= 1) { registrarFoco(tarefaFoco()?.txt || 'Foco', m, F.modo, tarefaFoco()); app.toast(`${m} min de foco registrados.`); } desenhar(); return; }
    if ((x = alvo('#agd-foco-tarefa'))) { menuFocoTarefa(x); return; }
    if (alvo('a[href^="#/"]')) raiz.classList.remove('gav');
  });
  // campos
  el.addEventListener('input', (e) => {
    if (e.target.id === 'agd-rap') { const r = entender(e.target.value); raiz.querySelector('#agd-rap-fichas').innerHTML = r.fichas.map(([ic, n, c]) => `<span class="agd-ficha ${c || ''}">${svg(ic)}${esc(n)}</span>`).join(''); raiz.querySelector('#agd-rapida').classList.toggle('tem', !!e.target.value.trim()); }
    if (e.target.id === 'agd-tit') autoTit();
  });
  el.addEventListener('submit', (e) => {
    if (e.target.id !== 'agd-rapida') return;
    e.preventDefault();
    const inp = raiz.querySelector('#agd-rap'), r = entender(inp.value); if (!r.titulo) { inp.focus(); return; }
    const domLista = dominio(S.lista) ? S.lista : null;
    const dia = r.dia ?? (S.lista === 'hoje' ? HOJE : S.lista === 'amanha' ? HOJE + 1 : null);
    const id = novaTarefaCompleta({ txt: r.titulo, dominio: r.dominio || domLista, dia, inicio: r.inicio, prioridade: r.prioridade, tags: [...r.tags, ...(S.lista.startsWith('tag-') ? [S.lista.slice(4)] : [])] });
    inp.value = ''; raiz.querySelector('#agd-rap-fichas').innerHTML = ''; raiz.querySelector('#agd-rapida').classList.remove('tem');
    feitoPasso('tarefa');
    const t = loja.tarefas.find((y) => y.id === id);
    if (!filtroDe(S.lista)(t, diaDaTarefa(t))) app.toast(`Criada em <b>${esc(dominio(t.dominio)?.nome || 'Caixa de entrada')}</b>${diaDaTarefa(t) !== null ? `, ${rotData(diaDaTarefa(t)).toLowerCase()}` : ''}. <a href="#/agenda/item/${id}">Abrir</a>`);
    inp.focus();
  });
  el.addEventListener('keydown', (e) => {
    if (e.target.id === 'agd-tit' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    if (e.target.id === 'agd-sub-novo' && e.key === 'Enter') { e.preventDefault(); const v = e.target.value.trim(), t = tarefaSel(); if (!v || !t) return; defTarefa(t.id, 'sub', [...(t.sub || []), { txt: v, feito: false }]); raiz.querySelector('#agd-sub-novo')?.focus(); }
    if (e.target.id === 'agd-tag-novo' && e.key === 'Enter') { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); }
    if (e.target.matches?.('[data-subtxt]') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    if (e.key === 'Escape' && S.pop) { S.pop = false; desenhar(); }
  });
  el.addEventListener('change', (e) => {
    const t = tarefaSel(), g = e.target;
    if (g.matches('[data-fora-cal]')) { S.cal.foraCal[g.checked ? 'delete' : 'add'](g.dataset.foraCal); desenhar(); return; }
    if (g.matches('[data-fora]')) { S.cal.fora[g.checked ? 'delete' : 'add'](g.dataset.fora); desenhar(); return; }
    if (g.id === 'agd-cal-hab') { S.cal.habitos = g.checked; desenhar(); return; }
    if (!t) return;
    if (g.id === 'agd-tit') { const v = g.value.replace(/\s+/g, ' ').trim(); if (v && v !== t.txt) defTarefa(t.id, 'txt', v); }
    else if (g.id === 'agd-desc-ed') { extra(t.id).desc = g.value.trim(); S.editDesc = false; loja.avisar(); }
    else if (g.matches('[data-sub]')) { const s = (t.sub || []).map((x, k) => (k === +g.dataset.sub ? { ...x, feito: g.checked } : x)); defTarefa(t.id, 'sub', s); }
    else if (g.matches('[data-subtxt]')) { const v = g.value.trim(), s = (t.sub || []).map((x, k) => (k === +g.dataset.subtxt ? { ...x, txt: v || x.txt } : x)); defTarefa(t.id, 'sub', s); }
    else if (g.id === 'agd-tag-novo') { const v = g.value.trim().replace(/^#/, '').toLowerCase(); if (v && !(t.tags || []).includes(v)) defTarefa(t.id, 'tags', [...(t.tags || []), v]); raiz.querySelector('#agd-tag-novo')?.focus(); }
    else if (g.id === 'agd-pop-ini') { if (g.value) definir(String(t.id), 'inicio', g.value); else { defTarefa(t.id, 'inicio', null); defTarefa(t.id, 'fim', null); } }
    else if (g.id === 'agd-pop-fim') { if (g.value) definir(String(t.id), 'fim', g.value); }
    else if (g.id === 'agd-pop-rep') defTarefa(t.id, 'repete', g.value || null);
    else if (g.id === 'agd-pop-lem') defTarefa(t.id, 'lembrete', g.value === '' ? null : g.value);
  });
  el.addEventListener('focusout', (e) => { if (e.target.id === 'agd-desc-ed') { const t = tarefaSel(); if (t) extra(t.id).desc = e.target.value.trim(); S.editDesc = false; setTimeout(() => loja.avisar(), 0); } });

  // ---------------------------------------------------------------- calendário: a janela do cartão, como no Google Agenda
  const horaTxt = (h) => (h === null || h === undefined ? '' : hh(h));
  const ALCANCE = { todos: ' (a série inteira)', este: ' (só este)', seguintes: ' (este e os seguintes)' };
  const avisoMudou = (i, escopo = 'todos', dia = null) => { if (!i) return; const d = dia ?? i.dia, o = i.deposito === 'evento' ? deOnde(i.ref) : null;
    app.toast(`<b>${esc(i.titulo)}</b>: ${d === null ? 'sem data' : rotData(d).toLowerCase()}${i.ini !== null ? `, ${hh(i.ini)}–${hh(i.fim ?? i.ini + 0.5)}` : ''}${i.rep || escopo !== 'todos' ? ALCANCE[escopo] : ''}${o === 'google' ? ' · vai para o Google Agenda' : o === 'demo' ? ' · na agenda de demonstração' : ''}`); };
  /** Mudar um evento que se repete pergunta o alcance, como o Google: 'este', 'seguintes' ou 'todos' (null se você desistir). */
  function perguntarEscopo(nome, verbo = 'Mudar') {
    return new Promise((ok) => {
      let feito = false;
      const j = app.janela(`<div class="janela-cab">${svg('repetir')}${verbo} um evento que se repete<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
        <div class="janela-corpo pilha"><p class="p"><b>${esc(nome)}</b> faz parte de uma série. A mudança vale para:</p>
          <div class="pilha agd-escopo">${[['este', 'Só este'], ['seguintes', 'Este e os seguintes'], ['todos', 'Todos']].map(([k, n], z) => `<button class="btn ${z === 0 ? 'pri' : ''}" data-escopo="${k}">${n}</button>`).join('')}</div></div>
        <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button></div>`, { classe: 'agd-janela-escopo' });
      j.el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-escopo]'); if (!b) return; feito = true; j.fechar(); ok(b.dataset.escopo); });
      j.el.querySelector('[data-escopo]').focus();
      const mo = new MutationObserver(() => { if (!j.el.isConnected) { mo.disconnect(); if (!feito) ok(null); } });
      mo.observe(document.body, { childList: true });
    });
  }
  /** Muda o horário de um item; num evento que se repete, pergunta o alcance antes. */
  function moverItem(id, d, ini, fim, de) {
    const i = item(id); if (!i) return;
    const vai = (escopo) => { darHorario(id, d, ini, fim, de, escopo); desenhar(); avisoMudou(item(id), escopo, escopo === 'todos' ? null : d); };
    if (i.deposito === 'evento' && i.ref.rep && de !== null && de !== undefined) { desenhar(); perguntarEscopo(i.titulo).then((e) => (e ? vai(e) : desenhar())); return; }
    vai('todos');
  }
  function menuCorLista(b, id, agenda = false) {
    const d = agenda ? calendario(id) : dominio(id); if (!d) return;
    const m = app.menu(b, `<h4>Cor de ${esc(d.nome)}</h4><div class="agd-cores agd-cores-m">${CORES.map(([n, c]) => `<button type="button" class="agd-cor ${c === d.cor ? 'on' : ''}" data-cor="${atr(c)}" style="--dc:${c}" title="${n}" aria-label="${n}"></button>`).join('')}</div>`, { direita: false });
    m?.addEventListener('click', (ev) => { const c = ev.target.closest('[data-cor]'); if (!c) return;
      if (agenda) editarCalendario(id, { cor: c.dataset.cor }); else editarDominio(id, { nome: d.nome, cor: c.dataset.cor });
      desenhar(); app.toast(agenda ? `A agenda <b>${esc(d.nome)}</b> mudou de cor: os eventos dela mudam junto.` : `A lista <b>${esc(d.nome)}</b> mudou de cor: vale para as tarefas dela em todo o LifeOS.`); });
  }
  function janelaAgenda() {
    let corSel = CORES.find(([, c]) => !CALENDARIOS.some((x) => x.cor === c))?.[1] || CORES[0][1];
    const j = app.janela(`<div class="janela-cab">${svg('plus')}Nova agenda de eventos<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo pilha agd-nl">
        <label class="pilha"><span class="neg">Nome</span><input class="entrada" id="agd-na-nome" placeholder="Ex.: Família, Faculdade, Viagens" autocomplete="off"></label>
        <div class="pilha"><span class="neg">Cor</span><div class="agd-cores" id="agd-na-cores">${CORES.map(([n, c]) => `<button type="button" class="agd-cor ${c === corSel ? 'on' : ''}" data-cor="${atr(c)}" style="--dc:${c}" title="${n}" aria-label="${n}"></button>`).join('')}</div></div>
        <p class="p suave">Agenda é só para eventos e sincroniza com o Google Agenda. Tarefas ficam nas listas de tarefas.</p>
      </div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="agd-na-ok">Criar a agenda</button></div>`);
    const nome = j.el.querySelector('#agd-na-nome'); nome.focus();
    j.el.querySelector('#agd-na-cores').addEventListener('click', (ev) => { const b = ev.target.closest('[data-cor]'); if (!b) return; corSel = b.dataset.cor; j.el.querySelectorAll('.agd-cor').forEach((x) => x.classList.toggle('on', x === b)); });
    const ok = () => { const n = nome.value.trim(); if (!n) return nome.focus(); const c = criarCalendario(n, corSel); if (!c) { app.toast(`Já existe uma agenda chamada <b>${esc(n)}</b>.`); return nome.focus(); } j.fechar(); desenhar(); app.toast(`Agenda <b>${esc(c.nome)}</b> criada.`); };
    j.el.querySelector('#agd-na-ok').addEventListener('click', ok);
    nome.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } });
  }
  /**
   * Abre um cartão (evento ou tarefa) para ver e editar, ou cria um novo: { id, de } ou { novo: { dia, ini, fim } }.
   * `de` é o dia da ocorrência aberta (numa série, a janela mostra esse dia e, ao salvar, pergunta o alcance).
   */
  function janelaCal({ id = null, novo = null, de = null }) {
    const i = id ? item(id) : null; if (id && (!i || i.deposito === 'habito')) return;
    let tipo = i ? (i.deposito === 'evento' ? 'evento' : 'tarefa') : 'evento';
    const x = i?.ref || {}, prop = i && tipo === 'evento' ? estadoProposta(x) : null, conf = x.conflito ? conflitos.find((c) => c.id === x.conflito) : null;
    let pessoas = i && tipo === 'evento' ? pessoasDe(x).map((p) => ({ ...p })) : [];
    let anexos = (x.anexos || []).map((y) => ({ ...y }));
    const rep0 = x.rep || null, wd = (d) => sem(d ?? HOJE);
    const ocorr = rep0 && de !== null && ocorreEm(x, de) ? de : null; // a ocorrência aberta (numa série)
    const v = { nome: i ? i.titulo : '', dia: i ? ocorr ?? i.dia : novo.dia, ini: i ? i.ini : novo.ini, fim: i ? (i.fim ?? (i.ini !== null ? i.ini + 0.5 : null)) : novo.fim };
    // a repetição: uma das prontas ou "personalizar" (a cada N, em quais dias, até quando)
    const pronta = (rp, d) => (!rp ? '' : rp.vezes || (rp.ate !== null && rp.ate !== undefined) || (rp.cada || 1) > 1 ? 'custom' : rp.freq === 'dia' ? 'dia' : rp.freq === 'mes' ? 'mes' : rp.freq === 'ano' ? 'ano'
      : (rp.dias || []).slice().sort().join() === '0,1,2,3,4' ? 'uteis' : !rp.dias?.length || (rp.dias.length === 1 && rp.dias[0] === wd(d)) ? 'semana' : 'custom');
    const C = { freq: rep0?.freq || 'semana', cada: rep0?.cada || 1, dias: new Set(rep0?.dias?.length ? rep0.dias : [wd(x.dia ?? v.dia)]), fim: rep0?.vezes ? 'vezes' : rep0 && rep0.ate !== null && rep0.ate !== undefined ? 'ate' : 'nunca', ate: rep0?.ate ?? (v.dia ?? HOJE) + 28, vezes: rep0?.vezes || 10 };
    const tam = (n) => (n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
    const j = app.janela(`
      <div class="janela-cab"><span class="agd-jc-tipo" id="agd-jc-tipo"></span><button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo agd-jc" id="agd-jc">
        ${i ? '' : `<div class="seg" id="agd-jc-seg"><button type="button" data-tipo="evento">${svg('calendar')}Evento</button><button type="button" data-tipo="tarefa">${svg('calcheck')}Tarefa</button></div>`}
        <input class="entrada agd-jc-nome" id="agd-jc-nome" placeholder="Adicionar título" autocomplete="off" value="${atr(v.nome)}">
        <div class="agd-jc-l">${svg('clock')}<input class="entrada" type="date" id="agd-jc-dia" value="${v.dia === null ? '' : isoDe(v.dia)}" title="Dia">
          <input class="entrada" type="time" id="agd-jc-ini" step="900" value="${horaTxt(v.ini)}" title="Começa"><span class="suave">–</span><input class="entrada" type="time" id="agd-jc-fim" step="900" value="${horaTxt(v.fim)}" title="Termina"></div>
        <div class="agd-jc-so" data-so="evento">
          <div class="agd-jc-l">${svg('repetir')}<select class="entrada" id="agd-jc-rep" title="Repetição"></select></div>
          <div class="agd-jc-custom" id="agd-jc-custom" hidden>
            <div class="agd-jc-l"><span class="suave">Repetir a cada</span><input class="entrada" type="number" id="agd-jc-cada" min="1" max="99" value="${C.cada}">
              <select class="entrada" id="agd-jc-freq">${[['dia', 'dia(s)'], ['semana', 'semana(s)'], ['mes', 'mês(es)'], ['ano', 'ano(s)']].map(([k, n]) => `<option value="${k}" ${k === C.freq ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="agd-jc-l" id="agd-jc-dias-l"><span class="suave">Nos dias</span><span class="agd-jc-dias" id="agd-jc-dias">${DIAS.map((d, k) => `<button type="button" data-wd="${k}" title="${SEMANA_CHEIA[k]}">${d.charAt(0).toUpperCase()}</button>`).join('')}</span></div>
            <div class="agd-jc-l"><span class="suave">Termina</span><select class="entrada" id="agd-jc-fimrep"><option value="nunca">nunca</option><option value="ate">em uma data</option><option value="vezes">depois de N vezes</option></select>
              <input class="entrada" type="date" id="agd-jc-ate" value="${isoDe(C.ate)}" hidden><input class="entrada" type="number" id="agd-jc-vezes" min="1" max="365" value="${C.vezes}" hidden></div>
          </div>
          <div class="agd-jc-l">${svg('calendar')}<i class="agd-bola" id="agd-jc-bola-cal"></i><select class="entrada" id="agd-jc-cal" title="Agenda (a cor do evento vem dela)">${CALENDARIOS.map((c) => `<option value="${c.id}" ${c.id === (x.cal || 'pessoal') ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
          <div class="agd-jc-l alto">${svg('users')}<div class="agd-jc-pessoas"><span id="agd-jc-pessoas"></span><input class="entrada" id="agd-jc-pessoa" placeholder="Adicionar pessoas (nome ou e-mail) e Enter" autocomplete="off"></div></div>
          <div class="agd-jc-l">${svg('link')}<input class="entrada" id="agd-jc-link" placeholder="Adicionar link (videochamada, documento)" autocomplete="off" value="${atr(x.link || '')}"><a class="btn p" id="agd-jc-abrir" target="_blank" rel="noopener" hidden>${svg('external')}Abrir</a></div>
          <div class="agd-jc-l">${svg('pin')}<input class="entrada" id="agd-jc-onde" placeholder="Adicionar local" autocomplete="off" value="${atr(x.onde || '')}"></div>
          <div class="agd-jc-l alto">${svg('doc')}<textarea class="entrada" id="agd-jc-desc" rows="3" placeholder="Adicionar descrição">${esc(x.desc || '')}</textarea></div>
        </div>
        <div class="agd-jc-so" data-so="tarefa">
          <div class="agd-jc-l">${svg('list')}<i class="agd-bola" id="agd-jc-bola"></i><select class="entrada" id="agd-jc-lista" title="Lista de tarefas (a cor vem dela)"><option value="">Caixa de entrada (sem lista)</option>${DOMINIOS.map((d) => `<option value="${d.id}" ${tipo === 'tarefa' && d.id === i?.dominio ? 'selected' : ''}>${esc(d.nome)}</option>`).join('')}</select></div>
          <div class="agd-jc-l">${svg('flag')}<select class="entrada" id="agd-jc-prio" title="Prioridade">${Object.entries(PRIORIDADES).map(([k, [n]]) => `<option value="${k}" ${+k === (x.prioridade || 0) ? 'selected' : ''}>${n}</option>`).join('')}</select>
            ${i && tipo === 'tarefa' ? `<label class="agd-jc-feita"><input type="checkbox" id="agd-jc-feita" ${x.feita ? 'checked' : ''}>Concluída</label>` : ''}</div>
          ${i && tipo === 'tarefa' ? `<a class="p" href="#/agenda/item/${esc(String(i.id))}" data-fechar>${svg('calcheck')} Abrir nas Tarefas (subtarefas, descrição, pedir ao Claude)</a>` : ''}
        </div>
        <div class="agd-jc-l alto">${svg('fileup')}<div class="agd-jc-pessoas"><span id="agd-jc-anexos"></span>
          <span><button type="button" class="btn p" id="agd-jc-anexar">${svg('plus')}Anexar arquivo</button><input type="file" id="agd-jc-arq" multiple hidden></span></div></div>
        ${x.nota ? `<p class="agd-ev-nota">${svg('sparkle')}${esc(x.nota)}</p>` : ''}
        ${conf ? conflitoHtml(app, conf) : ''}
        ${prop ? `<section class="agd-claude"><h4>${svg('sparkle')}Proposta do Claude</h4><p class="p suave">${prop === 'criado' ? 'Aprovado: o bloco já está no Google Agenda.' : prop === 'aguarda' ? 'O bloco espera o seu ok para ir ao Google Agenda.' : prop === 'recusado' ? 'Você recusou este bloco.' : 'O Claude ainda está montando a semana.'}</p>
          ${prop === 'aguarda' ? `<div class="linha-flex"><a class="btn p" href="#/aprovacoes/${x.exec}" data-fechar>Revisar</a><button class="btn p ok" id="agd-jc-aprova">${svg('check')}Aprovar</button></div>` : ''}</section>` : ''}
        <p class="p suave" id="agd-jc-sinc"></p>
      </div>
      <div class="janela-pe">${i ? `<button class="btn perigo" id="agd-jc-excluir">${svg('trash')}Excluir</button>` : ''}<span class="direita" style="margin-left:auto"></span><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="agd-jc-ok">${i ? 'Salvar' : 'Criar'}</button></div>`, { classe: 'agd-janela' });
    const q = (sel) => j.el.querySelector(sel), nome = q('#agd-jc-nome');
    let repSel = pronta(rep0, v.dia);
    q('#agd-jc-fimrep').value = C.fim;
    const diaAtual = () => diaDe(q('#agd-jc-dia').value) ?? v.dia ?? HOJE;
    const pintar = () => {
      j.el.dataset.tipo = tipo;
      const onde = prop && prop !== 'criado' ? 'proposta' : deOnde({ ...x, origem: x.origem || 'google', cal: q('#agd-jc-cal').value });
      q('#agd-jc-tipo').innerHTML = tipo === 'evento' ? `${svg('calendar')}${i ? 'Evento' : 'Novo evento'}<span class="rotulo ${onde === 'proposta' ? 'marca' : ''}">${ROTULO_DE[onde]}</span>${x.pendente ? '<span class="rotulo atencao" title="Esperando o Claude confirmar no Google Agenda">pendente</span>' : ''}` : `${svg('calcheck')}${i ? 'Tarefa' : 'Nova tarefa'}<span class="rotulo">LifeOS</span>`;
      j.el.querySelectorAll('#agd-jc-seg button').forEach((b) => b.classList.toggle('on', b.dataset.tipo === tipo));
      j.el.querySelectorAll('[data-so]').forEach((n) => { n.hidden = n.dataset.so !== tipo; });
      q('#agd-jc-bola').style.setProperty('--dc', cor(q('#agd-jc-lista').value || null));
      q('#agd-jc-bola-cal').style.setProperty('--dc', corDoCal(q('#agd-jc-cal').value));
      q('#agd-jc-pessoas').innerHTML = pessoas.map((p, k) => `<span class="agd-jc-p">${esc(p.nome)}<button type="button" data-tira="${k}" title="Tirar ${atr(p.nome)}">${svg('x')}</button></span>`).join('');
      q('#agd-jc-anexos').innerHTML = anexos.map((a2, k) => `<span class="agd-jc-p">${svg('file')}${esc(a2.nome)}${a2.tam ? `<small>${tam(a2.tam)}</small>` : ''}<button type="button" data-tira-anexo="${k}" title="Tirar ${atr(a2.nome)}">${svg('x')}</button></span>`).join('');
      const l = q('#agd-jc-link').value.trim(), ab = q('#agd-jc-abrir'); ab.hidden = !/^https?:\/\//i.test(l); if (!ab.hidden) ab.href = l;
      // repetição: as opções prontas dependem do dia escolhido
      const d = diaAtual(), dt = dataDe(d), sel = q('#agd-jc-rep');
      sel.innerHTML = [['', 'Não se repete'], ['dia', 'Todo dia'], ['uteis', 'Dias úteis (segunda a sexta)'], ['semana', `Toda semana, ${SEMANA_CHEIA[sem(d)]}`], ['mes', `Todo mês, no dia ${dt.getDate()}`], ['ano', `Todo ano, em ${dt.getDate()} de ${MES_CHEIO[dt.getMonth()]}`], ['custom', 'Personalizar…']]
        .map(([k, n]) => `<option value="${k}" ${k === repSel ? 'selected' : ''}>${n}</option>`).join('');
      q('#agd-jc-custom').hidden = repSel !== 'custom';
      q('#agd-jc-dias-l').hidden = q('#agd-jc-freq').value !== 'semana';
      j.el.querySelectorAll('#agd-jc-dias button').forEach((b) => { const on = C.dias.has(+b.dataset.wd); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      q('#agd-jc-ate').hidden = q('#agd-jc-fimrep').value !== 'ate'; q('#agd-jc-vezes').hidden = q('#agd-jc-fimrep').value !== 'vezes';
      q('#agd-jc-sinc').textContent = tipo === 'evento' ? `${SINC_DE[onde]}${rep0 && i ? ' Este evento se repete: ao salvar ou excluir, você escolhe se vale só para este, para este e os seguintes ou para todos.' : ''}` : 'Tarefa do LifeOS: entra no calendário quando tem dia; com horário, vira um bloco na grade.';
    };
    const repDe = () => { // a repetição escolhida, no formato dos dados
      const d = diaAtual();
      if (repSel === 'dia') return { freq: 'dia', cada: 1 }; if (repSel === 'uteis') return { freq: 'semana', cada: 1, dias: [0, 1, 2, 3, 4] }; if (repSel === 'semana') return { freq: 'semana', cada: 1, dias: [sem(d)] };
      if (repSel === 'mes') return { freq: 'mes', cada: 1 }; if (repSel === 'ano') return { freq: 'ano', cada: 1 }; if (repSel !== 'custom') return null;
      const freq = q('#agd-jc-freq').value, fimr = q('#agd-jc-fimrep').value, rp = { freq, cada: Math.max(1, Math.min(99, +q('#agd-jc-cada').value || 1)) };
      if (freq === 'semana') rp.dias = [...(C.dias.size ? C.dias : new Set([sem(d)]))].sort((a2, b2) => a2 - b2);
      if (fimr === 'ate') rp.ate = diaDe(q('#agd-jc-ate').value) ?? d + 28; if (fimr === 'vezes') rp.vezes = Math.max(1, +q('#agd-jc-vezes').value || 1);
      return rp;
    };
    pintar(); nome.focus(); if (!i) nome.select();
    const maisPessoa = () => { const c = q('#agd-jc-pessoa'), t = c.value.trim(); if (!t) return false; t.split(/[,;]/).map((y) => y.trim()).filter(Boolean).forEach((y) => { if (!pessoas.some((p) => p.nome.toLowerCase() === y.toLowerCase())) pessoas.push({ nome: y }); }); c.value = ''; pintar(); c.focus(); return true; };
    const salvar = () => {
      maisPessoa();
      const n = nome.value.trim(), dia = diaDe(q('#agd-jc-dia').value), ini = emH(q('#agd-jc-ini').value), fim0 = emH(q('#agd-jc-fim').value);
      if (!n) { nome.focus(); return app.toast('Dê um título para salvar.'); }
      if (tipo === 'evento' && (dia === null || ini === null)) return app.toast('Um evento precisa de dia e de horário.');
      const fim = ini === null ? null : fim0 !== null && fim0 > ini ? fim0 : ini + (tipo === 'evento' ? 1 : 0.5);
      if (ini !== null && fim0 !== null && fim0 <= ini) return app.toast('O fim precisa ser depois do começo.');
      let salvo;
      if (tipo === 'evento') {
        const campos = { nome: n, dia, ini, fim, cal: q('#agd-jc-cal').value, onde: q('#agd-jc-onde').value.trim(), link: q('#agd-jc-link').value.trim(), pessoas, desc: q('#agd-jc-desc').value.trim(), rep: repDe(), anexos };
        if (i && rep0) { // uma série: pergunta o alcance; "todos" anda a série o mesmo tanto que você mudou o dia da ocorrência
          const d0 = ocorr ?? x.dia;
          j.fechar();
          return perguntarEscopo(n).then((escopo) => {
            if (!escopo) return;
            if (escopo === 'todos') editarEvento(i.id, { ...campos, dia: x.dia + (dia - d0) });
            else editarEvento(i.id, campos, { escopo, de: d0 });
            desenhar(); avisoMudou(item(i.id), escopo, dia);
          });
        }
        salvo = i ? (editarEvento(i.id, campos), i.id) : novoEvento(campos);
      } else {
        const pr = +q('#agd-jc-prio').value, dom = q('#agd-jc-lista').value || null;
        if (i) {
          const tid = String(i.id);
          defTarefa(tid, 'txt', n); defTarefa(tid, 'dominio', dom); defTarefa(tid, 'prioridade', pr || null); defTarefa(tid, 'anexos', anexos.length ? anexos : null);
          definir(tid, 'dia', dia === null ? '' : isoDe(dia)); definir(tid, 'inicio', ini === null ? '' : hh(ini)); definir(tid, 'fim', fim === null ? '' : hh(fim));
          const fe = q('#agd-jc-feita'); if (fe && fe.checked !== !!x.feita) marcar(tid);
          salvo = tid;
        } else {
          salvo = String(novaTarefaCompleta({ txt: n, dominio: dom, dia, inicio: ini === null ? null : hh(ini), prioridade: pr, tags: [] }));
          if (fim !== null) definir(salvo, 'fim', hh(fim));
          if (anexos.length) defTarefa(salvo, 'anexos', anexos);
        }
      }
      j.fechar(); desenhar(); avisoMudou(item(salvo));
    };
    j.el.addEventListener('click', (ev) => {
      const al = (sel) => ev.target.closest(sel);
      const tp = al('#agd-jc-seg button'); if (tp) { tipo = tp.dataset.tipo; pintar(); nome.focus(); return; }
      const ti = al('[data-tira]'); if (ti) { pessoas.splice(+ti.dataset.tira, 1); pintar(); return; }
      const ta = al('[data-tira-anexo]'); if (ta) { anexos.splice(+ta.dataset.tiraAnexo, 1); pintar(); return; }
      const w = al('[data-wd]'); if (w) { const k = +w.dataset.wd; if (C.dias.has(k)) { if (C.dias.size > 1) C.dias.delete(k); } else C.dias.add(k); pintar(); return; }
      if (al('#agd-jc-anexar')) return q('#agd-jc-arq').click();
      if (al('#agd-jc-ok')) return salvar();
      if (al('#agd-jc-aprova')) { if (x.exec) loja.aprovar(x.exec); else aceitarProposta(x.id); feitoPasso('aprovar'); j.fechar(); return app.toast(x.exec ? 'Aprovado. Os blocos vão para o Google Agenda.' : 'Aprovado: a proposta virou um evento.'); }
      const cf = al('[data-conf]'); if (cf) { j.fechar(); return aplicarConflito(app, conflitos.find((c) => c.id === cf.dataset.conf)); }
      const co = al('[data-conf-ok]'); if (co) { const c = conflitos.find((y) => y.id === co.dataset.confOk); loja.aprovar(c.exec); j.fechar(); return app.toast('Aprovado. O Claude muda a agenda e avisa quando terminar.'); }
      if (al('#agd-jc-excluir')) {
        j.fechar();
        if (tipo === 'evento') {
          const onde = deOnde(x) === 'google' ? ' do Google Agenda' : '';
          const tira = (escopo) => {
            const r = removerEvento(i.id, { escopo, de: ocorr ?? x.dia }); desenhar();
            if (escopo !== 'todos') return app.toast(`Evento <b>${esc(i.titulo)}</b> excluído${ALCANCE[escopo]}${onde}.`, 6000);
            excluido = r; return app.toast(`Evento <b>${esc(i.titulo)}</b> excluído${rep0 ? ' (a série inteira)' : ''}${onde}. <a href="#" data-volta-ev>Desfazer</a>`, 6000);
          };
          if (rep0) return perguntarEscopo(i.titulo, 'Excluir').then((e) => e && tira(e));
          return tira('todos');
        }
        defTarefa(String(i.id), 'descartada', true); desenhar(); return app.toast(`Tarefa <b>${esc(i.titulo)}</b> excluída.`);
      }
    });
    j.el.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.id === 'agd-jc-arq') { for (const f of t.files) if (!anexos.some((a2) => a2.nome === f.name && a2.tam === f.size)) anexos.push({ nome: f.name, tam: f.size, tipo: f.type, ...(ganchos.ligada ? { arquivo: f } : {}) }); t.value = ''; return pintar(); }
      if (t.id === 'agd-jc-rep') { repSel = t.value; return pintar(); }
      if (['agd-jc-lista', 'agd-jc-cal', 'agd-jc-dia', 'agd-jc-freq', 'agd-jc-fimrep'].includes(t.id)) pintar();
    });
    j.el.addEventListener('input', (ev) => { if (ev.target.id === 'agd-jc-link') { const l = ev.target.value.trim(), ab = q('#agd-jc-abrir'); ab.hidden = !/^https?:\/\//i.test(l); if (!ab.hidden) ab.href = l; }
      if (ev.target.id === 'agd-jc-ini' && tipo === 'evento') { const a2 = emH(ev.target.value), f2 = q('#agd-jc-fim'); if (a2 !== null && v.ini !== null && v.fim !== null) f2.value = hh(Math.min(23.75, a2 + (v.fim - v.ini))); } });
    j.el.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' || ev.target.tagName === 'TEXTAREA' || ev.target.tagName === 'SELECT' || ev.target.tagName === 'BUTTON') return;
      ev.preventDefault();
      if (ev.target.id === 'agd-jc-pessoa' && maisPessoa()) return;
      salvar();
    });
  }

  // ---------------------------------------------------------------- calendário: arrastar o cartão, esticar a duração e criar arrastando no vazio
  const PASSO = 0.25; // os horários encaixam de 15 em 15 minutos
  const colunas = () => [...raiz.querySelectorAll('.agd-sem-col')];
  const colEm = (x) => { const cs = colunas(); return cs.find((c) => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; }) || (cs.length && x < cs[0].getBoundingClientRect().left ? cs[0] : cs[cs.length - 1]); };
  const horaEm = (col, y, arred = Math.round) => H0 + arred(((y - col.getBoundingClientRect().top) / ALT) / PASSO) * PASSO;
  function fantasma(col, ini, fim, titulo, dc) {
    let f = gesto.fant; if (!f) { f = gesto.fant = document.createElement('div'); f.className = 'agd-bloco agd-fantasma'; }
    if (f.parentElement !== col) col.append(f);
    f.style.cssText = `--dc:${dc};top:${(ini - H0) * ALT}px;height:${Math.max(12, (fim - ini) * ALT - 2)}px;left:2px;width:calc(100% - 4px)`;
    f.innerHTML = `<b><span>${esc(titulo)}</span></b><small>${hh(ini)}–${hh(fim)}</small>`;
  }
  function aoMoverCal(e) {
    const g = gesto; if (!g) return;
    if (!g.moveu) { if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5) return; g.moveu = true; raiz.classList.add('agd-arrastando'); g.el?.classList.add('saindo'); }
    if (g.tipo === 'mover') {
      const col = colEm(e.clientX); if (!col) return;
      g.ini = Math.max(H0, Math.min(H1 - g.dur, horaEm(col, e.clientY - g.dy))); g.dia = +col.dataset.dropHora;
      fantasma(col, g.ini, g.ini + g.dur, g.i.titulo, corItem(g.i));
    } else if (g.tipo === 'tam') {
      g.fim = Math.max(g.ini + PASSO, Math.min(H1, horaEm(g.col, e.clientY)));
      fantasma(g.col, g.ini, g.fim, g.i.titulo, corItem(g.i));
    } else {
      const h = Math.max(H0, Math.min(H1, horaEm(g.col, e.clientY)));
      g.ini = Math.min(g.h0, h); g.fim = Math.max(g.h0 + PASSO * 2, h); if (h < g.h0) g.fim = g.h0;
      if (g.fim - g.ini < PASSO * 2) g.fim = g.ini + PASSO * 2;
      fantasma(g.col, g.ini, g.fim, '(sem título)', 'var(--link)');
    }
  }
  function aoSoltarCal(e) {
    const g = gesto; if (!g) return;
    document.removeEventListener('pointermove', aoMoverCal); document.removeEventListener('pointerup', aoSoltarCal); document.removeEventListener('pointercancel', aoSoltarCal);
    gesto = null; g.fant?.remove(); g.el?.classList.remove('saindo'); raiz.classList.remove('agd-arrastando');
    if (e.type === 'pointercancel') return desenhar();
    if (g.tipo === 'novo') {
      const ini = g.moveu ? g.ini : Math.min(H1 - 1, Math.floor(g.h0 * 2) / 2), fim = g.moveu ? g.fim : ini + 1;
      desenhar(); return janelaCal({ novo: { dia: g.dia, ini, fim } });
    }
    if (!g.moveu) return; // foi só um clique: o clique abre a janela
    sup = true; setTimeout(() => { sup = false; }, 0);
    if (g.tipo === 'mover') moverItem(g.id, g.dia, g.ini, g.ini + g.dur, g.dia0); else moverItem(g.id, g.dia0, g.ini, g.fim, g.dia0);
  }
  raiz.addEventListener('pointerdown', (e) => {
    if (vista !== 'cal' || e.button !== 0 || e.pointerType === 'touch' || e.target.closest('[data-feito], a')) return;
    const bl = e.target.closest('[data-bloco]'), col = e.target.closest('.agd-sem-col'); if (!col) return;
    if (bl) {
      const i = item(bl.dataset.bloco); if (!i || i.ini === null) return;
      const fim = i.fim ?? i.ini + 0.5, alca = !!e.target.closest('[data-alca]');
      gesto = { tipo: alca ? 'tam' : 'mover', id: bl.dataset.bloco, i, el: bl, col, x0: e.clientX, y0: e.clientY, ini: i.ini, fim, dur: fim - i.ini, dia: +col.dataset.dropHora, dia0: +col.dataset.dropHora, dy: e.clientY - bl.getBoundingClientRect().top, moveu: false };
    } else if (!e.target.closest('.agd-bloco')) gesto = { tipo: 'novo', col, dia: +col.dataset.dropHora, x0: e.clientX, y0: e.clientY, h0: Math.max(H0, Math.min(H1 - 0.5, horaEm(col, e.clientY, Math.floor))), moveu: false };
    if (!gesto) return;
    e.preventDefault(); // não seleciona texto nem começa o arrasto nativo
    document.addEventListener('pointermove', aoMoverCal); document.addEventListener('pointerup', aoSoltarCal); document.addEventListener('pointercancel', aoSoltarCal);
  });
  raiz.addEventListener('keydown', (e) => { const b = e.target.closest?.('[data-bloco]'); if (b && vista === 'cal' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const dz = b.closest('[data-drop-hora]'); janelaCal({ id: b.dataset.bloco, de: dz ? +dz.dataset.dropHora : null }); } });

  // ---------------------------------------------------------------- arrastar: reordenar, mover de lista, dar data e horário
  let arrasto = null, arrastoDia = null;
  const limparMarcas = () => raiz.querySelectorAll('.drop-on, .drop-antes, .drop-depois').forEach((n) => n.classList.remove('drop-on', 'drop-antes', 'drop-depois'));
  el.addEventListener('dragstart', (e) => { const x = e.target.closest?.('[data-arrasta]'); if (!x) return; arrasto = x.dataset.arrasta; arrastoDia = x.closest('[data-drop-dia]') ? +x.closest('[data-drop-dia]').dataset.dropDia : null; e.dataTransfer.setData('text/plain', arrasto); e.dataTransfer.effectAllowed = 'move'; x.classList.add('arrastando'); raiz.classList.add('arrastando'); });
  el.addEventListener('dragend', () => { arrasto = null; limparMarcas(); raiz.classList.remove('arrastando'); raiz.querySelectorAll('.arrastando').forEach((n) => n.classList.remove('arrastando')); });
  el.addEventListener('dragover', (e) => {
    if (!arrasto) return;
    const alvo = e.target.closest('.agd-t[data-t], [data-drop-lista], [data-drop-dia], [data-drop-hora]'); if (!alvo) return;
    e.preventDefault(); limparMarcas();
    if (alvo.matches('.agd-t')) { const r = alvo.getBoundingClientRect(); alvo.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-antes' : 'drop-depois'); } else alvo.classList.add('drop-on');
  });
  el.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData('text/plain') || arrasto; const alvo = e.target.closest('.agd-t[data-t], [data-drop-lista], [data-drop-dia], [data-drop-hora]');
    if (!id || !alvo) return; e.preventDefault(); limparMarcas();
    const ev = eventos.find((x) => x.id === id);
    if (ev) { // um compromisso muda de dia (no mês) ou de dia e hora (na grade), mantendo a duração
      const dur = ev.fim - ev.ini;
      if (alvo.dataset.dropHora !== undefined) { const d = +alvo.dataset.dropHora, r = alvo.getBoundingClientRect(), h = Math.max(H0, Math.min(H1 - dur, H0 + Math.round(((e.clientY - r.top) / ALT) * 4) / 4)); moverItem(id, d, h, h + dur, arrastoDia); }
      else if (alvo.dataset.dropDia !== undefined && +alvo.dataset.dropDia !== (arrastoDia ?? ev.dia)) moverItem(id, +alvo.dataset.dropDia, ev.ini, ev.fim, arrastoDia);
      return;
    }
    const t = loja.tarefas.find((x) => String(x.id) === String(id)); if (!t) return;
    if (alvo.matches('.agd-t[data-t]')) { // reordenar: entra antes ou depois da tarefa alvo, e adota o grupo dela
      if (alvo.dataset.t === String(id)) return;
      const g = alvo.closest('[data-grupo]').dataset.grupo, ids = [...alvo.closest('.agd-g-l').querySelectorAll('.agd-t[data-t]')].map((n) => n.dataset.t).filter((x) => x !== String(id));
      const r = alvo.getBoundingClientRect(), k = ids.indexOf(alvo.dataset.t) + (e.clientY < r.top + r.height / 2 ? 0 : 1); ids.splice(k, 0, String(id));
      adotarGrupo(t, g); ids.forEach((x, n) => { const y = loja.tarefas.find((z) => String(z.id) === x); if (y) y.ordem = -10000 + n; }); loja.avisar(); return;
    }
    if (alvo.dataset.dropLista !== undefined) { const l = alvo.dataset.dropLista;
      if (l === 'hoje') definir(String(t.id), 'dia', isoDe(HOJE)); else if (l === 'amanha') definir(String(t.id), 'dia', isoDe(HOJE + 1)); else if (l === 'semana') definir(String(t.id), 'dia', isoDe(HOJE + 2));
      else if (l === 'entrada') defTarefa(t.id, 'dominio', null); else if (l === 'feitas') { if (!t.feita) marcar(String(t.id)); } else if (l.startsWith('tag-')) { if (!(t.tags || []).includes(l.slice(4))) defTarefa(t.id, 'tags', [...(t.tags || []), l.slice(4)]); }
      else if (dominio(l)) defTarefa(t.id, 'dominio', l);
      if (l !== 'todas') app.toast(`<b>${esc(t.txt)}</b> → ${esc(nomeDaLista(l)[0])}`); return; }
    if (alvo.dataset.dropHora !== undefined) { const d = +alvo.dataset.dropHora, r = alvo.getBoundingClientRect(), h = Math.max(H0, Math.min(H1 - 1, H0 + Math.round(((e.clientY - r.top) / ALT) * 2) / 2)), dur = t.inicio && t.fim ? emH(t.fim) - emH(t.inicio) : 1;
      darHorario(String(t.id), d, h, h + dur); app.toast(`<b>${esc(t.txt)}</b>: ${rotData(d).toLowerCase()}, ${hh(h)}–${hh(h + dur)}`); return; }
    if (alvo.dataset.dropDia !== undefined) { const d = +alvo.dataset.dropDia; definir(String(t.id), 'dia', isoDe(d)); app.toast(`<b>${esc(t.txt)}</b>: ${rotData(d).toLowerCase()}`); }
  });
  function adotarGrupo(t, g) {
    const D = { hoje: HOJE, amanha: HOJE + 1, semana: HOJE + 2, depois: HOJE + 8 };
    if (g in D && chaveData(t) !== g) definir(String(t.id), 'dia', isoDe(D[g]));
    else if (g === 'semdata') { defTarefa(t.id, 'dia', null); defTarefa(t.id, 'inicio', null); defTarefa(t.id, 'fim', null); }
    else if (g.startsWith('d:')) definir(String(t.id), 'dia', isoDe(+g.slice(2)));
    else if (g.startsWith('dom:')) defTarefa(t.id, 'dominio', g.slice(4) || null);
    else if (g.startsWith('p:')) defTarefa(t.id, 'prioridade', +g.slice(2));
  }

  // o "Desfazer" do aviso de concluída mora no aviso, fora da página
  const desfaz = (e) => { const x = e.target.closest?.('[data-desfaz]'); if (x) { marcar(x.dataset.desfaz); x.closest('.toast')?.remove(); }
    const v = e.target.closest?.('[data-volta-ev]'); if (v) { e.preventDefault(); devolverEvento(excluido); excluido = null; v.closest('.toast')?.remove(); } };
  document.addEventListener('click', desfaz);
  const parar = [loja.em('muda', () => { sincronizar(); desenhar(); }), loja.em('lente', desenhar)];
  return () => { ro.disconnect(); clearInterval(tic); parar.forEach((f) => f()); document.removeEventListener('click', desfaz); document.removeEventListener('pointermove', aoMoverCal); document.removeEventListener('pointerup', aoSoltarCal); document.removeEventListener('pointercancel', aoSoltarCal); };
}

// ------------------------------------------------------------------ tours (o mesmo texto vira o tutorial em página)
const NADA = 'Nada: é só o front.';
const T = (nome) => `[data-tour="agd.${nome}"]`;
const R = {
  // ---- o que as vistas compartilham
  trilho: { sel: T('trilho'), titulo: 'As quatro vistas', tipo: ['A'], voce: 'Troca entre Calendário, Tarefas, Hábitos e Foco. O Calendário abre na última visão que você usou (mês, semana ou dia); Tarefas volta para a lista em que você estava. O número em Tarefas é o que está aberto em Hoje (com as atrasadas); em Hábitos, os de hoje que faltam marcar; o ponto no Foco avisa que há uma sessão rodando. No celular, o trilho vira a barra de baixo, com os nomes.', claude: 'Nada: é navegação. Tudo o que ele agenda ou cria aparece nestas vistas.', como: 'a última visão do calendário fica no `localStorage`, na chave `lifeos-agenda-cal`' },
  altLado: { sel: T('alt-lado'), titulo: 'Recolher a lateral', tipo: ['A'], voce: 'Esconde ou mostra a coluna da esquerda (as listas, nas Tarefas; o mês pequeno e os filtros, no Calendário) para dar espaço ao centro. A escolha vale para as duas vistas enquanto a página estiver aberta. No celular, o mesmo botão abre a lateral como gaveta; toque fora dela para fechar.', claude: NADA },
  // ---- tarefas: a lateral
  inteligentes: { sel: T('inteligentes'), titulo: 'As listas inteligentes', tipo: ['A', 'C'], voce: 'Abre Hoje (com as atrasadas), Amanhã, Próximos 7 dias (também com as atrasadas), a Caixa de entrada (tarefas sem lista) e Todas. O número é quanto está aberto. Soltar uma tarefa aqui muda a data dela: em Hoje, vira hoje; em Amanhã, amanhã; em Próximos 7 dias, depois de amanhã. Solta na Caixa de entrada, ela sai da lista em que estava; em Todas, nada muda.', claude: 'Quando uma rotina dele cria uma tarefa (a triagem do e-mail, por exemplo), ela cai aqui pela data e pela lista.', experimente: 'Arraste uma tarefa para "Amanhã" para mudar a data dela.' },
  listasDom: { sel: T('listas-dom'), titulo: 'As suas listas', tipo: ['A'], voce: 'Cada lista é uma área da vida (um domínio), com a cor dela; o número é quanto está aberto. Clique para ver só as tarefas da lista. O + cria uma lista (nome e cor; o nome não pode repetir). Passe o mouse numa lista e clique no ⋯ para renomear, mudar a cor ou arquivar: ao arquivar, as tarefas dela voltam para a Caixa de entrada e nada é apagado. Arraste uma tarefa para uma lista para movê-la.', experimente: 'Clique no + e crie a lista "Mudança".', claude: 'Usa a lista para saber de qual área da vida é a tarefa.', como: 'a propriedade `dominio` de cada tarefa; a mesma lista (nome e cor) vale em todo o LifeOS' },
  tags: { sel: T('tags'), titulo: 'Tags', tipo: ['A'], voce: 'As tags mais usadas nas tarefas abertas (até 9), com a contagem. Clique para ver só as tarefas com a tag; solte uma tarefa em cima para dar a tag a ela. Uma tag nasce na adição rápida (`#tag`) ou no detalhe da tarefa. Sem nenhuma, aparece "Nenhuma tag."', claude: NADA },
  feitas: { sel: T('feitas'), titulo: 'Concluídas', tipo: ['A'], voce: 'Abre o que já foi concluído (as mais recentes primeiro) e, embaixo, as descartadas. Clique no quadrado de uma tarefa para reabri-la; para restaurar uma descartada, abra a tarefa e use ⋯ → Restaurar. Soltar uma tarefa aqui conclui.', claude: 'Nada aqui: as tarefas que ele fechou aparecem junto com as suas.' },
  // ---- tarefas: o centro
  titulo: { sel: T('titulo'), titulo: 'A lista aberta', tipo: ['A'], voce: 'Mostra o nome da lista e quantas tarefas estão abertas nela. Em Hoje, mostra também a data; na Caixa de entrada, lembra que são as tarefas sem lista.', claude: 'Nada: é a forma de ver.' },
  agrupar: { sel: T('agrupar'), titulo: 'Agrupar e mostrar', tipo: ['A'], voce: 'Abre o menu: agrupar por Data (Atrasadas, Hoje, Amanhã, Próximos 7 dias, Depois, Sem data), por Lista ou por Prioridade; Mostrar ou Esconder as concluídas; e Recolher os grupos. Dentro de cada grupo, a ordem é prioridade mais alta, depois horário, depois data, até você arrastar as tarefas para a sua ordem.', claude: NADA },
  rapida: { sel: T('rapida'), titulo: 'Adição rápida', tipo: ['A'], como: 'o texto é entendido aqui mesmo, sem o Claude; a tarefa vira `tarefas/<lista>/<id>.md` no cofre', voce: 'Escreva a tarefa e dê Enter. O texto entende: `hoje`, `amanhã`, `depois de amanhã`, um dia da semana (`sexta`), uma hora (`9h`, `9h30`, `15:30`), `!alta`, `!média`, `!baixa`, `#tag` e `~lista`. O que foi entendido vira ficha embaixo do campo e sai do título. Sem data no texto, vale a da lista aberta (Hoje ou Amanhã); sem `~lista`, a lista aberta; só a hora vale para hoje e reserva 1 hora.', claude: 'Nada aqui. Se o texto tiver uma skill (ex.: `/compras`), a tarefa ganha o raio: ele pode fazê-la por você.', experimente: 'Escreva "Ligar para o encanador amanhã 9h !alta #casa" e dê Enter.' },
  grupos: { sel: T('grupos'), titulo: 'As tarefas', tipo: ['A', 'C'], voce: 'A lista aberta, em grupos. Arraste uma tarefa para cima ou para baixo para reordenar (a linha azul mostra onde ela entra); solta em outro grupo, ela adota a data, a lista ou a prioridade dele; solta numa lista da lateral, muda de lista, de data ou ganha a tag. Lista vazia mostra "Nenhuma tarefa aqui".', claude: 'As tarefas que as rotinas dele criam aparecem aqui, junto com as suas.', experimente: 'Arraste uma tarefa do grupo "Hoje" para o grupo "Amanhã".' },
  grupoCab: { sel: T('grupo-cab'), titulo: 'Os grupos', tipo: ['A'], voce: 'Clique no título de um grupo para recolher ou abrir; o número é quantas tarefas ele tem. Atrasadas vem em vermelho. Concluídas fica no fim, fechado: clique para ver (em Hoje, só as concluídas hoje).', claude: NADA },
  linha: { sel: T('linha'), titulo: 'Uma tarefa', tipo: ['A', 'B'], voce: 'Clique no quadrado para concluir (o aviso traz "Desfazer") ou para reabrir; a cor dele é a prioridade (vermelho alta, amarelo média, azul baixa). Clique na linha para abrir o detalhe. À direita: subtarefas feitas/total, se tem descrição, se repete, até 2 tags, a lista e a data com a hora (em vermelho se atrasou).', claude: 'O raio diz que ele pode fazer a tarefa (ela tem uma skill); o relógio roxo, que algo dela espera o seu ok em Aprovações.' },
  // ---- tarefas: o detalhe
  detalhe: { sel: T('detalhe'), titulo: 'O detalhe', tipo: ['A', 'B'], voce: 'Clique numa tarefa para abri-la aqui e mudar tudo: concluir, data e horário, repetição, lembrete, prioridade, título, descrição, subtarefas, lista e tags. No ⋯: mostrar no Google Agenda (se tiver horário), duplicar, ver no calendário e descartar. Sem tarefa aberta, fica a dica. Em tela estreita e no celular, o detalhe abre como folha por cima da lista, com um × para fechar.', claude: 'É aqui que você pede ajuda para a tarefa (Pedir ao Claude) e lê a atividade dele: o que leu, o que preparou, onde parou.' },
  detChk: { sel: T('det-chk'), titulo: 'Concluir', tipo: ['A'], voce: 'Marca a tarefa como concluída ou reabre. Concluída, o título fica riscado e ela vai para o grupo Concluídas.', claude: NADA },
  data: { sel: T('data'), titulo: 'Data, horário, repetição e lembrete', tipo: ['A'], voce: 'Clique para abrir o seletor: os atalhos Hoje, Amanhã, Segunda (a próxima) e Sem data; um dia no mês pequeno; horário de início e fim (só o início já reserva 1 hora; com horário, a tarefa vira bloco no calendário); Repetir (não repete, todo dia, dias úteis, toda semana); e Lembrete (na hora, 5 min, 30 min ou 1 dia antes). "Limpar" tira data, horário, repetição e lembrete; "OK", Esc ou um clique fora fecham. O botão mostra a data (em vermelho se atrasou) e os ícones de repetição e de lembrete.', claude: 'Nada aqui. Para ele achar um horário livre, use Pedir ao Claude → Achar um horário na agenda.' },
  prio: { sel: T('prio'), titulo: 'Prioridade', tipo: ['A'], voce: 'Clique na bandeira e escolha Alta, Média, Baixa ou Sem prioridade. A cor da bandeira e do quadrado da tarefa muda junto, e a prioridade mais alta sobe no grupo.', claude: NADA },
  detMais: { sel: T('det-mais'), titulo: 'Mais ações', tipo: ['A', 'B'], voce: 'Mostrar no Google Agenda (só aparece quando a tarefa tem horário): cria o evento na hora, sem passar por Aprovações, porque o seu clique já é o ok. Duplicar: faz uma cópia com a mesma lista, data, hora, prioridade e tags, e abre a cópia. Ver no calendário: abre o dia da tarefa. Descartar: tira a tarefa das listas sem apagar (ela fica em Concluídas → Descartadas, e lá este menu traz Restaurar).', claude: 'Em Mostrar no Google Agenda, grava o evento pelo conector do Google Agenda.', como: 'cria o evento (`POST /api/agenda/eventos`) numa agenda do Google: a ponte o põe na fila de ações e o Claude grava pelo conector; o cartão fica "pendente" até ele confirmar. Sem o Google conectado, vai para a agenda de demonstração' },
  detTitulo: { sel: T('det-titulo'), titulo: 'O título', tipo: ['A'], voce: 'Clique no título para editar. Enter ou sair do campo salva; título vazio não é aceito.', claude: NADA },
  desc: { sel: T('desc'), titulo: 'A descrição', tipo: ['A'], voce: 'Clique para escrever; salva quando você sai do campo. Aceita formatação simples: dois asteriscos em volta para negrito, um para itálico, crases para código e linhas começando com hífen e espaço para lista.', claude: 'Quando é ele quem cria a tarefa, escreve aqui o contexto (de onde veio, o prazo).' },
  subs: { sel: T('subs'), titulo: 'Subtarefas', tipo: ['A', 'B'], voce: 'Escreva em "+ Adicionar subtarefa" e dê Enter para criar um passo. Marque a caixinha para concluir, clique no texto para editar e no × (aparece ao passar o mouse) para tirar. O contador feitas/total aparece aqui e na linha da tarefa.', claude: 'Pedir ao Claude → Dividir em subtarefas manda o pedido; a resposta chega em Entregas.' },
  props: { sel: T('props'), titulo: 'Lista, tags e propriedades', tipo: ['A'], voce: 'Lista mostra onde a tarefa mora: clique para abrir "Mover para" e escolher a Caixa de entrada ou outra lista. Em Tags, escreva e dê Enter para adicionar (o campo sugere as que já existem) e clique no × de uma tag para tirar. Quando existem, aparecem também as linhas Repete, Lembrete e Skill (a skill que o Claude roda para esta tarefa).', claude: NADA },
  claude: { sel: T('claude'), titulo: 'Pedir ao Claude', tipo: ['B'], voce: 'Clique e escolha: rodar a skill da tarefa (se ela tem uma), a sugestão pronta (se há), Dividir em subtarefas, Achar um horário na agenda, Fazer por mim ou Outro pedido…, que abre o chat flutuante já falando desta tarefa. O pedido sai na hora e você vai para a entrega. O selo mostra o estado: o Claude está nisso, o Claude entregou, falta o seu ok, não saiu ou cancelada.', claude: 'Publica o resultado em Entregas. Tarefa delegada que precisa agir fora do LifeOS (pagar, enviar, agendar) para em Aprovações.', como: '`POST /api/execucoes` com `origem: tarefa` e a nota da tarefa no contexto; o pedido fica na linha do tempo da nota' },
  ativ: { sel: T('ativ'), titulo: 'Atividade', tipo: ['A', 'B', 'C'], voce: 'Lê a linha do tempo da tarefa: o que você pediu, o que o Claude fez e o que as rotinas acharam, com há quanto tempo foi. Só aparece quando há algo registrado.', claude: 'Escreve aqui cada passo: o que leu, o que preparou e onde parou.' },
  detPe: { sel: T('det-pe'), titulo: 'Quem criou', tipo: ['A', 'C'], voce: 'Vê quem criou a tarefa e há quanto tempo. Uma tarefa descartada ganha o rótulo "descartada".', claude: 'Quando é uma rotina dele que cria a tarefa, o nome da rotina aparece aqui.' },
  evCorpo: { sel: T('ev-corpo'), titulo: 'Um compromisso aberto', tipo: ['A'], voce: 'Um compromisso aberto por um link (o Início, por exemplo) aparece aqui resumido: quando, onde, com quem, a lista e a nota do Claude. Ele é sincronizado com o Google Agenda e se edita no calendário: clique em "Ver o dia no calendário" e depois no cartão.', claude: 'A nota com o brilho é dele: o que vale lembrar sobre o compromisso.' },
  evClaude: { sel: T('ev-claude'), titulo: 'Outro horário ou aprovar', tipo: ['B', 'C'], voce: 'Em compromisso do Google: "Propor outro horário" abre o chat flutuante com uma sugestão; "Mover" aplica na hora e "Outro horário" deixa você dizer qual. Em proposta de uma rotina do Claude: mostra o estado e, enquanto ela espera, os botões Revisar (abre em Aprovações) e Aprovar.', claude: 'Sugere o novo horário e move o compromisso quando você aceita no chat.', como: 'a sugestão é a primeira hora cheia depois do fim do compromisso; Mover grava direto, sem passar por Aprovações' },
  // ---- calendário: a barra
  calBarra: { sel: T('cal-barra'), titulo: 'A barra do calendário', tipo: ['A'], voce: 'O título diz o que está na tela: o mês, o intervalo da semana ou o dia. À direita ficam Criar, as setas, Hoje e a troca entre Mês, Semana e Dia.', claude: 'Nada: é navegação.' },
  calCriar: { sel: T('cal-criar'), titulo: 'Criar', tipo: ['A'], voce: 'Abre a janela de um cartão novo, com 1 hora, na próxima meia hora de hoje (ou do dia aberto, na visão Dia). No topo, escolha Evento ou Tarefa. Evento: título, dia, começo e fim, repetição (não se repete, todo dia, dias úteis, toda semana, todo mês, todo ano ou Personalizar…, com "a cada N", os dias da semana e o término), agenda, pessoas, link (com "Abrir"), local, descrição e anexos. Tarefa: título, dia e horário opcionais, lista, prioridade e anexos. Enter salva; Esc fecha.', claude: 'Nada: o que você cria vale na hora.', como: 'o evento de uma agenda local vira `agenda/eventos/<id>.md` no cofre; o de uma agenda do Google vai pela fila de ações (o Claude grava pelo conector) e fica "pendente" até ele confirmar. A tarefa vira `tarefas/<lista>/<id>.md`, e os anexos vão para `agenda/anexos/` e `tarefas/anexos/`' },
  calHoje: { sel: T('cal-hoje'), titulo: 'Anterior, Hoje, Próximo', tipo: ['A'], voce: 'As setas dos lados andam um mês, uma semana ou um dia, conforme a visão. "Hoje" volta para a data de hoje.', claude: 'Nada: é navegação.' },
  calModo: { sel: T('cal-modo'), titulo: 'Mês, Semana ou Dia', tipo: ['A'], voce: 'Troca a visão. Mês mostra até 4 cartões por dia; Semana e Dia mostram a grade de horas. A última visão escolhida fica guardada: é ela que abre quando você volta para a Agenda.', claude: 'Nada: é a forma de ver.', como: 'chave `lifeos-agenda-cal` do `localStorage` (mes, semana ou dia)' },
  // ---- calendário: a grade
  calGrade: { sel: T('cal-grade'), titulo: 'O calendário', tipo: ['A', 'C'], voce: 'Funciona como o Google Agenda: eventos, tarefas com data e propostas do Claude no mesmo lugar. Evento tem o fundo na cor da agenda; tarefa tem só o contorno na cor da lista e a bolinha de concluir; proposta do Claude é tracejada até ser aprovada; cartão em conflito tem contorno vermelho. No mês, a barrinha ao lado do número do dia mostra quanto dos hábitos foi feito.', claude: 'A rotina que planeja a semana propõe blocos de foco, que esperam o seu ok. O plano que você mesmo pede não espera: vale na hora.', como: 'o que você muda aqui vale na hora e vai para o Google Agenda; o que uma rotina propõe espera aprovação' },
  calDias: { sel: T('cal-dias'), titulo: 'Os dias', tipo: ['A'], voce: 'O cabeçalho mostra cada dia da visão, com hoje em destaque. Clique num dia para abrir só ele, na visão Dia.', claude: 'Nada: é navegação.' },
  calDiaTodo: { sel: T('cal-diatodo'), titulo: 'A linha "dia todo"', tipo: ['A'], voce: 'Aqui ficam as tarefas que têm dia mas não têm horário. Clique na bolinha para concluir e na tarefa para abrir a janela dela; arraste para a grade para dar um horário; ou solte aqui uma tarefa de "Sem data" para dar só o dia.', claude: NADA },
  calHoras: { sel: T('cal-horas'), titulo: 'A grade de horas', tipo: ['A'], voce: 'Vai das 07:00 às 23:00, e tudo encaixa de 15 em 15 minutos. A linha vermelha marca o agora, só na coluna de hoje. Cartões que se sobrepõem ficam lado a lado.', claude: NADA },
  calColuna: { sel: T('cal-coluna'), titulo: 'Criar no vazio', tipo: ['A'], voce: 'Clique num espaço vazio da coluna do dia para criar um cartão de 1 hora naquele horário, ou clique e arraste para desenhar a duração (mínimo de 30 minutos). Ao soltar, abre a janela para dar o título e escolher Evento ou Tarefa. Também dá para soltar aqui uma tarefa de "Sem data": ela ganha o dia e 1 hora no horário em que caiu. Com o dedo (toque), use o botão Criar.', claude: NADA, experimente: 'Clique e arraste das 15:00 às 16:30 num dia livre.' },
  calDia: { sel: T('cal-dia'), titulo: 'Um dia do mês', tipo: ['A'], voce: 'Clique no espaço vazio do dia para criar um cartão das 09:00 às 10:00; clique no número para abrir a visão Dia; "+N mais" abre o dia quando há mais de 4 cartões. Solte aqui um cartão ou uma tarefa de "Sem data" para dar esta data (o horário do evento se mantém). Dias de outro mês ficam acinzentados; hoje tem o número em destaque.', claude: NADA },
  calCartao: { sel: `.agd-bloco${T('cal-cartao')}, .agd-mes ${T('cal-cartao')}`, titulo: 'Um cartão', tipo: ['A'], voce: 'Clique para abrir a janela e editar tudo; lá ficam "Salvar" e "Excluir" (evento excluído traz "Desfazer" no aviso; tarefa excluída vai para Concluídas → Descartadas). Arraste o cartão para outro horário ou outro dia. Na Semana e no Dia, puxe a borda de baixo para mudar a duração. Em evento que se repete, mover ou editar uma ocorrência muda a série inteira. Em tarefa, a bolinha conclui. Os ícones pequenos avisam: repete, tem link, tem pessoas, tem anexo. Pelo teclado: Tab até o cartão e Enter ou Espaço.', claude: 'Nada: a mudança é sua e vale na hora. Um aviso confirma o novo horário e a sincronização com o Google Agenda.' },
  calProp: { sel: T('cal-prop'), titulo: 'Uma proposta do Claude', tipo: ['C'], voce: 'Cartão tracejado é um bloco que uma rotina do Claude propôs. Enquanto ele diz "falta o seu ok", clique: a janela traz o motivo, "Revisar" (abre a aprovação) e "Aprovar" (o bloco vai para o Google Agenda). Depois de aprovado e criado, o bloco perde o tracejado e fica como um evento comum. Você também pode mover, editar ou excluir a proposta. Proposta recusada some do calendário.', claude: 'A rotina que planeja a semana monta os blocos e para em Aprovações; a triagem propõe um evento achado num e-mail ou numa captura. Só o que vem de rotina espera: o que você mesmo pede ou cria vale na hora.', como: 'a proposta da triagem (`GET /api/triagem?tipo=evento`) vira evento ao aprovar (`POST /api/triagem/:id`); o evento gravado com `proposto: true` perde o tracejado' },
  // ---- calendário: a lateral
  mini: { sel: T('mini'), titulo: 'O mês pequeno', tipo: ['A'], voce: 'Clique num dia para levar o calendário até ele: o dia escolhido fica marcado e hoje fica em destaque. As setas trocam o mês. O ponto embaixo do número avisa que o dia tem evento ou tarefa aberta.', claude: 'Nada: é navegação.' },
  semdata: { sel: T('semdata'), titulo: 'Sem data', tipo: ['A'], voce: 'As tarefas abertas que ainda não têm dia, com o total. Arraste uma para um dia do mês ou para a linha "dia todo" (ganha a data), ou para a grade de horas (ganha a data e 1 hora). Clicar abre a janela da tarefa.', claude: 'Nada aqui. Para ele achar o horário por você, abra a tarefa em Tarefas e use Pedir ao Claude.', experimente: 'Arraste uma tarefa daqui para um dia do calendário.' },
  calAgendas: { sel: T('cal-agendas'), titulo: 'Agendas de eventos', tipo: ['A', 'C'], voce: 'Evento mora numa agenda, como no Google Agenda. Desmarque uma agenda para esconder os eventos dela; o + cria outra (nome e cor; o nome não pode repetir); a bolinha à direita muda a cor, e os eventos dela mudam junto.', claude: 'Cria na agenda certa os eventos que você aprova, e mantém o espelho do Google Agenda em dia.', como: 'as agendas ficam em `agenda/agendas.yaml`; as do Google chegam pelo espelho que o Claude grava em `agenda/espelho/` ao abrir esta tela. No cofre de demonstração, as agendas fazem o papel do Google' },
  calListas: { sel: T('cal-listas'), titulo: 'Listas de tarefas', tipo: ['A'], voce: 'Tarefa mora numa lista de tarefas, que é separada das agendas. Desmarque uma lista para esconder as tarefas dela no calendário; a bolinha à direita muda a cor da lista em todo o LifeOS.', claude: 'Nada: são filtros.' },
  calHabitos: { sel: T('cal-habitos'), titulo: 'Hábitos com horário', tipo: ['A'], voce: 'Marque para ver no calendário os hábitos que têm hora. Eles aparecem apagados e não se arrastam nem se editam aqui (isso é na vista Hábitos). Começa desmarcado.', claude: NADA },
  calLegenda: { sel: T('cal-legenda'), titulo: 'A legenda', tipo: ['A', 'C'], voce: 'Mostra a cara dos três tipos de cartão: Evento (fundo colorido), Tarefa (só o contorno) e Proposta do Claude (tracejada enquanto não é aprovada).', claude: 'As propostas são dele; eventos e tarefas você cria direto.' },
  conflitos: { sel: T('conflitos'), titulo: 'Conflitos', tipo: ['A', 'B'], voce: 'Lista onde dois compromissos se sobrepõem, cada um com uma sugestão de saída; o número é quantos faltam resolver. "Resolver com o Claude" abre o chat flutuante com a sugestão: "Aplicar" muda o horário na hora e "Pensar em outra saída" continua a conversa. Se você mesmo mover um dos cartões e a sobreposição acabar, o conflito se resolve sozinho.', claude: 'Em "Pensar em outra saída", procura outra saída com você no chat.', como: 'a ponte acha as sobreposições de eventos e tarefas com hora (`GET /api/conflitos`), sem o Claude, e o LifeOS sugere passar o segundo para depois do primeiro; "Aplicar" grava o horário novo direto (tipo A). Aprovações é só para o que uma rotina parou' },
  // ---- hábitos
  habCab: { sel: T('hab-cab'), titulo: 'Hábitos de hoje', tipo: ['A'], voce: 'O contador mostra quantos hábitos de hoje já foram feitos, sobre o total que cai hoje.', claude: NADA },
  habNovo: { sel: T('hab-novo'), titulo: 'Novo hábito', tipo: ['A'], voce: 'Abre a janela: nome (obrigatório), repetição (todo dia, dias úteis ou toda semana), horário opcional (com horário, ele reserva 30 minutos e pode aparecer no calendário) e lista. Enter no nome ou "Criar" salva; a sequência começa em zero.', claude: 'Nada: é seu.' },
  habSemana: { sel: T('hab-semana'), titulo: 'A semana', tipo: ['A'], voce: 'O cabeçalho da grade: os sete dias desta semana (de segunda a domingo), com hoje em destaque, a coluna da sequência (a chama) e a do check-in de hoje.', claude: 'Nada: é leitura do histórico.' },
  habLista: { sel: T('hab-lista'), titulo: 'Os hábitos', tipo: ['A', 'C'], voce: 'Uma linha por hábito. Clique na linha para ver os números dele no painel da direita; no celular, o painel abre como folha por cima.', claude: 'Lê as sequências quando planeja a semana.', como: 'hábito é um item que repete: todo dia, dias úteis ou alguns dias da semana' },
  habLinha: { sel: T('hab-linha'), titulo: 'Uma linha de hábito', tipo: ['A'], voce: 'O ícone na cor da lista, o nome, a meta e o horário (quando tem). As sete bolinhas são os dias da semana: cheia é feito, contorno vermelho é não feito, pontilhada é que não era dia, tracejada é que o dia ainda não chegou. A chama mostra a sequência atual, em dias.', claude: NADA },
  habChk: { sel: T('hab-chk'), titulo: 'O check-in de hoje', tipo: ['A'], voce: 'Marca o hábito como feito hoje (um aviso mostra a sequência); clique de novo para desfazer. Fica desligado quando hoje não é dia desse hábito.', claude: 'Nada: é seu. O gráfico de hábitos do Início muda junto.', experimente: 'Marque "Ler".' },
  habDetalhe: { sel: T('hab-detalhe'), titulo: 'O painel do hábito', tipo: ['A'], voce: 'Mostra o hábito escolhido na lista: a meta e, quando há, uma nota, seguidas dos números, do mês e das propriedades.', claude: 'A nota, quando existe, é dele (por exemplo, um ajuste no treino de hoje).' },
  habNum: { sel: T('hab-num'), titulo: 'Os números do hábito', tipo: ['A'], voce: 'Sequência atual (contando hoje), a melhor sequência, o total de check-ins e a taxa do mês (dias feitos sobre os dias em que o hábito caía).', claude: 'Nada aqui; ele lê os mesmos números quando planeja a semana.' },
  habMes: { sel: T('hab-mes'), titulo: 'O mês do hábito', tipo: ['A'], voce: 'O calendário do mês, dia a dia: em verde, feito; riscado, não feito. É só leitura.', claude: NADA },
  habProps: { sel: T('hab-props'), titulo: 'Repetição, horário e lista', tipo: ['A'], voce: 'Como o hábito repete (e em quais dias da semana), o horário (ou "qualquer hora") e a lista dele. Aqui é só leitura.', claude: NADA },
  habArquivo: { sel: T('hab-arquivo'), titulo: 'Onde os check-ins ficam', tipo: ['A', 'C'], voce: 'Cada check-in vira uma linha num arquivo da memória, um por mês.', claude: 'Lê esse histórico quando planeja a sua semana.', como: 'o check-in (`POST /api/habitos/:id/checkin`) acrescenta uma linha em `habitos/registro.jsonl`; desfazer grava outra com valor 0' },
  // ---- foco
  focoModo: { sel: T('foco-modo'), titulo: 'Pomo ou cronômetro', tipo: ['A'], voce: 'Pomo conta 25 minutos para trás e encerra sozinho; Cronômetro conta para frente até você parar. Só dá para trocar com o relógio parado.', claude: NADA },
  focoTarefa: { sel: T('foco-tarefa'), titulo: 'No que você está focando', tipo: ['A'], voce: 'Clique para escolher a tarefa da sessão entre as abertas de Hoje e dos Próximos 7 dias (até 10). O nome dela vai para o registro quando a sessão termina.', claude: NADA },
  focoRelogio: { sel: T('foco-relogio'), titulo: 'O relógio', tipo: ['A'], voce: 'No Pomo, mostra o tempo que falta; no Cronômetro, o tempo corrido. O anel enche conforme a sessão anda e muda de cor na pausa. A contagem segue se você for para outra tela.', claude: NADA },
  focoBotoes: { sel: T('foco-botoes'), titulo: 'Começar, pausar, parar', tipo: ['A'], voce: '"Começar" inicia; "Pausar" segura o tempo e "Continuar" retoma; "Parar" encerra e registra os minutos feitos (a partir de 1 minuto). O Pomo que chega ao fim registra 25 minutos sozinho e sugere uma pausa de 5.', claude: NADA, experimente: 'Clique em Começar.' },
  focoAviso: { sel: T('foco-aviso'), titulo: 'Avisos em espera', tipo: ['A', 'C'], voce: 'Lê o lembrete: durante o foco, os avisos do LifeOS esperam.', claude: 'O que ele terminar nesse tempo chega em Entregas depois.', como: 'por enquanto é só o lembrete: os avisos ainda não são segurados. Cada sessão terminada vira uma linha em `foco/registro.jsonl`' },
  focoStats: { sel: T('foco-stats'), titulo: 'Os números do foco', tipo: ['A'], voce: 'Pomos e tempo de foco de hoje, o total de pomos e os dias seguidos com foco.', claude: 'Nada: são contagens.' },
  focoLog: { sel: T('foco-log'), titulo: 'O registro de hoje', tipo: ['A'], voce: 'Cada sessão de hoje, da mais recente para a mais antiga: a hora em que começou, os minutos e a tarefa. O alvo marca um pomo; o relógio, uma sessão de cronômetro.', claude: NADA },
};
// A ordem das regiões segue a tela: de cima para baixo, da esquerda para a direita. O motor pula sozinho as que não existem na rota.
// No celular a lateral é uma gaveta fechada e o detalhe é uma folha por cima da lista: o tour só percorre o que está de fato à vista.
const NAS_TAREFAS = [R.trilho, R.altLado, R.inteligentes, R.listasDom, R.tags, R.feitas, R.titulo, R.agrupar, R.rapida, R.grupos, R.grupoCab, R.linha];
const NO_DETALHE = [R.detalhe, R.detChk, R.data, R.prio, R.detMais, R.detTitulo, R.desc, R.subs, R.props, R.claude, R.ativ, R.detPe, R.evCorpo, R.evClaude];
const DA_LATERAL = new Set([R.inteligentes, R.listasDom, R.tags, R.feitas, R.mini, R.semdata, R.calAgendas, R.calListas, R.calHabitos, R.calLegenda, R.conflitos]);
const DA_FOLHA = new Set([...NO_DETALHE, R.habDetalhe, R.habNum, R.habMes, R.habProps, R.habArquivo]);
function aVista(regioes) {
  if (!matchMedia('(max-width: 760px)').matches) return regioes;
  const gaveta = !!document.querySelector('.agd.gav'), folha = !!document.querySelector('.agd.com-item');
  return regioes.filter((r) => (DA_LATERAL.has(r) ? gaveta && !folha : folha ? r === R.trilho || DA_FOLHA.has(r) : true));
}
const tour = (nome, resumo, regioes) => ({ nome, resumo, get regioes() { return aVista(regioes); } });
const tourTarefas = tour('Agenda: tarefas', 'Tudo o que você tem a fazer, numa tela inteira: as listas inteligentes, as suas listas e as tags à esquerda; a adição rápida e a lista em grupos no meio; e o detalhe da tarefa à direita. Com data, a tarefa entra no calendário; com horário, vira um bloco na grade.',
  [...NAS_TAREFAS, R.detalhe]);
const tourItem = tour('Uma tarefa', 'A tarefa aberta no detalhe: concluir, data e horário, repetição, lembrete, prioridade, título, descrição, subtarefas, lista, tags, o que dá para pedir ao Claude e a atividade. À esquerda, a lista de onde ela veio continua à mão.',
  [...NO_DETALHE, ...NAS_TAREFAS]);
const tourCal = tour('Agenda: calendário', 'Eventos do Google Agenda, tarefas com data e os blocos que o Claude propõe, por mês, semana ou dia, no molde do Google Agenda: clique para criar e editar, arraste para mudar de dia ou de hora e puxe a borda para mudar a duração. Evento mora numa agenda; tarefa, numa lista de tarefas.',
  [R.trilho, R.mini, R.semdata, R.calAgendas, R.calListas, R.calHabitos, R.calLegenda, R.conflitos, R.altLado, R.calBarra, R.calCriar, R.calHoje, R.calModo, R.calGrade, R.calDias, R.calDiaTodo, R.calHoras, R.calColuna, R.calDia, R.calCartao, R.calProp]);
const tourHab = tour('Agenda: hábitos', 'Os itens que repetem: a grade da semana, o check-in de hoje, a sequência de cada um e, à direita, os números do hábito escolhido.',
  [R.trilho, R.habCab, R.habNovo, R.habSemana, R.habLista, R.habLinha, R.habChk, R.habDetalhe, R.habNum, R.habMes, R.habProps, R.habArquivo]);
const tourFoco = tour('Agenda: foco', 'Um relógio de foco (pomodoro de 25 minutos ou cronômetro) ligado a uma tarefa, com os números e o registro do dia à direita.',
  [R.trilho, R.focoModo, R.focoTarefa, R.focoRelogio, R.focoBotoes, R.focoAviso, R.focoStats, R.focoLog]);

const pag = (vista) => (el, app) => montar(el, app, vista);
const C = 'agd-larga';
export const paginas = [
  // a aba Agenda abre no primeiro item do menu lateral: o Calendário, na última visão que você usou
  { rota: 'agenda', area: 'agenda', titulo: () => ['Calendário'], render: () => { location.replace('#/' + rotaDoCalendario()); return null; }, classe: C },
  { rota: 'agenda/hoje', area: 'agenda', titulo: () => ['Hoje'], render: pag('hoje'), tour: tourTarefas, classe: C },
  { rota: 'agenda/tarefas', area: 'agenda', titulo: () => ['Todas'], render: pag('todas'), tour: tourTarefas, classe: C },
  { rota: 'agenda/lista/:id', area: 'agenda', titulo: (p) => [nomeDaLista(p.id)[0]], render: pag('lista'), tour: tourTarefas, classe: C },
  { rota: 'agenda/item/:id', area: 'agenda', titulo: (p) => { const t = loja.tarefas.find((x) => String(x.id) === p.id); const i = t ? null : item(p.id); return [t ? t.txt : i ? i.titulo : p.id]; }, render: pag('item'), tour: tourItem, classe: C },
  { rota: 'agenda/calendario', area: 'agenda', titulo: () => ['Calendário'], render: pag('mes'), tour: tourCal, classe: C },
  { rota: 'agenda/semana', area: 'agenda', titulo: () => ['Semana'], render: pag('semana'), tour: tourCal, classe: C },
  { rota: 'agenda/dia/:data', area: 'agenda', titulo: (p) => [p.data], render: pag('dia'), tour: tourCal, classe: C },
  { rota: 'agenda/dia', area: 'agenda', titulo: () => ['Dia'], render: (el) => { location.replace('#/agenda/dia/' + isoDe(HOJE)); return null; }, classe: C },
  { rota: 'agenda/habitos', area: 'agenda', titulo: () => ['Hábitos'], render: pag('habitos'), tour: tourHab, classe: C },
  { rota: 'agenda/habito/:id', area: 'agenda', titulo: (p) => ['Hábitos', HABITOS.find((h) => h.id === p.id)?.nome || p.id], render: pag('habito'), tour: tourHab, classe: C },
  { rota: 'agenda/foco', area: 'agenda', titulo: () => ['Foco'], render: pag('foco'), tour: tourFoco, classe: C },
];
