import { readdirSync } from "node:fs";
import { lstat, readdir, readFile, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { ServicoIndice } from "../contrato/servicos.ts";
import { transacao, type Banco } from "../db/index.ts";
import {
  IGNORADAS,
  REGISTROS_FIXOS,
  chaveDoAlvo,
  componenteDe,
  ehNota,
  ignorado,
  lerComponente,
  lerNota,
  normalizarCaminho,
  propriedadesDe,
  ultimoPedaco,
  type ComponenteDoIndice,
  type NotaDoIndice,
  type Propriedade,
} from "./ler.ts";
import { Resolvedor } from "./resolver.ts";
import { escaparHtml, linhasComTermos, termosDe } from "./texto.ts";

/**
 * O índice do cofre no SQLite (prompt §3.3 e §4.2): a árvore e as propriedades, a busca FTS5, as ligações (de ida e
 * de volta, com as quebradas), o grafo e a galáxia. É cache: `reindexar()` refaz tudo a partir dos arquivos.
 *
 * Lê o disco direto (`fs` + `analisarNota`), sem depender do serviço do cofre. Toda escrita passa por uma fila, para
 * um `atualizar` não se cruzar com um `reindexar`.
 */

/** Suba quando o que se grava por nota mudar: a ponte reindexa sozinha ao ligar. */
export const VERSAO_DO_INDICE = "1";

export type Gaveta = "notas" | "artefatos" | "registros" | "raiz";

export interface FiltrosDaBusca {
  tipo?: string;
  tag?: string;
  pasta?: string;
  de?: string;
  ate?: string;
  dominio?: string;
  gaveta?: string;
  limite?: number;
}

export interface ResultadoDaBusca {
  caminho: string;
  titulo: string;
  trecho: string;
  tipo: string;
  pasta: string;
  gaveta: string;
  tags: string[];
  quando: number;
  /** Até três linhas do corpo onde o termo aparece, com `<mark>` (já escapadas). */
  linhas: string[];
}

/** Um arquivo na forma de `ARQUIVOS` do protótipo (`dados/memoria.js`), sem o texto. */
export interface ArquivoDaArvore {
  c: string;
  titulo: string;
  tipo: string;
  gaveta: Gaveta;
  props: Propriedade[];
  tags: string[];
  quando: number;
  bytes: number;
  linhas: number;
  valida: boolean;
  motivos?: string[];
}

const GAVETAS: Array<[Exclude<Gaveta, "raiz">, string, string]> = [
  ["notas", "Notas", "a sua estrutura: pastas e subpastas do seu jeito, e as ideias que amadurecem"],
  ["artefatos", "Artefatos", "objetos prontos feitos das notas"],
  ["registros", "Registros", "o dado das telas: uma nota por dia, por gasto, por treino"],
];
/** Vêm sempre primeiro em Notas, nesta ordem (`docs/07-memoria.md` §4.3). */
const FIXAS = ["entrada", "ideias"];

/** As partes nativas do LifeOS com pasta de registros: na galáxia, são apps (`paginas/_widgets.js`). */
const APPS_NATIVOS: Array<{ nome: string; rota: string; desc: string; pastas: string[] }> = [
  { nome: "Agenda", rota: "agenda", desc: "Calendário, tarefas, hábitos e foco", pastas: ["agenda", "hoje", "habitos", "tarefas", "foco"] },
  { nome: "E-mail", rota: "email", desc: "A caixa, com a triagem e os rascunhos do Claude", pastas: ["email"] },
  { nome: "Diário", rota: "diario", desc: "Uma pergunta por dia e o seu humor", pastas: ["diario"] },
  { nome: "Entregas", rota: "entregas", desc: "O que o Claude deixou pronto para você", pastas: ["entregas"] },
];
const NOMES_PASTA: Record<string, string> = {
  entrada: "Caixa de entrada", ideias: "Ideias", leituras: "Leituras", pessoas: "Pessoas", casa: "Casa", trabalho: "Trabalho", viagens: "Viagens",
};
const LUAS_POR_APP = 600;

const RE_ARTEFATO = /^artefatos\/([^/]+)\/artefato\.md$/;
const colador = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
const json = <T>(s: unknown, padrao: T): T => {
  try {
    return typeof s === "string" ? (JSON.parse(s) as T) : padrao;
  } catch {
    return padrao;
  }
};

type Linha = Record<string, unknown>;

export class IndiceDoCofre implements ServicoIndice {
  private readonly raizDe: () => string;
  /** A raiz é lida a cada uso: a instalação pode trocar a pasta do cofre com a ponte no ar. */
  get raiz(): string {
    return resolve(this.raizDe());
  }
  private resolvedor = new Resolvedor();
  private resolvedorPronto = false;
  private pastasDeApps: Set<string> | null = null;
  private fila: Promise<unknown> = Promise.resolve();
  private fechado = false;

  constructor(
    private readonly db: Banco,
    raiz: string | (() => string),
    /** O fuso da config (`ctx.config.fuso`): a data de uma nota sem `data:` sai do `mtime` nele. */
    private readonly fuso: () => string | undefined = () => undefined,
  ) {
    this.raizDe = typeof raiz === "string" ? () => raiz : raiz;
  }

  // ================================================================ escrita

  async reindexar(): Promise<{ notas: number; ms: number }> {
    return this.emFila(async () => {
      const t0 = performance.now();
      const { notas: caminhos, componentes: comps } = await this.varrer("");
      const notas = await lerEmLotes(caminhos, (c) => this.lerNotaDoDisco(c));
      const componentes = await lerEmLotes(comps, (c) => this.lerComponenteDoDisco(c));
      transacao(this.db, () => {
        for (const t of ["indice_notas", "indice_tags", "indice_ligacoes", "indice_fts", "indice_componentes"]) this.db.exec(`DELETE FROM ${t}`);
        for (const k of componentes) if (k) this.gravarComponente(k);
        this.pastasDeApps = null;
        this.resolvedor.limpar();
        const validas = notas.filter((n): n is NotaDoIndice => !!n);
        for (const n of validas) this.resolvedor.adicionar(n.caminho);
        this.resolvedorPronto = true;
        for (const n of validas) this.gravarNota(n);
        this.db.prepare("INSERT INTO meta (chave, valor) VALUES ('versao_indice', ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor").run(VERSAO_DO_INDICE);
      });
      return { notas: this.contar(), ms: Math.round(performance.now() - t0) };
    });
  }

  /** Reindexa um arquivo (ou uma pasta inteira). Se ele não existe mais, sai do índice. */
  async atualizar(caminho: string): Promise<void> {
    const c = this.relativo(caminho);
    if (c === null) return;
    return this.emFila(async () => {
      // um link simbólico no caminho (o próprio arquivo ou uma pasta acima) pode apontar para fora: fica de fora,
      // como na varredura
      const info = (await this.passaPorLink(c)) ? null : await lstat(join(this.raiz, c)).catch(() => null);
      if (!info) return this.removerJa(c);
      if (info.isDirectory()) {
        const achados = await this.varrer(c);
        const noDisco = new Set([...achados.notas, ...achados.componentes]);
        for (const velho of this.indexadosEm(c)) if (!noDisco.has(velho)) this.removerJa(velho);
        for (const n of achados.notas) await this.atualizarArquivo(n);
        for (const k of achados.componentes) await this.atualizarArquivo(k);
        return;
      }
      if (info.isFile()) await this.atualizarArquivo(c);
    });
  }

  async remover(caminho: string): Promise<void> {
    const c = this.relativo(caminho);
    if (c === null) return;
    return this.emFila(async () => this.removerJa(c));
  }

  /** Espera a fila esvaziar e recusa escritas novas (a ponte vai fechar o banco). */
  async fechar() {
    this.fechado = true;
    await this.fila.catch(() => {});
  }

  /** Ao ligar a ponte: reindexa se o índice está vazio ou foi feito por outra versão. */
  async prepararNoInicio(): Promise<{ notas: number; ms: number } | null> {
    const versao = (this.db.prepare("SELECT valor FROM meta WHERE chave = 'versao_indice'").get() as Linha | undefined)?.valor;
    if (versao === VERSAO_DO_INDICE && this.contar() > 0) return null;
    return this.reindexar();
  }

  private emFila<T>(f: () => Promise<T>): Promise<T> {
    if (this.fechado) return Promise.resolve(undefined as T);
    const p = this.fila.then(f);
    this.fila = p.catch(() => {});
    return p;
  }

  /** O caminho relativo à raiz, com `/`; `null` se sai do cofre ou é de uma pasta ignorada. */
  private relativo(caminho: string): string | null {
    let c = caminho;
    if (isAbsolute(c)) c = relative(this.raiz, c);
    c = normalizarCaminho(c);
    if (!c || c.split("/").some((s) => s === ".." || s === ".") || ignorado(c)) return null;
    return c;
  }

  private async atualizarArquivo(c: string) {
    if (ehNota(c)) {
      const n = await this.lerNotaDoDisco(c);
      if (!n) return this.removerJa(c);
      this.garantirResolvedor();
      transacao(this.db, () => {
        const nova = !this.db.prepare("SELECT 1 FROM indice_notas WHERE caminho = ?").get(c);
        if (nova) this.resolvedor.adicionar(c);
        this.gravarNota(n);
        if (nova) this.reresolver(n.nome);
      });
      return;
    }
    const tipo = componenteDe(c);
    if (!tipo) return;
    const k = await this.lerComponenteDoDisco(c);
    if (!k) return this.removerJa(c);
    transacao(this.db, () => {
      this.gravarComponente(k);
      if (k.tipo === "app") this.recalcularGavetas();
    });
  }

  private removerJa(c: string) {
    this.garantirResolvedor();
    transacao(this.db, () => {
      let app = false;
      for (const k of this.db.prepare("SELECT caminho, tipo FROM indice_componentes WHERE caminho = ? OR substr(caminho, 1, ?) = ?").all(c, c.length + 1, c + "/") as Linha[]) {
        this.db.prepare("DELETE FROM indice_componentes WHERE caminho = ?").run(k.caminho as string);
        if (k.tipo === "app") app = true;
      }
      const notas = this.db.prepare("SELECT id, caminho, nome FROM indice_notas WHERE caminho = ? OR substr(caminho, 1, ?) = ?").all(c, c.length + 1, c + "/") as Linha[];
      const nomes = new Set<string>();
      for (const n of notas) {
        const caminho = n.caminho as string;
        this.db.prepare("DELETE FROM indice_notas WHERE id = ?").run(n.id as number);
        this.db.prepare("DELETE FROM indice_fts WHERE rowid = ?").run(n.id as number);
        this.db.prepare("DELETE FROM indice_tags WHERE caminho = ?").run(caminho);
        this.db.prepare("DELETE FROM indice_ligacoes WHERE de = ?").run(caminho);
        this.resolvedor.remover(caminho);
        nomes.add(n.nome as string);
      }
      for (const nome of nomes) this.reresolver(nome);
      if (app) this.recalcularGavetas();
    });
  }

  private indexadosEm(pasta: string): string[] {
    const sql = (t: string) => `SELECT caminho FROM ${t} WHERE substr(caminho, 1, ?) = ?`;
    return [...(this.db.prepare(sql("indice_notas")).all(pasta.length + 1, pasta + "/") as Linha[]), ...(this.db.prepare(sql("indice_componentes")).all(pasta.length + 1, pasta + "/") as Linha[])].map(
      (r) => r.caminho as string,
    );
  }

  private garantirResolvedor() {
    if (this.resolvedorPronto) return;
    this.resolvedor.limpar();
    for (const r of this.db.prepare("SELECT caminho FROM indice_notas").all() as Linha[]) this.resolvedor.adicionar(r.caminho as string);
    this.resolvedorPronto = true;
  }

  /** Uma nota entrou ou saiu: as ligações que terminam com o nome dela podem mudar de destino. */
  private reresolver(nome: string) {
    const mudar = this.db.prepare("UPDATE indice_ligacoes SET para = ? WHERE de = ? AND alvo = ?");
    for (const l of this.db.prepare("SELECT de, alvo, chave, para FROM indice_ligacoes WHERE ultimo = ?").all(nome) as Linha[]) {
      const para = this.resolvedor.resolver(l.de as string, l.chave as string);
      if (para !== l.para) mudar.run(para, l.de as string, l.alvo as string);
    }
  }

  private gravarNota(n: NotaDoIndice) {
    const valores = [
      n.chave, n.nome, n.pasta, this.gavetaDe(n.pasta, n.caminho), n.tipo, n.titulo, JSON.stringify(n.fm), JSON.stringify(n.tags),
      n.dominio, n.data, n.resumo, n.mtime, n.bytes, n.linhas, n.valida ? 1 : 0, JSON.stringify(n.motivos),
    ];
    const atual = this.db.prepare("SELECT id FROM indice_notas WHERE caminho = ?").get(n.caminho) as Linha | undefined;
    let id: number;
    if (atual) {
      id = atual.id as number;
      this.db
        .prepare(
          `UPDATE indice_notas SET chave = ?, nome = ?, pasta = ?, gaveta = ?, tipo = ?, titulo = ?, propriedades = ?, tags = ?, dominio = ?, data = ?,
           resumo = ?, mtime = ?, bytes = ?, linhas = ?, valida = ?, motivos = ? WHERE id = ?`,
        )
        .run(...valores, id);
      this.db.prepare("DELETE FROM indice_fts WHERE rowid = ?").run(id);
    } else {
      const r = this.db
        .prepare(
          `INSERT INTO indice_notas (caminho, chave, nome, pasta, gaveta, tipo, titulo, propriedades, tags, dominio, data, resumo, mtime, bytes, linhas, valida, motivos)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(n.caminho, ...valores);
      id = Number(r.lastInsertRowid);
    }
    this.db.prepare("INSERT INTO indice_fts (rowid, titulo, propriedades, corpo) VALUES (?, ?, ?, ?)").run(id, n.textoTitulo, n.textoPropriedades, n.corpo);

    this.db.prepare("DELETE FROM indice_tags WHERE caminho = ?").run(n.caminho);
    const tag = this.db.prepare("INSERT OR IGNORE INTO indice_tags (caminho, tag) VALUES (?, ?)");
    for (const t of n.tags) tag.run(n.caminho, t);

    this.db.prepare("DELETE FROM indice_ligacoes WHERE de = ?").run(n.caminho);
    const liga = this.db.prepare("INSERT OR IGNORE INTO indice_ligacoes (de, alvo, chave, ultimo, para, origem, linha, ordem) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    n.ligacoes.forEach((l, i) => {
      const chave = chaveDoAlvo(n.caminho, l.alvo);
      liga.run(n.caminho, l.alvo, chave, ultimoPedaco(chave), this.resolvedor.resolver(n.caminho, chave), l.origem, l.linha, i);
    });
  }

  private gravarComponente(k: ComponenteDoIndice) {
    this.db
      .prepare(
        `INSERT INTO indice_componentes (caminho, tipo, slug, nome, descricao, dados) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (caminho) DO UPDATE SET tipo = excluded.tipo, slug = excluded.slug, nome = excluded.nome, descricao = excluded.descricao, dados = excluded.dados`,
      )
      .run(k.caminho, k.tipo, k.slug, k.nome, k.descricao, JSON.stringify(k.dados));
    if (k.tipo === "app") this.pastasDeApps = null;
  }

  /** As pastas de primeiro nível que algum app declara: as notas delas são Registros. */
  private appsPastas(): Set<string> {
    if (!this.pastasDeApps) {
      this.pastasDeApps = new Set();
      for (const r of this.db.prepare("SELECT dados FROM indice_componentes WHERE tipo = 'app'").all() as Linha[]) {
        for (const p of json<{ pastas?: string[] }>(r.dados, {}).pastas ?? []) if (p) this.pastasDeApps.add(p.split("/")[0]!);
      }
    }
    return this.pastasDeApps;
  }

  private gavetaDe(pasta: string, caminho: string): Gaveta {
    if (!caminho.includes("/")) return "raiz";
    if (pasta === "artefatos") return "artefatos";
    if (REGISTROS_FIXOS.includes(pasta) || this.appsPastas().has(pasta)) return "registros";
    return "notas";
  }

  private recalcularGavetas() {
    this.pastasDeApps = null;
    const mudar = this.db.prepare("UPDATE indice_notas SET gaveta = ? WHERE pasta = ? AND caminho LIKE '%/%' AND gaveta != ?");
    for (const r of this.db.prepare("SELECT DISTINCT pasta FROM indice_notas WHERE pasta != ''").all() as Linha[]) {
      const pasta = r.pasta as string;
      const g = this.gavetaDe(pasta, pasta + "/x");
      mudar.run(g, pasta, g);
    }
  }

  // ================================================================ disco

  /** Os arquivos do cofre (ou de uma pasta dele): as notas e os componentes. */
  private async varrer(pasta: string): Promise<{ notas: string[]; componentes: string[] }> {
    const notas: string[] = [];
    const componentes: string[] = [];
    const descer = async (rel: string) => {
      const entradas = await readdir(join(this.raiz, rel), { withFileTypes: true }).catch(() => []);
      for (const e of entradas) {
        if (IGNORADAS.has(e.name)) continue;
        const c = rel ? `${rel}/${e.name}` : e.name;
        // links simbólicos ficam de fora (podem apontar para fora do cofre)
        if (e.isDirectory()) {
          if (e.name.startsWith(".") && !podeTerComponente(c)) continue;
          await descer(c);
        } else if (e.isFile()) {
          if (ehNota(c)) notas.push(c);
          else if (componenteDe(c)) componentes.push(c);
        }
      }
    };
    await descer(pasta);
    return { notas: notas.sort(), componentes: componentes.sort() };
  }

  /** Algum pedaço de `c` (abaixo da raiz) é um link simbólico? Lido com `lstat`, que não segue o link. */
  private async passaPorLink(c: string): Promise<boolean> {
    let atual = this.raiz;
    for (const parte of c.split("/")) {
      atual = join(atual, parte);
      const st = await lstat(atual).catch(() => null);
      if (!st) return false;
      if (st.isSymbolicLink()) return true;
    }
    return false;
  }

  private async lerNotaDoDisco(c: string): Promise<NotaDoIndice | null> {
    const abs = join(this.raiz, c);
    if (await this.passaPorLink(c)) return null;
    try {
      const [info, texto] = await Promise.all([stat(abs), readFile(abs, "utf8")]);
      return lerNota(c, texto, info.mtimeMs, this.fuso());
    } catch {
      return null;
    }
  }

  private async lerComponenteDoDisco(c: string): Promise<ComponenteDoIndice | null> {
    const k = componenteDe(c);
    if (!k || (await this.passaPorLink(c))) return null;
    try {
      return lerComponente(c, k.tipo, k.slug, await readFile(join(this.raiz, c), "utf8"));
    } catch {
      return null;
    }
  }

  // ================================================================ leitura

  contar(): number {
    return Number((this.db.prepare("SELECT count(*) AS n FROM indice_notas").get() as Linha).n);
  }

  /** A fatia `notas` de `GET /api/estado` e o `GET /api/arvore`: tudo menos o corpo. */
  arvore() {
    const linhas = this.db
      .prepare("SELECT caminho, pasta, gaveta, tipo, titulo, propriedades, tags, mtime, bytes, linhas, valida, motivos FROM indice_notas ORDER BY caminho")
      .all() as Linha[];
    const arquivos: ArquivoDaArvore[] = linhas.map((r) => ({
      c: r.caminho as string,
      titulo: r.titulo as string,
      tipo: r.tipo as string,
      gaveta: r.gaveta as Gaveta,
      props: propriedadesDe(json(r.propriedades, {})),
      tags: json(r.tags, []),
      quando: Number(r.mtime),
      bytes: Number(r.bytes),
      linhas: Number(r.linhas),
      valida: r.valida === 1,
      ...(r.valida === 1 ? {} : { motivos: json<string[]>(r.motivos, []) }),
    }));

    const pastas = new Map<string, { nome: string; c: string; gaveta: Gaveta; n: number; quando: number }>();
    for (const a of arquivos) {
      if (a.gaveta === "raiz") continue;
      const nome = a.c.split("/")[0]!;
      const p = pastas.get(nome) ?? { nome, c: nome, gaveta: a.gaveta, n: 0, quando: 0 };
      p.n++;
      p.quando = Math.max(p.quando, a.quando);
      pastas.set(nome, p);
    }
    // as pastas de primeiro nível que existem no disco mesmo vazias (o cofre-modelo traz casa/, leituras/… com um
    // .gitkeep): sem elas, a árvore escondia a estrutura da pessoa e a "Nova nota" não as conhecia (uso real, 30/11)
    try {
      for (const d of readdirSync(this.raiz, { withFileTypes: true })) {
        if (!d.isDirectory() || d.name.startsWith(".") || IGNORADAS.has(d.name) || pastas.has(d.name)) continue;
        const g = this.gavetaDe(d.name, `${d.name}/x`);
        if (g === "raiz") continue;
        pastas.set(d.name, { nome: d.name, c: d.name, gaveta: g, n: 0, quando: 0 });
      }
    } catch {
      /* sem cofre ainda */
    }
    const ordenar = (k: Gaveta) =>
      [...pastas.values()]
        .filter((p) => p.gaveta === k)
        .sort((x, y) => (k === "notas" ? ordemFixa(x.nome) - ordemFixa(y.nome) : 0) || colador.compare(x.nome, y.nome))
        .map(({ nome, c, n, quando }) => ({ nome, c, n, quando }));

    const artefatos = arquivos
      .filter((a) => RE_ARTEFATO.test(a.c))
      .map((a) => {
        const p = (k: string) => a.props.find((x) => x.k === k)?.v;
        return {
          id: RE_ARTEFATO.exec(a.c)![1]!,
          titulo: a.titulo,
          tipo: (p("formato") as string | undefined) ?? "pagina",
          nota: a.c,
          descricao: (p("descricao") as string | undefined) ?? "",
          vivo: p("vivo") === true,
          versao: (p("versao") as number | undefined) ?? 1,
          dominio: (p("dominio") as string | undefined) ?? null,
        };
      })
      .sort((x, y) => colador.compare(x.titulo, y.titulo));

    const gavetas = GAVETAS.map(([id, nome, dica]) => {
      const ps = ordenar(id);
      const base = { id, nome, dica, n: id === "artefatos" ? artefatos.length : ps.reduce((s, p) => s + p.n, 0), pastas: ps };
      return id === "artefatos" ? { ...base, artefatos } : base;
    });
    const raiz = arquivos
      .filter((a) => a.gaveta === "raiz")
      .map((a) => a.c)
      .sort((x, y) => Number(y === "CLAUDE.md") - Number(x === "CLAUDE.md") || colador.compare(x, y));

    return { total: arquivos.length, arquivos, gavetas, raiz };
  }

  async buscar(q: string, filtros: Record<string, unknown> = {}): Promise<ResultadoDaBusca[]> {
    return this.buscarComTotal(q, filtros as FiltrosDaBusca).resultados;
  }

  /** A busca do painel Buscar: texto livre (prefixo, sem acento, sem maiúscula), `tag:` e `path:`, e os filtros. */
  buscarComTotal(q: string, f: FiltrosDaBusca = {}): { total: number; resultados: ResultadoDaBusca[] } {
    const consulta = analisarConsulta(q ?? "");
    const termos = termosDe(consulta.livre);
    const onde: string[] = [];
    const params: Array<string | number> = [];
    const tags = [consulta.tag, f.tag].filter((t): t is string => !!t).map((t) => t.replace(/^#/, "").toLowerCase());
    for (const t of tags) {
      onde.push("EXISTS (SELECT 1 FROM indice_tags t WHERE t.caminho = n.caminho AND t.tag = ?)");
      params.push(t);
    }
    if (consulta.path) {
      onde.push("instr(lower(n.caminho), ?) > 0");
      params.push(consulta.path.toLowerCase());
    }
    if (f.pasta) {
      const p = normalizarCaminho(f.pasta);
      onde.push("(n.caminho = ? OR substr(n.caminho, 1, ?) = ?)");
      params.push(p, p.length + 1, p + "/");
    }
    if (f.tipo) {
      const tipos = f.tipo.split(",").map((t) => t.trim()).filter(Boolean);
      onde.push(`n.tipo IN (${tipos.map(() => "?").join(", ")})`);
      params.push(...tipos);
    }
    if (f.dominio) {
      onde.push("n.dominio = ?");
      params.push(f.dominio);
    }
    if (f.gaveta) {
      onde.push("n.gaveta = ?");
      params.push(f.gaveta);
    }
    if (f.de) {
      onde.push("n.data >= ?");
      params.push(f.de);
    }
    if (f.ate) {
      onde.push("n.data <= ?");
      params.push(f.ate);
    }
    const limite = Math.min(500, Math.max(1, Math.floor(Number(f.limite) || 50)));
    const campos = "n.caminho, n.titulo, n.tipo, n.pasta, n.gaveta, n.tags, n.mtime";

    let linhas: Linha[];
    let total: number;
    if (termos.length) {
      const match = termos.map((t) => `"${t}"*`).join(" ");
      const de = "FROM indice_fts JOIN indice_notas n ON n.id = indice_fts.rowid";
      const cond = ["indice_fts MATCH ?", ...onde].join(" AND ");
      total = Number((this.db.prepare(`SELECT count(*) AS n ${de} WHERE ${cond}`).get(match, ...params) as Linha).n);
      linhas = this.db
        .prepare(
          `SELECT ${campos}, indice_fts.corpo AS corpo, snippet(indice_fts, -1, char(1), char(2), '…', 14) AS trecho
           ${de} WHERE ${cond} ORDER BY bm25(indice_fts, 10.0, 3.0, 1.0), n.caminho LIMIT ?`,
        )
        .all(match, ...params, limite) as Linha[];
    } else if (onde.length) {
      const cond = onde.join(" AND ");
      total = Number((this.db.prepare(`SELECT count(*) AS n FROM indice_notas n WHERE ${cond}`).get(...params) as Linha).n);
      linhas = this.db.prepare(`SELECT ${campos} FROM indice_notas n WHERE ${cond} ORDER BY n.mtime DESC, n.caminho LIMIT ?`).all(...params, limite) as Linha[];
    } else {
      return { total: 0, resultados: [] };
    }

    const resultados = linhas.map((r) => {
      const ls = typeof r.corpo === "string" ? linhasComTermos(r.corpo, termos) : [];
      const trecho = typeof r.trecho === "string" ? escaparHtml(r.trecho.replace(/\n+/g, " ")).replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>") : "";
      return {
        caminho: r.caminho as string,
        titulo: r.titulo as string,
        trecho,
        tipo: r.tipo as string,
        pasta: r.pasta as string,
        gaveta: r.gaveta as string,
        tags: json<string[]>(r.tags, []),
        quando: Number(r.mtime),
        linhas: ls,
      };
    });
    return { total, resultados };
  }

  async ligacoesDeVolta(caminho: string): Promise<string[]> {
    const c = normalizarCaminho(caminho);
    return (this.db.prepare("SELECT DISTINCT de FROM indice_ligacoes WHERE para = ? AND de != ? ORDER BY de").all(c, c) as Linha[]).map((r) => r.de as string);
  }

  /** As ligações de uma nota: as de ida (com as quebradas) e as de volta, com a linha onde aparecem. */
  ligacoes(caminho: string) {
    const c = normalizarCaminho(caminho);
    if (!this.db.prepare("SELECT 1 FROM indice_notas WHERE caminho = ?").get(c)) return null;
    const saidas = (this.db.prepare("SELECT alvo, para, origem, linha FROM indice_ligacoes WHERE de = ? ORDER BY ordem").all(c) as Linha[]).map((r) => ({
      alvo: r.alvo as string,
      para: (r.para as string | null) ?? null,
      quebrada: r.para == null,
      origem: r.origem as string,
      linha: r.linha as string,
    }));
    const porNota = new Map<string, { c: string; titulo: string; linhas: string[] }>();
    for (const r of this.db
      .prepare(
        `SELECT l.de, l.linha, n.titulo FROM indice_ligacoes l JOIN indice_notas n ON n.caminho = l.de
         WHERE l.para = ? AND l.de != ? ORDER BY l.de, l.origem DESC, l.ordem`,
      )
      .all(c, c) as Linha[]) {
      const x = porNota.get(r.de as string) ?? { c: r.de as string, titulo: r.titulo as string, linhas: [] };
      if (x.linhas.length < 3 && !x.linhas.includes(r.linha as string)) x.linhas.push(r.linha as string);
      porNota.set(x.c, x);
    }
    return { caminho: c, saidas, entradas: [...porNota.values()], quebradas: saidas.filter((s) => s.quebrada) };
  }

  /** Nós e elos do grafo 3D (`grafoDados()` do protótipo). Com `estrutura`, cada nota liga ao `CLAUDE.md` da pasta. */
  grafo({ estrutura = true }: { estrutura?: boolean } = {}) {
    const linhas = this.db
      .prepare("SELECT caminho, titulo, pasta, tags, mtime, json_extract(propriedades, '$.estagio') AS estagio FROM indice_notas ORDER BY caminho")
      .all() as Linha[];
    const nos = linhas.map((r) => ({
      id: r.caminho as string,
      nome: r.caminho as string,
      titulo: r.titulo as string,
      grupo: (r.pasta as string) || "raiz",
      estagio: typeof r.estagio === "string" ? r.estagio : "",
      tags: json<string[]>(r.tags, []),
      quando: Number(r.mtime),
      peso: 1,
      grau: 0,
    }));
    const tem = new Set(nos.map((n) => n.id));
    const elos: Array<[string, string]> = [];
    const visto = new Set<string>();
    const liga = (a: string, b: string) => {
      if (a === b || !tem.has(a) || !tem.has(b)) return;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (visto.has(k)) return;
      visto.add(k);
      elos.push([a, b]);
    };
    for (const r of this.db.prepare("SELECT de, para FROM indice_ligacoes WHERE para IS NOT NULL ORDER BY de, ordem").all() as Linha[]) liga(r.de as string, r.para as string);
    if (estrutura) {
      for (const n of nos) {
        const pasta = n.id.includes("/") ? n.id.split("/")[0]! : null;
        if (pasta) liga(n.id, tem.has(`${pasta}/CLAUDE.md`) ? `${pasta}/CLAUDE.md` : "CLAUDE.md");
        if (n.id.endsWith("/CLAUDE.md")) liga(n.id, "CLAUDE.md");
      }
    }
    const grau: Record<string, number> = {};
    for (const [a, b] of elos) {
      grau[a] = (grau[a] ?? 0) + 1;
      grau[b] = (grau[b] ?? 0) + 1;
    }
    for (const n of nos) {
      n.grau = grau[n.id] ?? 0;
      n.peso = n.grau || 1;
    }
    return { nos, elos, total: nos.length, ligacoes: elos.length, orfas: nos.filter((n) => !n.grau).length };
  }

  /** Os corpos da galáxia do Início (`corposDaGalaxia()` do protótipo): o Claude no centro e o que ele lê em volta. */
  galaxia() {
    const corpos: Array<Record<string, unknown>> = [
      {
        id: "claude", tipo: "claude", rotuloTipo: "O centro", nome: "Claude", rota: "claude",
        desc: "Tudo que orbita aqui ele lê e pode mudar: as skills que sabe rodar, as rotinas, os apps, os artefatos e as suas notas.",
      },
    ];
    const comps = (tipo: string) =>
      (this.db.prepare("SELECT slug, nome, descricao, dados FROM indice_componentes WHERE tipo = ?").all(tipo) as Linha[])
        .map((r) => ({ slug: r.slug as string, nome: r.nome as string, desc: r.descricao as string, dados: json<Record<string, unknown>>(r.dados, {}) }))
        .sort((a, b) => colador.compare(a.nome, b.nome));

    for (const s of comps("skill")) corpos.push({ id: "skill:" + s.nome, tipo: "skill", rotuloTipo: "Skill", nome: s.nome, desc: s.desc, rota: "skills/" + s.slug });
    for (const r of comps("rotina")) {
      corpos.push({
        id: "rotina:" + r.nome, tipo: "rotina", rotuloTipo: "Rotina", nome: r.nome, rota: "rotinas/" + r.slug,
        desc: [r.dados.quando, r.desc].filter(Boolean).join(" · "),
      });
    }

    const apps = [
      ...APPS_NATIVOS,
      ...comps("app").map((a) => ({ nome: a.nome, rota: "apps/" + a.slug, desc: a.desc, pastas: (a.dados.pastas as string[] | undefined) ?? [a.slug] })),
    ];
    const luas = this.db.prepare(
      `SELECT caminho, titulo, resumo FROM indice_notas
       WHERE (caminho LIKE '%.md') AND substr(caminho, 1, ?) = ? AND caminho NOT LIKE '%CLAUDE.md'
       ORDER BY mtime DESC, caminho LIMIT ?`,
    );
    for (const ap of apps) {
      const id = "app:" + ap.nome;
      corpos.push({ id, tipo: "app", rotuloTipo: "App", nome: ap.nome, desc: ap.desc, rota: ap.rota });
      const notas = ap.pastas
        .flatMap((p) => luas.all(p.length + 1, p + "/", LUAS_POR_APP) as Linha[])
        .slice(0, LUAS_POR_APP);
      for (const n of notas) {
        const c = n.caminho as string;
        corpos.push({
          id: "appnota:" + c, tipo: "appnota", rotuloTipo: "Nota de " + ap.nome, pai: id, nome: n.titulo, grupo: c.replace(/\/[^/]+$/, "") + "/",
          desc: n.resumo, rota: "memoria/" + c,
        });
      }
    }

    for (const r of this.db
      .prepare(
        `SELECT caminho, titulo, resumo, json_extract(propriedades, '$.formato') AS tipo, json_extract(propriedades, '$.descricao') AS descricao
         FROM indice_notas WHERE caminho GLOB 'artefatos/*/artefato.md' ORDER BY caminho`,
      )
      .all() as Linha[]) {
      const c = r.caminho as string;
      corpos.push({
        id: "artefato:" + RE_ARTEFATO.exec(c)![1], tipo: "artefato", rotuloTipo: "Artefato", nome: r.titulo, grupo: r.tipo ?? null,
        desc: (r.descricao as string | null) || r.resumo, rota: "memoria/" + c,
      });
    }

    for (const r of this.db
      .prepare("SELECT caminho, titulo, pasta, resumo FROM indice_notas WHERE gaveta = 'notas' AND caminho LIKE '%.md' AND caminho NOT LIKE '%CLAUDE.md' ORDER BY caminho")
      .all() as Linha[]) {
      const pasta = r.pasta as string;
      corpos.push({
        id: "nota:" + r.caminho, tipo: "nota", rotuloTipo: "Nota", nome: r.titulo, grupo: NOMES_PASTA[pasta] ?? pasta, desc: r.resumo, rota: "memoria/" + r.caminho,
      });
    }
    return { corpos };
  }

  /** As notas cujo frontmatter não passa no schema do tipo, com o motivo em português. */
  paraRever() {
    const notas = (this.db.prepare("SELECT caminho, titulo, tipo, motivos, mtime FROM indice_notas WHERE valida = 0 ORDER BY caminho").all() as Linha[]).map((r) => ({
      caminho: r.caminho as string,
      titulo: r.titulo as string,
      tipo: r.tipo as string,
      motivos: json<string[]>(r.motivos, []),
      quando: Number(r.mtime),
    }));
    return { total: notas.length, notas };
  }
}

const ordemFixa = (nome: string) => {
  const i = FIXAS.indexOf(nome);
  return i < 0 ? FIXAS.length : i;
};

/** Das pastas ocultas, só descemos nas da raiz que guardam skills (`.claude`), rotinas e apps (`.lifeos`). */
const podeTerComponente = (c: string) => c === ".claude" || c === ".lifeos";

/** Separa `tag:x` e `path:y` do texto livre (os operadores do painel Buscar, §4.26). */
export function analisarConsulta(q: string): { livre: string; tag: string | null; path: string | null } {
  const tag = /(?:^|\s)tag:#?([^\s]+)/i.exec(q)?.[1]?.toLowerCase() ?? null;
  const path = /(?:^|\s)path:(\S+)/i.exec(q)?.[1] ?? null;
  const livre = q.replace(/(?:^|\s)(tag|path):\S+/gi, " ").trim();
  return { livre, tag, path };
}

async function lerEmLotes<T>(itens: string[], f: (c: string) => Promise<T>, lote = 64): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < itens.length; i += lote) out.push(...(await Promise.all(itens.slice(i, i + lote).map(f))));
  return out;
}
