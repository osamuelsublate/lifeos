import { z } from "zod";
import { hoje, instanteDe } from "../dominio/tempo.ts";
import { moduloDeExecucoes } from "../execucoes/modulo.ts";
import type { Contexto, ModuloDeRotas } from "../nucleo/contexto.ts";
import { ServicoUso } from "../uso/servico.ts";
import { registrarFatia } from "./estado.ts";

/** O serviço de uso (um por contexto), com o gancho (roteador de modelo e medição) já ligado nas execuções. */
export function usoDe(ctx: Contexto): ServicoUso {
  const ja = ctx.servicos.get("uso") as ServicoUso | undefined;
  if (ja) return ja;
  const uso = new ServicoUso(ctx);
  ctx.servicos.set("uso", uso);
  return uso;
}

const Consulta = z.object({ periodo: z.enum(["7", "30", "mes"]).default("7") });

/**
 * Uso do plano (prompt §8.12), em % do plano: `GET /api/uso?periodo=7|30|mes` devolve as janelas do plano (`limites`:
 * sessão de 5 h, semana, por modelo, da leitura do `/usage` do Claude Code), "o que mais usou nesta semana" (`maisUsou`),
 * os agregados com o % de cada execução (≈) e o custo como campo secundário (estimativa), e o aviso da semana (sem trava).
 * `POST /api/uso/ler` pede uma leitura do plano agora (sem chamar o modelo). A fatia `uso` do `/api/estado` é a forma
 * de `loja.uso`, com os `limites` junto.
 *
 * Com o motor do Claude (fora dos testes), a ponte lê o plano ao subir e a cada 5 min enquanto houver execução no dia.
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const { execucoes } = moduloDeExecucoes(app, ctx);
  const uso = usoDe(ctx);
  if (!execucoes.ganchos.includes(uso)) execucoes.ganchos.push(uso);
  uso.anotar ??= (id, campos) => execucoes.anotar(id, campos);
  registrarFatia(ctx, "uso", () => uso.fatia());

  if (!process.env.VITEST) {
    const execucoesHoje = () => {
      const de = instanteDe(hoje(ctx.config.fuso), "00:00", ctx.config.fuso);
      return !!ctx.db.prepare("SELECT 1 FROM execucoes WHERE inicio >= ? LIMIT 1").get(de);
    };
    app.addHook("onReady", async () => uso.plano.iniciar(execucoesHoje));
    app.addHook("onClose", async () => uso.plano.parar());
  }

  app.get("/api/uso", async (req) => {
    const { periodo } = Consulta.parse(req.query ?? {});
    return uso.uso(periodo);
  });

  app.post("/api/uso/ler", async () => {
    await uso.plano.ler(Date.now());
    return { limites: uso.limites() };
  });
};

export default rotas;
