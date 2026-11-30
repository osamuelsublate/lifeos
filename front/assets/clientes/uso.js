// O uso do plano com a ponte (prompt §8.12), em % do plano: a fatia `uso` do GET /api/estado vai para `loja.uso` e os
// `limites` dela para `loja.plano`. As janelas (sessão de 5 h, semana, por modelo) são as do seu plano do Claude, o
// mesmo número do /usage, que a ponte lê no Claude Code sem chamar o modelo; sem leitura, ficam `null`, com o motivo.
// O quanto cada execução usou é a diferença antes/depois (≈: outras sessões do Claude no mesmo período contam junto).
// O custo em US$ é só um campo secundário (estimativa a preço de lista, não cobrança): nunca o número principal.
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';

/** O que vem da ponte vai para os objetos que as telas já leem. `plano.semana` é trocado inteiro (o do protótipo tem um getter). */
function aplicar(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return;
  const { limites: plano, ...uso } = f;
  Object.assign(loja.uso, uso);
  if (plano && typeof plano === 'object') {
    const janela = (j) => ({ pct: j?.pct ?? null, reinicia: j?.reinicia ?? null, status: j?.status ?? null });
    loja.plano.nome = plano.nome || '';
    loja.plano.sessao = janela(plano.sessao);
    loja.plano.semana = janela(plano.semana);
    loja.plano.opus = janela(plano.opus);
    loja.plano.sonnet = janela(plano.sonnet);
    loja.plano.modelos = Array.isArray(plano.modelos) ? plano.modelos.map((m) => ({ nome: String(m.nome || ''), ...janela(m) })) : [];
    loja.plano.origem = plano.origem ?? null;
    loja.plano.quando = plano.quando ?? null;
    loja.plano.explicacao = plano.explicacao || '';
    loja.plano.motivo = plano.motivo || '';
  }
}

if (ponte.ligada) {
  loja.recurso('uso', {
    lote: true,
    carregar(fatia) { aplicar(fatia); },
    aplicar({ dado }) { aplicar(dado); },
  });
}

/** `GET /api/uso?periodo=7|30|mes`: os agregados de Insights. */
export const buscarUso = (periodo = '7') => ponte.get(`/api/uso?periodo=${encodeURIComponent(periodo)}`);
/** `POST /api/uso/ler`: uma leitura do plano agora (sem chamar o modelo). */
export const lerPlanoAgora = () => ponte.post('/api/uso/ler', {}).then((r) => { if (r?.limites) aplicar({ limites: r.limites }); return r; });

/** De onde vêm os números, em uma linha. */
export const DE_ONDE = 'do seu plano do Claude, o mesmo que o /usage';

/** 2,5 (uma casa, sem zero à toa). */
export const numPct = (v) => String(Math.round((Number(v) || 0) * 10) / 10).replace('.', ',');

/** US$ 1,23 (com "<" abaixo de um centavo). Secundário: o custo é estimativa do Claude Code, a preço de lista. */
export function dinheiro(v) {
  const n = Number(v) || 0;
  if (n > 0 && n < 0.01) return '< US$ 0,01';
  return `US$ ${n.toFixed(2).replace('.', ',')}`;
}

/** Um custo antigo (US$) em ≈% da semana, pela razão aprendida do histórico; `null` sem histórico. */
export function pctDoCusto(usd) {
  const r = Number(loja.uso?.usdPorPct);
  const v = Number(usd);
  return r > 0 && Number.isFinite(v) ? v / r : null;
}

/**
 * O uso de uma execução, em % da semana: o medido (`pctSemana`); sem medida, o custo convertido pela razão do
 * histórico; sem nenhum dos dois, "—". Sempre com "≈" (é aproximado). `titulo` explica e traz o US$ (secundário).
 */
export function usoDaExecucao(r) {
  const custo = Number(r?.custo) || 0;
  const usd = custo ? ` · custo estimado ${dinheiro(custo)} (a preço de lista, não é cobrança)` : '';
  if (typeof r?.pctSemana === 'number') {
    return { txt: `≈${numPct(r.pctSemana)}%`, titulo: `≈${numPct(r.pctSemana)}% da semana do plano: a diferença do /usage antes e depois desta execução (outras sessões do Claude no mesmo período contam junto)${usd}` };
  }
  const p = pctDoCusto(custo);
  if (p !== null && custo > 0) return { txt: `≈${numPct(p)}%`, titulo: `≈${numPct(p)}% da semana do plano, convertido do custo pela média do seu histórico (esta execução não foi medida)${usd}` };
  return { txt: '—', titulo: `Sem medida do plano para esta execução (ela roda sem o motor do Claude, ou ainda não houve leitura do /usage)${usd}` };
}

/** Um valor em US$ (soma, média, teto de rotina) em ≈% da semana, com o US$ no título; "—" sem histórico. */
export function usoDoCusto(usd) {
  const v = Number(usd) || 0;
  const p = pctDoCusto(v);
  const sec = `custo estimado ${dinheiro(v)} (a preço de lista, não é cobrança)`;
  if (!v) return { txt: '0%', titulo: sec };
  return p === null ? { txt: '—', titulo: `Ainda não há histórico para converter o custo em % da semana · ${sec}` } : { txt: `≈${numPct(p)}%`, titulo: `≈${numPct(p)}% da semana do plano, pela média do seu histórico · ${sec}` };
}

/** "em 2 h 14 min", "amanhã, 09:00" ou "qua, 09:00": quando uma janela do plano reinicia. */
export function reiniciaTxt(t, agora = Date.now()) {
  if (typeof t === 'string' && t.trim()) return t;
  if (typeof t !== 'number' || !Number.isFinite(t)) return null;
  const falta = Math.max(0, t - agora);
  if (falta < 12 * 36e5) { const h = Math.floor(falta / 36e5), m = Math.round((falta % 36e5) / 6e4); return `em ${h ? `${h} h ` : ''}${m} min`; }
  const d = new Date(t), hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const amanha = new Date(agora + 864e5).toDateString() === d.toDateString();
  return amanha ? `amanhã, ${hm}` : `${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}, ${hm}`;
}
