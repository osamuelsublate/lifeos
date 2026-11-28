import { Cron } from "croner";
import { existsSync, watch, type FSWatcher } from "node:fs";
import type { ColunasDePermissao, Execucao } from "../contrato/execucao.ts";
import type { ServicoExecucoes, ServicoGit, ServicoNotificacoes } from "../contrato/servicos.ts";
import type { Banco } from "../db/index.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, naoAchou } from "../nucleo/erros.ts";
import { acaoDaFerramenta } from "../skills/skills.ts";
import { Lembretes } from "./lembretes.ts";
import { fraseDoQuando, partesNoFuso, proximaExecucao, quandoParaAg, rotuloDaProxima, ultimaPrevista, type Ag } from "./quando.ts";
import { regraDaAcao, RepositorioDeRotinas, textoDaAcao, type AcaoDaRotina, type RotinaLida } from "./rotinas.ts";

/**
 * O agendador da própria ponte (guia de integração §9.1): lê as rotinas do cofre, agenda cada uma ligada com o
 * croner no fuso do usuário e, na hora, abre a execução com `origem: "rotina"`. Recarrega quando um arquivo de
 * rotina muda. A máquina precisa estar ligada: o horário perdido segue o campo `perdida` (§10 do prompt).
 */

export const AVISO_DAS_ROTINAS = "O LifeOS precisa estar ligado para a rotina rodar.";
/** Horário perdido há mais que isto não roda ao ligar. */
export const LIMITE_DO_PERDIDO_MS = 12 * 60 * 60 * 1000;
export const MAX_TURNOS_DA_ROTINA = 40;

export type MotivoDoDisparo = "horario" | "perdida" | "agora";

export type ContextoDoAgendador = Pick<Contexto, "config" | "db" | "eventos" | "servicos">;

export interface Registro {
  info: (o: unknown, m?: string) => void;
  warn: (o: unknown, m?: string) => void;
  error: (o: unknown, m?: string) => void;
}

export interface OpcoesDoAgendador {
  agora?: () => number;
  /** Espera depois da última mudança na pasta antes de recarregar. */
  esperaMs?: number;
  intervaloDosLembretesMs?: number;
  log?: Registro;
}

/** Uma linha do histórico (as bolinhas e a lista da página da rotina). */
export interface PassagemDaRotina {
  id: string | null;
  titulo: string;
  estado: string;
  quando: number;
  fim: number | null;
  dur: number | null;
  custo: number;
  motivo: MotivoDoDisparo;
  erro: string | null;
}

/** A rotina na forma que as páginas do protótipo usam (`loja.rotinas` + `assets/dados/skills.js`). */
export interface RotinaNaTela {
  id: string;
  nome: string;
  desc: string;
  tipo: "ativa" | "passiva";
  skill: string;
  fluxo: string;
  modelo: string;
  ag: Ag;
  quando: string;
  cron: string;
  fuso: string;
  proxima: string | null;
  proximaEm: number | null;
  ligada: boolean;
  perdida: "rodar" | "pular";
  livre: string[];
  aprova: string[];
  nunca: string[];
  colunas: ColunasDePermissao;
  avisa: string;
  teto: number;
  custoMes: number;
  hist: string[];
  ultima: PassagemDaRotina | null;
  arquivo: string;
  definicao: string;
  erro?: string;
}

const SILENCIOSO: Registro = { info: () => {}, warn: () => {}, error: () => {} };

