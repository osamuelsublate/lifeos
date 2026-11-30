import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { completar, migrarTetos } from "../../ponte/src/config/secoes.ts";
import type { EventoDoMotor, ExecucaoEmCurso, Motor } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/index.ts";
import { agregar, periodo, type LinhaDeUso } from "../../ponte/src/uso/agregados.ts";
import { diferenca, LeitorDoPlano, METODO_DE_USO, normalizarUso, SemMetodoDeUso } from "../../ponte/src/uso/plano.ts";
import type { ServicoUso } from "../../ponte/src/uso/servico.ts";
import { ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/**
 * O uso do plano em % (frente uso, insights e configurações; portas 7947–7949): a leitura do `/usage` do Claude Code
 * pelo método experimental do SDK (com um `query` falso: o modelo nunca é chamado), a diferença por execução, os tetos
 * em % da semana (recusa, aviso e a conversão % → US$ do maxBudgetUsd) e a migração da configuração em US$.
 */

// os reinícios relativos a agora (a semana do plano são os 7 dias até o reinício da janela semanal)
const RESET_SEMANA = new Date(Math.floor(Date.now() / 36e5) * 36e5 + 3 * 864e5).toISOString();
const RESET_SESSAO = new Date(Math.floor(Date.now() / 36e5) * 36e5 + 3 * 36e5).toISOString();

/** A forma real da resposta (conferida em 30/11/2026), com os números do teste. */
function resposta(semana: number | null, sessao: number | null, extra: Record<string, unknown> = {}) {
  return {
    session: { total_cost_usd: 0, total_api_duration_ms: 0, total_duration_ms: 0, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
    subscription_type: "max",
    rate_limits_available: true,
    rate_limits: {
      five_hour: { utilization: sessao, resets_at: RESET_SESSAO, limit_dollars: null, used_dollars: null },
      seven_day: { utilization: semana, resets_at: RESET_SEMANA },
      seven_day_oauth_apps: null,
      seven_day_opus: { utilization: 7, resets_at: RESET_SEMANA },
      seven_day_sonnet: null,
      model_scoped: [{ display_name: "Fable", utilization: 4, resets_at: RESET_SEMANA }],
      extra_usage: { is_enabled: false, monthly_limit: 0, used_credits: 0, utilization: 0, currency: "USD" },
      ...extra,
    },
    behaviors: null,
  };
}
const RESPOSTA_DE_CHAVE_DE_API = { session: {}, subscription_type: null, rate_limits_available: false, rate_limits: null, behaviors: null };

describe("a leitura do /usage", () => {
  it("normaliza a forma real: sessão, semana, por modelo e quando reinicia", () => {
    const l = normalizarUso(resposta(14, 57), 1000);
    expect(l).toEqual({
      quando: 1000,
      assinatura: "max",
      sessao: { pct: 57, reinicia: Date.parse(RESET_SESSAO) },
      semana: { pct: 14, reinicia: Date.parse(RESET_SEMANA) },
      opus: { pct: 7, reinicia: Date.parse(RESET_SEMANA) },
      sonnet: null,
      modelos: [{ nome: "Fable", pct: 4, reinicia: Date.parse(RESET_SEMANA) }],
    });
  });

  it("login por chave de API (rate_limits null): sem plano, com o motivo", () => {
    expect(normalizarUso(RESPOSTA_DE_CHAVE_DE_API)).toEqual({ semPlano: expect.stringContaining("chave de API") });
    expect(() => normalizarUso("x")).toThrow();
  });

  it("a diferença nunca é negativa e precisa das duas leituras", () => {
    expect(diferenca({ pct: 10, reinicia: 1 }, { pct: 13, reinicia: 1 })).toBe(3);
    expect(diferenca({ pct: 90, reinicia: 1 }, { pct: 2, reinicia: 2 })).toBe(0); // a janela reiniciou no meio
    expect(diferenca(null, { pct: 2, reinicia: 2 })).toBeNull();
    expect(diferenca({ pct: null, reinicia: null }, { pct: 2, reinicia: 2 })).toBeNull();
  });

  it("uma leitura por vez; quem pede uma leitura depois de um instante não pega a que já estava em curso", async () => {
    const db = abrirBanco(":memory:");
    let n = 0;
    let soltar: Array<() => void> = [];
    const leitor = new LeitorDoPlano(db, () => async () => {
      n++;
      await new Promise<void>((r) => soltar.push(r));
      return resposta(10 + n, 20);
    });
    const a = leitor.ler();
    const b = leitor.ler();
    expect(n).toBe(1); // a mesma promessa
    const depois = Date.now() + 1;
    await new Promise((r) => setTimeout(r, 5));
    const c = leitor.ler(depois); // espera a seguinte
    const d = leitor.ler(depois); // e divide a seguinte
    soltar.shift()!();
    expect((await a)!.semana.pct).toBe(11);
    expect(await b).toEqual(await a);
    await new Promise((r) => setTimeout(r, 5));
    expect(n).toBe(2);
    soltar.shift()!();
    expect((await c)!.semana.pct).toBe(12);
    expect(await d).toEqual(await c);
    expect(leitor.ultima()!.semana.pct).toBe(12);
  });

  it("tolerante a falha: o prazo, a chave de API e o método ausente ficam gravados, e a última boa continua", async () => {
    const db = abrirBanco(":memory:");
    let forma: "dados" | "api" | "sem" | "lento" | "erro" = "dados";
    const leitor = new LeitorDoPlano(
      db,
      () => async () => {
        if (forma === "lento") await new Promise((r) => setTimeout(r, 2000));
        if (forma === "sem") throw new SemMetodoDeUso();
        if (forma === "erro") throw new Error("o processo caiu");
        return forma === "api" ? RESPOSTA_DE_CHAVE_DE_API : resposta(30, 40);
      },
      60,
    );
    expect((await leitor.ler())!.semana.pct).toBe(30);
    for (const [f, tipo, trecho] of [
      ["lento", "prazo", "não respondeu"],
      ["api", "sem_plano", "chave de API"],
      ["sem", "sem_metodo", "rate_limit_event"],
      ["erro", "erro", "o processo caiu"],
    ] as const) {
      forma = f;
      expect(await leitor.ler(Date.now())).toBeNull();
      expect(leitor.tentativa()).toMatchObject({ ok: false, tipo });
      expect(leitor.tentativa()!.motivo).toContain(trecho);
      expect(leitor.ultima()!.semana.pct).toBe(30); // a última boa não some
    }
  });

  it("sem fonte (o motor simulado), não lê nada", async () => {
    const db = abrirBanco(":memory:");
    const leitor = new LeitorDoPlano(db, () => null);
    expect(leitor.disponivel()).toBe(false);
    expect(await leitor.ler()).toBeNull();
    expect(leitor.tentativa()).toBeNull();
  });
});

describe("MotorClaude.lerUsoDoPlano (um query falso: o modelo nunca é chamado)", () => {
  /** Um `query` que não manda nada ao modelo: guarda as opções, o que pediu ao método e se foi fechado. */
  function queryFalso(o: { metodo?: (x: unknown) => Promise<unknown> }) {
    const visto = { opcoes: null as unknown, pedidos: [] as unknown[], mensagens: 0, fechado: false };
    const query: FuncaoQuery = ({ prompt, options }) => {
      visto.opcoes = options;
      // consome a entrada: se viesse uma mensagem, ela iria ao modelo
      void (async () => {
        for await (const _ of prompt as AsyncIterable<unknown>) visto.mensagens++;
      })();
      const it = {
        async *[Symbol.asyncIterator]() {},
        return: async () => {
          visto.fechado = true;
          return { done: true, value: undefined };
        },
      } as unknown as AsyncIterable<never> & Record<string, unknown>;
      if (o.metodo)
        it[METODO_DE_USO] = (x: unknown) => {
          visto.pedidos.push(x);
          return o.metodo!(x);
        };
      return it;
    };
    return { query, visto };
  }
  const ctx = { config: { pastaDoCofre: "/tmp/cofre-falso", pastaDeDados: "/tmp", pastaDeConfig: "/tmp", fuso: "America/Sao_Paulo" }, servicos: new Map() } as never;

  it("abre sem mensagem, pede com skipBehaviors e fecha", async () => {
    const { query, visto } = queryFalso({ metodo: async () => resposta(21, 33) });
    const m = new MotorClaude({ ctx, query, arquivoDeEstado: null });
    const r = await m.lerUsoDoPlano(1000);
    expect(normalizarUso(r)).toMatchObject({ semana: { pct: 21 }, sessao: { pct: 33 } });
    expect(visto.pedidos).toEqual([{ skipBehaviors: true }]);
    expect(visto.mensagens).toBe(0);
    expect(visto.fechado).toBe(true);
    expect(visto.opcoes).toMatchObject({ cwd: "/tmp/cofre-falso", permissionMode: "default" });
  });

  it("um SDK sem o método lança SemMetodoDeUso; um que não responde estoura o prazo", async () => {
    const sem = queryFalso({});
    await expect(new MotorClaude({ ctx, query: sem.query, arquivoDeEstado: null }).lerUsoDoPlano(1000)).rejects.toBeInstanceOf(SemMetodoDeUso);
    expect(sem.visto.fechado).toBe(true);
    const lento = queryFalso({ metodo: () => new Promise(() => {}) });
    await expect(new MotorClaude({ ctx, query: lento.query, arquivoDeEstado: null }).lerUsoDoPlano(50)).rejects.toThrow("a tempo");
    expect(lento.visto.fechado).toBe(true);
  });
});

describe("os agregados em %", () => {
  const dia = (data: string, hora = "10:00") => Date.parse(`${data}T${hora}:00-03:00`);
  const l = (p: Partial<LinhaDeUso> & Pick<LinhaDeUso, "id" | "inicio">): LinhaDeUso => ({
    titulo: `#${p.id}`, fluxo: "/diario", rotina: null, origem: "voce", estado: "feito", modelo: "Sonnet", custo: 0.1, tokens: 100, arquivos: 0, ...p,
  });
  it("soma os % (≈) por dia, por fluxo e por modelo; as sem medida não entram no %", () => {
    const a = agregar(
      [
        l({ id: "1", inicio: dia("2026-11-30"), pctSemana: 2 }),
        l({ id: "2", inicio: dia("2026-11-30"), pctSemana: 1.5, fluxo: "/triagem-email" }),
        l({ id: "3", inicio: dia("2026-11-29"), pctSemana: null }),
        l({ id: "4", inicio: dia("2026-11-29"), pctSemana: 3, porModelo: { opus: { custo: 0.3, tokens: 1 }, haiku: { custo: 0.1, tokens: 1 } } }),
      ],
      [],
      periodo("7", "2026-11-30"),
      "America/Sao_Paulo",
    );
    expect(a.numeros).toMatchObject({ pct: 6.5, medidas: 3, execucoes: 4 });
    expect(a.porDia.at(-1)).toMatchObject({ data: "2026-11-30", pct: 3.5 });
    expect(a.porDia.at(-2)).toMatchObject({ pct: 3 });
    expect(a.porFluxo.find((f) => f.nome === "/diario")).toMatchObject({ execucoes: 3, pct: 5 });
    expect(a.porModelo.find((m) => m.modelo === "opus")!.pct).toBeCloseTo(2.25, 0); // 3% × 0,3/0,4 do custo
    expect(a.maisCaras[0]).toMatchObject({ id: "4", pct: 3 });
  });
});

// ------------------------------------------------------------------ com a ponte, com um motor do Claude de teste

interface EstadoDoDuble {
  semana: number;
  sessao: number;
  /** Quanto cada execução sobe a semana (a sessão sobe o triplo). */
  porExecucao: number;
  custo: number;
  chamadas: number;
  leituras: number;
  tetos: Array<number | undefined>;
  forma?: "dados" | "sem";
  estourar?: boolean;
  limite?: unknown[];
}
/** O motor do Claude de teste: cada execução sobe a semana do "plano"; `lerUsoDoPlano` responde a forma real. */
function dubleDoClaude(e: EstadoDoDuble): Motor & { lerUsoDoPlano: (prazo: number) => Promise<unknown> } {
  return {
    nome: "claude",
    async lerUsoDoPlano() {
      e.leituras++;
      if (e.forma === "sem") throw new SemMetodoDeUso();
      return resposta(e.semana, e.sessao);
    },
    async *executar(em: ExecucaoEmCurso): AsyncIterable<EventoDoMotor> {
      e.chamadas++;
      e.tetos.push(em.opcoes?.teto);
      e.semana += e.porExecucao;
      e.sessao += e.porExecucao * 3;
      yield { tipo: "inicio", sessao: `s-${em.execucao.id}` };
      yield { tipo: "uso", custo: e.custo, tokens: 1000, ...(e.limite ? { limite: e.limite } : {}) };
      if (e.estourar) {
        yield { tipo: "fim", ok: false, subtipo: "error_max_budget_usd", custo: e.custo };
        return;
      }
      yield { tipo: "fim", ok: true, subtipo: "success", texto: "Feito.", custo: e.custo };
    },
  };
}
const estado = (p: Partial<EstadoDoDuble> = {}): EstadoDoDuble => ({ semana: 10, sessao: 20, porExecucao: 2, custo: 0.5, chamadas: 0, leituras: 0, tetos: [], ...p });

async function ponteComClaude(porta: number, e: EstadoDoDuble, tetos?: Record<string, unknown>) {
  const p = await ponteDeTeste({ porta, motor: "claude" });
  p.ctx.servicos.set("motor:claude", dubleDoClaude(e));
  if (tetos) gravarTetos(p, tetos);
  return p;
}
function gravarTetos(p: Ponte, t: Record<string, unknown>) {
  mkdirSync(join(p.config.pastaDoCofre, ".lifeos"), { recursive: true });
  writeFileSync(join(p.config.pastaDoCofre, ".lifeos", "config.json"), JSON.stringify({ tetos: t }));
}
const usoDe = (p: Ponte) => p.ctx.servicos.get("uso") as ServicoUso;
const avisos = (p: Ponte) => p.notificacoes.listar({ limite: 100 }).filter((n) => n.tipo === "teto");
async function rodar(p: Ponte, pedido: string, extra: Record<string, unknown> = {}) {
  const ex = await p.pedir(pedido, extra);
  const fim = await p.execucoes.esperar(ex.id);
  await usoDe(p).medicoes();
  return { ...fim, ...p.execucoes.obter(ex.id)! };
}

describe("o % por execução e as janelas do plano", () => {
  let p: Ponte;
  afterEach(() => p?.fechar());

  it("cada execução ganha a diferença antes/depois; a API e a fatia mostram as janelas e quem mais usou, em %", async () => {
    const e = estado();
    p = await ponteComClaude(7947, e);
    const um = await rodar(p, "/planejar-semana");
    expect(um.pctSemana).toBe(2);
    expect(um.pctSessao).toBe(6);
    // o "antes" da segunda é a leitura recente (o "depois" da primeira): não lê de novo antes de rodar
    const leiturasAntes = e.leituras;
    const dois = await rodar(p, "/planejar-semana");
    expect(e.leituras).toBe(leiturasAntes + 1);
    expect(dois.pctSemana).toBe(2);
    await rodar(p, "/diario");
    const { corpo: uso } = await p.api("GET", "/api/uso?periodo=7");
    expect(uso.unidade).toBe("pct_semana");
    expect(uso.limites).toMatchObject({ origem: "usage", nome: "max", semana: { pct: 16 }, sessao: { pct: 38 }, opus: { pct: 7 }, modelos: [{ nome: "Fable", pct: 4 }] });
    expect(uso.limites.semana.reinicia).toBe(Date.parse(RESET_SEMANA));
    expect(uso.maisUsou[0]).toMatchObject({ nome: "/planejar-semana", pct: 4, execucoes: 2 });
    expect(uso.maisUsou[1]).toMatchObject({ nome: "/diario", pct: 2 });
    expect(uso.numeros.pct).toBe(6);
    expect(uso.porDia.at(-1).pct).toBe(6);
    expect(uso.semanaDoPlano).toMatchObject({ ate: Date.parse(RESET_SEMANA), doPlano: true });
    // o custo continua, como campo secundário
    expect(uso.numeros.custo).toBeCloseTo(1.5);
    const { corpo: est } = await p.api("GET", "/api/estado");
    expect(est.uso).toMatchObject({ unidade: "pct_semana", semanaPct: 16, sessaoPct: 38, teto: 80 });
    expect(est.uso.maisUsou[0].nome).toBe("/planejar-semana");
    // e a execução da loja traz o %
    const { corpo: ex } = await p.api("GET", `/api/execucoes/${um.id}`);
    expect(ex.pctSemana).toBe(2);
  });

  it("a janela que reinicia no meio dá zero, nunca negativo", async () => {
    const e = estado({ semana: 95, porExecucao: -93 });
    p = await ponteComClaude(7948, e);
    expect((await rodar(p, "uma pergunta")).pctSemana).toBe(0);
  });

  it("com o motor simulado, nada é lido: as janelas ficam vazias, com o motivo", async () => {
    p = await ponteDeTeste({ porta: 7949 });
    await p.execucoes.esperar((await p.pedir("uma pergunta")).id);
    const { corpo: uso } = await p.api("GET", "/api/uso");
    expect(uso.limites).toMatchObject({ origem: null, semana: { pct: null }, sessao: { pct: null } });
    expect(uso.limites.motivo).toContain("motor de demonstração");
    expect(uso.maisUsou).toEqual([]);
    expect(p.execucoes.listar({ limite: 1 })[0]!.pctSemana).toBeUndefined();
  });

  it("um SDK sem o método cai no rate_limit_event, como antes", async () => {
    const e = estado({
      forma: "sem",
      limite: [{ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "seven_day", utilization: 0.81, resetsAt: 1_800_000_000 } }],
    });
    p = await ponteComClaude(7947, e);
    const ex = await rodar(p, "uma pergunta");
    expect(ex.pctSemana).toBeUndefined();
    const { corpo: uso } = await p.api("GET", "/api/uso");
    expect(uso.limites).toMatchObject({ origem: "rate_limit_event", semana: { pct: 81 } });
    expect(uso.limites.leitura).toMatchObject({ tipo: "sem_metodo" });
  });
});

describe("os tetos em % da semana", () => {
  let p: Ponte;
  afterEach(() => p?.fechar());

  it("pausar: com a semana acima do teto, a execução não começa (mesma entrega de problema, em %)", async () => {
    const e = estado({ semana: 85 });
    p = await ponteComClaude(7947, e, { semanaPct: 80, aoBater: "pausar" });
    await usoDe(p).plano.ler();
    const ex = await p.pedir("/diario");
    const fim = await p.execucoes.esperar(ex.id);
    expect(e.chamadas).toBe(0);
    expect(fim.estado).toBe("erro");
    expect(fim.erro).toContain("A semana do plano já está em 85% (o teto é 80%)");
    const { corpo: en } = await p.api("GET", `/api/entregas/${ex.id}`);
    expect(en).toMatchObject({ tipo: "problema", titulo: "Não comecei: o teto de uso já foi usado" });
    expect(en.onde[0]).toEqual(["Ajustar os tetos", "config/tetos"]);
    expect(avisos(p).filter((n) => n.txt.includes("Semana do plano a 85%"))).toHaveLength(1);
  });

  it("só avisar: a execução segue e o aviso sai uma vez só na semana", async () => {
    const e = estado({ semana: 79 });
    p = await ponteComClaude(7948, e, { semanaPct: 80, aoBater: "avisar" });
    await rodar(p, "primeira"); // 79 → 81: chega ao teto
    await rodar(p, "segunda"); // 83: a mesma semana, o mesmo aviso
    expect(e.chamadas).toBe(2);
    const doTeto = avisos(p).filter((n) => n.txt.includes("Semana do plano"));
    expect(doTeto).toHaveLength(1);
    expect(doTeto[0]!.txt).toContain("só avisar");
  });

  it("o teto por execução vira o maxBudgetUsd pela razão US$/% do histórico; sem histórico, o teto em US$", async () => {
    const e = estado({ custo: 0.5, porExecucao: 2 });
    p = await ponteComClaude(7949, e, { porExecucaoPct: 3, porExecucaoUsdSemHistorico: 0.4 });
    await rodar(p, "primeira");
    expect(e.tetos[0]).toBe(0.4); // sem histórico
    expect(usoDe(p).conversao()).toMatchObject({ usdPorPct: 0.25, fonte: "historico", amostras: 1 });
    await rodar(p, "segunda");
    expect(e.tetos[1]).toBe(0.75); // 3% × US$ 0,25 por ponto
    const { corpo: t } = await p.api("GET", "/api/config/tetos");
    expect(t).toMatchObject({ porExecucaoPct: 3, conversao: { usdPorPct: 0.25 }, unidade: "pct_semana" });
    expect(t.uso.find((u: { id: string }) => u.id === "execucao")).toMatchObject({ usado: 2, teto: 3, aproximado: true });
  });

  it("o teto da rotina em % da semana segura só aquela rotina", async () => {
    const e = estado({ porExecucao: 3, custo: 0.3 });
    p = await ponteComClaude(7947, e, { porExecucaoPct: 5, semanaPct: 90, aoBater: "pausar", rotinasPct: { vigia: 5 } });
    const abrir = async () => {
      const ex = p.execucoes.abrir({ pedido: "/vigia", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] }, { rotina: "vigia", teto: 2 });
      const fim = await p.execucoes.esperar(ex.id);
      await usoDe(p).medicoes();
      return fim;
    };
    expect((await abrir()).estado).toBe("feito"); // 3%
    // a segunda: sobram 2% da rotina × US$ 0,10 por ponto = US$ 0,20
    expect((await abrir()).estado).toBe("feito");
    expect(e.tetos.at(-1)).toBeCloseTo(0.2);
    const terceira = await abrir(); // 6% ≥ 5%
    expect(terceira.estado).toBe("erro");
    expect(terceira.erro).toContain("Esta rotina já usou ≈6% da semana do plano (o teto dela é 5%)");
    expect((await rodar(p, "um pedido seu")).estado).toBe("feito");
    expect(avisos(p).some((n) => n.txt.includes("vigia"))).toBe(true);
  });

  it("a execução que estoura o maxBudgetUsd vira problema, com o teto em % e em US$ no motivo", async () => {
    const e = estado({ estourar: true, custo: 0.5 });
    p = await ponteComClaude(7948, e, { porExecucaoPct: 3, porExecucaoUsdSemHistorico: 0.5 });
    const fim = await rodar(p, "/planejar-semana");
    expect(fim.estado).toBe("erro");
    expect(fim.erro).toContain("parou no teto por execução");
    expect(fim.erro).toContain("US$ 0,50");
    expect(fim.erro).toContain("maxBudgetUsd");
  });
});

