// O Diário em React (fase 7, onda 7.4): a tela de escrever, e só isso. Tela cheia, sem bordas. No meio, uma folha em
// branco com uma pergunta aberta e o humor do dia em carinhas; à esquerda, o humor ao longo do tempo (gráfico) e o
// histórico dos dias. Embaixo do texto, o resumo do Claude (quando o /diario já fechou o dia). É o porte de
// front/assets/paginas/diario.js, com os mesmos endpoints (dados.ts), as mesmas rotas (`diario`, `diario/:data`) e o
// mesmo desenho (diario.css, copiado do antigo).
import { useAvisos } from "@lifeos/ui";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent as ME } from "react";
import { Ic } from "../../icones.tsx";
import { ir, type PropsDaPagina } from "../../rotas.ts";
import { mdSeguro } from "../../texto.ts";
import "./diario.css";
import * as D from "./dados.ts";

// a barra lateral (humor e histórico) recolhida ou não: fica lembrada entre as visitas (a mesma chave da casca de hoje)
const ladoFechado = () => {
  try {
    return localStorage.getItem("lifeos-diario-lado") === "0";
  } catch {
    return false;
  }
};

// ------------------------------------------------------------------ as carinhas (1 difícil … 5 ótimo)
const BOCA: Record<number, string> = { 1: "M8.5 16.6c1.9-2 5.1-2 7 0", 2: "M9 15.6h6", 3: "M8.8 15.2h6.4", 4: "M8.6 14.2c1.9 2.2 4.9 2.2 6.8 0", 5: "M8 13.6h8c-.5 3.1-2.3 4.4-4 4.4s-3.5-1.3-4-4.4Z" };
function Olhos({ n }: { n: number }) {
  const p = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;
  if (n === 1)
    return (
      <>
        <path d="M8.2 9.3 10 10.2M15.8 9.3 14 10.2" />
        {p(9.3, 11, 0.9)}
        {p(14.7, 11, 0.9)}
      </>
    );
  if (n === 2) return <path d="M8.4 10.6h2M13.6 10.6h2" />;
  if (n === 5) return <path d="M8.2 10.6c.6-1.2 1.8-1.2 2.4 0M13.4 10.6c.6-1.2 1.8-1.2 2.4 0" />;
  const y = n === 3 ? 10.3 : 10.1;
  return (
    <>
      {p(9.3, y, 1)}
      {p(14.7, y, 1)}
    </>
  );
}
function Carinha({ n, ...svg }: { n: number; x?: number; y?: number; width?: number; height?: number }) {
  return (
    <svg className={`carinha h${n}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...svg}>
      <circle cx="12" cy="12" r="9.2" />
      <Olhos n={n} />
      <path d={BOCA[n]} {...(n === 5 ? { fill: "currentColor", fillOpacity: 0.18 } : {})} />
    </svg>
  );
}
const IcMenu = () => (
  <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

// ------------------------------------------------------------------ o gráfico: uma linha, 5 níveis com as carinhas no eixo
const isoDe = (t: number) => new Date(t).toISOString().slice(0, 10);
function serie(dias: number) {
  const t0 = Date.parse(D.hoje() + "T00:00:00Z");
  return Array.from({ length: dias }, (_, k) => {
    const iso = isoDe(t0 - (dias - 1 - k) * 864e5);
    return { iso, h: D.humorDe(iso) };
  });
}

interface Dica {
  h: number;
  iso: string;
  left: number;
  top: number;
}

function Grafico({ dias, sel, aoDica }: { dias: number; sel: string; aoDica: (d: Dica | null) => void }) {
  const pts = serie(dias);
  const W = 260,
    H = 150,
    esq = 26,
    dir = 8,
    cima = 8,
    baixo = 20;
  const x = (k: number) => esq + (k * (W - esq - dir)) / Math.max(1, pts.length - 1);
  const y = (h: number) => cima + ((5 - h) * (H - cima - baixo)) / 4;
  let caminho = "";
  let aberto = false;
  pts.forEach((p, k) => {
    if (p.h) {
      caminho += `${aberto ? "L" : "M"}${x(k).toFixed(1)} ${y(p.h).toFixed(1)}`;
      aberto = true;
    } else aberto = false;
  });
  const r = dias > 45 ? 2.6 : 4;
  const com = pts.filter((p) => p.h);
  const media = com.length ? com.reduce((s, p) => s + p.h!, 0) / com.length : 0;
  const abre = (iso: string) => !!D.diaLeve(iso)?.respondido || iso === D.hoje();
  const rot = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  const sobre = (e: ME<SVGCircleElement>, p: { iso: string; h: number }) => {
    const alvo = e.currentTarget.getBoundingClientRect();
    const base = e.currentTarget.closest(".dia-humor")!.getBoundingClientRect();
    aoDica({ h: p.h, iso: p.iso, left: Math.min(base.width - 170, Math.max(4, alvo.left - base.left - 60)), top: alvo.top - base.top - 40 });
  };
  return (
    <>
      <div id="dia-graf" data-tour="diario.grafico">
        <svg viewBox={`0 0 ${W} ${H}`} className="dia-g" role="img" aria-label={`Humor nos últimos ${dias} dias: média ${media ? D.NOMES[Math.round(media)]!.toLowerCase() : "sem registro"}`}>
          {[1, 2, 3, 4, 5].map((h) => (
            <g key={h}>
              <line x1={esq} x2={W - dir} y1={y(h)} y2={y(h)} className="dia-g-linha" />
              <Carinha n={h} x={0} y={y(h) - 9} width={18} height={18} />
            </g>
          ))}
          <path d={caminho} className="dia-g-traco" />
          {pts.map((p, k) =>
            p.h ? (
              <circle
                key={p.iso}
                cx={x(k)}
                cy={y(p.h)}
                r={p.iso === sel ? r + 1.5 : r}
                className={`dia-g-pt h${p.h} ${p.iso === sel ? "sel" : ""}`}
                data-ponto={p.iso}
                data-abre={abre(p.iso) ? "1" : undefined}
                onPointerEnter={(e) => sobre(e, p as { iso: string; h: number })}
                onPointerLeave={() => aoDica(null)}
                onClick={() => abre(p.iso) && ir(p.iso === D.hoje() ? "diario" : "diario/" + p.iso)}
              />
            ) : null,
          )}
          {rot.map((k, i) => (
            <text key={i} x={x(k)} y={H - 4} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} className="dia-g-rot">
              {i === 2 ? "hoje" : `${+pts[k]!.iso.slice(8)}/${pts[k]!.iso.slice(5, 7)}`}
            </text>
          ))}
        </svg>
      </div>
      <div className="dia-dist" id="dia-dist" data-tour="diario.dist">
        {[5, 4, 3, 2, 1].map((h) => {
          const n = com.filter((p) => p.h === h).length;
          return (
            <span key={h} className="dia-dist-i" title={`${D.NOMES[h]}: ${n} ${n === 1 ? "dia" : "dias"}`}>
              <Carinha n={h} />
              <b>{n}</b>
            </span>
          );
        })}
        <span className="dia-media">
          {com.length ? (
            <>
              média <b>{D.NOMES[Math.round(media)]!.toLowerCase()}</b> em {com.length} dias
            </>
          ) : (
            "sem registro"
          )}
        </span>
      </div>
    </>
  );
}

// ================================================================== a página (hoje ou um dia do histórico)
export function Diario({ caminho, aoTitulo }: PropsDaPagina) {
  useSyncExternalStore(D.assinar, D.versaoAtual);
  const avisar = useAvisos();
  const [pronto, setPronto] = useState(!!D.hoje());
  useEffect(() => {
    void D.iniciar().then(() => setPronto(true));
  }, []);
  const H = D.hoje();
  const arg = caminho.split("/")[1] || "";
  const sel = arg && arg !== H ? arg : H;
  const ehHoje = sel === H;

  useEffect(() => {
    aoTitulo([...(ehHoje ? [] : [D.RE_DATA.test(sel) && D.diaLeve(sel) ? D.dataCurta(sel) : sel]), "Diário", "LifeOS"].join(" · "));
  });

  if (!pronto) return <div className="dia-app" id="dia-app" />;
  return <Pagina key={sel} sel={sel} ehHoje={ehHoje} avisar={avisar} />;
}

function Vazio() {
  return (
    <div className="dia-app">
      <main className="dia-zona">
        <div className="vazio" data-tour="diario.vazio">
          <Ic n="notebook" />
          <h3>Não há nada escrito neste dia</h3>
          <a className="btn" href="#/diario">
            Escrever hoje
          </a>
        </div>
      </main>
    </div>
  );
}

function Pagina({ sel, ehHoje, avisar }: { sel: string; ehHoje: boolean; avisar: ReturnType<typeof useAvisos> }) {
  const H = D.hoje();
  const invalido = !ehHoje && (!D.RE_DATA.test(sel) || sel > H);
  const [fechado, setFechado] = useState(ladoFechado);
  const [dias, setDias] = useState(30);
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState<Set<string> | null>(null);
  const [dica, setDica] = useState<Dica | null>(null);
  const [salvo, setSalvo] = useState<"" | "escrevendo" | "salvo" | "falhou" | number>("");
  const [erroDoDia, setErroDoDia] = useState(false);

  // ── um dia do histórico: o texto vem da nota, carregado sob demanda
  const completo = D.diaCompleto(sel);
  useEffect(() => {
    if (invalido || ehHoje) return;
    D.carregarDia(sel).catch(() => setErroDoDia(true));
  }, [sel, ehHoje, invalido]);
  // o histórico inteiro (a fatia do estado traz só os últimos 60 dias): o gráfico de 90 dias e a lista completa
  useEffect(() => {
    D.carregarHistorico().catch(() => {});
  }, []);

  // ── escrever: guarda enquanto você digita e grava na nota quando você para (um registro por pausa, não por tecla)
  const [texto, setTexto] = useState(() => D.textoDeHoje());
  const area = useRef<HTMLTextAreaElement>(null);
  const ultimoSalvo = useRef<string | null>(D.diaCompleto(H) ? D.textoDeHoje() : null);
  const tSalvar = useRef<ReturnType<typeof setTimeout>>(undefined);
  const textoAtual = useRef(texto);
  textoAtual.current = texto;
  const gravar = (t = textoAtual.current) => {
    if (!ehHoje || t === ultimoSalvo.current) return;
    if (ultimoSalvo.current === null && !t) return; // o dia ainda não chegou da ponte e a folha está vazia
    ultimoSalvo.current = t;
    D.gravarHoje(t).then(
      () => {
        if (area.current?.value === t) setSalvo(t.trim() ? "salvo" : "");
      },
      (e) => {
        if (ultimoSalvo.current === t) ultimoSalvo.current = null;
        setSalvo("falhou");
        avisar(`O diário não foi salvo: ${e?.message || "a ponte recusou."} O texto continua na folha.`, { erro: true });
      },
    );
  };
  // o texto inteiro de hoje chegou da ponte (ou mudou fora): entra na folha se você não está escrevendo
  const daNota = D.diaCompleto(H)?.texto;
  useEffect(() => {
    if (!ehHoje || daNota === undefined) return;
    const a = area.current;
    if (ultimoSalvo.current === null) {
      if (!textoAtual.current) setTexto(daNota);
      ultimoSalvo.current = textoAtual.current || daNota;
    } else if (a && document.activeElement !== a && textoAtual.current === ultimoSalvo.current && daNota !== textoAtual.current) {
      setTexto(daNota);
      ultimoSalvo.current = daNota;
    }
  }, [daNota, ehHoje]);
  useLayoutEffect(() => {
    const a = area.current;
    if (!a) return;
    a.style.height = "auto";
    a.style.height = Math.max(a.scrollHeight, 260) + "px";
  }, [texto]);
  useEffect(() => {
    if (ehHoje && !matchMedia("(max-width: 760px)").matches) area.current?.focus({ preventScroll: true });
    return () => {
      clearTimeout(tSalvar.current);
      if (ehHoje) gravar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── a busca: filtra na hora pelo que já está na tela e também pelo texto inteiro de cada dia (o índice do cofre)
  useEffect(() => {
    setAchados(null);
    const termo = q.trim();
    if (!termo) return;
    let vivo = true;
    const t = setTimeout(() => D.buscar(termo).then((s) => vivo && setAchados(s), () => {}), 180);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [q]);

  if (invalido) return <Vazio />;
  if (!ehHoje && ((completo && (completo.existe === false || !(completo.texto || "").trim())) || (!completo && !D.diaLeve(sel) && erroDoDia))) return <Vazio />;

  const humor = D.humorDe(sel);
  const marcar = (n: number) => {
    D.marcarHumor(sel, n).catch((e) => avisar(`O humor não foi anotado: ${e?.message || "a ponte recusou."}`, { erro: true }));
    setSalvo(n);
  };
  const alternar = () => {
    const f = !fechado;
    setFechado(f);
    try {
      localStorage.setItem("lifeos-diario-lado", f ? "0" : "1");
    } catch {
      /* fica só nesta visita */
    }
  };
  const fecharODia = () => {
    clearTimeout(tSalvar.current);
    gravar(); // o que está na folha vai antes do Claude ler
    void D.fecharODia();
    avisar(
      <>
        O Claude começou a fechar o dia. O resumo chega em <b>Entregas</b>; o seu texto não muda.
      </>,
    );
  };

  // ── o histórico
  const ql = q.trim().toLowerCase();
  const ents = D.entradas();
  const itens = [
    { data: H, titulo: "Hoje", trecho: texto.trim() || "ainda em branco", h: D.humorDe(H), tudo: texto },
    ...ents.map((en) => ({ data: en.data, titulo: en.titulo, trecho: D.semPerguntas(en.trecho) || en.trecho || "", h: en.humor, tudo: `${en.titulo} ${en.trecho || ""} ${D.diaCompleto(en.data)?.texto || ""}` })),
  ].filter((it) => !ql || it.tudo.toLowerCase().includes(ql) || (it.data !== H && achados?.has(it.data)));

  const leve = D.diaLeve(sel);
  const resumo = (completo ?? leve)?.resumo?.trim();

  return (
    <div className={fechado ? "dia-app sem-lado" : "dia-app"} id="dia-app">
      <aside className="dia-lado">
        <section className="dia-humor" data-tour="diario.humor">
          <div className="dia-sec-t">
            <span>Humor</span>
            <div className="seg dia-per" id="dia-per" data-tour="diario.periodo">
              {[14, 30, 90].map((n) => (
                <button key={n} className={n === dias ? "on" : undefined} data-dias={n} onClick={() => setDias(n)}>
                  {n} dias
                </button>
              ))}
            </div>
          </div>
          <Grafico dias={dias} sel={sel} aoDica={setDica} />
          {dica ? (
            <div className="dia-dica" id="dia-dica" style={{ left: dica.left, top: dica.top }}>
              <Carinha n={dica.h} />
              <b>{D.NOMES[dica.h]}</b>
              <span>
                {dica.iso === H ? "hoje" : `${D.diaSem(dica.iso)}, ${+dica.iso.slice(8)}/${dica.iso.slice(5, 7)}`}
                {D.diaLeve(dica.iso)?.respondido && dica.iso !== H ? " · clique para reler" : ""}
              </span>
            </div>
          ) : null}
        </section>
        <section className="dia-hist" data-tour="diario.entradas">
          <div className="dia-sec-t" data-tour="diario.hist-cab">
            <span>Histórico</span>
            <small id="dia-hist-n">{ents.length + (texto.trim() ? 1 : 0)} dias escritos</small>
          </div>
          <label className="campo dia-busca" data-tour="diario.busca">
            <Ic n="search" />
            <input id="dia-q" placeholder="Buscar no que você escreveu" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <nav className="dia-lista" id="dia-lista" data-tour="diario.lista">
            {itens.length ? (
              itens.map((it) => (
                <a key={it.data} className={it.data === sel ? "dia-it on" : "dia-it"} href={`#/diario${it.data === H ? "" : "/" + it.data}`}>
                  <span className="dia-it-d">
                    <b>{+it.data.slice(8)}</b>
                    <small>{D.diaSem(it.data)}</small>
                  </span>
                  <span className="dia-it-t">
                    <b>{it.titulo}</b>
                    <small>{it.trecho}</small>
                  </span>
                  {it.h ? <Carinha n={it.h} /> : <i className="dia-it-vazio" />}
                </a>
              ))
            ) : (
              <p className="p suave dia-nada">Nada com essa palavra.</p>
            )}
          </nav>
        </section>
      </aside>
      <main className="dia-zona">
        <button className="btn-ic nu dia-alt" id="dia-alt" data-tour="diario.alt" title={fechado ? "Mostrar o humor e o histórico" : "Recolher o humor e o histórico"} aria-expanded={!fechado} onClick={alternar}>
          <IcMenu />
        </button>
        <article className="dia-folha" data-tour="diario.folha">
          <div className="dia-topo" data-tour="diario.topo">
            <span className="dia-data">
              {ehHoje ? "Hoje, " : ""}
              {D.dataLonga(sel)}
            </span>
            <span className="dia-salvo" id="dia-salvo" aria-live="polite">
              {salvo === "escrevendo" ? (
                "escrevendo…"
              ) : salvo === "salvo" ? (
                <>
                  <Ic n="check" />
                  salvo na nota de hoje
                </>
              ) : salvo === "falhou" ? (
                "não salvou: tento de novo na próxima pausa"
              ) : typeof salvo === "number" ? (
                <>
                  <Ic n="check" />
                  {D.NOMES[salvo]!.toLowerCase()}, anotado
                </>
              ) : null}
            </span>
          </div>
          <div className="dia-faces" id="dia-faces" role="radiogroup" aria-label="Como foi o dia?" data-tour="diario.faces">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} role="radio" aria-checked={humor === n} className={humor === n ? "dia-face on" : "dia-face"} data-h={n} title={D.NOMES[n]} onClick={() => marcar(n)}>
                <Carinha n={n} />
                <span>{D.NOMES[n]}</span>
              </button>
            ))}
          </div>
          {ehHoje ? (
            <>
              <h1 className="dia-pergunta" data-tour="diario.pergunta">
                {D.PERGUNTA}
              </h1>
              <textarea
                ref={area}
                className="dia-texto"
                id="dia-texto"
                data-tour="diario.texto"
                placeholder="Escreva à vontade. Uma frase já vale."
                aria-label={D.PERGUNTA}
                value={texto}
                onChange={(e) => {
                  const t = e.target.value;
                  setTexto(t);
                  D.escrevendo(t);
                  setSalvo(t.trim() ? "escrevendo" : "");
                  clearTimeout(tSalvar.current);
                  tSalvar.current = setTimeout(() => gravar(t), 1200);
                }}
                onBlur={() => {
                  clearTimeout(tSalvar.current);
                  gravar();
                }}
              />
              <div className="dia-fechar">
                <button className="btn p" id="dia-fechar" data-tour="diario.fechar" title="Pedir ao Claude o /diario agora: o resumo do dia e os padrões" onClick={fecharODia}>
                  <Ic n="sparkle" />
                  Fechar o dia
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className="dia-pergunta" data-tour="diario.titulo" id="dia-titulo">
                {leve?.titulo && leve.titulo !== "Hoje" ? leve.titulo : D.dataLonga(sel).replace(/^./, (m) => m.toUpperCase())}
              </h1>
              <div className="dia-lido" data-tour="diario.lido" id="dia-lido">
                {erroDoDia && !completo ? (
                  <p className="suave">Não deu para ler este dia agora. Tente de novo em instantes.</p>
                ) : !completo ? (
                  <p className="suave dia-carregando">Carregando o que você escreveu…</p>
                ) : (
                  <>
                    {D.blocos(completo.texto, completo.pergunta).map((b, i) => (
                      <div key={i} style={{ display: "contents" }}>
                        {b.p ? <p className="dia-lido-q">{b.p}</p> : null}
                        {D.paragrafos(b.r || "").length ? (
                          D.paragrafos(b.r).map((x, k) => (
                            <p key={k}>
                              {x.split("\n").map((l, j) => (
                                <span key={j}>
                                  {j ? <br /> : null}
                                  {l}
                                </span>
                              ))}
                            </p>
                          ))
                        ) : (
                          <p className="suave">sem resposta</p>
                        )}
                      </div>
                    ))}
                    {D.linhasDe(completo.anotacoes).map((l, i) => (
                      <p key={"a" + i}>{D.semLinks(l)}</p>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
          {resumo ? (
            <section className="dia-resumo" id="dia-resumo" aria-label="Resumo do Claude">
              <div className="dia-resumo-t">
                <Ic n="sparkle" />
                Resumo do Claude
              </div>
              {/* o Markdown do Claude, sanitizado (texto.ts: tudo escapado antes) */}
              <div dangerouslySetInnerHTML={{ __html: mdSeguro(resumo) }} />
            </section>
          ) : null}
        </article>
      </main>
    </div>
  );
}
