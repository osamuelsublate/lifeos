import { expect, test, type Frame, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ORIGEM, PORTA } from "./_comum.ts";

/**
 * Artefatos ligados à ponte (prompt §8.7): cada versão roda na origem isolada
 * (`<iframe sandbox="allow-scripts" src="http://127.0.0.1:<porta+1>/v/…">`), os scripts do artefato rodam (no
 * `srcdoc` eles herdavam a CSP do app e não rodavam), e o iframe não alcança o app, a API nem outras notas.
 *
 * Usa a ponte do `playwright.config.ts` (o cofre de demonstração em `$LIFEOS_E2E_TMP/cofre`):
 *   LIFEOS_PORTA_TESTE=7934 npm run test:e2e -- artefatos
 */

test.describe.configure({ mode: "serial" });
const ISOLADA = `http://127.0.0.1:${PORTA + 1}`;
const COFRE = join(process.env.LIFEOS_E2E_TMP ?? "", "cofre");

async function abrir(page: Page, rota: string) {
  await page.addInitScript(`try { localStorage.setItem('lifeos-tema', 'escuro') } catch (e) {}`);
  await page.goto(`${ORIGEM}/index.html?semtour#/${rota}`);
  await page.waitForSelector("#conteudo > *", { timeout: 60_000 });
}

/** O frame do palco, quando ele já carregou a versão `n` na origem isolada. */
async function palco(page: Page, slug: string, n?: number): Promise<Frame> {
  const alvo = `${ISOLADA}/v/${slug}/${n ?? ""}`;
  await expect.poll(() => page.frames().some((f) => f.url().startsWith(alvo)), { timeout: 20_000 }).toBe(true);
  const f = page.frames().find((x) => x.url().startsWith(alvo))!;
  await f.waitForLoadState("load");
  return f;
}

test("abrir um artefato: ele roda na origem isolada e o script dele funciona", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  await abrir(page, "memoria/artefatos/gastos-de-novembro/artefato.md");
  const caixa = page.locator(".art-palco iframe");
  await expect(caixa).toHaveAttribute("src", new RegExp(`^${ISOLADA}/v/gastos-de-novembro/2\\?tema=escuro$`));
  await expect(caixa).toHaveAttribute("sandbox", "allow-scripts"); // sem allow-same-origin
  expect(await caixa.getAttribute("srcdoc")).toBeNull();

  const f = await palco(page, "gastos-de-novembro", 2);
  await expect(f.locator("h1")).toContainText("Gastos de novembro");
  // o script do artefato roda: "Tabela" troca a vista
  await f.locator('[data-vista="tab"]').first().click();
  await expect(f.locator(".vis.tab").first()).toBeVisible();
  expect(await f.evaluate(() => typeof (window as any).mostrarTip)).toBe("function");
  // o tema acompanha o app (postMessage)
  await page.locator("#btn-eu").click();
  await page.locator("#m-tema").click();
  await expect.poll(() => f.evaluate(() => document.documentElement.dataset.tema)).toBe("claro");
  // a galeria: miniaturas também na origem isolada
  await page.goto(`${ORIGEM}/index.html?semtour#/memoria/artefatos`);
  await expect(page.locator(".art-card").first()).toBeVisible({ timeout: 20_000 });
  // a miniatura monta quando chega perto da tela e ganha o endereço logo depois
  await expect(page.locator(".art-card iframe").first()).toHaveAttribute("src", new RegExp(`^${ISOLADA}/v/`));
  expect(erros).toEqual([]);
});

test("o iframe não alcança window.parent, o cookie, a API nem outras notas", async ({ page }) => {
  await abrir(page, "memoria/artefatos/gastos-de-novembro/artefato.md");
  const f = await palco(page, "gastos-de-novembro");
  const r = await f.evaluate(async (origem) => {
    const s: Record<string, unknown> = { origin: self.origin }; // location.origin é a do endereço; a do documento isolado é opaca
    try { s.pai = typeof (window.parent as any).document; } catch (e) { s.pai = "bloqueado"; }
    try { s.token = (window.parent as any).document.querySelector('meta[name="lifeos-token"]')?.content ?? "?"; } catch { s.token = "bloqueado"; }
    try { s.cookie = document.cookie; } catch { s.cookie = "bloqueado"; }
    try { await fetch(`${origem}/api/estado`); s.api = "alcançou"; } catch { s.api = "bloqueado"; }
    try { await fetch("/api/estado"); s.apiIsolada = "alcançou"; } catch { s.apiIsolada = "bloqueado"; }
    const lifeos = (window as any).lifeos;
    s.notas = (await lifeos.notas()).map((n: any) => n.caminho).sort();
    s.outra = await lifeos.notas("pessoas/ana.md");
    return s;
  }, ORIGEM);
  expect(r).toEqual({
    origin: "null",
    pai: "bloqueado",
    token: "bloqueado",
    cookie: "bloqueado",
    api: "bloqueado",
    apiIsolada: "bloqueado",
    notas: ["financas/2026-10.md", "financas/2026-11.md"],
    outra: null,
  });
  // o iframe também não navega para o app (frame-src do app só deixa a origem isolada)
  await f.evaluate((origem) => { location.href = `${origem}/index.html`; }, ORIGEM).catch(() => {});
  await page.waitForTimeout(800);
  expect(page.frames().some((x) => x.url().startsWith(ORIGEM + "/index.html") && x !== page.mainFrame())).toBe(false);
});

