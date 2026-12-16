import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse as lerYaml } from "yaml";
import { appDoIp, gravarConcessoes } from "../../ponte/src/apps/permissoes-app.ts";
import { ligarApiDosApps } from "../../ponte/src/apps/api-dos-apps.ts";
import { criarServicoAppsPlugin } from "../../ponte/src/apps/apps-plugin.ts";
import { validarContrato } from "../../ponte/src/apps/contrato.ts";
import { pastasDoApp } from "../../ponte/src/apps/dados-app.ts";
import { criarDocker, DOCKER_PARADO, DOCKER_SEM_PERMISSAO, executorReal, SEM_DOCKER, type ContainerDoApp, type Docker, type SaidaDoDocker } from "../../ponte/src/apps/docker.ts";
import { gerarCompose } from "../../ponte/src/apps/infra.ts";
import { criarServicoDePacotes, extrairZip, montarZip, type EntradaDoZip } from "../../ponte/src/apps/pacote.ts";
import { arquivoDosSegredos, gravarSegredos } from "../../ponte/src/apps/segredo-app.ts";
import { motivoDoCaminho, motivosDaInfra, semValores, soAEstrutura, type LimitesDoApp } from "../../ponte/src/apps/seguranca-infra.ts";
import { conferirPortaDoPortao, lerConfig } from "../../ponte/src/nucleo/config.ts";
import type { Contexto } from "../../ponte/src/nucleo/contexto.ts";
import { criarBarramento } from "../../ponte/src/nucleo/eventos.ts";

/**
 * A segurança do padrão de apps (docs/reestruturacao/plan/fase8_fechamento.md, onda 8.2), um item por bloco: nada de
 * `privileged`, socket do Docker, cofre, `/` ou `$HOME` montados; portas só em 127.0.0.1; rede por app; o portão nunca
 * na 7730; segredos fora do código e dos logs; contrato validado antes de subir; zip slip na importação; a API dos apps
 * só na rede do Docker. E o "app de teste perigoso" (tests/fixtures/app-perigoso) recusado com o motivo, no ligar e na
 * importação.
 *
 * O Docker da máquina só é usado pelo `docker compose config` (só o binário: nada sobe, nada é criado), com projetos
 * `lifeos-teste-`; sem o Docker, esses casos pulam e os outros (com o modelo pronto) continuam. Portas 9758–9769.
 */

const AQUI = dirname(fileURLToPath(import.meta.url));
const PERIGOSO = join(AQUI, "..", "fixtures", "app-perigoso");
const temDocker = (() => {
  try {
    execFileSync("docker", ["compose", "version"], { stdio: "ignore", timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
})();
const CASA = process.env.HOME ?? "/home/ninguem";
/** Só o `docker compose config` da máquina (o binário; nada sobe): o resto dos testes usa o Docker falso. */
const composeConfig = () => criarDocker({ executar: executorReal("docker") });

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "lifeos-seguranca-"));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const limites = (slug = "alfa"): LimitesDoApp => ({
  projeto: `lifeos-teste-${slug}`,
  pastaDoApp: join(raiz, "apps", slug),
  pastaDeDadosDoApp: join(raiz, "dados", "apps", slug),
  arquivoDosSegredos: join(raiz, "dados", "apps", slug, "segredos.env"),
  cofre: join(raiz, "cofre"),
  pastaDeDados: join(raiz, "dados"),
  pastaDeConfig: join(raiz, "config"),
  pastaDosApps: join(raiz, "apps"),
  casa: CASA,
});

/** Um compose (já como o `docker compose config` devolve) com um serviço `app`. */
const comServico = (app: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ name: "lifeos-teste-alfa", services: { app: { image: "x", ...app } }, ...extra });
const motivos = (app: Record<string, unknown>, extra: Record<string, unknown> = {}) => motivosDaInfra(comServico(app, extra), limites());
const bind = (source: string) => ({ volumes: [{ type: "bind", source, target: "/x" }] });

