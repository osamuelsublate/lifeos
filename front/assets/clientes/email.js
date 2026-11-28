// O cliente do E-mail: a caixa da tela ligada à ponte (frente e-mail).
//
// - O cache é o array `emails` de `dados/email.js` (o mesmo objeto que a página, a casca e o widget do Início leem).
//   `GET /api/estado` → `email` traz os cabeçalhos da caixa de entrada; as outras pastas, a busca e as páginas
//   seguintes vêm de `GET /api/email?pasta=&grupo=&q=&pagina=`, sob demanda; o corpo, de `GET /api/email/:id`.
// - As ações (arquivar, adiar, estrela, lido, feito) são otimistas: mudam o cache na hora, vão a
//   `POST /api/email/acoes`, e a ponte as põe na fila (com o Gmail) ou aplica na caixa de demonstração (sem ele).
//   Com o Gmail, cada ação fica "pendente" até o lote `/aplicar-acoes` confirmar (SSE `recurso: "acoes"`); se falhar,
//   o cache volta ao que era e sai o toast de erro.
// - Sem a ponte (a página aberta por um servidor de arquivos), tudo fica local, nos dados de exemplo, como o protótipo.
//
// O conteúdo de um e-mail é de terceiros: aqui ele é só dado (nunca vira pedido ao Claude; os pedidos levam o id).
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';

export const LIGADA = ponte.ligada;
const TERMINAIS = new Set(['feito', 'erro', 'cancelado', 'interrompida', 'aguardando']);
const DETALHE = ['corpo', 'curto', 'formal', 'decisoes', 'liga'];
const POR_PAGINA = 50;

let emails = [];
const porId = new Map();
const S = {
  modo: LIGADA ? null : 'prototipo', // 'demonstracao' | 'espelho' | 'prototipo'
  resumo: null, // GET /api/email/caixas
  atualizando: false,
  geracao: 0,
  listas: new Map(), // chave → { ids|itens, total, paginas, geracao, carregando, erro }
  detalhes: new Set(), // ids com o corpo já carregado
  buscandoDetalhe: new Map(), // id → promessa
  ausentes: new Set(), // ids que a ponte disse que não existem
  pendentes: new Map(), // id do e-mail → Set de ids de ação
  antes: new Map(), // id da ação → { email, campos }
  envios: new Map(), // id do e-mail → { id, estado, texto, quando, erro }
  ultimaLeitura: 0,
};

const avisar = () => loja.avisar('muda', { recurso: 'email' });
const erro = (mensagem) => loja.avisar('erro', { mensagem });
const limpo = (s) => String(s ?? '').replace(/[^\w.@:+-]/g, '').slice(0, 200);

function reindexar() { porId.clear(); for (const m of emails) porId.set(m.id, m); }
function trocar(novos) {
  const velhos = new Map(emails.map((m) => [m.id, m]));
  emails.length = 0;
  for (const n of novos) {
    const v = velhos.get(n.id);
    if (v) { for (const k of Object.keys(v)) if (!(k in n) && !DETALHE.includes(k)) delete v[k]; Object.assign(v, n); emails.push(v); } else emails.push({ ...n });
  }
  reindexar();
}
/** Põe no cache um e-mail que veio da ponte (o cabeçalho não apaga o corpo já carregado). */
function upsert(dado) {
  if (!dado?.id) return null;
  let m = porId.get(dado.id);
  if (m) Object.assign(m, dado);
  else { m = { ...dado }; emails.push(m); porId.set(m.id, m); }
  S.ausentes.delete(m.id);
  return m;
}
function tirar(id) {
  const k = emails.findIndex((m) => m.id === id);
  if (k >= 0) emails.splice(k, 1);
  porId.delete(id);
}

