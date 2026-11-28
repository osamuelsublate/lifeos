import { exportar, fixar, incorporar, trocarModo, type Dependencias } from "../artefatos/acoes.ts";
import { exigirArtefato, lerArtefato, listarArtefatos, PASTA, publicacoesPendentes, SLUG } from "../artefatos/galeria.ts";
import { origemDe, subirOrigemIsolada, urlDaVersao } from "../artefatos/origem.ts";
import { aprovacaoDePublicar, FERRAMENTA_DE_PUBLICAR, tokenDaPrevia } from "../artefatos/previas.ts";
import { prepararCofre } from "../cofre/index.ts";
import { VOCE } from "../dominio/comum.ts";
import { fatia } from "../dominio/rotas.ts";
import type { Contexto, ModuloDeRotas } from "../nucleo/contexto.ts";
import { invalido, naoAchou } from "../nucleo/erros.ts";

/**
 * Artefatos (prompt §8.7, docs/07-memoria.md §4.22). A galeria e a página de um artefato leem o cofre
 * (`artefatos/<slug>/artefato.md` e `vN.html`); o HTML de cada versão é servido pela **origem isolada**
 * (`artefatos/origem.ts`, `127.0.0.1:<portaArtefatos>`), que sobe quando a ponte começa a escutar e fecha com ela.
 *
 * - `GET  /api/artefatos` → `{ origem, itens: [artefato…] }` (a galeria, sem o corpo das notas companheiras).
 * - `GET  /api/artefatos/:slug` → o artefato com `fm`, `corpo`, `de`, `publicado` e `urls` (`{ n: url }` na origem isolada).
 * - `POST /api/artefatos/:slug/exportar` `{ versao?, revisado? }` → `{ nome, html, versao, revisado }`: o retrato para baixar.
 * - `POST /api/artefatos/:slug/fixar` `{ fixado }` · `POST /api/artefatos/:slug/modo` `{ vivo }` (Congelar/Atualizar)
 *   · `POST /api/artefatos/:slug/incorporar` `{ nota }`: as outras ações tipo A da página.
 * - `GET  /api/artefatos/previa/:aprovacao` → `{ url }`: a prévia exata de uma publicação pendente
 *   (`:aprovacao` é o id `ap-N` ou o da execução). A URL leva o token da prévia (`artefatos/previas.ts`).
 * - Despublicar é `POST /api/artefatos/:slug/despublicar` (`api/artefatos-publicar.ts`).
 * - Fatia `artefatos` do `/api/estado`: `{ origem, itens }`. Mudança ao vivo: `muda` com `recurso: "artefatos"`,
 *   `id: <slug>`, `dado: <artefato>` (ou `op: "removeu"`), quando qualquer arquivo de `artefatos/<slug>/` muda (pela
 *   ponte, pelo Claude ou fora do app) e quando uma publicação entra ou sai de Aprovações.
 */

