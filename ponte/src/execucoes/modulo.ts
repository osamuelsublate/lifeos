import type { FastifyInstance } from "fastify";
import { registrarFatia } from "../api/estado.ts";
import { MotorSimulado } from "../motor/simulado.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { Aprovacoes } from "./aprovacoes.ts";
import { Entregas } from "./entregas.ts";
import { Execucoes } from "./execucoes.ts";
import { Notificacoes } from "./notificacoes.ts";

export interface ModuloDeExecucoes {
  execucoes: Execucoes;
  aprovacoes: Aprovacoes;
  entregas: Entregas;
  notificacoes: Notificacoes;
}

const CHAVE = "_modulo:execucoes";

/**
 * Monta os quatro serviços da frente uma vez só (os quatro arquivos de `api/` chamam isto, em qualquer ordem) e os
 * registra em `ctx.servicos`: `execucoes`, `aprovacoes`, `entregas`, `notificacoes`, mais o `motor:simulado`.
 * O `motor:claude` é da outra frente: ele se registra sozinho, e a fila só liga no `onReady`, depois de todos.
 */
export function moduloDeExecucoes(app: FastifyInstance, ctx: Contexto): ModuloDeExecucoes {
  const ja = ctx.servicos.get(CHAVE) as ModuloDeExecucoes | undefined;
  if (ja) return ja;

  const execucoes = new Execucoes(ctx);
  const notificacoes = new Notificacoes(ctx);
  const entregas = new Entregas(ctx, execucoes);
  const aprovacoes = new Aprovacoes(ctx, execucoes, entregas, notificacoes);
  execucoes.aprovacoes = aprovacoes;
  execucoes.entregas = entregas;
  execucoes.notificacoes = notificacoes;
  const m: ModuloDeExecucoes = { execucoes, aprovacoes, entregas, notificacoes };

  ctx.servicos.set(CHAVE, m);
  ctx.servicos.set("execucoes", execucoes);
  ctx.servicos.set("aprovacoes", aprovacoes);
  ctx.servicos.set("entregas", entregas);
  ctx.servicos.set("notificacoes", notificacoes);
  if (!ctx.servicos.has("motor:simulado")) ctx.servicos.set("motor:simulado", new MotorSimulado(ctx));

  // as fatias de GET /api/estado, na forma da loja
  registrarFatia(ctx, "execucoes", () => execucoes.listar({ limite: 100 }).map((ex) => execucoes.paraLoja(ex)));
  registrarFatia(ctx, "entregas", () => entregas.listar({ limite: 200 }));
  registrarFatia(ctx, "aprovacoes", () => [...aprovacoes.listar({ estado: "pendente" }), ...aprovacoes.listar({ estado: "resolvidas", limite: 50 })]);
  registrarFatia(ctx, "notificacoes", () => notificacoes.listar({ limite: 50 }));

  // a espera sobrevive à tela, não ao processo: o que estava rodando ou aguardando vira "interrompida"
  execucoes.recuperar();
  app.addHook("onReady", async () => execucoes.ligar());
  ctx.aoFechar.push(() => execucoes.fechar());
  return m;
}
