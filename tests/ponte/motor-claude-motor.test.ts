import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdtempSync, rmSync } from "node:fs";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { REGRAS_DO_LIFEOS } from "../../ponte/src/motor/claude/prompt.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];

let pastas: string[] = [];
const tmp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  pastas.push(d);
  return d;
};
let config: ReturnType<typeof lerConfig>;
beforeEach(() => {
  config = lerConfig({ LIFEOS_PORTA: "9381", LIFEOS_COFRE: tmp("lifeos-cofre-"), LIFEOS_DADOS: tmp("lifeos-dados-"), LIFEOS_CONFIG: tmp("lifeos-config-"), LIFEOS_MOTOR: "simulado" });
});
afterEach(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  pastas = [];
});

function execucao(o: Partial<ExecucaoEmCurso["pedido"]> = {}, opcoes?: ExecucaoEmCurso["opcoes"], origem: ExecucaoEmCurso["execucao"]["origem"] = "voce"): ExecucaoEmCurso {
  const pedido = { pedido: "/planejar-semana", modelo: "sonnet" as const, contexto: [], anexos: [], origem, ...o };
  return {
    execucao: { id: "x7", titulo: "Planejar a semana", fluxo: "/planejar-semana", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [], teto: null },
    pedido,
    colunas: { livre: ["Read", "mcp__claude_ai_Google_Calendar__list_events"], aprovacao: ["mcp__claude_ai_Gmail__send_message"], nunca: ["mcp__claude_ai_Google_Calendar__delete_event"] },
    ...(opcoes ? { opcoes } : {}),
  };
}

const servicos = (aprovado = true): ServicosDoMotor => ({
  pedirAprovacao: vi.fn(async () => ({ aprovado })),
  perguntar: vi.fn(async () => ({})),
});

/** O texto que o motor mandou: a entrada é um stream com uma mensagem (espera os conectores antes de mandar). */
async function textoDoPrompt(p: unknown): Promise<string> {
  if (typeof p === "string") return p;
  for await (const m of p as AsyncIterable<{ message: { content: string } }>) return m.message.content;
  return "";
}

/** Um `query` falso: grava o que recebeu e devolve as mensagens (ou um roteiro que chama o canUseTool). */
function falso(roteiro: (o: Options) => AsyncGenerator<SDKMessage>) {
  const chamadas: Array<{ prompt: unknown; options: Options }> = [];
  const query: FuncaoQuery = ({ prompt, options }) => {
    chamadas.push({ prompt, options: options! });
    return roteiro(options!);
  };
  return { query, chamadas };
}

async function coletar(it: AsyncIterable<EventoDoMotor>) {
  const ev: EventoDoMotor[] = [];
  for await (const e of it) ev.push(e);
  return ev;
}

