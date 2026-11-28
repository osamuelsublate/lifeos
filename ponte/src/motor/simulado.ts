import { decidirCom } from "../contrato/aprovacao.ts";
import { ehManutencao, type EventoDoMotor, type Execucao, type ExecucaoEmCurso, type Motor, type ServicosDoMotor } from "../contrato/execucao.ts";
import type { ServicoEntregas } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { entregaDe } from "./entregas-simuladas.ts";
import { FERRAMENTA_PADRAO, FERRAMENTAS, fluxoDoPedido, PERGUNTAS, RASCUNHOS, type EtapaDoFluxo } from "./fluxos.ts";

export interface OpcoesDoSimulado {
  /** Quanto dura um tique (um segundo simulado). Padrão: `LIFEOS_TIQUE_MS` ou 1000. `0` = tiques instantâneos (testes). */
  tiqueMs?: number;
}

interface EtapaEmCurso extends EtapaDoFluxo {
  estado: "fila" | "rodando" | "aguardando" | "feito" | "erro";
  t: number;
  vistas: number;
}

const abortado = () => Object.assign(new Error("A execução foi cancelada."), { name: "AbortError" });

function dormir(ms: number, sinal: AbortSignal): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    if (sinal.aborted) return rejeitar(abortado());
    const fim = () => {
      sinal.removeEventListener("abort", aoAbortar);
      resolver();
    };
    const t = ms > 0 ? setTimeout(fim, ms) : setImmediate(fim);
    const aoAbortar = () => {
      if (ms > 0) clearTimeout(t as NodeJS.Timeout);
      else clearImmediate(t as NodeJS.Immediate);
      rejeitar(abortado());
    };
    sinal.addEventListener("abort", aoAbortar, { once: true });
  });
}

/**
 * O porte de `FLUXOS` e de `passo()` (semente/fonte/loja.js) como um gerador de `EventoDoMotor`: um tique por segundo;
 * uma etapa começa quando as `deps` terminam (as sem dependência entre si rodam em paralelo); as linhas do registro
 * aparecem na proporção de `t / dur`; `falha` dá erro (a não ser ao rodar de novo: "reconectado, desta vez passa").
 *
 * A etapa `aprova` passa por `decidirCom()` (contrato/aprovacao.ts, com a trava de caminho do cofre), a mesma regra do MotorClaude: num pedido seu passa
 * direto ("o seu pedido já é o ok…"); numa rotina ou tarefa (ou ao publicar), publica a entrega e para em Aprovações.
 * As entregas são as de `entregaDe()` do protótipo.
 */
export class MotorSimulado implements Motor {
  readonly nome = "simulado" as const;

  constructor(
    private readonly ctx: Pick<Contexto, "servicos" | "config">,
    private readonly op: OpcoesDoSimulado = {},
  ) {}

  private get tique(): number {
    if (this.op.tiqueMs !== undefined) return this.op.tiqueMs;
    const env = Number(process.env.LIFEOS_TIQUE_MS);
    return Number.isFinite(env) && env >= 0 ? env : 1000;
  }

