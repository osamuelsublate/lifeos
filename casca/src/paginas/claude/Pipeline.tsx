// O pipeline de uma execução (ou dos passos de uma skill): o grafo 3D de tres.js, da casca antiga quando o navegador
// consegue (o three.js vem de fora), ou a lista das etapas. As duas vistas trocam no "3D | Lista" do cabeçalho.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ic, St } from "../entregas/comum.tsx";
import type { Qualquer } from "../entregas/trabalho.ts";

export interface EtapaDoPipeline {
  id: string;
  nome: string;
  estado: string;
  dur: string;
  deps: string[];
  aprova?: boolean;
}
const TRES = "/assets/tres.js";
let tres: Promise<Qualquer> | null = null;
const carregarTres = () => (tres ||= import(/* @vite-ignore */ TRES).catch((e) => ((tres = null), Promise.reject(e))));

/** A altura da cena acompanha o grafo: uma fila só pede menos quadro do que três etapas em paralelo. */
function altura(etapas: EtapaDoPipeline[]) {
  const porId = new Map(etapas.map((e) => [e.id, e]));
  const nivel = new Map<string, number>();
  const prof = (e: EtapaDoPipeline, pilha = new Set<string>()): number => {
    if (nivel.has(e.id)) return nivel.get(e.id)!;
    if (pilha.has(e.id)) return 0;
    pilha.add(e.id);
    const ds = (e.deps || []).map((d) => porId.get(d)).filter(Boolean) as EtapaDoPipeline[];
    const v = ds.length ? 1 + Math.max(...ds.map((d) => prof(d, pilha))) : 0;
    nivel.set(e.id, v);
    return v;
  };
  const porNivel: Record<number, number> = {};
  etapas.forEach((e) => {
    const n = prof(e);
    porNivel[n] = (porNivel[n] || 0) + 1;
  });
  return 150 + Math.max(1, ...Object.values(porNivel)) * 60;
}

export function Pipeline({ etapas, titulo, legenda, idLegenda, aoClicar, vazio, idCena, idLista, idModo, tour }: { etapas: EtapaDoPipeline[]; titulo: string; legenda?: ReactNode; idLegenda?: string; aoClicar: (id: string) => void; vazio: ReactNode; idCena: string; idLista: string; idModo: string; tour: string }) {
  const [modo, setModo] = useState<"3d" | "lista">(() => (innerWidth < 640 ? "lista" : "3d"));
  const [sem3d, setSem3d] = useState(false);
  const cena = useRef<HTMLDivElement>(null);
  const pipe = useRef<Qualquer>(null);
  const clicar = useRef(aoClicar);
  clicar.current = aoClicar;
  const ver3d = modo === "3d" && !sem3d;
  useEffect(() => {
    if (!ver3d || pipe.current) return;
    let vivo = true;
    carregarTres().then(
      (t) => {
        if (vivo && cena.current && !pipe.current) pipe.current = t.pipeline(cena.current, { etapas, aoClicar: (id: string) => clicar.current(id) });
      },
      () => vivo && setSem3d(true),
    );
    return () => {
      vivo = false;
    };
  }, [ver3d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => pipe.current?.destruir?.(), []);
  const chave = JSON.stringify(etapas.map((e) => [e.id, e.estado, e.dur, e.deps]));
  useEffect(() => {
    pipe.current?.atualizar?.(etapas);
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="caixa" data-tour={tour}>
      <div className="caixa-cab sk-cab">
        <Ic n="fluxo" />
        {titulo}{" "}
        <span className="suave p" style={{ fontWeight: 400 }} id={idLegenda}>
          {legenda}
        </span>
        <div className="seg direita" id={idModo} hidden={sem3d}>
          <button className={modo === "3d" ? "on" : ""} data-m="3d" onClick={() => setModo("3d")}>
            <Ic n="cubo3" />
            3D
          </button>
          <button className={modo === "lista" ? "on" : ""} data-m="lista" onClick={() => setModo("lista")}>
            Lista
          </button>
        </div>
      </div>
      <div className="cena pipeline" id={idCena} ref={cena} hidden={!ver3d} style={{ height: altura(etapas) }} />
      <div id={idLista} className="pipe-lista" hidden={ver3d}>
        {etapas.length
          ? etapas.map((x) => (
              <button key={x.id} className="item compacto" data-ir={x.id} onClick={() => aoClicar(x.id)}>
                <St e={x.estado || "fila"} />
                <div className="corpo">
                  <span className="tit">{x.nome}</span>
                  <div className="meta">
                    <span>{x.deps.length ? "depois de " + x.deps.map((d) => etapas.find((y) => y.id === d)?.nome || d).join(" + ") : "início"}</span>
                    {x.aprova ? <span className="rotulo feito">pede aprovação</span> : null}
                  </div>
                </div>
              </button>
            ))
          : vazio}
      </div>
    </section>
  );
}
