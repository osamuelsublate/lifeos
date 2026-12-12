import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O E-mail da casca nova (onda 7.4) em `/nova/#/email`, numa ponte de teste (motor simulado, cofre de demonstração com a
 * caixa de demonstração, porta 9673): a página é a nova (React, sem o iframe da compatibilidade), abre um e-mail da
 * lista e mostra o corpo, arquivar vale na ponte, e o rascunho não manda nada sem o clique em Enviar (o clique é o ok).
 * Sem erro no console.
 *
 *   npx playwright test --config tests/e2e/casca.config.ts casca-email
 *
 * Com `CASCA_PRINTS=<pasta>`, guarda os prints da antiga e da nova (caixa e leitura) para comparar.
 */

test.describe.configure({ mode: "serial" });
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  execFileSync(process.execPath, [join(RAIZ, "casca", "construir-se-preciso.mjs")], { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000 });
  ponte = await subirPonte(9673);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

function vigiarConsole(page: Page) {
  const erros: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") erros.push(m.text());
  });
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}

async function abrir(page: Page, rota = "email") {
  await page.goto(`${ponte.url}/nova/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor();
  await expect(page.locator("#gm-app")).toBeVisible();
}

/** Os e-mails da caixa de entrada, pela ponte. */
async function caixaDeEntrada(): Promise<any[]> {
  const r = await ponte.api("GET", "/api/email?pasta=entrada&porPagina=200");
  return r.emails;
}

test("a caixa abre na página nova, sem a compatibilidade, e um e-mail abre com o corpo", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page);
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  await expect(page.locator('#abas a[data-area="email"]')).toHaveClass(/on/);
  await expect(page.locator(".gm-pasta.on")).toContainText("Caixa de entrada");
  await expect(page.locator(".gm-abas .gm-aba").first()).toContainText("Precisa de você");
  await expect(page.locator(".gm-faixa")).toContainText("caixa de demonstração");

  const primeira = page.locator(".gm-linha[data-m]").first();
  await expect(primeira).toBeVisible();
  const id = (await primeira.getAttribute("data-m"))!;
  const assunto = (await primeira.locator(".gm-txt b").innerText()).trim();
  const detalhe = await ponte.api("GET", `/api/email/${encodeURIComponent(id)}`);
  await primeira.click();
  await expect(page).toHaveURL(new RegExp(`#/email/${encodeURIComponent(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  await expect(page.locator(".gm-assunto")).toContainText(assunto);
  await expect(page.locator(".gm-resumo")).toContainText("Resumo do Claude");
  const trecho = String((detalhe.corpo?.[0] ?? detalhe.trecho) || "").split("\n")[0]!.replace(/<[^>]*>/g, "").trim().slice(0, 30);
  await expect(page.locator(".gm-corpo")).toContainText(trecho);
  // a trilha mostra o remetente
  await expect(page.locator("#trilha")).toContainText(detalhe.de);
  // abrir marca como lido, na ponte
  await expect.poll(async () => (await ponte.api("GET", `/api/email/${encodeURIComponent(id)}`)).lido).toBe(true);

  // voltar para a caixa e trocar de aba e de pasta
  await page.locator('.gm-barra a[title="Voltar para a caixa"]').click();
  await expect(page).toHaveURL(/#\/email$/);
  await page.locator('.gm-aba[data-aba="pessoal"]').click();
  await expect(page.locator(".gm-aba.on")).toContainText("Pessoal");
  await page.locator('.gm-pasta[data-pasta="todos"]').click();
  await expect(page.locator(".gm-tit-pasta")).toHaveText("Todos os e-mails");
  await page.locator('.gm-pasta[data-pasta="entrada"]').click();
  expect(erros).toEqual([]);
});

test("arquivar um e-mail vale na ponte, e o rascunho só sai no clique em Enviar", async ({ page }) => {
  const erros = vigiarConsole(page);
  const envios: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/email/enviar")) envios.push(r.postData() || "");
  });
  await abrir(page);
  const lista = await caixaDeEntrada();

  // arquivar pela ação rápida da linha
  const alvo = lista.find((m) => m.grupo === "precisa") ?? lista[0];
  const linha = page.locator(`.gm-linha[data-m="${alvo.id}"]`);
  await page.locator(`.gm-aba[data-aba="${alvo.grupo}"]`).click();
  await linha.hover();
  await linha.locator('[data-um="arquivar"]').click();
  await expect(page.locator(".toast")).toContainText("Arquivado");
  await expect(linha).toHaveCount(0);
  await expect.poll(async () => (await ponte.api("GET", `/api/email/${encodeURIComponent(alvo.id)}`)).arquivado).toBe(true);

  // um e-mail com rascunho pronto: abrir, editar o rascunho, trocar a variante… nada é enviado
  const comRascunho = lista.find((m) => m.rascunho && m.id !== alvo.id && m.grupo !== "news");
  expect(comRascunho, "a caixa de demonstração tem um e-mail com rascunho").toBeTruthy();
  await page.goto(`${ponte.url}/nova/?semtour#/email/${encodeURIComponent(comRascunho.id)}`);
  const ed = page.locator("#cv-rasc");
  await expect(ed).toBeVisible();
  await ed.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Até logo.");
  await expect(ed).toContainText("Até logo.");
  await page.waitForTimeout(800);
  expect(envios).toEqual([]);
  expect((await ponte.api("GET", `/api/email/${encodeURIComponent(comRascunho.id)}`)).respondido ?? false).toBe(false);

  // a janela de escrever: fechar descarta, nada sai
  await page.locator("#gm-escrever").click();
  await page.locator("#gm-j-para").fill("alguem@exemplo.com");
  await page.locator("#gm-j-txt").fill("rascunho que não vai");
  await page.locator('.gm-janela [data-j="x"]').click();
  await expect(page.locator(".gm-janela")).toHaveCount(0);
  expect(envios).toEqual([]);

  // o clique em Enviar é o ok: sai uma vez, com o texto editado, em resposta ao e-mail
  await page.locator('[data-a="enviar"]').click();
  await expect(page.locator(".gm-resp")).toContainText("Enviado");
  expect(envios).toHaveLength(1);
  const corpo = JSON.parse(envios[0]!);
  expect(corpo.em_resposta_a).toBe(comRascunho.id);
  expect(corpo.corpo).toContain("Até logo.");
  expect(erros).toEqual([]);
});

