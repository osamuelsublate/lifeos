import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import { diaDaSemana, hoje, isoLocal, somarDias } from "../../ponte/src/dominio/tempo.ts";
import { FUSO, escreverArquivo, existeArquivo, lerArquivo, montar, type Montado } from "./dominio-dubles.ts";

let m: Montado;
let h: string;
beforeEach(async () => {
  m = await montar();
  h = hoje(FUSO);
});
afterEach(async () => {
  await m.fechar();
});

const habito = (id: string) => m.ctx.db.prepare("SELECT * FROM habitos WHERE id = ?").get(id) as Record<string, unknown> | undefined;
const linha = (habito: string, data: string, valor = 1) => JSON.stringify({ habito, data, valor, em: `${data}T08:00:00-03:00` });

describe("hábitos", () => {
  it("cria com a forma do front e guarda no schema", async () => {
    const r = await m.pedir("POST", "/api/habitos", { nome: "Meditar", repete: "dia", inicio: "07:00", dominio: "saude", meta: "10 min pela manhã", ic: "lotus" });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({
      id: "meditar",
      nome: "Meditar",
      ic: "lotus",
      meta: "10 min pela manhã",
      dominio: "saude",
      repete: "dia",
      inicio: "07:00",
      fim: "07:30",
      seq: 0,
      hoje: false,
      hojeEDia: true,
      numeros: { atual: 0, melhor: 0, total: 0, taxa: 0 },
    });
    expect(r.corpo.hist).toHaveLength(34);
    expect(r.corpo.hist.every((v: number) => v === -1)).toBe(true); // antes de o hábito existir
    // desde a onda 6.4, o hábito mora no banco: nenhuma nota nova no cofre
    expect(habito("meditar")).toMatchObject({ nome: "Meditar", icone: "lotus", descricao: "10 min pela manhã", lista: "saude", inicio: "07:00", caminho: "habitos/meditar.md" });
    expect(await existeArquivo(m.raiz, "habitos/meditar.md")).toBe(false);

    const outro = await m.pedir("POST", "/api/habitos", { nome: "Meditar" });
    expect(outro.corpo.id).toBe("meditar-2");
    expect((await m.pedir("POST", "/api/habitos", { nome: "" })).status).toBe(400);
  });

  it("check-in alterna, grava no registro e mexe nos números", async () => {
    await m.pedir("POST", "/api/habitos", { nome: "Água" });
    const a = await m.pedir("POST", "/api/habitos/agua/checkin", {});
    expect(a.corpo).toMatchObject({ hoje: true, valorHoje: 1, numeros: { atual: 1, melhor: 1, total: 1, taxa: 100 } });
    const b = await m.pedir("POST", "/api/habitos/agua/checkin", {});
    expect(b.corpo).toMatchObject({ hoje: false, numeros: { atual: 0, total: 0 } });
    const c = await m.pedir("POST", "/api/habitos/agua/checkin", { feito: true });
    expect(c.corpo.hoje).toBe(true);
    const reg = m.ctx.db.prepare("SELECT habito, data, valor, em FROM habitos_registros ORDER BY seq").all() as Array<{ habito: string; data: string; valor: number; em: string }>;
    expect(await existeArquivo(m.raiz, "habitos/registro.jsonl")).toBe(false);
    expect(reg.map((l) => [l.habito, l.data, l.valor])).toEqual([
      ["agua", h, 1],
      ["agua", h, 0],
      ["agua", h, 1],
    ]);
    expect(reg[0].em).toMatch(/[+-]\d{2}:\d{2}$/);
    expect(m.eventos.some((e) => (e.dado as { recurso: string; op: string }).recurso === "habitos" && (e.dado as { op: string }).op === "mudou")).toBe(true);

    expect((await m.pedir("POST", "/api/habitos/agua/checkin", { data: somarDias(h, 1) })).status).toBe(400);
    expect((await m.pedir("POST", "/api/habitos/agua/checkin", { data: "2026-13-01" })).status).toBe(400);
    expect((await m.pedir("POST", "/api/habitos/nao-tem/checkin", {})).status).toBe(404);
  });

  it("sequência, melhor sequência, total, taxa e o histórico de 34 dias", async () => {
    await escreverArquivo(m.raiz, "habitos/ler.md", `---\ntipo: habito\nnome: Ler\nrepete: dia\ncriada: ${somarDias(h, -60)}\n---\n`);
    const feitos = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13].map((k) => somarDias(h, -k)); // furo no dia −6
    await escreverArquivo(m.raiz, "habitos/registro.jsonl", feitos.map((d) => linha("ler", d)).join("\n") + "\n");
    let x = (await m.pedir("GET", "/api/habitos/ler")).corpo;
    expect(x.seq).toBe(5);
    expect(x.hist.slice(-6)).toEqual([0, 1, 1, 1, 1, 1]);
    expect(x.numeros).toMatchObject({ atual: 5, melhor: 7, total: 12 });
    x = (await m.pedir("POST", "/api/habitos/ler/checkin", {})).corpo;
    expect(x.numeros).toMatchObject({ atual: 6, melhor: 7, total: 13 });
    const diasDoMes = Number(h.slice(8));
    const feitosNoMes = [h, ...feitos].filter((d) => d.slice(0, 7) === h.slice(0, 7)).length;
    expect(x.numeros.taxa).toBe(Math.round((feitosNoMes / diasDoMes) * 100));
  });

  it("dias da semana: o front manda índices (0 = segunda), o cofre guarda siglas, e fora do dia não marca", async () => {
    const naoHoje = (diaDaSemana(h) + 6 + 1) % 7; // índice do front de amanhã: hoje não é dia
    const r = (await m.pedir("POST", "/api/habitos", { nome: "Treinar", repete: "semana", dias: [naoHoje] })).corpo;
    expect(r.dias).toEqual([naoHoje]);
    expect(r.hojeEDia).toBe(false);
    expect(JSON.parse(String(habito("treinar")!.dias))).toEqual([["seg", "ter", "qua", "qui", "sex", "sab", "dom"][naoHoje]]);
    const ck = await m.pedir("POST", "/api/habitos/treinar/checkin", {});
    expect(ck.status).toBe(409);
    expect(ck.corpo.erro.mensagem).toBe("Não é dia deste hábito.");
  });

  it("editar, arquivar e ler o check-in no formato do cofre-modelo", async () => {
    await m.pedir("POST", "/api/habitos", { nome: "Alongar" });
    const p = (await m.pedir("PATCH", "/api/habitos/alongar", { nome: "Alongar 10 min", inicio: "06:45" })).corpo;
    expect(p).toMatchObject({ nome: "Alongar 10 min", inicio: "06:45", fim: "07:15" });
    await m.pedir("PATCH", "/api/habitos/alongar", { arquivado: true });
    expect((await m.pedir("GET", "/api/habitos")).corpo).toEqual([]);
    expect((await m.pedir("GET", "/api/habitos?arquivados=1")).corpo).toHaveLength(1);

    await escreverArquivo(m.raiz, "habitos/meditar.md", `---\ntipo: habito\nnome: Meditar\nmeta: "10 min"\nrepete: dia\ncriada: ${h}\n---\n`);
    await escreverArquivo(m.raiz, "habitos/registro.jsonl", JSON.stringify({ habito: "meditar", data: h, feito: true, em: "x" }) + "\n");
    const med = (await m.pedir("GET", "/api/habitos/meditar")).corpo;
    expect(med).toMatchObject({ hoje: true, meta: "10 min" });
    // editar converte a meta em texto para `descricao` (no schema, `meta` é número)
    expect((await m.pedir("PATCH", "/api/habitos/meditar", { nome: "Meditar cedo" })).status).toBe(200);
    expect(habito("meditar")).toMatchObject({ descricao: "10 min", meta: null, nome: "Meditar cedo" });
    // a nota de antes fica como estava
    expect(analisarNota(await lerArquivo(m.raiz, "habitos/meditar.md")).fm).toMatchObject({ nome: "Meditar", meta: "10 min" });
  });

  it("a grade de 52 semanas e as fatias do estado", async () => {
    await m.pedir("POST", "/api/habitos", { nome: "Água" });
    await m.pedir("POST", "/api/habitos", { nome: "Ler" });
    await m.pedir("POST", "/api/habitos/agua/checkin", {});
    const g = (await m.pedir("GET", "/api/habitos/grade")).corpo as number[][];
    expect(g).toHaveLength(52);
    expect(g.every((s) => s.length === 7)).toBe(true);
    expect(g[51]![(diaDaSemana(h) + 6) % 7]).toBe(0.5);
    const e = (await m.pedir("GET", "/api/estado")).corpo;
    expect(e.habitos.map((x: { id: string }) => x.id).sort()).toEqual(["agua", "ler"]);
    expect(e.grade_habitos).toHaveLength(52);
  });
});

