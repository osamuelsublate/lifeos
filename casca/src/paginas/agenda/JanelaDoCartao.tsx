// As janelas da Agenda: o cartão (evento ou tarefa, para ver, editar ou criar, como no Google Agenda), a pergunta do
// alcance numa série, a agenda nova e a lista nova (ou editar a lista).
import { Janela, useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, type KeyboardEvent, type MutableRefObject } from "react";
import { ir } from "../../rotas.ts";
import { CartaoDoConflito } from "./Calendario.tsx";
import { Cores, Ic, dc } from "./comum.tsx";
import {
  A,
  CORES,
  DIAS,
  MES_CHEIO,
  PRIORIDADES,
  ROTULO_DE,
  SEMANA_CHEIA,
  aceitarProposta,
  anexar,
  concluir,
  corDaAgenda,
  corDaLista,
  criarAgenda,
  criarEvento,
  criarLista,
  criarTarefa,
  deOnde,
  devolverEvento,
  dn,
  editarLista,
  emH,
  evento,
  hh,
  hoje,
  isoDe,
  mudarEvento,
  mudarTarefa,
  nomeDoAnexo,
  ocorreEm,
  partes,
  removerEvento,
  sem,
  SINC_DE,
  tarefa,
  type Evento,
  type Lista,
  type Rep,
} from "./modelo.ts";

export type AbrirCartao = { id: string; de?: number | null } | { novo: { dia: number; ini: number; fim: number } };

type Pronta = "" | "dia" | "uteis" | "semana" | "mes" | "ano" | "custom";
function pronta(rp: Rep | null, d: number): Pronta {
  if (!rp) return "";
  if (rp.vezes || rp.ate || (rp.cada || 1) > 1) return "custom";
  if (rp.freq === "dia") return "dia";
  if (rp.freq === "mes") return "mes";
  if (rp.freq === "ano") return "ano";
  if ((rp.dias || []).slice().sort().join() === "0,1,2,3,4") return "uteis";
  return !rp.dias?.length || (rp.dias.length === 1 && rp.dias[0] === sem(d)) ? "semana" : "custom";
}
const json = (v: unknown) => JSON.stringify(v);
const horaTxt = (h: number | null | undefined) => (h === null || h === undefined ? "" : hh(h));

