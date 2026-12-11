// O app de projeto de ponta a ponta, com a ponte DE VERDADE (docs/apps-projeto.md): sem camada de mentira nenhuma, o
// supervisor da ponte liga um app web de verdade (dois processos Node: `web`, a tela, e `api`, que a tela chama pela
// porta `PORTA_API`), e o túnel roda um ngrok de mentira (um script que imprime a URL e fica vivo).
//
// Duas pontes, com o mesmo cofre, dados e config (tudo em pastas temporárias; nunca ~/lifeos nem ~/.claude.json):
// 1. `apps-projeto-real-servidor.ts` (a ponte + `POST /api/teste/registrar`, o mesmo caminho do `app_registrar`):
//    instala o cofre vazio, registra os apps (o registro liga os processos) e fecha com SIGTERM;
// 2. `ponte/src/cli.ts`, a ponte como o serviço roda: liga o app sozinha na subida, e o resto do teste é com ela.
//
// Portas: a ponte em 8110–8111, os processos dos apps na faixa 8100–8109 (`LIFEOS_APPS_PORTAS`). Os prints vão para
// `tests/saida/apps-projeto-real/`.
//
//   npx playwright test --config tests/e2e/apps-projeto-real.config.ts
import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Frame, type Locator, type Page } from "@playwright/test";
import { pastaDeSaida } from "./_comum.ts";

const AQUI = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(AQUI, "..", "..");
const PORTA = 8110;
const FAIXA = "8100-8109";
const URL_PONTE = `http://127.0.0.1:${PORTA}`;
const PRINTS = pastaDeSaida("apps-projeto-real");
const URL_TUNEL = "https://exemplo.ngrok-free.app";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "dark" });

// ------------------------------------------------------------------ as pastas temporárias
// criadas no beforeAll (o arquivo também é carregado só para listar os testes)
let RAIZ = "";
const P = { config: "", dados: "", cofre: "", apps: "", ngrok: "" };
let NGROK = "";

// ------------------------------------------------------------------ o app web de verdade (http nativo do Node)
const SERVIDOR_DO_APP = String.raw`
const http = require("node:http");
const papel = process.argv[2];
const porta = Number(process.env.PORT);
const portaApi = Number(process.env.PORTA_API);
const host = process.env.HOST || "127.0.0.1";
let pedidos = 0;

const pagina = (titulo, corpo) => '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + titulo + '</title><style>' +
  ':root{--bg:#10151f;--fg:#e9edf5;--sub:#9aa3b5;--card:#1a2232;--acc:#5fd1a5}' +
  ':root[data-tema="claro"]{--bg:#f6f7fa;--fg:#1c2230;--sub:#5b6476;--card:#fff;--acc:#118a62}' +
  'body{margin:0;font:15px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg)}main{padding:28px;display:grid;gap:14px}' +
  'h1{margin:0;font-size:24px}.c{background:var(--card);border-radius:12px;padding:16px;border-left:4px solid var(--acc)}p{margin:0;color:var(--sub)}b{color:var(--acc)}' +
  '</style><script>var t=new URLSearchParams(location.search).get("tema");if(t)document.documentElement.dataset.tema=t;' +
  'addEventListener("message",function(e){if(e.data&&(e.data.tema==="claro"||e.data.tema==="escuro"))document.documentElement.dataset.tema=e.data.tema;});</script>' +
  '</head><body>' + corpo + '</body></html>';

const web = (req, res) => {
  if (req.url.startsWith("/widget")) {
    // o widget mora na api: o web repassa (a porta vem de PORTA_API)
    const r = http.get({ host, port: portaApi, path: req.url }, (rr) => { res.writeHead(rr.statusCode, rr.headers); rr.pipe(res); });
    r.on("error", (e) => { res.writeHead(502); res.end("api fora: " + e.message); });
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(pagina("Painel de teste", '<main id="app-painel"><h1>Painel de teste</h1><p>Um app de projeto de verdade, ligado pela ponte.</p>' +
    '<div class="c"><p id="dado">Carregando da api…</p></div><p>web na porta ' + porta + ', api na porta ' + portaApi + '</p></main>' +
    '<script>fetch("http://127.0.0.1:' + portaApi + '/dados").then(function(r){return r.json()}).then(function(d){' +
    'document.getElementById("dado").innerHTML="Da api: <b>"+d.mensagem+"</b> (número "+d.numero+")";' +
    '}).catch(function(e){document.getElementById("dado").textContent="A api não respondeu: "+e.message});</script>'));
};
const api = (req, res) => {
  pedidos++;
  if (req.url === "/dados") {
    res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    return res.end(JSON.stringify({ mensagem: "olá do processo api", numero: 42, pedidos }));
  }
  if (req.url.startsWith("/widget")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(pagina("Widget", '<main id="widget-painel"><p>Pedidos à api</p><h1><b>' + pedidos + '</b></h1><p>o widget veio da api</p></main>'));
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end('{"erro":"rota inexistente"}');
};

const s = http.createServer((req, res) => {
  console.log(papel + ": " + req.method + " " + req.url);
  (papel === "api" ? api : web)(req, res);
});
s.listen(porta, host, () => {
  console.log(papel + " ouvindo em http://" + host + ":" + porta + " (PORTA_API=" + portaApi + ", LIFEOS_APP=" + process.env.LIFEOS_APP + ")");
  if (papel === "api") console.error("api: um aviso de teste no stderr");
});
`;

