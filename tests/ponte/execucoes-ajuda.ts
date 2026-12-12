import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Execucao, ExecucaoDaLoja, Motor } from "../../ponte/src/contrato/execucao.ts";
import type { Aprovacoes } from "../../ponte/src/execucoes/aprovacoes.ts";
import type { Entregas } from "../../ponte/src/execucoes/entregas.ts";
import type { Execucoes } from "../../ponte/src/execucoes/execucoes.ts";
import type { Notificacoes } from "../../ponte/src/execucoes/notificacoes.ts";
import { MotorSimulado } from "../../ponte/src/motor/simulado.ts";
import type { Config } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const TOKEN = "e".repeat(64);

export interface OpcoesDaPonte {
  /** Porta da frente execuções: 9370–9379. */
  porta: number;
  /** Tique do simulado em ms (0 = instantâneo). */
  tiqueMs?: number;
  /** Reusar as pastas de outra ponte (o reinício). */
  base?: string;
  motor?: "simulado" | "claude";
  /** Um dublê no lugar do simulado. */
  dubleDoMotor?: Motor;
}

/** Uma ponte isolada (pastas temporárias, SQLite em arquivo), com o simulado em tiques rápidos. */
export async function ponteDeTeste(op: OpcoesDaPonte) {
  const base = op.base ?? mkdtempSync(join(tmpdir(), "lifeos-execucoes-"));
  for (const p of ["cofre", "dados", "config"]) mkdirSync(join(base, p), { recursive: true });
  const config: Config = {
    porta: op.porta,
    portaArtefatos: op.porta + 100,
    pastaDoCofre: join(base, "cofre"),
    pastaDeDados: join(base, "dados"),
    pastaDeConfig: join(base, "config"),
    pastaDaCasca: resolve(AQUI, "../../casca/dist"),
    motor: op.motor ?? "simulado",
    fuso: "America/Sao_Paulo",
  };
  const { app, ctx } = await criarServidor({ config, token: TOKEN, registrar: false });
  ctx.servicos.set("motor:simulado", op.dubleDoMotor ?? new MotorSimulado(ctx, { tiqueMs: op.tiqueMs ?? 0 }));
  const globais: EventoGlobal[] = [];
  ctx.eventos.ouvir((e) => globais.push(e));
  await app.ready();

  const api = async <T = any>(method: "GET" | "POST", url: string, payload?: unknown): Promise<{ status: number; corpo: T }> => {
    const r = await app.inject({
      method,
      url,
      headers: { host: `127.0.0.1:${op.porta}`, "x-lifeos-token": TOKEN, ...(payload !== undefined ? { "content-type": "application/json" } : {}) },
      ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
    });
    return { status: r.statusCode, corpo: (r.body ? r.json() : null) as T };
  };

  const execucoes = ctx.servicos.get("execucoes") as Execucoes;
  return {
    app,
    ctx,
    api,
    base,
    config,
    globais,
    execucoes,
    aprovacoes: ctx.servicos.get("aprovacoes") as Aprovacoes,
    entregas: ctx.servicos.get("entregas") as Entregas,
    notificacoes: ctx.servicos.get("notificacoes") as Notificacoes,
    /** Abre pela API (como o front) e devolve a execução. */
    pedir: async (pedido: string, extra: Record<string, unknown> = {}) => {
      const r = await api<ExecucaoDaLoja>("POST", "/api/execucoes", { pedido, ...extra });
      if (r.status !== 201) throw new Error(`POST /api/execucoes → ${r.status}: ${JSON.stringify(r.corpo)}`);
      return r.corpo;
    },
    /** Espera um estado (ou o fim). */
    ate: (id: string, estado: string, ms = 5000) => esperarQue(() => execucoes.obter(id)?.estado === estado, ms, `execução ${id} em "${estado}" (está em "${execucoes.obter(id)?.estado}")`),
    fechar: () => app.close(),
  };
}

export type Ponte = Awaited<ReturnType<typeof ponteDeTeste>>;

export async function esperarQue(cond: () => boolean, ms = 5000, oQue = "a condição"): Promise<void> {
  const ate = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > ate) throw new Error(`Esperei ${ms} ms por ${oQue}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

export const etapa = (ex: Pick<Execucao, "etapas">, id: string) => ex.etapas.find((e) => e.id === id);
