import { randomBytes } from "node:crypto";
import { caminhoProtegidoParaEscrita } from "../contrato/aprovacao.ts";
import type { NotaLida } from "../contrato/servicos.ts";
import { ErroDaPonte, invalido, naoAchou } from "../nucleo/erros.ts";
import { juntar, nomeDe, normalizar, slug } from "./caminhos.ts";
import { ehClaudeMd, type CofreDoDisco } from "./cofre.ts";

/**
 * A caixa de entrada (docs/07-memoria.md §4.19 e `cofre-modelo/entrada/CLAUDE.md`).
 *
 * Capturar grava `entrada/AAAA-MM-DD-HHMMSS-<slug>.md` (tipo `captura`). Triar é tipo A: aplica o destino na hora,
 * sem o Claude. A captura **continua em `entrada/`** depois de triada (muda só `triada` e `destino`), exceto quando o
 * destino é uma pasta: aí ela é movida para lá.
 */

export const DESTINOS = ["tarefa", "registro", "rabisco", "juntar", "descartar"] as const;
export type Destino = (typeof DESTINOS)[number];

/** As partes da data no fuso do usuário. */
export function partesDaData(d: Date, fuso: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value])) as Record<string, string>;
  const desvio = (p.timeZoneName ?? "GMT").replace("GMT", "") || "+00:00";
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    hora: `${p.hour}${p.minute}${p.second}`,
    ddmm: `${p.day}/${p.month}`,
    iso: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${desvio}`,
  };
}

const primeirasPalavras = (texto: string, n: number) => texto.trim().split(/\s+/).slice(0, n).join(" ");

export interface PedidoDeCaptura {
  texto: string;
  origem?: "chat" | "captura" | "email" | "outro";
  formato?: "texto" | "link" | "audio" | "foto";
  anexos?: string[];
}

export async function capturar(cofre: CofreDoDisco, fuso: string, p: PedidoDeCaptura): Promise<NotaLida> {
  const texto = p.texto.trim();
  if (!texto) throw invalido("Escreva alguma coisa para capturar.");
  const agora = partesDaData(new Date(), fuso);
  const formato = p.formato ?? (/^https?:\/\/\S+$/i.test(texto) ? "link" : "texto");
  const base = formato === "link" ? texto.replace(/^https?:\/\//i, "").split(/[/?#]/)[0] ?? "link" : primeirasPalavras(texto, 6);
  const caminho = cofre.livre(`entrada/${agora.data}-${agora.hora}-${slug(base, 50)}.md`);
  const anexos = (p.anexos ?? []).map((a) => normalizar(a));
  return cofre.gravarNota(caminho, {
    fm: {
      tipo: "captura",
      titulo: primeirasPalavras(texto.split("\n")[0] ?? texto, 8),
      criada: agora.iso,
      origem: p.origem ?? "captura",
      formato,
      tags: ["captura"],
      estagio: "rabisco",
      anexos,
      triada: false,
    },
    corpo: texto + "\n",
  });
}

export interface ItemDaEntrada {
  id: string;
  caminho: string;
  titulo: string;
  texto: string;
  criada: unknown;
  origem: unknown;
  formato: unknown;
  anexos: unknown;
  triada: boolean;
  destino: unknown;
  sugestao: { destino: string; alvo?: string | null; motivo?: string; proposta?: string } | null;
  validacao: NotaLida["validacao"];
}

export const idDaCaptura = (caminho: string) => nomeDe(caminho).replace(/\.md$/i, "");

export function caminhoDaCaptura(id: string): string {
  if (!/^[^/\\]+$/.test(id) || id === "." || id === "..") throw invalido("Captura inválida.");
  return normalizar(`entrada/${id.replace(/\.md$/i, "")}.md`);
}

export async function listarEntrada(
  cofre: CofreDoDisco,
  sugestaoDe: (caminho: string) => ItemDaEntrada["sugestao"],
): Promise<{ esperando: ItemDaEntrada[]; triadas: ItemDaEntrada[] }> {
  const caminhos = (await cofre.listar("entrada", { extensao: ".md" })).filter((c) => nomeDe(c) !== "CLAUDE.md");
  const itens: ItemDaEntrada[] = [];
  for (const c of caminhos) {
    const n = await cofre.lerNota(c).catch(() => null);
    if (!n || (n.fm.tipo && n.fm.tipo !== "captura")) continue;
    const doFm = typeof n.fm.destino_sugerido === "string" && n.fm.destino_sugerido ? { destino: n.fm.destino_sugerido } : null;
    itens.push({
      id: idDaCaptura(c),
      caminho: c,
      titulo: typeof n.fm.titulo === "string" ? n.fm.titulo : idDaCaptura(c),
      texto: n.corpo.trim(),
      criada: n.fm.criada ?? null,
      origem: n.fm.origem ?? null,
      formato: n.fm.formato ?? "texto",
      anexos: n.fm.anexos ?? [],
      triada: n.fm.triada === true,
      destino: n.fm.destino ?? null,
      sugestao: sugestaoDe(c) ?? doFm,
      validacao: n.validacao,
    });
  }
  const recentes = (a: ItemDaEntrada, b: ItemDaEntrada) => b.id.localeCompare(a.id);
  return { esperando: itens.filter((i) => !i.triada).sort(recentes), triadas: itens.filter((i) => i.triada).sort(recentes) };
}

/** Acrescenta `- DD/MM · texto` sob o título "Da caixa de entrada" (cria o título se faltar). */
export function acrescentarRegistro(corpo: string, linha: string): string {
  const linhas = corpo.replace(/\s+$/, "").split("\n");
  const i = linhas.findIndex((l) => /^#{1,6}\s+Da caixa de entrada\s*$/i.test(l));
  if (i < 0) return `${linhas.join("\n")}\n\n## Da caixa de entrada\n\n${linha}\n`;
  let fim = i + 1;
  while (fim < linhas.length && (linhas[fim]!.trim() === "" || /^\s*[-*]\s/.test(linhas[fim]!))) fim++;
  while (fim > i + 1 && linhas[fim - 1]!.trim() === "") fim--;
  const antes = linhas.slice(0, fim);
  if (antes.length === i + 1) antes.push("");
  return [...antes, linha, ...linhas.slice(fim)].join("\n") + "\n";
}

