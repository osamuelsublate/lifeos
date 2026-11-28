import { z } from "zod";

/**
 * Os tipos de nota do cofre (prompt §4.2). O `tipo:` do frontmatter escolhe o schema.
 * Nota inválida não quebra nada: aparece com o motivo e entra em "Para rever".
 * `passthrough` em todos: o usuário (ou o Claude) pode acrescentar propriedades livres.
 */

const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data no formato AAAA-MM-DD");
const hora = z.string().regex(/^\d{2}:\d{2}$/, "hora no formato HH:MM");
const quando = z.union([dataISO, z.string().datetime({ offset: true }), z.date()]);
const lista = (s: z.ZodTypeAny) => z.array(s).default([]);

export const NotaComum = z
  .object({
    tipo: z.string().optional(),
    titulo: z.string().optional(),
    tags: lista(z.string()),
    criada: quando.optional(),
  })
  .passthrough();

export const Nota = NotaComum.extend({
  tipo: z.literal("nota").optional(),
  estagio: z.enum(["rabisco", "leitura", "permanente"]).optional(),
});

export const Captura = NotaComum.extend({
  tipo: z.literal("captura"),
  criada: quando,
  origem: z.enum(["chat", "captura", "email", "outro"]).default("captura"),
  destino_sugerido: z.string().optional(),
  anexos: lista(z.string()),
});

export const Repeticao = z
  .object({
    freq: z.enum(["diaria", "semanal", "mensal", "anual"]),
    intervalo: z.number().int().positive().default(1),
    dias: z.array(z.enum(["dom", "seg", "ter", "qua", "qui", "sex", "sab"])).optional(),
    ate: dataISO.optional(),
    vezes: z.number().int().positive().optional(),
  })
  .passthrough();

export const Subtarefa = z.object({ txt: z.string(), feita: z.boolean().default(false) });

export const Tarefa = NotaComum.extend({
  tipo: z.literal("tarefa"),
  id: z.string(),
  lista: z.string(),
  titulo: z.string(),
  prioridade: z.number().int().min(0).max(3).default(0),
  data: dataISO.nullable().optional(),
  hora: hora.nullable().optional(),
  duracao: z.number().int().positive().nullable().optional(),
  repete: Repeticao.nullable().optional(),
  lembrete: z.number().int().nullable().optional(),
  feita: z.boolean().default(false),
  feita_em: quando.nullable().optional(),
  anexos: lista(z.string()),
  subtarefas: lista(Subtarefa),
  skill: z.string().nullable().optional(),
});

export const Lista = NotaComum.extend({
  tipo: z.literal("lista"),
  nome: z.string(),
  cor: z.string().optional(),
  icone: z.string().optional(),
  ordem: z.number().int().default(0),
});

export const Diario = NotaComum.extend({
  tipo: z.literal("diario"),
  data: dataISO,
  humor: z.number().int().min(1).max(5).nullable().optional(),
  pergunta: z.string().optional(),
});

export const Habito = NotaComum.extend({
  tipo: z.literal("habito"),
  nome: z.string(),
  icone: z.string().optional(),
  cor: z.string().optional(),
  semanal: z.boolean().default(false),
  dias: z.array(z.enum(["dom", "seg", "ter", "qua", "qui", "sex", "sab"])).optional(),
  meta: z.number().optional(),
  unidade: z.string().optional(),
  arquivado: z.boolean().default(false),
});

/** Uma linha de `habitos/registro.jsonl`. */
export const CheckinDeHabito = z.object({ habito: z.string(), data: dataISO, valor: z.number().default(1), em: z.string() });
/** Uma linha de `foco/registro.jsonl`. */
export const SessaoDeFoco = z.object({
  inicio: z.string(),
  fim: z.string(),
  modo: z.enum(["pomodoro", "cronometro"]),
  tarefa: z.string().nullable().optional(),
});

export const TIPOS_ENTREGA = ["plano", "resumo", "achado", "relatorio", "rascunho", "resposta", "criado", "problema"] as const;

