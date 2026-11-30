import type { EventoDaExecucao, Execucao, PedidoDeExecucao } from "../contrato/execucao.ts";
import type { ServicoNotificacoes } from "../contrato/servicos.ts";
import { configDoCofre, type ConfigDoCofre } from "../config/secoes.ts";
import { diaDaSemana, hoje as hojeNoFuso, instanteDe, somarDias } from "../dominio/tempo.ts";
import type { ExtraDaExecucao, GanchoDeExecucoes, VereditoDoGancho } from "../execucoes/execucoes.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { agregar, aliasDe, detalheDoModelUsage, fluxoDe, MODELOS, NOME, periodo, type IdDoPeriodo, type LinhaDeUso, type ParteDoModelo } from "./agregados.ts";
import { diferenca, LeitorDoPlano, type FonteDoUso, type JanelaLida, type LeituraDoPlano, type Tentativa } from "./plano.ts";

/**
 * Uso do plano e tetos (prompt §8.12, docs/arquitetura.md "Uso do plano e tetos"), **em % do plano**, como o plano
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
 * Os tetos (Configurações → Tetos, em % da semana) entram por um gancho no `ServicoExecucoes` (`antesDeRodar`):
 * com "pausar", a execução não abre se a semana já passou do teto (ou a rotina do dela) e vira entrega `problema`; a
 * que abre leva no `maxBudgetUsd` o teto por execução convertido de % para US$ pela razão aprendida do histórico
 * (soma do custo ÷ soma dos % das execuções medidas nos últimos 28 dias); sem histórico, vale o teto em US$ de
 * Configurações. Chegar ao teto avisa uma vez só, pelo sino.
 */

/** Abaixo disto (US$), o teto que sobra não dá para uma execução: conta como estourado. */
export const SOBRA_MINIMA = 0.01;
/** O "antes" de uma execução pode ser a leitura de até 2 min atrás (para não segurar a execução). */
export const ANTES_RECENTE_MS = 2 * 60_000;
/** A razão US$/% vem das execuções medidas destes dias. */
const DIAS_DA_RAZAO = 28;
/** Com menos que isto somado (pontos de %), a razão não é confiável: vale o teto em US$. */
const PCT_MINIMO_DA_RAZAO = 1;
const SEMANA_MS = 7 * 864e5;

const JANELAS: Record<string, "sessao" | "semana" | "opus" | "sonnet"> = { five_hour: "sessao", seven_day: "semana", seven_day_opus: "opus", seven_day_sonnet: "sonnet" };

const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
/** 3 → "3", 2.5 → "2,5". */
export const pctTxt = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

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

export interface UsoDoTeto {
  id: string;
  nome: string;
  /** Em % da semana do plano (`null` = sem leitura, ou nenhuma execução medida). */
  usado: number | null;
  /** O teto, em % da semana. */
  teto: number;
  /** `usado` como parte do teto (0 a 100+). */
  pct: number | null;
  rota: string;
  /** Até quando vale (o instante em que a semana do plano reinicia). */
  ate: number;
  /** As execuções são medidas por diferença: aproximado. */
  aproximado: boolean;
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

  /** A soma dos % da semana medidos desde `de` (de tudo ou de uma rotina); `null` se nenhuma execução foi medida. */
  pctDesde(de: number, rotina?: string, menos?: string): number | null {
    const sql = `SELECT SUM(u.pct_semana) AS s, COUNT(u.pct_semana) AS n FROM execucoes e JOIN uso_execucao u ON u.execucao = e.id
      WHERE e.inicio >= ?${rotina ? " AND e.rotina = ?" : ""}${menos ? " AND e.id <> ?" : ""}`;
    const args: Array<string | number> = [de];
    if (rotina) args.push(rotina);
    if (menos) args.push(menos);
    const r = this.ctx.db.prepare(sql).get(...args) as { s: number | null; n: number };
    return r.n ? Math.round(Number(r.s) * 10) / 10 : null;
  }

  /**
   * A conversão de % da semana para US$ (o `maxBudgetUsd` do SDK é em dólares): a soma do custo estimado ÷ a soma dos
   * % das execuções medidas nos últimos 28 dias. Com menos de 1 ponto somado, não há histórico.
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

  /** O teto de uma rotina na semana do plano (% da semana): o próprio dela, senão o padrão. */
  tetoDaRotina(id: string, cfg = this.cfg()): number {
    const proprio = cfg.tetos.rotinasPct[id];
    return typeof proprio === "number" ? proprio : cfg.tetos.porRotinaPct;
  }

