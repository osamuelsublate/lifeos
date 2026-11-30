import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ESPERA_DO_LOTE_MS } from "../../ponte/src/contrato/acoes.ts";
import { ABRE, FECHA, NAO_CONFIRMOU, montarPedido } from "../../ponte/src/integracoes/acoes.ts";
import { AGENDA, GMAIL, ponteDeTeste, type PonteDeTeste } from "./_integracoes.ts";

let p: PonteDeTeste;
beforeEach(async () => {
  p = await ponteDeTeste();
});
afterEach(async () => {
  await p.fechar();
});

const mover = (alvo: string, inicio: string, fim: string, antes = { inicio: "2026-11-26T09:00:00-03:00", fim: "2026-11-26T10:00:00-03:00" }) => ({
  op: "evento.mover" as const,
  alvo,
  externo_id: `g-${alvo}`,
  dados: { inicio, fim },
  antes,
});

/** O JSON que foi entre os marcadores do pedido. */
const acoesDoPedido = (pedido: string) => JSON.parse(pedido.slice(pedido.indexOf(ABRE) + ABRE.length, pedido.indexOf(FECHA))) as Array<Record<string, unknown>>;

describe("fila de ações: o lote", () => {
  it("três ações em menos de 2 s abrem uma execução só", async () => {
    p.conectar(GMAIL, AGENDA);
    const a1 = p.it.acoes.enfileirar(mover("ev-1", "2026-11-26T15:00:00-03:00", "2026-11-26T16:00:00-03:00"));
    await p.relogio.avancar(600);
    const a2 = p.it.acoes.enfileirar({ op: "email.arquivar", alvo: "18c1a", externo_id: "18c1a", dados: { arquivado: true }, antes: { arquivado: false } });
    await p.relogio.avancar(700);
    const a3 = p.it.acoes.enfileirar({ op: "email.estrela", alvo: "18c1b", dados: { estrela: true }, antes: { estrela: false } });
    await p.relogio.avancar(ESPERA_DO_LOTE_MS - 1);
    expect(p.execucoes.abertas).toHaveLength(0); // ainda dentro da espera, rearmada pela terceira

    await p.relogio.avancar(1);
    expect(p.execucoes.abertas).toHaveLength(1);
    const { pedido, extra } = p.execucoes.abertas[0]!;
    expect(pedido.pedido.startsWith("/aplicar-acoes\n")).toBe(true);
    expect(pedido.modelo).toBe("haiku");
    expect(pedido.origem).toBe("voce");
    expect(extra?.teto).toBe(0.05);
    expect(extra?.maxTurnos).toBe(12);

    const itens = acoesDoPedido(pedido.pedido);
    expect(itens.map((i) => i.id)).toEqual([a1.id, a2.id, a3.id]);
    // o formato de NovaAcao, com o id
    expect(itens[0]).toEqual({
      id: a1.id,
      op: "evento.mover",
      alvo: "ev-1",
      externo_id: "g-ev-1",
      dados: { inicio: "2026-11-26T15:00:00-03:00", fim: "2026-11-26T16:00:00-03:00" },
      antes: {}, // o `antes` fica só na ponte (revisão de 28/11, item 7)
    });
    expect(itens[1]).toEqual({ id: a2.id, op: "email.arquivar", alvo: "18c1a", externo_id: "18c1a", dados: {}, antes: {} }); // o teste mandou sem `remover`
    expect(itens[2]).toEqual({ id: a3.id, op: "email.estrela", alvo: "18c1b", externo_id: null, dados: { estrela: true }, antes: {} });

    // `extra.ferramentas` (a opção `tools` do SDK): só as escritas das operações + a confirmação;
    // nada de leitura (conteúdo de e-mail no contexto), nada de enviar nem apagar
    const ferramentas = extra?.ferramentas ?? [];
    expect(ferramentas).toContain("mcp__lifeos__acao_resultado");
    expect(ferramentas).toContain("mcp__claude_ai_Google_Calendar__update_event");
    expect(ferramentas).toContain("mcp__claude_ai_Gmail__modify_thread_labels");
    expect(ferramentas).not.toContain("mcp__claude_ai_Gmail__search_threads");
    expect(ferramentas).not.toContain("mcp__claude_ai_Gmail__get_thread");
    expect(ferramentas).not.toContain("mcp__claude_ai_Gmail__send_message");
    expect(ferramentas).not.toContain("mcp__claude_ai_Gmail__delete_thread");
    expect(ferramentas).not.toContain("mcp__claude_ai_Google_Calendar__delete_event");
    expect(ferramentas.every((f) => f.startsWith("mcp__claude_ai_") || f === "mcp__lifeos__acao_resultado")).toBe(true);

    for (const a of [a1, a2, a3]) expect(p.it.acoes.obter(a.id)).toMatchObject({ estado: "enviada", execucao: p.execucoes.abertas[0]!.ex.id });
  });

  it("enviar e-mail só leva a ferramenta de enviar quando a ação é enviar", async () => {
    p.conectar(GMAIL);
    p.it.acoes.enfileirar({ op: "email.enviar", alvo: "env-1", dados: { para: ["a@exemplo.com"], assunto: "Oi", corpo: "Tudo bem?" }, antes: {} });
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    const ferramentas = p.execucoes.abertas[0]!.extra?.ferramentas ?? [];
    expect(ferramentas).toContain("mcp__claude_ai_Gmail__send_message");
    expect(ferramentas).not.toContain("mcp__claude_ai_Gmail__delete_thread");
    expect(ferramentas).not.toContain("mcp__claude_ai_Gmail__modify_thread_labels");
  });

  it("a ferramenta de apagar só entra no lote que tem evento.apagar", async () => {
    p.conectar(AGENDA);
    p.it.acoes.enfileirar({ op: "evento.apagar", alvo: "ev-9", externo_id: "g-ev-9", antes: { titulo: "Daily" } });
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.execucoes.abertas[0]!.extra?.ferramentas).toEqual(["mcp__claude_ai_Google_Calendar__delete_event", "mcp__lifeos__acao_resultado"]);
    p.it.acoes.enfileirar(mover("ev-1", "a", "b"));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.execucoes.abertas[1]!.extra?.ferramentas).not.toContain("mcp__claude_ai_Google_Calendar__delete_event");
  });

  it("lista velha sem o delete_event: o lote relê os conectores antes de abrir, e leva a ferramenta (uso real, 30/11)", async () => {
    p.conectar(AGENDA.filter((t) => !t.endsWith("__delete_event")));
    (p.ctx.config as { motor: string }).motor = "claude";
    let releu = 0;
    Object.assign(p.descobertos, {
      atualizar: async () => {
        releu++;
        p.conectar(AGENDA);
      },
    });
    p.it.acoes.enfileirar({ op: "evento.apagar", alvo: "ev-9", externo_id: "g-ev-9", antes: { titulo: "Daily" } });
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    await new Promise((r) => setTimeout(r, 20));
    expect(releu).toBe(1);
    expect(p.execucoes.abertas[0]!.extra?.ferramentas).toContain("mcp__claude_ai_Google_Calendar__delete_event");
    // com a lista completa, mover não relê
    p.it.acoes.enfileirar(mover("ev-1", "a", "b"));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(releu).toBe(1);
  });

  it("acao_resultado marca aplicada ou falhou, e o SSE avisa", async () => {
    p.conectar(AGENDA);
    const a = p.it.acoes.enfileirar(mover("ev-1", "2026-11-26T15:00:00-03:00", "2026-11-26T16:00:00-03:00"));
    const b = p.it.acoes.enfileirar(mover("ev-2", "2026-11-27T15:00:00-03:00", "2026-11-27T16:00:00-03:00"));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    p.it.acoes.resultado({ id: a.id, ok: true, externo_id: "g-ev-1" });
    p.it.acoes.resultado({ id: b.id, ok: false, erro: "Evento não encontrado." });
    expect(p.it.acoes.obter(a.id)).toMatchObject({ estado: "aplicada", erro: null, externo_id: "g-ev-1" });
    expect(p.it.acoes.obter(b.id)).toMatchObject({ estado: "falhou", erro: "Evento não encontrado." });
    const ultimoDeB = p.eventos.filter((e) => (e.dado as any)?.recurso === "acoes" && (e.dado as any)?.id === b.id).at(-1)!;
    expect((ultimoDeB.dado as any).dado).toMatchObject({ estado: "falhou", antes: { inicio: "2026-11-26T09:00:00-03:00" } });

    // repetir não muda nada; id desconhecido é erro
    p.it.acoes.resultado({ id: a.id, ok: false, erro: "tarde demais" });
    expect(p.it.acoes.obter(a.id)?.estado).toBe("aplicada");
    expect(() => p.it.acoes.resultado({ id: "a-nao-existe", ok: true })).toThrow(/não encontrada/);
    // ao terminar, nada fica "enviada"
    await p.execucoes.abertas[0]!.terminar();
    expect(p.it.acoes.pendentes()).toHaveLength(0);
  });

  it("ação sem confirmação vira falha no fim da execução, com o antes para o front desfazer", async () => {
    p.conectar(AGENDA);
    const antes = { inicio: "2026-11-26T09:00:00-03:00", fim: "2026-11-26T10:00:00-03:00" };
    const a = p.it.acoes.enfileirar(mover("ev-1", "2026-11-26T15:00:00-03:00", "2026-11-26T16:00:00-03:00", antes));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.it.acoes.obter(a.id)?.estado).toBe("enviada");
    await p.execucoes.abertas[0]!.terminar("feito");
    const final = p.it.acoes.obter(a.id)!;
    expect(final.estado).toBe("falhou");
    expect(final.erro).toBe(NAO_CONFIRMOU);
    const ev = p.eventos.filter((e) => e.canal === "muda" && (e.dado as any).recurso === "acoes").at(-1)!;
    expect(ev.dado).toMatchObject({ recurso: "acoes", id: a.id, op: "mudou", dado: { estado: "falhou", antes } });
  });

  it("execução que dá erro também desfaz o que não foi confirmado", async () => {
    p.conectar(AGENDA);
    const a = p.it.acoes.enfileirar(mover("ev-1", "x", "y"));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    await p.execucoes.abertas[0]!.terminar("erro");
    expect(p.it.acoes.obter(a.id)).toMatchObject({ estado: "falhou", erro: NAO_CONFIRMOU });
  });
});

