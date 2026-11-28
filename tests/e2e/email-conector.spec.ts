// E-mail e o conector do Gmail. Sem ele: a faixa "Conecte o Gmail no Claude" e a caixa de demonstração, usável.
// Com ele: cada ação fica "pendente" até o lote /aplicar-acoes confirmar; se o Gmail recusar, a tela desfaz e avisa.
import { expect, test } from "@playwright/test";
import { abrir, linha, naPonte, subirPonteDoEmail } from "./email-ajuda.ts";

test("sem conector, a faixa aparece e a caixa de demonstração continua usável", async ({ page }) => {
  const ponte = await subirPonteDoEmail(7894);
  try {
    await abrir(page, ponte);
    const faixa = page.locator(".gm-faixa");
    await expect(faixa).toContainText("Conecte o Gmail no Claude: claude.ai → Configurações → Conectores");
    await expect(faixa.locator('a[href="#/config/conectores"]')).toBeVisible();
    // usável: a estrela muda e fica
    const l = linha(page, "escola-aurora");
    await l.locator("[data-estrela]").click();
    await expect(l.locator("[data-estrela]")).toHaveText("★");
    expect((await naPonte(ponte, "escola-aurora")).estrela).toBe(true);
    await expect(page.locator(".gm-et.pend")).toHaveCount(0); // sem fila: nada pendente
  } finally {
    await ponte.fechar();
  }
});

test("com o Gmail: pendente até a fila confirmar; a falha desfaz com o aviso", async ({ page }) => {
  const ponte = await subirPonteDoEmail(7895, { gmail: true });
  try {
    ponte.controlar({ atraso: 2500 });
    await abrir(page, ponte);
    await expect(linha(page, "escola-aurora")).toBeVisible();
    await expect(page.locator(".gm-faixa")).toHaveCount(0);
    // arquivar: sai da lista na hora e fica pendente até o "Gmail" confirmar
    const l = linha(page, "escola-aurora");
    await l.hover();
    await l.locator('[data-um="arquivar"]').click();
    await expect(l).toHaveCount(0);
    await expect(page.locator(".gm-sinc")).toBeVisible();
    await expect(page.locator(".gm-sinc")).toHaveCount(0, { timeout: 15000 });
    const acoes = (await ponte.api("GET", "/api/acoes")).acoes as Array<{ op: string; alvo: string; estado: string }>;
    expect(acoes.find((a) => a.op === "email.arquivar" && a.alvo === "escola-aurora")?.estado).toBe("aplicada");
    expect((await naPonte(ponte, "escola-aurora")).arquivado).toBe(true);
    // a estrela: o "Gmail" recusa; a tela desfaz e avisa
    ponte.controlar({ falhar: ["email.estrela"], atraso: 500 });
    const m = linha(page, "marina-proposta");
    await m.locator("[data-estrela]").click();
    await expect(m.locator("[data-estrela]")).toHaveText("★");
    await expect(m.locator(".gm-et.pend")).toBeVisible();
    await expect(page.locator("#toasts .toast.erro")).toContainText("Não deu para mudar a estrela", { timeout: 15000 });
    await expect(m.locator("[data-estrela]")).toHaveText("☆");
    await expect(m.locator(".gm-et.pend")).toHaveCount(0);
    expect((await naPonte(ponte, "marina-proposta")).estrela).toBe(false);
  } finally {
    await ponte.fechar();
  }
});
