// O cofre da Memória na casca: o que a ponte sabe das notas, num cache que sobrevive à troca de rota.
//
// - A árvore é a fatia `notas` de `GET /api/estado` (o mesmo que `GET /api/arvore`), sem o corpo das notas; o corpo,
//   as ligações, o grafo, o histórico (git log e diff), a lixeira, a caixa de entrada e as propostas da triagem
//   carregam sob demanda.
// - As escritas tipo A são otimistas: mudam o cache na hora, chamam a ponte e, se ela recusar, desfazem e avisam.
// - As gravações de uma nota saem em fila: a próxima vai com o `mtime` da resposta anterior, e o SSE de uma nota com
//   gravação em voo não a relê por cima da mudança que ainda vai sair.
// - As mudanças de fora (um editor, o Claude, um `git pull`) chegam pelo SSE (`muda` com `recurso: "nota"`): a nota
//   é lida de novo e a tela se redesenha.
// - Os artefatos (a fatia `artefatos`: `{ origem, itens }`) também ficam aqui: a galeria, a página e as ações tipo A.
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

export type Valor = any;
export interface Prop {
  k: string;
  t: "texto" | "lista" | "numero" | "caixa" | "data" | "link" | "objeto";
  v: Valor;
  href?: string;
}
export interface Arquivo {
  c: string;
  titulo?: string;
  tipo?: string;
  gaveta?: string;
  props: Prop[];
  tags: string[];
  quando: number;
  bytes: number;
  linhas: number;
  valida: boolean;
  motivos: string[];
  txt: string;
  carregada: boolean;
  fm?: Record<string, unknown>;
  mtime?: number;
  donoApp?: string | null;
  mudouFora?: number;
  autor?: string;
  msg?: string;
  foi?: string;
}
export interface Commit {
  h: string;
  hash: string;
  quando: number;
  autor: "v" | "c" | "l";
  nome?: string;
  via: string;
  exec?: string;
  msg: string;
  arqs: Array<{ c: string }>;
  novo?: boolean;
}
export interface ArqDoDiff {
  c: string;
  d: string[];
  mais: number;
  menos: number;
}
export interface Ligacoes {
  caminho: string;
  saidas: Array<{ alvo: string; para?: string | null; quebrada?: boolean }>;
  entradas: Array<{ c: string; titulo?: string; linhas: string[] }>;
}
export interface Artefato {
  id: string;
  titulo: string;
  tipo: string;
  dominio: string | null;
  fixado: boolean;
  modo: "vivo" | "retrato";
  retratoEm: number | null;
  descricao: string;
  fontes: string[];
  versoes: Array<{ n: number; quando: number; autor: string; nota: string }>;
  compartilhado: { link: string; url?: string; com: string; desde: number; versao: number | null; vistas: number; expira: string | null } | null;
  nota: string;
  livre: string;
  historico: Array<{ quando: number; txt: string }>;
  esperando: { aprovacao: string; execucao: string; com: string } | null;
  publicos: number[];
  corpo?: string;
  de?: string[];
}

