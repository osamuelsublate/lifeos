import { describe, expect, it } from "vitest";
import { decidir, type Veredito } from "../../ponte/src/contrato/aprovacao.ts";
import type { ColunasDePermissao, Origem } from "../../ponte/src/contrato/execucao.ts";

// A tabela obrigatória do prompt §6.4: origem × coluna (4 × 3) + publicar artefato (4).
const colunas: ColunasDePermissao = {
  livre: ["mcp__claude_ai_Google_Calendar__list_events"],
  aprovacao: ["mcp__claude_ai_Gmail__send_message"],
  nunca: ["mcp__claude_ai_Google_Calendar__delete_event"],
};
const FERRAMENTA = {
  livre: "mcp__claude_ai_Google_Calendar__list_events",
  aprovacao: "mcp__claude_ai_Gmail__send_message",
  nunca: "mcp__claude_ai_Google_Calendar__delete_event",
} as const;

const esperado: Record<Origem, Record<keyof typeof FERRAMENTA | "publicar", Veredito>> = {
  voce: { livre: "liberar", aprovacao: "liberar", nunca: "negar", publicar: "esperar" },
  sugestao: { livre: "liberar", aprovacao: "liberar", nunca: "negar", publicar: "esperar" },
  rotina: { livre: "liberar", aprovacao: "esperar", nunca: "negar", publicar: "esperar" },
  tarefa: { livre: "liberar", aprovacao: "esperar", nunca: "negar", publicar: "esperar" },
};

describe("regra de aprovação", () => {
  for (const [origem, linha] of Object.entries(esperado) as Array<[Origem, (typeof esperado)[Origem]]>) {
    for (const col of ["livre", "aprovacao", "nunca"] as const) {
      it(`${origem} × ${col} → ${linha[col]}`, () => expect(decidir(origem, FERRAMENTA[col], colunas)).toBe(linha[col]));
    }
    it(`${origem} × publicar artefato → sempre espera a revisão`, () =>
      expect(decidir(origem, "mcp__lifeos__publicar_artefato", { ...colunas, livre: ["mcp__lifeos__*"] })).toBe(linha.publicar));
  }

  it("ferramenta fora de qualquer coluna é tratada como 'pede aprovação'", () => {
    expect(decidir("rotina", "mcp__desconhecido__faz", colunas)).toBe("esperar");
    expect(decidir("voce", "mcp__desconhecido__faz", colunas)).toBe("liberar");
  });
  it("nunca vence livre", () => {
    expect(decidir("voce", "Bash", { livre: ["Bash"], aprovacao: [], nunca: ["Bash(rm *)"] })).toBe("negar");
  });
  it("as ferramentas internas de entrega são livres para qualquer origem", () => {
    expect(decidir("rotina", "mcp__lifeos__entregar", { livre: [], aprovacao: [], nunca: [] })).toBe("liberar");
  });
});

