import { describe, expect, it } from "vitest";
import {
  agParaQuando,
  fraseDoQuando,
  instanteNoFuso,
  normalizarQuando,
  proximaExecucao,
  Quando,
  quandoParaAg,
  quandoParaCron,
  rotuloDaProxima,
  ultimaPrevista,
} from "../../ponte/src/agendador/quando.ts";
import { FUSO } from "./_agendador-ajuda.ts";

describe("quando → cron", () => {
  const casos: Array<[string, Quando, string, string]> = [
    ["diária", { frequencia: "diaria", hora: "07:00" }, "0 7 * * *", "todo dia às 07:00"],
    ["diária (dias ignorados)", { frequencia: "diaria", dias: ["seg", "dom"], hora: "22:30" }, "30 22 * * *", "todo dia às 22:30"],
    ["dias úteis", { frequencia: "dias_uteis", hora: "08:30" }, "30 8 * * 1-5", "dias úteis às 08:30"],
    ["semanal, um dia", { frequencia: "semanal", dias: ["sex"], hora: "18:00" }, "0 18 * * 5", "toda sexta às 18:00"],
    ["semanal, domingo", { frequencia: "semanal", dias: ["dom"], hora: "10:00" }, "0 10 * * 0", "todo domingo às 10:00"],
    ["semanal, vários (nomes longos e acento)", { frequencia: "semanal", dias: ["Sábado", "segunda", "qua"], hora: "7:05" }, "5 7 * * 1,3,6", "seg, qua e sáb às 07:05"],
    ["semanal sem dia: segunda", { frequencia: "semanal", hora: "09:00" }, "0 9 * * 1", "toda segunda às 09:00"],
    ["mensal", { frequencia: "mensal", dias: [1], hora: "09:00" }, "0 9 1 * *", "todo dia 1 do mês às 09:00"],
    ["mensal, vários dias", { frequencia: "mensal", dias: [15, 5], hora: "12:00" }, "0 12 5,15 * *", "dias 5 e 15 de cada mês às 12:00"],
    ["mensal, dia_do_mes", { frequencia: "mensal", dia_do_mes: 10, hora: "09:00" }, "0 9 10 * *", "todo dia 10 do mês às 09:00"],
    ["mensal, dia 31", { frequencia: "mensal", dia_do_mes: 31, hora: "20:00" }, "0 20 31 * *", "todo dia 31 do mês às 20:00"],
    ["manual (só quando eu pedir)", { frequencia: "manual" }, "", "só quando você pedir"],
    ["a cada 6 h", { frequencia: "horas", cada: 6 }, "0 */6 * * *", "a cada 6 h"],
    ["a cada 12 h a partir das 8", { frequencia: "horas", cada: 12, inicio: 8 }, "0 8,20 * * *", "a cada 12 h"],
  ];
  for (const [nome, q, cron, frase] of casos) {
    it(nome, () => {
      expect(Quando.safeParse(q).success).toBe(true);
      expect(quandoParaCron(q)).toBe(cron);
      expect(fraseDoQuando(q)).toBe(frase);
    });
  }

  it("recusa frequência, hora e dias inválidos", () => {
    expect(Quando.safeParse({ frequencia: "anual", hora: "07:00" }).success).toBe(false);
    expect(Quando.safeParse({ frequencia: "diaria", hora: "25:00" }).success).toBe(false);
    expect(Quando.safeParse({ frequencia: "semanal", dias: ["xyz"], hora: "07:00" }).success).toBe(false);
    expect(Quando.safeParse({ frequencia: "mensal", dias: [32], hora: "07:00" }).success).toBe(false);
    expect(Quando.safeParse({ frequencia: "horas", cada: 5 }).success).toBe(false);
    expect(Quando.safeParse({ frequencia: "mensal", dia_do_mes: 0, hora: "07:00" }).success).toBe(false);
    expect(Quando.safeParse({ frequencia: "mensal", dia_do_mes: 32, hora: "07:00" }).success).toBe(false);
    expect(Quando.safeParse({ frequencia: "mensal", dia_do_mes: 1.5, hora: "07:00" }).success).toBe(false);
  });

  it("normaliza para gravar (hora com zero, dias em ordem, sem o que não se usa)", () => {
    expect(normalizarQuando({ frequencia: "semanal", dias: ["sexta", "seg"], hora: "7:00" })).toEqual({ frequencia: "semanal", dias: ["seg", "sex"], hora: "07:00" });
    expect(normalizarQuando({ frequencia: "diaria", dias: ["seg"], hora: "07:00" })).toEqual({ frequencia: "diaria", hora: "07:00" });
    expect(normalizarQuando({ frequencia: "mensal", dia_do_mes: 5, hora: "8:00" })).toEqual({ frequencia: "mensal", dia_do_mes: 5, hora: "08:00" });
    expect(normalizarQuando({ frequencia: "mensal", dias: [15, 5], hora: "08:00" })).toEqual({ frequencia: "mensal", dias: [5, 15], hora: "08:00" });
    expect(normalizarQuando({ frequencia: "manual", hora: "07:00" } as Quando)).toEqual({ frequencia: "manual" });
  });

  it("ida e volta com o `ag` das páginas (segunda = 0)", () => {
    expect(quandoParaAg({ frequencia: "semanal", dias: ["sex"], hora: "18:00" })).toEqual({ freq: "semana", hora: "18:00", dia: 4, dias: [4] });
    expect(quandoParaAg({ frequencia: "dias_uteis", hora: "08:30" })).toEqual({ freq: "uteis", hora: "08:30" });
    expect(quandoParaAg({ frequencia: "horas", cada: 6 })).toEqual({ freq: "horas", cada: 6 });
    for (const q of [
      { frequencia: "diaria", hora: "07:00" },
      { frequencia: "dias_uteis", hora: "08:30" },
      { frequencia: "semanal", dias: ["dom"], hora: "10:00" },
      { frequencia: "mensal", dias: [1, 15], hora: "09:00" },
      { frequencia: "horas", cada: 6 },
      { frequencia: "mensal", dia_do_mes: 20, hora: "09:00" },
      { frequencia: "manual" },
    ] as Quando[]) {
      expect(quandoParaCron(agParaQuando(quandoParaAg(q)))).toBe(quandoParaCron(q));
    }
  });
});

