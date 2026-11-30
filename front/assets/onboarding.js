// Onboarding da v2: boas-vindas (primeira visita), os "primeiros passos" do Início e o tour de cada página.
// O tour usa seletores (data-tour="…") em vez de coordenadas: o layout é fluido, então ele mede a região na hora.
export const TIPOS = {
  A: ['Só o front', 'você mexe direto nos arquivos, sem IA e sem custo'],
  B: ['Você pede, o Claude faz', 'um clique ou um pedido vira uma chamada ao Claude Code'],
  C: ['O Claude faz sozinho', 'uma rotina agendada roda o Claude Code no horário'],
};
const md = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const tipoHtml = (t) => `<span class="tipo ${t}" title="${TIPOS[t][1]}"><b>${t}</b> ${TIPOS[t][0]}</span>`;
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ok */ } };
const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

let app, veu = null, luz = null, card = null, tour = null, regs = [], passo = 0;

// ------------------------------------------------------------------ o tour completo: um roteiro por TODAS as telas, na ordem do menu
// Cada capítulo abre uma rota e percorre o tour dela (as regiões que cada página declara). O progresso fica guardado:
// dá para sair no meio e continuar depois, ou pular para qualquer capítulo pelo mapa. O tour não muda nem limpa nada do
// cofre: as telas aparecem com o que estiver lá. As datas são as de hoje (`app.hoje()`: a do sistema, com a ponte).
const CH_GUIA = 'lifeos-tour-completo';
const primeiro = (lista, fn, reserva) => { try { const x = lista()[0]; return x ? fn(x) : reserva; } catch { return reserva; } };
const hoje = (d = 0) => app?.hoje?.(d) ?? app?.loja?.hoje?.(d);
// com a ponte, o item preferido se ele existe no cofre; senão o primeiro que houver (o cofre é seu, não o de exemplo)
const existeOu = (preferido, lista, chave) => { try { const l = lista() || []; if (!l.length || l.some((x) => chave(x) === preferido)) return preferido; return chave(l[0]); } catch { return preferido; } };
const notasDoCofre = () => (app?.loja?.estadoDaPonte?.notas?.arquivos || []).filter((x) => String(x.c).endsWith('.md'));
const ROTEIRO = [
  { id: 'casca', grupo: 'LifeOS', nome: 'O que aparece em todas as telas', rota: () => '', tour: () => TOUR_CASCA },
  { id: 'inicio', grupo: 'Início', nome: 'Os widgets do Início', rota: () => '' },
  { id: 'cal-semana', grupo: 'Agenda', nome: 'Calendário: a semana', rota: () => 'agenda/semana' },
  { id: 'cal-mes', grupo: 'Agenda', nome: 'Calendário: o mês', rota: () => 'agenda/calendario' },
  { id: 'cal-dia', grupo: 'Agenda', nome: 'Calendário: um dia', rota: () => 'agenda/dia/' + hoje() },
  { id: 'tarefas', grupo: 'Agenda', nome: 'Tarefas: as listas', rota: () => 'agenda/tarefas' },
  { id: 'tarefa', grupo: 'Agenda', nome: 'Uma tarefa aberta', rota: () => 'agenda/item/' + primeiro(() => app.loja.tarefas.filter((t) => !t.feita), (t) => t.id, 1) },
  { id: 'habitos', grupo: 'Agenda', nome: 'Hábitos', rota: () => 'agenda/habitos' },
  { id: 'foco', grupo: 'Agenda', nome: 'Foco', rota: () => 'agenda/foco' },
  { id: 'diario', grupo: 'Diário', nome: 'Escrever o dia', rota: () => 'diario' },
  { id: 'diario-dia', grupo: 'Diário', nome: 'Reler um dia', rota: () => 'diario/' + hoje(-1) },
  { id: 'email', grupo: 'E-mail', nome: 'A caixa de entrada', rota: () => 'email' },
  { id: 'email-um', grupo: 'E-mail', nome: 'Um e-mail aberto', rota: () => 'email/imobiliaria-lar' },
  { id: 'entregas', grupo: 'Entregas', nome: 'Os resultados do Claude', rota: () => 'entregas' },
  { id: 'entrega', grupo: 'Entregas', nome: 'Uma entrega aberta', rota: () => 'entregas/' + primeiro(() => app.loja.entregas(), (r) => r.id, '1040') },
  { id: 'aprovacoes', grupo: 'Aprovações', nome: 'O que espera o seu ok', rota: () => 'aprovacoes' },
  { id: 'aprovacao', grupo: 'Aprovações', nome: 'Uma aprovação aberta', rota: () => 'aprovacoes/' + primeiro(() => app.loja.aguardando(), (r) => r.id, '1044') },
  { id: 'memoria', grupo: 'Memória', nome: 'O cofre', rota: () => 'memoria' },
  { id: 'nota', grupo: 'Memória', nome: 'Uma nota aberta', rota: () => 'memoria/' + existeOu('viagens/lisboa-2027.md', notasDoCofre, (x) => x.c) },
  { id: 'pasta', grupo: 'Memória', nome: 'Uma pasta', rota: () => 'memoria/ideias' },
  { id: 'entrada', grupo: 'Memória', nome: 'Caixa de entrada', rota: () => 'memoria/entrada' },
  { id: 'triagem', grupo: 'Memória', nome: 'Triagem', rota: () => 'memoria/triagem' },
  { id: 'perguntar', grupo: 'Memória', nome: 'Perguntar à memória', rota: () => 'memoria/perguntar' },
  { id: 'galeria', grupo: 'Memória', nome: 'Galeria de artefatos', rota: () => 'memoria/artefatos' },
  { id: 'artefato', grupo: 'Memória', nome: 'Um artefato', rota: () => 'memoria/artefatos/Lisboa em 14 dias.md' },
  { id: 'nota-dia', grupo: 'Memória', nome: 'A nota do dia', rota: () => 'memoria/diario/' + hoje(-1) + '.md' },
  { id: 'grafo', grupo: 'Memória', nome: 'Grafo 3D', rota: () => 'memoria/grafo' },
  { id: 'historico', grupo: 'Memória', nome: 'Histórico', rota: () => 'memoria/historico' },
  { id: 'apps', grupo: 'Apps', nome: 'Os seus apps', rota: () => 'apps' },
  { id: 'financas', grupo: 'Apps', nome: 'Finanças', rota: () => 'apps/financas' },
  { id: 'treino', grupo: 'Apps', nome: 'Treino', rota: () => 'apps/treino' },
  { id: 'claude', grupo: 'Claude', nome: 'Visão geral', rota: () => 'claude' },
  { id: 'skills', grupo: 'Claude', nome: 'Skills', rota: () => 'skills' },
  { id: 'skill', grupo: 'Claude', nome: 'Uma skill', rota: () => 'skills/' + existeOu('planejar-semana', () => app.loja.skills.filter((x) => x.slug), (x) => x.slug) },
  { id: 'rotinas', grupo: 'Claude', nome: 'Rotinas', rota: () => 'rotinas' },
  { id: 'rotina', grupo: 'Claude', nome: 'Uma rotina', rota: () => 'rotinas/' + existeOu('resumo-do-dia', () => app.loja.rotinas.filter((x) => x.id), (x) => x.id) },
  { id: 'atividade', grupo: 'Claude', nome: 'Atividade', rota: () => 'atividade' },
  { id: 'execucao', grupo: 'Claude', nome: 'Uma execução', rota: () => 'atividade/' + primeiro(() => app.loja.execucoes.filter((r) => r.estado === 'feito' && !r.gerada), (r) => r.id, '1040') },
  { id: 'insights', grupo: 'Claude', nome: 'Insights e uso do plano', rota: () => 'insights' },
  { id: 'config', grupo: 'Configurações', nome: 'Configurações', rota: () => 'config' },
  { id: 'conectores', grupo: 'Configurações', nome: 'Conectores', rota: () => 'config/conectores' },
  { id: 'notificacoes', grupo: 'Configurações', nome: 'Notificações', rota: () => 'config/notificacoes' },
];
let TOUR_CASCA = { nome: 'O LifeOS em todas as telas', resumo: 'O cabeçalho, o menu principal e o chat flutuante acompanham você em qualquer tela.', regioes: [] };
/** A casca (app.js) entrega o tour do que aparece em todas as telas. */
export const definirTourDaCasca = (t) => { TOUR_CASCA = t; };
export const tourDaCasca = () => TOUR_CASCA;
export const tourDaPagina = () => app?.tourAtual() || null; // o tour da rota aberta (para os testes de cobertura)
export const roteiro = () => ROTEIRO.map((c) => ({ id: c.id, grupo: c.grupo, nome: c.nome, rota: c.rota() }));
let guia = null; // { k } quando o tour completo está rodando
const lerGuia = () => { try { const g = JSON.parse(ler(CH_GUIA) || 'null'); return g && Array.isArray(g.vistos) ? g : { k: 0, vistos: [], fim: false }; } catch { return { k: 0, vistos: [], fim: false }; } };
const salvarGuia = (g) => guardar(CH_GUIA, JSON.stringify(g));
export const progressoDoTour = () => { const g = lerGuia(); return { feitos: g.vistos.length, total: ROTEIRO.length, k: g.k, fim: !!g.fim }; };

