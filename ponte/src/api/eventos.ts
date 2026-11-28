import type { ModuloDeRotas } from "../nucleo/contexto.ts";
import type { EventoGlobal } from "../nucleo/eventos.ts";

/** O SSE global: `muda`, `entrega`, `notif`, `execucao`, `aprovacao`. O token vem em `?t=`. */
const rotas: ModuloDeRotas = (app, ctx) => {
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
    };
    req.raw.on("close", encerrar);
    ctx.aoFechar.push(() => {
      encerrar();
      raw.end();
    });
  });
};

export default rotas;
