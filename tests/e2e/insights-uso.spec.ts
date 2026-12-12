import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Insights ligado à ponte (frente uso, insights e configurações; portas 7940–7949): os números saem das execuções
 * guardadas, em % do plano; com o motor simulado não há plano para ler, e as janelas ficam vazias, com o motivo.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7942);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("os agregados reais: uma execução nova aparece nos números, no gráfico e em quem mais usa", async ({ page }) => {
  await abrir(page, ponte, "insights");
  await expect(page.locator("#ins-pulso")).toContainText("execuç");
  const antes = (await ponte.api("GET", "/api/uso?periodo=7")).numeros.execucoes;
  const ex = await ponte.api("POST", "/api/execucoes", { pedido: "/planejar-semana" });
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${ex.id}`)).estado, { timeout: 60_000 }).toBe("feito");
  const uso = await ponte.api("GET", "/api/uso?periodo=7");
  expect(uso.numeros.execucoes).toBe(antes + 1);
  expect(uso.rotulo).toBe("estimativa");
  // a tela se refaz sozinha (o recurso `uso` muda quando a execução termina)
  await expect(page.locator("#ins-cartoes")).toContainText(`${antes + 1}`, { timeout: 15_000 });
  await expect(page.locator("#ins-fluxos")).toContainText("/planejar-semana");
  await expect(page.locator('[data-tour="ins.gasto"]')).toContainText("% da semana");
  await expect(page.locator("#ins-caras")).toContainText(`#${ex.id}`);
  // o período muda os números
  await page.click('#ins-periodo [data-p="30"]');
  await expect(page.locator("#ins-pulso")).toContainText("últimos 30 dias");
});

test("sem leitura do plano (o motor simulado), as janelas ficam vazias, com o motivo", async ({ page }) => {
  await abrir(page, ponte, "insights");
  const plano = page.locator("#ins-plano");
  await expect(plano).toContainText("Sessão de 5 horas");
  await expect(plano).toContainText("—");
  await expect(plano).toContainText("sem leitura ainda");
  await expect(plano).toContainText("motor de demonstração");
  // nenhuma janela com %: o único número com % é o limiar do aviso do sino ("passar de 80%")
  expect(String(await plano.textContent()).replace(/passar de \d+(,\d+)?%/, "")).not.toMatch(/\d+%/);
  const estado = await ponte.api("GET", "/api/estado");
  expect(estado.uso.limites.sessao.pct).toBeNull();
  const naLoja = await page.evaluate(() => window.__lifeos!.loja.estado?.uso?.limites?.sessao?.pct ?? null);
  expect(naLoja).toBeNull();
});
