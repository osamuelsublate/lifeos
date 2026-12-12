import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import {
  ehManutencao,
  GATILHO_DA_ORIGEM,
  PedidoDeExecucao,
  type ColunasDePermissao,
  type EsperaNaFila,
  type EstadoDaExecucao,
  type EventoDaExecucao,
  type EventoDoMotor,
  type Execucao,
  type ExecucaoDaLoja,
  type ExecucaoEmCurso,
  type Motor,
  type ServicosDoMotor,
} from "../contrato/execucao.ts";
import { FERRAMENTAS_DE_PUBLICAR } from "../contrato/aprovacao.ts";
import type { ServicoExecucoes, ServicoGit } from "../contrato/servicos.ts";
import { DOMINIO_DO_FLUXO } from "../motor/entregas-simuladas.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { conflito, naoAchou } from "../nucleo/erros.ts";
import type { Aprovacoes, DecisaoPrevia, PedidoDeDecisao } from "./aprovacoes.ts";
import type { Entregas } from "./entregas.ts";
import { aplicar, escapar, NOME_DO_MODELO, tituloDoPedido } from "./forma.ts";
import type { Notificacoes } from "./notificacoes.ts";

/**
 * No máximo duas execuções rodando ao mesmo tempo; o resto espera na fila (prompt §10, `passo()` do protótipo).
 * Além da vaga, a **fila por sessão**: uma mensagem da mesma sessão do Claude (o chat retoma a conversa com `resume`)
 * só começa depois que as anteriores daquela sessão terminam; sessões diferentes rodam em paralelo.
 */
export const MAXIMO_RODANDO = 2;
/** O id do protótipo: as escritas à mão começam em 1037. */
const PRIMEIRO_ID = 1037;

export type ExtraDaExecucao = NonNullable<Parameters<ServicoExecucoes["abrir"]>[1]>;

/**
 * Um gancho de outra frente (uso e tetos, `ponte/src/uso/`) no ciclo da execução. Todos são opcionais e síncronos;
 * um gancho que lança não derruba a execução (o erro vai para o log).
 */
export interface GanchoDeExecucoes {
  /**
   * Logo antes do motor: o teto (`maxBudgetUsd`) que sobra, o modelo do roteador (gravado na execução, nunca na skill),
   * ou o motivo para não abrir (a execução vira `erro` com uma entrega `problema`, sem chamar o motor).
   */
  antesDeRodar?(ex: Execucao, extra: ExtraDaExecucao): VereditoDoGancho | void;
  /** Cada evento registrado (do motor e da ponte). */
  aoEvento?(ex: Execucao, ev: EventoDaExecucao): void;
  /** O motivo, em português, de um fim sem sucesso (ex.: `error_max_budget_usd`); `undefined` = o de sempre. */
  motivoDoFim?(ex: Execucao, fim: Extract<EventoDoMotor, { tipo: "fim" }>): string | undefined;
  /** Depois do estado final e da entrega. */
  aoTerminar?(ex: Execucao): void;
}
export type VereditoDoGancho =
  | { teto?: number; modelo?: PedidoDeExecucao["modelo"]; esforco?: PedidoDeExecucao["esforco"] }
  | { recusar: { motivo: string; md?: string; titulo?: string } };

/** Um evento como fica em `eventos_execucao` e como o SSE da execução manda. */
export type RegistroDeEvento = EventoDaExecucao & { seq: number; quando: number };

interface EmCurso {
  ex: Execucao;
  pedido: PedidoDeExecucao;
  extra: ExtraDaExecucao;
  colunas: ColunasDePermissao;
  ctrl: AbortController;
  seq: number;
  /** Quando a ponte encerra a execução por fora (cancelar, recusar), este é o estado final. */
  encerrarComo?: EstadoDaExecucao;
  /** Um gancho recusou abrir (teto estourado): o motivo e a entrega `problema`. */
  recusada?: { motivo: string; md?: string; titulo?: string };
  decisoesPrevias: DecisaoPrevia[];
  pergunta?: { id: string; resolver: (r: unknown) => void };
  esperando: Array<(ex: Execucao) => void>;
}

interface LinhaDeExecucao {
  id: string;
  estado: string;
  pedido: string;
  extra: string;
  dados: string;
}

/** O que o motor recebe de `extra` (a fila guarda o `extra` inteiro, para rodar de novo igual). */
function opcoesDoMotor(x: ExtraDaExecucao): NonNullable<ExecucaoEmCurso["opcoes"]> {
  return {
    ...(x.maxTurnos !== undefined ? { maxTurnos: x.maxTurnos } : {}),
    ...(x.teto !== undefined ? { teto: x.teto } : {}),
    ...(x.ferramentas ? { ferramentas: [...x.ferramentas] } : {}),
    ...(x.semFerramentas ? { semFerramentas: [...x.semFerramentas] } : {}),
    ...(x.dataDoDisparo ? { dataDoDisparo: x.dataDoDisparo } : {}),
  };
}

