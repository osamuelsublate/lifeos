import { describe, expect, it, vi } from "vitest";
import { decidir } from "../../ponte/src/contrato/aprovacao.ts";
import type { ColunasDePermissao, DecisaoDeAprovacao, ExecucaoEmCurso, Origem, ServicosDoMotor } from "../../ponte/src/contrato/execucao.ts";
import { criarAprovador, Licencas, respostaDoUsuario } from "../../ponte/src/motor/claude/aprovador.ts";

const colunas: ColunasDePermissao = {
  livre: ["mcp__claude_ai_Google_Calendar__list_events"],
  aprovacao: ["mcp__claude_ai_Gmail__send_message"],
  nunca: ["mcp__claude_ai_Google_Calendar__delete_event"],
};
const FERRAMENTA = {
  livre: "mcp__claude_ai_Google_Calendar__list_events",
  aprovacao: "mcp__claude_ai_Gmail__send_message",
  nunca: "mcp__claude_ai_Google_Calendar__delete_event",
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
        const r = await criarAprovador(execucao(origem), servicos, avisos, new Licencas())(ferramenta, entrada, opcoes());
        if (esperado === "negar") {
          expect(r).toEqual({ behavior: "deny", message: expect.stringContaining("Nunca") });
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
    await criarAprovador(ex, servicos, avisos, licencas)(FERRAMENTA.publicar, { slug: "gastos" }, opcoes());
    expect(servicos.pedirAprovacao).toHaveBeenCalledOnce();
    expect(avisos.aoPedirAprovacao.mock.calls[0]![3]).toBe("Publicar o artefato: gastos");
    // aprovada: concede uma licença, que o handler gasta
    expect(licencas.gastar(FERRAMENTA.publicar)).toBe(true);
    expect(licencas.gastar(FERRAMENTA.publicar)).toBe(false);
  });

  it("aprovar com edição: a entrada editada é a que roda", async () => {
    const editada = { ...entrada, subject: "Orçamento revisado" };
    const { servicos, avisos } = dubles({ aprovado: true, entradaEditada: editada });
    const r = await criarAprovador(execucao("rotina"), servicos, avisos, new Licencas())(FERRAMENTA.aprovacao, entrada, opcoes());
    expect(r).toEqual({ behavior: "allow", updatedInput: editada });
  });

  it("recusado: nega com a nota e não concede licença de publicar", async () => {
    const { servicos, avisos } = dubles({ aprovado: false, nota: "tem o endereço" });
    const licencas = new Licencas();
    const r = await criarAprovador(execucao("voce"), servicos, avisos, licencas)(FERRAMENTA.publicar, { slug: "x" }, opcoes());
    expect(r).toEqual({ behavior: "deny", message: "Recusado pela pessoa: tem o endereço" });
    expect(avisos.aoDecidir).toHaveBeenCalledWith("toolu_1", false, "tem o endereço");
    expect(licencas.gastar(FERRAMENTA.publicar)).toBe(false);
  });

  it("AskUserQuestion vai para servicos.perguntar e volta como { questions, answers }", async () => {
    const { servicos, avisos } = dubles();
    const questions = [{ question: "Qual formato?", header: "Formato", options: [{ label: "Resumo", description: "curto" }, { label: "Detalhado", description: "longo" }], multiSelect: false }];
    const r = await criarAprovador(execucao("voce"), servicos, avisos, new Licencas())("AskUserQuestion", { questions }, opcoes("toolu_q"));
    expect(avisos.aoPerguntar).toHaveBeenCalledWith("toolu_q", questions);
    expect(servicos.perguntar).toHaveBeenCalledWith(questions, expect.any(AbortSignal));
    expect(r).toEqual({ behavior: "allow", updatedInput: { questions, answers: { "Qual formato?": "Resumo" } } });
    expect(servicos.pedirAprovacao).not.toHaveBeenCalled();
  });

  it("AskUserQuestion sem resposta nega com uma instrução para seguir", async () => {
    const { servicos, avisos } = dubles();
    (servicos.perguntar as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const r = await criarAprovador(execucao("rotina"), servicos, avisos, new Licencas())("AskUserQuestion", { questions: [] }, opcoes());
    expect(r.behavior).toBe("deny");
  });

  it("respostaDoUsuario aceita as formas da documentação", () => {
    expect(respostaDoUsuario({ "P?": ["A", "B"] })).toEqual({ answers: { "P?": ["A", "B"] } });
    expect(respostaDoUsuario({ answers: { "P?": "A" }, response: "outra coisa" })).toEqual({ answers: { "P?": "A" }, response: "outra coisa" });
    expect(respostaDoUsuario("livre")).toEqual({ answers: {}, response: "livre" });
    expect(respostaDoUsuario(undefined)).toBeNull();
  });
});
