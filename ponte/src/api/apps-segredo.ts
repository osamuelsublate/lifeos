import { z } from "zod";
import type { ServicoAppsPlugin } from "../apps/apps-plugin.ts";
import { lerContratoDoApp } from "../apps/memoria-app.ts";
import { gravarSegredos, segredosDoApp } from "../apps/segredo-app.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";

/**
 * Os segredos dos apps plugin (docs/reestruturacao/spec.md §3.2, §4.3, §10; onda 3.4; `apps/segredo-app.ts`), na tela
 * do app (menu › Segredos):
 * - `GET /api/apps/:slug/segredos` → `{ slug, nome, segredos: [{ nome, descricao, preenchido }], faltam }` (o que o app
 *   pediu no contrato; nunca o valor)
 * - `PUT /api/apps/:slug/segredos` `{ valores: { NOME: "valor" } }` (vazio apaga) → o mesmo, mais `reiniciado` (o app
 *   ligado sobe de novo com o valor novo) e `aviso`. Grava em `<dados>/apps/<slug>/segredos.env` (permissão 600).
 *
 * O valor nunca volta na resposta, nunca vai para o log da ponte (o logger só registra método e URL, nunca o corpo) e
 * nenhuma mensagem de erro o repete.
 */

const Slug = z.object({ slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só minúsculas, números e hífens") });
const Mudar = z.object({ valores: z.record(z.string().max(60), z.string()) }).strict();

const rotas: ModuloDeRotas = (app, ctx) => {
  const contratoDe = (slug: string) => {
    const c = lerContratoDoApp(ctx.config.pastaDosApps, slug);
    if (!c) throw new ErroDaPonte(404, "nao_encontrado", `Nenhum app plugin ${slug} (ou o lifeos-app.json dele não vale).`);
    return c;
  };
  const resposta = (slug: string) => {
    const c = contratoDe(slug);
    const segredos = segredosDoApp(ctx.config.pastaDeDados, c);
    return { slug, nome: c.nome, segredos, faltam: segredos.filter((s) => !s.preenchido).map((s) => s.nome) };
  };

  app.get("/api/apps/:slug/segredos", async (req) => resposta(Slug.parse(req.params).slug));
  app.put("/api/apps/:slug/segredos", async (req) => {
    const { slug } = Slug.parse(req.params);
    // a mensagem de erro nunca repete o corpo (que traz os valores)
    const r = Mudar.safeParse(req.body ?? {});
    if (!r.success) throw invalido('Mande { valores: { NOME: "valor" } }, com os nomes que o app pediu em "segredos" (vazio apaga).');
    const mudaram = gravarSegredos(ctx.config.pastaDeDados, contratoDe(slug), r.data.valores);
    const plugins = ctx.servicos.get("apps-plugin") as ServicoAppsPlugin | undefined;
    let reiniciado = false;
    let aviso: string | null = null;
    if (mudaram.length && plugins) {
      try {
        ({ reiniciado, aviso } = await plugins.aplicarSegredos(slug));
      } catch (e) {
        aviso = `O segredo foi salvo, mas o app não reiniciou: ${(e as Error).message}`;
      }
    }
    return { ...resposta(slug), mudaram, reiniciado, aviso };
  });
};

export default rotas;