  /** As rotinas como o agendador as lê. */
  rotinasDoAgendador(): Array<{ id: string; nome: string; ligada: boolean }> {
    const ag = this.ctx.servicos.get("agendador") as { listar?: () => Array<{ id: string; dado?: Record<string, unknown> }> } | undefined;
    try {
      return (ag?.listar?.() ?? []).flatMap((r) => (r.dado ? [{ id: r.id, nome: String(r.dado.nome ?? r.id), ligada: r.dado.ligada === true }] : []));
    } catch {
      return [];
    }
  }

  /** Cada teto, com quanto já foi usado, em % da semana do plano (para Insights e Configurações → Tetos). */
  tetos(agora = Date.now()): UsoDoTeto[] {
    const cfg = this.cfg();
    const sem = this.semanaDoPlano(agora);
    const fracao = (u: number | null, t: number) => (u === null ? null : t > 0 ? Math.round((u / t) * 100) : u > 0 ? 100 : 0);
    const maior = this.ctx.db
      .prepare("SELECT MAX(u.pct_semana) AS m FROM execucoes e JOIN uso_execucao u ON u.execucao = e.id WHERE e.inicio >= ? AND u.pct_semana IS NOT NULL")
      .get(sem.de) as { m: number | null };
    const semana = this.limites().semana.pct;
    const lista: UsoDoTeto[] = [
      { id: "semana", nome: "A semana do plano", usado: semana, teto: cfg.tetos.semanaPct, pct: fracao(semana, cfg.tetos.semanaPct), rota: "config/tetos", ate: sem.ate, aproximado: false },
      {
        id: "execucao",
        nome: "A execução que mais usou na semana",
        usado: maior.m ?? null,
        teto: cfg.tetos.porExecucaoPct,
        pct: fracao(maior.m ?? null, cfg.tetos.porExecucaoPct),
        rota: "config/tetos",
        ate: sem.ate,
        aproximado: true,
      },
    ];
    for (const r of this.rotinasDoAgendador()) {
      const t = this.tetoDaRotina(r.id, cfg);
      // com o plano lido e nada medido da rotina na semana, ela usou 0 (sem leitura, não se sabe)
      const u = this.pctDesde(sem.de, r.id) ?? (semana !== null ? 0 : null);
      lista.push({ id: `rotina:${r.id}`, nome: `${r.nome} · semana`, usado: u, teto: t, pct: fracao(u, t), rota: `rotinas/${r.id}`, ate: sem.ate, aproximado: true });
    }
    return lista;
  }

  // ------------------------------------------------------------------ o gancho no ServicoExecucoes

  antesDeRodar(ex: Execucao, extra: ExtraDaExecucao): VereditoDoGancho {
    const cfg = this.cfg();
    const t = cfg.tetos;
    const roteado = this.roteador(ex, extra, cfg);
    const lim = this.limites();
    const semana = lim.semana.pct;
    const sem = this.semanaDoPlano();
    const pausar = t.aoBater === "pausar";
    let sobraRotina: number | null = null;
    if (extra.rotina) sobraRotina = this.tetoDaRotina(extra.rotina, cfg) - (this.pctDesde(sem.de, extra.rotina, ex.id) ?? 0);
    if (pausar) {
      if (semana !== null && semana >= t.semanaPct) {
        return this.recusa(
          `A semana do plano já está em ${pctTxt(semana)}% (o teto é ${pctTxt(t.semanaPct)}%): a execução não começou.`,
          `A semana do plano reinicia ${this.quando(sem.ate)}. Até lá, aumente o teto em Configurações → Tetos, escolha "Só avisar" ou espere.`,
        );
      }
      if (sobraRotina !== null && sobraRotina <= 0) {
        const teto = this.tetoDaRotina(extra.rotina!, cfg);
        return this.recusa(
          `Esta rotina já usou ≈${pctTxt(teto - sobraRotina)}% da semana do plano (o teto dela é ${pctTxt(teto)}%): a execução não começou.`,
          `Aumente o teto da rotina em Configurações → Tetos, ou espere a semana do plano reiniciar (${this.quando(sem.ate)}).`,
        );
      }
      if (t.porExecucaoPct <= 0) return this.recusa("O teto por execução está em 0% da semana: nenhuma execução começa.", "Ajuste o teto em Configurações → Tetos.");
    }
    // o maxBudgetUsd: o teto por execução (e, no "pausar", o que sobra da semana e da rotina) convertido em US$
    const conv = this.conversao();
    let teto: number;
    if (conv.usdPorPct !== null) {
      const candidatos = [t.porExecucaoPct];
      if (pausar && semana !== null) candidatos.push(t.semanaPct - semana);
      if (pausar && sobraRotina !== null) candidatos.push(sobraRotina);
      teto = Math.min(...candidatos) * conv.usdPorPct;
    } else teto = t.porExecucaoUsdSemHistorico;
    teto = Math.max(SOBRA_MINIMA, Math.round(teto * 100) / 100);
    // a leitura "antes": a recente (até 2 min) ou uma que começa agora, sem segurar a execução
    if (this.plano.disponivel()) {
      const recente = this.plano.recente(ANTES_RECENTE_MS);
      this.antes.set(ex.id, recente ? Promise.resolve(recente) : this.plano.ler().catch(() => null));
    }
    return { teto, ...roteado };
  }

