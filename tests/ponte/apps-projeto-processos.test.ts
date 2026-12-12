import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { linhaDoErro, SupervisorDeProcessos, variavelDaPorta, type DefinicaoDoApp } from "../../ponte/src/apps/processos.ts";
import { comandoDoServidor, esperar, NODE, pegar, projetoDeTeste } from "./apps-projeto-ajuda.ts";

/**
 * O supervisor dos processos de um app de projeto (docs/apps-projeto.md, "Os processos"), com um servidor node de
 * verdade: ligar, prontidão, ambiente, logs, porta guardada, religar, desligar matando o grupo. Portas 8840–8849.
 */

const FAIXA = [8840, 8846] as const;
const OCUPADA = 8849;
let raiz: string;
let dados: string;
let cofre: string;
let pasta: string;
let ocupante: Server;
const supervisores: SupervisorDeProcessos[] = [];

function novo(over: Partial<ConstructorParameters<typeof SupervisorDeProcessos>[0]> = {}) {
  const s = new SupervisorDeProcessos({
    pastaDeDados: dados,
    raizDoCofre: () => cofre,
    faixa: FAIXA,
    prazoDeProntoMs: 8000,
    esperaDoKillMs: 800,
    religar: { baseMs: 100, tetoMs: 400 },
    ...over,
  });
  supervisores.push(s);
  return s;
}

const app = (processos: DefinicaoDoApp["processos"], slug = "teste"): DefinicaoDoApp => ({ slug, pasta, processos });
const web = (extra: Partial<DefinicaoDoApp["processos"][number]> = {}) => ({ nome: "web", comando: comandoDoServidor(), porta: "auto" as const, principal: true, caminho: "/", ...extra });
const doProcesso = (s: SupervisorDeProcessos, nome = "web", slug = "teste") => s.estado(slug).find((p) => p.nome === nome)!;

beforeAll(async () => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-projeto-proc-"));
  dados = join(raiz, "dados");
  cofre = join(raiz, "cofre");
  pasta = projetoDeTeste(join(raiz, "app"));
  ocupante = createServer();
  await new Promise<void>((r) => ocupante.listen(OCUPADA, "127.0.0.1", () => r()));
});

afterEach(async () => {
  await Promise.all(supervisores.splice(0).map((s) => s.desligarTudo()));
});

afterAll(async () => {
  await new Promise((r) => ocupante.close(r));
  rmSync(raiz, { recursive: true, force: true });
});

