import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ServicoIndice } from "../../ponte/src/contrato/servicos.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import type { IndiceDoCofre } from "../../ponte/src/indice/servico.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { criarCofre, escrever } from "./indice-ajuda.ts";

const PORTA = 7760;
const TOKEN = "t".repeat(64);
let app: FastifyInstance;
let ctx: Contexto;
let raiz: string;
let pastas: string[];

const pedir = async (url: string) => {
  const r = await app.inject({ method: "GET", url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN } });
  return { status: r.statusCode, corpo: r.json() as any };
};

beforeAll(async () => {
  raiz = criarCofre();
  const dados = mkdtempSync(join(tmpdir(), "lifeos-dados-"));
  const config = mkdtempSync(join(tmpdir(), "lifeos-config-"));
  pastas = [raiz, dados, config];
  const base = lerConfig({ LIFEOS_PORTA: String(PORTA), LIFEOS_COFRE: raiz, LIFEOS_DADOS: dados, LIFEOS_CONFIG: config, LIFEOS_MOTOR: "simulado" });
  ({ app, ctx } = await criarServidor({ config: base, db: abrirBanco(":memory:"), token: TOKEN, registrar: false }));
  await app.ready();
});
afterAll(async () => {
  await app.close();
  for (const p of pastas) rmSync(p, { recursive: true, force: true });
});

