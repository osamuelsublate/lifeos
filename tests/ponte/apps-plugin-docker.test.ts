import { describe, expect, it } from "vitest";
import { criarDocker, DOCKER_PARADO, executorReal, lerPs, SEM_DOCKER, type OpcoesDaChamada, type SaidaDoDocker } from "../../ponte/src/apps/docker.ts";
import { estadoDosContainers } from "../../ponte/src/apps/apps-plugin.ts";

/** `docker.ts` (docs/reestruturacao/spec.md §4.1) com um `docker` falso injetado: nunca chama o Docker da máquina. */

function falso(respostas: Record<string, Partial<SaidaDoDocker>> = {}) {
  const chamadas: Array<{ args: string[]; o?: OpcoesDaChamada }> = [];
  const executar = async (args: string[], o?: OpcoesDaChamada): Promise<SaidaDoDocker> => {
    chamadas.push({ args, ...(o ? { o } : {}) });
    const chave = Object.keys(respostas).find((k) => args.join(" ").includes(k));
    return { codigo: 0, saida: "", erro: "", ...(chave ? respostas[chave] : {}) };
  };
  return { docker: criarDocker({ executar }), chamadas };
}

const PS = [
  { Service: "app", State: "running", Health: "healthy", ExitCode: 0, Publishers: [{ URL: "127.0.0.1", TargetPort: 8080, PublishedPort: 7801, Protocol: "tcp" }] },
  { Service: "worker", State: "running", Health: "", ExitCode: 0, Publishers: [] },
];

describe("docker.ts", () => {
  it("conferir: responde, não está instalado ou não responde (com o que fazer)", async () => {
    expect(await falso({ version: { saida: "29.9.1\n" } }).docker.conferir()).toEqual({ ok: true, versao: "29.9.1", mensagem: null, como: null });
    const sem = await falso({ version: { codigo: 127, erro: "ENOENT: docker" } }).docker.conferir();
    expect(sem).toMatchObject({ ok: false, mensagem: SEM_DOCKER });
    expect(sem.como).toMatch(/Instale o Docker/);
    const parado = await falso({ version: { codigo: 1, erro: "Cannot connect to the Docker daemon at unix:///var/run/docker.sock" } }).docker.conferir();
    expect(parado).toMatchObject({ ok: false, mensagem: DOCKER_PARADO });
    expect(parado.mensagem).toBe("O Docker não está respondendo.");
    expect(parado.como).toMatch(/Abra o Docker Desktop/);
  });

  it("o executor de verdade sem o binário diz que o Docker não está instalado", async () => {
    const d = criarDocker({ executar: executorReal("/nao-existe/docker-falso") });
    expect((await d.conferir()).mensagem).toBe(SEM_DOCKER);
  });

  it("subir: compose -p lifeos-<slug> -f <compose> up -d --build, com as variáveis do LifeOS", async () => {
    const { docker, chamadas } = falso();
    await docker.subir("lifeos-exemplo", "/x/exemplo/infra/compose.yaml", { LIFEOS_PORTA: "7801", LIFEOS_REDE: "lifeos-exemplo-rede" }, "/x/exemplo");
    expect(chamadas[0]!.args).toEqual(["compose", "-p", "lifeos-exemplo", "-f", "/x/exemplo/infra/compose.yaml", "up", "-d", "--build", "--remove-orphans"]);
    expect(chamadas[0]!.o).toMatchObject({ env: { LIFEOS_PORTA: "7801", LIFEOS_REDE: "lifeos-exemplo-rede" }, cwd: "/x/exemplo" });
  });

  it("parar, apagar, logs e estado usam o projeto; nome de projeto fora do padrão é recusado", async () => {
    const { docker, chamadas } = falso({ " ps ": { saida: PS.map((x) => JSON.stringify(x)).join("\n") }, logs: { saida: "app-1  | oi\napp-1  | tchau\n" } });
    await docker.parar("lifeos-teste-exemplo");
    await docker.apagar("lifeos-teste-exemplo", { imagens: true, volumes: true });
    expect(await docker.logs("lifeos-teste-exemplo", 50)).toEqual(["app-1  | oi", "app-1  | tchau"]);
    const cs = await docker.estado("lifeos-teste-exemplo");
    expect(chamadas.map((c) => c.args.join(" "))).toEqual([
      "compose -p lifeos-teste-exemplo stop",
      "compose -p lifeos-teste-exemplo down --rmi local -v",
      "compose -p lifeos-teste-exemplo logs --no-color --timestamps --tail 50",
      "compose -p lifeos-teste-exemplo ps --all --format json",
    ]);
    expect(cs[0]).toEqual({ servico: "app", estado: "running", saude: "healthy", codigoDeSaida: 0, porta: 7801 });
    await expect(docker.parar("criativos")).rejects.toThrow(/Nome de projeto inválido/);
    await expect(docker.estado("lifeos-x; rm -rf /")).rejects.toThrow(/Nome de projeto inválido/);
  });

  it("um erro do compose vira uma mensagem curta com as últimas linhas", async () => {
    const { docker } = falso({ up: { codigo: 1, erro: "#1 building\n#2 ...\nfailed to solve: node:99: not found\n" } });
    await expect(docker.subir("lifeos-exemplo", "c.yaml", {})).rejects.toThrow(/failed to solve: node:99: not found/);
  });

  it("lerPs aceita um objeto por linha e o array das versões antigas; sem projeto, nada", () => {
    expect(lerPs("")).toEqual([]);
    expect(lerPs(JSON.stringify(PS))).toHaveLength(2);
    expect(lerPs(`aviso qualquer\n${JSON.stringify(PS[0])}`)).toHaveLength(1);
  });

  it("o estado do app a partir dos containers", () => {
    const c = (x: Partial<{ servico: string; estado: string; saude: string; codigoDeSaida: number | null; porta: number | null }>) => ({ servico: "app", estado: "running", saude: "", codigoDeSaida: 0, porta: 7801, ...x });
    expect(estadoDosContainers([])).toEqual({ estado: "desligado", porta: null, erro: null });
    expect(estadoDosContainers([c({})])).toMatchObject({ estado: "ligado", porta: 7801 });
    expect(estadoDosContainers([c({ saude: "starting" })]).estado).toBe("ligando");
    expect(estadoDosContainers([c({ saude: "unhealthy" })]).estado).toBe("erro");
    expect(estadoDosContainers([c({ estado: "exited", codigoDeSaida: 0, porta: null })]).estado).toBe("desligado");
    expect(estadoDosContainers([c({ estado: "exited", codigoDeSaida: 1, porta: null })])).toMatchObject({ estado: "erro", erro: expect.stringMatching(/código 1/) });
    expect(estadoDosContainers([c({ estado: "restarting" })]).estado).toBe("erro");
    // o principal é o serviço `app`, mesmo que outro venha antes
    expect(estadoDosContainers([c({ servico: "worker", porta: null, estado: "exited", codigoDeSaida: 2 }), c({})]).estado).toBe("ligado");
  });
});
