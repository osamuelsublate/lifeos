import { z } from "zod";
import type { ServicoIndice } from "../contrato/servicos.ts";
import { instalar } from "../cofre/instalacao.ts";
import type { Execucoes } from "../execucoes/execucoes.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { conflito, ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { CHAVE_DO_DOMINIO, DominioDoTunel, gravarDominioDoTunel, gravarNoArquivoDaPonte, lerArquivoDaPonte } from "./secoes.ts";

/**
 * Configurações → Servidor local e Zona de perigo.
 *
 * - `estado()`: a ponte, a porta, a pasta, o motor, a versão do Claude Code (de `GET /api/motor`), a fila e os
 *   registros recentes (método, caminho sem a query, status e tempo: nunca o token).
 * - `trocarMotor()`: `claude` ↔ `simulado`, gravado em `<pastaDeConfig>/config.json`. Troca na hora: cada execução
 *   escolhe o motor quando começa, então as que já rodam terminam no motor em que começaram.
 * - `trocarDominio()`: o domínio fixo do ngrok (onda 3.3), gravado em `<pastaDeConfig>/config.json`; com o túnel único
 *   dos apps ligado, ele volta com o domínio novo.
 * - A Zona de perigo: apagar os dados operacionais (o SQLite), voltar o cofre de demonstração ao início e trocar o
 *   cofre. As três pedem a palavra digitada. Os dados operacionais não têm nota; voltar a demonstração ao início é do
 *   serviço `demonstracao` (501 sem ele); trocar o cofre não toca no cofre de antes.
 */

export interface Registro {
  quando: number;
  linha: string;
  nivel: "ok" | "av" | "erro";
}

const MAX_REGISTROS = 60;

export class Registros {
  private lista: Registro[] = [];
  anotar(r: Registro) {
    this.lista.push(r);
    if (this.lista.length > MAX_REGISTROS) this.lista.splice(0, this.lista.length - MAX_REGISTROS);
  }
  recentes(n = 30): Registro[] {
    return this.lista.slice(-n);
  }
}

/** Uma linha de registro de um pedido HTTP, sem a query (nem token, nem conteúdo). */
export function linhaDoPedido(metodo: string, url: string, status: number, ms: number): Registro | null {
  const caminho = url.split("?")[0] ?? "";
  if (!caminho.startsWith("/api/") || caminho === "/api/eventos" || caminho === "/api/saude" || caminho.endsWith("/eventos")) return null;
  return { quando: Date.now(), linha: `${metodo} ${caminho} → ${status} (${Math.round(ms)} ms)`, nivel: status >= 500 ? "erro" : status >= 400 ? "av" : "ok" };
}

export const PALAVRAS = { "apagar-dados": "apagar", demonstracao: "recomeçar", "trocar-cofre": "trocar" } as const;
export type AcaoDePerigo = keyof typeof PALAVRAS;

export const PedidoDePerigo = z.object({
  acao: z.enum(["apagar-dados", "demonstracao", "trocar-cofre"]),
  confirmacao: z.string().default(""),
  pasta: z.string().optional(),
  comeco: z.enum(["vazio", "demonstracao"]).default("vazio"),
});

/** As tabelas dos dados operacionais (a Atividade, as Entregas lidas, o sino, os Insights). Sem nota nenhuma. */
export const TABELAS_OPERACIONAIS = [
  "eventos_execucao",
  "aprovacoes",
  "entregas",
  "uso_execucao",
  "uso_limite",
  "uso_avisos",
  "notificacoes",
  "rotinas_execucoes",
  "execucoes",
] as const;

const normal = (s: string) => s.trim().toLocaleLowerCase("pt-BR");

export class Servidor {
  readonly registros = new Registros();
  constructor(private readonly ctx: Contexto) {}

  private execucoes() {
    return this.ctx.servicos.get("execucoes") as Execucoes | undefined;
  }
  private ativas() {
    const ex = this.execucoes();
    if (!ex) return { rodando: 0, fila: 0, aguardando: 0 };
    // as execuções semeadas pela demonstração (`demonstracao: true`) não rodam: paradas, na fila ou "rodando", são só o
    // registro do protótipo e não seguram a Zona de perigo
    const conta = (estado: string) => ex.listar({ estado, limite: 1000 }).filter((x) => !x.demonstracao).length;
    return { rodando: conta("rodando"), fila: conta("fila"), aguardando: conta("aguardando") };
  }

