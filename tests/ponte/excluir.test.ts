import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decidirCom } from "../../ponte/src/contrato/aprovacao.ts";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";
import { apagarPermitido } from "../../ponte/src/motor/claude/trava.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * Excluir a pedido da pessoa (decisão de 30/11/2026: "se eu dei a ordem, ele precisa fazer"). Tudo vai para a lixeira
 * (restaurável), nunca um `rm`. Pela tela: app inteiro, rotina e skill. Pelo Claude: `mcp__lifeos__lixeira` num pedido
 * dela; numa rotina, para em Aprovações. As de apagar dos conectores valem num pedido dela, nunca numa rotina.
 */
const TOKEN = "t".repeat(64);
let pastas: string[] = [];
const tmp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  pastas.push(d);
  return d;
};
let m: Awaited<ReturnType<typeof montar>>;

async function montar() {
  const cofre = join(tmp("lifeos-excluir-"), "cofre");
  const config = lerConfig({ LIFEOS_PORTA: "7792", LIFEOS_COFRE: cofre, LIFEOS_DADOS: tmp("lifeos-excluir-dados-"), LIFEOS_CONFIG: tmp("lifeos-excluir-config-"), LIFEOS_MOTOR: "simulado" });
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  await app.ready();
  const pedir = async (method: string, url: string, payload?: unknown) => {
    const r = await app.inject({ method: method as "GET", url, headers: { host: "127.0.0.1:7792", "x-lifeos-token": TOKEN }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: r.statusCode, corpo: r.body ? JSON.parse(r.body) : null };
  };
  expect((await pedir("POST", "/api/instalacao", { pasta: cofre, comeco: "vazio" })).status).toBe(200);
  // um app com pasta, skill e uma rotina
  mkdirSync(join(cofre, "clima"), { recursive: true });
  writeFileSync(join(cofre, "clima", "2026-11-30.md"), "---\ntipo: previsao\ndata: 2026-11-30\n---\n# hoje\n");
  mkdirSync(join(cofre, ".claude", "skills", "clima"), { recursive: true });
  writeFileSync(join(cofre, ".claude", "skills", "clima", "SKILL.md"), "---\nname: clima\ndescription: a previsão\nallowed-tools:\n  - Read\n---\n\n# /clima\n");
  writeFileSync(join(cofre, ".lifeos", "rotinas", "clima-manha.yaml"), 'nome: Clima da manhã\nskill: /clima\nquando:\n  frequencia: diaria\n  hora: "05:00"\ncron: "0 5 * * *"\nmodelo: haiku\nteto_usd: 0.05\nlivre: [Read]\naprovacao: []\nnunca: []\navisa: [entrega]\nligada: false\nperdida: pular\n');
  const apps = ctx.servicos.get("apps") as { registrar(m: unknown): Promise<unknown> };
  await apps.registrar({ nome: "Clima", slug: "clima", icone: "apps", categoria: "Dia a dia", descricao: "A previsão", pasta: "clima/", skill: "/clima", rotinas: ["clima-manha"], tela: [{ bloco: "texto", texto: "oi" }] });
  return { app, ctx, cofre, pedir };
}

beforeEach(async () => {
  m = await montar();
});
afterEach(async () => {
  await m.app.close();
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
  pastas = [];
});

describe("excluir pela tela: tudo vai para a lixeira", () => {
  it("o app inteiro: manifesto, pasta, skill e rotina saem, e voltam pela lixeira", async () => {
    const r = await m.pedir("DELETE", "/api/apps/clima");
    expect(r.status).toBe(200);
    expect(r.corpo.lixeira.map((x: { caminho: string }) => x.caminho).sort()).toEqual([".claude/skills/clima", ".lifeos/apps/clima", ".lifeos/rotinas/clima-manha.yaml", "clima"]);
    for (const c of ["clima", ".claude/skills/clima", ".lifeos/apps/clima", ".lifeos/rotinas/clima-manha.yaml"]) expect(existsSync(join(m.cofre, c))).toBe(false);
    expect((await m.pedir("GET", "/api/apps")).corpo.apps.map((a: { slug: string }) => a.slug)).not.toContain("clima");
    const lixo = (await m.pedir("GET", "/api/lixeira")).corpo as Array<{ id: string; caminho: string }>;
    const pasta = lixo.find((x) => x.caminho === "clima")!;
    expect((await m.pedir("POST", "/api/restaurar", { id: pasta.id })).status).toBe(200);
    expect(existsSync(join(m.cofre, "clima", "2026-11-30.md"))).toBe(true);
  });

  it("a pasta de um app não sai sozinha (a tela manda excluir o app)", async () => {
    expect((await m.pedir("POST", "/api/excluir", { c: "clima" })).status).toBe(403);
  });

  it("uma rotina e uma skill; as de manutenção não saem", async () => {
    expect((await m.pedir("DELETE", "/api/rotinas/clima-manha")).status).toBe(200);
    expect(existsSync(join(m.cofre, ".lifeos/rotinas/clima-manha.yaml"))).toBe(false);
    expect((await m.pedir("DELETE", "/api/skills/clima")).status).toBe(200);
    expect(existsSync(join(m.cofre, ".claude/skills/clima"))).toBe(false);
    expect((await m.pedir("DELETE", "/api/skills/espelhar-agenda")).status).toBe(403);
    expect(existsSync(join(m.cofre, ".claude/skills/espelhar-agenda/SKILL.md"))).toBe(true);
  });
});

const ex = (origem: "voce" | "rotina", o: Partial<ExecucaoEmCurso> = {}): ExecucaoEmCurso => ({
  execucao: { id: "x1", titulo: "exclui o app", fluxo: "pedido avulso", origem, gatilho: origem, modelo: "haiku", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [], teto: 0.1 },
  pedido: { pedido: "exclui logo tudo desse app", modelo: "haiku", contexto: [], anexos: [], origem },
  colunas: { livre: [], aprovacao: [], nunca: [] },
  ...o,
});

describe("excluir pelo Claude", () => {
  it("mcp__lifeos__lixeira: num pedido seu age; numa rotina, espera a aprovação", () => {
    expect(decidirCom("voce", "mcp__lifeos__lixeira", { livre: [], aprovacao: [], nunca: [] }).veredito).toBe("liberar");
    expect(decidirCom("rotina", "mcp__lifeos__lixeira", { livre: ["mcp__lifeos__lixeira"], aprovacao: [], nunca: [] }).veredito).toBe("esperar");
  });

  it("apagar por um conector: num pedido seu sim; numa rotina, num espelho ou fora da lista, não", () => {
    const del = "mcp__claude_ai_Google_Calendar__delete_event";
    expect(apagarPermitido(ex("voce"), del)).toBe(true);
    expect(apagarPermitido(ex("rotina"), del)).toBe(false);
    const espelho = ex("voce", { pedido: { pedido: "/espelhar-agenda", modelo: "haiku", contexto: [], anexos: [], origem: "voce" } });
    expect(apagarPermitido({ ...espelho, execucao: { ...espelho.execucao, fluxo: "/espelhar-agenda" } }, del)).toBe(false);
    expect(apagarPermitido(ex("voce", { opcoes: { ferramentas: ["mcp__claude_ai_Gmail__search_threads"] } }), del)).toBe(false);
  });

  it("a ferramenta exclui o app inteiro pelo mesmo caminho da tela", async () => {
    const t = criarFerramentas({ ctx: m.ctx, ex: ex("voce"), raiz: m.cofre, emitir: () => {}, licencas: undefined as never, exec: undefined as never, fuso: "America/Sao_Paulo" } as never).find((x) => x.name === "lixeira")!;
    const r = (await t.handler({ tipo: "app", alvo: "clima" }, {})) as { content: Array<{ text: string }>; isError?: boolean };
    expect(r.isError).toBeFalsy();
    expect(r.content[0]!.text).toMatch(/App excluído/);
    expect(existsSync(join(m.cofre, ".lifeos/apps/clima"))).toBe(false);
    const nota = (await t.handler({ tipo: "nota", alvo: ".lifeos/rotinas/x.yaml" }, {})) as { isError?: boolean };
    expect(nota.isError).toBe(true);
  });
});

const lixeiraDo = (origem: "voce" | "rotina" = "voce", o: Partial<ExecucaoEmCurso> = {}) =>
  criarFerramentas({ ctx: m.ctx, ex: ex(origem, o), raiz: m.cofre, emitir: () => {}, licencas: undefined as never, exec: undefined as never, fuso: "America/Sao_Paulo" } as never).find((x) => x.name === "lixeira")!;
type Res = { content: Array<{ text: string }>; isError?: boolean };

describe("revisão de 30/11: a ferramenta passa pela mesma conferência da rota /api/excluir", () => {
  it("pastas fixas, CLAUDE.md de qualquer pasta e a raiz não saem; a nota do app sai; a pasta do app não", async () => {
    mkdirSync(join(m.cofre, "entrada"), { recursive: true });
    mkdirSync(join(m.cofre, "ideias"), { recursive: true });
    writeFileSync(join(m.cofre, "clima", "CLAUDE.md"), "# regras\n");
    const t = lixeiraDo();
    for (const [tipo, alvo] of [["pasta", "entrada"], ["pasta", "entrada/"], ["pasta", "Entrada"], ["pasta", "ideias"], ["nota", "clima/CLAUDE.md"], ["nota", "CLAUDE.md"], ["pasta", "/"], ["pasta", "clima"], ["nota", "clima"]]) {
      const r = (await t.handler({ tipo, alvo }, {})) as Res;
      expect(r.isError, `${tipo} ${alvo}`).toBe(true);
    }
    for (const c of ["entrada", "ideias", "clima/CLAUDE.md", "CLAUDE.md", "clima/2026-11-30.md"]) expect(existsSync(join(m.cofre, c)), c).toBe(true);
    // a nota do app: é da pessoa, sai num pedido dela (a API, que é a tela das notas, segue mandando ir pelo app)
    expect((await m.pedir("POST", "/api/excluir", { c: "clima/2026-11-30.md" })).status).toBe(403);
    const r = (await t.handler({ tipo: "nota", alvo: "clima/2026-11-30.md" }, {})) as Res;
    expect(r.isError).toBeFalsy();
    expect(existsSync(join(m.cofre, "clima", "2026-11-30.md"))).toBe(false);
  });

  it("uma nota e uma pasta comuns saem para a lixeira", async () => {
    mkdirSync(join(m.cofre, "viagens"), { recursive: true });
    writeFileSync(join(m.cofre, "viagens", "lisboa.md"), "# Lisboa\n");
    writeFileSync(join(m.cofre, "viagens", "CLAUDE.md"), "# regras\n");
    const t = lixeiraDo();
    expect(((await t.handler({ tipo: "nota", alvo: "viagens/lisboa.md" }, {})) as Res).isError).toBeFalsy();
    expect(((await t.handler({ tipo: "pasta", alvo: "viagens/" }, {})) as Res).isError).toBeFalsy();
    expect(existsSync(join(m.cofre, "viagens"))).toBe(false);
  });
});
