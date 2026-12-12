import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingMessage, type Server } from "node:http";
import { connect, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarServicoAppsPlugin, type ServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import { validarContrato, type ContratoDoApp } from "../../ponte/src/apps/contrato.ts";
import type { ContainerDoApp, Docker } from "../../ponte/src/apps/docker.ts";
import { gerarCompose, servicosComRota, variavelDaPorta } from "../../ponte/src/apps/infra.ts";
import { tratarNoPortao, upgradeNoPortao, type OpcoesDoPortao } from "../../ponte/src/apps/portao.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarBarramento } from "../../ponte/src/nucleo/eventos.ts";

/**
 * As rotas por serviço no portão (docs/reestruturacao/plan/fase3_guarda-chuva-e-internet.md, onda 3.2): `rota` no
 * contrato só no worker; o compose publica `LIFEOS_PORTA_<NOME>` só para o serviço com rota; o LifeOS escolhe essa
 * porta na faixa interna; e o portão leva `/apps/<slug>/` e `/apps/<slug>/api/` ao principal, `/apps/<slug>/painel/`
 * ao serviço com rota (com HTTP em fluxo e WebSocket) e dá 404 no nome de um serviço sem rota. Docker falso em memória
 * (os "containers" são servidores em portas efêmeras); faixa 9702–9709. Nunca chama o Docker nem o modelo.
 */

const SLUG = "rotas";
const CONTRATO = {
  contrato: 1,
  slug: SLUG,
  nome: "Rotas",
  infra: "gerada",
  servidor: { runtime: "node", entrada: "servidor/index.mjs" },
  servicos: [
    { nome: "painel", tipo: "worker", entrada: "servidor/painel.mjs", rota: true },
    { nome: "worker", tipo: "worker", entrada: "servidor/worker.mjs" },
    { nome: "fila", tipo: "redis" },
  ],
};
const contrato = (x: unknown = CONTRATO): ContratoDoApp => {
  const r = validarContrato(x);
  if (!r.ok) throw new Error(r.motivos.join("; "));
  return r.contrato;
};

describe("o contrato e o compose", () => {
  it("rota só no worker; banco e fila não têm rota", () => {
    expect(servicosComRota(contrato())).toEqual(["painel"]);
    const r = validarContrato({ ...CONTRATO, servicos: [{ nome: "fila", tipo: "redis", rota: true }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivos.join(" ")).toMatch(/servicos\.0\.rota: um serviço redis não tem rota/);
    expect(validarContrato({ ...CONTRATO, dados: { banco: "postgres" }, servicos: [{ nome: "banco", tipo: "postgres", rota: true }] }).ok).toBe(false);
  });

  it("só o principal e o serviço com rota publicam porta, em 127.0.0.1", () => {
    const y = parse(gerarCompose(contrato())) as { services: Record<string, { ports?: string[]; environment?: Record<string, string>; healthcheck?: unknown }> };
    expect(variavelDaPorta("painel-web")).toBe("LIFEOS_PORTA_PAINEL_WEB");
    expect(y.services.app!.ports).toEqual(["127.0.0.1:${LIFEOS_PORTA:?o LifeOS escolhe a porta}:8080"]);
    expect(y.services.painel!.ports).toEqual(["127.0.0.1:${LIFEOS_PORTA_PAINEL:?o LifeOS escolhe a porta do serviço painel}:8080"]);
    expect(y.services.painel!.environment).toMatchObject({ PORT: "8080", LIFEOS_BASE: `\${LIFEOS_BASE:-/apps/${SLUG}/}painel/` });
    expect(y.services.painel!.healthcheck).toBeTruthy();
    expect(y.services.worker!.ports).toBeUndefined();
    expect(y.services.worker!.environment!.PORT).toBeUndefined();
    expect(y.services.worker!.environment!.LIFEOS_BASE).toBe(`\${LIFEOS_BASE:-/apps/${SLUG}/}`);
    expect(y.services.fila!.ports).toBeUndefined();
  });
});

describe("o portão com as rotas por serviço", () => {
  let raiz: string;
  let s: ServicoAppsPlugin;
  let portao: Server;
  let host = "";
  let portaApp = 0;
  let portaPainel = 0;
  const envs: Array<Record<string, string>> = [];
  const servidores: Server[] = [];
  const abertos = new Set<Socket>();
  let containers: ContainerDoApp[] = [];

  /** Um "container": responde quem é, o caminho e o prefixo; `/fluxo` manda aos poucos (SSE); WebSocket em eco. */
  function container(quem: string): Server {
    const sv = createServer((req, res) => {
      if (req.url?.endsWith("/fluxo")) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`data: ${quem}\n\n`);
        return;
      }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ quem, url: req.url, prefixo: req.headers["x-forwarded-prefix"] }));
    });
    sv.on("upgrade", (req: IncomingMessage, socket: Socket) => {
      abertos.add(socket);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nX-Quem: ${quem}\r\nX-Caminho: ${req.url}\r\n\r\n`);
      socket.on("data", (d) => socket.write(`eco:${d.toString()}`));
    });
    servidores.push(sv);
    return sv;
  }
  const ouvir = (sv: Server) => new Promise<number>((ok) => sv.listen(0, "127.0.0.1", () => ok((sv.address() as AddressInfo).port)));
  const ligados = (): ContainerDoApp[] => [
    { servico: "app", estado: "running", saude: "", codigoDeSaida: 0, porta: portaApp },
    { servico: "painel", estado: "running", saude: "", codigoDeSaida: 0, porta: portaPainel },
    { servico: "worker", estado: "running", saude: "", codigoDeSaida: 0, porta: null },
    { servico: "fila", estado: "running", saude: "", codigoDeSaida: 0, porta: null },
  ];

  const docker = {
    conferir: async () => ({ ok: true, versao: "29.9.1", mensagem: null, como: null }),
    subir: async (_p: string, _a: string, env: Record<string, string>) => {
      envs.push(env);
      containers = ligados();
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

  beforeAll(async () => {
    raiz = mkdtempSync(join(tmpdir(), "lifeos-teste-rotas-"));
    mkdirSync(join(raiz, "apps", SLUG, "servidor"), { recursive: true });
    writeFileSync(join(raiz, "apps", SLUG, "lifeos-app.json"), JSON.stringify(CONTRATO));
    portaApp = await ouvir(container("app"));
    portaPainel = await ouvir(container("painel"));
    const config = lerConfig({
      LIFEOS_PORTA: "9700",
      LIFEOS_PORTA_ARTEFATOS: "9701",
      LIFEOS_CONFIG: join(raiz, "config"),
      LIFEOS_DADOS: join(raiz, "dados"),
      LIFEOS_COFRE: join(raiz, "cofre"),
      LIFEOS_APPS_PASTA: join(raiz, "apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9702-9709",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
    });
    s = criarServicoAppsPlugin({ config, eventos: criarBarramento() } as unknown as Contexto, { docker, intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 });
    const o: OpcoesDoPortao = { hostLocal: "", fonte: () => s.portao };
    portao = createServer((req, res) => void tratarNoPortao(req, res, o));
    portao.on("upgrade", (req, socket, cabeca) => void upgradeNoPortao(req, socket, cabeca, o));
    host = `127.0.0.1:${await ouvir(portao)}`;
    o.hostLocal = host;
  });

  afterAll(async () => {
    s?.fechar();
    for (const x of abertos) x.destroy();
    portao?.closeAllConnections();
    await Promise.all([portao, ...servidores].map((x) => new Promise<void>((ok) => (x ? x.close(() => ok()) : ok()))));
    rmSync(raiz, { recursive: true, force: true });
  });

  const pedir = async (caminho: string) => {
    const r = await fetch(`http://${host}${caminho}`, { redirect: "manual" });
    const texto = await r.text();
    let corpo: any = texto;
    try {
      corpo = JSON.parse(texto);
    } catch {
      /* uma página */
    }
    return { status: r.status, corpo, onde: r.headers.get("location") };
  };

  it("ligar escolhe na faixa uma porta para o principal e outra para o serviço com rota", async () => {
    await s.ligar(SLUG, { esperar: true });
    const env = envs.at(-1)!;
    const principal = Number(env.LIFEOS_PORTA);
    const painel = Number(env.LIFEOS_PORTA_PAINEL);
    expect(principal).toBeGreaterThanOrEqual(9702);
    expect(painel).toBeGreaterThanOrEqual(9702);
    expect(painel).toBeLessThanOrEqual(9709);
    expect(painel).not.toBe(principal);
    expect(env.LIFEOS_PORTA_WORKER).toBeUndefined();
    expect(env.LIFEOS_PORTA_FILA).toBeUndefined();
  });

  it("religar mantém as portas que os containers já publicaram", async () => {
    await s.ligar(SLUG, { esperar: true });
    const env = envs.at(-1)!;
    expect(Number(env.LIFEOS_PORTA)).toBe(portaApp);
    expect(Number(env.LIFEOS_PORTA_PAINEL)).toBe(portaPainel);
  });

  it("cada rota vai ao serviço certo, com o prefixo repassado", async () => {
    const tela = await pedir(`/apps/${SLUG}/`);
    expect(tela.corpo).toMatchObject({ quem: "app", url: `/apps/${SLUG}/`, prefixo: `/apps/${SLUG}` });
    const api = await pedir(`/apps/${SLUG}/api/oi?x=1`);
    expect(api.corpo).toMatchObject({ quem: "app", url: `/apps/${SLUG}/api/oi?x=1` });
    const painel = await pedir(`/apps/${SLUG}/painel/coisa?y=2`);
    expect(painel.corpo).toMatchObject({ quem: "painel", url: `/apps/${SLUG}/painel/coisa?y=2`, prefixo: `/apps/${SLUG}/painel` });
    // sem a barra do fim: vai para o endereço com a barra
    const semBarra = await pedir(`/apps/${SLUG}/painel?z=3`);
    expect(semBarra.status).toBe(308);
    expect(semBarra.onde).toBe(`/apps/${SLUG}/painel/?z=3`);
    // um caminho que não é nome de serviço continua na tela
    expect((await pedir(`/apps/${SLUG}/outra/coisa`)).corpo).toMatchObject({ quem: "app" });
  });

  it("o nome de um serviço sem rota (fila, worker) dá 404", async () => {
    for (const nome of ["fila", "worker"]) {
      const r = await pedir(`/apps/${SLUG}/${nome}/`);
      expect(r.status, nome).toBe(404);
      expect(String(r.corpo)).toContain("Nenhum app neste endereço");
    }
  });

  it("streaming e WebSocket chegam ao serviço com rota", async () => {
    const primeiro = await new Promise<string>((ok, falha) => {
      const req = request({ host: "127.0.0.1", port: Number(host.split(":")[1]), path: `/apps/${SLUG}/painel/fluxo`, headers: { host } }, (res) => {
        res.once("data", (c: Buffer) => {
          ok(c.toString());
          req.destroy();
        });
      });
      req.on("error", falha);
      req.end();
    });
    expect(primeiro).toBe("data: painel\n\n");

    const ws = await new Promise<{ cabeca: string; eco: string }>((ok, falha) => {
      const so = connect({ host: "127.0.0.1", port: Number(host.split(":")[1]) }, () => {
        so.write(`GET /apps/${SLUG}/painel/ws HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`);
      });
      let tudo = "";
      so.on("data", (d) => {
        tudo += d.toString();
        if (tudo.includes("\r\n\r\n") && !tudo.includes("eco:")) so.write("oi");
        if (tudo.includes("eco:oi")) {
          so.destroy();
          const [cabeca, eco] = tudo.split("\r\n\r\n");
          ok({ cabeca: cabeca!, eco: eco! });
        }
      });
      so.on("error", falha);
    });
    expect(ws.cabeca).toContain("101 Switching Protocols");
    expect(ws.cabeca).toContain("X-Quem: painel");
    expect(ws.cabeca).toContain(`X-Caminho: /apps/${SLUG}/painel/ws`);
    expect(ws.eco).toBe("eco:oi");
  });

  it("o serviço com rota parado dá 503, e o resto do app segue", async () => {
    containers = ligados().map((c) => (c.servico === "painel" ? { ...c, estado: "exited", codigoDeSaida: 0, porta: null } : c));
    // o estado em cache (ligado vale 30 s) é refeito pela conferência
    await s.obter(SLUG);
    const r = await pedir(`/apps/${SLUG}/painel/`);
    expect(r.status).toBe(503);
    expect((await pedir(`/apps/${SLUG}/`)).corpo).toMatchObject({ quem: "app" });
    containers = ligados();
    await s.obter(SLUG);
  });
});
