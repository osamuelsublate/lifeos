import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { validarFrontmatter } from "../contrato/notas.ts";
import type { Autor, NotaLida, ServicoCofre } from "../contrato/servicos.ts";
import { ErroDaPonte, conflito, naoAchou } from "../nucleo/erros.ts";
import type { Barramento, Operacao } from "../nucleo/eventos.ts";
import { PASTAS_FIXAS, PASTA_LIXEIRA, ehIgnorado, juntar, nomeDe, normalizar, pastaDe, resolverNoCofre } from "./caminhos.ts";
import { chaveDoAlvo, ehNota as ehNotaDoIndice } from "../indice/ler.ts";
import { Resolvedor } from "../indice/resolver.ts";
import { acharLigacoes, analisarNota, escreverNota, reescreverLigacoesCom } from "./formato.ts";
import type { GitDoCofre } from "./git.ts";

/**
 * O cofre no disco: a implementação de `ServicoCofre` (contrato/servicos.ts).
 *
 * - Toda entrada passa por `resolver` (caminhos.ts).
 * - Escrita atômica: arquivo temporário na mesma pasta + `rename`.
 * - Toda escrita emite `muda` `{ recurso: "nota", id: caminho, op }` (o índice escuta esse evento e se atualiza) e,
 *   se o autor é você, marca a mudança para o
 *   commit agrupado. A escrita de uma execução entra no commit da execução (quem fecha a execução chama
 *   `ServicoGit.commitDaExecucao`).
 * - O observador (observador.ts) ignora as escritas daqui, por `foiProprio`.
 */

export interface ItemDaLixeira {
  id: string;
  caminho: string;
  nome: string;
  tipo: "nota" | "pasta";
  notas: number;
  excluidoEm: string;
}

export interface OpcoesDoCofre {
  raiz: () => string;
  eventos: Barramento;
  git: GitDoCofre;
}

const VOCE: Autor = { tipo: "voce" };

/** Dentro de `.lixeira/<id>/`: o `indice.json` do item e a subpasta com o que foi excluído. */
const PASTA_DO_ITEM = "item";

/** Datas do YAML sem aspas (`data: 2026-11-28`) chegam como `Date`; aqui viram texto de novo. */
function normalizarDatas(v: unknown): unknown {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return String(v);
    const iso = v.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso;
  }
  if (Array.isArray(v)) return v.map(normalizarDatas);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalizarDatas(x)]));
  return v;
}

const tira = (s: string) => s.replace(/\.md$/i, "");

/** O `CLAUDE.md` da raiz, sem diferenciar maiúsculas (no macOS e em `/mnt/c`, `claude.md` é o mesmo arquivo). */
export const ehClaudeDaRaiz = (rel: string) => rel.toLowerCase() === "claude.md";
/** Um `CLAUDE.md` de qualquer pasta, sem diferenciar maiúsculas. */
export const ehClaudeMd = (rel: string) => nomeDe(rel).toLowerCase() === "claude.md";

/**
 * O que não sai do lugar nem vai para a lixeira por fora do app dono: notas de app (salvo `mesmoAssim`), as pastas
 * fixas (`entrada/`, `ideias/`) e todo `CLAUDE.md` (com `estrutura`). A rota `/api/excluir` e a ferramenta
 * `mcp__lifeos__lixeira` passam pela mesma conferência (revisão de 30/11: a ferramenta pulava esta). Sem diferenciar
 * maiúsculas: no macOS e em `/mnt/c`, `Entrada/` é a mesma pasta que `entrada/`.
 */
export async function conferirMexer(
  cofre: { donoApp?(caminho: string): Promise<string | null> },
  rel: string,
  o: { estrutura?: boolean; mesmoAssim?: boolean } = {},
): Promise<void> {
  const dono = typeof cofre.donoApp === "function" ? await cofre.donoApp(rel) : null;
  if (dono && !o.mesmoAssim) throw new ErroDaPonte(403, "somente_leitura", `Esta nota é do app ${dono}: mude por lá ou peça ao Claude.`);
  if (o.estrutura) {
    const r = rel.replace(/\/+$/, "").toLowerCase();
    if (PASTAS_FIXAS.has(r)) {
      const qual = r === "entrada" ? "A caixa de entrada" : "A pasta ideias";
      throw new ErroDaPonte(403, "proibido", `${qual} é do sistema: não sai do lugar nem pode ser excluída. As notas dentro dela podem.`);
    }
    if (ehClaudeMd(rel)) throw new ErroDaPonte(403, "proibido", "O CLAUDE.md é as regras da pasta: ele não sai do lugar.");
  }
}

