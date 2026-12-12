import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O Diário da casca nova (onda 7.4) em `/nova/#/diario`, numa ponte de teste (motor simulado, cofre de demonstração,
 * porta 9672): a página é a nova (React, sem o iframe da compatibilidade); escrever grava a Reflexão da nota de hoje
 * e sobrevive ao recarregar; a carinha marca o humor; um dia do histórico abre para reler, com o resumo do Claude;
 * "Fechar o dia" pede o /diario. Sem erro no console.
 *
 *   npx playwright test --config tests/e2e/casca.config.ts casca-diario
 *
 * Com `CASCA_PRINTS=<pasta>`, guarda os prints da antiga e da nova para comparar.
 */

test.describe.configure({ mode: "serial" });
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
let ponte: PonteDeTeste;
let HOJE = "";
test.beforeAll(async () => {
  execFileSync(process.execPath, [join(RAIZ, "casca", "construir-se-preciso.mjs")], { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000 });
  ponte = await subirPonte(9672);
  const estado = await ponte.api("GET", "/api/estado");
  HOJE = new Intl.DateTimeFormat("en-CA", { timeZone: estado.fuso || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(estado.agora ?? Date.now()));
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

async function abrir(page: Page, rota = "diario") {
  await page.goto(`${ponte.url}/nova/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor();
  await expect(page.locator("#dia-app .dia-folha")).toBeVisible();
}

test("escrever no diário de hoje grava na nota e sobrevive ao recarregar; a carinha marca o humor", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page);
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  await expect(page.locator('#abas a[data-area="diario"]')).toHaveClass(/on/);
  await expect(page.locator(".dia-data")).toContainText("Hoje, ");
  await expect(page.locator(".dia-pergunta")).toHaveText("Me conta: como tem sido o seu dia até agora?");
  await expect(page.locator("#dia-lista .dia-it").first()).toContainText("Hoje");

  const texto = `Escrevi pela casca nova.\n## Uma linha minha, não uma seção\nE terminou bem.`;
  await page.locator("#dia-texto").fill(texto);
  await expect(page.locator("#dia-salvo")).toContainText("escrevendo");
  await expect(page.locator("#dia-salvo")).toContainText("salvo na nota de hoje", { timeout: 8000 });
  const gravado = await ponte.api("GET", `/api/diario/${HOJE}`);
  expect(gravado.texto).toBe(texto);
  expect(gravado.corpo).toMatch(/^\\## Uma linha minha/m); // a linha da pessoa não vira seção
  await expect(page.locator(".dia-it.on")).toContainText("Escrevi pela casca nova");

  // o humor
  await page.locator('.dia-face[data-h="4"]').click();
  await expect(page.locator('.dia-face[data-h="4"]')).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#dia-salvo")).toContainText("bom, anotado");
  await expect.poll(async () => (await ponte.api("GET", `/api/diario/${HOJE}`)).humor).toBe(4);

  // recarregar: o texto e o humor continuam
  await page.reload();
  await expect(page.locator("#dia-texto")).toHaveValue(texto);
  await expect(page.locator('.dia-face[data-h="4"]')).toHaveClass(/on/);

  // o período do gráfico e recolher a barra
  await page.locator('#dia-per button[data-dias="90"]').click();
  await expect(page.locator('#dia-per button[data-dias="90"]')).toHaveClass(/on/);
  await expect(page.locator(".dia-g")).toHaveAttribute("aria-label", /últimos 90 dias/);
  await page.locator("#dia-alt").click();
  await expect(page.locator("#dia-app")).toHaveClass(/sem-lado/);
  await page.locator("#dia-alt").click();
  await expect(page.locator("#dia-app")).not.toHaveClass(/sem-lado/);
  expect(erros).toEqual([]);
});

test("um dia do histórico abre para reler, com o resumo do Claude; a busca filtra; Fechar o dia pede o /diario", async ({ page }) => {
  const erros = vigiarConsole(page);
  // um dia antigo com texto e resumo do Claude (a nota de um dia que o /diario já fechou)
  const lista: any[] = await ponte.api("GET", `/api/diario?de=1900-01-01&ate=${HOJE}`);
  const antigo = lista.filter((d) => d.respondido && d.data < HOJE && d.trecho).sort((a, b) => b.data.localeCompare(a.data))[0];
  expect(antigo, "o cofre de demonstração tem dias escritos").toBeTruthy();

  await abrir(page);
  const item = page.locator(`#dia-lista a[href="#/diario/${antigo.data}"]`);
  await expect(item).toBeVisible();
  await item.click();
  await expect(page).toHaveURL(new RegExp(`#/diario/${antigo.data}$`));
  await expect(page.locator("#dia-lido")).not.toContainText("Carregando");
  const completo = await ponte.api("GET", `/api/diario/${antigo.data}`);
  const primeira = String(completo.texto).replace(/\*\*[^*\n]+\*\*\s*/g, "").trim().split("\n")[0]!.slice(0, 30);
  await expect(page.locator("#dia-lido")).toContainText(primeira);
  await expect(page.locator("#dia-texto")).toHaveCount(0); // um dia antigo é só leitura
  await expect(page.locator("#trilha")).toContainText("Diário");
  if (String(completo.resumo || "").trim()) {
    await expect(page.locator("#dia-resumo")).toContainText("Resumo do Claude");
    await expect(page.locator("#dia-resumo")).toContainText(String(completo.resumo).replace(/[*`#>]/g, "").trim().split("\n")[0]!.slice(0, 20));
  }

  // a busca: uma palavra do dia antigo deixa ele na lista; uma que não existe esvazia
  await page.locator("#dia-q").fill("zzqxsemchance");
  await expect(page.locator(".dia-nada")).toHaveText("Nada com essa palavra.");
  await page.locator("#dia-q").fill("");
  await expect(page.locator("#dia-lista .dia-it").first()).toContainText("Hoje");

  // um dia que não existe
  await page.goto(`${ponte.url}/nova/?semtour#/diario/2099-01-01`);
  await expect(page.locator(".vazio h3")).toHaveText("Não há nada escrito neste dia");

  // Fechar o dia: uma execução /diario, com a nota de hoje no contexto
  await abrir(page);
  const antes = (await ponte.api("GET", "/api/execucoes")).length ?? 0;
  await page.locator("#dia-fechar").click();
  await expect(page.locator(".toast:not(.erro)")).toContainText("O Claude começou a fechar o dia");
  await expect
    .poll(async () => {
      const xs: any[] = await ponte.api("GET", "/api/execucoes");
      return xs.some((x) => /^\/diario/.test(String(x.pedido ?? x.titulo ?? ""))) || xs.length > antes;
    })
    .toBe(true);
  await expect(page.locator(".toast.erro")).toHaveCount(0);
  expect(erros).toEqual([]);
});

test("prints da antiga e da nova (quando CASCA_PRINTS)", async ({ page }) => {
  const pasta = process.env.CASCA_PRINTS;
  test.skip(!pasta, "só com CASCA_PRINTS");
  mkdirSync(pasta!, { recursive: true });
  await page.goto(`${ponte.url}/?semtour#/diario`);
  await page.locator("#dia-texto").waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(pasta!, "antiga-diario.png") });
  await abrir(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(pasta!, "nova-diario.png") });
});
