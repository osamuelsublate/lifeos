import { z } from "zod";
import { Lista as SchemaLista, Tarefa as SchemaTarefa } from "../contrato/notas.ts";
import type { Autor, NotaLida, ServicoCofre } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import {
  VOCE,
  arquivosDe,
  capitalizar,
  cofreDe,
  conflito,
  emFila,
  emitir,
  invalido,
  lerNotaSeExiste,
  lerNotas,
  limpar,
  naoAchou,
  slug,
} from "./comum.ts";
import { repeteSimples, repeticaoDeEntrada } from "./repeticao.ts";
import { dataValida, decHora, hoje, horaDec, horaValida, isoDoInstante } from "./tempo.ts";

/**
 * Tarefas e listas (prompt §4.2; docs/03-agenda.md §6). Uma nota por tarefa em `tarefas/<lista>/<id>.md`; a lista é
 * `tarefas/<lista>/_lista.md`. A Caixa de entrada (tarefa sem lista) é a pasta `tarefas/caixa-de-entrada/`, como no
 * `tarefas/CLAUDE.md` do cofre-modelo. Ao ler, aceita também as formas desse modelo que diferem do schema (prioridade
 * `alta | media | baixa`, lembrete `na-hora | 5min | 30min | 1dia`, subtarefa com `texto`, título na linha `# …`);
 * ao gravar, usa a do schema (`contrato/notas.ts`).
 *
 * O que a API devolve tem os campos do cofre **e** os nomes que as páginas do protótipo já leem (`txt`, `dominio`,
 * `dia`, `inicio`, `fim`, `sub[].feito`, `repete` simples), para `dados/agenda.js` virar cliente sem mudar as páginas.
 */

export const PASTA = "tarefas";
export const CAIXA = "caixa-de-entrada";
const RESERVADAS = new Set([CAIXA, "entrada", "anexos"]);
const ehCaixa = (l: unknown) => l === undefined || l === null || l === "" || l === CAIXA || l === "entrada";

const PRIORIDADES: Record<string, number> = { alta: 3, media: 2, "média": 2, baixa: 1, nenhuma: 0 };
const LEMBRETES: Record<string, number> = { "na-hora": 0, "5min": 5, "30min": 30, "1dia": 1440 };

/** Lê o que o cofre-modelo escreve diferente do schema e devolve a forma do schema (sem gravar nada). */
export function normalizarTarefa(n: NotaLida): NotaLida {
  const fm = { ...n.fm };
  if (typeof fm.prioridade === "string") fm.prioridade = PRIORIDADES[fm.prioridade] ?? 0;
  if (fm.prioridade === null) fm.prioridade = 0;
  if (typeof fm.lembrete === "string") fm.lembrete = LEMBRETES[fm.lembrete] ?? null;
  if (Array.isArray(fm.subtarefas))
    fm.subtarefas = (fm.subtarefas as Array<Record<string, unknown>>).map((s) => ({ txt: String(s.txt ?? s.texto ?? ""), feita: s.feita === true }));
  if (typeof fm.repete === "string") fm.repete = repeticaoSegura(fm.repete);
  if (fm.id !== undefined) fm.id = String(fm.id);
  if (ehCaixa(fm.lista)) fm.lista = CAIXA;
  let corpo = n.corpo;
  if (typeof fm.titulo !== "string" || !fm.titulo) {
    const m = /^#\s+(.+)\n?/.exec(corpo.trimStart());
    if (m) {
      fm.titulo = m[1]!.trim();
      corpo = corpo.trimStart().slice(m[0].length);
    } else fm.titulo = n.caminho.split("/").pop()!.replace(/\.md$/, "");
  }
  return { ...n, fm, corpo };
}
function repeticaoSegura(v: string) {
  try {
    return repeticaoDeEntrada(v) ?? null;
  } catch {
    return null;
  }
}

const dataOuNulo = z.union([z.string().refine(dataValida, "data no formato AAAA-MM-DD"), z.null(), z.literal("")]);
const horaOuNulo = z.union([z.string().refine(horaValida, "hora no formato HH:MM"), z.null(), z.literal("")]);
const sub = z.object({ txt: z.string(), feita: z.boolean().optional(), feito: z.boolean().optional() });

