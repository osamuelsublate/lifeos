import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { artefato, escrever, esperar, ponteDeArtefatos } from "./artefatos-ajuda.ts";

let p: Awaited<ReturnType<typeof ponteDeArtefatos>>;
beforeEach(async () => {
  p = await ponteDeArtefatos(7930);
  escrever(p.raiz, "financas/2026-11.md", "---\ntipo: nota\n---\n# Novembro\n\nMercado: 900\n");
  artefato(p.raiz, "gastos", { titulo: "Gastos de novembro", de: ["[[financas/2026-11.md]]"], versoes: 2 });
  artefato(p.raiz, "fixado-velho", { titulo: "Fixado", fixado: true, vivo: false });
  escrever(p.raiz, "artefatos/sem-versao/artefato.md", "---\ntipo: artefato\ntitulo: Sem versão\nformato: pagina\n---\n");
  escrever(p.raiz, "artefatos/CLAUDE.md", "# Artefatos\n");
});
afterEach(() => p.fechar());

const companheira = (slug: string) => analisarNota(readFileSync(join(p.raiz, `artefatos/${slug}/artefato.md`), "utf8"));

describe("artefatos: a galeria", () => {
  it("lista as pastas com nota companheira e versões, fixados primeiro, na forma do protótipo", async () => {
    const r = await p.api("GET", "/api/artefatos");
    expect(r.status).toBe(200);
    expect(r.corpo.origem).toBe("http://127.0.0.1:7931");
    expect(r.corpo.itens.map((a: any) => a.id)).toEqual(["fixado-velho", "gastos"]);
    const g = r.corpo.itens.find((a: any) => a.id === "gastos");
    expect(g).toMatchObject({
      titulo: "Gastos de novembro",
      tipo: "grafico",
      modo: "vivo",
      fontes: ["financas/2026-11.md"],
      nota: "artefatos/gastos/artefato.md",
      descricao: "Uma descrição.",
      livre: "Minha anotação.",
      compartilhado: null,
      esperando: null,
    });
    expect(g.versoes.map((v: any) => [v.n, v.autor, v.nota])).toEqual([[1, "c", "primeira versão"], [2, "c", "ajuste 2"]]);
    expect(g.versoes[1].quando).toBe(new Date("2026-11-22T12:00:00").getTime());
    expect(g.corpo).toBeUndefined(); // a galeria é leve
    const f = r.corpo.itens[0];
    expect(f.modo).toBe("retrato");
    expect(f.retratoEm).toBe(new Date("2026-11-20T12:00:00").getTime());
  });

  it("a fatia artefatos vem no /api/estado", async () => {
    const r = await p.api("GET", "/api/estado");
    expect(r.corpo.artefatos.origem).toBe("http://127.0.0.1:7931");
    expect(r.corpo.artefatos.itens).toHaveLength(2);
  });

  it("a página de um artefato: a nota companheira, as versões com as URLs da origem isolada, publicado e de", async () => {
    const r = await p.api("GET", "/api/artefatos/gastos");
    expect(r.status).toBe(200);
    expect(r.corpo.de).toEqual(["[[financas/2026-11.md]]"]);
    expect(r.corpo.publicado).toBe(false);
    expect(r.corpo.corpo).toContain("## Anotações");
    expect(r.corpo.urls).toEqual({ 1: "http://127.0.0.1:7931/v/gastos/1", 2: "http://127.0.0.1:7931/v/gastos/2" });
    expect((await p.api("GET", "/api/artefatos/nao-existe")).status).toBe(404);
    expect((await p.api("GET", "/api/artefatos/sem-versao")).status).toBe(404);
    expect((await p.api("GET", "/api/artefatos/..%2Fsegredo")).status).toBe(400);
  });

  it("a rota exige o token, como toda a API", async () => {
    const r = await p.app.inject({ method: "GET", url: "/api/artefatos", headers: { host: "127.0.0.1:7930" } });
    expect(r.statusCode).toBe(401);
  });

  it("a publicação pendente em Aprovações aparece como esperando", async () => {
    p.aprovacaoDePublicar("ap-1", { slug: "gastos", html: "<p>x</p>", para: "Ana" });
    const g = (await p.api("GET", "/api/artefatos/gastos")).corpo;
    expect(g.esperando).toEqual({ aprovacao: "ap-1", execucao: "ex-ap-1", com: "Ana" });
  });
});

