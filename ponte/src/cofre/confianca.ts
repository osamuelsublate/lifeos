import { existsSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/**
 * A pasta do cofre como "confiável" no Claude Code (o aviso "Do you trust the files in this folder?" que o `claude`
 * mostra na primeira vez numa pasta). Sem isso, o Claude Code de cada execução ignora as `permissions.allow` do
 * `.claude/settings.json` do cofre e avisa em toda execução (achado no uso real, 29/11/2026). Quem escolheu a pasta no
 * assistente da primeira vez foi a pessoa: o LifeOS grava o mesmo aceite, em `projects["<pasta>"].hasTrustDialogAccepted`
 * do `.claude.json` (o de `CLAUDE_CONFIG_DIR`, ou `~/.claude.json`), sem mexer em mais nada do arquivo.
 *
 * Nos testes (vitest) e com `LIFEOS_MOTOR=simulado`, só com `LIFEOS_CLAUDE_JSON` apontando para um arquivo: nunca no
 * arquivo de verdade.
 */

const PADRAO_DO_PROJETO = {
  allowedTools: [],
  mcpContextUris: [],
  mcpServers: {},
  enabledMcpjsonServers: [],
  disabledMcpjsonServers: [],
  hasTrustDialogAccepted: false,
  hasClaudeMdExternalIncludesApproved: false,
  hasClaudeMdExternalIncludesWarningShown: false,
};

export function arquivoDoClaude(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.LIFEOS_CLAUDE_JSON) return resolve(env.LIFEOS_CLAUDE_JSON);
  // nos testes e com o motor simulado fixado pela variável (os de navegador), nunca o arquivo de verdade
  if (env.VITEST || env.LIFEOS_MOTOR === "simulado") return null;
  return env.CLAUDE_CONFIG_DIR ? join(resolve(env.CLAUDE_CONFIG_DIR), ".claude.json") : join(homedir(), ".claude.json");
}

/** Os caminhos com que o Claude Code pode procurar a pasta: como está e o caminho real (link simbólico). */
function chavesDe(pasta: string): string[] {
  const k = [resolve(pasta)];
  try {
    const r = realpathSync(pasta);
    if (!k.includes(r)) k.push(r);
  } catch {
    /* a pasta ainda não existe */
  }
  return k;
}

export function pastaConfiavel(pasta: string, env: NodeJS.ProcessEnv = process.env): boolean | null {
  const arq = arquivoDoClaude(env);
  if (!arq || !existsSync(arq)) return arq ? false : null;
  try {
    const d = JSON.parse(readFileSync(arq, "utf8")) as { projects?: Record<string, { hasTrustDialogAccepted?: boolean }> };
    return chavesDe(pasta).some((k) => d.projects?.[k]?.hasTrustDialogAccepted === true);
  } catch {
    return null;
  }
}

export type ResultadoDaConfianca = { situacao: "marcada" | "ja_estava" | "pulada"; motivo?: string };

/**
 * Grava o aceite. Lê e grava de novo o arquivo inteiro, trocando só as chaves da pasta (num arquivo temporário renomeado
 * por cima, com a mesma permissão), e não toca num `.claude.json` que não dá para ler: aí devolve `pulada`.
 */
export function marcarComoConfiavel(pasta: string, env: NodeJS.ProcessEnv = process.env): ResultadoDaConfianca {
  const arq = arquivoDoClaude(env);
  if (!arq) return { situacao: "pulada", motivo: "nos testes, só com LIFEOS_CLAUDE_JSON" };
  let dados: Record<string, unknown> = {};
  let modo = 0o600;
  if (existsSync(arq)) {
    try {
      const v = JSON.parse(readFileSync(arq, "utf8")) as unknown;
      if (!v || typeof v !== "object" || Array.isArray(v)) return { situacao: "pulada", motivo: "o .claude.json não é um objeto" };
      dados = v as Record<string, unknown>;
      modo = statSync(arq).mode & 0o777;
    } catch {
      return { situacao: "pulada", motivo: "não consegui ler o .claude.json" };
    }
  }
  const projetos = (dados.projects && typeof dados.projects === "object" ? dados.projects : {}) as Record<string, Record<string, unknown>>;
  const chaves = chavesDe(pasta);
  if (chaves.every((k) => projetos[k]?.hasTrustDialogAccepted === true)) return { situacao: "ja_estava" };
  for (const k of chaves) projetos[k] = { ...PADRAO_DO_PROJETO, ...(projetos[k] ?? {}), hasTrustDialogAccepted: true };
  dados.projects = projetos;
  const tmp = `${arq}.lifeos-${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(dados, null, 2), { mode: modo });
  renameSync(tmp, arq);
  return { situacao: "marcada" };
}
