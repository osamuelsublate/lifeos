// O uso do plano com a ponte (prompt §8.12): a fatia `uso` do GET /api/estado vai para `loja.uso` (a forma que a casca e o
// widget do Início já leem) e os `limites` dela para `loja.plano`. Os percentuais do plano só existem quando o Claude Code
// mandou um aviso de limite (rate_limit_event); sem ele, ficam `null`. O custo é estimativa, em dólares, e não cobrança.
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
    loja.plano.origem = plano.origem ?? null;
    loja.plano.explicacao = plano.explicacao || '';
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

/** US$ 1,23 (com "<" abaixo de um centavo). O custo é estimativa do Claude Code, a preço de lista. */
export function dinheiro(v) {
  const n = Number(v) || 0;
  if (n > 0 && n < 0.01) return '< US$ 0,01';
  return `US$ ${n.toFixed(2).replace('.', ',')}`;
}
