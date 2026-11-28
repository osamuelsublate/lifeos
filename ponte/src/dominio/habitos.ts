import { z } from "zod";
import { CheckinDeHabito, Habito as SchemaHabito } from "../contrato/notas.ts";
import type { Autor, NotaLida, ServicoCofre } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { VOCE, arquivosDe, cofreDe, conflito, emFila, emitir, invalido, lerJsonl, lerNotaSeExiste, lerNotas, limpar, naoAchou, slug } from "./comum.ts";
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
 * Hábitos (docs/03-agenda.md §7): a definição em `habitos/<slug>.md`, cada check-in uma linha em
 * `habitos/registro.jsonl` (`{ habito, data, valor, em }`; a última linha de um dia vale, e `valor: 0` desfaz).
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

/** habito → data → valor (a última linha do dia vale). */
export async function lerCheckins(cofre: ServicoCofre): Promise<Checkins> {
  const m: Checkins = new Map();
  for (const l of await lerJsonl(cofre, REGISTRO)) {
    // o cofre-modelo escreve `feito: true | false`; o schema, `valor`
    if (l && typeof l === "object" && l.valor === undefined && typeof l.feito === "boolean") l.valor = l.feito ? 1 : 0;
    const r = CheckinDeHabito.safeParse(l);
    if (!r.success) continue;
    let h = m.get(r.data.habito);
    if (!h) m.set(r.data.habito, (h = new Map()));
    h.set(r.data.data, r.data.valor);
  }
  return m;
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

async function lerDefinicoes(cofre: ServicoCofre): Promise<NotaLida[]> {
  const caminhos = (await arquivosDe(cofre, PASTA, ".md", false)).filter((c) => c.split("/").length === 2 && !c.endsWith("/CLAUDE.md"));
  return (await lerNotas(cofre, caminhos)).filter((n) => n.fm.tipo === "habito");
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
  const cofre = () => cofreDe(ctx);
  const hoje = () => hojeNoFuso(ctx.config.fuso);

  async function um(c: ServicoCofre, id: string) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw naoAchou("Hábito");
    const n = await lerNotaSeExiste(c, `${PASTA}/${id}.md`);
    if (!n || n.fm.tipo !== "habito") throw naoAchou("Hábito");
    return n;
  }

  return {
    async listar({ arquivados = false } = {}) {
      const c = cofre();
      const [defs, ck] = await Promise.all([lerDefinicoes(c), lerCheckins(c)]);
      const h = hoje();
      return defs
        .map((n) => habitoParaApi(n, ck, h))
        .filter((x) => arquivados || !x.arquivado)
        .sort((a, b) => String(a.criada ?? "").localeCompare(String(b.criada ?? "")) || a.nome.localeCompare(b.nome, "pt-BR"));
    },

    async grade() {
      const c = cofre();
      const [defs, ck] = await Promise.all([lerDefinicoes(c), lerCheckins(c)]);
      return gradeDeHabitos(
        defs.filter((n) => n.fm.arquivado !== true),
        ck,
        hoje(),
      );
    },

    async obter(id: string) {
      const c = cofre();
      return habitoParaApi(await um(c, id), await lerCheckins(c), hoje());
    },

    criar(campos: unknown, autor: Autor = VOCE) {
      const e = EntradaHabito.parse(campos ?? {});
      if (!e.nome?.trim()) throw invalido("Dê um nome para o hábito.");
      return emFila("habitos", async () => {
        const c = cofre();
        const base = slug(e.nome!, "habito");
        let id = base;
        for (let k = 2; await c.existe(`${PASTA}/${id}.md`); k++) id = `${base}-${k}`;
        if (id === "registro") id = `${base}-2`;
        const fm = aplicar(
          { tipo: "habito", nome: "", repete: "dia", semanal: false, arquivado: false, tags: [], criada: isoDoInstante(Date.now(), ctx.config.fuso) },
          e,
        );
        validar(fm);
        const caminho = `${PASTA}/${id}.md`;
        const n = await c.gravarNota(caminho, { fm, corpo: "" }, autor);
        const h = habitoParaApi({ ...n, fm: { ...fm, ...n.fm }, caminho }, await lerCheckins(c), hoje());
        emitir(ctx, "habitos", "criou", h.id, h);
        return h;
      });
    },

    atualizar(id: string, campos: unknown, autor: Autor = VOCE) {
      const e = EntradaHabito.parse(campos ?? {});
      return emFila("habitos", async () => {
        const c = cofre();
        const atual = await um(c, id);
        const fm = aplicar(atual.fm, e);
        validar(fm);
        const n = await c.gravarNota(atual.caminho, { fm, corpo: atual.corpo }, autor);
        const h = habitoParaApi({ ...n, fm: { ...fm, ...n.fm }, caminho: atual.caminho }, await lerCheckins(c), hoje());
        emitir(ctx, "habitos", "mudou", h.id, h);
        return h;
      });
    },

    /** Marca (ou desmarca) um dia. Sem `feito` nem `valor`, alterna. Só até hoje, e só em dia do hábito. */
    checkin(id: string, campos: unknown, autor: Autor = VOCE) {
      const e = EntradaCheckin.parse(campos ?? {});
      return emFila("habitos:registro", async () => {
        const c = cofre();
        const atual = await um(c, id);
        const h = hoje();
        const data = e.data ?? h;
        if (data > h) throw invalido("Só dá para marcar até hoje.");
        if (!ehDia(atual.fm, data)) throw conflito("Não é dia deste hábito.");
        const antes = (await lerCheckins(c)).get(id)?.get(data) ?? 0;
        const valor = e.valor !== undefined ? e.valor : e.feito !== undefined ? (e.feito ? 1 : 0) : antes > 0 ? 0 : 1;
        const linha = CheckinDeHabito.parse({ habito: id, data, valor, em: isoDoInstante(Date.now(), ctx.config.fuso) });
        await c.acrescentarLinha(REGISTRO, linha, autor);
        const r = habitoParaApi(atual, await lerCheckins(c), h);
        emitir(ctx, "habitos", "mudou", id, r);
        return r;
      });
    },
  };
}
