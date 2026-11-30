// A Agenda ligada à ponte (docs/frentes-do-front.md; docs/03-agenda.md). Sem a ponte, este módulo não faz nada e a
// Agenda segue com os dados de exemplo do protótipo.
//
// O que ele faz:
// - Hidrata os arrays de dados/agenda.js e dados/dominios.js com as fatias de `GET /api/estado` (tarefas, listas,
//   agendas, eventos, hábitos, grade_habitos, foco) e os mantém frescos pelo SSE; os conflitos (`GET /api/conflitos`) e
//   as propostas de evento da triagem (`GET /api/triagem?tipo=evento`) vêm à parte. Outro mês carrega sob demanda.
// - Tarefas: sincronização por diferença. Depois de cada `muda` da loja, cada tarefa é comparada com o que a ponte tem
//   dela; a diferença vira um `PATCH /api/tarefas/:id` (e a tarefa nova, um `POST`). Assim vale para qualquer tela que
//   mexa em `loja.tarefas` (o Início, o chat, o e-mail). Uma escrita por vez em cada tarefa (o anexo subindo também
//   conta): o que mudar enquanto ela voa sai depois. Se a ponte recusar, só os campos daquela edição voltam ao que a
//   ponte confirmou (a foto vem da resposta, nunca da tela) e sai o aviso de erro.
// - Eventos, agendas, listas, hábitos e foco: os ganchos de dados/agenda.js e dados/dominios.js levam cada mudança à
//   ponte, com escrita otimista. Evento de agenda do Google vai pela fila de ações (a ponte devolve `pendente: true`);
//   o SSE `acoes` confirma, ou desfaz com o "antes" e o aviso. Sem conector, a ponte responde 409 e a tela desfaz.
// - "Hoje" é `loja.hoje()`, no relógio da ponte (o `agora` de `GET /api/estado`).
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import * as A from '../dados/agenda.js';
import { DOMINIOS, ARQUIVADOS, ganchosDasListas, corDaPaleta, nomeDaCor, pintar } from '../dados/dominios.js';

const LIGADA = ponte.ligada;
const CAIXA = 'caixa-de-entrada';
const G = A.ganchos;
const enc = encodeURIComponent;
const json = (v) => JSON.stringify(v);
const copia = (o) => { try { return structuredClone(o); } catch { return JSON.parse(JSON.stringify(o)); } };
function trocar(arr, novos) { arr.length = 0; for (const x of novos) arr.push(x); }
function restaurar(obj, antes) { for (const k of Object.keys(obj)) if (!(k in antes)) delete obj[k]; Object.assign(obj, antes); }
const semVazios = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o; };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const avisar = () => loja.avisar();
const falhou = (texto, e) => loja.avisar('erro', { mensagem: `${texto}: ${e?.message || 'a ponte recusou.'}`, erro: e });
const horaDec = (s) => (s ? +s.slice(0, 2) + +s.slice(3, 5) / 60 : null);
const sem = (d) => ((d % 7) + 7) % 7;

let pronto = false; // depois da primeira hidratação
let escritas = 0; // escritas em voo (os conflitos esperam elas acabarem para serem lidos de novo)
const escrever = (p) => { escritas++; const fim = () => { escritas--; if (!escritas) lerConflitos(); }; p.then(fim, fim); return p; };

// ====================================================================================================== o "hoje"
function acertarHoje(estado) {
  // o relógio da ponte (no teste, o do protótipo), uma vez só: o `agora` do estado é o instante da ponte, e não se soma
  // ao `loja.hoje()`, que já anda com a diferença depois que a loja a conhece (somar os dois recuava o "hoje" uns dias)
  const agora = Number(estado?.agora);
  if (!agora) return A.fixarHoje(loja.hoje());
  const fuso = estado?.fuso || loja.estadoDaPonte?.fuso || undefined;
  let iso;
  try { iso = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora); }
  catch { const d = new Date(agora); iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  A.fixarHoje(iso);
}

// ====================================================================================================== anexos
const nomeDoAnexo = (caminho, id) => { const b = String(caminho).split('/').pop(); const p = `${id}-`; return b.startsWith(p) ? b.slice(p.length) || b : b; };
/** Os anexos da ponte (caminhos) como fichas, mais os que ainda estão subindo daqui (esses ficam até ganharem o caminho). */
const anexosDoApi = (lista, id, locais = []) => [...(lista || []).map((c) => locais.find((a) => a.caminho === c) || { nome: nomeDoAnexo(c, id), caminho: c }), ...locais.filter((a) => a.arquivo && !a.caminho)];
async function subirAnexos(rota, alvo) {
  const novos = (alvo.anexos || []).filter((a) => a.arquivo && !a.caminho && !a.subindo);
  if (!novos.length) return null;
  const fd = new FormData();
  for (const a of novos) { a.subindo = true; fd.append('arquivo', a.arquivo, a.nome); }
  try {
    const r = await ponte.post(rota, fd);
    (r.adicionados || []).forEach((g, k) => { const a = novos[k]; if (a) { a.caminho = g.caminho; delete a.arquivo; } });
    return r;
  } catch (e) {
    const fora = new Set(novos); alvo.anexos = (alvo.anexos || []).filter((a) => !fora.has(a)); falhou('O anexo não subiu', e);
    return null;
  } finally { novos.forEach((a) => delete a.subindo); avisar(); }
}

// ====================================================================================================== tarefas
// por tarefa: { api, base (o que a ponte tem, na forma da API), sig, voo, criando }
const EST = new WeakMap();
const PORAPI = new Map();
const numeroDe = (id) => { const m = /(\d+)$/.exec(String(id)); return m ? Number(m[1]) : NaN; };

