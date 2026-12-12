// Rotinas: o que o Claude faz sozinho e quando, no molde dos workflows agendados do GitHub Actions: a lista com
// liga/desliga e as últimas execuções, a semana em grade e a página de cada rotina (horário, definição, histórico,
// uso). A mesma tela de paginas/rotinas.js, da casca antiga em React: cada rotina é um `.lifeos/rotinas/<id>.yaml` que o
// agendador da ponte lê; mudar o horário, o modelo ou as colunas é `PUT /api/rotinas/:id` (tipo A, otimista); ligar e
// pausar, `/ligar` e `/pausar`; "Rodar agora" abre uma execução com `origem: rotina` (tipo C). Sem teto: o uso aparece
// só como informação, em ≈% da semana do plano.
import { Janela, useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { PropsDaPagina } from "../../rotas.ts";
import { dur, ha, Ic, ir, St, Uso, usoDaExecucao, usoDoCusto } from "../entregas/comum.tsx";
import { exec, excluirRotina, execucoes, historicoDaRotina, lerRotinas, ligarRotina, listaDeRotinas, pedir, restaurarDaLixeira, rodarRotina, rotinaDe, salvarRotina, textoDoAvisoDasRotinas, useTrabalho, type Qualquer } from "../entregas/trabalho.ts";
import { acaoDaFerramenta, cron, DIAS, frase, hojeIdx, ocorrencias, pareceFerramenta, proxima } from "./horario.ts";
import "./claude.css";

const COR: Record<string, string> = { feito: "sucesso", erro: "perigo", aguardando: "feito", rodando: "atencao", fila: "neutro", cancelado: "neutro", interrompida: "neutro" };
const NOME_ESTADO: Record<string, string> = { feito: "concluída", erro: "falhou", aguardando: "aguardando você", rodando: "rodando", fila: "na fila", cancelado: "cancelada", interrompida: "interrompida" };
const MEIAS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const FREQS: Array<[string, string]> = [
  ["dia", "Todo dia"],
  ["uteis", "Dias úteis"],
  ["semana", "Uma vez por semana"],
  ["mes", "Uma vez por mês"],
  ["horas", "A cada N horas"],
  ["manual", "Só quando você pedir"],
];
const MODELOS = ["Haiku", "Sonnet", "Opus", "Fable"];
const COLUNAS: Array<[string, string, string, string, string]> = [
  ["livre", "Faz sem perguntar", "okc", "sucesso", "Livre"],
  ["aprovacao", "Pede o seu ok", "relc", "feito", "Pede ok"],
  ["nunca", "Nunca faz", "xc", "perigo", "Nunca"],
];
const execsDe = (r: Qualquer) => execucoes().filter((x) => x.rotina === r.id);
const hist7 = (r: Qualquer): string[] => {
  const h = [...(r.hist || [])];
  const u = r.ultima?.id && exec(r.ultima.id);
  if (u && h.length) h[h.length - 1] = u.estado;
  return h.slice(-7);
};
function Pontos({ r }: { r: Qualquer }) {
  const h = hist7(r);
  return (
    <span className="rot-pts" title={h.length ? "As últimas execuções (a mais recente à direita)" : "Ainda não rodou"}>
      {h.length ? h.map((e, k) => <i key={k} className={COR[e] || "neutro"} title={NOME_ESTADO[e] || e} />) : <small className="suave">—</small>}
    </span>
  );
}
const quando = (t: number) => new Date(t).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "") + " · " + new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const minutos = (h: string) => {
  const [a, b] = h.split(":").map(Number);
  return (a ?? 0) * 60 + (b ?? 0);
};
const agoraMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const cronDe = (r: Qualquer) => (r.cron !== undefined ? r.cron : cron(r.ag));
const fraseDe = (r: Qualquer) => r.quando || frase(r.ag);
const proximaDe = (r: Qualquer) => (r.ag?.freq === "manual" ? "só quando você pedir" : r.proxima || "—");

function Chave({ r, tour }: { r: Qualquer; tour?: string }) {
  const alternar = useAlternar();
  return (
    <button
      className={`rot-chave ${r.ligada ? "on" : ""}`}
      role="switch"
      aria-checked={!!r.ligada}
      data-chave={r.id}
      data-tour={tour}
      disabled={!!r.erro}
      title={r.erro ? "O arquivo da rotina tem um erro: ela não roda até ser corrigido" : r.ligada ? "Ligada: clique para pausar" : "Pausada: clique para retomar"}
      onClick={() => alternar(r)}
    />
  );
}
function useAlternar() {
  const avisar = useAvisos();
  return (r: Qualquer) => {
    if (r.erro) {
      avisar(
        <>
          <b>{r.nome}</b> tem um erro no arquivo: {r.erro}
        </>,
        { erro: true, duracao: 6000 },
      );
      return;
    }
    const ligar = !r.ligada;
    ligarRotina(r, ligar).then(
      () =>
        avisar(
          ligar ? (
            <>
              <b>{r.nome}</b> retomada · próxima: {proximaDe(r)}
            </>
          ) : (
            <>
              <b>{r.nome}</b> pausada. Ela não roda até você religar.
            </>
          ),
        ),
      (e) => avisar(String(e.message), { erro: true }),
    );
  };
}
function useRodarAgora() {
  const avisar = useAvisos();
  return (r: Qualquer) => {
    if (r.erro) {
      avisar(
        <>
          <b>{r.nome}</b> não pode rodar: {r.erro}
        </>,
        { erro: true, duracao: 6000 },
      );
      return;
    }
    rodarRotina(r).then(
      (x) => {
        avisar(
          <>
            <b>{r.nome}</b> rodando fora do horário. Aviso quando estiver pronto.
          </>,
        );
        if (x?.id) ir("entregas/" + x.id);
      },
      (e) => avisar(String(e.message), { erro: true }),
    );
  };
}

