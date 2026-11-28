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
    if (!req.url.startsWith("/api/") && req.url !== "/api") return;

    const doCabecalho = req.headers["x-lifeos-token"];
    const daConsulta = ehSse(req) ? (req.query as Record<string, unknown> | undefined)?.t : undefined;
    const recebido = typeof doCabecalho === "string" ? doCabecalho : typeof daConsulta === "string" ? daConsulta : "";
    if (!recebido || !iguais(recebido, opcoes.token)) {
      return res.code(401).send(erro("token_invalido", "Sessão inválida. Recarregue a página."));
    }
  });

  // nada de CORS, e o navegador não deve guardar respostas da API
  app.addHook("onSend", async (req, res, corpo) => {
    res.header("X-Content-Type-Options", "nosniff");
    res.header("Referrer-Policy", "no-referrer");
    res.header("X-Frame-Options", "DENY");
    if (req.url.startsWith("/api/")) res.header("Cache-Control", "no-store");
    return corpo;
  });
}

/** Rotas SSE aceitam o token pela consulta, porque `EventSource` não manda cabeçalho. */
function ehSse(req: FastifyRequest): boolean {
  const caminho = req.url.split("?")[0] ?? "";
  return req.method === "GET" && (caminho === "/api/eventos" || /^\/api\/execucoes\/[^/]+\/eventos$/.test(caminho));
}
