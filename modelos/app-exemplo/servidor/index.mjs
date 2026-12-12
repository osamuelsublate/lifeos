// O servidor do app (Fastify). Responde embaixo do prefixo do portão (LIFEOS_BASE, ex.: /apps/meu-app/) e também
// sem ele (direto na porta, para depurar):
//   GET <base>api/oi  um JSON de "oi" (a verificação de saúde do compose usa)
//   GET <base>…       a tela, já construída em tela/dist (o Dockerfile constrói); um caminho que não é arquivo nem
//                     /api/ devolve o index.html (as rotas da tela são do React)
// As rotas novas da API entram em rotas.mjs. O banco (banco.mjs) é o SQLite em LIFEOS_DB.
// As rotas públicas (as de "rotas.publicas" no lifeos-app.json, as únicas que saem pela internet; o LifeOS passa em
// LIFEOS_ROTAS_PUBLICAS) exigem a chave pública do app no cabeçalho X-API-Key (LIFEOS_CHAVE_PUBLICA, gerada pelo LifeOS):
// sem ela, 401 "chave faltando".
import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { ARQUIVO_DO_BANCO, db } from "./banco.mjs";
import { rotas } from "./rotas.mjs";

const PORTA = Number(process.env.PORT || 8080);
const BASE = (process.env.LIFEOS_BASE || "/").replace(/\/?$/, "/");
const TELA = fileURLToPath(new URL(process.env.LIFEOS_TELA || "../tela/dist/", import.meta.url));
const NOME = process.env.LIFEOS_APP || "app";

const app = Fastify({
  // tira o prefixo do portão: daqui para dentro, as rotas são /api/… e /…
  rewriteUrl: (req) => {
    const url = req.url || "/";
    return url.startsWith(BASE) ? url.slice(BASE.length - 1) : url === BASE.slice(0, -1) ? "/" : url;
  },
  bodyLimit: 1_048_576,
});

// uma linha por pedido nos logs do app (a tela de Apps do LifeOS mostra)
app.addHook("onResponse", async (req, res) => {
  console.log(`${req.method} ${req.url} ${res.statusCode} ${Math.round(res.elapsedTime)}ms`);
});

// a chave das rotas públicas: quem chama pela internet manda X-API-Key
const CHAVE_PUBLICA = process.env.LIFEOS_CHAVE_PUBLICA || "";
const PUBLICAS = (process.env.LIFEOS_ROTAS_PUBLICAS || "").split(",").map((r) => r.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean);
function ehPublica(url) {
  let c;
  try {
    c = decodeURIComponent((url || "/").split("?")[0]).replace(/^\/+|\/+$/g, "");
  } catch {
    return true; // um caminho que nem decodifica: pede a chave
  }
  return PUBLICAS.some((r) => c === r || c.startsWith(`${r}/`));
}
const mesmaChave = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
app.addHook("onRequest", async (req, res) => {
  if (!PUBLICAS.length || !ehPublica(req.url)) return;
  const chave = req.headers["x-api-key"];
  if (typeof chave !== "string" || !chave) return res.code(401).send({ ok: false, erro: "chave faltando: mande a chave do app no cabeçalho X-API-Key" });
  if (!CHAVE_PUBLICA || !mesmaChave(chave, CHAVE_PUBLICA)) return res.code(401).send({ ok: false, erro: "chave errada" });
});

app.setErrorHandler((erro, req, res) => {
  if (erro.validation || (erro.statusCode && erro.statusCode < 500)) return res.code(erro.statusCode || 400).send({ ok: false, erro: erro.message });
  console.error(erro);
  return res.code(500).send({ ok: false, erro: "O app teve um problema. Veja os logs." });
});

await app.register(rotas, { prefix: "/api", db });

if (existsSync(TELA)) {
  await app.register(fastifyStatic, { root: TELA, prefix: "/", index: ["index.html"], wildcard: true });
  app.setNotFoundHandler((req, res) => {
    if (req.method !== "GET" || req.url.startsWith("/api/")) return res.code(404).send({ ok: false, erro: "não achei esse caminho" });
    return res.sendFile("index.html");
  });
} else {
  // sem a tela construída (rodando sem o Docker): só uma página que diz isso
  app.get("/", (req, res) =>
    res
      .type("text/html; charset=utf-8")
      .send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${NOME}</title><p>A tela de ${NOME} ainda não foi construída: rode <code>npm run build</code> na pasta <code>tela/</code> (o Docker faz isso sozinho).</p></html>`),
  );
  app.setNotFoundHandler((req, res) => res.code(404).send({ ok: false, erro: "não achei esse caminho" }));
}

await app.listen({ port: PORTA, host: "0.0.0.0" });
console.log(`${NOME} ouvindo na ${PORTA}, base ${BASE}, banco ${ARQUIVO_DO_BANCO}${existsSync(TELA) ? "" : " (sem a tela construída)"}`);

const fechar = () =>
  app.close().then(() => {
    db.close();
    process.exit(0);
  });
process.on("SIGTERM", fechar);
process.on("SIGINT", fechar);