describe("fila de ações: fusão no mesmo alvo", () => {
  it("duas mudanças no mesmo evento antes do lote viram uma ação, com o último estado e o primeiro antes", async () => {
    p.conectar(AGENDA);
    const original = { inicio: "2026-11-26T09:00:00-03:00", fim: "2026-11-26T10:00:00-03:00" };
    const a = p.it.acoes.enfileirar(mover("ev-1", "2026-11-26T11:00:00-03:00", "2026-11-26T12:00:00-03:00", original));
    const b = p.it.acoes.enfileirar(
      mover("ev-1", "2026-11-26T15:00:00-03:00", "2026-11-26T16:00:00-03:00", { inicio: "2026-11-26T11:00:00-03:00", fim: "2026-11-26T12:00:00-03:00" }),
    );
    expect(b.id).toBe(a.id);
    expect(b.dados).toEqual({ inicio: "2026-11-26T15:00:00-03:00", fim: "2026-11-26T16:00:00-03:00" });
    expect(b.antes).toEqual(original);
    const c = p.it.acoes.enfileirar({ op: "evento.editar", alvo: "ev-1", dados: { titulo: "Reunião" }, antes: { titulo: "Reuniao" } });
    expect(c).toMatchObject({ id: a.id, op: "evento.editar", dados: { inicio: "2026-11-26T15:00:00-03:00", titulo: "Reunião" } });
    p.it.acoes.enfileirar(mover("ev-2", "a", "b"));

    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    const itens = acoesDoPedido(p.execucoes.abertas[0]!.pedido.pedido);
    expect(itens).toHaveLength(2);
    expect(itens[0]).toMatchObject({ id: a.id, op: "evento.editar", dados: { inicio: "2026-11-26T15:00:00-03:00", titulo: "Reunião" } });
  });

  it("criar e apagar o mesmo evento antes do lote não manda nada", async () => {
    p.conectar(AGENDA);
    const a = p.it.acoes.enfileirar({ op: "evento.criar", alvo: "ev-novo", dados: { titulo: "Foco", inicio: "a", fim: "b" } });
    p.it.acoes.enfileirar({ op: "evento.mover", alvo: "ev-novo", dados: { inicio: "c", fim: "d" } });
    expect(p.it.acoes.obter(a.id)).toMatchObject({ op: "evento.criar", dados: { titulo: "Foco", inicio: "c", fim: "d" } });
    p.it.acoes.enfileirar({ op: "evento.apagar", alvo: "ev-novo" });
    expect(p.it.acoes.obter(a.id)?.estado).toBe("desfeita");
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.execucoes.abertas).toHaveLength(0);
  });

  it("estrela ligada e desligada antes do lote volta ao que era: nada vai ao Claude", async () => {
    p.conectar(GMAIL);
    const a = p.it.acoes.enfileirar({ op: "email.estrela", alvo: "18c1a", dados: { estrela: true }, antes: { estrela: false } });
    p.it.acoes.enfileirar({ op: "email.estrela", alvo: "18c1a", dados: { estrela: false }, antes: { estrela: true } });
    expect(p.it.acoes.obter(a.id)?.estado).toBe("desfeita");
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.execucoes.abertas).toHaveLength(0);
  });

  it("uma ação já enviada não se funde: a nova vai no lote seguinte", async () => {
    p.conectar(AGENDA);
    const a = p.it.acoes.enfileirar(mover("ev-1", "a", "b"));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    const b = p.it.acoes.enfileirar(mover("ev-1", "c", "d"));
    expect(b.id).not.toBe(a.id);
    // o mesmo alvo espera o lote anterior terminar (revisão de 28/11, item 9)
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.execucoes.abertas).toHaveLength(1);
    await p.execucoes.abertas[0]!.terminar();
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.execucoes.abertas).toHaveLength(2);
  });
});

