import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import type { EventoDoMotor, ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, criarServidorLifeos } from "../../ponte/src/motor/claude/ferramentas.ts";
import { lerYaml } from "../../ponte/src/motor/claude/manifesto.ts";
import type { Executor } from "../../ponte/src/motor/claude/publicar.ts";

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-ferr-"));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const ex: ExecucaoEmCurso = {
  execucao: { id: "x42", titulo: "Publicar gastos", fluxo: "/publicar-artefato", origem: "voce", gatilho: "você", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
  pedido: { pedido: "/publicar-artefato gastos", modelo: "sonnet", contexto: [], anexos: [], origem: "voce" },
  colunas: { livre: [], aprovacao: [], nunca: [] },
};

function montar(servicos: Record<string, unknown> = {}, exec: Executor = vi.fn(async () => ({ stdout: "", stderr: "" }))) {
  const eventos: EventoDoMotor[] = [];
  const mudancas: unknown[] = [];
  const licencas = new Licencas();
  const lista = criarFerramentas({
    ctx: { servicos: new Map(Object.entries(servicos)), eventos: { mudou: (m) => mudancas.push(m) } },
    ex,
    raiz,
    emitir: (e) => eventos.push(...e),
    licencas,
    exec,
  });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  const chamar = (nome: string, args: Record<string, unknown>) => f[nome]!.handler(args as never, {});
  return { f, chamar, eventos, mudancas, licencas, exec };
}

const texto = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text).join("");

