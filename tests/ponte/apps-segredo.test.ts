import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { criarServicoAppsPlugin, gravarMarcas } from "../../ponte/src/apps/apps-plugin.ts";
import { validarContrato, type ContratoDoApp } from "../../ponte/src/apps/contrato.ts";
import type { ContainerDoApp, Docker } from "../../ponte/src/apps/docker.ts";
import { gerarCompose } from "../../ponte/src/apps/infra.ts";
import { arquivoDosSegredos, gravarSegredos, lerLinhaDoEnv, linhaDoEnv, mensagemDeFalta, prepararSegredos, segredosDoApp } from "../../ponte/src/apps/segredo-app.ts";
import { abrirBanco } from "../../ponte/src/db/index.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import { criarServidor } from "../../ponte/src/servidor.ts";
import { esperar } from "./apps-projeto-ajuda.ts";

/**
 * Os segredos dos apps plugin (docs/reestruturacao/plan/fase3_guarda-chuva-e-internet.md, onda 3.4;
 * `apps/segredo-app.ts`, `api/apps-segredo.ts`): o contrato, o `segredos.env` (600, fora das pastas montadas), a API
 * que nunca devolve o valor, o app que não liga com segredo faltando e o reinício quando um segredo muda. A ponte por
 * `inject` (portas 9660–9669), com um Docker falso em memória no lugar do serviço dos apps. Nunca o Docker da máquina.
 * A subida real fica em `apps-segredo-docker.test.ts`.
 */

const PORTA = 9660;
const TOKEN = "e".repeat(64);
const VALOR = "sk-VALOR-SECRETO-'quote'\"dupla\"$HOME\\barra#hash";
const OUTRO = "sk-OUTRO-VALOR-SECRETO-123";

let raiz: string;
let p: Awaited<ReturnType<typeof criarServidor>>;
let containers: Record<string, ContainerDoApp[]>;
let chamadas: Array<{ op: string; projeto: string; env?: Record<string, string> }>;
const saidas: string[] = [];
const tiqueAntes = process.env.LIFEOS_TIQUE_MS;

function dockerFalso(): Docker {
  return {
    conferir: async () => ({ ok: true, versao: "29.9.1", mensagem: null, como: null }),
    subir: async (projeto: string, _arq: string, env: Record<string, string>) => {
      chamadas.push({ op: "subir", projeto, env });
      containers[projeto] = [{ servico: "app", estado: "running", saude: "", codigoDeSaida: 0, porta: Number(env.LIFEOS_PORTA) }];
    },
    reconstruir: async (projeto: string) => void chamadas.push({ op: "reconstruir", projeto }),
    parar: async (projeto: string) => {
      chamadas.push({ op: "parar", projeto });
      containers[projeto] = (containers[projeto] ?? []).map((c) => ({ ...c, estado: "exited", codigoDeSaida: 0, porta: null }));
    },
    reiniciar: async (projeto: string) => void chamadas.push({ op: "reiniciar", projeto }),
    ligarServico: async () => {},
    apagar: async () => {},
    estado: async (projeto: string) => containers[projeto] ?? [],
    logs: async () => [],
    eventos: () => () => {},
  } as unknown as Docker;
}

function criarApp(slug: string, segredos: unknown[]) {
  mkdirSync(join(raiz, "apps", slug), { recursive: true });
  writeFileSync(join(raiz, "apps", slug, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug, nome: slug.toUpperCase(), servidor: { runtime: "node" }, segredos }));
}

async function naPonte(metodo: "GET" | "PUT" | "POST", url: string, corpo?: unknown) {
  const r = await p.app.inject({ method: metodo, url, headers: { host: `127.0.0.1:${PORTA}`, "x-lifeos-token": TOKEN }, ...(corpo === undefined ? {} : { payload: corpo as object }) });
  return { status: r.statusCode, texto: r.body, corpo: r.json() as any };
}
const plugins = () => p.ctx.servicos.get("apps-plugin") as ReturnType<typeof criarServicoAppsPlugin>;
const subidas = (slug: string) => chamadas.filter((c) => c.op === "subir" && c.projeto === `lifeos-teste-${slug}`);

