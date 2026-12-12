import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import type { ContainerDoApp, Docker } from "../../ponte/src/apps/docker.ts";
import { criarAppNovo, emPlanejamento, lerEmPlanejamento, lerPlano, ondaDoPlano } from "../../ponte/src/apps/novo-app.ts";
import { urlDoPortao } from "../../ponte/src/apps/ver.ts";
import type { ExecucaoEmCurso, Origem } from "../../ponte/src/contrato/execucao.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, FERRAMENTAS_DO_LIFEOS } from "../../ponte/src/motor/claude/ferramentas.ts";
import { decidirNaExecucao } from "../../ponte/src/motor/claude/trava.ts";

/**
 * Onda 4.2 (docs/reestruturacao/plan/fase4_criar-app-pelo-chat.md): `/construir-app`. `app_ver` tira o print de um app
 * plugin pelo portão (`http://127.0.0.1:<portaArtefatos>/apps/<slug>/<caminho>`); `app_instalar` sobe um app da pasta
 * dos apps; o plano diz a onda ativa; e um roteiro com o motor falso (sem modelo) segue a skill: ler o plano →
 * construir → subir → print → atualizar o plano. O Docker e o navegador são falsos; a pasta dos apps é temporária
 * (nunca `~/lifeos`, `~/lifeos-apps` nem `~/.local/share/lifeos`). Portas 9460–9479.
 */

const RAIZ = resolve(import.meta.dirname, "..", "..");
const MODELOS = join(RAIZ, "modelos");
const SKILL = join(RAIZ, "cofre-modelo", ".claude", "skills", "construir-app", "SKILL.md");
const ORIGEM = "http://127.0.0.1:9472";

let tmp: string;
let cofre: string;
let apps: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-construir-app-"));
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
    execucao: { id: "x42", titulo: "/construir-app plantas", fluxo: "/construir-app", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/construir-app plantas", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
    ...extra,
  };
}

/** Um playwright falso: guarda as URLs abertas e devolve um PNG de mentira. */
function navegadorFalso() {
  const urls: string[] = [];
  const carregar = async () => ({
    chromium: {
      launch: async () => ({
        newPage: async () => ({
          on: () => {},
          goto: async (url: string) => {
            urls.push(url);
            return { status: () => 200 };
          },
          waitForTimeout: async () => {},
          evaluate: async () => 900,
          setViewportSize: async () => {},
          screenshot: async () => Buffer.from("png"),
        }),
        close: async () => {},
      }),
    },
  });
  return { urls, carregar };
}

/** Um Docker falso, em memória: `subir` deixa o app "running" na porta que o LifeOS escolheu. */
function dockerFalso() {
  const no_ar = new Map<string, ContainerDoApp[]>();
  const chamadas: string[] = [];
  const subir = async (projeto: string, arquivo: string, env: Record<string, string>) => {
    chamadas.push(`subir ${projeto} ${arquivo.slice(apps.length)}`);
    no_ar.set(projeto, [{ servico: "app", estado: "running", saude: "healthy", codigoDeSaida: null, porta: Number(env.LIFEOS_PORTA) }]);
  };
  const docker = {
    conferir: async () => ({ ok: true, versao: "29.9.1", mensagem: null, como: null }),
    // a conferência do compose escrito à mão (onda 8.2): o do modelo não pede nada perigoso
    configuracao: async (projeto: string) => ({ name: projeto, services: {} }),
    subir,
    reconstruir: async (p: string, a: string, e: Record<string, string>) => {
      chamadas.push("reconstruir");
      await subir(p, a, e);
    },
    parar: async (p: string) => void no_ar.delete(p),
    apagar: async () => {},
    estado: async (p: string) => no_ar.get(p) ?? [],
    logs: async () => ["servidor no ar em /apps/plantas/"],
  } as unknown as Docker;
  return { docker, chamadas };
}

function servicoDePlugins(docker: Docker) {
  const config = { pastaDosApps: apps, pastaDeDados: join(tmp, "dados"), faixaDosContainers: [9460, 9469] as [number, number], portaArtefatos: 9472, prefixoDosProjetos: "lifeos-teste-", pastaDosModelos: MODELOS };
  return criarServicoAppsPlugin({ config, eventos: { mudou: () => {}, emitir: () => {} } } as never, { docker, intervaloDeVigiaMs: 50 });
}

