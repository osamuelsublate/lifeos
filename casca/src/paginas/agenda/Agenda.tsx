// A Agenda em React (fase 7, onda 7.4): tarefas, calendário, hábitos e foco numa tela só, na largura toda, com o
// trilho de ícones à esquerda. É o porte de paginas/agenda.js da casca antiga com os mesmos dados da ponte (modelo.ts),
// as mesmas rotas (docs/03-agenda.md §2.1) e o mesmo desenho (agenda.css, copiado do antigo).
import { useAvisos } from "@lifeos/ui";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import type { PropsDaArea } from "../../rotas.ts";
import "./agenda.css";
import { Calendario } from "./Calendario.tsx";
import { Ic } from "./comum.tsx";
import { Foco } from "./Foco.tsx";
import { Habitos } from "./Habitos.tsx";
import { A, aoErro, assinar, habito, habitoNoDia, hoje, isoDe, ligar, versaoAtual } from "./modelo.ts";
import { S, abertasDa, nomeDaLista, rotaDaLista, rotaDoCalendario } from "./estado.ts";
import { Tarefas } from "./Tarefas.tsx";

/** As rotas da Agenda que a página nova cobre (todas as de docs/03-agenda.md §2.1). */
const ROTAS = [/^agenda$/, /^agenda\/(calendario|semana|dia|hoje|tarefas|habitos|foco)$/, /^agenda\/dia\/[^/]+$/, /^agenda\/(lista|item|habito)\/[^/]+$/];
export const casaAgenda = (c: string) => ROTAS.some((r) => r.test(c));

export type Vista = "cal" | "tarefas" | "habitos" | "foco";
export interface Rota {
  vista: Vista;
  /** cal: mes | semana | dia */
  modo?: "mes" | "semana" | "dia";
  data?: string;
  lista?: string;
  item?: string;
  habito?: string;
}

export function lerRota(caminho: string): Rota | string {
  const [, sub = "", arg = ""] = caminho.split("/").map((x) => {
    try {
      return decodeURIComponent(x);
    } catch {
      return x;
    }
  });
  if (!sub) return rotaDoCalendario();
  if (sub === "calendario") return { vista: "cal", modo: "mes" };
  if (sub === "semana") return { vista: "cal", modo: "semana" };
  if (sub === "dia") return arg ? { vista: "cal", modo: "dia", data: arg } : "agenda/dia/" + isoDe(hoje());
  if (sub === "hoje") return { vista: "tarefas", lista: "hoje" };
  if (sub === "tarefas") return { vista: "tarefas", lista: "todas" };
  if (sub === "lista") return { vista: "tarefas", lista: arg };
  if (sub === "item") return /^h-/.test(arg) ? { vista: "habitos", habito: arg } : { vista: "tarefas", item: arg };
  if (sub === "habitos") return { vista: "habitos" };
  if (sub === "habito") return { vista: "habitos", habito: arg, item: arg };
  return { vista: "foco" };
}

function titulo(r: Rota): string[] {
  if (r.vista === "cal") return [r.modo === "mes" ? "Calendário" : r.modo === "semana" ? "Semana" : r.data ?? "Dia"];
  if (r.vista === "tarefas") {
    if (r.item) return [A.tarefas.find((t) => t.id === r.item)?.titulo ?? A.eventos.find((x) => x.id === r.item)?.titulo ?? r.item];
    return [nomeDaLista(r.lista ?? "hoje")[0]];
  }
  if (r.vista === "habitos") return r.item ? [habito(r.item)?.nome ?? r.item, "Hábitos"] : ["Hábitos"];
  return ["Foco"];
}

export const useAgenda = () => useSyncExternalStore(assinar, versaoAtual);

export function Agenda({ caminho, aoTitulo }: PropsDaArea) {
  useAgenda();
  const avisar = useAvisos();
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => ligar(), []);
  useEffect(() => aoErro((m) => avisar(m, { erro: true })), [avisar]);

  const r = lerRota(caminho);
  // uma rota que só redireciona (a aba Agenda abre o Calendário na última visão usada)
  useLayoutEffect(() => {
    if (typeof r === "string") location.replace("#/" + r);
  });
  const t = typeof r === "string" ? null : titulo(r);
  useEffect(() => {
    if (t) aoTitulo([...t, "Agenda", "LifeOS"].join(" · "));
  });

  if (typeof r === "string") return null;
  if (r.vista === "tarefas" && r.lista) S.lista = r.lista;
  const folha = !!r.item;
  const H = hoje();
  const hojeN = A.carregado ? abertasDa("hoje").length : 0;
  const habN = A.habitos.filter((h) => !h.semanal && habitoNoDia(h, H) && !h.hoje).length;
  const B: Array<[Vista, string, string, string, ReactNode]> = [
    ["cal", rotaDoCalendario(), "calgrid", "Calendário", 0],
    ["tarefas", rotaDaLista(S.lista), "calcheck", "Tarefas", hojeN],
    ["habitos", "agenda/habitos", "flame", "Hábitos", habN],
    ["foco", "agenda/foco", "target", "Foco", S.foco.estado === "rodando" ? "•" : 0],
  ];
  const ctx = { rota: r, raiz };
  return (
    <div className={["agd", `v-${r.vista}`, S.lado ? "" : "sem-lado", folha ? "com-item" : "", S.gaveta ? "gav" : ""].filter(Boolean).join(" ")} id="agd" ref={raiz}>
      <nav className="agd-trilho" id="agd-trilho" data-tour="agd.trilho" aria-label="Vistas da Agenda">
        {B.map(([v, rota, ic, n, k]) => (
          <a key={v} className={r.vista === v ? "on" : undefined} href={"#/" + rota} title={n} aria-label={n}>
            <Ic n={ic} />
            {k ? <em>{k}</em> : null}
            <span>{n}</span>
          </a>
        ))}
      </nav>
      {!A.carregado ? (
        <section className="agd-centro">
          <div className="agd-vazio">
            <Ic n="giro" className="st gira" />
            <p>Lendo a agenda…</p>
          </div>
        </section>
      ) : r.vista === "cal" ? (
        <Calendario {...ctx} />
      ) : r.vista === "tarefas" ? (
        <Tarefas {...ctx} />
      ) : r.vista === "habitos" ? (
        <Habitos {...ctx} />
      ) : (
        <Foco />
      )}
      <div
        className="agd-veu"
        id="agd-veu"
        onClick={() => {
          S.gaveta = false;
          S.mudou();
        }}
      />
    </div>
  );
}
export interface PropsDaVista {
  rota: Rota;
  raiz: RefObject<HTMLDivElement | null>;
}
