// A Memória ligada à ponte: o cofre de verdade (`~/lifeos`) no lugar dos dados de exemplo.
//
// - A árvore (a fatia `notas` de `GET /api/estado`, o mesmo que `GET /api/arvore`) vira o `ARQUIVOS` de
//   `dados/memoria.js`, na forma que as páginas já usam (`{ c, props, tags, quando, … }`), sem o corpo.
// - O corpo de uma nota, as ligações, o grafo, o histórico (git log e diff), a lixeira, a caixa de entrada e as
//   propostas da triagem carregam sob demanda e ficam em `COFRE` (dados/memoria.js).
// - As escritas tipo A são otimistas: mudam o cache na hora, chamam a ponte e, se ela recusar, desfazem e avisam
//   (`loja.avisar('erro')`, que a casca mostra como toast).
// - As mudanças de fora (um editor, o Claude, um `git pull`) chegam pelo SSE (`muda` com `recurso: "nota"`): a nota
//   é lida de novo e a tela se redesenha (`muda` com `recurso: "memoria"`).
// - As gravações de uma nota saem em fila (`gravarNota`): a próxima vai com o `mtime` da resposta anterior, e o SSE
//   de uma nota com gravação em voo não a relê por cima da mudança que ainda vai sair.
// Sem a ponte, nada aqui é chamado: `COFRE.ligado` fica falso e a Memória roda com os dados de exemplo.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { ARQUIVOS, FAVORITOS, COFRE, GAVETAS, arquivo, propsDeFm, fmDeProps } from '../dados/memoria.js';

