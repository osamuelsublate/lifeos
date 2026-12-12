import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { subirPonte, type PonteDeTeste } from "./casca-ajuda.ts";

/**
 * O Início e Apps em React (onda 7.2), na casca nova em `/nova/`: o Início com os widgets (e a janela "Widgets do
 * Início"), Apps com a lista, o app plugin aberto (iframe pelo portão, Ligar / Desligar, os Logs) e o cartão do app
 * no Início (o iframe ligado, o aviso desligado). Ponte de teste na 9690 (o portão dos apps na 10690), motor simulado,
 * cofre de demonstração e um Docker falso (`LIFEOS_DOCKER`): o `compose up` roda o servidor do app de exemplo com o
 * node desta máquina, nas portas 9694–9698. Nunca chama o modelo nem o Docker da máquina.
 *
 *   npx playwright test -c e2e/casca.config.ts casca-inicio-apps
 *
 * Com `LIFEOS_PRINTS=<pasta>`, guarda os prints da antiga e da nova lado a lado (para conferir a cara).
 */

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const RAIZ = join(AQUI, "..", "..");
const PRINTS = process.env.LIFEOS_PRINTS || "";

/** O docker falso (o mesmo de tests/ponte/apps-plugin-api.test.ts): o estado num JSON; `up` sobe o servidor do app. */
const DOCKER_FALSO = `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path"), { spawn } = require("node:child_process");
const dir = process.env.DOCKER_FALSO_DIR, arq = path.join(dir, "estado.json");
const ler = () => { try { return JSON.parse(fs.readFileSync(arq, "utf8")); } catch { return {}; } };
const gravar = (e) => fs.writeFileSync(arq, JSON.stringify(e));
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const args = process.argv.slice(2);
if (args[0] === "version") { console.log("29.9.1"); process.exit(0); }
if (args[0] !== "compose") process.exit(2);
const proj = args[args.indexOf("-p") + 1], e = ler(), cmd = args.find((a) => ["up", "build", "stop", "down", "ps", "logs", "restart"].includes(a));
if (cmd === "build") process.exit(0);
// a conferência do compose escrito à mão (onda 8.2): a estrutura, como o compose config devolve
if (args.includes("config")) { console.log(JSON.stringify({ name: proj, services: { app: { ports: [{ host_ip: "127.0.0.1", target: 8080, published: process.env.LIFEOS_PORTA }], networks: { rede: null } } }, networks: { rede: { name: process.env.LIFEOS_REDE } } })); process.exit(0); }
const rodar = (pasta, porta, dados, base) => { const f = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(pasta, "servidor/index.mjs")], { env: { ...process.env, PORT: String(porta), LIFEOS_DB: path.join(dados, "app.db"), LIFEOS_BASE: base }, detached: true, stdio: "ignore" }); f.unref(); return f.pid; };
if (cmd === "up") {
  const pasta = path.dirname(path.dirname(args[args.indexOf("-f") + 1]));
  if (e[proj] && vivo(e[proj].pid) && !e[proj].parado) { if (!args.includes("--force-recreate")) process.exit(0); try { process.kill(e[proj].pid); } catch {} }
  const nm = path.join(pasta, "servidor/node_modules");
  if (fs.existsSync(path.join(pasta, "servidor/package.json")) && !fs.existsSync(nm)) fs.symlinkSync(process.env.DOCKER_FALSO_NODE_MODULES, nm, "dir");
  e[proj] = { pid: rodar(pasta, process.env.LIFEOS_PORTA, process.env.LIFEOS_PASTA_DADOS, process.env.LIFEOS_BASE), porta: Number(process.env.LIFEOS_PORTA), pasta, dados: process.env.LIFEOS_PASTA_DADOS, base: process.env.LIFEOS_BASE };
  gravar(e);
  process.exit(0);
}
const esperarMorrer = (pid) => { for (let i = 0; i < 100 && vivo(pid); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); };
if (cmd === "restart") { const x = e[proj]; if (x) { try { process.kill(x.pid); } catch {} esperarMorrer(x.pid); x.pid = rodar(x.pasta, x.porta, x.dados, x.base); x.parado = false; gravar(e); } process.exit(0); }
if (cmd === "stop" || cmd === "down") { if (e[proj]) { try { process.kill(e[proj].pid); } catch {} if (cmd === "down") delete e[proj]; else e[proj].parado = true; gravar(e); } process.exit(0); }
if (cmd === "ps") {
  const x = e[proj]; if (!x) process.exit(0);
  const on = vivo(x.pid) && !x.parado;
  console.log(JSON.stringify({ Service: "app", State: on ? "running" : "exited", Health: "", ExitCode: 0, Publishers: on ? [{ URL: "127.0.0.1", TargetPort: 8080, PublishedPort: x.porta, Protocol: "tcp" }] : [] }));
  process.exit(0);
}
if (cmd === "logs") { console.log("app-1  | 2026-12-12T10:00:00.000Z exemplo ouvindo"); process.exit(0); }
process.exit(2);
`;