export function JanelaDoCartao({
  abrir,
  aoFechar,
  perguntarEscopo,
  avisoMudou,
  aoExcluirEvento,
  desfazer,
}: {
  abrir: AbrirCartao;
  aoFechar: () => void;
  perguntarEscopo: (nome: string, verbo?: string) => Promise<string | null>;
  avisoMudou: (titulo: string, d: number | null, ini: number | null, fim: number | null, o?: { serie?: boolean; escopo?: string; ev?: Evento | null }) => void;
  aoExcluirEvento: (x: Evento) => void;
  desfazer: MutableRefObject<Evento | null>;
}) {
  const avisar = useAvisos();
  const id = "id" in abrir ? abrir.id : null;
  const ev = id ? evento(id) : undefined;
  const t = id ? tarefa(id) : undefined;
  const existe = !!(ev || t);
  const H = hoje();
  const d0 = ev ? dn(ev.data)! : t ? dn(t.data) : null;
  const ocorr = ev?.rep && "de" in abrir && abrir.de !== null && abrir.de !== undefined && ocorreEm(ev, abrir.de) ? abrir.de : null;
  const v0 = "novo" in abrir ? abrir.novo : { dia: ocorr ?? d0, ini: ev ? ev.ini : emH(t?.hora), fim: ev ? ev.fim : t?.hora ? (emH(t.fim) ?? emH(t.hora)! + 0.5) : null };

  const [tipo, setTipo] = useState<"evento" | "tarefa">(t ? "tarefa" : "evento");
  const [nome, setNome] = useState(ev?.titulo ?? t?.titulo ?? "");
  const [dia, setDia] = useState(v0.dia === null ? "" : isoDe(v0.dia));
  const [ini, setIni] = useState(horaTxt(v0.ini));
  const [fim, setFim] = useState(horaTxt(v0.fim));
  const [cal, setCal] = useState(ev?.agenda || (A.agendas.some((c) => c.id === "pessoal") ? "pessoal" : A.agendas[0]?.id || ""));
  const [pessoas, setPessoas] = useState<string[]>(ev?.pessoas ?? []);
  const [pessoa, setPessoa] = useState("");
  const [link, setLink] = useState(ev?.link ?? "");
  const [onde, setOnde] = useState(ev?.local ?? "");
  const [desc, setDesc] = useState(ev?.descricao ?? "");
  const [lst, setLst] = useState(t?.lista ?? "");
  const [prio, setPrio] = useState(t?.prioridade ?? 0);
  const [feita, setFeita] = useState(!!t?.feita);
  const rep0 = ev?.rep ?? null;
  const diaAtual = () => dn(dia) ?? v0.dia ?? H;
  const [repSel, setRepSel] = useState<Pronta>(pronta(rep0, v0.dia ?? H));
  const [freq, setFreq] = useState<Rep["freq"]>(rep0?.freq || "semana");
  const [cada, setCada] = useState(rep0?.cada || 1);
  const [dias, setDias] = useState<Set<number>>(new Set(rep0?.dias?.length ? rep0.dias : [sem(d0 ?? v0.dia ?? H)]));
  const [fimRep, setFimRep] = useState<"nunca" | "ate" | "vezes">(rep0?.vezes ? "vezes" : rep0?.ate ? "ate" : "nunca");
  const [ate, setAte] = useState(rep0?.ate || isoDe((v0.dia ?? H) + 28));
  const [vezes, setVezes] = useState(rep0?.vezes || 10);
  const [anexos, setAnexos] = useState<Array<{ nome: string; caminho?: string; arquivo?: File; tam?: number }>>(() => (ev ?? t)?.anexos.map((c) => ({ nome: nomeDoAnexo(c, id!), caminho: c })) ?? []);
  const arq = useRef<HTMLInputElement>(null);
  const tam = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  const nomeRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nomeRef.current?.focus();
    if (!existe) nomeRef.current?.select();
  }, [existe]);

  const prop = ev && (ev.proposta || ev.proposto) ? "aguarda" : null;
  const onde_ = prop ? "proposta" : ev ? deOnde(ev, cal) : deOnde({ origem: "local", agenda: cal } as Evento, cal);
  const conf = ev?.conflito ? A.conflitos.find((c) => c.id === ev.conflito) : undefined;
  const dA = diaAtual();
  const pdA = partes(dA);

  const repDe = (): Rep | null => {
    const d = diaAtual();
    if (repSel === "dia") return { freq: "dia", cada: 1 };
    if (repSel === "uteis") return { freq: "semana", cada: 1, dias: [0, 1, 2, 3, 4] };
    if (repSel === "semana") return { freq: "semana", cada: 1, dias: [sem(d)] };
    if (repSel === "mes") return { freq: "mes", cada: 1 };
    if (repSel === "ano") return { freq: "ano", cada: 1 };
    if (repSel !== "custom") return null;
    const rp: Rep = { freq, cada: Math.max(1, Math.min(99, cada || 1)) };
    if (freq === "semana") rp.dias = [...(dias.size ? dias : new Set([sem(d)]))].sort((a, b) => a - b);
    if (fimRep === "ate") rp.ate = dn(ate) ? ate : isoDe(d + 28);
    if (fimRep === "vezes") rp.vezes = Math.max(1, vezes || 1);
    return rp;
  };
  const maisPessoa = () => {
    const txt = pessoa.trim();
    if (!txt) return null;
    const l = [...pessoas];
    txt
      .split(/[,;]/)
      .map((y) => y.trim())
      .filter(Boolean)
      .forEach((y) => {
        if (!l.some((p) => p.toLowerCase() === y.toLowerCase())) l.push(y);
      });
    setPessoas(l);
    setPessoa("");
    return l;
  };

  const salvar = async () => {
    const ps = maisPessoa() ?? pessoas;
    const n = nome.trim();
    const d = dn(dia);
    const hi = emH(ini);
    const hf0 = emH(fim);
    if (!n) {
      nomeRef.current?.focus();
      return avisar("Dê um título para salvar.");
    }
    if (tipo === "evento" && (d === null || hi === null)) return avisar("Um evento precisa de dia e de horário.");
    if (hi !== null && hf0 !== null && hf0 <= hi) return avisar("O fim precisa ser depois do começo.");
    const hf = hi === null ? null : hf0 !== null && hf0 > hi ? hf0 : hi + (tipo === "evento" ? 1 : 0.5);
    const mantidos = anexos.filter((a) => a.caminho).map((a) => a.caminho!);
    const novos = anexos.filter((a) => a.arquivo).map((a) => a.arquivo!);
    if (tipo === "evento") {
      const campos = { anexos: mantidos, titulo: n, data: isoDe(d!), ini: hi!, fim: hf!, agenda: cal, local: onde.trim(), link: link.trim(), pessoas: ps, descricao: desc.trim(), rep: repDe() };
      if (ev && rep0) {
        // uma série: pergunta o alcance; "todos" anda a série o mesmo tanto que você mudou o dia da ocorrência
        aoFechar();
        const e = await perguntarEscopo(n);
        if (!e) return;
        mudarEvento(ev.id, campos, { escopo: e, de: ocorr ?? d0 });
        void anexar("evento", ev.id, novos);
        avisoMudou(n, d, hi, hf, { serie: true, escopo: e, ev: evento(ev.id) ?? ev });
        return;
      }
      if (ev) mudarEvento(ev.id, campos);
      void anexar("evento", ev ? ev.id : criarEvento(campos), novos);
      aoFechar();
      avisoMudou(n, d, hi, hf, { serie: !!campos.rep, ev: ev ?? ({ ...campos, origem: "local" } as unknown as Evento) });
      return;
    }
    const camposT = { titulo: n, lista: lst || null, prioridade: prio, data: d === null ? null : isoDe(d), hora: hi === null ? null : hh(hi), fim: hf === null ? null : hh(hf) };
    if (t) {
      mudarTarefa(t.id, { ...camposT, ...(json(mantidos) !== json(t.anexos) ? { anexos: mantidos } : {}) });
      if (feita !== t.feita) concluir(t.id);
    }
    void anexar("tarefa", t ? t.id : criarTarefa(camposT), novos);
    aoFechar();
    avisoMudou(n, d, hi, hf);
  };
  const excluir = async () => {
    aoFechar();
    if (ev) {
      const sufixo = deOnde(ev) === "google" ? " do Google Agenda" : "";
      let e = "todos";
      if (rep0) {
        const r = await perguntarEscopo(ev.titulo, "Excluir");
        if (!r) return;
        e = r;
      }
      const x = removerEvento(ev.id, { escopo: e, de: ocorr ?? d0 });
      if (e !== "todos") return avisar(<>Evento <b>{ev.titulo}</b> excluído{e === "este" ? " (só este)" : " (este e os seguintes)"}{sufixo}.</>, { duracao: 6000 });
      if (x) {
        aoExcluirEvento(x);
        desfazer.current = x;
      }
      avisar(
        <>
          Evento <b>{ev.titulo}</b> excluído{rep0 ? " (a série inteira)" : ""}
          {sufixo}.{" "}
          <button
            className="btn p nu"
            data-volta-ev=""
            onClick={() => {
              if (desfazer.current) devolverEvento(desfazer.current);
              desfazer.current = null;
            }}
          >
            Desfazer
          </button>
        </>,
        { duracao: 6000 },
      );
      return;
    }
    if (t) {
      mudarTarefa(t.id, { descartada: true });
      avisar(
        <>
          Tarefa <b>{t.titulo}</b> excluída.
        </>,
      );
    }
  };
  const tecla = (e: KeyboardEvent) => {
    const alvo = e.target as HTMLElement;
    if (e.key !== "Enter" || ["TEXTAREA", "SELECT", "BUTTON"].includes(alvo.tagName)) return;
    e.preventDefault();
    if (alvo.id === "agd-jc-pessoa" && pessoa.trim()) {
      maisPessoa();
      return;
    }
    void salvar();
  };
  const linkOk = /^https?:\/\//i.test(link.trim());
  const titulo = (
    <span className="agd-jc-tipo" id="agd-jc-tipo">
      {tipo === "evento" ? (
        <>
          <Ic n="calendar" />
          {existe ? "Evento" : "Novo evento"}
          <span className={onde_ === "proposta" ? "rotulo marca" : "rotulo"}>{ROTULO_DE[onde_]}</span>
          {ev?.pendente ? (
            <span className="rotulo atencao" title="Esperando o Claude confirmar no Google Agenda">
              pendente
            </span>
          ) : null}
        </>
      ) : (
        <>
          <Ic n="calcheck" />
          {existe ? "Tarefa" : "Nova tarefa"}
          <span className="rotulo">LifeOS</span>
        </>
      )}
    </span>
  );
  return (
    <Janela
      aberta
      titulo={titulo}
      aoFechar={aoFechar}
      rodape={
        <>
          {existe ? (
            <button className="btn perigo" id="agd-jc-excluir" onClick={() => void excluir()}>
              <Ic n="trash" />
              Excluir
            </button>
          ) : null}
          <span style={{ marginLeft: "auto" }} />
          <button className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn pri" id="agd-jc-ok" onClick={() => void salvar()}>
            {existe ? "Salvar" : "Criar"}
          </button>
        </>
      }
    >
      <div className="agd-jc" id="agd-jc" data-tipo={tipo} onKeyDown={tecla}>
        {existe ? null : (
          <div className="seg" id="agd-jc-seg">
            <button type="button" className={tipo === "evento" ? "on" : undefined} onClick={() => (setTipo("evento"), nomeRef.current?.focus())}>
              <Ic n="calendar" />
              Evento
            </button>
            <button type="button" className={tipo === "tarefa" ? "on" : undefined} onClick={() => (setTipo("tarefa"), nomeRef.current?.focus())}>
              <Ic n="calcheck" />
              Tarefa
            </button>
          </div>
        )}
        <input className="entrada agd-jc-nome" id="agd-jc-nome" ref={nomeRef} placeholder="Adicionar título" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} />
        <div className="agd-jc-l">
          <Ic n="clock" />
          <input className="entrada" type="date" id="agd-jc-dia" value={dia} title="Dia" onChange={(e) => setDia(e.target.value)} />
          <input
            className="entrada"
            type="time"
            id="agd-jc-ini"
            step={900}
            value={ini}
            title="Começa"
            onChange={(e) => {
              const a = emH(e.target.value);
              // num evento, mudar o começo empurra o fim junto (mantém a duração)
              if (tipo === "evento" && a !== null && emH(ini) !== null && emH(fim) !== null) setFim(hh(Math.min(23.75, a + (emH(fim)! - emH(ini)!))));
              setIni(e.target.value);
            }}
          />
          <span className="suave">–</span>
          <input className="entrada" type="time" id="agd-jc-fim" step={900} value={fim} title="Termina" onChange={(e) => setFim(e.target.value)} />
        </div>
        <div className="agd-jc-so" data-so="evento" hidden={tipo !== "evento"}>
          <div className="agd-jc-l">
            <Ic n="repetir" />
            <select className="entrada" id="agd-jc-rep" title="Repetição" value={repSel} onChange={(e) => setRepSel(e.target.value as Pronta)}>
              <option value="">Não se repete</option>
              <option value="dia">Todo dia</option>
              <option value="uteis">Dias úteis (segunda a sexta)</option>
              <option value="semana">Toda semana, {SEMANA_CHEIA[sem(dA)]}</option>
              <option value="mes">Todo mês, no dia {pdA.dia}</option>
              <option value="ano">
                Todo ano, em {pdA.dia} de {MES_CHEIO[pdA.mes]}
              </option>
              <option value="custom">Personalizar…</option>
            </select>
          </div>
          <div className="agd-jc-custom" id="agd-jc-custom" hidden={repSel !== "custom"}>
            <div className="agd-jc-l">
              <span className="suave">Repetir a cada</span>
              <input className="entrada" type="number" id="agd-jc-cada" min={1} max={99} value={cada} onChange={(e) => setCada(+e.target.value)} />
              <select className="entrada" id="agd-jc-freq" value={freq} onChange={(e) => setFreq(e.target.value as Rep["freq"])}>
                <option value="dia">dia(s)</option>
                <option value="semana">semana(s)</option>
                <option value="mes">mês(es)</option>
                <option value="ano">ano(s)</option>
              </select>
            </div>
            <div className="agd-jc-l" hidden={freq !== "semana"}>
              <span className="suave">Nos dias</span>
              <span className="agd-jc-dias">
                {DIAS.map((x, k) => (
                  <button
                    key={k}
                    type="button"
                    className={dias.has(k) ? "on" : undefined}
                    aria-pressed={dias.has(k)}
                    title={SEMANA_CHEIA[k]}
                    onClick={() => {
                      const n = new Set(dias);
                      if (n.has(k)) {
                        if (n.size > 1) n.delete(k);
                      } else n.add(k);
                      setDias(n);
                    }}
                  >
                    {x.charAt(0).toUpperCase()}
                  </button>
                ))}
              </span>
            </div>
            <div className="agd-jc-l">
              <span className="suave">Termina</span>
              <select className="entrada" id="agd-jc-fimrep" value={fimRep} onChange={(e) => setFimRep(e.target.value as typeof fimRep)}>
                <option value="nunca">nunca</option>
                <option value="ate">em uma data</option>
                <option value="vezes">depois de N vezes</option>
              </select>
              <input className="entrada" type="date" value={ate} hidden={fimRep !== "ate"} onChange={(e) => setAte(e.target.value)} />
              <input className="entrada" type="number" min={1} max={365} value={vezes} hidden={fimRep !== "vezes"} onChange={(e) => setVezes(+e.target.value)} />
            </div>
          </div>
          <div className="agd-jc-l">
            <Ic n="calendar" />
            <i className="agd-bola" style={dc(corDaAgenda(cal))} />
            <select className="entrada" id="agd-jc-cal" title="Agenda (a cor do evento vem dela)" value={cal} onChange={(e) => setCal(e.target.value)}>
              {A.agendas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="agd-jc-l alto">
            <Ic n="users" />
            <div className="agd-jc-pessoas">
              <span>
                {pessoas.map((p, k) => (
                  <span key={p} className="agd-jc-p">
                    {p}
                    <button type="button" title={`Tirar ${p}`} onClick={() => setPessoas(pessoas.filter((_, j) => j !== k))}>
                      <Ic n="x" />
                    </button>
                  </span>
                ))}
              </span>
              <input className="entrada" id="agd-jc-pessoa" placeholder="Adicionar pessoas (nome ou e-mail) e Enter" autoComplete="off" value={pessoa} onChange={(e) => setPessoa(e.target.value)} />
            </div>
          </div>
          <div className="agd-jc-l">
            <Ic n="link" />
            <input className="entrada" id="agd-jc-link" placeholder="Adicionar link (videochamada, documento)" autoComplete="off" value={link} onChange={(e) => setLink(e.target.value)} />
            {linkOk ? (
              <a className="btn p" id="agd-jc-abrir" href={link.trim()} target="_blank" rel="noopener noreferrer">
                <Ic n="external" />
                Abrir
              </a>
            ) : null}
          </div>
          <div className="agd-jc-l">
            <Ic n="pin" />
            <input className="entrada" id="agd-jc-onde" placeholder="Adicionar local" autoComplete="off" value={onde} onChange={(e) => setOnde(e.target.value)} />
          </div>
          <div className="agd-jc-l alto">
            <Ic n="doc" />
            <textarea className="entrada" id="agd-jc-desc" rows={3} placeholder="Adicionar descrição" value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
        </div>
        <div className="agd-jc-so" data-so="tarefa" hidden={tipo !== "tarefa"}>
          <div className="agd-jc-l">
            <Ic n="list" />
            <i className="agd-bola" style={dc(corDaLista(lst || null))} />
            <select className="entrada" id="agd-jc-lista" title="Lista de tarefas (a cor vem dela)" value={lst} onChange={(e) => setLst(e.target.value)}>
              <option value="">Caixa de entrada (sem lista)</option>
              {A.listas.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="agd-jc-l">
            <Ic n="flag" />
            <select className="entrada" id="agd-jc-prio" title="Prioridade" value={prio} onChange={(e) => setPrio(+e.target.value)}>
              {[0, 1, 2, 3].map((k) => (
                <option key={k} value={k}>
                  {PRIORIDADES[k]![0]}
                </option>
              ))}
            </select>
            {t ? (
              <label className="agd-jc-feita">
                <input type="checkbox" id="agd-jc-feita" checked={feita} onChange={(e) => setFeita(e.target.checked)} />
                Concluída
              </label>
            ) : null}
          </div>
          {t ? (
            <a
              className="p"
              href={`#/agenda/item/${encodeURIComponent(t.id)}`}
              onClick={(e) => {
                e.preventDefault();
                aoFechar();
                ir("agenda/item/" + t.id);
              }}
            >
              <Ic n="calcheck" /> Abrir nas Tarefas (subtarefas, descrição, pedir ao Claude)
            </a>
          ) : null}
        </div>
        <div className="agd-jc-l alto">
          <Ic n="fileup" />
          <div className="agd-jc-pessoas">
            <span id="agd-jc-anexos">
              {anexos.map((a, k) => (
                <span key={a.nome + k} className="agd-jc-p">
                  <Ic n="file" />
                  {a.nome}
                  {a.tam ? <small>{tam(a.tam)}</small> : null}
                  <button type="button" title={`Tirar ${a.nome}`} onClick={() => setAnexos(anexos.filter((_, j) => j !== k))}>
                    <Ic n="x" />
                  </button>
                </span>
              ))}
            </span>
            <span>
              <button type="button" className="btn p" id="agd-jc-anexar" onClick={() => arq.current?.click()}>
                <Ic n="plus" />
                Anexar arquivo
              </button>
              <input
                type="file"
                id="agd-jc-arq"
                ref={arq}
                multiple
                hidden
                onChange={(e) => {
                  const l = [...anexos];
                  for (const f of e.target.files ?? []) if (!l.some((a) => a.nome === f.name && a.tam === f.size)) l.push({ nome: f.name, tam: f.size, arquivo: f });
                  e.target.value = "";
                  setAnexos(l);
                }}
              />
            </span>
          </div>
        </div>
        {ev?.nota ? (
          <p className="agd-ev-nota">
            <Ic n="sparkle" />
            {ev.nota}
          </p>
        ) : null}
        {conf ? <CartaoDoConflito c={conf} aoAgir={aoFechar} /> : null}
        {prop ? (
          <section className="agd-claude">
            <h4>
              <Ic n="sparkle" />
              Proposta do Claude
            </h4>
            <p className="p suave">O bloco espera o seu ok para ir ao Google Agenda.</p>
            <div className="linha-flex">
              <a className="btn p" href={ev?.proposta ? "#/memoria/triagem" : "#/aprovacoes"} onClick={aoFechar}>
                Revisar
              </a>
              <button
                className="btn p ok"
                id="agd-jc-aprova"
                onClick={() => {
                  aceitarProposta(ev!.id);
                  aoFechar();
                  avisar("Aprovado: a proposta virou um evento.");
                }}
              >
                <Ic n="check" />
                Aprovar
              </button>
            </div>
          </section>
        ) : null}
        <p className="p suave" id="agd-jc-sinc">
          {tipo === "evento"
            ? `${SINC_DE[onde_]}${rep0 && existe ? " Este evento se repete: ao salvar ou excluir, você escolhe se vale só para este, para este e os seguintes ou para todos." : ""}`
            : "Tarefa do LifeOS: entra no calendário quando tem dia; com horário, vira um bloco na grade."}
        </p>
      </div>
    </Janela>
  );
}

