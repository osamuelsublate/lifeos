import type { EventoDaExecucao, Execucao, PedidoDeExecucao } from "../contrato/execucao.ts";
import type { ServicoNotificacoes } from "../contrato/servicos.ts";
import { configDoCofre, type ConfigDoCofre } from "../config/secoes.ts";
import { diaDaSemana, hoje as hojeNoFuso, instanteDe, somarDias } from "../dominio/tempo.ts";
import type { ExtraDaExecucao, GanchoDeExecucoes, VereditoDoGancho } from "../execucoes/execucoes.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { agregar, aliasDe, detalheDoModelUsage, MODELOS, NOME, periodo, type IdDoPeriodo, type LinhaDeUso, type ParteDoModelo } from "./agregados.ts";

/**
 * Uso do plano e tetos (prompt §8.12, docs/integracao-com-o-claude.md §11), à risca:
 *
 * - O seguro: custo **estimado** e tokens por execução (`total_cost_usd`, `modelUsage`), somados por dia e por semana,
 *   contra os tetos de Configurações → Tetos.
 * - Os percentuais do plano (sessão de 5 h, semana, semana do Opus) só quando chegou um `SDKRateLimitEvent` (o motor
 *   real o manda em `uso.limite`). Sem ele, os campos ficam vazios. Nunca um percentual a partir do custo.
 *
 * Os tetos entram por um gancho no `ServicoExecucoes` (`antesDeRodar`): a execução que não cabe não abre e vira
 * entrega `problema`; a que abre leva no `maxBudgetUsd` o menor teto que sobra; a que estoura (`error_max_budget_usd`)
 * vira `problema` com o motivo. Um teto a 80% (o ponto de aviso) avisa uma vez só, pelo sino.
 */

/** Abaixo disto (US$), o teto que sobra não dá para uma execução: conta como estourado. */
export const SOBRA_MINIMA = 0.01;

const JANELAS: Record<string, "sessao" | "semana" | "opus"> = { five_hour: "sessao", seven_day: "semana", seven_day_opus: "opus" };

const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface JanelaDoPlano {
  pct: number | null;
  reinicia: number | null;
  status?: string | null;
}
export interface PlanoReal {
  nome: string;
  sessao: JanelaDoPlano;
  semana: JanelaDoPlano;
  opus: JanelaDoPlano;
  /** De onde vieram os percentuais: `rate_limit_event`, ou `null` (ainda não chegou nenhum). */
  origem: "rate_limit_event" | null;
  quando: number | null;
  explicacao: string;
}

export interface UsoDoTeto {
  id: string;
  nome: string;
  usado: number;
  teto: number;
  pct: number;
  rota: string;
  /** Até quando vale (o instante em que o período vira). */
  ate: number;
}

interface Pendente {
  modelUsage?: unknown;
}

export class ServicoUso implements GanchoDeExecucoes {
  private pendentes = new Map<string, Pendente>();

  constructor(private readonly ctx: Contexto) {}

  private get fuso() {
    return this.ctx.config.fuso;
  }
  private cfg(): ConfigDoCofre {
    return configDoCofre(this.ctx);
  }

  // ------------------------------------------------------------------ os períodos dos tetos

  /** O começo da semana (00:00 do primeiro dia, no fuso, conforme Geral → "A semana começa na"). */
  inicioDaSemana(agora = Date.now()): { de: number; ate: number; chave: string } {
    const h = hojeNoFuso(this.fuso, agora);
    const primeiro = this.cfg().geral.semana === "domingo" ? 0 : 1;
    const volta = (diaDaSemana(h) - primeiro + 7) % 7;
    const d = somarDias(h, -volta);
    return { de: instanteDe(d, "00:00", this.fuso), ate: instanteDe(somarDias(d, 7), "00:00", this.fuso), chave: d };
  }
  inicioDoMes(agora = Date.now()): { de: number; ate: number; chave: string } {
    const h = hojeNoFuso(this.fuso, agora);
    const d = `${h.slice(0, 8)}01`;
    const [a, m] = [Number(h.slice(0, 4)), Number(h.slice(5, 7))];
    const prox = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
    return { de: instanteDe(d, "00:00", this.fuso), ate: instanteDe(prox, "00:00", this.fuso), chave: h.slice(0, 7) };
  }

