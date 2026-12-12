import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarApiDosApps, redesDoDocker } from "../../ponte/src/apps/api-dos-apps.ts";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import { appDoIp, chaveDoApp, envDaApi, naSubrede } from "../../ponte/src/apps/permissoes-app.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * As permissões dos apps e a API do LifeOS para os apps (onda 5.3; `apps/permissoes-app.ts`, `apps/api-dos-apps.ts`,
 * `api/apps-permissoes.ts`). A API é o servidor à parte, por `inject` com o IP de origem simulado (`remoteAddress`) e
 * as redes dos apps simuladas; a ponte também só por `inject`. Motor simulado (tique 0). Nunca o Docker da máquina.
 */

const PORTA = 9530;
const TOKEN = "d".repeat(64);
const REDES = [
  { slug: "alfa", subredes: ["172.30.0.0/16"], gateways: ["172.30.0.1"] },
  { slug: "beta", subredes: ["172.31.0.0/16"], gateways: ["172.31.0.1"] },
];
const DE_ALFA = "172.30.0.2";
const DE_BETA = "172.31.0.5";
let raiz: string;
let p: Awaited<ReturnType<typeof criarServidor>>;
let api: FastifyInstance;
let chaveAlfa: string;
let chaveBeta: string;
const tiqueAntes = process.env.LIFEOS_TIQUE_MS;

function contrato(slug: string, nome: string, permissoes: string[]) {
  mkdirSync(join(raiz, "apps", slug, "infra"), { recursive: true });
  writeFileSync(join(raiz, "apps", slug, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug, nome, permissoes }));
  writeFileSync(join(raiz, "apps", slug, "infra", "compose.yaml"), "services: {}\n");
}

async function naApi(metodo: "GET" | "POST", url: string, o: { ip?: string; chave?: string | null; corpo?: unknown } = {}) {
  const r = await api.inject({
    method: metodo,
    url,
    remoteAddress: o.ip ?? DE_ALFA,
    headers: o.chave === null ? {} : { authorization: `Bearer ${o.chave ?? chaveAlfa}` },
    ...(o.corpo === undefined ? {} : { payload: o.corpo as object }),
  });
  return { status: r.statusCode, corpo: r.json() as any };
}

async function naPonte(metodo: "GET" | "PUT", url: string, corpo?: unknown) {
  const r = await p.app.inject({ method: metodo, url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN }, ...(corpo === undefined ? {} : { payload: corpo as object }) });
  return { status: r.statusCode, corpo: r.json() as any };
}
const conceder = (slug: string, permissao: string, concedida = true) => naPonte("PUT", `/api/apps/${slug}/permissoes`, { permissao, concedida });

beforeAll(async () => {
  process.env.LIFEOS_TIQUE_MS = "0";
  raiz = mkdtempSync(join(tmpdir(), "lifeos-permissoes-"));
  mkdirSync(join(raiz, "cofre", "financas", "sub"), { recursive: true });
  mkdirSync(join(raiz, "cofre", "diario"), { recursive: true });
  writeFileSync(join(raiz, "cofre", "financas", "2026-12.md"), "# Dezembro\naluguel 2000\n");
  writeFileSync(join(raiz, "cofre", "financas", "sub", "metas.md"), "# Metas\n");
  writeFileSync(join(raiz, "cofre", "diario", "segredo.md"), "# Segredo\n");
  symlinkSync(join(raiz, "cofre", "diario", "segredo.md"), join(raiz, "cofre", "financas", "atalho.md"));
  contrato("alfa", "Alfa", ["avisos", "notas:financas", "claude", "agenda"]);
  contrato("beta", "Beta", ["avisos"]);
  const env: NodeJS.ProcessEnv = {
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_CONFIG: join(raiz, "config"),
    LIFEOS_DADOS: join(raiz, "dados"),
    LIFEOS_COFRE: join(raiz, "cofre"),
    LIFEOS_MOTOR: "simulado",
    LIFEOS_APPS_PASTA: join(raiz, "apps"),
    LIFEOS_APPS_PREFIXO: "lifeos-teste-",
    LIFEOS_APPS_API_PORTA: "9539",
  };
  p = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  await p.app.ready();
  chaveAlfa = chaveDoApp(p.ctx.config.pastaDeDados, "alfa");
  chaveBeta = chaveDoApp(p.ctx.config.pastaDeDados, "beta");
  api = criarApiDosApps(p.ctx, { redes: async () => REDES });
  await api.ready();
});

