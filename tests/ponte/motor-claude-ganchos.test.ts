import type { HookCallback, HookInput } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { criarGanchos, motivoParaRecusar } from "../../ponte/src/motor/claude/ganchos.ts";
import { lerDonos } from "../../ponte/src/motor/claude/manifesto.ts";

let raiz: string;
let fora: string;

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-ganchos-"));
  fora = mkdtempSync(join(tmpdir(), "lifeos-fora-"));
  mkdirSync(join(raiz, ".lifeos/apps/leituras"), { recursive: true });
  writeFileSync(
    join(raiz, ".lifeos/apps/leituras/app.yaml"),
    "nome: Leituras\nslug: leituras\nicone: book\ncategoria: Estudos\ndescricao: Os livros.\npasta: leituras/\nskill: /leituras\ntela:\n  - bloco: tabela-notas\n",
  );
  // manifesto quebrado (bloco fora da biblioteca, sem ícone): mesmo assim protege a pasta
  mkdirSync(join(raiz, ".lifeos/apps/treino"), { recursive: true });
  writeFileSync(join(raiz, ".lifeos/apps/treino/app.yaml"), "nome: Treino\npasta: treino\nskill: treino\ntela:\n  - bloco: grafico-pizza\n");
  mkdirSync(join(raiz, "leituras"), { recursive: true });
  mkdirSync(join(raiz, "ideias"), { recursive: true });
  writeFileSync(join(raiz, "ideias/existente.md"), "---\ntipo: nota\n---\noi\n");
  symlinkSync(fora, join(raiz, "atalho"));
});
afterAll(() => {
  rmSync(raiz, { recursive: true, force: true });
  rmSync(fora, { recursive: true, force: true });
});

describe("motor-claude: o gancho PreToolUse recusa os caminhos proibidos", () => {
  const casos: Array<[string, string, boolean]> = [
    // [caminho, skill da execução, recusa?]
    ["ideias/nova.md", "pedido avulso", false],
    ["/etc/passwd", "pedido avulso", true],
    ["../fora.md", "pedido avulso", true],
    ["ideias/../../fora.md", "pedido avulso", true],
    ["atalho/segredo.md", "pedido avulso", true], // link simbólico para fora
    [".git/config", "pedido avulso", true],
    ["leituras/.git/HEAD", "/leituras", true],
    [".lixeira/2026/nota.md", "pedido avulso", true],
    ["tarefas/trabalho/t-1.md", "/planejar-semana", true],
    ["entregas/2026-11-28-plano.md", "/planejar-semana", true],
    ["leituras/duna.md", "/rascunho", true],
    ["leituras/duna.md", "/leituras", false],
    ["leituras/duna.md", "leituras", false],
    ["Leituras/duna.md", "/rascunho", true], // maiúsculas não escapam
    ["leituras", "/rascunho", true],
    ["leituras-velhas/duna.md", "/rascunho", false], // prefixo não é a pasta
    ["treino/2026-11-28.md", "/diario", true], // manifesto inválido continua protegendo
    ["treino/2026-11-28.md", "/treino", false],
  ];
  for (const [caminho, skill, recusa] of casos) {
    it(`${caminho} por ${skill} → ${recusa ? "recusa" : "deixa"}`, async () => {
      const donos = await lerDonos(raiz);
      const alvo = caminho.startsWith("/") ? caminho : join(raiz, caminho);
      const motivo = motivoParaRecusar(raiz, alvo, skill, donos);
      if (recusa) expect(motivo).toEqual(expect.any(String));
      else expect(motivo).toBeNull();
      // caminho relativo ao cofre vale igual
      if (!caminho.startsWith("/")) expect(motivoParaRecusar(raiz, caminho, skill, donos) === null).toBe(!recusa);
    });
  }

  it("a mensagem de recusa de nota de app aponta a skill dona e o propor", async () => {
    const m = motivoParaRecusar(raiz, "leituras/duna.md", "/rascunho", await lerDonos(raiz));
    expect(m).toContain("/leituras");
    expect(m).toContain("mcp__lifeos__propor");
  });
});

