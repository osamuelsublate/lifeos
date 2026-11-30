import { readdirSync } from "node:fs";
import { join } from "node:path";
import { PedidoDeExecucao } from "../contrato/execucao.ts";
import type { ConectoresDescobertos, ResultadoDaAtualizacao, ServicoEspelhos, ServicoExecucoes } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { lerJson } from "./arquivos.ts";
import { mensagemSemConector, type Conectores, type RecursoDeConector } from "./conectores.ts";
import { relogioDe } from "./relogio.ts";
import { aplicarNoEspelho, instanteDoGoogle, mudancaNaAgenda, type ArquivoDoMes, type MudancaNaAgenda } from "./espelho-agenda.ts";
import type { Autor, ServicoCofre } from "../contrato/servicos.ts";
import { partes, somarDias } from "../dominio/tempo.ts";

/**
 * Os espelhos: o Claude lê o conector e grava um cache no cofre; a tela lê o cache, sem gastar nada.
 * `/espelhar-agenda` grava `agenda/espelho/AAAA-MM.json`; `/espelhar-email` grava `email/espelho/caixa.json`
 * (os formatos estão nas skills, em `cofre-modelo/.claude/skills/espelhar-*`).
 *
 * Atualizar abre uma execução curta (haiku, origem `voce`, teto baixo), com trava: nunca duas do mesmo espelho ao
 * mesmo tempo, e no máximo uma a cada `intervalo` (15 min, `LIFEOS_ESPELHO_INTERVALO_MIN`) quando é a tela que pede
 * ao abrir; o botão "Atualizar" pode pedir de novo depois de 1 min. Nunca em rajada.
 */

export const ARQUIVO_DA_CAIXA = "email/espelho/caixa.json";
export const PASTA_DA_AGENDA = "agenda/espelho";
/** Medido no uso real (29/11/2026): 7 agendas do Google com haiku passaram de US$ 0,03. */
export const TETO_DO_ESPELHO = 0.1;
export const MANUAL_MS = 60_000;

const SKILL: Record<RecursoDeConector, string> = { agenda: "/espelhar-agenda", email: "/espelhar-email" };
/** Onde cada espelho escreve: a execução lê conteúdo de fora, então não escreve em mais nada (`colunas.escrita`). */
export const ESCRITA_DO_ESPELHO: Record<RecursoDeConector, string[]> = { agenda: [`${PASTA_DA_AGENDA}/**`], email: ["email/espelho/**"] };
const TURNOS: Record<RecursoDeConector, number> = { agenda: 25, email: 20 };

function intervaloPadrao(): number {
  const min = Number(process.env.LIFEOS_ESPELHO_INTERVALO_MIN ?? 15);
  return (Number.isFinite(min) && min > 0 ? min : 15) * 60_000;
}

interface LinhaDoEspelho {
  recurso: string;
  ultima: number | null;
  execucao: string | null;
  estado: string | null;
  erro: string | null;
}

/** Sem conector conhecido, o espelho pede uma descoberta no máximo a cada tanto (e no "Atualizar agora", sempre). */
const REDESCOBRIR_MS = 5 * 60_000;
/** Uma lista de conectores mais velha que isto é conferida de novo antes de abrir o espelho. */
const DESCOBERTA_VELHA_MS = 6 * 60 * 60_000;

/** A janela que cobre as duas (`de` e `ate` em `AAAA-MM-DD`). */
function juntarJanelas(a: Record<string, string> | null, b: Record<string, string>): Record<string, string> {
  if (!a) return b;
  const r: Record<string, string> = { ...a, ...b };
  if (a.de && b.de) r.de = a.de < b.de ? a.de : b.de;
  if (a.ate && b.ate) r.ate = a.ate > b.ate ? a.ate : b.ate;
  // a skill recusa janelas de mais de 400 dias: juntas passariam disso, vale a mais nova
  return r.de && r.ate && r.ate > somarDias(r.de, 390) ? b : r;
}

export class Espelhos implements ServicoEspelhos {
  intervaloMs = intervaloPadrao();
  private readonly rodando = new Map<RecursoDeConector, string>();
  private descoberta: Promise<unknown> | null = null;
  private ultimaDescoberta: number | null = null;
  /** As escritas nos arquivos do espelho da agenda, uma de cada vez (`naFilaDaAgenda`). */
  private fila: Promise<unknown> = Promise.resolve();
  /** As execuções que mudaram o Google Agenda (com os dias tocados): quando cada uma acaba, uma cópia nova confere. */
  private readonly mudaram = new Map<string, string[]>();
  /** Um pedido de conferir chegou com uma cópia rodando (que pode ter lido o Google antes da mudança): roda outra no fim. */
  private conferirDeNovo: Record<string, string> | null = null;
  /**
   * As mudanças ao vivo da última hora. Uma cópia que leu o Google antes de uma delas gravaria o que era: depois de
   * gravar, a cópia reaplica as que vieram depois do começo dela (`reaplicarAoVivo`).
   */
  private aoVivo: Array<{ quando: number; m: Exclude<MudancaNaAgenda, { op: "conferir" }> }> = [];

