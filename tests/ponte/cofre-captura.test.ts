import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ServicoPropostas } from "../../ponte/src/contrato/servicos.ts";
import { acrescentarRegistro } from "../../ponte/src/cofre/entrada.ts";
import { escrever, montar, type Montagem } from "./cofre-ajuda.ts";

const ler = (m: Montagem, rel: string) => readFileSync(join(m.cofre, rel), "utf8");

describe("captura e caixa de entrada", () => {
  let m: Montagem;
  let propostas: ServicoPropostas;
  beforeEach(async () => {
    m = await montar();
    propostas = m.ctx.servicos.get("propostas") as ServicoPropostas;
  });
  afterEach(() => m.fechar());

  const capturar = async (texto: string, extra: Record<string, unknown> = {}) => {
    const r = await m.pedir("POST", "/api/captura", { texto, ...extra });
    expect(r.status).toBe(201);
    return r.corpo as { caminho: string; fm: Record<string, unknown>; validacao: { ok: boolean } };
  };
  const idDe = (c: string) => c.replace(/^entrada\//, "").replace(/\.md$/, "");

  it("grava entrada/AAAA-MM-DD-HHMMSS-<slug>.md do tipo captura", async () => {
    const n = await capturar("Ligar para o encanador amanhã cedo, sem falta");
    expect(n.caminho).toMatch(/^entrada\/\d{4}-\d{2}-\d{2}-\d{6}-ligar-para-o-encanador-amanha-cedo\.md$/);
    expect(n.fm).toMatchObject({ tipo: "captura", origem: "captura", formato: "texto", triada: false, estagio: "rabisco", tags: ["captura"] });
    expect(n.fm.criada).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    expect(n.validacao.ok).toBe(true);
    const link = await capturar("https://exemplo.com.br/artigo?x=1", { origem: "chat" });
    expect(link.fm.formato).toBe("link");
    expect(link.caminho).toContain("exemplo-com-br");
    expect((await m.pedir("POST", "/api/captura", { texto: "" })).status).toBe(400);
  });

  it("lista esperando e triadas, com a sugestão do Claude", async () => {
    const a = await capturar("Comprar lâmpada");
    await capturar("Ideia: um jardim vertical");
    propostas.criar({ tipo: "destino", alvo: a.caminho, motivo: "começa com verbo de ação", dados: { destino: "tarefa" }, execucao: "9" });
    const r = await m.pedir("GET", "/api/entrada");
    expect(r.corpo.esperando).toHaveLength(2);
    const item = r.corpo.esperando.find((i: { caminho: string }) => i.caminho === a.caminho);
    expect(item.sugestao).toMatchObject({ destino: "tarefa", motivo: "começa com verbo de ação" });
    expect(item.texto).toBe("Comprar lâmpada");
  });

  it("aceitar a sugestão: tarefa, e a captura fica em entrada/ como triada", async () => {
    const a = await capturar("Comprar lâmpada");
    const pid = propostas.criar({ tipo: "destino", alvo: a.caminho, motivo: "verbo", dados: { destino: "tarefa" }, execucao: "9" });
    const r = await m.pedir("POST", `/api/entrada/${idDe(a.caminho)}/destino`, {});
    expect(r.status).toBe(200);
    expect(r.corpo.captura.fm).toMatchObject({ triada: true, destino: "tarefa" });
    expect(r.corpo.criada).toMatch(/^tarefas\/caixa-de-entrada\/t-.+\.md$/);
    expect(ler(m, r.corpo.criada)).toContain("titulo: Comprar lâmpada");
    expect(existsSync(join(m.cofre, a.caminho))).toBe(true);
    const lista = await m.pedir("GET", "/api/entrada");
    expect(lista.corpo.esperando).toHaveLength(0);
    expect(lista.corpo.triadas).toHaveLength(1);
    expect((await m.pedir("GET", "/api/triagem?estado=aceita")).corpo.map((p: { id: string }) => p.id)).toEqual([pid]);
    expect((await m.pedir("POST", `/api/entrada/${idDe(a.caminho)}/destino`, { destino: "rabisco" })).status).toBe(409);
  });

  it("rabisco, juntar, registro e descartar", async () => {
    escrever(m.cofre, "casa/encanador.md", "# Encanador\n\nJoão, (11) 0000-0000.\n");
    escrever(m.cofre, "financas/gastos.md", "# Gastos\n\n## Da caixa de entrada\n\n- 01/11 · padaria\n\n## Outra\n");
    const r1 = await capturar("Um jardim vertical na varanda");
    const r2 = await capturar("O encanador atende sábado");
    const r3 = await capturar("R$ 32 na farmácia");
    const r4 = await capturar("repetida");

    const rab = await m.pedir("POST", `/api/entrada/${idDe(r1.caminho)}/destino`, { destino: "rabisco" });
    expect(rab.corpo.criada).toBe("ideias/um-jardim-vertical-na-varanda.md");
    expect(ler(m, rab.corpo.criada)).toContain(`nasceu_de: '[[${r1.caminho.replace(/\.md$/, "")}]]'`);
    expect(ler(m, rab.corpo.criada)).toContain("estagio: rabisco");

    const jun = await m.pedir("POST", `/api/entrada/${idDe(r2.caminho)}/destino`, { destino: "juntar", alvo: "encanador" });
    expect(jun.corpo.alvo).toBe("casa/encanador.md");
    expect(ler(m, "casa/encanador.md")).toMatch(/João, \(11\) 0000-0000\.\n\nO encanador atende sábado \*\(anotado em \d{2}\/\d{2}\)\*\n$/);

    const reg = await m.pedir("POST", `/api/entrada/${idDe(r3.caminho)}/destino`, { destino: "registro", alvo: "financas/gastos.md" });
    expect(reg.status).toBe(200);
    expect(ler(m, "financas/gastos.md")).toMatch(/- 01\/11 · padaria\n- \d{2}\/\d{2} · R\$ 32 na farmácia\n\n## Outra/);

    const desc = await m.pedir("POST", `/api/entrada/${idDe(r4.caminho)}/destino`, { destino: "descartar" });
    expect(desc.corpo.captura.fm.destino).toBe("descartar");
    expect(existsSync(join(m.cofre, r4.caminho))).toBe(true);

    expect((await m.pedir("POST", `/api/entrada/nao-existe/destino`, { destino: "rabisco" })).status).toBe(404);
    expect((await m.pedir("POST", `/api/entrada/${encodeURIComponent("../CLAUDE")}/destino`, { destino: "rabisco" })).status).toBe(400);
  });

  it("destino que é uma pasta: a captura vai para lá", async () => {
    const a = await capturar("Roteiro de Lisboa");
    const r = await m.pedir("POST", `/api/entrada/${idDe(a.caminho)}/destino`, { destino: "viagens" });
    expect(r.status).toBe(200);
    expect(r.corpo.captura.caminho).toBe(`viagens/${a.caminho.slice("entrada/".length)}`);
    expect(r.corpo.captura.fm).toMatchObject({ triada: true, destino: "viagens" });
    expect(existsSync(join(m.cofre, a.caminho))).toBe(false);
  });

  it("acrescentarRegistro cria o título quando falta", () => {
    expect(acrescentarRegistro("# Treino\n", "- 02/12 · corrida")).toBe("# Treino\n\n## Da caixa de entrada\n\n- 02/12 · corrida\n");
  });
});

describe("triagem", () => {
  let m: Montagem;
  let propostas: ServicoPropostas;
  beforeEach(async () => {
    m = await montar();
    propostas = m.ctx.servicos.get("propostas") as ServicoPropostas;
    escrever(m.cofre, "ideias/sono.md", "# Sono\n");
    escrever(m.cofre, "ideias/cafe.md", "# Café\n\n**Ver também:** [[ideias/agua]]\n");
    escrever(m.cofre, "ideias/agua.md", "# Água\n");
    escrever(m.cofre, "ideias/dormir-cedo.md", "# Dormir cedo\n\nDormir antes das 23h.\n");
    escrever(m.cofre, "casa/rotina.md", "Ver [[ideias/dormir-cedo]].\n");
  });
  afterEach(() => m.fechar());

  const decidir = (id: string, acao: string, dados?: Record<string, unknown>) => m.pedir("POST", `/api/triagem/${id}`, { acao, dados });

  it("ligar escreve **Ver também:** (ou acrescenta à linha que existe)", async () => {
    const p1 = propostas.criar({ tipo: "ligar", alvo: "ideias/sono.md", motivo: "falam de energia", dados: { para: "ideias/cafe.md" }, execucao: "1" });
    const p2 = propostas.criar({ tipo: "ligar", motivo: "x", dados: { notas: ["ideias/cafe.md", "ideias/sono.md"] }, execucao: "1" });
    expect((await decidir(p1, "aceitar")).corpo.estado).toBe("aceita");
    expect(readFileSync(join(m.cofre, "ideias/sono.md"), "utf8")).toBe("# Sono\n\n**Ver também:** [[ideias/cafe]]\n");
    await decidir(p2, "aceitar");
    expect(readFileSync(join(m.cofre, "ideias/cafe.md"), "utf8")).toContain("**Ver também:** [[ideias/agua]], [[ideias/sono]]");
  });

  it("nota nova (com ajuste), recusar e editar", async () => {
    const p = propostas.criar({
      tipo: "nota_nova",
      motivo: "três rabiscos dizem o mesmo",
      dados: { titulo: "Dormir cedo rende mais", texto: "Rascunho do Claude.", liga_com: ["ideias/sono"], nasceu_de: ["ideias/dormir-cedo"] },
      execucao: "2",
    });
    const editada = await decidir(p, "editar", { texto: "Com as minhas palavras." });
    expect(editada.corpo).toMatchObject({ estado: "pendente", dados: { texto: "Com as minhas palavras." } });
    const ok = await decidir(p, "aceitar");
    expect(ok.corpo.resultado.criada).toBe("ideias/dormir-cedo-rende-mais.md");
    const texto = readFileSync(join(m.cofre, "ideias/dormir-cedo-rende-mais.md"), "utf8");
    expect(texto).toContain("estagio: permanente");
    expect(texto).toContain("Com as minhas palavras.");
    expect(texto).toContain("**Liga com:** [[ideias/sono]]");
    expect((await decidir(p, "recusar")).status).toBe(409);

    const q = propostas.criar({ tipo: "solta", alvo: "ideias/agua.md", motivo: "sozinha", dados: { para: "ideias/cafe.md" }, execucao: "2" });
    expect((await decidir(q, "recusar")).corpo.estado).toBe("recusada");
    expect(readFileSync(join(m.cofre, "ideias/agua.md"), "utf8")).toBe("# Água\n");
    expect((await m.pedir("GET", "/api/triagem?estado=pendente")).corpo).toEqual([]);
    expect((await decidir("p-nao-existe", "aceitar")).status).toBe(404);
  });

  it("duplicada: junta o texto, aponta as ligações para a que fica e manda a outra para a lixeira", async () => {
    const p = propostas.criar({ tipo: "duplicada", motivo: "dizem o mesmo", dados: { fica: "ideias/sono.md", sai: "ideias/dormir-cedo.md" }, execucao: "3" });
    const r = await decidir(p, "aceitar");
    expect(r.corpo.resultado).toMatchObject({ fica: "ideias/sono.md", sai: "ideias/dormir-cedo.md", reescritas: ["casa/rotina.md"] });
    expect(readFileSync(join(m.cofre, "ideias/sono.md"), "utf8")).toContain("**Também anotei:** # Dormir cedo");
    expect(readFileSync(join(m.cofre, "casa/rotina.md"), "utf8")).toBe("Ver [[ideias/sono]].\n");
    expect(existsSync(join(m.cofre, "ideias/dormir-cedo.md"))).toBe(false);
    expect((await m.pedir("GET", "/api/lixeira")).corpo[0].caminho).toBe("ideias/dormir-cedo.md");
  });

  it("evento proposto vira nota em agenda/eventos/, e tipos inválidos são recusados", async () => {
    const p = propostas.criar({
      tipo: "evento",
      motivo: "bloco de foco",
      dados: { titulo: "Foco: relatório", inicio: "2026-12-01T09:00:00-03:00", fim: "2026-12-01T10:30:00-03:00" },
      execucao: "4",
    });
    const r = await decidir(p, "aceitar");
    const caminho = r.corpo.resultado.criada as string;
    expect(caminho).toMatch(/^agenda\/eventos\/ev-.+\.md$/);
    const nota = await m.pedir("GET", `/api/nota?c=${encodeURIComponent(caminho)}`);
    expect(nota.corpo.validacao.ok).toBe(true);
    expect(() => propostas.criar({ tipo: "ligacao" as never, motivo: "", dados: {}, execucao: "4" })).toThrow();
    expect(m.mudancas("propostas").length).toBeGreaterThan(0);
  });

  it("evento proposto numa agenda local do agendas.yaml (pelo id) vira nota; numa do Google, vai para a fila", async () => {
    escrever(m.cofre, "agenda/agendas.yaml", "- { id: pessoal, nome: Pessoal, tipo: local }\n- { id: trabalho, nome: Trabalho, tipo: google }\n");
    const local = propostas.criar({
      tipo: "evento",
      motivo: "bloco de foco",
      dados: { titulo: "Foco", agenda: "pessoal", inicio: "2026-12-02T09:00:00-03:00", fim: "2026-12-02T10:00:00-03:00" },
      execucao: "5",
    });
    const r = await decidir(local, "aceitar");
    expect(r.status).toBe(200);
    expect(r.corpo.resultado.criada).toMatch(/^agenda\/eventos\/ev-.+\.md$/);
    expect(readFileSync(join(m.cofre, r.corpo.resultado.criada as string), "utf8")).toContain("agenda: pessoal");

    const google = propostas.criar({
      tipo: "evento",
      motivo: "reunião",
      dados: { titulo: "Reunião", agenda: "trabalho", inicio: "2026-12-02T14:00:00-03:00", fim: "2026-12-02T15:00:00-03:00" },
      execucao: "5",
    });
    const g = await decidir(google, "aceitar");
    // sem conector, a fila recusa: o evento do Google não vira arquivo no cofre
    expect(g.status).toBe(409);
  });
});