// ---------------- o corpo da nota: a descrição, o pedido ao Claude e a linha do tempo
const QUEM = { 'você': 'voce', voce: 'voce', claude: 'claude' };
const IC_DE = { voce: 'sparkle', claude: 'file', rotina: 'target' };
function lerCorpo(corpo) {
  let c = String(corpo || '').replace(/\r/g, '').replace(/^\s*# [^\n]*\n?/, '');
  const linha = []; let exec = null, pedido = null;
  const k = c.search(/^## Linha do tempo\s*$/m);
  if (k >= 0) {
    for (const l of c.slice(k).split('\n').slice(1)) {
      const m = /^- (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))? · ([^:]+): (.*)$/.exec(l.trim()); if (!m) continue;
      let txt = m[4]; const ex = /\s*\(execução ([\w-]+)\)\s*$/.exec(txt); if (ex) { txt = txt.slice(0, ex.index); exec = ex[1]; }
      const quem = QUEM[m[3].trim().toLowerCase()] || 'rotina';
      linha.push({ quem, ic: IC_DE[quem], txt: esc(txt).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'), quando: new Date(`${m[1]}T${m[2] || '12:00'}:00`).getTime() || Date.now(), ...(ex ? { exec: ex[1] } : {}) });
    }
    c = c.slice(0, k);
  }
  c = c.replace(/^\*\*Pedido ao Claude:\*\*\s*(.+)$/m, (_, p) => { pedido = p.trim(); return ''; });
  return { desc: c.trim(), pedido, linha, exec };
}
const textoPuro = (h) => { const d = document.createElement('div'); d.innerHTML = String(h).replace(/<b>(.*?)<\/b>/g, '**$1**'); return d.textContent.replace(/\s+/g, ' ').trim(); };
const quandoTxt = (ms) => { const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function corpoDa(t) {
  const x = A.EXTRA[t.id] || {}, partes = [];
  if (x.desc) partes.push(String(x.desc).trim());
  if (x.pedido) partes.push(`**Pedido ao Claude:** ${x.pedido}`);
  if (x.linha?.length) partes.push('## Linha do tempo\n' + x.linha.map((l) => `- ${quandoTxt(l.quando)} · ${l.quem === 'voce' ? 'você' : l.quem}: ${textoPuro(l.txt)}${l.exec ? ` (execução ${l.exec})` : ''}`).join('\n'));
  return `# ${t.txt}\n${partes.length ? '\n' + partes.join('\n\n') + '\n' : ''}`;
}

/** O que a ponte guarda de uma tarefa, a partir da tarefa da tela. */
function campos(t) {
  return {
    titulo: String(t.txt ?? '').trim(), lista: t.dominio || CAIXA, data: t.dia || null, hora: t.inicio || null, fim: t.inicio ? t.fim || null : null,
    prioridade: Number(t.prioridade) || 0, tags: [...(t.tags || [])], subtarefas: (t.sub || []).map((s) => ({ txt: s.txt, feita: !!s.feito })),
    feita: !!t.feita, skill: t.skill || null, repete: t.repete || null,
    lembrete: t.lembrete === undefined || t.lembrete === null || t.lembrete === '' ? null : Number(t.lembrete),
    descartada: !!t.descartada, ordem: typeof t.ordem === 'number' ? t.ordem : null, quando: t.quando === 'agora' ? 'agora' : 'depois',
    desc: corpoDa(t), anexos: (t.anexos || []).filter((a) => a.caminho).map((a) => a.caminho),
  };
}
/** A tarefa da ponte nos campos da tela, sem mexer em `t`: `{ t, x }` (os campos da tarefa e os do EXTRA). */
function vistaDaTarefa(t, api) {
  const v = semVazios({
    txt: api.titulo, quando: api.quando, feita: !!api.feita, dominio: api.lista && api.lista !== CAIXA ? api.lista : null,
    dia: api.data || undefined, inicio: api.hora || undefined, fim: api.hora ? api.fim || undefined : undefined, prioridade: api.prioridade || 0,
    tags: [...(api.tags || [])], sub: (api.subtarefas || []).map((s) => ({ txt: s.txt, feito: !!s.feita })), skill: api.skill || undefined,
    repete: api.repete || undefined, lembrete: api.lembrete ?? undefined, descartada: api.descartada || undefined, ordem: api.ordem ?? undefined,
    anexos: anexosDoApi(api.anexos, api.id, t.anexos), caminho: api.caminho,
  });
  const c = lerCorpo(api.desc), x0 = A.EXTRA[t.id] || {};
  const x = { desc: c.desc, pedido: c.pedido || undefined, linha: c.linha, criada: Date.parse(api.criada) || x0.criada || Date.now(), por: api.por || 'você' };
  if (c.exec) x.exec = c.exec;
  if (api.feita_em) x.feitaEm = Date.parse(api.feita_em) || x0.feitaEm;
  return { t: v, x };
}
/** A tarefa da ponte nos campos da tela (no objeto `t`, que mantém o id da tela). */
function aplicarTarefa(t, api) {
  const v = vistaDaTarefa(t, api);
  for (const k of ['dia', 'inicio', 'fim', 'skill', 'repete', 'lembrete', 'descartada', 'ordem']) delete t[k];
  Object.assign(t, v.t);
  Object.assign(A.extra(t.id), v.x);
}
function firmar(t, st) { st.base = campos(t); st.sig = json(st.base); }
const FRENTE = ['txt', 'quando', 'feita', 'dominio', 'dia', 'inicio', 'fim', 'prioridade', 'tags', 'sub', 'skill', 'repete', 'lembrete', 'descartada', 'ordem', 'anexos'];
// A foto é o que a ponte confirmou da tarefa, na forma da tela: é para lá que volta o campo de uma edição recusada.
// Ela sai sempre de uma resposta da ponte (ou do SSE), nunca da tela, que pode ter uma edição que ainda não foi.
const semArquivo = (anexos) => (anexos || []).filter((a) => a.caminho).map(({ arquivo, subindo, ...a }) => a);
const fotoDe = (t, x) => ({ t: copia(Object.fromEntries(FRENTE.filter((k) => k in t).map((k) => [k, k === 'anexos' ? semArquivo(t.anexos) : t[k]]))), x: copia({ desc: x.desc, pedido: x.pedido, linha: x.linha, feitaEm: x.feitaEm }) });
const fotoDaTarefa = (t) => fotoDe(t, A.EXTRA[t.id] || {});
const fotoDaApi = (t, api) => { const v = vistaDaTarefa(t, api); return fotoDe(v.t, { ...(A.EXTRA[t.id] || {}), ...v.x }); };
/** O campo da ponte → os da tela (`x.` é o EXTRA da tarefa). */
const NA_TELA = {
  titulo: ['txt'], lista: ['dominio'], data: ['dia'], hora: ['inicio'], fim: ['fim'], prioridade: ['prioridade'], tags: ['tags'], subtarefas: ['sub'],
  feita: ['feita', 'x.feitaEm'], skill: ['skill'], repete: ['repete'], lembrete: ['lembrete'], descartada: ['descartada'], ordem: ['ordem'],
  quando: ['quando'], desc: ['x.desc', 'x.pedido', 'x.linha'], anexos: ['anexos'],
};
/**
 * A ponte recusou a edição que mandou `enviado` (os campos `chaves`): só esses campos voltam ao que a ponte tem
 * (`foto`), e só os que ainda estão como foram mandados (um campo mudado de novo depois fica com o valor novo, que
 * ainda vai). O que mudou em outros campos enquanto ela voava fica, e sai na próxima sincronização.
 */
function desfazerCampos(t, foto, chaves, enviado) {
  const agora = campos(t), x = A.extra(t.id), voltaram = [];
  for (const k of chaves) {
    if (json(agora[k]) !== json(enviado[k])) continue;
    voltaram.push(k);
    for (const n of NA_TELA[k] || []) {
      const [alvo, chave, de] = n.startsWith('x.') ? [x, n.slice(2), foto.x] : [t, n, foto.t];
      if (chave === 'anexos') { alvo.anexos = [...copia(de.anexos || []), ...(t.anexos || []).filter((a) => a.arquivo && !a.caminho)]; continue; }
      if (chave in de) alvo[chave] = copia(de[chave]); else delete alvo[chave];
    }
  }
  return voltaram;
}

let USADOS = null; // durante a hidratação, os ids já dados (para não refazer o conjunto a cada tarefa)
function idLivre(n) {
  const usados = USADOS || new Set(loja.tarefas.map((x) => x.id));
  const id = Number.isFinite(n) && !usados.has(n) ? n : Math.max(0, ...usados) + 1;
  if (USADOS) USADOS.add(id);
  return id;
}
function tarefaDaPonte(api) {
  const t = { id: idLivre(numeroDe(api.id)) };
  aplicarTarefa(t, api);
  const st = { api: String(api.id) }; EST.set(t, st); PORAPI.set(st.api, t); firmar(t, st);
  st.foto = fotoDaTarefa(t);
  return t;
}

function criarTarefa(t) {
  if (!String(t.txt ?? '').trim()) return;
  const st = { api: null, criando: true }; EST.set(t, st);
  if (!A.EXTRA[t.id]) A.extra(t.id);
  if (t.quando === undefined) t.quando = 'depois';
  const c = campos(t), enviado = json(c);
  const { anexos, ...corpo } = c;
  escrever(ponte.post('/api/tarefas', corpo)).then(async (api) => {
    st.api = String(api.id); st.criando = false; PORAPI.set(st.api, t);
    if (json(campos(t)) === enviado) aplicarTarefa(t, api); else t.caminho = api.caminho;
    st.base = { ...c, anexos: [] }; st.sig = json(st.base); st.foto = fotoDaApi(t, api);
    if (t.anexos?.some((a) => a.arquivo)) await subirAnexosDaTarefa(t, st);
    avisar();
  }, (e) => {
    const k = loja.tarefas.indexOf(t); if (k >= 0) loja.tarefas.splice(k, 1);
    EST.delete(t); falhou(`A tarefa “${t.txt}” não foi criada`, e); avisar();
  });
}

/** O anexo novo sobe com a tarefa "em voo": nenhuma edição sai ao mesmo tempo, e a foto ganha só os anexos confirmados. */
async function subirAnexosDaTarefa(t, st) {
  st.voo = true;
  try {
    const r = await subirAnexos(`/api/tarefas/${enc(st.api)}/anexos`, t);
    if (r) {
      st.base.anexos = [...r.anexos]; st.sig = json(st.base);
      if (st.foto) st.foto.t.anexos = copia(semArquivo(anexosDoApi(r.anexos, r.id ?? st.api, t.anexos)));
    }
  } finally { st.voo = false; avisar(); }
}

function enviarTarefa(t, st, c) {
  const dif = {};
  for (const k of Object.keys(c)) if (json(c[k]) !== json(st.base[k])) dif[k] = c[k];
  if ('data' in dif || 'hora' in dif || 'fim' in dif) Object.assign(dif, { data: c.data, hora: c.hora, fim: c.fim }); // o tempo vai junto
  if (!Object.keys(dif).length) { st.sig = json(c); return; }
  // uma edição por vez (a fila é a tarefa): o que mudar enquanto esta voa sai depois, como diferença do que ela gravou
  st.voo = true;
  const enviado = json(c), foto = st.foto;
  escrever(ponte.patch(`/api/tarefas/${enc(st.api)}`, dif)).then((api) => {
    st.voo = false;
    if (json(campos(t)) === enviado) aplicarTarefa(t, api);
    st.base = { ...c, anexos: api.anexos || c.anexos }; st.sig = json(st.base); st.foto = fotoDaApi(t, api);
    avisar();
  }, (e) => {
    st.voo = false;
    // a ponte continua com `st.base`; só os campos desta edição voltam (e o que mudou enquanto ela voava ainda sai)
    if (!foto) firmar(t, st); // sem foto (não acontece: toda tarefa nasce de uma resposta), fica como está, sem reenviar
    else {
      const voltaram = desfazerCampos(t, foto, Object.keys(dif), c), agora = campos(t);
      for (const k of voltaram) st.base[k] = agora[k]; // o campo que voltou fica igual à base: não é mandado de novo
      st.sig = json(st.base);
    }
    falhou(`Não deu para salvar “${t.txt}”`, e); avisar();
  });
}

let sincAgendada = false;
function agendarSinc() { if (!pronto || sincAgendada) return; sincAgendada = true; setTimeout(() => { sincAgendada = false; sincTarefas(); }, 0); }
function sincTarefas() {
  for (const t of [...loja.tarefas]) {
    const st = EST.get(t);
    if (!st) { criarTarefa(t); continue; }
    if (st.voo || st.criando || !st.api) continue;
    if (t.anexos?.some((a) => a.arquivo && !a.caminho && !a.subindo)) { subirAnexosDaTarefa(t, st); continue; }
    const c = campos(t), sig = json(c);
    if (sig !== st.sig) enviarTarefa(t, st, c);
  }
}

const recursoTarefas = {
  carregar(lista, estado) {
    acertarHoje(estado);
    lerVisao(estado?.preferencias);
    if (!Array.isArray(lista)) return;
    PORAPI.clear();
    for (const k of Object.keys(A.EXTRA)) delete A.EXTRA[k];
    trocar(loja.tarefas, []);
    USADOS = new Set();
    for (const api of lista) loja.tarefas.push(tarefaDaPonte(api));
    USADOS = null;
  },
  aplicar({ op, id, dado }) {
    const api = String(dado?.id ?? id ?? '');
    const t = PORAPI.get(api);
    if (op === 'removeu') { if (t) { const k = loja.tarefas.indexOf(t); if (k >= 0) loja.tarefas.splice(k, 1); PORAPI.delete(api); } return; }
    if (!dado || dado.titulo === undefined) return;
    if (!t) {
      if (loja.tarefas.some((x) => EST.get(x)?.criando && String(x.txt).trim() === dado.titulo)) return; // é a que acabei de criar
      loja.tarefas.push(tarefaDaPonte(dado)); return;
    }
    const st = EST.get(t);
    if (st.voo || st.criando || json(campos(t)) !== st.sig) return; // há mudança daqui esperando: a resposta dela manda
    aplicarTarefa(t, dado); firmar(t, st); st.foto = fotoDaTarefa(t);
  },
};

// ====================================================================================================== listas (os domínios)
const daLista = (l) => ({ id: l.id, nome: l.nome, ic: l.icone || l.ic || 'list', cor: corDaPaleta(l.cor), sua: true, ordem: l.ordem ?? 0 });
const recursoListas = {
  carregar(lista) {
    if (!Array.isArray(lista)) return;
    trocar(DOMINIOS, lista.filter((l) => !l.arquivada).map(daLista));
    trocar(ARQUIVADOS, lista.filter((l) => l.arquivada).map(daLista));
    pintar();
  },
  aplicar({ dado }) {
    if (!dado?.id) return;
    const d = daLista(dado), k = DOMINIOS.findIndex((x) => x.id === d.id), j = ARQUIVADOS.findIndex((x) => x.id === d.id);
    if (dado.arquivada) { if (k >= 0) DOMINIOS.splice(k, 1); if (j >= 0) Object.assign(ARQUIVADOS[j], d); else ARQUIVADOS.push(d); }
    else if (k >= 0) Object.assign(DOMINIOS[k], d); else { if (j >= 0) ARQUIVADOS.splice(j, 1); DOMINIOS.push(d); }
    pintar();
  },
};
Object.assign(ganchosDasListas, !LIGADA ? {} : {
  criar(d) {
    escrever(ponte.post('/api/listas', { nome: d.nome, cor: nomeDaCor(d.cor), icone: d.ic })).then((l) => {
      if (l.id !== d.id) { for (const t of loja.tarefas) if (t.dominio === d.id) t.dominio = l.id; d.id = l.id; }
      Object.assign(d, daLista(l)); pintar(); avisar();
    }, (e) => { const k = DOMINIOS.indexOf(d); if (k >= 0) DOMINIOS.splice(k, 1); pintar(); falhou(`A lista ${d.nome} não foi criada`, e); avisar(); });
  },
  editar(d, antes) {
    escrever(ponte.patch(`/api/listas/${enc(d.id)}`, { nome: d.nome, cor: nomeDaCor(d.cor) })).then(
      (l) => { Object.assign(d, daLista(l)); pintar(); avisar(); },
      (e) => { Object.assign(d, antes); pintar(); falhou(`A lista ${d.nome} não mudou`, e); avisar(); });
  },
  arquivar(d, k) {
    // a página já tirou as tarefas da lista; quem as leva para a Caixa de entrada no cofre é a ponte (nada de PATCH por tarefa)
    const movidas = loja.tarefas.filter((t) => EST.get(t)?.base?.lista === d.id && !t.dominio);
    for (const t of movidas) { const st = EST.get(t); st.base.lista = CAIXA; st.sig = json(campos(t)); }
    escrever(ponte.patch(`/api/listas/${enc(d.id)}`, { arquivada: true })).catch((e) => {
      const j = ARQUIVADOS.indexOf(d); if (j >= 0) ARQUIVADOS.splice(j, 1); DOMINIOS.splice(Math.min(k, DOMINIOS.length), 0, d);
      for (const t of movidas) { t.dominio = d.id; const st = EST.get(t); st.base.lista = d.id; st.sig = json(campos(t)); }
      pintar(); falhou(`A lista ${d.nome} não foi arquivada`, e); avisar();
    });
  },
});

// ====================================================================================================== agendas
const daAgenda = (a) => ({ id: a.id, nome: a.nome, cor: corDaPaleta(a.cor), tipo: a.tipo || 'local', demo: !!a.demonstracao, visivel: a.visivel !== false, externo: a.externo_id ?? null });
const recursoAgendas = {
  carregar(lista) { if (Array.isArray(lista)) trocar(A.CALENDARIOS, lista.map(daAgenda)); },
  aplicar({ dado }) { if (!dado?.id) return; const a = daAgenda(dado), c = A.calendario(a.id); if (c) Object.assign(c, a); else A.CALENDARIOS.push(a); },
};
/** De onde é um evento desta agenda, na tela: 'google' (de lá, ou a demonstração que faz o papel dele) ou 'local'. */
const origemDaAgenda = (id) => { const c = A.calendario(id); return !c ? 'local' : c.tipo === 'google' || c.demo ? 'google' : 'local'; };
const ehDoGoogle = (id) => A.calendario(id)?.tipo === 'google';

// ====================================================================================================== eventos
const APIEV = new WeakMap(); // evento → id na ponte
const PORAPI_EV = new Map();
const ESTEV = new WeakMap(); // evento → { criando, ver, depois }
const LIXEIRA = new WeakMap(); // evento excluído → { promessa do id na lixeira }
const ACOES = new Map(); // id da ação na fila → { x, antes, tipo }
const repDoApi = (r) => (!r ? undefined : semVazios({ freq: r.freq, cada: r.cada || 1, dias: r.dias?.length ? [...r.dias] : undefined, ate: r.ate ? A.diaDe(r.ate) : undefined, vezes: r.vezes || undefined }));
const repParaApi = (r) => (!r ? null : semVazios({ freq: r.freq, cada: r.cada || 1, dias: r.freq === 'semana' && r.dias?.length ? r.dias : undefined, ate: r.ate !== undefined && r.ate !== null ? A.isoDe(r.ate) : null, vezes: r.vezes || null }));
const semTitulo = (corpo) => String(corpo || '').replace(/\r/g, '').replace(/^\s*# [^\n]*\n?/, '').trim();

function aplicarEvento(x, api) {
  const anexos = anexosDoApi(api.anexos, api.id, x.anexos);
  for (const k of ['rep', 'excecoes', 'nota', 'pendente', 'acao', 'proposto']) delete x[k];
  Object.assign(x, semVazios({
    dia: A.diaDe(api.data), ini: api.dia_todo ? null : api.ini, fim: api.dia_todo ? null : api.fim, nome: api.titulo, cal: api.agenda, dominio: api.dominio ?? null,
    origem: api.proposto ? 'lifeos' : api.origem === 'google' ? 'google' : origemDaAgenda(api.agenda), onde: api.local || '', link: api.link || '',
    pessoas: (api.pessoas || []).map((p) => ({ nome: p.nome })), desc: semTitulo(api.descricao), anexos, nota: api.nota || undefined,
    rep: repDoApi(api.rep), excecoes: api.excecoes?.length ? api.excecoes.map((d) => A.diaDe(d)) : undefined,
    proposto: api.proposto || undefined, pendente: api.pendente || undefined, acao: api.acao || undefined, diaTodo: api.dia_todo || undefined,
  }));
  delete x.com;
}
function eventoDaPonte(api) {
  const x = { id: String(api.id) };
  aplicarEvento(x, api);
  APIEV.set(x, String(api.id)); PORAPI_EV.set(String(api.id), x);
  return x;
}
/**
 * O evento que você criou na tela vai ao Google pela fila e fica "pendente" com o id daqui; o espelho recebe o do
 * Google (`g-…`) assim que o Claude cria, antes de ele confirmar a ação. Os dois são o mesmo: o cartão daqui passa a
 * responder pelo id do Google, em vez de aparecer um segundo cartão até a cópia seguinte (uso real, 30/11).
 */
function trocarId(x, id) {
  const velho = APIEV.get(x); if (velho && PORAPI_EV.get(velho) === x) PORAPI_EV.delete(velho);
  APIEV.set(x, id); PORAPI_EV.set(id, x);
}
function criadoAqui(api) {
  if (api.origem !== 'google' || api.removido) return null;
  const dia = A.diaDe(api.data), ini = api.dia_todo ? null : api.ini, fim = api.dia_todo ? null : api.fim;
  for (const { x, tipo } of ACOES.values()) {
    if (tipo !== 'criar' || !x.pendente || !A.eventos.includes(x) || String(APIEV.get(x) || '').startsWith('g-')) continue;
    if (x.nome !== api.titulo || x.dia !== dia || (x.ini ?? null) !== ini || (x.fim ?? null) !== fim) continue;
    if (x.cal && api.agenda && x.cal !== api.agenda) continue;
    return x;
  }
  return null;
}
function upsertEvento(api) {
  const id = String(api.id);
  let x = PORAPI_EV.get(id);
  if (!x && (x = criadoAqui(api))) {
    trocarId(x, id);
    const { pendente, acao } = x;
    aplicarEvento(x, api);
    if (pendente) Object.assign(x, { pendente, acao });
    return;
  }
  if (!x) { if (api.removido) return; A.eventos.push(eventoDaPonte(api)); return; }
  const st = ESTEV.get(x); if (st?.ver) return; // uma mudança daqui está em voo
  // enquanto a fila espera o Claude confirmar, o cartão continua "pendente" (o espelho pode chegar antes)
  const { pendente, acao } = x;
  aplicarEvento(x, api);
  if (pendente && acao && ACOES.get(acao)?.x === x) Object.assign(x, { pendente, acao });
}
function tirarEvento(x) { const k = A.eventos.indexOf(x); if (k >= 0) A.eventos.splice(k, 1); const id = APIEV.get(x); if (id && PORAPI_EV.get(id) === x) PORAPI_EV.delete(id); }

const corpoDoEvento = (x) => ({
  titulo: x.nome, agenda: x.cal, data: A.isoDe(x.dia), ini: x.ini, fim: x.fim ?? x.ini + 1, local: x.onde || null, link: x.link || null,
  pessoas: (x.pessoas || []).map((p) => p.nome), descricao: x.desc || '', rep: repParaApi(x.rep), dominio: x.dominio ?? null,
  anexos: (x.anexos || []).filter((a) => a.caminho).map((a) => a.caminho),
});
function diferencaEv(antes, depois) {
  const a = corpoDoEvento(antes), b = corpoDoEvento(depois), dif = {};
  for (const k of Object.keys(b)) if (json(a[k]) !== json(b[k])) dif[k] = b[k];
  if ('data' in dif || 'ini' in dif || 'fim' in dif) Object.assign(dif, { data: b.data, ini: b.ini, fim: b.fim });
  return dif;
}
/** A ação de um evento do Google entrou na fila: a tela fica "pendente" até o SSE `acoes` confirmar ou desfazer. */
function acompanhar(api, x, antes, tipo) {
  if (!api?.pendente || !api.acao) return;
  x.pendente = true; x.acao = api.acao;
  if (!ACOES.has(api.acao)) ACOES.set(api.acao, { x, antes, tipo }); // o "antes" mais antigo vence: desfazer volta ao começo
}
function aoMudarAcao(a) {
  const reg = ACOES.get(a.id); if (!reg) return;
  const { x, antes, tipo } = reg;
  if (a.estado === 'aplicada' || a.estado === 'desfeita') {
    ACOES.delete(a.id); delete x.pendente; delete x.acao;
    // criado: o cartão passa a ser o do Google; se o espelho já trouxe outro cartão com esse id, fica um só
    if (tipo === 'criar' && a.estado === 'aplicada' && a.externo_id) {
      const id = 'g-' + a.externo_id, outro = PORAPI_EV.get(id), tinha = String(APIEV.get(x) || '');
      if (outro && outro !== x) tirarEvento(outro);
      if (A.eventos.includes(x)) trocarId(x, id);
      // adotou outro evento do Google igual a este: a recarga devolve um cartão ao que ficou sem
      if (tinha.startsWith('g-') && tinha !== id) recarregarEventos();
    }
    avisar(); return;
  }
  if (a.estado !== 'falhou') return;
  ACOES.delete(a.id); delete x.pendente; delete x.acao;
  // o Google já tinha criado (o espelho trouxe e o cartão adotou): o que vale é o espelho, não "voltar como estava"
  if (tipo === 'criar' && String(APIEV.get(x) || '').startsWith('g-')) { recarregarEventos(); avisar(); return; }
  if (tipo === 'criar') tirarEvento(x);
  else { restaurar(x, antes); if (!A.eventos.includes(x)) A.eventos.push(x); }
  A.reverConflitos();
  loja.avisar('erro', { mensagem: `O Google Agenda não aceitou a mudança em “${x.nome}”${a.erro ? `: ${a.erro}` : ''}. Voltei como estava.` });
  avisar();
}

function criarEvento(x) {
  const st = { criando: true, ver: 1 }; ESTEV.set(x, st);
  const antes = copia({ ...x, anexos: [] });
  const { anexos, ...corpo } = corpoDoEvento(x);
  escrever(ponte.post('/api/agenda/eventos', corpo)).then(async (api) => {
    st.criando = false; APIEV.set(x, String(api.id)); PORAPI_EV.set(String(api.id), x);
    const mudouNoCaminho = st.depois; st.depois = false;
    if (!mudouNoCaminho) aplicarEvento(x, api);
    acompanhar(api, x, antes, 'criar');
    if (x.anexos?.some((a) => a.arquivo)) await subirAnexosEv(x);
    st.ver = 0;
    if (mudouNoCaminho) enviarMudanca(x, antes, {});
    A.reverConflitos(); avisar();
  }, (e) => { st.ver = 0; tirarEvento(x); A.reverConflitos(); falhou(`O evento “${x.nome}” não foi criado`, e); avisar(); });
}
async function subirAnexosEv(x) {
  const id = APIEV.get(x); if (!id) return;
  const r = await subirAnexos(`/api/agenda/eventos/${enc(id)}/anexos`, x);
  if (r?.pendente) acompanhar(r, x, copia({ ...x, anexos: [] }), 'mudar');
}

/** Leva à ponte a mudança de um evento (o `antes` é para desfazer). */
function enviarMudanca(x, antes, { de = null, escopo = 'todos', novo = null, tempo = false, campos: cs = {} } = {}) {
  if (x.proposta) return editarProposta(x, antes);
  const st = ESTEV.get(x) || {}; ESTEV.set(x, st);
  if (st.criando) { st.depois = true; return; }
  const id = APIEV.get(x); if (!id) return;
  let corpo;
  const serie = !!antes.rep && de !== null;
  if (serie && escopo !== 'todos' && novo) {
    // a ocorrência (no dia `de`) muda: o que difere do que ela era vai junto com o escopo
    const era = { ...antes, dia: de };
    corpo = { ...diferencaEv(era, novo), escopo, ocorrencia: A.isoDe(de) };
    // a regra da série nova a ponte desloca sozinha; só vai quando você mudou a repetição na janela
    if (escopo === 'este' || tempo || json(cs.rep ?? null) === json(antes.rep ?? null) || cs.rep === undefined) delete corpo.rep;
  } else if (serie && (tempo || cs.dia !== undefined)) {
    corpo = { ...diferencaEv(antes, x), data: A.isoDe(cs.dia ?? de), ini: x.ini, fim: x.fim, escopo: 'todos', ocorrencia: A.isoDe(de) };
    delete corpo.rep;
  } else corpo = diferencaEv(antes, x);
  if (novo && x.anexos?.some((a) => a.arquivo)) delete corpo.anexos;
  const temAnexoNovo = (novo || x).anexos?.some((a) => a.arquivo);
  if (!Object.keys(corpo).filter((k) => k !== 'escopo' && k !== 'ocorrencia').length) { if (temAnexoNovo) subirAnexosEv(novo || x); return; }
  const ver = (st.ver || 0) + 1; st.ver = ver;
  const stN = novo ? { criando: true, ver: 1 } : null; if (novo) ESTEV.set(novo, stN);
  escrever(ponte.patch(`/api/agenda/eventos/${enc(id)}`, corpo)).then(async (api) => {
    if (st.ver === ver) st.ver = 0;
    if (novo) {
      stN.criando = false; stN.ver = 0;
      if (String(api.id) !== id) { APIEV.set(novo, String(api.id)); PORAPI_EV.set(String(api.id), novo); aplicarEvento(novo, api); }
      ponte.get(`/api/agenda/eventos/${enc(id)}`).then((s) => { if (!st.ver) aplicarEvento(x, s); avisar(); }, () => {});
      if (novo.anexos?.some((a) => a.arquivo)) await subirAnexosEv(novo);
    } else {
      if (!st.ver) aplicarEvento(x, api);
      acompanhar(api, x, antes, 'mudar');
      if (temAnexoNovo) await subirAnexosEv(x);
    }
    A.reverConflitos(); avisar();
  }, (e) => {
    if (st.ver === ver) st.ver = 0;
    restaurar(x, antes); if (novo) tirarEvento(novo);
    A.reverConflitos(); falhou(`Não deu para mudar “${x.nome}”`, e); avisar();
  });
}

function removerNaPonte(x, antes, { escopo = 'todos', de = null } = {}) {
  if (x.proposta) return recusarProposta(x, antes);
  const id = APIEV.get(x); if (!id) return;
  const q = escopo !== 'todos' && de !== null ? `?escopo=${escopo}&ocorrencia=${A.isoDe(de)}` : '';
  const st = ESTEV.get(x) || {}; ESTEV.set(x, st); const ver = (st.ver || 0) + 1; st.ver = ver;
  const p = escrever(ponte.del(`/api/agenda/eventos/${enc(id)}${q}`)).then((r) => {
    if (st.ver === ver) st.ver = 0;
    if (r?.pendente) acompanhar(r, x, antes, escopo === 'todos' ? 'remover' : 'mudar');
    else if (r && r.removido === false && r.id) aplicarEvento(x, r);
    avisar();
    return r?.idLixeira || null;
  }, (e) => {
    if (st.ver === ver) st.ver = 0;
    restaurar(x, antes); if (!A.eventos.includes(x)) A.eventos.push(x);
    A.reverConflitos(); falhou(`Não deu para excluir “${x.nome}”`, e); avisar();
    return null;
  });
  if (escopo === 'todos') LIXEIRA.set(x, p);
}
function devolverNaPonte(x) {
  const p = LIXEIRA.get(x); LIXEIRA.delete(x);
  if (!p) return criarEvento(x);
  p.then((idLixeira) => {
    if (!idLixeira) return criarEvento(x); // do Google (ou a exclusão não foi): cria de novo
    escrever(ponte.post('/api/restaurar', { id: idLixeira })).then(() => ponte.get(`/api/agenda/eventos/${enc(APIEV.get(x))}`)).then((api) => {
      PORAPI_EV.set(String(api.id), x); APIEV.set(x, String(api.id)); aplicarEvento(x, api); A.reverConflitos(); avisar();
    }, (e) => { tirarEvento(x); falhou(`O evento “${x.nome}” não voltou`, e); avisar(); });
  });
}

// ---------------- a janela carregada e o que vem sob demanda (outro mês)
const JANELA = { de: null, ate: null };
const buscando = new Set();
function garantirDias(d0, d1) {
  if (!pronto || !JANELA.de) return;
  const de = A.isoDe(d0), ate = A.isoDe(d1);
  if (de >= JANELA.de && ate <= JANELA.ate) return;
  const pedidoDe = de < JANELA.de ? A.isoDe(d0 - 28) : JANELA.ate, pedidoAte = ate > JANELA.ate ? A.isoDe(d1 + 28) : JANELA.de;
  const [a, b] = pedidoDe < pedidoAte ? [pedidoDe, pedidoAte] : [pedidoAte, pedidoDe];
  const chave = a + b; if (buscando.has(chave)) return; buscando.add(chave);
  ponte.get(`/api/agenda/eventos?de=${a}&ate=${b}&expandir=false`).then((lista) => {
    for (const api of lista) upsertEvento(api);
    if (a < JANELA.de) JANELA.de = a; if (b > JANELA.ate) JANELA.ate = b;
    avisar();
  }, () => {}).finally(() => buscando.delete(chave));
}
let recarga = null;
function recarregarEventos() {
  clearTimeout(recarga);
  recarga = setTimeout(async () => {
    if (!JANELA.de) return;
    try {
      const [lista, ags] = await Promise.all([ponte.get(`/api/agenda/eventos?de=${JANELA.de}&ate=${JANELA.ate}&expandir=false`), ponte.get('/api/agendas')]);
      recursoAgendas.carregar(ags);
      const vistos = new Set(lista.map((e) => String(e.id)));
      for (const api of lista) upsertEvento(api);
      for (const [id, x] of [...PORAPI_EV]) if (!vistos.has(id) && !ESTEV.get(x)?.ver && !x.pendente && A.eventos.includes(x) && x.dia >= A.diaDe(JANELA.de) && x.dia <= A.diaDe(JANELA.ate)) tirarEvento(x);
      lerConflitos(); avisar();
    } catch { /* fica o que está */ }
  }, 300);
}
const recursoEventos = {
  carregar(lista) {
    if (!Array.isArray(lista)) return;
    PORAPI_EV.clear(); ACOES.clear();
    trocar(A.eventos, lista.map(eventoDaPonte));
    JANELA.de = A.isoDe(A.HOJE - 35); JANELA.ate = A.isoDe(A.HOJE + 70);
  },
  aplicar({ op, id, dado }) {
    const api = String(dado?.id ?? id ?? '');
    const x = PORAPI_EV.get(api);
    if (op === 'removeu' || dado?.removido === true) { if (x && !ESTEV.get(x)?.ver && !LIXEIRA.has(x)) tirarEvento(x); return; }
    if (!dado || dado.titulo === undefined) return;
    if (!x && A.eventos.some((y) => ESTEV.get(y)?.criando && y.nome === dado.titulo)) return; // é o que acabei de criar
    upsertEvento(dado);
    agendarConflitos();
  },
};

// ====================================================================================================== conflitos
const itemDoConflito = (it) => (it.tipo === 'evento' ? PORAPI_EV.get(String(it.id)) : PORAPI.get(String(it.id)));
/** O horário do item no dia `d`: [ini, fim] em horas, ou null se ele não cai mais ali (ou não tem hora). */
function faixa(it, d) {
  const o = itemDoConflito(it); if (!o) return null;
  if (it.tipo === 'evento') return A.eventos.includes(o) && A.ocorreEm(o, d) && o.ini !== null && o.ini !== undefined ? [o.ini, o.fim ?? o.ini + 1] : null;
  if (o.feita || o.descartada || o.dia !== A.isoDe(d) || !o.inicio) return null;
  const i = horaDec(o.inicio); return [i, o.fim ? horaDec(o.fim) : i + 1];
}
const hh = (h) => A.hh(h);
/** A saída que o LifeOS sugere (sem o Claude): passar o segundo para depois do primeiro, ou encurtar o primeiro. */
function sugerir(c) {
  const [p, q] = c.itens, fp = faixa(p, c.dia), fq = faixa(q, c.dia);
  if (!fp || !fq) return null;
  const [a, fa, b, fb] = fp[0] <= fq[0] ? [p, fp, q, fq] : [q, fq, p, fp];
  const nome = (it) => itemDoConflito(it)?.nome ?? itemDoConflito(it)?.txt ?? it.titulo;
  const dur = fb[1] - fb[0];
  // um respiro de 15 min entre os dois, arredondado para a meia hora (como o protótipo: a ligação depois do workshop
  // das 15:30 vai para as 16:00; o almoço que bate com o futebol das 14:00 termina às 13:45)
  const RESPIRO = 0.25;
  const depois = Math.ceil((fa[1] + RESPIRO) * 2) / 2;
  if (depois + dur <= 23) return { alvo: b, ini: depois, fim: depois + dur, texto: `Passar “${nome(b)}” para ${hh(depois)}–${hh(depois + dur)}, depois de “${nome(a)}”.` };
  const termina = fb[0] - RESPIRO;
  if (fa[0] < termina) return { alvo: a, ini: fa[0], fim: termina, texto: `Encurtar “${nome(a)}” para terminar às ${hh(termina)}.` };
  return null;
}
function marcarConflitos() {
  for (const x of A.eventos) delete x.conflito;
  for (const c of A.conflitos) {
    if (c.resolvido) continue;
    for (const it of c.itens || []) { const o = it.tipo === 'evento' ? PORAPI_EV.get(String(it.id)) : null; if (o && !o.conflito) o.conflito = c.id; }
  }
}
/** Depois de uma mudança daqui: o conflito cujos dois itens já não se sobrepõem se resolve na hora. */
function reverConflitos() {
  for (const c of A.conflitos) {
    if (c.resolvido) continue;
    const [p, q] = c.itens || [], fp = p && faixa(p, c.dia), fq = q && faixa(q, c.dia);
    if (fp && fq && fp[0] < fq[1] && fq[0] < fp[1]) continue;
    c.resolvido = true; c.manual = !c.porChat;
  }
  marcarConflitos();
}
let lendoConflitos = null, conflitosAgendados = null;
function agendarConflitos() { clearTimeout(conflitosAgendados); conflitosAgendados = setTimeout(lerConflitos, 400); }
function lerConflitos() {
  if (!pronto || escritas) return;
  const de = A.isoDe(A.HOJE - sem(A.HOJE)), ate = A.isoDe(A.HOJE + 21);
  const p = lendoConflitos = ponte.get(`/api/conflitos?de=${de}&ate=${ate}`).then((lista) => {
    if (p !== lendoConflitos || escritas) return;
    const antes = new Map(A.conflitos.map((c) => [c.id, c]));
    const novos = lista.map((c) => {
      const velho = antes.get(c.id);
      const n = { id: c.id, quando: c.quando, a: c.a, b: c.b, dia: A.diaDe(c.data), data: c.data, itens: c.itens, resolvido: false };
      n.sug = sugerir(n); n.sugestao = n.sug?.texto || 'Mover um dos dois para outro horário.';
      return velho && !velho.resolvido ? Object.assign(velho, n) : n;
    });
    const ids = new Set(novos.map((c) => c.id));
    const resolvidos = [...antes.values()].filter((c) => !ids.has(c.id)).map((c) => (c.resolvido ? c : Object.assign(c, { resolvido: true, manual: !c.porChat })));
    trocar(A.conflitos, [...novos, ...resolvidos]);
    marcarConflitos(); avisar();
  }, () => {});
}
/** "Aplicar" no chat: a sugestão muda o horário direto (tipo A, porque você aceitou). Devolve o que mudou. */
function resolverConflito(c) {
  const s = c.sug || sugerir(c); if (!s) return null;
  const o = itemDoConflito(s.alvo); if (!o) return null;
  c.porChat = true;
  const ocorrencia = s.alvo.tipo === 'evento' && o.rep ? 'este' : 'todos';
  A.darHorario(s.alvo.tipo === 'evento' ? o.id : String(o.id), c.dia, s.ini, s.fim, c.dia, ocorrencia);
  c.resolvido = true; reverConflitos(); avisar();
  return { nome: o.nome ?? o.txt, ini: s.ini, fim: s.fim };
}

// ====================================================================================================== propostas de evento (triagem)
const PROPOSTAS = new Map(); // id da proposta → evento da tela
function eventoDaProposta(p) {
  const d = p.dados || {}, ini = String(d.inicio || ''), fim = String(d.fim || '');
  const dia = A.diaDe(ini.slice(0, 10)); if (dia === null || Number.isNaN(dia)) return null;
  const hIni = horaDec(ini.slice(11, 16)) ?? 9, hFim = horaDec(fim.slice(11, 16)) ?? hIni + 1;
  const cal = A.calendario(d.agenda) ? d.agenda : (A.CALENDARIOS.find((c) => c.tipo === 'google') || A.CALENDARIOS.find((c) => c.tipo === 'local') || A.CALENDARIOS[0])?.id;
  return { id: 'prop-' + p.id, proposta: p.id, nome: String(d.titulo || 'Evento proposto'), dia, ini: hIni, fim: hFim > hIni ? hFim : hIni + 1, cal, origem: 'lifeos', onde: String(d.local || ''), link: '', pessoas: [], desc: String(d.corpo || ''), anexos: [], nota: p.motivo || undefined };
}
let propostasAgendadas = null;
function lerPropostas() {
  clearTimeout(propostasAgendadas);
  propostasAgendadas = setTimeout(() => ponte.get('/api/triagem?estado=pendente&tipo=evento').then((lista) => {
    const vistas = new Set();
    for (const p of lista) {
      vistas.add(p.id);
      if (PROPOSTAS.has(p.id)) continue;
      const x = eventoDaProposta(p); if (!x) continue;
      PROPOSTAS.set(p.id, x); A.eventos.push(x);
    }
    for (const [id, x] of [...PROPOSTAS]) if (!vistas.has(id) && x.proposta) { PROPOSTAS.delete(id); tirarEvento(x); }
    avisar();
  }, () => {}), 150);
}
function aceitarProposta(x) {
  if (x.proposta) {
    const id = x.proposta, cal = A.calendario(x.cal) ? x.cal : null;
    const ajuste = { titulo: x.nome, inicio: `${A.isoDe(x.dia)}T${hh(x.ini)}`, fim: `${A.isoDe(x.dia)}T${hh(x.fim)}`, ...(cal ? { agenda: cal } : {}) };
    delete x.proposta; x.origem = origemDaAgenda(x.cal); avisar();
    escrever(ponte.post(`/api/triagem/${enc(id)}`, { acao: 'aceitar', dados: ajuste })).then(() => { PROPOSTAS.delete(id); tirarEvento(x); recarregarEventos(); }, (e) => {
      x.proposta = id; x.origem = 'lifeos'; falhou(`A proposta “${x.nome}” não virou evento`, e); avisar();
    });
    return true;
  }
  if (!x.proposto) return false;
  const antes = copia(x); x.proposto = false; x.origem = origemDaAgenda(x.cal); avisar();
  const id = APIEV.get(x); if (!id) return true;
  escrever(ponte.patch(`/api/agenda/eventos/${enc(id)}`, { proposto: false })).then((api) => { aplicarEvento(x, api); acompanhar(api, x, antes, 'mudar'); avisar(); },
    (e) => { restaurar(x, antes); falhou(`A proposta “${x.nome}” não virou evento`, e); avisar(); });
  return true;
}
function editarProposta(x, antes) {
  const ajuste = { titulo: x.nome, inicio: `${A.isoDe(x.dia)}T${hh(x.ini)}`, fim: `${A.isoDe(x.dia)}T${hh(x.fim)}`, agenda: x.cal };
  escrever(ponte.post(`/api/triagem/${enc(x.proposta)}`, { acao: 'editar', dados: ajuste })).catch((e) => { restaurar(x, antes); falhou('A proposta não mudou', e); avisar(); });
}
function recusarProposta(x, antes) {
  const id = x.proposta; PROPOSTAS.delete(id);
  escrever(ponte.post(`/api/triagem/${enc(id)}`, { acao: 'recusar' })).catch((e) => { restaurar(x, antes); PROPOSTAS.set(id, x); if (!A.eventos.includes(x)) A.eventos.push(x); falhou('A proposta não foi recusada', e); avisar(); });
}

// ====================================================================================================== hábitos
const APIH = new WeakMap();
const VERH = new WeakMap();
function daHabito(h) {
  return semVazios({ nome: h.nome, ic: h.ic || h.icone || 'sprout', meta: h.meta || '', dominio: h.lista ?? h.dominio ?? null, repete: h.repete || 'dia', dias: h.dias?.length ? [...h.dias] : undefined,
    inicio: h.inicio || undefined, fim: h.inicio ? h.fim || undefined : undefined, semanal: !!h.semanal, pausado: !!h.pausado, nota: h.nota || undefined,
    seq: h.seq || 0, hoje: !!h.hoje, hojeNaPonte: !!h.hoje, hist: [...(h.hist || [])], numeros: h.numeros });
}
function aplicarHabito(h, api) { for (const k of ['dias', 'inicio', 'fim', 'nota']) delete h[k]; Object.assign(h, daHabito(api)); }
const habitoDaPonte = (api) => { const h = { id: 'h-' + api.id }; aplicarHabito(h, api); APIH.set(h, api.id); return h; };
const habitoPorApi = (id) => A.HABITOS.find((h) => APIH.get(h) === id);
const recursoHabitos = {
  carregar(lista) { if (Array.isArray(lista)) { trocar(A.HABITOS, lista.map(habitoDaPonte)); A.sincHabitos(); } },
  aplicar({ dado }) {
    if (!dado?.id) return;
    const h = habitoPorApi(dado.id);
    if (!h) { if (!A.HABITOS.some((x) => !APIH.get(x) && x.nome === dado.nome)) A.HABITOS.push(habitoDaPonte(dado)); }
    else if (!VERH.get(h)) aplicarHabito(h, dado);
    A.sincHabitos();
  },
};
const recursoGrade = { carregar(g) { if (Array.isArray(g) && g.length) { trocar(loja.habitos, g.map((s) => [...s])); A.sincHabitos(); } } };
function marcarHabito(h) {
  const id = APIH.get(h); if (!id) return;
  const ver = (VERH.get(h) || 0) + 1; VERH.set(h, ver);
  escrever(ponte.post(`/api/habitos/${enc(id)}/checkin`, { feito: !!h.hoje })).then((api) => {
    if (VERH.get(h) === ver) { VERH.delete(h); aplicarHabito(h, api); A.sincHabitos(); avisar(); }
  }, (e) => {
    if (VERH.get(h) === ver) VERH.delete(h);
    h.hoje = !h.hoje; A.sincHabitos(); falhou(`O check-in de ${h.nome} não foi gravado`, e); avisar();
  });
}
function criarHabito(h) {
  VERH.set(h, 1);
  escrever(ponte.post('/api/habitos', { nome: h.nome, repete: h.repete, ...(h.inicio ? { inicio: h.inicio } : {}), ...(h.dominio ? { lista: h.dominio } : {}) })).then((api) => {
    VERH.delete(h); APIH.set(h, api.id); aplicarHabito(h, api); A.sincHabitos(); avisar();
  }, (e) => { VERH.delete(h); const k = A.HABITOS.indexOf(h); if (k >= 0) A.HABITOS.splice(k, 1); falhou(`O hábito ${h.nome} não foi criado`, e); avisar(); });
}

// ====================================================================================================== foco
const tituloDaTarefa = (c) => loja.tarefas.find((t) => t.caminho === c)?.txt || String(c || 'Foco').split('/').pop().replace(/\.md$/, '');
let focoEmVoo = 0;
const recursoFoco = {
  carregar(f) {
    if (!f || !Array.isArray(f.sessoes)) return;
    trocar(A.FOCO_LOG, [...f.sessoes].reverse().map((s) => ({ tarefa: s.tarefa ? tituloDaTarefa(s.tarefa) : 'Foco', ini: s.ini, min: s.min, tipo: s.tipo, inicio: s.inicio })));
    Object.assign(A.FOCO_TOTAL, { pomos: f.total?.pomos ?? 0, minutos: f.total?.minutos ?? 0, sequencia: f.total?.sequencia ?? 0 });
  },
  aplicar({ op, dado }) {
    if (op !== 'criou' || !dado?.inicio || focoEmVoo || A.FOCO_LOG.some((s) => s.inicio === dado.inicio)) return;
    if (dado.data !== A.HOJE_ISO) return;
    A.FOCO_LOG.push({ tarefa: dado.tarefa ? tituloDaTarefa(dado.tarefa) : 'Foco', ini: dado.ini, min: dado.min, tipo: dado.tipo, inicio: dado.inicio });
    A.FOCO_TOTAL.pomos += dado.tipo === 'pomo' ? 1 : 0; A.FOCO_TOTAL.minutos += dado.min;
  },
};
function registrarFoco(s, ref) {
  focoEmVoo++;
  escrever(ponte.post('/api/foco', { min: s.min, tipo: s.tipo, tarefa: ref?.caminho || s.tarefa })).then((api) => { s.inicio = api.inicio; s.ini = api.ini; avisar(); }, (e) => {
    const k = A.FOCO_LOG.indexOf(s); if (k >= 0) A.FOCO_LOG.splice(k, 1);
    A.FOCO_TOTAL.pomos -= s.tipo === 'pomo' ? 1 : 0; A.FOCO_TOTAL.minutos -= s.min; falhou('A sessão de foco não foi registrada', e); avisar();
  }).finally(() => { focoEmVoo--; });
}

// ====================================================================================================== o espelho do Google e a última visão
let ultimoEspelho = 0;
function abriuCalendario() {
  if (!pronto || Date.now() - ultimoEspelho < 120e3) return;
  ultimoEspelho = Date.now();
  // ao abrir a tela, o Claude atualiza o espelho do Google (sem conector, a ponte só responde que não há)
  setTimeout(() => ponte.post('/api/espelho/agenda/atualizar', { motivo: 'abrir', de: A.isoDe(A.HOJE - 35), ate: A.isoDe(A.HOJE + 70) }).catch(() => {}), 1000);
}
/** A última visão do calendário também fica nas preferências da ponte: vale em outro navegador. */
function lerVisao(p) { const v = p?.['agenda-cal']; if (!['mes', 'semana', 'dia'].includes(v)) return; try { if (!localStorage.getItem('lifeos-agenda-cal')) localStorage.setItem('lifeos-agenda-cal', v); } catch { /* sem armazenamento */ } }
function guardarVisao(v) { if (pronto) ponte.put('/api/preferencias', { 'agenda-cal': v }).catch(() => {}); }

// ====================================================================================================== ligar
if (LIGADA) {
  Object.assign(G, {
    ligada: true, origemDaAgenda, ehDoGoogle,
    criarEvento, mudarEvento: enviarMudanca, removerEvento: removerNaPonte, devolverEvento: devolverNaPonte, aceitarProposta,
    reverConflitos, resolverConflito, garantirDias, abriuCalendario, guardarVisao,
    criarAgenda(c) {
      escrever(ponte.post('/api/agendas', { nome: c.nome, cor: c.cor })).then((a) => { Object.assign(c, daAgenda(a)); avisar(); },
        (e) => { const k = A.CALENDARIOS.indexOf(c); if (k >= 0) A.CALENDARIOS.splice(k, 1); falhou(`A agenda ${c.nome} não foi criada`, e); avisar(); });
    },
    editarAgenda(c, antes) {
      escrever(ponte.patch(`/api/agendas/${enc(c.id)}`, { ...(c.nome !== antes.nome ? { nome: c.nome } : {}), cor: c.cor })).then((a) => { Object.assign(c, daAgenda(a)); avisar(); },
        (e) => { Object.assign(c, antes); falhou(`A agenda ${c.nome} não mudou`, e); avisar(); });
    },
    marcarHabito, criarHabito, registrarFoco,
    /** A agenda do Google para "Mostrar no Google Agenda": a de lá, ou a de demonstração que faz o papel dela. */
    agendaDoGoogle: () => (A.CALENDARIOS.find((c) => c.tipo === 'google') || A.CALENDARIOS.find((c) => c.demo))?.id || null,
  });
  // a ordem importa: as tarefas primeiro (acertam o "hoje"), as listas e as agendas antes dos eventos
  loja.recurso('tarefas', recursoTarefas);
  loja.recurso('listas', recursoListas);
  loja.recurso('agendas', recursoAgendas);
  loja.recurso('eventos', recursoEventos);
  loja.recurso('habitos', recursoHabitos);
  loja.recurso('grade_habitos', recursoGrade);
  loja.recurso('foco', recursoFoco);
  // a fila de ações, o espelho do Google e as propostas: quem mais ouve (o e-mail, a memória) ouve também
  ponte.em('muda', (m) => {
    if (m?.recurso === 'acoes' && m.dado?.id) aoMudarAcao(m.dado);
    else if (m?.recurso === 'espelho-agenda') recarregarEventos();
    else if (m?.recurso === 'propostas' && (!m.dado || m.dado.tipo === 'evento')) lerPropostas();
    else if (m?.recurso === 'tarefas') agendarConflitos();
  });
  // os conflitos e as propostas esperam a primeira tela: não atrasam o que a casca ainda lê da ponte
  loja.hidratada().then(() => { pronto = true; setTimeout(() => { lerConflitos(); lerPropostas(); }, 700); });
  loja.em('muda', agendarSinc);
}
