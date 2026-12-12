import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O onboarding na casca (onda 7.5), numa ponte de teste (motor simulado, cofre de demonstração, porta 8250): as
 * boas-vindas da primeira visita, o tour da tela (botão e tecla `?`, setas e Esc), o tour completo e o mapa, os
 * primeiros passos e a captura rápida (tecla `c`). Sem erro no console.
 *
 *   npx playwright test --config tests/e2e/casca.config.ts casca-onboarding
 */

test.describe.configure({ mode: "serial" });
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  execFileSync(process.execPath, [join(RAIZ, "casca", "construir-se-preciso.mjs")], { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000 });
  ponte = await subirPonte(8250);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

function vigiarConsole(page: Page) {
  const erros: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") erros.push(m.text());
  });
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}

test("a primeira visita abre as boas-vindas, e o tour da tela anda pelas regiões", async ({ page }) => {
  const erros = vigiarConsole(page);
  await page.goto(`${ponte.url}/#/entregas`);
  const bv = page.locator(".janela .bv");
  await expect(bv).toContainText("Bem-vindo ao");
  await expect(bv).toContainText("Modo de demonstração");
  expect(await page.evaluate(() => localStorage.getItem("lifeos-visto"))).toBe("1");
  await page.locator("#bv-tour").click();
  await expect(bv).toHaveCount(0);

  // a apresentação lista as regiões à vista; depois, uma por vez, com a luz e o cartão
  const card = page.locator(".tour-card");
  await expect(card).toContainText("Agora vamos falar desta página");
  await expect(card.locator("h2")).toHaveText("Entregas");
  const n = await card.locator(".tour-lista li").count();
  expect(n).toBeGreaterThan(3);
  await page.keyboard.press("ArrowRight");
  await expect(card.locator(".tour-passo")).toContainText(`1 de ${n}`);
  await expect(card.locator("dt", { hasText: "Você faz" })).toBeVisible();
  await expect(page.locator(".tour-luz")).toBeVisible();
  const caixa = await page.locator(".tour-luz").boundingBox();
  expect(caixa!.width).toBeGreaterThan(4);
  await card.locator('[data-t="prox"]').click();
  await expect(card.locator(".tour-passo")).toContainText(`2 de ${n}`);
  await page.keyboard.press("ArrowLeft");
  await expect(card.locator(".tour-passo")).toContainText(`1 de ${n}`);
  // o cartão cabe na janela
  const c = (await card.boundingBox())!;
  const v = page.viewportSize()!;
  expect(c.x >= 0 && c.y >= 0 && c.x + c.width <= v.width && c.y + c.height <= v.height).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour")).toHaveCount(0);

  // recarregar não abre as boas-vindas de novo; a tecla ? abre o tour da tela
  await page.reload();
  await page.locator("#abas a").first().waitFor();
  await page.waitForTimeout(1200);
  await expect(page.locator(".janela .bv")).toHaveCount(0);
  await page.locator("#conteudo").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("?");
  await expect(page.locator(".tour-card h2")).toHaveText("Entregas");
  await page.locator('.tour-card [data-t="fechar"]').first().click();
  await expect(page.locator(".tour")).toHaveCount(0);
  // o passo "tour" ficou marcado nos primeiros passos
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lifeos-passos") || "{}").tour)).toBe(1);
  expect(erros).toEqual([]);
});

test("cada tela do roteiro tem tour, e as regiões dele existem na tela", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, ponte);
  const roteiro = await page.evaluate(() => window.lifeosTour!.roteiro());
  expect(roteiro.length).toBe(40);
  const casca = await page.evaluate(() => window.lifeosTour!.casca().regioes.length);
  expect(casca).toBeGreaterThan(10);
  const semTour: string[] = [];
  const vazios: string[] = [];
  for (const cap of roteiro) {
    if (cap.id === "casca") continue;
    await page.evaluate((r) => (location.hash = "#/" + r), cap.rota);
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => {
      const t = window.lifeosTour!.pagina();
      if (!t) return null;
      const vis = (s: string) => {
        try {
          const e = document.querySelector(s);
          if (!e) return false;
          const b = e.getBoundingClientRect();
          return b.width > 4 && b.height > 4;
        } catch {
          return false;
        }
      };
      return { total: t.regioes.length, aVista: t.regioes.filter((x) => vis(x.sel)).length };
    });
    if (!r) semTour.push(cap.id);
    else if (r.aVista < 1) vazios.push(`${cap.id} (${r.total})`);
  }
  expect(semTour, "telas sem tour").toEqual([]);
  expect(vazios, "telas sem nenhuma região à vista").toEqual([]);
  expect(erros).toEqual([]);
});

test("o tour completo: o mapa, começar, pular telas e pausar", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, ponte);
  await page.locator("#btn-eu").click();
  await page.locator("#m-guia").click();
  const mapa = page.locator("#guia-mapa-l");
  await expect(mapa).toBeVisible();
  await expect(mapa.locator(".guia-cap")).toHaveCount(40);
  await page.locator("#guia-ir").click();
  // o capítulo 1 é o da casca (topo, abas, chat), no Início
  const card = page.locator(".tour-card");
  await expect(card.locator(".guia-faixa")).toContainText("tela 1 de 40");
  await expect(card.locator("h2")).toContainText("O LifeOS em todas as telas");
  await card.locator('[data-t="pular"]').click();
  await expect(card.locator(".guia-faixa")).toContainText("tela 2 de 40");
  await card.locator('[data-t="pular"]').click();
  // o capítulo 3 abre a semana da Agenda
  await expect(page).toHaveURL(/#\/agenda\/semana$/);
  await expect(card.locator(".guia-faixa")).toContainText("tela 3 de 40", { timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(page.locator(".toast")).toContainText("Tour completo pausado na tela 3 de 40");
  const g = await page.evaluate(() => JSON.parse(localStorage.getItem("lifeos-tour-completo") || "{}"));
  expect(g.k).toBe(2);
  expect(g.vistos).toEqual(["casca", "inicio"]);
  expect(erros).toEqual([]);
});

test("a captura rápida (tecla c) guarda na caixa de entrada", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, ponte);
  await page.locator("#conteudo").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("c");
  await expect(page.locator("#cap-txt")).toBeFocused();
  await page.locator("#cap-txt").fill("comprar pilhas para o controle");
  await page.keyboard.press("Control+Enter");
  await expect(page.locator(".toast")).toContainText("Guardado na caixa de entrada");
  await expect
    .poll(async () => JSON.stringify(await ponte.api("GET", "/api/entrada").catch(() => null)), { timeout: 10_000 })
    .toContain("comprar pilhas");
  expect(erros).toEqual([]);
});
