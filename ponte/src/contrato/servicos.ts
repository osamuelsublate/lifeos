import type { AcaoDeIntegracao, NovaAcao } from "./acoes.ts";
import type { DecisaoDeAprovacao, Execucao, PedidoDeExecucao } from "./execucao.ts";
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
  commitDaExecucao(ex: Pick<Execucao, "id" | "titulo" | "fluxo">): Promise<string | null>;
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
  abrir(pedido: PedidoDeExecucao, extra?: { rotina?: string; teto?: number; maxTurnos?: number; allowedTools?: string[] }): Execucao;
  obter(id: string): Execucao | undefined;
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
    dominio?: string | null;
  }): Promise<{ id: string; caminho: string }>;
}

/** `ctx.servicos.get("notificacoes")`. */
export interface ServicoNotificacoes {
  criar(n: { txt: string; rota?: string; tipo?: string }): void;
}

/** `ctx.servicos.get("propostas")` — triagem e caixa de entrada. */
export interface ServicoPropostas {
  criar(p: { tipo: "destino" | "ligacao" | "nota_nova" | "evento"; alvo?: string; dados: Record<string, unknown>; execucao: string }): string;
}

/** `ctx.servicos.get("acoes")` — frente integrações (ver contrato/acoes.ts). */
export interface ServicoAcoes {
  enfileirar(a: NovaAcao): AcaoDeIntegracao;
  resultado(r: { id: string; ok: boolean; externo_id?: string; erro?: string }): void;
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
}

/**
 * `ctx.servicos.get("espelhos")` — frente integrações. O cache que o Claude grava no cofre a partir dos conectores
 * (`agenda/espelho/AAAA-MM.json`, `email/espelho/caixa.json`).
 */
export interface ServicoEspelhos {
  /** O conteúdo de `agenda/espelho/<mes>.json` (`mes` = `AAAA-MM`), ou `null` se ainda não há espelho do mês. */
  lerAgenda(mes: string): Promise<unknown | null>;
  /** Abre `/espelhar-agenda` ou `/espelhar-email`, com trava (nunca dois iguais) e intervalo mínimo. */
  atualizar(recurso: "agenda" | "email", motivo?: "abrir" | "manual"): Promise<ResultadoDaAtualizacao>;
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

export function servico<T>(ctx: { servicos: Map<string, unknown> }, chave: string): T {
  const s = ctx.servicos.get(chave);
  if (!s) throw new Error(`Serviço "${chave}" não registrado`);
  return s as T;
}
