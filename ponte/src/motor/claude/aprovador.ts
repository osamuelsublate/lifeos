import type { CanUseTool, PermissionResult } from "@anthropic-ai/claude-agent-sdk";
import { FERRAMENTAS_DE_PUBLICAR } from "../../contrato/aprovacao.ts";
import type { ExecucaoEmCurso, ServicosDoMotor } from "../../contrato/execucao.ts";
import { resumoDaAcao } from "./nomes.ts";
import { decidirNaExecucao } from "./trava.ts";

/**
 * O `canUseTool` do MotorClaude (prompt §6.4 e §6.7), conferido em
 * https://code.claude.com/docs/en/agent-sdk/user-input.md (28/11/2026):
 *
 * - assinatura `(toolName, input, { signal, toolUseID, suggestions, … }) => Promise<PermissionResult>`;
 * - liberar = `{ behavior: "allow", updatedInput }`; negar = `{ behavior: "deny", message }` (o Claude lê a mensagem);
 * - `AskUserQuestion` chega aqui com `{ questions: [{ question, header, options: [{ label, description }],
 *   multiSelect }] }` e a resposta volta como `updatedInput: { questions, answers: { [question]: label | label[] } }`
 *   (ou `response` com uma resposta livre que não responde a nenhuma pergunta).
 *
 * Só chega aqui o que nada decidiu antes (ganchos, `deny`, `ask`, modo, `allow`): por isso o que pede aprovação nunca
 * entra em `allowedTools`. A decisão em si é `decidirCom()` do contrato (a mesma do MotorSimulado), com o caminho da
 * entrada já resolvido (links simbólicos) e as restrições da execução antes (Bash, apagar, lote; ver trava.ts).
 */

export interface AvisosDoAprovador {
  aoPerguntar(toolUseId: string, perguntas: unknown): void;
  aoPedirAprovacao(toolUseId: string, ferramenta: string, entrada: Record<string, unknown>, resumo: string): void;
  aoDecidir(toolUseId: string, aprovado: boolean, nota?: string): void;
}

/**
 * Licenças de publicar: o `canUseTool` registra uma a cada publicação aprovada em Aprovações, e o handler de
 * `publicar_artefato` gasta uma. Assim, mesmo que uma regra `allow` de um settings pule o `canUseTool`, nada sai sem
 * a revisão (defesa em profundidade; a primeira barreira é o `permission_policy: "always_ask"` da ferramenta).
 */
export class Licencas {
  private n = new Map<string, number>();
  conceder(ferramenta: string) {
    this.n.set(ferramenta, (this.n.get(ferramenta) ?? 0) + 1);
  }
  gastar(ferramenta: string): boolean {
    const k = this.n.get(ferramenta) ?? 0;
    if (k <= 0) return false;
    this.n.set(ferramenta, k - 1);
    return true;
  }
}

export function criarAprovador(ex: ExecucaoEmCurso, raiz: string, servicos: ServicosDoMotor, avisos: AvisosDoAprovador, licencas: Licencas): CanUseTool {
  return async (ferramenta, entrada, opcoes): Promise<PermissionResult> => {
    const { signal, toolUseID } = opcoes;

    if (ferramenta === "AskUserQuestion") {
      const perguntas = (entrada as { questions?: unknown }).questions ?? [];
      avisos.aoPerguntar(toolUseID, perguntas);
      const resposta = await servicos.perguntar(perguntas, signal);
      const r = respostaDoUsuario(resposta);
      if (!r) return { behavior: "deny", message: "A pessoa não respondeu à pergunta. Siga com a melhor suposição e diga qual foi." };
      return { behavior: "allow", updatedInput: { ...entrada, questions: perguntas, ...r } };
    }

    const d0 = decidirNaExecucao(ex, ferramenta, entrada, raiz);
    if (d0.veredito === "negar") return { behavior: "deny", message: d0.motivo ?? "Bloqueado para esta execução." };
    if (d0.veredito === "liberar") return { behavior: "allow", updatedInput: entrada };

    const resumo = resumoDaAcao(ferramenta, entrada);
    avisos.aoPedirAprovacao(toolUseID, ferramenta, entrada, resumo);
    const d = await servicos.pedirAprovacao(ferramenta, entrada, signal);
    avisos.aoDecidir(toolUseID, d.aprovado, d.nota);
    if (!d.aprovado) return { behavior: "deny", message: d.nota ? `Recusado pela pessoa: ${d.nota}` : "Recusado pela pessoa. Nada foi feito." };
    if (FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) licencas.conceder(ferramenta);
    // "aprovar com edição": a versão editada é a que roda
    return { behavior: "allow", updatedInput: d.entradaEditada ?? entrada };
  };
}

/**
 * O que `servicos.perguntar` devolve vira o `answers` do `AskUserQuestion`. Aceita `{ answers, response? }` ou só o
 * objeto das respostas (`{ "<pergunta>": "<rótulo>" }`). `null`/`undefined` = sem resposta.
 */
export function respostaDoUsuario(r: unknown): { answers: Record<string, string | string[]>; response?: string } | null {
  if (r === null || r === undefined) return null;
  if (typeof r === "string") return { answers: {}, response: r };
  if (typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  if ("answers" in o || "response" in o) {
    const answers = (o.answers && typeof o.answers === "object" ? o.answers : {}) as Record<string, string | string[]>;
    return typeof o.response === "string" ? { answers, response: o.response } : { answers };
  }
  return { answers: o as Record<string, string | string[]> };
}
