import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Configurações e o Guia de estilo na casca (onda 7.5; porta 8252): todas as seções abrem sem erro; o fuso, o aviso
 * do uso do plano, o modelo padrão do chat, o domínio fixo do ngrok e o horário de silêncio ficam gravados; a Zona de
 * perigo só age com a palavra digitada; a ponte recusa liberar o que pede aprovação e a tela volta; o Guia mostra os
 * tokens e troca o tema.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(8252);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const SECOES = ["geral", "aparencia", "conectores", "permissoes", "modelos", "uso", "notificacoes", "servidor", "perigo"];

test("cada seção abre (pelo menu também), com o título e sem erro no console", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("favicon") && erros.push(m.text()));
  await abrir(page, ponte, "config/uso");
  await expect(page).toHaveTitle(/^Uso do plano · Configurações · LifeOS$/);
  await abrir(page, ponte, "config");
  await expect(page.locator(".cfg-tit h1")).toHaveText("Geral");
  await expect(page).toHaveTitle(/^Configurações · LifeOS$/);
  await expect(page.locator('select[data-g="fuso"]')).toBeVisible();
  for (const s of SECOES) {
    await page.click(`.cfg-menu a[href="#/config/${s}"]`);
    await expect(page.locator(`#cfg-corpo[data-tour="cfg.${s}"]`)).toBeVisible();
    await expect(page.locator("#cfg-corpo .vazio .gira")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator("#cfg-corpo")).not.toContainText("Não deu para ler");
    await expect(page.locator(".cfg-menu a.on")).toHaveAttribute("href", `#/config/${s}`);
  }
  await expect(page).toHaveTitle(/Zona de perigo · Configurações · LifeOS/);
  // o perfil leva a Configurações
  await page.click("#btn-eu");
  await page.click('.menu a[href="#/config"]');
  await expect(page.locator(".cfg-tit h1")).toHaveText("Geral");
  expect(erros).toEqual([]);
});

test("mudar o fuso e recarregar: continua o escolhido", async ({ page }) => {
  await abrir(page, ponte, "config/geral");
  const fuso = page.locator('select[data-g="fuso"]');
  await expect(fuso).toHaveValue("America/Sao_Paulo");
  await fuso.selectOption("America/Manaus");
  await expect(page.locator(".toasts")).toContainText("Manaus", { timeout: 10_000 });
  await expect.poll(async () => (await ponte.api("GET", "/api/config/geral")).fuso).toBe("America/Manaus");
  await page.reload();
  await expect(page.locator('select[data-g="fuso"]')).toHaveValue("America/Manaus");
  expect((await ponte.api("GET", "/api/estado")).fuso).toBe("America/Manaus");
  await ponte.api("PUT", "/api/config/geral", { fuso: "America/Sao_Paulo" });
});

test("o nome do sistema e o horário de silêncio gravam ao sair do campo", async ({ page }) => {
  await abrir(page, ponte, "config/geral");
  const nome = page.locator('input[data-g="nome"]');
  await nome.fill("Minha Vida");
  await nome.press("Enter");
  await expect.poll(async () => (await ponte.api("GET", "/api/config/geral")).nome).toBe("Minha Vida");
  await page.fill('[data-sil="inicio"]', "22:00");
  await page.fill('[data-sil="fim"]', "07:30");
  await page.locator('[data-sil="fim"]').blur();
  await expect.poll(async () => (await ponte.api("GET", "/api/config/notificacoes")).silencio).toEqual({ inicio: "22:00", fim: "07:30" });
  await abrir(page, ponte, "config/notificacoes");
  await expect(page.locator('[data-tour="cfg.notificacoes.silencio"]')).toContainText("das 22:00 às 07:30");
  await ponte.api("PUT", "/api/config/geral", { nome: "LifeOS" });
});