describe("a conferência do compose escrito à mão (seguranca-infra.ts)", () => {
  it("nenhum container privileged, com capacidade perigosa, pid/ipc/rede da máquina, dispositivos ou proteção desligada", () => {
    expect(motivos({ privileged: true })).toEqual(["o serviço app pede privileged (acesso total à máquina)"]);
    expect(motivos({ cap_add: ["SYS_ADMIN"] })[0]).toMatch(/capacidade SYS_ADMIN/);
    expect(motivos({ cap_add: ["CAP_NET_ADMIN", "ALL"] })).toHaveLength(2);
    // as que o Docker já dá não mudam nada
    expect(motivos({ cap_add: ["CHOWN", "NET_BIND_SERVICE"] })).toEqual([]);
    expect(motivos({ pid: "host" })[0]).toMatch(/pid: host/);
    expect(motivos({ ipc: "host", userns_mode: "host", cgroup: "host", uts: "host" })).toHaveLength(4);
    expect(motivos({ network_mode: "host" })[0]).toMatch(/network_mode: host/);
    expect(motivos({ network_mode: "bridge" })[0]).toMatch(/sai da rede do app/);
    expect(motivos({ network_mode: "container:outro" })[0]).toMatch(/sai da rede do app/);
    expect(motivos({ devices: [{ source: "/dev/sda", target: "/dev/sda" }] })[0]).toMatch(/dispositivos/);
    expect(motivos({ security_opt: ["seccomp:unconfined"] })[0]).toMatch(/proteção do Docker/);
    expect(motivos({ security_opt: ["no-new-privileges:true"] })).toEqual([]);
    expect(motivos({ use_api_socket: true })[0]).toMatch(/socket do Docker/);
    expect(motivos({ provider: { type: "x" } })[0]).toMatch(/fora do container/);
    expect(motivos({ volumes_from: ["container:outro"] })[0]).toMatch(/volumes_from/);
  });

  it("sem o socket do Docker, a raiz, a pasta pessoal, o cofre, as pastas do LifeOS e de outros apps montados", () => {
    expect(motivos(bind("/var/run/docker.sock"))[0]).toMatch(/socket do Docker/);
    expect(motivos(bind("/run/user/1000/docker.sock"))[0]).toMatch(/socket do Docker/);
    expect(motivos(bind("/"))[0]).toMatch(/raiz da máquina/);
    expect(motivos(bind(CASA))[0]).toMatch(/pasta pessoal inteira/);
    expect(motivos(bind("/home"))[0]).toMatch(/pasta pessoal inteira|sistema inteira/);
    expect(motivos(bind("/etc"))[0]).toMatch(/pasta do sistema/);
    expect(motivos(bind(join(raiz, "cofre", "diario")))[0]).toMatch(/monta o cofre/);
    expect(motivos(bind(join(CASA, "lifeos")))[0]).toMatch(/monta o cofre/);
    expect(motivos(bind(join(CASA, ".ssh")))[0]).toMatch(/chaves e configurações/);
    expect(motivos(bind(join(raiz, "dados")))[0]).toMatch(/dados do LifeOS/);
    expect(motivos(bind(join(raiz, "dados", "apps", "outro", "dados")))[0]).toMatch(/dados do LifeOS/);
    expect(motivos(bind(join(raiz, "apps", "outro")))[0]).toMatch(/outros apps/);
    expect(motivos(bind(join(raiz, "config")))[0]).toMatch(/configuração do LifeOS/);
    // a raiz da pasta de dados do app tem os segredos e a chave: só as subpastas
    expect(motivos(bind(join(raiz, "dados", "apps", "alfa")))[0]).toMatch(/raiz da pasta de dados do app/);
    expect(motivos(bind(join(raiz, "dados", "apps", "alfa", "segredos.env")))[0]).toMatch(/raiz da pasta de dados do app/);
    expect(motivos(bind(join(raiz, "dados", "apps", "alfa", "dados")))).toEqual([]);
    expect(motivos(bind(join(raiz, "apps", "alfa", "config")))).toEqual([]);
    // um link para o cofre conta como o cofre
    mkdirSync(join(raiz, "cofre"), { recursive: true });
    mkdirSync(join(raiz, "apps", "alfa"), { recursive: true });
    symlinkSync(join(raiz, "cofre"), join(raiz, "apps", "alfa", "atalho"));
    expect(motivos(bind(join(raiz, "apps", "alfa", "atalho")))[0]).toMatch(/monta o cofre/);
    // o device de um volume nomeado, os secrets de arquivo, o env_file e o contexto do build valem o mesmo
    expect(motivos({ volumes: [{ type: "volume", source: "v", target: "/x" }] }, { volumes: { v: { driver_opts: { type: "none", o: "bind", device: "/etc" } } } })[0]).toMatch(/pelo volume v/);
    expect(motivos({ volumes: [{ type: "volume", source: "v", target: "/x" }] }, { volumes: { v: { external: true, name: "lifeos-outro_dados" } } })[0]).toMatch(/external/);
    expect(motivos({ secrets: [{ source: "k" }] }, { secrets: { k: { file: join(CASA, ".ssh", "id_ed25519") } } })[0]).toMatch(/em secrets/);
    expect(motivos({ env_file: [{ path: join(raiz, "dados", "apps", "outro", "segredos.env") }] })[0]).toMatch(/env_file/);
    expect(motivos({ env_file: [{ path: join(raiz, "dados", "apps", "alfa", "segredos.env"), required: true }] })).toEqual([]);
    expect(motivos({ build: { context: join(raiz, "cofre") } })[0]).toMatch(/pasta de fora do app/);
    expect(motivos({ build: { context: join(raiz, "apps", "alfa"), network: "host", privileged: true } })).toHaveLength(2);
    expect(motivoDoCaminho("relativo/sem/barra", limites())).toBeNull();
  });

  it("portas só em 127.0.0.1: sem endereço (0.0.0.0), 0.0.0.0 ou :: são recusadas", () => {
    expect(motivos({ ports: [{ host_ip: "127.0.0.1", target: 8080, published: "7801" }] })).toEqual([]);
    expect(motivos({ ports: [{ target: 8080, published: "8080" }] })[0]).toMatch(/porta 8080 em 0\.0\.0\.0 .*127\.0\.0\.1/);
    expect(motivos({ ports: [{ host_ip: "0.0.0.0", target: 8080, published: "8080" }] })[0]).toMatch(/0\.0\.0\.0/);
    expect(motivos({ ports: [{ host_ip: "::", target: 8080 }] })[0]).toMatch(/em ::/);
  });

  it("rede por app: as redes do projeto passam; external ou com o nome de fora, não", () => {
    const redes = (networks: Record<string, unknown>) => ({ networks });
    expect(motivos({ networks: { default: null } }, redes({ default: { name: "lifeos-teste-alfa_default" } }))).toEqual([]);
    expect(motivos({ networks: { rede: null } }, redes({ rede: { name: "lifeos-teste-alfa-rede" } }))).toEqual([]);
    expect(motivos({ networks: { fora: null } }, redes({ fora: { name: "bridge", external: true } }))[0]).toMatch(/external/);
    expect(motivos({ networks: { outra: null } }, redes({ outra: { name: "lifeos-teste-beta-rede" } }))[0]).toMatch(/não é deste app/);
  });

  it("a estrutura nunca leva o environment nem os args do build; o erro do docker nunca leva os valores", () => {
    const m = soAEstrutura({ services: { app: { image: "x", environment: { CHAVE: "s3cr3t-valor" }, build: { context: ".", args: { TOKEN: "s3cr3t-valor" } } } }, secrets: { k: { content: "s3cr3t-valor" } } });
    expect(JSON.stringify(m)).not.toContain("s3cr3t-valor");
    expect(semValores("falhou em LIFEOS_CHAVE_APP=abcdef0123 e pg abcdef0123", { LIFEOS_CHAVE_APP: "abcdef0123", CURTA: "x" })).toBe("falhou em LIFEOS_CHAVE_APP=••• e pg •••");
  });

  it("o compose gerado pelo LifeOS passa: portas em 127.0.0.1, a rede só do app, sem privileged, no-new-privileges", () => {
    const r = validarContrato({ contrato: 1, slug: "alfa", nome: "Alfa", servidor: { runtime: "node" }, dados: { banco: "postgres" }, servicos: [{ nome: "fila", tipo: "redis" }, { nome: "painel", entrada: "servidor/p.mjs", rota: true }], segredos: ["CHAVE"] });
    if (!r.ok) throw new Error(r.motivos.join("; "));
    const c = lerYaml(gerarCompose(r.contrato)) as { services: Record<string, Record<string, unknown>>; networks: Record<string, { name: string }> };
    for (const s of Object.values(c.services)) {
      expect(s.privileged).toBeUndefined();
      expect(s.security_opt).toEqual(["no-new-privileges:true"]);
      expect(s.networks).toEqual(["rede"]);
      for (const p of (s.ports as string[] | undefined) ?? []) expect(p).toMatch(/^127\.0\.0\.1:/);
      for (const v of (s.volumes as string[] | undefined) ?? []) expect(v).toMatch(/^\$\{LIFEOS_PASTA_[A-Z]+:\?/);
    }
    expect(c.networks.rede.name).toMatch(/^\$\{LIFEOS_REDE:\?/);
  });

  it.skipIf(!temDocker)("o compose gerado, resolvido pelo docker compose config, passa na conferência", async () => {
    const r = validarContrato({ contrato: 1, slug: "alfa", nome: "Alfa", servidor: { runtime: "node" }, dados: { banco: "postgres" }, servicos: [{ nome: "fila", tipo: "redis" }, { nome: "painel", entrada: "servidor/p.mjs", rota: true }], segredos: ["CHAVE"] });
    if (!r.ok) throw new Error(r.motivos.join("; "));
    const l = limites();
    mkdirSync(join(l.pastaDoApp, "infra"), { recursive: true });
    writeFileSync(join(l.pastaDoApp, "infra", "compose.yaml"), gerarCompose(r.contrato));
    const p = pastasDoApp(l.pastaDeDados, "alfa");
    const env = {
      LIFEOS_PORTA: "9760",
      LIFEOS_PORTA_PAINEL: "9761",
      LIFEOS_REDE: "lifeos-teste-alfa-rede",
      LIFEOS_PASTA_DADOS: p.dados,
      LIFEOS_PASTA_ARQUIVOS: p.arquivos,
      LIFEOS_PASTA_CACHE: p.cache,
      LIFEOS_PASTA_REDIS: p.redis,
      LIFEOS_PASTA_POSTGRES: p.postgres,
      LIFEOS_PG_SENHA: "senha-do-banco-de-teste",
      LIFEOS_SEGREDOS: l.arquivoDosSegredos,
    };
    const modelo = await composeConfig().configuracao("lifeos-teste-alfa", join(l.pastaDoApp, "infra", "compose.yaml"), env, l.pastaDoApp);
    expect(JSON.stringify(modelo)).not.toContain("senha-do-banco-de-teste");
    expect(motivosDaInfra(modelo, l)).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------ o serviço (ligar)

interface Falso {
  docker: Docker;
  subidas: Array<{ projeto: string; env: Record<string, string> }>;
}

/** Um Docker em memória; `configuracao` usa o `docker compose config` de verdade (só o binário) ou o modelo dado. */
function dockerFalso(modelo?: Record<string, unknown> | Error): Falso {
  const subidas: Falso["subidas"] = [];
  const containers: Record<string, ContainerDoApp[]> = {};
  const real = composeConfig();
  const docker = {
    conferir: async () => ({ ok: true, versao: "29.9.1", mensagem: null, como: null }),
    configuracao: async (projeto: string, arq: string, env: Record<string, string>, cwd?: string) => {
      if (modelo instanceof Error) throw modelo;
      return modelo ?? real.configuracao(projeto, arq, env, cwd);
    },
    subir: async (projeto: string, _arq: string, env: Record<string, string>) => {
      subidas.push({ projeto, env });
      containers[projeto] = [{ servico: "app", estado: "running", saude: "", codigoDeSaida: 0, porta: Number(env.LIFEOS_PORTA) }];
    },
    reconstruir: async () => {},
    parar: async () => {},
    reiniciar: async () => {},
    apagar: async () => {},
    estado: async (projeto: string) => containers[projeto] ?? [],
    logs: async () => [],
    eventos: () => () => {},
  } as unknown as Docker;
  return { docker, subidas };
}

function servico(f: Falso) {
  const config = lerConfig({
    LIFEOS_PORTA: "9758",
    LIFEOS_PORTA_ARTEFATOS: "9759",
    LIFEOS_CONFIG: join(raiz, "config"),
    LIFEOS_DADOS: join(raiz, "dados"),
    LIFEOS_COFRE: join(raiz, "cofre"),
    LIFEOS_APPS_PASTA: join(raiz, "apps"),
    LIFEOS_APPS_PORTAS_INTERNAS: "9760-9769",
    LIFEOS_APPS_PREFIXO: "lifeos-teste-",
  });
  return criarServicoAppsPlugin({ config, eventos: criarBarramento() } as unknown as Contexto, { docker: f.docker, intervaloDeVigiaMs: 20, intervaloDeConferenciaMs: 60_000, esperaDoDockerMs: 20 });
}

function appManual(slug: string, compose: string, extra: Record<string, unknown> = {}) {
  const pasta = join(raiz, "apps", slug);
  mkdirSync(join(pasta, "infra"), { recursive: true });
  writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug, nome: `App ${slug}`, infra: "manual", ...extra }));
  writeFileSync(join(pasta, "infra", "compose.yaml"), compose);
  return pasta;
}

describe("ligar um app com o infra/ escrito à mão", () => {
  it("o perigoso é recusado com o motivo (422 infra_perigosa), nada sobe e o card mostra o porquê", async () => {
    appManual("ruim", "services: {}\n");
    const f = dockerFalso(comServico({ privileged: true, ports: [{ target: 8080, published: "8080" }], ...bind("/var/run/docker.sock") }));
    const s = servico(f);
    const erro = await s.ligar("ruim", { esperar: true }).catch((e) => e);
    expect(erro).toMatchObject({ status: 422, codigo: "infra_perigosa" });
    expect(erro.message).toMatch(/O LifeOS não sobe App ruim: o infra\/compose\.yaml \(escrito à mão\) pede ao Docker o que não é seguro/);
    expect(erro.message).toMatch(/privileged/);
    expect(erro.message).toMatch(/socket do Docker/);
    expect(erro.message).toMatch(/0\.0\.0\.0/);
    expect(erro.message).toMatch(/Tire isso do compose/);
    expect(f.subidas).toEqual([]);
    expect((await s.obter("ruim"))!).toMatchObject({ estado: "erro", erro: expect.stringMatching(/não é seguro/) });
    s.fechar();
  });

  it("o compose que nem se resolve não sobe, e o erro não leva as chaves", async () => {
    appManual("quebrado", "services: {}\n");
    const f = dockerFalso(new Error("required variable X is missing a value"));
    const s = servico(f);
    await expect(s.ligar("quebrado", { esperar: true })).rejects.toMatchObject({ status: 422, codigo: "infra_invalida", message: expect.stringMatching(/Não deu para conferir o infra\/compose\.yaml antes de subir: required variable X/) });
    expect(f.subidas).toEqual([]);
    s.fechar();

    // o executor de verdade: a mensagem do compose, sem os valores do env
    const d = criarDocker({ executar: async (_a, o): Promise<SaidaDoDocker> => ({ codigo: 1, saida: `{"services":{"app":{"environment":{"K":"${o?.env?.LIFEOS_CHAVE_APP}"}}}}`, erro: `erro perto de ${o?.env?.LIFEOS_CHAVE_APP}` }) });
    const e = await d.configuracao("lifeos-teste-x", "/x/infra/compose.yaml", { LIFEOS_CHAVE_APP: "chave-muito-secreta" }).catch((x: Error) => x);
    expect((e as Error).message).toBe("erro perto de •••");
  });

  it("o seguro sobe; o gerado nem passa pela conferência", async () => {
    appManual("bom", "services: {}\n");
    const f = dockerFalso(comServico({ ports: [{ host_ip: "127.0.0.1", target: 8080, published: "9760" }] }, { name: "lifeos-teste-bom" }));
    const s = servico(f);
    expect((await s.ligar("bom", { esperar: true })).estado).toBe("ligado");
    expect(f.subidas.map((x) => x.projeto)).toEqual(["lifeos-teste-bom"]);
    s.fechar();
  });

  it.skipIf(!temDocker)("o app de teste perigoso (tests/fixtures) é recusado: o cofre, o socket e o 0.0.0.0, com o motivo", async () => {
    cpSync(PERIGOSO, join(raiz, "apps", "perigoso"), { recursive: true });
    const f = dockerFalso();
    const s = servico(f);
    const erro = await s.ligar("perigoso", { esperar: true }).catch((e) => e);
    expect(erro).toMatchObject({ status: 422, codigo: "infra_perigosa" });
    expect(erro.message).toMatch(/o serviço app pede privileged/);
    expect(erro.message).toMatch(/monta o cofre \(.*lifeos\)/);
    expect(erro.message).toMatch(/monta o socket do Docker \(\/var\/run\/docker\.sock\)/);
    expect(erro.message).toMatch(/publica a porta 9760 em 0\.0\.0\.0/);
    expect(erro.message).toMatch(/publica a porta 9229 em 0\.0\.0\.0/);
    // as chaves que o LifeOS passou ao compose nunca aparecem na mensagem
    const chave = readFileSync(join(raiz, "dados", "apps", "perigoso", "chave-da-api"), "utf8").trim();
    expect(erro.message).not.toContain(chave);
    expect(f.subidas).toEqual([]);
    s.fechar();
  });
});

describe("contrato validado antes de subir", () => {
  it("um contrato que não vale (porta, caminho absoluto) não chega ao Docker: 422 com o motivo e o que fazer", async () => {
    const pasta = appManual("torto", "services: {}\n");
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug: "torto", nome: "Torto", porta: 8080, servidor: { runtime: "node", entrada: "/etc/passwd" } }));
    const f = dockerFalso(comServico({}));
    const s = servico(f);
    const e = await s.ligar("torto", { esperar: true }).catch((x) => x);
    expect(e).toMatchObject({ status: 422, codigo: "contrato_invalido" });
    expect(e.message).toMatch(/porta: a porta é escolhida pelo LifeOS/);
    expect(e.message).toMatch(/Corrija o contrato \(ou peça ao Claude: \/subir-app torto\)/);
    expect(f.subidas).toEqual([]);
    s.fechar();
  });
});

