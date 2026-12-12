import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O uso do plano em % (portas 7980–7989): com um motor do Claude de teste (uso-servidor.ts, que responde o `/usage`
 * na forma real e nunca chama o Claude), o widget do Início, Insights e Configurações → Uso do plano mostram as janelas
 * do plano em %, "o que mais usou nesta semana" em ≈% e nenhum valor em US$ como número principal. Desde 12/12 não há
 * teto: o aviso da semana só avisa, e nada deixa de rodar.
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

test("Configurações → Uso do plano: sem teto, só o aviso; com a semana acima do aviso a execução roda (o link antigo de Tetos abre aqui)", async ({ page }) => {
  await abrir(page, ponte, "config/tetos");
  await expect(page).toHaveURL(/#\/config\/uso$/);
  const corpo = page.locator("#cfg-corpo");
  await expect(corpo).toContainText("O LifeOS não limita o uso");
  await expect(corpo).toContainText("A semana do plano está em");
  await expect(corpo).not.toContainText("Pausar");
  await expect(page.locator("input[data-teto]")).toHaveCount(0);
  const aviso = page.locator('input[data-uso="avisarEmPct"]');
  await expect(aviso).toHaveValue("80");
  await aviso.fill("5");
  await aviso.press("Enter");
  await aviso.blur();
  await expect.poll(async () => (await ponte.api("GET", "/api/config/uso")).avisarEmPct).toBe(5);
  // a semana bem acima do aviso: a próxima execução roda até o fim, e o sino avisa
  const ex = await ponte.api("POST", "/api/execucoes", { pedido: "uma pergunta" });
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${ex.id}`)).estado, { timeout: 30_000 }).toBe("feito");
  await expect.poll(async () => (await ponte.api("GET", "/api/notificacoes")).some((n: { tipo: string; txt: string }) => n.tipo === "teto" && n.txt.includes("Passou do aviso de 5%"))).toBe(true);
  await page.reload();
  await expect(page.locator('input[data-uso="avisarEmPct"]')).toHaveValue("5");
  await ponte.api("PUT", "/api/config/uso", { avisarEmPct: 80 });
});
