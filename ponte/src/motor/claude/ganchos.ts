import type { HookCallback, HookCallbackMatcher, HookEvent, HookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { commitDoApp, pastaDePlanejamento, pastaDosAppsDoAmbiente } from "../../apps/novo-app.ts";
import { analisarNota } from "../../cofre/formato.ts";
import { escritaForaDoPermitido, travaDeCaminho } from "../../contrato/aprovacao.ts";
import type { EventoDoMotor, ExecucaoEmCurso } from "../../contrato/execucao.ts";
import { validarFrontmatter } from "../../contrato/notas.ts";
import type { ServicoGit } from "../../contrato/servicos.ts";
import { lerDonos, type DonoDeApp } from "./manifesto.ts";
import { talvez } from "./servicos.ts";
import type { PedirAprovacaoDaChamada } from "./aprovador.ts";
import { ambienteDaExecucao, caminhoReal, comCaminhoReal, decidirNaExecucao, leConteudoDeConector, real, restricaoDaExecucao, terminalLivre, trazConteudoDeFora } from "./trava.ts";

/**
 * Os ganchos em código (`options.hooks`), conferidos em https://code.claude.com/docs/en/agent-sdk/hooks.md e nos
 * tipos do SDK 0.3.332 (28/11/2026):
 *
 * - callback `(input, toolUseID, { signal }) => Promise<HookJSONOutput>`; `{}` = sem decisão;
 * - `PreToolUse`: `input.tool_name`, `input.tool_input`, `input.tool_use_id`; bloquear =
 *   `{ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason } }`
 *   (o motivo volta ao Claude como resultado da ferramenta). O gancho roda **antes** das regras `allow`: é ele que
 *   protege as notas de app mesmo com `Edit(/**)` liberado no `settings.json` do cofre;
 * - as **colunas** valem aqui também (revisão de 28/11): uma regra `allow` do settings do usuário ou do cofre, ou o
 *   `allowed-tools` de uma skill, aprova **antes** do `canUseTool` (permissions.md, "How permissions are evaluated":
 *   hooks → deny → ask → modo → allow → canUseTool). Por isso o gancho chama `decidirNaExecucao`: `negar` vira
 *   `deny`; `esperar` é aprovado **dentro do gancho** (`aprovar`, a mesma aprovação do `canUseTool`), e volta como
 *   `allow` com a entrada aprovada ou `deny`. Não usamos `ask`: a documentação não diz que um `ask` de gancho vence uma
 *   regra `allow` (conferido em hooks.md e permissions.md, 28/11/2026). Sem `aprovar` (testes), devolve `ask`;
 * - o matcher do `PreToolUse` tem `timeout` longo (a aprovação espera a pessoa) e `onFailure: "block"`: um gancho que
 *   estoura o prazo ou lança bloqueia a chamada, em vez do padrão `continue`, que deixaria a ferramenta rodar;
 * - `PostToolUse`: `input.tool_response` é a saída; devolver `{ decision: "block", reason }` mostra o motivo ao
 *   Claude (a ferramenta já rodou), e `hookSpecificOutput.additionalContext` acrescenta o texto ao resultado;
 * - o matcher `"Write|Edit|MultiEdit|NotebookEdit"` é uma lista de nomes exatos (só letras e `|`); sem matcher, o
 *   gancho roda para toda ferramenta (é assim o `PreToolUse`, segunda camada da trava de docs/contrato.md §5);
 * - os ganchos em código também disparam dentro de subagentes.
 *
 * O terminal (`Bash`), desde 11/12/2026 (docs/apps-projeto.md): num pedido seu, roda; numa sugestão, rotina ou
 * tarefa, para em Aprovações (aprovado aqui dentro, como o resto); depois de a execução ler um conector, para também
 * num pedido seu. Num pedido seu, a escrita fora do cofre vale (a pasta de código de um app de projeto).
 */

export const FERRAMENTAS_DE_ARQUIVO = "Write|Edit|MultiEdit|NotebookEdit";
const ESCREVE = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

const pedirAoSdk = (motivo: string): HookJSONOutput => ({
  hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: motivo },
});

/** Quanto o gancho espera a sua decisão (segundos): sete dias. Depois disso a chamada é bloqueada (`onFailure`). */
export const PRAZO_DA_APROVACAO_S = 7 * 24 * 3600;

const negar = (motivo: string): HookJSONOutput => ({
  hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: motivo },
});

/** O caminho que uma chamada de Write/Edit/NotebookEdit quer escrever. */
export function caminhoDaEntrada(entrada: unknown): string | null {
  const e = (entrada ?? {}) as Record<string, unknown>;
  for (const k of ["file_path", "notebook_path", "path"]) if (typeof e[k] === "string" && e[k]) return e[k] as string;
  return null;
}

export interface Alvo {
  absoluto: string;
  /** Relativo ao cofre, com `/`. */
  relativo: string;
}

/** O caminho dentro do cofre, ou `null` se sai dele (com `..` ou por link simbólico). */
export function dentroDoCofre(raiz: string, caminho: string): Alvo | null {
  const raizReal = real(resolve(raiz));
  const abs = caminhoReal(caminho, raiz);
  const rel = relative(raizReal, abs);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return null;
  return { absoluto: abs, relativo: rel.split(sep).join("/") };
}

