import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  ESPERA_DO_LOTE_MS,
  NovaAcao,
  ResultadoDeAcao,
  type AcaoDeIntegracao,
  type OperacaoDeAcao,
} from "../contrato/acoes.ts";
import { ehFerramentaDeApagar, PedidoDeExecucao } from "../contrato/execucao.ts";
import type { ConectoresDescobertos, ServicoAcoes, ServicoExecucoes, ServicoNotificacoes } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, naoAchou } from "../nucleo/erros.ts";
import { ferramentasParaOps, mensagemSemConector, NOME_DO_RECURSO, type Conectores, type RecursoDeConector } from "./conectores.ts";
import { relogioDe } from "./relogio.ts";

/**
 * A fila de ações diretas em integrações (contrato/acoes.ts): a tela já mudou; aqui a ação espera ~2 s por outras,
 * vira UMA execução curta de `/aplicar-acoes`, e cada uma volta confirmada (`aplicada`) ou desfeita (`falhou`).
 */

export const TETO_DO_LOTE = 0.05;
export const TURNOS_DO_LOTE = 12;
export const FERRAMENTA_DE_RESULTADO = "mcp__lifeos__acao_resultado";
export const NAO_CONFIRMOU = "O Claude não confirmou.";

export type Recurso = "evento" | "email" | "agenda";

/** Para pôr texto dentro do HTML de uma notificação. */
export const escaparHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** O erro que volta do Claude, como texto puro numa linha (sem caracteres de controle), com tamanho limitado. */
export const textoDoErro = (s: string | undefined) =>
  (s ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);

interface Linha {
  id: string;
  op: string;
  recurso: string;
  alvo: string;
  externo_id: string | null;
  dados: string;
  antes: string;
  estado: string;
  criada: number;
  atualizada: number;
  execucao: string | null;
  erro: string | null;
}

export interface AcaoGravada extends AcaoDeIntegracao {
  recurso: Recurso;
  atualizada: number;
}

const recursoDaOp = (op: OperacaoDeAcao) => op.split(".")[0] as Recurso;
export const conectorDoRecurso = (r: Recurso): RecursoDeConector => (r === "email" ? "email" : "agenda");

function daLinha(l: Linha): AcaoGravada {
  return {
    id: l.id,
    op: l.op as OperacaoDeAcao,
    recurso: l.recurso as Recurso,
    alvo: l.alvo,
    externo_id: l.externo_id,
    dados: JSON.parse(l.dados) as Record<string, unknown>,
    antes: JSON.parse(l.antes) as Record<string, unknown>,
    estado: l.estado as AcaoDeIntegracao["estado"],
    criada: l.criada,
    atualizada: l.atualizada,
    execucao: l.execucao,
    erro: l.erro,
  };
}

/** Os campos que cada operação de e-mail leva ao Claude. Nada do conteúdo do e-mail recebido entra no pedido. */
const CAMPOS_DO_EMAIL: Partial<Record<OperacaoDeAcao, string[]>> = {
  "email.arquivar": ["remover"],
  "email.lido": ["lido"],
  "email.estrela": ["estrela"],
  "email.marcador": ["adicionar", "remover"],
  "email.mover": ["adicionar", "remover", "pasta"],
  "email.adiar": ["ate", "adicionar", "remover"],
  "email.rascunho": ["para", "cc", "cco", "assunto", "corpo", "conversa", "em_resposta_a", "rascunho_id"],
  "email.enviar": ["para", "cc", "cco", "assunto", "corpo", "conversa", "em_resposta_a", "rascunho_id"],
};

/**
 * Os campos que cada operação de evento e de agenda leva ao Claude: os ids, as datas e horas, o escopo e a ocorrência
 * e os campos que a pessoa muda na tela. O resto do evento (a descrição e os convidados que vieram do Google, os
 * campos do cofre) não entra no pedido; `dados` já traz só o que mudou.
 */
