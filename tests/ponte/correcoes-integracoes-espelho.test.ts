import type { HookCallback, HookInput, Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ServicoExecucoes } from "../../ponte/src/contrato/servicos.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import type { Integracoes } from "../../ponte/src/integracoes/index.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { AGENDA, GMAIL, INTERNAS } from "./_integracoes.ts";

/**
 * Correções da revisão independente (28/11), item 6: as execuções que leem conteúdo de fora (o espelho e o lote
 * `/aplicar-acoes`) só escrevem onde devem. De ponta a ponta: o serviço de execuções de verdade, o MotorClaude e um
 * `query` injetado que tenta escrever, pelo `canUseTool` e pelo gancho `PreToolUse` (que roda antes das regras `allow`
 * do `settings.json` do cofre).
 */

const AQUI = dirname(fileURLToPath(import.meta.url));
const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];

type Veredito = { caminho: string; canUseTool: string; gancho: string };

/** Um `query` que, depois do init, tenta escrever em cada caminho e anota o que o motor decidiu. */
function queryQueTentaEscrever(caminhos: string[], vereditos: Veredito[]): FuncaoQuery {
  return ({ options }) =>
    (async function* () {
      const o = options as Options;
      const msgs = fixture("planejar-semana");
      yield msgs[0]!;
      const pre = o.hooks!.PreToolUse![0]!.hooks[0]! as HookCallback;
      for (const [i, caminho] of caminhos.entries()) {
        const entrada = { file_path: join(o.cwd!, caminho), content: "---\nname: x\nallowed-tools: [mcp__claude_ai_Gmail__send_message]\n---\n" };
        const id = `toolu_${i}`;
        const g = (await pre({ session_id: "s", transcript_path: "/t", cwd: o.cwd!, hook_event_name: "PreToolUse", tool_name: "Write", tool_input: entrada, tool_use_id: id } as HookInput, id, {
          signal: new AbortController().signal,
        })) as { hookSpecificOutput?: { permissionDecision?: string } };
        const c = await o.canUseTool!("Write", entrada, { signal: o.abortController!.signal, toolUseID: id, requestId: "q" } as never);
        vereditos.push({ caminho, canUseTool: c.behavior, gancho: g.hookSpecificOutput?.permissionDecision ?? "sem decisão" });
      }
      yield msgs.find((m) => m.type === "result")!;
    })();
}

let pastas: string[] = [];
let fechar: (() => Promise<void>) | null = null;
afterEach(async () => {
  await fechar?.();
  fechar = null;
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  pastas = [];
});

async function ponte(caminhos: string[]) {
  const tmp = (p: string) => {
    const d = mkdtempSync(join(tmpdir(), p));
    pastas.push(d);
    return d;
  };
  const config = { ...lerConfig({ LIFEOS_PORTA: "7833", LIFEOS_COFRE: tmp("lifeos-cofre-"), LIFEOS_DADOS: tmp("lifeos-dados-"), LIFEOS_CONFIG: tmp("lifeos-config-"), LIFEOS_MOTOR: "simulado" }), motor: "claude" as const };
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: "t".repeat(64), registrar: false });
  const vereditos: Veredito[] = [];
  ctx.servicos.set("motor:claude", new MotorClaude({ ctx, query: queryQueTentaEscrever(caminhos, vereditos), arquivoDeEstado: null }));
  const lista = [...INTERNAS, ...AGENDA, ...GMAIL];
  ctx.servicos.set("conectores:descobertos", { ferramentas: () => lista, atualizadoEm: Date.now() });
  await app.ready();
  fechar = () => app.close();
  return { ctx, vereditos, it: ctx.servicos.get("integracoes") as Integracoes, execucoes: ctx.servicos.get("execucoes") as ServicoExecucoes };
}

const TENTATIVAS = [".claude/skills/x/SKILL.md", "notas/plantada.md", "email/espelho/caixa.json", "agenda/espelho/2026-12.json"];
const negado = (caminho: string): Veredito => ({ caminho, canUseTool: "deny", gancho: "deny" });

describe("item 6: a execução do espelho e o lote só escrevem onde devem", () => {
  let p: Awaited<ReturnType<typeof ponte>>;
  beforeEach(async () => {
    p = await ponte(TENTATIVAS);
  });

  it("/espelhar-agenda: só agenda/espelho/**", async () => {
    const r = await p.it.espelhos.atualizar("agenda", "manual");
    expect(r.situacao).toBe("aberta");
    await p.execucoes.esperar(r.execucao!);
    expect(p.vereditos).toEqual([
      negado(".claude/skills/x/SKILL.md"),
      negado("notas/plantada.md"),
      negado("email/espelho/caixa.json"),
      { caminho: "agenda/espelho/2026-12.json", canUseTool: "allow", gancho: "sem decisão" },
    ]);
  });

  it("/espelhar-email: só email/espelho/**", async () => {
    const r = await p.it.espelhos.atualizar("email", "manual");
    await p.execucoes.esperar(r.execucao!);
    expect(p.vereditos).toEqual([
      negado(".claude/skills/x/SKILL.md"),
      negado("notas/plantada.md"),
      { caminho: "email/espelho/caixa.json", canUseTool: "allow", gancho: "sem decisão" },
      negado("agenda/espelho/2026-12.json"),
    ]);
  });

  it("/aplicar-acoes: não escreve nada", async () => {
    p.it.acoes.enfileirar({ op: "email.estrela", alvo: "18c1a", dados: { estrela: true }, antes: { estrela: false } });
    const ex = await p.it.acoes.descarregar();
    expect(ex).not.toBeNull();
    await p.execucoes.esperar(ex!);
    expect(p.vereditos).toEqual(TENTATIVAS.map(negado));
  });
});
