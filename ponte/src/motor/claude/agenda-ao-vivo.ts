import { escritaNaAgenda } from "../../integracoes/espelho-agenda.ts";

/**
 * Acompanha, nas mensagens do Agent SDK, as chamadas que escrevem no Google Agenda por um conector (`create_event`,
 * `update_event`, `delete_event`…): o `tool_use` traz a entrada; o `tool_result`, a resposta do Google. Cada escrita
 * que deu certo vai para `refletir` (o espelho grava na hora: uso real de 30/11, o chat mudou a reunião no Google e a
 * Agenda do LifeOS continuou mostrando o horário velho). Vale também para as chamadas de dentro de um subagente.
 */
export class ObservadorDaAgenda {
  private readonly chamadas = new Map<string, { nome: string; entrada: unknown }>();

  constructor(private readonly refletir: (ferramenta: string, entrada: unknown, resposta: unknown) => Promise<unknown>) {}

  async mensagem(m: unknown): Promise<void> {
    const msg = m as { type?: string; message?: { content?: unknown } } | null;
    const blocos = Array.isArray(msg?.message?.content) ? (msg!.message!.content as Array<Record<string, unknown>>) : [];
    if (msg?.type === "assistant") {
      for (const b of blocos)
        if (b?.type === "tool_use" && typeof b.name === "string" && typeof b.id === "string" && escritaNaAgenda(b.name)) this.chamadas.set(b.id, { nome: b.name, entrada: b.input });
      return;
    }
    if (msg?.type !== "user") return;
    for (const b of blocos) {
      if (b?.type !== "tool_result" || typeof b.tool_use_id !== "string") continue;
      const c = this.chamadas.get(b.tool_use_id);
      if (!c) continue;
      this.chamadas.delete(b.tool_use_id);
      if (b.is_error === true) continue;
      try {
        await this.refletir(c.nome, c.entrada, b.content);
      } catch {
        /* o espelho ao vivo é extra: a cópia do fim da execução confere */
      }
    }
  }
}