/** Mudar ou excluir um evento que se repete pergunta o alcance, como o Google: só este, este e os seguintes, todos. */
export function PerguntaDoEscopo({ nome, verbo, aoEscolher }: { nome: string; verbo: string; aoEscolher: (e: string | null) => void }) {
  return (
    <Janela
      aberta
      titulo={
        <span className="agd-jc-tipo">
          <Ic n="repetir" />
          {verbo} um evento que se repete
        </span>
      }
      aoFechar={() => aoEscolher(null)}
      rodape={
        <button className="btn" onClick={() => aoEscolher(null)}>
          Cancelar
        </button>
      }
    >
      <div className="pilha agd-escopo-corpo">
        <p className="p">
          <b>{nome}</b> faz parte de uma série. A mudança vale para:
        </p>
        <div className="pilha agd-escopo">
          {(
            [
              ["este", "Só este"],
              ["seguintes", "Este e os seguintes"],
              ["todos", "Todos"],
            ] as const
          ).map(([k, n], z) => (
            <button key={k} className={z === 0 ? "btn pri" : "btn"} data-escopo={k} autoFocus={z === 0} onClick={() => aoEscolher(k)}>
              {n}
            </button>
          ))}
        </div>
      </div>
    </Janela>
  );
}

const corLivre = (usadas: string[]) => CORES.find(([, c]) => !usadas.includes(c))?.[1] || CORES[0]![1];

