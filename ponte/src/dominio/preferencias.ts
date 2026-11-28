import { z } from "zod";
import type { Autor } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { VOCE, cofreDe, conflito, emFila, emitir, invalido, lerTextoSeExiste } from "./comum.ts";

/**
 * Preferências de interface (prompt §3.3): o front guarda no `localStorage` e copia aqui, em `.lifeos/preferencias.json`,
 * para a mesma tela aparecer em outro navegador. Cada chave é de quem a usa (`lifeos-inicio-v2`, apps fixados,
 * favoritos…): o `PUT` faz merge raso, chave por chave, e `null` tira a chave.
 */
export const ARQUIVO = ".lifeos/preferencias.json";

const Corpo = z.record(z.string().min(1).max(200), z.unknown());

export function criarServicoPreferencias(ctx: Contexto) {
  /** `null` = o arquivo existe e não dá para ler (JSON quebrado, ou não é um objeto). */
  async function lerOuNulo(): Promise<Record<string, unknown> | null> {
    const t = await lerTextoSeExiste(cofreDe(ctx), ARQUIVO);
    if (!t?.trim()) return {};
    try {
      const v = JSON.parse(t) as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  /** Para mostrar: um arquivo ilegível vale vazio (a tela usa o `localStorage`). */
  async function ler(): Promise<Record<string, unknown>> {
    return (await lerOuNulo()) ?? {};
  }

  return {
    ler,
    gravar(campos: unknown, autor: Autor = VOCE) {
      if (!campos || typeof campos !== "object" || Array.isArray(campos)) throw invalido("Mande um objeto com as chaves a gravar.");
      const novas = Corpo.parse(campos);
      return emFila("preferencias", async () => {
        const atual = await lerOuNulo();
        // gravar por cima de um arquivo ilegível apagaria todas as preferências: recusa e deixa o arquivo como está
        if (!atual) throw conflito(`Não consegui ler ${ARQUIVO} (o JSON está quebrado). Corrija o arquivo, ou volte a versão pelo histórico: nada foi gravado.`);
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
