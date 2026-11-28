import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { analisarNota, escreverNota } from "../cofre/formato.ts";
import type { EntregaDaLoja, EventoDaExecucao, Execucao, ExecucaoDaLoja } from "../contrato/execucao.ts";
import { TIPOS_ENTREGA } from "../contrato/notas.ts";
import type { Autor, ServicoCofre, ServicoEntregas } from "../contrato/servicos.ts";
import { DOMINIO_DO_FLUXO } from "../motor/entregas-simuladas.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { dataNoFuso, slug } from "./forma.ts";

/** Uma entrega como a API devolve: a da loja, mais a execução de onde veio e a decisão. */
export interface Entrega extends EntregaDaLoja {
  execucao: string;
  decisao: Execucao["decisao"] | null;
  gatilho: string | null;
  fluxo: string | null;
}

interface Linha {
  id: string;
  execucao: string;
  tipo: string;
  titulo: string;
  resumo: string;
  md: string;
  onde: string;
  caminho: string;
  dominio: string | null;
  artefato: string | null;
  quando: number;
  lida: number;
}

/** O que as entregas precisam do núcleo de execuções (sem importar a classe: evita o ciclo). */
export interface NucleoDasEntregas {
  readonly fechando: boolean;
  obter(id: string): Execucao | undefined;
  registrar(id: string, ev: EventoDaExecucao): void;
  paraLoja(ex: Execucao): ExecucaoDaLoja;
}

const TIPOS = new Set<string>(TIPOS_ENTREGA);

/**
 * As entregas. O conteúdo é uma nota do cofre (`entregas/AAAA-MM-DD-<slug>.md`, tipo `entrega`), gravada pelo
 * `ServicoCofre` quando a frente cofre está ligada e direto no disco quando não; o SQLite guarda o índice e o "lida".
 *
 * O id da entrega principal de uma execução é o próprio id da execução (é o que o front usa em `#/entregas/<id>`);
 * outras entregas da mesma execução (o Claude chamou `entregar` de novo) ganham `<id>-2`, `<id>-3`. Na falha, a entrega
 * de problema passa a ser a principal e a anterior continua guardada com o sufixo (o protótipo troca a entrega).
 */
export class Entregas implements ServicoEntregas {
  constructor(
    private readonly ctx: Contexto,
    private readonly nucleo: NucleoDasEntregas,
  ) {}

  private get cofre(): ServicoCofre | undefined {
    return this.ctx.servicos.get("cofre") as ServicoCofre | undefined;
  }

  async criar(e: {
    execucao: string;
    tipo: string;
    titulo: string;
    resumo: string;
    md: string;
    onde?: Array<[string, string]>;
    dominio?: string | null;
    artefato?: string | null;
  }): Promise<{ id: string; caminho: string }> {
    if (this.nucleo.fechando) throw new Error("A ponte está fechando.");
    const ex = this.nucleo.obter(e.execucao);
    const quando = Date.now();
    const tipo = TIPOS.has(e.tipo) ? e.tipo : "resposta"; // tipo desconhecido usa o de "Respostas"
    const dominio = e.dominio ?? ex?.dominio ?? (ex ? DOMINIO_DO_FLUXO[ex.fluxo] : undefined) ?? null;
    const onde = (e.onde ?? []).filter((p) => Array.isArray(p) && p.length === 2).map(([a, b]) => [String(a), String(b)] as [string, string]);
    const caminho = await this.caminhoLivre(`entregas/${dataNoFuso(quando, this.ctx.config.fuso)}-${slug(e.titulo)}.md`);

    const fm: Record<string, unknown> = {
      tipo: "entrega",
      tipo_entrega: tipo,
      titulo: e.titulo,
      resumo: e.resumo,
      execucao: e.execucao,
      onde,
      dominio,
      criada: new Date(quando).toISOString(),
      ...(e.artefato ? { artefato: e.artefato } : {}),
      ...(ex?.decisao ? { decisao: decisaoDaNota(ex.decisao) } : {}),
    };
    const autor: Autor = ex ? { tipo: "execucao", id: ex.id, titulo: ex.titulo } : { tipo: "voce" };
    await this.gravar(caminho, fm, e.md, autor);

    const id = this.idNovo(e.execucao, tipo === "problema");
    this.ctx.db
      .prepare(
        "INSERT INTO entregas (id, execucao, tipo, titulo, resumo, md, onde, caminho, dominio, artefato, quando, lida) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)",
      )
      .run(id, e.execucao, tipo, e.titulo, e.resumo, e.md, JSON.stringify(onde), caminho, dominio, e.artefato ?? null, quando);

    const entrega = this.obter(id)!;
    if (ex && id === ex.id) this.nucleo.registrar(ex.id, { tipo: "entrega", entrega: id });
    const atual = ex ? this.nucleo.obter(ex.id) : undefined;
    // o evento `entrega` leva a execução com o campo `entrega` preenchido, como o app.js espera (r.id, r.entrega.titulo)
    const execucaoDaLoja = atual ? { ...this.nucleo.paraLoja(atual), entrega: daLoja(entrega) } : { id: e.execucao, entrega: daLoja(entrega) };
    this.ctx.eventos.emitir("entrega", execucaoDaLoja);
    this.ctx.eventos.mudou({ recurso: "entregas", id, op: "criou", dado: entrega });
    return { id, caminho };
  }

