import { renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { IndiceDoCofre } from "../../ponte/src/indice/servico.ts";
import { escrever, montar, retrato, type Montagem } from "./indice-ajuda.ts";

let m: Montagem;
afterEach(() => m?.limpar());

const saidaPara = (m: Montagem, de: string, alvo: string) => m.indice.ligacoes(de)!.saidas.find((s) => s.alvo === alvo);

describe("ligações", () => {
  it("resolve como o Obsidian: caminho da raiz, relativo, fim do caminho, só o nome, com e sem .md", async () => {
    m = await montar();
    expect(saidaPara(m, "CLAUDE.md", "pessoas/ana")?.para).toBe("pessoas/ana.md");
    expect(saidaPara(m, "ideias/Coração tranquilo.md", "Planejamento semanal")?.para).toBe("ideias/Planejamento semanal.md");
    expect(saidaPara(m, "trabalho/reunioes/retro.md", "ana")?.para).toBe("pessoas/ana.md");
    expect(saidaPara(m, "trabalho/reunioes/retro.md", "../../pessoas/ana.md")?.para).toBe("pessoas/ana.md");
    expect(saidaPara(m, "trabalho/proposta.md", "reunioes/retro")?.para).toBe("trabalho/reunioes/retro.md");
    // propriedade do tipo link e as notas de origem de um artefato
    expect(saidaPara(m, "pessoas/ana.md", "viagens/lisboa")).toMatchObject({ para: "viagens/lisboa.md", origem: "propriedade" });
    expect(saidaPara(m, "artefatos/gastos/artefato.md", "financas/2026-11.md")?.para).toBe("financas/2026-11.md");
    // ligação dentro de bloco de código não conta
    expect(saidaPara(m, "ideias/Coração tranquilo.md", "dentro-de-codigo")).toBeUndefined();
  });

  it("só o nome, com duas notas iguais: fica a de caminho mais curto", async () => {
    m = await montar({ "b/c/x.md": "x fundo", "a/x.md": "x raso", "y.md": "liga [[x]] e [[X.md]] e [[c/x]]" });
    expect(saidaPara(m, "y.md", "x")?.para).toBe("a/x.md");
    expect(saidaPara(m, "y.md", "X.md")?.para).toBe("a/x.md");
    expect(saidaPara(m, "y.md", "c/x")?.para).toBe("b/c/x.md");
  });

  it("ligações de volta, com a linha onde aparecem", async () => {
    m = await montar();
    expect(await m.indice.ligacoesDeVolta("pessoas/ana.md")).toEqual(["CLAUDE.md", "trabalho/reunioes/retro.md"]);
    const { entradas } = m.indice.ligacoes("pessoas/ana.md")!;
    const retro = entradas.find((e) => e.c === "trabalho/reunioes/retro.md")!;
    expect(retro.titulo).toBe("Retrospectiva");
    expect(retro.linhas).toEqual(["Retrospectiva com [[ana]] e [[../../pessoas/ana.md]] sobre a entrega."]);
    expect(await m.indice.ligacoesDeVolta("viagens/lisboa.md")).toEqual(["pessoas/ana.md"]);
  });

  it("ligação quebrada aparece como quebrada", async () => {
    m = await montar();
    const l = m.indice.ligacoes("ideias/Coração tranquilo.md")!;
    expect(l.quebradas.map((q) => q.alvo)).toEqual(["nao-existe"]);
    expect(l.saidas.find((s) => s.alvo === "nao-existe")).toMatchObject({ para: null, quebrada: true });
    // e não vira elo no grafo
    expect(m.indice.grafo({ estrutura: false }).elos.flat()).not.toContain("nao-existe");
  });

  it("uma nota nova conserta a ligação quebrada; apagar quebra de novo", async () => {
    m = await montar();
    escrever(m.raiz, "ideias/nao-existe.md", "agora existe");
    await m.indice.atualizar("ideias/nao-existe.md");
    expect(saidaPara(m, "ideias/Coração tranquilo.md", "nao-existe")?.para).toBe("ideias/nao-existe.md");
    rmSync(join(m.raiz, "ideias/nao-existe.md"));
    await m.indice.remover("ideias/nao-existe.md");
    expect(saidaPara(m, "ideias/Coração tranquilo.md", "nao-existe")?.para).toBeNull();
  });

  it("renomear (remover + atualizar) mantém o grafo coerente", async () => {
    m = await montar();
    const de = "ideias/Planejamento semanal.md";
    const para = "ideias/Plano da semana.md";
    renameSync(join(m.raiz, de), join(m.raiz, para));
    await m.indice.remover(de);
    await m.indice.atualizar(para);

    const g = m.indice.grafo();
    const ids = new Set(g.nos.map((n) => n.id));
    expect(ids.has(de)).toBe(false);
    expect(ids.has(para)).toBe(true);
    for (const [a, b] of g.elos) expect(ids.has(a) && ids.has(b)).toBe(true);
    // a ligação antiga ficou quebrada (o cofre é quem reescreve o texto), e ninguém aponta para a nota velha
    expect(saidaPara(m, "ideias/Coração tranquilo.md", "Planejamento semanal")?.quebrada).toBe(true);
    expect(await m.indice.ligacoesDeVolta(de)).toEqual([]);
    expect(m.indice.ligacoes(de)).toBeNull();

    // o cofre reescreve a ligação: o índice segue
    escrever(m.raiz, "ideias/Coração tranquilo.md", "# Coração tranquilo\n\nLiga com [[Plano da semana]].\n");
    await m.indice.atualizar("ideias/Coração tranquilo.md");
    expect(await m.indice.ligacoesDeVolta(para)).toEqual(["ideias/Coração tranquilo.md"]);
    expect(m.indice.grafo({ estrutura: false }).elos).toContainEqual(["ideias/Coração tranquilo.md", para]);
  });

  it("mover uma pasta inteira: atualizar a pasta nova e remover a velha", async () => {
    m = await montar();
    renameSync(join(m.raiz, "trabalho"), join(m.raiz, "projetos"));
    await m.indice.remover("trabalho");
    await m.indice.atualizar("projetos");
    const cs = m.indice.arvore().arquivos.map((a) => a.c);
    expect(cs.filter((c) => c.startsWith("trabalho/"))).toEqual([]);
    expect(cs).toContain("projetos/reunioes/retro.md");
    // a ligação relativa [[reunioes/retro]] continua valendo dentro da pasta nova
    expect(saidaPara(m, "projetos/proposta.md", "reunioes/retro")?.para).toBe("projetos/reunioes/retro.md");
  });

  it("reindexar do zero dá o mesmo resultado que o incremental", async () => {
    m = await montar();
    // uma sequência de mudanças incrementais
    renameSync(join(m.raiz, "ideias/Planejamento semanal.md"), join(m.raiz, "ideias/Plano.md"));
    await m.indice.remover("ideias/Planejamento semanal.md");
    await m.indice.atualizar("ideias/Plano.md");
    escrever(m.raiz, "ideias/nao-existe.md", "---\ntags: [nova]\n---\nVolta para [[Coração tranquilo]] e [[Plano]].\n");
    await m.indice.atualizar("ideias/nao-existe.md");
    escrever(m.raiz, "pessoas/ana.md", "---\ntipo: pessoa\n---\n# Ana\n\nAgora sem a cerâmica. [[viagens/lisboa]]\n");
    await m.indice.atualizar("pessoas/ana.md");
    rmSync(join(m.raiz, "viagens/lisboa.md"));
    await m.indice.remover("viagens/lisboa.md");
    escrever(m.raiz, ".lifeos/apps/viagens/app.yaml", "nome: Viagens\npasta: viagens\n");
    await m.indice.atualizar(".lifeos/apps/viagens/app.yaml");
    escrever(m.raiz, "viagens/porto.md", "# Porto\n\nTalvez depois de Lisboa.\n");
    await m.indice.atualizar("viagens");

    const incremental = retrato(m.indice);
    const db = abrirBanco(":memory:");
    try {
      const doZero = new IndiceDoCofre(db, m.raiz);
      await doZero.reindexar();
      expect(retrato(doZero)).toEqual(incremental);
    } finally {
      db.close();
    }
    // e reindexar o mesmo índice também não muda nada
    await m.indice.reindexar();
    expect(retrato(m.indice)).toEqual(incremental);
  });
});

describe("para rever", () => {
  it("nota inválida entra com o motivo; a válida não", async () => {
    m = await montar();
    const { notas, total } = m.indice.paraRever();
    const por = Object.fromEntries(notas.map((n) => [n.caminho, n.motivos.join(" | ")]));
    expect(Object.keys(por).sort()).toEqual(["diario/2026-11-25.md", "quebrada.md", "tarefas/casa/comprar filtro.md"]);
    expect(total).toBe(3);
    expect(por["diario/2026-11-25.md"]).toMatch(/^data: /);
    expect(por["quebrada.md"]).toMatch(/frontmatter/);
    expect(por["tarefas/casa/comprar filtro.md"]).toMatch(/id/);
    expect(por["tarefas/casa/comprar filtro.md"]).toMatch(/lista/);
    // data sem aspas no YAML (vira Date no gray-matter) continua válida
    expect(por["diario/2026-11-24.md"]).toBeUndefined();
  });

  it("consertar a nota tira de para rever", async () => {
    m = await montar();
    escrever(m.raiz, "diario/2026-11-25.md", "---\ntipo: diario\ndata: 2026-11-25\n---\nConsertado.\n");
    await m.indice.atualizar("diario/2026-11-25.md");
    expect(m.indice.paraRever().notas.map((n) => n.caminho)).not.toContain("diario/2026-11-25.md");
  });
});