export class CofreDoDisco implements ServicoCofre {
  private proprios = new Map<string, { mtime: number | null; ate: number }>();
  private nomes: { porCaminho: Map<string, string>; porNome: Map<string, string[]> } | null = null;
  private montandoNomes: Promise<NonNullable<CofreDoDisco["nomes"]>> | null = null;
  private geracaoDosNomes = 0;
  private apps: Array<{ slug: string; pasta: string }> | null = null;

  constructor(private readonly op: OpcoesDoCofre) {}

  get raiz(): string {
    return this.op.raiz();
  }

  // ───────────────────────── caminhos ─────────────────────────

  resolver(caminho: string): string {
    this.exigirCofre();
    return resolverNoCofre(this.raiz, caminho).abs;
  }

  /** Normaliza e confere; devolve o caminho relativo (o "id" da nota). */
  relativo(caminho: string, opcoes: { lixeira?: boolean } = {}): string {
    this.exigirCofre();
    return resolverNoCofre(this.raiz, caminho, opcoes).rel;
  }

  private abs(rel: string): string {
    return rel ? join(this.raiz, ...rel.split("/")) : this.raiz;
  }

  private exigirCofre() {
    if (!existsSync(this.raiz)) {
      throw new ErroDaPonte(409, "sem_cofre", "Nenhum cofre configurado ainda. Abra a instalação para escolher a pasta.");
    }
  }

  async existe(caminho: string): Promise<boolean> {
    return existsSync(this.resolver(caminho));
  }

  // ───────────────────────── leitura ─────────────────────────

  async lerTexto(caminho: string): Promise<string> {
    return this.lerAbs(this.resolver(caminho));
  }

