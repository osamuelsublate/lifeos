// Os dados do Diário na casca nova: o porte de clientes/diario.js da casca antiga + dados/diario.js, com a ponte.
//
// - Lê: a fatia `diario` de `GET /api/estado` (os últimos 60 dias, leves), o histórico inteiro sob demanda
//   (`GET /api/diario?de=`) e o dia inteiro sob demanda (`GET /api/diario/:data`: a Reflexão, as Anotações e o resumo
//   do Claude).
// - Escreve (tipo A): `PUT /api/diario/:data` com `{ texto }` ou `{ humor }`. A ponte troca só a Reflexão e o humor da
//   nota `diario/AAAA-MM-DD.md`; o resumo do Claude, O dia e as Anotações ficam como estão. O Claude nunca chama esta rota.
// - Fica fresco: o SSE `muda` do recurso `diario` e o do recurso `nota` com `deFora` (o arquivo mudou fora do app).
// - O estado fica no módulo: sobrevive à troca de rota (como na casca de hoje).
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";

export interface DiaLeve {
  data: string;
  caminho?: string;
  existe?: boolean;
  humor: number | null;
  pergunta?: string;
  respondido?: boolean;
  titulo?: string | null;
  resumo?: string;
  trecho?: string;
  palavras?: number;
  exec?: string | null;
}
export interface DiaCompleto extends DiaLeve {
  texto: string;
  anotacoes?: string;
}

export const PERGUNTA = "Me conta: como tem sido o seu dia até agora?";
export const NOMES: Record<number, string> = { 1: "Difícil", 2: "Cansado", 3: "Neutro", 4: "Bom", 5: "Ótimo" };
const SEM_LONGO = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const dt = (iso: string) => new Date(iso + "T12:00:00Z");
export const dataLonga = (iso: string) => {
  const d = dt(iso);
  return `${SEM_LONGO[d.getUTCDay()]}, ${d.getUTCDate()} de ${MES[d.getUTCMonth()]}`;
};
export const dataCurta = (iso: string) => {
  const d = dt(iso);
  return `${d.getUTCDate()} ${MES[d.getUTCMonth()]!.slice(0, 3)}`;
};
export const diaSem = (iso: string) => SEM[dt(iso).getUTCDay()]!;
export const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RE_NOTA = /^diario\/(\d{4}-\d{2}-\d{2})\.md$/;
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ------------------------------------------------------------------ o estado
const DIAS = new Map<string, DiaLeve>();
const COMPLETOS = new Map<string, DiaCompleto>();
/** O que está na folha e a ponte ainda não confirmou: o SSE não passa por cima do que a pessoa digita. */
let pendente: string | null = null;
let HOJE = "";
let versao = 0;
const ouvintes = new Set<() => void>();
const avisar = () => {
  versao++;
  ouvintes.forEach((f) => f());
};
export const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};
export const versaoAtual = () => versao;
export const hoje = () => HOJE;

function aplicarDia(d: any) {
  if (!d?.data) return;
  if (d.existe === false) DIAS.delete(d.data);
  else {
    const { texto: _t, perguntas: _p, qa: _q, anotacoes: _a, corpo: _c, fm: _f, ...leve } = d;
    DIAS.set(d.data, leve);
  }
  if (typeof d.texto === "string") COMPLETOS.set(d.data, d);
  else if (COMPLETOS.get(d.data)?.trecho !== d.trecho) COMPLETOS.delete(d.data); // mudou: o texto inteiro vem de novo
}

/** Os dias com texto, sem hoje, do mais novo para o mais antigo (a lista do histórico). */
export function entradas(): Array<DiaLeve & { titulo: string }> {
  return [...DIAS.values()]
    .filter((d) => d.respondido && d.data < HOJE && (d.trecho || d.palavras))
    .sort((a, b) => b.data.localeCompare(a.data))
    .map((d) => ({ ...d, titulo: d.titulo && d.titulo !== "Hoje" ? d.titulo : maiuscula(dataLonga(d.data)) }));
}
export const diaLeve = (data: string) => DIAS.get(data) ?? null;
export const diaCompleto = (data: string) => COMPLETOS.get(data) ?? null;
export const humorDe = (data: string) => DIAS.get(data)?.humor ?? null;
/** O texto de hoje: o que está na folha (ainda não gravado) ou o da nota. */
export const textoDeHoje = () => pendente ?? COMPLETOS.get(HOJE)?.texto ?? "";

