import { VOCE } from "../dominio/comum.ts";
import { criarServicoFoco } from "../dominio/foco.ts";
import { criarServicoHabitos } from "../dominio/habitos.ts";
import { booleano, consulta, fatia } from "../dominio/rotas.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/** Hábitos e foco (frente domínio). Detalhes em `dominio/habitos.ts` e `dominio/foco.ts`. */
const rotas: ModuloDeRotas = (app, ctx) => {
  const h = criarServicoHabitos(ctx);
  const f = criarServicoFoco(ctx);
  // para as ferramentas de leitura do Claude (habitos_listar e foco_listar): desde a onda 6.4, não há mais notas
  ctx.servicos.set("habitos", h);
  ctx.servicos.set("foco", f);
  fatia(app, ctx, "habitos", () => h.listar(), []);
  fatia(app, ctx, "grade_habitos", () => h.grade(), []);
  fatia(app, ctx, "foco", () => f.listar(), { sessoes: [], total: { pomos: 0, minutos: 0, sequencia: 0, hoje: { pomos: 0, minutos: 0 } } });

  app.get("/api/habitos", async (req) => h.listar({ arquivados: booleano(consulta(req.query).arquivados, "arquivados") ?? false }));
  app.get("/api/habitos/grade", async () => h.grade());
  app.post("/api/habitos", async (req, res) => res.code(201).send(await h.criar(req.body, VOCE)));
  app.post("/api/habitos/exportar", async (_req, res) => res.code(201).send(await h.exportar(VOCE)));
  app.get<{ Params: { id: string } }>("/api/habitos/:id", async (req) => h.obter(req.params.id));
  app.patch<{ Params: { id: string } }>("/api/habitos/:id", async (req) => h.atualizar(req.params.id, req.body, VOCE));
  app.post<{ Params: { id: string } }>("/api/habitos/:id/checkin", async (req) => h.checkin(req.params.id, req.body, VOCE));

  app.get("/api/foco", async (req) => {
    const q = consulta(req.query);
    return f.listar(q.de, q.ate);
  });
  app.post("/api/foco", async (req, res) => res.code(201).send(await f.registrar(req.body, VOCE)));
  app.post("/api/foco/exportar", async (_req, res) => res.code(201).send(await f.exportar(VOCE)));
};

export default rotas;
