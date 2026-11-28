import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { EventoDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { conectoresDescobertos, TradutorDoStream } from "../../ponte/src/motor/claude/etapas.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];

function traduzir(msgs: SDKMessage[], t = new TradutorDoStream()): EventoDoMotor[] {
  return msgs.flatMap((m) => t.mensagem(m));
}

describe("motor-claude: do stream para as etapas", () => {
  it("um pedido com leituras, conector, escritas e entrega vira a sequência esperada", () => {
    const t = new TradutorDoStream();
    const ev = traduzir(fixture("planejar-semana"), t);
    expect(ev).toEqual([
      { tipo: "inicio", sessao: "sessao-a", skills: ["planejar-semana", "diario", "resumo-do-dia"] },
      { tipo: "texto", delta: "Vou olhar a agenda" },
      { tipo: "etapa_abriu", etapa: { id: "e1", nome: "Ler contexto", deps: [] } },
      { tipo: "etapa_linha", etapa: "e1", linha: "Read agenda/CLAUDE.md" },
      { tipo: "etapa_linha", etapa: "e1", linha: "Grep tarefas" },
      { tipo: "etapa_linha", etapa: "e1", linha: "falhou: Nenhum arquivo" },
      // ToolSearch é bastidor: não vira etapa e não quebra o grupo
      { tipo: "etapa_fechou", etapa: "e1", estado: "feito" },
      { tipo: "etapa_abriu", etapa: { id: "e2", nome: "Google Calendar", deps: ["e1"], conector: "Google Calendar" } },
      { tipo: "etapa_linha", etapa: "e2", linha: "Google Calendar · list events" },
      { tipo: "etapa_fechou", etapa: "e2", estado: "feito" },
      { tipo: "etapa_abriu", etapa: { id: "e3", nome: "Escrever arquivos", deps: ["e2"] } },
      { tipo: "etapa_linha", etapa: "e3", linha: "Write agenda/semana-48.md" },
      { tipo: "etapa_linha", etapa: "e3", linha: "Edit agenda/semana-48.md" },
      { tipo: "etapa_fechou", etapa: "e3", estado: "feito" },
      { tipo: "etapa_abriu", etapa: { id: "e4", nome: "Entregar o resultado", deps: ["e3"], conector: "LifeOS" } },
      { tipo: "etapa_linha", etapa: "e4", linha: "LifeOS · entregar" },
      { tipo: "etapa_fechou", etapa: "e4", estado: "feito" },
      {
        tipo: "uso",
        custo: 0.0421,
        tokens: 11300,
        modelUsage: expect.objectContaining({ "claude-sonnet-5": expect.objectContaining({ inputTokens: 1200 }) }),
      },
      {
        tipo: "fim",
        ok: true,
        texto: "Montei o plano da semana com 3 blocos de foco.",
        subtipo: "success",
        custo: 0.0421,
        sessao: "sessao-a",
        negadas: [],
        resultado: expect.objectContaining({ subtype: "success", is_error: false, total_cost_usd: 0.0421, num_turns: 7, duration_ms: 41200, permission_denials: [] }),
      },
    ]);
    // a notificação de tarefa depois do result não gera nada, e o fim saiu uma vez só
    expect(ev.filter((e) => e.tipo === "fim")).toHaveLength(1);
  });

  it("guarda os conectores do claude.ai descobertos no init", () => {
    const t = new TradutorDoStream();
    traduzir(fixture("planejar-semana"), t);
    expect(t.conectores).toEqual([
      "mcp__claude_ai_Google_Calendar__list_events",
      "mcp__claude_ai_Google_Calendar__create_event",
      "mcp__claude_ai_Gmail__search_threads",
    ]);
    expect(t.versaoDoClaude).toBe("2.1.332");
    expect(conectoresDescobertos(t.conectores, t.servidores)).toEqual([
      { servidor: "claude_ai_Google_Calendar", nome: "Google Calendar", ferramentas: t.conectores.slice(0, 2), estado: "connected" },
      { servidor: "claude_ai_Gmail", nome: "Gmail", ferramentas: [t.conectores[2]], estado: "pending" },
    ]);
  });

  it("subagentes ao mesmo tempo viram ramos paralelos, e a etapa seguinte depende dos dois", () => {
    const ev = traduzir(fixture("subagentes"));
    const abertas = ev.filter((e) => e.tipo === "etapa_abriu").map((e) => (e as Extract<EventoDoMotor, { tipo: "etapa_abriu" }>).etapa);
    expect(abertas).toEqual([
      { id: "e1", nome: "Ler contexto", deps: [] },
      { id: "e2", nome: "Subagente: Preços na loja A", deps: ["e1"] },
      { id: "e3", nome: "Subagente: Preços na loja B", deps: ["e1"] },
      { id: "e4", nome: "Escrever arquivos", deps: ["e2", "e3"] },
    ]);
    // o que o subagente fez vira linha do ramo dele
    expect(ev).toContainEqual({ tipo: "etapa_linha", etapa: "e2", linha: "WebFetch https://loja-a.example/leite" });
    // os ramos fecham na ordem em que os resultados chegam
    const fechadas = ev.filter((e) => e.tipo === "etapa_fechou").map((e) => (e as { etapa: string }).etapa);
    expect(fechadas).toEqual(["e1", "e3", "e2", "e4"]);
    // modelUsage inclui o subagente
    expect(ev.find((e) => e.tipo === "uso")).toMatchObject({ custo: 0.2, tokens: 200 });
  });

  it("subagentes em sequência (um termina antes do outro abrir) não são paralelos", () => {
    const t = new TradutorDoStream();
    const a = (id: string, desc: string) =>
      ({
        type: "assistant",
        message: { content: [{ type: "tool_use", id, name: "Agent", input: { description: desc } }] },
        parent_tool_use_id: null,
        uuid: id,
        session_id: "s",
      }) as unknown as SDKMessage;
    const r = (id: string) =>
      ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] }, parent_tool_use_id: null, uuid: "u" + id, session_id: "s" }) as unknown as SDKMessage;
    const ev = traduzir([a("x1", "um"), r("x1"), a("x2", "dois"), r("x2")], t);
    const abertas = ev.filter((e) => e.tipo === "etapa_abriu").map((e) => (e as Extract<EventoDoMotor, { tipo: "etapa_abriu" }>).etapa.deps);
    expect(abertas).toEqual([[], ["e1"]]);
  });

  it("sessão retomada: grava a diferença do custo acumulado; guarda o rate limit inteiro; result de erro fecha com erro", () => {
    const t = new TradutorDoStream({ custo: 0.12, tokens: 600 });
    const ev = traduzir(fixture("retomada-com-limite"), t);
    expect(ev).toContainEqual({ tipo: "etapa_fechou", etapa: "e1", estado: "erro" });
    const uso = ev.find((e) => e.tipo === "uso") as Extract<EventoDoMotor, { tipo: "uso" }>;
    expect(uso.custo).toBeCloseTo(0.18, 6);
    expect(uso.tokens).toBe(400);
    // o último de cada janela, inteiro (o percentual só aparece quando o dado chega; nunca é inventado do custo)
    expect(uso.limite).toEqual([
      { type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "five_hour", utilization: 0.85, resetsAt: 1795000000 }, uuid: "20000000-0000-4000-8000-000000000004", session_id: "sessao-c" },
      { type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "seven_day", utilization: 0.41, resetsAt: 1795400000 }, uuid: "20000000-0000-4000-8000-000000000003", session_id: "sessao-c" },
    ]);
    const fim = ev.find((e) => e.tipo === "fim") as Extract<EventoDoMotor, { tipo: "fim" }>;
    expect(fim).toMatchObject({ ok: false, subtipo: "error_max_budget_usd", sessao: "sessao-c" });
    expect(fim.custo).toBeCloseTo(0.18, 6);
    expect(fim.texto).toBeUndefined();
    expect(fim.negadas).toEqual([{ tool_name: "Bash", tool_use_id: "toolu_b", tool_input: { command: "rm -rf x" } }]);
    expect(fim.resultado).toMatchObject({ is_error: true, total_cost_usd: 0.3, errors: ["Reached maximum budget"] });
    expect(t.acumulado).toEqual({ custo: 0.3, tokens: 1000 });
  });

  it("sem rate_limit_event, uso não traz limite (o campo fica vazio, sem percentual inventado)", () => {
    const ev = traduzir(fixture("planejar-semana"));
    expect(ev.find((e) => e.tipo === "uso")).not.toHaveProperty("limite");
  });

  it("acha o result pelo type mesmo quando não é a última mensagem, e ignora o que vem depois", () => {
    const msgs = fixture("subagentes");
    const result = msgs.pop()!;
    const depois = fixture("planejar-semana").slice(3, 5); // um Read e um Grep que chegariam depois
    const ev = traduzir([...msgs, result, ...depois]);
    expect(ev.at(-1)).toMatchObject({ tipo: "fim", ok: true });
  });

  it("aprovação: 'Aguardar você' abre depois da etapa da ferramenta e fecha com a decisão", () => {
    const t = new TradutorDoStream();
    const enviar = {
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "toolu_m", name: "mcp__claude_ai_Gmail__send_message", input: { subject: "Orçamento" } }] },
      parent_tool_use_id: null,
      uuid: "u1",
      session_id: "s",
    } as unknown as SDKMessage;
    const ev = [...t.mensagem(enviar), ...t.aprovacaoPedida("toolu_m", "Gmail · send message: Orçamento"), ...t.aprovacaoDecidida("toolu_m", false, "não agora")];
    expect(ev).toEqual([
      { tipo: "etapa_abriu", etapa: { id: "e1", nome: "Gmail", deps: [], conector: "Gmail" } },
      { tipo: "etapa_linha", etapa: "e1", linha: "Gmail · send message" },
      { tipo: "etapa_abriu", etapa: { id: "e2", nome: "Aguardar você", deps: ["e1"], aprova: "Gmail · send message: Orçamento" } },
      { tipo: "etapa_linha", etapa: "e2", linha: "recusado por você: nada foi feito (não agora)" },
      { tipo: "etapa_fechou", etapa: "e2", estado: "erro" },
    ]);
  });

  it("AskUserQuestion é a etapa 'Aguardar você' e fecha com a resposta", () => {
    const t = new TradutorDoStream();
    const ev = traduzir(
      [
        { type: "assistant", message: { content: [{ type: "tool_use", id: "q1", name: "AskUserQuestion", input: { questions: [] } }] }, parent_tool_use_id: null, uuid: "a", session_id: "s" },
        { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "q1", content: "Resumo" }] }, parent_tool_use_id: null, uuid: "b", session_id: "s" },
      ] as unknown as SDKMessage[],
      t,
    );
    expect(ev[0]).toEqual({ tipo: "etapa_abriu", etapa: { id: "e1", nome: "Aguardar você", deps: [] } });
    expect(ev.at(-1)).toEqual({ tipo: "etapa_fechou", etapa: "e1", estado: "feito" });
  });

  it("encerrar sem result (cancelado) fecha o que estava aberto como erro e emite fim uma vez", () => {
    const t = new TradutorDoStream();
    const msgs = fixture("planejar-semana").slice(0, 5);
    traduzir(msgs, t);
    const ev = t.encerrar({ cancelado: true });
    expect(ev).toEqual([
      { tipo: "etapa_fechou", etapa: "e1", estado: "erro" },
      { tipo: "fim", ok: false, subtipo: "cancelado", sessao: "sessao-a" },
    ]);
    expect(t.encerrar({ erro: "x" })).toEqual([]);
  });
});
