import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { transacao, type Banco } from "../db/index.ts";
import { escaparHtml, termosDe } from "../indice/texto.ts";
import { NOME_DO_CONTRATO, SLUG_DO_APP, validarContrato, type ContratoDoApp } from "./contrato.ts";
import { pastasDoApp } from "./dados-app.ts";

/**
 * A busca unificada (docs/reestruturacao/spec.md §6.2, onda 5.2): os registros dos apps plugin entram na busca da
 * Memória ao lado das notas. Cada app declara no `memoria` do contrato as tabelas, a coluna do título e as colunas de
 * texto; aqui elas são lidas do banco do app (`<pastaDeDados>/apps/<slug>/dados/app.db`), **só em modo leitura**, e
 * gravadas em `indice_apps` + `indice_apps_fts` do `lifeos.db` (migração 610), com o tipo "app", o app, o id e o link
 * para a tela do app (`#/apps/<slug>?id=<id>`).
 *
 * Fica em dia por quatro caminhos: a cada 5 minutos (`ligar`), quando o app muda de estado ou é instalado (o SSE
 * `muda` `{ recurso: "apps", id: slug }`, ouvido em `api/indice.ts`), pelo aviso do próprio app (`avisar(slug)`: o
 * gancho da API do LifeOS para os apps, onda 5.3) e a cada busca, que relê só os apps cujo banco (ou contrato) mudou
 * de data ou tamanho desde a última leitura (um item recém-criado já aparece na busca seguinte). Só indexa as colunas declaradas; registro apagado sai; app desinstalado
 * (ou sem `memoria`) sai inteiro. Por enquanto, só SQLite (como as ferramentas da onda 5.1).
 */

export const INTERVALO_DE_REINDEXAR_MS = 5 * 60_000;
/** Quantos registros de uma tabela entram, no máximo (os mais recentes pelo id ficam de fora além disso). */
export const MAX_REGISTROS_POR_TABELA = 20_000;
/** O tamanho máximo de texto de um registro que vai para a busca. */
const MAX_TEXTO = 64 * 1024;
const ESPERA_DO_AVISO_MS = 1500;

export interface PastasDaMemoriaDosApps {
  /** Onde moram as pastas dos apps (`LIFEOS_APPS_PASTA`). */
  pastaDosApps: string;
  /** A pasta de dados do LifeOS (`LIFEOS_DADOS`), com `apps/<slug>/dados/app.db`. */
  pastaDeDados: string;
}

export interface RegistroDoApp {
  tabela: string;
  registro: string;
  titulo: string;
  texto: string;
  rota: string;
  link: string | null;
}

export interface ResultadoDoApp {
  tipo: "app";
  app: string;
  appNome: string;
  tabela: string;
  id: string;
  titulo: string;
  /** O trecho com `<mark>` (já escapado). */
  trecho: string;
  /** A tela do LifeOS que abre o registro (`apps/<slug>?id=<id>`), para `#/<rota>`. */
  rota: string;
  /** A rota da tela do app (o `link` do contrato), ou `null`. */
  link: string | null;
}

type Linha = Record<string, unknown>;

const aspas = (nome: string) => `"${nome.replace(/"/g, '""')}"`;
const textoDe = (v: unknown) => (v == null ? "" : typeof v === "string" ? v : typeof v === "number" || typeof v === "bigint" ? String(v) : "");
export const rotaDoRegistro = (slug: string, id: string) => `apps/${slug}?id=${encodeURIComponent(id)}`;

/** O contrato do app na pasta, validado; `null` se não há app plugin válido ali. */
export function lerContratoDoApp(pastaDosApps: string, slug: string): ContratoDoApp | null {
  if (!SLUG_DO_APP.test(slug)) return null;
  try {
    const r = validarContrato(readFileSync(join(pastaDosApps, slug, NOME_DO_CONTRATO), "utf8"), slug);
    return r.ok ? r.contrato : null;
  } catch {
    return null;
  }
}

/**
 * Lê do banco do app (em modo leitura) os registros que o `memoria` declara: só as colunas declaradas. Uma tabela ou
 * coluna que não existe é pulada (o app pode ainda não ter migrado). Lança se o banco não abre.
 */
