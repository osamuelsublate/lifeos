import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { criarServicoAppsPlugin, FIRME_MS, gravarMarcas, lerMarcas, PRAZO_CAINDO_MS, RELIGAR_JANELA_MS, RELIGAR_MAX } from "../../ponte/src/apps/apps-plugin.ts";
import type { ContainerDoApp, Docker, EventoDoDocker } from "../../ponte/src/apps/docker.ts";
import { lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarBarramento, type EventoGlobal } from "../../ponte/src/nucleo/eventos.ts";
import { esperar } from "./apps-projeto-ajuda.ts";

/**
 * O ciclo de vida dos apps plugin (docs/reestruturacao/plan/fase1_esqueleto.md, onda 1.3), no serviço, com um Docker
 * falso em memória: a marca em `estado.json`, a subida dos apps ligados ao ligar a ponte, o SSE `app` a partir dos
 * eventos do Docker (o container caiu e voltou: "ligando" e depois "ligado"), o "cai e volta sem parar" virando erro e
 * o fechar sem derrubar os containers. Portas na 9580–9589; nunca chama o Docker da máquina.
 */

let raiz: string;
let relogio: number;
let containers: Record<string, ContainerDoApp[]>;
let chamadas: string[];
let ouvinte: ((e: EventoDoDocker) => void) | null;
let eventos: EventoGlobal[];

const rodando = (porta: number, saude = ""): ContainerDoApp[] => [{ servico: "app", estado: "running", saude, codigoDeSaida: 0, porta }];

function dockerFalso(): Docker {
  return {
    conferir: async () => ({ ok: true, versao: "29.9.1", mensagem: null, como: null }),
    // a conferência do compose escrito à mão (onda 8.2): nada de perigoso
    configuracao: async (projeto: string) => ({ name: projeto, services: {} }),
    subir: async (projeto: string, _arq: string, env: Record<string, string>) => {
      chamadas.push(`subir ${projeto}`);
      containers[projeto] = rodando(Number(env.LIFEOS_PORTA));
    },
    reconstruir: async (projeto: string) => void chamadas.push(`reconstruir ${projeto}`),
    parar: async (projeto: string) => {
      chamadas.push(`parar ${projeto}`);
      containers[projeto] = (containers[projeto] ?? []).map((c) => ({ ...c, estado: "exited", codigoDeSaida: 137, porta: null }));
    },
    reiniciar: async (projeto: string) => void chamadas.push(`reiniciar ${projeto}`),
    apagar: async (projeto: string) => void chamadas.push(`apagar ${projeto}`),
    estado: async (projeto: string) => containers[projeto] ?? [],
    logs: async () => [],
    eventos: (_prefixo: string, f: (e: EventoDoDocker) => void) => {
      ouvinte = f;
      return () => {
        ouvinte = null;
      };
    },
  } as unknown as Docker;
}

function criarApp(slug: string) {
  mkdirSync(join(raiz, "apps", slug, "infra"), { recursive: true });
  writeFileSync(join(raiz, "apps", slug, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug, nome: slug.toUpperCase(), descricao: "um app de teste", icone: "apps", versao: "0.1.0" }));
  writeFileSync(join(raiz, "apps", slug, "infra/compose.yaml"), "services: {}\n");
}

function criar() {
  const config = lerConfig({
    LIFEOS_PORTA: "9578",
    LIFEOS_PORTA_ARTEFATOS: "9579",
    LIFEOS_CONFIG: join(raiz, "config"),
    LIFEOS_DADOS: join(raiz, "dados"),
    LIFEOS_COFRE: join(raiz, "cofre"),
    LIFEOS_APPS_PASTA: join(raiz, "apps"),
    LIFEOS_APPS_PORTAS_INTERNAS: "9580-9589",
    LIFEOS_APPS_PREFIXO: "lifeos-teste-",
  });
  const barramento = criarBarramento();
  barramento.ouvir((e) => eventos.push(e));
  const ctx = { config, eventos: barramento } as unknown as Contexto;
  return criarServicoAppsPlugin(ctx, { docker: dockerFalso(), agora: () => relogio, intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 });
}

