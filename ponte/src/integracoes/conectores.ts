import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { OperacaoDeAcao } from "../contrato/acoes.ts";
import { ehFerramentaDeApagar } from "../contrato/execucao.ts";
import type { ConectoresDescobertos, ServicoCofre } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";

/**
 * Os conectores, do ponto de vista da ponte. A ponte não fala com o Google: quem fala é o Claude, pelos conectores do
 * claude.ai (`mcp__claude_ai_<servidor>__<ferramenta>`) e pelos servidores do `.mcp.json` do cofre. A ponte só:
 *
 * - sabe quais ferramentas existem (a lista do `system/init`, pelo serviço `conectores:descobertos` do motor);
 * - sabe quais o usuário desligou (o `.claude/settings.json` do cofre);
 * - escolhe as ferramentas que um lote de ações precisa (o mínimo, para `extra.ferramentas`).
 *
 * Formato do `settings.json` (conferido em https://code.claude.com/docs/en/settings.md e /mcp.md, 28/11/2026):
 * - `deniedMcpServers: [{ serverName: "claude.ai Gmail" }]` bloqueia um servidor pelo nome de exibição (vale em
 *   qualquer arquivo de configuração; o `/mcp` grava os conectores do claude.ai como "claude.ai <Nome>");
 * - `disabledMcpjsonServers: ["nome"]` / `enabledMcpjsonServers: ["nome"]` recusam/aprovam servidores do `.mcp.json`;
 * - `permissions.deny: ["mcp__<servidor>__*"]` tira as ferramentas do servidor do contexto do Claude.
 * A ponte grava as duas formas (servidor e permissão) ao desligar, e tira as duas ao ligar.
 */

export type RecursoDeConector = "agenda" | "email";
export type Acesso = "leitura" | "escrita";

export interface FerramentaDoConector {
  /** O nome curto (`search_threads`). */
  nome: string;
  /** O nome completo (`mcp__claude_ai_Gmail__search_threads`). */
  completo: string;
  acesso: Acesso;
}

export interface Conector {
  /** O prefixo das ferramentas (`claude_ai_Gmail`, `google-agenda`). É o `:id` das rotas. */
  id: string;
  /** Como aparece para a pessoa ("Gmail", "Google Agenda", o nome do `.mcp.json`). */
  nome: string;
  /** `claude.ai` (conector da conta) ou `mcp.json` (servidor do cofre). */
  origem: "claude.ai" | "mcp.json";
  /** O tipo da legenda de Configurações: oficial · API · local · não oficial. */
  tipo: "oficial" | "API" | "local" | "não oficial";
  /** O nome que o Claude Code usa para o servidor (`claude.ai Gmail`, ou a chave do `.mcp.json`). */
  servidor: string;
  ligado: boolean;
  /** `conectado` (o Claude viu as ferramentas), `desligado`, `nao_visto` (configurado, mas o Claude ainda não viu). */
  /** `precisa_autorizar`/`com_erro`: o Claude Code vê o conector do claude.ai, mas sem ferramentas (autorize lá). */
  estado: "conectado" | "desligado" | "nao_visto" | "precisa_autorizar" | "com_erro";
  ferramentas: FerramentaDoConector[];
  recursos: RecursoDeConector[];
  permite: string[];
}

export const NOME_DO_RECURSO: Record<RecursoDeConector, string> = { agenda: "Google Agenda", email: "Gmail" };

export const mensagemSemConector = (r: RecursoDeConector) =>
  `Conecte o ${NOME_DO_RECURSO[r]} no Claude: claude.ai → Configurações → Conectores.`;

export const ORIENTACAO =
  "O LifeOS usa os conectores da sua conta do Claude. Para ligar o Google Agenda ou o Gmail: claude.ai → Configurações → " +
  "Conectores. Na próxima execução do Claude, eles aparecem aqui.";

/** `mcp__srv__ferramenta` → `{ servidor, nome }`. O servidor vai até o primeiro `__`. */
export function separar(completo: string): { servidor: string; nome: string } | null {
  if (!completo.startsWith("mcp__")) return null;
  const resto = completo.slice(5);
  const i = resto.indexOf("__");
  if (i <= 0 || i + 2 >= resto.length) return null;
  return { servidor: resto.slice(0, i), nome: resto.slice(i + 2) };
}

