import { describe, expect, it } from "vitest";
// o Markdown das respostas do Claude no chat flutuante (texto.ts): blocos, inline e o que nunca vira HTML
import { mdSeguro } from "../../casca/src/texto.ts";

describe("mdSeguro (o Markdown do chat)", () => {
  it("tabela com a linha de separação, com as células escapadas", () => {
    const h = mdSeguro("| Código | Significado |\n|---|---|\n| 201 | O link `entrou` |\n| 401 | <b>x</b> |");
    expect(h).toContain("<table>");
    expect(h).toContain("<th>Código</th>");
    expect(h).toContain("<td>O link <code>entrou</code></td>");
    expect(h).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(h).not.toContain("<b>x</b>");
  });

  it("enquanto a tabela chega sem a linha |---|, fica como texto", () => {
    expect(mdSeguro("| Código | Significado |")).not.toContain("<table>");
  });

  it("bloco de código com cerca, e a cerca ainda aberta (chegando) vira código até o fim", () => {
    expect(mdSeguro("```bash\ncurl <x>\n```\ndepois")).toBe('<pre class="chat-codigo"><code>curl &lt;x&gt;</code></pre><p>depois</p>');
    expect(mdSeguro("antes\n```\nainda chegando")).toContain('<pre class="chat-codigo"><code>ainda chegando</code></pre>');
  });

  it("listas numeradas e com marcador, citação, linha e títulos", () => {
    const h = mdSeguro("1. um\n2. dois\n- a\n> cita\n---\n## Título");
    expect(h).toContain("<ol><li>um</li><li>dois</li></ol>");
    expect(h).toContain("<ul><li>a</li></ul>");
    expect(h).toContain("<blockquote>cita</blockquote>");
    expect(h).toContain("<hr>");
    expect(h).toContain('<b class="chat-tit">Título</b>');
  });

  it("links só http(s) e rotas #/ do LifeOS; javascript: fica como texto", () => {
    const h = mdSeguro("[a](https://x.com) [b](#/apps) [c](javascript:alert(1))");
    expect(h).toContain('<a href="https://x.com" target="_blank" rel="noopener noreferrer">a</a>');
    expect(h).toContain('<a href="#/apps">b</a>');
    expect(h).not.toContain("javascript:alert(1)\"");
    expect(h).toContain("[c](javascript:alert(1))");
  });

  it("o código inline não recebe negrito nem itálico dentro", () => {
    expect(mdSeguro("`**x**` e **y**")).toBe("<p><code>**x**</code> e <b>y</b></p>");
  });
});
