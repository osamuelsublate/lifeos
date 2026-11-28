import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CofreDoDisco } from "../../ponte/src/cofre/cofre.ts";
import type { IndiceDoCofre } from "../../ponte/src/indice/servico.ts";
import { enc, escrever, montar, type Montagem } from "./cofre-ajuda.ts";

/**
 * Achados 4, 5 e 10 do `mover`:
 * - 4: reescrevia a ligação que apontava para OUTRA nota de mesmo nome;
 * - 5: não reescrevia as ligações que o índice resolve (pasta relativa, fim de caminho, caixa, NFC);
 * - 10: perdia a edição feita durante o mover (gravava o texto lido antes).
 */

const ler = (m: Montagem, rel: string) => readFileSync(join(m.cofre, rel), "utf8");

/** Reindexa e devolve as ligações quebradas de cada nota. */
async function quebradas(m: Montagem, notas: string[]): Promise<Record<string, string[]>> {
  await (m.ctx.servicos.get("indice") as IndiceDoCofre).reindexar();
  const out: Record<string, string[]> = {};
  for (const c of notas) {
    const r = await m.pedir("GET", `/api/ligacoes?c=${enc(c)}`);
    expect(r.status, c).toBe(200);
    const q = (r.corpo.quebradas as Array<{ alvo: string }>).map((x) => x.alvo);
    if (q.length) out[c] = q;
  }
  return out;
}

describe("mover só reescreve a ligação que aponta para o que foi movido (achado 4)", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  it("[[casa]] continua em casa.md quando projetos/casa.md muda de lugar", async () => {
    escrever(m.cofre, "casa.md", "# Casa\n");
    escrever(m.cofre, "projetos/casa.md", "# Projeto casa\n");
    escrever(m.cofre, "notas/liga.md", "Ver [[casa]] e [[projetos/casa|o projeto]] e ![[casa]].\n");
    const r = await m.pedir("POST", "/api/mover", { de: "projetos/casa.md", pasta: "arquivo" });
    expect(r.status).toBe(200);
    expect(ler(m, "notas/liga.md")).toBe("Ver [[casa]] e [[arquivo/casa|o projeto]] e ![[casa]].\n");
    expect(r.corpo.reescritas).toEqual(["notas/liga.md"]);
  });

  it("e na propriedade também", async () => {
    escrever(m.cofre, "casa.md", "# Casa\n");
    escrever(m.cofre, "projetos/casa.md", "# Projeto casa\n");
    escrever(m.cofre, "notas/liga.md", "---\nrelacionada:\n  - '[[casa]]'\n  - '[[projetos/casa]]'\n---\nnada\n");
    await m.pedir("POST", "/api/mover", { de: "projetos/casa.md", pasta: "arquivo" });
    const t = ler(m, "notas/liga.md");
    expect(t).toContain("'[[casa]]'");
    expect(t).toContain("'[[arquivo/casa]]'");
  });
});

