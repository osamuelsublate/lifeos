// A tela e o widget desenhados pelo Claude (docs/apps-vista.md), no navegador (portas 7950–7959): o kit (a vitrine), a
// vista de um app no lugar dos blocos (o iframe isolado, os dados, a altura, os pedidos que o app aceita e os que ele
// ignora, o tema, a recarga quando uma nota da pasta muda), o painel ⓘ e o widget no Início.
//
// Os dois primeiros testes só conferem o front e o kit: a origem isolada é emulada pelo Playwright (`context.route`)
// com o HTML montado como o contrato manda (apps-vista-ajuda.ts). O último confere a ponte de verdade (as rotas
// `/app/<slug>/vista|widget` e o campo `vista` da API), sem emulação nenhuma.
//
// A ponte do teste: cofre vazio numa pasta temporária, `LIFEOS_CLAUDE_JSON` temporário, motor simulado (nada vai ao
// Claude de verdade).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test, type BrowserContext, type Frame, type Page } from "@playwright/test";
import { parse } from "yaml";
import { subirPonteDeApps, type PonteDeApps } from "./apps-ajuda.ts";
import { diasDoClima, exemplo, montarVista, type NotaDoApp } from "./apps-vista-ajuda.ts";

const PORTA = 7950;
const ISOLADA = `http://127.0.0.1:${PORTA + 1}`;
const HOJE = "2026-11-30";
const APP = { slug: "clima", nome: "Clima", pasta: "clima/", skill: "/clima", skills: ["/clima"], icone: "sol-nuvem", descricao: "A previsão do tempo da semana, para eu saber se levo o guarda-chuva." };

let ponte: PonteDeApps;
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "dark" });
test.setTimeout(3 * 60 * 1000);

const gravar = (caminho: string, texto: string) => {
  const p = join(ponte.cofre, caminho);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, texto);
};
const yaml = (o: Record<string, unknown>) => Object.entries(o).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n");
const notaMd = (n: NotaDoApp) => `---\n${yaml(n.fm || {})}\n---\n${n.corpo || ""}\n`;

test.beforeAll(async () => {
  test.setTimeout(3 * 60 * 1000);
  ponte = await subirPonteDeApps(PORTA, { relogio: `${HOJE}T09:05:00-03:00`, comeco: "vazio" });
  // o app como o Claude registra: o manifesto, a vista e o widget (com o kit), e as notas da pasta
  gravar(".lifeos/apps/clima/app.yaml", `nome: Clima
slug: clima
icone: sol-nuvem
categoria: Casa
descricao: "${APP.descricao}"
pasta: clima/
skill: /clima
rotinas: []
widget: { largura: 3, altura: 3 }
vista: true
combinado:
  nota: um dia de previsão
  quando: "Todo dia, às 06:00"
tela:
  - bloco: botao-skill
    rotulo: "Rodar /clima"
    skill: /clima
`);
  gravar(".lifeos/apps/clima/vista.html", exemplo("clima-vista.html"));
  gravar(".lifeos/apps/clima/widget.html", exemplo("clima-widget.html"));
  for (const n of diasDoClima(HOJE)) gravar(n.caminho, notaMd(n));
  // um app sem vista: continua com os blocos
  gravar(".lifeos/apps/leituras/app.yaml", `nome: Leituras
slug: leituras
icone: book
categoria: Estudos
descricao: "A fila de livros e o que ler em seguida."
pasta: leituras/
pasta_criada: true
skill: /leituras
tela:
  - bloco: botao-skill
    rotulo: "Sugerir o próximo livro"
    skill: /leituras
`);
  gravar("leituras/torto-arado.md", "---\ntitulo: Torto Arado\nstatus: lido\n---\n");
});
test.afterAll(async () => {
  await ponte?.fechar();
});

async function abrir(page: Page, rota: string) {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor({ timeout: 60000 });
}

/** As notas da pasta, lidas do cofre na hora do pedido (como a ponte faz). */
function notasDoCofre(pasta: string): NotaDoApp[] {
  const raiz = join(ponte.cofre, pasta);
  return readdirSync(raiz).filter((f) => f.endsWith(".md") && f !== "CLAUDE.md").map((f) => {
    const t = readFileSync(join(raiz, f), "utf8"), m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(t);
    return { caminho: `${pasta}${f}`, fm: m ? (parse(m[1]!) as Record<string, unknown>) : {}, corpo: m ? m[2]! : t };
  });
}

