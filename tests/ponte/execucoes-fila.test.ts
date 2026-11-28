import { afterEach, describe, expect, it } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso, Motor } from "../../ponte/src/contrato/execucao.ts";
import { esperarQue, etapa, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

let p: Ponte | undefined;
afterEach(async () => {
  await p?.fechar();
  p = undefined;
});

/** Um motor que só termina quando mandam (ou quando o sinal aborta), e guarda o sinal de cada execução. */
function motorControlado() {
  const sinais = new Map<string, AbortSignal>();
  const soltar = new Map<string, () => void>();
  const motor: Motor = {
    nome: "simulado",
    async *executar(em: ExecucaoEmCurso, sinal: AbortSignal): AsyncIterable<EventoDoMotor> {
      sinais.set(em.execucao.id, sinal);
      yield { tipo: "inicio", sessao: `s-${em.execucao.id}` };
      yield { tipo: "etapa_abriu", etapa: { id: "x", nome: "Executar", deps: [] } };
      await new Promise<void>((resolver, rejeitar) => {
        soltar.set(em.execucao.id, resolver);
        sinal.addEventListener("abort", () => rejeitar(Object.assign(new Error("abortado"), { name: "AbortError" })), { once: true });
      });
      yield { tipo: "etapa_fechou", etapa: "x", estado: "feito" };
      yield { tipo: "fim", ok: true, texto: "pronto" };
    },
  };
  return { motor, sinais, soltar };
}

describe("a fila: no máximo 2 rodando", () => {
  it("a terceira espera na fila e começa quando uma vaga abre", async () => {
    const m = motorControlado();
    p = await ponteDeTeste({ porta: 7771, dubleDoMotor: m.motor });
    const [a, b, c] = [await p.pedir("pedido um"), await p.pedir("pedido dois"), await p.pedir("pedido três")];
    expect([a.id, b.id, c.id]).toEqual(["1037", "1038", "1039"]); // id numérico crescente, como o protótipo
    await esperarQue(() => m.sinais.size === 2);
    const estados = () => [a, b, c].map((x) => p!.execucoes.obter(x.id)!.estado);
    expect(estados()).toEqual(["rodando", "rodando", "fila"]);
    expect((await p.api("GET", "/api/execucoes?estado=fila")).corpo.map((x: { id: string }) => x.id)).toEqual([c.id]);

    m.soltar.get(a.id)!();
    await p.execucoes.esperar(a.id);
    await esperarQue(() => p!.execucoes.obter(c.id)!.estado === "rodando");
    expect(estados()).toEqual(["feito", "rodando", "rodando"]);
    await esperarQue(() => m.soltar.has(c.id));
    m.soltar.get(b.id)!();
    m.soltar.get(c.id)!();
    await Promise.all([p.execucoes.esperar(b.id), p.execucoes.esperar(c.id)]);
    expect(estados()).toEqual(["feito", "feito", "feito"]);
  });

  it("uma execução parada em Aprovações libera a vaga (como passo(), que só conta 'rodando')", async () => {
    p = await ponteDeTeste({ porta: 7771, tiqueMs: 20 });
    const r1 = p.execucoes.abrir({ pedido: "/agendar dentista", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] });
    const r2 = p.execucoes.abrir({ pedido: "/agendar oculista", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] });
    const r3 = await p.pedir("/diario");
    expect(p.execucoes.obter(r3.id)!.estado).toBe("fila");
    await p.ate(r1.id, "aguardando");
    await p.ate(r2.id, "aguardando");
    await esperarQue(() => p!.execucoes.obter(r3.id)!.estado !== "fila");
    expect((await p.execucoes.esperar(r3.id)).estado).toBe("feito");
    p.execucoes.cancelar(r1.id);
    p.execucoes.cancelar(r2.id);
  });
});

describe("cancelar", () => {
  it("aborta o AbortSignal do motor e encerra como cancelado, sem entrega", async () => {
    const m = motorControlado();
    p = await ponteDeTeste({ porta: 7771, dubleDoMotor: m.motor });
    const ex = await p.pedir("/rascunho post da semana");
    await esperarQue(() => m.sinais.has(ex.id));
    const r = await p.api("POST", `/api/execucoes/${ex.id}/cancelar`);
    expect(r.status).toBe(200);
    expect(r.corpo.estado).toBe("cancelado");
    expect(m.sinais.get(ex.id)!.aborted).toBe(true);
    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("cancelado");
    expect(fim.fim).toBeTypeOf("number");
    expect(etapa(fim, "x")!.estado).toBe("erro");
    expect(p.entregas.listar({ execucao: ex.id })).toHaveLength(0);
    // cancelar de novo: já terminou
    expect((await p.api("POST", `/api/execucoes/${ex.id}/cancelar`)).status).toBe(409);
  });

  it("na fila: sai da fila sem rodar", async () => {
    const m = motorControlado();
    p = await ponteDeTeste({ porta: 7771, dubleDoMotor: m.motor });
    const a = await p.pedir("um");
    const b = await p.pedir("dois");
    const c = await p.pedir("três");
    expect((await p.api("POST", `/api/execucoes/${c.id}/cancelar`)).corpo.estado).toBe("cancelado");
    await esperarQue(() => m.soltar.has(a.id) && m.soltar.has(b.id));
    m.soltar.get(a.id)!();
    await p.execucoes.esperar(a.id);
    expect(m.sinais.has(c.id)).toBe(false);
    m.soltar.get(b.id)!();
    await p.execucoes.esperar(b.id);
  });

  it("aguardando: a aprovação vira cancelada", async () => {
    p = await ponteDeTeste({ porta: 7771 });
    const ex = p.execucoes.abrir({ pedido: "/compras", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] });
    await p.ate(ex.id, "aguardando");
    await p.api("POST", `/api/execucoes/${ex.id}/cancelar`);
    expect((await p.execucoes.esperar(ex.id)).estado).toBe("cancelado");
    expect(p.aprovacoes.achar(ex.id)!.estado).toBe("cancelada");
    expect((await p.api("POST", `/api/aprovacoes/${ex.id}`, { decisao: "aprovar" })).status).toBe(409);
  });

  it("execução que não existe → 404 com a mensagem pronta", async () => {
    p = await ponteDeTeste({ porta: 7771 });
    const r = await p.api("POST", "/api/execucoes/9999/cancelar");
    expect(r.status).toBe(404);
    expect(r.corpo.erro.mensagem).toBe("Esta execução não existe.");
    expect((await p.api("POST", "/api/execucoes", { pedido: "" })).status).toBe(400);
  });
});
