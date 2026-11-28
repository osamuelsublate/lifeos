import { describe, expect, it } from "vitest";
import { dataDeRotulo, deslocamentoAte, deslocarTexto, girarDia, isoLocal, porExtenso, resolverMarcadores, semanaIso } from "../../semente/datas.ts";
import { reescreverPorMapa } from "../../semente/converter.ts";

describe("semente: datas deslocadas", () => {
  it("conta os dias a partir do hoje do protótipo (26/11/2026)", () => {
    expect(deslocamentoAte("2026-11-26")).toBe(0);
    expect(deslocamentoAte("2026-11-28")).toBe(2);
    expect(deslocamentoAte("2027-01-05")).toBe(40);
    expect(deslocamentoAte("2026-11-01")).toBe(-25);
    expect(() => deslocamentoAte("28/11/2026")).toThrow(/AAAA-MM-DD/);
  });

  it("desloca datas, data e hora, meses e caminhos, e deixa o resto", () => {
    expect(deslocarTexto("data: '2026-11-26'", 2)).toBe("data: '2026-11-28'");
    expect(deslocarTexto("2026-12-30T22:30:00-03:00", 3)).toBe("2027-01-02T22:30:00-03:00");
    expect(deslocarTexto("diario/2026-11-25.md e [[diario/2026-11-24.md]]", 7)).toBe("diario/2026-12-02.md e [[diario/2026-12-01.md]]");
    expect(deslocarTexto("financas/2026-11.md", 5)).toBe("financas/2026-12.md"); // o mês do dia 26
    expect(deslocarTexto("financas/2026-11.md", 4)).toBe("financas/2026-11.md");
    expect(deslocarTexto("semana-2026-48 · R$ 1.234,56 · 12/11 · 1.65.1 · 2026", 30)).toBe("semana-2026-48 · R$ 1.234,56 · 12/11 · 1.65.1 · 2026");
    expect(deslocarTexto("2026-11-26", 0)).toBe("2026-11-26");
  });

  it("o que só se calcula depois de deslocar", () => {
    expect(resolverMarcadores(deslocarTexto("⟪semana:2026-11-23⟫ ⟪dsem:2026-11-26⟫ ⟪extenso:2026-11-26⟫", 2))).toBe("2026-48 sab Sábado, 28 de novembro");
    expect(semanaIso("2026-12-28")).toBe("2026-53");
    expect(semanaIso("2027-01-04")).toBe("2027-01");
    expect(porExtenso("2026-11-26")).toBe("Quinta, 26 de novembro");
    expect(girarDia(0, 2)).toBe(2);
    expect(girarDia(6, 1)).toBe(0);
    expect(girarDia(0, -1)).toBe(6);
  });

  it("instantes no fuso de São Paulo e rótulos do protótipo", () => {
    expect(isoLocal(Date.parse("2026-11-26T12:05:00Z"))).toBe("2026-11-26T09:05:00-03:00");
    expect(dataDeRotulo("25 nov")).toBe("2026-11-25");
    expect(dataDeRotulo("qua, 5 dez")).toBe("2026-12-05");
    expect(dataDeRotulo("ontem")).toBeNull();
  });

  it("reescreve ligações pelo mapa de nomes novos, mantendo seção, rótulo e embutido", () => {
    const mapa = new Map([["artefatos/Comparar apartamentos.md", "artefatos/comparar-apartamentos/artefato.md"]]);
    expect(reescreverPorMapa("ver [[artefatos/Comparar apartamentos.md|a comparação]] e ![[artefatos/Comparar apartamentos#Total]] e [[outra.md]]", mapa))
      .toBe("ver [[artefatos/comparar-apartamentos/artefato.md|a comparação]] e ![[artefatos/comparar-apartamentos/artefato#Total]] e [[outra.md]]");
  });
});
