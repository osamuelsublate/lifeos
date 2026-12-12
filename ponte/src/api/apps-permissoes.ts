import { z } from "zod";
import { ligarApiDosApps } from "../apps/api-dos-apps.ts";
import { lerContratoDoApp } from "../apps/memoria-app.ts";
import { concederPermissao, lerConcessoes, PERMISSAO_DO_APP_TEXTO, permissoesDoApp } from "../apps/permissoes-app.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";

/**
 * As permissões dos apps plugin (docs/reestruturacao/spec.md §6.3, §10; onda 5.3; `apps/permissoes-app.ts`), na tela do
 * app (menu › Permissões):
 * - `GET /api/apps/:slug/permissoes` → `{ slug, nome, permissoes: [{ permissao, tipo, alvo, nome, descricao, concedida }],
 *   api: { escutando, erro } }` (o que o app pediu no contrato, cada uma ligada ou não)
 * - `PUT /api/apps/:slug/permissoes` `{ permissao, concedida }` → o mesmo, com a mudança gravada em
 *   `<dados>/apps/<slug>/permissoes.json`
 *
 * E liga a API do LifeOS para os apps (`apps/api-dos-apps.ts`): só a ponte que escuta, no endereço do host na rede do
 * Docker; os testes por `inject` não ligam nada.
 */

const Slug = z.object({ slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens") });
const Mudar = z.object({ permissao: z.string().min(1).max(120), concedida: z.boolean() }).strict();

const rotas: ModuloDeRotas = (app, ctx) => {
  const api = ligarApiDosApps(ctx, { log: (m) => app.log.info(m) });
  ctx.servicos.set("api-dos-apps", api);
  app.addHook("onListen", async () => {
    void api.ligar();
  });
  ctx.aoFechar.push(() => api.fechar());

  const contratoDe = (slug: string) => {
    const c = lerContratoDoApp(ctx.config.pastaDosApps, slug);
    if (!c) throw new ErroDaPonte(404, "nao_encontrado", `Nenhum app plugin ${slug} (ou o lifeos-app.json dele não vale).`);
    return c;
  };
  const resposta = (slug: string) => {
    const c = contratoDe(slug);
    const { escutando, erro } = api.estado();
    return { slug, nome: c.nome, permissoes: permissoesDoApp(c, lerConcessoes(ctx.config.pastaDeDados, slug)), api: { escutando, erro } };
  };

  app.get("/api/apps/:slug/permissoes", async (req) => resposta(Slug.parse(req.params).slug));
  app.put("/api/apps/:slug/permissoes", async (req) => {
    const { slug } = Slug.parse(req.params);
    const r = Mudar.safeParse(req.body ?? {});
    if (!r.success) throw invalido(`Mande { permissao, concedida }, com permissao ${PERMISSAO_DO_APP_TEXTO}.`);
    concederPermissao(ctx.config.pastaDeDados, contratoDe(slug), r.data.permissao, r.data.concedida);
    return resposta(slug);
  });
};

export default rotas;
