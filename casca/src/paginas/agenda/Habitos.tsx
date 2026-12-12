// Os Hábitos da Agenda: a grade da semana, o check-in de hoje e a sequência de cada um; à direita, os números do hábito
// escolhido, o mês e as propriedades.
import { useAvisos } from "@lifeos/ui";
import { useState } from "react";
import { ir } from "../../rotas.ts";
import type { PropsDaVista } from "./Agenda.tsx";
import { Ic, MiniMes, dc } from "./comum.tsx";
import { S } from "./estado.ts";
import { Janela } from "@lifeos/ui";
import { A, DIAS, MES_CHEIO, REPETE, cap, checkin, corDaLista, criarHabito, dataCheia, habito, habitoNoDia, hoje, idsTrocados, lista, marcarHabito, numerosDoHabito, partes, sem } from "./modelo.ts";

export function Habitos({ rota }: PropsDaVista) {
  const avisar = useAvisos();
  const [novo, setNovo] = useState(false);
  const H = hoje();
  if (rota.habito) S.hab.sel = rota.habito;
  const s0 = H - sem(H);
  const hs = A.habitos;
  const deHoje = hs.filter((h) => habitoNoDia(h, H));
  const feitos = deHoje.filter((h) => h.hoje).length;
  const selId = S.hab.sel ? (idsTrocados.get(S.hab.sel.replace(/^h-/, "")) ?? S.hab.sel) : null;
  const h = (selId && habito(selId)) || hs[0];
  const semana = Array.from({ length: 7 }, (_, k) => s0 + k);
  return (
    <>
      <section className="agd-centro" id="agd-centro">
        <header className="agd-cab" data-tour="agd.hab-cab">
          <h1>
            <Ic n="flame" />
            Hábitos
          </h1>
          <span className="agd-cab-n">
            {feitos}/{deHoje.length}
          </span>
          <span className="agd-cab-sub suave">hoje, {dataCheia(H)}</span>
          <div className="agd-cab-a">
            <button className="btn p pri" id="agd-hab-novo" data-tour="agd.hab-novo" onClick={() => setNovo(true)}>
              <Ic n="plus" />
              Novo hábito
            </button>
          </div>
        </header>
        <div className="agd-rolo">
          <div className="agd-hab-sem" data-tour="agd.hab-semana">
            <span />
            <span className="c-nome">esta semana</span>
            {semana.map((d) => (
              <span key={d} className={d === H ? "hoje" : undefined}>
                <small>{DIAS[sem(d)]}</small>
                {partes(d).dia}
              </span>
            ))}
            <span className="c-seq">
              <Ic n="flame" />
            </span>
            <span className="c-chk">hoje</span>
          </div>
          <div className="agd-hab-l" data-tour="agd.hab-lista">
            {hs.map((x) => {
              const n = numerosDoHabito(x);
              const cai = habitoNoDia(x, H);
              return (
                <div
                  key={x.id}
                  className={["agd-hab", h === x ? "sel" : "", x.hoje ? "feito" : ""].filter(Boolean).join(" ")}
                  data-hab={x.id}
                  data-tour="agd.hab-linha"
                  onClick={() => {
                    S.hab.sel = "h-" + x.id;
                    if (matchMedia("(max-width: 760px)").matches) ir("agenda/habito/h-" + x.id);
                    else S.mudou();
                  }}
                >
                  <span className="agd-hab-ic" style={dc(corDaLista(x.lista))}>
                    <Ic n={x.ic || "sprout"} />
                  </span>
                  <span className="agd-hab-t">
                    <b>{x.nome}</b>
                    <small>
                      {x.meta}
                      {x.inicio ? ` · ${x.inicio}` : ""}
                    </small>
                  </span>
                  {semana.map((d) => {
                    const c = checkin(x, d);
                    return <i key={d} className={`agd-hab-d ${c === true ? "sim" : c === false ? "nao" : d > H ? "futuro" : "fora"}`} title={`${cap(dataCheia(d))}: ${c === true ? "feito" : c === false ? "não feito" : d > H ? "ainda não" : "não era dia"}`} />;
                  })}
                  <span className="agd-hab-seq" title="Sequência atual">
                    <Ic n="flame" />
                    {n.atual}
                  </span>
                  <button
                    className={x.hoje ? "agd-hab-chk on" : "agd-hab-chk"}
                    data-habchk={x.id}
                    data-tour="agd.hab-chk"
                    disabled={!cai}
                    title={cai ? (x.hoje ? "Desfazer o de hoje" : "Feito hoje") : "Não é dia deste hábito"}
                    onClick={(e) => {
                      e.stopPropagation();
                      marcarHabito(x.id);
                      if (x.hoje) {
                        const at = numerosDoHabito(x).atual;
                        avisar(`${x.nome}: feito hoje. Sequência de ${at} ${at === 1 ? "dia" : "dias"}.`);
                      }
                    }}
                  >
                    <Ic n="check" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      <aside className="agd-det" id="agd-det">
        {!h ? (
          <div className="agd-det-vazio">
            <Ic n="sprout" />
            <p>
              Nenhum hábito ainda. Crie um em “Novo hábito”: cada um vira uma nota em <code>habitos/</code>, e os check-ins, linhas em <code>habitos/registro.jsonl</code>.
            </p>
          </div>
        ) : (
          (() => {
            const n = numerosDoHabito(h);
            const pH = partes(H);
            return (
              <>
                <div className="agd-det-barra">
                  <span className="agd-hab-ic g" style={dc(corDaLista(h.lista))}>
                    <Ic n={h.ic || "sprout"} />
                  </span>
                  <b className="agd-hab-nome">{h.nome}</b>
                  <span className="direita" />
                  <a className="btn-ic nu agd-det-fechar" href="#/agenda/habitos" title="Fechar">
                    <Ic n="x" />
                  </a>
                </div>
                <div className="agd-det-corpo" data-tour="agd.hab-detalhe">
                  <p className="suave">
                    {h.meta}
                    {h.nota ? ` · ${h.nota}` : ""}
                  </p>
                  <div className="agd-hab-num" data-tour="agd.hab-num">
                    <div>
                      <small>Sequência atual</small>
                      <b>{n.atual}</b>
                      <span>dias</span>
                    </div>
                    <div>
                      <small>Melhor sequência</small>
                      <b>{n.melhor}</b>
                      <span>dias</span>
                    </div>
                    <div>
                      <small>Check-ins</small>
                      <b>{n.total}</b>
                      <span>no total</span>
                    </div>
                    <div>
                      <small>Taxa de {MES_CHEIO[pH.mes]}</small>
                      <b>{n.taxa}%</b>
                      <span>dos dias</span>
                    </div>
                  </div>
                  <div data-tour="agd.hab-mes">
                    <MiniMes
                      ano={pH.ano}
                      mes={pH.mes}
                      marca={(d) => {
                        const c = checkin(h, d);
                        return c === true ? "sim" : c === false ? "nao" : "";
                      }}
                    />
                  </div>
                  <div className="agd-det-props" data-tour="agd.hab-props">
                    <div>
                      <span>
                        <Ic n="repetir" />
                        Repete
                      </span>
                      <b>
                        {REPETE[h.repete] || "—"}
                        {h.dias ? " · " + h.dias.map((d) => DIAS[d]).join(", ") : ""}
                      </b>
                    </div>
                    <div>
                      <span>
                        <Ic n="clock" />
                        Horário
                      </span>
                      <b>{h.inicio ? `${h.inicio}–${h.fim}` : "qualquer hora"}</b>
                    </div>
                    <div>
                      <span>
                        <Ic n="pasta" />
                        Lista
                      </span>
                      <b>
                        <i className="agd-bola" style={dc(corDaLista(h.lista))} /> {lista(h.lista)?.nome || "—"}
                      </b>
                    </div>
                  </div>
                  <p className="p suave" data-tour="agd.hab-arquivo">
                    Cada check-in é uma linha em <code>habitos/registro.jsonl</code>, e o hábito mora em <code>habitos/{h.id}.md</code>. O Claude lê esse histórico quando planeja a sua semana.
                  </p>
                </div>
              </>
            );
          })()
        )}
      </aside>
      {novo ? (
        <JanelaHabito
          aoFechar={() => setNovo(false)}
          aoCriar={(nome, id) => {
            S.hab.sel = id;
            avisar(
              <>
                Hábito <b>{nome}</b> criado.
              </>,
            );
          }}
        />
      ) : null}
    </>
  );
}

function JanelaHabito({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (nome: string, id: string) => void }) {
  const [nome, setNome] = useState("");
  const [rep, setRep] = useState("dia");
  const [ini, setIni] = useState("");
  const [dom, setDom] = useState(A.listas.some((l) => l.id === "saude") ? "saude" : A.listas[0]?.id || "");
  const ok = () => {
    const n = nome.trim();
    if (!n) return;
    const id = criarHabito(n, { lista: dom || null, inicio: ini || null, repete: rep });
    aoFechar();
    aoCriar(n, id);
  };
  return (
    <Janela
      aberta
      titulo={
        <span className="agd-jc-tipo">
          <Ic n="flame" />
          Novo hábito
        </span>
      }
      aoFechar={aoFechar}
      rodape={
        <>
          <button className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn pri" id="agd-nh-ok" onClick={ok}>
            Criar
          </button>
        </>
      }
    >
      <div className="pilha">
        <label className="pilha">
          <span className="neg">Nome</span>
          <input className="entrada" id="agd-nh-nome" placeholder="Ex.: Alongar" autoComplete="off" autoFocus value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok()} />
        </label>
        <div className="linha-flex quebra">
          <label className="pilha">
            <span className="neg">Repete</span>
            <select className="entrada" id="agd-nh-rep" value={rep} onChange={(e) => setRep(e.target.value)}>
              <option value="dia">Todo dia</option>
              <option value="uteis">Dias úteis</option>
              <option value="semana">Toda semana</option>
            </select>
          </label>
          <label className="pilha">
            <span className="neg">Horário (opcional)</span>
            <input className="entrada" type="time" id="agd-nh-ini" value={ini} onChange={(e) => setIni(e.target.value)} />
          </label>
          <label className="pilha">
            <span className="neg">Lista</span>
            <select className="entrada" id="agd-nh-dom" value={dom} onChange={(e) => setDom(e.target.value)}>
              {A.listas.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="p suave">Com horário, ele aparece no calendário. A sequência começa hoje.</p>
      </div>
    </Janela>
  );
}