/** Pastas que só a ponte grava (o `CLAUDE.md` de cada uma diz isso ao Claude; o gancho garante). */
export const PASTAS_DA_PONTE = [
  { pasta: "tarefas/", motivo: "Tarefas só mudam por mcp__lifeos__tarefas_criar e mcp__lifeos__tarefas_atualizar, que validam o formato." },
  { pasta: "entregas/", motivo: "A ponte grava as entregas: use mcp__lifeos__entregar." },
];

const normalSkill =(s: string) => s.trim().replace(/^\//, "").toLowerCase();

/**
 * Pode esta execução escrever aqui? Devolve o motivo da recusa (em português, para o Claude ler) ou `null`.
 * Recusa: fora do cofre; dentro de `.git/` (em qualquer nível); em `.lixeira/`; numa nota de app quando a execução
 * não é a skill dona do app.
 */
export function motivoParaRecusar(raiz: string, caminho: string, fluxo: string, donos: DonoDeApp[]): string | null {
  const alvo = dentroDoCofre(raiz, caminho);
  if (!alvo) return `Escrita fora do cofre recusada: só se escreve dentro de ${resolve(raiz)}.`;
  // sem diferença de maiúsculas: no macOS e no Windows `Leituras/` e `leituras/` são a mesma pasta
  const rel = alvo.relativo.toLowerCase();
  const partes = rel.split("/");
  if (partes.includes(".git")) return "O .git/ é do LifeOS: ninguém escreve nele direto (os commits saem sozinhos no fim da execução).";
  if (partes[0] === ".lixeira") return "A lixeira não se edita: nada se apaga de verdade, e o que está lá só volta por Restaurar.";
  const daPonte = PASTAS_DA_PONTE.find((p) => rel.startsWith(p.pasta));
  if (daPonte) return daPonte.motivo;
  const dono = donos.find((d) => {
    const p = d.pasta.toLowerCase();
    return rel === p.replace(/\/$/, "") || rel.startsWith(p);
  });
  if (dono && normalSkill(fluxo) !== normalSkill(dono.skill)) {
    return `Esta nota é do app ${dono.nome}: só a skill ${dono.skill} escreve em ${dono.pasta}. Proponha a mudança com mcp__lifeos__propor.`;
  }
  return null;
}

export interface DependenciasDosGanchos {
  raiz: string;
  ex: ExecucaoEmCurso;
  ctx: { servicos: Map<string, unknown> };
  emitir(evs: EventoDoMotor[]): void;
  /** Pede a aprovação (a mesma do `canUseTool`). Sem ela, o que espera aprovação volta como `ask`. */
  aprovar?: PedirAprovacaoDaChamada;
  /** A sessão do Claude Code desta execução, quando o `system/init` já chegou. */
  sessao?: () => string | null | undefined;
  /** Para testes: os donos das pastas de app (o padrão lê `.lifeos/apps/*\/app.yaml`). */
  donos?: () => Promise<DonoDeApp[]>;
}

export function criarGanchos(d: DependenciasDosGanchos): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const donos = d.donos ?? (() => lerDonos(d.raiz));
  /** `tool_use_id` → o arquivo existia antes (para "criou" × "mudou"). */
  const existia = new Map<string, boolean>();
  /** As pastas de apps em planejamento em que esta execução escreveu (`spec/`, `plan/`): commit no git do app no fim. */
  const appsEscritos = new Set<string>();
  const planejamento = (caminho: string) => pastaDePlanejamento(caminhoReal(caminho, d.raiz), pastaDosAppsDoAmbiente());

  /**
   * Sem matcher: roda para toda ferramenta, antes das regras `allow`. É a segunda camada da trava do `canUseTool`
   * (Bash, apagar, lote, caminho), e a única para o que o `settings.json` do cofre libera (`Read(/**)`, `Edit(/**)`).
   */
  const antes: HookCallback = async (input, _id, { signal }) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    const restricao = restricaoDaExecucao(d.ex, input.tool_name);
    if (restricao) return negar(restricao);
    const entrada = (input.tool_input ?? {}) as Record<string, unknown>;
    // a sessão da chamada (para ler a resposta grande que o Claude Code guardou em tool-results/): a que veio no gancho
    // e a do `system/init` desta execução. No uso real (30/11) a leitura foi negada com a sessão certa na pasta: vale
    // qualquer uma das duas
    const doGancho = (input as { session_id?: unknown }).session_id;
    const sessoes = [...new Set([typeof doGancho === "string" ? doGancho : "", d.sessao?.() ?? "", d.ex.sessaoDoClaude ?? ""].filter(Boolean))];
    const travar = (sessao?: string) => travaDeCaminho(input.tool_name, comCaminhoReal(entrada, d.raiz), ambienteDaExecucao(d.ex, d.raiz, sessao));
    let sessao = sessoes[0];
    let trava = travar(sessao);
    for (const outra of sessoes.slice(1)) if (trava) [sessao, trava] = [outra, travar(outra)];
    if (trava) return negar(trava);
    // `colunas.escrita` da execução (espelhos, lote): o `settings.json` do cofre libera `Edit(/**)` antes do canUseTool
    const fora = escritaForaDoPermitido(input.tool_name, comCaminhoReal(entrada, d.raiz), d.ex.colunas, { raizDoCofre: real(d.raiz) });
    if (fora) return negar(fora);
    if (ESCREVE.has(input.tool_name)) {
      const caminho = caminhoDaEntrada(entrada);
      if (caminho) {
        const alvo = dentroDoCofre(d.raiz, caminho);
        // fora do cofre, num pedido seu com o terminal livre: a pasta de código de um app (a decisão abaixo ainda confere);
        // sem ele, só `spec/` e `plan/` de um app em planejamento (a entrevista do /spec-plan)
        if (alvo || (!terminalLivre(d.ex) && !planejamento(caminho))) {
          const motivo = motivoParaRecusar(d.raiz, caminho, d.ex.execucao.fluxo, await donos());
          if (motivo) return negar(motivo);
        }
        if (alvo) existia.set(input.tool_use_id, existsSync(alvo.absoluto));
      }
    }
    // as perguntas do Claude são do canUseTool (a resposta volta no updatedInput)
    if (input.tool_name === "AskUserQuestion") return {};
    // a mesma sessão que passou na trava (a decisão confere o caminho de novo)
    const decisao = decidirNaExecucao(d.ex, input.tool_name, entrada, d.raiz, sessao);
    if (decisao.veredito === "negar") return negar(decisao.motivo ?? "Bloqueado para esta execução.");
    // o que vem de fora (um conector, a web) entra no contexto: daí em diante, excluir pasta ou app pede o ok (trava.ts)
    const marcar = () => {
      if (trazConteudoDeFora(input.tool_name)) d.ex.leuDeFora = true;
      // só um conector (ou um espelho dele no cofre) trava o terminal (a web não: o Claude lê documentação enquanto programa)
      if (leConteudoDeConector(input.tool_name, entrada, d.raiz)) {
        d.ex.leuDeConector = true;
        d.ex.leuDeFora = true;
      }
    };
    if (decisao.veredito === "liberar") {
      marcar();
      return {}; // sem decisão: o SDK segue (deny, ask, allow, canUseTool)
    }
    if (!d.aprovar) {
      marcar();
      return pedirAoSdk(decisao.motivo ?? "Esta ação precisa do seu ok.");
    }
    const r = await d.aprovar(input.tool_name, entrada, input.tool_use_id, signal);
    if (r.behavior === "deny") return negar(r.message);
    marcar();
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: r.updatedInput ?? entrada } };
  };

  const depois: HookCallback = async (input): Promise<HookJSONOutput> => {
    if (input.hook_event_name !== "PostToolUse") return {};
    const caminho = caminhoDaEntrada(input.tool_input);
    const alvo = caminho ? dentroDoCofre(d.raiz, caminho) : null;
    if (!alvo) {
      const app = caminho ? planejamento(caminho) : null;
      if (app) appsEscritos.add(app);
      return {};
    }
    const op = existia.get(input.tool_use_id) === false ? "criou" : "mudou";
    existia.delete(input.tool_use_id);
    d.emitir([{ tipo: "arquivo", caminho: alvo.relativo, op }]);

    if (!alvo.relativo.endsWith(".md") || alvo.relativo.startsWith(".claude/")) return {};
    let texto: string;
    try {
      texto = await readFile(alvo.absoluto, "utf8");
    } catch {
      return {};
    }
    const nota = analisarNota(texto);
    const motivos = nota.fm.__frontmatter_invalido
      ? ["o frontmatter YAML não abre (confira os `---` e a indentação)"]
      : (() => {
          const v = validarFrontmatter(nota.fm);
          return v.ok ? [] : v.motivos;
        })();
    if (!motivos.length) return {};
    const reason = `A nota ${alvo.relativo} ficou inválida: ${motivos.join("; ")}. Corrija o frontmatter.`;
    return { decision: "block", reason, hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: reason } };
  };

  const fim: HookCallback = async (input) => {
    if (input.hook_event_name !== "Stop") return {};
    // a entrevista do /spec-plan: o git próprio de cada app em planejamento em que a execução escreveu
    for (const pasta of appsEscritos) await commitDoApp(pasta, `Planejamento: ${d.ex.execucao.titulo}`).catch(() => {});
    appsEscritos.clear();
    const git = talvez<ServicoGit>(d.ctx, "git");
    if (!git) return {};
    try {
      await git.commitDaExecucao(d.ex.execucao);
    } catch {
      /* o commit falhou: os arquivos continuam no cofre e o commit agrupado do usuário pega depois */
    }
    return {};
  };

  return {
    PreToolUse: [{ hooks: [antes], timeout: PRAZO_DA_APROVACAO_S, onFailure: "block" }],
    PostToolUse: [{ matcher: FERRAMENTAS_DE_ARQUIVO, hooks: [depois] }],
    Stop: [{ hooks: [fim] }],
  };
}
