/**
 * A ponte dos testes de navegador do uso do plano em %: a ponte de verdade (`criarServidor`), com um motor do Claude
 * de teste. Nada chama o Claude: as execuções vão para o MotorSimulado e `lerUsoDoPlano` responde a forma real do
 * `/usage` (conferida em 30/11/2026) com números do teste: a semana começa em 12% e cada execução sobe 2 pontos (a
 * sessão de 5 h, 5). O motor vira "claude" só depois de a ponte subir, para nenhum gancho do motor de verdade rodar.
 *
 * Rodado por `casca-ajuda.ts` (opção `servidor`) com `tsx`, com as variáveis LIFEOS_* de uma ponte isolada.
 */
import type { EventoDoMotor, ExecucaoEmCurso, Motor, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { HOST, lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import type { ServicoUso } from "../../ponte/src/uso/servico.ts";

const config = lerConfig();
const { app, ctx } = await criarServidor({ config });
const simulado = ctx.servicos.get("motor:simulado") as Motor;

const plano = { semana: 12, sessao: 30 };
const hora = Math.floor(Date.now() / 36e5) * 36e5;
const resposta = () => ({
  session: { total_cost_usd: 0, total_api_duration_ms: 0, total_duration_ms: 0, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
  subscription_type: "max",
  rate_limits_available: true,
  rate_limits: {
    five_hour: { utilization: plano.sessao, resets_at: new Date(hora + 3 * 36e5).toISOString() },
    seven_day: { utilization: plano.semana, resets_at: new Date(hora + 3 * 864e5).toISOString() },
    seven_day_opus: { utilization: 7, resets_at: new Date(hora + 3 * 864e5).toISOString() },
    seven_day_sonnet: null,
    model_scoped: [{ display_name: "Fable", utilization: 4, resets_at: new Date(hora + 3 * 864e5).toISOString() }],
  },
  behaviors: null,
});

const claudeDeTeste: Motor & { lerUsoDoPlano: () => Promise<unknown> } = {
  nome: "claude",
  async lerUsoDoPlano() {
    return resposta();
  },
  async *executar(em: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncIterable<EventoDoMotor> {
    plano.semana += 2;
    plano.sessao += 5;
    yield* simulado.executar(em, sinal, servicos);
  },
};

await app.listen({ host: HOST, port: config.porta });
ctx.servicos.set("motor:claude", claudeDeTeste);
ctx.config.motor = "claude";
await (ctx.servicos.get("uso") as ServicoUso).plano.ler();
console.log(`pronta em http://${HOST}:${config.porta}`);
const fechar = async () => {
  await app.close();
  process.exit(0);
};
process.on("SIGTERM", fechar);
process.on("SIGINT", fechar);
