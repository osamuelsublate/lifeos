import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ExecucaoEmCurso, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import type { ServicoExecucoes } from "../../ponte/src/contrato/servicos.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import type { Integracoes } from "../../ponte/src/integracoes/index.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { mesclarInicio, type UltimoInicio } from "../../ponte/src/motor/claude/registro.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * Os conectores do claude.ai (achado no uso real, 29/11/2026): o Google Calendar ligado no claude.ai não aparecia em
 * Configurações → Conectores e a Agenda nunca pedia o espelho ("sem conector"), embora o Claude lesse a agenda no chat.
 * - o Claude Code carrega os conectores do claude.ai **depois** de começar: o `mcpServerStatus()` vem vazio no
 *   primeiro instante, e o `system/init` das execuções não os traz;
 * - cada init regravava a lista sem eles, e o "Reconectar" lia cedo demais.
 */

let pastas: string[] = [];
const tmp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  pastas.push(d);
  return d;
};
let config: ReturnType<typeof lerConfig>;
beforeEach(() => {
  config = lerConfig({ LIFEOS_PORTA: "7787", LIFEOS_COFRE: tmp("lifeos-cofre-"), LIFEOS_DADOS: tmp("lifeos-dados-"), LIFEOS_CONFIG: tmp("lifeos-config-"), LIFEOS_MOTOR: "simulado" });
});
afterEach(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  pastas = [];
});

const AGENDA = { name: "claude.ai Google Calendar", status: "connected", tools: [{ name: "list_events" }, { name: "create_event" }] };

/** Um `query` cujo `mcpServerStatus()` devolve, a cada chamada, o próximo quadro (e repete o último). */
function statusEmQuadros(quadros: Array<Array<Record<string, unknown>>>) {
  let i = 0;
  const query: FuncaoQuery = () =>
    Object.assign((async function* () {})(), {
      mcpServerStatus: async () => quadros[Math.min(i++, quadros.length - 1)],
    }) as never;
  return query;
}

