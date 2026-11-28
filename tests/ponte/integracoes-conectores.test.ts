import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acessoDe, separar } from "../../ponte/src/integracoes/conectores.ts";
import { AGENDA, GMAIL, ponteDeTeste, type PonteDeTeste } from "./_integracoes.ts";

let p: PonteDeTeste;
beforeEach(async () => {
  p = await ponteDeTeste();
});
afterEach(async () => {
  await p.fechar();
});

const settings = () => JSON.parse(readFileSync(join(p.cofre, ".claude/settings.json"), "utf8"));

describe("leitura ou escrita pelo nome", () => {
  it.each([
    ["search_threads", "leitura"],
    ["get_thread", "leitura"],
    ["list_events", "leitura"],
    ["find_free_time", "leitura"],
    ["listDrafts", "leitura"],
    ["create_draft", "escrita"],
    ["send_message", "escrita"],
    ["update_event", "escrita"],
    ["delete_event", "escrita"],
    ["modify_thread_labels", "escrita"],
    ["algo_estranho", "escrita"], // na dúvida, o lado seguro
  ])("%s → %s", (nome, acesso) => expect(acessoDe(nome)).toBe(acesso));

  it("separa servidor e ferramenta no primeiro `__`", () => {
    expect(separar("mcp__claude_ai_Google_Calendar__list_events")).toEqual({ servidor: "claude_ai_Google_Calendar", nome: "list_events" });
    expect(separar("Read")).toBeNull();
  });
});

describe("GET /api/conectores", () => {
  it("sem nada descoberto, orienta a conectar no claude.ai", async () => {
    const r = await p.pedir("GET", "/api/conectores");
    expect(r.corpo.conectores).toEqual([]);
    expect(r.corpo.orientacao).toMatch(/claude\.ai → Configurações → Conectores/);
    expect(r.corpo.resumo).toMatchObject({ total: 0, agenda: null, email: null });
  });

  it("agrupa os descobertos por servidor e junta os do .mcp.json, com estado", async () => {
    p.conectar(GMAIL, AGENDA, ["mcp__google-agenda__list_events"]);
    p.gravar(".mcp.json", { mcpServers: { "google-agenda": { type: "http", url: "https://exemplo.com/mcp" }, banco: { command: "npx", args: ["x"] } } });
    const { conectores, resumo } = (await p.pedir("GET", "/api/conectores")).corpo;
    expect(conectores.map((c: { id: string }) => c.id)).toEqual(["claude_ai_Gmail", "claude_ai_Google_Calendar", "banco", "google-agenda"]);
    const gmail = conectores[0];
    expect(gmail).toMatchObject({ nome: "Gmail", origem: "claude.ai", tipo: "oficial", servidor: "claude.ai Gmail", ligado: true, estado: "conectado", recursos: ["email"] });
    expect(gmail.ferramentas.find((f: { nome: string }) => f.nome === "send_message")).toEqual({ nome: "send_message", completo: "mcp__claude_ai_Gmail__send_message", acesso: "escrita" });
    expect(gmail.permite).toContain("ler");
    expect(conectores[1]).toMatchObject({ nome: "Google Agenda", recursos: ["agenda"] });
    expect(conectores[2]).toMatchObject({ origem: "mcp.json", tipo: "local", estado: "nao_visto", ferramentas: [] });
    expect(conectores[3]).toMatchObject({ origem: "mcp.json", tipo: "API", estado: "conectado" });
    // o servidor interno do LifeOS não é conector
    expect(conectores.some((c: { id: string }) => c.id === "lifeos")).toBe(false);
    expect(resumo).toMatchObject({ total: 4, ligados: 4, agenda: { id: "claude_ai_Google_Calendar" }, email: { id: "claude_ai_Gmail" }, orientacao: null });
    expect((p.ctx.servicos.get("estado:conectores") as (c: unknown) => any)(p.ctx)).toEqual(resumo);
  });
});

describe("POST /api/conectores/:id/ligar", () => {
  it("desligar um do claude.ai grava deniedMcpServers e o deny das ferramentas, mantendo o resto", async () => {
    p.conectar(GMAIL);
    p.gravar(".claude/settings.json", { permissions: { allow: ["Read"], deny: ["Bash(rm *)"] }, hooks: { x: 1 } });
    const r = await p.pedir("POST", "/api/conectores/claude_ai_Gmail/ligar", { ligado: false });
    expect(r.corpo).toMatchObject({ id: "claude_ai_Gmail", ligado: false, estado: "desligado" });
    expect(settings()).toEqual({
      permissions: { allow: ["Read"], deny: ["Bash(rm *)", "mcp__claude_ai_Gmail__*"] },
      hooks: { x: 1 },
      deniedMcpServers: [{ serverName: "claude.ai Gmail" }],
    });
    expect(p.it.conectores.servidorPara("email")).toBeNull();
    expect(p.eventos.some((e) => (e.dado as any)?.recurso === "conectores")).toBe(true);

    await p.pedir("POST", "/api/conectores/claude_ai_Gmail/ligar", { ligado: true });
    expect(settings()).toEqual({ permissions: { allow: ["Read"], deny: ["Bash(rm *)"] }, hooks: { x: 1 } });
    expect(p.it.conectores.servidorPara("email")?.id).toBe("claude_ai_Gmail");
  });

  it("um do .mcp.json usa disabledMcpjsonServers / enabledMcpjsonServers", async () => {
    p.gravar(".mcp.json", { mcpServers: { banco: { command: "npx" } } });
    await p.pedir("POST", "/api/conectores/banco/ligar", { ligado: false });
    expect(settings()).toEqual({ permissions: { deny: ["mcp__banco__*"] }, disabledMcpjsonServers: ["banco"] });
    await p.pedir("POST", "/api/conectores/banco/ligar", { ligado: true });
    expect(settings()).toEqual({ permissions: { deny: [] }, enabledMcpjsonServers: ["banco"] });
  });

  it("conector que o Claude não vê é 404, com a orientação", async () => {
    const r = await p.pedir("POST", "/api/conectores/claude_ai_Slack/ligar", { ligado: true });
    expect(r.status).toBe(404);
    expect(r.corpo.erro.mensagem).toMatch(/claude\.ai → Configurações → Conectores/);
    expect((await p.pedir("POST", "/api/conectores/..%2F..%2Fx/ligar", {})).status).toBeGreaterThanOrEqual(400);
  });
});
