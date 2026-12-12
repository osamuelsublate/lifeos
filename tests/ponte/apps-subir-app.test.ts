import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import { criarDocker, ErroDoDocker, LINHAS_DA_SAIDA, linhasDaSaida, type OpcoesDaChamada, type SaidaDoDocker } from "../../ponte/src/apps/docker.ts";
import type { ExecucaoEmCurso, Origem } from "../../ponte/src/contrato/execucao.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, FERRAMENTAS_DO_LIFEOS, LINHAS_DA_SUBIDA_NA_RESPOSTA } from "../../ponte/src/motor/claude/ferramentas.ts";
import { classificar } from "../../ponte/src/motor/claude/nomes.ts";
import { decidirNaExecucao } from "../../ponte/src/motor/claude/trava.ts";

/**
 * Onda 4.3 (docs/reestruturacao/plan/fase4_criar-app-pelo-chat.md): `/subir-app`. `app_subir` confere o contrato,
 * avalia (simples ou guarda-chuva), gera o `infra/` (`prepararInfra`), sobe e espera a saúde; `app_logs` lê o log por
 * serviço e a saída do `docker compose` da última subida que falhou (o erro do build). O Docker é falso (o executor do
 * `criarDocker` trocado); a pasta dos apps e a de dados são temporárias (nunca `~/lifeos`, `~/lifeos-apps` nem
 * `~/.local/share/lifeos`). Portas 9530–9541.
 */

const RAIZ = resolve(import.meta.dirname, "..", "..");
const SKILL = join(RAIZ, "cofre-modelo", ".claude", "skills", "subir-app", "SKILL.md");
const CONSTRUIR = join(RAIZ, "cofre-modelo", ".claude", "skills", "construir-app", "SKILL.md");

let tmp: string;
let cofre: string;
let apps: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-subir-app-"));
  cofre = join(tmp, "cofre");
  apps = join(tmp, "apps");
  mkdirSync(cofre, { recursive: true });
  mkdirSync(apps, { recursive: true });
  vi.stubEnv("LIFEOS_APPS_PASTA", apps);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

