import type { Banco } from "../db/index.ts";

/**
 * A leitura do uso do plano: o mesmo número do `/usage` do Claude Code (sessão de 5 h, semana, por modelo, de 0 a
 * 100%), sem chamar o modelo. O MotorClaude abre o Claude Code em modo stream sem mandar mensagem (como na releitura
 * dos conectores), chama `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })` e fecha.
 *
 * Forma real conferida em 30/11/2026 (SDK 0.3.332, conta com plano): `{ session, subscription_type, rate_limits_available,
 * rate_limits: { five_hour: { utilization: 57, resets_at: "<ISO>" }, seven_day: {…}, seven_day_opus: null,
 * seven_day_sonnet: null, model_scoped: [{ display_name, utilization, resets_at }], … }, behaviors: null }`. A
 * utilização já vem em % (inteiro) e responde em ~1 s. Com login por chave de API, `rate_limits` vem `null`.
 *
 * - Uma leitura por vez (a promessa é compartilhada); quem precisa de uma leitura *depois* de um instante (o fim de uma
 *   execução) e pega uma em curso que começou antes espera a seguinte.
 * - Prazo de 15 s. Uma falha não apaga a última boa: a tela usa a última boa e diz quando foi.
 * - O método é experimental: se um SDK futuro não o tiver, a falha é `sem_metodo` e os percentuais voltam a vir do
 *   `rate_limit_event` (servico.ts).
 */

export const PRAZO_DA_LEITURA_MS = 15_000;
export const METODO_DE_USO = "usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET";
/** As leituras ficam no SQLite por este tempo (a semana do plano e mais um pouco). */
const GUARDA_MS = 35 * 864e5;

export interface JanelaLida {
  /** % da janela já usada, de 0 a 100 (`null` = o Claude Code não informou). */
  pct: number | null;
  /** Quando a janela reinicia (ms). */
  reinicia: number | null;
}
export interface LeituraDoPlano {
  quando: number;
  /** `pro`, `max`, `team`, `enterprise` (o `subscription_type`). */
  assinatura: string | null;
  sessao: JanelaLida;
  semana: JanelaLida;
  opus: JanelaLida | null;
  sonnet: JanelaLida | null;
  /** As janelas semanais por modelo que o servidor manda (`model_scoped`), com o nome que ele dá. */
  modelos: Array<JanelaLida & { nome: string }>;
}
export type TipoDaTentativa = "ok" | "sem_plano" | "sem_metodo" | "prazo" | "erro";
export interface Tentativa {
  quando: number;
  ok: boolean;
  tipo: TipoDaTentativa;
  motivo: string | null;
}

/** O SDK deste Claude Code não tem o método de uso. */
export class SemMetodoDeUso extends Error {
  constructor() {
    super("Este Agent SDK não tem a leitura do uso do plano (o método experimental do /usage).");
  }
}
class EstourouOPrazo extends Error {}

/** Abre o Claude Code, chama o método e fecha; devolve a resposta crua. */
export type FonteDoUso = (prazoMs: number) => Promise<unknown>;

export const MOTIVOS: Record<Exclude<TipoDaTentativa, "ok">, string> = {
  sem_plano: "O login deste Claude Code não é de um plano do claude.ai (chave de API, Bedrock ou Vertex): não há limites do plano para medir.",
  sem_metodo: "Este Claude Code não tem a leitura do uso (o método do /usage no Agent SDK): os percentuais só chegam com o aviso de limite (rate_limit_event).",
  prazo: "O Claude Code não respondeu a leitura do uso em 15 s.",
  erro: "Não consegui ler o uso do plano no Claude Code.",
};

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
function instante(v: unknown): number | null {
  if (typeof v === "string" && v.trim()) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  const n = numero(v);
  return n === null ? null : n < 1e12 ? n * 1000 : n;
}
function janela(v: unknown): JanelaLida | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const u = numero(o.utilization);
  return { pct: u === null ? null : Math.max(0, Math.min(100, Math.round(u * 10) / 10)), reinicia: instante(o.resets_at) };
}