/** O corpo de `POST /api/tarefas` e `PATCH /api/tarefas/:id`: os nomes do cofre ou os do front. */
export const EntradaTarefa = z
  .object({
    titulo: z.string(),
    txt: z.string(),
    lista: z.string().nullable(),
    dominio: z.string().nullable(),
    prioridade: z.number().int().min(0).max(3),
    data: dataOuNulo,
    dia: dataOuNulo,
    hora: horaOuNulo,
    inicio: horaOuNulo,
    fim: horaOuNulo,
    duracao: z.number().int().positive().nullable(),
    repete: z.unknown(),
    lembrete: z.union([z.number().int(), z.null(), z.literal("")]),
    feita: z.boolean(),
    feita_em: z.string().nullable(),
    tags: z.array(z.string()),
    subtarefas: z.array(sub),
    sub: z.array(sub),
    skill: z.string().nullable(),
    quando: z.enum(["agora", "depois"]),
    descartada: z.boolean(),
    ordem: z.number().nullable(),
    desc: z.string(),
    descricao: z.string(),
    por: z.string(),
    /** Os anexos que ficam (caminhos no cofre): tirar um anexo na tela grava a lista sem ele. Só os que já estavam. */
    anexos: z.array(z.string()),
  })
  .partial();
export type EntradaTarefa = z.infer<typeof EntradaTarefa>;

export const EntradaLista = z
  .object({
    nome: z.string(),
    cor: z.string(),
    icone: z.string(),
    ic: z.string(),
    ordem: z.number().int(),
    arquivada: z.boolean(),
  })
  .partial();

// ------------------------------------------------------------------ leitura

const idPublico = (id: unknown): string | number => (typeof id === "string" && /^\d+$/.test(id) ? Number(id) : String(id));
const vazio = (v: unknown) => v === "" || v === null;

/** A tarefa na forma da API. */
export function tarefaParaApi(lida: NotaLida) {
  const n = normalizarTarefa(lida);
  const fm = n.fm;
  const lista = typeof fm.lista === "string" ? fm.lista : CAIXA;
  const hora = typeof fm.hora === "string" ? fm.hora : null;
  const duracao = typeof fm.duracao === "number" ? fm.duracao : hora ? 60 : null;
  const subtarefas = Array.isArray(fm.subtarefas) ? (fm.subtarefas as Array<{ txt: string; feita?: boolean }>) : [];
  const repete = (fm.repete ?? null) as Parameters<typeof repeteSimples>[0];
  return {
    id: idPublico(fm.id ?? n.caminho.split("/").pop()!.replace(/\.md$/, "")),
    caminho: n.caminho,
    titulo: String(fm.titulo ?? ""),
    txt: String(fm.titulo ?? ""),
    lista,
    dominio: lista === CAIXA ? null : lista,
    prioridade: typeof fm.prioridade === "number" ? fm.prioridade : 0,
    data: (fm.data as string | null | undefined) ?? null,
    dia: (fm.data as string | null | undefined) ?? null,
    hora,
    inicio: hora,
    duracao,
    fim: hora && duracao ? decHora(horaDec(hora) + duracao / 60) : null,
    repete: repeteSimples(repete),
    repeticao: repete,
    lembrete: (fm.lembrete as number | null | undefined) ?? null,
    feita: fm.feita === true,
    feita_em: (fm.feita_em as string | null | undefined) ?? null,
    tags: Array.isArray(fm.tags) ? fm.tags : [],
    anexos: Array.isArray(fm.anexos) ? fm.anexos : [],
    subtarefas: subtarefas.map((s) => ({ txt: s.txt, feita: !!s.feita })),
    sub: subtarefas.map((s) => ({ txt: s.txt, feito: !!s.feita })),
    skill: (fm.skill as string | null | undefined) ?? null,
    quando: fm.quando === "agora" ? "agora" : "depois",
    descartada: fm.descartada === true,
    ordem: typeof fm.ordem === "number" ? fm.ordem : null,
    desc: n.corpo.trim(),
    criada: (fm.criada as string | undefined) ?? null,
    por: (fm.por as string | undefined) ?? "você",
    valida: n.validacao?.ok ?? true,
    motivos: n.validacao?.motivos ?? [],
  };
}
export type TarefaApi = ReturnType<typeof tarefaParaApi>;

