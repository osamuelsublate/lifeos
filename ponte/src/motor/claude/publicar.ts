import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { analisarNota, escreverNota } from "../../cofre/formato.ts";
import type { Autor, ServicoCofre } from "../../contrato/servicos.ts";
import type { Banco } from "../../db/index.ts";
import { conflito, invalido, naoAchou } from "../../nucleo/erros.ts";

/**
 * Publicar e despublicar um artefato (decisão do usuário, 28/11/2026): um gist **secreto** pelo `gh` do próprio
 * usuário. O handler de `mcp__lifeos__publicar_artefato` só roda depois da revisão aprovada em Aprovações.
 *
 * `gh gist create` já cria secreto por padrão (o `gh` instalado não tem `--secret`; só `--public`, que nunca usamos).
 * O link e a versão ficam em `artefato.md`: `publicado: <url>` e `publicado_versao: N` (schema `Artefato`).
 *
 * O id de cada gist que a ponte cria fica no SQLite (`publicacoes`, migração 210). Despublicar é ação da tela (tipo A,
 * `POST /api/artefatos/:slug/despublicar`; o clique é o ok), nunca do Claude, e apaga **só os gists dessa tabela**:
 * nunca o que a nota indicar, porque a nota pode ter sido editada (revisão de 28/11).
 */

export type Executor = (cmd: string, args: string[], op?: { cwd?: string; timeout?: number }) => Promise<{ stdout: string; stderr: string }>;

const execFileP = promisify(execFile);
export const executorPadrao: Executor = async (cmd, args, op) => {
  const r = await execFileP(cmd, args, { cwd: op?.cwd, timeout: op?.timeout ?? 60_000, encoding: "utf8" });
  return { stdout: String(r.stdout), stderr: String(r.stderr) };
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface DependenciasDePublicar {
  raiz: string;
  exec: Executor;
  cofre?: ServicoCofre;
  autor?: Autor;
  /** Onde fica o id dos gists que a ponte criou. Sem ele, publicar não guarda e despublicar recusa. */
  db?: Banco;
}

/** `https://gist.github.com/fulano/abc123` → `abc123`. */
export function idDoGist(url: string): string | null {
  const m = /^https:\/\/gist\.github\.com\/(?:[A-Za-z0-9-]+\/)?([0-9a-zA-Z]+)\/?$/.exec(url.trim());
  return m ? m[1]! : null;
}

async function lerCompanheira(d: DependenciasDePublicar, slug: string) {
  if (!SLUG.test(slug)) throw invalido(`Slug inválido: "${slug}".`);
  const caminho = `artefatos/${slug}/artefato.md`;
  const abs = join(d.raiz, caminho);
  if (!existsSync(abs)) throw naoAchou(`O artefato "${slug}" não existe (falta ${caminho}).`);
  return { caminho, abs, nota: analisarNota(await readFile(abs, "utf8")) };
}

async function gravarCompanheira(d: DependenciasDePublicar, caminho: string, abs: string, nota: { fm: Record<string, unknown>; corpo: string }) {
  if (d.cofre) await d.cofre.gravarNota(caminho, nota, d.autor);
  else await writeFile(abs, escreverNota(nota), "utf8");
}

/**
 * Publica o retrato revisado: **só o HTML que veio no pedido** (o que a pessoa viu e aprovou na prévia), gravado como
 * `publico-vN.html`. Não há caminho que publique o `vN.html` cru nem um arquivo já gravado sem o conteúdo na prévia
 * (revisão de 28/11).
 */
export async function publicarArtefato(
  d: DependenciasDePublicar,
  p: { slug: string; versao?: number; html: string },
): Promise<{ url: string; versao: number; arquivo: string }> {
  if (typeof p.html !== "string" || !p.html.trim()) throw new Error("O retrato revisado veio vazio.");
  if (Buffer.byteLength(p.html, "utf8") > 5 * 1024 * 1024) throw new Error("O retrato passa de 5 MB.");
  const { caminho, abs, nota } = await lerCompanheira(d, p.slug);
  const versao = p.versao ?? (typeof nota.fm.versao === "number" ? nota.fm.versao : 1);
  const arquivo = `artefatos/${p.slug}/publico-v${versao}.html`;
  if (d.cofre) await d.cofre.gravarTexto(arquivo, p.html, d.autor);
  else await writeFile(join(d.raiz, arquivo), p.html, "utf8");
  const titulo = typeof nota.fm.titulo === "string" ? nota.fm.titulo : p.slug;
  const { stdout } = await d.exec("gh", ["gist", "create", join(d.raiz, arquivo), "--desc", `${titulo} (v${versao})`], { cwd: d.raiz });
  const url = stdout.split(/\s+/).find((s) => /^https:\/\/gist\.github\.com\/\S+$/.test(s));
  if (!url) throw new Error("O gh não devolveu o link do gist. Confira `gh auth status`.");
  const gist = idDoGist(url);
  if (gist && d.db) {
    d.db
      .prepare("INSERT INTO publicacoes (gist, slug, url, versao, criada, removida) VALUES (?, ?, ?, ?, ?, NULL) ON CONFLICT(gist) DO UPDATE SET slug = excluded.slug, url = excluded.url, versao = excluded.versao, removida = NULL")
      .run(gist, p.slug, url, versao, Date.now());
  }
  nota.fm.publicado = url;
  nota.fm.publicado_versao = versao;
  await gravarCompanheira(d, caminho, abs, nota);
  return { url, versao, arquivo };
}

/** Tira do ar os gists que a ponte criou para este artefato (e só eles) e volta `publicado` para `false`. */
export async function despublicarArtefato(d: DependenciasDePublicar, slug: string): Promise<{ urls: string[] }> {
  const { caminho, abs, nota } = await lerCompanheira(d, slug);
  if (!d.db) throw conflito("Sem o registro das publicações, a ponte não sabe qual gist ela criou: nada foi apagado.");
  const linhas = d.db.prepare("SELECT gist, url FROM publicacoes WHERE slug = ? AND removida IS NULL ORDER BY criada").all(slug) as Array<{ gist: string; url: string }>;
  if (!linhas.length) {
    throw conflito(`Não há link do artefato "${slug}" publicado pelo LifeOS. Se a nota aponta para outro gist, tire-o à mão no GitHub.`);
  }
  for (const l of linhas) {
    await d.exec("gh", ["gist", "delete", l.gist, "--yes"], { cwd: d.raiz });
    d.db.prepare("UPDATE publicacoes SET removida = ? WHERE gist = ?").run(Date.now(), l.gist);
  }
  nota.fm.publicado = false;
  nota.fm.publicado_versao = null;
  await gravarCompanheira(d, caminho, abs, nota);
  return { urls: linhas.map((l) => l.url) };
}
