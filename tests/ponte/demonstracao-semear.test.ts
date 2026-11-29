import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ServicoDemonstracao } from "../../ponte/src/contrato/servicos.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { gerarCofreDeDemonstracao } from "../../semente/gerar.ts";
import { esperarQue, etapa, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

// A demonstração operacional: o cofre de demonstração traz .lifeos/demonstracao/loja.json e a ponte grava no SQLite as
// execuções, aprovações, entregas e avisos do protótipo, com os mesmos ids (1037…). Porta da frente: 7950–7959.
const PORTA = 7955;
const pastas: string[] = [];
const temp = (n: string) => {
  const p = mkdtempSync(join(tmpdir(), `lifeos-demo-${n}-`));
  pastas.push(p);
  return p;
};
let modelo = "";

/** Uma ponte com uma cópia do cofre de demonstração (o gerado no beforeAll). */
async function ponteDaDemonstracao(base?: string): Promise<Ponte> {
  const b = base ?? temp("ponte");
  if (!base) cpSync(modelo, join(b, "cofre"), { recursive: true });
  return ponteDeTeste({ porta: PORTA, base: b });
}

const demo = (p: Ponte) => p.ctx.servicos.get("demonstracao") as ServicoDemonstracao;
const contar = (p: Ponte, tabela: string) => (p.ctx.db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get() as { n: number }).n;

beforeAll(async () => {
  process.env.LIFEOS_OBSERVAR = "0";
  modelo = join(temp("modelo"), "cofre");
  await gerarCofreDeDemonstracao(modelo, { hoje: "2026-11-26", semGit: true });
}, 180_000);
afterAll(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
});

