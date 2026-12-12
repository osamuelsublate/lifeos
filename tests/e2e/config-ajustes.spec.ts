import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Configurações ligadas à ponte (frente uso, insights e configurações; portas 7940–7949): o fuso e o aviso do uso do
 * plano ficam gravados e sobrevivem ao recarregar; a Zona de perigo só age com a palavra digitada.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7944);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("mudar o fuso e recarregar: continua o escolhido", async ({ page }) => {
  await abrir(page, ponte, "config/geral");
  const fuso = page.locator('select[data-g="fuso"]');
  await expect(fuso).toHaveValue("America/Sao_Paulo");
  await fuso.selectOption("America/Manaus");
  await expect(page.locator("#toasts")).toContainText("Manaus", { timeout: 10_000 });
  await expect.poll(async () => (await ponte.api("GET", "/api/config/geral")).fuso).toBe("America/Manaus");
  await page.reload();
  await page.locator('select[data-g="fuso"]').waitFor();
  await expect(page.locator('select[data-g="fuso"]')).toHaveValue("America/Manaus");
  expect((await ponte.api("GET", "/api/estado")).fuso).toBe("America/Manaus");
  // volta, para não mexer no resto
  await ponte.api("PUT", "/api/config/geral", { fuso: "America/Sao_Paulo" });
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
  // as notas do cofre ficam
  expect((await ponte.api("GET", "/api/arvore")) ?? null).not.toBeNull();
});

test("permissões: a ponte recusa liberar o que pede aprovação, e a tela volta ao que era", async ({ page }) => {
  await abrir(page, ponte, "config/permissoes");
  await page.fill("#cfg-perm-r", "mcp__lifeos__publicar_artefato");
  await page.selectOption("#cfg-perm-v", "livre");
  await page.click("#cfg-perm-add");
  await expect(page.locator("#toasts")).toContainText("revisão de privacidade", { timeout: 10_000 });
  await expect(page.locator('[data-perm="mcp__lifeos__publicar_artefato"]')).toHaveCount(0);
  // a proteção do LifeOS não tem lista: fica travada
  await expect(page.locator(".cfg-perms tr", { hasText: "Edit(/.git/**)" })).toContainText("sempre bloqueado");
});
