import compressao from "@fastify/compress";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";

/**
 * Compressão das respostas (gzip e brotli), para o `GET /api/estado` do cofre grande e para o front estático.
 *
 * O nome começa com `0-` de propósito: o `@fastify/compress` se liga a cada rota no momento em que ela é registrada
 * (gancho `onRoute`), e o servidor carrega `api/` em ordem de nome; este arquivo vem antes de todos.
 *
 * Fica de fora o que leva segredo: o `index.html` traz o token da instalação, e página com segredo não é comprimida
 * (a classe de ataque BREACH). O SSE (`res.hijack()`) não passa pelo `onSend` e segue sem compressão. Pedido
 * comprimido não é aceito (`globalDecompression: false`): o limite do corpo continua valendo para o que chega.
 */
const SEM_COMPRESSAO = new Set(["/", "/index.html"]);

const rotas: ModuloDeRotas = async (app) => {
  app.addHook("onRoute", (rota) => {
    if (SEM_COMPRESSAO.has(rota.url)) rota.compress = false;
  });
  await app.register(compressao, { global: true, encodings: ["br", "gzip"], globalDecompression: false, threshold: 2048 });
};

export default rotas;