function ferramentas(o: { servicos?: Map<string, unknown>; navegador?: () => Promise<unknown>; origem?: string | null; ex?: ExecucaoEmCurso } = {}) {
  const lista = criarFerramentas({
    ctx: { servicos: o.servicos ?? new Map(), eventos: { mudou: () => {} } },
    ex: o.ex ?? execucao("voce"),
    raiz: cofre,
    emitir: () => {},
    licencas: new Licencas(),
    exec: vi.fn(async () => ({ stdout: "", stderr: "" })),
    pastaDosApps: apps,
    ...(o.origem === null ? {} : { origemDosArtefatos: o.origem ?? ORIGEM }),
    ...(o.navegador ? { navegador: o.navegador } : {}),
  });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  return (nome: string, args: Record<string, unknown>) => f[nome]!.handler(args as never, {}) as Promise<{ content: Array<{ type: string; text?: string }>; isError?: boolean }>;
}
const texto = (r: { content: Array<{ text?: string }> }) => r.content.map((c) => c.text ?? "").join("");
const git = (pasta: string, ...args: string[]) => execFileSync("git", ["-C", pasta, ...args], { encoding: "utf8" }).trim();

const INDICE = (ativa: string, ultima: string, fase1 = "pendente") =>
  `# Plano de construção: Plantas\n\n## Onde estamos\nFase ativa: 1\nOnda ativa: ${ativa}\nÚltima onda concluída: ${ultima}\nAtualizado em: 12/12/2026\n\n## Fases\n| Fase | Nome | O que a pessoa consegue fazer ao final | Status | Ondas |\n|---|---|---|---|---|\n| 1 | Esqueleto | Ver as plantas cadastradas | ${fase1} | 1.1, 1.2 |\n`;
const FASE1 = `# Fase 1: Esqueleto\n\n## Onda 1.1: A lista de plantas\nStatus: pendente\nObjetivo: ver e cadastrar plantas.\nDepende de: nenhuma\nTeste da pessoa:\n1. Abra em Apps › Plantas\n\n## Onda 1.2: As regas\nStatus: pendente\nDepende de: 1.1\n`;

/** Um app com o plano pronto (a entrevista acabou): `spec/` e `plan/`, ainda sem código. */
async function appComPlano() {
  const { pasta } = await criarAppNovo({ pastaDosApps: apps, nome: "Plantas", descricao: "Controla as regas." });
  mkdirSync(join(pasta, "plan"));
  writeFileSync(join(pasta, "plan", "indice.md"), INDICE("1.1", "nenhuma"));
  writeFileSync(join(pasta, "plan", "fase1_esqueleto.md"), FASE1);
  for (const a of ["visao", "usuarios", "telas", "visual", "dados", "arquitetura"]) writeFileSync(join(pasta, "spec", `${a}.md`), `# ${a}\n`);
  git(pasta, "add", "-A");
  git(pasta, "-c", "user.name=LifeOS", "-c", "user.email=lifeos@127.0.0.1", "commit", "-q", "-m", "Planejamento");
  return pasta;
}

describe("o plano diz a onda ativa", () => {
  it("lê o \"Onde estamos\" (também em negrito) e trata \"nenhuma\" como nada", () => {
    expect(ondaDoPlano(INDICE("1.1", "nenhuma"))).toEqual({ fase: "1", onda: "1.1", ultima: null });
    expect(ondaDoPlano("## Onde estamos\n- **Fase ativa:** 2\n- **Onda ativa:** `2.3`\n- **Última onda concluída:** 2.2\n")).toEqual({ fase: "2", onda: "2.3", ultima: "2.2" });
    expect(ondaDoPlano("Onda ativa: nenhuma\nÚltima onda concluída: 4.2")).toEqual({ fase: null, onda: null, ultima: "4.2" });
    expect(ondaDoPlano("sem nada")).toEqual({ fase: null, onda: null, ultima: null });
  });

  it("o app em planejamento leva a onda ativa; o plano vale também para o app em construção (com infra/)", async () => {
    const pasta = await appComPlano();
    expect((await lerEmPlanejamento(apps, "plantas"))?.planejamento).toEqual({ etapa: 7, plano: true, onda: "1.1" });
    expect(await lerPlano(apps, "plantas")).toMatchObject({ slug: "plantas", nome: "Plantas", onda: "1.1", ultima: null, construcao: false });
    mkdirSync(join(pasta, "infra"));
    expect(await lerEmPlanejamento(apps, "plantas")).toBeNull();
    expect(await lerPlano(apps, "plantas")).toMatchObject({ onda: "1.1", construcao: true, indice: INDICE("1.1", "nenhuma") });
    // um app pronto sem plano (o de exemplo) e um slug que não existe: 404
    cpSync(join(MODELOS, "app-exemplo"), join(apps, "exemplo"), { recursive: true });
    await expect(lerPlano(apps, "exemplo")).rejects.toMatchObject({ status: 404 });
    await expect(lerPlano(apps, "nada")).rejects.toMatchObject({ status: 404 });
  });
});

