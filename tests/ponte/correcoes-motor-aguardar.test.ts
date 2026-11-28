import type { HookInput, Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { esperarQue, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/**
 * Achado 9: a aprovação gerava duas etapas "Aguardar você" (o motor emitia `aprovacao` e a ponte também). Só a ponte
 * emite `aprovacao` (e `pergunta`); o motor não.
 */

const AQUI = dirname(fileURLToPath(import.meta.url));
const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];
const GMAIL = "mcp__claude_ai_Gmail__send_message";

/** Um query que faz o que o Claude Code faz com uma chamada: o gancho PreToolUse e, se ele não decidir, o canUseTool. */
function umaChamada(nome: string, entrada: Record<string, unknown>): FuncaoQuery {
  return ({ options }) =>
    (async function* () {
      const o = options as Options;
      yield fixture("planejar-semana")[0]!;
      yield { type: "assistant", message: { content: [{ type: "tool_use", id: "toolu_x", name: nome, input: entrada }] }, parent_tool_use_id: null, uuid: "u1", session_id: "sessao-a" } as unknown as SDKMessage;
      const pre = { session_id: "s", transcript_path: "/t", cwd: "/c", hook_event_name: "PreToolUse", tool_name: nome, tool_input: entrada, tool_use_id: "toolu_x" } as HookInput;
      let decidido = false;
      for (const m of o.hooks?.PreToolUse ?? [])
        for (const h of m.hooks) {
          const r = (await h(pre, "toolu_x", { signal: o.abortController!.signal })) as { hookSpecificOutput?: { permissionDecision?: string } };
          if (r.hookSpecificOutput?.permissionDecision === "allow" || r.hookSpecificOutput?.permissionDecision === "deny") decidido = true;
        }
      if (!decidido) await o.canUseTool!(nome, entrada, { signal: o.abortController!.signal, toolUseID: "toolu_x", requestId: "q" });
      yield { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_x", content: "ok" }] }, parent_tool_use_id: null, uuid: "u2", session_id: "sessao-a" } as unknown as SDKMessage;
      yield fixture("planejar-semana").find((m) => m.type === "result")!;
    })();
}

let p: Ponte;
beforeEach(async () => {
  p = await ponteDeTeste({ porta: 7780 });
});
afterEach(() => p.fechar());

const aguardar = (id: string) => p.execucoes.obter(id)!.etapas.filter((e) => e.nome === "Aguardar você");

describe("correções do motor (9): uma etapa \"Aguardar você\" por espera", () => {
  it("aprovação numa rotina: uma etapa só, e ela fecha com a decisão", async () => {
    p.ctx.servicos.set("motor:simulado", new MotorClaude({ ctx: p.ctx, query: umaChamada(GMAIL, { subject: "Orçamento" }), arquivoDeEstado: null }));
    const ex = p.execucoes.abrir(
      { pedido: "/triagem-email", modelo: "haiku", origem: "rotina", contexto: [], anexos: [] },
      { colunas: { livre: ["Read"], aprovacao: [GMAIL], nunca: [] } },
    );
    await p.ate(ex.id, "aguardando");
    await esperarQue(() => p.execucoes.eventosDe(ex.id).some((r) => r.tipo === "etapa_abriu" && r.etapa.nome === "Aguardar você"), 2000, "a etapa do motor").catch(() => {});
    expect(aguardar(ex.id)).toHaveLength(1);
    expect(p.execucoes.eventosDe(ex.id).filter((r) => r.tipo === "aprovacao")).toHaveLength(1);
    await p.api("POST", `/api/aprovacoes/${ex.id}`, { decisao: "aprovar" });
    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("feito");
    expect(aguardar(ex.id)).toHaveLength(1);
    expect(aguardar(ex.id)[0]!.estado).toBe("feito");
  });

  it("pergunta no chat: uma etapa só, e a resposta com o id da pergunta da execução chega", async () => {
    const questions = [{ question: "Qual formato?", header: "Formato", options: [{ label: "Resumo", description: "" }], multiSelect: false }];
    p.ctx.servicos.set("motor:simulado", new MotorClaude({ ctx: p.ctx, query: umaChamada("AskUserQuestion", { questions }), arquivoDeEstado: null }));
    const ex = await p.pedir("/planejar-semana");
    await esperarQue(() => !!p.execucoes.obter(ex.id)?.pergunta);
    await new Promise((r) => setTimeout(r, 20)); // o que o motor ainda tinha na fila dele
    expect(aguardar(ex.id)).toHaveLength(1);
    expect(p.execucoes.eventosDe(ex.id).filter((r) => r.tipo === "pergunta")).toHaveLength(1);
    const r = await p.api("POST", `/api/execucoes/${ex.id}/responder`, { pergunta: p.execucoes.obter(ex.id)!.pergunta!.id, respostas: { answers: { "Qual formato?": "Resumo" } } });
    expect(r.status).toBe(200);
    expect((await p.execucoes.esperar(ex.id)).estado).toBe("feito");
    expect(aguardar(ex.id)).toHaveLength(1);
  });
});
