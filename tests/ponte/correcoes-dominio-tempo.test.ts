import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deRrule, excecoesDaRrule } from "../../ponte/src/dominio/repeticao.ts";
import { instanteDe, isoDoInstante, isoLocal, partes } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, acoesDeTeste, escreverArquivo, montar, type Montado } from "./dominio-dubles.ts";

/** Correções da revisão independente (28/11): a regra do Google (item 13) e o horário de verão (item 19). */

describe("item 13: deRrule não perde o sentido da regra do Google", () => {
  it("devolve null para o que não é suportado", () => {
    for (const r of [
      "RRULE:FREQ=MONTHLY;BYDAY=1MO",
      "FREQ=MONTHLY;BYDAY=-1FR",
      "FREQ=MONTHLY;BYMONTHDAY=15",
      "FREQ=MONTHLY;BYSETPOS=-1;BYDAY=MO,TU,WE,TH,FR",
      "FREQ=MONTHLY;BYDAY=MO", // toda segunda do mês: a forma mensal do LifeOS não sabe isso
      "FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
      "FREQ=HOURLY",
    ])
      expect(deRrule(r, FUSO), r).toBeNull();
  });

  it("o que é suportado continua igual", () => {
    expect(deRrule("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;WKST=SU", FUSO)).toEqual({ freq: "semanal", intervalo: 2, dias: ["ter", "qui"] });
    expect(deRrule("FREQ=DAILY;COUNT=5", FUSO)).toEqual({ freq: "diaria", intervalo: 1, vezes: 5 });
  });

  it("converte o UNTIL (em UTC) para o dia no fuso", () => {
    // 30/12 às 02:00 UTC é 29/12 às 23:00 em São Paulo
    expect(deRrule("RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20261230T020000Z", FUSO)).toMatchObject({ ate: "2026-12-29" });
    expect(deRrule("RRULE:FREQ=DAILY;UNTIL=20261230", FUSO)).toMatchObject({ ate: "2026-12-30" });
    expect(deRrule("RRULE:FREQ=DAILY;UNTIL=20261230T235900", FUSO)).toMatchObject({ ate: "2026-12-30" });
  });

  it("lê o EXDATE quando vem junto", () => {
    expect(excecoesDaRrule("RRULE:FREQ=WEEKLY;BYDAY=TU\nEXDATE:20261208T120000Z,20261215T120000Z", FUSO)).toEqual(["2026-12-08", "2026-12-15"]);
    expect(excecoesDaRrule("RRULE:FREQ=WEEKLY\nEXDATE;TZID=America/Sao_Paulo:20261222T090000", FUSO)).toEqual(["2026-12-22"]);
    expect(excecoesDaRrule("FREQ=WEEKLY", FUSO)).toEqual([]);
  });

  describe("na agenda", () => {
    let m: Montado;
    beforeEach(async () => {
      m = await montar({ acoes: acoesDeTeste() });
    });
    afterEach(async () => {
      await m.fechar();
    });
    const base = { origem: "google", agenda: "primary", inicio: "2026-12-01T09:00:00-03:00", fim: "2026-12-01T10:00:00-03:00", dia_todo: false };

    it("um evento com regra não suportada aparece como instância (mesmo com um `repete` errado)", async () => {
      await escreverArquivo(m.raiz, "agenda/espelho/2026-12.json", JSON.stringify({ eventos: [{ ...base, id: "g-1", titulo: "Reunião mensal", repete: { freq: "mensal", intervalo: 1 }, rrule: "FREQ=MONTHLY;BYDAY=1TU" }] }));
      const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-11-01&ate=2027-03-31")).corpo;
      expect(l.map((x: { data: string }) => x.data)).toEqual(["2026-12-01"]);
      expect(l[0]).toMatchObject({ serie: false });
    });

    it("respeita o EXDATE e o UNTIL no fuso", async () => {
      await escreverArquivo(
        m.raiz,
        "agenda/espelho/2026-12.json",
        JSON.stringify({ eventos: [{ ...base, id: "g-2", titulo: "Inglês", repete: null, rrule: "RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20261222T020000Z\nEXDATE:20261208T120000Z" }] }),
      );
      const l = (await m.pedir("GET", "/api/agenda/eventos?de=2026-12-01&ate=2026-12-31")).corpo;
      expect(l.map((x: { data: string }) => x.data)).toEqual(["2026-12-01", "2026-12-15"]);
    });
  });
});

describe("item 19: horário de verão, instanteDe e isoLocal concordam", () => {
  const NY = "America/New_York";
  it("no buraco (02:30 que não existe), os dois dão o mesmo instante, empurrado para a frente", () => {
    const t = instanteDe("2026-03-08", "02:30", NY);
    expect(Date.parse(isoLocal("2026-03-08", "02:30", NY))).toBe(t);
    expect(new Date(t).toISOString()).toBe("2026-03-08T07:30:00.000Z"); // 03:30 EDT
    expect(partes(t, NY).hora).toBe("03:30");
    expect(isoLocal("2026-03-08", "02:30", NY)).toBe("2026-03-08T03:30:00-04:00");
  });

  it("fora do buraco, nada muda; na hora repetida, fica a primeira", () => {
    for (const [d, h] of [
      ["2026-03-08", "01:59"],
      ["2026-03-08", "03:00"],
      ["2026-11-01", "01:30"],
      ["2026-07-01", "12:00"],
    ] as const) {
      const t = instanteDe(d, h, NY);
      expect(Date.parse(isoLocal(d, h, NY)), `${d} ${h}`).toBe(t);
      expect(partes(t, NY)).toMatchObject({ data: d, hora: h });
    }
    expect(isoLocal("2026-11-01", "01:30", NY)).toBe("2026-11-01T01:30:00-04:00");
    expect(isoLocal("2026-11-28", "10:00", FUSO)).toBe("2026-11-28T10:00:00-03:00");
    expect(isoDoInstante(Date.parse("2026-11-28T13:00:05Z"), FUSO)).toBe("2026-11-28T10:00:05-03:00");
  });
});