export function ligar(a) {
  app = a;
  document.addEventListener('lifeos:ajuda', () => abrirTour());
  document.addEventListener('lifeos:tour-completo', (e) => (e.detail === 'mapa' ? mapaDoTour() : iniciarGuia(lerGuia().fim ? 0 : lerGuia().k)));
  document.addEventListener('lifeos:boasvindas', boasVindas);
  document.addEventListener('lifeos:feito', (e) => marcar(e.detail));
  addEventListener('keydown', (e) => {
    if (!veu) return;
    if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); ir(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); ir(-1); }
    else if (e.key === 'Escape') { e.stopImmediatePropagation(); fechar(); }
  }, true);
  addEventListener('resize', () => veu && posicionar());
  addEventListener('scroll', () => veu && posicionar(), true);
  const q = new URLSearchParams(location.search);
  if (q.has('tour')) setTimeout(() => abrirTour(), 900);
  else if (!q.has('semtour') && !ler('lifeos-visto') && !document.querySelector('.instalacao')) setTimeout(boasVindas, 700); // com o assistente da primeira vez aberto, as boas-vindas ficam para depois de criar o cofre
}

export function marcar(k) {
  try {
    const s = JSON.parse(ler('lifeos-passos') || '{}');
    if (s[k]) return;
    s[k] = 1; guardar('lifeos-passos', JSON.stringify(s));
    document.dispatchEvent(new CustomEvent('lifeos:passos'));
  } catch { /* ok */ }
}

