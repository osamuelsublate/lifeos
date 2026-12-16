import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { criarServicoAppsPlugin, estadoDosContainers, RELIGAR_MAX } from "../../ponte/src/apps/apps-plugin.ts";
import { validarContrato, type ContratoDoApp } from "../../ponte/src/apps/contrato.ts";
import { prepararDados } from "../../ponte/src/apps/dados-app.ts";
import type { ContainerDoApp, Docker, EventoDoDocker } from "../../ponte/src/apps/docker.ts";
import { ARQUIVO_COMPOSE, arquivosDaInfra, decidirInfra, gerarCompose, gerarDockerfile, motivoDaInfra, nomesDosServicos, prepararInfra } from "../../ponte/src/apps/infra.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarBarramento, type EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { esperar } from "./apps-ajuda.ts";

/**
 * O guarda-chuva de serviços (docs/reestruturacao/plan/fase3_guarda-chuva-e-internet.md, onda 3.1): o `infra/` gerado
 * a partir do contrato (um snapshot do compose por combinação), quando o LifeOS gera e quando respeita o que está lá,
 * as pastas do Postgres e do redis, o estado por serviço e o religar só do serviço que caiu (Docker falso em memória;
 * portas 9590–9599). A subida real fica em `apps-plugin-guarda-chuva-docker.test.ts`.
 */

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const contratoDe = (x: Record<string, unknown>): ContratoDoApp => {
  const r = validarContrato({ contrato: 1, slug: "teste", nome: "Teste", ...x });
  if (!r.ok) throw new Error(r.motivos.join("; "));
  return r.contrato;
};
const doModelo = (pasta: string) => {
  const r = validarContrato(readFileSync(join(RAIZ, "modelos", pasta, "lifeos-app.json"), "utf8"));
  if (!r.ok) throw new Error(r.motivos.join("; "));
  return r.contrato;
};

/** As combinações do contrato que o gerador cobre. */
const COMBINACOES: Record<string, () => ContratoDoApp> = {
  "simples-node": () => doModelo("app-exemplo"),
  "simples-python": () => doModelo("app-python"),
  "simples-estatico": () => contratoDe({ tela: { modo: "build", pasta: "tela/dist" } }),
  "guarda-chuva-node-worker-redis": () => doModelo("app-guarda-chuva"),
  "guarda-chuva-python-ffmpeg-postgres": () =>
    contratoDe({
      servidor: { runtime: "python", entrada: "servidor/main.py", ferramentas: ["ffmpeg"] },
      dados: { banco: "postgres", arquivos: true },
      servicos: [
        { nome: "worker", tipo: "worker", entrada: "servidor/worker.py", ferramentas: ["ffmpeg"], limites: { memoria: "2g", cpus: 2 } },
        { nome: "fila", tipo: "redis" },
      ],
      limites: { memoria: "1g" },
    }),
  "guarda-chuva-postgres-nomeado-worker-node": () =>
    contratoDe({ servidor: { runtime: "python" }, dados: { banco: "postgres" }, servicos: [{ nome: "banco", tipo: "postgres" }, { nome: "tarefas", tipo: "worker", runtime: "node", entrada: "jobs/tarefas.mjs" }] }),
};

