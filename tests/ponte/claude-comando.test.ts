import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { rotinaYaml } from "./_agendador-ajuda.ts";
import { ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

/** Frente claude (portas 7910–7919): o "comando equivalente" da página de uma execução. */

let p: Ponte | undefined;
afterEach(async () => {
  await p?.fechar();
  p = undefined;
});

describe("GET /api/execucoes/:id/comando", () => {
  it("um pedido avulso: o claude -p com o modelo, o teto e os turnos padrão do motor", async () => {
    p = await ponteDeTeste({ porta: 7913 });
    const ex = await p.pedir("/resumo-do-dia sem o tempo", { modelo: "haiku" });
    const r = await p.api("GET", `/api/execucoes/${ex.id}/comando`);
    expect(r.status).toBe(200);
    expect(r.corpo.comando).toBe("claude -p '/resumo-do-dia sem o tempo' --model haiku --max-budget-usd 1.00 --max-turns 40");
    expect(r.corpo).toMatchObject({ teto: 1, maxTurnos: 40, modelo: "haiku" });
  });

  it("uma execução de rotina leva o teto da rotina", async () => {
    p = await ponteDeTeste({ porta: 7914 });
    const pasta = join(p.config.pastaDoCofre, ".lifeos", "rotinas");
    mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, "resumo-do-dia.yaml"), rotinaYaml({ teto: 0.25, modelo: "opus" }));
    const rodou = await p.api("POST", "/api/rotinas/resumo-do-dia/rodar");
    expect(rodou.status).toBe(200);
    const r = await p.api("GET", `/api/execucoes/${rodou.corpo.execucao.id}/comando`);
    expect(r.status).toBe(200);
    expect(r.corpo.comando).toContain("--model opus");
    expect(r.corpo.comando).toContain("--max-budget-usd 0.25");
    expect(r.corpo.teto).toBe(0.25);
  });

  it("aspas no pedido não quebram o comando", async () => {
    p = await ponteDeTeste({ porta: 7915 });
    const ex = await p.pedir("resume o e-mail do 'João'");
    const r = await p.api("GET", `/api/execucoes/${ex.id}/comando`);
    expect(r.corpo.comando).toContain(`'resume o e-mail do '\\''João'\\'''`);
  });

  it("execução que não existe: 404 com a mensagem em português", async () => {
    p = await ponteDeTeste({ porta: 7916 });
    const r = await p.api("GET", "/api/execucoes/9999/comando");
    expect(r.status).toBe(404);
    expect(r.corpo.erro.mensagem).toBe("Esta execução não existe.");
  });
});
