import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { casa, decidirCom, SEMPRE_NEGADAS, type Decisao } from "../../contrato/aprovacao.ts";
import { ehFerramentaDeApagar, type ExecucaoEmCurso } from "../../contrato/execucao.ts";

/**
 * A trava de segurança do MotorClaude (docs/contrato.md §5), usada em duas camadas: o `canUseTool` (que só vê o que
 * nada aprovou antes) e o gancho `PreToolUse` (que roda antes das regras `allow` do `settings.json` do cofre, que
 * libera `Read(/**)` e `Edit(/**)`).
 */

/** Resolve seguindo links simbólicos até o ancestral que existe (o arquivo pode ainda não existir). */
export function real(p: string): string {
  let atual = resolve(p);
  const resto: string[] = [];
  while (!existsSync(atual)) {
    const pai = dirname(atual);
    if (pai === atual) break;
    resto.unshift(basename(atual));
    atual = pai;
  }
  let base: string;
  try {
    base = realpathSync(atual);
  } catch {
    base = atual;
  }
  return resto.length ? join(base, ...resto) : base;
}

const CAMPOS_DE_CAMINHO = ["file_path", "notebook_path", "path"];

/** A entrada com o caminho trocado pelo caminho real (links simbólicos resolvidos), para a trava conferir. */
export function comCaminhoReal(entrada: Record<string, unknown>, raiz: string): Record<string, unknown> {
  const saida = { ...entrada };
  for (const k of CAMPOS_DE_CAMINHO) {
    const v = entrada[k];
    if (typeof v === "string" && v) saida[k] = real(isAbsolute(v) ? v : resolve(raiz, v));
  }
  return saida;
}

const ehLoteDeAcoes = (ex: ExecucaoEmCurso) =>
  [ex.execucao.fluxo, ex.pedido.pedido].some((s) => (s ?? "").trim().split(/\s+/)[0] === "/aplicar-acoes");

/** Uma ferramenta de apagar só vale no lote `/aplicar-acoes` que a lista em `opcoes.ferramentas` (a pessoa apagou). */
export function apagarPermitido(ex: ExecucaoEmCurso, ferramenta: string): boolean {
  return ehLoteDeAcoes(ex) && (ex.opcoes?.ferramentas ?? []).some((r) => casa(ferramenta, r));
}

/** O que esta execução nunca usa, antes de qualquer coluna. `null` = nada a objetar. */
export function restricaoDaExecucao(ex: ExecucaoEmCurso, ferramenta: string): string | null {
  if (SEMPRE_NEGADAS.has(ferramenta)) return "O LifeOS não dá shell ao Claude: o que precisa de comando é ferramenta da ponte (mcp__lifeos__…).";
  if (ehFerramentaDeApagar(ferramenta) && !apagarPermitido(ex, ferramenta)) return "O Claude nunca apaga por conta própria. Se algo deve sumir, diga na entrega.";
  if (ex.opcoes?.semFerramentas?.some((r) => casa(ferramenta, r))) return "Esta ferramenta foi tirada desta execução.";
  const lista = ex.opcoes?.ferramentas;
  if (lista && ferramenta.startsWith("mcp__") && !lista.some((r) => casa(ferramenta, r))) return "Fora das ferramentas desta execução.";
  return null;
}

/** A decisão do `canUseTool`: restrições da execução, depois `decidirCom` com o caminho real. */
export function decidirNaExecucao(ex: ExecucaoEmCurso, ferramenta: string, entrada: Record<string, unknown>, raiz: string): Decisao {
  const r = restricaoDaExecucao(ex, ferramenta);
  if (r) return { veredito: "negar", motivo: r };
  return decidirCom(ex.execucao.origem, ferramenta, ex.colunas, comCaminhoReal(entrada, raiz), { raizDoCofre: real(raiz) });
}
