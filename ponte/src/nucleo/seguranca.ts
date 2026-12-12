import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { HOST, type Config } from "./config.ts";
import { erro } from "./erros.ts";

/** Lê o token da instalação, ou cria um (32 bytes aleatórios, arquivo 600). */
export function tokenDaInstalacao(c: Pick<Config, "pastaDeConfig">): string {
  const arq = join(c.pastaDeConfig, "token");
  if (existsSync(arq)) {
    const t = readFileSync(arq, "utf8").trim();
    if (t.length >= 32) return t;
  }
  mkdirSync(c.pastaDeConfig, { recursive: true, mode: 0o700 });
  const t = randomBytes(32).toString("hex");
  writeFileSync(arq, t + "\n", { mode: 0o600 });
  chmodSync(arq, 0o600);
  return t;
}

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * As três travas de toda requisição:
 * 1. `Host` precisa ser exatamente `127.0.0.1:<porta>` (contra DNS rebinding; `localhost` é recusado de propósito);
 * 2. `Origin`, quando vier, precisa ser a da ponte (sem CORS);
 * 3. toda rota `/api` exige o token, em `X-LifeOS-Token` ou, só no SSE, em `?t=`.
 *
 * O Host vale para tudo, inclusive o estático: o `index.html` carrega o token.
 */
export function registrarSeguranca(app: FastifyInstance, opcoes: { porta: number; token: string }) {
  const hostValido = `${HOST}:${opcoes.porta}`;
  const origemValida = `http://${hostValido}`;

  app.addHook("onRequest", async (req: FastifyRequest, res: FastifyReply) => {
    if (req.headers.host !== hostValido) {
      return res.code(421).send(erro("host_invalido", `Abra o LifeOS em ${origemValida}.`));
    }
    const origem = req.headers.origin;
    if (origem !== undefined && origem !== origemValida) {
      return res.code(403).send(erro("origem_invalida", "Pedido de outra origem recusado."));
    }
    // Decide pelo caminho DECODIFICADO e pela rota casada: o roteador decodifica `/%61pi/estado` para `/api/estado`
    // (revisão de 28/11: `startsWith` no `req.url` cru deixava a API inteira sem token).
    const caminho = caminhoDecodificado(req);
    if (caminho === null) return res.code(400).send(erro("caminho_invalido", "Endereço inválido."));
    const rota = req.routeOptions?.url ?? "";
    const ehApi = /^\/api(\/|$)/i.test(caminho) || /^\/api(\/|$)/i.test(rota);
    if (!ehApi) return;

    const doCabecalho = req.headers["x-lifeos-token"];
    const daConsulta = ehSse(req.method, caminho, rota) ? (req.query as Record<string, unknown> | undefined)?.t : undefined;
    const recebido = typeof doCabecalho === "string" ? doCabecalho : typeof daConsulta === "string" ? daConsulta : "";
    if (!recebido || !iguais(recebido, opcoes.token)) {
      return res.code(401).send(erro("token_invalido", "Sessão inválida. Recarregue a página."));
    }
  });

  // nada de CORS, e o navegador não deve guardar respostas da API
  app.addHook("onSend", async (req, res, corpo) => {
    res.header("X-Content-Type-Options", "nosniff");
    res.header("Referrer-Policy", "no-referrer");
    // DENY, a não ser que a rota tenha dito outra coisa (a casca de hoje embutida na nova, `/?embutida=1`: SAMEORIGIN)
    if (!res.hasHeader("X-Frame-Options")) res.header("X-Frame-Options", "DENY");
    if (/^\/api(\/|$)/i.test(caminhoDecodificado(req) ?? "/api")) res.header("Cache-Control", "no-store");
    return corpo;
  });
}

/** O caminho da requisição, sem a consulta e decodificado; `null` se a codificação é inválida. */
function caminhoDecodificado(req: FastifyRequest): string | null {
  const cru = req.url.split("?")[0] ?? "";
  try {
    return decodeURIComponent(cru);
  } catch {
    return null;
  }
}

const ROTAS_SSE = new Set(["/api/eventos", "/api/execucoes/:id/eventos"]);

/** Rotas SSE aceitam o token pela consulta, porque `EventSource` não manda cabeçalho. Decide pela rota casada. */
function ehSse(metodo: string, caminho: string, rota: string): boolean {
  if (metodo !== "GET") return false;
  if (rota) return ROTAS_SSE.has(rota);
  return caminho === "/api/eventos" || /^\/api\/execucoes\/[^/]+\/eventos$/.test(caminho);
}

/** A URL para o registro, sem o token da consulta. */
export function urlSemToken(url: string): string {
  return url.replace(/([?&]t=)[^&#]*/gi, "$1***");
}
