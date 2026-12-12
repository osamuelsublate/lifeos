import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";
import { CheckinDeHabito, Habito as SchemaHabito, validarFrontmatter } from "../contrato/notas.ts";
import type { Autor, NotaLida, ServicoCofre } from "../contrato/servicos.ts";
import { transacao, type Banco } from "../db/index.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import {
  atualizarLinha,
  carimbo,
  chavesDasLinhas,
  deColunas,
  entregarRelatorio,
  guardarRelatorio,
  hashDe,
  inserir,
  marcaDoArquivo,
  marcarVista,
  mdDoRelatorio,
  origensVistas,
  paraColunas,
  relatorioGuardado,
  type Colunas,
  type DeFora,
  type Relatorio,
} from "./banco.ts";
import { VOCE, arquivosDe, cofreDe, conflito, emFila, emitir, invalido, lerJsonl, lerNotas, limpar, naoAchou, normalizarValor, slug } from "./comum.ts";
import {
  SIGLAS,
  dataValida,
  decHora,
  diaDaSemana,
  diasDe,
  hoje as hojeNoFuso,
  horaDec,
  horaValida,
  indiceDoFrontDaSigla,
  isoDoInstante,
  siglaDoIndiceDoFront,
  somarDias,
  type Sigla,
} from "./tempo.ts";

/**
 * Hábitos (docs/03-agenda.md §7). Desde a onda 6.4 da reestruturação, moram no `lifeos.db`: a definição na tabela
 * `habitos` e cada check-in uma linha em `habitos_registros` (`{ habito, data, valor, em }`; a última linha de um dia
 * vale, e `valor: 0` desfaz). As notas `habitos/<slug>.md` e o `habitos/registro.jsonl` de antes foram importados na
 * primeira leitura e ficaram no cofre como estavam.
 *
 * A forma da API é a de `HABITOS` em dados/agenda.js: `seq` (dias seguidos até ontem), `hoje` (feito hoje), `hist` (os
 * 34 dias antes de hoje, o mais antigo primeiro: 1 feito, 0 não feito, −1 não era dia) e os números do painel.
 */

export const PASTA = "habitos";
export const REGISTRO = "habitos/registro.jsonl";
const DIAS_DO_HIST = 34;
const UTEIS: Sigla[] = ["seg", "ter", "qua", "qui", "sex"];

const dias = z.array(z.union([z.number().int().min(0).max(6), z.enum(SIGLAS)]));
const hora = z.union([z.string().refine(horaValida, "hora no formato HH:MM"), z.null(), z.literal("")]);
export const EntradaHabito = z
  .object({
    nome: z.string(),
    icone: z.string(),
    ic: z.string(),
    cor: z.string(),
    repete: z.enum(["dia", "uteis", "semana"]),
    dias: dias.nullable(),
    inicio: hora,
    fim: hora,
    lista: z.string().nullable(),
    dominio: z.string().nullable(),
    meta: z.union([z.string(), z.number()]),
    unidade: z.string(),
    semanal: z.boolean(),
    arquivado: z.boolean(),
    pausado: z.boolean(),
    nota: z.string().nullable(),
  })
  .partial();

export const EntradaCheckin = z.object({
  data: z.string().refine(dataValida, "data no formato AAAA-MM-DD").optional(),
  valor: z.number().min(0).optional(),
  feito: z.boolean().optional(),
});

type Checkins = Map<string, Map<string, number>>;

/** Uma linha do registro antigo na forma do schema (o cofre-modelo escreve `feito: true | false`; o schema, `valor`). */
function checkinDe(l: unknown) {
  if (l && typeof l === "object" && (l as Record<string, unknown>).valor === undefined && typeof (l as Record<string, unknown>).feito === "boolean")
    (l as Record<string, unknown>).valor = (l as Record<string, unknown>).feito ? 1 : 0;
  return CheckinDeHabito.safeParse(l);
}

function juntar(linhas: Iterable<{ habito: string; data: string; valor: number }>): Checkins {
  const m: Checkins = new Map();
  for (const r of linhas) {
    let h = m.get(r.habito);
    if (!h) m.set(r.habito, (h = new Map()));
    h.set(r.data, r.valor);
  }
  return m;
}

