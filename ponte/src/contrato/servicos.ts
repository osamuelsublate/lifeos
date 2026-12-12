import type { AcaoDeIntegracao, NovaAcao } from "./acoes.ts";
import type { ColunasDePermissao, DecisaoDeAprovacao, Execucao, PedidoDeExecucao } from "./execucao.ts";
import type { Validacao } from "./notas.ts";

/**
 * As interfaces entre os módulos da ponte. Cada módulo implementa a sua e se registra em `ctx.servicos` com a chave
 * indicada; quem usa pega por `servico<T>(ctx, "chave")`. Assim as frentes trabalham em paralelo: nos testes, use um
 * dublê que implemente a interface.
 */

/** `ctx.servicos.get("cofre")` — frente cofre. Todo caminho é relativo à raiz do cofre, com `/`. */
export interface ServicoCofre {
  readonly raiz: string;
  /** Resolve e confere que fica dentro do cofre (sem `..`, link simbólico para fora, `.git/`). Lança se não. */
  resolver(caminho: string): string;
  existe(caminho: string): Promise<boolean>;
  lerNota(caminho: string): Promise<NotaLida>;
  /** Grava (cria ou substitui), valida o frontmatter, emite `muda` e agenda o commit agrupado do usuário. */
  gravarNota(caminho: string, nota: { fm: Record<string, unknown>; corpo: string }, autor?: Autor): Promise<NotaLida>;
  lerTexto(caminho: string): Promise<string>;
  gravarTexto(caminho: string, texto: string, autor?: Autor): Promise<void>;
  /** Acrescenta uma linha a um `.jsonl` (registros de hábitos e foco). */
  acrescentarLinha(caminho: string, obj: unknown, autor?: Autor): Promise<void>;
  listar(pasta: string, opcoes?: { recursivo?: boolean; extensao?: string }): Promise<string[]>;
  /** Mover/renomear reescreve as ligações `[[...]]` que apontam para a nota, num único commit. */
  mover(de: string, para: string, autor?: Autor): Promise<{ reescritas: string[] }>;
  /** Manda para `.lixeira/` (nada se apaga de verdade). Recusa o `CLAUDE.md` da raiz. */
  excluir(caminho: string, autor?: Autor): Promise<{ idLixeira: string }>;
  restaurar(idLixeira: string, autor?: Autor): Promise<{ caminho: string }>;
}

export type Autor = { tipo: "voce" } | { tipo: "execucao"; id: string; titulo: string };

export interface NotaLida {
  caminho: string;
  fm: Record<string, unknown>;
  corpo: string;
  validacao: Validacao;
  /** As ligações `[[...]]` do corpo, já resolvidas para caminhos quando possível. */
  ligacoes: string[];
  mtime: number;
  /** Nota que pertence a um app: só a skill dona escreve. */
  donoApp?: string | null;
}

/** `ctx.servicos.get("git")` — frente cofre. */
export interface ServicoGit {
  /** Commit de uma execução: assunto "<skill ou pedido> · execução #<n>" + trailer `LifeOS-Execucao: <id>`. */
  /** Com `estado: "cancelado"`, o assunto ganha "(cancelada)": o que a execução escreveu antes de parar também entra. */
  commitDaExecucao(ex: Pick<Execucao, "id" | "titulo" | "fluxo"> & Partial<Pick<Execucao, "estado">>): Promise<string | null>;
  /** Commits agrupados do usuário: um a cada 30 s de silêncio, assunto "você: <resumo>". */
  marcarMudancaDoUsuario(caminho: string, resumo: string): void;
  log(caminho?: string, limite?: number): Promise<CommitResumo[]>;
  mostrar(commit: string): Promise<{ commit: CommitResumo; diff: string }>;
}

export interface CommitResumo {
  hash: string;
  assunto: string;
  autor: string;
  quando: string;
  execucao: string | null;
  arquivos: string[];
}

/** `ctx.servicos.get("indice")` — frente índice. */
export interface ServicoIndice {
  reindexar(): Promise<{ notas: number; ms: number }>;
  atualizar(caminho: string): Promise<void>;
  remover(caminho: string): Promise<void>;
  buscar(q: string, filtros?: Record<string, unknown>): Promise<Array<{ caminho: string; titulo: string; trecho: string }>>;
  ligacoesDeVolta(caminho: string): Promise<string[]>;
}