const MANIFESTO_PAINEL = {
  nome: "Painel",
  slug: "painel",
  icone: "apps",
  categoria: "Trabalho",
  descricao: "Um app de projeto de teste: o web mostra o que a api responde.",
  projeto: {
    // sem `pasta`: a ponte usa <LIFEOS_APPS_PASTA>/painel
    processos: [
      { nome: "web", comando: "node servidor.cjs web", principal: true },
      { nome: "api", comando: "node servidor.cjs api", saude: "/dados" },
    ],
    ligar_sozinho: true,
    widget: "/widget",
    tunel: { processo: "api" },
  },
};
const MANIFESTO_QUEBRADO = {
  nome: "Quebrado",
  slug: "quebrado",
  icone: "apps",
  categoria: "Trabalho",
  descricao: "Um app de projeto com o comando quebrado.",
  projeto: { processos: [{ nome: "web", comando: "node nao-existe.cjs" }], ligar_sozinho: true },
};

// ------------------------------------------------------------------ a ponte (um processo node, sem npx no meio)
interface Ponte {
  proc: ChildProcess;
  api: (metodo: string, caminho: string, corpo?: unknown) => Promise<any>;
  fechar: () => Promise<number | null>;
}
let ponte: Ponte | null = null;

async function esperarSaude(ms = 60_000) {
  const fim = Date.now() + ms;
  for (;;) {
    try {
      const r = await fetch(`${URL_PONTE}/api/saude`);
      if (r.status === 401 || r.ok) return;
    } catch {
      /* ainda não subiu */
    }
    if (Date.now() > fim) throw new Error(`a ponte não subiu em ${URL_PONTE}`);
    await new Promise((ok) => setTimeout(ok, 200));
  }
}