function boasVindas() {
  guardar('lifeos-visto', '1');
  const j = app.janela(`
    <div class="bv">
      <p class="bv-sobre">Bem-vindo ao</p>
      <h2>LifeOS</h2>
      <p class="bv-lead">Um painel para a sua vida, operado pelo Claude Code. São três peças:</p>
      <ol class="bv-pecas">
        <li><b>O front (este painel)</b><span>mostra tudo e recebe seus cliques. Ele não pensa: não escreve, não decide.</span></li>
        <li><b>Os arquivos (a memória)</b><span>notas, diário, skills e rotinas em texto, numa pasta sua. O front lê; o Claude lê e escreve.</span></li>
        <li><b>O Claude Code (o motor)</b><span>faz o trabalho que pede inteligência: quando você pede, ou sozinho, no horário de cada rotina.</span></li>
      </ol>
      <p class="bv-lead">Por isso, cada coisa no app é de um destes tipos:</p>
      <div class="bv-tipos">${Object.entries(TIPOS).map(([k, [n, d]]) => `<div><span class="tipo ${k}"><b>${k}</b></span><b>${n}</b><small>${d}</small></div>`).join('')}</div>
      <p class="bv-ouro"><b>O LifeOS é a fonte da verdade:</b> o que o Claude produz (um plano, um resumo, um achado) chega em <b>Entregas</b>, e o aviso é sobre o resultado, e não sobre a skill ter rodado.</p>
      ${app.loja.motor === 'simulado' ? '<p class="bv-ouro"><b>Modo de demonstração:</b> este LifeOS está com um cofre de demonstração e o motor simulado. Dá para clicar em tudo: as etapas e as entregas são feitas pela própria ponte, e nada é enviado ao Claude.</p>' : ''}
      <p class="bv-ouro"><b>Regra de ouro:</b> quando o Claude trabalha sozinho, numa rotina, ele nunca age fora do LifeOS (enviar, pagar, marcar) sem o seu ok: para e espera em <b>Aprovações</b>. O que você mesmo pede ou clica vale na hora, e uma sugestão se resolve no chat.</p>
    </div>
    <div class="janela-pe"><button class="btn" data-fechar>Explorar sozinho</button><button class="btn" id="bv-tour">Só o tour desta página</button><button class="btn pri" id="bv-completo">Fazer o tour completo (${ROTEIRO.length} telas)</button></div>`, { classe: 'g' });
  j.el.querySelector('#bv-tour').addEventListener('click', () => { j.fechar(); abrirTour(); });
  j.el.querySelector('#bv-completo').addEventListener('click', () => { j.fechar(); iniciarGuia(lerGuia().fim ? 0 : lerGuia().k); });
}

