import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pastasDoApp } from "../../ponte/src/apps/dados-app.ts";
import { criarServicoDePacotes, exportarApp, extrairZip, montarZip, NAO_E_APP, PASTA_DOS_DADOS, type EntradaDoZip } from "../../ponte/src/apps/pacote.ts";
import { lerConcessoes } from "../../ponte/src/apps/permissoes-app.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";

/**
 * Onda 4.4 (docs/reestruturacao/plan/fase4_criar-app-pelo-chat.md): importar e exportar um app plugin. O zip é lido e
 * escrito pelo `pacote.ts` (zlib do Node). O Docker é falso (um `ligar` que só anota); a pasta dos apps, a de dados e a
 * temporária são do teste (nunca `~/lifeos`, `~/lifeos-apps` nem `~/.local/share/lifeos`). A ponte só por `inject`
 * (Host na porta 9670, nada escuta).
 */

let tmp: string;
let apps: string;
let dados: string;
let temporaria: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "lifeos-pacote-"));
  apps = join(tmp, "apps");
  dados = join(tmp, "dados");
  temporaria = join(tmp, "tmp");
  mkdirSync(apps, { recursive: true });
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const CONTRATO = {
  contrato: 1,
  slug: "plantas",
  nome: "Plantas",
  descricao: "Rega e adubo das plantas da casa.",
  servidor: { runtime: "node", entrada: "servidor/index.mjs" },
  dados: { banco: "sqlite", arquivos: true },
  servicos: [{ nome: "lembretes", tipo: "worker", entrada: "servidor/lembretes.mjs" }],
  rotas: { publicas: ["api/webhook"] },
  permissoes: ["agenda", "avisos"],
  segredos: ["CHAVE_DO_TEMPO"],
};

/** Um app Plantas na pasta dos apps, com o lixo que não deve sair na exportação. */
function appPlantas(slug = "plantas") {
  const pasta = join(apps, slug);
  const escrever = (rel: string, texto: string) => {
    mkdirSync(join(pasta, rel, ".."), { recursive: true });
    writeFileSync(join(pasta, rel), texto);
  };
  escrever("lifeos-app.json", JSON.stringify({ ...CONTRATO, slug }, null, 2));
  escrever("README.md", "# Plantas\n");
  escrever("servidor/index.mjs", "import { createServer } from 'node:http';\ncreateServer((q, r) => r.end('oi')).listen(process.env.PORT);\n");
  escrever("servidor/lembretes.mjs", "console.log('lembretes');\n");
  escrever("servidor/migracoes/001-plantas.sql", "CREATE TABLE plantas (id INTEGER PRIMARY KEY, nome TEXT);\n");
  escrever("tela/index.html", "<h1>Plantas</h1>\n");
  escrever("script.sh", "#!/bin/sh\necho oi\n");
  // fica de fora
  escrever("node_modules/lixo/index.js", "x");
  escrever("servidor/node_modules/lixo/index.js", "x");
  escrever(".venv/bin/python", "x");
  escrever("tela/dist/index.js", "x");
  escrever("tela/vendor/lifeos-ui/package.json", "{}");
  escrever(".git/HEAD", "ref: refs/heads/main\n");
  escrever(".env", "SEGREDO=1\n");
  symlinkSync("/etc/passwd", join(pasta, "link-de-fora"));
  chmodSync(join(pasta, "script.sh"), 0o755);
  return pasta;
}

/** Os dados do app: o banco com uma planta, um arquivo, e o que nunca sai (permissões, chave, segredos). */
function dadosDoPlantas(slug = "plantas") {
  const p = pastasDoApp(dados, slug);
  mkdirSync(p.dados, { recursive: true });
  mkdirSync(join(p.arquivos, "fotos"), { recursive: true });
  const db = new DatabaseSync(p.banco);
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE plantas (id INTEGER PRIMARY KEY, nome TEXT); INSERT INTO plantas (nome) VALUES ('Jiboia');");
  db.close();
  writeFileSync(join(p.arquivos, "fotos", "jiboia.txt"), "uma foto");
  writeFileSync(join(p.raiz, "permissoes.json"), JSON.stringify({ versao: 1, concedidas: ["agenda"], em: null }));
  writeFileSync(join(p.raiz, "chave-da-api"), "chave-secreta");
  writeFileSync(join(p.raiz, "chave-publica"), "chave-publica-secreta");
  writeFileSync(join(p.raiz, "segredos.env"), "CHAVE_DO_TEMPO=abc\n");
}

