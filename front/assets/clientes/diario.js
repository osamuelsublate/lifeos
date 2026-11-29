// O cliente do Diário: liga `dados/diario.js` à ponte.
//
// - Lê: a fatia `diario` de `GET /api/estado` (os últimos 60 dias, leves), o histórico inteiro sob demanda
//   (`GET /api/diario?de=`) e o dia inteiro sob demanda (`GET /api/diario/:data`: o texto da Reflexão e as Anotações).
// - Escreve (tipo A): `PUT /api/diario/:data` com `{ texto }` ou `{ humor }`. A ponte troca só a seção Reflexão e o
//   humor do arquivo `diario/AAAA-MM-DD.md`; o resto da nota (o resumo do Claude, O dia, as Anotações) fica como está, e
//   uma linha `## …` da pessoa é escapada (não vira seção). O Claude nunca chama esta rota.
// - Fica fresco: o SSE `muda` do recurso `diario` (o que a própria ponte gravou) e o do recurso `nota` com `deFora`
//   (o arquivo mudou fora do app: no editor, pelo git, pela skill `/diario`).
// - Sem a ponte: as mesmas funções caem nos dados de exemplo (`dados/cofre.js`), como no protótipo.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import * as D from '../dados/diario.js';
import { responderHoje, salvarReflexao, marcarNoDia } from '../dados/cofre.js';

export const LIGADA = ponte.ligada;
const RE_NOTA = /^diario\/(\d{4}-\d{2}-\d{2})\.md$/;
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** O que está na folha e ainda não foi confirmado pela ponte: o SSE não passa por cima do que a pessoa digita. */
const PENDENTE = { texto: null };

/** Um dia leve da ponte na forma das entradas do protótipo (o que a lista, a busca e a Memória leem). */
function paraEntrada(d) {
  const titulo = d.titulo && d.titulo !== 'Hoje' ? d.titulo : maiuscula(D.dataLonga(d.data));
  return { data: d.data, caminho: d.caminho, humor: d.humor, sono: d.sono, treinou: d.treinou, titulo, resumo: d.resumo || '', temas: d.temas || [],
    qa: [{ p: d.pergunta || D.PERGUNTA, r: d.trecho || '' }], trecho: d.trecho || '', ligacoes: [], palavras: d.palavras || 0, exec: d.exec || null };
}
/** Refaz `entradas` (os dias com texto, sem hoje, do mais novo para o mais antigo) a partir de `DIAS`. */
function refazerEntradas() {
  const lista = [...D.DIAS.values()].filter((d) => d.respondido && d.data < D.HOJE && (d.trecho || d.palavras)).sort((a, b) => b.data.localeCompare(a.data)).map(paraEntrada);
  D.trocarEntradas(lista);
}
function leve(d) { const { texto: _t, perguntas: _p, qa: _q, anotacoes: _a, corpo: _c, fm: _f, ...r } = d; return r; }
/** Um dia que veio da ponte (leve ou inteiro) entra no cache. */
function aplicarDia(d) {
  if (!d?.data) return;
  if (d.existe === false) D.DIAS.delete(d.data); else D.DIAS.set(d.data, leve(d));
  if (typeof d.texto === 'string') D.COMPLETOS.set(d.data, d);
  else if (D.COMPLETOS.has(d.data) && D.COMPLETOS.get(d.data).trecho !== d.trecho) D.COMPLETOS.delete(d.data); // mudou: o texto inteiro vem de novo quando abrir
  if (d.data === D.HOJE) sincronizarHoje();
}
/** `diarioHoje` (o que a folha e o widget do Início mostram) a partir do cache, sem pisar no que está sendo digitado. */
function sincronizarHoje() {
  const d = D.DIAS.get(D.HOJE), c = D.COMPLETOS.get(D.HOJE);
  D.diarioHoje.humor = d?.humor ?? null;
  if (PENDENTE.texto === null && c) D.diarioHoje.respostas[0] = c.texto || '';
  D.diarioHoje.salvo = !!(d?.respondido && (c ? c.texto : d.trecho));
}
/**
 * O relógio da ponte: `GET /api/estado` traz o `agora` dela. A data de hoje é a dela, no fuso dela (nos testes a ponte
 * roda num dia fixo; e é ela que recusa gravar num dia que "ainda não chegou").
 */