export function lerRegistrosDoApp(contrato: Pick<ContratoDoApp, "slug" | "memoria">, arquivoDoBanco: string): RegistroDoApp[] {
  const db = new DatabaseSync(arquivoDoBanco, { readOnly: true });
  try {
    db.exec("PRAGMA query_only = ON; PRAGMA busy_timeout = 2000;");
    const out: RegistroDoApp[] = [];
    for (const m of contrato.memoria) {
      const colunas = new Set((db.prepare(`PRAGMA table_info(${aspas(m.tabela)})`).all() as Linha[]).map((c) => String(c.name)));
      if (!colunas.size || !colunas.has(m.titulo)) continue;
      const id = m.id && colunas.has(m.id) ? aspas(m.id) : !m.id && colunas.has("id") ? '"id"' : "rowid";
      const texto = m.texto.filter((c) => colunas.has(c) && c !== m.titulo);
      const campos = [`${id} AS __id`, `${aspas(m.titulo)} AS __titulo`, ...texto.map((c, i) => `${aspas(c)} AS __t${i}`)].join(", ");
      const linhas = db.prepare(`SELECT ${campos} FROM ${aspas(m.tabela)} ORDER BY ${id} DESC LIMIT ${MAX_REGISTROS_POR_TABELA}`).all() as Linha[];
      for (const r of linhas) {
        const registro = textoDe(r.__id);
        if (!registro) continue;
        const corpo = texto.map((_, i) => textoDe(r[`__t${i}`])).filter(Boolean).join("\n");
        out.push({
          tabela: m.tabela,
          registro,
          titulo: textoDe(r.__titulo).slice(0, 500),
          texto: corpo.length > MAX_TEXTO ? corpo.slice(0, MAX_TEXTO) : corpo,
          rota: rotaDoRegistro(contrato.slug, registro),
          link: m.link ? m.link.replace(/\{id\}/g, encodeURIComponent(registro)) : null,
        });
      }
    }
    return out;
  } finally {
    db.close();
  }
}

const assinatura = (nome: string, r: RegistroDoApp) => createHash("sha1").update(JSON.stringify([nome, r.titulo, r.texto, r.rota, r.link])).digest("hex");
const resumoDe = (texto: string) => {
  const t = texto.replace(/\s+/g, " ").trim();
  return t.length > 160 ? t.slice(0, 157).trimEnd() + "…" : t;
};

export class MemoriaDosApps {
  private timer: ReturnType<typeof setInterval> | null = null;
  private avisos = new Map<string, ReturnType<typeof setTimeout>>();
  private fila: Promise<unknown> = Promise.resolve();
  private fechado = false;
  /** Por app, a data e o tamanho do contrato e do banco na última leitura (e se ele ficou no índice). */
  private marcas = new Map<string, { marca: string; vivo: boolean }>();

  constructor(
    private readonly db: Banco,
    private readonly pastas: () => PastasDaMemoriaDosApps,
    private readonly log: (msg: string) => void = () => {},
  ) {}

  /** Liga a reindexação periódica (a cada 5 min) e faz a primeira agora. */
  ligar(intervaloMs = INTERVALO_DE_REINDEXAR_MS) {
    if (this.timer) return;
    this.timer = setInterval(() => void this.reindexar().catch(() => {}), intervaloMs);
    this.timer.unref?.();
    void this.reindexar().catch(() => {});
  }

