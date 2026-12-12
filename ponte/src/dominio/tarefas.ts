import type { SQLInputValue } from "node:sqlite";
import { z } from "zod";
import { Lista as SchemaLista, Tarefa as SchemaTarefa, validarFrontmatter } from "../contrato/notas.ts";
import type { Autor, NotaLida, ServicoCofre } from "../contrato/servicos.ts";
import { transacao, type Banco } from "../db/index.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import {
  atualizarLinha,
  carimbo,
  deColunas,
  entregarRelatorio,
  guardarRelatorio,
  inserir,
  marcarVista,
  mdDoRelatorio,
  origensVistas,
  paraColunas,
  relatorioGuardado,
  type Colunas,
  type DeFora,
  type Relatorio,
} from "./banco.ts";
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
  normalizarValor,
  slug,
} from "./comum.ts";
import { repeteSimples, repeticaoDeEntrada } from "./repeticao.ts";
import { dataValida, decHora, hoje, horaDec, horaValida, isoDoInstante } from "./tempo.ts";

/**
 * Tarefas e listas (prompt §4.2; docs/03-agenda.md §6). Desde a onda 6.3 da reestruturação, as tarefas moram na tabela
 * `tarefas` do `lifeos.db`; as notas de antes (`tarefas/<lista>/<id>.md`) foram importadas na primeira leitura e
 * ficaram no cofre como estavam. As listas continuam notas (`tarefas/<lista>/_lista.md`); a Caixa de entrada (tarefa
 * sem lista) é a lista `caixa-de-entrada`. Ao importar, aceita as formas do cofre-modelo que diferem do schema
 * (prioridade `alta | media | baixa`, lembrete `na-hora | 5min | 30min | 1dia`, subtarefa com `texto`, título na
 * linha `# …`); ao gravar, usa a do schema (`contrato/notas.ts`).
 *
 * O que a API devolve tem os campos do cofre **e** os nomes que as páginas do protótipo já leem (`txt`, `dominio`,
 * `dia`, `inicio`, `fim`, `sub[].feito`, `repete` simples), para `dados/agenda.js` virar cliente sem mudar as páginas.
 */

export const PASTA = "tarefas";
export const CAIXA = "caixa-de-entrada";
const RESERVADAS = new Set([CAIXA, "entrada", "anexos", "exportadas"]);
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

const EXPORTADAS = "exportadas";
/** Fora da importação: as listas, os anexos, os `CLAUDE.md` e as exportações (que são nota, e não tarefa). */
const ehArquivoDeTarefa = (c: string) =>
  !c.endsWith("/_lista.md") && !c.startsWith(`${PASTA}/anexos/`) && !c.startsWith(`${PASTA}/${EXPORTADAS}/`) && !/\/CLAUDE\.md$/.test(c);

export async function lerListas(cofre: ServicoCofre): Promise<ListaApi[]> {
  const caminhos = (await arquivosDe(cofre, PASTA, "/_lista.md")).filter((c) => c.split("/").length === 3);
  return (await lerNotas(cofre, caminhos))
    .filter((n) => n.fm.tipo === "lista")
    .map(listaParaApi)
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
}

// ------------------------------------------------------------------ o banco (reestruturação, onda 6.3)

/**
 * As tarefas moram na tabela `tarefas` do `lifeos.db`. As colunas são os campos do schema; o que a nota tinha a mais
 * (`nasceu_de`, `origem`, `criada_por`…) vai em `extras` e volta na leitura. `id`, `lista` e `titulo` têm coluna
 * própria e obrigatória.
 */
const COLUNAS: Colunas = {
  prioridade: "numero",
  data: "texto",
  hora: "texto",
  duracao: "numero",
  repete: "json",
  lembrete: "numero",
  feita: "bool",
  feita_em: "texto",
  descartada: "bool",
  quando: "texto",
  ordem: "numero",
  skill: "texto",
  tags: "json",
  subtarefas: "json",
  anexos: "json",
  criada: "texto",
  por: "texto",
};

interface Linha {
  chave: number;
  id: string;
  lista: string;
  caminho: string;
  titulo: string;
  descricao: string;
  origem: string | null;
  atualizada: number;
  excluida: number | null;
  [coluna: string]: unknown;
}

