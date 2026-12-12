import type { HookInput, Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  alterarApp,
  comPreviaDaAlteracao,
  conferirAlteracao,
  conferirConsulta,
  consultarApp,
  esquemaDoApp,
  exigirAppSqlite,
  listarAppsDoClaude,
  previaDaAlteracao,
  tabelaDoComando,
} from "../../ponte/src/apps/claude-app.ts";
import { migrarBancoDoApp, pastasDoApp } from "../../ponte/src/apps/dados-app.ts";
import { decidirCom } from "../../ponte/src/contrato/aprovacao.ts";
import type { EventoDoMotor, ExecucaoEmCurso, Origem, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { Aprovacoes } from "../../ponte/src/execucoes/aprovacoes.ts";
import { rascunhoDaAcao } from "../../ponte/src/execucoes/forma.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { montarAppend } from "../../ponte/src/motor/claude/prompt.ts";
import { decidirNaExecucao } from "../../ponte/src/motor/claude/trava.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";

/**
 * Onda 5.1, o Claude dentro dos apps (docs/reestruturacao/spec.md §6.1): app_esquema, app_consultar (só leitura, até
 * 500 linhas, tempo máximo) e app_alterar (numa transação; em Aprovações fora de um pedido seu, com a prévia), o prompt
 * com os apps instalados e o fluxo pelo motor falso. Tudo em pastas temporárias; nenhuma chamada a modelo.
 */

const AQUI = dirname(fileURLToPath(import.meta.url));
const fixture = (nome: string) => JSON.parse(readFileSync(join(AQUI, "fixtures", "motor-claude", `${nome}.json`), "utf8")) as SDKMessage[];

let raiz: string;
let pastaDosApps: string;
let pastaDeDados: string;
const contrato = (slug: string, nome: string, banco = "sqlite") =>
  JSON.stringify({ contrato: 1, slug, nome, descricao: `O app ${nome}.`, dados: { banco, arquivos: false } });

function instalar(slug: string, nome: string, banco = "sqlite", itens: string[] = []) {
  const pasta = join(pastaDosApps, slug);
  mkdirSync(join(pasta, "servidor", "migracoes"), { recursive: true });
  writeFileSync(join(pasta, "lifeos-app.json"), contrato(slug, nome, banco));
  writeFileSync(join(pasta, "servidor", "migracoes", "001-itens.sql"), "CREATE TABLE itens (id INTEGER PRIMARY KEY AUTOINCREMENT, texto TEXT NOT NULL, criado_em TEXT NOT NULL);");
  if (banco !== "sqlite") return;
  const p = pastasDoApp(pastaDeDados, slug);
  mkdirSync(p.dados, { recursive: true });
  migrarBancoDoApp(pasta, p.banco);
  const db = new DatabaseSync(p.banco);
  for (const t of itens) db.prepare("INSERT INTO itens (texto, criado_em) VALUES (?, ?)").run(t, "2026-12-12T10:00:00Z");
  db.close();
}
const textos = () => {
  const db = new DatabaseSync(pastasDoApp(pastaDeDados, "exemplo").banco, { readOnly: true });
  try {
    return (db.prepare("SELECT texto FROM itens ORDER BY id").all() as Array<{ texto: string }>).map((r) => r.texto);
  } finally {
    db.close();
  }
};
const pastas = () => ({ pastaDosApps, pastaDeDados });

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-claude-app-"));
  pastaDosApps = join(raiz, "apps");
  pastaDeDados = join(raiz, "dados");
  instalar("exemplo", "Exemplo", "sqlite", ["comprar pão", "regar as plantas", "ligar para a Ana"]);
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe("o SQL que cada ferramenta aceita", () => {
  it("app_consultar: só SELECT, WITH … SELECT e PRAGMA table_info; um comando por vez", () => {
    for (const ok of ["SELECT count(*) FROM itens", "select * from itens;", "WITH x AS (SELECT 1) SELECT * FROM x", "PRAGMA table_info(itens)", 'PRAGMA table_info("itens")', "SELECT 'a;b' AS t -- um ; no comentário"])
      expect(() => conferirConsulta(ok), ok).not.toThrow();
    for (const nao of [
      "DELETE FROM itens",
      "UPDATE itens SET texto = 'x'",
      "INSERT INTO itens (texto) VALUES ('x')",
      "DROP TABLE itens",
      "SELECT 1; DELETE FROM itens",
      "WITH x AS (SELECT 1) DELETE FROM itens",
      "PRAGMA writable_schema = ON",
      "ATTACH DATABASE '/etc/x' AS y",
      "",
    ])
      expect(() => conferirConsulta(nao), nao).toThrow();
  });

  it("app_alterar: um INSERT, UPDATE ou DELETE, sem RETURNING, fora das tabelas internas", () => {
    expect(conferirAlteracao("DELETE FROM itens WHERE texto = 'comprar pão';")).toMatchObject({ tipo: "DELETE", tabela: "itens" });
    expect(conferirAlteracao('UPDATE OR IGNORE "itens" SET texto = \'x\'')).toMatchObject({ tipo: "UPDATE", tabela: "itens" });
    expect(conferirAlteracao("INSERT INTO main.itens (texto, criado_em) VALUES ('a', 'b')")).toMatchObject({ tipo: "INSERT", tabela: "itens" });
    expect(tabelaDoComando("REPLACE INTO [itens] VALUES (1)")).toBe("itens");
    for (const nao of ["SELECT 1", "DROP TABLE itens", "DELETE FROM itens RETURNING *", "DELETE FROM _migracoes", "DELETE FROM itens; DELETE FROM itens", "CREATE TABLE x (a)"])
      expect(() => conferirAlteracao(nao), nao).toThrow();
  });
});

describe("as operações sobre o banco do app", () => {
  it("lista os apps instalados e o esquema (tabelas, colunas, linhas; sem _migracoes)", () => {
    instalar("planta", "Plantas", "tinydb");
    expect(listarAppsDoClaude(pastas()).map((a) => [a.slug, a.banco])).toEqual([["exemplo", "sqlite"], ["planta", "tinydb"]]);
    const t = esquemaDoApp(exigirAppSqlite(pastas(), "exemplo"));
    expect(t).toEqual([
      {
        nome: "itens",
        tipo: "table",
        linhas: 3,
        colunas: [
          { nome: "id", tipo: "INTEGER", chave: true, obrigatoria: false },
          { nome: "texto", tipo: "TEXT", chave: false, obrigatoria: true },
          { nome: "criado_em", tipo: "TEXT", chave: false, obrigatoria: true },
        ],
      },
    ]);
  });

  it("TinyDB e Postgres: ainda só SQLite; app que não existe ou sem banco: o motivo", () => {
    instalar("planta", "Plantas", "tinydb");
    instalar("caixa", "Caixa", "postgres");
    expect(() => exigirAppSqlite(pastas(), "planta")).toThrow(/ainda só SQLite/);
    expect(() => exigirAppSqlite(pastas(), "caixa")).toThrow(/ainda só SQLite/);
    expect(() => exigirAppSqlite(pastas(), "nada")).toThrow(/Não há app plugin nada instalado \(os instalados: caixa, exemplo, planta\)/);
  });

  it("app_consultar lê no banco aberto só para leitura, até 500 linhas", async () => {
    const app = exigirAppSqlite(pastas(), "exemplo");
    expect(await consultarApp(app, "SELECT count(*) AS n FROM itens")).toEqual({ colunas: ["n"], linhas: [{ n: 3 }], cortada: false });
    const muitas = await consultarApp(app, "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c LIMIT 800) SELECT x FROM c");
    expect(muitas.linhas).toHaveLength(500);
    expect(muitas.cortada).toBe(true);
    const info = await consultarApp(app, "PRAGMA table_info(itens)");
    expect(info.linhas.map((l) => l.name)).toEqual(["id", "texto", "criado_em"]);
    // escrita nunca passa, nem pela conferência nem pelo banco
    await expect(consultarApp(app, "DELETE FROM itens")).rejects.toThrow(/só lê/);
    expect(textos()).toHaveLength(3);
  });

  it("app_consultar tem tempo máximo: a consulta presa é interrompida", async () => {
    const app = exigirAppSqlite(pastas(), "exemplo");
    const antes = Date.now();
    await expect(consultarApp(app, "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) SELECT count(*) FROM c", { tempoMs: 400 })).rejects.toThrow(/tempo máximo/);
    expect(Date.now() - antes).toBeLessThan(3000);
  });

  it("a prévia mostra as linhas afetadas sem mudar nada; app_alterar grava numa transação", () => {
    const app = exigirAppSqlite(pastas(), "exemplo");
    const apagar = previaDaAlteracao(app, "DELETE FROM itens WHERE texto = 'comprar pão'");
    expect(apagar).toMatchObject({ tipo: "DELETE", tabela: "itens", afetadas: 1, linhas: [{ id: 1, texto: "comprar pão" }] });
    const mudar = previaDaAlteracao(app, "UPDATE itens SET texto = texto || '!' WHERE id <= 2");
    expect(mudar.antes?.map((l) => l.texto)).toEqual(["comprar pão", "regar as plantas"]);
    expect(mudar.linhas.map((l) => l.texto)).toEqual(["comprar pão!", "regar as plantas!"]);
    expect(textos()).toEqual(["comprar pão", "regar as plantas", "ligar para a Ana"]);

    const r = alterarApp(app, "DELETE FROM itens WHERE texto = 'comprar pão'");
    expect(r).toMatchObject({ tipo: "DELETE", afetadas: 1 });
    expect(textos()).toEqual(["regar as plantas", "ligar para a Ana"]);
    // um comando que falha não deixa nada pela metade
    expect(() => alterarApp(app, "UPDATE itens SET texto = NULL")).toThrow(/SQLite recusou/);
    expect(textos()).toEqual(["regar as plantas", "ligar para a Ana"]);
  });

  it("Aprovações recebe a entrada com o nome do app e a prévia em texto (e o rascunho com o SQL)", () => {
    const e = comPreviaDaAlteracao(pastas(), { slug: "exemplo", sql: "DELETE FROM itens WHERE texto = 'comprar pão'" });
    expect(e).toMatchObject({ slug: "exemplo", app: "Exemplo" });
    expect(e.previa).toContain("1 linha(s) vão sair");
    expect(e.previa).toContain("1 | comprar pão | 2026-12-12T10:00:00Z");
    expect(rascunhoDaAcao("mcp__lifeos__app_alterar", e)).toMatch(/^DELETE FROM itens .*\n\nApp Exemplo/s);
    expect(comPreviaDaAlteracao(pastas(), { slug: "exemplo", sql: "DROP TABLE itens" }).previa).toMatch(/^Não deu para montar a prévia/);
    expect(textos()).toHaveLength(3);
  });
});

describe("quem para em Aprovações", () => {
  const ex = (origem: Origem, extra: Partial<ExecucaoEmCurso> = {}): ExecucaoEmCurso => ({
    execucao: { id: "e1", titulo: "t", fluxo: "pedido avulso", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "x", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: ["mcp__lifeos__*"], aprovacao: [], nunca: [] },
    ...extra,
  });
  const v = (e: ExecucaoEmCurso, f: string) => decidirNaExecucao(e, f, { slug: "exemplo", sql: "x" }, raiz).veredito;

  it("app_esquema e app_consultar são livres; app_alterar é livre só num pedido seu, e espera depois de ler conector", () => {
    for (const o of ["voce", "sugestao", "rotina", "tarefa"] as const) {
      expect(v(ex(o), "mcp__lifeos__app_esquema"), o).toBe("liberar");
      expect(v(ex(o), "mcp__lifeos__app_consultar"), o).toBe("liberar");
      expect(v(ex(o), "mcp__lifeos__app_alterar"), o).toBe(o === "voce" ? "liberar" : "esperar");
    }
    expect(v(ex("voce", { leuDeConector: true }), "mcp__lifeos__app_alterar")).toBe("esperar");
    expect(v(ex("voce", { leuDeConector: true }), "mcp__lifeos__app_consultar")).toBe("liberar");
  });

  it("a pasta dos apps se lê em qualquer origem (sem .env nem .git); escrever lá segue fora do cofre", () => {
    const amb = { raizDoCofre: join(raiz, "cofre"), pastasDeLeitura: [pastaDosApps] };
    const c = { livre: [], aprovacao: [], nunca: [] };
    for (const o of ["voce", "rotina"] as const) {
      expect(decidirCom(o, "Read", c, { file_path: join(pastaDosApps, "exemplo/spec/indice.md") }, amb).veredito).toBe("liberar");
      expect(decidirCom(o, "Grep", c, { pattern: "x", path: join(pastaDosApps, "exemplo") }, amb).veredito).toBe("liberar");
      expect(decidirCom(o, "Read", c, { file_path: join(pastaDosApps, "exemplo/.env") }, amb).veredito).toBe("negar");
      expect(decidirCom(o, "Write", c, { file_path: join(pastaDosApps, "exemplo/x.ts"), content: "x" }, amb).veredito).toBe("negar");
    }
    expect(decidirCom("rotina", "Read", c, { file_path: join(raiz, "../fora.txt") }, amb).veredito).toBe("negar");
  });
});

// ------------------------------------------------------------------ pelo motor falso

function execucao(origem: Origem, pedido: string): ExecucaoEmCurso {
  return {
    execucao: { id: "x9", titulo: pedido, fluxo: "pedido avulso", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido, modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
  };
}

type Resultado = { content: Array<{ text: string }>; isError?: boolean };

/** Chama uma ferramenta do servidor lifeos como o Claude Code: o gancho PreToolUse decide, e o handler roda. */
async function usar(o: Options, nome: string, entrada: Record<string, unknown>, id: string): Promise<Resultado> {
  const pre = o.hooks!.PreToolUse![0]!.hooks[0]!;
  const input = { session_id: "s", transcript_path: "/t", cwd: "/c", hook_event_name: "PreToolUse", tool_name: `mcp__lifeos__${nome}`, tool_input: entrada, tool_use_id: id } as HookInput;
  const r = (await pre(input, id, { signal: o.abortController!.signal })) as { hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string; updatedInput?: Record<string, unknown> } };
  if (r.hookSpecificOutput?.permissionDecision === "deny") return { content: [{ text: r.hookSpecificOutput.permissionDecisionReason ?? "negado" }], isError: true };
  const ferramentas = (o.mcpServers!.lifeos as unknown as { instance: { _registeredTools: Record<string, { handler: (a: unknown, x: unknown) => Promise<Resultado> }> } }).instance._registeredTools;
  return ferramentas[nome]!.handler(r.hookSpecificOutput?.updatedInput ?? entrada, {});
}

async function coletar(it: AsyncIterable<EventoDoMotor>) {
  const ev: EventoDoMotor[] = [];
  for await (const e of it) ev.push(e);
  return ev;
}

describe("o fluxo pelo motor falso", () => {
  const configurar = () =>
    lerConfig({ LIFEOS_PORTA: "9383", LIFEOS_COFRE: join(raiz, "cofre"), LIFEOS_DADOS: pastaDeDados, LIFEOS_CONFIG: join(raiz, "config"), LIFEOS_APPS_PASTA: pastaDosApps, LIFEOS_MOTOR: "simulado" });

  it('"quantos itens tem no app Exemplo?" vira app_esquema + app_consultar, e o prompt lista o app', async () => {
    mkdirSync(join(raiz, "cofre"), { recursive: true });
    const respostas: Record<string, string> = {};
    let opcoes: Options | undefined;
    const query: FuncaoQuery = ({ options }) =>
      (async function* () {
        opcoes = options!;
        const [init] = fixture("planejar-semana");
        yield init!;
        respostas.esquema = (await usar(options!, "app_esquema", { slug: "exemplo" }, "t1")).content[0]!.text;
        const r = await usar(options!, "app_consultar", { slug: "exemplo", sql: "SELECT count(*) AS n FROM itens" }, "t2");
        expect(r.isError).toBeUndefined();
        respostas.consulta = r.content[0]!.text;
        yield fixture("planejar-semana").find((m) => m.type === "result")!;
      })();
    const servicos: ServicosDoMotor = { pedirAprovacao: vi.fn(async () => ({ aprovado: true })), perguntar: vi.fn(async () => ({})) };
    const motor = new MotorClaude({ ctx: { config: configurar(), servicos: new Map() }, query, arquivoDeEstado: null });
    await coletar(motor.executar(execucao("voce", "quantos itens tem no app Exemplo?"), new AbortController().signal, servicos));
    const append = (opcoes!.systemPrompt as { append: string }).append;
    expect(append).toContain("# Apps instalados");
    expect(append).toContain("- Exemplo (`exemplo`): O app Exemplo. Banco: SQLite.");
    expect(respostas.esquema).toContain("tabela itens: 3 linha(s). Colunas: id INTEGER (chave), texto TEXT (obrigatória), criado_em TEXT (obrigatória)");
    expect(respostas.consulta).toBe("1 linha(s).\nn\n3");
    expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
  });

  it("num pedido seu, app_alterar apaga na hora; numa rotina, para em Aprovações com a prévia e só apaga depois do ok", async () => {
    mkdirSync(join(raiz, "cofre"), { recursive: true });
    const config = configurar();
    // a ponte de verdade das Aprovações, com um núcleo mínimo
    const db = abrirBanco(join(raiz, "lifeos.db"));
    db.exec("PRAGMA foreign_keys = OFF"); // sem a tabela de execuções preenchida: só as Aprovações
    const ctx = { config, db, eventos: { emitir() {}, mudou() {} }, servicos: new Map() } as never;
    const nucleo = { obter: () => undefined, registrar() {}, parou() {}, recusou() {}, decisaoPrevia: () => undefined };
    const aprovacoes = new Aprovacoes(ctx, nucleo, { obter: () => undefined, gravarDecisao: async () => {} } as never, { criar() {} } as never);

    const rodar = async (origem: Origem, sql: string, decidir?: (id: string) => void) => {
      let resposta: Resultado | undefined;
      const query: FuncaoQuery = ({ options }) =>
        (async function* () {
          yield fixture("planejar-semana")[0]!;
          resposta = await usar(options!, "app_alterar", { slug: "exemplo", sql }, "t1");
          yield fixture("planejar-semana").find((m) => m.type === "result")!;
        })();
      const ex = execucao(origem, "apaga o item comprar pão");
      const servicos: ServicosDoMotor = {
        pedirAprovacao: vi.fn((f, e, s) => {
          const p = aprovacoes.criarEEsperar(ex.execucao, f, e, s);
          // a aprovação já está gravada quando criarEEsperar volta a promessa
          decidir?.(aprovacoes.listar({ estado: "pendente" })[0]!.id);
          return p;
        }),
        perguntar: vi.fn(async () => ({})),
      };
      const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
      await coletar(motor.executar(ex, new AbortController().signal, servicos));
      return { resposta: resposta!, servicos };
    };

    const voce = await rodar("voce", "DELETE FROM itens WHERE texto = 'comprar pão'");
    expect(voce.servicos.pedirAprovacao).not.toHaveBeenCalled();
    expect(voce.resposta.content[0]!.text).toMatch(/^Feito no app Exemplo, tabela itens: 1 linha\(s\) saíram\./);
    expect(textos()).toEqual(["regar as plantas", "ligar para a Ana"]);

    let vista: { entrada: Record<string, unknown>; rascunho: string | null } | undefined;
    const rotina = await rodar("rotina", "DELETE FROM itens WHERE texto = 'ligar para a Ana'", (id) => {
      const ap = aprovacoes.obter(id)!;
      vista = { entrada: ap.entrada, rascunho: ap.rascunho };
      // enquanto espera, nada mudou
      expect(textos()).toEqual(["regar as plantas", "ligar para a Ana"]);
      setTimeout(() => aprovacoes.decidir(id, { decisao: "aprovar" }), 10);
    });
    expect(rotina.servicos.pedirAprovacao).toHaveBeenCalledOnce();
    expect(vista!.entrada).toMatchObject({ slug: "exemplo", app: "Exemplo" });
    expect(vista!.entrada.previa).toContain("3 | ligar para a Ana");
    expect(vista!.rascunho).toContain("1 linha(s) vão sair");
    expect(rotina.resposta.isError).toBeUndefined();
    expect(textos()).toEqual(["regar as plantas"]);
    db.close();
  });
});

describe("o prompt", () => {
  it("sem apps, sem a seção; com apps, nome, slug, descrição e banco", () => {
    const ex = execucao("voce", "oi");
    expect(montarAppend(ex)).not.toContain("# Apps instalados");
    instalar("caixa", "Caixa", "postgres");
    const append = montarAppend(ex, listarAppsDoClaude(pastas()));
    expect(append).toContain("- Caixa (`caixa`): O app Caixa. Banco: postgres (ainda só SQLite nas ferramentas).");
    expect(append).toContain("mcp__lifeos__app_esquema");
  });
});
