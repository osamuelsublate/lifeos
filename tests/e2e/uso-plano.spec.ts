import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O uso do plano em % (portas 7980–7989): com um motor do Claude de teste (uso-servidor.ts, que responde o `/usage`
 * na forma real e nunca chama o Claude), o widget do Início, Insights e Configurações → Tetos mostram as janelas do
 * plano em %, "o que mais usou nesta semana" em ≈% e nenhum valor em US$ como número principal.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7981, { servidor: "uso-servidor.ts" });
});
test.afterAll(async () => {
  await ponte?.fechar();
});

/** Roda uma execução pela API e espera o % dela chegar (a leitura "depois" é assíncrona). */
async function rodar(pedido: string) {
  const ex = await ponte.api("POST", "/api/execucoes", { pedido });
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${ex.id}`)).estado, { timeout: 60_000 }).toBe("feito");
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${ex.id}`)).pctSemana, { timeout: 15_000 }).toBe(2);
  return ex;
}

test("o widget do Início: as janelas do plano em %, com quando reiniciam, e o que mais usou em ≈%", async ({ page }) => {
  await rodar("/planejar-semana");
  const uso = await ponte.api("GET", "/api/uso");
  expect(uso.limites.origem).toBe("usage");
  const semana = uso.limites.semana.pct;
  await abrir(page, ponte, "");
  const w = page.locator("#ini-uso");
  await expect(w).toContainText("Semana · todos os modelos");
  await expect(w).toContainText(`${semana}%`);
  await expect(w).toContainText("Sessão de 5 h");
  await expect(w).toContainText("reinicia");
  await expect(w).toContainText("do seu plano do Claude, o mesmo que o /usage");
  await expect(w).toContainText("/planejar-semana");
  await expect(w).toContainText("≈2%");
  await expect(w).not.toContainText("US$");
  // outra execução: o widget se refaz sozinho (o recurso `uso` muda quando a medida chega)
  await rodar("/planejar-semana");
  await expect(w).toContainText("≈4%");
  await expect(w).toContainText(`${semana + 2}%`);
});

test("Insights: limites do plano por janela e modelo, o que mais usou na semana, e o % como número principal", async ({ page }) => {
  await abrir(page, ponte, "insights");
  const plano = page.locator("#ins-plano");
  await expect(plano).toContainText("Sessão de 5 horas");
  await expect(plano).toContainText("Semana · Opus");
  await expect(plano).toContainText("7%");
  await expect(plano).toContainText("Semana · Fable");
  await expect(plano).toContainText("reinicia");
  await expect(plano).toContainText("o mesmo que o /usage");
  await expect(page.locator("#ins-semana")).toContainText("/planejar-semana");
  await expect(page.locator("#ins-semana")).toContainText("≈4%");
  await expect(page.locator("#ins-cartoes .ins-valor").first()).toContainText("≈");
  await expect(page.locator("#ins-caras")).toContainText("≈2%");
  await expect(page.locator('[data-tour="ins.gasto"]')).toContainText("% da semana");
  // o US$ só como dado secundário (nos títulos), nunca no texto da tela
  expect(await page.locator("main, #conteudo, body").first().innerText()).not.toContain("US$");
  // "Ler de novo" pede uma leitura agora
  await page.click("#ins-plano-ler");
  await expect(page.locator("#ins-plano-ler")).toContainText("Ler de novo");
});

test("Configurações → Tetos em % da semana: gravado, e com 'pausar' a semana no teto segura a execução", async ({ page }) => {
  await abrir(page, ponte, "config/tetos");
  const corpo = page.locator("#cfg-corpo");
  await expect(corpo).toContainText("% do limite semanal do seu plano do Claude");
  await expect(corpo).toContainText("A semana do plano está em");
  const exec = page.locator('input[data-teto="porExecucaoPct"]');
  await expect(exec).toHaveValue("3");
  await exec.fill("2.5");
  await exec.press("Enter");
  await exec.blur();
  await expect.poll(async () => (await ponte.api("GET", "/api/config/tetos")).porExecucaoPct).toBe(2.5);
  await expect(page.locator('input[data-teto="semanaPct"]')).toHaveValue("80");
  // a semana em 5% com "pausar": a próxima execução não começa
  await ponte.api("PUT", "/api/config/tetos", { semanaPct: 5, aoBater: "pausar" });
  const ex = await ponte.api("POST", "/api/execucoes", { pedido: "uma pergunta" });
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${ex.id}`)).estado, { timeout: 30_000 }).toBe("erro");
  expect((await ponte.api("GET", `/api/execucoes/${ex.id}`)).erro).toContain("A semana do plano já está em");
  await page.reload();
  await expect(page.locator('input[data-teto="semanaPct"]')).toHaveValue("5");
  await expect(page.locator('[data-seg-t="aoBater"] button.on')).toHaveText("Pausar e avisar");
  await ponte.api("PUT", "/api/config/tetos", { semanaPct: 80, aoBater: "avisar" });
});
