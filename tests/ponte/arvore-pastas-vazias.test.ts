import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * A árvore lista as pastas que existem mesmo vazias (achado no uso real, 30/11/2026): o cofre vazio traz casa/,
 * leituras/, pessoas/… com um .gitkeep, e elas sumiam da Memória; a "Nova nota" mostrava as do protótipo no lugar.
 */
const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

it("as pastas vazias do cofre entram na gaveta certa, com zero notas; as ocultas não", async () => {
  const raiz = mkdtempSync(join(tmpdir(), "lifeos-arvore-"));
  pastas.push(raiz);
  const cofre = join(raiz, "cofre");
  const config = lerConfig({ LIFEOS_PORTA: "7793", LIFEOS_COFRE: cofre, LIFEOS_DADOS: join(raiz, "d"), LIFEOS_CONFIG: join(raiz, "c"), LIFEOS_MOTOR: "simulado" });
  const { app } = await criarServidor({ config, db: abrirBanco(":memory:"), token: "t".repeat(64), registrar: false });
  await app.ready();
  try {
    const pedir = async (method: string, url: string, payload?: unknown) =>
      JSON.parse((await app.inject({ method: method as "GET", url, headers: { host: "127.0.0.1:7793", "x-lifeos-token": "t".repeat(64) }, ...(payload ? { payload: payload as object } : {}) })).body);
    await pedir("POST", "/api/instalacao", { pasta: cofre, comeco: "vazio" });
    const a = await pedir("GET", "/api/arvore");
    const notas = a.gavetas.find((g: { id: string }) => g.id === "notas").pastas as Array<{ nome: string; n: number }>;
    expect(notas.map((p) => p.nome)).toEqual(expect.arrayContaining(["casa", "entrada", "ideias", "leituras", "pessoas", "trabalho", "viagens"]));
    expect(notas.find((p) => p.nome === "casa")!.n).toBe(0);
    expect(notas.map((p) => p.nome)).not.toContain("financas");
    const todas = a.gavetas.flatMap((g: { pastas: Array<{ nome: string }> }) => g.pastas.map((p) => p.nome));
    expect(todas.some((n: string) => n.startsWith("."))).toBe(false);
  } finally {
    await app.close();
  }
});