function execucao(fluxo: string): ExecucaoEmCurso {
  return {
    execucao: { id: "x9", titulo: "Planejar", fluxo, origem: "voce", gatilho: "você", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/planejar-semana", modelo: "sonnet", contexto: [], anexos: [], origem: "voce" },
    colunas: { livre: [], aprovacao: [], nunca: [] },
  };
}

const base = { session_id: "s", transcript_path: "/t", cwd: "/c" };
const pre = (tool_name: string, tool_input: unknown, id = "t1") => ({ ...base, hook_event_name: "PreToolUse", tool_name, tool_input, tool_use_id: id }) as HookInput;
const pos = (tool_name: string, tool_input: unknown, id = "t1") => ({ ...base, hook_event_name: "PostToolUse", tool_name, tool_input, tool_response: {}, tool_use_id: id }) as HookInput;
const chamar = (h: HookCallback, i: HookInput) => h(i, "t1", { signal: new AbortController().signal });

describe("motor-claude: os ganchos em options.hooks", () => {
  function montar(fluxo = "pedido avulso", servicos = new Map<string, unknown>()) {
    const eventos: EventoDoMotor[] = [];
    const g = criarGanchos({ raiz, ex: execucao(fluxo), ctx: { servicos }, emitir: (e) => eventos.push(...e) });
    return { g, eventos, pre: g.PreToolUse![0]!.hooks[0]!, pos: g.PostToolUse![0]!.hooks[0]!, stop: g.Stop![0]!.hooks[0]! };
  }

  it("matchers: Pre sem matcher (toda ferramenta), Post em Write|Edit|MultiEdit|NotebookEdit, Stop sem matcher", () => {
    const { g } = montar();
    expect(g.PreToolUse![0]!.matcher).toBeUndefined();
    expect(g.PostToolUse![0]!.matcher).toBe("Write|Edit|MultiEdit|NotebookEdit");
    expect(g.Stop![0]!.matcher).toBeUndefined();
  });

  it("PreToolUse é a segunda camada da trava: fora do cofre e Bash fora de um pedido seu, CLAUDE.md, .lifeos/, apagar", async () => {
    const { pre: h } = montar("/leituras");
    const negado = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: expect.any(String) } };
    // num pedido seu, o terminal e os arquivos fora do cofre valem (apps de projeto, docs/apps-projeto.md)
    expect(await chamar(h, pre("Bash", { command: "ls" }))).toEqual({});
    expect(await chamar(h, pre("Read", { file_path: "/etc/hostname" }))).toEqual({});
    expect(await chamar(h, pre("Read", { file_path: join(raiz, "atalho/segredo.md") }))).toEqual({});
    expect(await chamar(h, pre("Grep", { pattern: "x", path: fora }))).toEqual({});
    // numa rotina, não: fora do cofre é negado e o Bash para em Aprovações
    const deRotina = execucao("/leituras");
    deRotina.execucao.origem = "rotina";
    deRotina.pedido.origem = "rotina";
    const hRotina = criarGanchos({ raiz, ex: deRotina, ctx: { servicos: new Map() }, emitir: () => {} }).PreToolUse![0]!.hooks[0]!;
    expect(await chamar(hRotina, pre("Bash", { command: "ls" }))).toEqual({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: expect.stringMatching(/terminal/) } });
    expect(await chamar(hRotina, pre("Read", { file_path: "/etc/hostname" }))).toEqual(negado);
    expect(await chamar(hRotina, pre("Read", { file_path: join(raiz, "atalho/segredo.md") }))).toEqual(negado);
    expect(await chamar(hRotina, pre("Grep", { pattern: "x", path: fora }))).toEqual(negado);
    // dentro do cofre, os caminhos protegidos continuam travados para qualquer origem
    expect(await chamar(h, pre("Read", { file_path: join(raiz, ".env") }))).toEqual(negado);
    expect(await chamar(h, pre("Edit", { file_path: join(raiz, "leituras/CLAUDE.md") }))).toEqual(negado);
    expect(await chamar(h, pre("Write", { file_path: join(raiz, ".lifeos/apps/leituras/app.yaml") }))).toEqual(negado);
    expect(await chamar(h, pre("Write", { file_path: join(raiz, ".claude/settings.json") }))).toEqual(negado);
    // apagar por conector: num pedido da pessoa para em Aprovações (não tem lixeira; revisão de 30/11); numa rotina, a trava nega
    expect(await chamar(h, pre("mcp__claude_ai_Google_Calendar__delete_event", { eventId: "e" }))).toEqual({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: expect.stringMatching(/lixeira/) },
    });
    const daRotina = execucao("/leituras");
    daRotina.execucao.origem = "rotina";
    daRotina.pedido.origem = "rotina";
    const hr = criarGanchos({ raiz, ex: daRotina, ctx: { servicos: new Map() }, emitir: () => {} }).PreToolUse![0]!.hooks[0]!;
    expect(await chamar(hr, pre("mcp__claude_ai_Google_Calendar__delete_event", { eventId: "e" }))).toEqual(negado);
    // o que pode: ler e escrever dentro do cofre (a skill dona na pasta do app)
    expect(await chamar(h, pre("Read", { file_path: join(raiz, "leituras/duna.md") }))).toEqual({});
    expect(await chamar(h, pre("Grep", { pattern: "x" }))).toEqual({});
    expect(await chamar(h, pre("Write", { file_path: join(raiz, "leituras/duna.md") }))).toEqual({});
    expect(await chamar(h, pre("mcp__claude_ai_Google_Calendar__list_events", {}))).toEqual({});
  });

  it("a resposta guardada em tool-results: vale a sessão do gancho ou a do system/init (uso real, 30/11: negada com a sessão certa)", async () => {
    const { homedir } = await import("node:os");
    const { realpathSync } = await import("node:fs");
    const sessao = "e8ee5dd9-284a-4143-8cf2-df4d86a96fc5";
    const config = process.env.CLAUDE_CONFIG_DIR ?? `${homedir()}/.claude`;
    const arquivo = `${config}/projects/${realpathSync(raiz).replace(/[^a-zA-Z0-9]/g, "-")}/${sessao}/tool-results/r.txt`;
    const g = (doInit?: string) => criarGanchos({ raiz, ex: execucao("/espelhar-agenda"), ctx: { servicos: new Map() }, emitir: () => {}, ...(doInit ? { sessao: () => doInit } : {}) }).PreToolUse![0]!.hooks[0]!;
    const ler = { ...pre("Read", { file_path: arquivo }), session_id: "outra-coisa" } as HookInput;
    expect(await chamar(g(), ler)).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(await chamar(g(sessao), ler)).toEqual({});
    expect(await chamar(g(), { ...ler, session_id: sessao } as HookInput)).toEqual({});
    // outra sessão continua fora
    expect(await chamar(g("00000000-0000-0000-0000-000000000000"), ler)).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    // o canUseTool (decidirNaExecucao) não recebe a sessão: usa a que o motor guardou na execução
    const { decidirNaExecucao } = await import("../../ponte/src/motor/claude/trava.ts");
    const ex = execucao("/espelhar-agenda");
    expect(decidirNaExecucao(ex, "Read", { file_path: arquivo }, raiz).veredito).toBe("negar");
    ex.sessaoDoClaude = sessao;
    expect(decidirNaExecucao(ex, "Read", { file_path: arquivo }, raiz).veredito).toBe("liberar");
    expect(decidirNaExecucao(ex, "Write", { file_path: arquivo }, raiz).veredito).toBe("negar");
  });

  it("PreToolUse nega com permissionDecision deny e o motivo", async () => {
    const { pre: h } = montar("/rascunho");
    const r = await chamar(h, pre("Edit", { file_path: join(raiz, "leituras/duna.md"), old_string: "a", new_string: "b" }));
    expect(r).toEqual({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: expect.stringContaining("Leituras") } });
    const nb = await chamar(h, pre("NotebookEdit", { notebook_path: join(raiz, ".git/x.ipynb"), new_source: "" }));
    expect(nb).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(await chamar(h, pre("Write", { file_path: join(raiz, "ideias/ok.md"), content: "" }))).toEqual({});
  });

  it("PostToolUse registra o arquivo tocado (criou × mudou) e devolve o motivo de frontmatter inválido", async () => {
    const { pre: hPre, pos: hPos, eventos } = montar();
    // nota nova e válida
    await chamar(hPre, pre("Write", { file_path: join(raiz, "ideias/sono.md") }, "w1"));
    writeFileSync(join(raiz, "ideias/sono.md"), "---\ntipo: nota\ntitulo: Sono\n---\ntexto\n");
    expect(await chamar(hPos, pos("Write", { file_path: join(raiz, "ideias/sono.md") }, "w1"))).toEqual({});
    // nota que já existia e ficou inválida
    await chamar(hPre, pre("Edit", { file_path: join(raiz, "ideias/existente.md") }, "e1"));
    writeFileSync(join(raiz, "ideias/existente.md"), "---\ntipo: tarefa\ntitulo: sem id nem lista\n---\n");
    const r = (await chamar(hPos, pos("Edit", { file_path: join(raiz, "ideias/existente.md") }, "e1"))) as { decision?: string; reason?: string };
    expect(r.decision).toBe("block");
    expect(r.reason).toContain("ideias/existente.md");
    expect(r.reason).toContain("id");
    // YAML quebrado
    writeFileSync(join(raiz, "ideias/quebrada.md"), "---\ntipo: [nota\n---\n");
    const q = (await chamar(hPos, pos("Write", { file_path: join(raiz, "ideias/quebrada.md") }, "q1"))) as { decision?: string };
    expect(q.decision).toBe("block");
    expect(eventos).toEqual([
      { tipo: "arquivo", caminho: "ideias/sono.md", op: "criou" },
      { tipo: "arquivo", caminho: "ideias/existente.md", op: "mudou" },
      { tipo: "arquivo", caminho: "ideias/quebrada.md", op: "mudou" },
    ]);
  });

  it("Stop faz o commit da execução quando o serviço git existe, e não quebra quando não existe", async () => {
    const commitDaExecucao = vi.fn(async () => "abc123");
    const { stop } = montar("/planejar-semana", new Map([["git", { commitDaExecucao }]]));
    expect(await chamar(stop, { ...base, hook_event_name: "Stop", stop_hook_active: false } as HookInput)).toEqual({});
    expect(commitDaExecucao).toHaveBeenCalledWith(expect.objectContaining({ id: "x9", fluxo: "/planejar-semana" }));
    const sem = montar();
    expect(await chamar(sem.stop, { ...base, hook_event_name: "Stop", stop_hook_active: false } as HookInput)).toEqual({});
  });
});