describe("trava de caminho e regras com argumento (revisão de 28/11)", () => {
  const amb = { raizDoCofre: "/home/x/lifeos" };
  const vazio = { livre: [], aprovacao: [], nunca: [] };
  const todas = ["voce", "sugestao", "rotina", "tarefa"] as const;

  it("Read/Edit/Write fora do cofre é negado para qualquer origem", () => {
    for (const o of todas) {
      expect(decidir(o, "Read", vazio, { file_path: "/home/x/.ssh/id_rsa" }, amb)).toBe("negar");
      expect(decidir(o, "Edit", { ...vazio, livre: ["Edit"] }, { file_path: "/home/x/.bashrc" }, amb)).toBe("negar");
      expect(decidir(o, "Write", { ...vazio, livre: ["Write(/**)"] }, { file_path: "../fora.md" }, amb)).toBe("negar");
      expect(decidir(o, "Grep", vazio, { path: "/etc" }, amb)).toBe("negar");
    }
  });
  it("sem a raiz do cofre, ferramenta de arquivo com caminho é negada", () => {
    expect(decidir("voce", "Read", vazio, { file_path: "notas.md" })).toBe("negar");
  });
  it("escrita em caminho protegido é negada mesmo pedida por você", () => {
    for (const p of [".git/config", ".lixeira/x.md", ".lifeos/rotinas/x.yaml", ".claude/settings.json", ".claude/settings.local.json", ".mcp.json", "CLAUDE.md", "email/CLAUDE.md"]) {
      expect(decidir("voce", "Edit", { ...vazio, livre: ["Edit(/**)"] }, { file_path: `/home/x/lifeos/${p}` }, amb), p).toBe("negar");
    }
    expect(decidir("voce", "Read", vazio, { file_path: "/home/x/lifeos/.env.local" }, amb)).toBe("negar");
  });
  it("ler dentro do cofre é livre; Grep sem path é livre", () => {
    expect(decidir("rotina", "Read", vazio, { file_path: "/home/x/lifeos/diario/2026-11-26.md" }, amb)).toBe("liberar");
    expect(decidir("rotina", "Grep", vazio, { pattern: "x" }, amb)).toBe("liberar");
  });
  it("Edit(/diario/**) em livre só libera dentro de diario/", () => {
    const c = { ...vazio, livre: ["Edit(/diario/**)"] };
    expect(decidir("rotina", "Edit", c, { file_path: "/home/x/lifeos/diario/2026-11-26.md" }, amb)).toBe("liberar");
    expect(decidir("rotina", "Edit", c, { file_path: "/home/x/lifeos/ideias/sono.md" }, amb)).toBe("esperar");
    expect(decidir("voce", "Edit", c, { file_path: "/home/x/lifeos/ideias/sono.md" }, amb)).toBe("liberar");
  });
  it("o terminal (apps de projeto, 11/12): libera num pedido seu, espera no resto, e nunca fica livre por coluna", () => {
    for (const f of ["Bash", "BashOutput", "KillShell"]) {
      expect(decidir("voce", f, { livre: [], aprovacao: [], nunca: [] }, { command: "ls" }, amb)).toBe("liberar");
      for (const o of ["sugestao", "rotina", "tarefa"] as const) expect(decidir(o, f, { livre: [f, "Bash(ls *)"], aprovacao: [], nunca: [] }, { command: "ls" }, amb), `${o} ${f}`).toBe("esperar");
    }
    for (const o of todas) expect(decidir(o, "Bash", { livre: [], aprovacao: [], nunca: ["Bash"] }, { command: "ls" }, amb)).toBe("negar");
  });
  it("regra de nunca com argumento casa pelo comando/caminho", () => {
    const c = { ...vazio, nunca: ["Edit(/financas/**)"] };
    expect(decidir("voce", "Edit", c, { file_path: "/home/x/lifeos/financas/2026-11.csv" }, amb)).toBe("negar");
    expect(decidir("voce", "Edit", c, { file_path: "/home/x/lifeos/ideias/a.md" }, amb)).toBe("liberar");
  });
  it("rotina_criar é livre (a ponte força pausada); regra_ensinar pede aprovação numa rotina", () => {
    expect(decidir("rotina", "mcp__lifeos__rotina_criar", vazio)).toBe("liberar");
    expect(decidir("rotina", "mcp__lifeos__regra_ensinar", vazio)).toBe("esperar");
    expect(decidir("voce", "mcp__lifeos__regra_ensinar", vazio)).toBe("liberar");
  });
});

