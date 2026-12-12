import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { subirOrigemIsolada } from "../../ponte/src/artefatos/origem.ts";
import { PASTA_DO_KIT } from "../../ponte/src/artefatos/kit.ts";
import { DatabaseSync } from "node:sqlite";
import { esperar, pedirCru, pegar } from "./apps-projeto-ajuda.ts";

/**
 * Os apps plugin pela ponte inteira (docs/reestruturacao/spec.md §3, §4.1; onda 1.1): `GET /api/apps` com `tipo:
 * "plugin"`, instalar o exemplo, ligar, desligar, logs, o portão levando `/apps/exemplo/` à porta publicada e o aviso do
 * Docker parado. O Docker é um falso (`LIFEOS_DOCKER`): o `compose up` roda o servidor do exemplo com o node desta
 * máquina na porta que o LifeOS escolheu. Ponte só por `inject`; portão na 9451; containers na 9460–9464. Nunca chama
 * o modelo nem o Docker da máquina.
 */

const PORTA = 9450;
const PORTAO = `http://127.0.0.1:${PORTA + 1}`;
const TOKEN = "c".repeat(64);
let raiz: string;
let apps: string;
let falsoDir: string;
let p: Awaited<ReturnType<typeof criarServidor>>;
const eventos: EventoGlobal[] = [];
const dockerAntes = process.env.LIFEOS_DOCKER;
const dirAntes = process.env.DOCKER_FALSO_DIR;

/** O docker falso: guarda o estado num JSON; `up` sobe o servidor do app (node) em LIFEOS_PORTA; o arquivo `parado` simula o Docker parado. */
const DOCKER_FALSO = `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path"), { spawn } = require("node:child_process");
const dir = process.env.DOCKER_FALSO_DIR, arq = path.join(dir, "estado.json");
const ler = () => { try { return JSON.parse(fs.readFileSync(arq, "utf8")); } catch { return {}; } };
const gravar = (e) => fs.writeFileSync(arq, JSON.stringify(e));
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const args = process.argv.slice(2);
fs.appendFileSync(path.join(dir, "chamadas.log"), JSON.stringify({ args, porta: process.env.LIFEOS_PORTA || null, rede: process.env.LIFEOS_REDE || null, base: process.env.LIFEOS_BASE || null, dados: process.env.LIFEOS_PASTA_DADOS || null, arquivos: process.env.LIFEOS_PASTA_ARQUIVOS || null, db: process.env.LIFEOS_DB || null }) + "\\n");
if (fs.existsSync(path.join(dir, "parado"))) { console.error("Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?"); process.exit(1); }
if (args[0] === "version") { console.log("29.9.1"); process.exit(0); }
if (args[0] !== "compose") process.exit(2);
const proj = args[args.indexOf("-p") + 1], e = ler(), cmd = args.find((a) => ["up", "build", "stop", "down", "ps", "logs", "restart"].includes(a));
if (cmd === "build") process.exit(0);
// a conferência do compose escrito à mão (onda 8.2): a estrutura, como o compose config devolve
if (args.includes("config")) { console.log(JSON.stringify({ name: proj, services: { app: { ports: [{ host_ip: "127.0.0.1", target: 8080, published: process.env.LIFEOS_PORTA }], networks: { rede: null } } }, networks: { rede: { name: process.env.LIFEOS_REDE } } })); process.exit(0); }
// o volume: /dados/app.db no container é <LIFEOS_PASTA_DADOS>/app.db na máquina
const rodar = (pasta, porta, dados, base) => { const f = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(pasta, "servidor/index.mjs")], { env: { ...process.env, PORT: String(porta), LIFEOS_DB: path.join(dados, "app.db"), LIFEOS_BASE: base }, detached: true, stdio: "ignore" }); f.unref(); return f.pid; };
if (cmd === "up") {
  const pasta = path.dirname(path.dirname(args[args.indexOf("-f") + 1]));
  if (e[proj] && vivo(e[proj].pid) && !e[proj].parado) { if (!args.includes("--force-recreate")) process.exit(0); try { process.kill(e[proj].pid); } catch {} }
  // o servidor do app (Fastify) acha as dependências nos node_modules do LifeOS (no container, o Dockerfile instala)
  const nm = path.join(pasta, "servidor/node_modules");
  if (fs.existsSync(path.join(pasta, "servidor/package.json")) && !fs.existsSync(nm)) fs.symlinkSync(process.env.DOCKER_FALSO_NODE_MODULES, nm, "dir");
  e[proj] = { pid: rodar(pasta, process.env.LIFEOS_PORTA, process.env.LIFEOS_PASTA_DADOS, process.env.LIFEOS_BASE), porta: Number(process.env.LIFEOS_PORTA), pasta, dados: process.env.LIFEOS_PASTA_DADOS, base: process.env.LIFEOS_BASE };
  gravar(e);
  process.exit(0);
}
// restart: o mesmo container (a mesma porta, as mesmas pastas), de novo de pé
const esperarMorrer = (pid) => { for (let i = 0; i < 100 && vivo(pid); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); };
if (cmd === "restart") { const x = e[proj]; if (x) { try { process.kill(x.pid); } catch {} esperarMorrer(x.pid); x.pid = rodar(x.pasta, x.porta, x.dados, x.base); x.parado = false; x.reinicios = (x.reinicios || 0) + 1; gravar(e); } process.exit(0); }
if (cmd === "stop" || cmd === "down") { if (e[proj]) { try { process.kill(e[proj].pid); } catch {} if (cmd === "down") delete e[proj]; else e[proj].parado = true; gravar(e); } process.exit(0); }
if (cmd === "ps") {
  const x = e[proj]; if (!x) process.exit(0);
  const on = vivo(x.pid) && !x.parado;
  console.log(JSON.stringify({ Service: "app", State: on ? "running" : "exited", Health: "", ExitCode: 0, Publishers: on ? [{ URL: "127.0.0.1", TargetPort: 8080, PublishedPort: x.porta, Protocol: "tcp" }] : [] }));
  process.exit(0);
}
if (cmd === "logs") { const s = args[args.indexOf("--tail") + 2]; if (!s || s === "app") console.log("app-1  | exemplo ouvindo"); process.exit(0); }
process.exit(2);
`;

