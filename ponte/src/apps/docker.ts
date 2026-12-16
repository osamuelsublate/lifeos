import { spawn } from "node:child_process";
import { semValores, soAEstrutura } from "./seguranca-infra.ts";

/**
 * O LifeOS fala com o Docker da máquina pelo `docker compose` (docs/reestruturacao/spec.md §4.1): cada app é o projeto
 * Compose `lifeos-<slug>`, com a rede `lifeos-<slug>-rede`. Nada de socket montado nem API HTTP do Docker: só o binário
 * (`LIFEOS_DOCKER`, ou o `docker` do PATH), com um executor que os testes trocam por um falso.
 */

export interface SaidaDoDocker {
  codigo: number;
  saida: string;
  erro: string;
}

export interface OpcoesDaChamada {
  /** Variáveis a mais para o compose (a porta, a rede, o prefixo). */
  env?: Record<string, string>;
  cwd?: string;
  /** Prazo da chamada (padrão 30 s; subir com build, 10 min). */
  prazoMs?: number;
}

/** Os `-f` do compose: o principal e, se houver, os complementos (o `compose.gpu.yaml`). */
const comArquivos = (a: string | string[]) => (Array.isArray(a) ? a : [a]).flatMap((f) => ["-f", f]);

export type ExecutorDoDocker = (args: string[], o?: OpcoesDaChamada) => Promise<SaidaDoDocker>;

/**
 * Um processo do docker que fica de pé e solta linhas (o `docker events`): `aoLinha` a cada linha, `aoFim` quando
 * sai. Devolve a função que o encerra. Os testes trocam por um falso.
 */
export type OuvinteDoDocker = (args: string[], aoLinha: (linha: string) => void, aoFim: (codigo: number) => void) => () => void;

/** Um evento de container de um projeto Compose (o `docker events`). */
export interface EventoDoDocker {
  projeto: string;
  servico: string;
  /** `start`, `die`, `kill`, `restart`, `health_status: healthy`… */
  acao: string;
}

/** A situação do Docker: `ok`, ou a mensagem com o que fazer. */
export interface SituacaoDoDocker {
  ok: boolean;
  versao: string | null;
  mensagem: string | null;
  como: string | null;
}

/** Um container de um projeto, como o `docker compose ps --format json` descreve. */
export interface ContainerDoApp {
  servico: string;
  estado: string;
  saude: string;
  codigoDeSaida: number | null;
  /** A porta publicada em `127.0.0.1` (a primeira), ou `null`. */
  porta: number | null;
}

export const SEM_DOCKER = "O Docker não está instalado (ou não está no PATH).";
export const DOCKER_PARADO = "O Docker não está respondendo.";
export const DOCKER_SEM_PERMISSAO = "O LifeOS não tem permissão para falar com o Docker.";
const COMO_INSTALAR = "Instale o Docker Desktop com a integração do WSL ligada (ou o Docker Engine no WSL) e recarregue esta tela.";
const COMO_LIGAR = "Abra o Docker Desktop (ou rode sudo service docker start no WSL), espere ele ficar pronto e recarregue esta tela.";
const COMO_PERMITIR = "Ponha seu usuário no grupo docker (sudo usermod -aG docker $USER), feche e abra o WSL de novo e recarregue esta tela.";

/** O executor de verdade: roda o binário sem shell, com prazo, e devolve a saída inteira. */
export function executorReal(binario = process.env.LIFEOS_DOCKER || "docker"): ExecutorDoDocker {
  return (args, o = {}) =>
    new Promise((ok) => {
      let saida = "";
      let erro = "";
      let acabou = false;
      const filho = spawn(binario, args, { cwd: o.cwd, env: { ...process.env, ...(o.env ?? {}) }, stdio: ["ignore", "pipe", "pipe"] });
      const prazo = setTimeout(() => {
        erro += `\n(passou do prazo de ${Math.round((o.prazoMs ?? 30_000) / 1000)} s)`;
        filho.kill("SIGKILL");
      }, o.prazoMs ?? 30_000);
      filho.stdout.on("data", (c: Buffer) => (saida += c.toString("utf8")));
      filho.stderr.on("data", (c: Buffer) => (erro += c.toString("utf8")));
      const fim = (codigo: number) => {
        if (acabou) return;
        acabou = true;
        clearTimeout(prazo);
        ok({ codigo, saida, erro });
      };
      filho.on("error", (e: NodeJS.ErrnoException) => {
        erro += e.code === "ENOENT" ? `ENOENT: ${binario}` : e.message;
        fim(127);
      });
      filho.on("close", (c) => fim(c ?? 1));
    });
}

