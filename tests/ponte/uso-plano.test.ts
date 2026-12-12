import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { completar, migrarUso } from "../../ponte/src/config/secoes.ts";
import type { EventoDoMotor, ExecucaoEmCurso, Motor } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/index.ts";
import { agregar, periodo, type LinhaDeUso } from "../../ponte/src/uso/agregados.ts";
import { diferenca, LeitorDoPlano, METODO_DE_USO, normalizarUso, SemMetodoDeUso } from "../../ponte/src/uso/plano.ts";
import type { ServicoUso } from "../../ponte/src/uso/servico.ts";
import { ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/**
 * O uso do plano em % (frente uso, insights e configurações; portas 7947–7949): a leitura do `/usage` do Claude Code
 * pelo método experimental do SDK (com um `query` falso: o modelo nunca é chamado), a diferença por execução, a falta
 * de trava (desde 12/12 nada deixa de rodar por uso nem leva maxBudgetUsd/maxTurns, só os lotes internos), o aviso
 * puro da semana e a leitura da configuração antiga dos tetos.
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
  turnos: Array<number | undefined>;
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
      e.turnos.push(em.opcoes?.maxTurnos);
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
const estado = (p: Partial<EstadoDoDuble> = {}): EstadoDoDuble => ({ semana: 10, sessao: 20, porExecucao: 2, custo: 0.5, chamadas: 0, leituras: 0, tetos: [], turnos: [], ...p });

async function ponteComClaude(porta: number, e: EstadoDoDuble, config?: Record<string, unknown>) {
  const p = await ponteDeTeste({ porta, motor: "claude" });
  p.ctx.servicos.set("motor:claude", dubleDoClaude(e));
  if (config) gravarConfig(p, config);
  return p;
}
/** O `.lifeos/config.json` do cofre do teste (ex.: `{ tetos: {…} }` de antes de 12/12, ou `{ uso: { avisarEmPct } }`). */
function gravarConfig(p: Ponte, c: Record<string, unknown>) {
  mkdirSync(join(p.config.pastaDoCofre, ".lifeos"), { recursive: true });
  writeFileSync(join(p.config.pastaDoCofre, ".lifeos", "config.json"), JSON.stringify(c));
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
    expect(est.uso).toMatchObject({ unidade: "pct_semana", semanaPct: 16, sessaoPct: 38, avisoPct: 80 });
    for (const k of ["teto", "aoBater", "pctDoTeto"]) expect(est.uso).not.toHaveProperty(k);
    expect(uso.avisoPct).toBe(80);
    for (const k of ["tetos", "configTetos"]) expect(uso).not.toHaveProperty(k);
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

describe("sem trava de uso (12/12)", () => {
  let p: Ponte;
  afterEach(() => p?.fechar());

  /** O `.lifeos/config.json` de antes de 12/12, com tudo o que travava. */
  const TETOS_ANTIGOS = { tetos: { semanaPct: 80, aoBater: "pausar", porExecucaoPct: 1, porRotinaPct: 1, rotinasPct: { vigia: 0 }, porExecucaoUsdSemHistorico: 0.01 } };

  it("com a semana a 100% e 'pausar' numa configuração antiga, o pedido e a rotina rodam, sem maxBudgetUsd nem maxTurns", async () => {
    const e = estado({ semana: 100, porExecucao: 0, custo: 0.5 });
    p = await ponteComClaude(7947, e, TETOS_ANTIGOS);
    await usoDe(p).plano.ler();
    const meu = await rodar(p, "/diario");
    const ex = p.execucoes.abrir({ pedido: "/vigia", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] }, { rotina: "vigia" });
    const daRotina = await p.execucoes.esperar(ex.id);
    await usoDe(p).medicoes();
    expect(meu.estado).toBe("feito");
    expect(daRotina.estado).toBe("feito");
    expect(e.chamadas).toBe(2);
    expect(e.tetos).toEqual([undefined, undefined]);
    expect(e.turnos).toEqual([undefined, undefined]);
    expect(p.execucoes.obter(ex.id)!.teto ?? null).toBeNull();
    // nenhuma entrega "Não comecei"
    const { corpo: en } = await p.api("GET", `/api/entregas/${meu.id}`);
    expect(JSON.stringify(en)).not.toContain("Não comecei");
  });

  it("antesDeRodar nunca recusa nem põe teto: só o modelo do roteador", async () => {
    const e = estado({ semana: 100 });
    p = await ponteComClaude(7948, e, { ...TETOS_ANTIGOS, modelos: { roteador: true, regras: [{ alvo: "/diario", modelo: "haiku" }] } });
    await usoDe(p).plano.ler();
    const base = { id: "x1", titulo: "t", origem: "voce", gatilho: "voce", modelo: "Sonnet", estado: "fila", inicio: Date.now(), fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] };
    for (const [fluxo, extra] of [["/diario", {}], ["/vigia", { rotina: "vigia" }], ["pedido avulso", {}]] as const) {
      const v = usoDe(p).antesDeRodar({ ...base, fluxo } as never, extra as never) as Record<string, unknown>;
      expect(v).not.toHaveProperty("recusar");
      expect(v).not.toHaveProperty("teto");
      if (fluxo === "/diario") expect(v).toEqual({ modelo: "haiku" });
      else expect(v).toEqual({});
    }
  });

  it("o aviso da semana é só aviso: a execução segue e ele sai uma vez só na semana", async () => {
    const e = estado({ semana: 79 });
    p = await ponteComClaude(7949, e, { uso: { avisarEmPct: 80 } });
    await rodar(p, "primeira"); // 79 → 81: passa do aviso
    await rodar(p, "segunda"); // 83: a mesma semana, o mesmo aviso
    expect(e.chamadas).toBe(2);
    const daSemana = avisos(p).filter((n) => n.txt.includes("Semana do plano"));
    expect(daSemana).toHaveLength(1);
    expect(daSemana[0]!.txt).toContain("Passou do aviso de 80%");
    expect(daSemana[0]!.txt).toContain("Nada para");
    expect(daSemana[0]!.rota).toBe("insights");
  });

  it("o aviso em 0 não avisa; a configuração antiga avisa no semanaPct dela", async () => {
    const e = estado({ semana: 99 });
    p = await ponteComClaude(7947, e, { uso: { avisarEmPct: 0 } });
    await rodar(p, "uma");
    expect(avisos(p)).toHaveLength(0);
    await p.fechar();
    p = await ponteComClaude(7948, estado({ semana: 99 }), TETOS_ANTIGOS);
    await rodar(p, "outra");
    expect(avisos(p).filter((n) => n.txt.includes("Passou do aviso de 80%"))).toHaveLength(1);
  });

  it("um lote interno (com teto e turnos próprios) leva os dele; se estoura, o motivo fala do lote e não de Configurações", async () => {
    const e = estado({ estourar: true, custo: 0.05 });
    p = await ponteComClaude(7949, e);
    const ex = p.execucoes.abrir({ pedido: "aplica as ações", modelo: "haiku", origem: "voce", contexto: [], anexos: [] }, { teto: 0.05, maxTurnos: 6 });
    const fim = await p.execucoes.esperar(ex.id);
    await usoDe(p).medicoes();
    expect(e.tetos).toEqual([0.05]);
    expect(e.turnos).toEqual([6]);
    expect(fim.estado).toBe("erro");
    expect(fim.erro).toContain("limite de custo");
    expect(fim.erro).toContain("US$ 0,05");
    expect(fim.erro).not.toContain("Configurações");
  });
});

