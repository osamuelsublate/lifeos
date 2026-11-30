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
  const config = lerConfig({ LIFEOS_PORTA: "7792", LIFEOS_COFRE: cofre, LIFEOS_DADOS: tmp("lifeos-excluir-dados-"), LIFEOS_CONFIG: tmp("lifeos-excluir-config-"), LIFEOS_MOTOR: "simulado" });
  const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  await app.ready();
  const pedir = async (method: string, url: string, payload?: unknown) => {
    const r = await app.inject({ method: method as "GET", url, headers: { host: "127.0.0.1:7792", "x-lifeos-token": TOKEN }, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { status: r.statusCode, corpo: r.body ? JSON.parse(r.body) : null };
  };
  expect((await pedir("POST", "/api/instalacao", { pasta: cofre, comeco: "vazio" })).status).toBe(200);
  // um app com pasta (criada pelo app: a nota entra depois do registro), skill e uma rotina
  mkdirSync(join(cofre, ".claude", "skills", "clima"), { recursive: true });
  writeFileSync(join(cofre, ".claude", "skills", "clima", "SKILL.md"), "---\nname: clima\ndescription: a previsão\nallowed-tools:\n  - Read\n---\n\n# /clima\n");
  writeFileSync(join(cofre, ".lifeos", "rotinas", "clima-manha.yaml"), 'nome: Clima da manhã\nskill: /clima\nquando:\n  frequencia: diaria\n  hora: "05:00"\ncron: "0 5 * * *"\nmodelo: haiku\nteto_usd: 0.05\nlivre: [Read]\naprovacao: []\nnunca: []\navisa: [entrega]\nligada: false\nperdida: pular\n');
  const apps = ctx.servicos.get("apps") as { registrar(m: unknown): Promise<unknown> };
  await apps.registrar({ nome: "Clima", slug: "clima", icone: "apps", categoria: "Dia a dia", descricao: "A previsão", pasta: "clima/", skill: "/clima", rotinas: ["clima-manha"], tela: [{ bloco: "texto", texto: "oi" }] });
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

const ROTINA = 'nome: R\nskill: /r\nquando:\n  frequencia: diaria\n  hora: "05:00"\ncron: "0 5 * * *"\nmodelo: haiku\nteto_usd: 0.05\nlivre: [Read]\naprovacao: []\nnunca: []\navisa: [entrega]\nligada: false\nperdida: pular\n';
const man = (slug: string, pasta: string, skill = `/${slug}`, extra: Record<string, unknown> = {}) => ({
  nome: slug,
  slug,
  icone: "apps",
  categoria: "x",
  descricao: "x",
  pasta,
  skill,
  rotinas: [],
  tela: [{ bloco: "texto", texto: "oi" }],
  ...extra,
});
const servicoApps = () => m.ctx.servicos.get("apps") as { registrar(b: unknown, claudeMd?: string): Promise<Record<string, unknown>> };
const registrarPelaFerramenta = (bruto: Record<string, unknown>) =>
  criarFerramentas({ ctx: m.ctx, ex: ex("voce"), raiz: m.cofre, emitir: () => {}, licencas: undefined as never, exec: undefined as never, fuso: "America/Sao_Paulo" } as never)
    .find((x) => x.name === "app_registrar")!
    .handler({ slug: bruto.slug, manifesto: bruto }, {}) as Promise<Res>;
const manifestoNoDisco = (slug: string, yaml: string) => {
  mkdirSync(join(m.cofre, ".lifeos", "apps", slug), { recursive: true });
  writeFileSync(join(m.cofre, ".lifeos", "apps", slug, "app.yaml"), yaml);
};
const caminhos = (r: { corpo: { lixeira: Array<{ caminho: string }> } }) => r.corpo.lixeira.map((x) => x.caminho).sort();

describe("revisão de 30/11: um app nunca mora numa pasta do sistema, e excluir o app só leva a pasta que ele criou", () => {
  it("app_registrar e o serviço recusam tarefas/, diario/, habitos/, agenda/, entrada/ (e subpastas, sem diferenciar maiúsculas)", async () => {
    mkdirSync(join(m.cofre, "tarefas"), { recursive: true });
    writeFileSync(join(m.cofre, "tarefas", "t1.md"), "---\ntipo: tarefa\n---\n# t\n");
    for (const pasta of ["tarefas/", "diario/", "habitos/", "agenda/", "entrada/", "ideias/", "artefatos/", "Tarefas/", "agenda/eventos/"]) {
      const r = await registrarPelaFerramenta(man("minhas", pasta));
      expect(r.isError, pasta).toBe(true);
      expect(r.content[0]!.text).toMatch(/pasta do sistema/);
      await expect(servicoApps().registrar(man("minhas", pasta)), pasta).rejects.toThrow(/pasta do sistema/);
    }
    expect(existsSync(join(m.cofre, ".lifeos/apps/minhas"))).toBe(false);
    // as pastas de app da demonstração continuam valendo
    expect((await registrarPelaFerramenta(man("financas", "financas/", "/check-financas"))).isError).toBeFalsy();
  });

  it("a pasta que já existia com notas fica (as notas são da pessoa); a que o app criou vai junto, com a conta das notas", async () => {
    mkdirSync(join(m.cofre, "leituras"), { recursive: true });
    writeFileSync(join(m.cofre, "leituras", "duna.md"), "# Duna\n");
    // o serviço não recusa a pasta com notas (a ferramenta recusa), e nem um pasta_criada forjado vale
    await servicoApps().registrar(man("leituras", "leituras/", "/leituras", { pasta_criada: true }));
    expect(readFileSync(join(m.cofre, ".lifeos/apps/leituras/app.yaml"), "utf8")).not.toMatch(/pasta_criada/);
    const r = await m.pedir("DELETE", "/api/apps/leituras");
    expect(r.status).toBe(200);
    expect(caminhos(r)).toEqual([".lifeos/apps/leituras"]);
    expect(r.corpo.notas).toBe(0);
    expect(r.corpo.ficaram).toEqual([{ caminho: "leituras", motivo: expect.stringMatching(/já existia/) }]);
    expect(existsSync(join(m.cofre, "leituras", "duna.md"))).toBe(true);

    // a do clima foi criada pelo app (montar): vai junto, e registrar de novo guarda a marca
    expect(readFileSync(join(m.cofre, ".lifeos/apps/clima/app.yaml"), "utf8")).toMatch(/pasta_criada: true/);
    expect((await registrarPelaFerramenta(man("clima", "clima/", "/clima", { rotinas: ["clima-manha"] }))).isError).toBeFalsy();
    expect(readFileSync(join(m.cofre, ".lifeos/apps/clima/app.yaml"), "utf8")).toMatch(/pasta_criada: true/);
    const d = await m.pedir("DELETE", "/api/apps/clima");
    expect(d.corpo.lixeira.map((x: { caminho: string }) => x.caminho)).toContain("clima");
    expect(d.corpo.notas).toBe(1);
  });

  it("um manifesto antigo sobre tarefas/ (mesmo marcado) sai sem levar as tarefas", async () => {
    mkdirSync(join(m.cofre, "tarefas"), { recursive: true });
    writeFileSync(join(m.cofre, "tarefas", "t1.md"), "---\ntipo: tarefa\n---\n# t\n");
    manifestoNoDisco("minhas", "nome: Minhas\nslug: minhas\nicone: apps\ncategoria: x\ndescricao: x\npasta: tarefas/\nskill: /minhas\npasta_criada: true\ntela:\n  - bloco: texto\n    texto: oi\n");
    const r = await m.pedir("DELETE", "/api/apps/minhas");
    expect(r.status).toBe(200);
    expect(caminhos(r)).toEqual([".lifeos/apps/minhas"]);
    expect(existsSync(join(m.cofre, "tarefas", "t1.md"))).toBe(true);
  });
});

describe("revisão de 30/11: excluir um app confere tudo antes e não fica pela metade", () => {
  it("a pasta com a pasta de outro app dentro fica, e o resto sai (antes: 403 com o manifesto já fora)", async () => {
    await servicoApps().registrar(man("casa", "casa/"));
    await servicoApps().registrar(man("plantas", "casa/plantas/"));
    mkdirSync(join(m.cofre, "casa", "plantas"), { recursive: true });
    writeFileSync(join(m.cofre, "casa", "a.md"), "# a\n");
    writeFileSync(join(m.cofre, "casa", "plantas", "b.md"), "# b\n");
    const r = await m.pedir("DELETE", "/api/apps/casa");
    expect(r.status).toBe(200);
    expect(caminhos(r)).toEqual([".lifeos/apps/casa"]);
    expect(r.corpo.ficaram[0]).toEqual({ caminho: "casa", motivo: expect.stringMatching(/outro app/) });
    expect(existsSync(join(m.cofre, "casa", "plantas", "b.md"))).toBe(true);
    expect(existsSync(join(m.cofre, ".lifeos/apps/plantas/app.yaml"))).toBe(true);
  });

  it("se uma parte falha no meio, o que já saiu volta da lixeira", async () => {
    const cofre = m.ctx.servicos.get("cofre") as { excluir(c: string, a?: unknown): Promise<{ idLixeira: string }> };
    const original = cofre.excluir.bind(cofre);
    cofre.excluir = async (c: string, a?: unknown) => {
      if (c.startsWith(".claude/skills/")) throw new Error("o disco falhou");
      return original(c, a);
    };
    const r = await m.pedir("DELETE", "/api/apps/clima");
    cofre.excluir = original;
    expect(r.status).toBe(500);
    for (const c of [".lifeos/apps/clima/app.yaml", "clima/2026-11-30.md", ".claude/skills/clima/SKILL.md", ".lifeos/rotinas/clima-manha.yaml"]) expect(existsSync(join(m.cofre, c)), c).toBe(true);
    expect((await m.pedir("GET", "/api/apps")).corpo.apps.map((a: { slug: string }) => a.slug)).toContain("clima");
  });

  it("skill de manutenção: recusada no manifesto e, num manifesto antigo, não sai com o app", async () => {
    const r = await registrarPelaFerramenta(man("x", "x/", "/aplicar-acoes"));
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toMatch(/manutenção/);
    expect((await registrarPelaFerramenta(man("y", "y/", "/y", { skills: ["/espelhar-agenda"] }))).isError).toBe(true);
    manifestoNoDisco("x", "nome: X\nslug: x\nicone: apps\ncategoria: x\ndescricao: x\npasta: x/\nskill: /aplicar-acoes\ntela:\n  - bloco: texto\n    texto: oi\n");
    const d = await m.pedir("DELETE", "/api/apps/x");
    expect(d.status).toBe(200);
    expect(caminhos(d)).toEqual([".lifeos/apps/x"]);
    expect(existsSync(join(m.cofre, ".claude/skills/aplicar-acoes/SKILL.md"))).toBe(true);
  });

  it("a rotina que outro app também lista fica; a .yml sai pelo arquivo que existe", async () => {
    writeFileSync(join(m.cofre, ".lifeos/rotinas/comum.yaml"), ROTINA);
    writeFileSync(join(m.cofre, ".lifeos/rotinas/velha.yml"), ROTINA);
    await servicoApps().registrar(man("a1", "a1/", "/a1", { rotinas: ["comum", "velha"] }));
    await servicoApps().registrar(man("a2", "a2/", "/a2", { rotinas: ["comum"] }));
    const r = await m.pedir("DELETE", "/api/apps/a1");
    expect(r.status).toBe(200);
    expect(caminhos(r)).toEqual([".lifeos/apps/a1", ".lifeos/rotinas/velha.yml"]);
    expect(r.corpo.ficaram).toEqual([{ caminho: ".lifeos/rotinas/comum.yaml", motivo: "outro app usa a mesma rotina" }]);
    expect(existsSync(join(m.cofre, ".lifeos/rotinas/comum.yaml"))).toBe(true);
    expect(existsSync(join(m.cofre, ".lifeos/rotinas/velha.yml"))).toBe(false);
  });
});

describe("revisão de 30/11: rotina .yml e manifesto inválido também saem", () => {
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

  it("um app com manifesto inválido sai, com a pasta e a skill lidas do YAML cru", async () => {
    manifestoNoDisco("quebrado", "nome: Q\nslug: quebrado\n");
    const d = await m.pedir("DELETE", "/api/apps/quebrado");
    expect(d.status).toBe(200);
    expect(caminhos(d)).toEqual([".lifeos/apps/quebrado"]);
    expect(existsSync(join(m.cofre, ".lifeos/apps/quebrado"))).toBe(false);
    // sem tela (inválido), mas com a pasta que ele criou e a skill
    mkdirSync(join(m.cofre, "meio", "sub"), { recursive: true });
    writeFileSync(join(m.cofre, "meio", "sub", "n.md"), "# n\n");
    mkdirSync(join(m.cofre, ".claude/skills/meio"), { recursive: true });
    writeFileSync(join(m.cofre, ".claude/skills/meio/SKILL.md"), "---\nname: meio\ndescription: x\n---\n");
    manifestoNoDisco("meio", "nome: Meio\nslug: meio\npasta: meio/\nskill: /meio\npasta_criada: true\n");
    const r = await m.pedir("DELETE", "/api/apps/meio");
    expect(r.status).toBe(200);
    expect(caminhos(r)).toEqual([".claude/skills/meio", ".lifeos/apps/meio", "meio"]);
    expect(r.corpo.notas).toBe(1);
    // e um YAML que nem abre
    manifestoNoDisco("ilegivel", "nome: [\n");
    expect((await m.pedir("DELETE", "/api/apps/ilegivel")).status).toBe(200);
    expect(existsSync(join(m.cofre, ".lifeos/apps/ilegivel"))).toBe(false);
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

  it("depois de ler de um conector, a lixeira de uma pasta ou de um app espera o ok (uma nota, não)", async () => {
    const e = ex("voce");
    const lixo = (tipo: string) => decidirNaExecucao(e, "mcp__lifeos__lixeira", { tipo, alvo: "clima" }, m.cofre).veredito;
    expect(lixo("app")).toBe("liberar");
    const h = criarGanchos({ raiz: m.cofre, ex: e, ctx: { servicos: new Map() }, emitir: () => {} }).PreToolUse![0]!.hooks[0]!;
    const pre = (tool_name: string, id: string) =>
      h({ hook_event_name: "PreToolUse", session_id: "s", transcript_path: "", cwd: m.cofre, tool_name, tool_input: {}, tool_use_id: id } as never, id, { signal: new AbortController().signal });
    await pre("mcp__lifeos__entregar", "u0");
    expect(e.leuDeFora).toBeFalsy();
    expect(await pre("mcp__claude_ai_Gmail__search_threads", "u1")).toEqual({});
    expect(e.leuDeFora).toBe(true);
    expect(lixo("app")).toBe("esperar");
    expect(lixo("pasta")).toBe("esperar");
    expect(lixo("nota")).toBe("liberar");
    expect(trazConteudoDeFora("WebFetch")).toBe(true);
    expect(trazConteudoDeFora("mcp__lifeos__lixeira")).toBe(false);
  });
});

describe("revisão de 30/11: numa sugestão, a lixeira e as que mudam o LifeOS esperam o ok", () => {
  it("sugestao: NUNCA_LIVRES esperam; o resto segue como antes", () => {
    const c = { livre: [], aprovacao: [], nunca: [] };
    for (const f of ["mcp__lifeos__lixeira", "mcp__lifeos__app_registrar", "mcp__lifeos__skill_gravar", "mcp__lifeos__regra_ensinar"]) {
      expect(decidirCom("sugestao", f, c).veredito, f).toBe("esperar");
      expect(decidirCom("voce", f, c).veredito, f).toBe("liberar");
    }
    expect(decidirCom("sugestao", "mcp__lifeos__entregar", c).veredito).toBe("liberar");
    expect(decidirCom("sugestao", "mcp__claude_ai_Gmail__create_draft", c).veredito).toBe("liberar");
  });
});
