import { readFileSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { HOST, type Config } from "../nucleo/config.ts";

/**
 * O kit `@lifeos/ui` na origem isolada (spec da reestruturação §8): o build de `ui/` (`ui/dist`, de `npm run build -w ui`)
 * servido em `127.0.0.1:<portaArtefatos>/apps/_kit/`, só leitura. Os apps buscam o kit aqui (o template empacota no
 * build do app), e a página "Guia de estilo" do LifeOS mostra os componentes vivos pelo build de demonstração
 * (`/apps/_kit/guia/`), num iframe que recebe o tema por `postMessage`.
 *
 * Fica antes do portão dos apps (`/apps/<slug>/`): `_kit` nunca é um slug. Mesmas travas da origem: `Host` só
 * `127.0.0.1:<porta>` (nada pelo túnel), só `GET`/`HEAD`, nada fora de `ui/dist`, nenhum arquivo com ponto.
 */
export const PREFIXO_DO_KIT = "/apps/_kit/";

/** `ui/dist`: de `ponte/src/artefatos` ou de `ponte/dist/artefatos`, a raiz do repositório fica três níveis acima. */
export const PASTA_DO_KIT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "ui", "dist");

export const ehDoKit = (url: string | undefined) => !!url && (url === "/apps/_kit" || url.startsWith(PREFIXO_DO_KIT) || url.startsWith("/apps/_kit?"));

const TIPOS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

/** A CSP das páginas do kit (o guia de demonstração): só o que vem do próprio kit, e só o LifeOS põe num iframe. */
export const cspDoKit = (c: Pick<Config, "porta">) =>
  [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    `frame-ancestors http://${HOST}:${c.porta}`,
  ].join("; ");

function texto(res: ServerResponse, status: number, msg: string, extra: Record<string, string> = {}) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Content-Security-Policy": "default-src 'none'", "X-Content-Type-Options": "nosniff", ...extra });
  res.end(msg);
}

/** Trata um pedido em `/apps/_kit/…`. `pasta` é para os testes. */
export function tratarNoKit(req: IncomingMessage, res: ServerResponse, config: Pick<Config, "porta" | "portaArtefatos">, pasta = PASTA_DO_KIT): void {
  const host = `${HOST}:${config.portaArtefatos}`;
  if (req.headers.host !== host || req.headers["x-forwarded-for"] !== undefined) return texto(res, 421, `Use http://${host}.`);
  const cabeca = req.method === "HEAD";
  if (req.method !== "GET" && !cabeca) return texto(res, 405, "Só leitura.", { Allow: "GET, HEAD" });
  let caminho: string;
  try {
    caminho = decodeURIComponent(new URL(req.url ?? "/", `http://${host}`).pathname);
  } catch {
    return texto(res, 400, "Endereço inválido.");
  }
  if (caminho === "/apps/_kit") return texto(res, 301, "", { Location: PREFIXO_DO_KIT });
  // a URL já resolveu os `..` crus: o que saiu do prefixo não é do kit
  if (!caminho.startsWith(PREFIXO_DO_KIT)) return texto(res, 404, "Nada aqui.");
  let rel = caminho.slice(PREFIXO_DO_KIT.length);
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  if (rel.includes("\0") || rel.split("/").some((p) => p.startsWith(".") || p === "")) return texto(res, 404, "Nada aqui.");
  const abs = normalize(join(pasta, rel));
  if (!abs.startsWith(pasta + sep)) return texto(res, 404, "Nada aqui.");
  let corpo: Buffer;
  try {
    if (!statSync(abs).isFile()) return texto(res, 404, "Nada aqui.");
    corpo = readFileSync(abs);
  } catch {
    let construido = false;
    try {
      construido = statSync(pasta).isDirectory();
    } catch {
      /* sem build */
    }
    return texto(res, 404, construido ? "Nada aqui." : "O kit ainda não foi construído: rode `npm run build -w ui` na pasta do LifeOS.");
  }
  const tipo = TIPOS[extname(abs).toLowerCase()] ?? "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": tipo,
    "Content-Length": corpo.length,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-cache",
    ...(tipo.startsWith("text/html") ? { "Content-Security-Policy": cspDoKit(config) } : {}),
  });
  res.end(cabeca ? undefined : corpo);
}