test("mudar o aviso da semana do plano: gravado, no Insights e depois de recarregar; Insights sem tetos", async ({ page }) => {
  await abrir(page, ponte, "config/uso");
  const aviso = page.locator('input[data-uso="avisarEmPct"]');
  await expect(aviso).toHaveValue("80");
  await aviso.fill("65");
  await aviso.press("Enter");
  await aviso.blur();
  await expect.poll(async () => (await ponte.api("GET", "/api/config/uso")).avisarEmPct).toBe(65);
  expect((await ponte.api("GET", "/api/estado")).uso.avisoPct).toBe(65);
  await page.reload();
  await expect(page.locator('input[data-uso="avisarEmPct"]')).toHaveValue("65");
  await abrir(page, ponte, "insights");
  await expect(page.locator("#ins-plano-aviso")).toContainText("65%");
  await expect(page.locator("#ins-tetos")).toHaveCount(0);
});

test("o modelo padrão do chat: Opus sem escolha; trocar vale no chat e fica gravado", async ({ page }) => {
  await abrir(page, ponte, "config/modelos");
  const padrao = page.locator("#cfg-padrao");
  await expect(padrao).toHaveValue("opus");
  await expect(page.locator("#chat-modelo")).toHaveText("Opus");
  await padrao.selectOption("sonnet");
  await expect(page.locator(".toasts")).toContainText("Modelo padrão do chat: Sonnet");
  await expect.poll(async () => (await ponte.api("GET", "/api/config/modelos")).padrao).toBe("sonnet");
  await page.evaluate(() => (location.hash = "#/"));
  await expect(page.locator("#chat-modelo")).toHaveText("Sonnet");
  await page.reload();
  await expect(page.locator("#chat-modelo")).toHaveText("Sonnet");
  await ponte.api("PUT", "/api/config/modelos", { padrao: "opus" });
});

test("o domínio fixo do ngrok fica gravado (e vazio volta ao sem domínio)", async ({ page }) => {
  await abrir(page, ponte, "config/servidor");
  const dom = page.locator("#cfg-dominio");
  await expect(dom).toBeVisible();
  await dom.fill("meu-teste.ngrok-free.app");
  await dom.press("Enter");
  await expect(page.locator(".toasts")).toContainText("meu-teste.ngrok-free.app");
  await expect.poll(async () => (await ponte.api("GET", "/api/servidor?claude=0")).dominioDoTunel).toBe("meu-teste.ngrok-free.app");
  await page.reload();
  await expect(page.locator("#cfg-dominio")).toHaveValue("meu-teste.ngrok-free.app");
  await page.fill("#cfg-dominio", "");
  await page.locator("#cfg-dominio").blur();
  await expect.poll(async () => (await ponte.api("GET", "/api/servidor?claude=0")).dominioDoTunel ?? null).toBeNull();
  await expect(page.locator("#cfg-fila")).toContainText("rodando");
});

test("a Zona de perigo pede a palavra digitada antes de apagar", async ({ page }) => {
  await ponte.api("POST", "/api/notificacoes/teste");
  const antes = (await ponte.api("GET", "/api/notificacoes")).length;
  expect(antes).toBeGreaterThan(0);
  await abrir(page, ponte, "config/perigo");
  await page.click('[data-perigo="apagar-dados"]');
  const conf = page.locator("#cfg-conf");
  await expect(conf).toBeDisabled();
  await page.fill("#cfg-palavra", "sim");
  await expect(conf).toBeDisabled();
  // Cancelar não apaga nada
  await page.click(".janela [data-fechar]");
  await expect(page.locator(".janela")).toHaveCount(0);
  expect((await ponte.api("GET", "/api/notificacoes")).length).toBe(antes);
  // a ponte também confere a palavra
  const r = await fetch(`${ponte.url}/api/servidor/perigo`, { method: "POST", headers: { "X-LifeOS-Token": ponte.token, "Content-Type": "application/json" }, body: JSON.stringify({ acao: "apagar-dados", confirmacao: "ok" }) });
  expect(r.status).toBe(400);
  // com a palavra, apaga e recarrega
  await page.click('[data-perigo="apagar-dados"]');
  await page.fill("#cfg-palavra", "apagar");
  await expect(page.locator("#cfg-conf")).toBeEnabled();
  await page.click("#cfg-conf");
  await expect.poll(async () => (await ponte.api("GET", "/api/notificacoes")).length, { timeout: 15_000 }).toBe(0);
  expect((await ponte.api("GET", "/api/arvore")) ?? null).not.toBeNull();
});

