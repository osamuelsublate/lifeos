import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal, Mudanca } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/** Ajuda dos testes da frente cofre: uma ponte com um cofre temporário, na faixa de portas 7750–7759. */

export const PORTA = 7750;
export const TOKEN = "t".repeat(64);

export const pastaTemporaria = (nome = "cofre") => mkdtempSync(join(tmpdir(), `lifeos-${nome}-`));

export function escrever(raiz: string, rel: string, texto: string) {
  const abs = join(raiz, ...rel.split("/"));
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, texto);
}

export function gitNoCofre(raiz: string, ...args: string[]): string {
  return execFileSync("git", ["-C", raiz, ...args], { encoding: "utf8" });
}

export interface Montagem {
  app: Awaited<ReturnType<typeof criarServidor>>["app"];
  ctx: Awaited<ReturnType<typeof criarServidor>>["ctx"];
  cofre: string;
  config: string;
  eventos: EventoGlobal[];
  pedir: (metodo: "GET" | "POST" | "PUT", url: string, corpo?: unknown) => Promise<{ status: number; corpo: any }>;
  mudancas: (recurso?: string) => Mudanca[];
  fechar: () => Promise<void>;
}

/**
 * Sobe a ponte. `cofre: null` = sem `LIFEOS_COFRE` (a instalação ainda não escolheu pasta).
 * `esperaGit` e `esperaObservador` (ms) encurtam o commit agrupado e o debounce do observador.
 */
export async function montar(op: { cofre?: string | null; esperaGit?: number; esperaObservador?: number } = {}): Promise<Montagem> {
  const cofre = op.cofre === null ? "" : (op.cofre ?? pastaTemporaria());
  const config = pastaTemporaria("config");
  const dados = pastaTemporaria("dados");
  process.env.LIFEOS_GIT_ESPERA_MS = String(op.esperaGit ?? 60_000);
  process.env.LIFEOS_OBSERVADOR_ESPERA_MS = String(op.esperaObservador ?? 40);
  const env: NodeJS.ProcessEnv = {
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_CONFIG: config,
    LIFEOS_DADOS: dados,
    LIFEOS_MOTOR: "simulado",
  };
  if (cofre) env.LIFEOS_COFRE = cofre;
  const { app, ctx } = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  const eventos: EventoGlobal[] = [];
  ctx.eventos.ouvir((e) => eventos.push(e));
  return {
    app,
    ctx,
    cofre,
    config,
    eventos,
    async pedir(metodo, url, corpo) {
      const r = await app.inject({
        method: metodo,
        url,
        headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN },
        ...(corpo !== undefined ? { payload: corpo as object } : {}),
      });
      return { status: r.statusCode, corpo: r.body ? JSON.parse(r.body) : null };
    },
    mudancas: (recurso) =>
      eventos.filter((e) => e.canal === "muda").map((e) => e.dado as Mudanca).filter((m) => !recurso || m.recurso === recurso),
    async fechar() {
      await app.close();
      for (const p of [cofre, config, dados]) if (p) rmSync(p, { recursive: true, force: true });
    },
  };
}

/** Espera uma condição (o observador e os relógios são assíncronos). */
export async function esperar(cond: () => boolean | Promise<boolean>, ms = 3000): Promise<void> {
  const fim = Date.now() + ms;
  for (;;) {
    if (await cond()) return;
    if (Date.now() > fim) throw new Error("a condição não aconteceu a tempo");
    await new Promise((r) => setTimeout(r, 20));
  }
}

export const enc = encodeURIComponent;
