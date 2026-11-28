import { describe, expect, it } from "vitest";
import { Lembretes } from "../../ponte/src/agendador/lembretes.ts";
import { contextoDeTeste, dubleDeNotificacoes, escrever } from "./_agendador-ajuda.ts";

const tarefa = (o: { id: string; data?: string; hora?: string; lembrete?: number | null; feita?: boolean }) =>
  [
    "---",
    "tipo: tarefa",
    `id: ${o.id}`,
    "lista: pessoal",
    `titulo: Ligar para o dentista`,
    `data: ${o.data ?? "2026-11-28"}`,
    ...(o.hora ? [`hora: "${o.hora}"`] : []),
    ...(o.lembrete !== undefined ? [`lembrete: ${o.lembrete}`] : []),
    `feita: ${o.feita ?? false}`,
    "---",
    "",
  ].join("\n");

const log = { error: () => {} };
// 14:30 de 28 nov 2026 em São Paulo
const AS_1430 = Date.parse("2026-11-28T17:30:00Z");

describe("lembretes de tarefa", () => {
  it("avisa uma vez na hora (data + hora − lembrete), no fuso, e pula as feitas e as sem lembrete", async () => {
    const ctx = contextoDeTeste();
    const n = dubleDeNotificacoes();
    ctx.servicos.set("notificacoes", n.servico);
    escrever(ctx.config.pastaDoCofre, "tarefas/pessoal/dentista.md", tarefa({ id: "t1", hora: "15:00", lembrete: 30 }));
    escrever(ctx.config.pastaDoCofre, "tarefas/pessoal/feita.md", tarefa({ id: "t2", hora: "15:00", lembrete: 30, feita: true }));
    escrever(ctx.config.pastaDoCofre, "tarefas/pessoal/sem.md", tarefa({ id: "t3", hora: "15:00" }));
    escrever(ctx.config.pastaDoCofre, "tarefas/trabalho/depois.md", tarefa({ id: "t4", hora: "16:00", lembrete: 5 }));
    const l = new Lembretes(ctx, { agora: () => AS_1430, log });

    expect(await l.verificar(AS_1430 - 60_000)).toBe(0); // 14:29: ainda não
    expect(await l.verificar(AS_1430)).toBe(1);
    expect(n.criadas[0]).toMatchObject({ rota: "agenda/item/t1", tipo: "lembrete" });
    expect(n.criadas[0]!.txt).toBe("<b>Ligar para o dentista</b><br>Em 30 min · 15:00");
    expect(await l.verificar(AS_1430 + 60_000)).toBe(0); // não repete
    expect(await l.verificar(Date.parse("2026-11-28T18:55:00Z"))).toBe(1); // 15:55: o das 16:00
  });

  it("sem hora vale 09:00; lembrete antigo demais (ponte desligada) não avisa", async () => {
    const ctx = contextoDeTeste();
    const n = dubleDeNotificacoes();
    ctx.servicos.set("notificacoes", n.servico);
    escrever(ctx.config.pastaDoCofre, "tarefas/pessoal/sem-hora.md", tarefa({ id: "t5", lembrete: 0 }));
    const l = new Lembretes(ctx, { agora: () => AS_1430, log });
    expect(await l.verificar(AS_1430)).toBe(0); // 09:00 foi há 5 h 30
    expect(await l.verificar(Date.parse("2026-11-28T12:00:30Z"))).toBe(1);
    expect(n.criadas[0]!.txt).toContain("Agora");
  });

  it("usa a listagem do serviço de tarefas quando ele existe", async () => {
    const ctx = contextoDeTeste();
    const n = dubleDeNotificacoes();
    ctx.servicos.set("notificacoes", n.servico);
    ctx.servicos.set("tarefas", { listar: async () => [{ id: "t9", titulo: "Pagar a luz", data: "2026-11-28", hora: "15:00", lembrete: 30, feita: false }] });
    const l = new Lembretes(ctx, { agora: () => AS_1430, log });
    expect(await l.verificar(AS_1430)).toBe(1);
    expect(n.criadas[0]!.rota).toBe("agenda/item/t9");
  });
});
