import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { motivoParaRecusar } from "../../ponte/src/motor/claude/ganchos.ts";
import { decidirNaExecucao } from "../../ponte/src/motor/claude/trava.ts";

// Revisão do motor (28/11), achado 1: `~/.bashrc` e `" /etc/passwd"` viravam caminhos de dentro do cofre antes da
// trava (o motor resolvia `~` como pasta relativa). O Claude Code apara e expande `~`.
function ex(origem: "voce" | "rotina"): ExecucaoEmCurso {
  return {
    execucao: { id: "x1", titulo: "t", fluxo: "/espelhar-email", origem, gatilho: origem, modelo: "haiku", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/espelhar-email", modelo: "haiku", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
  };
}

describe("motor: ~ e espaço não escapam da trava", () => {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-til-"));
  for (const p of ["~/.bashrc", "~/.claude/settings.json", " /etc/passwd", "~root/.ssh/id_rsa", "~"]) {
    it(`canUseTool nega ${JSON.stringify(p)} (escrita e leitura)`, () => {
      expect(decidirNaExecucao(ex("voce"), "Write", { file_path: p, content: "x" }, raiz).veredito).toBe("negar");
      expect(decidirNaExecucao(ex("rotina"), "Read", { file_path: p }, raiz).veredito).toBe("negar");
    });
    it(`o gancho recusa escrever em ${JSON.stringify(p)}`, () => {
      expect(motivoParaRecusar(raiz, p, "/espelhar-email", [])).toMatch(/fora do cofre/i);
    });
  }
  it("um caminho de dentro com espaço em volta continua liberado para ler", () => {
    expect(decidirNaExecucao(ex("voce"), "Read", { file_path: " ideias/a.md " }, raiz).veredito).toBe("liberar");
  });
});
