import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { caminhoProtegidoParaEscrita, FERRAMENTAS_DE_PUBLICAR, FERRAMENTAS_DE_TERMINAL, NUNCA_LIVRES } from "../contrato/aprovacao.ts";
import { ehFerramentaDeApagar } from "../contrato/execucao.ts";
import { VOCE, cofreDe, emFila } from "../dominio/comum.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";

/**
 * Configurações → Permissões: a tabela que edita `permissions` do `.claude/settings.json` do cofre (as regras
 * allow / ask / deny do Claude Code). Três travas:
 *
 * - os `deny` de segurança do LifeOS (o git, a lixeira, `.lifeos/`, `.claude/`, `.mcp.json`, os `CLAUDE.md`, os
 *   segredos) não saem do `deny` nem vão para outra lista. O `Bash` saiu daqui em 11/12/2026 (docs/apps-projeto.md):
 *   o terminal é livre num pedido seu, e quem o para numa rotina é o gancho da ponte (um `deny` no settings ganharia
 *   do gancho e tiraria o terminal de tudo);
 * - nada que peça aprovação sempre (publicar, pagar, as ferramentas do LifeOS que mudam o próprio LifeOS, apagar de
 *   um conector, um curinga que as cobriria, escrever num caminho protegido) entra em `allow`: uma regra `allow` do
 *   settings passa por cima do `canUseTool`, e a parada em Aprovações deixaria de acontecer;
 * - um `settings.json` que não dá para ler dá 409 e nada é gravado (regravar do zero apagaria as regras da pessoa).
 */

export const SETTINGS = ".claude/settings.json";

/** Os `deny` do `cofre-modelo/.claude/settings.json` que protegem o LifeOS. */
export const DENY_DE_SEGURANCA = [
  "Read(./.env*)",
  "Read(~/.config/lifeos/**)",
  "Edit(/.git/**)",
  "Edit(/.lixeira/**)",
  "Edit(/.lifeos/**)",
  "Edit(/.claude/settings*.json)",
  "Edit(/.claude/**)",
  "Edit(/.mcp.json)",
  "Edit(/CLAUDE.md)",
  "Edit(/**/CLAUDE.md)",
] as const;
const PROTEGIDAS = new Set<string>(DENY_DE_SEGURANCA);

const PAGAR = /(^|_)(pay|payment|payments|pagar|pagamento|transfer|transferir|pix|boleto|checkout|purchase|comprar|order)(_|$)/i;

