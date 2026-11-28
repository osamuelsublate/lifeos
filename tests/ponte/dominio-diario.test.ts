import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { hoje, somarDias } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, escreverArquivo, lerArquivo, montar, type Montado } from "./dominio-dubles.ts";

let m: Montado;
let h: string;
beforeEach(async () => {
  m = await montar();
  h = hoje(FUSO);
});
afterEach(async () => {
  await m.fechar();
});

describe("diário", () => {
  it("um dia sem nota vem vazio, com a pergunta aberta", async () => {
    const r = await m.pedir("GET", `/api/diario/${h}`);
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ data: h, existe: false, texto: "", humor: null, respondido: false, pergunta: "Me conta: como tem sido o seu dia até agora?" });
  });

  it("PUT cria a nota do dia com a Reflexão e o humor", async () => {
    const r = await m.pedir("PUT", `/api/diario/${h}`, { texto: "Dia bom.\n\nTreinei cedo.", humor: 4 });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ data: h, existe: true, texto: "Dia bom.\n\nTreinei cedo.", humor: 4, respondido: true, palavras: 4 });
    const n = analisarNota(await lerArquivo(m.raiz, `diario/${h}.md`));
    expect(n.fm).toMatchObject({ tipo: "diario", data: h, humor: 4, respondido: true, pergunta: expect.any(String) });
    expect(n.corpo).toContain("## Reflexão\n\nDia bom.\n\nTreinei cedo.\n");
    expect(m.eventos.some((e) => (e.dado as { recurso: string }).recurso === "diario")).toBe(true);
  });

  it("reescrever a Reflexão não toca no Resumo do Claude, em O dia nem nas Anotações", async () => {
    const ontem = somarDias(h, -1);
    await escreverArquivo(
      m.raiz,
      `diario/${ontem}.md`,
      `---\ntipo: diario\ndata: ${ontem}\npergunta: "Como foi?"\nhumor: 2\nsono: "6 h 05"\n---\n\n## Reflexão\n\nTexto antigo.\n\n## Resumo do Claude\n\n> Dia de baixa energia.\n\n## O dia\n\n- **Feito:** nada\n\n## Anotações\n\nMinha anotação.\n`,
    );
    const r = await m.pedir("PUT", `/api/diario/${ontem}`, { texto: "Texto novo." });
    expect(r.corpo).toMatchObject({ texto: "Texto novo.", humor: 2, resumo: "Dia de baixa energia.", anotacoes: "Minha anotação.", sono: "6 h 05", pergunta: "Como foi?" });
    const corpo = analisarNota(await lerArquivo(m.raiz, `diario/${ontem}.md`)).corpo;
    expect(corpo).toContain("## Reflexão\n\nTexto novo.\n\n## Resumo do Claude\n\n> Dia de baixa energia.");
    expect(corpo).toContain("## O dia\n\n- **Feito:** nada");
    expect(corpo).toContain("## Anotações\n\nMinha anotação.");
    expect(corpo).not.toContain("Texto antigo");

    // só o humor: o texto fica
    const so = await m.pedir("PUT", `/api/diario/${ontem}`, { humor: 5 });
    expect(so.corpo).toMatchObject({ humor: 5, texto: "Texto novo." });
  });

  it("recusa data inválida, dia que não chegou e campo que não é da pessoa", async () => {
    for (const d of ["2026-02-30", "26-11-2026", "hoje", "2026-1-5"]) {
      expect((await m.pedir("PUT", `/api/diario/${d}`, { texto: "x" })).status).toBe(400);
      expect((await m.pedir("GET", `/api/diario/${d}`)).status).toBe(400);
    }
    expect((await m.pedir("PUT", `/api/diario/${somarDias(h, 1)}`, { texto: "x" })).status).toBe(400);
    expect((await m.pedir("PUT", `/api/diario/${h}`, { humor: 7 })).status).toBe(400);
    expect((await m.pedir("PUT", `/api/diario/${h}`, { resumo: "o Claude não escreve por aqui" })).status).toBe(400);
    expect((await m.pedir("GET", "/api/diario?de=ontem")).status).toBe(400);
  });

  it("a lista e a fatia do estado trazem os últimos 60 dias, sem o corpo", async () => {
    await m.pedir("PUT", `/api/diario/${h}`, { texto: "Hoje.", humor: 3 });
    await m.pedir("PUT", `/api/diario/${somarDias(h, -10)}`, { texto: "Dez dias atrás." });
    await m.pedir("PUT", `/api/diario/${somarDias(h, -90)}`, { texto: "Longe." });
    const l = (await m.pedir("GET", "/api/diario")).corpo;
    expect(l.map((d: { data: string }) => d.data)).toEqual([h, somarDias(h, -10)]);
    expect(l[0]).toMatchObject({ trecho: "Hoje.", humor: 3 });
    expect(l[0].corpo).toBeUndefined();
    const tudo = (await m.pedir("GET", `/api/diario?de=${somarDias(h, -100)}&ate=${h}`)).corpo;
    expect(tudo).toHaveLength(3);
    const e = (await m.pedir("GET", "/api/estado")).corpo;
    expect(e.diario.map((d: { data: string }) => d.data)).toEqual([h, somarDias(h, -10)]);
  });

  it("uma nota escrita à mão, sem seções, vira a Reflexão", async () => {
    await escreverArquivo(m.raiz, `diario/${h}.md`, `---\ntipo: diario\ndata: ${h}\npergunta: "?"\n---\nEscrevi direto no arquivo.\n`);
    expect((await m.pedir("GET", `/api/diario/${h}`)).corpo.texto).toBe("Escrevi direto no arquivo.");
    await m.pedir("PUT", `/api/diario/${h}`, { texto: "Agora pela tela." });
    const corpo = analisarNota(await lerArquivo(m.raiz, `diario/${h}.md`)).corpo;
    expect(corpo.trim()).toBe("## Reflexão\n\nAgora pela tela.");
  });
});

