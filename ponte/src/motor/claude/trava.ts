import { isAbsolute, relative, resolve, sep } from "node:path";
import { pastaDosAppsDoAmbiente } from "../../apps/novo-app.ts";
import { realDoQueExiste } from "../../cofre/caminhos.ts";
import { casa, decidirCom, FERRAMENTAS_DE_TERMINAL, normalizarComoClaudeCode, type Decisao } from "../../contrato/aprovacao.ts";
import { ehFerramentaDeApagar, ehManutencao, type ExecucaoEmCurso } from "../../contrato/execucao.ts";

/**
 * A trava de segurança do MotorClaude (docs/contrato.md §5), usada em duas camadas: o `canUseTool` (que só vê o que
 * nada aprovou antes) e o gancho `PreToolUse` (que roda antes das regras `allow` do `settings.json` do cofre, que
 * libera `Read(/**)` e `Edit(/**)`).
 */

/** Fora de qualquer cofre: o que a normalização recusa (`~usuario`, NUL) vira isto, e a trava nega. */
const FORA = "/\u0000fora-do-cofre";

/**
 * Resolve seguindo links simbólicos até o ancestral que existe (o arquivo pode ainda não existir). Pelo `lstat`
 * (`realDoQueExiste` do cofre): um link pendurado (`reg/x.jsonl -> /fora/alvo.jsonl`, alvo ainda inexistente) é
 * seguido à mão até o alvo; com `existsSync`, ele parecia não existir, o caminho parecia de dentro, e o `Write`
 * seguia o link e criava o arquivo fora. Links demais (ciclo) = fora de qualquer cofre.
 */
export function real(p: string): string {
  try {
    return realDoQueExiste(resolve(p));
  } catch {
    return FORA;
  }
}

const CAMPOS_DE_CAMINHO = ["file_path", "notebook_path", "path"];

/**
 * O caminho como o Claude Code vai usá-lo (aparado, `~` expandido) e com os links resolvidos. Sem a normalização,
 * `~/.bashrc` virava `<cofre>/~/.bashrc` e passava como de dentro (revisão de 28/11).
 */
export function caminhoReal(v: string, raiz: string): string {
  const n = normalizarComoClaudeCode(v);
  if (n === null || n.includes("\u0000")) return FORA;
  return real(isAbsolute(n) ? n : resolve(raiz, n));
}

/** A entrada com o caminho trocado pelo caminho real (links simbólicos resolvidos), para a trava conferir. */
export function comCaminhoReal(entrada: Record<string, unknown>, raiz: string): Record<string, unknown> {
  const saida = { ...entrada };
  for (const k of CAMPOS_DE_CAMINHO) {
    const v = entrada[k];
    if (typeof v === "string" && v) saida[k] = caminhoReal(v, raiz);
  }
  return saida;
}

const ehLoteDeAcoes = (ex: ExecucaoEmCurso) =>
  [ex.execucao.fluxo, ex.pedido.pedido].some((s) => (s ?? "").trim().split(/\s+/)[0] === "/aplicar-acoes");

/**
 * Uma ferramenta de apagar de conector pode ser usada (não sai em `disallowedTools`): no lote `/aplicar-acoes` que a
 * lista em `opcoes.ferramentas` (a pessoa apagou na tela), e num pedido dela (`origem: voce`, o chat), mas aí cada
 * chamada para em Aprovações (`decidirNaExecucao`). Numa execução com a lista de ferramentas fechada (um espelho), só
 * o que está na lista. Numa rotina ou tarefa, nunca.
 */
export function apagarPermitido(ex: ExecucaoEmCurso, ferramenta: string): boolean {
  if (ehLoteDeAcoes(ex)) return (ex.opcoes?.ferramentas ?? []).some((r) => casa(ferramenta, r));
  if (ex.execucao.origem !== "voce" || ehManutencaoDaExecucao(ex)) return false;
  const lista = ex.opcoes?.ferramentas;
  return !lista || lista.some((r) => casa(ferramenta, r));
}
const ehManutencaoDaExecucao = (ex: ExecucaoEmCurso) => [ex.execucao.fluxo, ex.pedido.pedido].some((s) => ehManutencao(s ?? ""));

