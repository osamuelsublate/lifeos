import type { ModuloDeRotas } from "../nucleo/contexto.ts";

const rotas: ModuloDeRotas = (app, ctx) => {
  app.get("/api/saude", async () => ({
    ok: true,
    versao: ctx.versao,
    motor: ctx.config.motor,
    porta: ctx.config.porta,
    iniciadoEm: ctx.iniciadoEm.toISOString(),
  }));
};

export default rotas;