function execucao(origem: Origem, extra: Partial<ExecucaoEmCurso> = {}): ExecucaoEmCurso {
  return {
    execucao: { id: "x43", titulo: "/subir-app plantas", fluxo: "/subir-app", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/subir-app plantas", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
    ...extra,
  };
}

const BUILD_QUEBRADO = [
  "#5 [app 3/5] RUN pip install --no-cache-dir uv",
  "#7 [app 5/5] RUN uv sync --no-dev",
  "#7 0.412 error: Failed to parse `pyproject.toml`",
  "#7 0.412   Caused by: TOML parse error at line 3, column 1: expected `=`",
  "failed to solve: process \"/bin/sh -c uv sync --no-dev\" did not complete successfully: exit code: 2",
].join("\n");

/**
 * Um Docker falso no nível do binário (o `criarDocker` de verdade, com o executor trocado): `compose up` falha com a
 * saída de um build quebrado enquanto `quebrado` for verdade; depois, os serviços do compose ficam "running".
 */
function dockerFalso() {
  const estado = { quebrado: true, no_ar: new Map<string, Array<Record<string, unknown>>>() };
  const chamadas: string[][] = [];
  const executar = async (args: string[], o: OpcoesDaChamada = {}): Promise<SaidaDoDocker> => {
    chamadas.push(args);
    if (args[0] === "version") return { codigo: 0, saida: "29.9.1\n", erro: "" };
    const projeto = args[2]!;
    const acao = args.includes("up") ? "up" : args.includes("build") ? "build" : args.includes("ps") ? "ps" : args.includes("logs") ? "logs" : args[3];
    if (acao === "build" || acao === "up") {
      if (estado.quebrado) return { codigo: 1, saida: "", erro: `#1 [internal] load build definition from Dockerfile.python\n${BUILD_QUEBRADO}\n` };
      if (acao === "up") {
        const compose = parseYaml(readFileSync(args[args.indexOf("-f") + 1]!, "utf8")) as { services: Record<string, unknown> };
        estado.no_ar.set(
          projeto,
          Object.keys(compose.services).map((s) => ({ Service: s, State: "running", Health: "healthy", ExitCode: 0, Publishers: s === "app" ? [{ URL: "127.0.0.1", TargetPort: 8080, PublishedPort: Number(o.env?.LIFEOS_PORTA), Protocol: "tcp" }] : [] })),
        );
      }
      return { codigo: 0, saida: "", erro: "" };
    }
    if (acao === "ps") return { codigo: 0, saida: (estado.no_ar.get(projeto) ?? []).map((x) => JSON.stringify(x)).join("\n"), erro: "" };
    if (acao === "logs") {
      const servico = args.length > 8 ? args[8] : undefined;
      if (servico && !(estado.no_ar.get(projeto) ?? []).some((x) => x.Service === servico)) return { codigo: 1, saida: "", erro: `no such service: ${servico}` };
      const linhas = estado.no_ar.has(projeto) ? [`app-1  | INFO: Uvicorn running on http://0.0.0.0:8080`, `worker-1  | worker pronto (ffmpeg 7.1)`].filter((l) => !servico || l.startsWith(`${servico}-1`)) : [];
      return { codigo: 0, saida: linhas.join("\n"), erro: "" };
    }
    return { codigo: 0, saida: "", erro: "" };
  };
  const docker = criarDocker({ executar, ouvir: () => () => {} });
  return { docker, estado, chamadas };
}

function servicoDePlugins(docker: ReturnType<typeof criarDocker>) {
  const config = { pastaDosApps: apps, pastaDeDados: join(tmp, "dados"), faixaDosContainers: [9530, 9539] as [number, number], portaArtefatos: 9541, prefixoDosProjetos: "lifeos-", pastaDosModelos: join(RAIZ, "modelos") };
  return criarServicoAppsPlugin({ config, eventos: { mudou: () => {}, emitir: () => {} } } as never, { docker, intervaloDeVigiaMs: 50 });
}

function ferramentas(servicos: Map<string, unknown> = new Map()) {
  const lista = criarFerramentas({
    ctx: { servicos, eventos: { mudou: () => {} } },
    ex: execucao("voce"),
    raiz: cofre,
    emitir: () => {},
    licencas: new Licencas(),
    exec: vi.fn(async () => ({ stdout: "", stderr: "" })),
    pastaDosApps: apps,
    origemDosArtefatos: "http://127.0.0.1:9541",
  });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  return (nome: string, args: Record<string, unknown>) => f[nome]!.handler(args as never, {}) as Promise<{ content: Array<{ type: string; text?: string }>; isError?: boolean }>;
}
const texto = (r: { content: Array<{ text?: string }> }) => r.content.map((c) => c.text ?? "").join("");

/** Um app Python (FastAPI) com worker de vídeo (ffmpeg) e fila: o formato do Criativos, sem `infra/`. */
function appGuardaChuva(slug = "videos") {
  const pasta = join(apps, slug);
  mkdirSync(join(pasta, "servidor"), { recursive: true });
  writeFileSync(
    join(pasta, "lifeos-app.json"),
    JSON.stringify({
      contrato: 1,
      slug,
      nome: "Vídeos",
      servidor: { runtime: "python", entrada: "servidor/main.py", ferramentas: ["ffmpeg"] },
      dados: { banco: "sqlite", arquivos: true },
      servicos: [
        { nome: "worker", tipo: "worker", entrada: "servidor/worker.py", ferramentas: ["ffmpeg"], descricao: "renderiza os vídeos" },
        { nome: "fila", tipo: "redis" },
      ],
    }),
  );
  writeFileSync(join(pasta, "pyproject.toml"), "[project]\nname = \"videos\"\nversion = \"0.1.0\"\ndependencies = [\"fastapi\", \"uvicorn\"]\n");
  writeFileSync(join(pasta, "servidor", "main.py"), "from fastapi import FastAPI\napp = FastAPI()\n");
  writeFileSync(join(pasta, "servidor", "worker.py"), "print('worker pronto')\n");
  return pasta;
}

/** Um app simples, só com o servidor Node e SQLite, sem `infra/`. */
function appSimples(slug = "plantas") {
  const pasta = join(apps, slug);
  mkdirSync(join(pasta, "servidor"), { recursive: true });
  writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug, nome: "Plantas", servidor: { runtime: "node" }, dados: { banco: "sqlite" } }));
  writeFileSync(join(pasta, "servidor", "index.mjs"), "import { createServer } from 'node:http';\ncreateServer((q, r) => r.end('oi')).listen(process.env.PORT);\n");
  return pasta;
}