// ------------------------------------------------------------------ tour
function visivel(el) { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden'; }

// ------------------------------------------------------------------ o tour completo: andar pelos capítulos
function iniciarGuia(k) {
  k = Math.max(0, Math.min(ROTEIRO.length - 1, k | 0));
  const g = lerGuia(); g.k = k; g.fim = false; salvarGuia(g);
  fechar({ pausa: false }); guia = { k };
  const cap = ROTEIRO[k], alvo = cap.rota(), abrir = () => { if (guia && guia.k === k) abrirTour(cap.tour?.()); };
  if (app.rota() === alvo) return setTimeout(abrir, 60);
  const quando = () => { document.removeEventListener('lifeos:pagina', quando); setTimeout(abrir, 650); }; // a página monta, o 3D e as listas assentam
  document.addEventListener('lifeos:pagina', quando);
  app.ir(alvo);
}
function capituloFeito(d = 1) {
  const g = lerGuia(), cap = ROTEIRO[guia.k];
  if (d > 0 && !g.vistos.includes(cap.id)) g.vistos.push(cap.id);
  const k = guia.k + d;
  if (k >= ROTEIRO.length) { g.fim = true; g.k = 0; salvarGuia(g); fechar({ pausa: false }); guia = null; marcar('tour-completo'); return fimDoGuia(); }
  salvarGuia(g);
  if (k < 0) return;
  iniciarGuia(k);
}
function fimDoGuia() {
  const j = app.janela(`<div class="bv"><p class="bv-sobre">Tour completo</p><h2>Você viu o LifeOS inteiro</h2>
      <p class="bv-lead">Foram ${ROTEIRO.length} telas, do Início às Configurações. O tour de cada página continua na tecla <b>?</b> (ou no menu do perfil, em Boas-vindas e tour), e o mapa do tour completo também fica no menu do perfil.</p></div>
    <div class="janela-pe"><button class="btn" id="guia-mapa">Ver o mapa</button><button class="btn pri" data-fechar>Começar a usar</button></div>`);
  j.el.querySelector('#guia-mapa').addEventListener('click', () => { j.fechar(); mapaDoTour(); });
}
/** O mapa: todos os capítulos por área, com o que já foi visto; clicar pula direto para lá. */
function mapaDoTour() {
  const g = lerGuia(), grupos = [...new Set(ROTEIRO.map((c) => c.grupo))];
  const j = app.janela(`<div class="janela-cab">${app.svg('ajuda')}Tour completo do LifeOS<span class="suave p" style="font-weight:400">${g.vistos.length} de ${ROTEIRO.length} telas vistas</span><button class="btn-ic nu direita" data-fechar title="Fechar">${app.svg('x')}</button></div>
    <div class="janela-corpo guia-mapa" id="guia-mapa-l">
      <div class="guia-barra"><i style="width:${Math.round((g.vistos.length / ROTEIRO.length) * 100)}%"></i></div>
      ${grupos.map((gr) => `<section><h4>${gr}</h4>${ROTEIRO.map((c, k) => (c.grupo === gr ? `<button class="guia-cap ${g.vistos.includes(c.id) ? 'visto' : ''} ${k === g.k && !g.fim ? 'aqui' : ''}" data-cap="${k}"><em>${g.vistos.includes(c.id) ? app.svg('check') : k + 1}</em><span>${c.nome}</span>${k === g.k && !g.fim && g.vistos.length ? '<small>você parou aqui</small>' : ''}</button>` : '')).join('')}</section>`).join('')}
    </div>
    <div class="janela-pe"><button class="btn" id="guia-zerar">Recomeçar do zero</button><span style="margin-left:auto"></span><button class="btn" data-fechar>Fechar</button><button class="btn pri" id="guia-ir">${g.vistos.length && !g.fim ? 'Continuar de onde parei' : 'Começar'}</button></div>`, { classe: 'g' });
  j.el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cap]'); if (c) { j.fechar(); return iniciarGuia(+c.dataset.cap); }
    if (e.target.closest('#guia-ir')) { j.fechar(); return iniciarGuia(g.fim ? 0 : g.k); }
    if (e.target.closest('#guia-zerar')) { salvarGuia({ k: 0, vistos: [], fim: false }); j.fechar(); return iniciarGuia(0); }
  });
}

