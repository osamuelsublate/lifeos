/**
 * A lista branca do que o Claude pode deixar **livre** quando ele mesmo escreve a permissão: o `allowed-tools` de uma
 * skill (`mcp__lifeos__skill_gravar`) e a coluna `livre` de uma rotina (`mcp__lifeos__rotina_criar`). Revisão de
 * 28/11: uma execução que leu um e-mail não pode escrever uma skill ou uma rotina que libere enviar sem aprovação.
 *
 * Entra só:
 * - leitura do cofre: `Read`, `Grep`, `Glob` (a trava de caminho continua valendo);
 * - `Edit(/pasta/**)` e `Write(/pasta/**)`, **com o caminho**, numa pasta do cofre fora de `.claude/`, `.lifeos/` e de
 *   qualquer pasta oculta, sem `..`, sem curinga no primeiro nível e sem `CLAUDE.md`;
 * - as ferramentas do LifeOS que só gravam dentro do LifeOS, validadas pela ponte (`LIFEOS_LIVRES`).
 *
 * Fica de fora: curingas (`*`, `mcp__x__*`), os conectores (`mcp__claude_ai_*`), publicar, `Bash`, a web, e as
 * ferramentas do LifeOS que pedem aprovação numa rotina (`regra_ensinar`, `app_registrar`, `skill_gravar`).
 */

export const LIFEOS_LIVRES = new Set([
  "mcp__lifeos__entregar",
  "mcp__lifeos__notificar",
  "mcp__lifeos__propor",
  "mcp__lifeos__tarefas_criar",
  "mcp__lifeos__tarefas_atualizar",
  "mcp__lifeos__rotina_criar",
  "mcp__lifeos__app_ver",
  "mcp__lifeos__tarefas_listar",
  "mcp__lifeos__habitos_listar",
  "mcp__lifeos__foco_listar",
]);

const LEITURA = new Set(["Read", "Grep", "Glob"]);
const ESCRITA = new Set(["Edit", "Write"]);

/** O caminho de um `Edit(...)`/`Write(...)` cai num lugar que o Claude pode liberar? `null` = sim; senão o motivo. */
export function motivoDoCaminhoDeEscrita(arg: string): string | null {
  const a = arg.trim();
  if (!a) return "sem caminho";
  if (a.includes("\\") || a.includes("\0") || a.startsWith("~") || /^[a-zA-Z]:/.test(a) || a.startsWith("//")) return "caminho fora do formato do cofre (/pasta/**)";
  const partes = a.replace(/^\.?\/+/, "").split("/");
  if (partes.some((p) => p === "..")) return "caminho com ..";
  if (!partes[0] || /[*?[\]{}]/.test(partes[0])) return "curinga no primeiro nível (vale o cofre inteiro)";
  if (partes.some((p) => p.startsWith("."))) return "pasta oculta (.claude, .lifeos, .git…)";
  if (partes.some((p) => /^CLAUDE(\.local)?\.md$/i.test(p))) return "CLAUDE.md (as regras entram por mcp__lifeos__regra_ensinar)";
  return null;
}

/** Uma regra pode ficar livre? `null` = sim; senão o motivo, em português, para o Claude corrigir. */
export function motivoForaDaListaBranca(regra: string): string | null {
  const r = regra.trim();
  const m = /^([^(]+)(?:\((.*)\))?$/.exec(r);
  if (!m) return `${r}: regra ilegível`;
  const nome = m[1]!.trim();
  const arg = m[2];
  if (nome.includes("*")) return `${r}: curinga não fica livre (liste cada ferramenta)`;
  if (LEITURA.has(nome)) return null;
  if (ESCRITA.has(nome)) {
    if (arg === undefined) return `${r}: ${nome} só com o caminho, como ${nome}(/pasta/**)`;
    const motivo = motivoDoCaminhoDeEscrita(arg);
    return motivo ? `${r}: ${motivo}` : null;
  }
  if (arg !== undefined) return `${r}: só Read, Grep, Glob, Edit e Write levam argumento`;
  if (LIFEOS_LIVRES.has(nome)) return null;
  if (nome === "Bash" || nome === "BashOutput" || nome === "KillShell") return `${r}: o terminal não fica livre por skill nem por rotina (num pedido seu ele já roda; numa rotina, para em Aprovações)`;
  if (nome.startsWith("mcp__lifeos__")) return `${r}: pede aprovação numa rotina; não fica livre`;
  if (nome.startsWith("mcp__")) return `${r}: ferramenta de conector não fica livre (vai para aprovação)`;
  return `${r}: fora da lista do que fica livre (Read, Grep, Glob, Edit(/pasta/**), Write(/pasta/**) e as do LifeOS)`;
}
