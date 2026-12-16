import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { cp, readdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { HOST, origemDosArtefatos } from "../nucleo/config.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { NOME_DO_CONTRATO, SERVICO_PRINCIPAL, SLUG_DO_APP, validarContrato, type ContratoDoApp } from "./contrato.ts";
import { pastasDoApp, prepararDados } from "./dados-app.ts";
import { criarDocker, type ContainerDoApp, type Docker, type EventoDoDocker, type SituacaoDoDocker } from "./docker.ts";
import { levarKitAoApp } from "./kit-do-app.ts";
import { arquivoDaInternet, ehRotaPublica, gravarMarcasDaInternet, lerMarcasDaInternet, tunelUnicoDe } from "./internet.ts";
import { chavePublicaDoApp, envDaApi, urlDaApiNoContainer } from "./permissoes-app.ts";
import { arquivoDosSegredos, erroDeFalta, mensagemDeFalta, prepararSegredos, segredosFaltando } from "./segredo-app.ts";
import { mensagemDaInfraPerigosa, motivosDaInfra, type LimitesDoApp } from "./seguranca-infra.ts";
import { ARQUIVO_COMPOSE, ARQUIVO_COMPOSE_GPU, motivoDaInfra, nomesDosServicos, prepararInfra, servicosComRota, servicosDaInfra, variavelDaPorta } from "./infra.ts";
import { PREFIXO_DOS_APPS, type EstadoDoProcesso, type FonteDoPortao, type RotaDoPortao } from "./portao.ts";
import type { SituacaoDoNgrok, SituacaoDoTunel, TunelUnico } from "./tunel.ts";

/**
 * Os apps plugin (docs/reestruturacao/spec.md §3, §4.1): cada app é uma pasta `<LIFEOS_APPS_PASTA>/<slug>/` com o
 * contrato `lifeos-app.json` e o `infra/compose.yaml`, e roda como o projeto Compose `lifeos-<slug>` no Docker da
 * máquina. O estado vem do Docker (nenhuma tabela); a porta publicada em `127.0.0.1` sai da faixa
 * `LIFEOS_APPS_PORTAS_INTERNAS` e só o portão a usa (`/apps/<slug>/`). Registrado em `ctx.servicos.get("apps-plugin")`.
 *
 * O compose recebe `LIFEOS_PORTA` (a porta publicada), `LIFEOS_REDE` (`lifeos-<slug>-rede`), `LIFEOS_BASE`
 * (`/apps/<slug>/`) e `LIFEOS_APP` (o slug). O serviço que o portão chama é o `app` (ou o primeiro com porta publicada).
 *
 * Os dados (onda 1.2, `dados-app.ts`): antes de cada subida, o LifeOS cria `<pastaDeDados>/apps/<slug>/dados/` e
 * `arquivos/`, aplica as migrações do app no `dados/app.db` e passa ao compose `LIFEOS_PASTA_DADOS`,
 * `LIFEOS_PASTA_ARQUIVOS` (os caminhos na máquina, para montar em `/dados` e `/arquivos`), `LIFEOS_DB`,
 * `LIFEOS_ARQUIVOS`, `LIFEOS_UID` e `LIFEOS_GID`. Reconstruir refaz a imagem e recria o container sem tocar nas pastas.
 *
 * O ciclo de vida (onda 1.3): o compose do app traz `restart: unless-stopped`, então o Docker religa o container se
 * ele cair e quando a máquina liga. O LifeOS guarda em `<pastaDeDados>/apps/estado.json` quais apps a pessoa deixou
 * ligados (Ligar, Reiniciar, Reconstruir e Instalar marcam; Desligar desmarca) e, ao ligar a ponte (`iniciar`), sobe os
 * marcados que não estiverem rodando; ao desligar a ponte, não mexe nos containers. Um app ligado que parou fora do
 * LifeOS (um `docker kill` ou `docker stop`, que o Docker não religa) o LifeOS sobe de novo, até 3 vezes em 10 min.
 * A tela sabe de cada mudança de
 * estado pelo SSE `app` `{ slug, app }`, que nasce dos eventos do Docker (`docker events` dos projetos do LifeOS) e de
 * uma conferência de segurança a cada 30 s.
 *
 * O guarda-chuva (onda 3.1, `infra.ts`): antes de subir, o LifeOS gera o `infra/` a partir do contrato quando é o caso
 * (sem `infra/compose.yaml`, com a marca "Gerado pelo LifeOS" ou com `infra: "gerada"`; um compose escrito à mão fica).
 * O estado e o religar valem por serviço: cada app traz `servicos` (`{ nome, estado, erro }`, o principal primeiro), e
 * um serviço que não é o principal e parou fora do LifeOS (um `docker kill worker`) volta com `compose start <serviço>`,
 * até 3 vezes em 10 min por serviço, sem mexer nos outros. O estado geral do app continua sendo o do principal.
 *
 * As rotas por serviço (onda 3.2): cada serviço com `rota` no contrato ganha a sua porta na mesma faixa interna
 * (`LIFEOS_PORTA_<NOME>` no compose, publicada em `127.0.0.1`), e o portão leva `/apps/<slug>/<nome>/` a ela. O nome de
 * um serviço sem rota dá 404 no portão (ele não tem porta publicada: só a rede do app o alcança).
 *
 * A internet (onda 3.3, `internet.ts`): o app com a internet ligada segura o túnel único (`plugin:<slug>`), e pela
 * internet o portão só deixa passar as `rotas.publicas` dele; o resto dá 404. O compose recebe `LIFEOS_CHAVE_PUBLICA`
 * (a chave que quem chama manda em `X-API-Key`; o app confere) e `LIFEOS_ROTAS_PUBLICAS` (as rotas, separadas por
 * vírgula). Quem está na internet fica em `<pastaDeDados>/apps/internet.json`, e a ponte que escuta religa ao subir.
 *
 * Os segredos (onda 3.4, `segredo-app.ts`): o compose recebe só `LIFEOS_SEGREDOS` (o caminho do `segredos.env`, que
 * ele lê pelo `env_file`), nunca os valores. O app com um segredo faltando não liga ("Falta preencher CHAVE_DO_TEMPO"),
 * e mudar um segredo de um app ligado sobe de novo (`compose up -d` recria os containers com o ambiente novo).
 *
 * A segurança (onda 8.2, `seguranca-infra.ts`): o contrato é validado antes de tudo; o compose gerado já nasce seguro, e
 * o escrito à mão passa, antes de cada subida, por `docker compose config` (só a estrutura) e pela conferência, que
 * recusa com o motivo o que é perigoso (`privileged`, o socket do Docker, o cofre, `/` ou `$HOME` montados, porta fora
 * de `127.0.0.1`, rede de fora do app…). A importação usa a mesma conferência (`conferirInfra`).
 */

export { ARQUIVO_COMPOSE, SERVICO_PRINCIPAL };
/** Os modelos que se instalam pela tela: o slug do app → a pasta em `modelos/`. */
export const INSTALAVEIS: Record<string, string> = { exemplo: "app-exemplo", "exemplo-worker": "app-guarda-chuva" };
/** Quanto tempo o app pode ficar caindo e voltando ("ligando" depois de um `restarting`) antes de virar erro. */
export const PRAZO_CAINDO_MS = 60_000;
/** Ligado por esse tempo seguido, as quedas de antes são esquecidas (o Docker também zera a espera depois de 10 s). */
export const FIRME_MS = 15_000;
export const ARQUIVO_DO_ESTADO = "estado.json";
/** O LifeOS religa sozinho um app ligado que parou fora dele (um `docker kill`, um `docker stop`) até 3 vezes em 10 min. */
export const RELIGAR_MAX = 3;
export const RELIGAR_JANELA_MS = 10 * 60_000;
const TUNEL_NAO_ABRIU = "O túnel do ngrok não abriu. Tente de novo daqui a pouco; se continuar, confira o ngrok e o domínio em Configurações › Servidor local.";

/** A marca de quem está ligado (`<pastaDeDados>/apps/estado.json`). */
export interface MarcasDosApps {
  versao: 1;
  apps: Record<string, { ligado: boolean; em: string }>;
}

/** Lê as marcas; arquivo ausente ou quebrado = nenhuma marca. */
export function lerMarcas(arquivo: string): MarcasDosApps {
  try {
    const x = JSON.parse(readFileSync(arquivo, "utf8")) as Partial<MarcasDosApps>;
    const apps: MarcasDosApps["apps"] = {};
    for (const [k, v] of Object.entries(x.apps ?? {})) if (SLUG_DO_APP.test(k) && v && typeof v.ligado === "boolean") apps[k] = { ligado: v.ligado, em: String(v.em ?? "") };
    return { versao: 1, apps };
  } catch {
    return { versao: 1, apps: {} };
  }
}

/** Grava as marcas por cima, de uma vez (arquivo temporário e `rename`). */
export function gravarMarcas(arquivo: string, m: MarcasDosApps) {
  mkdirSync(dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(m, null, 2) + "\n");
  renameSync(tmp, arquivo);
}

/** O estado de um serviço do app (o principal, `app`, e os do guarda-chuva). */
export interface EstadoDoServico {
  nome: string;
  estado: EstadoDoProcesso;
  erro: string | null;
}

export interface AppPlugin {
  tipo: "plugin";
  slug: string;
  nome: string;
  descricao: string;
  icone: string;
  versao: string;
  estado: EstadoDoProcesso;
  erro: string | null;
  /** O endereço do app no portão (`http://127.0.0.1:7731/apps/<slug>/`). */
  url: string;
  /** O cartão do app no Início, pelo portão (`<url>widget`, da rota `widget` do contrato), ou `null` sem widget. */
  widget: string | null;
  /** Um por serviço, o principal primeiro (na ordem do contrato). */
  servicos: EstadoDoServico[];
}

/** A internet de um app plugin (o painel Internet, `GET|POST /api/apps/:slug/internet`). */
export interface InternetDoApp {
  slug: string;
  nome: string;
  /** A pessoa pôs o app na internet (ele segura o túnel único). */
  ligada: boolean;
  /** As rotas que saem pela internet (`rotas.publicas` do contrato). */
  publicas: string[];
  /** O endereço público de cada rota (`https://<dominio>/apps/<slug>/<rota>`), com o túnel ligado. */
  enderecos: string[];
  /** A chave que quem chama manda em `X-API-Key` (gerada pelo LifeOS na primeira vez). */
  chave: string;
  /** O túnel único (o mesmo para todos os apps): desligado enquanto este app não está na internet. */
  tunel: SituacaoDoTunel;
  /** O domínio fixo de Configurações, ou `null` (o ngrok dá um endereço aleatório). */
  dominio: string | null;
  /** O app está ligado (desligado, as rotas públicas dão 503). */
  appLigado: boolean;
  ngrok: SituacaoDoNgrok;
}

export interface ListaDePlugins {
  apps: AppPlugin[];
  invalidos: Array<{ slug: string; motivos: string[] }>;
  /** A situação do Docker (só conferida quando há algum app plugin); `null` = não conferida. */
  docker: SituacaoDoDocker | null;
}

interface Lido {
  slug: string;
  pasta: string;
  contrato: ContratoDoApp;
}

interface Visto {
  estado: EstadoDoProcesso;
  porta: number | null;
  erro: string | null;
  em: number;
  /** O container principal existe e está parado (saiu, foi morto ou parado). */
  parado?: boolean;
  /** Os serviços que o Docker conhece, e qual é o principal. */
  servicos?: ServicoVisto[];
  principal?: string | null;
}

interface ServicoVisto extends EstadoDoServico {
  /** O container existe e está parado. */
  parado?: boolean;
  /** A porta publicada em `127.0.0.1` (o principal e os serviços com rota), ou `null`. */
  porta?: number | null;
}

/** O estado de um container (`principal`: o que o portão chama, que precisa da porta publicada). */
function estadoDeUm(
  c: ContainerDoApp,
  principal: boolean,
  ligadoPelaPessoa: boolean | null | undefined,
): { estado: EstadoDoProcesso; erro: string | null; caindo?: boolean; parado?: boolean } {
  const quem = principal ? "O app" : `O serviço ${c.servico}`;
  switch (c.estado) {
    case "running":
      if (c.saude === "starting") return { estado: "ligando", erro: null };
      if (c.saude === "unhealthy") return { estado: "erro", erro: `${quem} está rodando, mas não responde à verificação de saúde. Veja os logs (menu do app › Logs) e reinicie.` };
      if (principal && !c.porta)
        return { estado: "erro", erro: 'O app está rodando, mas não publicou a porta em 127.0.0.1. Confira o ports do serviço app no infra/compose.yaml ("127.0.0.1:${LIFEOS_PORTA}:8080") e ligue de novo.' };
      return { estado: "ligado", erro: null };
    case "created":
      return { estado: "ligando", erro: null };
    case "restarting":
      return { estado: "ligando", erro: null, caindo: true };
    case "exited":
    case "dead":
      return c.codigoDeSaida && c.codigoDeSaida !== 0 && ligadoPelaPessoa !== false
        ? { estado: "erro", erro: `${quem} parou com erro (código ${c.codigoDeSaida}). Veja nos logs (menu do app › Logs) o que houve e ligue de novo.`, parado: true }
        : { estado: "desligado", erro: null, parado: true };
    default:
      return { estado: "desligado", erro: null };
  }
}

/**
 * O estado do app a partir dos containers do projeto. `ligadoPelaPessoa`: a marca do `estado.json` (`false` = a pessoa
 * desligou, então o container parado está desligado, qualquer que seja o código de saída). `caindo`: o Docker está
 * religando o container agora (`restarting`); mostra "ligando", e o serviço decide quando isso vira erro. `parado`: o
 * container principal existe e saiu (o serviço religa se a pessoa deixou o app ligado).
 */
export function estadoDosContainers(
  cs: ContainerDoApp[],
  op: { ligadoPelaPessoa?: boolean | null } = {},
): { estado: EstadoDoProcesso; porta: number | null; erro: string | null; caindo?: boolean; parado?: boolean; servicos: ServicoVisto[]; principal: string | null } {
  const c = cs.find((x) => x.servico === SERVICO_PRINCIPAL) ?? cs.find((x) => x.porta) ?? cs[0];
  if (!c) return { estado: "desligado", porta: null, erro: null, servicos: [], principal: null };
  const porServico = new Map<string, ContainerDoApp>();
  for (const x of cs) if (x.servico && !porServico.has(x.servico)) porServico.set(x.servico, x);
  const servicos: ServicoVisto[] = [...porServico.values()].map((x) => {
    const e = estadoDeUm(x, x === c, op.ligadoPelaPessoa);
    return { nome: x.servico, estado: e.estado, erro: e.erro, ...(e.parado ? { parado: true } : {}), porta: e.estado === "desligado" || e.parado ? null : x.porta };
  });
  const e = estadoDeUm(c, true, op.ligadoPelaPessoa);
  const porta = e.estado === "desligado" || (e.estado === "erro" && e.parado) ? null : c.porta;
  return { ...e, porta, servicos, principal: c.servico || null };
}

/** A porta está livre em `127.0.0.1`? */
function portaLivre(porta: number): Promise<boolean> {
  return new Promise((ok) => {
    const s = createServer();
    s.once("error", () => ok(false));
    s.listen(porta, HOST, () => s.close(() => ok(true)));
  });
}

export function criarServicoAppsPlugin(
  ctx: Contexto,
  o: { docker?: Docker; agora?: () => number; intervaloDeVigiaMs?: number; intervaloDeConferenciaMs?: number; esperaDoDockerMs?: number; tunel?: TunelUnico } = {},
) {
  const docker = o.docker ?? criarDocker();
  /** O túnel único, dividido pelos apps plugin (`internet.ts`). */
  const tunel = o.tunel ?? tunelUnicoDe(ctx);
  const arquivoDeInternet = arquivoDaInternet(ctx.config.pastaDeDados);
  /** Os apps que a pessoa pôs na internet. */
  const naInternet = new Set(lerMarcasDaInternet(arquivoDeInternet).ligados);
  const agora = o.agora ?? Date.now;
  const pastaDosApps = ctx.config.pastaDosApps;
  const prefixo = ctx.config.prefixoDosProjetos ?? "lifeos-";
  const [de, ate] = ctx.config.faixaDosContainers ?? [7800, 7899];
  const pastaDosModelos = ctx.config.pastaDosModelos ?? join(process.cwd(), "modelos");
  const intervalo = o.intervaloDeVigiaMs ?? 1500;
  const intervaloDeConferencia = o.intervaloDeConferenciaMs ?? 30_000;
  const esperaDoDocker = o.esperaDoDockerMs ?? 10_000;
  const arquivoDoEstado = join(ctx.config.pastaDeDados, "apps", ARQUIVO_DO_ESTADO);
  const marcas = lerMarcas(arquivoDoEstado);

  const projetoDe = (slug: string) => `${prefixo}${slug}`;
  const urlDe = (slug: string) => `${origemDosArtefatos(ctx.config)}${PREFIXO_DOS_APPS}${slug}/`;
  const vistos = new Map<string, Visto>();
  /** Os apps subindo agora (o `compose up` com build, o reconstruir ou o reiniciar), e o último erro de subir de cada um. */
  const subindo = new Map<string, "subir" | "reconstruir" | "reiniciar">();
  const errosDeSubir = new Map<string, string>();
  /** A saída inteira do `docker compose` da última subida que falhou (o erro do build), para o `app_logs` (onda 4.3). */
  const saidasDeSubir = new Map<string, string[]>();
  const vigias = new Map<string, ReturnType<typeof setTimeout>>();
  /** Desde quando o app está caindo e voltando, e desde quando está ligado sem parar. */
  const caindoDesde = new Map<string, number>();
  const ligadoDesde = new Map<string, number>();
  /** Quando o LifeOS religou cada app sozinho (para não religar sem fim). */
  const religadas = new Map<string, number[]>();
  const religando = new Set<string>();
  /** O último estado mandado à tela pelo SSE `app` (`estado|erro`). */
  const emitidos = new Map<string, string>();
  let docker_: { s: SituacaoDoDocker; em: number } | null = null;
  let fechado = false;
  let pararEventos: (() => void) | null = null;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const depois = (f: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.delete(t);
      if (!fechado) f();
    }, ms);
    timers.add(t);
  };

  /** O app entrou ou saiu da lista (instalar): a lista de Apps é buscada de novo. */
  const avisar = (slug: string) => ctx.eventos.mudou({ recurso: "apps", id: slug, op: "mudou" });

  /** A marca do `estado.json`: `true` ligado pela pessoa, `false` desligado, `null` sem marca. */
  const marcaDe = (slug: string): boolean | null => marcas.apps[slug]?.ligado ?? null;
  function marcar(slug: string, ligado: boolean) {
    if (marcas.apps[slug]?.ligado === ligado) return;
    marcas.apps[slug] = { ligado, em: new Date(agora()).toISOString() };
    try {
      gravarMarcas(arquivoDoEstado, marcas);
    } catch {
      /* sem gravar, a marca vale até a ponte desligar */
    }
  }

  /** Os avisos de cada app, um depois do outro (um estado velho nunca chega à tela depois de um novo). */
  const filas = new Map<string, Promise<void>>();
  /** Manda à tela o estado do app pelo SSE `app`, se mudou desde o último. */
  function notificar(slug: string, visto?: Visto): Promise<void> {
    const fazer = async () => {
      const l = await lerApp(slug).catch(() => null);
      if (!l || "motivos" in l) return;
      const v = visto ?? (await verEstado(slug).catch(() => null));
      if (!v) return;
      const chave = `${v.estado}|${v.erro ?? ""}|${(v.servicos ?? []).map((x) => `${x.nome}:${x.estado}`).join(",")}`;
      if (emitidos.get(slug) === chave) return;
      emitidos.set(slug, chave);
      ctx.eventos.emitir("app", { slug, app: comoApi(l, v) });
    };
    const p = (filas.get(slug) ?? Promise.resolve()).then(fazer, fazer);
    filas.set(slug, p);
    return p;
  }

  async function situacaoDoDocker(forcar = false): Promise<SituacaoDoDocker> {
    if (!forcar && docker_ && agora() - docker_.em < 3000) return docker_.s;
    const s = await docker.conferir();
    docker_ = { s, em: agora() };
    return s;
  }

  /** Lê um app da pasta: o contrato validado, ou os motivos. `null` = a pasta não é de um app plugin. */
  async function lerApp(slug: string): Promise<Lido | { slug: string; motivos: string[] } | null> {
    if (!SLUG_DO_APP.test(slug)) return null;
    const pasta = join(pastaDosApps, slug);
    let texto: string;
    try {
      texto = await readFile(join(pasta, NOME_DO_CONTRATO), "utf8");
    } catch {
      return null;
    }
    const r = validarContrato(texto, slug);
    if (!r.ok) return { slug, motivos: r.motivos };
    // sem infra/compose.yaml, o LifeOS gera na subida (infra.ts), se o contrato deixa
    const semInfra = motivoDaInfra(pasta, r.contrato);
    if (semInfra) return { slug, motivos: [semInfra] };
    return { slug, pasta, contrato: r.contrato };
  }

  async function lerTodos(): Promise<{ validos: Lido[]; invalidos: Array<{ slug: string; motivos: string[] }> }> {
    let nomes: string[] = [];
    try {
      nomes = (await readdir(pastaDosApps, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      nomes = [];
    }
    const validos: Lido[] = [];
    const invalidos: Array<{ slug: string; motivos: string[] }> = [];
    for (const n of nomes.sort()) {
      const l = await lerApp(n);
      if (!l) continue;
      if ("motivos" in l) invalidos.push(l);
      else validos.push(l);
    }
    return { validos, invalidos };
  }

  /** O estado de um app agora (pergunta ao Docker). */
  async function verEstado(slug: string, situacao?: SituacaoDoDocker): Promise<Visto> {
    const s = situacao ?? (await situacaoDoDocker());
    let v: Visto;
    if (!s.ok) v = { estado: "erro", porta: null, erro: s.mensagem, em: agora() };
    else {
      try {
        const e = estadoDosContainers(await docker.estado(projetoDe(slug)), { ligadoPelaPessoa: marcaDe(slug) });
        v = { estado: e.estado, porta: e.porta, erro: e.erro, em: agora(), ...(e.parado ? { parado: true } : {}), servicos: e.servicos, principal: e.principal };
        // um serviço (não o principal) parou fora do LifeOS com o app ligado: o LifeOS já vai religar só ele
        v.servicos = e.servicos.map((x) => (x.parado && x.nome !== e.principal && podeReligarServico(slug, x.nome, v) ? { ...x, estado: "ligando", erro: null } : x));
        // caindo e voltando: "ligando" por até PRAZO_CAINDO_MS; ligado firme por FIRME_MS, as quedas são esquecidas
        if (e.caindo && !caindoDesde.has(slug)) caindoDesde.set(slug, agora());
        if (e.estado === "ligado") {
          if (!ligadoDesde.has(slug)) ligadoDesde.set(slug, agora());
          if (agora() - ligadoDesde.get(slug)! >= FIRME_MS) caindoDesde.delete(slug);
        } else ligadoDesde.delete(slug);
        if (e.estado === "ligando" && caindoDesde.has(slug) && agora() - caindoDesde.get(slug)! > PRAZO_CAINDO_MS)
          v = { ...v, estado: "erro", erro: "O app cai e o Docker religa sem parar: veja nos logs (menu do app › Logs) por que ele cai, corrija e ligue de novo." };
      } catch (err) {
        v = { estado: "erro", porta: null, erro: `O Docker não respondeu sobre o app (${(err as Error).message}). Confira se o Docker está ligado e recarregue.`, em: agora() };
      }
    }
    // subindo: "ligando" até o container responder; reconstruindo e reiniciando: "ligando" até o Docker terminar (o
    // container antigo ainda responde no meio)
    if (subindo.has(slug) && (v.estado !== "ligado" || subindo.get(slug) !== "subir")) v = { ...v, estado: "ligando", erro: null };
    else if (v.estado === "desligado" && errosDeSubir.has(slug)) v = { ...v, estado: "erro", erro: errosDeSubir.get(slug)! };
    // parou fora do LifeOS com o app ligado: o LifeOS já vai religar (os eventos do Docker ou a conferência)
    else if (podeReligar(slug, v)) v = { ...v, estado: "ligando", erro: null };
    vistos.set(slug, v);
    return v;
  }

  const comoApi = (l: Lido, v: Visto): AppPlugin => ({
    tipo: "plugin",
    slug: l.slug,
    nome: l.contrato.nome,
    descricao: l.contrato.descricao,
    icone: l.contrato.icone,
    versao: l.contrato.versao,
    estado: v.estado,
    erro: v.erro,
    url: urlDe(l.slug),
    widget: l.contrato.widget ? urlDe(l.slug) + l.contrato.widget : null,
    servicos: servicosParaApi(l, v),
  });

  /** Os serviços do app na ordem do contrato; sem containers ainda, os do contrato com o estado geral. */
  function servicosParaApi(l: Lido, v: Visto): EstadoDoServico[] {
    const esperados = nomesDosServicos(l.contrato);
    const vs = v.servicos ?? [];
    if (!vs.length || subindo.has(l.slug))
      return esperados.map((nome, i) => ({ nome, estado: i === 0 || v.estado === "ligando" ? v.estado : "desligado", erro: i === 0 ? v.erro : null }));
    const ordem = (n: string) => (esperados.includes(n) ? esperados.indexOf(n) : esperados.length);
    return [...vs].sort((a, b) => ordem(a.nome) - ordem(b.nome) || a.nome.localeCompare(b.nome)).map(({ nome, estado, erro }) => ({ nome, estado, erro }));
  }

  async function listar(): Promise<ListaDePlugins> {
    const { validos, invalidos } = await lerTodos();
    if (!validos.length) return { apps: [], invalidos, docker: null };
    const s = await situacaoDoDocker();
    const apps = await Promise.all(validos.map(async (l) => comoApi(l, await verEstado(l.slug, s))));
    return { apps, invalidos, docker: s };
  }

  /** Um app plugin (com o estado), ou `null` se a pasta não é de um app plugin. Lança 422 com os motivos se o contrato não vale. */
  async function obter(slug: string): Promise<(AppPlugin & { docker: SituacaoDoDocker }) | null> {
    const l = await lerApp(slug);
    if (!l) return null;
    if ("motivos" in l) throw contratoNaoVale(slug, l.motivos);
    const s = await situacaoDoDocker();
    return { ...comoApi(l, await verEstado(slug, s)), docker: s };
  }

  async function exigir(slug: string): Promise<Lido> {
    const l = await lerApp(slug);
    if (!l) throw new ErroDaPonte(404, "nao_encontrado", `Não achei o app ${slug}: a pasta ${join(pastaDosApps, slug)} não existe ou não tem o ${NOME_DO_CONTRATO}.`);
    if ("motivos" in l) throw contratoNaoVale(slug, l.motivos);
    return l;
  }

  /** O 422 do contrato que não vale: nada sobe antes de o contrato valer. */
  const contratoNaoVale = (slug: string, motivos: string[]) =>
    new ErroDaPonte(422, "contrato_invalido", `O ${NOME_DO_CONTRATO} de ${slug} não vale, e o app não liga assim: ${motivos.join("; ")}. Corrija o contrato (ou peça ao Claude: /subir-app ${slug}).`);

  /** O que o app pode montar e o que é dos outros (a conferência do compose escrito à mão). */
  const limitesDe = (slug: string, pastaDoApp: string): LimitesDoApp => ({
    projeto: projetoDe(slug),
    pastaDoApp,
    pastaDeDadosDoApp: pastasDoApp(ctx.config.pastaDeDados, slug).raiz,
    arquivoDosSegredos: arquivoDosSegredos(ctx.config.pastaDeDados, slug),
    cofre: ctx.config.pastaDoCofre,
    pastaDeDados: ctx.config.pastaDeDados,
    pastaDeConfig: ctx.config.pastaDeConfig,
    pastaDosApps,
  });

  /**
   * Confere o `infra/compose.yaml` escrito à mão com o `env` da subida: `motivos` (o que é perigoso; vazio = pode
   * subir) ou `erro` (o compose nem se resolve). Nunca guarda nem mostra a saída do compose (tem as chaves).
   */
  async function inspecionar(slug: string, pastaDoApp: string, env: Record<string, string>): Promise<{ motivos: string[]; erro: string | null }> {
    try {
      const modelo = await docker.configuracao(projetoDe(slug), join(pastaDoApp, ARQUIVO_COMPOSE), env, pastaDoApp);
      return { motivos: motivosDaInfra(modelo, limitesDe(slug, pastaDoApp)), erro: null };
    } catch (e) {
      return { motivos: [], erro: (e as Error).message };
    }
  }

  /**
   * A conferência do compose de um app que ainda não está instalado (a importação): o mesmo `inspecionar`, com as
   * variáveis que o LifeOS daria ao app (as pastas de verdade; as chaves, de mentira), sem gerar nada.
   */
  async function conferirInfra(pastaDoApp: string, c: ContratoDoApp, slug: string): Promise<{ motivos: string[]; erro: string | null }> {
    const pastas = pastasDoApp(ctx.config.pastaDeDados, slug);
    const env: Record<string, string> = {
      LIFEOS_PORTA: String(de),
      ...Object.fromEntries(servicosComRota(c).map((n) => [variavelDaPorta(n), String(de)])),
      LIFEOS_REDE: `${projetoDe(slug)}-rede`,
      LIFEOS_BASE: `${PREFIXO_DOS_APPS}${slug}/`,
      LIFEOS_APP: slug,
      LIFEOS_PASTA_DADOS: pastas.dados,
      LIFEOS_PASTA_ARQUIVOS: pastas.arquivos,
      LIFEOS_PASTA_CACHE: pastas.cache,
      LIFEOS_PASTA_REDIS: pastas.redis,
      LIFEOS_PASTA_POSTGRES: pastas.postgres,
      LIFEOS_PG_SENHA: "conferencia",
      LIFEOS_DB: "/dados/app.db",
      LIFEOS_ARQUIVOS: "/arquivos",
      LIFEOS_UID: String(process.getuid?.() ?? 1000),
      LIFEOS_GID: String(process.getgid?.() ?? 1000),
      LIFEOS_API: urlDaApiNoContainer(ctx.config),
      LIFEOS_CHAVE_APP: "conferencia",
      LIFEOS_CHAVE_PUBLICA: "conferencia",
      LIFEOS_ROTAS_PUBLICAS: c.rotas.publicas.join(","),
      LIFEOS_SEGREDOS: arquivoDosSegredos(ctx.config.pastaDeDados, slug),
    };
    return inspecionar(slug, pastaDoApp, env);
  }

  /**
   * As portas do app: a do principal e a de cada serviço com rota (`extras`, pelo nome). Cada uma é a que o container
   * já publicou, ou a primeira livre da faixa (fora das dos outros apps e das já escolhidas para este).
   */
  async function escolherPortas(slug: string, c: ContratoDoApp): Promise<{ porta: number; extras: Record<string, number> }> {
    const v = await verEstado(slug);
    const portasDe = (x: Visto) => [x.porta, ...(x.servicos ?? []).map((y) => y.porta)].filter((p): p is number => !!p);
    const usadas = new Set([...vistos.entries()].filter(([s]) => s !== slug).flatMap(([, x]) => portasDe(x)));
    const deste = new Set(portasDe(v));
    const livre = async () => {
      for (let p = de; p <= ate; p++) {
        if (usadas.has(p) || deste.has(p)) continue;
        if (await portaLivre(p)) {
          usadas.add(p);
          return p;
        }
      }
      throw new ErroDaPonte(503, "sem_porta", `Não há porta livre para o app na faixa ${de}-${ate}: todas estão em uso. Desligue um app que você não está usando, ou aumente a faixa em LIFEOS_APPS_PORTAS_INTERNAS.`);
    };
    const porta = v.porta ?? (await livre());
    const extras: Record<string, number> = {};
    for (const nome of servicosComRota(c)) extras[nome] = (v.servicos ?? []).find((y) => y.nome === nome)?.porta ?? (await livre());
    return { porta, extras };
  }

  /** Lança "Falta preencher …" (409) se o app pede um segredo que a pessoa ainda não preencheu. */
  function exigirSegredos(l: Lido) {
    const faltam = segredosFaltando(ctx.config.pastaDeDados, l.contrato);
    if (faltam.length) throw erroDeFalta(faltam);
  }

  /** Confere o Docker e lança a mensagem com o que fazer quando ele não responde. */
  async function exigirDocker() {
    const s = await situacaoDoDocker(true);
    if (!s.ok) throw new ErroDaPonte(503, "sem_docker", `${s.mensagem} ${s.como}`);
  }

  /** Vigia o app até ele sair de "ligando" (ou 3 min), mandando à tela (SSE `app`) cada mudança. */
  function vigiar(slug: string, primeiroMs = intervalo) {
    clearTimeout(vigias.get(slug));
    const fim = agora() + 180_000;
    const passo = async () => {
      if (fechado) return;
      const v = await verEstado(slug).catch(() => null);
      // religou: a subida já avisou "ligando" e vigia por conta própria
      if (v && (await religarSePreciso(slug, v))) return;
      if (v) await notificar(slug, v);
      const assentou = v && v.estado !== "ligando" && !(v.servicos ?? []).some((x) => x.estado === "ligando") && !subindo.has(slug);
      if (fechado || assentou || agora() > fim) {
        vigias.delete(slug);
        return;
      }
      vigias.set(slug, setTimeout(passo, intervalo));
    };
    vigias.set(slug, setTimeout(passo, primeiroMs));
  }

  /**
   * Sobe o app em segundo plano (`subir`: `compose up -d --build`; `reconstruir`: a imagem do zero e o container
   * recriado), depois de preparar as pastas e migrar o banco. Devolve o app "ligando" e avisa a tela (SSE `muda` de
   * `apps`) a cada mudança de estado. `esperar`: espera o Docker terminar (testes, CLI).
   */
  async function subirEmSegundoPlano(l: Lido, modo: "subir" | "reconstruir", op: { esperar?: boolean }): Promise<AppPlugin> {
    const slug = l.slug;
    const faltam = segredosFaltando(ctx.config.pastaDeDados, l.contrato);
    if (faltam.length) {
      // o erro fica no estado do app (o card mostra), e o religar sozinho para até a pessoa preencher
      errosDeSubir.set(slug, `${mensagemDeFalta(faltam)} (no menu do app › Segredos).`);
      vistos.delete(slug);
      void notificar(slug);
      throw erroDeFalta(faltam);
    }
    const { porta, extras } = await escolherPortas(slug, l.contrato);
    /** O erro fica no estado do app (o card mostra) e volta para quem pediu. */
    const falhar = (status: number, codigo: string, msg: string) => {
      errosDeSubir.set(slug, msg);
      vistos.delete(slug);
      void notificar(slug);
      return new ErroDaPonte(status, codigo, msg);
    };
    let dados: ReturnType<typeof prepararDados>;
    let decisao: "gerar" | "manter";
    try {
      // o infra/ gerado a partir do contrato, quando é o caso (infra.ts)
      decisao = prepararInfra(l.pasta, l.contrato).decisao;
    } catch (e) {
      throw falhar(422, "infra_do_app", `Não deu para gerar a infraestrutura do app: ${(e as Error).message}. Corrija o ${NOME_DO_CONTRATO} (ou peça ao Claude: /subir-app ${slug}).`);
    }
    try {
      dados = prepararDados({ pastaDeDados: ctx.config.pastaDeDados, slug, pastaDoApp: l.pasta, contrato: l.contrato });
    } catch (e) {
      throw falhar(500, "dados_do_app", `Não deu para preparar o banco do app: ${(e as Error).message}. Confira as migrações em servidor/migracoes/ e ligue de novo.`);
    }
    // o kit @lifeos/ui vai para tela/vendor/lifeos-ui do app (kit-do-app.ts), quando a tela dele pede
    try {
      levarKitAoApp(l.pasta);
    } catch (e) {
      console.warn(`[apps] não deu para pôr o kit em ${slug}: ${(e as Error).message}`);
    }
    // a API do LifeOS para os apps (onda 5.3, `permissoes-app.ts`): o endereço e a chave deste app
    const portasDasRotas = Object.fromEntries(Object.entries(extras).map(([nome, p]) => [variavelDaPorta(nome), String(p)]));
    // a internet (onda 3.3): a chave que o app confere em `X-API-Key` nas rotas públicas, e quais são elas
    const internet = { LIFEOS_CHAVE_PUBLICA: chavePublicaDoApp(ctx.config.pastaDeDados, slug), LIFEOS_ROTAS_PUBLICAS: l.contrato.rotas.publicas.join(",") };
    const env = {
      LIFEOS_PORTA: String(porta),
      ...portasDasRotas,
      LIFEOS_REDE: `${projetoDe(slug)}-rede`,
      LIFEOS_BASE: `${PREFIXO_DOS_APPS}${slug}/`,
      LIFEOS_APP: slug,
      ...dados.env,
      ...envDaApi(ctx.config, slug),
      ...internet,
      // só o caminho do segredos.env (o compose lê pelo env_file): o valor nunca passa pela ponte
      ...prepararSegredos(ctx.config.pastaDeDados, l.contrato),
    };
    // o compose escrito à mão: conferido antes de subir (seguranca-infra.ts); o gerado já nasce seguro
    if (decisao === "manter") {
      const r = await inspecionar(slug, l.pasta, env);
      if (r.erro)
        throw falhar(422, "infra_invalida", `Não deu para conferir o ${ARQUIVO_COMPOSE} antes de subir: ${r.erro}. Corrija o compose (ou apague o infra/ e deixe o LifeOS gerar, pelo /subir-app ${slug}).`);
      if (r.motivos.length) throw falhar(422, "infra_perigosa", mensagemDaInfraPerigosa(l.contrato.nome, r.motivos));
    }
    subindo.set(slug, modo);
    errosDeSubir.delete(slug);
    saidasDeSubir.delete(slug);
    caindoDesde.delete(slug);
    // a placa de vídeo (compose.gpu.yaml, serviços com gpu: true): só quando o Docker da máquina tem a NVIDIA
    const gpu = join(l.pasta, ARQUIVO_COMPOSE_GPU);
    const arquivo = existsSync(gpu) && (await docker.temGpu?.()) ? [join(l.pasta, ARQUIVO_COMPOSE), gpu] : join(l.pasta, ARQUIVO_COMPOSE);
    const tarefa = (modo === "reconstruir" ? docker.reconstruir(projetoDe(slug), arquivo, env, l.pasta) : docker.subir(projetoDe(slug), arquivo, env, l.pasta))
      .catch((e: Error & { saida?: string[] }) => {
        errosDeSubir.set(slug, `Não deu para ${modo === "reconstruir" ? "reconstruir" : "subir"} o app: ${e.message}. Veja o erro inteiro nos logs (menu do app › Logs), ou peça ao Claude para corrigir (/subir-app ${slug}).`);
        if (e.saida?.length) saidasDeSubir.set(slug, e.saida);
      })
      .finally(() => {
        subindo.delete(slug);
        vistos.delete(slug);
        void notificar(slug);
      });
    vistos.set(slug, { estado: "ligando", porta, erro: null, em: agora() });
    void notificar(slug, vistos.get(slug));
    vigiar(slug);
    if (op.esperar) await tarefa;
    return comoApi(l, op.esperar ? await verEstado(slug) : (vistos.get(slug) ?? (await verEstado(slug))));
  }

  /** Sobe o app (`compose up -d --build`); se já está subindo, só devolve o estado. */
  async function ligar(slug: string, op: { esperar?: boolean } = {}): Promise<AppPlugin> {
    const l = await exigir(slug);
    exigirSegredos(l);
    await exigirDocker();
    marcar(slug, true);
    if (subindo.has(slug)) return comoApi(l, vistos.get(slug) ?? (await verEstado(slug)));
    return subirEmSegundoPlano(l, "subir", op);
  }

  /**
   * Reinicia o app (`compose restart`: os mesmos containers, a mesma porta) em segundo plano; "ligando" até o Docker
   * terminar e o app responder. Sem container (nunca subiu, ou foi apagado) ou depois de um erro ao subir, sobe de novo
   * (`compose up -d --build`).
   */
  async function reiniciar(slug: string, op: { esperar?: boolean } = {}): Promise<AppPlugin> {
    const l = await exigir(slug);
    await exigirDocker();
    if (subindo.has(slug)) throw new ErroDaPonte(409, "subindo", `${l.contrato.nome} já está subindo; espere ligar para reiniciar.`);
    exigirSegredos(l);
    marcar(slug, true);
    const cs = await docker.estado(projetoDe(slug)).catch(() => []);
    if (!cs.length || errosDeSubir.has(slug)) return subirEmSegundoPlano(l, "subir", op);
    subindo.set(slug, "reiniciar");
    errosDeSubir.delete(slug);
    caindoDesde.delete(slug);
    const tarefa = docker
      .reiniciar(projetoDe(slug))
      .catch((e: Error) => {
        errosDeSubir.set(slug, `Não deu para reiniciar o app: ${e.message}. Tente Desligar e Ligar; se continuar, veja os logs (menu do app › Logs).`);
      })
      .finally(() => {
        subindo.delete(slug);
        vistos.delete(slug);
        void notificar(slug);
      });
    vistos.set(slug, { estado: "ligando", porta: vistos.get(slug)?.porta ?? null, erro: null, em: agora() });
    void notificar(slug, vistos.get(slug));
    vigiar(slug);
    if (op.esperar) await tarefa;
    return comoApi(l, op.esperar ? await verEstado(slug) : vistos.get(slug)!);
  }

  /** Refaz a imagem do app do zero e recria o container, mantendo os dados (o banco e os arquivos). */
  async function reconstruir(slug: string, op: { esperar?: boolean } = {}): Promise<AppPlugin> {
    const l = await exigir(slug);
    await exigirDocker();
    if (subindo.has(slug)) throw new ErroDaPonte(409, "subindo", `${l.contrato.nome} já está subindo; espere ligar para reconstruir.`);
    exigirSegredos(l);
    marcar(slug, true);
    return subirEmSegundoPlano(l, "reconstruir", op);
  }

  /**
   * Depois de a pessoa mudar um segredo: o app ligado (ou com containers) sobe de novo, para os serviços receberem o
   * valor novo (`compose up -d` recria o que mudou de ambiente; o `compose restart` não relê o env_file). Desligado,
   * ou com algum segredo ainda faltando, não mexe (vale na próxima vez que ligar). Devolve se reiniciou.
   */
  async function aplicarSegredos(slug: string): Promise<{ reiniciado: boolean; faltam: string[]; aviso: string | null }> {
    const l = await exigir(slug);
    const faltam = segredosFaltando(ctx.config.pastaDeDados, l.contrato);
    const cs = await docker.estado(projetoDe(slug)).catch(() => [] as ContainerDoApp[]);
    const rodando = cs.some((c) => c.estado === "running" || c.estado === "restarting" || c.estado === "created");
    if (!rodando && marcaDe(slug) !== true) return { reiniciado: false, faltam, aviso: null };
    if (faltam.length) return { reiniciado: false, faltam, aviso: `${mensagemDeFalta(faltam)}: o app só reinicia com todos preenchidos.` };
    if (subindo.has(slug)) return { reiniciado: false, faltam, aviso: `${l.contrato.nome} está subindo agora; reinicie depois para valer o segredo novo.` };
    if (!(await situacaoDoDocker(true)).ok) return { reiniciado: false, faltam, aviso: "O Docker não está respondendo; o segredo vale quando o app ligar de novo." };
    marcar(slug, true);
    await subirEmSegundoPlano(l, "subir", {});
    return { reiniciado: true, faltam, aviso: null };
  }

  async function desligar(slug: string): Promise<AppPlugin> {
    const l = await exigir(slug);
    await exigirDocker();
    // a marca vem antes: o container que sai agora (com qualquer código) está desligado, não com erro
    marcar(slug, false);
    clearTimeout(vigias.get(slug));
    vigias.delete(slug);
    await docker.parar(projetoDe(slug));
    errosDeSubir.delete(slug);
    caindoDesde.delete(slug);
    const v = await verEstado(slug);
    await notificar(slug, v);
    return comoApi(l, v);
  }

  /**
   * As últimas linhas do log (de todos os serviços, ou só de `servico`) e os serviços do app. `subida`: a saída do
   * `docker compose` da última subida, se ela falhou (o erro do build, que não aparece no log dos containers).
   */
  async function logs(slug: string, linhas = 200, servico?: string): Promise<{ linhas: string[]; servicos: string[]; subida?: string[] }> {
    await exigir(slug);
    await exigirDocker();
    const subida = saidasDeSubir.get(slug);
    // sem container (o build falhou), o log pode nem existir: vale a saída da subida
    const doLog = docker.logs(projetoDe(slug), linhas, servico || undefined).catch((e: Error) => {
      if (subida) return [] as string[];
      throw e;
    });
    const [ls, cs] = await Promise.all([doLog, docker.estado(projetoDe(slug)).catch(() => [] as ContainerDoApp[])]);
    return { linhas: ls, servicos: [...new Set(cs.map((c) => c.servico).filter(Boolean))].sort(), ...(subida ? { subida: subida.slice(-Math.max(1, linhas)) } : {}) };
  }

  /** Instala um modelo (`INSTALAVEIS`: o `exemplo` e o `exemplo-worker`): copia `modelos/<modelo>/` para a pasta de apps e sobe. */
  async function instalar(slug: string, op: { esperar?: boolean } = {}): Promise<AppPlugin> {
    const modelo = INSTALAVEIS[slug];
    if (!modelo) throw invalido(`Por enquanto só o app de exemplo e o exemplo com worker se instalam por aqui (slug ${Object.keys(INSTALAVEIS).map((k) => `"${k}"`).join(" ou ")}), não "${slug}".`);
    const destino = join(pastaDosApps, slug);
    const jaTem = await stat(destino).then(
      () => true,
      () => false,
    );
    if (jaTem && !existsSync(join(destino, NOME_DO_CONTRATO)))
      throw new ErroDaPonte(409, "pasta_ocupada", `A pasta ${destino} já existe e não é um app do LifeOS (falta o ${NOME_DO_CONTRATO}). Mude o nome dela, ou apague, e instale de novo.`);
    await exigirDocker();
    if (!jaTem) {
      const origem = join(pastaDosModelos, modelo);
      if (!existsSync(join(origem, NOME_DO_CONTRATO)))
        throw new ErroDaPonte(500, "sem_modelo", `O modelo ${modelo} não está em ${pastaDosModelos}: a instalação do LifeOS está incompleta. Atualize o LifeOS (git pull) e tente de novo.`);
      await cp(origem, destino, { recursive: true, errorOnExist: true, force: false });
    }
    avisar(slug);
    return ligar(slug, op);
  }

  /**
   * Para onde vai `/apps/<slug>/…` no portão: a porta publicada do principal ou, quando `segmento` é o nome de um
   * serviço com rota, a dele (`/apps/<slug>/<nome>/`). O nome de um serviço sem rota (banco, fila, worker) dá
   * `nenhum` (404): ele não tem porta publicada e só a rede do app o alcança.
   */
  async function rota(slug: string, segmento: string | null, caminho = ""): Promise<RotaDoPortao> {
    if (!SLUG_DO_APP.test(slug) || !existsSync(join(pastaDosApps, slug, NOME_DO_CONTRATO))) return { tipo: "nenhum" };
    let v = vistos.get(slug);
    // ligado: vale por 30 s (se cair nesse meio, o portão dá 502); o resto, por 2 s
    const validade = v?.estado === "ligado" ? 30_000 : 2000;
    if (!v || agora() - v.em > validade) v = await verEstado(slug).catch(() => undefined);
    if (!v) return { tipo: "nenhum" };
    let nome = slug;
    let contrato: ContratoDoApp | null = null;
    try {
      const bruto = JSON.parse(await readFile(join(pastaDosApps, slug, NOME_DO_CONTRATO), "utf8")) as { nome?: string };
      nome = bruto.nome || slug;
      const r = validarContrato(bruto, slug);
      if (r.ok) contrato = r.contrato;
    } catch {
      /* o nome fica o slug */
    }
    // pela internet, só as rotas públicas do app com a internet ligada (e o túnel no ar)
    const publica = !!contrato && naInternet.has(slug) && tunel.estado().estado === "ligado" && ehRotaPublica(caminho, contrato.rotas.publicas);
    const servico = segmento && contrato ? servicosDaInfra(contrato).find((s) => s.nome === segmento && s.tipo !== "app") : undefined;
    if (servico && !servico.rota) return { tipo: "nenhum" };
    if (servico) {
      const sv = (v.servicos ?? []).find((y) => y.nome === servico.nome);
      // sem os containers ainda (subindo): o estado geral; ligado sem o container do serviço: desligado
      const estado: EstadoDoProcesso = sv ? sv.estado : v.estado === "ligado" ? "desligado" : v.estado;
      return { tipo: "container", nome: `${nome} › ${servico.nome}`, app: slug, porta: sv?.porta ?? null, estado, base: `${PREFIXO_DOS_APPS}${slug}/${servico.nome}/`, peloNome: true, naInternet: publica, erro: sv?.erro ?? null };
    }
    return { tipo: "container", nome, app: slug, porta: v.porta, estado: v.estado, base: `${PREFIXO_DOS_APPS}${slug}/`, naInternet: publica, erro: v.erro };
  }

  const portao: FonteDoPortao = { rota: (slug, segmento, caminho) => rota(slug, segmento, caminho), hostDoTunel: () => tunel.host() };

  // ---------------------------------------------------------------- a internet (onda 3.3)

  const donoDoTunel = (slug: string) => `plugin:${slug}`;
  /** O último erro ao pôr cada app na internet (o túnel não abriu), até a próxima tentativa. */
  const errosDaInternet = new Map<string, string>();

  function marcarInternet(slug: string, ligada: boolean) {
    if (ligada) naInternet.add(slug);
    else naInternet.delete(slug);
    try {
      gravarMarcasDaInternet(arquivoDeInternet, naInternet);
    } catch {
      /* sem gravar, vale até a ponte desligar */
    }
  }

  /** A internet do app agora: ligada, as rotas, os endereços públicos e a chave (gerada aqui na primeira vez). */
  async function internet(slug: string, op: { conferir?: boolean } = {}): Promise<InternetDoApp> {
    const l = await exigir(slug);
    const ligada = naInternet.has(slug);
    const erro = errosDaInternet.get(slug) ?? null;
    const t: SituacaoDoTunel = ligada ? tunel.estado() : erro ? { estado: "erro", url: null, erro } : { estado: "desligado", url: null, erro: null };
    const base = t.estado === "ligado" && t.url ? `${t.url.replace(/\/+$/, "")}${PREFIXO_DOS_APPS}${slug}/` : null;
    const v = vistos.get(slug) ?? (await verEstado(slug).catch(() => null));
    return {
      slug,
      nome: l.contrato.nome,
      ligada,
      publicas: [...l.contrato.rotas.publicas],
      enderecos: base ? l.contrato.rotas.publicas.map((r) => `${base}${r.replace(/^\/+/, "")}`) : [],
      chave: chavePublicaDoApp(ctx.config.pastaDeDados, slug),
      tunel: t,
      dominio: (await tunel.dominio()) ?? null,
      appLigado: v?.estado === "ligado",
      ngrok: await tunel.ngrok(!!op.conferir),
    };
  }

  /**
   * Põe o app na internet (ou tira). Ligar exige rotas públicas no contrato, segura o túnel único e espera a URL (ou o
   * erro do ngrok: aí o app sai da internet de novo, com o motivo). Tirar solta o túnel; sem nenhum app segurando, o
   * ngrok desliga.
   */
  async function mudarInternet(slug: string, ligar: boolean): Promise<InternetDoApp> {
    const l = await exigir(slug);
    errosDaInternet.delete(slug);
    if (!ligar) {
      marcarInternet(slug, false);
      await tunel.soltar(donoDoTunel(slug));
      return internet(slug);
    }
    if (!l.contrato.rotas.publicas.length)
      throw new ErroDaPonte(
        409,
        "sem_rotas_publicas",
        `${l.contrato.nome} não tem rotas públicas: ponha em "rotas": { "publicas": ["api/webhook"] } no lifeos-app.json o que pode receber pedidos da internet (o resto do app nunca sai).`,
      );
    marcarInternet(slug, true);
    const t = await tunel.segurar(donoDoTunel(slug));
    if (t.estado !== "ligado") {
      errosDaInternet.set(slug, t.erro ?? TUNEL_NAO_ABRIU);
      marcarInternet(slug, false);
      await tunel.soltar(donoDoTunel(slug));
    }
    return internet(slug);
  }

  /** Na subida da ponte que escuta: os apps que estavam na internet voltam (os que ainda têm rotas públicas). */
  async function religarInternet(): Promise<string[]> {
    const voltaram: string[] = [];
    for (const slug of [...naInternet]) {
      const l = await lerApp(slug).catch(() => null);
      if (!l || "motivos" in l || !l.contrato.rotas.publicas.length) {
        marcarInternet(slug, false);
        continue;
      }
      if (fechado) break;
      const t = await tunel.segurar(donoDoTunel(slug));
      if (t.estado === "ligado") voltaram.push(slug);
      else errosDaInternet.set(slug, t.erro ?? TUNEL_NAO_ABRIU);
    }
    return voltaram;
  }

  /**
   * Ao ligar a ponte: sobe os apps marcados como ligados que não estão rodando (o Docker já religa os que estavam de
   * pé quando a máquina desligou; este é o caso do container parado fora do LifeOS, ou apagado). Um app rodando sem
   * marca (instalado antes do `estado.json`) ganha a marca de ligado. Com o Docker fora do ar, tenta de novo algumas
   * vezes. Devolve os slugs que mandou subir.
   */
  async function subirLigados(tentativa = 0): Promise<string[]> {
    if (fechado) return [];
    const { validos } = await lerTodos();
    if (!validos.length) return [];
    const s = await situacaoDoDocker(true);
    if (!s.ok) {
      if (tentativa < 12) depois(() => void subirLigados(tentativa + 1), esperaDoDocker);
      return [];
    }
    const subidos: string[] = [];
    for (const l of validos) {
      try {
        const cs = await docker.estado(projetoDe(l.slug));
        const rodando = cs.some((c) => c.estado === "running" || c.estado === "restarting" || c.estado === "created");
        const m = marcaDe(l.slug);
        if (m === null) {
          if (rodando) marcar(l.slug, true);
          continue;
        }
        if (m && !rodando && !subindo.has(l.slug)) {
          await subirEmSegundoPlano(l, "subir", {});
          subidos.push(l.slug);
        }
      } catch {
        /* um app que não sobe não impede os outros; o erro aparece no estado dele */
      }
    }
    return subidos;
  }

  /**
   * O app que a pessoa deixou ligado parou fora do LifeOS (um `docker kill` ou `docker stop`, que o `restart:
   * unless-stopped` não religa): sobe de novo, até RELIGAR_MAX vezes em RELIGAR_JANELA_MS; depois fica no erro. As
   * quedas do próprio app o Docker religa sozinho (o container nem chega a ficar parado).
   */
  function podeReligar(slug: string, v: Visto): boolean {
    if (!v.parado || marcaDe(slug) !== true || subindo.has(slug) || errosDeSubir.has(slug) || fechado) return false;
    return (religadas.get(slug) ?? []).filter((t) => agora() - t < RELIGAR_JANELA_MS).length < RELIGAR_MAX;
  }

  /** Um serviço (não o principal) do app ligado parou fora do LifeOS: pode religar só ele (até RELIGAR_MAX em RELIGAR_JANELA_MS)? */
  function podeReligarServico(slug: string, servico: string, v: Visto): boolean {
    if (v.parado || marcaDe(slug) !== true || subindo.has(slug) || errosDeSubir.has(slug) || fechado) return false;
    return (religadas.get(`${slug}/${servico}`) ?? []).filter((t) => agora() - t < RELIGAR_JANELA_MS).length < RELIGAR_MAX;
  }

  /** Religa os serviços caídos (`compose start <serviço>`), um religar por serviço por vez; depois vigia o app. */
  async function religarServicos(slug: string, v: Visto): Promise<boolean> {
    const caidos = (v.servicos ?? []).filter((x) => x.parado && x.nome !== v.principal && !religando.has(`${slug}/${x.nome}`) && podeReligarServico(slug, x.nome, v));
    if (!caidos.length) return false;
    await Promise.all(
      caidos.map(async (x) => {
        const k = `${slug}/${x.nome}`;
        religando.add(k);
        religadas.set(k, [...(religadas.get(k) ?? []).filter((t) => agora() - t < RELIGAR_JANELA_MS), agora()]);
        try {
          await docker.ligarServico(projetoDe(slug), x.nome);
        } catch {
          /* não voltou: a próxima conferência tenta de novo, até o limite; depois o serviço fica no erro */
        } finally {
          religando.delete(k);
        }
      }),
    );
    vistos.delete(slug);
    vigiar(slug, 250);
    return true;
  }

  async function religarSePreciso(slug: string, v: Visto): Promise<boolean> {
    // dois eventos do Docker (kill e die) podem chegar juntos: um religar só por vez
    if (religando.has(slug)) return false;
    // o principal está de pé: só os serviços caídos voltam, um a um
    if (!podeReligar(slug, v)) return religarServicos(slug, v);
    religando.add(slug);
    religadas.set(slug, [...(religadas.get(slug) ?? []).filter((t) => agora() - t < RELIGAR_JANELA_MS), agora()]);
    try {
      const l = await lerApp(slug).catch(() => null);
      if (!l || "motivos" in l) return false;
      await subirEmSegundoPlano(l, "subir", {});
      return true;
    } catch {
      return false;
    } finally {
      religando.delete(slug);
    }
  }

  /** Confere o estado de todos os apps e manda à tela o que mudou (a rede de segurança dos eventos do Docker). */
  async function conferirTodos(): Promise<void> {
    const { validos } = await lerTodos();
    if (!validos.length) return;
    const s = await situacaoDoDocker();
    for (const l of validos) {
      let v = await verEstado(l.slug, s).catch(() => null);
      if (v && (await religarSePreciso(l.slug, v))) v = vistos.get(l.slug) ?? v;
      if (v) await notificar(l.slug, v);
    }
  }

  /** Um evento do Docker de um app: confere já e vigia até assentar (o "ligando" de um container que voltou). */
  function aoEventoDoDocker(e: EventoDoDocker) {
    const slug = e.projeto.slice(prefixo.length);
    if (!SLUG_DO_APP.test(slug) || subindo.has(slug)) return;
    vistos.delete(slug);
    vigiar(slug, 250);
  }

  function ouvirDocker() {
    if (fechado) return;
    pararEventos = docker.eventos(prefixo, aoEventoDoDocker, () => {
      pararEventos = null;
      depois(ouvirDocker, esperaDoDocker); // o Docker parou (ou reiniciou): tenta ouvir de novo
    });
  }

  function conferirSempre() {
    depois(() => {
      void conferirTodos()
        .catch(() => {})
        .finally(conferirSempre);
    }, intervaloDeConferencia);
  }

  /** Ao ligar a ponte (só a que escuta): sobe os apps marcados, ouve os eventos do Docker e confere de tempo em tempo. */
  async function iniciar(): Promise<string[]> {
    ouvirDocker();
    conferirSempre();
    void religarInternet().catch(() => {});
    return subirLigados();
  }

  /** Ao desligar a ponte: para de vigiar. Os containers continuam de pé (o Docker cuida deles). */
  function fechar() {
    fechado = true;
    for (const t of vigias.values()) clearTimeout(t);
    vigias.clear();
    for (const t of timers) clearTimeout(t);
    timers.clear();
    pararEventos?.();
    pararEventos = null;
  }

  return {
    listar,
    obter,
    ligar,
    reiniciar,
    reconstruir,
    desligar,
    aplicarSegredos,
    logs,
    instalar,
    internet,
    mudarInternet,
    religarInternet,
    tunel,
    portao,
    iniciar,
    subirLigados,
    conferirTodos,
    fechar,
    projetoDe,
    situacaoDoDocker,
    conferirInfra,
    marcaDe,
    arquivoDoEstado,
  };
}

export type ServicoAppsPlugin = ReturnType<typeof criarServicoAppsPlugin>;
