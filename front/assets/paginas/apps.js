// Apps: só o que é personalizado. O que todo mundo tem (Agenda, Diário, E-mail, Memória) é nativo do LifeOS e tem aba
// própria; app é uma tela feita sob medida para uma parte da SUA vida. Aqui ficam o índice, a ajuda "?" e a entrevista
// do "Novo app". A tela de cada app (o manifesto desenhado pelos blocos) fica em apps-novos.js.
import { APPS, fixados, fixar, textoDoPlanejamento } from './_apps.js';
import { INVALIDOS, DOCKER, dominioDe, instalarPlugin } from '../clientes/apps.js';
import { avisoDoDocker, estadoGeralDoPlugin, pontoDoPlugin } from './_apps-plugin.js';
import { pilulaDominio } from '../dados/dominios.js';
import { estadoGeral, ESTADOS, pontoDaLista, principal } from './_apps-projeto.js';
import { ponte } from '../ponte.js';
import { novoAppPeloChat } from './apps-novos.js';
import { abrirImportar } from './_apps-importar.js';

const feitoPasso = (k) => document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: k }));
const sem = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// ====================================================================================================== novo app
// A entrevista é a execução real de `/criar-app` (prompt §6.7): a janela é a interface das perguntas que o Claude faz
// com `AskUserQuestion` (o evento `pergunta` da execução), e cada resposta volta por `POST /api/execucoes/:id/responder`.
// A primeira pergunta (o assunto) é o próprio pedido: a janela pergunta e abre a execução `/criar-app <assunto>`; a
// partir daí quem pergunta é o Claude. As convenções que a janela lê estão na skill (`cofre-modelo/.claude/skills/criar-app`):
// o número de perguntas varia (a skill faz só as que precisa, com `header` livre: Cidade, Funções…; o passo diz só
// "pergunta N"); os headers conhecidos (Guarda, Fontes, Tela, Sozinho, Frequência, Ok, Nome) ganham um texto de ajuda
// próprio na caixa, e os outros, um genérico. `Resumo` (ou a opção "Criar o app") é o resumo final. A opção cuja descrição
// começa com "Sugestão" é a sugestão do Claude (vem marcada e é o "Você decide"), e o resumo tem a opção "Criar o app".
const ASSUNTO = 'Que parte da sua vida esse app vai cuidar? Pode responder em uma frase.';
const IDEIAS = [
  ['Leituras', 'book', 'Leituras: a fila de livros, notas por livro e o que ler em seguida'],
  ['Viagens', 'plane', 'Viagens: roteiro, documentos, reservas e preço das passagens'],
  ['Casa', 'home', 'Casa: contas fixas, manutenção, compras do mês e o contrato do apartamento'],
  ['Estúdio', 'image', 'Estúdio: criar imagens e vídeos a partir de um pedido, com galeria e variações lado a lado'],
];
const NADA = /^nada por enquanto/i;
const SUGESTAO = /^sugest/i;
const PRIMEIRA = { question: ASSUNTO, header: 'Assunto', h: 'assunto', tipo: 'texto', ideias: IDEIAS, local: true, lugar: 'Ex.: Leituras: a fila de livros, notas por livro e o que ler em seguida' };
const LUGAR = { guarda: 'Outras propriedades, separadas por vírgula', fontes: 'Outra fonte', tela: 'Ou descreva a tela do seu jeito', sozinho: 'Outra coisa que eu deva fazer',
  frequencia: 'Outro horário ou frequência', ok: 'Outra regra', nome: 'O nome do app' };

/** As perguntas do `AskUserQuestion`, na forma da janela. */
export function perguntasDe(p) {
  const lista = Array.isArray(p) ? p : Array.isArray(p?.questions) ? p.questions : p?.question ? [p] : [];
  return lista.map((q) => {
    const header = String(q.header || ''), h = sem(header), question = String(q.question ?? q.pergunta ?? '');
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => (typeof o === 'string' ? { label: o, description: '' } : { label: String(o?.label ?? ''), description: String(o?.description ?? '') })).filter((o) => o.label);
    const resumo = h === 'resumo' || options.some((o) => sem(o.label) === 'criar o app');
    const tipo = resumo ? 'resumo' : h === 'nome' || h === 'assunto' || !options.length ? 'texto' : q.multiSelect ? 'varios' : 'um';
    const sugeridas = options.filter((o) => SUGESTAO.test(o.description)).map((o) => o.label);
    return { question, header, h, tipo, options: tipo === 'texto' || tipo === 'resumo' ? [] : options, marcadas: tipo === 'varios' ? sugeridas : null,
      sugestao: tipo === 'um' ? sugeridas[0] ?? null : null, valor: tipo === 'texto' ? options[0]?.label ?? '' : '', lugar: LUGAR[h.replace('ê', 'e')] || 'Escreva a sua resposta', resumo: resumo ? options : null };
  });
}
const lista = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const ICONES_DO_RESUMO = [[/pasta/, 'pasta'], [/onde vem|fonte/, 'database'], [/tela/, 'monitor'], [/skill/, 'zap'], [/quando|roda/, 'clock'], [/ok|aprova/, 'shield'], [/inicio|widget/, 'dash']];

