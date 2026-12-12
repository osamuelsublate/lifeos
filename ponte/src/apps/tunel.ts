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
 * - O túnel único (`TunelUnico`, no fim deste arquivo; onda 3.3) usa um `GerenteDeTuneis` com uma chave só: o ngrok
 *   para o portão inteiro, dividido pelos apps plugin e pelos apps de projeto.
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
  /** Quantos `desligar` já houve: um `ligar` que entrou na fila antes de um deles desiste. */
  desligados: number;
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
  /** Um `ligar` por app de cada vez: dois cliques juntos não sobem dois ngrok. */
  private filas = new Map<string, Promise<unknown>>();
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

  /** O registro do túnel do app (um só por app, a vida toda: a `geracao` só cresce). */
  private registro(slug: string): Tunel {
    let t = this.tuneis.get(slug);
    if (!t) {
      t = { estado: "desligado", url: null, erro: null, filho: null, saida: null, porta: 0, geracao: 0, desligados: 0 };
      this.tuneis.set(slug, t);
    }
    return t;
  }

  private naFila<T>(slug: string, f: () => Promise<T>): Promise<T> {
    const agora = (this.filas.get(slug) ?? Promise.resolve()).then(f, f);
    const fim = agora.catch(() => {});
    this.filas.set(slug, fim);
    void fim.then(() => {
      if (this.filas.get(slug) === fim) this.filas.delete(slug);
    });
    return agora;
  }

  /**
   * Liga o túnel do app para a porta e espera a URL pública (ou o erro, ou o prazo). Já ligado na mesma porta e domínio:
   * devolve o que está. Um `desligar` no meio vence: o ngrok que este `ligar` abriu morre.
   */
  ligar(slug: string, porta: number, dominio?: string): Promise<SituacaoDoTunel> {
    // quantos desligar já houve quando este ligar entrou na fila: um desligar depois dele vence, mesmo esperando
    const desligados = this.registro(slug).desligados;
    return this.naFila(slug, () => this.ligarJa(slug, porta, dominio, desligados));
  }

  private async ligarJa(slug: string, porta: number, dominio: string | undefined, desligados: number): Promise<SituacaoDoTunel> {
    // o app foi removido enquanto este ligar esperava a fila: não recria nada
    const t = this.tuneis.get(slug);
    if (!t || t.desligados !== desligados) return this.estado(slug);
    if (t.filho && t.porta === porta && t.dominio === dominio && t.estado === "ligado") return this.estado(slug);
    // a geração deste ligar, lida no começo: se mudar depois de uma espera (desligar, outro ligar), este desiste
    const geracao = ++t.geracao;
    const anterior = t.filho;
    if (anterior) await this.matar(anterior, t.saida); // trocar de porta ou domínio: o ngrok de antes morre
    t.filho = null;
    t.saida = null;
    if (t.geracao !== geracao) return this.estado(slug);
    t.estado = "ligando";
    t.url = null;
    t.erro = null;
    t.porta = porta;
    if (dominio) t.dominio = dominio;
    else delete t.dominio;
    const falhar = (erro: string) => {
      if (t.geracao !== geracao) return this.estado(slug);
      t.estado = "erro";
      t.erro = erro;
      t.url = null;
      this.mudou(slug);
      return this.estado(slug);
    };
    this.mudou(slug);
    const situacao = await this.ngrok(true);
    if (t.geracao !== geracao) return this.estado(slug);
    if (!situacao.instalado) return falhar(COMO_INSTALAR);
    if (!situacao.autenticado) return falhar(COMO_AUTENTICAR);
    const bin = binarioDoNgrok(this.env)!;
    const args = ["http", `${HOST}:${porta}`, "--log", "stdout", "--log-format", "json", ...(dominio ? ["--url", `https://${dominio}`] : [])];
    let filho: ChildProcess;
    try {
      filho = spawn(bin, args, { env: this.env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return falhar(`O ngrok não abriu: ${e instanceof Error ? e.message : String(e)}.`);
    }
    t.filho = filho;
    let ultimoErro: string | null = null;
    let resto = "";
    let saiu: () => void = () => {};
    const saida = new Promise<void>((r) => (saiu = r));
    t.saida = saida;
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
      if (t.filho === filho) {
        t.filho = null;
        t.saida = null;
      }
      if (t.geracao !== geracao || t.estado === "desligado") return;
      const antes = t.estado;
      t.estado = "erro";
      t.url = null;
      t.erro = antes === "ligado" ? `O túnel caiu${ultimoErro ? `: ${ultimoErro}` : ` (o ngrok saiu com o código ${codigo ?? "?"})`}.` : (ultimoErro ?? `O ngrok saiu com o código ${codigo ?? "?"} sem abrir o túnel.`);
      this.mudou(slug);
    });
    const fim = Date.now() + (this.o.prazoMs ?? 30_000);
    while (t.estado === "ligando" && t.geracao === geracao && Date.now() < fim) await new Promise((r) => setTimeout(r, 50));
    if (t.geracao !== geracao) {
      // desligaram (ou trocaram) no meio: este ngrok não fica vivo
      await this.matar(filho, saida);
      return this.estado(slug);
    }
    if (t.estado === "ligando") {
      await this.matar(filho, saida);
      return falhar(`O ngrok não abriu o túnel em ${Math.round((this.o.prazoMs ?? 30_000) / 1000)} s${ultimoErro ? `: ${ultimoErro}` : "."}`);
    }
    return this.estado(slug);
  }

  /** Desliga já (sem esperar um `ligar` na fila: ele confere a geração e desiste, matando o que abriu). */
  async desligar(slug: string): Promise<SituacaoDoTunel> {
    const t = this.tuneis.get(slug);
    if (!t) return this.estado(slug);
    const mudar = t.estado !== "desligado";
    t.geracao++;
    t.desligados++;
    t.estado = "desligado";
    t.url = null;
    t.erro = null;
    const filho = t.filho;
    const saida = t.saida;
    t.filho = null;
    t.saida = null;
    if (mudar) this.mudou(slug);
    if (filho) await this.matar(filho, saida);
    return this.estado(slug);
  }

  async desligarTudo(): Promise<void> {
    await Promise.all([...this.tuneis.keys()].map((s) => this.desligar(s)));
    // um ligar que ainda estava na fila acaba (e mata o que abriu) antes de a ponte sair
    await Promise.all([...this.filas.values()]);
  }

  /** Esquece o túnel do app (desligando antes). */
  async remover(slug: string): Promise<void> {
    await this.desligar(slug);
    await (this.filas.get(slug) ?? Promise.resolve());
    // o que entrou na fila enquanto esperava também cai
    await this.desligar(slug);
    this.tuneis.delete(slug);
  }

  private async matar(filho: ChildProcess, saida: Promise<void> | null) {
    const pid = filho.pid;
    if (!pid || filho.exitCode !== null || filho.signalCode !== null) return;
    const fim = saida ?? new Promise<void>((r) => filho.once("exit", () => r()));
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      /* já saiu */
    }
    const prazo = new Promise<"prazo">((r) => setTimeout(() => r("prazo"), 3000).unref?.());
    if ((await Promise.race([fim, prazo])) === "prazo") {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        /* já saiu */
      }
      await Promise.race([fim, new Promise((r) => setTimeout(r, 2000).unref?.())]);
    }
  }
}

