// O cliente do Início: o que os widgets leem da ponte e o arranjo guardado nas preferências.
//
// Os widgets não registram os recursos das outras áreas (quem registra `tarefas`, `eventos`, `email`… é a frente de
// cada área): leem as fatias de `GET /api/estado` (`loja.estadoDaPonte`) e as mantêm frescas pelo SSE `muda`, num
// cache só deles. O que é pesado vem sob demanda: a galáxia (`GET /api/galaxia`), as contagens da Memória
// (`GET /api/entrada`, `GET /api/triagem`) e o uso do plano (`GET /api/uso`, da frente "uso").
//
// Sem a ponte, nada disto é usado: os widgets leem os dados de exemplo, como no protótipo.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';
import { hojeDaPonte, agoraDaPonte } from './diario.js';

export const LIGADA = ponte.ligada;
const estado = () => loja.estadoDaPonte || {};
const avisar = (id) => loja.avisar('muda', { recurso: 'inicio', id, op: 'mudou' });

// ------------------------------------------------------------------ o relógio (o da ponte, no fuso dela)
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** A hora de agora, em horas decimais (10,5 = 10:30), no fuso da ponte. */
export function agoraEmHoras() {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: estado().fuso || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(agoraDaPonte())).map((x) => [x.type, x.value]));
    return +p.hour + +p.minute / 60;
  } catch { const d = new Date(agoraDaPonte()); return d.getHours() + d.getMinutes() / 60; }
}
/** "quinta, 26 de novembro": hoje, por extenso. */
export function hojePorExtenso() {
  const [a, m, d] = hojeDaPonte().split('-').map(Number), x = new Date(Date.UTC(a, m - 1, d, 12));
  return `${SEMANA[x.getUTCDay()]}, ${d} de ${MESES[m - 1]}`;
}
/** Bom dia, boa tarde ou boa noite, pela hora da ponte. */
export function saudacao() { const h = agoraEmHoras(); return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'; }

// ------------------------------------------------------------------ o cache dos widgets (fatias + SSE)
const C = { tarefas: null, eventos: null, emails: null, grade: null, habitos: null };
const porId = (lista) => new Map((Array.isArray(lista) ? lista : []).filter((x) => x && x.id !== undefined).map((x) => [String(x.id), x]));
function hidratar() {
  const e = estado();
  if (!C.tarefas && e.tarefas) C.tarefas = porId(e.tarefas);
  if (!C.eventos && e.eventos) C.eventos = porId(e.eventos);
  if (!C.emails && e.email) C.emails = porId(e.email.emails);
  if (!C.grade && Array.isArray(e.grade_habitos)) C.grade = e.grade_habitos;
  if (!C.habitos && Array.isArray(e.habitos)) C.habitos = e.habitos;
}
function aplicarEm(mapa, { op, id, dado }) {
  if (!mapa) return false;
  if (op === 'removeu') return mapa.delete(String(id ?? dado?.id));
  if (dado && dado.id !== undefined) { mapa.set(String(dado.id), { ...(mapa.get(String(dado.id)) || {}), ...dado }); return true; }
  return false;
}
let tGrade = 0, tContas = 0;
if (LIGADA) {
  ponte.em('muda', (m) => {
    if (!m?.recurso) return;
    hidratar();
    let mudou = false;
    if (m.recurso === 'tarefas') mudou = aplicarEm(C.tarefas, m);
    else if (m.recurso === 'eventos') mudou = aplicarEm(C.eventos, m);
    else if (m.recurso === 'email') mudou = m.dado?.de !== undefined || m.op === 'removeu' ? aplicarEm(C.emails, m) : false;
    else if (m.recurso === 'habitos') { // a grade é uma conta da ponte: busca de novo (uma vez, depois da rajada)
      if (C.habitos && m.dado?.id) { const k = C.habitos.findIndex((h) => h.id === m.dado.id); if (k >= 0) C.habitos[k] = { ...C.habitos[k], ...m.dado }; else C.habitos.push(m.dado); }
      clearTimeout(tGrade); tGrade = setTimeout(() => ponte.get('/api/habitos/grade').then((g) => { C.grade = g; avisar('habitos'); }, () => {}), 400);
    } else if (m.recurso === 'propostas' || (m.recurso === 'nota' && String(m.id || '').startsWith('entrada/'))) { clearTimeout(tContas); tContas = setTimeout(() => contarMemoria(true), 400); }
    else if (m.recurso === 'uso') { if (m.dado && typeof m.dado === 'object') USO.dado = m.dado; else lerUso(true); mudou = true; }
    else if (m.recurso === 'preferencias') { // a loja também copia, mas este ouvinte pode rodar antes do dela
      if (m.dado && typeof m.dado === 'object' && loja.estadoDaPonte) loja.estadoDaPonte.preferencias = m.dado;
      mudou = true;
    }
    if (mudou) avisar(m.recurso);
  });
}

// ------------------------------------------------------------------ Agenda de hoje
/** Os compromissos de hoje com horário (os de dia inteiro ficam de fora), em ordem de início. Forma: `{ id, titulo, ini, fim, dominio }`. */
export function compromissosDeHoje() {
  hidratar();
  const h = hojeDaPonte();
  return [...(C.eventos?.values() || [])]
    .filter((e) => !e.dia_todo && typeof e.ini === 'number' && e.data <= h && h <= (e.data_fim || e.data))
    .map((e) => ({ id: e.id, titulo: e.titulo || e.nome || '', ini: e.data < h ? 0 : e.ini, fim: (e.data_fim || e.data) > h ? 24 : e.fim ?? e.ini, dominio: e.dominio || null }))
    .sort((a, b) => a.ini - b.ini);
}
/** As tarefas abertas: as de hoje primeiro, depois as atrasadas (a mais recente antes), as sem data e as próximas. */
export function tarefasAbertas() {
  hidratar();
  const h = hojeDaPonte(), grupo = (t) => (!t.dia ? 2 : t.dia === h ? 0 : t.dia < h ? 1 : 3);
  return [...(C.tarefas?.values() || [])].filter((t) => !t.feita && !t.descartada)
    .sort((a, b) => grupo(a) - grupo(b) || (grupo(a) === 1 ? String(b.dia).localeCompare(String(a.dia)) : String(a.dia || '').localeCompare(String(b.dia || ''))) || (b.prioridade || 0) - (a.prioridade || 0))
    .map((t) => ({ ...t, txt: t.txt || t.titulo }));
}
/** Conclui uma tarefa (tipo A): some da lista na hora; se a ponte recusar, volta e aparece o aviso. */
export async function concluirTarefa(id) {
  const t = C.tarefas?.get(String(id)); if (!t) return;
  t.feita = true; avisar('tarefas');
  try { const n = await ponte.patch(`/api/tarefas/${encodeURIComponent(id)}`, { feita: true }); if (n?.id !== undefined) C.tarefas.set(String(n.id), n); }
  catch (e) { t.feita = false; avisar('tarefas'); loja.avisar('erro', { mensagem: `A tarefa não foi concluída: ${e?.message || 'a ponte recusou.'}`, erro: e }); }
}

// ------------------------------------------------------------------ E-mail
/** Os e-mails do grupo "Precisa de você" que ainda estão na caixa (cabeçalhos da fatia `email`). */
export function emailsQuePrecisam() {
  hidratar();
  return [...(C.emails?.values() || [])].filter((x) => x.grupo === 'precisa' && !x.feito && !x.arquivado && !x.adiado).sort((a, b) => (b.quando || 0) - (a.quando || 0));
}

// ------------------------------------------------------------------ Hábitos
/** 52 semanas × 7 dias (segunda a domingo), a fração dos hábitos diários feitos em cada dia (`GET /api/habitos/grade`). */
export function gradeDeHabitos() { hidratar(); return Array.isArray(C.grade) && C.grade.length ? C.grade : null; }
/** Quantos hábitos diários estão valendo (o "de N" da dica). */
export function habitosDiarios() { hidratar(); return (C.habitos || []).filter((h) => !h.semanal && !h.arquivado && !h.pausado).length; }
/** Dias seguidos com algum hábito feito, até hoje (ou até ontem, se hoje ainda não tem nenhum). */
export function sequenciaDeHabitos(grade) {
  const dias = grade.flat(), h = hojeDaPonte(), [a, m, d] = h.split('-').map(Number);
  let k = 51 * 7 + ((new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7); // o índice de hoje na grade
  if (!(dias[k] > 0.02)) k--;
  let n = 0; while (k >= 0 && dias[k] > 0.02) { n++; k--; }
  return n;
}

// ------------------------------------------------------------------ Próximas rotinas
/** As rotinas ligadas, da que roda primeiro para a última (com `proxima`: "hoje 22:30"). */
export function rotinasProximas() {
  return [...loja.rotinas].filter((r) => r.proxima && r.ligada !== false).sort((a, b) => (a.proximaEm ?? Infinity) - (b.proximaEm ?? Infinity));
}

// ------------------------------------------------------------------ Memória: a galáxia e as contagens
let GALAXIA = null;
/** Os corpos da galáxia, do índice do cofre (`GET /api/galaxia`). Uma vez por visita ao Início; `deNovo` relê. */
export function galaxia(deNovo = false) {
  if (!GALAXIA || deNovo) GALAXIA = ponte.get('/api/galaxia').then((r) => (Array.isArray(r?.corpos) ? r.corpos : []), (e) => { GALAXIA = null; throw e; });
  return GALAXIA;
}
const CONTAS = { entrada: null, triagem: null, lendo: null, lido: false };
/**
 * As capturas que esperam destino e as propostas abertas da triagem. `null` enquanto não chegou (ou se a ponte
 * recusou: sem cofre ainda, a rota dá 409). Lê uma vez; o SSE pede de novo. Sem o `lido`, uma recusa redesenhava o
 * Início e pedia outra vez, em laço (centenas de 409 por segundo na instalação limpa, antes de escolher o cofre).
 */
export function contasDaMemoria() { if (!CONTAS.lendo && !CONTAS.lido) contarMemoria(); return CONTAS; }
function contarMemoria(deNovo = false) {
  if (CONTAS.lendo && !deNovo) return CONTAS.lendo;
  CONTAS.lendo = Promise.all([ponte.get('/api/entrada').catch(() => null), ponte.get('/api/triagem?estado=pendente').catch(() => null)]).then(([en, tr]) => {
    if (en) CONTAS.entrada = Array.isArray(en.esperando) ? en.esperando.length : Array.isArray(en) ? en.filter((x) => !x.triada).length : 0;
    if (tr) CONTAS.triagem = Array.isArray(tr) ? tr.length : Array.isArray(tr?.propostas) ? tr.propostas.length : 0;
    CONTAS.lendo = null; CONTAS.lido = true; avisar('memoria');
  });
  return CONTAS.lendo;
}

// ------------------------------------------------------------------ Uso do plano
// Em % do plano (prompt §8.12): as janelas (sessão de 5 h, semana, por modelo) são as do seu plano do Claude, o mesmo
// número do /usage, que a ponte lê no Claude Code sem chamar o modelo (a fatia `uso` do estado e o SSE `uso`; a mesma
// forma de `GET /api/uso`). Sem leitura, o campo fica vazio, com o motivo. Nunca um percentual inventado a partir do
// custo. "O que mais usou" soma o % (≈) que cada execução usou, na semana do plano.
const USO = { dado: null, lido: false, lendo: null };
export function lerUso(deNovo = false) {
  const f = estado().uso;
  if (!deNovo || !f) { USO.dado = f && typeof f === 'object' && !Array.isArray(f) ? f : null; USO.lido = true; return null; }
  if (USO.lendo) return USO.lendo;
  USO.lendo = ponte.get('/api/uso').then((d) => { USO.dado = d && typeof d === 'object' ? d : null; }, () => {})
    .finally(() => { USO.lido = true; USO.lendo = null; avisar('uso'); });
  return USO.lendo;
}
const pct = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null);
const reinicio = (v) => {
  if (typeof v === 'string' && v.trim()) return v;
  if (typeof v !== 'number') return null;
  const falta = Math.max(0, v - agoraDaPonte());
  if (falta < 12 * 36e5) { const h = Math.floor(falta / 36e5), m = Math.round((falta % 36e5) / 6e4); return `em ${h ? `${h} h ` : ''}${m} min`; }
  const d = new Date(v), hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}, ${hm}`;
};
/**
 * Os medidores do plano: `{ nome, sessao, semana, opus, sonnet, modelos, motivo, origem }`, cada janela
 * `{ pct, reinicia }` com `pct: null` quando não há leitura (e `motivo` diz por quê).
 */
export function medidoresDoPlano() {
  if (!USO.lido) lerUso();
  const d = USO.dado || {}, lim = d.limites || d;
  const um = (x) => ({ pct: pct(x?.pct ?? x?.percentual ?? x?.utilizacao), reinicia: reinicio(x?.reinicia ?? x?.resetsAt ?? x?.reiniciaEm) });
  const modelos = Array.isArray(lim.modelos) ? lim.modelos.filter((m) => m && m.nome).map((m) => ({ nome: String(m.nome), ...um(m) })) : [];
  return { nome: lim.nome || null, sessao: um(lim.sessao), semana: um(lim.semana), opus: um(lim.opus ?? lim.semanaOpus), sonnet: um(lim.sonnet), modelos,
    motivo: lim.motivo || '', origem: lim.origem ?? null, quando: lim.quando ?? null, lido: USO.lido };
}
/** "≈2,5%": o quanto do plano (em % da semana) somou um fluxo, nunca um valor em dinheiro. */
export function pctAproximado(v) {
  const n = Number(v) || 0;
  return `≈${String(Math.round(n * 10) / 10).replace('.', ',')}%`;
}
/** Quem mais usou a semana do plano: `[[fluxo, pct]]` (a soma dos % das execuções medidas), do maior para o menor. */
export function maisUsadosNaSemana(n = 3) {
  if (!USO.lido) lerUso();
  const l = Array.isArray(USO.dado?.maisUsou) ? USO.dado.maisUsou : [];
  return l.filter((x) => x && Number(x.pct) > 0).slice(0, n).map((x) => [String(x.nome), Number(x.pct)]);
}

// ------------------------------------------------------------------ apps e artefatos
/** Quantas notas há numa pasta do cofre (a árvore da fatia `notas`), sem os `CLAUDE.md`. */
export function notasNaPasta(pasta) {
  const p = String(pasta || '').replace(/\/$/, '') + '/', arq = estado().notas?.arquivos;
  return Array.isArray(arq) ? arq.filter((a) => a.c?.startsWith(p) && !a.c.endsWith('CLAUDE.md')).length : null;
}
/**
 * Os artefatos que viraram widget ("Virar widget", da frente de artefatos): a chave `widgets_extra` das preferências.
 * Aceita `"slug"`, `"artefato:slug"` ou `{ id|slug, titulo?, tipo?, nota? }`. Devolve `[{ id: slug, titulo, tipo, nota }]`.
 */
export function widgetsExtra() {
  // `inicio_artefatos` é a chave que o "Virar widget no Início" da frente de artefatos grava; `widgets_extra`, a antiga
  const prefs = estado().preferencias || {};
  const lista = [...(Array.isArray(prefs.inicio_artefatos) ? prefs.inicio_artefatos : []), ...(Array.isArray(prefs.widgets_extra) ? prefs.widgets_extra : [])];
  if (!lista.length) return [];
  const vistos = new Set();
  return lista.map((x) => {
    const o = typeof x === 'string' ? { id: x } : x && typeof x === 'object' ? x : null;
    const slug = String(o?.slug || o?.id || '').replace(/^artefato:/, '').trim();
    if (!slug || !/^[\w.-]+$/.test(slug)) return null;
    if (vistos.has(slug)) return null;
    vistos.add(slug);
    return { id: slug, titulo: typeof o.titulo === 'string' && o.titulo.trim() ? o.titulo.trim() : slug, tipo: typeof o.tipo === 'string' ? o.tipo : 'pagina', nota: typeof o.nota === 'string' ? o.nota : `artefatos/${slug}/artefato.md` };
  }).filter(Boolean);
}

// ------------------------------------------------------------------ o arranjo nas preferências (outro navegador vê igual)
export const CHAVE_ARRANJO = 'lifeos-inicio-v2';
/** O arranjo guardado em `.lifeos/preferencias.json`, ou `null`. */
export function arranjoDasPreferencias() {
  const a = estado().preferencias?.[CHAVE_ARRANJO];
  return a && typeof a === 'object' && Array.isArray(a.itens) ? a : null;
}
let tGuardar = 0, pendente = null;
/** Copia o arranjo para as preferências (um pouco depois do último gesto: uma gravação por rajada). */
export function guardarArranjo(arranjo) {
  if (!LIGADA) return;
  pendente = JSON.parse(JSON.stringify(arranjo));
  const p = estado().preferencias; if (p) p[CHAVE_ARRANJO] = pendente; // quem lê as preferências agora já vê o novo
  clearTimeout(tGuardar);
  tGuardar = setTimeout(async () => {
    const valor = pendente; pendente = null;
    try { await ponte.put('/api/preferencias', { [CHAVE_ARRANJO]: valor }); }
    catch (e) { loja.avisar('erro', { mensagem: `O arranjo do Início ficou só neste navegador: ${e?.message || 'a ponte recusou.'}`, erro: e }); }
  }, 500);
}
if (LIGADA) addEventListener('pagehide', () => {
  if (!pendente) return;
  const token = document.querySelector('meta[name="lifeos-token"]')?.content;
  try { fetch('/api/preferencias', { method: 'PUT', keepalive: true, headers: { 'X-LifeOS-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ [CHAVE_ARRANJO]: pendente }) }).catch(() => {}); } catch { /* a página já foi */ }
});
