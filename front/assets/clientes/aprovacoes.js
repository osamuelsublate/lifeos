// O cliente de Aprovações: o que as páginas de Aprovações e de Entregas leem sobre uma parada.
//
// - Com a ponte: a fila vem de `loja.aprovacoes` (a forma de `GET /api/aprovacoes`: `{ id: 'ap-<n>', execucao, tipo:
//   'acao' | 'pergunta' | 'publicar', ferramenta, conector, acao, entrada, rascunho, estado, criada, decidida,
//   entradaEditada, editado, nota, resposta }`), juntada à execução da loja. A decisão é `POST /api/aprovacoes/:id`
//   (`loja.aprovar`/`loja.recusar`, otimistas); a de uma execução `interrompida` (a ponte reiniciou enquanto esperava)
//   vale num "Rodar de novo com esta decisão" (`loja.reexecutar(id, { decisao, entradaEditada, nota })`).
// - Sem a ponte: o protótipo (as execuções paradas da simulação e as prévias de exemplo de `dados/agenda.js`).
//
// O rascunho é montado a partir da `entrada` da ferramenta (`camposDe`): o e-mail (para, assunto, corpo), o evento, o
// pagamento, a publicação. A edição fica guardada aqui por execução (`EDICOES`), então aprovar pela lista, pela revisão
// ou pela faixa da entrega manda a mesma `entradaEditada`.
import { ponte } from '../ponte.js';
import { loja } from '../loja.js';
import { ACOES, ENVELOPES, PREVIAS } from '../dados/agenda.js';
import { garantir } from './entregas.js';

export const LIGADA = ponte.ligada;
const FERRAMENTAS_DE_PUBLICAR = new Set(['mcp__lifeos__publicar_artefato']);

// ------------------------------------------------------------------ o tipo de ação (o filtro, o rótulo, o verbo do botão)
const D = {
  enviar: { tipo: 'enviar', acao: 'Enviar e-mail', verbo: 'enviar', ic: 'mail', cls: 'link', perm: 'Enviar: requer aprovação' },
  mensagem: { tipo: 'enviar', acao: 'Enviar mensagem', verbo: 'enviar', ic: 'send', cls: 'link', perm: 'Enviar: requer aprovação' },
  pagar: { tipo: 'pagar', acao: 'Pagar', verbo: 'pagar', ic: 'wallet', cls: 'atencao', perm: 'Pagar: sempre requer aprovação' },
  comprar: { tipo: 'pagar', acao: 'Comprar', verbo: 'fechar o pedido', ic: 'cart', cls: 'atencao', perm: 'Pagar: sempre requer aprovação' },
  agendar: { tipo: 'agendar', acao: 'Criar evento', verbo: 'criar o evento', ic: 'calendar', cls: 'sucesso', perm: 'Criar eventos: requer aprovação' },
  mover: { tipo: 'agendar', acao: 'Mudar evento', verbo: 'mudar o evento', ic: 'calendar', cls: 'sucesso', perm: 'Mudar eventos: requer aprovação' },
  publicar: { tipo: 'publicar', acao: 'Publicar por link', verbo: 'publicar', ic: 'globe', cls: 'feito', perm: 'Compartilhar: sempre requer aprovação' },
  pergunta: { tipo: 'pergunta', acao: 'Responder', verbo: 'responder', ic: 'ajuda', cls: 'feito', perm: 'Uma pergunta numa rotina: espera a sua resposta' },
  banco: { tipo: 'outro', acao: 'Mudar os dados de um app', verbo: 'mudar os dados', ic: 'database', cls: 'atencao', perm: 'Mudar os dados de um app: numa rotina, requer aprovação' },
  outro: { tipo: 'outro', acao: 'Agir fora do LifeOS', verbo: 'seguir', ic: 'shield', cls: '', perm: 'Requer aprovação' },
};

