import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { lerDominioDoTunel } from "../config/secoes.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { SLUG_DO_APP } from "./contrato.ts";
import { TunelUnico, type OpcoesDoTunel } from "./tunel.ts";

/**
 * A internet dos apps (docs/reestruturacao/spec.md §4.4, onda 3.3).
 *
 * - O túnel único (`TunelUnico`, um ngrok só para o portão, a 7731) mora em `ctx.servicos.get("tunel")` e é dividido
 *   pelos apps plugin e pelos apps de projeto antigos: `tunelUnicoDe(ctx)` acha ou cria. O domínio fixo vem de
 *   Configurações › Servidor local (`tunelDominio` no `config.json` da ponte).
 * - Quais apps plugin a pessoa pôs na internet fica em `<pastaDeDados>/apps/internet.json` (`{ versao: 1, ligados }`):
 *   a ponte que escuta liga o túnel de novo para eles ao subir (uma automação não para porque o LifeOS reiniciou).
 * - Pela internet, só passam as `rotas.publicas` do contrato (`ehRotaPublica`): o caminho igual à rota ou embaixo
 *   dela, sem `.`/`..`, barra codificada ou contrabarra (um caminho que o servidor do app pudesse ler de outro jeito).
 */

export const ARQUIVO_DA_INTERNET = "internet.json";

export interface MarcasDaInternet {
  versao: 1;
  ligados: string[];
}

/** O túnel único da ponte (cria na primeira vez; `opcoes` só valem nessa hora: os testes passam o ngrok de mentira). */
export function tunelUnicoDe(ctx: Contexto, opcoes: Partial<OpcoesDoTunel> = {}): TunelUnico {
  const ja = ctx.servicos?.get("tunel") as TunelUnico | undefined;
  if (ja) return ja;
  const t = new TunelUnico({ porta: () => ctx.config.portaArtefatos, dominio: () => lerDominioDoTunel(ctx), ...opcoes });
  ctx.servicos?.set("tunel", t);
  return t;
}

/**
 * O caminho (depois de `/apps/<slug>/`, sem a consulta, como chegou) é uma das rotas públicas? `api/publica` vale para
 * `api/publica` e `api/publica/…`; nunca para `api/publicada`.
 */
export function ehRotaPublica(caminho: string, publicas: readonly string[]): boolean {
  if (!caminho || !publicas.length) return false;
  let c: string;
  try {
    c = decodeURIComponent(caminho);
  } catch {
    return false;
  }
  // a barra codificada (%2F), a contrabarra e os segmentos . e .. ficam de fora: o app poderia ler outro caminho
  if (/%2f|%5c/i.test(caminho) || c.includes("\\") || c.includes("\0")) return false;
  const partes = c.split("/");
  if (partes.some((p) => p === "." || p === "..")) return false;
  const limpo = c.replace(/\/+$/, "");
  return publicas.some((r) => {
    const rota = r.replace(/^\/+|\/+$/g, "");
    return !!rota && (limpo === rota || limpo.startsWith(`${rota}/`));
  });
}

/** Lê as marcas; arquivo ausente ou quebrado = nenhum app na internet. */
export function lerMarcasDaInternet(arquivo: string): MarcasDaInternet {
  try {
    const x = JSON.parse(readFileSync(arquivo, "utf8")) as Partial<MarcasDaInternet>;
    return { versao: 1, ligados: [...new Set((Array.isArray(x.ligados) ? x.ligados : []).filter((s): s is string => typeof s === "string" && SLUG_DO_APP.test(s)))].sort() };
  } catch {
    return { versao: 1, ligados: [] };
  }
}

/** Grava as marcas por cima, de uma vez (temporário e `rename`). */
export function gravarMarcasDaInternet(arquivo: string, ligados: Iterable<string>) {
  mkdirSync(dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ versao: 1, ligados: [...new Set(ligados)].sort() }, null, 2) + "\n");
  renameSync(tmp, arquivo);
}

export const arquivoDaInternet = (pastaDeDados: string) => join(pastaDeDados, "apps", ARQUIVO_DA_INTERNET);
