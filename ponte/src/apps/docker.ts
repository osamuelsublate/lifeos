import { spawn } from "node:child_process";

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

export type ExecutorDoDocker = (args: string[], o?: OpcoesDaChamada) => Promise<SaidaDoDocker>;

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
const COMO_INSTALAR = "Instale o Docker Desktop com a integração do WSL ligada (ou o Docker Engine no WSL) e recarregue esta tela.";
const COMO_LIGAR = "Abra o Docker Desktop (ou rode sudo service docker start no WSL), espere ele ficar pronto e recarregue esta tela.";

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

export function criarDocker(o: { executar?: ExecutorDoDocker } = {}) {
  const executar = o.executar ?? executorReal();

  /** O Docker existe e responde? Com a mensagem de como resolver quando não. */
  async function conferir(): Promise<SituacaoDoDocker> {
    const r = await executar(["version", "--format", "{{.Server.Version}}"], { prazoMs: 8000 });
    if (r.codigo === 0 && r.saida.trim()) return { ok: true, versao: r.saida.trim(), mensagem: null, como: null };
    if (r.codigo === 127 || /ENOENT|not found|command not found/i.test(r.erro)) return { ok: false, versao: null, mensagem: SEM_DOCKER, como: COMO_INSTALAR };
    return { ok: false, versao: null, mensagem: DOCKER_PARADO, como: COMO_LIGAR };
  }

  /** `compose up -d --build`: constrói e sobe o projeto. Lança com o resumo do erro. */
  async function subir(projeto: string, arquivoCompose: string, env: Record<string, string>, cwd?: string): Promise<void> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "-f", arquivoCompose, "up", "-d", "--build", "--remove-orphans"], { env, ...(cwd ? { cwd } : {}), prazoMs: 10 * 60_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
  }

  /**
   * Reconstrói a imagem do zero (`compose build --no-cache`) e recria os containers (`up -d --force-recreate`). As
   * pastas de dados do app ficam como estão: nada de `down -v`.
   */
  async function reconstruir(projeto: string, arquivoCompose: string, env: Record<string, string>, cwd?: string): Promise<void> {
    conferirProjeto(projeto);
    const o = { env, ...(cwd ? { cwd } : {}), prazoMs: 10 * 60_000 };
    const b = await executar(["compose", "-p", projeto, "-f", arquivoCompose, "build", "--no-cache"], o);
    if (b.codigo !== 0) throw new Error(resumoDoErro(b));
    const r = await executar(["compose", "-p", projeto, "-f", arquivoCompose, "up", "-d", "--force-recreate", "--remove-orphans"], o);
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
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

  /** Os containers do projeto (inclusive os parados); `[]` quando o projeto não existe. */
  async function estado(projeto: string): Promise<ContainerDoApp[]> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "ps", "--all", "--format", "json"], { prazoMs: 15_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
    return lerPs(r.saida);
  }

  /** As últimas linhas do log do projeto. */
  async function logs(projeto: string, linhas = 200): Promise<string[]> {
    conferirProjeto(projeto);
    const r = await executar(["compose", "-p", projeto, "logs", "--no-color", "--timestamps", "--tail", String(Math.max(1, Math.min(2000, linhas)))], { prazoMs: 15_000 });
    if (r.codigo !== 0) throw new Error(resumoDoErro(r));
    return r.saida.split("\n").filter((l) => l.trim() !== "");
  }

  return { conferir, subir, reconstruir, parar, apagar, estado, logs };
}

export type Docker = ReturnType<typeof criarDocker>;
