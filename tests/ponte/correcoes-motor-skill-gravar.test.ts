import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { decidir } from "../../ponte/src/contrato/aprovacao.ts";
import type { ExecucaoEmCurso, Origem } from "../../ponte/src/contrato/execucao.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, FERRAMENTAS_DO_LIFEOS } from "../../ponte/src/motor/claude/ferramentas.ts";

/** Achado 2: o `.claude/` é protegido inteiro, então uma skill entra por `mcp__lifeos__skill_gravar`, que valida. */

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-skill-gravar-"));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

function ex(origem: Origem = "voce"): ExecucaoEmCurso {
  return {
    execucao: { id: "x5", titulo: "Nova skill", fluxo: "/criar-skill", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/criar-skill", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
  };
}

function montar() {
  const gravarTexto = vi.fn(async (caminho: string, texto: string) => {
    mkdirSync(join(raiz, caminho, ".."), { recursive: true });
    writeFileSync(join(raiz, caminho), texto);
  });
  const cofre = { raiz, gravarTexto };
  const lista = criarFerramentas({ ctx: { servicos: new Map<string, unknown>([["cofre", cofre]]) }, ex: ex(), raiz, emitir: () => {}, licencas: new Licencas(), exec: vi.fn() });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  const chamar = (args: Record<string, unknown>) => f.skill_gravar!.handler(args as never, {});
  return { chamar, gravarTexto };
}

const texto = (r: { content: Array<{ text?: string }> }) => r.content.map((c) => c.text).join("");
const skill = (fm: string, corpo = "# /compras-do-mes\n\nFaz a lista.\n") => `---\n${fm}\n---\n\n${corpo}`;
const BOA = skill("name: compras-do-mes\ndescription: 'Monta a lista do mês. Use quando a pessoa disser \"lista do mês\".'\nallowed-tools:\n  - Read\n  - Grep\n  - Glob\n  - Edit(/compras/**)\n  - Write(/compras/**)\n  - mcp__lifeos__entregar\n  - mcp__lifeos__propor");

describe("correções do motor (2): mcp__lifeos__skill_gravar", () => {
  it("existe no servidor lifeos", () => {
    expect(FERRAMENTAS_DO_LIFEOS).toContain("skill_gravar");
  });

  it("grava uma skill boa pelo ServicoCofre, com o autor da execução", async () => {
    const { chamar, gravarTexto } = montar();
    const r = await chamar({ nome: "compras-do-mes", conteudo: BOA });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(gravarTexto).toHaveBeenCalledWith(".claude/skills/compras-do-mes/SKILL.md", BOA, { tipo: "execucao", id: "x5", titulo: "Nova skill" });
    expect(readFileSync(join(raiz, ".claude/skills/compras-do-mes/SKILL.md"), "utf8")).toBe(BOA);
  });

  const recusas: Array<[string, string, string]> = [
    ["sem name", skill("description: x\nallowed-tools: Read"), "name"],
    ["name diferente", skill("name: outra\ndescription: x"), "name"],
    ["sem description", skill("name: compras-do-mes\nallowed-tools: Read"), "description"],
    ["com model", skill("name: compras-do-mes\ndescription: x\nmodel: opus"), "model"],
    ["com effort", skill("name: compras-do-mes\ndescription: x\neffort: high"), "effort"],
    ["com hooks", skill("name: compras-do-mes\ndescription: x\nhooks:\n  PreToolUse: []"), "hooks"],
    ["conector", skill("name: compras-do-mes\ndescription: x\nallowed-tools:\n  - mcp__claude_ai_Gmail__send_message"), "mcp__claude_ai_Gmail__send_message"],
    ["curinga de conector", skill("name: compras-do-mes\ndescription: x\nallowed-tools: mcp__claude_ai_Gmail__*"), "mcp__claude_ai_Gmail__*"],
    ["curinga do lifeos", skill("name: compras-do-mes\ndescription: x\nallowed-tools: mcp__lifeos__*"), "mcp__lifeos__*"],
    ["Bash", skill("name: compras-do-mes\ndescription: x\nallowed-tools: Bash(git log *)"), "Bash"],
    ["Edit sem caminho", skill("name: compras-do-mes\ndescription: x\nallowed-tools: Edit"), "Edit"],
    ["Write no cofre inteiro", skill("name: compras-do-mes\ndescription: x\nallowed-tools: Write(/**)"), "Write(/**)"],
    ["Edit em .claude", skill("name: compras-do-mes\ndescription: x\nallowed-tools: Edit(/.claude/skills/**)"), ".claude"],
    ["Write em .lifeos", skill("name: compras-do-mes\ndescription: x\nallowed-tools: Write(/.lifeos/rotinas/**)"), ".lifeos"],
    ["Edit em CLAUDE.md", skill("name: compras-do-mes\ndescription: x\nallowed-tools: Edit(/compras/CLAUDE.md)"), "CLAUDE.md"],
    ["Edit com ..", skill("name: compras-do-mes\ndescription: x\nallowed-tools: Edit(/compras/../.claude/x)"), ".."],
    ["publicar", skill("name: compras-do-mes\ndescription: x\nallowed-tools: mcp__lifeos__publicar_artefato"), "publicar_artefato"],
    ["regra_ensinar", skill("name: compras-do-mes\ndescription: x\nallowed-tools: mcp__lifeos__regra_ensinar"), "regra_ensinar"],
    ["a própria skill_gravar", skill("name: compras-do-mes\ndescription: x\nallowed-tools: mcp__lifeos__skill_gravar"), "skill_gravar"],
    ["WebFetch", skill("name: compras-do-mes\ndescription: x\nallowed-tools: WebFetch"), "WebFetch"],
  ];
  for (const [caso, conteudo, menciona] of recusas) {
    it(`recusa: ${caso}`, async () => {
      const { chamar, gravarTexto } = montar();
      const r = await chamar({ nome: "compras-do-mes", conteudo });
      expect(r.isError).toBe(true);
      expect(texto(r)).toContain(menciona);
      expect(gravarTexto).not.toHaveBeenCalled();
    });
  }

  it("recusa sobrescrever uma skill de manutenção e um nome inválido", async () => {
    const { chamar, gravarTexto } = montar();
    for (const nome of ["aplicar-acoes", "espelhar-agenda", "espelhar-email", "espelhar-qualquer"]) {
      const r = await chamar({ nome, conteudo: skill(`name: ${nome}\ndescription: x\nallowed-tools: Read`) });
      expect(r.isError, nome).toBe(true);
      expect(texto(r)).toContain("manutenção");
    }
    const r = await chamar({ nome: "../fora", conteudo: BOA });
    expect(r.isError).toBe(true);
    expect(gravarTexto).not.toHaveBeenCalled();
  });

  it("não é livre: numa rotina ou tarefa para em Aprovações, mesmo com mcp__lifeos__* em livre", () => {
    const largo = { livre: ["mcp__lifeos__*"], aprovacao: [], nunca: [] };
    for (const o of ["rotina", "tarefa"] as const) expect(decidir(o, "mcp__lifeos__skill_gravar", largo)).toBe("esperar");
    expect(decidir("voce", "mcp__lifeos__skill_gravar", largo)).toBe("liberar");
  });
});

describe("correções do motor (2): as skills do cofre-modelo usam skill_gravar", () => {
  const SKILLS = resolve(import.meta.dirname, "..", "..", "cofre-modelo", ".claude", "skills");
  const ler = (n: string) => readFileSync(join(SKILLS, n, "SKILL.md"), "utf8");
  const ferramentas = (t: string) => {
    const fm = parse(t.split(/^---$/m)[1]!) as Record<string, unknown>;
    const v = fm["allowed-tools"];
    return Array.isArray(v) ? (v as string[]) : String(v ?? "").split(/[\s,]+/).filter(Boolean);
  };
  it("criar-skill grava a skill por mcp__lifeos__skill_gravar e não tem Write/Edit soltos", () => {
    const t = ler("criar-skill");
    expect(t).toContain("mcp__lifeos__skill_gravar");
    expect(ferramentas(t)).not.toContain("Write");
    expect(ferramentas(t)).not.toContain("Edit");
    expect(ferramentas(t)).not.toContain("mcp__lifeos__skill_gravar"); // não é livre: fica fora do allowed-tools
  });

  // A /criar-app constrói apps de projeto (docs/apps-projeto.md): o allowed-tools dela traz o terminal, a escrita e as
  // ferramentas dos apps (conferido em cofre-modelo.test.ts). Só pré-aprova: o gancho PreToolUse roda antes.
  it("criar-app grava a skill dona por mcp__lifeos__skill_gravar, e o .claude/ do cofre só pela ponte", () => {
    const t = ler("criar-app");
    expect(t).toMatch(/por `mcp__lifeos__skill_gravar`/);
    expect(t).toMatch(/você não escreve\s+em `\.claude\/`/);
  });
});
