import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { esperarQue, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/** Achado 6: duas perguntas no chat travavam a fila (a execução que pergunta continuava "rodando" e ocupava a vaga). */

let p: Ponte;
beforeAll(async () => {
  p = await ponteDeTeste({ porta: 7787 });
});
afterAll(() => p.fechar());

describe("correções do motor (6): pergunta no chat libera a vaga", () => {
  it("duas execuções perguntando não seguram a terceira; com a resposta, a execução volta a rodar", async () => {
    const a = await p.pedir("/criar-app de leituras");
    const b = await p.pedir("/criar-app de viagens");
    await esperarQue(() => !!p.execucoes.obter(a.id)?.pergunta && !!p.execucoes.obter(b.id)?.pergunta);
    expect(p.execucoes.obter(a.id)!.estado).toBe("aguardando");
    expect(p.execucoes.obter(b.id)!.estado).toBe("aguardando");

    // a terceira não fica presa na fila
    const c = await p.pedir("/diario");
    expect((await p.execucoes.esperar(c.id)).estado).toBe("feito");

    const e = p.execucoes.obter(a.id)!;
    const r = await p.api("POST", `/api/execucoes/${a.id}/responder`, {
      pergunta: e.pergunta!.id,
      respostas: { answers: { "Para que você quer o app?": "Organizar uma coleção" } },
    });
    expect(r.status).toBe(200);
    expect(p.execucoes.obter(a.id)!.estado).not.toBe("aguardando");
    expect((await p.execucoes.esperar(a.id)).estado).toBe("feito");
    p.execucoes.cancelar(b.id);
  });
});