describe("infra.ts: o compose gerado", () => {
  for (const [nome, contrato] of Object.entries(COMBINACOES)) {
    it(`snapshot: ${nome}`, async () => {
      await expect(gerarCompose(contrato())).toMatchFileSnapshot(`./__snapshots__/infra/${nome}.yaml`);
    });
  }

  it("as regras de todo serviço: rede do app, uid, unless-stopped, no-new-privileges, limites; só o app publica porta, em 127.0.0.1", () => {
    for (const [nome, contrato] of Object.entries(COMBINACOES)) {
      const c = contrato();
      const y = parse(gerarCompose(c)) as { services: Record<string, Record<string, any>>; networks: Record<string, { name: string }> };
      expect(Object.keys(y.services), nome).toEqual(nomesDosServicos(c));
      expect(y.networks.rede!.name).toMatch(/^\$\{LIFEOS_REDE:\?/);
      for (const [s, def] of Object.entries(y.services)) {
        expect(def.restart, `${nome}/${s}`).toBe("unless-stopped");
        expect(def.user).toBe("${LIFEOS_UID:-1000}:${LIFEOS_GID:-1000}");
        expect(def.networks).toEqual(["rede"]);
        expect(def.security_opt).toEqual(["no-new-privileges:true"]);
        expect(def.mem_limit).toMatch(/^\d+[mg]$/);
        expect(def.cpus).toBeGreaterThan(0);
        expect(def.privileged).toBeUndefined();
        expect(JSON.stringify(def.volumes ?? [])).not.toMatch(/docker\.sock/);
        if (s === "app") expect(def.ports).toEqual(["127.0.0.1:${LIFEOS_PORTA:?o LifeOS escolhe a porta}:8080"]);
        else expect(def.ports).toBeUndefined();
      }
    }
  });

  it("o guarda-chuva: o worker usa a mesma imagem com outra entrada; REDIS_URL e DATABASE_URL para os serviços de código; espera a fila e o banco", () => {
    const y = parse(gerarCompose(COMBINACOES["guarda-chuva-python-ffmpeg-postgres"]!())) as { services: Record<string, Record<string, any>> };
    const { app, worker, fila, postgres } = y.services;
    expect(app!.build).toEqual({ context: "..", dockerfile: "infra/Dockerfile.python", args: { FERRAMENTAS: "ffmpeg" } });
    expect(app!.command).toEqual(["uvicorn", "--app-dir", "servidor", "main:app", "--host", "0.0.0.0", "--port", "8080", "--proxy-headers"]);
    expect(worker!.command).toEqual(["python", "-u", "servidor/worker.py"]);
    expect([worker!.mem_limit, worker!.cpus, app!.mem_limit, app!.cpus]).toEqual(["2g", 2, "1g", 1]);
    for (const s of [app!, worker!]) {
      expect(s.environment.REDIS_URL).toBe("redis://fila:6379");
      expect(s.environment.DATABASE_URL).toBe("postgresql://app:${LIFEOS_PG_SENHA:?o LifeOS dá a senha do banco}@postgres:5432/app");
      expect(s.depends_on).toEqual({ fila: { condition: "service_healthy" }, postgres: { condition: "service_healthy" } });
    }
    expect(fila!.image).toBe("redis:7-alpine");
    expect(fila!.volumes).toEqual(["${LIFEOS_PASTA_REDIS:?o LifeOS dá a pasta do redis}:/data"]);
    expect(postgres!.image).toBe("postgres:16-alpine");
    expect(postgres!.volumes).toEqual(["${LIFEOS_PASTA_POSTGRES:?o LifeOS dá a pasta do postgres}:/var/lib/postgresql/data"]);
    expect(postgres!.healthcheck.test).toEqual(["CMD", "pg_isready", "-U", "app", "-d", "app"]);
  });

  it("os Dockerfiles das imagens padrão (snapshot) e os arquivos de cada combinação", async () => {
    await expect(gerarDockerfile("node")).toMatchFileSnapshot("./__snapshots__/infra/Dockerfile.node");
    await expect(gerarDockerfile("python")).toMatchFileSnapshot("./__snapshots__/infra/Dockerfile.python");
    expect(Object.keys(arquivosDaInfra(COMBINACOES["simples-node"]!()))).toEqual(["infra/compose.yaml", "infra/Dockerfile.node", "infra/Dockerfile.node.dockerignore"]);
    expect(Object.keys(arquivosDaInfra(COMBINACOES["simples-estatico"]!()))).toEqual(["infra/compose.yaml", "infra/Dockerfile.node", "infra/Dockerfile.node.dockerignore", "infra/estatico.mjs"]);
    expect(Object.keys(arquivosDaInfra(COMBINACOES["guarda-chuva-postgres-nomeado-worker-node"]!()))).toEqual([
      "infra/compose.yaml",
      "infra/Dockerfile.node",
      "infra/Dockerfile.node.dockerignore",
      "infra/Dockerfile.python",
      "infra/Dockerfile.python.dockerignore",
    ]);
  });
});

describe("a placa de vídeo (gpu: true)", () => {
  const contrato = (gpu?: boolean) => {
    const r = validarContrato({ contrato: 1, slug: "voz", nome: "Voz", servidor: { runtime: "python" }, servicos: [{ nome: "worker", entrada: "servidor/w.py", ...(gpu === undefined ? {} : { gpu }) }] });
    if (!r.ok) throw new Error(r.motivos.join("; "));
    return r.contrato;
  };
  it("gera o compose.gpu.yaml só para quem pede, com o build arg GPU e o cache montado em /cache", () => {
    const c = contrato(true);
    const arquivos = arquivosDaInfra(c);
    expect(Object.keys(arquivos)).toContain("infra/compose.gpu.yaml");
    const gpu = parse(arquivos["infra/compose.gpu.yaml"]!);
    expect(Object.keys(gpu.services)).toEqual(["worker"]);
    expect(gpu.services.worker.deploy.resources.reservations.devices).toEqual([{ driver: "nvidia", count: "all", capabilities: ["gpu"] }]);
    const compose = parse(arquivos["infra/compose.yaml"]!);
    expect(compose.services.worker.build.args.GPU).toBe("1");
    expect(compose.services.app.build.args.GPU).toBeUndefined();
    expect(compose.services.worker.volumes).toContain("${LIFEOS_PASTA_CACHE:?o LifeOS dá a pasta do cache}:/cache");
    expect(compose.services.worker.environment.HF_HOME).toBe("/cache/huggingface");
    expect(Object.keys(arquivosDaInfra(contrato()))).not.toContain("infra/compose.gpu.yaml");
    expect(Object.keys(arquivosDaInfra(contrato(false)))).not.toContain("infra/compose.gpu.yaml");
  });
});

describe("contrato: os serviços do guarda-chuva", () => {
  const motivos = (x: Record<string, unknown>) => {
    const r = validarContrato({ contrato: 1, slug: "teste", nome: "Teste", servidor: { runtime: "node" }, ...x });
    return r.ok ? "" : r.motivos.join("; ");
  };
  it("vale o que o gerador entende, e recusa o que não", () => {
    expect(motivos({ servicos: [{ nome: "worker", entrada: "w.mjs" }, { nome: "fila", tipo: "redis" }] })).toBe("");
    expect(motivos({ servicos: [{ nome: "worker" }] })).toMatch(/servicos.0.entrada: o worker precisa da entrada/);
    expect(motivos({ servidor: { runtime: "nenhum" }, tela: { modo: "estatico" }, servicos: [{ nome: "w", entrada: "w.mjs" }] })).toMatch(/servicos.0.runtime: o app não tem servidor/);
    expect(motivos({ servicos: [{ nome: "app", entrada: "w.mjs" }] })).toMatch(/"app" é o nome do serviço principal/);
    expect(motivos({ servicos: [{ nome: "w", entrada: "a.mjs" }, { nome: "w", entrada: "b.mjs" }] })).toMatch(/aparece duas vezes/);
    expect(motivos({ servicos: [{ nome: "a", tipo: "redis" }, { nome: "b", tipo: "redis" }] })).toMatch(/no máximo um serviço redis/);
    expect(motivos({ servicos: [{ nome: "banco", tipo: "postgres" }] })).toMatch(/declare dados.banco: "postgres"/);
    expect(motivos({ servicos: [{ nome: "fila", tipo: "redis", entrada: "x.mjs" }] })).toMatch(/sem runtime nem entrada/);
    expect(motivos({ servicos: [{ nome: "worker", entrada: "w.mjs", command: "node w.mjs" }] })).toMatch(/comando de máquina/);
    expect(motivos({ servicos: [{ nome: "x", tipo: "mongo" }] })).toMatch(/worker, redis ou postgres/);
    expect(motivos({ infra: "talvez" })).toMatch(/infra: gerada ou manual/);
    expect(motivos({ limites: { memoria: "muita" } })).toMatch(/limites.memoria/);
    expect(motivos({ servidor: { runtime: "node", ferramentas: ["imagemagick"] } })).toMatch(/só ffmpeg/);
    expect(motivos({ dados: { banco: "postgres" }, servicos: [{ nome: "postgres", entrada: "w.mjs" }] })).toMatch(/o nome "postgres" fica para o banco/);
  });
});

describe("quando o LifeOS gera o infra/", () => {
  let raiz: string;
  let app: string;
  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), "lifeos-infra-"));
    app = join(raiz, "app");
    mkdirSync(app, { recursive: true });
  });
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));
  const compose = () => join(app, ARQUIVO_COMPOSE);

  it("sem infra/compose.yaml: gera; com a marca: refaz quando o contrato muda; de novo igual: não escreve nada", () => {
    const c = COMBINACOES["simples-node"]!();
    expect(decidirInfra(app, c)).toBe("gerar");
    expect(prepararInfra(app, c).escritos).toEqual(["infra/compose.yaml", "infra/Dockerfile.node", "infra/Dockerfile.node.dockerignore"]);
    expect(readFileSync(compose(), "utf8").split("\n")[0]).toMatch(/^# Gerado pelo LifeOS/);
    expect(prepararInfra(app, c).escritos).toEqual([]);
    const comFila = { ...c, servicos: [{ nome: "fila", tipo: "redis" as const, rota: false }] };
    expect(prepararInfra(app, comFila).escritos).toEqual(["infra/compose.yaml"]);
    expect(Object.keys((parse(readFileSync(compose(), "utf8")) as { services: object }).services)).toEqual(["app", "fila"]);
  });

  it("um compose escrito à mão (sem a marca) fica; com infra: gerada, o LifeOS refaz tudo; infra: manual sem compose não sobe", () => {
    const c = COMBINACOES["simples-node"]!();
    mkdirSync(join(app, "infra"));
    writeFileSync(compose(), "services:\n  app:\n    image: meu\n");
    writeFileSync(join(app, "infra/Dockerfile.node"), "FROM node:22\n");
    expect(decidirInfra(app, c)).toBe("manter");
    expect(prepararInfra(app, c)).toEqual({ decisao: "manter", escritos: [] });
    expect(readFileSync(compose(), "utf8")).toContain("image: meu");
    // o compose gerado com um Dockerfile escrito à mão: o Dockerfile fica
    rmSync(compose());
    expect(prepararInfra(app, c).escritos).toEqual(["infra/compose.yaml", "infra/Dockerfile.node.dockerignore"]);
    expect(readFileSync(join(app, "infra/Dockerfile.node"), "utf8")).toBe("FROM node:22\n");
    // infra: gerada refaz até o Dockerfile escrito à mão
    expect(prepararInfra(app, { ...c, infra: "gerada" }).escritos).toEqual(["infra/Dockerfile.node"]);
    expect(readFileSync(join(app, "infra/Dockerfile.node"), "utf8")).toMatch(/^# Gerado pelo LifeOS/);
    // infra: manual nunca gera
    rmSync(join(app, "infra"), { recursive: true });
    expect(motivoDaInfra(app, { ...c, infra: "manual" })).toMatch(/falta o infra\/compose.yaml \(o contrato diz "infra": "manual"\)/);
    expect(() => prepararInfra(app, { ...c, infra: "manual" })).toThrow(/manual/);
    expect(existsSync(compose())).toBe(false);
  });

  it("um app sem servidor nem tela pronta não tem o que gerar (e diz o porquê)", () => {
    const c = contratoDe({});
    expect(motivoDaInfra(app, c)).toMatch(/falta o infra\/compose.yaml e o LifeOS não consegue gerar: o app não tem servidor nem tela pronta/);
    expect(() => prepararInfra(app, c)).toThrow(/não tem servidor nem tela pronta/);
  });
});

