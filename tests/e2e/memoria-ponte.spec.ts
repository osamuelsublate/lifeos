import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * A Memória ligada à ponte (frente memória, portas 7860–7869): o cofre de demonstração de verdade, numa ponte isolada.
 * Editar e recarregar, mover reescrevendo as ligações, excluir e restaurar, a ponte recusar (a tela desfaz) e uma
 * mudança feita fora do app aparecer sem recarregar.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(7865);
  // a instalação do cofre de demonstração refaz o índice em segundo plano: espera a árvore ficar completa
  let antes = -1;
  await expect
    .poll(async () => { const n = (await ponte.api("GET", "/api/arvore")).total as number; const ok = n > 0 && n === antes; antes = n; return ok; }, { timeout: 60_000, intervals: [500, 1000] })
    .toBe(true);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const arquivo = (c: string) => join(ponte.cofre, ...c.split("/"));
const ler = (c: string) => readFileSync(arquivo(c), "utf8");
const nota = (c: string) => `#/memoria/${c}`;

/** Abre uma nota e espera o corpo chegar da ponte. */
async function abrirNota(page: Page, c: string) {
  await abrir(page, ponte, "memoria/" + c);
  await expect(page.locator("#mem-md")).toBeVisible();
  await expect(page.locator("#mem-md .mem-carregando")).toHaveCount(0, { timeout: 15_000 });
}
/** O botão direito numa nota da árvore (a pasta dela já abre quando a nota está aberta). */
async function menuDaArvore(page: Page, c: string) {
  // a árvore se redesenha quando algo chega da ponte: o clique (que já rola até o item) tenta de novo se ele for trocado
  const no = page.locator(`#mem-arvore a.mem-no[href="${nota(c)}"]`);
  await expect(no).toBeVisible({ timeout: 10_000 });
  await no.click({ button: "right" });
  await expect(page.locator(".menu [data-cm]").first()).toBeVisible();
}

test("editar uma nota, recarregar e continuar lá", async ({ page }) => {
  const c = "ideias/Bloco de foco só funciona com o celular longe.md";
  await abrirNota(page, c);
  await page.locator('#mem-modo [data-m="editar"]').click();
  const ed = page.locator("#mem-editor");
  await expect(ed).toBeEnabled({ timeout: 10_000 });
  const texto = await ed.inputValue();
  expect(texto).toMatch(/^---\n/); // o arquivo de verdade, com o frontmatter em YAML
  await ed.fill(texto.replace(/\s*$/, "\n\nLinha escrita pelo teste da Memória.\n"));
  await page.locator("#mem-salvar").click();
  await expect(page.locator("#mem-md")).toContainText("Linha escrita pelo teste da Memória.");
  await expect.poll(() => ler(c)).toContain("Linha escrita pelo teste da Memória.");

  // uma propriedade, mudada no lugar, também vai para o arquivo
  await page.locator("#mem-est").click();
  await page.locator('.menu [data-e="leitura"]').click();
  await expect.poll(() => ler(c)).toMatch(/estagio: leitura/);

  await page.reload();
  await expect(page.locator("#mem-md")).toContainText("Linha escrita pelo teste da Memória.", { timeout: 15_000 });
  await expect(page.locator("#mem-est")).toContainText("Leitura");
});