describe("conectores do claude.ai: a descoberta espera eles chegarem", () => {
  it("vazio no começo, depois pendente, depois conectado: acha o Google Calendar", async () => {
    const query = statusEmQuadros([
      [],
      [],
      [{ name: "claude.ai Google Calendar", status: "pending" }, { name: "claude.ai Gmail", status: "needs-auth" }],
      [AGENDA, { name: "claude.ai Gmail", status: "needs-auth" }],
    ]);
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    const r = await motor.atualizarConectores(5000, { minimoMs: 2000, passoMs: 10 });
    expect(r.ferramentas).toEqual(["mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Google_Calendar__create_event"]);
    expect(motor.registro.inicio()!.conectores).toContain("mcp__claude_ai_Google_Calendar__list_events");
    expect(motor.registro.inicio()!.servidores).toContainEqual({ name: "claude.ai Gmail", status: "needs-auth" });
  });

  it("sem nenhum conector no claude.ai, desiste depois do mínimo (não fica preso até o prazo)", async () => {
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query: statusEmQuadros([[]]), arquivoDeEstado: null });
    const t0 = Date.now();
    const r = await motor.atualizarConectores(5000, { minimoMs: 100, passoMs: 10 });
    expect(r.ferramentas).toEqual([]);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe("conectores do claude.ai: o init de uma execução não apaga o que a descoberta achou", () => {
  const antes: UltimoInicio = {
    versao: "2.1.332",
    ferramentas: ["Read", "mcp__lifeos__entregar", "mcp__claude_ai_Google_Calendar__list_events"],
    conectores: ["mcp__claude_ai_Google_Calendar__list_events"],
    servidores: [{ name: "claude.ai Google Calendar", status: "connected" }],
    skills: [],
    em: "2026-11-29T22:00:00.000Z",
  };
  const novoSemClaudeAi: UltimoInicio = {
    versao: "2.1.332",
    ferramentas: ["Read", "Write", "mcp__lifeos__entregar"],
    conectores: [],
    servidores: [{ name: "lifeos", status: "connected" }],
    skills: ["agendar"],
    em: "2026-11-29T23:00:00.000Z",
  };

  it("init sem nenhum servidor do claude.ai: mantém os do claude.ai de antes", () => {
    const m = mesclarInicio(antes, novoSemClaudeAi);
    expect(m.conectores).toEqual(["mcp__claude_ai_Google_Calendar__list_events"]);
    expect(m.servidores).toEqual([{ name: "lifeos", status: "connected" }, { name: "claude.ai Google Calendar", status: "connected" }]);
    expect(m.ferramentas).toEqual(["Read", "Write", "mcp__lifeos__entregar", "mcp__claude_ai_Google_Calendar__list_events"]);
    expect(m.skills).toEqual(["agendar"]);
    expect(m.em).toBe(novoSemClaudeAi.em);
  });

  it("init que já traz os servidores do claude.ai: vale o novo (um conector desligado some)", () => {
    const novo = { ...novoSemClaudeAi, servidores: [...novoSemClaudeAi.servidores, { name: "claude.ai Gmail", status: "needs-auth" }] };
    expect(mesclarInicio(antes, novo)).toEqual(novo);
  });

  it("numa execução de verdade do motor, o init sem eles não zera Configurações → Conectores", async () => {
    const init = { type: "system", subtype: "init", session_id: "s1", tools: ["Read", "mcp__lifeos__entregar"], mcp_servers: [{ name: "lifeos", status: "connected" }], skills: [], claude_code_version: "2.1.332" } as unknown as SDKMessage;
    const result = { type: "result", subtype: "success", is_error: false, result: "ok", session_id: "s1", total_cost_usd: 0.001, usage: { input_tokens: 1, output_tokens: 1 }, num_turns: 1, duration_ms: 1, duration_api_ms: 1, modelUsage: {}, permission_denials: [] } as unknown as SDKMessage;
    let modo: "status" | "executar" = "status";
    const query: FuncaoQuery = () => {
      if (modo === "status") return Object.assign((async function* () {})(), { mcpServerStatus: async () => [AGENDA] }) as never;
      return (async function* () {
        yield init;
        yield result;
      })() as never;
    };
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    await motor.atualizarConectores(5000, { minimoMs: 100, passoMs: 10 });
    modo = "executar";
    const ex: ExecucaoEmCurso = {
      execucao: { id: "c1", titulo: "oi", fluxo: "pedido avulso", origem: "voce", gatilho: "você", modelo: "haiku", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [], teto: 0.05 },
      pedido: { pedido: "oi", modelo: "haiku", contexto: [], anexos: [], origem: "voce" },
      colunas: { livre: [], aprovacao: [], nunca: [] },
    };
    const servicos: ServicosDoMotor = { pedirAprovacao: async () => ({ aprovado: false }), perguntar: async () => null };
    for await (const _ of motor.executar(ex, AbortSignal.timeout(5000), servicos));
    expect(motor.conectoresDescobertos().ferramentas()).toContain("mcp__claude_ai_Google_Calendar__list_events");
    expect((await motor.estado()).conectores.length).toBeGreaterThan(0);
  });
});

describe("o espelho da agenda descobre os conectores quando ainda não conhece nenhum", () => {
  it("sem conector conhecido, roda a descoberta e abre o /espelhar-agenda", async () => {
    const c = { ...config, motor: "claude" as const };
    const { app, ctx } = await criarServidor({ config: c, db: abrirBanco(":memory:"), token: "t".repeat(64), registrar: false });
    // a fila de execuções não pode chamar o Claude de verdade: um motor que só termina
    let descobertas = 0;
    const lista: string[] = [];
    ctx.servicos.set("conectores:descobertos", {
      ferramentas: () => lista,
      atualizadoEm: Date.now(), // um init recente que não trouxe os conectores
      atualizar: async () => {
        descobertas++;
        lista.push("mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Google_Calendar__get_event");
        return { ferramentas: lista };
      },
    });
    ctx.servicos.set(
      "motor:claude",
      new MotorClaude({ ctx, arquivoDeEstado: null, query: () => (async function* () {})() as never }),
    );
    await app.ready();
    try {
      const it = ctx.servicos.get("integracoes") as Integracoes;
      const r = await it.espelhos.atualizar("agenda", "abrir");
      expect(descobertas).toBe(1);
      expect(r.situacao).toBe("aberta");
      await (ctx.servicos.get("execucoes") as ServicoExecucoes).esperar(r.execucao!);
      // e não redescobre a cada pedido
      await it.espelhos.atualizar("agenda", "abrir");
      expect(descobertas).toBe(1);
    } finally {
      await app.close();
    }
  });
});

describe("a resposta grande de um conector que o Claude Code guarda em arquivo", () => {
  const raiz = "/home/pessoa/lifeos";
  const home = "/home/pessoa";
  const guardada = "/home/pessoa/.claude/projects/-home-pessoa-lifeos/748c913f-0129-4520-8c3f-c3a86df9b808/tool-results/mcp-claude_ai_Google_Calendar-list_events-1.txt";

  it("o Read dela passa; de outro projeto, fora de tool-results, ou escrita, não", async () => {
    const { respostaGuardadaPeloClaudeCode, travaDeCaminho } = await import("../../ponte/src/contrato/aprovacao.ts");
    expect(respostaGuardadaPeloClaudeCode(guardada, raiz, home)).toBe(true);
    expect(respostaGuardadaPeloClaudeCode("/home/pessoa/.claude/projects/-home-pessoa-outro/748c913f-0129/tool-results/x.txt", raiz, home)).toBe(false);
    expect(respostaGuardadaPeloClaudeCode("/home/pessoa/.claude/projects/-home-pessoa-lifeos/748c913f-0129/x.jsonl", raiz, home)).toBe(false);
    expect(respostaGuardadaPeloClaudeCode("/home/pessoa/.claude/projects/-home-pessoa-lifeos/748c913f-0129/tool-results/../../../../.ssh/id_rsa", raiz, home)).toBe(false);
    expect(respostaGuardadaPeloClaudeCode("/home/pessoa/.claude/settings.json", raiz, home)).toBe(false);
    // pela trava inteira (com o home de verdade, então montado a partir dele)
    const { homedir } = await import("node:os");
    const real = `${homedir()}/.claude/projects/${raiz.replace(/[^a-zA-Z0-9]/g, "-")}/748c913f-0129-4520-8c3f-c3a86df9b808/tool-results/r.txt`;
    expect(travaDeCaminho("Read", { file_path: real }, { raizDoCofre: raiz })).toBeNull();
    expect(travaDeCaminho("Write", { file_path: real }, { raizDoCofre: raiz })).toMatch(/Fora do cofre/);
    expect(travaDeCaminho("Read", { file_path: `${homedir()}/.claude/settings.json` }, { raizDoCofre: raiz })).toMatch(/Fora do cofre/);
  });
});

describe("um conector do claude.ai que precisa de autorização aparece na lista", () => {
  it("Gmail em needs-auth (sem ferramentas) vira 'precisa_autorizar', e não atende o e-mail", async () => {
    const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: "t".repeat(64), registrar: false });
    ctx.servicos.set("conectores:descobertos", {
      ferramentas: () => ["mcp__claude_ai_Google_Calendar__list_events"],
      servidores: () => [
        { name: "lifeos", status: "connected" },
        { name: "claude.ai Google Calendar", status: "connected" },
        { name: "claude.ai Gmail", status: "needs-auth" },
        { name: "claude.ai Slack", status: "failed" },
      ],
      atualizadoEm: Date.now(),
    });
    await app.ready();
    try {
      const it = ctx.servicos.get("integracoes") as Integracoes;
      const lista = it.conectores.listar();
      expect(lista.map((c) => [c.id, c.estado])).toEqual([
        ["claude_ai_Gmail", "precisa_autorizar"],
        ["claude_ai_Google_Calendar", "conectado"],
        ["claude_ai_Slack", "com_erro"],
      ]);
      expect(lista.find((c) => c.id === "claude_ai_Gmail")!.recursos).toContain("email");
      expect(it.conectores.servidorPara("email")).toBeNull();
      expect(it.conectores.servidorPara("agenda")?.id).toBe("claude_ai_Google_Calendar");
    } finally {
      await app.close();
    }
  });
});
