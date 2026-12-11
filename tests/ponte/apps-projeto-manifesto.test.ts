import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { motivosDoProjeto } from "../../ponte/src/apps/projetos.ts";
import { migrarTextoDoSettings } from "../../ponte/src/cofre/migracoes.ts";
import { pastaDoProjeto, validarManifesto } from "../../ponte/src/motor/claude/manifesto.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";

/** O bloco `projeto:` do manifesto (docs/apps-projeto.md, "O manifesto"), a conferência do registro e a migração do settings. */

const base = { nome: "Criativos", slug: "criativos", icone: "film", categoria: "Trabalho", descricao: "Baixa e corta vídeos." };
const projeto = (p: Record<string, unknown> = {}) => ({ processos: [{ nome: "web", comando: "npm run dev -- --port $PORT" }], ...p });
const motivos = (dado: unknown) => {
  const v = validarManifesto(dado);
  return v.ok ? [] : v.motivos;
};

let raiz: string;
beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-projeto-manifesto-"));
});
afterAll(() => rmSync(raiz, { recursive: true, force: true }));

describe("apps de projeto: o manifesto", () => {
  it("um app de projeto dispensa pasta, skill e tela, e normaliza os processos", () => {
    const v = validarManifesto({ ...base, projeto: projeto({ processos: [{ nome: "web", comando: "npm run dev" }, { nome: "api", comando: "uv run x", porta: 8000, saude: "/saude" }] }) });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.manifesto.pasta).toBeUndefined();
    expect(v.manifesto.skill).toBeUndefined();
    expect(v.manifesto.projeto).toEqual({
      ligar_sozinho: true,
      processos: [
        { nome: "web", comando: "npm run dev", porta: "auto", principal: true, caminho: "/" },
        { nome: "api", comando: "uv run x", porta: 8000, principal: false, caminho: "/", saude: "/saude" },
      ],
    });
  });

  it("o principal marcado vale; o túnel, o widget e a pasta (com ~) entram", () => {
    const v = validarManifesto({
      ...base,
      projeto: projeto({
        pasta: "~/lifeos-apps/criativos/",
        processos: [{ nome: "web", comando: "a" }, { nome: "api", comando: "b", principal: true }],
        ligar_sozinho: false,
        widget: "/widget",
        tunel: { processo: "api", dominio: "Meu-App.ngrok-free.app" },
      }),
    });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.manifesto.projeto!.pasta).toBe(join(homedir(), "lifeos-apps/criativos"));
    expect(v.manifesto.projeto!.processos.map((p) => p.principal)).toEqual([false, true]);
    expect(v.manifesto.projeto!.tunel).toEqual({ processo: "api", dominio: "meu-app.ngrok-free.app" });
    expect(pastaDoProjeto("criativos", {}, "/x/apps")).toBe("/x/apps/criativos");
  });

  it.each([
    [{ processos: [] }, /ao menos um processo/],
    [{ processos: Array.from({ length: 7 }, (_, i) => ({ nome: `p${i}`, comando: "x" })) }, /no máximo 6/],
    [{ processos: [{ nome: "Web", comando: "x" }] }, /nome do processo/],
    [{ processos: [{ nome: "web", comando: "x" }, { nome: "web", comando: "y" }] }, /se repete/],
    [{ processos: [{ nome: "web", comando: "  " }] }, /falta o comando/],
    [{ processos: [{ nome: "web", comando: "x", porta: 80 }] }, /1024 a 65535/],
    [{ processos: [{ nome: "web", comando: "x", porta: "8000" }] }, /porta/],
    [{ processos: [{ nome: "a", comando: "x", porta: 9000 }, { nome: "b", comando: "y", porta: 9000 }] }, /a porta 9000 está em a e em b/],
    [{ processos: [{ nome: "a", comando: "x", principal: true }, { nome: "b", comando: "y", principal: true }] }, /só um processo é o principal/],
    [{ processos: [{ nome: "web", comando: "x", caminho: "sem-barra" }] }, /rota começa com \//],
    [{ pasta: "relativa/app" }, /caminho absoluto/],
    [{ pasta: "/" }, /raiz do disco/],
    [{ tunel: { processo: "api" } }, /não é um processo do app/],
    [{ tunel: { processo: "web", dominio: "https://x.ngrok.app" } }, /só o domínio/],
    [{ ligar_sozinho: "sim" }, /ligar_sozinho/],
    [{ prt: 1 }, /prt/],
  ])("recusa %j", (p, motivo) => {
    expect(motivos({ ...base, projeto: projeto(p) }).join("; ")).toMatch(motivo);
  });

  it("sem projeto, pasta, skill e tela continuam obrigatórias", () => {
    const m = motivos({ ...base });
    expect(m.join("; ")).toMatch(/falta a pasta/);
    expect(m.join("; ")).toMatch(/falta a skill/);
    expect(m.join("; ")).toMatch(/tela precisa de ao menos um bloco/);
  });

  it("o registro confere a pasta: tem de existir, ser pasta e ficar fora do cofre; porta fixa fora das da ponte", () => {
    const cofre = join(raiz, "cofre");
    const apps = join(raiz, "apps");
    mkdirSync(join(cofre, "dentro"), { recursive: true });
    mkdirSync(join(apps, "criativos"), { recursive: true });
    writeFileSync(join(raiz, "arquivo"), "x");
    const o = { pastaDosApps: apps, raizDoCofre: cofre, portasDaPonte: [7730, 7731] };
    const p = (x: Record<string, unknown>) => {
      const v = validarManifesto({ ...base, projeto: projeto(x) });
      if (!v.ok) throw new Error(v.motivos.join("; "));
      return v.manifesto.projeto!;
    };
    expect(motivosDoProjeto("criativos", p({}), o)).toEqual([]);
    expect(motivosDoProjeto("outro", p({}), o).join()).toMatch(/não existe/);
    expect(motivosDoProjeto("criativos", p({ pasta: join(raiz, "arquivo") }), o).join()).toMatch(/não é uma pasta/);
    expect(motivosDoProjeto("criativos", p({ pasta: join(cofre, "dentro") }), o).join()).toMatch(/dentro do cofre/);
    expect(motivosDoProjeto("criativos", p({ pasta: cofre }), o).join()).toMatch(/dentro do cofre/);
    expect(motivosDoProjeto("criativos", p({ processos: [{ nome: "web", comando: "x", porta: 7730 }] }), o).join()).toMatch(/porta do próprio LifeOS/);
  });

  it("a config: LIFEOS_APPS_PASTA (padrão ~/lifeos-apps) e LIFEOS_APPS_PORTAS (padrão 7740-7799)", () => {
    const c = lerConfig({ LIFEOS_CONFIG: join(raiz, "cfg"), LIFEOS_COFRE: raiz });
    expect(c.pastaDosApps).toBe(join(homedir(), "lifeos-apps"));
    expect(c.faixaDosApps).toEqual([7740, 7799]);
    const d = lerConfig({ LIFEOS_CONFIG: join(raiz, "cfg"), LIFEOS_COFRE: raiz, LIFEOS_APPS_PASTA: join(raiz, "apps"), LIFEOS_APPS_PORTAS: "8850-8859" });
    expect(d.pastaDosApps).toBe(join(raiz, "apps"));
    expect(d.faixaDosApps).toEqual([8850, 8859]);
    expect(() => lerConfig({ LIFEOS_CONFIG: join(raiz, "cfg"), LIFEOS_COFRE: raiz, LIFEOS_APPS_PORTAS: "9-1" })).toThrow(/LIFEOS_APPS_PORTAS/);
  });
});

