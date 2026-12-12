import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, posix, relative, resolve, sep } from "node:path";
import { pastaDePlanejamento } from "../apps/novo-app.ts";
import type { ColunasDePermissao, Origem } from "./execucao.ts";

/**
 * A regra de aprovação (prompt §2.3 e §6.4), como função pura. O `canUseTool` do MotorClaude e o MotorSimulado
 * usam a mesma função; a tabela de testes (4 origens × 3 colunas + 4 casos de publicar) roda contra ela.
 *
 * Antes das colunas, a **trava de caminho** (revisão de 28/11): ferramenta de arquivo fora do cofre, ou escrevendo
 * num caminho protegido, é negada para qualquer origem. Exceção (apps de projeto, 11/12, docs/apps-projeto.md): num
 * pedido seu com o terminal livre (`Ambiente.foraDoCofre`, que a trava da execução decide), as ferramentas de arquivo
 * valem em qualquer pasta; dentro do cofre, os caminhos protegidos continuam travados. Depois:
 * - "nunca" → nega.
 * - depois de ler de um conector (`Ambiente.leuDeConector`): o terminal, a escrita fora do cofre e o que liga código
 *   (registrar app, túnel) param em Aprovações, mesmo num pedido seu (a injeção por e-mail; a web não conta);
 * - "livre" → libera.
 * - "aprovação":
 *    - publicar artefato → SEMPRE para em Aprovações, mesmo quando você pediu (a revisão de privacidade);
 *    - origem `voce` → libera (o seu clique já é o ok); o terminal (Bash) também;
 *    - origem `sugestao` → libera, menos as `NUNCA_LIVRES` (excluir, apps, skills, regras) e o terminal, que param em
 *      Aprovações (revisão de 30/11: a sugestão foi escrita pelo Claude, talvez depois de ler um e-mail);
 *    - origem `rotina` ou `tarefa` → para em Aprovações.
 * - Ferramenta que não está em coluna nenhuma → trata como "aprovação" (o padrão seguro). O terminal nunca fica livre
 *   por coluna: numa rotina ele sempre espera.
 *
 * Regras com argumento (`Edit(/diario/**)`, `Bash(rm *)`) casam pelo argumento: em "livre", só liberam o que o
 * argumento cobre; em "nunca", sem entrada para conferir, negam (o lado seguro).
 */

export type Coluna = "livre" | "aprovacao" | "nunca";
export type Veredito = "liberar" | "negar" | "esperar";

export interface Ambiente {
  /** A raiz do cofre (absoluta). Sem ela, a trava de caminho nega toda ferramenta de arquivo com caminho. */
  raizDoCofre?: string;
  /** A sessão do Claude Code desta chamada (o gancho sabe): só as respostas guardadas dela podem ser lidas. */
  sessao?: string;
  /**
   * Um pedido da pessoa com o terminal livre (docs/apps-projeto.md): as ferramentas de arquivo valem fora do cofre.
   * Quem decide é a trava da execução (`terminalLivre`, em motor/claude/trava.ts): origem `voce`, fora dos lotes e
   * dos espelhos. Sem isto, fora do cofre é negado.
   */
  foraDoCofre?: boolean;
  /** A execução já leu de um conector (um MCP que não é o `lifeos`; a web não conta). */
  leuDeConector?: boolean;
  /**
   * Pastas fora do cofre que as ferramentas de leitura (Read, Grep, Glob) leem em qualquer origem: a pasta dos apps
   * plugin (código, spec e plan; onda 5.1). Escrever nelas segue a regra de fora do cofre; `.env*` e `.git/` não se leem.
   */
  pastasDeLeitura?: string[];
  /**
   * A pasta dos apps plugin (`LIFEOS_APPS_PASTA`). Com ela, `spec/` e `plan/` de um app em planejamento (onda 4.1,
   * `apps/novo-app.ts`) valem para as ferramentas de arquivo mesmo sem o terminal livre: é onde a entrevista do
   * `/spec-plan` grava. O resto da pasta dos apps continua fora do cofre.
   */
  pastaDosApps?: string;
}

export interface Decisao {
  veredito: Veredito;
  /** Em português, para o Claude (no `deny`) e para a Atividade. */
  motivo?: string;
}

