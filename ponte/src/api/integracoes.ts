import { z } from "zod";
import { NovaAcao } from "../contrato/acoes.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido, naoAchou } from "../nucleo/erros.ts";
import { ORIENTACAO, type RecursoDeConector } from "../integracoes/conectores.ts";
import { montarIntegracoes, resumoDosConectores } from "../integracoes/index.ts";

/**
 * As rotas da frente integrações (Google Agenda, Gmail e outros, sempre pelos conectores do Claude):
 * a fila de ações, os espelhos, o e-mail e Configurações → Conectores.
 */

const Recurso = z.enum(["agenda", "email"]);
const PedidoDeAtualizacao = z
  .object({
    motivo: z.enum(["abrir", "manual"]).default("abrir"),
    de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .default({ motivo: "abrir" });

const ConsultaDoEmail = z.object({
  pasta: z.string().optional(),
  grupo: z.string().optional(),
  dominio: z.string().optional(),
  q: z.string().max(200).optional(),
  pagina: z.coerce.number().int().min(1).optional(),
  porPagina: z.coerce.number().int().min(1).max(200).optional(),
});

const rotas: ModuloDeRotas = (app, ctx) => {
  const it = montarIntegracoes(ctx);
  // depois de todos os módulos (o motor-claude registra `conectores:descobertos`): os adiados que venceram com a ponte
  // desligada voltam agora, e o timer do próximo fica armado
  app.addHook("onReady", async () => it.email.processarAdiados());

  // ---------------------------------------------------------------- ações
  app.get("/api/acoes", async (req) => {
    const { estado } = z.object({ estado: z.string().optional() }).parse(req.query ?? {});
    const lista = estado === "pendentes" ? it.acoes.pendentes() : it.acoes.recentes(200);
    return { acoes: estado && estado !== "pendentes" ? lista.filter((a) => a.estado === estado) : lista };
  });

  app.post("/api/acoes", async (req) => {
    const a = it.acoes.enfileirar(NovaAcao.parse(req.body ?? {}));
    if (a.estado === "falhou") throw new ErroDaPonte(409, "sem_conector", a.erro ?? "Não deu.");
    return a;
  });

  app.get("/api/acoes/:id", async (req) => {
    const a = it.acoes.obter((req.params as { id: string }).id);
    if (!a) throw naoAchou("Ação não encontrada.");
    return a;
  });

  // ---------------------------------------------------------------- espelhos
  app.get("/api/espelho/:recurso", async (req) => {
    const recurso = Recurso.parse((req.params as { recurso: string }).recurso) as RecursoDeConector;
    return {
      ...it.espelhos.estado(recurso),
      conector: it.conectores.servidorPara(recurso)?.id ?? null,
      ...(recurso === "agenda" ? { meses: it.espelhos.mesesDaAgenda() } : {}),
    };
  });

  app.get("/api/espelho/agenda/:mes", async (req) => {
    const dado = await it.espelhos.lerAgenda((req.params as { mes: string }).mes);
    if (dado === null) throw naoAchou("Ainda não há espelho da agenda para este mês.");
    return dado;
  });

  app.post("/api/espelho/:recurso/atualizar", async (req) => {
    const recurso = Recurso.parse((req.params as { recurso: string }).recurso) as RecursoDeConector;
    const p = PedidoDeAtualizacao.parse(req.body ?? {});
    const args = recurso === "agenda" && (p.de || p.ate) ? { ...(p.de ? { de: p.de } : {}), ...(p.ate ? { ate: p.ate } : {}) } : undefined;
    return it.espelhos.atualizar(recurso, p.motivo, args);
  });

  // ---------------------------------------------------------------- e-mail
  app.get("/api/email/caixas", async () => it.email.caixas());

  app.get("/api/email", async (req) => it.email.listar(ConsultaDoEmail.parse(req.query ?? {})));

  app.post("/api/email/acoes", async (req) => it.email.aplicar(req.body ?? {}));

  app.post("/api/email/enviar", async (req) => it.email.enviar(req.body ?? {}));

  app.post("/api/email/rascunhos", async (req) => it.email.rascunho(req.body ?? {}));

  app.get("/api/email/:id", async (req) => it.email.obter((req.params as { id: string }).id));

  app.post("/api/email/:id/tarefa", async (req) => it.email.virarTarefa((req.params as { id: string }).id));

  // ---------------------------------------------------------------- conectores
  app.get("/api/conectores", async () => ({
    conectores: it.conectores.listar(),
    resumo: resumoDosConectores(it.conectores),
    orientacao: ORIENTACAO,
  }));

  app.post("/api/conectores/:id/ligar", async (req) => {
    const { ligado } = z.object({ ligado: z.boolean().default(true) }).parse(req.body ?? {});
    const id = (req.params as { id: string }).id;
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) throw invalido("Conector inválido.");
    const c = await it.conectores.ligar(id, ligado);
    if (!c) throw naoAchou("Este conector não está entre os que o Claude vê. " + ORIENTACAO);
    ctx.eventos.mudou({ recurso: "conectores", id: c.id, op: "mudou", dado: c });
    return c;
  });
};

export default rotas;
