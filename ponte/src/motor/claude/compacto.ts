import type { Banco } from "../../db/index.ts";
import { hoje, instanteDe, partes, somarDias } from "../../dominio/tempo.ts";
import type { ResultadoDoCompacto } from "./motor.ts";

/**
 * O compacto diário do chat (decisão da pessoa, 12/12: "todo dia pode dar um compact, meia noite").
 *
 * O chat retoma sempre a mesma sessão do Claude Code (`resume`) e quase nunca começa outra: a conversa cresce sem
 * parar, cada passo relê tudo, e numa janela de 1M o auto-compact do Claude Code não dispara. À meia-noite (no fuso
 * do LifeOS), cada sessão do chat que teve mensagem depois do último compacto dela recebe o `/compact`
 * (`MotorClaude.compactar`), sem abrir execução (nada em Atividade, Entregas ou no sino): só o log da ponte e a marca
 * do último compacto por sessão, na tabela `meta` (chave `compacto-diario`).
 *
 * - **Sessão de chat**: a `sessao` de uma execução `voce`/`sugestao` que veio do chat (`pedido.chat`) ou que retomou
 *   uma sessão (`pedido.sessao`), com mensagem nos últimos 7 dias. Uma skill rodada por um botão abre uma sessão que
 *   ninguém retoma: fica de fora.
 * - **Quando compacta**: houve mensagem depois do último compacto da sessão **e antes da última meia-noite**, e o
 *   último compacto foi antes dessa meia-noite (não repete no mesmo dia, e uma conversa começada hoje espera a noite).
 * - **Ocupada**: com uma execução da sessão na fila, rodando ou esperando o seu ok, não roda; tenta de novo a cada
 *   10 min até as 6h. Enquanto compacta, a sessão fica reservada na fila de execuções: a mensagem nova espera.
 * - **Desligado à meia-noite**: ao ligar (depois de um tempo, sem segurar a subida), a mesma passada; o que estava
 *   ocupado tenta de novo a cada 10 min, a qualquer hora, até dar.
 * - Falhou: tenta de novo na próxima passada, no máximo 3 vezes por noite.
 * - Sem teto e sem `maxTurns`, com as opções de uma mensagem do chat (motor.ts).
 */

export const CHAVE_DO_COMPACTO = "compacto-diario";
/** Uma conversa sem mensagem há mais que isto não é compactada (ninguém a retoma). */
export const JANELA_MS = 7 * 24 * 60 * 60 * 1000;
/** Depois desta hora (local), a passada da noite para de tentar de novo. */
export const HORA_LIMITE = 6;
export const INTERVALO_MS = 10 * 60 * 1000;
/** A recuperação ao ligar espera a ponte assentar. */
export const ESPERA_AO_LIGAR_MS = 30 * 1000;
const MAX_TENTATIVAS = 3;

export interface ServicoDeSessoes {
  /** Ocupa a sessão na fila de execuções; `null` se alguma execução ativa a usa (execucoes.ts). */
  ocuparSessao(sessao: string): (() => void) | null;
}

export interface OpcoesDoCompacto {
  db: Banco;
  fuso: () => string;
  /** Quem compacta (o MotorClaude). */
  compactar: (sessao: string, o: { modelo?: string; sinal?: AbortSignal }) => Promise<ResultadoDoCompacto>;
  /** A fila de execuções (lida na hora: ela é montada por outro módulo). */
  sessoes: () => ServicoDeSessoes | undefined;
  agora?: () => number;
  log?: { info: (m: string) => void; warn: (m: string) => void };
}

interface MarcaDaSessao {
  /** Quando o último compacto bem-sucedido terminou (ms). */
  em?: number;
  compactou?: boolean;
  antes?: number;
  depois?: number;
  /** Falhas na noite `noite` (a data local da meia-noite). */
  falhas?: number;
  noite?: string;
}

interface Estado {
  sessoes: Record<string, MarcaDaSessao>;
}

export interface Candidata {
  sessao: string;
  /** A última mensagem antes da meia-noite (ms). */
  ultima: number;
  modelo: string;
}

export interface RelatorioDaPassada {
  compactadas: string[];
  ocupadas: string[];
  falhas: string[];
  /** `/compact` sem nada para resumir (`result` sem `compact_boundary`). */
  semMudanca: string[];
}

export class CompactoDiario {
  private readonly agora: () => number;
  private readonly log: { info: (m: string) => void; warn: (m: string) => void };
  private passando: Promise<RelatorioDaPassada> | null = null;
  private relogios: Array<ReturnType<typeof setTimeout>> = [];
  private intervalo: ReturnType<typeof setInterval> | null = null;
  private controle = new AbortController();
  /** A passada de ligar deixou sessão ocupada (ou com falha): tenta de novo a cada 10 min, a qualquer hora. */
  private recuperando = false;