const TEMPO = ["inicio", "fim", "dia_todo", "repete", "rrule", "excecoes"];
const SERIE = ["escopo", "ocorrencia"];
const DO_EVENTO = ["titulo", ...TEMPO, "agenda", "local", "link", "pessoas", "descricao", "anexos"];
const CAMPOS_DO_EVENTO: Partial<Record<OperacaoDeAcao, string[]>> = {
  "evento.criar": [...DO_EVENTO, "agenda_externo_id"],
  // `agenda_externo_id`: a agenda do Google em que o evento está (o `calendarId` da chamada)
  "evento.mover": [...TEMPO, ...SERIE, "agenda_externo_id"],
  "evento.editar": [...DO_EVENTO, ...SERIE, "agenda_externo_id"],
  "evento.apagar": [...SERIE, "agenda_externo_id"],
  "agenda.editar": ["nome"],
};

type AcaoDoPedido = Pick<AcaoDeIntegracao, "id" | "op" | "alvo" | "externo_id" | "dados"> & { antes?: Record<string, unknown> };

/**
 * Uma ação no formato que `/aplicar-acoes` lê, o mesmo de `NovaAcao` com o id: `{ id, op, alvo, externo_id, dados,
 * antes }`. `dados` leva só os campos da operação (a lista branca de cada uma: ids, datas, marcadores, o que a pessoa
 * escreveu); campos com `_` são da ponte e nunca vão. O `antes` vai sempre vazio: ele fica só na ponte, para desfazer
 * (é o estado do espelho, com conteúdo de fora).
 */
