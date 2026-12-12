import type { EventoDaExecucao, Execucao, PedidoDeExecucao } from "../contrato/execucao.ts";
import type { ServicoNotificacoes } from "../contrato/servicos.ts";
import { configDoCofre, type ConfigDoCofre } from "../config/secoes.ts";
import { diaDaSemana, hoje as hojeNoFuso, instanteDe, somarDias } from "../dominio/tempo.ts";
import type { ExtraDaExecucao, GanchoDeExecucoes, VereditoDoGancho } from "../execucoes/execucoes.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { agregar, aliasDe, detalheDoModelUsage, fluxoDe, MODELOS, NOME, periodo, type IdDoPeriodo, type LinhaDeUso, type ParteDoModelo } from "./agregados.ts";
import { diferenca, LeitorDoPlano, type FonteDoUso, type JanelaLida, type LeituraDoPlano, type Tentativa } from "./plano.ts";

/**
 * Uso do plano (prompt §8.12, docs/arquitetura.md "O uso do plano, em %"), **em % do plano**, como o plano
 * do Claude mede:
 *
 * - As janelas do plano (sessão de 5 h, semana, por modelo) vêm da leitura do `/usage` do Claude Code (plano.ts), sem
 *   chamar o modelo: ao subir a ponte, a cada 5 min enquanto houver execução no dia, e antes e depois de cada execução
 *   do motor do Claude. Sem a leitura (um SDK sem o método), vêm do `rate_limit_event`, como antes.
 * - Cada execução ganha `pctSemana`/`pctSessao`: a diferença da utilização entre a leitura antes e a depois dela.
 *   **Aproximado**: outras sessões do Claude no mesmo período (o terminal, o claude.ai, outra execução) contam junto, e
 *   o plano informa a utilização em inteiros. Nunca negativo (a janela que reinicia no meio dá zero).
 * - O custo (`total_cost_usd`, a preço de lista) continua guardado como campo secundário: é estimativa, não cobrança.
 *
 * Sem trava de uso desde 12/12 (a pessoa não quer: se o plano acabar, acabou; e o SDK soma no `resume` o custo da
 * conversa inteira, então um teto em US$ num chat longo parava cedo): nenhuma execução deixa de abrir por uso nem leva
 * `maxBudgetUsd`. O gancho `antesDeRodar` só aplica o roteador de modelo e guarda a leitura "antes". Passar do aviso da
 * semana (Configurações → Uso do plano) avisa uma vez só, pelo sino, e não segura nada.
 */

/** O "antes" de uma execução pode ser a leitura de até 2 min atrás (para não segurar a execução). */
export const ANTES_RECENTE_MS = 2 * 60_000;
/** A razão US$/% vem das execuções medidas destes dias. */
const DIAS_DA_RAZAO = 28;
/** Com menos que isto somado (pontos de %), a razão não é confiável. */
const PCT_MINIMO_DA_RAZAO = 1;
const SEMANA_MS = 7 * 864e5;

const JANELAS: Record<string, "sessao" | "semana" | "opus" | "sonnet"> = { five_hour: "sessao", seven_day: "semana", seven_day_opus: "opus", seven_day_sonnet: "sonnet" };

const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
/** 3 → "3", 2.5 → "2,5". */
export const pctTxt = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");

export interface JanelaDoPlano {
  pct: number | null;
  reinicia: number | null;
  status?: string | null;
}
export interface PlanoReal {
  /** O tipo de assinatura (`max`, `pro`…), quando a leitura traz. */
  nome: string;
  sessao: JanelaDoPlano;
  semana: JanelaDoPlano;
  opus: JanelaDoPlano;
  sonnet: JanelaDoPlano;
  /** As janelas semanais por modelo que o servidor manda (`model_scoped`). */
  modelos: Array<JanelaDoPlano & { nome: string }>;
  /** De onde vieram os percentuais: a leitura do `/usage`, o `rate_limit_event`, ou `null` (ainda nenhum). */
  origem: "usage" | "rate_limit_event" | null;
  quando: number | null;
  explicacao: string;
  /** Por que não há dado (ou por que o dado é velho): a última tentativa que falhou. */
  motivo: string | null;
  /** A última tentativa de leitura (boa ou não). */
  leitura: Tentativa | null;
}