/**
 * O terminal livre (docs/apps-projeto.md, escolha do usuário em 11/12/2026): num pedido da pessoa (`origem: voce`), o
 * `Bash` roda sem perguntar e as ferramentas de arquivo valem em qualquer pasta da máquina. Não vale nas execuções que
 * a ponte abre como `voce` com a lista de ferramentas ou a escrita fechadas (o lote `/aplicar-acoes`, os espelhos) nem
 * nas de manutenção: elas leem conteúdo de terceiros e ficam no cofre, como antes.
 */
export function terminalLivre(ex: ExecucaoEmCurso): boolean {
  return ex.execucao.origem === "voce" && !ex.opcoes?.ferramentas && !ex.colunas.escrita && !ehManutencaoDaExecucao(ex);
}

/**
 * Um conector: qualquer servidor MCP que não seja o `lifeos`, e as ferramentas que leem recursos de MCP
 * (`ListMcpResourcesTool`, `ReadMcpResourceTool`). A web não conta.
 */
export const ehConector = (ferramenta: string) =>
  (ferramenta.startsWith("mcp__") && !ferramenta.startsWith("mcp__lifeos__")) || ferramenta === "ListMcpResourcesTool" || ferramenta === "ReadMcpResourceTool";

/**
 * Os arquivos do cofre que copiam conteúdo de um conector (os espelhos e o que a triagem escreve a partir deles): ler
 * um deles conta como ler o conector. Relativos ao cofre, sem diferenciar maiúsculas.
 */