  /** O id da principal é o da execução; uma de problema toma o lugar dela (a anterior ganha sufixo). */
  private idNovo(execucao: string, problema: boolean): string {
    const ids = (this.ctx.db.prepare("SELECT id FROM entregas WHERE execucao = ?").all(execucao) as Array<{ id: string }>).map((r) => r.id);
    if (!ids.includes(execucao)) return execucao;
    let k = 2;
    while (ids.includes(`${execucao}-${k}`)) k++;
    if (!problema) return `${execucao}-${k}`;
    this.ctx.db.prepare("UPDATE entregas SET id = ? WHERE id = ?").run(`${execucao}-${k}`, execucao);
    return execucao;
  }

  private dentroDoCofre(caminho: string): string {
    const raiz = resolve(this.ctx.config.pastaDoCofre);
    const abs = resolve(raiz, caminho);
    if (abs !== raiz && !abs.startsWith(raiz + sep)) throw new Error(`Caminho fora do cofre: ${caminho}`);
    return abs;
  }

  private async existe(caminho: string): Promise<boolean> {
    const c = this.cofre;
    return c ? c.existe(caminho) : existsSync(this.dentroDoCofre(caminho));
  }

  private async caminhoLivre(base: string): Promise<string> {
    let c = base;
    for (let k = 2; await this.existe(c); k++) c = base.replace(/\.md$/, `-${k}.md`);
    return c;
  }