/** `ctx.servicos.get("execucoes")` — frente execuções. */
export interface ServicoExecucoes {
  /** Abre uma execução (entra na fila; no máximo 2 rodando). */
  abrir(
    pedido: PedidoDeExecucao,
    extra?: {
      rotina?: string;
      /** Só os lotes internos (`/aplicar-acoes`, espelhos) passam teto e turnos; desde 12/12 nenhuma outra execução tem. */
      teto?: number;
      maxTurnos?: number;
      /**
       * Restringe as ferramentas que o Claude VÊ (opção `tools` do SDK). `allowedTools` só pré-aprova e não
       * restringe; por isso o lote `/aplicar-acoes` usa isto. Sem isto, valem as ferramentas padrão.
       */
      ferramentas?: string[];
      /** Tira ferramentas do contexto (opção `disallowedTools`), além das da coluna "nunca". */
      semFerramentas?: string[];
      /** A data do disparo (`AAAA-MM-DD`), para a rotina atrasada trabalhar sobre o dia certo. */
      dataDoDisparo?: string;
      /** As colunas de permissão da rotina (agendador). Sem isto, vale a de Permissões/da skill. */
      colunas?: ColunasDePermissao;
      /** Quem disparou, como a Atividade mostra (ex.: `app Exemplo`, a API dos apps); sem isto, o da origem. */
      gatilho?: string;
    },
  ): Execucao;
  obter(id: string): Execucao | undefined;
  /** Opcional: as execuções mais recentes, da mais nova para a mais antiga (histórico de skills e rotinas). */
  listar?(filtro?: { fluxo?: string; rotina?: string; limite?: number }): Execucao[];
  cancelar(id: string): boolean;
  /** Resolve quando a execução termina (feito, erro, cancelado, interrompida). */
  esperar(id: string): Promise<Execucao>;
}

/** `ctx.servicos.get("aprovacoes")` — frente execuções. */
export interface ServicoAprovacoes {
  criarEEsperar(ex: Execucao, ferramenta: string, entrada: Record<string, unknown>, sinal: AbortSignal): Promise<DecisaoDeAprovacao>;
}

/** `ctx.servicos.get("entregas")` — frente execuções. Grava em `entregas/AAAA-MM-DD-<slug>.md` e emite `entrega`. */
export interface ServicoEntregas {
  criar(e: {
    execucao: string;
    tipo: string;
    titulo: string;
    resumo: string;
    md: string;
    onde?: Array<[string, string]>;
    /** O slug de um artefato para mostrar embutido na entrega. */
    artefato?: string | null;
    dominio?: string | null;
  }): Promise<{ id: string; caminho: string }>;
}

/** `ctx.servicos.get("notificacoes")`. */
export interface ServicoNotificacoes {
  criar(n: { txt: string; rota?: string; tipo?: string }): void;
}

/** `ctx.servicos.get("propostas")` — triagem e caixa de entrada. */
export interface ServicoPropostas {
  criar(p: { tipo: TipoDeProposta; alvo?: string; motivo: string; dados: Record<string, unknown>; execucao: string }): string;
}

/** Os tipos de proposta (convenção em `cofre-modelo/CLAUDE.md`); `evento` = evento proposto na Agenda (tracejado). */
export const TIPOS_DE_PROPOSTA = ["destino", "ligar", "nota_nova", "duplicada", "solta", "continuar", "rever", "evento"] as const;
export type TipoDeProposta = (typeof TIPOS_DE_PROPOSTA)[number];
/** `ctx.servicos.get("acoes")` — frente integrações (ver contrato/acoes.ts). */
export interface ServicoAcoes {
  enfileirar(a: NovaAcao): AcaoDeIntegracao;
  /**
   * `execucao`: a execução que confirma (a ferramenta `mcp__lifeos__acao_resultado` sempre manda). Com ela, só vale
   * para uma ação `enviada` naquele lote; sem ela (código da própria ponte), vale para qualquer ação aberta.
   */
  resultado(r: { id: string; ok: boolean; externo_id?: string; erro?: string }, execucao?: string): void;
}

/**
 * `ctx.servicos.get("conectores:descobertos")` — frente motor-claude. As ferramentas (`tools`) do último
 * `system/init`, com quando chegaram. Inclui as dos conectores do claude.ai (`mcp__claude_ai_<servidor>__<ferramenta>`)
 * e as do `.mcp.json`. Se o serviço não existe, a lista vale vazia (nenhum conector).
 */
export interface ConectoresDescobertos {
  ferramentas(): string[];
  /** Quando a lista chegou (ms desde 1970), ou `null` se nunca chegou. */
  readonly atualizadoEm: number | null;
  /** Quando a descoberta que espera os conectores do claude.ai rodou por último (o init não conta). */
  readonly descobertoEm?: number | null;
  /** Os servidores MCP com o estado (`connected`, `needs-auth`, `failed`…), da última descoberta. */
  servidores?(): Array<{ name: string; status: string }>;
  /** Relê os conectores sem chamar o modelo (o MotorClaude tem; o simulado não). */
  atualizar?(): Promise<{ ferramentas: string[] }>;
}