export interface Conversao {
  /** US$ (estimativa) por ponto de % da semana; `null` = sem histórico. */
  usdPorPct: number | null;
  amostras: number;
  fonte: "historico" | "sem_historico";
}

interface Pendente {
  modelUsage?: unknown;
}

export class ServicoUso implements GanchoDeExecucoes {
  private pendentes = new Map<string, Pendente>();
  /** A leitura "antes" de cada execução do motor do Claude (a recente, ou a que começou junto com ela). */
  private antes = new Map<string, Promise<LeituraDoPlano | null>>();
  /** As diferenças em curso (os testes esperam por elas). */
  private medindo = new Set<Promise<void>>();
  readonly plano: LeitorDoPlano;
  /** Grava campos calculados por fora na execução (ligado em api/uso.ts ao `Execucoes.anotar`). */
  anotar?: (id: string, campos: Pick<Execucao, "pctSemana" | "pctSessao">) => void;

  constructor(private readonly ctx: Contexto) {
    this.plano = new LeitorDoPlano(ctx.db, () => this.fonteDoPlano());
    this.plano.ouvintes.push(() => {
      this.conferirAvisos();
      this.ctx.eventos.mudou({ recurso: "uso", op: "mudou", dado: this.fatia() });
    });
  }

  /** Só o motor do Claude tem plano para ler; com o simulado, nada. */
  private fonteDoPlano(): FonteDoUso | null {
    if (this.ctx.config.motor !== "claude") return null;
    const m = this.ctx.servicos.get("motor:claude") as { lerUsoDoPlano?: (prazoMs: number) => Promise<unknown> } | undefined;
    return typeof m?.lerUsoDoPlano === "function" ? (prazo) => m.lerUsoDoPlano!(prazo) : null;
  }

  /** Espera as medições por execução em curso (para os testes e o fechamento). */
  async medicoes(): Promise<void> {
    while (this.medindo.size) await Promise.all([...this.medindo]);
  }

  private get fuso() {
    return this.ctx.config.fuso;
  }
  private cfg(): ConfigDoCofre {
    return configDoCofre(this.ctx);
  }

  // ------------------------------------------------------------------ os períodos

  /** A semana do calendário (00:00 do primeiro dia, no fuso, conforme Geral → "A semana começa na"). */
  inicioDaSemana(agora = Date.now()): { de: number; ate: number; chave: string } {
    const h = hojeNoFuso(this.fuso, agora);
    const primeiro = this.cfg().geral.semana === "domingo" ? 0 : 1;
    const volta = (diaDaSemana(h) - primeiro + 7) % 7;
    const d = somarDias(h, -volta);
    return { de: instanteDe(d, "00:00", this.fuso), ate: instanteDe(somarDias(d, 7), "00:00", this.fuso), chave: d };
  }

  /**
   * A semana do plano: os 7 dias até o `resets_at` da janela semanal (andando de 7 em 7 dias se a leitura é velha).
   * Sem nenhuma leitura, a semana do calendário.
   */
  semanaDoPlano(agora = Date.now()): { de: number; ate: number; chave: string; doPlano: boolean } {
    const r = this.limites().semana.reinicia;
    if (typeof r === "number" && Number.isFinite(r)) {
      let ate = r;
      while (ate <= agora) ate += SEMANA_MS;
      while (ate - SEMANA_MS > agora) ate -= SEMANA_MS;
      return { de: ate - SEMANA_MS, ate, chave: `p${Math.round(ate / 36e5)}`, doPlano: true };
    }
    const s = this.inicioDaSemana(agora);
    return { ...s, doPlano: false };
  }

  /** A soma do custo (estimativa) desde `de`. */
  gastoDesde(de: number): number {
    return Number((this.ctx.db.prepare("SELECT COALESCE(SUM(json_extract(dados, '$.custo')), 0) AS s FROM execucoes WHERE inicio >= ?").get(de) as { s: number }).s) || 0;
  }

