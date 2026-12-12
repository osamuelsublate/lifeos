import type { SessaoApi } from "../../dominio/foco.ts";
import type { HabitoApi } from "../../dominio/habitos.ts";
import type { TarefaApi } from "../../dominio/tarefas.ts";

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

/**
 * As leituras de tarefas, hábitos e foco para o Claude (as ferramentas `tarefas_listar`, `habitos_listar` e
 * `foco_listar`): desde as ondas 6.3 e 6.4 elas moram no banco do LifeOS, e não mais em notas do cofre. Registradas
 * em `ctx.servicos` como "tarefas" (api/tarefas.ts), "habitos" e "foco" (api/habitos.ts).
 */
export interface LeitorDeTarefas {
  listar(filtro?: { lista?: string; feita?: boolean; de?: string; ate?: string }): Promise<TarefaApi[]>;
}
export interface LeitorDeHabitos {
  listar(op?: { arquivados?: boolean }): Promise<HabitoApi[]>;
  historico(dias?: number, op?: { arquivados?: boolean }): Promise<Record<string, Array<{ data: string; valor: number; conta: boolean }>>>;
}
export interface LeitorDeFoco {
  listar(de?: string, ate?: string): Promise<{ sessoes: SessaoApi[]; total: { pomos: number; minutos: number; sequencia: number } }>;
}
