import { z } from "zod";
import { moduloDeExecucoes } from "../execucoes/modulo.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { naoAchou } from "../nucleo/erros.ts";

const Filtros = z.object({
  estado: z.enum(["pendente", "resolvidas", "aprovada", "recusada", "cancelada"]).optional(),
  execucao: z.string().optional(),
  limite: z.coerce.number().int().min(1).max(1000).optional(),
});
const Id = z.object({ id: z.string().min(1) });
const Decisao = z.object({
  decisao: z.enum(["aprovar", "recusar"], { message: "a decisão é aprovar ou recusar" }),
  entradaEditada: z.record(z.string(), z.unknown()).optional(),
  nota: z.string().max(4000).optional(),
  /** Numa aprovação do tipo "pergunta": a resposta. */
  resposta: z.unknown().optional(),
});

/**
 * Aprovações (prompt §5, tipo C): o que uma rotina (ou tarefa, ou a publicação de um artefato) parou para você decidir.
 * `:id` aceita o id da aprovação (`ap-<n>`) ou o número da execução, como as rotas do front (`#/aprovacoes/<id>`).
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const { aprovacoes } = moduloDeExecucoes(app, ctx);

  app.get("/api/aprovacoes", async (req) => aprovacoes.listar(Filtros.parse(req.query ?? {})));

  app.get("/api/aprovacoes/:id", async (req) => {
    const ap = aprovacoes.achar(Id.parse(req.params).id);
    if (!ap) throw naoAchou("Não há aprovação com este número.");
    return ap;
  });

  // aprovar, aprovar com edição (`entradaEditada`), recusar com nota; devolve a aprovação gravada.
  // `interrompida: true` quando a ponte reiniciou depois da parada: a decisão fica guardada e vale no
  // "Rodar de novo com esta decisão" (POST /api/execucoes/:id/reexecutar).
  app.post("/api/aprovacoes/:id", async (req) => {
    const { id } = Id.parse(req.params);
    const d = Decisao.parse(req.body ?? {});
    return aprovacoes.decidir(id, {
      decisao: d.decisao,
      ...(d.entradaEditada ? { entradaEditada: d.entradaEditada } : {}),
      ...(d.nota ? { nota: d.nota } : {}),
      ...(d.resposta !== undefined ? { resposta: d.resposta } : {}),
    });
  });
};

export default rotas;
