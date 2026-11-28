import type { Contexto, ModuloDeRotas } from "../nucleo/contexto.ts";

/**
 * `GET /api/estado`: tudo o que é leve, de uma vez, para a loja hidratar antes do primeiro desenho.
 *
 * Cada módulo contribui com a sua fatia registrando uma função em `ctx.servicos` com a chave `estado:<recurso>`
 * (ex.: `estado:tarefas`). Assim nenhuma frente mexe neste arquivo.
 */
export type FatiaDoEstado = (ctx: Contexto) => unknown | Promise<unknown>;

export function registrarFatia(ctx: Contexto, recurso: string, f: FatiaDoEstado) {
  ctx.servicos.set(`estado:${recurso}`, f);
}

const rotas: ModuloDeRotas = (app, ctx) => {
  app.get("/api/estado", async () => {
    const estado: Record<string, unknown> = { agora: Date.now(), fuso: ctx.config.fuso, motor: ctx.config.motor };
    for (const [chave, f] of ctx.servicos) {
      if (!chave.startsWith("estado:")) continue;
      estado[chave.slice(7)] = await (f as FatiaDoEstado)(ctx);
    }
    return estado;
  });
};

export default rotas;
