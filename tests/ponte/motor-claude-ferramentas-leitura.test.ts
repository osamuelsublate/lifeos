import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEMPRE_LIVRES } from "../../ponte/src/contrato/aprovacao.ts";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { hoje, somarDias } from "../../ponte/src/dominio/tempo.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, FERRAMENTAS_DE_LEITURA, FERRAMENTAS_DO_LIFEOS } from "../../ponte/src/motor/claude/ferramentas.ts";
import { motivoForaDaListaBranca } from "../../ponte/src/motor/claude/lista-branca.ts";
import { FUSO, escreverArquivo, montar, type Montado } from "./dominio-dubles.ts";

/**
 * Onda 6.5: as ferramentas que leem tarefas, hábitos e foco do banco do LifeOS (ondas 6.3 e 6.4), para as skills que
 * liam as notas. Uma ponte inteira com o motor simulado, num cofre e numa pasta de dados temporários (dominio-dubles).
 */

let m: Montado;
let h: string;
beforeEach(async () => {
  m = await montar();
  h = hoje(FUSO);
});
afterEach(async () => {
  await m.fechar();
});

const ex: ExecucaoEmCurso = {
  execucao: { id: "x7", titulo: "Resumo do dia", fluxo: "/resumo-do-dia", origem: "rotina", gatilho: "rotina", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
  pedido: { pedido: "/resumo-do-dia", modelo: "sonnet", contexto: [], anexos: [], origem: "rotina" },
  colunas: { livre: [], aprovacao: [], nunca: [] },
};

function ferramentas(servicos?: Map<string, unknown>) {
  const lista = criarFerramentas({ ctx: { servicos: servicos ?? m.ctx.servicos }, ex, raiz: m.raiz, emitir: () => {}, licencas: new Licencas(), exec: vi.fn(), fuso: FUSO });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  return async (nome: string, args: Record<string, unknown> = {}) => {
    const r = await f[nome]!.handler(args as never, {});
    return { erro: r.isError === true, texto: r.content.map((c: { text?: string }) => c.text).join("") };
  };
}

describe("as ferramentas de leitura do servidor lifeos (onda 6.5)", () => {
  it("existem, são livres e podem entrar no allowed-tools de uma skill", () => {
    expect(FERRAMENTAS_DE_LEITURA).toEqual(["tarefas_listar", "habitos_listar", "foco_listar"]);
    for (const n of FERRAMENTAS_DE_LEITURA) {
      expect(FERRAMENTAS_DO_LIFEOS).toContain(n);
      expect(SEMPRE_LIVRES.has(`mcp__lifeos__${n}`)).toBe(true);
      expect(motivoForaDaListaBranca(`mcp__lifeos__${n}`)).toBeNull();
    }
  });

  it("sem o serviço, devolvem um erro claro em vez de lançar", async () => {
    const chamar = ferramentas(new Map());
    for (const n of FERRAMENTAS_DE_LEITURA) {
      const r = await chamar(n);
      expect(r.erro, n).toBe(true);
      expect(r.texto).toContain("ainda não está disponível");
    }
  });
});

describe("tarefas_listar", () => {
  async function semear() {
    await m.pedir("POST", "/api/listas", { nome: "Casa" });
    const criar = async (c: Record<string, unknown>) => (await m.pedir("POST", "/api/tarefas", c)).corpo as { id: number };
    const atrasada = await criar({ titulo: "Pagar a luz", lista: "casa", data: somarDias(h, -2), prioridade: 3 });
    const hoje_ = await criar({ titulo: "Ligar para o médico", data: h, hora: "09:30", desc: "Pedir o exame de sangue" });
    const futura = await criar({ titulo: "Revisar o carro", data: somarDias(h, 10), tags: ["oficina"] });
    const semData = await criar({ titulo: "Ler o livro novo" });
    const feita = await criar({ titulo: "Comprar café", lista: "casa" });
    await m.pedir("PATCH", `/api/tarefas/${feita.id}`, { feita: true });
    const descartada = await criar({ titulo: "Velha" });
    await m.pedir("PATCH", `/api/tarefas/${descartada.id}`, { descartada: true });
    return { atrasada, hoje_, futura, semData, feita };
  }

  it("padrão: as abertas, das atrasadas às sem prazo, com o id e os campos", async () => {
    const t = await semear();
    const r = await ferramentas()("tarefas_listar");
    expect(r.erro).toBe(false);
    expect(r.texto).toMatch(/^4 tarefa\(s\)\. Hoje é \d{4}-\d{2}-\d{2}\./);
    const linhas = r.texto.split("\n").filter((l) => l.startsWith("- "));
    expect(linhas.map((l) => l.split(" · ")[1])).toEqual(["Pagar a luz", "Ligar para o médico", "Revisar o carro", "Ler o livro novo"]);
    expect(linhas[0]).toContain(`- [ ] ${t.atrasada.id} · Pagar a luz · lista casa · prazo ${somarDias(h, -2)} (atrasada) · prioridade 3`);
    expect(linhas[1]).toContain(`prazo ${h} 09:30 (60 min)`);
    expect(r.texto).toContain("  Pedir o exame de sangue");
    expect(r.texto).not.toContain("Comprar café");
    expect(r.texto).not.toContain("Velha");
  });

  it("filtra por prazo, estado, concluídas desde, lista e texto (sem acento)", async () => {
    await semear();
    const chamar = ferramentas();
    const ateHoje = await chamar("tarefas_listar", { prazo_ate: h });
    expect(ateHoje.texto).toMatch(/^2 tarefa/);
    expect(ateHoje.texto).toContain("Pagar a luz");
    expect(ateHoje.texto).toContain("Ligar para o médico");

    const feitas = await chamar("tarefas_listar", { estado: "feitas", feitas_desde: h });
    expect(feitas.texto).toMatch(/^1 tarefa/);
    expect(feitas.texto).toMatch(/- \[x\] \d+ · Comprar café · lista casa · feita em \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    expect((await chamar("tarefas_listar", { estado: "feitas", feitas_desde: somarDias(h, 1) })).texto).toBe("Nenhuma tarefa com esses filtros.");

    const casa = await chamar("tarefas_listar", { lista: "casa", estado: "todas" });
    expect(casa.texto).toMatch(/^2 tarefa/);

    expect((await chamar("tarefas_listar", { texto: "MEDICO" })).texto).toContain("Ligar para o médico");
    expect((await chamar("tarefas_listar", { texto: "oficina" })).texto).toContain("Revisar o carro");
    expect((await chamar("tarefas_listar", { texto: "exame" })).texto).toMatch(/^1 tarefa/);

    const limitada = await chamar("tarefas_listar", { limite: 1 });
    expect(limitada.texto).toMatch(/^4 tarefa\(s\) \(mostrando 1;/);
    expect(limitada.texto.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(1);
  });

  it("vê as tarefas que vieram das notas de antes e as criadas depois (o cofre não tem mais o arquivo)", async () => {
    await escreverArquivo(m.raiz, "tarefas/caixa-de-entrada/t-0001.md", `---\ntipo: tarefa\nid: t-0001\ntitulo: Da nota antiga\ndata: ${h}\n---\n`);
    const chamar = ferramentas();
    expect((await chamar("tarefas_listar")).texto).toContain("t-0001 · Da nota antiga");
    await m.pedir("POST", "/api/tarefas", { titulo: "Nova, só no banco" });
    const r = await chamar("tarefas_listar");
    expect(r.texto).toContain("Nova, só no banco");
    expect(r.texto).toMatch(/^2 tarefa/);
  });
});

describe("habitos_listar", () => {
  it("traz a sequência e os check-ins dos últimos dias, das notas importadas e da tela", async () => {
    const criada = somarDias(h, -20);
    await escreverArquivo(m.raiz, "habitos/ler.md", `---\ntipo: habito\nnome: Ler\nmeta: 20\nunidade: páginas\ninicio: "21:00"\ncriada: ${criada}\n---\n`);
    await escreverArquivo(
      m.raiz,
      "habitos/registro.jsonl",
      [somarDias(h, -3), somarDias(h, -2), somarDias(h, -1)].map((d, i) => JSON.stringify({ habito: "ler", data: d, valor: 10 + i, em: `${d}T21:30:00-03:00` })).join("\n") + "\n",
    );
    const chamar = ferramentas();
    const r = await chamar("habitos_listar", { dias: 5 });
    expect(r.erro).toBe(false);
    expect(r.texto).toMatch(/^1 hábito\(s\)\. Últimos 5 dia\(s\)/);
    expect(r.texto).toContain("- Ler (ler) · meta 20 páginas · todo dia às 21:00 · sequência 3 (melhor 3)");
    expect(r.texto).toContain("hoje: ainda não");
    expect(r.texto).toContain(`  .xxx.  (${somarDias(h, -4)} a ${h})`);
    expect(r.texto).toContain(`feitos: ${somarDias(h, -3).slice(5)}, ${somarDias(h, -2).slice(5)}, ${somarDias(h, -1).slice(5)}`);
    expect(r.texto).toContain(`valores: ${somarDias(h, -3).slice(5)}=10`);

    // um check-in pela tela, depois da importação, aparece (antes, a skill só veria o registro.jsonl velho)
    await m.pedir("POST", "/api/habitos/ler/checkin", { valor: 25 });
    const depois = await chamar("habitos_listar", { dias: 2 });
    expect(depois.texto).toContain("sequência 4 (melhor 4)");
    expect(depois.texto).toContain("hoje: feito");
    expect(depois.texto).toContain(`  xx  (${somarDias(h, -1)} a ${h})`);
    expect(depois.texto).toContain(`${h.slice(5)}=25`);
  });

  it("dias da semana e arquivados", async () => {
    await m.pedir("POST", "/api/habitos", { nome: "Treinar", repete: "semana", dias: [0, 2, 4] });
    const a = (await m.pedir("POST", "/api/habitos", { nome: "Velho" })).corpo as { id: string };
    await m.pedir("PATCH", `/api/habitos/${a.id}`, { arquivado: true });
    const chamar = ferramentas();
    const r = await chamar("habitos_listar");
    expect(r.texto).toContain("- Treinar (treinar) · seg, qua, sex");
    expect(r.texto).not.toContain("Velho");
    expect((await chamar("habitos_listar", { arquivados: true })).texto).toMatch(/Velho \(velho\).*arquivado/);
  });

  it("sem hábitos, diz isso", async () => {
    expect((await ferramentas()("habitos_listar")).texto).toBe("Nenhum hábito cadastrado.");
  });
});

describe("foco_listar", () => {
  const iso = (dia: string, hora: string) => `${dia}T${hora}:00-03:00`;

  it("lista as sessões do período com os totais; sem datas, só hoje", async () => {
    const ontem = somarDias(h, -1);
    await m.pedir("POST", "/api/foco", { inicio: iso(ontem, "09:00"), fim: iso(ontem, "09:25"), modo: "pomo", tarefa: 3 });
    await m.pedir("POST", "/api/foco", { inicio: iso(ontem, "14:00"), fim: iso(ontem, "14:40"), modo: "crono" });
    await m.pedir("POST", "/api/foco", { inicio: iso(h, "00:05"), fim: iso(h, "00:30"), modo: "pomo" });
    const chamar = ferramentas();

    const semana = await chamar("foco_listar", { de: somarDias(h, -6), ate: h });
    expect(semana.erro).toBe(false);
    expect(semana.texto).toContain(`Foco em ${somarDias(h, -6)} a ${h}: 3 sessão(ões), 90 min, 2 pomodoro(s).`);
    expect(semana.texto).toContain("Dias seguidos com foco até hoje: 2.");
    expect(semana.texto).toContain(`Por dia: ${ontem} 65 min, ${h} 25 min.`);
    const linhas = semana.texto.split("\n").filter((l) => l.startsWith("- "));
    expect(linhas).toEqual([`- ${ontem} 09:00 · 25 min · pomodoro · tarefa 3`, `- ${ontem} 14:00 · 40 min · cronômetro`, `- ${h} 00:05 · 25 min · pomodoro`]);

    const deHoje = await chamar("foco_listar");
    expect(deHoje.texto).toContain(`Foco em ${h}: 1 sessão(ões), 25 min, 1 pomodoro(s).`);
    expect(deHoje.texto).not.toContain("Por dia");

    expect((await chamar("foco_listar", { de: somarDias(h, -30), ate: somarDias(h, -20) })).texto).toContain("0 sessão(ões), 0 min");
    expect((await chamar("foco_listar", { de: h, ate: ontem })).erro).toBe(true);
  });
});
