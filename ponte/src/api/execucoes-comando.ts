import { z } from "zod";
import type { ExecucaoEmCurso, Execucao, PedidoDeExecucao } from "../contrato/execucao.ts";
import { comandoEquivalente } from "../motor/claude/prompt.ts";
import { MAX_TURNOS_PADRAO, TETO_PADRAO_USD } from "../motor/claude/motor.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { naoAchou } from "../nucleo/erros.ts";

/**
 * `GET /api/execucoes/:id/comando` (tipo A, só lê): o "comando equivalente" da página de uma execução (doc 09 §5.3,
 * prompt §6.6), o `claude -p "…" --model … --max-budget-usd … --max-turns …` que faria o mesmo no terminal, com o teto
 * e o limite de turnos que valem para esta execução (o da rotina, se for de rotina; senão o padrão do motor).
 *
 * Sai do mesmo `comandoEquivalente` do motor real: o pedido e o `extra` vêm da linha da execução no SQLite.
 */

interface MotorComComando {
  comandoEquivalente(ex: ExecucaoEmCurso): string;
}

const Id = z.object({ id: z.string().min(1) });

const rotas: ModuloDeRotas = (app, ctx) => {
  app.get("/api/execucoes/:id/comando", async (req) => {
    const { id } = Id.parse(req.params);
    const l = ctx.db.prepare("SELECT pedido, extra, dados FROM execucoes WHERE id = ?").get(id) as { pedido: string; extra: string; dados: string } | undefined;
    if (!l) throw naoAchou("Esta execução não existe.");
    const pedido = JSON.parse(l.pedido) as PedidoDeExecucao;
    const extra = (JSON.parse(l.extra || "{}") ?? {}) as { teto?: number; maxTurnos?: number };
    const execucao = JSON.parse(l.dados) as Execucao;
    const teto = extra.teto ?? execucao.teto ?? TETO_PADRAO_USD;
    const maxTurnos = extra.maxTurnos ?? MAX_TURNOS_PADRAO;
    const em: ExecucaoEmCurso = {
      execucao,
      pedido,
      colunas: { livre: [], aprovacao: [], nunca: [] },
      opcoes: { teto, maxTurnos },
    };
    const motor = ctx.servicos.get("motor:claude") as MotorComComando | undefined;
    const comando = motor?.comandoEquivalente ? motor.comandoEquivalente(em) : comandoEquivalente(em, { teto, maxTurnos });
    return { comando, teto, maxTurnos, modelo: pedido.modelo };
  });
};

export default rotas;
