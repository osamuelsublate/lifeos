// Claude: a visão geral da "máquina". As quatro partes (Skills, Rotinas, Atividade, Insights) ficam na faixa interna que
// a casca desenha; aqui é o resumo de como o Claude está trabalhando para você. É controle: os resultados moram em
// Entregas. A mesma tela de paginas/claude.js, da casca antiga em React; o uso é em % do plano (o mesmo do /usage).
import { chatUi } from "../../chat/Chat.tsx";
import type { PropsDaPagina } from "../../rotas.ts";
import { ehManutencao, ha, Ic, inicioDaSemana, numPct, St, Uso } from "../entregas/comum.tsx";
import { execucoes, listaDeRotinas, listaDeSkills, planoAtual, useTrabalho, type Qualquer } from "../entregas/trabalho.ts";
import "./claude.css";

const QUEM: Record<string, string> = { rotina: "rotina", tarefa: "de uma tarefa", sugestão: "de uma sugestão" };

export function PaginaClaude(_: PropsDaPagina) {
  useTrabalho();
  const doTrabalho = execucoes().filter((r) => !ehManutencao(r));
  const rod = doTrabalho.filter((r) => r.estado === "rodando" || r.estado === "fila").length;
  const erros = doTrabalho.filter((r) => r.estado === "erro").length;
  const ativas = listaDeRotinas().filter((r) => r.ligada !== false && !r.erro).length;
  const semana = doTrabalho.filter((r) => r.inicio >= inicioDaSemana());
  const pctSemana = semana.reduce((n, r) => n + (typeof r.pctSemana === "number" ? r.pctSemana : 0), 0);
  const pl: Qualquer = planoAtual();
  const lim = pl && typeof pl.semana?.pct === "number" ? pl : null;
  const C: Array<[string, string, string, string, string]> = [
    ["skills", "zap", "Skills", `${listaDeSkills().length} coisas que ele sabe fazer`, "O manual de cada uma, o que aprendeu e como está configurada."],
    ["rotinas", "clock", "Rotinas", `${ativas} rodando sozinhas`, "O que ele faz sem você pedir, e em que horário."],
    ["atividade", "play", "Atividade", `${rod} em andamento${erros ? ` · ${erros} ${erros === 1 ? "falha" : "falhas"}` : ""}`, "O passo a passo de cada execução: etapas, registros e uso do plano."],
    ["insights", "bars", "Insights", lim ? `semana do plano em ${lim.semana.pct}%` : "sem leitura do plano ainda", "Quanto do plano foi usado, por onde e como usar menos."],
  ];
  return (
    <>
      <div className="titulo-pag">
        <div data-tour="claude.titulo">
          <h1>Claude</h1>
          <p className="suave">
            Como o Claude trabalha para você: o que ele sabe fazer, o que faz sozinho, o que rodou e quanto do plano usou. O que ele entrega fica em <a href="#/entregas">Entregas</a>.
          </p>
        </div>
        <div className="acoes">
          <button className="btn pri" id="cl-pedir" data-tour="claude.pedir" onClick={() => chatUi.abrir()}>
            <Ic n="sparkle" />
            Pedir algo
          </button>
        </div>
      </div>
      <div className="cartoes cl-cartoes" data-tour="claude.partes" id="cl-cartoes">
        {C.map(([rota, ic, nome, num, desc]) => (
          <a key={rota} className="cartao" href={`#/${rota}`}>
            <span className="tit">
              <Ic n={ic} />
              {nome}
            </span>
            <b className="cl-num">{num}</b>
            <p>{desc}</p>
          </a>
        ))}
      </div>
      <div className="colunas" style={{ marginTop: 24 }}>
        <section className="caixa" data-tour="claude.agora">
          <div className="caixa-cab">
            <Ic n="play" />
            Agora e há pouco{" "}
            <a className="direita p" href="#/atividade" style={{ fontWeight: 400 }}>
              Ver toda a atividade
            </a>
          </div>
          <div id="cl-runs">
            {doTrabalho.length ? (
              doTrabalho.slice(0, 6).map((r) => {
                const m = String(r.modelo || "");
                return (
                  <div key={r.id} className="item compacto">
                    <St e={r.estado} />
                    <div className="corpo">
                      <a className="tit" href={`#/atividade/${encodeURIComponent(r.id)}`}>
                        {r.titulo}
                      </a>
                      <div className="meta">
                        <span>{QUEM[r.gatilho] || "você pediu"}</span>
                        {m ? (
                          <span>
                            <i className={`bolinha ${m.toLowerCase()}`} /> {m}
                          </span>
                        ) : null}
                        {r.entrega ? <a href={`#/entregas/${encodeURIComponent(r.id)}`}>ver o resultado</a> : null}
                      </div>
                    </div>
                    <div className="fim">
                      <Uso r={r} className="mono some-p" />
                      <span>{ha(r.inicio)}</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="vazio">
                <Ic n="play" />
                <h3>Nada rodou ainda</h3>
                <p>Peça algo no chat ou ligue uma rotina: cada vez que o Claude trabalha aparece aqui.</p>
              </div>
            )}
          </div>
        </section>
        <aside className="lateral">
          <section data-tour="claude.regras">
            <h3>As três regras dele</h3>
            <ul className="mini-lista cl-regras">
              <li>
                <Ic n="shield" />
                <span>Nunca age fora do LifeOS sem o seu ok.</span>
              </li>
              <li>
                <Ic n="box" />
                <span>O resultado mora aqui, em Entregas.</span>
              </li>
              <li>
                <Ic n="coins" />
                <span>Roda até o fim: o LifeOS não limita o uso do plano.</span>
              </li>
            </ul>
          </section>
          <section data-tour="claude.uso">
            <h3>Uso da semana</h3>
            {lim ? (
              <div className="barra" style={{ margin: "8px 0" }}>
                <i id="cl-barra" style={{ width: `${Math.min(100, Number(lim.semana.pct) || 0)}%` }} />
              </div>
            ) : null}
            <p className="p suave" id="cl-uso">
              {lim ? `Semana do plano em ${lim.semana.pct}%` : <span title={pl?.motivo || "A ponte ainda não leu o /usage do Claude Code."}>Semana do plano: sem leitura ainda</span>}
              {lim && Number.isFinite(Number(lim.sessao?.pct)) ? ` · sessão de 5 h em ${lim.sessao.pct}%` : ""} ·{" "}
              <span title="a diferença do /usage antes e depois de cada execução (aproximado)">
                ≈{numPct(pctSemana)}% pelas {semana.length} {semana.length === 1 ? "execução" : "execuções"} do LifeOS
              </span>
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