  constructor(
    private readonly ctx: Contexto,
    private readonly conectores: Conectores,
  ) {}

  private get raiz() {
    return this.ctx.config.pastaDoCofre;
  }

  async lerAgenda(mes: string): Promise<unknown | null> {
    if (!/^\d{4}-\d{2}$/.test(mes)) throw invalido("Mês no formato AAAA-MM.");
    return lerJson(this.raiz, `${PASTA_DA_AGENDA}/${mes}.json`)?.dado ?? null;
  }

  /** Os meses que já têm espelho (`AAAA-MM`). */
  mesesDaAgenda(): string[] {
    try {
      return readdirSync(join(this.raiz, PASTA_DA_AGENDA))
        .map((f) => /^(\d{4}-\d{2})\.json$/.exec(f)?.[1])
        .filter((m): m is string => !!m)
        .sort();
    } catch {
      return [];
    }
  }

  /** O espelho da caixa como o Claude gravou (ou `null`), com o `mtime` do arquivo. */
  lerCaixa(): { dado: unknown; mtime: number } | null {
    return lerJson(this.raiz, ARQUIVO_DA_CAIXA);
  }

  private linha(recurso: RecursoDeConector): LinhaDoEspelho | undefined {
    return this.ctx.db.prepare("SELECT * FROM espelhos WHERE recurso = ?").get(recurso) as unknown as LinhaDoEspelho | undefined;
  }

  /** A execução do espelho que ainda está no ar (na memória, ou a do banco se o serviço de execuções ainda a conhece). */
  private emCurso(recurso: RecursoDeConector): string | null {
    const id = this.rodando.get(recurso);
    if (id) return id;
    const l = this.linha(recurso);
    if (l?.estado !== "rodando" || !l.execucao) return null;
    const ex = (this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined)?.obter(l.execucao);
    return ex && ["fila", "rodando", "aguardando"].includes(ex.estado) ? ex.id : null;
  }

  estado(recurso: RecursoDeConector) {
    const l = this.linha(recurso);
    const execucao = this.emCurso(recurso);
    return {
      recurso,
      atualizando: !!execucao,
      execucao: execucao ?? l?.execucao ?? null,
      ultima: l?.ultima ?? null,
      proxima: l?.ultima ? l.ultima + this.intervaloMs : null,
      resultado: l?.estado === "rodando" && !execucao ? null : (l?.estado ?? null),
      erro: l?.erro ?? null,
    };
  }

  private descobertaVelha(): boolean {
    const d = this.ctx.servicos.get("conectores:descobertos") as ConectoresDescobertos | undefined;
    if (!d?.atualizar || d.descobertoEm === undefined) return false;
    return d.descobertoEm === null || Date.now() - d.descobertoEm > DESCOBERTA_VELHA_MS;
  }

  /** Relê os conectores (sem chamar o modelo), um pedido por vez. `true` se rodou. Só com o motor do Claude. */
  private async redescobrir(motivo: "abrir" | "manual"): Promise<boolean> {
    if (this.ctx.config.motor !== "claude") return false;
    const d = this.ctx.servicos.get("conectores:descobertos") as ConectoresDescobertos | undefined;
    if (!d?.atualizar) return false;
    if (!this.descoberta) {
      const recente = this.ultimaDescoberta !== null && Date.now() - this.ultimaDescoberta < (motivo === "manual" ? 30_000 : REDESCOBRIR_MS);
      if (recente) return false;
      this.ultimaDescoberta = Date.now();
      this.descoberta = d
        .atualizar()
        .then(() => this.ctx.eventos.mudou({ recurso: "conectores", op: "recarregar" }))
        .catch(() => undefined)
        .finally(() => (this.descoberta = null));
    }
    await this.descoberta;
    return true;
  }

  /**
   * Uma execução escreveu no Google Agenda por um conector (o chat, uma rotina, o `/aplicar-acoes`): o espelho reflete
   * na hora, com o evento que o Google devolveu, e quando a execução acaba uma cópia nova confere tudo (uma série
   * inteira, um convite respondido, o que a resposta não traz). A tela nunca fica mostrando o que não é mais verdade.
   */
  async refletirNaAgenda(ferramenta: string, entrada: unknown, resposta: unknown, execucao: string): Promise<boolean> {
    const m = mudancaNaAgenda(ferramenta, entrada, resposta);
    if (!m) return false;
    this.conferirNoFim(execucao, m.op === "gravar" ? this.diaDe(m.evento) : null);
    if (m.op === "conferir") return false;
    const ex = (this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined)?.obter(execucao);
    const autor: Autor = { tipo: "execucao", id: execucao, titulo: ex?.titulo ?? "Agenda" };
    const quando = Date.now();
    this.aoVivo = [...this.aoVivo.filter((x) => quando - x.quando < 3600_000), { quando, m }];
    return this.naFilaDaAgenda(() => this.gravarMudancas([m], autor)).catch(() => false);
  }