/** O tipo de ação a partir da ferramenta (`mcp__claude_ai_Gmail__send_message` → Enviar e-mail). */
export function acaoDaFerramenta(ferramenta = '', tipo = 'acao', fluxo = '') {
  if (tipo === 'pergunta' || ferramenta === 'AskUserQuestion') return D.pergunta;
  if (tipo === 'publicar' || FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) return D.publicar;
  if (ferramenta === 'mcp__lifeos__app_alterar') return D.banco;
  const f = ferramenta.toLowerCase(), nome = f.replace(/^mcp__.+?__/, ''), srv = (/^mcp__(.+?)__/.exec(f) || [])[1] || '';
  if (/(send|enviar|reply|responder|forward)/.test(nome)) return /(mail|gmail|email|outlook)/.test(srv + nome) ? D.enviar : D.mensagem;
  if (/(pay|pagar|pagamento|boleto|transfer|pix)/.test(nome)) return D.pagar;
  if (/(order|pedido|checkout|compr|purchase|buy|carrinho)/.test(nome)) return D.comprar;
  if (/(move|mover|update|atualizar|patch|reschedule|remarcar)/.test(nome) && /(event|evento|agenda|calendar)/.test(srv + nome)) return D.mover;
  if (/(event|evento|agenda_criar|calendar)/.test(srv + nome)) return D.agendar;
  const doFluxo = ACOES[fluxo] || ACOES[String(fluxo).split(' ')[0]];
  if (!doFluxo) return D.outro;
  // com a ponte, as notas que a ação muda vêm da execução: as do exemplo (`email/enviados/2026-11.md`) não valem
  const { memoria, ...semAsNotasDoExemplo } = doFluxo;
  return LIGADA ? semAsNotasDoExemplo : { ...doFluxo };
}

// ------------------------------------------------------------------ o rascunho: os campos da `entrada`
const ROTULOS = {
  para: 'Para', to: 'Para', destinatario: 'Para', destinatarios: 'Para', recipient: 'Para', recipients: 'Para', cc: 'Cc', bcc: 'Cco', cco: 'Cco',
  assunto: 'Assunto', subject: 'Assunto', texto: 'Texto', corpo: 'Texto', body: 'Texto', mensagem: 'Mensagem', message: 'Mensagem', text: 'Texto', rascunho: 'Texto', conteudo: 'Texto',
  summary: 'Evento', titulo: 'Título', title: 'Título', start: 'Início', inicio: 'Início', end: 'Fim', fim: 'Fim', location: 'Onde', local: 'Onde',
  description: 'Descrição', descricao: 'Descrição', attendees: 'Convidados', convidados: 'Convidados', calendarid: 'Agenda', agenda: 'Agenda',
  datetime: 'quando', date: 'dia', timezone: 'fuso',
  valor: 'Valor', amount: 'Valor', vencimento: 'Vencimento', due: 'Vencimento', beneficiario: 'Para quem', payee: 'Para quem', conta: 'Conta',
  app: 'App', sql: 'O comando (SQL)', previa: 'As linhas afetadas',
  slug: 'Artefato', versao: 'Versão', validade: 'Validade', revisao: 'A revisão de privacidade', destino: 'Destino',
};
const CORPO = ['texto', 'rascunho', 'corpo', 'body', 'mensagem', 'message', 'text', 'conteudo'];
const ENVELOPE = ['para', 'to', 'destinatario', 'destinatarios', 'recipient', 'recipients', 'cc', 'bcc', 'cco', 'assunto', 'subject'];
const OCULTOS = new Set(['acao', 'resumo', 'html']);
// a prévia de uma alteração no banco de um app (onda 5.1) é da ponte: aparece inteira e não se edita
const FIXOS = new Set(['previa']);
const escalar = (v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
const rotuloDe = (k) => ROTULOS[k.toLowerCase()] || k;
/** Texto em que todas as linhas são "chave: valor" (o evento, o pagamento, o pedido). */
export const ehPares = (t) => { const l = String(t || '').split('\n').filter(Boolean); return l.length > 1 && l.every((x) => /^[^:\n]{2,26}: .+/.test(x)); };

/**
 * Os campos do rascunho: `{ id, chave, sub?, rotulo, valor, grupo: 'envelope' | 'dados' | 'pares' | 'corpo' | 'lista',
 * tipo, multi, fixo }`. O corpo em pares ("Evento: …\nQuando: …") vira um campo por linha.
 */
export function camposDe(entrada, { fixo = false } = {}) {
  const out = [];
  for (const [k, v] of Object.entries(entrada || {})) {
    if (OCULTOS.has(k) || v === null || v === undefined || v === '') continue;
    // numa alteração de banco, o nome do app (`app`) já diz qual é; o slug não é de artefato
    if (k === 'slug' && 'sql' in entrada && 'app' in entrada) continue;
    const kl = k.toLowerCase(), grupo = ENVELOPE.includes(kl) ? 'envelope' : 'dados';
    if (FIXOS.has(kl) && typeof v === 'string') { out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: v, grupo: 'corpo', tipo: 'string', multi: true, fixo: true }); continue; }
    if (CORPO.includes(kl) && typeof v === 'string') {
      if (ehPares(v)) v.split('\n').filter(Boolean).forEach((l, i) => { const p = l.indexOf(': '); out.push({ id: `${k}#${i}`, chave: k, rotulo: l.slice(0, p), valor: l.slice(p + 2), grupo: 'pares', tipo: 'string', fixo }); });
      else out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: v, grupo: 'corpo', tipo: 'string', multi: true, fixo });
    } else if (escalar(v)) {
      out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: String(v), grupo, tipo: typeof v, multi: typeof v === 'string' && (v.includes('\n') || v.length > 90), fixo });
    } else if (Array.isArray(v) && v.every(escalar)) {
      out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: v.join(kl === 'revisao' ? '\n' : ', '), itens: v.map(String), grupo: kl === 'revisao' ? 'lista' : grupo, tipo: 'lista', sep: kl === 'revisao' ? '\n' : ',', multi: kl === 'revisao', fixo });
    } else if (v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(escalar)) {
      for (const [s, x] of Object.entries(v)) out.push({ id: `${k}.${s}`, chave: k, sub: s, rotulo: `${rotuloDe(k)} · ${rotuloDe(s)}`, valor: String(x), grupo: 'dados', tipo: typeof x, fixo });
    } else {
      out.push({ id: k, chave: k, rotulo: rotuloDe(k), valor: JSON.stringify(v), grupo: 'dados', tipo: 'json', fixo: true });
    }
  }
  const ordem = { envelope: 0, dados: 1, pares: 2, lista: 3, corpo: 4 };
  const env = (c) => ENVELOPE.indexOf(c.chave.toLowerCase());
  return out.sort((a, b) => ordem[a.grupo] - ordem[b.grupo] || (a.grupo === 'envelope' ? env(a) - env(b) : 0));
}