describe("foco", () => {
  it("registra a sessão no jsonl e devolve a forma de FOCO_LOG e FOCO_TOTAL", async () => {
    // a sessão sem horário termina agora: entre 00:00 e 00:25 ela começaria ontem e sairia da conta de hoje
    // (achado na bateria de 30/11/2026, 00:20). O horário vem fixo, dentro de hoje.
    const r = await m.pedir("POST", "/api/foco", { tarefa: "Revisar proposta", min: 25, tipo: "pomo", inicio: isoLocal(h, "01:00", FUSO), fim: isoLocal(h, "01:25", FUSO) });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ tarefa: "Revisar proposta", min: 25, tipo: "pomo", modo: "pomodoro" });
    const ini = isoLocal(h, "00:10", FUSO);
    const fim = isoLocal(h, "00:50", FUSO);
    await m.pedir("POST", "/api/foco", { inicio: ini, fim, modo: "cronometro", tarefa: 3 });
    const linhas = m.ctx.db.prepare("SELECT inicio, fim, modo, tarefa FROM foco_sessoes ORDER BY seq").all();
    expect(linhas[1]).toEqual({ inicio: ini, fim, modo: "cronometro", tarefa: "3" });
    expect(await existeArquivo(m.raiz, "foco/registro.jsonl")).toBe(false);
    const g = (await m.pedir("GET", "/api/foco")).corpo;
    expect(g.sessoes).toHaveLength(2);
    expect(g.sessoes[1]).toMatchObject({ ini: "00:10", min: 40, tipo: "crono" });
    expect(g.total).toMatchObject({ pomos: 1, minutos: 65, sequencia: 1, hoje: { pomos: 1, minutos: 65 } });
    const ontem = await m.pedir("GET", `/api/foco?de=${somarDias(h, -1)}&ate=${somarDias(h, -1)}`);
    expect(ontem.corpo.sessoes).toEqual([]);
  });

  it("recusa sessão curta, fim antes do começo e modo desconhecido", async () => {
    expect((await m.pedir("POST", "/api/foco", { min: 0.5 })).status).toBe(400);
    expect((await m.pedir("POST", "/api/foco", { inicio: isoLocal(h, "10:00", FUSO), fim: isoLocal(h, "09:00", FUSO) })).status).toBe(400);
    expect((await m.pedir("POST", "/api/foco", { min: 10, modo: "corrida" })).status).toBe(400);
    expect((await m.pedir("GET", "/api/foco?de=ontem")).status).toBe(400);
  });
});
