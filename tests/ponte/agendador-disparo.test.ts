import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Agendador } from "../../ponte/src/agendador/agendador.ts";
import { contextoDeTeste, dubleDeExecucoes, dubleDeNotificacoes, escrever, rotinaYaml } from "./_agendador-ajuda.ts";

const ARQ = ".lifeos/rotinas/resumo-do-dia.yaml";
const HORA = 3600_000;
let ag: Agendador | null = null;

afterEach(() => {
  ag?.parar();
  ag = null;
  vi.useRealTimers();
});

/** Semeia o estado do SQLite como se a ponte já tivesse visto a rotina antes. */
function semear(ctx: ReturnType<typeof contextoDeTeste>, id: string, ligadaDesde: number, ultimaPrevista: number | null) {
  ctx.db.prepare("INSERT INTO rotinas_estado (rotina, ligada_desde, ultima_prevista) VALUES (?, ?, ?)").run(id, ligadaDesde, ultimaPrevista);
}

describe("a rotina dispara na hora", () => {
  it("abre a execução com origem rotina, o modelo e as colunas, sem teto nem turnos (o teto_usd antigo é ignorado)", async () => {
    // 06:59:30 de sábado em São Paulo
    vi.useFakeTimers({ now: new Date("2026-11-28T09:59:30Z"), toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const ctx = contextoDeTeste();
    const ex = dubleDeExecucoes();
    ctx.servicos.set("execucoes", ex.servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ hora: "07:00", modelo: "Haiku", teto: 0.25 }));
    ag = new Agendador(ctx);
    ag.iniciar();
    expect(ag.agendadas().map((a) => a.id)).toEqual(["resumo-do-dia"]);
    expect(ex.abertas).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(ex.abertas).toHaveLength(1);
    const [a] = ex.abertas;
    expect(a!.pedido).toMatchObject({ pedido: "/resumo-do-dia", modelo: "haiku", origem: "rotina" });
    expect(a!.extra).toMatchObject({
      rotina: "resumo-do-dia",
      colunas: { livre: ["Read", "Grep", "mcp__lifeos__entregar"], aprovacao: ["mcp__claude_ai_Gmail__send_message"], nunca: ["Bash"] },
    });
    expect(a!.extra).not.toHaveProperty("teto");
    expect(a!.extra).not.toHaveProperty("maxTurnos");
    // o histórico (as bolinhas) é a execução que ela abriu
    const tela = ag.naTela("resumo-do-dia")!;
    expect(tela.hist).toEqual(["feito"]);
    expect(tela.ultima).toMatchObject({ id: a!.execucao.id, motivo: "horario" });
    expect(tela.proxima).toBe("amanhã 07:00");
  });

  it("rotina pausada não dispara", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-28T09:59:30Z"), toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const ctx = contextoDeTeste();
    const ex = dubleDeExecucoes();
    ctx.servicos.set("execucoes", ex.servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ ligada: false }));
    ag = new Agendador(ctx);
    ag.iniciar();
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(ag.agendadas()).toEqual([]);
    expect(ex.abertas).toHaveLength(0);
  });

  it("sem o serviço de execuções: registra o erro e notifica", () => {
    const ctx = contextoDeTeste();
    const n = dubleDeNotificacoes();
    ctx.servicos.set("notificacoes", n.servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml());
    ag = new Agendador(ctx);
    const r = ag.disparar("resumo-do-dia", "agora");
    expect(r.execucao).toBeUndefined();
    expect(r.erro).toMatch(/serviço de execuções/);
    expect(n.criadas).toHaveLength(1);
    expect(n.criadas[0]).toMatchObject({ rota: "rotinas/resumo-do-dia", tipo: "erro" });
    expect(n.criadas[0]!.txt).toContain("Resumo do dia");
    expect(ag.naTela("resumo-do-dia")!.hist).toEqual(["erro"]);
  });
});