/** Por que esta regra não pode ficar em `allow` (ou `null`, se pode). */
export function motivoParaNaoLiberar(regra: string): string | null {
  const r = regra.trim();
  const m = /^([^(]+)(?:\((.*)\))?$/.exec(r);
  if (!m) return `${r}: regra ilegível`;
  const nome = m[1]!.trim();
  const arg = m[2];
  if (PROTEGIDAS.has(r)) return `${r} é uma proteção do LifeOS: fica sempre em deny`;
  if (FERRAMENTAS_DE_TERMINAL.has(nome) || nome.startsWith("Bash"))
    return `${r}: o terminal não fica livre por regra (num pedido seu ele já roda; numa rotina, cada comando para em Aprovações)`;
  if (nome === "*" || nome.endsWith("__*") || nome === "mcp__*" || (nome.includes("*") && nome.startsWith("mcp__")))
    return `${r}: um curinga liberaria também o que pede aprovação (publicar, pagar, mudar o LifeOS). Liste cada ferramenta`;
  if (FERRAMENTAS_DE_PUBLICAR.has(nome)) return `${r}: publicar sempre passa pela revisão de privacidade em Aprovações`;
  if (NUNCA_LIVRES.has(nome)) return `${r}: muda o próprio LifeOS (regras, apps, skills) e sempre pede aprovação`;
  if (nome.startsWith("mcp__") && ehFerramentaDeApagar(nome)) return `${r}: apagar por um conector nunca fica livre`;
  if (nome.startsWith("mcp__") && PAGAR.test(nome.replace(/^mcp__.+?__/, ""))) return `${r}: pagar pede aprovação sempre e não pode ser liberado`;
  if ((nome === "Edit" || nome === "Write" || nome === "MultiEdit" || nome === "NotebookEdit") && arg !== undefined) {
    const caminho = arg.trim().replace(/^\.?\/+/, "");
    if (caminho.split("/").includes("..")) return `${r}: caminho com ..`;
    // `/**` (o cofre inteiro, como o cofre-modelo traz) é aceito: os deny de segurança e a trava de caminho seguem valendo
    if (caminho !== "**" && caminhoProtegidoParaEscrita(caminho.replace(/\/\*\*$|\/\*$/, ""))) return `${r}: caminho protegido do LifeOS`;
  }
  return null;
}

export interface Permissoes {
  legivel: true;
  allow: string[];
  ask: string[];
  deny: string[];
  /** Os `deny` de segurança (travados na tela). */
  protegidas: string[];
}

const regra = z.string().trim().min(1).max(300).regex(/^[^\n\r]+$/, "uma regra por linha");
export const PedidoDePermissoes = z
  .object({ allow: z.array(regra).max(500).optional(), ask: z.array(regra).max(500).optional(), deny: z.array(regra).max(500).optional() })
  .strict();

const ilegivel = () =>
  new ErroDaPonte(
    409,
    "settings_ilegivel",
    "Não consegui ler o .claude/settings.json do cofre (o JSON está quebrado). Corrija o arquivo, ou volte a versão pelo histórico: nada foi mudado.",
  );
const recusa = (m: string) => new ErroDaPonte(422, "permissao_recusada", m);

/** O `settings.json` inteiro (para regravar sem perder as outras chaves). Lança 409 se não dá para ler. */
function lerSettings(ctx: Contexto): Record<string, unknown> {
  const arq = join(ctx.config.pastaDoCofre, SETTINGS);
  if (!existsSync(arq)) return {};
  const texto = readFileSync(arq, "utf8");
  if (!texto.trim()) return {};
  let v: unknown;
  try {
    v = JSON.parse(texto);
  } catch {
    throw ilegivel();
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw ilegivel();
  const p = (v as Record<string, unknown>).permissions;
  if (p !== undefined && (!p || typeof p !== "object" || Array.isArray(p))) throw ilegivel();
  for (const k of ["allow", "ask", "deny"]) {
    const l = (p as Record<string, unknown> | undefined)?.[k];
    if (l !== undefined && (!Array.isArray(l) || l.some((x) => typeof x !== "string"))) throw ilegivel();
  }
  return v as Record<string, unknown>;
}

const listaDe = (s: Record<string, unknown>, k: string) => ((s.permissions as Record<string, unknown> | undefined)?.[k] as string[] | undefined) ?? [];

export function lerPermissoes(ctx: Contexto): Permissoes | { legivel: false; mensagem: string; protegidas: string[] } {
  try {
    const s = lerSettings(ctx);
    return { legivel: true, allow: listaDe(s, "allow"), ask: listaDe(s, "ask"), deny: listaDe(s, "deny"), protegidas: [...DENY_DE_SEGURANCA] };
  } catch (e) {
    if (e instanceof ErroDaPonte && e.status === 409) return { legivel: false, mensagem: e.message, protegidas: [...DENY_DE_SEGURANCA] };
    throw e;
  }
}

/** Grava as listas pedidas (as que não vieram ficam como estão). */
export function gravarPermissoes(ctx: Contexto, corpo: unknown): Promise<Permissoes> {
  const pedido = PedidoDePermissoes.parse(corpo ?? {});
  return emFila("settings-do-cofre", async () => {
    const s = lerSettings(ctx);
    const atual = { allow: listaDe(s, "allow"), ask: listaDe(s, "ask"), deny: listaDe(s, "deny") };
    const novo = {
      allow: [...new Set(pedido.allow ?? atual.allow)],
      ask: [...new Set(pedido.ask ?? atual.ask)],
      deny: [...new Set(pedido.deny ?? atual.deny)],
    };
    // 1. os deny de segurança não saem nem mudam de lista
    const tirados = DENY_DE_SEGURANCA.filter((r) => atual.deny.includes(r) && !novo.deny.includes(r));
    if (tirados.length) throw recusa(`Não dá para tirar ${tirados.join(", ")} do deny: ${tirados.length > 1 ? "são proteções" : "é uma proteção"} do LifeOS (o Claude nunca mexe no git, na lixeira, na configuração do LifeOS nem nas regras).`);
    for (const k of ["allow", "ask"] as const) {
      const mal = novo[k].filter((r) => PROTEGIDAS.has(r));
      if (mal.length) throw recusa(`${mal.join(", ")}: ${mal.length > 1 ? "são proteções" : "é uma proteção"} do LifeOS e fica${mal.length > 1 ? "m" : ""} sempre em deny.`);
    }
    // 2. nada que pede aprovação entra em allow (só o que entrou agora: o que já estava lá, a pessoa escreveu à mão)
    for (const r of novo.allow) {
      if (atual.allow.includes(r)) continue;
      const motivo = motivoParaNaoLiberar(r);
      if (motivo) throw recusa(`Não ficou livre: ${motivo}.`);
    }
    // 3. uma regra numa lista só
    const vistas = new Map<string, string>();
    for (const k of ["deny", "ask", "allow"] as const)
      for (const r of novo[k]) {
        if (vistas.has(r)) throw recusa(`${r} está em ${vistas.get(r)} e em ${k}: escolha uma.`);
        vistas.set(r, k);
      }
    // as proteções que faltavam (um settings antigo) entram junto
    for (const r of DENY_DE_SEGURANCA) if (!novo.deny.includes(r)) novo.deny.push(r);

    const permissions = { ...((s.permissions as Record<string, unknown> | undefined) ?? {}), allow: novo.allow, ask: novo.ask, deny: novo.deny };
    await cofreDe(ctx).gravarTexto(SETTINGS, JSON.stringify({ ...s, permissions }, null, 2) + "\n", VOCE);
    const r: Permissoes = { legivel: true, ...novo, protegidas: [...DENY_DE_SEGURANCA] };
    ctx.eventos.mudou({ recurso: "config", id: "permissoes", op: "mudou", dado: r });
    return r;
  });
}
