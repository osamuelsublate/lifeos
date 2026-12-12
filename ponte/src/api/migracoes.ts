import { migrarCofre } from "../cofre/migracoes.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/** Sem rotas: as migrações do cofre (cofre/migracoes.ts) rodam quando a ponte fica pronta. */
const rotas: ModuloDeRotas = (app, ctx) => {
  app.addHook("onReady", async () => {
    try {
      const mudou = await migrarCofre(ctx);
      if (mudou.length) app.log.info({ arquivos: mudou }, "cofre migrado (o terminal livre num pedido seu)");
    } catch (e) {
      app.log.error(e, "migração do cofre");
    }
  });
};

export default rotas;