afterAll(async () => {
  await api?.close();
  await p?.app.close();
  rmSync(raiz, { recursive: true, force: true });
  if (tiqueAntes === undefined) delete process.env.LIFEOS_TIQUE_MS;
  else process.env.LIFEOS_TIQUE_MS = tiqueAntes;
});

describe("a rede do Docker", () => {
  it("naSubrede e appDoIp: o IP diz qual app pede; o gateway (o host) e o resto, nenhum", () => {
    expect(naSubrede("172.30.4.9", "172.30.0.0/16")).toBe(true);
    expect(naSubrede("172.31.0.2", "172.30.0.0/16")).toBe(false);
    expect(naSubrede("10.0.0.1", "lixo")).toBe(false);
    expect(appDoIp("172.30.0.2", REDES)).toBe("alfa");
    expect(appDoIp("172.31.0.9", REDES)).toBe("beta");
    expect(appDoIp("172.30.0.1", REDES)).toBeNull();
    expect(appDoIp("127.0.0.1", REDES)).toBeNull();
    expect(appDoIp(null, REDES)).toBeNull();
  });

  it("redesDoDocker lê só as redes <prefixo><slug>-rede, com sub-rede e gateway", async () => {
    const executar = vi.fn(async (args: string[]) => {
      if (args[1] === "ls") return { codigo: 0, erro: "", saida: "lifeos-teste-alfa-rede\nlifeos-teste-alfa_default\noutra-rede\n" };
      return { codigo: 0, erro: "", saida: JSON.stringify({ Name: "lifeos-teste-alfa-rede", IPAM: { Config: [{ Subnet: "172.30.0.0/16", Gateway: "172.30.0.1" }] } }) + "\n" };
    });
    expect(await redesDoDocker(executar, "lifeos-teste-")).toEqual([{ slug: "alfa", subredes: ["172.30.0.0/16"], gateways: ["172.30.0.1"] }]);
    expect(executar.mock.calls[1]![0]).toEqual(["network", "inspect", "lifeos-teste-alfa-rede", "--format", "{{json .}}"]);
  });

  it("fora da rede de um app, a API recusa (o host, a rede local, o gateway), mesmo com a chave certa", async () => {
    for (const ip of ["127.0.0.1", "192.168.0.10", "172.30.0.1", "::1"]) {
      const r = await naApi("GET", "/_lifeos/v1/", { ip });
      expect(r.status, ip).toBe(403);
      expect(r.corpo.erro.codigo).toBe("fora_da_rede");
    }
  });

  it("a 7730 não serve a API dos apps", async () => {
    const r = await p.app.inject({ method: "GET", url: "/_lifeos/v1/", headers: { host: `127.0.0.1:${PORTA}`, authorization: `Bearer ${chaveAlfa}` } });
    expect(r.statusCode).not.toBe(200);
    expect(r.body).not.toContain("permissoes");
  });
});

describe("a chave do app", () => {
  it("sem chave, ou com a chave de outro app: 401", async () => {
    expect((await naApi("GET", "/_lifeos/v1/", { chave: null })).status).toBe(401);
    const outra = await naApi("POST", "/_lifeos/v1/avisos", { chave: chaveBeta, corpo: { texto: "oi" } });
    expect(outra.status).toBe(401);
    expect(outra.corpo.erro.codigo).toBe("chave_invalida");
    // e ao contrário: a chave do alfa vinda da rede do beta
    expect((await naApi("GET", "/_lifeos/v1/", { ip: DE_BETA, chave: chaveAlfa })).status).toBe(401);
    expect((await naApi("GET", "/_lifeos/v1/", { chave: "a".repeat(64) })).status).toBe(401);
  });

  it("a chave e as concessões ficam na pasta de dados do app, fora das pastas montadas, com permissão 600", async () => {
    const arq = join(raiz, "dados", "apps", "alfa", "chave-da-api");
    expect(readFileSync(arq, "utf8").trim()).toBe(chaveAlfa);
    expect(statSync(arq).mode & 0o777).toBe(0o600);
    expect(chaveDoApp(p.ctx.config.pastaDeDados, "alfa")).toBe(chaveAlfa);
    expect(envDaApi(p.ctx.config, "alfa")).toEqual({ LIFEOS_API: "http://host.docker.internal:9539/_lifeos/v1/", LIFEOS_CHAVE_APP: chaveAlfa });
  });
});

