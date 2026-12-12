import { readFileSync } from "node:fs";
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
  /**
   * De onde veio a pasta do cofre: `LIFEOS_COFRE` (variavel), `<pastaDeConfig>/config.json` gravado pela instalação
   * (arquivo) ou o padrão `~/lifeos` (padrao, ainda sem instalação). A variável vence o arquivo.
   */
  origemDoCofre?: "variavel" | "arquivo" | "padrao";
  /** Estado operacional (SQLite). Fora do cofre. */
  pastaDeDados: string;
  /** Token e segredos. Fora do cofre, permissão 600. */
  pastaDeConfig: string;
  /** A pasta do front servida pela ponte. */
  pastaDoFront: string;
  /**
   * Onde moram as pastas de código dos apps de projeto (docs/apps-projeto.md): `<pastaDosApps>/<slug>/` é o padrão de
   * `projeto.pasta`. Fora do cofre. `LIFEOS_APPS_PASTA`, padrão `~/lifeos-apps`.
   */
  pastaDosApps: string;
  /** A faixa das portas automáticas dos processos dos apps de projeto (`LIFEOS_APPS_PORTAS`, padrão `7740-7799`). */
  faixaDosApps: [number, number];
  /**
   * Apps plugin (docs/reestruturacao/spec.md §3, §4.1): a faixa das portas que os containers publicam em `127.0.0.1`
   * (`LIFEOS_APPS_PORTAS_INTERNAS`, padrão `7800-7899`, fora da faixa dos apps de projeto). Nunca aparece na tela.
   */
  faixaDosContainers?: [number, number];
  /** O começo do nome do projeto Compose de cada app (`LIFEOS_APPS_PREFIXO`, padrão `lifeos-`; os testes, `lifeos-teste-`). */
  prefixoDosProjetos?: string;
  /** Onde moram os modelos de app (`modelos/` do repo; `LIFEOS_MODELOS`). */
  pastaDosModelos?: string;
  /**
   * A API do LifeOS para os apps (onda 5.3, `apps/api-dos-apps.ts`): a porta em que ela escuta, só no endereço do host
   * na rede do Docker (`LIFEOS_APPS_API_PORTA`, padrão 7732), e esse endereço, se não for o gateway da rede `bridge`
   * (`LIFEOS_APPS_API_HOST`; sem ele, o LifeOS pergunta ao Docker).
   */
  portaDaApiDosApps?: number;
  hostDaApiDosApps?: string | null;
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

/** `7740-7799` → `[7740, 7799]`. */
function faixa(valor: string | undefined, padrao: [number, number], nome = "LIFEOS_APPS_PORTAS"): [number, number] {
  if (valor === undefined || valor.trim() === "") return padrao;
  const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(valor);
  const de = m ? inteiro(m[1], 0) : 0;
  const ate = m ? inteiro(m[2], 0) : 0;
  if (!m || de > ate) throw new Error(`${nome} inválido: ${valor} (use, por exemplo, ${padrao[0]}-${padrao[1]})`);
  return [de, ate];
}

/** `lifeos-` (padrão) ou outro começo que também comece por `lifeos-` (os testes usam `lifeos-teste-`). */
function prefixo(valor: string | undefined): string {
  if (valor === undefined || valor.trim() === "") return "lifeos-";
  const v = valor.trim();
  if (!/^lifeos-(?:[a-z0-9]+-)*$/.test(v)) throw new Error(`LIFEOS_APPS_PREFIXO inválido: ${valor} (use, por exemplo, lifeos- ou lifeos-teste-)`);
  return v;
}

