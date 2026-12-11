import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { SupervisorDeProcessos, type DefinicaoDoApp } from "../../ponte/src/apps/processos.ts";
import { GerenteDeTuneis } from "../../ponte/src/apps/tunel.ts";
import { comandoDoServidor, esperar, NODE, ngrokFalso, pegar, projetoDeTeste, vivo } from "./apps-projeto-ajuda.ts";

/**
 * As correções da revisão independente dos apps de projeto (11/12/2026): corridas entre ligar e desligar, a mesma porta
 * ao religar, os filhos que sobram de uma queda, os grupos órfãos, a porta fixa de outro app, o log em bytes e o túnel
 * que não fica órfão. Portas 8860–8869.
 */

const FAIXA = [8860, 8866] as const;
let raiz: string;
let dados: string;
let pasta: string;
const supervisores: SupervisorDeProcessos[] = [];
const rejeicoes: unknown[] = [];
const aoRejeitar = (e: unknown) => rejeicoes.push(e);

function novo(over: Partial<ConstructorParameters<typeof SupervisorDeProcessos>[0]> = {}) {
  const s = new SupervisorDeProcessos({ pastaDeDados: dados, raizDoCofre: () => raiz, faixa: FAIXA, prazoDeProntoMs: 8000, esperaDoKillMs: 600, religar: { baseMs: 150, tetoMs: 400 }, ...over });
  supervisores.push(s);
  return s;
}
const app = (slug: string, processos: DefinicaoDoApp["processos"]): DefinicaoDoApp => ({ slug, pasta, processos });
const web = (extra: Partial<DefinicaoDoApp["processos"][number]> = {}) => ({ nome: "web", comando: comandoDoServidor(), porta: "auto" as const, principal: true, caminho: "/", ...extra });
const proc = (s: SupervisorDeProcessos, slug: string, nome = "web") => s.estado(slug).find((p) => p.nome === nome)!;
const aceita = async (porta: number) => {
  try {
    await pegar(`http://127.0.0.1:${porta}/`);
    return true;
  } catch {
    return false;
  }
};

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-projeto-revisao-"));
  dados = join(raiz, "dados");
  pasta = projetoDeTeste(join(raiz, "app"));
  process.on("unhandledRejection", aoRejeitar);
});
afterEach(async () => {
  await Promise.all(supervisores.splice(0).map((s) => s.desligarTudo()));
});
afterAll(() => {
  process.off("unhandledRejection", aoRejeitar);
  rmSync(raiz, { recursive: true, force: true });
});