// ------------------------------------------------------------------ lista + semana
let visaoGuardada: "lista" | "semana" = "lista"; // lembra entre visitas da sessão
export function PaginaRotinas(_: PropsDaPagina) {
  useTrabalho();
  const [visao, setVisao0] = useState(visaoGuardada);
  const [nova, setNova] = useState(false);
  const setVisao = (v: "lista" | "semana") => setVisao0((visaoGuardada = v));
  useEffect(() => void lerRotinas(), []); // o aviso da ponte e a lista fresca
  const rotinas = listaDeRotinas();
  const hoje = hojeIdx();
  const agora = agoraMin();
  const doDia = rotinas
    .filter((r) => r.ligada && !r.erro)
    .flatMap((r) => ocorrencias(r.ag).filter((o) => o.dia === hoje).map((o) => ({ ...o, r })))
    .sort((a, b) => a.hora.localeCompare(b.hora));
  const prox = doDia.find((o) => minutos(o.hora) > agora);
  const ultimaDe = (r: Qualquer) => (r.ultima ? { estado: exec(r.ultima.id || "")?.estado || r.ultima.estado, inicio: r.ultima.quando } : null);
  const ligadas = rotinas.filter((r) => r.ligada && !r.erro);
  const gasto = ligadas.reduce((n, r) => n + (r.custoMes || 0), 0);
  const maior = [...ligadas].sort((a, b) => b.custoMes - a.custoMes)[0];
  const ug = usoDoCusto(gasto);
  return (
    <>
      <div className="titulo-pag sk-topo">
        <div>
          <h1>Rotinas</h1>
          <p className="suave">
            O que o Claude faz sozinho, na hora marcada. As <b>ativas</b> fazem algo por você; as <b>passivas</b> só vigiam e avisam.
          </p>
        </div>
        <div className="acoes">
          <div className="seg" id="rot-visao" data-tour="rotinas.visao">
            <button data-v="lista" className={visao === "lista" ? "on" : undefined} onClick={() => setVisao("lista")}>
              <Ic n="list2" />
              Lista
            </button>
            <button data-v="semana" className={visao === "semana" ? "on" : undefined} onClick={() => setVisao("semana")}>
              <Ic n="calgrid" />
              Semana
            </button>
          </div>
          <button className="btn pri" id="rot-nova" data-tour="rotinas.nova" onClick={() => setNova(true)}>
            <Ic n="plus" />
            Nova rotina
          </button>
        </div>
      </div>
      <div className="aviso atencao rot-ligado" data-tour="rotinas.aviso">
        <Ic n="info" className="st atencao" />
        <span id="rot-aviso-txt">
          <b>{textoDoAvisoDasRotinas()}</b> Com o computador desligado (ou a ponte parada), nenhuma rotina dispara: o LifeOS não usa as tarefas agendadas na nuvem, que não leem a sua pasta.
        </span>
      </div>
      <div className="colunas">
        <div id="rot-corpo" data-tour="rotinas.lista">
          {visao === "lista" ? <Linhas rotinas={rotinas} /> : <Semana rotinas={rotinas} />}
        </div>
        <aside className="lateral">
          <section data-tour="rotinas.hoje">
            <h3>Hoje</h3>
            <ul className="mini-lista rot-hoje" id="rot-hoje">
              {doDia.length ? (
                doDia.map((o, k) => {
                  const foi = minutos(o.hora) <= agora;
                  const u = foi ? ultimaDe(o.r) : null;
                  const rodouHoje = u && Date.now() - u.inicio < 20 * 3600e3;
                  return (
                    <li key={k} className={`${foi ? "foi" : ""} ${o === prox ? "prox" : ""}`}>
                      <span className="mono hora">{o.hora}</span>
                      {foi ? rodouHoje ? <St e={u!.estado} /> : <Ic n="pontoc" className="st neutro" /> : <Ic n={o === prox ? "relc" : "pontoc"} className="st neutro" />}
                      <span>
                        <a href={`#/rotinas/${encodeURIComponent(o.r.id)}`}>{o.r.nome}</a>
                      </span>
                      {o === prox ? <small>a próxima</small> : null}
                    </li>
                  );
                })
              ) : (
                <li className="suave p">Nada marcado para hoje.</li>
              )}
            </ul>
          </section>
          <section data-tour="rotinas.custo">
            <h3>Uso pelas rotinas no mês</h3>
            <div id="rot-custo">
              <p title={ug.titulo}>
                <b className="mono" style={{ fontSize: 20 }}>
                  {ug.txt}
                </b>{" "}
                <span className="suave">
                  do limite semanal pelas {ligadas.length} {ligadas.length === 1 ? "rotina ligada" : "rotinas ligadas"} neste mês
                </span>
              </p>
              {maior && gasto > 0 ? (
                <p className="p suave">
                  <a href={`#/rotinas/${encodeURIComponent(maior.id)}`}>{maior.nome}</a> responde por {Math.round((maior.custoMes / gasto) * 100)}% do uso.
                </p>
              ) : null}
            </div>
          </section>
          <section data-tour="rotinas.como">
            <h3>Como funcionam</h3>
            <p className="p suave">
              O agendador do LifeOS, que roda no seu computador junto com a ponte, abre uma execução do Claude na hora marcada. Cada disparo vira uma execução em <a href="#/atividade">Atividade</a>. Se o LifeOS estava desligado na hora, a rotina roda uma vez ao ligar (se a hora perdida foi há menos de 12 h) ou pula, conforme a definição.
            </p>
          </section>
        </aside>
      </div>
      <NovaRotina aberta={nova} aoFechar={() => setNova(false)} />
    </>
  );
}

