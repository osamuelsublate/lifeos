// O Foco da Agenda: um relógio (pomodoro de 25 minutos ou cronômetro) ligado a uma tarefa; à direita, os números e o
// registro do dia. A sessão continua contando em qualquer tela (o relógio mora no estado da Agenda).
import { useAvisos } from "@lifeos/ui";
import { useEffect, useState } from "react";
import { Ic, Menu, type EstadoDoMenu } from "./comum.tsx";
import { S, abertasDa } from "./estado.ts";
import { A, registrarFoco, tarefa } from "./modelo.ts";

const F = S.foco;
const decorrido = () => F.acum + (F.estado === "rodando" ? (Date.now() - F.inicio) / 1000 : 0);
const tarefaFoco = () => (F.tarefa ? tarefa(F.tarefa) : undefined) || abertasDa("hoje")[0] || A.tarefas.find((t) => !t.feita && !t.descartada);

// o pomo acaba mesmo fora da tela do Foco
let avisarFim: ((m: string) => void) | null = null;
let tique: ReturnType<typeof setInterval> | undefined;
function ligarTique() {
  clearInterval(tique);
  tique = setInterval(() => {
    if (F.estado !== "rodando") return clearInterval(tique);
    if (F.modo === "pomo" && decorrido() >= F.alvo) {
      F.estado = "parado";
      F.acum = 0;
      registrarFoco(25, "pomo", tarefaFoco());
      avisarFim?.("Pomo concluído: 25 minutos de foco. Faça uma pausa de 5.");
      clearInterval(tique);
    }
    S.mudou();
  }, 250);
}

function relogio() {
  const e = decorrido();
  const resta = F.modo === "pomo" ? Math.max(0, F.alvo - e) : e;
  const frac = F.modo === "pomo" ? e / F.alvo : (e % 3600) / 3600;
  const R = 118;
  const C = 2 * Math.PI * R;
  return { txt: `${String(Math.floor(resta / 60)).padStart(2, "0")}:${String(Math.floor(resta % 60)).padStart(2, "0")}`, arco: `${(C * Math.min(1, frac)).toFixed(1)} ${C.toFixed(1)}` };
}