  /** A soma do custo (estimativa) desde `de`, de tudo ou de uma rotina. */
  gastoDesde(de: number, rotina?: string, menos?: string): number {
    const sql = `SELECT COALESCE(SUM(json_extract(dados, '$.custo')), 0) AS s FROM execucoes WHERE inicio >= ?${rotina ? " AND rotina = ?" : ""}${menos ? " AND id <> ?" : ""}`;
    const args: Array<string | number> = [de];
    if (rotina) args.push(rotina);
    if (menos) args.push(menos);
    return Number((this.ctx.db.prepare(sql).get(...args) as { s: number }).s) || 0;
  }

  /** O teto do mês de uma rotina: o de Configurações, senão o `teto_mes_usd` do YAML, senão o padrão. */
  tetoDaRotina(id: string, cfg = this.cfg()): number {
    if (typeof cfg.tetos.rotinas[id] === "number") return cfg.tetos.rotinas[id]!;
    const doYaml = this.rotinasDoAgendador().find((r) => r.id === id)?.tetoMes;
    return typeof doYaml === "number" && doYaml > 0 ? doYaml : cfg.tetos.porRotinaMes;
  }

  /** As rotinas como o agendador as lê (`teto_mes_usd` é opcional no YAML). */
  rotinasDoAgendador(): Array<{ id: string; nome: string; ligada: boolean; tetoMes: number | null }> {
    const ag = this.ctx.servicos.get("agendador") as { listar?: () => Array<{ id: string; dado?: Record<string, unknown> }> } | undefined;
    try {
      return (ag?.listar?.() ?? []).flatMap((r) =>
        r.dado
          ? [{ id: r.id, nome: String(r.dado.nome ?? r.id), ligada: r.dado.ligada === true, tetoMes: typeof r.dado.teto_mes_usd === "number" ? r.dado.teto_mes_usd : null }]
          : [],
      );
    } catch {
      return [];
    }
  }

  /** Cada teto, com quanto já foi usado (para Insights e Configurações → Tetos). */
  tetos(agora = Date.now()): UsoDoTeto[] {
    const cfg = this.cfg();
    const sem = this.inicioDaSemana(agora);
    const mes = this.inicioDoMes(agora);
    const pct = (u: number, t: number) => (t > 0 ? Math.round((u / t) * 100) : u > 0 ? 100 : 0);
    const maiorDaSemana = Number(
      (this.ctx.db.prepare("SELECT COALESCE(MAX(json_extract(dados, '$.custo')), 0) AS m FROM execucoes WHERE inicio >= ?").get(sem.de) as { m: number }).m,
    ) || 0;
    const semana = this.gastoDesde(sem.de);
    const lista: UsoDoTeto[] = [
      { id: "semana", nome: "Esta semana", usado: semana, teto: cfg.tetos.porSemana, pct: pct(semana, cfg.tetos.porSemana), rota: "config/tetos", ate: sem.ate },
      { id: "execucao", nome: "A maior execução da semana", usado: maiorDaSemana, teto: cfg.tetos.porExecucao, pct: pct(maiorDaSemana, cfg.tetos.porExecucao), rota: "config/tetos", ate: sem.ate },
    ];
    for (const r of this.rotinasDoAgendador()) {
      const t = this.tetoDaRotina(r.id, cfg);
      const u = this.gastoDesde(mes.de, r.id);
      lista.push({ id: `rotina:${r.id}`, nome: `${r.nome} · mês`, usado: u, teto: t, pct: pct(u, t), rota: `rotinas/${r.id}`, ate: mes.ate });
    }
    return lista;
  }

  // ------------------------------------------------------------------ o gancho no ServicoExecucoes

