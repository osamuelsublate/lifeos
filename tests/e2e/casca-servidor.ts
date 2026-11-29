/**
 * A ponte dos testes de navegador da casca: a ponte de verdade (`criarServidor`), com o motor simulado e um acréscimo
 * só para o teste: um pedido que começa com "escreva devagar" responde com texto aos poucos (eventos `texto`, como o
 * MotorClaude manda) e conta o que recebeu (a sessão, a tela, o contexto, os anexos, o modelo e a origem). O resto
 * vai para o MotorSimulado de sempre.
 *
 * Rodado por `casca-ajuda.ts` com `tsx`, com as variáveis LIFEOS_* de uma ponte isolada.
 */
import type { EventoDoMotor, ExecucaoEmCurso, Motor, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { HOST, lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const config = lerConfig();
const { app, ctx } = await criarServidor({ config });
const simulado = ctx.servicos.get("motor:simulado") as Motor;

const dormir = (ms: number, sinal: AbortSignal) =>
  new Promise<void>((ok, nao) => {
    const t = setTimeout(ok, ms);
    sinal.addEventListener("abort", () => (clearTimeout(t), nao(Object.assign(new Error("cancelada"), { name: "AbortError" }))), { once: true });
  });

const deTeste: Motor = {
  nome: "simulado",
  async *executar(em: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncIterable<EventoDoMotor> {
    const p = em.pedido;
    if (/^demore/i.test(p.pedido.trim())) {
      // um trabalho longo (um minuto), para o teste do Parar
      const etapa = { id: "longa", nome: "Trabalho longo", deps: [] as string[] };
      yield { tipo: "inicio", sessao: `sessao-${em.execucao.id}`, etapas: [etapa] };
      yield { tipo: "etapa_abriu", etapa };
      for (let k = 0; k < 120; k++) {
        await dormir(500, sinal);
        yield { tipo: "texto", delta: "." };
      }
      yield { tipo: "fim", ok: true, subtipo: "success" };
      return;
    }
    if (!/^escreva devagar/i.test(p.pedido.trim())) {
      yield* simulado.executar(em, sinal, servicos);
      return;
    }
    const sessao = p.sessao || `sessao-${em.execucao.id}`;
    const etapa = { id: "resposta", nome: "Escrever a resposta", deps: [] as string[] };
    yield { tipo: "inicio", sessao, etapas: [etapa] };
    yield { tipo: "etapa_abriu", etapa };
    const relato = [
      "Recebi o pedido. ",
      `Sessão recebida: ${p.sessao ?? "nenhuma"}. `,
      `Tela: ${p.tela ?? "nenhuma"}. `,
      `Modelo: ${p.modelo}. Origem: ${p.origem}. `,
      `Contexto: ${p.contexto.join(", ") || "nenhum"}. `,
      `Anexos: ${p.anexos.join(", ") || "nenhum"}. `,
      "**Fim** da resposta <img src=x onerror=window.__xss=1>.",
    ];
    for (const pedaco of relato) {
      await dormir(250, sinal);
      yield { tipo: "texto", delta: pedaco };
    }
    yield { tipo: "etapa_fechou", etapa: "resposta", estado: "feito" };
    yield { tipo: "fim", ok: true, subtipo: "success", sessao, texto: relato.join("") };
  },
};
ctx.servicos.set("motor:simulado", deTeste);

await app.listen({ host: HOST, port: config.porta });
console.log(`pronta em http://${HOST}:${config.porta}`);
const fechar = async () => {
  await app.close();
  process.exit(0);
};
process.on("SIGTERM", fechar);
process.on("SIGINT", fechar);
