// Entregas: o RESULTADO do que o Claude fez (o plano, o resumo, o achado), morando no LifeOS. É a caixa de entrada dos
// resultados e a página de cada um. Como ele chegou lá (execução, uso do plano, registros) é controle: fica de lado.
// A mesma tela de paginas/entregas.js, da casca antiga em React: cada entrega é uma nota do cofre que chega pela ponte;
// ler é `POST /api/entregas/:id/lida`, pedir ajuste é `POST /api/entregas/:id/ajuste`, e a faixa "Falta o seu ok"
// aprova pelo mesmo caminho de Aprovações.
import { useAvisos } from "@lifeos/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { loja } from "../../loja.ts";
import type { PropsDaPagina } from "../../rotas.ts";
import { aprovar as aprovarItem, itemDe, rodarDeNovo } from "../aprovacoes/modelo.ts";
import { dominios, dur, ha, Html, Ic, ir, markdownDaEntrega, PilulaDominio, St, Uso, usoDaExecucao } from "./comum.tsx";
import { entregaDe, exec, garantirExec, lerEntrega, lerTodas, listaDeEntregas, pedirAjuste, reexecutar, useTrabalho, type Qualquer } from "./trabalho.ts";

export const TIPOS_ENTREGA: Record<string, [string, string]> = {
  plano: ["Planos", "calgrid"],
  resumo: ["Resumos", "doc"],
  achado: ["Achados", "target"],
  relatorio: ["Relatórios", "bars"],
  rascunho: ["Rascunhos", "pencil"],
  resposta: ["Respostas", "sparkle"],
  criado: ["Coisas novas", "box"],
  problema: ["Problemas", "xc"],
  artefato: ["Artefatos", "board"],
};
const ORIGEM: Record<string, string> = { rotina: "feito sozinho, numa rotina", tarefa: "a partir de uma tarefa", você: "você pediu", sugestão: "uma sugestão sua" };
const icTipo = (t: string) => (TIPOS_ENTREGA[t] || TIPOS_ENTREGA.resposta!)[1];
const dominioDa = (r: Qualquer, en: Qualquer) => en?.dominio || r.dominio || null;
/** Parada esperando o seu ok de verdade (a pergunta do chat não conta: ela se responde no chat). */
export const esperaOk = (r: Qualquer) => !!r.aprovacao && (r.estado === "aguardando" || r.estado === "interrompida");
const etapaParada = (r: Qualquer) => [...(r.etapas || [])].reverse().find((x: Qualquer) => x.estado === "aguardando" && x.aprova);