const LEITURA = new Set(
  "list get search read find fetch query lookup view show describe count download retrieve check whoami profile free busy freebusy suggest me info".split(" "),
);
const ESCRITA = new Set(
  ("create insert add new update patch edit modify move delete remove trash untrash send reply forward draft drafts archive " +
    "unarchive label labels mark star unstar write set put post upload cancel respond accept decline invite share copy rename " +
    "clear empty apply change schedule snooze").split(" "),
);

const tokens = (nome: string) =>
  nome
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .split(/[_\-\s.]+/)
    .map((t) => t.toLowerCase())
    .filter(Boolean);

/** Leitura ou escrita, pelo nome: o primeiro verbo decide; na dúvida, escrita (o lado seguro). */
export function acessoDe(nome: string): Acesso {
  const t = tokens(nome);
  const primeiro = t[0] ?? "";
  if (LEITURA.has(primeiro)) return "leitura";
  if (ESCRITA.has(primeiro)) return "escrita";
  if (t.some((x) => ESCRITA.has(x))) return "escrita";
  if (t.some((x) => LEITURA.has(x))) return "leitura";
  return "escrita";
}

/** Que recurso do LifeOS um servidor atende, pelo nome. */
export function recursosDoServidor(id: string): RecursoDeConector[] {
  const r: RecursoDeConector[] = [];
  if (/calendar|agenda|calend/i.test(id)) r.push("agenda");
  if (/gmail|e-?mail|mail|correio/i.test(id)) r.push("email");
  return r;
}

const ehClaudeAi = (id: string) => id.startsWith("claude_ai_");

/** `claude_ai_Google_Calendar` → `claude.ai Google Calendar` (como o `/mcp` grava em `disabledMcpServers`). */
export const nomeDoServidorClaudeAi = (id: string) => "claude.ai " + id.slice("claude_ai_".length).replace(/_/g, " ");

function nomeDeExibicao(id: string): string {
  const base = ehClaudeAi(id) ? id.slice("claude_ai_".length).replace(/_/g, " ") : id;
  if (/google.?calendar/i.test(base)) return "Google Agenda";
  if (/gmail/i.test(base)) return "Gmail";
  return base;
}

/** O que a linha do conector diz que ele permite, a partir das ferramentas. */
function permite(fs: FerramentaDoConector[]): string[] {
  const nomes = fs.map((f) => f.nome.toLowerCase());
  const tem = (re: RegExp) => nomes.some((n) => re.test(n));
  const p: string[] = [];
  if (fs.some((f) => f.acesso === "leitura")) p.push("ler");
  if (tem(/draft/)) p.push("criar rascunhos");
  if (tem(/create|insert|add/) && !tem(/^create_draft$/)) p.push("criar");
  if (tem(/update|patch|modify|move|label|archive/)) p.push("mudar");
  if (tem(/send/)) p.push("enviar (com aprovação em rotinas)");
  if (tem(/delete|remove|trash/)) p.push("apagar");
  return p;
}

/** Normaliza um nome do `.mcp.json` para o prefixo que as ferramentas usam. */
export const prefixoDoMcpJson = (nome: string) => nome.replace(/[^A-Za-z0-9_-]/g, "_");

const CHAVE_DOS_DENY = "integracoes:deny_do_lifeos";

interface Configuracoes {
  settings: Record<string, unknown>;
  mcp: Record<string, { command?: string; url?: string; type?: string }>;
}

export class Conectores {
  constructor(private readonly ctx: Contexto) {}

  private get raiz() {
    return this.ctx.config.pastaDoCofre;
  }

  /** As ferramentas do último `system/init` (vazia se o motor ainda não registrou o serviço). */
  descobertas(): { ferramentas: string[]; servidores: Array<{ name: string; status: string }>; atualizadoEm: number | null } {
    const s = this.ctx.servicos.get("conectores:descobertos") as ConectoresDescobertos | undefined;
    if (!s) return { ferramentas: [], servidores: [], atualizadoEm: null };
    try {
      return { ferramentas: [...new Set(s.ferramentas())], servidores: s.servidores?.() ?? [], atualizadoEm: s.atualizadoEm ?? null };
    } catch {
      return { ferramentas: [], servidores: [], atualizadoEm: null };
    }
  }