async function subirPonte(arquivo: string): Promise<Ponte> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_COFRE: P.cofre,
    LIFEOS_CONFIG: P.config,
    LIFEOS_DADOS: P.dados,
    LIFEOS_APPS_PASTA: P.apps,
    LIFEOS_APPS_PORTAS: FAIXA,
    LIFEOS_NGROK: NGROK,
    LIFEOS_MOTOR: "simulado",
    LIFEOS_CLAUDE_JSON: join(P.config, "claude.json"),
    LIFEOS_LOG: "warn",
  };
  delete env.NGROK_AUTHTOKEN;
  const proc = spawn(process.execPath, ["--import", "tsx", "--disable-warning=ExperimentalWarning", arquivo], { cwd: REPO, env, stdio: ["ignore", "ignore", "inherit"] });
  const morreu = new Promise<never>((_, nao) => proc.once("exit", (c) => nao(new Error(`a ponte saiu (código ${c}); a porta ${PORTA} está ocupada?`))));
  morreu.catch(() => {});
  await Promise.race([esperarSaude(), morreu]);
  const token = () => (existsSync(join(P.config, "token")) ? readFileSync(join(P.config, "token"), "utf8").trim() : "");
  const api = async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await fetch(URL_PONTE + caminho, {
      method: metodo,
      headers: { "X-LifeOS-Token": token(), ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const t = await r.text();
    if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${t}`);
    return t ? JSON.parse(t) : null;
  };
  // fechar como o systemd: SIGTERM no node (o aoFechar desliga os apps); SIGKILL só se passar do prazo
  const fechar = () =>
    new Promise<number | null>((ok) => {
      if (proc.exitCode !== null || proc.signalCode !== null) return ok(proc.exitCode);
      const prazo = setTimeout(() => proc.kill("SIGKILL"), 20_000);
      proc.once("exit", (c) => {
        clearTimeout(prazo);
        ok(c);
      });
      proc.kill("SIGTERM");
    });
  return { proc, api, fechar };
}

// ------------------------------------------------------------------ conferências no sistema
function portaAberta(porta: number): Promise<boolean> {
  return new Promise((ok) => {
    const c = createConnection({ port: porta, host: "127.0.0.1" });
    const fim = (v: boolean) => {
      c.destroy();
      ok(v);
    };
    c.setTimeout(1000, () => fim(false));
    c.once("connect", () => fim(true));
    c.once("error", () => fim(false));
  });
}
function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
/** Os processos vivos que rodam dentro de uma pasta (o `cwd` deles, por /proc). */
function processosNaPasta(pasta: string): number[] {
  const achados: number[] = [];
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const cwd = readlinkSync(`/proc/${d}/cwd`);
      if (cwd === pasta || cwd.startsWith(pasta + "/")) achados.push(Number(d));
    } catch {
      /* sumiu, ou não é nosso */
    }
  }
  return achados;
}
const pidDoNgrok = () => (existsSync(join(P.ngrok, "pid")) ? Number(readFileSync(join(P.ngrok, "pid"), "utf8").trim()) : null);

const projeto = async (slug = "painel") => (await ponte!.api("GET", `/api/apps/${slug}`)).projeto;
const proc = async (nome: string, slug = "painel") => (await projeto(slug)).processos.find((x: any) => x.nome === nome);

// ------------------------------------------------------------------ a tela
async function abrir(page: Page, rota: string) {
  await page.goto(`${URL_PONTE}/?semtour#/${rota}`);
  await page.locator("#abas a").first().waitFor({ timeout: 60_000 });
}
const quadro = async (page: Page, sel: string): Promise<Frame> => {
  const h = await page.locator(sel).elementHandle({ timeout: 30_000 });
  const f = await h!.contentFrame();
  if (!f) throw new Error(`sem documento em ${sel}`);
  return f;
};
async function print(alvo: Page | Locator, nome: string) {
  const page = "page" in alvo ? alvo.page() : alvo;
  await page.waitForTimeout(600);
  await (alvo as Page).screenshot({ path: PRINTS + nome });
}
async function tema(page: Page, t: "claro" | "escuro") {
  if ((await page.locator("html").getAttribute("data-tema")) !== t) await page.click("#btn-tema");
  await expect(page.locator("html")).toHaveAttribute("data-tema", t);
}

// ------------------------------------------------------------------ a preparação e a limpeza
test.beforeAll(() => {
  RAIZ = mkdtempSync(join(tmpdir(), "lifeos-apps-real-"));
  Object.assign(P, {
    config: join(RAIZ, "config"),
    dados: join(RAIZ, "dados"),
    cofre: join(RAIZ, "cofre"),
    apps: join(RAIZ, "apps"), // LIFEOS_APPS_PASTA: o código de cada app mora em <apps>/<slug>
    ngrok: join(RAIZ, "ngrok"), // o ngrok de mentira (o binário só aparece no meio do teste)
  });
  NGROK = join(P.ngrok, "bin", "ngrok");
  for (const p of Object.values(P)) mkdirSync(p, { recursive: true });
  for (const slug of ["painel", "quebrado"]) mkdirSync(join(P.apps, slug), { recursive: true });
  writeFileSync(join(P.apps, "painel", "servidor.cjs"), SERVIDOR_DO_APP);
  writeFileSync(join(P.apps, "quebrado", "LEIAME.txt"), "o comando deste app aponta para um arquivo que não existe\n");
});

test.afterAll(async () => {
  // o que sobrar (um teste que falhou no meio): a ponte, os processos do app e o ngrok de mentira
  if (ponte && ponte.proc.exitCode === null && ponte.proc.signalCode === null) {
    await Promise.race([ponte.fechar(), new Promise((r) => setTimeout(r, 15_000))]);
    if (ponte.proc.exitCode === null) ponte.proc.kill("SIGKILL");
  }
  for (const pid of RAIZ ? [...processosNaPasta(P.apps), ...processosNaPasta(P.ngrok), pidDoNgrok() ?? -1] : []) {
    if (pid > 0 && vivo(pid)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        /* já saiu */
      }
    }
  }
  if (RAIZ) rmSync(RAIZ, { recursive: true, force: true });
});

// ------------------------------------------------------------------ os testes
test("registrar pelo serviço de apps (o caminho do app_registrar) liga os processos; fechar a ponte desliga tudo", async () => {
  ponte = await subirPonte(join(AQUI, "apps-projeto-real-servidor.ts"));
  await ponte.api("POST", "/api/instalacao", { pasta: P.cofre, comeco: "vazio" });

  const m = await ponte.api("POST", "/api/teste/registrar", { manifesto: MANIFESTO_PAINEL });
  expect(m.slug).toBe("painel");
  expect(m.projeto.processos.map((x: any) => x.nome)).toEqual(["web", "api"]);
  // o manifesto ficou no cofre, no formato normalizado
  const yaml = readFileSync(join(P.cofre, ".lifeos/apps/painel/app.yaml"), "utf8");
  expect(yaml).toContain("projeto:");
  expect(yaml).toContain("node servidor.cjs api");
  await ponte.api("POST", "/api/teste/registrar", { manifesto: MANIFESTO_QUEBRADO });

  // o registro liga (ligar_sozinho): os dois ficam ligados, nas portas da faixa
  await expect.poll(async () => (await projeto()).processos.map((x: any) => x.estado), { timeout: 30_000 }).toEqual(["ligado", "ligado"]);
  const p = await projeto();
  expect(p.pasta).toBe(join(P.apps, "painel"));
  const portas = p.processos.map((x: any) => x.porta);
  for (const porta of portas) {
    expect(porta).toBeGreaterThanOrEqual(8100);
    expect(porta).toBeLessThanOrEqual(8109);
  }
  expect(p.url).toBe(`http://127.0.0.1:${portas[0]}/`);
  expect(p.widget_url).toBe(`http://127.0.0.1:${portas[0]}/widget`);
  // o app responde de verdade, e a api achou a porta pela variável PORTA_API
  const dados = await (await fetch(`http://127.0.0.1:${portas[1]}/dados`)).json();
  expect(dados.mensagem).toBe("olá do processo api");
  expect(await (await fetch(p.url)).text()).toContain(`api na porta ${portas[1]}`);
  // o quebrado vai a erro
  await expect.poll(async () => (await proc("web", "quebrado")).estado, { timeout: 30_000 }).toBe("erro");

  // fechar a ponte (SIGTERM): os processos do app morrem e as portas fecham
  const pids = p.processos.map((x: any) => x.pid);
  expect(await ponte.fechar()).toBe(0);
  for (const porta of portas) expect(await portaAberta(porta)).toBe(false);
  for (const pid of pids) expect(vivo(pid)).toBe(false);
  expect(processosNaPasta(P.apps)).toEqual([]);
});

test("a ponte (cli.ts) liga o app sozinha na subida, e a tela de Apps mostra o app no iframe com o dado da api", async ({ page }) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  ponte = await subirPonte(join(REPO, "ponte", "src", "cli.ts"));
  // ninguém pediu para ligar: a subida liga (ligar_sozinho)
  await expect.poll(async () => (await projeto()).processos.map((x: any) => x.estado), { timeout: 30_000 }).toEqual(["ligado", "ligado"]);
  const p = await projeto();

  await abrir(page, "apps/painel");
  const c = page.locator("#conteudo");
  await expect(c.locator("h1")).toContainText("Painel");
  await expect(c.locator(".pj-geral")).toHaveText("Ligado");
  await expect(c.locator(".pj-proc")).toHaveCount(2);
  await expect(c.locator('.pj-proc[data-pj-proc="api"]')).toContainText(`:${p.processos[1].porta}`);
  const iframe = c.locator("iframe.pj-tela");
  await expect(iframe).toHaveAttribute("src", p.url);
  const f = await quadro(page, "#conteudo iframe.pj-tela");
  await expect(f.locator("#app-painel h1")).toHaveText("Painel de teste");
  // o dado que o navegador buscou na api, de dentro do iframe
  await expect(f.locator("#dado")).toHaveText("Da api: olá do processo api (número 42)");
  await expect(c.locator('[data-pj="abrir"]')).toHaveAttribute("href", p.url);
  await print(page, "ligado-escuro.png");
  await tema(page, "claro");
  await expect.poll(() => f.evaluate(() => document.documentElement.dataset.tema)).toBe("claro");
  await print(page, "ligado-claro.png");
  await tema(page, "escuro");
  expect(erros).toEqual([]);
});

