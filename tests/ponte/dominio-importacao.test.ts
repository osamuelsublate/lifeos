import { chmod } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { criarServicoTarefas } from "../../ponte/src/dominio/tarefas.ts";
import { escreverArquivo, existeArquivo, lerArquivo, montar, type Montado } from "./dominio-dubles.ts";

/**
 * Reestruturação, onda 6.3: as tarefas saem das notas e vão para o `lifeos.db`. A importação só lê o cofre (as notas
 * ficam como estavam), confere a contagem, grava o relatório e não duplica nada ao rodar de novo.
 */

let m: Montado;
beforeEach(async () => {
  m = await montar();
});
afterEach(async () => {
  await m.fechar();
});

const tarefa = (id: string, titulo: string, extra = "") => `---\ntipo: tarefa\nid: ${id}\ntitulo: ${titulo}\n${extra}---\n`;
const contar = (sql: string) => (m.ctx.db.prepare(sql).get() as { n: number }).n;

async function semearTarefas() {
  await escreverArquivo(m.raiz, "tarefas/casa/_lista.md", "---\ntipo: lista\nnome: Casa\n---\n");
  await escreverArquivo(m.raiz, "tarefas/casa/1.md", tarefa("1", "Trocar a lâmpada", "lista: casa\ndata: 2026-12-10\nhora: \"09:30\"\nprioridade: 2\nnasceu_de: \"[[entrada/lampada]]\"\n"));
  await escreverArquivo(m.raiz, "tarefas/casa/2.md", tarefa("2", "Pagar a luz", "lista: casa\nfeita: true\nfeita_em: 2026-12-01T10:00:00-03:00\nrepete: { freq: mensal, intervalo: 1 }\n"));
  await escreverArquivo(m.raiz, "tarefas/caixa-de-entrada/t-0142.md", "---\ntipo: tarefa\nid: t-0142\nprioridade: alta\nlembrete: 30min\nsubtarefas:\n  - { texto: Revisar, feita: true }\n---\n# Revisar a proposta\n\nDescrição.\n");
  // a mesma id em duas notas (acontece num cofre editado à mão): as duas aparecem, como antes
  await escreverArquivo(m.raiz, "tarefas/caixa-de-entrada/copia.md", tarefa("2", "Pagar a luz (cópia)"));
  await escreverArquivo(m.raiz, "tarefas/casa/quebrada.md", "---\ntipo: tarefa\ntitulo: [sem fechar\n---\n");
  await escreverArquivo(m.raiz, "tarefas/casa/anotacao.md", "---\ntipo: nota\n---\nNão é tarefa.\n");
  await escreverArquivo(m.raiz, "tarefas/anexos/1-foto.md", "não entra");
}

