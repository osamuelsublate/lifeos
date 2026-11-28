import { z } from "zod";
import type { Autor } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { VOCE, cofreDe, emFila, emitir, invalido, lerTextoSeExiste } from "./comum.ts";

/**
 * Preferências de interface (prompt §3.3): o front guarda no `localStorage` e copia aqui, em `.lifeos/preferencias.json`,
 * para a mesma tela aparecer em outro navegador. Cada chave é de quem a usa (`lifeos-inicio-v2`, apps fixados,
 * favoritos…): o `PUT` faz merge raso, chave por chave, e `null` tira a chave.
 */
export const ARQUIVO = ".lifeos/preferencias.json";

const Corpo = z.record(z.string().min(1).max(200), z.unknown());

export function criarServicoPreferencias(ctx: Contexto) {
  async function ler(): Promise<Record<string, unknown>> {
    const t = await lerTextoSeExiste(cofreDe(ctx), ARQUIVO);
    if (!t?.trim()) return {};
    try {
      const v = JSON.parse(t) as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  return {
    ler,
    gravar(campos: unknown, autor: Autor = VOCE) {
      if (!campos || typeof campos !== "object" || Array.isArray(campos)) throw invalido("Mande um objeto com as chaves a gravar.");
      const novas = Corpo.parse(campos);
      return emFila("preferencias", async () => {
        const atual = await ler();
        for (const [k, v] of Object.entries(novas)) {
          if (v === null) delete atual[k];
          else atual[k] = v;
        }
        await cofreDe(ctx).gravarTexto(ARQUIVO, JSON.stringify(atual, null, 2) + "\n", autor);
        emitir(ctx, "preferencias", "mudou", undefined, atual);
        return atual;
      });
    },
  };
}
