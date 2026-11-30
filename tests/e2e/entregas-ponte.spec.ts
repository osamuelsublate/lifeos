import { expect, test, type Page } from "@playwright/test";
import { abrir, contador, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/** Entregas ligadas à ponte: o lido que fica, o Markdown sem HTML cru, o ajuste e o "Tentar de novo". */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7904);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

async function naLoja<T, A = undefined>(page: Page, fn: (loja: any, arg: A) => T | Promise<T>, arg?: A): Promise<T> {
  const h = await page.evaluateHandle(async () => (await import("/assets/loja.js")).loja);
  try { return (await h.evaluate(fn as any, arg)) as T; } finally { await h.dispose(); }
}

/** Um pedido seu, até a entrega ficar pronta. */
async function entregaPronta(pedido: string, estado = "feito") {
  const ex = await ponte.api("POST", "/api/execucoes", { pedido, origem: "voce" });
  const id = String(ex.id);
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado, { timeout: 45_000 }).toBe(estado);
  await expect.poll(async () => !!(await ponte.api("GET", `/api/execucoes/${id}`)).entrega).toBe(true);
  return id;
}

test("marcar como lida, recarregar e continuar lida", async ({ page }) => {
  const id = await entregaPronta("/revisar-habitos");
  await abrir(page, ponte, "entregas");
  const n0 = await contador(page, "entregas");
  expect(n0).toBeGreaterThan(0);
  // a lista abre em Novas e a entrega está em negrito (não lida)
  const item = page.locator("#en-lista .en-item", { has: page.locator(`a.tit[href="#/entregas/${id}"]`) });
  await expect(item).toBeVisible();
  await expect(item).not.toHaveClass(/lida/);
  await item.locator("a.tit").click();
  await expect(page.locator("#en-doc")).toContainText("Como foi");
  await expect.poll(() => contador(page, "entregas")).toBe(n0 - 1);
  await expect.poll(async () => (await ponte.api("GET", `/api/entregas/${id}`)).lida).toBe(true);
  // "Como foi feito": o uso do plano em % da semana (sem medida, com o motor simulado, um traço), nunca US$
  await expect(page.locator("#en-como")).toContainText("Usou do plano");
  await expect(page.locator("#en-como")).not.toContainText("US$");

  await page.reload();
  await page.locator("#abas a").first().waitFor();
  await page.goto(`${ponte.url}/?semtour#/entregas`);
  await page.locator('#en-ver [data-v="todas"]').click();
  await expect(page.locator("#en-lista .en-item", { has: page.locator(`a.tit[href="#/entregas/${id}"]`) })).toHaveClass(/lida/);
  expect(await contador(page, "entregas")).toBe(n0 - 1);

  // marcar tudo como lido também fica
  await entregaPronta("/treino");
  await page.reload();
  await page.locator("#abas a").first().waitFor();
  await expect.poll(() => contador(page, "entregas")).toBeGreaterThan(0);
  await page.locator("#en-lidas").click();
  await expect.poll(() => contador(page, "entregas")).toBe(0);
  await page.reload();
  await page.locator("#abas a").first().waitFor();
  expect(await contador(page, "entregas")).toBe(0);
  expect((await ponte.api("GET", "/api/entregas?lida=0")).length).toBe(0);
});

test("o Markdown com <script> e HTML cru não executa", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  // o pedido avulso entra no texto da entrega (o simulado escreve "O que você pediu")
  const id = await entregaPronta("<img src=x onerror=__xss=1><script>__xss=2</script>");
  await abrir(page, ponte, `entregas/${id}`);
  const doc = page.locator("#en-doc");
  await expect(doc).toContainText("<script>__xss=2</script>");
  expect(await doc.locator("script, img, iframe").count()).toBe(0);

  // um texto vindo do Claude com marcas perigosas, direto no cache
  await naLoja(page, (l, x) => {
    const r = l.exec(x);
    r.entrega = { ...r.entrega, id: r.entrega.id + "-t", md: '## Título <img src=x onerror=__xss=3>\n- [[nota" onmouseover="__xss=4|apelido]]\n| a | b |\n|---|---|\n| <script>__xss=5</script> | **<b onclick=__xss=6>x</b>** |\n`<svg onload=__xss=7>`' };
    l.avisar();
  }, id);
  await expect(doc).toContainText("Título <img src=x onerror=__xss=3>");
  expect(await doc.locator("script, img, svg, [onerror], [onmouseover], [onclick], [onload]").count()).toBe(0);
  const href = await doc.locator("a").first().getAttribute("href");
  expect(href?.startsWith("#/memoria/")).toBe(true);
  await doc.locator("a").first().hover();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
  expect(erros).toEqual([]);
});