describe("as ferramentas e as regras de aprovação", () => {
  it("app_subir, app_logs e o apelido app_instalar estão no servidor lifeos, com nome na tela", () => {
    for (const n of ["app_subir", "app_logs", "app_instalar"]) expect(FERRAMENTAS_DO_LIFEOS).toContain(n);
    expect(classificar("mcp__lifeos__app_subir", {}).nome).toBe("Subir o app");
    expect(classificar("mcp__lifeos__app_logs", {}).nome).toBe("Ler os logs do app");
  });

  it("app_subir (e app_instalar): livre num pedido seu; espera numa sugestão, rotina, tarefa ou depois de ler um conector", () => {
    for (const f of ["mcp__lifeos__app_subir", "mcp__lifeos__app_instalar"]) {
      expect(decidirNaExecucao(execucao("voce"), f, { slug: "plantas" }, cofre).veredito, f).toBe("liberar");
      for (const o of ["sugestao", "rotina", "tarefa"] as const) expect(decidirNaExecucao(execucao(o), f, { slug: "plantas" }, cofre).veredito, `${f} ${o}`).toBe("esperar");
      expect(decidirNaExecucao(execucao("voce", { leuDeConector: true }), f, { slug: "plantas" }, cofre).veredito, f).toBe("esperar");
    }
  });

  it("app_logs só lê: livre sempre, até numa rotina e depois de ler um conector", () => {
    for (const o of ["voce", "sugestao", "rotina", "tarefa"] as const) expect(decidirNaExecucao(execucao(o), "mcp__lifeos__app_logs", { slug: "plantas" }, cofre).veredito, o).toBe("liberar");
    expect(decidirNaExecucao(execucao("rotina", { leuDeConector: true }), "mcp__lifeos__app_logs", { slug: "plantas" }, cofre).veredito).toBe("liberar");
  });

  it("sem o serviço apps-plugin, as duas dizem isso", async () => {
    const chamar = ferramentas();
    expect(texto(await chamar("app_subir", { slug: "plantas" }))).toContain('O serviço "apps-plugin"');
    expect(texto(await chamar("app_logs", { slug: "plantas" }))).toContain('O serviço "apps-plugin"');
  });
});

describe("o erro do docker guarda a saída inteira", () => {
  it("ErroDoDocker: a mensagem é o resumo (4 linhas); a saída, as últimas linhas de stdout e stderr", () => {
    const e = new ErroDoDocker({ codigo: 1, saida: "passo 1\n", erro: `${BUILD_QUEBRADO}\n` });
    expect(e.message.split(" · ")).toHaveLength(4);
    expect(e.saida[0]).toBe("passo 1");
    expect(e.saida).toContain("#7 0.412 error: Failed to parse `pyproject.toml`");
    const longa = Array.from({ length: LINHAS_DA_SAIDA + 50 }, (_, i) => `linha ${i}`).join("\n");
    expect(linhasDaSaida({ codigo: 1, saida: longa, erro: "" })).toHaveLength(LINHAS_DA_SAIDA);
  });
});

