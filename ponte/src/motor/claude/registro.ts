import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Banco } from "../../db/index.ts";
import type { Acumulado, ServidorMcp } from "./etapas.ts";

/**
 * O pouco que o MotorClaude guarda entre execuções, fora do cofre (nunca no git): na tabela `meta` do SQLite (chave
 * `motor-claude`), ou num JSON, ou só em memória (testes). Sobrevive ao reinício da ponte:
 *
 * - o último `system/init` (versão do Claude Code, conectores descobertos, servidores MCP, skills), que Configurações
 *   → Conectores mostra;
 * - o acumulado de cada sessão (custo e tokens do último `result`), para gravar a diferença quando a próxima mensagem
 *   da conversa retomar a sessão.
 */

export interface UltimoInicio {
  versao: string | null;
  /** Todas as `tools` do init (embutidas, `mcp__lifeos__…`, conectores do claude.ai e do `.mcp.json`). */
  ferramentas?: string[];
  conectores: string[];
  servidores: ServidorMcp[];
  skills: string[];
  em: string;
}

/** Um servidor (ou ferramenta) dos conectores do claude.ai: `claude.ai Google Calendar` / `mcp__claude_ai_…`. */
export const ehDoClaudeAi = (nome: string) => /^claude[.\s_-]ai[.\s_-]/i.test(nome);

/**
 * O que gravar de um `system/init` novo. O Claude Code carrega os conectores do claude.ai **depois** de começar, então o
 * init de uma execução costuma vir sem eles: nesse caso os do claude.ai de antes ficam (vieram da descoberta, que
 * espera). Quando o init já traz algum servidor do claude.ai, vale o novo inteiro.
 */
export function mesclarInicio(antes: UltimoInicio | null | undefined, novo: UltimoInicio): UltimoInicio {
  if (!antes || novo.servidores.some((s) => ehDoClaudeAi(s.name))) return novo;
  const servidores = antes.servidores.filter((s) => ehDoClaudeAi(s.name));
  const ferramentas = (antes.ferramentas ?? antes.conectores).filter((t) => t.startsWith("mcp__claude_ai_"));
  if (!servidores.length && !ferramentas.length) return novo;
  return {
    ...novo,
    ferramentas: [...new Set([...(novo.ferramentas ?? []), ...ferramentas])],
    conectores: [...new Set([...novo.conectores, ...antes.conectores])],
    servidores: [...novo.servidores, ...servidores],
  };
}

interface Dados {
  inicio?: UltimoInicio;
  sessoes: Record<string, Acumulado & { em: string }>;
}

const MAX_SESSOES = 500;

/** Onde o registro mora. */
export interface Armazem {
  ler(): string | null;
  gravar(texto: string): void;
}

export function armazemEmArquivo(arquivo: string): Armazem {
  return {
    ler: () => (existsSync(arquivo) ? readFileSync(arquivo, "utf8") : null),
    gravar: (texto) => {
      mkdirSync(dirname(arquivo), { recursive: true });
      const tmp = arquivo + ".tmp";
      writeFileSync(tmp, texto, { mode: 0o600 });
      renameSync(tmp, arquivo);
    },
  };
}

export function armazemNaMeta(db: Banco, chave = "motor-claude"): Armazem {
  return {
    ler: () => (db.prepare("SELECT valor FROM meta WHERE chave = ?").get(chave) as { valor: string } | undefined)?.valor ?? null,
    gravar: (texto) => {
      db.prepare("INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(chave, texto);
    },
  };
}

export class RegistroDoMotor {
  private dados: Dados | null = null;
  /** `null` = só em memória. */
  constructor(private readonly armazem: Armazem | null) {}

  private ler(): Dados {
    if (this.dados) return this.dados;
    let d: Dados = { sessoes: {} };
    try {
      const texto = this.armazem?.ler();
      if (texto) {
        const lido = JSON.parse(texto) as Partial<Dados>;
        d = { ...(lido.inicio ? { inicio: lido.inicio } : {}), sessoes: lido.sessoes ?? {} };
      }
    } catch {
      /* corrompido: recomeça (só se perde a diferença de custo da próxima retomada) */
    }
    this.dados = d;
    return d;
  }

  private salvar() {
    if (this.armazem && this.dados) this.armazem.gravar(JSON.stringify(this.dados));
  }

  inicio(): UltimoInicio | null {
    return this.ler().inicio ?? null;
  }

  gravarInicio(i: UltimoInicio) {
    this.ler().inicio = i;
    this.salvar();
  }

  sessao(id: string): Acumulado {
    const s = this.ler().sessoes[id];
    return s ? { custo: s.custo, tokens: s.tokens } : { custo: 0, tokens: 0 };
  }

  /**
   * Guarda o acumulado da sessão, **o maior valor** de cada campo: depois de um crash o SDK pode recomeçar a conta (um
   * total menor ou zerado), e gravar o menor faria a próxima retomada contar de novo o que já foi contado.
   */
  gravarSessao(id: string, a: Acumulado) {
    const d = this.ler();
    const antes = d.sessoes[id];
    d.sessoes[id] = { custo: Math.max(a.custo, antes?.custo ?? 0), tokens: Math.max(a.tokens, antes?.tokens ?? 0), em: new Date().toISOString() };
    const chaves = Object.keys(d.sessoes);
    if (chaves.length > MAX_SESSOES) {
      chaves
        .sort((x, y) => (d.sessoes[x]!.em < d.sessoes[y]!.em ? -1 : 1))
        .slice(0, chaves.length - MAX_SESSOES)
        .forEach((k) => delete d.sessoes[k]);
    }
    this.salvar();
  }
}
