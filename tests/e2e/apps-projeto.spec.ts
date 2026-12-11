// O app de projeto no navegador (docs/apps-projeto.md; portas 8040–8049): a barra com o estado de cada processo, o
// iframe do app web, Ligar (o POST e o SSE até ligado), o erro com as últimas linhas do log, a gaveta dos logs, o
// túnel (sem o ngrok, a instrução; ligado, a URL pública com "copiar"), o ponto de estado na lista de Apps e o widget
// do Início (a rota `widget` do app, ou o cartão com o estado), nos dois temas e no celular.
//
// A ponte do teste é a de verdade com uma camada de mentira para os processos e o túnel (apps-projeto-servidor.ts):
// cofre vazio numa pasta temporária, `LIFEOS_CLAUDE_JSON` temporário, motor simulado. O "app web" é um servidor HTTP
// de verdade na porta 8042. Os prints vão para `tests/saida/apps-projeto/`.
//
//   npx playwright test --config tests/e2e/apps-projeto.config.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test, type Frame, type Locator, type Page } from "@playwright/test";
import { subirPonteDeApps, type PonteDeApps } from "./apps-ajuda.ts";
import { pastaDeSaida } from "./_comum.ts";

const PORTA = 8040;
const PORTA_APP = PORTA + 2;
const URL_APP = `http://127.0.0.1:${PORTA_APP}/`;
const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals";
const PRINTS = pastaDeSaida("apps-projeto");

let ponte: PonteDeApps;
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "dark" });
test.setTimeout(3 * 60 * 1000);

const gravar = (caminho: string, texto: string) => {
  const p = join(ponte.cofre, caminho);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, texto);
};

test.beforeAll(async () => {
  test.setTimeout(3 * 60 * 1000);
  ponte = await subirPonteDeApps(PORTA, { comeco: "vazio", servidor: "apps-projeto-servidor.ts", env: { LIFEOS_TESTE_PORTA_APP: String(PORTA_APP) } });
  gravar(".lifeos/apps/criativos/app.yaml", `nome: Criativos
slug: criativos
icone: video
categoria: Trabalho
descricao: "Baixa, corta e legenda os vídeos da semana."
pasta: criativos/
pasta_criada: true
skill: /criativos
tela:
  - bloco: botao-skill
    rotulo: "Rodar /criativos"
    skill: /criativos
`);
  gravar("criativos/fila.md", "---\ntitulo: Fila\n---\n");
});
test.afterAll(async () => {
  await ponte?.fechar();
});

/** Troca o estado de mentira (e a ponte manda o SSE `app-projeto`). */
const mudar = (mudar: Record<string, unknown>) => ponte.api("POST", "/api/teste/projeto", { mudar });
const ligado = (nome: string) => ({ nome, estado: "ligado", erro: null, desde: new Date().toISOString(), pid: 4000 + nome.length });
/** Volta ao começo: os dois processos ligados, túnel desligado, sem ngrok, com widget. */
const repor = () => mudar({ processos: [ligado("web"), ligado("api")], tunel: { processo: "api", estado: "desligado", url: null, erro: null }, ngrok: { instalado: false, autenticado: false }, widget: true });
const pedidos = async (): Promise<Array<{ metodo: string; caminho: string; corpo: any }>> => ponte.api("GET", "/api/teste/pedidos");

async function abrir(page: Page, rota: string) {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor({ timeout: 60000 });
}
const quadro = async (page: Page, sel: string): Promise<Frame> => {
  const h = await page.locator(sel).elementHandle({ timeout: 30000 });
  const f = await h!.contentFrame();
  if (!f) throw new Error(`sem documento em ${sel}`);
  return f;
};
/** O print, depois das animações de entrada e da troca de tema. */
async function print(alvo: Page | Locator, nome: string, inteira = false) {
  const page = "page" in alvo ? alvo.page() : alvo;
  await page.waitForTimeout(500);
  await (alvo as Page).screenshot({ path: PRINTS + nome, ...(inteira ? { fullPage: true } : {}) });
}
async function tema(page: Page, t: "claro" | "escuro") {
  if ((await page.locator("html").getAttribute("data-tema")) !== t) {
    // no celular o botão do tema fica no menu "Você": troca direto, como ele faz
    if (await page.locator("#btn-tema").isVisible()) await page.click("#btn-tema");
    else await page.evaluate((x) => { document.documentElement.dataset.tema = x; }, t);
  }
  await expect(page.locator("html")).toHaveAttribute("data-tema", t);
}