beforeAll(async () => {
  process.env.LIFEOS_TIQUE_MS = "0";
  raiz = mkdtempSync(join(tmpdir(), "lifeos-segredos-"));
  const env: NodeJS.ProcessEnv = {
    LIFEOS_PORTA: String(PORTA),
    LIFEOS_PORTA_ARTEFATOS: String(PORTA + 1),
    LIFEOS_CONFIG: join(raiz, "config"),
    LIFEOS_DADOS: join(raiz, "dados"),
    LIFEOS_COFRE: join(raiz, "cofre"),
    LIFEOS_MOTOR: "simulado",
    LIFEOS_APPS_PASTA: join(raiz, "apps"),
    LIFEOS_APPS_PREFIXO: "lifeos-teste-",
    LIFEOS_APPS_PORTAS_INTERNAS: "9662-9668",
    LIFEOS_APPS_API_PORTA: "9669",
  };
  mkdirSync(join(raiz, "cofre"), { recursive: true });
  p = await criarServidor({ config: lerConfig(env), db: abrirBanco(":memory:"), token: TOKEN, registrar: false });
  await p.app.ready();
  // tudo que a ponte imprime enquanto os testes rodam (o valor nunca pode aparecer)
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void saidas.push(a.map(String).join(" ")));
  for (const s of [process.stdout, process.stderr]) {
    const original = s.write.bind(s);
    vi.spyOn(s, "write").mockImplementation(((c: unknown, ...resto: unknown[]) => {
      saidas.push(String(c));
      return (original as (...x: unknown[]) => boolean)(c, ...resto);
    }) as typeof s.write);
  }
});

beforeEach(() => {
  containers = {};
  chamadas = [];
  p.ctx.servicos.get("apps-plugin") && (p.ctx.servicos.get("apps-plugin") as { fechar(): void }).fechar();
  p.ctx.servicos.set("apps-plugin", criarServicoAppsPlugin(p.ctx, { docker: dockerFalso(), intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 }));
});
afterEach(() => plugins().fechar());

afterAll(async () => {
  vi.restoreAllMocks();
  // nada do que a ponte imprimiu traz o valor
  for (const v of [VALOR, OUTRO, "VALOR-SECRETO", "OUTRO-VALOR"]) expect(saidas.join("\n")).not.toContain(v);
  await p.app.close();
  rmSync(raiz, { recursive: true, force: true });
  if (tiqueAntes === undefined) delete process.env.LIFEOS_TIQUE_MS;
  else process.env.LIFEOS_TIQUE_MS = tiqueAntes;
});

describe("o contrato: segredos", () => {
  const motivos = (segredos: unknown) => {
    const r = validarContrato({ contrato: 1, slug: "x", nome: "X", segredos });
    return r.ok ? [] : r.motivos;
  };
  it("aceita { nome, descricao } e o nome solto; recusa valor, nome do LifeOS e repetido", () => {
    const r = validarContrato({ contrato: 1, slug: "x", nome: "X", segredos: [{ nome: "CHAVE_DO_TEMPO", descricao: "A chave da API do tempo" }, "TOKEN_DO_BANCO"] });
    expect(r.ok && r.contrato.segredos).toEqual([
      { nome: "CHAVE_DO_TEMPO", descricao: "A chave da API do tempo" },
      { nome: "TOKEN_DO_BANCO", descricao: "" },
    ]);
    expect(motivos([{ nome: "minha senha" }]).join()).toMatch(/nunca o valor/);
    expect(motivos(["LIFEOS_CHAVE_APP"]).join()).toMatch(/LifeOS já dá/);
    expect(motivos(["PORT"]).join()).toMatch(/LifeOS já dá/);
    expect(motivos(["A", { nome: "A" }]).join()).toMatch(/duas vezes/);
    expect(motivos([{ nome: "A", valor: "x" }]).join()).toMatch(/campo desconhecido: valor/);
  });

  it("o compose gerado lê o arquivo pelo env_file (só com segredo declarado), sem nenhum valor", () => {
    const c = (segredos: unknown[]): ContratoDoApp => {
      const r = validarContrato({ contrato: 1, slug: "x", nome: "X", servidor: { runtime: "node" }, servicos: [{ nome: "worker", entrada: "w.mjs" }, { nome: "fila", tipo: "redis" }], segredos });
      if (!r.ok) throw new Error(r.motivos.join());
      return r.contrato;
    };
    const com = parse(gerarCompose(c(["CHAVE_DO_TEMPO"])));
    const arquivo = [{ path: "${LIFEOS_SEGREDOS:?o LifeOS dá o arquivo dos segredos}", required: true }];
    expect(com.services.app.env_file).toEqual(arquivo);
    expect(com.services.worker.env_file).toEqual(arquivo);
    expect(com.services.fila.env_file).toBeUndefined();
    expect(parse(gerarCompose(c([]))).services.app.env_file).toBeUndefined();
  });
});