export function novoApp(app, inicial = '', { execucao: retomar = null } = {}) {
  const { loja, svg, esc } = app;
  // A janela fica aberta do assunto até o app pronto: depois de "Criar o app" ela mostra o que o Claude está fazendo,
  // e uma pergunta nova dele (o human in the loop da construção) aparece aqui mesmo. Fechada no meio da construção, a
  // execução segue e a janela volta sozinha se o Claude perguntar de novo (achado no uso real, 29/11/2026).
  let j, conversa, area, pe, passo;
  function montar() {
    j = app.janela(`
    <div class="janela-cab">${svg('apps')}Novo app<span class="suave p ent-passo" id="ap-passo"></span><button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="ent-corpo" id="ap-conversa" aria-live="polite"></div>
    <div class="ent-resposta" id="ap-resposta"></div>
    <div class="janela-pe" id="ap-pe"></div>`, { classe: 'ent' });
    conversa = j.el.querySelector('#ap-conversa'); area = j.el.querySelector('#ap-resposta'); pe = j.el.querySelector('#ap-pe'); passo = j.el.querySelector('#ap-passo');
    j.el.addEventListener('click', aoClicar);
    j.el.addEventListener('keydown', aoTeclar);
    // Cancelar, ×, Esc ou clique fora: na entrevista, ela para (a execução é cancelada) e nada fica guardado; na
    // construção, a execução segue (o SSE continua ouvindo) e a janela volta se o Claude perguntar
    const veu = j.el.parentElement, meu = j;
    // mudou de tela (um link, o menu, o endereço): na construção, sem pergunta esperando, a janela fecha e sai da frente;
    // o SSE segue ouvindo e ela volta se o Claude perguntar (como ao fechar no Esc). Na entrevista, ela fica.
    const aoMudarRota = () => { if (meu === j && aberta() && (criou || pronto || parou) && !pend) j.fechar(); };
    addEventListener('hashchange', aoMudarRota);
    const obs = new MutationObserver(() => { if (!veu.isConnected) { obs.disconnect(); removeEventListener('hashchange', aoMudarRota); if (meu !== j) return; if (!criou) fechar(); else if (pronto || parou) { pararSse?.(); pararSse = null; } } });
    obs.observe(document.body, { childList: true });
    desenhar();
  }
  const aberta = () => !!j?.el.isConnected;
  /** Retomar uma execução `/criar-app` já em andamento (a página foi recarregada): o SSE manda o histórico desde o começo. */
  function retomarExecucao(id) {
    const ex = loja.execucoes?.find?.((r) => String(r.id) === String(id));
    const assunto = String(ex?.titulo || '').replace(/^\/criar-app\s*/, '').trim();
    hist.push({ q: PRIMEIRA, v: assunto, dito: assunto });
    exec = { r: ex || { id }, id: String(id) };
    pararSse = ponte.execucao(String(id), aoEvento);
  }
  const hist = [];      // [{ q, v, dito }]: o que já foi respondido, na ordem
  const refazer = [];   // o que "Voltar" tirou: o de cima é a pergunta mostrada de novo
  let pend = null;      // a pergunta que o Claude está esperando: { id, qs, k, respostas }
  let exec = null, pararSse = null, criou = false, parou = null, rascunho = inicial;
  let pronto = null;    // a construção terminou bem: { texto }
  const feito = [];     // o que o Claude fez na construção (as linhas das etapas), para mostrar o andamento
  const tem = () => !!ponte.ligada;

  // a execução: aberta com a resposta da primeira pergunta; as perguntas chegam pelo SSE dela
  function abrir(assunto) {
    fechar();
    const r = loja.criar(`/criar-app ${assunto}`, { modelo: 'Sonnet', origem: 'voce', tela: 'Apps › Novo app' });
    exec = { r, id: null };
    const meu = exec;
    Promise.resolve(r.pronto ?? r).then((x) => {
      if (!x || meu !== exec) return;
      meu.id = x.id;
      pararSse = ponte.execucao(x.id, aoEvento);
    });
  }
  function fechar() {
    pararSse?.(); pararSse = null;
    if (exec && !criou) { const id = exec.id || exec.r.id; loja.cancelar(id); }
    exec = null; pend = null; parou = null;
  }
  function aoEvento(ev) {
    if (!ev || (!aberta() && !criou)) return;
    if (ev.tipo === 'pergunta') {
      if (pend?.id === ev.id) return; // o SSE reconectou e mandou de novo
      pend = { id: ev.id, qs: perguntasDe(ev.perguntas), k: 0, respostas: {} }; if (!pend.qs.length) pend = null; parou = null;
      if (pend && criou && !aberta()) { montar(); app.toast('O Claude precisa de uma resposta sua para terminar o app.', 6000); return; }
    }
    else if (ev.tipo === 'resposta' && pend?.id === ev.pergunta) {
      // respondida em outro lugar (ou o histórico de uma janela retomada): vira conversa, e o "Criar o app" marca a construção
      const ans = ev.respostas?.answers ?? {};
      for (const q of pend.qs) { const v = ans[q.question]; if (v === undefined) continue; hist.push({ q, v, dito: lista(v).join(', ') }); if (q.tipo === 'resumo' && sem(lista(v)[0]) === 'criar o app') criou = true; }
      pend = null;
    }
    else if (ev.tipo === 'etapa_linha' && criou && ev.linha) { feito.push(String(ev.linha)); if (feito.length > 40) feito.shift(); }
    else if (ev.tipo === 'estado' && ['erro', 'cancelado', 'interrompida'].includes(ev.estado)) { pend = null; parou = ev.erro || (ev.estado === 'cancelado' ? 'A execução foi cancelada.' : 'A execução parou.'); }
    else if (ev.tipo === 'fim') {
      pend = null;
      if (criou && ev.ok) { pronto = { texto: ev.texto || '' }; app.toast('O app novo está pronto.'); }
      else if (!criou || !ev.ok) parou = ev.ok ? 'O Claude terminou sem chegar ao resumo. Veja a execução em Atividade.' : (ev.texto || 'A execução parou.');
      if (!aberta()) { pararSse?.(); pararSse = null; }
    }
    else return;
    if (aberta()) desenhar();
  }

  const atual = () => (refazer.length ? refazer.at(-1).q : !hist.length ? PRIMEIRA : pend ? pend.qs[pend.k] : null);
  const pensando = () => !atual() && !parou;

  const md = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
  const balao = (quem, html) => `<div class="ent-msg ${quem}">${quem === 'claude' ? `<span class="ent-av">${svg('sparkle')}</span>` : ''}<div class="ent-txt">${html}</div></div>`;
  function resumoHtml(q) {
    // o texto do Claude: o primeiro parágrafo é a fala; as linhas "Rótulo: texto" viram o cartão do que será criado
    const partes = q.question.split(/\n+/), fala = [], linhas = [];
    for (const p of partes) { const m = /^\s*[-*]?\s*\**([^:*]{2,40})\**:\s+(.+)$/.exec(p); if (m) linhas.push([m[1].trim(), m[2].trim()]); else if (!linhas.length) fala.push(p); }
    const nome = hist.find((x) => x.q.h === 'nome')?.v, ideia = hist[0]?.v || '';
    const ic = IDEIAS.find(([n]) => sem(ideia).startsWith(sem(n)))?.[1] || 'apps';
    const dl = linhas.length ? `<dl>${linhas.map(([k, v]) => `<dt>${svg(ICONES_DO_RESUMO.find(([re]) => re.test(sem(k)))?.[1] || 'check')}${esc(k)}</dt><dd>${md(v)}</dd>`).join('')}</dl>` : `<p class="p" style="padding:12px 14px">${md(q.question)}</p>`;
    return { fala: fala.join('\n').trim() || 'Pronto, já tenho o que preciso. Confira o que eu vou criar:', card: `<div class="ent-resumo" id="ap-resumo"><div class="ent-res-cab">${svg(ic)}<b>${esc(nome || 'Novo app')}</b><span class="suave p">${esc(ideia)}</span></div>${dl}</div>` };
  }

  /** O andamento da construção: as últimas coisas que o Claude fez, numa linha cada. */
  const andamento = () => (feito.length ? `<ul class="ent-feito p suave">${feito.slice(-5).map((l) => `<li>${esc(l.replace(/^falhou: /, 'tentou de novo: '))}</li>`).join('')}</ul>` : '');
  function desenhar() {
    if (!aberta()) return;
    const q = atual(), fim = q?.tipo === 'resumo' && !criou;
    const feitos = hist.map((x) => balao('claude', md(x.q.question)) + balao('eu', esc(x.dito))).join('');
    const verEx = `<a href="#/atividade/${esc(exec?.id || '')}" data-fechar>Ver a execução</a>`;
    let agora;
    if (parou) agora = balao('claude', `${esc(parou)} ${verEx}`);
    else if (pronto) agora = balao('claude', `${pronto.texto ? md(pronto.texto) : 'Pronto: o app foi criado.'}<div class="ent-fim"><a class="btn p pri" href="#/apps" data-fechar>${svg('apps')}Abrir Apps</a><a class="btn p" href="#/entregas/${esc(exec?.id || '')}" data-fechar>Ver a entrega</a></div>`);
    else if (criou && !q) agora = balao('claude', `Criando o app… <span class="ent-pensa"><i></i><i></i><i></i></span>${andamento()}`);
    else if (!q) agora = balao('claude', '<span class="ent-pensa"><i></i><i></i><i></i></span>');
    else if (fim) { const r = resumoHtml(q); agora = balao('claude', md(r.fala)) + r.card; }
    else agora = (criou ? balao('claude', `Criando o app…${andamento()}`) : '') + balao('claude', md(q.question));
    conversa.innerHTML = feitos + agora;
    passo.textContent = pronto ? 'pronto' : parou ? '' : criou ? (q ? 'criando · o Claude precisa de você' : 'criando') : fim ? 'resumo' : `pergunta ${hist.length + 1}`;
    if (!q || fim || parou) area.innerHTML = '';
    else {
      const ops = q.ideias ? `<div class="ent-ops"><span class="p suave">Ideias:</span>${q.ideias.map(([n, ic, ped]) => `<button class="ent-op" data-ideia="${esc(ped)}">${svg(ic)}${esc(n)}</button>`).join('')}</div>`
        : q.options?.length ? `<div class="ent-ops" data-tipo="${q.tipo}">${q.options.map((o) => { const on = q.tipo === 'varios' && q.marcadas?.includes(o.label); return `<button class="ent-op ${on ? 'on' : ''}" data-op="${esc(o.label)}" title="${esc(o.description.replace(SUGESTAO, '').replace(/^[:\s·-]+/, ''))}" ${q.tipo === 'varios' ? `aria-pressed="${on}"` : ''}>${q.tipo === 'varios' ? svg('check') : ''}${esc(o.label)}</button>`; }).join('')}
            ${q.sugestao || q.marcadas?.length ? `<button class="ent-op decide" data-decide title="Fica a sugestão do Claude">${svg('sparkle')}Você decide</button>` : ''}</div>` : '';
      area.innerHTML = `${ops}<div class="ent-linha"><textarea class="entrada" id="ap-desc" rows="1" placeholder="${esc(q.lugar || 'Escreva a sua resposta')}"></textarea><button class="btn pri" id="ap-responder">Responder</button></div>`;
      const txt = area.querySelector('#ap-desc'); txt.value = q.local ? rascunho : refazer.length && q.tipo === 'texto' ? String(refazer.at(-1).v ?? '') : q.valor || ''; txt.focus(); if (q.valor && !q.local) txt.select();
    }
    const podeVoltar = !criou && (hist.length || (pend && pend.k)) && !parou && (q || pensando() === false);
    const rodando = criou && !pronto && !parou;
    pe.innerHTML = `${podeVoltar && q ? `<button class="btn" id="ap-voltar" title="Refazer a última resposta">${svg('arrowleft')}Voltar</button>` : ''}${rodando ? `<button class="btn" id="ap-parar" title="Cancela a criação do app">Parar</button>` : ''}<span class="direita"></span>
      ${rodando ? `<button class="btn" data-fechar title="O Claude continua; se ele precisar de você, esta janela volta">Fechar</button>` : `<button class="btn" data-fechar>${criou ? 'Fechar' : 'Cancelar'}</button>`}${fim ? `<button class="btn pri" id="ap-criar">${svg('sparkle')}Criar o app</button>` : ''}`;
    conversa.scrollTop = conversa.scrollHeight;
  }

  function responder(q, v, dito) {
    if (q.local) { // o assunto: abre (ou reabre) a execução com ele
      hist.splice(0, hist.length, { q, v, dito }); refazer.length = 0; rascunho = String(v);
      if (!tem()) { parou = 'A entrevista segue com o Claude, e a ponte do LifeOS não está ligada. Abra o LifeOS pela ponte (npm start) para criar o app.'; return desenhar(); }
      abrir(String(v)); return desenhar();
    }
    if (refazer.length) {
      // voltou para corrigir uma resposta que o Claude já recebeu: a correção vai como resposta da pergunta que ele espera
      if (!pend) return;
      const alvo = refazer.at(-1);
      const texto = lista(v).join(', ');
      const answers = Object.fromEntries(pend.qs.map((x) => [x.question, `Voltar: ${alvo.q.header || alvo.q.question}`]));
      enviar({ answers, response: `A pessoa voltou à pergunta "${alvo.q.question}" e mudou a resposta para: ${texto}. As respostas depois dela não valem mais: siga dali, perguntando de novo as seguintes.` });
      hist.push({ q: alvo.q, v, dito }); refazer.length = 0;
      return desenhar();
    }
    if (!pend) return;
    hist.push({ q, v, dito });
    pend.respostas[q.question] = v; pend.k++;
    if (pend.k >= pend.qs.length) enviar({ answers: pend.respostas });
    desenhar();
  }
  function enviar(respostas) {
    const p = pend; pend = null;
    const id = exec?.id;
    ponte.post(`/api/execucoes/${encodeURIComponent(id)}/responder`, { pergunta: p.id, respostas }).catch((e) => {
      pend = p; if (p.k >= p.qs.length) { p.k = Math.max(0, p.qs.length - 1); hist.pop(); }
      app.toast(`A resposta não chegou ao Claude: ${esc(e.message)}`, 6000, { erro: true }); desenhar();
    });
  }
  function enviarCaixa() {
    const q = atual(); if (!q) return;
    const txt = area.querySelector('#ap-desc').value.trim();
    if (q.tipo === 'varios') {
      const marc = [...area.querySelectorAll('.ent-op.on')].map((b) => b.dataset.op), extra = txt ? txt.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean) : [];
      let v = [...marc, ...extra]; if (v.some((x) => NADA.test(x)) && v.length > 1) v = v.filter((x) => !NADA.test(x));
      if (!v.length) return app.toast('Marque uma opção ou escreva a resposta.');
      return responder(q, v, v.join(', '));
    }
    if (!txt) return app.toast(q.tipo === 'um' ? 'Escolha uma opção ou escreva a resposta.' : 'Escreva a resposta para continuar.');
    responder(q, txt, txt);
  }
  function aoClicar(e) {
    const q = atual(), alvo = (sel) => e.target.closest(sel);
    if (alvo('#ap-parar')) { const id = exec?.id; if (id) loja.cancelar(id); parou = 'Você parou a criação do app. O que já foi feito ficou no cofre.'; pend = null; return desenhar(); }
    if (alvo('[data-ideia]')) { const t = area.querySelector('#ap-desc'); t.value = alvo('[data-ideia]').dataset.ideia; t.focus(); return; }
    if (alvo('[data-decide]') && q) { const v = q.tipo === 'varios' ? q.marcadas : q.sugestao; return responder(q, v, 'Você decide: ' + lista(v).join(', ')); }
    const op = alvo('[data-op]');
    if (op && q) {
      if (q.tipo === 'um') return responder(q, op.dataset.op, op.dataset.op);
      const on = !op.classList.contains('on'); op.classList.toggle('on', on); op.setAttribute('aria-pressed', String(on));
      if (on) area.querySelectorAll('.ent-op.on').forEach((b) => { if (NADA.test(op.dataset.op) !== NADA.test(b.dataset.op)) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); } });
      return;
    }
    if (alvo('#ap-responder')) return enviarCaixa();
    if (alvo('#ap-voltar')) {
      if (pend && pend.k > 0 && !refazer.length) { pend.k--; const u = hist.pop(); delete pend.respostas[u.q.question]; return desenhar(); }
      const u = hist.pop(); if (!u) return;
      if (u.q.local) { fechar(); rascunho = String(u.v); refazer.length = 0; return desenhar(); } // de volta ao assunto: a execução recomeça quando você responder
      refazer.push(u); return desenhar();
    }
    if (!alvo('#ap-criar') || !q || q.tipo !== 'resumo') return;
    const sim = q.resumo?.find((o) => sem(o.label) === 'criar o app')?.label || 'Criar o app';
    criou = true;
    hist.push({ q, v: sim, dito: sim });
    enviar({ answers: { [q.question]: sim } });
    feitoPasso('pedir');
    desenhar();
  }
  function aoTeclar(e) { if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'ap-desc') { e.preventDefault(); enviarCaixa(); } }
  if (retomar) retomarExecucao(retomar);
  montar();
}