// ------------------------------------------------------------------ a caixa de entregas
export function PaginaEntregas(_: PropsDaPagina) {
  useTrabalho();
  const avisar = useAvisos();
  const todasAgora = listaDeEntregas();
  // abre em "Novas"; se não houver nenhuma (já com os dados da ponte), em "Todas"
  const [ver0, setVer] = useState<"novas" | "ok" | "todas" | null>(null);
  const auto = todasAgora.some((x) => !x.en.lida) ? "novas" : "todas";
  const ver = ver0 ?? auto;
  useEffect(() => {
    if (ver0 === null && loja.estaHidratada && todasAgora.length) setVer(auto);
  });
  const [tipo, setTipo] = useState<string | null>(null);
  const [lente, setLente] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const doms = dominios(loja.estado);
  const ql = q.trim().toLowerCase();
  const daBusca = (x: { r: Qualquer; en: Qualquer }) => !ql || `${x.en.titulo} ${x.en.resumo} ${x.r.fluxo || ""}`.toLowerCase().includes(ql);
  const todas = todasAgora.filter((x) => !lente || dominioDa(x.r, x.en) === lente);
  const base = todas.filter((x) => (!tipo || x.en.tipo === tipo) && daBusca(x));
  const grupos = { novas: base.filter((x) => !x.en.lida), ok: base.filter((x) => esperaOk(x.r)), todas: base };
  const COR: Record<string, string> = { novas: "marca", ok: "feito" };
  // a lateral conta o que a vista de cima mostra (Novas, Esperam seu ok ou Todas, e a busca)
  const daVista = (x: { r: Qualquer; en: Qualquer }) => (ver === "novas" ? !x.en.lida : ver === "ok" ? esperaOk(x.r) : true) && daBusca(x);
  const naVista = todas.filter(daVista);
  const cont = (n: number) => (n ? <span className="contador">{n}</span> : null);
  const lenteD = lente ? doms.find((d) => d.id === lente) : null;
  const prep = loja.execucoes.filter((r: Qualquer) => !r.entrega && ["rodando", "fila"].includes(r.estado));
  const vis = grupos[ver];
  const alternarLente = (id: string) => setLente((l) => (l === id ? null : id));

  return (
    <>
      <div className="titulo-pag">
        <div>
          <h1>Entregas</h1>
          <p className="suave">O que o Claude deixou pronto para você. Os resultados moram aqui, no LifeOS.</p>
        </div>
        <div className="acoes">
          <button
            className="btn"
            id="en-lidas"
            data-tour="entregas.lidas"
            onClick={() => {
              lerTodas().then(
                () => avisar("Tudo marcado como lido"),
                (e) => avisar(String(e.message), { erro: true }),
              );
            }}
          >
            <Ic n="check" />
            Marcar tudo como lido
          </button>
          <button className="btn pri" id="en-pedir" data-tour="entregas.pedir" onClick={() => chatUi.abrir()}>
            <Ic n="sparkle" />
            Pedir algo
          </button>
        </div>
      </div>
      <div id="en-preparo" data-tour="entregas.preparo">
        {prep.length ? (
          <div className="caixa en-prep">
            <div className="caixa-cab">
              <Ic n="giro" className="st atencao gira" />O Claude está preparando
            </div>
            {prep.map((r: Qualquer) => {
              const feitas = (r.etapas || []).filter((e: Qualquer) => e.estado === "feito").length;
              const agora = (r.etapas || []).find((e: Qualquer) => e.estado === "rodando");
              const n = (r.etapas || []).length;
              return (
                <a key={r.id} className="item compacto" href={`#/entregas/${encodeURIComponent(r.id)}`}>
                  <div className="corpo">
                    <span className="tit">{r.titulo}</span>
                    <div className="meta">
                      <span>{r.estado === "fila" ? "na fila" : agora?.nome || "começando"}</span>
                    </div>
                  </div>
                  <div className="fim">
                    <div className="barra" style={{ width: 120 }}>
                      <i style={{ width: `${n ? (feitas / n) * 100 : 8}%` }} />
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className="colunas esq">
        <aside data-tour="entregas.tipos">
          <nav className="menu-lat" id="en-menu">
            <button className={tipo ? "" : "on"} data-t="" onClick={() => setTipo(null)}>
              <Ic n="box" />
              <span className="t">Todas as entregas</span>
              {cont(naVista.length)}
            </button>
            <h4>Por tipo</h4>
            {Object.entries(TIPOS_ENTREGA).map(([k, [nome, ic]]) => {
              const n = naVista.filter((x) => x.en.tipo === k).length;
              return n || tipo === k ? (
                <button key={k} className={tipo === k ? "on" : ""} data-t={k} onClick={() => setTipo(k)}>
                  <Ic n={ic} />
                  <span className="t">{nome}</span>
                  {cont(n)}
                </button>
              ) : null;
            })}
            <h4>Por domínio</h4>
            {doms.map((d) => {
              const n = todasAgora.filter((x) => dominioDa(x.r, x.en) === d.id && daVista(x)).length;
              return n || lente === d.id ? (
                <button key={d.id} className={lente === d.id ? "on" : ""} data-lente={d.id} onClick={() => alternarLente(d.id)}>
                  <Ic n={d.ic} />
                  <span className="t">{d.nome}</span>
                  {cont(n)}
                </button>
              ) : null;
            })}
            {lenteD ? (
              <p className="p suave en-lente">
                Vendo só {lenteD.nome}.{" "}
                <a
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    setLente(null);
                  }}
                >
                  Ver tudo
                </a>
              </p>
            ) : null}
          </nav>
        </aside>
        <div>
          <div className="filtros" data-tour="entregas.filtros">
            <label className="campo" data-tour="entregas.busca">
              <Ic n="search" />
              <input id="en-q" placeholder="Buscar nas entregas" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="seg" id="en-ver" data-tour="entregas.ver">
              {(
                [
                  ["novas", "Novas"],
                  ["ok", "Esperam seu ok"],
                  ["todas", "Todas"],
                ] as const
              ).map(([v, nome]) => {
                const n = grupos[v].length;
                return (
                  <button key={v} data-v={v} className={ver === v ? "on" : undefined} onClick={() => setVer(v)}>
                    {nome}
                    <sup className={"pot " + (n ? COR[v] || "" : "zero")} data-pot={v}>
                      {n}
                    </sup>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="caixa" data-tour="entregas.lista">
            <div id="en-lista">
              {vis.length ? (
                vis.map(({ r, en }) => {
                  const ap = esperaOk(r) ? etapaParada(r) : null;
                  return (
                    <div key={r.id} className={`item en-item ${en.lida ? "lida" : ""}`}>
                      <Ic n={icTipo(en.tipo)} className={`en-ic ${en.tipo || ""}`} />
                      <div className="corpo">
                        <a className="tit" href={`#/entregas/${encodeURIComponent(r.id)}`}>
                          {en.titulo}
                        </a>
                        <div className="en-resumo">{en.resumo}</div>
                        <div className="meta">
                          <PilulaDominio id={dominioDa(r, en)} lista={doms} aoClicar={alternarLente} />
                          <span>{String(r.fluxo || "").startsWith("/") || r.gatilho === "rotina" ? r.fluxo : "pedido seu"}</span>
                          <span>{ORIGEM[r.gatilho] || ""}</span>
                          {ap ? (
                            <a className="rotulo feito" href={`#/aprovacoes/${encodeURIComponent(r.id)}`}>
                              falta o seu ok: {ap.aprova}
                            </a>
                          ) : null}
                          {r.decisao?.tipo === "recusado" ? <span className="rotulo">você recusou</span> : null}
                        </div>
                      </div>
                      <div className="fim">
                        {en.lida ? null : <i className="en-nova" title="Nova" />}
                        <span>{ha(en.quando)}</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="vazio">
                  <Ic n="box" />
                  <h3>{ver === "novas" ? "Você já viu tudo" : "Nada por aqui"}</h3>
                  <p>{ver === "novas" ? 'Não há entregas novas. As anteriores continuam em "Todas".' : "Nenhuma entrega bate com esse filtro."}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ uma entrega: o resultado em si
export function PaginaEntrega({ params, trilha }: PropsDaPagina) {
  useTrabalho();
  const id = String(params.id ?? "");
  const [buscada, setBuscada] = useState<"buscando" | "pronta" | "nao">(() => (exec(id) ? "pronta" : "buscando"));
  const r = exec(id);
  useEffect(() => {
    if (exec(id)) return;
    let vivo = true;
    void garantirExec(id).then((x) => vivo && setBuscada(x ? "pronta" : "nao"));
    return () => {
      vivo = false;
    };
  }, [id]);
  if (!r) {
    if (buscada === "nao")
      return (
        <div className="caixa" data-tour="entrega.vazia">
          <div className="vazio">
            <Ic n="search" />
            <h3>Essa entrega não existe</h3>
            <a className="btn" href="#/entregas">
              Ver as entregas
            </a>
          </div>
        </div>
      );
    return (
      <div className="caixa">
        <div className="vazio">
          <Ic n="giro" className="gira" />
          <h3>Abrindo a entrega…</h3>
        </div>
      </div>
    );
  }
  return <Entrega r={r} trilha={trilha} />;
}

function Entrega({ r, trilha }: { r: Qualquer; trilha: PropsDaPagina["trilha"] }) {
  const avisar = useAvisos();
  const en = entregaDe(r);
  const [ajuste, setAjuste] = useState("");
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const doms = dominios(loja.estado);
  const lida = useRef(false);
  useEffect(() => {
    trilha(en ? [en.titulo] : [r.titulo || `#${r.id}`]);
    if (en && !lida.current) {
      lida.current = true;
      lerEntrega(r);
    }
  }, [en?.titulo, en?.id, r.titulo, r.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const doc = useMemo(() => (en ? markdownDaEntrega(en.md) : ""), [en?.md]); // eslint-disable-line react-hooks/exhaustive-deps
  const etapas: Qualquer[] = r.etapas || [];
  const feitas = etapas.filter((e) => e.estado === "feito").length;

  if (!en) {
    // ainda não há resultado: mostra que está a caminho, sem jargão
    const n = etapas.length;
    const parou = r.estado === "cancelado";
    const caiu = r.estado === "interrompida";
    const falhou = r.estado === "erro";
    return (
      <>
        <div className="titulo-pag">
          <div>
            <h1>{r.titulo}</h1>
            <p className="suave">
              {parou
                ? "Você cancelou este pedido antes de ficar pronto."
                : caiu
                  ? "A ponte reiniciou no meio deste pedido, antes de ficar pronto."
                  : falhou
                    ? "Este pedido parou antes de ficar pronto."
                    : "O Claude está preparando. O resultado aparece aqui e você recebe um aviso quando estiver pronto."}
            </p>
          </div>
        </div>
        <div className="caixa en-espera" data-tour="entrega.preparo">
          <div className="caixa-cab">
            {parou ? (
              <>
                <Ic n="parc" className="st neutro" />
                Cancelado
              </>
            ) : caiu ? (
              <>
                <Ic n="parc" className="st atencao" />
                Interrompido
              </>
            ) : falhou ? (
              <>
                <Ic n="xc" className="st perigo" />
                Falhou
              </>
            ) : (
              <>
                <Ic n="giro" className="st atencao gira" />
                Em preparo
              </>
            )}
            <span className="suave p" style={{ fontWeight: 400 }}>
              {feitas} de {n} passos
            </span>
            <div className="barra direita" style={{ width: 160 }}>
              <i style={{ width: `${n ? (feitas / n) * 100 : 0}%` }} />
            </div>
          </div>
          {etapas.map((e) => (
            <div key={e.id} className="item compacto">
              <St e={e.estado} />
              <div className="corpo">
                <span className="tit">{e.nome}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="p suave" style={{ marginTop: 12 }} data-tour="entrega.registros">
          Quer ver os registros? <a href={`#/atividade/${encodeURIComponent(r.id)}`}>Abrir a execução #{r.id}</a>.
        </p>
      </>
    );
  }

  const nota = en.caminho || null;
  const tipoNome = (TIPOS_ENTREGA[en.tipo] || TIPOS_ENTREGA.resposta!)[0]
    .split(" ")
    .map((w) => w.replace(/s$/, ""))
    .join(" ");
  const fluxo = String(r.fluxo || "");
  const modelo = String(r.modelo || "");
  const u = usoDaExecucao(r);
  const dom = dominioDa(r, en);

  const aprovar = () => {
    const item = itemDe(String(r.id));
    if (!item) return;
    if (item.sit === "interrompida") {
      rodarDeNovo(item).then(
        (n) => {
          avisar("Rodando de novo com esta decisão. Aviso quando estiver pronto.");
          if (n?.id) ir("entregas/" + n.id);
        },
        (e) => avisar(String(e.message), { erro: true }),
      );
      return;
    }
    aprovarItem(item).then(
      (editou) => avisar(editou ? "Aprovado, com a sua edição. O Claude segue de onde parou." : "Aprovado. O Claude segue de onde parou."),
      (e) => avisar(String(e.message), { erro: true }),
    );
  };
  const refazer = () => {
    const t = ajuste.trim();
    if (!t) {
      campo.current?.focus();
      return;
    }
    setEnviando(true);
    pedirAjuste(r, t).then(
      (n) => {
        avisar("Pedido de ajuste enviado. Aviso quando estiver pronto.");
        if (n?.id) ir("entregas/" + n.id);
      },
      (err) => {
        setEnviando(false);
        avisar(`O ajuste não chegou ao Claude: ${err?.message || "a ponte recusou."}`, { erro: true, duracao: 6000 });
      },
    );
  };
  const deNovo = () =>
    reexecutar(String(r.id)).then(
      (n) => {
        avisar("Tentando de novo. Aviso quando estiver pronto.");
        if (n?.id) ir("entregas/" + n.id);
      },
      (e) => avisar(`Não deu para tentar de novo: ${e?.message || "a ponte recusou."}`, { erro: true }),
    );

  return (
    <>
      <div className="titulo-pag en-cab">
        <div data-tour="entrega.cabecalho">
          <span className={`rotulo en-tipo ${en.tipo || ""}`}>
            <Ic n={icTipo(en.tipo)} />
            {tipoNome}
          </span>
          <h1>{en.titulo}</h1>
          <p className="suave">
            {en.resumo} · {ha(en.quando)}
          </p>
        </div>
        <div className="acoes" data-tour="entrega.onde">
          {en.tipo === "problema" ? (
            <button className="btn" id="en-denovo" onClick={deNovo}>
              <Ic n="repetir" />
              Tentar de novo
            </button>
          ) : null}
          {(Array.isArray(en.onde) ? en.onde : []).map(([nome, rota]: [string, string], k: number) => (
            <a key={k} className={`btn ${k ? "" : "pri"}`} href={`#/${String(rota).replace(/^#?\/?/, "")}`}>
              {k ? <Ic n="file" /> : null}
              {nome}
            </a>
          ))}
        </div>
      </div>
      <AvisoDaDecisao r={r} aoAprovar={aprovar} />
      <div className="colunas">
        <div className="pilha">
          {en.artefato ? (
            <section className="caixa en-art" data-tour="entrega.artefato">
              <ArtefatoEmbutido art={String(en.artefato)} />
            </section>
          ) : null}
          <article className="caixa" data-tour="entrega.doc">
            <Html className="mem-md en-doc" id="en-doc" html={doc} />
          </article>
        </div>
        <aside className="lateral">
          <section data-tour="entrega.ajuste">
            <h3>Não era bem isso?</h3>
            <textarea ref={campo} className="entrada" id="en-ajuste" rows={3} placeholder="Diga o que mudar: mais curto, outro dia, incluir…" value={ajuste} onChange={(e) => setAjuste(e.target.value)} />
            <button className="btn" id="en-refazer" style={{ marginTop: 8 }} disabled={enviando} onClick={refazer}>
              <Ic n="sparkle" />
              Pedir ajuste
            </button>
          </section>
          <section data-tour="entrega.como">
            <h3>Como foi feito</h3>
            <dl className="pares" id="en-como">
              {dom && doms.some((d) => d.id === dom) ? (
                <>
                  <dt>Domínio</dt>
                  <dd>
                    <PilulaDominio id={dom} lista={doms} />
                  </dd>
                </>
              ) : null}
              <dt>Quem fez</dt>
              <dd>{fluxo.startsWith("/") ? <a href={`#/skills/${encodeURIComponent(fluxo.slice(1))}`}>{fluxo}</a> : fluxo || "pedido seu"}</dd>
              <dt>Por quê</dt>
              <dd>{ORIGEM[r.gatilho] || r.gatilho || ""}</dd>
              {modelo ? (
                <>
                  <dt>Modelo</dt>
                  <dd>
                    <i className={`bolinha ${modelo.toLowerCase()}`} /> {modelo}
                  </dd>
                </>
              ) : null}
              <dt>Levou</dt>
              <dd>{r.fim ? dur(r) : "em andamento"}</dd>
              <dt>Usou do plano</dt>
              <dd className="mono" title={u.titulo}>
                {u.txt}
                {u.txt !== "—" ? <span className="suave"> da semana</span> : null}
              </dd>
            </dl>
            <details className="en-etapas" id="en-etapas">
              <summary>
                Os passos ({feitas} de {etapas.length})
              </summary>
              <ul className="mini-lista" id="en-passos">
                {etapas.length ? (
                  etapas.map((e) => (
                    <li key={e.id}>
                      <St e={e.estado} />
                      <span>{e.nome}</span>
                    </li>
                  ))
                ) : (
                  <li className="suave p">Sem passos registrados.</li>
                )}
              </ul>
            </details>
            <p className="p" style={{ marginTop: 8 }}>
              <a href={`#/atividade/${encodeURIComponent(r.id)}`}>Ver o passo a passo (execução #{r.id})</a>
            </p>
          </section>
          {nota ? (
            <section data-tour="entrega.nota">
              <h3>No cofre</h3>
              <p className="p suave">Esta entrega também é uma nota da Memória, ligada às notas que ela cita.</p>
              <a className="btn p" href={`#/memoria/${nota}`} style={{ marginTop: 8 }}>
                <Ic n="book" />
                Abrir como nota
              </a>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

/** A faixa "Falta o seu ok" (ou a decisão que você tomou), acima do resultado. */
function AvisoDaDecisao({ r, aoAprovar }: { r: Qualquer; aoAprovar: () => void }) {
  const parada = esperaOk(r) ? etapaParada(r) : null;
  const ok = (r.etapas || []).find((x: Qualquer) => x.aprova);
  const caiu = r.estado === "interrompida";
  const nota = r.decisao?.nota && !/^decisão tomada antes/.test(r.decisao.nota) ? ` Sua nota: “${r.decisao.nota}”.` : "";
  let conteudo = null;
  if (parada)
    conteudo = (
      <div className="aviso feito aprov">
        <Ic n="relc" className="st feito" />
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <b>Falta o seu ok: {parada.aprova}</b>
          <div className="p suave">
            {caiu ? "A ponte reiniciou enquanto o Claude esperava você. Nada foi feito fora do LifeOS; aprovar roda de novo com esta decisão." : "O resultado acima já está pronto. Isto é o que o Claude quer fazer fora do LifeOS; nada foi feito ainda."}
          </div>
        </div>
        <div className="acoes">
          <a className="btn" href={`#/aprovacoes/${encodeURIComponent(r.id)}`}>
            Revisar
          </a>
          <button className="btn ok" id="en-aprovar" onClick={aoAprovar}>
            <Ic n="check" />
            {caiu ? "Rodar de novo com esta decisão" : "Aprovar"}
          </button>
        </div>
      </div>
    );
  else if (r.decisao?.tipo === "aprovado")
    conteudo = (
      <div className="aviso" id="en-decisao">
        <Ic n="okc" className="st sucesso" />
        <div>
          Você aprovou{r.decisao.editado ? ", com a sua edição" : ""}: <b>{ok?.aprova || ""}</b>
          {r.estado === "feito" ? ". Já foi feito." : r.estado === "interrompida" ? ". A ponte reiniciou antes de terminar." : r.estado === "erro" ? ". Não deu para terminar." : ". O Claude está fazendo agora."}
          {nota}
        </div>
      </div>
    );
  else if (r.decisao?.tipo === "recusado")
    conteudo = (
      <div className="aviso" id="en-decisao">
        <Ic n="parc" className="st neutro" />
        <div>
          Você recusou: <b>{ok?.aprova || ""}</b>. Nada foi feito fora do LifeOS.{nota}
        </div>
      </div>
    );
  return (
    <div id="en-aviso" data-tour="entrega.ok" style={conteudo ? { marginBottom: 16 } : undefined}>
      {conteudo}
    </div>
  );
}

/** O artefato embutido, da origem isolada (`/v/:slug/:n`), numa caixa sem acesso ao app. */
function ArtefatoEmbutido({ art }: { art: string }) {
  const [slug, versao] = art.split("@");
  const fatia = loja.estado?.artefatos;
  const item = Array.isArray(fatia?.itens) ? fatia.itens.find((a: Qualquer) => a?.id === slug || a?.slug === slug) : null;
  const n = Number(versao) || item?.versoes?.[item.versoes.length - 1]?.n;
  const tema = document.documentElement.dataset.tema || "escuro";
  if (!fatia?.origem || !slug || !n) return <p className="p suave caixa-corpo">O artefato {slug} não está disponível agora.</p>;
  return <iframe className="art-frame" data-art={slug} src={`${fatia.origem}/v/${encodeURIComponent(slug)}/${n}?tema=${encodeURIComponent(tema)}`} sandbox="allow-scripts" referrerPolicy="no-referrer" title="O artefato" />;
}

