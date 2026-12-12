// O grafo do cofre em 3D (`/assets/tres-grafo.js`, carregado em tempo de execução: o three.js vem da CDN permitida
// pela CSP): nós = notas, elos = [[ligações]] (e, se quiser, o CLAUDE.md de cada pasta). A vista inteira tem os
// ajustes (filtro, tag, órfãs, cores por pasta ou estágio, tamanho); o grafo local fica no painel da nota.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ir } from "../../rotas.ts";
import { Ic, ha } from "../entregas/comum.tsx";
import * as K from "./cofre.ts";
import { C, arquivo, tagsDe, type Valor } from "./cofre.ts";
import { curto, icArq } from "./md.ts";
import { E } from "./tela.ts";
import { useFerr } from "./ui.tsx";

const TRES_GRAFO = "/assets/tres-grafo.js";
let modulo: Promise<Valor> | null = null;
const carregar = () => (modulo ||= import(/* @vite-ignore */ TRES_GRAFO).catch((e) => ((modulo = null), Promise.reject(e))));
const ORDEM_EST = ["permanente", "leitura", "rabisco", "sem estágio"];

function dados() {
  const G = E.grafo;
  const base = C.grafo.get(G.estrutura ? "1" : "0");
  if (!base) return null;
  const todos = [...new Set(base.nos.map((n: Valor) => n.grupo))] as string[];
  const tagsDoNo = (n: Valor) => n.tags || tagsDe(arquivo(n.id) || ({ tags: [] } as unknown as K.Arquivo));
  let nos: Valor[] = base.nos.filter((n: Valor) => !G.fora.has(n.grupo) && (!G.q || String(n.id).toLowerCase().includes(G.q.toLowerCase())) && (!G.tag || tagsDoNo(n).includes(G.tag)));
  if (G.cor === "estagio") nos = nos.map((n) => ({ ...n, grupo: n.estagio || "sem estágio" })).filter((n) => !G.foraEst.has(n.grupo));
  const tem = new Set(nos.map((n) => n.id));
  const elos = base.elos.filter(([a, b]) => tem.has(a) && tem.has(b));
  const grau: Record<string, number> = {};
  elos.forEach(([a, b]) => ((grau[a] = (grau[a] || 0) + 1), (grau[b] = (grau[b] || 0) + 1)));
  const orfas = nos.filter((n) => !grau[n.id]).length;
  if (!G.orfas) nos = nos.filter((n) => grau[n.id]);
  return { nos, elos, grupos: G.cor === "estagio" ? ORDEM_EST : todos, orfas, total: base.nos.length };
}