describe("segredos fora do código e dos logs", () => {
  it("o compose recebe só o caminho do segredos.env (600, fora das pastas montadas); o valor não entra em nenhum lugar", async () => {
    const r = validarContrato({ contrato: 1, slug: "tempo", nome: "Tempo", servidor: { runtime: "node" }, segredos: ["CHAVE_DO_TEMPO"] });
    if (!r.ok) throw new Error(r.motivos.join("; "));
    const pasta = join(raiz, "apps", "tempo");
    mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify(r.contrato));
    gravarSegredos(join(raiz, "dados"), r.contrato, { CHAVE_DO_TEMPO: "valor-secreto-do-tempo" });
    const f = dockerFalso();
    const s = servico(f);
    await s.ligar("tempo", { esperar: true });
    const env = f.subidas[0]!.env;
    const arq = arquivoDosSegredos(join(raiz, "dados"), "tempo");
    expect(env.LIFEOS_SEGREDOS).toBe(arq);
    expect(JSON.stringify(env)).not.toContain("valor-secreto-do-tempo");
    expect(readFileSync(join(pasta, "infra", "compose.yaml"), "utf8")).not.toContain("valor-secreto-do-tempo");
    expect(statSync(arq).mode & 0o777).toBe(0o600);
    // o segredos.env fica na raiz da pasta de dados: montar ele (ou a raiz) é recusado
    expect(motivoDoCaminho(arq, { ...limites("tempo"), pastaDeDadosDoApp: dirname(arq), arquivoDosSegredos: arq })).toMatch(/raiz da pasta de dados/);
    s.fechar();
  });
});