// ---------------------------------------------------------------- as pastas (o mesmo filtro da ponte, para o otimista)
export const naCaixa = (m) => !m.feito && !m.arquivado;
export const FILTRO = {
  entrada: (m) => naCaixa(m) && !m.adiado,
  estrela: (m) => !!m.estrela,
  adiados: (m) => !!m.adiado && naCaixa(m),
  rascunhos: (m) => !!m.rascunho && naCaixa(m),
  enviados: () => false,
  todos: () => true,
};
const semAcento = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const bate = (m, q) => !q || semAcento(`${m.de} ${m.end} ${m.assunto} ${m.trecho}`).includes(semAcento(q));

// ---------------------------------------------------------------- o rótulo do adiar (o mesmo jeito da ponte)
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function rotuloDoAdiar(ms) {
  const d = new Date(ms), hoje = new Date(), hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const dias = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 864e5);
  if (dias === 0) return `hoje, ${hh}`;
  if (dias === 1) return `amanhã, ${hh}`;
  if (dias > 1 && dias < 7) return `${DIAS[d.getDay()]}, ${hh}`;
  return `${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== hoje.getFullYear() ? ` ${d.getFullYear()}` : ''}, ${hh}`;
}
export function amanhaAs8() { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); }
export const UM_ANO = 365 * 864e5;

/** O que a ação muda na tela (o mesmo plano da ponte, `planejar` em ponte/src/integracoes/email.ts). */
function mudancaDe(m, acao, { valor, ate } = {}) {
  switch (acao) {
    case 'arquivar': return m.arquivado && !m.adiado ? null : { arquivado: true, adiado: null };
    case 'lido': { const v = valor ?? true; return m.lido === v ? null : { lido: v }; }
    case 'estrela': { const v = valor ?? !m.estrela; return m.estrela === v ? null : { estrela: v }; }
    case 'feito': { const v = valor ?? !m.feito; return m.feito === v ? null : v ? { feito: true, adiado: null } : { feito: false }; }
    case 'adiar': { const t = ate ?? amanhaAs8(); return { adiado: rotuloDoAdiar(t), adiadoAte: t, arquivado: false }; }
    default: return null;
  }
}
const copiaDe = (m, campos) => Object.fromEntries(Object.keys(campos).map((k) => [k, m[k] ?? null]));

