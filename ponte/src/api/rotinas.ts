import { z } from "zod";
import { agendadorDe, AVISO_DAS_ROTINAS } from "../agendador/agendador.ts";
import { agParaQuando, type Ag } from "../agendador/quando.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido, naoAchou } from "../nucleo/erros.ts";
import { registrarFatia } from "./estado.ts";

/**
 * Rotinas (tipo A; "rodar agora" abre uma execução de rotina, tipo C):
 * `GET /api/rotinas` · `GET/PUT /api/rotinas/:id` · `POST /api/rotinas` · `POST /api/rotinas/:id/ligar` ·
 * `POST /api/rotinas/:id/pausar` · `POST /api/rotinas/:id/rodar`.
 *
 * O corpo aceita os campos do arquivo (`quando`, `teto_usd`, `aprovacao`, `descricao`) e também os nomes que a tela
 * do protótipo já usa (`ag`, `teto`, `aprova`, `desc`).
 */

const CAMPOS = ["nome", "skill", "quando", "modelo", "teto_usd", "livre", "aprovacao", "nunca", "avisa", "ligada", "perdida", "descricao", "tipo"];
const Ag = z.object({
  freq: z.enum(["dia", "uteis", "semana", "horas", "mes", "manual"]),
  hora: z.string().optional(),
  dia: z.number().int().optional(),
  dias: z.array(z.number().int()).optional(),
  cada: z.number().int().optional(),
  inicio: z.number().int().optional(),
});

function camposDoCorpo(corpo: unknown): Record<string, unknown> {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw invalido("Mande a rotina como um objeto JSON.");
  const c = corpo as Record<string, unknown>;
  const saida: Record<string, unknown> = {};
  for (const k of CAMPOS) if (c[k] !== undefined) saida[k] = c[k];
  if (c.ag !== undefined && saida.quando === undefined) saida.quando = agParaQuando(Ag.parse(c.ag) as Ag);
  if (c.teto !== undefined && saida.teto_usd === undefined) saida.teto_usd = c.teto;
  if (c.aprova !== undefined && saida.aprovacao === undefined) saida.aprovacao = c.aprova;
  if (c.desc !== undefined && saida.descricao === undefined) saida.descricao = c.desc;
  return saida;
}

const rotas: ModuloDeRotas = (app, ctx) => {
  const ag = agendadorDe(ctx, { log: app.log });
  registrarFatia(ctx, "rotinas", () => ag.listarNaTela());
  app.addHook("onReady", async () => ag.iniciar());
  ctx.aoFechar.push(() => ag.parar());

  const achar = (id: string) => {
    const r = ag.naTela(id);
    if (!r) throw naoAchou("Essa rotina não existe. Ela pode ter sido apagada, ou o endereço mudou.");
    return r;
  };

  app.get("/api/rotinas", async () => ({ aviso: AVISO_DAS_ROTINAS, rotinas: ag.listarNaTela() }));

  app.get<{ Params: { id: string } }>("/api/rotinas/:id", async (req) => ({
    ...achar(req.params.id),
    historico: ag.historico(req.params.id, 20),
    aviso: AVISO_DAS_ROTINAS,
  }));

  app.post("/api/rotinas", async (req, res) => {
    const c = camposDoCorpo(req.body);
    const id = typeof (req.body as Record<string, unknown>).id === "string" ? ((req.body as Record<string, unknown>).id as string) : undefined;
    // uma rotina nova nasce pausada, a não ser que o pedido diga outra coisa
    const r = ag.criar({ ligada: false, ...c }, id);
    return res.code(201).send(r);
  });

  app.put<{ Params: { id: string } }>("/api/rotinas/:id", async (req) => {
    achar(req.params.id);
    const c = camposDoCorpo(req.body);
    if (!Object.keys(c).length) throw invalido("Nada para mudar na rotina.");
    return ag.atualizar(req.params.id, c);
  });

  // excluir: o YAML vai para a lixeira (restaurável) e o agendador esquece a rotina
  app.delete<{ Params: { id: string } }>("/api/rotinas/:id", async (req) => {
    // pelo arquivo que o repositório leu (`.yaml` ou `.yml`)
    const { arquivo } = achar(req.params.id);
    const cofre = ctx.servicos.get("cofre") as { excluir(c: string): Promise<{ idLixeira: string }> } | undefined;
    if (!cofre) throw new ErroDaPonte(503, "indisponivel", "O cofre não está pronto.");
    const r = await cofre.excluir(arquivo);
    ag.recarregar(true);
    ctx.eventos.mudou({ recurso: "rotinas", id: req.params.id, op: "removeu" });
    return { id: req.params.id, removido: true, idLixeira: r.idLixeira };
  });

  app.post<{ Params: { id: string } }>("/api/rotinas/:id/ligar", async (req) => {
    achar(req.params.id);
    return ag.ligar(req.params.id, true);
  });

  app.post<{ Params: { id: string } }>("/api/rotinas/:id/pausar", async (req) => {
    achar(req.params.id);
    return ag.ligar(req.params.id, false);
  });

  app.post<{ Params: { id: string } }>("/api/rotinas/:id/rodar", async (req) => {
    achar(req.params.id);
    const r = ag.disparar(req.params.id, "agora");
    if (!r.execucao) throw new ErroDaPonte(503, "execucoes_indisponivel", `A rotina não rodou: ${r.erro}`);
    return { execucao: r.execucao, rotina: ag.naTela(req.params.id) };
  });
};

export default rotas;