describe("app_subir com o docker falso", () => {
  it("apenas_infra: avalia o guarda-chuva (worker com ffmpeg e fila), gera o infra/ e não sobe", async () => {
    const pasta = appGuardaChuva();
    const { docker, chamadas } = dockerFalso();
    const plugins = servicoDePlugins(docker);
    try {
      const r = await ferramentas(new Map([["apps-plugin", plugins]]))("app_subir", { slug: "videos", apenas_infra: true });
      expect(r.isError, texto(r)).toBeUndefined();
      const t = texto(r);
      expect(t).toContain("Vídeos: não subiu (apenas_infra)");
      expect(t).toContain("guarda-chuva, 3 serviços: app (o servidor do app, python, com ffmpeg); worker (renderiza os vídeos, python, com ffmpeg); fila (redis)");
      expect(t).toContain("banco sqlite, com pasta de arquivos");
      expect(t).toMatch(/gerado pelo LifeOS a partir do contrato \(escreveu infra\/compose\.yaml, infra\/Dockerfile\.python/);
      expect(existsSync(join(pasta, "infra", "compose.yaml"))).toBe(true);
      expect(Object.keys((parseYaml(readFileSync(join(pasta, "infra", "compose.yaml"), "utf8")) as { services: object }).services)).toEqual(["app", "worker", "fila"]);
      expect(chamadas.filter((c) => c[0] === "compose")).toEqual([]);
      // de novo: nada muda
      expect(texto(await ferramentas(new Map([["apps-plugin", plugins]]))("app_subir", { slug: "videos", apenas_infra: true }))).toContain("já em dia com o contrato (nada mudou)");
    } finally {
      plugins.fechar();
    }
  });

  it("um app simples sobe, com a avaliação, o endereço e o log", async () => {
    appSimples();
    const f = dockerFalso();
    f.estado.quebrado = false;
    const plugins = servicoDePlugins(f.docker);
    try {
      const r = await ferramentas(new Map([["apps-plugin", plugins]]))("app_subir", { slug: "plantas" });
      expect(r.isError, texto(r)).toBeUndefined();
      const t = texto(r);
      expect(t).toContain("Plantas: ligado. Endereço: http://127.0.0.1:9541/apps/plantas/");
      expect(t).toContain("Avaliação: simples, um serviço: app (o servidor do app, node); banco sqlite.");
      expect(t).toContain("Uvicorn running");
      expect(t).toContain("mcp__lifeos__app_ver");
      expect(f.chamadas.some((c) => c.includes("up") && c.includes("lifeos-plantas"))).toBe(true);
    } finally {
      plugins.fechar();
    }
  });

  it("um contrato que não vale, ou um app que não existe: o motivo, sem chamar o docker", async () => {
    const pasta = appSimples();
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug: "plantas", nome: "Plantas", servidor: { runtime: "node" }, porta: 3000 }));
    const { docker, chamadas } = dockerFalso();
    const plugins = servicoDePlugins(docker);
    try {
      const chamar = ferramentas(new Map([["apps-plugin", plugins]]));
      const r = await chamar("app_subir", { slug: "plantas" });
      expect(r.isError).toBe(true);
      expect(texto(r)).toContain("O lifeos-app.json de plantas não vale:\n- porta: a porta é escolhida pelo LifeOS");
      const r2 = await chamar("app_subir", { slug: "nada" });
      expect(r2.isError).toBe(true);
      expect(texto(r2)).toContain("Nenhum app em");
      expect(chamadas.filter((c) => c[0] === "compose")).toEqual([]);
    } finally {
      plugins.fechar();
    }
  });

  it("o erro do build chega ao Claude pela resposta do app_subir e pelo app_logs; corrigido, sobe e a saída some", async () => {
    appGuardaChuva();
    const f = dockerFalso();
    const plugins = servicoDePlugins(f.docker);
    const chamar = ferramentas(new Map([["apps-plugin", plugins]]));
    try {
      // 1. sobe com o build quebrado: a resposta traz o resumo e a saída do docker compose
      const r = await chamar("app_subir", { slug: "videos" });
      expect(r.isError).toBe(true);
      const t = texto(r);
      expect(t).toMatch(/^Vídeos: erro \(Não deu para subir o app: .*failed to solve/);
      expect(t).toContain("Avaliação: guarda-chuva");
      expect(t).toContain("A saída do docker compose (o erro do build ou da subida)");
      expect(t).toContain("#7 0.412 error: Failed to parse `pyproject.toml`");
      expect(t).toContain("TOML parse error at line 3");
      expect(t).toContain("mcp__lifeos__app_logs");

      // 2. app_logs: sem container, a saída da subida que falhou
      const l = await chamar("app_logs", { slug: "videos" });
      expect(l.isError, texto(l)).toBeUndefined();
      expect(texto(l)).toContain("O app ainda não tem container");
      expect(texto(l)).toContain("A última subida falhou. A saída do docker compose (build e up)");
      expect(texto(l)).toContain("Failed to parse `pyproject.toml`");
      // com poucas linhas, só o fim
      expect(texto(await chamar("app_logs", { slug: "videos", linhas: 1 }))).toContain("últimas 1 linhas:\nfailed to solve");

      // 3. corrigido (o Claude arruma o pyproject.toml): sobe, com os três serviços no ar
      f.estado.quebrado = false;
      const ok = await chamar("app_subir", { slug: "videos", reconstruir: true });
      expect(ok.isError, texto(ok)).toBeUndefined();
      expect(texto(ok)).toContain("Vídeos: ligado. Endereço: http://127.0.0.1:9541/apps/videos/");
      expect(texto(ok)).toContain("Serviços: app ligado; worker ligado; fila ligado.");
      expect(texto(ok)).not.toContain("A saída do docker compose");
      expect(f.chamadas.some((c) => c.includes("build") && c.includes("--no-cache"))).toBe(true);

      // 4. app_logs por serviço; a saída da subida antiga não aparece mais
      const lw = await chamar("app_logs", { slug: "videos", servico: "worker" });
      expect(texto(lw)).toContain("Serviços do app: app, fila, worker.");
      expect(texto(lw)).toContain("Log de worker (últimas 1 linhas):\nworker-1  | worker pronto (ffmpeg 7.1)");
      expect(texto(lw)).not.toContain("Uvicorn");
      expect(texto(await chamar("app_logs", { slug: "videos" }))).not.toContain("A última subida falhou");
      // um serviço que não existe: o erro e a lista
      const lx = await chamar("app_logs", { slug: "videos", servico: "nada" });
      expect(lx.isError).toBe(true);
      expect(texto(lx)).toContain("Serviços do app: app, fila, worker.");
    } finally {
      plugins.fechar();
    }
  });

  it("o apelido app_instalar faz o mesmo que app_subir", async () => {
    appSimples();
    const f = dockerFalso();
    const plugins = servicoDePlugins(f.docker);
    try {
      const r = await ferramentas(new Map([["apps-plugin", plugins]]))("app_instalar", { slug: "plantas" });
      expect(r.isError).toBe(true);
      expect(texto(r)).toContain("Failed to parse `pyproject.toml`");
    } finally {
      plugins.fechar();
    }
  });

  it("o resumo do build na resposta tem um teto; o resto fica no app_logs", () => {
    expect(LINHAS_DA_SUBIDA_NA_RESPOSTA).toBeLessThan(LINHAS_DA_SAIDA);
  });
});