describe("demonstração: a semeadura", () => {
  it("sobe com as execuções, aprovações, avisos e entregas do protótipo, com os mesmos ids", async () => {
    const p = await ponteDaDemonstracao();
    try {
      const { corpo: ex } = await p.api("GET", "/api/execucoes/1044");
      expect(ex).toMatchObject({ id: "1044", fluxo: "/pagar-contas", estado: "aguardando", demonstracao: true, gatilho: "rotina" });
      expect(ex.rascunho).toMatch(/^Boleto: Condomínio Ed\. Aurora/);
      expect(etapa(ex, "aprova")).toMatchObject({ estado: "aguardando", aprova: "Pagar boleto do condomínio · R$ 742,00" });
      expect(ex.entrega).toMatchObject({ id: "1044", titulo: "Boleto do condomínio conferido: R$ 742,00" });

      // as aprovações paradas, no formato de GET /api/aprovacoes, com o rascunho do protótipo
      const { corpo: pend } = await p.api("GET", "/api/aprovacoes?estado=pendente");
      const porExec = Object.fromEntries(pend.map((a: { execucao: string }) => [a.execucao, a]));
      expect(Object.keys(porExec).sort()).toEqual(["1041", "1044", "1045", "1049"]);
      expect(porExec["1041"]).toMatchObject({ tipo: "acao", ferramenta: "mcp__claude_ai_Gmail__send_message", acao: "Enviar e-mail: Contrato do apartamento" });
      expect(porExec["1041"].rascunho).toMatch(/^Olá, equipe da Imobiliária Lar!/);
      expect(porExec["1045"].rascunho).toMatch(/Dentista \(Dra\. Helena\)/);
      expect(porExec["1049"]).toMatchObject({ tipo: "publicar" });
      expect(ex.aprovacao).toBe(porExec["1044"].id);
      const { corpo: resolvidas } = await p.api("GET", "/api/aprovacoes?estado=resolvidas");
      expect(resolvidas.map((a: { execucao: string; estado: string }) => `${a.execucao}:${a.estado}`).sort()).toEqual(["1046:aprovada", "1047:recusada", "1048:aprovada", "1050:aprovada"]);

      // a entrega de cada execução é a nota dela em entregas/, com o id da rota entregas/<id>
      for (const id of ["1039", "1040", "1041", "1044", "1045", "1046"]) {
        const { status, corpo: en } = await p.api("GET", `/api/entregas/${id}`);
        expect(status, `entregas/${id}`).toBe(200);
        expect(en.execucao).toBe(id);
        expect(existsSync(join(p.config.pastaDoCofre, en.caminho)), en.caminho).toBe(true);
      }
      // o artefato embutido vem pelo slug da pasta, não pelo id antigo do protótipo
      expect((await p.api("GET", "/api/entregas/1039")).corpo.artefato).toBe("preco-da-passagem-gru-lis");
      expect(existsSync(join(p.config.pastaDoCofre, "artefatos/preco-da-passagem-gru-lis/artefato.md"))).toBe(true);

      const { corpo: notifs } = await p.api("GET", "/api/notificacoes");
      expect(notifs.map((n: { rota: string }) => n.rota)).toEqual(expect.arrayContaining(["entregas/1039", "entregas/1040", "insights"]));

      // o estado inicial leva tudo isso (é dele que a loja hidrata)
      const { corpo: estado } = await p.api("GET", "/api/estado");
      expect(estado.execucoes.some((x: { id: string }) => x.id === "1037")).toBe(true);
      expect(estado.aprovacoes.filter((a: { estado: string }) => a.estado === "pendente")).toHaveLength(4);
    } finally {
      await p.fechar();
    }
  });

  it("as semeadas não rodam, e o contador de ids continua depois da maior", async () => {
    const p = await ponteDaDemonstracao();
    try {
      await new Promise((r) => setTimeout(r, 100));
      expect(p.execucoes.obter("1043")!.estado).toBe("fila");
      expect(p.execucoes.obter("1042")!.estado).toBe("rodando");
      const maior = Math.max(...JSON.parse(readFileSync(join(p.config.pastaDoCofre, ".lifeos/demonstracao/loja.json"), "utf8")).execucoes.map((r: { id: string }) => Number(r.id)));
      const nova = await p.pedir("um pedido novo");
      expect(Number(nova.id)).toBe(maior + 1);
      // cancelar uma de exemplo parada é só o registro (não há processo)
      expect((await p.api("POST", "/api/execucoes/1042/cancelar")).corpo.estado).toBe("cancelado");
    } finally {
      await p.fechar();
    }
  });

  it("as semeadas (paradas, na fila, \"rodando\") não seguram a Zona de perigo: apagar os dados funciona", async () => {
    const p = await ponteDaDemonstracao();
    try {
      expect(contar(p, "execucoes")).toBeGreaterThan(0);
      // a fila do servidor não conta as de exemplo como em andamento (nenhuma delas roda)
      const { corpo: srv } = await p.api("GET", "/api/servidor");
      expect(srv.fila).toEqual({ rodando: 0, fila: 0, aguardando: 0 });
      const r = await p.api("POST", "/api/servidor/perigo", { acao: "apagar-dados", confirmacao: "apagar" });
      expect(r.status, JSON.stringify(r.corpo)).toBe(200);
      expect(contar(p, "execucoes")).toBe(0);
      expect(contar(p, "notificacoes")).toBe(0);
    } finally {
      await p.fechar();
    }
  });

  it("uma execução sua em andamento segura a Zona de perigo, mesmo com as semeadas", async () => {
    const p = await ponteDaDemonstracao();
    try {
      await p.pedir("um pedido novo");
      const r = await p.api("POST", "/api/servidor/perigo", { acao: "apagar-dados", confirmacao: "apagar" });
      expect(r.status).toBe(409);
      expect(r.corpo.erro.mensagem).toMatch(/^Há 1 execuç/);
    } finally {
      await p.fechar();
    }
  });

  it("é idempotente: subir de novo não duplica nada, e as paradas continuam paradas", async () => {
    const antes = await ponteDaDemonstracao();
    const n = { ex: contar(antes, "execucoes"), ap: contar(antes, "aprovacoes"), en: contar(antes, "entregas"), no: contar(antes, "notificacoes") };
    expect(demo(antes).semear()).toMatchObject({ semeado: false });
    await antes.fechar();

    const depois = await ponteDaDemonstracao(antes.base);
    try {
      expect({ ex: contar(depois, "execucoes"), ap: contar(depois, "aprovacoes"), en: contar(depois, "entregas"), no: contar(depois, "notificacoes") }).toEqual(n);
      // o reinício da ponte não as interrompe nem põe a da fila para rodar
      expect(depois.execucoes.obter("1044")!.estado).toBe("aguardando");
      expect(depois.execucoes.obter("1043")!.estado).toBe("fila");
      expect(depois.execucoes.obter("1042")!.estado).toBe("rodando");
    } finally {
      await depois.fechar();
    }
  });

  it("aprovar uma semeada segue o caminho de uma interrompida, e Rodar de novo aplica a decisão", async () => {
    const p = await ponteDaDemonstracao();
    try {
      const { corpo: ap } = await p.api("GET", "/api/aprovacoes/1044");
      const r = await p.api("POST", `/api/aprovacoes/${ap.id}`, { decisao: "aprovar" });
      expect(r.corpo).toMatchObject({ estado: "aprovada", interrompida: true });
      expect(p.execucoes.obter("1044")!.estado).toBe("interrompida");

      const { status, corpo: nova } = await p.api("POST", "/api/execucoes/1044/reexecutar");
      expect(status).toBe(201);
      expect(nova).toMatchObject({ de: "1044", fluxo: "/pagar-contas", gatilho: "rotina" });
      const fim = await p.execucoes.esperar(nova.id);
      expect(fim.estado).toBe("feito");
      expect(etapa(fim, "paga")!.estado).toBe("feito");
      expect(p.aprovacoes.achar(nova.id)).toMatchObject({ estado: "aprovada", nota: "decisão tomada antes do reinício da ponte" });
    } finally {
      await p.fechar();
    }
  });

  it("reiniciar volta a demonstração ao início: tira o que foi criado nela e semeia de novo", async () => {
    const p = await ponteDaDemonstracao();
    try {
      const n = { ex: contar(p, "execucoes"), ap: contar(p, "aprovacoes"), en: contar(p, "entregas"), no: contar(p, "notificacoes") };
      const { corpo: ap } = await p.api("GET", "/api/aprovacoes/1045");
      await p.api("POST", `/api/aprovacoes/${ap.id}`, { decisao: "recusar" });
      const nova = await p.pedir("/diario");
      await p.execucoes.esperar(nova.id);
      expect(contar(p, "execucoes")).toBe(n.ex + 1);

      const r = demo(p).reiniciar();
      expect(r).toMatchObject({ semeado: true });
      expect({ ex: contar(p, "execucoes"), ap: contar(p, "aprovacoes"), en: contar(p, "entregas"), no: contar(p, "notificacoes") }).toEqual(n);
      expect(p.execucoes.obter(nova.id)).toBeUndefined();
      expect(p.execucoes.obter("1045")!.estado).toBe("aguardando");
      expect(p.aprovacoes.achar("1045")!.estado).toBe("pendente");
      // e a fila segue: a próxima continua depois da maior semeada (nunca reaproveita um id já mostrado)
      const outra = await p.pedir("mais um");
      expect(Number(outra.id)).toBeGreaterThan(1050);
    } finally {
      await p.fechar();
    }
  });

  it("nunca semeia num cofre que não é de demonstração", async () => {
    const p = await ponteDeTeste({ porta: PORTA });
    try {
      expect(contar(p, "execucoes")).toBe(0);
      expect(demo(p).ehDemonstracao()).toBe(false);
      expect(demo(p).semear()).toMatchObject({ semeado: false });
      expect(demo(p).reiniciar()).toMatchObject({ semeado: false });
      expect(contar(p, "execucoes") + contar(p, "aprovacoes") + contar(p, "notificacoes")).toBe(0);
    } finally {
      await p.fechar();
    }
  });

  it("não grava por cima de execuções que não são de exemplo", async () => {
    const base = temp("ocupado");
    mkdirSync(join(base, "cofre"), { recursive: true });
    const antes = await ponteDeTeste({ porta: PORTA, base });
    const ex = await antes.pedir("/diario"); // a 1037, de verdade
    await antes.execucoes.esperar(ex.id);
    await antes.fechar();
    rmSync(join(base, "cofre"), { recursive: true, force: true });
    cpSync(modelo, join(base, "cofre"), { recursive: true });

    const depois = await ponteDeTeste({ porta: PORTA, base });
    try {
      expect(depois.execucoes.obter("1037")!.demonstracao).toBeUndefined();
      expect(contar(depois, "execucoes")).toBe(1);
      expect(demo(depois).semear()).toMatchObject({ semeado: false, motivo: expect.stringMatching(/#1037/) });
    } finally {
      await depois.fechar();
    }
  });
});

describe("demonstração: depois da instalação", () => {
  it("POST /api/instalacao com comeco: demonstracao gera o cofre e semeia o histórico", async () => {
    const pasta = join(temp("instalar"), "lifeos");
    const config = lerConfig({ LIFEOS_PORTA: String(PORTA), LIFEOS_COFRE: pasta, LIFEOS_DADOS: temp("dados"), LIFEOS_CONFIG: temp("config"), LIFEOS_MOTOR: "simulado" });
    const { app, ctx } = await criarServidor({ config, db: abrirBanco(":memory:"), token: "t".repeat(64), registrar: false });
    await app.ready();
    try {
      expect((ctx.db.prepare("SELECT COUNT(*) AS n FROM execucoes").get() as { n: number }).n).toBe(0);
      const r = await app.inject({
        method: "POST",
        url: "/api/instalacao",
        headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": "t".repeat(64), "content-type": "application/json" },
        payload: JSON.stringify({ pasta, comeco: "demonstracao" }),
      });
      expect(r.statusCode, r.body).toBe(200);
      await esperarQue(() => !!ctx.db.prepare("SELECT 1 FROM execucoes WHERE id = '1044'").get(), 5000, "a 1044 semeada");
      const ap = ctx.db.prepare("SELECT estado, rascunho FROM aprovacoes WHERE execucao = '1044'").get() as { estado: string; rascunho: string };
      expect(ap.estado).toBe("pendente");
      expect(ap.rascunho).toMatch(/Condomínio/);
    } finally {
      await app.close();
    }
  }, 180_000);
});