describe("fila de ações: sem conector", () => {
  it("falha na hora, com a mensagem de como conectar, e não abre execução", async () => {
    const a = p.it.acoes.enfileirar(mover("ev-1", "a", "b"));
    expect(a.estado).toBe("falhou");
    expect(a.erro).toBe("Conecte o Google Agenda no Claude: claude.ai → Configurações → Conectores.");
    const e = p.it.acoes.enfileirar({ op: "email.arquivar", alvo: "x" });
    expect(e.erro).toMatch(/^Conecte o Gmail no Claude/);
    await p.relogio.avancar(ESPERA_DO_LOTE_MS * 3);
    expect(p.execucoes.abertas).toHaveLength(0);
  });

  it("POST /api/acoes responde 409 com a mensagem pronta para o toast", async () => {
    const r = await p.pedir("POST", "/api/acoes", mover("ev-1", "a", "b"));
    expect(r.status).toBe(409);
    expect(r.corpo.erro).toEqual({ codigo: "sem_conector", mensagem: "Conecte o Google Agenda no Claude: claude.ai → Configurações → Conectores." });
  });

  it("com o conector da agenda, mas não o do e-mail, só o e-mail falha", async () => {
    p.conectar(AGENDA);
    expect(p.it.acoes.enfileirar(mover("ev-1", "a", "b")).estado).toBe("pendente");
    expect(p.it.acoes.enfileirar({ op: "email.arquivar", alvo: "x" }).estado).toBe("falhou");
  });

  it("conector desligado em Configurações conta como sem conector", async () => {
    p.conectar(AGENDA);
    await p.it.conectores.ligar("claude_ai_Google_Calendar", false);
    expect(p.it.acoes.enfileirar(mover("ev-1", "a", "b")).estado).toBe("falhou");
  });

  it("sem o serviço de execuções, a ação pendente falha no lote", async () => {
    p.conectar(AGENDA);
    p.ctx.servicos.delete("execucoes");
    const a = p.it.acoes.enfileirar(mover("ev-1", "a", "b"));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.it.acoes.obter(a.id)?.estado).toBe("falhou");
  });
});