test.describe.configure({ mode: "serial" });
let ponte: PonteDeTeste;
let raiz: string;
const antes: Record<string, string | undefined> = {};
test.beforeAll(async () => {
  execFileSync(process.execPath, [join(RAIZ, "casca", "construir-se-preciso.mjs")], { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000 });
  raiz = mkdtempSync(join(tmpdir(), "lifeos-casca-apps-"));
  const falso = join(raiz, "docker");
  mkdirSync(falso, { recursive: true });
  mkdirSync(join(raiz, "apps"), { recursive: true });
  writeFileSync(join(falso, "docker"), DOCKER_FALSO, { mode: 0o755 });
  const env: Record<string, string> = {
    LIFEOS_DOCKER: join(falso, "docker"),
    DOCKER_FALSO_DIR: falso,
    DOCKER_FALSO_NODE_MODULES: dirname(dirname(createRequire(join(RAIZ, "ponte", "package.json")).resolve("fastify/package.json"))),
    LIFEOS_APPS_PASTA: join(raiz, "apps"),
    LIFEOS_APPS_PORTAS_INTERNAS: "9694-9698",
    LIFEOS_APPS_PREFIXO: "lifeos-teste-",
  };
  // a ponte de teste herda o ambiente deste processo (casca-ajuda.ts): as variáveis do Docker falso vão junto
  for (const [k, v] of Object.entries(env)) {
    antes[k] = process.env[k];
    process.env[k] = v;
  }
  ponte = await subirPonte(9690);
});
test.afterAll(async () => {
  await ponte?.fechar();
  try {
    const e = JSON.parse(readFileSync(join(raiz, "docker", "estado.json"), "utf8")) as Record<string, { pid: number }>;
    for (const x of Object.values(e))
      try {
        process.kill(x.pid);
      } catch {
        /* já foi */
      }
  } catch {
    /* nenhum app subiu */
  }
  for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k];
  else process.env[k] = v;
  rmSync(raiz, { recursive: true, force: true });
});

/**
 * Os erros do console. Dois são esperados: o 404 do plano de um app sem plano (a tela pergunta se há onda ativa) e o
 * 502 do portão logo depois de Ligar (o Docker falso diz "rodando" antes de o servidor do exemplo abrir a porta).
 */