function abrirTour(explicito = null) {
  const t = explicito || app.tourAtual();
  if (!t) { if (guia) return capituloFeito(1); app.toast('Esta página ainda não tem tour. Ele chega junto com ela.'); return; }
  fechar({ pausa: false });
  tour = t;
  regs = t.regioes.filter((r) => visivel(document.querySelector(r.sel)));
  if (guia && !regs.length) return capituloFeito(1); // capítulo sem nada visível nesta tela: segue
  passo = -1; // -1 = apresentação da página
  veu = document.createElement('div'); veu.className = 'tour';
  veu.innerHTML = '<div class="tour-luz"></div><div class="tour-card" role="dialog" aria-live="polite"></div>';
  document.body.append(veu);
  luz = veu.firstElementChild; card = veu.lastElementChild;
  card.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return;
    ({ prox: () => ir(1), ant: () => ir(-1), fechar: () => fechar(), pular: () => capituloFeito(1), voltar: () => capituloFeito(-1), mapa: () => { fechar({ pausa: false }); guia = null; mapaDoTour(); },
      completo: () => { fechar({ pausa: false }); mapaDoTour(); } })[b.dataset.t]?.(); });
  marcar('tour');
  desenhar();
}
function fechar({ pausa = true } = {}) {
  const aberto = !!veu; veu?.remove(); veu = luz = card = null;
  if (pausa && guia && aberto) { const k = guia.k; guia = null; app.toast(`Tour completo pausado na tela ${k + 1} de ${ROTEIRO.length}. Para continuar: menu do perfil → Tour completo.`, 5000); }
}
function ir(d) {
  if (passo + d >= regs.length) return guia ? capituloFeito(1) : fechar();
  if (guia && passo + d < -1) return guia.k > 0 ? capituloFeito(-1) : null;
  passo = Math.max(-1, passo + d);
  desenhar();
}
const faixaDoGuia = () => (guia ? `<div class="guia-faixa"><span><b>Tour completo</b> · tela ${guia.k + 1} de ${ROTEIRO.length} · ${ROTEIRO[guia.k].grupo}</span><button type="button" data-t="mapa" title="Ver todas as telas do tour e pular para qualquer uma">mapa</button>
    <div class="guia-barra"><i style="width:${Math.round(((guia.k + (passo + 1) / (regs.length + 1)) / ROTEIRO.length) * 100)}%"></i></div></div>` : '');
