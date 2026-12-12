// As Tarefas da Agenda: as listas inteligentes, as suas listas e as tags à esquerda; a adição rápida (que entende
// "amanhã 9h !alta #tag ~lista") e a lista em grupos no meio; o detalhe da tarefa à direita.
import { useAvisos } from "@lifeos/ui";
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { loja } from "../../loja.ts";
import { ir } from "../../rotas.ts";
import type { PropsDaVista } from "./Agenda.tsx";
import { Ic, Menu, MiniMes, dc, ha, mdSimples, type EstadoDoMenu } from "./comum.tsx";
import { INTELIGENTES, S, abertasDa, chaveData, filtroDe, grupos, nomeDaLista, rotaDaLista, todasTags } from "./estado.ts";
import { JanelaLista } from "./JanelaDoCartao.tsx";
import {
  A,
  LEMBRETES,
  PRIORIDADES,
  REPETE,
  arquivarLista,
  cap,
  concluir,
  corDaAgenda,
  corDaLista,
  criarTarefa,
  dataCheia,
  deOnde,
  diaDaTarefa,
  dn,
  entender,
  evento,
  hh,
  hoje,
  idsTrocados,
  isoDe,
  lerCorpo,
  lista,
  montarCorpo,
  mudarTarefa,
  partes,
  rotData,
  sem,
  tarefa,
  ROTULO_DE,
  type Evento,
  type Tarefa,
} from "./modelo.ts";

/** O selo da execução ligada à tarefa (o que o Claude está fazendo por ela). */
function Selo({ exec }: { exec: string | null }) {
  const r = exec ? loja.exec(exec) : undefined;
  if (!r) return null;
  if (r.estado === "aguardando")
    return (
      <a className="rotulo feito" href={`#/aprovacoes/${r.id}`}>
        <Ic n="relc" />
        falta o seu ok
      </a>
    );
  if (r.estado === "rodando" || r.estado === "fila")
    return (
      <a className="rotulo atencao" href={`#/entregas/${r.id}`}>
        <Ic n="giro" className="agd-gira" />o Claude está nisso
      </a>
    );
  if (r.estado === "feito")
    return (
      <a className="rotulo sucesso" href={`#/entregas/${r.id}`}>
        <Ic n="check" />o Claude entregou
      </a>
    );
  return (
    <a className="rotulo" href={`#/entregas/${r.id}`}>
      {r.estado === "erro" ? "não saiu" : "cancelada"}
    </a>
  );
}

