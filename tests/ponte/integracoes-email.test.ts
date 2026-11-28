import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ESPERA_DO_LOTE_MS } from "../../ponte/src/contrato/acoes.ts";
import { ABRE, FECHA } from "../../ponte/src/integracoes/acoes.ts";
import { DEMONSTRACAO, GMAIL, INICIO, MENSAGENS, espelhoDaCaixa, ponteDeTeste, type PonteDeTeste } from "./_integracoes.ts";

let p: PonteDeTeste;
beforeEach(async () => {
  p = await ponteDeTeste();
});
afterEach(async () => {
  await p.fechar();
});

const comEspelho = () => {
  p.conectar(GMAIL);
  p.gravar("email/espelho/caixa.json", espelhoDaCaixa(MENSAGENS));
};
const comDemonstracao = () => p.gravar("email/demonstracao.json", DEMONSTRACAO);
const lerDemo = () => JSON.parse(readFileSync(join(p.cofre, "email/demonstracao.json"), "utf8"));
const itensDoPedido = (pedido: string) => JSON.parse(pedido.slice(pedido.indexOf(ABRE) + ABRE.length, pedido.indexOf(FECHA)));

describe("e-mail lido do espelho", () => {
  it("devolve a caixa na forma de assets/dados/email.js", async () => {
    comEspelho();
    const r = await p.pedir("GET", "/api/email?pasta=entrada");
    expect(r.status).toBe(200);
    expect(r.corpo.modo).toBe("espelho");
    expect(r.corpo.emails.map((m: { id: string }) => m.id)).toEqual(["18c1a", "18c1b", "18c1c"]);
    const [a, b, c] = r.corpo.emails;
    expect(a).toMatchObject({
      id: "18c1a",
      de: "Imobiliária Lar",
      end: "contratos@imobiliarialar.exemplo.com.br",
      assunto: "Contrato do apartamento",
      grupo: "precisa",
      hora: "08:04",
      dia: "hoje",
      lido: false,
      feito: false,
      arquivado: false,
      estrela: true,
      adiado: null,
      dominio: "casa",
      resumo: "Pedem o contrato assinado até sexta.",
      triado: true,
      externo_id: "18c1a",
      conversa: "t-18c1a",
    });
    expect(b).toMatchObject({ hora: "ontem 22:10", dia: "ontem", grupo: "pessoal" });
    // sem triagem ainda: o grupo é um palpite pelos marcadores do Gmail, e a tela sabe disso
    expect(c).toMatchObject({ grupo: "news", triado: false, hora: "sex 06:00", dia: "antes" });
  });

  it("filtra por grupo, busca sem acento e pagina", async () => {
    comEspelho();
    expect((await p.pedir("GET", "/api/email?grupo=pessoal")).corpo.emails.map((m: { id: string }) => m.id)).toEqual(["18c1b"]);
    expect((await p.pedir("GET", "/api/email?q=imobiliaria")).corpo.emails.map((m: { id: string }) => m.id)).toEqual(["18c1a"]);
    const pg = (await p.pedir("GET", "/api/email?porPagina=2&pagina=2")).corpo;
    expect(pg).toMatchObject({ total: 3, paginas: 2, pagina: 2 });
    expect(pg.emails).toHaveLength(1);
    const env = (await p.pedir("GET", "/api/email?pasta=enviados")).corpo.emails;
    expect(env).toEqual([expect.objectContaining({ id: "18c0z", para: "Escola Aurora", assunto: "Re: Reunião de pais" })]);
  });

  it("GET /api/email/:id e /api/email/caixas", async () => {
    comEspelho();
    const m = await p.pedir("GET", "/api/email/18c1a");
    expect(m.corpo).toMatchObject({ id: "18c1a", estrela: true });
    expect((await p.pedir("GET", "/api/email/nao-existe")).status).toBe(404);
    const cx = (await p.pedir("GET", "/api/email/caixas")).corpo;
    expect(cx.modo).toBe("espelho");
    expect(cx.aviso).toBeNull();
    expect(cx.pastas.find((x: { id: string }) => x.id === "entrada")).toMatchObject({ total: 3, naoLidos: 1 });
    expect(cx.pastas.find((x: { id: string }) => x.id === "estrela")).toMatchObject({ total: 1 });
    expect(cx.grupos.find((g: { id: string }) => g.id === "precisa")).toMatchObject({ nome: "Precisa de você", total: 1, novos: 1 });
    expect(cx.precisamDeVoce).toBe(1);
  });

  it("a fatia `email` do estado traz os cabeçalhos da caixa, sem o corpo", async () => {
    comEspelho();
    const f = (p.ctx.servicos.get("estado:email") as (c: unknown) => any)(p.ctx);
    expect(f).toMatchObject({ modo: "espelho", precisamDeVoce: 1, naoLidos: 1 });
    expect(f.emails).toHaveLength(3);
    expect(f.emails[0].corpo).toBeUndefined();
  });

  it("espelho que ainda não existe é uma caixa vazia, não um erro", async () => {
    p.conectar(GMAIL);
    const r = await p.pedir("GET", "/api/email");
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ modo: "espelho", total: 0, emails: [] });
  });
});