  private async lerAbs(abs: string): Promise<string> {
    try {
      return await readFile(abs, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") throw naoAchou("Essa nota não existe.");
      if ((e as NodeJS.ErrnoException).code === "EISDIR") throw new ErroDaPonte(400, "invalido", "Isso é uma pasta, não uma nota.");
      throw e;
    }
  }

  async lerNota(caminho: string): Promise<NotaLida> {
    this.exigirCofre();
    const { abs, rel } = resolverNoCofre(this.raiz, caminho); // conferido uma vez só
    const texto = await this.lerAbs(abs);
    const st = await stat(abs);
    return this.montarNota(rel, texto, st.mtimeMs);
  }

  private async montarNota(rel: string, texto: string, mtime: number): Promise<NotaLida> {
    const bruta = analisarNota(texto);
    const fm = normalizarDatas(bruta.fm) as Record<string, unknown>;
    let validacao = validarFrontmatter(fm);
    if (fm.__frontmatter_invalido) {
      validacao = { ok: false, tipo: "desconhecido", motivos: ["propriedades: o bloco de propriedades (YAML) não pôde ser lido"] };
      delete fm.__frontmatter_invalido;
    }
    const ligacoes = await this.resolverLigacoes(acharLigacoes(bruta.corpo));
    return { caminho: rel, fm, corpo: bruta.corpo, validacao, ligacoes, mtime, donoApp: await this.donoApp(rel) };
  }

  /**
   * As notas `.md` do cofre, por caminho e por nome (cache; cai a cada mudança). Quem chega enquanto o mapa está sendo
   * montado espera o mesmo (ler 1.378 tarefas em paralelo não pode virar 1.378 voltas pelo cofre inteiro).
   */
  private mapaDeNomes(): Promise<NonNullable<CofreDoDisco["nomes"]>> {
    if (this.nomes) return Promise.resolve(this.nomes);
    if (this.montandoNomes) return this.montandoNomes;
    const p = this.montarMapaDeNomes().finally(() => {
      if (this.montandoNomes === p) this.montandoNomes = null;
    });
    this.montandoNomes = p;
    return p;
  }

  private async montarMapaDeNomes() {
    const geracao = this.geracaoDosNomes;
    const todos = await this.listar("", { recursivo: true, extensao: ".md" });
    const porNome = new Map<string, string[]>();
    for (const c of todos) {
      const n = tira(nomeDe(c)).toLowerCase();
      porNome.set(n, [...(porNome.get(n) ?? []), c]);
    }
    for (const lista of porNome.values()) lista.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
    const nomes = { porCaminho: new Map(todos.map((c) => [c.toLowerCase(), c])), porNome };
    // algo mudou enquanto a volta andava: este mapa serve a quem esperava, mas não fica no cache
    if (geracao === this.geracaoDosNomes) this.nomes = nomes;
    return nomes;
  }

  /** `[[alvo]]` → caminho da nota (como o Obsidian: caminho inteiro, senão o nome mais raso). */
  async resolverLigacao(alvo: string): Promise<string | null> {
    const mapa = await this.mapaDeNomes();
    const limpo = tira(alvo.trim().replace(/^\/+/, ""));
    const exato = mapa.porCaminho.get(`${limpo}.md`.toLowerCase());
    if (exato) return exato;
    if (limpo.includes("/")) return null;
    return mapa.porNome.get(limpo.toLowerCase())?.[0] ?? null;
  }

  private async resolverLigacoes(alvos: string[]): Promise<string[]> {
    const r: string[] = [];
    for (const a of alvos) r.push((await this.resolverLigacao(a)) ?? a);
    return [...new Set(r)];
  }

  async listar(pasta: string, opcoes: { recursivo?: boolean; extensao?: string } = {}): Promise<string[]> {
    const base = this.relativo(pasta);
    const saida: string[] = [];
    const andar = async (rel: string) => {
      let itens: import("node:fs").Dirent[];
      try {
        itens = await readdir(this.abs(rel), { withFileTypes: true });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT" || (e as NodeJS.ErrnoException).code === "ENOTDIR") return;
        throw e;
      }
      for (const it of itens) {
        const filho = juntar(rel, it.name);
        if (ehIgnorado(filho) || it.name.startsWith(".")) continue;
        if (it.isDirectory()) {
          if (opcoes.recursivo) await andar(filho);
        } else if (it.isFile() && (!opcoes.extensao || it.name.toLowerCase().endsWith(opcoes.extensao.toLowerCase()))) {
          saida.push(filho);
        }
      }
    };
    await andar(base);
    return saida.sort();
  }

  // ───────────────────────── apps ─────────────────────────

  /** Os apps do cofre (`.lifeos/apps/<slug>/app.yaml` com `pasta:`). Cache; cai quando algo em `.lifeos/apps` muda. */
  async appsDoCofre(): Promise<Array<{ slug: string; pasta: string }>> {
    if (this.apps) return this.apps;
    const lista: Array<{ slug: string; pasta: string }> = [];
    const pastaApps = join(this.raiz, ".lifeos", "apps");
    let slugs: string[] = [];
    try {
      slugs = (await readdir(pastaApps, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      /* sem apps */
    }
    for (const s of slugs) {
      try {
        const yaml = await readFile(join(pastaApps, s, "app.yaml"), "utf8");
        const { fm } = analisarNota(`---\n${yaml}\n---\n`);
        const pastas = Array.isArray(fm.pasta) ? fm.pasta : [fm.pasta];
        for (const p of pastas) {
          if (typeof p !== "string" || !p.trim()) continue;
          try {
            lista.push({ slug: typeof fm.slug === "string" ? fm.slug : s, pasta: normalizar(p.trim()) });
          } catch {
            /* pasta inválida no manifesto: ignora */
          }
        }
      } catch {
        /* app sem manifesto legível */
      }
    }
    this.apps = lista;
    return lista;
  }

  /** O app dono da nota, ou null. O `CLAUDE.md` da pasta do app não é do app (abre como nota comum). */
  async donoApp(caminho: string): Promise<string | null> {
    const rel = normalizar(caminho);
    for (const a of await this.appsDoCofre()) {
      if (!a.pasta) continue;
      if (rel === a.pasta || rel.startsWith(a.pasta + "/")) {
        if (rel === `${a.pasta}/CLAUDE.md`) return null;
        return a.slug;
      }
    }
    return null;
  }

  /** Os apps cuja pasta é `rel` ou fica dentro dela (sem diferenciar maiúsculas). */
  async appsEm(rel: string): Promise<string[]> {
    const r = normalizar(rel).toLowerCase();
    const slugs = new Set<string>();
    for (const a of await this.appsDoCofre()) {
      const p = a.pasta.toLowerCase();
      if (p && (!r || p === r || p.startsWith(r + "/"))) slugs.add(a.slug);
    }
    return [...slugs];
  }

  /** Uma pasta que é (ou contém) a pasta de um app não sai do lugar nem vai para a lixeira: as notas do app iriam junto. */
  private async conferirPastaDeApp(rel: string, acao: "movida" | "excluída") {
    const apps = await this.appsEm(rel);
    if (!apps.length) return;
    const quais = apps.join(", ");
    throw new ErroDaPonte(
      403,
      "somente_leitura",
      `A pasta ${rel} tem as notas do app ${quais}: ela não pode ser ${acao}. Mude o app por lá ou peça ao Claude.`,
    );
  }

  // ───────────────────────── escrita ─────────────────────────

  /** O observador pergunta: esta mudança fui eu que fiz? */
  foiProprio(rel: string, mtime: number | null): boolean {
    const p = this.proprios.get(rel);
    if (!p) return false;
    if (Date.now() > p.ate) {
      this.proprios.delete(rel);
      return false;
    }
    return p.mtime === mtime || (p.mtime !== null && mtime !== null && Math.abs(p.mtime - mtime) < 1);
  }

  private async marcarProprio(rel: string) {
    let mtime: number | null = null;
    try {
      const st = await stat(this.abs(rel));
      mtime = st.isDirectory() ? null : st.mtimeMs;
    } catch {
      /* removido */
    }
    this.proprios.set(rel, { mtime, ate: Date.now() + 3000 });
    if (this.proprios.size > 5000) {
      const agora = Date.now();
      for (const [k, v] of this.proprios) if (v.ate < agora) this.proprios.delete(k);
    }
  }

  /** Avisa que algo mudou (por aqui ou de fora): limpa os caches certos. */
  invalidar(rel: string) {
    // o mapa de nomes é só das notas `.md`: gravar um JSON, CSV ou YAML (preferências, extrato, registro) não o muda
    if (!/\.(json|jsonl|csv|ya?ml)$/i.test(rel)) {
      this.nomes = null;
      this.montandoNomes = null;
      this.geracaoDosNomes++;
    }
    if (rel === ".lifeos" || rel.startsWith(".lifeos/apps") || rel === ".lifeos/apps") this.apps = null;
  }

  private async gravarAtomico(rel: string, texto: string) {
    const abs = this.abs(rel);
    await mkdir(dirname(abs), { recursive: true });
    const tmp = join(dirname(abs), `.${nomeDe(rel)}.lifeos-tmp-${randomBytes(4).toString("hex")}`);
    try {
      await writeFile(tmp, texto, "utf8");
      await rename(tmp, abs);
    } catch (e) {
      await rm(tmp, { force: true });
      if ((e as NodeJS.ErrnoException).code === "EISDIR") throw conflito("Já existe uma pasta com esse nome.");
      throw e;
    }
  }

  private depoisDeMudar(rel: string, op: Operacao, autor: Autor, resumo: string, dado?: unknown) {
    this.invalidar(rel);
    this.op.eventos.mudou({ recurso: "nota", id: rel, op, dado });
    if (autor.tipo === "voce") this.op.git.marcarMudancaDoUsuario(rel, resumo);
  }

  async gravarNota(caminho: string, nota: { fm: Record<string, unknown>; corpo: string }, autor: Autor = VOCE): Promise<NotaLida> {
    const rel = this.relativo(caminho);
    if (!rel) throw new ErroDaPonte(400, "invalido", "Diga o caminho da nota.");
    const existia = existsSync(this.abs(rel));
    const fm = normalizarDatas(nota.fm ?? {}) as Record<string, unknown>;
    const texto = escreverNota({ fm, corpo: nota.corpo ?? "" });
    await this.gravarAtomico(rel, texto);
    await this.marcarProprio(rel);
    this.invalidar(rel);
    const st = await stat(this.abs(rel));
    const lida = await this.montarNota(rel, texto, st.mtimeMs);
    const resumo = `${existia ? "editei" : "criei"} ${tira(rel)}`;
    const { corpo: _corpo, ...semCorpo } = lida;
    this.depoisDeMudar(rel, existia ? "mudou" : "criou", autor, resumo, semCorpo);
    return lida;
  }

  async gravarTexto(caminho: string, texto: string, autor: Autor = VOCE): Promise<void> {
    const rel = this.relativo(caminho);
    if (!rel) throw new ErroDaPonte(400, "invalido", "Diga o caminho do arquivo.");
    const existia = existsSync(this.abs(rel));
    await this.gravarAtomico(rel, texto);
    await this.marcarProprio(rel);
    this.depoisDeMudar(rel, existia ? "mudou" : "criou", autor, `${existia ? "editei" : "criei"} ${rel}`);
  }

  async acrescentarLinha(caminho: string, obj: unknown, autor: Autor = VOCE): Promise<void> {
    const rel = this.relativo(caminho);
    const abs = this.abs(rel);
    await mkdir(dirname(abs), { recursive: true });
    const existia = existsSync(abs);
    let prefixo = "";
    if (existia) {
      const atual = await readFile(abs, "utf8");
      if (atual && !atual.endsWith("\n")) prefixo = "\n";
    }
    await appendFile(abs, prefixo + JSON.stringify(obj) + "\n", "utf8");
    await this.marcarProprio(rel);
    this.depoisDeMudar(rel, existia ? "mudou" : "criou", autor, `registrei em ${rel}`);
  }

  /** Cria uma pasta (com o `CLAUDE.md` dentro: uma pasta existe enquanto tem um arquivo). */
  async criarPasta(caminho: string, autor: Autor = VOCE): Promise<{ caminho: string; claude: string }> {
    const rel = this.relativo(caminho);
    if (!rel) throw new ErroDaPonte(400, "invalido", "Diga o nome da pasta.");
    if (existsSync(this.abs(rel))) throw conflito(`Já existe uma pasta ${nomeDe(rel)} em ${pastaDe(rel) || "Notas"}.`);
    await mkdir(this.abs(rel), { recursive: true });
    await this.marcarProprio(rel);
    const claude = `${rel}/CLAUDE.md`;
    const texto = `# ${nomeDe(rel)}\n\nAs regras que o Claude segue nesta pasta, se você quiser escrever alguma.\n`;
    await this.gravarAtomico(claude, texto);
    await this.marcarProprio(claude);
    this.depoisDeMudar(claude, "criou", autor, `criei a pasta ${rel}`);
    return { caminho: rel, claude };
  }

  // ───────────────────────── mover ─────────────────────────

  async mover(de: string, para: string, autor: Autor = VOCE): Promise<{ reescritas: string[] }> {
    const origem = this.relativo(de);
    const destino = this.relativo(para);
    if (!origem || !destino) throw new ErroDaPonte(400, "invalido", "Diga o que mover e para onde.");
    if (origem === destino) return { reescritas: [] };
    if (!existsSync(this.abs(origem))) throw naoAchou("O que você quer mover não existe mais.");
    if (destino.startsWith(origem + "/")) throw new ErroDaPonte(400, "invalido", "Uma pasta não pode ir para dentro dela mesma.");
    if (ehClaudeDaRaiz(origem) || ehClaudeDaRaiz(destino)) {
      throw new ErroDaPonte(403, "proibido", "O CLAUDE.md da raiz é o que o Claude sabe sobre você: ele não sai do lugar.");
    }
    const stOrigem = await stat(this.abs(origem));
    const ehPasta = stOrigem.isDirectory();
    if (ehPasta) await this.conferirPastaDeApp(origem, "movida");
    // só a caixa mudou num disco que não diferencia maiúsculas (macOS, /mnt/c): o destino "existe", mas é o mesmo
    // arquivo. Num disco que diferencia, `Plano.md` e `plano.md` são duas notas: aí é conflito.
    const stDestino = await stat(this.abs(destino)).catch(() => null);
    if (stDestino && !(stDestino.ino === stOrigem.ino && stDestino.dev === stOrigem.dev)) {
      throw conflito(`Já existe uma ${ehPasta ? "pasta" : "nota"} ${nomeDe(destino)} em ${pastaDe(destino) || "a raiz do cofre"}.`);
    }

    // o que muda de caminho: a nota, ou cada nota da pasta
    const mapa = new Map<string, string>();
    if (ehPasta) {
      for (const c of await this.listarTudo(origem)) mapa.set(c, destino + c.slice(origem.length));
    } else {
      mapa.set(origem, destino);
    }

    // quem aponta para o que vai mudar (decidido antes de mover, com as notas de agora)
    const aReescrever = await this.planejarReescrita(mapa);

    await mkdir(dirname(this.abs(destino)), { recursive: true });
    await rename(this.abs(origem), this.abs(destino));
    for (const [velho, novo] of mapa) {
      await this.marcarProprio(velho);
      await this.marcarProprio(novo);
    }
    await this.marcarProprio(origem);
    await this.marcarProprio(destino);

    const reescritas = await this.aplicarReescrita(aReescrever);

    // eventos, índice e o commit (único) do usuário
    const resumo = `movi ${origem} para ${destino}`;
    this.invalidar(origem);
    this.invalidar(destino);
    for (const [velho, novo] of mapa) {
      this.depoisDeMudar(velho, "removeu", autor, resumo);
      this.depoisDeMudar(novo, "criou", autor, resumo, { de: velho });
    }
    if (ehPasta && autor.tipo === "voce") {
      this.op.git.marcarMudancaDoUsuario(origem, resumo);
      this.op.git.marcarMudancaDoUsuario(destino, resumo);
    }
    for (const c of reescritas) if (![...mapa.values()].includes(c)) this.depoisDeMudar(c, "mudou", autor, resumo);
    if (autor.tipo === "voce") await this.op.git.descarregar();
    return { reescritas };
  }

  /**
   * As notas com ligações que deixariam de apontar para a mesma nota depois de `mapa` (velho → novo), e como trocar
   * cada uma. A resolução é a do índice (`Resolvedor`): caminho inteiro, pasta relativa, fim de caminho e só o nome,
   * sem diferenciar maiúsculas e em NFC. Cada ocorrência é decidida sozinha: a que resolve para o que mudou de lugar
   * vai para o caminho novo; `[[casa]]` que aponta para `casa.md` fica, mesmo que `projetos/casa.md` mude de lugar. O texto não vai no plano: `aplicarReescrita` relê cada nota
   * logo antes de gravar, para não perder o que a pessoa salvou no meio.
   *
   * `notasMudam: false` (juntar duplicatas): nada muda de lugar no disco; só as ligações passam de `velho` a `novo`.
   */
  private async planejarReescrita(mapa: Map<string, string>, op: { notasMudam?: boolean } = {}): Promise<PlanoDeReescrita[]> {
    const notasMudam = op.notasMudam ?? true;
    const todas = await this.listar("", { recursivo: true });
    const notas = todas.filter(ehNotaDoIndice);
    const novoDe = new Map([...mapa].map(([velho, novo]) => [chaveDeComparar(velho), novo]));
    const depoisDe = (c: string) => novoDe.get(chaveDeComparar(c)) ?? c;
    const antes = new Resolvedor();
    const depois = new Resolvedor();
    for (const c of notas) {
      antes.adicionar(c);
      depois.adicionar(depoisDe(c));
    }
    if (!notasMudam) for (const velho of mapa.keys()) depois.remover(velho);

    const saida: PlanoDeReescrita[] = [];
    for (const c of notas) {
      if (!/\.md$/i.test(c)) continue;
      if (!notasMudam && novoDe.has(chaveDeComparar(c))) continue; // a que sai (juntar duplicatas) não se reescreve
      const texto = await readFile(this.abs(c), "utf8").catch(() => "");
      if (!texto.includes("[[") && !/^de:/m.test(texto)) continue;
      const c2 = notasMudam ? depoisDe(c) : c;
      const trocar = (alvo: string): string | null => {
        const era = antes.resolver(c, chaveDoAlvo(c, alvo));
        if (!era) return null;
        const vai = depoisDe(era);
        // aponta para o que mudou de lugar: vai para o caminho novo inteiro
        if (vai !== era) return tira(vai);
        // aponta para uma nota que fica, mas a ligação passaria a achar outra (a nota que liga mudou de pasta, ou a
        // movida tomou o nome): vai para o caminho inteiro da que fica
        const sera = depois.resolver(c2, chaveDoAlvo(c2, alvo));
        if (sera !== null && chaveDeComparar(sera) === chaveDeComparar(era)) return null;
        return tira(era);
      };
      const r = reescreverNota(texto, trocar);
      if (r !== null) saida.push({ caminho: c2, trocar });
    }
    return saida;
  }

  /** Relê cada nota do plano e grava a versão com as ligações trocadas. Devolve as que mudaram. */
  private async aplicarReescrita(plano: PlanoDeReescrita[]): Promise<string[]> {
    const gravadas: string[] = [];
    for (const r of plano) {
      const texto = await readFile(this.abs(r.caminho), "utf8").catch(() => null);
      if (texto === null) continue;
      const novo = reescreverNota(texto, r.trocar);
      if (novo === null) continue;
      await this.gravarAtomico(r.caminho, novo);
      await this.marcarProprio(r.caminho);
      gravadas.push(r.caminho);
    }
    return gravadas;
  }

  /** Faz as ligações para `de` apontarem para `para` (juntar duplicatas). Devolve as notas reescritas. */
  async redirecionarLigacoes(de: string, para: string, autor: Autor = VOCE): Promise<string[]> {
    const origem = this.relativo(de);
    const destino = this.relativo(para);
    const plano = await this.planejarReescrita(new Map([[origem, destino]]), { notasMudam: false });
    const gravadas = await this.aplicarReescrita(plano);
    for (const c of gravadas) this.depoisDeMudar(c, "mudou", autor, `apontei as ligações de ${tira(origem)} para ${tira(destino)}`);
    return gravadas;
  }

  /** Todos os arquivos de uma pasta (inclusive os que começam com ponto). */
  private async listarTudo(pasta: string): Promise<string[]> {
    const saida: string[] = [];
    const andar = async (rel: string) => {
      for (const it of await readdir(this.abs(rel), { withFileTypes: true })) {
        const filho = juntar(rel, it.name);
        if (it.isDirectory()) await andar(filho);
        else saida.push(filho);
      }
    };
    await andar(pasta);
    return saida;
  }

  // ───────────────────────── lixeira ─────────────────────────

  async excluir(caminho: string, autor: Autor = VOCE): Promise<{ idLixeira: string }> {
    const rel = this.relativo(caminho);
    if (!rel) throw new ErroDaPonte(403, "proibido", "A raiz do cofre não pode ser excluída.");
    if (ehClaudeDaRaiz(rel)) {
      throw new ErroDaPonte(403, "proibido", "O CLAUDE.md da raiz é o que o Claude sabe sobre você: ele não pode ser excluído.");
    }
    const abs = this.abs(rel);
    if (!existsSync(abs)) throw naoAchou("Essa nota não existe mais.");
    const ehPasta = (await stat(abs)).isDirectory();
    if (ehPasta) await this.conferirPastaDeApp(rel, "excluída");
    const arquivos = ehPasta ? await this.listarTudo(rel) : [rel];
    const id = `${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${randomBytes(3).toString("hex")}`;
    const pastaDoItem = join(this.raiz, PASTA_LIXEIRA, id);
    await mkdir(pastaDoItem, { recursive: true });
    const item: ItemDaLixeira = {
      id,
      caminho: rel,
      nome: nomeDe(rel),
      tipo: ehPasta ? "pasta" : "nota",
      notas: arquivos.filter((a) => /\.md$/i.test(a)).length,
      excluidoEm: new Date().toISOString(),
    };
    // o item numa subpasta própria: um arquivo chamado `indice.json` não cai por cima do índice do item
    await mkdir(join(pastaDoItem, PASTA_DO_ITEM), { recursive: true });
    await rename(abs, join(pastaDoItem, PASTA_DO_ITEM, nomeDe(rel)));
    await writeFile(join(pastaDoItem, "indice.json"), JSON.stringify(item, null, 2) + "\n", "utf8");
    for (const a of arquivos) await this.marcarProprio(a);
    await this.marcarProprio(rel);
    const resumo = `excluí ${rel} (foi para a lixeira)`;
    for (const a of arquivos) this.depoisDeMudar(a, "removeu", autor, resumo);
    if (ehPasta && autor.tipo === "voce") this.op.git.marcarMudancaDoUsuario(rel, resumo);
    this.op.eventos.mudou({ recurso: "lixeira", id, op: "criou", dado: item });
    return { idLixeira: id };
  }

  async listarLixeira(): Promise<ItemDaLixeira[]> {
    this.exigirCofre();
    const pasta = join(this.raiz, PASTA_LIXEIRA);
    let ids: string[] = [];
    try {
      ids = (await readdir(pasta, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      return [];
    }
    const itens: ItemDaLixeira[] = [];
    for (const id of ids) {
      try {
        itens.push({ ...(JSON.parse(await readFile(join(pasta, id, "indice.json"), "utf8")) as ItemDaLixeira), id });
      } catch {
        /* item sem índice: fica de fora */
      }
    }
    return itens.sort((a, b) => b.excluidoEm.localeCompare(a.excluidoEm));
  }

  async restaurar(idLixeira: string, autor: Autor = VOCE): Promise<{ caminho: string }> {
    this.exigirCofre();
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(idLixeira)) throw new ErroDaPonte(400, "invalido", "Item da lixeira inválido.");
    const pastaDoItem = join(this.raiz, PASTA_LIXEIRA, idLixeira);
    let item: ItemDaLixeira;
    try {
      item = JSON.parse(await readFile(join(pastaDoItem, "indice.json"), "utf8")) as ItemDaLixeira;
    } catch {
      throw naoAchou("Esse item não está mais na lixeira.");
    }
    const original = this.relativo(item.caminho);
    // o formato de agora (`<id>/item/<nome>`) e o antigo (`<id>/<nome>`, ao lado do `indice.json`)
    const guardado = [join(pastaDoItem, PASTA_DO_ITEM, nomeDe(original)), join(pastaDoItem, nomeDe(original))].find((g) => existsSync(g));
    if (!guardado) throw naoAchou("Esse item não está mais na lixeira.");
    const destino = this.livre(original);
    await mkdir(dirname(this.abs(destino)), { recursive: true });
    await rename(guardado, this.abs(destino));
    await rm(pastaDoItem, { recursive: true, force: true });
    const ehPasta = (await stat(this.abs(destino))).isDirectory();
    const arquivos = ehPasta ? await this.listarTudo(destino) : [destino];
    for (const a of arquivos) await this.marcarProprio(a);
    await this.marcarProprio(destino);
    const resumo = `restaurei ${destino} da lixeira`;
    for (const a of arquivos) this.depoisDeMudar(a, "criou", autor, resumo);
    if (ehPasta && autor.tipo === "voce") this.op.git.marcarMudancaDoUsuario(destino, resumo);
    this.op.eventos.mudou({ recurso: "lixeira", id: idLixeira, op: "removeu" });
    return { caminho: destino };
  }

  /** O caminho, ou o mesmo com sufixo (`nota-2.md`, `nota-3.md`…) se já estiver ocupado. */
  livre(rel: string): string {
    if (!existsSync(this.abs(rel))) return rel;
    const pasta = pastaDe(rel);
    const nome = nomeDe(rel);
    const m = nome.match(/^(.*?)(\.[^.]+)?$/);
    const base = m?.[1] || nome;
    const ext = m?.[2] ?? "";
    for (let i = 2; ; i++) {
      const c = juntar(pasta, `${base}-${i}${ext}`);
      if (!existsSync(this.abs(c))) return c;
    }
  }
}

interface PlanoDeReescrita {
  /** Onde a nota está depois de mover. */
  caminho: string;
  /** O alvo novo de uma ligação (sem `.md`), ou null para deixar como está. */
  trocar: (alvo: string) => string | null;
}

/** Para comparar caminhos: NFC e sem diferenciar maiúsculas (como as chaves do índice). */
const chaveDeComparar = (c: string) => c.normalize("NFC").toLowerCase();

/**
 * O texto da nota com as ligações trocadas (no corpo e nas propriedades), ou null se nada muda. Frontmatter quebrado
 * não se reescreve (gravar perderia o que a pessoa escreveu nele).
 */
function reescreverNota(texto: string, trocar: (alvo: string) => string | null): string | null {
  const bruta = analisarNota(texto);
  if (bruta.fm.__frontmatter_invalido) return null;
  const corpo = reescreverLigacoesCom(bruta.corpo, trocar);
  const fm = reescreverNoFm(bruta.fm, trocar);
  if (corpo === bruta.corpo && fm === bruta.fm) return null;
  return escreverNota({ fm: normalizarDatas(fm) as Record<string, unknown>, corpo });
}

/**
 * Reescreve ligações em propriedades de texto (`relacionada: "[[x]]"`, listas de ligações) e, num artefato, as notas
 * de origem (`de: [financas/2026-11.md]`, sem colchetes, que o índice também lê como ligação).
 */
function reescreverNoFm(fm: Record<string, unknown>, trocar: (alvo: string) => string | null): Record<string, unknown> {
  let mudou = false;
  const troca = (v: unknown, k: string): unknown => {
    if (typeof v === "string" && v.includes("[[")) {
      const n = reescreverLigacoesCom(v, trocar);
      if (n !== v) mudou = true;
      return n;
    }
    if (typeof v === "string" && k === "de" && fm.tipo === "artefato" && v.trim()) {
      const novo = trocar(v.trim());
      if (novo === null) return v;
      mudou = true;
      return /\.md$/i.test(v.trim()) ? `${novo}.md` : novo;
    }
    if (Array.isArray(v)) return v.map((x) => troca(x, k));
    return v;
  };
  const novo = Object.fromEntries(Object.entries(fm).map(([k, v]) => [k, troca(v, k)]));
  return mudou ? novo : fm;
}