const enc = encodeURIComponent;
const nomeDe = (c: string) => c.split("/").pop() ?? c;
export const pastaDe = (c: string) => (c.includes("/") ? c.split("/").slice(0, -1).join("/") : "");
const RE_TAG = /(^|[\s(])#([a-zà-ú][\wà-ú-]*)/gi;
const tagsDoCorpo = (corpo: string) => [...String(corpo || "").matchAll(RE_TAG)].map((m) => m[2]!.toLowerCase());
const tituloDe = (c: string, fm: Valor, corpo: string) =>
  (typeof fm?.titulo === "string" && fm.titulo) || /^#\s+(.*)$/m.exec(corpo || "")?.[1]?.trim() || nomeDe(c).replace(/\.(md|csv)$/i, "");

// ------------------------------------------------------------------ as gavetas e o que cada pasta é
/** Notas (a sua estrutura, livre) e Registros (o dado das telas); Artefatos, a do meio, vem da galeria. */
export const GAVETAS: Array<[string, string, string, string[]]> = [
  ["notas", "Notas", "a sua estrutura: pastas e subpastas do seu jeito, e as ideias que amadurecem", ["entrada", "ideias", "leituras", "pessoas", "casa", "trabalho", "viagens"]],
  ["artefatos", "Artefatos", "objetos prontos feitos das notas: páginas, gráficos, calculadoras", []],
  ["registros", "Registros", "o dado das telas: uma nota por dia, por gasto, por treino", ["diario", "hoje", "agenda", "email", "financas", "habitos", "treino", "entregas"]],
];
export const PASTAS: Record<string, [string, string]> = {
  hoje: ["calcheck", "Tarefas e foco do dia"],
  agenda: ["calendar", "Semanas e blocos de foco"],
  email: ["mail", "Triagens e rascunhos"],
  diario: ["notebook", "Uma nota por dia: reflexão, o dia e anotações"],
  financas: ["wallet", "Gastos, contas e metas"],
  habitos: ["flame", "Os seis hábitos"],
  treino: ["dumbbell", "Planos e cargas"],
  viagens: ["plane", "Viagens"],
  casa: ["home", "Compras e manutenção"],
  trabalho: ["laptop", "Trabalho"],
  pessoas: ["users", "Quem importa e o que lembrar"],
  entregas: ["box", "O que o Claude deixou pronto, uma nota por entrega"],
  entrada: ["inbox", "Caixa de entrada: capturas ainda sem destino"],
  leituras: ["grad", "Notas de leitura: livros, artigos e vídeos"],
  ideias: ["sprout", "Zettelkasten: uma ideia por nota"],
  artefatos: ["board", "A galeria dos artefatos"],
};
/** A tela que mostra as notas de cada pasta (as partes nativas do LifeOS). */
export const APP_DA_PASTA: Record<string, [string, string]> = {
  hoje: ["Agenda", "agenda/tarefas"],
  agenda: ["Agenda", "agenda/semana"],
  email: ["E-mail", "email"],
  diario: ["Diário", "diario"],
  habitos: ["Agenda", "agenda/habitos"],
  entregas: ["Entregas", "entregas"],
};
export const ESTAGIOS: Record<string, [string, string]> = {
  rabisco: ["Rabisco", "anotado na hora, ainda cru"],
  leitura: ["Leitura", "o que tirei de um livro, artigo ou vídeo"],
  permanente: ["Permanente", "a ideia lapidada, com as minhas palavras"],
};
export const TIPOS_PROP: Record<string, string> = { texto: "Texto", lista: "Lista", numero: "Número", caixa: "Caixa de marcar", data: "Data", link: "Link para nota" };
export const TIPOS_ART: Record<string, [string, string]> = {
  pagina: ["Página", "file"],
  grafico: ["Gráfico", "bars"],
  calculadora: ["Calculadora", "grid"],
  linha: ["Linha do tempo", "route"],
  "3d": ["3D", "cubo3"],
  imagem: ["Imagem", "image"],
};
export const MODOS: Record<string, [string, string]> = {
  vivo: ["Vivo", "lê as notas toda vez que abre"],
  retrato: ["Retrato", "congelado: não muda mais quando as notas mudarem"],
};
/** A caixa de entrada e ideias/ ficam no lugar (mas recebem notas). */
export const FIXAS = ["entrada", "ideias"];
const SKILL_ROTA: Record<string, string> = { "Vigia de passagens": "rotinas/vigia-de-passagens", "Resumo do dia": "rotinas/resumo-do-dia" };
export const rotaDaSkill = (s: string) => (SKILL_ROTA[s] ? SKILL_ROTA[s] : /^\/[a-z0-9-]+$/.test(s) ? "skills/" + s.slice(1) : null);

// ------------------------------------------------------------------ o estado
const RE_LINK_PROP = /^\s*!?\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]\s*$/;
/** O frontmatter como as propriedades da tela (o mesmo que `propriedadesDe` do índice da ponte). */
export function propsDeFm(fm: Valor): Prop[] {
  const out: Prop[] = [];
  for (const [k, v] of Object.entries(fm || {})) {
    if (k.startsWith("__")) continue;
    if (Array.isArray(v)) out.push({ k, t: "lista", v });
    else if (typeof v === "boolean") out.push({ k, t: "caixa", v });
    else if (typeof v === "number") out.push({ k, t: "numero", v });
    else if (typeof v === "string") {
      const l = RE_LINK_PROP.exec(v);
      out.push(l ? { k, t: "link", v: l[1]!.trim() } : /^\d{4}-\d{2}-\d{2}$/.test(v) ? { k, t: "data", v } : { k, t: "texto", v });
    } else if (v && typeof v === "object") out.push({ k, t: "objeto", v });
    else out.push({ k, t: "texto", v: v ?? "" });
  }
  return out;
}
const mesmo = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** As propriedades de volta para o frontmatter, guardando o valor cru de quem não mudou. */
export function fmDeProps(props: Prop[], antigo: Record<string, unknown> = {}) {
  const fm: Record<string, unknown> = {};
  for (const p of props) {
    const era = antigo[p.k];
    const deEra = era === undefined ? null : propsDeFm({ [p.k]: era })[0];
    if (deEra && deEra.t === p.t && mesmo(deEra.v, p.v)) {
      fm[p.k] = era;
      continue;
    }
    fm[p.k] = p.t === "lista" ? [...(p.v || [])] : p.t === "link" && !p.href ? (p.v ? `[[${p.v}]]` : "") : p.t === "caixa" ? !!p.v : p.t === "numero" ? (p.v === "" ? null : Number(p.v)) : p.v;
  }
  return fm;
}

export const C = {
  ligado: false,
  versao: 0,
  arquivos: [] as Arquivo[],
  mapa: new Map<string, Arquivo>(),
  gavetaDaPasta: new Map<string, string>(),
  favoritos: new Set<string>(),
  ligacoes: new Map<string, Ligacoes>(),
  mencoes: new Map<string, Array<{ c: string; linha: string; nome: string }>>(),
  grafo: new Map<string, { nos: Valor[]; elos: Array<[string, string]> }>(),
  historico: new Map<string, Commit[]>(),
  diffs: new Map<string, ArqDoDiff[]>(),
  lixeira: [] as Valor[],
  entrada: null as null | { esperando?: Valor[]; triadas?: Valor[] },
  propostas: [] as Valor[],
  artefatos: [] as Artefato[],
  origemArt: null as string | null,
  /** O aviso de erro (a página põe o `avisar` dela). */
  aoErro: (msg: string) => console.warn("[memória]", msg),
  /** Uma nota que a Claude escreveu (o histórico chegou com um commit dela). */
  aoClaude: null as null | (() => void),
};

const ouvintes = new Set<() => void>();
let agendado = false;
/** Avisa as telas que o cache mudou (um redesenho a cada quadro, no máximo). */
export function avisar() {
  C.versao++;
  if (agendado) return;
  agendado = true;
  requestAnimationFrame(() => {
    agendado = false;
    ouvintes.forEach((f) => f());
  });
}
export const assinar = (f: () => void) => (ouvintes.add(f), () => void ouvintes.delete(f));

export const arquivo = (c: string | null | undefined): Arquivo | undefined => (c ? C.mapa.get(c) : undefined);
function remapear() {
  C.mapa = new Map(C.arquivos.map((a) => [a.c, a]));
}
export const gavetaDe = (pasta: string) => C.gavetaDaPasta.get(pasta) || GAVETAS.find((g) => g[0] !== "notas" && g[3].includes(pasta))?.[0] || "notas";
/** É da gaveta Notas (sua, livre): dá para mover, criar subpastas e editar. */
export const ehLivre = (c: string) => !!c && gavetaDe(c.split("/")[0]!) === "notas";
export const ehPasta = (c: string) => !c || C.arquivos.some((a) => a.c.startsWith(c + "/"));