// ---------------------------------------------------------------- a fachada que a página usa
export const caixa = {
  get ligada() { return LIGADA; },
  /** `prototipo` (sem a ponte), `demonstracao` (a ponte sem o Gmail) ou `espelho` (o Gmail pelo conector). */
  get modo() { return S.modo; },
  get resumo() { return S.resumo; },
  get atualizando() { return S.atualizando; },
  email(id) { return porId.get(id) || null; },
  ausente(id) { return S.ausentes.has(id); },
  pendente(id) { return (S.pendentes.get(id)?.size || 0) > 0; },
  get nPendentes() { let n = 0; for (const s of S.pendentes.values()) n += s.size; return n; },
  envio(id) { return S.envios.get(id) || null; },
  /** O total de uma pasta (o da ponte, quando o cache não tem tudo). */
  totalDaPasta(id) { return S.resumo?.pastas?.find((p) => p.id === id)?.total ?? null; },

  /**
   * A lista de uma pasta: `{ itens, total, paginas, carregando, erro }`. Sem a ponte, filtra os dados de exemplo.
   * Com ela, devolve na hora o que o cache já tem e busca a página na ponte (quando chega, `muda` redesenha).
   */
  listar({ pasta = 'entrada', grupo = null, q = '', dominio = null, pagina = 1 } = {}) {
    const f = FILTRO[pasta] || FILTRO.entrada;
    const local = () => emails.filter((m) => f(m) && (!grupo || m.grupo === grupo) && (!dominio || m.dominio === dominio) && bate(m, q));
    if (!LIGADA) { const l = local(); return { itens: l, total: l.length, paginas: 1, carregando: false }; }
    const chave = JSON.stringify([pasta, grupo, q, dominio, pagina]);
    let e = S.listas.get(chave);
    if (!e || (e.geracao !== S.geracao && !e.carregando)) e = buscarLista(chave, { pasta, grupo, q, dominio, pagina }, e);
    if (pasta === 'enviados') return { itens: e.itens || [], total: e.total ?? 0, paginas: e.paginas ?? 1, carregando: e.carregando && !e.itens, erro: e.erro };
    if (!e.ids) { // a primeira vez: o que o cache já tem (a caixa de entrada vem inteira no estado)
      const l = pasta === 'entrada' || pasta === 'adiados' || pasta === 'rascunhos' ? local() : [];
      return { itens: l.slice(0, POR_PAGINA), total: l.length, paginas: Math.max(1, Math.ceil(l.length / POR_PAGINA)), carregando: e.carregando, erro: e.erro };
    }
    // a lista da ponte, menos o que a tela acabou de mudar (o otimista), mais o que entrou nesta pasta agora
    const vistos = new Set(e.ids);
    const itens = e.ids.map((id) => porId.get(id)).filter((m) => m && f(m) && (!grupo || m.grupo === grupo) && (!dominio || m.dominio === dominio));
    if (pagina === 1 && !q) for (const m of local()) if (!vistos.has(m.id) && S.pendentes.has(m.id)) itens.unshift(m);
    return { itens, total: Math.max(itens.length, e.total - (e.ids.length - itens.length)), paginas: e.paginas, carregando: false, erro: e.erro };
  },

  /** O e-mail aberto: o cabeçalho do cache na hora, o corpo da ponte (`GET /api/email/:id`) quando chegar. */
  abrir(id) {
    const m = porId.get(id) || null;
    if (!LIGADA || S.detalhes.has(id) || S.buscandoDetalhe.has(id)) return m;
    const p = ponte.get(`/api/email/${encodeURIComponent(id)}`).then((d) => {
      upsert(d); S.detalhes.add(id);
    }, (e) => {
      if (e?.status === 404) { S.ausentes.add(id); S.detalhes.add(id); } else S.buscandoDetalhe.set(id, null);
    }).finally(() => { if (S.buscandoDetalhe.get(id)) S.buscandoDetalhe.delete(id); avisar(); });
    S.buscandoDetalhe.set(id, p);
    return m;
  },
  carregandoCorpo(id) { return LIGADA && !S.detalhes.has(id); },

  /**
   * Uma ação tipo A em um ou mais e-mails (`arquivar`, `lido`, `estrela`, `feito`, `adiar`). Otimista: o cache muda na
   * hora; se a ponte recusar, volta e sai o toast. Resolve com `{ ok, emails }`.
   */
  async agir(acao, ids, opcoes = {}) {
    const alvos = ids.map((id) => porId.get(id)).filter(Boolean);
    const planos = alvos.map((m) => ({ m, mud: mudancaDe(m, acao, opcoes) })).filter((x) => x.mud);
    if (!planos.length) return { ok: true, emails: [] };
    const antes = planos.map(({ m, mud }) => ({ m, campos: copiaDe(m, mud) }));
    for (const { m, mud } of planos) Object.assign(m, mud);
    S.geracao++; avisar();
    if (!LIGADA) return { ok: true, emails: planos.map((x) => x.m) };
    const corpo = { acao, ids: planos.map((x) => x.m.id), ...(opcoes.valor !== undefined ? { valor: opcoes.valor } : {}), ...(acao === 'adiar' && opcoes.ate ? { ate: new Date(opcoes.ate).toISOString() } : {}) };
    try {
      const r = await ponte.post('/api/email/acoes', corpo);
      for (const e of r.emails || []) upsert(e);
      for (const a of r.acoes || []) {
        if (a.estado !== 'pendente' && a.estado !== 'enviada') continue;
        const x = antes.find((y) => y.m.id === a.alvo);
        if (x) S.antes.set(a.id, { email: a.alvo, campos: x.campos });
        marcarPendente(a.alvo, a.id);
      }
      if (r.erro) erro(`Uma parte não foi: ${r.erro}`);
      S.geracao++; avisar(); lerResumo();
      return { ok: true, emails: r.emails || [] };
    } catch (e) {
      for (const { m, campos } of antes) Object.assign(m, campos);
      S.geracao++; avisar();
      erro(`${VERBO[acao] || 'A ação'} não foi: ${e?.message || 'a ponte recusou.'}`);
      return { ok: false, erro: e };
    }
  },

  /** "Virar tarefa": `POST /api/email/:id/tarefa`. Resolve com `{ ok, ja }`. */
  async virarTarefa(id) {
    const m = porId.get(id);
    if (!LIGADA) {
      const txt = `Responder: ${m.assunto}`;
      if (loja.tarefas.some((t) => t.txt === txt)) return { ok: false, ja: true };
      loja.tarefas.push({ id: Math.max(0, ...loja.tarefas.map((t) => t.id)) + 1, txt, quando: 'depois', feita: false, dominio: m.dominio, origem: 'email' });
      loja.avisar();
      return { ok: true };
    }
    try {
      await ponte.post(`/api/email/${encodeURIComponent(id)}/tarefa`, {});
      return { ok: true };
    } catch (e) {
      if (e?.status === 409) return { ok: false, ja: true };
      erro(`A tarefa não foi criada: ${e?.message || 'a ponte recusou.'}`);
      return { ok: false };
    }
  },

  /** "Enviar": o clique é o ok. `POST /api/email/enviar` (com o Gmail, vai para a fila e sai no próximo lote). */
  async enviar({ para, assunto = '', corpo, em_resposta_a = null }) {
    if (!LIGADA) return { ok: true, estado: 'enviado' };
    const r = await ponte.post('/api/email/enviar', { para, assunto, corpo, ...(em_resposta_a ? { em_resposta_a } : {}) });
    const env = { id: r.enviado?.id, estado: r.enviado?.estado || 'enviando', texto: corpo, quando: Date.now(), erro: null };
    if (em_resposta_a) {
      S.envios.set(em_resposta_a, env);
      const m = porId.get(em_resposta_a);
      if (m) { m.respondido = true; m.rascunho = corpo; }
    }
    S.geracao++; avisar();
    return { ok: true, estado: env.estado };
  },

  /** Lê de novo a caixa: com o Gmail, pede ao Claude para atualizar o espelho (a ponte limita a frequência). */
  async atualizar(motivo = 'abrir') {
    if (!LIGADA) return { situacao: 'prototipo' };
    if (motivo === 'abrir' && Date.now() - S.ultimaLeitura < 60e3) return { situacao: 'recente' };
    S.ultimaLeitura = Date.now();
    let r;
    try { r = await ponte.post('/api/espelho/email/atualizar', { motivo }); } catch (e) { if (motivo === 'manual') erro(`Não deu para atualizar a caixa: ${e?.message || 'a ponte recusou.'}`); return { situacao: 'erro' }; }
    if (r.situacao === 'aberta' || r.situacao === 'rodando') { S.atualizando = true; avisar(); }
    if (r.situacao === 'sem_conector' && motivo === 'manual') await recarregar();
    return r;
  },

  /**
   * Um pedido curto ao Claude que devolve um texto (o rascunho, uma variante): abre a execução e espera o fim.
   * Resolve com o texto entre `<rascunho>` e `</rascunho>`, ou com a resposta inteira.
   */
  async pedirTexto(pedido, { tela = 'E-mail' } = {}) {
    if (!LIGADA) throw new Error('Sem a ponte, o Claude não está ligado.');
    const r = loja.criar(pedido, { modelo: 'haiku', origem: 'voce', tela });
    const x = await r.pronto;
    if (!x) throw new Error('o pedido não chegou ao Claude.');
    await new Promise((ok) => {
      if (TERMINAIS.has(x.estado)) { ok(); return; }
      const fim = setTimeout(() => { parar(); ok(); }, 5 * 60e3);
      const parar = loja.em('muda', () => { if (TERMINAIS.has(x.estado)) { clearTimeout(fim); parar(); ok(); } });
    });
    const ex = await ponte.get(`/api/execucoes/${encodeURIComponent(x.id)}`);
    if (ex.estado === 'aguardando') throw new Error('o Claude parou e espera o seu ok em Aprovações.');
    if (ex.estado !== 'feito') throw new Error(ex.erro || 'o Claude não terminou.');
    const t = String(ex.texto || '');
    const m = /<rascunho>\s*([\s\S]*?)\s*<\/rascunho>/i.exec(t);
    return (m ? m[1] : t).trim();
  },
  /** Para pôr num pedido só o que é seguro (ids e endereços): nada do conteúdo do e-mail. */
  limpo,
};
const VERBO = { arquivar: 'Arquivar', lido: 'Marcar como lido', estrela: 'A estrela', feito: 'Marcar como feito', adiar: 'Adiar' };
const OP_DO_VERBO = { 'email.arquivar': 'arquivar', 'email.lido': 'marcar como lido', 'email.estrela': 'mudar a estrela', 'email.marcador': 'marcar como feito', 'email.mover': 'mover', 'email.adiar': 'adiar', 'email.rascunho': 'guardar o rascunho' };

