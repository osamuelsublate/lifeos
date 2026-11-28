import { rmSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { montar, pastaTemporaria, type Montagem } from "./cofre-ajuda.ts";

// A instalação troca a pasta do cofre com a ponte no ar: o índice e o agendador têm que seguir a pasta nova.
describe("troca de cofre pela instalação", () => {
  let m: Montagem;
  const extras: string[] = [];
  afterEach(async () => {
    await m.fechar();
    for (const p of extras.splice(0)) rmSync(p, { recursive: true, force: true });
  });

  it("o índice e as rotinas passam a ler a pasta nova", async () => {
    m = await montar({ cofre: null });
    const pasta = pastaTemporaria("troca");
    extras.push(pasta);
    expect((await m.pedir("POST", "/api/instalacao", { pasta, comeco: "vazio" })).status).toBe(200);

    // as 6 rotinas sugeridas do cofre-modelo
    const esperar = async <T>(f: () => Promise<T | undefined>, ms = 5000): Promise<T> => {
      const fim = Date.now() + ms;
      for (;;) {
        const v = await f();
        if (v !== undefined) return v;
        if (Date.now() > fim) throw new Error("tempo esgotado");
        await new Promise((r) => setTimeout(r, 100));
      }
    };
    const rotinas = await esperar(async () => {
      const r = await m.pedir("GET", "/api/rotinas");
      return r.corpo.rotinas?.length ? r.corpo.rotinas : undefined;
    });
    expect(rotinas.length).toBeGreaterThanOrEqual(6);

    // o índice vê o CLAUDE.md da raiz da pasta nova
    const caminhos = await esperar(async () => {
      const r = await m.pedir("GET", "/api/arvore");
      const cs = (r.corpo.arquivos ?? []).map((a: { c: string }) => a.c);
      return cs.some((c: string) => c.startsWith("entrada/")) ? cs : undefined;
    });
    expect(caminhos).toContain("CLAUDE.md");
  });
});
