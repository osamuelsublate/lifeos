import { expect, test, type Page } from "@playwright/test";
import { abrir, contador, esperarCasca, subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/** A casca ligada à ponte: o cache, os contadores, as escritas otimistas, o sino, a captura e a ponte fora do ar. */

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
test.beforeAll(async () => {
  ponte = await subirPonte(8254, { apps: [{ slug: "plantas", nome: "Plantas", descricao: "Quando regar cada planta." }] });
});
test.afterAll(async () => {
  await ponte?.fechar();
});

/** Roda `fn(loja, arg)` na página, com a loja da casca (`window.__lifeos.loja`, casca/src/loja.ts). */
async function naLoja<T, A = undefined>(page: Page, fn: (loja: any, arg: A) => T | Promise<T>, arg?: A): Promise<T> {
  const h = await page.evaluateHandle(() => window.__lifeos!.loja);
  try { return (await h.evaluate(fn as any, arg)) as T; } finally { await h.dispose(); }
}

test("modo de demonstração, data real e nada do protótipo no cache", async ({ page }) => {
  await abrir(page, ponte);
  await expect(page.locator("#topo-demo")).toBeVisible();
  await expect(page.locator("#topo-demo")).toHaveText(/Demonstração · motor simulado/);
  // o cache é o da ponte: toda execução da loja existe na ponte (as do protótipo só entram porque o cofre de
  // demonstração as semeia no SQLite, com os mesmos ids; o front não inventa nenhuma)
  const daLoja: string[] = await naLoja(page, (l) => l.execucoes.map((r: any) => String(r.id)).filter((id: string) => !id.startsWith("novo-")));
  const resp = (await ponte.api("GET", "/api/execucoes?limite=1000")) as any[] | { execucoes: any[] };
  const daPonte = new Set<string>((Array.isArray(resp) ? resp : resp.execucoes).map((r) => String(r.id)));
  expect(daLoja.filter((id) => !daPonte.has(id))).toEqual([]);
  // a data é a de hoje, no fuso da ponte (nada de 26/11/2026 fixo)
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  expect(await naLoja(page, (l) => l.hoje())).toBe(hoje);
  const rotas = await page.evaluate(() => window.lifeosTour!.roteiro().map((c) => c.rota));
  expect(rotas).toContain(`agenda/dia/${hoje}`);
  expect(rotas.join(" ")).not.toContain("2026-11-26");
});

test("uma rotina para em Aprovações, o contador sobe, aprovar leva à entrega, e tudo continua depois de recarregar", async ({ page }) => {
  await abrir(page, ponte);
  const antes = await contador(page, "aprovacoes");
  const { execucao } = await ponte.api("POST", "/api/rotinas/pagar-contas/rodar");
  const id = String(execucao.id ?? execucao);
  await expect.poll(() => contador(page, "aprovacoes"), { timeout: 30_000 }).toBe(antes + 1);
  // o sino recebe o "Falta o seu ok" na hora (SSE)
  await expect(page.locator("#n-notif")).toBeVisible();

  // aprovar pela tela (otimista: a pendência sai na hora; a ponte confirma)
  const novasAntes = await contador(page, "entregas");
  await page.evaluate((x) => (location.hash = `#/aprovacoes/${x}`), id);
  await page.locator('#ap-decisao [data-a="aprovar"]').click();
  await expect.poll(() => contador(page, "aprovacoes")).toBe(antes);
  await expect.poll(() => naLoja(page, (l, x) => l.exec(x)?.decisao?.tipo, id)).toBe("aprovado");
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado, { timeout: 30_000 }).toBe("feito");
  await expect.poll(() => naLoja(page, (l, x) => l.exec(x)?.estado, id)).toBe("feito");
  expect(await naLoja(page, (l, x) => !!l.exec(x).entrega, id)).toBe(true);
  expect(await contador(page, "entregas")).toBeGreaterThanOrEqual(novasAntes);

  // recarregar: tudo continua lá (vem da ponte)
  await page.reload();
  await esperarCasca(page);
  expect(await naLoja(page, (l, x) => l.exec(x)?.estado, id)).toBe("feito");
  expect(await naLoja(page, (l, x) => l.exec(x)?.decisao?.tipo, id)).toBe("aprovado");

  // abrir a entrega a marca como lida: some do contador (e fica lida na ponte)
  const n = await contador(page, "entregas");
  await page.evaluate((x) => (location.hash = `#/entregas/${x}`), id);
  await expect.poll(() => contador(page, "entregas")).toBe(n - 1);
  await expect.poll(async () => (await ponte.api("GET", `/api/entregas/${id}`)).lida).toBe(true);
});

