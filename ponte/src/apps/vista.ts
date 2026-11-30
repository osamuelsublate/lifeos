import { statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Autor, ServicoCofre } from "../contrato/servicos.ts";

/**
 * A tela desenhada de um app (docs/apps-vista.md): os arquivos `vista.html` e `widget.html` ao lado do `app.yaml`, em
 * `.lifeos/apps/<slug>/`. O Claude não escreve em `.lifeos/`: eles entram por `mcp__lifeos__app_registrar`
 * (`vista_html`, `widget_html`), conferidos aqui.
 */

export const SLUG_DE_APP = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export type TelaDoApp = "vista" | "widget";
export const TELAS_DO_APP: readonly TelaDoApp[] = ["vista", "widget"];

/** Até 300 KB cada (em bytes UTF-8). */
export const MAX_HTML_DA_VISTA = 300 * 1024;

export const caminhoDaTela = (slug: string, tela: TelaDoApp) => `.lifeos/apps/${slug}/${tela}.html`;

/** O motivo de recusar o HTML de uma vista ou de um widget, ou `null` se ele serve. */
export function motivoDoHtmlDaTela(campo: string, html: string): string | null {
  if (typeof html !== "string" || !html.trim()) return `${campo}: vazio. Mande o documento HTML inteiro (<!doctype html><html><head>…</head><body>…</body></html>).`;
  const bytes = Buffer.byteLength(html, "utf8");
  if (bytes > MAX_HTML_DA_VISTA) return `${campo}: ${Math.ceil(bytes / 1024)} KB, passa do limite de 300 KB. Enxugue (sem imagens em base64 grandes, sem dados copiados das notas: eles chegam por lifeos.notas()).`;
  if (!/<html[\s>]/i.test(html) && !/<!doctype\s/i.test(html)) return `${campo}: não é um documento HTML completo. Comece por <!doctype html> e tenha <html>, <head> e <body>.`;
  if (html.includes("\0")) return `${campo}: tem um caractere nulo.`;
  return null;
}

/** O app tem o arquivo desta tela no disco? */
export function temTela(raiz: string, slug: string, tela: TelaDoApp): boolean {
  if (!SLUG_DE_APP.test(slug)) return false;
  try {
    return statSync(join(raiz, ".lifeos", "apps", slug, `${tela}.html`)).isFile();
  } catch {
    return false;
  }
}

/** O que a listagem e o `GET /api/apps/<slug>` dizem ao front (para ele saber se mostra o iframe). */
export const telasDoApp = (raiz: string, slug: string) => ({ vista: temTela(raiz, slug, "vista"), widget_vista: temTela(raiz, slug, "widget") });

/** Grava um arquivo do LifeOS pelo serviço do cofre (que registra o autor e entra no commit), ou direto, sem ele. */
export async function gravarNoCofre(raiz: string, cofre: ServicoCofre | null | undefined, caminho: string, texto: string, autor?: Autor): Promise<void> {
  if (cofre) return cofre.gravarTexto(caminho, texto, autor);
  const abs = join(raiz, caminho);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, texto, "utf8");
}

/**
 * O `CLAUDE.md` novo de um app que está sendo registrado de novo (um ajuste): o texto novo, mais a seção
 * "## Regras ensinadas" do antigo, se o novo não trouxer a dele (as regras que a pessoa ensinou não somem num ajuste).
 */
export function claudeMdDoAjuste(antigo: string, novo: string): string {
  const fim = (t: string) => (t.endsWith("\n") ? t : t + "\n");
  const secao = /^##\s+Regras ensinadas\s*$/im;
  if (secao.test(novo)) return fim(novo);
  const linhas = antigo.split("\n");
  const i = linhas.findIndex((l) => /^##\s+Regras ensinadas\s*$/i.test(l));
  if (i < 0) return fim(novo);
  let j = linhas.findIndex((l, k) => k > i && /^#{1,2}\s/.test(l));
  if (j < 0) j = linhas.length;
  const regras = linhas.slice(i, j).join("\n").replace(/\s+$/, "");
  if (!/^\s*-\s/m.test(regras)) return fim(novo);
  return `${novo.replace(/\s+$/, "")}\n\n${regras}\n`;
}