  /** A soma dos % da semana medidos desde `de`; `null` se nenhuma execução foi medida. */
  pctDesde(de: number): number | null {
    const r = this.ctx.db
      .prepare("SELECT SUM(u.pct_semana) AS s, COUNT(u.pct_semana) AS n FROM execucoes e JOIN uso_execucao u ON u.execucao = e.id WHERE e.inicio >= ?")
      .get(de) as { s: number | null; n: number };
    return r.n ? Math.round(Number(r.s) * 10) / 10 : null;
  }

  /**
   * A razão US$ (estimativa) por ponto de % da semana, só para mostrar em ≈% um custo antigo sem medida: a soma do custo
   * estimado ÷ a soma dos % das execuções medidas nos últimos 28 dias. Com menos de 1 ponto somado, não há histórico.
   */
  conversao(agora = Date.now()): Conversao {
    const r = this.ctx.db
      .prepare(
        `SELECT COALESCE(SUM(json_extract(e.dados, '$.custo')), 0) AS c, COALESCE(SUM(u.pct_semana), 0) AS p, COUNT(*) AS n
         FROM execucoes e JOIN uso_execucao u ON u.execucao = e.id WHERE u.pct_semana IS NOT NULL AND e.inicio >= ?`,
      )
      .get(agora - DIAS_DA_RAZAO * 864e5) as { c: number; p: number; n: number };
    const c = Number(r.c) || 0;
    const p = Number(r.p) || 0;
    if (p < PCT_MINIMO_DA_RAZAO || c <= 0) return { usdPorPct: null, amostras: Number(r.n) || 0, fonte: "sem_historico" };
    return { usdPorPct: Math.round((c / p) * 1e4) / 1e4, amostras: Number(r.n), fonte: "historico" };
  }

  // ------------------------------------------------------------------ o gancho no ServicoExecucoes

  /**
   * Sem trava desde 12/12: a pessoa não quer teto ("se o plano acabar, acabou"). Nenhuma execução deixa de abrir por
   * uso e nenhuma leva `maxBudgetUsd`; aqui só entram o modelo do roteador e a leitura "antes" do plano (a medição).
   */
  antesDeRodar(ex: Execucao, extra: ExtraDaExecucao): VereditoDoGancho {
    const roteado = this.roteador(ex, extra, this.cfg());
    // a leitura "antes": a recente (até 2 min) ou uma que começa agora, sem segurar a execução
    if (this.plano.disponivel()) {
      const recente = this.plano.recente(ANTES_RECENTE_MS);
      this.antes.set(ex.id, recente ? Promise.resolve(recente) : this.plano.ler().catch(() => null));
    }
    return { ...roteado };
  }

  private quando(t: number) {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: this.fuso, weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(t);
  }

  /** As regras de Configurações → Modelos: o modelo vai para a execução, nunca para a skill. */
  private roteador(ex: Execucao, extra: ExtraDaExecucao, cfg: ConfigDoCofre): { modelo?: PedidoDeExecucao["modelo"]; esforco?: PedidoDeExecucao["esforco"] } {
    if (!cfg.modelos.roteador || !cfg.modelos.regras.length) return {};
    const skill = ex.fluxo.startsWith("/") ? ex.fluxo : null;
    const regra =
      (extra.rotina ? cfg.modelos.regras.find((r) => r.alvo === extra.rotina) : undefined) ?? (skill ? cfg.modelos.regras.find((r) => r.alvo === skill) : undefined);
    if (!regra) return {};
    return { modelo: regra.modelo, ...(regra.esforco ? { esforco: regra.esforco } : {}) };
  }

  aoEvento(ex: Execucao, ev: EventoDaExecucao): void {
    if (ev.tipo === "uso") {
      if (ev.modelUsage) this.pendentes.set(ex.id, { modelUsage: ev.modelUsage });
      if (Array.isArray(ev.limite)) this.guardarLimites(ev.limite);
    } else if (ev.tipo === "fim" && ev.resultado?.modelUsage) {
      this.pendentes.set(ex.id, { modelUsage: ev.resultado.modelUsage });
    }
  }