/** A `entrada` com os valores editados (`valores`: id do campo → texto). */
export function entradaCom(entrada, campos, valores = {}) {
  const e = JSON.parse(JSON.stringify(entrada || {}));
  const pares = {};
  for (const c of campos) {
    const v = !c.fixo && Object.hasOwn(valores, c.id) ? valores[c.id] : c.valor;
    if (c.grupo === 'pares') { (pares[c.chave] ||= []).push(`${c.rotulo}: ${v}`); continue; }
    if (c.fixo || !Object.hasOwn(valores, c.id)) continue;
    const conv = c.tipo === 'number' ? (v.trim() !== '' && Number.isFinite(+v) ? +v : v) : c.tipo === 'boolean' ? v.trim() === 'true'
      : c.tipo === 'lista' ? v.split(c.sep === '\n' ? '\n' : ',').map((s) => s.trim()).filter(Boolean) : v;
    if (c.sub) (e[c.chave] ||= {})[c.sub] = conv; else e[c.chave] = conv;
  }
  for (const [k, ls] of Object.entries(pares)) e[k] = ls.join('\n');
  return e;
}

/** As linhas que representam a entrada (para a diferença da sua edição). */
export function linhasDe(entrada) {
  return camposDe(entrada).flatMap((c) => (c.grupo === 'corpo' ? String(c.valor).split('\n') : [`${c.rotulo}: ${c.valor}`]));
}
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------------ a edição (por execução, até a decisão)
const EDICOES = new Map(); // execução → { valores: { id → texto } }
export const valoresEditados = (exec) => EDICOES.get(String(exec))?.valores || {};
/** Guarda o que você mudou; devolve verdadeiro se a entrada ficou diferente (e sem campo editável vazio). */
export function guardarEdicao(item, valores) {
  const campos = camposDe(item.entrada);
  const vazio = campos.some((c) => !c.fixo && (c.grupo === 'corpo' || c.grupo === 'envelope') && Object.hasOwn(valores, c.id) && !String(valores[c.id]).trim());
  const nova = entradaCom(item.entrada, campos, valores);
  if (vazio || igual(nova, item.entrada)) { EDICOES.delete(String(item.exec)); return false; }
  EDICOES.set(String(item.exec), { valores: { ...valores } });
  return true;
}
/** A `entradaEditada` que vai com a decisão, ou `undefined` se você não mudou nada. */
export function entradaEditada(item) {
  const v = EDICOES.get(String(item.exec))?.valores; if (!v) return undefined;
  const nova = entradaCom(item.entrada, camposDe(item.entrada), v);
  return igual(nova, item.entrada) ? undefined : nova;
}

