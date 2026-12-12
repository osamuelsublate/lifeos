import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { abrir as abrirAntiga, contador as contadorAntigo, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * A casca nova (onda 7.1) em `/nova/`, numa ponte de teste (motor simulado, cofre de demonstração, porta 9640): cada
 * aba abre (as páginas antigas pela compatibilidade, num iframe da casca de hoje), os contadores batem com os da casca
 * de hoje, o chat novo manda mensagem pela ponte (sessão, fila, pergunta com botões, Parar) e o tema troca nos dois
 * lados. Sem erro no console.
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

/** Os erros do console e da página (inclusive os do iframe da compatibilidade). */
function vigiarConsole(page: Page) {
  const erros: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") erros.push(m.text());
  });
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}

async function abrir(page: Page, rota = "") {
  await page.goto(`${ponte.url}/nova/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor();
  await esperarPagina(page);
}
const quadro = (page: Page) => page.frameLocator("iframe.compat-quadro");
/** As áreas já reescritas em React (ondas 7.3 e 7.4): abrem sem o iframe da compatibilidade. */
const NOVAS = ["", "apps", "entregas", "aprovacoes", "claude", "skills", "rotinas", "atividade", "insights", "agenda", "diario", "email"];
const areaDoHash = (page: Page) => new URL(page.url()).hash.replace(/^#\/?/, "").split(/[/?]/)[0] ?? "";
const ehNova = (page: Page) => NOVAS.includes(areaDoHash(page));
/** A página desenhada: a nova, direto em `#conteudo`, ou a antiga dentro do iframe (a casca de hoje põe `.pagina` dentro de `#conteudo`). */
async function esperarPagina(page: Page) {
  if (ehNova(page)) {
    await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
    await expect(page.locator("#conteudo > *").first()).toBeVisible();
    return;
  }
  await expect(quadro(page).locator("#conteudo .pagina").first()).toBeVisible();
}
/** A área que a página aberta diz ser (a nova marca o `body` da casca; a antiga, o do iframe). */
const areaAberta = (page: Page) => (ehNova(page) ? page.locator("body") : quadro(page).locator("body")).getAttribute("data-area");
const enviar = async (page: Page, texto: string) => {
  await page.locator("#chat-in").fill(texto);
  await page.locator("#chat-in").press("Escape"); // fecha a lista de skills, se o texto começa com "/"
  await page.evaluate(() => document.querySelector<HTMLFormElement>("#chat-form")!.requestSubmit());
};
const ultimaResposta = (page: Page) => page.locator("#chat-msgs .chat-m.claude[data-exec]").last();

test("cada aba abre (as não reescritas pela compatibilidade) com o topo e os contadores da casca nova", async ({ page, browser }) => {
  const erros = vigiarConsole(page);
  await abrir(page);
  // o Início é da casca nova (desde a 7.2): sem o iframe da compatibilidade
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  await expect(page.locator("#wgrade .wd").first()).toBeVisible();
  await expect(page.locator("#topo-demo")).toBeVisible();
  await expect(page.locator("#btn-widgets")).toBeVisible(); // só no Início

  const abas = ["agenda", "diario", "email", "entregas", "aprovacoes", "memoria", "apps", "claude", ""];
  for (const area of abas) {
    await page.locator(`#abas a[data-area="${area}"]`).click();
    // (uma página pode redirecionar dentro da área: a Agenda abre a última visão do calendário)
    await expect(page).toHaveURL(new RegExp(`/nova/\\?semtour#/${area}${area ? "(/.*)?" : ""}$`));
    await expect(page.locator(`#abas a[data-area="${area}"]`)).toHaveClass(/on/);
    await esperarPagina(page);
    if (NOVAS.includes(area)) {
      await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
      continue;
    }
    // a página antiga da mesma rota, sem "Página não encontrada"
    await expect.poll(() => areaAberta(page)).toBe(area || "inicio");
    await esperarPagina(page);
    await expect(quadro(page).locator("text=Página não encontrada")).toHaveCount(0);
  }
  // Configurações (no menu do perfil) e as partes do Claude
  await page.locator("#btn-eu").click();
  await page.locator(".menu a", { hasText: "Configurações" }).click();
  await expect(page).toHaveURL(/#\/config$/);
  await expect.poll(() => quadro(page).locator("body").getAttribute("data-area")).toBe("config");
  for (const sub of ["skills", "rotinas", "atividade", "insights"]) {
    await page.goto(`${ponte.url}/nova/?semtour#/${sub}`);
    await expect(page.locator('#abas a[data-area="claude"]')).toHaveClass(/on/);
    await esperarPagina(page);
  }
  // a faixa interna do Claude (da casca nova, desde a 7.3)
  await page.locator('.sub-nav a[href="#/rotinas"]').click();
  await expect(page).toHaveURL(/#\/rotinas$/);
  await expect(page.locator("#trilha")).toContainText("Rotinas");
  // um endereço antigo é redirecionado como na casca de hoje
  await page.goto(`${ponte.url}/nova/?semtour#/hoje`);
  await expect(page).toHaveURL(/#\/agenda\/hoje$/);

  // os contadores são os da casca de hoje
  const antiga = await browser.newPage();
  await abrirAntiga(antiga, ponte);
  await page.goto(`${ponte.url}/nova/?semtour#/`);
  await esperarPagina(page);
  const daNova = async (area: string) => Number((await page.locator(`#abas a[data-area="${area}"] .contador`).textContent({ timeout: 500 }).catch(() => null)) || 0);
  for (const area of ["agenda", "email", "entregas", "aprovacoes", "memoria", "claude"]) {
    // as duas leem a mesma ponte; o SSE pode chegar a uma antes da outra
    await expect.poll(async () => `${await contadorAntigo(antiga, area)} = ${await daNova(area)}`, { message: area }).toMatch(/^(\d+) = \1$/);
  }
  await antiga.close();
  expect(erros).toEqual([]);
});

test("o chat novo: o texto aos poucos, a sessão, a fila da conversa e o modelo padrão", async ({ page }) => {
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

test("o chat novo: skills com /, a pergunta com botões, o Pronto e o Parar", async ({ page }) => {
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

test("da página antiga para o chat novo: o \"peça ao Claude\", a sugestão discutida e o atalho /", async ({ page }) => {
  const erros = vigiarConsole(page);
  // "Pedir algo" da visão geral (já em React) põe o foco na barra do chat novo
  await abrir(page, "claude");
  await page.locator("#cl-pedir").click();
  await expect(page.locator("#chat-in")).toBeFocused();
  await abrir(page, "memoria");
  // abrirPaleta(texto) escreve na barra (escondida) da casca de hoje e dá foco: o texto vem para a barra nova
  const antiga = page.frames().find((f) => f.url().includes("embutida=1"))!;
  await antiga.evaluate(() => {
    const i = document.querySelector<HTMLInputElement>("#chat-in")!;
    i.value = "procure na memória: dentista";
    i.focus();
  });
  await expect(page.locator("#chat-in")).toHaveValue("procure na memória: dentista");
  await expect(page.locator("#chat-in")).toBeFocused();
  await page.locator("#chat-in").fill("");
  // discutir(): a conversa da sugestão aparece no chat novo, e o botão dela age na casca de hoje
  await antiga.evaluate(() => {
    const msgs = document.querySelector("#chat-msgs")!;
    msgs.insertAdjacentHTML("beforeend", '<div class="chat-m eu"><div>Resolver o conflito de quinta</div></div><div class="chat-m claude"><div>Minha sugestão: passar para as 16:00.<div class="chat-acoes"><button type="button" class="btn p" data-chat-acao="a99">Aplicar</button></div></div></div>');
    msgs.querySelector('[data-chat-acao="a99"]')!.addEventListener("click", () => {
      (window as any).__aplicou = true;
      msgs.insertAdjacentHTML("beforeend", '<div class="chat-m claude"><div>Pronto: agora vai das 16:00 às 16:30.</div></div>');
    });
    document.querySelector<HTMLInputElement>("#chat-in")!.focus();
  });
  const espelho = page.locator("#chat-msgs .chat-espelho");
  await expect(espelho).toContainText("Minha sugestão: passar para as 16:00.");
  await espelho.getByRole("button", { name: "Aplicar" }).click();
  expect(await antiga.evaluate(() => (window as any).__aplicou)).toBe(true);
  await expect(espelho).toContainText("agora vai das 16:00 às 16:30");
  // "/" com o foco dentro da página antiga abre o chat novo
  await page.locator("#chat-in").blur();
  await quadro(page).locator("#conteudo .pagina").first().click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("/");
  await expect(page.locator("#chat-in")).toBeFocused();
  expect(erros).toEqual([]);
});

test("o tema troca na casca nova e na página antiga, e fica guardado", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "memoria");
  const antes = await page.evaluate(() => document.documentElement.dataset.tema);
  const depois = antes === "escuro" ? "claro" : "escuro";
  await page.locator("#btn-tema").click();
  await expect(page.locator("html")).toHaveAttribute("data-tema", depois);
  await expect(quadro(page).locator("html")).toHaveAttribute("data-tema", depois);
  expect(await page.evaluate(() => localStorage.getItem("lifeos-tema"))).toBe(depois);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-tema", depois);
  await esperarPagina(page);
  await expect(quadro(page).locator("html")).toHaveAttribute("data-tema", depois);
  // e volta pelo menu do perfil
  await page.locator("#btn-eu").click();
  await page.locator("#m-tema").click();
  await expect(page.locator("html")).toHaveAttribute("data-tema", antes!);
  expect(erros).toEqual([]);
});

test("a casca de hoje continua em / (sem a nova em volta)", async ({ page }) => {
  await abrirAntiga(page, ponte);
  await expect(page.locator("#topo")).toBeVisible();
  await expect(page.locator("#chat-form")).toBeVisible();
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
});