/** Emula a origem isolada (as rotas da vista e do widget) e o campo `vista`/`widget_vista` da API. */
async function emular(ctx: BrowserContext) {
  const pedidos: string[] = [];
  await ctx.route(new RegExp(`^${ISOLADA.replace(/[.]/g, "\\.")}/app/clima/(vista|widget)\\?`), async (route) => {
    const u = new URL(route.request().url());
    pedidos.push(u.pathname + u.search);
    const tela = u.pathname.endsWith("/widget") ? "widget" : "vista";
    const html = montarVista(readFileSync(join(ponte.cofre, `.lifeos/apps/clima/${tela}.html`), "utf8"), {
      app: APP, notas: notasDoCofre("clima/"), hoje: HOJE, tela, tema: u.searchParams.get("tema") === "claro" ? "claro" : "escuro",
      tamanho: tela === "widget" ? { largura: Number(u.searchParams.get("largura")), altura: Number(u.searchParams.get("altura")) } : null,
    });
    await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html,
      headers: { "content-security-policy": `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${ponte.url}; sandbox allow-scripts` } });
  });
  const comVista = (m: any) => (m?.slug === "clima" ? { ...m, vista: true, widget_vista: true } : m);
  await ctx.route(/\/api\/estado(\?|$)/, async (route) => {
    const r = await route.fetch(), j = await r.json();
    if (Array.isArray(j?.apps?.apps)) j.apps.apps = j.apps.apps.map(comVista);
    await route.fulfill({ response: r, json: j });
  });
  await ctx.route(/\/api\/apps(\?|$)/, async (route) => {
    const r = await route.fetch(), j = await r.json();
    if (Array.isArray(j?.apps)) j.apps = j.apps.map(comVista);
    await route.fulfill({ response: r, json: j });
  });
  await ctx.route(/\/api\/apps\/clima(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const r = await route.fetch(), j = await r.json();
    await route.fulfill({ response: r, json: { ...j, vista: true, widget_vista: true, manifesto: comVista(j.manifesto) } });
  });
  return pedidos;
}

const quadroDa = async (page: Page, sel: string): Promise<Frame> => {
  const h = await page.locator(sel).elementHandle({ timeout: 30000 });
  const f = await h!.contentFrame();
  if (!f) throw new Error(`sem documento em ${sel}`);
  return f;
};
const daVista = (f: Frame, msg: unknown) => f.evaluate((m) => parent.postMessage(m, "*"), msg);