test("a escrita otimista é desfeita, com o aviso de erro, se a ponte recusar", async ({ page }) => {
  await abrir(page, ponte);
  const { execucao } = await ponte.api("POST", "/api/rotinas/pagar-contas/rodar");
  const id = String(execucao.id ?? execucao);
  await expect.poll(() => naLoja(page, (l, x) => l.exec(x)?.estado, id), { timeout: 30_000 }).toBe("aguardando");
  await page.route("**/api/aprovacoes/**", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erro: { codigo: "x", mensagem: "Falhou de propósito." } }) }));
  await page.evaluate((x) => (location.hash = `#/aprovacoes/${x}`), id);
  await page.locator('#ap-decisao [data-a="aprovar"]').click();
  await expect(page.locator(".toast.erro")).toContainText("Falhou de propósito.");
  // a pendência volta: o botão de aprovar continua lá e a execução segue esperando
  await expect(page.locator('#ap-decisao [data-a="aprovar"]')).toBeVisible();
  expect(await naLoja(page, (l, x) => l.exec(x).estado, id)).toBe("aguardando");
  expect(await naLoja(page, (l, x) => l.exec(x).decisao, id)).toBeFalsy();
  await page.unroute("**/api/aprovacoes/**");
  // cancelar pela página da execução: a ponte cancela de verdade
  await page.evaluate((x) => (location.hash = `#/atividade/${x}`), id);
  await page.locator('[data-a="cancelar"]').click();
  await expect.poll(async () => (await ponte.api("GET", `/api/execucoes/${id}`)).estado).toBe("cancelado");
});

test("o sino mostra os avisos reais, marca como lidos e o aviso do sistema respeita o silêncio", async ({ page, context }) => {
  // a aba "fora de vista" e um Notification de mentira, para ver o que a casca mandaria ao sistema
  await context.grantPermissions(["notifications"]);
  await page.addInitScript(() => {
    Object.defineProperty(document, "hidden", { get: () => true });
    const W = window as unknown as { __avisos: string[]; Notification: unknown };
    W.__avisos = [];
    class Falso { static permission = "granted"; static requestPermission = async () => "granted"; onclick: unknown = null; constructor(t: string) { W.__avisos.push(t); } close() {} }
    W.Notification = Falso;
  });
  await ponte.api("PUT", "/api/preferencias", { "notificacoes.silencio": null });
  await abrir(page, ponte);
  await ponte.api("POST", "/api/notificacoes/teste");
  await expect(page.locator("#n-notif")).toBeVisible();
  // "teste" não é entrega nem aprovação: não vai ao sistema
  expect(await page.evaluate(() => (window as any).__avisos.length)).toBe(0);
  await ponte.api("POST", "/api/rotinas/pagar-contas/rodar");
  await expect.poll(() => page.evaluate(() => (window as any).__avisos.length), { timeout: 30_000 }).toBeGreaterThan(0);
  // com o dia inteiro em silêncio, nada vai ao sistema
  await ponte.api("PUT", "/api/preferencias", { "notificacoes.silencio": { inicio: "00:00", fim: "23:59" } });
  await expect.poll(() => naLoja(page, (l) => l.estado?.preferencias?.["notificacoes.silencio"])).toBeTruthy();
  const n = await page.evaluate(() => (window as any).__avisos.length);
  const pendentes = await contador(page, "aprovacoes");
  await ponte.api("POST", "/api/rotinas/pagar-contas/rodar");
  await expect.poll(() => contador(page, "aprovacoes"), { timeout: 30_000 }).toBe(pendentes + 1);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__avisos.length)).toBe(n);
  await ponte.api("PUT", "/api/preferencias", { "notificacoes.silencio": null });

  await page.locator("#btn-notif").click();
  await expect(page.locator(".menu")).toContainText("Aviso de teste");
  await expect(page.locator(".menu a").first()).toHaveAttribute("href", /^#\//);
  await expect(page.locator("#n-notif")).toBeHidden();
  await expect.poll(async () => (await ponte.api("GET", "/api/notificacoes?naoLidas=1")).length).toBe(0);
});

