import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { subirOrigemIsolada } from "../../ponte/src/artefatos/origem.ts";
import type { ExecucaoEmCurso } from "../../ponte/src/contrato/execucao.ts";
import { colunaDe, decidir } from "../../ponte/src/contrato/aprovacao.ts";
import { hoje as hojeNoFuso } from "../../ponte/src/dominio/tempo.ts";
import { Licencas } from "../../ponte/src/motor/claude/aprovador.ts";
import { criarFerramentas, FERRAMENTAS_DO_LIFEOS } from "../../ponte/src/motor/claude/ferramentas.ts";
import { motivoForaDaListaBranca } from "../../ponte/src/motor/claude/lista-branca.ts";
import { lerYaml } from "../../ponte/src/motor/claude/manifesto.ts";
import { escrever, ponteDeArtefatos } from "./artefatos-ajuda.ts";

/**
 * A tela desenhada de um app (docs/apps-vista.md): `app_registrar` com `vista_html`/`widget_html`, as rotas
 * `/app/<slug>/vista|widget` da origem isolada (CSP sem CDN, kit e dados injetados, só as notas da pasta do app) e a
 * revisão por print (`app_ver`). Portas 7940–7949. Nunca chama o modelo.
 */

const PORTA = 7940;
const ORIGEM = `127.0.0.1:${PORTA + 1}`;
let p: Awaited<ReturnType<typeof ponteDeArtefatos>>;
let front: string;

const CSP_DO_CONTRATO =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; " +
  `frame-ancestors http://127.0.0.1:${PORTA}; sandbox allow-scripts`;

const VISTA = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Clima</title><script>window.doApp=1</script></head>
<body><h1>Clima</h1><ul id="l"></ul><script>lifeos.notas().then(function(ns){document.getElementById('l').innerHTML=ns.map(function(n){return '<li>'+n.caminho+'</li>'}).join('');});console.error('erro-de-proposito');</script></body></html>`;
const WIDGET = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fd0"><b>22°</b></body></html>`;

const manifesto = (extra: Record<string, unknown> = {}) => ({
  nome: "Clima",
  slug: "clima",
  icone: "sun",
  categoria: "Casa",
  descricao: "A previsão do dia.",
  pasta: "clima/",
  skill: "/clima",
  skills: ["/clima-semana"],
  widget: { largura: 2, altura: 2 },
  tela: [{ bloco: "texto", texto: "oi" }],
  ...extra,
});

function ferramentas(over: { navegador?: () => Promise<unknown>; origem?: string } = {}) {
  const ex: ExecucaoEmCurso = {
    execucao: { id: "x9", titulo: "Novo app", fluxo: "/criar-app", origem: "voce", gatilho: "você", modelo: "sonnet", estado: "rodando", inicio: 0, fim: null, custo: 0, tokens: 0, arquivos: [], etapas: [] },
    pedido: { pedido: "/criar-app", modelo: "sonnet", contexto: [], anexos: [], origem: "voce" },
    colunas: { livre: [], aprovacao: [], nunca: [] },
  };
  const lista = criarFerramentas({
    ctx: { servicos: p.ctx.servicos },
    ex,
    raiz: p.raiz,
    emitir: () => {},
    licencas: new Licencas(),
    exec: vi.fn(),
    origemDosArtefatos: over.origem ?? `http://${ORIGEM}`,
    ...(over.navegador ? { navegador: over.navegador } : {}),
  });
  const f = Object.fromEntries(lista.map((t) => [t.name, t]));
  return (nome: string, args: Record<string, unknown>) => f[nome]!.handler(args as never, {}) as Promise<{ content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>; isError?: boolean }>;
}
const texto = (r: { content: Array<{ type: string; text?: string }> }) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("");