  /** O dia (`AAAA-MM-DD`, no fuso) em que um evento do Google começa, ou `null`. */
  private diaDe(g: Record<string, unknown>): string | null {
    const ini = g.start as { dateTime?: unknown; date?: unknown } | undefined;
    const v = typeof ini?.dateTime === "string" ? ini.dateTime : typeof ini?.date === "string" ? ini.date : null;
    if (!v) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const t = instanteDoGoogle(v, this.ctx.config.fuso);
    return t === null ? null : partes(t, this.ctx.config.fuso).data;
  }

  /**
   * Toda escrita nos arquivos do espelho da agenda passa por aqui, uma de cada vez: a ao vivo e a da cópia
   * (`espelho_agenda_gravar`). Assim uma não lê o arquivo antes da outra gravar e desfaz o que ela fez.
   */
  naFilaDaAgenda<T>(f: () => Promise<T>): Promise<T> {
    const feito = this.fila.then(f);
    this.fila = feito.catch(() => undefined);
    return feito;
  }

  /** Para a cópia, já dentro da fila: reaplica as mudanças ao vivo que vieram depois de `desde` (o começo dela). */
  async reaplicarAoVivo(desde: number, autor: Autor): Promise<boolean> {
    const depois = this.aoVivo.filter((x) => x.quando >= desde).map((x) => x.m);
    return depois.length ? this.gravarMudancas(depois, autor) : false;
  }

  private async gravarMudancas(ms: Array<Exclude<MudancaNaAgenda, { op: "conferir" }>>, autor: Autor): Promise<boolean> {
    const cofre = this.ctx.servicos.get("cofre") as ServicoCofre | undefined;
    if (!cofre) return false;
    // pelo cofre, sem o cache de `lerJson` (mtime e tamanho iguais em duas escritas seguidas desfariam a do meio)
    const arquivos = new Map<string, ArquivoDoMes | null>();
    for (const mes of this.mesesDaAgenda()) {
      try {
        const v = JSON.parse(await cofre.lerTexto(`${PASTA_DA_AGENDA}/${mes}.json`)) as ArquivoDoMes | null;
        if (v && typeof v === "object" && Array.isArray(v.eventos)) arquivos.set(mes, v);
      } catch {
        /* um arquivo ilegível fica como está */
      }
    }
    const atualizado = new Date(relogioDe(this.ctx).agora()).toISOString();
    const mudados = new Set<string>();
    for (const m of ms)
      for (const [mes, a] of aplicarNoEspelho(arquivos, m, atualizado, this.ctx.config.fuso)) {
        arquivos.set(mes, a);
        mudados.add(mes);
      }
    if (!mudados.size) return false;
    for (const mes of [...mudados].sort()) await cofre.gravarTexto(`${PASTA_DA_AGENDA}/${mes}.json`, JSON.stringify(arquivos.get(mes), null, 2) + "\n", autor);
    this.ctx.eventos.mudou({ recurso: "espelho-agenda", op: "recarregar" });
    return true;
  }

  /**
   * Quando a execução acabar, uma cópia nova da agenda (sem esperar o intervalo), uma por execução, na janela da tela
   * (35 dias para trás, 70 para a frente) estendida até os dias que a execução mexeu.
   */
  private conferirNoFim(execucao: string, dia: string | null) {
    const ja = this.mudaram.get(execucao);
    if (ja) {
      if (dia) ja.push(dia);
      return;
    }
    const execucoes = this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined;
    if (!execucoes) return;
    const dias = dia ? [dia] : [];
    this.mudaram.set(execucao, dias);
    const conferir = () => {
      this.mudaram.delete(execucao);
      void this.atualizar("agenda", "mudanca", this.janelaDaConferencia(dias)).catch(() => undefined);
    };
    execucoes.esperar(execucao).then(conferir, conferir);
  }

  private janelaDaConferencia(dias: string[]): Record<string, string> {
    const hoje = partes(relogioDe(this.ctx).agora(), this.ctx.config.fuso).data;
    let de = somarDias(hoje, -35);
    let ate = somarDias(hoje, 70);
    // a skill recusa janelas de mais de 400 dias: um dia muito longe fica para a cópia ao abrir aquele mês
    for (const d of dias) {
      if (d < de && d >= somarDias(ate, -390)) de = d;
      if (d >= ate && d <= somarDias(de, 390)) ate = somarDias(d, 1);
    }
    return { de, ate };
  }

