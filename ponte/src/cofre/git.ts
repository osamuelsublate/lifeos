import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CommitResumo, ServicoGit } from "../contrato/servicos.ts";
import type { Execucao } from "../contrato/execucao.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";
import { PASTA_LIXEIRA } from "./caminhos.ts";

/**
 * O git do cofre (prompt §4.3). Usa o `git` do sistema por `execFile`/`spawn` com argumentos em lista, nunca shell.
 *
 * - Um commit por execução: assunto `"<skill ou pedido> · execução #<id>"` e trailer `LifeOS-Execucao: <id>`.
 * - As gravações do usuário são agrupadas: um commit depois de `esperaMs` (30 s) de silêncio, assunto `"você: …"`.
 * - Nunca `push`. O autor vem de `-c user.name/-c user.email` (não depende da configuração global).
 * - Tudo passa por uma fila: duas operações git nunca rodam juntas no mesmo cofre.
 */

export const TRAILER = "LifeOS-Execucao";
const AUTOR = ["-c", "user.name=LifeOS", "-c", "user.email=lifeos@127.0.0.1"];
const BASE = [...AUTOR, "-c", "commit.gpgsign=false", "-c", "core.quotepath=false", "-c", "core.autocrlf=false"];
const LIMITE_DO_DIFF = 2 * 1024 * 1024;

export interface OpcoesDoGit {
  /** A raiz atual do cofre (função, porque a instalação pode trocar a pasta com a ponte no ar). */
  raiz: () => string;
  /** Silêncio antes do commit agrupado do usuário. Padrão 30 s; `LIFEOS_GIT_ESPERA_MS` muda (testes). */
  esperaMs?: number;
  /** Avisado a cada commit feito (o SSE do histórico). */
  aoCommitar?: (c: CommitResumo) => void;
  /** Avisado quando um commit falha (o log da ponte). */
  aoFalhar?: (e: unknown) => void;
}

interface Saida {
  stdout: string;
  stderr: string;
  codigo: number;
}

/** Roda o git e devolve a saída, sem lançar por código de saída (quem chama decide). */
export function rodarGit(cwd: string, args: string[], opcoes: { entrada?: string; env?: Record<string, string> } = {}): Promise<Saida> {
  return new Promise((resolve, reject) => {
    const filho = spawn("git", [...BASE, ...args], {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", GIT_OPTIONAL_LOCKS: "0", ...opcoes.env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    filho.stdout.on("data", (b: Buffer) => out.push(b));
    filho.stderr.on("data", (b: Buffer) => err.push(b));
    filho.on("error", reject);
    // um git que não lê a entrada (ou sai cedo) fecha o stdin: EPIPE aqui não é erro, o código de saída diz o que houve
    filho.stdin.on("error", () => {});
    filho.on("close", (codigo) =>
      resolve({ stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), codigo: codigo ?? 1 }),
    );
    filho.stdin.end(opcoes.entrada ?? "");
  });
}

async function git(cwd: string, args: string[], opcoes: { entrada?: string; env?: Record<string, string> } = {}): Promise<string> {
  const r = await rodarGit(cwd, args, opcoes);
  if (r.codigo !== 0) throw new Error(`git ${args[0]}: ${r.stderr.trim() || r.stdout.trim()}`);
  return r.stdout;
}

/** `git --version`, ou null se o git não está instalado. */
export function versaoDoGit(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("git", ["--version"], { timeout: 5000 }, (e, out) => resolve(e ? null : String(out).trim()));
  });
}

