import { existsSync } from "node:fs";
import { cp, readdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { HOST, origemDosArtefatos } from "../nucleo/config.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte, invalido } from "../nucleo/erros.ts";
import { NOME_DO_CONTRATO, SLUG_DO_APP, validarContrato, type ContratoDoApp } from "./contrato.ts";
import { prepararDados } from "./dados-app.ts";
import { criarDocker, type ContainerDoApp, type Docker, type SituacaoDoDocker } from "./docker.ts";
import { levarKitAoApp } from "./kit-do-app.ts";
import { PREFIXO_DOS_APPS, type FonteDoPortao, type RotaDoPortao } from "./portao.ts";
import type { EstadoDoProcesso } from "./processos.ts";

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
 */

export const SERVICO_PRINCIPAL = "app";
export const ARQUIVO_COMPOSE = join("infra", "compose.yaml");
/** Por enquanto (fase 1), só o app de exemplo se instala pela tela. */
export const INSTALAVEIS: Record<string, string> = { exemplo: "app-exemplo" };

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
}

/** O estado do app a partir dos containers do projeto. */
export function estadoDosContainers(cs: ContainerDoApp[]): { estado: EstadoDoProcesso; porta: number | null; erro: string | null } {
  const c = cs.find((x) => x.servico === SERVICO_PRINCIPAL) ?? cs.find((x) => x.porta) ?? cs[0];
  if (!c) return { estado: "desligado", porta: null, erro: null };
  const porta = c.porta;
  switch (c.estado) {
    case "running":
      if (c.saude === "starting") return { estado: "ligando", porta, erro: null };
      if (c.saude === "unhealthy") return { estado: "erro", porta, erro: "O app está rodando mas não passou na verificação de saúde. Veja os logs." };
      return { estado: porta ? "ligado" : "erro", porta, erro: porta ? null : "O container não publicou a porta do app." };
    case "created":
      return { estado: "ligando", porta, erro: null };
    case "restarting":
      return { estado: "erro", porta, erro: "O app cai e o Docker religa sem parar. Veja os logs." };
    case "exited":
    case "dead":
      return c.codigoDeSaida && c.codigoDeSaida !== 0
        ? { estado: "erro", porta: null, erro: `O app parou com o código ${c.codigoDeSaida}. Veja os logs.` }
        : { estado: "desligado", porta: null, erro: null };
    default:
      return { estado: "desligado", porta: null, erro: null };
  }
}

/** A porta está livre em `127.0.0.1`? */
function portaLivre(porta: number): Promise<boolean> {
  return new Promise((ok) => {
    const s = createServer();
    s.once("error", () => ok(false));
    s.listen(porta, HOST, () => s.close(() => ok(true)));
  });
}