function notaDaLinha(l: Linha): NotaLida {
  const fm = { ...deColunas(l, COLUNAS, "tarefa"), id: l.id, lista: l.lista, titulo: l.titulo };
  return { caminho: l.caminho, fm, corpo: l.descricao, validacao: validarFrontmatter(fm), ligacoes: [], mtime: l.atualizada };
}

function valoresDaTarefa(fm: Record<string, unknown>, corpo: string, caminho: string): Record<string, SQLInputValue> {
  const { valores, extras } = paraColunas(fm, COLUNAS, ["tipo", "id", "lista", "titulo"]);
  return {
    id: String(fm.id),
    lista: typeof fm.lista === "string" && fm.lista ? fm.lista : CAIXA,
    caminho,
    titulo: String(fm.titulo ?? ""),
    ...valores,
    descricao: corpo,
    extras,
    atualizada: Date.now(),
  };
}

const vivas = (db: Banco): Linha[] => db.prepare("SELECT * FROM tarefas WHERE excluida IS NULL ORDER BY chave").all() as unknown as Linha[];

function acharLinha(db: Banco, id: string): Linha {
  const fim = `/${id}.md`;
  const r = db
    .prepare("SELECT * FROM tarefas WHERE excluida IS NULL AND (id = ? OR substr(caminho, -length(?)) = ?) ORDER BY chave")
    .all(id, fim, fim) as unknown as Linha[];
  // como antes: primeiro a nota com o nome do id, depois o id do frontmatter
  const l = r.find((x) => x.caminho.endsWith(fim)) ?? r.find((x) => x.id === id);
  if (!l) throw naoAchou("Tarefa");
  return l;
}

/** As tarefas (as do banco, já com as notas novas importadas), como notas: a Agenda monta os blocos com elas. */
export async function lerTarefasDoBanco(ctx: Contexto): Promise<NotaLida[]> {
  await importarTarefas(ctx);
  return vivas(ctx.db).map(notaDaLinha);
}

const ROTULOS: Record<string, string> = {
  notas_lidas: "Notas lidas em tarefas/",
  tarefas: "Tarefas nas notas",
  importadas: "Importadas",
  ja_no_banco: "Já estavam no banco",
  repetidas: "Repetidas (o mesmo id já estava no banco)",
  nao_sao_tarefa: "Notas que não são tarefa",
  de_fora: "Ficaram de fora (não deu para ler)",
  abertas_antes: "Abertas nas notas",
  feitas_antes: "Feitas nas notas",
  abertas_depois: "Abertas no banco",
  feitas_depois: "Feitas no banco",
};

/**
 * Traz para o banco as notas de tarefa que ele ainda não viu, **sem mexer nelas**. Na primeira vez (a primeira subida
 * depois da onda 6.3) importa todas, confere a contagem (total, abertas e feitas) e grava o relatório em
 * `importacoes_cofre` e numa entrega. Depois disso, cada leitura só olha os caminhos novos: uma tarefa que a triagem
 * da caixa de entrada ou outra ferramenta ainda escreva como nota entra no banco na próxima leitura. Uma nota já
 * importada não é relida (o banco é a fonte da verdade); rodar de novo não duplica nada.
 */
