import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { z } from "zod";
import type { NovaAcao, OperacaoDeAcao } from "../contrato/acoes.ts";
import { Evento as SchemaEvento } from "../contrato/notas.ts";
import type { Autor, ServicoAcoes, ServicoCofre } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { ErroDaPonte } from "../nucleo/erros.ts";
import {
  VOCE,
  arquivosDe,
  capitalizar,
  cofreDe,
  conflito,
  emFila,
  emitir,
  escreverYaml,
  idAleatorio,
  invalido,
  lerNotaSeExiste,
  lerNotas,
  lerTextoSeExiste,
  lerYaml,
  limpar,
  naoAchou,
  normalizarValor,
  slug,
} from "./comum.ts";
import { contarAntes, deRrule, deslocarRegra, excecoesDaRrule, ocorreEm, ocorrencias, repParaFront, repeticaoDeEntrada, type Repeticao } from "./repeticao.ts";
import { lerTarefasDoBanco, tarefaParaApi } from "./tarefas.ts";
import {
  dataValida,
  decHora,
  diaDaSemana,
  diasEntre,
  hoje as hojeNoFuso,
  horaDec,
  horaValida,
  instanteDe,
  isoDoInstante,
  isoLocal,
  partes,
  somarDias,
} from "./tempo.ts";

/** A fila recusa na hora quando não há conector (estado `falhou`): a rota responde 409 em vez de mostrar otimista. */
function conferirAcao<T extends { estado: string; erro: string | null }>(a: T): T {
  if (a.estado === "falhou") throw new ErroDaPonte(409, "sem_conector", a.erro ?? "Conecte a integração no Claude.");
  return a;
}

/**
 * A agenda (docs/03-agenda.md §5): as agendas em `agenda/agendas.yaml`, os eventos `local` em
 * `agenda/eventos/<id>.md` (schema `Evento`) e o espelho dos eventos do Google em `agenda/espelho/AAAA-MM.json`, que a
 * rotina do Claude escreve (aqui só se lê).
 *
 * Mudar um evento de agenda `google` ou `demonstracao` NÃO escreve no Google: vira uma ação na fila
 * (`servico(ctx, "acoes").enfileirar`, contrato/acoes.ts) e a rota devolve o objeto otimista com `pendente: true`.
 *
 * A forma da API segue `eventos` de dados/agenda.js: `nome`, `cal`, `ini`/`fim` em horas decimais, `onde`, `desc`,
 * `pessoas: [{ nome }]` e `rep` (a repetição do front), mais `data` (o dia, AAAA-MM-DD, que o cliente converte no
 * índice `dia`) e `inicio`/`termino` (ISO com o fuso). Os campos do cofre (`titulo`, `agenda`, `repete`…) vêm junto.
 */

export const ARQ_AGENDAS = "agenda/agendas.yaml";
export const PASTA_EVENTOS = "agenda/eventos";
export const PASTA_ESPELHO = "agenda/espelho";
export const PASTA_ANEXOS = "agenda/anexos";
const JANELA_MAX = 800;

// ------------------------------------------------------------------ agendas

export const TipoDeAgenda = z.enum(["local", "google", "demonstracao"]);
export const Agenda = z
  .object({
    id: z.string().min(1),
    nome: z.string().min(1),
    cor: z.string().default("var(--neutro)"),
    visivel: z.boolean().default(true),
    tipo: TipoDeAgenda.default("local"),
    externo_id: z.string().nullable().optional(),
  })
  .passthrough();
export type Agenda = z.infer<typeof Agenda>;

export const EntradaAgenda = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "id só com letras minúsculas, números e hífen"),
    nome: z.string(),
    cor: z.string(),
    visivel: z.boolean(),
    visível: z.boolean(),
    tipo: TipoDeAgenda,
    externo_id: z.string().nullable(),
  })
  .partial();

// ------------------------------------------------------------------ eventos: entrada

const pessoa = z.union([z.string(), z.object({ nome: z.string().optional(), email: z.string().optional() }).passthrough()]);
export const EntradaEvento = z
  .object({
    titulo: z.string(),
    nome: z.string(),
    agenda: z.string(),
    cal: z.string(),
    inicio: z.string(),
    fim: z.union([z.string(), z.number().min(0).max(24)]),
    termino: z.string(),
    data: z.string().refine(dataValida, "data no formato AAAA-MM-DD"),
    ini: z.union([z.number().min(0).max(24), z.string().refine(horaValida, "hora no formato HH:MM")]),
    duracao: z.number().int().positive(),
    dia_todo: z.boolean(),
    repete: z.unknown(),
    rep: z.unknown(),
    rrule: z.string().nullable(),
    pessoas: z.array(pessoa),
    link: z.string().nullable(),
    local: z.string().nullable(),
    onde: z.string().nullable(),
    descricao: z.string(),
    desc: z.string(),
    proposto: z.boolean(),
    dominio: z.string().nullable(),
    nota: z.string().nullable(),
    escopo: z.enum(["este", "seguintes", "todos"]),
    ocorrencia: z.string().refine(dataValida, "data no formato AAAA-MM-DD"),
    /** Os anexos que ficam (caminhos no cofre): tirar um anexo na janela grava a lista sem ele. Só os que já estavam. */
    anexos: z.array(z.string()),
  })
  .partial();
export type EntradaEvento = z.infer<typeof EntradaEvento>;

const CAMPOS_DE_TEMPO = new Set(["inicio", "fim", "termino", "data", "ini", "duracao", "dia_todo"]);

// ------------------------------------------------------------------ tempo de um evento

/** O tempo de um evento no fuso: dia todo (com dias de duração) ou com hora (com minutos de duração). */
export interface Tempo {
  diaTodo: boolean;
  data: string;
  hora: string | null;
  durMin: number;
  durDias: number;
}

const soData = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function instanteDoTexto(s: string, fuso: string): number {
  // sem deslocamento ("2026-11-28T10:00"): hora local do fuso
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(s);
  if (m) return instanteDe(m[1]!, m[2]!, fuso);
  const t = Date.parse(s);
  if (!Number.isFinite(t)) throw invalido(`Data e hora inválidas: ${s}.`);
  return t;
}

export function tempoDe(fm: Record<string, unknown>, fuso: string): Tempo {
  const inicio = String(fm.inicio ?? "");
  const fim = typeof fm.fim === "string" ? fm.fim : "";
  if (soData(inicio) || fm.dia_todo === true) {
    const data = inicio.slice(0, 10);
    const dfim = fim ? fim.slice(0, 10) : somarDias(data, 1);
    return { diaTodo: true, data, hora: null, durMin: 0, durDias: Math.max(1, diasEntre(data, dfim)) };
  }
  const t0 = instanteDoTexto(inicio, fuso);
  const p = partes(t0, fuso);
  const t1 = fim ? instanteDoTexto(fim, fuso) : t0 + 3600e3;
  return { diaTodo: false, data: p.data, hora: p.hora, durMin: Math.max(1, Math.round((t1 - t0) / 60000)), durDias: 0 };
}

function fmDoTempo(t: Tempo, fuso: string) {
  if (t.diaTodo) return { inicio: t.data, fim: somarDias(t.data, t.durDias), dia_todo: true };
  const t0 = instanteDe(t.data, t.hora!, fuso);
  return { inicio: isoLocal(t.data, t.hora!, fuso), fim: isoDoInstante(t0 + t.durMin * 60000, fuso), dia_todo: false };
}

