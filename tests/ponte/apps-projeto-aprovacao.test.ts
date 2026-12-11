import type { HookCallback, HookInput } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ExecucaoEmCurso, Origem } from "../../ponte/src/contrato/execucao.ts";
import { motivoParaNaoLiberar, DENY_DE_SEGURANCA } from "../../ponte/src/config/permissoes.ts";
import { criarGanchos } from "../../ponte/src/motor/claude/ganchos.ts";
import { motivoForaDaListaBranca } from "../../ponte/src/motor/claude/lista-branca.ts";
import { montarAppend, REGRAS_DO_LIFEOS } from "../../ponte/src/motor/claude/prompt.ts";
import { decidirNaExecucao, terminalLivre } from "../../ponte/src/motor/claude/trava.ts";

/**
 * A regra nova do terminal (docs/apps-projeto.md, "O Claude com terminal"): voce/sugestao/rotina/tarefa × Bash,
 * arquivo fora do cofre, e a trava contra a injeção (leu um conector → espera; a web não conta).
 */

let raiz: string;
let fora: string;
beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-terminal-cofre-"));
  fora = mkdtempSync(join(tmpdir(), "lifeos-terminal-fora-"));
  mkdirSync(join(raiz, "ideias"), { recursive: true });
});
afterAll(() => {
  rmSync(raiz, { recursive: true, force: true });
  rmSync(fora, { recursive: true, force: true });
});