/** As ferramentas de publicar: a revisão é obrigatória para qualquer origem. */
export const FERRAMENTAS_DE_PUBLICAR = new Set(["mcp__lifeos__publicar_artefato"]);

/**
 * O terminal (apps de projeto, 11/12/2026, docs/apps-projeto.md): num pedido seu, roda sem perguntar; numa sugestão,
 * rotina ou tarefa, para em Aprovações; depois de ler um conector, o `Bash` para em Aprovações mesmo num pedido seu.
 * Nunca fica livre por coluna nem por regra `allow`.
 */
export const FERRAMENTAS_DE_TERMINAL = new Set(["Bash", "BashOutput", "KillShell"]);

/**
 * O que, depois de a execução ler um conector, espera o ok mesmo num pedido seu: rodar comando, registrar um app (que
 * pode ligar um comando) e abrir um túnel para a internet. A escrita fora do cofre também (ver `decidirCom`).
 */
export const ESPERAM_DEPOIS_DE_CONECTOR = new Set(["Bash", "mcp__lifeos__app_registrar", "mcp__lifeos__app_tunel", "mcp__lifeos__app_alterar", "mcp__lifeos__app_subir", "mcp__lifeos__app_instalar"]);

/** Ferramentas internas do LifeOS que nunca pedem aprovação (só gravam dentro do LifeOS, validadas pela ponte). */
export const SEMPRE_LIVRES = new Set([
  "mcp__lifeos__entregar",
  "mcp__lifeos__notificar",
  "mcp__lifeos__propor",
  "mcp__lifeos__acao_resultado",
  "mcp__lifeos__rotina_criar", // a ponte força `ligada: false` e confere as colunas
  "mcp__lifeos__app_ver", // só lê: o print da vista de um app na origem isolada (ou do app de projeto no ar)
  "mcp__lifeos__app_projeto", // só liga, desliga e lê os logs dos processos já registrados de um app de projeto
  "mcp__lifeos__espelho_agenda_gravar", // só no /espelhar-agenda; só grava agenda/espelho/, convertido pela ponte
  "mcp__lifeos__app_esquema", // só lê: as tabelas do banco de um app plugin (onda 5.1)
  "mcp__lifeos__app_consultar", // só lê: o banco do app aberto em modo leitura, até 500 linhas (onda 5.1)
  "mcp__lifeos__app_logs", // só lê: o log dos containers de um app plugin e a saída da última subida que falhou (onda 4.3)
  "mcp__lifeos__tarefas_listar", // só lê: as tarefas do banco do LifeOS (onda 6.5)
  "mcp__lifeos__habitos_listar", // só lê: os hábitos, as sequências e os check-ins do banco (onda 6.5)
  "mcp__lifeos__foco_listar", // só lê: as sessões de foco do banco (onda 6.5)
  "Read",
  "Grep",
  "Glob",
  "TodoWrite",
]);

/**
 * Ferramentas do LifeOS que mudam a configuração do próprio LifeOS (regras ensinadas, apps, skills): nunca ficam
 * livres por uma coluna (nem por `mcp__lifeos__*`), então numa rotina ou tarefa sempre param em Aprovações. Num pedido
 * seu, o seu clique já é o ok; numa sugestão, não (o cartão foi o Claude quem escreveu).
 */
export const NUNCA_LIVRES = new Set([
  "mcp__lifeos__regra_ensinar",
  "mcp__lifeos__app_registrar",
  "mcp__lifeos__app_novo", // cria a pasta e o git de um app novo (a entrevista do /spec-plan)
  "mcp__lifeos__app_subir", // sobe um app plugin no Docker: a imagem roda o código do app, como o terminal (onda 4.3)
  "mcp__lifeos__app_instalar", // o apelido antigo do app_subir (onda 4.2)
  "mcp__lifeos__skill_gravar",
  "mcp__lifeos__lixeira",
  "mcp__lifeos__app_tunel", // põe um processo do app na internet
  "mcp__lifeos__app_alterar", // muda os dados de um app plugin (onda 5.1): em Aprovações, com a prévia das linhas
]);