// ------------------------------------------------------------------ o modelo de uma aprovação
const GATILHO = { rotina: 'rotina agendada', tarefa: 'de uma tarefa', 'você': 'você pediu', 'sugestão': 'uma sugestão sua' };
export const gatilhoTxt = (g) => GATILHO[g] || g || '';
export const etapaAprov = (r) => r?.etapas?.find((e) => e.aprova);
/** O pedido feito por você passa direto pela etapa de aprovação (não é pendência nem decisão); publicar sempre para. */
export const passaDireto = (r) => (r.gatilho === 'você' || r.gatilho === 'sugestão') && !(r.revisar || loja.FLUXOS[r.fluxo]?.revisar || r.fluxo === '/publicar-artefato');
const numDe = (ap) => Number(String(ap.id).replace(/^ap-/, '')) || 0;
const terminal = (r) => ['feito', 'erro', 'cancelado'].includes(r?.estado);

/** A etapa da parada desta aprovação (a de `aprova` igual à ação; senão a que está aguardando; senão a primeira com `aprova`). */
export function etapaDa(item) {
  const r = item.r; if (!r) return null;
  return r.etapas.find((e) => e.aprova && e.aprova === item.acao) || [...r.etapas].reverse().find((e) => e.estado === 'aguardando') || etapaAprov(r) || null;
}

function situacaoDaPonte(ap, r) {
  if (ap.estado === 'pendente') return r?.estado === 'interrompida' ? 'interrompida' : 'pendente';
  return { aprovada: 'aprovado', recusada: 'recusado', cancelada: 'cancelada' }[ap.estado] || 'cancelada';
}
function situacaoLocal(r) {
  const e = etapaAprov(r); if (!e) return null;
  if (passaDireto(r) && !r.decisao && e.estado !== 'aguardando') return null;
  if (e.estado === 'aguardando') return 'pendente';
  if (r.decisao) return r.decisao.tipo;
  if (e.estado === 'feito') return 'aprovado';
  return e.estado === 'erro' ? 'cancelada' : 'acaminho';
}

/** Uma aprovação da ponte, juntada à execução. */
function daPonte(ap) {
  const r = loja.exec(ap.execucao) || null;
  const desc = acaoDaFerramenta(ap.ferramenta, ap.tipo, ap.fluxo || r?.fluxo);
  return {
    chave: ap.id, exec: String(ap.execucao), r, ap, acao: ap.acao, tipo: ap.tipo, ferramenta: ap.ferramenta,
    desc: { ...desc, conector: ap.conector || desc.conector || 'LifeOS' }, sit: situacaoDaPonte(ap, r),
    titulo: ap.titulo || r?.titulo || '', fluxo: ap.fluxo || r?.fluxo || '', gatilho: ap.gatilho || r?.gatilho || '',
    criada: ap.criada, decidida: ap.decidida, editado: !!ap.editado, nota: ap.nota || null, resposta: ap.resposta,
    entrada: ap.entrada || {}, entradaEditada: ap.entradaEditada || null,
  };
}
/** Sem a ponte: a execução parada da simulação, com a prévia de exemplo. */
function daSimulacao(r) {
  const e = etapaAprov(r); if (!e) return null;
  const a = ACOES[r.fluxo] || ACOES[r.fluxo.split(' ')[0]] || ACOES.padrao;
  const env = a.tipo === 'enviar' ? (r.envelope || ENVELOPES[r.id]) : null; // sem envelope próprio, não mostra o de outra execução
  const texto = r.rascunhoOriginal ?? r.rascunho ?? PREVIAS[r.id] ?? PREVIAS[r.fluxo] ?? e.aprova ?? '';
  const entrada = { ...(env ? { para: env.para, assunto: env.assunto } : {}), texto };
  return {
    chave: r.id, exec: r.id, r, ap: null, acao: e.aprova, tipo: a.tipo === 'publicar' ? 'publicar' : 'acao', ferramenta: null,
    desc: { ...a }, sit: situacaoLocal(r), titulo: r.titulo, fluxo: r.fluxo, gatilho: r.gatilho,
    criada: r.inicio, decidida: r.decisao?.quando ?? null, editado: !!r.decisao?.editado, nota: r.decisao?.nota || null, resposta: null,
    entrada, entradaEditada: r.entradaEditada || null,
  };
}
/** Uma execução que ainda vai parar (a caminho) ou que passou direto (um pedido seu), sem aprovação na ponte. */
function semAprovacao(r) {
  const e = etapaAprov(r); if (!e) return null;
  const desc = acaoDaFerramenta('', 'acao', r.fluxo);
  const direto = passaDireto(r);
  if (!direto && terminal(r)) return null;
  return {
    chave: r.id, exec: r.id, r, ap: null, acao: e.aprova, tipo: desc.tipo === 'publicar' ? 'publicar' : 'acao', ferramenta: null,
    desc: { ...desc, conector: desc.conector || 'conector' }, sit: direto ? 'aprovado' : r.estado === 'cancelado' ? 'cancelada' : 'acaminho',
    titulo: r.titulo, fluxo: r.fluxo, gatilho: r.gatilho, criada: r.inicio, decidida: null, editado: false, nota: null, resposta: null,
    entrada: { texto: r.rascunho || e.aprova }, entradaEditada: null, direto,
  };
}