/** habito → data → valor (a última linha do dia vale), do `registro.jsonl` de antes: a conferência da importação. */
export async function lerCheckinsDoArquivo(cofre: ServicoCofre): Promise<Checkins> {
  const ok = [];
  for (const l of await lerJsonl(cofre, REGISTRO)) {
    const r = checkinDe(l);
    if (r.success) ok.push(r.data);
  }
  return juntar(ok);
}

/** habito → data → valor, do banco (na ordem em que foram marcados). */
export function lerCheckins(db: Banco): Checkins {
  return juntar(db.prepare("SELECT habito, data, valor FROM habitos_registros ORDER BY seq").all() as Array<{ habito: string; data: string; valor: number }>);
}

/** O hábito cai nesta data? (sem `dias`: todo dia; 'uteis': segunda a sexta.) */
export function ehDia(fm: Record<string, unknown>, data: string): boolean {
  if (fm.pausado === true || fm.arquivado === true) return false;
  const ds = Array.isArray(fm.dias) && fm.dias.length ? (fm.dias as Sigla[]) : fm.repete === "uteis" ? UTEIS : null;
  return ds ? ds.includes(SIGLAS[diaDaSemana(data)]!) : true;
}

export function habitoParaApi(n: NotaLida, checkins: Checkins, hoje: string) {
  const fm = n.fm;
  const id = n.caminho.split("/").pop()!.replace(/\.md$/, "");
  const reg = checkins.get(id) ?? new Map<string, number>();
  const feitoEm = (d: string) => (reg.get(d) ?? 0) > 0;
  const criada = typeof fm.criada === "string" ? fm.criada.slice(0, 10) : null;
  // um dia antes de o hábito existir não conta (a menos que já tenha check-in nele)
  const conta = (d: string) => ehDia(fm, d) && (!criada || d >= criada || reg.has(d));

  const hist = diasDe(somarDias(hoje, -DIAS_DO_HIST), somarDias(hoje, -1)).map((d) => (!conta(d) ? -1 : feitoEm(d) ? 1 : 0));
  let seq = 0;
  for (let d = somarDias(hoje, -1), k = 0; k < 3660; d = somarDias(d, -1), k++) {
    if (criada && d < criada && !reg.has(d)) break;
    if (!conta(d)) continue;
    if (!feitoEm(d)) break;
    seq++;
  }
  const hojeEDia = ehDia(fm, hoje);
  const feitoHoje = feitoEm(hoje);

  // a melhor sequência: todos os dias que contam, do primeiro registro (ou da criação) até hoje
  const primeiro = [criada, ...reg.keys()].filter((x): x is string => !!x).sort()[0] ?? hoje;
  let melhor = 0;
  let corrida = 0;
  for (const d of diasDe(primeiro < hoje ? primeiro : hoje, hoje)) {
    if (!conta(d)) continue;
    if (feitoEm(d)) melhor = Math.max(melhor, ++corrida);
    else if (d !== hoje) corrida = 0;
  }
  const mes = diasDe(`${hoje.slice(0, 7)}-01`, hoje).filter(conta);
  const total = [...reg.values()].filter((v) => v > 0).length;

  const dsFront = Array.isArray(fm.dias) && fm.dias.length ? (fm.dias as string[]).map(indiceDoFrontDaSigla).sort((a, b) => a - b) : null;
  const inicio = typeof fm.inicio === "string" ? fm.inicio : null;
  const metaTxt =
    typeof fm.descricao === "string"
      ? fm.descricao
      : typeof fm.meta === "string"
        ? fm.meta
        : typeof fm.meta === "number"
          ? `${fm.meta}${fm.unidade ? " " + fm.unidade : ""}`
          : "";
  return {
    id,
    caminho: n.caminho,
    nome: String(fm.nome ?? id),
    ic: (fm.icone as string | undefined) ?? "sprout",
    icone: (fm.icone as string | undefined) ?? "sprout",
    cor: (fm.cor as string | undefined) ?? null,
    meta: metaTxt,
    metaNum: typeof fm.meta === "number" ? fm.meta : null,
    unidade: (fm.unidade as string | undefined) ?? null,
    dominio: (fm.lista as string | undefined) ?? null,
    lista: (fm.lista as string | undefined) ?? null,
    repete: (fm.repete as string | undefined) ?? (dsFront ? "semana" : "dia"),
    ...(dsFront ? { dias: dsFront } : {}),
    inicio,
    fim: (fm.fim as string | undefined) ?? (inicio ? decHora(horaDec(inicio) + 0.5) : null),
    semanal: fm.semanal === true,
    pausado: fm.pausado === true,
    arquivado: fm.arquivado === true,
    nota: (fm.nota as string | undefined) ?? null,
    criada: (fm.criada as string | undefined) ?? null,
    seq,
    hoje: feitoHoje,
    hojeEDia,
    valorHoje: reg.get(hoje) ?? 0,
    hist,
    numeros: {
      atual: seq + (feitoHoje ? 1 : 0),
      melhor: Math.max(melhor, seq + (feitoHoje ? 1 : 0)),
      total,
      taxa: mes.length ? Math.round((mes.filter(feitoEm).length / mes.length) * 100) : 0,
    },
  };
}
export type HabitoApi = ReturnType<typeof habitoParaApi>;