/** Os arquivos de uma pasta (relativos), em ordem. */
function arquivosDe(pasta: string, pular: string[] = []): string[] {
  const saida: string[] = [];
  const andar = (d: string) => {
    for (const n of readdirSync(d, { withFileTypes: true })) {
      const abs = join(d, n.name);
      const rel = relative(pasta, abs);
      if (pular.some((x) => rel === x || rel.startsWith(`${x}/`))) continue;
      if (n.isDirectory()) andar(abs);
      else saida.push(rel);
    }
  };
  andar(pasta);
  return saida.sort();
}

/** Os nomes dentro de um zip (abrindo numa pasta temporária). */
async function nomesDoZip(zip: Buffer): Promise<string[]> {
  const d = mkdtempSync(join(tmp, "zip-"));
  await extrairZip(zip, d);
  return arquivosDe(d);
}

function pluginsFalsos(docker = true) {
  const ligados: string[] = [];
  return {
    ligados,
    plugins: {
      ligar: async (slug: string) => {
        ligados.push(slug);
        return { slug, estado: "ligando" };
      },
      situacaoDoDocker: async () => (docker ? { ok: true } : { ok: false, mensagem: "O Docker não está respondendo.", como: "Abra o Docker Desktop." }),
    },
  };
}

function servico(op: { docker?: boolean; ocupado?: (s: string) => boolean } = {}) {
  const f = pluginsFalsos(op.docker ?? true);
  const instalados: string[] = [];
  const s = criarServicoDePacotes({ pastaDosApps: apps, pastaDeDados: dados, plugins: f.plugins, pastaTemporaria: temporaria, aoInstalar: (x) => instalados.push(x), ...(op.ocupado ? { ocupado: op.ocupado } : {}) });
  return { s, ...f, instalados };
}

/** Um zip com um `lifeos-app.json` e o que mais vier. */
const zipCom = (extras: EntradaDoZip[], contrato: unknown = CONTRATO) => montarZip([{ nome: "lifeos-app.json", dados: Buffer.from(JSON.stringify(contrato)) }, { nome: "servidor/index.mjs", dados: Buffer.from("x") }, { nome: "servidor/lembretes.mjs", dados: Buffer.from("x") }, ...extras]);

/** Troca o tipo da primeira entrada com esse nome no índice do zip (o modo Unix nos atributos externos). */
function comTipo(zip: Buffer, nome: string, modo: number): Buffer {
  const z = Buffer.from(zip);
  for (let i = 0; i < z.length - 46; i++) {
    if (z.readUInt32LE(i) !== 0x02014b50) continue;
    const n = z.readUInt16LE(i + 28);
    if (z.subarray(i + 46, i + 46 + n).toString("utf8") === nome) {
      z.writeUInt32LE(modo * 0x10000, i + 38);
      return z;
    }
  }
  throw new Error(`sem ${nome} no zip`);
}