// ------------------------------------------------------------------ a árvore
function daArvore(x: Valor, velho?: Arquivo): Arquivo {
  const mudou = !velho || velho.quando !== x.quando;
  const base: Arquivo = velho || ({ props: [], tags: [], txt: "", carregada: false } as unknown as Arquivo);
  return Object.assign(base, {
    c: x.c,
    titulo: x.titulo,
    tipo: x.tipo,
    gaveta: x.gaveta,
    props: mudou || !velho!.fm ? x.props || [] : velho!.props,
    tags: x.tags || [],
    quando: x.quando,
    bytes: x.bytes || 0,
    linhas: x.linhas || 0,
    valida: x.valida !== false,
    motivos: x.motivos || [],
    txt: mudou ? "" : velho!.txt,
    carregada: mudou ? false : !!velho!.carregada,
    ...(mudou ? { fm: undefined, mtime: undefined } : {}),
  });
}
function trocarArvore(fatia: Valor) {
  if (!fatia || !Array.isArray(fatia.arquivos)) return false;
  const velhos = new Map(C.arquivos.map((a) => [a.c, a]));
  C.arquivos = fatia.arquivos.map((x: Valor) => daArvore(x, velhos.get(x.c)));
  remapear();
  C.gavetaDaPasta = new Map();
  for (const g of fatia.gavetas || []) {
    for (const p of g.pastas || []) C.gavetaDaPasta.set(p.nome, g.id);
    const ag = GAVETAS.find((x) => x[0] === g.id);
    if (ag && g.id !== "artefatos") ag[3] = [...new Set([...(g.pastas || []).map((p: Valor) => p.nome), ...(g.id === "notas" ? FIXAS : [])])];
  }
  return true;
}
function limparDerivados() {
  C.ligacoes.clear();
  C.mencoes.clear();
  C.grafo.clear();
}
async function recarregarArvore() {
  try {
    if (trocarArvore(await ponte.get("/api/arvore"))) {
      limparDerivados();
      avisar();
    }
  } catch (err) {
    console.warn("[memória] árvore", err);
  }
}