test("Desligar: o estado desligado e os processos morrem (as portas fecham); Ligar traz de volta", async ({ page }) => {
  const antes = await projeto();
  const portas = antes.processos.map((x: any) => x.porta);
  const pids = antes.processos.map((x: any) => x.pid);
  for (const porta of portas) expect(await portaAberta(porta)).toBe(true);

  await abrir(page, "apps/painel");
  const c = page.locator("#conteudo");
  await expect(c.locator("iframe.pj-tela")).toBeVisible();
  await c.locator('.pj-acoes [data-pj="desligar"]').click();
  await expect(c.locator('[data-pj-vazio="desligado"]')).toBeVisible();
  await expect(c.locator(".pj-geral")).toHaveText("Desligado");
  await expect(c.locator('.pj-proc[data-estado="desligado"]')).toHaveCount(2);
  const p = await projeto();
  expect(p.processos.map((x: any) => x.estado)).toEqual(["desligado", "desligado"]);
  expect(p.url).toBeNull();
  for (const porta of portas) expect(await portaAberta(porta)).toBe(false);
  for (const pid of pids) expect(vivo(pid)).toBe(false);
  expect(processosNaPasta(join(P.apps, "painel"))).toEqual([]);
  await print(page, "desligado-escuro.png");

  await c.locator('[data-pj-vazio="desligado"] [data-pj="ligar"]').click();
  await expect(c.locator(".pj-geral")).toHaveText("Ligado", { timeout: 30_000 });
  const f = await quadro(page, "#conteudo iframe.pj-tela");
  await expect(f.locator("#dado")).toContainText("olá do processo api");
  const depois = await projeto();
  // a mesma porta depois de religar (a guardada em apps-portas.json)
  expect(depois.processos.map((x: any) => x.porta)).toEqual(portas);
  for (const porta of portas) expect(await portaAberta(porta)).toBe(true);
});

