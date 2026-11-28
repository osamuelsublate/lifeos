// E-mail: adiar com o seletor de data. O e-mail sai da caixa, vai para Adiados com a data da volta, e fica assim
// depois de recarregar (a ponte guarda a volta).
import { expect, test } from "@playwright/test";
import { abrir, linha, naPonte, subirPonteDoEmail, type PonteDoEmail } from "./email-ajuda.ts";

let ponte: PonteDoEmail;
test.beforeAll(async () => {
  ponte = await subirPonteDoEmail(7892);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const localISO = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);

test("adiar para uma data escolhida", async ({ page }) => {
  await abrir(page, ponte, "email/escola-aurora");
  await expect(page.locator(".gm-assunto")).toContainText("Confirmação de presença");
  await page.locator("#gm-adiar-ler").click();
  const quando = new Date();
  quando.setDate(quando.getDate() + 10);
  quando.setHours(9, 30, 0, 0);
  await page.locator("#gm-adiar-quando").fill(localISO(quando));
  await page.locator('.menu [data-ate="escolher"]').click();
  await expect(page).toHaveURL(/#\/email$/);
  await expect(page.locator("#toasts")).toContainText("Adiado para");
  await expect(linha(page, "escola-aurora")).toHaveCount(0);
  const e = await naPonte(ponte, "escola-aurora");
  expect(e.adiado).toBeTruthy();
  expect(Math.abs(e.adiadoAte - quando.getTime())).toBeLessThan(60e3);
  // recarregar: continua em Adiados, com o relógio e a data
  await page.reload();
  await page.locator("#gm-folha").waitFor();
  await page.locator('[data-pasta="adiados"]').click();
  await expect(linha(page, "escola-aurora").locator(".gm-adiado")).toContainText("09:30");
  // a ponte não deixa passar de um ano
  await expect(ponte.api("POST", "/api/email/acoes", { acao: "adiar", ids: ["marina-proposta"], ate: Date.now() + 400 * 864e5 })).rejects.toThrow(/um ano/);
});

test("adiar pela linha: amanhã, 08:00", async ({ page }) => {
  await abrir(page, ponte);
  const l = linha(page, "marina-proposta");
  await l.hover();
  await l.locator('[data-um="adiar"]').click();
  await page.locator(".menu button", { hasText: "Amanhã" }).click();
  await expect(page.locator("#toasts")).toContainText("Adiado para amanhã, 08:00");
  await expect(l).toHaveCount(0);
  expect((await naPonte(ponte, "marina-proposta")).adiado).toBe("amanhã, 08:00");
});
