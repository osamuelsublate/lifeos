// A frente apps no navegador, ligada à ponte (portas 7920–7929): Finanças desenhado pelo manifesto, fixar no menu e
// continuar fixado depois de recarregar, a categoria de um lançamento (tipo A, que desfaz se a ponte recusar), uma
// mudança feita fora do app que aparece sozinha, e importar um extrato CSV.
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { subirPonteDeApps, type PonteDeApps } from "./apps-ajuda.ts";

let ponte: PonteDeApps;
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
test.setTimeout(3 * 60 * 1000);

test.beforeAll(async () => {
  test.setTimeout(3 * 60 * 1000);
  ponte = await subirPonteDeApps(7920, { relogio: "2026-11-26T09:05:00-03:00" });
});
test.afterAll(async () => {
  await ponte?.fechar();
});

async function abrir(page: Page, rota: string) {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor({ timeout: 60000 });
}
const csv = () => join(ponte.cofre, "financas/lancamentos/2026-11.csv");

test("Finanças é o manifesto desenhado pela biblioteca de blocos", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  await abrir(page, "apps/financas");
  const c = page.locator("#conteudo");
  await expect(c.locator("h1")).toContainText("Finanças");
  await expect(c.locator("h1 .n")).toHaveText("novembro de 2026");
  // cada bloco do app.yaml tem a sua âncora e os dados da ponte
  const manifesto = (await ponte.api("GET", "/api/apps/financas")).manifesto;
  for (const b of manifesto.tela) await expect(c.locator(`[data-tour="app.${b.id}"]`).first()).toBeVisible();
  await expect(c.locator('[data-tour="app.resumo"] .cartao')).toHaveCount(4);
  await expect(c.locator('[data-tour="app.resumo"]')).toContainText("R$ 5.704");
  await expect(c.locator('[data-tour="app.categorias"] .fi-cat')).toHaveCount(9);
  await expect(c.locator('[data-tour="app.categorias"]')).toContainText("Restaurantes 97%");
  await expect(c.locator('[data-tour="app.lancamentos"] .fi-lanc')).toHaveCount(21);
  await expect(c.locator('[data-tour="app.contas"] li')).toHaveCount(5);
  await expect(c.locator('[data-tour="app.contas"] a[href="#/aprovacoes/1044"]')).toHaveText("Revisar");
  await expect(c.locator('[data-tour="app.extrato"]')).toContainText("até 25 nov");
  await expect(c.locator('[data-tour="app.meta"]')).toContainText("Reserva da viagem a Lisboa");
  // o tour da tela sai dos blocos do manifesto
  const regioes = await page.evaluate<string[]>("import('./assets/onboarding.js').then(m => m.tourDaPagina().regioes.map(r => r.titulo))");
  expect(regioes).toEqual(expect.arrayContaining(["Rodar /check-financas", "Lançamentos", "Contas a pagar", "Meta"]));
  // o Treino também
  await abrir(page, "apps/treino");
  await expect(c.locator('[data-tour="app.semana"] .tr-dia')).toHaveCount(7);
  await expect(c.locator('[data-tour="app.hoje"]')).toContainText("2 de 6 exercícios");
  await expect(c.locator('[data-tour="app.recordes"] li')).toHaveCount(3);
  expect(erros).toEqual([]);
});

