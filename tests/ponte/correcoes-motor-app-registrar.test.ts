import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decidir } from "../../ponte/src/contrato/aprovacao.ts";
import type { ExecucaoEmCurso, Origem } from "../../ponte/src/contrato/execucao.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";

/** Achado 4: `app_registrar` gravava o `CLAUDE.md` numa pasta que já existia (e tomava uma pasta de notas da pessoa). */

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-app-registrar-"));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

function montar(origem: Origem) {
  const ex: ExecucaoEmCurso = {
    execucao: { id: "x8", titulo: "Novo app", fluxo: "/criar-app", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/criar-app", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
  };
  const lista = criarFerramentas({ ctx: { servicos: new Map() }, ex, raiz, emitir: () => {}, licencas: new Licencas(), exec: vi.fn() });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  return (args: Record<string, unknown>) => f.app_registrar!.handler(args as never, {});
}

const texto = (r: { content: Array<{ text?: string }> }) => r.content.map((c) => c.text).join("");
const manifesto = (pasta: string, slug = "colecao") => ({
  nome: "Coleção",
  slug,
  icone: "apps",
  categoria: "Casa",
  descricao: "Os discos.",
  pasta,
  skill: `/${slug}`,
  tela: [{ bloco: "tabela-notas" }],
});
const CLAUDE_MD = "# Coleção\n\nUma nota por disco. Dona: /colecao.\n";

describe("correções do motor (4): app_registrar e o CLAUDE.md", () => {
  it("numa rotina, não grava o CLAUDE.md numa pasta que já existia (e não registra nada)", async () => {
    mkdirSync(join(raiz, "projetos/discos"), { recursive: true });
    writeFileSync(join(raiz, "projetos/discos/lista.txt"), "x"); // a pasta existe, sem nota .md
    const r = await montar("rotina")({ slug: "colecao", manifesto: manifesto("projetos/discos/"), claude_md: CLAUDE_MD });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("já existe");
    expect(existsSync(join(raiz, "projetos/discos/CLAUDE.md"))).toBe(false);
    expect(existsSync(join(raiz, ".lifeos/apps/colecao/app.yaml"))).toBe(false);
  });

  it("num pedido seu, grava o CLAUDE.md numa pasta que já existia sem notas", async () => {
    mkdirSync(join(raiz, "projetos/discos"), { recursive: true });
    const r = await montar("voce")({ slug: "colecao", manifesto: manifesto("projetos/discos/"), claude_md: CLAUDE_MD });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(readFileSync(join(raiz, "projetos/discos/CLAUDE.md"), "utf8")).toBe(CLAUDE_MD);
  });

  it("numa rotina, uma pasta nova recebe o CLAUDE.md", async () => {
    const r = await montar("rotina")({ slug: "colecao", manifesto: manifesto("colecao/"), claude_md: CLAUDE_MD });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(readFileSync(join(raiz, "colecao/CLAUDE.md"), "utf8")).toBe(CLAUDE_MD);
  });

  it("recusa uma pasta da gaveta Notas que já tem notas, para qualquer origem (também sem claude_md, e sem diferença de maiúsculas)", async () => {
    mkdirSync(join(raiz, "leituras/2026"), { recursive: true });
    writeFileSync(join(raiz, "leituras/2026/duna.md"), "---\ntipo: nota\n---\nlivro\n");
    for (const origem of ["voce", "rotina"] as const) {
      for (const pasta of ["leituras/", "Leituras/", "leituras/2026/"]) {
        const r = await montar(origem)({ slug: "colecao", manifesto: manifesto(pasta) });
        expect(r.isError, `${origem} ${pasta}`).toBe(true);
        expect(texto(r)).toContain("notas");
      }
    }
    expect(existsSync(join(raiz, ".lifeos/apps/colecao/app.yaml"))).toBe(false);
  });

  it("registrar de novo o mesmo app (a pasta já é dele) continua valendo", async () => {
    const chamar = montar("voce");
    expect((await chamar({ slug: "colecao", manifesto: manifesto("colecao/"), claude_md: CLAUDE_MD })).isError).toBeUndefined();
    writeFileSync(join(raiz, "colecao/disco-1.md"), "---\ntipo: disco\n---\n");
    const r = await chamar({ slug: "colecao", manifesto: { ...manifesto("colecao/"), descricao: "Os discos e os CDs." } });
    expect(r.isError, texto(r)).toBeUndefined();
  });

  it("a pasta do manifesto não pode ter pasta oculta no meio", async () => {
    const r = await montar("voce")({ slug: "colecao", manifesto: manifesto("colecao/.claude/") });
    expect(r.isError).toBe(true);
  });

  it("numa rotina ou tarefa, app_registrar pede aprovação, e o settings do cofre-modelo não a libera", () => {
    for (const o of ["rotina", "tarefa"] as const) expect(decidir(o, "mcp__lifeos__app_registrar", { livre: ["mcp__lifeos__app_registrar"], aprovacao: [], nunca: [] })).toBe("esperar");
    const settings = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "..", "cofre-modelo", ".claude", "settings.json"), "utf8"));
    expect(settings.permissions.allow).not.toContain("mcp__lifeos__app_registrar");
  });
});
