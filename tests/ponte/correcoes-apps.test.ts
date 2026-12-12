import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aplicarDestino } from "../../ponte/src/cofre/entrada.ts";
import type { CofreDoDisco } from "../../ponte/src/cofre/cofre.ts";
import { escrever, montar, type Montagem } from "./cofre-ajuda.ts";

/**
 * Achado 12 (parte da caixa de entrada): o destino e o alvo de "juntar" vêm do Claude, e podiam cair num caminho
 * protegido (`CLAUDE.md`, `.lifeos/`, `.claude/`…). (O achado 9, as notas dos apps de notas, saiu com eles na onda 6.2.)
 */

const ler = (m: Montagem, rel: string) => readFileSync(join(m.cofre, rel), "utf8");

async function capturar(m: Montagem, texto: string): Promise<string> {
  const r = await m.pedir("POST", "/api/captura", { texto });
  expect(r.status).toBe(201);
  return r.corpo.caminho as string;
}

describe("a caixa de entrada não escreve em caminho protegido (achado 12)", () => {
  let m: Montagem;
  let cofre: CofreDoDisco;
  beforeEach(async () => {
    m = await montar();
    cofre = m.ctx.servicos.get("cofre") as CofreDoDisco;
    escrever(m.cofre, "CLAUDE.md", "# eu\n");
    escrever(m.cofre, "casa/CLAUDE.md", "# regras da casa\n");
    escrever(m.cofre, ".lifeos/notas.md", "# interno\n");
    escrever(m.cofre, ".claude/skills/x/SKILL.md", "---\nname: x\n---\n");
    escrever(m.cofre, ".claude/agents/a.md", "# agente\n");
  });
  afterEach(() => m.fechar());

  for (const alvo of ["CLAUDE.md", "claude.md", "casa/CLAUDE.md", ".lifeos/notas.md", ".claude/skills/x/SKILL.md", ".claude/agents/a.md"]) {
    it(`juntar com alvo ${alvo} é recusado`, async () => {
      const c = await capturar(m, "um texto do Claude");
      await expect(aplicarDestino(cofre, "America/Sao_Paulo", c, { destino: "juntar", alvo })).rejects.toMatchObject({ status: 403 });
      await expect(aplicarDestino(cofre, "America/Sao_Paulo", c, { destino: "registro", alvo })).rejects.toMatchObject({ status: 403 });
    });
  }

  for (const destino of [".lifeos/rotinas", ".claude/skills/nova", ".claude/agents", ".claude", ".lixeira/x"]) {
    it(`destino de pasta ${destino} é recusado`, async () => {
      const c = await capturar(m, "um texto do Claude");
      await expect(aplicarDestino(cofre, "America/Sao_Paulo", c, { destino })).rejects.toMatchObject({ status: 403 });
      expect(existsSync(join(m.cofre, c))).toBe(true);
    });
  }

  it("o CLAUDE.md fica como estava", async () => {
    const c = await capturar(m, "um texto do Claude");
    await aplicarDestino(cofre, "America/Sao_Paulo", c, { destino: "juntar", alvo: "CLAUDE.md" }).catch(() => null);
    expect(ler(m, "CLAUDE.md")).toBe("# eu\n");
  });
});