export function listaParaApi(n: NotaLida) {
  const id = n.caminho.split("/").slice(-2, -1)[0]!;
  return {
    id,
    caminho: n.caminho,
    nome: String(n.fm.nome ?? capitalizar(id)),
    cor: corValida(n.fm.cor),
    icone: (n.fm.icone as string | undefined) ?? "list",
    ic: (n.fm.icone as string | undefined) ?? "list",
    ordem: typeof n.fm.ordem === "number" ? n.fm.ordem : 0,
    arquivada: n.fm.arquivada === true,
    sua: true,
  };
}
export type ListaApi = ReturnType<typeof listaParaApi>;

const ehArquivoDeTarefa = (c: string) => !c.endsWith("/_lista.md") && !c.startsWith(`${PASTA}/anexos/`) && !/\/CLAUDE\.md$/.test(c);

export async function lerTarefas(cofre: ServicoCofre): Promise<NotaLida[]> {
  const caminhos = (await arquivosDe(cofre, PASTA, ".md")).filter(ehArquivoDeTarefa);
  return (await lerNotas(cofre, caminhos)).filter((n) => n.fm.tipo === "tarefa").map(normalizarTarefa);
}

export async function lerListas(cofre: ServicoCofre): Promise<ListaApi[]> {
  const caminhos = (await arquivosDe(cofre, PASTA, "/_lista.md")).filter((c) => c.split("/").length === 3);
  return (await lerNotas(cofre, caminhos))
    .filter((n) => n.fm.tipo === "lista")
    .map(listaParaApi)
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
}

async function acharTarefa(cofre: ServicoCofre, id: string): Promise<NotaLida> {
  const caminhos = (await arquivosDe(cofre, PASTA, ".md")).filter(ehArquivoDeTarefa);
  const peloNome = caminhos.find((c) => c.endsWith(`/${id}.md`));
  if (peloNome) {
    const n = await lerNotaSeExiste(cofre, peloNome);
    if (n && n.fm.tipo === "tarefa") return normalizarTarefa(n);
  }
  const n = (await lerNotas(cofre, caminhos)).find((x) => x.fm.tipo === "tarefa" && String(x.fm.id) === id);
  if (!n) throw naoAchou("Tarefa");
  return normalizarTarefa(n);
}

// ------------------------------------------------------------------ escrita

