import type { Autor, ServicoCofre } from "../contrato/servicos.ts";
import { conflito, invalido, naoAchou } from "../nucleo/erros.ts";
import { exigirArtefato, lerVersao, PASTA, type ArtefatoDetalhado } from "./galeria.ts";
import { dadosDasFontes, htmlDaVersao } from "./origem.ts";

/**
 * As ações tipo A de um artefato (docs/07-memoria.md §4.22): o clique vale na hora, sem o Claude.
 * Toda escrita passa pelo `ServicoCofre` (valida, emite `muda`, entra no commit agrupado como sua).
 */

export interface Dependencias {
  raiz: string;
  cofre: ServicoCofre;
  autor: Autor;
  /** `AAAA-MM-DD` de hoje no fuso da ponte. */
  hoje: () => string;
}

const companheira = (slug: string) => `${PASTA}/${slug}/artefato.md`;

async function regravar(d: Dependencias, a: ArtefatoDetalhado, fm: Record<string, unknown>, corpo = a.corpo) {
  await d.cofre.gravarNota(companheira(a.id), { fm: { ...a.fm, ...fm, atualizada: d.hoje() }, corpo }, d.autor);
}

export async function fixar(d: Dependencias, slug: string, fixado: boolean) {
  const a = exigirArtefato(d.raiz, slug);
  if (typeof fixado !== "boolean") throw invalido("Diga fixado: true ou false.");
  await regravar(d, a, { fixado });
  return { slug, fixado };
}

/** Acrescenta a linha no topo de `## Versões` (cria a seção se faltar). */
function comLinhaDeVersao(corpo: string, linha: string): string {
  const linhas = corpo.split("\n");
  const i = linhas.findIndex((l) => /^##\s+Versões\s*$/i.test(l.trim()));
  if (i < 0) return `${corpo.replace(/\s*$/, "")}\n\n## Versões\n${linha}\n`;
  linhas.splice(i + 1, 0, linha);
  return linhas.join("\n");
}

/**
 * Congelar (vivo → retrato): grava o instantâneo das notas de origem em `retrato.json` (a origem isolada passa a
 * injetar ele, e não as notas de hoje) e `vivo: false`, `retrato_de: <hoje>`.
 * Atualizar (retrato → vivo): uma versão nova, sua, cópia da atual, que volta a ler as notas.
 */
export async function trocarModo(d: Dependencias, slug: string, vivo: boolean): Promise<{ slug: string; modo: "vivo" | "retrato"; versao: number; retratoDe: string | null }> {
  if (typeof vivo !== "boolean") throw invalido("Diga vivo: true ou false.");
  const a = exigirArtefato(d.raiz, slug);
  const atual = a.versoes[a.versoes.length - 1]!.n;
  if (!vivo) {
    if (a.modo === "retrato") throw conflito("Este artefato já é um retrato.");
    const dados = dadosDasFontes(d.raiz, a.fontes);
    const hoje = d.hoje();
    await d.cofre.gravarTexto(`${PASTA}/${slug}/retrato.json`, JSON.stringify({ versao: atual, em: hoje, dados }, null, 1) + "\n", d.autor);
    await regravar(d, a, { vivo: false, retrato_de: hoje });
    return { slug, modo: "retrato", versao: atual, retratoDe: hoje };
  }
  if (a.modo === "vivo") throw conflito("Este artefato já é vivo.");
  const html = lerVersao(d.raiz, slug, atual);
  if (html === null) throw naoAchou(`Falta a v${atual}.html.`);
  const n = atual + 1;
  const hoje = d.hoje();
  const nota = "voltou a ser vivo, com as notas de hoje";
  const cabeca = `<!-- artefato: ${slug} · v${n} · ${hoje} · ${nota} -->`;
  await d.cofre.gravarTexto(`${PASTA}/${slug}/v${n}.html`, /^<!--\s*artefato:[^\n]*-->/.test(html) ? html.replace(/^<!--\s*artefato:[^\n]*-->/, cabeca) : `${cabeca}\n${html}`, d.autor);
  const versoes = Array.isArray(a.fm.versoes) ? [...(a.fm.versoes as unknown[]), { n, quando: new Date().toISOString(), autor: "voce", nota }] : undefined;
  await regravar(d, a, { vivo: true, retrato_de: null, versao: n, ...(versoes ? { versoes } : {}) }, comLinhaDeVersao(a.corpo, `- v${n} · ${hoje} · você · ${nota}`));
  return { slug, modo: "vivo", versao: n, retratoDe: null };
}

/** Escreve `![[artefatos/<slug>/artefato.md]]` no fim de uma nota. */
export async function incorporar(d: Dependencias, slug: string, nota: string): Promise<{ slug: string; nota: string; ja: boolean }> {
  exigirArtefato(d.raiz, slug);
  if (typeof nota !== "string" || !nota.trim().endsWith(".md")) throw invalido("Diga em qual nota (.md) incorporar.");
  const alvo = nota.trim();
  if (alvo.startsWith(`${PASTA}/`)) throw invalido("Incorpore numa nota sua, fora de artefatos/.");
  if (!(await d.cofre.existe(alvo))) throw naoAchou(`A nota ${alvo} não existe.`);
  const lida = await d.cofre.lerNota(alvo);
  const marca = `![[${companheira(slug)}]]`;
  if (lida.corpo.includes(marca)) return { slug, nota: alvo, ja: true };
  await d.cofre.gravarNota(alvo, { fm: lida.fm, corpo: `${lida.corpo.replace(/\s*$/, "")}\n\n${marca}\n` }, d.autor);
  return { slug, nota: alvo, ja: false };
}

/**
 * Exportar (tipo A): o `.html` para baixar.
 * - padrão: o **retrato** da versão, com os dados das notas embutidos (abre em qualquer navegador, não lê mais nada);
 * - `revisado: true`: o retrato revisado que a ponte gravou ao publicar (`publico-vN.html`); sem ele, 409.
 */
export function exportar(raiz: string, slug: string, op: { versao?: number; revisado?: boolean } = {}): { nome: string; html: string; versao: number; revisado: boolean } {
  const a = exigirArtefato(raiz, slug);
  const n = op.versao ?? a.versoes[a.versoes.length - 1]!.n;
  if (!a.versoes.some((v) => v.n === n)) throw naoAchou(`O artefato não tem a v${n}.`);
  if (op.revisado) {
    const pub = lerVersao(raiz, slug, n, true);
    if (pub === null) throw conflito(`A v${n} ainda não tem retrato revisado. Publicar faz a revisão de privacidade; "Baixar como está" leva o retrato com as notas.`);
    return { nome: `${slug}-v${n}.html`, html: pub, versao: n, revisado: true };
  }
  const html = htmlDaVersao(raiz, slug, n, { congelar: true });
  if (html === null) throw naoAchou(`Falta a v${n}.html.`);
  return { nome: `${slug}-v${n}-completo.html`, html, versao: n, revisado: false };
}