describe("motor-claude: MotorClaude.executar com o query injetado", () => {
  it("monta as opções do query() como a §6.2", async () => {
    const { query, chamadas } = falso(async function* () {
      yield* fixture("planejar-semana");
    });
    const motor = new MotorClaude({ ctx: { config, servicos: new Map(), versao: "0.1.0" }, query, arquivoDeEstado: null });
    await coletar(motor.executar(execucao({ tela: "Início › Hoje", contexto: ["agenda/semana-48.md"], anexos: ["entrada/anexos/2026-11-28/foto.jpg"], esforco: "high" }), new AbortController().signal, servicos()));
    const { prompt, options: o } = chamadas[0]!;
    expect(await textoDoPrompt(prompt)).toBe("/planejar-semana");
    expect(o.cwd).toBe(config.pastaDoCofre);
    expect(o.permissionMode).toBe("default");
    expect(o.model).toBe("sonnet");
    expect(o.effort).toBe("high");
    expect(o.includePartialMessages).toBe(true);
    // sem teto nem limite de turnos (12/12): o SDK roda até o fim
    expect(o).not.toHaveProperty("maxBudgetUsd");
    expect(o).not.toHaveProperty("maxTurns");
    expect(o.resume).toBeUndefined();
    expect(o.settingSources).toBeUndefined(); // o padrão carrega user, project e local
    expect(o.abortController).toBeInstanceOf(AbortController);
    expect(o.env).toMatchObject({ LIFEOS_EXECUCAO: "x7", PATH: process.env.PATH });
    expect(o.allowedTools).toEqual(["Read", "mcp__claude_ai_Google_Calendar__list_events"]);
    expect(o.allowedTools).not.toContain("mcp__claude_ai_Gmail__send_message");
    expect(o.disallowedTools).toEqual(expect.arrayContaining(["mcp__claude_ai_Google_Calendar__delete_event", "Read(./.env*)", `Read(/${config.pastaDeConfig}/**)`]));
    // o terminal fica no contexto (apps de projeto): quem decide é o gancho
    for (const t of ["Bash", "BashOutput", "KillShell"]) expect(o.disallowedTools).not.toContain(t);
    expect(o.systemPrompt).toEqual({ type: "preset", preset: "claude_code", append: expect.stringContaining(REGRAS_DO_LIFEOS) });
    const append = (o.systemPrompt as { append: string }).append;
    expect(append).toContain("A pessoa está vendo: Início › Hoje.");
    expect(append).toContain("`agenda/semana-48.md`");
    expect(append).toContain("`entrada/anexos/2026-11-28/foto.jpg`");
    expect(o.mcpServers?.lifeos).toMatchObject({ type: "sdk", name: "lifeos" });
    expect(Object.keys(o.hooks ?? {}).sort()).toEqual(["PostToolUse", "PreToolUse", "Stop"]);
    expect(typeof o.canUseTool).toBe("function");
  });

  function comConectoresConhecidos(motor: MotorClaude) {
    motor.registro.gravarInicio({
      versao: "2.1.332",
      conectores: ["mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Google_Calendar__update_event", "mcp__claude_ai_Google_Calendar__delete_event", "mcp__claude_ai_Gmail__send_message"],
      servidores: [],
      skills: [],
      em: "2026-11-28T10:00:00.000Z",
    });
  }

  it("toda execução tira as ferramentas de apagar dos conectores conhecidos; allowedTools nunca leva Bash nem publicar", async () => {
    const { query, chamadas } = falso(async function* () {
      yield* fixture("subagentes");
    });
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    comConectoresConhecidos(motor);
    const ex = execucao({}, { semFerramentas: ["WebSearch"] });
    ex.colunas.livre.push("Bash", "Bash(git log *)", "mcp__lifeos__publicar_artefato");
    await coletar(motor.executar(ex, new AbortController().signal, servicos()));
    const o = chamadas[0]!.options;
    expect(o.disallowedTools).toEqual(expect.arrayContaining(["mcp__claude_ai_Google_Calendar__delete_event", "WebSearch"]));
    expect(o.disallowedTools).not.toContain("Bash");
    expect(o.disallowedTools).not.toContain("mcp__claude_ai_Gmail__send_message");
    expect(o.allowedTools).toEqual(["Read", "mcp__claude_ai_Google_Calendar__list_events"]);
    expect(o.tools).toBeUndefined();
  });

  it("o lote /aplicar-acoes restringe com opcoes.ferramentas: tools (embutidas) + disallowedTools (MCP fora da lista); apagar só se a lista traz", async () => {
    const { query, chamadas } = falso(async function* () {
      yield* fixture("subagentes");
    });
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    comConectoresConhecidos(motor);
    const ferramentas = ["mcp__claude_ai_Google_Calendar__update_event", "mcp__claude_ai_Google_Calendar__delete_event", "mcp__lifeos__acao_resultado"];
    const ex = execucao({ pedido: '/aplicar-acoes [{"id":"a-1","tipo":"evento_apagar"}]', modelo: "haiku" }, { ferramentas, maxTurnos: 6, teto: 0.05 });
    ex.execucao.fluxo = "/aplicar-acoes";
    ex.colunas.nunca = []; // a coluna Nunca vence até o lote (o lado seguro)
    await coletar(motor.executar(ex, new AbortController().signal, servicos()));
    const o = chamadas[0]!.options;
    expect(o.tools).toEqual([]); // nenhuma embutida
    expect(o.disallowedTools).toEqual(expect.arrayContaining(["mcp__claude_ai_Gmail__send_message", "mcp__claude_ai_Google_Calendar__list_events", "mcp__lifeos__entregar"]));
    expect(o.disallowedTools).not.toContain("mcp__claude_ai_Google_Calendar__delete_event");
    expect(o.disallowedTools).not.toContain("mcp__lifeos__acao_resultado");
    // o lote interno continua com o teto e os turnos dele
    expect(o.maxTurns).toBe(6);
    expect(o.maxBudgetUsd).toBe(0.05);
    expect(o.model).toBe("haiku");
  });

  it("nem rotina nem retomada de chat levam maxBudgetUsd/maxTurns, mesmo com um teto antigo gravado na execução", async () => {
    const { query, chamadas } = falso(async function* () {
      yield* fixture("planejar-semana");
    });
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    const daRotina = execucao({}, undefined, "rotina");
    daRotina.execucao.rotina = "planejar";
    daRotina.execucao.teto = 1; // uma execução de antes de 12/12 relida da fila
    await coletar(motor.executar(daRotina, new AbortController().signal, servicos()));
    await coletar(motor.executar(execucao({ pedido: "e amanhã?", sessao: "s-longa" }), new AbortController().signal, servicos()));
    for (const { options: o } of chamadas) {
      expect(o).not.toHaveProperty("maxBudgetUsd");
      expect(o).not.toHaveProperty("maxTurns");
    }
    expect(chamadas[1]!.options.resume).toBe("s-longa");
  });

  it("rotina: a aprovação no meio do stream vira 'Aguardar você' (o evento aprovacao é da ponte), e segue", async () => {
    const s = servicos(true);
    const { query } = falso(async function* (o) {
      const [init] = fixture("planejar-semana");
      yield init!;
      yield {
        type: "assistant",
        message: { content: [{ type: "tool_use", id: "toolu_m", name: "mcp__claude_ai_Gmail__send_message", input: { subject: "Orçamento" } }] },
        parent_tool_use_id: null,
        uuid: "u1",
        session_id: "sessao-a",
      } as unknown as SDKMessage;
      const r = await o.canUseTool!("mcp__claude_ai_Gmail__send_message", { subject: "Orçamento" }, { signal: o.abortController!.signal, toolUseID: "toolu_m", requestId: "q" });
      expect(r).toEqual({ behavior: "allow", updatedInput: { subject: "Orçamento" } });
      yield { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_m", content: "enviado" }] }, parent_tool_use_id: null, uuid: "u2", session_id: "sessao-a" } as unknown as SDKMessage;
      yield fixture("planejar-semana").find((m) => m.type === "result")!;
    });
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    const ev = await coletar(motor.executar(execucao({}, undefined, "rotina"), new AbortController().signal, s));
    expect(ev.map((e) => e.tipo)).toEqual(["inicio", "etapa_abriu", "etapa_linha", "etapa_abriu", "etapa_fechou", "etapa_fechou", "uso", "fim"]);
    expect(ev[3]).toEqual({ tipo: "etapa_abriu", etapa: { id: "e2", nome: "Aguardar você", deps: ["e1"], aprova: "Gmail · send message: Orçamento" } });
    expect(ev.some((e) => e.tipo === "aprovacao" || e.tipo === "pergunta")).toBe(false);
    expect(s.pedirAprovacao).toHaveBeenCalledOnce();
  });

  it("guarda o acumulado da sessão e, ao retomar, grava só a diferença; o contexto vai no texto do pedido", async () => {
    const arquivo = join(config.pastaDeDados, "motor-claude.json");
    const primeira = falso(async function* () {
      yield* fixture("planejar-semana");
    });
    await coletar(new MotorClaude({ ctx: { config, servicos: new Map() }, query: primeira.query, arquivoDeEstado: arquivo }).executar(execucao(), new AbortController().signal, servicos()));

    const resultado = fixture("planejar-semana").find((m) => m.type === "result") as Record<string, unknown>;
    const segunda = falso(async function* () {
      yield fixture("planejar-semana")[0]!;
      yield { ...resultado, total_cost_usd: 0.1, modelUsage: { "claude-sonnet-5": { inputTokens: 2000, outputTokens: 1000, cacheReadInputTokens: 9000, cacheCreationInputTokens: 300 } } } as unknown as SDKMessage;
    });
    // um motor novo lê o acumulado do arquivo (sobrevive ao reinício da ponte)
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query: segunda.query, arquivoDeEstado: arquivo });
    const ev = await coletar(motor.executar(execucao({ pedido: "e na terça?", sessao: "sessao-a", tela: "Agenda › Semana" }), new AbortController().signal, servicos()));
    expect(segunda.chamadas[0]!.options.resume).toBe("sessao-a");
    expect(await textoDoPrompt(segunda.chamadas[0]!.prompt)).toBe("e na terça?\n\n---\nA pessoa está vendo: Agenda › Semana.");
    const uso = ev.find((e) => e.tipo === "uso") as Extract<EventoDoMotor, { tipo: "uso" }>;
    expect(uso.custo).toBeCloseTo(0.0579, 6);
    expect(uso.tokens).toBe(12300 - 11300);
    expect((ev.find((e) => e.tipo === "fim") as { custo: number }).custo).toBeCloseTo(0.0579, 6);
    // o init ficou guardado para Configurações → Conectores
    expect(motor.registro.inicio()).toMatchObject({ versao: "2.1.332", conectores: expect.arrayContaining(["mcp__claude_ai_Gmail__search_threads"]) });
  });

  it("cancelar pelo sinal aborta o query e termina com fim cancelado", async () => {
    const sinal = new AbortController();
    const { query } = falso(async function* (o) {
      yield fixture("planejar-semana")[0]!;
      yield fixture("planejar-semana")[3]!; // um Read aberto
      sinal.abort();
      await new Promise((r) => setTimeout(r, 5));
      if (o.abortController!.signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
    });
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    const ev = await coletar(motor.executar(execucao(), sinal.signal, servicos()));
    expect(ev.slice(-2)).toEqual([
      { tipo: "etapa_fechou", etapa: "e1", estado: "erro" },
      { tipo: "fim", ok: false, subtipo: "cancelado", sessao: "sessao-a" },
    ]);
  });

  it("o SDK lança depois de um result de erro: sai um fim só, o do result", async () => {
    const { query } = falso(async function* () {
      yield* fixture("retomada-com-limite");
      throw new Error("Claude Code process exited with code 1");
    });
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    const ev = await coletar(motor.executar(execucao(), new AbortController().signal, servicos()));
    const fins = ev.filter((e) => e.tipo === "fim");
    expect(fins).toHaveLength(1);
    expect(fins[0]).toMatchObject({ subtipo: "error_max_budget_usd" });
    expect(ev.some((e) => e.tipo === "erro")).toBe(false);
  });

  it("um erro do processo sem result vira erro + fim", async () => {
    const { query } = falso(async function* () {
      yield fixture("planejar-semana")[0]!;
      throw new Error("spawn falhou");
    });
    const ev = await coletar(new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null }).executar(execucao(), new AbortController().signal, servicos()));
    expect(ev.slice(-2)).toEqual([
      { tipo: "erro", mensagem: "O Claude parou com um erro: spawn falhou" },
      { tipo: "fim", ok: false, subtipo: "erro", sessao: "sessao-a" },
    ]);
  });

  it("nos testes, sem query injetado e sem LIFEOS_TESTE_REAL, não chama o Claude de verdade", async () => {
    const ev = await coletar(new MotorClaude({ ctx: { config, servicos: new Map() }, arquivoDeEstado: null }).executar(execucao(), new AbortController().signal, servicos()));
    expect(ev).toEqual([
      { tipo: "erro", mensagem: expect.stringContaining("LIFEOS_TESTE_REAL=1") },
      { tipo: "fim", ok: false, subtipo: "erro" },
    ]);
  });

  it("comando equivalente", () => {
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, arquivoDeEstado: null });
    expect(motor.comandoEquivalente(execucao({ pedido: "o que tem hoje? é 'urgente'", sessao: "s-1", esforco: "low" }))).toBe(
      `claude -p 'o que tem hoje? é '\\''urgente'\\''' --model sonnet --effort low --resume s-1`,
    );
    // só um lote interno mostra o teto e os turnos dele
    expect(motor.comandoEquivalente(execucao({ pedido: "/aplicar-acoes []", modelo: "haiku" }, { teto: 0.05, maxTurnos: 6 }))).toBe(
      "claude -p '/aplicar-acoes []' --model haiku --max-budget-usd 0.05 --max-turns 6",
    );
  });
});