/** O ouvinte de verdade: o binário sem shell, linha a linha, até alguém encerrar. */
export function ouvinteReal(binario = process.env.LIFEOS_DOCKER || "docker"): OuvinteDoDocker {
  return (args, aoLinha, aoFim) => {
    let resto = "";
    let acabou = false;
    const filho = spawn(binario, args, { stdio: ["ignore", "pipe", "ignore"] });
    filho.stdout.on("data", (c: Buffer) => {
      resto += c.toString("utf8");
      const linhas = resto.split("\n");
      resto = linhas.pop() ?? "";
      for (const l of linhas) if (l.trim()) aoLinha(l);
    });
    const fim = (codigo: number) => {
      if (acabou) return;
      acabou = true;
      aoFim(codigo);
    };
    filho.on("error", () => fim(127));
    filho.on("close", (c) => fim(c ?? 1));
    return () => {
      acabou = true;
      filho.kill("SIGTERM");
    };
  };
}

/** Uma linha do `docker events --format '{{json .}}'` de um container de projeto Compose, ou `null`. */
export function lerEvento(linha: string): EventoDoDocker | null {
  try {
    const x = JSON.parse(linha) as { Type?: string; Action?: string; status?: string; Actor?: { Attributes?: Record<string, string> } };
    const at = x.Actor?.Attributes ?? {};
    const projeto = at["com.docker.compose.project"];
    if ((x.Type && x.Type !== "container") || !projeto) return null;
    return { projeto, servico: at["com.docker.compose.service"] ?? "", acao: String(x.Action ?? x.status ?? "") };
  } catch {
    return null;
  }
}

/** As linhas do `ps --format json`: um array (versões antigas) ou um objeto por linha. */
export function lerPs(texto: string): ContainerDoApp[] {
  const t = texto.trim();
  if (!t) return [];
  let itens: unknown[] = [];
  if (t.startsWith("[")) {
    try {
      itens = JSON.parse(t) as unknown[];
    } catch {
      itens = [];
    }
  } else {
    for (const linha of t.split("\n")) {
      try {
        itens.push(JSON.parse(linha));
      } catch {
        /* linha que não é JSON (aviso do compose): ignora */
      }
    }
  }
  return itens
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => {
      const pubs = Array.isArray(x.Publishers) ? (x.Publishers as Array<Record<string, unknown>>) : [];
      const pub = pubs.find((p) => Number(p.PublishedPort) > 0 && (p.URL === "127.0.0.1" || p.URL === undefined || p.URL === ""));
      return {
        servico: String(x.Service ?? ""),
        estado: String(x.State ?? "").toLowerCase(),
        saude: String(x.Health ?? "").toLowerCase(),
        codigoDeSaida: typeof x.ExitCode === "number" ? x.ExitCode : null,
        porta: pub ? Number(pub.PublishedPort) : null,
      };
    });
}

/** Um nome de projeto Compose válido (o que o LifeOS monta: `lifeos-<slug>`). */
const PROJETO = /^lifeos-[a-z0-9]+(?:-[a-z0-9]+)*$/;
function conferirProjeto(projeto: string) {
  if (!PROJETO.test(projeto)) throw new Error(`Nome de projeto inválido: ${projeto}`);
}

/** O resumo de um erro do docker para a tela (as últimas linhas do stderr, sem o barulho do build). */
export function resumoDoErro(r: SaidaDoDocker): string {
  const linhas = (r.erro || r.saida)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return linhas.slice(-4).join(" · ").slice(0, 600) || `o docker saiu com o código ${r.codigo}`;
}