/**
 * Ao abrir o LifeOS: um "Novo app" ainda em andamento (a página foi recarregada no meio da entrevista ou da
 * construção) reabre a janela, com a conversa até ali, para uma pergunta do Claude não ficar presa.
 */
export function retomarNovoAppPendente(app) {
  // rodando também: a pergunta pode chegar depois de recarregar, e sem a janela ninguém a veria
  const ex = (app.loja.execucoes || []).find((r) => ['fila', 'rodando', 'aguardando'].includes(r.estado) && /^\/criar-app\b/.test(String(r.fluxo || r.titulo || '')) && !r.aprovacao);
  if (!ex || document.querySelector('#ap-passo')) return false;
  novoApp(app, '', { execucao: ex.id });
  return true;
}

// ====================================================================================================== índice
const VISTAS = [['icones', 'grid', 'Só ícone e nome'], ['lista', 'list', 'Lista'], ['cartoes', 'dash', 'Cartões']];
const lerVista = () => { try { const v = localStorage.getItem('lifeos-apps-vista'); return VISTAS.some(([k]) => k === v) ? v : 'cartoes'; } catch { return 'cartoes'; } };

/** A ajuda do "?": do que um app é feito e quando vale criar um. */
function ajudaApps(app) {
  const { svg } = app;
  app.janela(`
    <div class="janela-cab">${svg('ajuda')}Do que um app é feito<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha g" id="ap-ajuda-corpo">
      <div class="apps-partes g">
        <div>${svg('pasta')}<b>Uma pasta de notas</b><span class="suave">Arquivos de texto seus, com propriedades (<code>financas/</code>, <code>treino/</code>…). É o dado: existe e serve mesmo sem a tela.</span></div>
        <div>${svg('monitor')}<b>Uma tela</b><span class="suave">É o que você abre aqui: um manifesto com blocos prontos (tabela, números, gráficos, lista, 3D) que mostram as notas daquele assunto do jeito mais útil.</span></div>
        <div>${svg('zap')}<b>Uma ou mais skills</b><span class="suave">O que o Claude roda, a pedido ou por rotina, para ler o mundo lá fora e manter as notas em dia.</span></div>
      </div>
      <div class="apps-escada" aria-label="Da nota ao app">
        <span class="apps-degrau"><b>Nota</b><span class="p suave">o dado, em texto</span></span>${svg('chevright')}
        <span class="apps-degrau"><b>Artefato</b><span class="p suave">uma tela pronta, de uso único</span></span>${svg('chevright')}
        <span class="apps-degrau on"><b>App</b><span class="p suave">uma tela permanente, sempre em dia</span></span>
      </div>
      <p class="suave apps-quando">Um app nasce quando um conjunto de notas <b>se repete no mesmo formato</b> e você <b>olha para ele com frequência</b>. Antes disso, a nota basta.</p>
      <p class="suave apps-quando">O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba: não precisa de app.</p>
    </div>
    <div class="janela-pe"><button class="btn pri" data-fechar>Entendi</button></div>`, { classe: 'g' });
}

