// Atividade: as execuções do Claude, no formato do GitHub Actions: a lista com filtros e a página de cada execução
// (resumo, aprovação, pipeline, registros por etapa). A mesma tela de paginas/atividade.js, da casca antiga em React: as
// execuções são as da loja (frescas pelo SSE) mais as mais antigas que os filtros buscam em `GET /api/execucoes`; as de
// manutenção (`/aplicar-acoes`, `/espelhar-*`) ficam fora da lista por padrão, num filtro próprio.
import { useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import type { PropsDaPagina } from "../../rotas.ts";
import { aprovar as aprovarItem, itemDe, recusar as recusarItem } from "../aprovacoes/modelo.ts";
import { dur, ehManutencao, ESTADOS, GATILHO, ha, Ic, ir, St, tokensTxt, Uso, usdTxt, usoDaExecucao } from "../entregas/comum.tsx";
import { buscarExecucoes, cancelar, comandoDaExecucao, exec, execucoes, garantirExec, listaDeRotinas, reexecutar, useTrabalho, type Qualquer } from "../entregas/trabalho.ts";
import { Pipeline, type EtapaDoPipeline } from "./Pipeline.tsx";
import "./claude.css";

const MANUT = "#manutencao";
const etapaViva = (r: Qualquer) => (r.etapas || []).find((x: Qualquer) => x.estado === "aguardando" || x.estado === "rodando" || x.estado === "erro");
const modeloDe = (r: Qualquer) => String(r.modelo || "");
const marcarPasso = (k: string) => {
  try {
    const s = JSON.parse(localStorage.getItem("lifeos-passos") || "{}");
    if (!s[k]) {
      s[k] = 1;
      localStorage.setItem("lifeos-passos", JSON.stringify(s));
    }
  } catch {
    /* ok */
  }
};

// ------------------------------------------------------------------ lista
export function PaginaAtividade(_: PropsDaPagina) {
  useTrabalho();
  const [fluxo, setFluxo] = useState<string | null>(null);
  const [rotina, setRotina] = useState<string | null>(null);
  const [estado, setEstado] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [extras, setExtras] = useState<Map<string, Qualquer>>(new Map());
  const busca = useRef(0);
  const ql = q.trim().toLowerCase();
  // as mais antigas que o cache não tem (o cache guarda as 100 últimas)
  useEffect(() => {
    const t = setTimeout(async () => {
      const n = ++busca.current;
      try {
        const lista = await buscarExecucoes({ skill: fluxo && fluxo !== MANUT && fluxo.startsWith("/") ? fluxo : undefined, rotina: rotina || undefined, estado: estado && estado !== "rodando" ? estado : undefined, q: ql || undefined });
        if (n === busca.current) setExtras(new Map(lista.map((x) => [x.id, x])));
      } catch {
        /* fica o cache */
      }
    }, 250);
    return () => clearTimeout(t);
  }, [fluxo, rotina, estado, ql]);
  const rotinas = listaDeRotinas();
  const nomeDaRotina = (id: string) => rotinas.find((x) => x.id === id)?.nome || id;
  const cache = execucoes();
  const ids = new Set(cache.map((r) => String(r.id)));
  const base0 = [...cache, ...[...extras.values()].filter((x) => !ids.has(String(x.id)))].sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
  const trabalho = base0.filter((r) => !ehManutencao(r));
  const manut = base0.filter(ehManutencao);
  const fl = [...new Set(trabalho.map((r) => r.fluxo))] as string[];
  const sk = fl.filter((f) => f?.startsWith("/"));
  const rots = [...new Set(trabalho.map((r) => r.rotina).filter(Boolean))] as string[];
  const avulsos = fl.filter((f) => f && !f.startsWith("/"));
  const doFluxo = (r: Qualquer) => (fluxo === MANUT ? ehManutencao(r) : !ehManutencao(r) && (rotina ? r.rotina === rotina : !fluxo || r.fluxo === fluxo));
  const daBusca = (r: Qualquer) => !ql || (r.titulo + r.id + modeloDe(r) + (r.fluxo || "")).toLowerCase().includes(ql);
  const doEstado = (r: Qualquer, k = estado) => !k || r.estado === k || (k === "rodando" && r.estado === "fila");
  const vis = base0.filter((r) => doFluxo(r) && doEstado(r) && daBusca(r));
  const base = base0.filter((r) => doFluxo(r) && daBusca(r));
  const COR: Record<string, string> = { rodando: "atencao", aguardando: "feito", erro: "perigo" };
  const item = (f: string | null, nome: string, ic: string, title?: string) => (
    <button
      key={f ?? "todas"}
      className={fluxo === f && !rotina ? "on" : ""}
      data-f={f ?? ""}
      title={title}
      onClick={() => {
        setFluxo(f);
        setRotina(null);
      }}
    >
      <Ic n={ic} />
      <span className="t">{nome}</span>
    </button>
  );
  return (
    <div className="colunas esq">
      <aside data-tour="ativ.fluxos">
        <nav className="menu-lat" id="at-menu">
          {item(null, "Todas as execuções", "play")}
          <h4>Skills</h4>
          {sk.map((f) => item(f, f, "zap"))}
          <h4>Rotinas e pedidos</h4>
          {rots.map((id) => (
            <button
              key={`r-${id}`}
              className={rotina === id ? "on" : ""}
              data-rot={id}
              onClick={() => {
                setRotina(id);
                setFluxo(null);
              }}
            >
              <Ic n="clock" />
              <span className="t">{nomeDaRotina(id)}</span>
            </button>
          ))}
          {avulsos.map((f) => item(f, f, "clock"))}
          {manut.length ? (
            <>
              <h4>Manutenção</h4>
              {item(MANUT, `Ações e espelhos (${manut.length})`, "refresh", "O lote das ações da agenda e do e-mail e os espelhos: o LifeOS dispara sozinho, e elas não viram entrega")}
            </>
          ) : null}
        </nav>
      </aside>
      <div>
        <div className="titulo-pag">
          <h1 id="at-tit">{fluxo === MANUT ? "Manutenção do LifeOS" : rotina ? nomeDaRotina(rotina) : fluxo || "Todas as execuções"}</h1>
          <div className="acoes">
            <button className="btn pri" id="at-novo" data-tour="ativ.novo" onClick={() => chatUi.abrir()}>
              <Ic n="sparkle" />
              Novo pedido
            </button>
          </div>
        </div>
        <div className="filtros" data-tour="ativ.filtros">
          <label className="campo" data-tour="ativ.busca">
            <Ic n="search" />
            <input id="at-q" placeholder="Filtrar execuções" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="seg" id="at-estado" data-tour="ativ.estado">
            {(
              [
                ["", "Todas"],
                ["rodando", "Rodando"],
                ["aguardando", "Aguardando você"],
                ["erro", "Falhas"],
              ] as const
            ).map(([k, nome]) => {
              const n = base.filter((r) => doEstado(r, k || null)).length;
              return (
                <button key={k} data-e={k} className={(estado || "") === k ? "on" : undefined} onClick={() => setEstado(k || null)}>
                  {nome}
                  <sup className={"pot " + (n ? COR[k] || "" : "zero")} data-pot={k} title={`${n} ${n === 1 ? "execução" : "execuções"}`}>
                    {n}
                  </sup>
                </button>
              );
            })}
          </div>
        </div>
        <div className="caixa" data-tour="ativ.lista">
          <div className="caixa-cab">
            <span id="at-n">
              {vis.length} {vis.length === 1 ? "execução" : "execuções"}
            </span>
            <span className="direita p suave" id="at-manut" style={{ fontWeight: 400 }}>
              {fluxo !== MANUT && manut.length ? `${manut.length} de manutenção ${manut.length === 1 ? "recolhida" : "recolhidas"}` : ""}
            </span>
          </div>
          <div id="at-lista">
            {vis.length ? (
              vis.map((r, k) => {
                const e = etapaViva(r);
                const m = modeloDe(r);
                return (
                  <div key={r.id} className="item" data-tour={k ? undefined : "ativ.linha"}>
                    <St e={r.estado} />
                    <div className="corpo">
                      <a className="tit" href={`#/atividade/${encodeURIComponent(r.id)}`}>
                        {r.titulo}
                      </a>
                      <div className="meta">
                        <span>
                          <b>{r.rotina ? nomeDaRotina(r.rotina) : r.fluxo}</b> #{r.id}
                        </span>
                        <span>{GATILHO[r.gatilho] || r.gatilho || ""}</span>
                        {r.estado === "aguardando" ? (
                          <span className="rotulo feito">aguarda você: {e?.aprova || ""}</span>
                        ) : r.estado === "erro" ? (
                          <span className="rotulo perigo">falhou{e ? ` em ${e.nome}` : ""}</span>
                        ) : r.estado === "rodando" ? (
                          <span className="rotulo atencao">{e?.nome || "iniciando"}</span>
                        ) : null}
                        {r.nota ? <span className="rotulo marca">{r.nota}</span> : null}
                      </div>
                    </div>
                    <div className="fim">
                      {m ? (
                        <span className="some-p">
                          <i className={`bolinha ${m.toLowerCase()}`} /> {m}
                        </span>
                      ) : null}
                      <Uso r={r} className="mono some-p" />
                      <span style={{ minWidth: 88, textAlign: "right" }}>
                        <Ic n="calendar" /> {ha(r.inicio)}
                        <br />
                        <Ic n="clock" /> {r.estado === "fila" ? "—" : dur(r)}
                      </span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="vazio">
                <Ic n="search" />
                <h3>Nenhuma execução</h3>
                <p>{base0.length ? "Nada bate com esse filtro." : "O Claude ainda não trabalhou por aqui. Faça um pedido no chat ou ligue uma rotina."}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ uma execução
export function PaginaExecucao({ params, trilha }: PropsDaPagina) {
  useTrabalho();
  const id = String(params.id ?? "");
  const [busca, setBusca] = useState<"buscando" | "nao">("buscando");
  const r = exec(id);
  useEffect(() => {
    trilha([`#${id}`]);
    if (exec(id) && !exec(id).parcial) return;
    let vivo = true;
    void garantirExec(id).then((x) => vivo && !x && setBusca("nao"));
    return () => {
      vivo = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (r) return <Execucao r={r} />;
  if (busca === "nao")
    return (
      <div className="caixa" data-tour="exec.topo">
        <div className="vazio">
          <Ic n="search" />
          <h3>Execução #{id} não existe</h3>
          <a className="btn" href="#/atividade">
            Ver todas
          </a>
        </div>
      </div>
    );
  return (
    <div className="caixa">
      <div className="vazio">
        <Ic n="giro" className="st gira" />
        <h3>Abrindo a execução #{id}</h3>
        <p>O passo a passo, os registros e o uso vêm da ponte.</p>
      </div>
    </div>
  );
}

function Execucao({ r }: { r: Qualquer }) {
  const avisar = useAvisos();
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [comando, setComando] = useState<string | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    marcarPasso("pipeline");
    let vivo = true;
    comandoDaExecucao(String(r.id)).then(
      (c: Qualquer) => vivo && setComando(c?.comando || ""),
      () => vivo && setComando("não deu para ler o comando desta execução"),
    );
    return () => {
      vivo = false;
    };
  }, [r.id]);
  const etapas: Qualquer[] = r.etapas || [];
  const [, cls, nome] = ESTADOS[r.estado] || ESTADOS.fila!;
  const vivoRun = ["rodando", "fila", "aguardando"].includes(r.estado);
  const feitas = etapas.filter((e) => e.estado === "feito").length;
  const m = modeloDe(r);
  const rots = listaDeRotinas();
  const rot = r.rotina ? rots.find((x) => x.id === r.rotina) : rots.find((x) => x.nome === r.fluxo);
  const fluxo = String(r.fluxo || "");
  const sk = fluxo.startsWith("/") ? <a href={`#/skills/${encodeURIComponent(fluxo.slice(1))}`}>{fluxo}</a> : null;
  const fluxoEl =
    rot && r.rotina ? (
      <>
        {sk || fluxo} · <a href={`#/rotinas/${encodeURIComponent(rot.id)}`}>{rot.nome}</a>
      </>
    ) : (
      sk || (rot ? <a href={`#/rotinas/${encodeURIComponent(rot.id)}`}>{fluxo}</a> : fluxo)
    );
  const parada = etapas.find((x) => x.estado === "aguardando");
  const u = usoDaExecucao(r);
  const etapas3d: EtapaDoPipeline[] = etapas.map((e) => ({ id: e.id, nome: e.nome, estado: e.estado, dur: e.estado === "fila" || e.aprova ? "" : `${e.t ?? 0} s`, deps: e.deps || [] }));
  const aberto = (x: Qualquer) => (abertos.has(x.id) || x.estado === "rodando" || x.estado === "erro" || x.estado === "aguardando") && !fechados.has(x.id);
  const abrirEtapa = (eid: string) => {
    setAbertos((s) => new Set(s).add(eid));
    setFechados((s) => {
      const n = new Set(s);
      n.delete(eid);
      return n;
    });
    setTimeout(() => raiz.current?.querySelector(`[data-etapa="${CSS.escape(eid)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  };
  const alternar = (x: Qualquer) => {
    const agora = aberto(x);
    if (agora) {
      setAbertos((s) => {
        const n = new Set(s);
        n.delete(x.id);
        return n;
      });
      setFechados((s) => new Set(s).add(x.id));
    } else abrirEtapa(x.id);
  };
  const falhou = (e: Qualquer) => avisar(String(e?.message || "a ponte recusou."), { erro: true });
  const decidir = (aprova: boolean) => {
    const item = itemDe(String(r.id));
    if (!item) return;
    if (aprova) {
      marcarPasso("aprovar");
      aprovarItem(item).then(() => avisar("Aprovado. O Claude segue de onde parou."), falhou);
    } else recusarItem(item).then(() => avisar("Recusado. Nada foi enviado."), falhou);
  };
  return (
    <div ref={raiz}>
      <div className="titulo-pag" data-tour="exec.topo">
        <span id="ex-st" className="st-g">
          <span className={`estado ${cls.split(" ")[0]}`}>
            <Ic n={ESTADOS[r.estado]?.[0] || "pontoc"} className={cls.includes("gira") ? "gira" : undefined} />
            {nome}
          </span>
        </span>
        <h1>
          {r.titulo} <span className="n">#{r.id}</span>
        </h1>
        <div className="acoes" id="ex-acoes" data-tour="exec.acoes">
          {r.entrega ? (
            <a className="btn pri" href={`#/entregas/${encodeURIComponent(r.id)}`}>
              <Ic n="box" />
              Ver o resultado
            </a>
          ) : null}
          {vivoRun ? (
            <button className="btn perigo" data-a="cancelar" onClick={() => cancelar(String(r.id)).then(() => avisar("Execução cancelada"), falhou)}>
              <Ic n="x" />
              Cancelar
            </button>
          ) : (
            <button
              className="btn"
              data-a="reexecutar"
              title="Uma execução nova, com o mesmo pedido, o mesmo modelo e a mesma origem"
              onClick={() =>
                reexecutar(String(r.id)).then((n) => {
                  if (n?.id) {
                    avisar(
                      <>
                        Nova execução <b>#{n.id}</b>
                      </>,
                    );
                    ir("atividade/" + n.id);
                  }
                }, falhou)
              }
            >
              <Ic n="repetir" />
              Rodar de novo
            </button>
          )}
        </div>
      </div>
      <div className="resumo-exec caixa" id="ex-resumo" data-tour="exec.resumo">
        <div>
          <span className="p suave">Origem</span>
          <div>
            <Ic n={r.gatilho === "rotina" ? "clock" : "user"} /> {GATILHO[r.gatilho] || r.gatilho || ""} · {ha(r.inicio)}
          </div>
        </div>
        <div>
          <span className="p suave">Fluxo</span>
          <div>{fluxoEl}</div>
        </div>
        <div>
          <span className="p suave">Modelo</span>
          <div>
            {m ? (
              <>
                <i className={`bolinha ${m.toLowerCase()}`} /> {m}
                {r.esforco ? ` · esforço ${r.esforco}` : ""}
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
        <div>
          <span className="p suave">Duração</span>
          <div>{r.estado === "fila" ? "—" : dur(r)}</div>
        </div>
        <div>
          <span className="p suave">Uso do plano</span>
          <div>
            <span className="mono" title={u.titulo}>
              {u.txt} da semana
            </span>
          </div>
        </div>
      </div>
      <div id="ex-aviso" data-tour="exec.aprovacao">
        {parada && r.estado === "aguardando" ? (
          <div className="aviso feito aprov">
            <Ic n="relc" className="st feito" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>O Claude parou e espera o seu ok: {parada.aprova || "responder uma pergunta"}</b>
              <div className="p suave">Agir fora do LifeOS (enviar, criar, pagar) sempre passa por você. Nada foi feito ainda.</div>
              {r.rascunho ? (
                <pre className="rascunho" id="ex-rasc">
                  {r.rascunho}
                </pre>
              ) : null}
            </div>
            <div className="acoes">
              <button className="btn" data-a="recusar" onClick={() => decidir(false)}>
                Recusar
              </button>
              {r.aprovacao ? (
                <a className="btn" href={`#/aprovacoes/${encodeURIComponent(r.id)}`}>
                  Editar
                </a>
              ) : null}
              <button className="btn ok" data-a="aprovar" onClick={() => decidir(true)}>
                <Ic n="check" />
                Aprovar
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <Pipeline
        tour="exec.pipeline"
        titulo="Pipeline"
        legenda={etapas.length ? `${feitas} de ${etapas.length} etapas` : r.estado === "fila" ? "na fila: as etapas aparecem quando ela começar" : "nenhuma etapa ainda"}
        etapas={etapas3d}
        aoClicar={abrirEtapa}
        vazio={null}
        idLegenda="ex-prog"
        idCena="ex-pipe"
        idLista="ex-pipe-lista"
        idModo="ex-modo"
      />
      <div className="colunas" style={{ marginTop: 24 }}>
        <section data-tour="exec.registros">
          <div className="sec-tit">Registros por etapa</div>
          <div className="log" id="ex-log">
            {etapas.length ? (
              etapas.map((x) => (
                <div key={x.id} className={`log-passo ${aberto(x) ? "aberto" : ""}`} data-etapa={x.id}>
                  <button onClick={() => alternar(x)}>
                    <Ic n="seta" className="seta" />
                    <St e={x.estado} />
                    <span>{x.nome}</span>
                    {x.conector ? <span className="rotulo link p">{x.conector}</span> : null}
                    <span className="dur">{x.estado === "fila" || x.aprova ? "" : `${x.t ?? 0} s`}</span>
                  </button>
                  <pre>
                    {(x.linhas || []).length ? (
                      (x.linhas as string[]).map((l, n) => (
                        <span key={n} data-n={n + 1} className={l.startsWith("$") || l.startsWith("mcp__") || l.startsWith("cron") ? "cmd" : l.startsWith("+") || l.includes("aprovado") ? "ok" : /erro|parado|recusado|negad/.test(l) ? "av" : ""}>
                          {l}
                        </span>
                      ))
                    ) : (
                      <span data-n="" className="fraco">
                        ainda não começou
                      </span>
                    )}
                  </pre>
                </div>
              ))
            ) : (
              <p className="p suave">{r.estado === "fila" ? "Esperando a vez: rodam no máximo duas execuções ao mesmo tempo." : "O Claude ainda não usou nenhuma ferramenta."}</p>
            )}
          </div>
        </section>
        <aside className="lateral">
          <section data-tour="exec.comando">
            <h3>Comando equivalente</h3>
            <div className="cmd-box">
              <code id="ex-cmd">{comando ?? "…"}</code>
              <button
                className="btn-ic nu"
                id="ex-copiar"
                title="Copiar"
                onClick={() => {
                  navigator.clipboard?.writeText(comando || "").catch(() => {});
                  avisar("Comando copiado");
                }}
              >
                <Ic n="copy" />
              </button>
            </div>
            <p className="p suave" style={{ marginTop: 8 }}>
              O mesmo trabalho no terminal: o mesmo pedido, com o modelo desta execução. A ponte roda isto pelo Agent SDK, sem limite de uso (só os lotes internos, como os espelhos da agenda e do e-mail, levam um limite próprio).
            </p>
          </section>
          <section data-tour="exec.arquivos">
            <h3>Arquivos tocados</h3>
            <ul className="mini-lista" id="ex-arq">
              {(r.arquivos || []).length ? (
                (r.arquivos as string[]).map((a) => (
                  <li key={a}>
                    <Ic n="file" />
                    <span className="mono">{a}</span>
                  </li>
                ))
              ) : (
                <li className="suave p">Nenhum arquivo escrito ainda.</li>
              )}
            </ul>
          </section>
          <section data-tour="exec.uso">
            <h3>Uso</h3>
            <dl className="pares" id="ex-uso">
              <dt>Tokens</dt>
              <dd className="mono">{tokensTxt(r.tokens)}</dd>
              <dt>Uso do plano</dt>
              <dd className="mono" title={u.titulo}>
                {u.txt} da semana
              </dd>
              {typeof r.pctSessao === "number" ? (
                <>
                  <dt>Sessão de 5 h</dt>
                  <dd className="mono" title="a diferença do /usage antes e depois desta execução (aproximado)">
                    ≈{String(r.pctSessao).replace(".", ",")}%
                  </dd>
                </>
              ) : null}
              <dt>Custo estimado</dt>
              <dd className="mono suave" title="total_cost_usd do Claude Code, a preço de lista: não é cobrança">
                {usdTxt(r.custo)}
              </dd>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
