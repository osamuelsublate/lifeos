import { comPreviaDaAlteracao, FERRAMENTA_APP_ALTERAR } from "../apps/claude-app.ts";
import { FERRAMENTAS_DE_PUBLICAR } from "../contrato/aprovacao.ts";
import type { DecisaoDeAprovacao, EventoDaExecucao, Execucao } from "../contrato/execucao.ts";
import type { ServicoAprovacoes } from "../contrato/servicos.ts";
import { conflito, naoAchou } from "../nucleo/erros.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import type { Entregas } from "./entregas.ts";
import { conectorDe, escapar, rascunhoDaAcao, resumoDaAcao } from "./forma.ts";
import type { Notificacoes } from "./notificacoes.ts";

export type TipoDeAprovacao = "acao" | "pergunta" | "publicar";
export type EstadoDaAprovacao = "pendente" | "aprovada" | "recusada" | "cancelada";

/** Uma aprovação como a API devolve. */
export interface Aprovacao {
  id: string;
  execucao: string;
  titulo: string;
  fluxo: string;
  gatilho: string;
  origem: string;
  tipo: TipoDeAprovacao;
  ferramenta: string;
  conector: string | null;
  /** A frase da ação: "Enviar e-mail: Contrato do apartamento". */
  acao: string;
  entrada: Record<string, unknown>;
  rascunho: string | null;
  estado: EstadoDaAprovacao;
  criada: number;
  decidida: number | null;
  entradaEditada: Record<string, unknown> | null;
  editado: boolean;
  nota: string | null;
  resposta: unknown;
}

interface Linha {
  id: string;
  num: number;
  execucao: string;
  tipo: TipoDeAprovacao;
  ferramenta: string;
  acao: string;
  entrada: string;
  rascunho: string | null;
  estado: EstadoDaAprovacao;
  criada: number;
  decidida: number | null;
  entrada_editada: string | null;
  nota: string | null;
  resposta: string | null;
  editado: number;
}

/** O que as aprovações precisam do núcleo de execuções. */
export interface NucleoDasAprovacoes {
  obter(id: string): Execucao | undefined;
  registrar(id: string, ev: EventoDaExecucao): void;
  /** A aprovação parou a execução: libera a vaga na fila. */
  parou(id: string): void;
  /** O usuário recusou: a execução termina como cancelada (as etapas seguintes nunca rodam). */
  recusou(id: string): void;
  /** A decisão já tomada antes (reexecutar uma interrompida), para a parada com esta ferramenta e esta entrada. */
  decisaoPrevia(id: string, ferramenta: string, entrada: Record<string, unknown>): DecisaoPrevia | undefined;
}

export interface DecisaoPrevia {
  ferramenta: string;
  /** A entrada que você viu na aprovação: a nova parada só reaproveita a decisão com a entrada igual. */
  entrada: Record<string, unknown>;
  aprovado: boolean;
  entradaEditada?: Record<string, unknown>;
  nota?: string;
  resposta?: unknown;
}

export interface PedidoDeDecisao {
  decisao: "aprovar" | "recusar";
  entradaEditada?: Record<string, unknown>;
  nota?: string;
  resposta?: unknown;
}

interface Espera {
  resolver: (d: DecisaoDeAprovacao & { resposta?: unknown }) => void;
  execucao: string;
}

const abortado = () => Object.assign(new Error("A execução foi cancelada."), { name: "AbortError" });

/**
 * Aprovações (prompt §6.4, docs/06 Parte 2). A regra de quem para está em `decidir()` (contrato/aprovacao.ts); aqui
 * fica o que acontece quando para: grava, publica o aviso "Falta o seu ok", e espera a decisão.
 *
 * **A espera sobrevive à tela, não ao processo.** Ela vive numa promessa em memória; se a ponte reinicia, a execução vira
 * `interrompida`, a aprovação continua `pendente` com o rascunho, e a decisão tomada depois é aplicada por
 * `POST /api/execucoes/:id/reexecutar`.
 */
export class Aprovacoes implements ServicoAprovacoes {
  private esperas = new Map<string, Espera>();
  private num: number;

