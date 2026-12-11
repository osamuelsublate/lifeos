import { execFile, spawn, type ChildProcess } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { HOST } from "../nucleo/config.ts";

/**
 * O túnel de um app de projeto pelo ngrok (docs/apps-projeto.md, "O túnel"): um processo do app recebe pedidos da
 * internet (a automação da pessoa).
 *
 * - Instalado = `ngrok` no PATH, ou `LIFEOS_NGROK` (o caminho do binário; nos testes, um ngrok de mentira).
 * - Autenticado = `ngrok config check` passa e o arquivo de configuração tem `authtoken` (ou há `NGROK_AUTHTOKEN` no
 *   ambiente). A pessoa instala e autentica; o LifeOS nunca pede nem guarda o token.
 * - Ligar: `ngrok http 127.0.0.1:<porta> --log stdout --log-format json` (com `--url https://<dominio>` se houver), e a
 *   URL pública sai do log (`"url":"https://…"`). Erro do ngrok → `erro`, com a mensagem dele. Desligar = matar o
 *   processo (o grupo). Nunca liga sozinho: só pela tela ou pela ferramenta.
 */

export type EstadoDoTunel = "desligado" | "ligando" | "ligado" | "erro";

export interface SituacaoDoTunel {
  estado: EstadoDoTunel;
  url: string | null;
  erro: string | null;
}

export interface SituacaoDoNgrok {
  instalado: boolean;
  autenticado: boolean;
}

export interface OpcoesDoTunel {
  /** O ambiente (para `LIFEOS_NGROK`, `PATH`, `NGROK_AUTHTOKEN`); padrão: o da ponte. */
  env?: NodeJS.ProcessEnv;
  /** Quanto esperar a URL pública (padrão 30 s). */
  prazoMs?: number;
  /** Por quanto tempo a detecção (instalado, autenticado) vale (padrão 30 s). */
  cacheMs?: number;
  aoMudar?: (slug: string) => void;
}

interface Tunel extends SituacaoDoTunel {
  filho: ChildProcess | null;
  saida: Promise<void> | null;
  porta: number;
  dominio?: string;
  geracao: number;
}

export const COMO_INSTALAR =
  "O ngrok não está instalado. Instale (https://ngrok.com/download; no Linux: snap install ngrok, ou baixe o binário), crie uma conta grátis e rode: ngrok config add-authtoken <seu token>. O LifeOS nunca pede nem guarda o token.";
export const COMO_AUTENTICAR = "O ngrok está instalado, mas falta autenticar: pegue o token em https://dashboard.ngrok.com/get-started/your-authtoken e rode: ngrok config add-authtoken <seu token>.";