describe("revisão: o supervisor", () => {
  it("dois ligar ao mesmo tempo: um processo só, com porta, sem rejeição solta (ALTA 1)", async () => {
    const s = novo();
    await s.configurar(app("duplo", [web()]));
    await Promise.all([s.ligar("duplo"), s.ligar("duplo"), s.ligar("duplo")]);
    await esperar(() => proc(s, "duplo").estado === "ligado");
    const p = proc(s, "duplo");
    expect(p.porta).toEqual(expect.any(Number));
    expect((await pegar(p.url!)).corpo.env.PORT).toBe(String(p.porta));
    await new Promise((r) => setTimeout(r, 300));
    expect(rejeicoes).toEqual([]);
    expect(proc(s, "duplo").pid).toBe(p.pid);
  });

  it("religar depois de uma queda fica na mesma porta (MÉDIA 5)", async () => {
    const s = novo();
    await s.configurar(app("mesma", [web()]));
    await s.ligar("mesma");
    await esperar(() => proc(s, "mesma").estado === "ligado");
    const { porta, pid } = proc(s, "mesma");
    await pegar(`http://127.0.0.1:${porta}/morrer`);
    await esperar(() => proc(s, "mesma").estado === "ligado" && proc(s, "mesma").pid !== pid);
    expect(proc(s, "mesma").porta).toBe(porta);
  });

  it("desligar e remover durante o ligar valem; nada fica rodando (MÉDIA 6)", async () => {
    const s = novo();
    await s.configurar(app("corrida", [web()]));
    const l = s.ligar("corrida");
    const d = s.desligar("corrida");
    await Promise.all([l, d]);
    await new Promise((r) => setTimeout(r, 600));
    expect(proc(s, "corrida").estado).toBe("desligado");
    const porta = proc(s, "corrida").porta;
    if (porta) expect(await aceita(porta)).toBe(false);

    await s.configurar(app("some", [web()]));
    const l2 = s.ligar("some");
    const r = s.remover("some");
    await Promise.all([l2, r]);
    await new Promise((r2) => setTimeout(r2, 600));
    expect(s.conhece("some")).toBe(false);
    for (let p = FAIXA[0]; p <= FAIXA[1]; p++) expect(await aceita(p), `porta ${p}`).toBe(false);
  });

  it("desligarTudo com um religar agendado: não religa depois (MÉDIA 6)", async () => {
    const s = novo({ religar: { baseMs: 400, tetoMs: 400 } });
    await s.configurar(app("agendado", [web()]));
    await s.ligar("agendado");
    await esperar(() => proc(s, "agendado").estado === "ligado");
    const porta = proc(s, "agendado").porta!;
    await pegar(`http://127.0.0.1:${porta}/morrer`);
    await esperar(() => proc(s, "agendado").estado === "ligando" && proc(s, "agendado").pid === null);
    await s.desligarTudo();
    await new Promise((r) => setTimeout(r, 900));
    expect(proc(s, "agendado").estado).toBe("desligado");
    expect(await aceita(porta)).toBe(false);
  });

  it("numa queda, o grupo inteiro morre antes de religar: o filho em segundo plano não sobra (MÉDIA 8)", async () => {
    const s = novo();
    const arq = join(raiz, "filho-da-queda.pid");
    await s.configurar(app("queda", [web({ comando: `${NODE} dorminhoco.js ${JSON.stringify(arq)} & ${NODE} servidor.js` })]));
    await s.ligar("queda");
    await esperar(() => proc(s, "queda").estado === "ligado" && existsSync(arq));
    const primeiro = Number(readFileSync(arq, "utf8"));
    await pegar(`${proc(s, "queda").url}morrer`);
    await esperar(() => !vivo(primeiro), 5000);
    await esperar(() => proc(s, "queda").estado === "ligado");
  });

  it("os grupos vivos ficam em apps-pgids.json; a subida mata os órfãos de uma ponte que caiu (BAIXA 11)", async () => {
    const s = novo();
    await s.configurar(app("pgids", [web()]));
    await s.ligar("pgids");
    await esperar(() => proc(s, "pgids").estado === "ligado");
    const pid = proc(s, "pgids").pid!;
    const lidos = () => JSON.parse(readFileSync(join(dados, "apps-pgids.json"), "utf8")) as Array<{ pgid: number }>;
    expect(lidos().map((x) => x.pgid)).toContain(pid);
    await s.desligar("pgids");
    expect(lidos().map((x) => x.pgid)).not.toContain(pid);

    // um grupo de uma ponte que caiu: registrado no arquivo, ainda vivo
    const orfao = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "ignore" });
    orfao.unref();
    await esperar(() => vivo(orfao.pid!));
    const { inicioDoProcesso } = await import("../../ponte/src/apps/processos.ts");
    writeFileSync(join(dados, "apps-pgids.json"), JSON.stringify([{ pgid: orfao.pid, slug: "x", nome: "web", inicio: inicioDoProcesso(orfao.pid!) }]));
    const outro = novo();
    expect(await outro.limparOrfaos()).toEqual([orfao.pid]);
    await esperar(() => !vivo(orfao.pid!), 5000);
    expect(lidos()).toEqual([]);
    // um pgid que agora é de outro processo (início diferente) não é tocado
    const alheio = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "ignore" });
    alheio.unref();
    writeFileSync(join(dados, "apps-pgids.json"), JSON.stringify([{ pgid: alheio.pid, slug: "x", nome: "web", inicio: "outro" }]));
    expect(await novo().limparOrfaos()).toEqual([]);
    expect(vivo(alheio.pid!)).toBe(true);
    process.kill(-alheio.pid!, "SIGKILL");
  });

  it("a porta fixa de outro app dentro da faixa nunca vai para um auto (BAIXA 14)", async () => {
    const s = novo({ faixa: [8867, 8868] });
    await s.configurar(app("fixo", [web({ porta: 8867 })]));
    await s.configurar(app("auto", [web()]));
    await s.ligar("auto");
    expect(proc(s, "auto").porta).toBe(8868);
  });

  it("o log gira por bytes e a linha guardada tem limite (BAIXA 14)", async () => {
    const s = novo({ maxBytesDoLog: 400 });
    const linha = "ç".repeat(100); // 200 bytes, 100 caracteres
    const longa = "x".repeat(5000);
    await s.configurar(app("log", [web({ comando: `${NODE} -e 'console.log("${linha}"); console.log("${linha}"); console.log("${longa}")'; ${NODE} servidor.js` })]));
    await s.ligar("log");
    await esperar(() => proc(s, "log").estado === "ligado");
    const arq = s.arquivoDoLog("log", "web");
    expect(existsSync(`${arq}.1`)).toBe(true);
    expect(statSync(arq).size).toBeLessThanOrEqual(400 + 2100);
    const guardada = s.logs("log", "web", 2000).find((l) => l.texto.startsWith("xxx"))!;
    expect(guardada.texto.length).toBeLessThanOrEqual(2001);
  });
});

