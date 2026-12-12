// O estado da tela da Memória (abas, painéis, filtros): fica no módulo e sobrevive à troca de rota, como no cofre.
import { loja } from "../../loja.ts";
import { ir } from "../../rotas.ts";
import { arquivo, C, ehLivre } from "./cofre.ts";

const lerGuardado = <T>(chave: string, reserva: T): T => {
  try {
    const v = localStorage.getItem(chave);
    return v ? (JSON.parse(v) as T) : reserva;
  } catch {
    return reserva;
  }
};

export const E = {
  iniciado: false,
  /** O último caminho tratado (as abas mudam uma vez por rota). */
  ultimo: null as string | null,
  abas: [] as string[],
  ativa: -1,
  /** A próxima rota abre em aba nova (Ctrl+clique, troca rápida com Ctrl). */
  nova: false,
  /** A próxima nota abre em edição (acabou de ser criada). */
  editar: false,
  painel: "arquivos" as "arquivos" | "busca" | "tags" | "favoritos",
  q: "",
  pastas: new Set<string>(),
  ordem: "nome" as "nome" | "recente",
  esq: true,
  dir: null as boolean | null,
  fechadas: new Set<string>(["mencoes"]),
  propsFechadas: false,
  quemHist: "" as "" | "c" | "v",
  base: {} as Record<string, { ord: string | null; dir: number; f: string; fora: Set<string> | null }>,
  gavFechadas: new Set<string>(lerGuardado<string[]>("lifeos-mem-gavetas", [])),
  grafo: { q: "", fora: new Set<string>(), foraEst: new Set<string>(), tag: "", estrutura: true, orfas: true, tamanho: 1, aberto: null as boolean | null, cor: "pasta" as "pasta" | "estagio" },
  vistos: [] as string[],
  entradaVer: "pend" as "pend" | "triadas",
  perg: { q: null as string | null, rascunho: "" },
  art: { f: "tudo", tipo: "", ver: {} as Record<string, number>, cheia: false },
  rolagem: 0,
};

export const guardarGavetas = () => {
  try {
    localStorage.setItem("lifeos-mem-gavetas", JSON.stringify([...E.gavFechadas]));
  } catch {
    /* só nesta visita */
  }
};

/** Abre um caminho da Memória (`''` é o fundo do cofre). */
export const irMem = (c = "") => ir("memoria" + (c ? "/" + c : ""));

/** As pastas de Notas (onde dá para criar e mover), com as subpastas. */
export function pastasLivres(): string[] {
  const s = new Set<string>();
  for (const [p, g] of C.gavetaDaPasta) if (g === "notas") s.add(p);
  for (const a of C.arquivos) {
    if (!a.c.includes("/") || !ehLivre(a.c)) continue;
    const p2 = a.c.split("/").slice(0, -1);
    p2.forEach((_, k) => s.add(p2.slice(0, k + 1).join("/")));
  }
  return [...s].sort();
}

/** Quem é o dono de uma nota de registro (você muda por lá): a tela nativa ou o app. */
const PREP: Record<string, string> = { Agenda: "na", Diário: "no", "E-mail": "no", Entregas: "em" };
export const prepDe = (nome: string) => PREP[nome] || "em";
export const daDe = (nome: string) => (PREP[nome] === "na" ? "da" : PREP[nome] === "no" ? "do" : "de");
export function donoDe(c: string): null | { nome: string; rota: string; abrir: string } {
  const a = arquivo(c);
  if (!a || !c.includes("/") || c.endsWith("CLAUDE.md")) return null;
  const pasta = c.split("/")[0]!;
  const ap = ({ hoje: ["Agenda", "agenda/tarefas"], agenda: ["Agenda", "agenda/semana"], email: ["E-mail", "email"], diario: ["Diário", "diario"], habitos: ["Agenda", "agenda/habitos"], entregas: ["Entregas", "entregas"] } as Record<string, [string, string]>)[pasta];
  if (!ap) return a.donoApp ? { nome: a.donoApp, rota: "apps/" + a.donoApp, abrir: `Abrir em ${a.donoApp}` } : null;
  const dia = /^diario\/(\d{4}-\d{2}-\d{2})\.md$/.exec(c)?.[1];
  const exec = a.props?.find((p) => p.k === "execucao")?.v;
  const rota = pasta === "diario" ? (dia ? (dia === loja.hoje() ? "diario" : "diario/" + dia) : "diario") : pasta === "entregas" ? (exec ? "entregas/" + String(exec).replace(/^#/, "") : "entregas") : ap[1];
  return { nome: ap[0], rota, abrir: `Abrir ${prepDe(ap[0])} ${ap[0]}` };
}