  async estado(incluirClaude = true) {
    const c = this.ctx.config;
    const arquivo = await lerArquivoDaPonte(this.ctx);
    let claude: unknown = null;
    const motor = this.ctx.servicos.get("motor:claude") as { estado?: () => Promise<Record<string, unknown>> } | undefined;
    if (incluirClaude && motor?.estado) {
      try {
        const e = await Promise.race([motor.estado(), new Promise<null>((ok) => setTimeout(() => ok(null), 6000))]);
        if (e) claude = { versao: e.versao ?? null, login: e.login ?? null, ultimoInicio: e.ultimoInicio ?? null };
      } catch {
        claude = null;
      }
    }
    return {
      estado: "no ar",
      endereco: `http://127.0.0.1:${c.porta}`,
      porta: c.porta,
      pasta: c.pastaDoCofre,
      origemDoCofre: c.origemDoCofre ?? "variavel",
      dados: c.pastaDeDados,
      motor: c.motor,
      motores: ["claude", "simulado"].filter((m) => this.ctx.servicos.has(`motor:${m}`)),
      motorNoArquivo: typeof arquivo.motor === "string" ? arquivo.motor : null,
      motorDaVariavel: process.env.LIFEOS_MOTOR ?? null,
      fuso: c.fuso,
      dominioDoTunel: (() => {
        const v = DominioDoTunel.safeParse(arquivo[CHAVE_DO_DOMINIO] ?? null);
        return v.success ? v.data : null;
      })(),
      versao: this.ctx.versao,
      iniciadoEm: this.ctx.iniciadoEm.toISOString(),
      claude,
      fila: this.ativas(),
      maximoAoMesmoTempo: 2,
      comando: `LIFEOS_PORTA=${c.porta} LIFEOS_COFRE=${c.pastaDoCofre} npm start`,
      registros: this.registros.recentes(),
    };
  }

  /** `POST /api/servidor/motor`: troca na hora (as execuções em andamento terminam no motor em que começaram). */
  async trocarMotor(corpo: unknown) {
    const { motor } = z.object({ motor: z.enum(["claude", "simulado"]) }).parse(corpo ?? {});
    if (!this.ctx.servicos.has(`motor:${motor}`)) throw conflito(`O motor "${motor}" não está disponível nesta ponte.`);
    if (motor === "claude" && process.env.LIFEOS_RELOGIO) throw conflito("Esta ponte roda com o relógio de teste (LIFEOS_RELOGIO): só o motor simulado.");
    await gravarNoArquivoDaPonte(this.ctx, { motor });
    const antes = this.ctx.config.motor;
    this.ctx.config.motor = motor;
    this.registros.anotar({ quando: Date.now(), linha: `motor: ${antes} → ${motor}`, nivel: "ok" });
    this.ctx.eventos.mudou({ recurso: "servidor", op: "mudou", dado: { motor } });
    const variavel = process.env.LIFEOS_MOTOR;
    return {
      motor,
      vale: "agora",
      aoReiniciar:
        variavel && variavel !== motor
          ? `Ao reiniciar, volta a ${variavel}: a variável LIFEOS_MOTOR vence o config.json.`
          : "Fica gravado em config.json e continua valendo ao reiniciar.",
    };
  }

  /** `POST /api/servidor/dominio` `{ dominio }`: o domínio fixo do ngrok para o túnel dos apps (vazio ou `null` tira). */
  async trocarDominio(corpo: unknown) {
    const o = corpo && typeof corpo === "object" && !Array.isArray(corpo) ? (corpo as Record<string, unknown>) : {};
    const dominio = await gravarDominioDoTunel(this.ctx, o.dominio);
    this.registros.anotar({ quando: Date.now(), linha: dominio ? `domínio do túnel: ${dominio}` : "domínio do túnel: nenhum (o ngrok escolhe)", nivel: "ok" });
    // o túnel único no ar volta com o domínio novo
    const tunel = this.ctx.servicos.get("tunel") as { reaplicar?: () => Promise<unknown> } | undefined;
    let aviso: string | null = null;
    try {
      await tunel?.reaplicar?.();
    } catch (e) {
      aviso = `O túnel não voltou com o domínio novo: ${e instanceof Error ? e.message : String(e)}`;
    }
    return { dominio, aviso };
  }

