import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { PASTA_DO_KIT } from "../../ponte/src/artefatos/kit.ts";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import { migrarBancoDoApp } from "../../ponte/src/apps/dados-app.ts";
import { appUsaOKit, KIT_NO_APP, levarKitAoApp } from "../../ponte/src/apps/kit-do-app.ts";
import { esperar } from "./apps-projeto-ajuda.ts";

/**
 * O modelo de app com o kit (onda 2.3; docs/reestruturacao/spec.md §3.1, §3.3, §8): `modelos/app-react/` e o exemplo
 * refeito com ele. O kit vai para `tela/vendor/lifeos-ui/` do app (`kit-do-app.ts`); o servidor (Fastify) responde a
 * API e a tela embaixo do prefixo do portão. Os servidores rodam com o node desta máquina nas portas 9620–9623; o build
 * de verdade no Docker (projeto `lifeos-teste-modelo-react`, porta 9625) só com `LIFEOS_TESTE_DOCKER=1`.
 */

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODELO = join(RAIZ, "modelos/app-react");
const EXEMPLO = join(RAIZ, "modelos/app-exemplo");
const NODE_MODULES = dirname(dirname(createRequire(import.meta.url).resolve("fastify/package.json")));
let tmp: string;
const filhos: ChildProcess[] = [];

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-teste-modelo-react-"));
});
afterAll(() => {
  for (const f of filhos) f.kill();
  rmSync(tmp, { recursive: true, force: true });
});

/** Um kit falso: `ui/package.json` e `ui/dist/` com o guia e um `.map` (que não vão para o app). */
function kitFalso(nome: string, versao = "0.1.0") {
  const ui = join(tmp, nome);
  mkdirSync(join(ui, "dist/guia/assets"), { recursive: true });
  mkdirSync(join(ui, "dist/tipos"), { recursive: true });
  writeFileSync(join(ui, "package.json"), JSON.stringify({ name: "@lifeos/ui", version: versao, type: "module", main: "./dist/index.js", scripts: { build: "vite build" }, devDependencies: { vite: "^8" }, peerDependencies: { react: ">=19" } }));
  writeFileSync(join(ui, "dist/index.js"), `export const v = "${versao}";\n`);
  writeFileSync(join(ui, "dist/index.js.map"), "{}");
  writeFileSync(join(ui, "dist/kit.css"), ":root{}\n");
  writeFileSync(join(ui, "dist/tipos/index.d.ts"), "export {};\n");
  writeFileSync(join(ui, "dist/guia/index.html"), "<p>guia</p>");
  return join(ui, "dist");
}

/** Os arquivos de uma pasta (caminhos relativos com `/`). */
const arvore = (p: string, base = p): string[] =>
  readdirSync(p, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? arvore(join(p, d.name), base) : [join(p, d.name).slice(base.length + 1).split("\\").join("/")]));

describe("kit-do-app: o kit vai para tela/vendor/lifeos-ui do app", () => {
  it("só para a tela que pede o kit pela pasta; sem o kit construído, nada muda", () => {
    const app = join(tmp, "app-sem");
    mkdirSync(join(app, "tela"), { recursive: true });
    expect(levarKitAoApp(app, kitFalso("ui-a"))).toBe("nao-usa");
    writeFileSync(join(app, "tela/package.json"), JSON.stringify({ dependencies: { "@lifeos/ui": "^0.1.0" } }));
    expect(appUsaOKit(app)).toBe(false);
    writeFileSync(join(app, "tela/package.json"), JSON.stringify({ dependencies: { "@lifeos/ui": "file:vendor/lifeos-ui" } }));
    expect(appUsaOKit(app)).toBe(true);
    expect(levarKitAoApp(app, join(tmp, "nao-existe/dist"))).toBe("sem-kit");
    expect(existsSync(join(app, KIT_NO_APP))).toBe(false);
  });

  it("copia o package.json enxuto e o dist sem o guia nem os mapas; igual não reescreve; kit novo troca tudo", () => {
    const app = join(tmp, "app-com");
    mkdirSync(join(app, "tela"), { recursive: true });
    writeFileSync(join(app, "tela/package.json"), JSON.stringify({ dependencies: { "@lifeos/ui": "file:vendor/lifeos-ui" } }));
    const kit = kitFalso("ui-b");
    expect(levarKitAoApp(app, kit)).toBe("copiado");
    const destino = join(app, KIT_NO_APP);
    expect(arvore(destino).sort()).toEqual(["dist/index.js", "dist/kit.css", "dist/tipos/index.d.ts", "package.json"]);
    const pj = JSON.parse(readFileSync(join(destino, "package.json"), "utf8"));
    expect(pj).toEqual({ name: "@lifeos/ui", version: "0.1.0", type: "module", main: "./dist/index.js", peerDependencies: { react: ">=19" } });
    expect(levarKitAoApp(app, kit)).toBe("igual");
    // um arquivo a mais no app (sobra de um kit velho) conta como diferente e some na troca
    writeFileSync(join(destino, "dist/velho.js"), "x");
    expect(levarKitAoApp(app, kitFalso("ui-c", "0.2.0"))).toBe("copiado");
    expect(existsSync(join(destino, "dist/velho.js"))).toBe(false);
    expect(readFileSync(join(destino, "dist/index.js"), "utf8")).toMatch(/0\.2\.0/);
    expect(readdirSync(join(app, "tela/vendor"))).toEqual(["lifeos-ui"]);
  });
});

