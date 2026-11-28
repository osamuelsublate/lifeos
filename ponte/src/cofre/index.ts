import { existsSync } from "node:fs";
import type { ServicoIndice } from "../contrato/servicos.ts";
import type { Config } from "../nucleo/config.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { CofreDoDisco } from "./cofre.ts";
import { GitDoCofre } from "./git.ts";
import { Observador } from "./observador.ts";

/**
 * Monta os serviços da frente cofre num contexto, uma vez só: `ctx.servicos.get("cofre")` e `get("git")`, mais o
 * observador. Os arquivos de `api/` chamam `prepararCofre(ctx)`; quem chegar primeiro cria.
 */

export interface Registro {
  log?: { warn: (o: unknown, m?: string) => void; error: (o: unknown, m?: string) => void };
}

interface Montado {
  cofre: CofreDoDisco;
  git: GitDoCofre;
  observador: Observador | null;
  log?: Registro["log"];
}

const montados = new WeakMap<Contexto, Montado>();

/** Há um cofre escolhido (pela variável ou pela instalação)? O padrão `~/lifeos` sem instalação não conta. */
export const cofreConfigurado = (c: Config) => (c.origemDoCofre ?? "variavel") !== "padrao";

export function prepararCofre(ctx: Contexto, op: Registro = {}): Montado {
  const ja = montados.get(ctx);
  if (ja) return ja;
  const git = new GitDoCofre({
    raiz: () => ctx.config.pastaDoCofre,
    aoCommitar: (c) => ctx.eventos.mudou({ recurso: "historico", id: c.hash, op: "criou", dado: c }),
    aoFalhar: (e) => op.log?.error({ err: e }, "commit do cofre falhou"),
  });
  const cofre = new CofreDoDisco({
    raiz: () => ctx.config.pastaDoCofre,
    eventos: ctx.eventos,
    git,
    indice: () => ctx.servicos.get("indice") as ServicoIndice | undefined,
  });
  const m: Montado = { cofre, git, observador: null, log: op.log };
  montados.set(ctx, m);
  ctx.servicos.set("cofre", cofre);
  ctx.servicos.set("git", git);
  ctx.aoFechar.push(async () => {
    m.observador?.fechar();
    m.observador = null;
    await git.fechar();
  });
  iniciarObservador(ctx);
  return m;
}

/** (Re)começa a vigiar a pasta do cofre (depois da instalação, a pasta pode ter mudado). */
export function iniciarObservador(ctx: Contexto): Observador | null {
  const m = montados.get(ctx);
  if (!m) return null;
  m.observador?.fechar();
  m.observador = null;
  if (process.env.LIFEOS_OBSERVAR === "0") return null;
  if (!cofreConfigurado(ctx.config) || !existsSync(ctx.config.pastaDoCofre)) return null;
  const espera = Number(process.env.LIFEOS_OBSERVADOR_ESPERA_MS);
  m.observador = new Observador({
    raiz: ctx.config.pastaDoCofre,
    esperaMs: Number.isFinite(espera) && espera >= 0 ? espera : 150,
    foiProprio: (c, mtime) => m.cofre.foiProprio(c, mtime),
    aoFalhar: (e) => m.log?.warn({ err: e }, "observador do cofre"),
    aoMudar: async (mudancas) => {
      const indice = ctx.servicos.get("indice") as ServicoIndice | undefined;
      for (const x of mudancas) {
        m.cofre.invalidar(x.caminho);
        ctx.eventos.mudou({ recurso: "nota", id: x.caminho, op: x.op, dado: { deFora: true } });
        if (indice && /\.md$/i.test(x.caminho)) {
          try {
            await (x.op === "removeu" ? indice.remover(x.caminho) : indice.atualizar(x.caminho));
          } catch (e) {
            m.log?.warn({ err: e, caminho: x.caminho }, "índice não atualizou");
          }
        }
      }
    },
  });
  return m.observador;
}

export function observadorDe(ctx: Contexto): Observador | null {
  return montados.get(ctx)?.observador ?? null;
}
