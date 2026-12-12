import { chmod } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { criarServicoFoco } from "../../ponte/src/dominio/foco.ts";
import { criarServicoHabitos } from "../../ponte/src/dominio/habitos.ts";
import { criarServicoTarefas } from "../../ponte/src/dominio/tarefas.ts";
import { hoje, isoLocal, somarDias } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, escreverArquivo, existeArquivo, lerArquivo, montar, type Montado } from "./dominio-dubles.ts";

/**
 * Reestruturação, ondas 6.3 e 6.4: tarefas, hábitos e foco saem das notas e vão para o `lifeos.db`. A importação só lê o cofre (as notas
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

describe("importar hábitos e foco (onda 6.4)", () => {
  const ck = (habito: string, data: string, valor: number | null = 1, em = `${data}T08:00:00-03:00`) => JSON.stringify(valor === null ? { habito, data, feito: true, em } : { habito, data, valor, em });

  async function semearHabitos(h: string) {
    await escreverArquivo(m.raiz, "habitos/ler.md", `---\ntipo: habito\nnome: Ler\nrepete: dia\ncriada: ${somarDias(h, -60)}\n---\nUma nota sobre ler.\n`);
    await escreverArquivo(m.raiz, "habitos/meditar.md", `---\ntipo: habito\nid: meditar\nnome: Meditar\nmeta: "10 min"\ndias: [seg, qua, sex]\ncriada: ${somarDias(h, -30)}\n---\n`);
    await escreverArquivo(m.raiz, "habitos/revisao-2026-48.md", "---\ntipo: revisao-habitos\nsemana: 2026-48\n---\n");
    await escreverArquivo(m.raiz, "habitos/quebrado.md", "---\ntipo: habito\nnome: [sem fechar\n---\n");
    const feitos = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13].map((k) => somarDias(h, -k)); // furo no dia −6
    const linhas = [
      ...feitos.map((d) => ck("ler", d)),
      ck("ler", h), // marcado e desmarcado hoje: vale a última
      ck("ler", h, 0, `${h}T09:00:00-03:00`),
      ck("meditar", somarDias(h, -2), null), // a forma do cofre-modelo (feito: true)
      ck("ler", somarDias(h, -1)), // a mesma linha de novo: entra de novo (e não muda nada)
      "{ quebrada",
      JSON.stringify({ habito: "ler", data: "ontem", valor: 1, em: "x" }),
    ];
    await escreverArquivo(m.raiz, "habitos/registro.jsonl", linhas.join("\n") + "\n");
  }

  it("hábitos: importa definições e check-ins, confere sequências e mapa de calor, e não duplica", async () => {
    const h = hoje(FUSO);
    await semearHabitos(h);
    const antes = await lerArquivo(m.raiz, "habitos/registro.jsonl");

    const ler = (await m.pedir("GET", "/api/habitos/ler")).corpo;
    expect(ler).toMatchObject({ seq: 5, hoje: false, numeros: { atual: 5, melhor: 7, total: 12 } });
    expect(ler.hist.slice(-6)).toEqual([0, 1, 1, 1, 1, 1]);
    expect((await m.pedir("GET", "/api/habitos/meditar")).corpo).toMatchObject({ meta: "10 min", dias: [0, 2, 4] });
    expect((await m.pedir("GET", "/api/habitos")).corpo.map((x: { id: string }) => x.id).sort()).toEqual(["ler", "meditar"]);

    const s = criarServicoHabitos(m.ctx);
    const rel = s.relatorio()!;
    expect(rel).toMatchObject({
      recurso: "habitos",
      primeira: true,
      contagens: { notas_lidas: 4, habitos: 2, importados: 2, nao_sao_habito: 1, linhas_lidas: 18, registros_importados: 16, de_fora: 3 },
      conferencia: { ok: true },
    });
    expect(rel.conferencia.detalhes[0]).toMatch(/sequências e mapa de calor iguais/);
    expect(rel.de_fora.map((d) => d.origem).sort()).toEqual(["habitos/quebrado.md", "habitos/registro.jsonl, linha 17", "habitos/registro.jsonl, linha 18"]);
    const ent = m.ctx.db.prepare("SELECT titulo, resumo FROM entregas WHERE execucao = 'migracao-banco'").all() as Array<{ titulo: string; resumo: string }>;
    expect(ent).toEqual([{ titulo: "Hábitos no banco do LifeOS", resumo: expect.stringMatching(/2 hábitos e 16 check-ins importados; 3 ficaram de fora\. As contagens e as sequências batem\./) }]);

    // de novo: nada entra em dobro; o arquivo e as notas ficam iguais
    expect(await s.importar()).toMatchObject({ contagens: { importados: 0, registros_importados: 0 } }); // só a nota quebrada é relida
    await m.pedir("GET", "/api/habitos");
    expect(contar("SELECT COUNT(*) AS n FROM habitos")).toBe(2);
    expect(contar("SELECT COUNT(*) AS n FROM habitos_registros")).toBe(16);
    expect(await lerArquivo(m.raiz, "habitos/registro.jsonl")).toBe(antes);
    expect(analisarNota(await lerArquivo(m.raiz, "habitos/meditar.md")).fm.meta).toBe("10 min");

    // uma linha acrescentada no arquivo depois entra; as de antes, não
    await escreverArquivo(m.raiz, "habitos/registro.jsonl", antes + ck("ler", h, 1, `${h}T10:00:00-03:00`) + "\n");
    expect((await m.pedir("GET", "/api/habitos/ler")).corpo).toMatchObject({ hoje: true, numeros: { atual: 6 } });
    expect(contar("SELECT COUNT(*) AS n FROM habitos_registros")).toBe(17);

    // marcar na tela grava no banco, e um serviço novo (a ponte reiniciada) lê igual
    await m.pedir("POST", "/api/habitos/ler/checkin", { feito: false });
    expect((await criarServicoHabitos(m.ctx).obter("ler")).hoje).toBe(false);
    expect(await existeArquivo(m.raiz, "habitos/registro.jsonl")).toBe(true);
    expect(await lerArquivo(m.raiz, "habitos/registro.jsonl")).not.toContain(`${h}T10:00:00-03:00","valor":0`);
  });

  it("um hábito criado na tela não colide com a nota de antes", async () => {
    const h = hoje(FUSO);
    await semearHabitos(h);
    const r = await m.pedir("POST", "/api/habitos", { nome: "Ler" });
    expect(r.corpo.id).toBe("ler-2");
  });

  it("foco: importa as sessões, confere os totais e não duplica", async () => {
    const h = hoje(FUSO);
    const linhas = [
      JSON.stringify({ inicio: isoLocal(h, "09:00", FUSO), fim: isoLocal(h, "09:25", FUSO), modo: "pomodoro", tarefa: "tarefas/casa/1.md" }),
      JSON.stringify({ inicio: isoLocal(somarDias(h, -1), "10:00", FUSO), fim: isoLocal(somarDias(h, -1), "10:40", FUSO), modo: "crono", tarefa: null }),
      JSON.stringify({ inicio: isoLocal(somarDias(h, -1), "11:00", FUSO), fim: isoLocal(somarDias(h, -1), "11:25", FUSO), modo: "pomo" }),
      JSON.stringify({ inicio: "ontem", fim: "hoje", modo: "pomodoro" }),
      JSON.stringify({ inicio: isoLocal(h, "12:00", FUSO), fim: isoLocal(h, "12:25", FUSO), modo: "corrida" }),
      "nem json",
    ];
    await escreverArquivo(m.raiz, "foco/registro.jsonl", linhas.join("\n") + "\n");
    const g = (await m.pedir("GET", "/api/foco")).corpo;
    expect(g.sessoes).toHaveLength(1);
    expect(g.sessoes[0]).toMatchObject({ tarefa: "tarefas/casa/1.md", min: 25, tipo: "pomo" });
    expect(g.total).toMatchObject({ pomos: 2, minutos: 90, sequencia: 2, hoje: { pomos: 1, minutos: 25 } });

    const s = criarServicoFoco(m.ctx);
    expect(s.relatorio()).toMatchObject({ recurso: "foco", contagens: { linhas_lidas: 6, sessoes: 3, importadas: 3, de_fora: 3 }, conferencia: { ok: true } });
    expect(await s.importar()).toBeNull(); // o arquivo não mudou
    await m.pedir("POST", "/api/foco", { min: 10, modo: "cronometro", inicio: isoLocal(h, "13:00", FUSO) });
    expect(contar("SELECT COUNT(*) AS n FROM foco_sessoes")).toBe(4);
    expect((await lerArquivo(m.raiz, "foco/registro.jsonl")).trim().split("\n")).toHaveLength(6);
    const ent = m.ctx.db.prepare("SELECT titulo, resumo FROM entregas WHERE execucao = 'migracao-banco'").all();
    expect(ent).toEqual([{ titulo: "Foco no banco do LifeOS", resumo: "3 sessões de foco importadas; 3 ficaram de fora. A contagem bate." }]);
  });

  it("exportar hábitos e foco para nota", async () => {
    const h = hoje(FUSO);
    await semearHabitos(h);
    await m.pedir("POST", "/api/foco", { min: 25, modo: "pomo", inicio: isoLocal(h, "08:00", FUSO) });
    const eh = await m.pedir("POST", "/api/habitos/exportar");
    expect(eh.status).toBe(201);
    expect(eh.corpo).toMatchObject({ habitos: 2, registros: 16, caminho: expect.stringMatching(/^habitos\/exportados\/.+\.md$/) });
    const nh = analisarNota(await lerArquivo(m.raiz, eh.corpo.caminho));
    expect(nh.corpo).toContain("| Ler | todo dia | 5 | 7 | 12 |  |");
    expect(nh.corpo).toContain('{"habito":"meditar","data":');
    const ef = await m.pedir("POST", "/api/foco/exportar");
    expect(ef.corpo).toMatchObject({ sessoes: 1, caminho: expect.stringMatching(/^foco\/exportados\/.+\.md$/) });
    expect(analisarNota(await lerArquivo(m.raiz, ef.corpo.caminho)).corpo).toContain("| 25 | pomodoro |");
    // a exportação não volta como hábito
    expect((await m.pedir("GET", "/api/habitos")).corpo).toHaveLength(2);
  });
});