test("exportar baixa o retrato com as notas embutidas", async ({ page }) => {
  await abrir(page, "memoria/artefatos/gastos-de-novembro/artefato.md");
  await page.locator("#art-exportar").click();
  const baixa = page.waitForEvent("download");
  await page.locator('.menu [data-m="priv"], [data-m="priv"]').first().click();
  const d = await baixa;
  expect(d.suggestedFilename()).toBe("gastos-de-novembro-v2-completo.html");
  const html = readFileSync((await d.path())!, "utf8");
  expect(html).toContain("financas/2026-11.md");
  expect(html).toContain('"vivo":false');
  expect(html).toContain("Gastos de novembro");
  // o revisado só existe depois de publicar: a ponte explica
  await page.locator("#art-exportar").click();
  await page.locator('[data-m="pub"]').first().click();
  await expect(page.locator(".toasts .toast.erro")).toContainText("ainda não tem retrato revisado");
});

test("uma versão nova escrita no cofre (como o /ajustar-artefato faz) aparece sozinha", async ({ page }) => {
  await abrir(page, "memoria/artefatos/gastos-de-novembro/artefato.md");
  await palco(page, "gastos-de-novembro", 2);
  const pasta = join(COFRE, "artefatos/gastos-de-novembro");
  const v2 = readFileSync(join(pasta, "v2.html"), "utf8");
  writeFileSync(join(pasta, "v3.html"), v2.replace(/<!-- artefato:[^\n]*-->/, "<!-- artefato: gastos-de-novembro · v3 · 2026-11-26 · teste -->").replace("<h1", '<p id="versao-nova">v3 chegou</p><h1'));
  await expect(page.locator('#art-vers [data-art-ver="3"]')).toBeVisible({ timeout: 20_000 });
  const f = await palco(page, "gastos-de-novembro", 3);
  await expect(f.locator("#versao-nova")).toHaveText("v3 chegou");
  // a v2 continua lá
  await page.locator('#art-vers [data-art-ver="2"]').click();
  await palco(page, "gastos-de-novembro", 2);
  await expect(page.locator(".art-velha")).toBeVisible();
});

test("congelar e atualizar pela ponte: o retrato vira uma versão nova, viva, e continua depois de recarregar", async ({ page }) => {
  await abrir(page, "memoria/artefatos/humor-e-treino/artefato.md");
  await palco(page, "humor-e-treino", 1);
  await page.locator("#art-modo").click(); // Congelar
  await expect(page.locator(".art-cab .art-chip.retrato")).toBeVisible();
  await page.reload();
  await page.waitForSelector("#conteudo > *");
  await expect(page.locator(".art-cab .art-chip.retrato")).toBeVisible({ timeout: 20_000 });
  await page.locator("#art-modo").click(); // Atualizar
  await expect(page.locator('#art-vers [data-art-ver="2"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".art-cab .art-chip.vivo")).toBeVisible();
  await palco(page, "humor-e-treino", 2);
});

test("fixar que a ponte recusa volta atrás, com o aviso", async ({ page }) => {
  await abrir(page, "memoria/artefatos");
  await page.route("**/api/artefatos/*/fixar", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "x", mensagem: "o disco está cheio" } }) }));
  const cartao = page.locator('.art-card:not(:has(.art-fixa.on))').first();
  const id = await cartao.locator("[data-art-fixa]").getAttribute("data-art-fixa");
  await cartao.hover();
  await cartao.locator("[data-art-fixa]").click();
  await expect(page.locator(".toasts .toast.erro")).toContainText("o disco está cheio");
  await expect(page.locator(`[data-art-fixa="${id}"]`)).not.toHaveClass(/\bon\b/);
});