  async atualizar(recurso: RecursoDeConector, motivo: "abrir" | "manual" | "mudanca" = "abrir", argumentos?: Record<string, string>): Promise<ResultadoDaAtualizacao> {
    const agora = relogioDe(this.ctx).agora();
    const l = this.linha(recurso);
    const ultima = l?.ultima ?? null;
    let conector = this.conectores.servidorPara(recurso);
    // os conectores do claude.ai chegam depois do init: antes de dizer "sem conector" (ou de confiar numa lista velha,
    // de um conector que pode ter saído da conta), pergunta ao Claude Code
    if ((!conector || this.descobertaVelha()) && (await this.redescobrir(motivo === "abrir" ? "abrir" : "manual"))) conector = this.conectores.servidorPara(recurso);
    if (!conector) return { execucao: null, situacao: "sem_conector", mensagem: mensagemSemConector(recurso), ultima, proxima: null };

    const ja = this.emCurso(recurso);
    if (ja) {
      // a cópia que está rodando pode ter lido o Google antes da mudança: mais uma, quando ela acabar
      if (motivo === "mudanca" && recurso === "agenda") this.conferirDeNovo = juntarJanelas(this.conferirDeNovo, argumentos ?? {});
      return { execucao: ja, situacao: "rodando", ultima, proxima: null };
    }

    const espera = motivo === "manual" ? MANUAL_MS : this.intervaloMs;
    if (motivo !== "mudanca" && ultima !== null && agora - ultima < espera) {
      return { execucao: l?.execucao ?? null, situacao: "recente", ultima, proxima: ultima + espera };
    }

    const execucoes = this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined;
    if (!execucoes) throw new ErroDaPonte(503, "indisponivel", "O Claude não está disponível agora. Tente de novo em instantes.");

    const leitura = conector.ferramentas.filter((f) => f.acesso === "leitura").map((f) => f.completo);
    const args = argumentos && Object.keys(argumentos).length ? " " + JSON.stringify(argumentos) : "";
    // nada de `await` entre a checagem e o registro: dois pedidos no mesmo instante não abrem duas execuções
    const ex = execucoes.abrir(
      PedidoDeExecucao.parse({ pedido: SKILL[recurso] + args, modelo: "haiku", origem: "voce", tela: "Integrações" }),
      {
        teto: TETO_DO_ESPELHO,
        maxTurnos: TURNOS[recurso],
        // a agenda não escreve à mão: a ponte converte as respostas do Google (`espelho_agenda_gravar`, uso real de 30/11)
        ferramentas: [...(recurso === "agenda" ? ["Read", "mcp__lifeos__espelho_agenda_gravar"] : ["Read", "Write"]), ...leitura].sort(),
        colunas: { livre: [], aprovacao: [], nunca: [], escrita: ESCRITA_DO_ESPELHO[recurso] },
      },
    );
    this.rodando.set(recurso, ex.id);
    this.ctx.db
      .prepare(
        "INSERT INTO espelhos (recurso, ultima, execucao, estado, erro) VALUES (?, ?, ?, 'rodando', NULL) " +
          "ON CONFLICT(recurso) DO UPDATE SET ultima = excluded.ultima, execucao = excluded.execucao, estado = 'rodando', erro = NULL",
      )
      .run(recurso, agora, ex.id);
    this.ctx.eventos.mudou({ recurso: "espelho", id: recurso, op: "mudou", dado: this.estado(recurso) });

    const fim = (r: { estado?: string; erro?: string | null } | unknown) => {
      if (this.rodando.get(recurso) === ex.id) this.rodando.delete(recurso);
      const terminou = r as { estado?: string; erro?: string | null };
      const estado = terminou?.estado ?? "erro";
      const erro = estado === "feito" ? null : (terminou?.erro ?? "O espelho não foi atualizado.");
      this.ctx.db.prepare("UPDATE espelhos SET estado = ?, erro = ? WHERE recurso = ? AND execucao = ?").run(estado, erro, recurso, ex.id);
      this.ctx.eventos.mudou({ recurso: "espelho", id: recurso, op: "mudou", dado: this.estado(recurso) });
      this.ctx.eventos.mudou({ recurso: recurso === "email" ? "email" : "espelho-agenda", op: "recarregar" });
      if (recurso === "agenda" && this.conferirDeNovo) {
        const janela = this.conferirDeNovo;
        this.conferirDeNovo = null;
        void this.atualizar("agenda", "mudanca", janela).catch(() => undefined);
      }
    };
    execucoes.esperar(ex.id).then(fim, () => fim({ estado: "erro" }));
    return { execucao: ex.id, situacao: "aberta", ultima: agora, proxima: agora + this.intervaloMs };
  }
}