describe("as permissões", () => {
  it("GET da tela: o que o app pediu, tudo como pedido; o app vê o mesmo", async () => {
    const r = await naPonte("GET", "/api/apps/alfa/permissoes");
    expect(r.status).toBe(200);
    expect(r.corpo.nome).toBe("Alfa");
    expect(r.corpo.permissoes.map((x: any) => [x.permissao, x.concedida])).toEqual([
      ["avisos", false],
      ["notas:financas", false],
      ["claude", false],
      ["agenda", false],
    ]);
    expect(r.corpo.permissoes[0].nome).toBe("Mandar avisos");
    const v = await naApi("GET", "/_lifeos/v1/");
    expect(v.status).toBe(200);
    expect(v.corpo).toMatchObject({ app: "alfa", nome: "Alfa" });
    expect(v.corpo.permissoes.every((x: any) => x.concedida === false)).toBe(true);
  });

  it("sem permissão: 403 com o motivo (não concedida, ou nem pedida)", async () => {
    const r = await naApi("POST", "/_lifeos/v1/avisos", { corpo: { texto: "oi" } });
    expect(r.status).toBe(403);
    expect(r.corpo.erro.codigo).toBe("sem_permissao");
    expect(r.corpo.erro.mensagem).toMatch(/ainda não concedeu/);
    const e = await naApi("GET", "/_lifeos/v1/email");
    expect(e.status).toBe(403);
    expect(e.corpo.erro.mensagem).toMatch(/não pediu a permissão "email"/);
    expect((await naApi("GET", "/_lifeos/v1/agenda")).status).toBe(403);
    expect((await naApi("GET", "/_lifeos/v1/notas")).status).toBe(403);
    expect((await naApi("POST", "/_lifeos/v1/claude", { corpo: { pedido: "oi" } })).status).toBe(403);
  });

  it("só dá para conceder o que o contrato pede", async () => {
    const r = await conceder("alfa", "email");
    expect(r.status).toBe(400);
    expect(r.corpo.erro.mensagem).toMatch(/não pediu/);
    expect((await conceder("nenhum", "avisos")).status).toBe(404);
  });

  it("avisos concedido gera a notificação no sino; tirado, volta o 403", async () => {
    const c = await conceder("alfa", "avisos");
    expect(c.status).toBe(200);
    expect(c.corpo.permissoes.find((x: any) => x.permissao === "avisos").concedida).toBe(true);
    const arq = join(raiz, "dados", "apps", "alfa", "permissoes.json");
    expect(JSON.parse(readFileSync(arq, "utf8")).concedidas).toEqual(["avisos"]);
    expect(statSync(arq).mode & 0o777).toBe(0o600);

    const r = await naApi("POST", "/_lifeos/v1/avisos", { corpo: { texto: "O backup <terminou>" } });
    expect(r.status).toBe(201);
    const sino = await p.app.inject({ method: "GET", url: "/api/notificacoes", headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN } });
    const n = (sino.json() as any[]).find((x) => x.id === r.corpo.aviso);
    expect(n).toMatchObject({ rota: "apps/alfa", tipo: "app:alfa", lida: false });
    expect(n.txt).toBe("<b>Alfa</b><br>O backup &lt;terminou&gt;");
    // a concessão de um app não vale para outro
    expect((await naApi("POST", "/_lifeos/v1/avisos", { ip: DE_BETA, chave: chaveBeta, corpo: { texto: "oi" } })).status).toBe(403);

    expect((await conceder("alfa", "avisos", false)).status).toBe(200);
    expect((await naApi("POST", "/_lifeos/v1/avisos", { corpo: { texto: "de novo" } })).status).toBe(403);
  });

  it("uma permissão tirada do contrato deixa de valer, mesmo concedida", async () => {
    await conceder("beta", "avisos");
    expect((await naApi("POST", "/_lifeos/v1/avisos", { ip: DE_BETA, chave: chaveBeta, corpo: { texto: "oi" } })).status).toBe(201);
    contrato("beta", "Beta", []);
    expect((await naApi("POST", "/_lifeos/v1/avisos", { ip: DE_BETA, chave: chaveBeta, corpo: { texto: "oi" } })).status).toBe(403);
    contrato("beta", "Beta", ["avisos"]);
  });

  it("o contrato só aceita as permissões conhecidas", () => {
    const base = { contrato: 1, slug: "x", nome: "X" };
    expect(validarContrato({ ...base, permissoes: ["avisos", "notas:financas/contas", "agenda", "email", "claude"] }).ok).toBe(true);
    for (const ruim of ["financeiro", "notas", "notas:/etc", "notas:../x", "email:enviar"]) expect(validarContrato({ ...base, permissoes: [ruim] }).ok, ruim).toBe(false);
  });
});

