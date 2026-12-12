import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "yaml";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarServicoAppsPlugin, type ServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import type { ContainerDoApp, Docker } from "../../ponte/src/apps/docker.ts";
import { ehRotaPublica, lerMarcasDaInternet } from "../../ponte/src/apps/internet.ts";
import { chaveDoApp } from "../../ponte/src/apps/permissoes-app.ts";
import { tratarNoPortao, upgradeNoPortao, type OpcoesDoPortao } from "../../ponte/src/apps/portao.ts";
import { TunelUnico } from "../../ponte/src/apps/tunel.ts";
import { subirOrigemIsolada } from "../../ponte/src/artefatos/origem.ts";
import { DominioDoTunel, gravarDominioDoTunel, lerDominioDoTunel } from "../../ponte/src/config/secoes.ts";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarBarramento } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { comandoDoServidor, esperar, ngrokFalso, pedirCru, projetoDeTeste } from "./apps-projeto-ajuda.ts";

/**
 * A internet pelo túnel único (docs/reestruturacao/plan/fase3_guarda-chuva-e-internet.md, onda 3.3): um ngrok só para o
 * portão, dividido pelos apps plugin e pelos apps de projeto; pela internet só passam as `rotas.publicas` dos apps
 * plugin com a internet ligada (o resto 404, outro Host 421); a chave pública gerada pelo LifeOS vai ao compose; o
 * domínio fixo vem de Configurações. Sempre com o ngrok de mentira (`ngrokFalso`), nunca o de verdade; Docker falso;
 * a ponte inteira só por `inject` nas portas 9660–9661 (o portão escuta na 9661). Nunca chama o modelo.
 */

const PUBLICA = { contrato: 1, slug: "net", nome: "Net", infra: "gerada", servidor: { runtime: "node", entrada: "servidor/index.mjs" }, rotas: { publicas: ["api/publica"] } };
const FECHADO = { contrato: 1, slug: "fechado", nome: "Fechado", infra: "gerada", servidor: { runtime: "node", entrada: "servidor/index.mjs" } };

let raiz: string;
beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-teste-internet-"));
});
afterAll(() => {
  rmSync(raiz, { recursive: true, force: true });
});

const tuneis: TunelUnico[] = [];
afterAll(async () => {
  await Promise.all(tuneis.map((t) => t.desligarTudo()));
});
function tunelFalso(pasta: string, dominio: () => string | null = () => null) {
  const f = ngrokFalso(join(raiz, pasta));
  const t = new TunelUnico({ porta: () => 9661, dominio, env: { PATH: "", HOME: raiz, LIFEOS_NGROK: f.bin }, prazoMs: 5000 });
  tuneis.push(t);
  return { t, f };
}
const vivos = (pids: string) => (existsSync(pids) ? readFileSync(pids, "utf8").trim().split("\n").map(Number) : []).filter((pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
});