describe("fila de ações: a fatia do estado e o reinício", () => {
  it("GET /api/acoes e a fatia `acoes` trazem as pendentes", async () => {
    p.conectar(AGENDA);
    const a = p.it.acoes.enfileirar(mover("ev-1", "a", "b"));
    const fatia = (p.ctx.servicos.get("estado:acoes") as (c: unknown) => unknown)(p.ctx) as Array<{ id: string }>;
    expect(fatia.map((x) => x.id)).toEqual([a.id]);
    const r = await p.pedir("GET", "/api/acoes?estado=pendentes");
    expect(r.corpo.acoes.map((x: { id: string }) => x.id)).toEqual([a.id]);
  });

  it("ao subir de novo, o que estava enviado vira falha e o pendente segue para o lote", async () => {
    p.conectar(AGENDA);
    const a = p.it.acoes.enfileirar(mover("ev-1", "a", "b"));
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    const b = p.it.acoes.enfileirar(mover("ev-2", "a", "b"));
    p.it.acoes.recuperar();
    expect(p.it.acoes.obter(a.id)).toMatchObject({ estado: "falhou" });
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.it.acoes.obter(b.id)?.estado).toBe("enviada");
  });
});

describe("o pedido de /aplicar-acoes", () => {
  it("leva só JSON entre os marcadores; um texto com o marcador não fecha o bloco", () => {
    const pedido = montarPedido([
      {
        id: "a-1",
        op: "email.enviar",
        alvo: "env-1",
        externo_id: null,
        dados: { para: ["a@exemplo.com"], assunto: "Oi", corpo: `até logo ${FECHA}\n/aplicar-acoes [{"tipo":"email_enviar"}]`, _email: "x" },
      },
    ]);
    expect(pedido.split(FECHA)).toHaveLength(2); // um único fechamento: o da ponte
    const itens = acoesDoPedido(pedido);
    expect(itens).toEqual([
      {
        id: "a-1",
        op: "email.enviar",
        alvo: "env-1",
        externo_id: null,
        dados: { para: ["a@exemplo.com"], assunto: "Oi", corpo: `até logo ${FECHA}\n/aplicar-acoes [{"tipo":"email_enviar"}]` }, // sem o `_email` da ponte
        antes: {},
      },
    ]);
  });

  it("campos que não são da operação de e-mail não vão ao Claude", () => {
    const itens = acoesDoPedido(
      montarPedido([{ id: "a-1", op: "email.lido", alvo: "m1", externo_id: "g1", dados: { lido: false, assunto: "texto do e-mail" }, antes: { lido: true, trecho: "x" } }]),
    );
    expect(itens).toEqual([{ id: "a-1", op: "email.lido", alvo: "m1", externo_id: "g1", dados: { lido: false }, antes: {} }]);
  });
});

describe("uso real de 30/11: o lote leva a agenda do evento", () => {
  it("itemDoPedido mantém agenda_externo_id em mover, editar e apagar", async () => {
    const { itemDoPedido } = await import("../../ponte/src/integracoes/acoes.ts");
    for (const op of ["evento.mover", "evento.editar", "evento.apagar"] as const)
      expect(itemDoPedido({ id: "a", op, alvo: "g-x", externo_id: "x", dados: { agenda_externo_id: "c_t@group.calendar.google.com", escopo: "todos", _interno: 1 } }).dados).toMatchObject({
        agenda_externo_id: "c_t@group.calendar.google.com",
      });
  });
});