/** As ferramentas que leem ou escrevem arquivo, e o campo da entrada com o caminho. */
const CAMPO_DO_CAMINHO: Record<string, string> = {
  Read: "file_path",
  Write: "file_path",
  Edit: "file_path",
  MultiEdit: "file_path",
  NotebookEdit: "notebook_path",
  Grep: "path",
  Glob: "path",
};
const ESCREVE = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

/**
 * Caminhos do cofre em que o Claude nunca escreve direto (relativos à raiz, com `/`):
 * o git, a lixeira, a configuração do LifeOS (rotinas e apps entram pelas ferramentas da ponte), as permissões, os
 * conectores e os `CLAUDE.md` (as regras ensinadas entram por `mcp__lifeos__regra_ensinar`; o de um app novo, por
 * `mcp__lifeos__app_registrar`).
 */
// `.claude/` INTEIRO (skills entram por `mcp__lifeos__skill_gravar`, que valida o frontmatter: uma skill com
// `allowed-tools` largo, escrita por uma execução que leu um e-mail, liberaria envio sem aprovação), `CLAUDE.local.md`,
// e sem diferenciar maiúsculas (macOS, `/mnt/c`). Revisão de 28/11.
const ESCRITA_PROTEGIDA = [/^\.git(\/|$)/i, /^\.lixeira(\/|$)/i, /^\.lifeos(\/|$)/i, /^\.claude(\/|$)/i, /^\.mcp\.json$/i, /(^|\/)CLAUDE(\.local)?\.md$/i];