describe("revisão: achados do teste de ponta a ponta", () => {
  it("a porta de um processo mudou de verdade: os irmãos ligados reiniciam com o PORTA_<NOME> novo", async () => {
    const { createServer } = await import("node:net");
    const s = novo();
    await s.configurar(app("irmaos", [web(), { nome: "api", comando: comandoDoServidor(), porta: "auto", principal: false, caminho: "/" }]));
    await s.ligar("irmaos");
    await esperar(() => s.estado("irmaos").every((p) => p.estado === "ligado"));
    const portaDaApi = proc(s, "irmaos", "api").porta!;
    const pidDoWeb = proc(s, "irmaos").pid;
    await s.desligar("irmaos", "api");
    // outro programa pega a porta da api
    const intruso = createServer();
    await new Promise<void>((r) => intruso.listen(portaDaApi, "127.0.0.1", () => r()));
    try {
      await s.ligar("irmaos", "api");
      await esperar(() => s.estado("irmaos").every((p) => p.estado === "ligado") && proc(s, "irmaos").pid !== pidDoWeb);
      const nova = proc(s, "irmaos", "api").porta!;
      expect(nova).not.toBe(portaDaApi);
      expect((await pegar(proc(s, "irmaos").url!)).corpo.env.PORTA_API).toBe(String(nova));
    } finally {
      await new Promise((r) => intruso.close(r));
    }
  });

  it("matar só o bash por fora: o filho que segurava a porta morre junto, e o religar volta para a mesma porta", async () => {
    const s = novo();
    await s.configurar(app("bash", [web({ comando: `${comandoDoServidor()}; echo fim` })]));
    await s.ligar("bash");
    await esperar(() => proc(s, "bash").estado === "ligado");
    const { porta, pid } = proc(s, "bash");
    process.kill(pid!, "SIGKILL"); // o bash -lc; o node do servidor fica com a porta
    await esperar(() => proc(s, "bash").pid !== pid && proc(s, "bash").estado === "ligado", 10000);
    expect(proc(s, "bash").porta).toBe(porta);
  });
});

