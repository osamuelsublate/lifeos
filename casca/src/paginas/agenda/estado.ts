// O estado da tela da Agenda (sobrevive à troca de rota, como na página antiga) e as regras das listas de tarefas.
import { A, MESES, DIAS, cap, dataCurta, diaDaTarefa, emH, hoje, isoDe, lista, mudou, partes, rotData, sem, type Tarefa } from "./modelo.ts";

export const S = {
  lista: "hoje",
  agrupar: "data" as "data" | "lista" | "prioridade",
  verFeitas: false,
  lado: true,
  gaveta: false,
  fechados: new Set<string>(),
  rolLista: 0,
  cal: { base: null as number | null, foraCal: new Set<string>(), fora: new Set<string>(), habitos: false },
  hab: { sel: "h-meditar" as string | null },
  foco: { modo: "pomo" as "pomo" | "crono", tarefa: null as string | null, estado: "parado" as "parado" | "rodando" | "pausado", inicio: 0, acum: 0, alvo: 25 * 60 },
  mudou,
};

/** O calendário abre na última vista escolhida (mês, semana ou dia), mesmo depois de sair da Agenda ou recarregar. */
export function rotaDoCalendario() {
  let m = "mes";
  try {
    m = localStorage.getItem("lifeos-agenda-cal") || "mes";
  } catch {
    /* sem armazenamento */
  }
  return m === "semana" ? "agenda/semana" : m === "dia" ? "agenda/dia/" + isoDe(hoje()) : "agenda/calendario";
}

export const ve = (t: Tarefa) => !t.descartada;
export const feitaHoje = (t: Tarefa) => t.feita && (diaDaTarefa(t) === hoje() || (Date.parse(t.feita_em || "") || 0) > Date.now() - 20 * 36e5);
type Filtro = (t: Tarefa, d: number | null) => boolean;
export const INTELIGENTES: Array<[string, string, string, Filtro]> = [
  ["hoje", "Hoje", "calendar", (_t, d) => d !== null && d <= hoje()],
  ["amanha", "Amanhã", "sol", (_t, d) => d === hoje() + 1],
  ["semana", "Próximos 7 dias", "calgrid", (_t, d) => d !== null && d <= hoje() + 7],
  ["entrada", "Caixa de entrada", "inbox", (t) => !t.lista],
  ["todas", "Todas", "list", () => true],
];
export function filtroDe(id: string): Filtro {
  const i = INTELIGENTES.find((x) => x[0] === id);
  if (i) return i[3];
  if (id.startsWith("tag-")) {
    const tg = id.slice(4);
    return (t) => t.tags.includes(tg);
  }
  if (lista(id)) return (t) => t.lista === id;
  return () => true;
}
export function nomeDaLista(id: string): [string, string] {
  const i = INTELIGENTES.find((x) => x[0] === id);
  if (i) return [i[1], i[2]];
  if (id === "feitas") return ["Concluídas", "okc"];
  if (id.startsWith("tag-")) return ["#" + id.slice(4), "tag"];
  const d = lista(id);
  return d ? [d.nome, d.ic] : ["Todas", "list"];
}
export const rotaDaLista = (id: string) => (id === "hoje" ? "agenda/hoje" : id === "todas" ? "agenda/tarefas" : "agenda/lista/" + id);
export const abertasDa = (id: string) => {
  const f = filtroDe(id);
  return A.tarefas.filter((t) => ve(t) && !t.feita && f(t, diaDaTarefa(t)));
};
export const todasTags = () => {
  const n: Record<string, number> = {};
  for (const t of A.tarefas) if (ve(t) && !t.feita) for (const g of t.tags) n[g] = (n[g] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

const GRUPOS_DATA: Array<[string, string]> = [
  ["atrasadas", "Atrasadas"],
  ["hoje", "Hoje"],
  ["amanha", "Amanhã"],
  ["semana", "Próximos 7 dias"],
  ["depois", "Depois"],
  ["semdata", "Sem data"],
];
export function chaveData(t: Tarefa) {
  const d = diaDaTarefa(t);
  const H = hoje();
  return d === null ? "semdata" : d < H ? "atrasadas" : d === H ? "hoje" : d === H + 1 ? "amanha" : d <= H + 7 ? "semana" : "depois";
}
const numId = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? 0);
const ordemPadrao = (t: Tarefa) => t.ordem ?? (3 - (t.prioridade || 0)) * 1000 + (t.hora ? (emH(t.hora) ?? 0) * 10 : 900) + ((diaDaTarefa(t) ?? hoje() + 60) - hoje()) * 0.5 + numId(t.id) * 0.001;
export const ordenar = (l: Tarefa[]) => l.sort((a, b) => ordemPadrao(a) - ordemPadrao(b));

export type Grupo = [string, string, Tarefa[]];
export function grupos(id: string): Grupo[] {
  const H = hoje();
  if (id === "feitas") {
    const fs = A.tarefas.filter((t) => t.feita && !t.descartada);
    const ds = A.tarefas.filter((t) => t.descartada);
    return [
      ["feitas", "Concluídas", fs.sort((a, b) => (Date.parse(b.feita_em || "") || 0) - (Date.parse(a.feita_em || "") || 0))],
      ["descartadas", "Descartadas", ds],
    ];
  }
  const ab = abertasDa(id);
  const f = filtroDe(id);
  const fs = A.tarefas.filter((t) => ve(t) && t.feita && f(t, diaDaTarefa(t)) && (id !== "hoje" || feitaHoje(t)));
  let gs: Grupo[];
  if (S.agrupar === "lista") gs = [...A.listas.map((d): Grupo => ["dom:" + d.id, d.nome, ab.filter((t) => t.lista === d.id)]), ["dom:", "Caixa de entrada", ab.filter((t) => !t.lista)]];
  else if (S.agrupar === "prioridade") gs = [3, 2, 1, 0].map((p): Grupo => ["p:" + p, ["Sem prioridade", "Baixa", "Média", "Alta"][p]!, ab.filter((t) => (t.prioridade || 0) === p)]);
  else if (id === "semana")
    gs = [
      ["atrasadas", "Atrasadas", ab.filter((t) => (diaDaTarefa(t) ?? H) < H)],
      ...Array.from({ length: 8 }, (_, k) => H + k).map((d): Grupo => ["d:" + d, `${rotData(d)}${d <= H + 1 ? " · " + DIAS[sem(d)] + " " + partes(d).dia : ", " + dataCurta(d)}`, ab.filter((t) => diaDaTarefa(t) === d)]),
    ];
  else gs = GRUPOS_DATA.map(([k, n]): Grupo => [k, n, ab.filter((t) => chaveData(t) === k)]);
  gs = gs.filter((g) => g[2].length).map(([k, n, l]): Grupo => [k, n, ordenar(l)]);
  if (fs.length) gs.push(["feitas", "Concluídas", fs]);
  return gs;
}
export const tituloDoMes = (d: number) => `${cap(["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][partes(d).mes]!)} de ${partes(d).ano}`;
export { MESES };