describe("app_ver de um app plugin, pelo portão", () => {
  it("monta a URL do portão com o caminho", () => {
    expect(urlDoPortao(ORIGEM, "plantas")).toBe("http://127.0.0.1:9472/apps/plantas/");
    expect(urlDoPortao(`${ORIGEM}/`, "plantas", "/regas?dia=1")).toBe("http://127.0.0.1:9472/apps/plantas/regas?dia=1");
  });

  it("tira o print do app no ar em /apps/<slug>/<caminho>, como a pessoa vê", async () => {
    const nav = navegadorFalso();
    const obter = vi.fn(async () => ({ nome: "Plantas", estado: "ligado", erro: null }));
    const chamar = ferramentas({ servicos: new Map([["apps-plugin", { obter }]]), navegador: nav.carregar });
    const r = await chamar("app_ver", { slug: "plantas", tela: "plugin", caminho: "/regas" });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(nav.urls).toEqual(["http://127.0.0.1:9472/apps/plantas/regas"]);
    expect(r.content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
    expect(texto(r)).toContain("Plantas no ar: http://127.0.0.1:9472/apps/plantas/regas (HTTP 200)");
    // sem caminho: a raiz do app
    await chamar("app_ver", { slug: "plantas", tela: "plugin" });
    expect(nav.urls[1]).toBe("http://127.0.0.1:9472/apps/plantas/");
  });

  it("o app fora do ar, ou que não é plugin, não abre o navegador e diz o que fazer", async () => {
    const nav = navegadorFalso();
    const servicos = new Map<string, unknown>([["apps-plugin", { obter: async (s: string) => (s === "plantas" ? { nome: "Plantas", estado: "erro", erro: "O app parou com o código 1. Veja os logs." } : null) }]]);
    const chamar = ferramentas({ servicos, navegador: nav.carregar });
    const r = await chamar("app_ver", { slug: "plantas", tela: "plugin" });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("não está no ar (erro: O app parou com o código 1");
    expect(texto(r)).toContain("mcp__lifeos__app_subir");
    const r2 = await chamar("app_ver", { slug: "outro", tela: "plugin" });
    expect(r2.isError).toBe(true);
    expect(texto(r2)).toContain("não é um app plugin");
    expect(nav.urls).toEqual([]);
    const semOrigem = await ferramentas({ origem: null, navegador: nav.carregar })("app_ver", { slug: "plantas", tela: "plugin" });
    expect(semOrigem.isError).toBe(true);
    expect(texto(semOrigem)).toContain("não está disponível");
  });
});

describe("app_instalar", () => {
  it("está no servidor lifeos; livre num pedido seu, espera numa sugestão, rotina, tarefa ou depois de ler um conector", () => {
    expect(FERRAMENTAS_DO_LIFEOS).toContain("app_instalar");
    expect(decidirNaExecucao(execucao("voce"), "mcp__lifeos__app_instalar", { slug: "plantas" }, cofre).veredito).toBe("liberar");
    for (const o of ["sugestao", "rotina", "tarefa"] as const) expect(decidirNaExecucao(execucao(o), "mcp__lifeos__app_instalar", { slug: "plantas" }, cofre).veredito, o).toBe("esperar");
    expect(decidirNaExecucao(execucao("voce", { leuDeConector: true }), "mcp__lifeos__app_instalar", { slug: "plantas" }, cofre).veredito).toBe("esperar");
  });

  it("recusa o app ainda sem infra/ (em planejamento) e diz o que falta", async () => {
    await appComPlano();
    const { docker } = dockerFalso();
    const plugins = servicoDePlugins(docker);
    try {
      const r = await ferramentas({ servicos: new Map([["apps-plugin", plugins]]) })("app_instalar", { slug: "plantas" });
      expect(r.isError).toBe(true);
      expect(texto(r)).toContain("infra/compose.yaml");
    } finally {
      plugins.fechar();
    }
  });

  it("um app que não sobe devolve o erro e as últimas linhas do log", async () => {
    cpSync(join(MODELOS, "app-exemplo"), join(apps, "plantas"), { recursive: true });
    const c = JSON.parse(readFileSync(join(apps, "plantas", "lifeos-app.json"), "utf8"));
    writeFileSync(join(apps, "plantas", "lifeos-app.json"), JSON.stringify({ ...c, slug: "plantas", nome: "Plantas" }));
    const ligar = vi.fn(async () => ({ nome: "Plantas", estado: "erro", erro: "O app parou com o código 1. Veja os logs.", url: `${ORIGEM}/apps/plantas/` }));
    const logs = vi.fn(async () => ({ linhas: ["Error: Cannot find module 'express'"] }));
    const r = await ferramentas({ servicos: new Map([["apps-plugin", { ligar, logs, obter: vi.fn() }]]) })("app_instalar", { slug: "plantas" });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("Plantas: erro (O app parou com o código 1. Veja os logs.)");
    expect(texto(r)).toContain("Error: Cannot find module 'express'");
    expect(logs).toHaveBeenCalledWith("plantas", 40);
    expect(texto(await ferramentas()("app_instalar", { slug: "plantas" }))).toContain('O serviço "apps-plugin"');
  });
});

describe("o roteiro da /construir-app (motor falso, sem modelo)", () => {
  it("a skill manda, nesta ordem: ler o plano → construir do modelo → subir → print → atualizar o plano → commit → entregar", () => {
    const corpo = readFileSync(SKILL, "utf8");
    const passos = corpo.split(/^## Passos$/m)[1]!.split(/^## /m)[0]!;
    const ordem = ["Leia o plano", "modelos/app-react/", "/subir-app", "mcp__lifeos__app_subir", "mcp__lifeos__app_ver", "Atualize o plano", "Commit no git do app", "mcp__lifeos__entregar"].map((t) => passos.indexOf(t));
    expect(ordem.every((i) => i >= 0), String(ordem)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(passos).toContain("modelos/app-exemplo/");
    expect(passos).toContain("tela: plugin");
    expect(passos).toMatch(/Não comece a próxima onda/);
  });

  it("num pedido seu, constrói a onda 1.1 a partir do modelo, sobe, tira o print e marca a onda no plano", async () => {
    const pasta = await appComPlano();
    const { docker, chamadas } = dockerFalso();
    const plugins = servicoDePlugins(docker);
    const nav = navegadorFalso();
    const chamar = ferramentas({ servicos: new Map([["apps-plugin", plugins]]), navegador: nav.carregar });
    const ex = execucao("voce");
    const seq: string[] = [];
    /** Cada passo passa pela trava da ponte antes (como o gancho PreToolUse): num pedido seu, nada espera. */
    const passo = (nome: string, ferramenta: string, entrada: Record<string, unknown>) => {
      expect(decidirNaExecucao(ex, ferramenta, entrada, cofre).veredito, `${nome}: ${ferramenta}`).toBe("liberar");
      seq.push(nome);
    };
    try {
      // 1. ler o plano: a onda ativa e a seção dela
      passo("ler plano", "Read", { file_path: join(pasta, "plan", "indice.md") });
      const onda = ondaDoPlano(readFileSync(join(pasta, "plan", "indice.md"), "utf8")).onda;
      expect(onda).toBe("1.1");
      expect(readFileSync(join(pasta, "plan", "fase1_esqueleto.md"), "utf8")).toContain(`## Onda ${onda}:`);

      // 2. construir: sem modelos/app-react/ ainda (onda 2.3), parte do app-exemplo; o contrato do app mantém slug e nome
      passo("construir", "Bash", { command: `cp -rn "$LIFEOS_MODELOS/app-exemplo/." ${pasta}/` });
      const modelo = existsSync(join(MODELOS, "app-react")) ? "app-react" : "app-exemplo";
      cpSync(join(MODELOS, modelo), pasta, { recursive: true, force: false, filter: (s) => !/lifeos-app\.json$|README\.md$/.test(s) });
      const doModelo = JSON.parse(readFileSync(join(MODELOS, modelo, "lifeos-app.json"), "utf8"));
      const atual = JSON.parse(readFileSync(join(pasta, "lifeos-app.json"), "utf8"));
      const contrato = { ...doModelo, slug: atual.slug, nome: atual.nome, descricao: atual.descricao, versao: "0.1.0" };
      passo("construir", "Write", { file_path: join(pasta, "lifeos-app.json"), content: "…" });
      writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify(contrato, null, 2) + "\n");
      const compose = join(pasta, "infra", "compose.yaml");
      writeFileSync(compose, readFileSync(compose, "utf8").replaceAll("/apps/exemplo/", "/apps/plantas/"));
      expect(validarContrato(readFileSync(join(pasta, "lifeos-app.json"), "utf8"), "plantas").ok).toBe(true);
      // com infra/, o app sai de "em planejamento"
      expect(emPlanejamento(pasta, "plantas")).toBe(false);

      // 3. subir pelo LifeOS
      passo("subir", "mcp__lifeos__app_instalar", { slug: "plantas" });
      const subiu = await chamar("app_instalar", { slug: "plantas" });
      expect(subiu.isError, texto(subiu)).toBeUndefined();
      expect(texto(subiu)).toContain("Plantas: ligado. Endereço: http://127.0.0.1:9472/apps/plantas/");
      expect(texto(subiu)).toContain("servidor no ar em /apps/plantas/");
      expect(chamadas).toEqual(["subir lifeos-teste-plantas /plantas/infra/compose.yaml"]);
      // o banco do app, migrado pelo LifeOS antes de subir, fora da pasta do app
      expect(existsSync(join(tmp, "dados", "apps", "plantas", "dados", "app.db"))).toBe(true);

      // 4. o print pelo portão
      passo("print", "mcp__lifeos__app_ver", { slug: "plantas", tela: "plugin" });
      const print = await chamar("app_ver", { slug: "plantas", tela: "plugin", caminho: "/" });
      expect(print.isError, texto(print)).toBeUndefined();
      expect(nav.urls).toEqual(["http://127.0.0.1:9472/apps/plantas/"]);

      // 5. atualizar o plano: a onda concluída, o "Onde estamos" na próxima
      passo("atualizar plano", "Edit", { file_path: join(pasta, "plan", "fase1_esqueleto.md"), old_string: "Status: pendente", new_string: "Status: concluída" });
      writeFileSync(join(pasta, "plan", "fase1_esqueleto.md"), FASE1.replace("Status: pendente", "Status: concluída").replace("1. Abra em Apps › Plantas\n", "1. Abra em Apps › Plantas\nFeito (12/12/2026):\n* A lista de plantas.\n"));
      writeFileSync(join(pasta, "plan", "indice.md"), INDICE("1.2", "1.1", "em andamento"));
      passo("commit", "Bash", { command: `git -C ${pasta} add -A && git -C ${pasta} -c user.name=LifeOS -c user.email=lifeos@127.0.0.1 commit -m "Onda 1.1: A lista de plantas"` });
      git(pasta, "add", "-A");
      git(pasta, "-c", "user.name=LifeOS", "-c", "user.email=lifeos@127.0.0.1", "commit", "-q", "-m", "Onda 1.1: A lista de plantas");

      expect(seq).toEqual(["ler plano", "construir", "construir", "subir", "print", "atualizar plano", "commit"]);
      // a tela do app em construção mostra a próxima onda; o git do app guarda a onda
      expect(await lerPlano(apps, "plantas")).toMatchObject({ onda: "1.2", ultima: "1.1", construcao: true });
      expect(git(pasta, "log", "-1", "--format=%an|%s")).toBe("LifeOS|Onda 1.1: A lista de plantas");
      expect(git(pasta, "status", "--porcelain")).toBe("");
      expect(await plugins.obter("plantas")).toMatchObject({ estado: "ligado", url: "http://127.0.0.1:9472/apps/plantas/" });
    } finally {
      plugins.fechar();
    }
  });

  it("numa rotina, o terminal, a escrita no código do app e a subida param em Aprovações", async () => {
    const pasta = await appComPlano();
    const ex = execucao("rotina");
    expect(decidirNaExecucao(ex, "Bash", { command: "ls" }, cofre).veredito).toBe("esperar");
    expect(decidirNaExecucao(ex, "mcp__lifeos__app_instalar", { slug: "plantas" }, cofre).veredito).toBe("esperar");
    expect(decidirNaExecucao(ex, "Write", { file_path: join(pasta, "servidor", "index.mjs"), content: "x" }, cofre).veredito).not.toBe("liberar");
  });
});