test("Reiniciar muda o desde (e o pid) de cada processo", async ({ page }) => {
  const antes = await projeto();
  await abrir(page, "apps/painel");
  const c = page.locator("#conteudo");
  await expect(c.locator(".pj-geral")).toHaveText("Ligado");
  await page.waitForTimeout(1100); // o desde é ISO com milissegundos, mas dá folga
  await c.locator('.pj-acoes [data-pj="reiniciar"]').click();
  await expect
    .poll(async () => {
      const p = await projeto();
      return p.processos.every((x: any, i: number) => x.estado === "ligado" && x.desde !== antes.processos[i].desde && x.pid !== antes.processos[i].pid);
    }, { timeout: 30_000 })
    .toBe(true);
  await expect(c.locator(".pj-geral")).toHaveText("Ligado");
  const f = await quadro(page, "#conteudo iframe.pj-tela");
  await expect(f.locator("#dado")).toContainText("olá do processo api");
});

test("Logs: a gaveta mostra o que o app imprimiu (stdout e stderr) e as linhas da ponte", async ({ page }) => {
  await abrir(page, "apps/painel");
  const c = page.locator("#conteudo");
  await expect(c.locator(".pj-geral")).toHaveText("Ligado");
  await c.locator('.pj-acoes [data-pj="logs"]').click();
  const g = c.locator("#pj-logs");
  await expect(g).toBeVisible();
  const p = await projeto();
  await expect(g).toContainText(`web ouvindo em http://127.0.0.1:${p.processos[0].porta} (PORTA_API=${p.processos[1].porta}, LIFEOS_APP=painel)`);
  await expect(g).toContainText("api: GET /dados");
  await expect(g).toContainText("[lifeos] pronto em");
  await expect(g.locator(".pj-l.err", { hasText: "um aviso de teste no stderr" }).first()).toBeVisible();
  await print(page, "logs-escuro.png");
  // só a api
  await g.locator('[data-pj-filtro="api"]').click();
  await expect(g.locator(".pj-l", { hasText: "web ouvindo" })).toHaveCount(0);
  await expect(g).toContainText("api ouvindo em");
  await tema(page, "claro");
  await print(page, "logs-claro.png");
  await tema(page, "escuro");
  // o arquivo de log também tem
  expect(readFileSync(join(P.dados, "apps-logs", "painel", "api.log"), "utf8")).toContain("api: GET /dados");
});