  private quando(t: number) {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: this.fuso, weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(t);
  }

  private recusa(motivo: string, oQueFazer: string): VereditoDoGancho {
    return {
      recusar: {
        motivo,
        titulo: "Não comecei: o teto de uso já foi usado",
        md: `## O que aconteceu\n${motivo}\n\nO uso é o do seu plano do Claude (o mesmo número do \`/usage\`), em % do limite da semana.\n\n## O que fazer\n${oQueFazer}`,
      },
    };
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

  motivoDoFim(ex: Execucao, fim: { subtipo?: string }): string | undefined {
    if (fim.subtipo !== "error_max_budget_usd") return undefined;
    const conv = this.conversao();
    const teto = typeof ex.teto === "number" ? ex.teto : null;
    const de =
      teto === null
        ? ""
        : conv.usdPorPct !== null
          ? ` (≈${pctTxt(teto / conv.usdPorPct)}% da semana do plano; ${usd(teto)} na estimativa, pela média do seu histórico)`
          : ` (${usd(teto)} na estimativa: ainda não há histórico para converter % da semana em US$)`;
    return `A execução parou no teto por execução${de}: o Claude Code interrompeu ao passar do maxBudgetUsd. O que ela já tinha feito ficou; aumente o teto em Configurações → Tetos para ela ir até o fim.`;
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
    this.conferirAvisos(ex);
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
    this.conferirAvisos(ex);
    this.ctx.eventos.mudou({ recurso: "uso", op: "mudou", dado: this.fatia() });
  }

  // ------------------------------------------------------------------ avisos (uma vez por teto e semana)

  /** Avisa ao chegar ao teto da semana (e ao de uma rotina), uma vez só por teto e semana do plano. */
  conferirAvisos(ex?: Pick<Execucao, "rotina">) {
    const cfg = this.cfg();
    const t = cfg.tetos;
    const sem = this.semanaDoPlano();
    const pausar = t.aoBater === "pausar";
    const semana = this.limites().semana.pct;
    if (semana !== null && t.semanaPct > 0 && semana >= t.semanaPct) {
      this.avisarUmaVez(
        `semana:${sem.chave}:${t.semanaPct}`,
        `<b>Semana do plano a ${pctTxt(semana)}%</b><br>O teto é ${pctTxt(t.semanaPct)}%. ${pausar ? `As próximas execuções não começam até a semana reiniciar (${this.quando(sem.ate)}) ou você aumentar o teto.` : "O Claude continua (você escolheu só avisar)."}`,
        "config/tetos",
      );
    }
    if (ex?.rotina) {
      const teto = this.tetoDaRotina(ex.rotina, cfg);
      const usado = this.pctDesde(sem.de, ex.rotina);
      if (usado !== null && usado > 0 && usado >= teto) {
        const nome = this.rotinasDoAgendador().find((r) => r.id === ex.rotina)?.nome ?? ex.rotina;
        this.avisarUmaVez(
          `rotina:${ex.rotina}:${sem.chave}`,
          `<b>A rotina ${esc(nome)} usou ≈${pctTxt(usado)}% da semana</b><br>O teto dela é ${pctTxt(teto)}%. ${pausar ? "Ela não roda de novo até a semana do plano reiniciar ou você aumentar o teto." : "Ela continua (você escolheu só avisar)."}`,
          "config/tetos",
        );
      }
    }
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
      tetos: this.tetos(agora),
      configTetos: cfg.tetos,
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
      /** O teto da semana (% da semana) de Configurações → Tetos. */
      teto: cfg.tetos.semanaPct,
      aoBater: cfg.tetos.aoBater,
      /** A semana do plano como parte do teto. */
      pctDoTeto: lim.semana.pct === null || cfg.tetos.semanaPct <= 0 ? null : Math.round((lim.semana.pct / cfg.tetos.semanaPct) * 100),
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