describe("recarrega quando o YAML muda", () => {
  it("rotina nova, hora nova e rotina apagada", async () => {
    const ctx = contextoDeTeste();
    ctx.servicos.set("execucoes", dubleDeExecucoes().servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ ligada: false }));
    ag = new Agendador(ctx, { esperaMs: 50 });
    ag.iniciar();
    expect(ag.agendadas()).toEqual([]);

    const recarregou = () =>
      new Promise<void>((ok, falha) => {
        const t = setTimeout(() => falha(new Error("não recarregou")), 4000);
        const parar = ctx.eventos.ouvir((e) => {
          if (e.canal === "muda" && (e.dado as { op: string }).op === "recarregar") {
            clearTimeout(t);
            parar();
            ok();
          }
        });
      });

    // liga editando o arquivo à mão
    let espera = recarregou();
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ ligada: true, hora: "07:00" }));
    await espera;
    expect(ag.agendadas().map((a) => a.id)).toEqual(["resumo-do-dia"]);
    const antes = ag.agendadas()[0]!.proxima!;

    // muda a hora: a próxima muda junto
    espera = recarregou();
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ ligada: true, hora: "08:15" }));
    await espera;
    const depois = ag.agendadas()[0]!.proxima!;
    expect(new Date(depois).getUTCMinutes()).toBe(15);
    expect(depois).not.toBe(antes);

    // uma rotina nova na pasta
    espera = recarregou();
    escrever(ctx.config.pastaDoCofre, ".lifeos/rotinas/diario.yaml", rotinaYaml({ nome: "Diário", skill: "/diario", hora: "22:30" }));
    await espera;
    expect(ag.agendadas().map((a) => a.id).sort()).toEqual(["diario", "resumo-do-dia"]);

    // apagar o arquivo tira a rotina
    espera = recarregou();
    unlinkSync(join(ctx.config.pastaDoCofre, ARQ));
    await espera;
    expect(ag.agendadas().map((a) => a.id)).toEqual(["diario"]);
  });

  it("manual (\"Só quando eu pedir\"): ligada, mas sem agendamento nem horário perdido; roda pelo \"Rodar agora\"", () => {
    const ctx = contextoDeTeste();
    ctx.servicos.set("execucoes", dubleDeExecucoes().servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ frequencia: "manual", ligada: true }));
    ag = new Agendador(ctx);
    ag.iniciar();
    expect(ag.agendadas()).toEqual([]);
    const t = ag.naTela("resumo-do-dia")!;
    expect(t.erro).toBeUndefined();
    expect(t.cron).toBe("");
    expect(t.proxima).toBeNull();
    expect(t.quando).toBe("só quando você pedir");
    expect(ag.recuperarPerdidas()).toEqual([]);
    expect(ag.disparar("resumo-do-dia", "agora").execucao).toBeDefined();
  });

  it("arquivo inválido aparece com o motivo e não roda", () => {
    const ctx = contextoDeTeste();
    escrever(ctx.config.pastaDoCofre, ARQ, "nome: Sem horário\nskill: /x\nligada: true\n");
    ag = new Agendador(ctx);
    ag.iniciar();
    expect(ag.agendadas()).toEqual([]);
    const t = ag.naTela("resumo-do-dia")!;
    expect(t.erro).toMatch(/quando/);
    expect(t.ligada).toBe(false);
  });
});

