import { rmSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { gitNoCofre, montar, pastaTemporaria, type Montagem } from "./cofre-ajuda.ts";

// Regressão: num cofre instalado (com `.lixeira/` no .gitignore), o `git add` da execução avisava "ignored" e saía
// com 1; o commit da execução nunca saía e a entrega ficava só preparada no índice do git.
describe("commit da execução num cofre instalado", () => {
  let m: Montagem;
  const extras: string[] = [];
  const antes = process.env.LIFEOS_TIQUE_MS;
  afterEach(async () => {
    await m.fechar();
    for (const p of extras.splice(0)) rmSync(p, { recursive: true, force: true });
    if (antes === undefined) delete process.env.LIFEOS_TIQUE_MS;
    else process.env.LIFEOS_TIQUE_MS = antes;
  });

  it("um pedido vira entrega e um commit com o trailer da execução", async () => {
    process.env.LIFEOS_TIQUE_MS = "5";
    m = await montar({ cofre: null });
    const pasta = pastaTemporaria("commit-exec");
    extras.push(pasta);
    expect((await m.pedir("POST", "/api/instalacao", { pasta, comeco: "vazio" })).status).toBe(200);
    const r = await m.pedir("POST", "/api/execucoes", { pedido: "/agendar dentista", modelo: "haiku", origem: "voce" });
    expect(r.status).toBeLessThan(300);
    const id = String(r.corpo.id);

    const fim = Date.now() + 10_000;
    let log = "";
    while (Date.now() < fim) {
      log = gitNoCofre(pasta, "log", "--format=%s%n%b");
      if (log.includes(`LifeOS-Execucao: ${id}`)) break;
      await new Promise((res) => setTimeout(res, 100));
    }
    expect(log).toContain(`execução #${id}`);
    expect(log).toContain(`LifeOS-Execucao: ${id}`);
    expect(gitNoCofre(pasta, "status", "--porcelain").trim()).toBe("");
  });
});
