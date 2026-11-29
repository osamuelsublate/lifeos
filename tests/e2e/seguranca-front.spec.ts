import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Revisão de segurança do front integrado (29/11): texto que vem de um arquivo do cofre — que o Claude, uma sincronização
 * ou um `git pull` podem escrever — nunca vira HTML nem CSS.
 * - o nome e a cor de uma lista de tarefas (`tarefas/<lista>/_lista.md`);
 * - a cor de uma agenda (`agenda/agendas.yaml`);
 * - o trailer `LifeOS-Execucao` de um commit, no histórico da Memória.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7856);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const NOME = '<img src=x onerror="window.__xss=1">Compras';
const COR = 'x"><img src=x onerror="window.__xss=2">';

test("uma lista com nome e cor maliciosos aparece como texto e não roda script", async ({ page }) => {
  const pasta = join(ponte.cofre, "tarefas", "maliciosa");
  mkdirSync(pasta, { recursive: true });
  writeFileSync(join(pasta, "_lista.md"), `---\ntipo: lista\nnome: '${NOME}'\ncor: '${COR}'\nordem: 99\n---\n`);
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  await abrir(page, ponte);
  for (const rota of ["#/agenda/tarefas", "#/agenda/semana", "#/email", "#/entregas", "#/"]) {
    await page.evaluate((r) => (location.hash = r), rota);
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), rota).toBeUndefined();
  }
  // o nome aparece como texto em algum lugar da Agenda
  await page.evaluate(() => (location.hash = "#/agenda/tarefas"));
  await expect(page.locator("#conteudo")).toContainText("<img src=x");
  expect(erros).toEqual([]);
});

test("uma agenda com cor maliciosa não injeta estilo nem script", async ({ page }) => {
  const arq = join(ponte.cofre, "agenda", "agendas.yaml");
  const atual = execFileSync("cat", [arq]).toString();
  writeFileSync(arq, atual + `\n- id: invasora\n  nome: Invasora\n  cor: '${COR}'\n  tipo: local\n  visivel: true\n`);
  await abrir(page, ponte);
  await page.evaluate(() => (location.hash = "#/agenda/semana"));
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  // nenhum elemento ganhou um <img> vindo da cor
  expect(await page.locator("#conteudo img[src='x']").count()).toBe(0);
});

test("um commit com trailer malicioso não injeta HTML no histórico da Memória", async ({ page }) => {
  const g = (...a: string[]) => execFileSync("git", ["-C", ponte.cofre, "-c", "user.name=x", "-c", "user.email=x@x", ...a]).toString();
  writeFileSync(join(ponte.cofre, "ideias", "trailer.md"), "# trailer\n\noi\n");
  g("add", "ideias/trailer.md");
  g("commit", "-q", "-m", "de fora", "-m", 'LifeOS-Execucao: 1"><img src=x onerror="window.__xss=3">');
  await abrir(page, ponte);
  await page.evaluate(() => (location.hash = "#/memoria/historico"));
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  expect(await page.locator("#conteudo img[src='x']").count()).toBe(0);
});
