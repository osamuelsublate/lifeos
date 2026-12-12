import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { configDeTeste, dubleDeExecucoes, dubleDeNotificacoes, escrever, rotinaYaml } from "./_agendador-ajuda.ts";

const PORTA = 7802;
const TOKEN = "a".repeat(64);
const H = { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN };

let app: FastifyInstance | null = null;

afterEach(async () => {
  await app?.close();
  app = null;
});

async function subir(preparar?: (ctx: Contexto) => void) {
  const config = configDeTeste(PORTA);
  escrever(config.pastaDoCofre, ".lifeos/rotinas/resumo-do-dia.yaml", rotinaYaml({ ligada: false }));
  const s = await criarServidor({ config, db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  app = s.app;
  preparar?.(s.ctx);
  return s;
}

const pedir = (metodo: "GET" | "POST" | "PUT", url: string, payload?: unknown) =>
  app!.inject({ method: metodo, url, headers: H, ...(payload !== undefined ? { payload: payload as object } : {}) });

describe("rotas de rotinas", () => {
  it("GET /api/rotinas traz o aviso honesto e as rotinas na forma da tela", async () => {
    await subir();
    const r = await pedir("GET", "/api/rotinas");
    expect(r.statusCode).toBe(200);
    const corpo = r.json();
    expect(corpo.aviso).toBe("O LifeOS precisa estar ligado para a rotina rodar.");
    expect(corpo.rotinas).toHaveLength(1);
    expect(corpo.rotinas[0]).toMatchObject({
      id: "resumo-do-dia",
      nome: "Resumo do dia",
      skill: "/resumo-do-dia",
      fluxo: "/resumo-do-dia",
      modelo: "Sonnet",
      ag: { freq: "dia", hora: "07:00" },
      quando: "todo dia às 07:00",
      cron: "0 7 * * *",
      ligada: false,
      livre: ["Ler as notas", "Buscar nas notas", "Publicar o resultado em Entregas", "Ler a agenda"],
      aprova: ["Send message"],
      nunca: ["Rodar comandos no terminal"],
      avisa: "Entregas · Notificação se der problema",
      hist: [],
      arquivo: ".lifeos/rotinas/resumo-do-dia.yaml",
    });
    expect(corpo.rotinas[0].proxima).toMatch(/^(hoje|amanhã) 07:00$/);
    expect(corpo.rotinas[0]).not.toHaveProperty("teto");
  });

  it("GET /api/estado inclui as fatias rotinas (com próxima) e skills", async () => {
    await subir();
    const e = (await pedir("GET", "/api/estado")).json();
    expect(e.rotinas[0].proxima).toMatch(/07:00$/);
    expect(e.rotinas[0].proximaEm).toBeGreaterThan(Date.now());
    expect(Array.isArray(e.skills)).toBe(true);
  });

  it("ligar, pausar e a rotina inexistente", async () => {
    const { ctx } = await subir();
    let r = await pedir("POST", "/api/rotinas/resumo-do-dia/ligar");
    expect(r.statusCode).toBe(200);
    expect(r.json().ligada).toBe(true);
    const ag = ctx.servicos.get("agendador") as { agendadas(): Array<{ id: string }> };
    expect(ag.agendadas().map((a) => a.id)).toEqual(["resumo-do-dia"]);
    r = await pedir("POST", "/api/rotinas/resumo-do-dia/pausar");
    expect(r.json().ligada).toBe(false);
    expect(ag.agendadas()).toEqual([]);
    expect(readFileSync(join(ctx.config.pastaDoCofre, ".lifeos/rotinas/resumo-do-dia.yaml"), "utf8")).toMatch(/^ligada: false$/m);
    r = await pedir("POST", "/api/rotinas/nao-existe/ligar");
    expect(r.statusCode).toBe(404);
    expect(r.json().erro.mensagem).toMatch(/não existe/);
  });

  it("PUT muda o horário (pelo `ag` da tela) e o modelo; inválido volta 400 em português", async () => {
    await subir();
    let r = await pedir("PUT", "/api/rotinas/resumo-do-dia", { ag: { freq: "semana", dia: 4, hora: "18:00" }, modelo: "Opus" });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ cron: "0 18 * * 5", quando: "toda sexta às 18:00", modelo: "Opus" });
    r = await pedir("PUT", "/api/rotinas/resumo-do-dia", { quando: { frequencia: "diaria", hora: "29:00" } });
    expect(r.statusCode).toBe(400);
    expect(r.json().erro.mensagem).toMatch(/hora/);
    r = await pedir("PUT", "/api/rotinas/resumo-do-dia", { modelo: "gpt" });
    expect(r.statusCode).toBe(400);
  });

  it("PUT aceita `ag: { freq: 'manual' }` da tela: sem cron e sem próxima", async () => {
    await subir();
    const r = await pedir("PUT", "/api/rotinas/resumo-do-dia", { ag: { freq: "manual" } });
    expect(r.statusCode).toBe(200);
    expect(r.json().cron ?? "").toBe("");
  });

  it("POST /api/rotinas cria a rotina pausada, com id do nome", async () => {
    const { ctx } = await subir();
    const r = await pedir("POST", "/api/rotinas", { nome: "Revisão de hábitos", skill: "/revisar-habitos", quando: { frequencia: "semanal", dias: ["dom"], hora: "20:00" }, teto_usd: 0.2 });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ id: "revisao-de-habitos", ligada: false, cron: "0 20 * * 0" });
    const texto = readFileSync(join(ctx.config.pastaDoCofre, ".lifeos/rotinas/revisao-de-habitos.yaml"), "utf8");
    expect(texto).toContain('cron: "0 20 * * 0"');
    expect(texto).toContain('hora: "20:00"');
    // o teto_usd de quem ainda manda é ignorado: não vai para o arquivo
    expect(texto).not.toContain("teto_usd");
    const outra = await pedir("POST", "/api/rotinas", { nome: "Revisão de hábitos", skill: "/revisar-habitos", quando: { frequencia: "diaria", hora: "09:00" } });
    expect(outra.json().id).toBe("revisao-de-habitos-2");
    expect((await pedir("POST", "/api/rotinas", { nome: "Sem skill" })).statusCode).toBe(400);
  });

  it("rodar agora abre a execução com origem rotina, e entra no histórico", async () => {
    const ex = dubleDeExecucoes();
    await subir((ctx) => ctx.servicos.set("execucoes", ex.servico));
    const r = await pedir("POST", "/api/rotinas/resumo-do-dia/rodar");
    expect(r.statusCode).toBe(200);
    expect(ex.abertas[0]!.pedido).toMatchObject({ pedido: "/resumo-do-dia", origem: "rotina", modelo: "sonnet" });
    expect(ex.abertas[0]!.extra).toMatchObject({ rotina: "resumo-do-dia" });
    expect(ex.abertas[0]!.extra).not.toHaveProperty("teto");
    expect(ex.abertas[0]!.extra).not.toHaveProperty("maxTurnos");
    expect(r.json().rotina.hist).toEqual(["feito"]);
    const pagina = (await pedir("GET", "/api/rotinas/resumo-do-dia")).json();
    expect(pagina.historico[0]).toMatchObject({ id: ex.abertas[0]!.execucao.id, motivo: "agora", estado: "feito" });
    expect(pagina.custoMes).toBeCloseTo(0.03);
  });

  it("rodar sem o serviço de execuções: 503 com a mensagem, e notifica", async () => {
    const n = dubleDeNotificacoes();
    await subir((ctx) => {
      ctx.servicos.set("notificacoes", n.servico);
      ctx.servicos.delete("execucoes"); // a frente execuções registra o serviço de verdade: aqui ele falta de propósito
    });
    const r = await pedir("POST", "/api/rotinas/resumo-do-dia/rodar");
    expect(r.statusCode).toBe(503);
    expect(r.json().erro.mensagem).toMatch(/não rodou/);
    expect(n.criadas).toHaveLength(1);
  });
});