  /** Só os lotes internos (`/aplicar-acoes`, espelhos) ainda têm limite de custo; o motivo quando um deles passa dele. */
  motivoDoFim(ex: Execucao, fim: { subtipo?: string }): string | undefined {
    if (fim.subtipo !== "error_max_budget_usd") return undefined;
    const teto = typeof ex.teto === "number" ? ` (${usd(ex.teto)} na estimativa)` : "";
    return `O lote interno parou no limite de custo dele${teto}: o Claude Code interrompeu ao passar do maxBudgetUsd. O que já tinha sido feito ficou.`;
  }

  aoTerminar(ex: Execucao): void {
    const p = this.pendentes.get(ex.id);
    this.pendentes.delete(ex.id);
    const d = detalheDoModelUsage(p?.modelUsage, ex.custo ?? 0, ex.tokens ?? 0, ex.modelo);
    this.ctx.db
      .prepare(
        `INSERT INTO uso_execucao (execucao, por_modelo, entrada, saida, cache_leitura, cache_criacao, subtipo) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(execucao) DO UPDATE SET por_modelo = excluded.por_modelo, entrada = excluded.entrada, saida = excluded.saida,
           cache_leitura = excluded.cache_leitura, cache_criacao = excluded.cache_criacao, subtipo = excluded.subtipo`,
      )
      .run(ex.id, JSON.stringify(d.porModelo), d.entrada, d.saida, d.cacheLeitura, d.cacheCriacao, ex.estado);
    // a leitura "depois" (uma que começa agora) e a diferença, sem segurar o fim da execução
    const antes = this.antes.get(ex.id);
    this.antes.delete(ex.id);
    if (antes) {
      const fim = Date.now();
      const m: Promise<void> = Promise.all([antes, this.plano.ler(fim)])
        .then(([a, dep]) => this.gravarPct(ex, a, dep))
        .catch((e) => console.error("[uso] a medida da execução falhou:", e))
        .finally(() => this.medindo.delete(m));
      this.medindo.add(m);
    }
    this.conferirAvisos();
    this.ctx.eventos.mudou({ recurso: "uso", op: "mudou", dado: this.fatia() });
  }

  /** O quanto a execução usou: a diferença entre as leituras (≈), na execução e em `uso_execucao`. */
  private gravarPct(ex: Execucao, a: LeituraDoPlano | null, d: LeituraDoPlano | null) {
    const semana = diferenca(a?.semana, d?.semana);
    const sessao = diferenca(a?.sessao, d?.sessao);
    if (semana === null && sessao === null) return;
    this.ctx.db
      .prepare(
        `INSERT INTO uso_execucao (execucao, pct_semana, pct_sessao) VALUES (?, ?, ?)
         ON CONFLICT(execucao) DO UPDATE SET pct_semana = excluded.pct_semana, pct_sessao = excluded.pct_sessao`,
      )
      .run(ex.id, semana, sessao);
    try {
      this.anotar?.(ex.id, { pctSemana: semana, pctSessao: sessao });
    } catch (e) {
      console.error("[uso] não deu para anotar o % na execução:", e);
    }
    this.conferirAvisos();
    this.ctx.eventos.mudou({ recurso: "uso", op: "mudou", dado: this.fatia() });
  }

  // ------------------------------------------------------------------ o aviso da semana (uma vez por semana do plano)

  /** Avisa (só avisa: não segura nada) quando a semana do plano passa do aviso, uma vez só por semana do plano e valor. */
  conferirAvisos() {
    const aviso = this.cfg().uso.avisarEmPct;
    const semana = this.limites().semana.pct;
    if (semana === null || aviso <= 0 || semana < aviso) return;
    const sem = this.semanaDoPlano();
    this.avisarUmaVez(
      `semana:${sem.chave}:${aviso}`,
      `<b>Semana do plano a ${pctTxt(semana)}%</b><br>Passou do aviso de ${pctTxt(aviso)}%. Nada para: o LifeOS não limita o uso. A semana reinicia ${this.quando(sem.ate)}.`,
      "insights",
    );
  }

