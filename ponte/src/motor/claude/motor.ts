import type { McpServerStatus, Options, SDKMessage, SDKResultMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { ConectoresDescobertos, ServicoEspelhos } from "../../contrato/servicos.ts";
import { ObservadorDaAgenda } from "./agenda-ao-vivo.ts";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { listarAppsDoClaude, type AppDoClaude } from "../../apps/claude-app.ts";
import type { EventoDoMotor, ExecucaoEmCurso, Motor, ServicosDoMotor } from "../../contrato/execucao.ts";
import type { Contexto } from "../../nucleo/contexto.ts";
import { origemDosArtefatos } from "../../nucleo/config.ts";
import { casa, FERRAMENTAS_DE_PUBLICAR, FERRAMENTAS_DE_TERMINAL } from "../../contrato/aprovacao.ts";
import { ehFerramentaDeApagar } from "../../contrato/execucao.ts";
import { criarAprovador, criarPedidoDeAprovacao, DecisoesDaChamada, Licencas, type AvisosDoAprovador } from "./aprovador.ts";
import { conectoresDescobertos, TradutorDoStream } from "./etapas.ts";
import { criarServidorLifeos, FERRAMENTAS_DO_LIFEOS } from "./ferramentas.ts";
import { Fila } from "./fila.ts";
import { criarGanchos } from "./ganchos.ts";
import { comandoEquivalente, montarAppend, montarPrompt } from "./prompt.ts";
import { executorPadrao, type Executor } from "./publicar.ts";
import { armazemEmArquivo, armazemNaMeta, ehDoClaudeAi, mesclarInicio, RegistroDoMotor } from "./registro.ts";
import { apagarPermitido, terminalLivre } from "./trava.ts";
import { METODO_DE_USO, PRAZO_DA_LEITURA_MS, SemMetodoDeUso } from "../../uso/plano.ts";

/**
 * O motor de verdade: o Claude Agent SDK (prompt §6.2). As opções do `query()` foram conferidas em
 * https://code.claude.com/docs/en/agent-sdk/typescript.md e /permissions.md em 28/11/2026:
 *
 * - `permissionMode: "default"` (nunca `bypassPermissions`): o que pede aprovação e não casa com `allow` cai no
 *   `canUseTool`;
 * - `allowedTools` **aprova sem perguntar e não restringe**: entra só o que é livre (ou o lote de `/aplicar-acoes`);
 * - `disallowedTools`: a coluna Nunca, as de apagar dos conectores e as negações de segurança (§13). O terminal
 *   (`Bash`) fica no contexto desde 11/12 (docs/apps-projeto.md): o gancho libera num pedido seu e para em Aprovações
 *   no resto; nos lotes e espelhos, a opção `tools` já o tira;
 * - `tools` só com `opcoes.ferramentas` (o lote `/aplicar-acoes`): restringe as embutidas;
 * - `systemPrompt`: sem ele o SDK usa um prompt mínimo, então vai o preset `claude_code` com `append`;
 * - `settingSources` fica de fora: o padrão carrega user, project e local (CLAUDE.md, settings, skills);
 * - `env` **substitui** o ambiente do subprocesso: espalhamos `process.env`;
 * - sem `maxBudgetUsd` nem `maxTurns` (12/12: a pessoa não quer teto; se o plano acabar, acabou). Só os lotes internos
 *   (`/aplicar-acoes`, espelhos) passam os seus em `opcoes`. O custo que o SDK soma num `resume` é o da conversa
 *   inteira, então um teto em US$ num chat longo parava a execução logo no começo; `resume` continua a conversa do chat;
 * - `settings` (o mesmo que `--settings`): `permissions.blockReadsOutsideWorkingDirectories` e
 *   `blockWritesOutsideWorkingDirectories`, para as ferramentas de arquivo não saírem do cofre (segunda barreira),
 *   `true` em toda execução que não tem o terminal livre (`terminalLivre`: um pedido seu fora dos lotes e espelhos);
 * - o gancho `PreToolUse` aplica as colunas e pede a aprovação ele mesmo (ver ganchos.ts): uma regra `allow` de um
 *   settings ou o `allowed-tools` de uma skill aprovaria antes do `canUseTool`.
 */

/** O que `MotorClaude.compactar` devolve (o compacto diário guarda e põe no log). */
export interface ResultadoDoCompacto {
  /** O `/compact` terminou com `success` (com ou sem compactação). */
  ok: boolean;
  /** Veio o `compact_boundary`: a conversa foi resumida. */
  compactou: boolean;
  /** A sessão depois do `/compact` (a mesma, pela documentação; se vier outra, o registro guarda a sucessora). */
  sessao: string;
  /** Tokens de contexto antes e depois (do `compact_boundary`). */
  antes?: number;
  depois?: number;
  /** O `total_cost_usd` do `result` (o acumulado da sessão, estimativa a preço de lista). */
  custo?: number;
  texto?: string;
  erro?: string;
}

export type FuncaoQuery = (p: { prompt: string | AsyncIterable<SDKUserMessage>; options?: Options }) => AsyncIterable<SDKMessage>;


export interface OpcoesDoMotorClaude {
  ctx: Pick<Contexto, "config" | "servicos"> & Partial<Pick<Contexto, "eventos" | "versao" | "db">>;
  /** Injete nos testes. O padrão é o `query` do SDK (que chama o modelo de verdade). */
  query?: FuncaoQuery;
  /** Para `gh` e para sondar o Claude Code. */
  exec?: Executor;
  /** `null` = só em memória; um caminho = JSON nesse arquivo. Padrão: a tabela `meta` do SQLite (ou o JSON na pasta de dados). */
  arquivoDeEstado?: string | null;
  /** Os apps plugin que o prompt lista (onda 5.1). Os testes trocam; o padrão lê `config.pastaDosApps`. */
  apps?: () => AppDoClaude[];
}

export interface EstadoDoClaude {
  versao: string | null;
  login: { presente: boolean; metodo: string | null } | null;
  conectores: ReturnType<typeof conectoresDescobertos>;
  servidores: Array<{ name: string; status: string; source?: string }>;
  skills: string[];
  ultimoInicio: string | null;
}

/** O binário que o SDK roda (o pacote nativo da plataforma); senão, o `claude` do PATH. */
function binarioDoClaude(): string {
  try {
    const req = createRequire(import.meta.url);
    const pkg = req.resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/package.json`);
    return join(dirname(pkg), process.platform === "win32" ? "claude.exe" : "claude");
  } catch {
    return "claude";
  }
}

/**
 * Espera os conectores do claude.ai do Claude Code desta execução: até aparecer algum e nenhum estar `pending`, ou o
 * prazo. Sem `mcpServerStatus` (um `query` de teste), não espera. Uma pergunta que passa de `porPerguntaMs` não é
 * desistência (revisão de 30/11: o Claude Code ocupado demorava mais de 2 s e a espera inteira acabava): pergunta de
 * novo até o prazo. Só um erro de verdade na pergunta solta a execução antes.
 */
export async function esperarConectores(
  q: { mcpServerStatus?: () => Promise<McpServerStatus[]> } | null,
  prazoMs: number,
  sinal?: AbortSignal,
  porPerguntaMs = 2000,
): Promise<void> {
  if (!q || typeof q.mcpServerStatus !== "function") return;
  const fim = Date.now() + prazoMs;
  const ESTOUROU = Symbol("estourou");
  while (Date.now() < fim && !sinal?.aborted) {
    let st: McpServerStatus[] | typeof ESTOUROU;
    try {
      const espera = Math.max(1, Math.min(porPerguntaMs, fim - Date.now()));
      st = await Promise.race([q.mcpServerStatus(), new Promise<typeof ESTOUROU>((r) => setTimeout(() => r(ESTOUROU), espera).unref?.())]);
    } catch {
      return;
    }
    if (st !== ESTOUROU) {
      const doClaudeAi = st.filter((s) => ehDoClaudeAi(s.name));
      if (doClaudeAi.length && !doClaudeAi.some((s) => s.status === "pending")) return;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

export class MotorClaude implements Motor {
  readonly nome = "claude" as const;
  readonly registro: RegistroDoMotor;
  private readonly exec: Executor;
  private sonda: { em: number; valor: Pick<EstadoDoClaude, "versao" | "login"> } | null = null;

  constructor(private readonly o: OpcoesDoMotorClaude) {
    this.exec = o.exec ?? executorPadrao;
    this.registro = new RegistroDoMotor(
      o.arquivoDeEstado === null
        ? null
        : o.arquivoDeEstado
          ? armazemEmArquivo(o.arquivoDeEstado)
          : o.ctx.db
            ? armazemNaMeta(o.ctx.db)
            : armazemEmArquivo(join(o.ctx.config.pastaDeDados, "motor-claude.json")),
    );
  }

  /** Só os lotes internos têm teto e limite de turnos; o resto roda até o fim. */
  private teto(ex: ExecucaoEmCurso) {
    return ex.opcoes?.teto;
  }
  private maxTurnos(ex: ExecucaoEmCurso) {
    return ex.opcoes?.maxTurnos;
  }

  comandoEquivalente(ex: ExecucaoEmCurso): string {
    return comandoEquivalente(ex, { teto: this.teto(ex), maxTurnos: this.maxTurnos(ex) });
  }

  /** As negações que valem para toda execução (prompt §13 e docs/contrato.md §5), em cima da coluna Nunca. */
  negadasSempre(): string[] {
    const config = this.o.ctx.config.pastaDeConfig.replace(/\/+$/, "");
    return ["Read(./.env*)", `Read(/${config}/**)`, "Edit(/.git/**)", "Edit(/.lixeira/**)"];
  }

  /**
   * O que sai do contexto desta execução (`disallowedTools`): as negações de segurança, a coluna Nunca, `opcoes.semFerramentas`, as
   * ferramentas de apagar dos conectores já descobertos (menos no lote `/aplicar-acoes` que apaga a pedido da pessoa)
   * e, num lote com `opcoes.ferramentas`, as ferramentas MCP conhecidas que não estão na lista (a opção `tools` só
   * restringe as embutidas; conferido em custom-tools.md, 28/11/2026).
   */
  semFerramentas(ex: ExecucaoEmCurso, conhecidas: string[]): string[] {
    const apagar = conhecidas.filter((t) => ehFerramentaDeApagar(t) && !apagarPermitido(ex, t));
    const lista = ex.opcoes?.ferramentas;
    const foraDoLote = lista ? conhecidas.filter((t) => t.startsWith("mcp__") && !lista.some((r) => casa(t, r))) : [];
    return [...new Set([...this.negadasSempre(), ...ex.colunas.nunca, ...(ex.opcoes?.semFerramentas ?? []), ...apagar, ...foraDoLote])];
  }

  /** As ferramentas MCP que a ponte conhece: as do `lifeos` e as do último `system/init`. */
  private conhecidas(): string[] {
    return [...new Set([...FERRAMENTAS_DO_LIFEOS.map((n) => `mcp__lifeos__${n}`), ...(this.registro.inicio()?.conectores ?? [])])];
  }

  /** As opções do `query()` de uma execução (exportado para os testes conferirem uma a uma). */
  montarOpcoes(
    ex: ExecucaoEmCurso,
    partes: Pick<Options, "canUseTool" | "hooks" | "mcpServers"> & { abortController: AbortController },
  ): Options {
    // allowedTools aprova sem perguntar: só o que é livre, e nunca o terminal, apagar ou publicar
    const livres = ex.colunas.livre.filter((r) => {
      const nome = r.replace(/\(.*\)$/, "");
      return !FERRAMENTAS_DE_TERMINAL.has(nome) && !FERRAMENTAS_DE_PUBLICAR.has(nome) && !ehFerramentaDeApagar(nome);
    });
    const livre = terminalLivre(ex);
    // a pasta dos apps plugin é de leitura em qualquer origem (onda 5.1): o Claude Code também precisa deixar ler lá
    // e, sem o terminal livre, entra também para a entrevista do /spec-plan (onda 4.1): a trava de caminho (gancho e
    // canUseTool) deixa escrever só no `spec/` e no `plan/` de um app em planejamento (apps/novo-app.ts). Nunca nos
    // lotes e espelhos (lista fechada de ferramentas)
    const pastaDosApps = this.o.ctx.config.pastaDosApps;
    const diretorios = new Set((ex.pastasDeLeitura ?? []).filter((p) => existsSync(p)));
    if (pastaDosApps && existsSync(pastaDosApps) && !ex.opcoes?.ferramentas && !ex.colunas.escrita) diretorios.add(pastaDosApps);
    const opcoes: Options = {
      cwd: this.o.ctx.config.pastaDoCofre,
      systemPrompt: { type: "preset", preset: "claude_code", append: montarAppend(ex, this.appsDoPrompt()) },
      ...(!livre && diretorios.size ? { additionalDirectories: [...diretorios] } : {}),
      model: ex.pedido.modelo ?? ex.execucao.modelo,
      includePartialMessages: true,
      ...(this.teto(ex) !== undefined ? { maxBudgetUsd: this.teto(ex) } : {}),
      ...(this.maxTurnos(ex) !== undefined ? { maxTurns: this.maxTurnos(ex) } : {}),
      permissionMode: "default",
      allowedTools: [...new Set(livres)],
      disallowedTools: this.semFerramentas(ex, this.conhecidas()),
      abortController: partes.abortController,
      // LIFEOS_MODELOS: a pasta dos modelos de app, para o /construir-app começar do template (onda 4.2)
      env: { ...process.env, LIFEOS_EXECUCAO: ex.execucao.id, ...(this.o.ctx.config.pastaDosModelos ? { LIFEOS_MODELOS: this.o.ctx.config.pastaDosModelos } : {}) },
      // reforço da trava de caminho, no próprio Claude Code (settings-reference.md, conferido em 28/11/2026): as
      // ferramentas de arquivo recusam ler e escrever fora do cwd (o cofre) em qualquer modo, e nenhuma regra allow libera.
      // Num pedido seu com o terminal livre (apps de projeto), desligado: o código do app mora fora do cofre
      settings: { permissions: { blockReadsOutsideWorkingDirectories: !livre, blockWritesOutsideWorkingDirectories: !livre } },
      ...(partes.mcpServers ? { mcpServers: partes.mcpServers } : {}),
      ...(partes.canUseTool ? { canUseTool: partes.canUseTool } : {}),
      ...(partes.hooks ? { hooks: partes.hooks } : {}),
    };
    // `tools` restringe as ferramentas embutidas que o Claude vê (as MCP não: ver semFerramentas)
    if (ex.opcoes?.ferramentas) opcoes.tools = ex.opcoes.ferramentas.filter((t) => !t.startsWith("mcp__"));
    // a conversa pode ter ganhado outro id (registro.ts, sucessoras): retoma a que vale hoje
    if (ex.pedido.sessao) opcoes.resume = this.registro.sucessora(ex.pedido.sessao);
    if (ex.pedido.esforco) opcoes.effort = ex.pedido.esforco;
    return opcoes;
  }

  /** A pasta dos apps plugin, ou `null` nos testes que não a configuraram (nunca a `~/lifeos-apps` de verdade). */
  private pastaDosAppsPlugin(): string | null {
    const pasta = this.o.ctx.config.pastaDosApps;
    if (!pasta) return null;
    if (process.env.VITEST && pasta === join(homedir(), "lifeos-apps")) return null;
    return pasta;
  }

  /** Os apps plugin instalados, para o prompt (onda 5.1). Um erro de leitura não para a execução. */
  private appsDoPrompt(): AppDoClaude[] {
    try {
      if (this.o.apps) return this.o.apps();
      const pastaDosApps = this.pastaDosAppsPlugin();
      return pastaDosApps ? listarAppsDoClaude({ pastaDosApps, pastaDeDados: this.o.ctx.config.pastaDeDados }) : [];
    } catch {
      return [];
    }
  }

  private async carregarQuery(): Promise<FuncaoQuery> {
    if (this.o.query) return this.o.query;
    if (process.env.VITEST && process.env.LIFEOS_TESTE_REAL !== "1") {
      throw new Error("MotorClaude de verdade nos testes só com LIFEOS_TESTE_REAL=1 (gasta o plano). Injete `query`.");
    }
    return (await import("@anthropic-ai/claude-agent-sdk")).query as FuncaoQuery;
  }

  executar(ex: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncIterable<EventoDoMotor> {
    return this.rodar(ex, sinal, servicos);
  }

  private async *rodar(ex: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncGenerator<EventoDoMotor> {
    const fila = new Fila<EventoDoMotor>();
    const sessaoAnterior = ex.pedido.sessao ? this.registro.sucessora(ex.pedido.sessao) : null;
    // a conversa retomada herda o que a sessão já leu de fora: o e-mail de uma mensagem continua no contexto da seguinte
    if (sessaoAnterior) {
      const m = this.registro.marcas(sessaoAnterior);
      if (m.conector) ex.leuDeConector = true;
      if (m.fora || m.conector) ex.leuDeFora = true;
    }
    const guardarMarcas = () => {
      const m = { ...(ex.leuDeConector ? { conector: true } : {}), ...(ex.leuDeFora ? { fora: true } : {}) };
      // a sessão retomada e a desta execução (o SDK pode dar um id novo ao continuar)
      for (const s of new Set([sessaoAnterior, ex.sessaoDoClaude].filter((x): x is string => !!x))) this.registro.marcar(s, m);
    };
    const tradutor = new TradutorDoStream(sessaoAnterior ? this.registro.sessao(sessaoAnterior) : undefined);
    const emitir = (evs: EventoDoMotor[]) => fila.empurrar(...evs);
    const controle = new AbortController();
    const aoAbortar = () => controle.abort();
    if (sinal.aborted) controle.abort();
    else sinal.addEventListener("abort", aoAbortar, { once: true });

    const raiz = this.o.ctx.config.pastaDoCofre;
    // a pasta dos apps plugin: leitura livre (código, spec, plan), menos nas execuções que leem conteúdo de terceiros
    const pastaDosApps = this.pastaDosAppsPlugin();
    if (pastaDosApps && !ex.opcoes?.ferramentas && !ex.colunas.escrita) ex.pastasDeLeitura = [pastaDosApps];
    const licencas = new Licencas();
    const ctxFerramentas = { servicos: this.o.ctx.servicos, ...(this.o.ctx.eventos ? { eventos: this.o.ctx.eventos } : {}), ...(this.o.ctx.db ? { db: this.o.ctx.db } : {}) };
    // `aprovacao` e `pergunta` são da ponte (Aprovacoes.parar e Execucoes.perguntar), com o id que a tela usa: o motor
    // só abre e fecha a etapa "Aguardar você" do grafo dele, e a ponte adota essa etapa (forma.ts)
    const avisos: AvisosDoAprovador = {
      aoPerguntar: () => {},
      aoPedirAprovacao: (id, _ferramenta, _entrada, resumo) => emitir(tradutor.aprovacaoPedida(id, resumo)),
      aoDecidir: (id, aprovado, nota) => emitir(tradutor.aprovacaoDecidida(id, aprovado, nota)),
    };
    // o gancho PreToolUse e o canUseTool pedem a mesma aprovação, e o que um decidiu o outro não pergunta de novo
    const decididas = new DecisoesDaChamada();
    const canUseTool = criarAprovador(ex, raiz, servicos, avisos, licencas, decididas);
    const aprovar = criarPedidoDeAprovacao(servicos, avisos, licencas, decididas);

    let consumo: Promise<void> = Promise.resolve();
    try {
      const query = await this.carregarQuery();
      const opcoes = this.montarOpcoes(ex, {
        abortController: controle,
        canUseTool,
        hooks: criarGanchos({ raiz, ex, ctx: this.o.ctx, emitir, aprovar, sessao: () => tradutor.sessao }),
        mcpServers: {
          lifeos: criarServidorLifeos(
            {
              ctx: ctxFerramentas,
              ex,
              raiz,
              emitir,
              licencas,
              exec: this.exec,
              fuso: this.o.ctx.config.fuso,
              origemDosArtefatos: origemDosArtefatos(this.o.ctx.config),
              sessao: () => tradutor.sessao,
              ...(this.o.ctx.config.pastaDosApps ? { pastaDosApps: this.o.ctx.config.pastaDosApps } : {}),
              pastaDeDados: this.o.ctx.config.pastaDeDados,
              portasDaPonte: [this.o.ctx.config.porta, this.o.ctx.config.portaArtefatos],
            },
            this.o.ctx.versao,
          ),
        },
      });
      // a entrada em stream: o pedido só vai ao modelo depois que os conectores do claude.ai ficam prontos. Eles carregam
      // depois de o Claude Code começar (~1 s), e uma execução curta (o lote /aplicar-acoes, com haiku) olhava as
      // ferramentas antes e desistia: "a ferramenta do Google Agenda não está disponível nesta sessão" (uso real, 30/11)
      // o que esta execução não enxerga não sai da lista do conector (ver mesclarInicio)
      const negadas = opcoes.disallowedTools ?? [];
      const escondidas = (t: string) => negadas.some((r) => casa(t, r));
      const texto = montarPrompt(ex, !!sessaoAnterior);
      let pronto: (q: unknown) => void = () => {};
      const qPronto = new Promise<unknown>((r) => (pronto = r));
      const temConectores = (this.registro.inicio()?.servidores ?? []).some((sv) => ehDoClaudeAi(sv.name));
      const entrada = async function* (): AsyncGenerator<SDKUserMessage> {
        await esperarConectores((await qPronto) as { mcpServerStatus?: () => Promise<McpServerStatus[]> }, temConectores ? 8000 : 1500, controle.signal);
        yield { type: "user", message: { role: "user", content: texto }, parent_tool_use_id: null, session_id: "" } as SDKUserMessage;
      };
      const q = query({ prompt: entrada(), options: opcoes });
      pronto(q);
      consumo = (async () => {
        try {
          const espelhos = this.o.ctx.servicos.get("espelhos") as ServicoEspelhos | undefined;
          const agenda = new ObservadorDaAgenda(async (f, e, r) => espelhos?.refletirNaAgenda?.(f, e, r, ex.execucao.id));
          for await (const m of q) {
            emitir(tradutor.mensagem(m));
            if (tradutor.sessao) ex.sessaoDoClaude = tradutor.sessao;
            guardarMarcas();
            await agenda.mensagem(m);
            if (m.type === "system" && m.subtype === "init") {
              // o init vem antes dos conectores do claude.ai: não apaga os que a descoberta achou
              this.registro.gravarInicio(
                mesclarInicio(this.registro.inicio(), {
                  versao: tradutor.versaoDoClaude,
                  ferramentas: tradutor.ferramentas,
                  conectores: tradutor.conectores,
                  servidores: tradutor.servidores,
                  skills: tradutor.skills,
                  em: new Date().toISOString(),
                }, escondidas),
              );
            }
          }
          emitir(tradutor.encerrar(controle.signal.aborted ? { cancelado: true } : { erro: "O Claude terminou sem resultado." }));
        } catch (e) {
          // o SDK lança depois de entregar um result de erro; aí o fim já saiu e encerrar() não faz nada
          emitir(tradutor.encerrar(controle.signal.aborted ? { cancelado: true } : { erro: mensagemDeErro(e) }));
        } finally {
          guardarMarcas();
          if (tradutor.sessao && tradutor.acumulado) this.registro.gravarSessao(tradutor.sessao, tradutor.acumulado);
          fila.fechar();
        }
      })();
    } catch (e) {
      emitir(tradutor.encerrar({ erro: mensagemDeErro(e) }));
      fila.fechar();
    }

    let terminou = false;
    try {
      for await (const ev of fila) yield ev;
      terminou = true;
      await consumo;
    } finally {
      sinal.removeEventListener("abort", aoAbortar);
      if (!terminou) {
        // quem consumia parou no meio: interrompe o Claude
        controle.abort();
        consumo.catch(() => {});
      }
    }
  }

  /**
   * Roda o `/compact` do Claude Code numa sessão do chat (o compacto diário, compacto.ts), sem abrir execução. Conferido
   * na documentação do SDK instalado (0.3.332) e em https://code.claude.com/docs/en/agent-sdk/slash-commands.md
   * (12/12/2026): `/compact` é um comando embutido que se manda como o texto do pedido numa sessão retomada; quando a
   * compactação roda, vem uma mensagem `system` com `subtype: "compact_boundary"` (com `pre_tokens`) e depois o
   * `result` (`success`); sem nada para resumir, vem só o `result`, com o motivo no texto. O `resume` continua a mesma
   * sessão (só `forkSession` daria id novo; sessions.md), e o `compact_boundary` traz o `session_id`: mesmo assim, se
   * o id voltar diferente, o registro guarda a sucessora e as mensagens seguintes retomam a nova.
   *
   * As opções são as de uma mensagem do chat (`montarOpcoes` com uma execução de origem `voce` sem contexto): o mesmo
   * `cwd`, o `settings`, o `settingSources` padrão, o `permissionMode: "default"`, sem teto e sem `maxTurns`, e o
   * mesmo `systemPrompt` com o `append` das regras do LifeOS. Isto importa: o Claude Code grava o prompt de sistema no
   * primeiro pedido e só o refaz **depois de uma compactação**; um `/compact` sem o `append` podia deixar a conversa
   * compactada sem as regras. Nenhuma ferramenta roda (o `canUseTool` recusa tudo, e o `/compact` não usa nenhuma).
   */
  async compactar(sessao: string, o: { modelo?: string; sinal?: AbortSignal } = {}): Promise<ResultadoDoCompacto> {
    const query = await this.carregarQuery();
    const alvo = this.registro.sucessora(sessao);
    const modelo = o.modelo ?? "sonnet";
    const ex: ExecucaoEmCurso = {
      execucao: {
        id: "compacto",
        titulo: "Compactar a conversa",
        fluxo: "/compact",
        origem: "voce",
        gatilho: "você",
        modelo,
        estado: "rodando",
        inicio: Date.now(),
        fim: null,
        custo: 0,
        tokens: 0,
        arquivos: [],
        etapas: [],
        sessao: alvo,
      },
      pedido: { pedido: "/compact", modelo: (["haiku", "sonnet", "opus", "fable"].includes(modelo) ? modelo : "sonnet") as ExecucaoEmCurso["pedido"]["modelo"], contexto: [], anexos: [], origem: "voce", sessao: alvo },
      colunas: { livre: [], aprovacao: [], nunca: [] },
    };
    const controle = new AbortController();
    const aoAbortar = () => controle.abort();
    if (o.sinal?.aborted) controle.abort();
    else o.sinal?.addEventListener("abort", aoAbortar, { once: true });
    const opcoes = this.montarOpcoes(ex, {
      abortController: controle,
      canUseTool: async () => ({ behavior: "deny", message: "O compacto da conversa não usa ferramentas." }),
    });
    opcoes.includePartialMessages = false;
    opcoes.env = { ...process.env, LIFEOS_EXECUCAO: "compacto" };
    const tradutor = new TradutorDoStream(this.registro.sessao(alvo));
    async function* entrada(): AsyncGenerator<SDKUserMessage> {
      yield { type: "user", message: { role: "user", content: "/compact" }, parent_tool_use_id: null, session_id: "" } as SDKUserMessage;
    }
    let fronteira: { session_id?: string; compact_metadata?: { pre_tokens?: number; post_tokens?: number } } | undefined;
    let resultado: SDKResultMessage | undefined;
    let erro: unknown;
    try {
      for await (const m of query({ prompt: entrada(), options: opcoes })) {
        tradutor.mensagem(m);
        if (m.type === "system" && (m as { subtype?: string }).subtype === "compact_boundary") fronteira = m as typeof fronteira;
        if (m.type === "result") resultado = m as SDKResultMessage;
      }
    } catch (e) {
      // o SDK lança depois de entregar um result de erro: o result já diz o que houve
      erro = e;
    } finally {
      o.sinal?.removeEventListener("abort", aoAbortar);
      controle.abort();
    }
    const nova = fronteira?.session_id || resultado?.session_id || tradutor.sessao || alvo;
    if (nova !== alvo) this.registro.suceder(alvo, nova);
    if (tradutor.acumulado) this.registro.gravarSessao(nova, tradutor.acumulado);
    const ok = !!resultado && resultado.subtype === "success" && !resultado.is_error;
    const texto = resultado && "result" in resultado && typeof resultado.result === "string" ? resultado.result : undefined;
    return {
      ok,
      compactou: !!fronteira,
      sessao: nova,
      ...(fronteira?.compact_metadata?.pre_tokens !== undefined ? { antes: fronteira.compact_metadata.pre_tokens } : {}),
      ...(fronteira?.compact_metadata?.post_tokens !== undefined ? { depois: fronteira.compact_metadata.post_tokens } : {}),
      ...(resultado ? { custo: Number(resultado.total_cost_usd) || 0 } : {}),
      ...(texto ? { texto } : {}),
      ...(!ok ? { erro: o.sinal?.aborted ? "cancelado" : resultado ? `${resultado.subtype}${texto ? `: ${texto}` : ""}` : mensagemDeErro(erro ?? "o Claude terminou sem resultado") } : {}),
    };
  }

  /**
   * Relê as ferramentas dos conectores **sem mandar mensagem ao modelo**: abre o Claude Code em modo de entrada por
   * stream sem nenhuma mensagem, pergunta `mcpServerStatus()` (cada servidor com o estado e as `tools`) e fecha.
   * Confirmado ao vivo (29/11/2026): a lista vem **vazia** no primeiro instante e os conectores do claude.ai chegam
   * depois (~1 s), primeiro `pending`, depois `connected`/`needs-auth`. Por isso espera até haver algum do claude.ai
   * sem `pending`; sem nenhum, desiste depois de `minimoMs` (a conta pode não ter conectores). Roda no startup da
   * ponte (com o motor do Claude), no "Reconectar" de Configurações → Conectores e quando um espelho não acha conector.
   */
  async atualizarConectores(
    prazoMs = 20_000,
    opcoes: { minimoMs?: number; passoMs?: number } = {},
  ): Promise<{ ferramentas: string[]; servidores: Array<{ name: string; status: string; source?: string }> }> {
    // uma descoberta por vez (o startup, o "Reler" e o espelho podem pedir juntos): quem chega depois espera a mesma
    this.descobrindo ??= this.descobrir(prazoMs, opcoes).finally(() => (this.descobrindo = null));
    return this.descobrindo;
  }
  private descobrindo: Promise<{ ferramentas: string[]; servidores: Array<{ name: string; status: string; source?: string }> }> | null = null;

  private async descobrir(
    prazoMs: number,
    { minimoMs = 8_000, passoMs = 500 }: { minimoMs?: number; passoMs?: number },
  ): Promise<{ ferramentas: string[]; servidores: Array<{ name: string; status: string; source?: string }> }> {
    const query = await this.carregarQuery();
    const controle = new AbortController();
    let soltar: () => void = () => {};
    const espera = new Promise<void>((r) => (soltar = r));
    async function* semMensagem(): AsyncGenerator<SDKUserMessage> {
      await espera; // nunca manda nada: o modelo não é chamado
    }
    const q = query({
      prompt: semMensagem(),
      options: {
        cwd: this.o.ctx.config.pastaDoCofre,
        abortController: controle,
        permissionMode: "default",
        disallowedTools: [...FERRAMENTAS_DE_TERMINAL],
        env: { ...process.env, LIFEOS_EXECUCAO: "conectores" },
      },
    }) as AsyncIterable<SDKMessage> & { mcpServerStatus?: () => Promise<McpServerStatus[]> };
    try {
      if (typeof q.mcpServerStatus !== "function") throw new Error("Este SDK não tem mcpServerStatus().");
      const comeco = Date.now();
      const fim = comeco + prazoMs;
      // cada pergunta com o prazo que sobra: um Claude Code que não responde não prende quem espera
      const perguntar = () =>
        Promise.race([
          q.mcpServerStatus!(),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error("O Claude Code não respondeu a tempo.")), Math.max(1000, fim - Date.now())).unref?.()),
        ]);
      let st = await perguntar();
      const pronto = () => !st.some((s) => s.status === "pending") && (st.some((s) => ehDoClaudeAi(s.name)) || Date.now() - comeco >= minimoMs);
      while (!pronto() && Date.now() < fim) {
        await new Promise((r) => setTimeout(r, passoMs));
        st = await perguntar();
      }
      const normal = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");
      const ferramentas = st.flatMap((s) => (s.status === "connected" ? (s.tools ?? []).map((t) => `mcp__${normal(s.name)}__${t.name}`) : []));
      const servidores = st.map((s) => ({ name: s.name, status: s.status, ...(s.source ? { source: s.source } : {}) }));
      const antes = this.registro.inicio();
      const agora = new Date().toISOString();
      // os do claude.ai passam pela mescla: um `pending` no prazo, ou uma lista sem nenhum, não apaga o que se sabia
      this.registro.gravarInicio(
        mesclarInicio(antes, {
          versao: antes?.versao ?? null,
          ferramentas: [...(antes?.ferramentas ?? []).filter((t) => !t.startsWith("mcp__") || t.startsWith("mcp__lifeos__")), ...ferramentas],
          conectores: ferramentas.filter((t) => t.startsWith("mcp__claude_ai_")),
          servidores: [...(antes?.servidores ?? []).filter((s) => s.name === "lifeos"), ...servidores],
          skills: antes?.skills ?? [],
          em: agora,
          descobertoEm: agora,
        }),
      );
      return { ferramentas, servidores };
    } finally {
      soltar();
      controle.abort();
      (q as AsyncIterable<SDKMessage> & { return?: () => Promise<unknown> }).return?.().catch(() => {});
    }
  }

  /**
   * O uso do plano (o mesmo do `/usage`) **sem mandar mensagem ao modelo**: abre o Claude Code em modo stream sem
   * nenhuma mensagem, como `atualizarConectores`, chama o método experimental do SDK com `skipBehaviors: true` (não
   * varre as transcrições locais) e fecha. Sem o método (um SDK futuro), lança `SemMetodoDeUso`; quem chama cai no
   * `rate_limit_event`. A forma da resposta e a leitura dela ficam em uso/plano.ts.
   */
  async lerUsoDoPlano(prazoMs = PRAZO_DA_LEITURA_MS): Promise<unknown> {
    const query = await this.carregarQuery();
    const controle = new AbortController();
    let soltar: () => void = () => {};
    const espera = new Promise<void>((r) => (soltar = r));
    async function* semMensagem(): AsyncGenerator<SDKUserMessage> {
      await espera; // nunca manda nada: o modelo não é chamado
    }
    const q = query({
      prompt: semMensagem(),
      options: {
        cwd: this.o.ctx.config.pastaDoCofre,
        abortController: controle,
        permissionMode: "default",
        disallowedTools: [...FERRAMENTAS_DE_TERMINAL],
        env: { ...process.env, LIFEOS_EXECUCAO: "uso" },
      },
    }) as AsyncIterable<SDKMessage> & Record<string, unknown>;
    let relogio: ReturnType<typeof setTimeout> | undefined;
    try {
      const metodo = q[METODO_DE_USO];
      if (typeof metodo !== "function") throw new SemMetodoDeUso();
      return await Promise.race([
        (metodo as (o: { skipBehaviors: boolean }) => Promise<unknown>).call(q, { skipBehaviors: true }),
        new Promise<never>((_, nao) => {
          relogio = setTimeout(() => nao(new Error("O Claude Code não respondeu a tempo.")), prazoMs);
          relogio.unref?.();
        }),
      ]);
    } finally {
      clearTimeout(relogio);
      soltar();
      controle.abort();
      (q as { return?: () => Promise<unknown> }).return?.().catch(() => {});
    }
  }

  /** O serviço `conectores:descobertos` (contrato/servicos.ts), lido do registro que sobrevive ao reinício. */
  conectoresDescobertos(): ConectoresDescobertos & { atualizar(): Promise<{ ferramentas: string[] }> } {
    const registro = this.registro;
    return {
      ferramentas: () => {
        const i = registro.inicio();
        return i?.ferramentas ?? i?.conectores ?? [];
      },
      servidores: () => registro.inicio()?.servidores ?? [],
      get descobertoEm() {
        const em = registro.inicio()?.descobertoEm;
        return em ? Date.parse(em) : null;
      },
      get atualizadoEm() {
        const em = registro.inicio()?.em;
        return em ? Date.parse(em) : null;
      },
      atualizar: () => this.atualizarConectores(),
    };
  }

  /** Para `GET /api/motor` e Configurações → Conectores. Nunca expõe o e-mail da conta. */
  async estado(): Promise<EstadoDoClaude> {
    const inicio = this.registro.inicio();
    const sonda = await this.sondar();
    return {
      versao: sonda.versao ?? inicio?.versao ?? null,
      login: sonda.login,
      conectores: conectoresDescobertos(inicio?.conectores ?? [], inicio?.servidores ?? []),
      servidores: inicio?.servidores ?? [],
      skills: inicio?.skills ?? [],
      ultimoInicio: inicio?.em ?? null,
    };
  }

  /** `claude --version` e `claude auth status --json` (não chamam o modelo). Guardado por 60 s. */
  private async sondar(): Promise<Pick<EstadoDoClaude, "versao" | "login">> {
    if (this.sonda && Date.now() - this.sonda.em < 60_000) return this.sonda.valor;
    const bin = binarioDoClaude();
    let versao: string | null = null;
    try {
      const { stdout } = await this.exec(bin, ["--version"], { timeout: 5000 });
      versao = stdout.trim().split(/\s+/)[0] || null;
    } catch {
      versao = null;
    }
    let login: EstadoDoClaude["login"] = null;
    const ler = (s: string) => {
      try {
        const j = JSON.parse(s) as { loggedIn?: boolean; authMethod?: string };
        return { metodo: typeof j.authMethod === "string" ? j.authMethod : null, logado: j.loggedIn };
      } catch {
        return { metodo: null, logado: undefined };
      }
    };
    try {
      const { stdout } = await this.exec(bin, ["auth", "status", "--json"], { timeout: 5000 });
      const r = ler(stdout);
      login = { presente: r.logado ?? r.metodo !== "none", metodo: r.metodo };
    } catch (e) {
      // sai com 1 quando não há login
      const stdout = (e as { stdout?: unknown }).stdout;
      login = typeof stdout === "string" && stdout.trim() ? { presente: false, metodo: ler(stdout).metodo } : versao ? { presente: false, metodo: null } : null;
    }
    this.sonda = { em: Date.now(), valor: { versao, login } };
    return this.sonda.valor;
  }
}

function mensagemDeErro(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m ? `O Claude parou com um erro: ${m}` : "O Claude parou com um erro.";
}