/** `git init` se a pasta ainda não é um repositório, e a lixeira fora do git. Diz se criou o repositório e se mexeu no `.gitignore`. */
export async function garantirRepositorio(raiz: string): Promise<{ criou: boolean; gitignore: boolean }> {
  let criou = false;
  if (!existsSync(join(raiz, ".git"))) {
    await git(raiz, ["init", "-q", "-b", "main"]);
    criou = true;
  }
  const arq = join(raiz, ".gitignore");
  const atual = existsSync(arq) ? readFileSync(arq, "utf8") : "";
  const linhas = atual.split(/\r?\n/);
  const faltam = [`${PASTA_LIXEIRA}/`, ".*.lifeos-tmp-*"].filter((l) => !linhas.includes(l));
  if (faltam.length) {
    const prefixo = atual && !atual.endsWith("\n") ? "\n" : "";
    const cabecalho = atual ? "" : "# o LifeOS: a lixeira e os temporários ficam fora do histórico\n";
    writeFileSync(arq, atual + prefixo + cabecalho + faltam.join("\n") + "\n");
  }
  return { criou, gitignore: faltam.length > 0 };
}

const SEP_REG = "\x1e";
const SEP_CAMPO = "\x1f";
const FORMATO = `${SEP_REG}%H${SEP_CAMPO}%s${SEP_CAMPO}%an${SEP_CAMPO}%aI${SEP_CAMPO}%(trailers:key=${TRAILER},valueonly,separator=%x2c)${SEP_CAMPO}`;

function lerRegistros(saida: string): CommitResumo[] {
  return saida
    .split(SEP_REG)
    .filter((r) => r.trim())
    .map((r) => {
      const [hash = "", assunto = "", nome = "", quando = "", trailer = "", resto = ""] = r.split(SEP_CAMPO);
      // o trailer pode vir de um commit de fora (pull, Obsidian Git): só um id simples vale
      const bruto = trailer.trim().split(",")[0]?.trim() || "";
      const execucao = /^[A-Za-z0-9_-]{1,64}$/.test(bruto) ? bruto : null;
      const autor = execucao ? "Claude" : assunto.startsWith("você:") ? "você" : nome;
      const arquivos = resto
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      return { hash, assunto, autor, quando, execucao, arquivos };
    });
}

/** O assunto do commit de uma execução: a skill (`/planejar-semana`) ou, no pedido avulso, o próprio pedido. */
export function assuntoDaExecucao(ex: Pick<Execucao, "id" | "titulo" | "fluxo"> & Partial<Pick<Execucao, "estado">>): string {
  const fluxo = (ex.fluxo ?? "").trim();
  const base = !fluxo || fluxo === "pedido avulso" ? (ex.titulo ?? "").trim() || "pedido avulso" : fluxo;
  const curto = base.replace(/\s+/g, " ").slice(0, 72);
  return `${curto} · execução #${ex.id}${ex.estado === "cancelado" ? " (cancelada)" : ""}`;
}

export class GitDoCofre implements ServicoGit {
  private fila: Promise<unknown> = Promise.resolve();
  private pendentes = new Set<string>();
  /** O lote que o `descarregar` tirou de `pendentes` e ainda não commitou: o commit da execução também deixa de fora. */
  private emVoo = new Set<string>();
  private resumos: string[] = [];
  private timer: NodeJS.Timeout | null = null;
  private readonly esperaMs: number;
  private fechado = false;

  constructor(private readonly op: OpcoesDoGit) {
    const doAmbiente = Number(process.env.LIFEOS_GIT_ESPERA_MS);
    this.esperaMs = op.esperaMs ?? (Number.isFinite(doAmbiente) && doAmbiente >= 0 ? doAmbiente : 30_000);
  }

  private get raiz() {
    return this.op.raiz();
  }

  /** Enfileira uma operação git (uma de cada vez). */
  private enfileirar<T>(f: () => Promise<T>): Promise<T> {
    const p = this.fila.then(f, f);
    this.fila = p.catch(() => undefined);
    return p;
  }

