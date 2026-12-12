import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Excluir uma rotina e uma skill pela tela (decisão de 30/11/2026: excluir a pedido da pessoa vale, sempre para a
 * lixeira, restaurável em Memória › Lixeira). Portas 7960–7969 (a faixa das escritas otimistas). A ponte sobe isolada
 * (casca-ajuda.ts: `LIFEOS_COFRE` e `LIFEOS_CLAUDE_JSON` temporários), com o cofre vazio (o `cofre-modelo/`) e o motor
 * simulado: nada vai ao Claude.
 *
 *   npx playwright test --config tests/e2e/escritas.config.ts excluir
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7962, { comeco: "vazio" });
});
test.afterAll(async () => {
  await ponte?.fechar();
});

/** Os caminhos guardados na lixeira do cofre (`.lixeira/<id>/item/<nome>`). */
const naLixeira = (nome: string) => {
  const raiz = join(ponte.cofre, ".lixeira");
  if (!existsSync(raiz)) return false;
  return readdirSync(raiz).some((id) => existsSync(join(raiz, id, "item", nome)));
};
const rotinas = async () => ((await ponte.api("GET", "/api/rotinas")).rotinas as Array<{ id: string }>).map((r) => r.id);
const skills = async () => ((await ponte.api("GET", "/api/skills")).skills as Array<{ slug: string }>).map((s) => s.slug);

async function restaurarPelaMemoria(page: Page, caminho: string) {
  await page.goto(`${ponte.url}/?semtour#/memoria`);
  await page.locator("#mem-lixeira").click();
  const item = page.locator(".mem-lixo-i").filter({ hasText: caminho });
  await expect(item).toHaveCount(1);
  await item.locator("[data-restaurar]").click();
  await expect(page.locator(".toast").filter({ hasText: "voltou para" })).toBeVisible();
}