function pedir(caminho: string, op: { host?: string; metodo?: string } = {}) {
  return new Promise<{ status: number; corpo: string; cab: Record<string, string | string[] | undefined> }>((ok, falha) => {
    const r = request({ host: "127.0.0.1", port: PORTA + 1, path: caminho, method: op.metodo ?? "GET", headers: { host: op.host ?? ORIGEM } }, (res) => {
      let corpo = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (corpo += c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, corpo, cab: res.headers }));
    });
    r.on("error", falha);
    r.end();
  });
}

/** Roda o script de dados que a ponte injetou, com uma janela de mentira: o `window.lifeos` e as mensagens ao app. */
function lifeosDe(html: string): { lifeos: any; mensagens: unknown[]; tema: () => string | null } {
  const m = /<script>\/\* LifeOS: tema, notas[\s\S]*?<\/script>/.exec(html);
  if (!m) throw new Error("sem o script de dados da ponte");
  const mensagens: unknown[] = [];
  let tema: string | null = null;
  const janela: any = { document: { documentElement: { setAttribute: (_k: string, v: string) => (tema = v) } }, addEventListener() {}, parent: { postMessage: (x: unknown) => mensagens.push(x) } };
  janela.window = janela;
  vm.runInNewContext(m[0].replace(/^<script>/, "").replace(/<\/script>$/, ""), janela);
  return { lifeos: janela.lifeos, mensagens, tema: () => tema };
}

beforeAll(async () => {
  p = await ponteDeArtefatos(PORTA);
  front = mkdtempSync(join(tmpdir(), "lifeos-front-kit-"));
  escrever(front, "assets/apps-kit/kit.css", ":root{--kit:1} /* MARCA-DO-KIT-CSS */ </style><b>");
  escrever(front, "assets/apps-kit/kit.js", "window.K={marca:'MARCA-DO-KIT-JS'};/* </script><b> */");
  p.ctx.config.pastaDoFront = front;
  escrever(p.raiz, "pessoas/ana.md", "# Ana\n\nSEGREDO-DA-ANA\n");
  await subirOrigemIsolada(p.ctx);
});
afterAll(async () => {
  await p.fechar();
  rmSync(front, { recursive: true, force: true });
});