describe("e-mail da demonstração (sem conector)", () => {
  it("lê email/demonstracao.json, com o aviso de como conectar", async () => {
    comDemonstracao();
    const r = await p.pedir("GET", "/api/email");
    expect(r.corpo.modo).toBe("demonstracao");
    expect(r.corpo.emails.map((m: { id: string }) => m.id)).toEqual(["imobiliaria-lar", "pedro-futebol"]);
    expect(r.corpo.emails[0]).toMatchObject({ de: "Imobiliária Lar", hora: "08:04", dia: "hoje", grupo: "precisa", dominio: "casa" });
    expect(r.corpo.emails[0].corpo).toBeUndefined(); // a lista não leva o corpo
    expect((await p.pedir("GET", "/api/email/imobiliaria-lar")).corpo.corpo).toEqual(["Olá, tudo bem?", "Segue o contrato."]);
    const cx = (await p.pedir("GET", "/api/email/caixas")).corpo;
    expect(cx.aviso).toMatch(/Conecte o Gmail no Claude: claude\.ai → Configurações → Conectores/);
  });

  it("aceita o formato da semente: `quando` em ISO vira a hora da linha", async () => {
    p.gravar("email/demonstracao.json", {
      sobre: "A caixa de exemplo.",
      grupos: [],
      emails: [{ ...DEMONSTRACAO.emails[0], hora: "08:04", dia: "hoje", quando: "2026-11-25T08:04:00-03:00" }],
    });
    expect((await p.pedir("GET", "/api/email")).corpo.emails[0]).toMatchObject({ hora: "ontem 08:04", dia: "ontem", quando: Date.parse("2026-11-25T11:04:00Z") });
  });

  it("as ações valem só no arquivo, sem abrir execução", async () => {
    comDemonstracao();
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "arquivar", ids: ["imobiliaria-lar", "pedro-futebol"] });
    expect(r.status).toBe(200);
    expect(r.corpo.modo).toBe("demonstracao");
    expect(r.corpo.acoes).toEqual([]);
    expect(r.corpo.emails.every((m: { arquivado: boolean }) => m.arquivado)).toBe(true);
    expect(lerDemo().emails.map((m: { arquivado: boolean }) => m.arquivado)).toEqual([true, true]);
    await p.pedir("POST", "/api/email/acoes", { acao: "estrela", id: "pedro-futebol" });
    expect(lerDemo().emails[1].estrela).toBe(true);
    await p.relogio.avancar(ESPERA_DO_LOTE_MS * 2);
    expect(p.execucoes.abertas).toHaveLength(0);
    expect(p.it.acoes.recentes()).toHaveLength(0);
  });

  it("enviar e rascunho ficam na demonstração", async () => {
    comDemonstracao();
    const r = await p.pedir("POST", "/api/email/enviar", { para: "secretaria@exemplo.com", assunto: "Re: Contrato", corpo: "Assino hoje.", em_resposta_a: "imobiliaria-lar" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ modo: "demonstracao", acao: null, enviado: { para: "secretaria@exemplo.com", estado: "enviado" } });
    const demo = lerDemo();
    expect(demo.enviados[0]).toMatchObject({ assunto: "Re: Contrato", trecho: "Assino hoje." });
    expect(demo.emails[0].respondido).toBe(true);
    await p.pedir("POST", "/api/email/rascunhos", { em_resposta_a: "pedro-futebol", corpo: "Tô dentro!" });
    expect(lerDemo().emails[1].rascunho).toBe("Tô dentro!");
    expect(p.execucoes.abertas).toHaveLength(0);
  });
});