export const Entrega = NotaComum.extend({
  tipo: z.literal("entrega"),
  tipo_entrega: z.enum(TIPOS_ENTREGA),
  titulo: z.string(),
  resumo: z.string(),
  execucao: z.string(),
  /** Pares [rótulo, rota], como em `onde` do protótipo. */
  onde: z.array(z.tuple([z.string(), z.string()])).default([]),
  decisao: z
    .object({ tipo: z.enum(["aprovado", "recusado"]), quando: z.string(), editado: z.boolean().optional(), nota: z.string().optional() })
    .nullable()
    .optional(),
  dominio: z.string().nullable().optional(),
});

export const Artefato = NotaComum.extend({
  tipo: z.literal("artefato"),
  titulo: z.string(),
  /** pagina | grafico | calculadora | linha-do-tempo | 3d | imagem (ver `cofre-modelo/artefatos/CLAUDE.md`). */
  formato: z.string(),
  vivo: z.boolean().default(false),
  /** A data do retrato, quando `vivo: false`. */
  retrato_de: z.union([dataISO, z.null()]).optional(),
  versao: z.number().int().positive().default(1),
  de: lista(z.string()),
  /** `false` ou o link publicado (gist secreto), depois da revisão aprovada. */
  publicado: z.union([z.literal(false), z.string().url(), z.null()]).default(false),
  publicado_versao: z.number().int().nullable().optional(),
  feito_por: z.string().optional(),
  dominio: z.string().nullable().optional(),
});

/** Um evento de agenda `local` (`agenda/eventos/*.md`), ou o espelho de um evento do Google. */
export const Evento = NotaComum.extend({
  tipo: z.literal("evento"),
  id: z.string(),
  agenda: z.string(),
  titulo: z.string(),
  inicio: z.string(),
  fim: z.string(),
  dia_todo: z.boolean().default(false),
  repete: Repeticao.nullable().optional(),
  rrule: z.string().nullable().optional(),
  pessoas: lista(z.string()),
  link: z.string().nullable().optional(),
  local: z.string().nullable().optional(),
  anexos: lista(z.string()),
  /** `google` = espelho de um evento do conector (só o Claude escreve no Google; ver contrato/acoes.ts). */
  origem: z.enum(["local", "google", "demonstracao"]).default("local"),
  externo_id: z.string().nullable().optional(),
  proposto: z.boolean().default(false),
});

export const SCHEMAS_POR_TIPO = {
  nota: Nota,
  captura: Captura,
  tarefa: Tarefa,
  lista: Lista,
  diario: Diario,
  habito: Habito,
  entrega: Entrega,
  artefato: Artefato,
  evento: Evento,
} as const;

export type TipoDeNota = keyof typeof SCHEMAS_POR_TIPO;

export interface Validacao {
  ok: boolean;
  tipo: TipoDeNota | "desconhecido";
  /** Em português, pronto para mostrar: "data: data no formato AAAA-MM-DD". */
  motivos: string[];
  dado?: Record<string, unknown>;
}

/** Valida o frontmatter de uma nota pelo `tipo:`. Sem `tipo`, vale como `nota`. */
export function validarFrontmatter(fm: Record<string, unknown>): Validacao {
  const tipo = (typeof fm.tipo === "string" ? fm.tipo : "nota") as string;
  const schema = (SCHEMAS_POR_TIPO as Record<string, z.ZodTypeAny>)[tipo];
  if (!schema) return { ok: true, tipo: "desconhecido", motivos: [], dado: fm }; // tipo livre do usuário: aceita
  const r = schema.safeParse(fm);
  if (r.success) return { ok: true, tipo: tipo as TipoDeNota, motivos: [], dado: r.data as Record<string, unknown> };
  return {
    ok: false,
    tipo: tipo as TipoDeNota,
    motivos: r.error.issues.map((i) => `${i.path.join(".") || "propriedades"}: ${i.message}`),
  };
}