/** A resposta do SDK → a leitura (ou o motivo de não haver plano). Lança se a forma não for a esperada. */
export function normalizarUso(r: unknown, quando = Date.now()): LeituraDoPlano | { semPlano: string } {
  if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error("A leitura do uso voltou numa forma inesperada.");
  const o = r as Record<string, unknown>;
  const lim = o.rate_limits;
  if (o.rate_limits_available === false || !lim || typeof lim !== "object") return { semPlano: MOTIVOS.sem_plano };
  const l = lim as Record<string, unknown>;
  const vazia = (): JanelaLida => ({ pct: null, reinicia: null });
  const modelos = Array.isArray(l.model_scoped)
    ? l.model_scoped.flatMap((m) => {
        const j = janela(m);
        const nome = (m as { display_name?: unknown })?.display_name;
        return j && typeof nome === "string" && nome.trim() ? [{ nome: nome.trim().slice(0, 40), ...j }] : [];
      })
    : [];
  return {
    quando,
    assinatura: typeof o.subscription_type === "string" ? o.subscription_type.slice(0, 40) : null,
    sessao: janela(l.five_hour) ?? vazia(),
    semana: janela(l.seven_day) ?? vazia(),
    opus: janela(l.seven_day_opus),
    sonnet: janela(l.seven_day_sonnet),
    modelos,
  };
}

/**
 * Quanto do plano uma execução usou, em pontos percentuais: a diferença entre a leitura antes e a depois. Aproximado
 * (outras sessões do Claude no mesmo período contam junto) e nunca negativo: se a janela reiniciou no meio, fica zero.
 */
export function diferenca(antes: JanelaLida | null | undefined, depois: JanelaLida | null | undefined): number | null {
  if (antes?.pct === null || antes?.pct === undefined || depois?.pct === null || depois?.pct === undefined) return null;
  return Math.max(0, Math.round((depois.pct - antes.pct) * 10) / 10);
}

export class LeitorDoPlano {
  private emCurso: { desde: number; p: Promise<LeituraDoPlano | null> } | null = null;
  private seguinte: Promise<LeituraDoPlano | null> | null = null;
  private relogio: ReturnType<typeof setInterval> | null = null;
  /** Quem quer saber de cada tentativa (o serviço de uso: avisos e o SSE). */
  readonly ouvintes: Array<(l: LeituraDoPlano | null, t: Tentativa) => void> = [];

  /** `fonte()` devolve a função que lê, ou `null` quando não há o que ler (o motor não é o do Claude). */
  constructor(
    private readonly db: Banco,
    private readonly fonte: () => FonteDoUso | null,
    private readonly prazoMs = PRAZO_DA_LEITURA_MS,
  ) {}

  /** A última leitura boa (do SQLite: sobrevive ao reinício). */
  ultima(): LeituraDoPlano | null {
    const l = this.db.prepare("SELECT dado FROM uso_plano WHERE ok = 1 ORDER BY quando DESC, id DESC LIMIT 1").get() as { dado: string } | undefined;
    if (!l) return null;
    try {
      return JSON.parse(l.dado) as LeituraDoPlano;
    } catch {
      return null;
    }
  }
  /** A última tentativa, boa ou não. */
  tentativa(): Tentativa | null {
    const l = this.db.prepare("SELECT quando, ok, tipo, motivo FROM uso_plano ORDER BY quando DESC, id DESC LIMIT 1").get() as
      | { quando: number; ok: number; tipo: string; motivo: string | null }
      | undefined;
    return l ? { quando: l.quando, ok: l.ok === 1, tipo: l.tipo as TipoDaTentativa, motivo: l.motivo } : null;
  }
  /** A última boa, se for de até `idadeMs` atrás. */
  recente(idadeMs: number, agora = Date.now()): LeituraDoPlano | null {
    const u = this.ultima();
    return u && agora - u.quando <= idadeMs ? u : null;
  }
  /** Há o que ler agora (o motor é o do Claude)? */
  disponivel(): boolean {
    return this.fonte() !== null;
  }

