import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { esperarCasca, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * A casca (React) em `/`, numa ponte de teste (motor simulado, cofre de demonstração, porta 9640): cada aba abre
 * (todas em React, sem iframe de compatibilidade nem "Página não encontrada"), `/nova/` leva a `/`, os endereços
 * antigos redirecionam, o chat manda mensagem pela ponte (sessão, fila, pergunta com botões, Parar) e o tema troca e
 * fica guardado. Sem erro no console.
 *
 *   npx playwright test --config tests/e2e/casca.config.ts casca-nova
 */

test.describe.configure({ mode: "serial" });
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  // a ponte serve casca/dist: constrói se faltar (ou se a fonte mudou)
  execFileSync(process.execPath, [join(RAIZ, "casca", "construir-se-preciso.mjs")], { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000 });
  ponte = await subirPonte(9640);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

/** Os erros do console e da página. */
function vigiarConsole(page: Page) {
  const erros: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") erros.push(m.text());
  });
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}

async function abrir(page: Page, rota = "") {
  await page.goto(`${ponte.url}/?semtour#/${rota}`);
  await esperarCasca(page); // o selo da demonstração e os contadores vêm do /api/estado (a loja hidratada)
  await esperarPagina(page);
}
/** A página desenhada em `#conteudo`, sem iframe de compatibilidade e sem "Página não encontrada". */
async function esperarPagina(page: Page) {
  await expect(page.locator("#conteudo > *").first()).toBeVisible();
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  await expect(page.locator("#conteudo", { hasText: "Página não encontrada" })).toHaveCount(0);
}
const enviar = async (page: Page, texto: string) => {
  await page.locator("#chat-in").fill(texto);
  await page.locator("#chat-in").press("Escape"); // fecha a lista de skills, se o texto começa com "/"
  await page.evaluate(() => document.querySelector<HTMLFormElement>("#chat-form")!.requestSubmit());
};
const ultimaResposta = (page: Page) => page.locator("#chat-msgs .chat-m.claude[data-exec]").last();

test("cada aba abre em React, com o topo e os contadores", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page);
  await expect(page.locator("#wgrade .wd").first()).toBeVisible();
  await expect(page.locator("#topo-demo")).toBeVisible();
  await expect(page.locator("#btn-widgets")).toBeVisible(); // só no Início
  await expect(page.locator(".topo-nova")).toHaveCount(0); // sem o selo da prévia

  const abas = ["agenda", "diario", "email", "entregas", "aprovacoes", "memoria", "apps", "claude", ""];
  for (const area of abas) {
    await page.locator(`#abas a[data-area="${area}"]`).click();
    // (uma página pode redirecionar dentro da área: a Agenda abre a última visão do calendário)
    await expect(page).toHaveURL(new RegExp(`/\\?semtour#/${area}${area ? "(/.*)?" : ""}$`));
    await expect(page.locator(`#abas a[data-area="${area}"]`)).toHaveClass(/on/);
    await esperarPagina(page);
    await expect.poll(() => page.locator("body").getAttribute("data-area")).toBe(area || "inicio");
  }
  // Configurações (no menu do perfil), o Guia de estilo e as partes do Claude
  await page.locator("#btn-eu").click();
  await page.locator(".menu a", { hasText: "Configurações" }).click();
  await expect(page).toHaveURL(/#\/config$/);
  await esperarPagina(page);
  await expect(page.locator("#trilha")).toContainText("Configurações");
  await page.goto(`${ponte.url}/?semtour#/guia`);
  await esperarPagina(page);
  await expect(page.locator("#trilha")).toContainText("Configurações");
  await expect(page.locator("#trilha")).toContainText("Guia de estilo");
  for (const sub of ["skills", "rotinas", "atividade", "insights"]) {
    await page.goto(`${ponte.url}/?semtour#/${sub}`);
    await expect(page.locator('#abas a[data-area="claude"]')).toHaveClass(/on/);
    await esperarPagina(page);
  }
  await page.locator('.sub-nav a[href="#/rotinas"]').click();
  await expect(page).toHaveURL(/#\/rotinas$/);
  await expect(page.locator("#trilha")).toContainText("Rotinas");
  // um endereço antigo é redirecionado; um que não existe diz que não existe
  await page.goto(`${ponte.url}/?semtour#/hoje`);
  await expect(page).toHaveURL(/#\/agenda\/hoje$/);
  await page.goto(`${ponte.url}/?semtour#/nao-existe`);
  await expect(page.locator("#conteudo")).toContainText("Página não encontrada");

  // os contadores: o de Aprovações é o que a ponte diz que espera o seu ok
  await page.goto(`${ponte.url}/?semtour#/`);
  const estado = await ponte.api("GET", "/api/estado");
  const esperando = (estado.execucoes || []).filter((r: any) => r.aprovacao && (r.estado === "aguardando" || r.estado === "interrompida")).length;
  const daAba = async (area: string) => Number((await page.locator(`#abas a[data-area="${area}"] .contador`).textContent({ timeout: 500 }).catch(() => null)) || 0);
  await expect.poll(() => daAba("aprovacoes")).toBe(esperando);
  expect(erros).toEqual([]);
});

test("/nova/ (o endereço da prévia) leva a /, com a rota", async ({ page }) => {
  await page.goto(`${ponte.url}/nova/?semtour#/entregas`);
  await expect(page).toHaveURL(new RegExp(`^${ponte.url}/#/entregas$`));
  await expect(page.locator('#abas a[data-area="entregas"]')).toHaveClass(/on/);
});

test("o chat: o texto aos poucos, a sessão, a fila da conversa e o modelo padrão", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "agenda/semana");
  const padrao = (await ponte.api("GET", "/api/estado")).config?.modelos?.padrao || "opus";
  await page.locator("#chat-in").focus();
  await expect(page.locator("#chat-modelo")).toHaveText(padrao[0].toUpperCase() + padrao.slice(1));

  await enviar(page, "escreva devagar o que você recebeu");
  const r = ultimaResposta(page);
  await expect(r.locator(".chat-texto")).toContainText("Recebi o pedido.");
  await expect(page.locator("#chat-parar")).toBeVisible();
  await expect(r.locator(".chat-texto")).toContainText("Fim da resposta");
  await expect(r.locator(".chat-texto b")).toHaveText("Fim"); // o Markdown vira negrito…
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined(); // …e o HTML cru do Claude vira texto
  const t1 = await r.locator(".chat-texto").innerText();
  expect(t1).toContain("Sessão recebida: nenhuma");
  expect(t1).toMatch(/Tela: .*Agenda/);
  expect(t1).toContain(`Modelo: ${padrao}`);
  expect(t1).toContain("Origem: voce");

  // duas seguidas: a segunda espera a primeira (depoisDe) e continua a mesma sessão
  await page.locator("#chat-in").focus();
  const antes = await page.locator("#chat-modelo").innerText();
  await page.locator("#chat-modelo").click();
  await expect(page.locator("#chat-modelo")).not.toHaveText(antes);
  const trocado = (await page.locator("#chat-modelo").innerText()).toLowerCase();
  await enviar(page, "escreva devagar a primeira");
  await enviar(page, "escreva devagar a segunda");
  const ultima = ultimaResposta(page);
  await expect(page.locator("#chat-msgs")).toContainText("na fila: esperando a anterior terminar");
  await expect(ultima.locator(".chat-texto")).toContainText("Fim da resposta", { timeout: 30_000 });
  const t2 = await ultima.locator(".chat-texto").innerText();
  expect(t2).toMatch(/Sessão recebida: sessao-\d+/);
  expect(t2).toContain(`Modelo: ${trocado}`);

  // a conversa fica guardada: recarregar continua de onde parou
  await page.reload();
  await page.locator("#abas a").first().waitFor();
  await page.locator("#chat-in").click();
  await expect(page.locator("#chat-msgs")).toContainText("escreva devagar a segunda");

  // Nova conversa descarta a sessão
  await page.locator("#chat-nova").click();
  await enviar(page, "escreva devagar numa conversa nova");
  await expect(ultimaResposta(page).locator(".chat-texto")).toContainText("Fim da resposta");
  expect(await ultimaResposta(page).locator(".chat-texto").innerText()).toContain("Sessão recebida: nenhuma");
  expect(erros).toEqual([]);
});