  constructor(
    private readonly ctx: Contexto,
    private readonly nucleo: NucleoDasAprovacoes,
    private readonly entregas: Entregas,
    private readonly notificacoes: Notificacoes,
  ) {
    this.num = 0;
    this.sincronizarContador();
  }

  /** O próximo `ap-<n>` continua depois do maior que está no SQLite (a demonstração semeia por fora). */
  sincronizarContador() {
    const m = (this.ctx.db.prepare("SELECT MAX(num) AS m FROM aprovacoes").get() as { m: number | null }).m;
    this.num = Math.max(this.num, m ?? 0);
  }

  async criarEEsperar(ex: Execucao, ferramenta: string, entrada: Record<string, unknown>, sinal: AbortSignal): Promise<DecisaoDeAprovacao> {
    const tipo: TipoDeAprovacao = FERRAMENTAS_DE_PUBLICAR.has(ferramenta) ? "publicar" : "acao";
    // mudar os dados de um app (onda 5.1): a pessoa vê as linhas afetadas (a prévia roda e desfaz; nada muda aqui)
    const mostrada = ferramenta === FERRAMENTA_APP_ALTERAR ? comPreviaDaAlteracao(this.ctx.config, entrada) : entrada;
    const d = await this.parar(ex, tipo, ferramenta, mostrada, resumoDaAcao(ferramenta, entrada), sinal);
    return { aprovado: d.aprovado, ...(d.entradaEditada ? { entradaEditada: d.entradaEditada } : {}), ...(d.nota ? { nota: d.nota } : {}) };
  }

  /** Numa rotina (ou tarefa), a pergunta do Claude vira uma aprovação do tipo "pergunta" (§6.7). */
  async perguntar(ex: Execucao, perguntas: unknown, sinal: AbortSignal): Promise<unknown> {
    const entrada = (perguntas && typeof perguntas === "object" ? perguntas : { perguntas }) as Record<string, unknown>;
    const d = await this.parar(ex, "pergunta", "AskUserQuestion", entrada, `Responder: ${primeiraPergunta(perguntas)}`, sinal);
    if (!d.aprovado) throw Object.assign(new Error("Você recusou responder."), { name: "AbortError" });
    return d.resposta;
  }

  private async parar(
    ex: Execucao,
    tipo: TipoDeAprovacao,
    ferramenta: string,
    entrada: Record<string, unknown>,
    acao: string,
    sinal: AbortSignal,
  ): Promise<DecisaoDeAprovacao & { resposta?: unknown }> {
    if (sinal.aborted) throw abortado();
    const id = `ap-${++this.num}`;
    const rascunho = tipo === "pergunta" ? null : rascunhoDaAcao(ferramenta, entrada);
    this.ctx.db
      .prepare(
        "INSERT INTO aprovacoes (id, num, execucao, tipo, ferramenta, acao, entrada, rascunho, estado, criada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?)",
      )
      .run(id, this.num, ex.id, tipo, ferramenta, acao, JSON.stringify(entrada ?? {}), rascunho, Date.now());
    this.nucleo.registrar(ex.id, { tipo: "aprovacao", id, ferramenta, entrada, resumo: acao });

    // rodar de novo uma interrompida: a decisão que você já tomou vale para esta parada
    const previa = this.nucleo.decisaoPrevia(ex.id, ferramenta, entrada ?? {});
    if (previa) {
      const r = this.decidir(id, {
        decisao: previa.aprovado ? "aprovar" : "recusar",
        ...(previa.entradaEditada ? { entradaEditada: previa.entradaEditada } : {}),
        nota: previa.nota ?? "decisão tomada antes do reinício da ponte",
        ...(previa.resposta !== undefined ? { resposta: previa.resposta } : {}),
      });
      if (r.estado !== "aprovada") this.nucleo.recusou(ex.id);
      return { aprovado: r.estado === "aprovada", ...(r.entradaEditada ? { entradaEditada: r.entradaEditada } : {}), ...(r.nota ? { nota: r.nota } : {}), resposta: r.resposta };
    }

    const atual = this.nucleo.obter(ex.id) ?? ex;
    const manchete = atual.entrega ? (this.entregas.obter(atual.entrega)?.titulo ?? atual.titulo) : atual.titulo;
    const falta = tipo === "pergunta" ? "Falta a sua resposta" : "Falta o seu ok";
    this.notificacoes.criar({ txt: `<b>${escapar(manchete)}</b><br>${falta}: ${escapar(acao)}`, rota: `aprovacoes/${ex.id}`, tipo: "aprovacao" });
    const ap = this.obter(id)!;
    this.ctx.eventos.emitir("aprovacao", ap);
    this.ctx.eventos.mudou({ recurso: "aprovacoes", id, op: "criou", dado: ap });
    this.nucleo.parou(ex.id);

    return new Promise((resolver, rejeitar) => {
      const aoAbortar = () => {
        this.esperas.delete(id);
        rejeitar(abortado());
      };
      this.esperas.set(id, {
        execucao: ex.id,
        resolver: (d) => {
          sinal.removeEventListener("abort", aoAbortar);
          resolver(d);
        },
      });
      sinal.addEventListener("abort", aoAbortar, { once: true });
    });
  }

