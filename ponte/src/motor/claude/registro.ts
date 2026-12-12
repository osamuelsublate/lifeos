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
 *   da conversa retomar a sessão;
 * - a sessão que sucede outra, se o Claude Code der um id novo à conversa (o compacto diário confere o id que volta do
 *   `/compact`; pela documentação do SDK ele continua o mesmo, só um `forkSession` daria outro).
 */

export interface UltimoInicio {
  versao: string | null;
  /** Todas as `tools` do init (embutidas, `mcp__lifeos__…`, conectores do claude.ai e do `.mcp.json`). */
  ferramentas?: string[];
  conectores: string[];
  servidores: ServidorMcp[];
  skills: string[];
  em: string;
  /** Quando a descoberta (que espera os conectores do claude.ai) rodou por último; o init não muda isto. */
  descobertoEm?: string;
}

/** Um servidor (ou ferramenta) dos conectores do claude.ai: `claude.ai Google Calendar` / `mcp__claude_ai_…`. */
export const ehDoClaudeAi = (nome: string) => /^claude[.\s_-]ai[.\s_-]/i.test(nome);

const nomeNormal = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");

/**
 * Junta o que se sabe dos conectores do claude.ai com o que chegou agora (um `system/init` de execução, ou a
 * descoberta). O Claude Code carrega esses conectores **depois** de começar: o init costuma vir sem eles, ou com eles
 * `pending`, e a descoberta pode desistir antes de vê-los. Servidor a servidor:
 * - o que chegou com um estado de verdade (não `pending`) vale, com as ferramentas que chegaram (`needs-auth` fica sem);
 * - o que chegou `pending`, ou não chegou numa lista que não é definitiva, fica como estava (com as ferramentas);
 * - numa lista definitiva (algum do claude.ai com estado de verdade), o que não veio saiu da conta e some.
 *
 * `escondida`: o que a execução tirou do Claude (`disallowedTools`). O init só lista o que a execução enxerga: a
 * conversa não vê o `delete_event`, o espelho não vê as de escrita, o lote não vê as de leitura. Sem isto, cada init
 * gravava esse recorte como "o que o conector tem", e o `delete_event` sumia da lista; aí o lote de apagar abria sem
 * ele e a trava recusava (uso real, 30/11). Uma ferramenta escondida que se sabia continua sabida.
 */
export function mesclarInicio(
  antes: UltimoInicio | null | undefined,
  novo: UltimoInicio,
  escondida: (ferramenta: string) => boolean = () => false,
): UltimoInicio {
  if (!antes) return novo;
  const doClaudeAi = (l: ServidorMcp[]) => new Map(l.filter((s) => ehDoClaudeAi(s.name)).map((s) => [s.name, s]));
  const novos = doClaudeAi(novo.servidores);
  const velhos = doClaudeAi(antes.servidores);
  const definitiva = [...novos.values()].some((s) => s.status !== "pending");
  const ferramentasDe = (lista: string[], nome: string) => lista.filter((t) => t.startsWith(`mcp__${nomeNormal(nome)}__`));
  const servidores: ServidorMcp[] = novo.servidores.filter((s) => !ehDoClaudeAi(s.name));
  const ferramentas: string[] = (novo.ferramentas ?? []).filter((t) => !t.startsWith("mcp__claude_ai_"));
  const conectores: string[] = [];
  for (const nome of new Set([...velhos.keys(), ...novos.keys()])) {
    const n = novos.get(nome);
    const v = velhos.get(nome);
    let s: ServidorMcp | undefined;
    let t: string[] = [];
    if (n && n.status !== "pending") {
      const vistas = ferramentasDe([...(novo.ferramentas ?? []), ...novo.conectores], nome);
      // só um servidor conectado agora guarda as escondidas (num `needs-auth`, nada vale)
      const guardadas = n.status === "connected" ? ferramentasDe([...(antes.ferramentas ?? []), ...antes.conectores], nome).filter(escondida) : [];
      [s, t] = [n, [...vistas, ...guardadas].sort()];
    }
    else if (v && (n || !definitiva)) [s, t] = [v, ferramentasDe([...(antes.ferramentas ?? []), ...antes.conectores], nome)];
    else if (n) s = n;
    if (!s) continue;
    servidores.push(s);
    for (const f of new Set(t)) {
      ferramentas.push(f);
      conectores.push(f);
    }
  }
  return { ...novo, servidores, ferramentas, conectores, ...(novo.descobertoEm ?? antes.descobertoEm ? { descobertoEm: novo.descobertoEm ?? antes.descobertoEm } : {}) };
}

