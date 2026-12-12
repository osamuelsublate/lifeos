import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * Onda 7.3: Entregas, Aprovações e a aba Claude (Visão geral, Skills, Rotinas, Atividade, Insights) em React, na casca
 * nova (`/nova/`), sem a compatibilidade: aprovar uma ação de teste (com o texto editado), abrir uma entrega, rodar uma
 * rotina agora e cada rota abrindo sem erro no console. Ponte de teste com o motor simulado, porta 9650.
 * Com `LIFEOS_PRINTS=<pasta>`, guarda os prints da página nova e da antiga, lado a lado, para conferir.
 *
 *   npx playwright test --config tests/e2e/casca.config.ts casca-nova-trabalho
 */

test.describe.configure({ mode: "serial" });
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  execFileSync(process.execPath, [join(RAIZ, "casca", "construir-se-preciso.mjs")], { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000 });
  ponte = await subirPonte(9650);
});
test.afterAll(async () => {
  await ponte?.fechar();
});

function vigiarConsole(page: Page) {
  const erros: string[] = [];
  page.on("console", (m) => {
    // o grafo 3D vem de um CDN: sem internet, a página cai na lista (como a de hoje)
    if (m.type() === "error" && !/cdn\.jsdelivr|three/i.test(m.text() + (m.location()?.url || ""))) erros.push(m.text());
  });
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}
async function abrir(page: Page, rota = "") {
  await page.goto(`${ponte.url}/nova/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor();
}
const contador = async (page: Page, area: string) => Number((await page.locator(`#abas a[data-area="${area}"] .contador`).textContent({ timeout: 500 }).catch(() => null)) || 0);
/** Roda um pedido como se fosse uma rotina e espera a aprovação pendente dele. */
async function pararNumaRotina(pedido: string) {
  const ex = await ponte.api("POST", "/api/execucoes", { pedido, origem: "rotina" });
  const id = String(ex.id);
  let ap: any;
  await expect
    .poll(async () => (ap = (await ponte.api("GET", "/api/aprovacoes?estado=pendente")).find((a: any) => a.execucao === id)), { timeout: 30_000 })
    .toBeTruthy();
  return { id, ap };
}

test("cada rota do trabalho do Claude abre em React, sem a compatibilidade e sem erro no console", async ({ page }) => {
  const erros = vigiarConsole(page);
  const rotas: Array<[string, string, string]> = [
    ["entregas", "entregas", "#en-lista"],
    ["aprovacoes", "aprovacoes", "#ap-lista"],
    ["claude", "claude", "#cl-cartoes"],
    ["skills", "claude", "#sk-lista"],
    ["rotinas", "claude", "#rot-corpo"],
    ["atividade", "claude", "#at-lista"],
    ["insights", "claude", "#ins-cartoes"],
  ];
  for (const [rota, aba, alvo] of rotas) {
    await abrir(page, rota);
    await expect(page.locator(`#conteudo ${alvo}`)).toBeVisible();
    await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
    await expect(page.locator(`#abas a[data-area="${aba}"]`)).toHaveClass(/on/);
  }
  // a faixa interna do Claude é da casca nova, e leva de uma parte a outra
  await page.locator('.sub-nav a[href="#/skills"]').click();
  await expect(page.locator("#sk-lista .sk-linha").first()).toBeVisible();
  await expect(page.locator("#trilha")).toContainText("Skills");
  await page.locator("#sk-lista .sk-linha a.tit").first().click();
  await expect(page).toHaveURL(/#\/skills\/[\w-]+$/);
  await expect(page.locator("#sk-md .sk-md")).toBeVisible();
  await page.locator('#sk-abas [data-aba="exec"]').click();
  await page.locator('#sk-abas [data-aba="config"]').click();
  await expect(page.locator("#sk-corpo")).toContainText("Zona de perigo");
  // Insights: o uso em %, sem teto
  await abrir(page, "insights");
  await expect(page.locator("#ins-pulso")).toContainText("o Claude fez");
  await expect(page.locator("#ins-plano")).toBeVisible();
  // a rota que não foi reescrita continua pela compatibilidade
  await abrir(page, "memoria");
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(1);
  expect(erros).toEqual([]);
});

test("aprovar uma ação de teste pela tela nova: editar, aprovar, e a entrega mostra a decisão", async ({ page }) => {
  const erros = vigiarConsole(page);
  const { id, ap } = await pararNumaRotina("/agendar dentista");
  await abrir(page, "aprovacoes");
  const linha = page.locator("#ap-lista .aprov-item", { has: page.locator(`a.tit[href="#/aprovacoes/${id}"]`) });
  await expect(linha).toBeVisible();
  await expect(linha).toContainText(ap.acao);
  await expect.poll(() => contador(page, "aprovacoes")).toBeGreaterThan(0);
  const pendentes = await contador(page, "aprovacoes");
  await linha.locator("a.tit").click();
  await expect(page).toHaveURL(new RegExp(`#/aprovacoes/${id}$`));
  await expect(page.locator("#trilha")).toContainText(`#${id}`);

  // a prévia vem da `entrada` da ferramenta: o evento em pares
  const rasc = page.locator("#ap-rasc-c");
  await expect(rasc).toContainText("Clínica Sorriso");
  await expect(rasc).toContainText("1 hora antes");
  // editar: muda o lembrete, clica fora, e a diferença aparece em "O que vai acontecer"
  await page.locator('#ap-decisao [data-a="editar"]').click();
  await rasc.locator('input[aria-label="Lembrete"]').fill("2 horas antes");
  await page.locator("#ap-antes").click();
  await expect(rasc).toContainText("Você editou este texto");
  await page.locator('#ap-abas [data-aba="efeito"]').click();
  await expect(page.locator("#ap-efeito .diff .mais", { hasText: "Lembrete: 2 horas antes" })).toBeVisible();
  await expect(page.locator("#ap-efeito .diff .menos", { hasText: "Lembrete: 1 hora antes" })).toBeVisible();
  await page.locator('#ap-abas [data-aba="conversa"]').click();
  await page.locator('#ap-decisao [data-a="aprovar"]').click();

  await expect.poll(async () => (await ponte.api("GET", `/api/aprovacoes/${ap.id}`)).estado).toBe("aprovada");
  const gravada = await ponte.api("GET", `/api/aprovacoes/${ap.id}`);
  expect(gravada.editado).toBe(true);
  expect(gravada.entradaEditada.texto).toContain("Lembrete: 2 horas antes");
  await expect(page.locator("#ap-estado")).toContainText("Aprovada");
  await expect(page.locator("#ap-depois")).toContainText("aprovou depois de editar o texto");
  await expect.poll(() => contador(page, "aprovacoes")).toBe(pendentes - 1);

  // a entrega desta execução mostra a decisão; a execução continua até o fim
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado, { timeout: 30_000 }).toBe("feito");
  await abrir(page, `entregas/${id}`);
  await expect(page.locator("#en-decisao")).toContainText("Você aprovou, com a sua edição");
  await expect(page.locator("#en-decisao")).toContainText("Já foi feito");

  // recusar pela linha da lista, com o que a ponte devolve
  const outra = await pararNumaRotina("/agendar dentista");
  await abrir(page, "aprovacoes");
  await page.locator("#ap-lista .aprov-item", { has: page.locator(`a.tit[href="#/aprovacoes/${outra.id}"]`) }).locator('[data-a="recusar"]').click();
  await expect.poll(async () => (await ponte.api("GET", `/api/aprovacoes/${outra.ap.id}`)).estado).toBe("recusada");
  expect(erros).toEqual([]);
});

test("abrir uma entrega: o resultado, a marca de lida e o pedido de ajuste", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "entregas");
  await page.locator('#en-ver [data-v="todas"]').click();
  const primeira = page.locator("#en-lista .en-item a.tit").first();
  await expect(primeira).toBeVisible();
  const titulo = (await primeira.textContent())!.trim();
  const href = (await primeira.getAttribute("href"))!;
  const id = decodeURIComponent(href.replace("#/entregas/", ""));
  await primeira.click();
  await expect(page).toHaveURL(new RegExp(`#/entregas/${id}$`));
  await expect(page.locator(".titulo-pag h1")).toHaveText(titulo);
  await expect(page.locator("#en-doc")).not.toBeEmpty();
  await expect(page.locator("#trilha")).toContainText(titulo);
  await expect.poll(async () => (await ponte.api("GET", `/api/entregas?execucao=${encodeURIComponent(id)}`))[0]?.lida).toBe(true);
  // os passos e o link para a execução
  await page.locator("#en-etapas summary").click();
  await expect(page.locator("#en-passos li").first()).toBeVisible();
  // pedir ajuste abre uma execução nova e leva a ela
  await page.locator("#en-ajuste").fill("mais curto");
  await page.locator("#en-refazer").click();
  await expect(page).not.toHaveURL(new RegExp(`#/entregas/${id}$`));
  await expect(page).toHaveURL(/#\/entregas\/\d+$/);
  const ajuste = page.url().split("#/entregas/")[1]!;
  // o ajuste vira uma entrega nova nesta mesma página
  await expect(page.locator("#en-doc")).toBeVisible({ timeout: 30_000 });
  // (o ajuste de uma entrega de rotina pode parar de novo em Aprovações: a entrega já existe)
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${ajuste}`)).estado, { timeout: 30_000 }).toMatch(/^(feito|aguardando|erro)$/);
  // "Marcar tudo como lido" zera o contador da aba
  await abrir(page, "entregas");
  await page.locator("#en-lidas").click();
  await expect.poll(() => contador(page, "entregas"), { timeout: 30_000 }).toBe(0);
  expect(erros).toEqual([]);
});

test("rodar uma rotina agora pela tela nova", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "rotinas");
  const link = page.locator("#rot-corpo .rot-linha a.tit").first();
  await expect(link).toBeVisible();
  const nome = (await link.textContent())!.trim();
  await link.click();
  await expect(page).toHaveURL(/#\/rotinas\/[\w-]+$/);
  const rotina = decodeURIComponent(page.url().split("#/rotinas/")[1]!);
  await expect(page.locator(".sk-tit h1")).toHaveText(nome);
  await expect(page.locator("#rot-yml")).not.toBeEmpty();
  await page.locator("#rot-rodar").click();
  await expect(page).toHaveURL(/#\/entregas\/\d+$/);
  const exec = page.url().split("#/entregas/")[1]!;
  const x = await ponte.api("GET", `/api/execucoes/${exec}`);
  expect(x.origem).toBe("rotina");
  expect(x.rotina).toBe(rotina);
  // a execução aparece na Atividade e abre a página dela
  await abrir(page, `atividade/${exec}`);
  await expect(page.locator("#ex-resumo")).toBeVisible();
  await expect(page.locator("#ex-cmd")).not.toHaveText("…");
  // pausar e retomar (tipo A, otimista)
  await abrir(page, `rotinas/${encodeURIComponent(rotina)}`);
  const antes = (await ponte.api("GET", "/api/rotinas")).rotinas.find((r: any) => r.id === rotina).ligada;
  await page.locator("#rot-pausar").click();
  await expect.poll(async () => (await ponte.api("GET", "/api/rotinas")).rotinas.find((r: any) => r.id === rotina).ligada).toBe(!antes);
  await page.locator("#rot-pausar").click();
  await expect.poll(async () => (await ponte.api("GET", "/api/rotinas")).rotinas.find((r: any) => r.id === rotina).ligada).toBe(antes);
  expect(erros).toEqual([]);
});

test("prints da página nova e da antiga (para conferir)", async ({ page }) => {
  const pasta = process.env.LIFEOS_PRINTS;
  test.skip(!pasta, "sem LIFEOS_PRINTS");
  mkdirSync(pasta!, { recursive: true });
  for (const rota of ["entregas", "aprovacoes", "claude", "skills", "rotinas", "atividade", "insights"]) {
    await abrir(page, rota);
    await expect(page.locator("#topo-demo")).toBeVisible(); // a loja já veio da ponte
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(pasta!, `${rota}-nova.png`) });
    await page.goto(`${ponte.url}/?semtour#/${rota}`);
    await page.locator("#conteudo .pagina").first().waitFor();
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(pasta!, `${rota}-antiga.png`) });
  }
});
