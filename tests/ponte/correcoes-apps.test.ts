import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aplicarDestino } from "../../ponte/src/cofre/entrada.ts";
import type { CofreDoDisco } from "../../ponte/src/cofre/cofre.ts";
import { escrever, montar, type Montagem } from "./cofre-ajuda.ts";

/**
 * Achado 9: a nota de um app saía junto quando a pasta-mãe era excluída ou movida, e uma captura podia ir para dentro
 * da pasta de um app. Achado 12 (parte da caixa de entrada): o destino e o alvo de "juntar" vêm do Claude, e podiam
 * cair num caminho protegido (`CLAUDE.md`, `.lifeos/`, `.claude/`…).
 */

const ler = (m: Montagem, rel: string) => readFileSync(join(m.cofre, rel), "utf8");

async function capturar(m: Montagem, texto: string): Promise<string> {
  const r = await m.pedir("POST", "/api/captura", { texto });
  expect(r.status).toBe(201);
  return r.corpo.caminho as string;
}

describe("a pasta de um app não sai pela pasta-mãe (achado 9)", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
    escrever(m.cofre, ".lifeos/apps/leituras/app.yaml", "slug: leituras\nnome: Leituras\npasta: vida/leituras\n");
    escrever(m.cofre, "vida/leituras/livro.md", "---\ntipo: leitura\n---\n# Livro\n");
    escrever(m.cofre, "vida/outra.md", "# outra\n");
  });
  afterEach(() => m.fechar());

  it("excluir a pasta-mãe é recusado", async () => {
    const r = await m.pedir("POST", "/api/excluir", { c: "vida" });
    expect(r.status).toBe(403);
    expect(existsSync(join(m.cofre, "vida/leituras/livro.md"))).toBe(true);
  });

  it("mover e renomear a pasta-mãe são recusados", async () => {
    expect((await m.pedir("POST", "/api/mover", { de: "vida", para: "arquivo/vida" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/renomear", { c: "vida", nome: "Vida" })).status).toBe(403);
    expect(existsSync(join(m.cofre, "vida/leituras/livro.md"))).toBe(true);
  });

  it("e pelo serviço também", async () => {
    const cofre = m.ctx.servicos.get("cofre") as CofreDoDisco;
    await expect(cofre.excluir("vida")).rejects.toMatchObject({ status: 403 });
    await expect(cofre.mover("vida", "outro")).rejects.toMatchObject({ status: 403 });
    await expect(cofre.mover("vida/leituras", "outro")).rejects.toMatchObject({ status: 403 });
  });

  it("uma nota comum da mesma pasta-mãe continua saindo", async () => {
    expect((await m.pedir("POST", "/api/mover", { de: "vida/outra.md", pasta: "arquivo" })).status).toBe(200);
  });

  it("uma captura não vai para dentro da pasta de um app", async () => {
    const c = await capturar(m, "Terminar o livro");
    const r = await m.pedir("POST", `/api/entrada/${encodeURIComponent(c.slice("entrada/".length).replace(/\.md$/, ""))}/destino`, { destino: "vida/leituras" });
    expect(r.status).toBe(403);
    expect(existsSync(join(m.cofre, c))).toBe(true);
    const cofre = m.ctx.servicos.get("cofre") as CofreDoDisco;
    await expect(aplicarDestino(cofre, "America/Sao_Paulo", c, { destino: "vida/leituras/sub" })).rejects.toMatchObject({ status: 403 });
  });
});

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
