/** Pega o serviço de outra frente, ou `undefined` se ela ainda não o registrou (o motor trata a ausência). */
export function talvez<T>(ctx: { servicos: Map<string, unknown> }, chave: string): T | undefined {
  return ctx.servicos.get(chave) as T | undefined;
}

/** A interface mínima do serviço de tarefas (frente domínio), registrado em `ctx.servicos.set("tarefas", …)`. */
export interface ServicoTarefas {
  /** Valida pelo schema `Tarefa` (contrato/notas.ts), grava em `tarefas/` e devolve o id. */
  criar(dados: Record<string, unknown>, autor?: { tipo: "execucao"; id: string; titulo: string }): Promise<{ id: string; caminho?: string }>;
  atualizar(id: string, mudancas: Record<string, unknown>, autor?: { tipo: "execucao"; id: string; titulo: string }): Promise<{ id: string; caminho?: string }>;
}
