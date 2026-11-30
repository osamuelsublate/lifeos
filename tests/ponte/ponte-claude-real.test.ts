import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * A fumaça da ponte inteira com o Claude de verdade (gasta o plano). Só roda com `LIFEOS_TESTE_REAL=1`, com o login
 * do Claude Code da máquina. Sobe a ponte (`LIFEOS_MOTOR=claude`) num cofre vazio temporário, põe os tetos em
 * US$ 0,05 por execução e US$ 0,20 na semana (pausar ao bater) e roda, sempre com haiku:
 *   1. uma pergunta no chat;
 *   2. uma skill que só lê (`/perguntar-memoria`) sobre uma nota do cofre;
 *   3. uma rotina com `Write` na coluna de aprovação, que para em Aprovações e grava depois do ok;
 *   4. uma pergunta do Claude (`AskUserQuestion`) respondida pela ponte.
 *
 *   LIFEOS_TESTE_REAL=1 npx vitest run ponte/ponte-claude-real.test.ts   (na pasta tests/)
 */
const REAL = process.env.LIFEOS_TESTE_REAL === "1";
const RAIZ = resolve(import.meta.dirname, "../..");
const PORTA = 7794;
const BASE = `http://127.0.0.1:${PORTA}`;

let ponte: ChildProcess | undefined;
let token = "";
let cofre = "";
let dados = "";
let config = "";
let saida = "";
let gasto = 0;

async function api<T = any>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(BASE + caminho, {
    method: metodo,
    headers: { "X-LifeOS-Token": token, ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}) },
    ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${caminho} → ${r.status}: ${t}`);
  return (t ? JSON.parse(t) : null) as T;
}

async function esperar<T>(f: () => Promise<T | undefined | null | false>, ms = 150_000, passo = 1000): Promise<T> {
  const fim = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > fim) throw new Error("tempo esgotado esperando");
    await new Promise((r) => setTimeout(r, passo));
  }
}

const TERMINADA = new Set(["feito", "erro", "cancelado", "interrompida"]);
async function terminar(id: string) {
  const ex = await esperar(async () => {
    const e = await api("GET", `/api/execucoes/${id}`);
    return TERMINADA.has(e.estado) ? e : null;
  });
  gasto += Number(ex.custo ?? 0);
  return ex;
}
async function registrosDe(id: string): Promise<any[]> {
  const r = await fetch(`${BASE}/api/execucoes/${id}/eventos?t=${token}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (!r?.body) return "";
  let tudo = "";
  const leitor = r.body.getReader();
  const dec = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      tudo += dec.decode(value);
    }
  } catch {
    /* o SSE fica aberto: o timeout corta */
  }
  return tudo
    .split("\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => JSON.parse(l.slice(6)));
}
async function textoDe(id: string): Promise<string> {
  return (await registrosDe(id)).map((r) => (r.tipo === "texto" ? r.delta : r.tipo === "fim" ? `\n${r.texto ?? ""}` : "")).join("");
}