describe("o túnel único", () => {
  it("um ngrok só para os dois tipos de app; desliga quando o último solta", async () => {
    const { t, f } = tunelFalso("unico");
    const mudou = vi.fn();
    t.aoMudar(mudou);
    expect((await t.segurar("plugin:net")).estado).toBe("ligado");
    expect(JSON.parse(readFileSync(f.args, "utf8"))).toEqual(["http", "127.0.0.1:9661", "--log", "stdout", "--log-format", "json"]);
    expect(t.host()).toBe("abc123.ngrok-free.app");
    // o app de projeto segura o mesmo túnel: nenhum ngrok novo (o grátis tem uma sessão só)
    expect((await t.segurar("projeto:criativos")).estado).toBe("ligado");
    expect(readFileSync(f.pids, "utf8").trim().split("\n")).toHaveLength(1);
    await t.soltar("plugin:net");
    expect(t.estado().estado).toBe("ligado");
    await t.soltar("projeto:criativos");
    expect(t.estado()).toEqual({ estado: "desligado", url: null, erro: null });
    expect(t.host()).toBeNull();
    await esperar(() => vivos(f.pids).length === 0, 5000);
    expect(mudou).toHaveBeenCalled();
  });

  it("o domínio de Configurações vence o do manifesto; trocar com o túnel ligado religa com o novo", async () => {
    let dominio: string | null = null;
    const { t, f } = tunelFalso("dominio", () => dominio);
    await t.segurar("projeto:criativos", "do-manifesto.ngrok-free.app");
    expect(t.host()).toBe("do-manifesto.ngrok-free.app");
    dominio = "meu-nome.ngrok-free.app";
    await t.reaplicar();
    expect(t.host()).toBe("meu-nome.ngrok-free.app");
    expect(JSON.parse(readFileSync(f.args, "utf8")).slice(-2)).toEqual(["--url", "https://meu-nome.ngrok-free.app"]);
    await esperar(() => vivos(f.pids).length === 1, 5000);
    await t.desligarTudo();
  });

  it("só as rotas públicas, sem truques de caminho", () => {
    const p = ["api/publica", "ganchos/"];
    for (const c of ["api/publica", "api/publica/", "api/publica/x", "ganchos/a/b"]) expect(ehRotaPublica(c, p), c).toBe(true);
    for (const c of ["", "api/publicada", "api", "api/itens", "api/publica/../itens", "api/publica/%2e%2e/itens", "api%2Fpublica", "api/publica\\..\\x", "x/api/publica"]) expect(ehRotaPublica(c, p), c).toBe(false);
    expect(ehRotaPublica("api/publica", [])).toBe(false);
  });

  it("o domínio fixo em Configurações: guarda só o domínio, recusa caminho, vazio tira", async () => {
    expect(DominioDoTunel.parse(" https://Meu-Nome.ngrok-free.app/ ")).toBe("meu-nome.ngrok-free.app");
    expect(DominioDoTunel.parse("")).toBeNull();
    expect(DominioDoTunel.safeParse("meu.app/caminho").success).toBe(false);
    const ctx = { config: { pastaDeConfig: join(raiz, "config-dominio") } } as unknown as Contexto;
    expect(await lerDominioDoTunel(ctx)).toBeNull();
    expect(await gravarDominioDoTunel(ctx, "https://teste.ngrok-free.app")).toBe("teste.ngrok-free.app");
    expect(await lerDominioDoTunel(ctx)).toBe("teste.ngrok-free.app");
    expect(statSync(join(raiz, "config-dominio/config.json")).mode & 0o777).toBe(0o600);
    await expect(gravarDominioDoTunel(ctx, "não é domínio")).rejects.toThrow(/só o domínio/);
    expect(await gravarDominioDoTunel(ctx, "")).toBeNull();
    expect(await lerDominioDoTunel(ctx)).toBeNull();
  });
});