/** Junta a entrada (nomes do front ou do cofre) ao frontmatter atual. */
function aplicar(fm: Record<string, unknown>, e: EntradaTarefa, ctx: Contexto): Record<string, unknown> {
  const n = { ...fm };
  if (n.id !== undefined) n.id = String(n.id); // `id: 5` escrito à mão vira número no YAML
  const titulo = e.titulo ?? e.txt;
  if (titulo !== undefined) {
    if (!titulo.trim()) throw invalido("Dê um título para a tarefa.");
    n.titulo = titulo.trim();
  }
  if (e.prioridade !== undefined) n.prioridade = e.prioridade;
  const data = e.data !== undefined ? e.data : e.dia;
  if (data !== undefined) n.data = vazio(data) ? null : data;
  const hora = e.hora !== undefined ? e.hora : e.inicio;
  if (hora !== undefined) n.hora = vazio(hora) ? null : hora;
  if (e.duracao !== undefined) n.duracao = e.duracao;
  if (e.fim !== undefined && !vazio(e.fim) && typeof n.hora === "string") {
    const min = Math.round((horaDec(e.fim as string) - horaDec(n.hora)) * 60);
    if (min <= 0) throw invalido("O fim precisa ser depois do começo.");
    n.duracao = min;
  }
  if (!n.hora) n.duracao = null;
  else if (!n.data) n.data = hoje(ctx.config.fuso); // horário sem data vale para hoje
  if (e.repete !== undefined) n.repete = repeticaoDeEntrada(e.repete);
  if (e.lembrete !== undefined) n.lembrete = vazio(e.lembrete) ? null : e.lembrete;
  if (e.feita !== undefined) {
    n.feita = e.feita;
    n.feita_em = e.feita ? (e.feita_em ?? (fm.feita === true ? fm.feita_em : null) ?? isoDoInstante(Date.now(), ctx.config.fuso)) : null;
  } else if (e.feita_em !== undefined) n.feita_em = e.feita_em;
  if (e.tags !== undefined) n.tags = [...new Set(e.tags.map((t) => t.replace(/^#/, "").trim().toLowerCase()).filter(Boolean))];
  const subs = e.subtarefas ?? e.sub;
  if (subs !== undefined) n.subtarefas = subs.map((s) => ({ txt: s.txt, feita: !!(s.feita ?? s.feito) }));
  if (e.skill !== undefined) n.skill = vazio(e.skill) ? null : e.skill;
  if (e.quando !== undefined) n.quando = e.quando;
  if (e.descartada !== undefined) n.descartada = e.descartada || undefined;
  if (e.ordem !== undefined) n.ordem = e.ordem ?? undefined;
  if (e.por !== undefined) n.por = e.por;
  if (e.anexos !== undefined) {
    const tinha = new Set(Array.isArray(fm.anexos) ? (fm.anexos as unknown[]).map(String) : []);
    n.anexos = e.anexos.filter((a) => tinha.has(a));
  }
  return n;
}

function validar(fm: Record<string, unknown>) {
  const r = SchemaTarefa.safeParse(fm);
  if (!r.success) {
    const i = r.error.issues[0];
    throw invalido(`Tarefa inválida em ${i?.path.join(".") || "propriedades"}: ${i?.message}.`);
  }
}

async function listaExiste(cofre: ServicoCofre, lista: string) {
  if (ehCaixa(lista)) return true;
  const n = await lerNotaSeExiste(cofre, `${PASTA}/${lista}/_lista.md`);
  return !!n && n.fm.tipo === "lista";
}

function listaDaEntrada(e: EntradaTarefa): string | undefined {
  const l = e.lista !== undefined ? e.lista : e.dominio;
  if (l === undefined) return undefined;
  return ehCaixa(l) ? CAIXA : l;
}

export interface ServicoTarefasImpl {
  listar(filtro?: { lista?: string; feita?: boolean; de?: string; ate?: string }): Promise<TarefaApi[]>;
  obter(id: string): Promise<TarefaApi>;
  criar(campos: unknown, autor?: Autor): Promise<TarefaApi>;
  atualizar(id: string, campos: unknown, autor?: Autor): Promise<TarefaApi>;
  excluir(id: string, autor?: Autor): Promise<{ id: string | number; idLixeira: string }>;
  anexar(id: string, caminhos: string[], autor?: Autor): Promise<TarefaApi>;
  listas(opcoes?: { arquivadas?: boolean }): Promise<ListaApi[]>;
  criarLista(campos: unknown, autor?: Autor): Promise<ListaApi>;
  editarLista(id: string, campos: unknown, autor?: Autor): Promise<ListaApi>;
}

export function criarServicoTarefas(ctx: Contexto): ServicoTarefasImpl {
  const cofre = () => cofreDe(ctx);

  async function proximoId(c: ServicoCofre): Promise<string> {
    const todas = await lerTarefas(c);
    // o número do fim do id: `5` e também `t-0005` (o cofre de demonstração), para o novo nunca repetir um que existe
    const max = Math.max(0, ...todas.map((n) => Number(/(\d+)$/.exec(String(n.fm.id ?? ""))?.[1] ?? NaN)).filter((x) => Number.isFinite(x)));
    return String(max + 1);
  }

  const s: ServicoTarefasImpl = {
    async listar(f = {}) {
      let r = (await lerTarefas(cofre())).map(tarefaParaApi);
      if (f.lista !== undefined) r = r.filter((t) => t.lista === f.lista);
      if (f.feita !== undefined) r = r.filter((t) => t.feita === f.feita);
      if (f.de) r = r.filter((t) => t.data && t.data >= f.de!);
      if (f.ate) r = r.filter((t) => t.data && t.data <= f.ate!);
      return r.sort((a, b) => Number(a.id) - Number(b.id) || String(a.id).localeCompare(String(b.id)));
    },

    async obter(id) {
      return tarefaParaApi(await acharTarefa(cofre(), id));
    },

    criar(campos, autor = VOCE) {
      const e = EntradaTarefa.parse(campos ?? {});
      if (!(e.titulo ?? e.txt)?.trim()) throw invalido("Dê um título para a tarefa.");
      return emFila("tarefas:id", async () => {
        const c = cofre();
        const lista = listaDaEntrada(e) ?? CAIXA;
        if (!(await listaExiste(c, lista))) throw invalido(`A lista "${lista}" não existe.`);
        const id = await proximoId(c);
        const base: Record<string, unknown> = {
          tipo: "tarefa",
          id,
          lista,
          titulo: "",
          prioridade: 0,
          feita: false,
          tags: [],
          subtarefas: [],
          anexos: [],
          quando: "depois",
          criada: isoDoInstante(Date.now(), ctx.config.fuso),
          por: autor.tipo === "voce" ? "você" : `Claude, por ${autor.titulo}`,
        };
        const fm = limpar(aplicar(base, e, ctx));
        validar(fm);
        const caminho = `${PASTA}/${lista}/${id}.md`;
        const n = await c.gravarNota(caminho, { fm, corpo: (e.desc ?? e.descricao ?? "").trim() }, autor);
        const t = tarefaParaApi({ ...n, fm: { ...fm, ...n.fm }, caminho });
        emitir(ctx, "tarefas", "criou", t.id, t);
        return t;
      });
    },

    atualizar(id, campos, autor = VOCE) {
      const e = EntradaTarefa.parse(campos ?? {});
      return emFila(`tarefa:${id}`, async () => {
        const c = cofre();
        const atual = await acharTarefa(c, id);
        const novaLista = listaDaEntrada(e);
        let caminho = atual.caminho;
        const fm = limpar(aplicar(atual.fm, e, ctx));
        if (novaLista !== undefined && novaLista !== (atual.fm.lista ?? CAIXA)) {
          if (!(await listaExiste(c, novaLista))) throw invalido(`A lista "${novaLista}" não existe.`);
          fm.lista = novaLista;
          validar(fm);
          const destino = `${PASTA}/${novaLista}/${caminho.split("/").pop()}`;
          await c.mover(caminho, destino, autor);
          caminho = destino;
        } else validar(fm);
        const corpo = e.desc ?? e.descricao ?? atual.corpo;
        const n = await c.gravarNota(caminho, { fm, corpo }, autor);
        const t = tarefaParaApi({ ...n, fm: { ...fm, ...n.fm }, caminho });
        emitir(ctx, "tarefas", "mudou", t.id, t);
        return t;
      });
    },

    excluir(id, autor = VOCE) {
      return emFila(`tarefa:${id}`, async () => {
        const c = cofre();
        const atual = await acharTarefa(c, id);
        const { idLixeira } = await c.excluir(atual.caminho, autor);
        const pub = tarefaParaApi(atual).id;
        emitir(ctx, "tarefas", "removeu", pub, { id: pub, idLixeira });
        return { id: pub, idLixeira };
      });
    },

    anexar(id, caminhos, autor = VOCE) {
      return emFila(`tarefa:${id}`, async () => {
        const c = cofre();
        const atual = await acharTarefa(c, id);
        const anexos = [...new Set([...((atual.fm.anexos as string[] | undefined) ?? []), ...caminhos])];
        const fm = { ...atual.fm, anexos };
        const n = await c.gravarNota(atual.caminho, { fm, corpo: atual.corpo }, autor);
        const t = tarefaParaApi({ ...n, fm: { ...fm, ...n.fm }, caminho: atual.caminho });
        emitir(ctx, "tarefas", "mudou", t.id, t);
        return t;
      });
    },

    async listas({ arquivadas = true } = {}) {
      const l = await lerListas(cofre());
      return arquivadas ? l : l.filter((x) => !x.arquivada);
    },

    criarLista(campos, autor = VOCE) {
      const e = EntradaLista.parse(campos ?? {});
      const nome = e.nome?.trim();
      if (!nome) throw invalido("Dê um nome para a lista.");
      return emFila("listas", async () => {
        const c = cofre();
        const todas = await lerListas(c);
        if (todas.some((l) => l.nome.toLowerCase() === nome.toLowerCase())) throw conflito(`Já existe uma lista chamada ${nome}.`);
        const base = slug(nome, "lista");
        let id = base;
        for (let k = 2; RESERVADAS.has(id) || todas.some((l) => l.id === id) || (await c.existe(`${PASTA}/${id}`)); k++) id = `${base}-${k}`;
        const fm = limpar({
          tipo: "lista",
          nome: capitalizar(nome),
          cor: e.cor,
          icone: e.icone ?? e.ic ?? "list",
          ordem: e.ordem ?? Math.max(0, ...todas.map((l) => l.ordem + 1)),
          tags: [],
        });
        SchemaLista.parse(fm);
        const caminho = `${PASTA}/${id}/_lista.md`;
        const n = await c.gravarNota(caminho, { fm, corpo: "" }, autor);
        const l = listaParaApi({ ...n, fm: { ...fm, ...n.fm }, caminho });
        emitir(ctx, "listas", "criou", l.id, l);
        return l;
      });
    },

    editarLista(id, campos, autor = VOCE) {
      const e = EntradaLista.parse(campos ?? {});
      return emFila("listas", async () => {
        const c = cofre();
        const caminho = `${PASTA}/${id}/_lista.md`;
        const atual = await lerNotaSeExiste(c, caminho);
        if (!atual || atual.fm.tipo !== "lista") throw naoAchou("Lista");
        const fm: Record<string, unknown> = { ...atual.fm };
        if (e.nome !== undefined) {
          const nome = e.nome.trim();
          if (!nome) throw invalido("Dê um nome para a lista.");
          const outras = (await lerListas(c)).filter((l) => l.id !== id);
          if (outras.some((l) => l.nome.toLowerCase() === nome.toLowerCase())) throw conflito(`Já existe uma lista chamada ${nome}.`);
          fm.nome = capitalizar(nome);
        }
        if (e.cor !== undefined) fm.cor = e.cor;
        if (e.icone ?? e.ic) fm.icone = e.icone ?? e.ic;
        if (e.ordem !== undefined) fm.ordem = e.ordem;
        const arquivando = e.arquivada === true && atual.fm.arquivada !== true;
        if (e.arquivada !== undefined) fm.arquivada = e.arquivada || undefined;
        const n = await c.gravarNota(caminho, { fm: limpar(fm), corpo: atual.corpo }, autor);
        const l = listaParaApi({ ...n, fm: { ...fm, ...n.fm }, caminho });
        emitir(ctx, "listas", "mudou", l.id, l);
        // arquivar: a lista some e as tarefas dela voltam para a Caixa de entrada; nada é apagado
        if (arquivando) {
          for (const t of (await lerTarefas(c)).filter((x) => x.fm.lista === id)) {
            await s.atualizar(String(t.fm.id), { lista: CAIXA }, autor);
          }
        }
        return l;
      });
    },
  };
  return s;
}

/** Uma cor que pode ir para o front: `#rgb`…`#rrggbbaa`, `var(--nome)` ou um nome da paleta (letras). O resto vira a neutra. */
export function corValida(c: unknown): string {
  const n = typeof c === "string" ? c.trim() : "";
  return /^#[0-9a-fA-F]{3,8}$/.test(n) || /^var\(--[a-z0-9-]+\)$/.test(n) || /^[a-zA-ZÀ-ú]{2,20}$/.test(n) ? n : "var(--neutro)";
}