function marcarPendente(email, acao) {
  if (!S.pendentes.has(email)) S.pendentes.set(email, new Set());
  S.pendentes.get(email).add(acao);
}
function soltarPendente(email, acao) {
  const s = S.pendentes.get(email); if (!s) return;
  s.delete(acao); if (!s.size) S.pendentes.delete(email);
}

// ---------------------------------------------------------------- buscar na ponte
function buscarLista(chave, f, velha) {
  const e = { ...(velha || {}), carregando: true, geracao: S.geracao };
  S.listas.set(chave, e);
  const qs = new URLSearchParams({ pasta: f.pasta, pagina: String(f.pagina), porPagina: String(POR_PAGINA) });
  if (f.grupo) qs.set('grupo', f.grupo);
  if (f.dominio) qs.set('dominio', f.dominio);
  if (f.q) qs.set('q', f.q);
  const g = S.geracao;
  // a busca espera a pessoa parar de digitar um instante
  const atraso = f.q ? 220 : 0;
  setTimeout(() => {
    if (S.listas.get(chave) !== e) return;
    ponte.get(`/api/email?${qs}`).then((r) => {
      if (f.pasta === 'enviados') e.itens = r.emails || [];
      else { for (const m of r.emails || []) upsert(m); e.ids = (r.emails || []).map((m) => m.id); }
      Object.assign(e, { total: r.total, paginas: r.paginas, erro: null });
    }, (err) => { e.erro = err?.message || 'a ponte não respondeu.'; }).finally(() => {
      e.carregando = false; e.geracao = g;
      avisar();
    });
  }, atraso);
  return e;
}