describe("o portão pela internet (apps plugin)", () => {
  let s: ServicoAppsPlugin;
  let t: TunelUnico;
  let portao: Server;
  let app: Server;
  let host = "";
  let portaApp = 0;
  let containers: ContainerDoApp[] = [];
  const envs: Array<Record<string, string>> = [];
  let config: ReturnType<typeof lerConfig>;

  const docker = {
    conferir: async () => ({ ok: true, versao: "29.9.1", mensagem: null, como: null }),
    subir: async (_p: string, _a: string, env: Record<string, string>) => {
      envs.push(env);
      containers = [{ servico: "app", estado: "running", saude: "", codigoDeSaida: 0, porta: portaApp }];
    },
    reconstruir: async () => {},
    parar: async () => {
      containers = [];
    },
    reiniciar: async () => {},
    apagar: async () => {},
    estado: async () => containers,
    logs: async () => [],
    ligarServico: async () => {},
    eventos: () => () => {},
  } as unknown as Docker;
  const ouvir = (sv: Server) => new Promise<number>((ok) => sv.listen(0, "127.0.0.1", () => ok((sv.address() as AddressInfo).port)));

  beforeAll(async () => {
    for (const c of [PUBLICA, FECHADO]) {
      mkdirSync(join(raiz, "plugin/apps", c.slug, "servidor"), { recursive: true });
      writeFileSync(join(raiz, "plugin/apps", c.slug, "lifeos-app.json"), JSON.stringify(c));
    }
    app = createServer((req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ url: req.url, chave: req.headers["x-api-key"] ?? null }));
    });
    portaApp = await ouvir(app);
    config = lerConfig({
      LIFEOS_PORTA: "9660",
      LIFEOS_PORTA_ARTEFATOS: "9661",
      LIFEOS_CONFIG: join(raiz, "plugin/config"),
      LIFEOS_DADOS: join(raiz, "plugin/dados"),
      LIFEOS_COFRE: join(raiz, "plugin/cofre"),
      LIFEOS_APPS_PASTA: join(raiz, "plugin/apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9662-9669",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
    });
    t = tunelFalso("plugin").t;
    s = criarServicoAppsPlugin({ config, eventos: criarBarramento() } as unknown as Contexto, { docker, tunel: t, intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 });
    const o: OpcoesDoPortao = { hostLocal: "", fonte: () => s.portao };
    portao = createServer((req, res) => void tratarNoPortao(req, res, o));
    portao.on("upgrade", (req, socket, cabeca) => void upgradeNoPortao(req, socket, cabeca, o));
    host = `127.0.0.1:${await ouvir(portao)}`;
    o.hostLocal = host;
  });

  afterAll(async () => {
    s?.fechar();
    portao?.closeAllConnections();
    await Promise.all([portao, app].map((x) => new Promise<void>((ok) => (x ? x.close(() => ok()) : ok()))));
  });

  const daInternet = (caminho: string, h: Record<string, string> = {}) => pedirCru(`http://${host}${caminho}`, { host: "abc123.ngrok-free.app", "x-forwarded-for": "203.0.113.9", "x-forwarded-proto": "https", ...h });

  it("a chave pública: gerada pelo LifeOS (600), outra que a da API, e vai ao compose com as rotas", async () => {
    await s.ligar("net", { esperar: true });
    const env = envs.at(-1)!;
    const arq = join(config.pastaDeDados, "apps/net/chave-publica");
    const chave = readFileSync(arq, "utf8").trim();
    expect(chave).toMatch(/^[a-f0-9]{64}$/);
    expect(statSync(arq).mode & 0o777).toBe(0o600);
    expect(env.LIFEOS_CHAVE_PUBLICA).toBe(chave);
    expect(env.LIFEOS_ROTAS_PUBLICAS).toBe("api/publica");
    expect(env.LIFEOS_CHAVE_APP).toBe(chaveDoApp(config.pastaDeDados, "net"));
    expect(env.LIFEOS_CHAVE_APP).not.toBe(chave);
    // ligar de novo não troca a chave
    await s.ligar("net", { esperar: true });
    expect(envs.at(-1)!.LIFEOS_CHAVE_PUBLICA).toBe(chave);
    expect((await s.internet("net")).chave).toBe(chave);
  });

  it("com a internet desligada, o Host do túnel é só mais um Host: 421", async () => {
    expect((await daInternet("/apps/net/api/publica")).status).toBe(421);
    expect((await s.internet("net")).ligada).toBe(false);
  });

  it("um app sem rotas públicas não vai para a internet (409)", async () => {
    await expect(s.mudarInternet("fechado", true)).rejects.toMatchObject({ status: 409, codigo: "sem_rotas_publicas" });
    expect(t.estado().estado).toBe("desligado");
  });

  it("ligada: a rota pública passa (com a chave, que o app confere); o resto 404; outro Host 421", async () => {
    const n = await s.mudarInternet("net", true);
    expect(n).toMatchObject({ ligada: true, publicas: ["api/publica"], enderecos: ["https://abc123.ngrok-free.app/apps/net/api/publica"], tunel: { estado: "ligado" }, appLigado: true });
    expect(lerMarcasDaInternet(join(config.pastaDeDados, "apps/internet.json")).ligados).toEqual(["net"]);
    const ok = await daInternet("/apps/net/api/publica?x=1", { "x-api-key": n.chave });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.corpo)).toEqual({ url: "/apps/net/api/publica?x=1", chave: n.chave });
    expect((await daInternet("/apps/net/api/publica/sub")).status).toBe(200);
    for (const c of ["/apps/net/", "/apps/net", "/apps/net/api/itens", "/apps/net/api/publicada", "/apps/net/widget", "/apps/net/api/publica/../itens", "/apps/fechado/api/publica", "/apps/nada/api/publica"])
      expect((await daInternet(c)).status, c).toBe(404);
    expect((await pedirCru(`http://${host}/apps/net/api/publica`, { host: "malvado.example", "x-forwarded-for": "203.0.113.9" })).status).toBe(421);
    // de casa, tudo continua
    expect((await pedirCru(`http://${host}/apps/net/api/itens`, { host })).status).toBe(200);
  });

  it("religar a ponte põe de novo na internet quem estava; desligar tira e o túnel cai", async () => {
    await t.soltar("plugin:net");
    expect(t.estado().estado).toBe("desligado");
    expect(await s.religarInternet()).toEqual(["net"]);
    expect(t.estado().estado).toBe("ligado");
    const n = await s.mudarInternet("net", false);
    expect(n).toMatchObject({ ligada: false, enderecos: [], tunel: { estado: "desligado" } });
    expect(t.estado().estado).toBe("desligado");
    expect((await daInternet("/apps/net/api/publica")).status).toBe(421);
    expect(lerMarcasDaInternet(join(config.pastaDeDados, "apps/internet.json")).ligados).toEqual([]);
  });

  it("o ngrok falha: o app sai da internet, com o motivo", async () => {
    const f = ngrokFalso(join(raiz, "falha"), "falha");
    const tf = new TunelUnico({ porta: () => 9661, env: { PATH: "", HOME: raiz, LIFEOS_NGROK: f.bin }, prazoMs: 5000 });
    tuneis.push(tf);
    const s2 = criarServicoAppsPlugin({ config, eventos: criarBarramento() } as unknown as Contexto, { docker, tunel: tf, intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 });
    const n = await s2.mudarInternet("net", true);
    expect(n.ligada).toBe(false);
    expect(n.tunel).toMatchObject({ estado: "erro", erro: expect.stringContaining("ERR_NGROK_108") });
    s2.fechar();
  });
});