export function Foco() {
  const avisar = useAvisos();
  const [menu, setMenu] = useState<EstadoDoMenu | null>(null);
  useEffect(() => {
    avisarFim = (m) => avisar(m);
    return () => {
      avisarFim = null;
    };
  }, [avisar]);
  const r = relogio();
  const t = tarefaFoco();
  const min = A.foco.sessoes.reduce((s, x) => s + x.min, 0);
  const pomos = A.foco.sessoes.filter((x) => x.tipo === "pomo").length;
  const ts = [...abertasDa("hoje"), ...abertasDa("semana")].filter((x, k, l) => l.indexOf(x) === k).slice(0, 10);
  return (
    <>
      <section className="agd-centro" id="agd-centro">
        <header className="agd-cab">
          <h1>
            <Ic n="target" />
            Foco
          </h1>
          <div className="agd-cab-a">
            <div className="seg" id="agd-foco-modo" data-tour="agd.foco-modo">
              {(
                [
                  ["pomo", "Pomo"],
                  ["crono", "Cronômetro"],
                ] as const
              ).map(([k, n]) => (
                <button
                  key={k}
                  className={F.modo === k ? "on" : undefined}
                  onClick={() => {
                    if (F.estado !== "parado") return avisar("Pare a sessão antes de trocar de modo.");
                    F.modo = k;
                    S.mudou();
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </header>
        <div className="agd-foco">
          <button
            className="agd-foco-tarefa"
            id="agd-foco-tarefa"
            data-tour="agd.foco-tarefa"
            onClick={(e) =>
              setMenu({
                ancora: e.currentTarget,
                esquerda: true,
                conteudo: (
                  <>
                    <h4>Focar em</h4>
                    {ts.map((x) => (
                      <button key={x.id} onClick={() => ((F.tarefa = x.id), S.mudou())}>
                        <i className={`agd-chk-mini prio-${x.prioridade || 0}`} />
                        {x.titulo}
                      </button>
                    ))}
                  </>
                ),
              })
            }
          >
            <Ic n="calcheck" />
            <span>
              {t ? (
                <>
                  Focando em: <b>{t.titulo}</b>
                </>
              ) : (
                "Escolher uma tarefa"
              )}
            </span>
            <Ic n="chevdown" />
          </button>
          <div className={`agd-anel ${F.estado}`} data-tour="agd.foco-relogio">
            <svg viewBox="0 0 260 260" aria-hidden="true">
              <circle cx="130" cy="130" r="118" className="trilho" />
              <circle cx="130" cy="130" r="118" className="arco" id="agd-arco" strokeDasharray={r.arco} transform="rotate(-90 130 130)" />
            </svg>
            <div>
              <b id="agd-tempo">{r.txt}</b>
              <small>{F.estado === "rodando" ? "focando" : F.estado === "pausado" ? "pausado" : F.modo === "pomo" ? "25 minutos" : "cronômetro"}</small>
            </div>
          </div>
          <div className="agd-foco-bt" data-tour="agd.foco-botoes">
            {F.estado === "rodando" ? (
              <button
                className="btn"
                id="agd-foco-pausa"
                onClick={() => {
                  F.acum = decorrido();
                  F.estado = "pausado";
                  S.mudou();
                }}
              >
                <Ic n="pausa" />
                Pausar
              </button>
            ) : (
              <button
                className="btn pri"
                id="agd-foco-vai"
                onClick={() => {
                  F.inicio = Date.now();
                  F.estado = "rodando";
                  document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "foco" }));
                  ligarTique();
                  S.mudou();
                }}
              >
                <Ic n="play" />
                {F.estado === "pausado" ? "Continuar" : "Começar"}
              </button>
            )}
            {F.estado !== "parado" ? (
              <button
                className="btn"
                id="agd-foco-para"
                onClick={() => {
                  const m = Math.round(decorrido() / 60);
                  F.estado = "parado";
                  F.acum = 0;
                  if (m >= 1) {
                    registrarFoco(m, F.modo, tarefaFoco());
                    avisar(`${m} min de foco registrados.`);
                  }
                  S.mudou();
                }}
              >
                <Ic n="x" />
                Parar
              </button>
            ) : null}
          </div>
          <p className="p suave" data-tour="agd.foco-aviso">Durante o foco, os avisos do LifeOS esperam. O que o Claude terminar chega em Entregas depois.</p>
        </div>
      </section>
      <aside className="agd-det" id="agd-det">
        <div className="agd-det-barra">
          <b>Resumo</b>
        </div>
        <div className="agd-det-corpo">
          <div className="agd-hab-num" data-tour="agd.foco-stats">
            <div>
              <small>Pomos hoje</small>
              <b>{pomos}</b>
              <span>sessões</span>
            </div>
            <div>
              <small>Foco hoje</small>
              <b>
                {Math.floor(min / 60) ? `${Math.floor(min / 60)} h ` : ""}
                {min % 60} min
              </b>
              <span>no total</span>
            </div>
            <div>
              <small>Total de pomos</small>
              <b>{A.foco.total.pomos}</b>
              <span>no registro</span>
            </div>
            <div>
              <small>Dias seguidos</small>
              <b>{A.foco.total.sequencia}</b>
              <span>com foco</span>
            </div>
          </div>
          <section className="agd-ativ" data-tour="agd.foco-log">
            <h4>
              <Ic n="clock" />
              Registro de hoje
            </h4>
            {A.foco.sessoes.map((x, k) => (
              <div key={k} className="agd-ativ-i">
                <Ic n={x.tipo === "pomo" ? "target" : "clock"} />
                <span>
                  <b>{x.ini}</b> · {x.min} min · {x.tarefa}
                </span>
              </div>
            ))}
          </section>
        </div>
      </aside>
      <Menu menu={menu} aoFechar={() => setMenu(null)} />
    </>
  );
}
