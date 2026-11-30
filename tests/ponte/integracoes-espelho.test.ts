import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AGENDA, GMAIL, ponteDeTeste, type PonteDeTeste } from "./_integracoes.ts";

let p: PonteDeTeste;
beforeEach(async () => {
  p = await ponteDeTeste();
});
afterEach(async () => {
  await p.fechar();
});

describe("atualizar um espelho", () => {
  it("abre /espelhar-email (haiku, origem você, teto baixo) só com leitura do conector, Read e Write", async () => {
    p.conectar(GMAIL);
    const r = await p.pedir("POST", "/api/espelho/email/atualizar", {});
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ situacao: "aberta", execucao: "1000" });
    const { pedido, extra } = p.execucoes.abertas[0]!;
    expect(pedido).toMatchObject({ pedido: "/espelhar-email", modelo: "haiku", origem: "voce" });
    expect(extra?.teto).toBeLessThanOrEqual(0.1); // medido no uso real: 7 agendas passaram de US$ 0,03
    expect(extra?.ferramentas).toEqual(
      ["Read", "Write", "mcp__claude_ai_Gmail__get_thread", "mcp__claude_ai_Gmail__list_drafts", "mcp__claude_ai_Gmail__list_labels", "mcp__claude_ai_Gmail__search_threads"].sort(),
    );
  });

  it("não abre duas atualizações iguais ao mesmo tempo", async () => {
    p.conectar(GMAIL, AGENDA);
    const [a, b] = await Promise.all([
      p.pedir("POST", "/api/espelho/email/atualizar", { motivo: "manual" }),
      p.pedir("POST", "/api/espelho/email/atualizar", { motivo: "manual" }),
    ]);
    expect([a.corpo.situacao, b.corpo.situacao].sort()).toEqual(["aberta", "rodando"]);
    expect(a.corpo.execucao).toBe(b.corpo.execucao);
    // a da agenda é outra coisa: pode rodar junto
    const g = await p.pedir("POST", "/api/espelho/agenda/atualizar", { de: "2026-11-01", ate: "2026-12-31" });
    expect(g.corpo.situacao).toBe("aberta");
    expect(p.execucoes.abertas.map((x) => x.pedido.pedido)).toEqual(["/espelhar-email", '/espelhar-agenda {"de":"2026-11-01","ate":"2026-12-31"}']);
    expect((await p.pedir("GET", "/api/espelho/email")).corpo).toMatchObject({ atualizando: true, conector: "claude_ai_Gmail" });
  });

  it("ao abrir a tela, no máximo uma vez a cada 15 min; o botão, depois de 1 min; nunca em rajada", async () => {
    p.conectar(GMAIL);
    await p.pedir("POST", "/api/espelho/email/atualizar", { motivo: "abrir" });
    await p.execucoes.abertas[0]!.terminar("feito");
    expect(p.eventos.some((e) => (e.dado as any)?.recurso === "email" && (e.dado as any)?.op === "recarregar")).toBe(true);

    for (let i = 0; i < 5; i++) expect((await p.pedir("POST", "/api/espelho/email/atualizar", {})).corpo.situacao).toBe("recente");
    expect((await p.pedir("POST", "/api/espelho/email/atualizar", { motivo: "manual" })).corpo.situacao).toBe("recente");
    await p.relogio.avancar(60_000);
    expect((await p.pedir("POST", "/api/espelho/email/atualizar", { motivo: "manual" })).corpo.situacao).toBe("aberta");
    await p.execucoes.abertas[1]!.terminar("feito");
    await p.relogio.avancar(14 * 60_000);
    expect((await p.pedir("POST", "/api/espelho/email/atualizar", {})).corpo.situacao).toBe("recente");
    await p.relogio.avancar(60_000);
    expect((await p.pedir("POST", "/api/espelho/email/atualizar", {})).corpo.situacao).toBe("aberta");
    expect(p.execucoes.abertas).toHaveLength(3);
  });

  it("o intervalo é configurável", async () => {
    p.conectar(GMAIL);
    p.it.espelhos.intervaloMs = 5 * 60_000;
    await p.pedir("POST", "/api/espelho/email/atualizar", {});
    await p.execucoes.abertas[0]!.terminar("feito");
    await p.relogio.avancar(5 * 60_000);
    expect((await p.pedir("POST", "/api/espelho/email/atualizar", {})).corpo.situacao).toBe("aberta");
  });

  it("sem conector não abre nada e diz como conectar", async () => {
    const r = await p.pedir("POST", "/api/espelho/agenda/atualizar", {});
    expect(r.corpo).toMatchObject({ situacao: "sem_conector", execucao: null, mensagem: "Conecte o Google Agenda no Claude: claude.ai → Configurações → Conectores." });
    expect(p.execucoes.abertas).toHaveLength(0);
  });

  it("recurso desconhecido é 400", async () => {
    expect((await p.pedir("POST", "/api/espelho/banco/atualizar", {})).status).toBe(400);
  });
});

describe("ler o espelho da agenda", () => {
  it("devolve o arquivo do mês como o Claude gravou, e os meses que existem", async () => {
    const mes = {
      tipo: "espelho-agenda",
      mes: "2026-11",
      atualizado: "2026-11-26T07:00:00-03:00",
      agendas: [{ id: "c1", nome: "Pessoal", cor: "#1a73e8" }],
      eventos: [{ id: "g1", agenda: "c1", titulo: "Daily", inicio: "2026-11-26T09:00:00-03:00", fim: "2026-11-26T09:15:00-03:00", dia_inteiro: false }],
    };
    p.gravar("agenda/espelho/2026-11.json", mes);
    expect(await p.it.espelhos.lerAgenda("2026-11")).toEqual(mes);
    expect(await p.it.espelhos.lerAgenda("2026-12")).toBeNull();
    expect((await p.pedir("GET", "/api/espelho/agenda/2026-11")).corpo).toEqual(mes);
    expect((await p.pedir("GET", "/api/espelho/agenda/2026-12")).status).toBe(404);
    expect((await p.pedir("GET", "/api/espelho/agenda")).corpo.meses).toEqual(["2026-11"]);
    await expect(p.it.espelhos.lerAgenda("../../etc")).rejects.toThrow(/AAAA-MM/);
  });

  it("o serviço `espelhos` fica registrado para a frente domínio", () => {
    expect(p.ctx.servicos.get("espelhos")).toBe(p.it.espelhos);
  });
});
