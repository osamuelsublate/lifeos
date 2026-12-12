import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createConnection, createServer } from "node:net";
import { dirname, join } from "node:path";
import { HOST } from "../nucleo/config.ts";

/**
 * O supervisor dos processos dos apps de projeto (docs/apps-projeto.md, "Os processos"): a ponte liga, vigia e desliga
 * cada processo de um app (backend, front, worker).
 *
 * - Cada processo roda com `bash -lc "<comando>"` na pasta do projeto, num grupo de processos próprio (`detached`), e
 *   é desligado matando o grupo inteiro (SIGTERM; depois de 5 s, SIGKILL). `desligarTudo()` roda quando a ponte sai.
 * - Portas `auto` saem da faixa 7740–7799 e a escolha fica em `<dados>/apps-portas.json` (a mesma porta depois de
 *   reiniciar, se estiver livre). Porta fixa é usada como está; ocupada por outro programa, o processo fica em `erro`.
 * - Ambiente: o da ponte, mais `PORT`, `HOST=127.0.0.1`, `LIFEOS_APP`, `LIFEOS_COFRE`, `LIFEOS_BASE` (o prefixo do
 *   processo no portão), `LIFEOS_URL` (o endereço dele no portão) e, de todos os processos do app, `PORTA_<NOME>` e
 *   `LIFEOS_BASE_<NOME>`. A porta é um detalhe interno: a pessoa usa o portão (`apps/portao.ts`).
 * - Estados: `desligado` → `ligando` → `ligado` (a porta aceita conexão, ou a rota `saude` responde < 500) → `erro`
 *   (saiu antes de ficar pronto, ou não ficou pronto no prazo). Caiu depois de `ligado`: religa com espera crescente
 *   (2 s, 4 s, 8 s… até 60 s); 5 quedas em 10 min → `erro`, e para de tentar.
 * - Logs: as últimas 2000 linhas por processo em memória e em `<dados>/apps-logs/<slug>/<nome>.log` (girando em 5 MB).
 */

export type EstadoDoProcesso = "desligado" | "ligando" | "ligado" | "erro";

export interface DefinicaoDeProcesso {
  nome: string;
  comando: string;
  porta: "auto" | number;
  principal: boolean;
  caminho: string;
  saude?: string;
}

export interface DefinicaoDoApp {
  slug: string;
  /** A pasta de código (absoluta), o `cwd` de cada processo. */
  pasta: string;
  processos: DefinicaoDeProcesso[];
}

export interface LinhaDeLog {
  /** ISO 8601. */
  t: string;
  processo: string;
  fluxo: "out" | "err";
  texto: string;
}

export interface EstadoDoProcessoPublico {
  nome: string;
  porta: number | null;
  principal: boolean;
  caminho: string;
  estado: EstadoDoProcesso;
  pid: number | null;
  desde: string | null;
  erro: string | null;
  /**
   * Só quando o processo está ligado. No supervisor, o endereço interno (`http://127.0.0.1:<porta><prefixo><caminho>`);
   * na API (`projetos.ts`), o do portão (`http://127.0.0.1:<portaArtefatos><prefixo><caminho>`).
   */
  url: string | null;
}

export interface OpcoesDoSupervisor {
  /** A pasta de dados da ponte (`LIFEOS_DADOS`): `apps-portas.json` e `apps-logs/` moram aqui. */
  pastaDeDados: string;
  /** A raiz do cofre, para `LIFEOS_COFRE`. */
  raizDoCofre: () => string;
  /** A faixa das portas automáticas (padrão 7740–7799; os testes usam outra). */
  faixa?: readonly [number, number];
  /** Portas que nunca são dadas a um processo (as da ponte). */
  reservadas?: () => number[];
  /** Quanto um processo tem para ficar pronto (padrão 120 s). */
  prazoDeProntoMs?: number;
  /** Quanto o SIGTERM espera antes do SIGKILL (padrão 5 s). */
  esperaDoKillMs?: number;
  /** De quanto em quanto tempo a prontidão é sondada (padrão 250 ms). */
  intervaloDaSondaMs?: number;
  /** A espera para religar: a primeira (padrão 2 s), o teto (60 s), quantas quedas param (5) e em que janela (10 min). */
  religar?: { baseMs?: number; tetoMs?: number; quedas?: number; janelaMs?: number };
  /** Linhas de log por processo em memória (padrão 2000). */
  maxLinhas?: number;
  /** O tamanho em que o arquivo de log gira (padrão 5 MB). */
  maxBytesDoLog?: number;
  /** Chamado a cada mudança de estado de um processo do app. */
  aoMudar?: (slug: string) => void;
  /** O ambiente de base (padrão: o da ponte). */
  env?: NodeJS.ProcessEnv;
  /** A origem do portão dos apps (`http://127.0.0.1:<portaArtefatos>`), para `LIFEOS_URL`. */
  portao?: () => string;
}

interface Vivo {
  def: DefinicaoDeProcesso;
  estado: EstadoDoProcesso;
  porta: number | null;
  pid: number | null;
  desde: string | null;
  erro: string | null;
  filho: ChildProcess | null;
  /** Quando o filho sai (resolve no `exit`). */
  saida: Promise<void> | null;
  /** O que a pessoa (ou o Claude) quer: ligado ou não. Desligar pedido não é queda. */
  querLigado: boolean;
  /** Esta tentativa é um religar depois de uma queda (sair antes de ficar pronto conta como outra queda). */
  religando: boolean;
  quedas: number[];
  relogio: ReturnType<typeof setTimeout> | null;
  /** Cada início ganha um número novo: os avisos de um filho antigo são ignorados. */
  geracao: number;
  linhas: LinhaDeLog[];
  resto: { out: string; err: string };
  bytesDoLog: number | null;
}