describe("o segredos.env", () => {
  it("a linha do env_file guarda qualquer valor sem interpretar nada, e volta igual", () => {
    for (const v of [VALOR, "simples", "a=b", "${OUTRA}", "\\n", "$$", "'"]) expect(lerLinhaDoEnv(linhaDoEnv("X", v))).toEqual({ nome: "X", valor: v });
    expect(linhaDoEnv("X", 'a"b$c\\d')).toBe('X="a\\"b$$c\\\\d"');
    expect(mensagemDeFalta(["A"])).toBe("Falta preencher A");
    expect(mensagemDeFalta(["A", "B", "C"])).toBe("Falta preencher A, B e C");
  });

  it("fica em <dados>/apps/<slug>/segredos.env com permissão 600, fora das pastas montadas, só com os nomes declarados", () => {
    const pastaDeDados = join(raiz, "solto");
    const contrato = { slug: "solto", segredos: [{ nome: "A", descricao: "" }, { nome: "B", descricao: "" }] };
    expect(gravarSegredos(pastaDeDados, contrato, { A: "  valor-a  ", B: "" })).toEqual(["A"]);
    const arq = arquivoDosSegredos(pastaDeDados, "solto");
    expect(arq).toBe(join(pastaDeDados, "apps", "solto", "segredos.env"));
    expect(statSync(arq).mode & 0o777).toBe(0o600);
    expect(readFileSync(arq, "utf8")).toContain('A="valor-a"');
    expect(segredosDoApp(pastaDeDados, contrato)).toEqual([
      { nome: "A", descricao: "", preenchido: true },
      { nome: "B", descricao: "", preenchido: false },
    ]);
    // um nome tirado do contrato sai do arquivo na próxima subida; o chmod volta a 600
    writeFileSync(arq, readFileSync(arq, "utf8"), { mode: 0o644 });
    const { LIFEOS_SEGREDOS } = prepararSegredos(pastaDeDados, { slug: "solto", segredos: [{ nome: "B", descricao: "" }] });
    expect(LIFEOS_SEGREDOS).toBe(arq);
    expect(readFileSync(arq, "utf8")).not.toContain("valor-a");
    expect(statSync(arq).mode & 0o777).toBe(0o600);
  });
});

describe("GET|PUT /api/apps/:slug/segredos", () => {
  it("mostra só o nome, a descrição e se está preenchido; grava com 600; o valor nunca volta", async () => {
    criarApp("tempo", [{ nome: "CHAVE_DO_TEMPO", descricao: "A chave da API do tempo" }, "OUTRA_CHAVE"]);
    const g = await naPonte("GET", "/api/apps/tempo/segredos");
    expect(g.status).toBe(200);
    expect(g.corpo).toEqual({
      slug: "tempo",
      nome: "TEMPO",
      segredos: [
        { nome: "CHAVE_DO_TEMPO", descricao: "A chave da API do tempo", preenchido: false },
        { nome: "OUTRA_CHAVE", descricao: "", preenchido: false },
      ],
      faltam: ["CHAVE_DO_TEMPO", "OUTRA_CHAVE"],
    });
    const put = await naPonte("PUT", "/api/apps/tempo/segredos", { valores: { CHAVE_DO_TEMPO: VALOR } });
    expect(put.status).toBe(200);
    expect(put.corpo).toMatchObject({ faltam: ["OUTRA_CHAVE"], mudaram: ["CHAVE_DO_TEMPO"], reiniciado: false });
    expect(put.corpo.segredos[0]).toEqual({ nome: "CHAVE_DO_TEMPO", descricao: "A chave da API do tempo", preenchido: true });
    expect(put.texto).not.toContain("VALOR-SECRETO");
    const de_novo = await naPonte("GET", "/api/apps/tempo/segredos");
    expect(de_novo.texto).not.toContain("VALOR-SECRETO");
    const arq = join(raiz, "dados", "apps", "tempo", "segredos.env");
    expect(statSync(arq).mode & 0o777).toBe(0o600);
    expect(lerLinhaDoEnv(readFileSync(arq, "utf8").split("\n").find((l) => l.startsWith("CHAVE_DO_TEMPO="))!)!.valor).toBe(VALOR);
    // nem a lista de apps nem o app trazem o valor
    for (const url of ["/api/apps", "/api/apps/tempo"]) expect((await naPonte("GET", url)).texto).not.toContain("VALOR-SECRETO");
  });

  it("recusa nome que o app não pediu, valor com quebra de linha e corpo errado, sem repetir o valor", async () => {
    criarApp("recusa", ["CHAVE"]);
    const naoPediu = await naPonte("PUT", "/api/apps/recusa/segredos", { valores: { OUTRA: VALOR } });
    expect(naoPediu.status).toBe(400);
    expect(naoPediu.corpo.erro.mensagem).toMatch(/não pediu o segredo "OUTRA"/);
    const quebra = await naPonte("PUT", "/api/apps/recusa/segredos", { valores: { CHAVE: `${OUTRO}\nX=1` } });
    expect(quebra.status).toBe(400);
    expect(quebra.corpo.erro.mensagem).toMatch(/quebra de linha/);
    const errado = await naPonte("PUT", "/api/apps/recusa/segredos", { valores: { CHAVE: 42 }, extra: OUTRO });
    expect(errado.status).toBe(400);
    for (const r of [naoPediu, quebra, errado]) {
      expect(r.texto).not.toContain("VALOR-SECRETO");
      expect(r.texto).not.toContain("OUTRO-VALOR");
    }
    expect((await naPonte("GET", "/api/apps/nenhum/segredos")).status).toBe(404);
  });
});

