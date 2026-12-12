import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ServicoProjetos } from "../../ponte/src/apps/projetos.ts";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas } from "../../ponte/src/motor/claude/ferramentas.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { subirOrigemIsolada } from "../../ponte/src/artefatos/origem.ts";
import { comandoDoServidor, esperar, ngrokFalso, pedirCru, pegar, projetoDeTeste } from "./apps-projeto-ajuda.ts";

/**
 * Os apps de projeto pela ponte inteira (docs/apps-projeto.md): a API (`projeto` em `GET /api/apps`, ligar, desligar,
 * reiniciar, logs, túnel), o SSE `app-projeto`, as ferramentas (`app_registrar` com `projeto`, `app_projeto`,
 * `app_tunel`, `app_ver` com `tela: projeto`) e a migração do settings na subida. Processos nas portas 8850–8858; a
 * ponte só por `inject` (nunca escuta). Nunca chama o modelo.
 */

const PORTA = 7926;
/** O portão dos apps (a origem isolada, PORTA + 1): os testes abrem os apps por ele, como a tela. */
const PORTAO = `http://127.0.0.1:${PORTA + 1}`;
const TOKEN = "b".repeat(64);
let raiz: string;
let cofre: string;
let apps: string;
let ngrok: ReturnType<typeof ngrokFalso>;
let p: Awaited<ReturnType<typeof criarServidor>>;
const eventos: EventoGlobal[] = [];
const ngrokAntes = process.env.LIFEOS_NGROK;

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

function ferramentas(origem: "voce" | "rotina" = "voce", navegador?: () => Promise<unknown>) {
  const ex: ExecucaoEmCurso = {
    execucao: { id: "x1", titulo: "Novo app", fluxo: "/criar-app", origem, gatilho: origem, modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/criar-app", modelo: "sonnet", contexto: [], anexos: [], origem },
    colunas: { livre: [], aprovacao: [], nunca: [] },
  };
  const lista = criarFerramentas({
    ctx: { servicos: p.ctx.servicos, eventos: p.ctx.eventos },
    ex,
    raiz: cofre,
    emitir: () => {},
    licencas: new Licencas(),
    exec: vi.fn(),
    pastaDosApps: apps,
    portasDaPonte: [PORTA, PORTA + 1],
    ...(navegador ? { navegador } : {}),
  });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  return (nome: string, args: Record<string, unknown>) => f[nome]!.handler(args as never, {}) as Promise<{ content: Array<{ type: string; text?: string; data?: string }>; isError?: boolean }>;
}
const texto = (r: { content: Array<{ type: string; text?: string }> }) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("");

const manifesto = (projeto: Record<string, unknown> = {}) => ({
  nome: "Criativos",
  slug: "criativos",
  icone: "film",
  categoria: "Trabalho",
  descricao: "Baixa e corta vídeos.",
  projeto: {
    processos: [
      { nome: "web", comando: comandoDoServidor(), caminho: "/inicio" },
      { nome: "api", comando: comandoDoServidor() },
    ],
    widget: "/widget",
    tunel: { processo: "api" },
    ...projeto,
  },
});
const projetos = () => p.ctx.servicos.get("projetos") as ServicoProjetos;

beforeAll(async () => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-projeto-api-"));
  cofre = join(raiz, "cofre");
  apps = join(raiz, "apps");
  projetoDeTeste(join(apps, "criativos"));
  ngrok = ngrokFalso(join(raiz, "ngrok"));
  process.env.LIFEOS_NGROK = ngrok.bin;
  // um cofre de antes dos apps de projeto: o settings com Bash no deny e as chaves de bloqueio
  mkdirSync(join(cofre, ".claude"), { recursive: true });
  writeFileSync(
    join(cofre, ".claude/settings.json"),
    JSON.stringify({ permissions: { allow: ["Read(/**)"], deny: ["Bash", "Bash(rm *)", "Edit(/.git/**)"], blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: true } }, null, 2),
  );
  // um app de notas comum, para conferir o `projeto: null`
  mkdirSync(join(cofre, ".lifeos/apps/clima"), { recursive: true });
  writeFileSync(join(cofre, ".lifeos/apps/clima/app.yaml"), "nome: Clima\nslug: clima\nicone: sun\ncategoria: Casa\ndescricao: x\npasta: clima/\nskill: /clima\ntela: [{ bloco: texto, texto: oi }]\n");
  process.env.LIFEOS_GIT_ESPERA_MS = "60000";
  const env: NodeJS.ProcessEnv = {
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_CONFIG: join(raiz, "config"),
    LIFEOS_DADOS: join(raiz, "dados"),
    LIFEOS_COFRE: cofre,
    LIFEOS_MOTOR: "simulado",
    LIFEOS_APPS_PASTA: apps,
    LIFEOS_APPS_PORTAS: "8850-8858",
  };
  p = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  p.ctx.eventos.ouvir((e) => eventos.push(e));
  await p.app.ready();
  await subirOrigemIsolada(p.ctx);
});

