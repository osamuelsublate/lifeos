import { rmSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { montar, pastaTemporaria, type Montagem } from "./cofre-ajuda.ts";

// Com os serviços reais (domínio + integrações) e nenhum conector descoberto: escrever num evento do Google não pode
// devolver o objeto otimista (ele nunca chegaria ao Google); responde 409 com o que fazer.
describe("agenda do Google sem conector", () => {
  let m: Montagem;
  const extras: string[] = [];
  afterEach(async () => {
    await m.fechar();
    for (const p of extras.splice(0)) rmSync(p, { recursive: true, force: true });
  });

  it("criar evento responde 409 com 'Conecte…' e nada fica pendente", async () => {
    m = await montar({ cofre: null });
    const pasta = pastaTemporaria("sem-conector");
    extras.push(pasta);
    expect((await m.pedir("POST", "/api/instalacao", { pasta, comeco: "vazio" })).status).toBe(200);
    expect((await m.pedir("POST", "/api/agendas", { nome: "Google", tipo: "google", cor: "#1a73e8", externo_id: "primary" })).status).toBeLessThan(300);

    const r = await m.pedir("POST", "/api/agenda/eventos", { titulo: "Almoço", agenda: "google", data: "2026-12-02", ini: 12 });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/Conecte/);
    const estado = await m.pedir("GET", "/api/estado");
    expect((estado.corpo.acoes ?? []).filter((a: { estado: string }) => a.estado === "pendente")).toEqual([]);
  });
});
