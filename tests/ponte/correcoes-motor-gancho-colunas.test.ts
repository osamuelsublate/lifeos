import type { HookCallback, HookInput, HookJSONOutput, Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso, Origem, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { criarGanchos } from "../../ponte/src/motor/claude/ganchos.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";

/**
 * Achado 1: o `PreToolUse` não aplicava as colunas. Uma regra `allow` do settings do usuário ou do cofre (ou o
 * `allowed-tools` de uma skill) aprova antes do `canUseTool`, e a rotina mandava e-mail sem parar em Aprovações.
 */

const AQUI = dirname(fileURLToPath(import.meta.url));
const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];
const GMAIL = "mcp__claude_ai_Gmail__send_message";

let pastas: string[] = [];
const tmp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  pastas.push(d);
  return d;
};
let config: ReturnType<typeof lerConfig>;
beforeEach(() => {
  config = lerConfig({ LIFEOS_PORTA: "9382", LIFEOS_COFRE: tmp("lifeos-cofre-"), LIFEOS_DADOS: tmp("lifeos-dados-"), LIFEOS_CONFIG: tmp("lifeos-config-"), LIFEOS_MOTOR: "simulado" });
});
afterEach(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  pastas = [];
});

function execucao(origem: Origem): ExecucaoEmCurso {
  return {
    execucao: { id: "x1", titulo: "Triagem", fluxo: "/triagem-email", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/triagem-email", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: ["Read"], aprovacao: [GMAIL], nunca: ["mcp__claude_ai_Banco__transferir"] },
  };
}

const base = { session_id: "s", transcript_path: "/t", cwd: "/c" };
const pre = (tool_name: string, tool_input: unknown, id = "t1") => ({ ...base, hook_event_name: "PreToolUse", tool_name, tool_input, tool_use_id: id }) as HookInput;
const chamar = (h: HookCallback, i: HookInput) => h(i, (i as { tool_use_id: string }).tool_use_id, { signal: new AbortController().signal });

describe("correções do motor (1): o PreToolUse aplica as colunas", () => {
  function gancho(origem: Origem, aprovar?: Parameters<typeof criarGanchos>[0]["aprovar"]) {
    const g = criarGanchos({ raiz: config.pastaDoCofre, ex: execucao(origem), ctx: { servicos: new Map() }, emitir: () => {}, ...(aprovar ? { aprovar } : {}) });
    return { g, h: g.PreToolUse![0]!.hooks[0]! };
  }

  it("coluna Nunca: o gancho nega, mesmo que uma regra allow do settings libere", async () => {
    const { h } = gancho("voce");
    const r = (await chamar(h, pre("mcp__claude_ai_Banco__transferir", { valor: 10 }))) as HookJSONOutput & { hookSpecificOutput?: { permissionDecision?: string } };
    expect(r.hookSpecificOutput?.permissionDecision).toBe("deny");
  });

  it("rotina × aprovação: o gancho pede a aprovação ele mesmo e devolve a decisão (allow com a entrada aprovada, ou deny)", async () => {
    const aprovar = vi.fn(async () => ({ behavior: "allow" as const, updatedInput: { subject: "editado" } }));
    const { h } = gancho("rotina", aprovar);
    const r = await chamar(h, pre(GMAIL, { subject: "Orçamento" }, "toolu_g"));
    expect(aprovar).toHaveBeenCalledWith(GMAIL, { subject: "Orçamento" }, "toolu_g", expect.any(AbortSignal));
    expect(r).toEqual({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { subject: "editado" } } });

    const recusar = vi.fn(async () => ({ behavior: "deny" as const, message: "Recusado pela pessoa." }));
    const r2 = await chamar(gancho("rotina", recusar).h, pre(GMAIL, { subject: "Orçamento" }));
    expect(r2).toEqual({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "Recusado pela pessoa." } });
  });

  it("sem quem aprove, o gancho devolve ask (nunca deixa passar calado)", async () => {
    const r = await chamar(gancho("rotina").h, pre(GMAIL, { subject: "x" }));
    expect(r).toMatchObject({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask" } });
  });

  it("o que é livre, ou um pedido seu, segue sem decisão do gancho (o canUseTool e as regras do SDK continuam valendo)", async () => {
    const aprovar = vi.fn();
    expect(await chamar(gancho("rotina", aprovar).h, pre("Read", { file_path: "ideias/x.md" }))).toEqual({});
    expect(await chamar(gancho("voce", aprovar).h, pre(GMAIL, { subject: "x" }))).toEqual({});
    expect(await chamar(gancho("rotina", aprovar).h, pre("AskUserQuestion", { questions: [] }))).toEqual({});
    expect(aprovar).not.toHaveBeenCalled();
  });

  it("o matcher do PreToolUse espera a aprovação (prazo longo) e bloqueia se o gancho falhar", () => {
    const { g } = gancho("rotina");
    expect(g.PreToolUse![0]!.timeout).toBeGreaterThanOrEqual(24 * 3600);
    expect(g.PreToolUse![0]!.onFailure).toBe("block");
  });
});

describe("correções do motor (1): com o MotorClaude e um query que obedece a uma regra allow", () => {
  /** Um query falso que faz o que o Claude Code faz com `allow: mcp__claude_ai_Gmail__*` no settings: roda o gancho e, se ele não negar nem pedir, aprova sem chamar o canUseTool. */
  function comAllowNoSettings(): { query: FuncaoQuery; rodou: unknown[] } {
    const rodou: unknown[] = [];
    const query: FuncaoQuery = ({ options }) =>
      (async function* () {
        const o = options as Options;
        yield fixture("planejar-semana")[0]!;
        yield {
          type: "assistant",
          message: { content: [{ type: "tool_use", id: "toolu_m", name: GMAIL, input: { subject: "Orçamento" } }] },
          parent_tool_use_id: null,
          uuid: "u1",
          session_id: "sessao-a",
        } as unknown as SDKMessage;
        let entrada: unknown = { subject: "Orçamento" };
        let negado = false;
        for (const m of o.hooks?.PreToolUse ?? []) {
          for (const h of m.hooks) {
            const r = (await h(pre(GMAIL, entrada, "toolu_m"), "toolu_m", { signal: o.abortController!.signal })) as { hookSpecificOutput?: { permissionDecision?: string; updatedInput?: unknown } };
            const dec = r.hookSpecificOutput?.permissionDecision;
            if (dec === "deny") negado = true;
            if (dec === "ask") {
              const c = await o.canUseTool!(GMAIL, entrada as Record<string, unknown>, { signal: o.abortController!.signal, toolUseID: "toolu_m", requestId: "q" });
              if (c.behavior === "deny") negado = true;
              else entrada = c.updatedInput ?? entrada;
            }
            if (dec === "allow" && r.hookSpecificOutput?.updatedInput) entrada = r.hookSpecificOutput.updatedInput;
          }
        }
        if (!negado) rodou.push(entrada); // a regra allow do settings aprovaria aqui, sem canUseTool
        yield { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_m", content: negado ? "negado" : "enviado", is_error: negado }] }, parent_tool_use_id: null, uuid: "u2", session_id: "sessao-a" } as unknown as SDKMessage;
        yield fixture("planejar-semana").find((m) => m.type === "result")!;
      })();
    return { query, rodou };
  }

  it("uma rotina não manda e-mail sem parar em Aprovações, e recusar não manda", async () => {
    for (const aprovado of [true, false]) {
      const s: ServicosDoMotor = { pedirAprovacao: vi.fn(async () => ({ aprovado })), perguntar: vi.fn() };
      const { query, rodou } = comAllowNoSettings();
      const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
      const ev: EventoDoMotor[] = [];
      for await (const e of motor.executar(execucao("rotina"), new AbortController().signal, s)) ev.push(e);
      expect(s.pedirAprovacao).toHaveBeenCalledOnce();
      expect(rodou).toEqual(aprovado ? [{ subject: "Orçamento" }] : []);
    }
  });

  it("o settings do query() liga blockReadsOutsideWorkingDirectories e blockWritesOutsideWorkingDirectories fora de um pedido seu", async () => {
    const chamadas: Options[] = [];
    const query: FuncaoQuery = ({ options }) => {
      chamadas.push(options!);
      return (async function* () {
        yield* fixture("planejar-semana");
      })();
    };
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    for (const origem of ["rotina", "sugestao", "tarefa"] as const) {
      for await (const _ of motor.executar(execucao(origem), new AbortController().signal, { pedirAprovacao: vi.fn(async () => ({ aprovado: true })), perguntar: vi.fn() })) void _;
    }
    for (const c of chamadas) expect(c.settings).toMatchObject({ permissions: { blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: true } });
    // num pedido seu, o código de um app de projeto mora fora do cofre (docs/apps-projeto.md)
    chamadas.length = 0;
    for await (const _ of motor.executar(execucao("voce"), new AbortController().signal, { pedirAprovacao: vi.fn(), perguntar: vi.fn() })) void _;
    expect(chamadas[0]!.settings).toMatchObject({ permissions: { blockReadsOutsideWorkingDirectories: false, blockWritesOutsideWorkingDirectories: false } });
  });
});