describe("mover reescreve o que o índice resolve (achado 5)", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  it("pasta relativa: [[reunioes/retro]] dentro de trabalho/", async () => {
    escrever(m.cofre, "trabalho/reunioes/retro.md", "# Retro\n");
    escrever(m.cofre, "trabalho/semana.md", "Ver [[reunioes/retro]].\n");
    await m.pedir("POST", "/api/mover", { de: "trabalho/reunioes/retro.md", pasta: "arquivo" });
    expect(ler(m, "trabalho/semana.md")).toBe("Ver [[arquivo/retro]].\n");
    expect(await quebradas(m, ["trabalho/semana.md"])).toEqual({});
  });

  it("fim de caminho: [[reunioes/retro]] de outra pasta", async () => {
    escrever(m.cofre, "trabalho/reunioes/retro.md", "# Retro\n");
    escrever(m.cofre, "diario/hoje.md", "Ver [[reunioes/retro#Ações]].\n");
    await m.pedir("POST", "/api/mover", { de: "trabalho/reunioes/retro.md", pasta: "arquivo" });
    expect(ler(m, "diario/hoje.md")).toBe("Ver [[arquivo/retro#Ações]].\n");
  });

  it("caixa diferente: [[Pessoas/Ana]] e [[ANA]]", async () => {
    escrever(m.cofre, "pessoas/ana.md", "# Ana\n");
    escrever(m.cofre, "notas/x.md", "[[Pessoas/Ana]] e [[ANA|ela]]\n");
    await m.pedir("POST", "/api/mover", { de: "pessoas/ana.md", pasta: "familia" });
    expect(ler(m, "notas/x.md")).toBe("[[familia/ana]] e [[familia/ana|ela]]\n");
    expect(await quebradas(m, ["notas/x.md"])).toEqual({});
  });

  it("NFC: a ligação escrita em NFD acha a nota em NFC", async () => {
    escrever(m.cofre, "ideias/coração.md".normalize("NFC"), "# Coração\n");
    escrever(m.cofre, "notas/x.md", `[[${"ideias/coração".normalize("NFD")}]]\n`);
    await m.pedir("POST", "/api/mover", { de: "ideias/coração.md".normalize("NFC"), pasta: "saude" });
    expect(ler(m, "notas/x.md").normalize("NFC")).toBe("[[saude/coração]]\n".normalize("NFC"));
    expect(await quebradas(m, ["notas/x.md"])).toEqual({});
  });

  it("mover uma pasta: as ligações relativas de dentro e as de fora continuam valendo", async () => {
    escrever(m.cofre, "trabalho/reunioes/retro.md", "Volta para [[../semana]] e [[pessoas/ana]].\n");
    escrever(m.cofre, "trabalho/semana.md", "Ver [[reunioes/retro]] e [[./reunioes/retro]].\n");
    escrever(m.cofre, "pessoas/ana.md", "# Ana\n");
    escrever(m.cofre, "diario/hoje.md", "[[trabalho/semana]] e [[semana]] e [[trabalho/reunioes/retro]]\n");
    const r = await m.pedir("POST", "/api/mover", { de: "trabalho", para: "empresa/trabalho" });
    expect(r.status).toBe(200);
    expect(
      await quebradas(m, ["empresa/trabalho/reunioes/retro.md", "empresa/trabalho/semana.md", "diario/hoje.md", "pessoas/ana.md"]),
    ).toEqual({});
  });

  it("a nota movida leva as próprias ligações relativas (`./` e `../`)", async () => {
    escrever(m.cofre, "trabalho/reunioes/retro.md", "# Retro\n");
    escrever(m.cofre, "pessoas/ana.md", "# Ana\n");
    escrever(m.cofre, "trabalho/semana.md", "Ver [[./reunioes/retro]] com [[../pessoas/ana|a Ana]].\n");
    const r = await m.pedir("POST", "/api/mover", { de: "trabalho/semana.md", pasta: "arquivo/2026" });
    expect(r.corpo.reescritas).toEqual(["arquivo/2026/semana.md"]);
    expect(ler(m, "arquivo/2026/semana.md")).toBe("Ver [[trabalho/reunioes/retro]] com [[pessoas/ana|a Ana]].\n");
    expect(await quebradas(m, ["arquivo/2026/semana.md"])).toEqual({});
  });

  it("a nota movida que toma o nome de outra não rouba as ligações dela", async () => {
    escrever(m.cofre, "pessoas/ana.md", "# Ana pessoa\n");
    escrever(m.cofre, "projetos/velhos/ana.md", "# Ana projeto\n");
    escrever(m.cofre, "notas/x.md", "Falar com [[ana]].\n");
    await m.pedir("POST", "/api/mover", { de: "projetos/velhos/ana.md", para: "ana.md" });
    expect(ler(m, "notas/x.md")).toBe("Falar com [[pessoas/ana]].\n");
  });

  it("um artefato (`de:` sem colchetes) acompanha a nota de origem", async () => {
    escrever(m.cofre, "financas/2026-11.md", "# Novembro\n");
    escrever(m.cofre, "artefatos/gastos/gastos.md", "---\ntipo: artefato\ntitulo: Gastos\nde: [financas/2026-11.md]\n---\nO gráfico.\n");
    await m.pedir("POST", "/api/mover", { de: "financas/2026-11.md", pasta: "financas/2026" });
    expect(ler(m, "artefatos/gastos/gastos.md")).toContain("financas/2026/2026-11.md");
    expect(await quebradas(m, ["artefatos/gastos/gastos.md"])).toEqual({});
  });
});

describe("mover não perde a edição feita no meio (achado 10)", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  it("a nota editada depois do plano e antes da reescrita guarda a edição", async () => {
    escrever(m.cofre, "ideias/sono.md", "# Sono\n");
    escrever(m.cofre, "notas/liga.md", "Ver [[ideias/sono]].\n");
    const cofre = m.ctx.servicos.get("cofre") as CofreDoDisco;
    // a pessoa salva a nota no editor logo depois que o mover leu tudo
    const original = (cofre as any).planejarReescrita.bind(cofre);
    (cofre as any).planejarReescrita = async (...args: unknown[]) => {
      const plano = await original(...args);
      writeFileSync(join(m.cofre, "notas/liga.md"), "Ver [[ideias/sono]].\nLinha nova que eu escrevi.\n");
      return plano;
    };
    await cofre.mover("ideias/sono.md", "saude/sono.md");
    expect(ler(m, "notas/liga.md")).toBe("Ver [[saude/sono]].\nLinha nova que eu escrevi.\n");
  });
});
