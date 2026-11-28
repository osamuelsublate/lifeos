import { describe, expect, it } from "vitest";
import { acharLigacoes, reescreverLigacoes } from "../../ponte/src/cofre/formato.ts";
import { resumoDe } from "../../ponte/src/indice/texto.ts";

/** Achado 1: as regex de ligações eram quadráticas (ou cúbicas) numa linha com `[[a` repetido. */

const MALVADA = "[[a".repeat(Math.ceil((512 * 1024) / 3)).slice(0, 512 * 1024);

// as regex de antes, só para comparar o resultado em textos normais (curtos)
function acharAntes(corpo: string): string[] {
  const vistos = new Set<string>();
  for (const m of corpo.matchAll(/!?\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g)) {
    const alvo = m[1]?.trim();
    if (alvo) vistos.add(alvo);
  }
  return [...vistos];
}
function reescreverAntes(corpo: string, de: string, para: string): string {
  const tira = (s: string) => s.replace(/\.md$/, "");
  const alvos = new Set([tira(de), tira(de).split("/").pop()!]);
  return corpo.replace(/(!?)\[\[([^\]|#\n]+)((?:#[^\]|\n]*)?(?:\|[^\]\n]*)?)\]\]/g, (todo, ex: string, alvo: string, resto: string) =>
    alvos.has(tira(alvo.trim())) ? `${ex}[[${tira(para)}${resto}]]` : todo,
  );
}
function resumoAntes(corpo: string): string {
  for (const l of corpo.split("\n")) {
    const t = l
      .replace(/^[#>\-*\d.\s]+/, "")
      .replace(/!?\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, x: string, y: string) => y || x.split("/").pop()!.replace(/\.md$/, ""))
      .replace(/[*_`]/g, "")
      .trim();
    if (t.split(/\s+/).length >= 4 && !/^\w+:\s/.test(t)) return t.length > 120 ? t.slice(0, 117).trimEnd() + "…" : t;
  }
  return "";
}

const CASOS = [
  "Ver [[ideias/sono|o sono]], [[sono#Antes de dormir]] e ![[sono]]. Outra: [[cafe]].",
  "[[ideias/sono.md|com extensão]] e [[ sono ]] e [[sono|]] e [[sono#]]",
  "[[a|b|c]] [[d#e#f]] [[g#h|i]] [[[j]]] [[k]]] [[#só seção]] [[|só rótulo]] [[l] ![[m]]![[n]] !![[o]]",
  "[[#x[[sono]] [[|y[[ideias/sono#s|r]] fim",
  "texto [[sem fim e [[outro]] e ]] solto [[ ]] [[]]",
  "- [ ] tarefa [[pessoas/ana]] com [[Pessoas/Ana|a Ana]] e [[casa/obra.md]]",
  "lista: [[a]], [[b]], [[c]]",
];

const tempo = (f: () => unknown) => {
  const t = performance.now();
  f();
  return performance.now() - t;
};

describe("ligações sem ReDoS", () => {
  it("acharLigacoes com 512 KB de `[[a` leva menos de 200 ms", () => {
    expect(tempo(() => acharLigacoes(MALVADA))).toBeLessThan(200);
  });

  it("reescreverLigacoes com 512 KB de `[[a` leva menos de 200 ms", () => {
    expect(tempo(() => reescreverLigacoes(MALVADA, "a.md", "b.md"))).toBeLessThan(200);
  });

  it("resumoDe com 512 KB de `[[a` (uma linha) leva menos de 200 ms", () => {
    expect(tempo(() => resumoDe(MALVADA + " uma duas três quatro"))).toBeLessThan(200);
  });

  it("os casos normais dão o mesmo resultado que as regex de antes", () => {
    for (const t of CASOS) {
      expect(acharLigacoes(t), t).toEqual(acharAntes(t));
      expect(reescreverLigacoes(t, "ideias/sono.md", "saude/sono.md"), t).toBe(reescreverAntes(t, "ideias/sono.md", "saude/sono.md"));
      expect(resumoDe(t + " uma duas três quatro"), t).toBe(resumoAntes(t + " uma duas três quatro"));
    }
  });

  it("os casos normais, escritos", () => {
    expect(acharLigacoes("Ver [[ideias/sono|o sono]], [[sono#Antes]] e ![[sono]]. Outra: [[ cafe ]] [[]] [[x\ny]]")).toEqual([
      "ideias/sono",
      "sono",
      "cafe",
    ]);
    expect(acharLigacoes("[[a|b|c]] [[d#e#f]] [[g#h|i]] [[[j]]] [[k]]]")).toEqual(["a", "d", "g", "[j", "k"]);
    expect(acharLigacoes("[[#só seção]] [[|só rótulo]] [[l]")).toEqual([]);
    expect(
      reescreverLigacoes("[[ideias/sono|o sono]] [[sono#Antes]] ![[sono]] [[sono.md]] [[cafe]]", "ideias/sono.md", "saude/sono.md"),
    ).toBe("[[saude/sono|o sono]] [[saude/sono#Antes]] ![[saude/sono]] [[saude/sono]] [[cafe]]");
    expect(resumoDe("Fui ao [[pessoas/ana|almoço com a Ana]] e [[casa/obra.md]] hoje cedo")).toBe("Fui ao almoço com a Ana e obra hoje cedo");
    expect(resumoDe("Vi [[a]] [[b|c]] e mais umas coisas")).toBe("Vi a c e mais umas coisas");
  });

  it("um alvo com mais de 300 caracteres entre os colchetes não é ligação", () => {
    expect(acharLigacoes(`[[${"x".repeat(301)}]]`)).toEqual([]);
    expect(acharLigacoes(`[[${"x".repeat(300)}]]`)).toEqual(["x".repeat(300)]);
  });
});
