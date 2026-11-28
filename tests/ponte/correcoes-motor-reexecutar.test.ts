import { describe, expect, it } from "vitest";
import type { EventoDoMotor, Motor } from "../../ponte/src/contrato/execucao.ts";
import { esperarQue, ponteDeTeste } from "./execucoes-ajuda.ts";

/**
 * Achado 3: "Rodar de novo" reaproveitava a aprovação só pelo nome da ferramenta. Uma decisão que a interrompida já
 * tinha consumido (o e-mail já saiu) aprovava de novo a mesma ferramenta, com outra entrada, sem perguntar.
 */

const GMAIL = "mcp__claude_ai_Gmail__send_message";

/** Um motor que pede, em ordem, as aprovações da lista, e anota o que foi aprovado. */
function motorQuePede(pedidos: Array<{ ferramenta: string; entrada: Record<string, unknown> }>, saiu: unknown[]): Motor {
  return {
    nome: "simulado",
    async *executar(_em, sinal, servicos): AsyncIterable<EventoDoMotor> {
      yield { tipo: "inicio" };
      for (const p of pedidos) {
        const d = await servicos.pedirAprovacao(p.ferramenta, p.entrada, sinal);
        if (d.aprovado) saiu.push(d.entradaEditada ?? p.entrada);
      }
      yield { tipo: "fim", ok: true };
    },
  };
}

async function interromperComDuas(porta: number, pedidos: Array<{ ferramenta: string; entrada: Record<string, unknown> }>) {
  const saiuAntes: unknown[] = [];
  const antes = await ponteDeTeste({ porta, dubleDoMotor: motorQuePede(pedidos, saiuAntes) });
  const ex = antes.execucoes.abrir({ pedido: "/triagem-email", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] }, { rotina: "Triagem" });
  await antes.ate(ex.id, "aguardando");
  const primeira = antes.aprovacoes.achar(ex.id)!;
  await antes.api("POST", `/api/aprovacoes/${primeira.id}`, { decisao: "aprovar" });
  await esperarQue(() => antes.aprovacoes.listar({ execucao: ex.id, estado: "pendente" }).length === 1);
  await antes.fechar(); // cai com a segunda pendente
  return { ex, base: antes.base, saiuAntes, primeira };
}

