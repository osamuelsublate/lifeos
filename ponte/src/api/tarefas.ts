import type { ServicoTarefas } from "../contrato/servicos.ts";
import { aceitarMultipart, arquivosDoPedido, gravarAnexos } from "../dominio/anexos.ts";
import { VOCE } from "../dominio/comum.ts";
import { booleano, consulta, fatia } from "../dominio/rotas.ts";
import { criarServicoTarefas } from "../dominio/tarefas.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/** Tarefas e listas (frente domínio). Detalhes em `dominio/tarefas.ts`. */
const rotas: ModuloDeRotas = async (app, ctx) => {
  const t = criarServicoTarefas(ctx);
  // `listar` e `listas`: os lembretes e o e-mail leem as tarefas do banco por aqui (desde a onda 6.3, não há mais notas)
  const paraOClaude: ServicoTarefas & Pick<typeof t, "listar" | "listas" | "exportar"> = {
    criar: async (c, a) => t.criar(c, a),
    atualizar: async (id, c, a) => t.atualizar(id, c, a),
    listar: (f) => t.listar(f),
    listas: (o) => t.listas(o),
    exportar: (a) => t.exportar(a),
  };
  ctx.servicos.set("tarefas", paraOClaude);
  fatia(app, ctx, "tarefas", () => t.listar(), []);
  fatia(app, ctx, "listas", () => t.listas(), []);

  app.get("/api/tarefas", async (req) => {
    const q = consulta(req.query);
    return t.listar({ lista: q.lista, feita: booleano(q.feita, "feita"), de: q.de, ate: q.ate });
  });
  app.post("/api/tarefas", async (req, res) => res.code(201).send(await t.criar(req.body, VOCE)));
  app.post("/api/tarefas/exportar", async (_req, res) => res.code(201).send(await t.exportar(VOCE)));
  app.get<{ Params: { id: string } }>("/api/tarefas/:id", async (req) => t.obter(req.params.id));
  app.patch<{ Params: { id: string } }>("/api/tarefas/:id", async (req) => t.atualizar(req.params.id, req.body, VOCE));
  app.delete<{ Params: { id: string } }>("/api/tarefas/:id", async (req) => t.excluir(req.params.id, VOCE));

  await app.register(async (escopo) => {
    aceitarMultipart(escopo);
    escopo.post<{ Params: { id: string } }>("/api/tarefas/:id/anexos", async (req, res) => {
      const tarefa = await t.obter(req.params.id);
      const arquivos = await arquivosDoPedido(req);
      const gravados = await gravarAnexos(ctx, "tarefas/anexos", String(tarefa.id), arquivos, VOCE);
      const nova = await t.anexar(
        req.params.id,
        gravados.map((g) => g.caminho),
        VOCE,
      );
      return res.code(201).send({ ...nova, adicionados: gravados });
    });
  });

  app.get("/api/listas", async (req) => t.listas({ arquivadas: booleano(consulta(req.query).arquivadas, "arquivadas") ?? true }));
  app.post("/api/listas", async (req, res) => res.code(201).send(await t.criarLista(req.body, VOCE)));
  app.patch<{ Params: { id: string } }>("/api/listas/:id", async (req) => t.editarLista(req.params.id, req.body, VOCE));
};

export default rotas;