const unicas = () => { const vistos = new Set(); return loja.aprovacoes.filter((a) => a?.id && !vistos.has(a.id) && vistos.add(a.id)); };

/** A fila: o que espera você (com a ponte, também a pergunta de uma rotina e a interrompida). */
export function pendentes() {
  if (LIGADA) return unicas().filter((a) => a.estado === 'pendente').sort((a, b) => numDe(b) - numDe(a)).map(daPonte);
  return loja.aguardando().filter(etapaAprov).map(daSimulacao).filter(Boolean);
}
/** O histórico das suas decisões, da mais recente para a mais antiga. */
export function resolvidas() {
  if (LIGADA) return unicas().filter((a) => a.estado === 'aprovada' || a.estado === 'recusada').sort((a, b) => (b.decidida || 0) - (a.decidida || 0)).map(daPonte);
  return loja.execucoes.filter((r) => r.decisao && etapaAprov(r)).map(daSimulacao).filter(Boolean).sort((a, b) => b.decidida - a.decidida);
}
/** O que ainda vai parar para pedir o seu ok (rotina, tarefa, publicar), em andamento. */
export function aCaminho() {
  return loja.rodando().filter((r) => etapaAprov(r) && !passaDireto(r) && !(LIGADA && r.aprovacao) && etapaAprov(r).estado !== 'feito' && etapaAprov(r).estado !== 'aguardando');
}
/** O número da aba (só o que tem aprovação: a pergunta do chat não entra). */
export const quantasPendentes = () => pendentes().length;

/** A aprovação de um endereço (`#/aprovacoes/<id da execução | ap-n>`), ou `null`. */
export function itemDe(id) {
  id = String(id);
  if (LIGADA) {
    const todas = unicas();
    let ap = id.startsWith('ap-') ? todas.find((a) => a.id === id) : null;
    if (!ap) {
      const exec = loja.exec(id)?.id || id;
      const da = todas.filter((a) => String(a.execucao) === exec).sort((a, b) => numDe(b) - numDe(a));
      ap = da.find((a) => a.estado === 'pendente') || da[0];
    }
    if (ap) return daPonte(ap);
    const r = loja.exec(id);
    return r ? semAprovacao(r) : null;
  }
  const r = loja.exec(id);
  return r ? daSimulacao(r) : null;
}
/** O endereço da revisão de uma aprovação: o número da execução (o que as outras telas usam), ou o `ap-n` de uma antiga. */
export function rotaDe(item) {
  if (!item.ap) return `aprovacoes/${item.exec}`;
  const mais = unicas().filter((a) => String(a.execucao) === item.exec).sort((a, b) => numDe(b) - numDe(a));
  const principal = mais.find((a) => a.estado === 'pendente') || mais[0];
  return `aprovacoes/${principal?.id === item.ap.id ? item.exec : item.ap.id}`;
}

/** Busca na ponte a aprovação (e a execução) que não está no cache. Resolve com o item, ou `null`. */
const BUSCAS = new Map();
export function buscar(id) {
  id = String(id);
  if (!LIGADA || id.startsWith('novo-') || !/^[\w-]{1,40}$/.test(id)) return Promise.resolve(itemDe(id));
  if (!BUSCAS.has(id)) {
    BUSCAS.set(id, (async () => {
      // sem pedir um endereço que pode dar 404: pela lista da execução (ou, para `ap-<n>`, pelas mais recentes)
      try {
        const lista = id.startsWith('ap-') ? await ponte.get('/api/aprovacoes?limite=1000') : await ponte.get(`/api/aprovacoes?execucao=${encodeURIComponent(id)}`);
        const achadas = lista.filter((a) => a.id === id || String(a.execucao) === id);
        for (const ap of achadas) if (!loja.aprovacoes.some((a) => a.id === ap.id)) loja.aprovacoes.push(ap);
        const exec = achadas[0]?.execucao ?? (id.startsWith('ap-') ? null : id);
        if (exec && !loja.exec(exec)) await garantir(String(exec));
      } catch { /* a página mostra que não há aprovação */ }
      loja.avisar();
      return itemDe(id);
    })().finally(() => setTimeout(() => BUSCAS.delete(id), 3000)));
  }
  return BUSCAS.get(id);
}