/** Aplica os campos de tempo da entrada sobre um tempo (o do evento, ou o da ocorrência que você arrastou). */
export function novoTempo(base: Tempo | null, e: EntradaEvento, fuso: string): Tempo {
  const t: Tempo = base ? { ...base } : { diaTodo: false, data: "", hora: null, durMin: 60, durDias: 1 };
  if (e.inicio !== undefined) {
    if (soData(e.inicio)) {
      if (!dataValida(e.inicio)) throw invalido("O dia não existe.");
      t.data = e.inicio;
      t.diaTodo = e.dia_todo ?? true;
    } else {
      const p = partes(instanteDoTexto(e.inicio, fuso), fuso);
      t.data = p.data;
      t.hora = p.hora;
      t.diaTodo = e.dia_todo ?? false;
    }
  }
  if (e.dia_todo !== undefined) t.diaTodo = e.dia_todo;
  if (e.data !== undefined) t.data = e.data;
  if (e.ini !== undefined) {
    t.hora = typeof e.ini === "number" ? decHora(e.ini) : e.ini;
    if (e.dia_todo === undefined) t.diaTodo = false;
  }
  // `fim` como hora ("11:00") ou horas decimais (11) é no mesmo dia do começo; como texto ISO, é o instante
  const fimHora = typeof e.fim === "number" ? e.fim : typeof e.fim === "string" && horaValida(e.fim) ? horaDec(e.fim) : undefined;
  const fimTexto = e.termino ?? (typeof e.fim === "string" && fimHora === undefined ? e.fim : undefined);
  if (fimTexto !== undefined) {
    if (soData(fimTexto)) {
      if (!t.diaTodo) throw invalido("Um evento com horário termina numa data e hora.");
      t.durDias = diasEntre(t.data, fimTexto);
      if (t.durDias < 1) throw invalido("O fim precisa ser depois do começo.");
    } else {
      if (!t.hora) throw invalido("Um evento precisa de dia e de horário.");
      t.durMin = Math.round((instanteDoTexto(fimTexto, fuso) - instanteDe(t.data, t.hora, fuso)) / 60000);
      if (t.durMin <= 0) throw invalido("O fim precisa ser depois do começo.");
    }
  } else if (fimHora !== undefined) {
    if (!t.hora) throw invalido("Um evento precisa de dia e de horário.");
    t.durMin = Math.round((fimHora - horaDec(t.hora)) * 60);
    if (t.durMin <= 0) throw invalido("O fim precisa ser depois do começo.");
  } else if (e.duracao !== undefined) t.durMin = e.duracao;
  if (!t.data) throw invalido(t.diaTodo ? "Diga o dia do evento." : "Um evento precisa de dia e de horário.");
  if (!t.diaTodo && !t.hora) throw invalido("Um evento precisa de dia e de horário.");
  if (!t.diaTodo && !(t.durMin > 0)) t.durMin = 60;
  if (t.diaTodo && t.durDias < 1) t.durDias = 1;
  return t;
}

// ------------------------------------------------------------------ eventos: leitura

/**
 * O link da chamada e o local, se o espelho trouxe os campos como o Google dá (`conferenceUrl`, `hangoutLink`,
 * `conferenceData`, `location`) em vez de `link` e `local` (uso real, 30/11: nenhum evento mostrava o Meet). Só um
 * `http(s)`; os campos do Google saem do evento.
 */