/** A chave do túnel único no `GerenteDeTuneis` de dentro do `TunelUnico`. */
const CHAVE_DO_TUNEL_UNICO = "portao";

export interface OpcoesDoTunelUnico extends Omit<OpcoesDoTunel, "aoMudar"> {
  /** A porta do portão dos apps (a origem dos artefatos, 7731): o ngrok aponta para ela inteira. */
  porta: () => number;
  /** O domínio fixo de Configurações (vence o que um app de projeto declarou no manifesto); `null` = nenhum. */
  dominio?: () => Promise<string | null | undefined> | string | null | undefined;
}

/**
 * O túnel único (docs/reestruturacao/spec.md §4.4, onda 3.3): um ngrok só, para o portão inteiro (a 7731), ligado
 * enquanto algum dono o segura. Os donos são os apps com a internet ligada: `plugin:<slug>` (os apps plugin) e
 * `projeto:<slug>` (os apps de projeto antigos, até a fase 6). O ngrok grátis tem um domínio fixo e uma sessão só, então
 * os dois tipos de app dividem o mesmo processo e o mesmo domínio, cada um no seu caminho (`/apps/<slug>/…`).
 *
 * O domínio: o de Configurações, se houver; senão o do primeiro app de projeto (dos que seguram) que declarou
 * `tunel.dominio` no manifesto; senão o endereço aleatório que o ngrok der. Quem decide o que passa é o portão.
 */