export function Tarefas({ rota, raiz }: PropsDaVista) {
  const avisar = useAvisos();
  const H = hoje();
  const selId = rota.item ? (idsTrocados.get(rota.item) ?? rota.item) : null;
  // o item aberto escolhe a lista em que ele aparece
  const tSel = selId ? tarefa(selId) : undefined;
  if (tSel && !rota.lista) {
    if (!tSel.feita && !filtroDe(S.lista)(tSel, diaDaTarefa(tSel))) S.lista = tSel.lista || "todas";
    if (tSel.feita && S.lista !== "feitas" && !filtroDe(S.lista)(tSel, diaDaTarefa(tSel))) S.lista = "feitas";
  }
  const [menu, setMenu] = useState<EstadoDoMenu | null>(null);
  const [janelaLista, setJanelaLista] = useState<{ lista: ReturnType<typeof lista> } | null>(null);
  const [rapida, setRapida] = useState("");
  const [saindo, setSaindo] = useState<Set<string>>(new Set());
  const rolo = useRef<HTMLDivElement>(null);
  const arrasto = useRef<string | null>(null);
  const redesenhar = () => S.mudou();

  useLayoutEffect(() => {
    const r = rolo.current;
    if (!r) return;
    r.scrollTop = S.rolLista;
    const s = r.querySelector<HTMLElement>(".agd-t.sel");
    if (s && (s.offsetTop < r.scrollTop || s.offsetTop > r.scrollTop + r.clientHeight - 40)) s.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId]);

  const fecharGaveta = () => {
    if (S.gaveta) {
      S.gaveta = false;
      redesenhar();
    }
  };
  const abrirMenu = (ancora: HTMLElement, conteudo: ReactNode, esquerda = false) => setMenu(menu?.ancora === ancora ? null : { ancora, conteudo, esquerda });

  const fazerConcluir = (t: Tarefa, animar: boolean) => {
    const vai = () => {
      setSaindo((s) => {
        const n = new Set(s);
        n.delete(t.id);
        return n;
      });
      const fecha = !t.feita;
      concluir(t.id);
      if (fecha)
        avisar(
          <>
            Concluída: <b>{t.titulo}</b>
          </>,
          {
            acao: (
              <button className="btn p nu" data-desfaz={t.id} onClick={() => tarefa(t.id)?.feita && concluir(t.id)}>
                Desfazer
              </button>
            ),
          },
        );
    };
    if (animar && !t.feita) {
      setSaindo((s) => new Set(s).add(t.id));
      setTimeout(vai, 320);
    } else vai();
  };

  // ---------------------------------------------------------------- soltar uma tarefa numa lista, ou reordenar
  const soltarNaLista = (l: string, t: Tarefa) => {
    if (l === "hoje") mudarTarefa(t.id, { data: isoDe(H) });
    else if (l === "amanha") mudarTarefa(t.id, { data: isoDe(H + 1) });
    else if (l === "semana") mudarTarefa(t.id, { data: isoDe(H + 2) });
    else if (l === "entrada") mudarTarefa(t.id, { lista: null });
    else if (l === "feitas") {
      if (!t.feita) concluir(t.id);
    } else if (l.startsWith("tag-")) {
      if (!t.tags.includes(l.slice(4))) mudarTarefa(t.id, { tags: [...t.tags, l.slice(4)] });
    } else if (lista(l)) mudarTarefa(t.id, { lista: l });
    if (l !== "todas")
      avisar(
        <>
          <b>{t.titulo}</b> → {nomeDaLista(l)[0]}
        </>,
      );
  };
  const adotarGrupo = (t: Tarefa, g: string) => {
    const D: Record<string, number> = { hoje: H, amanha: H + 1, semana: H + 2, depois: H + 8 };
    if (g in D && chaveData(t) !== g) mudarTarefa(t.id, { data: isoDe(D[g]!) });
    else if (g === "semdata") mudarTarefa(t.id, { data: null, hora: null, fim: null });
    else if (g.startsWith("d:")) mudarTarefa(t.id, { data: isoDe(+g.slice(2)) });
    else if (g.startsWith("dom:")) mudarTarefa(t.id, { lista: g.slice(4) || null });
    else if (g.startsWith("p:")) mudarTarefa(t.id, { prioridade: +g.slice(2) });
  };
  const limparMarcas = () => raiz.current?.querySelectorAll(".drop-on, .drop-antes, .drop-depois").forEach((n) => n.classList.remove("drop-on", "drop-antes", "drop-depois"));
  const dnd = {
    onDragStart: (e: DragEvent) => {
      const x = (e.target as HTMLElement).closest?.<HTMLElement>("[data-arrasta]");
      if (!x) return;
      arrasto.current = x.dataset.arrasta!;
      e.dataTransfer.setData("text/plain", arrasto.current);
      e.dataTransfer.effectAllowed = "move";
      x.classList.add("arrastando");
      raiz.current?.classList.add("arrastando");
    },
    onDragEnd: () => {
      arrasto.current = null;
      limparMarcas();
      raiz.current?.classList.remove("arrastando");
      raiz.current?.querySelectorAll(".arrastando").forEach((n) => n.classList.remove("arrastando"));
    },
    onDragOver: (e: DragEvent) => {
      if (!arrasto.current) return;
      const alvo = (e.target as HTMLElement).closest<HTMLElement>(".agd-t[data-t], [data-drop-lista]");
      if (!alvo) return;
      e.preventDefault();
      limparMarcas();
      if (alvo.matches(".agd-t")) {
        const r = alvo.getBoundingClientRect();
        alvo.classList.add(e.clientY < r.top + r.height / 2 ? "drop-antes" : "drop-depois");
      } else alvo.classList.add("drop-on");
    },
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData("text/plain") || arrasto.current;
      const alvo = (e.target as HTMLElement).closest<HTMLElement>(".agd-t[data-t], [data-drop-lista]");
      if (!id || !alvo) return;
      e.preventDefault();
      limparMarcas();
      const t = tarefa(id);
      if (!t) return;
      if (alvo.dataset.dropLista !== undefined) return soltarNaLista(alvo.dataset.dropLista, t);
      if (alvo.dataset.t === id) return;
      // reordenar: entra antes ou depois da tarefa alvo, e adota o grupo dela
      const g = alvo.closest<HTMLElement>("[data-grupo]")!.dataset.grupo!;
      const ids = [...alvo.closest(".agd-g-l")!.querySelectorAll<HTMLElement>(".agd-t[data-t]")].map((n) => n.dataset.t!).filter((x) => x !== id);
      const r = alvo.getBoundingClientRect();
      ids.splice(ids.indexOf(alvo.dataset.t!) + (e.clientY < r.top + r.height / 2 ? 0 : 1), 0, id);
      adotarGrupo(t, g);
      ids.forEach((x, n) => {
        const y = tarefa(x);
        if (y && y.ordem !== -10000 + n) mudarTarefa(y.id, { ordem: -10000 + n });
      });
    },
  };

  // ---------------------------------------------------------------- lateral
  const it = (id: string, nome: string, ic: ReactNode, n: number, extra?: ReactNode) => (
    <a key={id} className={S.lista === id ? "agd-li on" : "agd-li"} href={"#/" + rotaDaLista(id)} data-drop-lista={id} onClick={fecharGaveta}>
      {ic}
      <span>{nome}</span>
      {n ? <small>{n}</small> : null}
      {extra}
    </a>
  );
  const menuDaLista = (ancora: HTMLElement, id: string) => {
    const d = lista(id);
    if (!d) return;
    const n = A.tarefas.filter((t) => t.lista === id && !t.feita).length;
    abrirMenu(
      ancora,
      <>
        <h4>{d.nome}</h4>
        <button onClick={() => setJanelaLista({ lista: d })}>
          <Ic n="pencil" />
          Renomear ou mudar a cor
        </button>
        <hr />
        <button
          onClick={() => {
            arquivarLista(id);
            avisar(
              <>
                Lista <b>{d.nome}</b> arquivada.{n ? ` ${n} ${n === 1 ? "tarefa foi" : "tarefas foram"} para a Caixa de entrada.` : ""} Nada foi apagado.
              </>,
            );
            if (S.lista === id) ir("agenda/lista/entrada");
          }}
        >
          <Ic n="box" />
          Arquivar a lista
          <small className="suave">{n ? `${n} ${n === 1 ? "tarefa volta" : "tarefas voltam"} para a Caixa de entrada` : "está vazia"}</small>
        </button>
      </>,
      true,
    );
  };
  const lado = (
    <aside className="agd-lado" id="agd-lado" aria-label="Listas" {...dnd}>
      <nav className="agd-li-g" data-tour="agd.inteligentes">
        {INTELIGENTES.map(([id, n, ic]) => it(id, n, id === "hoje" ? <span className="agd-dia-ic">{partes(H).dia}</span> : <Ic n={ic} />, abertasDa(id).length))}
      </nav>
      <div className="agd-li-sec" data-tour="agd.listas-dom">
        <div className="agd-li-t">
          <span>Listas</span>
          <button className="btn-ic nu agd-li-mais" id="agd-nova-lista" title="Nova lista" onClick={() => setJanelaLista({ lista: null })}>
            <Ic n="plus" />
          </button>
        </div>
        {A.listas.map((d) =>
          it(
            d.id,
            d.nome,
            <i className="agd-bola" style={dc(d.cor)} />,
            abertasDa(d.id).length,
            <button
              className="btn-ic nu agd-li-acoes"
              title="Renomear, mudar a cor ou arquivar"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                menuDaLista(e.currentTarget, d.id);
              }}
            >
              <Ic n="dots" />
            </button>,
          ),
        )}
      </div>
      <div className="agd-li-sec" data-tour="agd.tags">
        <div className="agd-li-t">
          <span>Tags</span>
        </div>
        {todasTags().slice(0, 9).map(([g, n]) => it("tag-" + g, "#" + g, <Ic n="tag" />, n))}
        {todasTags().length ? null : <p className="agd-vazio-p">Nenhuma tag.</p>}
      </div>
      <div className="agd-li-sec" data-tour="agd.feitas">{it("feitas", "Concluídas", <Ic n="okc" />, 0)}</div>
    </aside>
  );

  // ---------------------------------------------------------------- o centro
  const [nome, ic] = nomeDaLista(S.lista);
  const n = S.lista === "feitas" ? A.tarefas.filter((t) => t.feita).length : abertasDa(S.lista).length;
  const menuAgrupar = (ancora: HTMLElement) =>
    abrirMenu(
      ancora,
      <>
        <h4>Agrupar por</h4>
        {(
          [
            ["data", "Data", "calendar"],
            ["lista", "Lista", "pasta"],
            ["prioridade", "Prioridade", "flag"],
          ] as const
        ).map(([k, nn, i]) => (
          <button key={k} onClick={() => ((S.agrupar = k), redesenhar())}>
            <Ic n={S.agrupar === k ? "okc" : i} className={S.agrupar === k ? "st sucesso" : undefined} />
            {nn}
          </button>
        ))}
        <hr />
        <button onClick={() => ((S.verFeitas = !S.verFeitas), redesenhar())}>
          <Ic n={S.verFeitas ? "okc" : "olho"} className={S.verFeitas ? "st sucesso" : undefined} />
          {S.verFeitas ? "Esconder" : "Mostrar"} as concluídas
        </button>
        <button onClick={() => (grupos(S.lista).forEach(([k]) => S.fechados.add(S.lista + ":" + k)), redesenhar())}>
          <Ic n="minus" />
          Recolher os grupos
        </button>
      </>,
    );
  const ctx = S.lista === "amanha" ? "Amanhã" : lista(S.lista) ? lista(S.lista)!.nome : S.lista === "hoje" ? "Hoje" : "Caixa de entrada";
  const entendido = entender(rapida);
  const enviarRapida = (e: FormEvent) => {
    e.preventDefault();
    const r = entender(rapida);
    if (!r.titulo) return;
    const domLista = lista(S.lista) ? S.lista : null;
    const dia = r.dia ?? (S.lista === "hoje" ? H : S.lista === "amanha" ? H + 1 : null);
    const tags = [...r.tags, ...(S.lista.startsWith("tag-") ? [S.lista.slice(4)] : [])];
    const id = criarTarefa({ titulo: r.titulo, lista: r.lista || domLista, data: dia === null ? null : isoDe(dia), hora: r.inicio, prioridade: r.prioridade, tags });
    setRapida("");
    document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "tarefa" }));
    const t = tarefa(id);
    if (t && !filtroDe(S.lista)(t, diaDaTarefa(t)))
      avisar(
        <>
          Criada em <b>{lista(t.lista)?.nome || "Caixa de entrada"}</b>
          {diaDaTarefa(t) !== null ? `, ${rotData(diaDaTarefa(t)).toLowerCase()}` : ""}. <a href={`#/agenda/item/${encodeURIComponent(idsTrocados.get(id) ?? id)}`}>Abrir</a>
        </>,
      );
  };
  const gs = grupos(S.lista);
  const naLista = lista(S.lista) ? S.lista : null;
  const linha = (t: Tarefa) => {
    const d = diaDaTarefa(t);
    const c = lerCorpo(t.desc);
    const sf = t.subtarefas.filter((s) => s.feita).length;
    const r = c.exec ? loja.exec(c.exec) : undefined;
    const atrasada = !t.feita && d !== null && d < H;
    return (
      <div
        key={t.id}
        className={["agd-t", `prio-${t.prioridade || 0}`, t.feita ? "feita" : "", t.id === selId ? "sel" : "", saindo.has(t.id) ? "saindo" : ""].filter(Boolean).join(" ")}
        draggable
        data-arrasta={t.id}
        data-t={t.id}
        data-tour="agd.linha"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a, input, button")) return;
          ir("agenda/item/" + t.id);
        }}
      >
        <button
          className={`agd-chk prio-${t.prioridade || 0}`}
          data-chk={t.id}
          title={t.feita ? "Reabrir" : "Concluir"}
          aria-label={t.feita ? "Reabrir" : "Concluir"}
          onClick={(e) => {
            e.stopPropagation();
            fazerConcluir(t, true);
          }}
        >
          {t.feita ? <Ic n="check" /> : null}
        </button>
        <span className="agd-t-tit">{t.titulo}</span>
        <span className="agd-t-ic">
          {t.subtarefas.length ? (
            <span title="Subtarefas">
              <Ic n="list2" />
              {sf}/{t.subtarefas.length}
            </span>
          ) : null}
          {c.desc ? (
            <span title="Tem descrição">
              <Ic n="doc" />
            </span>
          ) : null}
          {t.repete ? (
            <span title={REPETE[t.repete]}>
              <Ic n="repetir" />
            </span>
          ) : null}
          {t.skill ? (
            <span className="agd-t-skill" title={`O Claude pode fazer: ${t.skill}`}>
              <Ic n="zap" />
            </span>
          ) : null}
          {r?.estado === "aguardando" ? (
            <span className="agd-t-ok" title="Falta o seu ok">
              <Ic n="relc" />
            </span>
          ) : null}
        </span>
        {t.tags.length ? (
          <span className="agd-t-tags">
            {t.tags.slice(0, 2).map((g) => (
              <span key={g}>#{g}</span>
            ))}
          </span>
        ) : null}
        {!naLista && t.lista ? (
          <span className="agd-t-lista" title="Lista">
            <i style={dc(corDaLista(t.lista))} />
            {lista(t.lista)?.nome || ""}
          </span>
        ) : null}
        <span className={atrasada ? "agd-t-data atrasada" : "agd-t-data"}>
          {d !== null ? rotData(d) : ""}
          {t.hora ? ` ${t.hora}` : ""}
        </span>
      </div>
    );
  };
  const centro = (
    <section className="agd-centro" id="agd-centro" {...dnd}>
      <header className="agd-cab" id="agd-cab" data-tour="agd.titulo">
        <button
          className="btn-ic nu agd-alt-lado"
          id="agd-alt-lado"
          data-tour="agd.alt-lado"
          title="Mostrar ou esconder as listas"
          onClick={() => {
            if (matchMedia("(max-width: 760px)").matches) S.gaveta = !S.gaveta;
            else S.lado = !S.lado;
            redesenhar();
          }}
        >
          <Ic n="menu" />
        </button>
        <h1>
          {S.lista === "hoje" ? <span className="agd-dia-ic">{partes(H).dia}</span> : lista(S.lista) ? <i className="agd-bola g" style={dc(corDaLista(S.lista))} /> : <Ic n={ic} />}
          {nome}
        </h1>
        <span className="agd-cab-n">{n}</span>
        <span className="agd-cab-sub suave">{S.lista === "hoje" ? dataCheia(H) : S.lista === "entrada" ? "tarefas sem lista" : ""}</span>
        <div className="agd-cab-a">
          <button className="btn-ic nu" id="agd-agrupar" data-tour="agd.agrupar" title="Agrupar e mostrar" onClick={(e) => menuAgrupar(e.currentTarget)}>
            <Ic n="dots" />
          </button>
        </div>
      </header>
      {S.lista === "feitas" ? null : (
        <form className={rapida.trim() ? "agd-rapida tem" : "agd-rapida"} id="agd-rapida" data-tour="agd.rapida" autoComplete="off" onSubmit={enviarRapida}>
          <Ic n="plus" />
          <input id="agd-rap" placeholder={`Adicionar tarefa em ${ctx} · Enter para salvar`} aria-label="Adicionar tarefa" value={rapida} onChange={(e) => setRapida(e.target.value)} />
          <span className="agd-rap-dica" title="Escreva no texto: hoje, amanhã, sexta, 9h, 15:30, !alta, #tag, ~lista">
            amanhã 9h !alta #tag ~lista
          </span>
          <div className="agd-rap-fichas" id="agd-rap-fichas">
            {rapida.trim()
              ? entendido.fichas.map(([i, nn, c], k) => (
                  <span key={k} className={`agd-ficha ${c || ""}`}>
                    <Ic n={i} />
                    {nn}
                  </span>
                ))
              : null}
          </div>
        </form>
      )}
      <div className="agd-rolo" id="agd-grupos" data-tour="agd.grupos" ref={rolo} onScroll={(e) => (S.rolLista = e.currentTarget.scrollTop)}>
        {gs.length ? (
          gs.map(([k, nn, l]) => {
            const fechado = S.fechados.has(S.lista + ":" + k) || (k === "feitas" && S.lista !== "feitas" && !S.verFeitas && !S.fechados.has(S.lista + ":feitas-aberto"));
            return (
              <section key={k} className={k === "atrasadas" ? "agd-g atrasadas" : "agd-g"} data-grupo={k}>
                <button
                  className={fechado ? "agd-g-cab fechado" : "agd-g-cab"}
                  data-grupo-alt={k}
                  data-tour="agd.grupo-cab"
                  onClick={() => {
                    const kk = S.lista + ":" + k;
                    if (k === "feitas" && S.lista !== "feitas" && !S.verFeitas) {
                      const a = S.lista + ":feitas-aberto";
                      if (S.fechados.has(a)) S.fechados.delete(a);
                      else S.fechados.add(a);
                    } else if (S.fechados.has(kk)) S.fechados.delete(kk);
                    else S.fechados.add(kk);
                    redesenhar();
                  }}
                >
                  <Ic n="chevdown" />
                  <span>{nn}</span>
                  <small>{l.length}</small>
                </button>
                {fechado ? null : <div className="agd-g-l">{l.map(linha)}</div>}
              </section>
            );
          })
        ) : (
          <div className="agd-vazio">
            <Ic n="okc" className="st sucesso" />
            <h3>{S.lista === "hoje" ? "Nada para hoje" : "Nenhuma tarefa aqui"}</h3>
            <p>Escreva acima para adicionar. Dá para pôr data, hora e prioridade no próprio texto.</p>
          </div>
        )}
      </div>
    </section>
  );

  const ev = selId && !tSel ? evento(selId) : undefined;
  return (
    <>
      {lado}
      {centro}
      <aside className="agd-det" id="agd-det" data-tour="agd.detalhe">
        {tSel ? <Detalhe key={tSel.id} t={tSel} abrirMenu={abrirMenu} /> : ev ? <DetalheDoEvento x={ev} /> : <DetalheVazio />}
      </aside>
      <Menu menu={menu} aoFechar={() => setMenu(null)} />
      {janelaLista ? <JanelaLista lista={janelaLista.lista} aoFechar={() => setJanelaLista(null)} /> : null}
    </>
  );
}