interface AppVigiado {
  slug: string;
  pasta: string;
  procs: Map<string, Vivo>;
}

const REGRA_DO_ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g;
/** Uma linha guardada tem no máximo isto (em memória: 2000 linhas × 2000 caracteres por processo, poucos MB). */
const MAX_TEXTO_DA_LINHA = 2000;

/**
 * O prefixo de um processo no portão dos apps (`apps/portao.ts`, docs/apps-projeto.md): o principal em `/apps/<slug>/`,
 * os outros em `/apps/<slug>/<nome>/`. O portão repassa o prefixo ao processo, que o recebe em `LIFEOS_BASE` e monta
 * as rotas e os assets embaixo dele.
 */
export const baseDoProcesso = (slug: string, def: Pick<DefinicaoDeProcesso, "nome" | "principal">) => (def.principal ? `/apps/${slug}/` : `/apps/${slug}/${def.nome}/`);
/** `web` → `LIFEOS_BASE_WEB`. */
export const variavelDaBase = (nome: string) => `LIFEOS_BASE_${nome.toUpperCase().replace(/-/g, "_")}`;

/** `web` → `PORTA_WEB`; `meu-worker` → `PORTA_MEU_WORKER`. */
export const variavelDaPorta = (nome: string) => `PORTA_${nome.toUpperCase().replace(/-/g, "_")}`;

/** A porta está livre em 127.0.0.1? (abre e fecha um servidor nela) */
export function portaLivre(porta: number): Promise<boolean> {
  return new Promise((ok) => {
    const s = createServer();
    s.unref();
    s.once("error", () => ok(false));
    s.listen({ port: porta, host: HOST, exclusive: true }, () => s.close(() => ok(true)));
  });
}

/** Algo aceita conexão na porta? */
function aceitaConexao(porta: number, prazoMs = 1000): Promise<boolean> {
  return new Promise((ok) => {
    const c = createConnection({ port: porta, host: HOST });
    const fim = (v: boolean) => {
      c.destroy();
      ok(v);
    };
    c.setTimeout(prazoMs, () => fim(false));
    c.once("connect", () => fim(true));
    c.once("error", () => fim(false));
  });
}

/** A rota de saúde responde com status < 500? */
function saudeResponde(porta: number, rota: string, prazoMs = 2000): Promise<boolean> {
  return new Promise((ok) => {
    const r = request({ host: HOST, port: porta, path: rota, method: "GET", timeout: prazoMs, headers: { host: `${HOST}:${porta}` } }, (res) => {
      res.resume();
      ok((res.statusCode ?? 500) < 500);
    });
    r.on("timeout", () => r.destroy());
    r.on("error", () => ok(false));
    r.end();
  });
}

