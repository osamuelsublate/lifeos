import { createServer, request, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { subirOrigemIsolada } from "../../ponte/src/artefatos/origem.ts";
import { partesDoCaminho, type FonteDoPortao, type RotaDoPortao } from "../../ponte/src/apps/portao.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { pedirCru } from "./apps-projeto-ajuda.ts";

/**
 * O portão dos apps (docs/08-apps.md): o proxy reverso em `/apps/<slug>/…` da origem isolada, com HTTP (fluxo, corpo
 * grande) e WebSocket, as páginas de app desconhecido e desligado, e o filtro do túnel único. Os serviços dos apps são
 * servidores de mentira em portas efêmeras (a fonte faz o papel dos apps plugin); o portão na 9411. Nunca chama o modelo.
 */

const PORTA_DO_PORTAO = 9411;
const PORTAO = `http://127.0.0.1:${PORTA_DO_PORTAO}`;
const TUNEL = "abc.ngrok-free.app";

let web: Server;
let api: Server;
let portaWeb = 0;
let portaApi = 0;
let portaMorta = 0;
const fechar: Array<() => Promise<void>> = [];
const abertos = new Set<Socket>();

/** Um processo de mentira: responde quem é, o caminho e os cabeçalhos; `/grande` conta o corpo; `/fluxo` manda aos poucos; WebSocket em eco. */
function processo(nome: string): Server {
  const s = createServer((req, res) => {
    if (req.url?.endsWith("/grande")) {
      let n = 0;
      req.on("data", (c: Buffer) => (n += c.length));
      req.on("end", () => res.end(JSON.stringify({ nome, bytes: n })));
      return;
    }
    if (req.url?.endsWith("/fluxo")) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: primeiro\n\n");
      return; // fica aberto, como um SSE
    }
    res.setHeader("content-type", "application/json");
    res.setHeader("set-cookie", ["a=1; Path=/apps/demo/", "b=2; Path=/apps/demo/"]);
    res.end(JSON.stringify({ nome, url: req.url, host: req.headers.host, prefixo: req.headers["x-forwarded-prefix"], encaminhado: req.headers["x-forwarded-host"] }));
  });
  s.on("upgrade", (req: IncomingMessage, socket: Socket) => {
    abertos.add(socket);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nX-Nome: ${nome}\r\nX-Caminho: ${req.url}\r\n\r\n`);
    socket.on("data", (d) => socket.write(`eco:${d.toString()}`));
  });
  return s;
}

const ouvir = (s: Server) => new Promise<number>((ok) => s.listen(0, "127.0.0.1", () => ok((s.address() as AddressInfo).port)));

/** A fonte de mentira: o app `demo` (web principal, o serviço api com rota e pública), `parado` desligado, `quebrado` ligado sem ninguém na porta. */
const internet = { ligado: false };
const fonte: FonteDoPortao = {
  async rota(slug, segmento): Promise<RotaDoPortao> {
    const procs: Record<string, Array<{ nome: string; principal: boolean; porta: number | null; estado: "ligado" | "desligado" }>> = {
      demo: [
        { nome: "web", principal: true, porta: portaWeb, estado: "ligado" },
        { nome: "api", principal: false, porta: portaApi, estado: "ligado" },
      ],
      parado: [{ nome: "web", principal: true, porta: null, estado: "desligado" }],
      quebrado: [{ nome: "web", principal: true, porta: portaMorta, estado: "ligado" }],
    };
    const lista = procs[slug];
    if (!lista) return { tipo: "nenhum" };
    const pelo = lista.find((x) => x.nome === segmento && !x.principal);
    const alvo = pelo ?? lista.find((x) => x.principal)!;
    return {
      tipo: "container",
      nome: slug === "parado" ? "Parado" : slug,
      app: slug,
      porta: alvo.porta,
      estado: alvo.estado,
      base: alvo.principal ? `/apps/${slug}/` : `/apps/${slug}/${alvo.nome}/`,
      peloNome: !!pelo,
      naInternet: internet.ligado && slug === "demo" && alvo.nome === "api",
      erro: null,
    };
  },
  hostDoTunel: () => (internet.ligado ? TUNEL : null),
};

/** Um upgrade (WebSocket) cru: devolve o status, os cabeçalhos e o socket (ou o status da recusa). */
function upgrade(caminho: string, cab: Record<string, string> = {}): Promise<{ status: number; cab: Record<string, unknown>; socket: Socket | null }> {
  return new Promise((ok, falha) => {
    const r = request({ host: "127.0.0.1", port: PORTA_DO_PORTAO, path: caminho, headers: { connection: "Upgrade", upgrade: "websocket", host: `127.0.0.1:${PORTA_DO_PORTAO}`, ...cab } });
    r.on("upgrade", (res, socket) => ok({ status: res.statusCode ?? 0, cab: res.headers, socket }));
    r.on("response", (res) => {
      res.resume();
      ok({ status: res.statusCode ?? 0, cab: res.headers, socket: null });
    });
    r.on("error", falha);
    r.end();
  });
}

beforeAll(async () => {
  web = processo("web");
  api = processo("api");
  portaWeb = await ouvir(web);
  portaApi = await ouvir(api);
  const morto = createServer();
  portaMorta = await ouvir(morto);
  await new Promise((r) => morto.close(r));
  const ctx = {
    config: { porta: 9410, portaArtefatos: PORTA_DO_PORTAO, pastaDoCofre: "/nao/existe" },
    servicos: new Map<string, unknown>([["apps-plugin", { portao: fonte }]]),
    aoFechar: [] as Array<() => Promise<void>>,
  } as unknown as Contexto;
  await subirOrigemIsolada(ctx);
  fechar.push(...ctx.aoFechar);
});

afterAll(async () => {
  for (const f of fechar) await f();
  for (const s of abertos) s.destroy();
  web.closeAllConnections();
  api.closeAllConnections();
  await Promise.all([new Promise((r) => web.close(r)), new Promise((r) => api.close(r))]);
});

describe("o portão dos apps: o caminho", () => {
  it("separa slug, segmento, resto e consulta sem decodificar", () => {
    expect(partesDoCaminho("/apps/demo/api/x/y?z=1")).toEqual({ slug: "demo", segmento: "api", resto: "/x/y", consulta: "?z=1", barra: true });
    expect(partesDoCaminho("/apps/demo")).toEqual({ slug: "demo", segmento: null, resto: "", consulta: "", barra: false });
    expect(partesDoCaminho("/apps/demo/")).toEqual({ slug: "demo", segmento: "", resto: "", consulta: "", barra: true });
    expect(partesDoCaminho("/apps/")).toMatchObject({ slug: null });
  });
});

describe("o portão dos apps: HTTP", () => {
  it("o principal em /apps/<slug>/ e cada serviço com rota em /apps/<slug>/<nome>/, com o prefixo repassado", async () => {
    const r = await pedirCru(`${PORTAO}/apps/demo/pagina?x=1`, { host: `127.0.0.1:${PORTA_DO_PORTAO}` });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.corpo)).toEqual({ nome: "web", url: "/apps/demo/pagina?x=1", host: `127.0.0.1:${portaWeb}`, prefixo: "/apps/demo", encaminhado: `127.0.0.1:${PORTA_DO_PORTAO}` });
    // cabeçalhos repetidos passam inteiros
    expect(r.cab["set-cookie"]).toEqual(["a=1; Path=/apps/demo/", "b=2; Path=/apps/demo/"]);
    const a = JSON.parse((await pedirCru(`${PORTAO}/apps/demo/api/v1/itens`, { host: `127.0.0.1:${PORTA_DO_PORTAO}` })).corpo);
    expect(a).toMatchObject({ nome: "api", url: "/apps/demo/api/v1/itens", prefixo: "/apps/demo/api" });
    // um segmento que não é serviço com rota vai para o principal, com o caminho inteiro
    expect(JSON.parse((await pedirCru(`${PORTAO}/apps/demo/web/z`, { host: `127.0.0.1:${PORTA_DO_PORTAO}` })).corpo)).toMatchObject({ nome: "web", url: "/apps/demo/web/z" });
  });

  it("sem a barra do fim, redireciona (os caminhos relativos do app dependem dela)", async () => {
    const r = await pedirCru(`${PORTAO}/apps/demo?t=1`, { host: `127.0.0.1:${PORTA_DO_PORTAO}` });
    expect(r.status).toBe(308);
    expect(r.cab.location).toBe("/apps/demo/?t=1");
    const a = await pedirCru(`${PORTAO}/apps/demo/api`, { host: `127.0.0.1:${PORTA_DO_PORTAO}` });
    expect(a.status).toBe(308);
    expect(a.cab.location).toBe("/apps/demo/api/");
  });

  it("corpo grande (upload) e resposta em fluxo passam sem esperar o fim", async () => {
    const corpo = Buffer.alloc(30 * 1024 * 1024, 7);
    const g = await pedirCru(`${PORTAO}/apps/demo/api/grande`, { host: `127.0.0.1:${PORTA_DO_PORTAO}`, "content-type": "application/octet-stream" }, { metodo: "POST", corpo });
    expect(JSON.parse(g.corpo)).toEqual({ nome: "api", bytes: corpo.length });
    // o SSE nunca acaba: o primeiro pedaço tem de chegar assim mesmo
    const primeiro = await new Promise<string>((ok, falha) => {
      const r = request({ host: "127.0.0.1", port: PORTA_DO_PORTAO, path: "/apps/demo/fluxo", headers: { host: `127.0.0.1:${PORTA_DO_PORTAO}` } }, (res) => {
        res.once("data", (c: Buffer) => {
          ok(c.toString());
          r.destroy();
        });
      });
      r.on("error", (e) => (String(e).includes("socket hang up") ? null : falha(e)));
      r.end();
      setTimeout(() => falha(new Error("o fluxo não chegou")), 3000).unref();
    });
    expect(primeiro).toBe("data: primeiro\n\n");
  });

  it("app desconhecido → 404; desligado → 503 com o que fazer; ligado sem resposta → 502", async () => {
    const h = { host: `127.0.0.1:${PORTA_DO_PORTAO}` };
    const n = await pedirCru(`${PORTAO}/apps/sumiu/`, h);
    expect(n.status).toBe(404);
    expect(n.corpo).toContain("Nenhum app neste endereço.");
    expect((await pedirCru(`${PORTAO}/apps/Nao_Vale/`, h)).status).toBe(404);
    const d = await pedirCru(`${PORTAO}/apps/parado/`, h);
    expect(d.status).toBe(503);
    expect(d.corpo).toContain("Parado está desligado");
    expect(d.corpo).toContain("Ligue em Apps");
    expect(d.cab["content-type"]).toMatch(/text\/html/);
    const q = await pedirCru(`${PORTAO}/apps/quebrado/`, h);
    expect(q.status).toBe(502);
    expect(q.corpo).toContain("não respondeu");
  });

  it("os artefatos continuam fora do portão: outro Host, ou um proxy na frente, dá 421", async () => {
    expect((await pedirCru(`${PORTAO}/v/x/1`, { host: "malvado.example" })).status).toBe(421);
    expect((await pedirCru(`${PORTAO}/v/x/1`, { host: `127.0.0.1:${PORTA_DO_PORTAO}`, "x-forwarded-for": "203.0.113.9" })).status).toBe(421);
  });
});

describe("o portão dos apps: WebSocket", () => {
  it("o upgrade vai para o serviço certo, com o prefixo, e os bytes passam nos dois sentidos", async () => {
    const r = await upgrade("/apps/demo/api/ws");
    expect(r.status).toBe(101);
    expect(r.cab["x-nome"]).toBe("api");
    expect(r.cab["x-caminho"]).toBe("/apps/demo/api/ws");
    const eco = await new Promise<string>((ok) => {
      r.socket!.once("data", (d: Buffer) => ok(d.toString()));
      r.socket!.write("oi");
    });
    expect(eco).toBe("eco:oi");
    r.socket!.destroy();
    // o HMR do Vite: o principal, na base do app
    const h = await upgrade("/apps/demo/");
    expect(h.cab["x-nome"]).toBe("web");
    h.socket!.destroy();
  });

  it("app desconhecido ou desligado: recusa sem abrir", async () => {
    expect((await upgrade("/apps/sumiu/")).status).toBe(404);
    expect((await upgrade("/apps/parado/")).status).toBe(503);
    expect((await upgrade("/v/x/1")).status).toBe(404);
  });
});

describe("o portão dos apps: o túnel único", () => {
  const daInternet = (caminho: string) => pedirCru(`${PORTAO}${caminho}`, { host: TUNEL, "x-forwarded-for": "203.0.113.9", "x-forwarded-proto": "https" });

  it("com o túnel desligado, nada entra pelo Host público", async () => {
    internet.ligado = false;
    expect((await daInternet("/apps/demo/api/gancho")).status).toBe(421);
  });

  it("com o túnel ligado, só a rota pública passa; o resto dá 404", async () => {
    internet.ligado = true;
    try {
      const ok = await daInternet("/apps/demo/api/gancho");
      expect(ok.status).toBe(200);
      expect(JSON.parse(ok.corpo)).toMatchObject({ nome: "api", url: "/apps/demo/api/gancho", encaminhado: TUNEL });
      expect((await daInternet("/apps/demo/")).status).toBe(404);
      expect((await daInternet("/apps/demo/web/x")).status).toBe(404);
      expect((await daInternet("/apps/parado/")).status).toBe(404);
      expect((await daInternet("/v/x/1")).status).toBe(421);
      // um Host qualquer (DNS rebinding) não vale como o do túnel
      expect((await pedirCru(`${PORTAO}/apps/demo/api/gancho`, { host: "malvado.example" })).status).toBe(421);
      // o WebSocket segue a mesma regra
      expect((await upgrade("/apps/demo/", { host: TUNEL, "x-forwarded-for": "203.0.113.9" })).status).toBe(404);
      const w = await upgrade("/apps/demo/api/ws", { host: TUNEL, "x-forwarded-for": "203.0.113.9" });
      expect(w.status).toBe(101);
      w.socket!.destroy();
    } finally {
      internet.ligado = false;
    }
  });
});