const NOME_DO_MODELO: Record<string, string> = { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus", fable: "Fable" };
const NOME_DO_AVISO: Record<string, string> = {
  entrega: "Entregas",
  entregas: "Entregas",
  aprovacao: "Aprovações",
  problema: "Notificação se der problema",
  notificacao: "Notificação",
};

const textos = (xs: AcaoDaRotina[]) =>
  [...new Set(xs.map((a) => (typeof a === "string" && regraDaAcao(a) ? acaoDaFerramenta(a) : textoDaAcao(a))).filter(Boolean))];
const regras = (xs: AcaoDaRotina[]) => xs.map(regraDaAcao).filter((r): r is string => r !== null);

interface EstadoDaRotina {
  rotina: string;
  ligada_desde: number | null;
  ultima_prevista: number | null;
  ultima_execucao: number | null;
}

export class Agendador {
  repo: RepositorioDeRotinas;
  readonly lembretes: Lembretes;
  private readonly agora: () => number;
  private readonly log: Registro;
  private readonly esperaMs: number;
  private trabalhos = new Map<string, Cron>();
  private rotinas: RotinaLida[] = [];
  private assinaturaCarregada: string | null = null;
  private observador: FSWatcher | null = null;
  private esperaDaPasta: ReturnType<typeof setInterval> | null = null;
  private espera: ReturnType<typeof setTimeout> | null = null;
  private iniciado = false;

  constructor(
    private readonly ctx: ContextoDoAgendador,
    private readonly op: OpcoesDoAgendador = {},
  ) {
    this.repo = new RepositorioDeRotinas(ctx.config.pastaDoCofre);
    this.agora = op.agora ?? Date.now;
    this.log = op.log ?? SILENCIOSO;
    this.esperaMs = op.esperaMs ?? 250;
    this.lembretes = new Lembretes(ctx, { agora: this.agora, log: this.log });
  }

  private get db(): Banco {
    return this.ctx.db;
  }

  // ------------------------------------------------------------------ ciclo de vida

  /** Carrega, roda o horário perdido, observa a pasta e liga os lembretes. */
  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;
    this.recarregar(true);
    this.recuperarPerdidas();
    this.observar();
    this.lembretes.iniciar(this.op.intervaloDosLembretesMs);
  }

  parar() {
    this.iniciado = false;
    for (const t of this.trabalhos.values()) t.stop();
    this.trabalhos.clear();
    this.observador?.close();
    this.observador = null;
    if (this.esperaDaPasta) clearInterval(this.esperaDaPasta);
    this.esperaDaPasta = null;
    if (this.espera) clearTimeout(this.espera);
    this.espera = null;
    this.lembretes.parar();
  }

  /** A instalação trocou a pasta do cofre com a ponte no ar: aponta para a nova e recomeça. */
  trocarDeCofre() {
    const novo = new RepositorioDeRotinas(this.ctx.config.pastaDoCofre);
    if (novo.pasta === this.repo.pasta) return;
    const estava = this.iniciado;
    this.parar();
    this.repo = novo;
    this.assinaturaCarregada = null;
    if (estava) this.iniciar();
  }

  /** Relê a pasta. Sem mudança nos arquivos (e sem `forcar`), não faz nada. Devolve se recarregou. */
  recarregar(forcar = false): boolean {
    const assinatura = this.repo.assinatura();
    if (!forcar && assinatura === this.assinaturaCarregada) return false;
    this.assinaturaCarregada = assinatura;
    this.rotinas = this.repo.listar();
    const agora = this.agora();
    for (const t of this.trabalhos.values()) t.stop();
    this.trabalhos.clear();
    for (const r of this.rotinas) {
      if (r.erro) this.log.warn({ rotina: r.id, erro: r.erro }, "rotina inválida: não vai rodar");
      this.acompanharLigada(r, agora);
      if (!r.dado?.ligada || !this.iniciado || !r.dado.cron) continue; // `manual`: sem agendamento
      const id = r.id;
      const cron = r.dado.cron;
      const trabalho = new Cron(cron, { timezone: this.ctx.config.fuso, protect: true, catch: (e) => this.log.error(e, "rotina") }, () =>
        this.aoBater(id, cron),
      );
      this.trabalhos.set(id, trabalho);
    }
    this.ctx.eventos.mudou({ recurso: "rotinas", op: "recarregar" });
    return true;
  }

  private observar() {
    const pasta = this.repo.pasta;
    if (!existsSync(pasta)) {
      // a pasta ainda não existe (cofre novo): espera ela aparecer, sem criar nada no cofre
      this.esperaDaPasta ??= setInterval(() => {
        if (!existsSync(pasta)) return;
        if (this.esperaDaPasta) clearInterval(this.esperaDaPasta);
        this.esperaDaPasta = null;
        this.recarregar();
        this.observar();
      }, 2000);
      this.esperaDaPasta.unref?.();
      return;
    }
    try {
      this.observador = watch(pasta, { persistent: false }, (_ev, arquivo) => {
        if (arquivo && (String(arquivo).startsWith(".") || !/\.ya?ml$/.test(String(arquivo)))) return;
        this.agendarRecarga();
      });
      this.observador.on("error", () => {
        // a pasta sumiu: volta a esperar por ela
        this.observador?.close();
        this.observador = null;
        if (this.iniciado) this.observar();
      });
    } catch (e) {
      this.log.error(e, "não deu para observar a pasta de rotinas");
    }
  }

  private agendarRecarga() {
    if (this.espera) clearTimeout(this.espera);
    this.espera = setTimeout(() => {
      this.espera = null;
      try {
        this.recarregar();
      } catch (e) {
        this.log.error(e, "recarregar rotinas");
      }
    }, this.esperaMs);
    this.espera.unref?.();
  }

  // ------------------------------------------------------------------ estado no SQLite

  private estado(id: string): EstadoDaRotina | undefined {
    return this.db.prepare("SELECT * FROM rotinas_estado WHERE rotina = ?").get(id) as EstadoDaRotina | undefined;
  }

  private gravarEstado(id: string, campos: Partial<Omit<EstadoDaRotina, "rotina">>) {
    this.db.prepare("INSERT OR IGNORE INTO rotinas_estado (rotina) VALUES (?)").run(id);
    for (const [k, v] of Object.entries(campos)) {
      if (!["ligada_desde", "ultima_prevista", "ultima_execucao"].includes(k)) continue;
      this.db.prepare(`UPDATE rotinas_estado SET ${k} = ? WHERE rotina = ?`).run(v ?? null, id);
    }
  }

  /** Guarda desde quando cada rotina está ligada: horário anterior a isso nunca conta como perdido. */
  private acompanharLigada(r: RotinaLida, agora: number) {
    const ligada = !!r.dado?.ligada;
    const e = this.estado(r.id);
    if (ligada && (e?.ligada_desde ?? null) === null) this.gravarEstado(r.id, { ligada_desde: agora });
    if (!ligada && e && e.ligada_desde !== null) this.gravarEstado(r.id, { ligada_desde: null });
  }

  // ------------------------------------------------------------------ disparos

  private aoBater(id: string, cron: string) {
    const agora = this.agora();
    // o horário que acabou de cair (o croner pode acordar alguns ms antes ou depois)
    const prevista = ultimaPrevista(cron, this.ctx.config.fuso, agora + 1000)?.getTime() ?? agora;
    this.gravarEstado(id, { ultima_prevista: prevista });
    try {
      this.disparar(id, "horario");
    } catch (e) {
      this.log.error(e, `rotina ${id}`);
    }
  }

  /**
   * Na volta da ponte: para cada rotina ligada com `perdida: rodar`, se o último horário caiu depois do último
   * atendido (e depois de ela ser ligada) e há menos de 12 h, roda uma vez. Devolve as que rodaram.
   */
  recuperarPerdidas(agora = this.agora()): string[] {
    const rodadas: string[] = [];
    for (const r of this.rotinas) {
      if (!r.dado?.ligada) continue;
      const e = this.estado(r.id);
      const prevista = ultimaPrevista(r.dado.cron, this.ctx.config.fuso, agora)?.getTime();
      if (prevista === undefined) continue;
      const atendida = Math.max(e?.ultima_prevista ?? 0, e?.ligada_desde ?? agora);
      if (prevista <= atendida) continue;
      this.gravarEstado(r.id, { ultima_prevista: prevista });
      if (r.dado.perdida === "pular") {
        this.log.info({ rotina: r.id, prevista }, "horário perdido: pulado (perdida: pular)");
        continue;
      }
      if (agora - prevista > LIMITE_DO_PERDIDO_MS) {
        this.log.info({ rotina: r.id, prevista }, "horário perdido há mais de 12 h: pulado");
        continue;
      }
      try {
        if (this.disparar(r.id, "perdida").execucao) rodadas.push(r.id);
      } catch (err) {
        this.log.error(err, `rotina ${r.id}`);
      }
    }
    return rodadas;
  }

  /** Abre a execução da rotina (no horário, perdida ou "rodar agora": todas com `origem: "rotina"`). */
  disparar(id: string, motivo: MotivoDoDisparo): { execucao?: Execucao; erro?: string } {
    const lida = this.repo.obter(id);
    if (!lida) throw naoAchou("Essa rotina não existe. Ela pode ter sido apagada, ou o endereço mudou.");
    if (!lida.dado) throw new ErroDaPonte(400, "rotina_invalida", `A rotina não pode rodar: ${lida.erro}`);
    const r = lida.dado;
    const agora = this.agora();
    const execucoes = this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined;
    const falhar = (erro: string) => {
      this.db.prepare("INSERT INTO rotinas_execucoes (rotina, execucao, quando, motivo, erro) VALUES (?, NULL, ?, ?, ?)").run(id, agora, motivo, erro);
      this.log.error({ rotina: id, motivo, erro }, "a rotina não rodou");
      this.notificar(`<b>${esc(r.nome)}</b> não rodou: ${erro}`, `rotinas/${id}`, "erro");
      this.ctx.eventos.mudou({ recurso: "rotinas", id, op: "mudou", dado: this.naTela(id) });
      return { erro };
    };
    if (!execucoes || typeof execucoes.abrir !== "function") return falhar("o serviço de execuções não está disponível na ponte.");
    let ex: Execucao;
    try {
      ex = execucoes.abrir(
        { pedido: r.skill, modelo: r.modelo, origem: "rotina", contexto: [], anexos: [] },
        {
          rotina: id,
          teto: r.teto_usd,
          maxTurnos: MAX_TURNOS_DA_ROTINA,
          colunas: { livre: regras(r.livre), aprovacao: regras(r.aprovacao), nunca: regras(r.nunca) },
        },
      );
    } catch (e) {
      return falhar((e as Error).message || "erro ao abrir a execução.");
    }
    this.db.prepare("INSERT INTO rotinas_execucoes (rotina, execucao, quando, motivo, erro) VALUES (?, ?, ?, ?, NULL)").run(id, ex.id, agora, motivo);
    this.gravarEstado(id, { ultima_execucao: agora });
    this.log.info({ rotina: id, execucao: ex.id, motivo }, "rotina disparada");
    this.ctx.eventos.mudou({ recurso: "rotinas", id, op: "mudou", dado: this.naTela(id) });
    return { execucao: ex };
  }

  private notificar(txt: string, rota: string, tipo: string) {
    const n = this.ctx.servicos.get("notificacoes") as ServicoNotificacoes | undefined;
    if (!n) return;
    try {
      n.criar({ txt, rota, tipo });
    } catch (e) {
      this.log.error(e, "notificar");
    }
  }

  // ------------------------------------------------------------------ escrita (tipo A)

  criar(obj: Record<string, unknown>, id?: string): RotinaNaTela {
    const lida = this.repo.criar(obj, id);
    this.mudancaSua(lida.arquivo, `criei a rotina ${lida.dado?.nome ?? lida.id}`);
    this.recarregar(true);
    const tela = this.naTela(lida.id)!;
    this.ctx.eventos.mudou({ recurso: "rotinas", id: lida.id, op: "criou", dado: tela });
    return tela;
  }

  atualizar(id: string, patch: Record<string, unknown>): RotinaNaTela {
    const antes = this.repo.obter(id);
    const lida = this.repo.atualizar(id, patch);
    const nome = lida.dado?.nome ?? id;
    const soLigar = Object.keys(patch).length === 1 && patch.ligada !== undefined;
    this.mudancaSua(lida.arquivo, soLigar ? `${patch.ligada ? "liguei" : "pausei"} a rotina ${nome}` : `editei a rotina ${nome}`);
    if (patch.ligada !== undefined && !!antes?.dado?.ligada !== !!lida.dado?.ligada) {
      this.gravarEstado(id, { ligada_desde: lida.dado?.ligada ? this.agora() : null });
    }
    this.recarregar(true);
    const tela = this.naTela(id)!;
    this.ctx.eventos.mudou({ recurso: "rotinas", id, op: "mudou", dado: tela });
    return tela;
  }

  /**
   * A tela gravou o arquivo da rotina (tipo A): a mudança é sua e entra no commit agrupado "você: …", como as notas
   * e as skills. (O repositório grava direto no disco; sem isto, o arquivo ficava para o commit da próxima execução.)
   */
  private mudancaSua(arquivo: string, resumo: string) {
    const git = this.ctx.servicos.get("git") as ServicoGit | undefined;
    git?.marcarMudancaDoUsuario?.(arquivo, resumo);
  }

  ligar(id: string, ligada: boolean): RotinaNaTela {
    return this.atualizar(id, { ligada });
  }

  // ------------------------------------------------------------------ leitura

  /** O que está agendado agora: cada rotina ligada e a próxima vez dela. */
  agendadas(): Array<{ id: string; proxima: number | null }> {
    return [...this.trabalhos].map(([id, t]) => ({ id, proxima: t.nextRun()?.getTime() ?? null }));
  }

  /** As rotinas como estão nos arquivos agora (relê só se algum arquivo mudou). */
  listar(): RotinaLida[] {
    this.recarregar();
    return this.rotinas;
  }

  /** As últimas passagens da rotina, da mais nova para a mais antiga. */
  historico(id: string, limite = 20): PassagemDaRotina[] {
    const linhas = this.db
      .prepare("SELECT execucao, quando, motivo, erro FROM rotinas_execucoes WHERE rotina = ? ORDER BY quando DESC, id DESC LIMIT ?")
      .all(id, limite) as Array<{ execucao: string | null; quando: number; motivo: MotivoDoDisparo; erro: string | null }>;
    const execucoes = this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined;
    return linhas.map((l) => {
      const ex = l.execucao && execucoes?.obter ? execucoes.obter(l.execucao) : undefined;
      return {
        id: l.execucao,
        titulo: ex?.titulo ?? "",
        estado: ex?.estado ?? (l.erro ? "erro" : "interrompida"),
        quando: ex?.inicio ?? l.quando,
        fim: ex?.fim ?? null,
        dur: ex?.fim ? Math.round((ex.fim - ex.inicio) / 1000) : null,
        custo: ex?.custo ?? 0,
        motivo: l.motivo,
        erro: l.erro ?? ex?.erro ?? null,
      };
    });
  }

  /** As rotinas na forma da tela, em ordem de nome. */
  listarNaTela(): RotinaNaTela[] {
    return this.listar()
      .map((r) => this.formar(r))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  naTela(id: string): RotinaNaTela | null {
    const r = this.repo.obter(id);
    return r ? this.formar(r) : null;
  }

  private formar(r: RotinaLida): RotinaNaTela {
    const fuso = this.ctx.config.fuso;
    const agora = this.agora();
    const hist = this.historico(r.id, 40);
    const inicioDoMes = partesNoFuso(agora, fuso).dia.slice(0, 7);
    const custoMes = +hist
      .filter((h) => partesNoFuso(h.quando, fuso).dia.startsWith(inicioDoMes))
      .reduce((n, h) => n + h.custo, 0)
      .toFixed(4);
    const base = {
      id: r.id,
      arquivo: r.arquivo,
      definicao: r.texto,
      fuso,
      hist: hist.slice(0, 7).map((h) => h.estado).reverse(),
      ultima: hist[0] ?? null,
      custoMes,
    };
    const d = r.dado;
    if (!d) {
      return {
        ...base,
        nome: r.id,
        desc: "",
        tipo: "ativa",
        skill: "",
        fluxo: "",
        modelo: "Sonnet",
        ag: { freq: "dia", hora: "09:00" },
        quando: "",
        cron: "",
        proxima: null,
        proximaEm: null,
        ligada: false,
        perdida: "rodar",
        livre: [],
        aprova: [],
        nunca: [],
        colunas: { livre: [], aprovacao: [], nunca: [] },
        avisa: "Só no LifeOS",
        teto: 0,
        erro: r.erro,
      };
    }
    const prox = proximaExecucao(d.cron, fuso, agora);
    const avisa = (Array.isArray(d.avisa) ? d.avisa : [d.avisa]).map((a) => NOME_DO_AVISO[a] ?? a).join(" · ");
    return {
      ...base,
      nome: d.nome,
      desc: d.descricao ?? "",
      tipo: d.tipo ?? "ativa",
      skill: d.skill,
      fluxo: d.skill.split(/\s+/)[0] ?? d.skill,
      modelo: NOME_DO_MODELO[d.modelo] ?? d.modelo,
      ag: quandoParaAg(d.quando),
      quando: fraseDoQuando(d.quando),
      cron: d.cron,
      proxima: rotuloDaProxima(prox, fuso, agora),
      proximaEm: prox?.getTime() ?? null,
      ligada: d.ligada,
      perdida: d.perdida,
      livre: textos(d.livre),
      aprova: textos(d.aprovacao),
      nunca: textos(d.nunca),
      colunas: { livre: regras(d.livre), aprovacao: regras(d.aprovacao), nunca: regras(d.nunca) },
      avisa,
      teto: d.teto_usd,
    };
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** O agendador da ponte (um por contexto), criado por quem pedir primeiro (rotas de rotinas ou de skills). */
export function agendadorDe(ctx: ContextoDoAgendador, op?: OpcoesDoAgendador): Agendador {
  let a = ctx.servicos.get("agendador") as Agendador | undefined;
  if (!a) {
    const novo = new Agendador(ctx, op);
    a = novo;
    ctx.servicos.set("agendador", novo);
    const parar = ctx.eventos.ouvir((e) => {
      const m = e.dado as { recurso?: string } | undefined;
      if (e.canal === "muda" && m?.recurso === "instalacao") novo.trocarDeCofre();
    });
    (ctx as { aoFechar?: Array<() => void> }).aoFechar?.push(parar);
  }
  return a;
}
