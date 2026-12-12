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

export function mdSeguro(md = ""): string {
  const linhas = esc(String(md).replace(/\r/g, "")).split("\n");
  const inline = (s: string) =>
    s
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>");
  const saida: string[] = [];
  let lista = false;
  for (const l of linhas) {
    const item = /^\s*[-*]\s+(.*)$/.exec(l);
    const tit = /^#{1,4}\s+(.*)$/.exec(l);
    if (item) {
      if (!lista) {
        saida.push("<ul>");
        lista = true;
      }
      saida.push(`<li>${inline(item[1] ?? "")}</li>`);
      continue;
    }
    if (lista) {
      saida.push("</ul>");
      lista = false;
    }
    if (tit) saida.push(`<b class="chat-tit">${inline(tit[1] ?? "")}</b>`);
    else if (l.trim()) saida.push(`<p>${inline(l)}</p>`);
  }
  if (lista) saida.push("</ul>");
  return saida.join("");
}

export const ha = (t: number) => {
  const m = Math.round((Date.now() - t) / 60e3);
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`;
};