/**
 * `ctx.servicos.get("espelhos")` — frente integrações. O cache que o Claude grava no cofre a partir dos conectores
 * (`agenda/espelho/AAAA-MM.json`, `email/espelho/caixa.json`).
 */
export interface ServicoEspelhos {
  /** O conteúdo de `agenda/espelho/<mes>.json` (`mes` = `AAAA-MM`), ou `null` se ainda não há espelho do mês. */
  lerAgenda(mes: string): Promise<unknown | null>;
  /** Abre `/espelhar-agenda` ou `/espelhar-email`, com trava (nunca dois iguais) e intervalo mínimo. */
  atualizar(recurso: "agenda" | "email", motivo?: "abrir" | "manual" | "mudanca"): Promise<ResultadoDaAtualizacao>;
  /**
   * Uma execução escreveu no Google Agenda por um conector: o espelho grava na hora o evento que o Google devolveu, e
   * uma cópia nova confere tudo quando a execução acaba. `true` se algum arquivo do espelho mudou agora.
   */
  refletirNaAgenda?(ferramenta: string, entrada: unknown, resposta: unknown, execucao: string): Promise<boolean>;
  /** As escritas nos arquivos do espelho da agenda, uma de cada vez (a ao vivo e a da cópia). */
  naFilaDaAgenda?<T>(f: () => Promise<T>): Promise<T>;
  /** Já dentro da fila: reaplica as mudanças ao vivo que vieram depois de `desde` (ms). */
  reaplicarAoVivo?(desde: number, autor: Autor): Promise<boolean>;
}

export interface ResultadoDaAtualizacao {
  /** A execução aberta agora, ou a que já estava rodando. */
  execucao: string | null;
  /** `aberta` (nova), `rodando` (já havia uma), `recente` (dentro do intervalo), `sem_conector`. */
  situacao: "aberta" | "rodando" | "recente" | "sem_conector";
  mensagem?: string;
  ultima: number | null;
  proxima: number | null;
}

/**
 * `ctx.servicos.get("tarefas")` — frente domínio. O servidor MCP do Claude cria e muda tarefas por aqui (validado pelo
 * schema `Tarefa`). Os campos aceitam os nomes do cofre (`titulo`, `lista`, `data`, `hora`, `subtarefas`…) ou os do
 * front (`txt`, `dominio`, `dia`, `inicio`, `sub`…). Devolve a tarefa na forma da API (`GET /api/tarefas`).
 */
export interface ServicoTarefas {
  criar(campos: Record<string, unknown>, autor?: Autor): Promise<Record<string, unknown>>;
  atualizar(id: string, campos: Record<string, unknown>, autor?: Autor): Promise<Record<string, unknown>>;
}

/** `ctx.servicos.get("semente")` — gera o cofre de demonstração (frente semente; quem usa é a instalação). */
export interface ServicoSemente {
  /** Gera o cofre de demonstração em `destino` (que precisa estar vazio) e faz o commit inicial. */
  gerar(destino: string, opcoes?: { semVolume?: boolean; hoje?: string }): Promise<{
    destino: string; hoje: string; deslocamento: number; volume: boolean; arquivos: number; notas: number;
    porTipo: Record<string, number>; ms: number;
  }>;
}

/** O que `semear()` e `reiniciar()` da demonstração devolvem. */
export interface ResultadoDaSemeadura {
  semeado: boolean;
  /** Por que não semeou (cofre comum, já semeado, ids ocupados). */
  motivo?: string;
  execucoes?: number;
  entregas?: number;
  aprovacoes?: number;
  notificacoes?: number;
}

/**
 * `ctx.servicos.get("demonstracao")` — frente demonstração operacional. Grava no SQLite o estado operacional do cofre
 * de demonstração (`.lifeos/demonstracao/loja.json`): execuções com os ids do protótipo, aprovações, notificações e
 * entregas. `semear()` é idempotente e nunca mexe num cofre comum; `reiniciar()` (a "zona de perigo" de
 * Configurações) apaga a demonstração e o que foi criado nela, e semeia de novo.
 */
export interface ServicoDemonstracao {
  ehDemonstracao(): boolean;
  semear(): ResultadoDaSemeadura;
  reiniciar(): ResultadoDaSemeadura;
}

export function servico<T>(ctx: { servicos: Map<string, unknown> }, chave: string): T {
  const s = ctx.servicos.get(chave);
  if (!s) throw new Error(`Serviço "${chave}" não registrado`);
  return s as T;
}
