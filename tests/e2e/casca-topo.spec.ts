import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O topo e o título do Início: sem o "+" (criar) e o "?" no topo, sem a barra de botões no título do Início, e o
 * ícone de grade "Arrumar os widgets" no topo, só no Início. Os atalhos `?` (tour) e `c` (captura) continuam.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7857);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("o topo não tem mais o + nem o ?, e o Início começa direto nos widgets (sem a saudação)", async ({ page }) => {
  await abrir(page, ponte);
  await expect(page.locator("#btn-novo")).toHaveCount(0);
  await expect(page.locator("#btn-ajuda")).toHaveCount(0);
  // a ordem do topo: grade (só no Início), notificações, tema, perfil
  const ids = await page.locator(".topo-acoes > button").evaluateAll((bs) => bs.map((b) => b.id));
  expect(ids).toEqual(["btn-widgets", "btn-notif", "btn-tema", "btn-eu"]);
  // o "Boa tarde · segunda, 30 de novembro · nenhuma entrega nova" saiu: só ocupava espaço (pedido de 30/11)
  await expect(page.locator("#wgrade")).toBeVisible();
  await expect(page.locator(".heroi")).toHaveCount(0);
  await expect(page.locator("#ini-ola")).toHaveCount(0);
  await expect(page.locator("#conteudo")).not.toContainText(/Bom dia|Boa tarde|Boa noite/);
  await expect(page.locator("#conteudo")).not.toContainText("Planejar a semana");
  await expect(page.locator("#conteudo button", { hasText: "Pedir ao Claude" })).toHaveCount(0);
});

test("o ícone Arrumar os widgets só aparece no Início e abre a janela Widgets do Início", async ({ page }) => {
  await abrir(page, ponte);
  const grade = page.locator("#btn-widgets");
  await expect(grade).toBeVisible();
  await expect(grade).toHaveAttribute("title", "Arrumar os widgets");
  await expect(grade).toHaveClass(/btn-ic/);
  await expect(grade.locator("svg")).toHaveCount(1);
  // mesmo tamanho dos outros botões-ícone do topo
  const [g, n] = await Promise.all([grade.boundingBox(), page.locator("#btn-notif").boundingBox()]);
  expect(g && n && Math.round(g.width) === Math.round(n.width) && Math.round(g.height) === Math.round(n.height)).toBe(true);

  await grade.click();
  const janela = page.locator(".wd-janela");
  await expect(janela).toBeVisible();
  await expect(janela).toContainText("Widgets do Início");
  // desmarcar e marcar de novo vale na hora, como antes
  const caixa = janela.locator('input[data-wid="diario"]');
  await caixa.uncheck();
  await expect(page.locator('#wgrade .wd[data-w="diario"]')).toHaveCount(0);
  await caixa.check();
  await expect(page.locator('#wgrade .wd[data-w="diario"]')).toHaveCount(1);
  await janela.locator("[data-fechar]").last().click();
  await expect(janela).toHaveCount(0);

  // tirar um widget pelo ⋯: o aviso aponta para o ícone do topo
  await page.locator('#wgrade .wd[data-w="diario"] .wd-menu').click();
  await page.locator(".menu button", { hasText: "Tirar do Início" }).click();
  await expect(page.locator(".toast").last()).toContainText("Arrumar os widgets");

  // nas outras áreas ele some; ao voltar ao Início, volta
  for (const rota of ["agenda", "entregas", "memoria", "apps", "rota-que-nao-existe"]) {
    await page.goto(`${ponte.url}/?semtour#/${rota}`);
    await expect(grade).toBeHidden();
  }
  await page.goto(`${ponte.url}/?semtour#/`);
  await expect(grade).toBeVisible();
  // a janela de antes não volta sozinha depois de trocar de tela (o Início desliga o ouvinte ao sair)
  await page.goto(`${ponte.url}/?semtour#/agenda`);
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("lifeos:widgets")));
  await expect(page.locator(".wd-janela")).toHaveCount(0);
});

test("a tecla ? continua abrindo o tour da página, e a tecla c a captura", async ({ page }) => {
  await abrir(page, ponte);
  await page.keyboard.press("?");
  await expect(page.locator(".tour").first()).toBeVisible();
  // o tour do Início descreve o ícone do topo, e não os botões que saíram
  const regioes = await page.evaluate(async () => (await import("/assets/onboarding.js")).tourDaPagina().regioes.map((r: { sel: string; titulo: string }) => r.sel + " " + r.titulo));
  expect(regioes.some((r: string) => r.startsWith("#btn-widgets"))).toBe(true);
  expect(regioes.join(" | ")).not.toMatch(/Planejar a semana|Pedir ao Claude|inicio\.personalizar/);
  const casca = await page.evaluate(async () => (await import("/assets/onboarding.js")).tourDaCasca().regioes.map((r: { sel: string }) => r.sel));
  expect(casca).toContain("#btn-widgets");
  expect(casca).not.toContain("#btn-novo");
  expect(casca).not.toContain("#btn-ajuda");
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour")).toHaveCount(0);

  await page.keyboard.press("c");
  await expect(page.locator(".captura")).toBeVisible();
  await page.keyboard.press("Escape");
});