describe("artefatos: as ações tipo A", () => {
  it("exportar: o retrato com as notas embutidas; o revisado só existe depois de publicar", async () => {
    const r = await p.api("POST", "/api/artefatos/gastos/exportar", {});
    expect(r.status).toBe(200);
    expect(r.corpo.nome).toBe("gastos-v2-completo.html");
    expect(r.corpo.html).toContain("Mercado: 900");
    expect(r.corpo.html).toContain('<p id="v">v2</p>');
    expect(r.corpo.html).toContain('"vivo":false'); // o arquivo baixado é um retrato: não lê mais nada
    const v1 = await p.api("POST", "/api/artefatos/gastos/exportar", { versao: 1 });
    expect(v1.corpo.html).toContain('<p id="v">v1</p>');
    const rev = await p.api("POST", "/api/artefatos/gastos/exportar", { revisado: true });
    expect(rev.status).toBe(409);
    escrever(p.raiz, "artefatos/gastos/publico-v2.html", "<p>revisado</p>");
    const rev2 = await p.api("POST", "/api/artefatos/gastos/exportar", { revisado: true });
    expect(rev2.corpo).toMatchObject({ nome: "gastos-v2.html", html: "<p>revisado</p>", revisado: true });
    expect((await p.api("POST", "/api/artefatos/gastos/exportar", { versao: 9 })).status).toBe(404);
  });

  it("fixar grava na nota companheira e avisa o recurso artefatos", async () => {
    const r = await p.api("POST", "/api/artefatos/gastos/fixar", { fixado: true });
    expect(r.status).toBe(200);
    expect(companheira("gastos").fm.fixado).toBe(true);
    await esperar(() => p.eventos.some((e) => e.canal === "muda" && (e.dado as any).recurso === "artefatos" && (e.dado as any).id === "gastos"));
    const ev = p.eventos.find((e) => e.canal === "muda" && (e.dado as any).recurso === "artefatos")!.dado as any;
    expect(ev.dado.fixado).toBe(true);
    expect((await p.api("POST", "/api/artefatos/gastos/fixar", {})).status).toBe(400);
  });

  it("congelar guarda o instantâneo das notas; atualizar vira uma versão nova, sua, sem tocar nas antigas", async () => {
    const v2 = readFileSync(join(p.raiz, "artefatos/gastos/v2.html"), "utf8");
    const c = await p.api("POST", "/api/artefatos/gastos/modo", { vivo: false });
    expect(c.status).toBe(200);
    expect(c.corpo.modo).toBe("retrato");
    expect(companheira("gastos").fm.vivo).toBe(false);
    const inst = JSON.parse(readFileSync(join(p.raiz, "artefatos/gastos/retrato.json"), "utf8"));
    expect(inst.dados.notas["financas/2026-11.md"].corpo).toContain("Mercado: 900");
    expect((await p.api("POST", "/api/artefatos/gastos/modo", { vivo: false })).status).toBe(409);

    const a = await p.api("POST", "/api/artefatos/gastos/modo", { vivo: true });
    expect(a.corpo).toMatchObject({ modo: "vivo", versao: 3 });
    expect(existsSync(join(p.raiz, "artefatos/gastos/v3.html"))).toBe(true);
    expect(readFileSync(join(p.raiz, "artefatos/gastos/v2.html"), "utf8")).toBe(v2);
    const g = (await p.api("GET", "/api/artefatos/gastos")).corpo;
    expect(g.versoes.at(-1)).toMatchObject({ n: 3, autor: "v", nota: "voltou a ser vivo, com as notas de hoje" });
    expect(g.fm.versao).toBe(3);
    expect(g.modo).toBe("vivo");
  });

  it("incorporar escreve ![[…]] no fim da nota, uma vez só", async () => {
    const r = await p.api("POST", "/api/artefatos/gastos/incorporar", { nota: "financas/2026-11.md" });
    expect(r.corpo.ja).toBe(false);
    expect(readFileSync(join(p.raiz, "financas/2026-11.md"), "utf8")).toContain("![[artefatos/gastos/artefato.md]]");
    expect((await p.api("POST", "/api/artefatos/gastos/incorporar", { nota: "financas/2026-11.md" })).corpo.ja).toBe(true);
    expect((await p.api("POST", "/api/artefatos/gastos/incorporar", { nota: "nao/existe.md" })).status).toBe(404);
  });

  it("uma versão nova escrita fora da ponte (o Claude, /ajustar-artefato) aparece na galeria", async () => {
    writeFileSync(join(p.raiz, "artefatos/gastos/v3.html"), "<!doctype html><p>v3</p>");
    const g = (await p.api("GET", "/api/artefatos/gastos")).corpo;
    expect(g.versoes.map((v: any) => v.n)).toEqual([1, 2, 3]);
  });
});