describe("preferências", () => {
  it("merge raso por chave, sem apagar as dos outros; null tira a chave", async () => {
    expect((await m.pedir("GET", "/api/preferencias")).corpo).toEqual({});
    await m.pedir("PUT", "/api/preferencias", { "lifeos-inicio-v2": { itens: [{ id: "agenda", x: 0 }] }, "lifeos-tema": "escuro" });
    const r = await m.pedir("PUT", "/api/preferencias", { "lifeos-apps-fixados": ["financas"], "lifeos-tema": "claro" });
    expect(r.corpo).toEqual({ "lifeos-inicio-v2": { itens: [{ id: "agenda", x: 0 }] }, "lifeos-tema": "claro", "lifeos-apps-fixados": ["financas"] });
    // o valor de uma chave é trocado inteiro (merge raso), não mesclado por dentro
    await m.pedir("PUT", "/api/preferencias", { "lifeos-inicio-v2": { itens: [] }, "lifeos-tema": null });
    const g = (await m.pedir("GET", "/api/preferencias")).corpo;
    expect(g).toEqual({ "lifeos-inicio-v2": { itens: [] }, "lifeos-apps-fixados": ["financas"] });
    expect(JSON.parse(await lerArquivo(m.raiz, ".lifeos/preferencias.json"))).toEqual(g);
    expect((await m.pedir("GET", "/api/estado")).corpo.preferencias).toEqual(g);
  });

  it("recusa o que não é um objeto e sobrevive a um arquivo quebrado", async () => {
    expect((await m.pedir("PUT", "/api/preferencias", [1, 2])).status).toBe(400);
    await escreverArquivo(m.raiz, ".lifeos/preferencias.json", "{ quebrado");
    expect((await m.pedir("GET", "/api/preferencias")).corpo).toEqual({});
    // gravar por cima apagaria tudo: 409, e o arquivo fica (revisão de 28/11, item 17)
    expect((await m.pedir("PUT", "/api/preferencias", { a: 1 })).status).toBe(409);
    expect(await lerArquivo(m.raiz, ".lifeos/preferencias.json")).toBe("{ quebrado");
  });
});