  antesDeRodar(ex: Execucao, extra: ExtraDaExecucao): VereditoDoGancho {
    const cfg = this.cfg();
    const t = cfg.tetos;
    const roteado = this.roteador(ex, extra, cfg);
    const sem = this.inicioDaSemana();
    const sobraSemana = t.porSemana - this.gastoDesde(sem.de, undefined, ex.id);
    const candidatos: Array<[number, string]> = [[t.porExecucao, "por execução"], [sobraSemana, "da semana"]];
    let sobraRotina: number | null = null;
    if (extra.rotina) {
      const mes = this.inicioDoMes();
      sobraRotina = this.tetoDaRotina(extra.rotina, cfg) - this.gastoDesde(mes.de, extra.rotina, ex.id);
      candidatos.push([sobraRotina, "da rotina no mês"]);
    }
    if (t.aoBater === "pausar") {
      if (sobraSemana < SOBRA_MINIMA) {
        const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: this.fuso, weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(sem.ate);
        return this.recusa(
          `O teto da semana (${usd(t.porSemana)}, estimativa) já foi usado: a execução não começou.`,
          `A semana vira ${quando}. Até lá, aumente o teto em Configurações → Tetos ou espere.`,
        );
      }
      if (sobraRotina !== null && sobraRotina < SOBRA_MINIMA) {
        return this.recusa(
          `O teto desta rotina no mês (${usd(this.tetoDaRotina(extra.rotina!, cfg))}, estimativa) já foi usado: a execução não começou.`,
          "Aumente o teto da rotina em Configurações → Tetos, ou espere o mês virar.",
        );
      }
      if (t.porExecucao < SOBRA_MINIMA) return this.recusa("O teto por execução está em zero: nenhuma execução começa.", "Ajuste o teto em Configurações → Tetos.");
    }
    // o menor teto que sobra (no "só avisar", só o por execução)
    const validos = t.aoBater === "pausar" ? candidatos : candidatos.slice(0, 1);
    const teto = Math.max(SOBRA_MINIMA, Math.min(...validos.map(([v]) => v)));
    return { teto: Math.round(teto * 100) / 100, ...roteado };
  }