test("ligado: a barra com um ponto por processo e o app no iframe, com o sandbox do contrato", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  await repor();
  await abrir(page, "apps/criativos");
  const c = page.locator("#conteudo");
  await expect(c.locator("h1")).toContainText("Criativos");
  await expect(c.locator(".pj-geral")).toHaveText("Ligado");
  await expect(c.locator(".pj-proc")).toHaveCount(2);
  await expect(c.locator('.pj-proc[data-pj-proc="web"]')).toHaveAttribute("data-estado", "ligado");
  await expect(c.locator('.pj-proc[data-pj-proc="api"]')).toContainText(`:${PORTA_APP + 1}`);
  // nada dos blocos: a tela é o app
  await expect(c.locator(".colunas")).toHaveCount(0);
  const iframe = c.locator("iframe.pj-tela");
  await expect(iframe).toHaveAttribute("sandbox", SANDBOX);
  await expect(iframe).toHaveAttribute("src", URL_APP);
  const f = await quadro(page, "#conteudo iframe.pj-tela");
  await expect(f.locator("#app-criativos h1")).toHaveText("Criativos");
  // o iframe ocupa a altura útil (até perto do fim da janela)
  const caixa = (await iframe.boundingBox())!;
  expect(caixa.y + caixa.height).toBeGreaterThan(900 - 120);
  expect(caixa.height).toBeGreaterThan(500);
  // abrir em nova aba e Desligar / Reiniciar (ligado não mostra Ligar)
  await expect(c.locator('[data-pj="abrir"]')).toHaveAttribute("href", URL_APP);
  await expect(c.locator('[data-pj="abrir"]')).toHaveAttribute("target", "_blank");
  await expect(c.locator('.pj-acoes [data-pj="desligar"]')).toBeVisible();
  await expect(c.locator('.pj-acoes [data-pj="reiniciar"]')).toBeVisible();
  await expect(c.locator('.pj-acoes [data-pj="ligar"]')).toHaveCount(0);
  await print(page, "ligado-escuro.png");
  // o tema do LifeOS chega ao app por postMessage
  await tema(page, "claro");
  await expect.poll(() => f.evaluate(() => (window as any).temaRecebido)).toBe("claro");
  await print(page, "ligado-claro.png");
  // o painel ⓘ mostra os processos e a pasta do código
  await c.locator('[data-vista="info"]').click();
  await expect(c.locator("#ap-vista-info")).toContainText("/home/teste/lifeos-apps/criativos");
  await expect(c.locator("#ap-vista-info")).toContainText("o processo web");
  await c.locator('[data-vista="info"]').click();
  // um processo: o menu com ligar, desligar e reiniciar só ele
  await c.locator('.pj-proc[data-pj-proc="api"]').click();
  await expect(page.locator(".menu")).toContainText("Reiniciar api");
  await page.locator('.menu [data-pj-m="reiniciar"]').click();
  await expect.poll(async () => (await pedidos()).some((p) => p.caminho.endsWith("/projeto/reiniciar") && p.corpo?.processo === "api")).toBe(true);
  await expect(c.locator('.pj-proc[data-pj-proc="api"]')).toHaveAttribute("data-estado", "ligado", { timeout: 10000 });
  // Ajustar com o Claude continua
  await c.locator('[data-vista="ajustar"]').click();
  await expect(page.locator("#chat-in")).toHaveValue("Ajustar o app Criativos: ");
  expect(erros).toEqual([]);
});

