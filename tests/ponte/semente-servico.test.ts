import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { servico, type ServicoSemente } from "../../ponte/src/contrato/servicos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const pastas: string[] = [];
const temp = async (n: string) => { const p = await mkdtemp(path.join(tmpdir(), `lifeos-${n}-`)); pastas.push(p); return p; };
afterAll(async () => { for (const p of pastas) await rm(p, { recursive: true, force: true }); });

describe("ponte: o serviço semente", () => {
  it("a instalação acha o gerador em ctx.servicos e gera o cofre de demonstração", async () => {
    const config = lerConfig({ LIFEOS_PORTA: "7821", LIFEOS_COFRE: await temp("cofre"), LIFEOS_DADOS: await temp("dados"), LIFEOS_CONFIG: await temp("config"), LIFEOS_MOTOR: "simulado" });
    const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: "t", registrar: false });
    try {
      const destino = path.join(await temp("demo"), "cofre");
      const r = await servico<ServicoSemente>(ctx, "semente").gerar(destino, { semVolume: true, hoje: "2026-11-26" });
      expect(r).toMatchObject({ destino, hoje: "2026-11-26", deslocamento: 0, volume: false });
      expect(r.porTipo.tarefa).toBe(28);
      expect(JSON.parse(await readFile(path.join(destino, ".lifeos/demonstracao/info.json"), "utf8")).hoje).toBe("2026-11-26");
    } finally {
      await app.close();
    }
  }, 120_000);
});