function Linhas({ rotinas }: { rotinas: Qualquer[] }) {
  return (
    <div className="caixa">
      <div className="caixa-cab">
        <span>{rotinas.filter((r) => r.ligada).length} ligadas</span>
        <span className="suave" style={{ fontWeight: 400 }}>
          · {rotinas.filter((r) => !r.ligada).length} pausadas
        </span>
        <span className="direita p suave some-p" style={{ fontWeight: 400 }}>
          últimas 7 · uso no mês
        </span>
      </div>
      {rotinas.length ? (
        rotinas.map((r, k) => {
          const u = usoDoCusto(r.custoMes);
          return (
            <div key={r.id} className={`item rot-linha ${r.ligada ? "" : "rot-off"}`} data-tour={k ? undefined : "rotinas.linha"}>
              <Chave r={r} tour={k ? undefined : "rotinas.chave"} />
              <div className="corpo">
                <div className="linha-flex quebra">
                  <a className="tit" href={`#/rotinas/${encodeURIComponent(r.id)}`}>
                    {r.nome}
                  </a>
                  <span className={`rotulo ${r.tipo === "ativa" ? "marca" : "link"}`} title={r.tipo === "ativa" ? "Faz algo por você" : "Só vigia e avisa"}>
                    {r.tipo}
                  </span>
                  {r.erro ? (
                    <span className="rotulo perigo" title={r.erro}>
                      arquivo com erro
                    </span>
                  ) : r.ligada ? null : (
                    <span className="rotulo">pausada</span>
                  )}
                  {r.aprova.length ? (
                    <span className="rotulo feito" title={`Para e espera o seu ok antes de: ${r.aprova.join("; ")}`}>
                      pede aprovação
                    </span>
                  ) : null}
                </div>
                <p className="sk-desc">{r.erro || r.desc}</p>
                <div className="meta">
                  <span>
                    <Ic n="clock" /> {fraseDe(r)}
                  </span>
                  {cronDe(r) ? <code>{cronDe(r)}</code> : null}
                  <span>
                    {r.ligada ? (
                      <>
                        próxima: <b>{proximaDe(r)}</b>
                      </>
                    ) : (
                      "não vai rodar"
                    )}
                  </span>
                  <span>
                    <i className={`bolinha ${String(r.modelo).toLowerCase()}`} /> {r.modelo}
                  </span>
                </div>
              </div>
              <div className="fim rot-fim">
                <Pontos r={r} />
                <span className="rot-gasto" title={`No mês: ${u.titulo}.`}>
                  <span>
                    <b className="mono">{u.txt}</b> no mês
                  </span>
                </span>
              </div>
            </div>
          );
        })
      ) : (
        <div className="vazio">
          <Ic n="clock" />
          <h3>Nenhuma rotina</h3>
          <p>
            Ainda não há rotinas em <code>.lifeos/rotinas/</code>. Peça uma em "Nova rotina".
          </p>
        </div>
      )}
    </div>
  );
}

function Semana({ rotinas }: { rotinas: Qualquer[] }) {
  const hoje = hojeIdx();
  const agora = agoraMin();
  const seg = new Date();
  seg.setDate(seg.getDate() - hoje);
  const data = (d: number) => {
    const x = new Date(seg);
    x.setDate(seg.getDate() + d);
    return x.getDate();
  };
  const tudo = rotinas.filter((r) => !r.erro).flatMap((r) => ocorrencias(r.ag).map((o) => ({ ...o, r })));
  const horas = [...new Set(tudo.map((o) => o.hora))].sort();
  const passou = (o: { dia: number; hora: string }) => o.dia < hoje || (o.dia === hoje && minutos(o.hora) <= agora);
  const ficha = (o: { dia: number; hora: string; r: Qualquer }, comHora: boolean, k: number) => (
    <a key={k} className={`rot-ficha ${o.r.tipo} ${o.r.ligada ? "" : "off"} ${passou(o) ? "passou" : ""}`} href={`#/rotinas/${encodeURIComponent(o.r.id)}`} title={`${o.r.nome} · ${DIAS[o.dia]} ${o.hora}${o.r.ligada ? (passou(o) ? " · já rodou" : "") : " · pausada"}`}>
      {comHora ? <span className="mono">{o.hora}</span> : null}
      <span>{o.r.nome}</span>
    </a>
  );
  return (
    <div className="caixa rot-semana">
      <div className="rot-grade">
        <span />
        {DIAS.map((d, i) => (
          <div key={d} className={`rot-dia ${i === hoje ? "hoje" : ""}`}>
            {d} <b>{data(i)}</b>
          </div>
        ))}
        {horas.map((h) => (
          <FragmentoHora key={h} h={h}>
            {DIAS.map((_, d) => (
              <div key={d} className={`rot-cel ${d === hoje ? "hoje" : ""}`}>
                {tudo.filter((o) => o.dia === d && o.hora === h).map((o, k) => ficha(o, false, k))}
              </div>
            ))}
          </FragmentoHora>
        ))}
      </div>
      <div className="rot-dias">
        {DIAS.map((d, i) => (
          <div key={d} className={`rot-um ${i === hoje ? "hoje" : ""}`}>
            <h4>
              {d} {data(i)}
              {i === hoje ? " · hoje" : ""}
            </h4>
            {tudo
              .filter((o) => o.dia === i)
              .sort((a, b) => a.hora.localeCompare(b.hora))
              .map((o, k) => ficha(o, true, k))}
          </div>
        ))}
      </div>
      <div className="rot-leg p suave">
        <span>
          <i className="rot-ficha ativa" /> ativa
        </span>
        <span>
          <i className="rot-ficha passiva" /> passiva
        </span>
        <span>
          <i className="rot-ficha ativa passou" /> já rodou
        </span>
        <span>
          <i className="rot-ficha ativa off" /> pausada
        </span>
        <span className="direita">{tudo.filter((o) => o.r.ligada).length} disparos por semana</span>
      </div>
    </div>
  );
}
function FragmentoHora({ h, children }: { h: string; children: ReactNode }) {
  return (
    <>
      <div className="rot-hora mono">{h}</div>
      {children}
    </>
  );
}

