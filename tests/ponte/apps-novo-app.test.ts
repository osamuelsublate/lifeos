import type { HookInput, Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import { ARQUIVOS_DA_SPEC, criarAppNovo, emPlanejamento, pastaDePlanejamento, slugDoNome } from "../../ponte/src/apps/novo-app.ts";
import type { EventoDoMotor, ExecucaoEmCurso, Origem, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, FERRAMENTAS_DO_LIFEOS } from "../../ponte/src/motor/claude/ferramentas.ts";
import { criarGanchos } from "../../ponte/src/motor/claude/ganchos.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { decidirNaExecucao } from "../../ponte/src/motor/claude/trava.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * Onda 4.1 (docs/reestruturacao/plan/fase4_criar-app-pelo-chat.md): `/spec-plan` dentro do LifeOS. A ferramenta
 * `app_novo` cria a pasta do app com git e o contrato inicial; recusa slug repetido; a trava deixa a entrevista gravar
 * `spec/` e `plan/` só num app em planejamento; e uma entrevista simulada (motor falso, sem modelo) grava os 6 arquivos
 * de `spec/` e o `plan/` na pasta do app, que aparece em Apps como "em planejamento". Nunca usa `~/lifeos` nem
 * `~/lifeos-apps` reais: a pasta dos apps é temporária (`LIFEOS_APPS_PASTA`).
 */

const AQUI = dirname(fileURLToPath(import.meta.url));
const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];

let tmp: string;
let cofre: string;
let apps: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-novo-app-"));
  cofre = join(tmp, "cofre");
  apps = join(tmp, "apps");
  mkdirSync(cofre, { recursive: true });
  vi.stubEnv("LIFEOS_APPS_PASTA", apps);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