export function GrafoCofre({ cam }: { cam: string }) {
  const f = useFerr();
  const G = E.grafo;
  const cena = useRef<HTMLDivElement>(null);
  const api = useRef<Valor>(null);
  const [fixo, setFixo] = useState<string | null>(cam && arquivo(cam) ? cam : null);
  const [passando, setPassando] = useState<string | null>(null);
  const [cores, setCores] = useState<Record<string, string>>({});
  const [sem3d, setSem3d] = useState(false);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    void K.carregarGrafo(G.estrutura).catch((e) => console.warn("[memória] grafo", e));
  }, [G.estrutura]);
  const d = dados();
  const chave = d ? [G.estrutura, G.q, G.tag, G.orfas, G.cor, G.tamanho, [...G.fora].join(), [...G.foraEst].join(), d.nos.length, d.elos.length, versao].join("|") : "";
  useEffect(() => {
    if (!d || !cena.current) return;
    let vivo = true;
    carregar().then(
      (t) => {
        if (!vivo || !cena.current) return;
        api.current = t.grafo(cena.current, {
          nos: d.nos,
          elos: d.elos,
          grupos: d.grupos,
          tamanho: G.tamanho,
          coresFixas: G.cor === "estagio" ? { permanente: "sucesso", leitura: "link", rabisco: "atencao", "sem estágio": "fgFraco" } : null,
          aoClicar: (no: Valor) => ir("memoria/" + no.id),
          aoPassar: (no: Valor) => setPassando(no ? no.id : null),
          aoCores: (c: Record<string, string>) => setCores(c),
        });
        if (fixo) api.current.focar(fixo);
      },
      (e) => {
        console.warn("grafo 3D", e);
        setSem3d(true);
      },
    );
    return () => {
      vivo = false;
      api.current?.destruir();
      api.current = null;
    };
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  const foraG = G.cor === "estagio" ? G.foraEst : G.fora;
  const mudar = (fn: () => void) => {
    fn();
    setVersao((v) => v + 1);
    f.redesenhar();
  };
  const mostrado = passando || fixo;
  const a = mostrado ? arquivo(mostrado) : undefined;
  const lig = a && d ? d.elos.filter(([x, y]) => x === a.c || y === a.c).map(([x, y]) => (x === a.c ? y : x)) : [];
  const tags = [...new Set(C.arquivos.flatMap((x) => tagsDe(x)))].sort();
  return (
    <div className={`mem-grafo-centro ${G.aberto ? "aj-aberto" : ""}`} id="mem-grafo-centro" data-tour="mem.grafo">
      <div className={`cena mem-grafo ${sem3d ? "sem-3d" : ""}`} id="mem-cena" ref={cena}>
        {!d ? (
          <p className="mem-dica mem-carregando" style={{ padding: 24 }}>
            <Ic n="giro" className="gira" />
            Lendo as ligações do cofre…
          </p>
        ) : null}
      </div>
      <div className={`mem-ajustes ${G.aberto ? "" : "fechado"}`} id="mem-ajustes" data-tour="mem.ajustes">
        <button className="mem-ajustes-cab" id="mem-aj-alt" onClick={() => mudar(() => (G.aberto = !G.aberto))}>
          <Ic n="gear" />
          Ajustes do grafo
          <Ic n="seta" className="seta" />
        </button>
        <div className="mem-ajustes-corpo">
          <h4>Filtros</h4>
          <label className="campo">
            <Ic n="search" />
            <input id="mem-g-q" placeholder="Filtrar notas pelo nome" defaultValue={G.q} autoComplete="off" onChange={(e) => ((G.q = e.target.value), clearTimeout((GrafoCofre as Valor).t), ((GrafoCofre as Valor).t = setTimeout(() => setVersao((v) => v + 1), 250)))} />
          </label>
          <label className="mem-aj-linha">
            Tag
            <select className="mem-in" id="mem-g-tag" value={G.tag} onChange={(e) => mudar(() => (G.tag = e.target.value))}>
              <option value="">todas</option>
              {tags.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="mem-aj-linha">
            <span>
              Ligações de pasta <small>cada nota ao CLAUDE.md da pasta</small>
            </span>
            <input type="checkbox" id="mem-g-est" checked={G.estrutura} onChange={(e) => mudar(() => (G.estrutura = e.target.checked))} />
          </label>
          <label className="mem-aj-linha">
            <span>
              Notas órfãs <small>{d?.orfas ?? 0} sem nenhuma ligação</small>
            </span>
            <input type="checkbox" id="mem-g-orf" checked={G.orfas} onChange={(e) => mudar(() => (G.orfas = e.target.checked))} />
          </label>
          <h4>Cores</h4>
          <label className="mem-aj-linha">
            Colorir por
            <select className="mem-in" id="mem-g-cor" value={G.cor} onChange={(e) => mudar(() => (G.cor = e.target.value as "pasta" | "estagio"))}>
              <option value="pasta">pasta</option>
              <option value="estagio">estágio</option>
            </select>
          </label>
          <div className="mem-legenda" id="mem-leg" data-tour="mem.legenda">
            {(d?.grupos || []).map((g) => (
              <button key={g} className={foraG.has(g) ? "fora" : undefined} data-grupo={g} title={`${foraG.has(g) ? "Mostrar" : "Esconder"} ${g}`} onClick={() => mudar(() => (foraG.has(g) ? foraG.delete(g) : foraG.add(g)))}>
                <i className="mem-pt" style={{ background: cores[g] || "var(--fg-fraco)" }} />
                {g}
              </button>
            ))}
          </div>
          <h4>Exibição</h4>
          <label className="mem-aj-linha">
            Tamanho dos nós
            <input type="range" id="mem-g-tam" min="0.6" max="1.8" step="0.1" value={G.tamanho} onChange={(e) => mudar(() => (G.tamanho = +e.target.value))} />
          </label>
          <p className="mem-dica" id="mem-g-n">
            {d ? `${d.nos.length} de ${d.total} notas · ${d.elos.length} ligações` : "…"}
          </p>
        </div>
      </div>
      <div className="mem-grafo-no" style={{ display: "contents" }}>
        <NoDoGrafo a={a} lig={lig} aoFocar={(c) => (setFixo(c), api.current?.focar(c))} />
      </div>
    </div>
  );
}
/** O cartão da nota sob o ponteiro (ou a escolhida), dentro do painel da direita. */
function NoDoGrafo({ a, lig, aoFocar }: { a?: K.Arquivo; lig: string[]; aoFocar: (c: string) => void }) {
  return (
    <PortalDireita>
      <div className="mem-dir-cab">
        <Ic n="cubo3" />
        Nota no grafo
      </div>
      <div className="mem-sec-corpo" id="mem-no">
        {!a ? (
          <p className="mem-dica">
            Passe o mouse sobre um ponto para ver a nota; clique para abrir. Os pontos maiores têm mais ligações. As linhas saem das <code>[[ligações]]</code> no texto e nas propriedades.
          </p>
        ) : (
          <div className="mem-no-card">
            <a className="neg" href={`#/memoria/${a.c}`}>
              <Ic n={icArq(a.c)} />
              {curto(a.c)}
            </a>
            <p className="p suave">{a.c}</p>
            <p className="p suave">alterada {ha(a.quando)}</p>
            <p className="p">
              <b>{lig.length}</b> {lig.length === 1 ? "ligação" : "ligações"}
            </p>
            <div className="mem-lista-p">
              {lig.slice(0, 7).map((c) => (
                <button key={c} data-foco={c} onClick={() => aoFocar(c)}>
                  <Ic n="link" />
                  <span>{curto(c)}</span>
                </button>
              ))}
              {lig.length > 7 ? <span className="p suave">e mais {lig.length - 7}</span> : null}
            </div>
          </div>
        )}
      </div>
    </PortalDireita>
  );
}
function PortalDireita({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById("mem-dir")), []);
  return el ? createPortal(children, el) : null;
}

/** O grafo local de uma nota: ela no meio, as vizinhas (ligações de ida e de volta, e o CLAUDE.md da pasta) em volta. */
export function GrafoLocal({ c }: { c: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [sem3d, setSem3d] = useState(false);
  const l = C.ligacoes.get(c);
  const pasta = c.includes("/") ? c.split("/")[0] : null;
  const regras = pasta && arquivo(pasta + "/CLAUDE.md") ? pasta + "/CLAUDE.md" : "CLAUDE.md";
  const viz = l ? [...new Set([...l.saidas.map((x) => x.para).filter(Boolean), ...l.entradas.map((x) => x.c), ...(c === regras ? [] : [regras])] as string[])].filter((x) => x !== c && arquivo(x)).slice(0, 60) : null;
  const chave = viz ? viz.join("|") : "";
  useEffect(() => {
    if (!viz || !ref.current) return;
    let vivo = true;
    let cena: Valor = null;
    const grupo = (x: string) => (x.includes("/") ? x.split("/")[0] : "raiz");
    carregar().then(
      (t) => {
        if (!vivo || !ref.current) return;
        cena = t.grafo(ref.current, {
          nos: [c, ...viz].map((x) => ({ id: x, nome: x, grupo: grupo(x), peso: 1 })),
          elos: viz.map((x) => [c, x]),
          centro: c,
          grupos: [...new Set([c, ...viz].map(grupo))],
          aoClicar: (no: Valor) => no.id !== c && ir("memoria/" + no.id),
        });
      },
      (e) => {
        console.warn("grafo local", e);
        setSem3d(true);
      },
    );
    return () => {
      vivo = false;
      cena?.destruir();
    };
  }, [c, chave]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={`cena mem-local ${sem3d ? "sem-3d" : ""}`} id="mem-local" data-tour="mem.local" ref={ref} />;
}