/** O grupo de processos ainda tem alguém vivo? */
function grupoVivo(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * O começo do processo, para conferir que um pgid guardado ainda é o mesmo processo (Linux: o campo 22 de
 * `/proc/<pid>/stat`). `null` = não dá para saber (o processo não existe, ou não há `/proc`).
 */
export function inicioDoProcesso(pid: number): string | null {
  try {
    const t = readFileSync(`/proc/${pid}/stat`, "utf8");
    return t.slice(t.lastIndexOf(")") + 2).split(" ")[19] ?? null;
  } catch {
    return null;
  }
}

/** Um grupo de processos que a ponte ligou, guardado em `<dados>/apps-pgids.json` enquanto vive. */
interface GrupoGuardado {
  pgid: number;
  slug: string;
  nome: string;
  inicio: string | null;
}

function sinalizarGrupo(pid: number, sinal: NodeJS.Signals) {
  try {
    process.kill(-pid, sinal);
  } catch {
    /* o grupo já acabou */
  }
}

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * A linha do stderr que explica por que o processo saiu, só desta tentativa (depois do último `[lifeos] ligando`): a
 * última com cara de erro (`Error: …`, `ModuleNotFoundError: …`, `EADDRINUSE`), fora as linhas da pilha; sem nenhuma,
 * a última do stderr. O rodapé do Node (`Node.js v22…`) nunca é a explicação.
 */
export function linhaDoErro(linhas: LinhaDeLog[]): string | undefined {
  let i = linhas.length;
  while (i > 0 && !/^\[lifeos\] (re)?ligando /.test(linhas[i - 1]!.texto)) i--;
  const err = linhas.slice(i).filter((l) => l.fluxo === "err" && !l.texto.startsWith("[lifeos]") && l.texto.trim() && !/^Node\.js v\d/.test(l.texto.trim()));
  const comCara = [...err].reverse().find((l) => !/^\s+at\s/.test(l.texto) && /\b\w*(Error|Exception)\b|\bE[A-Z]{4,}\b|\bERR_[A-Z_]+/.test(l.texto));
  return (comCara ?? err.at(-1))?.texto.trim();
}

export class SupervisorDeProcessos {
  private apps = new Map<string, AppVigiado>();
  private portasGuardadas: Record<string, Record<string, number>> | null = null;
  private readonly faixa: readonly [number, number];
  private readonly prazoDePronto: number;
  private readonly esperaDoKill: number;
  private readonly intervaloDaSonda: number;
  private readonly religar: { baseMs: number; tetoMs: number; quedas: number; janelaMs: number };
  private readonly maxLinhas: number;
  private readonly maxBytesDoLog: number;
  /** Uma atribuição de portas por vez (dois apps ligando juntos não pegam a mesma). */
  private filaDasPortas: Promise<unknown> = Promise.resolve();
  /** Uma operação por app de cada vez (ligar, desligar, reiniciar, configurar, remover, religar). */
  private filas = new Map<string, Promise<unknown>>();
  /** A ponte está saindo: nada mais liga (nem depois: a marca não volta). */
  private fechando = false;

  /** O supervisor já desligou tudo (a ponte saiu): ligar não faz nada. */
  get fechado(): boolean {
    return this.fechando;
  }
  /** Os grupos vivos (pgid → quem), espelhados em `<dados>/apps-pgids.json`. */
  private grupos = new Map<number, GrupoGuardado>();

  constructor(private readonly o: OpcoesDoSupervisor) {
    this.faixa = o.faixa ?? [7740, 7799];
    this.prazoDePronto = o.prazoDeProntoMs ?? 120_000;
    this.esperaDoKill = o.esperaDoKillMs ?? 5000;
    this.intervaloDaSonda = o.intervaloDaSondaMs ?? 250;
    this.religar = { baseMs: 2000, tetoMs: 60_000, quedas: 5, janelaMs: 10 * 60_000, ...(o.religar ?? {}) };
    this.maxLinhas = o.maxLinhas ?? 2000;
    this.maxBytesDoLog = o.maxBytesDoLog ?? 5 * 1024 * 1024;
  }

  /** Roda `f` na fila do app: uma operação por vez, na ordem em que chegaram. */
  private naFila<T>(slug: string, f: () => Promise<T>): Promise<T> {
    const antes = this.filas.get(slug) ?? Promise.resolve();
    const agora = antes.then(f, f);
    const fim = agora.catch(() => {});
    this.filas.set(slug, fim);
    void fim.then(() => {
      if (this.filas.get(slug) === fim) this.filas.delete(slug);
    });
    return agora;
  }

  // ------------------------------------------------------------------ definições

  /**
   * Põe (ou troca) a definição de um app. Devolve os processos que mudaram de um jeito que pede reiniciar (comando,
   * porta, saúde, pasta) e que estão ligados ou ligando. Os que saíram do manifesto são desligados e esquecidos.
   */
  configurar(def: DefinicaoDoApp): Promise<{ mudaram: string[] }> {
    return this.naFila(def.slug, () => this.configurarJa(def));
  }

  private async configurarJa(def: DefinicaoDoApp): Promise<{ mudaram: string[] }> {
    const app = this.apps.get(def.slug) ?? { slug: def.slug, pasta: def.pasta, procs: new Map<string, Vivo>() };
    this.apps.set(def.slug, app);
    const pastaMudou = app.pasta !== def.pasta;
    app.pasta = def.pasta;
    const nomes = new Set(def.processos.map((p) => p.nome));
    for (const [nome, v] of [...app.procs]) {
      if (nomes.has(nome)) continue;
      await this.parar(def.slug, v);
      app.procs.delete(nome);
      this.esquecerPortas(def.slug, nome);
    }
    const mudaram: string[] = [];
    for (const p of def.processos) {
      const v = app.procs.get(p.nome);
      if (!v) {
        app.procs.set(p.nome, this.novo(p));
        continue;
      }
      const antes = v.def;
      v.def = { ...p };
      const ativo = v.estado === "ligado" || v.estado === "ligando" || !!v.filho;
      if (ativo && (pastaMudou || antes.comando !== p.comando || antes.porta !== p.porta || antes.saude !== p.saude || antes.principal !== p.principal)) mudaram.push(p.nome);
    }
    this.o.aoMudar?.(def.slug);
    return { mudaram };
  }

  /** Desliga e esquece o app (excluído, ou deixou de ser de projeto). */
  remover(slug: string): Promise<void> {
    return this.naFila(slug, async () => {
      const app = this.apps.get(slug);
      if (!app) return;
      // sai do mapa antes de parar: um religar agendado ou um ligar no meio confere e desiste
      this.apps.delete(slug);
      await Promise.all([...app.procs.values()].map((v) => this.parar(slug, v)));
      this.esquecerPortas(slug);
      this.o.aoMudar?.(slug);
    });
  }

  conhece(slug: string): boolean {
    return this.apps.has(slug);
  }

  private novo(def: DefinicaoDeProcesso): Vivo {
    return {
      def: { ...def },
      estado: "desligado",
      porta: null,
      pid: null,
      desde: null,
      erro: null,
      filho: null,
      saida: null,
      querLigado: false,
      religando: false,
      quedas: [],
      relogio: null,
      geracao: 0,
      linhas: [],
      resto: { out: "", err: "" },
      bytesDoLog: null,
    };
  }

  private app(slug: string): AppVigiado {
    const a = this.apps.get(slug);
    if (!a) throw new Error(`O app ${slug} não é um app de projeto conhecido pela ponte.`);
    return a;
  }

  private alvos(app: AppVigiado, processo?: string): Vivo[] {
    if (processo === undefined) return [...app.procs.values()];
    const v = app.procs.get(processo);
    if (!v) throw new Error(`O app ${app.slug} não tem o processo ${processo} (tem: ${[...app.procs.keys()].join(", ")}).`);
    return [v];
  }

  // ------------------------------------------------------------------ estado

  estado(slug: string): EstadoDoProcessoPublico[] {
    const app = this.apps.get(slug);
    if (!app) return [];
    return [...app.procs.values()].map((v) => {
      const porta = v.porta ?? (typeof v.def.porta === "number" ? v.def.porta : (this.portasDoArquivo()[slug]?.[v.def.nome] ?? null));
      return {
        nome: v.def.nome,
        porta,
        principal: v.def.principal,
        caminho: v.def.caminho,
        estado: v.estado,
        pid: v.pid,
        desde: v.desde,
        erro: v.erro,
        url: v.estado === "ligado" && porta ? `http://${HOST}:${porta}${baseDoProcesso(slug, v.def).replace(/\/$/, "")}${v.def.caminho}` : null,
      };
    });
  }

  /** O estado de um app que o supervisor ainda não conhece: tudo desligado, com a porta fixa ou a guardada. */
  estadoSemConfigurar(slug: string, processos: DefinicaoDeProcesso[]): EstadoDoProcessoPublico[] {
    return processos.map((d) => ({
      nome: d.nome,
      porta: typeof d.porta === "number" ? d.porta : (this.portasDoArquivo()[slug]?.[d.nome] ?? null),
      principal: d.principal,
      caminho: d.caminho,
      estado: "desligado",
      pid: null,
      desde: null,
      erro: null,
      url: null,
    }));
  }

  /** A porta de um processo (a que está em uso, a fixa ou a guardada), ou `null`. */
  porta(slug: string, processo: string): number | null {
    return this.estado(slug).find((p) => p.nome === processo)?.porta ?? null;
  }

  /** Espera os processos saírem de `ligando` (ou o prazo). Para quem quer contar ao Claude como ficou. */
  async esperarDecidir(slug: string, prazoMs: number, processo?: string): Promise<void> {
    const fim = Date.now() + prazoMs;
    while (Date.now() < fim) {
      const app = this.apps.get(slug);
      if (!app) return;
      const alvos = processo ? [app.procs.get(processo)].filter((v): v is Vivo => !!v) : [...app.procs.values()];
      if (!alvos.some((v) => v.estado === "ligando")) return;
      await dormir(Math.min(200, Math.max(1, fim - Date.now())));
    }
  }

  // ------------------------------------------------------------------ logs

  logs(slug: string, processo?: string, linhas = 200): LinhaDeLog[] {
    const app = this.apps.get(slug);
    if (!app) return [];
    const n = Math.max(1, Math.min(this.maxLinhas, Math.trunc(linhas) || 200));
    if (processo !== undefined) return (app.procs.get(processo)?.linhas ?? []).slice(-n);
    const todas = [...app.procs.values()].flatMap((v) => v.linhas.map((l, i) => ({ l, i })));
    // pela hora; empate (mesmo milissegundo), na ordem em que chegaram
    todas.sort((a, b) => (a.l.t < b.l.t ? -1 : a.l.t > b.l.t ? 1 : a.i - b.i));
    return todas.slice(-n).map((x) => x.l);
  }

  /** O arquivo de log de um processo. */
  arquivoDoLog(slug: string, processo: string): string {
    return join(this.o.pastaDeDados, "apps-logs", slug, `${processo}.log`);
  }

  private registrar(slug: string, v: Vivo, fluxo: "out" | "err", texto: string) {
    const limpo = texto.replace(REGRA_DO_ANSI, "").replace(/\r$/, "");
    const l: LinhaDeLog = { t: new Date().toISOString(), processo: v.def.nome, fluxo, texto: limpo.length > MAX_TEXTO_DA_LINHA ? limpo.slice(0, MAX_TEXTO_DA_LINHA) + "…" : limpo };
    v.linhas.push(l);
    if (v.linhas.length > this.maxLinhas) v.linhas.splice(0, v.linhas.length - this.maxLinhas);
    this.gravarNoArquivo(slug, v, `${l.t} ${fluxo} ${l.texto}\n`);
  }

  /** Uma linha do próprio LifeOS no log do processo (ligando, pronto, saiu). */
  private aviso(slug: string, v: Vivo, texto: string, fluxo: "out" | "err" = "out") {
    this.registrar(slug, v, fluxo, `[lifeos] ${texto}`);
  }

  private gravarNoArquivo(slug: string, v: Vivo, texto: string) {
    const arq = this.arquivoDoLog(slug, v.def.nome);
    try {
      if (v.bytesDoLog === null) {
        mkdirSync(dirname(arq), { recursive: true });
        v.bytesDoLog = existsSync(arq) ? statSync(arq).size : 0;
      }
      if (v.bytesDoLog + Buffer.byteLength(texto) > this.maxBytesDoLog && v.bytesDoLog > 0) {
        renameSync(arq, `${arq}.1`);
        v.bytesDoLog = 0;
      }
      appendFileSync(arq, texto);
      v.bytesDoLog += Buffer.byteLength(texto);
    } catch {
      /* sem disco para o log: as linhas em memória continuam */
    }
  }

  private receber(slug: string, v: Vivo, fluxo: "out" | "err", pedaco: Buffer | string) {
    const texto = v.resto[fluxo] + pedaco.toString();
    const partes = texto.split("\n");
    v.resto[fluxo] = partes.pop() ?? "";
    // uma linha sem fim enorme (uma barra de progresso) não cresce para sempre
    if (v.resto[fluxo].length > MAX_TEXTO_DA_LINHA) {
      partes.push(v.resto[fluxo]);
      v.resto[fluxo] = "";
    }
    for (const p of partes) this.registrar(slug, v, fluxo, p);
  }

  private esvaziar(slug: string, v: Vivo) {
    for (const f of ["out", "err"] as const) {
      if (v.resto[f]) this.registrar(slug, v, f, v.resto[f]);
      v.resto[f] = "";
    }
  }

  // ------------------------------------------------------------------ portas

  private arquivoDasPortas() {
    return join(this.o.pastaDeDados, "apps-portas.json");
  }

  private portasDoArquivo(): Record<string, Record<string, number>> {
    if (this.portasGuardadas) return this.portasGuardadas;
    try {
      const v = JSON.parse(readFileSync(this.arquivoDasPortas(), "utf8")) as unknown;
      this.portasGuardadas = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Record<string, number>>) : {};
    } catch {
      this.portasGuardadas = {};
    }
    return this.portasGuardadas;
  }

  private guardarPorta(slug: string, nome: string, porta: number) {
    const todas = this.portasDoArquivo();
    if (todas[slug]?.[nome] === porta) return;
    // a porta passa a ser só deste processo
    for (const [s, porNome] of Object.entries(todas)) for (const [n, p] of Object.entries(porNome ?? {})) if (p === porta && !(s === slug && n === nome)) delete porNome[n];
    todas[slug] = { ...(todas[slug] ?? {}), [nome]: porta };
    this.gravarPortas(todas);
  }

  /** Esquece as portas guardadas do app (ou de um processo dele). */
  private esquecerPortas(slug: string, nome?: string) {
    const todas = this.portasDoArquivo();
    if (!todas[slug]) return;
    if (nome === undefined) delete todas[slug];
    else delete todas[slug][nome];
    this.gravarPortas(todas);
  }

  private gravarPortas(todas: Record<string, Record<string, number>>) {
    try {
      mkdirSync(this.o.pastaDeDados, { recursive: true });
      writeFileSync(this.arquivoDasPortas() + ".tmp", JSON.stringify(todas, null, 2) + "\n");
      renameSync(this.arquivoDasPortas() + ".tmp", this.arquivoDasPortas());
    } catch {
      /* fica só em memória */
    }
  }

  /**
   * Dá uma porta a cada processo `auto` do app que ainda não está rodando: a que ele já tinha (religar) ou a guardada,
   * se está livre; senão, a primeira livre da faixa que nenhum outro processo guardou (acabando, uma guardada por quem
   * não está rodando). Nunca a porta fixa de um app, nem a de quem está rodando ou ligando. Sem nenhuma, o processo
   * fica sem porta (e vai a `erro`). Devolve os processos cuja porta mudou de verdade (os irmãos têm o `PORTA_<NOME>`
   * velho).
   */
  private atribuirPortas(app: AppVigiado): Promise<Vivo[]> {
    const passo = this.filaDasPortas.then(async () => {
      const mudaram: Vivo[] = [];
      const guardadas = this.portasDoArquivo();
      const reservadas = new Set(this.o.reservadas?.() ?? []);
      // as portas fixas de todos os apps conhecidos: nunca vão para um auto
      const fixas = new Set<number>();
      for (const a of this.apps.values()) for (const x of a.procs.values()) if (typeof x.def.porta === "number") fixas.add(x.def.porta);
      // quem guardou cada porta (no arquivo e em memória)
      const tomadas = new Map<number, string>();
      for (const [s, porNome] of Object.entries(guardadas)) for (const [n, p] of Object.entries(porNome ?? {})) tomadas.set(p, `${s}/${n}`);
      for (const a of this.apps.values()) for (const x of a.procs.values()) if (x.porta) tomadas.set(x.porta, `${a.slug}/${x.def.nome}`);
      const ativo = (x: Vivo) => !!x.filho || !!x.relogio || x.estado === "ligando" || x.estado === "ligado";
      const dentro = (p: number) => p >= this.faixa[0] && p <= this.faixa[1] && !reservadas.has(p) && !fixas.has(p);
      for (const v of app.procs.values()) {
        if (typeof v.def.porta === "number") {
          // a porta fixa mudou no manifesto (ou era auto): os irmãos têm o PORTA_<NOME> velho
          const antes = v.porta ?? guardadas[app.slug]?.[v.def.nome] ?? null;
          if (antes !== null && antes !== v.def.porta) mudaram.push(v);
          v.porta = v.def.porta;
          continue;
        }
        if (v.filho && v.porta) continue; // rodando: fica com a que tem
        const eu = `${app.slug}/${v.def.nome}`;
        // as portas em uso por OUTROS processos (rodando, ligando, esperando religar, ou dadas agora neste app): a do
        // próprio processo não conta, e religando depois de uma queda ele volta para ela (senão o PORTA_<NOME> dos
        // outros ficaria velho)
        const emUso = new Set<number>();
        for (const a of this.apps.values()) for (const x of a.procs.values()) if (x !== v && x.porta && (ativo(x) || a === app)) emUso.add(x.porta);
        const candidatas = [v.porta, guardadas[app.slug]?.[v.def.nome]].filter((p): p is number => typeof p === "number");
        let escolhida: number | null = null;
        for (const c of candidatas) {
          if (dentro(c) && !emUso.has(c) && (tomadas.get(c) ?? eu) === eu && (await portaLivre(c))) {
            escolhida = c;
            break;
          }
        }
        // primeiro as que ninguém guardou; acabando, as guardadas por processos que não estão rodando
        for (const livreDeGuarda of [true, false]) {
          for (let p = this.faixa[0]; p <= this.faixa[1] && !escolhida; p++) {
            if (!dentro(p) || emUso.has(p) || (livreDeGuarda && tomadas.has(p))) continue;
            if (await portaLivre(p)) escolhida = p;
          }
          if (escolhida) break;
        }
        const antes = v.porta ?? guardadas[app.slug]?.[v.def.nome] ?? null;
        v.porta = escolhida;
        if (escolhida) {
          tomadas.set(escolhida, eu);
          this.guardarPorta(app.slug, v.def.nome, escolhida);
        }
        if (antes !== null && escolhida !== null && escolhida !== antes) mudaram.push(v);
      }
      return mudaram;
    });
    this.filaDasPortas = passo.catch(() => {});
    return passo;
  }

  // ------------------------------------------------------------------ os grupos vivos (contra os órfãos)

  private arquivoDosGrupos() {
    return join(this.o.pastaDeDados, "apps-pgids.json");
  }

  private gravarGrupos() {
    try {
      mkdirSync(this.o.pastaDeDados, { recursive: true });
      writeFileSync(this.arquivoDosGrupos() + ".tmp", JSON.stringify([...this.grupos.values()], null, 2) + "\n");
      renameSync(this.arquivoDosGrupos() + ".tmp", this.arquivoDosGrupos());
    } catch {
      /* sem disco: a limpeza da próxima subida não acha estes */
    }
  }

  private guardarGrupo(pgid: number, slug: string, nome: string) {
    this.grupos.set(pgid, { pgid, slug, nome, inicio: inicioDoProcesso(pgid) });
    this.gravarGrupos();
  }

  private soltarGrupo(pgid: number) {
    if (this.grupos.delete(pgid)) this.gravarGrupos();
  }

  /**
   * Na subida da ponte, antes de ligar qualquer coisa: os grupos que uma ponte anterior deixou vivos (ela caiu, ou o
   * fechar passou do prazo) são mortos. Só o grupo que ainda é o mesmo: com o líder vivo, o começo do processo tem de
   * bater com o guardado; com o líder morto e o grupo vivo, o pgid não pode ter sido reusado (o sistema não reusa o
   * número enquanto o grupo existe). Devolve os pgids mortos.
   */
  async limparOrfaos(): Promise<number[]> {
    let lidos: GrupoGuardado[] = [];
    try {
      const v = JSON.parse(readFileSync(this.arquivoDosGrupos(), "utf8")) as unknown;
      if (Array.isArray(v)) lidos = v.filter((x): x is GrupoGuardado => !!x && typeof x === "object" && Number.isInteger((x as GrupoGuardado).pgid) && (x as GrupoGuardado).pgid > 1);
    } catch {
      return [];
    }
    const mortos: number[] = [];
    await Promise.all(
      lidos.map(async (g) => {
        if (this.grupos.has(g.pgid) || !grupoVivo(g.pgid)) return;
        const agora = inicioDoProcesso(g.pgid);
        const liderVivo = (() => {
          try {
            process.kill(g.pgid, 0);
            return true;
          } catch {
            return false;
          }
        })();
        if (liderVivo && (agora === null || agora !== g.inicio)) return; // outro processo com o mesmo número
        await this.matarGrupo(g.pgid);
        mortos.push(g.pgid);
      }),
    );
    // o arquivo passa a ter só os desta ponte
    this.gravarGrupos();
    return mortos.sort((a, b) => a - b);
  }

  // ------------------------------------------------------------------ ligar, desligar

  /** Liga um processo (ou todos) do app. Não espera ficar pronto: o estado chega por `aoMudar`. */
  async ligar(slug: string, processo?: string): Promise<void> {
    this.alvos(this.app(slug), processo); // o erro (app ou processo que não existe) sai aqui, antes da fila
    return this.naFila(slug, () => this.ligarJa(slug, processo));
  }

  private async ligarJa(slug: string, processo?: string): Promise<void> {
    const app = this.apps.get(slug);
    if (!app || this.fechando) return;
    const alvos = this.alvos(app, processo);
    const mudaram = await this.atribuirPortas(app);
    // os que este laço ligou já nascem com o ambiente novo; um alvo que já rodava pode precisar reiniciar
    const ligados = new Set<Vivo>();
    for (const v of alvos) {
      if (this.apps.get(slug) !== app || this.fechando) return;
      if (v.filho || v.relogio || v.estado === "ligando") continue; // já ligado, ligando ou esperando para religar
      v.quedas = [];
      v.religando = false;
      await this.iniciar(app, v);
      ligados.add(v);
    }
    await this.reiniciarIrmaos(app, mudaram, ligados);
  }

  /**
   * A porta de um processo mudou de verdade: os irmãos que estão rodando receberam o `PORTA_<NOME>` velho e são
   * reiniciados (o front do app acha a API pelo ambiente).
   */
  private async reiniciarIrmaos(app: AppVigiado, mudaram: Vivo[], fora: Set<Vivo>) {
    if (!mudaram.length) return;
    const nomes = mudaram.map((v) => v.def.nome).join(", ");
    for (const irmao of app.procs.values()) {
      if (fora.has(irmao) || mudaram.includes(irmao) || !irmao.filho) continue;
      if (this.apps.get(app.slug) !== app || this.fechando) return;
      this.aviso(app.slug, irmao, `reiniciando: a porta de ${nomes} mudou`);
      await this.parar(app.slug, irmao);
      irmao.quedas = [];
      irmao.religando = false;
      await this.iniciar(app, irmao);
    }
  }

  async desligar(slug: string, processo?: string): Promise<void> {
    this.alvos(this.app(slug), processo);
    return this.naFila(slug, async () => {
      const app = this.apps.get(slug);
      if (app) await Promise.all(this.alvos(app, processo).map((v) => this.parar(slug, v)));
    });
  }

  async reiniciar(slug: string, processo?: string): Promise<void> {
    this.alvos(this.app(slug), processo);
    return this.naFila(slug, async () => {
      const app = this.apps.get(slug);
      if (!app) return;
      await Promise.all(this.alvos(app, processo).map((v) => this.parar(slug, v)));
      await this.ligarJa(slug, processo);
    });
  }

  /**
   * Desliga todos os processos de todos os apps (a ponte saindo). Marca `fechando` antes: nada mais liga (nem um
   * religar agendado), e para já, sem esperar a fila (um ligar no meio confere a marca e desiste).
   */
  async desligarTudo(): Promise<void> {
    this.fechando = true;
    const todos = () => [...this.apps.values()].flatMap((a) => [...a.procs.values()].map((v) => this.parar(a.slug, v)));
    await Promise.all(todos());
    // o que uma operação da fila ainda ligou no meio do caminho
    await Promise.all([...this.filas.values()]);
    await Promise.all(todos());
    // `fechando` fica: a ponte saiu, e um ligar (ou a subida) que chegue depois não liga nada
  }

  private mudou(slug: string) {
    this.o.aoMudar?.(slug);
  }

  /** Esta tentativa de ligar ainda vale? (ninguém desligou, removeu o app nem fechou a ponte no meio) */
  private vale(app: AppVigiado, v: Vivo, geracao: number): boolean {
    return v.querLigado && !this.fechando && this.apps.get(app.slug) === app && v.geracao === geracao;
  }

  private async iniciar(app: AppVigiado, v: Vivo): Promise<void> {
    const slug = app.slug;
    if (v.relogio) clearTimeout(v.relogio);
    v.relogio = null;
    v.querLigado = true;
    v.erro = null;
    // já em `ligando` antes de qualquer espera: um segundo "ligar" no mesmo instante não abre outro processo
    v.estado = "ligando";
    const geracao = ++v.geracao;
    const falhar = (motivo: string) => {
      v.estado = "erro";
      v.erro = motivo;
      v.querLigado = false;
      v.religando = false;
      v.desde = new Date().toISOString();
      this.aviso(slug, v, motivo, "err");
      this.mudou(slug);
    };
    const desistir = () => {
      if (v.filho) return;
      if (v.estado === "ligando") {
        v.estado = "desligado";
        v.erro = null;
        v.desde = new Date().toISOString();
        this.mudou(slug);
      }
    };
    // a porta numa variável: nada que aconteça durante as esperas troca a deste início
    const porta = v.porta;
    if (!existsSync(app.pasta)) return falhar(`A pasta do projeto não existe: ${app.pasta}.`);
    if (!porta) return falhar(`Nenhuma porta livre na faixa ${this.faixa[0]}–${this.faixa[1]}.`);
    const livre = await portaLivre(porta);
    if (!this.vale(app, v, geracao)) return desistir();
    if (!livre) {
      return falhar(
        typeof v.def.porta === "number"
          ? `A porta ${porta} já está em uso por outro programa. Libere a porta ou use porta: auto.`
          : `A porta ${porta} ficou ocupada por outro programa. Tente de novo.`,
      );
    }
    const portas: Record<string, string> = {};
    for (const outro of app.procs.values()) {
      if (outro.porta) portas[variavelDaPorta(outro.def.nome)] = String(outro.porta);
      portas[variavelDaBase(outro.def.nome)] = baseDoProcesso(slug, outro.def);
    }
    const base = baseDoProcesso(slug, v.def);
    const env: NodeJS.ProcessEnv = {
      ...(this.o.env ?? process.env),
      ...portas,
      PORT: String(porta),
      HOST,
      LIFEOS_APP: slug,
      LIFEOS_COFRE: this.o.raizDoCofre(),
      LIFEOS_BASE: base,
      ...(this.o.portao ? { LIFEOS_URL: `${this.o.portao()}${base}` } : {}),
    };
    v.desde = new Date().toISOString();
    v.resto = { out: "", err: "" };
    this.aviso(slug, v, `${v.religando ? "religando" : "ligando"} na porta ${porta}: ${v.def.comando}`);
    let filho: ChildProcess;
    try {
      filho = spawn("bash", ["-lc", v.def.comando], { cwd: app.pasta, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return falhar(`Não deu para ligar: ${e instanceof Error ? e.message : String(e)}.`);
    }
    v.filho = filho;
    v.pid = filho.pid ?? null;
    if (v.pid) this.guardarGrupo(v.pid, slug, v.def.nome);
    let saiu: () => void = () => {};
    v.saida = new Promise<void>((r) => (saiu = r));
    filho.stdout?.on("data", (d: Buffer) => this.receber(slug, v, "out", d));
    filho.stderr?.on("data", (d: Buffer) => this.receber(slug, v, "err", d));
    filho.once("error", (e) => {
      if (geracao !== v.geracao) return;
      if (v.pid) this.soltarGrupo(v.pid);
      v.filho = null;
      v.pid = null;
      saiu();
      falhar(`Não deu para ligar: ${e.message}.`);
    });
    filho.once("exit", (codigo, sinal) => {
      saiu();
      this.aoSair(app, v, geracao, codigo, sinal);
    });
    this.mudou(slug);
    this.sondar(app, v, geracao, porta).catch((e) => {
      // uma falha na sonda nunca derruba a ponte: vira o erro do processo
      if (geracao !== v.geracao) return;
      v.erro = `A ponte não conseguiu conferir se o processo ficou pronto: ${e instanceof Error ? e.message : String(e)}.`;
      this.aviso(slug, v, v.erro, "err");
      this.mudou(slug);
    });
  }

  /** Sonda a prontidão até ficar pronto, sair, ou estourar o prazo. */
  private async sondar(app: AppVigiado, v: Vivo, geracao: number, porta: number) {
    const fim = Date.now() + this.prazoDePronto;
    while (geracao === v.geracao && v.filho && v.estado === "ligando") {
      const pronto = v.def.saude ? await saudeResponde(porta, baseDoProcesso(app.slug, v.def).replace(/\/$/, "") + v.def.saude) : await aceitaConexao(porta);
      if (geracao !== v.geracao || !v.filho || v.estado !== "ligando") return;
      if (pronto) {
        v.estado = "ligado";
        v.desde = new Date().toISOString();
        v.religando = false;
        this.aviso(app.slug, v, `pronto em http://${HOST}:${porta}${v.def.caminho}`);
        this.mudou(app.slug);
        return;
      }
      if (Date.now() >= fim) {
        const s = Math.round(this.prazoDePronto / 1000);
        v.querLigado = false;
        v.estado = "erro";
        v.erro = `Não ficou pronto em ${s} s (${v.def.saude ? `a rota ${v.def.saude} não respondeu` : `nada respondeu na porta ${porta}`}). O comando usa $PORT?`;
        v.desde = new Date().toISOString();
        this.aviso(app.slug, v, v.erro, "err");
        this.mudou(app.slug);
        await this.matar(v);
        return;
      }
      await dormir(this.intervaloDaSonda);
    }
  }

  private aoSair(app: AppVigiado, v: Vivo, geracao: number, codigo: number | null, sinal: NodeJS.Signals | null) {
    if (geracao !== v.geracao) return;
    const slug = app.slug;
    const pid = v.pid;
    v.filho = null;
    v.pid = null;
    this.esvaziar(slug, v);
    // o líder saiu: o que sobrou do grupo (um filho em segundo plano) morre antes de qualquer religar
    const restos = pid ? (grupoVivo(pid) ? this.matarGrupo(pid) : (this.soltarGrupo(pid), Promise.resolve())) : Promise.resolve();
    const como = sinal ? `pelo sinal ${sinal}` : `com o código ${codigo ?? "?"}`;
    if (!v.querLigado) {
      // desligar pedido (ou o prazo de prontidão, que já pôs o erro)
      if (v.estado !== "erro") {
        v.estado = "desligado";
        v.erro = null;
        v.desde = new Date().toISOString();
        this.aviso(slug, v, "desligado");
      }
      this.mudou(slug);
      return;
    }
    const caiu = v.estado === "ligado" || v.religando;
    if (!caiu) {
      const ultimo = linhaDoErro(v.linhas);
      v.querLigado = false;
      v.estado = "erro";
      v.erro = `Saiu ${como} antes de ficar pronto.${ultimo ? ` Última linha de erro: ${ultimo.slice(0, 300)}` : " Veja os logs."}`;
      v.desde = new Date().toISOString();
      this.aviso(slug, v, v.erro, "err");
      this.mudou(slug);
      return;
    }
    const agora = Date.now();
    v.quedas = [...v.quedas.filter((q) => agora - q < this.religar.janelaMs), agora];
    if (v.quedas.length >= this.religar.quedas) {
      v.querLigado = false;
      v.religando = false;
      v.estado = "erro";
      v.erro = `Caiu ${v.quedas.length} vezes em ${Math.round(this.religar.janelaMs / 60_000)} min (a última ${como}): parei de tentar. Veja os logs e ligue de novo.`;
      v.desde = new Date().toISOString();
      this.aviso(slug, v, v.erro, "err");
      this.mudou(slug);
      return;
    }
    const espera = Math.min(this.religar.tetoMs, this.religar.baseMs * 2 ** (v.quedas.length - 1));
    v.estado = "ligando";
    v.religando = true;
    v.erro = `Caiu (saiu ${como}); religando em ${Math.round(espera / 1000)} s.`;
    v.desde = new Date().toISOString();
    this.aviso(slug, v, v.erro, "err");
    this.mudou(slug);
    const relogio = setTimeout(() => {
      // na fila do app: um desligar, remover ou fechar que chegou antes vence
      void this.naFila(slug, async () => {
        if (v.relogio !== relogio) return;
        v.relogio = null;
        await restos;
        if (!v.querLigado || this.fechando || this.apps.get(slug) !== app) return;
        const mudaram = await this.atribuirPortas(app);
        if (!v.querLigado || this.fechando || this.apps.get(slug) !== app) return;
        await this.iniciar(app, v);
        await this.reiniciarIrmaos(app, mudaram, new Set([v]));
      }).catch(() => {});
    }, espera);
    relogio.unref?.();
    v.relogio = relogio;
  }

  /** Desliga um processo: cancela o religar e mata o grupo. */
  private async parar(slug: string, v: Vivo): Promise<void> {
    v.querLigado = false;
    v.religando = false;
    if (v.relogio) {
      clearTimeout(v.relogio);
      v.relogio = null;
    }
    if (v.filho) {
      await this.matar(v);
      return; // o `exit` põe `desligado`
    }
    if (v.estado !== "desligado") {
      v.estado = "desligado";
      v.erro = null;
      v.desde = new Date().toISOString();
      this.mudou(slug);
    }
  }

  /** SIGTERM no grupo; depois de `esperaDoKill`, SIGKILL. Espera o processo e o grupo acabarem. */
  private async matar(v: Vivo): Promise<void> {
    const pid = v.pid ?? v.filho?.pid;
    if (!pid) return;
    await this.matarGrupo(pid, v.saida ?? undefined);
  }

  /** Mata um grupo (TERM, depois KILL) e espera acabar; com `saida`, espera também o líder sair. */
  private async matarGrupo(pid: number, saida?: Promise<void>): Promise<void> {
    let acabou = !saida;
    void saida?.then(() => (acabou = true));
    sinalizarGrupo(pid, "SIGTERM");
    const fim = Date.now() + this.esperaDoKill;
    while (Date.now() < fim && (!acabou || grupoVivo(pid))) await dormir(50);
    if (!acabou || grupoVivo(pid)) {
      sinalizarGrupo(pid, "SIGKILL");
      const fim2 = Date.now() + 2000;
      while (Date.now() < fim2 && (!acabou || grupoVivo(pid))) await dormir(50);
    }
    if (!grupoVivo(pid)) this.soltarGrupo(pid);
  }
}
