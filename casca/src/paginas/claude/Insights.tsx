// Insights: o uso do plano do Claude, no molde do Insights/Pulse: o período, os números, o uso por dia empilhado por
// modelo, as execuções por skill e rotina, os limites do plano e as recomendações sob pedido. A mesma tela de
// paginas/insights.js da casca antiga (a parte com a ponte), em React: os agregados vêm de `GET /api/uso?periodo=`; o uso
// é em % da semana do plano (o mesmo do /usage), aproximado, e o US$ fica só no título. Nada limita o uso.
import { useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PropsDaPagina } from "../../rotas.ts";
import { dinheiro, ha, Ic, numPct, reiniciaTxt, St, usoDaExecucao } from "../entregas/comum.tsx";
import { buscarUso, lerPlanoAgora, pedir, useTrabalho, usoAtual, type Qualquer } from "../entregas/trabalho.ts";
import "./claude.css";

const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MODELOS: Array<[string, string]> = [
  ["haiku", "Haiku"],
  ["sonnet", "Sonnet"],
  ["opus", "Opus"],
  ["fable", "Fable"],
];
const COR: Record<string, string> = { fable: "#4493f8" };
// o tempo que cada tarefa levaria à mão (minutos), a mesma estimativa do protótipo; o resto vale 5
const MINUTOS: Record<string, number> = { "Vigia de passagens": 8, "/triagem-email": 12, "Vigia de preços": 6, "pedidos avulsos": 9, "Resumo do dia": 5, "/diario": 10, "/agendar": 6, "/compras": 20, "/planejar-semana": 40, "/check-financas": 25, "/pagar-contas": 10, "/revisar-habitos": 15 };
const DE_ONDE = "do seu plano do Claude, o mesmo que o /usage";
const APROX = "A diferença do /usage antes e depois de cada execução: aproximado, porque outras sessões do Claude no mesmo período (o terminal, o claude.ai, outra execução) contam junto.";
const dataCurta = (d: string) => {
  const x = new Date(`${d}T12:00:00`);
  return { sem: SEM[x.getDay()]!, dia: x.getDate(), mes: MESES[x.getMonth()]! };
};
const pct = (v: unknown) => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")}%`);
const aprox = (v: unknown) => (v === null || v === undefined ? "—" : `≈${numPct(v)}%`);
const nivel = (p: number) => (p >= 85 ? "perigo" : p >= 60 ? "atencao" : "ok");