afterAll(async () => {
  await p.app.close();
  if (ngrokAntes === undefined) delete process.env.LIFEOS_NGROK;
  else process.env.LIFEOS_NGROK = ngrokAntes;
  rmSync(raiz, { recursive: true, force: true });
});

describe("apps de projeto pela ponte", () => {
  it("na subida, o settings do cofre perde o Bash do deny e as chaves de bloqueio (o resto fica)", () => {
    const s = JSON.parse(readFileSync(join(cofre, ".claude/settings.json"), "utf8"));
    expect(s).toEqual({ permissions: { allow: ["Read(/**)"], deny: ["Bash(rm *)", "Edit(/.git/**)"] } });
  });

  it("app_registrar recusa a pasta que não existe e a que fica dentro do cofre", async () => {
    const chamar = ferramentas();
    const r1 = await chamar("app_registrar", { slug: "criativos", manifesto: manifesto({ pasta: join(apps, "nao-existe") }) });
    expect(r1.isError).toBe(true);
    expect(texto(r1)).toMatch(/não existe/);
    mkdirSync(join(cofre, "codigo"), { recursive: true });
    const r2 = await chamar("app_registrar", { slug: "criativos", manifesto: manifesto({ pasta: join(cofre, "codigo") }) });
    expect(texto(r2)).toMatch(/dentro do cofre/);
    const r3 = await chamar("app_registrar", { slug: "criativos", manifesto: manifesto({ processos: [{ nome: "web", comando: "x", porta: PORTA }], tunel: undefined }) });
    expect(texto(r3)).toMatch(/porta do próprio LifeOS/);
  });

  it("app_registrar com projeto (pasta padrão <LIFEOS_APPS_PASTA>/<slug>) liga os processos e conta como ficaram", async () => {
    const r = await ferramentas()("app_registrar", { slug: "criativos", manifesto: manifesto() });
    expect(r.isError).toBeFalsy();
    const t = texto(r);
    expect(t).toMatch(/App registrado: Criativos/);
    expect(t).toContain(`- web (principal): ligado, ${PORTAO}/apps/criativos/inicio (porta interna 885`);
    expect(t).toMatch(/- api: ligado/);
    expect(t).toMatch(/mcp__lifeos__app_ver/);
  });

  it("GET /api/apps e /api/apps/:slug trazem o projeto (ou null), com ngrok sempre presente", async () => {
    const { corpo } = await pedir("GET", "/api/apps");
    const clima = corpo.apps.find((a: any) => a.slug === "clima");
    expect(clima.projeto).toBeNull();
    const c = corpo.apps.find((a: any) => a.slug === "criativos");
    const web = c.projeto.processos.find((x: any) => x.nome === "web");
    expect(c.projeto).toMatchObject({
      pasta: join(apps, "criativos"),
      ligar_sozinho: true,
      url: `${PORTAO}/apps/criativos/inicio`,
      widget_url: `${PORTAO}/apps/criativos/widget`,
      tunel: { processo: "api", estado: "desligado", url: null, erro: null },
      ngrok: { instalado: true, autenticado: true },
    });
    expect(c.projeto.processos.find((x: any) => x.nome === "api").url).toBe(`${PORTAO}/apps/criativos/api/`);
    expect(web).toMatchObject({ principal: true, estado: "ligado", pid: expect.any(Number), desde: expect.any(String), erro: null });
    const um = await pedir("GET", "/api/apps/criativos");
    expect(um.status).toBe(200);
    expect(um.corpo.projeto.url).toBe(c.projeto.url);
    expect(um.corpo.manifesto.projeto.processos[0].comando).toBe(comandoDoServidor()); // o manifesto continua o do disco
    expect(um.corpo.blocos).toEqual([]);
    expect((await pedir("GET", "/api/apps/clima")).corpo.projeto).toBeNull();
    // o app no ar responde pelo portão, com o prefixo repassado e o LIFEOS_BASE de cada processo
    const pelaTela = (await pegar(c.projeto.url)).corpo;
    expect(pelaTela.env.PORTA_API).toBe(String(c.projeto.processos.find((x: any) => x.nome === "api").porta));
    expect(pelaTela).toMatchObject({ url: "/inicio", bruto: "/apps/criativos/inicio", host: `127.0.0.1:${web.porta}`, encaminhado: `127.0.0.1:${PORTA + 1}` });
    expect(pelaTela.env).toMatchObject({ LIFEOS_BASE: "/apps/criativos/", LIFEOS_BASE_API: "/apps/criativos/api/", LIFEOS_URL: `${PORTAO}/apps/criativos/` });
    expect((await pegar(`${PORTAO}/apps/criativos/api/x?y=1`)).corpo).toMatchObject({ url: "/x?y=1", bruto: "/apps/criativos/api/x?y=1" });
  });

  it("GET /api/apps/:slug?conferir=1 detecta o ngrok de novo na hora (o \"Conferir de novo\" depois de instalar)", async () => {
    try {
      // sem o ngrok: a detecção forçada guarda "não instalado"
      process.env.LIFEOS_NGROK = join(raiz, "ngrok", "nao-existe");
      expect((await pedir("GET", "/api/apps/criativos?conferir=1")).corpo.projeto.ngrok).toEqual({ instalado: false, autenticado: false });
      // a pessoa instala: sem conferir, vale o guardado (30 s); com conferir, a ponte vê na hora
      process.env.LIFEOS_NGROK = ngrok.bin;
      expect((await pedir("GET", "/api/apps/criativos")).corpo.projeto.ngrok).toEqual({ instalado: false, autenticado: false });
      expect((await pedir("GET", "/api/apps/criativos?conferir=1")).corpo.projeto.ngrok).toEqual({ instalado: true, autenticado: true });
      expect((await pedir("GET", "/api/apps/criativos")).corpo.projeto.ngrok).toEqual({ instalado: true, autenticado: true });
    } finally {
      process.env.LIFEOS_NGROK = ngrok.bin;
    }
  });

  it("desligar, ligar e reiniciar (um processo ou todos) devolvem o projeto; o SSE app-projeto avisa", async () => {
    const antes = eventos.length;
    const d = await pedir("POST", "/api/apps/criativos/projeto/desligar", { processo: "api" });
    expect(d.status).toBe(200);
    expect(d.corpo.processos.find((x: any) => x.nome === "api").estado).toBe("desligado");
    expect(d.corpo.processos.find((x: any) => x.nome === "web").estado).toBe("ligado");
    await esperar(() => eventos.slice(antes).some((e) => e.canal === "app-projeto" && (e.dado as any).slug === "criativos" && (e.dado as any).projeto.processos.some((x: any) => x.nome === "api" && x.estado === "desligado")));
    const todos = await pedir("POST", "/api/apps/criativos/projeto/desligar");
    expect(todos.corpo.processos.every((x: any) => x.estado === "desligado")).toBe(true);
    expect(todos.corpo.url).toBeNull();
    expect(todos.corpo.widget_url).toBeNull();
    const l = await pedir("POST", "/api/apps/criativos/projeto/ligar", {});
    expect(l.corpo.processos.every((x: any) => ["ligando", "ligado"].includes(x.estado))).toBe(true);
    await esperar(async () => (await pedir("GET", "/api/apps/criativos")).corpo.projeto.processos.every((x: any) => x.estado === "ligado"));
    const desde = (await pedir("GET", "/api/apps/criativos")).corpo.projeto.processos.find((x: any) => x.nome === "web").desde;
    const pid = (await pedir("GET", "/api/apps/criativos")).corpo.projeto.processos.find((x: any) => x.nome === "web").pid;
    const r = await pedir("POST", "/api/apps/criativos/projeto/reiniciar", { processo: "web" });
    expect(r.status).toBe(200);
    await esperar(async () => (await pedir("GET", "/api/apps/criativos")).corpo.projeto.processos.find((x: any) => x.nome === "web").estado === "ligado");
    const depois = (await pedir("GET", "/api/apps/criativos")).corpo.projeto.processos.find((x: any) => x.nome === "web");
    expect(depois.pid).not.toBe(pid);
    expect(depois.desde).not.toBe(desde);
  });

  it("os logs por processo, com o limite de linhas", async () => {
    const r = await pedir("GET", "/api/apps/criativos/projeto/logs?processo=web&linhas=500");
    expect(r.status).toBe(200);
    expect(r.corpo.linhas).toContainEqual({ t: expect.any(String), processo: "web", fluxo: "out", texto: expect.stringMatching(/^ouvindo na 885\d$/) });
    expect(r.corpo.linhas.every((l: any) => l.processo === "web")).toBe(true);
    expect((await pedir("GET", "/api/apps/criativos/projeto/logs?linhas=2")).corpo.linhas).toHaveLength(2);
  });

  it("os erros vêm no formato da ponte: processo que não existe, app sem projeto, app que não existe, corpo inválido", async () => {
    const r1 = await pedir("POST", "/api/apps/criativos/projeto/ligar", { processo: "nada" });
    expect(r1.status).toBe(400);
    expect(r1.corpo).toEqual({ erro: { codigo: "invalido", mensagem: expect.stringMatching(/não tem o processo nada/) } });
    const r2 = await pedir("POST", "/api/apps/clima/projeto/ligar", {});
    expect(r2.status).toBe(409);
    expect(r2.corpo.erro).toEqual({ codigo: "sem_projeto", mensagem: expect.stringMatching(/não é um app de projeto/) });
    expect((await pedir("POST", "/api/apps/sumiu/projeto/ligar", {})).status).toBe(404);
    expect((await pedir("POST", "/api/apps/criativos/projeto/tunel", { ligar: "sim" })).status).toBe(400);
    expect((await pedir("GET", "/api/apps/criativos/projeto/logs?linhas=0")).status).toBe(400);
  });

  it("o túnel único: liga o ngrok (o de mentira) para o portão inteiro, devolve a URL do app; só o processo do túnel passa; desliga", async () => {
    const r = await pedir("POST", "/api/apps/criativos/projeto/tunel", { ligar: true });
    expect(r.status).toBe(200);
    expect(r.corpo.tunel).toEqual({ processo: "api", dominio: null, estado: "ligado", url: "https://abc123.ngrok-free.app/apps/criativos/api/", erro: null });
    expect(JSON.parse(readFileSync(ngrok.args, "utf8"))).toEqual(["http", `127.0.0.1:${PORTA + 1}`, "--log", "stdout", "--log-format", "json"]);
    // pela internet (o Host do túnel, com o X-Forwarded-For do ngrok): o processo api passa, a tela e os artefatos não
    const daInternet = (caminho: string) => pedirCru(`${PORTAO}${caminho}`, { host: "abc123.ngrok-free.app", "x-forwarded-for": "203.0.113.9" });
    const ok = await daInternet("/apps/criativos/api/gancho");
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.corpo)).toMatchObject({ url: "/gancho", encaminhado: "abc123.ngrok-free.app" });
    expect((await daInternet("/apps/criativos/")).status).toBe(404);
    expect((await daInternet("/apps/clima/")).status).toBe(404);
    expect((await daInternet("/v/qualquer/1")).status).toBe(421);
    // outro Host qualquer (DNS rebinding) não entra nem no processo do túnel
    expect((await pedirCru(`${PORTAO}/apps/criativos/api/gancho`, { host: "malvado.example" })).status).toBe(421);
    const d = await pedir("POST", "/api/apps/criativos/projeto/tunel", { ligar: false });
    expect(d.corpo.tunel.estado).toBe("desligado");
    expect((await daInternet("/apps/criativos/api/gancho")).status).toBe(421);
    expect((await pedir("POST", "/api/apps/clima/projeto/tunel", { ligar: true })).status).toBe(409);
  });

  it("as ferramentas app_projeto e app_tunel", async () => {
    const chamar = ferramentas();
    expect(texto(await chamar("app_projeto", { slug: "criativos", acao: "estado" }))).toMatch(/- web \(principal\): ligado/);
    expect(texto(await chamar("app_projeto", { slug: "criativos", acao: "logs", processo: "api", linhas: 5 }))).toMatch(/api {3}ouvindo na/);
    expect(texto(await chamar("app_projeto", { slug: "criativos", acao: "desligar", processo: "api" }))).toMatch(/- api: desligado/);
    expect(texto(await chamar("app_projeto", { slug: "criativos", acao: "ligar", processo: "api" }))).toMatch(/- api: ligado/);
    const erro = await chamar("app_projeto", { slug: "clima", acao: "ligar" });
    expect(erro.isError).toBe(true);
    expect(texto(erro)).toMatch(/não é um app de projeto/);
    const t = await chamar("app_tunel", { slug: "criativos", ligar: true });
    expect(texto(t)).toContain("Túnel ligado: https://abc123.ngrok-free.app/apps/criativos/api/ → processo api");
    expect(texto(await chamar("app_tunel", { slug: "criativos", ligar: false }))).toMatch(/desligado/);
  });

  it("app_ver com tela: projeto abre o processo principal no ar (1280 px) e conta os erros do console", async () => {
    const visitas: string[] = [];
    const pagina = {
      on: (ev: string, f: (x: any) => void) => {
        if (ev === "console") f({ type: () => "error", text: () => "Uncaught TypeError: x" });
      },
      goto: async (url: string) => {
        visitas.push(url);
        return { status: () => 200 };
      },
      waitForTimeout: async () => {},
      evaluate: async () => 900,
      setViewportSize: vi.fn(async () => {}),
      screenshot: async () => Buffer.from("png"),
    };
    const novaPagina = vi.fn(async () => pagina);
    const chamar = ferramentas("voce", async () => ({ chromium: { launch: async () => ({ newPage: novaPagina, close: async () => {} }) } }));
    const r = await chamar("app_ver", { slug: "criativos", tela: "projeto" });
    expect(visitas).toEqual([`${PORTAO}/apps/criativos/inicio`]);
    expect(novaPagina).toHaveBeenCalledWith({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    expect(r.content[0]).toMatchObject({ type: "image", data: Buffer.from("png").toString("base64") });
    expect(texto(r)).toMatch(/Erros \(1\):\n- console: Uncaught TypeError: x/);
    await chamar("app_ver", { slug: "criativos", tela: "projeto", caminho: "/widget" });
    expect(visitas[1]).toBe(`${PORTAO}/apps/criativos/widget`);
    // desligado: diz como ligar, sem abrir navegador
    await pedir("POST", "/api/apps/criativos/projeto/desligar", { processo: "web" });
    novaPagina.mockClear();
    const d = await chamar("app_ver", { slug: "criativos", tela: "projeto" });
    expect(d.isError).toBe(true);
    expect(texto(d)).toMatch(/não está ligado .*mcp__lifeos__app_projeto/);
    expect(novaPagina).not.toHaveBeenCalled();
    expect(texto(await chamar("app_ver", { slug: "clima", tela: "projeto" }))).toMatch(/não é um app de projeto/);
  });

  it("registrar de novo reinicia o processo que mudou; excluir o app desliga tudo", async () => {
    await pedir("POST", "/api/apps/criativos/projeto/ligar", {});
    await esperar(async () => (await projetos().estado("criativos"))!.processos.every((x) => x.estado === "ligado"));
    const pidWeb = (await projetos().estado("criativos"))!.processos.find((x) => x.nome === "web")!.pid;
    const pidApi = (await projetos().estado("criativos"))!.processos.find((x) => x.nome === "api")!.pid;
    const m = manifesto();
    (m.projeto.processos[1] as Record<string, unknown>).comando = comandoDoServidor("VERSAO=2 ");
    const r = await ferramentas()("app_registrar", { slug: "criativos", manifesto: m });
    expect(texto(r)).toMatch(/Reiniciados \(mudaram\): api/);
    const e = (await projetos().estado("criativos"))!;
    expect(e.processos.find((x) => x.nome === "web")!.pid).toBe(pidWeb);
    expect(e.processos.find((x) => x.nome === "api")!.pid).not.toBe(pidApi);
    const del = await pedir("DELETE", "/api/apps/criativos");
    expect(del.status).toBe(200);
    expect(() => process.kill(pidWeb!, 0)).toThrow();
    expect(projetos().supervisor.conhece("criativos")).toBe(false);
  });

  it("na subida, liga só os apps com ligar_sozinho (o túnel nunca)", async () => {
    const { stringify } = await import("yaml");
    for (const [slug, ligar] of [["auto", true], ["manual", false]] as const) {
      projetoDeTeste(join(apps, slug));
      mkdirSync(join(cofre, ".lifeos/apps", slug), { recursive: true });
      const m = { ...manifesto({ ligar_sozinho: ligar }), slug, nome: slug };
      writeFileSync(join(cofre, ".lifeos/apps", slug, "app.yaml"), stringify(m));
    }
    expect(await projetos().subir()).toEqual(["auto"]);
    await esperar(async () => (await projetos().estado("auto"))!.processos.every((x) => x.estado === "ligado"));
    expect((await projetos().estado("auto"))!.tunel!.estado).toBe("desligado");
    expect((await projetos().estado("manual"))!.processos.every((x) => x.estado === "desligado")).toBe(true);
    await projetos().fechar();
    expect((await projetos().estado("auto"))!.processos.every((x) => x.estado === "desligado")).toBe(true);
  });

  it("GET não liga nem configura nada; um manifesto mexido por fora que não vale é recusado ao ligar e na subida (revisão)", async () => {
    const { stringify } = await import("yaml");
    projetoDeTeste(join(apps, "visto"));
    mkdirSync(join(cofre, ".lifeos/apps/visto"), { recursive: true });
    writeFileSync(join(cofre, ".lifeos/apps/visto/app.yaml"), stringify({ ...manifesto({ processos: [{ nome: "web", comando: comandoDoServidor(), porta: 9123 }], tunel: undefined }), slug: "visto", nome: "Visto" }));
    const lista = await pedir("GET", "/api/apps");
    const visto = lista.corpo.apps.find((a: any) => a.slug === "visto");
    expect(visto.projeto.processos).toEqual([expect.objectContaining({ nome: "web", porta: 9123, estado: "desligado", pid: null })]);
    expect((await pedir("GET", "/api/apps/visto")).corpo.projeto.url).toBeNull();
    expect(projetos().supervisor.conhece("visto")).toBe(false);

    // a CSP do LifeOS: só a origem do portão (e dos artefatos), sem lista de portas, nem a fixa do manifesto
    const r = await p.app.inject({ method: "GET", url: "/", headers: { host: `127.0.0.1:${PORTA}` } });
    const fontes = /(?:^|; )frame-src ([^;]*)/.exec(String(r.headers["content-security-policy"]))![1]!.split(" ");
    expect(fontes).toEqual([PORTAO]);
    // desligado, pelo portão: a página que diz como ligar
    const desligado = await fetch(`${PORTAO}/apps/visto/`);
    expect(desligado.status).toBe(503);
    expect(await desligado.text()).toContain("Visto está desligado");

    // mexido por fora: a pasta foi para dentro do cofre
    mkdirSync(join(cofre, "codigo-dentro"), { recursive: true });
    writeFileSync(join(cofre, ".lifeos/apps/visto/app.yaml"), stringify({ ...manifesto({ pasta: join(cofre, "codigo-dentro"), tunel: undefined }), slug: "visto", nome: "Visto" }));
    const l = await pedir("POST", "/api/apps/visto/projeto/ligar", {});
    expect(l.status).toBe(409);
    expect(l.corpo.erro).toEqual({ codigo: "projeto_invalido", mensagem: expect.stringMatching(/dentro do cofre/) });
    expect(await projetos().subir()).not.toContain("visto");
    expect(projetos().supervisor.conhece("visto")).toBe(false);
  });
});