describe("as rotas", () => {
  it("notas: só as pastas concedidas, sem sair delas por link simbólico ou ..", async () => {
    await conceder("alfa", "notas:financas");
    const l = await naApi("GET", "/_lifeos/v1/notas");
    expect(l.status).toBe(200);
    expect(l.corpo.pastas).toEqual(["financas"]);
    expect(l.corpo.notas.map((n: any) => n.caminho)).toEqual(["financas/2026-12.md", "financas/sub/metas.md"]);
    expect((await naApi("GET", "/_lifeos/v1/notas?pasta=financas/sub")).corpo.notas).toHaveLength(1);
    expect((await naApi("GET", "/_lifeos/v1/notas?pasta=diario")).status).toBe(403);
    const n = await naApi("GET", "/_lifeos/v1/notas/ler?caminho=financas/2026-12.md");
    expect(n.corpo).toEqual({ caminho: "financas/2026-12.md", texto: "# Dezembro\naluguel 2000\n" });
    expect((await naApi("GET", "/_lifeos/v1/notas/ler?caminho=diario/segredo.md")).status).toBe(403);
    expect((await naApi("GET", "/_lifeos/v1/notas/ler?caminho=financas/../diario/segredo.md")).status).toBe(403);
    expect((await naApi("GET", "/_lifeos/v1/notas/ler?caminho=financas/atalho.md")).status).toBe(403);
  });

  it("agenda: lê, com permissão", async () => {
    await conceder("alfa", "agenda");
    const r = await naApi("GET", "/_lifeos/v1/agenda?de=2026-12-01&ate=2026-12-08");
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ de: "2026-12-01", ate: "2026-12-08" });
    expect(Array.isArray(r.corpo.eventos)).toBe(true);
    expect((await naApi("GET", "/_lifeos/v1/agenda?de=2026-12-09&ate=2026-12-01")).status).toBe(400);
  });

  it("claude: um pedido curto, que aparece em Atividade com a origem \"app Alfa\" (motor simulado)", async () => {
    await conceder("alfa", "claude");
    expect((await naApi("POST", "/_lifeos/v1/claude", { corpo: { pedido: "/pagar-contas" } })).status).toBe(400);
    const r = await naApi("POST", "/_lifeos/v1/claude", { corpo: { pedido: "Resuma: comprar pão e leite" } });
    expect(r.status).toBe(200);
    expect(r.corpo.estado).toBe("feito");
    const ex = await p.app.inject({ method: "GET", url: `/api/execucoes/${r.corpo.execucao}`, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN } });
    expect(ex.json()).toMatchObject({ gatilho: "app Alfa", origem: "rotina" });
    expect((await naApi("GET", `/_lifeos/v1/claude/${r.corpo.execucao}`)).corpo.estado).toBe("feito");
    // o pedido de um app não aparece para outro
    await conceder("beta", "avisos");
    expect((await naApi("GET", `/_lifeos/v1/claude/${r.corpo.execucao}`, { ip: DE_BETA, chave: chaveBeta })).status).toBe(403);
  });

  it("memoria/avisar chama memoriaApps.avisar(slug), sem permissão", async () => {
    const m = p.ctx.servicos.get("memoriaApps") as { avisar(s: string): void };
    const espia = vi.spyOn(m, "avisar");
    const r = await naApi("POST", "/_lifeos/v1/memoria/avisar", { corpo: {} });
    expect(r.status).toBe(202);
    expect(espia).toHaveBeenCalledWith("alfa");
    espia.mockRestore();
  });
});