const caminhosDeDefinicao = async (cofre: ServicoCofre) =>
  (await arquivosDe(cofre, PASTA, ".md", false)).filter((c) => c.split("/").length === 2 && !c.endsWith("/CLAUDE.md"));

/** As definições nas notas de antes: a conferência da importação. */
async function lerDefinicoesDoArquivo(cofre: ServicoCofre): Promise<NotaLida[]> {
  return (await lerNotas(cofre, await caminhosDeDefinicao(cofre))).filter((n) => n.fm.tipo === "habito");
}

// ------------------------------------------------------------------ o banco (reestruturação, onda 6.4)

const COLUNAS: Colunas = {
  nome: "texto",
  icone: "texto",
  cor: "texto",
  repete: "texto",
  dias: "json",
  inicio: "texto",
  fim: "texto",
  lista: "texto",
  meta: "numero",
  unidade: "texto",
  descricao: "texto",
  semanal: "bool",
  arquivado: "bool",
  pausado: "bool",
  nota: "texto",
  criada: "texto",
  tags: "json",
};

interface LinhaHabito {
  id: string;
  caminho: string;
  corpo: string;
  atualizada: number;
  [coluna: string]: unknown;
}

function notaDaLinha(l: LinhaHabito): NotaLida {
  const fm = deColunas(l, COLUNAS, "habito");
  return { caminho: l.caminho, fm, corpo: l.corpo, validacao: validarFrontmatter(fm), ligacoes: [], mtime: l.atualizada };
}

function valoresDoHabito(id: string, fm: Record<string, unknown>, corpo: string): Record<string, SQLInputValue> {
  const { valores, extras } = paraColunas(fm, COLUNAS);
  return { id, caminho: `${PASTA}/${id}.md`, ...valores, corpo, extras, atualizada: Date.now() };
}

const definicoes = (db: Banco): NotaLida[] => (db.prepare("SELECT * FROM habitos ORDER BY rowid").all() as unknown as LinhaHabito[]).map(notaDaLinha);

const ROTULOS: Record<string, string> = {
  notas_lidas: "Notas lidas em habitos/",
  habitos: "Hábitos nas notas",
  importados: "Hábitos importados",
  ja_no_banco: "Notas que já estavam no banco",
  repetidos: "Repetidos (o mesmo hábito já estava no banco)",
  nao_sao_habito: "Notas que não são hábito",
  linhas_lidas: "Linhas novas lidas no registro.jsonl",
  registros_importados: "Check-ins importados",
  de_fora: "Ficaram de fora (não deu para ler)",
};

/**
 * Traz para o banco os hábitos e os check-ins que ele ainda não viu, **sem mexer nas notas nem no `registro.jsonl`**.
 * Na primeira vez importa tudo, confere as contagens e as sequências e o mapa de calor (calculados das notas e do
 * banco, que têm de dar igual) e grava o relatório em `importacoes_cofre` e numa entrega. Depois, só olha notas novas
 * e o `registro.jsonl` se ele mudou (cada linha tem a sua chave: nada entra em dobro).
 */