test("desligado: o estado vazio com Ligar; o clique faz o POST e o SSE leva até o app no ar", async ({ page }) => {
  await repor();
  await abrir(page, "apps/criativos");
  const c = page.locator("#conteudo");
  await expect(c.locator("iframe.pj-tela")).toHaveCount(1);
  // a ponte desligou (o SSE): a tela vira o estado vazio, sem recarregar
  await mudar({ processos: [{ nome: "web", estado: "desligado", pid: null, desde: null }, { nome: "api", estado: "desligado", pid: null, desde: null }] });
  await expect(c.locator('[data-pj-vazio="desligado"]')).toBeVisible();
  await expect(c.locator("iframe.pj-tela")).toHaveCount(0);
  await expect(c.locator(".pj-geral")).toHaveText("Desligado");
  await expect(c.locator('[data-pj="abrir"]')).toHaveAttribute("aria-disabled", "true");
  await expect(c.locator('.pj-proc[data-estado="desligado"]')).toHaveCount(2);
  await print(page, "desligado-escuro.png");
  await tema(page, "claro");
  await print(page, "desligado-claro.png");
  await tema(page, "escuro");
  // Ligar: o POST, depois "ligando" e, pelo SSE, o app no ar
  const antes = (await pedidos()).length;
  await c.locator('[data-pj-vazio="desligado"] [data-pj="ligar"]').click();
  await expect.poll(async () => (await pedidos()).slice(antes).filter((p) => p.metodo === "POST").map((p) => p.caminho)).toEqual(["/api/apps/criativos/projeto/ligar"]);
  await expect(c.locator(".pj-geral")).toHaveText(/Ligando|Ligado/);
  await expect(c.locator("iframe.pj-tela")).toHaveAttribute("src", URL_APP, { timeout: 10000 });
  await expect(c.locator(".pj-geral")).toHaveText("Ligado");
  // Desligar pela barra também faz o POST
  await c.locator('.pj-acoes [data-pj="desligar"]').click();
  await expect(c.locator('[data-pj-vazio="desligado"]')).toBeVisible();
  expect((await pedidos()).some((p) => p.caminho.endsWith("/projeto/desligar"))).toBe(true);
});

test("erro: o motivo, as últimas linhas do log e Tentar de novo", async ({ page }) => {
  await repor();
  await abrir(page, "apps/criativos");
  const c = page.locator("#conteudo");
  await mudar({
    processos: [{ nome: "web", estado: "erro", erro: `A porta ${PORTA_APP} está ocupada por outro programa.`, pid: null, desde: null }],
    logs: [{ processo: "web", texto: `Error: listen EADDRINUSE: address already in use 127.0.0.1:${PORTA_APP}`, fluxo: "err" }],
  });
  const erro = c.locator('[data-pj-vazio="erro"]');
  await expect(erro).toBeVisible();
  await expect(erro).toContainText("está ocupada por outro programa");
  await expect(erro.locator(".pj-erro-log .pj-l.err").last()).toContainText("EADDRINUSE");
  await expect(c.locator(".pj-geral")).toHaveText("Com erro");
  await print(page, "erro-escuro.png");
  await tema(page, "claro");
  await print(page, "erro-claro.png");
  await erro.locator('[data-pj="reiniciar"]').click();
  await expect.poll(async () => (await pedidos()).some((p) => p.caminho.endsWith("/projeto/reiniciar") && !p.corpo?.processo)).toBe(true);
  await expect(c.locator("iframe.pj-tela")).toBeVisible({ timeout: 10000 });
  // pedir ao Claude para consertar: o chat já vem com o erro
  await mudar({ processos: [{ nome: "web", estado: "erro", erro: "saiu com o código 1", pid: null, desde: null }] });
  await c.locator('[data-pj="consertar"]').click();
  await expect(page.locator("#chat-in")).toHaveValue(/^Ajustar o app Criativos: o processo web parou com erro \(saiu com o código 1\)/);
});

