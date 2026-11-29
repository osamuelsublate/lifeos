import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso, Motor } from "../../ponte/src/contrato/execucao.ts";
import { agregar, detalheDoModelUsage, periodo, type LinhaDeUso } from "../../ponte/src/uso/agregados.ts";
import type { ServicoUso } from "../../ponte/src/uso/servico.ts";
import { ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/** Frente uso, insights e configurações (portas 7940–7949): os agregados, o plano e os tetos (fase 8). */

const FUSO = "America/Sao_Paulo";
const dia = (data: string, hora = "10:00") => Date.parse(`${data}T${hora}:00-03:00`);

function linha(p: Partial<LinhaDeUso> & Pick<LinhaDeUso, "id" | "inicio">): LinhaDeUso {
  return { titulo: `#${p.id}`, fluxo: "pedido avulso", rotina: null, origem: "voce", estado: "feito", modelo: "Sonnet", custo: 0, tokens: 0, arquivos: 0, ...p };
}

describe("agregação de uso", () => {
  const hoje = "2026-11-26";
  const linhas: LinhaDeUso[] = [
    linha({ id: "1", inicio: dia("2026-11-26", "08:30"), fluxo: "/triagem-email", custo: 0.1, tokens: 1000, modelo: "Haiku", arquivos: 2 }),
    linha({ id: "2", inicio: dia("2026-11-26", "09:10"), fluxo: "/triagem-email", custo: 0.2, tokens: 2000, modelo: "Haiku", estado: "erro" }),
    linha({
      id: "3",
      inicio: dia("2026-11-24", "22:00"),
      fluxo: "/diario",
      rotina: "diario",
      custo: 0.5,
      tokens: 5000,
      modelo: "Opus",
      porModelo: { opus: { custo: 0.4, tokens: 4000 }, haiku: { custo: 0.1, tokens: 1000 } },
      entrada: 1000,
      cacheLeitura: 3000,
      cacheCriacao: 1000,
    }),
    linha({ id: "4", inicio: dia("2026-11-20"), custo: 1, tokens: 9000 }), // fora dos 7 dias: o período anterior
    linha({ id: "5", inicio: dia("2026-11-15"), custo: 3, tokens: 9000 }), // o anterior do anterior: fica de fora
  ];
  const aprovacoes = [
    { estado: "aprovada", decidida: dia("2026-11-25") },
    { estado: "recusada", decidida: dia("2026-11-25") },
    { estado: "aprovada", decidida: dia("2026-11-10") },
  ];
  const a = agregar(linhas, aprovacoes, periodo("7", hoje), FUSO);

  it("soma por período, com o anterior do mesmo tamanho", () => {
    expect(a.periodo).toMatchObject({ de: "2026-11-20", ate: "2026-11-26", antes: { de: "2026-11-13", ate: "2026-11-19" } });
    expect(a.rotulo).toBe("estimativa");
    expect(a.numeros).toMatchObject({ execucoes: 4, falhas: 1, custo: 1.8, tokens: 17000 });
    expect(a.numeros.sucesso).toBe(75);
    expect(a.numeros.anterior).toMatchObject({ execucoes: 1, custo: 3 });
    expect(a.resumo).toMatchObject({ execucoes: 4, falhas: 1, aprovacoes: 2, aprovadas: 1, recusadas: 1, arquivos: 2 });
  });

  it("por dia, por modelo (do modelUsage) e por skill e rotina", () => {
    expect(a.porDia).toHaveLength(7);
    expect(a.porDia.at(-1)).toMatchObject({ data: "2026-11-26", custo: 0.3, execucoes: 2, falhas: 1, porModelo: { haiku: 0.3 } });
    expect(a.porDia.find((d) => d.data === "2026-11-24")!.porModelo).toEqual({ opus: 0.4, haiku: 0.1 });
    const haiku = a.porModelo.find((m) => m.modelo === "haiku")!;
    expect(haiku).toMatchObject({ custo: 0.4, execucoes: 2 });
    expect(a.porModelo.find((m) => m.modelo === "sonnet")).toMatchObject({ custo: 1, execucoes: 1 });
    expect(a.porFluxo[0]).toMatchObject({ nome: "/triagem-email", tipo: "skill", execucoes: 2 });
    expect(a.porFluxo.find((f) => f.tipo === "rotina")).toMatchObject({ rotina: "diario", custo: 0.5 });
    expect(a.maisCaras.map((x) => x.id)).toEqual(["4", "3", "2", "1"]);
  });

  it("o cache é a parte das leituras vinda do cache; sem o usage, vazio", () => {
    expect(a.cache).toMatchObject({ leitura: 3000, criacao: 1000, entrada: 1000, pct: 60 });
    const sem = agregar([linha({ id: "9", inicio: dia(hoje), custo: 0.1 })], [], periodo("7", hoje), FUSO);
    expect(sem.cache.pct).toBeNull();
  });

  it("quando o Claude trabalha: dia da semana × hora", () => {
    expect(a.horas[4]![8]).toBe(1); // quinta, 08 h
    expect(a.horas[4]![9]).toBe(1);
    expect(a.horas[2]![22]).toBe(1); // terça, 22 h
  });

  it("o mês vai do dia 1 até hoje", () => {
    expect(periodo("mes", hoje)).toMatchObject({ de: "2026-11-01", nome: "novembro" });
    expect(periodo("mes", hoje).dias).toHaveLength(26);
  });

  it("o modelUsage de uma sessão retomada entra na proporção da execução", () => {
    const d = detalheDoModelUsage(
      { "claude-sonnet-5-5": { inputTokens: 100, outputTokens: 100, cacheReadInputTokens: 600, cacheCreationInputTokens: 200, costUSD: 2 } },
      1,
      500,
      "Sonnet",
    );
    expect(d.porModelo).toEqual({ sonnet: { custo: 1, tokens: 500 } });
    expect(d.cacheLeitura).toBe(300);
  });
});

// ------------------------------------------------------------------ com a ponte

/** Um motor de teste: cada execução custa `custo` (ou estoura o teto). Guarda o teto que recebeu. */
function motorDeCusto(estado: { custo: number; estourar?: boolean; chamadas: number; tetos: Array<number | undefined>; limite?: unknown[] }): Motor {
  return {
    nome: "simulado",
    async *executar(em: ExecucaoEmCurso): AsyncIterable<EventoDoMotor> {
      estado.chamadas++;
      estado.tetos.push(em.opcoes?.teto);
      yield { tipo: "inicio", sessao: `s-${em.execucao.id}` };
      yield { tipo: "texto", delta: "Feito." };
      yield {
        tipo: "uso",
        custo: estado.custo,
        tokens: 1000,
        modelUsage: { "claude-sonnet-5-5": { inputTokens: 200, outputTokens: 100, cacheReadInputTokens: 600, cacheCreationInputTokens: 100, costUSD: estado.custo } },
        ...(estado.limite ? { limite: estado.limite } : {}),
      };
      if (estado.estourar) {
        yield { tipo: "fim", ok: false, subtipo: "error_max_budget_usd", custo: estado.custo };
        return;
      }
      yield { tipo: "fim", ok: true, subtipo: "success", texto: "Feito.", custo: estado.custo };
    },
  };
}

function tetos(p: Ponte, t: Record<string, unknown>) {
  mkdirSync(join(p.config.pastaDoCofre, ".lifeos"), { recursive: true });
  writeFileSync(join(p.config.pastaDoCofre, ".lifeos", "config.json"), JSON.stringify({ tetos: t }));
}

const avisosDeTeto = (p: Ponte) => p.notificacoes.listar({ limite: 100 }).filter((n) => n.tipo === "teto");

describe("o plano e os tetos (fase 8)", () => {
  let p: Ponte;
  afterEach(() => p?.fechar());

  it("sem SDKRateLimitEvent, os percentuais do plano ficam vazios; com ele, vêm do evento", async () => {
    const m = { custo: 0.05, chamadas: 0, tetos: [] as Array<number | undefined>, limite: undefined as unknown[] | undefined };
    p = await ponteDeTeste({ porta: 7940, dubleDoMotor: motorDeCusto(m) });
    await p.execucoes.esperar((await p.pedir("uma pergunta")).id);
    let { corpo: estado } = await p.api("GET", "/api/estado");
    expect(estado.uso.limites).toMatchObject({ origem: null, sessao: { pct: null, reinicia: null }, semana: { pct: null }, opus: { pct: null } });
    expect(estado.uso.gastoSemana).toBeCloseTo(0.05);
    expect(estado.uso).toMatchObject({ estimativa: true, moeda: "USD", teto: 10 });
    const { corpo: uso } = await p.api("GET", "/api/uso?periodo=7");
    expect(uso.limites.sessao.pct).toBeNull();
    expect(uso.rotulo).toBe("estimativa");

    m.limite = [{ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "five_hour", utilization: 0.42, resetsAt: 1_800_000_000 } }];
    await p.execucoes.esperar((await p.pedir("outra pergunta")).id);
    ({ corpo: estado } = await p.api("GET", "/api/estado"));
    expect(estado.uso.limites.origem).toBe("rate_limit_event");
    expect(estado.uso.limites.sessao).toMatchObject({ pct: 42, reinicia: 1_800_000_000_000, status: "allowed_warning" });
    expect(estado.uso.limites.semana.pct).toBeNull(); // a janela que não veio continua vazia
  });

  it("o maxBudgetUsd é o menor teto que sobra", async () => {
    const m = { custo: 0.3, chamadas: 0, tetos: [] as Array<number | undefined> };
    p = await ponteDeTeste({ porta: 7941, dubleDoMotor: motorDeCusto(m) });
    tetos(p, { porExecucao: 0.5, porSemana: 1 });
    await p.execucoes.esperar((await p.pedir("primeira")).id);
    await p.execucoes.esperar((await p.pedir("segunda")).id);
    await p.execucoes.esperar((await p.pedir("terceira")).id);
    expect(m.tetos).toEqual([0.5, 0.5, 0.4]); // a terceira só tem 1 − 0,6 = 0,4 da semana
    expect(p.execucoes.listar({ limite: 1 })[0]!.teto).toBe(0.4);
  });

  it("um teto a 80% avisa uma vez só", async () => {
    const m = { custo: 0.45, chamadas: 0, tetos: [] as Array<number | undefined> };
    p = await ponteDeTeste({ porta: 7942, dubleDoMotor: motorDeCusto(m) });
    tetos(p, { porSemana: 1, aviso: 80, porExecucao: 1 });
    await p.execucoes.esperar((await p.pedir("primeira")).id); // 45%
    expect(avisosDeTeto(p)).toHaveLength(0);
    await p.execucoes.esperar((await p.pedir("segunda")).id); // 90%
    expect(avisosDeTeto(p)).toHaveLength(1);
    expect(avisosDeTeto(p)[0]!.txt).toContain("Teto da semana a 90%");
    m.custo = 0.05;
    await p.execucoes.esperar((await p.pedir("terceira")).id); // 95%: o mesmo teto, o mesmo período
    expect(avisosDeTeto(p)).toHaveLength(1);
  });

  it("um teto estourado não abre a execução: vira entrega problema com o motivo, sem chamar o motor", async () => {
    const m = { custo: 0.6, chamadas: 0, tetos: [] as Array<number | undefined> };
    p = await ponteDeTeste({ porta: 7943, dubleDoMotor: motorDeCusto(m) });
    tetos(p, { porSemana: 0.5, porExecucao: 1 });
    await p.execucoes.esperar((await p.pedir("gasta tudo")).id);
    expect(m.chamadas).toBe(1);
    const ex = await p.pedir("/diario");
    const fim = await p.execucoes.esperar(ex.id);
    expect(m.chamadas).toBe(1);
    expect(fim.estado).toBe("erro");
    expect(fim.erro).toContain("O teto da semana");
    const { corpo: en } = await p.api("GET", `/api/entregas/${ex.id}`);
    expect(en).toMatchObject({ tipo: "problema", titulo: "Não comecei: o teto de uso já foi usado" });
    expect(en.resumo).toContain("estimativa");
    expect(en.onde[0]).toEqual(["Ajustar os tetos", "config/tetos"]);
    expect(avisosDeTeto(p).some((n) => n.txt.includes("estourado"))).toBe(true);
  });

  it("no 'só avisar', o teto estourado não segura a execução", async () => {
    const m = { custo: 0.6, chamadas: 0, tetos: [] as Array<number | undefined> };
    p = await ponteDeTeste({ porta: 7944, dubleDoMotor: motorDeCusto(m) });
    tetos(p, { porSemana: 0.5, porExecucao: 1, aoBater: "avisar" });
    await p.execucoes.esperar((await p.pedir("primeira")).id);
    const fim = await p.execucoes.esperar((await p.pedir("segunda")).id);
    expect(fim.estado).toBe("feito");
    expect(m.chamadas).toBe(2);
  });

  it("a execução que estoura com error_max_budget_usd vira problema, com o teto no motivo", async () => {
    const m = { custo: 0.5, chamadas: 0, tetos: [] as Array<number | undefined>, estourar: true };
    p = await ponteDeTeste({ porta: 7945, dubleDoMotor: motorDeCusto(m) });
    tetos(p, { porExecucao: 0.5, porSemana: 10 });
    const ex = await p.pedir("/planejar-semana");
    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("erro");
    expect(fim.erro).toContain("parou no teto de US$ 0,50");
    const { corpo: en } = await p.api("GET", `/api/entregas/${ex.id}`);
    expect(en.tipo).toBe("problema");
    expect(en.resumo).toContain("maxBudgetUsd");
  });

  it("o teto da rotina no mês segura só aquela rotina", async () => {
    const m = { custo: 0.3, chamadas: 0, tetos: [] as Array<number | undefined> };
    p = await ponteDeTeste({ porta: 7946, dubleDoMotor: motorDeCusto(m) });
    tetos(p, { porExecucao: 1, porSemana: 10, rotinas: { vigia: 0.5 } });
    const abrir = () => p.execucoes.abrir({ pedido: "/vigia", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] }, { rotina: "vigia", teto: 1 });
    await p.execucoes.esperar(abrir().id);
    expect(m.tetos.at(-1)).toBe(0.5);
    await p.execucoes.esperar(abrir().id); // sobra 0,2
    expect(m.tetos.at(-1)).toBeCloseTo(0.2);
    const terceira = await p.execucoes.esperar(abrir().id);
    expect(terceira.estado).toBe("erro");
    expect(terceira.erro).toContain("teto desta rotina no mês");
    const avulsa = await p.execucoes.esperar((await p.pedir("um pedido seu")).id);
    expect(avulsa.estado).toBe("feito");
    const uso = p.ctx.servicos.get("uso") as ServicoUso;
    expect(uso.tetos().find((t) => t.id === "semana")!.usado).toBeCloseTo(0.9);
  });
});