  async commitDaExecucao(ex: Pick<Execucao, "id" | "titulo" | "fluxo"> & Partial<Pick<Execucao, "estado">>): Promise<string | null> {
    return this.enfileirar(async () => {
      if (!existsSync(this.raiz)) return null;
      await garantirRepositorio(this.raiz);
      // tudo o que mudou, menos o que o usuário mexeu pelo app e ainda não foi commitado (esse vai como "você")
      const doUsuario = new Set([...this.pendentes, ...this.emVoo]);
      const specs = [".", `:(exclude)${PASTA_LIXEIRA}`, ...[...doUsuario].map((p) => `:(exclude,literal)${p}`)];
      // `.lixeira` também está no .gitignore: com o `exclude` explícito, o git avisa "ignored" e sai com 1, mesmo
      // tendo preparado o resto — esse aviso não é erro
      const add = await rodarGit(this.raiz, ["add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"], { entrada: specs.join("\0") });
      if (add.codigo !== 0 && !/ignored by one of your \.gitignore/.test(add.stderr)) throw new Error(`git add: ${add.stderr.trim()}`);
      const nada = await rodarGit(this.raiz, ["diff", "--cached", "--quiet"]);
      if (nada.codigo === 0) return null;
      await git(this.raiz, ["commit", "-q", "--no-verify", "-m", assuntoDaExecucao(ex), "-m", `${TRAILER}: ${ex.id}`]);
      return this.depoisDoCommit();
    });
  }