let resumoAgendado = null;
function lerResumo() {
  if (!LIGADA || resumoAgendado) return;
  resumoAgendado = setTimeout(async () => {
    resumoAgendado = null;
    try { S.resumo = await ponte.get('/api/email/caixas'); S.modo = S.resumo.modo; avisar(); } catch { /* fica o que tinha */ }
  }, 150);
}

/** Lê de novo a caixa de entrada inteira (depois que o Claude atualizou o espelho). */
async function recarregar() {
  try {
    const todos = [];
    for (let p = 1; p <= 6; p++) {
      const r = await ponte.get(`/api/email?pasta=todos&pagina=${p}&porPagina=200`).catch(() => null);
      if (!r) break;
      todos.push(...(r.emails || []).filter(naCaixa));
      if (p >= r.paginas) break;
    }
    const vieram = new Set(todos.map((m) => m.id));
    for (const m of [...emails]) if (naCaixa(m) && !vieram.has(m.id) && !S.pendentes.has(m.id)) tirar(m.id);
    for (const m of todos) upsert(m);
  } catch { /* a próxima leitura corrige */ }
  S.listas.clear(); S.geracao++;
  lerResumo(); avisar();
}

// ---------------------------------------------------------------- ligar ao estado e ao SSE
/** Chamado por `dados/email.js` com o array que as páginas leem. */
export function ligarCaixa(arr) {
  emails = arr;
  reindexar();
  if (!LIGADA) return;
  emails.length = 0; porId.clear(); // com a ponte, nada dos dados de exemplo
  loja.recurso('email', {
    carregar(fatia, estado) {
      if (!fatia) return;
      S.modo = fatia.modo || 'demonstracao';
      S.atualizando = !!fatia.atualizando;
      trocar(Array.isArray(fatia.emails) ? fatia.emails : []);
      S.listas.clear(); S.geracao++;
      S.pendentes.clear();
      for (const a of Array.isArray(estado?.acoes) ? estado.acoes : []) if (a.recurso === 'email' && a.op !== 'email.enviar' && (a.estado === 'pendente' || a.estado === 'enviada')) marcarPendente(a.alvo, a.id);
      lerResumo();
    },
    aplicar({ op, id, dado }) {
      if (dado && typeof dado === 'object' && 'envio' in dado) { aoMudarEnvio(dado); return; }
      if (op === 'removeu') tirar(String(id));
      else if (dado?.id) upsert(dado);
      S.geracao++; lerResumo();
    },
  });
  // a fila de ações e o espelho: ouvidos direto no SSE (outras áreas podem registrar estes recursos na loja)
  ponte.em('muda', (m) => {
    if (m?.recurso === 'acoes' && m.dado?.recurso === 'email') aoMudarAcao(m.dado);
    else if (m?.recurso === 'espelho' && m.id === 'email' && m.dado) {
      const era = S.atualizando;
      S.atualizando = !!m.dado.atualizando;
      if (era && !S.atualizando) recarregar(); else avisar();
    }
  });
}

