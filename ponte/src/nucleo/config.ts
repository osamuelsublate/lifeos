import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** O único endereço em que a ponte escuta. Nunca `localhost`, nunca `0.0.0.0`. */
export const HOST = "127.0.0.1";

export type Motor = "claude" | "simulado";

export interface Config {
  porta: number;
  portaArtefatos: number;
  /** A pasta do cofre (conteúdo, fonte da verdade). */
  pastaDoCofre: string;
  /** Estado operacional (SQLite). Fora do cofre. */
  pastaDeDados: string;
  /** Token e segredos. Fora do cofre, permissão 600. */
  pastaDeConfig: string;
  /** A pasta do front servida pela ponte. */
  pastaDoFront: string;
  motor: Motor;
  fuso: string;
}

const raizDoRepo = resolve(fileURLToPath(new URL("../../../", import.meta.url)));

function expandir(p: string): string {
  return p.startsWith("~/") || p === "~" ? join(homedir(), p.slice(1)) : resolve(p);
}

function inteiro(valor: string | undefined, padrao: number): number {
  if (valor === undefined || valor === "") return padrao;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`Porta inválida: ${valor}`);
  return n;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const motor = (env.LIFEOS_MOTOR ?? "claude") as Motor;
  if (motor !== "claude" && motor !== "simulado") throw new Error(`LIFEOS_MOTOR inválido: ${motor}`);
  return {
    porta: inteiro(env.LIFEOS_PORTA, 7730),
    portaArtefatos: inteiro(env.LIFEOS_PORTA_ARTEFATOS, 7731),
    pastaDoCofre: expandir(env.LIFEOS_COFRE ?? "~/lifeos"),
    pastaDeDados: expandir(env.LIFEOS_DADOS ?? "~/.local/share/lifeos"),
    pastaDeConfig: expandir(env.LIFEOS_CONFIG ?? "~/.config/lifeos"),
    pastaDoFront: expandir(env.LIFEOS_FRONT ?? join(raizDoRepo, "front")),
    motor,
    fuso: env.LIFEOS_FUSO ?? "America/Sao_Paulo",
  };
}

/** A origem do app: a única aceita em `Origin` e a base de qualquer link. */
export const origemDoApp = (c: Pick<Config, "porta">) => `http://${HOST}:${c.porta}`;
export const origemDosArtefatos = (c: Pick<Config, "portaArtefatos">) => `http://${HOST}:${c.portaArtefatos}`;
