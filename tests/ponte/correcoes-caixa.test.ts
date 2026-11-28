import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { escrever, montar, type Montagem } from "./cofre-ajuda.ts";

/** Achado 2: renomear só a caixa sobrescrevia outra nota; a proteção do CLAUDE.md diferenciava maiúsculas. */

const ler = (m: Montagem, rel: string) => readFileSync(join(m.cofre, rel), "utf8");

describe("renomear só a caixa", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  it("não sobrescreve outra nota que só difere na caixa (409)", async () => {
    escrever(m.cofre, "notas/Plano.md", "# Plano grande\n");
    escrever(m.cofre, "notas/plano.md", "# plano pequeno\n");
    const r = await m.pedir("POST", "/api/renomear", { c: "notas/Plano.md", nome: "plano" });
    expect(r.status).toBe(409);
    expect(ler(m, "notas/Plano.md")).toBe("# Plano grande\n");
    expect(ler(m, "notas/plano.md")).toBe("# plano pequeno\n");
  });

  it("pelo mover também (409)", async () => {
    escrever(m.cofre, "notas/Plano.md", "# Plano grande\n");
    escrever(m.cofre, "notas/plano.md", "# plano pequeno\n");
    const r = await m.pedir("POST", "/api/mover", { de: "notas/plano.md", para: "notas/Plano.md" });
    expect(r.status).toBe(409);
    expect(ler(m, "notas/Plano.md")).toBe("# Plano grande\n");
  });

  it("sem a outra nota, renomear só a caixa funciona", async () => {
    escrever(m.cofre, "notas/Plano.md", "# Plano\n");
    const r = await m.pedir("POST", "/api/renomear", { c: "notas/Plano.md", nome: "plano" });
    expect(r.status).toBe(200);
    expect(ler(m, "notas/plano.md")).toBe("# Plano\n");
  });
});

describe("CLAUDE.md sem diferenciar maiúsculas", () => {
  let m: Montagem;
  beforeEach(async () => {
    m = await montar();
  });
  afterEach(() => m.fechar());

  it("o claude.md da raiz não sai do lugar (mover e renomear)", async () => {
    escrever(m.cofre, "Claude.md", "# eu\n");
    expect((await m.pedir("POST", "/api/mover", { de: "Claude.md", pasta: "notas" })).status).toBe(403);
    expect((await m.pedir("POST", "/api/renomear", { c: "Claude.md", nome: "outro" })).status).toBe(403);
    expect(existsSync(join(m.cofre, "Claude.md"))).toBe(true);
  });

  it("o claude.md da raiz não é excluído", async () => {
    escrever(m.cofre, "claude.md", "# eu\n");
    expect((await m.pedir("POST", "/api/excluir", { c: "claude.md" })).status).toBe(403);
    expect(existsSync(join(m.cofre, "claude.md"))).toBe(true);
  });

  it("o claude.md de uma pasta também não sai do lugar", async () => {
    escrever(m.cofre, "casa/claude.md", "# regras\n");
    expect((await m.pedir("POST", "/api/mover", { de: "casa/claude.md", pasta: "notas" })).status).toBe(403);
    expect(existsSync(join(m.cofre, "casa/claude.md"))).toBe(true);
  });

  it("nada é movido por cima do CLAUDE.md da raiz, nem pelo serviço", async () => {
    escrever(m.cofre, "notas/x.md", "# x\n");
    const cofre = m.ctx.servicos.get("cofre") as import("../../ponte/src/cofre/cofre.ts").CofreDoDisco;
    await expect(cofre.mover("notas/x.md", "claude.md")).rejects.toMatchObject({ status: 403 });
    escrever(m.cofre, "CLAUDE.md", "# eu\n");
    await expect(cofre.mover("CLAUDE.md", "notas/CLAUDE.md")).rejects.toMatchObject({ status: 403 });
    expect(ler(m, "CLAUDE.md")).toBe("# eu\n");
  });
});
