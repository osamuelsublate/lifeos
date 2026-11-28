import { VOCE } from "../dominio/comum.ts";
import { criarServicoDiario } from "../dominio/diario.ts";
import { consulta, fatia } from "../dominio/rotas.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/** Diário (frente domínio). O `PUT` é da tela: o Claude não o chama (o texto é da pessoa). */
const rotas: ModuloDeRotas = (app, ctx) => {
  const d = criarServicoDiario(ctx);
  fatia(app, ctx, "diario", () => d.listar(), []);

  app.get("/api/diario", async (req) => {
    const q = consulta(req.query);
    return d.listar(q.de, q.ate);
  });
  app.get<{ Params: { data: string } }>("/api/diario/:data", async (req) => d.obter(req.params.data));
  app.put<{ Params: { data: string } }>("/api/diario/:data", async (req) => d.gravar(req.params.data, req.body, VOCE));
};

export default rotas;