test("pedir ajuste abre uma execução nova pela ponte, com a mesma skill", async ({ page }) => {
  const id = await entregaPronta("/diario");
  await abrir(page, ponte, `entregas/${id}`);
  await page.locator("#en-ajuste").fill("mais curto");
  await page.locator("#en-refazer").click();
  await expect(page).not.toHaveURL(new RegExp(`#/entregas/${id}$`));
  const novo = decodeURIComponent(page.url().split("#/entregas/")[1] ?? "");
  expect(novo).not.toBe(id);
  const ex = await ponte.api("GET", `/api/execucoes/${novo}`);
  expect(ex.titulo).toBe("/diario mais curto");
  expect(ex.origem).toBe("voce");
});

test("um problema oferece Tentar de novo, que roda a mesma coisa outra vez", async ({ page }) => {
  const id = await entregaPronta("/check-financas", "erro");
  await abrir(page, ponte, `entregas/${id}`);
  await expect(page.locator(".en-tipo.problema")).toBeVisible();
  await page.locator("#en-denovo").click();
  await expect.poll(() => page.url()).not.toMatch(new RegExp(`#/entregas/(${id}|novo-\\d+)$`));
  const novo = page.url().split("#/entregas/")[1]!;
  const ex = await ponte.api("GET", `/api/execucoes/${novo}`);
  expect(ex.de).toBe(id);
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${novo}`)).estado, { timeout: 45_000 }).toBe("feito");
  await expect(page.locator("#en-doc")).toBeVisible();
});

test("o artefato embutido na entrega sai da origem isolada", async ({ page }) => {
  // um artefato do cofre de demonstração, posto numa entrega (o simulado não publica entrega com artefato)
  const { itens } = await ponte.api("GET", "/api/artefatos");
  expect(itens.length).toBeGreaterThan(0);
  const slug = String(itens[0].slug ?? itens[0].id);
  const id = await entregaPronta("/treino");
  await abrir(page, ponte, `entregas/${id}`);
  await naLoja(page, (l, [x, a]) => { const r = l.exec(x); r.entrega = { ...r.entrega, id: r.entrega.id + "-a", artefato: a }; l.avisar(); }, [id, slug] as [string, string]);
  const f = page.locator(`[data-tour="entrega.artefato"] iframe[data-art="${slug}"]`);
  await expect(f).toHaveCount(1);
  await expect.poll(() => f.getAttribute("src")).toMatch(new RegExp(`^${ponte.artefatos.replace(/\./g, "\\.")}/v/${slug}/`));
  await expect(f).toHaveAttribute("sandbox", "allow-scripts");
  expect(await f.getAttribute("srcdoc")).toBeNull();
});

test("a lateral conta o que o filtro de cima mostra: em Novas sem nada novo, nada fica marcado", async ({ page }) => {
  await entregaPronta("/revisar-habitos");
  await ponte.api("POST", "/api/entregas/lidas");
  await abrir(page, ponte, "entregas");
  await page.locator('#en-ver [data-v="novas"]').click();
  await expect(page.locator("#en-lista")).toContainText("Você já viu tudo");
  await expect(page.locator("#en-menu .contador")).toHaveCount(0);
  await page.locator('#en-ver [data-v="todas"]').click();
  await expect(page.locator('#en-menu [data-t=""] .contador')).not.toHaveCount(0);
  const todas = Number(await page.locator('#en-menu [data-t=""] .contador').textContent());
  expect(todas).toBeGreaterThan(0);
});