describe("o modelo e o exemplo", () => {
  it("os contratos valem; a tela pede o kit pela pasta (install-links) e a pasta do kit fica fora do repositório", () => {
    for (const [pasta, slug] of [
      [MODELO, "meu-app"],
      [EXEMPLO, "exemplo"],
    ] as const) {
      const r = validarContrato(readFileSync(join(pasta, "lifeos-app.json"), "utf8"), slug);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      if (r.ok) expect(r.contrato).toMatchObject({ tela: { modo: "servidor", pasta: "tela" }, servidor: { runtime: "node", entrada: "servidor/index.mjs" }, dados: { banco: "sqlite" } });
      expect(appUsaOKit(pasta)).toBe(true);
      expect(readFileSync(join(pasta, "tela/.npmrc"), "utf8")).toMatch(/^install-links=true$/m);
      const lock = JSON.parse(readFileSync(join(pasta, "tela/package-lock.json"), "utf8"));
      expect(lock.packages["node_modules/@lifeos/ui"]).toMatchObject({ resolved: "file:vendor/lifeos-ui" });
      expect(lock.packages["node_modules/@lifeos/ui"].integrity).toBeUndefined();
      expect(readFileSync(join(pasta, ".dockerignore"), "utf8")).toMatch(/node_modules/);
    }
    expect(readFileSync(join(RAIZ, ".gitignore"), "utf8")).toMatch(/^modelos\/\*\/tela\/vendor\/$/m);
  });

  it("o compose segue o padrão (porta em 127.0.0.1, rede, volumes, usuário, restart, saúde) e passa LIFEOS_BASE ao build", () => {
    const c = parse(readFileSync(join(MODELO, "infra/compose.yaml"), "utf8"));
    const app = c.services.app;
    expect(app.build).toEqual({ context: "..", dockerfile: "infra/Dockerfile", args: { LIFEOS_BASE: "${LIFEOS_BASE:-/}" } });
    expect(app.restart).toBe("unless-stopped");
    expect(app.user).toBe("${LIFEOS_UID:-1000}:${LIFEOS_GID:-1000}");
    expect(app.ports).toEqual(["127.0.0.1:${LIFEOS_PORTA:?o LifeOS escolhe a porta}:8080"]);
    expect(app.volumes.map((v: string) => v.split(":").at(-1))).toEqual(["/dados", "/arquivos"]);
    expect(app.environment).toMatchObject({ PORT: "8080", LIFEOS_BASE: "${LIFEOS_BASE:-/}", LIFEOS_DB: "${LIFEOS_DB:-/dados/app.db}", LIFEOS_CHAVE_PUBLICA: "${LIFEOS_CHAVE_PUBLICA:-}", LIFEOS_ROTAS_PUBLICAS: "${LIFEOS_ROTAS_PUBLICAS:-}" });
    expect(app.healthcheck.test.join(" ")).toMatch(/api\/oi/);
    // os segredos (onda 3.4): o arquivo que o LifeOS dá, lido pelo env_file (sem ele, nada)
    expect(app.env_file).toEqual([{ path: "${LIFEOS_SEGREDOS:-/dev/null}", required: false }]);
    expect(c.networks.rede.name).toBe("${LIFEOS_REDE:?o LifeOS dá o nome da rede}");
    const df = readFileSync(join(MODELO, "infra/Dockerfile"), "utf8");
    expect(df.match(/^FROM /gm)).toHaveLength(3);
    expect(df).toMatch(/COPY tela\/vendor\/ \.\/vendor\//);
    expect(df).toMatch(/ARG LIFEOS_BASE/);
  });

  it("o exemplo é o modelo: a mesma infra, o mesmo servidor, o mesmo cliente da API e a mesma entrada da tela", () => {
    for (const f of ["infra/Dockerfile", "infra/compose.yaml", "servidor/index.mjs", "servidor/banco.mjs", "tela/src/api.ts", "tela/src/main.tsx", "tela/src/widget.css", "tela/vite.config.ts", "tela/tsconfig.json", "tela/.npmrc", ".dockerignore"])
      expect(readFileSync(join(EXEMPLO, f), "utf8"), f).toBe(readFileSync(join(MODELO, f), "utf8"));
    // a tela do exemplo usa os estados do kit
    const tela = readFileSync(join(EXEMPLO, "tela/src/App.tsx"), "utf8");
    for (const c of ["<Carregando", "<Vazio", "<Erro", "<Lista", "<Formulario", "useTemaDoLifeOS()", "Nada por aqui ainda"]) expect(tela).toContain(c);
  });

  it("o widget (onda 2.4): a rota widget no contrato, a entrada escolhe o Widget, os estados e o guia curto no modelo", () => {
    for (const [pasta, slug] of [
      [MODELO, "meu-app"],
      [EXEMPLO, "exemplo"],
    ] as const) {
      const r = validarContrato(readFileSync(join(pasta, "lifeos-app.json"), "utf8"), slug);
      expect(r.ok && r.contrato.widget).toBe("widget");
      expect(readFileSync(join(pasta, "tela/src/main.tsx"), "utf8")).toMatch(/rota === "widget" \? <Widget \/> : <App \/>/);
      const w = readFileSync(join(pasta, "tela/src/Widget.tsx"), "utf8");
      for (const c of ["useTemaDoLifeOS()", "<Carregando", "<Erro", 'import "./widget.css"']) expect(w, `${slug}: ${c}`).toContain(c);
      // nada de cor fixa no CSS do app: só as variáveis do kit
      for (const css of ["tela/src/widget.css", ...(existsSync(join(pasta, "tela/src/estilo.css")) ? ["tela/src/estilo.css"] : [])])
        expect(readFileSync(join(pasta, css), "utf8"), css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    }
    expect(readFileSync(join(EXEMPLO, "tela/src/Widget.tsx"), "utf8")).toMatch(/"item" : "itens"/);
    const guia = readFileSync(join(MODELO, "GUIA.md"), "utf8");
    for (const c of ["Carregando", "Vazio", "Erro", "var(--", "pt-BR", "widget"]) expect(guia).toContain(c);
    expect(existsSync(join(RAIZ, "docs/guia-de-estilo.md"))).toBe(true);
  });
});

/** Copia o servidor de um modelo para uma pasta temporária, com os node_modules da raiz, e sobe com o node daqui. */
async function subirServidor(modelo: string, nome: string, porta: number, comTela: boolean, extra: Record<string, string> = {}) {
  const app = join(tmp, nome);
  cpSync(join(modelo, "servidor"), join(app, "servidor"), { recursive: true });
  symlinkSync(NODE_MODULES, join(app, "servidor/node_modules"), "dir");
  const tela = join(app, "tela-pronta");
  if (comTela) {
    mkdirSync(join(tela, "assets"), { recursive: true });
    writeFileSync(join(tela, "index.html"), '<!doctype html><div id="raiz"></div><script type="module" src="/apps/teste/assets/a.js"></script>');
    writeFileSync(join(tela, "assets/a.js"), "console.log(1)");
  }
  const banco = join(app, "app.db");
  migrarBancoDoApp(app, banco);
  const f = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", join(app, "servidor/index.mjs")], {
    env: { ...process.env, PORT: String(porta), LIFEOS_BASE: "/apps/teste/", LIFEOS_APP: nome, LIFEOS_DB: banco, LIFEOS_TELA: `${tela}/`, ...extra },
    stdio: "ignore",
  });
  filhos.push(f);
  const raiz = `http://127.0.0.1:${porta}`;
  await esperar(async () => (await fetch(`${raiz}/apps/teste/api/oi`).catch(() => null))?.ok === true, 10000);
  return raiz;
}

