import type { ColunasDePermissao, Origem } from "./execucao.ts";

/**
 * A regra de aprovação (prompt §2.3 e §6.4), como função pura. O `canUseTool` do MotorClaude e o MotorSimulado
 * usam a mesma função; a tabela de testes (4 origens × 3 colunas + 4 casos de publicar) roda contra ela.
 *
 * - "nunca" → nega.
 * - "livre" → libera.
 * - "aprovação":
 *    - publicar artefato → SEMPRE para em Aprovações, mesmo quando você pediu (a revisão de privacidade);
 *    - origem `voce` ou `sugestao` → libera (o seu clique já é o ok);
 *    - origem `rotina` ou `tarefa` → para em Aprovações.
 * - Ferramenta que não está em coluna nenhuma → trata como "aprovação" (o padrão seguro).
 */

export type Coluna = "livre" | "aprovacao" | "nunca";
export type Veredito = "liberar" | "negar" | "esperar";

/** As ferramentas de publicar: a revisão é obrigatória para qualquer origem. */
export const FERRAMENTAS_DE_PUBLICAR = new Set(["mcp__lifeos__publicar_artefato"]);

/** Ferramentas internas do LifeOS que nunca pedem aprovação (só gravam dentro do LifeOS). */
export const SEMPRE_LIVRES = new Set([
  "mcp__lifeos__entregar",
  "mcp__lifeos__notificar",
  "mcp__lifeos__propor",
  "mcp__lifeos__acao_resultado",
  "Read",
  "Grep",
  "Glob",
  "TodoWrite",
]);

/** Casa um nome de ferramenta com uma regra (`mcp__srv__*`, `Bash(git log *)` só pelo nome da ferramenta). */
export function casa(ferramenta: string, regra: string): boolean {
  const nome = regra.replace(/\(.*\)$/, "");
  if (nome.endsWith("*")) return ferramenta.startsWith(nome.slice(0, -1));
  return ferramenta === nome;
}

export function colunaDe(ferramenta: string, c: ColunasDePermissao): Coluna {
  if (c.nunca.some((r) => casa(ferramenta, r))) return "nunca";
  if (FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) return "aprovacao";
  if (SEMPRE_LIVRES.has(ferramenta)) return "livre";
  if (c.livre.some((r) => casa(ferramenta, r))) return "livre";
  return "aprovacao";
}

export function decidir(origem: Origem, ferramenta: string, c: ColunasDePermissao): Veredito {
  const col = colunaDe(ferramenta, c);
  if (col === "nunca") return "negar";
  if (col === "livre") return "liberar";
  if (FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) return "esperar";
  return origem === "voce" || origem === "sugestao" ? "liberar" : "esperar";
}