describe("importar as tarefas das notas (onda 6.3)", () => {
  it("na primeira leitura importa tudo, confere a contagem, grava o relatório e não mexe nas notas", async () => {
    await semearTarefas();
    const antes = await lerArquivo(m.raiz, "tarefas/casa/1.md");

    const r = await m.pedir("GET", "/api/tarefas");
    expect(r.status).toBe(200);
    expect(r.corpo.map((t: { titulo: string }) => t.titulo).sort()).toEqual(["Pagar a luz", "Pagar a luz (cópia)", "Revisar a proposta", "Trocar a lâmpada"]);
    const t1 = r.corpo.find((t: { id: unknown }) => t.id === 1);
    expect(t1).toMatchObject({ lista: "casa", caminho: "tarefas/casa/1.md", data: "2026-12-10", hora: "09:30", prioridade: 2, feita: false });
    const t142 = r.corpo.find((t: { id: unknown }) => t.id === "t-0142");
    expect(t142).toMatchObject({ prioridade: 3, lembrete: 30, sub: [{ txt: "Revisar", feito: true }], desc: "Descrição.", lista: "caixa-de-entrada" });
    expect(r.corpo.find((t: { titulo: string }) => t.titulo === "Pagar a luz").repeticao).toMatchObject({ freq: "mensal" });

    const rel = criarServicoTarefas(m.ctx).relatorio()!;
    expect(rel).toMatchObject({
      recurso: "tarefas",
      primeira: true,
      contagens: { notas_lidas: 6, tarefas: 4, importadas: 4, repetidas: 0, nao_sao_tarefa: 1, de_fora: 1, abertas_antes: 3, feitas_antes: 1, abertas_depois: 3, feitas_depois: 1 },
      conferencia: { ok: true },
    });
    expect(rel.de_fora).toEqual([{ origem: "tarefas/casa/quebrada.md", motivo: expect.stringMatching(/frontmatter/) }]);

    // o relatório vira entrega
    const ent = m.ctx.db.prepare("SELECT titulo, resumo, md FROM entregas WHERE execucao = 'migracao-banco'").all() as Array<{ titulo: string; resumo: string; md: string }>;
    expect(ent).toHaveLength(1);
    expect(ent[0]!.titulo).toBe("Tarefas no banco do LifeOS");
    expect(ent[0]!.resumo).toMatch(/4 de 4 tarefas importadas.*1 ficaram de fora.*A contagem bate/);
    expect(ent[0]!.md).toContain("tarefas/casa/quebrada.md");

    // as propriedades livres vão junto, e as notas ficam iguais
    expect(JSON.parse(String((m.ctx.db.prepare("SELECT extras FROM tarefas WHERE id = '1'").get() as { extras: string }).extras))).toEqual({ nasceu_de: "[[entrada/lampada]]" });
    expect(await lerArquivo(m.raiz, "tarefas/casa/1.md")).toBe(antes);
    expect(analisarNota(await lerArquivo(m.raiz, "tarefas/caixa-de-entrada/t-0142.md")).fm.prioridade).toBe("alta");
  });

  it("rodar duas vezes não duplica", async () => {
    await semearTarefas();
    const s = criarServicoTarefas(m.ctx);
    const r1 = await s.importar();
    expect(r1!.contagens.importadas).toBe(4);
    // de novo: só a nota quebrada é relida (fica de fora até ser consertada); nada entra em dobro
    const r2 = await s.importar();
    expect(r2!.contagens).toMatchObject({ notas_lidas: 1, importadas: 0, ja_no_banco: 5, de_fora: 1 });
    await m.pedir("GET", "/api/tarefas");
    await m.pedir("GET", "/api/tarefas");
    expect(contar("SELECT COUNT(*) AS n FROM tarefas")).toBe(4);
    expect(m.ctx.db.prepare("SELECT COUNT(*) AS n FROM entregas WHERE execucao = 'migracao-banco'").get()).toEqual({ n: 1 });
  });

  it("depois da primeira, a nota nova escrita fora da tela entra; cópia de uma tarefa do banco, não", async () => {
    await semearTarefas();
    await m.pedir("GET", "/api/tarefas");
    // a triagem da caixa de entrada ainda escreve a tarefa como nota
    await escreverArquivo(m.raiz, "tarefas/caixa-de-entrada/t-novo.md", tarefa("t-novo", "Da triagem", "lista: caixa-de-entrada\n"));
    await escreverArquivo(m.raiz, "tarefas/casa/movida.md", tarefa("1", "Trocar a lâmpada", "lista: casa\n"));
    const r = (await m.pedir("GET", "/api/tarefas")).corpo as Array<{ titulo: string }>;
    expect(r.map((t) => t.titulo)).toContain("Da triagem");
    expect(r.filter((t) => t.titulo === "Trocar a lâmpada")).toHaveLength(1);
    expect(contar("SELECT COUNT(*) AS n FROM tarefas")).toBe(5);
    // o relatório da primeira continua o mesmo; a passada de depois tem o seu
    expect(criarServicoTarefas(m.ctx).relatorio()!.contagens.importadas).toBe(4);
  });

  it("a nota que não dá para ler fica de fora sem derrubar a importação", async () => {
    await escreverArquivo(m.raiz, "tarefas/casa/1.md", tarefa("1", "Boa"));
    await escreverArquivo(m.raiz, "tarefas/casa/2.md", tarefa("2", "Trancada"));
    await chmod(join(m.raiz, "tarefas/casa/2.md"), 0o000);
    try {
      const r = await m.pedir("GET", "/api/tarefas");
      expect(r.status).toBe(200);
      expect(r.corpo.map((t: { titulo: string }) => t.titulo)).toEqual(["Boa"]);
      const rel = criarServicoTarefas(m.ctx).relatorio()!;
      expect(rel.contagens).toMatchObject({ importadas: 1, de_fora: 1 });
      expect(rel.de_fora[0]!.origem).toBe("tarefas/casa/2.md");
    } finally {
      await chmod(join(m.raiz, "tarefas/casa/2.md"), 0o644);
    }
    // destrancada, entra na próxima leitura
    expect((await m.pedir("GET", "/api/tarefas")).corpo.map((t: { titulo: string }) => t.titulo)).toEqual(["Boa", "Trancada"]);
  });

  it("cofre vazio: nada a importar, relatório guardado e nenhuma entrega", async () => {
    expect((await m.pedir("GET", "/api/tarefas")).corpo).toEqual([]);
    expect(criarServicoTarefas(m.ctx).relatorio()).toMatchObject({ contagens: { notas_lidas: 0, importadas: 0 }, conferencia: { ok: true } });
    expect(contar("SELECT COUNT(*) AS n FROM entregas")).toBe(0);
  });

  it("criar, concluir e mudar de lista gravam no banco; um serviço novo (a ponte reiniciada) lê igual", async () => {
    await semearTarefas();
    const nova = (await m.pedir("POST", "/api/tarefas", { titulo: "Nova", data: "2026-12-13" })).corpo;
    expect(nova.id).toBe(143); // o maior número de id (t-0142) + 1
    await m.pedir("PATCH", "/api/tarefas/1", { feita: true, dominio: null });
    const depois = await criarServicoTarefas(m.ctx).listar();
    expect(depois.find((t) => t.id === 1)).toMatchObject({ feita: true, lista: "caixa-de-entrada", caminho: "tarefas/caixa-de-entrada/1.md" });
    expect(depois.find((t) => t.id === 143)).toMatchObject({ titulo: "Nova", data: "2026-12-13" });
    expect(await existeArquivo(m.raiz, "tarefas/caixa-de-entrada/1.md")).toBe(false);
    expect(await existeArquivo(m.raiz, "tarefas/casa/1.md")).toBe(true);
  });

  it("exportar para nota: uma nota com as tarefas, que não volta como tarefa", async () => {
    await semearTarefas();
    const r = await m.pedir("POST", "/api/tarefas/exportar");
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ total: 4, caminho: expect.stringMatching(/^tarefas\/exportadas\/\d{4}-\d{2}-\d{2}-\d{4}\.md$/) });
    const nota = analisarNota(await lerArquivo(m.raiz, r.corpo.caminho));
    expect(nota.fm.tipo).toBe("nota");
    expect(nota.corpo).toContain("## Caixa de entrada");
    expect(nota.corpo).toContain("## Casa");
    expect(nota.corpo).toContain("- [x] Pagar a luz");
    expect(nota.corpo).toContain("- [ ] Trocar a lâmpada (2026-12-10 09:30 · prioridade 2) · id 1");
    expect((await m.pedir("GET", "/api/tarefas")).corpo).toHaveLength(4);
  });

  it("o serviço `tarefas` lista do banco (os lembretes e o e-mail leem por ele)", async () => {
    await semearTarefas();
    const s = m.ctx.servicos.get("tarefas") as { listar: () => Promise<unknown[]>; listas: () => Promise<Array<{ id: string }>> };
    expect(await s.listar()).toHaveLength(4);
    expect((await s.listas()).map((l) => l.id)).toEqual(["casa"]);
  });
});