  private avisarUmaVez(chave: string, txt: string, rota: string) {
    const r = this.ctx.db.prepare("INSERT OR IGNORE INTO uso_avisos (chave, quando) VALUES (?, ?)").run(chave, Date.now());
    if (!Number(r.changes)) return;
    if (!this.cfg().notificacoes.tipos.teto.lifeos) return;
    const n = this.ctx.servicos.get("notificacoes") as ServicoNotificacoes | undefined;
    n?.criar({ txt, rota, tipo: "teto" });
  }

  // ------------------------------------------------------------------ as janelas do plano

  /** O `rate_limit_event` (o caminho de antes): guardado para quando a leitura do `/usage` não existe. */
  private guardarLimites(eventos: unknown[]) {
    const st = this.ctx.db.prepare(
      `INSERT INTO uso_limite (janela, status, utilizacao, reinicia, quando, dado) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(janela) DO UPDATE SET status = excluded.status, utilizacao = excluded.utilizacao, reinicia = excluded.reinicia, quando = excluded.quando, dado = excluded.dado`,
    );
    for (const e of eventos) {
      const info = (e as { rate_limit_info?: Record<string, unknown> } | null)?.rate_limit_info;
      if (!info || typeof info !== "object") continue;
      const janela = typeof info.rateLimitType === "string" ? info.rateLimitType : "desconhecido";
      const util = typeof info.utilization === "number" && Number.isFinite(info.utilization) ? info.utilization : null;
      const reinicia = typeof info.resetsAt === "number" && Number.isFinite(info.resetsAt) ? (info.resetsAt < 1e12 ? info.resetsAt * 1000 : info.resetsAt) : null;
      st.run(janela, typeof info.status === "string" ? info.status : null, util, reinicia, Date.now(), JSON.stringify(e));
    }
  }

  private doRateLimit(): Pick<PlanoReal, "sessao" | "semana" | "opus" | "sonnet"> & { quando: number | null } {
    const linhas = this.ctx.db.prepare("SELECT janela, status, utilizacao, reinicia, quando FROM uso_limite").all() as Array<{
      janela: string;
      status: string | null;
      utilizacao: number | null;
      reinicia: number | null;
      quando: number;
    }>;
    const vazio = (): JanelaDoPlano => ({ pct: null, reinicia: null, status: null });
    const p = { sessao: vazio(), semana: vazio(), opus: vazio(), sonnet: vazio(), quando: null as number | null };
    for (const l of linhas) {
      const k = JANELAS[l.janela];
      if (!k) continue;
      // o rate_limit_event manda a fração (0 a 1); um valor acima de 1 já veio em %
      const pct = l.utilizacao === null ? null : Math.round(l.utilizacao <= 1 ? l.utilizacao * 100 : l.utilizacao);
      p[k] = { pct, reinicia: l.reinicia, status: l.status };
      p.quando = Math.max(p.quando ?? 0, l.quando);
    }
    return p;
  }