describe("motor-claude: GET /api/motor", () => {
  it("registra motor:claude e mostra versão, login (só o método) e conectores descobertos", async () => {
    const token = "t".repeat(64);
    const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token, registrar: false });
    const motor = ctx.servicos.get("motor:claude") as MotorClaude;
    expect(motor).toBeInstanceOf(MotorClaude);
    const exec = vi.fn(async (_cmd: string, args: string[]) =>
      args[0] === "--version" ? { stdout: "2.1.332 (Claude Code)\n", stderr: "" } : { stdout: JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "nao-mostrar@example.com" }), stderr: "" },
    );
    (motor as unknown as { exec: typeof exec }).exec = exec;
    motor.registro.gravarInicio({
      versao: "2.1.330",
      conectores: ["mcp__claude_ai_Gmail__search_threads"],
      servidores: [{ name: "claude.ai Gmail", status: "connected" }],
      skills: ["diario"],
      em: "2026-11-28T10:00:00.000Z",
    });
    const r = await app.inject({ method: "GET", url: "/api/motor", headers: { host: "127.0.0.1:9381", "x-lifeos-token": token } });
    expect(r.statusCode).toBe(200);
    const corpo = r.json();
    expect(corpo).toEqual({
      motor: "simulado",
      claude: {
        versao: "2.1.332",
        login: { presente: true, metodo: "claude.ai" },
        conectores: [{ servidor: "claude_ai_Gmail", nome: "Gmail", ferramentas: ["mcp__claude_ai_Gmail__search_threads"], estado: "connected" }],
        servidores: [{ name: "claude.ai Gmail", status: "connected" }],
        skills: ["diario"],
        ultimoInicio: "2026-11-28T10:00:00.000Z",
      },
    });
    expect(r.body).not.toContain("example.com");
    await app.close();
  });

  it("sem login: auth status sai com 1 e o estado diz login ausente", async () => {
    const token = "t".repeat(64);
    const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token, registrar: false });
    const motor = ctx.servicos.get("motor:claude") as MotorClaude;
    (motor as unknown as { exec: unknown }).exec = vi.fn(async (_c: string, args: string[]) => {
      if (args[0] === "--version") return { stdout: "2.1.332 (Claude Code)", stderr: "" };
      throw Object.assign(new Error("exit 1"), { stdout: JSON.stringify({ loggedIn: false, authMethod: "none" }) });
    });
    const r = await app.inject({ method: "GET", url: "/api/motor", headers: { host: "127.0.0.1:9381", "x-lifeos-token": token } });
    expect(r.json().claude.login).toEqual({ presente: false, metodo: "none" });
    expect(r.json().claude.conectores).toEqual([]);
    await app.close();
  });
});

