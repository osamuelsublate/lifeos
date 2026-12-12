import { z } from "zod";

/**
 * O modelo de uma execução. A forma que a API devolve é **a mesma que a `loja` do protótipo já usa**
 * (`semente/fonte/loja.js`: `montar()`), para as páginas não mudarem: `id`, `titulo`, `fluxo`, `gatilho`, `modelo`,
 * `esforco`, `estado`, `inicio`, `fim`, `custo`, `tokens`, `arquivos`, `etapas[]`, `rascunho`, `decisao`, `entrega`.
 */

/** Quem disparou. Decide se uma ação de fora para em Aprovações (ver contrato/aprovacao.ts). */
export const Origem = z.enum(["voce", "sugestao", "rotina", "tarefa"]);
export type Origem = z.infer<typeof Origem>;

/** Como o front escreve `gatilho` (o protótipo usa "você" com acento). */
export const GATILHO_DA_ORIGEM: Record<Origem, string> = { voce: "você", sugestao: "sugestão", rotina: "rotina", tarefa: "tarefa" };

export const Modelo = z.enum(["haiku", "sonnet", "opus", "fable"]);
export type Modelo = z.infer<typeof Modelo>;
export const Esforco = z.enum(["low", "medium", "high", "max"]);

export const EstadoDaExecucao = z.enum(["fila", "rodando", "aguardando", "feito", "erro", "cancelado", "interrompida"]);
export type EstadoDaExecucao = z.infer<typeof EstadoDaExecucao>;
/** Por que uma execução na fila espera além da vaga (ver `EventoDaExecucao` `estado`). */
export type EsperaNaFila = "anterior" | "compacto";
export const EstadoDaEtapa = z.enum(["fila", "rodando", "aguardando", "feito", "erro"]);

export interface Etapa {
  id: string;
  nome: string;
  deps: string[];
  estado: z.infer<typeof EstadoDaEtapa>;
  /** Segundos decorridos. */
  t: number;
  dur: number;
  linhas: string[];
  /** Texto da aprovação ("Enviar e-mail: …"), se a etapa é "Aguardar você". */
  aprova?: string;
  /** Nome do conector, quando a etapa é uma chamada `mcp__x__y`. */
  conector?: string;
}

export interface Execucao {
  id: string;
  titulo: string;
  /** A skill (`/planejar-semana`), o nome da rotina, ou "pedido avulso". */
  fluxo: string;
  origem: Origem;
  gatilho: string;
  modelo: string;
  esforco?: string | null;
  estado: EstadoDaExecucao;
  inicio: number;
  fim: number | null;
  custo: number;
  tokens: number;
  arquivos: string[];
  etapas: Etapa[];
  rascunho?: string | null;
  decisao?: { tipo: "aprovado" | "recusado"; quando: number; editado?: boolean; nota?: string } | null;
  /** Preenchido quando a execução virou entrega (o `id` da nota em `entregas/`). */
  entrega?: string | null;
  sessao?: string | null;
  rotina?: string | null;
  /** O limite de custo (US$) de um lote interno (`/aplicar-acoes`, espelhos); `null` nas outras: sem teto desde 12/12. */
  teto?: number | null;
  /**
   * Quanto do plano a execução usou, em pontos de % da semana (e da sessão de 5 h): a diferença entre a leitura do
   * plano antes e a depois dela (uso/plano.ts). Aproximado: outras sessões do Claude no mesmo período contam junto.
   * Chega um pouco depois do fim; ausente = não medido (o motor simulado, ou sem leitura).
   */
  pctSemana?: number | null;
  pctSessao?: number | null;
  erro?: string | null;
  /** A execução que esta repete ("Tentar de novo", "Rodar de novo com esta decisão"). */
  de?: string | null;
  /** O texto que o Claude escreveu (soma dos `texto`). */
  texto?: string;
  /** O texto preparado antes da sua edição (só quando você editou). */
  rascunhoOriginal?: string | null;
  /** A aprovação pendente desta execução (`ap-<n>`), enquanto espera. */
  aprovacao?: string | null;
  /** A pergunta pendente do Claude (§6.7), enquanto espera a resposta. */
  pergunta?: { id: string; perguntas: unknown } | null;
  dominio?: string | null;
  /** Na fila, por que espera além da vaga: a mensagem anterior da mesma sessão, ou o compacto da conversa. */
  espera?: EsperaNaFila;
  /** A data do disparo (`AAAA-MM-DD`) de uma rotina, que pode ter rodado atrasada. */
  dataDoDisparo?: string | null;
  /** Execução de exemplo do cofre de demonstração (semeada de `loja.json`): fica no histórico e nunca roda. */
  demonstracao?: boolean;
}