export function JanelaAgenda({ aoFechar }: { aoFechar: () => void }) {
  const avisar = useAvisos();
  const [nome, setNome] = useState("");
  const [cor, setCor] = useState(() => corLivre(A.agendas.map((c) => c.cor)));
  const ok = () => {
    const n = nome.trim();
    if (!n) return;
    const c = criarAgenda(n, cor);
    if (!c)
      return avisar(
        <>
          Já existe uma agenda chamada <b>{n}</b>.
        </>,
      );
    aoFechar();
    avisar(
      <>
        Agenda <b>{c.nome}</b> criada.
      </>,
    );
  };
  return (
    <Janela
      aberta
      titulo={
        <span className="agd-jc-tipo">
          <Ic n="plus" />
          Nova agenda de eventos
        </span>
      }
      aoFechar={aoFechar}
      rodape={
        <>
          <button className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn pri" id="agd-na-ok" onClick={ok}>
            Criar a agenda
          </button>
        </>
      }
    >
      <div className="pilha agd-nl">
        <label className="pilha">
          <span className="neg">Nome</span>
          <input className="entrada" id="agd-na-nome" placeholder="Ex.: Família, Faculdade, Viagens" autoComplete="off" autoFocus value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), ok())} />
        </label>
        <div className="pilha">
          <span className="neg">Cor</span>
          <Cores sel={cor} aoEscolher={setCor} />
        </div>
        <p className="p suave">Agenda é só para eventos e sincroniza com o Google Agenda. Tarefas ficam nas listas de tarefas.</p>
      </div>
    </Janela>
  );
}