  private lerJson(rel: string): Record<string, unknown> {
    const arq = join(this.raiz, rel);
    if (!existsSync(arq)) return {};
    try {
      const v = JSON.parse(readFileSync(arq, "utf8")) as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  configuracoes(): Configuracoes {
    const settings = this.lerJson(".claude/settings.json");
    const mcpJson = this.lerJson(".mcp.json");
    const mcp = (mcpJson.mcpServers && typeof mcpJson.mcpServers === "object" ? mcpJson.mcpServers : {}) as Configuracoes["mcp"];
    return { settings, mcp };
  }

  /** Se o usuário desligou o servidor no `settings.json` do cofre. */
  private desligado(id: string, origem: Conector["origem"], servidor: string, c: Configuracoes): boolean {
    const s = c.settings;
    const negados = Array.isArray(s.deniedMcpServers) ? (s.deniedMcpServers as Array<Record<string, unknown>>) : [];
    if (negados.some((n) => n && (n.serverName === servidor || n.serverName === id))) return true;
    // o que o `/mcp` grava ao desligar um servidor (só lemos; a ponte grava em `deniedMcpServers`)
    if (Array.isArray(s.disabledMcpServers) && (s.disabledMcpServers as unknown[]).includes(servidor)) return true;
    const denyBruto = (s.permissions as Record<string, unknown> | undefined)?.deny;
    const deny = Array.isArray(denyBruto) ? (denyBruto as unknown[]) : [];
    if (deny.some((r) => r === `mcp__${id}__*` || r === `mcp__${id}`)) return true;
    if (origem === "mcp.json") {
      const off = Array.isArray(s.disabledMcpjsonServers) ? (s.disabledMcpjsonServers as unknown[]) : [];
      if (off.includes(servidor)) return true;
    }
    return false;
  }

  /** Todos os conectores: os descobertos (agrupados por servidor) e os do `.mcp.json`, com o estado. */
  listar(): Conector[] {
    const c = this.configuracoes();
    const porServidor = new Map<string, FerramentaDoConector[]>();
    const descobertas = this.descobertas();
    // os do claude.ai que o Claude Code vê sem ferramentas (precisam de autorização lá) também aparecem
    const estadoDoClaudeAi = new Map<string, string>();
    for (const sv of descobertas.servidores) {
      const id = String(sv.name ?? "").replace(/[^A-Za-z0-9_-]/g, "_");
      if (ehClaudeAi(id)) estadoDoClaudeAi.set(id, String(sv.status ?? ""));
    }
    for (const completo of descobertas.ferramentas) {
      const p = separar(completo);
      if (!p || p.servidor === "lifeos") continue; // o servidor interno do LifeOS não é conector
      const l = porServidor.get(p.servidor) ?? [];
      l.push({ nome: p.nome, completo, acesso: acessoDe(p.nome) });
      porServidor.set(p.servidor, l);
    }
    const doMcp = new Map(Object.keys(c.mcp).map((nome) => [prefixoDoMcpJson(nome), nome]));
    const ids = new Set([...porServidor.keys(), ...doMcp.keys(), ...estadoDoClaudeAi.keys()]);
    ids.delete("lifeos");
    const lista: Conector[] = [];
    for (const id of ids) {
      const ferramentas = (porServidor.get(id) ?? []).sort((a, b) => a.nome.localeCompare(b.nome));
      const nomeMcp = doMcp.get(id);
      const origem: Conector["origem"] = ehClaudeAi(id) || !nomeMcp ? "claude.ai" : "mcp.json";
      const servidor = origem === "claude.ai" ? (ehClaudeAi(id) ? nomeDoServidorClaudeAi(id) : id) : nomeMcp!;
      const cfg = nomeMcp ? c.mcp[nomeMcp] : undefined;
      const ligado = !this.desligado(id, origem, servidor, c);
      lista.push({
        id,
        nome: origem === "mcp.json" ? nomeMcp! : nomeDeExibicao(id),
        origem,
        tipo: origem === "claude.ai" ? "oficial" : cfg?.command ? "local" : "API",
        servidor,
        ligado,
        estado: !ligado
          ? "desligado"
          : ferramentas.length
            ? "conectado"
            : estadoDoClaudeAi.get(id) === "needs-auth"
              ? "precisa_autorizar"
              : estadoDoClaudeAi.get(id) === "failed"
                ? "com_erro"
                : estadoDoClaudeAi.get(id) === "disabled"
                  ? "desligado"
                  : "nao_visto",
        ferramentas,
        recursos: recursosDoServidor(id),
        permite: permite(ferramentas),
      });
    }
    // os da conta primeiro, depois por nome
    return lista.sort((a, b) => (a.origem === b.origem ? a.nome.localeCompare(b.nome) : a.origem === "claude.ai" ? -1 : 1));
  }

  /** O conector ligado, com ferramentas vistas, que atende o recurso (os do claude.ai têm preferência). */
  servidorPara(recurso: RecursoDeConector): Conector | null {
    return this.listar().find((c) => c.recursos.includes(recurso) && c.ligado && c.ferramentas.length > 0) ?? null;
  }

  /**
   * O `settings.json` para regravar. Se ele existe e não dá para ler (JSON quebrado, ou `permissions.deny` que não é
   * lista), 409 e nada se grava: regravar do zero apagaria os `deny` e os ganchos da pessoa.
   */
  private settingsParaGravar(): Record<string, unknown> {
    const arq = join(this.raiz, ".claude", "settings.json");
    if (!existsSync(arq)) return {};
    const ilegivel = () =>
      new ErroDaPonte(
        409,
        "settings_ilegivel",
        "Não consegui ler o .claude/settings.json do cofre (o JSON está quebrado). Corrija o arquivo, ou volte a versão pelo histórico, e tente de novo: nada foi mudado.",
      );
    const texto = readFileSync(arq, "utf8");
    if (!texto.trim()) return {};
    let v: unknown;
    try {
      v = JSON.parse(texto);
    } catch {
      throw ilegivel();
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) throw ilegivel();
    const s = v as Record<string, unknown>;
    const p = s.permissions;
    if (p !== undefined && (!p || typeof p !== "object" || Array.isArray(p))) throw ilegivel();
    const deny = (p as Record<string, unknown> | undefined)?.deny;
    if (deny !== undefined && !Array.isArray(deny)) throw ilegivel();
    return s;
  }

  /** As regras `deny` que o LifeOS pôs ao desligar (só essas ele tira ao ligar). Ficam na tabela `meta`. */
  private postasPeloLifeos(): Set<string> {
    try {
      const l = this.ctx.db.prepare("SELECT valor FROM meta WHERE chave = ?").get(CHAVE_DOS_DENY) as { valor: string } | undefined;
      const v = l ? (JSON.parse(l.valor) as unknown) : [];
      return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  }
  private guardarPostas(s: Set<string>) {
    this.ctx.db
      .prepare("INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
      .run(CHAVE_DOS_DENY, JSON.stringify([...s].sort()));
  }

  /** Liga ou desliga, gravando o `.claude/settings.json` do cofre. Devolve o conector atualizado. */
  async ligar(id: string, ligado: boolean): Promise<Conector | null> {
    const atual = this.listar().find((c) => c.id === id);
    if (!atual) return null;
    const s = this.settingsParaGravar();
    const permissoes = (s.permissions && typeof s.permissions === "object" ? s.permissions : {}) as Record<string, unknown>;
    const regra = `mcp__${id}__*`;
    const postas = this.postasPeloLifeos();
    const denyAtual = (Array.isArray(permissoes.deny) ? permissoes.deny : []) as unknown[];
    if (ligado) {
      // um `deny` da pessoa para este conector fica: quem desligou à mão liga à mão
      const daPessoa = denyAtual.filter((r) => (r === regra && !postas.has(regra)) || r === `mcp__${id}`);
      if (daPessoa.length)
        throw new ErroDaPonte(
          409,
          "desligado_no_settings",
          `Este conector foi desligado à mão no .claude/settings.json do cofre (${daPessoa.join(", ")} em permissions.deny). Tire essa linha de lá para ligar: o LifeOS não mexe no que você escreveu.`,
        );
    }
    const deny = denyAtual.filter((r) => !(r === regra && postas.has(regra)));
    const negados = (Array.isArray(s.deniedMcpServers) ? (s.deniedMcpServers as Array<Record<string, unknown>>) : []).filter(
      (n) => !(n && (n.serverName === atual.servidor || n.serverName === id)),
    );
    const semEste = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x !== atual.servidor) : []);
    const desligados = semEste(s.disabledMcpjsonServers);
    const ligados = semEste(s.enabledMcpjsonServers);

    if (!ligado) {
      if (!deny.includes(regra)) {
        deny.push(regra);
        postas.add(regra);
      }
      if (atual.origem === "claude.ai") negados.push({ serverName: atual.servidor });
      else desligados.push(atual.servidor);
    } else if (atual.origem === "mcp.json") {
      ligados.push(atual.servidor);
    }

    const novo: Record<string, unknown> = { ...s, permissions: { ...permissoes, deny } };
    const por = (k: string, v: unknown[]) => {
      if (v.length) novo[k] = v;
      else delete novo[k];
    };
    por("deniedMcpServers", negados);
    por("disabledMcpjsonServers", desligados);
    por("enabledMcpjsonServers", ligados);
    await this.gravarSettings(novo);
    if (ligado) postas.delete(regra);
    this.guardarPostas(postas);
    return this.listar().find((c) => c.id === id) ?? null;
  }

  private async gravarSettings(obj: Record<string, unknown>) {
    const texto = JSON.stringify(obj, null, 2) + "\n";
    const cofre = this.ctx.servicos.get("cofre") as ServicoCofre | undefined;
    if (cofre) {
      await cofre.gravarTexto(".claude/settings.json", texto, { tipo: "voce" });
      return;
    }
    const arq = join(this.raiz, ".claude", "settings.json");
    mkdirSync(dirname(arq), { recursive: true });
    writeFileSync(arq + ".tmp", texto);
    renameSync(arq + ".tmp", arq);
  }
}

/** Os verbos de escrita que cada operação precisa (o resto das ferramentas de escrita fica de fora do lote). */
const VERBOS_DA_OP: Record<OperacaoDeAcao, string[]> = {
  "evento.criar": ["create", "insert", "add", "new"],
  "evento.mover": ["update", "patch", "edit", "move", "modify", "change"],
  "evento.editar": ["update", "patch", "edit", "modify", "change"],
  "evento.apagar": ["delete", "remove", "cancel", "trash"],
  "agenda.editar": ["update", "patch", "edit", "modify", "change"],
  "email.arquivar": ["modify", "label", "labels", "archive", "move", "update"],
  "email.lido": ["modify", "mark", "label", "labels", "read", "unread", "update"],
  "email.estrela": ["modify", "star", "unstar", "label", "labels", "update"],
  "email.marcador": ["modify", "label", "labels", "update"],
  "email.mover": ["modify", "label", "labels", "move", "update"],
  "email.adiar": ["modify", "label", "labels", "archive", "snooze", "update"],
  "email.rascunho": ["draft", "drafts"],
  "email.enviar": ["send"],
};
/** As operações de e-mail que mandam `remover` (marcadores a tirar). */
const TIRAM_MARCADOR = new Set<OperacaoDeAcao>(["email.arquivar", "email.marcador", "email.mover", "email.adiar"]);
const DESTROI = new Set(["delete", "trash", "destroy", "purge", "wipe", "erase", "apagar", "excluir"]);
/** `remove_label`, `remove_labels_from_thread`: tira marcador, e nada mais. */
function tiraMarcador(f: FerramentaDoConector): boolean {
  const t = tokens(f.nome);
  return t.some((x) => x === "remove" || x === "remover") && t.some((x) => x === "label" || x === "labels") && !t.some((x) => DESTROI.has(x));
}

/** Verbos que só entram quando a operação pede (enviar e apagar nunca vão "de carona" num lote de arquivar). */
const PERIGOSOS = new Set(["send", "delete", "remove", "trash", "forward", "reply"]);

/**
 * As ferramentas do conector que um lote precisa (vão em `extra.ferramentas`, a opção `tools` do SDK, que restringe):
 * só as de escrita cujos verbos casam com as operações. Nada de leitura: a ação já traz os ids, e ler a caixa poria
 * conteúdo de e-mail no contexto do lote. Se nenhuma casar com uma operação, entram as de escrita sem verbo perigoso.
 * Apagar (`ehFerramentaDeApagar`) só entra quando o lote tem `evento.apagar`; enviar, só com `email.enviar`.
 */
export function ferramentasParaOps(c: Conector, ops: OperacaoDeAcao[]): string[] {
  const escolhidas = new Set<string>();
  const escrita = c.ferramentas.filter((f) => f.acesso === "escrita");
  for (const op of new Set(ops)) {
    // tirar um marcador (`remove_label`) não é apagar, mas o nome casa com `ehFerramentaDeApagar` (revisão de 28/11):
    // entra só nas operações que tiram marcador, e só a que fala de marcador sem nenhum verbo de destruir
    if (TIRAM_MARCADOR.has(op)) for (const f of escrita.filter(tiraMarcador)) escolhidas.add(f.completo);
    const verbos = VERBOS_DA_OP[op] ?? [];
    const proibida = (f: FerramentaDoConector) =>
      tokens(f.nome).some((x) => PERIGOSOS.has(x) && !verbos.includes(x)) || (ehFerramentaDeApagar(f.completo) && op !== "evento.apagar");
    const casam = escrita.filter((f) => !proibida(f) && tokens(f.nome).some((x) => verbos.includes(x)));
    const usar = casam.length ? casam : escrita.filter((f) => !proibida(f));
    for (const f of usar) escolhidas.add(f.completo);
  }
  return [...escolhidas].sort();
}