  async *executar(em: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncIterable<EventoDoMotor> {
    const ex = em.execucao;
    const { chave, fluxo } = fluxoDoPedido(em.pedido.pedido, ex.rotina);
    const semFalha = !!ex.de;
    const etapas: EtapaEmCurso[] = fluxo.etapas.map((e) => ({ ...e, deps: [...e.deps], log: [...e.log], estado: "fila", t: 0, vistas: 0 }));
    const feito = (id: string) => etapas.find((e) => e.id === id)?.estado === "feito";
    const abriu = (e: EtapaEmCurso): EventoDoMotor => ({ tipo: "etapa_abriu", etapa: { id: e.id, nome: e.nome, deps: e.deps, ...(e.aprova ? { aprova: e.aprova } : {}) } });
    const linha = (e: EtapaEmCurso, l: string): EventoDoMotor => ({ tipo: "etapa_linha", etapa: e.id, linha: l });
    let usoAntes = -1;

    yield {
      tipo: "inicio",
      sessao: `simulado-${ex.id}`,
      etapas: etapas.map((e) => ({ id: e.id, nome: e.nome, deps: e.deps, dur: e.dur, ...(e.aprova ? { aprova: e.aprova } : {}) })),
    };

    for (;;) {
      for (const e of etapas) {
        if (e.estado === "fila" && e.deps.every(feito)) {
          // a pergunta do Claude (§6.7): no chat, ou em Aprovações numa rotina
          const pergunta = e.id === "pergunta" ? PERGUNTAS[chave] : undefined;
          if (pergunta) {
            e.estado = "rodando";
            yield abriu(e);
            for (const l of e.log) yield linha(e, l);
            const resposta = await servicos.perguntar(pergunta, sinal);
            yield linha(e, `resposta: ${resumoDaResposta(resposta)}`);
            e.estado = "feito";
            e.t = e.dur;
            yield { tipo: "etapa_fechou", etapa: e.id, estado: "feito" };
            continue;
          }
          if (e.aprova) {
            const ferramenta = FERRAMENTAS[chave] ?? FERRAMENTA_PADRAO;
            const entrada: Record<string, unknown> = { acao: e.aprova, ...(RASCUNHOS[chave] ?? { texto: e.aprova }) };
            const { veredito, motivo } = decidirCom(em.pedido.origem, ferramenta, em.colunas, entrada, { raizDoCofre: this.ctx.config.pastaDoCofre });
            e.estado = "rodando";
            yield abriu(e);
            if (veredito === "liberar") {
              // Aprovações é só para o que uma ROTINA (ou tarefa delegada) parou; num pedido seu, o pedido já é o ok
              for (const l of e.log) yield linha(e, l);
              yield linha(e, "o seu pedido já é o ok: seguiu sem passar por Aprovações");
              e.estado = "feito";
              e.t = e.dur;
              yield { tipo: "etapa_fechou", etapa: e.id, estado: "feito" };
              continue;
            }
            if (veredito === "negar") {
              yield linha(e, `bloqueado: ${ferramenta}${motivo ? ` (${motivo})` : ""}`);
              e.estado = "erro";
              yield { tipo: "etapa_fechou", etapa: e.id, estado: "erro" };
              yield* this.falhar(ex, `Bloqueado pelas permissões: ${e.aprova}.`);
              return;
            }
            for (const l of e.log) yield linha(e, l);
            // a rotina para: o resultado já está pronto e vira entrega antes do aviso "Falta o seu ok"
            yield* this.publicar(ex);
            const d = await servicos.pedirAprovacao(ferramenta, entrada, sinal);
            if (!d.aprovado) return; // recusado: a ponte encerra como cancelado; as etapas seguintes nunca rodam
            e.estado = "feito";
            e.t = e.dur;
            continue;
          }
          e.estado = "rodando";
          yield abriu(e);
        }
        if (e.estado === "rodando") {
          e.t += 1;
          const n = Math.min(e.log.length, Math.ceil((e.t / Math.max(e.dur, 1)) * e.log.length));
          for (; e.vistas < n; e.vistas++) yield linha(e, e.log[e.vistas]!);
          if (e.t >= e.dur) {
            if (e.falha && !semFalha) {
              e.estado = "erro";
              yield { tipo: "etapa_fechou", etapa: e.id, estado: "erro" };
              yield this.uso(etapas, fluxo.custo);
              yield* this.falhar(ex, e.log.find((l) => /erro/i.test(l)) ?? `A etapa "${e.nome}" falhou.`);
              return;
            }
            e.estado = "feito";
            yield { tipo: "etapa_fechou", etapa: e.id, estado: "feito" };
            if (e.id === "escreve") for (const l of e.log) if (l.startsWith("+ ")) yield { tipo: "arquivo", caminho: l.slice(2), op: "criou" };
          }
        }
      }
      const uso = this.uso(etapas, fluxo.custo);
      if (uso.tipo === "uso" && uso.custo !== usoAntes) {
        usoAntes = uso.custo;
        yield uso;
      }
      if (etapas.every((e) => e.estado === "feito")) {
        const resumo = yield* this.publicar(ex);
        yield { tipo: "fim", ok: true, subtipo: "success", texto: resumo ?? "", custo: uso.tipo === "uso" ? uso.custo : 0, sessao: `simulado-${ex.id}` };
        return;
      }
      await dormir(this.tique, sinal);
    }
  }

  /** O uso cresce na proporção do que já andou (`custoAlvo × andado / total`), como em `passo()`. */
  private uso(etapas: EtapaEmCurso[], custoAlvo: number): EventoDoMotor {
    const total = etapas.reduce((s, e) => s + e.dur, 0) || 1;
    const andou = etapas.reduce((s, e) => s + Math.min(e.t, e.dur), 0);
    return { tipo: "uso", custo: +((custoAlvo * andou) / total).toFixed(3), tokens: Math.round((andou / total) * custoAlvo * 200000) };
  }

  private get entregas(): ServicoEntregas | undefined {
    return this.ctx.servicos.get("entregas") as ServicoEntregas | undefined;
  }

  /** `publicar(run)`: escreve a entrega uma vez por execução. Devolve o resumo. */
  private async *publicar(ex: Execucao): AsyncGenerator<EventoDoMotor, string | undefined> {
    const svc = this.entregas;
    if (ex.entrega || !svc || ehManutencao(ex.fluxo)) return undefined; // manutenção não vira entrega
    const en = entregaDe({ titulo: ex.titulo, fluxo: ex.fluxo, estado: ex.estado, inicio: ex.inicio, decisao: ex.decisao, etapas: ex.etapas });
    const { id } = await svc.criar({ execucao: ex.id, tipo: en.tipo, titulo: en.titulo, resumo: en.resumo, md: en.md, onde: en.onde, ...(en.artefato ? { artefato: en.artefato } : {}) });
    yield { tipo: "entrega", entrega: id };
    return en.resumo;
  }

  /** A falha também é um resultado: a entrega de problema (`entregaDe` com estado erro) e o `fim` sem sucesso. */
  private async *falhar(ex: Execucao, motivo: string): AsyncGenerator<EventoDoMotor, void> {
    yield { tipo: "erro", mensagem: motivo };
    const svc = this.entregas;
    if (svc && !ehManutencao(ex.fluxo)) {
      const en = entregaDe({ titulo: ex.titulo, fluxo: ex.fluxo, estado: "erro", inicio: ex.inicio, decisao: ex.decisao, etapas: ex.etapas });
      const { id } = await svc.criar({ execucao: ex.id, tipo: en.tipo, titulo: en.titulo, resumo: en.resumo, md: en.md, onde: en.onde });
      yield { tipo: "entrega", entrega: id };
    }
    yield { tipo: "fim", ok: false, subtipo: "error_during_execution", texto: motivo, sessao: `simulado-${ex.id}` };
  }
}

function resumoDaResposta(r: unknown): string {
  if (typeof r === "string") return r;
  if (r && typeof r === "object") {
    const respostas = (r as { answers?: Record<string, unknown> }).answers ?? (r as Record<string, unknown>);
    const vals = Object.values(respostas).filter((v) => typeof v === "string");
    if (vals.length) return vals.join(" · ");
  }
  return JSON.stringify(r);
}
