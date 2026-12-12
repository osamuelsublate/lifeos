import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarServicoAppsPlugin, type ServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import { criarDocker, executorReal, ouvinteReal } from "../../ponte/src/apps/docker.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarBarramento } from "../../ponte/src/nucleo/eventos.ts";
import { esperar } from "./apps-projeto-ajuda.ts";

/**
 * O aceite técnico da onda 3.1 com o Docker de verdade (só com `LIFEOS_TESTE_DOCKER=1`; constrói imagens e baixa o
 * `redis:7-alpine`): o "Exemplo com worker" (api + worker + fila) sobe pelo LifeOS com o `infra/` gerado, em 3
 * serviços; o worker faz a tarefa; um `docker kill` do worker não derruba o resto, e o LifeOS o religa sozinho. Projeto
 * `lifeos-teste-exemplo-worker`, pastas temporárias, portas 9650–9659; apaga containers, rede, imagens e volumes no fim.
 */

const LIGADO = process.env.LIFEOS_TESTE_DOCKER === "1";
const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const PROJETO = "lifeos-teste-exemplo-worker";

describe.skipIf(!LIGADO)("o guarda-chuva no Docker de verdade", () => {
  let raiz: string;
  let s: ServicoAppsPlugin;
  const docker = criarDocker({ executar: executorReal("docker"), ouvir: ouvinteReal("docker") });
  const ps = () => docker.estado(PROJETO);
  const rodando = async (servico: string) => (await ps()).some((c) => c.servico === servico && c.estado === "running");

  beforeAll(() => {
    raiz = mkdtempSync(join(tmpdir(), "lifeos-teste-guarda-chuva-"));
    cpSync(join(RAIZ, "modelos/app-guarda-chuva"), join(raiz, "apps/exemplo-worker"), { recursive: true });
    const config = lerConfig({
      LIFEOS_PORTA: "9648",
      LIFEOS_PORTA_ARTEFATOS: "9649",
      LIFEOS_CONFIG: join(raiz, "config"),
      LIFEOS_DADOS: join(raiz, "dados"),
      LIFEOS_COFRE: join(raiz, "cofre"),
      LIFEOS_APPS_PASTA: join(raiz, "apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9650-9659",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
      LIFEOS_MODELOS: join(RAIZ, "modelos"),
    });
    s = criarServicoAppsPlugin({ config, eventos: criarBarramento() } as unknown as Contexto, { docker, intervaloDeVigiaMs: 500, intervaloDeConferenciaMs: 3000 });
  });

  afterAll(async () => {
    s?.fechar();
    await docker.apagar(PROJETO, { imagens: true, volumes: true }).catch(() => {});
    rmSync(raiz, { recursive: true, force: true });
  });

  it("sobe com 3 serviços; derrubar o worker não derruba o resto, e ele volta", async () => {
    const a = await s.instalar("exemplo-worker", { esperar: true });
    expect(a.servicos.map((x) => x.nome)).toEqual(["app", "worker", "fila"]);
    await esperar(async () => {
      const x = await s.obter("exemplo-worker");
      return x!.estado === "ligado" && x!.servicos.every((y) => y.estado === "ligado");
    }, 120_000, 500);
    const cs = await ps();
    expect(cs.map((c) => c.servico).sort()).toEqual(["app", "fila", "worker"]);
    const porta = cs.find((c) => c.servico === "app")!.porta!;
    expect(porta).toBeGreaterThanOrEqual(9650);

    // o worker pega a tarefa da fila e grava no banco
    const base = `http://127.0.0.1:${porta}/apps/exemplo-worker/api/tarefas`;
    const criar = async (texto: string) => {
      const r = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto }) });
      expect(r.status).toBe(201);
      return ((await r.json()) as { tarefa: { id: number } }).tarefa.id;
    };
    const feita = async (id: number) => ((await (await fetch(base)).json()) as { tarefas: Array<{ id: number; estado: string; feita_por: string | null }> }).tarefas.find((t) => t.id === id);
    const um = await criar("lavar a louça");
    await esperar(async () => (await feita(um))?.estado === "feita", 20_000, 300);
    expect((await feita(um))!.feita_por).toBe("worker");

    // derruba o worker fora do LifeOS: o Docker não religa (kill), a api e a fila seguem, e o LifeOS religa só ele
    await s.iniciar();
    const antes = Object.fromEntries((await ps()).map((c) => [c.servico, c]));
    execFileSync("docker", ["kill", `${PROJETO}-worker-1`]);
    await esperar(async () => !(await rodando("worker")) || (await s.obter("exemplo-worker"))!.servicos[1]!.estado !== "ligado", 10_000, 100).catch(() => {});
    expect(await rodando("app")).toBe(true);
    expect(await rodando("fila")).toBe(true);
    expect((await s.obter("exemplo-worker"))!.estado).toBe("ligado");
    await esperar(() => rodando("worker"), 30_000, 300);
    await esperar(async () => (await s.obter("exemplo-worker"))!.servicos.every((y) => y.estado === "ligado"), 30_000, 300);
    // a api e a fila não foram recriadas nem reiniciadas (a mesma porta, o mesmo container)
    const depois = Object.fromEntries((await ps()).map((c) => [c.servico, c]));
    expect(depois.app!.porta).toBe(antes.app!.porta);
    const reinicios = (nome: string) => execFileSync("docker", ["inspect", "-f", "{{.RestartCount}} {{.State.StartedAt}}", `${PROJETO}-${nome}-1`]).toString().trim();
    expect(reinicios("app").split(" ")[0]).toBe("0");

    // o worker que voltou faz a próxima tarefa
    const dois = await criar("regar as plantas");
    await esperar(async () => (await feita(dois))?.estado === "feita", 20_000, 300);

    // os logs por serviço
    const { linhas, servicos } = await s.logs("exemplo-worker", 50, "worker");
    expect(servicos).toEqual(["app", "fila", "worker"]);
    expect(linhas.join("\n")).toMatch(/worker: fiz a tarefa/);
  }, 600_000);
});