const arquivoDoEstado = () => join(raiz, "dados/apps/estado.json");
const doSse = (slug: string) => eventos.filter((e) => e.canal === "app" && (e.dado as { slug: string }).slug === slug).map((e) => (e.dado as { app: { estado: string; erro: string | null } }).app);

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-plugin-ciclo-"));
  relogio = 1_000_000;
  containers = {};
  chamadas = [];
  ouvinte = null;
  eventos = [];
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe("o ciclo de vida dos apps plugin", () => {
  it("as marcas: ligar marca, desligar desmarca, e o estado.json sobrevive a outra ponte", async () => {
    criarApp("um");
    const s = criar();
    expect(existsSync(arquivoDoEstado())).toBe(false);
    await s.ligar("um", { esperar: true });
    expect(lerMarcas(arquivoDoEstado()).apps.um!.ligado).toBe(true);
    // o desligar do Docker dá 137 (SIGKILL); com a marca de desligado, é "desligado", não erro
    const d = await s.desligar("um");
    expect(d.estado).toBe("desligado");
    expect(lerMarcas(arquivoDoEstado()).apps.um!.ligado).toBe(false);
    s.fechar();
    expect(criar().marcaDe("um")).toBe(false);
    // arquivo quebrado: nenhuma marca, sem cair
    writeFileSync(arquivoDoEstado(), "{ quebrado");
    expect(lerMarcas(arquivoDoEstado()).apps).toEqual({});
  });

  it("ao ligar a ponte, sobe só os marcados como ligados que não estão rodando; o rodando sem marca ganha a marca", async () => {
    for (const slug of ["um", "dois", "tres", "quatro"]) criarApp(slug);
    gravarMarcas(arquivoDoEstado(), {
      versao: 1,
      apps: { um: { ligado: true, em: "" }, dois: { ligado: false, em: "" }, tres: { ligado: true, em: "" } },
    });
    containers["lifeos-teste-tres"] = rodando(9585); // o Docker já religou este
    containers["lifeos-teste-quatro"] = rodando(9586); // instalado antes do estado.json
    const s = criar();
    const subidos = await s.subirLigados();
    expect(subidos).toEqual(["um"]);
    await esperar(() => chamadas.includes("subir lifeos-teste-um"));
    expect(chamadas.filter((c) => c.startsWith("subir"))).toEqual(["subir lifeos-teste-um"]);
    expect(lerMarcas(arquivoDoEstado()).apps.quatro).toMatchObject({ ligado: true });
    expect(lerMarcas(arquivoDoEstado()).apps.dois).toMatchObject({ ligado: false });
    await esperar(async () => (await s.obter("um"))!.estado === "ligado");
    s.fechar();
    // fechar a ponte não derruba nada
    expect(chamadas.some((c) => c.startsWith("parar") || c.startsWith("apagar"))).toBe(false);
  });

  it("o container caiu e o Docker religou: o evento do Docker manda à tela \"ligando\" e depois \"ligado\"", async () => {
    criarApp("um");
    containers["lifeos-teste-um"] = rodando(9581, "healthy");
    const s = criar();
    await s.iniciar();
    expect(ouvinte).not.toBeNull();
    await s.conferirTodos();
    expect(doSse("um").map((a) => a.estado)).toEqual(["ligado"]);
    // docker kill: o restart do Docker sobe de novo, e a verificação de saúde ainda está começando
    containers["lifeos-teste-um"] = rodando(9581, "starting");
    ouvinte!({ projeto: "lifeos-teste-um", servico: "app", acao: "die" });
    await esperar(() => doSse("um").length === 2);
    expect(doSse("um")[1]!.estado).toBe("ligando");
    containers["lifeos-teste-um"] = rodando(9581, "healthy");
    ouvinte!({ projeto: "lifeos-teste-um", servico: "app", acao: "health_status: healthy" });
    await esperar(() => doSse("um").length === 3);
    expect(doSse("um").map((a) => a.estado)).toEqual(["ligado", "ligando", "ligado"]);
    // um evento de outro prefixo não chega aqui (o docker.ts filtra), e o do app que não existe é ignorado
    ouvinte!({ projeto: "lifeos-teste-nada", servico: "app", acao: "die" });
    s.fechar();
    expect(ouvinte).toBeNull();
  });

  it("docker kill (o Docker não religa o que foi parado à mão): o LifeOS sobe de novo o app ligado, até o limite", async () => {
    criarApp("um");
    criarApp("dois");
    gravarMarcas(arquivoDoEstado(), { versao: 1, apps: { um: { ligado: true, em: "" }, dois: { ligado: false, em: "" } } });
    containers["lifeos-teste-um"] = rodando(9581);
    const s = criar();
    await s.iniciar();
    await s.conferirTodos();
    const morto: ContainerDoApp[] = [{ servico: "app", estado: "exited", saude: "", codigoDeSaida: 137, porta: null }];
    for (let i = 1; i <= RELIGAR_MAX; i++) {
      containers["lifeos-teste-um"] = morto;
      // o docker kill solta dois eventos (kill e die), um logo depois do outro: religa uma vez só
      ouvinte!({ projeto: "lifeos-teste-um", servico: "app", acao: "kill" });
      await new Promise((r) => setTimeout(r, 260));
      ouvinte!({ projeto: "lifeos-teste-um", servico: "app", acao: "die" });
      await esperar(() => chamadas.filter((c) => c === "subir lifeos-teste-um").length === i);
      await esperar(() => doSse("um").length === 1 + 2 * i);
    }
    // a tela viu "ligando" e depois "ligado" a cada volta, nunca o erro do meio
    expect(doSse("um").map((a) => a.estado)).toEqual(["ligado", ...Array(RELIGAR_MAX).fill(["ligando", "ligado"]).flat()]);
    // passou do limite: fica no erro, com o código de saída
    containers["lifeos-teste-um"] = morto;
    ouvinte!({ projeto: "lifeos-teste-um", servico: "app", acao: "die" });
    await esperar(() => doSse("um").at(-1)!.estado === "erro");
    expect(doSse("um").at(-1)!.erro).toMatch(/parou com erro \(código 137\)/);
    expect(chamadas.filter((c) => c === "subir lifeos-teste-um")).toHaveLength(RELIGAR_MAX);
    // passada a janela, volta a religar
    relogio += RELIGAR_JANELA_MS;
    await s.conferirTodos();
    await esperar(() => chamadas.filter((c) => c === "subir lifeos-teste-um").length === RELIGAR_MAX + 1);
    // o desligado pela pessoa não é religado
    containers["lifeos-teste-dois"] = morto;
    ouvinte!({ projeto: "lifeos-teste-dois", servico: "app", acao: "die" });
    await esperar(() => doSse("dois").length === 1);
    expect(doSse("dois")[0]!.estado).toBe("desligado");
    expect(chamadas.includes("subir lifeos-teste-dois")).toBe(false);
    s.fechar();
  });

  it("caindo e voltando sem parar: \"ligando\" por um tempo e depois erro; ligado firme, as quedas são esquecidas", async () => {
    criarApp("um");
    gravarMarcas(arquivoDoEstado(), { versao: 1, apps: { um: { ligado: true, em: "" } } });
    const s = criar();
    containers["lifeos-teste-um"] = [{ servico: "app", estado: "restarting", saude: "", codigoDeSaida: 1, porta: null }];
    expect((await s.obter("um"))!.estado).toBe("ligando");
    relogio += PRAZO_CAINDO_MS + 1;
    const e = (await s.obter("um"))!;
    expect(e.estado).toBe("erro");
    expect(e.erro).toMatch(/cai e o Docker religa sem parar/);
    // voltou e ficou de pé: ligado; firme por FIRME_MS, a próxima queda começa a contar do zero
    containers["lifeos-teste-um"] = rodando(9581);
    expect((await s.obter("um"))!.estado).toBe("ligado");
    relogio += FIRME_MS;
    expect((await s.obter("um"))!.estado).toBe("ligado");
    containers["lifeos-teste-um"] = [{ servico: "app", estado: "restarting", saude: "", codigoDeSaida: 1, porta: null }];
    expect((await s.obter("um"))!.estado).toBe("ligando");
    // parado com a marca de ligado: "ligando", porque o LifeOS vai religar (a conferência religa)
    containers["lifeos-teste-um"] = [{ servico: "app", estado: "exited", saude: "", codigoDeSaida: 1, porta: null }];
    expect((await s.obter("um"))!.estado).toBe("ligando");
    await s.conferirTodos();
    await esperar(() => chamadas.includes("subir lifeos-teste-um"));
    s.fechar();
  });

  it("reiniciar sem container sobe de novo; com container, compose restart", async () => {
    criarApp("um");
    const s = criar();
    await s.reiniciar("um", { esperar: true });
    expect(chamadas).toEqual(["subir lifeos-teste-um"]);
    await s.reiniciar("um", { esperar: true });
    expect(chamadas).toEqual(["subir lifeos-teste-um", "reiniciar lifeos-teste-um"]);
    expect(JSON.parse(readFileSync(arquivoDoEstado(), "utf8")).apps.um.ligado).toBe(true);
    s.fechar();
  });
});