  /** `POST /api/aprovacoes/:id`. Sem espera viva (a ponte reiniciou), grava a decisão para o "Rodar de novo". */
  decidir(idOuExecucao: string, p: PedidoDeDecisao): Aprovacao & { interrompida: boolean } {
    const ap = this.achar(idOuExecucao, true);
    if (!ap) throw naoAchou("Não há aprovação com este número.");
    if (ap.estado !== "pendente") throw conflito("Esta aprovação já foi decidida.");
    const aprovado = p.decisao === "aprovar";
    // uma execução de exemplo da demonstração parada aqui nunca teve processo: segue o caminho de uma interrompida
    // (a decisão fica guardada e "Rodar de novo" a aplica)
    const daDemonstracao = this.nucleo.obter(ap.execucao);
    if (daDemonstracao?.demonstracao && daDemonstracao.estado === "aguardando" && !this.esperas.has(ap.id)) {
      this.nucleo.registrar(ap.execucao, { tipo: "estado", estado: "interrompida", erro: "Execução de exemplo da demonstração: ela não roda. Rode de novo para seguir com a sua decisão." });
    }
    const quando = Date.now();
    const editado = aprovado && !!p.entradaEditada && JSON.stringify(p.entradaEditada) !== JSON.stringify(ap.entrada);
    const rascunhoNovo = editado ? rascunhoDaAcao(ap.ferramenta, p.entradaEditada) : null;
    this.ctx.db
      .prepare("UPDATE aprovacoes SET estado = ?, decidida = ?, entrada_editada = ?, nota = ?, resposta = ?, editado = ? WHERE id = ?")
      .run(
        aprovado ? "aprovada" : "recusada",
        quando,
        editado ? JSON.stringify(p.entradaEditada) : null,
        p.nota ?? null,
        p.resposta === undefined ? null : JSON.stringify(p.resposta),
        editado ? 1 : 0,
        ap.id,
      );

    if (ap.tipo === "pergunta" && aprovado) {
      this.nucleo.registrar(ap.execucao, { tipo: "resposta", pergunta: ap.id, respostas: p.resposta ?? null });
    } else {
      this.nucleo.registrar(ap.execucao, {
        tipo: "decisao",
        aprovacao: ap.id,
        decisao: aprovado ? "aprovado" : "recusado",
        ...(editado ? { editado: true, rascunho: rascunhoNovo } : {}),
        ...(p.nota ? { nota: p.nota } : {}),
      });
    }
    const ex = this.nucleo.obter(ap.execucao);
    if (ex?.decisao) void this.entregas.gravarDecisao(ap.execucao, ex.decisao);

    const espera = this.esperas.get(ap.id);
    this.esperas.delete(ap.id);
    if (espera) {
      if (!aprovado) this.nucleo.recusou(ap.execucao);
      espera.resolver({
        aprovado,
        ...(editado ? { entradaEditada: p.entradaEditada } : {}),
        ...(p.nota ? { nota: p.nota } : {}),
        ...(p.resposta !== undefined ? { resposta: p.resposta } : {}),
      });
    }
    const final = this.obter(ap.id)!;
    this.ctx.eventos.emitir("aprovacao", final);
    this.ctx.eventos.mudou({ recurso: "aprovacoes", id: ap.id, op: "mudou", dado: final });
    return { ...final, interrompida: !espera };
  }