/** Quantas linhas da saída do docker o erro de subir guarda (o build inteiro costuma caber). */
export const LINHAS_DA_SAIDA = 400;

/**
 * O erro de uma chamada do docker com a saída inteira (stdout e stderr, as últimas `LINHAS_DA_SAIDA` linhas): a
 * mensagem é o resumo para a tela; `saida` é o que o Claude lê pelo `app_logs` (o erro do build, onda 4.3).
 */
export class ErroDoDocker extends Error {
  readonly saida: string[];
  constructor(r: SaidaDoDocker) {
    super(resumoDoErro(r));
    this.name = "ErroDoDocker";
    this.saida = linhasDaSaida(r);
  }
}

/** As últimas linhas da saída do docker (stdout e stderr juntos, sem as vazias). */
export function linhasDaSaida(r: SaidaDoDocker, max = LINHAS_DA_SAIDA): string[] {
  return `${r.saida}\n${r.erro}`
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim())
    .slice(-max);
}

/** Um nome de serviço do compose (para os logs de um serviço só). */
export const SERVICO = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/;

export function criarDocker(o: { executar?: ExecutorDoDocker; ouvir?: OuvinteDoDocker } = {}) {
  const executar = o.executar ?? executorReal();
  const ouvir = o.ouvir ?? ouvinteReal();

  /** O Docker existe e responde? Com a mensagem de como resolver quando não. */
  async function conferir(): Promise<SituacaoDoDocker> {
    const r = await executar(["version", "--format", "{{.Server.Version}}"], { prazoMs: 8000 });
    if (r.codigo === 0 && r.saida.trim()) return { ok: true, versao: r.saida.trim(), mensagem: null, como: null };
    if (r.codigo === 127 || /ENOENT|not found|command not found/i.test(r.erro)) return { ok: false, versao: null, mensagem: SEM_DOCKER, como: COMO_INSTALAR };
    if (/permission denied/i.test(r.erro)) return { ok: false, versao: null, mensagem: DOCKER_SEM_PERMISSAO, como: COMO_PERMITIR };
    return { ok: false, versao: null, mensagem: DOCKER_PARADO, como: COMO_LIGAR };
  }

  let gpu: Promise<boolean> | null = null;
  /** O Docker da máquina tem o runtime da NVIDIA (a placa de vídeo para os containers)? Pergunta uma vez só. */
  function temGpu(): Promise<boolean> {
    gpu ??= executar(["info", "--format", "{{json .Runtimes}}"], { prazoMs: 8000 }).then((r) => r.codigo === 0 && /"nvidia"/.test(r.saida), () => false);
    return gpu;
  }

  /** `compose up -d --build`: constrói e sobe o projeto. Lança com o resumo do erro. */
  async function subir(projeto: string, arquivoCompose: string | string[], env: Record<string, string>, cwd?: string): Promise<void> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, ...comArquivos(arquivoCompose), "up", "-d", "--build", "--remove-orphans"], { env, ...(cwd ? { cwd } : {}), prazoMs: 10 * 60_000 });
    if (r.codigo !== 0) throw new ErroDoDocker(r);
  }

  /**
   * `compose config` para a conferência de segurança de um compose escrito à mão (`seguranca-infra.ts`): o modelo já
   * resolvido (as variáveis, os caminhos, os `include`, todos os perfis), sem abrir os `env_file`, e sem o
   * `environment` nem os `args` do build (que podem ter chaves: a saída nunca vai para log nem para a tela). Precisa só
   * do binário, não do Docker ligado. Lança com o erro do compose, sem os valores de `env`.
   */
  async function configuracao(projeto: string, arquivoCompose: string, env: Record<string, string>, cwd?: string): Promise<Record<string, unknown>> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "-f", arquivoCompose, "--profile", "*", "config", "--format", "json", "--no-env-resolution"], { env, ...(cwd ? { cwd } : {}), prazoMs: 30_000 });
    if (r.codigo !== 0) throw new Error(semValores(resumoDoErro({ ...r, saida: "" }), env));
    try {
      return soAEstrutura(JSON.parse(r.saida));
    } catch {
      throw new Error("o docker compose config não devolveu a configuração (JSON)");
    }
  }

  /**
   * Reconstrói a imagem do zero (`compose build --no-cache`) e recria os containers (`up -d --force-recreate`). As
   * pastas de dados do app ficam como estão: nada de `down -v`.
   */
  async function reconstruir(projeto: string, arquivoCompose: string | string[], env: Record<string, string>, cwd?: string): Promise<void> {
    conferirProjeto(projeto);
    const o = { env, ...(cwd ? { cwd } : {}), prazoMs: 10 * 60_000 };
    const b = await executar(["compose", "-p", projeto, ...comArquivos(arquivoCompose), "build", "--no-cache"], o);
    if (b.codigo !== 0) throw new ErroDoDocker(b);
    const r = await executar(["compose", "-p", projeto, ...comArquivos(arquivoCompose), "up", "-d", "--force-recreate", "--remove-orphans"], o);
    if (r.codigo !== 0) throw new ErroDoDocker(r);
  }

  /** `compose stop`: para os containers (ficam lá, desligados). */
  async function parar(projeto: string): Promise<void> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "stop"], { prazoMs: 60_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
  }

  /** `compose down`: tira os containers e a rede; com `imagens`, as imagens construídas; com `volumes`, os volumes. */
  async function apagar(projeto: string, op: { imagens?: boolean; volumes?: boolean } = {}): Promise<void> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "down", ...(op.imagens ? ["--rmi", "local"] : []), ...(op.volumes ? ["-v"] : [])], { prazoMs: 120_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
  }

  /** `compose restart`: para e liga de novo os containers que existem (sem refazer a imagem nem trocar a porta). */
  async function reiniciar(projeto: string): Promise<void> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "restart"], { prazoMs: 120_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
  }

  /**
   * `compose start <servico>`: liga de novo o container parado de um serviço só (o worker que caiu fora do LifeOS), sem
   * mexer nos outros nem refazer a imagem.
   */
  async function ligarServico(projeto: string, servico: string): Promise<void> {
    conferirProjeto(projeto);
    if (!SERVICO.test(servico)) throw new Error(`Nome de serviço inválido: ${servico}`);
    const r = await executar(["compose", "-p", projeto, "start", servico], { prazoMs: 60_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
  }

  /** Os containers do projeto (inclusive os parados); `[]` quando o projeto não existe. */
  async function estado(projeto: string): Promise<ContainerDoApp[]> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "ps", "--all", "--format", "json"], { prazoMs: 15_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
    return lerPs(r.saida);
  }

  /** As últimas linhas do log do projeto (de todos os serviços, ou só de `servico`). */
  async function logs(projeto: string, linhas = 200, servico?: string): Promise<string[]> {
    conferirProjeto(projeto);
    if (servico !== undefined && !SERVICO.test(servico)) throw new Error(`Nome de serviço inválido: ${servico}`);
    const args = ["compose", "-p", projeto, "logs", "--no-color", "--timestamps", "--tail", String(Math.max(1, Math.min(2000, linhas))), ...(servico ? [servico] : [])];
    const r = await executar(args, { prazoMs: 15_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
    return r.saida.split("\n").filter((l) => l.trim() !== "");
  }

  /**
   * Ouve os eventos dos containers dos projetos Compose cujo nome começa com `prefixo` (`docker events`, filtrado pelo
   * rótulo do compose). `aoFim` avisa quando o processo sai (o Docker parou): quem ouve decide quando tentar de novo.
   */
  function eventos(prefixo: string, aoEvento: (e: EventoDoDocker) => void, aoFim: (codigo: number) => void = () => {}): () => void {
    const args = ["events", "--filter", "type=container", "--filter", "label=com.docker.compose.project", "--format", "{{json .}}"];
    return ouvir(
      args,
      (linha) => {
        const e = lerEvento(linha);
        if (e && e.projeto.startsWith(prefixo) && PROJETO.test(e.projeto)) aoEvento(e);
      },
      aoFim,
    );
  }

  return { conferir, temGpu, subir, configuracao, reconstruir, parar, reiniciar, ligarServico, apagar, estado, logs, eventos };
}

export type Docker = ReturnType<typeof criarDocker>;