const MSG_SEM_CLAUDE =
  'O motor do Claude não está disponível nesta ponte (o módulo do motor real não foi carregado). Para usar sem o Claude, ligue a ponte com LIFEOS_MOTOR=simulado.';

/**
 * As execuções (prompt §6, docs/06 Parte 3). Cada uma é um objeto `Execucao` em memória enquanto está ativa (fila,
 * rodando, aguardando), espelhado em `execucoes.dados` a cada evento; cada evento vai para `eventos_execucao` e para os
 * dois SSE (o da execução e o global).
 */
export class Execucoes implements ServicoExecucoes {
  private ativos = new Map<string, EmCurso>();
  private fila: string[] = [];
  /** Sessões ocupadas por fora das execuções (o compacto diário): a mensagem dessa sessão espera na fila. */
  private reservadas = new Set<string>();
  private num: number;
  private canal = new EventEmitter().setMaxListeners(0);
  private pronto = false;
  fechando = false;
  aprovacoes!: Aprovacoes;
  entregas!: Entregas;
  notificacoes!: Notificacoes;
  /** Os ganchos de outras frentes (uso e tetos). */
  readonly ganchos: GanchoDeExecucoes[] = [];

  constructor(private readonly ctx: Contexto) {
    this.num = PRIMEIRO_ID - 1;
    this.sincronizarContador();
  }

  /** O próximo id continua depois do maior que está no SQLite (as execuções semeadas da demonstração entram por fora). */
  sincronizarContador() {
    const m = (this.ctx.db.prepare("SELECT MAX(num) AS m FROM execucoes").get() as { m: number | null }).m;
    this.num = Math.max(this.num, m ?? 0);
  }

  // ------------------------------------------------------------------ abrir, obter, esperar

  abrir(pedidoBruto: PedidoDeExecucao, extra: ExtraDaExecucao = {}, de?: Execucao, previas: DecisaoPrevia[] = []): Execucao {
    const pedido = PedidoDeExecucao.parse(pedidoBruto);
    const id = String(++this.num);
    const texto = pedido.pedido.trim();
    const primeira = texto.split(/\s+/)[0] ?? "";
    const fluxo = primeira.startsWith("/") ? primeira : extra.rotina ? extra.rotina : "pedido avulso";
    const ex: Execucao = {
      id,
      titulo: tituloDoPedido(texto),
      fluxo,
      origem: pedido.origem,
      gatilho: GATILHO_DA_ORIGEM[pedido.origem],
      modelo: NOME_DO_MODELO[pedido.modelo] ?? pedido.modelo,
      esforco: pedido.esforco ?? null,
      estado: "fila",
      inicio: Date.now(),
      fim: null,
      custo: 0,
      tokens: 0,
      arquivos: [],
      etapas: [],
      rascunho: null,
      decisao: null,
      entrega: null,
      sessao: pedido.sessao ?? null,
      rotina: extra.rotina ?? null,
      teto: extra.teto ?? null,
      erro: null,
      de: de?.id ?? null,
      dominio: DOMINIO_DO_FLUXO[fluxo] ?? null,
      dataDoDisparo: extra.dataDoDisparo ?? null,
    };
    this.ctx.db
      .prepare(
        "INSERT INTO execucoes (id, num, titulo, fluxo, origem, estado, inicio, fim, rotina, de, pedido, extra, dados) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)",
      )
      .run(id, this.num, ex.titulo, ex.fluxo, ex.origem, ex.estado, ex.inicio, ex.rotina ?? null, ex.de ?? null, JSON.stringify(pedido), JSON.stringify(extra), JSON.stringify(ex));
    const a = this.emCurso(ex, pedido, extra, previas);
    this.ativos.set(id, a);
    this.fila.push(id);
    const espera = this.esperaDaSessao(a);
    this.registrar(id, { tipo: "estado", estado: "fila", ...(espera ? { espera } : {}) }, "criou");
    if (espera) console.info(`[execuções] ${id} espera na fila: ${espera === "compacto" ? "a conversa está sendo compactada" : "a mensagem anterior da mesma sessão"}`);
    this.bombear();
    return ex;
  }

  private emCurso(ex: Execucao, pedido: PedidoDeExecucao, extra: ExtraDaExecucao, previas: DecisaoPrevia[] = []): EmCurso {
    const colunas = extra.colunas ?? { livre: [], aprovacao: [], nunca: [] };
    return { ex, pedido, extra, colunas, ctrl: new AbortController(), seq: this.ultimoSeq(ex.id), decisoesPrevias: [...previas], esperando: [] };
  }

