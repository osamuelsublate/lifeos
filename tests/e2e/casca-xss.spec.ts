import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Texto que vem do Claude nunca vira HTML: uma notificação com `<img onerror>` (o que uma rotina sob injeção mandaria
 * por `mcp__lifeos__notificar`) aparece como texto no sino, no aviso e no aviso do sistema, e o script não roda.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7854);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const ISCA = '<img src=x onerror=window.__xss=1>';

function notificar(txt: string, rota: string | null = "entregas") {
  // direto no SQLite da ponte: POST /api/notificacoes/teste não aceita texto (a forma é a mesma de Notificacoes.criar)
  const db = new DatabaseSync(join(ponte.dados, "lifeos.db"));
  try {
    db.prepare("INSERT INTO notificacoes (txt, rota, tipo, quando, lida) VALUES (?, ?, ?, ?, 0)").run(txt, rota, "entrega", Date.now());
  } finally {
    db.close();
  }
}

test("uma notificação com HTML do Claude aparece como texto no sino, sem rodar script", async ({ page }) => {
  notificar(`<b>Resultado ${ISCA}</b><br>resumo <script>window.__xss=2</script> <a href="javascript:window.__xss=3">clique</a>`);
  notificar("Só texto " + ISCA, "javascript:window.__xss=4");
  await abrir(page, ponte);
  await page.locator("#btn-notif").click();
  const menu = page.locator(".menu");
  await expect(menu).toContainText(`Resultado ${ISCA}`);
  await expect(menu).toContainText("Só texto <img src=x");
  // só <b> e <br> passam; nada de img, script ou link de fora
  expect(await menu.locator("img, script, a[href^='javascript'], [onerror]").count()).toBe(0);
  await expect(menu.locator("b", { hasText: "Resultado" })).toHaveCount(1);
  for (const a of await menu.locator("a").all()) expect(await a.getAttribute("href")).toMatch(/^#\//);
  await menu.locator("a").first().hover();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});

test("o título de uma entrega com HTML vira texto no aviso da casca", async ({ page }) => {
  await abrir(page, ponte);
  // a mesma entrada no evento SSE `entrega` que a ponte manda: a casca escapa o título no toast
  await page.evaluate(async (isca) => {
    const { loja } = await import("/assets/loja.js");
    loja.avisar("entrega", { id: "999", entrega: { titulo: `Plano ${isca}`, resumo: isca } });
  }, ISCA);
  await expect(page.locator(".toast").last()).toContainText(`Plano ${ISCA}`);
  expect(await page.locator(".toast img").count()).toBe(0);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});