describe("a migração da configuração em US$", () => {
  it("os tetos antigos viram os padrões em %, sem perder pausar/avisar", () => {
    expect(completar({ tetos: { porExecucao: 0.5, porSemana: 10, aviso: 80, aoBater: "avisar", rotinas: { vigia: 2 } } }).tetos).toEqual({
      porExecucaoPct: 3,
      semanaPct: 80,
      porRotinaPct: 10,
      rotinasPct: {},
      aoBater: "avisar",
      porExecucaoUsdSemHistorico: 0.5,
    });
    // o padrão antigo era pausar: um arquivo antigo sem aoBater continua pausando
    expect(completar({ tetos: { porSemana: 5 } }).tetos.aoBater).toBe("pausar");
    // a nova não muda, e o padrão novo é avisar
    expect(migrarTetos({ semanaPct: 60 })).toEqual({ semanaPct: 60 });
    expect(completar({}).tetos).toMatchObject({ porExecucaoPct: 3, semanaPct: 80, aoBater: "avisar" });
  });

  it("pela API: o arquivo antigo é lido em %, e a próxima gravação já sai na forma nova", async () => {
    const p = await ponteDeTeste({ porta: 7949 });
    try {
      gravarTetos(p, { porExecucao: 0.7, porSemana: 10, aoBater: "pausar" });
      const { corpo } = await p.api("GET", "/api/config/tetos");
      expect(corpo).toMatchObject({ semanaPct: 80, porExecucaoPct: 3, aoBater: "pausar", porExecucaoUsdSemHistorico: 0.7 });
      const r = await p.app.inject({
        method: "PUT",
        url: "/api/config/tetos",
        headers: { host: "127.0.0.1:7949", "x-lifeos-token": "e".repeat(64), "content-type": "application/json" },
        payload: JSON.stringify({ semanaPct: 70 }),
      });
      expect(r.statusCode).toBe(200);
      const arquivo = JSON.parse(readFileSync(join(p.config.pastaDoCofre, ".lifeos", "config.json"), "utf8"));
      expect(arquivo.tetos).toEqual({ porExecucaoPct: 3, semanaPct: 70, porRotinaPct: 10, rotinasPct: {}, aoBater: "pausar", porExecucaoUsdSemHistorico: 0.7 });
    } finally {
      await p.fechar();
    }
  });
});