describe("exportar", () => {
  it("o zip leva o app e deixa de fora node_modules, .venv, dist, tela/vendor, .git, .env e links", async () => {
    appPlantas();
    const { nomeDoArquivo, zip } = await exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "plantas" });
    expect(nomeDoArquivo).toBe("plantas.zip");
    expect(await nomesDoZip(zip)).toEqual(["README.md", "lifeos-app.json", "script.sh", "servidor/index.mjs", "servidor/lembretes.mjs", "servidor/migracoes/001-plantas.sql", "tela/index.html"]);
  });

  it("a tela estática em dist fica", async () => {
    const pasta = appPlantas();
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ ...CONTRATO, tela: { modo: "estatico", pasta: "tela/dist" } }));
    expect(await nomesDoZip((await exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "plantas" })).zip)).toContain("tela/dist/index.js");
  });

  it("com dados: o banco (com o que estava no WAL) e os arquivos; nunca a chave da API, a chave pública, os segredos nem as permissões", async () => {
    appPlantas();
    dadosDoPlantas();
    const { nomeDoArquivo, zip } = await exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "plantas", comDados: true });
    expect(nomeDoArquivo).toBe("plantas-com-dados.zip");
    const nomes = await nomesDoZip(zip);
    expect(nomes).toContain(`${PASTA_DOS_DADOS}/dados/app.db`);
    expect(nomes).toContain(`${PASTA_DOS_DADOS}/arquivos/fotos/jiboia.txt`);
    expect(nomes.filter((n) => /permissoes|chave-da-api|chave-publica|segredos|-wal|-shm/.test(n))).toEqual([]);
  });

  it("sem a pasta: 404; com o contrato quebrado: 422 com o motivo", async () => {
    await expect(exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "nada" })).rejects.toMatchObject({ status: 404 });
    const pasta = appPlantas();
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ ...CONTRATO, porta: 3000 }));
    await expect(exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "plantas" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("porta") });
  });
});

describe("importar: o que é recusado", () => {
  it("um zip com ../ é recusado (zip slip), e nada sai da pasta temporária", async () => {
    const { s } = servico();
    await expect(s.preparar({ zip: zipCom([{ nome: "../fora.txt", dados: Buffer.from("x") }]) })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("sai da pasta do app") });
    await expect(s.preparar({ zip: zipCom([{ nome: "servidor/../../fora.txt", dados: Buffer.from("x") }]) })).rejects.toMatchObject({ status: 422 });
    expect(existsSync(join(tmp, "fora.txt"))).toBe(false);
    expect(readdirSync(temporaria)).toEqual([]); // a pasta temporária foi apagada
  });

  it("um caminho absoluto é recusado", async () => {
    const { s } = servico();
    await expect(s.preparar({ zip: zipCom([{ nome: "/tmp/lifeos-fora.txt", dados: Buffer.from("x") }]) })).rejects.toMatchObject({ message: expect.stringContaining("caminho absoluto") });
    await expect(s.preparar({ zip: zipCom([{ nome: "C:\\Windows\\x.txt", dados: Buffer.from("x") }]) })).rejects.toMatchObject({ message: expect.stringContaining("caminho absoluto") });
  });

  it("um link simbólico é recusado (no zip e na pasta)", async () => {
    const { s } = servico();
    const zip = comTipo(zipCom([{ nome: "senhas", dados: Buffer.from("/etc/passwd") }]), "senhas", 0o120777);
    await expect(s.preparar({ zip })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("link simbólico") });
    const pasta = appPlantas();
    await expect(s.preparar({ pasta })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("link simbólico (link-de-fora)") });
  });

  it("o contrato inválido é recusado com o motivo", async () => {
    const { s } = servico();
    await expect(s.preparar({ zip: zipCom([], { ...CONTRATO, porta: 3000 }) })).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/não vale, e o LifeOS não instala assim:[\s\S]*porta: a porta é escolhida pelo LifeOS/) });
    await expect(s.preparar({ zip: zipCom([], { ...CONTRATO, servidor: { runtime: "java" } }) })).rejects.toMatchObject({ message: expect.stringContaining("servidor.runtime: node, python ou nenhum") });
  });

  it('um zip que não é app: "Este arquivo não é um app do LifeOS (falta o lifeos-app.json)"', async () => {
    const { s } = servico();
    await expect(s.preparar({ zip: montarZip([{ nome: "foto.jpg", dados: Buffer.from("x") }, { nome: "notas/a.md", dados: Buffer.from("# a") }]) })).rejects.toMatchObject({
      status: 422,
      message: "Este arquivo não é um app do LifeOS (falta o lifeos-app.json)",
    });
    expect(NAO_E_APP).toBe("Este arquivo não é um app do LifeOS (falta o lifeos-app.json)");
    await expect(s.preparar({ zip: Buffer.from("isto não é um zip") })).rejects.toMatchObject({ message: expect.stringContaining("não é um .zip") });
  });

  it("tamanho exagerado: o zip grande, o total descompactado e o arquivo que mente o tamanho", async () => {
    const pequeno = { zip: 1024 * 1024, total: 64 * 1024, arquivos: 50 };
    const s = criarServicoDePacotes({ pastaDosApps: apps, pastaDeDados: dados, plugins: pluginsFalsos().plugins, pastaTemporaria: temporaria, limites: pequeno });
    await expect(s.preparar({ zip: zipCom([{ nome: "grande.bin", dados: Buffer.alloc(100 * 1024) }]) })).rejects.toMatchObject({ status: 413, message: expect.stringContaining("passa de") });
    await expect(s.preparar({ zip: Buffer.alloc(2 * 1024 * 1024) })).rejects.toMatchObject({ status: 413 });
    await expect(s.preparar({ zip: zipCom(Array.from({ length: 60 }, (_, i) => ({ nome: `a/${i}.txt`, dados: Buffer.from("x") }))) })).rejects.toMatchObject({ status: 413, message: expect.stringContaining("arquivos demais") });
    // a bomba: diz ter 10 bytes e descompacta 50 KB
    const bomba = Buffer.from(zipCom([{ nome: "bomba.txt", dados: Buffer.alloc(50 * 1024, 0x61) }]));
    for (let i = 0; i < bomba.length - 46; i++) {
      if (bomba.readUInt32LE(i) === 0x02014b50 && bomba.subarray(i + 46, i + 46 + 9).toString() === "bomba.txt") bomba.writeUInt32LE(10, i + 24);
    }
    await expect(s.preparar({ zip: bomba })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("descompacta mais do que o zip diz") });
  });

  it("git: só https://, sem usuário e senha", async () => {
    const { s } = servico();
    for (const git of ["git@github.com:fulano/plantas.git", "http://github.com/fulano/plantas", "file:///etc", "ssh://github.com/x"]) await expect(s.preparar({ git }), git).rejects.toMatchObject({ status: 400, message: expect.stringContaining("https://") });
    await expect(s.preparar({ git: "https://fulano:senha@github.com/fulano/plantas" })).rejects.toMatchObject({ message: expect.stringContaining("Tire o usuário e a senha") });
  });
});