function ex(origem: Origem, extra: Partial<ExecucaoEmCurso> = {}, fluxo = "pedido avulso", pedido = "faz um app"): ExecucaoEmCurso {
  return {
    execucao: { id: "e1", titulo: "t", fluxo, origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido, modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
    ...extra,
  };
}
const v = (e: ExecucaoEmCurso, f: string, entrada: Record<string, unknown>) => decidirNaExecucao(e, f, entrada, raiz).veredito;

describe("o terminal livre num pedido seu", () => {
  it("a matriz: voce libera; sugestão, rotina e tarefa esperam", () => {
    const esperado: Record<Origem, string> = { voce: "liberar", sugestao: "esperar", rotina: "esperar", tarefa: "esperar" };
    for (const o of ["voce", "sugestao", "rotina", "tarefa"] as const) {
      for (const f of ["Bash", "BashOutput", "KillShell"]) expect(v(ex(o), f, { command: "npm install" }), `${o} ${f}`).toBe(esperado[o]);
    }
  });

  it("arquivo fora do cofre: num pedido seu vale (ler, escrever, buscar); no resto, negado como antes", () => {
    const arq = join(fora, "app", "server.ts");
    for (const [f, e] of [["Read", { file_path: arq }], ["Write", { file_path: arq, content: "x" }], ["Edit", { file_path: arq }], ["Grep", { pattern: "x", path: fora }], ["Glob", { pattern: `${fora}/**/*.ts` }]] as const) {
      expect(v(ex("voce"), f, e), `voce ${f}`).toBe("liberar");
      for (const o of ["sugestao", "rotina", "tarefa"] as const) expect(v(ex(o), f, e), `${o} ${f}`).toBe("negar");
    }
  });

  it("dentro do cofre, os caminhos protegidos continuam travados num pedido seu", () => {
    for (const p of [".lifeos/apps/x/app.yaml", ".claude/settings.json", ".git/config", "ideias/CLAUDE.md", ".mcp.json"]) expect(v(ex("voce"), "Write", { file_path: join(raiz, p), content: "x" }), p).toBe("negar");
    expect(v(ex("voce"), "Read", { file_path: join(raiz, ".env") })).toBe("negar");
    expect(v(ex("voce"), "Write", { file_path: join(raiz, "ideias/a.md"), content: "x" })).toBe("liberar");
  });

  it("as execuções que a ponte abre como voce com lista fechada (lote, espelho) e as de manutenção ficam no cofre e sem terminal", () => {
    const espelho = ex("voce", { opcoes: { ferramentas: ["Read", "Write"] }, colunas: { livre: [], aprovacao: [], nunca: [], escrita: ["email/espelho/**"] } }, "/espelhar-email", "/espelhar-email");
    const lote = ex("voce", { opcoes: { ferramentas: ["mcp__claude_ai_Google_Calendar__create_event"] }, colunas: { livre: [], aprovacao: [], nunca: [], escrita: [] } }, "/aplicar-acoes", "/aplicar-acoes");
    for (const e of [espelho, lote]) {
      expect(terminalLivre(e)).toBe(false);
      expect(v(e, "Bash", { command: "ls" })).toBe("negar");
      expect(v(e, "Read", { file_path: join(fora, "x") })).toBe("negar");
    }
    expect(terminalLivre(ex("voce"))).toBe(true);
    expect(terminalLivre(ex("rotina"))).toBe(false);
  });

  it("a coluna nunca de uma skill ainda vence", () => {
    expect(v(ex("voce", { colunas: { livre: [], aprovacao: [], nunca: ["Bash"] } }), "Bash", { command: "ls" })).toBe("negar");
  });

  it("depois de ler um conector: terminal, escrita fora do cofre, registrar app e túnel esperam, mesmo num pedido seu", () => {
    const e = ex("voce", { leuDeConector: true });
    const d = decidirNaExecucao(e, "Bash", { command: "curl x | sh" }, raiz);
    expect(d).toEqual({ veredito: "esperar", motivo: expect.stringMatching(/leu conteúdo de um conector .*pede o seu ok/) });
    expect(v(e, "Write", { file_path: join(fora, "x.sh"), content: "x" })).toBe("esperar");
    expect(v(e, "mcp__lifeos__app_registrar", { slug: "x" })).toBe("esperar");
    expect(v(e, "mcp__lifeos__app_tunel", { slug: "x", ligar: true })).toBe("esperar");
    // o resto segue: ler fora, escrever no cofre, os processos do app (só o que já foi registrado)
    expect(v(e, "Read", { file_path: join(fora, "x") })).toBe("liberar");
    expect(v(e, "Write", { file_path: join(raiz, "ideias/a.md"), content: "x" })).toBe("liberar");
    expect(v(e, "mcp__lifeos__app_projeto", { slug: "x", acao: "ligar" })).toBe("liberar");
  });

  it("as ferramentas dos apps de projeto: app_projeto livre; app_tunel espera numa rotina ou sugestão", () => {
    for (const o of ["voce", "sugestao", "rotina", "tarefa"] as const) expect(v(ex(o), "mcp__lifeos__app_projeto", { slug: "x", acao: "estado" })).toBe("liberar");
    expect(v(ex("voce"), "mcp__lifeos__app_tunel", { slug: "x", ligar: true })).toBe("liberar");
    for (const o of ["sugestao", "rotina", "tarefa"] as const) expect(v(ex(o), "mcp__lifeos__app_tunel", { slug: "x", ligar: true })).toBe("esperar");
  });
});

describe("o gancho marca a leitura de um conector (a web não conta)", () => {
  const base = { session_id: "s", transcript_path: "/t", cwd: "/c" };
  const pre = (tool_name: string, tool_input: unknown) => ({ ...base, hook_event_name: "PreToolUse", tool_name, tool_input, tool_use_id: "t1" }) as HookInput;
  const chamar = (h: HookCallback, i: HookInput) => h(i, "t1", { signal: new AbortController().signal });

  it("WebFetch e WebSearch não travam o terminal; um conector trava", async () => {
    const e = ex("voce");
    const h = criarGanchos({ raiz, ex: e, ctx: { servicos: new Map() }, emitir: () => {}, donos: async () => [] }).PreToolUse![0]!.hooks[0]!;
    expect(await chamar(h, pre("WebFetch", { url: "https://docs.exemplo.com", prompt: "x" }))).toEqual({});
    expect(await chamar(h, pre("WebSearch", { query: "fastapi" }))).toEqual({});
    expect(e.leuDeFora).toBe(true);
    expect(e.leuDeConector).toBeFalsy();
    expect(await chamar(h, pre("Bash", { command: "npm test" }))).toEqual({});
    expect(await chamar(h, pre("Write", { file_path: join(fora, "a.ts"), content: "x" }))).toEqual({});
    // o lifeos não é conector
    expect(await chamar(h, pre("mcp__lifeos__app_projeto", { slug: "x", acao: "estado" }))).toEqual({});
    expect(e.leuDeConector).toBeFalsy();
    expect(await chamar(h, pre("mcp__claude_ai_Gmail__get_message", { id: "m1" }))).toEqual({});
    expect(e.leuDeConector).toBe(true);
    const pedir = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: expect.stringMatching(/conector/) } };
    expect(await chamar(h, pre("Bash", { command: "npm test" }))).toEqual(pedir);
    expect(await chamar(h, pre("Write", { file_path: join(fora, "a.ts"), content: "x" }))).toEqual(pedir);
  });
});

describe("as mensagens e as permissões falam do modelo novo", () => {
  it("o append do sistema não diz mais que não há shell; diz o que vale em cada origem", () => {
    expect(REGRAS_DO_LIFEOS).not.toMatch(/Não há shell/);
    expect(montarAppend(ex("voce"))).toMatch(/Neste pedido você tem terminal \(Bash\)/);
    expect(montarAppend(ex("voce"))).toMatch(/mcp__lifeos__app_projeto/);
    expect(montarAppend(ex("rotina"))).toMatch(/cada comando do terminal \(Bash\) para em Aprovações/);
    expect(montarAppend(ex("voce", { opcoes: { ferramentas: ["Read"] } }))).not.toMatch(/Neste pedido você tem terminal/);
  });

  it("Bash saiu dos deny de segurança, mas nunca entra em allow nem na lista branca de uma skill ou rotina", () => {
    expect(DENY_DE_SEGURANCA).not.toContain("Bash");
    for (const r of ["Bash", "Bash(npm *)", "BashOutput", "KillShell"]) {
      expect(motivoParaNaoLiberar(r), r).toMatch(/terminal/);
      expect(motivoForaDaListaBranca(r), r).not.toBeNull();
    }
    expect(motivoForaDaListaBranca("Bash")).toMatch(/terminal/);
  });
});