/** A pílula da categoria: a do domínio quando a categoria é um domínio (Finanças, Saúde…), senão uma neutra. */
function pilula(a, esc) {
  if (!a.categoria) return '';
  const d = dominioDe(a.categoria);
  return d ? pilulaDominio(d) : `<span class="rotulo">${esc(a.categoria)}</span>`;
}

function indice(el, app) {
  const { loja, svg, esc } = app;
  let vista = lerVista();
  const desenhar = () => {
    const fx = fixados();
    const pino = (a, k) => { const on = fx.includes(a.id); return `<button class="btn-ic nu apps-fixar ${on ? 'on' : ''}"${k === 0 ? ' data-tour="apps.fixar"' : ''} data-fixar="${esc(a.id)}" aria-pressed="${on}" title="${on ? 'Tirar do menu principal' : 'Fixar no menu principal'}">${svg('pin')}</button>`; };
    const item = (a, k) => {
      const href = `#/apps/${esc(a.id)}`, novo = a.novo ? '<span class="rotulo marca">novo</span>' : '', tr = k === 0 ? ' data-tour="apps.cartao"' : '';
      // um app de projeto (docs/apps-projeto.md) mostra o ponto de estado dos processos, e na lista, o estado e a porta
      // um app plugin (docs/reestruturacao/spec.md §3) mostra o estado do container
      const pj = a.plugin ? pontoDoPlugin(a) : a.projeto ? pontoDaLista(a.projeto) : '', pjp = a.projeto ? principal(a.projeto) : null;
      const vivo = a.planejamento ? textoDoPlanejamento(a) : a.plugin ? `${ESTADOS[estadoGeralDoPlugin(a)].nome} · container` : a.projeto ? `${ESTADOS[estadoGeral(a.projeto)].nome}${pjp?.porta ? ` · porta ${pjp.porta}` : ''}`
        : a.notas !== null && a.notas !== undefined ? `${a.notas} ${a.notas === 1 ? 'nota' : 'notas'} em ${a.pasta || a.id + '/'}` : '';
      if (vista === 'icones') return `<div class="apps-item"${tr}><a class="apps-abrir" href="${href}" title="${esc(a.desc)}"><span class="apps-ic g">${svg(a.ic)}${pj}</span><b>${esc(a.nome)}</b></a>${pino(a, k)}</div>`;
      if (vista === 'lista') return `<div class="apps-item"${tr}><a class="apps-abrir" href="${href}"><span class="apps-ic">${svg(a.ic)}</span><span class="apps-n"><b>${esc(a.nome)}</b>${pj}${novo}</span>
          <span class="apps-d suave">${esc(a.desc)}</span><span class="apps-v">${esc(vivo)}</span><span class="apps-s p fraco">${a.projeto ? '' : (a.skills || []).map((x) => `<code>${esc(x)}</code>`).join(' ')}</span>${pilula(a, esc)}</a>${pino(a, k)}</div>`;
      return `<div class="apps-item"${tr}${a.plugin ? ` data-plugin-app="${esc(a.id)}"` : ''}><a class="apps-abrir" href="${href}"><span class="apps-topo"><span class="apps-ic">${svg(a.ic)}</span><b>${esc(a.nome)}</b>${pj}${novo}</span>
          <span class="apps-cat">${a.planejamento ? `<span class="rotulo" data-planejamento>${esc(textoDoPlanejamento(a))}</span>` : a.plugin ? `<span class="rotulo">${esc(ESTADOS[estadoGeralDoPlugin(a)].nome)}</span>` : pilula(a, esc)}</span><span class="apps-desc suave">${esc(a.desc)}</span></a>${pino(a, k)}</div>`;
    };
    const novoItem = vista === 'icones' ? `<button class="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo title="Novo app"><span class="apps-ic g">${svg('plus')}</span><b>Novo app</b></button>`
      : `<button class="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo>${svg('plus')}<b>Novo app</b>${vista === 'lista' ? '<span class="p suave">O Claude faz a entrevista no chat e escreve a especificação e o plano do app.</span>' : ''}</button>`;
    const g = el.querySelector('#ap-grade'); g.className = 'apps-lista v-' + vista; g.innerHTML = APPS.map(item).join('') + novoItem;
    el.querySelector('#ap-conta').textContent = APPS.length;
    // o Docker parado (só aparece com algum app plugin) e o botão do app de exemplo (onda 1.1)
    el.querySelector('#ap-docker').innerHTML = DOCKER.situacao && !DOCKER.situacao.ok ? avisoDoDocker(svg, esc) : '';
    const ex = el.querySelector('#ap-exemplo'); if (ex) ex.hidden = !ponte.ligada || APPS.some((a) => a.id === 'exemplo');
    const exw = el.querySelector('#ap-exemplo-worker'); if (exw) exw.hidden = !ponte.ligada || APPS.some((a) => a.id === 'exemplo-worker');
    el.querySelector('#ap-invalidos').innerHTML = INVALIDOS.length ? `<div class="aviso atencao" style="margin-top:12px">${svg('info', 'st atencao')}<div><b>${INVALIDOS.length === 1 ? 'Um manifesto não abriu' : `${INVALIDOS.length} manifestos não abriram`}</b>
      ${INVALIDOS.map((x) => `<div class="p suave"><code>${x.tipo === 'plugin' ? `~/lifeos-apps/${esc(x.slug)}/lifeos-app.json` : `.lifeos/apps/${esc(x.slug)}/app.yaml`}</code>: ${esc(x.motivos.slice(0, 3).join('; '))}</div>`).join('')}</div></div>` : '';
    el.querySelectorAll('#ap-vista button').forEach((b) => { const on = b.dataset.v === vista; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  };
  el.innerHTML = `
    <div class="titulo-pag"><div data-tour="apps.titulo"><h1>Apps</h1>
        <p class="suave apps-intro">App é para o que é <b>seu</b>: uma parte da sua vida que merece uma tela feita sob medida.</p></div>
      <div class="acoes">
        <div class="seg" id="ap-vista" role="group" aria-label="Formato da lista" data-tour="apps.vista">${VISTAS.map(([k, ic, t]) => `<button data-v="${k}" title="${t}">${svg(ic)}</button>`).join('')}</div>
        <button class="btn-ic" id="ap-ajuda" data-tour="apps.anatomia" title="Do que um app é feito">${svg('ajuda')}</button>
        ${ponte.ligada ? `<button class="btn" id="ap-importar" data-tour="apps.importar" title="Instalar um app de um .zip, de uma pasta ou de um repositório git">${svg('fileup')}<span class="some-640">Importar</span></button>` : ''}
        <button class="btn pri" id="ap-novo" data-tour="apps.novo">${svg('plus')}Novo app</button></div></div>
    <div class="pilha g">
      <section data-tour="apps.instalados">
        <div class="sec-tit">Seus apps <span class="contador" id="ap-conta"></span></div>
        <div id="ap-docker" style="margin-bottom:12px"></div>
        <div id="ap-grade"></div><div id="ap-invalidos"></div>
        <div style="margin-top:12px"><button class="btn" id="ap-exemplo" data-tour="apps.exemplo" hidden title="Instala um app mínimo no padrão novo: uma página e uma API, num container do Docker">${svg('plus')}Instalar o app de exemplo</button>
          <button class="btn" id="ap-exemplo-worker" hidden title="Instala o exemplo de guarda-chuva: uma API, um worker e uma fila, cada um num container">${svg('plus')}Instalar o "Exemplo com worker"</button></div>
      </section>
    </div>`;
  desenhar();
  el.addEventListener('click', (e) => {
    const alvo = (sel) => e.target.closest(sel);
    // a porta de entrada de todo app novo (onda 4.1): a entrevista do /spec-plan, no chat
    if (alvo('#ap-novo, [data-novo]')) return novoAppPeloChat(app);
    if (alvo('#ap-importar')) return void abrirImportar(app);
    if (alvo('#ap-ajuda')) return ajudaApps(app);
    const ex = alvo('#ap-exemplo, #ap-exemplo-worker');
    if (ex) {
      const slug = ex.id === 'ap-exemplo' ? 'exemplo' : 'exemplo-worker', nome = slug === 'exemplo' ? 'o app de exemplo' : 'o "Exemplo com worker"';
      ex.disabled = true;
      instalarPlugin(slug).then(() => app.toast(`Instalando ${nome}: ele fica <b>Ligado</b> em alguns segundos.`),
        (err) => { ex.disabled = false; app.toast(`${nome[0].toUpperCase()}${nome.slice(1)} não foi instalado: ${esc(err.message)}`, 8000, { erro: true }); });
      return;
    }
    const v = alvo('#ap-vista button'); if (v) { vista = v.dataset.v; try { localStorage.setItem('lifeos-apps-vista', vista); } catch { /* vale só nesta visita */ } return desenhar(); }
    const f = alvo('[data-fixar]');
    if (f) {
      const id = f.dataset.fixar, sim = !fixados().includes(id);
      fixar(id, sim, { aoFalhar: (err) => { desenhar(); app.toast(`Não deu para guardar os apps fixados: ${esc(err.message)}`, 5000, { erro: true }); } });
      desenhar();
      return app.toast(sim ? `${esc(APPS.find((a) => a.id === id)?.nome || 'App')} agora fica no menu principal.` : 'Tirado do menu principal. O app continua aqui em Apps.');
    }
  });
  const ouvir = (ev) => { const m = ev?.detail; if (!m || m.recurso === 'apps' || m.recurso === 'preferencias') desenhar(); };
  const p1 = loja.em('muda', ouvir);
  const fx = () => desenhar();
  document.addEventListener('lifeos:apps-fixados', fx);
  return () => { p1(); document.removeEventListener('lifeos:apps-fixados', fx); };
}

export const paginas = [
  { classe: 'tela-cheia', rota: 'apps', area: 'apps', titulo: null, render: indice,
    tour: {
      nome: 'Apps',
      resumo: 'Os apps são só o que é personalizado: telas feitas sob medida para uma parte da sua vida, como Finanças e Treino. Cada app é uma pasta de notas, uma tela (um manifesto com blocos prontos) e uma ou mais skills. O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba.',
      regioes: [
        { sel: '[data-tour="apps.titulo"]', titulo: 'O que é um app', tipo: ['A'], voce: 'Lê a regra da página: app é para o que é seu, uma parte da sua vida que merece uma tela sob medida. Agenda, Diário, E-mail e Memória não aparecem aqui: são nativos e têm aba própria.', claude: 'Nada: é só o título.' },
        { sel: '[data-tour="apps.vista"]', titulo: 'Formato da lista', tipo: ['A'], voce: 'Escolhe como ver os apps, em três botões: **Só ícone e nome** (a descrição aparece ao parar o mouse no ícone), **Lista** (uma linha por app: descrição, quantas notas a pasta tem, as skills e a categoria) ou **Cartões** (ícone, nome, categoria e uma descrição de até duas linhas; é o formato inicial). A escolha fica guardada neste navegador.', claude: 'Nada: é só o jeito de ver.', como: 'chave `lifeos-apps-vista` do navegador: `icones`, `lista` ou `cartoes`', experimente: 'Clique no botão do meio e veja a lista; depois volte para os cartões.' },
        { sel: '[data-tour="apps.anatomia"]', titulo: 'Do que um app é feito', tipo: ['A'], voce: 'Clica no "?" para abrir a ajuda: as três peças (uma pasta de notas, uma tela, uma ou mais skills), a escada **Nota → Artefato → App** e quando vale criar um app (as notas se repetem no mesmo formato e você olha para elas com frequência). Fecha em "Entendi", no ×, com Esc ou clicando fora.', claude: 'Só mexe na pasta de notas. A tela lê o que ele escreveu.', como: 'cada app é um manifesto `.lifeos/apps/<app>/app.yaml`: a tela é uma lista de blocos de uma biblioteca fixa, nunca código' },
        { sel: '[data-tour="apps.novo"]', titulo: 'Novo app: a entrevista', tipo: ['B'], voce: 'Clica para abrir o chat já com `/spec-plan`: diga o nome ou a ideia do app ("um app para controlar minhas plantas") e envie. O Claude conduz a entrevista em sete etapas (o que o app faz, quem usa, telas, como fica, o que guarda, arquitetura e plano), com perguntas de opções. De qualquer tela, dá para pedir no chat ("quero um app para…"). Voltando com o mesmo nome, a entrevista continua de onde parou.', claude: 'Cria a pasta do app (com git próprio e o contrato inicial), grava a especificação e o plano de construção nela e para: construir é o passo seguinte. O app aparece nesta lista como "em planejamento".', como: 'a skill `/spec-plan` do cofre; a pasta `~/lifeos-apps/<app>/` nasce por `mcp__lifeos__app_novo`, e a entrevista grava `spec/` e `plan/` ali', experimente: 'Clique em "Novo app", escreva "um app para controlar minhas plantas" e envie.' },
        { sel: '[data-tour="apps.importar"]', titulo: 'Importar um app', tipo: ['A'], voce: 'Clica para trazer o app de um amigo: o .zip que ele exportou (na tela do app, botão **Exportar**), uma pasta do seu computador ou um repositório git (https://). Antes de instalar aparece o resumo: o que o app faz, se é simples ou guarda-chuva, as permissões que pede, se usa a internet, os segredos e se vem com dados. Só em **Instalar** ele entra (com " 2" no nome se você já tem um igual) e sobe.', claude: 'Nada: quem confere e instala é o LifeOS.', como: '`POST /api/apps/importar` abre o pacote numa pasta temporária (recusa caminho absoluto, `..`, links simbólicos e tamanho exagerado) e valida o `lifeos-app.json`; `POST /api/apps/importar/<id>/instalar` copia para `~/lifeos-apps/<app>/`, faz o git, deixa as permissões desligadas e sobe', experimente: 'Exporte um app, clique em Importar e escolha o zip.' },
        { sel: '[data-tour="apps.instalados"]', titulo: 'Seus apps', tipo: ['A', 'C'], voce: 'Vê todos os seus apps e, no fim, o cartão tracejado "Novo app". O número ao lado do título conta os apps. Um app recém-criado entra aqui sozinho, com a etiqueta "novo", e continua aqui depois de recarregar. Um manifesto com problema aparece embaixo, com o motivo.', claude: 'Mantém os dados de cada app em dia: as skills rodam a pedido ou por rotina e escrevem nas notas que a tela lê. Quando termina de criar um app, ele aparece aqui sem recarregar a página.', como: '`GET /api/apps` lê os manifestos de `.lifeos/apps/*/app.yaml`' },
        { sel: '[data-tour="apps.exemplo"]', titulo: 'Instalar o app de exemplo', tipo: ['A'], voce: 'Clica para instalar um app mínimo no padrão novo (uma página e uma API) que roda num container do Docker do seu computador. Ele entra na lista como "Exemplo", fica "Ligado" em alguns segundos e a tela dele abre aqui.', claude: 'Nada: quem copia o app e sobe o container é o LifeOS.', como: '`POST /api/apps/exemplo/instalar` copia `modelos/app-exemplo/` para `~/lifeos-apps/exemplo/` e sobe o projeto Compose `lifeos-exemplo`; o Docker precisa estar ligado' },
        { sel: '[data-tour="apps.cartao"]', titulo: 'O cartão de um app', tipo: ['A'], voce: 'Clica em qualquer ponto do cartão para abrir o app. No formato Cartões ele mostra o ícone, o título, a categoria (a pílula) e a descrição. No formato Lista entram também quantas notas a pasta tem e as skills; no formato de ícones ficam só o ícone e o nome.', claude: 'Nada no cartão: ele só leva à tela do app.', experimente: 'Abra o Finanças e volte pela aba Apps.' },
        { sel: '[data-tour="apps.fixar"]', titulo: 'Fixar no menu principal', tipo: ['A'], voce: 'Passa o mouse no cartão e clica no alfinete do canto: o app vira uma aba do menu principal, logo antes da aba Apps. Fixado, o alfinete fica laranja e sempre à vista; clicando de novo, o app sai do menu (e continua aqui). Em telas de toque o alfinete aparece sempre.', claude: 'Nada: é um atalho seu.', como: '`PATCH /api/apps/<app>` grava a lista em `.lifeos/preferencias.json`, na chave `apps_fixados`, na ordem em que você fixou: vale em qualquer navegador', experimente: 'Fixe o Treino e veja a aba nova no menu.' },
        { sel: '#abas [data-fixado]', titulo: 'O app fixado no menu', tipo: ['A'], voce: 'Clica na aba para abrir o app direto, de qualquer tela. Dentro dele, é a aba do app que fica acesa, e não a aba Apps. Para tirar, volte a Apps e clique no alfinete.', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="apps.novo-cartao"]', titulo: 'Novo app', tipo: ['B'], voce: 'Este cartão tracejado faz o mesmo que o botão "Novo app": abre o chat com `/spec-plan` para você dizer o nome ou a ideia do app.', claude: 'Conduz a entrevista do /spec-plan.' },
      ],
    } },
];