describe("dados-app.ts: o Postgres e o redis do app", () => {
  let raiz: string;
  beforeEach(() => (raiz = mkdtempSync(join(tmpdir(), "lifeos-infra-dados-"))));
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  it("dados.banco postgres: a pasta postgres/ (700) e a senha guardada (600), a mesma nas próximas subidas; redis: a pasta redis/", () => {
    const contrato = { dados: { banco: "postgres" as const, arquivos: false }, servicos: [{ nome: "fila", tipo: "redis" as const, rota: false }] };
    const r = prepararDados({ pastaDeDados: join(raiz, "dados"), slug: "teste", pastaDoApp: join(raiz, "app"), contrato });
    expect(r.env.LIFEOS_PASTA_POSTGRES).toBe(join(raiz, "dados/apps/teste/postgres"));
    expect(statSync(r.env.LIFEOS_PASTA_POSTGRES!).mode & 0o777).toBe(0o700);
    expect(r.env.LIFEOS_PG_SENHA).toMatch(/^[a-f0-9]{48}$/);
    expect(statSync(r.pastas.senhaDoPostgres).mode & 0o777).toBe(0o600);
    expect(r.env.LIFEOS_PASTA_REDIS).toBe(join(raiz, "dados/apps/teste/redis"));
    expect(r.aplicadas).toEqual([]); // as migrações do Postgres ficam com o app
    const de_novo = prepararDados({ pastaDeDados: join(raiz, "dados"), slug: "teste", pastaDoApp: join(raiz, "app"), contrato });
    expect(de_novo.env.LIFEOS_PG_SENHA).toBe(r.env.LIFEOS_PG_SENHA);
    const simples = prepararDados({ pastaDeDados: join(raiz, "dados"), slug: "outro", pastaDoApp: join(raiz, "app"), contrato: { dados: { banco: "sqlite", arquivos: false } } });
    expect(simples.env.LIFEOS_PG_SENHA).toBeUndefined();
    expect(simples.env.LIFEOS_PASTA_REDIS).toBeUndefined();
  });
});

