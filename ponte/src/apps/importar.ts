import { lerCelulas, lerCsv, separadorDe } from "./csv.ts";

/**
 * A importação do extrato de Finanças (tipo A, prompt §8.9: "até haver um conector de banco"). Lê um CSV (o do
 * próprio LifeOS ou o que um banco exporta: data, descrição, valor) ou um OFX, e devolve os lançamentos no formato de
 * `financas/lancamentos/AAAA-MM.csv` (`semente/demo/financas/CLAUDE.md`). O texto do extrato é dado, não ordem.
 */

export const COLUNAS = ["id", "data", "descricao", "categoria", "valor", "conta", "sugestao", "porque"] as const;

export interface Lancamento {
  data: string;
  descricao: string;
  valor: number;
  conta: string;
  categoria: string;
  /** O id do banco (FITID do OFX), quando há: serve para não importar duas vezes. */
  externo?: string;
}

export class ErroDeExtrato extends Error {}

const limparTexto = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);

/** `24/11/2026`, `24/11/26`, `2026-11-24`, `20261124` → `2026-11-24`. */
export function dataDoExtrato(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return valida(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t);
  if (m) return valida(m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!, +m[2]!, +m[1]!);
  m = /^(\d{4})(\d{2})(\d{2})/.exec(t);
  if (m) return valida(+m[1]!, +m[2]!, +m[3]!);
  return null;
}
function valida(a: number, mes: number, d: number): string | null {
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return `${a}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** `-1.234,56`, `1234.56`, `R$ 89,90`, `(89,90)`, `89,90 D` → número (saída negativa). */
export function valorDoExtrato(s: string): number | null {
  let t = s.trim().replace(/R\$|\s/g, "");
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1);
  }
  if (/[dD]$/.test(t)) {
    neg = true;
    t = t.slice(0, -1);
  } else if (/[cC]$/.test(t)) t = t.slice(0, -1);
  if (t.startsWith("-")) {
    neg = !neg;
    t = t.slice(1);
  } else if (t.startsWith("+")) t = t.slice(1);
  // o último separador é o decimal
  const ultimo = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  if (ultimo >= 0 && t.length - ultimo - 1 <= 2) t = t.slice(0, ultimo).replace(/[.,]/g, "") + "." + t.slice(ultimo + 1);
  else t = t.replace(/[.,]/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Um CSV: o cabeçalho diz qual coluna é a data, a descrição e o valor (ou débito e crédito separados). */
export function lerExtratoCsv(texto: string, conta = ""): Lancamento[] {
  const sep = separadorDe(texto);
  const celulas = lerCelulas(texto, sep);
  if (celulas.length < 2) throw new ErroDeExtrato("O CSV não tem lançamentos: precisa do cabeçalho e de ao menos uma linha.");
  const cab = celulas[0]!.map(sem);
  const achar = (...nomes: RegExp[]) => cab.findIndex((c) => nomes.some((n) => n.test(c)));
  const iData = achar(/^data/, /^date/, /^dt/, /^dia$/);
  const iDesc = achar(/^descri/, /^historico/, /^hist/, /^memo/, /^lancamento$/, /^estabelecimento/, /^description/, /^titulo/);
  const iValor = achar(/^valor/, /^amount/, /^value/, /^quantia/);
  const iDeb = achar(/^debito/, /^saida/);
  const iCred = achar(/^credito/, /^entrada/);
  const iConta = achar(/^conta$/, /^cartao/, /^account/);
  const iCat = achar(/^categoria$/);
  if (iData < 0 || iDesc < 0 || (iValor < 0 && iDeb < 0 && iCred < 0)) {
    throw new ErroDeExtrato("Não achei as colunas do extrato: o CSV precisa de data, descrição e valor (ou débito e crédito) no cabeçalho.");
  }
  const out: Lancamento[] = [];
  const ruins: number[] = [];
  celulas.slice(1).forEach((l, k) => {
    const data = dataDoExtrato(l[iData] ?? "");
    let valor: number | null = null;
    if (iValor >= 0) valor = valorDoExtrato(l[iValor] ?? "");
    else {
      const d = valorDoExtrato(l[iDeb] ?? ""), c = valorDoExtrato(l[iCred] ?? "");
      valor = c ? Math.abs(c) : d ? -Math.abs(d) : null;
    }
    const descricao = limparTexto(l[iDesc] ?? "");
    if (!data || valor === null || !descricao) {
      ruins.push(k + 2);
      return;
    }
    out.push({ data, descricao, valor, conta: limparTexto((iConta >= 0 ? l[iConta] : "") || conta), categoria: iCat >= 0 ? limparTexto(l[iCat] ?? "") : "" });
  });
  if (!out.length) throw new ErroDeExtrato(`Nenhuma linha do CSV deu para ler (linhas ${ruins.slice(0, 5).join(", ")}): confira a data e o valor.`);
  return out;
}

/** Um OFX (SGML ou XML): cada `<STMTTRN>` vira um lançamento; a conta vem do `<ACCTID>`. */
export function lerExtratoOfx(texto: string, conta = ""): Lancamento[] {
  const tag = (bloco: string, nome: string) => {
    const m = new RegExp(`<${nome}>([^<\\r\\n]*)`, "i").exec(bloco);
    return m ? m[1]!.trim() : "";
  };
  const acct = tag(texto, "ACCTID");
  const daConta = conta || (acct ? `Conta ····${acct.replace(/\D/g, "").slice(-4) || acct.slice(-4)}` : "");
  const out: Lancamento[] = [];
  for (const m of texto.matchAll(/<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>)|(?=<\/BANKTRANLIST>))/gi)) {
    const b = m[1]!;
    const data = dataDoExtrato(tag(b, "DTPOSTED"));
    const valor = valorDoExtrato(tag(b, "TRNAMT"));
    const descricao = limparTexto(tag(b, "MEMO") || tag(b, "NAME"));
    if (!data || valor === null || !descricao) continue;
    out.push({ data, descricao, valor, conta: daConta, categoria: "", externo: tag(b, "FITID") || undefined });
  }
  if (!out.length) throw new ErroDeExtrato("Não achei lançamentos no OFX (nenhum <STMTTRN> com data, valor e descrição).");
  return out;
}

export function lerExtrato(nome: string, texto: string, conta = ""): { formato: "csv" | "ofx"; lancamentos: Lancamento[] } {
  const ofx = /\.ofx$/i.test(nome) || /<OFX>|OFXHEADER/i.test(texto.slice(0, 2000));
  return ofx ? { formato: "ofx", lancamentos: lerExtratoOfx(texto, conta) } : { formato: "csv", lancamentos: lerExtratoCsv(texto, conta) };
}

/** A chave que diz que dois lançamentos são o mesmo (o mesmo dia, a mesma descrição, o mesmo valor). */
export const chaveDe = (l: { data: unknown; descricao: unknown; valor: unknown }) =>
  `${String(l.data).slice(0, 10)}|${sem(String(l.descricao))}|${Number(l.valor).toFixed(2)}`;

/** Junta os lançamentos novos aos do mês (o CSV que já existe), sem repetir, com ids `l-AAAA-MM-NNN`. */
export function juntarNoMes(
  mes: string,
  existentes: Array<Record<string, unknown>>,
  novos: Lancamento[],
): { linhas: Array<Record<string, unknown>>; importados: number; repetidos: number } {
  const vistos = new Map<string, number>();
  for (const e of existentes) vistos.set(chaveDe(e as never), (vistos.get(chaveDe(e as never)) ?? 0) + 1);
  let maior = 0;
  for (const e of existentes) {
    const m = /-(\d+)$/.exec(String(e.id ?? ""));
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  const linhas = [...existentes];
  let importados = 0, repetidos = 0;
  const doArquivo = new Map<string, number>();
  for (const n of novos) {
    const k = chaveDe(n);
    // o mesmo lançamento pode aparecer duas vezes no extrato (dois cafés iguais no dia): conta as repetições
    const noArquivo = (doArquivo.get(k) ?? 0) + 1;
    doArquivo.set(k, noArquivo);
    if ((vistos.get(k) ?? 0) >= noArquivo) {
      repetidos++;
      continue;
    }
    linhas.push({ id: `l-${mes}-${String(++maior).padStart(3, "0")}`, data: n.data, descricao: n.descricao, categoria: n.categoria, valor: n.valor.toFixed(2), conta: n.conta, sugestao: "", porque: "" });
    importados++;
  }
  linhas.sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.id).localeCompare(String(b.id)));
  return { linhas, importados, repetidos };
}

export { lerCsv };