  /** A execução terminou ou foi cancelada antes da decisão. */
  cancelarPendentes(execucao: string) {
    const pend = this.ctx.db.prepare("SELECT id FROM aprovacoes WHERE execucao = ? AND estado = 'pendente'").all(execucao) as Array<{ id: string }>;
    for (const { id } of pend) {
      this.ctx.db.prepare("UPDATE aprovacoes SET estado = 'cancelada', decidida = ? WHERE id = ?").run(Date.now(), id);
      this.esperas.delete(id);
      const ap = this.obter(id)!;
      this.ctx.eventos.emitir("aprovacao", ap);
      this.ctx.eventos.mudou({ recurso: "aprovacoes", id, op: "mudou", dado: ap });
    }
  }

  temEspera(id: string): boolean {
    return this.esperas.has(id);
  }

  /** Esquece as esperas (a ponte está fechando): quem esperava recebe o abort do próprio sinal. */
  esquecer() {
    this.esperas.clear();
  }

  obter(id: string): Aprovacao | undefined {
    const l = this.ctx.db.prepare("SELECT * FROM aprovacoes WHERE id = ?").get(id) as Linha | undefined;
    return l ? this.completar(l) : undefined;
  }

  /** Pelo id (`ap-<n>`) ou pelo número da execução (o que o front usa em `#/aprovacoes/<id>`): a pendente, ou a mais nova. */
  achar(id: string, preferirPendente = true): Aprovacao | undefined {
    if (id.startsWith("ap-")) return this.obter(id);
    const l = this.ctx.db
      .prepare(
        `SELECT * FROM aprovacoes WHERE execucao = ? ORDER BY ${preferirPendente ? "CASE estado WHEN 'pendente' THEN 0 ELSE 1 END," : ""} num DESC LIMIT 1`,
      )
      .get(id) as Linha | undefined;
    return l ? this.completar(l) : undefined;
  }

  /** `estado`: pendente | resolvidas | aprovada | recusada | cancelada. */
  listar(f: { estado?: string; execucao?: string; limite?: number } = {}): Aprovacao[] {
    const onde: string[] = [];
    const args: Array<string | number> = [];
    if (f.estado === "resolvidas") onde.push("estado <> 'pendente'");
    else if (f.estado) (onde.push("estado = ?"), args.push(f.estado));
    if (f.execucao) (onde.push("execucao = ?"), args.push(f.execucao));
    args.push(f.limite ?? 200);
    const sql = `SELECT * FROM aprovacoes ${onde.length ? "WHERE " + onde.join(" AND ") : ""} ORDER BY num DESC LIMIT ?`;
    return (this.ctx.db.prepare(sql).all(...args) as unknown as Linha[]).map((l) => this.completar(l));
  }

  private completar(l: Linha): Aprovacao {
    const ex = this.nucleo.obter(l.execucao);
    const editada = l.entrada_editada ? (JSON.parse(l.entrada_editada) as Record<string, unknown>) : null;
    return {
      id: l.id,
      execucao: l.execucao,
      titulo: ex?.titulo ?? "",
      fluxo: ex?.fluxo ?? "",
      gatilho: ex?.gatilho ?? "",
      origem: ex?.origem ?? "",
      tipo: l.tipo,
      ferramenta: l.ferramenta,
      conector: conectorDe(l.ferramenta),
      acao: l.acao,
      entrada: JSON.parse(l.entrada) as Record<string, unknown>,
      rascunho: editada ? (rascunhoDaAcao(l.ferramenta, editada) ?? l.rascunho) : l.rascunho,
      estado: l.estado,
      criada: l.criada,
      decidida: l.decidida,
      entradaEditada: editada,
      editado: !!l.editado,
      nota: l.nota,
      resposta: l.resposta === null ? null : JSON.parse(l.resposta),
    };
  }
}

function primeiraPergunta(p: unknown): string {
  const q = (p as { questions?: Array<{ question?: string }> } | null)?.questions?.[0]?.question;
  if (typeof q === "string") return q;
  return typeof p === "string" ? p : "uma pergunta do Claude";
}
