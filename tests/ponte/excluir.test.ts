import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decidirCom } from "../../ponte/src/contrato/aprovacao.ts";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";
import { criarGanchos } from "../../ponte/src/motor/claude/ganchos.ts";
import { apagarPermitido, decidirNaExecucao, trazConteudoDeFora } from "../../ponte/src/motor/claude/trava.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * Excluir a pedido da pessoa (decisão de 30/11/2026: "se eu dei a ordem, ele precisa fazer"). Tudo vai para a lixeira
 * (restaurável), nunca um `rm`. Pela tela: app inteiro, rotina e skill. Pelo Claude: `mcp__lifeos__lixeira` num pedido
 * dela; numa rotina, para em Aprovações. As de apagar dos conectores, num pedido dela, param em Aprovações (não têm
 * lixeira; revisão de 30/11), e numa rotina nunca.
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
  const config = lerConfig({ LIFEOS_PORTA: "9392", LIFEOS_COFRE: cofre, LIFEOS_DADOS: tmp("lifeos-excluir-dados-"), LIFEOS_CONFIG: tmp("lifeos-excluir-config-"), LIFEOS_MOTOR: "simulado" });
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  await app.ready();
  const pedir = async (method: string, url: string, payload?: unknown) => {
    const r = await app.inject({ method: method as "GET", url, headers: { host: "127.0.0.1:9392", "x-lifeos-token": TOKEN }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: r.statusCode, corpo: r.body ? JSON.parse(r.body) : null };
  };
  expect((await pedir("POST", "/api/instalacao", { pasta: cofre, comeco: "vazio" })).status).toBe(200);
  // uma pasta de notas, uma skill e uma rotina
  mkdirSync(join(cofre, ".claude", "skills", "clima"), { recursive: true });
  writeFileSync(join(cofre, ".claude", "skills", "clima", "SKILL.md"), "---\nname: clima\ndescription: a previsão\nallowed-tools:\n  - Read\n---\n\n# /clima\n");
  writeFileSync(join(cofre, ".lifeos", "rotinas", "clima-manha.yaml"), 'nome: Clima da manhã\nskill: /clima\nquando:\n  frequencia: diaria\n  hora: "05:00"\ncron: "0 5 * * *"\nmodelo: haiku\nteto_usd: 0.05\nlivre: [Read]\naprovacao: []\nnunca: []\navisa: [entrega]\nligada: false\nperdida: pular\n');
  mkdirSync(join(cofre, "clima"), { recursive: true });
  writeFileSync(join(cofre, "clima", "2026-11-30.md"), "---\ntipo: previsao\ndata: 2026-11-30\n---\n# hoje\n");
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
  it("os apps de notas saíram (onda 6.2): DELETE /api/apps/:slug não existe mais, e a pasta é uma pasta comum", async () => {
    expect((await m.pedir("DELETE", "/api/apps/clima")).status).toBe(404);
    expect(existsSync(join(m.cofre, "clima", "2026-11-30.md"))).toBe(true);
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

const ex = (origem: "voce" | "rotina" | "sugestao", o: Partial<ExecucaoEmCurso> = {}): ExecucaoEmCurso => ({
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

  it("apagar por um conector: num pedido seu fica entre as ferramentas (e pede o ok); numa rotina, num espelho ou fora da lista, não", () => {
    const del = "mcp__claude_ai_Google_Calendar__delete_event";
    expect(apagarPermitido(ex("voce"), del)).toBe(true);
    expect(apagarPermitido(ex("rotina"), del)).toBe(false);
    const espelho = ex("voce", { pedido: { pedido: "/espelhar-agenda", modelo: "haiku", contexto: [], anexos: [], origem: "voce" } });
    expect(apagarPermitido({ ...espelho, execucao: { ...espelho.execucao, fluxo: "/espelhar-agenda" } }, del)).toBe(false);
    expect(apagarPermitido(ex("voce", { opcoes: { ferramentas: ["mcp__claude_ai_Gmail__search_threads"] } }), del)).toBe(false);
  });

  it("a ferramenta não tem mais o tipo app (os apps de notas saíram); .lifeos/ não é nota", async () => {
    const t = criarFerramentas({ ctx: m.ctx, ex: ex("voce"), raiz: m.cofre, emitir: () => {}, licencas: undefined as never, exec: undefined as never, fuso: "America/Sao_Paulo" } as never).find((x) => x.name === "lixeira")!;
    expect(t.description).not.toMatch(/\bapp \(slug/);
    const nota = (await t.handler({ tipo: "nota", alvo: ".lifeos/rotinas/x.yaml" }, {})) as { isError?: boolean };
    expect(nota.isError).toBe(true);
  });
});

const lixeiraDo = (origem: "voce" | "rotina" = "voce", o: Partial<ExecucaoEmCurso> = {}) =>
  criarFerramentas({ ctx: m.ctx, ex: ex(origem, o), raiz: m.cofre, emitir: () => {}, licencas: undefined as never, exec: undefined as never, fuso: "America/Sao_Paulo" } as never).find((x) => x.name === "lixeira")!;
type Res = { content: Array<{ text: string }>; isError?: boolean };

describe("revisão de 30/11: a ferramenta passa pela mesma conferência da rota /api/excluir", () => {
  it("pastas fixas, CLAUDE.md de qualquer pasta e a raiz não saem; uma nota comum sai", async () => {
    mkdirSync(join(m.cofre, "entrada"), { recursive: true });
    mkdirSync(join(m.cofre, "ideias"), { recursive: true });
    writeFileSync(join(m.cofre, "clima", "CLAUDE.md"), "# regras\n");
    const t = lixeiraDo();
    for (const [tipo, alvo] of [["pasta", "entrada"], ["pasta", "entrada/"], ["pasta", "Entrada"], ["pasta", "ideias"], ["nota", "clima/CLAUDE.md"], ["nota", "CLAUDE.md"], ["pasta", "/"], ["nota", "clima"]]) {
      const r = (await t.handler({ tipo, alvo }, {})) as Res;
      expect(r.isError, `${tipo} ${alvo}`).toBe(true);
    }
    for (const c of ["entrada", "ideias", "clima/CLAUDE.md", "CLAUDE.md", "clima/2026-11-30.md"]) expect(existsSync(join(m.cofre, c)), c).toBe(true);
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

const ROTINA = 'nome: R\nskill: /r\nquando:\n  frequencia: diaria\n  hora: "05:00"\ncron: "0 5 * * *"\nmodelo: haiku\nteto_usd: 0.05\nlivre: [Read]\naprovacao: []\nnunca: []\navisa: [entrega]\nligada: false\nperdida: pular\n';
describe("revisão de 30/11: rotina .yml também sai", () => {
  it("DELETE /api/rotinas/:id e a ferramenta excluem a .yml", async () => {
    writeFileSync(join(m.cofre, ".lifeos/rotinas/velha.yml"), ROTINA);
    writeFileSync(join(m.cofre, ".lifeos/rotinas/outra.yml"), ROTINA);
    (m.ctx.servicos.get("agendador") as { recarregar(f?: boolean): unknown } | undefined)?.recarregar(true);
    const d = await m.pedir("DELETE", "/api/rotinas/velha");
    expect(d.status).toBe(200);
    expect(existsSync(join(m.cofre, ".lifeos/rotinas/velha.yml"))).toBe(false);
    const r = (await lixeiraDo().handler({ tipo: "rotina", alvo: "outra" }, {})) as Res;
    expect(r.isError).toBeFalsy();
    expect(existsSync(join(m.cofre, ".lifeos/rotinas/outra.yml"))).toBe(false);
  });
});

describe("revisão de 30/11: apagar por conector num pedido seu para em Aprovações (injeção por e-mail)", () => {
  const del = "mcp__claude_ai_Gmail__delete_thread";
  it("num pedido seu (o chat ou um botão que lê de fora), espera o ok, mesmo livre; no lote /aplicar-acoes, vale", () => {
    const livre = { livre: [del, "mcp__claude_ai_Gmail__*"], aprovacao: [], nunca: [] };
    expect(decidirNaExecucao(ex("voce", { colunas: livre }), del, { threadId: "t1" }, m.cofre)).toMatchObject({ veredito: "esperar", motivo: expect.stringMatching(/lixeira/) });
    const triagem = ex("voce");
    triagem.pedido = { ...triagem.pedido, pedido: "/triagem-email" };
    triagem.execucao = { ...triagem.execucao, fluxo: "/triagem-email" };
    expect(apagarPermitido(triagem, del)).toBe(true); // não sai das ferramentas: a pessoa pode aprovar
    expect(decidirNaExecucao(triagem, del, { threadId: "t1" }, m.cofre).veredito).toBe("esperar");
    const lote = ex("voce", { colunas: livre, opcoes: { ferramentas: [del] } });
    lote.pedido = { ...lote.pedido, pedido: "/aplicar-acoes\n[]" };
    lote.execucao = { ...lote.execucao, fluxo: "/aplicar-acoes" };
    expect(decidirNaExecucao(lote, del, { threadId: "t1" }, m.cofre).veredito).toBe("liberar");
    // numa rotina segue negada
    expect(decidirNaExecucao(ex("rotina", { colunas: livre }), del, { threadId: "t1" }, m.cofre).veredito).toBe("negar");
  });

  it("o gancho pede a aprovação, e a recusa da pessoa nega", async () => {
    const aprovar = vi.fn(async () => ({ behavior: "deny" as const, message: "Recusado pela pessoa. Nada foi feito." }));
    const h = criarGanchos({ raiz: m.cofre, ex: ex("voce"), ctx: { servicos: new Map() }, emitir: () => {}, aprovar }).PreToolUse![0]!.hooks[0]!;
    const r = await h({ hook_event_name: "PreToolUse", session_id: "s", transcript_path: "", cwd: m.cofre, tool_name: del, tool_input: { threadId: "t1" }, tool_use_id: "u1" } as never, "u1", { signal: new AbortController().signal });
    expect(aprovar).toHaveBeenCalledWith(del, { threadId: "t1" }, "u1", expect.anything());
    expect(r).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
  });

  it("depois de ler de um conector, a lixeira de uma pasta espera o ok (uma nota, não)", async () => {
    const e = ex("voce");
    const lixo = (tipo: string) => decidirNaExecucao(e, "mcp__lifeos__lixeira", { tipo, alvo: "clima" }, m.cofre).veredito;
    expect(lixo("pasta")).toBe("liberar");
    const h = criarGanchos({ raiz: m.cofre, ex: e, ctx: { servicos: new Map() }, emitir: () => {} }).PreToolUse![0]!.hooks[0]!;
    const pre = (tool_name: string, id: string) =>
      h({ hook_event_name: "PreToolUse", session_id: "s", transcript_path: "", cwd: m.cofre, tool_name, tool_input: {}, tool_use_id: id } as never, id, { signal: new AbortController().signal });
    await pre("mcp__lifeos__entregar", "u0");
    expect(e.leuDeFora).toBeFalsy();
    expect(await pre("mcp__claude_ai_Gmail__search_threads", "u1")).toEqual({});
    expect(e.leuDeFora).toBe(true);
    expect(lixo("pasta")).toBe("esperar");
    expect(lixo("nota")).toBe("liberar");
    expect(trazConteudoDeFora("WebFetch")).toBe(true);
    expect(trazConteudoDeFora("mcp__lifeos__lixeira")).toBe(false);
  });
});

describe("revisão de 30/11: numa sugestão, a lixeira e as que mudam o LifeOS esperam o ok", () => {
  it("sugestao: NUNCA_LIVRES esperam; o resto segue como antes", () => {
    const c = { livre: [], aprovacao: [], nunca: [] };
    for (const f of ["mcp__lifeos__lixeira", "mcp__lifeos__app_novo", "mcp__lifeos__skill_gravar", "mcp__lifeos__regra_ensinar"]) {
      expect(decidirCom("sugestao", f, c).veredito, f).toBe("esperar");
      expect(decidirCom("voce", f, c).veredito, f).toBe("liberar");
    }
    expect(decidirCom("sugestao", "mcp__lifeos__entregar", c).veredito).toBe("liberar");
    expect(decidirCom("sugestao", "mcp__claude_ai_Gmail__create_draft", c).veredito).toBe("liberar");
  });
});