describe("o servidor do modelo (Fastify) embaixo do prefixo", () => {
  it("a API e a tela sob /apps/teste/, também sem o prefixo; caminho da tela devolve o index.html; /api/ que não existe, 404", async () => {
    const r = await subirServidor(MODELO, "modelo", 9620, true);
    expect(await (await fetch(`${r}/apps/teste/api/oi`)).json()).toMatchObject({ ok: true, banco: true });
    expect((await fetch(`${r}/api/oi`)).status).toBe(200);
    const idx = await fetch(`${r}/apps/teste/?tema=claro`);
    expect(idx.headers.get("content-type")).toMatch(/text\/html/);
    expect(await idx.text()).toMatch(/<div id="raiz">/);
    expect(await (await fetch(`${r}/apps/teste/assets/a.js`)).text()).toBe("console.log(1)");
    expect(await (await fetch(`${r}/apps/teste/uma/rota/da/tela`)).text()).toMatch(/<div id="raiz">/);
    const nada = await fetch(`${r}/apps/teste/api/nada`);
    expect(nada.status).toBe(404);
    expect(await nada.json()).toMatchObject({ ok: false });
  });

  it("sem a tela construída, a página diz o que fazer (e a API responde)", async () => {
    const r = await subirServidor(MODELO, "sem-tela", 9621, false);
    const pag = await fetch(`${r}/apps/teste/`);
    expect(pag.status).toBe(200);
    expect(await pag.text()).toMatch(/A tela de sem-tela ainda não foi construída/);
  });

  it("o exemplo: lista, cria (recusa o vazio e o longo) e apaga itens no banco", async () => {
    const r = await subirServidor(EXEMPLO, "exemplo", 9622, true);
    const api = `${r}/apps/teste/api/itens`;
    const post = (corpo: unknown) => fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    expect(await (await fetch(`${r}/apps/teste/api/oi`)).json()).toMatchObject({ ok: true, app: "exemplo", mensagem: "Oi do app de exemplo" });
    expect(await (await fetch(api)).json()).toEqual({ itens: [] });
    const a = await post({ texto: " comprar pão " });
    expect(a.status).toBe(201);
    const { item } = (await a.json()) as { item: { id: number; texto: string } };
    expect(item.texto).toBe("comprar pão");
    await post({ texto: "regar as plantas" });
    expect(await (await post({ texto: "  " })).json()).toEqual({ ok: false, erro: "Escreva alguma coisa" });
    expect((await post({ texto: "x".repeat(201) })).status).toBe(400);
    expect(((await (await fetch(api)).json()) as { itens: Array<{ texto: string }> }).itens.map((i) => i.texto)).toEqual(["regar as plantas", "comprar pão"]);
    expect(await (await fetch(`${api}/${item.id}`, { method: "DELETE" })).json()).toEqual({ ok: true });
    const de_novo = await fetch(`${api}/${item.id}`, { method: "DELETE" });
    expect(de_novo.status).toBe(404);
    expect(((await de_novo.json()) as { erro: string }).erro).toMatch(/não existe mais/);
    expect(((await (await fetch(api)).json()) as { itens: unknown[] }).itens).toHaveLength(1);
  });
});