test("matar o processo por fora (kill no pid): a ponte religa sozinha", async ({ page }) => {
  const antes = await proc("api");
  expect(antes.estado).toBe("ligado");
  process.kill(antes.pid, "SIGKILL");
  // caiu: religa em 2 s, noutro pid, na mesma porta
  await expect
    .poll(async () => {
      const x = await proc("api");
      return x.estado === "ligado" && x.pid !== antes.pid && x.porta === antes.porta;
    }, { timeout: 30_000 })
    .toBe(true);
  expect(vivo(antes.pid)).toBe(false);
  expect(await portaAberta(antes.porta)).toBe(true);
  const { linhas } = await ponte!.api("GET", "/api/apps/painel/projeto/logs?processo=api&linhas=200");
  expect(linhas.some((l: any) => /^\[lifeos\] Caiu \(saiu pelo sinal SIGKILL\)/.test(l.texto))).toBe(true);
  expect(linhas.some((l: any) => /^\[lifeos\] religando na porta/.test(l.texto))).toBe(true);
  // a tela continua com o app e o dado da api nova
  await abrir(page, "apps/painel");
  const f = await quadro(page, "#conteudo iframe.pj-tela");
  await expect(f.locator("#dado")).toContainText("olá do processo api");
  await expect(page.locator("#conteudo .pj-geral")).toHaveText("Ligado");
});

test("um processo com o comando quebrado: estado erro, com o motivo e o log na tela", async ({ page }) => {
  const x = await proc("web", "quebrado");
  expect(x.estado).toBe("erro");
  // a linha que explica (não o rodapé "Node.js v…" do node)
  expect(x.erro).toMatch(/^Saiu com o código 1 antes de ficar pronto\. Última linha de erro: Error: Cannot find module '.*nao-existe\.cjs'/);
  await abrir(page, "apps/quebrado");
  const c = page.locator("#conteudo");
  await expect(c.locator(".pj-geral")).toHaveText("Com erro");
  const erro = c.locator('[data-pj-vazio="erro"]');
  await expect(erro).toBeVisible();
  await expect(erro.locator(".pj-erro-msg")).toContainText("Saiu com o código 1 antes de ficar pronto. Última linha de erro: Error: Cannot find module");
  await expect(erro.locator(".pj-erro-log")).toContainText("Cannot find module");
  await expect(erro.locator(".pj-erro-log")).toContainText("nao-existe.cjs");
  await print(page, "erro-escuro.png");
  await tema(page, "claro");
  await print(page, "erro-claro.png");
  await tema(page, "escuro");
  // Tentar de novo: volta a erro (o comando continua quebrado)
  const desde = x.desde;
  await erro.locator('[data-pj="reiniciar"]').click();
  await expect.poll(async () => (await proc("web", "quebrado")).desde !== desde, { timeout: 20_000 }).toBe(true);
  await expect.poll(async () => (await proc("web", "quebrado")).estado, { timeout: 20_000 }).toBe("erro");
  await expect(c.locator('[data-pj-vazio="erro"]')).toBeVisible();
});

test("o widget no Início: a rota /widget do app num iframe", async ({ page }) => {
  const p = await projeto();
  await abrir(page, "");
  const w = page.locator('[data-w="app:painel"]');
  await expect(w).toBeVisible({ timeout: 20_000 });
  await w.scrollIntoViewIfNeeded();
  const fw = w.locator("iframe.wd-pj-frame");
  await expect(fw).toHaveAttribute("src", `${p.widget_url}?tema=escuro`);
  const f = await quadro(page, '[data-w="app:painel"] iframe.wd-pj-frame');
  await expect(f.locator("#widget-painel")).toContainText("o widget veio da api");
  await print(w, "widget-escuro.png");
  await tema(page, "claro");
  await expect(fw).toHaveAttribute("src", `${p.widget_url}?tema=claro`);
  const f2 = await quadro(page, '[data-w="app:painel"] iframe.wd-pj-frame');
  await expect(f2.locator("#widget-painel")).toContainText("o widget veio da api");
  await print(w, "widget-claro.png");
  await tema(page, "escuro");
});

