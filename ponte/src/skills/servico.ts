import { existsSync } from "node:fs";
import { join } from "node:path";
import { agendadorDe, type ContextoDoAgendador, type RotinaNaTela } from "../agendador/agendador.ts";
import { gravarAtomico } from "../agendador/rotinas.ts";
import type { Execucao } from "../contrato/execucao.ts";
import type { CommitResumo, ServicoCofre, ServicoExecucoes, ServicoGit } from "../contrato/servicos.ts";
import { naoAchou } from "../nucleo/erros.ts";
import { analisarSkill, caminhoDaSkill, garantirPastaDaSkill, lerSkill, listarSkills, validarSkill, type Permissao, type SkillLida } from "./skills.ts";

/** Uma execução na lista da skill (aba Execuções e "última execução" da linha). */
export interface ExecucaoDaSkill {
  id: string;
  titulo: string;
  estado: string;
  gatilho: string;
  origem: string;
  rotina: string | null;
  quando: number;
  dur: number | null;
  custo: number;
}

export interface Aprendizado {
  data: string;
  txt: string;
  origem: string;
  hash: string;
  commit: string;
  menos: string[];
  mais: string[];
}

/** A skill na forma das páginas do protótipo (`loja.skills` + `assets/dados/skills.js`). */
export interface SkillNaTela {
  nome: string;
  slug: string;
  desc: string;
  /** Sempre nulo: a skill não tem modelo (regra 6). */
  modelo: null;
  esforco: null;
  usos: number;
  fluxo: string;
  conectores: string[];
  le: string[];
  escreve: string[];
  rotinas: string[];
  quando: string;
  regras: string[];
  exemplos: string[];
  perms: Permissao[];
  ferramentas: string[];
  custoMedio: number;
  teto: number;
  criada: string;
  semanas: number[];
  ultima: ExecucaoDaSkill | null;
  arquivo: string;
}

export interface PaginaDaSkill extends SkillNaTela {
  texto: string;
  fm: Record<string, unknown>;
  corpo: string;
  linhas: number;
  bytes: number;
  execucoes: ExecucaoDaSkill[];
  rotinasQueUsam: Array<Pick<RotinaNaTela, "id" | "nome" | "modelo" | "quando" | "proxima" | "ligada">>;
  aprendizados: Aprendizado[];
}

/** Teto por execução quando nenhuma rotina diz outro (o mesmo padrão do protótipo). */
const TETO_PADRAO = 0.2;
const SEMANA_MS = 7 * 864e5;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function dataCurta(t: number | string, fuso: string): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return String(t);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return `${Number(p.day)} ${MESES[Number(p.month) - 1]} ${p.year}`;
}

const comandoDe = (skill: string) => skill.trim().split(/\s+/)[0] ?? skill;

function paraLista(ex: Execucao): ExecucaoDaSkill {
  return {
    id: ex.id,
    titulo: ex.titulo,
    estado: ex.estado,
    gatilho: ex.gatilho,
    origem: ex.origem,
    rotina: ex.rotina ?? null,
    quando: ex.inicio,
    dur: ex.fim ? Math.round((ex.fim - ex.inicio) / 1000) : null,
    custo: ex.custo ?? 0,
  };
}

export class ServicoDeSkills {
  constructor(private readonly ctx: ContextoDoAgendador) {}

  private get raiz() {
    return this.ctx.config.pastaDoCofre;
  }

  private rotinasDa(slug: string): RotinaNaTela[] {
    return agendadorDe(this.ctx)
      .listarNaTela()
      .filter((r) => !r.erro && comandoDe(r.skill) === `/${slug}`);
  }

  /** As execuções da skill: as do serviço de execuções (se ele listar) e as das rotinas que a usam. */
  execucoesDa(slug: string, rotinas: RotinaNaTela[], limite = 50): ExecucaoDaSkill[] {
    const servico = this.ctx.servicos.get("execucoes") as ServicoExecucoes | undefined;
    const porId = new Map<string, ExecucaoDaSkill>();
    if (servico?.listar) {
      try {
        for (const ex of servico.listar({ fluxo: `/${slug}`, limite })) porId.set(ex.id, paraLista(ex));
      } catch {
        /* sem lista: fica só o que o agendador sabe */
      }
    }
    const ag = agendadorDe(this.ctx);
    for (const r of rotinas) {
      for (const h of ag.historico(r.id, limite)) {
        if (!h.id || porId.has(h.id)) continue;
        const ex = servico?.obter?.(h.id);
        porId.set(
          h.id,
          ex ? paraLista(ex) : { id: h.id, titulo: r.nome, estado: h.estado, gatilho: "rotina", origem: "rotina", rotina: r.id, quando: h.quando, dur: h.dur, custo: h.custo },
        );
      }
    }
    return [...porId.values()].sort((a, b) => b.quando - a.quando).slice(0, limite);
  }