describe("próxima execução no fuso de São Paulo", () => {
  // sábado, 28 nov 2026, 09:00 em São Paulo (UTC−3, sem horário de verão)
  const agora = Date.parse("2026-11-28T12:00:00Z");

  it("todo dia às 07:00: amanhã às 07:00 de Brasília (10:00 UTC)", () => {
    const p = proximaExecucao("0 7 * * *", FUSO, agora)!;
    expect(p.toISOString()).toBe("2026-11-29T10:00:00.000Z");
    expect(rotuloDaProxima(p, FUSO, agora)).toBe("amanhã 07:00");
  });

  it("todo dia às 22:30: hoje", () => {
    const p = proximaExecucao("30 22 * * *", FUSO, agora)!;
    expect(p.toISOString()).toBe("2026-11-29T01:30:00.000Z"); // 22:30 de sábado em SP é domingo em UTC
    expect(rotuloDaProxima(p, FUSO, agora)).toBe("hoje 22:30");
  });

  it("dias úteis às 08:30, num sábado: segunda", () => {
    const p = proximaExecucao("30 8 * * 1-5", FUSO, agora)!;
    expect(p.toISOString()).toBe("2026-11-30T11:30:00.000Z");
    expect(rotuloDaProxima(p, FUSO, agora)).toBe("seg 08:30");
  });

  it("toda sexta às 18:00: a da semana que vem", () => {
    const p = proximaExecucao("0 18 * * 5", FUSO, agora)!;
    expect(p.toISOString()).toBe("2026-12-04T21:00:00.000Z");
    expect(rotuloDaProxima(p, FUSO, agora)).toBe("sex 18:00");
  });

  it("mensal no dia 1: data por extenso curta", () => {
    const p = proximaExecucao("0 9 1 * *", FUSO, agora)!;
    expect(p.toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(rotuloDaProxima(p, FUSO, agora)).toBe("ter 09:00");
    const longe = proximaExecucao("0 9 15 * *", FUSO, agora)!;
    expect(rotuloDaProxima(longe, FUSO, agora)).toBe("15/12 09:00");
  });

  it("última prevista antes de agora (para o horário perdido)", () => {
    expect(ultimaPrevista("0 7 * * *", FUSO, agora)!.toISOString()).toBe("2026-11-28T10:00:00.000Z");
  });

  it("manual: sem cron, sem próxima e sem horário perdido", () => {
    expect(proximaExecucao("", FUSO, agora)).toBeNull();
    expect(ultimaPrevista("", FUSO, agora)).toBeNull();
    expect(rotuloDaProxima(null, FUSO, agora)).toBeNull();
  });

  it("instante de um dia e hora lidos no fuso", () => {
    expect(new Date(instanteNoFuso("2026-11-28", "09:00", FUSO)).toISOString()).toBe("2026-11-28T12:00:00.000Z");
    expect(new Date(instanteNoFuso("2026-07-01", "00:30", FUSO)).toISOString()).toBe("2026-07-01T03:30:00.000Z");
  });
});