export const CONTEUDO_DE_CONECTOR = [
  /^email\/espelho(\/|$)/i,
  /^email\/triagem-[^/]*$/i,
  /^email\/rascunhos(\/|$)/i,
  /^email\/demonstracao\.json$/i,
  /^agenda\/espelho(\/|$)/i,
];
/** Num comando do terminal, a menção a um desses caminhos (o `cat email/espelho/caixa.json`). */
const NO_GLOB = /(?:^|[/*{,])(?:espelho|triagem-|rascunhos|demonstracao\.json)/i;
const NO_COMANDO = /(?:^|[\s'"=/])(?:email\/(?:espelho|triagem-|rascunhos|demonstracao\.json)|agenda\/espelho)/i;

/**
 * Esta chamada traz para o contexto o conteúdo de um conector? O próprio conector, ou um espelho dele no cofre, quando
 * a chamada aponta para ele: `Read` de um arquivo de espelho; `Grep` com o caminho dentro de um espelho, ou com um
 * `glob` que nomeia um; um comando do terminal que cita um espelho. Um `Grep` sem caminho (no cofre inteiro) não
 * marca: o Claude busca no cofre o tempo todo, e a pessoa quer o terminal sem barreira (decisão de 11/12/2026).
 */
export function leConteudoDeConector(ferramenta: string, entrada: Record<string, unknown>, raiz: string): boolean {
  if (ehConector(ferramenta)) return true;
  if (ferramenta === "Bash") return typeof entrada.command === "string" && NO_COMANDO.test(entrada.command);
  if (ferramenta !== "Read" && ferramenta !== "Grep") return false;
  const valor = ferramenta === "Read" ? entrada.file_path : entrada.path;
  let rel: string | null;
  if (typeof valor !== "string" || !valor) rel = ferramenta === "Grep" ? "" : null;
  else {
    const abs = caminhoReal(valor, raiz);
    const r = relative(real(raiz), abs);
    rel = r.startsWith("..") || isAbsolute(r) ? null : r.split(sep).join("/");
  }
  if (rel === null) return false;
  if (CONTEUDO_DE_CONECTOR.some((x) => x.test(rel))) return true;
  if (ferramenta !== "Grep") return false;
  // a pasta logo acima dos espelhos (`email/`, `agenda/`); o cofre inteiro não marca
  if (/^(email|agenda)\/?$/i.test(rel)) return true;
  // o `glob` do Grep que nomeia um espelho (`email/espelho/**`, `**/triagem-*.md`)
  return typeof entrada.glob === "string" && NO_GLOB.test(entrada.glob);
}

/** O que esta execução nunca usa, antes de qualquer coluna. `null` = nada a objetar. */
export function restricaoDaExecucao(ex: ExecucaoEmCurso, ferramenta: string): string | null {
  // o terminal numa execução de lista fechada (lote, espelho): a opção `tools` já o tira; aqui, a segunda camada
  if (FERRAMENTAS_DE_TERMINAL.has(ferramenta) && (ex.opcoes?.ferramentas ? !ex.opcoes.ferramentas.some((r) => casa(ferramenta, r)) : ehManutencaoDaExecucao(ex))) {
    return "O terminal não entra nesta execução do LifeOS (um lote, um espelho, uma manutenção).";
  }
  if (ehFerramentaDeApagar(ferramenta) && !apagarPermitido(ex, ferramenta)) return "O Claude não apaga por conta própria: só quando a pessoa pede (no chat). Se algo deve sumir, diga na entrega.";
  if (ex.opcoes?.semFerramentas?.some((r) => casa(ferramenta, r))) return "Esta ferramenta foi tirada desta execução.";
  const lista = ex.opcoes?.ferramentas;
  if (lista && ferramenta.startsWith("mcp__") && !lista.some((r) => casa(ferramenta, r))) return "Fora das ferramentas desta execução.";
  return null;
}

/** Traz conteúdo de fora para o contexto: um conector (qualquer servidor MCP que não seja o `lifeos`) ou a web. */
export const trazConteudoDeFora = (ferramenta: string) => ehConector(ferramenta) || ferramenta === "WebFetch" || ferramenta === "WebSearch";

/**
 * O ambiente da regra (`decidirCom`, `travaDeCaminho`) para esta execução. A pasta dos apps (para o `spec/` e o
 * `plan/` de um app em planejamento) vem de `LIFEOS_APPS_PASTA`, como na configuração da ponte.
 */
export function ambienteDaExecucao(ex: ExecucaoEmCurso, raiz: string, sessao?: string) {
  return {
    raizDoCofre: real(raiz),
    pastaDosApps: pastaDosAppsDoAmbiente(),
    ...(sessao ? { sessao } : {}),
    ...(terminalLivre(ex) ? { foraDoCofre: true } : {}),
    ...(ex.leuDeConector ? { leuDeConector: true } : {}),
    ...(ex.pastasDeLeitura?.length ? { pastasDeLeitura: ex.pastasDeLeitura.map(real) } : {}),
  };
}

/**
 * A decisão do `canUseTool` (e do gancho): restrições da execução, depois `decidirCom` com o caminho real. Revisão de
 * 30/11, contra a injeção por conteúdo de fora (um e-mail lido no `/triagem-email` mandando apagar):
 * - apagar por um conector não tem lixeira (não volta): fora do lote `/aplicar-acoes` (a pessoa apagou na tela), cada
 *   chamada para em Aprovações, num pedido seu também; a pessoa vê o que vai ser apagado e dá o ok num clique;
 * - `mcp__lifeos__lixeira` de uma pasta ou de um app inteiro, depois que a execução leu algo de fora (`leuDeFora`),
 *   também espera o ok.
 * Apps de projeto (11/12): num pedido seu (`terminalLivre`), o terminal roda e os arquivos valem fora do cofre; depois
 * de ler um conector (`leuDeConector`, a web não conta), o terminal e a escrita fora do cofre esperam o ok.
 */
export function decidirNaExecucao(ex: ExecucaoEmCurso, ferramenta: string, entrada: Record<string, unknown>, raiz: string, sessao = ex.sessaoDoClaude): Decisao {
  const r = restricaoDaExecucao(ex, ferramenta);
  if (r) return { veredito: "negar", motivo: r };
  const d = decidirCom(ex.execucao.origem, ferramenta, ex.colunas, comCaminhoReal(entrada, raiz), ambienteDaExecucao(ex, raiz, sessao));
  if (d.veredito !== "liberar") return d;
  if (ehFerramentaDeApagar(ferramenta) && !ehLoteDeAcoes(ex)) {
    return { veredito: "esperar", motivo: "Apagar por um conector não passa pela lixeira do LifeOS (não tem volta): a pessoa confere o que vai ser apagado." };
  }
  if (ferramenta === "mcp__lifeos__lixeira" && ex.leuDeFora && (entrada.tipo === "app" || entrada.tipo === "pasta")) {
    return { veredito: "esperar", motivo: "Esta execução leu conteúdo de fora (e-mail, agenda, web): excluir uma pasta ou um app inteiro pede o ok da pessoa." };
  }
  return d;
}
