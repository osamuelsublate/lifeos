// A entrevista do "Novo app" com as perguntas que a ponte emite (o motor de apps-servidor.ts faz a entrevista como a
// skill /criar-app manda): do assunto ao resumo, "Criar o app", o app aparece em Apps, ganha o widget no Início e
// continua lá depois de recarregar. Cancelar cancela a execução.
import { expect, test, type Page } from "@playwright/test";
import { subirPonteDeApps, type PonteDeApps } from "./apps-ajuda.ts";

let ponte: PonteDeApps;
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
test.setTimeout(3 * 60 * 1000);

test.beforeAll(async () => {
  test.setTimeout(3 * 60 * 1000);
  ponte = await subirPonteDeApps(7928);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

async function abrir(page: Page, rota: string) {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor({ timeout: 60000 });
}
const passo = (page: Page) => page.locator("#ap-passo");
const ultima = (page: Page) => page.locator(".ent-msg.claude").last();

test("do assunto ao app pronto, com o widget, e ele continua lá depois de recarregar", async ({ page }) => {
  await abrir(page, "apps");
  await page.click("#ap-novo");
  await expect(passo(page)).toHaveText("pergunta 1 de 8");
  await page.fill("#ap-desc", "Vinhos: os que provei, nota e onde comprar");
  await page.keyboard.press("Enter");
  // a partir daqui quem pergunta é a ponte: a execução /criar-app está esperando a resposta
  await expect(ultima(page)).toContainText("Certo, um app de Vinhos");
  const execucao = (await ponte.api("GET", "/api/execucoes?limite=5")) as any;
  const lista = Array.isArray(execucao) ? execucao : execucao.execucoes ?? execucao.itens ?? [];
  expect(lista.some((e: any) => String(e.titulo).startsWith("/criar-app Vinhos") && e.estado === "aguardando")).toBe(true);
  for (let i = 0; i < 6; i++) {
    await expect(page.locator(".ent-pensa")).toHaveCount(0);
    const decide = page.locator("[data-decide]");
    if (await decide.count()) await decide.click();
    else await page.click("#ap-responder"); // o nome: a caixa já vem com a sugestão
  }
  await expect(passo(page)).toHaveText("pergunta 8 de 8");
  await expect(page.locator("#ap-desc")).toHaveValue("Vinhos");
  await page.click("#ap-responder");
  await expect(passo(page)).toHaveText("resumo");
  await expect(page.locator("#ap-resumo")).toContainText("vinhos/");
  await expect(page.locator("#ap-resumo dt")).toHaveCount(7);
  await page.click("#ap-criar");
  // a janela fica: mostra a construção e, no fim, o app pronto
  await expect(passo(page)).toHaveText("pronto", { timeout: 30000 });
  await page.locator(".ent-fim a", { hasText: "Ver a entrega" }).click();
  await expect(page).toHaveURL(/#\/entregas\//);
  // o app chega pela ponte (o manifesto registrado), sem recarregar
  await expect.poll(() => page.evaluate("import('./assets/paginas/_apps.js').then(m => m.APPS.some(a => a.id === 'vinhos'))"), { timeout: 30000 }).toBe(true);
  await expect(page.locator("#conteudo")).toContainText("App novo pronto: Vinhos", { timeout: 30000 });
  const m = (await ponte.api("GET", "/api/apps/vinhos")).manifesto;
  expect(m).toMatchObject({ nome: "Vinhos", pasta: "vinhos/", skill: "/vinhos", combinado: { nota: "um item" } });
  // o widget no Início, no topo
  await page.evaluate("location.hash = '#/'");
  await expect(page.locator('[data-w="app:vinhos"], [data-id="app:vinhos"]').first()).toBeVisible({ timeout: 20000 });
  // recarregar: o app continua em Apps, com a tela, e o widget continua no Início
  await page.reload();
  await expect(page.locator('[data-w="app:vinhos"], [data-id="app:vinhos"]').first()).toBeVisible({ timeout: 60000 });
  await abrir(page, "apps");
  await expect(page.locator('.apps-item a[href="#/apps/vinhos"]')).toHaveCount(1);
  await page.click('.apps-item a[href="#/apps/vinhos"]');
  await expect(page.locator("#conteudo h1")).toContainText("Vinhos");
  await expect(page.locator('[data-tour="app.combinado"]')).toContainText("um item");
});

test("voltar à primeira pergunta recomeça a execução; cancelar a cancela", async ({ page }) => {
  await abrir(page, "apps");
  await page.click("#ap-novo");
  await page.fill("#ap-desc", "Plantas: quando regar cada uma");
  await page.keyboard.press("Enter");
  await expect(ultima(page)).toContainText("Certo, um app de Plantas");
  await page.click("#ap-voltar");
  await expect(passo(page)).toHaveText("pergunta 1 de 8");
  await expect(page.locator("#ap-desc")).toHaveValue("Plantas: quando regar cada uma");
  const abertas = async () => {
    const r = (await ponte.api("GET", "/api/execucoes?limite=20")) as any;
    const l = Array.isArray(r) ? r : r.execucoes ?? r.itens ?? [];
    return l.filter((e: any) => String(e.titulo).startsWith("/criar-app Plantas")).map((e: any) => e.estado);
  };
  await expect.poll(abertas).toEqual(["cancelado"]);
  await page.fill("#ap-desc", "Plantas: quando regar");
  await page.keyboard.press("Enter");
  await expect(ultima(page)).toContainText("Certo, um app de Plantas");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await abertas()).sort()).toEqual(["cancelado", "cancelado"]);
});

test("uma pergunta do Claude na construção aparece na mesma janela, e ela volta se você fechou", async ({ page }) => {
  await abrir(page, "apps");
  await page.click("#ap-novo");
  await page.fill("#ap-desc", "Clima: a previsão de hoje e dos próximos dias");
  await page.keyboard.press("Enter");
  await expect(ultima(page)).toContainText("Certo, um app de");
  for (let i = 0; i < 12 && (await passo(page).textContent()) !== "resumo"; i++) {
    await expect(page.locator(".ent-pensa")).toHaveCount(0);
    const decide = page.locator("[data-decide]");
    if (await decide.count()) await decide.click();
    else await page.click("#ap-responder");
  }
  await expect(passo(page)).toHaveText("resumo");
  await page.click("#ap-criar");
  await expect(passo(page)).toHaveText("criando");
  await expect(page.locator(".ent-feito")).toContainText("skill gravar");
  // fecha no meio da construção: a execução segue, e a janela volta com a pergunta
  await page.keyboard.press("Escape");
  await expect(page.locator("#ap-passo")).toHaveCount(0);
  await expect(passo(page)).toHaveText("criando · o Claude precisa de você", { timeout: 15000 });
  await expect(ultima(page)).toContainText("recusou deixar a rotina consultar a web");
  await page.locator("[data-op]", { hasText: "Só quando eu pedir" }).click();
  await expect(passo(page)).toHaveText("pronto", { timeout: 30000 });
  await expect(page.locator(".ent-fim")).toContainText("Abrir Apps");
  const ex = ((await ponte.api("GET", "/api/execucoes?limite=5")) as Array<{ titulo: string; estado: string }>).find((e) => e.titulo.startsWith("/criar-app Clima"));
  expect(ex?.estado).toBe("feito");
});

test("recarregar a página no meio da construção: a janela volta com a conversa e a pergunta", async ({ page }) => {
  await abrir(page, "apps");
  await page.click("#ap-novo");
  await page.fill("#ap-desc", "Clima: outra previsão, para recarregar");
  await page.keyboard.press("Enter");
  await expect(ultima(page)).toContainText("Certo, um app de");
  for (let i = 0; i < 12 && (await passo(page).textContent()) !== "resumo"; i++) {
    await expect(page.locator(".ent-pensa")).toHaveCount(0);
    const decide = page.locator("[data-decide]");
    if (await decide.count()) await decide.click();
    else await page.click("#ap-responder");
  }
  await page.click("#ap-criar");
  await expect(passo(page)).toHaveText("criando");
  await page.reload();
  // a janela volta sozinha: primeiro com a conversa, depois com a pergunta da construção
  await expect(page.locator(".ent-msg.eu").first()).toContainText("Clima: outra previsão", { timeout: 20000 });
  await expect(passo(page)).toHaveText("criando · o Claude precisa de você", { timeout: 20000 });
  await page.locator("[data-op]", { hasText: "Rotinas pedindo ok" }).click();
  await expect(passo(page)).toHaveText("pronto", { timeout: 30000 });
});
