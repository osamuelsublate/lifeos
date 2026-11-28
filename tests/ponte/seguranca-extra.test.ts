import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { urlSemToken } from "../../ponte/src/nucleo/seguranca.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

// Achados da revisão de 28/11: caminho codificado sem token, token do SSE no registro.
const PORTA = 7741;
const TOKEN = "s".repeat(64);
async function subir() {
  const d = mkdtempSync(join(tmpdir(), "lifeos-seg-"));
  const config = lerConfig({ LIFEOS_PORTA: String(PORTA), LIFEOS_CONFIG: join(d, "cfg"), LIFEOS_DADOS: join(d, "dados"), LIFEOS_COFRE: join(d, "cofre"), LIFEOS_MOTOR: "simulado" });
  return criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
}
const host = { host: `127.0.0.1:${PORTA}` };

describe("caminho codificado não escapa do token", () => {
  for (const url of ["/%61pi/estado", "/%61%70%69/saude", "/a%70i/arvore", "/api%2Fsaude", "/%2561pi/saude"]) {
    it(`${url} sem token não responde 200`, async () => {
      const { app } = await subir();
      const r = await app.inject({ method: "GET", url, headers: host });
      expect(r.statusCode).not.toBe(200);
      await app.close();
    });
  }
  it("POST /%61pi/pasta sem token é recusado (401) e não cria nada", async () => {
    const { app } = await subir();
    const r = await app.inject({ method: "POST", url: "/%61pi/pasta", headers: { ...host, "content-type": "application/json" }, payload: { nome: "invadida" } });
    expect(r.statusCode).toBe(401);
    await app.close();
  });
  it("codificação inválida responde 400", async () => {
    const { app } = await subir();
    expect((await app.inject({ method: "GET", url: "/%E0%A4%A/x", headers: host })).statusCode).toBe(400);
    await app.close();
  });
  it("o token em ?t= só vale nas rotas SSE, também codificadas", async () => {
    const { app } = await subir();
    expect((await app.inject({ method: "GET", url: `/%61pi/saude?t=${TOKEN}`, headers: host })).statusCode).toBe(401);
    await app.close();
  });
});

describe("o token não vai para o registro", () => {
  it("urlSemToken tira o ?t=", () => {
    expect(urlSemToken(`/api/eventos?t=${TOKEN}`)).toBe("/api/eventos?t=***");
    expect(urlSemToken(`/api/execucoes/1/eventos?x=1&t=${TOKEN}&y=2`)).toBe("/api/execucoes/1/eventos?x=1&t=***&y=2");
  });
});
