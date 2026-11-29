import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analisarNota } from "../../ponte/src/cofre/formato.ts";
import type { EventoDoMotor, ExecucaoEmCurso, Motor } from "../../ponte/src/contrato/execucao.ts";
import { validarFrontmatter } from "../../ponte/src/contrato/notas.ts";
import type { Autor, ServicoCofre } from "../../ponte/src/contrato/servicos.ts";
import { entregaDe } from "../../ponte/src/motor/entregas-simuladas.ts";
import { rotaDoArtefato, slugDoArtefato } from "../../ponte/src/artefatos/slug.ts";
import { etapa, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";
// @ts-expect-error: o código congelado do protótipo é JavaScript sem tipos
import { entregaDe as entregaDoPrototipo } from "../../semente/fonte/dados/entregas.js";

let p: Ponte;
beforeAll(async () => {
  p = await ponteDeTeste({ porta: 7776 });
});
afterAll(() => p.fechar());

describe("falha → entrega problema", () => {
  it("/check-financas: o banco desconectou; a entrega diz o que não saiu e o que fazer", async () => {
    const ex = p.execucoes.abrir({ pedido: "/check-financas", modelo: "sonnet", origem: "rotina", contexto: [], anexos: [] });
    const fim = await p.execucoes.esperar(ex.id);
    expect(fim.estado).toBe("erro");
    expect(etapa(fim, "banco")!.estado).toBe("erro");
    expect(etapa(fim, "categoriza")!.estado).toBe("fila");
    expect(fim.erro).toBe("erro 401: token expirado");
    const { corpo: en } = await p.api("GET", `/api/entregas/${ex.id}`);
    expect(en).toMatchObject({ tipo: "problema", titulo: "O fechamento financeiro não saiu", resumo: "O Banco desconectou: o token expirou", lida: false });
    expect(en.onde[0]).toEqual(["Reconectar o Banco", "config/conectores"]);
    const aviso = p.notificacoes.listar().find((n) => n.rota === `entregas/${ex.id}`)!;
    expect(aviso.txt).toBe("<b>O fechamento financeiro não saiu</b><br>O Banco desconectou: o token expirou");

    // "Tentar de novo": mesma origem, e desta vez passa ("reconectado")
    const { corpo: nova } = await p.api("POST", `/api/execucoes/${ex.id}/reexecutar`);
    expect(nova).toMatchObject({ gatilho: "rotina", fluxo: "/check-financas", de: ex.id });
    const fim2 = await p.execucoes.esperar(nova.id);
    expect(fim2.estado).toBe("feito");
    expect(p.entregas.achar(nova.id)!.tipo).toBe("relatorio");
  });

  it("um motor que lança: problema com o motivo e o 'Tentar de novo'", async () => {
    const q = await ponteDeTeste({
      porta: 7777,
      dubleDoMotor: {
        nome: "simulado",
        async *executar(): AsyncIterable<EventoDoMotor> {
          yield { tipo: "inicio" };
          yield { tipo: "etapa_abriu", etapa: { id: "ler", nome: "Ler contexto", deps: [] } };
          throw new Error("O conector do Gmail respondeu 503.");
        },
      },
    });
    try {
      const ex = await q.pedir("/triagem-email");
      const fim = await q.execucoes.esperar(ex.id);
      expect(fim).toMatchObject({ estado: "erro", erro: "O conector do Gmail respondeu 503." });
      const en = q.entregas.achar(ex.id)!;
      expect(en).toMatchObject({ tipo: "problema", titulo: "Não consegui terminar: /triagem-email", resumo: "O conector do Gmail respondeu 503." });
      expect(en.md).toContain("O trabalho parou em **Ler contexto**.");
      expect(en.md).toContain("**Tentar de novo**");
    } finally {
      await q.fechar();
    }
  });

  it("motor=claude sem o MotorClaude registrado: erro com mensagem clara", async () => {
    const q = await ponteDeTeste({ porta: 7778, motor: "claude" });
    // a frente motor-claude registra o motor sozinha (api/motor-claude.ts): aqui o caso é ele faltar
    q.ctx.servicos.delete("motor:claude");
    try {
      const ex = await q.pedir("/planejar-semana");
      const fim = await q.execucoes.esperar(ex.id);
      expect(fim.estado).toBe("erro");
      expect(fim.erro).toMatch(/^O motor do Claude não está disponível nesta ponte/);
      expect(fim.erro).toContain("LIFEOS_MOTOR=simulado");
      expect(q.entregas.achar(ex.id)!.tipo).toBe("problema");
    } finally {
      await q.fechar();
    }
  });
});

describe("a entrega sem `entregar` (§6.5)", () => {
  const motorQueSoResponde = (texto: string): Motor => ({
    nome: "simulado",
    async *executar(_em: ExecucaoEmCurso): AsyncIterable<EventoDoMotor> {
      yield { tipo: "inicio", sessao: "s1" };
      yield { tipo: "texto", delta: texto.slice(0, 10) };
      yield { tipo: "texto", delta: texto.slice(10) };
      yield { tipo: "uso", custo: 0.012, tokens: 3400 };
      yield { tipo: "fim", ok: true, texto, custo: 0.012 };
    },
  });

  it("skill que terminou sem entregar vira entrega `resposta` com o texto do result", async () => {
    const texto = "## Seus hábitos\nÁgua 7 de 7, Meditar 6 de 7.";
    const q = await ponteDeTeste({ porta: 7779, dubleDoMotor: motorQueSoResponde(texto) });
    try {
      const ex = await q.pedir("/revisar-habitos");
      const fim = await q.execucoes.esperar(ex.id);
      expect(fim).toMatchObject({ estado: "feito", custo: 0.012, tokens: 3400, texto, sessao: "s1" });
      const en = q.entregas.achar(ex.id)!;
      expect(en).toMatchObject({ tipo: "resposta", titulo: "Pronto: /revisar-habitos", resumo: "Seus hábitos", md: texto, dominio: "saude" });

      // um pedido avulso (pergunta respondida no chat) aparece na Atividade, mas não em Entregas
      const avulso = await q.pedir("quanto dormi ontem?");
      expect((await q.execucoes.esperar(avulso.id)).estado).toBe("feito");
      expect(q.entregas.achar(avulso.id)).toBeUndefined();
    } finally {
      await q.fechar();
    }
  });
});

/**
 * A entrega do protótipo com os artefatos como o cofre de demonstração os tem: o protótipo fala de um artefato pelo id
 * antigo ("preco-passagem") e pela nota `memoria/artefatos/<Título>.md`; o cofre, pela pasta `artefatos/<slug>/`.
 */
function noCofre(e: { artefato?: string; onde: Array<[string, string]> }) {
  const titulo = e.onde.map(([, rota]) => /^memoria\/artefatos\/(.+)\.md$/.exec(rota)?.[1]).find(Boolean);
  if (!titulo) return e;
  return {
    ...e,
    onde: e.onde.map(([rot, rota]) => [rot, rota === `memoria/artefatos/${titulo}.md` ? rotaDoArtefato(titulo) : rota]),
    ...(e.artefato ? { artefato: slugDoArtefato(titulo) } : {}),
  };
}

describe("as entregas do simulado são as do protótipo", () => {
  it("entregaDe() portado devolve o mesmo que o código congelado", () => {
    const base = { titulo: "x", inicio: Date.now(), etapas: [{ nome: "Extrato do banco", estado: "erro" }] };
    for (const fluxo of ["/planejar-semana", "/triagem-email", "Resumo do dia", "/check-financas", "/pagar-contas", "/agendar", "/compras", "/diario", "Vigia de passagens", "Vigia de preços", "/revisar-habitos", "/rascunho", "/treino", "/criar-skill", "/criar-app", "pedido avulso"]) {
      for (const estado of ["feito", "erro"]) {
        const r = { ...base, fluxo, estado, titulo: fluxo === "pedido avulso" ? "resuma meus e-mails" : `${fluxo} algo` };
        expect(entregaDe(r)).toEqual(noCofre(entregaDoPrototipo(r)));
      }
    }
  });
});

describe("rotas de entregas", () => {
  it("grava a nota no cofre (tipo entrega válido), filtra, lê, marca lida e pede ajuste", async () => {
    const a = await p.pedir("/diario");
    const b = await p.pedir("/compras");
    await Promise.all([p.execucoes.esperar(a.id), p.execucoes.esperar(b.id)]);

    const en = p.entregas.achar(a.id)!;
    const nota = analisarNota(readFileSync(join(p.config.pastaDoCofre, en.caminho), "utf8"));
    expect(validarFrontmatter(nota.fm).ok).toBe(true);
    expect(nota.fm).toMatchObject({ tipo: "entrega", tipo_entrega: "resumo", titulo: "Sua entrada de ontem e um padrão novo", execucao: a.id, dominio: "saude" });
    expect(nota.corpo).toContain("## O padrão");

    expect((await p.api("GET", "/api/entregas?tipo=achado")).corpo.map((e: { id: string }) => e.id)).toContain(b.id);
    expect((await p.api("GET", "/api/entregas?tipo=achado")).corpo.map((e: { id: string }) => e.id)).not.toContain(a.id);
    expect((await p.api("GET", "/api/entregas?dominio=casa")).corpo.map((e: { id: string }) => e.id)).toEqual([b.id]);
    expect((await p.api("GET", "/api/entregas?q=Bom%20Dia")).corpo.map((e: { id: string }) => e.id)).toEqual([b.id]);

    const lida = await p.api("POST", `/api/entregas/${a.id}/lida`);
    expect(lida.corpo.lida).toBe(true);
    expect((await p.api("GET", `/api/execucoes/${a.id}`)).corpo.entrega.lida).toBe(true);
    expect((await p.api("GET", "/api/entregas?lida=0")).corpo.map((e: { id: string }) => e.id)).not.toContain(a.id);
    expect((await p.api("POST", "/api/entregas/lidas")).corpo.marcadas).toBeGreaterThan(0);
    expect((await p.api("GET", "/api/entregas?lida=0")).corpo).toHaveLength(0);

    const vazio = await p.api("POST", `/api/entregas/${b.id}/ajuste`, { texto: "  " });
    expect(vazio.status).toBe(400);
    const { status, corpo: aj } = await p.api("POST", `/api/entregas/${b.id}/ajuste`, { texto: "só hortifrúti" });
    expect(status).toBe(201);
    expect(aj).toMatchObject({ titulo: "/compras só hortifrúti", fluxo: "/compras", gatilho: "você" });
    expect((await p.execucoes.esperar(aj.id)).estado).toBe("feito");

    expect((await p.api("GET", "/api/entregas/naoexiste")).status).toBe(404);
  });

  it("com a frente cofre ligada, grava pelo ServicoCofre (com o autor da execução)", async () => {
    const gravadas: Array<{ caminho: string; autor?: Autor }> = [];
    const cofre: Partial<ServicoCofre> = {
      raiz: p.config.pastaDoCofre,
      existe: async () => false,
      gravarNota: async (caminho, nota, autor) => {
        gravadas.push({ caminho, ...(autor ? { autor } : {}) });
        return { caminho, fm: nota.fm, corpo: nota.corpo, validacao: validarFrontmatter(nota.fm), ligacoes: [], mtime: Date.now() };
      },
    };
    p.ctx.servicos.set("cofre", cofre);
    try {
      const ex = await p.pedir("/treino");
      await p.execucoes.esperar(ex.id);
      expect(gravadas).toHaveLength(1);
      expect(gravadas[0]).toMatchObject({ caminho: expect.stringMatching(/^entregas\/\d{4}-\d{2}-\d{2}-plano-de-treino-ajustado\.md$/), autor: { tipo: "execucao", id: ex.id } });
    } finally {
      p.ctx.servicos.delete("cofre");
    }
  });
});

describe("notificações e estado", () => {
  it("GET, marcar lidas, aviso de teste", async () => {
    const t = await p.api("POST", "/api/notificacoes/teste");
    expect(t.status).toBe(201);
    expect(t.corpo).toMatchObject({ txt: "<b>Aviso de teste</b><br>É assim que o LifeOS avisa quando algo fica pronto.", lida: false, rota: "entregas" });
    expect(typeof t.corpo.quando).toBe("number");
    const { corpo: lista } = await p.api("GET", "/api/notificacoes");
    expect(lista[0].id).toBe(t.corpo.id);
    expect((await p.api("POST", "/api/notificacoes/lidas", { ids: [t.corpo.id] })).corpo.marcadas).toBe(1);
    await p.api("POST", "/api/notificacoes/lidas");
    expect((await p.api("GET", "/api/notificacoes?naoLidas=1")).corpo).toHaveLength(0);
  });

  it("GET /api/estado traz as quatro fatias, na forma da loja", async () => {
    const { corpo } = await p.api("GET", "/api/estado");
    expect(Array.isArray(corpo.execucoes)).toBe(true);
    const ex = corpo.execucoes[0];
    for (const k of ["id", "titulo", "fluxo", "gatilho", "modelo", "esforco", "estado", "inicio", "fim", "custo", "tokens", "arquivos", "etapas", "entrega"]) expect(ex).toHaveProperty(k);
    expect(ex.etapas[0]).toMatchObject({ id: expect.any(String), nome: expect.any(String), deps: expect.any(Array), estado: expect.any(String), t: expect.any(Number), dur: expect.any(Number), linhas: expect.any(Array) });
    expect(corpo.entregas.length).toBeGreaterThan(0);
    expect(corpo.entregas[0]).toMatchObject({ id: expect.any(String), tipo: expect.any(String), titulo: expect.any(String), md: expect.any(String), quando: expect.any(Number), lida: expect.any(Boolean) });
    expect(Array.isArray(corpo.aprovacoes)).toBe(true);
    expect(corpo.notificacoes[0]).toMatchObject({ txt: expect.any(String), quando: expect.any(Number), lida: expect.any(Boolean) });
  });
});

describe("skills de manutenção e o que abrir() repassa ao motor", () => {
  it("/aplicar-acoes, /espelhar-agenda e /espelhar-email não viram entrega nem avisam (nem no sucesso, nem na falha)", async () => {
    const avisos = p.notificacoes.listar({ limite: 1000 }).length;
    const ok = await p.pedir("/espelhar-agenda", { modelo: "haiku" });
    expect((await p.execucoes.esperar(ok.id)).estado).toBe("feito");
    expect(p.entregas.listar({ execucao: ok.id })).toHaveLength(0);
    expect(p.notificacoes.listar({ limite: 1000 }).length).toBe(avisos);

    const q = await ponteDeTeste({
      porta: 7776,
      dubleDoMotor: {
        nome: "simulado",
        async *executar(): AsyncIterable<EventoDoMotor> {
          yield { tipo: "fim", ok: false, texto: "o conector recusou" };
        },
      },
    });
    try {
      for (const skill of ["/aplicar-acoes", "/espelhar-email"]) {
        const ex = await q.pedir(skill, { modelo: "haiku" });
        expect((await q.execucoes.esperar(ex.id)).estado).toBe("erro");
        expect(q.entregas.listar({ execucao: ex.id })).toHaveLength(0);
      }
      expect(q.notificacoes.listar()).toHaveLength(0);
    } finally {
      await q.fechar();
    }
  });

  it("colunas, ferramentas, semFerramentas, dataDoDisparo e maxTurnos chegam ao motor; listar({ fluxo }) acha", async () => {
    const vistos: ExecucaoEmCurso[] = [];
    const q = await ponteDeTeste({
      porta: 7776,
      dubleDoMotor: {
        nome: "simulado",
        async *executar(em: ExecucaoEmCurso): AsyncIterable<EventoDoMotor> {
          vistos.push(em);
          yield { tipo: "fim", ok: true, texto: "ok" };
        },
      },
    });
    try {
      const colunas = { livre: ["Read"], aprovacao: ["mcp__claude_ai_Gmail__send_message"], nunca: ["Bash"] };
      const ex = q.execucoes.abrir(
        { pedido: "/resumo-do-dia", modelo: "sonnet", origem: "rotina", contexto: [], anexos: [] },
        { rotina: "resumo-do-dia", teto: 0.5, maxTurnos: 12, colunas, ferramentas: ["Read", "mcp__lifeos__entregar"], semFerramentas: ["WebFetch"], dataDoDisparo: "2026-11-27" },
      );
      const fim = await q.execucoes.esperar(ex.id);
      expect(fim).toMatchObject({ rotina: "resumo-do-dia", teto: 0.5, dataDoDisparo: "2026-11-27", fluxo: "/resumo-do-dia" });
      expect(vistos[0]!.colunas).toEqual(colunas);
      expect(vistos[0]!.opcoes).toEqual({ maxTurnos: 12, teto: 0.5, ferramentas: ["Read", "mcp__lifeos__entregar"], semFerramentas: ["WebFetch"], dataDoDisparo: "2026-11-27" });
      expect(q.execucoes.listar({ fluxo: "/resumo-do-dia" }).map((x) => x.id)).toEqual([ex.id]);
      expect(q.execucoes.listar({ rotina: "resumo-do-dia", limite: 1 })).toHaveLength(1);
      expect(q.execucoes.listar({ fluxo: "/outra" })).toHaveLength(0);

      // rodar de novo leva o mesmo extra
      const nova = q.execucoes.reexecutar(ex.id);
      await q.execucoes.esperar(nova.id);
      expect(vistos[1]!.opcoes).toEqual(vistos[0]!.opcoes);
      expect(vistos[1]!.colunas).toEqual(colunas);
    } finally {
      await q.fechar();
    }
  });
});
