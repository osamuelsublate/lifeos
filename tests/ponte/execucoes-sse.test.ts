import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { ponteDeTeste, TOKEN, type Ponte } from "./execucoes-ajuda.ts";

const PORTA = 7775;
let p: Ponte;
beforeAll(async () => {
  p = await ponteDeTeste({ porta: PORTA, tiqueMs: 5 });
  await p.app.listen({ host: "127.0.0.1", port: PORTA });
});
afterAll(() => p.fechar());

interface Registro {
  seq: number;
  tipo: string;
  [k: string]: unknown;
}

/** Lê o SSE de uma execução até `parar` dizer chega (ou o tempo acabar). */
async function lerSse(id: string, parar: (r: Registro[]) => boolean, ultimo?: number, ms = 5000): Promise<{ registros: Registro[]; ids: number[] }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const r = await fetch(`http://127.0.0.1:${PORTA}/api/execucoes/${id}/eventos?t=${TOKEN}`, {
    signal: ctrl.signal,
    headers: ultimo ? { "Last-Event-ID": String(ultimo) } : {},
  });
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toMatch(/^text\/event-stream/);
  const registros: Registro[] = [];
  const ids: number[] = [];
  const leitor = r.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    while (!parar(registros)) {
      const { value, done } = await leitor.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k: number;
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const bloco = buf.slice(0, k);
        buf = buf.slice(k + 2);
        const id = /^id: (\d+)$/m.exec(bloco)?.[1];
        const data = /^data: (.*)$/m.exec(bloco)?.[1];
        expect(/^event:/m.test(bloco)).toBe(false); // sem nome: o front usa onmessage
        if (id) ids.push(Number(id));
        if (data) registros.push(JSON.parse(data) as Registro);
      }
    }
  } catch (e) {
    if ((e as Error).name !== "AbortError") throw e;
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
  return { registros, ids };
}

const terminou = (rs: Registro[]) => rs.some((r) => r.tipo === "estado" && ["feito", "erro", "cancelado"].includes(r.estado as string));

describe("o SSE da execução", () => {
  it("quem chega depois do fim recebe tudo desde o início, na ordem", async () => {
    const ex = await p.pedir("/agendar dentista");
    const fim = await p.execucoes.esperar(ex.id);
    const { registros, ids } = await lerSse(ex.id, terminou);
    expect(registros.map((r) => r.seq)).toEqual(registros.map((_, k) => k + 1));
    expect(ids).toEqual(registros.map((r) => r.seq));
    expect(registros[0]).toMatchObject({ seq: 1, tipo: "estado", estado: "fila" });
    expect(registros[1]).toMatchObject({ tipo: "estado", estado: "rodando" });
    expect(registros[2]).toMatchObject({ tipo: "inicio" });
    const tipos = new Set(registros.map((r) => r.tipo));
    for (const t of ["etapa_abriu", "etapa_linha", "etapa_fechou", "uso", "entrega", "fim"]) expect(tipos.has(t)).toBe(true);
    expect(registros.filter((r) => r.tipo === "etapa_linha").map((r) => r.linha)).toContain("o seu pedido já é o ok: seguiu sem passar por Aprovações");
    expect(registros.at(-1)).toMatchObject({ tipo: "estado", estado: "feito" });
    // é o mesmo que ficou gravado em eventos_execucao
    expect(registros.length).toBe(p.execucoes.eventosDe(ex.id).length);
    expect(fim.estado).toBe("feito");
  });

  it("quem chega no meio também recebe desde o início, e depois ao vivo até o fim", async () => {
    const ex = await p.pedir("/planejar-semana");
    await new Promise((r) => setTimeout(r, 30)); // já andou um pouco
    expect(p.execucoes.obter(ex.id)!.estado).toBe("rodando");
    const { registros } = await lerSse(ex.id, terminou);
    expect(registros[0]).toMatchObject({ seq: 1, estado: "fila" });
    expect(registros.map((r) => r.seq)).toEqual(registros.map((_, k) => k + 1));
    expect(registros.at(-1)).toMatchObject({ tipo: "estado", estado: "feito" });
    // as etapas paralelas por deps: agenda, tarefas e hábitos abrem antes de "Montar o plano" fechar nenhuma delas
    const abriu = registros.filter((r) => r.tipo === "etapa_abriu").map((r) => (r.etapa as { id: string }).id);
    expect(abriu.slice(0, 4)).toEqual(["ctx", "agenda", "tarefas", "habitos"]);
    const k = registros.findIndex((r) => r.tipo === "etapa_abriu" && (r.etapa as { id: string }).id === "habitos");
    const fechouAgenda = registros.findIndex((r) => r.tipo === "etapa_fechou" && r.etapa === "agenda");
    expect(k).toBeLessThan(fechouAgenda);
  });

  it("Last-Event-ID retoma sem repetir", async () => {
    const ex = await p.pedir("/diario");
    await p.execucoes.esperar(ex.id);
    const total = p.execucoes.eventosDe(ex.id).length;
    const { registros } = await lerSse(ex.id, (rs) => rs.length >= total - 5 || terminou(rs), 5);
    expect(registros[0]!.seq).toBe(6);
    expect(registros.at(-1)!.seq).toBe(total);
  });

  it("sem token: 401; execução que não existe: 404", async () => {
    expect((await fetch(`http://127.0.0.1:${PORTA}/api/execucoes/1037/eventos`)).status).toBe(401);
    expect((await fetch(`http://127.0.0.1:${PORTA}/api/execucoes/99999/eventos?t=${TOKEN}`)).status).toBe(404);
  });
});

describe("o SSE global", () => {
  it("leva `execucao`, `muda` (recurso execucoes) e `entrega` com a execução e a entrega preenchida", async () => {
    const ex = await p.pedir("/compras");
    await p.execucoes.esperar(ex.id);
    const meus = p.globais.filter((g: EventoGlobal) => (g.dado as { id?: string; recurso?: string }).id === ex.id);
    expect(meus.some((g) => g.canal === "execucao")).toBe(true);
    expect(meus.some((g) => g.canal === "muda" && (g.dado as { recurso: string }).recurso === "execucoes")).toBe(true);
    const ent = p.globais.find((g) => g.canal === "entrega" && (g.dado as { id: string }).id === ex.id)!;
    const r = ent.dado as { id: string; entrega: { titulo: string; resumo: string } };
    expect(r.entrega.titulo).toBe("Carrinho pronto: 14 itens por R$ 187,40"); // o que o app.js lê
    expect(r.entrega.resumo).toBe("Mercado Bom Dia saiu R$ 23 mais barato que o segundo");
    const notif = p.globais.find((g) => g.canal === "notif" && (g.dado as { rota: string }).rota === `entregas/${ex.id}`)!;
    expect(notif.dado).toMatchObject({ txt: "<b>Carrinho pronto: 14 itens por R$ 187,40</b><br>Mercado Bom Dia saiu R$ 23 mais barato que o segundo", lida: false });
  });
});
