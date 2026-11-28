import type { ServicoCofre } from "../contrato/servicos.ts";
import { despublicarArtefato, executorPadrao, type Executor } from "../motor/claude/publicar.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/**
 * Despublicar um artefato (ação tipo A, revisão de 28/11): o clique na tela é o ok, e o Claude não tem mais a
 * ferramenta (`despublicar_artefato` cairia em `ehFerramentaDeApagar`). Apaga só os gists que a ponte criou para o
 * artefato (tabela `publicacoes`), nunca o link que a nota companheira indicar.
 *
 * - `POST /api/artefatos/:slug/despublicar` → `{ slug, despublicados: [url…] }`; 409 se não há link da ponte no ar.
 *
 * O `gh` pode ser trocado nos testes por `ctx.servicos.set("exec:gh", …)`.
 */
const rotas: ModuloDeRotas = (app, ctx) => {
  app.post<{ Params: { slug: string } }>("/api/artefatos/:slug/despublicar", async (req) => {
    const slug = req.params.slug;
    const exec = (ctx.servicos.get("exec:gh") as Executor | undefined) ?? executorPadrao;
    const cofre = ctx.servicos.get("cofre") as ServicoCofre | undefined;
    const r = await despublicarArtefato({ raiz: ctx.config.pastaDoCofre, exec, db: ctx.db, ...(cofre ? { cofre } : {}), autor: { tipo: "voce" } }, slug);
    ctx.eventos.mudou({ recurso: "artefatos", id: slug, op: "mudou", dado: { publicado: false } });
    return { slug, despublicados: r.urls };
  });
};

export default rotas;
