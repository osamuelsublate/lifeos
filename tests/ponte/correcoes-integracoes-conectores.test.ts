import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GMAIL, ponteDeTeste, type PonteDeTeste } from "./_integracoes.ts";

/** Correções da revisão independente (28/11), item 3: o `settings.json` do cofre ao ligar e desligar conectores. */

let p: PonteDeTeste;
beforeEach(async () => {
  p = await ponteDeTeste();
});
afterEach(async () => {
  await p.fechar();
});

const texto = () => readFileSync(join(p.cofre, ".claude/settings.json"), "utf8");
const settings = () => JSON.parse(texto());

describe("item 3: ligar um conector não regrava o settings.json do zero", () => {
  it("com o settings.json ilegível: 409 com mensagem clara, e o arquivo fica como estava", async () => {
    p.conectar(GMAIL);
    const quebrado = '{ "permissions": { "deny": ["Bash(rm *)"] }, "hooks": { "PreToolUse": [] }, }';
    p.gravar(".claude/settings.json", quebrado);
    for (const ligado of [false, true]) {
      const r = await p.pedir("POST", "/api/conectores/claude_ai_Gmail/ligar", { ligado });
      expect(r.status).toBe(409);
      expect(r.corpo.erro.mensagem).toMatch(/settings\.json/);
      expect(r.corpo.erro.mensagem).toMatch(/nada foi mudado/i);
      expect(texto()).toBe(quebrado);
    }
  });

  it("com `permissions.deny` que não é lista: 409, sem gravar", async () => {
    p.conectar(GMAIL);
    p.gravar(".claude/settings.json", { permissions: { deny: "Bash" }, hooks: { x: 1 } });
    const antes = texto();
    const r = await p.pedir("POST", "/api/conectores/claude_ai_Gmail/ligar", { ligado: false });
    expect(r.status).toBe(409);
    expect(texto()).toBe(antes);
  });

  it("ligar nunca tira um deny que não foi o LifeOS que pôs", async () => {
    p.conectar(GMAIL);
    // a pessoa desligou à mão, com as duas formas
    p.gravar(".claude/settings.json", { permissions: { deny: ["mcp__claude_ai_Gmail__*", "mcp__claude_ai_Gmail", "Bash(rm *)"] }, hooks: { x: 1 } });
    const r = await p.pedir("POST", "/api/conectores/claude_ai_Gmail/ligar", { ligado: true });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/settings\.json/);
    expect(settings().permissions.deny).toEqual(["mcp__claude_ai_Gmail__*", "mcp__claude_ai_Gmail", "Bash(rm *)"]);
  });

  it("o que o LifeOS pôs ao desligar, ele tira ao ligar (e só isso)", async () => {
    p.conectar(GMAIL);
    p.gravar(".claude/settings.json", { permissions: { deny: ["mcp__claude_ai_Gmail__send_message"] }, hooks: { x: 1 } });
    await p.pedir("POST", "/api/conectores/claude_ai_Gmail/ligar", { ligado: false });
    expect(settings().permissions.deny).toEqual(["mcp__claude_ai_Gmail__send_message", "mcp__claude_ai_Gmail__*"]);
    const r = await p.pedir("POST", "/api/conectores/claude_ai_Gmail/ligar", { ligado: true });
    expect(r.status).toBe(200);
    expect(settings()).toEqual({ permissions: { deny: ["mcp__claude_ai_Gmail__send_message"] }, hooks: { x: 1 } });
  });
});