interface Dados {
  inicio?: UltimoInicio;
  sessoes: Record<string, Acumulado & { em: string }>;
  /**
   * O que uma sessão do Claude já leu de fora (docs/apps-projeto.md): a conversa do chat retoma a sessão (`resume`), e
   * o e-mail lido numa mensagem continua no contexto das seguintes. A marca vale para a sessão, não só para a execução.
   */
  marcas?: Record<string, MarcasDaSessao & { em: string }>;
  /** A sessão que continua outra (id velho → novo), para quem ainda retoma pelo id velho (o front, a fila). */
  sucessoras?: Record<string, { para: string; em: string }>;
}

export interface MarcasDaSessao {
  /** Leu de um conector (ou de um espelho dele): o terminal e o que sai do cofre param em Aprovações. */
  conector?: boolean;
  /** Leu algo de fora (um conector ou a web): excluir pasta ou app inteiro para em Aprovações. */
  fora?: boolean;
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
        d = {
          ...(lido.inicio ? { inicio: lido.inicio } : {}),
          sessoes: lido.sessoes ?? {},
          ...(lido.marcas ? { marcas: lido.marcas } : {}),
          ...(lido.sucessoras ? { sucessoras: lido.sucessoras } : {}),
        };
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

  /** As marcas de uma sessão (o que ela já leu de fora). */
  marcas(id: string): MarcasDaSessao {
    const m = this.ler().marcas?.[id];
    return { ...(m?.conector ? { conector: true } : {}), ...(m?.fora ? { fora: true } : {}) };
  }

  /** Acrescenta marcas à sessão (nunca tira). Só grava quando muda. */
  marcar(id: string, m: MarcasDaSessao) {
    if (!id || (!m.conector && !m.fora)) return;
    const d = this.ler();
    const antes = d.marcas?.[id];
    const conector = !!(antes?.conector || m.conector);
    const fora = !!(antes?.fora || m.fora || m.conector);
    if (antes && !!antes.conector === conector && !!antes.fora === fora) return;
    d.marcas = { ...(d.marcas ?? {}), [id]: { ...(conector ? { conector } : {}), ...(fora ? { fora } : {}), em: new Date().toISOString() } };
    // o limite corta primeiro as marcas só de web; uma de conector só sai com o limite bem maior (uma conversa antiga
    // retomada continua com o e-mail no contexto)
    for (const [so, max] of [[(k: string) => !d.marcas![k]!.conector, MAX_SESSOES], [() => true, MAX_SESSOES * 10]] as const) {
      const chaves = Object.keys(d.marcas).filter(so);
      const sobra = Object.keys(d.marcas).length - max;
      if (sobra <= 0) continue;
      chaves
        .sort((x, y) => (d.marcas![x]!.em < d.marcas![y]!.em ? -1 : 1))
        .slice(0, sobra)
        .forEach((k) => delete d.marcas![k]);
    }
    this.salvar();
  }

  /** A sessão que vale hoje para quem retoma `id` (segue a cadeia de sucessoras; sem nenhuma, o próprio `id`). */
  sucessora(id: string): string {
    const suc = this.ler().sucessoras ?? {};
    let atual = id;
    for (let i = 0; i < 20 && suc[atual] && suc[atual]!.para !== atual; i++) atual = suc[atual]!.para;
    return atual;
  }

  /**
   * A conversa `velha` continua em `nova` (outro id): as marcas passam junto (o que ela leu de fora continua no
   * contexto, resumido) e o acumulado também (a próxima retomada grava só a diferença).
   */
  suceder(velha: string, nova: string) {
    if (!velha || !nova || velha === nova) return;
    const d = this.ler();
    d.sucessoras = { ...(d.sucessoras ?? {}), [velha]: { para: nova, em: new Date().toISOString() } };
    const chaves = Object.keys(d.sucessoras);
    if (chaves.length > MAX_SESSOES) {
      chaves
        .sort((x, y) => (d.sucessoras![x]!.em < d.sucessoras![y]!.em ? -1 : 1))
        .slice(0, chaves.length - MAX_SESSOES)
        .forEach((k) => delete d.sucessoras![k]);
    }
    this.salvar();
    this.marcar(nova, this.marcas(velha));
    const a = d.sessoes[velha];
    if (a) this.gravarSessao(nova, { custo: a.custo, tokens: a.tokens });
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