describe("apps-vista: app_registrar com a vista e o widget", () => {
  it("grava vista.html, widget.html e vista: true; a API diz vista e widget_vista", async () => {
    const chamar = ferramentas();
    const r = await chamar("app_registrar", { slug: "clima", manifesto: manifesto(), claude_md: "# Clima\n\nUma nota por dia. Dona: /clima.\n", vista_html: VISTA, widget_html: WIDGET });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(texto(r)).toContain("app_ver");
    // as notas que o app vai escrever (depois de registrado: a pasta nova é do app)
    escrever(p.raiz, "clima/2026-11-30.md", "---\ntipo: clima\nmax: 31\n---\n# Domingo\n\nSol.\n");
    escrever(p.raiz, "clima/2026/2026-10-01.md", "# Outubro\n");
    escrever(p.raiz, "clima/medidas.csv", "dia,max\n2026-11-30,31\n");
    escrever(p.raiz, "clima/.oculta.md", "SEGREDO-OCULTO\n");
    escrever(p.raiz, "clima/.privado/x.md", "SEGREDO-PASTA-OCULTA\n");
    escrever(p.raiz, "clima/foto.png", "SEGREDO-PNG");
    expect(readFileSync(join(p.raiz, ".lifeos/apps/clima/vista.html"), "utf8")).toBe(VISTA);
    expect(readFileSync(join(p.raiz, ".lifeos/apps/clima/widget.html"), "utf8")).toBe(WIDGET);
    expect(lerYaml(readFileSync(join(p.raiz, ".lifeos/apps/clima/app.yaml"), "utf8"))).toMatchObject({ slug: "clima", vista: true });

    const um = await p.api("GET", "/api/apps/clima");
    expect(um.status).toBe(200);
    expect(um.corpo).toMatchObject({ vista: true, widget_vista: true });
    const lista = await p.api("GET", "/api/apps");
    expect(lista.corpo.apps.find((a: any) => a.slug === "clima")).toMatchObject({ vista: true, widget_vista: true });
  });

  it("um app sem vista diz vista: false (e a tela de blocos continua obrigatória)", async () => {
    const chamar = ferramentas();
    const r = await chamar("app_registrar", { slug: "leituras", manifesto: manifesto({ nome: "Leituras", slug: "leituras", pasta: "leituras/", skill: "/leituras" }) });
    expect(r.isError, texto(r)).toBeUndefined();
    const um = await p.api("GET", "/api/apps/leituras");
    expect(um.corpo).toMatchObject({ vista: false, widget_vista: false });
    const semTela = await chamar("app_registrar", { slug: "sem-tela", manifesto: manifesto({ slug: "sem-tela", pasta: "sem-tela/", tela: [] }) });
    expect(semTela.isError).toBe(true);
    expect(texto(semTela)).toContain("a tela precisa de ao menos um bloco");
    // com a vista, a lista de blocos pode vir vazia
    const comVista = await chamar("app_registrar", { slug: "sem-tela", manifesto: manifesto({ slug: "sem-tela", pasta: "sem-tela/", tela: [] }), vista_html: VISTA });
    expect(comVista.isError, texto(comVista)).toBeUndefined();
  });

  it("recusa HTML que não é documento completo ou passa de 300 KB, sem gravar nada", async () => {
    const chamar = ferramentas();
    const incompleto = await chamar("app_registrar", { slug: "novo", manifesto: manifesto({ slug: "novo", pasta: "novo/" }), vista_html: "<div>só um pedaço</div>" });
    expect(incompleto.isError).toBe(true);
    expect(texto(incompleto)).toMatch(/vista_html: não é um documento HTML completo/);
    const grande = await chamar("app_registrar", { slug: "novo", manifesto: manifesto({ slug: "novo", pasta: "novo/" }), widget_html: `<!doctype html><html><body>${"x".repeat(300 * 1024)}</body></html>` });
    expect(grande.isError).toBe(true);
    expect(texto(grande)).toMatch(/widget_html: \d+ KB, passa do limite de 300 KB/);
    expect(existsSync(join(p.raiz, ".lifeos/apps/novo"))).toBe(false);
  });

  it("registrar de novo atualiza o manifesto, o CLAUDE.md (guardando as regras ensinadas), a vista e o widget, sem criar clima-2", async () => {
    const chamar = ferramentas();
    const claude = join(p.raiz, "clima/CLAUDE.md");
    writeFileSync(claude, readFileSync(claude, "utf8") + "\n## Regras ensinadas\n\n- 2026-11-29 · chuva acima de 80% vira alerta\n");
    const vista2 = VISTA.replace("<h1>Clima</h1>", "<h1>Clima v2</h1>");
    const r = await chamar("app_registrar", {
      slug: "clima",
      manifesto: manifesto({ descricao: "A previsão do dia e da semana." }),
      claude_md: "# Clima\n\nUma nota por dia, com a semana. Dona: /clima.\n",
      vista_html: vista2,
      widget_html: WIDGET.replace("22°", "23°"),
    });
    expect(r.isError, texto(r)).toBeUndefined();
    expect(texto(r)).toContain("App atualizado");
    expect(lerYaml(readFileSync(join(p.raiz, ".lifeos/apps/clima/app.yaml"), "utf8"))).toMatchObject({ descricao: "A previsão do dia e da semana.", vista: true });
    expect(readFileSync(join(p.raiz, ".lifeos/apps/clima/vista.html"), "utf8")).toContain("Clima v2");
    expect(readFileSync(join(p.raiz, ".lifeos/apps/clima/widget.html"), "utf8")).toContain("23°");
    const md = readFileSync(claude, "utf8");
    expect(md).toContain("com a semana");
    expect(md).toContain("chuva acima de 80% vira alerta");
    expect(readdirSync(join(p.raiz, ".lifeos/apps")).filter((n) => n.startsWith("clima"))).toEqual(["clima"]);
    // sem vista_html, um ajuste do manifesto mantém a vista que já estava (e o vista: true)
    const so = await chamar("app_registrar", { slug: "clima", manifesto: manifesto({ descricao: "Só o manifesto." }) });
    expect(so.isError, texto(so)).toBeUndefined();
    expect(lerYaml(readFileSync(join(p.raiz, ".lifeos/apps/clima/app.yaml"), "utf8"))).toMatchObject({ descricao: "Só o manifesto.", vista: true });
    expect(readFileSync(join(p.raiz, ".lifeos/apps/clima/vista.html"), "utf8")).toContain("Clima v2");
  });
});

