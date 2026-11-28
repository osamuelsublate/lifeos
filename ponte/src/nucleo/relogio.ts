/**
 * Relógio de teste. Com `LIFEOS_RELOGIO=<instante ISO>`, o `Date` do processo inteiro passa a começar nesse instante
 * (e anda normalmente a partir dele). Serve para a bateria de navegador rodar no "hoje" do protótipo (quinta,
 * 26/11/2026) contra o cofre de demonstração gerado nesse mesmo dia, sem trocar `Date.now()` em cada módulo.
 *
 * Importe este módulo ANTES de qualquer outro (é o primeiro import de `cli.ts`). Sem a variável, não faz nada.
 * Nunca use fora de teste: a ponte recusa subir com a variável se `LIFEOS_MOTOR` não for `simulado`.
 */
const alvo = process.env.LIFEOS_RELOGIO;

if (alvo) {
  if ((process.env.LIFEOS_MOTOR ?? "claude") !== "simulado") {
    throw new Error("LIFEOS_RELOGIO é só para testes: use junto com LIFEOS_MOTOR=simulado.");
  }
  const inicio = Date.parse(alvo);
  if (!Number.isFinite(inicio)) throw new Error(`LIFEOS_RELOGIO inválido: ${alvo}`);
  const DateReal = Date;
  const delta = inicio - DateReal.now();

  class DateDeTeste extends DateReal {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(DateReal.now() + delta);
      else super(...(args as [string | number | Date]));
    }
    static override now() {
      return DateReal.now() + delta;
    }
  }
  globalThis.Date = DateDeTeste as DateConstructor;
}

export {};