let periodoGuardado = "7";
export function PaginaInsights(_: PropsDaPagina) {
  useTrabalho();
  const avisar = useAvisos();
  const [periodo, setPeriodo0] = useState(periodoGuardado);
  const [dados, setDados] = useState<Qualquer>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [dia, setDia] = useState<number | null>(null);
  const pedido = useRef(0);
  const setPeriodo = (p: string) => setPeriodo0((periodoGuardado = p));
  const carregar = () => {
    const meu = ++pedido.current;
    buscarUso(periodo).then(
      (d: Qualquer) => meu === pedido.current && (setDados(d), setErro(null)),
      (e: Qualquer) => meu === pedido.current && setErro(String(e?.message || "a ponte não respondeu.")),
    );
  };
  useEffect(carregar, [periodo]); // eslint-disable-line react-hooks/exhaustive-deps
  // uma execução terminou, o plano foi lido ou o aviso mudou: os números se refazem
  const u = usoAtual();
  const sinal = JSON.stringify([u?.gastoSemana, u?.atualizado, u?.usdPorPct]);
  useEffect(() => {
    if (!dados) return;
    const t = setTimeout(carregar, 600);
    return () => clearTimeout(t);
  }, [sinal]); // eslint-disable-line react-hooks/exhaustive-deps

  const lerPlano = () => {
    if (lendo) return;
    setLendo(true);
    lerPlanoAgora()
      .then(carregar, (e: Qualquer) => avisar(`Não deu para ler o plano: ${e?.message || ""}`, { erro: true, duracao: 5000 }))
      .finally(() => setLendo(false));
  };
  const pedirRecomendacoes = () => {
    if (!dados) return;
    const resumo = dados.porFluxo
      .slice(0, 12)
      .map((f: Qualquer) => `${f.nome}: ${f.execucoes} execuções, ${aprox(f.pct)} da semana`)
      .join("; ");
    const modelos = dados.porModelo.map((m: Qualquer) => `${m.nome} ${aprox(m.pct)} em ${m.execucoes}`).join("; ");
    void pedir(
      `Rever o meu uso do plano do Claude em ${dados.periodo.nome} e recomendar onde usar menos, sem mudar nada sozinho. O uso é medido em % do limite semanal do plano (aproximado). As execuções usaram ${aprox(dados.numeros.pct)} da semana; a semana do plano está em ${pct(dados.limites?.semana?.pct)}. Por skill e rotina: ${resumo || "nenhuma"}. Por modelo: ${modelos || "nenhum"}. Para cada recomendação: o que muda, de quê para quê, quanto do limite semanal poupa e quem é afetado.`,
      { modelo: "haiku", tela: "Insights" },
    ).then(
      (x) =>
        x &&
        avisar(
          <>
            O Claude está revendo o uso · <a href={`#/entregas/${encodeURIComponent(String(x.id))}`}>acompanhar</a>
          </>,
        ),
    );
  };

  const d = dados;
  return (
    <>
      <div className="titulo-pag">
        <h1>Insights</h1>
        <div className="acoes">
          <div className="seg" id="ins-periodo" data-tour="ins.periodo">
            {(
              [
                ["7", "7 dias"],
                ["30", "30 dias"],
                ["mes", "Mês"],
              ] as const
            ).map(([p, nome]) => (
              <button key={p} data-p={p} className={periodo === p ? "on" : undefined} onClick={() => setPeriodo(p)}>
                {nome}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div id="ins-pulso" data-tour="ins.pulso">
        {erro ? (
          <div className="aviso atencao ins-pulso">
            <Ic n="info" className="st atencao" />
            <div>Não deu para ler o uso: {erro}</div>
          </div>
        ) : !d ? (
          <div className="aviso ins-pulso">
            <Ic n="giro" className="st gira" />
            <div>Lendo o uso das execuções…</div>
          </div>
        ) : (
          <div className="aviso ins-pulso">
            <Ic n="pulso" className="st feito" />
            <div>
              Em <b>{d.periodo.nome}</b>, o Claude fez{" "}
              <b>
                {d.resumo.execucoes} {d.resumo.execucoes === 1 ? "execução" : "execuções"}
              </b>{" "}
              de{" "}
              <b>
                {d.resumo.fluxos} {d.resumo.fluxos === 1 ? "skill ou rotina" : "skills e rotinas"}
              </b>
              , com{" "}
              <b>
                {d.resumo.falhas} {d.resumo.falhas === 1 ? "falha" : "falhas"}
              </b>
              . Parou{" "}
              <b>
                {d.resumo.aprovacoes} {d.resumo.aprovacoes === 1 ? "vez" : "vezes"}
              </b>{" "}
              para pedir o seu ok ({d.resumo.aprovadas} {d.resumo.aprovadas === 1 ? "aprovada" : "aprovadas"}, {d.resumo.recusadas} {d.resumo.recusadas === 1 ? "recusada" : "recusadas"}) e alterou{" "}
              <b>
                {d.resumo.arquivos} {d.resumo.arquivos === 1 ? "arquivo" : "arquivos"}
              </b>{" "}
              da <a href="#/memoria/historico">memória</a>.
            </div>
          </div>
        )}
      </div>
      {d ? <Corpo d={d} dia={dia} setDia={setDia} lendo={lendo} lerPlano={lerPlano} pedirRecomendacoes={pedirRecomendacoes} /> : null}
    </>
  );
}

function Delta({ a, b, menorMelhor = true }: { a: number | null | undefined; b: number | null | undefined; menorMelhor?: boolean }) {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (!b) return a ? null : <span className="ins-delta">igual ao período anterior</span>;
  const p = Math.round(((a - b) / b) * 100);
  if (!p) return <span className="ins-delta">igual ao período anterior</span>;
  return (
    <span className={`ins-delta ${(p < 0) === menorMelhor ? "bom" : "ruim"}`}>
      <Ic n="arrowup" className={p < 0 ? "vira" : undefined} />
      {Math.abs(p)}% <span className="suave">vs. período anterior</span>
    </span>
  );
}

function Corpo({ d, dia, setDia, lendo, lerPlano, pedirRecomendacoes }: { d: Qualquer; dia: number | null; setDia: (k: number | null) => void; lendo: boolean; lerPlano: () => void; pedirRecomendacoes: () => void }) {
  const n = d.periodo.dias.length;
  const num = d.numeros;
  const ant = num.anterior || {};
  const minutos = d.porFluxo.reduce((s: number, f: Qualquer) => s + f.execucoes * (MINUTOS[f.nome] ?? 5), 0);
  const cache = d.cache || { pct: null };
  const semana = d.limites?.semana?.pct;
  const cartoes: Array<[string, string | number, string, ReactNode, string]> = [
    [
      "Uso do plano",
      aprox(num.pct),
      num.pct === null ? (num.execucoes ? "sem medida do plano no período (as execuções não rodaram com o motor do Claude)" : "nenhuma execução no período") : `da semana, somando ${num.medidas} ${num.medidas === 1 ? "execução medida" : "execuções medidas"}${semana !== null && semana !== undefined ? ` · a semana do plano está em ${pct(semana)}` : ""}`,
      <Delta a={num.pct} b={ant.pct} />,
      APROX + (num.custo ? ` Custo estimado: ${dinheiro(num.custo)} (a preço de lista, não é cobrança).` : ""),
    ],
    ["Execuções", num.execucoes, `${num.execucoes ? (num.execucoes / n).toFixed(1).replace(".", ",") : "0"} por dia`, <Delta a={num.execucoes} b={ant.execucoes} menorMelhor={false} />, ""],
    ["Taxa de sucesso", pct(num.sucesso), num.sucesso === null ? "nenhuma execução terminou no período" : `${num.falhas} ${num.falhas === 1 ? "falha" : "falhas"}`, <Delta a={num.sucesso} b={ant.sucesso} menorMelhor={false} />, ""],
    ["Tempo que você poupou", `${Math.floor(minutos / 60)} h ${String(minutos % 60).padStart(2, "0")}`, "estimativa: o tempo que cada tarefa levaria à mão", null, ""],
    [
      "Cache",
      pct(cache.pct),
      cache.pct === null ? "sem o dado: o Claude Code ainda não informou as leituras" : `das leituras vieram do cache (${Math.round(cache.leitura / 1000)} mil tokens)`,
      null,
      cache.pct === null ? "O cache vem do usage do Claude Code (cache_read_input_tokens). O motor de demonstração não manda esse dado." : "",
    ],
  ];
  const max = Math.max(0, ...d.porDia.map((x: Qualquer) => x.pct || 0));
  const teto = max > 0 ? Math.max(1, Math.ceil(max)) : 1;
  const passo = n <= 7 ? 1 : n <= 16 ? 2 : 5;
  const x = dia === null ? null : d.porDia[dia];
  const dica = !x ? (
    num.pct !== null ? (
      <>
        As execuções do período usaram <b>{aprox(num.pct)}</b> da semana do plano. Passe o mouse (ou toque) num dia para ver os detalhes.
      </>
    ) : num.execucoes ? (
      "Sem medida do plano no período: o % de cada execução aparece quando ela roda com o motor do Claude."
    ) : (
      "Nenhuma execução no período."
    )
  ) : (
    (() => {
      const c = dataCurta(x.data);
      const partes = MODELOS.filter(([m]) => x.pctPorModelo?.[m]).map(([m, nm]) => `${nm} ${aprox(x.pctPorModelo[m])}`);
      return (
        <>
          <b>
            {c.sem}, {c.dia} {c.mes}
          </b>{" "}
          · {aprox(x.pct)} da semana em {x.execucoes} {x.execucoes === 1 ? "execução" : "execuções"}
          {partes.length ? " · " + partes.join(" · ") : ""}
          {x.custo ? (
            <span className="suave" title="estimativa a preço de lista, não é cobrança">
              {" "}
              (custo estimado {dinheiro(x.custo)})
            </span>
          ) : null}
        </>
      );
    })()
  );
  const maxR = d.porFluxo[0]?.execucoes || 1;
  const mu: Qualquer[] = d.maisUsou || [];
  const maxM = mu[0]?.pct || 1;
  const total = d.porModelo.reduce((s2: number, m: Qualquer) => s2 + (m.pct || 0), 0);
  const execs = d.porModelo.reduce((s2: number, m: Qualquer) => s2 + m.execucoes, 0);
  const maxH = Math.max(1, ...d.horas.flat());
  return (
    <>
      <div className="ins-cartoes" id="ins-cartoes" data-tour="ins.numeros">
        {cartoes.map(([k, v, sub, dl, tit]) => (
          <div key={k} className="cartao ins-cartao" title={tit || undefined}>
            <span className="p suave">{k}</span>
            <b className="ins-valor">{v}</b>
            <span className="p suave">{sub}</span>
            {dl}
          </div>
        ))}
      </div>
      <div className="colunas" style={{ marginTop: 24 }}>
        <div className="pilha g">
          <section className="caixa" data-tour="ins.gasto">
            <div className="caixa-cab">
              <Ic n="bars" />
              Uso do plano por dia{" "}
              <span className="rotulo" title={APROX}>
                ≈ % da semana
              </span>{" "}
              <span className="ins-leg direita">
                {MODELOS.map(([k, nm]) => (
                  <span key={k}>
                    <i className={`ins-pt ${k}`} style={COR[k] ? { background: COR[k] } : undefined} />
                    {nm}
                  </span>
                ))}
              </span>
            </div>
            <div className="caixa-corpo">
              <div className="p suave ins-dica" id="ins-dia">
                {dica}
              </div>
              <div id="ins-graf" onMouseLeave={() => setDia(null)}>
                <div className="ins-graf" role="img" aria-label={`Uso do plano por dia em ${d.periodo.nome}, em % da semana, empilhado por modelo`}>
                  <div className="ins-eixo">
                    <span>{numPct(teto)}%</span>
                    <span>{numPct(teto / 2)}%</span>
                    <span>0</span>
                  </div>
                  <div className="ins-colunas" style={{ ["--n" as string]: n }}>
                    {d.porDia.map((y: Qualquer, k: number) => {
                      const c = dataCurta(y.data);
                      return (
                        <button key={k} className="ins-col" data-k={k} title={`${c.sem} ${c.dia} ${c.mes} · ${aprox(y.pct)}`} onMouseOver={() => setDia(k)} onClick={() => setDia(k)} onFocus={() => setDia(k)}>
                          <span className="ins-pilha" style={{ height: `${((y.pct || 0) / teto) * 100}%` }}>
                            {[...MODELOS].reverse().map(([m]) => (y.pctPorModelo?.[m] ? <i key={m} className={m} style={{ flex: y.pctPorModelo[m], ...(COR[m] ? { background: COR[m] } : {}) }} /> : null))}
                          </span>
                          <small className={(n - 1 - k) % passo ? "ins-some" : ""}>
                            {n <= 7 ? <span className="ins-sem">{c.sem} </span> : null}
                            {c.dia}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>
          <section className="caixa" data-tour="ins.recs">
            <div className="caixa-cab">
              <Ic n="sparkle" className="ins-ic-marca" />
              Recomendações do Claude
            </div>
            <div id="ins-recs">
              <div className="vazio">
                <Ic n="okc" />
                <h3>Recomendações sob pedido</h3>
                <p>O Claude lê estes números (por skill, rotina e modelo) e sugere onde usar menos do plano. O resultado chega em Entregas; nada muda sem você.</p>
                <button className="btn pri" id="ins-rec-pedir" onClick={pedirRecomendacoes}>
                  <Ic n="sparkle" />
                  Pedir recomendações
                </button>
                <p className="p suave">
                  Para receber toda semana, crie uma rotina em <a href="#/rotinas">Rotinas</a> com este pedido.
                </p>
              </div>
            </div>
          </section>
          <section className="caixa" data-tour="ins.fluxos">
            <div className="caixa-cab">
              <Ic n="zap" />
              Execuções por skill e rotina{" "}
              <span className="suave p direita" style={{ fontWeight: 400 }} id="ins-fl-n">
                {num.execucoes} {num.execucoes === 1 ? "execução" : "execuções"} · {aprox(num.pct)} da semana
              </span>
            </div>
            <div className="caixa-corpo" id="ins-fluxos">
              {d.porFluxo.length ? (
                <div className="ins-barras">
                  {d.porFluxo.map((f: Qualquer) => (
                    <FluxoLinha key={`${f.tipo}:${f.nome}`} f={f} maxR={maxR} />
                  ))}
                </div>
              ) : (
                <p className="p suave">Nenhuma execução no período.</p>
              )}
            </div>
          </section>
          <section className="caixa" data-tour="ins.caras">
            <div className="caixa-cab">
              <Ic n="coins" />
              Execuções que mais usaram o plano{" "}
              <a className="direita p" style={{ fontWeight: 400 }} href="#/atividade">
                ver toda a atividade
              </a>
            </div>
            <div id="ins-caras">
              {d.maisCaras.length ? (
                d.maisCaras.map((y: Qualquer) => {
                  const u = usoDaExecucao({ pctSemana: y.pct, custo: y.custo });
                  return (
                    <div key={y.id} className="item compacto">
                      <St e={y.estado} />
                      <div className="corpo">
                        <a className="tit" href={`#/atividade/${encodeURIComponent(y.id)}`}>
                          {y.titulo}
                        </a>
                        <div className="meta">
                          <span>#{y.id}</span>
                          <span>{ha(y.inicio)}</span>
                          <span>{((y.tokens || 0) / 1000).toFixed(1).replace(".", ",")}K tokens</span>
                        </div>
                      </div>
                      <div className="fim">
                        <span className="some-p">
                          <i className={`bolinha ${String(y.modelo).toLowerCase()}`} /> {y.modelo}
                        </span>
                        <span className="mono" style={{ color: "var(--fg)" }} title={u.titulo}>
                          {u.txt}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="item compacto suave">Nenhuma execução usou o plano no período.</div>
              )}
            </div>
          </section>
        </div>
        <aside className="lateral">
          <section data-tour="ins.plano">
            <h3>Limites do plano</h3>
            <Plano d={d} lendo={lendo} lerPlano={lerPlano} />
          </section>
          <section data-tour="ins.semana">
            <h3>
              O que mais usou nesta semana{" "}
              <span className="suave p" style={{ fontWeight: 400 }} title={APROX}>
                ≈ % da semana
              </span>
            </h3>
            <div className="pilha" id="ins-semana" style={{ gap: 10 }}>
              {mu.length ? (
                mu.map((f) => (
                  <div key={f.nome}>
                    <div className="ins-teto p">
                      <span style={{ marginRight: "auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{f.nome}</span>
                      <span className="mono" title={`${f.execucoes} ${f.execucoes === 1 ? "execução" : "execuções"}${f.custo ? ` · custo estimado ${dinheiro(f.custo)}` : ""}`}>
                        {aprox(f.pct)}
                      </span>
                    </div>
                    <div className="barra" style={{ marginTop: 4 }}>
                      <i style={{ width: `${Math.max(2, (f.pct / maxM) * 100)}%` }} />
                    </div>
                  </div>
                ))
              ) : (
                <p className="p suave">{d.limites?.semana?.pct === null || d.limites?.semana?.pct === undefined ? "Sem leitura do plano ainda." : "Nada medido nesta semana ainda."}</p>
              )}
            </div>
          </section>
          <section data-tour="ins.modelos">
            <h3>
              Modelos{" "}
              <span className="suave p" style={{ fontWeight: 400 }}>
                pelo uso do plano
              </span>
            </h3>
            <div id="ins-mix">
              {total > 0 ? (
                <>
                  <div className="prop">
                    {d.porModelo
                      .filter((m: Qualquer) => m.pct)
                      .map((m: Qualquer) => (
                        <i key={m.modelo} className={`ins-bg ${m.modelo}`} style={{ width: `${(m.pct / total) * 100}%`, ...(COR[m.modelo] ? { background: COR[m.modelo] } : {}) }} />
                      ))}
                  </div>
                  <div className="prop-leg">
                    {d.porModelo
                      .filter((m: Qualquer) => m.pct)
                      .map((m: Qualquer) => (
                        <span key={m.modelo}>
                          <i className={`ins-pt ${m.modelo}`} style={COR[m.modelo] ? { background: COR[m.modelo] } : undefined} /> <b>{m.nome}</b> {aprox(m.pct)}
                        </span>
                      ))}
                  </div>
                </>
              ) : (
                <p className="p suave">Sem medida do plano no período.</p>
              )}
              {execs ? (
                <p className="p suave" style={{ marginTop: 8 }}>
                  Por número de execuções:{" "}
                  {d.porModelo
                    .filter((m: Qualquer) => m.execucoes)
                    .map((m: Qualquer) => `${m.nome} ${Math.round((m.execucoes / execs) * 100)}%`)
                    .join(", ")}
                  .
                </p>
              ) : null}
            </div>
          </section>
          <section data-tour="ins.horas">
            <h3>Quando o Claude trabalha</h3>
            <div className="ins-horas" id="ins-horas">
              {[1, 2, 3, 4, 5, 6, 0].map((ds) => (
                <Linha key={ds} rotulo={SEM[ds]!}>
                  {(d.horas[ds] || []).map((q: number, h: number) => (
                    <i key={h} data-n={q ? Math.max(1, Math.round((q / maxH) * 4)) : 0} title={`${SEM[ds]} ${String(h).padStart(2, "0")} h · ${q} ${q === 1 ? "execução" : "execuções"}`} />
                  ))}
                </Linha>
              ))}
              <Linha rotulo="">
                {Array.from({ length: 24 }, (_, h) => (
                  <small key={h}>{h % 6 === 0 ? h : ""}</small>
                ))}
              </Linha>
            </div>
            <p className="p suave" style={{ marginTop: 8 }}>
              As últimas 4 semanas, por dia da semana e hora. As colunas cheias costumam ser as rotinas; o miolo do dia, os seus pedidos.
            </p>
          </section>
          <section data-tour="ins.cache">
            <h3>Cache</h3>
            <div id="ins-cache">
              {cache.pct === null ? (
                <p className="p suave" title="cache_read_input_tokens e cache_creation_input_tokens vêm do usage de cada execução">
                  Sem o dado ainda: a parte das leituras que veio do cache aparece quando o Claude Code informa o uso (o motor de demonstração não informa).
                </p>
              ) : (
                <>
                  <div className="linha-flex p">
                    <span>Leituras vindas do cache</span>
                    <span className="direita mono">{pct(cache.pct)}</span>
                  </div>
                  <div className="barra sucesso" style={{ marginTop: 4 }}>
                    <i style={{ width: `${cache.pct}%` }} />
                  </div>
                  <p className="p suave" style={{ marginTop: 8 }}>
                    {Math.round(cache.leitura / 1000)} mil tokens lidos do cache e {Math.round(cache.criacao / 1000)} mil gravados nele. O contexto que se repete (CLAUDE.md, regras das áreas) consome 10% do normal quando vem do cache.
                  </p>
                </>
              )}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <>
      <span className="d">{rotulo}</span>
      {children}
    </>
  );
}
function FluxoLinha({ f, maxR }: { f: Qualquer; maxR: number }) {
  const href = f.tipo === "skill" ? `skills/${encodeURIComponent(String(f.nome).slice(1))}` : f.tipo === "rotina" ? `rotinas/${encodeURIComponent(f.rotina)}` : "atividade";
  return (
    <>
      <a className="ins-nome" href={`#/${href}`}>
        <Ic n={f.tipo === "skill" ? "zap" : f.tipo === "rotina" ? "clock" : "sparkle"} />
        <span>{f.nome}</span>
      </a>
      <span className="ins-barra" title={`${f.execucoes} execuções`}>
        <i style={{ width: `${Math.max(1.5, (f.execucoes / maxR) * 100)}%` }} />
      </span>
      <span className="mono ins-n">{f.execucoes}</span>
      <span className="mono suave ins-c" title={`${APROX}${f.custo ? ` Custo estimado: ${dinheiro(f.custo)}.` : ""}`}>
        {aprox(f.pct)}
      </span>
    </>
  );
}
/** Os limites do plano (as janelas do /usage), em %, sem tetos do LifeOS: a barra só informa. */
function Plano({ d, lendo, lerPlano }: { d: Qualquer; lendo: boolean; lerPlano: () => void }) {
  const pl = d?.limites || {};
  const motivo = pl.motivo || "";
  const janela = (nome: string, j: Qualquer) =>
    j?.pct === null || j?.pct === undefined ? (
      <div key={nome} className="wd-pl wd-pl-sem" title={motivo || pl.explicacao || ""}>
        <div className="wd-pl-t">
          <span>{nome}</span>
          <b>—</b>
        </div>
        <div className="wd-pl-b" role="meter" aria-label={`${nome}: sem leitura`}>
          <i style={{ width: 0 }} />
        </div>
        <small>sem leitura ainda</small>
      </div>
    ) : (
      <div key={nome} className="wd-pl">
        <div className="wd-pl-t">
          <span>{nome}</span>
          <b>{pct(j.pct)}</b>
        </div>
        <div className={`wd-pl-b ${nivel(j.pct)}`} role="meter" aria-valuenow={j.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${nome}: ${j.pct}% usado`}>
          <i style={{ width: `${Math.min(100, j.pct)}%` }} />
        </div>
        {j.reinicia ? <small>reinicia {reiniciaTxt(j.reinicia)}</small> : null}
      </div>
    );
  const porModelo: Array<[string, Qualquer]> = [["Opus", pl.opus], ["Sonnet", pl.sonnet], ...(pl.modelos || []).map((m: Qualquer): [string, Qualquer] => [m.nome, m])].filter(([, j]) => j && j.pct !== null && j.pct !== undefined) as Array<[string, Qualquer]>;
  return (
    <div id="ins-plano">
      <div className="wd-plano">
        {janela("Sessão de 5 horas", pl.sessao)}
        {janela("Semana · todos os modelos", pl.semana)}
        {porModelo.length ? porModelo.map(([nm, j]) => janela(`Semana · ${nm}`, j)) : janela("Semana · Opus", pl.opus)}
      </div>
      <p className="p suave" style={{ marginTop: 6 }}>
        {pl.nome ? `Plano ${pl.nome} · ` : ""}
        {DE_ONDE}
        {pl.quando ? ` · lido ${ha(pl.quando)}` : ""}.
      </p>
      {motivo ? (
        <p className="p suave" id="ins-plano-motivo">
          {motivo}
        </p>
      ) : null}
      {typeof d?.avisoPct === "number" ? (
        <p className="p suave" id="ins-plano-aviso">
          Nada é limitado: {d.avisoPct > 0 ? `o sino avisa quando a semana passar de ${numPct(d.avisoPct)}%` : "o aviso do sino está desligado"} (<a href="#/config/uso">mudar</a>).
        </p>
      ) : null}
      <button className="btn p nu" id="ins-plano-ler" disabled={lendo} onClick={lerPlano}>
        <Ic n="giro" />
        {lendo ? "Lendo…" : "Ler de novo"}
      </button>
    </div>
  );
}