// ---------------------------------------------------------------------------------------------- a importação

function zipDaPasta(pasta: string): Buffer {
  const entradas: EntradaDoZip[] = [];
  const andar = (p: string) => {
    for (const n of readdirSync(p, { withFileTypes: true })) {
      const abs = join(p, n.name);
      if (n.isDirectory()) andar(abs);
      else entradas.push({ nome: relative(pasta, abs), dados: readFileSync(abs) });
    }
  };
  andar(pasta);
  return montarZip(entradas);
}

function pacotes(f: Falso) {
  const s = servico(f);
  const ligados: string[] = [];
  const p = criarServicoDePacotes({
    pastaDosApps: join(raiz, "apps"),
    pastaDeDados: join(raiz, "dados"),
    pastaTemporaria: join(raiz, "tmp"),
    plugins: { ligar: async (slug) => void ligados.push(slug), situacaoDoDocker: async () => ({ ok: true }), conferirInfra: s.conferirInfra },
  });
  return { p, s, ligados };
}

describe("importar um app com o infra/ escrito à mão", () => {
  it("o resumo avisa o perigo com o motivo e o Instalar recusa (nada entra na pasta dos apps)", async () => {
    const pasta = join(raiz, "fonte");
    mkdirSync(join(pasta, "infra"), { recursive: true });
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug: "ruim", nome: "Ruim", infra: "manual" }));
    writeFileSync(join(pasta, "infra", "compose.yaml"), "services: {}\n");
    const { p, s, ligados } = pacotes(dockerFalso(comServico({ privileged: true })));
    const resumo = await p.preparar({ zip: zipDaPasta(pasta) });
    expect(resumo.infraManual).toBe(true);
    expect(resumo.perigos).toEqual(["o serviço app pede privileged (acesso total à máquina)"]);
    expect(resumo.avisos[0]).toMatch(/O LifeOS não instala este app: .*não é seguro:\n- o serviço app pede privileged/s);
    await expect(p.instalar(resumo.id)).rejects.toMatchObject({ status: 422, codigo: "infra_perigosa", message: expect.stringMatching(/O LifeOS não instala Ruim/) });
    expect(existsSync(join(raiz, "apps", "ruim"))).toBe(false);
    expect(ligados).toEqual([]);
    // a importação recusada some (não dá para instalar de novo pelo mesmo id)
    await expect(p.instalar(resumo.id)).rejects.toMatchObject({ status: 404 });
    await p.fechar();
    s.fechar();
  });

  it("sem perigo, o resumo diz que conferiu; sem como conferir, avisa que confere ao ligar", async () => {
    const pasta = join(raiz, "fonte");
    mkdirSync(join(pasta, "infra"), { recursive: true });
    writeFileSync(join(pasta, "lifeos-app.json"), JSON.stringify({ contrato: 1, slug: "bom", nome: "Bom", infra: "manual" }));
    writeFileSync(join(pasta, "infra", "compose.yaml"), "services: {}\n");
    const a = pacotes(dockerFalso(comServico({})));
    const r1 = await a.p.preparar({ zip: zipDaPasta(pasta) });
    expect(r1.perigos).toEqual([]);
    expect(r1.avisos[0]).toMatch(/conferiu e não achou nada perigoso/);
    await a.p.fechar();
    a.s.fechar();
    const b = pacotes(dockerFalso(new Error("docker: command not found")));
    const r2 = await b.p.preparar({ zip: zipDaPasta(pasta) });
    expect(r2.perigos).toEqual([]);
    expect(r2.avisos[0]).toMatch(/não conseguiu conferir agora \(docker: command not found\)\. Ele confere de novo ao ligar/);
    await b.p.fechar();
    b.s.fechar();
  });

  it.skipIf(!temDocker)("o app de teste perigoso (tests/fixtures) importado: o resumo diz por quê e o Instalar recusa", async () => {
    const { p, s, ligados } = pacotes(dockerFalso());
    const resumo = await p.preparar({ zip: zipDaPasta(PERIGOSO) });
    const tudo = resumo.perigos.join("\n");
    expect(tudo).toMatch(/pede privileged/);
    expect(tudo).toMatch(/monta o cofre/);
    expect(tudo).toMatch(/socket do Docker/);
    expect(tudo).toMatch(/em 0\.0\.0\.0/);
    expect(resumo.avisos[0]).toMatch(/O LifeOS não instala este app/);
    await expect(p.instalar(resumo.id)).rejects.toMatchObject({ status: 422, codigo: "infra_perigosa" });
    expect(existsSync(join(raiz, "apps", "perigoso"))).toBe(false);
    expect(ligados).toEqual([]);
    await p.fechar();
    s.fechar();
  });
});