  /**
   * As janelas do plano: da última leitura boa do `/usage`; sem ela (ou num SDK sem o método), do último
   * `rate_limit_event`. Sem nenhum dos dois, vazias, com o motivo.
   */
  limites(): PlanoReal {
    const boa = this.plano.ultima();
    const t = this.plano.tentativa();
    const janela = (j: JanelaLida | null | undefined): JanelaDoPlano => ({ pct: j?.pct ?? null, reinicia: j?.reinicia ?? null, status: null });
    const rl = this.doRateLimit();
    const temRl = rl.quando !== null;
    const motivoDaFalha = t && !t.ok ? t.motivo : null;
    if (boa && !(t?.tipo === "sem_metodo" && temRl)) {
      return {
        nome: boa.assinatura ?? "",
        sessao: janela(boa.sessao),
        semana: janela(boa.semana),
        opus: janela(boa.opus),
        sonnet: janela(boa.sonnet),
        modelos: boa.modelos.map((m) => ({ nome: m.nome, ...janela(m) })),
        origem: "usage",
        quando: boa.quando,
        explicacao: "Do seu plano do Claude: o mesmo número do /usage, lido no Claude Code sem chamar o modelo.",
        motivo: motivoDaFalha ? `A última leitura não deu certo (${motivoDaFalha}) Estes números são da anterior.` : null,
        leitura: t,
      };
    }
    if (temRl) {
      return {
        nome: "",
        ...rl,
        modelos: [],
        origem: "rate_limit_event",
        explicacao: "Do último aviso de limite que o Claude Code mandou numa execução (rate_limit_event). Uma janela que não veio fica vazia.",
        motivo: motivoDaFalha,
        leitura: t,
      };
    }
    const vazio = (): JanelaDoPlano => ({ pct: null, reinicia: null, status: null });
    return {
      nome: "",
      sessao: vazio(),
      semana: vazio(),
      opus: vazio(),
      sonnet: vazio(),
      modelos: [],
      origem: null,
      quando: null,
      explicacao: "Do seu plano do Claude: o mesmo número do /usage, lido no Claude Code sem chamar o modelo.",
      motivo:
        motivoDaFalha ??
        (this.plano.disponivel()
          ? "A primeira leitura do plano ainda não terminou."
          : "Com o motor de demonstração não há plano para ler: os percentuais aparecem com o motor do Claude."),
      leitura: t,
    };
  }
  // ------------------------------------------------------------------ leitura

  /** As execuções desde `de`, com o detalhe de uso (para os agregados). */
  linhas(de: number): LinhaDeUso[] {
    const rows = this.ctx.db
      .prepare(
        `SELECT e.id, e.fluxo, e.rotina, e.origem, e.estado, e.inicio, e.titulo, e.dados, u.por_modelo, u.entrada, u.cache_leitura, u.cache_criacao, u.pct_semana, u.pct_sessao
         FROM execucoes e LEFT JOIN uso_execucao u ON u.execucao = e.id WHERE e.inicio >= ? ORDER BY e.inicio`,
      )
      .all(de) as Array<Record<string, unknown>>;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    return rows.map((r) => {
      let d: Partial<Execucao> = {};
      try {
        d = JSON.parse(String(r.dados)) as Execucao;
      } catch {
        /* linha velha */
      }
      let porModelo: Record<string, ParteDoModelo> | null = null;
      try {
        porModelo = r.por_modelo ? (JSON.parse(String(r.por_modelo)) as Record<string, ParteDoModelo>) : null;
      } catch {
        porModelo = null;
      }
      return {
        id: String(r.id),
        titulo: String(r.titulo ?? d.titulo ?? ""),
        fluxo: String(r.fluxo ?? ""),
        rotina: (r.rotina as string | null) ?? null,
        origem: String(r.origem ?? ""),
        estado: String(d.estado ?? r.estado),
        modelo: String(d.modelo ?? ""),
        inicio: Number(r.inicio),
        custo: Number(d.custo) || 0,
        tokens: Number(d.tokens) || 0,
        arquivos: Array.isArray(d.arquivos) ? d.arquivos.length : 0,
        porModelo,
        entrada: Number(r.entrada) || 0,
        cacheLeitura: Number(r.cache_leitura) || 0,
        cacheCriacao: Number(r.cache_criacao) || 0,
        pctSemana: num(r.pct_semana),
        pctSessao: num(r.pct_sessao),
      };
    });
  }

  /** "O que mais usou nesta semana": a soma dos % (≈) por skill, rotina ou pedidos avulsos, na semana do plano. */
  maisUsou(n = 5, agora = Date.now()) {
    const sem = this.semanaDoPlano(agora);
    const por = new Map<string, { nome: string; tipo: "rotina" | "skill" | "pedido"; rotina: string | null; pct: number; execucoes: number; custo: number }>();
    for (const l of this.linhas(sem.de)) {
      if (typeof l.pctSemana !== "number") continue;
      const f = fluxoDe(l);
      const x = por.get(f.chave) ?? { nome: f.nome, tipo: f.tipo, rotina: f.rotina, pct: 0, execucoes: 0, custo: 0 };
      x.pct = Math.round((x.pct + l.pctSemana) * 10) / 10;
      x.execucoes++;
      x.custo = Math.round((x.custo + l.custo) * 1e4) / 1e4;
      por.set(f.chave, x);
    }
    return [...por.values()].filter((x) => x.pct > 0).sort((a, b) => b.pct - a.pct || b.execucoes - a.execucoes).slice(0, n);
  }

