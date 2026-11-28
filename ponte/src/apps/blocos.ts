import { z } from "zod";
import { Campo, Consulta } from "./consulta.ts";

/**
 * A biblioteca fixa de blocos da tela de um app (prompt §8.9). Cada bloco é dado: o tipo, onde fica, a consulta e
 * como mostrar. O front tem um desenhista para cada tipo (`front/assets/paginas/apps-vida.js`); a ponte resolve a
 * consulta (`resolver.ts`). Bloco novo entra aqui, com teste, e nunca como JavaScript de app.
 *
 * Campos comuns: `id` (a âncora do tour, `a-z0-9-`), `titulo`, `onde` (`titulo`: os botões do título; `topo`: a
 * faixa de ponta a ponta; `principal`: a coluna larga; `lateral`) e `ajuda` (o texto do tour daquele bloco).
 * Textos aceitam `{campo}` e `{campo|formato}` (formatos: `reais`, `reais2`, `pct`, `numero`, `data`, `kg`, `horas`).
 */

export const BLOCOS = [
  "tabela-notas",
  "cartoes-numero",
  "grafico-barras",
  "grafico-linha",
  "lista-pendencias",
  "skyline-3d",
  "aneis-3d",
  "texto",
  "botao-skill",
  "importar",
] as const;
export type TipoDeBloco = (typeof BLOCOS)[number];

const Texto = z.string().max(600);
const Id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "id: minúsculas, números e hífens").max(40);
const Formato = z.enum(["reais", "reais2", "pct", "numero", "data", "kg", "horas", "texto"]);
const Cor = z.enum(["marca", "link", "sucesso", "atencao", "perigo", "feito", "neutro"]);
const Icone = z.string().regex(/^[a-z0-9-]{1,30}$/, "icone: o nome de um ícone do LifeOS");

const Ajuda = z
  .object({
    titulo: z.string().max(80).optional(),
    voce: Texto,
    claude: Texto.optional(),
    como: Texto.optional(),
    experimente: Texto.optional(),
    tipo: z.array(z.enum(["A", "B", "C"])).max(3).optional(),
  })
  .strict();

const comum = {
  bloco: z.string(),
  id: Id.optional(),
  titulo: z.string().max(120).optional(),
  subtitulo: z.string().max(120).optional(),
  onde: z.enum(["titulo", "topo", "principal", "lateral"]).optional(),
  ajuda: Ajuda.optional(),
};

const Coluna = z.union([Campo, z.object({ campo: Campo, rotulo: z.string().max(40).optional(), formato: Formato.optional() }).strict()]);

const TabelaNotas = z
  .object({
    ...comum,
    consulta: Consulta.optional(),
    colunas: z.array(Coluna).max(8).optional(),
    /** `tabela` (padrão) ou `lista` (uma linha por registro: data, título, etiquetas, valor). */
    estilo: z.enum(["tabela", "lista"]).optional(),
    lista: z
      .object({ data: Campo.optional(), titulo: Campo, etiqueta: Campo.optional(), meta: z.array(Campo).max(4).optional(), valor: Campo.optional(), formato: Formato.optional() })
      .strict()
      .optional(),
    busca: z.boolean().optional(),
    /** O filtro "Todos / <rotulo>": as linhas com o campo vazio. */
    pendentes: z.object({ campo: Campo, rotulo: z.string().max(40) }).strict().optional(),
    /** Tipo A: escolher o valor de um campo (ex.: a categoria), com a sugestão do Claude e a regra ensinada. */
    editar: z
      .object({
        campo: Campo,
        sugestao: Campo.optional(),
        porque: Campo.optional(),
        opcoes: z.array(z.string().max(60)).max(40).optional(),
        /** As opções vêm também de uma consulta (ex.: as categorias do orçamento). */
        opcoes_de: z.object({ consulta: Consulta, campo: Campo }).strict().optional(),
        /** Acrescenta a regra ensinada no `CLAUDE.md` da pasta do app. */
        regra: z.boolean().optional(),
      })
      .strict()
      .optional(),
    rodape: z.string().max(300).optional(),
    vazio: z.string().max(200).optional(),
  })
  .strict();

