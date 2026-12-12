import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/** O chat flutuante ligado à ponte: cada envio é uma execução, com o texto aos poucos, a sessão, as perguntas e o Parar. */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7852);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const enviar = async (page: import("@playwright/test").Page, texto: string) => {
  await page.locator("#chat-in").fill(texto);
  await page.locator("#chat-in").press("Escape"); // fecha a lista de skills, se o texto começa com "/"
  await page.evaluate(() => document.querySelector<HTMLFormElement>("#chat-form")!.requestSubmit());
};
const ultimaResposta = (page: import("@playwright/test").Page) => page.locator("#chat-msgs .chat-m.claude[data-exec]").last();

test("o texto chega aos poucos, as etapas aparecem e a sessão segue na mensagem seguinte", async ({ page }) => {
  await abrir(page, ponte, "agenda/semana");
  await enviar(page, "escreva devagar o que você recebeu");
  const r = ultimaResposta(page);
  // aos poucos: primeiro só o começo, depois o resto
  await expect(r.locator(".chat-texto")).toContainText("Recebi o pedido.");
  const parcial = await r.locator(".chat-texto").innerText();
  expect(parcial).not.toContain("Fim");
  await expect(r.locator(".chat-etapa")).toContainText("Escrever a resposta");
  await expect(page.locator("#chat-parar")).toBeVisible(); // enquanto roda, o Enviar vira Parar
  await expect(r.locator(".chat-texto")).toContainText("Fim da resposta");
  await expect(r.locator(".chat-texto b")).toHaveText("Fim"); // o Markdown vira negrito…
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined(); // …e o HTML cru do Claude vira texto
  await expect(r.locator(".chat-texto")).toContainText("<img src=x");
  const texto = await r.locator(".chat-texto").innerText();
  expect(texto).toContain("Sessão recebida: nenhuma");
  expect(texto).toMatch(/Tela: .*Agenda/);
  expect(texto).toContain("Modelo: opus"); // o padrão do chat é o Opus desde 12/12
  expect(texto).toContain("Origem: voce");
  await expect(page.locator("#chat-env")).toBeVisible();

  // a segunda mensagem vai na mesma sessão; com o modelo trocado no seletor (os aliases)
  await page.locator("#chat-in").focus();
  await page.locator("#chat-modelo").click();
  await expect(page.locator("#chat-modelo")).toHaveText("Haiku"); // o padrão é o Opus; um clique passa para o Haiku
  await enviar(page, "escreva devagar de novo");
  const r2 = ultimaResposta(page);
  await expect(r2.locator(".chat-texto")).toContainText("Fim da resposta");
  const t2 = await r2.locator(".chat-texto").innerText();
  expect(t2).toMatch(/Sessão recebida: sessao-\d+/);
  expect(t2).toContain("Modelo: haiku");

  // a conversa fica guardada: recarregar continua na mesma sessão
  await page.reload();
  await page.locator("#abas a").first().waitFor();
  await page.locator("#chat-in").click();
  await expect(page.locator("#chat-msgs")).toContainText("escreva devagar de novo");
  await enviar(page, "escreva devagar depois de recarregar");
  await expect(ultimaResposta(page).locator(".chat-texto")).toContainText("Fim da resposta");
  expect(await ultimaResposta(page).locator(".chat-texto").innerText()).toMatch(/Sessão recebida: sessao-\d+/);

  // "Nova conversa" descarta a sessão
  await page.locator("#chat-nova").click();
  await enviar(page, "escreva devagar numa conversa nova");
  await expect(ultimaResposta(page).locator(".chat-texto")).toContainText("Fim da resposta");
  expect(await ultimaResposta(page).locator(".chat-texto").innerText()).toContain("Sessão recebida: nenhuma");
});

test("um pedido vira execução e o aviso Pronto leva à entrega", async ({ page }) => {
  await abrir(page, ponte);
  await enviar(page, "resuma minha semana");
  await expect(page.locator("#chat-msgs")).toContainText("Pronto:", { timeout: 30_000 });
  const link = page.locator("#chat-msgs a.chat-card", { hasText: "Abrir o resultado" }).last();
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^#\/entregas\/\d+$/);
  await link.click();
  await expect(page).toHaveURL(new RegExp(href!.replace(/[#/]/g, "\\$&") + "$"));
});

test("uma pergunta do Claude vira botões e a resposta segue pela ponte", async ({ page }) => {
  await abrir(page, ponte);
  await enviar(page, "/spec-plan leituras");
  const perg = page.locator(".chat-pergunta");
  await expect(perg).toContainText("Para que você quer o app?");
  await perg.getByRole("button", { name: "Organizar uma coleção" }).click();
  await expect(page.locator("#chat-msgs")).toContainText("você respondeu: Organizar uma coleção");
  await expect(perg).toHaveCount(0);
  await expect(page.locator("#chat-msgs")).toContainText("Pronto:", { timeout: 30_000 });
});

test("Parar cancela a execução", async ({ page }) => {
  await abrir(page, ponte);
  await enviar(page, "demore bastante");
  await expect(page.locator("#chat-parar")).toBeVisible();
  const id = await ultimaResposta(page).getAttribute("data-exec");
  await page.locator("#chat-parar").click();
  await expect(ultimaResposta(page)).toContainText("Parado. Nada mais foi feito.");
  expect((await ponte.api("GET", `/api/execucoes/${id}`)).estado).toBe("cancelado");
});

test("o / lista as skills do cofre e os anexos sobem para entrada/anexos/", async ({ page }) => {
  await abrir(page, ponte);
  await page.locator("#chat-in").fill("/agen");
  await expect(page.locator("#chat-sug")).toContainText("/agendar");
  await page.locator("#chat-in").fill("");
  await page.locator("#chat-arq").setInputFiles({ name: "recibo de luz.txt", mimeType: "text/plain", buffer: Buffer.from("conta de luz: R$ 120") });
  await expect(page.locator("#chat-anexos")).toContainText("recibo de luz.txt");
  await enviar(page, "escreva devagar sobre o anexo");
  const r = ultimaResposta(page);
  await expect(r.locator(".chat-texto")).toContainText("Fim da resposta");
  expect(await r.locator(".chat-texto").innerText()).toMatch(/Anexos: entrada\/anexos\/\d{4}-\d{2}-\d{2}\/recibo de luz\.txt/);
});
