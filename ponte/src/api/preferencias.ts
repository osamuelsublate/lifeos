import { VOCE } from "../dominio/comum.ts";
import { criarServicoPreferencias } from "../dominio/preferencias.ts";
import { fatia } from "../dominio/rotas.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/** Preferências de interface em `.lifeos/preferencias.json` (frente domínio): merge raso por chave. */
const rotas: ModuloDeRotas = (app, ctx) => {
  const p = criarServicoPreferencias(ctx);
  fatia(app, ctx, "preferencias", () => p.ler(), {});
  app.get("/api/preferencias", async () => p.ler());
  app.put("/api/preferencias", async (req) => p.gravar(req.body, VOCE));
};

export default rotas;
