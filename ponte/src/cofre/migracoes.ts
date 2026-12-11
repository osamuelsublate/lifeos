import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Contexto } from "../nucleo/contexto.ts";
import { VOCE, cofreDe, emFila } from "../dominio/comum.ts";
import { cofreConfigurado } from "./index.ts";

/**
 * As migrações do cofre que a ponte faz ao subir: mudanças de regra do LifeOS que precisam chegar a um cofre que já
 * existe (o `cofre-modelo/` só vale para os cofres novos). Cada uma é pequena, mexe só no que é dela e não faz nada
 * na segunda vez.
 *
 * 11/12/2026, apps de projeto (docs/apps-projeto.md): o terminal é livre num pedido da pessoa. Um `deny` do
 * `.claude/settings.json` ganha do gancho da ponte, então `"Bash"` (só essa entrada exata) sai do `permissions.deny`;
 * e `blockReadsOutsideWorkingDirectories`/`blockWritesOutsideWorkingDirectories` (`true` em qualquer fonte vence,
 * settings-reference.md) saem do `permissions` do cofre: a ponte passa os dois por execução, `true` em toda execução
 * que não é um pedido da pessoa. O resto do arquivo fica como está.
 */

export const SETTINGS_DO_COFRE = ".claude/settings.json";
const CHAVES_DE_BLOQUEIO = ["blockReadsOutsideWorkingDirectories", "blockWritesOutsideWorkingDirectories"] as const;

/** O settings migrado, ou `null` se não há nada a mudar (ou o texto não dá para ler: aí a ponte não mexe). */
export function migrarTextoDoSettings(texto: string): string | null {
  let v: unknown;
  try {
    v = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const s = v as Record<string, unknown>;
  const p = s.permissions;
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const permissoes = { ...(p as Record<string, unknown>) };
  let mudou = false;
  if (Array.isArray(permissoes.deny) && permissoes.deny.includes("Bash")) {
    permissoes.deny = permissoes.deny.filter((r) => r !== "Bash");
    mudou = true;
  }
  for (const k of CHAVES_DE_BLOQUEIO) {
    if (permissoes[k] === true) {
      delete permissoes[k];
      mudou = true;
    }
  }
  return mudou ? JSON.stringify({ ...s, permissions: permissoes }, null, 2) + "\n" : null;
}

/** Roda as migrações no cofre configurado. Devolve o que mudou (para o registro). */
export async function migrarCofre(ctx: Contexto): Promise<string[]> {
  if (!cofreConfigurado(ctx.config)) return [];
  const arq = join(ctx.config.pastaDoCofre, SETTINGS_DO_COFRE);
  if (!existsSync(arq)) return [];
  // na mesma fila da tela de Permissões (config/permissoes.ts): uma gravação por vez
  return emFila("settings-do-cofre", async () => {
    const novo = migrarTextoDoSettings(readFileSync(arq, "utf8"));
    if (novo === null) return [];
    await cofreDe(ctx).gravarTexto(SETTINGS_DO_COFRE, novo, VOCE);
    return [SETTINGS_DO_COFRE];
  });
}
