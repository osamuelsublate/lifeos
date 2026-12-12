// Configurações (onda 7.5), no molde do Settings: o menu lateral das nove seções e, à direita, formulários simples.
// Cada seção lê da ponte e grava de forma otimista: a tela muda na hora e, se a ponte recusar, volta ao que era e diz
// por quê num aviso. Rotas: `config` (Geral) e `config/<seção>`. Os ids, as classes e os `data-tour` são os de sempre
// (os tours e os testes dependem deles).
import { Janela, useAvisos } from "@lifeos/ui";
import { useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";
import type { PropsDaArea } from "../../rotas.ts";
import { Ic, ha } from "../entregas/comum.tsx";
import { listaDeRotinas, useTrabalho, type Qualquer } from "../entregas/trabalho.ts";
import "./config.css";
import * as cfg from "./dados.ts";

export const SECOES: Array<[string, string, string]> = [
  ["geral", "Geral", "gear"],
  ["aparencia", "Aparência", "sol"],
  ["conectores", "Conectores", "link"],
  ["permissoes", "Permissões", "shield"],
  ["modelos", "Modelos e roteamento", "shuffle"],
  ["uso", "Uso do plano", "coins"],
  ["notificacoes", "Notificações", "bell"],
  ["servidor", "Servidor local", "terminal"],
  ["perigo", "Zona de perigo", "flag"],
];
const GRUPOS: Array<[string, string[]]> = [
  ["Você", ["geral", "aparencia", "notificacoes"]],
  ["O que o Claude pode", ["conectores", "permissoes", "modelos", "uso"]],
  ["Sistema", ["servidor", "perigo"]],
];
const IDIOMAS: Array<[string, string]> = [["pt-BR", "Português (Brasil)"], ["pt-PT", "Português (Portugal)"], ["en", "English"], ["es", "Español"]];
const MODELOS: Array<[string, string]> = [["haiku", "Haiku"], ["sonnet", "Sonnet"], ["opus", "Opus"], ["fable", "Fable"]];
const ESFORCOS: Array<[string, string]> = [["", "o de quem disparou"], ["low", "baixo"], ["medium", "médio"], ["high", "alto"], ["max", "máximo"]];
const AVISOS: Array<[string, string, string]> = [
  ["aprovacao", "Aprovação esperando você", "O Claude parou e precisa do seu ok"],
  ["problema", "Execução falhou", "Inclui o motivo e o link dos registros"],
  ["teto", "Semana do plano passou do aviso", "Uma vez por semana do plano"],
  ["rotina", "Rotina terminou", "Uma linha por rotina"],
  ["recomendacao", "Recomendação nova", "Quando o Claude achar onde economizar"],
  ["resumo", "Resumo do dia", "Pela rotina do resumo"],
];
const PERM: Array<[string, string]> = [["livre", "Livre"], ["aprova", "Pede aprovação"], ["bloq", "Bloqueado"]];
const LISTA_DA: Record<string, "allow" | "ask" | "deny"> = { livre: "allow", aprova: "ask", bloq: "deny" };
const PALAVRA: Record<string, string> = { "apagar-dados": "apagar", demonstracao: "recomeçar", "trocar-cofre": "trocar" };

const temaAtual = () => (document.documentElement.dataset.tema === "claro" ? "claro" : "escuro");
const recarregar = (ms: number) => setTimeout(() => location.reload(), ms);
const nomeDoModelo = (v: string) => MODELOS.find((m) => m[0] === v)?.[1] || v;

function Opcoes({ lista }: { lista: Array<[string, string]> }) {
  return (
    <>
      {lista.map(([k, n]) => (
        <option key={k} value={k}>
          {n}
        </option>
      ))}
    </>
  );
}

function Chave({ on, rot, tour, aoMudar }: { on: boolean; rot: string; tour?: string; aoMudar: () => void }) {
  return (
    <button type="button" className={on ? "cfg-chave on" : "cfg-chave"} data-tour={tour ? `cfg.${tour}` : undefined} role="switch" aria-checked={on} title={rot} onClick={aoMudar}>
      <i />
    </button>
  );
}

function Campo({ rot, dica, tour, children }: { rot: ReactNode; dica?: ReactNode; tour?: string; children: ReactNode }) {
  return (
    <div className="cfg-campo" data-tour={tour ? `cfg.${tour}` : undefined}>
      <div>
        <label>{rot}</label>
        {dica ? <p className="p suave">{dica}</p> : null}
      </div>
      <div className="cfg-ctrl">{children}</div>
    </div>
  );
}

/** A janela de confirmação. Com `palavra`, o botão só acende com ela digitada (a Zona de perigo). */
interface Confirmacao {
  tit: string;
  txt: ReactNode;
  botao: string;
  palavra?: string;
  extra?: (ref: { pasta: string; comeco: string }, mudar: (p: Partial<{ pasta: string; comeco: string }>) => void) => ReactNode;
  feito: (palavra: string, extra: { pasta: string; comeco: string }) => Promise<void> | void;
}
function JanelaDeConfirmar({ c, aoFechar, aoErro }: { c: Confirmacao; aoFechar: () => void; aoErro: (e: unknown) => void }) {
  const [txt, setTxt] = useState("");
  const [fazendo, setFazendo] = useState(false);
  const [extra, setExtra] = useState({ pasta: "", comeco: "vazio" });
  const pronto = !c.palavra || txt.trim().toLocaleLowerCase("pt-BR") === c.palavra;
  const ok = async () => {
    if (!pronto || fazendo) return;
    if (!c.palavra) {
      aoFechar();
      void c.feito("", extra);
      return;
    }
    setFazendo(true);
    try {
      await c.feito(txt, extra);
      aoFechar();
    } catch (e) {
      setFazendo(false);
      aoErro(e);
    }
  };
  return (
    <Janela
      aberta
      aoFechar={aoFechar}
      titulo={
        <>
          <Ic n="flag" className="st perigo" />
          {c.tit}
        </>
      }
      rodape={
        <>
          <button type="button" className="btn" data-fechar="" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="button" className="btn perigo" id="cfg-conf" disabled={!pronto || fazendo} onClick={ok}>
            {fazendo ? (
              <>
                <Ic n="giro" className="st gira" />
                Fazendo…
              </>
            ) : (
              c.botao
            )}
          </button>
        </>
      }
    >
      <p>{c.txt}</p>
      {c.extra?.(extra, (p) => setExtra((x) => ({ ...x, ...p })))}
      {c.palavra ? (
        <>
          <label className="p suave" htmlFor="cfg-palavra" style={{ display: "block", marginTop: 12 }}>
            Para confirmar, digite <b>{c.palavra}</b>:
          </label>
          <input className="entrada" id="cfg-palavra" autoComplete="off" spellCheck={false} autoFocus value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void ok()} />
        </>
      ) : null}
    </Janela>
  );
}

