import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { criarServicoTarefas } from "../../ponte/src/dominio/tarefas.ts";
import type { Integracoes } from "../../ponte/src/integracoes/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { GMAIL, INICIO, MENSAGENS, espelhoDaCaixa, ponteDeTeste, type PonteDeTeste } from "./_integracoes.ts";

/** Correções da revisão independente (28/11): e-mail, itens 5, 14 e 15 (e o escape da notificação, item 22). */

const umaHora = 3600_000;

describe("item 5: adiados que vencem com a ponte desligada", () => {
  const pastas: string[] = [];
  afterEach(() => {
    for (const d of pastas.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it("voltam ao subir, depois que o motor-claude registrou os conectores descobertos", async () => {
    const raiz = mkdtempSync(join(tmpdir(), "lifeos-adiados-"));
    pastas.push(raiz);
    const config = lerConfig({ LIFEOS_PORTA: "7832", LIFEOS_COFRE: join(raiz, "cofre"), LIFEOS_DADOS: join(raiz, "dados"), LIFEOS_CONFIG: join(raiz, "config"), LIFEOS_MOTOR: "simulado" });
    const arq = join(config.pastaDoCofre, "email/espelho/caixa.json");
    mkdirSync(dirname(arq), { recursive: true });
    writeFileSync(arq, JSON.stringify(espelhoDaCaixa(MENSAGENS)));
    const db = abrirBanco(":memory:");
    // o que o motor-claude guardou do último system/init (sobrevive ao reinício), e um adiado que venceu há uma hora
    const em = new Date().toISOString();
    db.prepare("INSERT INTO meta (chave, valor) VALUES (?, ?)").run("motor-claude", JSON.stringify({ inicio: { versao: "2.1", ferramentas: GMAIL, conectores: GMAIL, servidores: [], skills: [], em }, sessoes: {} }));
    db.prepare("INSERT INTO email_adiados (email, modo, externo_id, volta, rotulo, cabecalho, criado) VALUES (?, 'espelho', ?, ?, 'hoje, 10:00', NULL, ?)").run("18c1a", "18c1a", Date.now() - umaHora, Date.now() - 2 * umaHora);
    const { app, ctx } = await criarServidor({ config, db, token: "t".repeat(64), registrar: false });
    try {
      await app.ready();
      const it = ctx.servicos.get("integracoes") as Integracoes;
      expect(it.acoes.pendentes()).toEqual([expect.objectContaining({ op: "email.mover", alvo: "18c1a", estado: "pendente", dados: expect.objectContaining({ volta: true }) })]);
      expect(db.prepare("SELECT COUNT(*) AS n FROM email_adiados").get()).toEqual({ n: 0 });
    } finally {
      await app.close();
    }
  });
});

describe("com a ponte de teste", () => {
  let p: PonteDeTeste;
  const notificacoes: Array<{ txt: string; tipo?: string }> = [];
  beforeEach(async () => {
    p = await ponteDeTeste();
    notificacoes.length = 0;
    p.ctx.servicos.set("notificacoes", { criar: (n: { txt: string; tipo?: string }) => notificacoes.push(n) });
  });
  afterEach(async () => {
    await p.fechar();
  });
  const comEspelho = (mensagens = MENSAGENS) => {
    p.conectar(GMAIL);
    p.gravar("email/espelho/caixa.json", espelhoDaCaixa(mensagens));
  };
  const adiados = () => (p.db.prepare("SELECT COUNT(*) AS n FROM email_adiados").get() as { n: number }).n;

  it("item 5: quando enfileirar falha, a linha do adiado fica e volta a tentar depois", async () => {
    comEspelho();
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "18c1a", ate: INICIO + umaHora });
    expect(r.status).toBe(200);
    await p.relogio.avancar(2000);
    p.it.acoes.resultado({ id: r.corpo.acoes[0].id, ok: true });
    await p.execucoes.abertas[0]!.terminar();

    p.descobertos.lista = []; // o conector sumiu (o Claude ainda não rodou de novo)
    await p.relogio.avancar(umaHora);
    expect(adiados()).toBe(1);
    expect(p.it.acoes.pendentes()).toHaveLength(0);
    expect(notificacoes.filter((n) => n.tipo === "erro")).toHaveLength(1);

    await p.relogio.avancar(10 * 60_000);
    expect(adiados()).toBe(1);
    expect(notificacoes.filter((n) => n.tipo === "erro")).toHaveLength(1); // avisa uma vez, não a cada tentativa

    p.conectar(GMAIL);
    await p.relogio.avancar(10 * 60_000);
    expect(adiados()).toBe(0);
    expect(p.it.acoes.pendentes()).toEqual([expect.objectContaining({ op: "email.mover", alvo: "18c1a" })]);
  });

  it("item 22: o assunto do e-mail que volta vai escapado no HTML da notificação", async () => {
    comEspelho([{ ...MENSAGENS[0]!, assunto: '<img src=x onerror="alert(1)">' }]);
    await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "18c1a", ate: INICIO + umaHora });
    await p.relogio.avancar(umaHora);
    const n = notificacoes.find((x) => x.tipo === "email")!;
    expect(n.txt).not.toContain("<img");
    expect(n.txt).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });

  it("item 15: adiar tem teto de um ano; acima disso é 400", async () => {
    comEspelho();
    const r = await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "18c1a", ate: INICIO + 400 * 24 * umaHora });
    expect(r.status).toBe(400);
    expect(r.corpo.erro.mensagem).toMatch(/um ano/);
    expect(adiados()).toBe(0);
    expect((await p.pedir("POST", "/api/email/acoes", { acao: "adiar", id: "18c1a", ate: INICIO + 300 * 24 * umaHora })).status).toBe(200);
  });

  it("item 14: virar tarefa com o domínio da triagem que não é uma lista cai na Caixa de entrada", async () => {
    comEspelho();
    p.ctx.servicos.set("tarefas", criarServicoTarefas(p.ctx));
    expect(MENSAGENS[0]!.dominio).toBe("casa"); // não há a lista "casa"
    const r = await p.pedir("POST", "/api/email/18c1a/tarefa");
    expect(r.status).toBe(200);
    expect(r.corpo.tarefa).toMatchObject({ titulo: "Responder: Contrato do apartamento", lista: "caixa-de-entrada" });
  });
});