test("o corpo de um e-mail é só texto: HTML vira texto e as imagens ficam bloqueadas", async ({ page }) => {
  const erros = vigiarConsole(page);
  const lista = await caixaDeEntrada();
  const m = lista[0];
  await page.route(`**/api/email/${encodeURIComponent(m.id)}`, async (rota) => {
    const r = await rota.fetch();
    const d = await r.json();
    d.corpo = ['<p>Olá!</p><script>window.__xss="corpo"</script><img src="https://rastreio.exemplo.com/p.gif" onerror="window.__xss=1">', "texto <b onmouseover=window.__xss=2>puro</b>"];
    d.resumo = "<img src=x onerror=window.__xss=3>";
    await rota.fulfill({ response: r, json: d });
  });
  await abrir(page, `email/${encodeURIComponent(m.id)}`);
  await expect(page.locator(".gm-corpo")).toContainText("Olá!");
  await expect(page.locator(".gm-bloq")).toContainText("Imagens bloqueadas (1)");
  await expect(page.locator(".gm-resumo")).toContainText("<img src=x onerror=");
  await page.locator(".gm-corpo").hover();
  const r = await page.evaluate(() => ({
    xss: (window as unknown as { __xss?: unknown }).__xss ?? null,
    n: document.querySelectorAll("#gm-folha img, #gm-folha script, #gm-folha [onerror], #gm-folha [onmouseover]").length,
  }));
  expect(r).toEqual({ xss: null, n: 0 });
  expect(erros).toEqual([]);
});

test("prints da antiga e da nova (com CASCA_PRINTS)", async ({ page }) => {
  const pasta = process.env.CASCA_PRINTS;
  test.skip(!pasta, "só com CASCA_PRINTS");
  mkdirSync(pasta!, { recursive: true });
  const id = (await caixaDeEntrada()).find((m) => m.rascunho)?.id;
  for (const [nome, base] of [
    ["antiga", "/?semtour"],
    ["nova", "/nova/?semtour"],
  ] as const) {
    await page.goto(`${ponte.url}${base}#/email`);
    await page.locator(".gm-linha").first().waitFor();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(pasta!, `${nome}-caixa.png`) });
    await page.goto(`${ponte.url}${base}#/email/${encodeURIComponent(id)}`);
    await page.locator(".gm-corpo p").first().waitFor();
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(pasta!, `${nome}-leitura.png`) });
  }
});