export function itemDoPedido(a: AcaoDoPedido): Record<string, unknown> {
  const campos = CAMPOS_DO_EMAIL[a.op] ?? CAMPOS_DO_EVENTO[a.op];
  const o = a.dados ?? {};
  const dados =
    campos === undefined
      ? Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")))
      : Object.fromEntries(campos.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  return { id: a.id, op: a.op, alvo: a.alvo, externo_id: a.externo_id ?? null, dados, antes: {} };
}

export const ABRE = "<acoes-lifeos>";
export const FECHA = "</acoes-lifeos>";

/**
 * O pedido de `/aplicar-acoes`: a lista em JSON entre marcadores. `<`, `>` e `&` viram `<`… (o JSON continua o
 * mesmo), então nenhum texto dentro de um campo consegue fechar o marcador nem parecer outra instrução.
 */
export function montarPedido(acoes: AcaoDoPedido[]): string {
  const json = JSON.stringify(acoes.map(itemDoPedido), null, 1)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
  return `/aplicar-acoes\n${ABRE}\n${json}\n${FECHA}`;
}

const MOVER_OU_EDITAR = new Set(["evento.mover", "evento.editar"]);

/**
 * A que parte de uma série a ação se aplica. "todos" é a série inteira (a ocorrência de onde a pessoa arrastou não
 * muda o alvo); "este" e "seguintes" valem para uma ocorrência. Sem escopo (evento solto, criar) = "todos".
 */
function parteDaSerie(d: Record<string, unknown>): string {
  const escopo = typeof d.escopo === "string" ? d.escopo : "todos";
  return escopo === "todos" ? "todos" : `${escopo}:${String(d.ocorrencia ?? "")}`;
}

const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const igual = (a: unknown) => (b: unknown) => isDeepStrictEqual(a, b);

/** Junta os campos; `adicionar` e `remover` como conjuntos: o que entrou em um sai do outro. */
function juntarDados(velhos: Record<string, unknown>, novos: Record<string, unknown>): Record<string, unknown> {
  const dados = { ...velhos, ...novos };
  if ("adicionar" in velhos || "remover" in velhos || "adicionar" in novos || "remover" in novos) {
    const unir = (a: unknown[], b: unknown[]) => [...a, ...b.filter((x) => !a.some(igual(x)))];
    const novosAd = lista(novos.adicionar);
    const novosRm = lista(novos.remover);
    dados.adicionar = unir(lista(velhos.adicionar).filter((x) => !novosRm.some(igual(x))), novosAd);
    dados.remover = unir(lista(velhos.remover).filter((x) => !novosAd.some(igual(x))), novosRm);
  }
  return dados;
}

/** Funde a ação nova na pendente do mesmo alvo. `null` = não funde (entra como outra ação). */
function fundir(velha: AcaoGravada, nova: NovaAcao): { op: OperacaoDeAcao; dados: Record<string, unknown>; desfeita?: boolean } | null {
  // ocorrências diferentes da mesma série (ou "só este" × a série inteira) são ações diferentes
  if (velha.recurso !== "email" && parteDaSerie(velha.dados) !== parteDaSerie(nova.dados)) return null;
  const dados = juntarDados(velha.dados, nova.dados);
  if (velha.op === nova.op) return { op: velha.op, dados };
  if (velha.op === "evento.criar" && MOVER_OU_EDITAR.has(nova.op)) return { op: "evento.criar", dados };
  if (velha.op === "evento.criar" && nova.op === "evento.apagar") return { op: "evento.criar", dados: velha.dados, desfeita: true };
  if (MOVER_OU_EDITAR.has(velha.op) && MOVER_OU_EDITAR.has(nova.op)) return { op: "evento.editar", dados };
  if (MOVER_OU_EDITAR.has(velha.op) && nova.op === "evento.apagar") return { op: "evento.apagar", dados: nova.dados };
  return null;
}

/** Campos de controle (como aplicar), não de estado: não contam para "voltou ao que era". */
const CONTROLE = new Set(["escopo", "adicionar", "remover", "ate", "volta"]);

/** O estado final é igual ao de antes (estrela ligada e desligada): não há o que mandar. */
function voltouAoAntes(op: OperacaoDeAcao, dados: Record<string, unknown>, antes: Record<string, unknown>): boolean {
  if (op === "evento.criar" || op === "evento.apagar" || op === "email.enviar" || op === "email.rascunho") return false;
  const chaves = Object.keys(dados).filter((k) => !CONTROLE.has(k));
  return chaves.length > 0 && chaves.every((k) => k in antes && isDeepStrictEqual(antes[k], dados[k]));
}

export class FilaDeAcoes implements ServicoAcoes {
  private cancelarLote: (() => void) | null = null;
  private readonly ouvintes = new Set<(a: AcaoGravada) => void>();

  constructor(
    private readonly ctx: Contexto,
    private readonly conectores: Conectores,
  ) {}

  /** Ao subir: o que estava no ar quando a ponte caiu não tem mais como ser confirmado; o pendente segue. */
  recuperar() {
    const agora = relogioDe(this.ctx).agora();
    const presas = this.listarPor("estado = 'enviada'");
    for (const a of presas) this.fechar(a.id, "falhou", null, "A ponte reiniciou antes de o Claude confirmar.");
    this.ctx.db.prepare("DELETE FROM acoes_integracao WHERE estado IN ('aplicada','falhou','desfeita') AND atualizada < ?").run(agora - 30 * 86400_000);
    if (this.listarPor("estado = 'pendente'").length) this.armarLote();
  }

  aoMudar(f: (a: AcaoGravada) => void): () => void {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  }

  private listarPor(onde: string, ...args: Array<string | number>): AcaoGravada[] {
    return (this.ctx.db.prepare(`SELECT * FROM acoes_integracao WHERE ${onde} ORDER BY criada, rowid`).all(...args) as unknown as Linha[]).map(daLinha);
  }

  obter(id: string): AcaoGravada | undefined {
    const l = this.ctx.db.prepare("SELECT * FROM acoes_integracao WHERE id = ?").get(id) as unknown as Linha | undefined;
    return l ? daLinha(l) : undefined;
  }

  /** As que ainda não terminaram (a fatia `acoes` do estado). */
  pendentes(): AcaoGravada[] {
    return this.listarPor("estado IN ('pendente','enviada')");
  }

  recentes(limite = 100): AcaoGravada[] {
    return (
      this.ctx.db.prepare("SELECT * FROM acoes_integracao ORDER BY atualizada DESC, rowid DESC LIMIT ?").all(limite) as unknown as Linha[]
    ).map(daLinha);
  }

  private avisar(a: AcaoGravada, op: "criou" | "mudou") {
    this.ctx.eventos.mudou({ recurso: "acoes", id: a.id, op, dado: a });
    for (const f of this.ouvintes) {
      try {
        f(a);
      } catch (e) {
        console.error("[integrações] ouvinte de ação", e);
      }
    }
  }

  enfileirar(entrada: NovaAcao): AcaoGravada {
    const nova = NovaAcao.parse(entrada);
    const agora = relogioDe(this.ctx).agora();
    const recurso = recursoDaOp(nova.op);
    const rc = conectorDoRecurso(recurso);

    if (!this.conectores.servidorPara(rc)) {
      const a = this.inserir(nova, recurso, agora, "falhou", mensagemSemConector(rc));
      this.avisar(a, "criou");
      return a;
    }

    const pendente = this.listarPor("alvo = ? AND recurso = ? AND estado = 'pendente'", nova.alvo, recurso);
    for (const velha of pendente.reverse()) {
      const f = fundir(velha, nova);
      if (!f) continue;
      const antes = { ...nova.antes, ...velha.antes }; // o "antes" mais antigo vence: desfazer volta ao começo
      const externo = nova.externo_id ?? velha.externo_id ?? null;
      const desfeita = f.desfeita || voltouAoAntes(f.op, f.dados, antes);
      this.ctx.db
        .prepare("UPDATE acoes_integracao SET op = ?, dados = ?, antes = ?, externo_id = ?, estado = ?, atualizada = ? WHERE id = ?")
        .run(f.op, JSON.stringify(f.dados), JSON.stringify(antes), externo, desfeita ? "desfeita" : "pendente", agora, velha.id);
      const a = this.obter(velha.id)!;
      this.avisar(a, "mudou");
      this.armarLote();
      return a;
    }

    const a = this.inserir(nova, recurso, agora, "pendente", null);
    this.avisar(a, "criou");
    this.armarLote();
    return a;
  }

  private inserir(nova: NovaAcao, recurso: Recurso, agora: number, estado: string, erro: string | null): AcaoGravada {
    const id = "a-" + randomUUID().slice(0, 12);
    this.ctx.db
      .prepare(
        "INSERT INTO acoes_integracao (id, op, recurso, alvo, externo_id, dados, antes, estado, criada, atualizada, erro) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      )
      .run(id, nova.op, recurso, nova.alvo, nova.externo_id ?? null, JSON.stringify(nova.dados), JSON.stringify(nova.antes), estado, agora, agora, erro);
    return this.obter(id)!;
  }

  /** (Re)arma o lote: ESPERA_DO_LOTE_MS depois da última ação. */
  private armarLote() {
    this.cancelarLote?.();
    this.cancelarLote = relogioDe(this.ctx).depois(ESPERA_DO_LOTE_MS, () => {
      this.cancelarLote = null;
      void this.descarregar();
    });
  }

  /** Abre a execução do lote com tudo o que está pendente. Devolve o id da execução (ou `null`). */
  async descarregar(): Promise<string | null> {
    // um alvo com uma ação no ar espera o lote dela terminar (o lote seguinte rearma): nunca dois em paralelo
    const noAr = new Set(this.listarPor("estado = 'enviada'").map((a) => `${a.recurso}:${a.alvo}`));
    const acoes = this.listarPor("estado = 'pendente'").filter((a) => !noAr.has(`${a.recurso}:${a.alvo}`));
    if (!acoes.length) return null;

    const ferramentas = new Set<string>([FERRAMENTA_DE_RESULTADO]);
    const vao: AcaoGravada[] = [];
    const porConector = new Map<RecursoDeConector, OperacaoDeAcao[]>();
    for (const a of acoes) {
      const rc = conectorDoRecurso(a.recurso);
      if (!this.conectores.servidorPara(rc)) {
        this.fechar(a.id, "falhou", null, mensagemSemConector(rc));
        continue;
      }
      porConector.set(rc, [...(porConector.get(rc) ?? []), a.op]);
      vao.push(a);
    }
    if (!vao.length) return null;
    // a lista de ferramentas de um conector pode estar velha (sem a que a operação precisa, como o `delete_event`): aí
    // relê os conectores uma vez antes de abrir o lote, em vez de abrir sem a ferramenta e falhar (uso real, 30/11)
    const faltaFerramenta = () =>
      [...porConector].some(([rc, ops]) => {
        const c = this.conectores.servidorPara(rc);
        return !!c && ops.some((op) => !ferramentasParaOps(c, [op]).length || (op === "evento.apagar" && !ferramentasParaOps(c, [op]).some(ehFerramentaDeApagar)));
      });
    if (faltaFerramenta() && this.ctx.config.motor === "claude") {
      const d = this.ctx.servicos.get("conectores:descobertos") as ConectoresDescobertos | undefined;
      await d?.atualizar?.().catch(() => undefined);
    }
    for (const [rc, ops] of porConector) {
      const c = this.conectores.servidorPara(rc);
      if (c) for (const f of ferramentasParaOps(c, ops)) ferramentas.add(f);
    }

    const execucoes = this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined;
    if (!execucoes) {
      for (const a of vao) this.fechar(a.id, "falhou", null, "O Claude não está disponível agora. Tente de novo em instantes.");
      return null;
    }
    let exId: string;
    try {
      const ex = execucoes.abrir(
        PedidoDeExecucao.parse({ pedido: montarPedido(vao), modelo: "haiku", origem: "voce", tela: "Integrações" }),
        // o lote não escreve nada no cofre (`escrita: []`): só fala com o conector e confirma
        { teto: TETO_DO_LOTE, maxTurnos: TURNOS_DO_LOTE, ferramentas: [...ferramentas].sort(), colunas: { livre: [], aprovacao: [], nunca: [], escrita: [] } },
      );
      exId = ex.id;
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : "Não deu para abrir a execução.";
      for (const a of vao) this.fechar(a.id, "falhou", null, msg);
      return null;
    }

    const agora = relogioDe(this.ctx).agora();
    const marcar = this.ctx.db.prepare("UPDATE acoes_integracao SET estado = 'enviada', execucao = ?, atualizada = ? WHERE id = ? AND estado = 'pendente'");
    for (const a of vao) {
      marcar.run(exId, agora, a.id);
      this.avisar(this.obter(a.id)!, "mudou");
    }

    const terminou = () => {
      for (const a of this.listarPor("execucao = ? AND estado = 'enviada'", exId)) this.fechar(a.id, "falhou", null, NAO_CONFIRMOU);
      // o que esperou este lote terminar sai agora
      if (this.listarPor("estado = 'pendente'").length) this.armarLote();
    };
    execucoes.esperar(exId).then(terminou, terminou);
    return exId;
  }

  /**
   * `mcp__lifeos__acao_resultado`: o Claude confirma (ou não) uma ação. Com `execucao` (a ferramenta sempre manda a
   * da execução que chama), só vale para uma ação `enviada` naquele lote: uma execução não fecha a ação de outra.
   */
  resultado(r: { id: string; ok: boolean; externo_id?: string; erro?: string }, execucao?: string): void {
    const res = ResultadoDeAcao.parse(r);
    const a = this.obter(res.id);
    if (!a) throw naoAchou(`Ação ${res.id} não encontrada.`);
    if (execucao !== undefined) {
      if (a.execucao !== execucao) throw new ErroDaPonte(403, "outra_execucao", `A ação ${res.id} não é desta execução.`);
      if (a.estado !== "enviada") {
        if (a.estado === "pendente") throw new ErroDaPonte(409, "nao_enviada", `A ação ${res.id} não foi enviada a esta execução.`);
        return; // já fechada: repetir não muda nada
      }
    }
    if (a.estado !== "pendente" && a.estado !== "enviada") return; // já fechada: repetir não muda nada
    this.fechar(a.id, res.ok ? "aplicada" : "falhou", res.externo_id ?? null, res.ok ? null : textoDoErro(res.erro) || "O conector recusou a ação.");
  }

  private fechar(id: string, estado: "aplicada" | "falhou", externo: string | null, erro: string | null) {
    const agora = relogioDe(this.ctx).agora();
    this.ctx.db
      .prepare("UPDATE acoes_integracao SET estado = ?, externo_id = COALESCE(?, externo_id), erro = ?, atualizada = ? WHERE id = ?")
      .run(estado, externo, erro, agora, id);
    const a = this.obter(id)!;
    this.avisar(a, "mudou");
    if (estado === "falhou") {
      const n = this.ctx.servicos.get("notificacoes") as ServicoNotificacoes | undefined;
      const rc = conectorDoRecurso(a.recurso);
      try {
        // o texto da notificação é HTML; o erro é do Claude (ou do conector): vai escapado
        n?.criar({ txt: `Não deu para aplicar no ${NOME_DO_RECURSO[rc]}: ${escaparHtml(erro ?? NAO_CONFIRMOU)} A tela voltou ao que era.`, rota: rc, tipo: "erro" });
      } catch {
        /* a notificação é extra */
      }
    }
  }

  fecharTudo() {
    this.cancelarLote?.();
    this.cancelarLote = null;
  }
}