describe("motor-claude: conectores:descobertos", () => {
  it("guarda as tools do último init na meta do SQLite e sobrevive ao reinício da ponte", async () => {
    const token = "t".repeat(64);
    const arquivo = join(config.pastaDeDados, "lifeos.db");
    const a = await criarServidor({ config, db: abrirBanco(arquivo), token, registrar: false });
    const { query } = falso(async function* () {
      yield* fixture("planejar-semana");
    });
    const motorA = a.ctx.servicos.get("motor:claude") as MotorClaude;
    (motorA as unknown as { o: { query: FuncaoQuery } }).o.query = query;
    expect((a.ctx.servicos.get("conectores:descobertos") as { atualizadoEm: number | null }).atualizadoEm).toBeNull();
    await coletar(motorA.executar(execucao(), new AbortController().signal, servicos()));
    await a.app.close();

    const b = await criarServidor({ config, db: abrirBanco(arquivo), token, registrar: false });
    const s = b.ctx.servicos.get("conectores:descobertos") as { ferramentas(): string[]; atualizadoEm: number | null };
    expect(s.ferramentas()).toEqual(expect.arrayContaining(["Read", "mcp__lifeos__entregar", "mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Gmail__search_threads"]));
    expect(typeof s.atualizadoEm).toBe("number");
    await b.app.close();
  });

  it("atualizar() relê os conectores por mcpServerStatus(), sem mandar mensagem ao modelo", async () => {
    let mensagens = 0;
    const abortou: boolean[] = [];
    const query: FuncaoQuery = ({ prompt, options }) => {
      void (async () => {
        for await (const _ of prompt as AsyncIterable<unknown>) mensagens++;
      })();
      let chamadas = 0;
      const it = (async function* () {})();
      return Object.assign(it, {
        mcpServerStatus: async () => {
          chamadas++;
          abortou.push(options!.abortController!.signal.aborted);
          return [
            { name: "lifeos", status: "connected", tools: [{ name: "entregar" }] },
            { name: "claude.ai Gmail", status: chamadas < 2 ? "pending" : "connected", tools: chamadas < 2 ? [] : [{ name: "search_threads" }, { name: "send_message" }] },
            { name: "claude.ai Slack", status: "needs-auth" },
          ];
        },
      });
    };
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    const r = await motor.conectoresDescobertos().atualizar();
    expect(r.ferramentas).toEqual(["mcp__lifeos__entregar", "mcp__claude_ai_Gmail__search_threads", "mcp__claude_ai_Gmail__send_message"]);
    expect(motor.conectoresDescobertos().ferramentas()).toEqual(expect.arrayContaining(["mcp__claude_ai_Gmail__send_message"]));
    expect(motor.registro.inicio()!.servidores).toContainEqual({ name: "claude.ai Slack", status: "needs-auth" });
    expect(mensagens).toBe(0);
    expect(abortou.every((x) => !x)).toBe(true);
  });

  it("com motor=claude na fila de execuções e sem LIFEOS_TESTE_REAL, a execução falha com motivo claro e sem chamar o Claude", async () => {
    const token = "t".repeat(64);
    const c = { ...config, porta: 9383, motor: "claude" as const };
    const { app, ctx } = await criarServidor({ config: c, db: abrirBanco(":memory:"), token, registrar: false });
    await app.ready();
    const execs = ctx.servicos.get("execucoes") as { abrir(p: unknown): { id: string }; esperar(id: string): Promise<{ estado: string; erro?: string | null }> };
    const ex = execs.abrir({ pedido: "oi", modelo: "haiku", contexto: [], anexos: [], origem: "voce" });
    const fim = await execs.esperar(ex.id);
    expect(fim.estado).toBe("erro");
    expect(fim.erro).toContain("LIFEOS_TESTE_REAL=1");
    await app.close();
  });
});