export function linkELocalDoGoogle(fm: Record<string, unknown>): void {
  const http = (v: unknown) => (typeof v === "string" && /^https?:\/\//i.test(v.trim()) ? v.trim() : null);
  const cd = fm.conferenceData && typeof fm.conferenceData === "object" ? (fm.conferenceData as Record<string, unknown>) : null;
  const entradas = Array.isArray(cd?.entryPoints) ? (cd.entryPoints as Array<Record<string, unknown>>) : [];
  const video = (cd?.videoEntryPoint as Record<string, unknown> | undefined)?.uri ?? entradas.find((e) => e?.entryPointType === "video")?.uri;
  if (!http(fm.link)) fm.link = http(fm.conferenceUrl) ?? http(fm.hangoutLink) ?? http(video) ?? (typeof fm.link === "string" && fm.link.trim() ? fm.link : null);
  if (!(typeof fm.local === "string" && fm.local.trim()) && typeof fm.location === "string" && fm.location.trim()) fm.local = fm.location.trim();
  for (const k of ["conferenceUrl", "hangoutLink", "conferenceData", "location"]) delete fm[k];
}

/** Um evento lido (do `.md` local ou do espelho), antes de virar a forma da API. */
export interface EventoLido {
  fm: Record<string, unknown>;
  corpo: string;
  caminho: string | null;
  /**
   * Só numa série do espelho: os meses (`AAAA-MM`) que têm o próprio arquivo de espelho sem esta série. Cada arquivo
   * vale para o seu mês: a série gravada inteira em outubro não repete por cima das datas que o arquivo de novembro já
   * lista (uso real, 30/11: tudo aparecia duas vezes), nem traz de volta uma ocorrência que saiu de lá.
   */
  mesesDeOutroEspelho?: string[];
}

/** O id de uma ocorrência como o Google lista uma série (`<id>_20261130T140000Z`, `<id>_20261130`), com data válida. */
const ID_DE_OCORRENCIA = /_(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(T\d{6}Z?)?$/;

/**
 * O `/espelhar-agenda` pode gravar cada ocorrência de uma série como o Google lista (achado no uso real, 29/11/2026),
 * cada uma com o `repete` da série. Aí elas já são as datas: expandir o `repete` de cada uma repetiria o evento. Uma
 * ocorrência vale como instância (sem `repete`/`rrule`, com `serie_google`), e a mesma série na mesma agenda e no mesmo
 * início entra uma vez só. Uma série gravada uma vez só (o formato da skill) continua expandindo.
 */
function ocorrenciasSemRepetir(eventos: EventoLido[]): EventoLido[] {
  const vistos = new Set<string>();
  const r: EventoLido[] = [];
  for (const ev of eventos) {
    const id = String(ev.fm.id);
    if (!ID_DE_OCORRENCIA.test(id)) {
      r.push(ev);
      continue;
    }
    const serie = id.replace(ID_DE_OCORRENCIA, "");
    const chave = `${serie}|${String(ev.fm.agenda)}|${String(ev.fm.inicio)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    // `serie_google`: mudar ou apagar vai para a fila como "só esta ocorrência", nunca como a série inteira
    r.push({ ...ev, fm: { ...ev.fm, repete: null, rrule: null, serie_google: serie } });
  }
  return r;
}

/**
 * A repetição do evento. Uma `rrule` do Google que o LifeOS não sabe expandir (`BYDAY=1MO`, `BYMONTHDAY`,
 * `BYSETPOS`…) faz o evento valer como instância, mesmo que venha um `repete` junto: expandir errado é pior.
 */
const repDe = (fm: Record<string, unknown>, fuso: string): Repeticao | null => {
  try {
    const rrule = typeof fm.rrule === "string" && fm.rrule.trim() ? fm.rrule : null;
    if (rrule && !deRrule(rrule, fuso)) return null;
    return (fm.repete ? repeticaoDeEntrada(fm.repete, fuso) : rrule ? repeticaoDeEntrada(rrule, fuso) : null) ?? null;
  } catch {
    return null;
  }
};
/** As ocorrências tiradas da série: as `excecoes` do LifeOS e o `EXDATE` da regra do Google, se vier. */
const excecoesDe = (fm: Record<string, unknown>, fuso: string) => {
  const proprias = Array.isArray(fm.excecoes) ? (fm.excecoes as unknown[]).map(String) : [];
  const doGoogle = typeof fm.rrule === "string" ? excecoesDaRrule(fm.rrule, fuso) : [];
  return doGoogle.length ? [...new Set([...proprias, ...doGoogle])].sort() : proprias;
};

/** De onde o evento vem: o `origem` dele (o espelho grava `google`), ou o tipo da agenda. */
export function origemDe(fm: Record<string, unknown>, ag: Agenda | undefined): string {
  if (fm.origem === "google" || fm.origem === "demonstracao") return fm.origem;
  if (ag && ag.tipo !== "local") return ag.tipo;
  return typeof fm.origem === "string" && fm.origem ? fm.origem : "local";
}

export function eventoParaApi(ev: EventoLido, agendas: Map<string, Agenda>, fuso: string, ocorrencia?: string) {
  const fm = ev.fm;
  const tb = tempoDe(fm, fuso);
  const t: Tempo = ocorrencia ? { ...tb, data: ocorrencia } : tb;
  const rep = repDe(fm, fuso);
  const ag = agendas.get(String(fm.agenda));
  const comHora = !t.diaTodo && t.hora;
  const t0 = comHora ? instanteDe(t.data, t.hora!, fuso) : null;
  const t1 = t0 !== null ? t0 + t.durMin * 60000 : null;
  const pf = t1 !== null ? partes(t1, fuso) : null;
  const fimDec = pf ? (pf.data > t.data && pf.h === 0 ? 24 : pf.h) : null;
  const pessoas = (Array.isArray(fm.pessoas) ? fm.pessoas : []).map((p) =>
    typeof p === "string" ? { nome: p } : { nome: String((p as { nome?: string; email?: string }).nome ?? (p as { email?: string }).email ?? "") },
  );
  const origem = origemDe(fm, ag);
  return {
    id: String(fm.id),
    caminho: ev.caminho,
    agenda: String(fm.agenda ?? ""),
    cal: String(fm.agenda ?? ""),
    cor: corValida(ag?.cor),
    titulo: String(fm.titulo ?? ""),
    nome: String(fm.titulo ?? ""),
    data: t.data,
    data_fim: t.diaTodo ? somarDias(t.data, t.durDias) : (pf?.data ?? t.data),
    inicio: t.diaTodo ? t.data : isoDoInstante(t0!, fuso),
    termino: t.diaTodo ? somarDias(t.data, t.durDias) : isoDoInstante(t1!, fuso),
    ini: comHora ? horaDec(t.hora!) : null,
    fim: fimDec,
    dia_todo: t.diaTodo,
    duracao: t.diaTodo ? null : t.durMin,
    repete: rep,
    rep: repParaFront(rep),
    rrule: (fm.rrule as string | null | undefined) ?? null,
    excecoes: excecoesDe(fm, fuso),
    serie: !!rep,
    serie_inicio: rep ? tb.data : null,
    ocorrencia: ocorrencia ?? null,
    pessoas,
    link: (fm.link as string | null | undefined) ?? null,
    local: (fm.local as string | null | undefined) ?? null,
    onde: (fm.local as string | null | undefined) ?? "",
    descricao: ev.corpo.trim(),
    desc: ev.corpo.trim(),
    anexos: Array.isArray(fm.anexos) ? fm.anexos : [],
    origem,
    externo_id: (fm.externo_id as string | null | undefined) ?? null,
    proposto: fm.proposto === true,
    editavel: origem === "local",
    dominio: (fm.dominio as string | null | undefined) ?? null,
    nota: (fm.nota as string | null | undefined) ?? null,
    serie_de: (fm.serie_de as string | undefined) ?? null,
    /** O rótulo de um conflito marcado no cofre (o de demonstração traz `c1`…): dá o nome ao conflito que a ponte acha. */
    conflito: typeof fm.conflito === "string" && fm.conflito ? fm.conflito : null,
  };
}
export type EventoApi = ReturnType<typeof eventoParaApi>;

/** As datas em que o evento acontece e que tocam a janela [de, ate]. */
export function datasNaJanela(ev: EventoLido, de: string, ate: string, fuso: string): string[] {
  const t = tempoDe(ev.fm, fuso);
  const extra = t.diaTodo ? t.durDias - 1 : Math.max(0, diasEntre(t.data, partes(instanteDe(t.data, t.hora!, fuso) + t.durMin * 60000 - 1, fuso).data));
  const rep = repDe(ev.fm, fuso);
  if (!rep) return t.data <= ate && somarDias(t.data, extra) >= de ? [t.data] : [];
  const datas = ocorrencias(rep, t.data, somarDias(de, -extra), ate, excecoesDe(ev.fm, fuso));
  const fora = ev.mesesDeOutroEspelho;
  return fora?.length ? datas.filter((d) => !fora.includes(d.slice(0, 7))) : datas;
}

// ------------------------------------------------------------------ o serviço

export function criarServicoAgenda(ctx: Contexto) {
  const fuso = () => ctx.config.fuso;
  const cofre = () => cofreDe(ctx);

  // ---------------- agendas
  /**
   * As agendas para ler: as de `agendas.yaml` e, por cima, as que o espelho do Google trouxe (o `/espelhar-agenda`
   * grava a lista no espelho, e nada as copia para o `agendas.yaml`). A do arquivo vence (a cor e o "visível" são daqui).
   */
  async function lerAgendas(c: ServicoCofre = cofre()): Promise<Agenda[]> {
    const [doArquivo, { agendas: doEspelho }] = await Promise.all([lerAgendasDoArquivo(c), lerEspelho(c)]);
    const ids = new Set(doArquivo.map((a) => a.id));
    return [...doArquivo, ...doEspelho.filter((a) => !ids.has(a.id))];
  }
  /** Só as de `agendas.yaml`: é o que se regrava. */
  async function lerAgendasDoArquivo(c: ServicoCofre = cofre()): Promise<Agenda[]> {
    const t = await lerTextoSeExiste(c, ARQ_AGENDAS);
    if (!t?.trim()) return [];
    let bruto: unknown;
    try {
      bruto = lerYaml(t);
    } catch {
      return [];
    }
    const lista = Array.isArray(bruto) ? bruto : ((bruto as { agendas?: unknown[] } | null)?.agendas ?? []);
    const r: Agenda[] = [];
    for (const x of lista) {
      const o = x && typeof x === "object" ? { ...(x as Record<string, unknown>) } : null;
      if (!o) continue;
      if (o.visivel === undefined && typeof o["visível"] === "boolean") o.visivel = o["visível"];
      delete o["visível"];
      const a = Agenda.safeParse(o);
      if (a.success) r.push(a.data);
    }
    return r;
  }
  async function gravarAgendas(lista: Agenda[], autor: Autor) {
    await cofre().gravarTexto(ARQ_AGENDAS, escreverYaml({ agendas: lista.map((a) => limpar({ ...a })) }), autor);
  }
  const mapaDe = (l: Agenda[]) => new Map(l.map((a) => [a.id, a]));
  /** Mudar este evento passa pela fila? Pela origem do evento (o espelho grava `google`), ou pela agenda não local. */
  const ehExterno = (ev: EventoLido, ag: Agenda | undefined) => origemDe(ev.fm, ag) !== "local";

  function acoes(): ServicoAcoes {
    const a = ctx.servicos.get("acoes") as ServicoAcoes | undefined;
    if (!a)
      throw new ErroDaPonte(
        503,
        "acoes_indisponivel",
        "Mudanças numa agenda do Google passam pelo Claude, e a fila de ações ainda não está ligada. Nada foi mudado; tente de novo daqui a pouco.",
      );
    return a;
  }

  // ---------------- eventos
  async function lerLocais(c: ServicoCofre): Promise<EventoLido[]> {
    const caminhos = await arquivosDe(c, PASTA_EVENTOS, ".md", false);
    return (await lerNotas(c, caminhos))
      .filter((n) => n.fm.tipo === "evento")
      .map((n) => ({ fm: { ...n.fm, id: String(n.fm.id ?? n.caminho.split("/").pop()!.replace(/\.md$/, "")) }, corpo: n.corpo, caminho: n.caminho }));
  }
  /**
   * O espelho do Google: os eventos e as agendas de todos os `AAAA-MM.json`. Uma série aparece em cada mês em que
   * acontece: fica uma por `id`, a do arquivo mais novo (pelo `atualizado` do espelho, ou pela data do arquivo).
   */
  async function lerEspelho(c: ServicoCofre): Promise<{ eventos: EventoLido[]; agendas: Agenda[] }> {
    const arquivos: Array<{ v: unknown; quando: number; caminho: string; mes: string | null }> = [];
    for (const caminho of await arquivosDe(c, PASTA_ESPELHO, ".json", false)) {
      const t = await lerTextoSeExiste(c, caminho);
      if (!t) continue;
      let v: unknown;
      try {
        v = JSON.parse(t);
      } catch {
        continue;
      }
      const atualizado = Date.parse(String((v as { atualizado?: unknown } | null)?.atualizado ?? ""));
      const quando = Number.isFinite(atualizado)
        ? atualizado
        : await stat(c.resolver(caminho)).then(
            (s) => s.mtimeMs,
            () => 0,
          );
      const mesDoArquivo = String((v as { mes?: unknown } | null)?.mes ?? "");
      const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesDoArquivo) ? mesDoArquivo : (/(\d{4}-(0[1-9]|1[0-2]))\.json$/.exec(caminho)?.[1] ?? null);
      arquivos.push({ v, quando, caminho, mes });
    }
    // do mais velho para o mais novo: o mais novo sobrescreve
    arquivos.sort((a, b) => a.quando - b.quando || a.caminho.localeCompare(b.caminho));
    const eventos = new Map<string, EventoLido>();
    const agendas = new Map<string, Agenda>();
    const idsDoMes = new Map<string, Set<string>>();
    for (const { v, mes } of arquivos) {
      const lista = Array.isArray(v) ? v : ((v as { eventos?: unknown[] } | null)?.eventos ?? []);
      const ids = mes ? (idsDoMes.get(mes) ?? new Set<string>()) : null;
      if (mes && ids) idsDoMes.set(mes, ids);
      for (const x of Array.isArray(lista) ? lista : []) {
        const id = x && typeof x === "object" ? (x as { id?: unknown }).id : null;
        if (ids && id) ids.add(String(id));
      }
      for (const x of Array.isArray(lista) ? lista : []) {
        if (!x || typeof x !== "object") continue;
        const fm = normalizarValor({ tipo: "evento", origem: "google", ...(x as Record<string, unknown>) }) as Record<string, unknown>;
        if (!fm.id || !fm.inicio) continue;
        linkELocalDoGoogle(fm);
        const corpo = String(fm.descricao ?? fm.desc ?? "");
        delete fm.descricao;
        delete fm.desc;
        eventos.set(String(fm.id), { fm, corpo, caminho: null });
      }
      const ags = (v as { agendas?: unknown } | null)?.agendas;
      for (const x of Array.isArray(ags) ? ags : []) {
        const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
        if (!o || typeof o.id !== "string" || !o.id) continue;
        const a = Agenda.safeParse({
          id: o.id,
          nome: typeof o.nome === "string" && o.nome.trim() ? o.nome : o.id,
          ...(typeof o.cor === "string" && o.cor ? { cor: corValida(o.cor) } : {}),
          tipo: "google",
          externo_id: typeof o.externo_id === "string" ? o.externo_id : o.id,
        });
        if (a.success) agendas.set(a.data.id, a.data);
      }
    }
    // uma série (gravada inteira) não repete nos meses cujo arquivo não a traz: lá, vale o que o arquivo lista
    for (const ev of eventos.values()) {
      const id = String(ev.fm.id);
      if (ID_DE_OCORRENCIA.test(id) || !(ev.fm.repete || ev.fm.rrule)) continue;
      const fora = [...idsDoMes].filter(([, ids]) => !ids.has(id)).map(([mes]) => mes);
      if (fora.length) ev.mesesDeOutroEspelho = fora.sort();
    }
    return { eventos: ocorrenciasSemRepetir([...eventos.values()]), agendas: [...agendas.values()] };
  }
  async function todos(c: ServicoCofre = cofre()): Promise<EventoLido[]> {
    const [locais, { eventos: espelho }] = await Promise.all([lerLocais(c), lerEspelho(c)]);
    const doEspelho = new Set(espelho.map((e) => String(e.fm.id)));
    // um `.md` com `origem: google` (gravado antes desta correção) não esconde o espelho
    const validos = locais.filter((e) => !(e.fm.origem === "google" && doEspelho.has(String(e.fm.id))));
    const ids = new Set(validos.map((e) => String(e.fm.id)));
    return [...validos, ...espelho.filter((e) => !ids.has(String(e.fm.id)))];
  }
  async function acharEvento(c: ServicoCofre, id: string): Promise<EventoLido> {
    if (/^[A-Za-z0-9_-]+$/.test(id)) {
      const n = await lerNotaSeExiste(c, `${PASTA_EVENTOS}/${id}.md`);
      if (n && n.fm.tipo === "evento") return { fm: { ...n.fm, id: String(n.fm.id ?? id) }, corpo: n.corpo, caminho: n.caminho };
    }
    const e = (await todos(c)).find((x) => String(x.fm.id) === id);
    if (!e) throw naoAchou("Evento");
    return e;
  }

  function janela(de?: string, ate?: string) {
    for (const d of [de, ate]) if (d !== undefined && !dataValida(d)) throw invalido("Data no formato AAAA-MM-DD.");
    const h = hojeNoFuso(fuso());
    const ini = de ?? somarDias(h, -35);
    const fim = ate ?? somarDias(ini < h ? h : ini, 70);
    if (fim < ini) throw invalido("O fim da janela vem antes do começo.");
    if (diasEntre(ini, fim) > JANELA_MAX) throw invalido(`A janela pode ter até ${JANELA_MAX} dias.`);
    return { de: ini, ate: fim };
  }

  /** Monta o frontmatter de um evento a partir da entrada (sobre o atual, se houver). */
  function fmDoEvento(atual: Record<string, unknown> | null, e: EntradaEvento, tempo: Tempo): Record<string, unknown> {
    const n: Record<string, unknown> = { ...(atual ?? {}) };
    const titulo = e.titulo ?? e.nome;
    if (titulo !== undefined) {
      if (!titulo.trim()) throw invalido("Dê um título para salvar.");
      n.titulo = titulo.trim();
    }
    const ag = e.agenda ?? e.cal;
    if (ag !== undefined) n.agenda = ag;
    Object.assign(n, fmDoTempo(tempo, fuso()));
    const rep = e.repete !== undefined ? e.repete : e.rep;
    if (rep !== undefined) {
      n.repete = repeticaoDeEntrada(rep, fuso());
      if (n.repete === null) n.excecoes = undefined;
      n.rrule = undefined;
    }
    if (e.rrule !== undefined) n.rrule = e.rrule;
    if (e.pessoas !== undefined) {
      const vistos = new Set<string>();
      n.pessoas = e.pessoas
        .map((p) => (typeof p === "string" ? p : String(p.email ?? p.nome ?? "")))
        .map((p) => p.trim())
        .filter((p) => p && !vistos.has(p.toLowerCase()) && vistos.add(p.toLowerCase()));
    }
    if (e.link !== undefined) n.link = e.link || null;
    const local = e.local !== undefined ? e.local : e.onde;
    if (local !== undefined) n.local = local || null;
    if (e.proposto !== undefined) n.proposto = e.proposto;
    if (e.dominio !== undefined) n.dominio = e.dominio ?? undefined;
    if (e.nota !== undefined) n.nota = e.nota ?? undefined;
    if (e.anexos !== undefined) {
      const tinha = new Set(Array.isArray(atual?.anexos) ? (atual!.anexos as unknown[]).map(String) : []);
      n.anexos = e.anexos.filter((a) => tinha.has(a));
    }
    return limpar(n);
  }
  function validarEvento(fm: Record<string, unknown>) {
    const r = SchemaEvento.safeParse(fm);
    if (!r.success) throw invalido(`Evento inválido em ${r.error.issues[0]?.path.join(".") || "propriedades"}: ${r.error.issues[0]?.message}.`);
  }
  const corpoDe = (e: EntradaEvento, atual?: string) => (e.descricao ?? e.desc ?? atual ?? "").trim();

  async function gravarLocal(c: ServicoCofre, bruto: Record<string, unknown>, corpo: string, autor: Autor): Promise<EventoLido> {
    const fm = limpar(bruto);
    // um evento do Google é do Google: nunca vira `.md` (mudar passa pela fila de ações)
    if (fm.origem === "google") throw conflito("Este evento é do Google: a mudança passa pelo Claude, e nada foi gravado no cofre.");
    validarEvento(fm);
    const caminho = `${PASTA_EVENTOS}/${fm.id}.md`;
    const n = await c.gravarNota(caminho, { fm, corpo }, autor);
    return { fm: { ...fm, ...normalizarValor(n.fm ?? {}) as Record<string, unknown> }, corpo: n.corpo ?? corpo, caminho };
  }

  /** O tempo de uma ocorrência da série (o mesmo horário e duração, noutro dia). */
  function tempoDaOcorrencia(fm: Record<string, unknown>, ocorrencia: string): Tempo {
    return { ...tempoDe(fm, fuso()), data: ocorrencia };
  }
  function conferirOcorrencia(fm: Record<string, unknown>, ocorrencia: string | undefined): string {
    if (!ocorrencia) throw invalido("Diga qual ocorrência da série (ocorrencia: AAAA-MM-DD).");
    const rep = repDe(fm, fuso())!;
    if (!ocorreEm(rep, tempoDe(fm, fuso()).data, ocorrencia, excecoesDe(fm, fuso()))) throw invalido("A série não acontece nesse dia.");
    return ocorrencia;
  }

  /** Para uma série: o tempo novo, o deslocamento em dias e a regra que anda junto. */
  function moverSerie(fm: Record<string, unknown>, e: EntradaEvento, ocorrencia: string) {
    const tOc = tempoDaOcorrencia(fm, ocorrencia);
    const tNovo = novoTempo(tOc, e, fuso());
    const delta = diasEntre(ocorrencia, tNovo.data);
    return { tNovo, delta };
  }

  /**
   * As ocorrências que saíram da série com "só este" (`serie_de` = a série, sem repetição) vão para a lixeira junto
   * com ela; com `aPartirDe`, só as daquele dia em diante ("este e os seguintes").
   */
  async function excluirDestacados(c: ServicoCofre, serie: string, aPartirDe: string | null, autor: Autor) {
    for (const ev of await lerLocais(c)) {
      if (ev.fm.serie_de !== serie || repDe(ev.fm, fuso()) || !ev.caminho) continue;
      const dia = String(ev.fm.ocorrencia ?? "") || tempoDe(ev.fm, fuso()).data;
      if (aPartirDe && dia < aPartirDe) continue;
      const { idLixeira } = await c.excluir(ev.caminho, autor);
      emitir(ctx, "eventos", "removeu", String(ev.fm.id), { id: String(ev.fm.id), removido: true, escopo: "todos", idLixeira });
    }
  }

  async function enfileirar(op: OperacaoDeAcao, alvo: EventoLido | null, dados: Record<string, unknown>, antes: Record<string, unknown>, alvoId: string) {
    // a agenda do Google em que o evento ESTÁ (o `calendarId`): sem ela, o conector procura na principal e responde "não
    // encontrado" para um evento de outra agenda (uso real, 30/11: excluir na tela um evento da agenda Trabalho)
    const agendaDoAlvo = typeof alvo?.fm.agenda === "string" && alvo.fm.agenda ? alvo.fm.agenda : null;
    const ondeEsta = agendaDoAlvo ? ((await lerAgendas()).find((g) => g.id === agendaDoAlvo)?.externo_id ?? agendaDoAlvo) : null;
    const comAgenda = alvo && ondeEsta && dados.agenda_externo_id === undefined ? { ...dados, agenda_externo_id: ondeEsta } : dados;
    const a: NovaAcao = { op, alvo: alvoId, externo_id: (alvo?.fm.externo_id as string | null | undefined) ?? null, dados: limpar(comAgenda), antes: limpar(antes) };
    return conferirAcao(acoes().enfileirar(a));
  }

  const s = {
    lerAgendas,

    async agendas() {
      return lerAgendas();
    },

    criarAgenda(campos: unknown, autor: Autor = VOCE, idDado?: string) {
      const e = EntradaAgenda.parse(campos ?? {});
      const nome = e.nome?.trim();
      if (!nome) throw invalido("Dê um nome para a agenda.");
      return emFila("agendas", async () => {
        const l = await lerAgendas();
        if (l.some((a) => a.nome.toLowerCase() === nome.toLowerCase())) throw conflito(`Já existe uma agenda chamada ${nome}.`);
        let id = idDado ?? e.id ?? slug(nome, "agenda");
        if (idDado ?? e.id) {
          if (l.some((a) => a.id === id)) throw conflito("Já existe uma agenda com esse id.");
        } else for (let k = 2, base = id; l.some((a) => a.id === id); k++) id = `${base}-${k}`;
        const a = Agenda.parse({ id, nome: capitalizar(nome), cor: e.cor, visivel: e.visivel ?? e["visível"] ?? true, tipo: e.tipo ?? "local", externo_id: e.externo_id ?? undefined });
        await gravarAgendas([...(await lerAgendasDoArquivo()), a], autor);
        emitir(ctx, "agendas", "criou", a.id, a);
        return a;
      });
    },

    editarAgenda(id: string, campos: unknown, autor: Autor = VOCE) {
      const e = EntradaAgenda.parse(campos ?? {});
      return emFila("agendas", async () => {
        const l = await lerAgendas();
        const k = l.findIndex((a) => a.id === id);
        if (k < 0) throw naoAchou("Agenda");
        const a: Agenda = { ...l[k]! };
        let acao: string | null = null;
        if (e.nome !== undefined) {
          const nome = e.nome.trim();
          if (!nome) throw invalido("Dê um nome para a agenda.");
          if (l.some((x) => x.id !== id && x.nome.toLowerCase() === nome.toLowerCase())) throw conflito(`Já existe uma agenda chamada ${nome}.`);
          if (a.tipo !== "local" && nome !== a.nome) {
            // o nome de uma agenda do Google é do Google: vai pela fila; a cor e o "visível" são só daqui
            acao = conferirAcao(acoes().enfileirar({ op: "agenda.editar", alvo: id, externo_id: a.externo_id ?? null, dados: { nome }, antes: { nome: a.nome } })).id;
          }
          a.nome = capitalizar(nome);
        }
        if (e.cor !== undefined) a.cor = e.cor;
        const vis = e.visivel ?? e["visível"];
        if (vis !== undefined) a.visivel = vis;
        if (e.tipo !== undefined && e.tipo !== a.tipo) throw invalido("O tipo de uma agenda não muda.");
        // grava em `agendas.yaml` (uma agenda que só estava no espelho passa a guardar a cor e o "visível" daqui)
        const doArquivo = await lerAgendasDoArquivo();
        const j = doArquivo.findIndex((x) => x.id === id);
        if (j >= 0) doArquivo[j] = a;
        else doArquivo.push(a);
        await gravarAgendas(doArquivo, autor);
        const r = acao ? { ...a, pendente: true, acao } : a;
        emitir(ctx, "agendas", "mudou", a.id, r);
        return r;
      });
    },

    /** As ocorrências na janela (séries expandidas), ou os eventos como estão gravados (`expandir: false`). */
    async listar(op: { de?: string; ate?: string; expandir?: boolean; agenda?: string } = {}) {
      const { de, ate } = janela(op.de, op.ate);
      const c = cofre();
      const [evs, ags] = await Promise.all([todos(c), lerAgendas(c)]);
      const mapa = mapaDe(ags);
      const r: EventoApi[] = [];
      for (const ev of evs) {
        if (op.agenda && String(ev.fm.agenda) !== op.agenda) continue;
        let datas: string[];
        try {
          datas = datasNaJanela(ev, de, ate, fuso());
        } catch {
          continue; // evento com data quebrada: fica para a Memória mostrar como "para rever"
        }
        if (!datas.length) continue;
        if (op.expandir === false || !repDe(ev.fm, fuso())) r.push(eventoParaApi(ev, mapa, fuso()));
        else for (const d of datas) r.push(eventoParaApi(ev, mapa, fuso(), d));
      }
      return r.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.titulo.localeCompare(b.titulo, "pt-BR"));
    },

    async obter(id: string) {
      const c = cofre();
      return eventoParaApi(await acharEvento(c, id), mapaDe(await lerAgendas(c)), fuso());
    },

    criar(campos: unknown, autor: Autor = VOCE) {
      const e = EntradaEvento.parse(campos ?? {});
      if (!(e.titulo ?? e.nome)?.trim()) throw invalido("Dê um título para salvar.");
      return emFila("eventos", async () => {
        const c = cofre();
        let ags = await lerAgendas(c);
        let agId = e.agenda ?? e.cal;
        if (!agId) {
          agId = ags.find((a) => a.tipo === "local")?.id;
          if (!agId) {
            // nenhuma agenda ainda: nasce a "Pessoal", local
            const p = Agenda.parse({ id: ags.some((a) => a.id === "pessoal") ? "pessoal-local" : "pessoal", nome: "Pessoal", cor: "var(--marca)", tipo: "local" });
            ags = [...ags, p];
            await gravarAgendas([...(await lerAgendasDoArquivo(c)), p], autor);
            emitir(ctx, "agendas", "criou", p.id, p);
            agId = p.id;
          }
        }
        const ag = ags.find((a) => a.id === agId);
        if (!ag) throw invalido(`A agenda "${agId}" não existe.`);
        const tempo = novoTempo(null, e, fuso());
        const id = idAleatorio("e-");
        const fm = fmDoEvento(
          { tipo: "evento", id, agenda: ag.id, titulo: "", pessoas: [], anexos: [], tags: [], origem: ag.tipo, proposto: false, dia_todo: false },
          { ...e, agenda: ag.id },
          tempo,
        );
        const corpo = corpoDe(e);
        const mapa = mapaDe(ags);
        if (ag.tipo !== "local") {
          validarEvento(fm);
          const acao = await enfileirar("evento.criar", null, { ...fm, descricao: corpo, agenda_externo_id: ag.externo_id ?? null }, {}, id);
          const otimista = { ...eventoParaApi({ fm, corpo, caminho: null }, mapa, fuso()), pendente: true, acao: acao.id };
          emitir(ctx, "eventos", "criou", id, otimista);
          return otimista;
        }
        const ev = await gravarLocal(c, fm, corpo, autor);
        const api = eventoParaApi(ev, mapa, fuso());
        emitir(ctx, "eventos", "criou", id, api);
        return api;
      });
    },

    atualizar(id: string, campos: unknown, autor: Autor = VOCE) {
      const e = EntradaEvento.parse(campos ?? {});
      return emFila("eventos", async () => {
        const c = cofre();
        const atual = await acharEvento(c, id);
        const ags = await lerAgendas(c);
        const mapa = mapaDe(ags);
        const agAtual = mapa.get(String(atual.fm.agenda));
        const agNova = e.agenda ?? e.cal;
        if (agNova !== undefined && agNova !== atual.fm.agenda) {
          const destino = mapa.get(agNova);
          if (!destino) throw invalido(`A agenda "${agNova}" não existe.`);
          if ((destino.tipo === "local") !== !ehExterno(atual, agAtual))
            throw invalido("Não dá para levar um evento entre uma agenda local e uma do Google.");
        }
        const rep = repDe(atual.fm, fuso());
        // uma ocorrência do espelho (`serie_google`) muda só ela no Google
        const ocorrenciaDoGoogle = !rep && typeof atual.fm.serie_google === "string";
        let escopo = rep ? (e.escopo ?? "todos") : ocorrenciaDoGoogle ? "este" : "todos";
        // "este e os seguintes" a partir do primeiro dia é a série inteira
        if (rep && escopo === "seguintes" && e.ocorrencia === tempoDe(atual.fm, fuso()).data) escopo = "todos";

        // evento do Google (ou de agenda de demonstração): a fila de ações, e o objeto otimista
        if (ehExterno(atual, agAtual)) {
          const mudou = Object.keys(e).filter((k) => k !== "escopo" && k !== "ocorrencia");
          const soTempo = mudou.length > 0 && mudou.every((k) => CAMPOS_DE_TEMPO.has(k));
          let ocorr: string | undefined;
          let tempo: Tempo;
          let fm: Record<string, unknown>;
          if (rep && escopo !== "todos") {
            ocorr = conferirOcorrencia(atual.fm, e.ocorrencia);
            tempo = novoTempo(tempoDaOcorrencia(atual.fm, ocorr), e, fuso());
            fm = fmDoEvento(atual.fm, e, tempo);
          } else if (rep && e.ocorrencia && Object.keys(e).some((k) => CAMPOS_DE_TEMPO.has(k))) {
            // "todos" arrastando uma ocorrência: a série anda o mesmo tanto (como no caminho local), sem trazer o
            // começo da série para o dia da ocorrência
            ocorr = conferirOcorrencia(atual.fm, e.ocorrencia);
            const { tNovo, delta } = moverSerie(atual.fm, e, ocorr);
            tempo = { ...tNovo, data: somarDias(tempoDe(atual.fm, fuso()).data, delta) };
            fm = fmDoEvento(atual.fm, e, tempo);
            if (e.repete === undefined && e.rep === undefined && delta) {
              fm.repete = deslocarRegra(rep, delta);
              if (excecoesDe(atual.fm, fuso()).length) fm.excecoes = excecoesDe(atual.fm, fuso()).map((d) => somarDias(d, delta));
              if (fm.rrule && e.rrule === undefined) fm.rrule = undefined; // a regra do Google andou junto em `repete`
            }
          } else {
            ocorr = ocorrenciaDoGoogle ? tempoDe(atual.fm, fuso()).data : e.ocorrencia;
            tempo = novoTempo(tempoDe(atual.fm, fuso()), e, fuso());
            fm = fmDoEvento(atual.fm, e, tempo);
          }
          const corpo = corpoDe(e, atual.corpo);
          const antes = Object.fromEntries(Object.keys(fm).filter((k) => JSON.stringify(fm[k]) !== JSON.stringify(atual.fm[k])).map((k) => [k, atual.fm[k] ?? null]));
          const dados: Record<string, unknown> = Object.fromEntries(Object.keys(antes).map((k) => [k, fm[k]]));
          if (corpo !== atual.corpo.trim()) {
            dados.descricao = corpo;
            antes.descricao = atual.corpo.trim();
          }
          const acao = await enfileirar(soTempo ? "evento.mover" : "evento.editar", atual, { ...dados, escopo, ocorrencia: ocorr ?? null }, antes, id);
          const otimista = { ...eventoParaApi({ fm, corpo, caminho: null }, mapa, fuso(), rep && ocorr && escopo === "este" ? tempo.data : undefined), pendente: true, acao: acao.id };
          emitir(ctx, "eventos", "mudou", id, otimista);
          return otimista;
        }

        // local, evento solto ou a série inteira
        if (!rep || escopo === "todos") {
          let tempo: Tempo;
          let fm: Record<string, unknown>;
          if (rep && e.ocorrencia && Object.keys(e).some((k) => CAMPOS_DE_TEMPO.has(k))) {
            // mover uma ocorrência move a série inteira: o dia de início, os dias da semana e o término andam junto
            conferirOcorrencia(atual.fm, e.ocorrencia);
            const { tNovo, delta } = moverSerie(atual.fm, e, e.ocorrencia);
            const tSerie = tempoDe(atual.fm, fuso());
            tempo = { ...tNovo, data: somarDias(tSerie.data, delta) };
            fm = fmDoEvento(atual.fm, e, tempo);
            if (e.repete === undefined && e.rep === undefined) {
              fm.repete = deslocarRegra(rep, delta);
              if (delta) fm.excecoes = excecoesDe(atual.fm, fuso()).map((d) => somarDias(d, delta));
              if (fm.rrule) fm.rrule = undefined;
            }
          } else {
            tempo = novoTempo(tempoDe(atual.fm, fuso()), e, fuso());
            fm = fmDoEvento(atual.fm, e, tempo);
          }
          const ev = await gravarLocal(c, limpar(fm), corpoDe(e, atual.corpo), autor);
          const api = eventoParaApi(ev, mapa, fuso());
          emitir(ctx, "eventos", "mudou", id, api);
          return api;
        }

        const ocorrencia = conferirOcorrencia(atual.fm, e.ocorrencia);
        const tSerie = tempoDe(atual.fm, fuso());

        if (escopo === "este") {
          // a ocorrência sai da série e vira um evento solto, com a mudança
          const fmSerie = { ...atual.fm, excecoes: [...new Set([...excecoesDe(atual.fm, fuso()), ocorrencia])].sort() };
          const serie = await gravarLocal(c, fmSerie, atual.corpo, autor);
          const tempo = novoTempo(tempoDaOcorrencia(atual.fm, ocorrencia), e, fuso());
          const novoId = idAleatorio("e-");
          const base = { ...atual.fm, id: novoId, repete: undefined, rrule: undefined, excecoes: undefined, serie_de: id, ocorrencia };
          const fm = fmDoEvento(base, { ...e, repete: undefined, rep: undefined }, tempo);
          const solto = await gravarLocal(c, fm, corpoDe(e, atual.corpo), autor);
          emitir(ctx, "eventos", "mudou", id, eventoParaApi(serie, mapa, fuso()));
          const api = eventoParaApi(solto, mapa, fuso());
          emitir(ctx, "eventos", "criou", novoId, api);
          return api;
        }

        // "seguintes": a série antiga termina na véspera; uma nova começa na ocorrência, já com a mudança
        const k = contarAntes(rep, tSerie.data, ocorrencia);
        const repVelha: Repeticao = { ...rep, ate: somarDias(ocorrencia, -1) };
        if (rep.vezes) repVelha.vezes = k;
        const excVelhas = excecoesDe(atual.fm, fuso()).filter((d) => d < ocorrencia);
        const fmVelha = { ...atual.fm, repete: repVelha, rrule: undefined, excecoes: excVelhas.length ? excVelhas : undefined };
        const velha = await gravarLocal(c, fmVelha, atual.corpo, autor);

        const { tNovo, delta } = moverSerie(atual.fm, e, ocorrencia);
        const novoId = idAleatorio("e-");
        const repNova = deslocarRegra({ ...rep, ...(rep.vezes ? { vezes: Math.max(1, rep.vezes - k) } : {}) }, delta);
        const excNovas = excecoesDe(atual.fm, fuso())
          .filter((d) => d >= ocorrencia)
          .map((d) => somarDias(d, delta));
        const base = { ...atual.fm, id: novoId, repete: repNova, rrule: undefined, excecoes: excNovas.length ? excNovas : undefined, serie_de: id };
        const fmNova = fmDoEvento(base, e, tNovo);
        const nova = await gravarLocal(c, fmNova, corpoDe(e, atual.corpo), autor);
        emitir(ctx, "eventos", "mudou", id, eventoParaApi(velha, mapa, fuso()));
        const api = eventoParaApi(nova, mapa, fuso());
        emitir(ctx, "eventos", "criou", novoId, api);
        return api;
      });
    },

    excluir(id: string, op: { escopo?: string; ocorrencia?: string } = {}, autor: Autor = VOCE) {
      const escopoPedido = z.enum(["este", "seguintes", "todos"]).optional().parse(op.escopo || undefined);
      if (op.ocorrencia !== undefined && !dataValida(op.ocorrencia)) throw invalido("Ocorrência no formato AAAA-MM-DD.");
      return emFila("eventos", async () => {
        const c = cofre();
        const atual = await acharEvento(c, id);
        const mapa = mapaDe(await lerAgendas(c));
        const ag = mapa.get(String(atual.fm.agenda));
        const rep = repDe(atual.fm, fuso());
        const escopo = rep ? (escopoPedido ?? "todos") : "todos";
        if (ehExterno(atual, ag)) {
          // uma ocorrência do espelho (`serie_google`): apaga só ela no Google, nunca a série
          const doGoogle = !rep && typeof atual.fm.serie_google === "string";
          const ocorr = rep && escopo !== "todos" ? conferirOcorrencia(atual.fm, op.ocorrencia) : doGoogle ? tempoDe(atual.fm, fuso()).data : null;
          const escopoDaAcao = doGoogle ? "este" : escopo;
          const acao = await enfileirar("evento.apagar", atual, { escopo: escopoDaAcao, ocorrencia: ocorr }, { ...atual.fm, descricao: atual.corpo }, id);
          const r = { id, removido: escopo === "todos", escopo, ocorrencia: ocorr, pendente: true, acao: acao.id };
          emitir(ctx, "eventos", escopo === "todos" ? "removeu" : "mudou", id, r);
          return r;
        }
        if (!rep || escopo === "todos" || (escopo === "seguintes" && op.ocorrencia === tempoDe(atual.fm, fuso()).data)) {
          const { idLixeira } = await c.excluir(atual.caminho!, autor);
          if (rep) await excluirDestacados(c, id, null, autor);
          const r = { id, removido: true, escopo: "todos", idLixeira };
          emitir(ctx, "eventos", "removeu", id, r);
          return r;
        }
        const ocorrencia = conferirOcorrencia(atual.fm, op.ocorrencia);
        if (escopo === "seguintes") await excluirDestacados(c, id, ocorrencia, autor);
        let fm: Record<string, unknown>;
        if (escopo === "este") fm = { ...atual.fm, excecoes: [...new Set([...excecoesDe(atual.fm, fuso()), ocorrencia])].sort() };
        else {
          const tSerie = tempoDe(atual.fm, fuso());
          const r2: Repeticao = { ...rep, ate: somarDias(ocorrencia, -1) };
          if (rep.vezes) r2.vezes = contarAntes(rep, tSerie.data, ocorrencia);
          fm = { ...atual.fm, repete: r2, rrule: undefined };
        }
        const ev = await gravarLocal(c, limpar(fm), atual.corpo, autor);
        const api = eventoParaApi(ev, mapa, fuso());
        emitir(ctx, "eventos", "mudou", id, api);
        return { ...api, removido: false, escopo, ocorrencia };
      });
    },

    anexar(id: string, caminhos: string[], autor: Autor = VOCE) {
      return emFila("eventos", async () => {
        const c = cofre();
        const atual = await acharEvento(c, id);
        const mapa = mapaDe(await lerAgendas(c));
        const ag = mapa.get(String(atual.fm.agenda));
        const anexos = [...new Set([...((atual.fm.anexos as string[] | undefined) ?? []), ...caminhos])];
        const fm = { ...atual.fm, anexos };
        if (ehExterno(atual, ag)) {
          const acao = await enfileirar("evento.editar", atual, { anexos }, { anexos: atual.fm.anexos ?? [] }, id);
          const otimista = { ...eventoParaApi({ ...atual, fm }, mapa, fuso()), pendente: true, acao: acao.id };
          emitir(ctx, "eventos", "mudou", id, otimista);
          return otimista;
        }
        const ev = await gravarLocal(c, fm, atual.corpo, autor);
        const api = eventoParaApi(ev, mapa, fuso());
        emitir(ctx, "eventos", "mudou", id, api);
        return api;
      });
    },

    /** Sobreposições de eventos e de tarefas com hora, dia a dia (docs/03-agenda.md §5.9), sem o Claude. */
    async conflitos(op: { de?: string; ate?: string } = {}) {
      const h = hojeNoFuso(fuso());
      const { de, ate } = janela(op.de ?? h, op.ate ?? somarDias(op.de ?? h, 14));
      cofre(); // sem cofre, 503 (como as outras leituras)
      const evs = await s.listar({ de, ate });
      interface Bloco {
        tipo: "evento" | "tarefa";
        id: unknown;
        titulo: string;
        data: string;
        t0: number;
        t1: number;
        ini: string;
        fim: string;
        agenda?: string;
        rotulo?: string | null;
      }
      const blocos: Bloco[] = [];
      for (const ev of evs) {
        if (ev.dia_todo || ev.ini === null) continue;
        const t0 = Date.parse(ev.inicio);
        const t1 = Date.parse(ev.termino);
        blocos.push({ tipo: "evento", id: ev.id, titulo: ev.titulo, data: ev.data, t0, t1, ini: decHora(ev.ini), fim: partes(t1, fuso()).hora, agenda: ev.agenda, rotulo: ev.conflito });
      }
      for (const n of await lerTarefasDoBanco(ctx)) {
        const t = tarefaParaApi(n);
        if (!t.data || !t.hora || t.feita || t.descartada || t.data < de || t.data > ate) continue;
        const t0 = instanteDe(t.data, t.hora, fuso());
        const t1 = t0 + (t.duracao ?? 60) * 60000;
        blocos.push({ tipo: "tarefa", id: t.id, titulo: t.titulo, data: t.data, t0, t1, ini: t.hora, fim: partes(t1, fuso()).hora });
      }
      blocos.sort((a, b) => a.t0 - b.t0 || b.t1 - a.t1);
      const amanha = somarDias(h, 1);
      const SEM = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
      const rotulo = (data: string) => (data === h ? "Hoje" : data === amanha ? "Amanhã" : `${SEM[diaDaSemana(data)]} ${Number(data.slice(8))}/${Number(data.slice(5, 7))}`);
      const txt = (b: Bloco) => (b.tipo === "tarefa" ? `${b.titulo} (${b.ini})` : `${b.titulo} (${b.ini}–${b.fim})`);
      const r = [];
      for (let i = 0; i < blocos.length; i++) {
        for (let j = i + 1; j < blocos.length; j++) {
          const a = blocos[i]!;
          const b = blocos[j]!;
          if (b.t0 >= a.t1) break;
          if (b.t0 >= a.t1 || a.t0 >= b.t1) continue;
          if (a.tipo === b.tipo && a.id === b.id && a.data === b.data) continue; // o mesmo evento, repetido
          // os dois marcados no cofre com o mesmo rótulo (o cofre de demonstração): o conflito leva esse nome
          const id = a.rotulo && a.rotulo === b.rotulo ? a.rotulo : "c-" + createHash("sha1").update(`${a.tipo}:${a.id}:${a.data}|${b.tipo}:${b.id}:${b.data}`).digest("hex").slice(0, 10);
          const comeco = Math.max(a.t0, b.t0);
          const p = partes(comeco, fuso());
          r.push({
            id,
            data: p.data,
            dia: p.data,
            quando: `${rotulo(p.data)}, ${p.hora}`,
            a: txt(a),
            b: txt(b),
            inicio: isoDoInstante(comeco, fuso()),
            fim: isoDoInstante(Math.min(a.t1, b.t1), fuso()),
            itens: [a, b].map((x) => ({ tipo: x.tipo, id: x.id, titulo: x.titulo, data: x.data, ini: x.ini, fim: x.fim, ...(x.agenda ? { agenda: x.agenda } : {}) })),
          });
        }
      }
      return r;
    },
  };
  return s;
}
export type ServicoAgendaImpl = ReturnType<typeof criarServicoAgenda>;

/** Uma cor que pode ir para o front: `#rgb`…`#rrggbbaa`, `var(--nome)` ou um nome da paleta (letras). O resto vira a neutra. */
export function corValida(c: unknown): string {
  const n = typeof c === "string" ? c.trim() : "";
  return /^#[0-9a-fA-F]{3,8}$/.test(n) || /^var\(--[a-z0-9-]+\)$/.test(n) || /^[a-zA-ZÀ-ú]{2,20}$/.test(n) ? n : "var(--neutro)";
}