  private formar(s: SkillLida, rotinas: RotinaNaTela[], execucoes: ExecucaoDaSkill[]): SkillNaTela {
    const a = analisarSkill(s);
    const agora = Date.now();
    const semanas = Array.from({ length: 12 }, (_, i) => {
      const fim = agora - (11 - i) * SEMANA_MS;
      return execucoes.filter((e) => e.quando > fim - SEMANA_MS && e.quando <= fim).length;
    });
    const comCusto = execucoes.filter((e) => e.custo > 0);
    return {
      nome: a.nome,
      slug: s.slug,
      desc: a.desc,
      modelo: null,
      esforco: null,
      usos: execucoes.length,
      fluxo: a.nome,
      conectores: a.conectores,
      le: a.le,
      escreve: a.escreve,
      rotinas: rotinas.map((r) => r.id),
      quando: a.quando,
      regras: a.regras,
      exemplos: a.exemplos.length ? a.exemplos : [a.nome],
      perms: a.perms,
      ferramentas: a.ferramentas,
      custoMedio: comCusto.length ? +(comCusto.reduce((n, e) => n + e.custo, 0) / comCusto.length).toFixed(4) : 0,
      teto: rotinas.length ? Math.max(...rotinas.map((r) => r.teto)) : TETO_PADRAO,
      criada: dataCurta(s.mtime, this.ctx.config.fuso),
      semanas,
      ultima: execucoes[0] ?? null,
      arquivo: s.caminho,
    };
  }

  listar(): SkillNaTela[] {
    const todas = agendadorDe(this.ctx).listarNaTela().filter((r) => !r.erro);
    return listarSkills(this.raiz).map((s) => {
      const rotinas = todas.filter((r) => comandoDe(r.skill) === `/${s.slug}`);
      return this.formar(s, rotinas, this.execucoesDa(s.slug, rotinas));
    });
  }

  async pagina(slug: string): Promise<PaginaDaSkill> {
    const s = lerSkill(this.raiz, slug);
    if (!s) throw naoAchou(`A skill /${slug} não existe. Ela pode ter sido arquivada, ou o nome mudou.`);
    const rotinas = this.rotinasDa(slug);
    const execucoes = this.execucoesDa(slug, rotinas);
    const base = this.formar(s, rotinas, execucoes);
    const aprendizados = await this.aprendizadosDe(s.caminho);
    const maisAntigo = aprendizados[aprendizados.length - 1];
    return {
      ...base,
      criada: maisAntigo ? maisAntigo.data : base.criada,
      texto: s.texto,
      fm: s.fm,
      corpo: s.corpo,
      linhas: s.texto.split("\n").length - (s.texto.endsWith("\n") ? 1 : 0),
      bytes: Buffer.byteLength(s.texto),
      execucoes,
      rotinasQueUsam: rotinas.map((r) => ({ id: r.id, nome: r.nome, modelo: r.modelo, quando: r.quando, proxima: r.proxima, ligada: r.ligada })),
      aprendizados,
    };
  }

  /** Aprendizados = os commits que mudaram o `SKILL.md` (se o serviço de git existir). */
  private async aprendizadosDe(caminho: string): Promise<Aprendizado[]> {
    const git = this.ctx.servicos.get("git") as ServicoGit | undefined;
    if (!git?.log) return [];
    let commits: CommitResumo[];
    try {
      commits = await git.log(caminho, 50);
    } catch {
      return [];
    }
    return commits.map((c) => ({
      data: dataCurta(c.quando, this.ctx.config.fuso),
      txt: c.assunto,
      origem: c.execucao ? `execução #${c.execucao}` : c.autor || "você",
      hash: c.hash.slice(0, 7),
      commit: c.hash,
      menos: [],
      mais: [],
    }));
  }

  /** `PUT /api/skills/:nome`: grava o arquivo (tipo A). Recusa `model`/`effort` no cabeçalho. */
  async gravar(slug: string, texto: string): Promise<PaginaDaSkill> {
    validarSkill(texto, slug);
    const existia = existsSync(join(this.raiz, ".claude", "skills", slug, "SKILL.md"));
    const caminho = caminhoDaSkill(slug);
    const arquivo = garantirPastaDaSkill(this.raiz, slug);
    const cofre = this.ctx.servicos.get("cofre") as ServicoCofre | undefined;
    if (cofre?.gravarTexto) {
      await cofre.gravarTexto(caminho, texto, { tipo: "voce" });
    } else {
      gravarAtomico(arquivo, texto);
      const git = this.ctx.servicos.get("git") as ServicoGit | undefined;
      git?.marcarMudancaDoUsuario?.(caminho, `editou a skill /${slug}`);
    }
    const pagina = await this.pagina(slug);
    const { texto: _t, corpo: _c, fm: _f, aprendizados: _a, execucoes: _e, rotinasQueUsam: _r, linhas: _l, bytes: _b, ...resumo } = pagina;
    this.ctx.eventos.mudou({ recurso: "skills", id: slug, op: existia ? "mudou" : "criou", dado: resumo });
    return pagina;
  }
}

export function skillsDe(ctx: ContextoDoAgendador): ServicoDeSkills {
  let s = ctx.servicos.get("skills") as ServicoDeSkills | undefined;
  if (!s) {
    s = new ServicoDeSkills(ctx);
    ctx.servicos.set("skills", s);
  }
  return s;
}