describe("apps-vista: o serviço de apps (para quem está dentro da ponte)", () => {
  it("registrar grava a vista e o widget, recusa HTML incompleto e diz vista na listagem", async () => {
    const apps = p.ctx.servicos.get("apps") as any;
    const m = manifesto({ nome: "Horta", slug: "horta", pasta: "horta/", skill: "/horta", tela: [] });
    await expect(apps.registrar(m, undefined, undefined, { vista_html: "<p>x</p>" })).rejects.toThrow(/vista_html: não é um documento HTML completo/);
    await expect(apps.registrar(m)).rejects.toThrow(/a tela precisa de ao menos um bloco/);
    const r = await apps.registrar(m, "# Horta\n", undefined, { vista_html: VISTA, widget_html: WIDGET });
    expect(r).toMatchObject({ slug: "horta", vista: true });
    expect(readFileSync(join(p.raiz, ".lifeos/apps/horta/vista.html"), "utf8")).toBe(VISTA);
    expect((await apps.listar()).apps.find((a: any) => a.slug === "horta")).toMatchObject({ vista: true, widget_vista: true });
    await apps.registrar({ ...m, descricao: "Os canteiros." }, "# Horta nova\n");
    expect(readFileSync(join(p.raiz, "horta/CLAUDE.md"), "utf8")).toBe("# Horta nova\n");
    expect(lerYaml(readFileSync(join(p.raiz, ".lifeos/apps/horta/app.yaml"), "utf8"))).toMatchObject({ descricao: "Os canteiros.", vista: true });
  });
});