describe.skipIf(!REAL)("ponte com o Claude de verdade", () => {
  beforeAll(async () => {
    cofre = mkdtempSync(join(tmpdir(), "lifeos-real-cofre-"));
    dados = mkdtempSync(join(tmpdir(), "lifeos-real-dados-"));
    config = mkdtempSync(join(tmpdir(), "lifeos-real-config-"));
    rmSync(cofre, { recursive: true, force: true }); // a instalação cria a pasta
    ponte = spawn(process.execPath, ["--import", "tsx", "--disable-warning=ExperimentalWarning", "ponte/src/cli.ts"], {
      cwd: RAIZ,
      env: {
        ...process.env,
        LIFEOS_PORTA: String(PORTA),
        LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
        LIFEOS_COFRE: cofre,
        LIFEOS_DADOS: dados,
        LIFEOS_CONFIG: config,
        LIFEOS_MOTOR: "claude",
        LIFEOS_FUSO: "America/Sao_Paulo",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    ponte.stdout!.on("data", (b) => (saida += b));
    ponte.stderr!.on("data", (b) => (saida += b));
    await esperar(async () => existsSync(join(config, "token")) && (await fetch(`${BASE}/api/saude`).then((r) => r.status < 500).catch(() => false)), 30_000, 300);
    token = readFileSync(join(config, "token"), "utf8").trim();
    const inst = await api("POST", "/api/instalacao", { pasta: cofre, comeco: "vazio" });
    expect(inst).toBeTruthy();
    // sem histórico para converter % em US$, o maxBudgetUsd é o teto em US$ (o que segura o gasto deste teste)
    const tetos = await api("PUT", "/api/config/tetos", { porExecucaoUsdSemHistorico: 0.05, porExecucaoPct: 1, aoBater: "pausar" });
    expect(tetos.porExecucaoUsdSemHistorico).toBe(0.05);
    expect(tetos.porExecucaoPct).toBe(1);
    // uma nota para a skill de memória achar
    mkdirSync(join(cofre, "ideias"), { recursive: true });
    writeFileSync(join(cofre, "ideias", "cafe.md"), "---\ntipo: ideia\n---\n# Café\n\nConclusão de outubro: café depois das 15h atrapalha o meu sono.\n");
  }, 60_000);

  afterAll(async () => {
    ponte?.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    console.log(`fumaça real: gasto estimado US$ ${gasto.toFixed(4)}`);
    for (const p of [cofre, dados, config]) if (p) rmSync(p, { recursive: true, force: true });
  });

  it("1. responde a uma pergunta no chat", async () => {
    const ex = await api("POST", "/api/execucoes", { pedido: "Responda só a palavra: pronto", modelo: "haiku" });
    const fim = await terminar(ex.id);
    expect(fim.estado, saida.slice(-2000)).toBe("feito");
    expect((await textoDe(ex.id)).toLowerCase()).toContain("pronto");
  }, 180_000);

  it("2. roda uma skill que só lê e cita a nota", async () => {
    const ex = await api("POST", "/api/execucoes", { pedido: "/perguntar-memoria o que eu concluí sobre café?", modelo: "haiku" });
    const fim = await terminar(ex.id);
    expect(fim.estado, saida.slice(-2000)).toBe("feito");
    const texto = (await textoDe(ex.id)).toLowerCase();
    expect(texto).toMatch(/15 ?h|sono/);
    expect(fim.arquivos ?? []).toEqual([]); // não escreveu nada no cofre
    expect(await api("GET", `/api/aprovacoes?execucao=${ex.id}&estado=pendente`)).toEqual([]);
  }, 180_000);

  it("3. uma rotina para em Aprovações e grava depois do ok", async () => {
    const r = await api("POST", "/api/rotinas", {
      id: "fumaca",
      nome: "Fumaça",
      skill: "Crie o arquivo ideias/fumaca.md com exatamente o texto: oi da rotina. Use a ferramenta Write uma vez e termine.",
      quando: { frequencia: "manual" },
      modelo: "haiku",
      teto_usd: 0.05,
      livre: ["Read"],
      aprovacao: ["Write"],
      nunca: [],
      avisa: ["entrega", "problema"],
      ligada: false,
      perdida: "pular",
    });
    expect(r.id ?? r.rotina?.id).toBeTruthy();
    const { execucao } = await api("POST", "/api/rotinas/fumaca/rodar");
    const id = execucao.id ?? execucao;
    const ap = await esperar(async () => {
      const l = await api<any[]>("GET", `/api/aprovacoes?execucao=${id}&estado=pendente`);
      if (l.length) return l[0];
      const e = await api("GET", `/api/execucoes/${id}`);
      if (TERMINADA.has(e.estado)) throw new Error(`a rotina terminou (${e.estado}) sem pedir aprovação:\n${await textoDe(id)}\n${saida.slice(-2000)}`);
      return null;
    });
    expect(ap.ferramenta).toBe("Write");
    expect((await api("GET", `/api/execucoes/${id}`)).estado).toBe("aguardando");
    expect(existsSync(join(cofre, "ideias", "fumaca.md"))).toBe(false);
    await api("POST", `/api/aprovacoes/${ap.id}`, { decisao: "aprovar" });
    const fim = await terminar(id);
    expect(fim.estado, saida.slice(-2000)).toBe("feito");
    expect(readFileSync(join(cofre, "ideias", "fumaca.md"), "utf8")).toContain("oi da rotina");
  }, 240_000);

  it("4. o Claude pergunta e a resposta chega pela ponte", async () => {
    const ex = await api("POST", "/api/execucoes", {
      pedido:
        "Use a ferramenta AskUserQuestion para me perguntar qual cor eu prefiro, com as opções Azul e Verde. Depois da resposta, responda só o nome da cor escolhida.",
      modelo: "haiku",
    });
    // no chat a pergunta fica na execução (evento `pergunta`), não vira aprovação
    const pergunta = await esperar(async () => {
      const p = (await registrosDe(ex.id)).find((r) => r.tipo === "pergunta");
      if (p) return p;
      const e = await api("GET", `/api/execucoes/${ex.id}`);
      if (TERMINADA.has(e.estado)) throw new Error(`terminou (${e.estado}) sem perguntar:\n${await textoDe(ex.id)}`);
      return null;
    });
    expect((await api("GET", `/api/execucoes/${ex.id}`)).estado).toBe("aguardando");
    expect(await api("GET", `/api/aprovacoes?execucao=${ex.id}&estado=pendente`)).toEqual([]);
    const qs = (pergunta.perguntas ?? []) as Array<{ question: string }>;
    const q = Array.isArray(qs) && qs[0]?.question;
    expect(q, JSON.stringify(pergunta)).toBeTruthy();
    await api("POST", `/api/execucoes/${ex.id}/responder`, { pergunta: pergunta.id, respostas: { answers: { [q as string]: "Verde" } } });
    const fim = await terminar(ex.id);
    expect(fim.estado, saida.slice(-2000)).toBe("feito");
    expect((await textoDe(ex.id)).toLowerCase()).toContain("verde");
  }, 180_000);

  it("o gasto ficou abaixo de US$ 0,20", () => {
    expect(gasto).toBeLessThan(0.2);
  });
});