const csv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export interface ResultadoDoDestino {
  captura: NotaLida;
  destino: string;
  /** A nota criada ou mudada pelo destino (o rabisco, a tarefa, a nota de juntar ou de registro). */
  criada?: string | null;
  alvo?: string | null;
}

/**
 * Aplica um destino a uma captura. `destino`: `tarefa | registro | rabisco | juntar | descartar`, ou uma pasta do
 * cofre (a captura vai para lá). `registro` e `juntar` pedem `alvo` (a nota).
 */
export async function aplicarDestino(
  cofre: CofreDoDisco,
  fuso: string,
  caminho: string,
  pedido: { destino: string; alvo?: string | null },
): Promise<ResultadoDoDestino> {
  const rel = normalizar(caminho);
  if (!(await cofre.existe(rel))) throw naoAchou("Essa captura não está mais na caixa de entrada.");
  const nota = await cofre.lerNota(rel);
  const texto = nota.corpo.trim();
  const hoje = partesDaData(new Date(), fuso);
  const destino = pedido.destino.trim();
  const marcar = (valor: string) => cofre.gravarNota(rel, { fm: { ...nota.fm, triada: true, destino: valor }, corpo: nota.corpo });

  switch (destino as Destino) {
    case "descartar":
      return { captura: await marcar("descartar"), destino };

    case "rabisco": {
      const titulo = primeirasPalavras(texto.split("\n")[0] ?? texto, 8) || "Rabisco";
      const novo = cofre.livre(`ideias/${slug(titulo)}.md`);
      await cofre.gravarNota(novo, {
        fm: {
          tipo: "nota",
          titulo,
          estagio: "rabisco",
          tags: ["ideias"],
          criada: hoje.data,
          nasceu_de: `[[${rel.replace(/\.md$/i, "")}]]`,
        },
        corpo: `${texto}\n`,
      });
      return { captura: await marcar("rabisco"), destino, criada: novo };
    }

    case "juntar": {
      const alvo = await alvoExistente(cofre, pedido.alvo, "Diga a qual nota juntar.");
      const n = await cofre.lerNota(alvo);
      const corpo = `${n.corpo.replace(/\s+$/, "")}\n\n${texto} *(anotado em ${hoje.ddmm})*\n`;
      await cofre.gravarNota(alvo, { fm: n.fm, corpo });
      return { captura: await marcar(`juntar: ${alvo}`), destino, alvo };
    }

    case "registro": {
      const alvo = await alvoExistente(cofre, pedido.alvo, "Diga em qual registro guardar.");
      if (/\.csv$/i.test(alvo)) {
        const atual = await cofre.lerTexto(alvo);
        await cofre.gravarTexto(alvo, `${atual}${atual && !atual.endsWith("\n") ? "\n" : ""}${hoje.data},${csv(texto)}\n`);
      } else {
        const n = await cofre.lerNota(alvo);
        await cofre.gravarNota(alvo, { fm: n.fm, corpo: acrescentarRegistro(n.corpo, `- ${hoje.ddmm} · ${texto.replace(/\n+/g, " ")}`) });
      }
      return { captura: await marcar(`registro: ${alvo}`), destino, alvo };
    }

    case "tarefa": {
      const id = `t-${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
      const novo = `tarefas/caixa-de-entrada/${id}.md`;
      await cofre.gravarNota(novo, {
        fm: {
          tipo: "tarefa",
          id,
          lista: "caixa-de-entrada",
          titulo: (texto.split("\n")[0] ?? texto).slice(0, 200),
          data: null,
          hora: null,
          tags: [],
          feita: false,
          feita_em: null,
          anexos: [],
          subtarefas: [],
          nasceu_de: `[[${rel.replace(/\.md$/i, "")}]]`,
        },
        corpo: texto.includes("\n") ? `${texto}\n` : "",
      });
      return { captura: await marcar("tarefa"), destino, criada: novo };
    }

    default: {
      // uma pasta do cofre: a captura vai para lá
      const pasta = normalizar(destino.replace(/\/+$/, ""));
      if (!pasta || pasta === "entrada") throw invalido("Escolha um destino para a captura.");
      if (/\.md$/i.test(pasta)) throw invalido("Para juntar a uma nota, use o destino juntar com a nota em alvo.");
      conferirEscrita(pasta);
      const para = cofre.livre(juntar(pasta, nomeDe(rel)));
      conferirEscrita(para);
      const dono = await cofre.donoApp(para);
      if (dono) throw new ErroDaPonte(403, "somente_leitura", `A pasta ${pasta} é do app ${dono}: uma captura não vai para lá. Peça ao app ou ao Claude.`);
      await marcar(pasta);
      await cofre.mover(rel, para);
      return { captura: await cofre.lerNota(para), destino: pasta };
    }
  }
}

/**
 * O destino e o alvo de uma captura podem vir do Claude (a proposta de destino): nunca num caminho protegido. A lista
 * é a da trava (`caminhoProtegidoParaEscrita`), sem diferenciar maiúsculas, e mais `.claude/` inteiro (uma captura
 * não vira skill nem agent).
 */
function conferirEscrita(rel: string) {
  const baixo = rel.toLowerCase();
  if (caminhoProtegidoParaEscrita(rel) || caminhoProtegidoParaEscrita(baixo) || ehClaudeMd(rel) || baixo === ".claude" || baixo.startsWith(".claude/")) {
    throw new ErroDaPonte(403, "caminho_protegido", `A caixa de entrada não escreve em ${rel}: esse caminho é protegido.`);
  }
}

async function alvoExistente(cofre: CofreDoDisco, alvo: string | null | undefined, falta: string): Promise<string> {
  if (!alvo) throw invalido(falta);
  let rel = normalizar(alvo.replace(/^\[\[|\]\]$/g, ""));
  if (!(await cofre.existe(rel)) && (await cofre.existe(`${rel}.md`))) rel = `${rel}.md`;
  if (!(await cofre.existe(rel))) {
    const achado = await cofre.resolverLigacao(rel);
    if (!achado) throw new ErroDaPonte(404, "nao_encontrado", `A nota ${alvo} não existe.`);
    rel = achado;
  }
  conferirEscrita(rel);
  return rel;
}