describe("segunda revisão", () => {
  it("ligar o app inteiro com a porta de um processo trocada: o irmão que já rodava reinicia (1)", async () => {
    const { createServer } = await import("node:net");
    const s = novo();
    await s.configurar(app("inteiro", [web(), { nome: "api", comando: comandoDoServidor(), porta: "auto", principal: false, caminho: "/" }]));
    await s.ligar("inteiro");
    await esperar(() => s.estado("inteiro").every((p) => p.estado === "ligado"));
    const portaDaApi = proc(s, "inteiro", "api").porta!;
    const pidDoWeb = proc(s, "inteiro").pid;
    await s.desligar("inteiro", "api");
    const intruso = createServer();
    await new Promise<void>((r) => intruso.listen(portaDaApi, "127.0.0.1", () => r()));
    try {
      await s.ligar("inteiro"); // o app inteiro: o web já rodava
      await esperar(() => s.estado("inteiro").every((p) => p.estado === "ligado") && proc(s, "inteiro").pid !== pidDoWeb, 8000);
      expect((await pegar(proc(s, "inteiro").url!)).corpo.env.PORTA_API).toBe(String(proc(s, "inteiro", "api").porta));
    } finally {
      await new Promise((r) => intruso.close(r));
    }
  });

  it("mudar a porta fixa no manifesto reinicia os irmãos com o PORTA_<NOME> novo (2)", async () => {
    const s = novo();
    const api = (porta: number) => ({ nome: "api", comando: comandoDoServidor(), porta, principal: false, caminho: "/" });
    await s.configurar(app("fixa2", [web(), api(8867)]));
    await s.ligar("fixa2");
    await esperar(() => s.estado("fixa2").every((p) => p.estado === "ligado"));
    const pidDoWeb = proc(s, "fixa2").pid;
    expect((await s.configurar(app("fixa2", [web(), api(8868)]))).mudaram).toEqual(["api"]);
    await s.reiniciar("fixa2", "api");
    await esperar(() => s.estado("fixa2").every((p) => p.estado === "ligado") && proc(s, "fixa2").pid !== pidDoWeb, 8000);
    expect((await pegar(proc(s, "fixa2").url!)).corpo.env.PORTA_API).toBe("8868");
  });

  it("depois de desligarTudo (a ponte saindo), nada liga mais (3)", async () => {
    const s = novo();
    await s.configurar(app("fechado", [web()]));
    await s.desligarTudo();
    await s.ligar("fechado");
    await new Promise((r) => setTimeout(r, 300));
    expect(proc(s, "fechado").estado).toBe("desligado");
    expect(s.fechado).toBe(true);
  });

  it("túnel: ligar, ligar, desligar → nenhum ngrok fica (4); remover no meio do ligar não deixa ngrok (5)", async () => {
    const f = ngrokFalso(join(raiz, "ngrok-segunda"));
    const g = new GerenteDeTuneis({ env: { PATH: "", HOME: raiz, LIFEOS_NGROK: f.bin, NGROK_FALSO_ESPERA: "400" }, prazoMs: 5000 });
    const pids = () => (existsSync(f.pids) ? readFileSync(f.pids, "utf8").trim().split("\n").filter(Boolean).map(Number) : []);
    const l1 = g.ligar("app", 8869);
    const l2 = g.ligar("app", 8869);
    await esperar(() => pids().length === 1);
    await g.desligar("app");
    const [r1, r2] = await Promise.all([l1, l2]);
    expect(r1.estado).toBe("desligado");
    expect(r2.estado).toBe("desligado");
    expect(g.estado("app").estado).toBe("desligado");
    await new Promise((r) => setTimeout(r, 300));
    expect(pids()).toHaveLength(1);
    await esperar(() => pids().every((p) => !vivo(p)), 4000);

    const l3 = g.ligar("outro", 8868);
    await esperar(() => pids().length === 2);
    await g.remover("outro");
    await l3;
    await esperar(() => pids().every((p) => !vivo(p)), 4000);
    expect(g.estado("outro").estado).toBe("desligado");
  });
});

describe("revisão: o túnel (ALTA 3)", () => {
  it("dois ligar juntos sobem um ngrok só; desligar no meio do ligar não deixa ngrok vivo", async () => {
    const f = ngrokFalso(join(raiz, "ngrok-corrida"));
    const g = new GerenteDeTuneis({ env: { PATH: "", HOME: raiz, LIFEOS_NGROK: f.bin, NGROK_FALSO_ESPERA: "400" }, prazoMs: 5000 });
    const [a, b] = await Promise.all([g.ligar("app", 8869), g.ligar("app", 8869)]);
    expect(a.estado).toBe("ligado");
    expect(b.estado).toBe("ligado");
    const pids = () => readFileSync(f.pids, "utf8").trim().split("\n").filter(Boolean).map(Number);
    expect(pids()).toHaveLength(1);
    await g.desligar("app");
    await esperar(() => !vivo(pids()[0]!), 4000);

    const l = g.ligar("app", 8869);
    await esperar(() => pids().length === 2);
    const d = await g.desligar("app");
    expect(d.estado).toBe("desligado");
    expect((await l).estado).toBe("desligado");
    await esperar(() => !vivo(pids()[1]!), 4000);
    expect(g.estado("app").estado).toBe("desligado");

    // trocar a porta mata o ngrok de antes
    await g.ligar("app", 8869);
    await g.ligar("app", 8868);
    await esperar(() => !vivo(pids()[2]!), 4000);
    expect(vivo(pids()[3]!)).toBe(true);
    await g.desligarTudo();
    await esperar(() => !vivo(pids()[3]!), 4000);
  });
});