describe("zip slip na importação", () => {
  it("caminho com .., absoluto ou link simbólico é recusado, e nada é escrito fora da pasta", async () => {
    const destino = join(raiz, "destino");
    for (const nome of ["../fora.txt", "a/../../fora.txt", "/tmp/absoluto.txt", "C:/fora.txt", "..\\fora.txt"]) {
      mkdirSync(destino, { recursive: true });
      await expect(extrairZip(montarZip([{ nome, dados: Buffer.from("x") }]), destino)).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/recusado\. Refaça o zip/) });
      rmSync(destino, { recursive: true, force: true });
    }
    expect(existsSync(join(raiz, "fora.txt"))).toBe(false);
    // um link simbólico (modo 0o120000 no zip)
    mkdirSync(destino, { recursive: true });
    const z = montarZip([{ nome: "atalho", dados: Buffer.from("/etc/passwd"), modo: 0o777 }]);
    const central = z.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    z.writeUInt32LE(((0o120000 | 0o777) * 0x10000) >>> 0, central + 38);
    await expect(extrairZip(z, destino)).rejects.toMatchObject({ message: expect.stringMatching(/link simbólico/) });
  });
});

describe("o portão nunca na 7730", () => {
  it("a mesma porta para o LifeOS e para o portão (os artefatos) é recusada na configuração", () => {
    expect(() => lerConfig({ LIFEOS_PORTA: "7730", LIFEOS_PORTA_ARTEFATOS: "7730" })).toThrow(/LIFEOS_PORTA_ARTEFATOS \(7730\) não pode ser a porta do LifeOS/);
    expect(() => conferirPortaDoPortao(9758, 9758)).toThrow(/origem separada, sem o token/);
    expect(lerConfig({}).portaArtefatos).toBe(7731);
  });
});

