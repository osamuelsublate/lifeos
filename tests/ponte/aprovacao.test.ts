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
  it("Bash é negado sempre, para qualquer origem e qualquer coluna", () => {
    for (const o of todas) expect(decidir(o, "Bash", { livre: ["Bash"], aprovacao: [], nunca: [] }, { command: "ls" }, amb)).toBe("negar");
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
  it(".claude/ fora de skills/ é protegido; .claude/skills/ não (o /criar-skill escreve lá)", () => {
    const c = { livre: [], aprovacao: [], nunca: [] };
    for (const p of [".claude/agents/x.md", ".claude/commands/x.md", ".claude/hooks.json", ".claude/settings.json"])
      expect(decidir("voce", "Write", c, { file_path: `/home/x/lifeos/${p}` }, amb), p).toBe("negar");
    expect(decidir("voce", "Write", c, { file_path: "/home/x/lifeos/.claude/skills/nova/SKILL.md" }, amb)).toBe("liberar");
  });
});