export function criarServicoAppsPlugin(ctx: Contexto, o: { docker?: Docker; agora?: () => number; intervaloDeVigiaMs?: number } = {}) {
  const docker = o.docker ?? criarDocker();
  const agora = o.agora ?? Date.now;
  const pastaDosApps = ctx.config.pastaDosApps;
  const prefixo = ctx.config.prefixoDosProjetos ?? "lifeos-";
  const [de, ate] = ctx.config.faixaDosContainers ?? [7800, 7899];
  const pastaDosModelos = ctx.config.pastaDosModelos ?? join(process.cwd(), "modelos");
  const intervalo = o.intervaloDeVigiaMs ?? 1500;

  const projetoDe = (slug: string) => `${prefixo}${slug}`;
  const urlDe = (slug: string) => `${origemDosArtefatos(ctx.config)}${PREFIXO_DOS_APPS}${slug}/`;
  const vistos = new Map<string, Visto>();
  /** Os apps subindo agora (o `compose up` com build, ou o reconstruir), e o último erro de subir de cada um. */
  const subindo = new Map<string, "subir" | "reconstruir">();
  const errosDeSubir = new Map<string, string>();
  const vigias = new Map<string, ReturnType<typeof setTimeout>>();
  let docker_: { s: SituacaoDoDocker; em: number } | null = null;
  let fechado = false;

  const avisar = (slug: string) => ctx.eventos.mudou({ recurso: "apps", id: slug, op: "mudou" });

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
    if (!existsSync(join(pasta, ARQUIVO_COMPOSE))) return { slug, motivos: [`falta o ${ARQUIVO_COMPOSE} (o /subir-app gera; dá para escrever à mão)`] };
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
        const e = estadoDosContainers(await docker.estado(projetoDe(slug)));
        v = { ...e, em: agora() };
      } catch (err) {
        v = { estado: "erro", porta: null, erro: `O Docker não respondeu sobre o app: ${(err as Error).message}`, em: agora() };
      }
    }
    // subindo: "ligando" até o container responder; reconstruindo: "ligando" até o Docker terminar (o antigo ainda responde)
    if (subindo.has(slug) && (v.estado !== "ligado" || subindo.get(slug) === "reconstruir")) v = { ...v, estado: "ligando", erro: null };
    else if (v.estado === "desligado" && errosDeSubir.has(slug)) v = { ...v, estado: "erro", erro: errosDeSubir.get(slug)! };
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
  });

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
    if ("motivos" in l) throw invalido(`O ${NOME_DO_CONTRATO} de ${slug} não vale: ${l.motivos.join("; ")}`);
    const s = await situacaoDoDocker();
    return { ...comoApi(l, await verEstado(slug, s)), docker: s };
  }

  async function exigir(slug: string): Promise<Lido> {
    const l = await lerApp(slug);
    if (!l) throw new ErroDaPonte(404, "nao_encontrado", `Nenhum app plugin ${slug} em ${pastaDosApps}.`);
    if ("motivos" in l) throw invalido(`O ${NOME_DO_CONTRATO} de ${slug} não vale: ${l.motivos.join("; ")}`);
    return l;
  }

  /** A porta do app: a que o container já publicou, ou a primeira livre da faixa (fora das dos outros apps). */
  async function escolherPorta(slug: string): Promise<number> {
    const v = await verEstado(slug);
    if (v.porta) return v.porta;
    const usadas = new Set([...vistos.entries()].filter(([s, x]) => s !== slug && x.porta).map(([, x]) => x.porta!));
    for (let p = de; p <= ate; p++) {
      if (usadas.has(p)) continue;
      if (await portaLivre(p)) return p;
    }
    throw new ErroDaPonte(503, "sem_porta", `Nenhuma porta livre na faixa ${de}-${ate} (LIFEOS_APPS_PORTAS_INTERNAS).`);
  }

  /** Confere o Docker e lança a mensagem com o que fazer quando ele não responde. */
  async function exigirDocker() {
    const s = await situacaoDoDocker(true);
    if (!s.ok) throw new ErroDaPonte(503, "sem_docker", `${s.mensagem} ${s.como}`);
  }

  /** Vigia o app até ele sair de "ligando" (ou 3 min), avisando a tela a cada mudança. */
  function vigiar(slug: string) {
    clearTimeout(vigias.get(slug));
    const fim = agora() + 180_000;
    let ultimo = vistos.get(slug)?.estado ?? null;
    const passo = async () => {
      if (fechado) return;
      const v = await verEstado(slug).catch(() => null);
      if (v && v.estado !== ultimo) {
        ultimo = v.estado;
        avisar(slug);
      }
      if (fechado || (v && v.estado !== "ligando" && !subindo.has(slug)) || agora() > fim) {
        vigias.delete(slug);
        return;
      }
      vigias.set(slug, setTimeout(passo, intervalo));
    };
    vigias.set(slug, setTimeout(passo, intervalo));
  }

  /**
   * Sobe o app em segundo plano (`subir`: `compose up -d --build`; `reconstruir`: a imagem do zero e o container
   * recriado), depois de preparar as pastas e migrar o banco. Devolve o app "ligando" e avisa a tela (SSE `muda` de
   * `apps`) a cada mudança de estado. `esperar`: espera o Docker terminar (testes, CLI).
   */
  async function subirEmSegundoPlano(l: Lido, modo: "subir" | "reconstruir", op: { esperar?: boolean }): Promise<AppPlugin> {
    const slug = l.slug;
    const porta = await escolherPorta(slug);
    let dados: ReturnType<typeof prepararDados>;
    try {
      dados = prepararDados({ pastaDeDados: ctx.config.pastaDeDados, slug, pastaDoApp: l.pasta, contrato: l.contrato });
    } catch (e) {
      const msg = `Não deu para preparar o banco do app: ${(e as Error).message}`;
      errosDeSubir.set(slug, msg);
      vistos.delete(slug);
      avisar(slug);
      throw new ErroDaPonte(500, "dados_do_app", msg);
    }
    // o kit @lifeos/ui vai para tela/vendor/lifeos-ui do app (kit-do-app.ts), quando a tela dele pede
    try {
      levarKitAoApp(l.pasta);
    } catch (e) {
      console.warn(`[apps] não deu para pôr o kit em ${slug}: ${(e as Error).message}`);
    }
    subindo.set(slug, modo);
    errosDeSubir.delete(slug);
    const env = { LIFEOS_PORTA: String(porta), LIFEOS_REDE: `${projetoDe(slug)}-rede`, LIFEOS_BASE: `${PREFIXO_DOS_APPS}${slug}/`, LIFEOS_APP: slug, ...dados.env };
    const arquivo = join(l.pasta, ARQUIVO_COMPOSE);
    const tarefa = (modo === "reconstruir" ? docker.reconstruir(projetoDe(slug), arquivo, env, l.pasta) : docker.subir(projetoDe(slug), arquivo, env, l.pasta))
      .catch((e: Error) => {
        errosDeSubir.set(slug, `Não deu para ${modo === "reconstruir" ? "reconstruir" : "subir"} o app: ${e.message}`);
      })
      .finally(() => {
        subindo.delete(slug);
        vistos.delete(slug);
        avisar(slug);
      });
    vistos.set(slug, { estado: "ligando", porta, erro: null, em: agora() });
    avisar(slug);
    vigiar(slug);
    if (op.esperar) await tarefa;
    return comoApi(l, op.esperar ? await verEstado(slug) : (vistos.get(slug) ?? (await verEstado(slug))));
  }

  /** Sobe o app (`compose up -d --build`); se já está subindo, só devolve o estado. */
  async function ligar(slug: string, op: { esperar?: boolean } = {}): Promise<AppPlugin> {
    const l = await exigir(slug);
    await exigirDocker();
    if (subindo.has(slug)) return comoApi(l, vistos.get(slug) ?? (await verEstado(slug)));
    return subirEmSegundoPlano(l, "subir", op);
  }

  /** Refaz a imagem do app do zero e recria o container, mantendo os dados (o banco e os arquivos). */
  async function reconstruir(slug: string, op: { esperar?: boolean } = {}): Promise<AppPlugin> {
    const l = await exigir(slug);
    await exigirDocker();
    if (subindo.has(slug)) throw new ErroDaPonte(409, "subindo", `${l.contrato.nome} já está subindo; espere ligar para reconstruir.`);
    return subirEmSegundoPlano(l, "reconstruir", op);
  }

  async function desligar(slug: string): Promise<AppPlugin> {
    const l = await exigir(slug);
    await exigirDocker();
    await docker.parar(projetoDe(slug));
    errosDeSubir.delete(slug);
    const v = await verEstado(slug);
    avisar(slug);
    return comoApi(l, v);
  }

  async function logs(slug: string, linhas = 200): Promise<{ linhas: string[] }> {
    await exigir(slug);
    await exigirDocker();
    return { linhas: await docker.logs(projetoDe(slug), linhas) };
  }

  /** Instala um modelo (nesta onda, só o `exemplo`): copia `modelos/<modelo>/` para a pasta de apps e sobe. */
  async function instalar(slug: string, op: { esperar?: boolean } = {}): Promise<AppPlugin> {
    const modelo = INSTALAVEIS[slug];
    if (!modelo) throw invalido(`Por enquanto só o app de exemplo se instala por aqui (slug "exemplo"), não "${slug}".`);
    const destino = join(pastaDosApps, slug);
    const jaTem = await stat(destino).then(
      () => true,
      () => false,
    );
    if (jaTem && !existsSync(join(destino, NOME_DO_CONTRATO))) throw new ErroDaPonte(409, "pasta_ocupada", `A pasta ${destino} já existe e não é um app plugin.`);
    await exigirDocker();
    if (!jaTem) {
      const origem = join(pastaDosModelos, modelo);
      if (!existsSync(join(origem, NOME_DO_CONTRATO))) throw new ErroDaPonte(500, "sem_modelo", `O modelo ${modelo} não está em ${pastaDosModelos}.`);
      await cp(origem, destino, { recursive: true, errorOnExist: true, force: false });
    }
    avisar(slug);
    return ligar(slug, op);
  }

  /** Para onde vai `/apps/<slug>/…` no portão: a porta publicada do container. */
  async function rota(slug: string): Promise<RotaDoPortao> {
    if (!SLUG_DO_APP.test(slug) || !existsSync(join(pastaDosApps, slug, NOME_DO_CONTRATO))) return { tipo: "nenhum" };
    let v = vistos.get(slug);
    // ligado: vale por 30 s (se cair nesse meio, o portão dá 502); o resto, por 2 s
    const validade = v?.estado === "ligado" ? 30_000 : 2000;
    if (!v || agora() - v.em > validade) v = await verEstado(slug).catch(() => undefined);
    if (!v) return { tipo: "nenhum" };
    let nome = slug;
    try {
      nome = (JSON.parse(await readFile(join(pastaDosApps, slug, NOME_DO_CONTRATO), "utf8")) as { nome?: string }).nome || slug;
    } catch {
      /* o nome fica o slug */
    }
    return { tipo: "container", nome, app: slug, porta: v.porta, estado: v.estado, base: `${PREFIXO_DOS_APPS}${slug}/`, naInternet: false, erro: v.erro };
  }

  const portao: FonteDoPortao = { rota: (slug) => rota(slug), hostDoTunel: () => null };

  function fechar() {
    fechado = true;
    for (const t of vigias.values()) clearTimeout(t);
    vigias.clear();
  }

  return { listar, obter, ligar, reconstruir, desligar, logs, instalar, portao, fechar, projetoDe, situacaoDoDocker };
}

export type ServicoAppsPlugin = ReturnType<typeof criarServicoAppsPlugin>;