test("logs: a gaveta abre com as linhas ao vivo, separa por processo e marca os erros", async ({ page }) => {
  await repor();
  await abrir(page, "apps/criativos");
  const c = page.locator("#conteudo");
  await c.locator('.pj-acoes [data-pj="logs"]').click();
  const g = c.locator("#pj-logs");
  await expect(g).toBeVisible();
  await expect(c.locator('.pj-acoes [data-pj="logs"]')).toHaveAttribute("aria-expanded", "true");
  await expect(g).toContainText("Uvicorn running");
  await expect(g.locator(".pj-l.err").first()).toContainText("ffmpeg demorou");
  // ao vivo: linhas novas chegam sem clicar em nada
  const conta = () => g.locator(".pj-l", { hasText: "GET /saude" }).count();
  const n0 = await conta();
  await expect.poll(conta, { timeout: 10000 }).toBeGreaterThan(n0);
  // as duas lado a lado: o app continua à vista
  await expect(c.locator("iframe.pj-tela")).toBeVisible();
  await print(page, "logs-escuro.png");
  // só o processo web
  await g.locator('[data-pj-filtro="web"]').click();
  await expect(g.locator('[data-pj-filtro="web"]')).toHaveAttribute("aria-pressed", "true");
  await expect(g).toContainText("VITE");
  await expect(g.locator(".pj-l", { hasText: "Uvicorn" })).toHaveCount(0);
  expect((await pedidos()).some((p) => p.caminho.endsWith("/projeto/logs") && p.corpo?.processo === "web")).toBe(true);
  await tema(page, "claro");
  await print(page, "logs-claro.png");
  // fecha no ×
  await g.locator('[data-pj="logs-fechar"]').click();
  await expect(g).toBeHidden();
});

test("Internet: sem o ngrok, a instrução com os comandos; com ele, o túnel liga e mostra a URL pública com copiar", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ponte.url });
  await repor();
  await abrir(page, "apps/criativos");
  const c = page.locator("#conteudo");
  await c.locator('[data-pj="internet"]').click();
  const net = c.locator("#pj-net");
  await expect(net.locator('[data-pj-ngrok="sem-ngrok"]')).toBeVisible();
  await expect(net).toContainText("falta o ngrok");
  await expect(net.locator("code", { hasText: "ngrok config add-authtoken <seu-token>" })).toBeVisible();
  await expect(net.locator('a[href="https://dashboard.ngrok.com/get-started/your-authtoken"]')).toHaveText("painel do ngrok");
  await expect(net.locator('a[href="https://ngrok.com/download"]')).toBeVisible();
  await print(page, "sem-ngrok-escuro.png");
  await tema(page, "claro");
  await print(page, "sem-ngrok-claro.png");
  await tema(page, "escuro");
  // copiar o comando
  await net.locator('[data-pj-copiar="ngrok config add-authtoken <seu-token>"]').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("ngrok config add-authtoken <seu-token>");
  // instalou, falta autenticar (o SSE traz o estado novo): o passo de instalar some
  await mudar({ ngrok: { instalado: true, autenticado: false } });
  await expect(net.locator('[data-pj-ngrok="sem-token"]')).toBeVisible();
  await expect(net).toContainText("falta autenticar");
  await expect(net.locator("code", { hasText: "snap install" })).toHaveCount(0);
  // autenticou (o SSE de novo): o botão de ligar o túnel aparece
  await mudar({ ngrok: { instalado: true, autenticado: true } });
  await expect(net.locator('[data-pj-tunel="desligado"]')).toBeVisible();
  await net.locator('[data-pj="tunel-ligar"]').click();
  await expect.poll(async () => (await pedidos()).filter((p) => p.caminho.endsWith("/projeto/tunel")).map((p) => p.corpo)).toEqual([{ ligar: true }]);
  await expect(net.locator('[data-pj-tunel="ligado"]')).toBeVisible({ timeout: 10000 });
  await expect(net.locator("[data-pj-url]")).toHaveText("https://criativos-teste.ngrok-free.app");
  await expect(c.locator('[data-pj="internet"] .pj-ponto.e-ligado')).toHaveCount(1);
  await net.locator('[data-pj-copiar="https://criativos-teste.ngrok-free.app"]').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("https://criativos-teste.ngrok-free.app");
  await expect(page.locator(".toast", { hasText: "Endereço copiado." })).toBeVisible();
  await print(page, "tunel-ligado-escuro.png");
  await tema(page, "claro");
  await print(page, "tunel-ligado-claro.png");
  // tirar da internet
  await net.locator('[data-pj="tunel-desligar"]').click();
  await expect(net.locator('[data-pj-tunel="desligado"]')).toBeVisible();
  expect((await pedidos()).filter((p) => p.caminho.endsWith("/projeto/tunel")).map((p) => p.corpo)).toEqual([{ ligar: true }, { ligar: false }]);
});

