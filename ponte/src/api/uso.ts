import { z } from "zod";
import { moduloDeExecucoes } from "../execucoes/modulo.ts";
import type { Contexto, ModuloDeRotas } from "../nucleo/contexto.ts";
import { ServicoUso } from "../uso/servico.ts";
import { registrarFatia } from "./estado.ts";

/** O serviço de uso (um por contexto), com o gancho dos tetos já ligado nas execuções. */
export function usoDe(ctx: Contexto): ServicoUso {
  const ja = ctx.servicos.get("uso") as ServicoUso | undefined;
  if (ja) return ja;
  const uso = new ServicoUso(ctx);
  ctx.servicos.set("uso", uso);
  return uso;
}

const Consulta = z.object({ periodo: z.enum(["7", "30", "mes"]).default("7") });

/**
 * Uso do plano (prompt §8.12): `GET /api/uso?periodo=7|30|mes` devolve os agregados (por execução, por skill, por
 * modelo e por dia, com o cache), os tetos e o `plano` (só com um `SDKRateLimitEvent`). O custo vai rotulado como
 * estimativa. A fatia `uso` do `/api/estado` é a forma de `loja.uso`, com `plano` junto.
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const { execucoes } = moduloDeExecucoes(app, ctx);
  const uso = usoDe(ctx);
  if (!execucoes.ganchos.includes(uso)) execucoes.ganchos.push(uso);
  registrarFatia(ctx, "uso", () => uso.fatia());

  app.get("/api/uso", async (req) => {
    const { periodo } = Consulta.parse(req.query ?? {});
    return uso.uso(periodo);
  });
};

export default rotas;
