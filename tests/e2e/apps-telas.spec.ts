// A aba Apps no navegador, ligada à ponte (porta 7920; a origem isolada na 8920): só apps plugin e apps em
// planejamento (docs/08-apps.md). A lista com os dois apps em planejamento (sem nenhum manifesto de notas), a tela de
// um deles (a etapa da entrevista e o "Continuar a entrevista", que abre o /spec-plan), fixar no menu e continuar
// fixado depois de recarregar, um endereço de app que não existe e o "Promover a app" de um artefato (o /spec-plan com
// o artefato como ponto de partida). Nada de Docker: os apps em planejamento não têm container.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { abrir as abrirNa, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";
import { APPS_DE_TESTE } from "./apps-planejamento.ts";

let ponte: PonteDeTeste;
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
test.setTimeout(3 * 60 * 1000);

test.beforeAll(async () => {
  test.setTimeout(3 * 60 * 1000);
  ponte = await subirPonte(7920, { apps: APPS_DE_TESTE });
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const abrir = (page: Page, rota: string) => abrirNa(page, ponte, rota);

test("a lista mostra só os apps em planejamento e a ajuda fala do padrão novo", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  const r = await ponte.api("GET", "/api/apps");
  expect(r.apps.map((a: { slug: string }) => a.slug).sort()).toEqual(["leituras", "plantas"]);
  expect(r.apps.every((a: { tipo: string; estado: string }) => a.tipo === "plugin" && a.estado === "planejamento")).toBe(true);
  await abrir(page, "apps");
  const grade = page.locator("#ap-grade");
  await expect(grade.locator(".apps-item:not(.apps-novo)")).toHaveCount(2);
  await expect(page.locator("#ap-conta")).toHaveText("2");
  await expect(grade.locator(".apps-item", { hasText: "Leituras" })).toContainText("em planejamento · etapa 3 de 7");
  await expect(grade.locator(".apps-item", { hasText: "Plantas" })).toContainText("em planejamento · etapa 1 de 7");
  await expect(page.locator("#ap-invalidos")).toBeEmpty();
  // nada do jeito antigo: notas, pasta, skills, manifesto
  const texto = await page.locator("#conteudo").innerText();
  for (const x of ["notas em", "manifesto", "Finanças", "Treino"]) expect(texto).not.toContain(x);
  await page.click("#ap-ajuda");
  const ajuda = page.locator("#ap-ajuda-corpo");
  await expect(ajuda).toContainText("Uma API e um banco só dele");
  await expect(ajuda).toContainText("Um container");
  await expect(ajuda).toContainText("/spec-plan");
  await expect(ajuda).not.toContainText("pasta de notas");
  expect(erros).toEqual([]);
});

test("a tela de um app em planejamento: a etapa e o Continuar a entrevista abre o /spec-plan", async ({ page }) => {
  await abrir(page, "apps/leituras");
  const c = page.locator("#conteudo");
  await expect(c.locator("h1")).toContainText("Leituras");
  await expect(c.locator("[data-planejamento]").first()).toHaveText("em planejamento");
  await expect(c.locator('[data-tour="app.planejamento"]')).toContainText("A entrevista parou na etapa 3 de 7: Telas e ações.");
  await expect(c.locator('[data-tour="app.plano"]')).toContainText("O plano aparece aqui quando a entrevista chegar na etapa 7.");
  await c.locator("[data-continuar]").click();
  await expect(page.locator("#chat-in")).toHaveValue("/spec-plan Leituras ");
});

test("fixar no menu, recarregar e continuar fixado; soltar também fica", async ({ page }) => {
  await abrir(page, "apps");
  await page.locator(".apps-item", { hasText: "Plantas" }).hover();
  await page.click('[data-fixar="plantas"]');
  await expect(page.locator('#abas a[data-area="apps/plantas"]')).toBeVisible();
  await expect.poll(() => JSON.parse(readFileSync(join(ponte.cofre, ".lifeos/preferencias.json"), "utf8")).apps_fixados).toEqual(["plantas"]);
  await page.reload();
  await expect(page.locator('#abas a[data-area="apps/plantas"]')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('[data-fixar="plantas"]')).toHaveAttribute("aria-pressed", "true");
  // a aba fixada abre o app e fica acesa
  await page.click('#abas a[data-area="apps/plantas"]');
  await expect(page).toHaveURL(/#\/apps\/plantas$/);
  await expect(page.locator("#conteudo h1")).toContainText("Plantas");
  await abrir(page, "apps");
  await page.locator(".apps-item", { hasText: "Plantas" }).hover();
  await page.click('[data-fixar="plantas"]');
  await expect(page.locator('#abas a[data-area="apps/plantas"]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#ap-grade .apps-item").first()).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#abas a[data-area="apps/plantas"]')).toHaveCount(0);
});

test("um endereço de app que não existe (o Finanças de notas saiu)", async ({ page }) => {
  await abrir(page, "apps/financas");
  await expect(page.locator('[data-tour="app.naoexiste"]')).toContainText("Esse app não existe");
  await expect((await fetch(`${ponte.url}/api/apps/financas`, { headers: { "X-LifeOS-Token": ponte.token } })).status).toBe(404);
});

test("Promover a app num artefato abre o /spec-plan com o artefato como ponto de partida", async ({ page }) => {
  await abrir(page, "memoria/artefatos/lisboa-em-14-dias/artefato.md");
  await page.locator("#art-mais").click();
  await page.locator('.menu [data-m="app"]').click();
  const chat = page.locator("#chat-in");
  await expect(chat).toHaveValue(/^\/spec-plan Lisboa em 14 dias: um app a partir do artefato "Lisboa em 14 dias" \(artefatos\/lisboa-em-14-dias\/\)/);
});