/** A janela "Nova regra de roteamento". */
function JanelaDaRegra({ alvos, aoFechar, aoCriar }: { alvos: string[]; aoFechar: () => void; aoCriar: (r: { alvo: string; modelo: string; esforco?: string }) => void }) {
  const [alvo, setAlvo] = useState("");
  const [modelo, setModelo] = useState("sonnet");
  const [esforco, setEsforco] = useState("");
  const criar = () => {
    const t = alvo.trim();
    if (!t) return;
    aoFechar();
    aoCriar({ alvo: t, modelo, ...(esforco ? { esforco } : {}) });
  };
  return (
    <Janela
      aberta
      aoFechar={aoFechar}
      titulo={
        <>
          <Ic n="shuffle" />
          Nova regra de roteamento
        </>
      }
      rodape={
        <>
          <button type="button" className="btn" data-fechar="" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="button" className="btn pri" id="cfg-rn-ok" onClick={criar}>
            Criar regra
          </button>
        </>
      }
    >
      <label className="p suave" htmlFor="cfg-rn-t">
        Skill (/nome) ou id da rotina
      </label>
      <input className="entrada" id="cfg-rn-t" list="cfg-rn-lista" placeholder="Ex.: /diario ou resumo-do-dia" autoFocus value={alvo} onChange={(e) => setAlvo(e.target.value)} />
      <datalist id="cfg-rn-lista">
        {alvos.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <div className="cfg-duas">
        <div>
          <label className="p suave">Modelo</label>
          <select className="entrada" id="cfg-rn-m" value={modelo} onChange={(e) => setModelo(e.target.value)}>
            <Opcoes lista={MODELOS} />
          </select>
        </div>
        <div>
          <label className="p suave">Esforço</label>
          <select className="entrada" id="cfg-rn-e" value={esforco} onChange={(e) => setEsforco(e.target.value)}>
            <Opcoes lista={ESFORCOS} />
          </select>
        </div>
      </div>
    </Janela>
  );
}

export function Configuracoes({ caminho, aoTitulo }: PropsDaArea) {
  useTrabalho();
  const avisar = useAvisos();
  const pedida = caminho.split("/")[1] ?? "";
  const sec = SECOES.some((s) => s[0] === pedida) ? pedida : "geral";
  const titulo = SECOES.find((s) => s[0] === sec)![1];
  const [D, setD] = useState<Qualquer>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [tema, setTema] = useState(temaAtual);
  const [conf, setConf] = useState<Confirmacao | null>(null);
  const [novaRegra, setNovaRegra] = useState(false);
  const [relendo, setRelendo] = useState(false);
  const [reindexando, setReindexando] = useState(false);
  // trocou de seção: o que estava na tela era da outra (zera já, antes de desenhar)
  const [secVista, setSecVista] = useState(sec);
  if (secVista !== sec) {
    setSecVista(sec);
    setD(null);
    setFalha(null);
  }
  const dRef = useRef<Qualquer>(null);
  dRef.current = secVista === sec ? D : null;
  const secRef = useRef(sec);
  secRef.current = sec;
  const menuRef = useRef<HTMLElement>(null);

  // a cada desenho: a casca volta o título a "LifeOS" quando a rota muda (depois do efeito da página)
  useEffect(() => aoTitulo([...(pedida ? [titulo] : []), "Configurações", "LifeOS"].join(" · ")));

  const erro = (e: unknown) => avisar(String((e as Error)?.message || "A ponte recusou."), { erro: true, duracao: 6000 });

  // ── ler a seção
  useEffect(() => {
    let vivo = true;
    setD(null);
    setFalha(null);
    (async () => {
      try {
        let v: Qualquer;
        if (sec === "conectores") v = await cfg.conectores();
        else if (sec === "servidor") {
          v = await cfg.servidor();
          cfg
            .motor()
            .then((m) => vivo && setD((d: Qualquer) => (d ? { ...d, claude: m?.claude || null } : d)))
            .catch(() => vivo && setD((d: Qualquer) => (d ? { ...d, claude: null } : d)));
        } else if (sec === "perigo") v = {};
        else v = await cfg.ler(sec, { fresco: true });
        if (vivo) setD((d: Qualquer) => (d?.claude !== undefined ? { ...v, claude: d.claude } : v));
      } catch (e) {
        if (vivo) setFalha((e as Error)?.message || "a ponte não respondeu");
      }
    })();
    // o menu, no celular, é uma faixa que rola: a seção aberta aparece
    const m = menuRef.current;
    const on = m?.querySelector<HTMLElement>(".on");
    if (m && on && m.scrollWidth > m.clientWidth) m.scrollLeft = on.offsetLeft - m.offsetLeft - 16;
    let relogio: ReturnType<typeof setInterval> | undefined;
    if (sec === "servidor")
      relogio = setInterval(async () => {
        try {
          const s = await cfg.servidor();
          if (vivo) setD((d: Qualquer) => (d ? { ...s, claude: d.claude } : d));
        } catch {
          /* fica o de antes */
        }
      }, 5000);
    // o uso do plano mudou na ponte: relê (se você não está mexendo na seção)
    let espera: ReturnType<typeof setTimeout> | undefined;
    const parar = ponte.em("muda", (ev) => {
      if (ev?.recurso !== "uso" || secRef.current !== "uso") return;
      clearTimeout(espera);
      espera = setTimeout(async () => {
        try {
          const v = await cfg.ler("uso", { fresco: true });
          if (vivo && secRef.current === "uso" && !document.querySelector("#cfg-corpo")?.contains(document.activeElement)) setD(v);
        } catch {
          /* fica */
        }
      }, 800);
    });
    return () => {
      vivo = false;
      clearInterval(relogio);
      clearTimeout(espera);
      parar();
    };
  }, [sec]);

  // o tema mudou (aqui, no topo ou no menu do perfil)
  useEffect(() => {
    const obs = new MutationObserver(() => setTema(temaAtual()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
    return () => obs.disconnect();
  }, []);

  /** Grava otimista: aplica, chama, e se a ponte recusar desfaz. */
  async function gravar(secao: string, campos: Record<string, unknown>, aplicar?: (d: Qualquer) => Qualquer, ok?: ReactNode) {
    const antes = dRef.current;
    if (aplicar) setD((d: Qualquer) => aplicar({ ...d }));
    try {
      const v = await cfg.gravar(secao, campos);
      if (secao === secRef.current) setD((d: Qualquer) => (d?.claude !== undefined ? { ...v, claude: d.claude } : v));
      else if (secRef.current === "geral" && secao === "notificacoes") setD((d: Qualquer) => ({ ...d, silencio: v.silencio })); // o silêncio mora em Notificações
      if (ok) avisar(ok);
      return v;
    } catch (e) {
      setD(antes);
      erro(e);
      return null;
    }
  }

  // ── as permissões: uma regra só fica numa lista
  const permissoesCom = (mudar: (l: { allow: string[]; ask: string[]; deny: string[] }) => void) => {
    const l = { allow: [...D.allow], ask: [...D.ask], deny: [...D.deny] };
    mudar(l);
    return l;
  };
  async function gravarPermissoes(l: { allow: string[]; ask: string[]; deny: string[] }, ok: ReactNode) {
    const antes = D;
    setD({ ...D, ...l });
    try {
      setD(await cfg.gravar("permissoes", l));
      avisar(ok);
      return true;
    } catch (e) {
      setD(antes);
      erro(e);
      return false;
    }
  }
  const tirarDasListas = (l: { allow: string[]; ask: string[]; deny: string[] }, r: string) => {
    for (const k of ["allow", "ask", "deny"] as const) l[k] = l[k].filter((y) => y !== r);
  };

  // ── os campos de texto gravam ao confirmar (Enter ou sair do campo), como o `change` nativo
  const aoConfirmarTexto = (e: FocusEvent<HTMLInputElement> | KeyboardEvent<HTMLInputElement>, fazer: (v: string, el: HTMLInputElement) => void) => {
    if ("key" in e && e.key !== "Enter") return;
    fazer(e.currentTarget.value.trim(), e.currentTarget);
  };
  const campoGeral = (k: string) => (v: string, el: HTMLInputElement | HTMLSelectElement) => {
    const antes = dRef.current?.[k];
    if (v === antes || (!v && k !== "fuso")) {
      if (!v) el.value = antes ?? "";
      return;
    }
    const nome = el instanceof HTMLSelectElement ? el.selectedOptions?.[0]?.textContent || v : v;
    void gravar(
      "geral",
      { [k]: v },
      (d) => ({ ...d, [k]: v }),
      k === "fuso" ? (
        <>
          Fuso: <b>{nome}</b>. As rotinas passam a rodar neste horário.
        </>
      ) : undefined,
    ).then((r) => {
      if (r && k === "fuso" && loja.estado) loja.estado.fuso = r.fuso;
    });
  };
  const aoMudarSilencio = () => {
    const ini = (document.querySelector('[data-sil="inicio"]') as HTMLInputElement | null)?.value || "";
    const fim = (document.querySelector('[data-sil="fim"]') as HTMLInputElement | null)?.value || "";
    if ((ini && !fim) || (!ini && fim)) return; // espera o outro campo
    const silencio = ini && fim ? { inicio: ini, fim } : null;
    void gravar(
      "notificacoes",
      { silencio },
      (d) => ({ ...d, silencio }),
      silencio ? (
        <>
          Silêncio das <b>{ini}</b> às <b>{fim}</b>
        </>
      ) : (
        "Sem horário de silêncio"
      ),
    );
  };
  const trocarTema = (k: string) => {
    if (temaAtual() !== k) document.getElementById("btn-tema")?.click();
  };

  const rotinas: Qualquer[] = listaDeRotinas();
  const skills = loja.skills;

  // ---------------------------------------------------------------- as seções
  const S: Record<string, () => ReactNode> = {
    geral: () => {
      const g = D;
      const fusos: Array<{ id: string; nome: string }> = (g.fusos || []).some((f: Qualquer) => f.id === g.fuso) ? g.fusos : [{ id: g.fuso, nome: g.fuso }, ...(g.fusos || [])];
      const salvarTudo = async () => {
        const campos = Object.fromEntries([...document.querySelectorAll<HTMLInputElement>("#cfg-corpo input[data-g]")].map((i) => [i.dataset.g, i.value.trim()]));
        const v = await gravar("geral", campos);
        if (v) avisar("Configurações gerais salvas");
      };
      return (
        <>
          <p className="suave cfg-intro">Como o LifeOS se apresenta e em que ritmo ele trabalha.</p>
          {g.avisoDoArquivo ? (
            <div className="aviso atencao" style={{ marginBottom: 16 }}>
              <Ic n="info" className="st atencao" />
              <div>{g.avisoDoArquivo}</div>
            </div>
          ) : null}
          <Campo rot="Nome do sistema" dica="Aparece nas mensagens e nas entregas." tour="geral.nome">
            <input className="entrada" data-g="nome" maxLength={40} defaultValue={g.nome} key={`nome:${g.nome}`} onBlur={(e) => aoConfirmarTexto(e, campoGeral("nome"))} onKeyDown={(e) => aoConfirmarTexto(e, campoGeral("nome"))} />
          </Campo>
          <Campo rot="Como o Claude te chama" dica="Usado nos resumos e nas entregas." tour="geral.chama">
            <input className="entrada" data-g="chama" maxLength={40} defaultValue={g.chama} key={`chama:${g.chama}`} onBlur={(e) => aoConfirmarTexto(e, campoGeral("chama"))} onKeyDown={(e) => aoConfirmarTexto(e, campoGeral("chama"))} />
          </Campo>
          <Campo rot="Idioma" dica="O idioma em que o Claude escreve notas, rascunhos e avisos." tour="geral.idioma">
            <select className="entrada" data-g="idioma" value={g.idioma} onChange={(e) => campoGeral("idioma")(e.target.value, e.target)}>
              <Opcoes lista={IDIOMAS} />
            </select>
          </Campo>
          <Campo rot="Fuso horário" dica={`As rotinas rodam neste horário, e o "hoje" do LifeOS é o deste fuso.${g.fusoDaVariavel ? " A variável LIFEOS_FUSO da ponte vence esta escolha quando a ponte reinicia." : ""}`} tour="geral.fuso">
            <select className="entrada" data-g="fuso" value={g.fuso} onChange={(e) => campoGeral("fuso")(e.target.value, e.target)}>
              <Opcoes lista={fusos.map((f) => [f.id, f.nome])} />
            </select>
          </Campo>
          <Campo rot="A semana começa na" dica="Vale para os gráficos e os resumos da semana." tour="geral.semana">
            <div className="seg" data-seg-g="semana">
              {["domingo", "segunda"].map((d) => (
                <button
                  type="button"
                  key={d}
                  className={g.semana === d ? "on" : undefined}
                  data-v={d}
                  onClick={() =>
                    g.semana !== d &&
                    void gravar(
                      "geral",
                      { semana: d },
                      (x) => ({ ...x, semana: d }),
                      <>
                        A semana começa na <b>{d}</b>
                      </>,
                    )
                  }
                >
                  {d}
                </button>
              ))}
            </div>
          </Campo>
          <Campo rot="Horário de silêncio" dica="Nesse intervalo o Claude trabalha, mas os avisos não saem fora da aba. Deixe vazio para não ter silêncio." tour="geral.silencio">
            <div className="linha-flex" key={`sil:${g.silencio?.inicio || ""}-${g.silencio?.fim || ""}`}>
              <input className="entrada cfg-hora" type="time" data-sil="inicio" defaultValue={g.silencio?.inicio || ""} onBlur={aoMudarSilencio} />
              <span className="suave">até</span>
              <input className="entrada cfg-hora" type="time" data-sil="fim" defaultValue={g.silencio?.fim || ""} onBlur={aoMudarSilencio} />
            </div>
          </Campo>
          <Campo rot="Pasta do LifeOS" dica="Onde ficam a memória, as skills e as rotinas. Para mudar, use “Trocar o cofre” na Zona de perigo." tour="geral.pasta">
            <div className="cmd-box">
              <code>{g.pasta}</code>
              <a className="btn-ic nu" href="#/memoria" title="Abrir a Memória">
                <Ic n="external" />
              </a>
            </div>
          </Campo>
          <div className="cfg-pe">
            <button type="button" className="btn pri" id="cfg-salvar" data-tour="cfg.geral.salvar" onClick={() => void salvarTudo()}>
              Salvar
            </button>
          </div>
        </>
      );
    },

    aparencia: () => (
      <>
        <p className="suave cfg-intro">Escolha o tema do painel. Ele também troca pelo botão de sol e lua no cabeçalho, ou pelo menu do perfil.</p>
        <div className="cfg-temas" data-tour="cfg.aparencia.temas">
          {(
            [
              ["claro", "Claro"],
              ["escuro", "Escuro"],
            ] as const
          ).map(([k, n]) => (
            <button type="button" key={k} className={tema === k ? "cfg-tema on" : "cfg-tema"} data-tema-k={k} aria-pressed={tema === k} onClick={() => trocarTema(k)}>
              <span className={`cfg-previa ${k}`} aria-hidden="true">
                <span className="b">
                  <i className="l" />
                  <i className="c" />
                  <i className="a" />
                </span>
                <span className="t">
                  <i />
                  <i />
                  <i className="on" />
                  <i />
                </span>
                <span className="k">
                  <span className="x">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="x l">
                    <i className="m" />
                    <i />
                  </span>
                </span>
              </span>
              <span className="cfg-tema-pe">
                <span className="cfg-radio" />
                <b>{n}</b>
                {tema === k ? <span className="rotulo marca direita">em uso</span> : null}
              </span>
            </button>
          ))}
        </div>
        <p className="p suave" style={{ marginTop: 12 }}>
          Na primeira visita o painel segue o tema do seu sistema. Depois que você escolhe, a escolha fica guardada neste navegador.
        </p>
        <h2 className="cfg-h">Cenas 3D</h2>
        <Campo rot="Movimento" dica="A esfera, o skyline dos hábitos, o pipeline e o grafo da memória giram sozinhos. Desligue para deixá-los parados (ainda dá para girar arrastando)." tour="aparencia.movimento">
          <Chave
            on={D.movimento !== false}
            rot="Movimento das cenas 3D"
            aoMudar={() => {
              const antes = D.movimento !== false;
              cfg.aplicarMovimento({ movimento: !antes });
              void gravar("aparencia", { movimento: !antes }, (d) => ({ ...d, movimento: !antes }), !antes ? "Cenas 3D em movimento" : "Cenas 3D paradas").then((v) => {
                if (!v) cfg.aplicarMovimento({ movimento: antes });
              });
            }}
          />
        </Campo>
        <p className="p suave">Se o seu sistema pede menos movimento, as cenas já ficam paradas.</p>
        <h2 className="cfg-h">Guia de estilo</h2>
        <Campo rot="Guia de estilo" dica="As cores, as fontes e os componentes do LifeOS nos dois temas: os mesmos que os apps novos usam." tour="aparencia.guia">
          <a className="btn" href="#/guia">
            <Ic n="book" />
            Abrir o guia de estilo
          </a>
        </Campo>
      </>
    ),

    conectores: () => {
      const l: Qualquer[] = D.conectores || [];
      const ligar = async (c: Qualquer) => {
        const antes = c.ligado;
        setD((d: Qualquer) => ({ ...d, conectores: d.conectores.map((x: Qualquer) => (x.id === c.id ? { ...x, ligado: !antes } : x)) }));
        try {
          const novo = await cfg.ligarConector(c.id, !antes);
          setD((d: Qualquer) => ({ ...d, conectores: d.conectores.map((x: Qualquer) => (x.id === c.id ? { ...x, ...novo } : x)) }));
          avisar(`${c.nome} ${(novo?.ligado ?? !antes) ? "ligado" : "desligado"}`);
        } catch (e) {
          setD((d: Qualquer) => ({ ...d, conectores: d.conectores.map((x: Qualquer) => (x.id === c.id ? { ...x, ligado: antes } : x)) }));
          erro(e);
        }
      };
      const reler = async () => {
        setRelendo(true);
        try {
          await cfg.relerConectores();
          setD(await cfg.conectores());
          avisar("Conectores relidos");
        } catch (e) {
          erro(e);
        } finally {
          setRelendo(false);
        }
      };
      return (
        <>
          <p className="suave cfg-intro">
            As portas do LifeOS para fora: de onde o Claude lê e por onde ele age. O que cada um pode fazer está em <a href="#/config/permissoes">Permissões</a>.
          </p>
          <div className="aviso marca" data-tour="cfg.conectores.orientacao" style={{ marginBottom: 16 }}>
            <Ic n="link" className="ins-ic-marca" />
            <div>
              <b>Conecte no claude.ai.</b>
              <div className="p suave">{D.orientacao || ""}</div>
            </div>
          </div>
          <div className="caixa">
            <div className="caixa-cab" data-tour="cfg.conectores.cab">
              {l.filter((c) => c.estado === "conectado").length} conectados{" "}
              <span className="suave p" style={{ fontWeight: 400 }}>
                de {l.length}
              </span>
              <button type="button" className="btn p direita" id="cfg-reler" disabled={relendo} onClick={() => void reler()}>
                <Ic n="refresh" />
                Reler os conectores
              </button>
            </div>
            {l.length ? (
              l.map((c, k) => {
                const [cls, txt] =
                  c.estado === "conectado"
                    ? ["sucesso", "conectado"]
                    : c.estado === "desligado"
                      ? ["", "desligado"]
                      : c.estado === "precisa_autorizar"
                        ? ["atencao", "precisa autorizar no claude.ai"]
                        : c.estado === "com_erro"
                          ? ["perigo", "com erro no claude.ai"]
                          : ["atencao", "ainda não visto pelo Claude"];
                return (
                  <div className="item cfg-con" data-con={c.id} key={c.id} data-tour={k === 0 ? "cfg.conectores.item" : undefined}>
                    <span className="cfg-con-ic">
                      <Ic n={c.recursos?.includes("email") ? "mail" : c.recursos?.includes("agenda") ? "calendar" : "link"} />
                    </span>
                    <div className="corpo">
                      <span className="tit">{c.nome}</span> <span className={c.tipo === "não oficial" ? "rotulo atencao" : "rotulo"}>{c.tipo}</span> <span className={`rotulo ${cls}`}>{txt}</span>
                      <div className="meta">
                        <span>{c.origem === "claude.ai" ? "da sua conta do Claude" : "do .mcp.json do cofre"}</span>
                        <span>{(c.ferramentas || []).length} ferramentas</span>
                      </div>
                      {c.permite?.length ? (
                        <div className="meta">
                          {c.permite.map((s: string) => (
                            <span className="cfg-escopo" key={s}>
                              <Ic n="check" />
                              {s}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="fim">
                      <Chave on={!!c.ligado} rot={(c.ligado ? "Desligar " : "Ligar ") + c.nome} tour={k === 0 ? "conectores.chave" : undefined} aoMudar={() => void ligar(c)} />
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="vazio">
                <Ic n="link" />
                <h3>Nenhum conector ainda</h3>
                <p>{D.orientacao || ""}</p>
              </div>
            )}
          </div>
          <p className="p suave" data-tour="cfg.conectores.tipos" style={{ marginTop: 12 }}>
            <b>oficial</b>: conector mantido pelo próprio serviço · <b>API</b>: usa a API pública com uma chave sua · <b>local</b>: roda no seu computador · <b>não oficial</b>: funciona, mas sem garantia.
          </p>
        </>
      );
    },

    permissoes: () => {
      const regra = (
        <div className="aviso marca" data-tour="cfg.permissoes.regra" style={{ marginBottom: 16 }}>
          <Ic n="shield" className="ins-ic-marca" />
          <div>
            <b>Regra de ouro: agir fora do LifeOS sempre passa por você.</b>
            <div className="p suave">
              Ler é livre. Enviar e criar pedem aprovação numa rotina, a menos que você libere. Pagar, publicar e mudar o próprio LifeOS pedem aprovação sempre e não podem ser liberados; o shell e as pastas do LifeOS ficam bloqueados.
            </div>
          </div>
        </div>
      );
      if (!D.legivel)
        return (
          <>
            {regra}
            <div className="aviso atencao">
              <Ic n="info" className="st atencao" />
              <div>{D.mensagem}</div>
            </div>
          </>
        );
      const prot = new Set<string>(D.protegidas || []);
      const linhas: Array<[string, string]> = [...D.deny.map((r: string) => [r, "bloq"]), ...D.ask.map((r: string) => [r, "aprova"]), ...D.allow.map((r: string) => [r, "livre"])];
      const mudar = (r: string, v: string) => {
        const l = permissoesCom((x) => {
          tirarDasListas(x, r);
          x[LISTA_DA[v]!].push(r);
        });
        void gravarPermissoes(
          l,
          <>
            <code>{r}</code> → <b>{PERM.find((p) => p[0] === v)![1].toLowerCase()}</b>
          </>,
        );
      };
      const tirar = (r: string) =>
        void gravarPermissoes(
          permissoesCom((x) => tirarDasListas(x, r)),
          <>
            Regra tirada: <code>{r}</code>
          </>,
        );
      const adicionar = async () => {
        const inp = document.getElementById("cfg-perm-r") as HTMLInputElement | null;
        const v = (document.getElementById("cfg-perm-v") as HTMLSelectElement | null)?.value || "aprova";
        const r = inp?.value.trim() || "";
        if (!r) return;
        const l = permissoesCom((x) => {
          tirarDasListas(x, r);
          x[LISTA_DA[v]!].push(r);
        });
        const ok = await gravarPermissoes(
          l,
          <>
            Regra nova: <code>{r}</code>
          </>,
        );
        const i = document.getElementById("cfg-perm-r") as HTMLInputElement | null;
        if (i) i.value = ok ? "" : r;
      };
      return (
        <>
          {regra}
          <div className="caixa cfg-rolagem" data-tour="cfg.permissoes.tabela">
            <table className="cfg-tabela cfg-perms">
              <thead>
                <tr>
                  <th>Regra (do .claude/settings.json)</th>
                  <th>O que o Claude faz</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {linhas.map(([r, v]) => (
                  <tr key={r}>
                    <th>
                      <code>{r}</code>
                    </th>
                    <td>
                      {prot.has(r) ? (
                        <span className="rotulo perigo" title="Proteção do LifeOS: não pode sair do bloqueio">
                          <Ic n="shield" />
                          sempre bloqueado
                        </span>
                      ) : (
                        <select className={`entrada cfg-sel ${v}`} data-perm={r} aria-label={r} value={v} onChange={(e) => mudar(r, e.target.value)}>
                          <Opcoes lista={PERM} />
                        </select>
                      )}
                    </td>
                    <td>
                      {prot.has(r) ? null : (
                        <button type="button" className="btn-ic nu" data-perm-x={r} title="Tirar a regra" onClick={() => tirar(r)}>
                          <Ic n="trash" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2 className="cfg-h">Uma regra nova</h2>
          <p className="p suave" style={{ marginBottom: 8 }}>
            O nome de uma ferramenta (<code>mcp__claude_ai_Gmail__create_draft</code>) ou uma regra com caminho (<code>Edit(/diario/**)</code>). O que pede aprovação sempre não fica livre.
          </p>
          <div className="linha-flex cfg-perm-nova" data-tour="cfg.permissoes.nova">
            <input className="entrada" id="cfg-perm-r" placeholder="Ex.: Edit(/leituras/**)" aria-label="A regra" onKeyDown={(e) => e.key === "Enter" && void adicionar()} />
            <select className="entrada" id="cfg-perm-v" aria-label="O que o Claude faz" defaultValue="aprova">
              <Opcoes lista={PERM} />
            </select>
            <button type="button" className="btn" id="cfg-perm-add" onClick={() => void adicionar()}>
              <Ic n="plus" />
              Adicionar
            </button>
          </div>
        </>
      );
    },

    modelos: () => {
      const m = D;
      const alvos: Array<[string, string]> = [...skills.map((s) => ["/" + String(s.nome).replace(/^\//, ""), "/" + String(s.nome).replace(/^\//, "")] as [string, string]), ...rotinas.map((r) => [r.id, `rotina: ${r.nome}`] as [string, string])];
      const nomeDo = (a: string) => alvos.find(([k]) => k === a)?.[1] || a;
      const regras: Qualquer[] = m.regras || [];
      const mudarRegra = (k: number, c: "modelo" | "esforco", valor: string) => {
        const novas = regras.map((r, i) => (i === k ? (c === "esforco" && !valor ? (({ esforco: _, ...x }) => x)(r) : { ...r, [c]: valor }) : r));
        const r = novas[k];
        void gravar(
          "modelos",
          { regras: novas },
          (d) => ({ ...d, regras: novas }),
          <>
            {r.alvo} agora usa{" "}
            <b>
              {nomeDoModelo(r.modelo)}
              {r.esforco ? " · " + (ESFORCOS.find((x) => x[0] === r.esforco)?.[1] || "") : ""}
            </b>
          </>,
        );
      };
      return (
        <>
          <p className="suave cfg-intro">Qual modelo o Claude usa em cada skill ou rotina. O modelo vai para a execução, nunca para a skill: sem regra, vale o de quem disparou (o do chat ou o da rotina).</p>
          <Campo rot="Modelo padrão do chat" dica="O modelo que o chat abre selecionado." tour="modelos.padrao">
            <select
              className="entrada"
              id="cfg-padrao"
              value={m.padrao}
              onChange={(e) => {
                const v = e.target.value;
                void gravar(
                  "modelos",
                  { padrao: v },
                  (d) => ({ ...d, padrao: v }),
                  <>
                    Modelo padrão do chat: <b>{nomeDoModelo(v)}</b>
                  </>,
                );
              }}
            >
              <Opcoes lista={MODELOS} />
            </select>
          </Campo>
          <Campo rot="Roteador" dica="Ligado: as regras abaixo valem. Desligado: cada execução usa o modelo de quem disparou." tour="modelos.roteador">
            <Chave on={!!m.roteador} rot="Roteador" aoMudar={() => void gravar("modelos", { roteador: !m.roteador }, (d) => ({ ...d, roteador: !m.roteador }), `Roteador ${!m.roteador ? "ligado" : "desligado"}`)} />
          </Campo>
          <h2 className="cfg-h">Regras de roteamento</h2>
          <div className="caixa cfg-rolagem" data-tour="cfg.modelos.regras">
            {regras.length ? (
              <table className="cfg-tabela">
                <thead>
                  <tr>
                    <th>Skill ou rotina</th>
                    <th>Modelo</th>
                    <th>Esforço</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {regras.map((r, k) => (
                    <tr key={`${r.alvo}:${k}`}>
                      <th>
                        <span>{nomeDo(r.alvo)}</span>
                        <small className="suave">{r.alvo}</small>
                      </th>
                      <td>
                        <span className="linha-flex">
                          <i className={`bolinha ${r.modelo}`} />
                          <select className="entrada cfg-sel" data-regra={`${k}:modelo`} aria-label={`Modelo para ${r.alvo}`} value={r.modelo} onChange={(e) => mudarRegra(k, "modelo", e.target.value)}>
                            <Opcoes lista={MODELOS} />
                          </select>
                        </span>
                      </td>
                      <td>
                        <select className="entrada cfg-sel" data-regra={`${k}:esforco`} aria-label={`Esforço para ${r.alvo}`} value={r.esforco || ""} onChange={(e) => mudarRegra(k, "esforco", e.target.value)}>
                          <Opcoes lista={ESFORCOS} />
                        </select>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-ic nu"
                          data-regra-x={k}
                          title="Remover a regra"
                          onClick={() => {
                            const novas = regras.filter((_, i) => i !== k);
                            void gravar("modelos", { regras: novas }, (d) => ({ ...d, regras: novas }), `Regra removida: ${r.alvo} volta para o modelo de quem disparou`);
                          }}
                        >
                          <Ic n="trash" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="item compacto suave">Nenhuma regra: cada execução usa o modelo de quem disparou.</div>
            )}
          </div>
          <div className="cfg-pe">
            <button type="button" className="btn" id="cfg-regra-nova" data-tour="cfg.modelos.nova" onClick={() => setNovaRegra(true)}>
              <Ic n="plus" />
              Nova regra
            </button>
            <a className="btn nu" data-tour="cfg.modelos.uso" href="#/insights">
              <Ic n="bars" />
              Ver o uso por modelo
            </a>
          </div>
          {novaRegra ? (
            <JanelaDaRegra
              alvos={alvos.map(([a]) => a)}
              aoFechar={() => setNovaRegra(false)}
              aoCriar={(regra) => {
                const novas = [...regras.filter((r) => r.alvo !== regra.alvo), regra];
                void gravar("modelos", { regras: novas }, (d) => ({ ...d, regras: novas }), "Regra criada");
              }}
            />
          ) : null}
        </>
      );
    },

    uso: () => {
      const u = D;
      const pl = u.limites || {};
      const semana = pl.semana?.pct;
      const aviso = Number(u.avisarEmPct) || 0;
      const fmt = (v: unknown) => String(Math.round((Number(v) || 0) * 10) / 10).replace(".", ",");
      const confirmar = (v0: string, el: HTMLInputElement) => {
        const v = Math.max(0, Math.min(100, Math.round(+v0 || 0)));
        const antes = dRef.current?.avisarEmPct;
        el.value = String(v);
        if (v === antes) return;
        void gravar(
          "uso",
          { avisarEmPct: v },
          (d) => ({ ...d, avisarEmPct: v }),
          v ? (
            <>
              O sino avisa quando a semana do plano passar de <b>{v}%</b>
            </>
          ) : (
            "Aviso da semana do plano desligado"
          ),
        );
      };
      return (
        <>
          <p className="suave cfg-intro">
            O LifeOS não limita o uso: cada execução roda até o fim; se o plano acabar, o Claude para até a janela reiniciar. A ponte só lê o plano no Claude Code (sem chamar o modelo) para mostrar a semana e avisar.
          </p>
          {u.avisoDoArquivo ? (
            <div className="aviso atencao" style={{ marginBottom: 16 }}>
              <Ic n="info" className="st atencao" />
              <div>{u.avisoDoArquivo}</div>
            </div>
          ) : null}
          <div className="cfg-campo" data-tour="cfg.uso.semana">
            <div>
              <label>A semana do plano agora</label>
              {semana === null || semana === undefined ? (
                <div className="aviso" style={{ marginTop: 8 }}>
                  <Ic n="info" className="st neutro" />
                  <div>
                    <b>Sem leitura do plano ainda.</b> {pl.motivo || ""}
                  </div>
                </div>
              ) : (
                <>
                  <div className={aviso > 0 && semana >= aviso ? "barra ins-alto" : "barra"} style={{ marginTop: 8, maxWidth: 360 }}>
                    <i style={{ width: `${Math.min(100, semana)}%` }} />
                  </div>
                  <p className="p suave" style={{ marginTop: 4 }}>
                    A semana do plano está em <b>{fmt(semana)}%</b>
                    {pl.semana?.reinicia ? `, e reinicia ${new Date(pl.semana.reinicia).toLocaleString("pt-BR", { weekday: "long", hour: "2-digit", minute: "2-digit" })}` : ""} ({pl.nome ? `plano ${pl.nome}, ` : ""}do seu plano do Claude, o mesmo que o /usage).
                  </p>
                </>
              )}
            </div>
          </div>
          <Campo rot="Avisar quando a semana do plano passar de" dica="O sino avisa uma vez por semana do plano. 0 desliga o aviso. Não pausa nem limita nada." tour="uso.aviso">
            <label className="cfg-dinheiro">
              <input
                className="entrada"
                type="number"
                min={0}
                max={100}
                step={1}
                data-uso="avisarEmPct"
                defaultValue={aviso}
                key={`aviso:${aviso}`}
                aria-label="Avisar quando a semana do plano passar de, em %"
                onBlur={(e) => aoConfirmarTexto(e, confirmar)}
                onKeyDown={(e) => aoConfirmarTexto(e, confirmar)}
              />
              <span>%</span>
            </label>
          </Campo>
          <p className="p suave">
            Quanto cada skill, rotina e execução usou fica em <a href="#/insights">Insights</a>.
          </p>
        </>
      );
    },

    notificacoes: () => {
      const n = D;
      return (
        <>
          <p className="suave cfg-intro">
            O que chega até você e por onde. O resultado sempre fica em Entregas e o sino do cabeçalho avisa. Aqui você escolhe quais avisos aparecem no sino e quais também iriam para o celular (só o título e o link).
          </p>
          <div className="caixa cfg-rolagem" data-tour="cfg.notificacoes.tabela">
            <table className="cfg-tabela cfg-notifs">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>No LifeOS</th>
                  <th>Espelhar no celular</th>
                </tr>
              </thead>
              <tbody>
                {AVISOS.map(([k, t, d]) => (
                  <tr key={k}>
                    <th>
                      <span>{t}</span>
                      <small className="suave">{d}</small>
                    </th>
                    {(["lifeos", "celular"] as const).map((c) => {
                      const on = !!n.tipos?.[k]?.[c];
                      return (
                        <td key={c}>
                          <Chave
                            on={on}
                            rot={`${t}: ${c === "lifeos" ? "no LifeOS" : "no celular"}`}
                            aoMudar={() =>
                              void gravar(
                                "notificacoes",
                                { tipos: { [k]: { [c]: !on } } },
                                (x) => ({ ...x, tipos: { ...x.tipos, [k]: { ...(x.tipos?.[k] || {}), [c]: !on } } }),
                                `${t}: ${c === "lifeos" ? "no LifeOS" : "espelho no celular"} ${!on ? "ligado" : "desligado"}`,
                              )
                            }
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="p suave" data-tour="cfg.notificacoes.silencio" style={{ marginTop: 12 }}>
            {n.silencio ? `Horário de silêncio: das ${n.silencio.inicio} às ${n.silencio.fim}` : "Sem horário de silêncio"} (<a href="#/config/geral">mudar em Geral</a>). O espelho no celular depende de um conector de mensagens (como o Telegram), que ainda não vem com o LifeOS: veja{" "}
            <a href="#/config/conectores">Conectores</a>.
          </p>
          <div className="cfg-pe">
            <button
              type="button"
              className="btn"
              id="cfg-teste"
              data-tour="cfg.notificacoes.teste"
              onClick={async () => {
                try {
                  await cfg.notificacaoDeTeste();
                  avisar("Notificação de teste enviada: olhe o sino");
                } catch (e) {
                  erro(e);
                }
              }}
            >
              <Ic n="bell" />
              Enviar uma notificação de teste
            </button>
          </div>
        </>
      );
    },

    servidor: () => {
      const s = D;
      const demo = s.motor === "simulado";
      const c = s.claude;
      const rod = loja.execucoes.filter((r) => r.estado === "rodando").length;
      const fl = loja.execucoes.filter((r) => r.estado === "fila").length;
      const ag = loja.aguardando();
      const hora = (t: number | string) => new Date(t).toLocaleTimeString("pt-BR");
      const linhas: Qualquer[] = (s.registros || []).slice(-24);
      const trocarMotor = (m: string) =>
        setConf({
          tit: `Trocar o motor para ${m === "claude" ? "o Claude Code" : "o simulado"}?`,
          txt:
            m === "claude"
              ? "As próximas execuções vão para o Claude Code de verdade, com o seu login (e contam no seu plano). As que já estão rodando terminam no motor em que começaram."
              : "As próximas execuções passam a ser simuladas pela própria ponte: nada vai para o Claude. As que já estão rodando terminam no motor em que começaram.",
          botao: "Trocar",
          feito: async () => {
            try {
              const r = await cfg.trocarMotor(m);
              avisar(
                <>
                  Motor: <b>{m}</b>. {r?.aoReiniciar} Recarregando…
                </>,
                { duracao: 4000 },
              );
              recarregar(1200);
            } catch (e) {
              erro(e);
            }
          },
        });
      const reindexar = async () => {
        setReindexando(true);
        try {
          const r = await cfg.reindexar();
          avisar(`Índice refeito: ${r.notas} notas em ${r.ms} ms`);
          const novo = await cfg.servidor();
          setD((d: Qualquer) => ({ ...novo, claude: d?.claude }));
        } catch (e) {
          erro(e);
        } finally {
          setReindexando(false);
        }
      };
      const aoMudarDominio = (v: string, el: HTMLInputElement) => {
        const antes = dRef.current?.dominioDoTunel || "";
        if (v === antes) return;
        cfg.dominioDoTunel(v || null).then(
          (r) => {
            setD((d: Qualquer) => ({ ...d, dominioDoTunel: r.dominio }));
            el.value = r.dominio || "";
            avisar(
              r.dominio ? (
                <>
                  Domínio do túnel: <b>{r.dominio}</b>
                </>
              ) : (
                "Sem domínio fixo: o ngrok escolhe o endereço."
              ),
            );
            if (r.aviso) avisar(String(r.aviso), { erro: true, duracao: 7000 });
          },
          (e) => {
            el.value = antes;
            erro(e);
          },
        );
      };
      return (
        <>
          {demo ? (
            <div className="aviso atencao" data-tour="cfg.servidor.aviso" style={{ marginBottom: 16 }}>
              <Ic n="info" className="st atencao" />
              <div>
                <b>Modo de demonstração: o motor é o simulado.</b>
                <div className="p suave">As execuções andam e entregam como as de verdade, mas nada é enviado ao Claude. Troque o motor abaixo para usar o Claude Code.</div>
              </div>
            </div>
          ) : null}
          <div className="caixa" data-tour="cfg.servidor.estado">
            <div className="caixa-cab">
              <span className="cfg-pulso" />
              Ponte {s.estado} <span className={demo ? "rotulo atencao" : "rotulo sucesso"}>{demo ? "simulado" : "Claude Code"}</span>
              <button type="button" className="btn p direita" id="cfg-reindexar" data-tour="cfg.servidor.reindexar" disabled={reindexando} onClick={() => void reindexar()}>
                <Ic n="refresh" />
                Reindexar
              </button>
            </div>
            <dl className="cfg-pares">
              <dt>Endereço</dt>
              <dd className="mono">{s.endereco}</dd>
              <dt>Claude Code</dt>
              <dd className="mono" id="cfg-claude">
                {c === undefined ? (
                  "lendo…"
                ) : c?.versao ? (
                  <>
                    {c.versao} {c.login ? <span className="rotulo sucesso">com login</span> : <span className="rotulo atencao">sem login</span>}
                  </>
                ) : (
                  <span className="suave">não encontrado nesta máquina</span>
                )}
              </dd>
              <dt>Pasta do LifeOS</dt>
              <dd className="mono">{s.pasta}</dd>
              <dt>Motor</dt>
              <dd>
                <div className="seg" data-tour="cfg.servidor.motor" id="cfg-motor">
                  {["claude", "simulado"].map((m) => (
                    <button type="button" key={m} className={s.motor === m ? "on" : undefined} data-motor={m} disabled={!(s.motores || []).includes(m)} onClick={() => m !== s.motor && trocarMotor(m)}>
                      {m === "claude" ? "Claude Code" : "simulado"}
                    </button>
                  ))}
                </div>
                {s.motorDaVariavel && s.motorDaVariavel !== s.motor ? <small className="suave">ao reiniciar, a variável LIFEOS_MOTOR ({s.motorDaVariavel}) vence</small> : null}
              </dd>
              <dt>Na fila agora</dt>
              <dd id="cfg-fila">{`${rod} rodando · ${fl} na fila · ${ag} esperando você`}</dd>
              <dt>Execuções ao mesmo tempo</dt>
              <dd>até {s.maximoAoMesmoTempo}</dd>
              <dt>No ar desde</dt>
              <dd>
                {new Date(s.iniciadoEm).toLocaleString("pt-BR")} ({ha(Date.parse(s.iniciadoEm))})
              </dd>
              <dt>Versão</dt>
              <dd className="mono">{s.versao}</dd>
            </dl>
          </div>
          <h2 className="cfg-h">Internet dos apps</h2>
          <Campo
            rot="Domínio fixo do ngrok"
            dica={
              <>
                O endereço público dos apps que você põe na internet: <code>{"https://<domínio>/apps/<app>/…"}</code>. A conta grátis do ngrok tem um domínio fixo (no painel do ngrok, em Domains). Vazio, o ngrok dá um endereço novo cada vez que o túnel liga.
              </>
            }
          >
            <input
              className="entrada mono"
              id="cfg-dominio"
              placeholder="meu-nome.ngrok-free.app"
              spellCheck={false}
              autoComplete="off"
              maxLength={253}
              defaultValue={s.dominioDoTunel || ""}
              key={`dom:${s.dominioDoTunel || ""}`}
              onBlur={(e) => aoConfirmarTexto(e, aoMudarDominio)}
              onKeyDown={(e) => aoConfirmarTexto(e, aoMudarDominio)}
            />
          </Campo>
          <h2 className="cfg-h">Como ligar</h2>
          <p className="p suave" style={{ marginBottom: 8 }}>
            Roda no seu computador e só aceita conexões dele mesmo (127.0.0.1).
          </p>
          <div className="cmd-box" data-tour="cfg.servidor.comando">
            <code>{s.comando}</code>
            <button
              type="button"
              className="btn-ic nu"
              id="cfg-copiar"
              title="Copiar"
              onClick={() => {
                navigator.clipboard?.writeText(s.comando).catch(() => {});
                avisar("Comando copiado");
              }}
            >
              <Ic n="copy" />
            </button>
          </div>
          <h2 className="cfg-h">Últimas linhas</h2>
          <div className="log" data-tour="cfg.servidor.log">
            <pre className="cfg-log" id="cfg-log">
              {linhas.map((r, k) => (
                <span key={k} className={r.nivel === "ok" ? "ok" : "av"}>
                  <b className="fraco">{hora(r.quando)}</b> {r.linha}
                </span>
              ))}
              <span>
                <b className="fraco">{hora(Date.now())}</b> batimento ok
              </span>
            </pre>
          </div>
        </>
      );
    },

    perigo: () => {
      const ligadas = rotinas.filter((r) => r.ligada);
      const acao = (a: string) => {
        if (a === "exportar")
          void cfg.ler("geral").then(
            (g) => {
              navigator.clipboard?.writeText(g.pasta).catch(() => {});
              avisar(
                <>
                  Caminho copiado: <code>{g.pasta}</code>
                </>,
              );
            },
            (e) => erro(e),
          );
        else if (a === "pausar")
          setConf({
            tit: "Pausar todas as rotinas?",
            txt: (
              <>
                As <b>{ligadas.length} rotinas ligadas</b> param de rodar sozinhas. As execuções em andamento terminam.
              </>
            ),
            botao: "Pausar tudo",
            feito: async () => {
              let falhas = 0;
              for (const r of ligadas) {
                try {
                  await cfg.pausarRotina(r.id);
                } catch {
                  falhas++;
                }
              }
              avisar(falhas ? `${ligadas.length - falhas} rotinas pausadas; ${falhas} não deram` : "Rotinas pausadas. Para religar, use Rotinas.", { duracao: 5000, erro: !!falhas });
            },
          });
        else if (a === "desligar")
          setConf({
            tit: "Desligar todos os conectores?",
            txt: "O Claude deixa de ler e agir por eles. Você religa um a um em Conectores.",
            botao: "Desligar todos",
            feito: async () => {
              let falhas = 0;
              try {
                const { conectores } = await cfg.conectores();
                for (const c of (conectores || []).filter((x: Qualquer) => x.ligado)) {
                  try {
                    await cfg.ligarConector(c.id, false);
                  } catch {
                    falhas++;
                  }
                }
              } catch (e) {
                erro(e);
                return;
              }
              avisar(falhas ? `Alguns conectores não desligaram (${falhas})` : "Conectores desligados", { duracao: 5000, erro: !!falhas });
              location.hash = "#/config/conectores";
            },
          });
        else if (a === "apagar-dados")
          setConf({
            tit: "Apagar os dados operacionais?",
            txt: (
              <>
                A Atividade, as aprovações, o sino, os números dos Insights e o índice das entregas saem do banco da ponte. <b>Isto não pode ser desfeito.</b> As notas do cofre não são tocadas.
              </>
            ),
            botao: "Apagar dados",
            palavra: PALAVRA[a],
            feito: async (v) => {
              const r = await cfg.perigo({ acao: a, confirmacao: v });
              avisar(`Dados apagados (${r?.apagadas?.execucoes ?? 0} execuções). Recarregando…`, { duracao: 4000 });
              recarregar(1200);
            },
          });
        else if (a === "demonstracao")
          setConf({
            tit: "Voltar o cofre de demonstração ao início?",
            txt: "O cofre de demonstração volta ao começo, com os dados de exemplo do primeiro dia. Leva alguns segundos.",
            botao: "Recomeçar",
            palavra: PALAVRA[a],
            feito: async (v) => {
              await cfg.perigo({ acao: a, confirmacao: v });
              avisar("O cofre de demonstração voltou ao início. Recarregando…", { duracao: 4000 });
              recarregar(1800);
            },
          });
        else if (a === "trocar-cofre")
          setConf({
            tit: "Trocar o cofre?",
            txt: "O LifeOS passa a usar outra pasta. O cofre de agora não é tocado: para voltar, troque de novo para ele.",
            botao: "Trocar",
            palavra: PALAVRA[a],
            extra: (x, mudar) => (
              <>
                <label className="p suave" htmlFor="cfg-pasta-nova" style={{ display: "block", marginTop: 12 }}>
                  A pasta do cofre novo
                </label>
                <input className="entrada" id="cfg-pasta-nova" placeholder="~/lifeos-novo" value={x.pasta} onChange={(e: ChangeEvent<HTMLInputElement>) => mudar({ pasta: e.target.value })} />
                <label className="p suave" htmlFor="cfg-comeco" style={{ display: "block", marginTop: 8 }}>
                  Começar com
                </label>
                <select className="entrada" id="cfg-comeco" value={x.comeco} onChange={(e) => mudar({ comeco: e.target.value })}>
                  <option value="vazio">a pasta como está (vazia, ou as suas notas)</option>
                  <option value="demonstracao">um cofre de demonstração (pasta vazia)</option>
                </select>
              </>
            ),
            feito: async (v, x) => {
              const pasta = x.pasta.trim();
              if (!pasta) throw new Error("Escolha a pasta do cofre novo.");
              const r = await cfg.perigo({ acao: a, confirmacao: v, pasta, comeco: x.comeco });
              avisar(
                <>
                  Agora o cofre é <code>{r?.pasta}</code>. Recarregando…
                </>,
                { duracao: 4000 },
              );
              recarregar(1200);
            },
          });
      };
      const Item = ({ t, tit, txt, children }: { t: string; tit: string; txt: ReactNode; children: ReactNode }) => (
        <div className="item" data-tour={`cfg.perigo.${t}`}>
          <div className="corpo">
            <b>{tit}</b>
            <p className="p suave">{txt}</p>
          </div>
          <div className="fim">{children}</div>
        </div>
      );
      const B = ({ a, txt, disabled, comum }: { a: string; txt: ReactNode; disabled?: boolean; comum?: boolean }) => (
        <button type="button" className={comum ? "btn" : "btn perigo"} data-perigo={a} disabled={disabled} onClick={() => acao(a)}>
          {txt}
        </button>
      );
      return (
        <>
          <p className="suave cfg-intro">Ações que mudam muita coisa de uma vez. As que apagam ou trocam pedem que você digite uma palavra. Nenhuma apaga nota: as notas só saem pela lixeira, e o git guarda o histórico.</p>
          <div className="caixa cfg-perigo">
            <Item t="pausar" tit="Pausar todas as rotinas" txt={ligadas.length ? `As ${ligadas.length} rotinas ligadas param de rodar sozinhas. Você ainda pode pedir coisas e rodar skills à mão; para religar, use Rotinas.` : "Nenhuma rotina ligada agora."}>
              <B a="pausar" txt="Pausar tudo" disabled={!ligadas.length} />
            </Item>
            <Item t="desligar" tit="Desligar todos os conectores" txt="O LifeOS fica só com os arquivos locais. As rotinas que dependem de um conector falham até você religar.">
              <B a="desligar" txt="Desligar todos" />
            </Item>
            <Item t="apagar" tit="Apagar os dados operacionais" txt="Apaga do banco da ponte a Atividade, as aprovações, o sino, os números dos Insights e o índice das entregas. As notas (inclusive as entregas em entregas/) ficam.">
              <B a="apagar-dados" txt="Apagar dados" />
            </Item>
            <Item t="demonstracao" tit="Voltar o cofre de demonstração ao início" txt="Os dados de exemplo voltam ao começo, como no primeiro dia. Só vale para o cofre de demonstração.">
              <B a="demonstracao" txt="Recomeçar" />
            </Item>
            <Item t="trocar" tit="Trocar o cofre" txt="Passa a usar outra pasta (vazia, com notas suas, ou um cofre de demonstração novo). O cofre de agora não é tocado.">
              <B a="trocar-cofre" txt="Trocar" />
            </Item>
            <Item t="exportar" tit="Levar tudo" txt="O cofre é uma pasta comum, com git: para levar a memória, as skills, as rotinas e estas configurações, copie a pasta.">
              <B
                a="exportar"
                comum
                txt={
                  <>
                    <Ic n="copy" />
                    Copiar o caminho
                  </>
                }
              />
            </Item>
          </div>
        </>
      );
    },
  };

  return (
    <div className="pagina tela-cheia">
      <div className="colunas esq cfg">
        <aside data-tour="cfg.menu">
          <nav className="menu-lat cfg-menu" ref={menuRef}>
            {GRUPOS.map(([g, ids]) => (
              <div key={g} style={{ display: "contents" }}>
                <h4>{g}</h4>
                {ids.map((id) => {
                  const s = SECOES.find((x) => x[0] === id)!;
                  return (
                    <a key={id} href={`#/config/${id}`} className={[id === sec ? "on" : "", id === "perigo" ? "cfg-m-perigo" : ""].filter(Boolean).join(" ") || undefined}>
                      <Ic n={s[2]} />
                      <span className="t">{s[1]}</span>
                    </a>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>
        <div>
          <div className="cfg-tit">
            <h1>{titulo}</h1>
            <span id="cfg-tit-acoes" />
          </div>
          <div id="cfg-corpo" data-tour={`cfg.${sec}`}>
            {falha ? (
              <div className="aviso atencao">
                <Ic n="info" className="st atencao" />
                <div>Não deu para ler esta seção: {falha}</div>
              </div>
            ) : D && secVista === sec ? (
              S[sec]!()
            ) : (
              <div className="vazio">
                <Ic n="giro" className="st gira" />
                <p>Lendo as configurações…</p>
              </div>
            )}
          </div>
        </div>
      </div>
      {conf ? <JanelaDeConfirmar c={conf} aoFechar={() => setConf(null)} aoErro={erro} /> : null}
    </div>
  );
}
