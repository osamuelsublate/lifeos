import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ZodError } from "zod";
import { abrirBanco, type Banco } from "./db/index.ts";
import { HOST, lerConfig, origemDoApp, origemDosArtefatos, type Config } from "./nucleo/config.ts";
import type { Contexto, ModuloDeRotas } from "./nucleo/contexto.ts";
import { ErroDaPonte, erro } from "./nucleo/erros.ts";
import { criarBarramento } from "./nucleo/eventos.ts";
import { registrarSeguranca, tokenDaInstalacao, urlSemToken } from "./nucleo/seguranca.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
/** Os tokens do kit `@lifeos/ui` (ver `ui/`): de `src/` ou de `dist/`, a raiz do repositório fica dois níveis acima. */
const TOKENS_DO_KIT = join(AQUI, "..", "..", "ui", "src", "tokens.css");
/**
 * A casca nova em React (`casca/`, fase 7), já construída. Até a onda 7.5 ela fica em `/nova/`, para pré-visualizar; a
 * de hoje continua em `/`. `LIFEOS_CASCA` troca a pasta (testes).
 */
const pastaDaCasca = () => process.env.LIFEOS_CASCA ?? join(AQUI, "..", "..", "casca", "dist");
const VERSAO = (JSON.parse(readFileSync(join(AQUI, "..", "package.json"), "utf8")) as { version: string }).version;

export interface OpcoesDoServidor {
  config?: Config;
  /** Para testes: um banco já aberto (ex.: `:memory:`). */
  db?: Banco;
  token?: string;
  registrar?: boolean;
}

export async function criarServidor(op: OpcoesDoServidor = {}): Promise<{ app: FastifyInstance; ctx: Contexto }> {
  const config = op.config ?? lerConfig();
  const token = op.token ?? tokenDaInstalacao(config);
  const db = op.db ?? abrirBanco(join(config.pastaDeDados, "lifeos.db"));

  const app = Fastify({
    // nunca imprimir o token: nem o cabeçalho, nem o `?t=` do SSE (o serializer reescreve a URL)
    logger:
      op.registrar === false
        ? false
        : {
            level: process.env.LIFEOS_LOG ?? "info",
            serializers: {
              req: (req: { method: string; url: string; hostname?: string }) => ({ method: req.method, url: urlSemToken(req.url), host: req.hostname }),
            },
          },
    bodyLimit: 25 * 1024 * 1024,
  });

  const ctx: Contexto = {
    config,
    db,
    eventos: criarBarramento(),
    token,
    versao: VERSAO,
    iniciadoEm: new Date(),
    servicos: new Map(),
    aoFechar: [],
  };

  registrarSeguranca(app, { porta: config.porta, token });

  app.setErrorHandler((e, _req, res) => {
    if (e instanceof ErroDaPonte) return res.code(e.status).send(erro(e.codigo, e.message));
    if (e instanceof ZodError) {
      const primeiro = e.issues[0];
      const onde = primeiro?.path.join(".") || "corpo";
      return res.code(400).send(erro("invalido", `Dado inválido em ${onde}: ${primeiro?.message ?? "formato errado"}.`));
    }
    const status = (e as { statusCode?: number }).statusCode;
    if (status && status < 500) return res.code(status).send(erro("pedido_invalido", "Pedido inválido."));
    app.log.error(e);
    return res.code(500).send(erro("erro_interno", "Algo deu errado na ponte. Veja os registros em Configurações → Servidor local."));
  });

  // o `server.close()` espera as conexões abertas, e o SSE de uma aba nunca acaba sozinho: sem isto o onClose (o commit
  // final do git, o banco) não rodava antes do prazo de saída
  app.addHook("preClose", async () => {
    app.server.closeAllConnections?.();
  });

  app.addHook("onClose", async () => {
    // uma função que falha não pode pular as seguintes (o commit final do git é uma delas)
    for (const f of ctx.aoFechar.reverse()) {
      try {
        await f();
      } catch (e) {
        app.log.error(e, "ao fechar");
      }
    }
    if (!op.db) db.close();
  });

  await carregarRotas(app, ctx);
  await servirFront(app, ctx);
  return { app, ctx };
}

/** Registra cada arquivo de `api/` (exceto os que começam com `_`). */
async function carregarRotas(app: FastifyInstance, ctx: Contexto) {
  const pasta = join(AQUI, "api");
  const arquivos = readdirSync(pasta)
    .filter((f) => /\.(ts|js)$/.test(f) && !f.endsWith(".d.ts") && !f.startsWith("_"))
    .sort();
  for (const f of arquivos) {
    const mod = (await import(pathToFileURL(join(pasta, f)).href)) as { default?: ModuloDeRotas };
    if (typeof mod.default !== "function") throw new Error(`api/${f} não exporta default uma função de rotas`);
    await mod.default(app, ctx);
  }
  app.all("/api/*", async (_req, res) => res.code(404).send(erro("rota_inexistente", "Esta função ainda não existe na ponte.")));
}

