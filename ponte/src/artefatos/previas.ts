import { randomBytes } from "node:crypto";
import type { Banco } from "../db/index.ts";

/**
 * A prévia de uma publicação (docs/06 Parte 2, prompt §8.8): a tela de Aprovações mostra, num iframe da origem
 * isolada, o `html` exato que está na entrada da aprovação pendente de `mcp__lifeos__publicar_artefato`.
 *
 * O endereço é `http://127.0.0.1:<portaArtefatos>/previa/aprovacao/<token>`. O id da aprovação (`ap-N`) é fácil de
 * adivinhar, então a URL leva um token aleatório (24 bytes) por aprovação, gerado na primeira vez que o app pede a
 * prévia (`GET /api/artefatos/previa/:aprovacao`, com o token da instalação) e guardado no SQLite (migração 600).
 * Outro site aberto na máquina não acha o token, e a origem isolada só responde enquanto a aprovação está pendente.
 */

export const FERRAMENTA_DE_PUBLICAR = "mcp__lifeos__publicar_artefato";

interface Linha {
  id: string;
  execucao: string;
  estado: string;
  entrada: string;
}

/** A aprovação de publicar mais recente, pelo id dela (`ap-3`) ou da execução. */
export function aprovacaoDePublicar(db: Banco, idOuExecucao: string): Linha | null {
  const l = db
    .prepare("SELECT id, execucao, estado, entrada FROM aprovacoes WHERE (id = ? OR execucao = ?) AND ferramenta = ? ORDER BY num DESC LIMIT 1")
    .get(idOuExecucao, idOuExecucao, FERRAMENTA_DE_PUBLICAR) as Linha | undefined;
  return l ?? null;
}

/** O token da prévia de uma aprovação: o mesmo a cada pedido, criado na primeira vez. */
export function tokenDaPrevia(db: Banco, aprovacao: string): string {
  const ja = db.prepare("SELECT token FROM artefatos_previas WHERE aprovacao = ?").get(aprovacao) as { token: string } | undefined;
  if (ja) return ja.token;
  const token = randomBytes(24).toString("base64url");
  db.prepare("INSERT INTO artefatos_previas (aprovacao, token, criada) VALUES (?, ?, ?) ON CONFLICT(aprovacao) DO NOTHING").run(aprovacao, token, Date.now());
  return (db.prepare("SELECT token FROM artefatos_previas WHERE aprovacao = ?").get(aprovacao) as { token: string }).token;
}

/** O `html` da entrada (o retrato revisado), se o token é de uma aprovação de publicar ainda pendente. */
export function htmlDaPrevia(db: Banco, token: string): string | null {
  const p = previaDoToken(db, token);
  return p && p.html ? p.html : null;
}

/**
 * O que o token aponta: `null` se não é de uma publicação pendente; `{ html: null }` se é, mas a entrada não trouxe o
 * HTML (as publicações de exemplo da demonstração e do motor simulado). Nesse caso a origem isolada responde uma página
 * que diz isso, e não 404: o iframe da revisão não vira erro de página.
 */
export function previaDoToken(db: Banco, token: string): { html: string | null } | null {
  let l: Linha | undefined;
  try {
    l = db
      .prepare(
        "SELECT a.id, a.execucao, a.estado, a.entrada FROM artefatos_previas p JOIN aprovacoes a ON a.id = p.aprovacao WHERE p.token = ? AND a.ferramenta = ?",
      )
      .get(token, FERRAMENTA_DE_PUBLICAR) as Linha | undefined;
  } catch {
    return null;
  }
  if (!l || l.estado !== "pendente") return null;
  try {
    const e = JSON.parse(l.entrada) as { html?: unknown };
    return { html: typeof e.html === "string" && e.html.trim() ? e.html : null };
  } catch {
    return { html: null };
  }
}