  async reindexar() {
    const indice = this.ctx.servicos.get("indice") as ServicoIndice | undefined;
    if (!indice) throw new ErroDaPonte(503, "sem_indice", "O índice não está disponível nesta ponte.");
    const r = await indice.reindexar();
    this.registros.anotar({ quando: Date.now(), linha: `reindexei ${r.notas} notas (${r.ms} ms)`, nivel: "ok" });
    return r;
  }

  // ------------------------------------------------------------------ zona de perigo

  async perigo(corpo: unknown) {
    const p = PedidoDePerigo.parse(corpo ?? {});
    const palavra = PALAVRAS[p.acao];
    if (normal(p.confirmacao) !== normal(palavra)) throw invalido(`Para confirmar, digite “${palavra}”.`);
    const a = this.ativas();
    if (a.rodando + a.fila + a.aguardando > 0)
      throw conflito(`Há ${a.rodando + a.fila + a.aguardando} execuções em andamento (rodando, na fila ou esperando você). Espere terminarem, ou cancele, e tente de novo.`);
    if (p.acao === "apagar-dados") return this.apagarDados();
    if (p.acao === "demonstracao") return this.recomecarDemonstracao();
    if (!p.pasta?.trim()) throw invalido("Escolha a pasta do cofre novo.");
    const r = await instalar(this.ctx, { pasta: p.pasta, comeco: p.comeco });
    this.registros.anotar({ quando: Date.now(), linha: `cofre trocado para ${r.pasta}`, nivel: "av" });
    return { acao: p.acao, pasta: r.pasta, recarregar: true };
  }

  /** Apaga as execuções, os eventos, as aprovações, o índice das entregas, o sino e o uso. As notas ficam. */
  apagarDados() {
    const db = this.ctx.db;
    const contagem: Record<string, number> = {};
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const t of TABELAS_OPERACIONAIS) contagem[t] = Number(db.prepare(`DELETE FROM ${t}`).run().changes);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    for (const recurso of ["execucoes", "entregas", "aprovacoes", "notificacoes", "rotinas", "uso"]) this.ctx.eventos.mudou({ recurso, op: "recarregar" });
    this.registros.anotar({ quando: Date.now(), linha: `dados operacionais apagados (${contagem.execucoes ?? 0} execuções)`, nivel: "av" });
    return { acao: "apagar-dados", apagadas: contagem, recarregar: true };
  }

  /**
   * Volta o cofre de demonstração ao começo pelo serviço `demonstracao` (`{ semear, reiniciar }`, de outra frente), que
   * sabe o que é do cofre de demonstração e o que é seu. Sem o serviço, 501: nada é feito aqui por fora dele.
   */
  async recomecarDemonstracao() {
    const d = this.ctx.servicos.get("demonstracao") as ServicoDemonstracao | undefined;
    if (!d || typeof d.reiniciar !== "function")
      throw new ErroDaPonte(
        501,
        "sem_demonstracao",
        "Voltar o cofre de demonstração ao início ainda não está disponível nesta ponte (falta o serviço de demonstração). Para começar de novo agora, use “Trocar o cofre” com um cofre de demonstração numa pasta vazia.",
      );
    const resultado = await d.reiniciar();
    this.registros.anotar({ quando: Date.now(), linha: "o cofre de demonstração voltou ao início", nivel: "av" });
    return { acao: "demonstracao", resultado: resultado ?? null, recarregar: true };
  }
}

/** O serviço da frente que cuida do cofre de demonstração (`ctx.servicos.get("demonstracao")`). */
export interface ServicoDemonstracao {
  semear?: (...args: unknown[]) => Promise<unknown> | unknown;
  reiniciar: (...args: unknown[]) => Promise<unknown> | unknown;
}