test("mover uma nota reescreve a ligação de quem apontava para ela", async ({ page }) => {
  expect(ler("viagens/lisboa-2027.md")).toContain("[[viagens/documentos.md]]");
  await abrirNota(page, "viagens/documentos.md");
  await menuDaArvore(page, "viagens/documentos.md");
  await page.locator('[data-cm="mover"]').click();
  await page.locator("#mem-mv-dest").selectOption("casa");
  await page.locator("#mem-mv-ok").click();
  // a tela acompanha a nota no endereço novo
  await expect(page).toHaveURL(/#\/memoria\/casa\/documentos\.md$/);
  await expect.poll(() => existsSync(arquivo("casa/documentos.md"))).toBe(true);
  expect(existsSync(arquivo("viagens/documentos.md"))).toBe(false);
  // a ponte reescreveu a ligação na outra nota, e a tela mostra a ligação nova
  await expect.poll(() => ler("viagens/lisboa-2027.md")).toMatch(/\[\[casa\/documentos(\.md)?\]\]/);
  await page.evaluate((h) => { location.hash = h; }, nota("viagens/lisboa-2027.md"));
  await expect(page.locator('#mem-md a.mem-wl[data-nota="casa/documentos.md"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#mem-md a.mem-wl[data-nota="casa/documentos.md"]')).not.toHaveClass(/falta/);
});

test("excluir para a lixeira, desfazer e restaurar", async ({ page }) => {
  const c = "pessoas/dra-helena.md";
  const original = ler(c);
  await abrirNota(page, c);
  await menuDaArvore(page, c);
  await page.locator('[data-cm="excluir"]').click();
  await page.locator("#mem-ex-ok").click();
  await expect(page).toHaveURL(/#\/memoria$/);
  await expect.poll(() => existsSync(arquivo(c))).toBe(false);
  // o aviso traz "Desfazer": a nota volta para o mesmo lugar
  await page.locator(".toast [data-restaurar]").click();
  await expect.poll(() => existsSync(arquivo(c))).toBe(true);
  expect(ler(c)).toBe(original);

  // de novo, e agora pela Lixeira da árvore
  await abrirNota(page, c);
  await menuDaArvore(page, c);
  await page.locator('[data-cm="excluir"]').click();
  await page.locator("#mem-ex-ok").click();
  await expect.poll(() => existsSync(arquivo(c))).toBe(false);
  await page.locator("#mem-lixeira").click();
  await expect(page.locator("#mem-lixo")).toContainText("dra-helena");
  await page.locator('#mem-lixo [data-restaurar]').first().click();
  await expect.poll(() => existsSync(arquivo(c))).toBe(true);
  await expect(page.locator(`#mem-arvore a.mem-no[href="${nota(c)}"]`)).toBeVisible({ timeout: 10_000 });
});

test("a ponte recusa e a mudança é desfeita na tela", async ({ page }) => {
  const c = "ideias/Meta precisa de número.md";
  const antes = ler(c);
  await abrirNota(page, c);
  const est = (await page.locator("#mem-est .mem-est").innerText()).trim();
  await page.route("**/api/nota?c=*", (r) =>
    r.request().method() === "PUT"
      ? r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "conflito", mensagem: "A nota mudou fora do app enquanto você editava." } }) })
      : r.continue(),
  );
  await page.locator("#mem-est").click();
  const outro = est === "Leitura" ? "permanente" : "leitura";
  await page.locator(`.menu [data-e="${outro}"]`).click();
  // o aviso de erro aparece e o estágio volta ao que era
  await expect(page.locator(".toast", { hasText: "A nota mudou fora do app" })).toBeVisible();
  await expect(page.locator("#mem-est .mem-est")).toHaveText(est);
  expect(ler(c)).toBe(antes);

  // a bandeira também: a ponte recusa e ela volta
  await page.route("**/api/favoritos", (r) => r.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "proibido", mensagem: "Recusado no teste." } }) }));
  const fav = page.locator("#mem-fav");
  const era = (await fav.getAttribute("class")) || "";
  await fav.click();
  await expect(page.locator(".toast", { hasText: "Recusado no teste." })).toBeVisible();
  await expect(page.locator("#mem-fav")).toHaveClass(era.includes("mem-fav") ? /mem-fav/ : /^(?!.*mem-fav).*$/);
});

test("uma mudança feita fora do app aparece sem recarregar", async ({ page }) => {
  const c = "pessoas/ana.md";
  await abrirNota(page, c);
  await expect(page.locator("#mem-md")).not.toContainText("Anotado direto no arquivo");
  // um editor qualquer (ou o Claude no terminal) muda o arquivo no cofre
  writeFileSync(arquivo(c), ler(c).replace(/\s*$/, "\n\nAnotado direto no arquivo, fora do LifeOS.\n"));
  await expect(page.locator("#mem-md")).toContainText("Anotado direto no arquivo, fora do LifeOS.", { timeout: 15_000 });
  // e uma nota nova, criada fora, entra na árvore
  writeFileSync(arquivo("pessoas/nota-de-fora.md"), "---\ntipo: nota\ntags: [pessoas]\n---\n\n# Nota de fora\n\nCriada sem o app.\n");
  await expect(page.locator(`#mem-arvore a.mem-no[href="${nota("pessoas/nota-de-fora.md")}"]`)).toBeVisible({ timeout: 15_000 });
});

test("uma nota com propriedades inválidas aparece com o aviso e o motivo, e entra em Para rever", async ({ page }) => {
  const c = "ideias/nota-com-estagio-errado.md";
  writeFileSync(arquivo(c), "---\ntipo: nota\nestagio: maduro\ntags: [ideias]\n---\n\n# Nota com estágio errado\n\nO estágio não existe.\n");
  // a página abre depois que o estado da ponte já tem a nota (o SSE dela sai antes da página existir; o que aparece
  // com a página aberta é o teste de cima)
  await expect
    .poll(async () => (await ponte.api("GET", "/api/estado")).notas.arquivos.find((x: { c: string }) => x.c === c)?.valida, { timeout: 15_000 })
    .toBe(false);
  await abrir(page, ponte, "memoria");
  await expect(page.locator('[data-tour="mem.rever"]')).toContainText("nota-com-estagio-errado", { timeout: 15_000 });
  await expect(page.locator('[data-tour="mem.rever"]')).toContainText("estagio");
  await page.evaluate((h) => { location.hash = h; }, nota(c));
  await expect(page.locator('[data-tour="mem.invalida"]')).toContainText("estagio", { timeout: 15_000 });
  await expect(page.locator("#mem-md")).toContainText("O estágio não existe.");
});