describe("escrita restrita por execução e .claude/ protegido (revisão de 28/11, achado 6)", () => {
  const amb = { raizDoCofre: "/home/x/lifeos" };
  const espelho = { livre: [], aprovacao: [], nunca: [], escrita: ["email/espelho/**"] };
  it("o espelho só escreve no espelho, mesmo pedido por você", () => {
    expect(decidir("voce", "Write", espelho, { file_path: "/home/x/lifeos/email/espelho/caixa.json" }, amb)).toBe("liberar");
    expect(decidir("voce", "Write", espelho, { file_path: "/home/x/lifeos/.claude/skills/aplicar-acoes/SKILL.md" }, amb)).toBe("negar");
    expect(decidir("voce", "Edit", espelho, { file_path: "/home/x/lifeos/ideias/a.md" }, amb)).toBe("negar");
  });
  it("escrita: [] não escreve nada; ler continua livre", () => {
    const nada = { livre: [], aprovacao: [], nunca: [], escrita: [] };
    expect(decidir("voce", "Write", nada, { file_path: "/home/x/lifeos/a.md" }, amb)).toBe("negar");
    expect(decidir("voce", "Read", nada, { file_path: "/home/x/lifeos/a.md" }, amb)).toBe("liberar");
  });
  it(".claude/ inteiro é protegido, inclusive skills/ (skill nova entra por mcp__lifeos__skill_gravar)", () => {
    const c = { livre: [], aprovacao: [], nunca: [] };
    for (const p of [".claude/agents/x.md", ".claude/commands/x.md", ".claude/rules/x.md", ".claude/hooks.json", ".claude/settings.json", ".claude/skills/nova/SKILL.md", "CLAUDE.local.md"])
      expect(decidir("voce", "Write", c, { file_path: `/home/x/lifeos/${p}` }, amb), p).toBe("negar");
  });
});

describe("trava de caminho como o Claude Code resolve (revisão do motor, 28/11)", () => {
  const amb = { raizDoCofre: "/home/x/lifeos" };
  const c = { livre: [], aprovacao: [], nunca: [] };
  it("~ e ~/ são a pasta pessoal, fora do cofre; ~usuario é recusado", () => {
    for (const p of ["~/.bashrc", "~/.claude/settings.json", "~", "~root/.ssh/id_rsa", "  ~/.ssh/id_rsa"]) {
      expect(decidir("voce", "Write", c, { file_path: p }, amb), p).toBe("negar");
      expect(decidir("rotina", "Read", c, { file_path: p }, amb), p).toBe("negar");
    }
  });
  it("espaço no começo não torna um caminho absoluto relativo", () => {
    expect(decidir("voce", "Write", c, { file_path: " /etc/passwd" }, amb)).toBe("negar");
    expect(decidir("voce", "Read", c, { file_path: "\t/home/x/.ssh/id_rsa" }, amb)).toBe("negar");
  });
  it("espaço em volta de um caminho de dentro continua de dentro", () => {
    expect(decidir("voce", "Read", c, { file_path: " ideias/a.md " }, amb)).toBe("liberar");
  });
  it("Glob com padrão absoluto, ~ ou .. é negado; relativo passa", () => {
    for (const p of ["/home/**/.ssh/*", "~/**", "../**/*.md", "ideias/../../x", "C:/Users/*"]) expect(decidir("voce", "Glob", c, { pattern: p }, amb), p).toBe("negar");
    expect(decidir("voce", "Glob", c, { pattern: "ideias/**/*.md" }, amb)).toBe("liberar");
    expect(decidir("voce", "Grep", c, { pattern: "x", glob: "/etc/*" }, amb)).toBe("negar");
  });
  it("proteção sem diferenciar maiúsculas", () => {
    for (const p of ["claude.md", "email/Claude.MD", ".LIFEOS/rotinas/x.yaml", ".Git/config", ".CLAUDE/settings.json"])
      expect(decidir("voce", "Write", c, { file_path: `/home/x/lifeos/${p}` }, amb), p).toBe("negar");
  });
});

import { ehFerramentaDeApagar } from "../../ponte/src/contrato/execucao.ts";
describe("ehFerramentaDeApagar acha o verbo em qualquer parte do nome", () => {
  it("pega", () => {
    for (const n of ["mcp__claude_ai_Gmail__delete_message", "mcp__claude_ai_Gmail__batch_delete", "mcp__x__move_to_trash", "mcp__x__gmail_delete_x", "mcp__lifeos__despublicar_artefato", "mcp__x__trash_thread"])
      expect(ehFerramentaDeApagar(n), n).toBe(true);
  });
  it("não pega o que não apaga", () => {
    for (const n of ["mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Gmail__send_message", "mcp__x__update_event", "Read"])
      expect(ehFerramentaDeApagar(n), n).toBe(false);
  });
});