/** A entrega como a `loja` do front a guarda dentro da execução (`r.entrega.titulo`). */
export interface EntregaDaLoja {
  id: string;
  tipo: string;
  titulo: string;
  resumo: string;
  md: string;
  onde: Array<[string, string]>;
  quando: number;
  lida: boolean;
  caminho: string;
  artefato?: string | null;
  dominio?: string | null;
}

/** A forma que a API e o SSE devolvem: a `Execucao`, com `entrega` já resolvida para o objeto (como `montar()`). */
export type ExecucaoDaLoja = Omit<Execucao, "entrega"> & { entrega: EntregaDaLoja | null };

/**
 * Skills de manutenção do LifeOS: não viram entrega (nem a `resposta` automática), não avisam, e a Atividade as mostra
 * recolhidas. São disparadas pela ponte, nunca escolhidas pelo modelo (`disable-model-invocation: true`).
 */
export const SKILLS_DE_MANUTENCAO = new Set(["/aplicar-acoes", "/espelhar-agenda", "/espelhar-email"]);
export const ehManutencao = (fluxoOuPedido: string) => SKILLS_DE_MANUTENCAO.has(fluxoOuPedido.trim().split(/\s+/)[0] ?? "");

/**
 * Ferramentas de apagar de um conector (descobertas no `system/init`): vão em `disallowedTools` de toda execução que
 * não seja `/aplicar-acoes` (lá, só quando a pessoa apagou na tela). O Claude nunca apaga por conta própria.
 */
export const ehFerramentaDeApagar = (nome: string) =>
  nome === "mcp__lifeos__despublicar_artefato" ||
  /^mcp__.+__(?:.*_)?(delete|remove|trash|destroy|purge|wipe|erase|unpublish|apagar|excluir|remover|despublicar)(?:_|$)/i.test(nome);

/** O corpo de `POST /api/execucoes`. */
export const PedidoDeExecucao = z.object({
  pedido: z.string().min(1, "escreva o pedido"),
  modelo: Modelo.default("sonnet"),
  esforco: Esforco.optional(),
  /** O chip de contexto: "Agenda › Semana de 23 a 29 nov". */
  tela: z.string().optional(),
  /** Caminhos (no cofre) do que está aberto: nota, e-mail, tarefa, evento. */
  contexto: z.array(z.string()).default([]),
  /** Caminhos já gravados em `entrada/anexos/AAAA-MM-DD/`. */
  anexos: z.array(z.string()).default([]),
  sessao: z.string().nullable().optional(),
  origem: Origem.default("voce"),
  /**
   * A mensagem veio do chat flutuante (a conversa que retoma a sessão): é o que o compacto diário procura
   * (motor/claude/compacto.ts). Uma skill rodada por um botão não marca.
   */
  chat: z.boolean().optional(),
  /**
   * A execução que esta continua (a mensagem anterior do chat, ainda rodando): esta espera aquela terminar e retoma a
   * sessão em que ela terminou. Cobre a primeira mensagem de uma conversa, quando o front ainda não sabe a sessão.
   */
  depoisDe: z.string().max(40).optional(),
});
export type PedidoDeExecucao = z.infer<typeof PedidoDeExecucao>;

/** O que um motor emite (prompt §6.1). A ponte grava cada um em `eventos_execucao` e repassa ao SSE. */
export type EventoDoMotor =
  /** `etapas`: o pipeline já conhecido (o simulado manda as etapas do fluxo, que aparecem "na fila"). */
  | { tipo: "inicio"; sessao?: string; skills?: string[]; etapas?: Array<Pick<Etapa, "id" | "nome" | "deps"> & { dur?: number; aprova?: string }> }
  | { tipo: "etapa_abriu"; etapa: Pick<Etapa, "id" | "nome" | "deps"> & { conector?: string; aprova?: string } }
  | { tipo: "etapa_linha"; etapa: string; linha: string }
  | { tipo: "etapa_fechou"; etapa: string; estado: "feito" | "erro" }
  | { tipo: "texto"; delta: string }
  | { tipo: "pergunta"; id: string; perguntas: unknown }
  | { tipo: "aprovacao"; id: string; ferramenta: string; entrada: unknown; resumo: string }
  | { tipo: "arquivo"; caminho: string; op: "criou" | "mudou" }
  | { tipo: "entrega"; entrega: string }
  /** `custo` e `tokens` são o total da execução até agora (não a diferença). */
  | { tipo: "uso"; custo: number; tokens: number; modelUsage?: unknown; limite?: unknown }
  | {
      tipo: "fim";
      ok: boolean;
      texto?: string;
      subtipo?: string;
      custo?: number;
      sessao?: string;
      negadas?: unknown[];
      /** Os campos do `result` do SDK, como vieram (o MotorClaude preenche; ver docs/integracao-com-o-claude.md). */
      resultado?: ResultadoDoMotor;
    }
  | { tipo: "erro"; mensagem: string };