  private recusa(motivo: string, oQueFazer: string): VereditoDoGancho {
    return {
      recusar: {
        motivo,
        titulo: "Não comecei: o teto de uso já foi usado",
        md: `## O que aconteceu\n${motivo}\n\nO custo é uma **estimativa** do Claude Code, a preço de lista: não é cobrança.\n\n## O que fazer\n${oQueFazer}`,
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
    const teto = typeof ex.teto === "number" ? ` de ${usd(ex.teto)}` : "";
    return `A execução parou no teto${teto} (estimativa): o Claude Code interrompeu ao passar do maxBudgetUsd. O que ela já tinha feito ficou; aumente o teto em Configurações → Tetos para ela ir até o fim.`;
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
    this.conferirAvisos(ex);
    this.ctx.eventos.mudou({ recurso: "uso", op: "mudou", dado: this.fatia() });
  }

  // ------------------------------------------------------------------ avisos (uma vez por teto e período)

  /** Avisa ao passar do ponto de aviso (80%) e ao estourar, uma vez só por teto e período. */
  conferirAvisos(ex?: Pick<Execucao, "rotina">) {
    const cfg = this.cfg();
    const sem = this.inicioDaSemana();
    const checar = (chave: string, nome: string, usado: number, teto: number, rota: string) => {
      if (teto <= 0) return;
      const pct = (usado / teto) * 100;
      if (pct >= 100) this.avisarUmaVez(`${chave}:estourou`, `<b>Teto ${esc(nome)} estourado</b><br>${usd(usado)} de ${usd(teto)} (estimativa). ${cfg.tetos.aoBater === "pausar" ? "As próximas execuções não abrem até o período virar ou você aumentar o teto." : "O Claude continua (você escolheu só avisar)."}`, rota);
      if (pct >= cfg.tetos.aviso) this.avisarUmaVez(`${chave}:aviso`, `<b>Teto ${esc(nome)} a ${Math.floor(pct)}%</b><br>${usd(usado)} de ${usd(teto)} (estimativa). Ajuste em Configurações → Tetos.`, rota);
    };
    checar(`semana:${sem.chave}`, "da semana", this.gastoDesde(sem.de), cfg.tetos.porSemana, "config/tetos");
    if (ex?.rotina) {
      const mes = this.inicioDoMes();
      const nome = this.rotinasDoAgendador().find((r) => r.id === ex.rotina)?.nome ?? ex.rotina;
      checar(`rotina:${ex.rotina}:${mes.chave}`, `da rotina ${nome}`, this.gastoDesde(mes.de, ex.rotina), this.tetoDaRotina(ex.rotina, cfg), "config/tetos");
    }
  }

  private avisarUmaVez(chave: string, txt: string, rota: string) {
    const r = this.ctx.db.prepare("INSERT OR IGNORE INTO uso_avisos (chave, quando) VALUES (?, ?)").run(chave, Date.now());
    if (!Number(r.changes)) return;
    if (!this.cfg().notificacoes.tipos.teto.lifeos) return;
    const n = this.ctx.servicos.get("notificacoes") as ServicoNotificacoes | undefined;
    n?.criar({ txt, rota, tipo: "teto" });
  }

  // ------------------------------------------------------------------ o plano (só do SDKRateLimitEvent)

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

  plano(): PlanoReal {
    const linhas = this.ctx.db.prepare("SELECT janela, status, utilizacao, reinicia, quando FROM uso_limite").all() as Array<{
      janela: string;
      status: string | null;
      utilizacao: number | null;
      reinicia: number | null;
      quando: number;
    }>;
    const vazio = (): JanelaDoPlano => ({ pct: null, reinicia: null, status: null });
    const p: PlanoReal = {
      nome: "",
      sessao: vazio(),
      semana: vazio(),
      opus: vazio(),
      origem: null,
      quando: null,
      explicacao:
        "Os percentuais do plano aparecem quando o Claude Code manda o aviso de limite (rate_limit_event) numa execução. Ainda não chegou nenhum: o LifeOS não calcula percentual a partir do custo.",
    };
    for (const l of linhas) {
      const k = JANELAS[l.janela];
      if (!k) continue;
      // o SDK manda a fração (0 a 1); um valor acima de 1 já veio em %
      const pct = l.utilizacao === null ? null : Math.round(l.utilizacao <= 1 ? l.utilizacao * 100 : l.utilizacao);
      p[k] = { pct, reinicia: l.reinicia, status: l.status };
      p.origem = "rate_limit_event";
      p.quando = Math.max(p.quando ?? 0, l.quando);
    }
    if (p.origem) p.explicacao = "Do último aviso de limite que o Claude Code mandou (rate_limit_event). Uma janela que não veio fica vazia.";
    return p;
  }

  // ------------------------------------------------------------------ leitura

  /** As execuções desde `de`, com o detalhe de uso (para os agregados). */
  linhas(de: number): LinhaDeUso[] {
    const rows = this.ctx.db
      .prepare(
        `SELECT e.id, e.fluxo, e.rotina, e.origem, e.estado, e.inicio, e.titulo, e.dados, u.por_modelo, u.entrada, u.cache_leitura, u.cache_criacao
         FROM execucoes e LEFT JOIN uso_execucao u ON u.execucao = e.id WHERE e.inicio >= ? ORDER BY e.inicio`,
      )
      .all(de) as Array<Record<string, unknown>>;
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
      };
    });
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
    return { ...a, tetos: this.tetos(agora), configTetos: cfg.tetos, limites: this.plano(), hoje };
  }

  /**
   * A fatia `uso` do `/api/estado`, na forma que a casca e o widget do Início já leem (`loja.uso`), mais os `limites`
   * do plano (`loja.plano`), que o cliente de uso copia e o widget do Início lê. Sem dado, os campos ficam vazios (`null`), nunca inventados.
   */
  fatia(agora = Date.now()) {
    const cfg = this.cfg();
    const sem = this.inicioDaSemana(agora);
    const gastoSemana = Math.round(this.gastoDesde(sem.de) * 1e4) / 1e4;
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
    return {
      gastoSemana,
      teto: cfg.tetos.porSemana,
      /** % do teto da semana que você definiu (não é % do plano). */
      pctDoTeto: cfg.tetos.porSemana > 0 ? Math.round((gastoSemana / cfg.tetos.porSemana) * 100) : null,
      mix,
      cache: lidas > 0 ? Math.round((leitura / lidas) * 100) : null,
      execucoesSemana: total,
      estimativa: true,
      moeda: "USD",
      semanaDesde: sem.de,
      semanaAte: sem.ate,
      /** Os limites do plano (`loja.plano`): só de um rate_limit_event. O widget do Início lê `limites.sessao` etc. */
      limites: this.plano(),
    };
  }
}