async function pedir(metodo: string, url: string, corpo?: unknown) {
  const r = await p.app.inject({ method: metodo as "GET", url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN }, ...(corpo === undefined ? {} : { payload: corpo as object }) });
  let c: any = r.body;
  try {
    c = JSON.parse(r.body);
  } catch {
    /* texto */
  }
  return { status: r.statusCode, corpo: c };
}
/** Um POST JSON direto no portão (a API do app). */
async function enviar(url: string, corpo: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
  return { status: r.status, corpo: (await r.json()) as any };
}
const chamadas = () =>
  readFileSync(join(falsoDir, "chamadas.log"), "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { args: string[]; porta: string | null; rede: string | null; base: string | null; dados: string | null; arquivos: string | null; db: string | null });

beforeAll(async () => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-plugin-api-"));
  apps = join(raiz, "apps");
  falsoDir = join(raiz, "docker");
  mkdirSync(apps, { recursive: true });
  mkdirSync(falsoDir, { recursive: true });
  writeFileSync(join(falsoDir, "chamadas.log"), "");
  writeFileSync(join(falsoDir, "docker"), DOCKER_FALSO, { mode: 0o755 });
  process.env.LIFEOS_DOCKER = join(falsoDir, "docker");
  process.env.DOCKER_FALSO_DIR = falsoDir;
  process.env.DOCKER_FALSO_NODE_MODULES = dirname(dirname(createRequire(import.meta.url).resolve("fastify/package.json")));
  // um app plugin com o contrato quebrado: entra em `invalidos`, sem derrubar a lista
  mkdirSync(join(apps, "quebrado/infra"), { recursive: true });
  writeFileSync(join(apps, "quebrado/lifeos-app.json"), JSON.stringify({ contrato: 1, slug: "quebrado", nome: "Quebrado", porta: 3000 }));
  // uma pasta de app de projeto (sem contrato): não é app plugin
  mkdirSync(join(apps, "criativos"), { recursive: true });
  const env: NodeJS.ProcessEnv = {
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_CONFIG: join(raiz, "config"),
    LIFEOS_DADOS: join(raiz, "dados"),
    LIFEOS_COFRE: join(raiz, "cofre"),
    LIFEOS_MOTOR: "simulado",
    LIFEOS_APPS_PASTA: apps,
    LIFEOS_APPS_PORTAS_INTERNAS: "9460-9464",
    LIFEOS_APPS_PREFIXO: "lifeos-teste-",
  };
  p = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  p.ctx.eventos.ouvir((e) => eventos.push(e));
  await p.app.ready();
  await subirOrigemIsolada(p.ctx);
});