test("fixar no menu, recarregar e continuar fixado; soltar também fica", async ({ page }) => {
  await abrir(page, "apps");
  await page.locator(".apps-item", { hasText: "Treino" }).hover();
  await page.click('[data-fixar="treino"]');
  await expect(page.locator('#abas a[data-area="apps/treino"]')).toBeVisible();
  await expect.poll(() => JSON.parse(readFileSync(join(ponte.cofre, ".lifeos/preferencias.json"), "utf8")).apps_fixados).toEqual(["treino"]);
  await page.reload();
  await expect(page.locator('#abas a[data-area="apps/treino"]')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('[data-fixar="treino"]')).toHaveAttribute("aria-pressed", "true");
  // a ordem dos fixados é a da ponte, em qualquer navegador (o localStorage do protótipo não manda)
  await page.evaluate(() => localStorage.setItem("lifeos-apps-fixados", JSON.stringify(["financas"])));
  await page.reload();
  await expect(page.locator('#abas a[data-area="apps/treino"]')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#abas a[data-area="apps/financas"]')).toHaveCount(0);
  await page.click('[data-fixar="treino"]');
  await expect(page.locator('#abas a[data-area="apps/treino"]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#ap-grade .apps-item").first()).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#abas a[data-area="apps/treino"]')).toHaveCount(0);
});

test("aceitar a categoria grava na ponte e continua depois de recarregar", async ({ page }) => {
  await abrir(page, "apps/financas");
  const lista = page.locator('[data-tour="app.lancamentos"]');
  await lista.locator("[data-a=pendentes]").click();
  await expect(lista.locator(".fi-lanc")).toHaveCount(4);
  const linha = lista.locator(".fi-lanc", { hasText: "PAG*LIVRARIACULT" });
  await linha.locator("[data-a=aceitar]").click();
  await expect(page.locator(".toast").last()).toContainText("financas/CLAUDE.md");
  await expect.poll(() => readFileSync(csv(), "utf8")).toMatch(/PAG\*LIVRARIACULT,Educação,/);
  expect(readFileSync(join(ponte.cofre, "financas/CLAUDE.md"), "utf8")).toMatch(/"PAG\*LIVRARIACULT" → Educação/);
  await page.reload();
  await lista.locator("[data-a=pendentes]").click({ timeout: 60000 });
  await expect(lista.locator(".fi-lanc")).toHaveCount(3);
  await expect(lista.locator("[data-a=pendentes] .contador")).toHaveText("3");
});

test("a ponte recusa a categoria: a linha volta como estava e o aviso diz por quê", async ({ page }) => {
  await abrir(page, "apps/financas");
  const lista = page.locator('[data-tour="app.lancamentos"]');
  await lista.locator("[data-a=pendentes]").click();
  const linha = lista.locator(".fi-lanc", { hasText: "MP*FEIRAORGANICA" });
  await expect(linha).toBeVisible();
  // a pasta fica só de leitura: a gravação é recusada
  chmodSync(dirname(csv()), 0o555);
  try {
    await linha.locator("[data-a=aceitar]").click();
    await expect(page.locator(".toast.erro").last()).toContainText("A categoria não foi gravada");
    await expect(lista.locator(".fi-lanc", { hasText: "MP*FEIRAORGANICA" }).locator(".rotulo.atencao")).toHaveText("sem categoria");
  } finally {
    chmodSync(dirname(csv()), 0o755);
  }
});

test("uma mudança feita fora do app aparece sozinha", async ({ page }) => {
  await abrir(page, "apps/financas");
  const lista = page.locator('[data-tour="app.lancamentos"]');
  await expect(lista.locator(".fi-lanc").first()).toBeVisible();
  const n = await lista.locator(".fi-lanc").count();
  writeFileSync(csv(), readFileSync(csv(), "utf8") + "l-2026-11-099,2026-11-26,Livraria da Esquina,,-42.00,Cartão ····7730,Educação,livraria\n");
  await expect(lista.locator(".fi-lanc")).toHaveCount(n + 1, { timeout: 20000 });
  await expect(lista.locator(".fi-lanc").first()).toContainText("Livraria da Esquina");
});

test("importar um extrato CSV pela tela", async ({ page }) => {
  await abrir(page, "apps/financas");
  const extrato = page.locator('[data-tour="app.extrato"]');
  await expect(extrato).toContainText("até 26 nov");
  const conteudo = "Data;Histórico;Valor\n27/11/2026;Padaria Estação;-18,50\n28/11/2026;PIX recebido Bia;75,00\n";
  await page.locator("[data-importar]").setInputFiles({ name: "extrato.csv", mimeType: "text/csv", buffer: Buffer.from(conteudo) });
  await expect(page.locator(".toast").last()).toContainText("2 lançamentos importados");
  await expect(extrato).toContainText("até 28 nov", { timeout: 20000 });
  await expect(page.locator('[data-tour="app.lancamentos"] .fi-lanc').first()).toContainText("PIX recebido Bia");
  expect(readFileSync(csv(), "utf8")).toMatch(/2026-11-28,PIX recebido Bia,,75\.00,/);
  // de novo: nada se repete
  await page.locator("[data-importar]").setInputFiles({ name: "extrato.csv", mimeType: "text/csv", buffer: Buffer.from(conteudo) });
  await expect(page.locator(".toast").last()).toContainText("Nada novo");
  // um arquivo que não é extrato é recusado com o motivo
  await page.locator("[data-importar]").setInputFiles({ name: "notas.csv", mimeType: "text/csv", buffer: Buffer.from("nome,idade\nAna,30\n") });
  await expect(page.locator(".toast.erro").last()).toContainText("data, descrição e valor");
  expect(existsSync(join(ponte.cofre, "financas/lancamentos/2026-12.csv"))).toBe(false);
});
