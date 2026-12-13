// Texto que vem de fora (Claude, conectores, ponte): nada entra como HTML cru.

export const esc = (s: unknown = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'", nbsp: " " };
const desentidade = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/g, (_, e: string) => ENTIDADES[e] ?? "");
const PEDACOS_DO_AVISO = /(<\/?b>|<br\s*\/?>)/i;

/** O aviso da ponte (`<b>título</b><br>texto`): só `<b>`, `</b>` e `<br>`, sem atributos, passam; o resto vira texto. */
export function htmlRestrito(txt = ""): string {
  return String(txt)
    .split(PEDACOS_DO_AVISO)
    .map((p, k) => (k % 2 ? (/^<br/i.test(p) ? "<br>" : p.toLowerCase()) : esc(desentidade(p))))
    .join("");
}

/** O Markdown das respostas do Claude, sanitizado: escapa tudo e só então aplica negrito, itálico, código, títulos e listas. */
/** O mesmo aviso como texto puro (Web Notifications): `[título, resto]`. */
export function textoDoAviso(txt = ""): [string, string] {
  const partes = String(txt)
    .split(/<br\s*\/?>/i)
    .map((p) => desentidade(p.replace(/<[^>]*>/g, "")).trim())
    .filter(Boolean);
  return [partes[0] || "LifeOS", partes.slice(1).join(" ")];
}

/**
 * O Markdown das respostas do Claude, sanitizado: escapa tudo e só então monta os blocos (títulos, parágrafos, listas
 * com marcador e numeradas, citação, linha, blocos de código com cerca e tabelas) e o inline (código, negrito,
 * itálico, riscado e links só `http(s)` ou rotas `#/` do LifeOS). Roda a cada pedaço que chega pelo SSE: uma cerca
 * ainda aberta vira bloco de código até o fim, e uma tabela só vira tabela quando a linha `|---|` chega.
 */
export function mdSeguro(md = ""): string {
  const linhas = esc(String(md).replace(/\r/g, "")).split("\n");
  const inline = (t: string) => {
    const codigos: string[] = [];
    let x = t.replace(/`([^`]+)`/g, (_, c: string) => `\u0000${codigos.push(c) - 1}\u0000`);
    x = x
      .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#\/)[^\s)]+)\)/g, (_, txt: string, url: string) => `<a href="${url}"${url.startsWith("#") ? "" : ' target="_blank" rel="noopener noreferrer"'}>${txt}</a>`)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/__([^_]+)__/g, "<b>$1</b>")
      .replace(/~~([^~]+)~~/g, "<s>$1</s>")
      .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
      .replace(/(^|[\s(])_([^_\s][^_]*)_(?=[\s).,;:!?]|$)/g, "$1<i>$2</i>");
    return x.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code>${codigos[Number(i)]}</code>`);
  };
  const celulas = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const ehSeparador = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const saida: string[] = [];
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i] ?? "";
    // bloco de código com cerca (``` ou ~~~); sem a cerca de fechar (ainda chegando), vai até o fim
    const cerca = /^\s*(```|~~~)\s*([\w+-]*)\s*$/.exec(l);
    if (cerca) {
      const fim = linhas.findIndex((x, k) => k > i && x.trim().startsWith(cerca[1]!));
      const corpo = linhas.slice(i + 1, fim < 0 ? linhas.length : fim);
      saida.push(`<pre class="chat-codigo"><code>${corpo.join("\n")}</code></pre>`);
      i = fim < 0 ? linhas.length : fim + 1;
      continue;
    }
    // tabela: a linha de cabeçalho com | e, logo abaixo, a de separação
    if (l.includes("|") && ehSeparador(linhas[i + 1] ?? "")) {
      const cab = celulas(l);
      const corpo: string[][] = [];
      let k = i + 2;
      while (k < linhas.length && (linhas[k] ?? "").includes("|") && (linhas[k] ?? "").trim()) corpo.push(celulas(linhas[k++] ?? ""));
      saida.push(
        `<div class="chat-tabela"><table><thead><tr>${cab.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${corpo
          .map((r) => `<tr>${cab.map((_, j) => `<td>${inline(r[j] ?? "")}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      i = k;
      continue;
    }
    // listas (com marcador ou numeradas): itens seguidos
    const marcador = /^\s*[-*+]\s+(.*)$/;
    const numero = /^\s*\d+[.)]\s+(.*)$/;
    if (marcador.test(l) || numero.test(l)) {
      const tipo = marcador.test(l) ? "ul" : "ol";
      const re = tipo === "ul" ? marcador : numero;
      const itens: string[] = [];
      while (i < linhas.length && re.test(linhas[i] ?? "")) itens.push(`<li>${inline(re.exec(linhas[i++] ?? "")![1] ?? "")}</li>`);
      saida.push(`<${tipo}>${itens.join("")}</${tipo}>`);
      continue;
    }
    // citação (o `>` já chegou escapado)
    if (/^\s*&gt;\s?/.test(l)) {
      const partes: string[] = [];
      while (i < linhas.length && /^\s*&gt;\s?/.test(linhas[i] ?? "")) partes.push(inline((linhas[i++] ?? "").replace(/^\s*&gt;\s?/, "")));
      saida.push(`<blockquote>${partes.join("<br>")}</blockquote>`);
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      saida.push("<hr>");
      i++;
      continue;
    }
    const tit = /^(#{1,6})\s+(.*)$/.exec(l);
    if (tit) saida.push(`<b class="chat-tit">${inline(tit[2] ?? "")}</b>`);
    else if (l.trim()) saida.push(`<p>${inline(l)}</p>`);
    i++;
  }
  return saida.join("");
}

export const ha = (t: number) => {
  const m = Math.round((Date.now() - t) / 60e3);
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};