describe("apps-vista: as rotas da origem isolada", () => {
  it("serve a vista com a CSP exata do contrato, sem CDN, e as travas de sempre", async () => {
    const r = await pedir("/app/clima/vista?tema=escuro");
    expect(r.status).toBe(200);
    expect(r.cab["content-security-policy"]).toBe(CSP_DO_CONTRATO);
    expect(String(r.cab["content-security-policy"])).not.toMatch(/https:|cdn/);
    expect(r.cab["content-type"]).toBe("text/html; charset=utf-8");
    expect(r.cab["set-cookie"]).toBeUndefined();
    expect(r.cab["access-control-allow-origin"]).toBeUndefined();
    expect(r.cab["cross-origin-resource-policy"]).toBe("same-origin");
    expect(r.cab["x-content-type-options"]).toBe("nosniff");
    const cabeca = await pedir("/app/clima/widget", { metodo: "HEAD" });
    expect(cabeca.status).toBe(200);
    expect(cabeca.corpo).toBe("");
    expect((await pedir("/app/clima/vista", { metodo: "POST" })).status).toBe(405);
  });

  it("injeta o kit e os dados logo depois de <head>, antes de qualquer script do app, sem fechar as tags", async () => {
    const { corpo } = await pedir("/app/clima/vista");
    const head = corpo.indexOf("<head>") + "<head>".length;
    const estilo = corpo.indexOf('<style data-lifeos="kit">');
    const dados = corpo.indexOf("<script>/* LifeOS: tema, notas");
    const kit = corpo.indexOf("<script>/* LifeOS: kit */");
    const doApp = corpo.indexOf("<script>window.doApp=1");
    expect(estilo).toBe(head);
    expect(estilo).toBeLessThan(dados);
    expect(dados).toBeLessThan(kit);
    expect(kit).toBeLessThan(doApp);
    expect(corpo).toContain("MARCA-DO-KIT-CSS");
    expect(corpo).toContain("MARCA-DO-KIT-JS");
    // o kit não fecha a própria tag antes da hora
    const trechoCss = corpo.slice(estilo, corpo.indexOf("</style>", estilo));
    expect(trechoCss).toContain("<\\/style><b>");
    const trechoJs = corpo.slice(kit, corpo.indexOf("</script>", kit));
    expect(trechoJs).toContain("<\\/script><b>");
  });

  it("um script do app antes do <head> não passa na frente do kit", async () => {
    escrever(p.raiz, ".lifeos/apps/clima/widget.html", "<!doctype html><html><script>window.antes=1</script><head></head><body></body></html>");
    const { corpo } = await pedir("/app/clima/widget");
    expect(corpo.indexOf("<script>/* LifeOS: tema, notas")).toBeLessThan(corpo.indexOf("window.antes"));
    escrever(p.raiz, ".lifeos/apps/clima/widget.html", WIDGET);
  });

  it("window.lifeos: só as notas da pasta do app (sem CLAUDE.md, sem ocultos), o app, o relógio da ponte e os pedidos por postMessage", async () => {
    const { corpo } = await pedir("/app/clima/vista?tema=escuro");
    for (const s of ["SEGREDO-DA-ANA", "SEGREDO-OCULTO", "SEGREDO-PASTA-OCULTA", "SEGREDO-PNG", "Uma nota por dia"]) expect(corpo, s).not.toContain(s);
    const { lifeos, mensagens, tema } = lifeosDe(corpo);
    expect(tema()).toBe("escuro");
    const notas = await lifeos.notas();
    expect(notas.map((n: any) => n.caminho).sort()).toEqual(["clima/2026-11-30.md", "clima/2026/2026-10-01.md", "clima/medidas.csv"]);
    expect(await lifeos.notas("clima/2026-11-30.md")).toMatchObject({ caminho: "clima/2026-11-30.md", fm: { tipo: "clima", max: 31 } });
    expect(await lifeos.notas("[[clima/2026-11-30]]")).toMatchObject({ caminho: "clima/2026-11-30.md" });
    expect(await lifeos.notas("clima/medidas.csv")).toMatchObject({ texto: expect.stringContaining("2026-11-30,31") });
    expect(await lifeos.notas("pessoas/ana.md")).toBeNull();
    expect(await lifeos.notas("clima/CLAUDE.md")).toBeNull();
    expect((await lifeos.notas("clima/2026/")).map((n: any) => n.caminho)).toEqual(["clima/2026/2026-10-01.md"]);
    expect(lifeos.app).toEqual({ slug: "clima", nome: "Clima", pasta: "clima/", skill: "/clima", skills: ["/clima-semana"], icone: "sun", descricao: "Só o manifesto." });
    expect(lifeos.tela).toBe("vista");
    expect(lifeos.tamanho).toBeNull();
    expect(lifeos.fuso).toBe("America/Sao_Paulo");
    expect(Math.abs(lifeos.agora - Date.now())).toBeLessThan(10_000);
    expect(lifeos.hoje).toBe(hojeNoFuso("America/Sao_Paulo"));
    lifeos.rodar("clima-semana");
    lifeos.abrir("clima/2026-11-30.md");
    lifeos.ajustar("letras maiores");
    lifeos.ajustar("x".repeat(900));
    expect(mensagens).toEqual([
      { lifeos: "rodar", skill: "/clima-semana" },
      { lifeos: "abrir", caminho: "clima/2026-11-30.md" },
      { lifeos: "ajustar", texto: "letras maiores" },
      { lifeos: "ajustar", texto: "x".repeat(500) },
    ]);
    expect(Object.isFrozen(lifeos)).toBe(true);
    expect(Object.isFrozen(lifeos.app)).toBe(true);
  });

  it("o widget leva o tamanho: o do pedido, senão o do manifesto", async () => {
    const pedido = lifeosDe((await pedir("/app/clima/widget?largura=4&altura=1")).corpo).lifeos;
    expect(pedido.tela).toBe("widget");
    expect(pedido.tamanho).toEqual({ largura: 4, altura: 1 });
    const padrao = lifeosDe((await pedir("/app/clima/widget?largura=999&altura=x")).corpo).lifeos;
    expect(padrao.tamanho).toEqual({ largura: 2, altura: 2 });
  });

  it("sem os arquivos do kit, injeta vazio e serve assim mesmo", async () => {
    const vazio = mkdtempSync(join(tmpdir(), "lifeos-front-vazio-"));
    p.ctx.config.pastaDoFront = vazio;
    try {
      const r = await pedir("/app/clima/vista");
      expect(r.status).toBe(200);
      expect(r.corpo).toContain('<style data-lifeos="kit"></style>');
      expect(r.corpo).toContain("<script>/* LifeOS: kit */</script>");
      expect(lifeosDe(r.corpo).lifeos.app.slug).toBe("clima");
    } finally {
      p.ctx.config.pastaDoFront = front;
      rmSync(vazio, { recursive: true, force: true });
    }
  });

  it("Host errado → 421; slug inválido, app sem vista, sem widget ou inexistente → 404", async () => {
    expect((await pedir("/app/clima/vista", { host: `localhost:${PORTA + 1}` })).status).toBe(421);
    expect((await pedir("/app/clima/vista", { host: `127.0.0.1:${PORTA}` })).status).toBe(421);
    for (const c of ["/app/Clima/vista", "/app/clima_x/vista", "/app/..%2Fpessoas/vista", "/app/%2E%2E/vista", "/app/clima/vista/x", "/app/clima/app.yaml", "/app/clima/outra"]) {
      const r = await pedir(c);
      expect(r.status, c).toBe(404);
      // `%2E%2E` o URL já resolve para fora de /app/ (cai no 404 dos artefatos); o resto leva a CSP das vistas
      if (!c.includes("%2E")) expect(r.cab["content-security-policy"], c).toBe(CSP_DO_CONTRATO);
    }
    const semVista = await pedir("/app/leituras/vista");
    expect(semVista.status).toBe(404);
    expect(semVista.corpo).toContain("não tem a tela desenhada");
    expect((await pedir("/app/leituras/widget")).status).toBe(404);
    expect((await pedir("/app/nao-existe/vista")).status).toBe(404);
  });

  it("um manifesto inválido não serve a vista", async () => {
    escrever(p.raiz, ".lifeos/apps/quebrado/app.yaml", "nome: Quebrado\nslug: quebrado\n");
    escrever(p.raiz, ".lifeos/apps/quebrado/vista.html", VISTA);
    expect((await pedir("/app/quebrado/vista")).status).toBe(404);
  });
});