  marcarMudancaDoUsuario(caminho: string, resumo: string): void {
    if (this.fechado) return;
    this.pendentes.add(caminho);
    if (resumo && !this.resumos.includes(resumo)) this.resumos.push(resumo);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.descarregar().catch((e) => this.op.aoFalhar?.(e));
    }, this.esperaMs);
    this.timer.unref?.();
  }

  /** Faz agora o commit agrupado do que o usuário mudou (mover, ao fechar, testes). Devolve o hash ou null. */
  descarregar(): Promise<string | null> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const lote = new Set(this.pendentes);
    const doLote = [...lote];
    const resumos = this.resumos;
    this.pendentes.clear();
    this.resumos = [];
    if (!lote.size) return this.enfileirar(async () => null);
    for (const c of doLote) this.emVoo.add(c);
    const devolver = () => {
      // o git falhou: o lote volta para os pendentes (vai no próximo commit agrupado), com os resumos na frente
      for (const c of doLote) this.pendentes.add(c);
      this.resumos = [...resumos, ...this.resumos.filter((r) => !resumos.includes(r))];
    };
    const soltar = () => {
      for (const c of doLote) this.emVoo.delete(c);
    };
    return this.enfileirar(() => this.commitDoLote(lote, resumos)).then(
      (hash) => {
        soltar();
        return hash;
      },
      (e: unknown) => {
        devolver();
        soltar();
        throw e;
      },
    );
  }

  /** O commit agrupado de um lote (dentro da fila). */
  private async commitDoLote(lote: Set<string>, resumos: string[]): Promise<string | null> {
    if (!existsSync(this.raiz)) return null;
    const repo = await garantirRepositorio(this.raiz);
    if (repo.gitignore) lote.add(".gitignore");
    const caminhos = [...lote.keys()].filter((c) => c && !c.startsWith(`${PASTA_LIXEIRA}/`) && c !== PASTA_LIXEIRA);
    if (!caminhos.length) return null;
    // só o que existe no disco ou o git já conhece (um arquivo criado e apagado no mesmo lote não conta)
    const conhecidos = (await git(this.raiz, ["ls-files", "-z"])).split("\0").filter(Boolean);
    const cobre = (c: string, k: string) => k === c || k.startsWith(c + "/");
    const validos = caminhos.filter(
      (c) => existsSync(join(this.raiz, c)) || conhecidos.some((k) => cobre(c, k)),
    );
    if (!validos.length) return null;
    const literal = { GIT_LITERAL_PATHSPECS: "1" };
    const add = await rodarGit(this.raiz, ["add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"], {
      entrada: validos.join("\0"),
      env: literal,
    });
    if (add.codigo !== 0 && !/ignored by one of your \.gitignore/.test(add.stderr)) throw new Error(`git add: ${add.stderr.trim()}`);
    const mudados = (await git(this.raiz, ["diff", "--cached", "--name-only", "--no-renames", "-z"]))
      .split("\0")
      .filter((k) => k && validos.some((c) => cobre(c, k)));
    if (!mudados.length) return null;
    const primeiro = resumos[0] ?? "mudanças no cofre";
    const assunto = `você: ${primeiro}${resumos.length > 1 ? ` (e mais ${resumos.length - 1})` : ""}`;
    const args = ["commit", "-q", "--no-verify", "-m", assunto];
    if (resumos.length > 1) args.push("-m", resumos.map((r) => `- ${r}`).join("\n"));
    args.push("--only", "--pathspec-from-file=-", "--pathspec-file-nul");
    await git(this.raiz, args, { entrada: mudados.join("\0"), env: literal });
    return this.depoisDoCommit();
  }

  private async depoisDoCommit(): Promise<string> {
    const [c] = lerRegistros(await git(this.raiz, ["log", "-1", `--format=${FORMATO}`, "--name-only"]));
    if (!c) throw new Error("git: commit sem registro");
    this.op.aoCommitar?.(c);
    return c.hash;
  }

  /** Quantas mudanças do usuário esperam o commit agrupado. */
  get pendentesDoUsuario(): number {
    return this.pendentes.size;
  }

  async log(caminho?: string, limite = 50): Promise<CommitResumo[]> {
    return this.enfileirar(async () => {
      if (!existsSync(join(this.raiz, ".git"))) return [];
      const n = Math.max(1, Math.min(1000, Math.floor(limite)));
      const args = ["log", `-n${n}`, `--format=${FORMATO}`, "--name-only"];
      if (caminho) args.push("--", caminho);
      const r = await rodarGit(this.raiz, args, caminho ? { env: { GIT_LITERAL_PATHSPECS: "1" } } : {});
      if (r.codigo !== 0) {
        if (/does not have any commits|bad default revision|unknown revision/.test(r.stderr)) return [];
        throw new Error(`git log: ${r.stderr.trim()}`);
      }
      return lerRegistros(r.stdout);
    });
  }

  async mostrar(commit: string): Promise<{ commit: CommitResumo; diff: string }> {
    if (!/^[0-9a-f]{4,64}$/i.test(commit)) throw new ErroDaPonte(400, "invalido", "Código de commit inválido.");
    return this.enfileirar(async () => {
      if (!existsSync(join(this.raiz, ".git"))) throw new ErroDaPonte(404, "nao_encontrado", "O cofre ainda não tem histórico.");
      const cab = await rodarGit(this.raiz, ["show", "-s", `--format=${FORMATO}`, "--end-of-options", commit]);
      if (cab.codigo !== 0) throw new ErroDaPonte(404, "nao_encontrado", "Essa alteração não existe no histórico.");
      const arquivos = await git(this.raiz, ["show", "--format=", "--name-only", "--end-of-options", commit]);
      const [c] = lerRegistros(cab.stdout + arquivos);
      if (!c) throw new ErroDaPonte(404, "nao_encontrado", "Essa alteração não existe no histórico.");
      let diff = await git(this.raiz, ["show", "--format=", "--patch", "--no-color", "--no-ext-diff", "--end-of-options", commit]);
      if (diff.length > LIMITE_DO_DIFF) diff = diff.slice(0, LIMITE_DO_DIFF) + "\n… (diff cortado: grande demais para mostrar)\n";
      return { commit: c, diff };
    });
  }

  /** Ao fechar a ponte: faz o commit do que ficou pendente e para o relógio. */
  async fechar(): Promise<void> {
    if (this.fechado) return;
    try {
      await this.descarregar();
    } catch (e) {
      this.op.aoFalhar?.(e);
    }
    this.fechado = true;
  }
}