describe("ligar e reiniciar com segredos", () => {
  it("o app com segredo faltando não liga e diz qual falta; preenchido, sobe com só o caminho do arquivo", async () => {
    criarApp("falta", [{ nome: "CHAVE_DO_TEMPO", descricao: "" }]);
    const r = await naPonte("POST", "/api/apps/falta/ligar");
    expect(r.status).toBe(409);
    expect(r.corpo.erro).toMatchObject({ codigo: "falta_segredo" });
    expect(r.corpo.erro.mensagem).toMatch(/^Falta preencher CHAVE_DO_TEMPO/);
    await expect(plugins().ligar("falta")).rejects.toThrow(/Falta preencher CHAVE_DO_TEMPO/);
    await expect(plugins().reconstruir("falta")).rejects.toThrow(/Falta preencher CHAVE_DO_TEMPO/);
    expect(subidas("falta")).toHaveLength(0);
    expect(plugins().marcaDe("falta")).toBeNull();

    await naPonte("PUT", "/api/apps/falta/segredos", { valores: { CHAVE_DO_TEMPO: VALOR } });
    // desligado: salvar não liga nada
    expect(subidas("falta")).toHaveLength(0);
    await plugins().ligar("falta", { esperar: true });
    const [subida] = subidas("falta");
    expect(subida!.env!.LIFEOS_SEGREDOS).toBe(join(raiz, "dados", "apps", "falta", "segredos.env"));
    expect(JSON.stringify(subida!.env)).not.toContain("VALOR-SECRETO");
    // o compose gerado na pasta do app (que vai para o git e a exportação) não traz o valor
    const compose = readFileSync(join(raiz, "apps", "falta", "infra", "compose.yaml"), "utf8");
    expect(compose).toContain("LIFEOS_SEGREDOS");
    expect(compose).not.toContain("VALOR-SECRETO");
  });

  it("mudar um segredo do app ligado sobe de novo; o mesmo valor não; apagar um deixa o app como está e avisa", async () => {
    criarApp("muda", ["CHAVE"]);
    await naPonte("PUT", "/api/apps/muda/segredos", { valores: { CHAVE: VALOR } });
    await plugins().ligar("muda", { esperar: true });
    expect(subidas("muda")).toHaveLength(1);
    const troca = await naPonte("PUT", "/api/apps/muda/segredos", { valores: { CHAVE: OUTRO } });
    expect(troca.corpo).toMatchObject({ mudaram: ["CHAVE"], reiniciado: true, aviso: null });
    await esperar(() => subidas("muda").length === 2);
    const igual = await naPonte("PUT", "/api/apps/muda/segredos", { valores: { CHAVE: OUTRO } });
    expect(igual.corpo).toMatchObject({ mudaram: [], reiniciado: false });
    const apaga = await naPonte("PUT", "/api/apps/muda/segredos", { valores: { CHAVE: "" } });
    expect(apaga.corpo).toMatchObject({ mudaram: ["CHAVE"], reiniciado: false, faltam: ["CHAVE"] });
    expect(apaga.corpo.aviso).toMatch(/Falta preencher CHAVE/);
    expect(subidas("muda")).toHaveLength(2);
  });

  it("ao ligar a ponte, o app marcado com segredo faltando fica no erro com o que falta; preencher sobe", async () => {
    criarApp("marcado", ["CHAVE_DO_TEMPO"]);
    gravarMarcas(join(raiz, "dados", "apps", "estado.json"), { versao: 1, apps: { marcado: { ligado: true, em: new Date().toISOString() } } });
    plugins().fechar();
    p.ctx.servicos.set("apps-plugin", criarServicoAppsPlugin(p.ctx, { docker: dockerFalso(), intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 }));
    expect(await plugins().subirLigados()).toEqual([]);
    expect(subidas("marcado")).toHaveLength(0);
    const a = await plugins().obter("marcado");
    expect(a).toMatchObject({ estado: "erro" });
    expect(a!.erro).toMatch(/Falta preencher CHAVE_DO_TEMPO/);
    const put = await naPonte("PUT", "/api/apps/marcado/segredos", { valores: { CHAVE_DO_TEMPO: OUTRO } });
    expect(put.corpo.reiniciado).toBe(true);
    await esperar(() => subidas("marcado").length === 1);
  });
});
