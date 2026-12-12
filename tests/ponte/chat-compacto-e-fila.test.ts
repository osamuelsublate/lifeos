import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EventoDoMotor, ExecucaoEmCurso, Motor } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { CompactoDiario } from "../../ponte/src/motor/claude/compacto.ts";
import { MotorClaude, type FuncaoQuery } from "../../ponte/src/motor/claude/motor.ts";
import { REGRAS_DO_LIFEOS } from "../../ponte/src/motor/claude/prompt.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { esperarQue, ponteDeTeste, type Ponte } from "./execucoes-ajuda.ts";

let p: Ponte | undefined;
const pastas: string[] = [];
afterEach(async () => {
  await p?.fechar();
  p = undefined;
  for (const d of pastas.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = (n: string) => {
  const d = mkdtempSync(join(tmpdir(), n));
  pastas.push(d);
  return d;
};

/** Um motor que só termina quando mandam; informa a sessão que retomou (ou uma nova). */
function motorControlado() {
  const soltar = new Map<string, () => void>();
  const sessaoDe = new Map<string, string | null>();
  const motor: Motor = {
    nome: "simulado",
    async *executar(em: ExecucaoEmCurso, sinal: AbortSignal): AsyncIterable<EventoDoMotor> {
      sessaoDe.set(em.execucao.id, em.pedido.sessao ?? null);
      const sessao = em.pedido.sessao ?? `s-${em.execucao.id}`;
      yield { tipo: "inicio", sessao };
      await new Promise<void>((ok, nao) => {
        soltar.set(em.execucao.id, ok);
        sinal.addEventListener("abort", () => nao(Object.assign(new Error("abortado"), { name: "AbortError" })), { once: true });
      });
      yield { tipo: "fim", ok: true, texto: "pronto", sessao };
    },
  };
  return { motor, soltar, sessaoDe };
}

describe("a fila por sessão", () => {
  it("duas mensagens da mesma sessão rodam uma depois da outra; sessões diferentes, em paralelo", async () => {
    const m = motorControlado();
    p = await ponteDeTeste({ porta: 9374, dubleDoMotor: m.motor });
    const a = await p.pedir("primeira", { sessao: "s-1", chat: true });
    const b = await p.pedir("segunda", { sessao: "s-1", chat: true });
    const c = await p.pedir("outra conversa", { sessao: "s-2", chat: true });
    await esperarQue(() => m.soltar.has(a.id) && m.soltar.has(c.id));
    expect(p.execucoes.obter(b.id)!.estado).toBe("fila");
    expect(p.execucoes.obter(b.id)!.espera).toBe("anterior");
    expect(m.soltar.has(b.id)).toBe(false);
    m.soltar.get(a.id)!();
    await esperarQue(() => m.soltar.has(b.id));
    expect(m.sessaoDe.get(b.id)).toBe("s-1");
    expect(p.execucoes.obter(b.id)!.espera).toBeUndefined();
    m.soltar.get(b.id)!();
    m.soltar.get(c.id)!();
    expect((await p.execucoes.esperar(b.id)).estado).toBe("feito");
  });

  it("depoisDe: a primeira mensagem ainda sem sessão; a seguinte espera e retoma a sessão dela; cancelar a anterior solta a fila", async () => {
    const m = motorControlado();
    p = await ponteDeTeste({ porta: 9374, dubleDoMotor: m.motor });
    const a = await p.pedir("primeira", { chat: true });
    const b = await p.pedir("segunda", { chat: true, depoisDe: a.id });
    await esperarQue(() => m.soltar.has(a.id));
    expect(p.execucoes.obter(b.id)!.estado).toBe("fila");
    m.soltar.get(a.id)!();
    await esperarQue(() => m.soltar.has(b.id));
    expect(m.sessaoDe.get(b.id)).toBe(`s-${a.id}`);
    // a anterior cancelada: a seguinte roda normalmente
    const c = await p.pedir("terceira", { sessao: `s-${a.id}`, chat: true });
    expect(p.execucoes.obter(c.id)!.estado).toBe("fila");
    p.execucoes.cancelar(b.id);
    await esperarQue(() => m.soltar.has(c.id));
    m.soltar.get(c.id)!();
    expect((await p.execucoes.esperar(c.id)).estado).toBe("feito");
  });
});

describe("o compacto diário", () => {
  function ambiente(agoraIso: string) {
    const db = abrirBanco(":memory:");
    let agora = Date.parse(agoraIso);
    const chamadas: Array<{ sessao: string; modelo?: string }> = [];
    const ocupadas = new Set<string>();
    const compacto = new CompactoDiario({
      db,
      fuso: () => "America/Sao_Paulo",
      agora: () => agora,
      compactar: async (sessao, o) => {
        chamadas.push({ sessao, ...(o.modelo ? { modelo: o.modelo } : {}) });
        return { ok: true, compactou: true, sessao, antes: 350_000, depois: 20_000 };
      },
      sessoes: () => ({ ocuparSessao: (s) => (ocupadas.has(s) ? null : () => {}) }),
      log: { info: () => {}, warn: () => {} },
    });
    let num = 0;
    const mensagem = (sessao: string, quandoIso: string, extra: Record<string, unknown> = { chat: true }) => {
      num++;
      const inicio = Date.parse(quandoIso);
      db.prepare("INSERT INTO execucoes (id, num, titulo, fluxo, origem, estado, inicio, fim, pedido, extra, dados) VALUES (?, ?, 't', 'pedido avulso', 'voce', 'feito', ?, ?, ?, '{}', ?)").run(
        String(num),
        num,
        inicio,
        inicio + 1000,
        JSON.stringify({ pedido: "oi", modelo: "sonnet", ...extra }),
        JSON.stringify({ id: String(num), sessao }),
      );
    };
    return { db, compacto, chamadas, ocupadas, mensagem, mudar: (iso: string) => (agora = Date.parse(iso)) };
  }

  it("à meia-noite compacta a sessão do chat; pula a ocupada e tenta depois; não repete no mesmo dia; espera mensagem nova", async () => {
    const e = ambiente("2026-12-12T00:00:05-03:00");
    e.mensagem("sessao-chat", "2026-12-11T21:00:00-03:00");
    e.mensagem("sessao-ocupada", "2026-12-11T22:00:00-03:00", { sessao: "sessao-ocupada" });
    e.mensagem("sessao-de-botao", "2026-12-11T20:00:00-03:00", {}); // uma skill rodada por botão: ninguém retoma
    e.mensagem("sessao-de-hoje", "2026-12-12T00:00:01-03:00"); // depois da meia-noite: espera a próxima noite
    e.ocupadas.add("sessao-ocupada");
    let r = await e.compacto.passar();
    expect(r.compactadas).toEqual(["sessao-chat"]);
    expect(r.ocupadas).toEqual(["sessao-ocupada"]);
    expect(e.chamadas).toEqual([{ sessao: "sessao-chat", modelo: "sonnet" }]);

    e.ocupadas.clear();
    e.mudar("2026-12-12T00:10:05-03:00");
    r = await e.compacto.passar();
    expect(r.compactadas).toEqual(["sessao-ocupada"]);

    // no mesmo dia, nada de novo
    e.mudar("2026-12-12T05:00:00-03:00");
    r = await e.compacto.passar();
    expect(r.compactadas).toEqual([]);
    expect(e.chamadas).toHaveLength(2);

    // na noite seguinte: só as sessões com mensagem depois do último compacto
    e.mudar("2026-12-13T00:00:05-03:00");
    r = await e.compacto.passar();
    expect(r.compactadas).toEqual(["sessao-de-hoje"]);
  });

  it("recupera ao ligar: desligado à meia-noite, a passada de depois compacta o que ficou para trás", async () => {
    const e = ambiente("2026-12-12T09:30:00-03:00");
    e.mensagem("sessao-chat", "2026-12-11T23:00:00-03:00");
    expect(e.compacto.pendentes().map((c) => c.sessao)).toEqual(["sessao-chat"]);
    const r = await e.compacto.passar();
    expect(r.compactadas).toEqual(["sessao-chat"]);
    expect(e.compacto.ultimoCompacto("sessao-chat")).toBe(Date.parse("2026-12-12T09:30:00-03:00"));
  });

  it("MotorClaude.compactar manda /compact com resume da sessão, as opções do chat, sem teto e sem maxTurns", async () => {
    const config = lerConfig({ LIFEOS_PORTA: "9382", LIFEOS_COFRE: tmp("lifeos-cofre-"), LIFEOS_DADOS: tmp("lifeos-dados-"), LIFEOS_CONFIG: tmp("lifeos-config-"), LIFEOS_MOTOR: "simulado" });
    const chamadas: Array<{ texto: string; options: Options }> = [];
    const query: FuncaoQuery = ({ prompt, options }) =>
      (async function* () {
        let texto = "";
        for await (const m of prompt as AsyncIterable<{ message: { content: string } }>) texto = m.message.content;
        chamadas.push({ texto, options: options! });
        yield { type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "manual", pre_tokens: 350_000, post_tokens: 18_000 }, uuid: "u1", session_id: "sessao-1" } as unknown as SDKMessage;
        yield { type: "result", subtype: "success", is_error: false, result: "", total_cost_usd: 1.2, session_id: "sessao-1", usage: {}, modelUsage: {}, num_turns: 1, duration_ms: 1, permission_denials: [] } as unknown as SDKMessage;
      })();
    const motor = new MotorClaude({ ctx: { config, servicos: new Map() }, query, arquivoDeEstado: null });
    const r = await motor.compactar("sessao-1", { modelo: "sonnet" });
    expect(r).toMatchObject({ ok: true, compactou: true, sessao: "sessao-1", antes: 350_000, depois: 18_000 });
    expect(chamadas).toHaveLength(1);
    const { texto, options } = chamadas[0]!;
    expect(texto).toBe("/compact");
    expect(options.resume).toBe("sessao-1");
    expect(options.cwd).toBe(config.pastaDoCofre);
    expect(options.permissionMode).toBe("default");
    expect(options.maxTurns).toBeUndefined();
    expect(options.maxBudgetUsd).toBeUndefined();
    expect(options.settingSources).toBeUndefined();
    expect(options.forkSession).toBeUndefined();
    expect((options.systemPrompt as { append: string }).append).toContain(REGRAS_DO_LIFEOS);

    // se o id voltasse outro, a próxima mensagem retomaria o novo
    const query2: FuncaoQuery = () =>
      (async function* () {
        yield { type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "manual", pre_tokens: 10 }, uuid: "u2", session_id: "sessao-2" } as unknown as SDKMessage;
        yield { type: "result", subtype: "success", is_error: false, result: "", total_cost_usd: 0, session_id: "sessao-2", usage: {}, modelUsage: {}, num_turns: 1, duration_ms: 1, permission_denials: [] } as unknown as SDKMessage;
      })();
    const motor2 = new MotorClaude({ ctx: { config, servicos: new Map() }, query: query2, arquivoDeEstado: null });
    expect((await motor2.compactar("sessao-1")).sessao).toBe("sessao-2");
    expect(motor2.registro.sucessora("sessao-1")).toBe("sessao-2");
  });
});
