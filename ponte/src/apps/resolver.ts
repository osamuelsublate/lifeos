import type { ServicoCofre } from "../contrato/servicos.ts";
import { somarDias } from "../dominio/tempo.ts";
import { campoEditavel, ondeDe, type Bloco } from "./blocos.ts";
import { aplicarConsulta, campo, numero, padraoDaFonte, resolverData, segundaDe, type Consulta, type Registro, type Resultado } from "./consulta.ts";
import { lerCsv } from "./csv.ts";

/**
 * Resolve as consultas da tela de um app: lê os arquivos da pasta do app pelo `ServicoCofre` (o cofre confere o
 * caminho: nada sai da raiz, nem por link simbólico) e entrega a cada bloco os dados já no formato do desenhista do
 * front. A fonte é sempre relativa à pasta do app: `../` é recusado pelo schema, e um arquivo fora da pasta nunca
 * entra na lista (`listar` é da pasta).
 */

export interface Leitor {
  /** As linhas de uma fonte (padrão relativo à pasta do app). */
  linhas(fonte?: string): Promise<Registro[]>;
  /** Os arquivos da pasta (relativos à raiz do cofre) que casam com a fonte, com o mtime. */
  arquivos(fonte: string): Promise<Array<{ caminho: string; mtime: number }>>;
  hoje: string;
}

const OCULTOS = new Set(["tipo", "tags", "criada", "atualizada", "dominio", "titulo"]);
const FONTE_PADRAO = "**/*.md";

