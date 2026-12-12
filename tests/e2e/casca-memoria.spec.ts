import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { abrir, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * A Memória na casca em React (onda 7.5), com o cofre de demonstração de verdade, numa ponte isolada (porta 8251):
 * as telas abrem sem erro no console; editar e recarregar; mover reescrevendo as ligações; excluir e restaurar; a
 * ponte recusar (a tela desfaz); uma mudança feita fora do app aparecer sem recarregar; a nota com propriedades
 * inválidas em "Para rever"; a busca unificada com os registros dos apps; o grafo 3D, o histórico, a caixa de
 * entrada, a triagem, o Perguntar e a galeria dos artefatos.
 */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(8251);
  // a instalação do cofre de demonstração refaz o índice em segundo plano: espera a árvore ficar completa
  let antes = -1;
  await expect
    .poll(
      async () => {
        const n = (await ponte.api("GET", "/api/arvore")).total as number;
        const ok = n > 0 && n === antes;
        antes = n;
        return ok;
      },
      { timeout: 60_000, intervals: [500, 1000] },
    )
    .toBe(true);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

const arquivo = (c: string) => join(ponte.cofre, ...c.split("/"));
const ler = (c: string) => readFileSync(arquivo(c), "utf8");
const nota = (c: string) => `#/memoria/${c}`;
const erros = (page: Page) => {
  const lista: string[] = [];
  page.on("pageerror", (e) => lista.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/favicon|three|webgl|cdn\.jsdelivr|Failed to load resource/i.test(m.text()) && lista.push(m.text()));
  // um 404 diz qual endereço (o console não diz)
  page.on("response", (r) => r.status() >= 400 && !/\/api\/(nota|favoritos)\b/.test(r.url()) && lista.push(`${r.status()} ${r.url()}`));
  return lista;
};

/** Abre uma nota e espera o corpo chegar da ponte. */
async function abrirNota(page: Page, c: string) {
  await abrir(page, ponte, "memoria/" + c);
  await expect(page.locator("#mem-md")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#mem-md .mem-carregando")).toHaveCount(0, { timeout: 15_000 });
}
/** O botão direito numa nota da árvore (a pasta dela já abre quando a nota está aberta). */
async function menuDaArvore(page: Page, c: string) {
  const no = page.locator(`#mem-arvore a.mem-no[href="${nota(c)}"]`);
  await expect(no).toBeVisible({ timeout: 10_000 });
  await no.click({ button: "right" });
  await expect(page.locator(".menu [data-cm]").first()).toBeVisible();
}

test("as telas da Memória abrem sem a casca antiga e sem erro no console", async ({ page }) => {
  const e = erros(page);
  await abrir(page, ponte, "memoria");
  await expect(page.locator("#mem-app")).toBeVisible();
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  await expect(page.locator("#mem-arvore a.mem-no.raiz")).toBeVisible();
  await expect(page.locator('[data-tour="mem.casa-busca"]')).toBeVisible();
  await expect(page.locator('[data-tour="mem.gavetas"]')).toBeVisible();
  for (const [rota, sel] of [
    ["memoria/ideias", '[data-tour="mem.tabela"]'],
    ["memoria/entrada", '[data-tour="mem.entrada"]'],
    ["memoria/triagem", '[data-tour="mem.jardim"]'],
    ["memoria/perguntar", '[data-tour="mem.pergunta"]'],
    ["memoria/historico", ".mem-commit"],
    ["memoria/grafo", '[data-tour="mem.ajustes"]'],
    ["memoria/artefatos", '[data-tour="mem.art-galeria"]'],
    ["memoria/viagens/lisboa-2027.md", '[data-tour="mem.sec-backlinks"]'],
  ] as const) {
    await page.evaluate((h) => (location.hash = h), "#/" + rota);
    await expect(page.locator(sel).first(), rota).toBeVisible({ timeout: 15_000 });
  }
  // o título vira a trilha da casca
  await expect(page).toHaveTitle(/lisboa-2027 · Memória · LifeOS/);
  // o painel de busca: notas do índice (com `tag:`)
  await page.locator('[data-painel="busca"]').click();
  await page.locator("#mem-q").fill("Lisboa");
  await expect(page.locator("#mem-resultados .mem-res").first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("#mem-resultados .mem-res-n")).toContainText("nota");
  // um artefato abre a página dele, com a caixa da origem isolada
  await page.evaluate(() => (location.hash = "#/memoria/artefatos"));
  const card = page.locator(".art-card").first();
  if (await card.count()) {
    await card.click();
    await expect(page.locator("#art-palco iframe.art-frame")).toHaveAttribute("src", new RegExp(`^${ponte.artefatos}/v/`), { timeout: 10_000 });
  }
  expect(e, e.join("\n")).toEqual([]);
});

test("a busca unificada traz os registros dos apps, com o selo do app", async ({ page }) => {
  await abrir(page, ponte, "memoria");
  await page.route("**/api/busca?*", async (r) => {
    const res = await r.fetch();
    const corpo = await res.json();
    corpo.apps = { total: 1, resultados: [{ app: "plantas", appNome: "Plantas", id: 7, titulo: "Lisboa, a jiboia", trecho: "regar a <mark>Lisboa</mark>", rota: "apps/plantas?id=7" }] };
    await r.fulfill({ response: res, json: corpo });
  });
  await page.locator('[data-painel="busca"]').click();
  await page.locator("#mem-q").fill("Lisboa");
  const reg = page.locator('#mem-resultados [data-res-app="plantas"]');
  await expect(reg).toBeVisible({ timeout: 10_000 });
  await expect(reg).toHaveAttribute("href", "#/apps/plantas?id=7");
  await expect(reg.locator('[data-selo-app="plantas"]')).toHaveText("Plantas");
  await expect(page.locator("#mem-resultados .mem-res-n")).toContainText("1 registro de app");
  // a busca do fundo também
  await page.locator("#mem-casa-q").fill("Lisboa");
  await expect(page.locator('#mem-casa-res [data-res-app="plantas"]')).toBeVisible({ timeout: 10_000 });
});

test("editar uma nota, recarregar e continuar lá", async ({ page }) => {
  const c = "ideias/Bloco de foco só funciona com o celular longe.md";
  await abrirNota(page, c);
  await page.locator('#mem-modo [data-m="editar"]').click();
  const ed = page.locator("#mem-editor");
  await expect(ed).toBeEnabled({ timeout: 10_000 });
  const texto = await ed.inputValue();
  expect(texto).toMatch(/^---\n/);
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
  await expect(page).toHaveURL(/#\/memoria\/casa\/documentos\.md$/);
  await expect.poll(() => existsSync(arquivo("casa/documentos.md"))).toBe(true);
  expect(existsSync(arquivo("viagens/documentos.md"))).toBe(false);
  await expect.poll(() => ler("viagens/lisboa-2027.md")).toMatch(/\[\[casa\/documentos(\.md)?\]\]/);
  await page.evaluate((h) => (location.hash = h), nota("viagens/lisboa-2027.md"));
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
  await page.locator(".toast [data-restaurar]").click();
  await expect.poll(() => existsSync(arquivo(c))).toBe(true);
  expect(ler(c)).toBe(original);

  await abrirNota(page, c);
  await menuDaArvore(page, c);
  await page.locator('[data-cm="excluir"]').click();
  await page.locator("#mem-ex-ok").click();
  await expect.poll(() => existsSync(arquivo(c))).toBe(false);
  await page.locator("#mem-lixeira").click();
  await expect(page.locator("#mem-lixo")).toContainText("dra-helena");
  await page.locator("#mem-lixo [data-restaurar]").first().click();
  await expect.poll(() => existsSync(arquivo(c))).toBe(true);
  await expect(page.locator(`#mem-arvore a.mem-no[href="${nota(c)}"]`)).toBeVisible({ timeout: 10_000 });
});

test("a ponte recusa e a mudança é desfeita na tela", async ({ page }) => {
  const c = "ideias/Meta precisa de número.md";
  const antes = ler(c);
  await abrirNota(page, c);
  const est = (await page.locator("#mem-est .mem-est").innerText()).trim();
  await page.route("**/api/nota?c=*", (r) =>
    r.request().method() === "PUT" ? r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "conflito", mensagem: "A nota mudou fora do app enquanto você editava." } }) }) : r.continue(),
  );
  await page.locator("#mem-est").click();
  const outro = est === "Leitura" ? "permanente" : "leitura";
  await page.locator(`.menu [data-e="${outro}"]`).click();
  await expect(page.locator(".toast", { hasText: "A nota mudou fora do app" })).toBeVisible();
  await expect(page.locator("#mem-est .mem-est")).toHaveText(est);
  expect(ler(c)).toBe(antes);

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
  writeFileSync(arquivo(c), ler(c).replace(/\s*$/, "\n\nAnotado direto no arquivo, fora do LifeOS.\n"));
  await expect(page.locator("#mem-md")).toContainText("Anotado direto no arquivo, fora do LifeOS.", { timeout: 15_000 });
  writeFileSync(arquivo("pessoas/nota-de-fora.md"), "---\ntipo: nota\ntags: [pessoas]\n---\n\n# Nota de fora\n\nCriada sem o app.\n");
  await expect(page.locator(`#mem-arvore a.mem-no[href="${nota("pessoas/nota-de-fora.md")}"]`)).toBeVisible({ timeout: 15_000 });
});