  private async gravar(caminho: string, fm: Record<string, unknown>, corpo: string, autor: Autor) {
    const c = this.cofre;
    if (c) {
      await c.gravarNota(caminho, { fm, corpo }, autor);
      return;
    }
    const abs = this.dentroDoCofre(caminho);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, escreverNota({ fm, corpo }), "utf8");
  }

  /** A decisão (aprovar/recusar) também fica na nota da entrega. */
  async gravarDecisao(execucao: string, decisao: NonNullable<Execucao["decisao"]>): Promise<void> {
    const linhas = this.ctx.db.prepare("SELECT caminho FROM entregas WHERE execucao = ?").all(execucao) as Array<{ caminho: string }>;
    for (const { caminho } of linhas) {
      try {
        const c = this.cofre;
        const nota = c ? await c.lerNota(caminho) : analisarNota(await readFile(this.dentroDoCofre(caminho), "utf8"));
        const fm = { ...nota.fm, decisao: decisaoDaNota(decisao) };
        const autor: Autor = { tipo: "voce" };
        await this.gravar(caminho, fm, nota.corpo, autor);
      } catch {
        // a nota pode ter sido movida ou apagada pelo usuário: a decisão continua no SQLite
      }
    }
  }

  obter(id: string): Entrega | undefined {
    const l = this.ctx.db.prepare("SELECT * FROM entregas WHERE id = ?").get(id) as Linha | undefined;
    return l ? this.completar(l) : undefined;
  }

  /** Pelo id da entrega ou da execução (a principal, ou a mais nova). */
  achar(id: string): Entrega | undefined {
    const direto = this.obter(id);
    if (direto) return direto;
    const l = this.ctx.db.prepare("SELECT * FROM entregas WHERE execucao = ? ORDER BY quando DESC LIMIT 1").get(id) as Linha | undefined;
    return l ? this.completar(l) : undefined;
  }

  listar(f: { tipo?: string; dominio?: string; q?: string; lida?: boolean; execucao?: string; limite?: number } = {}): Entrega[] {
    const onde: string[] = [];
    const args: Array<string | number> = [];
    if (f.tipo) (onde.push("tipo = ?"), args.push(f.tipo));
    if (f.dominio) (onde.push("dominio = ?"), args.push(f.dominio));
    if (f.execucao) (onde.push("execucao = ?"), args.push(f.execucao));
    if (f.lida !== undefined) (onde.push("lida = ?"), args.push(f.lida ? 1 : 0));
    if (f.q) {
      const q = `%${f.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
      onde.push("(titulo LIKE ? ESCAPE '\\' OR resumo LIKE ? ESCAPE '\\' OR md LIKE ? ESCAPE '\\')");
      args.push(q, q, q);
    }
    const sql = `SELECT * FROM entregas ${onde.length ? "WHERE " + onde.join(" AND ") : ""} ORDER BY quando DESC, rowid DESC LIMIT ?`;
    args.push(f.limite ?? 200);
    return (this.ctx.db.prepare(sql).all(...args) as unknown as Linha[]).map((l) => this.completar(l));
  }

  marcarLida(id: string): Entrega | undefined {
    const e = this.achar(id);
    if (!e) return undefined;
    if (!e.lida) {
      this.ctx.db.prepare("UPDATE entregas SET lida = 1 WHERE id = ?").run(e.id);
      this.avisarLida([e]);
    }
    return { ...e, lida: true };
  }

  marcarTodas(ids?: string[]): number {
    const alvo = ids?.length ? ids.map((i) => this.achar(i)).filter((e): e is Entrega => !!e && !e.lida) : this.listar({ lida: false, limite: 100000 });
    const st = this.ctx.db.prepare("UPDATE entregas SET lida = 1 WHERE id = ?");
    for (const e of alvo) st.run(e.id);
    if (alvo.length) this.avisarLida(alvo);
    return alvo.length;
  }

  private avisarLida(es: Entrega[]) {
    if (es.length === 1) {
      const e = es[0]!;
      this.ctx.eventos.mudou({ recurso: "entregas", id: e.id, op: "mudou", dado: { ...e, lida: true } });
      const ex = this.nucleo.obter(e.execucao);
      if (ex && ex.entrega === e.id) this.ctx.eventos.mudou({ recurso: "execucoes", id: ex.id, op: "mudou", dado: this.nucleo.paraLoja(ex) });
    } else {
      this.ctx.eventos.mudou({ recurso: "entregas", op: "recarregar" });
      this.ctx.eventos.mudou({ recurso: "execucoes", op: "recarregar" });
    }
  }

  /** A entrega dentro da execução (`r.entrega`), como a loja guarda. */
  daLoja(id: string): EntregaDaLoja | null {
    const e = this.obter(id);
    return e ? daLoja(e) : null;
  }

  private completar(l: Linha): Entrega {
    const ex = this.nucleo.obter(l.execucao);
    return {
      id: l.id,
      execucao: l.execucao,
      tipo: l.tipo,
      titulo: l.titulo,
      resumo: l.resumo,
      md: l.md,
      onde: JSON.parse(l.onde) as Array<[string, string]>,
      quando: l.quando,
      lida: !!l.lida,
      caminho: l.caminho,
      artefato: l.artefato,
      dominio: l.dominio,
      decisao: ex?.decisao ?? null,
      gatilho: ex?.gatilho ?? null,
      fluxo: ex?.fluxo ?? null,
    };
  }
}

function daLoja(e: EntregaDaLoja): EntregaDaLoja {
  return {
    id: e.id,
    tipo: e.tipo,
    titulo: e.titulo,
    resumo: e.resumo,
    md: e.md,
    onde: e.onde,
    quando: e.quando,
    lida: e.lida,
    caminho: e.caminho,
    artefato: e.artefato ?? null,
    dominio: e.dominio ?? null,
  };
}

function decisaoDaNota(d: NonNullable<Execucao["decisao"]>) {
  return { tipo: d.tipo, quando: new Date(d.quando).toISOString(), ...(d.editado ? { editado: true } : {}), ...(d.nota ? { nota: d.nota } : {}) };
}