/** O `<pastaDeConfig>/config.json` (instalação e Configurações → Servidor local), ou `{}`. */
function arquivoDeConfig(pastaDeConfig: string): Record<string, unknown> {
  try {
    const c = JSON.parse(readFileSync(join(pastaDeConfig, "config.json"), "utf8")) as unknown;
    return c && typeof c === "object" && !Array.isArray(c) ? (c as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A pasta do cofre escolhida na instalação (`config.json`), se houver. */
export function cofreDoArquivo(pastaDeConfig: string): string | null {
  try {
    const c = JSON.parse(readFileSync(join(pastaDeConfig, "config.json"), "utf8")) as { pastaDoCofre?: unknown };
    return typeof c.pastaDoCofre === "string" && c.pastaDoCofre.trim() ? expandir(c.pastaDoCofre.trim()) : null;
  } catch {
    return null;
  }
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const pastaDeConfig = expandir(env.LIFEOS_CONFIG ?? "~/.config/lifeos");
  const doArquivo = env.LIFEOS_COFRE ? null : cofreDoArquivo(pastaDeConfig);
  // o motor e o fuso escolhidos em Configurações ficam no config.json; a variável vence o arquivo
  const arquivo = arquivoDeConfig(pastaDeConfig);
  const doArquivoOuNada = (k: string) => (typeof arquivo[k] === "string" && (arquivo[k] as string).trim() ? (arquivo[k] as string).trim() : undefined);
  const motor = (env.LIFEOS_MOTOR ?? doArquivoOuNada("motor") ?? "claude") as Motor;
  if (motor !== "claude" && motor !== "simulado") throw new Error(`LIFEOS_MOTOR inválido: ${motor}`);
  const porta = inteiro(env.LIFEOS_PORTA, 7730);
  const portaArtefatos = inteiro(env.LIFEOS_PORTA_ARTEFATOS, 7731);
  conferirPortaDoPortao(porta, portaArtefatos);
  return {
    porta,
    portaArtefatos,
    pastaDoCofre: env.LIFEOS_COFRE ? expandir(env.LIFEOS_COFRE) : (doArquivo ?? expandir("~/lifeos")),
    origemDoCofre: env.LIFEOS_COFRE ? "variavel" : doArquivo ? "arquivo" : "padrao",
    pastaDeDados: expandir(env.LIFEOS_DADOS ?? "~/.local/share/lifeos"),
    pastaDeConfig,
    pastaDoFront: expandir(env.LIFEOS_FRONT ?? join(raizDoRepo, "front")),
    pastaDosApps: expandir(env.LIFEOS_APPS_PASTA ?? "~/lifeos-apps"),
    faixaDosApps: faixa(env.LIFEOS_APPS_PORTAS, [7740, 7799]),
    faixaDosContainers: faixa(env.LIFEOS_APPS_PORTAS_INTERNAS, [7800, 7899], "LIFEOS_APPS_PORTAS_INTERNAS"),
    prefixoDosProjetos: prefixo(env.LIFEOS_APPS_PREFIXO),
    pastaDosModelos: expandir(env.LIFEOS_MODELOS ?? join(raizDoRepo, "modelos")),
    portaDaApiDosApps: inteiro(env.LIFEOS_APPS_API_PORTA, 7732),
    hostDaApiDosApps: env.LIFEOS_APPS_API_HOST?.trim() || null,
    motor,
    fuso: env.LIFEOS_FUSO ?? doArquivoOuNada("fuso") ?? "America/Sao_Paulo",
  };
}

/**
 * O portão dos apps (e os artefatos) nunca fica na origem do LifeOS (7730, onde o `index.html` tem o token e a API
 * inteira responde): a mesma porta para os dois é recusada logo na configuração (docs/reestruturacao/spec.md §10).
 */
export function conferirPortaDoPortao(porta: number, portaArtefatos: number) {
  if (porta === portaArtefatos)
    throw new Error(
      `LIFEOS_PORTA_ARTEFATOS (${portaArtefatos}) não pode ser a porta do LifeOS (LIFEOS_PORTA, ${porta}): o portão dos apps e os artefatos ficam numa origem separada, sem o token. Use outra porta (o padrão é 7731).`,
    );
}

/** A origem do app: a única aceita em `Origin` e a base de qualquer link. */
export const origemDoApp = (c: Pick<Config, "porta">) => `http://${HOST}:${c.porta}`;
export const origemDosArtefatos = (c: Pick<Config, "portaArtefatos">) => `http://${HOST}:${c.portaArtefatos}`;