describe("importar: o resumo e o Instalar", () => {
  it("exportar e importar de volta dá o mesmo app; as permissões começam desligadas; sobe pelo ligar", async () => {
    const pasta = appPlantas();
    const { zip } = await exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "plantas" });
    const original = Object.fromEntries((await nomesDoZip(zip)).map((n) => [n, readFileSync(join(pasta, n), "utf8")]));
    rmSync(pasta, { recursive: true, force: true });
    const { s, ligados, instalados } = servico();
    const r = await s.preparar({ zip });
    expect(r).toMatchObject({
      origem: "zip",
      slug: "plantas",
      nome: "Plantas",
      descricao: "Rega e adubo das plantas da casa.",
      instalarComo: { slug: "plantas", nome: "Plantas" },
      tipo: "guarda-chuva",
      banco: "sqlite",
      internet: ["api/webhook"],
      segredos: ["CHAVE_DO_TEMPO"],
      dados: { vem: false },
      infraManual: false,
    });
    expect(r.servicos.map((x) => x.nome)).toEqual(["app", "lembretes"]);
    expect(r.permissoes.map((x) => x.nome)).toEqual(["Ler a agenda", "Mandar avisos"]);
    // nada foi instalado antes do "Instalar"
    expect(existsSync(join(apps, "plantas"))).toBe(false);
    const fim = await s.instalar(r.id);
    expect(fim).toMatchObject({ slug: "plantas", nome: "Plantas", erro: null });
    expect(ligados).toEqual(["plantas"]);
    expect(instalados).toEqual(["plantas"]);
    const nova = join(apps, "plantas");
    expect(arquivosDe(nova, [".git"])).toEqual(Object.keys(original).sort());
    for (const [n, t] of Object.entries(original)) expect(readFileSync(join(nova, n), "utf8"), n).toBe(t);
    expect(statSync(join(nova, "script.sh")).mode & 0o111).not.toBe(0); // o executável continua executável
    expect(existsSync(join(nova, ".git", "HEAD"))).toBe(true); // o git próprio
    expect(lerConcessoes(dados, "plantas").concedidas).toEqual([]);
    expect(readdirSync(temporaria)).toEqual([]);
    // a mesma importação não instala duas vezes
    await expect(s.instalar(r.id)).rejects.toMatchObject({ status: 404 });
  });

  it('já existe: entra como "plantas-2" e "Plantas 2"', async () => {
    appPlantas();
    const { zip } = await exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "plantas" });
    const { s } = servico({ ocupado: (x) => x === "plantas-2" }); // plantas-2 é um app do cofre
    const r = await s.preparar({ zip });
    expect(r.instalarComo).toEqual({ slug: "plantas-3", nome: "Plantas 3" });
    const fim = await s.instalar(r.id);
    expect(fim).toMatchObject({ slug: "plantas-3", nome: "Plantas 3" });
    const c = JSON.parse(readFileSync(join(apps, "plantas-3", "lifeos-app.json"), "utf8"));
    expect(c).toMatchObject({ slug: "plantas-3", nome: "Plantas 3", permissoes: ["agenda", "avisos"] });
  });

  it("com ?dados=1 os dados voltam (e as permissões não)", async () => {
    const pasta = appPlantas();
    dadosDoPlantas();
    const { zip } = await exportarApp({ pastaDosApps: apps, pastaDeDados: dados, slug: "plantas", comDados: true });
    rmSync(pasta, { recursive: true, force: true });
    rmSync(join(dados, "apps", "plantas"), { recursive: true, force: true });
    const { s } = servico();
    const r = await s.preparar({ zip });
    expect(r.dados).toMatchObject({ vem: true, arquivos: 2 });
    await s.instalar(r.id);
    const p = pastasDoApp(dados, "plantas");
    const db = new DatabaseSync(p.banco, { readOnly: true });
    expect(db.prepare("SELECT nome FROM plantas").all()).toEqual([{ nome: "Jiboia" }]);
    db.close();
    expect(readFileSync(join(p.arquivos, "fotos", "jiboia.txt"), "utf8")).toBe("uma foto");
    expect(existsSync(join(apps, "plantas", PASTA_DOS_DADOS))).toBe(false); // os dados não ficam na pasta do app
    expect(existsSync(join(p.raiz, "chave-da-api"))).toBe(false);
    expect(existsSync(join(p.raiz, "chave-publica"))).toBe(false);
    expect(existsSync(join(p.raiz, "segredos.env"))).toBe(false);
    expect(lerConcessoes(dados, "plantas").concedidas).toEqual([]);
  });

  it("de uma pasta da máquina (sem o link) e o zip com uma pasta só na raiz", async () => {
    const pasta = appPlantas();
    rmSync(join(pasta, "link-de-fora"));
    const { s } = servico();
    const r = await s.preparar({ pasta });
    expect(r).toMatchObject({ origem: "pasta", instalarComo: { slug: "plantas-2" } });
    await s.descartar(r.id);
    expect(readdirSync(temporaria)).toEqual([]);
    const zip = montarZip([{ nome: "plantas-main/lifeos-app.json", dados: Buffer.from(JSON.stringify(CONTRATO)) }, { nome: "plantas-main/servidor/index.mjs", dados: Buffer.from("x") }, { nome: "plantas-main/servidor/lembretes.mjs", dados: Buffer.from("x") }]);
    expect((await s.preparar({ zip })).arquivos).toBe(3);
    await s.fechar();
  });

  it("sem o Docker, o Instalar não copia nada", async () => {
    const { s } = servico({ docker: false });
    const r = await s.preparar({ zip: zipCom([]) });
    await expect(s.instalar(r.id)).rejects.toMatchObject({ status: 503, message: expect.stringContaining("Docker") });
    expect(existsSync(join(apps, "plantas"))).toBe(false);
    await s.fechar();
  });
});

