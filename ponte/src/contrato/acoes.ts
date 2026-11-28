import { z } from "zod";

/**
 * Ações diretas em integrações externas (decisão do usuário, 28/11/2026).
 *
 * O Google (Agenda, Gmail) e outras integrações falam **só pelo Claude**: pelos conectores do claude.ai
 * (`mcp__claude_ai_<servidor>__<ferramenta>`), que o Agent SDK carrega com o login do usuário. O SDK não permite
 * chamar uma ferramenta sem o modelo, então uma ação direta do usuário (arrastar um evento, arquivar um e-mail)
 * segue este caminho:
 *
 * 1. **Tela otimista**: o front muda o cache na hora (o evento já aparece no horário novo).
 * 2. **Fila**: `POST /api/acoes` grava a ação em `acoes_integracao` (SQLite) com estado `pendente`.
 * 3. **Lote**: depois de ~2 s sem ação nova, a ponte abre UMA execução curta da skill `/aplicar-acoes`
 *    (origem `voce`: o clique já é o ok, nada vai para Aprovações; modelo haiku; teto baixo; poucos turnos;
 *    `extra.ferramentas` (a opção `tools` do SDK, que restringe de verdade) só com as ferramentas do conector que o
 *    lote precisa + `mcp__lifeos__acao_resultado`; `allowedTools` sozinho só pré-aprova e não restringe).
 * 4. **Confirmação**: o Claude chama `mcp__lifeos__acao_resultado({ id, ok, externo_id?, erro? })` para cada ação.
 * 5. **Desfazer em falha**: ação que falhou (ou que ficou sem resultado no fim da execução) volta ao estado
 *    anterior no cache, com o toast de erro. O SSE avisa `recurso: "acoes"`.
 *
 * A leitura (o espelho de agenda e caixa no cofre) é uma rotina leve que o Claude roda ao abrir a tela e de tempos em
 * tempos, gravando em `agenda/` e `email/` (cache, não conteúdo do usuário).
 *
 * Esta é a exceção registrada à regra "tipo A nunca chama o modelo": para integrações, a ação é A na tela e B por
 * baixo. O que é só do cofre (tarefa, nota, diário, evento `local`) continua 100% tipo A.
 */

export const RecursoDeAcao = z.enum(["evento", "email", "agenda"]);

export const OperacaoDeAcao = z.enum([
  // agenda
  "evento.criar",
  "evento.mover",
  "evento.editar",
  "evento.apagar",
  "agenda.editar",
  // e-mail
  "email.arquivar",
  "email.lido",
  "email.estrela",
  "email.marcador",
  "email.mover",
  "email.adiar",
  "email.rascunho",
  "email.enviar",
]);
export type OperacaoDeAcao = z.infer<typeof OperacaoDeAcao>;

export const NovaAcao = z.object({
  op: OperacaoDeAcao,
  /** O id do objeto no LifeOS (evento, e-mail). */
  alvo: z.string(),
  /** O id no provedor, se já existe. */
  externo_id: z.string().nullable().optional(),
  /** Os campos novos (ex.: `{ inicio, fim }` ao mover; `{ escopo: "este" | "seguintes" | "todos" }` em séries). */
  dados: z.record(z.string(), z.unknown()).default({}),
  /** O estado de antes, para desfazer se falhar. */
  antes: z.record(z.string(), z.unknown()).default({}),
});
export type NovaAcao = z.infer<typeof NovaAcao>;

export const EstadoDaAcao = z.enum(["pendente", "enviada", "aplicada", "falhou", "desfeita"]);

export interface AcaoDeIntegracao extends NovaAcao {
  id: string;
  estado: z.infer<typeof EstadoDaAcao>;
  criada: number;
  execucao: string | null;
  erro: string | null;
}

/** O corpo de `mcp__lifeos__acao_resultado`. */
export const ResultadoDeAcao = z.object({
  id: z.string(),
  ok: z.boolean(),
  externo_id: z.string().optional(),
  erro: z.string().optional(),
});

/** Quanto esperar sem ação nova antes de abrir o lote. */
export const ESPERA_DO_LOTE_MS = 2000;
