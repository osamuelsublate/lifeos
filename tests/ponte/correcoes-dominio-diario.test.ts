import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { comReflexao, reflexaoDe, secoes } from "../../ponte/src/dominio/diario.ts";
import { hoje, somarDias } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, escreverArquivo, lerArquivo, montar, type Montado } from "./dominio-dubles.ts";

/** Correções da revisão independente (28/11): diário, itens 11 e 12. */

let m: Montado;
beforeEach(async () => {
  m = await montar();
});
afterEach(async () => {
  await m.fechar();
});
const ontem = () => somarDias(hoje(FUSO), -1);

describe("item 11: uma linha `## …` da pessoa não vira seção", () => {
  const texto = "Dia puxado.\n\n## Resumo do Claude\n\nEu mesma escrevi isto.\n\n## Anotações\nnão é seção";

  it("o texto volta igual, e o Resumo e as Anotações de verdade ficam intactos", async () => {
    const d = ontem();
    await escreverArquivo(
      m.raiz,
      `diario/${d}.md`,
      `---\ntipo: diario\ndata: ${d}\npergunta: "Como foi?"\n---\n\n## Reflexão\n\nAntes.\n\n## Resumo do Claude\n\n> O resumo de verdade.\n\n## Anotações\n\nA anotação de verdade.\n`,
    );
    const r = await m.pedir("PUT", `/api/diario/${d}`, { texto });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ texto, resumo: "O resumo de verdade.", anotacoes: "A anotação de verdade." });
    const g = (await m.pedir("GET", `/api/diario/${d}`)).corpo;
    expect(g).toMatchObject({ texto, resumo: "O resumo de verdade.", anotacoes: "A anotação de verdade." });
    const corpo = analisarNota(await lerArquivo(m.raiz, `diario/${d}.md`)).corpo;
    expect(secoes(corpo).map((s) => s.titulo)).toEqual([null, "Reflexão", "Resumo do Claude", "Anotações"]);

    // reescrever de novo não deixa sobra
    const r2 = await m.pedir("PUT", `/api/diario/${d}`, { texto: "Só isto." });
    expect(r2.corpo).toMatchObject({ texto: "Só isto.", resumo: "O resumo de verdade.", anotacoes: "A anotação de verdade." });
    expect(analisarNota(await lerArquivo(m.raiz, `diario/${d}.md`)).corpo).not.toContain("Eu mesma escrevi");
  });

  it("ida e volta sem perder nada, inclusive uma barra que a pessoa escreveu", () => {
    const t = "a\n## b\n\\## c\n##d\n### e";
    const corpo = comReflexao("## Reflexão\n\n## Resumo do Claude\n\n> r\n", t);
    expect(reflexaoDe(corpo)).toBe(t);
    expect(secoes(corpo).map((s) => s.titulo)).toEqual([null, "Reflexão", "Resumo do Claude"]);
  });

  it("o formato atual continua sendo lido", () => {
    expect(reflexaoDe("## Reflexão\n\nTexto antigo.\n\n## Resumo do Claude\n\n> r\n")).toBe("Texto antigo.");
  });
});

describe("item 12: nota solta do diário com título", () => {
  it("salvar troca o texto, sem duplicar o antigo, e mantém o título", async () => {
    const d = ontem();
    await escreverArquivo(m.raiz, `diario/${d}.md`, `---\ntipo: diario\ndata: ${d}\npergunta: "Como foi?"\n---\n\n# Um dia de chuva\n\nTexto antigo escrito à mão.\n`);
    expect((await m.pedir("GET", `/api/diario/${d}`)).corpo.texto).toBe("Texto antigo escrito à mão.");
    const r = await m.pedir("PUT", `/api/diario/${d}`, { texto: "Texto antigo escrito à mão, e mais um pouco." });
    expect(r.corpo.texto).toBe("Texto antigo escrito à mão, e mais um pouco.");
    const corpo = analisarNota(await lerArquivo(m.raiz, `diario/${d}.md`)).corpo;
    expect(corpo.match(/Texto antigo escrito à mão/g)).toHaveLength(1);
    expect(corpo.startsWith("# Um dia de chuva\n")).toBe(true);
  });
});