export function importarHabitos(ctx: Contexto): Promise<Relatorio | null> {
  return emFila("habitos:importar", async () => {
    const c = cofreDe(ctx);
    const db = ctx.db;
    const primeira = !relatorioGuardado(db, "habitos");
    const caminhos = await caminhosDeDefinicao(c);
    const vistas = origensVistas(db, "habitos");
    const novos = caminhos.filter((x) => !vistas.has(x));
    const de_fora: DeFora[] = [];

    let texto = "";
    let lerRegistro = false;
    if (await c.existe(REGISTRO).catch(() => false)) {
      try {
        texto = await c.lerTexto(REGISTRO);
        lerRegistro = hashDe(texto) !== marcaDoArquivo(db, REGISTRO);
      } catch (e) {
        de_fora.push({ origem: REGISTRO, motivo: e instanceof Error ? e.message : String(e) });
      }
    }
    if (!primeira && !novos.length && !lerRegistro && !de_fora.length) return null;

    const lidas: Array<{ id: string; n: NotaLida }> = [];
    const naoSao: string[] = [];
    for (const caminho of novos) {
      try {
        const n = await c.lerNota(caminho);
        const fm = normalizarValor(n.fm) as Record<string, unknown>;
        if (fm.__frontmatter_invalido === true) de_fora.push({ origem: caminho, motivo: "o frontmatter não pôde ser lido (YAML quebrado)" });
        else if (fm.tipo !== "habito") naoSao.push(caminho);
        else lidas.push({ id: caminho.split("/").pop()!.replace(/\.md$/, ""), n: { ...n, fm } });
      } catch (e) {
        de_fora.push({ origem: caminho, motivo: e instanceof Error ? e.message : String(e) });
      }
    }

    const linhas: Array<{ origem: string; habito: string; data: string; valor: number; em: string }> = [];
    let linhasLidas = 0;
    if (lerRegistro) {
      const conhecidas = new Set(
        (db.prepare("SELECT origem FROM habitos_registros WHERE origem LIKE ?").all(`${REGISTRO}#%`) as Array<{ origem: string }>).map((r) => r.origem),
      );
      for (const l of chavesDasLinhas(REGISTRO, texto)) {
        if (conhecidas.has(l.origem)) continue;
        linhasLidas++;
        let obj: unknown;
        try {
          obj = JSON.parse(l.linha);
        } catch {
          de_fora.push({ origem: `${REGISTRO}, linha ${l.n}`, motivo: "não é JSON" });
          continue;
        }
        const r = checkinDe(obj);
        if (!r.success) {
          const i = r.error.issues[0];
          de_fora.push({ origem: `${REGISTRO}, linha ${l.n}`, motivo: `${i?.path.join(".") || "linha"}: ${i?.message}` });
          continue;
        }
        linhas.push({ origem: l.origem, ...r.data });
      }
    }

    let importados = 0;
    let registros = 0;
    const repetidos: string[] = [];
    transacao(db, () => {
      for (const caminho of naoSao) marcarVista(db, "habitos", caminho, "ignorada", "não é hábito");
      for (const { id, n } of lidas) {
        const r = inserir(db, "habitos", { ...valoresDoHabito(id, n.fm, n.corpo), origem: n.caminho }, "OR IGNORE");
        if (Number(r.changes) > 0) {
          importados++;
          marcarVista(db, "habitos", n.caminho, "importada");
        } else {
          repetidos.push(n.caminho); // um hábito criado na tela com o mesmo slug
          marcarVista(db, "habitos", n.caminho, "repetida", `o hábito ${id} já está no banco`);
        }
      }
      for (const l of linhas) if (Number(inserir(db, "habitos_registros", l, "OR IGNORE").changes) > 0) registros++;
      if (lerRegistro) marcarVista(db, "habitos_registros", `arquivo:${REGISTRO}`, "lido", hashDe(texto));
    });

    const contagens = {
      notas_lidas: novos.length,
      habitos: lidas.length,
      importados,
      ja_no_banco: caminhos.length - novos.length,
      repetidos: repetidos.length,
      nao_sao_habito: naoSao.length,
      linhas_lidas: linhasLidas,
      registros_importados: registros,
      de_fora: de_fora.length,
    };
    const detalhes: string[] = [];
    if (importados + repetidos.length !== lidas.length) detalhes.push(`${lidas.length} hábitos nas notas, ${importados} importados.`);
    if (registros !== linhas.length) detalhes.push(`${linhas.length} check-ins válidos no registro, ${registros} importados.`);
    if (primeira) {
      // as sequências, os números e o mapa de calor: das notas e do banco, têm de dar igual
      const h = hojeNoFuso(ctx.config.fuso);
      const antesDefs = await lerDefinicoesDoArquivo(c);
      const antesCk = await lerCheckinsDoArquivo(c);
      const depoisDefs = definicoes(db);
      const depoisCk = lerCheckins(db);
      const resumo = (x: HabitoApi) => JSON.stringify([x.id, x.seq, x.hoje, x.hist, x.numeros]);
      const antes = antesDefs.map((n) => resumo(habitoParaApi(n, antesCk, h))).sort();
      const depois = depoisDefs.map((n) => resumo(habitoParaApi(n, depoisCk, h))).sort();
      const diferentes = antes.filter((x, i) => x !== depois[i]).length + Math.abs(antes.length - depois.length);
      if (diferentes) detalhes.push(`${diferentes} hábitos com a sequência ou os números diferentes entre as notas e o banco.`);
      const vivo = (n: NotaLida) => n.fm.arquivado !== true;
      if (JSON.stringify(gradeDeHabitos(antesDefs.filter(vivo), antesCk, h)) !== JSON.stringify(gradeDeHabitos(depoisDefs.filter(vivo), depoisCk, h)))
        detalhes.push("O mapa de calor dos hábitos ficou diferente.");
    }
    const ok = detalhes.length === 0;
    if (ok) detalhes.push(`${importados} hábitos e ${registros} check-ins${primeira ? "; sequências e mapa de calor iguais aos das notas" : ""}.`);
    const rel: Relatorio = { recurso: "habitos", quando: isoDoInstante(Date.now(), ctx.config.fuso), primeira, contagens, de_fora, conferencia: { ok, detalhes } };
    if (primeira) {
      guardarRelatorio(db, rel);
      if (novos.length || linhasLidas || de_fora.length) {
        const resumo = `${importados} hábitos e ${registros} check-ins importados${de_fora.length ? `; ${de_fora.length} ficaram de fora` : ""}. ${ok ? "As contagens e as sequências batem." : "Há diferença."}`;
        await entregarRelatorio(ctx, "Hábitos no banco do LifeOS", resumo, mdDoRelatorio(rel, ROTULOS));
      }
    } else guardarRelatorio(db, { ...rel, recurso: "habitos:depois" });
    return rel;
  });
}