test("excluir uma rotina: some da lista, o YAML vai para a lixeira, e a Lixeira a traz de volta", async ({ page }) => {
  expect(await rotinas()).toContain("diario");
  await abrir(page, ponte, "rotinas/diario");
  await page.click("#rot-mais");
  await page.click('.menu [data-rm="excluir"]');
  const janela = page.locator(".janela");
  await expect(janela).toContainText("A rotina Diário vai para a lixeira. Dá para restaurar em Memória › Lixeira.");
  await janela.locator("#rot-ex-ok").click();
  await expect(page).toHaveURL(/#\/rotinas$/);
  await expect(page.locator(".toast").filter({ hasText: "foi para a lixeira" })).toBeVisible();
  await expect(page.locator('#rot-corpo a[href="#/rotinas/diario"]')).toHaveCount(0);
  await expect(page.locator("#rot-corpo")).toContainText("Resumo do dia");
  // no cofre: o arquivo saiu e está na lixeira; o agendador esqueceu a rotina
  expect(existsSync(join(ponte.cofre, ".lifeos/rotinas/diario.yaml"))).toBe(false);
  expect(naLixeira("diario.yaml")).toBe(true);
  expect(await rotinas()).not.toContain("diario");
  // recarregar não traz de volta
  await page.reload();
  await page.locator("#abas a").first().waitFor();
  await expect(page.locator("#rot-corpo")).toContainText("Resumo do dia");
  await expect(page.locator('#rot-corpo a[href="#/rotinas/diario"]')).toHaveCount(0);

  // restaurar em Memória › Lixeira: o arquivo volta e a rotina aparece na lista
  await restaurarPelaMemoria(page, ".lifeos/rotinas/diario.yaml");
  expect(existsSync(join(ponte.cofre, ".lifeos/rotinas/diario.yaml"))).toBe(true);
  await expect.poll(rotinas).toContain("diario");
  await page.goto(`${ponte.url}/?semtour#/rotinas`);
  await expect(page.locator('#rot-corpo a[href="#/rotinas/diario"]')).toHaveCount(1);
});

test("excluir uma skill: some da lista, a pasta vai para a lixeira, e o Desfazer do aviso a traz de volta", async ({ page }) => {
  expect(await skills()).toContain("compras");
  await abrir(page, ponte, "skills/compras");
  await page.click("#sk-mais");
  await page.click('.menu [data-sm="excluir"]');
  const janela = page.locator(".janela");
  await expect(janela).toContainText("A skill /compras vai para a lixeira. Dá para restaurar em Memória › Lixeira.");
  await janela.locator("#sk-ex-ok").click();
  await expect(page).toHaveURL(/#\/skills$/);
  const aviso = page.locator(".toast").filter({ hasText: "foi para a lixeira" });
  await expect(aviso).toBeVisible();
  await expect(page.locator('#sk-lista a[href="#/skills/compras"]')).toHaveCount(0);
  await expect(page.locator("#sk-lista")).toContainText("/treino");
  expect(existsSync(join(ponte.cofre, ".claude/skills/compras"))).toBe(false);
  expect(naLixeira("compras")).toBe(true);
  expect(await skills()).not.toContain("compras");

  // "Desfazer" no aviso: volta do mesmo jeito que pela Lixeira, e a lista a mostra de novo
  await aviso.locator("[data-desfazer-lixeira]").click();
  await expect(page.locator(".toast").filter({ hasText: "voltou da lixeira" })).toBeVisible();
  await expect(page.locator('#sk-lista a[href="#/skills/compras"]')).toHaveCount(1);
  expect(existsSync(join(ponte.cofre, ".claude/skills/compras/SKILL.md"))).toBe(true);
  expect(naLixeira("compras")).toBe(false);
});

test("excluir uma skill pela Zona de perigo, e restaurar pela Lixeira da Memória", async ({ page }) => {
  await abrir(page, ponte, "skills/rascunho");
  await page.click('#sk-abas [data-aba="config"]');
  await page.click('[data-zona="excluir"]');
  await page.locator(".janela #sk-ex-ok").click();
  await expect(page).toHaveURL(/#\/skills$/);
  await expect(page.locator('#sk-lista a[href="#/skills/rascunho"]')).toHaveCount(0);
  expect(naLixeira("rascunho")).toBe(true);

  await restaurarPelaMemoria(page, ".claude/skills/rascunho");
  expect(existsSync(join(ponte.cofre, ".claude/skills/rascunho/SKILL.md"))).toBe(true);
  await page.goto(`${ponte.url}/?semtour#/skills`);
  await expect(page.locator('#sk-lista a[href="#/skills/rascunho"]')).toHaveCount(1);
});

test("as skills de manutenção não têm o Excluir (e a ponte recusa)", async ({ page }) => {
  for (const nome of ["espelhar-agenda", "espelhar-email", "aplicar-acoes"]) {
    await abrir(page, ponte, `skills/${nome}`);
    await page.click("#sk-mais");
    const item = page.locator('.menu [data-sm="excluir"]');
    await expect(item).toBeDisabled();
    await expect(page.locator(".menu")).toContainText("skill de manutenção");
    await page.click('#sk-abas [data-aba="config"]'); // o clique fora fecha o menu
    await expect(page.locator(".menu")).toHaveCount(0);
    await expect(page.locator('[data-zona="excluir"]')).toBeDisabled();
    await expect(page.locator(".janela")).toHaveCount(0);
  }
  await expect(ponte.api("DELETE", "/api/skills/espelhar-agenda")).rejects.toThrow(/403/);
  expect(existsSync(join(ponte.cofre, ".claude/skills/espelhar-agenda/SKILL.md"))).toBe(true);
});

test("a ponte recusa: a skill volta para a lista, a página fica e o erro é o da ponte", async ({ page }) => {
  await abrir(page, ponte, "skills/treino");
  await page.route("**/api/skills/treino", (r) =>
    r.request().method() === "DELETE"
      ? r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "proibido", mensagem: "/treino é uma skill de teste que a ponte não deixa sair." } }) })
      : r.continue(),
  );
  await page.click("#sk-mais");
  await page.click('.menu [data-sm="excluir"]');
  await page.locator(".janela #sk-ex-ok").click();
  await expect(page.locator(".toast.erro")).toContainText("/treino é uma skill de teste que a ponte não deixa sair.");
  await expect(page).toHaveURL(/#\/skills\/treino$/);
  await expect(page.locator(".janela")).toHaveCount(0);
  expect(existsSync(join(ponte.cofre, ".claude/skills/treino/SKILL.md"))).toBe(true);
  // a lista (em memória, sem recarregar) tem a skill de volta
  await page.evaluate(() => (location.hash = "#/skills"));
  await expect(page.locator('#sk-lista a[href="#/skills/treino"]')).toHaveCount(1);
  await page.unroute("**/api/skills/treino");
});

test("excluída fora desta aba: as listas de rotinas e de skills atualizam pelo SSE", async ({ page }) => {
  await abrir(page, ponte, "rotinas");
  await expect(page.locator('#rot-corpo a[href="#/rotinas/triar-entrada"]')).toHaveCount(1);
  await ponte.api("DELETE", "/api/rotinas/triar-entrada");
  await expect(page.locator('#rot-corpo a[href="#/rotinas/triar-entrada"]')).toHaveCount(0);

  await page.goto(`${ponte.url}/?semtour#/skills`);
  await expect(page.locator('#sk-lista a[href="#/skills/agendar"]')).toHaveCount(1);
  await ponte.api("DELETE", "/api/skills/agendar");
  await expect(page.locator('#sk-lista a[href="#/skills/agendar"]')).toHaveCount(0);
});