export class TunelUnico {
  readonly gerente: GerenteDeTuneis;
  /** Cada dono, com o domínio que ele pediu (o manifesto de um app de projeto), na ordem em que chegou. */
  private donos = new Map<string, string | undefined>();
  private ouvintes = new Set<() => void>();

  constructor(private readonly o: OpcoesDoTunelUnico) {
    this.gerente = new GerenteDeTuneis({ ...o, aoMudar: () => this.avisar() });
  }

  /** Avisa a cada mudança do túnel (ligou, caiu, desligou). Devolve como parar de ouvir. */
  aoMudar(f: () => void): () => void {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  }

  private avisar() {
    for (const f of this.ouvintes) {
      try {
        f();
      } catch {
        /* um ouvinte com erro não para os outros */
      }
    }
  }

  tem(dono: string): boolean {
    return this.donos.has(dono);
  }

  /** O túnel (o mesmo para todos os donos). */
  estado(): SituacaoDoTunel {
    return this.gerente.estado(CHAVE_DO_TUNEL_UNICO);
  }

  /** O `Host` público do túnel ligado (`abc.ngrok-free.app`), ou `null`. */
  host(): string | null {
    const t = this.estado();
    if (t.estado !== "ligado" || !t.url) return null;
    try {
      return new URL(t.url).host;
    } catch {
      return null;
    }
  }

  ngrok(forcar = false): Promise<SituacaoDoNgrok> {
    return this.gerente.ngrok(forcar);
  }

  ngrokGuardado(): SituacaoDoNgrok {
    return this.gerente.ngrokGuardado();
  }

  /** O domínio do túnel agora: o de Configurações, ou o do primeiro dono que pediu um. */
  async dominio(): Promise<string | undefined> {
    let daConfig: string | null | undefined = null;
    try {
      daConfig = await this.o.dominio?.();
    } catch {
      daConfig = null;
    }
    if (daConfig) return daConfig;
    for (const d of this.donos.values()) if (d) return d;
    return undefined;
  }

  /** O dono passa a segurar o túnel: liga o ngrok (se ainda não está no ar) e espera a URL pública ou o erro. */
  async segurar(dono: string, dominio?: string): Promise<SituacaoDoTunel> {
    this.donos.set(dono, dominio || undefined);
    return this.gerente.ligar(CHAVE_DO_TUNEL_UNICO, this.o.porta(), await this.dominio());
  }

  /** O dono solta o túnel; sem nenhum dono, o ngrok desliga. */
  async soltar(dono: string): Promise<void> {
    const tinha = this.donos.delete(dono);
    if (this.donos.size === 0) await this.gerente.desligar(CHAVE_DO_TUNEL_UNICO);
    else if (tinha) this.avisar();
  }

  /** O domínio mudou (Configurações): com o túnel segurado, o ngrok volta com o domínio novo. */
  async reaplicar(): Promise<SituacaoDoTunel> {
    if (!this.donos.size) return this.estado();
    return this.gerente.ligar(CHAVE_DO_TUNEL_UNICO, this.o.porta(), await this.dominio());
  }

  async desligarTudo(): Promise<void> {
    this.donos.clear();
    await this.gerente.desligarTudo();
  }
}