test("a vitrine do kit: componentes, ícones, a API K e os dois temas", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  await page.goto(`${ponte.url}/assets/apps-kit/vitrine.html?tema=escuro`);
  await expect(page.locator("html")).toHaveAttribute("data-vitrine", "pronta");
  // a API K, com os resultados em pt-BR e relativos ao "hoje" do lifeos
  const api = async (k: string) => (await page.locator(`td[data-api="${k}"]`).textContent())!.replace(/\u00a0/g, " ");
  expect(await api("K.num(29.63, { casas: 1, unidade: '°C' })")).toBe("29,6 °C");
  expect(await api("K.num('1.234,5')")).toBe("1.234,5");
  expect(await api("K.pct(62)")).toBe("62%");
  expect(await api("K.reais(1234.5)")).toBe("R$ 1.234,50");
  expect(await api("K.reais(-742, { centavos: false })")).toBe("−R$ 742");
  expect(await api(`K.data('2026-11-30')`)).toBe("Hoje");
  expect(await api(`K.data('2026-12-01')`)).toBe("Amanhã");
  expect(await api(`K.data('2026-12-02')`)).toBe("qua, 2 dez");
  expect(await api(`K.data('2026-12-02', { longa: true })`)).toBe("quarta, 2 de dezembro");
  expect(await api("K.hora('2026-11-30T14:30:00-03:00')")).toBe("14:30");
  expect(await api("K.ha('2026-11-30T07:00:00-03:00')")).toBe("há 2 h");
  expect(await api("K.iconeDoClima(63)")).toBe("chuva");
  expect(await api("K.html`<b>${'<script>'}</b>`")).toBe("<b>&lt;script&gt;</b>");
  // os ícones: os do clima, os gerais e os do LifeOS (os nomes do manifesto)
  const nomes = await page.locator("#vt-icones figure").evaluateAll((fs) => fs.map((f) => (f as HTMLElement).dataset.nome));
  for (const n of ["sol", "sol-nuvem", "nuvem", "nublado", "chuva", "garoa", "tempestade", "neve", "neblina", "vento", "umidade", "termometro", "lua", "lua-nuvem",
    "nascer-do-sol", "por-do-sol", "guarda-chuva", "uv", "casa", "livro", "aviao", "carro", "dinheiro", "carteira", "grafico", "coracao", "haltere", "comida", "agua",
    "sono", "relogio", "calendario", "check", "alerta", "info", "estrela", "local", "pessoa", "presente", "compras", "ferramenta", "planta", "pet", "musica", "filme",
    "jogo", "trofeu", "book", "plane", "home", "apps"]) expect(nomes, `o ícone ${n}`).toContain(n);
  await expect(page.locator('#vt-icones figure[data-nome="chuva"] svg .k-p-agua')).toHaveCount(1);
  // os componentes estão lá e o tema troca as cores pelas variáveis
  for (const s of [".k-hero", ".k-stat", ".k-dias .k-dia", ".k-lista .k-item", ".k-chip.k-sucesso", ".k-barra", ".k-medidor", ".k-curva", ".k-tabela", ".k-vazio", ".k-botao.k-pri", ".k-widget"])
    await expect(page.locator(s).first(), s).toBeVisible();
  const fundo = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await fundo()).toBe("rgb(13, 17, 23)");
  await page.click("#vt-tema");
  expect(await fundo()).toBe("rgb(255, 255, 255)");
  // um pedido por atributo (data-k-rodar) vira lifeos.rodar
  await page.click("#vt-rodar");
  expect(await page.evaluate(() => (window as any).vitrinePedidos)).toEqual([{ lifeos: "rodar", skill: "/clima" }]);
  expect(erros).toEqual([]);
});

