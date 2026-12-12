import type { ServerResponse } from "node:http";
import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import type { EventoGlobal } from "../nucleo/eventos.ts";

/** O SSE global: `muda`, `entrega`, `notif`, `execucao`, `aprovacao`, `app-projeto`, `app`. O token vem em `?t=`. */
const rotas: ModuloDeRotas = (app, ctx) => {
  // as conexões abertas; uma só função de fechamento para todas (antes, cada conexão empilhava a sua em `aoFechar`)
  const abertas = new Map<ServerResponse, () => void>();
  ctx.aoFechar.push(() => {
    for (const [raw, encerrar] of abertas) {
      encerrar();
      raw.end();
    }
    abertas.clear();
  });

  app.get("/api/eventos", (req, res) => {
    res.hijack();
    const raw = res.raw;
    raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const mandar = (e: EventoGlobal) => raw.write(`id: ${e.seq}\nevent: ${e.canal}\ndata: ${JSON.stringify(e.dado)}\n\n`);

    raw.write(`retry: 2000\n\n`);
    const ultimo = Number(req.headers["last-event-id"] ?? NaN);
    if (Number.isFinite(ultimo)) ctx.eventos.depoisDe(ultimo).forEach(mandar);

    const parar = ctx.eventos.ouvir(mandar);
    const pulso = setInterval(() => raw.write(`: pulso\n\n`), 15000);
    const encerrar = () => {
      clearInterval(pulso);
      parar();
      abertas.delete(raw);
    };
    abertas.set(raw, encerrar);
    req.raw.on("close", encerrar);
  });
};

export default rotas;