test("o chat: skills com /, a pergunta com botões, o Pronto e o Parar", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page);
  await page.locator("#chat-in").fill("/agen");
  await expect(page.locator("#chat-sug")).toContainText("/agendar");
  await page.locator("#chat-in").press("Tab");
  await expect(page.locator("#chat-in")).toHaveValue("/agendar ");

  await enviar(page, "/spec-plan leituras");
  const perg = page.locator(".chat-pergunta");
  await expect(perg).toContainText("Para que você quer o app?");
  await perg.getByRole("button", { name: "Organizar uma coleção" }).click();
  await expect(page.locator("#chat-msgs")).toContainText("você respondeu: Organizar uma coleção");
  await expect(perg).toHaveCount(0);
  await expect(page.locator("#chat-msgs")).toContainText("Pronto:", { timeout: 30_000 });
  const link = page.locator("#chat-msgs a.chat-card", { hasText: "Abrir o resultado" }).last();
  await link.click();
  await expect(page).toHaveURL(/#\/entregas\/\d+$/);
  await expect(page.locator("#conteudo #en-doc, #conteudo .en-espera").first()).toBeVisible();

  await enviar(page, "demore bastante");
  await expect(page.locator("#chat-parar")).toBeVisible();
  const id = await ultimaResposta(page).getAttribute("data-exec");
  await page.locator("#chat-parar").click();
  await expect(ultimaResposta(page)).toContainText("Parado. Nada mais foi feito.");
  expect((await ponte.api("GET", `/api/execucoes/${id}`)).estado).toBe("cancelado");
  expect(erros).toEqual([]);
});

test("o \"peça ao Claude\" e o atalho / levam ao chat", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "claude");
  await page.locator("#cl-pedir").click();
  await expect(page.locator("#chat-in")).toBeFocused();
  await abrir(page, "memoria");
  await page.locator("#chat-in").blur();
  await page.locator("#conteudo").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("/");
  await expect(page.locator("#chat-in")).toBeFocused();
  expect(erros).toEqual([]);
});

test("o tema troca e fica guardado", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "memoria");
  const antes = await page.evaluate(() => document.documentElement.dataset.tema);
  const depois = antes === "escuro" ? "claro" : "escuro";
  await page.locator("#btn-tema").click();
  await expect(page.locator("html")).toHaveAttribute("data-tema", depois);
  expect(await page.evaluate(() => localStorage.getItem("lifeos-tema"))).toBe(depois);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-tema", depois);
  await esperarPagina(page);
  // e volta pelo menu do perfil
  await page.locator("#btn-eu").click();
  await page.locator("#m-tema").click();
  await expect(page.locator("html")).toHaveAttribute("data-tema", antes!);
  expect(erros).toEqual([]);
});
