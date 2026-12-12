// O Calendário da Agenda (Mês, Semana e Dia), no molde do Google Agenda: a lateral (mês pequeno, Sem data, agendas,
// listas, hábitos com horário, legenda e conflitos), a barra e a grade. Na grade de horas, clicar no vazio cria, arrastar
// no vazio desenha a duração, arrastar o cartão move e puxar a alça estica (de 15 em 15 minutos).
import { useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent as KE, type MouseEvent as ME, type PointerEvent as PE, type ReactNode } from "react";
import { loja } from "../../loja.ts";
import { chatUi } from "../../chat/Chat.tsx";
import { ir } from "../../rotas.ts";
import type { PropsDaVista } from "./Agenda.tsx";
import { Cores, Ic, Menu, MiniMes, dc, type EstadoDoMenu } from "./comum.tsx";
import { S, ordenar, ve } from "./estado.ts";
import { JanelaAgenda, JanelaDoCartao, PerguntaDoEscopo, type AbrirCartao } from "./JanelaDoCartao.tsx";
import {
  A,
  ALT,
  DIAS,
  H0,
  H1,
  MESES,
  abriuCalendario,
  aceitarProposta,
  agoraH,
  cap,
  concluir,
  corDaAgenda,
  corDaLista,
  corDeAgenda,
  dataCheia,
  dataCurta,
  deOnde,
  deParts,
  diaDaTarefa,
  dn,
  editarLista,
  emH,
  evento,
  garantirDias,
  guardarVisao,
  habitoNoDia,
  hh,
  hoje,
  isoDe,
  mudarEvento,
  mudarTarefa,
  ocorreEm,
  partes,
  repeticaoTxt,
  resolverConflito,
  rotData,
  sem,
  tarefa,
  type Conflito,
  type Evento,
  type Habito,
  type Tarefa,
} from "./modelo.ts";
import { tituloDoMes } from "./estado.ts";

const PASSO = 0.25;
const estadoProposta = (x: Evento) => (x.proposta || x.proposto ? "aguarda" : null);

interface Bloco {
  id: string;
  tipo: "evento" | "tarefa" | "habito";
  titulo: string;
  ini: number;
  fim: number;
  cor: string;
  ev?: Evento;
  t?: Tarefa;
  h?: Habito;
  col: number;
  cols: number;
}

const naCal = (dom: string | null) => !dom || !S.cal.fora.has(dom);
const calVis = (c: string) => !S.cal.foraCal.has(c);

function itensCal(d: number) {
  const evs = A.eventos.filter((x) => ocorreEm(x, d) && calVis(x.agenda)).sort((a, b) => (a.ini ?? -1) - (b.ini ?? -1));
  const ts = ordenar(A.tarefas.filter((t) => ve(t) && diaDaTarefa(t) === d && naCal(t.lista)));
  const hs = S.cal.habitos ? A.habitos.filter((h) => h.inicio && habitoNoDia(h, d) && naCal(h.lista)) : [];
  return { evs, ts, hs };
}
/** Os cartões com horário de um dia, com a coluna de cada um quando se sobrepõem (lado a lado). */
function comHorario(d: number): Bloco[] {
  const { evs, ts, hs } = itensCal(d);
  const l: Bloco[] = [
    ...evs.filter((x) => x.ini !== null).map((x): Bloco => ({ id: x.id, tipo: "evento", titulo: x.titulo, ini: x.ini!, fim: x.fim ?? x.ini! + 0.5, cor: corDaAgenda(x.agenda), ev: x, col: 0, cols: 1 })),
    ...ts.filter((t) => t.hora).map((t): Bloco => ({ id: t.id, tipo: "tarefa", titulo: t.titulo, ini: emH(t.hora)!, fim: emH(t.fim) ?? emH(t.hora)! + 0.5, cor: corDaLista(t.lista), t, col: 0, cols: 1 })),
    ...hs.map((h): Bloco => ({ id: "h-" + h.id, tipo: "habito", titulo: h.nome, ini: emH(h.inicio)!, fim: emH(h.fim) ?? emH(h.inicio)! + 0.5, cor: corDaLista(h.lista), h, col: 0, cols: 1 })),
  ]
    .filter((b) => b.ini < H1 && b.fim > H0)
    .sort((a, b) => a.ini - b.ini || b.fim - a.fim);
  let grupo: Bloco[] = [];
  let fimGrupo = -1;
  const fechar = () => {
    const n = Math.max(1, ...grupo.map((x) => x.col + 1));
    grupo.forEach((x) => (x.cols = n));
    grupo = [];
  };
  for (const x of l) {
    if (x.ini >= fimGrupo) fechar();
    const usadas = grupo.filter((y) => y.fim > x.ini).map((y) => y.col);
    x.col = 0;
    while (usadas.includes(x.col)) x.col++;
    grupo.push(x);
    fimGrupo = Math.max(fimGrupo, x.fim);
  }
  fechar();
  return l;
}