  /** Para o relógio e os avisos pendentes e espera a fila (a ponte vai fechar o banco). */
  async fechar() {
    this.fechado = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const t of this.avisos.values()) clearTimeout(t);
    this.avisos.clear();
    await this.fila.catch(() => {});
  }

  /**
   * O app avisou que os dados mudaram (ou mudou de estado, ou acabou de ser instalado): reindexa só ele, um instante
   * depois (avisos seguidos viram uma reindexação). O gancho da API do LifeOS para os apps (onda 5.3).
   */
  avisar(slug: string) {
    if (this.fechado || !SLUG_DO_APP.test(slug)) return;
    clearTimeout(this.avisos.get(slug));
    const t = setTimeout(() => {
      this.avisos.delete(slug);
      void this.reindexarApp(slug).catch(() => {});
    }, ESPERA_DO_AVISO_MS);
    t.unref?.();
    this.avisos.set(slug, t);
  }

  /** Todos os apps: os instalados com `memoria` entram em dia; os que saíram (ou não declaram mais) saem do índice. */
  reindexar(): Promise<{ apps: number; registros: number }> {
    return this.emFila(() => this.reindexarJa(true));
  }

  private reindexarJa(forcar: boolean) {
    const { pastaDosApps } = this.pastas();
    let slugs: string[] = [];
    try {
      slugs = readdirSync(pastaDosApps, { withFileTypes: true })
        .filter((d) => d.isDirectory() && SLUG_DO_APP.test(d.name))
        .map((d) => d.name);
    } catch {
      /* sem pasta dos apps */
    }
    const vivos = new Set<string>();
    for (const slug of slugs) if (this.sincronizar(slug, forcar)) vivos.add(slug);
    for (const r of this.db.prepare("SELECT DISTINCT app FROM indice_apps").all() as Linha[]) {
      if (!vivos.has(r.app as string)) this.removerJa(r.app as string);
    }
    for (const slug of this.marcas.keys()) if (!slugs.includes(slug)) this.marcas.delete(slug);
    return { apps: vivos.size, registros: this.contar() };
  }

  /** Um app só. Se ele não existe mais (ou não tem `memoria`), sai do índice. */
  reindexarApp(slug: string): Promise<number> {
    return this.emFila(() => {
      if (!this.sincronizar(slug, true)) this.removerJa(slug);
      return this.contar(slug);
    });
  }

  /** Tira um app inteiro do índice (desinstalado). */
  remover(slug: string): Promise<void> {
    return this.emFila(() => {
      this.marcas.delete(slug);
      this.removerJa(slug);
    });
  }

  contar(slug?: string): number {
    const r = slug
      ? this.db.prepare("SELECT count(*) AS n FROM indice_apps WHERE app = ?").get(slug)
      : this.db.prepare("SELECT count(*) AS n FROM indice_apps").get();
    return Number((r as Linha).n);
  }

  /** A busca nos registros dos apps: texto livre (prefixo, sem acento, sem maiúscula), com o trecho marcado. */
  buscar(q: string, limite = 50): { total: number; resultados: ResultadoDoApp[] } {
    const termos = termosDe(q ?? "");
    if (!termos.length) return { total: 0, resultados: [] };
    // antes de buscar, relê os apps que mudaram (só data e tamanho dos arquivos; o resto fica como está). As tarefas
    // da fila são síncronas por dentro: rodar aqui não se cruza com nenhuma.
    if (!this.fechado) {
      try {
        this.reindexarJa(false);
      } catch (e) {
        this.log(`Memória dos apps: não consegui conferir os apps antes da busca: ${(e as Error).message}`);
      }
    }
    const match = termos.map((t) => `"${t}"*`).join(" ");
    const de = "FROM indice_apps_fts JOIN indice_apps a ON a.id = indice_apps_fts.rowid WHERE indice_apps_fts MATCH ?";
    const total = Number((this.db.prepare(`SELECT count(*) AS n ${de}`).get(match) as Linha).n);
    const n = Math.min(500, Math.max(1, Math.floor(Number(limite) || 50)));
    const linhas = this.db
      .prepare(
        `SELECT a.app, a.app_nome, a.tabela, a.registro, a.titulo, a.rota, a.link,
                snippet(indice_apps_fts, -1, char(1), char(2), '…', 14) AS trecho
         ${de} ORDER BY bm25(indice_apps_fts, 10.0, 1.0), a.app, a.registro LIMIT ?`,
      )
      .all(match, n) as Linha[];
    return {
      total,
      resultados: linhas.map((r) => ({
        tipo: "app" as const,
        app: r.app as string,
        appNome: r.app_nome as string,
        tabela: r.tabela as string,
        id: r.registro as string,
        titulo: r.titulo as string,
        trecho: escaparHtml(String(r.trecho ?? "").replace(/\n+/g, " ")).replace(/\u0001/g, "<mark>").replace(/\u0002/g, "</mark>"),
        rota: r.rota as string,
        link: (r.link as string | null) ?? null,
      })),
    };
  }

  // ---------------------------------------------------------------- por dentro

  private emFila<T>(f: () => T): Promise<T> {
    if (this.fechado) return Promise.resolve(undefined as T);
    const p = this.fila.then(f);
    this.fila = p.catch(() => {});
    return p;
  }

  /**
   * Põe o app em dia. Devolve `false` se ele não está instalado ou não declara `memoria` (quem chama tira do índice).
   * Um banco que não abre agora (travado, corrompido) não apaga o que já estava indexado. Sem `forcar`, um app cujo
   * contrato e banco não mudaram de data nem de tamanho desde a última leitura fica como está.
   */
  private sincronizar(slug: string, forcar: boolean): boolean {
    const { pastaDosApps, pastaDeDados } = this.pastas();
    const arquivo = pastasDoApp(pastaDeDados, slug).banco;
    const marca = [join(pastaDosApps, slug, NOME_DO_CONTRATO), arquivo, `${arquivo}-wal`]
      .map((f) => {
        try {
          const st = statSync(f);
          return `${st.mtimeMs}:${st.size}`;
        } catch {
          return "-";
        }
      })
      .join("|");
    const antes = this.marcas.get(slug);
    if (!forcar && antes?.marca === marca) return antes.vivo;
    const vivo = this.lerEGravar(slug, pastaDosApps, arquivo);
    if (vivo !== null) this.marcas.set(slug, { marca, vivo });
    return vivo ?? true;
  }

  /** `null`: o banco não abriu agora (fica o que estava, e a próxima busca tenta de novo). */
  private lerEGravar(slug: string, pastaDosApps: string, arquivo: string): boolean | null {
    if (!existsSync(arquivo)) return false; // o app nunca subiu (ou não tem banco): nada para indexar
    const c = lerContratoDoApp(pastaDosApps, slug);
    if (!c || !c.memoria.length) return false;
    if (c.dados.banco !== "sqlite") return false; // ainda só SQLite
    let registros: RegistroDoApp[];
    try {
      registros = lerRegistrosDoApp(c, arquivo);
    } catch (e) {
      this.log(`Memória dos apps: não consegui ler o banco de ${slug}: ${(e as Error).message}`);
      return null;
    }
    this.gravar(slug, c.nome, registros);
    return true;
  }

  private gravar(slug: string, nome: string, registros: RegistroDoApp[]) {
    const antes = new Map<string, { id: number; assinatura: string }>();
    for (const r of this.db.prepare("SELECT id, tabela, registro, assinatura FROM indice_apps WHERE app = ?").all(slug) as Linha[]) {
      antes.set(`${r.tabela}\u0000${r.registro}`, { id: Number(r.id), assinatura: r.assinatura as string });
    }
    const inserir = this.db.prepare(
      "INSERT INTO indice_apps (app, app_nome, tabela, registro, titulo, resumo, rota, link, assinatura) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const mudar = this.db.prepare("UPDATE indice_apps SET app_nome = ?, titulo = ?, resumo = ?, rota = ?, link = ?, assinatura = ? WHERE id = ?");
    const fts = this.db.prepare("INSERT INTO indice_apps_fts (rowid, titulo, texto) VALUES (?, ?, ?)");
    const tirarFts = this.db.prepare("DELETE FROM indice_apps_fts WHERE rowid = ?");
    const tirar = this.db.prepare("DELETE FROM indice_apps WHERE id = ?");
    transacao(this.db, () => {
      const vistos = new Set<string>();
      for (const r of registros) {
        const k = `${r.tabela}\u0000${r.registro}`;
        if (vistos.has(k)) continue;
        vistos.add(k);
        const a = assinatura(nome, r);
        const velho = antes.get(k);
        if (velho && velho.assinatura === a) continue;
        let id: number;
        if (velho) {
          id = velho.id;
          mudar.run(nome, r.titulo, resumoDe(r.texto), r.rota, r.link, a, id);
          tirarFts.run(id);
        } else {
          id = Number(inserir.run(slug, nome, r.tabela, r.registro, r.titulo, resumoDe(r.texto), r.rota, r.link, a).lastInsertRowid);
        }
        fts.run(id, r.titulo, r.texto);
      }
      for (const [k, v] of antes) {
        if (vistos.has(k)) continue;
        tirarFts.run(v.id);
        tirar.run(v.id);
      }
    });
  }

  private removerJa(slug: string) {
    transacao(this.db, () => {
      this.db.prepare("DELETE FROM indice_apps_fts WHERE rowid IN (SELECT id FROM indice_apps WHERE app = ?)").run(slug);
      this.db.prepare("DELETE FROM indice_apps WHERE app = ?").run(slug);
    });
  }
}