function DetalheVazio() {
  return (
    <div className="agd-det-vazio">
      <Ic n="calcheck" />
      <p>Clique numa tarefa para ver e mudar a data, a prioridade, as subtarefas e pedir ajuda ao Claude.</p>
    </div>
  );
}

/** O detalhe da tarefa aberta. */
function Detalhe({ t, abrirMenu }: { t: Tarefa; abrirMenu: (a: HTMLElement, c: ReactNode, esquerda?: boolean) => void }) {
  const avisar = useAvisos();
  const H = hoje();
  const d = diaDaTarefa(t);
  const corpo = lerCorpo(t.desc);
  const r = corpo.exec ? loja.exec(corpo.exec) : undefined;
  const p = t.prioridade || 0;
  const atrasada = !t.feita && d !== null && d < H;
  const [pop, setPop] = useState(false);
  const [editDesc, setEditDesc] = useState(false);
  const [titulo, setTitulo] = useState(t.titulo);
  const [descTxt, setDescTxt] = useState(corpo.desc);
  const [novaSub, setNovaSub] = useState("");
  const [novaTag, setNovaTag] = useState("");
  const tit = useRef<HTMLTextAreaElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useEffect(() => setTitulo(t.titulo), [t.titulo]);
  useLayoutEffect(() => {
    const x = tit.current;
    if (x) {
      x.style.height = "auto";
      x.style.height = x.scrollHeight + "px";
    }
  }, [titulo]);
  useEffect(() => {
    if (!pop) return;
    const fora = (e: MouseEvent) => {
      const alvo = e.target as HTMLElement;
      if (!popRef.current?.contains(alvo) && !alvo.closest("#agd-data")) setPop(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPop(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [pop]);

  const gravarDesc = (desc: string) => {
    const c = lerCorpo(t.desc);
    if (desc.trim() === c.desc) return;
    mudarTarefa(t.id, { desc: montarCorpo(t.titulo, { ...c, desc }) });
  };
  const pedir = async (texto: string) => {
    const x = await loja.criar(texto, { gatilho: "tarefa", origem: "tarefa", ...(t.caminho ? { contexto: [t.caminho] } : {}) });
    if (!x) return;
    const c = lerCorpo(t.desc);
    mudarTarefa(t.id, { desc: montarCorpo(t.titulo, { ...c, linha: [...c.linha, { quem: "voce", txt: `pediu ao Claude: “${String(x.titulo || texto)}”`, quando: Date.now(), exec: x.id }] }) });
    document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "pedir" }));
    avisar("Pedido enviado ao Claude. Aviso quando o resultado estiver pronto.");
    ir("entregas/" + x.id);
  };
  const menuPedir = (a: HTMLElement) => {
    const op: Array<[string, string, string]> = [
      ...(t.skill ? [[t.skill, `Rodar ${t.skill}`, "zap"] as [string, string, string]] : []),
      ...(corpo.pedido ? [[corpo.pedido, corpo.pedido, "sparkle"] as [string, string, string]] : []),
      [`Dividir em subtarefas: ${t.titulo}`, "Dividir em subtarefas", "list2"],
      [`/agendar achar um horário para “${t.titulo}”`, "Achar um horário na agenda", "calendar"],
      [`Fazer por mim: ${t.titulo}`, "Fazer por mim", "sparkle"],
    ];
    abrirMenu(
      a,
      <>
        <h4>Pedir ao Claude</h4>
        {op.map(([pp, n, i]) => (
          <button key={n} onClick={() => void pedir(pp)}>
            <Ic n={i} />
            {n}
          </button>
        ))}
        <hr />
        <button onClick={() => chatUi.abrir(`sobre “${t.titulo}”: `)}>
          <Ic n="sparkle" />
          Outro pedido…<kbd>/</kbd>
        </button>
      </>,
    );
  };
  const menuPrio = (a: HTMLElement) =>
    abrirMenu(
      a,
      <>
        <h4>Prioridade</h4>
        {[3, 2, 1, 0].map((k) => (
          <button key={k} className={`agd-m-prio prio-${k}`} onClick={() => mudarTarefa(t.id, { prioridade: k })}>
            <Ic n="flag" />
            {PRIORIDADES[k]![0]}
            {p === k ? <Ic n="check" /> : null}
          </button>
        ))}
      </>,
    );
  const menuLista = (a: HTMLElement) =>
    abrirMenu(
      a,
      <>
        <h4>Mover para</h4>
        <button onClick={() => (mudarTarefa(t.id, { lista: null }), avisar(<>Movida para <b>Caixa de entrada</b>.</>))}>
          <Ic n="inbox" />
          Caixa de entrada
        </button>
        {A.listas.map((l) => (
          <button key={l.id} onClick={() => (mudarTarefa(t.id, { lista: l.id }), avisar(<>Movida para <b>{l.nome}</b>.</>))}>
            <i className="agd-bola" style={dc(l.cor)} />
            {l.nome}
            {t.lista === l.id ? <Ic n="check" /> : null}
          </button>
        ))}
      </>,
      true,
    );
  const menuMais = (a: HTMLElement) =>
    abrirMenu(
      a,
      <>
        <h4>{t.titulo}</h4>
        <button
          onClick={() => {
            const id = criarTarefa({ titulo: t.titulo + " (cópia)", lista: t.lista, data: t.data, hora: t.hora, fim: t.fim, prioridade: t.prioridade, tags: [...t.tags] });
            ir("agenda/item/" + id);
          }}
        >
          <Ic n="copy" />
          Duplicar
        </button>
        <a href={`#/agenda/dia/${isoDe(d ?? H)}`}>
          <Ic n="calgrid" />
          Ver no calendário
        </a>
        <hr />
        <button
          onClick={() => {
            const descartar = !t.descartada;
            mudarTarefa(t.id, { descartada: descartar });
            avisar(descartar ? "Descartada. Ela continua em Concluídas → Descartadas; nada foi apagado." : "Restaurada.");
            if (descartar) ir(rotaDaLista(S.lista));
          }}
        >
          <Ic n={t.descartada ? "refresh" : "trash"} />
          {t.descartada ? "Restaurar" : "Descartar"}
        </button>
      </>,
    );
  const prox = (w: number) => {
    let x = H + 1;
    while (sem(x) !== w) x++;
    return x;
  };
  const darDia = (v: number | null, limpa = false) => {
    if (v === null) mudarTarefa(t.id, { data: null, hora: null, fim: null, ...(limpa ? { repete: null, lembrete: null } : {}) });
    else mudarTarefa(t.id, { data: isoDe(v) });
  };
  const pm = partes(d ?? H);
  return (
    <>
      <div className="agd-det-barra">
        <button className={`agd-chk prio-${p} ${t.feita ? "on" : ""}`} data-chk={t.id} data-tour="agd.det-chk" title={t.feita ? "Reabrir" : "Concluir"} onClick={() => concluir(t.id)}>
          {t.feita ? <Ic n="check" /> : null}
        </button>
        <span className="agd-det-sep" />
        <button className={["agd-det-data", atrasada ? "atrasada" : "", d === null ? "vazia" : ""].filter(Boolean).join(" ")} id="agd-data" data-tour="agd.data" onClick={() => setPop(!pop)}>
          <Ic n="calendar" />
          {d === null ? "Data e lembrete" : `${rotData(d)}${t.hora ? `, ${t.hora}${t.fim ? "–" + t.fim : ""}` : ""}`}
          {t.repete ? <Ic n="repetir" /> : null}
          {t.lembrete !== null ? <Ic n="bell" /> : null}
        </button>
        <span className="direita" />
        <button className={`btn-ic nu agd-flag prio-${p}`} id="agd-prio" data-tour="agd.prio" title={`Prioridade: ${PRIORIDADES[p]![0]}`} onClick={(e) => menuPrio(e.currentTarget)}>
          <Ic n="flag" />
        </button>
        <button className="btn-ic nu" id="agd-det-mais" data-tour="agd.det-mais" title="Mais" onClick={(e) => menuMais(e.currentTarget)}>
          <Ic n="dots" />
        </button>
        <a className="btn-ic nu agd-det-fechar" href={"#/" + rotaDaLista(S.lista)} title="Fechar">
          <Ic n="x" />
        </a>
        {pop ? (
          <div className="agd-pop" id="agd-pop" data-tour="agd.pop" ref={popRef}>
            <div className="agd-pop-rap">
              <button title="Hoje" onClick={() => (darDia(H), setPop(false))}>
                <Ic n="calendar" />
                <small>Hoje</small>
              </button>
              <button title="Amanhã" onClick={() => (darDia(H + 1), setPop(false))}>
                <Ic n="sol" />
                <small>Amanhã</small>
              </button>
              <button title="Próxima segunda" onClick={() => (darDia(prox(0)), setPop(false))}>
                <Ic n="calgrid" />
                <small>Segunda</small>
              </button>
              <button title="Sem data" onClick={() => (darDia(null), setPop(false))}>
                <Ic n="x" />
                <small>Sem data</small>
              </button>
            </div>
            <MiniMes ano={pm.ano} mes={pm.mes} sel={d} aoEscolher={(x) => darDia(x)} />
            <div className="agd-pop-l">
              <label>
                <Ic n="clock" />
                Horário
              </label>
              <span>
                <input
                  type="time"
                  id="agd-pop-ini"
                  defaultValue={t.hora || ""}
                  aria-label="Início"
                  onChange={(e) => (e.target.value ? mudarTarefa(t.id, { hora: e.target.value, fim: t.fim && t.hora ? t.fim : hh(hhDe(e.target.value) + 1) }) : mudarTarefa(t.id, { hora: null, fim: null }))}
                />{" "}
                – <input type="time" id="agd-pop-fim" defaultValue={t.fim || ""} aria-label="Fim" onChange={(e) => e.target.value && mudarTarefa(t.id, { fim: e.target.value })} />
              </span>
            </div>
            <div className="agd-pop-l">
              <label>
                <Ic n="repetir" />
                Repetir
              </label>
              <select id="agd-pop-rep" value={t.repete || ""} onChange={(e) => mudarTarefa(t.id, { repete: e.target.value || null })}>
                {Object.entries(REPETE).map(([k, nn]) => (
                  <option key={k} value={k}>
                    {nn}
                  </option>
                ))}
              </select>
            </div>
            <div className="agd-pop-l">
              <label>
                <Ic n="bell" />
                Lembrete
              </label>
              <select id="agd-pop-lem" value={t.lembrete === null ? "" : String(t.lembrete)} onChange={(e) => mudarTarefa(t.id, { lembrete: e.target.value === "" ? null : Number(e.target.value) })}>
                {LEMBRETES.map(([k, nn]) => (
                  <option key={k} value={k}>
                    {nn}
                  </option>
                ))}
              </select>
            </div>
            <div className="agd-pop-pe">
              <button className="btn p" onClick={() => darDia(null, true)}>
                Limpar
              </button>
              <button className="btn p pri" id="agd-pop-ok" onClick={() => setPop(false)}>
                OK
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <div className="agd-det-corpo">
        <textarea
          ref={tit}
          className={t.feita ? "agd-det-tit feita" : "agd-det-tit"}
          id="agd-tit"
          data-tour="agd.det-titulo"
          rows={1}
          aria-label="Título"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          onBlur={() => {
            const v = titulo.replace(/\s+/g, " ").trim();
            if (v && v !== t.titulo) mudarTarefa(t.id, { titulo: v, desc: montarCorpo(v, lerCorpo(t.desc)) });
            else setTitulo(t.titulo);
          }}
        />
        {editDesc ? (
          <textarea
            className="agd-desc-ed"
            id="agd-desc-ed"
            data-tour="agd.desc"
            rows={5}
            placeholder="Descrição"
            autoFocus
            value={descTxt}
            onChange={(e) => setDescTxt(e.target.value)}
            onBlur={() => {
              gravarDesc(descTxt);
              setEditDesc(false);
            }}
          />
        ) : (
          <div
            className={corpo.desc ? "agd-desc" : "agd-desc vazia"}
            id="agd-desc"
            data-tour="agd.desc"
            tabIndex={0}
            title="Clique para editar"
            onClick={() => {
              setDescTxt(corpo.desc);
              setEditDesc(true);
            }}
            {...(corpo.desc ? { dangerouslySetInnerHTML: { __html: mdSimples(corpo.desc) } } : { children: "Descrição" })}
          />
        )}
        <section className="agd-subs" data-tour="agd.subs">
          <h4>
            <Ic n="list2" />
            Subtarefas
            {t.subtarefas.length ? (
              <>
                {" "}
                <small>
                  {t.subtarefas.filter((s) => s.feita).length}/{t.subtarefas.length}
                </small>
              </>
            ) : null}
          </h4>
          {t.subtarefas.map((s, k) => (
            <div key={k + s.txt} className={s.feita ? "agd-sub feito" : "agd-sub"}>
              <input type="checkbox" checked={s.feita} aria-label="Concluir subtarefa" onChange={(e) => mudarTarefa(t.id, { subtarefas: t.subtarefas.map((x, j) => (j === k ? { ...x, feita: e.target.checked } : x)) })} />
              <input
                className="agd-sub-t"
                defaultValue={s.txt}
                aria-label="Subtarefa"
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== s.txt) mudarTarefa(t.id, { subtarefas: t.subtarefas.map((x, j) => (j === k ? { ...x, txt: v } : x)) });
                }}
              />
              <button className="btn-ic nu" title="Tirar" onClick={() => mudarTarefa(t.id, { subtarefas: t.subtarefas.filter((_, j) => j !== k) })}>
                <Ic n="x" />
              </button>
            </div>
          ))}
          <input
            className="agd-sub-novo"
            id="agd-sub-novo"
            placeholder="+ Adicionar subtarefa"
            aria-label="Nova subtarefa"
            value={novaSub}
            onChange={(e) => setNovaSub(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const v = novaSub.trim();
              if (!v) return;
              mudarTarefa(t.id, { subtarefas: [...t.subtarefas, { txt: v, feita: false }] });
              setNovaSub("");
            }}
          />
        </section>
        <section className="agd-det-props" data-tour="agd.props">
          <div>
            <span>
              <Ic n="pasta" />
              Lista
            </span>
            <button className="agd-det-lista" id="agd-lista" onClick={(e) => menuLista(e.currentTarget)}>
              {t.lista ? (
                <>
                  <i className="agd-bola" style={dc(corDaLista(t.lista))} />
                  {lista(t.lista)?.nome}
                </>
              ) : (
                <>
                  <Ic n="inbox" />
                  Caixa de entrada
                </>
              )}
              <Ic n="chevdown" />
            </button>
          </div>
          <div>
            <span>
              <Ic n="tag" />
              Tags
            </span>
            <span className="agd-det-tags">
              {t.tags.map((g) => (
                <span key={g} className="agd-tag">
                  #{g}
                  <button title="Tirar" onClick={() => mudarTarefa(t.id, { tags: t.tags.filter((x) => x !== g) })}>
                    <Ic n="x" />
                  </button>
                </span>
              ))}
              <input
                id="agd-tag-novo"
                list="agd-tags-l"
                placeholder={t.tags.length ? "+" : "Adicionar tag"}
                aria-label="Nova tag"
                value={novaTag}
                onChange={(e) => setNovaTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  const v = novaTag.trim().replace(/^#/, "").toLowerCase();
                  if (v && !t.tags.includes(v)) mudarTarefa(t.id, { tags: [...t.tags, v] });
                  setNovaTag("");
                }}
              />
              <datalist id="agd-tags-l">
                {todasTags().map(([g]) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </span>
          </div>
          {t.repete ? (
            <div>
              <span>
                <Ic n="repetir" />
                Repete
              </span>
              <b>{REPETE[t.repete] ?? t.repete}</b>
            </div>
          ) : null}
          {t.lembrete !== null ? (
            <div>
              <span>
                <Ic n="bell" />
                Lembrete
              </span>
              <b>{LEMBRETES.find(([k]) => k === String(t.lembrete))?.[1] ?? `${t.lembrete} min antes`}</b>
            </div>
          ) : null}
          {t.skill ? (
            <div>
              <span>
                <Ic n="zap" />
                Skill
              </span>
              <code>{t.skill}</code>
            </div>
          ) : null}
        </section>
        <section className="agd-claude" data-tour="agd.claude">
          <h4>
            <Ic n="sparkle" />
            Claude
          </h4>
          <div className="linha-flex quebra">
            <Selo exec={corpo.exec} />
            <button className={r ? "btn p" : "btn p pri"} id="agd-pedir" onClick={(e) => menuPedir(e.currentTarget)}>
              <Ic n="sparkle" />
              {t.skill ? `Rodar ${t.skill}` : "Pedir ao Claude"}
              <Ic n="chevdown" />
            </button>
          </div>
          {corpo.pedido && !r ? <p className="p suave">Sugestão: “{corpo.pedido}”</p> : null}
        </section>
        {corpo.linha.length ? (
          <section className="agd-ativ" data-tour="agd.ativ">
            <h4>
              <Ic n="clock" />
              Atividade
            </h4>
            {corpo.linha.map((l, k) => (
              <div key={k} className={`agd-ativ-i ${l.quem}`}>
                <Ic n={l.quem === "voce" ? "sparkle" : l.quem === "claude" ? "file" : "target"} />
                <span>
                  {l.quem === "voce" ? <b>Você </b> : l.quem === "claude" ? <b>Claude </b> : null}
                  <span dangerouslySetInnerHTML={{ __html: mdSimples(l.txt).replace(/^<p>|<\/p>$/g, "") }} />
                  <small> · {ha(l.quando)}</small>
                </span>
              </div>
            ))}
          </section>
        ) : null}
      </div>
      <footer className="agd-det-pe" data-tour="agd.det-pe">
        <span>
          Criada por {t.por || "você"} · {ha(Date.parse(t.criada || "") || Date.now())}
        </span>
        {t.descartada ? <span className="rotulo">descartada</span> : null}
      </footer>
    </>
  );
}
const hhDe = (s: string) => +s.slice(0, 2) + +s.slice(3, 5) / 60;

/** Um compromisso aberto pelas Tarefas (`agenda/item/e-…`): o resumo; ele se edita no calendário. */
function DetalheDoEvento({ x }: { x: Evento }) {
  const o = deOnde(x);
  const d = dn(x.data) ?? hoje();
  return (
    <>
      <div className="agd-det-barra">
        <span className="agd-ev-ic" style={dc(corDaAgenda(x.agenda))}>
          <Ic n="calendar" />
        </span>
        <span className={o === "proposta" ? "rotulo marca" : "rotulo"}>{ROTULO_DE[o]}</span>
        <span className="direita" />
        <a className="btn-ic nu agd-det-fechar" href={"#/" + rotaDaLista(S.lista)} title="Fechar">
          <Ic n="x" />
        </a>
      </div>
      <div className="agd-det-corpo" data-tour="agd.ev-corpo">
        <h2 className="agd-det-tit fixo">{x.titulo}</h2>
        <div className="agd-det-props">
          <div>
            <span>
              <Ic n="clock" />
              Quando
            </span>
            <b>
              {cap(dataCheia(d))}
              {x.ini === null ? ", dia todo" : `, ${hh(x.ini)}–${hh(x.fim ?? x.ini + 1)}`}
            </b>
          </div>
          {x.local ? (
            <div>
              <span>
                <Ic n="pin" />
                Onde
              </span>
              <b>{x.local}</b>
            </div>
          ) : null}
          {x.pessoas.length ? (
            <div>
              <span>
                <Ic n="users" />
                Com
              </span>
              <b>{x.pessoas.join(", ")}</b>
            </div>
          ) : null}
        </div>
        {x.nota ? (
          <p className="agd-ev-nota">
            <Ic n="sparkle" />
            {x.nota}
          </p>
        ) : null}
        <section className="agd-claude" data-tour="agd.ev-claude">
          <h4>
            <Ic n="shield" />
            {o === "local" ? "Da agenda do LifeOS" : "Do Google Agenda"}
          </h4>
          <p className="p suave">Para mudar o horário ou editar, abra-o no calendário: lá você arrasta, estica e edita.</p>
        </section>
        <a className="p" href={`#/agenda/dia/${x.data}`}>
          <Ic n="calgrid" /> Ver o dia no calendário
        </a>
      </div>
    </>
  );
}
