import { afterEach, describe, expect, it } from "vitest";
import { GitDoCofre, assuntoDaExecucao } from "../../ponte/src/cofre/git.ts";
import type { Mudanca } from "../../ponte/src/nucleo/eventos.ts";
import { enc, escrever, esperar, gitNoCofre, montar, type Montagem } from "./cofre-ajuda.ts";

const assuntos = (raiz: string) => gitNoCofre(raiz, "log", "--format=%s").trim().split("\n").filter(Boolean);

describe("git do cofre", () => {
  let m: Montagem;
  afterEach(() => m.fechar());

  it("agrupa as gravações do usuário num commit depois do silêncio", async () => {
    m = await montar({ esperaGit: 250 });
    await m.pedir("POST", "/api/nota", { caminho: "ideias/a.md", corpo: "a" });
    await new Promise((r) => setTimeout(r, 100));
    await m.pedir("POST", "/api/nota", { caminho: "ideias/b.md", corpo: "b" });
    await m.pedir("PUT", `/api/nota?c=${enc("ideias/a.md")}`, { fm: {}, corpo: "a2" });
    // ainda dentro da espera: nada commitado
    expect(m.mudancas("historico")).toHaveLength(0);
    await esperar(() => m.mudancas("historico").length > 0);
    const log = assuntos(m.cofre);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^você: criei ideias\/a \(e mais 2\)$/);
    const corpo = gitNoCofre(m.cofre, "log", "-1", "--format=%b");
    expect(corpo).toContain("- editei ideias/a");
    expect(gitNoCofre(m.cofre, "log", "-1", "--format=%an <%ae>").trim()).toBe("LifeOS <lifeos@127.0.0.1>");
    const files = gitNoCofre(m.cofre, "show", "--name-only", "--format=", "HEAD").trim().split("\n").sort();
    expect(files).toEqual([".gitignore", "ideias/a.md", "ideias/b.md"]);
    // o evento do histórico leva o commit
    const ev = m.mudancas("historico")[0] as Mudanca<{ assunto: string; autor: string }>;
    expect(ev.dado?.autor).toBe("você");
  });

  it("commit da execução: assunto, trailer, e fora o que o usuário ainda não commitou", async () => {
    m = await montar({ esperaGit: 60_000 });
    const git = m.ctx.servicos.get("git") as GitDoCofre;
    escrever(m.cofre, "agenda/semana-48.md", "# plano\n"); // escrito pelo Claude
    await m.pedir("POST", "/api/nota", { caminho: "ideias/minha.md", corpo: "minha" }); // escrito por você, pendente
    const hash = await git.commitDaExecucao({ id: "1234", titulo: "Planejar a semana", fluxo: "/planejar-semana" });
    expect(hash).toMatch(/^[0-9a-f]{40}$/);
    expect(assuntos(m.cofre)).toEqual(["/planejar-semana · execução #1234"]);
    expect(gitNoCofre(m.cofre, "log", "-1", "--format=%(trailers:key=LifeOS-Execucao,valueonly)").trim()).toBe("1234");
    const files = gitNoCofre(m.cofre, "show", "--name-only", "--format=", "HEAD").trim().split("\n");
    expect(files).toContain("agenda/semana-48.md");
    expect(files).not.toContain("ideias/minha.md");

    // sem mudança, sem commit
    expect(await git.commitDaExecucao({ id: "1235", titulo: "x", fluxo: "/x" })).toBeNull();

    // o do usuário sai depois, separado
    await git.descarregar();
    expect(assuntos(m.cofre)[0]).toBe("você: criei ideias/minha");

    // log e mostrar pela API
    const h = await m.pedir("GET", "/api/historico");
    expect(h.corpo.map((c: { assunto: string }) => c.assunto)).toEqual(["você: criei ideias/minha", "/planejar-semana · execução #1234"]);
    expect(h.corpo[1]).toMatchObject({ autor: "Claude", execucao: "1234", arquivos: expect.arrayContaining(["agenda/semana-48.md"]) });
    expect(h.corpo[0]).toMatchObject({ autor: "você", execucao: null });
    const filtrado = await m.pedir("GET", `/api/historico?c=${enc("ideias/minha.md")}`);
    expect(filtrado.corpo).toHaveLength(1);
    const d = await m.pedir("GET", `/api/historico/${hash}`);
    expect(d.corpo.commit.execucao).toBe("1234");
    expect(d.corpo.diff).toContain("+# plano");
    expect((await m.pedir("GET", "/api/historico/--output=x")).status).toBe(400);
    expect((await m.pedir("GET", "/api/historico/deadbeef")).status).toBe(404);
  });

  it("pedido avulso usa o pedido no assunto", () => {
    expect(assuntoDaExecucao({ id: "7", titulo: "Resumir o e-mail da escola", fluxo: "pedido avulso" })).toBe(
      "Resumir o e-mail da escola · execução #7",
    );
  });

  it("histórico de um cofre sem git é vazio, e fechar a ponte commita o pendente", async () => {
    m = await montar({ esperaGit: 60_000 });
    expect((await m.pedir("GET", "/api/historico")).corpo).toEqual([]);
    await m.pedir("POST", "/api/nota", { caminho: "ideias/a.md", corpo: "a" });
    const raiz = m.cofre;
    await m.app.close();
    expect(assuntos(raiz)).toEqual(["você: criei ideias/a"]);
    m.app.close = async () => undefined;
  });
});
