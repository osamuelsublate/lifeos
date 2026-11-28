import { rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { lerNota } from "../../ponte/src/indice/ler.ts";
import type { IndiceDoCofre } from "../../ponte/src/indice/servico.ts";
import { enc, escrever, gitNoCofre, montar, pastaTemporaria, type Montagem } from "./cofre-ajuda.ts";

/**
 * Achado 11 (provável): trocar de cofre com mudanças suas ainda no commit agrupado perdia essas mudanças.
 * Achado 13: a data de uma nota sem `data:` vinha do `mtime` no fuso do processo, e não no da config.
 */

describe("trocar de cofre não perde as mudanças pendentes (achado 11)", () => {
  let m: Montagem;
  const extras: string[] = [];
  afterEach(async () => {
    await m.fechar();
    for (const p of extras.splice(0)) rmSync(p, { recursive: true, force: true });
  });

  it("o commit agrupado sai no cofre antigo antes da troca", async () => {
    m = await montar({ cofre: null, esperaGit: 60_000 });
    const a = pastaTemporaria("cofre-a");
    const b = pastaTemporaria("cofre-b");
    extras.push(a, b);
    expect((await m.pedir("POST", "/api/instalacao", { pasta: a, comeco: "vazio" })).status).toBe(200);
    expect((await m.pedir("POST", "/api/nota", { caminho: "ideias/pendente.md", corpo: "ainda no lote" })).status).toBe(201);
    expect((await m.pedir("POST", "/api/instalacao", { pasta: b, comeco: "vazio" })).status).toBe(200);
    expect(gitNoCofre(a, "log", "-1", "--format=%s").trim()).toBe("você: criei ideias/pendente");
    expect(gitNoCofre(a, "status", "--porcelain", "ideias").trim()).toBe("");
  });
});

describe("a data da nota no fuso da config (achado 13)", () => {
  const tz = process.env.TZ;
  afterEach(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });

  // 28/11 às 23:30 em São Paulo = 29/11 às 02:30 em UTC
  const PERTO_DA_MEIA_NOITE = Date.parse("2026-11-29T02:30:00Z");

  it("lerNota usa o fuso que recebe, não o do processo", () => {
    process.env.TZ = "UTC";
    expect(lerNota("ideias/x.md", "# x\n", PERTO_DA_MEIA_NOITE, "America/Sao_Paulo").data).toBe("2026-11-28");
    expect(lerNota("ideias/x.md", "# x\n", PERTO_DA_MEIA_NOITE, "UTC").data).toBe("2026-11-29");
    // a data escrita na nota continua valendo
    expect(lerNota("ideias/x.md", "---\ndata: 2026-11-20\n---\n# x\n", PERTO_DA_MEIA_NOITE, "America/Sao_Paulo").data).toBe("2026-11-20");
  });

  it("o índice da ponte usa ctx.config.fuso", async () => {
    process.env.TZ = "UTC";
    const m = await montar();
    try {
      expect(m.ctx.config.fuso).toBe("America/Sao_Paulo");
      escrever(m.cofre, "ideias/tarde.md", "# Tarde da noite\n");
      utimesSync(join(m.cofre, "ideias/tarde.md"), PERTO_DA_MEIA_NOITE / 1000, PERTO_DA_MEIA_NOITE / 1000);
      await (m.ctx.servicos.get("indice") as IndiceDoCofre).reindexar();
      const r = await m.pedir("GET", `/api/busca?q=${enc("tarde")}&de=2026-11-28&ate=2026-11-28`);
      expect(r.status).toBe(200);
      expect(JSON.stringify(r.corpo)).toContain("ideias/tarde.md");
    } finally {
      await m.fechar();
    }
  });
});