const enc = encodeURIComponent;
const nomeDe = (c) => c.split('/').pop();
const pastaDe = (c) => (c.includes('/') ? c.split('/').slice(0, -1).join('/') : '');
const RE_TAG = /(^|[\s(])#([a-zà-ú][\wà-ú-]*)/gi;
const tagsDoCorpo = (corpo) => [...String(corpo || '').matchAll(RE_TAG)].map((m) => m[2].toLowerCase());
const tituloDe = (c, fm, corpo) => (typeof fm?.titulo === 'string' && fm.titulo) || /^#\s+(.*)$/m.exec(corpo || '')?.[1]?.trim() || nomeDe(c).replace(/\.(md|csv)$/i, '');
const gavetaDoCaminho = (c) => {
  if (!c.includes('/')) return 'raiz';
  const p = c.split('/')[0];
  return COFRE.gavetaDaPasta.get(p) || (p === 'artefatos' ? 'artefatos' : GAVETAS.find((g) => g[0] !== 'notas' && g[3].includes(p))?.[0] || 'notas');
};

/** Avisa as telas que o cache da Memória mudou (a página redesenha o que depende disso). */
export function avisar(detalhe = {}) { COFRE.versao++; loja.avisar('muda', { recurso: 'memoria', ...detalhe }); }

// ------------------------------------------------------------------ a árvore
/** Uma entrada da árvore da ponte na forma do protótipo. Guarda o corpo já lido se a nota não mudou. */
function daArvore(x, velho) {
  const mudou = !velho || velho.quando !== x.quando;
  return Object.assign(velho || {}, {
    c: x.c, titulo: x.titulo, tipo: x.tipo, gaveta: x.gaveta, props: mudou || !velho.fm ? x.props : velho.props, tags: x.tags || [],
    quando: x.quando, bytes: x.bytes, linhas: x.linhas, valida: x.valida !== false, motivos: x.motivos || [], daPonte: true,
    txt: mudou ? '' : velho.txt, carregada: mudou ? false : !!velho.carregada, ...(mudou ? { fm: undefined, mtime: undefined } : {}),
  });
}
/** As notas de exemplo que outra área ainda semeia à parte (os artefatos do protótipo em `artefatos/<Título>.md`). */
const deFora = (a) => !a.daPonte && /^artefatos\/[^/]+\.md$/.test(a.c);

function trocarArvore(fatia) {
  if (!fatia || !Array.isArray(fatia.arquivos)) return false;
  const velhos = new Map(ARQUIVOS.filter((a) => a.daPonte).map((a) => [a.c, a]));
  const guardar = ARQUIVOS.filter(deFora);
  const novos = fatia.arquivos.map((x) => daArvore(x, velhos.get(x.c)));
  ARQUIVOS.splice(0, ARQUIVOS.length, ...novos, ...guardar.filter((a) => !novos.some((n) => n.c === a.c)));
  COFRE.gavetaDaPasta = new Map();
  for (const g of fatia.gavetas || []) {
    for (const p of g.pastas || []) COFRE.gavetaDaPasta.set(p.nome, g.id);
    const ag = GAVETAS.find((x) => x[0] === g.id);
    if (ag && g.id !== 'artefatos') ag[3] = [...new Set([...(g.pastas || []).map((p) => p.nome), ...(g.id === 'notas' ? ['entrada', 'ideias'] : [])])];
  }
  if (loja.estadoDaPonte) loja.estadoDaPonte.notas = { ...fatia, arquivos: ARQUIVOS };
  return true;
}
async function recarregarArvore() {
  try { if (trocarArvore(await ponte.get('/api/arvore'))) { limparDerivados(); avisar({ op: 'recarregar' }); } } catch (err) { console.warn('[memória] árvore', err); }
}
function limparDerivados() { COFRE.ligacoes.clear(); COFRE.mencoes.clear(); COFRE.grafo.clear(); }

// ------------------------------------------------------------------ uma nota (o corpo, sob demanda)
/** Põe no cache o que `GET /api/nota` (ou uma escrita) devolveu. */
export function aplicarNota(n) {
  if (!n?.caminho) return null;
  let a = arquivo(n.caminho);
  if (!a) { a = { c: n.caminho, daPonte: true, gaveta: gavetaDoCaminho(n.caminho), props: [], tags: [] }; ARQUIVOS.push(a); }
  if (typeof n.texto === 'string' && !n.fm) { // CSV e outros arquivos de texto
    Object.assign(a, { txt: n.texto, carregada: true, mtime: n.mtime, quando: Math.round(n.mtime || Date.now()), linhas: n.texto.trimEnd().split('\n').length, bytes: new Blob([n.texto]).size });
  } else {
    const corpo = n.corpo ?? a.txt ?? '';
    Object.assign(a, {
      fm: n.fm || {}, props: propsDeFm(n.fm), txt: corpo, carregada: n.corpo !== undefined || a.carregada, mtime: n.mtime, quando: Math.round(n.mtime || Date.now()),
      titulo: tituloDe(a.c, n.fm, corpo), tipo: typeof n.fm?.tipo === 'string' ? n.fm.tipo : 'nota', valida: n.validacao ? n.validacao.ok !== false : a.valida !== false,
      motivos: n.validacao?.motivos || [], donoApp: n.donoApp ?? null,
      tags: [...new Set([...(Array.isArray(n.fm?.tags) ? n.fm.tags.map((t) => String(t).replace(/^#/, '').toLowerCase()) : []), ...tagsDoCorpo(corpo)])],
      linhas: corpo.trimEnd().split('\n').length, bytes: new Blob([corpo]).size,
    });
  }
  return a;
}
const lendo = new Map();
/** Lê o corpo de uma nota (uma vez; `forcar` lê de novo). Resolve com a entrada do cache, ou null se não existe. */
export function carregarNota(c, { forcar = false } = {}) {
  const a = arquivo(c);
  if (a?.carregada && !forcar) return Promise.resolve(a);
  if (lendo.has(c)) return lendo.get(c);
  const p = ponte.get(`/api/nota?c=${enc(c)}`).then((n) => aplicarNota(n), (err) => {
    if (err?.status === 404) { tirar(c); return null; }
    throw err;
  }).finally(() => lendo.delete(c));
  lendo.set(c, p);
  return p;
}
/** Garante o corpo de várias notas (as incorporadas, os cartões do fundo) e avisa uma vez quando chegam. */
const falharam = new Set(); // quem não deu para ler não é pedido de novo a cada redesenho (só quando mudar)
export function garantir(cs) {
  const faltam = [...new Set(cs)].filter((c) => { const a = arquivo(c); return a?.daPonte && !a.carregada && !lendo.has(c) && !falharam.has(c); });
  if (!faltam.length) return;
  Promise.allSettled(faltam.map((c) => carregarNota(c).catch((err) => { falharam.add(c); throw err; }))).then(() => avisar({ op: 'lida' }));
}
function tirar(c) {
  const k = ARQUIVOS.findIndex((a) => a.c === c);
  if (k >= 0) { ARQUIVOS.splice(k, 1); return true; }
  return false;
}

/** O texto do arquivo inteiro (frontmatter em YAML + corpo), para o modo Edição. */
export const lerFonte = (c) => ponte.get(`/api/nota/fonte?c=${enc(c)}`);
/** Grava o texto editado. A ponte lê o frontmatter e valida; devolve a nota gravada (já no cache). */
export async function gravarFonte(c, texto, { mtime, mesmoAssim } = {}) {
  const n = await ponte.put(`/api/nota/fonte?c=${enc(c)}`, { texto, ...(mtime !== undefined ? { mtime } : {}), ...(mesmoAssim ? { mesmoAssim: true } : {}) });
  const a = aplicarNota(n); limparDerivados(); avisar({ op: 'gravou', id: c });
  return { nota: n, a };
}

/**
 * Escrita otimista: `fazer()` muda o cache, a tela se redesenha, a ponte é chamada; se ela recusar, `desfazer()` e o
 * aviso de erro. Resolve com o que a ponte devolveu (ou `null` se recusou).
 */
export function otimista(fazer, desfazer, chamar, erro) {
  fazer(); avisar({ op: 'otimista' });
  return Promise.resolve().then(chamar).catch((err) => {
    try { desfazer(); } catch (e) { console.error('[memória] desfazer', e); }
    avisar({ op: 'desfeito' });
    loja.avisar('erro', { mensagem: `${erro}: ${err?.message || 'a ponte recusou.'}`, erro: err });
    return null;
  });
}
const copia = (a) => ({ props: JSON.parse(JSON.stringify(a.props || [])), txt: a.txt, quando: a.quando, autor: a.autor, msg: a.msg, via: a.via, exec: a.exec });

/**
 * As gravações de uma nota saem em fila, uma por vez: a próxima vai com o `mtime` que a anterior trouxe (com o antigo,
 * a ponte recusaria com "a nota mudou fora do app"). Enquanto uma voa, as mudanças que chegam juntam numa só, que sai
 * com o texto da tela quando chegar a vez dela. Por nota (o objeto do cache): `{ proxima, sse, nossos }`.
 */
const GRAVANDO = new WeakMap();
const gravando = (c) => { const a = arquivo(c); return !!a && GRAVANDO.has(a); };

/**
 * Grava as propriedades e o corpo de uma nota já carregada (`PUT /api/nota`). `antes` é a cópia de antes da mudança
 * (o "desfazer"); a mudança já foi feita no cache por quem chama. Se a ponte recusar, a nota volta ao que a ponte tem
 * (o `antes` da primeira mudança que ainda não foi gravada), e as mudanças que esperavam na fila voltam junto, porque
 * foram feitas em cima da recusada.
 */
export function gravarNota(a, antes, opcoes = {}) {
  const g = GRAVANDO.get(a);
  if (g) {
    avisar({ op: 'otimista' });
    const p = g.proxima || (g.proxima = { opcoes: {}, esperam: [] });
    p.opcoes = { ...p.opcoes, ...opcoes, mesmoAssim: !!(p.opcoes.mesmoAssim || opcoes.mesmoAssim) };
    return new Promise((ok) => p.esperam.push(ok));
  }
  return gravarAgora(a, antes, opcoes, { sse: [], nossos: [] });
}
function gravarAgora(a, antes, { erro = 'A mudança não foi gravada', mesmoAssim = false } = {}, vistos) {
  const g = { proxima: null, ...vistos };
  GRAVANDO.set(a, g);
  let enviado = null;
  return otimista(() => {}, () => Object.assign(a, antes), async () => {
    enviado = copia(a);
    const n = await ponte.put(`/api/nota?c=${enc(a.c)}`, { fm: fmDeProps(a.props, a.fm || {}), corpo: a.txt ?? '', ...(a.mtime !== undefined ? { mtime: a.mtime } : {}), ...(mesmoAssim ? { mesmoAssim: true } : {}) });
    g.nossos.push(n.mtime);
    // com outra mudança esperando, a tela fica como está (a resposta é a versão de antes dela); só o mtime é o novo
    if (g.proxima) { a.mtime = n.mtime; avisar({ op: 'gravou', id: a.c }); } else { aplicarNota(n); COFRE.ligacoes.delete(a.c); avisar({ op: 'gravou', id: a.c }); }
    return n;
  }, erro).then((n) => {
    const prox = g.proxima;
    GRAVANDO.delete(a);
    if (prox && n) {
      gravarAgora(a, enviado, prox.opcoes, { sse: g.sse, nossos: g.nossos }).then((m) => prox.esperam.forEach((ok) => ok(m)));
      return n;
    }
    prox?.esperam.forEach((ok) => ok(null));
    // um SSE que não era de uma gravação daqui chegou enquanto a fila andava: a nota mudou fora, lê de novo
    if (g.sse.some((m) => !g.nossos.some((x) => Math.abs(x - m) < 1))) agendarLeitura(a.c);
    return n;
  });
}
/** Muda uma nota que talvez ainda não esteja carregada: lê, aplica `mudar(a)` e grava (otimista depois da leitura). */
export async function mudarNota(c, mudar, opcoes) {
  const a = await carregarNota(c);
  if (!a) { loja.avisar('erro', { mensagem: 'Essa nota não existe mais.' }); return null; }
  const antes = copia(a);
  if (mudar(a) === false) return null;
  return gravarNota(a, antes, opcoes);
}
export { copia as copiaDaNota };

// ------------------------------------------------------------------ criar, mover, renomear, pastas, excluir, restaurar
/** Nova nota: `{ pasta, nome }` (a ponte faz o nome do arquivo e as propriedades) ou `{ caminho, fm, corpo }`. */
export async function criarNota(pedido) {
  const n = await ponte.post('/api/nota', pedido);
  const a = aplicarNota(n); avisar({ op: 'criou', id: n.caminho });
  return a;
}
export async function criarPasta(pai, nome) {
  const r = await ponte.post('/api/pasta', { pai, nome });
  await carregarNota(r.claude, { forcar: true }).catch(() => {});
  avisar({ op: 'criou', id: r.caminho });
  return r;
}

/** Os caminhos do cache que mudam quando `de` vira `para` (a nota, ou tudo dentro da pasta). */
const pares = (de, para) => ARQUIVOS.filter((a) => a.c === de || a.c.startsWith(de + '/')).map((a) => [a, a.c, para + a.c.slice(de.length)]);
/**
 * Move (ou renomeia) uma nota ou pasta. Otimista: os caminhos mudam na hora; a ponte reescreve as ligações das outras
 * notas e quem foi reescrito é lido de novo. `aoDesfazer` roda se a ponte recusar (a tela volta ao caminho antigo).
 */
export function mover(de, para, { nome = null, aoDesfazer } = {}) {
  const ps = pares(de, para);
  const favs = [...FAVORITOS];
  return otimista(
    () => { for (const [a, , novo] of ps) a.c = novo; for (const f of favs) if (f === de || f.startsWith(de + '/')) { FAVORITOS.delete(f); FAVORITOS.add(para + f.slice(de.length)); } },
    () => { for (const [a, velho] of ps) a.c = velho; FAVORITOS.clear(); favs.forEach((f) => FAVORITOS.add(f)); aoDesfazer?.(); },
    async () => {
      const r = nome !== null ? await ponte.post('/api/renomear', { c: de, nome }) : await ponte.post('/api/mover', { de, para });
      limparDerivados();
      for (const c of r.reescritas || []) { const x = arquivo(c); if (x) x.carregada = false; }
      if (r.nota) aplicarNota(r.nota);
      avisar({ op: 'moveu', id: r.para });
      return r;
    },
    nome !== null ? 'Não deu para renomear' : 'Não deu para mover',
  );
}

/** Manda para a lixeira. Otimista: some na hora; se a ponte recusar, volta. Resolve com o item da lixeira. */
export function excluir(c, { aoDesfazer } = {}) {
  const tirados = ARQUIVOS.filter((a) => a.c === c || a.c.startsWith(c + '/'));
  const favs = [...FAVORITOS];
  return otimista(
    () => { for (const a of tirados) ARQUIVOS.splice(ARQUIVOS.indexOf(a), 1); for (const f of favs) if (f === c || f.startsWith(c + '/')) FAVORITOS.delete(f); },
    () => { for (const a of tirados) if (!arquivo(a.c)) ARQUIVOS.push(a); FAVORITOS.clear(); favs.forEach((f) => FAVORITOS.add(f)); aoDesfazer?.(); },
    async () => {
      const r = await ponte.post('/api/excluir', { c });
      if (r.item && !COFRE.lixeira.some((x) => x.id === r.item.id)) COFRE.lixeira.unshift(r.item);
      limparDerivados(); avisar({ op: 'excluiu', id: c });
      return r;
    },
    'Não deu para excluir',
  );
}
export async function restaurar(id) {
  const r = await ponte.post('/api/restaurar', { id });
  COFRE.lixeira = COFRE.lixeira.filter((x) => x.id !== id);
  // uma nota volta na hora; uma pasta inteira, com a árvore lida de novo (o SSE também traz cada arquivo)
  if (r.nota) { aplicarNota(r.nota); limparDerivados(); avisar({ op: 'restaurou', id: r.caminho }); } else await recarregarArvore();
  return r;
}
export async function lerLixeira() {
  try { COFRE.lixeira = await ponte.get('/api/lixeira'); avisar({ op: 'lixeira' }); } catch (err) { console.warn('[memória] lixeira', err); }
}

export function favoritar(c, sim) {
  return otimista(() => { if (sim) FAVORITOS.add(c); else FAVORITOS.delete(c); }, () => { if (sim) FAVORITOS.delete(c); else FAVORITOS.add(c); },
    () => ponte.post('/api/favoritos', { c, favorito: sim }), sim ? 'Não deu para pôr nos favoritos' : 'Não deu para tirar dos favoritos');
}

// ------------------------------------------------------------------ o índice: ligações, menções, busca, grafo
const pedindo = new Map();
const umaVez = (chave, f) => { if (pedindo.has(chave)) return pedindo.get(chave); const p = f().finally(() => pedindo.delete(chave)); pedindo.set(chave, p); return p; };

export function carregarLigacoes(c) {
  if (COFRE.ligacoes.has(c)) return Promise.resolve(COFRE.ligacoes.get(c));
  return umaVez('lig:' + c, async () => {
    try { const r = await ponte.get(`/api/ligacoes?c=${enc(c)}`); COFRE.ligacoes.set(c, r); avisar({ op: 'ligacoes', id: c }); return r; }
    catch (err) { if (err?.status === 404) { COFRE.ligacoes.set(c, { caminho: c, saidas: [], entradas: [], quebradas: [] }); return null; } throw err; }
  });
}
/** Menções não ligadas: onde um apelido (`aliases`) da nota aparece sem `[[ ]]`, pela busca da ponte. */
export function carregarMencoes(c) {
  if (COFRE.mencoes.has(c)) return Promise.resolve(COFRE.mencoes.get(c));
  const a = arquivo(c), nomes = (a?.props?.find((p) => p.k === 'aliases')?.v || []).map(String).filter((s) => s.length > 2);
  if (!nomes.length) { COFRE.mencoes.set(c, []); return Promise.resolve([]); }
  return umaVez('men:' + c, async () => {
    const lig = await carregarLigacoes(c).catch(() => null), ja = new Set([c, ...(lig?.entradas || []).map((x) => x.c)]), out = [];
    for (const nome of nomes) {
      const r = await ponte.get(`/api/busca?q=${enc(nome)}&limite=20`).catch(() => null);
      for (const x of r?.resultados || []) {
        if (ja.has(x.caminho) || !x.caminho.endsWith('.md') || out.some((m) => m.c === x.caminho)) continue;
        const linha = (x.linhas || []).find((l) => !l.includes('[['));
        if (linha) out.push({ c: x.caminho, linha, nome });
      }
    }
    COFRE.mencoes.set(c, out); avisar({ op: 'mencoes', id: c });
    return out;
  });
}
/**
 * A busca do painel Buscar (texto, `tag:`, `path:`) e da tela inicial, com o filtro de domínio. Volta as notas em
 * `resultados` e os registros dos apps plugin em `apps` (onda 5.2), já na forma da tela (`registrosDosApps`).
 */
export function buscar(q, { limite = 50, dominio = null } = {}) {
  return ponte.get(`/api/busca?q=${enc(q)}&limite=${limite}${dominio ? `&dominio=${enc(dominio)}` : ''}`)
    .then((r) => ({ ...r, apps: registrosDosApps(r) }));
}
/**
 * Os registros dos apps de uma resposta de `GET /api/busca`: `{ app, nome, id, titulo, trecho, href }`, com o link
 * para a tela do app (`#/apps/<slug>?id=<id>`). Uma ponte antiga (sem `apps`) dá lista vazia.
 */
export function registrosDosApps(r) {
  const lista = Array.isArray(r?.apps) ? r.apps : Array.isArray(r?.apps?.resultados) ? r.apps.resultados : [];
  return lista.filter((x) => x && typeof x.rota === 'string' && /^apps\/[a-z0-9-]+\?/.test(x.rota))
    .map((x) => ({ app: x.app, nome: x.appNome || x.app, id: String(x.id ?? ''), titulo: String(x.titulo ?? ''), trecho: String(x.trecho ?? ''), href: '#/' + x.rota }));
}
export function carregarGrafo(estrutura = true) {
  const k = estrutura ? '1' : '0';
  if (COFRE.grafo.has(k)) return Promise.resolve(COFRE.grafo.get(k));
  return umaVez('grafo:' + k, async () => { const r = await ponte.get(`/api/grafo?estrutura=${k}`); COFRE.grafo.set(k, r); avisar({ op: 'grafo' }); return r; });
}

// ------------------------------------------------------------------ o histórico (git log e git show do cofre)
const QUEM = { 'você': 'v', Claude: 'c' };
function doGit(k) {
  const voce = k.assunto.startsWith('você:');
  return {
    h: k.hash.slice(0, 7), hash: k.hash, quando: Date.parse(k.quando) || Date.now(), autor: k.execucao ? 'c' : QUEM[k.autor] || (voce ? 'v' : 'l'), nome: k.autor,
    via: k.execucao ? k.assunto.split(' · execução')[0] : '', exec: k.execucao || undefined, msg: voce ? k.assunto.slice(5).trim() : k.assunto,
    arqs: (k.arquivos || []).map((c) => ({ c, d: null, mais: null, menos: null })),
  };
}
export function carregarHistorico(c = '') {
  if (COFRE.historico.has(c)) return Promise.resolve(COFRE.historico.get(c));
  return umaVez('hist:' + c, async () => {
    const r = await ponte.get(`/api/historico?limite=200${c ? `&c=${enc(c)}` : ''}`);
    COFRE.historico.set(c, r.map(doGit)); avisar({ op: 'historico' });
    return COFRE.historico.get(c);
  });
}
/** O diff de um commit, por arquivo: `[{ c, d: [' contexto', '+entrou', '-saiu'], mais, menos }]`. */
export function lerDiff(diff, max = 160) {
  const out = [];
  let atual = null;
  for (const l of String(diff || '').split('\n')) {
    const m = /^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/.exec(l);
    if (m) { atual = { c: m[2], d: [], mais: 0, menos: 0 }; out.push(atual); continue; }
    if (!atual || /^(index |--- |\+\+\+ |new file|deleted file|similarity|rename |old mode|new mode|Binary)/.test(l)) continue;
    if (l.startsWith('@@')) { if (atual.d.length) atual.d.push(' …'); continue; }
    if (l[0] === '+') atual.mais++; else if (l[0] === '-') atual.menos++;
    if ((l[0] === '+' || l[0] === '-' || l[0] === ' ') && atual.d.length < max) atual.d.push(l);
  }
  return out;
}
export function carregarDiff(hash) {
  if (COFRE.diffs.has(hash)) return Promise.resolve(COFRE.diffs.get(hash));
  return umaVez('diff:' + hash, async () => { const r = await ponte.get(`/api/historico/${enc(hash)}`); COFRE.diffs.set(hash, lerDiff(r.diff)); avisar({ op: 'diff' }); return COFRE.diffs.get(hash); });
}

// ------------------------------------------------------------------ caixa de entrada e triagem
export async function lerEntrada() {
  try { COFRE.entrada = await ponte.get('/api/entrada'); avisar({ op: 'entrada' }); } catch (err) { console.warn('[memória] caixa de entrada', err); }
}
export async function lerPropostas() {
  try { COFRE.propostas = await ponte.get('/api/triagem'); avisar({ op: 'propostas' }); } catch (err) { console.warn('[memória] triagem', err); }
}
/** Captura (POST /api/captura): a nota nasce em `entrada/` e aparece na hora em "Esperando destino". */
export async function criarCaptura(texto, origem = 'outro') {
  const n = await ponte.post('/api/captura', { texto, origem });
  const a = aplicarNota(n); avisar({ op: 'criou', id: n.caminho }); lerEntrada();
  return a;
}
const idDaCaptura = (c) => nomeDe(c).replace(/\.md$/i, '');
/** Aplica um destino a uma captura (tipo A). Otimista: ela sai de "Esperando destino" na hora. */
export function triarCaptura(c, destino, alvo, rotulo) {
  const a = arquivo(c), antes = a ? copia(a) : null;
  const pos = (k, v, t) => { const p = a.props.find((x) => x.k === k); if (p) p.v = v; else a.props.push({ k, t, v }); };
  return otimista(
    () => { if (a) { pos('triada', true, 'caixa'); pos('destino', rotulo || destino, 'texto'); a.foi = rotulo || destino; a.triadaEm = Date.now(); } },
    () => { if (a && antes) Object.assign(a, antes); delete a?.foi; },
    async () => {
      const r = await ponte.post(`/api/entrada/${enc(idDaCaptura(c))}/destino`, { destino, alvo: alvo || null });
      if (r?.captura) aplicarNota(r.captura);
      for (const x of [r?.criada, r?.alvo]) if (x) await carregarNota(x, { forcar: true }).catch(() => {});
      lerEntrada();
      return r;
    },
    'A captura não foi triada',
  );
}
/** Resolve uma proposta da triagem: `aceitar` (com o ajuste em `dados`), `recusar` ou `editar`. */
export function resolverProposta(id, acao, dados) {
  const p = COFRE.propostas.find((x) => x.id === id), antes = p ? { ...p } : null;
  return otimista(
    () => { if (p && acao !== 'editar') { p.estado = acao === 'aceitar' ? 'aceita' : 'recusada'; p.resolvida = Date.now(); } },
    () => { if (p && antes) Object.assign(p, antes); },
    async () => {
      const r = await ponte.post(`/api/triagem/${enc(id)}`, { acao, ...(dados ? { dados } : {}) });
      if (p && r) Object.assign(p, r);
      const res = r?.resultado || {};
      for (const c of [res.em, res.criada, res.fica, res.captura]) if (typeof c === 'string') await carregarNota(c, { forcar: true }).catch(() => {});
      if (res.sai) tirar(res.sai);
      limparDerivados(); avisar({ op: 'proposta', id });
      return r;
    },
    acao === 'recusar' ? 'Não deu para dispensar' : 'A proposta não foi aplicada',
  );
}

// ------------------------------------------------------------------ o que chega da ponte (estado e SSE)
// lê de novo, em lote, as notas que mudaram (por aqui ou de fora); `removeu` sai do cache na hora
const fila = new Set();
let filaT = 0;
function agendarLeitura(c) {
  fila.add(c);
  clearTimeout(filaT);
  filaT = setTimeout(async () => {
    const cs = [...fila]; fila.clear();
    let entrada = false;
    await Promise.allSettled(cs.map(async (x) => {
      if (x.startsWith('entrada/')) entrada = true;
      const a = arquivo(x);
      if (a && !a.daPonte) return;
      if (gravando(x)) return; // a gravação em voo manda (e lê de novo no fim, se a nota mudou fora)
      await carregarNota(x, { forcar: true }).catch((err) => console.warn('[memória] ler', x, err));
    }));
    limparDerivados();
    if (entrada) lerEntrada();
    avisar({ op: 'chegou', ids: cs });
  }, 120);
}
/** Uma nota do índice: `.md` ou `.csv`, fora das pastas ocultas (o mesmo critério de `ehNota` da ponte). */
const ehDoCofre = (c) => typeof c === 'string' && /\.(md|csv)$/i.test(c) && !c.split('/').some((s) => s.startsWith('.') || s === 'node_modules');

function ligar(fatia) {
  COFRE.ligado = true;
  trocarArvore(fatia);
  COFRE.versao++;
  lerLixeira(); lerEntrada(); lerPropostas();
}
// O cofre acabou de ser instalado (ou trocado) e o índice ainda está sendo feito: a árvore vem vazia ou pela metade.
// Lê de novo, com intervalo crescente, até duas leituras seguidas darem o mesmo total; aí a Memória passa ao cofre.
let esperando = 0;
function esperarIndice(tentativa = 0, ultimo = -1) {
  clearTimeout(esperando);
  if (tentativa > 12) return;
  esperando = setTimeout(async () => {
    let f = null;
    try { f = await ponte.get('/api/arvore'); } catch { /* a ponte ainda subindo */ }
    const n = f?.total || 0;
    if (n > 0 && n === ultimo) {
      const novo = !COFRE.ligado;
      if (novo) ligar(f); else { trocarArvore(f); limparDerivados(); }
      avisar({ op: novo ? 'ligou' : 'recarregar' });
      return;
    }
    esperarIndice(tentativa + 1, n);
  }, Math.min(8000, 600 * 2 ** Math.min(tentativa, 4)));
}

loja.recurso('notas', {
  carregar(fatia) {
    // sem nota nenhuma: o cofre ainda não foi instalado, ou o índice está sendo feito (fica o exemplo até ele chegar)
    if (!fatia || !Array.isArray(fatia.arquivos) || !fatia.total) { if (ponte.ligada) esperarIndice(); return; }
    ligar(fatia);
  },
  aplicar({ op }) { if (op === 'recarregar') { if (COFRE.ligado) recarregarArvore(); esperarIndice(); } },
});
loja.recurso('nota', {
  lote: true,
  aplicar({ op, id, dado }) {
    if (op === 'recarregar') { esperarIndice(); return; } // o cofre foi (re)instalado: o índice é refeito
    if (!COFRE.ligado || !ehDoCofre(id)) return;
    falharam.delete(id);
    if (op === 'removeu') {
      if (tirar(id)) { limparDerivados(); avisar({ op: 'removeu', id }); }
      if (id.startsWith('entrada/')) lerEntrada();
      return;
    }
    const a = arquivo(id);
    // com uma gravação daqui em voo, o SSE (o dela, que chega antes da resposta) não relê a nota por cima da mudança
    // que ainda vai sair; no fim da fila, um mtime que não foi de nenhuma gravação daqui faz a leitura
    const g = a && GRAVANDO.get(a);
    if (g) { if (dado?.mtime !== undefined) g.sse.push(dado.mtime); else g.sse.push(NaN); if (dado?.deFora) a.mudouFora = Date.now(); return; }
    // a escrita que esta tela acabou de fazer volta pelo SSE com o mesmo mtime: nada a ler
    if (a && dado?.mtime !== undefined && a.mtime !== undefined && Math.abs(a.mtime - dado.mtime) < 1) return;
    if (a && dado?.deFora) a.mudouFora = Date.now();
    agendarLeitura(id);
  },
});
loja.recurso('favoritos', {
  carregar(lista) { if (!Array.isArray(lista) || !COFRE.ligado) return; FAVORITOS.clear(); lista.forEach((c) => FAVORITOS.add(c)); },
  aplicar({ dado }) { if (!Array.isArray(dado)) return; FAVORITOS.clear(); dado.forEach((c) => FAVORITOS.add(c)); COFRE.versao++; },
});
loja.recurso('lixeira', { aplicar() { if (COFRE.ligado) lerLixeira(); } });
loja.recurso('propostas', {
  aplicar({ id, dado }) {
    if (!COFRE.ligado) return;
    if (dado?.id) { const k = COFRE.propostas.findIndex((p) => p.id === dado.id); if (k >= 0) COFRE.propostas[k] = dado; else COFRE.propostas.unshift(dado); }
    else if (id) lerPropostas();
    if (dado?.tipo === 'destino') lerEntrada();
    COFRE.versao++;
  },
});
loja.recurso('historico', {
  aplicar({ dado }) {
    if (!COFRE.ligado || !dado?.hash) return;
    const k = doGit(dado);
    for (const [c, lista] of COFRE.historico) if (!c || k.arqs.some((x) => x.c === c || x.c.startsWith(c + '/'))) if (!lista.some((x) => x.hash === k.hash)) lista.unshift({ ...k, novo: true });
    COFRE.versao++;
    if (k.autor === 'c') loja.avisar('muda', { recurso: 'memoria', op: 'claude', commit: k });
  },
});

export const ligado = () => COFRE.ligado;
export { pastaDe };