describe("a configuração antiga dos tetos", () => {
  it("os campos antigos são aceitos e ignorados; o semanaPct vira o aviso enquanto não há a seção uso", () => {
    // em US$ (antes de 28/11): sem semanaPct, o aviso fica no padrão
    const antiga = completar({ tetos: { porExecucao: 0.5, porSemana: 10, aviso: 80, aoBater: "pausar", rotinas: { vigia: 2 } } });
    expect(antiga.uso).toEqual({ avisarEmPct: 80 });
    expect(antiga).not.toHaveProperty("tetos");
    // em % (28/11 a 12/12)
    expect(completar({ tetos: { semanaPct: 60, aoBater: "pausar", porExecucaoPct: 2, rotinasPct: { vigia: 5 } } }).uso).toEqual({ avisarEmPct: 60 });
    // a seção nova vence a antiga; um valor antigo fora da faixa fica no padrão
    expect(completar({ uso: { avisarEmPct: 90 }, tetos: { semanaPct: 60 } }).uso).toEqual({ avisarEmPct: 90 });
    expect(completar({ tetos: { semanaPct: 130 } }).uso).toEqual({ avisarEmPct: 80 });
    expect(migrarUso({}, { tetos: { semanaPct: 0 } })).toEqual({ avisarEmPct: 0 });
    expect(completar({}).uso).toEqual({ avisarEmPct: 80 });
  });

  it("pela API: o arquivo antigo é lido, e gravar o aviso tira a seção dos tetos do arquivo", async () => {
    const p = await ponteDeTeste({ porta: 7949 });
    try {
      gravarConfig(p, { tetos: { semanaPct: 70, aoBater: "pausar", porExecucaoPct: 2 }, modelos: { padrao: "haiku" } });
      const { corpo } = await p.api("GET", "/api/config/uso");
      expect(corpo).toMatchObject({ avisarEmPct: 70, unidade: "pct_semana" });
      for (const k of ["aoBater", "porExecucaoPct", "semanaPct", "rotinasDoCofre", "conversao"]) expect(corpo).not.toHaveProperty(k);
      const r = await p.app.inject({
        method: "PUT",
        url: "/api/config/uso",
        headers: { host: "127.0.0.1:7949", "x-lifeos-token": "e".repeat(64), "content-type": "application/json" },
        payload: JSON.stringify({ avisarEmPct: 75, aoBater: "pausar" }),
      });
      expect(r.statusCode).toBe(200);
      const arquivo = JSON.parse(readFileSync(join(p.config.pastaDoCofre, ".lifeos", "config.json"), "utf8"));
      expect(arquivo.uso).toEqual({ avisarEmPct: 75 });
      expect(arquivo).not.toHaveProperty("tetos");
      expect(arquivo.modelos).toEqual({ padrao: "haiku" });
    } finally {
      await p.fechar();
    }
  });
});
