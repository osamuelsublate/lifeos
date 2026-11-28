import { z } from "zod";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { prepararCofre } from "../cofre/index.ts";
import { estadoDaInstalacao, instalar } from "../cofre/instalacao.ts";

/** A primeira vez (prompt §11.1): `GET /api/instalacao` diz o que falta; `POST` escolhe a pasta e prepara o cofre. */
const rotas: ModuloDeRotas = (app, ctx) => {
  prepararCofre(ctx, { log: app.log });

  app.get("/api/instalacao", async () => estadoDaInstalacao(ctx));

  app.post("/api/instalacao", async (req) => {
    const b = z
      .object({ pasta: z.string().min(1, "escolha a pasta do cofre"), comeco: z.enum(["vazio", "demonstracao"]).default("vazio") })
      .parse(req.body ?? {});
    return instalar(ctx, b);
  });
};

export default rotas;