describe("as skills", () => {
  const corpo = readFileSync(SKILL, "utf8");
  const passos = corpo.split(/^## Passos$/m)[1]!.split(/^## /m)[0]!;

  it("a /subir-app segue: avaliar → simples ou guarda-chuva → infra pelo app_subir → subir → conferir (print e logs) → corrigir até 3 rodadas → entregar", () => {
    const ordem = ["Avalie o app", "simples ou guarda-chuva", "apenas_infra: true", "**Suba**", "mcp__lifeos__app_logs", "mcp__lifeos__app_ver", "no máximo 3 rodadas", "mcp__lifeos__entregar"].map((t) => passos.indexOf(t));
    expect(ordem.every((i) => i >= 0), String(ordem)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(passos).toContain('"ferramentas": ["ffmpeg"]');
    expect(passos).toContain('dados.banco: "postgres"');
  });

  it("cobre o projeto que já existe: copia sem mexer no original e adapta às variáveis do LifeOS", () => {
    const projeto = corpo.split(/^## Projeto que já existe$/m)[1]!.split(/^## /m)[0]!;
    for (const t of ["rsync -a", "--exclude '.env*'", "git -C <pasta do app> init", "O original nunca muda", "LIFEOS_BASE", "LIFEOS_DB", "LIFEOS_ARQUIVOS", "PORT", "REDIS_URL", "segredos", "127.0.0.1"]) expect(projeto, t).toContain(t);
    expect(projeto).toMatch(/Nunca `mv`, nunca\s+`rm` na origem/);
  });

  it("a /construir-app termina a onda chamando a /subir-app (e não mais a app_instalar)", () => {
    const c = readFileSync(CONSTRUIR, "utf8");
    expect(c).toContain("seguindo o `/subir-app`");
    expect(c).toContain("mcp__lifeos__app_subir");
    expect(c).not.toContain("app_instalar");
  });
});
