import { z } from "zod";
import { Diario as SchemaDiario } from "../contrato/notas.ts";
import type { Autor, NotaLida } from "../contrato/servicos.ts";
import type { Contexto } from "../nucleo/contexto.ts";
import { VOCE, arquivosDe, cofreDe, emFila, emitir, invalido, lerNotaSeExiste, lerNotas, limpar } from "./comum.ts";
import { dataValida, hoje as hojeNoFuso, somarDias } from "./tempo.ts";

/**
 * Diário (docs/04-diario.md): `diario/AAAA-MM-DD.md`, o MESMO arquivo da nota do dia da Memória. O corpo tem as
 * seções do `diario/CLAUDE.md` do cofre-modelo: Reflexão (da pessoa), Resumo do Claude, O dia, Anotações (da pessoa).
 *
 * O `PUT` grava só o que é da pessoa: o texto da Reflexão (o resto do corpo fica como está) e o humor. O Claude nunca
 * chama esta rota: a skill `/diario` escreve as seções dela pelo cofre.
 */
export const PASTA = "diario";
export const PERGUNTA = "Me conta: como tem sido o seu dia até agora?";
const REFLEXAO = "Reflexão";

export const EntradaDiario = z
  .object({
    texto: z.string(),
    humor: z.number().int().min(1).max(5).nullable(),
    pergunta: z.string(),
    sono: z.string().nullable(),
    treinou: z.boolean().nullable(),
  })
  .partial()
  .strict();

interface Secao {
  titulo: string | null;
  linhas: string[];
}

/** Parte o corpo nas seções `## …` (a primeira, sem título, é o que vem antes). */
export function secoes(corpo: string): Secao[] {
  const r: Secao[] = [{ titulo: null, linhas: [] }];
  for (const l of corpo.split("\n")) {
    const m = /^##\s+(.+?)\s*$/.exec(l);
    if (m) r.push({ titulo: m[1]!, linhas: [] });
    else r[r.length - 1]!.linhas.push(l);
  }
  return r;
}
const texto = (s?: Secao) => (s ? s.linhas.join("\n").trim() : "");

/**
 * O texto da pessoa vai para dentro da Reflexão com as linhas `## …` escapadas (`\## …`): sem isso, uma linha dela
 * que começa com `## ` viraria uma seção nova e partiria a nota. Uma barra que ela mesma escreveu (`\## `) ganha mais
 * uma, e a leitura tira uma: a ida e volta é exata. Uma nota sem escape (o formato de antes) se lê igual.
 */
