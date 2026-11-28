import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { RegistroDoMotor } from "../../ponte/src/motor/claude/registro.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";

/** Achado 10: o custo da sessão retomada era contado duas vezes depois de um crash (o acumulado gravado zerado). */

const AQUI = dirname(fileURLToPath(import.meta.url));
const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];
const resultado = fixture("planejar-semana").find((m) => m.type === "result") as Record<string, unknown>;

let pastas: string[] = [];
let config: ReturnType<typeof lerConfig>;
beforeEach(() => {
  const tmp = (p: string) => {
    const d = mkdtempSync(join(tmpdir(), p));
    pastas.push(d);
    return d;
  };
  config = lerConfig({ LIFEOS_PORTA: "7781", LIFEOS_COFRE: tmp("lifeos-cofre-"), LIFEOS_DADOS: tmp("lifeos-dados-"), LIFEOS_CONFIG: tmp("lifeos-config-"), LIFEOS_MOTOR: "simulado" });
});
afterEach(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  pastas = [];
});

const ex = (sessao: string | null): ExecucaoEmCurso => ({
  execucao: { id: "x1", titulo: "Chat", fluxo: "pedido avulso", origem: "voce", gatilho: "você", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
  pedido: { pedido: "oi", modelo: "sonnet", contexto: [], anexos: [], origem: "voce", sessao },
  colunas: { livre: [], aprovacao: [], nunca: [] },
});

/** Um `result` da sessão `sessao-a` com o total acumulado que o SDK informou. */
const comTotal = (total: number, tokens: number): FuncaoQuery => () =>
  (async function* () {
    yield fixture("planejar-semana")[0]!;
    yield { ...resultado, session_id: "sessao-a", total_cost_usd: total, usage: { input_tokens: tokens, output_tokens: 0 }, modelUsage: { "claude-sonnet-5": { inputTokens: tokens, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } } } as unknown as SDKMessage;
  })();

async function rodar(motor: MotorClaude, sessao: string | null) {
  const evs: EventoDoMotor[] = [];
  for await (const e of motor.executar(ex(sessao), new AbortController().signal, { pedirAprovacao: vi.fn(), perguntar: vi.fn() })) evs.push(e);
  return evs.find((e) => e.tipo === "uso") as Extract<EventoDoMotor, { tipo: "uso" }>;
}

describe("correções do motor (10): o acumulado da sessão retomada", () => {
  it("um result com o total zerado não zera o acumulado (a próxima retomada não conta a sessão inteira de novo)", async () => {
    const arquivo = join(config.pastaDeDados, "motor-claude.json");
    const motor = (q: FuncaoQuery) => new MotorClaude({ ctx: { config, servicos: new Map() }, query: q, arquivoDeEstado: arquivo });
    expect((await rodar(motor(comTotal(0.5, 5000)), null)).custo).toBeCloseTo(0.5, 6);
    // a retomada depois do crash: o processo voltou sem o custo (total 0)
    expect((await rodar(motor(comTotal(0, 0)), "sessao-a")).custo).toBe(0);
    // a próxima: o SDK diz 0,6 no total; só 0,1 é desta execução
    const uso = await rodar(motor(comTotal(0.6, 6000)), "sessao-a");
    expect(uso.custo).toBeCloseTo(0.1, 6);
    expect(uso.tokens).toBe(1000);
  });

  it("o registro guarda o maior valor de cada sessão", () => {
    const r = new RegistroDoMotor(null);
    r.gravarSessao("s", { custo: 0.5, tokens: 5000 });
    r.gravarSessao("s", { custo: 0.1, tokens: 7000 });
    expect(r.sessao("s")).toEqual({ custo: 0.5, tokens: 7000 });
  });
});