export function JanelaLista({ lista: d, aoFechar }: { lista: Lista | null; aoFechar: () => void }) {
  const avisar = useAvisos();
  const [nome, setNome] = useState(d?.nome ?? "");
  const [cor, setCor] = useState(() => d?.cor ?? corLivre(A.listas.map((x) => x.cor)));
  const ok = () => {
    const n = nome.trim();
    if (!n) return;
    const r = d ? editarLista(d.id, { nome: n, cor }) : criarLista(n, cor);
    if (!r)
      return avisar(
        <>
          Já existe uma lista chamada <b>{n}</b>.
        </>,
      );
    aoFechar();
    if (d) avisar("Lista atualizada.");
    else {
      avisar(
        <>
          Lista <b>{r.nome}</b> criada. Arraste tarefas para ela ou escreva <code>~{r.nome.toLowerCase()}</code> ao adicionar.
        </>,
      );
      ir("agenda/lista/" + r.id);
    }
  };
  return (
    <Janela
      aberta
      titulo={
        <span className="agd-jc-tipo">
          <Ic n={d ? "pencil" : "plus"} />
          {d ? "Editar a lista" : "Nova lista"}
        </span>
      }
      aoFechar={aoFechar}
      rodape={
        <>
          <button className="btn" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn pri" id="agd-nl-ok" onClick={ok}>
            {d ? "Salvar" : "Criar a lista"}
          </button>
        </>
      }
    >
      <div className="pilha agd-nl">
        <label className="pilha">
          <span className="neg">Nome</span>
          <input className="entrada" id="agd-nl-nome" placeholder="Ex.: Mudança, Viagem, Faculdade" autoComplete="off" autoFocus value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), ok())} />
        </label>
        <div className="pilha">
          <span className="neg">Cor</span>
          <Cores sel={cor} aoEscolher={setCor} />
        </div>
        <p className="p suave">{d ? "O nome e a cor mudam em todo o LifeOS." : "Cada lista é um domínio da sua vida: aparece aqui, na lente do LifeOS e para mover tarefas."}</p>
      </div>
    </Janela>
  );
}