/** 52 semanas × 7 dias (segunda a domingo), a fração dos hábitos diários feitos em cada dia: o gráfico do Início. */
export function gradeDeHabitos(defs: NotaLida[], checkins: Checkins, hoje: string): number[][] {
  const segunda = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7));
  const comeco = somarDias(segunda, -51 * 7);
  const diarios = defs.filter((n) => n.fm.semanal !== true);
  return Array.from({ length: 52 }, (_, s) =>
    Array.from({ length: 7 }, (_, d) => {
      const dia = somarDias(comeco, s * 7 + d);
      if (dia > hoje) return 0;
      const doDia = diarios.filter((n) => ehDia(n.fm, dia));
      if (!doDia.length) return 0;
      const id = (n: NotaLida) => n.caminho.split("/").pop()!.replace(/\.md$/, "");
      return doDia.filter((n) => (checkins.get(id(n))?.get(dia) ?? 0) > 0).length / doDia.length;
    }),
  );
}

function aplicar(fm: Record<string, unknown>, e: z.infer<typeof EntradaHabito>): Record<string, unknown> {
  const n = { ...fm };
  if (typeof n.meta === "string") {
    // a meta em texto (cofre-modelo) vira a descrição; `meta` no schema é número
    n.descricao ??= n.meta;
    delete n.meta;
  }
  if (e.nome !== undefined) {
    if (!e.nome.trim()) throw invalido("Dê um nome para o hábito.");
    n.nome = e.nome.trim();
  }
  if (e.icone ?? e.ic) n.icone = e.icone ?? e.ic;
  if (e.cor !== undefined) n.cor = e.cor;
  if (e.repete !== undefined) {
    n.repete = e.repete;
    if (e.repete === "dia") n.dias = undefined;
    if (e.repete === "uteis") n.dias = [...UTEIS];
  }
  if (e.dias !== undefined) n.dias = e.dias?.length ? e.dias.map((d) => (typeof d === "number" ? siglaDoIndiceDoFront(d) : d)) : undefined;
  if (e.inicio !== undefined) {
    n.inicio = e.inicio || undefined;
    if (!e.inicio) n.fim = undefined;
    else if (e.fim === undefined) n.fim = decHora(horaDec(e.inicio) + 0.5); // o hábito reserva 30 minutos
  }
  if (e.fim !== undefined && n.inicio) {
    if (e.fim && horaDec(e.fim) <= horaDec(n.inicio as string)) throw invalido("O fim precisa ser depois do começo.");
    n.fim = e.fim || undefined;
  }
  const lista = e.lista !== undefined ? e.lista : e.dominio;
  if (lista !== undefined) n.lista = lista || undefined;
  if (typeof e.meta === "number") n.meta = e.meta;
  else if (typeof e.meta === "string") n.descricao = e.meta;
  if (e.unidade !== undefined) n.unidade = e.unidade;
  if (e.semanal !== undefined) n.semanal = e.semanal;
  if (e.arquivado !== undefined) n.arquivado = e.arquivado;
  if (e.pausado !== undefined) n.pausado = e.pausado || undefined;
  if (e.nota !== undefined) n.nota = e.nota || undefined;
  return limpar(n);
}

