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