export function importarTarefas(ctx: Contexto): Promise<Relatorio | null> {
  return emFila("tarefas:importar", async () => {
    const c = cofreDe(ctx);
    const db = ctx.db;
    const primeira = !relatorioGuardado(db, "tarefas");
    const caminhos = (await arquivosDe(c, PASTA, ".md")).filter(ehArquivoDeTarefa);
    const vistas = origensVistas(db, "tarefas");
    const novos = caminhos.filter((x) => !vistas.has(x));
    if (!primeira && !novos.length) return null;

    const de_fora: DeFora[] = [];
    const lidas: NotaLida[] = [];
    const naoSao: string[] = [];
    for (const caminho of novos) {
      try {
        const n = await c.lerNota(caminho);
        const fm = normalizarValor(n.fm) as Record<string, unknown>;
        // frontmatter quebrado: fica de fora e é tentado de novo na próxima leitura (se a pessoa consertar, entra)
        if (fm.__frontmatter_invalido === true) de_fora.push({ origem: caminho, motivo: "o frontmatter não pôde ser lido (YAML quebrado)" });
        else if (fm.tipo !== "tarefa") naoSao.push(caminho);
        else lidas.push(normalizarTarefa({ ...n, fm }));
      } catch (e) {
        de_fora.push({ origem: caminho, motivo: e instanceof Error ? e.message : String(e) });
      }
    }

    let importadas = 0;
    const repetidas: string[] = [];
    transacao(db, () => {
      const idsVivos = new Set(vivas(db).map((l) => l.id));
      for (const caminho of naoSao) marcarVista(db, "tarefas", caminho, "ignorada", "não é tarefa");
      for (const n of lidas) {
        const fm = { ...n.fm, id: String(n.fm.id ?? n.caminho.split("/").pop()!.replace(/\.md$/, "")) };
        // depois da primeira, uma nota nova com o id de uma tarefa do banco é cópia (uma exportação, um arquivo movido)
        if (!primeira && idsVivos.has(fm.id as string)) {
          repetidas.push(n.caminho);
          marcarVista(db, "tarefas", n.caminho, "repetida", `o id ${fm.id} já está no banco`);
          continue;
        }
        const r = inserir(db, "tarefas", { ...valoresDaTarefa(fm, n.corpo, n.caminho), origem: n.caminho }, "OR IGNORE");
        if (Number(r.changes) > 0) importadas++;
        marcarVista(db, "tarefas", n.caminho, "importada");
      }
    });

    const doLote = new Set(lidas.map((n) => n.caminho));
    const noBanco = (db.prepare("SELECT * FROM tarefas WHERE origem IS NOT NULL").all() as unknown as Linha[]).filter((l) => l.origem && doLote.has(l.origem));
    const feitaNota = (n: NotaLida) => n.fm.feita === true;
    const feitaLinha = (l: Linha) => Number(l.feita) === 1;
    const contagens = {
      notas_lidas: novos.length,
      tarefas: lidas.length,
      importadas,
      ja_no_banco: caminhos.length - novos.length,
      repetidas: repetidas.length,
      nao_sao_tarefa: naoSao.length,
      de_fora: de_fora.length,
      abertas_antes: lidas.filter((n) => !feitaNota(n) && !repetidas.includes(n.caminho)).length,
      feitas_antes: lidas.filter((n) => feitaNota(n) && !repetidas.includes(n.caminho)).length,
      abertas_depois: noBanco.filter((l) => !feitaLinha(l)).length,
      feitas_depois: noBanco.filter(feitaLinha).length,
    };
    const detalhes: string[] = [];
    if (contagens.importadas + contagens.repetidas !== contagens.tarefas) detalhes.push(`${contagens.tarefas} tarefas nas notas, ${contagens.importadas} importadas e ${contagens.repetidas} repetidas.`);
    if (contagens.abertas_antes !== contagens.abertas_depois) detalhes.push(`Abertas: ${contagens.abertas_antes} nas notas, ${contagens.abertas_depois} no banco.`);
    if (contagens.feitas_antes !== contagens.feitas_depois) detalhes.push(`Feitas: ${contagens.feitas_antes} nas notas, ${contagens.feitas_depois} no banco.`);
    const ok = detalhes.length === 0;
    if (ok) detalhes.push(`${contagens.importadas} tarefas (${contagens.abertas_depois} abertas, ${contagens.feitas_depois} feitas), as mesmas das notas.`);
    const rel: Relatorio = { recurso: "tarefas", quando: isoDoInstante(Date.now(), ctx.config.fuso), primeira, contagens, de_fora, conferencia: { ok, detalhes } };

    if (primeira) {
      guardarRelatorio(db, rel);
      if (novos.length) {
        const resumo = `${importadas} de ${lidas.length} tarefas importadas das notas${de_fora.length ? `; ${de_fora.length} ficaram de fora` : ""}. ${ok ? "A contagem bate." : "A contagem não bate."}`;
        await entregarRelatorio(ctx, "Tarefas no banco do LifeOS", resumo, mdDoRelatorio(rel, ROTULOS));
      }
    } else guardarRelatorio(db, { ...rel, recurso: "tarefas:depois" });
    return rel;
  });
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
  excluir(id: string, autor?: Autor): Promise<{ id: string | number; idLixeira: string | null }>;
  anexar(id: string, caminhos: string[], autor?: Autor): Promise<TarefaApi>;
  listas(opcoes?: { arquivadas?: boolean }): Promise<ListaApi[]>;
  criarLista(campos: unknown, autor?: Autor): Promise<ListaApi>;
  editarLista(id: string, campos: unknown, autor?: Autor): Promise<ListaApi>;
  /** "Exportar para nota": uma nota com todas as tarefas, em `tarefas/exportadas/`. */
  exportar(autor?: Autor): Promise<{ caminho: string; total: number }>;
  /** A importação das notas (roda sozinha na primeira leitura; chamar de novo não duplica). */
  importar(): Promise<Relatorio | null>;
  relatorio(): Relatorio | null;
}