/** A escrita em `rel` cai num caminho protegido? (exportado para o aceite de propostas, que grava pelo cofre) */
export function caminhoProtegidoParaEscrita(rel: string): boolean {
  return ESCRITA_PROTEGIDA.some((r) => r.test(rel));
}
const LEITURA_PROTEGIDA = [/^\.git\//i, /(^|\/)\.env[^/]*$/i];

/**
 * Normaliza o caminho como o Claude Code faz antes de usar (conferido no binário do SDK 0.3.332): apara espaços e
 * expande `~` e `~/`. `~usuario` é recusado (`null`). Sem isto, `"~/.bashrc"` e `" /etc/passwd"` pareciam relativos ao
 * cofre e passavam pela trava.
 */
export function normalizarComoClaudeCode(caminho: string, home = homedir()): string | null {
  const c = caminho.trim();
  if (c === "~") return home;
  if (c.startsWith("~/")) return home + c.slice(1);
  if (c.startsWith("~")) return null;
  return c;
}

/** O caminho relativo ao cofre (com `/`), ou `null` se fica fora dele. */
export function relativoAoCofre(caminho: string, raiz: string): string | null {
  const normal = normalizarComoClaudeCode(caminho);
  if (normal === null || normal.includes("\0")) return null;
  const abs = isAbsolute(normal) ? resolve(normal) : resolve(raiz, normal);
  const rel = relative(resolve(raiz), abs);
  if (rel === "") return "";
  if (rel.startsWith("..") || isAbsolute(rel)) return null;
  return rel.split(sep).join(posix.sep);
}

/** O caminho fica em `spec/` ou `plan/` de um app em planejamento (`Ambiente.pastaDosApps`)? */
function doPlanejamento(valor: string, amb: Ambiente): boolean {
  if (!amb.pastaDosApps || !amb.raizDoCofre) return false;
  const n = normalizarComoClaudeCode(valor);
  if (n === null || n.includes("\0")) return false;
  return pastaDePlanejamento(isAbsolute(n) ? resolve(n) : resolve(amb.raizDoCofre, n), amb.pastaDosApps) !== null;
}

/** A trava de caminho. `null` = nada a objetar. */
export function travaDeCaminho(ferramenta: string, entrada: Record<string, unknown> | undefined, amb: Ambiente): string | null {
  const campo = CAMPO_DO_CAMINHO[ferramenta];
  if (!campo) return null;
  // o padrão do Glob e o `glob` do Grep também podem apontar para fora
  for (const k of amb.foraDoCofre ? [] : ferramenta === "Glob" ? ["pattern"] : ferramenta === "Grep" ? ["glob"] : []) {
    const p = entrada?.[k];
    if (typeof p === "string" && padraoSaiDoCofre(p)) return "Fora do cofre: o padrão de busca precisa ser relativo ao cofre.";
  }
  const valor = entrada?.[campo];
  if (valor === undefined || valor === null || valor === "") return null; // Grep/Glob sem `path` = o cwd, que é o cofre
  if (typeof valor !== "string") return "Caminho inválido.";
  if (!amb.raizDoCofre) return "Sem a pasta do cofre para conferir o caminho.";
  const rel = relativoAoCofre(valor, amb.raizDoCofre);
  if (rel === null && ferramenta === "Read" && amb.sessao && respostaGuardadaPeloClaudeCode(valor, amb.raizDoCofre, homedir(), amb.sessao)) return null;
  // num pedido seu com o terminal livre, fora do cofre vale (a escrita depois de ler um conector espera: decidirCom);
  // sem ele, só `spec/` e `plan/` de um app em planejamento (a entrevista do /spec-plan)
  if (rel === null && (amb.foraDoCofre || doPlanejamento(valor, amb))) return null;
  // a pasta dos apps plugin: só leitura, em qualquer origem (sem `.env*` nem `.git/`)
  if (rel === null && !ESCREVE.has(ferramenta) && amb.pastasDeLeitura?.length) {
    for (const pasta of amb.pastasDeLeitura) {
      const dentro = relativoAoCofre(valor, pasta);
      if (dentro === null) continue;
      return LEITURA_PROTEGIDA.some((r) => r.test(dentro)) ? `Caminho protegido (${dentro}).` : null;
    }
  }
  if (rel === null) return "Fora do cofre: o LifeOS só lê e escreve dentro da pasta do cofre.";
  if (ESCREVE.has(ferramenta) && ESCRITA_PROTEGIDA.some((r) => r.test(rel)))
    return `Caminho protegido (${rel}): use a ferramenta do LifeOS para isso, ou peça à pessoa.`;
  if (!ESCREVE.has(ferramenta) && LEITURA_PROTEGIDA.some((r) => r.test(rel))) return `Caminho protegido (${rel}).`;
  return null;
}

/**
 * A resposta grande de um conector que o Claude Code guarda num arquivo e manda o modelo ler
 * (`<config do Claude>/projects/<cofre>/<sessão>/tool-results/…`). Achado no uso real (29/11/2026): bloquear a leitura
 * fazia o `/espelhar-agenda` refazer as consultas em pedaços e passar do teto. Só `Read`, só da sessão desta chamada
 * (`sessao`), e só do projeto do cofre: a pasta é o caminho do cofre com tudo que não é letra ou número trocado por
 * `-`, como o Claude Code faz (um caminho com mais de 200 caracteres ganha um hash lá; aqui fica negado). A pasta de
 * configuração é a do `CLAUDE_CONFIG_DIR`, ou `~/.claude`, comparada também pelo caminho real (link simbólico).
 */
export function respostaGuardadaPeloClaudeCode(caminho: string, raiz: string, home = homedir(), sessao?: string, env = process.env): boolean {
  if (!sessao || !/^[0-9a-f-]{8,}$/i.test(sessao)) return false;
  const normal = normalizarComoClaudeCode(caminho, home);
  if (normal === null || normal.includes("\0") || !isAbsolute(normal)) return false;
  const projeto = resolve(raiz).replace(/[^a-zA-Z0-9]/g, "-");
  const config = env.CLAUDE_CONFIG_DIR ? resolve(normalizarComoClaudeCode(env.CLAUDE_CONFIG_DIR, home) ?? "") : resolve(home, ".claude");
  const bases = [resolve(config, "projects", projeto, sessao, "tool-results")];
  try {
    bases.push(realpathSync(bases[0]!));
  } catch {
    /* a pasta ainda não existe: só o caminho como está */
  }
  const alvo = resolve(normal);
  return bases.some((base) => {
    const rel = relative(base, alvo);
    return !!rel && !rel.startsWith("..") && !isAbsolute(rel);
  });
}

function padraoSaiDoCofre(p: string): boolean {
  const t = p.trim();
  return isAbsolute(t) || t.startsWith("~") || t.split(/[\\/]/).includes("..") || /^[a-zA-Z]:[\\/]/.test(t);
}

function globParaRegex(glob: string): RegExp {
  let r = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*" && glob[i + 1] === "*") {
      r += ".*";
      i++;
      if (glob[i + 1] === "/") i++;
    } else if (c === "*") r += "[^/]*";
    else if (c === "?") r += "[^/]";
    else r += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${r}$`);
}

/**
 * Casa uma ferramenta (e a entrada dela) com uma regra: `Nome`, `mcp__srv__*`, `Edit(/diario/**)`, `Bash(rm *)`.
 * Sem entrada para conferir o argumento, devolve `semEntrada`.
 */
export function casa(ferramenta: string, regra: string, entrada?: Record<string, unknown>, amb: Ambiente = {}, semEntrada = true): boolean {
  const m = /^([^(]+)(?:\((.*)\))?$/.exec(regra.trim());
  if (!m) return false;
  const nome = m[1]!.trim();
  const arg = m[2];
  const nomeCasa = nome.endsWith("*") ? ferramenta.startsWith(nome.slice(0, -1)) : ferramenta === nome;
  if (!nomeCasa) return false;
  if (arg === undefined || arg === "" || arg === "*" || arg === "**") return true;

  const campo = CAMPO_DO_CAMINHO[ferramenta];
  if (campo) {
    const valor = entrada?.[campo];
    if (typeof valor !== "string" || !amb.raizDoCofre) return semEntrada;
    const rel = relativoAoCofre(valor, amb.raizDoCofre);
    if (rel === null) return false;
    const padrao = arg.startsWith("/") ? arg.slice(1) : arg.startsWith("./") ? arg.slice(2) : arg;
    return globParaRegex(padrao).test(rel);
  }
  const comando = typeof entrada?.command === "string" ? entrada.command : undefined;
  if (comando === undefined) return semEntrada;
  return globParaRegex(arg.replace(/\//g, "\u0000")).test(comando.replace(/\//g, "\u0000"));
}

export function colunaDe(ferramenta: string, c: ColunasDePermissao, entrada?: Record<string, unknown>, amb: Ambiente = {}): Coluna {
  if (c.nunca.some((r) => casa(ferramenta, r, entrada, amb, true))) return "nunca";
  if (FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) return "aprovacao";
  if (SEMPRE_LIVRES.has(ferramenta)) return "livre";
  if (NUNCA_LIVRES.has(ferramenta) || FERRAMENTAS_DE_TERMINAL.has(ferramenta)) return "aprovacao";
  if (c.livre.some((r) => casa(ferramenta, r, entrada, amb, false))) return "livre";
  return "aprovacao";
}

/**
 * Com `colunas.escrita`, escrita fora dos globs é negada (o motivo), ou `null`. Exportado para o gancho `PreToolUse`
 * do MotorClaude, que roda antes das regras `allow` do `settings.json` do cofre (e o `canUseTool` não vê o que elas
 * liberam).
 */
export function escritaForaDoPermitido(ferramenta: string, entrada: Record<string, unknown> | undefined, c: ColunasDePermissao, amb: Ambiente): string | null {
  if (!c.escrita || !ESCREVE.has(ferramenta)) return null;
  const valor = entrada?.[CAMPO_DO_CAMINHO[ferramenta]!];
  if (typeof valor !== "string" || !amb.raizDoCofre) return "Esta execução não escreve arquivos.";
  const rel = relativoAoCofre(valor, amb.raizDoCofre);
  if (rel === null || !c.escrita.some((g) => globParaRegex(g.replace(/^\/+/, "")).test(rel)))
    return `Esta execução só escreve em ${c.escrita.length ? c.escrita.join(", ") : "nenhum lugar"}.`;
  return null;
}

/** Uma ferramenta de escrita (Write, Edit…) com o caminho fora do cofre? */
export function escreveForaDoCofre(ferramenta: string, entrada: Record<string, unknown> | undefined, amb: Ambiente): boolean {
  if (!ESCREVE.has(ferramenta)) return false;
  const valor = entrada?.[CAMPO_DO_CAMINHO[ferramenta]!];
  if (typeof valor !== "string" || !valor) return false;
  return !amb.raizDoCofre || relativoAoCofre(valor, amb.raizDoCofre) === null;
}

/**
 * Uma ferramenta de leitura (Read, Grep, Glob) que alcança fora do cofre? Depois de ler um conector, isso espera o ok:
 * um e-mail não manda ler `~/.ssh` e pôr no próximo envio. A resposta grande de um conector que o Claude Code guardou
 * (`tool-results/` desta sessão) não conta: é o próprio conector.
 */
export function leForaDoCofre(ferramenta: string, entrada: Record<string, unknown> | undefined, amb: Ambiente): boolean {
  if (ESCREVE.has(ferramenta)) return false;
  const campo = CAMPO_DO_CAMINHO[ferramenta];
  if (!campo) return false;
  for (const k of ferramenta === "Glob" ? ["pattern"] : ferramenta === "Grep" ? ["glob"] : []) {
    const p = entrada?.[k];
    if (typeof p === "string" && padraoSaiDoCofre(p)) return true;
  }
  const valor = entrada?.[campo];
  if (typeof valor !== "string" || !valor) return false; // sem caminho = o cofre
  if (!amb.raizDoCofre) return true;
  if (relativoAoCofre(valor, amb.raizDoCofre) !== null) return false;
  return !(ferramenta === "Read" && amb.sessao && respostaGuardadaPeloClaudeCode(valor, amb.raizDoCofre, homedir(), amb.sessao));
}

/** A decisão completa, com o motivo. */
export function decidirCom(
  origem: Origem,
  ferramenta: string,
  c: ColunasDePermissao,
  entrada?: Record<string, unknown>,
  amb: Ambiente = {},
): Decisao {
  const trava = travaDeCaminho(ferramenta, entrada, amb);
  if (trava) return { veredito: "negar", motivo: trava };
  const foraDaEscrita = escritaForaDoPermitido(ferramenta, entrada, c, amb);
  if (foraDaEscrita) return { veredito: "negar", motivo: foraDaEscrita };
  const col = colunaDe(ferramenta, c, entrada, amb);
  if (col === "nunca") return { veredito: "negar", motivo: "Bloqueado para esta skill." };
  // a única trava que fica num pedido seu, contra a injeção: um e-mail lido não manda rodar comando nem escrever fora
  if (amb.leuDeConector && (ESPERAM_DEPOIS_DE_CONECTOR.has(ferramenta) || escreveForaDoCofre(ferramenta, entrada, amb) || leForaDoCofre(ferramenta, entrada, amb))) {
    return {
      veredito: "esperar",
      motivo:
        "Esta conversa leu conteúdo de um conector (e-mail, agenda…): rodar comando, ler ou escrever fora do cofre, registrar um app, abrir um túnel ou mudar os dados de um app pede o seu ok.",
    };
  }
  if (col === "livre") return { veredito: "liberar" };
  if (FERRAMENTAS_DE_PUBLICAR.has(ferramenta)) return { veredito: "esperar", motivo: "Publicar sempre passa pela revisão de privacidade." };
  // uma sugestão é um clique num cartão que o Claude escreveu: o que muda o LifeOS ou exclui (NUNCA_LIVRES) espera o ok
  if (origem === "sugestao" && NUNCA_LIVRES.has(ferramenta)) return { veredito: "esperar", motivo: "Numa sugestão, o que exclui ou muda o LifeOS pede o seu ok." };
  if (FERRAMENTAS_DE_TERMINAL.has(ferramenta) && origem !== "voce") {
    return { veredito: "esperar", motivo: "O terminal só roda sem perguntar num pedido seu: numa sugestão, rotina ou tarefa, cada comando pede o seu ok." };
  }
  return origem === "voce" || origem === "sugestao" ? { veredito: "liberar" } : { veredito: "esperar" };
}

export function decidir(origem: Origem, ferramenta: string, c: ColunasDePermissao, entrada?: Record<string, unknown>, amb: Ambiente = {}): Veredito {
  return decidirCom(origem, ferramenta, c, entrada, amb).veredito;
}