test("a lista de Apps e o Início: o ponto de estado e o widget mudam pelo SSE", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  await repor();
  await abrir(page, "apps");
  const item = page.locator(".apps-item", { hasText: "Criativos" });
  await expect(item.locator('.pj-ponto-lista[data-pj-estado="ligado"]')).toBeVisible();
  await mudar({ processos: [{ nome: "api", estado: "erro", erro: "saiu com o código 1" }] });
  await expect(item.locator('.pj-ponto-lista[data-pj-estado="erro"]')).toBeVisible();
  await item.locator(".pj-ponto-lista").scrollIntoViewIfNeeded();
  await print(page.locator("#ap-grade"), "lista-escuro.png");
  await tema(page, "claro");
  await print(page.locator("#ap-grade"), "lista-claro.png");
  await tema(page, "escuro");
  await page.locator('#ap-vista button[data-v="lista"]').click();
  await expect(item).toContainText("Com erro");
  await page.locator('#ap-vista button[data-v="cartoes"]').click();
  await repor();
  await expect(item.locator('.pj-ponto-lista[data-pj-estado="ligado"]')).toBeVisible();

  // o Início: com `widget`, a rota do app num iframe (com o tema)
  await abrir(page, "");
  const w = page.locator('[data-w="app:criativos"]');
  await expect(w).toBeVisible({ timeout: 20000 });
  await w.scrollIntoViewIfNeeded();
  const fw = w.locator("iframe.wd-pj-frame");
  await expect(fw).toHaveAttribute("sandbox", SANDBOX);
  await expect(fw).toHaveAttribute("src", `${URL_APP}widget?tema=escuro`);
  const f = await quadro(page, '[data-w="app:criativos"] iframe.wd-pj-frame');
  await expect(f.locator("#widget-criativos")).toContainText("12");
  await print(w, "widget-iframe-escuro.png");
  await tema(page, "claro");
  await expect(fw).toHaveAttribute("src", `${URL_APP}widget?tema=claro`);
  await print(w, "widget-iframe-claro.png");
  // sem `widget`: o cartão com o estado e o botão de abrir
  await mudar({ widget: false });
  await expect(w.locator('.wd-pj[data-pj-widget="ligado"]')).toBeVisible();
  await expect(w.locator(".wd-pj-procs li")).toHaveCount(2);
  await expect(w.locator('a[href="#/apps/criativos"]', { hasText: "Abrir" })).toBeVisible();
  await print(w, "widget-cartao-claro.png");
  // desligou: o cartão mostra Ligar, e o clique faz o POST
  await mudar({ processos: [{ nome: "web", estado: "desligado", pid: null, desde: null }, { nome: "api", estado: "desligado", pid: null, desde: null }] });
  await expect(w.locator('.wd-pj[data-pj-widget="desligado"]')).toBeVisible();
  await tema(page, "escuro");
  await print(w, "widget-cartao-desligado-escuro.png");
  const antes = (await pedidos()).length;
  await w.locator('[data-pj-w="ligar"]').click();
  await expect.poll(async () => (await pedidos()).slice(antes).map((p) => p.caminho)).toContain("/api/apps/criativos/projeto/ligar");
  await expect(w.locator('.wd-pj[data-pj-widget="ligado"]')).toBeVisible({ timeout: 10000 });
  await print(page, "inicio-escuro.png");
  expect(erros).toEqual([]);
});

test("no celular: a barra quebra em linhas, o app ocupa a tela e os logs sobem como folha", async ({ browser }) => {
  await repor();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "dark", hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await abrir(page, "apps/criativos");
  const c = page.locator("#conteudo");
  await expect(c.locator("iframe.pj-tela")).toBeVisible();
  // nada passa da largura da tela
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(390);
  await print(page, "celular-escuro.png");
  await c.locator('.pj-acoes [data-pj="logs"]').click();
  await expect(c.locator("#pj-logs")).toBeVisible();
  await expect(c.locator("#pj-logs")).toContainText("Uvicorn");
  await print(page, "celular-logs-escuro.png");
  await c.locator('[data-pj="logs-fechar"]').click();
  await tema(page, "claro");
  await c.locator('[data-pj="internet"]').click();
  await expect(c.locator('[data-pj-ngrok="sem-ngrok"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await print(page, "celular-internet-claro.png", true);
  await ctx.close();
});