describe("a API dos apps só na rede do Docker", () => {
  it("nunca escuta em 0.0.0.0 nem em 127.0.0.1, e o pedido de fora da rede de um app (ou do gateway) não é de app nenhum", async () => {
    for (const host of ["0.0.0.0", "127.0.0.1"]) {
      const config = { ...lerConfig({ LIFEOS_DADOS: join(raiz, "dados"), LIFEOS_APPS_PASTA: join(raiz, "apps"), LIFEOS_COFRE: join(raiz, "cofre"), LIFEOS_CONFIG: join(raiz, "config") }), hostDaApiDosApps: host, portaDaApiDosApps: 9762 };
      const api = ligarApiDosApps({ config } as unknown as Contexto, { intervaloMs: 60_000 });
      await api.ligar();
      expect(api.estado()).toMatchObject({ escutando: false, erro: expect.stringMatching(/Endereço recusado .*nunca em 0\.0\.0\.0 nem em 127\.0\.0\.1/) });
      await api.fechar();
    }
    const redes = [{ slug: "alfa", subredes: ["172.30.0.0/16"], gateways: ["172.30.0.1"] }];
    expect(appDoIp("172.30.0.5", redes)).toBe("alfa");
    expect(appDoIp("172.30.0.1", redes)).toBeNull();
    expect(appDoIp("192.168.0.10", redes)).toBeNull();
    expect(appDoIp(null, redes)).toBeNull();
    gravarConcessoes(join(raiz, "dados"), "alfa", []);
  });
});