describe("pela ponte: a API, a ferramenta e a convivência com o túnel dos apps de projeto", () => {
  const PORTA = 9660;
  const PORTAO = `http://127.0.0.1:${PORTA + 1}`;
  const TOKEN = "c".repeat(64);
  let p: Awaited<ReturnType<typeof criarServidor>>;
  let f: ReturnType<typeof ngrokFalso>;
  let cofre: string;
  let apps: string;
  const ngrokAntes = process.env.LIFEOS_NGROK;

  const pedir = async (metodo: string, url: string, corpo?: unknown) => {
    const r = await p.app.inject({ method: metodo as "GET", url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN }, ...(corpo === undefined ? {} : { payload: corpo as object }) });
    return { status: r.statusCode, corpo: JSON.parse(r.body) };
  };
  const ferramenta = async (args: Record<string, unknown>) => {
    const ex = {
      execucao: { id: "x1", titulo: "t", fluxo: "", origem: "voce", gatilho: "voce", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
      pedido: { pedido: "x", modelo: "sonnet", contexto: [], anexos: [], origem: "voce" },
      colunas: { livre: [], aprovacao: [], nunca: [] },
    } as unknown as ExecucaoEmCurso;
    const lista = criarFerramentas({ ctx: { servicos: p.ctx.servicos, eventos: p.ctx.eventos }, ex, raiz: cofre, emitir: () => {}, licencas: new Licencas(), exec: vi.fn(), pastaDosApps: apps, portasDaPonte: [PORTA, PORTA + 1] });
    const r = (await lista.find((x) => x.name === "app_tunel")!.handler(args as never, {})) as { content: Array<{ text?: string }>; isError?: boolean };
    return { texto: r.content.map((c) => c.text ?? "").join(""), erro: !!r.isError };
  };

  beforeAll(async () => {
    const base = join(raiz, "ponte");
    cofre = join(base, "cofre");
    apps = join(base, "apps");
    f = ngrokFalso(join(base, "ngrok"));
    process.env.LIFEOS_NGROK = f.bin;
    mkdirSync(join(apps, "net"), { recursive: true });
    writeFileSync(join(apps, "net/lifeos-app.json"), JSON.stringify(PUBLICA));
    // o app de projeto antigo (Criativos), com o túnel dele
    projetoDeTeste(join(apps, "criativos"));
    mkdirSync(join(cofre, ".lifeos/apps/criativos"), { recursive: true });
    writeFileSync(
      join(cofre, ".lifeos/apps/criativos/app.yaml"),
      stringify({ nome: "Criativos", slug: "criativos", icone: "film", categoria: "Trabalho", descricao: "x", projeto: { processos: [{ nome: "api", comando: comandoDoServidor() }], tunel: { processo: "api" } } }),
    );
    process.env.LIFEOS_GIT_ESPERA_MS = "60000";
    p = await criarServidor({
      config: lerConfig({
        LIFEOS_PORTA: String(PORTA),
        LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
        LIFEOS_CONFIG: join(base, "config"),
        LIFEOS_DADOS: join(base, "dados"),
        LIFEOS_COFRE: cofre,
        LIFEOS_MOTOR: "simulado",
        LIFEOS_APPS_PASTA: apps,
        LIFEOS_APPS_PORTAS: "9664-9665",
        LIFEOS_APPS_PORTAS_INTERNAS: "9666-9669",
        LIFEOS_APPS_PREFIXO: "lifeos-teste-",
      }),
      db: abrirBanco(":memory:"),
      token: TOKEN,
      registrar: false,
    });
    await p.app.ready();
    await subirOrigemIsolada(p.ctx);
  });

  afterAll(async () => {
    await p?.app.close();
    if (ngrokAntes === undefined) delete process.env.LIFEOS_NGROK;
    else process.env.LIFEOS_NGROK = ngrokAntes;
  });

  it("os dois tipos de app na internet ao mesmo tempo dividem um ngrok e o domínio de Configurações", async () => {
    expect((await pedir("POST", "/api/servidor/dominio", { dominio: "https://teste-lifeos.ngrok-free.app/" })).corpo).toEqual({ dominio: "teste-lifeos.ngrok-free.app", aviso: null });
    expect((await pedir("GET", "/api/servidor?claude=0")).corpo.dominioDoTunel).toBe("teste-lifeos.ngrok-free.app");
    expect((await pedir("POST", "/api/apps/net/internet", { ligar: "sim" })).status).toBe(400);
    const n = await pedir("POST", "/api/apps/net/internet", { ligar: true });
    expect(n.status).toBe(200);
    expect(n.corpo).toMatchObject({ ligada: true, dominio: "teste-lifeos.ngrok-free.app", enderecos: ["https://teste-lifeos.ngrok-free.app/apps/net/api/publica"] });
    expect(n.corpo.chave).toMatch(/^[a-f0-9]{64}$/);
    const c = await pedir("POST", "/api/apps/criativos/projeto/tunel", { ligar: true });
    expect(c.corpo.tunel).toMatchObject({ estado: "ligado", url: "https://teste-lifeos.ngrok-free.app/apps/criativos/" });
    expect(readFileSync(f.pids, "utf8").trim().split("\n")).toHaveLength(1);
    // pela internet: o processo do projeto passa; a rota pública do plugin chega ao portão (o app está desligado: 503)
    const fora = { host: "teste-lifeos.ngrok-free.app", "x-forwarded-for": "203.0.113.9" };
    await esperar(async () => (await pedirCru(`${PORTAO}/apps/criativos/x`, fora)).status === 200, 10_000);
    expect((await pedirCru(`${PORTAO}/apps/net/api/publica`, fora)).status).toBe(503);
    expect((await pedirCru(`${PORTAO}/apps/net/api/itens`, fora)).status).toBe(404);
    // tirar o projeto não derruba o túnel do plugin
    await pedir("POST", "/api/apps/criativos/projeto/tunel", { ligar: false });
    expect((await pedir("GET", "/api/apps/net/internet")).corpo).toMatchObject({ ligada: true, tunel: { estado: "ligado" } });
    expect((await pedirCru(`${PORTAO}/apps/criativos/x`, fora)).status).toBe(404);
  });

  it("a ferramenta app_tunel vale para apps plugin (e segue valendo para os de projeto)", async () => {
    const fora = await ferramenta({ slug: "net", ligar: false });
    expect(fora).toEqual({ texto: "Net saiu da internet.", erro: false });
    const dentro = await ferramenta({ slug: "net", ligar: true });
    expect(dentro.erro).toBe(false);
    expect(dentro.texto).toMatch(/https:\/\/teste-lifeos\.ngrok-free\.app\/apps\/net\/api\/publica/);
    expect(dentro.texto).toMatch(/X-API-Key\): [a-f0-9]{64}/);
    expect((await ferramenta({ slug: "criativos", ligar: true })).texto).toMatch(/Túnel ligado: https:\/\/teste-lifeos\.ngrok-free\.app\/apps\/criativos\//);
    await ferramenta({ slug: "criativos", ligar: false });
    await ferramenta({ slug: "net", ligar: false });
    expect((await pedir("GET", "/api/apps/net/internet")).corpo.tunel.estado).toBe("desligado");
  });
});