const Cartao = z
  .object({
    rotulo: z.string().max(80),
    consulta: Consulta,
    valor: Campo.optional(),
    menos: Campo.optional(),
    de: z.union([Campo, z.number()]).optional(),
    contra: Campo.optional(),
    formato: Formato.optional(),
    cor: Cor.optional(),
    icone: Icone.optional(),
    nota: z.string().max(300).optional(),
    ligacao: z.object({ rotulo: z.string().max(60), rota: z.string().max(120) }).strict().optional(),
  })
  .strict();

const CartoesNumero = z.object({ ...comum, cartoes: z.array(Cartao).min(1).max(8) }).strict();

const GraficoBarras = z
  .object({
    ...comum,
    consulta: Consulta,
    rotulo: Campo,
    valor: Campo,
    comparar: Campo.optional(),
    de: Campo.optional(),
    orientacao: z.enum(["horizontal", "vertical"]).optional(),
    formato: Formato.optional(),
    alerta: z.number().min(0).max(2).optional(),
    meta: z.union([z.number(), Campo]).optional(),
    abaixo: z.number().optional(),
    marca: Campo.optional(),
    escala: z.number().positive().optional(),
    legenda: z.array(z.string().max(40)).max(2).optional(),
    nota: z.string().max(300).optional(),
  })
  .strict();

const GraficoLinha = z
  .object({
    ...comum,
    consulta: Consulta,
    x: Campo,
    y: Campo,
    serie: Campo.optional(),
    por: z.enum(["dia", "semana", "mes"]).optional(),
    agregar: z.enum(["maximo", "soma", "media", "ultimo"]).optional(),
    unidade: z.string().max(10).optional(),
    pontos: z.number().int().min(2).max(60).optional(),
  })
  .strict();

const Estado = z.object({ icone: Icone, cor: Cor.optional(), texto: z.string().max(80).optional(), detalhe: z.string().max(200).optional() }).strict();

const ListaPendencias = z
  .object({
    ...comum,
    consulta: Consulta,
    item: Campo,
    /** A linha de baixo; some quando falta um dos campos que ela usa. */
    detalhe: z.string().max(200).optional(),
    /** Os textos da direita (mono), ex.: `["{serie}", "{carga}"]`. */
    fim: z.array(z.string().max(80)).max(3).optional(),
    valor: Campo.optional(),
    formato: Formato.optional(),
    icone: Icone.optional(),
    estado: Campo.optional(),
    estados: z.record(z.string().max(30), Estado).optional(),
    /** Tipo A: a caixa de marcar grava este campo (verdadeiro ou falso). */
    marcar: Campo.optional(),
    /** Quando tudo fica marcado, a nota ganha este campo (ex.: `estado: feito`). */
    ao_completar: z.object({ campo: Campo, valor: z.union([z.string().max(40), z.number(), z.boolean()]), senao: z.union([z.string().max(40), z.number(), z.boolean()]).optional() }).strict().optional(),
    /** Uma etiqueta quando o campo tem valor (ex.: "reduzido" quando há `antes`). */
    etiqueta: z.object({ se: Campo, texto: z.string().max(30) }).strict().optional(),
    /** O id de uma aprovação: a linha acompanha a decisão ao vivo e ganha o "Revisar". */
    aprovacao: Campo.optional(),
    /** Uma faixa do Claude dentro da caixa (ex.: o ajuste do dia), lida de um campo da nota. */
    aviso: z.object({ titulo: z.string().max(60), campo: Campo }).strict().optional(),
    estilo: z.enum(["lista", "semana"]).optional(),
    /** A contagem "N de T <itens>" e a barra no cabeçalho; um texto troca a palavra "itens" (ex.: "exercícios"). */
    progresso: z.union([z.boolean(), z.string().max(30)]).optional(),
    vazio: z.string().max(200).optional(),
  })
  .strict();

const Skyline = z
  .object({
    ...comum,
    consulta: Consulta,
    data: Campo,
    valor: Campo.optional(),
    semanas: z.number().int().min(4).max(104).optional(),
    nota: z.string().max(300).optional(),
  })
  .strict();

const Anel = z
  .object({
    rotulo: z.string().max(60),
    consulta: Consulta,
    valor: Campo.optional(),
    de: z.union([z.number().positive(), Campo]).optional(),
    texto: z.string().max(200).optional(),
    cor: Cor.optional(),
  })
  .strict();

