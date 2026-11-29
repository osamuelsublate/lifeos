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
    // as fatias que leem o cofre esperam o disco: todas ao mesmo tempo, e o estado sai na ordem em que se registraram
    const fatias = [...ctx.servicos].filter(([chave]) => chave.startsWith("estado:"));
    const ms: Record<string, number> = {};
    const valores = await Promise.all(
      fatias.map(async ([chave, f]) => {
        const t0 = performance.now();
        const v = await (f as FatiaDoEstado)(ctx);
        ms[chave.slice(7)] = Math.round(performance.now() - t0);
        return v;
      }),
    );
    fatias.forEach(([chave], k) => (estado[chave.slice(7)] = valores[k]));
    // com LIFEOS_LOG=debug, quanto cada fatia levou (a medida do "estado leve")
    app.log.debug({ fatias: ms }, "GET /api/estado: tempo de cada fatia (ms)");
    return estado;
  });
};

export default rotas;
