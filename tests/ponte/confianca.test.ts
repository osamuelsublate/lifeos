import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { arquivoDoClaude, marcarComoConfiavel, pastaConfiavel } from "../../ponte/src/cofre/confianca.ts";

/**
 * A pasta do cofre como confiável no Claude Code (achado no uso real, 29/11/2026): sem o aceite, o Claude Code de cada
 * execução ignora as permissions.allow do .claude/settings.json do cofre. O assistente da primeira vez grava o aceite.
 * Nunca no ~/.claude.json de verdade: aqui, sempre um arquivo temporário.
 */
let dir = "";
let env: NodeJS.ProcessEnv;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "lifeos-confianca-"));
  env = { LIFEOS_CLAUDE_JSON: join(dir, ".claude.json") };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("marcar o cofre como confiável", () => {
  it("nos testes, sem LIFEOS_CLAUDE_JSON, nunca acha o arquivo de verdade", () => {
    expect(arquivoDoClaude({ VITEST: "true" })).toBeNull();
    expect(marcarComoConfiavel("/x", { VITEST: "true" }).situacao).toBe("pulada");
    expect(arquivoDoClaude({ CLAUDE_CONFIG_DIR: "/opt/c" })).toBe("/opt/c/.claude.json");
  });

  it("grava só as chaves da pasta e guarda o resto do arquivo (e a permissão)", () => {
    const outro = { hasTrustDialogAccepted: true, allowedTools: ["Bash"], mcpServers: { x: {} } };
    writeFileSync(env.LIFEOS_CLAUDE_JSON!, JSON.stringify({ numStartups: 7, oauthAccount: { a: 1 }, projects: { "/home/p/codigo": outro } }), { mode: 0o600 });
    const cofre = join(dir, "lifeos");
    mkdirSync(cofre);
    expect(pastaConfiavel(cofre, env)).toBe(false);
    expect(marcarComoConfiavel(cofre, env)).toEqual({ situacao: "marcada" });
    const d = JSON.parse(readFileSync(env.LIFEOS_CLAUDE_JSON!, "utf8"));
    expect(d.numStartups).toBe(7);
    expect(d.oauthAccount).toEqual({ a: 1 });
    expect(d.projects["/home/p/codigo"]).toEqual(outro);
    expect(d.projects[cofre]).toMatchObject({ hasTrustDialogAccepted: true, allowedTools: [], mcpServers: {} });
    expect(statSync(env.LIFEOS_CLAUDE_JSON!).mode & 0o777).toBe(0o600);
    expect(pastaConfiavel(cofre, env)).toBe(true);
    expect(marcarComoConfiavel(cofre, env)).toEqual({ situacao: "ja_estava" });
  });

  it("um projeto que já existia ganha só o aceite, sem perder o que tinha", () => {
    const cofre = join(dir, "lifeos");
    mkdirSync(cofre);
    writeFileSync(env.LIFEOS_CLAUDE_JSON!, JSON.stringify({ projects: { [cofre]: { allowedTools: ["Read"], hasTrustDialogAccepted: false } } }));
    marcarComoConfiavel(cofre, env);
    expect(JSON.parse(readFileSync(env.LIFEOS_CLAUDE_JSON!, "utf8")).projects[cofre]).toMatchObject({ allowedTools: ["Read"], hasTrustDialogAccepted: true });
  });

  it("pasta por link simbólico: marca o caminho como está e o real", () => {
    const real = join(dir, "real");
    mkdirSync(real);
    const link = join(dir, "lifeos");
    symlinkSync(real, link);
    marcarComoConfiavel(link, env);
    const p = JSON.parse(readFileSync(env.LIFEOS_CLAUDE_JSON!, "utf8")).projects;
    expect(p[link].hasTrustDialogAccepted).toBe(true);
    expect(p[real].hasTrustDialogAccepted).toBe(true);
  });

  it("um .claude.json que não dá para ler não é tocado", () => {
    writeFileSync(env.LIFEOS_CLAUDE_JSON!, "{ quebrado");
    expect(marcarComoConfiavel(join(dir, "x"), env).situacao).toBe("pulada");
    expect(readFileSync(env.LIFEOS_CLAUDE_JSON!, "utf8")).toBe("{ quebrado");
  });

  it("sem .claude.json, cria um só com o projeto", () => {
    const cofre = join(dir, "lifeos");
    mkdirSync(cofre);
    expect(marcarComoConfiavel(cofre, env).situacao).toBe("marcada");
    expect(pastaConfiavel(cofre, env)).toBe(true);
  });
});