function vigiarConsole(page: Page) {
  const erros: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/status of (404|502)/.test(m.text())) erros.push(m.text());
  });
  page.on("pageerror", (e) => erros.push(String(e)));
  return erros;
}
async function abrir(page: Page, rota = "") {
  await page.goto(`${ponte.url}/nova/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor();
}
async function print(page: Page, nome: string) {
  if (!PRINTS) return;
  mkdirSync(PRINTS, { recursive: true });
  await page.locator("#topo-demo").waitFor({ state: "visible", timeout: 15_000 }); // a loja hidratada
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(PRINTS, `${nome}.png`) });
}

test("o Início abre com os widgets, sem a compatibilidade, e a janela Widgets põe e tira", async ({ page, browser }) => {
  const erros = vigiarConsole(page);
  await abrir(page);
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  for (const id of ["entregas", "agenda", "aprovacoes", "email", "memoria", "habitos", "diario", "rotinas", "uso"]) await expect(page.locator(`#wgrade .wd[data-w="${id}"]`)).toBeVisible();
  await expect(page.locator('.wd[data-w="entregas"] .wd-nome')).toHaveText("O que o Claude deixou pronto");
  await expect(page.locator('.wd[data-w="entregas"] .en-item').first()).toBeVisible(); // o cofre de demonstração tem entregas
  await expect(page.locator('.wd[data-w="memoria"] .gx-legenda')).toContainText("Skills");
  await expect(page.locator("#trilha")).toHaveText("LifeOS");
  await print(page, "inicio-nova");

  // a janela "Widgets do Início" (o ícone de grade do topo): tirar e pôr de volta
  await page.locator("#btn-widgets").click();
  const j = page.locator(".janela", { hasText: "Widgets do Início" });
  await expect(j).toBeVisible();
  await j.locator('input[data-wid="email"]').uncheck();
  await expect(page.locator('.wd[data-w="email"]')).toHaveCount(0);
  await j.locator('input[data-wid="email"]').check();
  await expect(page.locator('.wd[data-w="email"]')).toBeVisible();
  await j.getByRole("button", { name: "Pronto" }).click();
  await expect(j).toHaveCount(0);

  // o menu ⋯ de um widget leva à área
  await page.locator('.wd[data-w="rotinas"] .wd-menu').click();
  await page.locator(".menu a", { hasText: "Abrir Rotinas" }).click();
  await expect(page).toHaveURL(/#\/rotinas$/);

  if (PRINTS) {
    const antiga = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await antiga.goto(`${ponte.url}/?semtour#/`);
    await antiga.locator("#wgrade .wd").first().waitFor();
    await print(antiga, "inicio-antiga");
    await antiga.close();
  }
  expect(erros).toEqual([]);
});

test("Apps: a lista, instalar o exemplo, abrir o app plugin, Desligar, Ligar e os Logs", async ({ page, browser }) => {
  const erros = vigiarConsole(page);
  await abrir(page, "apps");
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(0);
  await expect(page.locator(".titulo-pag h1")).toHaveText("Apps");
  await expect(page.locator("#ap-novo")).toBeVisible();
  await expect(page.locator("#ap-importar")).toBeVisible();
  await print(page, "apps-nova");

  // Novo app abre o chat com /spec-plan
  await page.locator("#ap-novo").click();
  await expect(page.locator("#chat-in")).toHaveValue(/^\/spec-plan /);
  await page.locator("#chat-in").fill("");
  await page.locator("#chat-in").blur();

  // instalar o app de exemplo: ele entra na lista e liga
  await page.locator("#ap-exemplo").click();
  const cartao = page.locator('[data-plugin-app="exemplo"]');
  await expect(cartao).toBeVisible();
  await expect(cartao.locator('[data-plugin-estado="ligado"]')).toBeVisible({ timeout: 60_000 });
  await cartao.locator("a.apps-abrir").click();
  await expect(page).toHaveURL(/#\/apps\/exemplo$/);
  await expect(page.locator("#trilha")).toContainText("Exemplo");

  // a tela: o iframe pelo portão, com o tema
  await expect(page.locator('[data-pj-geral="ligado"]')).toBeVisible();
  const tela = page.locator("iframe.pj-tela");
  await expect(tela).toBeVisible();
  expect(await tela.getAttribute("src")).toMatch(/^http:\/\/127\.0\.0\.1:10690\/apps\/exemplo\/.*tema=(claro|escuro)/);
  for (const b of ["Desligar", "Reiniciar", "Logs", "Internet", "Permissões", "Exportar", "Segredos"]) await expect(page.locator(".pj-acoes").getByRole("button", { name: b })).toBeVisible();
  await expect(page.locator('a[data-pg="abrir"]')).toHaveAttribute("target", "_blank");
  await print(page, "app-plugin-nova");

  // Desligar e Ligar
  await page.locator('[data-pg="desligar"]').click();
  await expect(page.locator('[data-pg-vazio="desligado"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-pj-geral="desligado"]')).toBeVisible();
  await expect(page.locator('a[data-pg="abrir"]')).toHaveAttribute("aria-disabled", "true");
  await page.locator('.pj-acoes [data-pg="ligar"]').click();
  await expect(page.locator('[data-pj-geral="ligado"]')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("iframe.pj-tela")).toBeVisible();

  // os Logs
  await page.locator('.pj-acoes [data-pg="logs"]').click();
  await expect(page.locator("#pg-logs")).toBeVisible();
  await expect(page.locator("#pg-logs .pj-logs-linhas")).toContainText("exemplo ouvindo");
  await expect(page.locator("#pg-logs .pj-l b").first()).toHaveText("app");
  await page.locator('[data-pg="logs-fechar"]').click();
  await expect(page.locator("#pg-logs")).toBeHidden();

  // Permissões, Segredos e Internet abrem as janelas
  await page.locator('[data-pg="permissoes"]').click();
  await expect(page.locator(".janela", { hasText: "Permissões de Exemplo" })).toContainText("não pediu nada");
  await page.keyboard.press("Escape");
  await page.locator('[data-pg="segredos"]').click();
  await expect(page.locator(".janela", { hasText: "Segredos de Exemplo" })).toContainText("não precisa de nenhum segredo");
  await page.keyboard.press("Escape");
  await page.locator('[data-pg="internet"]').click();
  await expect(page.locator(".janela", { hasText: "Internet de Exemplo" })).toContainText("api/publica");
  await page.keyboard.press("Escape");

  if (PRINTS) {
    const antiga = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await antiga.goto(`${ponte.url}/?semtour#/apps`);
    await antiga.locator(".apps-lista").waitFor();
    await print(antiga, "apps-antiga");
    await antiga.goto(`${ponte.url}/?semtour#/apps/exemplo`);
    await antiga.locator("iframe.pj-tela").waitFor();
    await print(antiga, "app-plugin-antiga");
    await antiga.close();
  }
  expect(erros).toEqual([]);
});

test("o cartão do app plugin no Início: o iframe ligado com o tema e o aviso desligado com Ligar", async ({ page }) => {
  const erros = vigiarConsole(page);
  await abrir(page);
  const w = page.locator('.wd[data-w="app:exemplo"]');
  await expect(w).toBeVisible();
  await expect(w.locator(".wd-de")).toHaveText("app");
  const f = w.locator('iframe[data-plugin-widget="ligado"]');
  await expect(f).toBeVisible({ timeout: 30_000 });
  expect(await f.getAttribute("src")).toMatch(/\/apps\/exemplo\/widget.*tema=/);

  await ponte.api("POST", "/api/apps/exemplo/desligar", {});
  await expect(w.locator('[data-plugin-widget="desligado"]')).toBeVisible({ timeout: 30_000 });
  await expect(w).toContainText("O Exemplo está desligado. Ligue para ver o cartão.");
  await w.locator('[data-plugin-w="ligar"]').click();
  await expect(w.locator('iframe[data-plugin-widget="ligado"]')).toBeVisible({ timeout: 60_000 });
  await print(page, "inicio-com-app-nova");
  expect(erros).toEqual([]);
});

test("um app que não é plugin abre pela compatibilidade; um endereço sem app diz que ele não existe", async ({ page }) => {
  await abrir(page, "apps/nao-existe-mesmo");
  await expect(page.locator("text=Esse app não existe")).toBeVisible();
  const lista = (await ponte.api("GET", "/api/apps")).apps as Array<{ slug: string; tipo?: string }>;
  const deNotas = lista.find((a) => a.tipo !== "plugin");
  test.skip(!deNotas, "o cofre de demonstração não tem app de notas");
  await abrir(page, `apps/${deNotas!.slug}`);
  await expect(page.locator("iframe.compat-quadro")).toHaveCount(1);
});