// ------------------------------------------------------------------ a carga
let iniciado: Promise<void> | null = null;
/** Lê a fatia do estado e o texto inteiro de hoje, e liga o SSE. Uma vez por visita. */
export function iniciar(): Promise<void> {
  if (iniciado) return iniciado;
  iniciado = (async () => {
    await loja.hidratada();
    HOJE = loja.hoje();
    for (const d of Array.isArray(loja.estado?.diario) ? loja.estado.diario : []) aplicarDia(d);
    ponte.em("muda", (m) => {
      if (m?.recurso === "diario") {
        if (m.op === "recarregar") void carregarHistorico(true).then(avisar, () => {});
        else if (m.op === "removeu") {
          DIAS.delete(String(m.id));
          COMPLETOS.delete(String(m.id));
        } else if (m.dado) aplicarDia({ ...m.dado, data: m.dado.data || String(m.id) });
        avisar();
        return;
      }
      const x = m?.recurso === "nota" && typeof m.id === "string" && m.dado?.deFora ? RE_NOTA.exec(m.id) : null;
      if (x) {
        COMPLETOS.delete(x[1]!);
        void carregarDia(x[1]!, true).then(avisar, () => {});
      }
    });
    addEventListener("pagehide", gravarAoSair);
    avisar();
    await carregarDia(HOJE).catch(() => null);
    avisar();
  })();
  return iniciado;
}

let historico: Promise<void> | null = null;
/** O histórico inteiro (a fatia do estado traz só os últimos 60 dias). */
export function carregarHistorico(deNovo = false): Promise<void> {
  if (historico && !deNovo) return historico;
  historico = ponte.get<any[]>(`/api/diario?de=1900-01-01&ate=${HOJE}`).then(
    (lista) => {
      for (const d of lista || []) {
        const v = DIAS.get(d.data);
        if (!v || v.trecho !== d.trecho || v.humor !== d.humor) aplicarDia(d);
      }
      avisar();
    },
    (e) => {
      historico = null;
      throw e;
    },
  );
  return historico;
}

const EM_CURSO = new Map<string, Promise<DiaCompleto | null>>();
/** O dia inteiro (texto, anotações e resumo). Resolve com o dia (`existe: false` quando não há arquivo). */
export function carregarDia(data: string, deNovo = false): Promise<DiaCompleto | null> {
  if (!deNovo && COMPLETOS.has(data)) return Promise.resolve(COMPLETOS.get(data)!);
  if (!deNovo && EM_CURSO.has(data)) return EM_CURSO.get(data)!;
  const p = ponte
    .get<DiaCompleto>(`/api/diario/${encodeURIComponent(data)}`)
    .then((d) => {
      aplicarDia(d);
      if (d.existe === false) COMPLETOS.set(data, d);
      avisar();
      return d;
    })
    .finally(() => EM_CURSO.delete(data));
  EM_CURSO.set(data, p);
  return p;
}

/** As datas cujo texto inteiro tem a palavra, pela busca do índice do cofre na pasta `diario/`. Sem IA. */
export async function buscar(q: string): Promise<Set<string> | null> {
  if (!q.trim()) return null;
  const r = await ponte.get<{ resultados?: Array<{ caminho?: string; trecho?: string; linhas?: string[] }> }>(`/api/busca?q=${encodeURIComponent(q)}&pasta=diario&limite=500`);
  const datas = new Set<string>();
  for (const x of r?.resultados || []) {
    const m = RE_NOTA.exec(x.caminho || "");
    if (m && (/<mark>/.test(x.trecho || "") || (x.linhas || []).some((l) => /<mark>/.test(l)))) datas.add(m[1]!);
  }
  return datas;
}

// ------------------------------------------------------------------ a escrita (tipo A)
let fila: Promise<unknown> = Promise.resolve();
const emFila = <T,>(f: () => Promise<T>): Promise<T> => {
  const p = fila.then(f, f);
  fila = p.catch(() => {});
  return p;
};

/** A folha mudou (a cada tecla): guarda na página; a gravação vem depois, em `gravarHoje`. */
export function escrevendo(texto: string) {
  pendente = texto;
}

