// E-mail: o conteúdo é de terceiros. Um e-mail com <img onerror>, <script>, <iframe> e link javascript: no corpo, no
// assunto e no remetente não executa nada, não busca nada de fora, e a tela mostra "imagens bloqueadas".
import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { abrir, linha, subirPonteDoEmail, type PonteDoEmail } from "./email-ajuda.ts";

let ponte: PonteDoEmail;
test.beforeAll(async () => {
  ponte = await subirPonteDoEmail(7896);
  const f = join(ponte.cofre, "email", "demonstracao.json");
  const d = JSON.parse(readFileSync(f, "utf8"));
  d.emails.unshift({
    id: "ataque",
    de: "Ataque <img src=x onerror=window.__xss='de'>",
    end: "mal@exemplo.com",
    assunto: "Oi <script>window.__xss='assunto'</script><img src=x onerror=window.__xss='assunto2'>",
    trecho: "<b onmouseover=window.__xss='trecho'>passe o mouse</b><img src=x onerror=alert(1)>",
    grupo: "precisa",
    hora: "09:00",
    dia: "hoje",
    lido: false,
    feito: false,
    arquivado: false,
    quando: new Date().toISOString(),
    resumo: "<img src=x onerror=window.__xss='resumo'>",
    corpo: [
      '<p>Olá!</p><script>window.__xss="corpo"</script><img src="https://rastreio.exemplo.com/p.gif" onerror="window.__xss=\'img\'">',
      '<iframe srcdoc="<script>parent.__xss=1</script>"></iframe><a href="javascript:window.__xss=\'link\'">clique aqui</a>',
      "texto puro <img src=x onerror=alert('corpo')> no fim",
    ],
    rascunho: "Oi <img src=x onerror=window.__xss='rascunho'>",
  });
  writeFileSync(f, JSON.stringify(d));
});
test.afterAll(async () => {
  await ponte?.fechar();
});

test("um e-mail com <img onerror> e <script> não executa nada", async ({ page }) => {
  const dialogos: string[] = [];
  const deFora: string[] = [];
  page.on("dialog", (d) => {
    dialogos.push(d.message());
    void d.dismiss();
  });
  page.on("request", (r) => {
    if (!r.url().startsWith(ponte.url) && !r.url().startsWith("data:")) deFora.push(r.url());
  });
  await abrir(page, ponte);
  const l = linha(page, "ataque");
  await expect(l).toBeVisible();
  await expect(l).toContainText("<script>");
  await l.hover();
  await l.locator(".gm-txt").hover();
  await l.click();
  await expect(page).toHaveURL(/#\/email\/ataque$/);
  await expect(page.locator(".gm-corpo")).toContainText("Olá!");
  await expect(page.locator(".gm-corpo")).toContainText("clique aqui");
  await expect(page.locator(".gm-bloq")).toContainText("Imagens bloqueadas");
  await expect(page.locator(".gm-assunto")).toContainText("<script>");
  await expect(page.locator(".gm-resumo")).toContainText("<img src=x onerror=");
  await expect(page.locator("#cv-rasc")).toContainText("onerror");
  await page.locator(".gm-corpo").hover();
  await page.waitForTimeout(800);
  const html = await page.evaluate(() => ({
    xss: (window as unknown as { __xss?: unknown }).__xss ?? null,
    elementos: document.querySelectorAll("#gm-folha img, #gm-folha script, #gm-folha iframe, #gm-folha [onerror], #gm-folha [onmouseover], #gm-folha a[href^='javascript']").length,
  }));
  expect(html).toEqual({ xss: null, elementos: 0 });
  expect(dialogos).toEqual([]);
  expect(deFora.filter((u) => u.includes("exemplo.com"))).toEqual([]);
});