const Aneis = z.object({ ...comum, aneis: z.array(Anel).min(1).max(4) }).strict();

const TextoBloco = z
  .object({
    ...comum,
    texto: z.string().max(4000).optional(),
    consulta: Consulta.optional(),
    estilo: z.enum(["normal", "aviso", "atencao", "marca", "sucesso"]).optional(),
    icone: Icone.optional(),
  })
  .strict();

const BotaoSkill = z
  .object({
    ...comum,
    rotulo: z.string().min(1).max(60),
    skill: z.string().regex(/^\/[a-z0-9]+(?:-[a-z0-9]+)*$/, "skill no formato /nome"),
    modelo: z.enum(["haiku", "sonnet", "opus"]).optional(),
    icone: Icone.optional(),
    principal: z.boolean().optional(),
    /** Pede um complemento antes (a janela com sugestões); o texto vai depois do nome da skill. */
    argumento: z
      .object({ titulo: z.string().max(80), texto: z.string().max(300).optional(), sugestoes: z.array(z.string().max(80)).max(6).optional(), lugar: z.string().max(120).optional() })
      .strict()
      .optional(),
    /** Em vez de rodar a skill, abre o chat com este começo de pergunta. */
    perguntar: z.string().max(200).optional(),
  })
  .strict();

const Importar = z
  .object({
    ...comum,
    formato: z.enum(["extrato"]),
    fonte: z.string().max(120).optional(),
    aviso_dias: z.number().int().min(1).max(90).optional(),
  })
  .strict();

const ESQUEMAS: Record<TipoDeBloco, z.ZodType> = {
  "tabela-notas": TabelaNotas,
  "cartoes-numero": CartoesNumero,
  "grafico-barras": GraficoBarras,
  "grafico-linha": GraficoLinha,
  "lista-pendencias": ListaPendencias,
  "skyline-3d": Skyline,
  "aneis-3d": Aneis,
  texto: TextoBloco,
  "botao-skill": BotaoSkill,
  importar: Importar,
};

export type Bloco = Record<string, unknown> & { bloco: TipoDeBloco; id?: string; onde?: string; consulta?: Consulta };

/** Valida um bloco pelo tipo dele. Devolve os motivos em português (o caminho do campo e o porquê). */
export function validarBloco(b: unknown): { ok: true; bloco: Bloco } | { ok: false; motivos: string[] } {
  const tipo = (b as { bloco?: unknown } | null)?.bloco;
  if (typeof tipo !== "string" || !(BLOCOS as readonly string[]).includes(tipo)) {
    return { ok: false, motivos: [`bloco: fora da biblioteca (use um de: ${BLOCOS.join(", ")})`] };
  }
  const r = ESQUEMAS[tipo as TipoDeBloco].safeParse(b);
  if (r.success) return { ok: true, bloco: r.data as Bloco };
  return {
    ok: false,
    motivos: r.error.issues.map((i) => {
      const caminho = i.path.join(".");
      const msg = i.code === "unrecognized_keys" ? `campo desconhecido: ${(i as { keys?: string[] }).keys?.join(", ")}` : i.message;
      return `${caminho ? caminho + ": " : ""}${msg}`;
    }),
  };
}

/** Onde o bloco fica, quando o manifesto não diz. */
export function ondeDe(b: Bloco): "titulo" | "topo" | "principal" | "lateral" {
  if (b.onde === "titulo" || b.onde === "topo" || b.onde === "principal" || b.onde === "lateral") return b.onde;
  if (b.bloco === "botao-skill") return "titulo";
  if (b.bloco === "cartoes-numero" || b.bloco === "importar") return "topo";
  return "principal";
}

/** O campo que um bloco deixa a tela gravar (tipo A), se deixa. */
export function campoEditavel(b: Bloco): string | null {
  if (b.bloco === "lista-pendencias" && typeof b.marcar === "string") return b.marcar;
  if (b.bloco === "tabela-notas" && b.editar && typeof (b.editar as { campo?: unknown }).campo === "string") return (b.editar as { campo: string }).campo;
  return null;
}