describe("rotas do índice", () => {
  it("indexa ao ligar e registra o serviço", async () => {
    const s = ctx.servicos.get("indice") as ServicoIndice;
    expect(s).toBeDefined();
    expect((await s.buscar("ceramica")).map((r) => r.caminho)).toEqual(["pessoas/ana.md"]);
    expect(ctx.db.prepare("SELECT valor FROM meta WHERE chave = 'versao_indice'").get()).toBeTruthy();
  });

  it("GET /api/estado leva a fatia notas: árvore e propriedades, sem corpo, nas três gavetas em ordem", async () => {
    const { status, corpo } = await pedir("/api/estado");
    expect(status).toBe(200);
    const notas = corpo.notas;
    expect(notas.gavetas.map((g: any) => g.id)).toEqual(["notas", "artefatos", "registros"]);
    expect(notas.gavetas.map((g: any) => g.nome)).toEqual(["Notas", "Artefatos", "Registros"]);
    const [gNotas, gArt, gReg] = notas.gavetas;
    // entrada/ e ideias/ vêm primeiro em Notas, nesta ordem; o resto por nome
    expect(gNotas.pastas.map((p: any) => p.nome)).toEqual(["entrada", "ideias", "pessoas", "trabalho", "viagens"]);
    expect(gNotas.pastas.find((p: any) => p.nome === "trabalho").n).toBe(2);
    // a pasta de um app (pelo manifesto) é Registros
    expect(gReg.pastas.map((p: any) => p.nome)).toEqual(["diario", "financas", "leituras", "tarefas"]);
    expect(gArt.artefatos).toEqual([
      expect.objectContaining({ id: "gastos", titulo: "Gastos de novembro", tipo: "grafico", nota: "artefatos/gastos/artefato.md" }),
    ]);
    expect(notas.raiz).toEqual(["CLAUDE.md", "quebrada.md"]);

    const ana = notas.arquivos.find((a: any) => a.c === "pessoas/ana.md");
    expect(ana).toMatchObject({ titulo: "Ana", tipo: "pessoa", gaveta: "notas", valida: true });
    expect(ana.props).toEqual([
      { k: "tipo", t: "texto", v: "pessoa" },
      { k: "aniversario", t: "data", v: "2026-12-03" },
      { k: "com", t: "link", v: "viagens/lisboa" },
    ]);
    expect(typeof ana.quando).toBe("number");
    // nada de corpo
    expect(JSON.stringify(notas)).not.toContain("cerâmica");
    expect(notas.arquivos.find((a: any) => a.c === "quebrada.md").motivos[0]).toMatch(/frontmatter/);
    expect(notas.total).toBe(notas.arquivos.length);
  });

  it("GET /api/arvore é a mesma árvore", async () => {
    const [a, e] = await Promise.all([pedir("/api/arvore"), pedir("/api/estado")]);
    expect(a.corpo).toEqual(e.corpo.notas);
  });

  it("GET /api/busca com filtros", async () => {
    const r = await pedir(`/api/busca?q=${encodeURIComponent("CORAÇÃO")}&pasta=ideias`);
    expect(r.status).toBe(200);
    expect(r.corpo.q).toBe("CORAÇÃO");
    expect(r.corpo.resultados.map((x: any) => x.caminho)).toEqual(["ideias/Coração tranquilo.md"]);
    expect(r.corpo.resultados[0].trecho).toContain("<mark>");
    const d = await pedir("/api/busca?tipo=diario&de=2026-11-24&ate=2026-11-24");
    expect(d.corpo.resultados.map((x: any) => x.caminho)).toEqual(["diario/2026-11-24.md"]);
    expect(d.corpo.total).toBe(1);
    expect((await pedir("/api/busca?q=x&de=ontem")).status).toBe(400);
  });

  it("GET /api/ligacoes devolve as de ida, as de volta e as quebradas", async () => {
    const r = await pedir(`/api/ligacoes?c=${encodeURIComponent("ideias/Coração tranquilo.md")}`);
    expect(r.status).toBe(200);
    expect(r.corpo.saidas.map((s: any) => [s.alvo, s.para])).toEqual([
      ["Planejamento semanal", "ideias/Planejamento semanal.md"],
      ["nao-existe", null],
    ]);
    expect(r.corpo.quebradas).toHaveLength(1);
    expect(r.corpo.entradas.map((e: any) => e.c)).toEqual(["pessoas/ana.md"]);
    expect((await pedir("/api/ligacoes?c=nao/existe.md")).status).toBe(404);
    expect((await pedir("/api/ligacoes")).status).toBe(400);
  });

  it("GET /api/grafo: nós com grupo e estágio; elos sem repetir; ligações de pasta opcionais", async () => {
    const com = (await pedir("/api/grafo")).corpo;
    const sem = (await pedir("/api/grafo?estrutura=0")).corpo;
    const no = com.nos.find((n: any) => n.id === "ideias/Coração tranquilo.md");
    expect(no).toMatchObject({ grupo: "ideias", estagio: "permanente", titulo: "Coração tranquilo" });
    expect(com.nos.find((n: any) => n.id === "CLAUDE.md").grupo).toBe("raiz");
    expect(com.elos).toContainEqual(["ideias/Coração tranquilo.md", "ideias/CLAUDE.md"]);
    expect(sem.elos).not.toContainEqual(["ideias/Coração tranquilo.md", "ideias/CLAUDE.md"]);
    expect(sem.elos.length).toBeLessThan(com.elos.length);
    const chaves = com.elos.map(([a, b]: string[]) => [a, b].sort().join("|"));
    expect(new Set(chaves).size).toBe(chaves.length);
    expect(com.total).toBe(com.nos.length);
  });

  it("GET /api/galaxia: o Claude no centro e skills, rotinas, apps com as notas, artefatos e notas em volta", async () => {
    const { corpos } = (await pedir("/api/galaxia")).corpo;
    const por = (id: string) => corpos.find((c: any) => c.id === id);
    expect(corpos[0]).toMatchObject({ id: "claude", tipo: "claude" });
    expect(por("skill:/diario")).toMatchObject({ tipo: "skill", rota: "skills/diario", desc: expect.stringContaining("Fecha o dia") });
    expect(por("rotina:Diário")).toMatchObject({ tipo: "rotina", desc: "22:30 · todo dia", rota: "rotinas/diario" });
    expect(por("app:Leituras")).toMatchObject({ tipo: "app", rota: "apps/leituras" });
    expect(por("appnota:leituras/Por que nós dormimos.md")).toMatchObject({ pai: "app:Leituras", rota: "memoria/leituras/Por que nós dormimos.md" });
    expect(por("app:Diário")).toBeDefined();
    expect(por("appnota:diario/2026-11-24.md")).toMatchObject({ pai: "app:Diário", desc: "Hoje foi um dia bom, treinei cedo e dormi bem." });
    expect(por("artefato:gastos")).toMatchObject({ nome: "Gastos de novembro", grupo: "grafico", rota: "memoria/artefatos/gastos/artefato.md" });
    expect(por("nota:ideias/Coração tranquilo.md")).toMatchObject({ grupo: "Ideias", nome: "Coração tranquilo" });
    // fora: CLAUDE.md, arquivos da raiz, registros no disco de notas, a nota do artefato
    const ids = corpos.map((c: any) => c.id);
    expect(ids.some((i: string) => i.endsWith("CLAUDE.md"))).toBe(false);
    expect(ids).not.toContain("nota:quebrada.md");
    expect(ids).not.toContain("nota:diario/2026-11-24.md");
    expect(ids).not.toContain("nota:artefatos/gastos/artefato.md");
  });

  it("GET /api/para-rever", async () => {
    const r = await pedir("/api/para-rever");
    expect(r.corpo.notas.map((n: any) => n.caminho)).toEqual(["diario/2026-11-25.md", "quebrada.md", "tarefas/casa/comprar filtro.md"]);
  });

  it("acompanha o evento muda de notas (criou, mudou, removeu)", async () => {
    const indice = ctx.servicos.get("indice") as IndiceDoCofre;
    const esperar = () => indice.remover("__nada__.md"); // entra na fila depois do evento
    escrever(raiz, "ideias/Nova ideia.md", "# Nova ideia\n\nUma ideia sobre jabuticaba.\n");
    ctx.eventos.mudou({ recurso: "notas", id: "ideias/Nova ideia.md", op: "criou" });
    await esperar();
    expect((await pedir("/api/busca?q=jabuticaba")).corpo.total).toBe(1);
    rmSync(join(raiz, "ideias/Nova ideia.md"));
    ctx.eventos.mudou({ recurso: "notas", id: "ideias/Nova ideia.md", op: "removeu" });
    await esperar();
    expect((await pedir("/api/busca?q=jabuticaba")).corpo.total).toBe(0);
  });

  it("pede o token", async () => {
    const r = await app.inject({ method: "GET", url: "/api/arvore", headers: { host: `127.0.0.1:${PORTA}` } });
    expect(r.statusCode).toBe(401);
  });
});
