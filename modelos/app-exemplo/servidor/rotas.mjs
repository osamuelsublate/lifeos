// A API do app de exemplo, embaixo de <base>api/ (feito com o modelo modelos/app-react):
//   GET    oi         um JSON de "oi" (a verificação de saúde usa)
//   GET    itens      { itens: [{ id, texto, criado_em }] }, do mais novo para o mais velho
//   POST   itens      { texto } (obrigatório, até 200 caracteres) → 201 { item }; vazio dá 400 "Escreva alguma coisa"
//   DELETE itens/:id  → { ok: true }; 404 se o item não existe mais
//   GET    publica    a rota pública (sai pela internet; exige a chave em X-API-Key): um "oi" com quantos itens há
//   POST   publica    { texto } → 201 { item }: uma automação de fora cria um item (as mesmas regras do POST itens)
// A tabela `itens` vem da migração servidor/migracoes/001-itens.sql, que o LifeOS aplica antes de subir.

const MAXIMO = 200;

/** @param {import("fastify").FastifyInstance} api @param {{ db: import("node:sqlite").DatabaseSync }} opcoes */
export async function rotas(api, { db }) {
  const listar = db.prepare("SELECT id, texto, criado_em FROM itens ORDER BY id DESC LIMIT 500");
  const criar = db.prepare("INSERT INTO itens (texto, criado_em) VALUES (?, ?) RETURNING id, texto, criado_em");
  const apagar = db.prepare("DELETE FROM itens WHERE id = ?");

  api.get("/oi", async () => ({ ok: true, app: "exemplo", mensagem: "Oi do app de exemplo", hora: new Date().toISOString() }));

  api.get("/itens", async () => ({ itens: listar.all() }));

  /** @param {import("fastify").FastifyRequest} req @param {import("fastify").FastifyReply} res */
  const novoItem = async (req, res) => {
    const corpo = /** @type {{ texto?: unknown } | null} */ (req.body);
    const texto = typeof corpo?.texto === "string" ? corpo.texto.trim() : "";
    if (!texto) return res.code(400).send({ ok: false, erro: "Escreva alguma coisa" });
    if (texto.length > MAXIMO) return res.code(400).send({ ok: false, erro: `No máximo ${MAXIMO} caracteres (tem ${texto.length})` });
    return res.code(201).send({ item: criar.get(texto, new Date().toISOString()) });
  };
  api.post("/itens", novoItem);

  // a rota pública (rotas.publicas no lifeos-app.json): o servidor já conferiu a chave em X-API-Key
  const contar = db.prepare("SELECT count(*) AS n FROM itens");
  api.get("/publica", async () => ({ ok: true, app: "exemplo", mensagem: "Oi da internet", itens: Number(/** @type {{ n: number }} */ (contar.get()).n) }));
  api.post("/publica", novoItem);

  api.delete("/itens/:id", async (req, res) => {
    const id = Number(/** @type {{ id: string }} */ (req.params).id);
    if (!Number.isInteger(id) || apagar.run(id).changes === 0) return res.code(404).send({ ok: false, erro: "Esse item não existe mais. Recarregue a lista." });
    return { ok: true };
  });
}