test("a captura rápida grava na caixa de entrada pela ponte", async ({ page }) => {
  await abrir(page, ponte);
  await page.keyboard.press("c");
  await page.locator("#cap-txt").fill("Ligar para o encanador amanhã");
  await page.locator("#cap-txt").press("Control+Enter");
  await expect(page.locator(".toast")).toContainText("Guardado na caixa de entrada");
  await expect.poll(async () => JSON.stringify(await ponte.api("GET", "/api/entrada"))).toContain("encanador");
});

test("os apps fixados vêm das preferências da ponte", async ({ page }) => {
  await ponte.api("PUT", "/api/preferencias", { apps_fixados: ["plantas"] });
  await abrir(page, ponte);
  await expect(page.locator("#abas a[data-fixado]")).toHaveCount(1);
  await expect(page.locator("#abas a[data-fixado]")).toHaveAttribute("href", "#/apps/plantas");
  await ponte.api("PUT", "/api/preferencias", { apps_fixados: null });
});

test("o tour da casca cobre tudo o que está na tela e descreve o mecanismo real", async ({ page }) => {
  await abrir(page, ponte);
  const r = await page.evaluate(() => {
    const t = window.lifeosTour!.casca();
    const visivel = (el: Element) => { const b = el.getBoundingClientRect(); return b.width > 4 && b.height > 4 && !el.closest("[hidden]") && getComputedStyle(el).visibility !== "hidden"; };
    const regioes = t.regioes.map((x: { sel: string }) => document.querySelector(x.sel)).filter(Boolean) as Element[];
    const controles = [...document.querySelectorAll("#topo a, #topo button, #topo input, #chat a, #chat button, #chat input, #chat-bolinha")].filter(visivel);
    const fora = controles.filter((c) => !regioes.some((g) => g === c || g.contains(c))).map((c) => c.outerHTML.slice(0, 80));
    const textos = JSON.stringify(t);
    return { fora, textos };
  });
  expect(r.fora).toEqual([]);
  expect(r.textos).toContain("mcp__lifeos__entregar");
  expect(r.textos).toContain("POST /api/anexos");
  expect(r.textos).toContain("AskUserQuestion");
  expect(r.textos).not.toMatch(/protótipo|dados de exemplo/);
});

test("a ponte cai: a casca mostra o fora do ar com o comando, e volta sozinha", async ({ page }) => {
  await abrir(page, ponte);
  await ponte.derrubar();
  const fora = page.locator("#fora-do-ar");
  await expect(fora).toBeVisible({ timeout: 20_000 });
  await expect(fora).toContainText("npm run dev");
  await expect(fora).toContainText("Tentando de novo");
  await ponte.subir();
  await expect(fora).toBeHidden({ timeout: 20_000 });
  await expect(page.locator(".toast")).toContainText("A ponte voltou");
  // e continua funcionando: um pedido novo chega à ponte
  await page.locator("#chat-in").fill("escreva devagar depois da queda");
  await page.locator("#chat-in").press("Enter");
  await expect(page.locator("#chat-msgs .chat-texto").last()).toContainText("Fim da resposta", { timeout: 20_000 });
});