  constructor(private readonly o: OpcoesDoCompacto) {
    this.agora = o.agora ?? Date.now;
    this.log = o.log ?? { info: (m) => console.info(`[compacto] ${m}`), warn: (m) => console.warn(`[compacto] ${m}`) };
  }

  // ------------------------------------------------------------------ estado em `meta`

  private ler(): Estado {
    try {
      const l = this.o.db.prepare("SELECT valor FROM meta WHERE chave = ?").get(CHAVE_DO_COMPACTO) as { valor: string } | undefined;
      const e = l ? (JSON.parse(l.valor) as Partial<Estado>) : {};
      return { sessoes: e.sessoes && typeof e.sessoes === "object" ? e.sessoes : {} };
    } catch {
      return { sessoes: {} };
    }
  }

  private gravar(e: Estado) {
    // as marcas de conversas paradas há mais que a janela não servem mais
    const limite = this.agora() - 4 * JANELA_MS;
    const noiteVelha = somarDias(hoje(this.o.fuso(), this.agora()), -7);
    for (const [k, v] of Object.entries(e.sessoes)) if ((v.em ?? 0) < limite && (!v.noite || v.noite < noiteVelha)) delete e.sessoes[k];
    this.o.db
      .prepare("INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
      .run(CHAVE_DO_COMPACTO, JSON.stringify(e));
  }

  /** O último compacto bem-sucedido da sessão (ms), ou `null`. */
  ultimoCompacto(sessao: string): number | null {
    return this.ler().sessoes[sessao]?.em ?? null;
  }

  /** A última meia-noite (no fuso) antes de `agora`. */
  meiaNoite(agora = this.agora()): number {
    const f = this.o.fuso();
    return instanteDe(hoje(f, agora), "00:00", f);
  }

  // ------------------------------------------------------------------ quem compactar

  /** As sessões do chat com mensagem na janela e antes da meia-noite, com a última mensagem e o modelo dela. */
  candidatas(agora = this.agora()): Candidata[] {
    const meiaNoite = this.meiaNoite(agora);
    const linhas = this.o.db
      .prepare(
        `SELECT json_extract(dados, '$.sessao') AS sessao, inicio, json_extract(pedido, '$.modelo') AS modelo
         FROM execucoes
         WHERE origem IN ('voce', 'sugestao') AND inicio >= ? AND inicio < ?
           AND json_extract(dados, '$.sessao') IS NOT NULL
           AND json_extract(dados, '$.demonstracao') IS NULL
           AND (json_extract(pedido, '$.chat') = 1 OR json_extract(pedido, '$.sessao') IS NOT NULL)
         ORDER BY num`,
      )
      .all(meiaNoite - JANELA_MS, meiaNoite) as Array<{ sessao: string; inicio: number; modelo: string | null }>;
    const por = new Map<string, Candidata>();
    for (const l of linhas) {
      if (typeof l.sessao !== "string" || !l.sessao || l.sessao.startsWith("simulado-")) continue;
      const c = por.get(l.sessao);
      if (!c || l.inicio >= c.ultima) por.set(l.sessao, { sessao: l.sessao, ultima: l.inicio, modelo: l.modelo || c?.modelo || "sonnet" });
    }
    return [...por.values()].sort((a, b) => b.ultima - a.ultima);
  }

  /** As candidatas que precisam do compacto agora (mensagem depois do último compacto, e nenhum desde a meia-noite). */
  pendentes(agora = this.agora()): Candidata[] {
    const meiaNoite = this.meiaNoite(agora);
    const noite = hoje(this.o.fuso(), agora);
    const e = this.ler();
    return this.candidatas(agora).filter((c) => {
      const m = e.sessoes[c.sessao];
      if ((m?.em ?? 0) >= meiaNoite) return false;
      if (m?.em !== undefined && c.ultima <= m.em) return false;
      if (m?.noite === noite && (m.falhas ?? 0) >= MAX_TENTATIVAS) return false;
      return true;
    });
  }

  // ------------------------------------------------------------------ a passada

  /** Uma passada: compacta, uma por vez, as sessões pendentes que não estão ocupadas. Só uma passada por vez. */
  passar(): Promise<RelatorioDaPassada> {
    this.passando ??= this.fazerPassada().finally(() => (this.passando = null));
    return this.passando;
  }

  private async fazerPassada(): Promise<RelatorioDaPassada> {
    const r: RelatorioDaPassada = { compactadas: [], ocupadas: [], falhas: [], semMudanca: [] };
    const fila = this.o.sessoes();
    for (const c of this.pendentes()) {
      if (this.controle.signal.aborted) break;
      const soltar = fila ? fila.ocuparSessao(c.sessao) : () => {};
      if (!soltar) {
        r.ocupadas.push(c.sessao);
        this.log.info(`a sessão ${c.sessao} está ocupada (uma mensagem rodando ou esperando): tento de novo depois`);
        continue;
      }
      const comeco = this.agora();
      let res: ResultadoDoCompacto;
      try {
        res = await this.o.compactar(c.sessao, { modelo: c.modelo, sinal: this.controle.signal });
      } catch (e) {
        res = { ok: false, compactou: false, sessao: c.sessao, erro: e instanceof Error ? e.message : String(e) };
      } finally {
        soltar();
      }
      if (this.controle.signal.aborted) break;
      const e = this.ler();
      const noite = hoje(this.o.fuso(), comeco);
      if (res.ok) {
        const fim = this.agora();
        const marca: MarcaDaSessao = {
          em: fim,
          compactou: res.compactou,
          ...(res.antes !== undefined ? { antes: res.antes } : {}),
          ...(res.depois !== undefined ? { depois: res.depois } : {}),
        };
        e.sessoes[c.sessao] = marca;
        // o id mudou: a sessão nova começa com a mesma marca (a próxima noite olha as mensagens dela)
        if (res.sessao !== c.sessao) e.sessoes[res.sessao] = { ...marca };
        (res.compactou ? r.compactadas : r.semMudanca).push(c.sessao);
        const seg = Math.round((fim - comeco) / 1000);
        this.log.info(
          res.compactou
            ? `sessão ${c.sessao} compactada em ${seg} s` +
                (res.antes !== undefined ? ` (${res.antes} tokens antes${res.depois !== undefined ? `, ${res.depois} depois` : ""})` : "") +
                (res.sessao !== c.sessao ? `; continua como ${res.sessao}` : "")
            : `sessão ${c.sessao}: nada para compactar${res.texto ? ` (${res.texto})` : ""}`,
        );
      } else {
        const antes = e.sessoes[c.sessao] ?? {};
        e.sessoes[c.sessao] = { ...antes, noite, falhas: (antes.noite === noite ? (antes.falhas ?? 0) : 0) + 1 };
        r.falhas.push(c.sessao);
        this.log.warn(`o compacto da sessão ${c.sessao} falhou: ${res.erro ?? "sem motivo"}`);
      }
      this.gravar(e);
    }
    return r;
  }

  // ------------------------------------------------------------------ os relógios

  /**
   * Liga os relógios: a passada à meia-noite, as novas tentativas a cada 10 min até as 6h e a recuperação ao ligar
   * (se a ponte estava desligada à meia-noite, as sessões pendentes saem nessa passada).
   */
  ligar() {
    const aoLigar = setTimeout(() => {
      this.recuperando = true;
      void this.passarComLog();
    }, ESPERA_AO_LIGAR_MS);
    aoLigar.unref?.();
    this.relogios.push(aoLigar);
    this.armarMeiaNoite();
    this.intervalo = setInterval(() => {
      if (this.recuperando || partes(this.agora(), this.o.fuso()).h < HORA_LIMITE) void this.passarComLog();
    }, INTERVALO_MS);
    this.intervalo.unref?.();
  }

  private armarMeiaNoite() {
    const f = this.o.fuso();
    const agora = this.agora();
    const amanha = instanteDe(somarDias(hoje(f, agora), 1), "00:00", f);
    const proxima = amanha > agora ? amanha : agora + 24 * 60 * 60 * 1000;
    const t = setTimeout(() => {
      this.relogios = this.relogios.filter((x) => x !== t);
      void this.passarComLog();
      this.armarMeiaNoite();
    }, Math.min(proxima - agora + 2000, 2 ** 31 - 1));
    t.unref?.();
    this.relogios.push(t);
  }

  private async passarComLog() {
    try {
      const r = await this.passar();
      if (!r.ocupadas.length && !r.falhas.length) this.recuperando = false;
    } catch (e) {
      this.log.warn(`a passada do compacto falhou: ${e instanceof Error ? e.message : e}`);
    }
  }

  desligar() {
    this.controle.abort();
    for (const t of this.relogios) clearTimeout(t);
    this.relogios = [];
    if (this.intervalo) clearInterval(this.intervalo);
    this.intervalo = null;
  }
}