test("uma nota com propriedades inválidas aparece com o aviso e o motivo, e entra em Para rever", async ({ page }) => {
  const c = "ideias/nota-com-estagio-errado.md";
  writeFileSync(arquivo(c), "---\ntipo: nota\nestagio: maduro\ntags: [ideias]\n---\n\n# Nota com estágio errado\n\nO estágio não existe.\n");
  await expect
    .poll(async () => (await ponte.api("GET", "/api/estado")).notas.arquivos.find((x: { c: string }) => x.c === c)?.valida, { timeout: 15_000 })
    .toBe(false);
  await abrir(page, ponte, "memoria");
  await expect(page.locator('[data-tour="mem.rever"]')).toContainText("nota-com-estagio-errado", { timeout: 15_000 });
  await expect(page.locator('[data-tour="mem.rever"]')).toContainText("estagio");
  await page.evaluate((h) => (location.hash = h), nota(c));
  await expect(page.locator('[data-tour="mem.invalida"]')).toContainText("estagio", { timeout: 15_000 });
  await expect(page.locator("#mem-md")).toContainText("O estágio não existe.");
});

test("capturar na caixa de entrada, criar uma nota nova e perguntar à memória", async ({ page }) => {
  const e = erros(page);
  await abrir(page, ponte, "memoria/entrada");
  await page.locator("#mem-cap-in").fill("Comprar filtro de água para a casa");
  await page.locator("#mem-cap-form button").click();
  await expect(page.locator(".mem-cap", { hasText: "Comprar filtro de água" })).toBeVisible({ timeout: 10_000 });

  // nova nota em branco: abre em edição, e o arquivo existe no cofre
  await page.locator("#mem-nova").click();
  await page.locator("#mem-nn-nome").fill("Encanador do teste");
  await page.locator("#mem-nn-pasta").selectOption("casa");
  await page.locator("#mem-nn-ok").click();
  await expect(page).toHaveURL(/#\/memoria\/casa\/.+\.md$/);
  await expect(page.locator("#mem-editor")).toBeEnabled({ timeout: 10_000 });
  const criada = decodeURIComponent(page.url().split("#/memoria/")[1]!);
  expect(existsSync(arquivo(criada))).toBe(true);
  await page.locator("#mem-cancelar").click();

  // perguntar: vira uma execução de /perguntar-memoria (o motor simulado responde)
  await page.evaluate(() => (location.hash = "#/memoria/perguntar"));
  await page.locator("#mem-perg-in").fill("O que sei sobre a viagem a Lisboa?");
  await page.locator("#mem-perg-form button").click();
  await expect(page.locator('[data-tour="mem.resposta"] .mem-resposta-q')).toHaveText("O que sei sobre a viagem a Lisboa?");
  await expect(page.locator('[data-tour="mem.resposta-pe"], [data-tour="mem.lendo"]').first()).toBeVisible({ timeout: 15_000 });
  expect(e, e.join("\n")).toEqual([]);
});