describe("ações no e-mail com o conector", () => {
  it("arquivar em lote enfileira, aplica otimista e devolve o estado novo", async () => {
    comEspelho();
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "arquivar", ids: ["18c1a", "18c1b"] });
    expect(r.status).toBe(200);
    expect(r.corpo.acoes.map((a: { op: string; estado: string }) => [a.op, a.estado])).toEqual([
      ["email.arquivar", "pendente"],
      ["email.arquivar", "pendente"],
    ]);
    expect(r.corpo.emails.every((m: { arquivado: boolean }) => m.arquivado)).toBe(true);
    expect((await p.pedir("GET", "/api/email")).corpo.emails.map((m: { id: string }) => m.id)).toEqual(["18c1c"]);
    // o espelho do Claude não é tocado
    expect(JSON.parse(readFileSync(join(p.cofre, "email/espelho/caixa.json"), "utf8")).mensagens[0].pasta).toBe("entrada");
    expect(p.eventos.some((e) => (e.dado as any)?.recurso === "email" && (e.dado as any)?.id === "18c1a")).toBe(true);

    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(p.execucoes.abertas).toHaveLength(1);
    expect(itensDoPedido(p.execucoes.abertas[0]!.pedido.pedido)).toEqual([
      { id: r.corpo.acoes[0].id, op: "email.arquivar", alvo: "18c1a", externo_id: "18c1a", dados: { remover: ["INBOX"] }, antes: {} },
      { id: r.corpo.acoes[1].id, op: "email.arquivar", alvo: "18c1b", externo_id: "18c1b", dados: { remover: ["INBOX"] }, antes: {} },
    ]);
  });

  it("ação que falha desfaz o otimista na caixa", async () => {
    comEspelho();
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "estrela", id: "18c1b", valor: true });
    expect(r.corpo.emails[0].estrela).toBe(true);
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    p.it.acoes.resultado({ id: r.corpo.acoes[0].id, ok: false, erro: "Sem permissão." });
    expect((await p.pedir("GET", "/api/email/18c1b")).corpo.estrela).toBe(false);
  });

  it("ação confirmada continua na tela até o espelho novo chegar, e então o espelho manda", async () => {
    comEspelho();
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "lido", id: "18c1a" });
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    p.it.acoes.resultado({ id: r.corpo.acoes[0].id, ok: true });
    expect((await p.pedir("GET", "/api/email/18c1a")).corpo.lido).toBe(true);
    // o Claude regravou o espelho depois: o que ele diz é a verdade
    await p.relogio.avancar(60_000);
    p.gravar("email/espelho/caixa.json", { ...espelhoDaCaixa(MENSAGENS), atualizado: new Date(p.relogio.agora()).toISOString() });
    expect((await p.pedir("GET", "/api/email/18c1a")).corpo.lido).toBe(false);
    expect(p.db.prepare("SELECT COUNT(*) AS n FROM email_local").get()).toEqual({ n: 0 });
  });

  it("feito usa o marcador LifeOS/Feito; enviar e rascunho entram na fila", async () => {
    comEspelho();
    const f = await p.pedir("POST", "/api/email/acoes", { acao: "feito", id: "18c1a" });
    expect(f.corpo.acoes[0]).toMatchObject({ op: "email.marcador", dados: { feito: true, adicionar: ["LifeOS/Feito"] } });
    expect(f.corpo.emails[0].feito).toBe(true);
    const e = await p.pedir("POST", "/api/email/enviar", { para: ["a@exemplo.com"], assunto: "Re: Futebol", corpo: "Tô dentro!", em_resposta_a: "18c1b" });
    expect(e.corpo.acao).toMatchObject({ op: "email.enviar", estado: "pendente", dados: { em_resposta_a: "18c1b", conversa: "t-18c1b" } });
    expect((await p.pedir("GET", "/api/email?pasta=enviados")).corpo.emails[0]).toMatchObject({ assunto: "Re: Futebol", estado: "enviando" });
    const r1 = await p.pedir("POST", "/api/email/rascunhos", { em_resposta_a: "18c1a", corpo: "Olá" });
    const r2 = await p.pedir("POST", "/api/email/rascunhos", { em_resposta_a: "18c1a", corpo: "Olá, tudo certo." });
    expect(r2.corpo.acao.id).toBe(r1.corpo.acao.id); // gravações seguidas do mesmo rascunho se fundem
    expect((await p.pedir("GET", "/api/email/18c1a")).corpo.rascunho).toBe("Olá, tudo certo.");
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    const ex = p.execucoes.abertas[0]!;
    p.it.acoes.resultado({ id: e.corpo.acao.id, ok: true, externo_id: "msg-1" });
    expect((await p.pedir("GET", "/api/email?pasta=enviados")).corpo.emails[0].estado).toBe("enviado");
    expect(ex.extra?.ferramentas).toContain("mcp__claude_ai_Gmail__send_message");
  });

  it("validações: sem destinatário, sem corpo, ação desconhecida", async () => {
    comEspelho();
    expect((await p.pedir("POST", "/api/email/enviar", { para: [], corpo: "oi" })).status).toBe(400);
    expect((await p.pedir("POST", "/api/email/enviar", { para: "a@exemplo.com", corpo: "  " })).corpo.erro.mensagem).toBe("Escreva a resposta antes de enviar.");
    expect((await p.pedir("POST", "/api/email/enviar", { para: "não é endereço", corpo: "oi" })).status).toBe(400);
    expect((await p.pedir("POST", "/api/email/acoes", { acao: "apagar", ids: ["18c1a"] })).status).toBe(400);
    expect((await p.pedir("POST", "/api/email/acoes", { acao: "arquivar", ids: ["nao-existe"] })).status).toBe(404);
  });
});