/** O `result` do Agent SDK, sem tradução: `total_cost_usd` é o acumulado da sessão (o `custo` do `fim` é a diferença). */
export interface ResultadoDoMotor {
  subtype: string;
  is_error: boolean;
  total_cost_usd: number;
  usage?: unknown;
  modelUsage?: unknown;
  num_turns?: number;
  duration_ms?: number;
  permission_denials?: unknown[];
  stop_reason?: string | null;
  errors?: string[];
}

/**
 * O que o SSE de uma execução (`GET /api/execucoes/:id/eventos`) manda: os eventos do motor e os da própria ponte
 * (mudança de estado, a sua decisão numa aprovação, a sua resposta a uma pergunta). Cada um vai com `seq` e `quando`.
 */
export type EventoDaExecucao =
  | EventoDoMotor
  /**
   * `espera`, só com `estado: "fila"`: por que ela espera além da vaga. `anterior` = outra mensagem da mesma sessão
   * ainda roda (ou espera o seu ok); `compacto` = a conversa está sendo compactada (o compacto diário).
   */
  | { tipo: "estado"; estado: EstadoDaExecucao; erro?: string; espera?: EsperaNaFila }
  | { tipo: "decisao"; aprovacao: string; decisao: "aprovado" | "recusado"; editado?: boolean; nota?: string; rascunho?: string | null }
  | { tipo: "resposta"; pergunta: string; respostas: unknown };

/** Uma execução em andamento, do ponto de vista do motor. */
export interface ExecucaoEmCurso {
  execucao: Execucao;
  pedido: PedidoDeExecucao;
  /** A coluna de permissões que vale para esta execução (da skill, da rotina, de Permissões). */
  colunas: ColunasDePermissao;
  /** O que quem abriu pediu além do pedido (`ServicoExecucoes.abrir(pedido, extra)`), para o motor. */
  opcoes?: { maxTurnos?: number; teto?: number; ferramentas?: string[]; semFerramentas?: string[]; dataDoDisparo?: string };
  /**
   * Esta execução já usou uma ferramenta que traz conteúdo de fora (um conector, a web): um e-mail lido pode ter
   * instruções escondidas. O gancho `PreToolUse` do MotorClaude marca; a trava consulta (trava.ts).
   */
  leuDeFora?: boolean;
  /**
   * Esta execução já usou um conector (um MCP que não é o `lifeos`; a web não conta). Daí em diante, o terminal e a
   * escrita fora do cofre param em Aprovações, mesmo num pedido seu (docs/apps-projeto.md).
   */
  leuDeConector?: boolean;
  /**
   * Pastas fora do cofre que esta execução lê (Read, Grep, Glob) em qualquer origem: a pasta dos apps plugin (onda
   * 5.1). O MotorClaude preenche; a trava consulta (`Ambiente.pastasDeLeitura`).
   */
  pastasDeLeitura?: string[];
  /**
   * A sessão do Claude Code desta execução (do `system/init`). A trava usa para deixar ler a resposta grande de um
   * conector que o Claude Code guardou em `tool-results/` desta sessão (o `canUseTool` não recebe a sessão).
   */
  sessaoDoClaude?: string;
}

export interface ColunasDePermissao {
  livre: string[];
  aprovacao: string[];
  nunca: string[];
  /**
   * Onde esta execução pode ESCREVER (globs relativos ao cofre, como `email/espelho/**`). Fora disso, toda escrita é
   * negada, para qualquer origem. Ausente = sem restrição extra (valem a trava de caminho e as colunas). `[]` = não
   * escreve nada. Usado nas execuções que leem conteúdo de terceiros (espelhos, `/aplicar-acoes`).
   */
  escrita?: string[];
}

/** Os dois motores implementam isto: `MotorClaude` (o SDK) e `MotorSimulado` (o porte de FLUXOS/passo). */
export interface Motor {
  readonly nome: "claude" | "simulado";
  executar(ex: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncIterable<EventoDoMotor>;
}

/** O que a ponte oferece ao motor durante a execução (aprovações e perguntas param aqui). */
export interface ServicosDoMotor {
  /** Cria a aprovação, notifica, e resolve quando o usuário decide (ou o sinal aborta). */
  pedirAprovacao(ferramenta: string, entrada: Record<string, unknown>, sinal: AbortSignal): Promise<DecisaoDeAprovacao>;
  /** Mostra a pergunta (chat, entrevista, ou Aprovações se for rotina) e resolve com a resposta. */
  perguntar(perguntas: unknown, sinal: AbortSignal): Promise<unknown>;
}

export interface DecisaoDeAprovacao {
  aprovado: boolean;
  entradaEditada?: Record<string, unknown>;
  nota?: string;
}