test("a vista no lugar dos blocos: o iframe isolado, os dados, a altura e só os pedidos do app (origem emulada)", async ({ page, context }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  const pedidos = await emular(context);
  await abrir(page, "apps/clima");
  const c = page.locator("#conteudo");
  await expect(c.locator("h1")).toContainText("Clima");
  // o iframe: sandbox só com scripts, na origem isolada, com o tema
  const iframe = c.locator("iframe.ap-vista");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
  await expect(iframe).toHaveAttribute("src", `${ISOLADA}/app/clima/vista?tema=escuro`);
  await expect(c.locator(".colunas")).toHaveCount(0); // nada dos blocos, além dos botões do título
  await expect(c.locator(".titulo-pag .acoes button", { hasText: "Rodar /clima" })).toBeVisible();
  await expect(c.locator('[data-vista="ajustar"]')).toHaveText(/Ajustar com o Claude/);
  // o conteúdo usa os dados das notas
  const f = await quadroDa(page, "#conteudo iframe.ap-vista");
  await expect(f.locator(".k-hero-valor")).toContainText("27");
  await expect(f.locator(".k-dias .k-dia")).toHaveCount(5);
  await expect(f.locator(".k-dia").nth(1)).toContainText("Amanhã");
  await expect(f.locator(".k-aviso")).toContainText("85% de chance de chuva");
  expect(await f.evaluate(() => typeof (window as any).K?.icone)).toBe("function");
  // a altura: o iframe cresce até o tamanho do documento, sem barra de rolagem própria
  const alturaDoDoc = () => f.evaluate(() => Math.ceil(document.documentElement.getBoundingClientRect().height));
  await expect.poll(async () => Math.abs((await iframe.boundingBox())!.height - (await alturaDoDoc()))).toBeLessThan(3);
  expect((await iframe.boundingBox())!.height).toBeGreaterThan(600);
  await daVista(f, { lifeos: "altura", px: 40 });
  await expect.poll(async () => (await iframe.boundingBox())!.height).toBe(120);
  await daVista(f, { lifeos: "altura", px: 99999 });
  await expect.poll(async () => (await iframe.boundingBox())!.height).toBe(20000);
  await daVista(f, { lifeos: "altura", px: await alturaDoDoc() });

  // o que o app ignora: skill alheia, nota fora da pasta, tipo desconhecido, e mensagem que não veio do iframe
  const execucoes = async () => ((await ponte.api("GET", "/api/execucoes")) as unknown[]).length;
  const antes = await execucoes();
  await daVista(f, { lifeos: "rodar", skill: "/pagar-contas" });
  await daVista(f, { lifeos: "rodar", skill: "/clima; /pagar-contas" });
  await daVista(f, { lifeos: "abrir", caminho: "financas/2026-11.md" });
  await daVista(f, { lifeos: "abrir", caminho: "clima/../financas/2026-11.md" });
  await daVista(f, { lifeos: "abrir", caminho: "/clima/2026-11-30.md" });
  await daVista(f, { lifeos: "navegar", para: "#/config" });
  await page.evaluate(() => window.postMessage({ lifeos: "abrir", caminho: "clima/2026-11-30.md" }, "*"));
  await page.waitForTimeout(800);
  expect(new URL(page.url()).hash).toBe("#/apps/clima");
  await expect(page.locator("#toasts")).not.toContainText("Pedido enviado");
  expect(await execucoes()).toBe(antes);

  // o painel ⓘ: as peças e o combinado, recolhidos
  const info = c.locator("#ap-vista-info");
  await expect(info).toBeHidden();
  await c.locator('[data-vista="info"]').click();
  await expect(info).toBeVisible();
  await expect(info).toContainText("Do que este app é feito");
  await expect(info).toContainText("um dia de previsão");
  await expect(c.locator('[data-vista="info"]')).toHaveAttribute("aria-expanded", "true");

  // o tema troca na hora dentro da vista, sem recarregar
  const nPedidos = pedidos.length;
  await page.click("#btn-tema");
  await expect(f.locator("html")).toHaveAttribute("data-tema", "claro");
  expect(pedidos.length).toBe(nPedidos);

  // uma nota da pasta muda (a skill escreveu): a vista recarrega sozinha com o dado novo
  const hoje = diasDoClima(HOJE)[0]!;
  gravar(hoje.caminho, notaMd({ ...hoje, fm: { ...hoje.fm, agora: 31.4, condicao: "Ensolarado", codigo: 0 } }));
  const f2 = async () => quadroDa(page, "#conteudo iframe.ap-vista");
  await expect.poll(async () => (await (await f2()).locator(".k-hero-valor").textContent().catch(() => "")) || "", { timeout: 20000 }).toContain("31");
  expect(pedidos.at(-1)).toBe("/app/clima/vista?tema=claro");

  // ajustar: o chat flutuante com o começo do pedido
  await (await f2()).locator('[data-k-ajustar]').click();
  await expect(page.locator("#chat-in")).toHaveValue(/^Ajustar o app Clima: /);
  await page.locator("#chat-in").fill("");

  // abrir uma nota da pasta: a Memória
  await (await f2()).locator(".k-dia").nth(1).click();
  await expect(page).toHaveURL(/#\/memoria\/clima\/2026-12-01\.md$/);

  // rodar a skill do app: abre a execução, como o botão de skill
  await abrir(page, "apps/clima");
  await (await f2()).locator('button[data-k-rodar="/clima"]').click();
  await expect(page).toHaveURL(/#\/entregas\/[^/]+$/);
  await expect(page.locator("#toasts")).toContainText("Pedido enviado ao Claude");
  expect(await execucoes()).toBe(antes + 1);

  // um app sem vista continua com os blocos
  await abrir(page, "apps/leituras");
  await expect(c.locator("h1")).toContainText("Leituras");
  await expect(c.locator(".colunas")).toBeVisible();
  await expect(c.locator("iframe.ap-vista")).toHaveCount(0);
  expect(erros).toEqual([]);
});

test("o widget desenhado no Início: o iframe preenche o cartão e só aceita os pedidos do app (origem emulada)", async ({ page, context }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  const pedidos = await emular(context);
  await abrir(page, "");
  const wd = page.locator('.wd[data-w="app:clima"]');
  await expect(wd.locator(".wd-nome")).toHaveText("Clima");
  const iframe = wd.locator("iframe.wd-app-vista");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
  await expect(iframe).toHaveAttribute("src", `${ISOLADA}/app/clima/widget?tema=escuro&largura=3&altura=3`);
  await expect(wd).not.toContainText("notas em");
  const f = await quadroDa(page, '.wd[data-w="app:clima"] iframe.wd-app-vista');
  await expect(f.locator(".k-widget-valor")).toContainText(/\d+/);
  await expect(f.locator("html")).toHaveAttribute("data-k-tam", "m");
  // preenche o corpo do cartão
  const corpo = (await wd.locator(".wd-corpo").boundingBox())!, caixa = (await iframe.boundingBox())!;
  expect(Math.abs(corpo.height - caixa.height)).toBeLessThan(2);
  expect(Math.abs(corpo.width - caixa.width)).toBeLessThan(2);
  // sem altura no widget; e as mesmas regras de pedidos
  await f.evaluate(() => parent.postMessage({ lifeos: "altura", px: 900 }, "*"));
  await f.evaluate(() => parent.postMessage({ lifeos: "abrir", caminho: "financas/x.md" }, "*"));
  await f.evaluate(() => parent.postMessage({ lifeos: "rodar", skill: "/pagar-contas" }, "*"));
  await page.waitForTimeout(600);
  expect(Math.abs((await iframe.boundingBox())!.height - caixa.height)).toBeLessThan(2);
  expect(new URL(page.url()).hash).toBe("#/");
  await f.evaluate(() => parent.postMessage({ lifeos: "abrir", caminho: "clima/2026-12-01.md" }, "*"));
  await expect(page).toHaveURL(/#\/memoria\/clima\/2026-12-01\.md$/);
  expect(pedidos.some((p) => p.startsWith("/app/clima/widget?"))).toBe(true);
  expect(erros).toEqual([]);
});

test("com a ponte de verdade: as rotas da origem isolada e o campo vista (contrato)", async ({ page }) => {
  // a API diz que o app tem vista (e widget)
  const d = await ponte.api("GET", "/api/apps/clima");
  expect(d.vista ?? d.manifesto?.vista).toBe(true);
  expect(d.widget_vista ?? d.manifesto?.widget_vista).toBe(true);
  const lista = await ponte.api("GET", "/api/apps");
  expect(lista.apps.find((a: any) => a.slug === "clima")).toMatchObject({ vista: true, widget_vista: true });
  // a rota da vista: o kit e os dados injetados, a CSP fechada
  const r = await fetch(`${ISOLADA}/app/clima/vista?tema=claro`);
  expect(r.status).toBe(200);
  const csp = r.headers.get("content-security-policy") || "";
  for (const k of ["default-src 'none'", "connect-src 'none'", "sandbox allow-scripts", `frame-ancestors ${ponte.url}`]) expect(csp).toContain(k);
  const html = await r.text();
  expect(html).toContain(".k-hero");
  expect(html).toContain("window.K");
  expect((await fetch(`${ISOLADA}/app/nao-existe/vista`)).status).toBe(404);
  expect((await fetch(`${ISOLADA}/app/leituras/vista`)).status).toBe(404);
  // no app: a vista roda com os dados de verdade
  await abrir(page, "apps/clima");
  const f = await quadroDa(page, "#conteudo iframe.ap-vista");
  await expect(f.locator(".k-dias .k-dia")).toHaveCount(5);
  expect(await f.evaluate(() => ({ slug: (window as any).lifeos.app.slug, tela: (window as any).lifeos.tela, hoje: (window as any).lifeos.hoje }))).toEqual({ slug: "clima", tela: "vista", hoje: HOJE });
  // e o widget no Início
  await abrir(page, "");
  const w = await quadroDa(page, '.wd[data-w="app:clima"] iframe.wd-app-vista');
  await expect(w.locator(".k-widget-valor")).toBeVisible();
  expect(await w.evaluate(() => (window as any).lifeos.tamanho)).toEqual({ largura: 3, altura: 3 });
});

test("o ícone do app vem do kit: no título, no menu de Apps, no widget e na pasta da Memória", async ({ page }) => {
  // `sol-nuvem` não é do conjunto do app: o svg() cai no desenho do kit
  await abrir(page, "apps/clima");
  await expect(page.locator("#conteudo h1 svg g.k-p-sol")).toHaveCount(1);
  await abrir(page, "apps");
  await expect(page.locator("#conteudo").locator("svg g.k-p-sol").first()).toBeVisible();
  await abrir(page, "");
  await expect(page.locator('.wd[data-w="app:clima"] .wd-cab svg g.k-p-sol')).toHaveCount(1);
  // a pasta do app na Memória usa o ícone do manifesto
  await abrir(page, "memoria/clima");
  await expect(page.locator('.mem-no[href="#/memoria/clima"] svg.mem-ic-pasta g.k-p-sol').first()).toBeVisible();
  // um nome que não existe em lugar nenhum continua com o ícone padrão
  expect(await page.evaluate(() => import("./assets/icons.js").then((m) => m.svg("nao-existe").includes("m12 2.8 8 4.6v9.2")))).toBe(true);
});

test("a entrevista aceita perguntas com header livre: o passo diz só o número e a caixa tem um texto genérico", async ({ page }) => {
  await abrir(page, "apps");
  const q = await page.evaluate(() => import("./assets/paginas/apps.js").then((m) => m.perguntasDe({ questions: [
    { header: "Cidade", question: "De que cidade é a previsão?", options: [{ label: "São Paulo", description: "Sugestão: a do seu fuso" }, { label: "Rio de Janeiro", description: "" }] },
    { header: "Funções", question: "O que mais?", multiSelect: true, options: [{ label: "Avisar chuva", description: "Sugestão" }, { label: "Índice UV", description: "" }] },
  ] })));
  expect(q.map((x: any) => [x.h, x.tipo, x.lugar, x.sugestao, x.marcadas])).toEqual([
    ["cidade", "um", "Escreva a sua resposta", "São Paulo", null],
    ["funcoes", "varios", "Escreva a sua resposta", null, ["Avisar chuva"]],
  ]);
});

test("excluir o app: a confirmação diz o que vai para a lixeira, e o app some da lista, do menu e do Início", async ({ page }) => {
  await ponte.api("PATCH", "/api/apps/leituras", { fixado: true });
  await abrir(page, "apps/leituras");
  await expect(page.locator('#abas a[data-area="apps/leituras"]')).toBeVisible();
  await page.locator("[data-app-menu]").click();
  await page.locator("[data-excluir-app]").click();
  const j = page.locator("#ap-excluir");
  await expect(j).toContainText(".lifeos/apps/leituras/");
  await expect(j).toContainText("leituras/, com 1 nota");
  await expect(j).toContainText("/leituras");
  await expect(j).toContainText("nenhuma rotina");
  await expect(j).toContainText("Memória › Lixeira");
  // cancelar não exclui
  await page.locator(".janela [data-fechar]").last().click();
  expect((await ponte.api("GET", "/api/apps")).apps.map((a: any) => a.slug)).toContain("leituras");
  await page.locator("[data-app-menu]").click();
  await page.locator("[data-excluir-app]").click();
  await page.locator("#ap-excluir-ok").click();
  await expect(page).toHaveURL(/#\/apps$/);
  await expect(page.locator("#toasts")).toContainText("foi para a lixeira");
  await expect(page.locator('#abas a[data-area="apps/leituras"]')).toHaveCount(0);
  await expect(page.locator("#conteudo")).not.toContainText("A fila de livros");
  expect((await ponte.api("GET", "/api/apps")).apps.map((a: any) => a.slug)).not.toContain("leituras");
  expect(existsSync(join(ponte.cofre, ".lifeos/apps/leituras"))).toBe(false);
  expect(existsSync(join(ponte.cofre, "leituras/torto-arado.md"))).toBe(false);
  await abrir(page, "");
  await expect(page.locator('.wd[data-w="app:clima"]')).toBeVisible();
  await expect(page.locator('.wd[data-w="app:leituras"]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.wd[data-w="app:clima"]')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#abas a[data-area="apps/leituras"]')).toHaveCount(0);
});
