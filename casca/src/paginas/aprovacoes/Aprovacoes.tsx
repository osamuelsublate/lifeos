// Aprovações: o que uma ROTINA automática (ou uma tarefa delegada) preparou e parou para você revisar antes de agir fora
// do LifeOS, no molde de Pull Requests: a lista Pendentes/Resolvidas e a página de revisão de cada uma (conversa, o que
// vai acontecer, sua decisão). O que você mesmo pede ou clica vale na hora. A mesma tela de
// paginas/aprovacoes.js, da casca antiga em React: a decisão é `POST /api/aprovacoes/:id` (`{ decisao, entradaEditada?,
// nota?, resposta? }`), e o rascunho sai da `entrada` da ferramenta (inclusive a alteração no banco de um app).
import { useAvisos } from "@lifeos/ui";
import { Fragment, useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import type { PropsDaPagina } from "../../rotas.ts";
import { ha, Ic, ir, St, usoDaExecucao } from "../entregas/comum.tsx";
import { pedir, pedirAjuste, reexecutar, useTrabalho, type Qualquer } from "../entregas/trabalho.ts";
import { ponte } from "../../ponte.ts";
import {
  aCaminho,
  aprovar,
  buscar,
  camposDe,
  entradaEditada,
  etapaAprov,
  etapaDa,
  gatilhoTxt,
  guardarEdicao,
  itemDe,
  linhasDe,
  numerosDaSemana,
  pendentes,
  recusar,
  REGRAS,
  resolvidas,
  rodarDeNovo,
  rotaDe,
  valoresEditados,
  type CampoDoRascunho,
  type Item,
  type Situacao,
} from "./modelo.ts";

const SIT: Record<Situacao, [string, string, string]> = {
  pendente: ["relc", "feito", "Aguardando você"],
  aprovado: ["okc", "sucesso", "Aprovada"],
  recusado: ["xc", "perigo", "Recusada"],
  cancelada: ["parc", "neutro", "Cancelada"],
  acaminho: ["giro", "atencao", "A caminho"],
  interrompida: ["parc", "atencao", "Interrompida: espera você"],
};
const semTecnico = (l: string) => !/^(\$|mcp__|cron|conector:)/.test(l);
/** Os ajustes pedidos nesta sessão (execução → os pedidos), para a conversa da revisão. */
const AJUSTES = new Map<string, Array<{ txt: string; quando: number; exec: Qualquer }>>();
const respostaTxt = (r: Qualquer) => {
  const a = r?.answers ?? r;
  return a && typeof a === "object" ? Object.values(a).filter((v) => typeof v === "string").join(" · ") : typeof a === "string" ? a : "";
};

// ------------------------------------------------------------------ lista
export function PaginaAprovacoes(_: PropsDaPagina) {
  useTrabalho();
  const avisar = useAvisos();
  const [aba, setAba] = useState<"pendentes" | "resolvidas">("pendentes");
  const [tipo, setTipo] = useState("");
  const [q, setQ] = useState("");
  const pend = pendentes();
  const res = resolvidas();
  const ql = q.trim().toLowerCase();
  const vis = (aba === "pendentes" ? pend : res).filter((x) => (!tipo || x.desc.tipo === tipo) && (!ql || `${x.acao} ${x.fluxo} ${x.exec} ${x.desc.conector}`.toLowerCase().includes(ql)));
  const n = numerosDaSemana();
  const caminho = aCaminho();
  const falhou = (e: Qualquer) => avisar(String(e?.message || "A decisão não foi registrada."), { erro: true });
  const agir = (x: Item, a: "aprovar" | "rodar" | "recusar") => {
    if (a === "aprovar")
      aprovar(x).then(
        (ed) =>
          avisar(
            <>
              Aprovado{ed ? ", com a sua edição" : ""}: {x.acao}. O Claude segue em <a href={`#/atividade/${encodeURIComponent(x.exec)}`}>#{x.exec}</a>
            </>,
          ),
        falhou,
      );
    else if (a === "rodar")
      rodarDeNovo(x).then(
        (nova) =>
          avisar(
            <>
              Rodando de novo com esta decisão: {x.acao}. {nova?.id ? <a href={`#/entregas/${encodeURIComponent(nova.id)}`}>acompanhar</a> : null}
            </>,
          ),
        falhou,
      );
    else recusar(x).then(() => avisar(`Recusado: ${x.acao}. Nada foi feito.`), falhou);
  };
  const linha = (x: Item) => {
    const [ic, cls] = SIT[x.sit] || SIT.pendente;
    const a = x.desc;
    const p = x.sit === "pendente" || x.sit === "interrompida";
    return (
      <div key={x.chave} className="item aprov-item">
        <Ic n={ic} className={"st " + cls} />
        <div className="corpo">
          <a className="tit" href={`#/${rotaDe(x)}`}>
            {x.acao}
          </a>
          <div className="meta">
            <span className={`rotulo ${a.cls}`}>
              <Ic n={a.ic} />
              {a.acao}
            </span>
            <span>
              #{x.exec} · <b>{x.fluxo}</b> preparou {ha(x.criada)}
            </span>
            <span>{gatilhoTxt(x.gatilho)}</span>
            <span>{a.conector}</span>
            {x.sit === "interrompida" ? <span className="rotulo atencao">a ponte reiniciou</span> : null}
            {!p && x.editado ? <span className="rotulo">você editou antes</span> : null}
          </div>
        </div>
        <div className="fim">
          {p ? (
            <>
              <button className="btn p" data-a="recusar" onClick={() => agir(x, "recusar")}>
                Recusar
              </button>
              {x.tipo === "pergunta" ? (
                <a className="btn p ok" href={`#/${rotaDe(x)}`}>
                  <Ic n="ajuda" />
                  Responder
                </a>
              ) : x.sit === "interrompida" ? (
                <button className="btn p ok" data-a="rodar" onClick={() => agir(x, "rodar")}>
                  <Ic n="repetir" />
                  Rodar de novo
                </button>
              ) : (
                <button className="btn p ok" data-a="aprovar" onClick={() => agir(x, "aprovar")}>
                  <Ic n="check" />
                  Aprovar
                </button>
              )}
            </>
          ) : (
            <span>
              {x.sit === "aprovado" ? (x.tipo === "pergunta" ? "você respondeu" : "você aprovou") : "você recusou"} {x.decidida ? ha(x.decidida) : ""}
            </span>
          )}
        </div>
      </div>
    );
  };
  return (
    <>
      <div className="titulo-pag hoje-topo">
        <div data-tour="aprov.titulo">
          <h1>Aprovações</h1>
          <p className="suave">O que uma rotina automática (ou uma tarefa que você delegou) preparou e parou para você revisar. O que você mesmo pede ou clica vale na hora.</p>
        </div>
      </div>
      <div className="colunas">
        <div>
          <div className="filtros" data-tour="aprov.filtros">
            <label className="campo" data-tour="aprov.busca">
              <Ic n="search" />
              <input id="ap-q" placeholder="Filtrar aprovações" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="seg" id="ap-tipo" data-tour="aprov.tipo">
              {(
                [
                  ["", "Tudo", ""],
                  ["enviar", "Enviar", "mail"],
                  ["pagar", "Pagar", "wallet"],
                  ["agendar", "Agendar", "calendar"],
                  ["publicar", "Publicar", "globe"],
                ] as const
              ).map(([t, nome, ic]) => (
                <button key={t} data-t={t} className={tipo === t ? "on" : undefined} onClick={() => setTipo(t)}>
                  {ic ? <Ic n={ic} /> : null}
                  {nome}
                </button>
              ))}
            </div>
          </div>
          <div className="caixa" data-tour="aprov.lista">
            <div className="caixa-cab hoje-cab" id="ap-cab" data-tour="aprov.abas">
              <button className={aba === "pendentes" ? "on" : ""} data-aba="pendentes" onClick={() => setAba("pendentes")}>
                <Ic n="relc" />
                {pend.length} Pendentes
              </button>
              <button className={aba === "resolvidas" ? "on" : ""} data-aba="resolvidas" onClick={() => setAba("resolvidas")}>
                <Ic n="check" />
                {res.length} Resolvidas
              </button>
            </div>
            <div id="ap-lista">
              {vis.length ? (
                vis.map(linha)
              ) : tipo || ql ? (
                <div className="vazio">
                  <Ic n="search" />
                  <h3>Nenhuma aprovação</h3>
                  <p>Nada bate com esse filtro.</p>
                </div>
              ) : aba === "pendentes" ? (
                <div className="vazio">
                  <Ic n="okc" className="aprov-ok" />
                  <h3>Nada esperando você</h3>
                  <p>O Claude não tem nenhuma ação parada. Quando uma rotina automática (ou uma tarefa que você delegou) precisar enviar, agendar ou pagar algo fora do LifeOS, ela para e avisa aqui. O que você mesmo pede ou clica vale na hora.</p>
                  <button className="btn" data-aba="resolvidas" onClick={() => setAba("resolvidas")}>
                    Ver as resolvidas
                  </button>
                </div>
              ) : (
                <div className="vazio">
                  <Ic n="inbox" />
                  <h3>Nenhuma decisão ainda</h3>
                  <p>O que você aprovar ou recusar fica guardado aqui.</p>
                </div>
              )}
            </div>
          </div>
        </div>
        <aside className="lateral">
          <section data-tour="aprov.regra">
            <h3>
              <Ic n="shield" />A regra de ouro
            </h3>
            <p className="p suave">O Claude nunca age fora do LifeOS sem você. Ler e anotar é livre. Quando uma rotina automática (ou uma tarefa que você delegou) quer enviar, agendar ou pagar, ela para aqui; o que você mesmo pede ou clica já é o seu ok.</p>
            <ul className="aprov-regras">
              {REGRAS.map(([nome, regra, c]) => (
                <li key={nome}>
                  <span>{nome}</span>
                  <span className={`rotulo ${c}`}>{regra}</span>
                </li>
              ))}
            </ul>
            <a className="p" href="#/config">
              Mudar as permissões
            </a>
          </section>
          <section data-tour="aprov.caminho">
            <h3>A caminho</h3>
            <ul className="mini-lista" id="ap-caminho">
              {caminho.length ? (
                caminho.map((r) => (
                  <li key={r.id}>
                    <St e={r.estado} />
                    <span>
                      <a href={`#/atividade/${encodeURIComponent(r.id)}`}>{etapaAprov(r)?.aprova}</a>
                    </span>
                    <small>#{r.id}</small>
                  </li>
                ))
              ) : (
                <li className="suave p">Nenhuma execução em andamento vai pedir aprovação.</li>
              )}
            </ul>
          </section>
          <section data-tour="aprov.numeros">
            <h3>Nos últimos 7 dias</h3>
            <dl className="pares" id="ap-num">
              <dt>Aprovadas</dt>
              <dd>{n.aprovadas}</dd>
              <dt>Editadas antes de aprovar</dt>
              <dd>{n.editadas}</dd>
              <dt>Recusadas</dt>
              <dd>{n.recusadas}</dd>
              <dt>Tempo médio até decidir</dt>
              <dd>{n.tempo}</dd>
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ uma aprovação (a revisão)
export function PaginaAprovacao({ params, trilha }: PropsDaPagina) {
  useTrabalho();
  const id = String(params.id ?? "");
  const [busca, setBusca] = useState<"buscando" | "feita">(() => {
    const x = itemDe(id);
    return x && x.r ? "feita" : "buscando";
  });
  useEffect(() => {
    trilha([`#${id}`]);
    const x = itemDe(id);
    if (x && x.r) return;
    let vivo = true;
    void buscar(id).then(() => vivo && setBusca("feita"));
    return () => {
      vivo = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const item = itemDe(id);
  if (item && (item.r || busca === "feita")) return <Revisao inicial={item} />;
  if (busca === "buscando")
    return (
      <div className="caixa">
        <div className="vazio">
          <Ic n="giro" className="gira" />
          <h3>Abrindo a aprovação…</h3>
        </div>
      </div>
    );
  return (
    <div className="caixa" data-tour="rev.vazia">
      <div className="vazio">
        <Ic n="search" />
        <h3>Não há aprovação na execução #{id}</h3>
        <p>Essa execução não existe, ou não precisa agir fora do LifeOS (então não para para pedir o seu ok).</p>
        <a className="btn" href="#/aprovacoes">
          Ver as aprovações
        </a>
      </div>
    </div>
  );
}

function Revisao({ inicial }: { inicial: Item }) {
  const avisar = useAvisos();
  const chave = inicial.ap ? inicial.ap.id : inicial.exec;
  const x = itemDe(chave) || inicial;
  const [aba, setAba] = useState<"conversa" | "efeito">("conversa");
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState<Record<string, string>>(() => ({ ...valoresEditados(inicial.exec) }));
  const [escolhas, setEscolhas] = useState<Record<number, string[]>>({});
  const [outras, setOutras] = useState<Record<number, string>>({});
  const [comentario, setComentario] = useState("");
  const [, setAjustes] = useState(0);
  const caixa = useRef<HTMLElement>(null);
  const apertado = useRef(false);
  const publicar = inicial.tipo === "publicar";
  const pergunta = inicial.tipo === "pergunta";
  const slug = publicar ? x.entrada.slug || "" : "";
  const notaDoArtefato = slug ? `artefatos/${slug}/artefato.md` : "artefatos";

  useEffect(() => {
    const desce = () => (apertado.current = true);
    const sobe = () => (apertado.current = false);
    document.addEventListener("pointerdown", desce, true);
    document.addEventListener("pointerup", sobe, true);
    return () => {
      document.removeEventListener("pointerdown", desce, true);
      document.removeEventListener("pointerup", sobe, true);
    };
  }, []);

  const r = x.r;
  const a = x.desc;
  const s: Situacao = x.sit || "aprovado";
  const [ic, cls, nome0] = SIT[s] || SIT.aprovado;
  const nome = pergunta && s === "aprovado" ? "Respondida" : nome0;
  const pendente = s === "pendente" || s === "interrompida";
  const etapas: Qualquer[] = r?.etapas || [];
  const e = etapaDa(x);
  const idx = e ? etapas.indexOf(e) : etapas.length;
  const editada = pendente ? entradaEditada(x) : x.entradaEditada;
  const editaveis = !publicar && !pergunta && camposDe(x.entrada).some((c) => !c.fixo);

  /** Fecha a edição e guarda o que mudou (com o botão do mouse apertado, espera o clique: o botão não sai de baixo dele). */
  const fecharEdicao = () => {
    const fechar = () => {
      setEditando(false);
      if (guardarEdicao(itemDe(chave) || x, valores) && pendente) avisar("Texto atualizado. É esta versão que vale se você aprovar.");
    };
    if (apertado.current) document.addEventListener("click", () => setTimeout(fechar, 0), { once: true });
    else fechar();
  };
  const aoSairDaCaixa = (ev: FocusEvent) => {
    if (!editando || (ev.relatedTarget && caixa.current?.contains(ev.relatedTarget as Node))) return;
    fecharEdicao();
  };

  const campoEl = (c: CampoDoRascunho, editar: boolean, v: Record<string, string>): ReactNode => {
    const valor = !c.fixo && Object.hasOwn(v, c.id) ? v[c.id]! : c.valor;
    if (!editar || c.fixo)
      return c.grupo === "lista" ? (
        <ul className="aprov-lista">
          {String(valor)
            .split("\n")
            .filter(Boolean)
            .map((l, k) => (
              <li key={k}>{l}</li>
            ))}
        </ul>
      ) : (
        valor
      );
    const linhas = Math.min(14, Math.max(2, String(valor).split("\n").length + 1));
    const mudar = (t: string) => setValores((o) => ({ ...o, [c.id]: t }));
    return c.multi ? (
      <textarea className="entrada" data-campo={c.id} rows={linhas} aria-label={c.rotulo} value={valor} onChange={(ev) => mudar(ev.target.value)} />
    ) : (
      <input className="entrada" data-campo={c.id} aria-label={c.rotulo} value={valor} onChange={(ev) => mudar(ev.target.value)} />
    );
  };
  const rascunho = (editar: boolean, entrada: Qualquer, v: Record<string, string>, comId = false): ReactNode => {
    if (pergunta) return perguntaEl();
    const cs = camposDe(entrada, { fixo: publicar });
    if (!cs.length) return <p className="suave">{x.acao}</p>;
    const env = cs.filter((c) => c.grupo === "envelope");
    const dados = cs.filter((c) => c.grupo === "dados" || c.grupo === "pares" || c.grupo === "lista");
    const corpo = cs.filter((c) => c.grupo === "corpo");
    const dl = (lst: CampoDoRascunho[], classe: string) =>
      lst.length ? (
        <dl className={`aprov-pares ${classe}`}>
          {lst.map((c) => (
            <Fragment key={c.id}>
              <dt>{c.rotulo}</dt>
              <dd>{campoEl(c, editar, v)}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null;
    return (
      <>
        {dl(env, corpo.length || dados.length ? "aprov-env" : "")}
        {dl(dados, corpo.length ? "aprov-env" : "")}
        {corpo.map((c, k) =>
          editar && !c.fixo ? (
            <div key={c.id} className="aprov-corpo">
              {campoEl(c, true, v)}
            </div>
          ) : (
            <pre key={c.id} className="rascunho aprov-texto" id={comId && k === 0 ? "ap-rasc" : undefined}>
              {!c.fixo && Object.hasOwn(v, c.id) ? v[c.id] : c.valor}
            </pre>
          ),
        )}
      </>
    );
  };
  function perguntaEl() {
    const qs: Qualquer[] = Array.isArray(x.entrada.questions) ? x.entrada.questions : [];
    if (!qs.length) return <p>{x.acao}</p>;
    return (
      <>
        {qs.map((q, i) => (
          <div key={i} className="aprov-perg">
            <p>
              {q.header ? (
                <>
                  <span className="rotulo">{q.header}</span>{" "}
                </>
              ) : null}
              <b>{q.question || ""}</b>
              {q.multiSelect ? <span className="suave p"> (pode marcar mais de uma)</span> : null}
            </p>
            <div className="aprov-opcoes">
              {(q.options || []).map((o: Qualquer, j: number) => (
                <button
                  key={j}
                  className={`btn p ${(escolhas[i] || []).includes(o.label) ? "on" : ""}`}
                  data-op={`${i}:${j}`}
                  disabled={!pendente}
                  title={o.description || ""}
                  onClick={() =>
                    setEscolhas((es) => {
                      const ja = es[i] || [];
                      return { ...es, [i]: q.multiSelect ? (ja.includes(o.label) ? ja.filter((l) => l !== o.label) : [...ja, o.label]) : [o.label] };
                    })
                  }
                >
                  {o.label}
                </button>
              ))}
            </div>
            {pendente ? <input className="entrada" data-outra={i} placeholder="Ou escreva a sua resposta" aria-label="Outra resposta" value={outras[i] || ""} onChange={(ev) => setOutras((o) => ({ ...o, [i]: ev.target.value }))} /> : null}
          </div>
        ))}
        {!pendente && x.resposta ? (
          <p className="p" style={{ marginTop: 8 }}>
            <Ic n="check" /> você respondeu: <b>{respostaTxt(x.resposta)}</b>
          </p>
        ) : null}
      </>
    );
  }

  // ---- as ações
  const falhou = (err: Qualquer) => avisar(String(err?.message || "A decisão não foi registrada."), { erro: true });
  const guardarSeEditando = () => {
    if (editando) {
      setEditando(false);
      guardarEdicao(x, valores);
    }
  };
  const acao = (qual: string) => {
    const nota = comentario.trim();
    if (qual === "aprovar") {
      guardarSeEditando();
      aprovar(itemDe(chave) || x).then((ed) => avisar(ed ? "Aprovado, com a sua edição. O Claude segue de onde parou." : "Aprovado. O Claude segue de onde parou."), falhou);
    } else if (qual === "responder") {
      const qs: Qualquer[] = x.entrada.questions || [];
      const answers: Record<string, string> = {};
      qs.forEach((q, i) => {
        const v = (outras[i] || "").trim() || (escolhas[i] || []).join(", ");
        if (v) answers[q.question || `pergunta ${i + 1}`] = v;
      });
      if (Object.keys(answers).length < qs.length) {
        avisar("Escolha uma opção (ou escreva a resposta) em cada pergunta.");
        return;
      }
      aprovar(x, { resposta: { answers } }).then(() => avisar("Respondido. A rotina segue de onde parou."), falhou);
    } else if (qual === "recusar") {
      recusar(x, nota ? { nota } : {}).then(() => avisar(nota ? "Recusado, com a sua nota. Nada foi feito fora do LifeOS." : "Recusado. Nada foi feito fora do LifeOS."), falhou);
    } else if (qual === "rodar") {
      guardarSeEditando();
      rodarDeNovo(itemDe(chave) || x, nota ? { nota } : {}).then((n) => {
        avisar("Rodando de novo com esta decisão. Aviso quando estiver pronto.");
        if (n?.id) ir("entregas/" + n.id);
      }, falhou);
    } else if (qual === "editar") {
      setAba("conversa");
      setValores({ ...valoresEditados(x.exec) });
      setEditando(true);
      setTimeout(() => (caixa.current?.querySelector<HTMLElement>("#ap-rasc-c textarea[data-campo]") || caixa.current?.querySelector<HTMLElement>("#ap-rasc-c [data-campo]"))?.focus(), 0);
    } else if (qual === "ajuste") {
      if (!nota) {
        document.querySelector<HTMLTextAreaElement>("#ap-coment")?.focus();
        avisar("Escreva o que o Claude deve ajustar.");
        return;
      }
      const feito = (n: Qualquer) => {
        if (!n?.id) return;
        (AJUSTES.get(x.exec) || AJUSTES.set(x.exec, []).get(x.exec)!).push({ txt: nota, quando: Date.now(), exec: n });
        setComentario("");
        setAjustes((k) => k + 1);
        avisar(
          <>
            Ajuste pedido ao Claude · <a href={`#/entregas/${encodeURIComponent(n.id)}`}>acompanhar</a>
          </>,
        );
      };
      // a mesma skill de novo, com a mesma origem (o que veio de uma rotina para de novo aqui); a aprovação continua pendente
      if (r?.entrega) pedirAjuste(r, nota).then(feito, (err) => avisar(`O ajuste não chegou ao Claude: ${err?.message || "a ponte recusou."}`, { erro: true, duracao: 6000 }));
      else
        void pedir(`${x.fluxo.startsWith("/") ? x.fluxo : x.titulo} ${nota}`, { modelo: String(r?.modelo || "").toLowerCase() || undefined, origem: r?.origem || "rotina" }).then(feito);
    } else if (qual === "refazer") {
      reexecutar(x.exec).then((n) => {
        avisar("Tentando de novo. Aviso quando o resultado estiver pronto.");
        if (n?.id) ir("entregas/" + n.id);
      }, falhou);
    }
  };

  // ---- conversa: antes do rascunho
  const g = x.gatilho;
  const antes = etapas.slice(0, idx).filter((y) => y.estado === "feito");
  // ---- depois do rascunho
  const nota = x.nota && !/^decisão tomada antes/.test(x.nota) ? x.nota : null;
  const depoisDoOk = etapas.slice(idx + 1).filter((y) => y.estado !== "fila");
  // ---- "o que vai acontecer"
  const resto = etapas.filter((y, k) => y !== e && (k > idx || ((y.estado === "fila" || y.estado === "rodando") && !(pendente && y.estado === "rodando" && pergunta))));
  const fora = resto.flatMap((y) => (y.log || y.linhas || []).filter((l: string) => !l.startsWith("+ ") && !l.startsWith("conector:")));
  const mem = [...new Set([...resto.flatMap((y) => (y.log || y.linhas || []).filter((l: string) => l.startsWith("+ ")).map((l: string) => l.slice(2))), ...(a.memoria || []), ...(r?.entrega?.caminho ? [r.entrega.caminho] : [])])];
  const orig = linhasDe(x.entrada);
  const nova = editada ? linhasDe(editada) : null;
  const uso = r ? usoDaExecucao(r) : null;
  const verbo =
    s === "interrompida" ? (
      <>
        <Ic n="repetir" />
        Rodar de novo com esta decisão
      </>
    ) : pergunta ? (
      <>
        <Ic n="check" />
        Responder
      </>
    ) : (
      <>
        <Ic n="check" />
        Aprovar e {a.verbo}
      </>
    );

  return (
    <>
      <div className="titulo-pag hoje-topo" data-tour="rev.titulo">
        <h1>
          <span id="ap-tit">{x.acao}</span> <span className="n">#{x.exec}</span>
        </h1>
        <div className="acoes">
          <a className="btn" href="#/aprovacoes">
            <Ic n="arrowleft" />
            Todas
          </a>
        </div>
      </div>
      <div className="linha-flex quebra hoje-sub" data-tour="rev.estado">
        <span id="ap-estado">
          <span className={`estado ${cls === "neutro" ? "" : cls}`}>
            <Ic n={ic} />
            {nome}
          </span>
        </span>
        <span className="suave" id="ap-sub">
          <b style={{ color: "var(--fg)" }}>Claude</b>{" "}
          {pergunta ? (
            "perguntou numa rotina"
          ) : (
            <>
              quer {a.acao.toLowerCase()} pelo <b style={{ color: "var(--fg)" }}>{a.conector}</b>
            </>
          )}{" "}
          · preparado por <a href={`#/atividade/${encodeURIComponent(x.exec)}`}>{x.fluxo}</a> {ha(x.criada)}
        </span>
      </div>
      <nav className="abas internas" id="ap-abas" data-tour="rev.abas">
        <button className={aba === "conversa" ? "on" : ""} data-aba="conversa" onClick={() => setAba("conversa")}>
          <Ic n="calchat" />
          Conversa
        </button>
        <button className={aba === "efeito" ? "on" : ""} data-aba="efeito" onClick={() => setAba("efeito")}>
          <Ic n="olho" />O que vai acontecer
        </button>
        <a href={`#/atividade/${encodeURIComponent(x.exec)}`}>
          <Ic n="fluxo" />
          Pipeline e registros
        </a>
      </nav>
      <div className="colunas">
        <div>
          <div id="ap-conversa" className="pilha" hidden={aba !== "conversa"}>
            <ol className="tempo hoje-tempo" id="ap-antes" data-tour="rev.conversa">
              <li>
                <span className="marca-t">
                  <Ic n={g === "rotina" ? "clock" : g === "tarefa" ? "calcheck" : "user"} />
                </span>
                <div className="txt">
                  <b>{g === "rotina" ? "Rotina agendada" : g === "tarefa" ? "Uma tarefa" : "Você"}</b> {g === "rotina" || g === "tarefa" ? "disparou" : "pediu"} <a href={`#/atividade/${encodeURIComponent(x.exec)}`}>{x.titulo}</a>{" "}
                  <span className="p fraco">· {ha(r?.inicio || x.criada)}</span>
                </div>
              </li>
              {antes.map((y) => {
                const det = (y.linhas || []).filter(semTecnico).join(" · ");
                return (
                  <li key={y.id} className="aprov-mini">
                    <span className="marca-t">
                      <Ic n="check" />
                    </span>
                    <div className="txt">
                      <b>Claude</b> · {y.nome}
                      {det ? (
                        <>
                          : <span>{det.replace(/^\+ /, "gravou ")}</span>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
            <section className={`caixa aprov-rasc${editando ? " editando" : ""}`} id="ap-rasc-caixa" data-tour="rev.rascunho" ref={caixa} onBlur={aoSairDaCaixa}>
              <div className="caixa-cab hoje-autor">
                <span className="avatar p claude">
                  <Ic n="sparkle" />
                </span>
                {pergunta ? "O Claude perguntou" : "O Claude preparou"}
                <span className={`rotulo ${a.cls} direita`}>
                  <Ic n={a.ic} />
                  {a.acao}
                </span>
              </div>
              <div className="caixa-corpo" id="ap-rasc-c">
                {editando ? rascunho(true, x.entrada, valores) : rascunho(false, pendente ? x.entrada : x.entradaEditada || x.entrada, pendente ? valoresEditados(x.exec) : {}, true)}
                {!editando && (pendente ? editada : x.editado) ? (
                  <p className="p suave" style={{ marginTop: 8 }}>
                    <Ic n="pencil" /> Você editou este texto. A diferença está em “O que vai acontecer”.
                  </p>
                ) : null}
              </div>
            </section>
            {publicar ? (
              <section className="caixa aprov-art" data-tour="rev.artefato">
                <div className="caixa-cab">
                  <Ic n="olho" />O que quem tiver o link vai ver
                  <a className="p direita" href={`#/memoria/${notaDoArtefato}`} style={{ fontWeight: 400 }}>
                    abrir o artefato
                  </a>
                </div>
                <div id="ap-previa">
                  <PreviaPublica x={x} />
                </div>
              </section>
            ) : null}
            <ol className="tempo hoje-tempo" id="ap-depois" data-tour="rev.depois">
              {s === "pendente" ? (
                <li>
                  <span className="marca-t feito">
                    <Ic n="relc" />
                  </span>
                  <div className="txt">
                    <b>Claude</b> parou aqui. <b>{a.perm}.</b> {pergunta ? "A rotina espera a sua resposta." : "Nada foi feito ainda."}
                  </div>
                </li>
              ) : null}
              {s === "interrompida" || (r?.estado === "interrompida" && s === "aprovado") ? (
                <li>
                  <span className="marca-t atencao">
                    <Ic n="parc" />
                  </span>
                  <div className="txt">
                    <b>A ponte reiniciou</b> enquanto o Claude esperava. A espera não sobrevive ao processo: nada foi feito, e a sua decisão vale numa execução nova (“Rodar de novo com esta decisão”).
                  </div>
                </li>
              ) : null}
              {(AJUSTES.get(x.exec) || []).map((j, k) => (
                <li key={`aj${k}`}>
                  <span className="marca-t">
                    <Ic n="pencil" />
                  </span>
                  <div className="txt">
                    <b>você</b> pediu um ajuste: “{j.txt}” · o Claude está refazendo em <a href={`#/entregas/${encodeURIComponent(j.exec.id)}`}>#{j.exec.id}</a> <span className="p fraco">· {ha(j.quando)}</span>
                  </div>
                </li>
              ))}
              {s === "aprovado" ? (
                <>
                  <li>
                    <span className="marca-t sucesso">
                      <Ic n="check" />
                    </span>
                    <div className="txt">
                      <b>você</b>{" "}
                      {x.direto ? "pediu: o seu pedido já é o ok, então a etapa seguiu sem passar por Aprovações" : pergunta ? `respondeu${x.resposta ? `: “${respostaTxt(x.resposta)}”` : ""}` : `aprovou${x.editado ? " depois de editar o texto" : ""}`}
                      {nota ? ` · “${nota}”` : ""}
                      {x.decidida ? <span className="p fraco"> · {ha(x.decidida)}</span> : null}
                    </div>
                  </li>
                  {depoisDoOk.map((y) => {
                    const det = (y.linhas || []).filter(semTecnico).join(" · ");
                    return (
                      <li key={y.id} className="aprov-mini">
                        <span className="marca-t">
                          <Ic n={y.estado === "rodando" ? "giro" : y.estado === "erro" ? "x" : "check"} className={y.estado === "rodando" ? "hoje-gira" : undefined} />
                        </span>
                        <div className="txt">
                          <b>Claude</b> · {y.nome}
                          {det ? (
                            <>
                              : <span>{det.replace(/^\+ /, "gravou ")}</span>
                            </>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                  {r?.estado === "feito" ? (
                    <li>
                      <span className="marca-t sucesso">
                        <Ic n="okc" />
                      </span>
                      <div className="txt">
                        <b>Execução concluída</b> · <span title={uso?.titulo}>{uso?.txt} do limite semanal</span> · <a href={`#/atividade/${encodeURIComponent(x.exec)}`}>ver os registros</a>
                      </div>
                    </li>
                  ) : null}
                </>
              ) : s === "recusado" ? (
                <li>
                  <span className="marca-t perigo">
                    <Ic n="x" />
                  </span>
                  <div className="txt">
                    <b>você</b> recusou{nota ? `: “${nota}”` : ""}. Nada saiu do LifeOS e a execução foi encerrada{x.decidida ? <span className="p fraco"> · {ha(x.decidida)}</span> : null}
                  </div>
                </li>
              ) : s === "cancelada" ? (
                <li>
                  <span className="marca-t">
                    <Ic n="parc" />
                  </span>
                  <div className="txt">A execução foi cancelada antes da sua decisão. Nada foi feito.</div>
                </li>
              ) : s === "acaminho" ? (
                <li>
                  <span className="marca-t">
                    <Ic n="giro" className="hoje-gira" />
                  </span>
                  <div className="txt">O Claude ainda está preparando. Quando chegar nesta etapa, ele para e avisa.</div>
                </li>
              ) : null}
            </ol>
            <div id="ap-decisao" data-tour="rev.decisao">
              {pendente ? (
                <section className="caixa aprov-rev">
                  <div className="caixa-cab hoje-autor">
                    <span className="avatar p">
                      <Ic n="user" />
                    </span>
                    Sua decisão
                  </div>
                  <div className="caixa-corpo">
                    <textarea
                      className="entrada"
                      id="ap-coment"
                      rows={2}
                      placeholder={pergunta ? "Por que você não quer responder? (vai com “Recusar”)" : "Diga ao Claude o que ajustar (“Pedir ajuste”) ou por que recusa (“Recusar”)"}
                      value={comentario}
                      onChange={(ev) => setComentario(ev.target.value)}
                    />
                    <div className="aprov-botoes">
                      <button className="btn perigo" data-a="recusar" onClick={() => acao("recusar")}>
                        <Ic n="x" />
                        Recusar
                      </button>
                      {pergunta ? null : (
                        <button className="btn" data-a="ajuste" onClick={() => acao("ajuste")}>
                          <Ic n="repetir" />
                          Pedir ajuste
                        </button>
                      )}
                      {editaveis ? (
                        <button className="btn" data-a="editar" onClick={() => acao("editar")}>
                          <Ic n="pencil" />
                          Editar o texto
                        </button>
                      ) : null}
                      <button className="btn ok" data-a={s === "interrompida" ? "rodar" : pergunta ? "responder" : "aprovar"} onClick={() => acao(s === "interrompida" ? "rodar" : pergunta ? "responder" : "aprovar")}>
                        {verbo}
                      </button>
                    </div>
                    <p className="p suave">
                      {s === "interrompida"
                        ? "A ponte reiniciou enquanto esperava: “Rodar de novo” abre uma execução nova que, ao chegar aqui, segue com esta decisão (e o seu texto, se você editou). Recusar encerra sem fazer nada."
                        : pergunta
                          ? "Responder faz a rotina seguir de onde parou. Recusar encerra a execução sem fazer nada."
                          : "Aprovar faz o Claude seguir de onde parou. Recusar encerra a execução sem fazer nada."}
                    </p>
                  </div>
                </section>
              ) : s === "aprovado" && r?.estado === "interrompida" ? (
                <div className="aviso">
                  <Ic n="okc" className="st sucesso" />
                  <div>
                    <b>Aprovada por você.</b> <span className="suave">A ponte reiniciou antes de seguir.</span>
                  </div>
                  <div className="acoes">
                    <button className="btn p ok" data-a="rodar" onClick={() => acao("rodar")}>
                      <Ic n="repetir" />
                      Rodar de novo com esta decisão
                    </button>
                  </div>
                </div>
              ) : s === "aprovado" ? (
                <div className="aviso">
                  <Ic n="okc" className="st sucesso" />
                  <div>
                    <b>{x.direto ? "O seu pedido já era o ok." : pergunta ? "Respondida por você." : "Aprovada por você."}</b>{" "}
                    <span className="suave">{r?.estado === "feito" ? "O Claude já terminou o que faltava." : r?.estado === "erro" ? "Não deu para terminar: veja os registros." : "O Claude está terminando o que faltava."}</span>
                  </div>
                  <div className="acoes">
                    <a className="btn p" href={`#/atividade/${encodeURIComponent(x.exec)}`}>
                      Ver a execução
                    </a>
                  </div>
                </div>
              ) : s === "recusado" ? (
                <div className="aviso">
                  <Ic n="xc" className="st perigo" />
                  <div>
                    <b>Recusada por você.</b> <span className="suave">Nada foi feito fora do LifeOS.</span>
                  </div>
                  <div className="acoes">
                    <button className="btn p" data-a="refazer" onClick={() => acao("refazer")}>
                      <Ic n="repetir" />
                      Pedir de novo
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          <div id="ap-efeito" className="pilha" hidden={aba !== "efeito"}>
            <section className="caixa">
              <div className="caixa-cab">
                <Ic n={a.ic} />
                {a.acao}: a prévia
              </div>
              <div className="caixa-corpo">{rascunho(false, editada || x.entrada, {})}</div>
            </section>
            {nova ? (
              <div className="diff">
                <div className="cab">sua edição no texto</div>
                {orig
                  .filter((l) => !nova.includes(l))
                  .map((l, k) => (
                    <div key={`m${k}`} className="menos">
                      - {l}
                    </div>
                  ))}
                {nova
                  .filter((l) => !orig.includes(l))
                  .map((l, k) => (
                    <div key={`p${k}`} className="mais">
                      + {l}
                    </div>
                  ))}
              </div>
            ) : null}
            <div className="diff">
              <div className="cab">fora do LifeOS · {a.conector}</div>
              {fora.length ? (
                fora.map((l, k) => (
                  <div key={k} className="mais">
                    + {l}
                  </div>
                ))
              ) : (
                <div className="mais">+ {x.acao}</div>
              )}
              {x.ferramenta ? <div>{"  "}pela ferramenta {x.ferramenta}</div> : null}
              <div className="cab">na memória</div>
              {mem.length ? (
                mem.map((l, k) => (
                  <div key={k} className="mais">
                    + {l}
                  </div>
                ))
              ) : (
                <div>{"  "}nada</div>
              )}
              <div className="cab">não muda</div>
              <div>{"  "}nenhum outro e-mail, evento ou pagamento</div>
              <div>{"  "}nada é apagado</div>
            </div>
            <p className="p suave">{pendente ? "É isto, e só isto, que acontece se você aprovar." : s === "aprovado" ? "Foi isto que aconteceu depois da sua aprovação." : "Nada disto aconteceu."}</p>
          </div>
        </div>
        <aside className="lateral" data-tour="rev.lateral">
          <section data-tour="rev.exec">
            <h3>Execução</h3>
            <div id="ap-exec">
              {r ? (
                <>
                  <div className="hoje-exec">
                    <St e={r.estado} />
                    <div>
                      <a href={`#/atividade/${encodeURIComponent(r.id)}`}>
                        {r.titulo} #{r.id}
                      </a>
                      <div className="p suave">{gatilhoTxt(r.gatilho)}</div>
                    </div>
                  </div>
                  <dl className="pares" style={{ marginTop: 12 }}>
                    <dt>Modelo</dt>
                    <dd>
                      <i className={`bolinha ${String(r.modelo || "").toLowerCase()}`} /> {r.modelo || ""}
                      {r.esforco ? ` · ${r.esforco}` : ""}
                    </dd>
                    <dt>Uso do plano até agora</dt>
                    <dd className="mono" title={uso?.titulo}>
                      {uso?.txt}
                    </dd>
                    <dt>Etapas</dt>
                    <dd>
                      {etapas.filter((y) => y.estado === "feito").length} de {etapas.length}
                    </dd>
                  </dl>
                </>
              ) : (
                <p className="p suave">
                  #{x.exec} · {gatilhoTxt(x.gatilho)}
                </p>
              )}
            </div>
          </section>
          <section data-tour="rev.permissao">
            <h3>Conector e permissão</h3>
            <div id="ap-perm">
              <p>
                <Ic n={a.ic} /> {a.conector}
              </p>
              <p style={{ marginTop: 6 }}>
                <span className="rotulo feito">{a.perm}</span>
              </p>
              {x.ferramenta ? (
                <p className="p suave mono" style={{ marginTop: 6, overflowWrap: "anywhere" }}>
                  {x.ferramenta}
                </p>
              ) : null}
            </div>
            <p className="p suave" style={{ marginTop: 8 }}>
              É por esta permissão que o Claude parou. Dá para mudar em <a href="#/config">Configurações</a>.
            </p>
          </section>
          <section data-tour="rev.resto">
            <h3>Depois do seu ok</h3>
            <ul className="mini-lista" id="ap-resto">
              {resto.length ? (
                resto.map((y) => (
                  <li key={y.id}>
                    <St e={y.estado} />
                    <span>{y.nome}</span>
                  </li>
                ))
              ) : (
                <li className="suave p">Nada: a execução termina.</li>
              )}
            </ul>
          </section>
          <section data-tour="rev.porque">
            <h3>Por que ele parou</h3>
            <p className="p suave" id="ap-porque">
              {pergunta
                ? "Numa rotina ninguém está no chat para responder, então a pergunta do Claude espera aqui. Nada segue sem a sua resposta."
                : `Ler, pensar e escrever na memória o Claude faz sozinho. ${a.acao} mexe no mundo fora do LifeOS e não tem volta fácil, então a decisão é sua.`}
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}

/**
 * A revisão de privacidade: a prévia **exata** do HTML que vai sair, da origem isolada (`GET /api/artefatos/previa/:id`
 * → a URL com o token). O token só vale enquanto a aprovação espera; depois da decisão, fica o HTML como texto.
 */
function PreviaPublica({ x }: { x: Item }) {
  const [url, setUrl] = useState<string | null>(null);
  const esperando = (x.sit === "pendente" || x.sit === "interrompida") && x.ap;
  useEffect(() => {
    if (!esperando) return;
    let vivo = true;
    ponte.get(`/api/artefatos/previa/${encodeURIComponent(x.ap.id)}`).then(
      (r: Qualquer) => vivo && setUrl(r?.url || null),
      () => vivo && setUrl(null),
    );
    return () => {
      vivo = false;
    };
  }, [esperando, x.ap?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (esperando) {
    const tema = document.documentElement.dataset.tema || "escuro";
    // o quadro existe desde já (`data-art-previa`, o id da aprovação); o endereço chega quando a ponte devolve a URL
    return <iframe className="art-frame publico" data-art-previa={String(x.ap.id)} src={url ? `${url}?tema=${tema}` : undefined} sandbox="allow-scripts" referrerPolicy="no-referrer" title="Prévia do que vai sair" />;
  }
  const html = typeof x.entrada.html === "string" ? x.entrada.html : "";
  return (
    <div className="caixa-corpo">
      <p className="p suave">A prévia só fica no ar enquanto a aprovação espera. {html ? "Este é o HTML que foi revisado, como texto:" : "Esta publicação não trouxe o HTML."}</p>
      {html ? (
        <pre className="rascunho aprov-html" id="ap-html">
          {html}
        </pre>
      ) : null}
    </div>
  );
}
