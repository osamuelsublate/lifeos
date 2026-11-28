import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { analisarNota, escreverNota } from "../../cofre/formato.ts";
import type { Autor, ServicoCofre } from "../../contrato/servicos.ts";

/**
 * Publicar e despublicar um artefato (decisão do usuário, 28/11/2026): um gist **secreto** pelo `gh` do próprio
 * usuário. O handler de `mcp__lifeos__publicar_artefato` só roda depois da revisão aprovada em Aprovações.
 *
 * `gh gist create` já cria secreto por padrão (o `gh` instalado não tem `--secret`; só `--public`, que nunca usamos).
 * O link e a versão ficam em `artefato.md`: `publicado: <url>` e `publicado_versao: N` (schema `Artefato`).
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
}

async function lerCompanheira(d: DependenciasDePublicar, slug: string) {
  if (!SLUG.test(slug)) throw new Error(`Slug inválido: "${slug}".`);
  const caminho = `artefatos/${slug}/artefato.md`;
  const abs = join(d.raiz, caminho);
  if (!existsSync(abs)) throw new Error(`O artefato "${slug}" não existe (falta ${caminho}).`);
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
  nota.fm.publicado = url;
  nota.fm.publicado_versao = versao;
  await gravarCompanheira(d, caminho, abs, nota);
  return { url, versao, arquivo };
}

export async function despublicarArtefato(d: DependenciasDePublicar, slug: string): Promise<{ url: string }> {
  const { caminho, abs, nota } = await lerCompanheira(d, slug);
  const url = nota.fm.publicado;
  if (typeof url !== "string" || !/^https:\/\/gist\.github\.com\//.test(url)) throw new Error(`O artefato "${slug}" não está publicado.`);
  await d.exec("gh", ["gist", "delete", url, "--yes"], { cwd: d.raiz });
  nota.fm.publicado = false;
  nota.fm.publicado_versao = null;
  await gravarCompanheira(d, caminho, abs, nota);
  return { url };
}