afterAll(async () => {
  const antes = chamadas().length;
  await p.app.close();
  // desligar a ponte não derruba os containers
  expect(chamadas().slice(antes).filter((c) => c.args.includes("stop") || c.args.includes("down"))).toEqual([]);
  // mata o servidor que o docker falso subiu
  try {
    const e = JSON.parse(readFileSync(join(falsoDir, "estado.json"), "utf8")) as Record<string, { pid: number }>;
    for (const x of Object.values(e)) {
      try {
        process.kill(x.pid);
      } catch {
        /* já saiu */
      }
    }
  } catch {
    /* nada subiu */
  }
  if (dockerAntes === undefined) delete process.env.LIFEOS_DOCKER;
  else process.env.LIFEOS_DOCKER = dockerAntes;
  delete process.env.DOCKER_FALSO_NODE_MODULES;
  if (dirAntes === undefined) delete process.env.DOCKER_FALSO_DIR;
  else process.env.DOCKER_FALSO_DIR = dirAntes;
  rmSync(raiz, { recursive: true, force: true });
});

describe("apps plugin pela ponte", () => {
  it("sem app plugin válido, a lista não pergunta ao Docker; o contrato quebrado vai para invalidos", async () => {
    const r = await pedir("GET", "/api/apps");
    expect(r.status).toBe(200);
    expect(r.corpo.apps.filter((a: any) => a.tipo === "plugin")).toEqual([]);
    expect(r.corpo.docker).toBeNull();
    expect(r.corpo.invalidos).toContainEqual({ slug: "quebrado", tipo: "plugin", motivos: [expect.stringMatching(/porta: a porta é escolhida pelo LifeOS/)] });
    expect(chamadas()).toEqual([]);
  });

  it("instalar recusa o que não é o exemplo (nesta onda)", async () => {
    const r = await pedir("POST", "/api/apps/outro/instalar", {});
    expect(r.status).toBe(400);
    expect(r.corpo.erro.mensagem).toMatch(/só o app de exemplo/);
  });

  it("instalar o exemplo copia o modelo, sobe o projeto lifeos-teste-exemplo e fica ligado; o portão leva à porta publicada", async () => {
    const r = await pedir("POST", "/api/apps/exemplo/instalar", {});
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ tipo: "plugin", slug: "exemplo", nome: "Exemplo", url: `${PORTAO}/apps/exemplo/`, widget: `${PORTAO}/apps/exemplo/widget` });
    expect(["ligando", "ligado"]).toContain(r.corpo.estado);
    expect(existsSync(join(apps, "exemplo/lifeos-app.json"))).toBe(true);
    expect(existsSync(join(apps, "exemplo/infra/compose.yaml"))).toBe(true);
    await esperar(async () => (await pedir("GET", "/api/apps/exemplo")).corpo.estado === "ligado");
    const up = chamadas().find((c) => c.args.includes("up"))!;
    expect(up.args.slice(0, 3)).toEqual(["compose", "-p", "lifeos-teste-exemplo"]);
    expect(up.args).toContain(join(apps, "exemplo/infra/compose.yaml"));
    expect(up).toMatchObject({ rede: "lifeos-teste-exemplo-rede", base: "/apps/exemplo/" });
    const porta = Number(up.porta);
    expect(porta).toBeGreaterThanOrEqual(9460);
    expect(porta).toBeLessThanOrEqual(9464);
    // a lista traz o app plugin com o estado e a situação do Docker
    const l = await pedir("GET", "/api/apps");
    expect(l.corpo.apps).toContainEqual(expect.objectContaining({ tipo: "plugin", slug: "exemplo", estado: "ligado" }));
    expect(l.corpo.docker).toMatchObject({ ok: true, versao: "29.9.1" });
    // o portão: a API e a página do exemplo; sem a barra do fim, 308
    let oi: { status: number; corpo: any } = { status: 0, corpo: null };
    await esperar(async () => (oi = await pegar(`${PORTAO}/apps/exemplo/api/oi`)).status === 200);
    expect(oi.corpo).toMatchObject({ ok: true, app: "exemplo", mensagem: "Oi do app de exemplo" });
    const pag = await pegar(`${PORTAO}/apps/exemplo/`);
    expect(pag.status).toBe(200);
    // sem o Docker de verdade a tela não é construída: o servidor do modelo diz isso (o build está em apps-modelo-react)
    expect(String(pag.corpo)).toMatch(/A tela de exemplo ainda não foi construída/);
    // o kit foi para tela/vendor/lifeos-ui do app antes de subir (quando o kit está construído nesta máquina)
    if (existsSync(join(PASTA_DO_KIT, "index.js"))) expect(existsSync(join(apps, "exemplo/tela/vendor/lifeos-ui/dist/kit.css"))).toBe(true);
    expect((await pedirCru(`${PORTAO}/apps/exemplo`, { host: `127.0.0.1:${PORTA + 1}` })).status).toBe(308);
    // um app que não existe continua 404
    expect((await pegar(`${PORTAO}/apps/nada/`)).status).toBe(404);
    // a tela soube das mudanças pelo SSE `muda` de `apps`
    expect(eventos.some((e) => e.canal === "muda" && (e.dado as any).recurso === "apps" && (e.dado as any).id === "exemplo")).toBe(true);
  });

  it("instalar de novo não copia por cima: só sobe (e reaproveita a porta)", async () => {
    const antes = chamadas().filter((c) => c.args.includes("up")).length;
    const r = await pedir("POST", "/api/apps/exemplo/instalar", {});
    expect(r.status).toBe(200);
    await esperar(() => chamadas().filter((c) => c.args.includes("up")).length > antes);
    const ups = chamadas().filter((c) => c.args.includes("up"));
    expect(ups.at(-1)!.porta).toBe(ups[0]!.porta);
  });

  it("logs, desligar (o portão diz que está desligado) e ligar de novo", async () => {
    const lg = await pedir("GET", "/api/apps/exemplo/logs?linhas=20");
    expect(lg.corpo).toEqual({ linhas: ["app-1  | exemplo ouvindo"], servicos: ["app"] });
    expect(chamadas().some((c) => c.args.slice(3).join(" ") === "logs --no-color --timestamps --tail 20")).toBe(true);
    // por serviço: o nome vai no fim do `compose logs`; um nome fora do padrão dá 400
    const doApp = await pedir("GET", "/api/apps/exemplo/logs?linhas=2000&servico=app");
    expect(doApp.corpo.linhas).toEqual(["app-1  | exemplo ouvindo"]);
    expect(chamadas().some((c) => c.args.slice(3).join(" ") === "logs --no-color --timestamps --tail 2000 app")).toBe(true);
    expect((await pedir("GET", "/api/apps/exemplo/logs?servico=app;rm")).status).toBe(400);
    expect((await pedir("GET", "/api/apps/exemplo/logs?linhas=2001")).status).toBe(400);
    const marcas = () => JSON.parse(readFileSync(join(raiz, "dados/apps/estado.json"), "utf8")).apps;
    expect(marcas().exemplo.ligado).toBe(true);
    const d = await pedir("POST", "/api/apps/exemplo/desligar", {});
    expect(d.corpo.estado).toBe("desligado");
    // desligar desmarca no estado.json e manda o SSE `app` com o estado novo
    expect(marcas().exemplo.ligado).toBe(false);
    expect(eventos.filter((e) => e.canal === "app").at(-1)!.dado).toMatchObject({ slug: "exemplo", app: { tipo: "plugin", slug: "exemplo", estado: "desligado" } });
    const fora = await pegar(`${PORTAO}/apps/exemplo/api/oi`);
    expect(fora.status).toBe(503);
    expect(String(fora.corpo)).toMatch(/Exemplo está desligado/);
    const l = await pedir("POST", "/api/apps/exemplo/ligar", {});
    expect(l.status).toBe(200);
    await esperar(async () => (await pegar(`${PORTAO}/apps/exemplo/api/oi`)).status === 200);
  });

  it("o banco do app: cria itens, recusa o vazio, e os itens sobrevivem a desligar, religar e reconstruir", async () => {
    const dados = join(raiz, "dados/apps/exemplo");
    const up = chamadas().filter((c) => c.args.includes("up")).at(-1)!;
    expect(up).toMatchObject({ dados: join(dados, "dados"), arquivos: join(dados, "arquivos"), db: "/dados/app.db" });
    expect(existsSync(join(dados, "arquivos"))).toBe(true);
    // o banco foi migrado pelo LifeOS antes de subir, uma vez
    const banco = join(dados, "dados/app.db");
    expect(existsSync(banco)).toBe(true);
    const db = new DatabaseSync(banco, { readOnly: true });
    expect((db.prepare("SELECT nome FROM _migracoes").all() as Array<{ nome: string }>).map((r) => r.nome)).toEqual(["001-itens.sql"]);
    db.close();
    const api = `${PORTAO}/apps/exemplo/api/itens`;
    await esperar(async () => (await pegar(`${PORTAO}/apps/exemplo/api/oi`)).status === 200);
    for (const texto of ["comprar pão", "regar as plantas"]) expect((await enviar(api, { texto })).status).toBe(201);
    const vazio = await enviar(api, { texto: "   " });
    expect(vazio).toMatchObject({ status: 400, corpo: { erro: "Escreva alguma coisa" } });
    expect((await enviar(api, { texto: "x".repeat(201) })).status).toBe(400);
    const textos = async () => ((await pegar(api)).corpo.itens as Array<{ texto: string }>).map((i) => i.texto).sort();
    expect(await textos()).toEqual(["comprar pão", "regar as plantas"]);
    // desligar e religar
    expect((await pedir("POST", "/api/apps/exemplo/desligar", {})).corpo.estado).toBe("desligado");
    await pedir("POST", "/api/apps/exemplo/ligar", {});
    await esperar(async () => (await pegar(api)).status === 200);
    expect(await textos()).toEqual(["comprar pão", "regar as plantas"]);
    // reconstruir: build --no-cache e up --force-recreate, sem down -v
    const r = await pedir("POST", "/api/apps/exemplo/reconstruir", {});
    expect(r.status).toBe(200);
    expect(r.corpo.estado).toBe("ligando");
    await esperar(async () => (await pedir("GET", "/api/apps/exemplo")).corpo.estado === "ligado");
    const args = chamadas().map((c) => c.args.slice(5).join(" "));
    expect(args).toContain("build --no-cache");
    expect(args).toContain("up -d --force-recreate --remove-orphans");
    expect(chamadas().some((c) => c.args.includes("down"))).toBe(false);
    await esperar(async () => (await pegar(api)).status === 200);
    expect(await textos()).toEqual(["comprar pão", "regar as plantas"]);
  });

  it("reiniciar: compose restart no mesmo container (a mesma porta), \"ligando\" e depois ligado, com o SSE `app`", async () => {
    await esperar(async () => (await pedir("GET", "/api/apps/exemplo")).corpo.estado === "ligado");
    const antes = eventos.length;
    const ups = chamadas().filter((c) => c.args.includes("up")).length;
    const r = await pedir("POST", "/api/apps/exemplo/reiniciar", {});
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ slug: "exemplo", estado: "ligando" });
    await esperar(async () => (await pedir("GET", "/api/apps/exemplo")).corpo.estado === "ligado");
    expect(chamadas().some((c) => c.args.join(" ") === "compose -p lifeos-teste-exemplo restart")).toBe(true);
    expect(chamadas().filter((c) => c.args.includes("up")).length).toBe(ups);
    const doSse = eventos.slice(antes).filter((e) => e.canal === "app").map((e) => (e.dado as any).app.estado);
    expect(doSse[0]).toBe("ligando");
    await esperar(() => eventos.slice(antes).some((e) => e.canal === "app" && (e.dado as any).app.estado === "ligado"));
    await esperar(async () => (await pegar(`${PORTAO}/apps/exemplo/api/oi`)).status === 200);
    // desligado, reiniciar liga de novo (e marca ligado)
    await pedir("POST", "/api/apps/exemplo/desligar", {});
    const r2 = await pedir("POST", "/api/apps/exemplo/reiniciar", {});
    expect(r2.corpo.estado).toBe("ligando");
    await esperar(async () => (await pedir("GET", "/api/apps/exemplo")).corpo.estado === "ligado");
    expect(JSON.parse(readFileSync(join(raiz, "dados/apps/estado.json"), "utf8")).apps.exemplo.ligado).toBe(true);
    // um app que não existe: 404
    expect((await pedir("POST", "/api/apps/nada/reiniciar", {})).status).toBe(404);
  });

  it("com o Docker parado, a lista diz \"O Docker não está respondendo\" com o que fazer, e ligar dá 503", async () => {
    writeFileSync(join(falsoDir, "parado"), "");
    try {
      await new Promise((r) => setTimeout(r, 3100)); // a situação do Docker fica guardada por 3 s
      const l = await pedir("GET", "/api/apps");
      expect(l.corpo.docker).toMatchObject({ ok: false, mensagem: "O Docker não está respondendo." });
      expect(l.corpo.docker.como).toMatch(/Docker Desktop/);
      expect(l.corpo.apps).toContainEqual(expect.objectContaining({ slug: "exemplo", estado: "erro", erro: "O Docker não está respondendo." }));
      const r = await pedir("POST", "/api/apps/exemplo/ligar", {});
      expect(r.status).toBe(503);
      expect(r.corpo.erro.mensagem).toMatch(/O Docker não está respondendo/);
    } finally {
      rmSync(join(falsoDir, "parado"));
    }
  });
});
