import { z } from "zod";
import { moduloDeExecucoes } from "../execucoes/modulo.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { invalido, naoAchou } from "../nucleo/erros.ts";

const Filtros = z.object({
  tipo: z.string().optional(),
  dominio: z.string().optional(),
  q: z.string().optional(),
  lida: z.enum(["0", "1", "true", "false"]).optional(),
  execucao: z.string().optional(),
  limite: z.coerce.number().int().min(1).max(5000).optional(),
});
const Id = z.object({ id: z.string().min(1) });
const Lidas = z.object({ ids: z.array(z.string()).optional() }).default({});
const Ajuste = z.object({ texto: z.string().trim().min(1, "diga o que mudar") });

/**
 * Entregas (prompt §5): o resultado de cada skill ou rotina. Ler e marcar é tipo A; pedir ajuste abre uma execução (B).
 * `:id` aceita o id da entrega ou o da execução (`#/entregas/<id da execução>` no front).
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const { entregas, execucoes } = moduloDeExecucoes(app, ctx);

  app.get("/api/entregas", async (req) => {
    const f = Filtros.parse(req.query ?? {});
    return entregas.listar({
      ...(f.tipo ? { tipo: f.tipo } : {}),
      ...(f.dominio ? { dominio: f.dominio } : {}),
      ...(f.q ? { q: f.q } : {}),
      ...(f.execucao ? { execucao: f.execucao } : {}),
      ...(f.lida ? { lida: f.lida === "1" || f.lida === "true" } : {}),
      ...(f.limite ? { limite: f.limite } : {}),
    });
  });

  app.get("/api/entregas/:id", async (req) => {
    const e = entregas.achar(Id.parse(req.params).id);
    if (!e) throw naoAchou("Esta entrega não existe.");
    return e;
  });

  app.post("/api/entregas/lidas", async (req) => {
    const { ids } = Lidas.parse(req.body ?? {});
    return { marcadas: entregas.marcarTodas(ids) };
  });

  app.post("/api/entregas/:id/lida", async (req) => {
    const e = entregas.marcarLida(Id.parse(req.params).id);
    if (!e) throw naoAchou("Esta entrega não existe.");
    return e;
  });

  // "Não era bem isso? Pedir ajuste": uma execução nova, no mesmo modelo e com a mesma origem
  app.post("/api/entregas/:id/ajuste", async (req, res) => {
    const e = entregas.achar(Id.parse(req.params).id);
    if (!e) throw naoAchou("Esta entrega não existe.");
    const r = Ajuste.safeParse(req.body ?? {});
    if (!r.success) throw invalido("Diga o que mudar: mais curto, outro dia, incluir…");
    const ex = execucoes.ajustar(e.execucao, r.data.texto);
    return res.code(201).send(execucoes.paraLoja(ex));
  });
};

export default rotas;
