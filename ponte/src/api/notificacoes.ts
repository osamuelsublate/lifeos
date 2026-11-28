import { z } from "zod";
import { moduloDeExecucoes } from "../execucoes/modulo.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

const Filtros = z.object({
  limite: z.coerce.number().int().min(1).max(1000).optional(),
  naoLidas: z.enum(["0", "1", "true", "false"]).optional(),
});
const Lidas = z.object({ ids: z.array(z.number().int()).optional() }).default({});

/** Notificações (prompt §5, tipo A): o sino. A forma é a de `loja.notificacoes`: `{ txt, quando, lida, rota }`. */
const rotas: ModuloDeRotas = (app, ctx) => {
  const { notificacoes } = moduloDeExecucoes(app, ctx);

  app.get("/api/notificacoes", async (req) => {
    const f = Filtros.parse(req.query ?? {});
    return notificacoes.listar({ ...(f.limite ? { limite: f.limite } : {}), naoLidas: f.naoLidas === "1" || f.naoLidas === "true" });
  });

  // abrir o sino marca todas como lidas (ou só `ids`)
  app.post("/api/notificacoes/lidas", async (req) => {
    const { ids } = Lidas.parse(req.body ?? {});
    return { marcadas: notificacoes.marcarLidas(ids) };
  });

  // Configurações → Notificações → "Mandar um aviso de teste"
  app.post("/api/notificacoes/teste", async (_req, res) =>
    res.code(201).send(notificacoes.criar({ txt: "<b>Aviso de teste</b><br>É assim que o LifeOS avisa quando algo fica pronto.", rota: "entregas", tipo: "teste" })),
  );
};

export default rotas;