describe("motor-claude: o servidor MCP lifeos", () => {
  it("tem as ferramentas da §6.5 e publicar sempre pergunta (always_ask)", () => {
    const { f } = montar();
    expect(Object.keys(f).sort()).toEqual(
      ["acao_resultado", "app_registrar", "despublicar_artefato", "entregar", "notificar", "propor", "publicar_artefato", "tarefas_atualizar", "tarefas_criar"].sort(),
    );
    const s = criarServidorLifeos({ ctx: { servicos: new Map() }, ex, raiz, emitir: () => {}, licencas: new Licencas(), exec: vi.fn() });
    expect(s.type).toBe("sdk");
    expect(s.name).toBe("lifeos");
    expect(s.tools).toEqual([{ name: "publicar_artefato", permission_policy: "always_ask" }]);
  });

  it("entregar chama o serviço de entregas com a execução e emite o evento entrega", async () => {
    const criar = vi.fn(async () => ({ id: "2026-11-28-plano", caminho: "entregas/2026-11-28-plano.md" }));
    const { chamar, eventos } = montar({ entregas: { criar } });
    const r = await chamar("entregar", { tipo: "criado", titulo: "Pronto", resumo: "uma linha", md: "## x", onde: [["Abrir", "memoria/artefatos/gastos"]], artefato: "gastos" });
    expect(r.isError).toBeUndefined();
    expect(criar).toHaveBeenCalledWith({ execucao: "x42", tipo: "criado", titulo: "Pronto", resumo: "uma linha", md: "## x", onde: [["Abrir", "memoria/artefatos/gastos"]], artefato: "gastos" });
    expect(eventos).toEqual([{ tipo: "entrega", entrega: "2026-11-28-plano" }]);
  });

  it("serviço ausente vira erro claro para o Claude, sem lançar", async () => {
    const { chamar } = montar();
    for (const [nome, args] of [
      ["entregar", { tipo: "resposta", titulo: "a", resumo: "b", md: "c" }],
      ["notificar", { txt: "x" }],
      ["propor", { propostas: [{ tipo: "ligar", motivo: "m" }] }],
      ["tarefas_criar", { titulo: "Ligar" }],
      ["tarefas_atualizar", { id: "t-1", mudancas: { feita: true } }],
      ["acao_resultado", { id: "a-1", ok: true }],
    ] as const) {
      const r = await chamar(nome, args as Record<string, unknown>);
      expect(r.isError, nome).toBe(true);
      expect(texto(r)).toContain("ainda não está disponível");
    }
  });

  it("notificar, propor (com motivo), tarefas e acao_resultado chamam os dublês", async () => {
    const notificacoes = { criar: vi.fn() };
    const propostas = { criar: vi.fn(() => "p-1") };
    const tarefas = { criar: vi.fn(async () => ({ id: "t-0142" })), atualizar: vi.fn(async () => ({ id: "t-0142" })) };
    const acoes = { resultado: vi.fn(), enfileirar: vi.fn() };
    const { chamar } = montar({ notificacoes, propostas, tarefas, acoes });
    await chamar("notificar", { txt: "Teto a 80%" });
    expect(notificacoes.criar).toHaveBeenCalledWith({ txt: "Teto a 80%" });
    const p = await chamar("propor", { propostas: [{ tipo: "ligar", alvo: "ideias/sono.md", motivo: "falam de sono", dados: { com: "ideias/cafe.md" } }] });
    expect(propostas.criar).toHaveBeenCalledWith({ tipo: "ligar", alvo: "ideias/sono.md", motivo: "falam de sono", dados: { com: "ideias/cafe.md" }, execucao: "x42" });
    expect(texto(p)).toContain("p-1");
    await chamar("tarefas_criar", { titulo: "Ligar para o dentista", lista: "saude" });
    expect(tarefas.criar).toHaveBeenCalledWith({ titulo: "Ligar para o dentista", lista: "saude", criada_por: "x42" }, { tipo: "execucao", id: "x42", titulo: "Publicar gastos" });
    await chamar("tarefas_atualizar", { id: "t-0142", mudancas: { feita: true } });
    expect(tarefas.atualizar).toHaveBeenCalledWith("t-0142", { feita: true }, expect.objectContaining({ id: "x42" }));
    await chamar("acao_resultado", { id: "a-1", ok: false, erro: "evento não existe" });
    expect(acoes.resultado).toHaveBeenCalledWith({ id: "a-1", ok: false, erro: "evento não existe" });
  });

  const manifesto = {
    nome: "Leituras",
    slug: "leituras",
    icone: "book",
    categoria: "Estudos",
    descricao: "Os livros que leio.",
    pasta: "leituras/",
    skill: "/leituras",
    rotinas: ["leituras"],
    tela: [{ bloco: "cartoes-numero", cartoes: [{ rotulo: "Lendo", consulta: { contar: true } }] }, { bloco: "botao-skill", rotulo: "Sugerir", skill: "/leituras" }],
  };

  it("app_registrar valida e grava .lifeos/apps/<slug>/app.yaml", async () => {
    const { chamar, eventos, mudancas } = montar();
    const r = await chamar("app_registrar", { slug: "leituras", manifesto });
    expect(r.isError).toBeUndefined();
    const gravado = lerYaml(readFileSync(join(raiz, ".lifeos/apps/leituras/app.yaml"), "utf8"));
    expect(gravado).toMatchObject({ nome: "Leituras", pasta: "leituras/", skill: "/leituras", tela: [{ bloco: "cartoes-numero" }, { bloco: "botao-skill" }] });
    expect(eventos).toEqual([{ tipo: "arquivo", caminho: ".lifeos/apps/leituras/app.yaml", op: "criou" }]);
    expect(mudancas).toEqual([expect.objectContaining({ recurso: "apps", id: "leituras", op: "criou" })]);
  });

  it("app_registrar recusa bloco fora da biblioteca e diz o motivo; lê o arquivo quando só vem o slug", async () => {
    const { chamar } = montar();
    const r = await chamar("app_registrar", { slug: "leituras", manifesto: { ...manifesto, tela: [{ bloco: "grafico-pizza" }] } });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("tela.0.bloco");
    expect(existsSync(join(raiz, ".lifeos/apps/leituras/app.yaml"))).toBe(false);

    mkdirSync(join(raiz, ".lifeos/apps/leituras"), { recursive: true });
    writeFileSync(join(raiz, ".lifeos/apps/leituras/app.yaml"), "nome: Leituras\nslug: leituras\nicone: book\ncategoria: Estudos\ndescricao: x\npasta: leituras\nskill: leituras\ntela:\n  - bloco: texto\n");
    const ok = await chamar("app_registrar", { slug: "leituras" });
    expect(ok.isError).toBeUndefined();
    expect(lerYaml(readFileSync(join(raiz, ".lifeos/apps/leituras/app.yaml"), "utf8"))).toMatchObject({ pasta: "leituras/", skill: "/leituras" });
    const outro = await chamar("app_registrar", { slug: "outro", manifesto });
    expect(texto(outro)).toContain("não é o da pasta");
  });

  function artefato(versao = 2) {
    mkdirSync(join(raiz, "artefatos/gastos"), { recursive: true });
    writeFileSync(join(raiz, "artefatos/gastos/artefato.md"), `---\ntipo: artefato\ntitulo: Gastos de novembro\nformato: grafico\nversao: ${versao}\npublicado: false\n---\n## Compartilhado\n`);
    writeFileSync(join(raiz, `artefatos/gastos/v${versao}.html`), "<p>v</p>");
    writeFileSync(join(raiz, `artefatos/gastos/publico-v${versao}.html`), "<p>revisado</p>");
  }

  it("publicar_artefato sem a aprovação não publica nada", async () => {
    artefato();
    const { chamar, exec } = montar();
    const r = await chamar("publicar_artefato", { slug: "gastos", versao: 2 });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("Aprovações");
    expect(exec).not.toHaveBeenCalled();
  });

  it("publicar_artefato aprovado cria o gist secreto do retrato revisado e grava publicado + publicado_versao", async () => {
    artefato();
    const exec = vi.fn<Executor>(async () => ({ stdout: "- Creating gist publico-v2.html\nhttps://gist.github.com/fulano/abc123\n", stderr: "" }));
    const { chamar, licencas, mudancas } = montar({}, exec);
    licencas.conceder("mcp__lifeos__publicar_artefato");
    const r = await chamar("publicar_artefato", { slug: "gastos", versao: 2, arquivo: "artefatos/gastos/publico-v2.html", revisao: ["tirei o endereço"] });
    expect(r.isError).toBeUndefined();
    expect(texto(r)).toContain("https://gist.github.com/fulano/abc123");
    const [cmd, args] = exec.mock.calls[0]!;
    expect(cmd).toBe("gh");
    expect(args.slice(0, 3)).toEqual(["gist", "create", join(raiz, "artefatos/gastos/publico-v2.html")]);
    expect(args).not.toContain("--public");
    const fm = analisarNota(readFileSync(join(raiz, "artefatos/gastos/artefato.md"), "utf8")).fm;
    expect(fm.publicado).toBe("https://gist.github.com/fulano/abc123");
    expect(fm.publicado_versao).toBe(2);
    expect(mudancas).toEqual([expect.objectContaining({ recurso: "artefatos", id: "gastos" })]);
    // a licença foi gasta: uma segunda chamada não publica
    expect((await chamar("publicar_artefato", { slug: "gastos" })).isError).toBe(true);
  });

  it("publicar_artefato recusa retrato fora da pasta do artefato", async () => {
    artefato();
    const { chamar, licencas, exec } = montar();
    licencas.conceder("mcp__lifeos__publicar_artefato");
    const r = await chamar("publicar_artefato", { slug: "gastos", arquivo: "../../segredo.html" });
    expect(r.isError).toBe(true);
    expect(exec).not.toHaveBeenCalled();
  });

  it("despublicar_artefato apaga o gist e volta publicado para false", async () => {
    artefato();
    const caminho = join(raiz, "artefatos/gastos/artefato.md");
    writeFileSync(caminho, readFileSync(caminho, "utf8").replace("publicado: false", "publicado: https://gist.github.com/fulano/abc123\npublicado_versao: 2"));
    const exec = vi.fn<Executor>(async () => ({ stdout: "", stderr: "" }));
    const { chamar } = montar({}, exec);
    const r = await chamar("despublicar_artefato", { slug: "gastos" });
    expect(r.isError).toBeUndefined();
    expect(exec).toHaveBeenCalledWith("gh", ["gist", "delete", "https://gist.github.com/fulano/abc123", "--yes"], { cwd: raiz });
    const fm = analisarNota(readFileSync(caminho, "utf8")).fm;
    expect(fm.publicado).toBe(false);
    expect(fm.publicado_versao).toBeNull();
  });
});
