// Os widgets do Início (o catálogo de paginas/_widgets.js, da casca antiga em React). Cada parte nativa do LifeOS e cada
// app tem um widget; um artefato também pode virar widget. O corpo de cada um recebe o tamanho (`w` em colunas de 12,
// `h` em linhas, `t`: pequeno, médio ou grande) e mostra mais quando cresce.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAvisos } from "@lifeos/ui";
import { chatUi } from "../../chat/Chat.tsx";
import { Ic } from "../../icones.tsx";
import { loja } from "../../loja.ts";
import { ir } from "../../rotas.ts";
import { ha } from "../../texto.ts";
import { ESTADOS, SANDBOX, acaoNoPlugin, comTema, listaDeApps, temaAgora, urlLocal, type App } from "../apps/dados.ts";
import { PADRAO, lerPassos, type NoCatalogo } from "./arranjo.ts";
import * as D from "./dados.ts";

export type Tam = "p" | "m" | "g";
export interface Ctx {
  /** O id do widget (`app:<slug>`, `artefato:<slug>`…). */
  id: string;
  w: number;
  h: number;
  t: Tam;
}
export interface Widget extends NoCatalogo {
  nome: string;
  curto?: string;
  ic: string;
  rota: string;
  min: [number, number];
  tour?: string;
  /** O corpo: um componente de módulo (o mesmo a cada catálogo, para o iframe e o 3D não remontarem). */
  Corpo: (p: Ctx) => ReactNode;
  conta?: () => number;
}

const tem3d = () => import(/* @vite-ignore */ "/assets/tres.js" as string);
/** O "tema" muda no `<html data-tema>`: quem precisa (iframes, 3D) ouve por aqui. */
function aoMudarTema(f: () => void) {
  const mo = new MutationObserver(f);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
  return () => mo.disconnect();
}