describe("Docker ausente, parado ou sem permissão: o que aconteceu e o que fazer", () => {
  const com = (r: SaidaDoDocker) => criarDocker({ executar: async () => r }).conferir();
  it("cada caso diz o que fazer", async () => {
    expect(await com({ codigo: 127, saida: "", erro: "ENOENT: docker" })).toMatchObject({ ok: false, mensagem: SEM_DOCKER, como: expect.stringMatching(/Instale o Docker/) });
    expect(await com({ codigo: 1, saida: "", erro: "Cannot connect to the Docker daemon at unix:///var/run/docker.sock" })).toMatchObject({ mensagem: DOCKER_PARADO, como: expect.stringMatching(/Abra o Docker Desktop/) });
    expect(await com({ codigo: 1, saida: "", erro: "permission denied while trying to connect to the Docker daemon socket" })).toMatchObject({ mensagem: DOCKER_SEM_PERMISSAO, como: expect.stringMatching(/grupo docker/) });
  });

  it("ligar sem o Docker devolve 503 com a mensagem e o que fazer", async () => {
    appManual("sem", "services: {}\n");
    const f = dockerFalso(comServico({}));
    (f.docker as { conferir: Docker["conferir"] }).conferir = async () => ({ ok: false, versao: null, mensagem: DOCKER_PARADO, como: "Abra o Docker Desktop e recarregue esta tela." });
    const s = servico(f);
    await expect(s.ligar("sem")).rejects.toMatchObject({ status: 503, codigo: "sem_docker", message: expect.stringMatching(/não está respondendo.*Abra o Docker Desktop/) });
    s.fechar();
  });
});