function execucao(origem: Origem, fluxo = "/spec-plan", extra: Partial<ExecucaoEmCurso> = {}): ExecucaoEmCurso {
  return {
    execucao: { id: "x41", titulo: "/spec-plan um app para controlar minhas plantas", fluxo, origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/spec-plan um app para controlar minhas plantas", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
    ...extra,
  };
}

function ferramentas(ex = execucao("voce")) {
  const mudancas: unknown[] = [];
  const lista = criarFerramentas({
    ctx: { servicos: new Map(), eventos: { mudou: (m) => mudancas.push(m) } },
    ex,
    raiz: cofre,
    emitir: () => {},
    licencas: new Licencas(),
    exec: vi.fn(async () => ({ stdout: "", stderr: "" })),
    pastaDosApps: apps,
  });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  const chamar = (nome: string, args: Record<string, unknown>) => f[nome]!.handler(args as never, {}) as Promise<{ content: Array<{ text: string }>; isError?: boolean }>;
  return { chamar, mudancas };
}
const texto = (r: { content: Array<{ text: string }> }) => r.content.map((c) => c.text).join("");
const git = (pasta: string, ...args: string[]) => execFileSync("git", ["-C", pasta, ...args], { encoding: "utf8" }).trim();

describe("app_novo", () => {
  it("está no servidor lifeos", () => {
    expect(FERRAMENTAS_DO_LIFEOS).toContain("app_novo");
  });

  it("cria a pasta do app com git, o contrato válido, o README e spec/", async () => {
    const { chamar, mudancas } = ferramentas();
    const r = await chamar("app_novo", { nome: "Plantas", descricao: "Controla as regas e o adubo das plantas de casa." });
    expect(r.isError).toBeUndefined();
    const pasta = join(apps, "plantas");
    expect(texto(r)).toContain(`Pasta do app: ${pasta}`);
    const contrato = readFileSync(join(pasta, "lifeos-app.json"), "utf8");
    const v = validarContrato(contrato, "plantas");
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.contrato).toMatchObject({ contrato: 1, slug: "plantas", nome: "Plantas", descricao: "Controla as regas e o adubo das plantas de casa.", servidor: { runtime: "nenhum" } });
    expect(existsSync(join(pasta, "README.md"))).toBe(true);
    expect(existsSync(join(pasta, "spec"))).toBe(true);
    expect(existsSync(join(pasta, "infra"))).toBe(false);
    // o git próprio, com o primeiro commit e nada pendente
    expect(git(pasta, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(git(pasta, "log", "--format=%an <%ae>|%s")).toBe("LifeOS <lifeos@127.0.0.1>|App novo: Plantas (em planejamento)");
    expect(git(pasta, "status", "--porcelain")).toBe("");
    expect(emPlanejamento(pasta, "plantas")).toBe(true);
    expect(mudancas).toEqual([{ recurso: "apps", id: "plantas", op: "criou" }]);
  });

  it("recusa o slug repetido: \"Já existe um app Plantas\", dizendo que está em planejamento", async () => {
    const { chamar } = ferramentas();
    await chamar("app_novo", { nome: "Plantas" });
    const r = await chamar("app_novo", { nome: "plantas" });
    expect(r.isError).toBe(true);
    expect(texto(r)).toMatch(/^Já existe um app Plantas/);
    expect(texto(r)).toContain("em planejamento (parou na etapa 1 de 7)");
    // a pasta continua a mesma (um commit só)
    expect(git(join(apps, "plantas"), "rev-list", "--count", "HEAD")).toBe("1");
  });

  it("recusa o slug de um app de notas do cofre e uma pasta que já existe", async () => {
    mkdirSync(join(cofre, ".lifeos/apps/financas"), { recursive: true });
    writeFileSync(join(cofre, ".lifeos/apps/financas/app.yaml"), "slug: financas\nnome: Finanças\n");
    const { chamar } = ferramentas();
    const r = await chamar("app_novo", { nome: "Finanças" });
    expect(r.isError).toBe(true);
    expect(texto(r)).toMatch(/^Já existe um app Finanças/);
    expect(existsSync(join(apps, "financas"))).toBe(false);
    mkdirSync(join(apps, "estudio"), { recursive: true });
    const r2 = await chamar("app_novo", { nome: "Estúdio" });
    expect(r2.isError).toBe(true);
    expect(texto(r2)).toMatch(/^Já existe um app estudio/);
  });

  it("o slug sai do nome, sem acento", () => {
    expect(slugDoNome("Plantas da Ana")).toBe("plantas-da-ana");
    expect(slugDoNome("  Orçamento & Contas!  ")).toBe("orcamento-contas");
  });

  it("a regra de aprovação: livre num pedido seu; numa sugestão, rotina ou tarefa, para em Aprovações", () => {
    expect(decidirNaExecucao(execucao("voce"), "mcp__lifeos__app_novo", { nome: "Plantas" }, cofre).veredito).toBe("liberar");
    for (const o of ["sugestao", "rotina", "tarefa"] as const) expect(decidirNaExecucao(execucao(o), "mcp__lifeos__app_novo", { nome: "Plantas" }, cofre).veredito, o).toBe("esperar");
  });
});

describe("a trava de caminho e o app em planejamento", () => {
  it("sem o terminal livre, só spec/ e plan/ de um app em planejamento valem fora do cofre", async () => {
    const { pasta } = await criarAppNovo({ pastaDosApps: apps, nome: "Plantas" });
    const v = (o: Origem, f: string, arq: string) => decidirNaExecucao(execucao(o), f, { file_path: arq, content: "x" }, cofre).veredito;
    for (const arq of [join(pasta, "spec/visao.md"), join(pasta, "plan/indice.md"), join(pasta, "plan/fase1_esqueleto.md")]) {
      expect(v("sugestao", "Write", arq), arq).toBe("liberar");
      expect(v("sugestao", "Read", arq), arq).toBe("liberar");
      expect(v("rotina", "Write", arq), arq).toBe("esperar");
    }
    // o resto da pasta do app, outra pasta da máquina e o contrato continuam fora
    for (const arq of [join(pasta, "lifeos-app.json"), join(pasta, "servidor/index.mjs"), join(pasta, ".git/config"), join(tmp, "fora.md")]) expect(v("sugestao", "Write", arq), arq).toBe("negar");
    expect(pastaDePlanejamento(join(pasta, "spec/visao.md"))).toBe(pasta);
    // com infra/, o app sai de "em planejamento"
    mkdirSync(join(pasta, "infra"));
    expect(v("sugestao", "Write", join(pasta, "spec/visao.md"))).toBe("negar");
  });

  it("depois de ler um conector, escrever o plano espera o ok mesmo num pedido seu (o plano vira código depois)", async () => {
    const { pasta } = await criarAppNovo({ pastaDosApps: apps, nome: "Plantas" });
    expect(decidirNaExecucao(execucao("voce", "/spec-plan", { leuDeConector: true }), "Write", { file_path: join(pasta, "spec/visao.md"), content: "x" }, cofre).veredito).toBe("esperar");
  });

  it("o gancho deixa a escrita no spec/ numa sugestão e nega fora dele", async () => {
    const { pasta } = await criarAppNovo({ pastaDosApps: apps, nome: "Plantas" });
    const h = criarGanchos({ raiz: cofre, ex: execucao("sugestao"), ctx: { servicos: new Map() }, emitir: () => {}, donos: async () => [] }).PreToolUse![0]!.hooks[0]!;
    const pre = (file_path: string) => ({ session_id: "s", transcript_path: "/t", cwd: cofre, hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path, content: "x" }, tool_use_id: "t1" }) as HookInput;
    expect(await h(pre(join(pasta, "spec/visao.md")), "t1", { signal: new AbortController().signal })).toEqual({});
    const r = (await h(pre(join(pasta, "servidor/x.ts")), "t1", { signal: new AbortController().signal })) as { hookSpecificOutput?: { permissionDecision?: string } };
    expect(r.hookSpecificOutput?.permissionDecision).toBe("deny");
  });
});

describe("uma entrevista simulada (motor falso) grava spec/ e plan/ na pasta do app", () => {
  const PLANO = ["indice.md", "mapa.md", "cobertura.md", "fase1_esqueleto.md", "fase2_regas.md"];
  const INDICE = "# Plano de construção: Plantas\n\n## Onde estamos\nFase ativa: 1\nOnda ativa: 1.1\nÚltima onda concluída: nenhuma\n\n## Fases\n| Fase | Nome | O que a pessoa consegue fazer ao final | Status | Ondas |\n|---|---|---|---|---|\n| 1 | Esqueleto | Ver as plantas cadastradas | pendente | 1.1, 1.2 |\n";

  /**
   * O query falso faz o que o Claude Code faz numa entrevista do /spec-plan: cria a pasta (o que `app_novo` faz) e
   * escreve cada arquivo pelo caminho absoluto, passando pelo gancho `PreToolUse` antes (se ele negar, não escreve) e
   * pelo `PostToolUse` depois; no fim, o `Stop` (o commit no git do app).
   */
  function entrevista(negados: string[]): FuncaoQuery {
    return ({ options }) =>
      (async function* () {
        const o = options as Options;
        const sinal = { signal: o.abortController!.signal };
        yield fixture("planejar-semana")[0]!;
        const { pasta } = await criarAppNovo({ pastaDosApps: o.additionalDirectories?.[0] ?? process.env.LIFEOS_APPS_PASTA!, nome: "Plantas", descricao: "Controla as regas." });
        const arquivos = [...ARQUIVOS_DA_SPEC.map((a) => join(pasta, "spec", a)), ...PLANO.map((a) => join(pasta, "plan", a))];
        let n = 0;
        for (const arq of arquivos) {
          const id = `toolu_${++n}`;
          const entrada = { file_path: arq, content: arq.endsWith("indice.md") ? INDICE : `# ${arq.split("/").pop()}\n\nConteúdo da etapa.\n` };
          const base = { session_id: "sessao-a", transcript_path: "/t", cwd: cofre, tool_name: "Write", tool_input: entrada, tool_use_id: id };
          let negado = false;
          for (const m of o.hooks?.PreToolUse ?? []) {
            for (const h of m.hooks) {
              const r = (await h({ ...base, hook_event_name: "PreToolUse" } as HookInput, id, sinal)) as { hookSpecificOutput?: { permissionDecision?: string } };
              if (r.hookSpecificOutput?.permissionDecision === "deny") negado = true;
            }
          }
          if (negado) {
            negados.push(arq);
            continue;
          }
          mkdirSync(dirname(arq), { recursive: true });
          writeFileSync(arq, entrada.content);
          for (const m of o.hooks?.PostToolUse ?? []) for (const h of m.hooks) await h({ ...base, hook_event_name: "PostToolUse", tool_response: "ok" } as HookInput, id, sinal);
        }
        for (const m of o.hooks?.Stop ?? []) for (const h of m.hooks) await h({ session_id: "sessao-a", transcript_path: "/t", cwd: cofre, hook_event_name: "Stop", stop_hook_active: false } as HookInput, undefined, sinal);
        yield fixture("planejar-semana").find((m) => m.type === "result")!;
      })();
  }

  let p: Awaited<ReturnType<typeof criarServidor>>;
  let config: ReturnType<typeof lerConfig>;
  const TOKEN = "e".repeat(64);

  async function montar() {
    config = lerConfig({ LIFEOS_PORTA: "9483", LIFEOS_PORTA_ARTEFATOS: "9484", LIFEOS_COFRE: cofre, LIFEOS_DADOS: join(tmp, "dados"), LIFEOS_CONFIG: join(tmp, "config"), LIFEOS_MOTOR: "simulado", LIFEOS_APPS_PASTA: apps });
    p = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
    await p.app.ready();
  }
  const pedir = async (url: string) => {
    const r = await p.app.inject({ method: "GET", url, headers: { host: "127.0.0.1:9483", "x-lifeos-token": TOKEN } });
    return { status: r.statusCode, corpo: JSON.parse(r.body) as any };
  };

  for (const origem of ["voce", "sugestao"] as const) {
    it(`num ${origem === "voce" ? "pedido seu" : "clique numa sugestão"}: os 6 arquivos de spec/ e o plan/, com commit no git do app`, async () => {
      await montar();
      try {
        const negados: string[] = [];
        const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query: entrevista(negados), arquivoDeEstado: null });
        const s: ServicosDoMotor = { pedirAprovacao: vi.fn(async () => ({ aprovado: true })), perguntar: vi.fn() };
        const ev: EventoDoMotor[] = [];
        for await (const e of motor.executar(execucao(origem), new AbortController().signal, s)) ev.push(e);
        expect(negados).toEqual([]);
        expect(s.pedirAprovacao).not.toHaveBeenCalled();
        const pasta = join(apps, "plantas");
        for (const a of ARQUIVOS_DA_SPEC) expect(existsSync(join(pasta, "spec", a)), a).toBe(true);
        for (const a of PLANO) expect(existsSync(join(pasta, "plan", a)), a).toBe(true);
        // nada no cofre
        expect(existsSync(join(cofre, "spec"))).toBe(false);
        expect(git(pasta, "log", "--format=%s")).toBe("Planejamento: /spec-plan um app para controlar minhas plantas\nApp novo: Plantas (em planejamento)");
        expect(git(pasta, "status", "--porcelain")).toBe("");

        // em Apps: "Plantas · em planejamento", com o plano (e não como inválido por falta do infra/)
        const lista = await pedir("/api/apps");
        expect(lista.status).toBe(200);
        expect(lista.corpo.apps.find((a: any) => a.slug === "plantas")).toMatchObject({ tipo: "plugin", nome: "Plantas", estado: "planejamento", planejamento: { etapa: 7, plano: true, onda: "1.1" } });
        expect(lista.corpo.invalidos.find((x: any) => x.slug === "plantas")).toBeUndefined();
        expect((await pedir("/api/apps/plantas")).corpo).toMatchObject({ slug: "plantas", estado: "planejamento" });
        const plano = await pedir("/api/apps/plantas/plano");
        expect(plano.corpo).toEqual({ slug: "plantas", nome: "Plantas", etapa: 7, indice: INDICE, construcao: false, fase: "1", onda: "1.1", ultima: null });
        expect((await pedir("/api/apps/nada/plano")).status).toBe(404);
      } finally {
        await p.app.close();
      }
    });
  }

  it("um app no meio da entrevista aparece na etapa em que parou, sem plano", async () => {
    await montar();
    try {
      const { pasta } = await criarAppNovo({ pastaDosApps: apps, nome: "Plantas" });
      writeFileSync(join(pasta, "spec/visao.md"), "# Visão\n");
      writeFileSync(join(pasta, "spec/usuarios.md"), "# Usuários\n");
      const a = (await pedir("/api/apps")).corpo.apps.find((x: any) => x.slug === "plantas");
      expect(a.planejamento).toEqual({ etapa: 3, plano: false, onda: null });
      expect((await pedir("/api/apps/plantas/plano")).corpo.indice).toBeNull();
    } finally {
      await p.app.close();
    }
  });
});