interface Gesto {
  tipo: "mover" | "tam" | "novo";
  id?: string;
  bloco?: Bloco;
  el?: HTMLElement;
  col: HTMLElement;
  x0: number;
  y0: number;
  ini: number;
  fim: number;
  dur: number;
  dia: number;
  dia0: number;
  dy: number;
  h0: number;
  moveu: boolean;
  fant?: HTMLDivElement;
}

export function Calendario({ rota, raiz }: PropsDaVista) {
  const avisar = useAvisos();
  const H = hoje();
  const modo = rota.modo ?? "mes";
  if (S.cal.base === null) S.cal.base = H;
  if (modo === "dia" && rota.data) S.cal.base = dn(rota.data) ?? H;
  const base = S.cal.base;
  const [cartao, setCartao] = useState<AbrirCartao | null>(null);
  const [escopo, setEscopo] = useState<{ nome: string; verbo: string; ok: (e: string | null) => void } | null>(null);
  const [menu, setMenu] = useState<EstadoDoMenu | null>(null);
  const [novaAgenda, setNovaAgenda] = useState(false);
  const rolo = useRef<HTMLDivElement>(null);
  const gesto = useRef<Gesto | null>(null);
  const sup = useRef(false);
  const arrasto = useRef<{ id: string; dia: number | null } | null>(null);
  const excluido = useRef<Evento | null>(null);
  const redesenhar = () => S.mudou();

  useEffect(() => {
    guardarVisao(modo);
    abriuCalendario();
  }, [modo]);
  // a rolagem da grade começa umas 2 horas antes de agora
  useEffect(() => {
    if (rolo.current) rolo.current.scrollTop = Math.max(0, (Math.min(agoraH() ?? 9, 18) - H0 - 2) * ALT);
  }, [modo]);
  // a linha do agora anda
  const [, setTique] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTique((n) => n + 1), 60e3);
    return () => clearInterval(t);
  }, []);

  // outro mês: a ponte manda sob demanda
  const pb = partes(base);
  const p1 = deParts(pb.ano, pb.mes, 1);
  useEffect(() => garantirDias(p1 - sem(p1), p1 - sem(p1) + 41), [p1]);

  const perguntarEscopo = (nome: string, verbo = "Mudar") => new Promise<string | null>((ok) => setEscopo({ nome, verbo, ok }));
  const ALCANCE: Record<string, string> = { todos: " (a série inteira)", este: " (só este)", seguintes: " (este e os seguintes)" };
  const avisoMudou = (titulo: string, d: number | null, ini: number | null, fim: number | null, { serie = false, escopo: e = "todos", ev = null as Evento | null } = {}) => {
    const o = ev ? deOnde(ev) : null;
    avisar(
      <>
        <b>{titulo}</b>: {d === null ? "sem data" : rotData(d).toLowerCase()}
        {ini !== null ? `, ${hh(ini)}–${hh(fim ?? ini + 0.5)}` : ""}
        {serie || e !== "todos" ? ALCANCE[e] : ""}
        {o === "google" ? " · vai para o Google Agenda" : o === "demo" ? " · na agenda de demonstração" : ""}
      </>,
    );
  };
  /** Muda o horário de um cartão; num evento que se repete, pergunta o alcance antes. */
  const moverItem = async (id: string, d: number, ini: number, fim: number, de: number | null) => {
    const ev = evento(id);
    if (ev) {
      let e = "todos";
      if (ev.rep && de !== null) {
        const r = await perguntarEscopo(ev.titulo);
        if (!r) return redesenhar();
        e = r;
      }
      mudarEvento(id, { data: isoDe(d), ini, fim }, ev.rep && de !== null ? { escopo: e, de } : {});
      avisoMudou(ev.titulo, d, ini, fim, { serie: !!ev.rep, escopo: e, ev });
      return;
    }
    const t = tarefa(id);
    if (!t) return;
    mudarTarefa(id, { data: isoDe(d), hora: hh(ini), fim: hh(fim) });
    avisoMudou(t.titulo, d, ini, fim);
  };

  // ---------------------------------------------------------------- navegar
  const irDia = (d: number) => {
    S.cal.base = d;
    if (modo === "dia") ir("agenda/dia/" + isoDe(d));
    else redesenhar();
  };
  const navegar = (k: number) => {
    if (modo === "mes") irDia(deParts(pb.ano, pb.mes + k, 1));
    else irDia(base + (modo === "semana" ? 7 * k : k));
  };
  const criar = () => {
    const h = Math.min(H1 - 1, Math.ceil((agoraH() ?? 9) * 2) / 2);
    setCartao({ novo: { dia: modo === "dia" ? base : H, ini: h, fim: h + 1 } });
  };

  // ---------------------------------------------------------------- a lateral
  const semData = A.tarefas.filter((t) => ve(t) && !t.feita && diaDaTarefa(t) === null);
  const tem = new Set<number>([...A.eventos.map((x) => dn(x.data)!), ...A.tarefas.filter((t) => !t.feita && t.data).map((t) => dn(t.data)!)]);
  const corMenu = (ancora: HTMLElement, nome: string, cor: string, mudar: (c: string) => void) =>
    setMenu({
      ancora,
      esquerda: true,
      conteudo: (
        <>
          <h4>Cor de {nome}</h4>
          <div className="agd-cores-m">
            <Cores
              sel={cor}
              aoEscolher={(c) => {
                mudar(c);
                setMenu(null);
              }}
            />
          </div>
        </>
      ),
    });
  const lado = (
    <aside className="agd-lado" id="agd-lado" aria-label="Listas" onDragStart={(e) => aoComecarArrasto(e)} onDragEnd={() => aoFimArrasto()}>
      <div data-tour="agd.mini">
        <MiniMes
          ano={pb.ano}
          mes={pb.mes}
          sel={base}
          aoEscolher={irDia}
          marca={(d) => (tem.has(d) ? "tem" : "")}
          nav={
            <span className="direita">
              <button className="btn-ic nu" title="Mês anterior" onClick={() => irDia(deParts(pb.ano, pb.mes - 1, 1))}>
                <Ic n="arrowleft" />
              </button>
              <button className="btn-ic nu" title="Próximo mês" onClick={() => irDia(deParts(pb.ano, pb.mes + 1, 1))}>
                <Ic n="seta" />
              </button>
            </span>
          }
        />
      </div>
      <div className="agd-li-sec agd-semdata" data-tour="agd.semdata">
        <div className="agd-li-t">
          <span>Sem data</span>
          <small>{semData.length}</small>
        </div>
        <p className="agd-vazio-p">Arraste para um dia ou um horário.</p>
        {semData.map((t) => (
          <div key={t.id} className="agd-sd" draggable data-arrasta={t.id} onClick={() => setCartao({ id: t.id })}>
            <i className={`agd-chk-mini prio-${t.prioridade || 0}`} />
            <span>{t.titulo}</span>
          </div>
        ))}
      </div>
      <div className="agd-li-sec" data-tour="agd.cal-agendas">
        <div className="agd-li-t">
          <span>Agendas de eventos</span>
          <button className="btn-ic nu" id="agd-nova-agenda" title="Nova agenda" onClick={() => setNovaAgenda(true)}>
            <Ic n="plus" />
          </button>
        </div>
        {A.agendas.map((c) => (
          <label key={c.id} className="agd-li agd-filtro">
            <input
              type="checkbox"
              style={{ accentColor: c.cor }}
              checked={!S.cal.foraCal.has(c.id)}
              onChange={(e) => {
                S.cal.foraCal[e.target.checked ? "delete" : "add"](c.id);
                redesenhar();
              }}
            />
            <span>{c.nome}</span>
            <button
              type="button"
              className="agd-bola-b"
              style={dc(c.cor)}
              title={`Mudar a cor da agenda ${c.nome}`}
              onClick={(e) => {
                e.preventDefault();
                corMenu(e.currentTarget, c.nome, c.cor, (cor) => {
                  corDeAgenda(c.id, cor);
                  avisar(
                    <>
                      A agenda <b>{c.nome}</b> mudou de cor: os eventos dela mudam junto.
                    </>,
                  );
                });
              }}
            />
          </label>
        ))}
      </div>
      <div className="agd-li-sec" data-tour="agd.cal-listas">
        <div className="agd-li-t">
          <span>Listas de tarefas</span>
        </div>
        {A.listas.map((d) => (
          <label key={d.id} className="agd-li agd-filtro">
            <input
              type="checkbox"
              style={{ accentColor: d.cor }}
              checked={!S.cal.fora.has(d.id)}
              onChange={(e) => {
                S.cal.fora[e.target.checked ? "delete" : "add"](d.id);
                redesenhar();
              }}
            />
            <span>{d.nome}</span>
            <button
              type="button"
              className="agd-bola-b"
              style={dc(d.cor)}
              title={`Mudar a cor da lista ${d.nome}`}
              onClick={(e) => {
                e.preventDefault();
                corMenu(e.currentTarget, d.nome, d.cor, (cor) => {
                  editarLista(d.id, { cor });
                  avisar(
                    <>
                      A lista <b>{d.nome}</b> mudou de cor: vale para as tarefas dela em todo o LifeOS.
                    </>,
                  );
                });
              }}
            />
          </label>
        ))}
        <label className="agd-li agd-filtro" data-tour="agd.cal-habitos">
          <input
            type="checkbox"
            id="agd-cal-hab"
            checked={S.cal.habitos}
            onChange={(e) => {
              S.cal.habitos = e.target.checked;
              redesenhar();
            }}
          />
          <Ic n="flame" />
          <span>Hábitos com horário</span>
        </label>
        <div className="agd-legenda" data-tour="agd.cal-legenda">
          <span>
            <i className="ev" />
            Evento
          </span>
          <span>
            <i className="t" />
            Tarefa
          </span>
          <span>
            <i className="prop" />
            Proposta do Claude
          </span>
        </div>
      </div>
      <div className="agd-li-sec" data-tour="agd.conflitos">
        <div className="agd-li-t">
          <span>Conflitos</span>
          <small>{A.conflitos.filter((c) => !c.resolvido).length}</small>
        </div>
        {A.conflitos.map((c) => (
          <CartaoDoConflito key={c.id} c={c} />
        ))}
      </div>
    </aside>
  );

  // ---------------------------------------------------------------- a barra
  const s0 = base - sem(base);
  const tit = modo === "mes" ? tituloDoMes(base) : modo === "semana" ? `${partes(s0).dia} – ${dataCurta(s0 + 6)}` : cap(dataCheia(base));
  const barra = (
    <header className="agd-cab agd-cal-cab" data-tour="agd.cal-barra">
      <button
        className="btn-ic nu agd-alt-lado"
        id="agd-alt-lado"
        data-tour="agd.alt-lado"
        title="Mostrar ou esconder a lateral"
        onClick={() => {
          if (matchMedia("(max-width: 760px)").matches) S.gaveta = !S.gaveta;
          else S.lado = !S.lado;
          redesenhar();
        }}
      >
        <Ic n="menu" />
      </button>
      <h1>{tit}</h1>
      <div className="agd-cab-a">
        <button className="btn p" id="agd-cal-novo" data-tour="agd.cal-criar" title="Criar um evento ou uma tarefa" onClick={criar}>
          <Ic n="plus" />
          Criar
        </button>
        <button className="btn-ic nu" title="Anterior" onClick={() => navegar(-1)}>
          <Ic n="arrowleft" />
        </button>
        <button className="btn p" data-cal-hoje="" data-tour="agd.cal-hoje" onClick={() => irDia(H)}>
          Hoje
        </button>
        <button className="btn-ic nu" title="Próximo" onClick={() => navegar(1)}>
          <Ic n="seta" />
        </button>
        <div className="seg" data-tour="agd.cal-modo">
          <a className={modo === "mes" ? "on" : undefined} href="#/agenda/calendario">
            Mês
          </a>
          <a className={modo === "semana" ? "on" : undefined} href="#/agenda/semana">
            Semana
          </a>
          <a className={modo === "dia" ? "on" : undefined} href={`#/agenda/dia/${isoDe(base)}`}>
            Dia
          </a>
        </div>
      </div>
    </header>
  );

  // ---------------------------------------------------------------- cartões
  const chipEv = (x: Evento, d: number) => {
    const p = estadoProposta(x);
    return (
      <button
        key={"e" + x.id}
        className={["agd-chip ev", p ? "prop" : "", x.conflito ? "conf" : "", x.pendente ? "pend" : ""].filter(Boolean).join(" ")}
        style={dc(corDaAgenda(x.agenda))}
        draggable
        data-arrasta={x.id}
        data-de={d}
        data-tour={p ? "agd.cal-prop" : "agd.cal-cartao"}
        title={`${x.titulo} · evento${x.rep ? " · " + repeticaoTxt(x) : ""}${x.pendente ? " · pendente: o Claude ainda não confirmou no Google Agenda" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          setCartao({ id: x.id, de: d });
        }}
      >
        {x.ini === null ? null : <b>{hh(x.ini)}</b>}
        {x.titulo}
      </button>
    );
  };
  const chipT = (t: Tarefa) => (
    <button
      key={"t" + t.id}
      className={t.feita ? "agd-chip t feita" : "agd-chip t"}
      style={dc(corDaLista(t.lista))}
      draggable
      data-arrasta={t.id}
      data-tour="agd.cal-cartao"
      title={`${t.titulo} · tarefa`}
      onClick={(e) => {
        e.stopPropagation();
        if ((e.target as HTMLElement).closest("[data-feito]")) return concluir(t.id);
        setCartao({ id: t.id });
      }}
    >
      <i className={`agd-chk-mini prio-${t.prioridade || 0}`} data-feito={t.id} title={t.feita ? "Reabrir" : "Concluir"} />
      {t.hora ? <b>{t.hora}</b> : null}
      {t.titulo}
    </button>
  );
  const chipH = (h: Habito) => (
    <span key={"h" + h.id} className="agd-chip hab" style={dc(corDaLista(h.lista))}>
      <Ic n="flame" />
      {h.nome}
    </span>
  );

  // ---------------------------------------------------------------- mês
  const mes = () => {
    const ini = p1 - sem(p1);
    const ult = partes(deParts(pb.ano, pb.mes + 1, 0)).dia;
    const semanas = Math.ceil((sem(p1) + ult) / 7);
    const grade: number[][] = Array.isArray(loja_grade()) ? loja_grade() : [];
    return (
      <div className="agd-mes" data-tour="agd.cal-grade">
        <div className="agd-mes-sem">
          {DIAS.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </div>
        <div className="agd-mes-g" style={{ "--sem": semanas } as CSSProperties}>
          {Array.from({ length: semanas * 7 }, (_, k) => {
            const d = ini + k;
            const pd = partes(d);
            const { evs, ts, hs } = itensCal(d);
            const todos = [...evs.map((x) => chipEv(x, d)), ...ts.map(chipT), ...hs.map(chipH)];
            const sw = 51 - Math.floor((H - sem(H) - (d - sem(d))) / 7);
            const frac = sw >= 0 && sw <= 51 && d <= H ? grade[sw]?.[sem(d)] : undefined;
            return (
              <div
                key={d}
                className={["agd-mes-d", pd.mes !== pb.mes ? "fora" : "", d === H ? "hoje" : "", d < H ? "passou" : ""].filter(Boolean).join(" ")}
                data-drop-dia={d}
                data-tour="agd.cal-dia"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("a, button, .agd-chip")) return;
                  setCartao({ novo: { dia: d, ini: 9, fim: 10 } });
                }}
              >
                <div className="agd-mes-n">
                  <a href={`#/agenda/dia/${isoDe(d)}`} title={cap(dataCheia(d))}>
                    {pd.dia}
                    {pd.dia === 1 ? " " + MESES[pd.mes] : ""}
                  </a>
                  {frac !== undefined && frac !== null ? <i className="agd-hab-ind" title={`${Math.round(frac * 6)} de 6 hábitos`} style={{ "--v": frac.toFixed(2) } as CSSProperties} /> : null}
                </div>
                <div className="agd-mes-l">
                  {todos.slice(0, 4)}
                  {todos.length > 4 ? (
                    <a className="agd-mais" href={`#/agenda/dia/${isoDe(d)}`}>
                      +{todos.length - 4} mais
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------- semana e dia: a grade de horas
  const horas = (dias: number[]) => {
    const agora = agoraH();
    return (
      <div className="agd-sem" data-tour="agd.cal-grade" style={{ "--n": dias.length } as CSSProperties}>
        <div className="agd-sem-cab" data-tour="agd.cal-dias">
          <span />
          {dias.map((d) => (
            <a key={d} className={d === H ? "hoje" : undefined} href={`#/agenda/dia/${isoDe(d)}`}>
              <small>{DIAS[sem(d)]}</small>
              <b>{partes(d).dia}</b>
            </a>
          ))}
        </div>
        <div className="agd-sem-dia" data-tour="agd.cal-diatodo">
          <span className="suave">dia todo</span>
          {dias.map((d) => {
            const { evs, ts } = itensCal(d);
            return (
              <div key={d} data-drop-dia={d}>
                {evs.filter((x) => x.ini === null).map((x) => chipEv(x, d))}
                {ts.filter((t) => !t.hora).map(chipT)}
              </div>
            );
          })}
        </div>
        <div className="agd-sem-rolo" id="agd-sem-rolo" data-tour="agd.cal-horas" ref={rolo}>
          <div className="agd-sem-g" style={{ height: (H1 - H0) * ALT }}>
            <div className="agd-horas">
              {Array.from({ length: H1 - H0 }, (_, k) => H0 + k).map((h) => (
                <span key={h} style={{ top: (h - H0) * ALT }}>
                  {String(h).padStart(2, "0")}:00
                </span>
              ))}
            </div>
            {dias.map((d) => (
              <div key={d} className={d === H ? "agd-sem-col hoje" : "agd-sem-col"} data-drop-hora={d} data-tour="agd.cal-coluna" onPointerDown={(e) => aoApertar(e, d)}>
                {comHorario(d).map((i) => bloco(i, d))}
                {d === H && agora !== null ? <i className="agd-agora" style={{ top: (agora - H0) * ALT }} title="Agora" /> : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };
  const bloco = (i: Bloco, d: number) => {
    const fim = Math.min(H1, i.fim);
    const ini = Math.max(H0, i.ini);
    const w = 100 / (i.cols || 1);
    const ev = i.ev;
    const p = ev ? estadoProposta(ev) : null;
    const hab = i.tipo === "habito";
    const tar = i.tipo === "tarefa";
    const tipo = hab ? "hábito" : tar ? "tarefa" : p ? "proposta do Claude" : "evento";
    const link = ev?.link || "";
    const cls = ["agd-bloco", i.tipo, (fim - ini) * ALT < 36 ? "curto" : "", p ? "prop" : "", ev?.conflito ? "conf" : "", ev?.pendente ? "pend" : "", tar && i.t?.feita ? "feita" : ""].filter(Boolean).join(" ");
    const abrir = () => setCartao({ id: i.id, de: d });
    return (
      <div
        key={i.tipo + i.id}
        className={cls}
        style={dc(i.cor, { top: (ini - H0) * ALT, height: Math.max(20, (fim - ini) * ALT - 2), left: `calc(${(i.col || 0) * w}% + 2px)`, width: `calc(${w}% - 4px)` })}
        {...(hab
          ? {}
          : {
              role: "button",
              tabIndex: 0,
              "data-bloco": i.id,
              "data-tour": p ? "agd.cal-prop" : "agd.cal-cartao",
              onClick: (e: ME) => {
                if (sup.current) return;
                if ((e.target as HTMLElement).closest("[data-entrar]")) return;
                if ((e.target as HTMLElement).closest("[data-feito]")) {
                  e.stopPropagation();
                  return concluir(i.id);
                }
                abrir();
              },
              onKeyDown: (e: KE) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  abrir();
                }
              },
            })}
        title={`${i.titulo} · ${tipo}${ev?.rep ? " · " + repeticaoTxt(ev) : ""}${ev?.pendente ? " · pendente: o Claude ainda não confirmou no Google Agenda" : ""}`}
      >
        <b>
          {tar ? <i className={`agd-chk-mini prio-${i.t?.prioridade || 0}`} data-feito={i.id} title={i.t?.feita ? "Reabrir" : "Concluir"} /> : null}
          <span>{i.titulo}</span>
        </b>
        <small>
          {hh(i.ini)}–{hh(fim)}
          {p === "aguarda" ? " · falta o seu ok" : ""}
          {ev?.pendente ? " · pendente" : ""}
          {ev?.rep ? <Ic n="repetir" /> : null}
          {ev && /^https?:\/\//i.test(link) ? (
            <a className="agd-entrar" data-entrar href={link} target="_blank" rel="noopener noreferrer" title={`Entrar na chamada: ${link}`}>
              <Ic n="video" />
            </a>
          ) : ev && link ? (
            <Ic n="link" />
          ) : null}
          {ev?.pessoas.length ? <Ic n="users" /> : null}
          {(ev ?? i.t)?.anexos.length ? <Ic n="fileup" /> : null}
        </small>
        {hab ? null : <i className="agd-alca" data-alca title="Arraste para mudar a duração" />}
      </div>
    );
  };

  // ---------------------------------------------------------------- os gestos na grade
  const colEm = (x: number) => {
    const cs = [...(raiz.current?.querySelectorAll<HTMLElement>(".agd-sem-col") ?? [])];
    return cs.find((c) => {
      const r = c.getBoundingClientRect();
      return x >= r.left && x < r.right;
    }) || (cs.length && x < cs[0]!.getBoundingClientRect().left ? cs[0] : cs[cs.length - 1]);
  };
  const horaEm = (col: HTMLElement, y: number, arred = Math.round) => H0 + arred((y - col.getBoundingClientRect().top) / ALT / PASSO) * PASSO;
  const fantasma = (g: Gesto, col: HTMLElement, ini: number, fim: number, titulo: string, cor: string) => {
    let f = g.fant;
    if (!f) {
      f = g.fant = document.createElement("div");
      f.className = "agd-bloco agd-fantasma";
    }
    if (f.parentElement !== col) col.append(f);
    f.style.cssText = `--dc:${cor};top:${(ini - H0) * ALT}px;height:${Math.max(12, (fim - ini) * ALT - 2)}px;left:2px;width:calc(100% - 4px)`;
    f.replaceChildren();
    const b = document.createElement("b");
    const s = document.createElement("span");
    s.textContent = titulo;
    b.append(s);
    const sm = document.createElement("small");
    sm.textContent = `${hh(ini)}–${hh(fim)}`;
    f.append(b, sm);
  };
  const aoMover = (e: PointerEvent) => {
    const g = gesto.current;
    if (!g) return;
    if (!g.moveu) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5) return;
      g.moveu = true;
      raiz.current?.classList.add("agd-arrastando");
      g.el?.classList.add("saindo");
    }
    if (g.tipo === "mover") {
      const col = colEm(e.clientX);
      if (!col) return;
      g.ini = Math.max(H0, Math.min(H1 - g.dur, horaEm(col, e.clientY - g.dy)));
      g.dia = +col.dataset.dropHora!;
      fantasma(g, col, g.ini, g.ini + g.dur, g.bloco!.titulo, g.bloco!.cor);
    } else if (g.tipo === "tam") {
      g.fim = Math.max(g.ini + PASSO, Math.min(H1, horaEm(g.col, e.clientY)));
      fantasma(g, g.col, g.ini, g.fim, g.bloco!.titulo, g.bloco!.cor);
    } else {
      const h = Math.max(H0, Math.min(H1, horaEm(g.col, e.clientY)));
      g.ini = Math.min(g.h0, h);
      g.fim = Math.max(g.h0 + PASSO * 2, h);
      if (h < g.h0) g.fim = g.h0;
      if (g.fim - g.ini < PASSO * 2) g.fim = g.ini + PASSO * 2;
      fantasma(g, g.col, g.ini, g.fim, "(sem título)", "var(--link)");
    }
  };
  const aoSoltar = (e: PointerEvent) => {
    const g = gesto.current;
    document.removeEventListener("pointermove", aoMover);
    document.removeEventListener("pointerup", aoSoltar);
    document.removeEventListener("pointercancel", aoSoltar);
    if (!g) return;
    gesto.current = null;
    g.fant?.remove();
    g.el?.classList.remove("saindo");
    raiz.current?.classList.remove("agd-arrastando");
    if (e.type === "pointercancel") return;
    if (g.tipo === "novo") {
      const ini = g.moveu ? g.ini : Math.min(H1 - 1, Math.floor(g.h0 * 2) / 2);
      const fim = g.moveu ? g.fim : ini + 1;
      setCartao({ novo: { dia: g.dia, ini, fim } });
      return;
    }
    if (!g.moveu) return; // foi só um clique: o clique abre a janela
    sup.current = true;
    setTimeout(() => (sup.current = false), 0);
    if (g.tipo === "mover") void moverItem(g.id!, g.dia, g.ini, g.ini + g.dur, g.dia0);
    else void moverItem(g.id!, g.dia0, g.ini, g.fim, g.dia0);
  };
  const aoApertar = (e: PE<HTMLDivElement>, d: number) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const alvo = e.target as HTMLElement;
    if (alvo.closest("[data-feito], a")) return;
    const col = e.currentTarget;
    const bl = alvo.closest<HTMLElement>("[data-bloco]");
    if (bl) {
      const i = comHorario(d).find((x) => x.id === bl.dataset.bloco);
      if (!i) return;
      gesto.current = { tipo: alvo.closest("[data-alca]") ? "tam" : "mover", id: i.id, bloco: i, el: bl, col, x0: e.clientX, y0: e.clientY, ini: i.ini, fim: i.fim, dur: i.fim - i.ini, dia: d, dia0: d, dy: e.clientY - bl.getBoundingClientRect().top, h0: 0, moveu: false };
    } else if (!alvo.closest(".agd-bloco")) {
      gesto.current = { tipo: "novo", col, dia: d, dia0: d, x0: e.clientX, y0: e.clientY, h0: Math.max(H0, Math.min(H1 - 0.5, horaEm(col, e.clientY, Math.floor))), ini: 0, fim: 0, dur: 0, dy: 0, moveu: false };
    }
    if (!gesto.current) return;
    e.preventDefault();
    document.addEventListener("pointermove", aoMover);
    document.addEventListener("pointerup", aoSoltar);
    document.addEventListener("pointercancel", aoSoltar);
  };
  useEffect(
    () => () => {
      document.removeEventListener("pointermove", aoMover);
      document.removeEventListener("pointerup", aoSoltar);
      document.removeEventListener("pointercancel", aoSoltar);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ---------------------------------------------------------------- arrastar (nativo): dar data e horário, mudar de dia
  const limpar = () => raiz.current?.querySelectorAll(".drop-on").forEach((n) => n.classList.remove("drop-on"));
  const aoComecarArrasto = (e: DragEvent) => {
    const x = (e.target as HTMLElement).closest?.<HTMLElement>("[data-arrasta]");
    if (!x) return;
    const dz = x.closest<HTMLElement>("[data-drop-dia]");
    arrasto.current = { id: x.dataset.arrasta!, dia: x.dataset.de ? +x.dataset.de : dz ? +dz.dataset.dropDia! : null };
    e.dataTransfer.setData("text/plain", x.dataset.arrasta!);
    e.dataTransfer.effectAllowed = "move";
    x.classList.add("arrastando");
    raiz.current?.classList.add("arrastando");
  };
  const aoFimArrasto = () => {
    arrasto.current = null;
    limpar();
    raiz.current?.classList.remove("arrastando");
    raiz.current?.querySelectorAll(".arrastando").forEach((n) => n.classList.remove("arrastando"));
  };
  const alvoDoDrop = (e: DragEvent) => (e.target as HTMLElement).closest<HTMLElement>("[data-drop-dia], [data-drop-hora]");
  const aoPassar = (e: DragEvent) => {
    if (!arrasto.current) return;
    const a = alvoDoDrop(e);
    if (!a) return;
    e.preventDefault();
    limpar();
    a.classList.add("drop-on");
  };
  const aoSoltarArrasto = (e: DragEvent) => {
    const a = alvoDoDrop(e);
    const id = e.dataTransfer.getData("text/plain") || arrasto.current?.id;
    const de = arrasto.current?.dia ?? null;
    if (!id || !a) return;
    e.preventDefault();
    limpar();
    const ev = evento(id);
    if (ev) {
      const dur = (ev.fim ?? (ev.ini ?? 9) + 1) - (ev.ini ?? 9);
      if (a.dataset.dropHora !== undefined) {
        const d = +a.dataset.dropHora;
        const r = a.getBoundingClientRect();
        const h = Math.max(H0, Math.min(H1 - dur, H0 + Math.round(((e.clientY - r.top) / ALT) * 4) / 4));
        void moverItem(id, d, h, h + dur, de);
      } else if (a.dataset.dropDia !== undefined && +a.dataset.dropDia !== (de ?? dn(ev.data))) void moverItem(id, +a.dataset.dropDia, ev.ini ?? 9, ev.fim ?? 10, de);
      return;
    }
    const t = tarefa(id);
    if (!t) return;
    if (a.dataset.dropHora !== undefined) {
      const d = +a.dataset.dropHora;
      const r = a.getBoundingClientRect();
      const h = Math.max(H0, Math.min(H1 - 1, H0 + Math.round(((e.clientY - r.top) / ALT) * 2) / 2));
      const dur = t.hora && t.fim ? emH(t.fim)! - emH(t.hora)! : 1;
      mudarTarefa(t.id, { data: isoDe(d), hora: hh(h), fim: hh(h + dur) });
      avisar(
        <>
          <b>{t.titulo}</b>: {rotData(d).toLowerCase()}, {hh(h)}–{hh(h + dur)}
        </>,
      );
      return;
    }
    const d = +a.dataset.dropDia!;
    mudarTarefa(t.id, { data: isoDe(d), hora: null, fim: null });
    avisar(
      <>
        <b>{t.titulo}</b>: {rotData(d).toLowerCase()}
      </>,
    );
  };

  const centro: ReactNode = modo === "mes" ? mes() : modo === "semana" ? horas(Array.from({ length: 7 }, (_, k) => s0 + k)) : horas([base]);
  return (
    <>
      {lado}
      <section className="agd-centro" id="agd-centro" onDragStart={aoComecarArrasto} onDragEnd={aoFimArrasto} onDragOver={aoPassar} onDrop={aoSoltarArrasto}>
        {barra}
        {centro}
      </section>
      {cartao ? (
        <JanelaDoCartao
          abrir={cartao}
          aoFechar={() => setCartao(null)}
          perguntarEscopo={perguntarEscopo}
          avisoMudou={avisoMudou}
          aoExcluirEvento={(x) => {
            excluido.current = x;
          }}
          desfazer={excluido}
        />
      ) : null}
      {escopo ? (
        <PerguntaDoEscopo
          nome={escopo.nome}
          verbo={escopo.verbo}
          aoEscolher={(e) => {
            escopo.ok(e);
            setEscopo(null);
          }}
        />
      ) : null}
      {novaAgenda ? <JanelaAgenda aoFechar={() => setNovaAgenda(false)} /> : null}
      <Menu menu={menu} aoFechar={() => setMenu(null)} />
    </>
  );
}

/** A grade de hábitos da casca (`grade_habitos` do estado): a barrinha dos hábitos no mês. */
const loja_grade = (): number[][] => (Array.isArray(loja.estado?.grade_habitos) ? loja.estado.grade_habitos : []);

/** Um conflito da lateral (e da janela do cartão): os dois compromissos, a sugestão e o que fazer. */
export function CartaoDoConflito({ c, aoAgir }: { c: Conflito; aoAgir?: () => void }) {
  const avisar = useAvisos();
  return (
    <div className={c.resolvido ? "agd-conf ok" : "agd-conf"}>
      <div className="agd-conf-q">
        {c.resolvido ? <Ic n="okc" className="st sucesso" /> : <Ic n="flag" className="st perigo" />}
        <b>{c.quando}</b>
      </div>
      <p>
        {c.a} <span className="suave">×</span> {c.b}
      </p>
      <p className="suave">
        <Ic n="sparkle" /> {c.sugestao}
      </p>
      {c.resolvido ? (
        <span className="p suave">Resolvido{c.porChat ? " pela sugestão" : ": você mudou o horário"}.</span>
      ) : (
        <div className="linha-flex quebra">
          {c.sug ? (
            <button
              className="btn p ok"
              data-conf-aplicar={c.id}
              onClick={() => {
                const x = resolverConflito(c.id);
                aoAgir?.();
                if (x)
                  avisar(
                    <>
                      Pronto: <b>{x.nome}</b> agora vai das {hh(x.ini)} às {hh(x.fim)}. O conflito sumiu do calendário.
                    </>,
                  );
                else avisar("Não achei um horário para mover sozinho: arraste um dos cartões no calendário.");
              }}
            >
              <Ic n="check" />
              Aplicar
            </button>
          ) : null}
          <button
            className="btn p"
            data-conf={c.id}
            onClick={() => {
              aoAgir?.();
              chatUi.abrir(`Resolver o conflito de ${c.quando.toLowerCase()}: ${c.a} × ${c.b}. Sugestão do LifeOS: ${c.sugestao}`);
            }}
          >
            <Ic n="sparkle" />
            Resolver com o Claude
          </button>
        </div>
      )}
    </div>
  );
}
export { aceitarProposta, estadoProposta };
