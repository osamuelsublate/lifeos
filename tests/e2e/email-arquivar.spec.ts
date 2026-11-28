// E-mail na caixa de demonstração (sem o Gmail): arquivar grava no cofre e continua arquivado depois de recarregar;
// quando a ponte recusa a ação, a tela desfaz e avisa.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { abrir, linha, naPonte, subirPonteDoEmail, type PonteDoEmail } from "./email-ajuda.ts";

let ponte: PonteDoEmail;
test.beforeAll(async () => {
  ponte = await subirPonteDoEmail(7891);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

function ouvirErros(page: Page) {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("favicon") && erros.push(m.text()));
  return erros;
}

test("arquivar na demonstração e recarregar: continua arquivado", async ({ page }) => {
  const erros = ouvirErros(page);
  await abrir(page, ponte);
  const l = linha(page, "imobiliaria-lar");
  await expect(l).toBeVisible();
  await l.hover();
  await l.locator('[data-um="arquivar"]').click();
  await expect(page.locator("#toasts")).toContainText("Arquivado. Continua em Todos os e-mails.");
  await expect(l).toHaveCount(0);
  // na ponte e no arquivo da demonstração
  expect((await naPonte(ponte, "imobiliaria-lar")).arquivado).toBe(true);
  const demo = JSON.parse(readFileSync(join(ponte.cofre, "email", "demonstracao.json"), "utf8"));
  expect(demo.emails.find((m: { id: string }) => m.id === "imobiliaria-lar").arquivado).toBe(true);
  // recarregar
  await page.reload();
  await page.locator("#gm-folha").waitFor();
  await expect(linha(page, "escola-aurora")).toBeVisible();
  await expect(linha(page, "imobiliaria-lar")).toHaveCount(0);
  // continua em Todos os e-mails
  await page.locator('[data-pasta="todos"]').click();
  await page.fill("#gm-q", "Contrato do apartamento");
  await expect(linha(page, "imobiliaria-lar")).toBeVisible();
  expect(erros).toEqual([]);
});

test("a ponte recusa a ação: a tela desfaz e mostra o aviso", async ({ page }) => {
  await abrir(page, ponte);
  const l = linha(page, "escola-aurora");
  await expect(l).toBeVisible();
  await page.route("**/api/email/acoes", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "conflito", mensagem: "Recusado pelo teste." } }) }));
  await l.hover();
  await l.locator('[data-um="arquivar"]').click();
  await expect(page.locator("#toasts .toast.erro")).toContainText("Recusado pelo teste.");
  await expect(l).toBeVisible();
  expect((await naPonte(ponte, "escola-aurora")).arquivado).toBe(false);
});
