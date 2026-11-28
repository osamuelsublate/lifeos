import { describe, expect, it, vi } from "vitest";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";

/**
 * Achado 11: o texto do `mcp__lifeos__notificar` ia como HTML para o sino. O Claude (que pode ter lido um e-mail)
 * escrevia `<img onerror=…>` ou um link. Agora é `{ titulo, texto }` em texto puro: a ponte escapa e monta o HTML só
 * com `<b>` e `<br>` dela.
 */

const ex: ExecucaoEmCurso = {
  execucao: { id: "x2", titulo: "Finanças", fluxo: "/check-financas", origem: "rotina", gatilho: "rotina", modelo: "haiku", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
  pedido: { pedido: "/check-financas", modelo: "haiku", contexto: [], anexos: [], origem: "rotina" },
  colunas: { livre: [], aprovacao: [], nunca: [] },
};

function montar() {
  const criar = vi.fn();
  const lista = criarFerramentas({ ctx: { servicos: new Map<string, unknown>([["notificacoes", { criar }]]) }, ex, raiz: "/tmp", emitir: () => {}, licencas: new Licencas(), exec: vi.fn() });
  const f = lista.find((t) => t.name === "notificar")!;
  return { criar, chamar: (args: Record<string, unknown>) => f.handler(args as never, {}), forma: (f as unknown as { inputSchema: Record<string, unknown> }).inputSchema };
}

describe("correções do motor (11): notificar é texto, não HTML", () => {
  it("a forma é { titulo, texto }", () => {
    const { forma } = montar();
    expect(Object.keys(forma)).toEqual(expect.arrayContaining(["titulo", "texto"]));
  });

  it("escapa o título e o texto; o HTML só tem o <b> e o <br> da ponte", async () => {
    const { criar, chamar } = montar();
    const r = await chamar({ titulo: "Teto <b>perto</b>", texto: '<img src=x onerror="alert(1)"> & <a href="javascript:x">aqui</a>', rota: "financas" });
    expect(r.isError).toBeUndefined();
    const txt = criar.mock.calls[0]![0].txt as string;
    expect(txt).toBe("<b>Teto &lt;b&gt;perto&lt;/b&gt;</b><br>&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &lt;a href=&quot;javascript:x&quot;&gt;aqui&lt;/a&gt;");
    expect(txt.replace(/<\/?b>|<br>/g, "")).not.toMatch(/[<>]/);
  });

  it("txt antigo vira texto escapado; rota só no formato do app", async () => {
    const { criar, chamar } = montar();
    await chamar({ txt: "<script>x</script>" });
    expect(criar.mock.calls[0]![0].txt).toBe("<b>&lt;script&gt;x&lt;/script&gt;</b>");
    const r = await chamar({ titulo: "Oi", rota: "javascript:alert(1)" });
    expect(r.isError).toBe(true);
    expect(criar).toHaveBeenCalledTimes(1);
  });
});