describe("apps de projeto: o supervisor", () => {
  it("liga, fica pronto pela porta, passa o ambiente e guarda os logs", async () => {
    const s = novo();
    await s.configurar(app([web(), { nome: "api-x", comando: comandoDoServidor(), porta: "auto", principal: false, caminho: "/" }]));
    await s.ligar("teste");
    expect(["ligando", "ligado"]).toContain(doProcesso(s).estado);
    await esperar(() => s.estado("teste").every((p) => p.estado === "ligado"));
    const w = doProcesso(s);
    const a = doProcesso(s, "api-x");
    expect(w.porta).toBeGreaterThanOrEqual(FAIXA[0]);
    expect(w.porta).toBeLessThanOrEqual(FAIXA[1]);
    expect(a.porta).not.toBe(w.porta);
    expect(w.url).toBe(`http://127.0.0.1:${w.porta}/apps/teste/`);
    expect(w.pid).toEqual(expect.any(Number));
    const r = await pegar(w.url!);
    expect(r.corpo.env).toEqual({
      PORT: String(w.porta),
      HOST: "127.0.0.1",
      LIFEOS_APP: "teste",
      LIFEOS_COFRE: cofre,
      PORTA_WEB: String(w.porta),
      PORTA_API_X: String(a.porta),
      LIFEOS_BASE: "/apps/teste/",
      LIFEOS_BASE_WEB: "/apps/teste/",
      LIFEOS_BASE_API_X: "/apps/teste/api-x/",
    });
    expect(variavelDaPorta("meu-worker")).toBe("PORTA_MEU_WORKER");
    // os logs: em memória (out e err) e no arquivo
    await esperar(() => s.logs("teste", "web").some((l) => l.fluxo === "err" && l.texto === "um aviso no stderr"));
    const linhas = s.logs("teste", "web");
    expect(linhas).toContainEqual(expect.objectContaining({ processo: "web", fluxo: "out", texto: `ouvindo na ${w.porta}` }));
    expect(linhas.some((l) => /^\[lifeos\] pronto em/.test(l.texto))).toBe(true);
    expect(s.logs("teste").map((l) => l.processo)).toEqual(expect.arrayContaining(["web", "api-x"]));
    expect(s.logs("teste", "web", 1)).toHaveLength(1);
    expect(readFileSync(s.arquivoDoLog("teste", "web"), "utf8")).toContain(`ouvindo na ${w.porta}`);
  });

  it("a porta auto fica guardada: a mesma depois de desligar, e com outro supervisor (a ponte reiniciada)", async () => {
    const s = novo();
    await s.configurar(app([web()], "guardada"));
    await s.ligar("guardada");
    await esperar(() => doProcesso(s, "web", "guardada").estado === "ligado");
    const porta = doProcesso(s, "web", "guardada").porta;
    expect(JSON.parse(readFileSync(join(dados, "apps-portas.json"), "utf8")).guardada.web).toBe(porta);
    await s.desligar("guardada");
    expect(doProcesso(s, "web", "guardada")).toMatchObject({ estado: "desligado", url: null, pid: null, porta });
    const outro = novo();
    await outro.configurar(app([web()], "guardada"));
    await outro.ligar("guardada");
    await esperar(() => doProcesso(outro, "web", "guardada").estado === "ligado");
    expect(doProcesso(outro, "web", "guardada").porta).toBe(porta);
  });

  it("desligar mata o grupo inteiro (o filho que ignora SIGTERM também)", async () => {
    const s = novo();
    const pidDoFilho = join(raiz, "filho.pid");
    await s.configurar(app([web({ comando: `${NODE} dorminhoco.js ${JSON.stringify(pidDoFilho)} & ${NODE} servidor.js` })], "grupo"));
    await s.ligar("grupo");
    await esperar(() => doProcesso(s, "web", "grupo").estado === "ligado" && existsSync(pidDoFilho));
    const filho = Number(readFileSync(pidDoFilho, "utf8"));
    expect(() => process.kill(filho, 0)).not.toThrow();
    await s.desligar("grupo");
    expect(doProcesso(s, "web", "grupo").estado).toBe("desligado");
    await esperar(() => {
      try {
        process.kill(filho, 0);
        return false;
      } catch {
        return true;
      }
    }, 3000);
  });

  it("caiu depois de ligado: religa sozinho; quedas demais viram erro e param", async () => {
    const s = novo({ religar: { baseMs: 100, tetoMs: 400, quedas: 3, janelaMs: 60_000 } });
    await s.configurar(app([web()], "cai"));
    await s.ligar("cai");
    await esperar(() => doProcesso(s, "web", "cai").estado === "ligado");
    const pid1 = doProcesso(s, "web", "cai").pid;
    const porta1 = doProcesso(s, "web", "cai").porta;
    await pegar(`${doProcesso(s, "web", "cai").url}morrer`);
    await esperar(() => doProcesso(s, "web", "cai").estado === "ligando");
    expect(doProcesso(s, "web", "cai").erro).toMatch(/Caiu .*religando em/);
    await esperar(() => doProcesso(s, "web", "cai").estado === "ligado");
    expect(doProcesso(s, "web", "cai").pid).not.toBe(pid1);
    // volta para a mesma porta (o PORTA_<NOME> que os outros processos receberam continua valendo)
    expect(doProcesso(s, "web", "cai").porta).toBe(porta1);
    // mais duas quedas na janela: para de tentar
    for (let i = 0; i < 2; i++) {
      await esperar(() => doProcesso(s, "web", "cai").estado === "ligado");
      await pegar(`${doProcesso(s, "web", "cai").url}morrer`);
      await esperar(() => doProcesso(s, "web", "cai").estado !== "ligado");
    }
    await esperar(() => doProcesso(s, "web", "cai").estado === "erro");
    expect(doProcesso(s, "web", "cai").erro).toMatch(/Caiu 3 vezes.*parei de tentar/);
    expect(doProcesso(s, "web", "cai").pid).toBeNull();
  });

  it("saiu antes de ficar pronto: erro com a última linha de erro, sem religar", async () => {
    const s = novo();
    await s.configurar(app([web({ comando: "echo 'faltou a dependência' >&2; exit 3" })], "quebra"));
    await s.ligar("quebra");
    await esperar(() => doProcesso(s, "web", "quebra").estado === "erro");
    expect(doProcesso(s, "web", "quebra").erro).toMatch(/Saiu com o código 3 antes de ficar pronto.*faltou a dependência/);
  });

  it("o node que não acha o módulo: o erro traz o `Error: Cannot find module`, não o rodapé `Node.js v…`", async () => {
    const s = novo();
    await s.configurar(app([web({ comando: `${NODE} nao-existe.js` })], "sem-modulo"));
    await s.ligar("sem-modulo");
    await esperar(() => doProcesso(s, "web", "sem-modulo").estado === "erro");
    const erro = doProcesso(s, "web", "sem-modulo").erro!;
    expect(erro).toMatch(/Saiu com o código 1 antes de ficar pronto\. Última linha de erro: Error: Cannot find module '.*nao-existe\.js'/);
    expect(erro).not.toMatch(/Node\.js v\d/);
  });

  it("linhaDoErro: só a última tentativa; prefere a linha com cara de erro; sem ela, a última do stderr", () => {
    const l = (texto: string, fluxo: "out" | "err" = "err") => ({ t: "2026-12-11T00:00:00.000Z", processo: "web", fluxo, texto });
    expect(
      linhaDoErro([l("Error: de antes"), l("[lifeos] ligando na porta 1: x", "out"), l("Traceback (most recent call last):"), l('  File "app.py", line 1'), l("ModuleNotFoundError: No module named 'fastapi'")]),
    ).toBe("ModuleNotFoundError: No module named 'fastapi'");
    expect(linhaDoErro([l("[lifeos] ligando na porta 1: x", "out"), l("Error: listen EADDRINUSE: address already in use 127.0.0.1:1"), l("    at Server.listen (node:net:1)"), l("}"), l(""), l("Node.js v22.1.0")])).toBe(
      "Error: listen EADDRINUSE: address already in use 127.0.0.1:1",
    );
    expect(linhaDoErro([l("Error: de antes"), l("[lifeos] religando na porta 1: x", "out"), l("faltou a dependência")])).toBe("faltou a dependência");
    expect(linhaDoErro([l("[lifeos] ligando na porta 1: x", "out"), l("só no stdout", "out")])).toBeUndefined();
  });

  it("a rota de saúde decide a prontidão: < 500 fica ligado; sempre 500 estoura o prazo e o processo é desligado", async () => {
    const s = novo({ prazoDeProntoMs: 1500, env: { ...process.env, SAUDE: "503" } });
    await s.configurar(app([web({ saude: "/saude" })], "doente"));
    await s.ligar("doente");
    await esperar(() => doProcesso(s, "web", "doente").estado === "erro");
    expect(doProcesso(s, "web", "doente").erro).toMatch(/Não ficou pronto em 2 s .*\/saude/);
    await esperar(() => doProcesso(s, "web", "doente").pid === null, 5000); // o prazo estourado mata o grupo

    const bom = novo({ env: { ...process.env, SAUDE: "204" } });
    await bom.configurar(app([web({ saude: "/saude" })], "sadio"));
    await bom.ligar("sadio");
    await esperar(() => doProcesso(bom, "web", "sadio").estado === "ligado");
  });

  it("porta fixa ocupada por outro programa: erro com o motivo, sem rodar o comando", async () => {
    const s = novo();
    await s.configurar(app([web({ porta: OCUPADA })], "fixa"));
    await s.ligar("fixa");
    const p = doProcesso(s, "web", "fixa");
    expect(p.estado).toBe("erro");
    expect(p.erro).toMatch(new RegExp(`A porta ${OCUPADA} já está em uso`));
    expect(p.pid).toBeNull();
    expect(p.porta).toBe(OCUPADA);
  });

  it("configurar de novo diz o que mudou (para reiniciar) e desliga o processo que saiu do manifesto", async () => {
    const s = novo();
    const outro = { nome: "worker", comando: comandoDoServidor(), porta: "auto" as const, principal: false, caminho: "/" };
    await s.configurar(app([web(), outro], "ajuste"));
    await s.ligar("ajuste");
    await esperar(() => s.estado("ajuste").every((p) => p.estado === "ligado"));
    expect((await s.configurar(app([web(), outro], "ajuste"))).mudaram).toEqual([]);
    expect((await s.configurar(app([web({ comando: comandoDoServidor("X=1 ") }), outro], "ajuste"))).mudaram).toEqual(["web"]);
    const pidDoWorker = doProcesso(s, "worker", "ajuste").pid!;
    await s.configurar(app([web({ comando: comandoDoServidor("X=1 ") })], "ajuste"));
    expect(s.estado("ajuste").map((p) => p.nome)).toEqual(["web"]);
    expect(() => process.kill(pidDoWorker, 0)).toThrow();
    await s.reiniciar("ajuste", "web");
    await esperar(() => doProcesso(s, "web", "ajuste").estado === "ligado");
    await expect(s.ligar("ajuste", "nao-existe")).rejects.toThrow(/não tem o processo nao-existe/);
  });
});