describe("o estado por serviço", () => {
  const c = (x: Partial<ContainerDoApp>): ContainerDoApp => ({ servico: "app", estado: "running", saude: "", codigoDeSaida: 0, porta: 9591, ...x });

  it("estadoDosContainers: um estado por serviço; o geral é o do principal", () => {
    const e = estadoDosContainers([c({}), c({ servico: "worker", porta: null, estado: "exited", codigoDeSaida: 137 }), c({ servico: "fila", porta: null, saude: "healthy" })], { ligadoPelaPessoa: true });
    expect(e).toMatchObject({ estado: "ligado", porta: 9591, principal: "app" });
    expect(e.servicos).toEqual([
      { nome: "app", estado: "ligado", erro: null, porta: 9591 },
      { nome: "worker", estado: "erro", erro: "O serviço worker parou com erro (código 137). Veja nos logs (menu do app › Logs) o que houve e ligue de novo.", parado: true, porta: null },
      { nome: "fila", estado: "ligado", erro: null, porta: null },
    ]);
    // o worker sem porta não é erro (só o principal precisa publicar)
    expect(estadoDosContainers([c({}), c({ servico: "worker", porta: null })]).servicos[1]).toEqual({ nome: "worker", estado: "ligado", erro: null, porta: null });
    // um serviço com rota traz a porta que publicou (onda 3.2: o portão a usa em /apps/<slug>/<nome>/)
    expect(estadoDosContainers([c({}), c({ servico: "painel", porta: 9592 })]).servicos[1]).toEqual({ nome: "painel", estado: "ligado", erro: null, porta: 9592 });
    expect(estadoDosContainers([c({}), c({ servico: "worker", porta: null, saude: "unhealthy" })]).servicos[1]!.erro).toMatch(/O serviço worker está rodando, mas não responde à verificação de saúde/);
  });
});