describe("apps-vista: app_ver", () => {
  it("é livre (só lê) e está entre as ferramentas do LifeOS; publicar continua pedindo aprovação", () => {
    expect(FERRAMENTAS_DO_LIFEOS).toContain("app_ver");
    for (const o of ["voce", "rotina", "tarefa"] as const) {
      expect(decidir(o, "mcp__lifeos__app_ver", { livre: [], aprovacao: [], nunca: [] })).toBe("liberar");
      expect(decidir(o, "mcp__lifeos__publicar_artefato", { livre: ["mcp__lifeos__publicar_artefato"], aprovacao: [], nunca: [] })).not.toBe("liberar");
    }
    expect(colunaDe("mcp__lifeos__app_ver", { livre: [], aprovacao: [], nunca: [] })).toBe("livre");
    expect(colunaDe("mcp__lifeos__publicar_artefato", { livre: ["mcp__lifeos__publicar_artefato"], aprovacao: [], nunca: [] })).toBe("aprovacao");
    expect(motivoForaDaListaBranca("mcp__lifeos__app_ver")).toBeNull();
  });

  it("sem o playwright (o import falha), devolve só um texto, sem erro", async () => {
    const chamar = ferramentas({ navegador: async () => { throw new Error("Cannot find package 'playwright'"); } });
    const r = await chamar("app_ver", { slug: "clima", tela: "vista" });
    expect(r.isError).toBeUndefined();
    expect(r.content.every((c) => c.type === "text")).toBe(true);
    expect(texto(r)).toContain("Não há navegador");
  });

  it("sem Chromium (o launch falha), devolve só um texto, sem erro", async () => {
    const launch = vi.fn(async () => { throw new Error("Executable doesn't exist at /x/chrome"); });
    const chamar = ferramentas({ navegador: async () => ({ chromium: { launch } }) });
    const r = await chamar("app_ver", { slug: "clima", tela: "widget", tema: "escuro" });
    expect(launch).toHaveBeenCalledOnce();
    expect(r.isError).toBeUndefined();
    expect(texto(r)).toContain("o Chromium não abriu");
  });

  it("fecha o navegador mesmo quando a página falha", async () => {
    const close = vi.fn(async () => {});
    const pagina = { on() {}, goto: vi.fn(async () => { throw new Error("net::ERR_CONNECTION_REFUSED"); }) };
    const chamar = ferramentas({ navegador: async () => ({ chromium: { launch: async () => ({ newPage: async () => pagina, close }) } }) });
    const r = await chamar("app_ver", { slug: "clima", tela: "vista" });
    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("ERR_CONNECTION_REFUSED");
    expect(close).toHaveBeenCalled();
  });

  it("app sem vista ou inexistente: diz o que falta, sem abrir navegador", async () => {
    const carregar = vi.fn(async () => ({}));
    const chamar = ferramentas({ navegador: carregar });
    expect(texto(await chamar("app_ver", { slug: "leituras", tela: "vista" }))).toContain("não tem vista.html");
    expect(texto(await chamar("app_ver", { slug: "nao-existe", tela: "vista" }))).toContain("não existe");
    expect(carregar).not.toHaveBeenCalled();
  });
});

