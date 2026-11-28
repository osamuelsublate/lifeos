import { join } from "node:path";
import { abrirBanco } from "../db/index.ts";
import type { Config } from "../nucleo/config.ts";
import { IndiceDoCofre } from "./servico.ts";

/** `lifeos reindexar`: refaz o índice do zero a partir dos arquivos do cofre (o índice é cache, prompt §3.3). */
export async function reindexarPelaLinhaDeComando(config: Config): Promise<number> {
  const db = abrirBanco(join(config.pastaDeDados, "lifeos.db"));
  try {
    const { notas, ms } = await new IndiceDoCofre(db, config.pastaDoCofre, () => config.fuso).reindexar();
    console.log(`Índice refeito: ${notas} ${notas === 1 ? "nota" : "notas"} de ${config.pastaDoCofre} em ${ms} ms.`);
    return 0;
  } catch (e) {
    console.error(`Não consegui refazer o índice: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  } finally {
    db.close();
  }
}