export function criarServicoTarefas(ctx: Contexto): ServicoTarefasImpl {
  const cofre = () => cofreDe(ctx);
  const db = ctx.db;

  /** O cofre pronto e as notas novas já no banco: toda operação começa aqui. */
  async function pronto(): Promise<ServicoCofre> {
    const c = cofre();
    await importarTarefas(ctx);
    return c;
  }

  function proximoId(): string {
    const ids = db.prepare("SELECT id FROM tarefas").all() as Array<{ id: string }>;
    // o número do fim do id: `5` e também `t-0005` (o cofre de demonstração), para o novo nunca repetir um que existe
    const max = Math.max(0, ...ids.map((r) => Number(/(\d+)$/.exec(r.id)?.[1] ?? NaN)).filter((x) => Number.isFinite(x)));
    return String(max + 1);
  }

  const daLinha = (chave: number | bigint) => tarefaParaApi(notaDaLinha(db.prepare("SELECT * FROM tarefas WHERE chave = ?").get(chave) as unknown as Linha));

  function gravar(chave: number, fm: Record<string, unknown>, corpo: string, caminho: string) {
    atualizarLinha(db, "tarefas", "chave", chave, valoresDaTarefa(fm, corpo, caminho));
    return daLinha(chave);
  }

  const s: ServicoTarefasImpl = {
    async listar(f = {}) {
      await pronto();
      let r = vivas(db).map((l) => tarefaParaApi(notaDaLinha(l)));
      if (f.lista !== undefined) r = r.filter((t) => t.lista === f.lista);
      if (f.feita !== undefined) r = r.filter((t) => t.feita === f.feita);
      if (f.de) r = r.filter((t) => t.data && t.data >= f.de!);
      if (f.ate) r = r.filter((t) => t.data && t.data <= f.ate!);
      return r.sort((a, b) => Number(a.id) - Number(b.id) || String(a.id).localeCompare(String(b.id)));
    },

    async obter(id) {
      await pronto();
      return tarefaParaApi(notaDaLinha(acharLinha(db, id)));
    },

    criar(campos, autor = VOCE) {
      const e = EntradaTarefa.parse(campos ?? {});
      if (!(e.titulo ?? e.txt)?.trim()) throw invalido("Dê um título para a tarefa.");
      return emFila("tarefas:id", async () => {
        const c = await pronto();
        const lista = listaDaEntrada(e) ?? CAIXA;
        if (!(await listaExiste(c, lista))) throw invalido(`A lista "${lista}" não existe.`);
        const id = proximoId();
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
        const r = inserir(db, "tarefas", valoresDaTarefa(fm, (e.desc ?? e.descricao ?? "").trim(), `${PASTA}/${lista}/${id}.md`));
        const t = daLinha(r.lastInsertRowid);
        emitir(ctx, "tarefas", "criou", t.id, t);
        return t;
      });
    },

    atualizar(id, campos, autor = VOCE) {
      void autor;
      const e = EntradaTarefa.parse(campos ?? {});
      return emFila(`tarefa:${id}`, async () => {
        const c = await pronto();
        const linha = acharLinha(db, id);
        const atual = notaDaLinha(linha);
        const novaLista = listaDaEntrada(e);
        let caminho = atual.caminho;
        const fm = limpar(aplicar(atual.fm, e, ctx));
        if (novaLista !== undefined && novaLista !== (atual.fm.lista ?? CAIXA)) {
          if (!(await listaExiste(c, novaLista))) throw invalido(`A lista "${novaLista}" não existe.`);
          fm.lista = novaLista;
          caminho = `${PASTA}/${novaLista}/${caminho.split("/").pop()}`;
        }
        validar(fm);
        const t = gravar(linha.chave, fm, e.desc ?? e.descricao ?? atual.corpo, caminho);
        emitir(ctx, "tarefas", "mudou", t.id, t);
        return t;
      });
    },

    /** A tarefa sai das listas e fica guardada no banco (`excluida`): nada se apaga de verdade. */
    excluir(id, autor = VOCE) {
      void autor;
      return emFila(`tarefa:${id}`, async () => {
        await pronto();
        const linha = acharLinha(db, id);
        db.prepare("UPDATE tarefas SET excluida = ? WHERE chave = ?").run(Date.now(), linha.chave);
        const pub = tarefaParaApi(notaDaLinha(linha)).id;
        emitir(ctx, "tarefas", "removeu", pub, { id: pub, idLixeira: null });
        return { id: pub, idLixeira: null };
      });
    },

    anexar(id, caminhos, autor = VOCE) {
      void autor;
      return emFila(`tarefa:${id}`, async () => {
        await pronto();
        const linha = acharLinha(db, id);
        const atual = notaDaLinha(linha);
        const anexos = [...new Set([...((atual.fm.anexos as string[] | undefined) ?? []), ...caminhos])];
        const t = gravar(linha.chave, { ...atual.fm, anexos }, atual.corpo, atual.caminho);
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
          await importarTarefas(ctx);
          for (const t of vivas(db).filter((x) => x.lista === id)) {
            await s.atualizar(t.id, { lista: CAIXA }, autor);
          }
        }
        return l;
      });
    },

    async exportar(autor = VOCE) {
      const c = await pronto();
      const todas = vivas(db).map((l) => tarefaParaApi(notaDaLinha(l)));
      const nomes = new Map((await lerListas(c)).map((l) => [l.id, l.nome]));
      const base = `${PASTA}/${EXPORTADAS}/${carimbo(ctx.config.fuso)}`;
      let caminho = `${base}.md`;
      for (let k = 2; await c.existe(caminho); k++) caminho = `${base}-${k}.md`;
      const grupos = new Map<string, TarefaApi[]>();
      for (const t of todas) grupos.set(t.lista, [...(grupos.get(t.lista) ?? []), t]);
      const linhaDe = (t: TarefaApi) => {
        const quando = [t.data, t.hora].filter(Boolean).join(" ");
        const extra = [quando, t.prioridade ? `prioridade ${t.prioridade}` : "", t.descartada ? "descartada" : ""].filter(Boolean).join(" · ");
        const subs = t.subtarefas.map((x) => `    - [${x.feita ? "x" : " "}] ${x.txt}`);
        const desc = t.desc ? t.desc.split("\n").map((x) => `    ${x}`) : [];
        return [`- [${t.feita ? "x" : " "}] ${t.titulo}${extra ? ` (${extra})` : ""} · id ${t.id}`, ...subs, ...desc].join("\n");
      };
      const corpo = [...grupos.entries()]
        .sort(([a], [b]) => (a === CAIXA ? -1 : b === CAIXA ? 1 : (nomes.get(a) ?? a).localeCompare(nomes.get(b) ?? b, "pt-BR")))
        .map(([lista, ts]) => `## ${lista === CAIXA ? "Caixa de entrada" : (nomes.get(lista) ?? capitalizar(lista))}\n\n${ts.map(linhaDe).join("\n")}\n`)
        .join("\n");
      const fm = { tipo: "nota", titulo: `Tarefas exportadas em ${caminho.split("/").pop()!.replace(/\.md$/, "")}`, tags: ["tarefas"], criada: isoDoInstante(Date.now(), ctx.config.fuso) };
      await c.gravarNota(caminho, { fm, corpo: `As tarefas guardadas no banco do LifeOS, como estavam ao exportar.\n\n${corpo}` }, autor);
      return { caminho, total: todas.length };
    },

    importar: () => importarTarefas(ctx),
    relatorio: () => relatorioGuardado(db, "tarefas"),
  };
  return s;
}

/** Uma cor que pode ir para o front: `#rgb`…`#rrggbbaa`, `var(--nome)` ou um nome da paleta (letras). O resto vira a neutra. */
export function corValida(c: unknown): string {
  const n = typeof c === "string" ? c.trim() : "";
  return /^#[0-9a-fA-F]{3,8}$/.test(n) || /^var\(--[a-z0-9-]+\)$/.test(n) || /^[a-zA-ZÀ-ú]{2,20}$/.test(n) ? n : "var(--neutro)";
}
