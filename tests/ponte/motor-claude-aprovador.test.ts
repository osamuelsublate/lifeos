import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { decidir } from "../../ponte/src/contrato/aprovacao.ts";

const RAIZ = realpathSync(mkdtempSync(join(tmpdir(), "lifeos-aprov-")));
const FORA = realpathSync(mkdtempSync(join(tmpdir(), "lifeos-aprov-fora-")));
mkdirSync(join(RAIZ, "ideias"), { recursive: true });
writeFileSync(join(FORA, "segredo.md"), "x");
symlinkSync(FORA, join(RAIZ, "atalho"));
afterAll(() => {
  rmSync(RAIZ, { recursive: true, force: true });
  rmSync(FORA, { recursive: true, force: true });
});
import type { ColunasDePermissao, DecisaoDeAprovacao, ExecucaoEmCurso, Origem, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { criarAprovador, Licencas, respostaDoUsuario } from "../../ponte/src/motor/claude/aprovador.ts";

const colunas: ColunasDePermissao = {
  livre: ["mcp__claude_ai_Google_Calendar__list_events"],
  aprovacao: ["mcp__claude_ai_Gmail__send_message"],
  nunca: ["mcp__claude_ai_Banco__transferir"],
};
const FERRAMENTA = {
  livre: "mcp__claude_ai_Google_Calendar__list_events",
  aprovacao: "mcp__claude_ai_Gmail__send_message",
  nunca: "mcp__claude_ai_Banco__transferir",
  publicar: "mcp__lifeos__publicar_artefato",
} as const;

function execucao(origem: Origem): ExecucaoEmCurso {
  return {
    execucao: { id: "x1", titulo: "t", fluxo: "/rascunho", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "oi", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas,
  };
}

function dubles(decisao: DecisaoDeAprovacao = { aprovado: true }) {
  const servicos: ServicosDoMotor = {
    pedirAprovacao: vi.fn(async () => decisao),
    perguntar: vi.fn(async () => ({ answers: { "Qual formato?": "Resumo" } })),
  };
  const avisos = { aoPerguntar: vi.fn(), aoPedirAprovacao: vi.fn(), aoDecidir: vi.fn() };
  return { servicos, avisos };
}

const opcoes = (toolUseID = "toolu_1") => ({ signal: new AbortController().signal, toolUseID, requestId: "r1" });
const entrada = { subject: "Orçamento", to: "alguem@example.com" };

describe("motor-claude: canUseTool com a tabela de origens (usa decidir)", () => {
  for (const origem of ["voce", "sugestao", "rotina", "tarefa"] as const) {
    for (const col of ["livre", "aprovacao", "nunca", "publicar"] as const) {
      const ferramenta = FERRAMENTA[col];
      const esperado = decidir(origem, ferramenta, colunas);
      it(`${origem} × ${col} → ${esperado}`, async () => {
        const { servicos, avisos } = dubles();
        const r = await criarAprovador(execucao(origem), RAIZ, servicos, avisos, new Licencas())(ferramenta, entrada, opcoes());
        if (esperado === "negar") {
          expect(r).toEqual({ behavior: "deny", message: "Bloqueado para esta skill." });
          expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
        } else if (esperado === "liberar") {
          expect(r).toEqual({ behavior: "allow", updatedInput: entrada });
          expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
        } else {
          expect(servicos.pedirAprovacao).toHaveBeenCalledWith(ferramenta, entrada, expect.any(AbortSignal));
          expect(avisos.aoPedirAprovacao).toHaveBeenCalledWith("toolu_1", ferramenta, entrada, expect.any(String));
          expect(avisos.aoDecidir).toHaveBeenCalledWith("toolu_1", true, undefined);
          expect(r).toEqual({ behavior: "allow", updatedInput: entrada });
        }
      });
    }
  }

  it("publicar artefato sempre espera, mesmo pedido pela pessoa e mesmo com mcp__lifeos__* em livre", async () => {
    const { servicos, avisos } = dubles();
    const ex = execucao("voce");
    ex.colunas = { ...colunas, livre: ["mcp__lifeos__*"] };
    const licencas = new Licencas();
    const pub = { slug: "gastos", html: "<p>revisado</p>" };
    await criarAprovador(ex, RAIZ, servicos, avisos, licencas)(FERRAMENTA.publicar, pub, opcoes());
    expect(servicos.pedirAprovacao).toHaveBeenCalledOnce();
    expect(avisos.aoPedirAprovacao.mock.calls[0]![3]).toBe("Publicar o artefato: gastos");
    // aprovada: concede uma licença para este HTML, que o handler gasta
    expect(licencas.gastar(FERRAMENTA.publicar, { ...pub, html: "<p>outro</p>" })).toBe(false);
    expect(licencas.gastar(FERRAMENTA.publicar, pub)).toBe(true);
    expect(licencas.gastar(FERRAMENTA.publicar, pub)).toBe(false);
  });

  it("aprovar com edição: a entrada editada é a que roda", async () => {
    const editada = { ...entrada, subject: "Orçamento revisado" };
    const { servicos, avisos } = dubles({ aprovado: true, entradaEditada: editada });
    const r = await criarAprovador(execucao("rotina"), RAIZ, servicos, avisos, new Licencas())(FERRAMENTA.aprovacao, entrada, opcoes());
    expect(r).toEqual({ behavior: "allow", updatedInput: editada });
  });

  it("recusado: nega com a nota e não concede licença de publicar", async () => {
    const { servicos, avisos } = dubles({ aprovado: false, nota: "tem o endereço" });
    const licencas = new Licencas();
    const r = await criarAprovador(execucao("voce"), RAIZ, servicos, avisos, licencas)(FERRAMENTA.publicar, { slug: "x", html: "<p>x</p>" }, opcoes());
    expect(r).toEqual({ behavior: "deny", message: "Recusado pela pessoa: tem o endereço" });
    expect(avisos.aoDecidir).toHaveBeenCalledWith("toolu_1", false, "tem o endereço");
    expect(licencas.gastar(FERRAMENTA.publicar, { slug: "x", html: "<p>x</p>" })).toBe(false);
  });

  it("AskUserQuestion vai para servicos.perguntar e volta como { questions, answers }", async () => {
    const { servicos, avisos } = dubles();
    const questions = [{ question: "Qual formato?", header: "Formato", options: [{ label: "Resumo", description: "curto" }, { label: "Detalhado", description: "longo" }], multiSelect: false }];
    const r = await criarAprovador(execucao("voce"), RAIZ, servicos, avisos, new Licencas())("AskUserQuestion", { questions }, opcoes("toolu_q"));
    expect(avisos.aoPerguntar).toHaveBeenCalledWith("toolu_q", questions);
    expect(servicos.perguntar).toHaveBeenCalledWith(questions, expect.any(AbortSignal));
    expect(r).toEqual({ behavior: "allow", updatedInput: { questions, answers: { "Qual formato?": "Resumo" } } });
    expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
  });

  it("AskUserQuestion sem resposta nega com uma instrução para seguir", async () => {
    const { servicos, avisos } = dubles();
    (servicos.perguntar as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const r = await criarAprovador(execucao("rotina"), RAIZ, servicos, avisos, new Licencas())("AskUserQuestion", { questions: [] }, opcoes());
    expect(r.behavior).toBe("deny");
  });

  describe("com caminho na entrada (a trava de decidirCom, com o caminho real)", () => {
    const negar = async (origem: Origem, ferramenta: string, entrada: Record<string, unknown>, ex = execucao(origem)) => {
      const { servicos, avisos } = dubles();
      const r = await criarAprovador(ex, RAIZ, servicos, avisos, new Licencas())(ferramenta, entrada, opcoes());
      expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
      return r;
    };
    for (const origem of ["voce", "sugestao", "rotina", "tarefa"] as const) {
      // num pedido seu, o terminal é livre e os arquivos valem fora do cofre (apps de projeto, docs/apps-projeto.md)
      if (origem === "voce")
        it("voce: Read fora do cofre (e por um link que aponta para fora) é liberado", async () => {
          const { servicos, avisos } = dubles();
          const aprovador = criarAprovador(execucao(origem), RAIZ, servicos, avisos, new Licencas());
          expect((await aprovador("Read", { file_path: join(FORA, "segredo.md") }, opcoes())).behavior).toBe("allow");
          expect((await aprovador("Read", { file_path: join(RAIZ, "atalho/segredo.md") }, opcoes())).behavior).toBe("allow");
          expect((await aprovador("Write", { file_path: "atalho/novo.md", content: "x" }, opcoes())).behavior).toBe("allow");
          expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
        });
      else {
        it(`${origem}: Read fora do cofre é negado, com o motivo`, async () => {
          const r = await negar(origem, "Read", { file_path: join(FORA, "segredo.md") });
          expect(r).toEqual({ behavior: "deny", message: expect.stringContaining("Fora do cofre") });
        });
        it(`${origem}: link simbólico dentro do cofre que aponta para fora é negado`, async () => {
          const r = await negar(origem, "Read", { file_path: join(RAIZ, "atalho/segredo.md") });
          expect(r).toEqual({ behavior: "deny", message: expect.stringContaining("Fora do cofre") });
          const w = await negar(origem, "Write", { file_path: "atalho/novo.md", content: "x" });
          expect(w.behavior).toBe("deny");
        });
      }
      it(`${origem}: escrever num CLAUDE.md é negado mesmo com Edit livre`, async () => {
        const ex = execucao(origem);
        ex.colunas = { ...colunas, livre: ["Edit(/**)"] };
        const r = await negar(origem, "Edit", { file_path: join(RAIZ, "email/CLAUDE.md"), old_string: "a", new_string: "b" }, ex);
        expect(r).toEqual({ behavior: "deny", message: expect.stringContaining("email/CLAUDE.md") });
      });
      it(`${origem}: Bash ${origem === "voce" ? "roda sem perguntar" : "para em Aprovações, mesmo em livre"}`, async () => {
        const ex = execucao(origem);
        ex.colunas = { ...colunas, livre: ["Bash"] };
        const { servicos, avisos } = dubles();
        const r = await criarAprovador(ex, RAIZ, servicos, avisos, new Licencas())("Bash", { command: "ls" }, opcoes());
        expect(r.behavior).toBe("allow");
        if (origem === "voce") expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
        else expect(servicos.pedirAprovacao).toHaveBeenCalledWith("Bash", { command: "ls" }, expect.anything());
      });
      // num pedido da pessoa (voce), apagar por conector para em Aprovações (não tem lixeira; revisão de 30/11); nos outros, nunca
      if (origem === "voce")
        it("voce: ferramenta de apagar de um conector pede a aprovação, mesmo livre", async () => {
          const ex = execucao(origem);
          ex.colunas = { ...colunas, livre: ["mcp__claude_ai_Google_Calendar__*"] };
          const { servicos, avisos } = dubles({ aprovado: false });
          const r = await criarAprovador(ex, RAIZ, servicos, avisos, new Licencas())("mcp__claude_ai_Google_Calendar__delete_event", { eventId: "e1" }, opcoes());
          expect(servicos.pedirAprovacao).toHaveBeenCalledWith("mcp__claude_ai_Google_Calendar__delete_event", { eventId: "e1" }, expect.anything());
          expect(r.behavior).toBe("deny");
        });
      if (origem !== "voce")
        it(`${origem}: ferramenta de apagar de um conector é negada`, async () => {
          const ex = execucao(origem);
          ex.colunas = { ...colunas, livre: ["mcp__claude_ai_Google_Calendar__*"] };
          const r = await negar(origem, "mcp__claude_ai_Google_Calendar__delete_event", { eventId: "e1" }, ex);
          expect(r).toEqual({ behavior: "deny", message: expect.stringContaining("não apaga por conta própria") });
        });
    }

    it("ler dentro do cofre por caminho relativo é livre", async () => {
      const { servicos, avisos } = dubles();
      const r = await criarAprovador(execucao("rotina"), RAIZ, servicos, avisos, new Licencas())("Read", { file_path: "ideias/sono.md" }, opcoes());
      expect(r).toEqual({ behavior: "allow", updatedInput: { file_path: "ideias/sono.md" } });
    });

    it("lote /aplicar-acoes: só as ferramentas MCP da lista; apagar só se a lista traz", async () => {
      const ex = execucao("voce");
      ex.execucao.fluxo = "/aplicar-acoes";
      ex.pedido.pedido = '/aplicar-acoes [{"id":"a-1","tipo":"evento_apagar"}]';
      ex.opcoes = { ferramentas: ["mcp__claude_ai_Google_Calendar__delete_event", "mcp__lifeos__acao_resultado"] };
      const { servicos, avisos } = dubles();
      const aprovar = criarAprovador(ex, RAIZ, servicos, avisos, new Licencas());
      expect(await aprovar("mcp__claude_ai_Google_Calendar__delete_event", { eventId: "e1" }, opcoes())).toEqual({ behavior: "allow", updatedInput: { eventId: "e1" } });
      expect((await aprovar("mcp__claude_ai_Gmail__send_message", entrada, opcoes())).behavior).toBe("deny");
    });
  });

  it("respostaDoUsuario aceita as formas da documentação", () => {
    expect(respostaDoUsuario({ "P?": ["A", "B"] })).toEqual({ answers: { "P?": ["A", "B"] } });
    expect(respostaDoUsuario({ answers: { "P?": "A" }, response: "outra coisa" })).toEqual({ answers: { "P?": "A" }, response: "outra coisa" });
    expect(respostaDoUsuario("livre")).toEqual({ answers: {}, response: "livre" });
    expect(respostaDoUsuario(undefined)).toBeNull();
  });
});