let DESVIO = 0;
export function hojeDaPonte(deslocamentoEmDias = 0) {
  if (!LIGADA) return loja.hoje(deslocamentoEmDias);
  const quando = new Date(Date.now() + DESVIO + deslocamentoEmDias * 864e5);
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: loja.estadoDaPonte?.fuso || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(quando); }
  catch { return loja.hoje(deslocamentoEmDias); }
}
/** O "agora" da ponte, em ms. */
export const agoraDaPonte = () => Date.now() + DESVIO;
const avisar = (id) => loja.avisar('muda', { recurso: 'diario', id, op: 'mudou' });

if (LIGADA) {
  loja.recurso('diario', {
    lote: true,
    carregar(fatia, estado) {
      if (typeof estado?.agora === 'number') DESVIO = estado.agora - Date.now();
      D.definirHoje(hojeDaPonte());
      if (Array.isArray(fatia)) for (const d of fatia) aplicarDia(d);
      refazerEntradas(); sincronizarHoje();
      // o texto inteiro de hoje (a fatia só traz o começo): a folha e o widget mostram o que já está escrito
      carregarDia(D.HOJE).then(() => avisar(D.HOJE), () => {});
    },
    aplicar({ op, id, dado }) {
      if (op === 'recarregar') { carregarHistorico(true).then(() => avisar(), () => {}); return; }
      if (op === 'removeu') { D.DIAS.delete(String(id)); D.COMPLETOS.delete(String(id)); }
      else if (dado) aplicarDia({ ...dado, data: dado.data || String(id) });
      refazerEntradas();
    },
  });
  // o arquivo mudou fora do app (o editor, o git, a skill /diario): relê aquele dia
  ponte.em('muda', (m) => {
    const x = m?.recurso === 'nota' && typeof m.id === 'string' && m.dado?.deFora ? RE_NOTA.exec(m.id) : null;
    if (!x) return;
    D.COMPLETOS.delete(x[1]);
    carregarDia(x[1], true).then(() => { refazerEntradas(); avisar(x[1]); }, () => {});
  });
}

// ------------------------------------------------------------------ leitura sob demanda
let historico = null;
/** O histórico inteiro (todos os dias do cofre, leves). Uma vez por visita; `de novo` busca outra vez. */
export function carregarHistorico(deNovo = false) {
  if (!LIGADA) return Promise.resolve();
  if (historico && !deNovo) return historico;
  historico = ponte.get(`/api/diario?de=1900-01-01&ate=${D.HOJE}`).then((lista) => {
    for (const d of lista) if (!D.DIAS.has(d.data) || D.DIAS.get(d.data).trecho !== d.trecho || D.DIAS.get(d.data).humor !== d.humor) aplicarDia(d);
    refazerEntradas();
  }, (e) => { historico = null; throw e; });
  return historico;
}
const EM_CURSO = new Map();
/** O dia inteiro (texto e anotações). Resolve com o dia (`existe: false` quando não há arquivo). */
export function carregarDia(data, deNovo = false) {
  if (!LIGADA) return Promise.resolve(null);
  if (!deNovo && D.COMPLETOS.has(data)) return Promise.resolve(D.COMPLETOS.get(data));
  if (!deNovo && EM_CURSO.has(data)) return EM_CURSO.get(data);
  const p = ponte.get(`/api/diario/${encodeURIComponent(data)}`).then((d) => { aplicarDia(d); if (d.existe === false) D.COMPLETOS.set(data, d); return d; }).finally(() => EM_CURSO.delete(data));
  EM_CURSO.set(data, p);
  return p;
}
/** O dia inteiro, se já está no cache (sem pedir nada). */
export const diaCompleto = (data) => D.COMPLETOS.get(data) || null;
/** O dia leve (humor, título, começo do texto), ou `null`. */
export const diaLeve = (data) => D.DIAS.get(data) || null;

/** O humor de um dia: o da nota. Sem a ponte, quem decide é a página (o mapa de exemplo). */
export const humorDaPonte = (data) => (data === D.HOJE ? D.diarioHoje.humor : D.DIAS.get(data)?.humor ?? null);

