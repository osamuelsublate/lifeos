import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { esperarQue, etapa, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

// Perguntas do Claude ao usuário (prompt §6.7): no chat num pedido seu; em Aprovações numa rotina.
let p: Ponte;
beforeAll(async () => {
  p = await ponteDeTeste({ porta: 7779 });
});
afterAll(() => p.fechar());

describe("perguntas", () => {
  it("num pedido seu: evento `pergunta`, a resposta volta por /responder e a execução segue", async () => {
    const ex = await p.pedir("/criar-app de leituras");
    await esperarQue(() => !!p.execucoes.obter(ex.id)?.pergunta);
    const { corpo: e } = await p.api("GET", `/api/execucoes/${ex.id}`);
    expect(e.estado).toBe("aguardando"); // libera a vaga da fila, mas não vai para Aprovações
    expect(e.pergunta.perguntas.questions[0].question).toBe("Para que você quer o app?");
    expect(etapa(e, "pergunta")!.estado).toBe("aguardando");
    expect(p.aprovacoes.listar({ execucao: ex.id })).toHaveLength(0);
    expect(p.execucoes.eventosDe(ex.id).some((r) => r.tipo === "pergunta")).toBe(true);

    // resposta para outra pergunta: 409
    expect((await p.api("POST", `/api/execucoes/${ex.id}/responder`, { pergunta: "p-outra", respostas: {} })).status).toBe(409);

    const r = await p.api("POST", `/api/execucoes/${ex.id}/responder`, {
      pergunta: e.pergunta.id,
      respostas: { answers: { "Para que você quer o app?": "Organizar uma coleção" } },
    });
    expect(r.status).toBe(200);
    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("feito");
    expect(fim.pergunta ?? null).toBeNull();
    expect(etapa(fim, "pergunta")!.linhas).toEqual(["uma pergunta antes de montar o app", "você respondeu", "resposta: Organizar uma coleção"]);
    expect(p.entregas.achar(ex.id)).toMatchObject({ tipo: "criado", titulo: "App novo pronto" });
  });

  it("numa rotina: a pergunta vira uma aprovação do tipo 'pergunta'", async () => {
    const ex = p.execucoes.abrir({ pedido: "/criar-app", modelo: "opus", origem: "rotina", contexto: [], anexos: [] });
    await p.ate(ex.id, "aguardando");
    const ap = p.aprovacoes.achar(ex.id)!;
    expect(ap).toMatchObject({ tipo: "pergunta", estado: "pendente", ferramenta: "AskUserQuestion", acao: "Responder: Para que você quer o app?" });
    const aviso = p.notificacoes.listar().find((n) => n.rota === `aprovacoes/${ex.id}`)!;
    expect(aviso.txt).toContain("Falta a sua resposta: Responder: Para que você quer o app?");

    // responder pela execução também resolve a aprovação
    await p.api("POST", `/api/execucoes/${ex.id}/responder`, { respostas: { answers: { "Para que você quer o app?": "Acompanhar algo" } } });
    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("feito");
    expect(p.aprovacoes.achar(ap.id)!).toMatchObject({ estado: "aprovada", resposta: { answers: { "Para que você quer o app?": "Acompanhar algo" } } });
    expect(etapa(fim, "pergunta")!.linhas.at(-1)).toBe("resposta: Acompanhar algo");
  });

  it("sem pergunta esperando: 409", async () => {
    const ex = await p.pedir("/diario");
    await p.execucoes.esperar(ex.id);
    const r = await p.api("POST", `/api/execucoes/${ex.id}/responder`, { respostas: "sim" });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toBe("Não há pergunta esperando resposta nesta execução.");
  });
});