  /** `GET /api/uso?periodo=`. */
  uso(id: IdDoPeriodo = "7", agora = Date.now()) {
    const hoje = hojeNoFuso(this.fuso, agora);
    const p = periodo(id, hoje);
    const desde = Math.min(instanteDe(p.antes.de, "00:00", this.fuso), instanteDe(somarDias(hoje, -27), "00:00", this.fuso));
    const aprov = this.ctx.db.prepare("SELECT estado, decidida FROM aprovacoes WHERE decidida IS NOT NULL AND decidida >= ?").all(desde) as Array<{
      estado: string;
      decidida: number | null;
    }>;
    const a = agregar(this.linhas(desde), aprov, p, this.fuso);
    const cfg = this.cfg();
    const sem = this.semanaDoPlano(agora);
    return {
      ...a,
      unidade: "pct_semana" as const,
      /** O aviso da semana (Configurações → Uso do plano), em %; 0 = não avisa. Não trava nada. */
      avisoPct: cfg.uso.avisarEmPct,
      limites: this.limites(),
      semanaDoPlano: sem,
      maisUsou: this.maisUsou(5, agora),
      conversao: this.conversao(agora),
      hoje,
    };
  }

  /**
   * A fatia `uso` do `/api/estado` (`loja.uso`), com os `limites` do plano (`loja.plano`), que o widget do Início lê.
   * Tudo em % do plano; o custo (estimativa) vai como campo secundário. Sem dado, `null`, nunca inventado.
   */
  fatia(agora = Date.now()) {
    const cfg = this.cfg();
    const sem = this.semanaDoPlano(agora);
    const lim = this.limites();
    const semana = this.linhas(sem.de);
    const porModelo = new Map<string, number>();
    let lidas = 0;
    let leitura = 0;
    for (const l of semana) {
      const m = aliasDe(l.modelo);
      porModelo.set(m, (porModelo.get(m) ?? 0) + 1);
      lidas += (l.entrada ?? 0) + (l.cacheLeitura ?? 0) + (l.cacheCriacao ?? 0);
      leitura += l.cacheLeitura ?? 0;
    }
    const total = semana.length;
    const mix = MODELOS.filter((m) => porModelo.get(m)).map((m) => [NOME[m], Math.round(((porModelo.get(m) ?? 0) / total) * 100), m] as [string, number, string]);
    const conv = this.conversao(agora);
    return {
      unidade: "pct_semana" as const,
      /** A semana do plano, em % (a mesma do /usage). */
      semanaPct: lim.semana.pct,
      sessaoPct: lim.sessao.pct,
      /** O aviso da semana (Configurações → Uso do plano), em %; 0 = não avisa. Não trava nada. */
      avisoPct: cfg.uso.avisarEmPct,
      /** Quem mais usou a semana do plano (≈, soma dos % por execução). */
      maisUsou: this.maisUsou(5, agora),
      /** A soma dos % medidos das execuções do LifeOS na semana (≈). */
      pctExecucoesSemana: this.pctDesde(sem.de),
      /** US$ por ponto de % (para mostrar ≈% de um custo antigo sem medida); `null` sem histórico. */
      usdPorPct: conv.usdPorPct,
      mix,
      cache: lidas > 0 ? Math.round((leitura / lidas) * 100) : null,
      execucoesSemana: total,
      semanaDesde: sem.de,
      semanaAte: sem.ate,
      semanaDoPlano: sem.doPlano,
      /** Secundário: o custo estimado da semana (US$, a preço de lista; não é cobrança). */
      gastoSemana: Math.round(this.gastoDesde(sem.de) * 1e4) / 1e4,
      estimativa: true,
      moeda: "USD",
      limites: lim,
    };
  }
}