/** As datas cujo texto (inteiro) tem a palavra, pela busca do índice do cofre na pasta `diario/`. Sem IA. */
export async function buscar(q) {
  if (!LIGADA || !q.trim()) return null;
  const r = await ponte.get(`/api/busca?q=${encodeURIComponent(q)}&pasta=diario&limite=500`);
  const datas = new Set();
  for (const x of r?.resultados || []) {
    const m = RE_NOTA.exec(x.caminho || '');
    // só o que casou de verdade (a busca marca o trecho com <mark>)
    if (m && (/<mark>/.test(x.trecho || '') || (x.linhas || []).some((l) => /<mark>/.test(l)))) datas.add(m[1]);
  }
  return datas;
}

// ------------------------------------------------------------------ escrita (tipo A)
let fila = Promise.resolve();
const emFila = (f) => { const p = fila.then(f, f); fila = p.catch(() => {}); return p; };

/** A folha mudou (a cada tecla): guarda na página. A gravação vem depois, em `gravarHoje`. */
export function escrevendo(texto) {
  if (!LIGADA) { responderHoje(0, texto); return; }
  PENDENTE.texto = texto;
  D.diarioHoje.respostas[0] = texto;
}

/**
 * Grava o texto de hoje na Reflexão da nota do dia. Resolve com `true` quando a ponte confirmou (e `false` sem nada a
 * gravar). Se a ponte recusar, o texto continua na folha (nunca se apaga o que a pessoa escreveu) e vai o toast de erro.
 */
export function gravarHoje(texto) {
  if (!LIGADA) return Promise.resolve(salvarReflexao());
  PENDENTE.texto = texto;
  const data = D.HOJE;
  return emFila(async () => {
    try {
      const d = await ponte.put(`/api/diario/${data}`, { texto });
      if (PENDENTE.texto === texto) PENDENTE.texto = null;
      aplicarDia(d); refazerEntradas(); avisar(data);
      return true;
    } catch (e) {
      loja.avisar('erro', { mensagem: `O diário não foi salvo: ${e?.message || 'a ponte recusou.'} O texto continua na folha.`, erro: e });
      throw e;
    }
  });
}

/** Ao fechar ou recarregar a aba com texto ainda não gravado: o pedido sai mesmo com a página indo embora. */
export function gravarAoSair() {
  if (!LIGADA || PENDENTE.texto === null) return;
  const token = document.querySelector('meta[name="lifeos-token"]')?.content;
  try {
    fetch(`/api/diario/${D.HOJE}`, { method: 'PUT', keepalive: true, headers: { 'X-LifeOS-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ texto: PENDENTE.texto }) }).catch(() => {});
  } catch { /* a página já foi */ }
}
if (LIGADA) addEventListener('pagehide', gravarAoSair);

/** Marca o humor de um dia (1 a 5). Otimista: muda na hora e desfaz, com o toast de erro, se a ponte recusar. */
export function marcarHumor(data, n) {
  if (!LIGADA) { marcarNoDia(data, 'humor', n); return Promise.resolve(true); }
  const antes = D.DIAS.get(data), humorAntes = data === D.HOJE ? D.diarioHoje.humor : antes?.humor ?? null;
  const mudar = (h) => {
    const d = D.DIAS.get(data);
    if (d) d.humor = h; else if (h !== null) D.DIAS.set(data, { data, caminho: `diario/${data}.md`, existe: true, humor: h, respondido: false, titulo: null, trecho: '', palavras: 0 });
    const e = D.entrada(data); if (e) e.humor = h;
    if (data === D.HOJE) D.diarioHoje.humor = h;
  };
  mudar(n); avisar(data);
  return emFila(async () => {
    try { const d = await ponte.put(`/api/diario/${data}`, { humor: n }); aplicarDia(d); refazerEntradas(); avisar(data); return true; }
    catch (e) {
      mudar(humorAntes); if (!antes && D.DIAS.get(data)?.palavras === 0 && !D.DIAS.get(data)?.respondido && humorAntes === null) D.DIAS.delete(data);
      avisar(data);
      loja.avisar('erro', { mensagem: `O humor não foi anotado: ${e?.message || 'a ponte recusou.'}`, erro: e });
      return false;
    }
  });
}

/** "Fechar o dia" (tipo B): pede a skill `/diario` agora, com a nota de hoje no contexto. Devolve a execução. */
export function fecharODia() {
  return loja.criar('/diario', { modelo: 'Opus', origem: 'voce', tela: 'Diário', contexto: [`diario/${D.HOJE}.md`] });
}
