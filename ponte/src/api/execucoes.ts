import type { ServerResponse } from "node:http";
import { z } from "zod";
import { EstadoDaExecucao, PedidoDeExecucao } from "../contrato/execucao.ts";
import { moduloDeExecucoes } from "../execucoes/modulo.ts";
import type { RegistroDeEvento } from "../execucoes/execucoes.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { conflito, naoAchou } from "../nucleo/erros.ts";

const Filtros = z.object({
  skill: z.string().optional(),
  estado: EstadoDaExecucao.optional(),
  q: z.string().optional(),
  rotina: z.string().optional(),
  limite: z.coerce.number().int().min(1).max(1000).optional(),
});
const Id = z.object({ id: z.string().min(1) });
const Reexecutar = z
  .object({
    decisao: z.enum(["aprovar", "recusar"]).optional(),
    entradaEditada: z.record(z.string(), z.unknown()).optional(),
    nota: z.string().optional(),
  })
  .default({});
const Responder = z.object({ pergunta: z.string().optional(), respostas: z.unknown() }).refine((r) => r.respostas !== undefined, {
  message: "mande as respostas",
  path: ["respostas"],
});

/**
 * Execuções (prompt §5, tipo B): abrir, listar, ver, o SSE da execução, cancelar, rodar de novo, responder.
 * A forma é a da `loja` do protótipo (`montar()`), com `entrega` já resolvida para o objeto.
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  const { execucoes } = moduloDeExecucoes(app, ctx);
  const doId = (id: string) => {
    const ex = execucoes.obter(id);
    if (!ex) throw naoAchou("Esta execução não existe.");
    return ex;
  };

  app.post("/api/execucoes", async (req, res) => {
    const pedido = PedidoDeExecucao.parse(req.body ?? {});
    const ex = execucoes.abrir(pedido);
    return res.code(201).send(execucoes.paraLoja(ex));
  });

  app.get("/api/execucoes", async (req) => {
    const f = Filtros.parse(req.query ?? {});
    return execucoes.listar(f).map((ex) => execucoes.paraLoja(ex));
  });

  app.get("/api/execucoes/:id", async (req) => {
    const { id } = Id.parse(req.params);
    const ex = execucoes.obter(id);
    if (ex) return execucoes.paraLoja(ex);
    // uma entrega da própria ponte, sem execução do Claude (ex.: o relatório da migração de tarefas e hábitos para o
    // banco, `execucao: "migracao-banco"`): a tela que busca a execução da entrega recebe uma execução "do LifeOS", feita
    const l = ctx.db.prepare("SELECT id FROM entregas WHERE execucao = ? ORDER BY rowid DESC LIMIT 1").get(id) as { id: string } | undefined;
    if (!l) throw naoAchou("Esta execução não existe.");
    const entrega = execucoes.entregaDaLoja(l.id);
    return { id, titulo: entrega?.titulo ?? "LifeOS", fluxo: "lifeos", origem: "sistema", gatilho: "LifeOS", modelo: null, esforco: null, estado: "feito", inicio: null, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [], entrega };
  });

  app.post("/api/execucoes/:id/cancelar", async (req) => {
    const ex = doId(Id.parse(req.params).id);
    if (!execucoes.cancelar(ex.id)) throw conflito("Esta execução já terminou: não há o que cancelar.");
    return execucoes.paraLoja(execucoes.obter(ex.id)!);
  });

  app.post("/api/execucoes/:id/reexecutar", async (req, res) => {
    const ex = doId(Id.parse(req.params).id);
    const corpo = Reexecutar.parse(req.body ?? {});
    const nova = execucoes.reexecutar(
      ex.id,
      corpo.decisao ? { decisao: corpo.decisao, ...(corpo.entradaEditada ? { entradaEditada: corpo.entradaEditada } : {}), ...(corpo.nota ? { nota: corpo.nota } : {}) } : undefined,
    );
    return res.code(201).send(execucoes.paraLoja(nova));
  });

  app.post("/api/execucoes/:id/responder", async (req) => {
    const { id } = Id.parse(req.params);
    const r = Responder.parse(req.body ?? {});
    return execucoes.paraLoja(execucoes.responder(id, { ...(r.pergunta ? { pergunta: r.pergunta } : {}), respostas: r.respostas }));
  });

  // o SSE de uma execução: todo o passo a passo desde o começo (de `eventos_execucao`), depois ao vivo.
  // Sem nome de evento (o front usa `onmessage`); `id:` é o `seq`, para retomar com `Last-Event-ID`.
  const abertos = new Set<ServerResponse>();
  ctx.aoFechar.push(() => {
    for (const r of abertos) r.end();
    abertos.clear();
  });
  app.get("/api/execucoes/:id/eventos", (req, res) => {
    const { id } = Id.parse(req.params);
    if (!execucoes.existe(id)) throw naoAchou("Esta execução não existe.");
    res.hijack();
    const raw = res.raw;
    raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    });
    abertos.add(raw);
    let ultimo = Number(req.headers["last-event-id"] ?? 0);
    if (!Number.isFinite(ultimo) || ultimo < 0) ultimo = 0;
    const mandar = (r: RegistroDeEvento) => {
      if (r.seq <= ultimo) return;
      ultimo = r.seq;
      raw.write(`id: ${r.seq}\ndata: ${JSON.stringify(r)}\n\n`);
    };
    raw.write(`retry: 2000\n\n`);
    for (const r of execucoes.eventosDe(id, ultimo)) mandar(r);
    const parar = execucoes.ouvir(id, mandar);
    const pulso = setInterval(() => raw.write(`: pulso\n\n`), 15000);
    req.raw.on("close", () => {
      clearInterval(pulso);
      parar();
      abertos.delete(raw);
    });
  });
};

export default rotas;