export function criarLeitor(cofre: ServicoCofre, pasta: string, hoje: string): Leitor {
  const base = pasta.replace(/\/+$/, "");
  let lista: Promise<string[]> | null = null;
  const todos = () =>
    (lista ??= (async () => {
      if (!(await cofre.existe(base).catch(() => false))) return [];
      const l = await cofre.listar(base, { recursivo: true });
      return l
        .map((c) => c.replace(/\\/g, "/").replace(/^\.\//, ""))
        .map((c) => (c.startsWith(base + "/") ? c : `${base}/${c}`))
        .filter((c) => c.startsWith(base + "/") && !c.slice(base.length + 1).split("/").some((s) => s.startsWith(".")))
        .sort();
    })());
  const cache = new Map<string, Promise<Registro[]>>();
  const casam = async (fonte: string) => {
    const re = padraoDaFonte(fonte);
    return (await todos()).filter((c) => re.test(c.slice(base.length + 1)) && !c.endsWith("/CLAUDE.md") && c !== `${base}/CLAUDE.md`);
  };
  const lerArquivo = async (c: string): Promise<Registro[]> => {
    // a trava do cofre: resolve o caminho (fora da raiz, `.git/` e link para fora lançam)
    cofre.resolver(c);
    const nome = c.split("/").pop()!.replace(/\.(md|csv)$/, "");
    if (c.endsWith(".csv")) {
      const { linhas } = lerCsv(await cofre.lerTexto(c));
      return linhas.map((l, i) => ({ ...l, _caminho: c, _linha: i, _nome: nome }));
    }
    const n = await cofre.lerNota(c);
    return [{ ...n.fm, _caminho: c, _nome: nome, _mtime: n.mtime }];
  };
  return {
    hoje,
    async linhas(fonte = FONTE_PADRAO) {
      if (!cache.has(fonte)) cache.set(fonte, (async () => (await Promise.all((await casam(fonte)).map((c) => lerArquivo(c).catch(() => [] as Registro[])))).flat())());
      return cache.get(fonte)!;
    },
    async arquivos(fonte) {
      const r: Array<{ caminho: string; mtime: number }> = [];
      for (const c of await casam(fonte)) {
        try {
          const n = c.endsWith(".md") ? (await cofre.lerNota(c)).mtime : 0;
          r.push({ caminho: c, mtime: n });
        } catch {
          /* sumiu entre a lista e a leitura */
        }
      }
      return r;
    },
  };
}

export async function consultar(l: Leitor, c: Consulta | undefined): Promise<Resultado> {
  const q = c ?? {};
  return aplicarConsulta(await l.linhas(q.fonte), q as Consulta, l.hoje);
}

/** As linhas de um resultado (grupos viram `{ grupo, valor, n }`; um valor, uma linha `{ valor }`). */
const linhasDe = (r: Resultado): Registro[] => (r.tipo === "linhas" ? r.linhas : r.tipo === "grupos" ? r.grupos : [{ valor: r.valor, n: r.n }]);

// ------------------------------------------------------------------ textos com {campo|formato}
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MES_LONGO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function formatar(v: unknown, formato?: string): string {
  if (v === undefined || v === null || v === "") return "—";
  if (Array.isArray(v)) return v.map((x) => formatar(x, formato)).join(", ");
  const n = numero(v);
  switch (formato) {
    case "reais":
      return `${n < 0 ? "−" : ""}R$ ${Math.round(Math.abs(n)).toLocaleString("pt-BR")}`;
    case "reais2":
      return `${n < 0 ? "−" : ""}R$ ${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    case "pct":
      return `${Math.round(n * 100)}%`;
    case "numero":
      return n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    case "kg":
      return `${String(n).replace(".", ",")} kg`;
    case "horas": {
      const m = Math.round(n * 60);
      return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
    }
    case "data": {
      const s = String(v);
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
      if (m) return `${Number(m[3])} ${MES[Number(m[2]) - 1]}`;
      const mm = /^(\d{4})-(\d{2})$/.exec(s);
      return mm ? `${MES_LONGO[Number(mm[2]) - 1]} de ${mm[1]}` : s;
    }
    default:
      return typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}

/**
 * `{campo}` e `{campo|formato}` com os campos da linha e os extras (`pct`, `total`…). Campo que falta vira "—"; com
 * `inteiro: true`, o texto inteiro some (a linha "era {antes}" só aparece quando há `antes`).
 */
export function preencher(texto: string | undefined, r: Registro, extras: Registro = {}, op: { inteiro?: boolean } = {}): string {
  if (!texto) return "";
  let faltou = false;
  const out = texto.replace(/\{([\p{L}_][\p{L}\p{N}_.-]*)(?:\|([a-z0-9]+))?\}/gu, (_, k: string, f?: string) => {
    const v = k in extras ? extras[k] : campo(r, k);
    if (v === undefined || v === null || v === "") faltou = true;
    return formatar(v, f);
  });
  return op.inteiro && faltou ? "" : out;
}

// ------------------------------------------------------------------ cada bloco
type Dados = Record<string, unknown>;

/** Só os campos que o front precisa de uma linha (sem a nota inteira de um item desdobrado). */
function projetar(r: Registro, extra: string[] = []): Registro {
  const o: Registro = {};
  for (const [k, v] of Object.entries(r)) if (k !== "_pai") o[k] = v;
  for (const k of extra) if (k.startsWith("pai.")) o[k] = campo(r, k);
  return o;
}

async function tabela(b: Bloco, l: Leitor): Promise<Dados> {
  const r = await consultar(l, b.consulta);
  const linhas = linhasDe(r);
  let colunas = (b.colunas as Array<string | { campo: string; rotulo?: string; formato?: string }> | undefined)?.map((c) => (typeof c === "string" ? { campo: c, rotulo: c } : { rotulo: c.campo, ...c }));
  if (!colunas) {
    // como a tela de um app novo do protótipo: as três primeiras propriedades das notas, fora tipo, tags, datas e domínio
    const vistas: string[] = [];
    for (const x of linhas) for (const k of Object.keys(x)) if (!k.startsWith("_") && !OCULTOS.has(k) && !vistas.includes(k)) vistas.push(k);
    colunas = vistas.slice(0, 3).map((k) => ({ campo: k, rotulo: k }));
  }
  const ed = b.editar as { campo: string; opcoes?: string[]; opcoes_de?: { consulta: Consulta; campo: string } } | undefined;
  let opcoes: string[] | undefined;
  if (ed) {
    opcoes = [...(ed.opcoes ?? [])];
    if (ed.opcoes_de) {
      for (const x of linhasDe(await consultar(l, ed.opcoes_de.consulta))) {
        const v = campo(x, ed.opcoes_de.campo) ?? x.grupo;
        if (typeof v === "string" && v && !opcoes.includes(v)) opcoes.push(v);
      }
      // `opcoes` fixas (ex.: Reembolso) vão no fim, como no protótipo
      opcoes = [...opcoes.filter((o) => !(ed.opcoes ?? []).includes(o)), ...(ed.opcoes ?? [])];
    }
  }
  const datas = linhas.map((x) => campo(x, ((b.lista as { data?: string } | undefined)?.data ?? "data"))).filter((x): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x)).sort();
  const extras = { n: linhas.length, de: datas[0] ?? "", ate: datas.at(-1) ?? "" };
  return { colunas, linhas: linhas.map((x) => projetar(x)), opcoes, rodape: b.rodape ? preencher(String(b.rodape), {}, extras) : undefined };
}

async function cartoes(b: Bloco, l: Leitor): Promise<Dados> {
  const lista = [];
  for (const c of b.cartoes as Array<Record<string, unknown>>) {
    const r = await consultar(l, c.consulta as Consulta);
    const linha: Registro = r.tipo === "linhas" ? (r.linhas[0] ?? {}) : r.tipo === "valor" ? { valor: r.valor, n: r.n } : { valor: r.grupos.reduce((s, g) => s + g.valor, 0), n: r.grupos.length };
    const vazio = r.tipo === "linhas" && !r.linhas.length;
    let valor = c.valor ? numero(campo(linha, String(c.valor))) : numero(linha.valor);
    if (c.menos) valor -= numero(campo(linha, String(c.menos)));
    const total = typeof c.de === "number" ? c.de : c.de ? numero(campo(linha, String(c.de))) : null;
    const contra = c.contra ? numero(campo(linha, String(c.contra))) : null;
    const pct = total ? valor / total : null;
    const variacao = contra ? valor / contra - 1 : null;
    const extras = { valor, total, pct, variacao, dif: contra !== null ? valor - contra : null, falta: total !== null ? total - valor : null };
    lista.push({
      rotulo: preencher(String(c.rotulo), linha, extras),
      valor: vazio ? null : valor,
      total,
      pct,
      variacao,
      formato: c.formato ?? "numero",
      cor: c.cor ?? null,
      icone: c.icone ?? null,
      nota: vazio ? "Ainda não há notas para isto." : preencher(c.nota as string | undefined, linha, extras),
      ligacao: c.ligacao ? { rotulo: (c.ligacao as Registro).rotulo, rota: preencher(String((c.ligacao as Registro).rota), linha, extras) } : null,
    });
  }
  return { cartoes: lista };
}

async function barras(b: Bloco, l: Leitor): Promise<Dados> {
  const r = await consultar(l, b.consulta);
  const linhas = linhasDe(r);
  const meta = typeof b.meta === "number" ? b.meta : b.meta ? numero(campo(linhas[0] ?? {}, String(b.meta))) : null;
  return {
    barras: linhas.map((x) => ({
      rotulo: formatar(campo(x, String(b.rotulo))),
      valor: numero(campo(x, String(b.valor))),
      comparar: b.comparar ? numero(campo(x, String(b.comparar))) : null,
      de: b.de ? numero(campo(x, String(b.de))) : null,
      marca: b.marca ? campo(x, String(b.marca)) ?? null : null,
    })),
    meta,
    nota: b.nota ? preencher(String(b.nota), linhas[0] ?? {}) : "",
  };
}

async function linha(b: Bloco, l: Leitor): Promise<Dados> {
  const r = await consultar(l, b.consulta);
  const linhas = linhasDe(r);
  const por = b.por as "dia" | "semana" | "mes" | undefined;
  const xDe = (x: Registro) => {
    const v = campo(x, String(b.x));
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) && por) return por === "semana" ? segundaDe(v.slice(0, 10)) : por === "mes" ? v.slice(0, 7) : v.slice(0, 10);
    return v;
  };
  const xs = [...new Set(linhas.map(xDe).filter((v) => v !== undefined && v !== null && v !== ""))].sort() as Array<string | number>;
  const pontos = typeof b.pontos === "number" ? b.pontos : 0;
  const eixo = pontos && xs.length > pontos ? xs.slice(-pontos) : xs;
  const nomes = b.serie ? [...new Set(linhas.map((x) => String(campo(x, String(b.serie)) ?? "")))] : [String(b.titulo ?? b.y)];
  const ag = (b.agregar as string | undefined) ?? "maximo";
  const series = nomes.map((nome) => {
    const daSerie = b.serie ? linhas.filter((x) => String(campo(x, String(b.serie)) ?? "") === nome) : linhas;
    const valores = eixo.map((xv) => {
      const vs = daSerie.filter((x) => xDe(x) === xv).map((x) => numero(campo(x, String(b.y))));
      if (!vs.length) return null;
      return ag === "soma" ? vs.reduce((s, v) => s + v, 0) : ag === "media" ? vs.reduce((s, v) => s + v, 0) / vs.length : ag === "ultimo" ? vs.at(-1)! : Math.max(...vs);
    });
    return { nome, valores };
  });
  return { xs: eixo.map((x) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? formatar(x, "data") : String(x))), series, unidade: b.unidade ?? "" };
}

async function pendencias(b: Bloco, l: Leitor): Promise<Dados> {
  const r = await consultar(l, b.consulta);
  const linhas = linhasDe(r);
  const pai = b.consulta?.desdobrar ? ((linhas[0]?._pai as Registro | undefined) ?? null) : null;
  // a nota de onde o desdobrar tirou os itens, mesmo vazia (o cabeçalho "Hoje · Força C" e o aviso)
  let notaPai = pai;
  if (!notaPai && b.consulta?.desdobrar) {
    const { desdobrar: _d, ...semDesdobrar } = b.consulta;
    const rp = await consultar(l, { ...semDesdobrar, limite: 1 } as Consulta);
    notaPai = rp.tipo === "linhas" ? (rp.linhas[0] ?? null) : null;
  }
  const marcar = typeof b.marcar === "string" ? b.marcar : null;
  const estados = (b.estados ?? {}) as Record<string, { detalhe?: string }>;
  const estadoDe = (x: Registro) => (b.estado ? estados[String(campo(x, String(b.estado)) ?? "")] : undefined);
  const itens = linhas.map((x) => ({
    ...projetar(x),
    _titulo: formatar(campo(x, String(b.item)), "texto"),
    _detalhe: preencher(estadoDe(x)?.detalhe ?? (b.detalhe as string | undefined), x, {}, { inteiro: true }),
    _fim: ((b.fim as string[] | undefined) ?? []).map((t) => preencher(t, x, {}, { inteiro: true })).filter(Boolean),
    _valor: b.valor ? campo(x, String(b.valor)) ?? null : null,
    _estado: b.estado ? String(campo(x, String(b.estado)) ?? "") : null,
    _marcado: marcar ? campo(x, marcar) === true : null,
    _etiqueta: b.etiqueta && campo(x, (b.etiqueta as { se: string }).se) ? (b.etiqueta as { texto: string }).texto : null,
    _aprovacao: b.aprovacao ? campo(x, String(b.aprovacao)) ?? null : null,
  }));
  const aviso = b.aviso && notaPai ? String(campo(notaPai, (b.aviso as { campo: string }).campo) ?? "") : "";
  return {
    itens,
    pai: notaPai ? { caminho: notaPai._caminho, titulo: b.titulo ? preencher(String(b.titulo), notaPai) : "" } : null,
    titulo: b.titulo ? preencher(String(b.titulo), notaPai ?? {}) : "",
    aviso: aviso ? { titulo: (b.aviso as { titulo: string }).titulo, texto: aviso } : null,
  };
}

async function skyline(b: Bloco, l: Leitor): Promise<Dados> {
  const r = await consultar(l, b.consulta);
  const linhas = linhasDe(r);
  const n = typeof b.semanas === "number" ? b.semanas : 52;
  const fim = segundaDe(l.hoje);
  const inicio = somarDias(fim, -7 * (n - 1));
  const porDia = new Map<string, number>();
  for (const x of linhas) {
    const d = campo(x, String(b.data));
    if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(d)) continue;
    const dia = d.slice(0, 10);
    if (dia < inicio || dia > somarDias(fim, 6)) continue;
    porDia.set(dia, (porDia.get(dia) ?? 0) + (b.valor ? numero(campo(x, String(b.valor))) : 1));
  }
  const max = Math.max(0, ...porDia.values());
  const semanas = Array.from({ length: n }, (_, s) => Array.from({ length: 7 }, (_, d) => {
    const v = porDia.get(somarDias(inicio, s * 7 + d)) ?? 0;
    return max ? Math.round((v / max) * 1000) / 1000 : 0;
  }));
  const sessoes = [...porDia.values()].filter((v) => v > 0).length;
  return { semanas, sessoes, inicio, titulo: b.titulo ? preencher(String(b.titulo), {}, { sessoes }) : "", nota: b.nota ? preencher(String(b.nota), {}, { sessoes }) : "" };
}

async function aneis(b: Bloco, l: Leitor): Promise<Dados> {
  const out = [];
  let k = 0;
  for (const a of b.aneis as Array<Record<string, unknown>>) {
    const r = await consultar(l, a.consulta as Consulta);
    const linha: Registro = r.tipo === "linhas" ? (r.linhas[0] ?? {}) : r.tipo === "valor" ? { valor: r.valor, n: r.n } : { valor: r.grupos.length };
    const bruto = a.valor ? numero(campo(linha, String(a.valor))) : numero(linha.valor);
    const de = typeof a.de === "number" ? a.de : a.de ? numero(campo(linha, String(a.de))) : 1;
    const valor = de ? Math.max(0, Math.min(1, bruto / de)) : 0;
    out.push({ id: `anel-${k++}`, nome: a.rotulo, valor, cor: a.cor ?? ["marca", "link", "sucesso", "feito"][k - 1], txt: preencher(a.texto as string | undefined, linha, { valor: bruto, de, pct: valor }) });
  }
  return { aneis: out };
}

async function texto(b: Bloco, l: Leitor): Promise<Dados> {
  let linha: Registro = {};
  if (b.consulta) {
    const r = await consultar(l, b.consulta);
    linha = r.tipo === "linhas" ? (r.linhas[0] ?? {}) : r.tipo === "valor" ? { valor: r.valor, n: r.n } : {};
  }
  return { texto: preencher(String(b.texto ?? ""), linha) };
}

async function importar(b: Bloco, l: Leitor): Promise<Dados> {
  const fonte = typeof b.fonte === "string" ? b.fonte : "lancamentos/*.csv";
  const linhas = await l.linhas(fonte);
  const datas = linhas.map((x) => x.data).filter((x): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x)).sort();
  const meses = [...new Set(linhas.map((x) => String(x._caminho ?? "")))].filter(Boolean);
  const ultima = datas.at(-1) ?? null;
  const dias = typeof b.aviso_dias === "number" ? b.aviso_dias : 2;
  const atrasado = !ultima || ultima < somarDias(l.hoje, -dias);
  return { linhas: linhas.length, ultima_data: ultima, primeira_data: datas[0] ?? null, arquivos: meses, atrasado, aviso_dias: dias };
}

const DESENHISTAS: Record<string, (b: Bloco, l: Leitor) => Promise<Dados>> = {
  "tabela-notas": tabela,
  "cartoes-numero": cartoes,
  "grafico-barras": barras,
  "grafico-linha": linha,
  "lista-pendencias": pendencias,
  "skyline-3d": skyline,
  "aneis-3d": aneis,
  texto,
  "botao-skill": async () => ({}),
  importar,
};

export interface BlocoResolvido {
  i: number;
  bloco: string;
  onde: string;
  config: Bloco;
  editavel: string | null;
  dados?: Dados;
  erro?: string;
}

/** Resolve os blocos um a um: um bloco que falha mostra o erro dele, e o resto da tela continua. */
export async function resolverTela(tela: Bloco[], leitor: Leitor): Promise<BlocoResolvido[]> {
  const out: BlocoResolvido[] = [];
  for (const [i, b] of tela.entries()) {
    const base = { i, bloco: b.bloco, onde: ondeDe(b), config: b, editavel: campoEditavel(b) };
    try {
      out.push({ ...base, dados: await DESENHISTAS[b.bloco]!(b, leitor) });
    } catch (e) {
      out.push({ ...base, erro: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}

export { resolverData };
