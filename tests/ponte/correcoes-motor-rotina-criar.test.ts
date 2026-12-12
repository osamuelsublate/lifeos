import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";

/**
 * Achado 5: `rotina_criar` aceitava colunas largas (`livre: ["*"]`, conectores, publicar) e modelo à vontade. O teto
 * saiu em 12/12 (nenhuma rotina tem teto de uso): um `teto_usd` que ainda venha é ignorado.
 */

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-rotina-criar-"));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const ex: ExecucaoEmCurso = {
  execucao: { id: "x9", titulo: "Nova rotina", fluxo: "/criar-rotina", origem: "voce", gatilho: "você", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
  pedido: { pedido: "/criar-rotina", modelo: "sonnet", contexto: [], anexos: [], origem: "voce" },
  colunas: { livre: [], aprovacao: [], nunca: [] },
};

function chamar(args: Record<string, unknown>) {
  const lista = criarFerramentas({ ctx: { servicos: new Map() }, ex, raiz, emitir: () => {}, licencas: new Licencas(), exec: vi.fn() });
  return lista.find((t) => t.name === "rotina_criar")!.handler({ nome: "Leituras", skill: "/leituras", quando: { frequencia: "diaria", hora: "08:00" }, ...args } as never, {});
}
const texto = (r: { content: Array<{ text?: string }> }) => r.content.map((c) => c.text).join("");
const nenhumaRotina = () => !existsSync(join(raiz, ".lifeos/rotinas")) || readdirSync(join(raiz, ".lifeos/rotinas")).length === 0;

describe("correções do motor (5): rotina_criar confere as colunas e o modelo", () => {
  it("aceita a lista branca em livre", async () => {
    const r = await chamar({
      livre: ["Read", "Grep", "Glob", "Edit(/leituras/**)", "Write(/leituras/**)", "Edit(/email/triagem-*.md)", "mcp__lifeos__entregar", "mcp__lifeos__propor", { txt: "ler as notas" }],
      aprovacao: ["mcp__claude_ai_Gmail__send_message"],
      nunca: ["mcp__claude_ai_*", "WebFetch"],
      modelo: "haiku",
    });
    expect(r.isError, texto(r)).toBeUndefined();
  });

  const largas: Array<[string, unknown]> = [
    ["*", "*"],
    ["curinga de conector", "mcp__claude_ai_Gmail__*"],
    ["curinga do lifeos", "mcp__lifeos__*"],
    ["escrita de conector", "mcp__claude_ai_Gmail__send_message"],
    ["escrita de conector em objeto", { txt: "enviar", ferramenta: "mcp__claude_ai_Google_Calendar__create_event" }],
    ["publicar", "mcp__lifeos__publicar_artefato"],
    ["Bash", "Bash"],
    ["Edit sem caminho", "Edit"],
    ["Write no cofre inteiro", "Write(/**)"],
    ["Edit em .claude", "Edit(/.claude/skills/**)"],
    ["Write em .lifeos", "Write(/.lifeos/rotinas/**)"],
    ["Edit em CLAUDE.md", "Edit(/leituras/CLAUDE.md)"],
    ["regra_ensinar", "mcp__lifeos__regra_ensinar"],
    ["skill_gravar", "mcp__lifeos__skill_gravar"],
    ["WebFetch", "WebFetch"],
  ];
  for (const [caso, acao] of largas) {
    it(`recusa em livre: ${caso}`, async () => {
      const r = await chamar({ livre: ["Read", acao] });
      expect(r.isError, caso).toBe(true);
      expect(texto(r)).toContain("Rotina recusada");
      expect(nenhumaRotina()).toBe(true);
    });
  }

  it("sem teto (12/12): um teto_usd que ainda venha, de qualquer valor, é ignorado e não vai para o arquivo", async () => {
    const r = await chamar({ teto_usd: 50 });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(readFileSync(join(raiz, ".lifeos/rotinas/leituras.yaml"), "utf8")).not.toContain("teto_usd");
  });

  it("o modelo é um dos quatro aliases", async () => {
    for (const modelo of ["claude-opus-5", "gpt", ""]) {
      const r = await chamar({ modelo });
      expect(r.isError, modelo).toBe(true);
    }
    expect(nenhumaRotina()).toBe(true);
  });
});