  obter(id: string): Execucao | undefined {
    const a = this.ativos.get(id);
    if (a) return a.ex;
    const l = this.ctx.db.prepare("SELECT dados FROM execucoes WHERE id = ?").get(id) as { dados: string } | undefined;
    return l ? (JSON.parse(l.dados) as Execucao) : undefined;
  }

  /** O que a API devolve: a execução com a entrega resolvida para o objeto da loja. */
  paraLoja(ex: Execucao): ExecucaoDaLoja {
    const copia = structuredClone(ex) as Execucao;
    return { ...copia, entrega: ex.entrega ? this.entregas.daLoja(ex.entrega) : null };
  }

  esperar(id: string): Promise<Execucao> {
    const a = this.ativos.get(id);
    if (!a) {
      const ex = this.obter(id);
      return ex ? Promise.resolve(ex) : Promise.reject(naoAchou("Esta execução não existe."));
    }
    return new Promise((resolver) => a.esperando.push(resolver));
  }

  /** Também é o `listar` opcional do contrato (`{ fluxo, rotina, limite }`), que o agendador e as skills usam. */
  listar(f: { fluxo?: string; skill?: string; estado?: string; q?: string; rotina?: string; limite?: number } = {}): Execucao[] {
    const onde: string[] = [];
    const args: Array<string | number> = [];
    if (f.fluxo) (onde.push("fluxo = ?"), args.push(f.fluxo));
    if (f.skill) (onde.push("fluxo = ?"), args.push(f.skill.startsWith("/") ? f.skill : `/${f.skill}`));
    if (f.estado) (onde.push("estado = ?"), args.push(f.estado));
    if (f.rotina) (onde.push("rotina = ?"), args.push(f.rotina));
    if (f.q) {
      const q = `%${f.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
      onde.push("(titulo LIKE ? ESCAPE '\\' OR fluxo LIKE ? ESCAPE '\\')");
      args.push(q, q);
    }
    args.push(f.limite ?? 100);
    const sql = `SELECT id, dados FROM execucoes ${onde.length ? "WHERE " + onde.join(" AND ") : ""} ORDER BY num DESC LIMIT ?`;
    return (this.ctx.db.prepare(sql).all(...args) as Array<{ id: string; dados: string }>).map(
      (l) => this.ativos.get(l.id)?.ex ?? (JSON.parse(l.dados) as Execucao),
    );
  }

  // ------------------------------------------------------------------ eventos

  private ultimoSeq(id: string): number {
    return (this.ctx.db.prepare("SELECT MAX(seq) AS m FROM eventos_execucao WHERE execucao = ?").get(id) as { m: number | null }).m ?? 0;
  }

  /**
   * Grava o evento, aplica ao objeto, salva e repassa: ao SSE da execução e ao global (`execucao` e `muda`).
   * Serve aos eventos do motor e aos da ponte (estado, decisão, resposta), de execuções ativas ou não.
   */
  registrar(id: string, ev: EventoDaExecucao, op: "criou" | "mudou" = "mudou"): void {
    if (this.fechando) return;
    const a = this.ativos.get(id);
    const ex = a?.ex ?? this.obter(id);
    if (!ex) return;
    const seq = a ? ++a.seq : this.ultimoSeq(id) + 1;
    const quando = Date.now();
    this.ctx.db.prepare("INSERT INTO eventos_execucao (execucao, seq, tipo, quando, dado) VALUES (?, ?, ?, ?, ?)").run(id, seq, ev.tipo, quando, JSON.stringify(ev));
    aplicar(ex, ev, quando);
    this.chamarGanchos((g) => g.aoEvento?.(ex, ev));
    this.salvar(ex);
    this.canal.emit(id, { ...ev, seq, quando } as RegistroDeEvento);
    const loja = this.paraLoja(ex);
    this.ctx.eventos.emitir("execucao", loja);
    this.ctx.eventos.mudou({ recurso: "execucoes", id, op, dado: loja });
  }

  /**
   * Grava campos calculados por fora numa execução (o % do plano que ela usou, que chega depois do fim) e avisa a
   * tela, sem passar pelo registro de eventos (não é um passo da execução).
   */
  anotar(id: string, campos: Pick<Execucao, "pctSemana" | "pctSessao">): void {
    if (this.fechando) return;
    const ex = this.ativos.get(id)?.ex ?? this.obter(id);
    if (!ex) return;
    Object.assign(ex, campos);
    this.salvar(ex);
    const loja = this.paraLoja(ex);
    this.ctx.eventos.emitir("execucao", loja);
    this.ctx.eventos.mudou({ recurso: "execucoes", id, op: "mudou", dado: loja });
  }

  private salvar(ex: Execucao) {
    this.ctx.db
      .prepare("UPDATE execucoes SET estado = ?, inicio = ?, fim = ?, titulo = ?, dados = ? WHERE id = ?")
      .run(ex.estado, ex.inicio, ex.fim ?? null, ex.titulo, JSON.stringify(ex), ex.id);
  }

  /** Todo o passo a passo depois de `seq` (quem abre a execução depois vê desde o começo). */
  eventosDe(id: string, depois = 0): RegistroDeEvento[] {
    const linhas = this.ctx.db
      .prepare("SELECT seq, quando, dado FROM eventos_execucao WHERE execucao = ? AND seq > ? ORDER BY seq")
      .all(id, depois) as Array<{ seq: number; quando: number; dado: string }>;
    return linhas.map((l) => ({ ...(JSON.parse(l.dado) as EventoDaExecucao), seq: l.seq, quando: l.quando }));
  }

  ouvir(id: string, f: (r: RegistroDeEvento) => void): () => void {
    this.canal.on(id, f);
    return () => this.canal.off(id, f);
  }

  existe(id: string): boolean {
    return this.ativos.has(id) || !!this.ctx.db.prepare("SELECT 1 FROM execucoes WHERE id = ?").get(id);
  }

  // ------------------------------------------------------------------ fila e motor

  /** Liga a fila (depois que todos os módulos registraram os serviços, inclusive o motor de outra frente). */
  ligar() {
    this.pronto = true;
    this.bombear();
  }

  private rodando(): number {
    let n = 0;
    for (const a of this.ativos.values()) if (a.ex.estado === "rodando") n++;
    return n;
  }

  bombear() {
    if (!this.pronto || this.fechando) return;
    for (const id of [...this.fila]) {
      if (this.rodando() >= MAXIMO_RODANDO) break;
      const a = this.ativos.get(id);
      if (a && a.ex.estado === "fila" && this.esperaDaSessao(a)) continue; // a anterior da mesma sessão ainda não acabou
      this.fila = this.fila.filter((x) => x !== id);
      if (!a || a.ex.estado !== "fila") continue;
      this.herdarSessao(a);
      void this.rodar(a);
    }
  }

  // ------------------------------------------------------------------ a fila por sessão

  /** As sessões do Claude que esta execução usa: a que ela retoma e a que o motor já informou. */
  private sessoesDe(a: EmCurso): string[] {
    return [a.pedido.sessao, a.ex.sessao].filter((s): s is string => !!s);
  }

  /**
   * Por que esta execução ainda não pode começar, além da vaga: uma execução **anterior** (id menor) da mesma sessão
   * ainda ativa (na fila, rodando ou esperando o seu ok), a execução que ela continua (`depoisDe`) ainda ativa, ou a
   * sessão ocupada pelo compacto diário. `undefined` = pode.
   */
  private esperaDaSessao(a: EmCurso): EsperaNaFila | undefined {
    const depois = a.pedido.depoisDe;
    if (depois && depois !== a.ex.id && this.ativos.has(depois)) return "anterior";
    const s = a.pedido.sessao;
    if (!s) return undefined;
    const n = Number(a.ex.id);
    for (const b of this.ativos.values()) {
      if (b === a || !(Number(b.ex.id) < n)) continue;
      if (this.sessoesDe(b).includes(s)) return "anterior";
    }
    return this.reservadas.has(s) ? "compacto" : undefined;
  }

  /**
   * Logo antes de rodar: a mensagem que continua outra (`depoisDe`) retoma a sessão em que aquela terminou (a primeira
   * mensagem de uma conversa ainda não tinha sessão quando a seguinte foi mandada).
   */
  private herdarSessao(a: EmCurso) {
    const depois = a.pedido.depoisDe;
    if (!depois) return;
    const anterior = this.obter(depois);
    if (anterior?.sessao && anterior.sessao !== a.pedido.sessao) this.trocarSessao(a, anterior.sessao);
  }

  private trocarSessao(a: EmCurso, sessao: string) {
    a.pedido = { ...a.pedido, sessao };
    a.ex.sessao = sessao;
    this.ctx.db.prepare("UPDATE execucoes SET pedido = ? WHERE id = ?").run(JSON.stringify(a.pedido), a.ex.id);
    this.salvar(a.ex);
  }

  /**
   * Ocupa uma sessão por fora das execuções (o compacto diário roda o `/compact` nela). `null` se alguma execução
   * ativa (na fila, rodando ou esperando o seu ok) usa a sessão: quem pediu tenta depois. Enquanto ocupada, a mensagem
   * nova dessa sessão espera na fila; soltar libera a fila.
   */
  ocuparSessao(sessao: string): (() => void) | null {
    if (!sessao || this.reservadas.has(sessao)) return null;
    for (const b of this.ativos.values()) if (this.sessoesDe(b).includes(sessao)) return null;
    this.reservadas.add(sessao);
    let solto = false;
    return () => {
      if (solto) return;
      solto = true;
      this.reservadas.delete(sessao);
      this.bombear();
    };
  }

  /** Alguma execução ativa (na fila, rodando ou esperando o seu ok) usa esta sessão. */
  sessaoOcupada(sessao: string): boolean {
    for (const b of this.ativos.values()) if (this.sessoesDe(b).includes(sessao)) return true;
    return this.reservadas.has(sessao);
  }

  private motor(): Motor | string {
    const nome = this.ctx.config.motor;
    const m = this.ctx.servicos.get(`motor:${nome}`) as Motor | undefined;
    if (m) return m;
    return nome === "claude" ? MSG_SEM_CLAUDE : `O motor "${nome}" não está registrado na ponte.`;
  }

  /** Chama `f` em cada gancho; o que um gancho lança fica no log. */
  private chamarGanchos<T>(f: (g: GanchoDeExecucoes) => T): T[] {
    const r: T[] = [];
    for (const g of this.ganchos) {
      try {
        r.push(f(g));
      } catch (e) {
        console.error("[execuções] gancho:", e);
      }
    }
    return r;
  }

  /** Os ganchos `antesDeRodar`: o menor teto, o modelo do roteador, ou a recusa (a primeira vence). */
  private conferirAntes(a: EmCurso) {
    for (const v of this.chamarGanchos((g) => g.antesDeRodar?.(a.ex, a.extra))) {
      if (!v) continue;
      if ("recusar" in v) {
        a.recusada = v.recusar;
        return;
      }
      if (typeof v.teto === "number" && v.teto > 0) {
        const teto = Math.min(v.teto, a.extra.teto ?? Infinity);
        a.extra = { ...a.extra, teto };
        a.ex.teto = teto;
      }
      if (v.modelo) {
        a.pedido = { ...a.pedido, modelo: v.modelo, ...(v.esforco ? { esforco: v.esforco } : {}) };
        a.ex.modelo = NOME_DO_MODELO[v.modelo] ?? v.modelo;
        if (v.esforco) a.ex.esforco = v.esforco;
      }
    }
  }

  private async rodar(a: EmCurso) {
    const id = a.ex.id;
    this.conferirAntes(a);
    if (a.recusada) {
      // não abre: nem o motor, nem a vaga da fila; vira `erro` com a entrega `problema` do motivo
      this.registrar(id, { tipo: "erro", mensagem: a.recusada.motivo });
      await this.finalizar(a, undefined, new Error(a.recusada.motivo));
      return;
    }
    this.registrar(id, { tipo: "estado", estado: "rodando" });
    const motor = this.motor();
    let fim: Extract<EventoDoMotor, { tipo: "fim" }> | undefined;
    let falha: unknown;
    if (typeof motor === "string") {
      this.registrar(id, { tipo: "erro", mensagem: motor });
      falha = new Error(motor);
    } else {
      const servicos: ServicosDoMotor = {
        pedirAprovacao: (ferramenta, entrada, sinal) => this.aprovacoes.criarEEsperar(a.ex, ferramenta, entrada, sinal),
        perguntar: (perguntas, sinal) => this.perguntar(a, perguntas, sinal),
      };
      try {
        const em = { execucao: a.ex, pedido: a.pedido, colunas: a.colunas, opcoes: opcoesDoMotor(a.extra) };
        for await (const ev of motor.executar(em, a.ctrl.signal, servicos)) {
          if (this.fechando || a.encerrarComo) break;
          this.registrar(id, ev);
          if (ev.tipo === "fim") fim = ev;
        }
      } catch (e) {
        falha = e;
      }
    }
    if (this.fechando) return;
    await this.finalizar(a, fim, falha);
  }

  private async finalizar(a: EmCurso, fim: Extract<EventoDoMotor, { tipo: "fim" }> | undefined, falha: unknown) {
    const ex = a.ex;
    const id = ex.id;
    let estado: EstadoDaExecucao;
    let motivo: string | undefined;
    if (a.encerrarComo) estado = a.encerrarComo;
    else if (falha) {
      estado = "erro";
      motivo = ex.erro ?? (falha instanceof Error ? falha.message : String(falha));
    } else if (fim) {
      estado = fim.ok ? "feito" : "erro";
      const doGancho = fim.ok ? undefined : this.chamarGanchos((g) => g.motivoDoFim?.(ex, fim)).find((m) => typeof m === "string" && m);
      if (!fim.ok) motivo = doGancho ?? ex.erro ?? fim.texto ?? fim.subtipo ?? "O Claude não conseguiu terminar.";
    } else {
      estado = "erro";
      motivo = ex.erro ?? "O motor parou sem dizer o resultado.";
    }
    if (ex.estado !== estado) this.registrar(id, { tipo: "estado", estado, ...(motivo ? { erro: motivo } : {}) });
    this.aprovacoes.cancelarPendentes(id);

    try {
      await this.entregaDoFim(a, estado, motivo);
    } catch (e) {
      console.error("[execuções] não deu para publicar a entrega do fim:", e);
    }
    const git = this.ctx.servicos.get("git") as ServicoGit | undefined;
    // cancelada também: o que o Claude já escreveu entra no histórico, com "(cancelada)" no assunto
    if (git)
      await git.commitDaExecucao(ex).catch((e) => console.error("[execuções] commit da execução falhou:", e instanceof Error ? e.message : e));

    this.chamarGanchos((g) => g.aoTerminar?.(ex));
    this.ativos.delete(id);
    // o SDK deu outro id à sessão (um `resume` que bifurcou): a próxima mensagem da fila retoma a sessão nova
    const velha = a.pedido.sessao;
    if (velha && ex.sessao && ex.sessao !== velha) {
      for (const b of this.ativos.values()) if (b.ex.estado === "fila" && b.pedido.sessao === velha) this.trocarSessao(b, ex.sessao);
    }
    for (const r of a.esperando) r(ex);
    this.bombear();
  }

  /**
   * A entrega sem `entregar` (§6.5): uma skill (ou rotina) que terminou sem entrega vira `resposta` com o texto do
   * `result`; uma falha vira `problema` com o motivo. Depois, o aviso no sino, que fala do resultado.
   */
  private async entregaDoFim(a: EmCurso, estado: EstadoDaExecucao, motivo?: string) {
    const ex = a.ex;
    // manutenção (/aplicar-acoes, /espelhar-*): nem entrega nem aviso; na falha, quem desfaz é a frente integrações
    if (ehManutencao(ex.fluxo)) return;
    if (estado === "feito" && !ex.entrega && (ex.fluxo.startsWith("/") || ex.rotina)) {
      const texto = (ex.texto ?? "").trim();
      const primeira = texto.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "") ?? "";
      await this.entregas.criar({
        execucao: ex.id,
        tipo: "resposta",
        titulo: `Pronto: ${ex.titulo}`,
        resumo: primeira.length > 140 ? primeira.slice(0, 138) + "…" : primeira || "Feito.",
        md: texto || "Feito.",
      });
    }
    if (estado === "erro" && a.recusada && !ex.entrega) {
      await this.entregas.criar({
        execucao: ex.id,
        tipo: "problema",
        titulo: a.recusada.titulo ?? `Não comecei: ${ex.titulo}`,
        resumo: a.recusada.motivo,
        md: a.recusada.md ?? `## O que aconteceu\n${a.recusada.motivo}`,
        onde: [["Ajustar os tetos", "config/tetos"], ["Ver o uso", "insights"]],
      });
    }
    if (estado === "erro") {
      const atual = ex.entrega ? this.entregas.obter(ex.entrega) : undefined;
      if (atual?.tipo !== "problema") {
        const etapa = ex.etapas.find((e) => e.estado === "erro");
        const onde = etapa ? `em **${etapa.nome}**` : "antes de terminar";
        await this.entregas.criar({
          execucao: ex.id,
          tipo: "problema",
          titulo: `Não consegui terminar: ${ex.titulo}`,
          resumo: motivo ?? "A execução falhou.",
          md: `## O que aconteceu\nO trabalho parou ${onde}.\n\n> ${(motivo ?? "A execução falhou.").replace(/\n/g, "\n> ")}\n\n## O que fazer\nClique em **Tentar de novo**. Se repetir, os registros da execução mostram o motivo.`,
          onde: [["Ver a execução", `atividade/${ex.id}`]],
        });
      }
    }
    if ((estado === "feito" || estado === "erro") && ex.entrega) {
      const en = this.entregas.obter(ex.entrega);
      if (!en) return;
      const ok = ex.etapas.find((e) => e.aprova);
      const txt =
        estado === "feito" && ex.decisao?.tipo === "aprovado" && ok?.aprova
          ? `<b>Feito: ${escapar(ok.aprova)}</b><br>${escapar(en.titulo)}`
          : `<b>${escapar(en.titulo)}</b><br>${escapar(en.resumo)}`;
      this.notificacoes.criar({ txt, rota: `entregas/${ex.id}`, tipo: estado === "erro" ? "problema" : "entrega" });
    }
  }

  // ------------------------------------------------------------------ o que a ponte decide por fora

  /** A aprovação ou a pergunta parou a execução: a vaga dela fica livre para a fila (como `passo()`, que só conta "rodando"). */
  parou(_id: string) {
    this.bombear();
  }

  recusou(id: string) {
    const a = this.ativos.get(id);
    if (!a) return;
    a.encerrarComo = "cancelado";
    queueMicrotask(() => a.ctrl.abort());
  }

  /**
   * A decisão que você tomou para a aprovação que estava pendente quando a ponte caiu, para esta parada da nova
   * execução: só com a mesma ferramenta **e a mesma entrada** (comparação profunda), e nunca para publicar.
   */
  decisaoPrevia(id: string, ferramenta: string, entrada: Record<string, unknown>): DecisaoPrevia | undefined {
    const a = this.ativos.get(id);
    if (!a?.decisoesPrevias.length || FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) return undefined;
    const k = a.decisoesPrevias.findIndex((d) => d.ferramenta === ferramenta && igualProfundo(d.entrada, entrada));
    return k >= 0 ? a.decisoesPrevias.splice(k, 1)[0] : undefined;
  }

  cancelar(id: string): boolean {
    const a = this.ativos.get(id);
    if (!a) {
      // uma execução de exemplo da demonstração parada em "rodando" ou "aguardando": não há processo, só o registro
      const ex = this.obter(id);
      if (!ex?.demonstracao || !["fila", "rodando", "aguardando"].includes(ex.estado)) return false;
      this.registrar(id, { tipo: "estado", estado: "cancelado" });
      this.aprovacoes.cancelarPendentes(id);
      return true;
    }
    if (!["fila", "rodando", "aguardando"].includes(a.ex.estado)) return false;
    const naFila = a.ex.estado === "fila";
    a.encerrarComo = "cancelado";
    this.registrar(id, { tipo: "estado", estado: "cancelado" });
    this.aprovacoes.cancelarPendentes(id);
    a.ctrl.abort();
    if (naFila) {
      this.fila = this.fila.filter((x) => x !== id);
      this.ativos.delete(id);
      for (const r of a.esperando) r(a.ex);
      // a seguinte da mesma sessão (ou a que continuava esta) pode começar
      this.bombear();
    }
    return true;
  }

  /**
   * Roda de novo, com o mesmo pedido e a **mesma origem** (o que era de rotina para de novo em Aprovações).
   * De uma `interrompida`, leva junto as decisões que você já tomou (ou a que vem no corpo) e as aplica na hora.
   */
  reexecutar(id: string, decisao?: PedidoDeDecisao): Execucao {
    const l = this.ctx.db.prepare("SELECT * FROM execucoes WHERE id = ?").get(id) as LinhaDeExecucao | undefined;
    if (!l) throw naoAchou("Esta execução não existe.");
    const velha = this.obter(id)!;
    const previas: DecisaoPrevia[] = [];
    if (velha.estado === "interrompida") {
      const pendente = this.aprovacoes.listar({ execucao: id, estado: "pendente" })[0];
      if (decisao && pendente) this.aprovacoes.decidir(pendente.id, decisao);
      // só a que estava pendente quando a ponte caiu (decidida depois do `fim` da interrompida): as decididas antes já
      // foram consumidas pela execução velha (o e-mail já saiu) e voltam a pedir o seu ok
      const caiu = velha.fim ?? 0;
      for (const ap of this.aprovacoes.listar({ execucao: id }).reverse()) {
        if (ap.estado !== "aprovada" && ap.estado !== "recusada") continue;
        if (ap.decidida === null || ap.decidida < caiu || FERRAMENTAS_DE_PUBLICAR.has(ap.ferramenta)) continue;
        previas.push({
          ferramenta: ap.ferramenta,
          entrada: ap.entrada,
          aprovado: ap.estado === "aprovada",
          ...(ap.entradaEditada ? { entradaEditada: ap.entradaEditada } : {}),
          ...(ap.nota ? { nota: ap.nota } : {}),
          ...(ap.resposta !== null ? { resposta: ap.resposta } : {}),
        });
      }
    }
    const pedido = JSON.parse(l.pedido) as PedidoDeExecucao;
    const extra = JSON.parse(l.extra) as ExtraDaExecucao;
    const { depoisDe: _d, chat: _c, ...semDepois } = pedido;
    const nova = this.abrir({ ...semDepois, sessao: null }, extra, velha, previas);
    return nova;
  }

  /** Abre uma execução de ajuste a partir de uma entrega (mesmo modelo, mesma origem). */
  ajustar(entregaDaExecucao: string, texto: string): Execucao {
    const l = this.ctx.db.prepare("SELECT * FROM execucoes WHERE id = ?").get(entregaDaExecucao) as LinhaDeExecucao | undefined;
    if (!l) throw naoAchou("Esta entrega não veio de uma execução que ainda existe.");
    const velha = JSON.parse(l.dados) as Execucao;
    const pedido = JSON.parse(l.pedido) as PedidoDeExecucao;
    const extra = JSON.parse(l.extra) as ExtraDaExecucao;
    const base = velha.fluxo.startsWith("/") ? velha.fluxo : velha.titulo;
    const { depoisDe: _d, chat: _c, ...semDepois } = pedido;
    return this.abrir({ ...semDepois, pedido: `${base} ${texto.trim()}`, sessao: null }, extra);
  }

  // ------------------------------------------------------------------ perguntas (§6.7)

  private perguntar(a: EmCurso, perguntas: unknown, sinal: AbortSignal): Promise<unknown> {
    // numa rotina (ou tarefa), ninguém está no chat: a pergunta vira uma aprovação do tipo "pergunta"
    if (a.ex.origem === "rotina" || a.ex.origem === "tarefa") return this.aprovacoes.perguntar(a.ex, perguntas, sinal);
    const id = `p-${randomUUID().slice(0, 8)}`;
    this.registrar(a.ex.id, { tipo: "pergunta", id, perguntas });
    // a execução foi para "aguardando": a vaga dela fica livre para a fila
    this.parou(a.ex.id);
    return new Promise((resolver, rejeitar) => {
      const aoAbortar = () => {
        a.pergunta = undefined;
        rejeitar(Object.assign(new Error("A execução foi cancelada."), { name: "AbortError" }));
      };
      sinal.addEventListener("abort", aoAbortar, { once: true });
      a.pergunta = {
        id,
        resolver: (r) => {
          sinal.removeEventListener("abort", aoAbortar);
          resolver(r);
        },
      };
    });
  }

  /** `POST /api/execucoes/:id/responder`. */
  responder(id: string, r: { pergunta?: string; respostas: unknown }): Execucao {
    const a = this.ativos.get(id);
    if (!a && !this.existe(id)) throw naoAchou("Esta execução não existe.");
    if (a?.pergunta && (!r.pergunta || r.pergunta === a.pergunta.id)) {
      const p = a.pergunta;
      a.pergunta = undefined;
      this.registrar(id, { tipo: "resposta", pergunta: p.id, respostas: r.respostas });
      p.resolver(r.respostas);
      return a.ex;
    }
    const ap = this.aprovacoes.listar({ execucao: id, estado: "pendente" }).find((x) => x.tipo === "pergunta" && (!r.pergunta || r.pergunta === x.id));
    if (ap) {
      this.aprovacoes.decidir(ap.id, { decisao: "aprovar", resposta: r.respostas });
      return this.obter(id)!;
    }
    throw conflito("Não há pergunta esperando resposta nesta execução.");
  }

  // ------------------------------------------------------------------ ciclo da ponte

  /**
   * No startup: a espera sobrevive à tela, não ao processo. O que estava rodando ou aguardando vira `interrompida`
   * (a aprovação continua pendente, com o rascunho); o que estava na fila volta para a fila.
   */
  recuperar() {
    const linhas = this.ctx.db
      .prepare("SELECT * FROM execucoes WHERE estado IN ('fila', 'rodando', 'aguardando') ORDER BY num")
      .all() as unknown as LinhaDeExecucao[];
    for (const l of linhas) {
      // as de exemplo da demonstração nunca rodam: ficam como estão no histórico
      if ((JSON.parse(l.dados) as Execucao).demonstracao) continue;
      if (l.estado === "fila") {
        const ex = JSON.parse(l.dados) as Execucao;
        this.ativos.set(ex.id, this.emCurso(ex, JSON.parse(l.pedido) as PedidoDeExecucao, JSON.parse(l.extra) as ExtraDaExecucao));
        this.fila.push(ex.id);
      } else {
        this.registrar(l.id, { tipo: "estado", estado: "interrompida", erro: "A ponte reiniciou no meio da execução." });
      }
    }
  }

  fechar() {
    this.fechando = true;
    this.aprovacoes.esquecer();
    for (const a of this.ativos.values()) a.ctrl.abort();
    this.canal.removeAllListeners();
  }
}

/** Igualdade profunda de valores JSON (a ordem das chaves não conta; a das listas, sim). */
export function igualProfundo(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => igualProfundo(x, bb[i]));
  }
  const ka = Object.keys(a as object).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b as object, k) && igualProfundo((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