function aoMudarAcao(a) {
  if (a.op === 'email.enviar') return; // o envio avisa pelo recurso `email` (`{ envio, estado }`)
  if (a.estado === 'pendente' || a.estado === 'enviada') { marcarPendente(a.alvo, a.id); avisar(); return; }
  const alvo = a.op === 'email.rascunho' ? null : a.alvo;
  if (alvo) soltarPendente(alvo, a.id);
  const antes = S.antes.get(a.id); S.antes.delete(a.id);
  if (a.estado === 'falhou' || a.estado === 'desfeita') {
    const m = alvo && porId.get(alvo);
    if (m && antes) Object.assign(m, antes.campos); // a ponte também desfaz e manda o e-mail como ficou
    const assunto = m?.assunto ? ` “${m.assunto.slice(0, 60)}”` : '';
    if (a.estado === 'falhou') erro(`Não deu para ${OP_DO_VERBO[a.op] || 'fazer isso'}${assunto} no Gmail${a.erro ? `: ${a.erro}` : '.'} A mudança foi desfeita.`);
  }
  S.geracao++; lerResumo(); avisar();
}

function aoMudarEnvio(d) {
  for (const [email, env] of S.envios) {
    if (env.id !== d.envio) continue;
    env.estado = d.estado; env.erro = d.erro || null;
    if (d.estado === 'falhou') {
      const m = porId.get(email);
      erro(`O e-mail${m?.assunto ? ` para “${m.de}”` : ''} não saiu${d.erro ? `: ${d.erro}` : '.'} O texto continua na resposta.`);
    }
  }
  S.geracao++; avisar();
}
