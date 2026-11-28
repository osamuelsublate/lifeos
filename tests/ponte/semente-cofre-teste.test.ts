import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { CheckinDeHabito, SessaoDeFoco, validarFrontmatter } from "../../ponte/src/contrato/notas.ts";
import { ehNota, ligacoesQuebradas } from "../../semente/gerar.ts";

// tests/cofre-teste/: o snapshot pequeno, escrito à mão, que os testes de integração copiam.
const COFRE = path.resolve(__dirname, "../cofre-teste");

async function listar(rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const d of await readdir(path.join(COFRE, rel), { withFileTypes: true })) {
    const c = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...(await listar(c)));
    else out.push(c);
  }
  return out;
}
const ler = (c: string) => readFile(path.join(COFRE, c), "utf8");

describe("tests/cofre-teste", () => {
  it("cobre cada tipo de nota, e só a nota quebrada de propósito é inválida", async () => {
    const tipos = new Set<string>();
    const invalidas: string[] = [];
    for (const c of (await listar()).filter(ehNota)) {
      const v = validarFrontmatter(analisarNota(await ler(c)).fm);
      tipos.add(v.tipo);
      if (!v.ok) invalidas.push(c);
    }
    expect(invalidas).toEqual(["entrada/Nota quebrada.md"]);
    for (const t of ["nota", "captura", "tarefa", "lista", "diario", "entrega", "artefato", "evento", "habito"]) expect(tipos.has(t), t).toBe(true);
  });

  it("tem as três gavetas, uma pasta de app, 2 skills e 1 rotina", async () => {
    const todos = await listar();
    const tem = (re: RegExp) => todos.some((c) => re.test(c));
    expect(tem(/^ideias\//) && tem(/^pessoas\//) && tem(/^entrada\//)).toBe(true); // Notas
    expect(tem(/^artefatos\/[^/]+\/artefato\.md$/) && tem(/^artefatos\/[^/]+\/v1\.html$/)).toBe(true); // Artefatos
    expect(tem(/^diario\//) && tem(/^tarefas\//) && tem(/^entregas\//) && tem(/^habitos\/registro\.jsonl$/)).toBe(true); // Registros
    expect(tem(/^financas\/CLAUDE\.md$/) && tem(/^\.lifeos\/apps\/financas\/app\.yaml$/) && tem(/^financas\/lancamentos\/2026-11\.csv$/)).toBe(true);
    expect(todos.filter((c) => /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(c))).toHaveLength(2);
    expect(todos.filter((c) => /^\.lifeos\/rotinas\/.+\.yaml$/.test(c))).toHaveLength(1);
  });

  it("os registros em JSONL seguem o contrato", async () => {
    for (const l of (await ler("habitos/registro.jsonl")).trim().split("\n")) expect(CheckinDeHabito.safeParse(JSON.parse(l)).success).toBe(true);
    for (const l of (await ler("foco/registro.jsonl")).trim().split("\n")) expect(SessaoDeFoco.safeParse(JSON.parse(l)).success).toBe(true);
  });

  it("as notas se ligam e as ligações resolvem", async () => {
    expect(await ligacoesQuebradas(COFRE)).toEqual([]);
    expect(await ler("ideias/Dias com treino melhoram meu humor.md")).toContain("[[ideias/Sono curto pede treino leve.md]]");
  });
});