/** O front estático, com o token injetado no `index.html`; e a casca nova em `/nova/`, do mesmo jeito. */
async function servirFront(app: FastifyInstance, ctx: Contexto) {
  const meta =
    `<meta name="lifeos-token" content="${ctx.token}">\n` + `<meta name="lifeos-ponte" content="${origemDoApp(ctx.config)}">\n`;
  const indice = (embutida: boolean) => {
    const html = readFileSync(join(ctx.config.pastaDoFront, "index.html"), "utf8");
    // dentro da casca nova (compatibilidade da onda 7.1): sem o topo e o chat de hoje, que são os da casca nova
    const extra = embutida ? `<link rel="stylesheet" href="/nova/embutida.css">\n` : "";
    return html.replace("<head>", `<head>\n${meta}`).replace("</head>", `${extra}</head>`);
  };
  const mandarIndice = async (req: import("fastify").FastifyRequest, res: import("fastify").FastifyReply) => {
    const embutida = (req.query as Record<string, unknown> | undefined)?.embutida === "1";
    if (embutida) res.header("X-Frame-Options", "SAMEORIGIN");
    return res
      .type("text/html; charset=utf-8")
      .header("Cache-Control", "no-store")
      .header("Content-Security-Policy", cspDoApp(ctx.config, { embutida }))
      .send(indice(embutida));
  };

  app.get("/", mandarIndice);
  app.get("/index.html", mandarIndice);
  // os tokens do kit (`ui/src/tokens.css`, a fonte, sem build): o `ds.css` os importa por `../../ui/src/tokens.css`
  app.get("/ui/src/tokens.css", async (_req, res) =>
    res.type("text/css; charset=utf-8").header("Cache-Control", "no-cache").send(readFileSync(TOKENS_DO_KIT, "utf8")),
  );
  await app.register(fastifyStatic, {
    root: ctx.config.pastaDoFront,
    prefix: "/",
    index: false,
    wildcard: true,
    dotfiles: "deny",
    cacheControl: false,
    setHeaders: (res) => {
      res.header("Cache-Control", "no-cache");
    },
  });
  await servirCasca(app, ctx, meta);
}

/** A casca nova (`casca/dist`) em `/nova/`, com o mesmo token e a mesma CSP do front (mais o iframe da compatibilidade). */
async function servirCasca(app: FastifyInstance, ctx: Contexto, meta: string) {
  const pasta = pastaDaCasca();
  const mandar = async (_req: unknown, res: import("fastify").FastifyReply) => {
    let html: string;
    try {
      html = readFileSync(join(pasta, "index.html"), "utf8");
    } catch {
      return res
        .code(503)
        .type("text/html; charset=utf-8")
        .header("Cache-Control", "no-store")
        .send(
          '<!doctype html><meta charset="utf-8"><title>LifeOS</title><p>A casca nova ainda não foi construída. Rode <code>npm run build -w casca</code> (ou reinicie o LifeOS) e recarregue. A de sempre continua em <a href="/">/</a>.</p>',
        );
    }
    return res
      .type("text/html; charset=utf-8")
      .header("Cache-Control", "no-store")
      .header("Content-Security-Policy", cspDoApp(ctx.config, { casca: true }))
      .send(html.replace("<head>", `<head>\n${meta}`));
  };
  app.get("/nova", async (_req, res) => res.redirect("/nova/"));
  app.get("/nova/", mandar);
  app.get("/nova/index.html", mandar);
  await app.register(fastifyStatic, {
    root: pasta,
    prefix: "/nova/",
    index: false,
    wildcard: true,
    dotfiles: "deny",
    decorateReply: false,
    // os arquivos do build têm o hash no nome; o resto (tema.js, embutida.css) é pequeno
    cacheControl: false,
    setHeaders: (res) => {
      res.header("Cache-Control", "no-cache");
    },
  });
}

/**
 * O front só fala com a própria ponte; scripts de fora só da CDN do three.js (o 3D do protótipo). Os artefatos só
 * entram em iframe vindos da origem isolada exata (`127.0.0.1:<portaArtefatos>`, ver `artefatos/origem.ts`): o
 * `frame-src` também vale para a navegação de dentro do iframe, então um artefato não sai dela. Os apps de projeto
 * (docs/apps-projeto.md) entram em iframe pela mesma origem, no portão `/apps/<slug>/` (`apps/portao.ts`): outra
 * origem que a do LifeOS, sem o token nem os cookies dele. As portas internas dos processos nunca entram num iframe.
 */
export function cspDoApp(c: Pick<Config, "portaArtefatos">, { casca = false, embutida = false }: { casca?: boolean; embutida?: boolean } = {}): string {
  return [
    "default-src 'self'",
    // sem 'unsafe-inline': o tema antes de pintar é assets/tema.js; nenhum script em linha nem handler onclick="…"
    // só o three.js (o 3D do protótipo), pelo caminho exato: CDNs inteiras deixariam um HTML injetado carregar
    // qualquer script publicado lá (revisão de segurança de 29/11)
    "script-src 'self' https://cdn.jsdelivr.net/npm/three@0.170.0/",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "form-action 'self'",
    // a casca nova (`/nova/`) abre as páginas antigas num iframe da própria origem (a compatibilidade da onda 7.1)
    `frame-src ${casca ? "'self' " : ""}${origemDosArtefatos(c)}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    // a casca de hoje só entra num iframe com `?embutida=1`, e só dentro da própria origem (a casca nova)
    embutida ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
  ].join("; ");
}

export async function iniciar(config = lerConfig()) {
  const { app } = await criarServidor({ config });
  await app.listen({ host: HOST, port: config.porta });
  return app;
}
