import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Acumulado, ServidorMcp } from "./etapas.ts";

/**
 * O pouco que o MotorClaude guarda entre execuções, num JSON na pasta de dados (fora do cofre, nunca no git):
 *
 * - o último `system/init` (versão do Claude Code, conectores descobertos, servidores MCP, skills), que Configurações
 *   → Conectores mostra;
 * - o acumulado de cada sessão (custo e tokens do último `result`), para gravar a diferença quando a próxima mensagem
 *   da conversa retomar a sessão.
 */

export interface UltimoInicio {
  versao: string | null;
  conectores: string[];
  servidores: ServidorMcp[];
  skills: string[];
  em: string;
}

interface Dados {
  inicio?: UltimoInicio;
  sessoes: Record<string, Acumulado & { em: string }>;
}

const MAX_SESSOES = 500;

export class RegistroDoMotor {
  private dados: Dados | null = null;
  constructor(private readonly arquivo: string | null) {}

  private ler(): Dados {
    if (this.dados) return this.dados;
    let d: Dados = { sessoes: {} };
    if (this.arquivo && existsSync(this.arquivo)) {
      try {
        const lido = JSON.parse(readFileSync(this.arquivo, "utf8")) as Partial<Dados>;
        d = { ...(lido.inicio ? { inicio: lido.inicio } : {}), sessoes: lido.sessoes ?? {} };
      } catch {
        /* arquivo corrompido: recomeça (só se perde a diferença de custo da próxima retomada) */
      }
    }
    this.dados = d;
    return d;
  }

  private salvar() {
    if (!this.arquivo || !this.dados) return;
    mkdirSync(dirname(this.arquivo), { recursive: true });
    const tmp = this.arquivo + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.dados, null, 2), { mode: 0o600 });
    renameSync(tmp, this.arquivo);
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

  gravarSessao(id: string, a: Acumulado) {
    const d = this.ler();
    d.sessoes[id] = { ...a, em: new Date().toISOString() };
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