test("permissões: a ponte recusa liberar o que pede aprovação, e a tela volta ao que era", async ({ page }) => {
  await abrir(page, ponte, "config/permissoes");
  await page.fill("#cfg-perm-r", "mcp__lifeos__publicar_artefato");
  await page.selectOption("#cfg-perm-v", "livre");
  await page.click("#cfg-perm-add");
  await expect(page.locator(".toasts")).toContainText("revisão de privacidade", { timeout: 10_000 });
  await expect(page.locator('[data-perm="mcp__lifeos__publicar_artefato"]')).toHaveCount(0);
  await expect(page.locator(".cfg-perms tr", { hasText: "Edit(/.git/**)" })).toContainText("sempre bloqueado");
});

test("Aparência: o tema troca pela prévia; o movimento das cenas 3D grava; o link leva ao Guia de estilo", async ({ page }) => {
  await abrir(page, ponte, "config/aparencia");
  const tema = () => page.evaluate(() => document.documentElement.dataset.tema);
  const outro = (await tema()) === "escuro" ? "claro" : "escuro";
  await page.click(`[data-tema-k="${outro}"]`);
  expect(await tema()).toBe(outro);
  await expect(page.locator(`[data-tema-k="${outro}"]`)).toHaveClass(/on/);
  await page.click('[data-tour="cfg.aparencia.movimento"] .cfg-chave');
  await expect.poll(async () => (await ponte.api("GET", "/api/config/aparencia")).movimento).toBe(false);
  expect(await page.evaluate(() => document.documentElement.dataset.movimento)).toBe("parado");
  await page.reload();
  await page.locator(".cfg-temas").waitFor();
  // ao abrir o LifeOS (qualquer tela), a aparência guardada vale assim que a loja hidrata
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.movimento), { timeout: 15_000 }).toBe("parado");
  await page.click('[data-tour="cfg.aparencia.movimento"] .cfg-chave');
  await expect.poll(async () => (await ponte.api("GET", "/api/config/aparencia")).movimento).toBe(true);
  await page.click('a[href="#/guia"]');
  await expect(page.locator(".titulo-pag h1")).toHaveText("Guia de estilo");
});

test("o Guia de estilo: os tokens com o valor do tema, as seções, o kit na origem isolada e a troca de tema", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  await abrir(page, ponte, "guia");
  for (const s of ["cores", "tipografia", "espacos", "raios", "sombras", "componentes"]) await expect(page.locator(`[data-tour="guia.${s}"]`)).toBeVisible();
  const marca = page.locator('[data-valor="marca"]');
  const antes = await marca.textContent();
  expect(antes).toMatch(/^#/);
  await expect(page.locator(".guia-kit-frame")).toHaveAttribute("src", new RegExp(`^${ponte.artefatos}/apps/_kit/guia/\\?tema=`));
  const atual = await page.evaluate(() => document.documentElement.dataset.tema);
  const outro = atual === "escuro" ? "claro" : "escuro";
  await page.click(`#guia-tema [data-tema-k="${outro}"]`);
  await expect(page.locator(`#guia-tema [data-tema-k="${outro}"]`)).toHaveClass(/on/);
  await expect(marca).not.toHaveText(antes!);
  await expect(page).toHaveTitle(/^Guia de estilo · Configurações · LifeOS$/);
  expect(erros).toEqual([]);
});