function desenhar() {
  if (passo === -1) {
    veu.classList.add('intro');
    card.className = 'tour-card centro';
    card.style.cssText = '';
    card.innerHTML = `<button class="tour-x" data-t="fechar" title="${guia ? 'Pausar o tour (Esc)' : 'Fechar (Esc)'}">×</button>${faixaDoGuia()}
      <p class="bv-sobre">${guia ? ROTEIRO[guia.k].nome : 'Agora vamos falar desta página'}</p>
      <h2>${md(tour.nome)}</h2>
      <p class="bv-lead">${md(tour.resumo)}</p>
      <p class="tour-url"><code>${escH(location.pathname.split('/').pop() || 'index.html')}${escH(location.hash || '#/')}</code> · ${regs.length} regiões</p>
      <ol class="tour-lista">${regs.map((r, k) => `<li><em>${k + 1}</em><span>${md(r.titulo)}</span>${r.tipo.map((t) => `<span class="tipo ${t}"><b>${t}</b></span>`).join('')}</li>`).join('')}</ol>
      <div class="tour-acoes">${guia ? `${guia.k > 0 ? '<button class="btn" data-t="voltar" title="Tela anterior do tour">←</button>' : ''}<button class="btn" data-t="pular">Pular esta tela</button>`
        : `<button class="btn" data-t="fechar">Fechar</button><button class="btn" data-t="completo" title="Um roteiro por todas as ${ROTEIRO.length} telas do LifeOS">Tour completo</button>`}<button class="btn pri" data-t="prox">Começar →</button></div>`;
    return;
  }
  veu.classList.remove('intro');
  const r = regs[passo];
  const alvo = document.querySelector(r.sel);
  if (!alvo) return ir(1); // a região sumiu no meio do tour (a tela mudou de estado): segue para a próxima
  alvo.scrollIntoView({ block: 'center', behavior: 'instant' });
  card.className = 'tour-card';
  card.innerHTML = `<button class="tour-x" data-t="fechar" title="${guia ? 'Pausar o tour (Esc)' : 'Fechar (Esc)'}">×</button>${faixaDoGuia()}
    <p class="tour-passo"><span>${md(tour.nome)}</span> · ${passo + 1} de ${regs.length}</p>
    <h3>${md(r.titulo)}</h3>
    <div class="tour-tipos">${r.tipo.map(tipoHtml).join('')}</div>
    <dl><dt>Você faz</dt><dd>${md(r.voce)}</dd><dt>O Claude faz</dt><dd>${md(r.claude)}</dd>
      ${r.como ? `<dt>Como funciona por trás</dt><dd class="mono">${md(r.como)}</dd>` : ''}</dl>
    ${r.experimente ? `<p class="tour-exp"><b>Experimente</b> ${md(r.experimente)}</p>` : ''}
    <div class="tour-pontos">${regs.map((_, k) => `<i class="${k === passo ? 'on' : ''}"></i>`).join('')}</div>
    <div class="tour-acoes"><button class="btn" data-t="ant">←</button>
      <button class="btn pri" data-t="prox">${passo === regs.length - 1 ? (guia ? (guia.k === ROTEIRO.length - 1 ? 'Concluir o tour' : 'Próxima tela →') : 'Pronto') : 'Próximo →'}</button></div>`;
  posicionar();
}
function posicionar() {
  if (!veu || passo < 0) return;
  const alvo = document.querySelector(regs[passo].sel);
  if (!alvo) return;
  const r = alvo.getBoundingClientRect(), P = 6, M = 14, B = 10;
  const x = Math.max(4, r.left - P), y = Math.max(4, r.top - P), w = Math.min(innerWidth - x - 4, r.width + P * 2), h = Math.min(innerHeight - y - 4, r.height + P * 2);
  Object.assign(luz.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  const cw = card.offsetWidth, ch = card.offsetHeight;
  const cabe = (cx, cy) => cx >= B && cy >= B && cx + cw <= innerWidth - B && cy + ch <= innerHeight - B;
  const xa = Math.max(B, Math.min(innerWidth - cw - B, x)), ya = Math.max(B, Math.min(innerHeight - ch - B, y));
  let pos = [[xa, y + h + M], [xa, y - M - ch], [x + w + M, ya], [x - M - cw, ya]].find(([a, b]) => cabe(a, b));
  if (!pos) { // região grande: o canto que menos a cobre
    const cantos = [[innerWidth - cw - B, innerHeight - ch - B], [B, innerHeight - ch - B], [innerWidth - cw - B, B], [B, B]];
    const cobre = ([a, b]) => Math.max(0, Math.min(a + cw, x + w) - Math.max(a, x)) * Math.max(0, Math.min(b + ch, y + h) - Math.max(b, y));
    pos = cantos.sort((p, q) => cobre(p) - cobre(q))[0];
  }
  card.style.left = pos[0] + 'px'; card.style.top = pos[1] + 'px';
}

/** O endereço da tela no cartão do tour, escapado (o hash vem da barra de endereço). */
function escH(s = '') { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