describe("a chave das rotas públicas (onda 3.3)", () => {
  it("o exemplo declara a rota pública; o servidor (o mesmo do modelo) confere X-API-Key só nela", async () => {
    const r0 = validarContrato(readFileSync(join(EXEMPLO, "lifeos-app.json"), "utf8"), "exemplo");
    expect(r0.ok && r0.contrato.rotas.publicas).toEqual(["api/publica"]);
    const chave = "a".repeat(64);
    const r = await subirServidor(EXEMPLO, "exemplo-publico", 9623, false, { LIFEOS_CHAVE_PUBLICA: chave, LIFEOS_ROTAS_PUBLICAS: "api/publica" });
    const publica = `${r}/apps/teste/api/publica`;
    const sem = await fetch(publica);
    expect(sem.status).toBe(401);
    expect(await sem.json()).toEqual({ ok: false, erro: expect.stringMatching(/^chave faltando/) });
    const errada = await fetch(publica, { headers: { "x-api-key": "b".repeat(64) } });
    expect(errada.status).toBe(401);
    expect(await errada.json()).toEqual({ ok: false, erro: "chave errada" });
    expect((await fetch(publica, { headers: { "x-api-key": "curta" } })).status).toBe(401);
    expect(await (await fetch(`${publica}?x=1`, { headers: { "x-api-key": chave } })).json()).toMatchObject({ ok: true, app: "exemplo", mensagem: "Oi da internet", itens: 0 });
    // sem o prefixo também (direto na porta), e o POST de uma automação cria um item
    expect((await fetch(`${r}/api/publica`)).status).toBe(401);
    const criado = await fetch(publica, { method: "POST", headers: { "x-api-key": chave, "content-type": "application/json" }, body: JSON.stringify({ texto: "veio de fora" }) });
    expect(criado.status).toBe(201);
    // as outras rotas não pedem chave (pela internet, o portão nem deixa chegar)
    expect(await (await fetch(`${r}/apps/teste/api/itens`)).json()).toMatchObject({ itens: [{ texto: "veio de fora" }] });
    expect((await fetch(`${r}/apps/teste/api/oi`)).status).toBe(200);
  });

  it("sem LIFEOS_CHAVE_PUBLICA, a rota pública recusa tudo (nunca fica aberta)", async () => {
    const r = await subirServidor(MODELO, "modelo-sem-chave", 9624, false, { LIFEOS_ROTAS_PUBLICAS: "api/oi2" });
    expect((await fetch(`${r}/apps/teste/api/oi2`, { headers: { "x-api-key": "qualquer" } })).status).toBe(401);
    expect((await fetch(`${r}/apps/teste/api/oi`)).status).toBe(200);
  });
});