/** Grava o texto de hoje na Reflexão da nota do dia. Se a ponte recusar, o texto continua na folha e a promessa falha. */
export function gravarHoje(texto: string): Promise<boolean> {
  pendente = texto;
  const data = HOJE;
  return emFila(async () => {
    const d = await ponte.put(`/api/diario/${data}`, { texto });
    if (pendente === texto) pendente = null;
    aplicarDia(d);
    avisar();
    return true;
  });
}

/** Ao fechar ou recarregar a aba com texto ainda não gravado: o pedido sai mesmo com a página indo embora. */
function gravarAoSair() {
  if (pendente === null || !HOJE) return;
  const token = document.querySelector<HTMLMetaElement>('meta[name="lifeos-token"]')?.content || "";
  try {
    void fetch(`/api/diario/${HOJE}`, { method: "PUT", keepalive: true, headers: { "X-LifeOS-Token": token, "Content-Type": "application/json" }, body: JSON.stringify({ texto: pendente }) }).catch(() => {});
  } catch {
    /* a página já foi */
  }
}

/** Marca o humor de um dia (1 a 5). Otimista: muda na hora e desfaz se a ponte recusar (a promessa falha). */
export function marcarHumor(data: string, n: number): Promise<boolean> {
  const antes = DIAS.get(data);
  const humorAntes = antes?.humor ?? null;
  const mudar = (h: number | null) => {
    const d = DIAS.get(data);
    if (d) DIAS.set(data, { ...d, humor: h });
    else if (h !== null) DIAS.set(data, { data, caminho: `diario/${data}.md`, existe: true, humor: h, respondido: false, titulo: null, trecho: "", palavras: 0 });
  };
  mudar(n);
  avisar();
  return emFila(async () => {
    try {
      aplicarDia(await ponte.put(`/api/diario/${data}`, { humor: n }));
      avisar();
      return true;
    } catch (e) {
      if (antes) DIAS.set(data, antes);
      else DIAS.delete(data);
      void humorAntes;
      avisar();
      throw e;
    }
  });
}

/** "Fechar o dia" (tipo B): pede a skill `/diario` agora, com a nota de hoje no contexto. */
export function fecharODia() {
  return loja.criar("/diario", { modelo: "opus", origem: "voce", tela: "Diário", contexto: [`diario/${HOJE}.md`] });
}

// ------------------------------------------------------------------ o texto da nota
/** O texto da Reflexão em blocos `{ p, r }`: uma linha só em negrito (`**…**`) é uma pergunta daquele dia. */
export function blocos(texto: string | undefined, pergunta?: string | null) {
  const out: Array<{ p: string | null; r: string[] }> = [];
  let cur: { p: string | null; r: string[] } | null = null;
  for (const l of String(texto || "").split("\n")) {
    const m = /^\*\*([^*].*?)\*\*\s*$/.exec(l.trim());
    if (m) {
      cur = { p: m[1]!, r: [] };
      out.push(cur);
      continue;
    }
    if (!cur) {
      cur = { p: pergunta || null, r: [] };
      out.push(cur);
    }
    cur.r.push(l);
  }
  return out.map((b) => ({ p: b.p, r: b.r.join("\n").trim() })).filter((b) => b.p || b.r);
}
const AVISOS = /^(\*(Nenhuma anotação neste dia|Nada ainda\.)|Ver \[\[diario\/padroes\.md\]\]\.?$)/;
/** As Anotações: uma por parágrafo, sem os avisos que o cofre de exemplo põe no lugar vazio. */
export const linhasDe = (t?: string) =>
  String(t || "")
    .split("\n")
    .map((l) => l.replace(/^\s*[-*]\s+/, "").trim())
    .filter((l) => l && !AVISOS.test(l));
export const semLinks = (t: string) => t.replace(/!?\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, c: string, r: string) => r || c.split("/").pop()!.replace(/\.md$/, ""));
/** O começo do texto, sem as perguntas em negrito. */
export const semPerguntas = (t?: string) =>
  String(t || "")
    .replace(/\*\*[^*\n]+\*\*\s*/g, "")
    .trim();
export const paragrafos = (t: string) =>
  String(t)
    .split(/\n{2,}/)
    .map((x) => x.trim())
    .filter(Boolean);
