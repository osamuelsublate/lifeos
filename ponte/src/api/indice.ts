import { z } from "zod";
import { MemoriaDosApps } from "../apps/memoria-app.ts";
import { IndiceDoCofre } from "../indice/servico.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { naoAchou } from "../nucleo/erros.ts";
import type { Mudanca } from "../nucleo/eventos.ts";
import { registrarFatia } from "./estado.ts";

/**
 * O índice do cofre (frente índice): árvore, busca, ligações, grafo, galáxia e "Para rever".
 *
 * Registra `ctx.servicos.get("indice")` e a fatia `notas` de `GET /api/estado`. Ao ligar, reindexa se o índice está
 * vazio ou é de outra versão. Depois, fica em dia por dois caminhos: quem grava chama `indice.atualizar(caminho)` /
 * `indice.remover(caminho)`, ou emite `muda` com `recurso: "notas"` (ou `"nota"`) e `id: <caminho>`.
 *
 * Os registros dos apps plugin (onda 5.2, `apps/memoria-app.ts`) entram na mesma busca: `ctx.servicos.get("memoriaApps")`,
 * reindexados a cada 5 minutos e a cada `muda` com `recurso: "apps"` (instalar, ligar, desligar). `GET /api/busca`
 * devolve as notas em `resultados` e os registros em `apps: { total, resultados }` (só com texto livre e sem filtro
 * de nota: tag, pasta, tipo, gaveta, domínio e datas são das notas).
 */

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data no formato AAAA-MM-DD");
const ConsultaDaBusca = z.object({
  q: z.string().max(500).default(""),
  tipo: z.string().max(200).optional(),
  tag: z.string().max(200).optional(),
  pasta: z.string().max(500).optional(),
  de: data.optional(),
  ate: data.optional(),
  dominio: z.string().max(100).optional(),
  gaveta: z.enum(["notas", "artefatos", "registros", "raiz"]).optional(),
  limite: z.coerce.number().int().min(1).max(500).default(50),
});
const ConsultaDeNota = z.object({ c: z.string().min(1, "diga a nota em ?c=").max(1000) });
const ConsultaDoGrafo = z.object({ estrutura: z.enum(["0", "1", "true", "false"]).default("1") });

const rotas: ModuloDeRotas = async (app, ctx) => {
  const indice = new IndiceDoCofre(ctx.db, () => ctx.config.pastaDoCofre, () => ctx.config.fuso);
  ctx.servicos.set("indice", indice);
  registrarFatia(ctx, "notas", () => indice.arvore());

  const memoriaApps = new MemoriaDosApps(ctx.db, () => ({ pastaDosApps: ctx.config.pastaDosApps, pastaDeDados: ctx.config.pastaDeDados }), (msg) => app.log.warn(msg));
  ctx.servicos.set("memoriaApps", memoriaApps);
  memoriaApps.ligar();

  const feito = await indice.prepararNoInicio();
  if (feito) app.log.info(`Índice do cofre refeito: ${feito.notas} notas em ${feito.ms} ms.`);

  const parar = ctx.eventos.ouvir((e) => {
    if (e.canal !== "muda") return;
    const m = e.dado as Mudanca;
    if (m.recurso === "apps" && typeof m.id === "string") return memoriaApps.avisar(m.id);
    if (m.recurso !== "notas" && m.recurso !== "nota") return;
    const falhou = (err: unknown) => app.log.warn({ err }, `Índice: não consegui atualizar ${m.id ?? "o cofre"}`);
    if (m.op === "recarregar") indice.reindexar().catch(falhou);
    else if (typeof m.id !== "string") return;
    else if (m.op === "removeu") indice.remover(m.id).catch(falhou);
    else indice.atualizar(m.id).catch(falhou);
  });
  ctx.aoFechar.push(async () => {
    parar();
    await Promise.all([indice.fechar(), memoriaApps.fechar()]);
  });

  app.get("/api/arvore", async () => indice.arvore());

  app.get("/api/busca", async (req) => {
    const { q, limite, ...filtros } = ConsultaDaBusca.parse(req.query);
    const soNotas = Object.values(filtros).some((v) => v !== undefined) || /(?:^|\s)(tag|path):/i.test(q);
    return { q, ...indice.buscarComTotal(q, { ...filtros, limite }), apps: soNotas ? { total: 0, resultados: [] } : memoriaApps.buscar(q, limite) };
  });

  app.get("/api/ligacoes", async (req) => {
    const { c } = ConsultaDeNota.parse(req.query);
    const r = indice.ligacoes(c);
    if (!r) throw naoAchou("Esta nota não está no índice.");
    return r;
  });

  app.get("/api/grafo", async (req) => {
    const { estrutura } = ConsultaDoGrafo.parse(req.query);
    return indice.grafo({ estrutura: estrutura === "1" || estrutura === "true" });
  });

  app.get("/api/galaxia", async () => indice.galaxia());

  app.get("/api/para-rever", async () => indice.paraRever());
};

export default rotas;
