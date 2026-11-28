/**
 * A ponte dos testes de navegador da frente e-mail: a ponte de verdade (`criarServidor`), com o motor simulado e, se
 * `LIFEOS_EMAIL_GMAIL=1`, um Gmail de mentira:
 *
 * - `conectores:descobertos` passa a ter as ferramentas do conector do Gmail (como o `system/init` do Claude mandaria);
 * - o lote `/aplicar-acoes` confirma cada ação com o resultado da fila (`acao_resultado`), como o Claude faria. O
 *   arquivo de controle (`LIFEOS_EMAIL_CONTROLE`, JSON `{ falhar: ["email.arquivar"], atraso: 1500 }`) diz quais
 *   operações falham e quanto o "Gmail" demora; é lido a cada lote.
 *
 * O resto vai para o MotorSimulado de sempre. Rodado por `email-ajuda.ts` com `tsx`, com as variáveis de uma ponte isolada.
 */
import { readFileSync } from "node:fs";
import type { EventoDoMotor, ExecucaoEmCurso, Motor, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { ABRE, FECHA } from "../../ponte/src/integracoes/acoes.ts";
import type { Integracoes } from "../../ponte/src/integracoes/index.ts";
import { HOST, lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const GMAIL = [
  "mcp__claude_ai_Gmail__search_threads",
  "mcp__claude_ai_Gmail__get_thread",
  "mcp__claude_ai_Gmail__list_labels",
  "mcp__claude_ai_Gmail__list_drafts",
  "mcp__claude_ai_Gmail__create_draft",
  "mcp__claude_ai_Gmail__modify_thread_labels",
  "mcp__claude_ai_Gmail__send_message",
];

const config = lerConfig();
const { app, ctx } = await criarServidor({ config });
const simulado = ctx.servicos.get("motor:simulado") as Motor;
const comGmail = process.env.LIFEOS_EMAIL_GMAIL === "1";

if (comGmail) ctx.servicos.set("conectores:descobertos", { ferramentas: () => GMAIL, atualizadoEm: Date.now() });

function controle(): { falhar: string[]; atraso: number } {
  try {
    const c = JSON.parse(readFileSync(process.env.LIFEOS_EMAIL_CONTROLE ?? "", "utf8")) as { falhar?: string[]; atraso?: number };
    return { falhar: c.falhar ?? [], atraso: c.atraso ?? 0 };
  } catch {
    return { falhar: [], atraso: 0 };
  }
}

const dormir = (ms: number, sinal: AbortSignal) =>
  new Promise<void>((ok, nao) => {
    const t = setTimeout(ok, ms);
    sinal.addEventListener("abort", () => (clearTimeout(t), nao(Object.assign(new Error("cancelada"), { name: "AbortError" }))), { once: true });
  });

const deTeste: Motor = {
  nome: "simulado",
  async *executar(em: ExecucaoEmCurso, sinal: AbortSignal, servicos: ServicosDoMotor): AsyncIterable<EventoDoMotor> {
    const p = em.pedido.pedido.trim();
    if (!comGmail || !(p.startsWith("/aplicar-acoes") || p.startsWith("/espelhar-email"))) {
      yield* simulado.executar(em, sinal, servicos);
      return;
    }
    const sessao = `sessao-${em.execucao.id}`;
    yield { tipo: "inicio", sessao, etapas: [{ id: "gmail", nome: "Gmail", deps: [] }] };
    if (p.startsWith("/aplicar-acoes")) {
      const { falhar, atraso } = controle();
      await dormir(atraso, sinal);
      const json = p.slice(p.indexOf(ABRE) + ABRE.length, p.indexOf(FECHA));
      const acoes = JSON.parse(json) as Array<{ id: string; op: string }>;
      const it = ctx.servicos.get("integracoes") as Integracoes;
      for (const a of acoes) {
        const ok = !falhar.includes(a.op);
        it.acoes.resultado({ id: a.id, ok, ...(ok ? {} : { erro: "o Gmail recusou (teste)" }) }, em.execucao.id);
      }
    }
    yield { tipo: "etapa_fechou", etapa: "gmail", estado: "feito" };
    yield { tipo: "fim", ok: true, subtipo: "success", sessao, texto: "Pronto." };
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