/** O binário do ngrok: `LIFEOS_NGROK`, ou o `ngrok` do PATH. `null` = não está instalado. */
export function binarioDoNgrok(env: NodeJS.ProcessEnv = process.env): string | null {
  const executavel = (p: string) => {
    try {
      accessSync(p, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  };
  if (env.LIFEOS_NGROK) {
    const p = resolve(env.LIFEOS_NGROK);
    return executavel(p) ? p : null;
  }
  for (const pasta of (env.PATH ?? "").split(delimiter)) {
    if (!pasta || !isAbsolute(pasta)) continue;
    const p = join(pasta, "ngrok");
    if (executavel(p)) return p;
  }
  return null;
}

/** Os arquivos de configuração do ngrok onde ele costuma guardar o `authtoken`. */
function configsPadrao(env: NodeJS.ProcessEnv): string[] {
  const home = env.HOME || homedir();
  return [
    ...(env.XDG_CONFIG_HOME ? [join(env.XDG_CONFIG_HOME, "ngrok", "ngrok.yml")] : []),
    join(home, ".config", "ngrok", "ngrok.yml"),
    join(home, "Library", "Application Support", "ngrok", "ngrok.yml"),
    join(home, ".ngrok2", "ngrok.yml"),
  ];
}

const temAuthtoken = (arq: string) => {
  try {
    return /^\s*(?:agent:\s*\n\s+)?authtoken\s*:\s*["']?[A-Za-z0-9_-]{8,}/m.test(readFileSync(arq, "utf8"));
  } catch {
    return false;
  }
};

/** Uma linha do log JSON do ngrok: a URL pública, um erro, ou nada. */
export function lerLinhaDoNgrok(linha: string): { url?: string; erro?: string } {
  const t = linha.trim();
  if (!t) return {};
  let o: Record<string, unknown>;
  try {
    const v = JSON.parse(t) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    o = v as Record<string, unknown>;
  } catch {
    // fora do JSON (o ngrok às vezes escreve o erro puro): "ERROR:  ..." / "ERR_NGROK_..."
    return /\b(ERROR|ERR_NGROK_\d+)\b/.test(t) ? { erro: t.replace(/^ERROR:\s*/, "") } : {};
  }
  if (typeof o.url === "string" && /^https:\/\//.test(o.url)) return { url: o.url };
  const nivel = String(o.lvl ?? o.level ?? "").toLowerCase();
  if (nivel === "eror" || nivel === "error" || nivel === "crit") {
    const msg = typeof o.err === "string" && o.err ? o.err : typeof o.msg === "string" ? o.msg : t;
    return { erro: msg };
  }
  return {};
}

export class GerenteDeTuneis {
  private tuneis = new Map<string, Tunel>();
  private cache: { em: number; valor: SituacaoDoNgrok } | null = null;
  private detectando: Promise<SituacaoDoNgrok> | null = null;
  private readonly env: NodeJS.ProcessEnv;

  constructor(private readonly o: OpcoesDoTunel = {}) {
    this.env = o.env ?? process.env;
  }

  /** Instalado e autenticado? (guardado por `cacheMs`) */
  async ngrok(forcar = false): Promise<SituacaoDoNgrok> {
    if (!forcar && this.cache && Date.now() - this.cache.em < (this.o.cacheMs ?? 30_000)) return this.cache.valor;
    this.detectando ??= this.detectar().finally(() => (this.detectando = null));
    const valor = await this.detectando;
    this.cache = { em: Date.now(), valor };
    return valor;
  }

  /** O último resultado da detecção, sem esperar (antes da primeira: nada instalado). */
  ngrokGuardado(): SituacaoDoNgrok {
    return this.cache?.valor ?? { instalado: false, autenticado: false };
  }

  private async detectar(): Promise<SituacaoDoNgrok> {
    const bin = binarioDoNgrok(this.env);
    if (!bin) return { instalado: false, autenticado: false };
    const saida = await new Promise<{ ok: boolean; texto: string }>((ok) => {
      execFile(bin, ["config", "check"], { env: this.env, timeout: 5000 }, (e, stdout, stderr) => ok({ ok: !e, texto: `${stdout ?? ""}\n${stderr ?? ""}` }));
    });
    if (!saida.ok) return { instalado: true, autenticado: false };
    if (this.env.NGROK_AUTHTOKEN?.trim()) return { instalado: true, autenticado: true };
    // "Valid configuration file at /home/x/.config/ngrok/ngrok.yml"
    const citado = /(?:file at|arquivo em)\s+(\S+\.ya?ml)/i.exec(saida.texto)?.[1];
    const arquivos = [...(citado ? [citado] : []), ...configsPadrao(this.env)];
    return { instalado: true, autenticado: arquivos.some((a) => existsSync(a) && temAuthtoken(a)) };
  }

  estado(slug: string): SituacaoDoTunel {
    const t = this.tuneis.get(slug);
    return t ? { estado: t.estado, url: t.url, erro: t.erro } : { estado: "desligado", url: null, erro: null };
  }

  private mudou(slug: string) {
    this.o.aoMudar?.(slug);
  }

  /**
   * Liga o túnel do app para a porta e espera a URL pública (ou o erro, ou o prazo). Já ligado na mesma porta e domínio:
   * devolve o que está.
   */
  async ligar(slug: string, porta: number, dominio?: string): Promise<SituacaoDoTunel> {
    const atual = this.tuneis.get(slug);
    if (atual?.filho && atual.porta === porta && atual.dominio === dominio && (atual.estado === "ligado" || atual.estado === "ligando")) {
      if (atual.estado === "ligando") await this.esperar(atual);
      return this.estado(slug);
    }
    if (atual?.filho) await this.desligar(slug);
    const t: Tunel = { estado: "ligando", url: null, erro: null, filho: null, saida: null, porta, ...(dominio ? { dominio } : {}), geracao: (atual?.geracao ?? 0) + 1 };
    this.tuneis.set(slug, t);
    const falhar = (erro: string) => {
      t.estado = "erro";
      t.erro = erro;
      t.url = null;
      this.mudou(slug);
      return this.estado(slug);
    };
    const situacao = await this.ngrok(true);
    if (!situacao.instalado) return falhar(COMO_INSTALAR);
    if (!situacao.autenticado) return falhar(COMO_AUTENTICAR);
    const bin = binarioDoNgrok(this.env)!;
    const args = ["http", `${HOST}:${porta}`, "--log", "stdout", "--log-format", "json", ...(dominio ? ["--url", `https://${dominio}`] : [])];
    this.mudou(slug);
    let filho: ChildProcess;
    try {
      filho = spawn(bin, args, { env: this.env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return falhar(`O ngrok não abriu: ${e instanceof Error ? e.message : String(e)}.`);
    }
    t.filho = filho;
    const geracao = t.geracao;
    let ultimoErro: string | null = null;
    let resto = "";
    let saiu: () => void = () => {};
    t.saida = new Promise<void>((r) => (saiu = r));
    const ler = (pedaco: Buffer) => {
      const partes = (resto + pedaco.toString()).split("\n");
      resto = partes.pop() ?? "";
      for (const p of partes) {
        const l = lerLinhaDoNgrok(p);
        if (l.erro) ultimoErro = l.erro;
        if (l.url && t.geracao === geracao && t.estado === "ligando") {
          t.estado = "ligado";
          t.url = l.url;
          t.erro = null;
          this.mudou(slug);
        }
      }
    };
    filho.stdout?.on("data", ler);
    filho.stderr?.on("data", ler);
    filho.once("error", (e) => {
      ultimoErro = e.message;
    });
    filho.once("exit", (codigo) => {
      saiu();
      if (resto) ler(Buffer.from("\n"));
      if (t.geracao !== geracao || this.tuneis.get(slug) !== t) return;
      t.filho = null;
      if (t.estado === "desligado") return;
      const antes = t.estado;
      t.estado = "erro";
      t.url = null;
      t.erro = antes === "ligado" ? `O túnel caiu${ultimoErro ? `: ${ultimoErro}` : ` (o ngrok saiu com o código ${codigo ?? "?"})`}.` : (ultimoErro ?? `O ngrok saiu com o código ${codigo ?? "?"} sem abrir o túnel.`);
      this.mudou(slug);
    });
    await this.esperar(t);
    if (t.estado === "ligando") {
      await this.matar(t);
      t.estado = "erro";
      t.erro = `O ngrok não abriu o túnel em ${Math.round((this.o.prazoMs ?? 30_000) / 1000)} s${ultimoErro ? `: ${ultimoErro}` : "."}`;
      this.mudou(slug);
    }
    return this.estado(slug);
  }

  private async esperar(t: Tunel) {
    const fim = Date.now() + (this.o.prazoMs ?? 30_000);
    while (t.estado === "ligando" && Date.now() < fim) await new Promise((r) => setTimeout(r, 50));
  }

  async desligar(slug: string): Promise<SituacaoDoTunel> {
    const t = this.tuneis.get(slug);
    if (!t) return this.estado(slug);
    const mudar = t.estado !== "desligado";
    t.estado = "desligado";
    t.url = null;
    t.erro = null;
    t.geracao++;
    await this.matar(t);
    t.filho = null;
    if (mudar) this.mudou(slug);
    return this.estado(slug);
  }

  async desligarTudo(): Promise<void> {
    await Promise.all([...this.tuneis.keys()].map((s) => this.desligar(s)));
  }

  /** Esquece o túnel do app (desligando antes). */
  async remover(slug: string): Promise<void> {
    await this.desligar(slug);
    this.tuneis.delete(slug);
  }

  private async matar(t: Tunel) {
    const pid = t.filho?.pid;
    if (!pid || !t.filho) return;
    const saida = t.saida ?? Promise.resolve();
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      /* já saiu */
    }
    const prazo = new Promise<"prazo">((r) => setTimeout(() => r("prazo"), 3000).unref?.());
    if ((await Promise.race([saida, prazo])) === "prazo") {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        /* já saiu */
      }
      await Promise.race([saida, new Promise((r) => setTimeout(r, 2000).unref?.())]);
    }
  }
}
