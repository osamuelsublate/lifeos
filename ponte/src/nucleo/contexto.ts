import type { FastifyInstance } from "fastify";
import type { Banco } from "../db/index.ts";
import type { Config } from "./config.ts";
import type { Barramento } from "./eventos.ts";

/**
 * O que toda rota recebe. Fica pequeno de propósito: os módulos (cofre, execuções, agendador…) são importados
 * direto por quem precisa, e se registram aqui só pelo `servicos` quando outro módulo precisa achá-los sem import
 * circular.
 */
export interface Contexto {
  config: Config;
  db: Banco;
  eventos: Barramento;
  token: string;
  versao: string;
  iniciadoEm: Date;
  /** Registro de serviços entre módulos: `ctx.servicos.get("execucoes")`. */
  servicos: Map<string, unknown>;
  /** Funções chamadas ao fechar a ponte (agendador, observador, SSE). */
  aoFechar: Array<() => void | Promise<void>>;
}

/**
 * Um arquivo de `api/` exporta `default` uma função destas. O carregador registra cada arquivo sozinho, então uma
 * frente nova só cria o próprio arquivo e não mexe no servidor.
 */
export type ModuloDeRotas = (app: FastifyInstance, ctx: Contexto) => void | Promise<void>;
