/**
 * O relógio das integrações: a hora e os timers (lote das ações, volta dos adiados, intervalo dos espelhos).
 * Os testes trocam por um relógio falso com `ctx.servicos.set(CHAVE_DO_RELOGIO, relogioFalso)`, lido a cada uso.
 */
export interface Relogio {
  agora(): number;
  /** Chama `f` daqui a `ms`; devolve a função que cancela. */
  depois(ms: number, f: () => void): () => void;
}

export const CHAVE_DO_RELOGIO = "integracoes:relogio";

/** O maior atraso que o `setTimeout` aceita (~24,8 dias). Acima disso, reagenda. */
export const MAIOR_ATRASO = 2_147_483_647;

export const relogioReal: Relogio = {
  agora: () => Date.now(),
  depois(ms, f) {
    const t = setTimeout(f, Math.max(0, Math.min(ms, MAIOR_ATRASO)));
    t.unref?.();
    return () => clearTimeout(t);
  },
};

export function relogioDe(ctx: { servicos: Map<string, unknown> }): Relogio {
  return (ctx.servicos.get(CHAVE_DO_RELOGIO) as Relogio | undefined) ?? relogioReal;
}