// ------------------------------------------------------------------ Entregas
const TIPOS_ENTREGA: Record<string, string> = { plano: "calgrid", resumo: "doc", achado: "target", relatorio: "bars", rascunho: "pencil", resposta: "sparkle", criado: "box", problema: "xc" };
function Entregas({ h, t }: Ctx) {
  const n = Math.max(1, h * 2 - (t === "p" ? 2 : 1));
  const lista = D.entregas().slice(0, n);
  if (!lista.length)
    return (
      <div className="wd-lista">
        <div className="vazio">
          <p>Nenhuma entrega por enquanto.</p>
        </div>
      </div>
    );
  return (
    <div id="ini-runs" className="wd-lista">
      {lista.map((e) => (
        <div key={e.execucao} className={`item compacto en-item ${e.lida ? "lida" : ""}`}>
          <Ic n={TIPOS_ENTREGA[e.tipo] || "sparkle"} className={`en-ic ${e.tipo}`} />
          <div className="corpo">
            <a className="tit" href={`#/entregas/${encodeURIComponent(e.execucao)}`}>
              {e.titulo}
            </a>
            {t === "p" ? null : <div className="en-resumo p">{e.resumo}</div>}
          </div>
          <div className="fim">
            {e.lida ? null : <i className="en-nova" title="Nova" />}
            <span>{ha(e.quando)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Aprovações
function Aprovacoes({ h }: Ctx) {
  const ag = D.aguardando();
  const n = Math.max(1, h - 1);
  if (!ag.length)
    return (
      <div id="ini-aviso" className="wd-avisos">
        <div className="wd-vazio">
          <Ic n="okc" className="st sucesso" />
          <span>Nada espera você.</span>
        </div>
      </div>
    );
  return (
    <div id="ini-aviso" className="wd-avisos">
      {ag.slice(0, n).map((r) => {
        const e = (Array.isArray(r.etapas) ? r.etapas : []).find((x: any) => x.estado === "aguardando");
        return (
          <a key={r.id} className="wd-aviso" href={`#/aprovacoes/${encodeURIComponent(r.id)}`}>
            <Ic n="relc" className="st feito" />
            <span>
              <b>{String(e?.aprova || r.titulo || "")}</b>
              <small>{String(r.entrega?.titulo || r.titulo || "")}</small>
            </span>
          </a>
        );
      })}
      {ag.length > n ? (
        <a className="p wd-mais" href="#/aprovacoes">
          e mais {ag.length - n}
        </a>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ Agenda
function Agenda({ h, t }: Ctx) {
  const avisar = useAvisos();
  const agora = D.agoraEmHoras();
  const prox = D.compromissosDeHoje().filter((i) => (i.fim ?? i.ini) >= agora);
  const abertas = D.tarefasAbertas();
  const mostrar = t === "p" ? prox.slice(0, 1) : prox.slice(0, Math.max(1, h - 2));
  return (
    <>
      <div className="wd-agenda" id="ini-agenda">
        {mostrar.length ? (
          mostrar.map((i) => (
            <a key={i.id} className={`wd-ev ${i.ini <= agora ? "agora" : ""}`} href={`#/agenda/item/${encodeURIComponent(i.id)}`}>
              <span className="mono">{D.hh(i.ini)}</span>
              <span className="wd-ev-t">{i.titulo}</span>
              {i.ini <= agora ? <small>agora</small> : null}
            </a>
          ))
        ) : (
          <p className="p suave">Nada mais com horário hoje.</p>
        )}
      </div>
      <ul className="mini-tarefas" id="ini-tarefas">
        {t === "p" ? (
          <li className="p suave">
            {abertas.length} {abertas.length === 1 ? "tarefa aberta" : "tarefas abertas"}
          </li>
        ) : abertas.length ? (
          abertas.slice(0, Math.max(1, h - 2)).map((x) => (
            <li key={x.id}>
              <label>
                <input
                  type="checkbox"
                  data-t={x.id}
                  onChange={() =>
                    setTimeout(() => D.concluirTarefa(x.id).catch((e) => avisar(`A tarefa não foi concluída: ${e?.message || "a ponte recusou."}`, { erro: true })), 250)
                  }
                />
                <span>{x.txt}</span>
              </label>
              {x.skill ? <span className="rotulo marca">{x.skill}</span> : null}
            </li>
          ))
        ) : (
          <li className="suave p">Tudo feito por hoje.</li>
        )}
      </ul>
    </>
  );
}

// ------------------------------------------------------------------ E-mail
function Email({ h }: Ctx) {
  const ps = D.emailsQuePrecisam();
  return (
    <div className="wd-lista" id="ini-email">
      <p className="wd-num">
        <b>{ps.length}</b> {ps.length === 1 ? "precisa" : "precisam"} de você
      </p>
      {ps.slice(0, Math.max(0, h - 2) * 2).map((x) => (
        <a key={x.id} className="wd-linha" href={`#/email/${encodeURIComponent(x.id)}`}>
          <b>{x.de}</b>
          <span>{x.assunto}</span>
          <small>{x.hora}</small>
        </a>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Diário
const BOCA: Record<number, string> = { 1: "M8.5 16.6c1.9-2 5.1-2 7 0", 2: "M9 15.6h6", 3: "M8.8 15.2h6.4", 4: "M8.6 14.2c1.9 2.2 4.9 2.2 6.8 0", 5: "M8 13.6h8c-.5 3.1-2.3 4.4-4 4.4s-3.5-1.3-4-4.4Z" };
const OLHOS: Record<number, string> = {
  1: '<path d="M8.2 9.3 10 10.2M15.8 9.3 14 10.2"/><circle cx="9.3" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="14.7" cy="11" r=".9" fill="currentColor" stroke="none"/>',
  2: '<path d="M8.4 10.6h2M13.6 10.6h2"/>',
  3: '<circle cx="9.3" cy="10.3" r="1" fill="currentColor" stroke="none"/><circle cx="14.7" cy="10.3" r="1" fill="currentColor" stroke="none"/>',
  4: '<circle cx="9.3" cy="10.1" r="1" fill="currentColor" stroke="none"/><circle cx="14.7" cy="10.1" r="1" fill="currentColor" stroke="none"/>',
  5: '<path d="M8.2 10.6c.6-1.2 1.8-1.2 2.4 0M13.4 10.6c.6-1.2 1.8-1.2 2.4 0"/>',
};
const HUMOR = ["", "Difícil", "Cansado", "Neutro", "Bom", "Ótimo"];
function Carinha({ n }: { n: number }) {
  return (
    <svg
      className={`carinha h${n}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: `<circle cx="12" cy="12" r="9.2"/>${OLHOS[n]}<path d="${BOCA[n]}" ${n === 5 ? 'fill="currentColor" fill-opacity=".18"' : ""}/>` }}
    />
  );
}
function Diario({ t }: Ctx) {
  const { texto, humor } = D.diarioDeHoje();
  const txt = texto.trim();
  return (
    <div id="ini-diario">
      {t === "p" ? null : <p className="wd-pergunta">{D.PERGUNTA}</p>}
      {txt ? (
        <p className="wd-citacao">
          “{txt.slice(0, 160)}
          {txt.length > 160 ? "…" : ""}”
        </p>
      ) : null}
      <div className="wd-faces">
        {[1, 2, 3, 4, 5].map((n) => (
          <a key={n} href="#/diario" className={humor === n ? "on" : ""} title={HUMOR[n]}>
            <Carinha n={n} />
          </a>
        ))}
      </div>
      <a className={`btn p ${txt ? "" : "pri"}`} href="#/diario">
        <Ic n="pencil" />
        {txt ? "Continuar" : "Escrever"}
      </a>
    </div>
  );
}

// ------------------------------------------------------------------ Hábitos (com o Skyline 3D)
const nivel = (v: number) => (v <= 0.02 ? 0 : v < 0.3 ? 1 : v < 0.55 ? 2 : v < 0.8 ? 3 : 4);
const DSEM = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
function Habitos({ w, t }: Ctx) {
  const [modo, setModo] = useState<"grafico" | "skyline">("grafico");
  const cena = useRef<HTMLDivElement>(null);
  const [dica, setDica] = useState<{ x: number; y: number; texto: string } | null>(null);
  const grade = D.gradeDeHabitos();
  const de = D.habitosDiarios();
  const dias = grade.flat().filter((v) => v > 0.02).length;
  const semanas = t === "p" ? 8 : Math.min(52, Math.max(12, Math.floor((w * 88) / 16)));
  const sem = grade.slice(-semanas);
  const seq = D.sequenciaDeHabitos(grade);
  useEffect(() => {
    if (modo !== "skyline" || !cena.current) return;
    let vivo = true;
    let sky: { destruir?: () => void } | null = null;
    const el = cena.current;
    tem3d()
      .then((m: any) => {
        if (!vivo) return;
        sky = m.skyline(el, {
          semanas: D.gradeDeHabitos(),
          aoPassar(p: any) {
            setDica(p ? { x: el.offsetLeft + p.x, y: el.offsetTop + p.y, texto: `${Math.round(p.valor * de)} de ${de} hábitos · ${DSEM[p.dia]}` } : null);
          },
        });
      })
      .catch(() => el.classList.add("sem-3d"));
    return () => {
      vivo = false;
      sky?.destruir?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo]);
  return (
    <>
      <div className="wd-hab-topo">
        <span className="p suave">
          <b style={{ color: "var(--marca)" }}>
            {seq} {seq === 1 ? "dia" : "dias"}
          </b>{" "}
          de sequência · {dias} dias com hábitos no ano
        </span>
        {t === "g" || w >= 6 ? (
          <div className="seg direita" id="ini-modo" data-tour="inicio.habitos-modo">
            <button className={modo === "grafico" ? "on" : ""} data-m="grafico" onClick={() => setModo("grafico")}>
              Gráfico
            </button>
            <button className={modo === "skyline" ? "on" : ""} data-m="skyline" onClick={() => setModo("skyline")}>
              <Ic n="cubo3" />
              Skyline 3D
            </button>
          </div>
        ) : null}
      </div>
      <div id="ini-grafico" hidden={modo !== "grafico"}>
        <div className="heat" id="ini-heat">
          {sem.map((s, k) =>
            s.map((v, d) => (
              <i key={`${k}-${d}`} data-n={nivel(v)} title={`${Math.round(v * de)} de ${de} hábitos · ${DSEM[d]}, há ${semanas - 1 - k} ${semanas - 1 - k === 1 ? "semana" : "semanas"}`} />
            )),
          )}
        </div>
        {t === "p" ? null : (
          <span className="heat-leg">
            Menos{" "}
            {[0, 1, 2, 3, 4].map((n) => (
              <i key={n} style={{ background: `var(--heat${n})` }} />
            ))}{" "}
            Mais
          </span>
        )}
      </div>
      {modo === "skyline" ? <div className="cena skyline" id="ini-skyline" ref={cena} /> : null}
      {dica && modo === "skyline" ? (
        <div className="dica-3d" id="ini-dica" style={{ left: dica.x, top: dica.y }}>
          {dica.texto}
        </div>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ Memória: a galáxia 3D
export const GX_TIPOS: Array<[string, string]> = [
  ["skill", "Skills"],
  ["rotina", "Rotinas"],
  ["app", "Apps"],
  ["appnota", "Notas dos apps"],
  ["artefato", "Artefatos"],
  ["nota", "Notas"],
];
export const GX_CORES: Record<string, string> = { claude: "#ff6a2b", skill: "#4f9bff", rotina: "#e6a817", app: "#1fc28a", appnota: "#7fe0bd", artefato: "#ef6fa3", nota: "#dfe4ff" };
export const GX_CORES_CLARO: Record<string, string> = { claude: "#c94a0c", skill: "#1a62d6", rotina: "#b27800", app: "#0e8a5f", appnota: "#2fa57c", artefato: "#cf2f72", nota: "#5866a0" };
const gxCor = (t: string) => ({ "--ce": GX_CORES[t] || GX_CORES.claude, "--cc": GX_CORES_CLARO[t] || GX_CORES_CLARO.claude }) as React.CSSProperties;
const gxOcultos = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem("lifeos-galaxia-ocultos") || "[]");
  } catch {
    return [];
  }
};
function Memoria(_: Ctx) {
  const raiz = useRef<HTMLDivElement>(null);
  const alvo = useRef<HTMLDivElement>(null);
  const gx = useRef<any>(null);
  const [ocultos, setOcultos] = useState<string[]>(gxOcultos);
  const [contagem, setContagem] = useState<Record<string, number> | null>(null);
  const [dica, setDica] = useState<{ c: any; x: number; y: number } | null>(null);
  const dicaEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    const el = alvo.current!;
    D.galaxia(true) // uma vez por visita ao Início, como na casca de hoje
      .then((corpos) => {
        if (!vivo) return null;
        setContagem(Object.fromEntries(GX_TIPOS.map(([t]) => [t, corpos.filter((c: any) => c.tipo === t).length])));
        return Promise.all([corpos, tem3d()]);
      })
      .then((r) => {
        if (!vivo || !r) return;
        const [corpos, t] = r as [any[], any];
        gx.current = t.galaxia(el, {
          corpos,
          cores: GX_CORES,
          coresClaro: GX_CORES_CLARO,
          ocultos: gxOcultos(),
          aoPassar: (c: any, pos: { x: number; y: number }) => setDica(c ? { c, x: pos.x, y: pos.y } : null),
          aoClicar: (c: any) => c?.rota && ir(c.rota),
        });
        (el as HTMLDivElement & { gx?: unknown }).gx = gx.current; // a API da cena à mão (testes e console), como antes
      })
      .catch(() => el.classList.add("sem-3d"));
    return () => {
      vivo = false;
      gx.current?.destruir?.();
      gx.current = null;
    };
  }, []);
  // a dica fica perto do cursor, sem sair do widget
  useEffect(() => {
    const d = dicaEl.current;
    const r = raiz.current;
    if (!d || !r || !dica) return;
    const W = r.clientWidth;
    const H = r.clientHeight;
    let x = dica.x + 14;
    let y = dica.y + 14;
    if (x + d.offsetWidth > W - 8) x = dica.x - d.offsetWidth - 14;
    if (y + d.offsetHeight > H - 8) y = dica.y - d.offsetHeight - 14;
    d.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
  }, [dica]);
  const alternar = (tipo: string) => {
    const on = ocultos.includes(tipo);
    gx.current?.filtrar?.(tipo, on);
    const o = new Set(ocultos);
    if (on) o.delete(tipo);
    else o.add(tipo);
    const v = [...o];
    setOcultos(v);
    try {
      localStorage.setItem("lifeos-galaxia-ocultos", JSON.stringify(v));
    } catch {
      /* sem armazenamento */
    }
  };
  const k = D.contasDaMemoria();
  return (
    <div className="gx" ref={raiz}>
      <div className="gx-cena" id="ini-gx" data-tour="inicio.gx-cena" ref={alvo} />
      <div className="gx-dica" id="ini-gx-dica" role="tooltip" hidden={!dica} ref={dicaEl}>
        {dica ? (
          <>
            <b>{String(dica.c.nome ?? "")}</b>
            <small>
              <i style={gxCor(dica.c.tipo)} />
              {String(dica.c.rotuloTipo ?? "")}
              {dica.c.grupo ? ` · ${dica.c.grupo}` : ""}
            </small>
            {dica.c.desc ? <p>{String(dica.c.desc)}</p> : null}
            <span className="gx-abrir">Clique para abrir</span>
          </>
        ) : null}
      </div>
      <div className="gx-chips" id="ini-gx-chips" data-tour="inicio.gx-chips">
        <a href="#/memoria/entrada" title="Notas que esperam destino">
          Caixa de entrada<b>{k.entrada ?? "…"}</b>
        </a>
        <a href="#/memoria/triagem" title="Propostas da triagem">
          Triagem<b>{k.triagem ?? "…"}</b>
        </a>
      </div>
      <div className="gx-legenda" id="ini-gx-leg" data-tour="inicio.gx-legenda">
        {GX_TIPOS.map(([t, nome]) => (
          <button key={t} className="gx-leg" data-tipo={t} aria-pressed={!ocultos.includes(t)} title={`Mostrar ou esconder ${nome.toLowerCase()}`} onClick={() => alternar(t)}>
            <i style={gxCor(t)} />
            {nome}
            <small data-n={t}>{contagem ? contagem[t] : ""}</small>
          </button>
        ))}
      </div>
      <div className="gx-ctl" data-tour="inicio.gx-zoom">
        <button className="btn-ic nu" data-gx="mais" title="Aproximar" onClick={() => gx.current?.zoom?.(0.7)}>
          <Ic n="plus" />
        </button>
        <button className="btn-ic nu" data-gx="menos" title="Afastar" onClick={() => gx.current?.zoom?.(1 / 0.7)}>
          <Ic n="minus" />
        </button>
        <button className="btn-ic nu" data-gx="centro" title="Recentrar" onClick={() => gx.current?.recentrar?.()}>
          <Ic n="target" />
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Próximas rotinas
function Rotinas({ h }: Ctx) {
  const rs = D.rotinasProximas();
  if (!rs.length) return <p className="p suave">Nenhuma rotina ligada.</p>;
  return (
    <ul className="mini-lista">
      {rs.slice(0, Math.max(2, h * 2 - 1)).map((r) => (
        <li key={r.id}>
          <Ic n="clock" />
          <span>{r.nome}</span>
          <small>{r.proxima}</small>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ Uso do plano
const SEM_DADO =
  "Sem leitura do plano ainda: a ponte lê o /usage do Claude Code ao subir, a cada 5 min enquanto o Claude trabalha e antes e depois de cada execução. O LifeOS não estima um percentual a partir do custo.";
function Uso({ t }: Ctx) {
  const pl = D.medidoresDoPlano();
  const cor = (p: number) => (p >= 85 ? "perigo" : p >= 60 ? "atencao" : "ok");
  const porque = pl.motivo || SEM_DADO;
  const barra = (nome: string, m: D.Janela) =>
    m.pct === null ? (
      <div key={nome} className="wd-pl wd-pl-sem" title={porque}>
        <div className="wd-pl-t">
          <span>{nome}</span>
          <b>—</b>
        </div>
        <div className="wd-pl-b" role="meter" aria-label={`${nome}: sem leitura`}>
          <i style={{ width: 0 }} />
        </div>
        <small>{pl.lido ? "sem leitura ainda" : "lendo…"}</small>
      </div>
    ) : (
      <div key={nome} className="wd-pl">
        <div className="wd-pl-t">
          <span>{nome}</span>
          <b>{m.pct}%</b>
        </div>
        <div className={`wd-pl-b ${cor(m.pct)}`} role="meter" aria-valuenow={m.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${nome}: ${m.pct}% usado`}>
          <i style={{ width: `${Math.min(100, m.pct)}%` }} />
        </div>
        {m.reinicia ? <small>reinicia {m.reinicia}</small> : null}
      </div>
    );
  const porModelo = ([["Opus", pl.opus], ["Sonnet", pl.sonnet], ...pl.modelos.map((m) => [m.nome, m])] as Array<[string, D.Janela]>).filter(([, m]) => m.pct !== null);
  const modelos = (porModelo.length ? porModelo : ([["Opus", pl.opus]] as Array<[string, D.Janela]>)).slice(0, t === "g" ? 3 : 1).map(([n, m]) => barra(`Semana · ${n}`, m));
  const top = D.maisUsadosNaSemana(3);
  return (
    <div id="ini-uso" className="wd-plano">
      {barra("Sessão de 5 h", pl.sessao)}
      {barra("Semana · todos os modelos", pl.semana)}
      {t === "p" ? null : modelos}
      {t === "g" || t === "m" ? (
        <div className="wd-pl-top">
          <span>
            O que mais usou nesta semana{" "}
            <small className="suave" title="A diferença do /usage antes e depois de cada execução: outras sessões do Claude no mesmo período contam junto.">
              (≈ % da semana)
            </small>
          </span>
          {top.length ? (
            top.map(([f, v]) => (
              <div key={f}>
                <code>{f}</code>
                <b>{D.pctAproximado(v)}</b>
              </div>
            ))
          ) : (
            <div className="suave">{pl.semana.pct === null ? "sem leitura ainda" : "nada medido nesta semana"}</div>
          )}
        </div>
      ) : null}
      <p className="wd-pl-pe">
        {pl.nome ? `Plano ${pl.nome} · ` : ""}do seu plano do Claude, o mesmo que o /usage
        {pl.semana.pct === null && pl.motivo ? (
          <>
            {" · "}
            <span title={porque}>{pl.motivo}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ Primeiros passos
export const PASSOS: Array<[string, string, ReactNode]> = [
  ["pedir", "Faça um pedido ao Claude", <>Aperte <kbd>/</kbd>, escreva o que quer e receba o resultado em Entregas.</>],
  ["pipeline", "Veja como um resultado foi feito", "O passo a passo de uma execução, em 3D e em texto."],
  ["aprovar", "Aprove algo que espera você", "O Claude nunca age fora do LifeOS sem o seu ok."],
  ["tema", "Troque o tema", "Claro ou escuro, no sol/lua do cabeçalho."],
  ["tour", "Faça o tour de uma página", <>A tecla <b>?</b> (ou o perfil → Boas-vindas e tour) explica região por região.</>],
];
function fazer(k: string) {
  if (k === "pedir") chatUi.abrir();
  else if (k === "pipeline") {
    const r = loja.execucoes.find((x) => x.estado === "rodando" || x.estado === "fila") || loja.execucoes[0];
    ir(r ? `atividade/${r.id}` : "atividade");
  } else if (k === "aprovar") {
    const a = D.aguardando()[0];
    ir(a ? `aprovacoes/${a.id}` : "aprovacoes");
  } else if (k === "tema") document.querySelector<HTMLButtonElement>("#btn-tema")?.click();
  else if (k === "tour") document.dispatchEvent(new CustomEvent("lifeos:ajuda")); // o tour desta tela
}
function Passos(_: Ctx) {
  // um passo feito em qualquer tela (o onboarding marca e avisa) redesenha a lista
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    document.addEventListener("lifeos:passos", f);
    return () => document.removeEventListener("lifeos:passos", f);
  }, []);
  const feitos = lerPassos();
  const n = PASSOS.filter(([k]) => feitos[k]).length;
  const lista = [...PASSOS].sort((a, b) => Number(!!feitos[a[0]]) - Number(!!feitos[b[0]]));
  return (
    <div id="ini-passos" className="passos">
      <div className="wd-passos-topo">
        <span className="suave p">
          {n} de {PASSOS.length}
        </span>
        <div className="barra" style={{ flex: 1 }}>
          <i style={{ width: `${(n / PASSOS.length) * 100}%` }} />
        </div>
      </div>
      {lista.map(([k, tt, d]) => (
        <div key={k} className={`item compacto passo ${feitos[k] ? "feito" : ""}`} data-passo={k}>
          <Ic n={feitos[k] ? "okc" : "pontoc"} className={`st ${feitos[k] ? "sucesso" : "neutro"}`} />
          <div className="corpo">
            <span className="tit">{tt}</span>
            <div className="meta">
              <span>{d}</span>
            </div>
          </div>
          {feitos[k] ? null : (
            <button className="btn p" data-fazer={k} onClick={() => fazer(k)}>
              Fazer
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ os apps
const Ponto = ({ e }: { e: string }) => <i className={`pj-ponto e-${e}`} aria-hidden="true" />;
/**
 * O widget de um app plugin: ligado e com a rota `widget` no contrato, o cartão do próprio app num iframe pelo portão,
 * com o tema do LifeOS; desligado, com erro ou ligando, o aviso do estado, com Abrir e Ligar (ou Reiniciar).
 */
function CartaoDoPlugin({ id, t }: { id: string; t: Tam }) {
  const avisar = useAvisos();
  const a = listaDeApps.app(id);
  const quadro = useRef<HTMLIFrameElement>(null);
  const [pedindo, setPedindo] = useState(false);
  const p = a?.plugin;
  const e = p && p.estado !== ("parcial" as string) ? p.estado : "desligado";
  const wurl = urlLocal(p?.widget);
  const nome = a?.nome || id;
  const src = e === "ligado" && wurl ? wurl : null;
  // o iframe recebe `?tema=` ao abrir; a cada troca, `{ tipo: "tema", tema }` (só na origem dele)
  useEffect(() => {
    if (!src) return;
    const mandar = () => {
      const f = quadro.current;
      try {
        if (f?.contentWindow && f.src) f.contentWindow.postMessage({ tipo: "tema", tema: temaAgora() }, new URL(f.src).origin);
      } catch {
        /* ainda carregando */
      }
    };
    return aoMudarTema(mandar);
  }, [src]);
  const [srcInicial, setSrcInicial] = useState<string | null>(null);
  useEffect(() => setSrcInicial(src ? comTema(src) : null), [src]);
  if (src)
    return (
      <div className="wd-pj-caixa">
        <iframe
          ref={quadro}
          className="wd-pj-frame wd-pl-frame"
          data-plugin-widget="ligado"
          sandbox={SANDBOX}
          referrerPolicy="no-referrer"
          title={`O cartão do app ${nome}`}
          src={srcInicial ?? undefined}
          onLoad={() => {
            try {
              quadro.current?.contentWindow?.postMessage({ tipo: "tema", tema: temaAgora() }, new URL(src).origin);
            } catch {
              /* ok */
            }
          }}
        />
      </div>
    );
  const texto =
    e === "desligado" ? `O ${nome} está desligado.${wurl ? " Ligue para ver o cartão." : ""}` : e === "ligando" ? `Ligando o ${nome}…` : e === "erro" ? "O app parou com erro. Abra para ver os logs." : a?.desc || "";
  const botao: [string, string, string] | null = e === "desligado" ? ["ligar", "play", "Ligar"] : e === "erro" ? ["reiniciar", "refresh", "Reiniciar"] : null;
  return (
    <div className="wd-pj-caixa">
      <div className="wd-pj" data-plugin-widget={e}>
        <div className={`wd-pj-estado e-${e}`}>
          <Ponto e={e} />
          <b>{ESTADOS[e].nome}</b>
          <span className="p suave">container</span>
        </div>
        {e === "erro" && p?.erro ? (
          <p className="pj-erro-msg" data-plugin-erro="">
            {p.erro}
          </p>
        ) : t === "p" && e === "ligado" ? null : (
          <p className="p suave wd-pj-desc">{texto}</p>
        )}
        <div className="wd-pj-acoes">
          <a className="btn p pri" href={`#/apps/${encodeURIComponent(id)}`}>
            <Ic n="apps" />
            Abrir
          </a>
          {botao ? (
            <button
              type="button"
              className="btn p"
              data-plugin-w={botao[0]}
              disabled={pedindo}
              onClick={async () => {
                setPedindo(true);
                try {
                  await acaoNoPlugin(id, botao[0] as "ligar" | "reiniciar");
                } catch (err: any) {
                  avisar(`Não deu para ligar o app: ${err?.message}`, { erro: true, duracao: 6000 });
                } finally {
                  setPedindo(false);
                }
              }}
            >
              <Ic n={botao[1]} />
              {botao[2]}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
/** Um app de projeto (o Criativos) ou com widget desenhado: o estado e o Abrir (a tela abre pela compatibilidade). */
function CartaoSimples({ a }: { a: App }) {
  return (
    <div className="wd-pj">
      <p className="p suave wd-pj-desc">{a.desc}</p>
      <div className="wd-pj-acoes">
        <a className="btn p pri" href={`#/apps/${encodeURIComponent(a.id)}`}>
          <Ic n="apps" />
          Abrir
        </a>
      </div>
    </div>
  );
}
/** O corpo do widget de qualquer app: o de planejamento, o do plugin, o simples ou o genérico (o app de notas). */
function CorpoDeApp({ id, t }: Ctx) {
  const a = listaDeApps.app(id.slice("app:".length));
  if (!a) return null;
  if (a.planejamento)
    return (
      <>
        <p className="wd-grande">
          {a.planejamento.plano ? "Plano pronto" : `Etapa ${a.planejamento.etapa} de 7`}
          <small> · em planejamento</small>
        </p>
        <p className="p suave">{a.desc}</p>
      </>
    );
  if (a.plugin) return <CartaoDoPlugin id={a.id} t={t} />;
  if (a.projeto || a.widgetVista) return <CartaoSimples a={a} />;
  const pasta = (a.pasta || a.id + "/").replace(/\/$/, "");
  const n = D.notasNaPasta(pasta) ?? a.notas ?? 0;
  return (
    <>
      <p className="wd-grande">
        {n}
        <small>
          {" "}
          {n === 1 ? "nota" : "notas"} em {pasta}/
        </small>
      </p>
      <p className="p suave">{a.desc}</p>
      <div className="wd-pares">
        {a.skills.map((s) => (
          <span key={s}>
            <Ic n="zap" />
            <code>{s}</code>
          </span>
        ))}
      </div>
    </>
  );
}
const widgetDeApp = (a: App): Widget => ({
  id: "app:" + a.id,
  nome: a.nome,
  ic: a.ic,
  de: "app",
  rota: "apps/" + a.id,
  tam: a.planejamento || a.plugin || a.projeto || a.widgetVista ? [3, 2] : [3, 3],
  min: [3, 2],
  tour: "inicio.app",
  Corpo: CorpoDeApp,
});

// ------------------------------------------------------------------ um artefato no Início (a caixa isolada, viva)
const TIPOS_ART: Record<string, string> = { pagina: "doc", grafico: "bars", calculadora: "coins", linha: "route", "3d": "cubo3", imagem: "image" };
function Artefato({ id, titulo }: { id: string; titulo: string }) {
  const f = useRef<HTMLIFrameElement>(null);
  const [src] = useState(() => D.urlDoArtefato(id, temaAgora()));
  useEffect(
    () =>
      aoMudarTema(() => {
        try {
          f.current?.contentWindow?.postMessage({ tema: temaAgora() }, "*");
        } catch {
          /* sem janela ainda */
        }
      }),
    [],
  );
  if (!src) return <p className="p suave">O artefato ainda não está pronto.</p>;
  return <iframe ref={f} className="art-frame wd-art" data-art={id} title={titulo} sandbox="allow-scripts" referrerPolicy="no-referrer" src={src} />;
}
const widgetDeArtefato = (a: D.ArtefatoDoWidget): Widget => ({
  id: "artefato:" + a.id,
  nome: a.titulo,
  ic: TIPOS_ART[a.tipo] || "board",
  de: "artefato",
  rota: "memoria/" + a.nota,
  tam: [6, 5],
  min: [4, 3],
  tour: "inicio.artefato",
  Corpo: CorpoDeArtefato,
});
function CorpoDeArtefato({ id }: Ctx) {
  const slug = id.slice("artefato:".length);
  const a = D.artefatos().find((x) => x.id === slug) || D.widgetsExtra().find((x) => x.id === slug);
  return <Artefato id={slug} titulo={a?.titulo || slug} />;
}

// ------------------------------------------------------------------ o catálogo
const NATIVOS: Widget[] = [
  { id: "entregas", nome: "O que o Claude deixou pronto", curto: "Entregas", ic: "box", de: "lifeos", rota: "entregas", tam: [6, 4], min: [3, 2], tour: "inicio.atividade", Corpo: Entregas, conta: () => D.entregas().filter((e) => !e.lida).length },
  { id: "aprovacoes", nome: "Esperando o seu ok", curto: "Aprovações", ic: "inbox", de: "lifeos", rota: "aprovacoes", tam: [3, 2], min: [3, 2], tour: "inicio.aprovacoes", Corpo: Aprovacoes, conta: () => D.aguardando().length },
  { id: "agenda", nome: "Hoje na Agenda", curto: "Agenda", ic: "calcheck", de: "lifeos", rota: "agenda/hoje", tam: [3, 4], min: [3, 2], tour: "inicio.hoje", Corpo: Agenda, conta: () => D.tarefasAbertas().length },
  { id: "email", nome: "E-mail", ic: "mail", de: "lifeos", rota: "email", tam: [3, 2], min: [3, 2], tour: "inicio.email", Corpo: Email, conta: () => D.emailsQuePrecisam().length },
  { id: "diario", nome: "Diário de hoje", curto: "Diário", ic: "notebook", de: "lifeos", rota: "diario", tam: [4, 3], min: [3, 2], tour: "inicio.diario", Corpo: Diario },
  { id: "habitos", nome: "Hábitos", ic: "flame", de: "lifeos", rota: "agenda/habitos", tam: [8, 3], min: [3, 2], tour: "inicio.habitos", Corpo: Habitos },
  { id: "memoria", nome: "Memória", curto: "Memória", ic: "sparkle", de: "lifeos", rota: "memoria", tam: [12, 5], min: [4, 3], tour: "inicio.memoria", Corpo: Memoria },
  { id: "rotinas", nome: "Próximas rotinas", curto: "Rotinas", ic: "clock", de: "lifeos", rota: "rotinas", tam: [4, 2], min: [3, 2], tour: "inicio.rotinas", Corpo: Rotinas },
  { id: "uso", nome: "Uso do plano", curto: "Uso do plano", ic: "pulso", de: "lifeos", rota: "insights", tam: [4, 3], min: [3, 2], tour: "inicio.uso", Corpo: Uso },
  { id: "passos", nome: "Primeiros passos", ic: "rocket", de: "lifeos", rota: "", tam: [6, 3], min: [4, 3], tour: "inicio.passos", Corpo: Passos },
];

/** O catálogo inteiro, na hora (os apps e os artefatos mudam). */
export function catalogo(): Widget[] {
  const arts = [...D.artefatos()];
  for (const x of D.widgetsExtra()) if (!arts.some((a) => a.id === x.id)) arts.push(x);
  return [...NATIVOS, ...listaDeApps.apps.map(widgetDeApp), ...arts.map(widgetDeArtefato)];
}
export { PADRAO };