describe("correções do motor (3): rodar de novo uma interrompida", () => {
  it("a aprovação já consumida não vale de novo; só a que estava pendente, com a entrada igual", async () => {
    const pedidos = [
      { ferramenta: GMAIL, entrada: { to: "ana@example.com", subject: "Primeiro" } },
      { ferramenta: GMAIL, entrada: { to: "bia@example.com", subject: "Segundo" } },
    ];
    const { ex, base, saiuAntes } = await interromperComDuas(7783, pedidos);
    expect(saiuAntes).toEqual([pedidos[0]!.entrada]);

    const saiu: unknown[] = [];
    const depois = await ponteDeTeste({ porta: 7783, base, dubleDoMotor: motorQuePede(pedidos, saiu) });
    try {
      expect(depois.execucoes.obter(ex.id)!.estado).toBe("interrompida");
      const pendente = depois.aprovacoes.listar({ execucao: ex.id, estado: "pendente" })[0]!;
      await depois.api("POST", `/api/aprovacoes/${pendente.id}`, { decisao: "aprovar" });
      const { corpo: nova } = await depois.api("POST", `/api/execucoes/${ex.id}/reexecutar`);

      // a primeira (o e-mail para a Ana, já enviado) para em Aprovações de novo: não sai calada
      await depois.ate(nova.id, "aguardando");
      const ap1 = depois.aprovacoes.achar(nova.id)!;
      expect(ap1).toMatchObject({ estado: "pendente", entrada: pedidos[0]!.entrada });
      expect(saiu).toEqual([]);
      await depois.api("POST", `/api/aprovacoes/${ap1.id}`, { decisao: "aprovar" });
      // a segunda (a que estava pendente, com a mesma entrada) usa a decisão tomada depois do reinício
      const fim = await depois.execucoes.esperar(nova.id);
      expect(fim.estado).toBe("feito");
      expect(saiu).toEqual([pedidos[0]!.entrada, pedidos[1]!.entrada]);
      expect(depois.aprovacoes.listar({ execucao: nova.id }).find((a) => a.entrada.subject === "Segundo")).toMatchObject({
        estado: "aprovada",
        nota: "decisão tomada antes do reinício da ponte",
      });
    } finally {
      await depois.fechar();
    }
  });

  it("com a entrada diferente, a decisão prévia não vale", async () => {
    const antesPedidos = [
      { ferramenta: GMAIL, entrada: { to: "ana@example.com", subject: "Primeiro" } },
      { ferramenta: GMAIL, entrada: { to: "bia@example.com", subject: "Segundo" } },
    ];
    const { ex, base } = await interromperComDuas(7784, antesPedidos);
    const saiu: unknown[] = [];
    // na nova rodada, o Claude pede a segunda com outra entrada (outro destinatário)
    const depoisPedidos = [{ ferramenta: GMAIL, entrada: { to: "outro@example.com", subject: "Segundo", texto: { aninhado: [1, 2] } } }];
    const depois = await ponteDeTeste({ porta: 7784, base, dubleDoMotor: motorQuePede(depoisPedidos, saiu) });
    try {
      const pendente = depois.aprovacoes.listar({ execucao: ex.id, estado: "pendente" })[0]!;
      await depois.api("POST", `/api/aprovacoes/${pendente.id}`, { decisao: "aprovar" });
      const { corpo: nova } = await depois.api("POST", `/api/execucoes/${ex.id}/reexecutar`);
      await depois.ate(nova.id, "aguardando");
      expect(depois.aprovacoes.achar(nova.id)).toMatchObject({ estado: "pendente" });
      expect(saiu).toEqual([]);
      depois.execucoes.cancelar(nova.id);
    } finally {
      await depois.fechar();
    }
  });

  it("a mesma entrada com as chaves em outra ordem vale (comparação profunda)", async () => {
    const pedidos = [
      { ferramenta: GMAIL, entrada: { to: "ana@example.com", subject: "Primeiro" } },
      { ferramenta: GMAIL, entrada: { to: "bia@example.com", subject: "Segundo", extra: { a: 1, b: [1, { c: 2 }] } } },
    ];
    const { ex, base } = await interromperComDuas(7785, pedidos);
    const saiu: unknown[] = [];
    const depoisPedidos = [{ ferramenta: GMAIL, entrada: { extra: { b: [1, { c: 2 }], a: 1 }, subject: "Segundo", to: "bia@example.com" } }];
    const depois = await ponteDeTeste({ porta: 7785, base, dubleDoMotor: motorQuePede(depoisPedidos, saiu) });
    try {
      const pendente = depois.aprovacoes.listar({ execucao: ex.id, estado: "pendente" })[0]!;
      await depois.api("POST", `/api/aprovacoes/${pendente.id}`, { decisao: "aprovar" });
      const { corpo: nova } = await depois.api("POST", `/api/execucoes/${ex.id}/reexecutar`);
      expect((await depois.execucoes.esperar(nova.id)).estado).toBe("feito");
      expect(saiu).toHaveLength(1);
    } finally {
      await depois.fechar();
    }
  });

  it("publicar_artefato nunca reaproveita a decisão", async () => {
    const pub = { ferramenta: "mcp__lifeos__publicar_artefato", entrada: { slug: "gastos", html: "<p>oi</p>" } };
    const pedidos = [{ ferramenta: GMAIL, entrada: { to: "ana@example.com", subject: "Primeiro" } }, pub];
    const { ex, base } = await interromperComDuas(7786, pedidos);
    const saiu: unknown[] = [];
    const depois = await ponteDeTeste({ porta: 7786, base, dubleDoMotor: motorQuePede([pub], saiu) });
    try {
      const pendente = depois.aprovacoes.listar({ execucao: ex.id, estado: "pendente" })[0]!;
      expect(pendente.ferramenta).toBe(pub.ferramenta);
      await depois.api("POST", `/api/aprovacoes/${pendente.id}`, { decisao: "aprovar" });
      const { corpo: nova } = await depois.api("POST", `/api/execucoes/${ex.id}/reexecutar`);
      await depois.ate(nova.id, "aguardando");
      expect(depois.aprovacoes.achar(nova.id)).toMatchObject({ estado: "pendente", tipo: "publicar" });
      expect(saiu).toEqual([]);
      depois.execucoes.cancelar(nova.id);
    } finally {
      await depois.fechar();
    }
  });
});
