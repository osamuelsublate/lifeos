import matter from "gray-matter";

/**
 * Ler e escrever o texto de uma nota (frontmatter YAML + corpo Markdown), e achar as ligações `[[...]]`.
 * Compartilhado pelas frentes cofre, índice, semente e domínio.
 */

export interface NotaBruta {
  fm: Record<string, unknown>;
  corpo: string;
}

export function analisarNota(texto: string): NotaBruta {
  try {
    // `{}` desliga o cache do gray-matter: com ele, um frontmatter quebrado lido pela segunda vez volta "válido" e vazio
    const m = matter(texto, {});
    return { fm: datasComoTexto((m.data ?? {}) as Record<string, unknown>), corpo: m.content.replace(/^\n/, "") };
  } catch {
    // frontmatter quebrado: a nota aparece com o aviso, e o texto inteiro vira corpo
    return { fm: { __frontmatter_invalido: true }, corpo: texto };
  }
}

/**
 * O YAML transforma `data: 2026-11-24` (sem aspas) num `Date`. Os schemas esperam texto: uma data pura volta a
 * `AAAA-MM-DD` e um instante vira ISO. Vale em qualquer profundidade (listas e objetos).
 */
function datasComoTexto<T>(v: T): T {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return v;
    const iso = v.toISOString();
    return (iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso) as T;
  }
  if (Array.isArray(v)) return v.map(datasComoTexto) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, datasComoTexto(x)])) as T;
  return v;
}

export function escreverNota(n: NotaBruta): string {
  const fm = Object.fromEntries(Object.entries(n.fm).filter(([k, v]) => v !== undefined && !k.startsWith("__")));
  if (!Object.keys(fm).length) return n.corpo.endsWith("\n") ? n.corpo : n.corpo + "\n";
  const corpo = n.corpo.endsWith("\n") ? n.corpo : n.corpo + "\n";
  return matter.stringify("\n" + corpo, fm);
}

/** O máximo de caracteres entre `[[` e `]]` para ser ligação (um alvo maior que isso não é nome de nota). */
export const MAX_DENTRO_DA_LIGACAO = 300;

/** Uma `[[ligação]]` achada no texto: `[ini, fim)` cobre o `!` do embutido e os colchetes. */
export interface TrechoDeLigacao {
  ini: number;
  fim: number;
  embutido: boolean;
  /** O que está entre os colchetes: `alvo`, `alvo#seção`, `alvo|rótulo`… */
  dentro: string;
}

/** O primeiro caractere de dentro que faz de `[[…]]` uma ligação de nota (`[[#seção]]` e `[[|x]]` não são). */
const aceitaAlvo = (c: string) => c !== "#" && c !== "|";

/**
 * As `[[ligações]]` do texto, da esquerda para a direita, sem se sobrepor. Varredor linear (`indexOf`), e não
 * regex: uma linha com `[[a` repetido milhares de vezes travava a ponte. Dentro dos colchetes: sem `]`, sem quebra
 * de linha, de 1 a 300 caracteres, e o primeiro caractere passa em `aceita`.
 */
export function varrerLigacoes(texto: string, aceita: (primeiro: string) => boolean = aceitaAlvo): TrechoDeLigacao[] {
  const out: TrechoDeLigacao[] = [];
  let ultimoFim = 0;
  let fecha = -1; // o próximo "]" depois de onde estamos
  let quebra = -1; // a próxima quebra de linha (texto.length se não há mais)
  let p = texto.indexOf("[[");
  while (p >= 0) {
    const ini = p + 2;
    if (fecha < ini) {
      fecha = texto.indexOf("]", ini);
      if (fecha < 0) break; // sem "]" daqui para a frente: não há mais ligação
    }
    if (quebra < ini) {
      quebra = texto.indexOf("\n", ini);
      if (quebra < 0) quebra = texto.length;
    }
    const tamanho = fecha - ini;
    if (quebra > fecha && texto[fecha + 1] === "]" && tamanho >= 1 && tamanho <= MAX_DENTRO_DA_LIGACAO && aceita(texto[ini]!)) {
      const embutido = p > ultimoFim && texto[p - 1] === "!";
      out.push({ ini: embutido ? p - 1 : p, fim: fecha + 2, embutido, dentro: texto.slice(ini, fecha) });
      ultimoFim = fecha + 2;
      p = texto.indexOf("[[", ultimoFim);
    } else {
      p = texto.indexOf("[[", p + 1);
    }
  }
  return out;
}

/** `alvo#seção|rótulo` → `{ alvo, resto: "#seção|rótulo" }` (o alvo vai até o primeiro `#` ou `|`). */
export function partesDaLigacao(dentro: string): { alvo: string; resto: string } {
  let corte = dentro.length;
  for (let i = 0; i < dentro.length; i++) {
    if (dentro[i] === "#" || dentro[i] === "|") {
      corte = i;
      break;
    }
  }
  return { alvo: dentro.slice(0, corte), resto: dentro.slice(corte) };
}

/** Troca cada ligação pelo que `troca` devolver (`null` mantém a ligação como está). */
export function substituirLigacoes(
  texto: string,
  troca: (l: TrechoDeLigacao) => string | null,
  aceita: (primeiro: string) => boolean = aceitaAlvo,
): string {
  let out = "";
  let pos = 0;
  for (const l of varrerLigacoes(texto, aceita)) {
    const novo = troca(l);
    if (novo === null) continue;
    out += texto.slice(pos, l.ini) + novo;
    pos = l.fim;
  }
  return pos === 0 ? texto : out + texto.slice(pos);
}

/** `[[alvo]]`, `[[alvo|rótulo]]`, `[[alvo#seção]]`, `![[embutido]]`. Devolve os alvos, sem duplicar. */
export function acharLigacoes(corpo: string): string[] {
  const vistos = new Set<string>();
  for (const l of varrerLigacoes(corpo)) {
    const alvo = partesDaLigacao(l.dentro).alvo.trim();
    if (alvo) vistos.add(alvo);
  }
  return [...vistos];
}

/**
 * Troca o alvo de cada ligação pelo que `novoAlvo(alvo)` devolver (sem `.md`), mantendo o `!`, a seção e o rótulo.
 * `null` mantém a ligação. Decide ocorrência por ocorrência.
 */
export function reescreverLigacoesCom(corpo: string, novoAlvo: (alvo: string) => string | null): string {
  return substituirLigacoes(corpo, (l) => {
    const { alvo, resto } = partesDaLigacao(l.dentro);
    if (!alvo.trim()) return null;
    const novo = novoAlvo(alvo.trim());
    return novo === null ? null : `${l.embutido ? "!" : ""}[[${novo}${resto}]]`;
  });
}

/** Troca as ligações para `de` por `para` (sem extensão `.md`), mantendo seção e rótulo. */
export function reescreverLigacoes(corpo: string, de: string, para: string): string {
  const tira = (s: string) => s.replace(/\.md$/, "");
  const alvos = new Set([tira(de), tira(de).split("/").pop()!]);
  return reescreverLigacoesCom(corpo, (alvo) => (alvos.has(tira(alvo)) ? tira(para) : null));
}