  /**
   * Uma leitura nova. Com `depoisDe`, só serve uma leitura que começou nesse instante ou depois (a do fim de uma
   * execução não pode ser a que já estava em curso antes de ela terminar). `null` = não deu (a falha fica gravada).
   */
  ler(depoisDe = 0): Promise<LeituraDoPlano | null> {
    if (this.emCurso && this.emCurso.desde >= depoisDe) return this.emCurso.p;
    if (this.emCurso) {
      this.seguinte ??= this.emCurso.p.then(
        () => this.lerDeNovo(),
        () => this.lerDeNovo(),
      );
      return this.seguinte;
    }
    const desde = Date.now();
    const p = this.lerAgora().finally(() => {
      if (this.emCurso?.p === p) this.emCurso = null;
    });
    this.emCurso = { desde, p };
    return p;
  }
  private lerDeNovo() {
    this.seguinte = null;
    return this.ler(Date.now());
  }

  private async lerAgora(): Promise<LeituraDoPlano | null> {
    const f = this.fonte();
    if (!f) return null;
    let leitura: LeituraDoPlano | null = null;
    let t: Tentativa;
    try {
      let soltar: () => void = () => {};
      const prazo = new Promise<never>((_, nao) => {
        const tm = setTimeout(() => nao(new EstourouOPrazo()), this.prazoMs);
        tm.unref?.();
        soltar = () => clearTimeout(tm);
      });
      const bruto = await Promise.race([f(this.prazoMs), prazo]).finally(soltar);
      const n = normalizarUso(bruto, Date.now());
      if ("semPlano" in n) t = { quando: Date.now(), ok: false, tipo: "sem_plano", motivo: n.semPlano };
      else {
        leitura = n;
        t = { quando: n.quando, ok: true, tipo: "ok", motivo: null };
      }
    } catch (e) {
      const tipo: TipoDaTentativa = e instanceof SemMetodoDeUso ? "sem_metodo" : e instanceof EstourouOPrazo ? "prazo" : "erro";
      const msg = e instanceof Error && e.message && tipo === "erro" ? `${MOTIVOS.erro} ${e.message}`.slice(0, 300) : MOTIVOS[tipo as Exclude<TipoDaTentativa, "ok">];
      t = { quando: Date.now(), ok: false, tipo, motivo: msg };
    }
    this.gravar(t, leitura);
    for (const o of this.ouvintes) {
      try {
        o(leitura, t);
      } catch (e) {
        console.error("[uso] ouvinte da leitura do plano:", e);
      }
    }
    return leitura;
  }

  private gravar(t: Tentativa, l: LeituraDoPlano | null) {
    this.db
      .prepare("INSERT INTO uso_plano (quando, ok, tipo, motivo, assinatura, sessao, semana, dado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(t.quando, t.ok ? 1 : 0, t.tipo, t.motivo, l?.assinatura ?? null, l?.sessao.pct ?? null, l?.semana.pct ?? null, l ? JSON.stringify(l) : "{}");
    this.db.prepare("DELETE FROM uso_plano WHERE quando < ?").run(t.quando - GUARDA_MS);
  }

  /**
   * Lê ao começar e depois a cada `intervaloMs` (5 min) enquanto `haTrabalho()` (houve execução hoje). Cada volta
   * pergunta de novo se há fonte: com o motor simulado, nada é lido.
   */
  iniciar(haTrabalho: () => boolean, intervaloMs = 5 * 60_000) {
    this.parar();
    if (this.disponivel()) this.ler().catch(() => {});
    this.relogio = setInterval(() => {
      if (this.disponivel() && haTrabalho()) this.ler().catch(() => {});
    }, intervaloMs);
    this.relogio.unref?.();
  }
  parar() {
    if (this.relogio) clearInterval(this.relogio);
    this.relogio = null;
  }
}