const COM_DOCKER = process.env.LIFEOS_TESTE_DOCKER === "1";

describe.skipIf(!COM_DOCKER)("o modelo no Docker de verdade (LIFEOS_TESTE_DOCKER=1)", () => {
  const PROJETO = "lifeos-teste-modelo-react";
  let app: string;
  let env: NodeJS.ProcessEnv;
  const compose = (...args: string[]) => execFileSync("docker", ["compose", "-p", PROJETO, "-f", join(app, "infra/compose.yaml"), ...args], { cwd: app, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 600_000 });

  beforeAll(() => {
    app = join(tmp, "docker/meu-app");
    cpSync(MODELO, app, { recursive: true, filter: (s) => !/[\\/](node_modules|dist|vendor)$/.test(s) });
    expect(existsSync(join(PASTA_DO_KIT, "index.js")), "construa o kit antes: npm run build -w ui").toBe(true);
    expect(levarKitAoApp(app)).toBe("copiado");
    const dados = join(tmp, "docker/dados");
    mkdirSync(join(dados, "dados"), { recursive: true });
    mkdirSync(join(dados, "arquivos"), { recursive: true });
    env = {
      ...process.env,
      LIFEOS_PORTA: "9625",
      LIFEOS_REDE: `${PROJETO}-rede`,
      LIFEOS_BASE: "/apps/meu-app/",
      LIFEOS_APP: "meu-app",
      LIFEOS_PASTA_DADOS: join(dados, "dados"),
      LIFEOS_PASTA_ARQUIVOS: join(dados, "arquivos"),
      LIFEOS_UID: String(process.getuid?.() ?? 1000),
      LIFEOS_GID: String(process.getgid?.() ?? 1000),
    };
  }, 30_000);

  afterAll(() => {
    try {
      compose("down", "--rmi", "local", "-v");
    } catch {
      /* nada subiu */
    }
  }, 120_000);

  it("constrói a tela e o servidor num container; /api/ e a tela respondem embaixo do prefixo", async () => {
    compose("up", "-d", "--build", "--wait");
    const r = "http://127.0.0.1:9625/apps/meu-app/";
    expect(await (await fetch(`${r}api/oi`)).json()).toMatchObject({ ok: true, banco: true });
    const html = await (await fetch(r)).text();
    const js = html.match(/src="(\/apps\/meu-app\/assets\/[^"]+\.js)"/)?.[1];
    const css = html.match(/href="(\/apps\/meu-app\/assets\/[^"]+\.css)"/)?.[1];
    expect(js, html).toBeTruthy();
    expect(css, html).toBeTruthy();
    expect((await fetch(`http://127.0.0.1:9625${js}`)).status).toBe(200);
    // o CSS do kit foi junto: as variáveis dos dois temas
    const estilo = await (await fetch(`http://127.0.0.1:9625${css}`)).text();
    expect(estilo).toMatch(/data-tema="?claro"?/);
    expect(estilo).toMatch(/--bg/);
  }, 600_000);
});