// o print de verdade, com o Chromium do Playwright, se ele estiver instalado (sem rede: só a origem isolada local)
const chromiumInstalado = await (async () => {
  try {
    const pw: any = await import("playwright");
    return existsSync(pw.chromium.executablePath());
  } catch {
    return false;
  }
})();

describe.skipIf(!chromiumInstalado)("apps-vista: app_ver com o Chromium de verdade", () => {
  it("devolve o PNG da vista (1280 de largura) e os erros do console", { timeout: 40_000 }, async () => {
    const r = await ferramentas()("app_ver", { slug: "clima", tela: "vista", tema: "escuro" });
    expect(r.isError, texto(r)).toBeUndefined();
    const img = r.content.find((c) => c.type === "image")!;
    expect(img.mimeType).toBe("image/png");
    const png = Buffer.from(img.data!, "base64");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1280);
    expect(png.readUInt32BE(20)).toBeLessThanOrEqual(2400);
    expect(texto(r)).toContain("erro-de-proposito");
  });

  it("o widget sai no tamanho da grade do manifesto (2×2 = 240×180)", { timeout: 40_000 }, async () => {
    const r = await ferramentas()("app_ver", { slug: "clima", tela: "widget" });
    expect(r.isError, texto(r)).toBeUndefined();
    const png = Buffer.from(r.content.find((c) => c.type === "image")!.data!, "base64");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([240, 180]);
    expect(texto(r)).toContain("sem erros");
  });
});