describe("a migração do .claude/settings.json do cofre (o terminal dos apps de projeto)", () => {
  const antigo = {
    $schema: "https://json.schemastore.org/claude-code-settings.json",
    permissions: {
      allow: ["Read(/**)"],
      ask: [],
      deny: ["Bash", "Bash(rm *)", "Read(./.env*)", "mcp__claude_ai_Gmail__*"],
      blockReadsOutsideWorkingDirectories: true,
      blockWritesOutsideWorkingDirectories: true,
      defaultMode: "default",
    },
    hooks: { x: 1 },
  };

  it('tira só o "Bash" exato do deny e as duas chaves de bloqueio; o resto fica', () => {
    const novo = JSON.parse(migrarTextoDoSettings(JSON.stringify(antigo))!);
    expect(novo).toEqual({
      $schema: antigo.$schema,
      permissions: { allow: ["Read(/**)"], ask: [], deny: ["Bash(rm *)", "Read(./.env*)", "mcp__claude_ai_Gmail__*"], defaultMode: "default" },
      hooks: { x: 1 },
    });
  });

  it("não faz nada na segunda vez, num settings sem nada a mudar, nem num JSON quebrado", () => {
    const uma = migrarTextoDoSettings(JSON.stringify(antigo))!;
    expect(migrarTextoDoSettings(uma)).toBeNull();
    expect(migrarTextoDoSettings('{ "permissions": { "deny": ["Bash(rm *)"], "blockReadsOutsideWorkingDirectories": false } }')).toBeNull();
    expect(migrarTextoDoSettings("{ quebrado")).toBeNull();
    expect(migrarTextoDoSettings('{ "permissions": "x" }')).toBeNull();
  });
});