function validar(fm: Record<string, unknown>) {
  const r = SchemaHabito.safeParse(fm);
  if (!r.success) throw invalido(`Hábito inválido em ${r.error.issues[0]?.path.join(".")}: ${r.error.issues[0]?.message}.`);
}

export function criarServicoHabitos(ctx: Contexto) {
  const db = ctx.db;
  const hoje = () => hojeNoFuso(ctx.config.fuso);
  /** O cofre pronto e o que ainda estava só nas notas já no banco: toda operação começa aqui. */
  async function pronto(): Promise<ServicoCofre> {
    const c = cofreDe(ctx);
    await importarHabitos(ctx);
    return c;
  }

  function um(id: string): NotaLida {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw naoAchou("Hábito");
    const l = db.prepare("SELECT * FROM habitos WHERE id = ?").get(id) as unknown as LinhaHabito | undefined;
    if (!l) throw naoAchou("Hábito");
    return notaDaLinha(l);
  }

  const s = {
    async listar({ arquivados = false } = {}) {
      await pronto();
      const ck = lerCheckins(db);
      const h = hoje();
      return definicoes(db)
        .map((n) => habitoParaApi(n, ck, h))
        .filter((x) => arquivados || !x.arquivado)
        .sort((a, b) => String(a.criada ?? "").localeCompare(String(b.criada ?? "")) || a.nome.localeCompare(b.nome, "pt-BR"));
    },

    async grade() {
      await pronto();
      return gradeDeHabitos(
        definicoes(db).filter((n) => n.fm.arquivado !== true),
        lerCheckins(db),
        hoje(),
      );
    },

    async obter(id: string) {
      await pronto();
      return habitoParaApi(um(id), lerCheckins(db), hoje());
    },

    criar(campos: unknown, autor: Autor = VOCE) {
      void autor;
      const e = EntradaHabito.parse(campos ?? {});
      if (!e.nome?.trim()) throw invalido("Dê um nome para o hábito.");
      return emFila("habitos", async () => {
        const c = await pronto();
        const base = slug(e.nome!, "habito");
        const ocupado = async (id: string) => id === "registro" || !!db.prepare("SELECT 1 FROM habitos WHERE id = ?").get(id) || (await c.existe(`${PASTA}/${id}.md`));
        let id = base;
        for (let k = 2; await ocupado(id); k++) id = `${base}-${k}`;
        const fm = aplicar(
          { tipo: "habito", nome: "", repete: "dia", semanal: false, arquivado: false, tags: [], criada: isoDoInstante(Date.now(), ctx.config.fuso) },
          e,
        );
        validar(fm);
        inserir(db, "habitos", valoresDoHabito(id, fm, ""));
        const h = habitoParaApi(um(id), lerCheckins(db), hoje());
        emitir(ctx, "habitos", "criou", h.id, h);
        return h;
      });
    },

    atualizar(id: string, campos: unknown, autor: Autor = VOCE) {
      void autor;
      const e = EntradaHabito.parse(campos ?? {});
      return emFila("habitos", async () => {
        await pronto();
        const atual = um(id);
        const fm = aplicar(atual.fm, e);
        validar(fm);
        const { id: _id, caminho: _c, ...valores } = valoresDoHabito(id, fm, atual.corpo);
        void _id;
        void _c;
        atualizarLinha(db, "habitos", "id", id, valores);
        const h = habitoParaApi(um(id), lerCheckins(db), hoje());
        emitir(ctx, "habitos", "mudou", h.id, h);
        return h;
      });
    },

    /** Marca (ou desmarca) um dia. Sem `feito` nem `valor`, alterna. Só até hoje, e só em dia do hábito. */
    checkin(id: string, campos: unknown, autor: Autor = VOCE) {
      void autor;
      const e = EntradaCheckin.parse(campos ?? {});
      return emFila("habitos:registro", async () => {
        await pronto();
        const atual = um(id);
        const h = hoje();
        const data = e.data ?? h;
        if (data > h) throw invalido("Só dá para marcar até hoje.");
        if (!ehDia(atual.fm, data)) throw conflito("Não é dia deste hábito.");
        const antes = lerCheckins(db).get(id)?.get(data) ?? 0;
        const valor = e.valor !== undefined ? e.valor : e.feito !== undefined ? (e.feito ? 1 : 0) : antes > 0 ? 0 : 1;
        const linha = CheckinDeHabito.parse({ habito: id, data, valor, em: isoDoInstante(Date.now(), ctx.config.fuso) });
        inserir(db, "habitos_registros", linha);
        const r = habitoParaApi(atual, lerCheckins(db), h);
        emitir(ctx, "habitos", "mudou", id, r);
        return r;
      });
    },

    /** "Exportar para nota": os hábitos e todos os check-ins numa nota em `habitos/exportados/`. */
    async exportar(autor: Autor = VOCE) {
      const c = await pronto();
      const lista = await s.listar({ arquivados: true });
      const base = `${PASTA}/exportados/${carimbo(ctx.config.fuso)}`;
      let caminho = `${base}.md`;
      for (let k = 2; await c.existe(caminho); k++) caminho = `${base}-${k}.md`;
      const regs = db.prepare("SELECT habito, data, valor, em FROM habitos_registros ORDER BY seq").all() as Array<Record<string, unknown>>;
      const celula = (x: unknown) => String(x ?? "").replace(/\|/g, "\\|");
      const corpo = [
        "Os hábitos guardados no banco do LifeOS, como estavam ao exportar.",
        "",
        "| Hábito | Dias | Sequência | Melhor | Total | Arquivado |",
        "|---|---|---|---|---|---|",
        ...lista.map((x) => {
          const dias = Array.isArray(x.dias) ? x.dias.map((d) => siglaDoIndiceDoFront(d)).join(", ") : x.repete === "uteis" ? "dias úteis" : "todo dia";
          return `| ${celula(x.nome)} | ${dias} | ${x.numeros.atual} | ${x.numeros.melhor} | ${x.numeros.total} | ${x.arquivado ? "sim" : ""} |`;
        }),
        "",
        "## Check-ins",
        "",
        "No formato do `registro.jsonl`, um por linha:",
        "",
        "```jsonl",
        ...regs.map((r) => JSON.stringify({ habito: r.habito, data: r.data, valor: r.valor, em: r.em })),
        "```",
        "",
      ].join("\n");
      const fm = { tipo: "nota", titulo: `Hábitos exportados em ${caminho.split("/").pop()!.replace(/\.md$/, "")}`, tags: ["habitos"], criada: isoDoInstante(Date.now(), ctx.config.fuso) };
      await c.gravarNota(caminho, { fm, corpo }, autor);
      return { caminho, habitos: lista.length, registros: regs.length };
    },

    /**
     * Os check-ins dos últimos `dias` dias (contando hoje), por hábito: cada dia com o valor e se contava (era dia do
     * hábito e ele já existia). Para a ferramenta `habitos_listar` do Claude, que não lê mais o `registro.jsonl`.
     */
    async historico(dias = 7, { arquivados = false } = {}) {
      await pronto();
      const ck = lerCheckins(db);
      const h = hoje();
      const janela = diasDe(somarDias(h, -(Math.max(1, dias) - 1)), h);
      const r: Record<string, Array<{ data: string; valor: number; conta: boolean }>> = {};
      for (const n of definicoes(db)) {
        if (!arquivados && n.fm.arquivado === true) continue;
        const id = n.caminho.split("/").pop()!.replace(/\.md$/, "");
        const reg = ck.get(id) ?? new Map<string, number>();
        const criada = typeof n.fm.criada === "string" ? n.fm.criada.slice(0, 10) : null;
        r[id] = janela.map((d) => ({ data: d, valor: reg.get(d) ?? 0, conta: ehDia(n.fm, d) && (!criada || d >= criada || reg.has(d)) }));
      }
      return r;
    },

    importar: () => importarHabitos(ctx),
    relatorio: () => relatorioGuardado(db, "habitos"),
  };
  return s;
}