describe("as rotas", () => {
  const PORTA = 9670;
  const TOKEN = "d".repeat(64);
  let raiz: string;
  let p: Awaited<ReturnType<typeof criarServidor>>;
  beforeAll(async () => {
    raiz = mkdtempSync(join(tmpdir(), "lifeos-pacote-api-"));
    const env: NodeJS.ProcessEnv = {
      LIFEOS_PORTA: String(PORTA),
      LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
      LIFEOS_CONFIG: join(raiz, "config"),
      LIFEOS_DADOS: join(raiz, "dados"),
      LIFEOS_COFRE: join(raiz, "cofre"),
      LIFEOS_MOTOR: "simulado",
      LIFEOS_APPS_PASTA: join(raiz, "apps"),
      LIFEOS_APPS_PORTAS_INTERNAS: "9672-9674",
      LIFEOS_APPS_PREFIXO: "lifeos-teste-",
    };
    mkdirSync(join(raiz, "apps", "plantas", "servidor"), { recursive: true });
    writeFileSync(join(raiz, "apps", "plantas", "lifeos-app.json"), JSON.stringify(CONTRATO));
    writeFileSync(join(raiz, "apps", "plantas", "servidor", "index.mjs"), "x");
    p = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
    await p.app.ready();
  });
  afterAll(async () => {
    await p.app.close();
    rmSync(raiz, { recursive: true, force: true });
  });
  const pedir = (method: "GET" | "POST" | "DELETE", url: string, o: { payload?: string | Buffer | object; tipo?: string } = {}) =>
    p.app.inject({ method, url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN, ...(o.tipo ? { "content-type": o.tipo } : {}) }, ...(o.payload !== undefined ? { payload: o.payload } : {}) });

  it("GET /api/apps/:slug/exportar devolve o zip para baixar; POST /api/apps/importar (o zip cru) devolve o resumo", async () => {
    const r = await pedir("GET", "/api/apps/plantas/exportar");
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toContain("application/zip");
    expect(r.headers["content-disposition"]).toBe('attachment; filename="plantas.zip"');
    expect((await pedir("GET", "/api/apps/plantas/exportar?dados=1")).headers["content-disposition"]).toBe('attachment; filename="plantas-com-dados.zip"');
    const i = await pedir("POST", "/api/apps/importar", { payload: r.rawPayload, tipo: "application/zip" });
    expect(i.statusCode, i.body).toBe(200);
    const resumo = i.json();
    expect(resumo).toMatchObject({ nome: "Plantas", instalarComo: { slug: "plantas-2", nome: "Plantas 2" }, tipo: "guarda-chuva" });
    // sem o Docker (o dos testes não existe): 503, e nada é copiado
    const inst = await pedir("POST", `/api/apps/importar/${resumo.id}/instalar`);
    expect(inst.statusCode).toBe(503);
    expect(existsSync(join(raiz, "apps", "plantas-2"))).toBe(false);
    expect((await pedir("DELETE", `/api/apps/importar/${resumo.id}`)).json()).toEqual({ ok: true });
  });

  it("o zip que não é app, o git sem https e o corpo sem nada", async () => {
    const naoApp = await pedir("POST", "/api/apps/importar", { payload: montarZip([{ nome: "foto.jpg", dados: Buffer.from("x") }]), tipo: "application/x-zip-compressed" });
    expect(naoApp.statusCode).toBe(422);
    expect(naoApp.json().erro.mensagem).toBe("Este arquivo não é um app do LifeOS (falta o lifeos-app.json)");
    const git = await pedir("POST", "/api/apps/importar", { payload: { git: "http://github.com/x/y" } });
    expect(git.statusCode).toBe(400);
    expect((await pedir("POST", "/api/apps/importar", { payload: {} })).statusCode).toBe(400);
    expect((await pedir("POST", "/api/apps/importar/abc/instalar")).statusCode).toBe(400);
    expect((await pedir("GET", "/api/apps/nada/exportar")).statusCode).toBe(404);
  });
});