describe("adiar", () => {
  const umaHora = 3600_000;

  it("arquiva agora e volta ao INBOX com o marcador LifeOS/Adiado na hora marcada (relógio falso)", async () => {
    comEspelho();
    const ate = INICIO + umaHora;
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "18c1a", ate });
    expect(r.corpo.acoes[0]).toMatchObject({ op: "email.adiar", dados: { remover: ["INBOX"], ate: new Date(ate).toISOString() } });
    expect(r.corpo.emails[0]).toMatchObject({ adiado: "hoje, 12:00", adiadoAte: ate, arquivado: false });
    expect((await p.pedir("GET", "/api/email?pasta=entrada")).corpo.emails.map((m: { id: string }) => m.id)).not.toContain("18c1a");
    expect((await p.pedir("GET", "/api/email?pasta=adiados")).corpo.emails.map((m: { id: string }) => m.id)).toEqual(["18c1a"]);

    // o Claude arquivou e o espelho novo já não traz o e-mail: a pasta Adiados continua mostrando
    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    p.it.acoes.resultado({ id: r.corpo.acoes[0].id, ok: true });
    await p.execucoes.abertas[0]!.terminar();
    p.gravar("email/espelho/caixa.json", { ...espelhoDaCaixa(MENSAGENS.filter((m) => m.id !== "18c1a")), atualizado: new Date(p.relogio.agora()).toISOString() });
    expect((await p.pedir("GET", "/api/email?pasta=adiados")).corpo.emails.map((m: { id: string }) => m.id)).toEqual(["18c1a"]);

    await p.relogio.avancar(umaHora - ESPERA_DO_LOTE_MS - 1000);
    expect(p.it.acoes.pendentes()).toHaveLength(0);
    await p.relogio.avancar(1000);
    const volta = p.it.acoes.pendentes();
    expect(volta).toHaveLength(1);
    expect(volta[0]).toMatchObject({ op: "email.mover", alvo: "18c1a", externo_id: "18c1a", dados: { volta: true, adicionar: ["INBOX", "LifeOS/Adiado"] } });
    const entrada = (await p.pedir("GET", "/api/email?pasta=entrada")).corpo.emails;
    expect(entrada.find((m: { id: string }) => m.id === "18c1a")).toMatchObject({ adiado: null, arquivado: false });

    await p.relogio.avancar(ESPERA_DO_LOTE_MS);
    expect(itensDoPedido(p.execucoes.abertas[1]!.pedido.pedido)).toEqual([
      { id: volta[0]!.id, op: "email.mover", alvo: "18c1a", externo_id: "18c1a", dados: { adicionar: ["INBOX", "LifeOS/Adiado"], remover: [] }, antes: {} },
    ]);
  });

  it("sem hora, adia para amanhã às 08:00 no fuso; na demonstração volta só no arquivo", async () => {
    comDemonstracao();
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "pedro-futebol" });
    const amanha8 = Date.parse("2026-11-27T11:00:00Z"); // 08:00 em São Paulo
    expect(r.corpo.emails[0]).toMatchObject({ adiado: "amanhã, 08:00", adiadoAte: amanha8 });
    expect(lerDemo().emails[1].adiado).toBe("amanhã, 08:00");
    await p.relogio.avancar(amanha8 - INICIO - 1);
    expect(lerDemo().emails[1].adiado).toBe("amanhã, 08:00");
    await p.relogio.avancar(1);
    expect(lerDemo().emails[1].adiado).toBeNull();
    expect((await p.pedir("GET", "/api/email?pasta=entrada")).corpo.emails.map((m: { id: string }) => m.id)).toContain("pedro-futebol");
    expect(p.execucoes.abertas).toHaveLength(0);
  });

  it("adiado vencido com a ponte desligada volta ao subir", async () => {
    comDemonstracao();
    await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "pedro-futebol", ate: INICIO + umaHora });
    p.it.email.fecharTudo(); // "desliga" o timer
    await p.relogio.avancar(2 * umaHora);
    expect(lerDemo().emails[1].adiado).toBe("hoje, 12:00");
    p.it.email.processarAdiados(); // o que a ponte faz ao subir
    expect(lerDemo().emails[1].adiado).toBeNull();
  });

  it("adiar para o passado é recusado", async () => {
    comDemonstracao();
    expect((await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "pedro-futebol", ate: INICIO - 1000 })).status).toBe(400);
  });
});

describe("virar tarefa", () => {
  it("cria pelo serviço `tarefas` e não cria duas", async () => {
    comEspelho();
    const criadas: unknown[] = [];
    p.ctx.servicos.set("tarefas", { criar: async (t: Record<string, unknown>) => (criadas.push(t), { id: "t-1", ...t }) });
    const r = await p.pedir("POST", "/api/email/18c1a/tarefa");
    expect(r.status).toBe(200);
    expect(criadas).toEqual([{ titulo: "Responder: Contrato do apartamento", data: null, dominio: "casa", origem: "email", email: "18c1a" }]);
    const de2 = await p.pedir("POST", "/api/email/18c1a/tarefa");
    expect(de2.status).toBe(409);
    expect(de2.corpo.erro.mensagem).toBe("Essa tarefa já existe na Agenda.");
  });

  it("sem o serviço de tarefas, avisa", async () => {
    comEspelho();
    expect((await p.pedir("POST", "/api/email/18c1a/tarefa")).status).toBe(503);
  });
});
