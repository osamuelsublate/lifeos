import { describe, expect, it } from "vitest";
import type { EventoDoMotor, Motor } from "../../ponte/src/contrato/execucao.ts";
import { esperarQue, etapa, ponteDeTeste } from "./execucoes-ajuda.ts";

// "A espera sobrevive à tela, não ao processo" (prompt §6.4): a ponte reinicia com uma aprovação pendente.
describe("reinício com aprovação pendente", () => {
  it("a execução vira interrompida, a aprovação continua com o rascunho, e reexecutar aplica a decisão", async () => {
    const antes = await ponteDeTeste({ porta: 7772 });
    const ex = antes.execucoes.abrir({ pedido: "/pagar-contas", modelo: "sonnet", origem: "rotina", contexto: [], anexos: [] }, { rotina: "Pagar contas" });
    await antes.ate(ex.id, "aguardando");
    await antes.fechar(); // o processo cai com uma aprovação pendente

    const depois = await ponteDeTeste({ porta: 7772, base: antes.base });
    try {
      const { corpo: e } = await depois.api("GET", `/api/execucoes/${ex.id}`);
      expect(e.estado).toBe("interrompida");
      expect(e.erro).toBe("A ponte reiniciou no meio da execução.");
      expect(etapa(e, "aprova")!.estado).toBe("aguardando");
      expect(e.rascunho).toMatch(/^Boleto: Condomínio Ed\. Aurora/);

      const { corpo: ap } = await depois.api("GET", `/api/aprovacoes/${ex.id}`);
      expect(ap).toMatchObject({ estado: "pendente", acao: "Pagar boleto do condomínio · R$ 742,00" });
      expect(ap.rascunho).toMatch(/^Boleto: Condomínio Ed\. Aurora/);
      expect((await depois.api("GET", "/api/estado")).corpo.aprovacoes.some((a: { id: string }) => a.id === ap.id)).toBe(true);

      // decidir depois do reinício: guarda a decisão e avisa que não há quem espere
      const r = await depois.api("POST", `/api/aprovacoes/${ap.id}`, { decisao: "aprovar", entradaEditada: { ...ap.entrada, texto: "Boleto: Condomínio\nValor: R$ 742,00\nPagar em: 28/11" } });
      expect(r.corpo).toMatchObject({ estado: "aprovada", interrompida: true, editado: true });
      expect(depois.execucoes.obter(ex.id)!.estado).toBe("interrompida");

      // "Rodar de novo com esta decisão"
      const { status, corpo: nova } = await depois.api("POST", `/api/execucoes/${ex.id}/reexecutar`);
      expect(status).toBe(201);
      expect(nova).toMatchObject({ de: ex.id, gatilho: "rotina", rotina: "Pagar contas", fluxo: "/pagar-contas" });
      const fim = await depois.execucoes.esperar(nova.id);
      expect(fim.estado).toBe("feito");
      expect(fim.decisao).toMatchObject({ tipo: "aprovado", editado: true });
      expect(etapa(fim, "paga")!.estado).toBe("feito");
      const apNova = depois.aprovacoes.achar(nova.id)!;
      expect(apNova).toMatchObject({ estado: "aprovada", nota: "decisão tomada antes do reinício da ponte" });
      expect(apNova.entradaEditada).toMatchObject({ texto: "Boleto: Condomínio\nValor: R$ 742,00\nPagar em: 28/11" });
      // ninguém foi avisado de "Falta o seu ok" de novo
      expect(depois.notificacoes.listar({ limite: 500 }).some((n) => n.rota === `aprovacoes/${nova.id}`)).toBe(false);
    } finally {
      await depois.fechar();
    }
  });

  it("o que estava rodando vira interrompida; o que estava na fila volta para a fila e roda", async () => {
    const parado: Motor = {
      nome: "simulado",
      async *executar(_em, sinal): AsyncIterable<EventoDoMotor> {
        yield { tipo: "inicio" };
        await new Promise((_r, rejeitar) => sinal.addEventListener("abort", () => rejeitar(new Error("abortado")), { once: true }));
      },
    };
    const antes = await ponteDeTeste({ porta: 7772, dubleDoMotor: parado });
    const [a, b, c] = [await antes.pedir("um"), await antes.pedir("dois"), await antes.pedir("/diario")];
    await esperarQue(() => antes.execucoes.obter(b.id)!.estado === "rodando");
    expect(antes.execucoes.obter(c.id)!.estado).toBe("fila");
    await antes.fechar();

    const depois = await ponteDeTeste({ porta: 7772, base: antes.base });
    try {
      expect(depois.execucoes.obter(a.id)!.estado).toBe("interrompida");
      expect(depois.execucoes.obter(b.id)!.estado).toBe("interrompida");
      expect((await depois.execucoes.esperar(c.id)).estado).toBe("feito");
    } finally {
      await depois.fechar();
    }
  });

  it("reexecutar com a decisão no corpo (recusar) encerra a nova como cancelada", async () => {
    const antes = await ponteDeTeste({ porta: 7773 });
    const ex = antes.execucoes.abrir({ pedido: "/compras", modelo: "haiku", origem: "tarefa", contexto: [], anexos: [] });
    await antes.ate(ex.id, "aguardando");
    await antes.fechar();

    const depois = await ponteDeTeste({ porta: 7773, base: antes.base });
    try {
      expect(depois.execucoes.obter(ex.id)!.estado).toBe("interrompida");
      const { corpo: nova } = await depois.api("POST", `/api/execucoes/${ex.id}/reexecutar`, { decisao: "recusar", nota: "compro na feira" });
      expect(depois.aprovacoes.achar(ex.id)!).toMatchObject({ estado: "recusada", nota: "compro na feira" });
      const fim = await depois.execucoes.esperar(nova.id);
      expect(fim.estado).toBe("cancelado");
      expect(etapa(fim, "pedido")!.estado).toBe("fila");
      // o id continua crescendo depois do reinício
      expect(Number(nova.id)).toBeGreaterThan(Number(ex.id));
    } finally {
      await depois.fechar();
    }
  });

  it("rodar de novo uma recusada (não interrompida) pede o ok outra vez", async () => {
    const p = await ponteDeTeste({ porta: 7774 });
    try {
      const ex = p.execucoes.abrir({ pedido: "/agendar dentista", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] });
      await p.ate(ex.id, "aguardando");
      await p.api("POST", `/api/aprovacoes/${ex.id}`, { decisao: "recusar" });
      await p.execucoes.esperar(ex.id);
      const { corpo: nova } = await p.api("POST", `/api/execucoes/${ex.id}/reexecutar`);
      await p.ate(nova.id, "aguardando");
      expect(p.aprovacoes.achar(nova.id)!.estado).toBe("pendente");
      p.execucoes.cancelar(nova.id);
    } finally {
      await p.fechar();
    }
  });
});