describe("horário perdido", () => {
  // a rotina é das 07:00; a ponte esteve desligada e volta às `agora`
  const hoje7 = Date.parse("2026-11-28T10:00:00Z"); // 07:00 em SP
  const ontem7 = hoje7 - 24 * HORA;

  function montar(agora: number, perdida = "rodar") {
    const ctx = contextoDeTeste();
    const ex = dubleDeExecucoes();
    ctx.servicos.set("execucoes", ex.servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ hora: "07:00", perdida }));
    semear(ctx, "resumo-do-dia", ontem7 - 48 * HORA, ontem7);
    ag = new Agendador(ctx, { agora: () => agora });
    return { ctx, ex };
  }

  it("perdida há menos de 12 h: roda uma vez ao ligar", () => {
    const { ex } = montar(hoje7 + 2 * HORA);
    ag!.iniciar();
    expect(ex.abertas).toHaveLength(1);
    expect(ex.abertas[0]!.pedido.origem).toBe("rotina");
    expect(ag!.naTela("resumo-do-dia")!.ultima!.motivo).toBe("perdida");
    // só uma vez: ao religar de novo, nada
    ag!.parar();
    ag!.iniciar();
    expect(ex.abertas).toHaveLength(1);
  });

  it("perdida há mais de 12 h: pula", () => {
    const { ex } = montar(hoje7 + 13 * HORA);
    ag!.iniciar();
    expect(ex.abertas).toHaveLength(0);
  });

  it("perdida: pular, mesmo há pouco: pula", () => {
    const { ex } = montar(hoje7 + 1 * HORA, "pular");
    ag!.iniciar();
    expect(ex.abertas).toHaveLength(0);
  });

  it("horário já atendido: não roda de novo", () => {
    const { ctx, ex } = montar(hoje7 + 2 * HORA);
    ctx.db.prepare("UPDATE rotinas_estado SET ultima_prevista = ? WHERE rotina = ?").run(hoje7, "resumo-do-dia");
    ag!.iniciar();
    expect(ex.abertas).toHaveLength(0);
  });

  it("rotina ligada depois do horário (ou vista pela primeira vez): não conta como perdida", () => {
    const ctx = contextoDeTeste();
    const ex = dubleDeExecucoes();
    ctx.servicos.set("execucoes", ex.servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ hora: "07:00" }));
    ag = new Agendador(ctx, { agora: () => hoje7 + 2 * HORA });
    ag.iniciar();
    expect(ex.abertas).toHaveLength(0);
  });

  it("rotina pausada não recupera horário perdido", () => {
    const ctx = contextoDeTeste();
    const ex = dubleDeExecucoes();
    ctx.servicos.set("execucoes", ex.servico);
    escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ hora: "07:00", ligada: false }));
    semear(ctx, "resumo-do-dia", ontem7 - 48 * HORA, ontem7);
    ag = new Agendador(ctx, { agora: () => hoje7 + 2 * HORA });
    ag.iniciar();
    expect(ex.abertas).toHaveLength(0);
  });
});

describe("pausar e ligar", () => {
  it("muda só o `ligada` do arquivo (comentários ficam) e o agendamento acompanha", () => {
    const ctx = contextoDeTeste();
    const arq = escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml({ ligada: false }));
    ag = new Agendador(ctx);
    ag.iniciar();
    expect(ag.agendadas()).toEqual([]);

    const ligada = ag.ligar("resumo-do-dia", true);
    expect(ligada.ligada).toBe(true);
    expect(ag.agendadas().map((a) => a.id)).toEqual(["resumo-do-dia"]);
    const texto = readFileSync(arq, "utf8");
    expect(texto).toContain("# rotina de teste");
    expect(texto).toMatch(/^ligada: true$/m);
    expect(ctx.db.prepare("SELECT ligada_desde FROM rotinas_estado WHERE rotina = ?").get("resumo-do-dia")).toMatchObject({ ligada_desde: expect.any(Number) });

    const pausada = ag.ligar("resumo-do-dia", false);
    expect(pausada.ligada).toBe(false);
    expect(ag.agendadas()).toEqual([]);
    expect(readFileSync(arq, "utf8")).toMatch(/^ligada: false$/m);
  });

  it("trocar a hora reescreve o cron derivado", () => {
    const ctx = contextoDeTeste();
    const arq = escrever(ctx.config.pastaDoCofre, ARQ, rotinaYaml());
    writeFileSync(arq, readFileSync(arq, "utf8") + 'cron: "1 2 * * *"\n'); // um cron velho, à mão
    ag = new Agendador(ctx);
    const t = ag.atualizar("resumo-do-dia", { quando: { frequencia: "dias_uteis", hora: "6:30" } });
    expect(t.cron).toBe("30 6 * * 1-5");
    expect(t.ag).toEqual({ freq: "uteis", hora: "06:30" });
    expect(readFileSync(arq, "utf8")).toContain('cron: "30 6 * * 1-5"');
    expect(readFileSync(arq, "utf8")).toContain('hora: "06:30"');
  });
});
