import { join } from "node:path";
import type { FastifyError } from "fastify";
import { servico } from "../contrato/servicos.ts";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { ErroDaVoz, lerConfigDaVoz, Voz, type ServicoVoz } from "../voz/transcritor.ts";
import { grandeDemais, lerWav, MAX_BYTES } from "../voz/wav.ts";
import { registrarFatia } from "./estado.ts";

/**
 * A voz do chat (o microfone da barra), transcrita aqui mesmo pelo Whisper.
 *
 * - `GET /api/voz` → `{ estado, progresso?, modelo, tamanhoMB?, baixado, erro? }`
 * - `POST /api/voz/preparar` → começa a baixar/carregar o modelo (202); o progresso vai pelo SSE
 *   (`muda` com `recurso: "voz"`, o dado é a mesma situação do GET).
 * - `POST /api/voz/transcrever` (corpo: WAV PCM 16-bit mono 16 kHz, até 2 min) → `{ texto, ms, segundos }`.
 *   Se o modelo ainda não carregou, carrega e espera.
 *
 * O serviço fica em `ctx.servicos.get("voz")` (interface `ServicoVoz`); os testes trocam por um com carregador falso.
 */
const rotas: ModuloDeRotas = async (app, ctx) => {
  const cfg = lerConfigDaVoz();
  const voz = new Voz({
    ...cfg,
    pasta: join(ctx.config.pastaDeDados, "modelos"),
    aoMudar: (s) => ctx.eventos.mudou({ recurso: "voz", op: "mudou", dado: s }),
  });
  ctx.servicos.set("voz", voz);
  ctx.aoFechar.push(() => voz.fechar());
  const atual = () => servico<ServicoVoz>(ctx, "voz");
  registrarFatia(ctx, "voz", () => atual().situacao());

  app.get("/api/voz", async () => atual().situacao());

  app.post("/api/voz/preparar", async (_req, res) => {
    const v = atual();
    v.preparar().catch(() => undefined); // o erro fica na situação e vai pelo SSE
    return res.code(202).send(v.situacao());
  });

  // o áudio chega cru: um escopo próprio, para o leitor binário não valer para as rotas das outras frentes
  await app.register(async (escopo) => {
    escopo.addContentTypeParser("*", { parseAs: "buffer", bodyLimit: MAX_BYTES }, (_req, corpo, pronto) => pronto(null, corpo));
    escopo.setErrorHandler((e: FastifyError) => {
      if (e.code === "FST_ERR_CTP_BODY_TOO_LARGE") throw grandeDemais();
      if (e instanceof ErroDaVoz) throw new ErroDaPonte(503, "voz_indisponivel", e.message);
      throw e;
    });

    escopo.post("/api/voz/transcrever", async (req) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw invalido("Envie o áudio no corpo, em WAV PCM 16 kHz mono.");
      const audio = lerWav(req.body);
      const r = await atual().transcrever(audio.amostras);
      return { texto: r.texto, ms: r.ms, segundos: Math.round(audio.segundos * 10) / 10 };
    });
  });
};

export default rotas;
