import { criarServicoAgenda } from "../dominio/agenda.ts";
import { aceitarMultipart, arquivosDoPedido, gravarAnexos } from "../dominio/anexos.ts";
import { VOCE } from "../dominio/comum.ts";
import { booleano, consulta, fatia } from "../dominio/rotas.ts";
import { hoje, somarDias } from "../dominio/tempo.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/**
 * Agenda (frente domínio): agendas, eventos e conflitos. A lista de eventos fica em `/api/agenda/eventos`, porque
 * `/api/eventos` é o SSE global.
 */
const rotas: ModuloDeRotas = async (app, ctx) => {
  const a = criarServicoAgenda(ctx);
  ctx.servicos.set("agenda", a); // a ferramenta mcp__lifeos__lixeira exclui eventos pelo mesmo caminho da tela
  fatia(app, ctx, "agendas", () => a.agendas(), []);
  fatia(
    app,
    ctx,
    "eventos",
    () => {
      const h = hoje(ctx.config.fuso);
      return a.listar({ de: somarDias(h, -35), ate: somarDias(h, 70), expandir: false });
    },
    [],
  );

  app.get("/api/agendas", async () => a.agendas());
  app.post("/api/agendas", async (req, res) => res.code(201).send(await a.criarAgenda(req.body, VOCE)));
  app.post<{ Params: { id: string } }>("/api/agendas/:id", async (req, res) => res.code(201).send(await a.criarAgenda(req.body, VOCE, req.params.id)));
  app.patch<{ Params: { id: string } }>("/api/agendas/:id", async (req) => a.editarAgenda(req.params.id, req.body, VOCE));

  app.get("/api/agenda/eventos", async (req) => {
    const q = consulta(req.query);
    return a.listar({ de: q.de, ate: q.ate, agenda: q.agenda, expandir: booleano(q.expandir, "expandir") ?? true });
  });
  app.post("/api/agenda/eventos", async (req, res) => res.code(201).send(await a.criar(req.body, VOCE)));
  app.get<{ Params: { id: string } }>("/api/agenda/eventos/:id", async (req) => a.obter(req.params.id));
  app.patch<{ Params: { id: string } }>("/api/agenda/eventos/:id", async (req) => a.atualizar(req.params.id, req.body, VOCE));
  app.delete<{ Params: { id: string } }>("/api/agenda/eventos/:id", async (req) => {
    const q = consulta(req.query);
    const corpo = (req.body ?? {}) as { escopo?: string; ocorrencia?: string };
    return a.excluir(req.params.id, { escopo: q.escopo ?? corpo.escopo, ocorrencia: q.ocorrencia ?? corpo.ocorrencia }, VOCE);
  });

  await app.register(async (escopo) => {
    aceitarMultipart(escopo);
    escopo.post<{ Params: { id: string } }>("/api/agenda/eventos/:id/anexos", async (req, res) => {
      const ev = await a.obter(req.params.id);
      const arquivos = await arquivosDoPedido(req);
      const gravados = await gravarAnexos(ctx, "agenda/anexos", ev.id, arquivos, VOCE);
      const novo = await a.anexar(
        req.params.id,
        gravados.map((g) => g.caminho),
        VOCE,
      );
      return res.code(201).send({ ...novo, adicionados: gravados });
    });
  });

  app.get("/api/conflitos", async (req) => {
    const q = consulta(req.query);
    return a.conflitos({ de: q.de, ate: q.ate });
  });
};

export default rotas;
