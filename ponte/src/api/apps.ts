import type { FastifyError } from "fastify";
import { z } from "zod";
import { criarServicoApps } from "../apps/servico.ts";
import { fatia } from "../dominio/rotas.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { lerMultipart } from "./anexos.ts";

/**
 * Apps (prompt §8.9, docs/08-apps.md). Um app é um manifesto (`.lifeos/apps/<slug>/app.yaml`), e a tela é uma lista de
 * blocos da biblioteca fixa (`ponte/src/apps/blocos.ts`), com a consulta de cada um resolvida aqui.
 *
 * - `GET /api/apps` → `{ apps: [manifesto + notas], invalidos: [{ slug, motivos }] }` (também a fatia `apps` do estado)
 * - `GET /api/apps/:slug` → `{ manifesto, blocos: [{ i, bloco, onde, config, editavel, dados | erro }], hoje, notas }`
 * - `PATCH /api/apps/:slug` `{ fixado?, posicao? }` → fixa no menu principal e muda a ordem (`apps_fixados` nas preferências)
 * - `PATCH /api/apps/:slug/registros` `{ bloco, caminho, linha? | id? | indice?, valor }` → tipo A da tela (marcar um
 *   exercício, escolher a categoria de um lançamento), só no campo que o bloco declara
 * - `POST /api/apps/:slug/importar` (multipart: `arquivo`, `conta?`) → o extrato CSV/OFX vira `lancamentos/AAAA-MM.csv`
 */

const Slug = z.object({ slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens") });
const Fixar = z
  .object({ fixado: z.boolean().optional(), posicao: z.number().int().min(0).max(100).optional() })
  .strict()
  .refine((x) => x.fixado !== undefined || x.posicao !== undefined, "Mande fixado (verdadeiro ou falso) ou posicao.");
const Registro = z
  .object({
    bloco: z.number().int().min(0).max(200),
    caminho: z.string().min(1).max(400),
    linha: z.number().int().min(0).optional(),
    id: z.string().max(80).optional(),
    indice: z.number().int().min(0).max(1000).optional(),
    valor: z.union([z.string().max(60), z.boolean()]),
  })
  .strict();

export const MAX_EXTRATO = 5 * 1024 * 1024;

const motivo = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".") || "corpo"}: ${i.message}`).join("; ");
function ler<T>(s: z.ZodType<T>, v: unknown): T {
  const r = s.safeParse(v ?? {});
  if (!r.success) throw invalido(motivo(r.error));
  return r.data;
}

const rotas: ModuloDeRotas = async (app, ctx) => {
  const apps = criarServicoApps(ctx);
  ctx.servicos.set("apps", apps);
  fatia(app, ctx, "apps", () => apps.listar(), { apps: [], invalidos: [] });

  app.get("/api/apps", async () => apps.listar());
  app.get("/api/apps/:slug", async (req) => apps.obter(ler(Slug, req.params).slug));
  app.patch("/api/apps/:slug", async (req) => apps.fixar(ler(Slug, req.params).slug, ler(Fixar, req.body)));
  // excluir o app inteiro (manifesto, pasta, skill dona, rotinas): tudo para a lixeira, restaurável
  app.delete("/api/apps/:slug", async (req) => apps.excluir(ler(Slug, req.params).slug));
  app.patch("/api/apps/:slug/registros", async (req) => apps.mudarRegistro(ler(Slug, req.params).slug, ler(Registro, req.body)));

  // o extrato chega em multipart: um escopo próprio, como o dos anexos
  await app.register(async (escopo) => {
    escopo.addContentTypeParser("multipart/form-data", { parseAs: "buffer", bodyLimit: MAX_EXTRATO + 64 * 1024 }, (_req, corpo, pronto) => pronto(null, corpo));
    escopo.setErrorHandler((e: FastifyError) => {
      if (e.code === "FST_ERR_CTP_BODY_TOO_LARGE") throw new ErroDaPonte(413, "grande_demais", `O extrato passa de ${MAX_EXTRATO / 1024 / 1024} MB.`);
      if (e.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") throw invalido("Envie o extrato como multipart/form-data, no campo arquivo.");
      throw e;
    });
    escopo.post("/api/apps/:slug/importar", async (req) => {
      const { slug } = ler(Slug, req.params);
      if (!Buffer.isBuffer(req.body)) throw invalido("Envie o extrato como multipart/form-data, no campo arquivo.");
      const partes = lerMultipart(req.body, String(req.headers["content-type"] ?? ""));
      const arq = partes.find((p) => p.nomeDoArquivo !== null);
      if (!arq) throw invalido("Nenhum arquivo veio no formulário: mande o extrato (CSV ou OFX) no campo arquivo.");
      if (!arq.dados.length) throw invalido("O arquivo do extrato está vazio.");
      if (!/\.(csv|ofx|txt)$/i.test(arq.nomeDoArquivo ?? "")) throw invalido("O extrato é um arquivo .csv ou .ofx.");
      const conta = partes.find((p) => p.campo === "conta" && p.nomeDoArquivo === null)?.dados.toString("utf8").trim().slice(0, 60) ?? "";
      // OFX antigo vem em latin-1: se o UTF-8 não fecha, lê como latin-1
      let texto = arq.dados.toString("utf8");
      if (texto.includes("�")) texto = arq.dados.toString("latin1");
      return apps.importarExtrato(slug, { nome: arq.nomeDoArquivo ?? "extrato.csv", texto }, conta);
    });
  });
};

export default rotas;
