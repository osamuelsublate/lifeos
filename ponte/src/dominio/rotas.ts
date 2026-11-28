import type { FastifyInstance } from "fastify";
import { registrarFatia, type FatiaDoEstado } from "../api/estado.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";
import { invalido } from "./comum.ts";

/** Uma fatia de `GET /api/estado` que nunca derruba o estado inteiro: se falhar (cofre fora do ar), vem vazia. */
export function fatia(app: FastifyInstance, ctx: Contexto, recurso: string, f: FatiaDoEstado, vazio: unknown) {
  registrarFatia(ctx, recurso, async (c) => {
    try {
      return await f(c);
    } catch (e) {
      // o erro esperado (cofre ainda não registrado) vai sem a pilha
      if (e instanceof ErroDaPonte) app.log.warn({ recurso, motivo: e.message }, "fatia do estado vazia");
      else app.log.warn({ err: e, recurso }, "fatia do estado falhou");
      return vazio;
    }
  });
}

export type Consulta = Record<string, string | undefined>;
export const consulta = (q: unknown) => (q ?? {}) as Consulta;

export function booleano(v: string | undefined, nome: string): boolean | undefined {
  if (v === undefined || v === "") return undefined;
  if (v === "1" || v === "true" || v === "sim") return true;
  if (v === "0" || v === "false" || v === "nao" || v === "não") return false;
  throw invalido(`${nome} é verdadeiro ou falso.`);
}