// ------------------------------------------------------------------ as decisões
const marcarAprovar = () => document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'aprovar' }));
/** Sem a execução no cache (uma aprovação antiga), a decisão vai direto à ponte. */
async function direto(item, corpo) {
  await ponte.post(`/api/aprovacoes/${encodeURIComponent(item.ap?.id || item.exec)}`, corpo);
  await loja.atualizar(item.exec); loja.avisar();
}
const falhou = (e) => loja.avisar('erro', { mensagem: `A decisão não foi registrada: ${e?.message || 'a ponte recusou.'}`, erro: e });

/** Aprovar (com a sua edição, se houver). A pergunta de uma rotina é respondida com `resposta`. */
export function aprovar(item, { nota, resposta } = {}) {
  const ed = item.tipo === 'pergunta' ? undefined : entradaEditada(item);
  const corpo = { ...(ed ? { entradaEditada: ed } : {}), ...(nota ? { nota } : {}), ...(resposta !== undefined ? { resposta } : {}) };
  if (LIGADA && !loja.exec(item.exec)) direto(item, { decisao: 'aprovar', ...corpo }).catch(falhou);
  else loja.aprovar(item.exec, corpo);
  if (!LIGADA && item.r?.decisao) { // o protótipo: a decisão fica marcada como editada, venha de onde vier
    if (ed) {
      Object.assign(item.r, { entradaEditada: ed, editado: true, rascunhoOriginal: item.r.rascunhoOriginal ?? item.entrada.texto, rascunho: ed.texto ?? item.r.rascunho });
      item.r.decisao.editado = true;
    }
    if (nota) item.r.decisao.nota = nota;
    loja.avisar();
  }
  EDICOES.delete(String(item.exec));
  marcarAprovar();
  return !!ed;
}
/** Recusar, com a nota (vai para o Claude como o motivo). */
export function recusar(item, { nota } = {}) {
  const corpo = nota ? { nota } : {};
  if (LIGADA && !loja.exec(item.exec)) direto(item, { decisao: 'recusar', ...corpo }).catch(falhou);
  else loja.recusar(item.exec, corpo);
  if (!LIGADA && item.r?.decisao && nota) { item.r.decisao.nota = nota; loja.avisar(); }
  EDICOES.delete(String(item.exec));
}
/**
 * "Rodar de novo com esta decisão": a execução foi interrompida (a ponte reiniciou) com a aprovação pendente, ou já
 * decidida depois da queda. Abre uma execução nova que, ao chegar na mesma parada, usa esta decisão.
 */
export function rodarDeNovo(item, { nota } = {}) {
  const ed = entradaEditada(item);
  const opcoes = item.sit === 'interrompida' ? { decisao: 'aprovar', ...(ed ? { entradaEditada: ed } : {}), ...(nota ? { nota } : {}) } : undefined;
  EDICOES.delete(String(item.exec));
  marcarAprovar();
  return loja.reexecutar(item.exec, opcoes);
}

/** "Nos últimos 7 dias", das decisões de verdade. */
export function numerosDaSemana(agora = Date.now()) {
  const desde = agora - 7 * 864e5;
  const res = resolvidas().filter((x) => (x.decidida || 0) >= desde);
  const ap = res.filter((x) => x.sit === 'aprovado');
  const tempos = res.filter((x) => x.decidida && x.criada).map((x) => x.decidida - x.criada);
  const media = tempos.length ? tempos.reduce((s, t) => s + t, 0) / tempos.length : null;
  const min = media === null ? null : Math.round(media / 60e3);
  return {
    aprovadas: ap.length, editadas: ap.filter((x) => x.editado).length, recusadas: res.length - ap.length,
    tempo: min === null ? '—' : min < 1 ? 'menos de 1 min' : min < 60 ? `${min} min` : min < 1440 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`,
  };
}