const escaparTitulos = (t: string) => t.replace(/^(\\*##(?:\s|$))/gm, "\\$1");
const desescaparTitulos = (t: string) => t.replace(/^\\(\\*##(?:\s|$))/gm, "$1");
const achar = (ss: Secao[], t: string) => ss.find((s) => s.titulo?.toLowerCase() === t.toLowerCase());

/** O texto da Reflexão (sem os destaques `> [!…]` que o protótipo punha ali dentro). */
export function reflexaoDe(corpo: string): string {
  const ss = secoes(corpo);
  const s = achar(ss, REFLEXAO);
  if (!s) {
    // nota escrita à mão, sem seções: o corpo inteiro (menos o título) é a reflexão
    return ss.length === 1 ? desescaparTitulos(texto(ss[0]).replace(/^#\s+.*\n?/, "").trim()) : "";
  }
  return desescaparTitulos(tirarDestaques(texto(s)));
}
function tirarDestaques(t: string) {
  const fora: string[] = [];
  let dentro = false;
  for (const l of t.split("\n")) {
    if (/^>\s*\[!/.test(l)) dentro = true;
    else if (dentro && !l.startsWith(">")) dentro = false;
    if (!dentro) fora.push(l);
  }
  return fora.join("\n").trim();
}

function resumoDe(fm: Record<string, unknown>, corpo: string): string {
  if (typeof fm.resumo === "string") return fm.resumo;
  const s = achar(secoes(corpo), "Resumo do Claude");
  if (s) return texto(s).replace(/^>\s?/gm, "").trim();
  const m = /> \[!tip\] Resumo do Claude\n((?:>.*\n?)+)/.exec(corpo);
  return m ? m[1]!.replace(/^>\s?/gm, "").trim() : "";
}

/** Troca o texto da Reflexão, deixando o resto do corpo (e os destaques que estavam nela) como estava. */
export function comReflexao(corpo: string, novo: string, titulo?: string): string {
  const t = escaparTitulos(novo.replace(/\r\n/g, "\n").trim());
  const ss = secoes(corpo);
  const s = achar(ss, REFLEXAO);
  if (s) {
    const destaques = texto(s)
      .split("\n")
      .reduce<{ dentro: boolean; l: string[] }>(
        (acc, l) => {
          if (/^>\s*\[!/.test(l)) acc.dentro = true;
          else if (acc.dentro && !l.startsWith(">")) acc.dentro = false;
          if (acc.dentro) acc.l.push(l);
          return acc;
        },
        { dentro: false, l: [] },
      ).l;
    s.linhas = ["", ...(t ? [t, ""] : []), ...(destaques.length ? [...destaques, ""] : [])];
    return juntar(ss);
  }
  const antes = texto(ss[0]);
  if (ss.length === 1 && antes && !/^#\s/.test(antes)) {
    // corpo solto sem seções: vira a reflexão inteira
    return `## ${REFLEXAO}\n\n${t}\n`;
  }
  // nota solta só com o título e o texto (`# Título` + texto): o texto ERA a reflexão, e sai; o título fica
  const cabeca = ss.length === 1 && /^#\s/.test(antes) ? antes.split("\n")[0]! : antes || (titulo ? `# ${titulo}` : "");
  const resto = ss.slice(1);
  return juntar([{ titulo: null, linhas: cabeca ? [cabeca, ""] : [] }, { titulo: REFLEXAO, linhas: ["", ...(t ? [t, ""] : [])] }, ...resto]);
}
function juntar(ss: Secao[]): string {
  const partes = ss.map((s) => (s.titulo === null ? s.linhas.join("\n") : `## ${s.titulo}\n${s.linhas.join("\n")}`));
  return (
    partes
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\n+/, "")
      .trimEnd() + "\n"
  );
}

const palavras = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

/** A forma leve (lista, fatia do estado): sem o corpo. */
export function resumoDoDia(n: NotaLida) {
  const fm = n.fm;
  const data = String(fm.data ?? n.caminho.slice(PASTA.length + 1, -3));
  const reflexao = reflexaoDe(n.corpo);
  return {
    data,
    caminho: n.caminho,
    existe: true,
    humor: typeof fm.humor === "number" ? fm.humor : null,
    pergunta: (fm.pergunta as string | undefined) ?? PERGUNTA,
    respondido: fm.respondido === true || !!reflexao,
    titulo: (fm.titulo as string | undefined) ?? null,
    sono: (fm.sono as string | undefined) ?? null,
    treinou: typeof fm.treinou === "boolean" ? fm.treinou : null,
    temas: Array.isArray(fm.temas) ? fm.temas : [],
    resumo: resumoDe(fm, n.corpo),
    trecho: reflexao.slice(0, 160),
    palavras: palavras(reflexao),
    exec: (fm.execucao as string | undefined) ?? null,
  };
}

export function diaCompleto(n: NotaLida) {
  const r = resumoDoDia(n);
  const t = reflexaoDe(n.corpo);
  return {
    ...r,
    texto: t,
    perguntas: [{ p: r.pergunta, r: t }],
    qa: [{ p: r.pergunta, r: t }],
    anotacoes: texto(achar(secoes(n.corpo), "Anotações")),
    corpo: n.corpo,
    fm: n.fm,
  };
}

const vazioDoDia = (data: string) => ({
  data,
  caminho: `${PASTA}/${data}.md`,
  existe: false,
  humor: null,
  pergunta: PERGUNTA,
  respondido: false,
  titulo: null,
  sono: null,
  treinou: null,
  temas: [],
  resumo: "",
  trecho: "",
  palavras: 0,
  exec: null,
  texto: "",
  perguntas: [{ p: PERGUNTA, r: "" }],
  qa: [{ p: PERGUNTA, r: "" }],
  anotacoes: "",
  corpo: "",
  fm: {},
});

const SEM = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const porExtenso = (data: string) => {
  const d = new Date(data + "T12:00:00Z");
  const s = `${SEM[d.getUTCDay()]}, ${d.getUTCDate()} de ${MES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function conferirData(data: string) {
  if (!dataValida(data)) throw invalido("Data inválida: use AAAA-MM-DD, um dia que exista.");
}

export function criarServicoDiario(ctx: Contexto) {
  const hoje = () => hojeNoFuso(ctx.config.fuso);

  return {
    /** Os dias da janela (padrão: os últimos 60), do mais novo para o mais antigo, sem o corpo. */
    async listar(de?: string, ate?: string) {
      for (const d of [de, ate]) if (d !== undefined) conferirData(d);
      const h = hoje();
      const fim = ate ?? h;
      const ini = de ?? somarDias(fim, -59);
      const c = cofreDe(ctx);
      const caminhos = (await arquivosDe(c, PASTA, ".md", false)).filter((x) => {
        const m = /^diario\/(\d{4}-\d{2}-\d{2})\.md$/.exec(x);
        return !!m && m[1]! >= ini && m[1]! <= fim;
      });
      return (await lerNotas(c, caminhos))
        .filter((n) => n.fm.tipo === "diario" || n.fm.tipo === undefined)
        .map(resumoDoDia)
        .sort((a, b) => b.data.localeCompare(a.data));
    },

    async obter(data: string) {
      conferirData(data);
      const n = await lerNotaSeExiste(cofreDe(ctx), `${PASTA}/${data}.md`);
      return n ? diaCompleto(n) : vazioDoDia(data);
    },

    gravar(data: string, campos: unknown, autor: Autor = VOCE) {
      conferirData(data);
      if (data > hoje()) throw invalido("Esse dia ainda não chegou.");
      const e = EntradaDiario.parse(campos ?? {});
      return emFila(`diario:${data}`, async () => {
        const c = cofreDe(ctx);
        const caminho = `${PASTA}/${data}.md`;
        const atual = await lerNotaSeExiste(c, caminho);
        const fm: Record<string, unknown> = atual ? { ...atual.fm } : { tipo: "diario", data, pergunta: PERGUNTA, tags: [] };
        fm.tipo = "diario";
        fm.data = data;
        fm.pergunta ??= PERGUNTA;
        let corpo = atual?.corpo ?? "";
        if (e.texto !== undefined) {
          corpo = comReflexao(corpo, e.texto, porExtenso(data));
          fm.respondido = !!e.texto.trim();
        }
        if (e.humor !== undefined) fm.humor = e.humor;
        if (e.pergunta !== undefined) fm.pergunta = e.pergunta;
        if (e.sono !== undefined) fm.sono = e.sono ?? undefined;
        if (e.treinou !== undefined) fm.treinou = e.treinou ?? undefined;
        const limpo = limpar(fm);
        const r = SchemaDiario.safeParse(limpo);
        if (!r.success) throw invalido(`Diário inválido em ${r.error.issues[0]?.path.join(".")}: ${r.error.issues[0]?.message}.`);
        if (!atual && !corpo) corpo = `# ${porExtenso(data)}\n\n## ${REFLEXAO}\n`;
        const n = await c.gravarNota(caminho, { fm: limpo, corpo }, autor);
        const dia = diaCompleto({ ...n, fm: { ...limpo, ...n.fm }, corpo: n.corpo ?? corpo, caminho });
        const { corpo: _c, fm: _f, ...leve } = dia;
        emitir(ctx, "diario", atual ? "mudou" : "criou", data, leve);
        return dia;
      });
    },
  };
}
