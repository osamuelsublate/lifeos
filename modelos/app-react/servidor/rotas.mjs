// A API do app, embaixo de <base>api/. Cada rota devolve JSON; um erro que a pessoa pode corrigir é um 400 com
// { ok: false, erro: "o que fazer" } em pt-BR (a tela mostra a mensagem).

/** @param {import("fastify").FastifyInstance} api @param {{ db: import("node:sqlite").DatabaseSync }} opcoes */
export async function rotas(api, { db }) {
  api.get("/oi", async () => ({ ok: true, mensagem: "Oi do servidor do app", hora: new Date().toISOString(), banco: !!db }));
}