describe("o religar por serviço (Docker falso)", () => {
  let raiz: string;
  let relogio: number;
  let containers: ContainerDoApp[];
  let chamadas: string[];
  let eventos: EventoGlobal[];
  let ouvinte: ((e: EventoDoDocker) => void) | null;

  const docker = (): Docker =>
    ({
      conferir: async () => ({ ok: true, versao: "29.9.1", mensagem: null, como: null }),
      subir: async (projeto: string, _arq: string, env: Record<string, string>) => {
        chamadas.push(`subir ${projeto}`);
        containers = ["app", "worker", "fila"].map((s) => ({ servico: s, estado: "running", saude: "", codigoDeSaida: 0, porta: s === "app" ? Number(env.LIFEOS_PORTA) : null }));
      },
      ligarServico: async (projeto: string, servico: string) => {
        chamadas.push(`start ${projeto} ${servico}`);
        containers = containers.map((x) => (x.servico === servico ? { ...x, estado: "running", codigoDeSaida: 0 } : x));
      },
      parar: async () => {
        containers = containers.map((x) => ({ ...x, estado: "exited", codigoDeSaida: 137, porta: null }));
      },
      estado: async () => containers,
      logs: async () => [],
      eventos: (_p: string, f: (e: EventoDoDocker) => void) => {
        ouvinte = f;
        return () => (ouvinte = null);
      },
    }) as unknown as Docker;

  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), "lifeos-infra-religar-"));
    relogio = 1_000_000;
    containers = [];
    chamadas = [];
    eventos = [];
    ouvinte = null;
    cpSync(join(RAIZ, "modelos/app-guarda-chuva"), join(raiz, "apps/exemplo-worker"), { recursive: true });
  });
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  function criar() {
    const config = lerConfig({
      LIFEOS_PORTA: "9588",
      LIFEOS_PORTA_ARTEFATOS: "9589",
      LIFEOS_CONFIG: join(raiz, "config"),
      LIFEOS_DADOS: join(raiz, "dados"),
      LIFEOS_COFRE: join(raiz, "cofre"),
      LIFEOS_APPS_PASTA: join(raiz, "apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9590-9599",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
    });
    const barramento = criarBarramento();
    barramento.ouvir((e) => eventos.push(e));
    return criarServicoAppsPlugin({ config, eventos: barramento } as unknown as Contexto, { docker: docker(), agora: () => relogio, intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 });
  }
  const worker = (estado: string) => (containers = containers.map((x) => (x.servico === "worker" ? { ...x, estado, codigoDeSaida: estado === "exited" ? 137 : 0 } : x)));

  it("instalar o exemplo com worker gera o infra/ e sobe 3 serviços; o worker morto volta sozinho, só ele, até 3 vezes em 10 min", async () => {
    const s = criar();
    try {
      const a = await s.instalar("exemplo-worker", { esperar: true });
      expect(existsSync(join(raiz, "apps/exemplo-worker/infra/compose.yaml"))).toBe(true);
      expect(existsSync(join(raiz, "dados/apps/exemplo-worker/redis"))).toBe(true);
      expect(a.estado).toBe("ligado");
      expect(a.servicos).toEqual([
        { nome: "app", estado: "ligado", erro: null },
        { nome: "worker", estado: "ligado", erro: null },
        { nome: "fila", estado: "ligado", erro: null },
      ]);
      await s.iniciar();
      for (let i = 1; i <= RELIGAR_MAX; i++) {
        worker("exited");
        ouvinte!({ projeto: "lifeos-teste-exemplo-worker", servico: "worker", acao: "die" });
        await esperar(() => chamadas.filter((x) => x.startsWith("start")).length === i);
        await esperar(async () => (await s.obter("exemplo-worker"))!.servicos[1]!.estado === "ligado");
      }
      expect(chamadas).toEqual(["subir lifeos-teste-exemplo-worker", ...Array(RELIGAR_MAX).fill("start lifeos-teste-exemplo-worker worker")]);
      // a quarta queda na janela: fica no erro, e o app (o principal e a fila) segue ligado
      worker("exited");
      ouvinte!({ projeto: "lifeos-teste-exemplo-worker", servico: "worker", acao: "die" });
      await esperar(async () => (await s.obter("exemplo-worker"))!.servicos[1]!.estado === "erro");
      const depois = (await s.obter("exemplo-worker"))!;
      expect(depois.estado).toBe("ligado");
      expect(depois.servicos.map((x) => x.estado)).toEqual(["ligado", "erro", "ligado"]);
      expect(chamadas.filter((x) => x.startsWith("start"))).toHaveLength(RELIGAR_MAX);
      // o SSE `app` levou a queda e a volta do worker
      const doWorker = () => eventos.filter((e) => e.canal === "app").map((e) => (e.dado as { app: { servicos: Array<{ nome: string; estado: string }> } }).app.servicos[1]!.estado);
      await esperar(() => doWorker().at(-1) === "erro");
      expect(doWorker()).toContain("ligando");
      // passada a janela, volta a religar
      relogio += 11 * 60_000;
      await s.conferirTodos();
      await esperar(() => chamadas.filter((x) => x.startsWith("start")).length === RELIGAR_MAX + 1);
    } finally {
      s.fechar();
    }
  });

  it("desligado pela pessoa, o worker parado não volta", async () => {
    const s = criar();
    try {
      await s.instalar("exemplo-worker", { esperar: true });
      await s.desligar("exemplo-worker");
      await s.conferirTodos();
      expect(chamadas.filter((x) => x.startsWith("start"))).toEqual([]);
      expect((await s.obter("exemplo-worker"))!.servicos.map((x) => x.estado)).toEqual(["desligado", "desligado", "desligado"]);
    } finally {
      s.fechar();
    }
  });
});
