// O corpo de um e-mail: só texto, nunca HTML cru. Um trecho com cara de HTML é lido por um DOMParser (documento inerte:
// não roda script, não busca imagem) e vira texto. As imagens (de fora ou não) não aparecem: a tela diz quantas foram
// bloqueadas. (A mesma regra de paginas/email.js. da casca antiga)
const TEM_HTML = /<\s*(?:[a-z][a-z0-9-]*|!--)[\s/>]/i;

function paraTexto(html: string) {
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  const imagens = doc.querySelectorAll("img, picture, svg image, [background]").length;
  doc.querySelectorAll("script, style, noscript, template, iframe, object, embed, head, svg, math").forEach((e) => e.remove());
  doc.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
  doc.querySelectorAll("p, div, li, tr, h1, h2, h3, h4, h5, h6, blockquote, section, article, table").forEach((b) => b.append("\n\n"));
  return { texto: (doc.body?.textContent || "").replace(/[ \t ]+/g, " ").replace(/\n[ \t]+/g, "\n"), imagens };
}

export function corpoSeguro(partes: unknown[]) {
  let imagens = 0;
  const saida: string[] = [];
  for (const p of partes) {
    const s = String(p ?? "");
    if (TEM_HTML.test(s)) {
      const r = paraTexto(s);
      imagens += r.imagens;
      saida.push(...r.texto.split(/\n{2,}/));
    } else saida.push(s);
  }
  return { paragrafos: saida.map((x) => x.replace(/^\n+|\s+$/g, "")).filter((x) => x.trim()), imagens };
}