function hojeNoFuso(fuso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const comUrls = (ctx: Contexto, a: { id: string; versoes: Array<{ n: number }>; publicos: number[] }) => ({
  urls: Object.fromEntries(a.versoes.map((v) => [v.n, urlDaVersao(ctx.config, a.id, v.n)])),
  urlsPublicas: Object.fromEntries(a.publicos.map((n) => [n, urlDaVersao(ctx.config, a.id, n, true)])),
});

/** Leva as mudanças de `artefatos/<slug>/…` (o `muda` de `nota` do cofre) para o recurso `artefatos`, uma por slug. */
function ligarMudancas(ctx: Contexto) {
  const pendentes = new Map<string, NodeJS.Timeout>();
  const avisar = (slug: string) => {
    if (pendentes.has(slug)) return;
    pendentes.set(
      slug,
      setTimeout(() => {
        pendentes.delete(slug);
        try {
          const a = lerArtefato(ctx.config.pastaDoCofre, slug, publicacoesPendentes(ctx.db));
          if (!a) return void ctx.eventos.mudou({ recurso: "artefatos", id: slug, op: "removeu" });
          const { fm: _fm, corpo: _c, de: _de, publicado: _p, ...leve } = a;
          ctx.eventos.mudou({ recurso: "artefatos", id: slug, op: "mudou", dado: leve });
        } catch {
          /* a pasta sumiu no meio */
        }
      }, 80),
    );
  };
  const parar = ctx.eventos.ouvir((ev) => {
    if (ev.canal !== "muda") return;
    const m = ev.dado as { recurso?: string; id?: unknown; dado?: { ferramenta?: string; entrada?: { slug?: unknown } } };
    if (m.recurso === "nota" && typeof m.id === "string") {
      const x = new RegExp(`^${PASTA}/([^/]+)(/|$)`).exec(m.id);
      if (x && SLUG.test(x[1]!)) avisar(x[1]!);
    } else if (m.recurso === "aprovacoes" && m.dado?.ferramenta === FERRAMENTA_DE_PUBLICAR && typeof m.dado.entrada?.slug === "string") {
      if (SLUG.test(m.dado.entrada.slug)) avisar(m.dado.entrada.slug);
    }
  });
  ctx.aoFechar.push(() => {
    parar();
    for (const t of pendentes.values()) clearTimeout(t);
    pendentes.clear();
  });
}

const rotas: ModuloDeRotas = (app, ctx) => {
  const { cofre } = prepararCofre(ctx, { log: app.log });
  const deps = (): Dependencias => ({ raiz: ctx.config.pastaDoCofre, cofre, autor: VOCE, hoje: () => hojeNoFuso(ctx.config.fuso) });
  const galeria = () => ({ origem: origemDe(ctx.config), itens: listarArtefatos(ctx.config.pastaDoCofre, ctx.db) });

  // a origem isolada sobe quando a ponte escuta (nos testes por `inject`, nunca abre porta)
  app.addHook("onListen", async () => {
    // os testes da ponte que abrem porta não ocupam a 7731 do usuário (os da frente sobem a origem com a porta deles)
    if (process.env.VITEST && !process.env.LIFEOS_PORTA_ARTEFATOS) return;
    try {
      await subirOrigemIsolada(ctx);
    } catch (e) {
      app.log.error({ err: e }, `a origem isolada dos artefatos não subiu em ${origemDe(ctx.config)}: os artefatos não vão aparecer`);
    }
  });
  ligarMudancas(ctx);

  fatia(app, ctx, "artefatos", galeria, { origem: origemDe(ctx.config), itens: [] });

  app.get("/api/artefatos", async () => galeria());

  app.get<{ Params: { aprovacao: string } }>("/api/artefatos/previa/:aprovacao", async (req) => {
    const ap = aprovacaoDePublicar(ctx.db, req.params.aprovacao);
    if (!ap) throw naoAchou("Não há publicação de artefato com este número.");
    const token = tokenDaPrevia(ctx.db, ap.id);
    return { aprovacao: ap.id, execucao: ap.execucao, estado: ap.estado, url: `${origemDe(ctx.config)}/previa/aprovacao/${token}` };
  });

  app.get<{ Params: { slug: string } }>("/api/artefatos/:slug", async (req) => {
    const a = exigirArtefato(ctx.config.pastaDoCofre, req.params.slug, ctx.db);
    return { ...a, origem: origemDe(ctx.config), ...comUrls(ctx, a) };
  });

  app.post<{ Params: { slug: string }; Body: { versao?: unknown; revisado?: unknown } | undefined }>("/api/artefatos/:slug/exportar", async (req) => {
    const b = req.body ?? {};
    if (b.versao !== undefined && (!Number.isInteger(b.versao) || (b.versao as number) < 1)) throw invalido("versao é um número inteiro (1, 2, …).");
    return exportar(ctx.config.pastaDoCofre, req.params.slug, { ...(b.versao !== undefined ? { versao: b.versao as number } : {}), revisado: b.revisado === true });
  });

  app.post<{ Params: { slug: string }; Body: { fixado?: unknown } | undefined }>("/api/artefatos/:slug/fixar", async (req) =>
    fixar(deps(), req.params.slug, req.body?.fixado as boolean),
  );

  app.post<{ Params: { slug: string }; Body: { vivo?: unknown } | undefined }>("/api/artefatos/:slug/modo", async (req) =>
    trocarModo(deps(), req.params.slug, req.body?.vivo as boolean),
  );

  app.post<{ Params: { slug: string }; Body: { nota?: unknown } | undefined }>("/api/artefatos/:slug/incorporar", async (req) =>
    incorporar(deps(), req.params.slug, req.body?.nota as string),
  );
};

export default rotas;
