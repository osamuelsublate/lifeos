import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso, Motor } from "../../ponte/src/contrato/execucao.ts";
import { criarPedidoDeAprovacao, Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";
import type { Executor } from "../../ponte/src/motor/claude/publicar.ts";
import { ponteDeTeste } from "./execucoes-ajuda.ts";

/** Achado 7: publicar sem a revisão (o `vN.html` cru ou um `arquivo` qualquer saía com a licença de outra prévia). */

const PUBLICAR = "mcp__lifeos__publicar_artefato";
let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-pub-rev-"));
  mkdirSync(join(raiz, "artefatos/gastos"), { recursive: true });
  writeFileSync(join(raiz, "artefatos/gastos/artefato.md"), "---\ntipo: artefato\ntitulo: Gastos\nformato: grafico\nversao: 2\npublicado: false\n---\n");
  writeFileSync(join(raiz, "artefatos/gastos/v2.html"), "<p>Ana, Rua X 12, R$ 900</p>"); // o cru, com dado pessoal
  writeFileSync(join(raiz, "artefatos/gastos/publico-v2.html"), "<p>revisado antes</p>");
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const ex: ExecucaoEmCurso = {
  execucao: { id: "x3", titulo: "Publicar", fluxo: "/publicar-artefato", origem: "voce", gatilho: "você", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
  pedido: { pedido: "/publicar-artefato gastos", modelo: "sonnet", contexto: [], anexos: [], origem: "voce" },
  colunas: { livre: [], aprovacao: [], nunca: [] },
};

function montar() {
  const exec = vi.fn<Executor>(async () => ({ stdout: "https://gist.github.com/fulano/abc123\n", stderr: "" }));
  const licencas = new Licencas();
  const lista = criarFerramentas({ ctx: { servicos: new Map() }, ex, raiz, emitir: () => {}, licencas, exec });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  const publicar = (args: Record<string, unknown>) => f.publicar_artefato!.handler(args as never, {});
  /** Aprova em Aprovações (o caminho do canUseTool e do gancho), com a entrada que a pessoa viu (ou editou). */
  const aprovar = (entrada: Record<string, unknown>, editada?: Record<string, unknown>) =>
    criarPedidoDeAprovacao(
      { pedirAprovacao: async () => ({ aprovado: true, ...(editada ? { entradaEditada: editada } : {}) }), perguntar: vi.fn() },
      { aoPerguntar: vi.fn(), aoPedirAprovacao: vi.fn(), aoDecidir: vi.fn() },
      licencas,
    )(PUBLICAR, entrada, "toolu_p", new AbortController().signal);
  return { publicar, aprovar, exec, f };
}
const texto = (r: { content: Array<{ text?: string }> }) => r.content.map((c) => c.text).join("");

describe("correções do motor (7): publicar exige o HTML revisado", () => {
  it("o html é obrigatório na entrada da ferramenta, e não há arquivo nem vN.html", async () => {
    const { f } = montar();
    const forma = (f.publicar_artefato as unknown as { inputSchema: Record<string, { isOptional?: () => boolean }> }).inputSchema;
    expect(forma.html!.isOptional?.()).toBe(false);
    expect(forma.arquivo).toBeUndefined();
  });

  it("sem html não publica nada, nem o vN.html nem um arquivo já gravado, mesmo aprovado", async () => {
    const { publicar, aprovar, exec } = montar();
    await aprovar({ slug: "gastos", versao: 2 });
    for (const args of [{ slug: "gastos", versao: 2 }, { slug: "gastos", arquivo: "artefatos/gastos/publico-v2.html" }, { slug: "gastos", arquivo: "v2.html" }]) {
      const r = await publicar(args);
      expect(r.isError, JSON.stringify(args)).toBe(true);
    }
    expect(exec).not.toHaveBeenCalled();
  });

  it("só sai o HTML aprovado: outro HTML com a licença de uma prévia é recusado", async () => {
    const { publicar, aprovar, exec } = montar();
    await aprovar({ slug: "gastos", versao: 2, html: "<p>Gastos (sem nomes)</p>" });
    const outro = await publicar({ slug: "gastos", versao: 2, html: "<p>Ana, Rua X 12</p>" });
    expect(outro.isError).toBe(true);
    expect(texto(outro)).toContain("Aprovações");
    expect(exec).not.toHaveBeenCalled();

    const r = await publicar({ slug: "gastos", versao: 2, html: "<p>Gastos (sem nomes)</p>" });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(readFileSync(join(raiz, "artefatos/gastos/publico-v2.html"), "utf8")).toBe("<p>Gastos (sem nomes)</p>");
    // a licença foi gasta
    expect((await publicar({ slug: "gastos", versao: 2, html: "<p>Gastos (sem nomes)</p>" })).isError).toBe(true);
  });

  it("aprovar com edição: a licença é do HTML editado, e o original não sai", async () => {
    const { publicar, aprovar } = montar();
    const original = { slug: "gastos", html: "<p>com o endereço</p>" };
    await aprovar(original, { ...original, html: "<p>sem o endereço</p>" });
    expect((await publicar(original)).isError).toBe(true);
    expect((await publicar({ slug: "gastos", html: "<p>sem o endereço</p>" })).isError).toBeUndefined();
  });

  it("a licença é do slug: o HTML aprovado para um artefato não sai em outro", async () => {
    mkdirSync(join(raiz, "artefatos/outro"), { recursive: true });
    writeFileSync(join(raiz, "artefatos/outro/artefato.md"), "---\ntipo: artefato\ntitulo: Outro\nformato: pagina\nversao: 1\npublicado: false\n---\n");
    const { publicar, aprovar, exec } = montar();
    await aprovar({ slug: "gastos", html: "<p>x</p>" });
    expect((await publicar({ slug: "outro", html: "<p>x</p>" })).isError).toBe(true);
    expect(exec).not.toHaveBeenCalled();
    expect(existsSync(join(raiz, "artefatos/outro/publico-v1.html"))).toBe(false);
  });
});

describe("correções do motor (7): a prévia de Aprovações mostra o HTML que vai sair", () => {
  it("o rascunho da aprovação de publicar é o html, e o editado também", async () => {
    const html = "<!doctype html><h1>Gastos de novembro</h1><p>Mercado: 40%</p>";
    const motor: Motor = {
      nome: "simulado",
      async *executar(_em, sinal, servicos): AsyncIterable<EventoDoMotor> {
        yield { tipo: "inicio" };
        await servicos.pedirAprovacao(PUBLICAR, { slug: "gastos", versao: 2, titulo: "Gastos", para: "Ana", html }, sinal);
        yield { tipo: "fim", ok: true };
      },
    };
    const p = await ponteDeTeste({ porta: 7788, dubleDoMotor: motor });
    try {
      const e = await p.pedir("/publicar-artefato gastos");
      await p.ate(e.id, "aguardando");
      const ap = p.aprovacoes.achar(e.id)!;
      expect(ap.tipo).toBe("publicar");
      expect(ap.rascunho).toBe(html);
      expect(p.execucoes.obter(e.id)!.rascunho).toBe(html);
      const editado = "<!doctype html><h1>Gastos</h1>";
      const r = await p.api("POST", `/api/aprovacoes/${ap.id}`, { decisao: "aprovar", entradaEditada: { ...ap.entrada, html: editado } });
      expect(r.corpo.rascunho).toBe(editado);
      await p.execucoes.esperar(e.id);
    } finally {
      await p.fechar();
    }
  });
});
