import { Demonstracao } from "../demonstracao/semear.ts";
import { moduloDeExecucoes } from "../execucoes/modulo.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/**
 * A demonstração operacional: o cofre de demonstração traz as execuções, as aprovações e os avisos do protótipo em
 * `.lifeos/demonstracao/loja.json`; aqui eles entram no SQLite, com os mesmos ids (1037…).
 *
 * Semeia ao subir e depois de toda instalação (`POST /api/instalacao` com `comeco: demonstracao` emite `muda` de
 * `instalacao`). Registra `ctx.servicos.get("demonstracao")` (`ServicoDemonstracao`): `semear()` e `reiniciar()`, que a
 * "zona de perigo" de Configurações chama para voltar a demonstração ao início. Sem rota própria.
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const demo = new Demonstracao(ctx, moduloDeExecucoes(app, ctx));
  ctx.servicos.set("demonstracao", demo);

  const semear = () => {
    try {
      const r = demo.semear();
      if (r.semeado) app.log.info({ demonstracao: r }, "demonstração semeada no histórico");
      else if (demo.ehDemonstracao() && r.motivo && !/já está no histórico/.test(r.motivo)) app.log.warn(r.motivo);
    } catch (e) {
      app.log.error(e, "não deu para semear a demonstração");
    }
  };
  semear();
  const parar = ctx.eventos.ouvir((ev) => {
    const m = ev.dado as { recurso?: string } | null;
    if (ev.canal === "muda" && m?.recurso === "instalacao") semear();
  });
  ctx.aoFechar.push(parar);
};

export default rotas;