function NovaRotina({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  const avisar = useAvisos();
  const [t, setT] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  const ideias = ["Toda sexta às 17 h, me mandar o que ficou aberto na semana", "Todo dia 1º, conferir as assinaturas que renovam no mês", "A cada 2 horas, ver se saiu vaga na natação"];
  useEffect(() => {
    if (aberta) setTimeout(() => campo.current?.focus(), 0);
  }, [aberta]);
  const criar = () => {
    const v = t.trim();
    if (!v) {
      campo.current?.focus();
      return;
    }
    aoFechar();
    setT("");
    void pedir("/criar-rotina " + v, { modelo: "sonnet" }).then((r) => {
      if (!r) return;
      avisar("O Claude está montando a rotina. Aviso quando estiver pronto.");
      ir("entregas/" + r.id);
    });
  };
  return (
    <Janela
      aberta={aberta}
      aoFechar={aoFechar}
      titulo={
        <span className="linha-flex">
          <Ic n="clock" />
          Nova rotina
        </span>
      }
      rodape={
        <>
          <button className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn pri" id="rot-ok" onClick={criar}>
            <Ic n="sparkle" />
            Criar com o Claude
          </button>
        </>
      }
    >
      <div className="pilha">
        <label className="pilha" style={{ gap: 6 }}>
          <b>O que deve acontecer, e quando?</b>
          <textarea ref={campo} className="entrada" id="rot-frase" rows={3} placeholder={ideias[0]} value={t} onChange={(e) => setT(e.target.value)} />
        </label>
        <div className="sk-ideias">
          {ideias.map((i) => (
            <button key={i} className="rotulo" data-ideia={i} onClick={() => (setT(i), campo.current?.focus())}>
              {i}
            </button>
          ))}
        </div>
        <p className="p suave">
          O Claude escolhe o horário (cron), escreve a definição e registra no agendador. A rotina nasce <b>pausada</b>: você liga quando quiser.
        </p>
      </div>
    </Janela>
  );
}

// ------------------------------------------------------------------ uma rotina
/** Os itens de uma coluna: as regras de ferramenta (editáveis) e o texto livre (só leitura). */
function itensDaColuna(r: Qualquer, col: string) {
  const textoCol: string[] = col === "aprovacao" ? r.aprova : r[col] || [];
  const regras: string[] = r.colunas?.[col] || [];
  const deRegra = new Set(regras.map(acaoDaFerramenta));
  return [...regras.map((f) => ({ f, txt: acaoDaFerramenta(f) })), ...textoCol.filter((t) => !deRegra.has(t)).map((t) => ({ f: null as string | null, txt: t }))];
}

export function PaginaRotina({ params, trilha }: PropsDaPagina) {
  useTrabalho();
  const id = String(params.id ?? "");
  const r = rotinaDe(id);
  useEffect(() => {
    if (r) trilha([r.nome]);
  }, [r?.nome]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r)
    return (
      <div className="caixa" data-tour="rotina.topo">
        <div className="vazio">
          <Ic n="search" />
          <h3>Essa rotina não existe</h3>
          <p>Ela pode ter sido apagada, ou o endereço mudou.</p>
          <a className="btn" href="#/rotinas">
            Ver todas as rotinas
          </a>
        </div>
      </div>
    );
  return <Rotina r={r} />;
}

function Rotina({ r }: { r: Qualquer }) {
  const avisar = useAvisos();
  const alternar = useAlternar();
  const rodarAgora = useRodarAgora();
  const [historico, setHistorico] = useState<Qualquer[] | null>(null);
  const [mais, setMais] = useState<{ topo: number; direita: number } | null>(null);
  const [excluir, setExcluir] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [regra, setRegra] = useState("");
  const [regraCol, setRegraCol] = useState("aprovacao");
  const caminho = r.arquivo || `.lifeos/rotinas/${r.id}.yaml`;
  const sinal = JSON.stringify([r.hist, r.ultima, r.ligada]);
  useEffect(() => {
    let vivo = true;
    historicoDaRotina(r.id).then(
      (h) => vivo && setHistorico(h),
      () => vivo && setHistorico([]),
    );
    return () => {
      vivo = false;
    };
  }, [r.id, sinal]);
  useEffect(() => {
    if (!mais) return;
    const fechar = (e: MouseEvent) => !(e.target as HTMLElement).closest(".menu, #rot-mais") && setMais(null);
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [mais]);
  const falhou = (e: Qualquer) => avisar(String(e?.message || "a ponte recusou."), { erro: true });

  const ultima = () => {
    const u = r.ultima;
    if (!u?.id) return u ? { id: null, estado: u.estado, quando: u.quando } : null;
    const x = exec(u.id);
    return { id: u.id, estado: x?.estado || u.estado, quando: x?.inicio || u.quando };
  };
  const u = ultima();
  const definicao: string[] = r.definicao ? String(r.definicao).replace(/\n$/, "").split("\n") : [`# ${caminho}`, `nome: ${r.nome}`];
  const ag = r.ag;
  const dias: number[] = ag.freq === "semana" ? (ag.dias?.length ? ag.dias : [ag.dia ?? 0]) : [];
  const mes = new Date().toLocaleDateString("pt-BR", { month: "long" });
  const um = usoDoCusto(r.custoMes);

  const mudouHorario = (novo: Qualquer) => {
    salvarRotina(r, { ag: novo }, (x) => {
      x.ag = novo;
      x.cron = cron(novo);
      x.quando = frase(novo);
      x.proxima = proxima(novo);
    }).then(
      () =>
        avisar(
          <>
            Horário salvo: <b>{fraseDe(r)}</b>
            {cronDe(r) ? (
              <>
                {" "}
                · <code>{cronDe(r)}</code>
              </>
            ) : null}
          </>,
        ),
      falhou,
    );
  };
  const trocarFreq = (f: string) => {
    const a: Qualquer = { ...r.ag, freq: f };
    a.hora ??= "09:00";
    a.cada ??= 6;
    if (a.freq === "horas" && 24 % a.cada) a.cada = 6;
    if (a.freq === "semana") {
      a.dia = r.ag.freq === "semana" ? (r.ag.dias?.[0] ?? r.ag.dia ?? hojeIdx()) : hojeIdx();
      a.dias = [a.dia];
    }
    if (a.freq === "mes") {
      a.dia = r.ag.freq === "mes" ? (r.ag.dias?.[0] ?? r.ag.dia ?? 1) : new Date().getDate() > 28 ? 1 : new Date().getDate();
      a.dias = [a.dia];
    }
    if (!["semana", "mes"].includes(a.freq)) {
      delete a.dia;
      delete a.dias;
    }
    mudouHorario(a);
  };
  const salvarColunas = (colunas: Qualquer, msg: ReactNode) => {
    const textos = (col: string) => itensDaColuna(r, col).filter((x) => !x.f).map((x) => x.txt);
    const corpo = Object.fromEntries(COLUNAS.map(([c]) => [c, [...colunas[c], ...textos(c)]]));
    salvarRotina(r, corpo, (x) => (x.colunas = colunas)).then(() => avisar(msg), falhou);
  };
  const moverRegra = (f: string, de: string, para: string) => {
    const c: Qualquer = { livre: [], aprovacao: [], nunca: [], ...structuredClone(r.colunas) };
    c[de] = c[de].filter((x: string) => x !== f);
    if (para) c[para].push(f);
    salvarColunas(
      c,
      para ? (
        <>
          {acaoDaFerramenta(f)}: <b>{COLUNAS.find(([k]) => k === para)![1].toLowerCase()}</b>
        </>
      ) : (
        `${acaoDaFerramenta(f)} saiu das colunas: pede o seu ok`
      ),
    );
  };
  const porRegra = (e: FormEvent) => {
    e.preventDefault();
    const f = regra.trim();
    if (!f) return;
    if (!pareceFerramenta(f)) {
      avisar(
        <>
          Escreva o nome de uma ferramenta (ex.: <code>Read</code>, <code>WebSearch</code>, <code>mcp__claude_ai_Gmail__send_message</code>).
        </>,
        { erro: true, duracao: 6000 },
      );
      return;
    }
    const c: Qualquer = { livre: [], aprovacao: [], nunca: [], ...structuredClone(r.colunas) };
    for (const k of Object.keys(c)) c[k] = c[k].filter((x: string) => x !== f);
    c[regraCol].push(f);
    setRegra("");
    salvarColunas(
      c,
      <>
        {acaoDaFerramenta(f)}: <b>{COLUNAS.find(([k]) => k === regraCol)![1].toLowerCase()}</b>
      </>,
    );
  };
  const confirmarExcluir = async () => {
    if (excluindo) return;
    setExcluindo(true);
    try {
      const x = await excluirRotina(r);
      setExcluir(false);
      avisar(
        <>
          Rotina <b>{r.nome}</b> foi para a lixeira.
        </>,
        {
          duracao: 8000,
          acao: x?.idLixeira ? (
            <a
              href="#"
              data-desfazer-lixeira={x.idLixeira}
              onClick={(e) => {
                e.preventDefault();
                restaurarDaLixeira(x.idLixeira).then(
                  () =>
                    avisar(
                      <>
                        <b>{r.nome}</b> voltou da lixeira.
                      </>,
                    ),
                  (err) => avisar(`${r.nome} não voltou da lixeira: ${err?.message || "a ponte recusou."}`, { erro: true }),
                );
              }}
            >
              Desfazer
            </a>
          ) : undefined,
        },
      );
      ir("rotinas");
    } catch (e: Qualquer) {
      setExcluindo(false);
      setExcluir(false);
      avisar(`A rotina não foi excluída: ${e?.message || "a ponte recusou."}`, { erro: true, duracao: 6000 });
    }
  };

  // o histórico: as passagens da ponte e as execuções que o cache já tem e a lista ainda não
  const ids = new Set((historico || []).map((h) => h.id).filter(Boolean));
  const novas = execsDe(r)
    .filter((x) => !ids.has(x.id))
    .map((x) => ({ id: x.id, titulo: x.titulo, estado: x.estado, quando: x.inicio, dur: null, custo: x.custo, motivo: "agora", erro: null }));
  const todas = historico ? [...novas, ...historico] : null;

  return (
    <>
      <div className="titulo-pag sk-topo" data-tour="rotina.topo">
        <span id="rot-st">
          <span className={`estado ${r.ligada ? "sucesso" : ""}`}>
            <Ic n={r.ligada ? "clock" : "pausa"} />
            {r.ligada ? "Ligada" : "Pausada"}
          </span>
        </span>
        <div className="sk-tit">
          <h1>{r.nome}</h1>
          <p className="suave">{r.desc}</p>
        </div>
        <div className="acoes">
          <button className="btn" id="rot-pausar" data-tour="rotina.pausar" onClick={() => alternar(r)}>
            <Ic n={r.ligada ? "pausa" : "play"} />
            {r.ligada ? "Pausar" : "Retomar"}
          </button>
          <button className="btn pri" id="rot-rodar" data-tour="rotina.rodar" onClick={() => rodarAgora(r)}>
            <Ic n="play" />
            Rodar agora
          </button>
          <button
            className="btn-ic nu"
            id="rot-mais"
            data-tour="rotina.mais"
            title="Mais"
            aria-label="Mais ações da rotina"
            onClick={(e) => {
              const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMais(mais ? null : { topo: b.bottom + 6, direita: Math.max(8, innerWidth - b.right) });
            }}
          >
            <Ic n="dots" />
          </button>
        </div>
      </div>
      {mais ? (
        <div className="menu" style={{ top: mais.topo, right: mais.direita }}>
          <button data-rm="excluir" className="perigo" onClick={() => (setMais(null), setExcluir(true))}>
            <Ic n="trash" />
            Excluir a rotina
          </button>
        </div>
      ) : null}
      {r.erro ? (
        <div className="aviso perigo" style={{ marginBottom: 16 }}>
          <Ic n="xc" className="st perigo" />
          <span>
            O arquivo <code>{caminho}</code> tem um erro e a rotina não roda até ser corrigido: {r.erro}
          </span>
        </div>
      ) : null}
      <div className="caixa rot-resumo" id="rot-resumo" data-tour="rotina.resumo">
        <div>
          <span className="p suave">Quando</span>
          <div>
            <span>{fraseDe(r)}</span>
          </div>
        </div>
        <div>
          <span className="p suave">Próxima</span>
          <div>
            {r.ligada ? (
              <b id="rot-proxima">{proximaDe(r)}</b>
            ) : (
              <span className="suave" id="rot-proxima">
                pausada
              </span>
            )}
          </div>
        </div>
        <div>
          <span className="p suave">Última</span>
          <div>
            {u ? (
              <>
                <St e={u.estado} /> {u.id ? <a href={`#/atividade/${encodeURIComponent(u.id)}`}>#{u.id}</a> : `#—`} · {ha(u.quando)}
              </>
            ) : (
              <span className="suave">ainda não rodou</span>
            )}
          </div>
        </div>
        <div>
          <span className="p suave">Roda</span>
          <div>
            {r.skill ? (
              <a className="mono" href={`#/skills/${encodeURIComponent(String(r.skill).split(/\s+/)[0]!.slice(1))}`}>
                {r.skill}
              </a>
            ) : (
              <span className="mono">/{r.id}</span>
            )}
          </div>
        </div>
        <div>
          <span className="p suave">Modelo</span>
          <div>
            <span className="linha-flex" data-tour="rotina.modelo">
              <i className={`bolinha ${String(r.modelo).toLowerCase()}`} />
              <select
                className="entrada rot-modelo"
                id="rot-modelo"
                aria-label="Modelo desta rotina"
                title="O modelo é da rotina: a skill não tem modelo próprio"
                value={r.modelo}
                onChange={(e) => {
                  const m = e.target.value;
                  salvarRotina(r, { modelo: m.toLowerCase() }, (x) => (x.modelo = m)).then(
                    () =>
                      avisar(
                        <>
                          <b>{r.nome}</b> passa a rodar com o <b>{r.modelo}</b>. A skill continua a mesma.
                        </>,
                      ),
                    falhou,
                  );
                }}
              >
                {[...new Set([...MODELOS, r.modelo])].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </span>
          </div>
        </div>
        <div>
          <span className="p suave">Tipo</span>
          <div>
            <span className={`rotulo ${r.tipo === "ativa" ? "marca" : "link"}`}>{r.tipo}</span>
          </div>
        </div>
      </div>
      <div className="colunas">
        <div className="pilha g">
          <section className="caixa" data-tour="rotina.horario">
            <div className="caixa-cab">
              <Ic n="clock" />
              Horário
            </div>
            <div className="caixa-corpo pilha" id="rot-horario">
              <div className="seg rot-freq" id="rot-freq">
                {FREQS.map(([v, n]) => (
                  <button key={v} className={ag.freq === v ? "on" : ""} data-f={v} onClick={() => trocarFreq(v)}>
                    {n}
                  </button>
                ))}
              </div>
              {ag.freq === "manual" ? null : (
                <div className="linha-flex quebra rot-campos">
                  {ag.freq === "semana" ? (
                    <label className="linha-flex">
                      dia{" "}
                      <select className="entrada" id="rot-dia" value={dias[0]} onChange={(e) => mudouHorario({ ...ag, dia: +e.target.value, dias: [+e.target.value] })}>
                        {DIAS.map((d, i) => (
                          <option key={d} value={i}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  {ag.freq === "mes" ? (
                    <label className="linha-flex">
                      dia{" "}
                      <select className="entrada" id="rot-dia-mes" value={ag.dias?.[0] ?? ag.dia} onChange={(e) => mudouHorario({ ...ag, dia: +e.target.value, dias: [+e.target.value] })}>
                        {Array.from({ length: 28 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>{" "}
                      do mês
                    </label>
                  ) : null}
                  {ag.freq === "horas" ? (
                    <label className="linha-flex">
                      a cada{" "}
                      <select
                        className="entrada"
                        id="rot-cada"
                        value={ag.cada}
                        onChange={(e) => {
                          const a: Qualquer = { ...ag, cada: +e.target.value };
                          if (24 % a.cada) a.cada = 6;
                          delete a.inicio;
                          mudouHorario(a);
                        }}
                      >
                        {[1, 2, 3, 4, 6, 8, 12].map((n) => (
                          <option key={n} value={n}>
                            {n} h
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label className="linha-flex">
                      às{" "}
                      <select className="entrada mono" id="rot-hora" value={ag.hora} onChange={(e) => e.target.value && mudouHorario({ ...ag, hora: e.target.value })}>
                        {[...new Set([...MEIAS, ag.hora || "09:00"])].sort().map((h) => (
                          <option key={h}>{h}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
              <div className="rot-saida">
                {cronDe(r) ? <code>{cronDe(r)}</code> : null}
                <span>
                  Roda <b>{fraseDe(r)}</b>.{" "}
                  {ag.freq === "manual" ? (
                    'Não tem horário: roda por "Rodar agora" ou quando você pede.'
                  ) : r.ligada ? (
                    <>
                      Próxima: <b>{proximaDe(r)}</b>.
                    </>
                  ) : (
                    "Está pausada."
                  )}
                </span>
              </div>
              <p className="p suave">Você escolhe em português; o LifeOS escreve o cron. Dá também para pedir ao Claude: "passa o resumo para as 6 e meia".</p>
            </div>
          </section>
          <section className="caixa" data-tour="rotina.definicao">
            <div className="caixa-cab sk-cab">
              <Ic n="file" />
              <span className="mono sk-caminho">{caminho}</span>
              <span className="suave p" style={{ fontWeight: 400 }} id="rot-nlin">
                {definicao.length} linhas
              </span>
              <button
                className="btn p direita"
                id="rot-copiar"
                onClick={() => {
                  navigator.clipboard?.writeText(definicao.join("\n")).catch(() => {});
                  avisar("Definição copiada");
                }}
              >
                <Ic n="copy" />
                Copiar
              </button>
            </div>
            <pre className="sk-cod" id="rot-yml">
              {definicao.map((x, n) => {
                const comentario = x.trimStart().startsWith("#");
                const m = /^(\s*)([\w_]+):(.*)$/.exec(x);
                return (
                  <span key={n} data-n={n + 1}>
                    {comentario ? (
                      <i>{x}</i>
                    ) : m ? (
                      <>
                        {m[1]}
                        <b>{m[2]}</b>:{m[3]}
                      </>
                    ) : (
                      x
                    )}
                  </span>
                );
              })}
            </pre>
          </section>
          <section className="caixa" data-tour="rotina.historico">
            <div className="caixa-cab">
              <Ic n="play" />
              Histórico{" "}
              <span className="direita" id="rot-pts">
                <Pontos r={r} />
              </span>
            </div>
            <div id="rot-hist">
              {!todas ? (
                <p className="p suave" style={{ padding: "12px 16px" }}>
                  <Ic n="giro" className="st gira" /> Lendo o histórico…
                </p>
              ) : todas.length ? (
                todas.map((h, k) => {
                  const x = h.id ? exec(h.id) : null;
                  const estado = x?.estado || h.estado;
                  const e = x?.etapas?.find((y: Qualquer) => y.estado === "aguardando" || y.estado === "rodando" || y.estado === "erro");
                  const motivo = h.motivo === "agora" ? "fora do horário" : h.motivo === "perdida" ? "hora perdida, rodou ao ligar" : "";
                  return (
                    <div key={h.id || k} className="item compacto">
                      <St e={estado} />
                      <div className="corpo">
                        {h.id ? (
                          <a className="tit" href={`#/atividade/${encodeURIComponent(h.id)}`}>
                            {x?.titulo || h.titulo || r.nome}{" "}
                            <span className="suave" style={{ fontWeight: 400 }}>
                              #{h.id}
                            </span>
                          </a>
                        ) : (
                          <span className="tit">{r.nome}</span>
                        )}
                        <div className="meta">
                          <span>{quando(x?.inicio || h.quando)}</span>
                          {motivo ? <span>{motivo}</span> : null}
                          {estado === "aguardando" ? <span className="rotulo feito">aguarda você: {e?.aprova || ""}</span> : estado === "erro" ? <span className="rotulo perigo">{h.id ? `falhou${e ? ` em ${e.nome}` : ""}` : `não rodou: ${h.erro || ""}`}</span> : null}
                        </div>
                      </div>
                      <div className="fim">
                        <Uso r={x ?? h} />
                        <span className="some-p">{x ? (estado === "fila" ? "—" : dur(x)) : h.dur != null ? `${h.dur} s` : "—"}</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="vazio">
                  <Ic n="play" />
                  <h3>Ainda não rodou</h3>
                  <p>{r.ligada ? `A primeira vez é ${proximaDe(r)}.` : 'Ligue a rotina ou use "Rodar agora".'}</p>
                </div>
              )}
            </div>
          </section>
        </div>
        <aside className="lateral">
          <section data-tour="rotina.uso">
            <h3>Uso do plano</h3>
            <div id="rot-uso">
              <p title={um.titulo}>
                <b className="mono" style={{ fontSize: 20 }}>
                  {um.txt}
                </b>{" "}
                <span className="suave">do limite semanal em {mes}</span>
              </p>
              {r.ultima ? (
                <p className="p suave" title={usoDaExecucao(r.ultima).titulo}>
                  A última usou {usoDaExecucao(r.ultima).txt} da semana.
                </p>
              ) : null}
              <p className="p suave">
                Sem teto: cada execução roda até o fim. O sino avisa quando a semana do plano passa do ponto que você escolheu em <a href="#/config/uso">Configurações → Uso do plano</a>.
              </p>
            </div>
          </section>
          <section data-tour="rotina.permissoes" id="rot-perms">
            {COLUNAS.map(([col, titulo, ic, cls], k) => {
              const itens = itensDaColuna(r, col);
              return (
                <div key={col}>
                  <h3 style={k ? { marginTop: 16 } : undefined}>{titulo}</h3>
                  <ul className="mini-lista rot-perm">
                    {itens.length ? (
                      itens.map((x) => (
                        <li key={(x.f || "") + x.txt}>
                          <Ic n={ic} className={`st ${cls}`} />
                          <span>
                            {x.txt}
                            {x.f && x.f !== x.txt ? (
                              <>
                                {" "}
                                <code className="p">{x.f}</code>
                              </>
                            ) : null}
                          </span>
                          {x.f ? (
                            <select className="entrada rot-col" data-regra={x.f} data-de={col} aria-label={`Mover ${x.txt}`} title="Mover para outra coluna" value={col} onChange={(e) => moverRegra(x.f!, col, e.target.value)}>
                              {COLUNAS.map(([c, , , , curto]) => (
                                <option key={c} value={c}>
                                  {curto}
                                </option>
                              ))}
                              <option value="">Tirar</option>
                            </select>
                          ) : null}
                        </li>
                      ))
                    ) : (
                      <li className="p suave">{col === "aprovacao" ? "Nada: esta rotina não age fora do LifeOS." : col === "livre" ? "Nada." : "Nada bloqueado além do de sempre."}</li>
                    )}
                  </ul>
                </div>
              );
            })}
            <form className="rot-nova-regra linha-flex quebra" id="rot-nova-regra" onSubmit={porRegra}>
              <input className="entrada mono" id="rot-regra" placeholder="mcp__claude_ai_Gmail__send_message" aria-label="Ferramenta" autoComplete="off" value={regra} onChange={(e) => setRegra(e.target.value)} />
              <select className="entrada" id="rot-regra-col" aria-label="Coluna" value={regraCol} onChange={(e) => setRegraCol(e.target.value)}>
                {COLUNAS.map(([c, t]) => (
                  <option key={c} value={c}>
                    {t}
                  </option>
                ))}
              </select>
              <button className="btn p" type="submit">
                <Ic n="plus" />
                Pôr
              </button>
            </form>
            <p className="p suave">O que fica fora das três colunas pede o seu ok numa rotina. Ensinar regras, registrar apps e gravar skills nunca ficam livres.</p>
          </section>
          <section data-tour="rotina.avisa">
            <h3>Avisa por</h3>
            <p className="suave">
              <Ic n="bell" /> {r.avisa}
            </p>
          </section>
        </aside>
      </div>
      <Janela
        aberta={excluir}
        aoFechar={() => !excluindo && setExcluir(false)}
        titulo={
          <span className="linha-flex">
            <Ic n="trash" />
            Excluir a rotina {r.nome}?
          </span>
        }
        rodape={
          <>
            <button className="btn" onClick={() => setExcluir(false)}>
              Cancelar
            </button>
            <button className="btn perigo" id="rot-ex-ok" disabled={excluindo} onClick={confirmarExcluir}>
              <Ic n={excluindo ? "giro" : "trash"} className={excluindo ? "st gira" : undefined} />
              {excluindo ? "Excluindo…" : "Excluir"}
            </button>
          </>
        }
      >
        <div className="pilha">
          <p>
            A rotina <b>{r.nome}</b> vai para a lixeira. Dá para restaurar em Memória › Lixeira.
          </p>
          <p className="p suave">
            O arquivo <code>{caminho}</code> sai do agendador: ela não roda mais. A skill {r.skill ? <code>{String(r.skill).split(/\s+/)[0]}</code> : null} continua, e o histórico das execuções fica em Atividade.
          </p>
        </div>
      </Janela>
    </>
  );
}