test("Internet: sem o ngrok, a instrução; com o ngrok (de mentira), a URL pública; Desligar túnel mata o ngrok", async ({ page }) => {
  await abrir(page, "apps/painel");
  const c = page.locator("#conteudo");
  await expect(c.locator(".pj-geral")).toHaveText("Ligado");
  await c.locator('[data-pj="internet"]').click();
  const net = c.locator("#pj-net");
  await expect(net.locator('[data-pj-ngrok="sem-ngrok"]')).toBeVisible();
  await expect(net).toContainText("falta o ngrok");
  await expect(net.locator("code", { hasText: "ngrok config add-authtoken <seu-token>" })).toBeVisible();
  await print(page, "sem-ngrok-escuro.png");
  // pela API, ligar o túnel sem ngrok dá erro com a instrução
  const semNgrok = await ponte!.api("POST", "/api/apps/painel/projeto/tunel", { ligar: true });
  expect(semNgrok.tunel.estado).toBe("erro");
  expect(semNgrok.tunel.erro).toContain("O ngrok não está instalado");

  // a pessoa instala e autentica o ngrok (o de mentira) e clica em "Conferir de novo"
  mkdirSync(join(P.ngrok, "bin"), { recursive: true });
  writeFileSync(join(P.ngrok, "ngrok.yml"), 'version: "3"\nagent:\n  authtoken: abcdEFGH12345678teste\n');
  writeFileSync(
    NGROK,
    `#!/usr/bin/env bash
D="${P.ngrok}"
if [ "$1" = "config" ]; then echo "Valid configuration file at $D/ngrok.yml"; exit 0; fi
echo "$@" > "$D/args"
echo $$ > "$D/pid"
echo '{"lvl":"info","msg":"starting web service","obj":"app","addr":"127.0.0.1:4040"}'
echo '{"lvl":"info","msg":"started tunnel","obj":"tunnels","name":"command_line","addr":"http://'"$2"'","url":"${URL_TUNEL}"}'
exec sleep 100000
`,
  );
  chmodSync(NGROK, 0o755);
  await net.locator('[data-pj="conferir"]').click();
  await expect(net.locator('[data-pj-ngrok="sem-ngrok"]')).toHaveCount(0, { timeout: 10_000 });
  await expect(net.locator('[data-pj-tunel="erro"], [data-pj-tunel="desligado"]')).toBeVisible();

  // ligar o túnel: o ngrok sobe para a porta da api e a URL aparece
  await net.locator('[data-pj="tunel-ligar"]').click();
  await expect(net.locator('[data-pj-tunel="ligado"]')).toBeVisible({ timeout: 20_000 });
  await expect(net.locator("[data-pj-url]")).toHaveText(URL_TUNEL);
  const api = await proc("api");
  expect(readFileSync(join(P.ngrok, "args"), "utf8").trim()).toBe(`http 127.0.0.1:${api.porta} --log stdout --log-format json`);
  const pid = pidDoNgrok()!;
  expect(vivo(pid)).toBe(true);
  expect((await projeto()).tunel).toMatchObject({ processo: "api", estado: "ligado", url: URL_TUNEL, erro: null });
  await print(page, "tunel-ligado-escuro.png");
  await tema(page, "claro");
  await print(page, "tunel-ligado-claro.png");
  await tema(page, "escuro");

  // tirar da internet: o script do ngrok morre
  await net.locator('[data-pj="tunel-desligar"]').click();
  await expect(net.locator('[data-pj-tunel="desligado"]')).toBeVisible();
  await expect.poll(() => vivo(pid), { timeout: 10_000 }).toBe(false);
  expect((await projeto()).tunel).toMatchObject({ estado: "desligado", url: null });
});

test("fechar a ponte (SIGTERM): nenhum processo do app nem o ngrok fica vivo", async () => {
  // o túnel no ar de novo, para conferir que ele também morre
  const comTunel = await ponte!.api("POST", "/api/apps/painel/projeto/tunel", { ligar: true });
  expect(comTunel.tunel.estado).toBe("ligado");
  const ngrok = pidDoNgrok()!;
  expect(vivo(ngrok)).toBe(true);
  const p = await projeto();
  const portas = p.processos.map((x: any) => x.porta);
  const pids = p.processos.map((x: any) => x.pid);
  expect(processosNaPasta(P.apps).length).toBeGreaterThanOrEqual(2);

  expect(await ponte!.fechar()).toBe(0);
  for (const porta of [...portas, PORTA]) expect(await portaAberta(porta)).toBe(false);
  for (const pid of [...pids, ngrok]) expect(vivo(pid)).toBe(false);
  expect(processosNaPasta(P.apps)).toEqual([]);
});