// ------------------------------------------------------------------ uma nota (o corpo, sob demanda)
/** Põe no cache o que `GET /api/nota` (ou uma escrita) devolveu. */
export function aplicarNota(n: Valor): Arquivo | null {
  if (!n?.caminho) return null;
  let a = arquivo(n.caminho);
  if (!a) {
    a = { c: n.caminho, props: [], tags: [], txt: "", carregada: false, quando: Date.now(), bytes: 0, linhas: 0, valida: true, motivos: [] };
    C.arquivos.push(a);
    C.mapa.set(a.c, a);
  }
  if (typeof n.texto === "string" && !n.fm) {
    Object.assign(a, { txt: n.texto, carregada: true, mtime: n.mtime, quando: Math.round(n.mtime || Date.now()), linhas: n.texto.trimEnd().split("\n").length, bytes: n.texto.length });
  } else {
    const corpo = n.corpo ?? a.txt ?? "";
    Object.assign(a, {
      fm: n.fm || {},
      props: propsDeFm(n.fm),
      txt: corpo,
      carregada: n.corpo !== undefined || a.carregada,
      mtime: n.mtime,
      quando: Math.round(n.mtime || Date.now()),
      titulo: tituloDe(a.c, n.fm, corpo),
      tipo: typeof n.fm?.tipo === "string" ? n.fm.tipo : "nota",
      valida: n.validacao ? n.validacao.ok !== false : a.valida !== false,
      motivos: n.validacao?.motivos || [],
      donoApp: n.donoApp ?? null,
      tags: [...new Set([...(Array.isArray(n.fm?.tags) ? n.fm.tags.map((t: unknown) => String(t).replace(/^#/, "").toLowerCase()) : []), ...tagsDoCorpo(corpo)])],
      linhas: corpo.trimEnd().split("\n").length,
      bytes: corpo.length,
    });
  }
  return a;
}
const lendo = new Map<string, Promise<Arquivo | null>>();
/** Lê o corpo de uma nota (uma vez; `forcar` lê de novo). Resolve com a entrada do cache, ou null se não existe. */
export function carregarNota(c: string, { forcar = false } = {}): Promise<Arquivo | null> {
  const a = arquivo(c);
  if (a?.carregada && !forcar) return Promise.resolve(a);
  const ja = lendo.get(c);
  if (ja) return ja;
  const p = ponte
    .get(`/api/nota?c=${enc(c)}`)
    .then(
      (n) => {
        const r = aplicarNota(n);
        avisar();
        return r;
      },
      (err) => {
        if (err?.status === 404) {
          tirar(c);
          avisar();
          return null;
        }
        throw err;
      },
    )
    .finally(() => lendo.delete(c));
  lendo.set(c, p);
  return p;
}
const falharam = new Set<string>();
/** Garante o corpo de várias notas (as incorporadas, os cartões do fundo). */
export function garantir(cs: string[]) {
  const faltam = [...new Set(cs)].filter((c) => {
    const a = arquivo(c);
    return a && !a.carregada && !lendo.has(c) && !falharam.has(c);
  });
  for (const c of faltam) carregarNota(c).catch(() => falharam.add(c));
}
function tirar(c: string) {
  const k = C.arquivos.findIndex((a) => a.c === c);
  if (k < 0) return false;
  C.arquivos.splice(k, 1);
  C.mapa.delete(c);
  return true;
}

/** O texto do arquivo inteiro (frontmatter em YAML + corpo), para o modo Edição. */
export const lerFonte = (c: string) => ponte.get<{ texto: string; mtime?: number }>(`/api/nota/fonte?c=${enc(c)}`);
/** Grava o texto editado. A ponte lê o frontmatter e valida; devolve a nota gravada (já no cache). */
export async function gravarFonte(c: string, texto: string, { mtime, mesmoAssim }: { mtime?: number; mesmoAssim?: boolean } = {}) {
  const n = await ponte.put(`/api/nota/fonte?c=${enc(c)}`, { texto, ...(mtime !== undefined ? { mtime } : {}), ...(mesmoAssim ? { mesmoAssim: true } : {}) });
  aplicarNota(n);
  limparDerivados();
  avisar();
  return n;
}

/** Escrita otimista: `fazer()` muda o cache, a ponte é chamada; se ela recusar, `desfazer()` e o aviso. */
export function otimista<T>(fazer: () => void, desfazer: () => void, chamar: () => Promise<T>, erro: string): Promise<T | null> {
  fazer();
  avisar();
  return Promise.resolve()
    .then(chamar)
    .catch((err) => {
      try {
        desfazer();
      } catch (e) {
        console.error("[memória] desfazer", e);
      }
      avisar();
      C.aoErro(`${erro}: ${err?.message || "a ponte recusou."}`);
      return null;
    });
}
export const copiaDaNota = (a: Arquivo) => ({ props: JSON.parse(JSON.stringify(a.props || [])) as Prop[], txt: a.txt, quando: a.quando });
type Copia = ReturnType<typeof copiaDaNota>;

interface Fila {
  proxima: null | { opcoes: OpcoesDeGravar; esperam: Array<(v: Valor) => void> };
  sse: number[];
  nossos: number[];
}
interface OpcoesDeGravar {
  erro?: string;
  mesmoAssim?: boolean;
}
const GRAVANDO = new WeakMap<Arquivo, Fila>();
const gravando = (c: string) => {
  const a = arquivo(c);
  return !!a && GRAVANDO.has(a);
};
/**
 * Grava as propriedades e o corpo de uma nota já carregada (`PUT /api/nota`). `antes` é a cópia de antes da mudança;
 * a mudança já foi feita no cache por quem chama. Se a ponte recusar, a nota volta ao que era.
 */
export function gravarNota(a: Arquivo, antes: Copia, opcoes: OpcoesDeGravar = {}): Promise<Valor> {
  const g = GRAVANDO.get(a);
  if (g) {
    avisar();
    const p = g.proxima || (g.proxima = { opcoes: {}, esperam: [] });
    p.opcoes = { ...p.opcoes, ...opcoes, mesmoAssim: !!(p.opcoes.mesmoAssim || opcoes.mesmoAssim) };
    return new Promise((ok) => p.esperam.push(ok));
  }
  return gravarAgora(a, antes, opcoes, { sse: [], nossos: [] });
}
function gravarAgora(a: Arquivo, antes: Copia, { erro = "A mudança não foi gravada", mesmoAssim = false }: OpcoesDeGravar, vistos: { sse: number[]; nossos: number[] }): Promise<Valor> {
  const g: Fila = { proxima: null, ...vistos };
  GRAVANDO.set(a, g);
  let enviado: Copia | null = null;
  return otimista(
    () => {},
    () => Object.assign(a, antes),
    async () => {
      enviado = copiaDaNota(a);
      const n = await ponte.put(`/api/nota?c=${enc(a.c)}`, { fm: fmDeProps(a.props, a.fm || {}), corpo: a.txt ?? "", ...(a.mtime !== undefined ? { mtime: a.mtime } : {}), ...(mesmoAssim ? { mesmoAssim: true } : {}) });
      g.nossos.push(n.mtime);
      if (g.proxima) a.mtime = n.mtime;
      else {
        aplicarNota(n);
        C.ligacoes.delete(a.c);
      }
      avisar();
      return n;
    },
    erro,
  ).then((n) => {
    const prox = g.proxima;
    GRAVANDO.delete(a);
    if (prox && n) {
      void gravarAgora(a, enviado!, prox.opcoes, { sse: g.sse, nossos: g.nossos }).then((m) => prox.esperam.forEach((ok) => ok(m)));
      return n;
    }
    prox?.esperam.forEach((ok) => ok(null));
    if (g.sse.some((m) => !g.nossos.some((x) => Math.abs(x - m) < 1))) agendarLeitura(a.c);
    return n;
  });
}
/** Muda uma nota que talvez ainda não esteja carregada: lê, aplica `mudar(a)` e grava. */
export async function mudarNota(c: string, mudar: (a: Arquivo) => boolean | void, opcoes?: OpcoesDeGravar) {
  const a = await carregarNota(c);
  if (!a) {
    C.aoErro("Essa nota não existe mais.");
    return null;
  }
  const antes = copiaDaNota(a);
  if (mudar(a) === false) return null;
  return gravarNota(a, antes, opcoes);
}

// ------------------------------------------------------------------ criar, mover, renomear, pastas, excluir, restaurar
/** Nova nota: `{ pasta, nome }` (a ponte faz o nome do arquivo e as propriedades) ou `{ caminho, fm, corpo }`. */
export async function criarNota(pedido: Valor) {
  const n = await ponte.post("/api/nota", pedido);
  const a = aplicarNota(n)!;
  avisar();
  return a;
}
export async function criarPasta(pai: string, nome: string) {
  const r = await ponte.post("/api/pasta", { pai, nome });
  await carregarNota(r.claude, { forcar: true }).catch(() => {});
  avisar();
  return r;
}
/** Move (ou renomeia, com `nome`) uma nota ou pasta. Otimista; a ponte reescreve as ligações das outras notas. */
export function mover(de: string, para: string, { nome = null, aoDesfazer }: { nome?: string | null; aoDesfazer?: () => void } = {}) {
  const pares = C.arquivos.filter((a) => a.c === de || a.c.startsWith(de + "/")).map((a) => [a, a.c, para + a.c.slice(de.length)] as const);
  const favs = [...C.favoritos];
  return otimista(
    () => {
      for (const [a, , novo] of pares) a.c = novo;
      remapear();
      for (const f of favs)
        if (f === de || f.startsWith(de + "/")) {
          C.favoritos.delete(f);
          C.favoritos.add(para + f.slice(de.length));
        }
    },
    () => {
      for (const [a, velho] of pares) a.c = velho;
      remapear();
      C.favoritos = new Set(favs);
      aoDesfazer?.();
    },
    async () => {
      const r = nome !== null ? await ponte.post("/api/renomear", { c: de, nome }) : await ponte.post("/api/mover", { de, para });
      limparDerivados();
      for (const c of r.reescritas || []) {
        const x = arquivo(c);
        if (x) x.carregada = false;
      }
      if (r.nota) aplicarNota(r.nota);
      avisar();
      return r;
    },
    nome !== null ? "Não deu para renomear" : "Não deu para mover",
  );
}
/** Manda para a lixeira. Otimista: some na hora; se a ponte recusar, volta. */
export function excluir(c: string, { aoDesfazer }: { aoDesfazer?: () => void } = {}) {
  const tirados = C.arquivos.filter((a) => a.c === c || a.c.startsWith(c + "/"));
  const favs = [...C.favoritos];
  return otimista(
    () => {
      C.arquivos = C.arquivos.filter((a) => !tirados.includes(a));
      remapear();
      for (const f of favs) if (f === c || f.startsWith(c + "/")) C.favoritos.delete(f);
    },
    () => {
      for (const a of tirados) if (!arquivo(a.c)) C.arquivos.push(a);
      remapear();
      C.favoritos = new Set(favs);
      aoDesfazer?.();
    },
    async () => {
      const r = await ponte.post("/api/excluir", { c });
      if (r.item && !C.lixeira.some((x) => x.id === r.item.id)) C.lixeira.unshift(r.item);
      limparDerivados();
      avisar();
      return r;
    },
    "Não deu para excluir",
  );
}
export async function restaurar(id: string) {
  const r = await ponte.post("/api/restaurar", { id });
  C.lixeira = C.lixeira.filter((x) => x.id !== id);
  if (r.nota) {
    aplicarNota(r.nota);
    limparDerivados();
    avisar();
  } else await recarregarArvore();
  return r;
}
export async function lerLixeira() {
  try {
    C.lixeira = await ponte.get("/api/lixeira");
    avisar();
  } catch (err) {
    console.warn("[memória] lixeira", err);
  }
}
export function favoritar(c: string, sim: boolean) {
  return otimista(
    () => (sim ? C.favoritos.add(c) : C.favoritos.delete(c)),
    () => (sim ? C.favoritos.delete(c) : C.favoritos.add(c)),
    () => ponte.post("/api/favoritos", { c, favorito: sim }),
    sim ? "Não deu para pôr nos favoritos" : "Não deu para tirar dos favoritos",
  );
}

// ------------------------------------------------------------------ o índice: ligações, menções, busca, grafo
const pedindo = new Map<string, Promise<Valor>>();
const umaVez = <T>(chave: string, f: () => Promise<T>): Promise<T> => {
  const ja = pedindo.get(chave);
  if (ja) return ja;
  const p = f().finally(() => pedindo.delete(chave));
  pedindo.set(chave, p);
  return p;
};
export function carregarLigacoes(c: string): Promise<Ligacoes | null> {
  const ja = C.ligacoes.get(c);
  if (ja) return Promise.resolve(ja);
  return umaVez("lig:" + c, async () => {
    try {
      const r = await ponte.get(`/api/ligacoes?c=${enc(c)}`);
      C.ligacoes.set(c, r);
      avisar();
      return r;
    } catch (err: any) {
      if (err?.status === 404) {
        C.ligacoes.set(c, { caminho: c, saidas: [], entradas: [] });
        return null;
      }
      throw err;
    }
  });
}
/** Menções não ligadas: onde um apelido (`aliases`) da nota aparece sem `[[ ]]`, pela busca da ponte. */
export function carregarMencoes(c: string) {
  const ja = C.mencoes.get(c);
  if (ja) return Promise.resolve(ja);
  const a = arquivo(c);
  const nomes = ((a?.props?.find((p) => p.k === "aliases")?.v || []) as unknown[]).map(String).filter((s) => s.length > 2);
  if (!nomes.length) {
    C.mencoes.set(c, []);
    return Promise.resolve([]);
  }
  return umaVez("men:" + c, async () => {
    const lig = await carregarLigacoes(c).catch(() => null);
    const ja2 = new Set([c, ...(lig?.entradas || []).map((x) => x.c)]);
    const out: Array<{ c: string; linha: string; nome: string }> = [];
    for (const nome of nomes) {
      const r = await ponte.get(`/api/busca?q=${enc(nome)}&limite=20`).catch(() => null);
      for (const x of r?.resultados || []) {
        if (ja2.has(x.caminho) || !x.caminho.endsWith(".md") || out.some((m) => m.c === x.caminho)) continue;
        const linha = (x.linhas || []).find((l: string) => !l.includes("[["));
        if (linha) out.push({ c: x.caminho, linha, nome });
      }
    }
    C.mencoes.set(c, out);
    avisar();
    return out;
  });
}
export interface RegistroDeApp {
  app: string;
  nome: string;
  id: string;
  titulo: string;
  trecho: string;
  href: string;
}
/** Os registros dos apps de uma resposta de `GET /api/busca` (onda 5.2), com o link para a tela do app. */
export function registrosDosApps(r: Valor): RegistroDeApp[] {
  const lista = Array.isArray(r?.apps) ? r.apps : Array.isArray(r?.apps?.resultados) ? r.apps.resultados : [];
  return lista
    .filter((x: Valor) => x && typeof x.rota === "string" && /^apps\/[a-z0-9-]+\?/.test(x.rota))
    .map((x: Valor) => ({ app: String(x.app), nome: String(x.appNome || x.app), id: String(x.id ?? ""), titulo: String(x.titulo ?? ""), trecho: String(x.trecho ?? ""), href: "#/" + x.rota }));
}
export interface ResultadoDaBusca {
  notas: Array<{ c: string; linhas: string[] }>;
  total: number;
  apps: RegistroDeApp[];
}
/** A busca (FTS5 no índice, com `tag:` e `path:`): as notas e os registros dos apps plugin. */
export async function buscar(q: string, limite = 50): Promise<ResultadoDaBusca> {
  const r = await ponte.get(`/api/busca?q=${enc(q)}&limite=${limite}`);
  return { notas: (r.resultados || []).map((x: Valor) => ({ c: x.caminho, linhas: (x.linhas || []).slice(0, 3) })), total: r.total ?? (r.resultados || []).length, apps: registrosDosApps(r) };
}
export function carregarGrafo(estrutura = true) {
  const k = estrutura ? "1" : "0";
  const ja = C.grafo.get(k);
  if (ja) return Promise.resolve(ja);
  return umaVez("grafo:" + k, async () => {
    const r = await ponte.get(`/api/grafo?estrutura=${k}`);
    C.grafo.set(k, r);
    avisar();
    return r;
  });
}

// ------------------------------------------------------------------ o histórico (git log e git show do cofre)
function doGit(k: Valor): Commit {
  const voce = String(k.assunto || "").startsWith("você:");
  return {
    h: String(k.hash).slice(0, 7),
    hash: k.hash,
    quando: Date.parse(k.quando) || Date.now(),
    autor: k.execucao ? "c" : k.autor === "você" ? "v" : k.autor === "Claude" ? "c" : voce ? "v" : "l",
    nome: k.autor,
    via: k.execucao ? String(k.assunto).split(" · execução")[0]! : "",
    exec: k.execucao || undefined,
    msg: voce ? String(k.assunto).slice(5).trim() : String(k.assunto || ""),
    arqs: (k.arquivos || []).map((c: string) => ({ c })),
  };
}
export function carregarHistorico(c = ""): Promise<Commit[]> {
  const ja = C.historico.get(c);
  if (ja) return Promise.resolve(ja);
  return umaVez("hist:" + c, async () => {
    const r = await ponte.get(`/api/historico?limite=200${c ? `&c=${enc(c)}` : ""}`);
    C.historico.set(c, (r as Valor[]).map(doGit));
    avisar();
    return C.historico.get(c)!;
  });
}
/** O diff de um commit, por arquivo: `[{ c, d: [' contexto', '+entrou', '-saiu'], mais, menos }]`. */
export function lerDiff(diff: string, max = 160): ArqDoDiff[] {
  const out: ArqDoDiff[] = [];
  let atual: ArqDoDiff | null = null;
  for (const l of String(diff || "").split("\n")) {
    const m = /^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/.exec(l);
    if (m) {
      atual = { c: m[2]!, d: [], mais: 0, menos: 0 };
      out.push(atual);
      continue;
    }
    if (!atual || /^(index |--- |\+\+\+ |new file|deleted file|similarity|rename |old mode|new mode|Binary)/.test(l)) continue;
    if (l.startsWith("@@")) {
      if (atual.d.length) atual.d.push(" …");
      continue;
    }
    if (l[0] === "+") atual.mais++;
    else if (l[0] === "-") atual.menos++;
    if ((l[0] === "+" || l[0] === "-" || l[0] === " ") && atual.d.length < max) atual.d.push(l);
  }
  return out;
}
export function carregarDiff(hash: string) {
  const ja = C.diffs.get(hash);
  if (ja) return Promise.resolve(ja);
  return umaVez("diff:" + hash, async () => {
    const r = await ponte.get(`/api/historico/${enc(hash)}`);
    C.diffs.set(hash, lerDiff(r.diff));
    avisar();
    return C.diffs.get(hash)!;
  });
}

// ------------------------------------------------------------------ caixa de entrada e triagem
export async function lerEntrada() {
  try {
    C.entrada = await ponte.get("/api/entrada");
    avisar();
  } catch (err) {
    console.warn("[memória] caixa de entrada", err);
  }
}
export async function lerPropostas() {
  try {
    C.propostas = await ponte.get("/api/triagem");
    avisar();
  } catch (err) {
    console.warn("[memória] triagem", err);
  }
}
/** Captura (POST /api/captura): a nota nasce em `entrada/` e aparece na hora em "Esperando destino". */
export async function criarCaptura(texto: string, origem = "outro") {
  const n = await ponte.post("/api/captura", { texto, origem });
  const a = aplicarNota(n);
  avisar();
  void lerEntrada();
  return a;
}
const idDaCaptura = (c: string) => nomeDe(c).replace(/\.md$/i, "");
/** Aplica um destino a uma captura (tipo A). Otimista: ela sai de "Esperando destino" na hora. */
export function triarCaptura(c: string, destino: string, alvo: string, rotulo: string) {
  const a = arquivo(c);
  const antes = a ? copiaDaNota(a) : null;
  const pos = (k: string, v: Valor, t: Prop["t"]) => {
    const p = a!.props.find((x) => x.k === k);
    if (p) p.v = v;
    else a!.props.push({ k, t, v });
  };
  return otimista(
    () => {
      if (a) {
        pos("triada", true, "caixa");
        pos("destino", rotulo || destino, "texto");
        a.foi = rotulo || destino;
      }
    },
    () => {
      if (a && antes) Object.assign(a, antes);
      if (a) delete a.foi;
    },
    async () => {
      const r = await ponte.post(`/api/entrada/${enc(idDaCaptura(c))}/destino`, { destino, alvo: alvo || null });
      if (r?.captura) aplicarNota(r.captura);
      for (const x of [r?.criada, r?.alvo]) if (x) await carregarNota(x, { forcar: true }).catch(() => {});
      void lerEntrada();
      return r;
    },
    "A captura não foi triada",
  );
}
/** Resolve uma proposta da triagem: `aceitar` (com o ajuste em `dados`), `recusar` ou `editar`. */
export function resolverProposta(id: string, acao: "aceitar" | "recusar" | "editar", dados?: Valor) {
  const p = C.propostas.find((x) => x.id === id);
  const antes = p ? { ...p } : null;
  return otimista(
    () => {
      if (p && acao !== "editar") {
        p.estado = acao === "aceitar" ? "aceita" : "recusada";
        p.resolvida = Date.now();
      }
    },
    () => {
      if (p && antes) Object.assign(p, antes);
    },
    async () => {
      const r = await ponte.post(`/api/triagem/${enc(id)}`, { acao, ...(dados ? { dados } : {}) });
      if (p && r) Object.assign(p, r);
      const res = r?.resultado || {};
      for (const c of [res.em, res.criada, res.fica, res.captura]) if (typeof c === "string") await carregarNota(c, { forcar: true }).catch(() => {});
      if (res.sai) tirar(res.sai);
      limparDerivados();
      avisar();
      return r;
    },
    acao === "recusar" ? "Não deu para dispensar" : "A proposta não foi aplicada",
  );
}

// ------------------------------------------------------------------ artefatos
const doItem = (x: Valor): Artefato => ({
  ...x,
  historico: x.historico || [],
  livre: x.livre || "",
  fontes: x.fontes || [],
  publicos: x.publicos || [],
  versoes: x.versoes?.length ? x.versoes : [{ n: 1, quando: Date.now(), autor: "c", nota: "primeira versão" }],
});
export const artefato = (id: string) => C.artefatos.find((a) => a.id === id);
export const artefatoDaNota = (c: string | undefined) => (c ? C.artefatos.find((a) => a.nota === c) : undefined);
export const ultima = (a: Artefato) => a.versoes[a.versoes.length - 1]!;
/** O endereço de uma versão na origem isolada. */
export function urlDaVersao(a: Artefato, { versao = null as number | null, tema = "escuro" } = {}) {
  if (!C.origemArt) return null;
  return `${C.origemArt}/v/${enc(a.id)}/${versao || ultima(a).n}?tema=${enc(tema)}`;
}
const detalhando = new Map<string, Promise<unknown>>();
/** O corpo de verdade da nota companheira (para a página do artefato). */
export function carregarDetalhe(a: Artefato) {
  if (typeof a.corpo === "string" || detalhando.has(a.id)) return;
  detalhando.set(
    a.id,
    ponte
      .get(`/api/artefatos/${enc(a.id)}`)
      .then((d) => {
        const x = artefato(d.id);
        if (x) Object.assign(x, { corpo: d.corpo ?? "", de: d.de, publicos: d.publicos || x.publicos });
        avisar();
      })
      .catch(() => {})
      .finally(() => detalhando.delete(a.id)),
  );
}
async function acaoDoArtefato(a: Artefato, caminho: string, corpo: Valor, desfazer: () => void, msg: string) {
  try {
    return await ponte.post(`/api/artefatos/${enc(a.id)}/${caminho}`, corpo);
  } catch (e: any) {
    desfazer();
    avisar();
    C.aoErro(`${msg}: ${e?.message || "a ponte recusou."}`);
    return null;
  }
}
export function fixarArtefato(a: Artefato) {
  a.fixado = !a.fixado;
  avisar();
  void acaoDoArtefato(a, "fixar", { fixado: a.fixado }, () => (a.fixado = !a.fixado), "Não deu para fixar o artefato");
}
export function alternarModo(a: Artefato) {
  const antes = { modo: a.modo, retratoEm: a.retratoEm };
  const vivo = a.modo !== "vivo";
  Object.assign(a, { modo: vivo ? "vivo" : "retrato", retratoEm: vivo ? null : Date.now() });
  avisar();
  void acaoDoArtefato(a, "modo", { vivo }, () => Object.assign(a, antes), vivo ? "Não deu para atualizar o artefato" : "Não deu para congelar o artefato");
  return vivo;
}
/** Exportar (tipo A): `{ nome, html }` para baixar. `revisado`: o retrato que a ponte gravou ao publicar. */
export const exportarArtefato = (a: Artefato, { revisado = false } = {}) => ponte.post<{ nome: string; html: string }>(`/api/artefatos/${enc(a.id)}/exportar`, { revisado });
export async function despublicar(a: Artefato) {
  await ponte.post(`/api/artefatos/${enc(a.id)}/despublicar`, {});
}

// ------------------------------------------------------------------ o que chega da ponte (estado e SSE)
const fila = new Set<string>();
let filaT: ReturnType<typeof setTimeout> | undefined;
function agendarLeitura(c: string) {
  fila.add(c);
  clearTimeout(filaT);
  filaT = setTimeout(async () => {
    const cs = [...fila];
    fila.clear();
    let entrada = false;
    await Promise.allSettled(
      cs.map(async (x) => {
        if (x.startsWith("entrada/")) entrada = true;
        if (gravando(x)) return;
        await carregarNota(x, { forcar: true }).catch((err) => console.warn("[memória] ler", x, err));
      }),
    );
    limparDerivados();
    if (entrada) void lerEntrada();
    avisar();
  }, 120);
}
const ehDoCofre = (c: unknown): c is string => typeof c === "string" && /\.(md|csv)$/i.test(c) && !c.split("/").some((s) => s.startsWith(".") || s === "node_modules");

function ligarFatia(fatia: Valor) {
  C.ligado = true;
  trocarArvore(fatia);
  void lerLixeira();
  void lerEntrada();
  void lerPropostas();
  avisar();
}
let esperando: ReturnType<typeof setTimeout> | undefined;
/** O cofre acabou de ser instalado e o índice ainda está sendo feito: lê de novo até duas leituras darem o mesmo total. */
function esperarIndice(tentativa = 0, ultimo = -1) {
  clearTimeout(esperando);
  if (tentativa > 12) return;
  esperando = setTimeout(
    async () => {
      let f: Valor = null;
      try {
        f = await ponte.get("/api/arvore");
      } catch {
        /* a ponte ainda subindo */
      }
      const n = f?.total || 0;
      if (n > 0 && n === ultimo) {
        if (!C.ligado) ligarFatia(f);
        else {
          trocarArvore(f);
          limparDerivados();
          avisar();
        }
        return;
      }
      esperarIndice(tentativa + 1, n);
    },
    Math.min(8000, 600 * 2 ** Math.min(tentativa, 4)),
  );
}

function aplicarEstado(estado: Valor) {
  const f = estado?.notas;
  if (!f || !Array.isArray(f.arquivos) || !f.total) esperarIndice();
  else ligarFatia(f);
  if (Array.isArray(estado?.favoritos)) C.favoritos = new Set(estado.favoritos);
  const art = estado?.artefatos;
  if (art) {
    C.origemArt = art.origem || C.origemArt;
    C.artefatos = (art.itens || []).map(doItem);
  }
  avisar();
}

function aoMudar(m: Valor) {
  const { recurso, op, id, dado } = m || {};
  switch (recurso) {
    case "notas":
      if (op === "recarregar") {
        if (C.ligado) void recarregarArvore();
        esperarIndice();
      }
      return;
    case "nota": {
      if (op === "recarregar") return void esperarIndice();
      if (!C.ligado || !ehDoCofre(id)) return;
      falharam.delete(id);
      if (op === "removeu") {
        if (tirar(id)) {
          limparDerivados();
          avisar();
        }
        if (id.startsWith("entrada/")) void lerEntrada();
        return;
      }
      const a = arquivo(id);
      const g = a && GRAVANDO.get(a);
      if (g) {
        g.sse.push(dado?.mtime !== undefined ? dado.mtime : NaN);
        if (dado?.deFora) a!.mudouFora = Date.now();
        return;
      }
      if (a && dado?.mtime !== undefined && a.mtime !== undefined && Math.abs(a.mtime - dado.mtime) < 1) return;
      if (a && dado?.deFora) a.mudouFora = Date.now();
      if (!a) {
        // uma nota nova (criada fora): entra na árvore já, e o corpo chega em seguida
        C.arquivos.push({ c: id, props: [], tags: [], txt: "", carregada: false, quando: Date.now(), bytes: 0, linhas: 0, valida: true, motivos: [] });
        C.mapa.set(id, C.arquivos[C.arquivos.length - 1]!);
        avisar();
      }
      agendarLeitura(id);
      return;
    }
    case "favoritos":
      if (Array.isArray(dado)) {
        C.favoritos = new Set(dado);
        avisar();
      }
      return;
    case "lixeira":
      if (C.ligado) void lerLixeira();
      return;
    case "propostas":
      if (!C.ligado) return;
      if (dado?.id) {
        const k = C.propostas.findIndex((p) => p.id === dado.id);
        if (k >= 0) C.propostas[k] = dado;
        else C.propostas.unshift(dado);
      } else if (id) void lerPropostas();
      if (dado?.tipo === "destino") void lerEntrada();
      avisar();
      return;
    case "historico": {
      if (!C.ligado || !dado?.hash) return;
      const k = doGit(dado);
      for (const [c, lista] of C.historico)
        if (!c || k.arqs.some((x) => x.c === c || x.c.startsWith(c + "/"))) if (!lista.some((x) => x.hash === k.hash)) lista.unshift({ ...k, novo: true });
      avisar();
      if (k.autor === "c") C.aoClaude?.();
      return;
    }
    case "artefatos": {
      const k = C.artefatos.findIndex((a) => a.id === id);
      if (op === "removeu") {
        if (k >= 0) C.artefatos.splice(k, 1);
      } else if (dado) {
        if (k >= 0) {
          const corpo = C.artefatos[k]!.corpo;
          C.artefatos[k] = doItem(dado);
          // a nota companheira pode ter mudado: o corpo é lido de novo quando a página pedir
          if (dado.corpo === undefined && corpo !== undefined && ultima(C.artefatos[k]!).n === ultima(doItem(dado)).n) C.artefatos[k]!.corpo = undefined;
        } else C.artefatos.push(doItem(dado));
      }
      avisar();
      return;
    }
    case "execucoes":
      // uma pergunta à memória, uma triagem ou um artefato andou: as telas vivas olham de novo
      avisar();
      return;
  }
}

let ligadoAoSse = false;
let ultimoEstado: unknown = null;
/** Liga o cofre à ponte (uma vez): o estado da loja e o SSE. */
export function ligarCofre() {
  if (ligadoAoSse || !ponte.ligada) return;
  ligadoAoSse = true;
  ponte.em("muda", aoMudar);
  const doEstado = () => {
    if (loja.estado && loja.estado !== ultimoEstado) {
      ultimoEstado = loja.estado;
      aplicarEstado(loja.estado);
    }
  };
  loja.em("muda", doEstado);
  void loja.hidratada().then(doEstado);
}

/** Conteúdo de uma nota (o corpo, ou vazio se ainda não chegou). */
export const conteudo = (a: Arquivo | undefined) => a?.txt ?? "";
/** Para onde a nota aponta (as ligações resolvidas pela ponte; sem elas, as do corpo). */
export function saidas(a: Arquivo): string[] {
  const l = C.ligacoes.get(a.c);
  if (l) return [...new Set(l.saidas.map((s) => s.para || s.alvo))].filter((c) => c !== a.c);
  const out = new Set<string>();
  for (const m of conteudo(a).matchAll(/!?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) out.add(m[1]!.trim());
  for (const p of a.props || []) if (p.t === "link" && !p.href && p.v) out.add(p.v);
  out.delete(a.c);
  return [...out];
}
export const entradas = (c: string) => (C.ligacoes.get(c)?.entradas || []).map((x) => ({ c: x.c, linhas: x.linhas || [] }));
export const tagsDe = (a: Arquivo) => a.tags || [];
export const notaDoDia = () => `diario/${loja.hoje()}.md`;
export const RE_DIA = /^diario\/\d{4}-\d{2}-\d{2}\.md$/;
