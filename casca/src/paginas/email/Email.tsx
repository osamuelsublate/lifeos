// E-mail (onda 7.4), no molde do Gmail e em tela cheia: à esquerda o Escrever, as pastas e os marcadores (os domínios);
// no meio a lista com as abas da triagem do Claude; abrir um e-mail troca a lista pela leitura, com o resumo do Claude no
// topo e a resposta embaixo. A mesma tela de paginas/email.js, da casca antiga em React, sobre os mesmos endpoints.
//
// Envio: quando é você quem clica em Enviar, o e-mail sai na hora (o clique é o ok); nada sai sem esse clique. O envio
// que uma rotina preparou sozinha espera o seu ok (aqui e em Aprovações).
// Segurança: o conteúdo de um e-mail é de terceiros. Todo texto entra como texto (React), o HTML de um e-mail vira texto
// (corpo.ts) e as imagens ficam bloqueadas; nada do conteúdo vai num pedido ao Claude (só o id e o endereço).
import { useAvisos } from "@lifeos/ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent as EventoDeMouse, type ReactNode } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";
import { ir, type PropsDaArea } from "../../rotas.ts";
import { ha } from "../../texto.ts";
import { GRUPOS, PASTAS, POR_PAGINA, UM_ANO, amanhaAs8, caixa, corSegura, dominio, estadoExec, FILTRO, grupoDe, naCaixa, type Email as EmailT, type Enviado, type Pasta } from "./caixa.ts";
import { corpoSeguro } from "./corpo.ts";
import "./email.css";
import { Ic } from "./Ic.tsx";

const iniciais = (nome: string) =>
  String(nome || "?")
    .replace(/[()]/g, "")
    .split(/\s+/)
    .filter((p) => p.length > 2 || /^[A-Z]/.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || String(nome || "?")[0]!.toUpperCase();
const COR_AVATAR = ["#1a73e8", "#d93025", "#188038", "#e37400", "#9334e6", "#c5221f", "#129eaf", "#b06000"];
const corAvatar = (s: string) => COR_AVATAR[[...String(s || "")].reduce((n, c) => n + c.charCodeAt(0), 0) % COR_AVATAR.length];
const porQuando = (a: EmailT, b: EmailT) => (a.quando && b.quando ? (b.quando ?? 0) - (a.quando ?? 0) : 0);
const rotaDe = (id: string) => `#/email/${encodeURIComponent(id)}`;
const feitoPasso = (k: string) => document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: k }));
const localISO = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60e3).toISOString().slice(0, 16);

// o estado da caixa: fica entre as visitas (como na tela de hoje)
const S = { pasta: "entrada" as Pasta, aba: "precisa", q: "", sel: new Set<string>(), lado: true, pagina: 1, foco: -1, lente: null as string | null };
const VARIANTES = new Map<string, { curto?: string; formal?: string }>(); // o que o Claude reescreveu nesta visita
const noDominio = (m: EmailT) => !S.lente || m.dominio === S.lente;

function opcoesDoAdiar(): Array<[string, string, number]> {
  const agora = new Date();
  const em = (dias: number, h: number) => {
    const d = new Date(agora);
    d.setDate(d.getDate() + dias);
    d.setHours(h, 0, 0, 0);
    return d.getTime();
  };
  const op: Array<[string, string, number]> = [];
  if (agora.getHours() < 17) op.push(["Mais tarde hoje", "18:00", em(0, 18)]);
  op.push(["Amanhã", "08:00", amanhaAs8()]);
  const w = agora.getDay();
  if (w >= 1 && w <= 4) op.push(["Sábado", "08:00", em(6 - w, 8)]);
  op.push(["Próxima semana", "seg, 08:00", em((8 - w) % 7 || 7, 8)]);
  return op;
}

const ATALHOS: Array<[string, string]> = [
  ["j / k", "próximo / anterior"],
  ["o ou Enter", "abrir"],
  ["u", "voltar para a caixa"],
  ["e", "arquivar"],
  ["s", "estrela"],
  ["x", "selecionar"],
  ["Shift + i", "marcar como lido"],
  ["Shift + u", "marcar como não lido"],
  ["b", "adiar para amanhã, 08:00"],
  ["t", "virar tarefa"],
  ["r", "responder"],
];

type Avisar = ReturnType<typeof useAvisos>;
interface Menu {
  de: HTMLElement;
  conteudo: ReactNode;
}
interface Janela {
  n: number;
  para: string;
  assunto: string;
  corpo: string;
}

/** As etiquetas de uma linha: o estado do envio, o rascunho, o "pendente" e o domínio. */
function Etiquetas({ m, dom = true, aoLente }: { m: EmailT; dom?: boolean; aoLente?: (id: string) => void }) {
  const ex = estadoExec(m.exec);
  const env = caixa.envio(m.id);
  const d = dominio(m.dominio);
  const estado =
    ex === "aguardando" ? (
      <span className="gm-et feito">envio espera o seu ok</span>
    ) : env?.estado === "enviando" || ex === "andando" ? (
      <span className="gm-et">enviando</span>
    ) : env?.estado === "falhou" ? (
      <span className="gm-et perigo">o envio falhou</span>
    ) : ex === "feito" || m.respondido || env?.estado === "enviado" ? (
      <span className="gm-et ok">respondido</span>
    ) : m.rascunho && !m.feito ? (
      <span className="gm-et marca">rascunho pronto</span>
    ) : null;
  return (
    <>
      {caixa.pendente(m.id) ? (
        <span className="gm-et pend" title="A mudança já vale aqui; falta o Gmail confirmar">
          pendente
        </span>
      ) : null}
      {estado}
      {dom && d ? (
        <span
          className="gm-et dom"
          style={{ ["--dc" as string]: corSegura(d.cor) }}
          title={`Ver só os e-mails de ${d.nome}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            aoLente?.(d.id);
          }}
        >
          {d.nome}
        </span>
      ) : null}
    </>
  );
}

export function Email({ caminho, aoTitulo }: PropsDaArea) {
  useSyncExternalStore(caixa.assinar, () => caixa.versao);
  const [, setTique] = useState(0);
  const redesenhar = useCallback(() => setTique((x) => x + 1), []);
  const avisar = useAvisos();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [janela, setJanela] = useState<Janela | null>(null);
  const [gaveta, setGaveta] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  let id: string | null = null;
  if (caminho.startsWith("email/")) {
    try {
      id = decodeURIComponent(caminho.slice(6));
    } catch {
      id = caminho.slice(6);
    }
  }
  const aberto = id ? caixa.abrir(id) : null;

  useEffect(() => {
    caixa.ligar();
    void caixa.atualizar("abrir"); // a ponte limita: no máximo uma leitura a cada 15 min pela tela
    const parar = caixa.aoErro((m) => avisar(m, { erro: true }));
    return () => void parar();
  }, [avisar]);

  // a trilha: com um e-mail aberto, o nome do remetente
  const titulo = id ? [aberto?.de || "Conversa", "E-mail", "LifeOS"].join(" · ") : "E-mail · LifeOS";
  useEffect(() => aoTitulo(titulo), [titulo, aoTitulo]);

  // trocar de rota fecha os menus (a janela de escrever acompanha você dentro do E-mail)
  useEffect(() => {
    setMenu(null);
    setGaveta(false);
  }, [caminho]);
  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".menu") && !menu.de.contains(t)) setMenu(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const abrirMenu = (de: HTMLElement, conteudo: ReactNode) => setMenu((m) => (m?.de === de ? null : { de, conteudo }));

  // ---------------------------------------------------------------- as ações
  const AVISO: Record<string, string> = { arquivar: "Arquivado. Continua em Todos os e-mails.", feito: "Marcado como feito.", desfeito: "De volta à caixa." };
  async function fazer(a: string, ids: string[], opcoes: { valor?: boolean; ate?: number } = {}): Promise<{ ok: boolean }> {
    if (a === "tarefa") {
      const r = await caixa.virarTarefa(ids[0]!);
      if (r.ok)
        avisar(
          <>
            Tarefa criada na <a href="#/agenda/tarefas">Agenda</a>.
          </>,
        );
      else if (r.ja)
        avisar(
          <>
            Essa tarefa já existe na <a href="#/agenda/tarefas">Agenda</a>.
          </>,
        );
      return r;
    }
    const m = caixa.email(ids[0]!);
    const eraFeito = m?.feito;
    const r =
      a === "lido" && ids.length === 1 && opcoes.valor === undefined
        ? await caixa.agir("lido", ids, { valor: !m?.lido })
        : await caixa.agir(a as "arquivar" | "lido" | "estrela" | "feito" | "adiar", ids, opcoes);
    if (!r.ok || ids.length !== 1) return r;
    const n = caixa.email(ids[0]!) || m;
    if (a === "adiar") avisar(`Adiado para ${n?.adiado || "amanhã, 08:00"}. Está em Adiados.`);
    else if (a === "feito") avisar(eraFeito ? AVISO.desfeito! : AVISO.feito!);
    else if (AVISO[a]) avisar(AVISO[a]!);
    return r;
  }
  const voltarSeSaiu = () => {
    const m = id ? caixa.email(id) : null;
    if (id && m && (m.arquivado || m.feito || m.adiado)) ir("email");
  };
  function adiar(ancora: HTMLElement, ids: string[], depois?: (r: { ok: boolean }) => void) {
    const ops = opcoesDoAdiar();
    const agora = Date.now();
    const ate = (t: number) => {
      setMenu(null);
      void fazer("adiar", ids, { ate: t }).then((r) => depois?.(r));
    };
    abrirMenu(
      ancora,
      <>
        <h4>Adiar até</h4>
        {ops.map(([n, h, t]) => (
          <button key={n} type="button" data-ate={t} onClick={() => ate(t)}>
            <Ic n="clock" />
            <span>{n}</span>
            <small className="suave">{h}</small>
          </button>
        ))}
        <hr />
        <label className="gm-adiar-data">
          <span>Escolher a data e a hora</span>
          <input type="datetime-local" id="gm-adiar-quando" min={localISO(agora + 60e3)} max={localISO(agora + UM_ANO - 60e3)} defaultValue={localISO(amanhaAs8())} />
        </label>
        <button
          type="button"
          data-ate="escolher"
          onClick={() => {
            const t = new Date((document.getElementById("gm-adiar-quando") as HTMLInputElement | null)?.value || "").getTime();
            if (!Number.isFinite(t) || t < Date.now() + 30e3) return avisar("Escolha uma data no futuro.");
            if (t > Date.now() + UM_ANO) return avisar("Dá para adiar por no máximo um ano.");
            ate(t);
          }}
        >
          <Ic n="calendar" />
          Adiar para essa data
        </button>
      </>,
    );
  }
  function lote(a: "arquivar" | "lido" | "feito" | "adiar", ancora?: HTMLElement) {
    const n = S.sel.size;
    const ids = [...S.sel];
    const nome = { arquivar: "arquivados", lido: "marcados como lidos", feito: "marcados como feitos", adiar: "adiados" }[a];
    const fim = (r: { ok: boolean }) => {
      if (!r?.ok) return;
      S.sel.clear();
      redesenhar();
      avisar(`${n} e-mail${n === 1 ? "" : "s"}: ${nome}.`);
    };
    if (a === "adiar") {
      if (ancora) adiar(ancora, ids, fim);
      return;
    }
    void caixa.agir(a, ids, a === "lido" || a === "feito" ? { valor: true } : {}).then(fim);
  }
  const trocarLente = (d: string) => {
    S.lente = S.lente === d ? null : d;
    S.pagina = 1;
    redesenhar();
  };
  const irPasta = (p: Pasta) => {
    S.pasta = p;
    S.sel.clear();
    S.pagina = 1;
    S.foco = -1;
    setGaveta(false);
    if (id) ir("email");
    else redesenhar();
  };
  async function triar() {
    const r = await loja.criar("/triagem-email", { modelo: "haiku", origem: "voce", tela: "E-mail" });
    if (!r) return;
    avisar("O Claude está triando a caixa. Aviso quando estiver pronto.");
    ir("entregas/" + r.id);
  }
  async function atualizarManual() {
    const r = await caixa.atualizar("manual");
    if (r.situacao === "aberta") avisar("O Claude está lendo a caixa pelo Gmail. A lista se atualiza sozinha.");
    else if (r.situacao === "rodando") avisar("O Claude já está lendo a caixa.");
    else if (r.situacao === "recente") avisar("A caixa foi lida há pouco.");
    else if (r.situacao === "sem_conector") avisar("Caixa de demonstração atualizada.");
  }

  // ---------------------------------------------------------------- o que a lista mostra agora (para a tela e o teclado)
  const pid = S.pasta;
  const comAbas = pid === "entrada" && !S.q;
  const base = caixa.emails.filter((m) => FILTRO.entrada(m) && noDominio(m));
  if (comAbas && !base.some((m) => m.grupo === S.aba) && base.length) {
    S.aba = GRUPOS.find((g) => base.some((m) => m.grupo === g.id))?.id || "precisa";
    S.pagina = 1;
  }
  const lista = id ? null : caixa.pronta ? caixa.listar({ pasta: pid, grupo: comAbas ? S.aba : null, q: S.q, dominio: S.lente, pagina: S.pagina }) : { itens: [], total: 0, paginas: 1, carregando: true };
  const vis: EmailT[] = lista && pid !== "enviados" ? (lista.itens as EmailT[]) : [];
  if (S.foco >= vis.length) S.foco = vis.length - 1;
  const lstLeitura = () => caixa.emails.filter((x) => FILTRO.entrada(x)).sort(porQuando);

  // ---------------------------------------------------------------- abrir já marca como lido
  const marcou = useRef<string | null>(null);
  useEffect(() => {
    if (aberto && !aberto.lido && marcou.current !== aberto.id) {
      marcou.current = aberto.id;
      void caixa.agir("lido", [aberto.id], { valor: true });
    }
  });

  // ---------------------------------------------------------------- atalhos do teclado (no molde do Gmail)
  const aoTecla = useRef<(e: KeyboardEvent) => void>(() => {});
  const leitura = useRef<{ responder: () => void }>({ responder: () => {} });
  aoTecla.current = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const alvo = e.target as HTMLElement | null;
    if (alvo?.matches?.("input, textarea, select, [contenteditable], [contenteditable] *") || document.querySelector(".veu, .tour, .gm-janela:not(.min)")) return;
    const k = e.key;
    const alvoIds = () => (id ? (aberto ? [aberto.id] : []) : S.sel.size ? [...S.sel] : vis[S.foco] ? [vis[S.foco]!.id] : []);
    if (k === "j" || k === "k") {
      e.preventDefault();
      if (id) {
        const l = lstLeitura();
        const i = aberto ? l.indexOf(aberto) : -1;
        const y = l[i + (k === "j" ? 1 : -1)];
        if (i >= 0 && y) ir("email/" + encodeURIComponent(y.id));
        return;
      }
      S.foco = Math.max(0, Math.min(vis.length - 1, S.foco + (k === "j" ? 1 : -1)));
      redesenhar();
      requestAnimationFrame(() => document.querySelector(".gm-linha.foco")?.scrollIntoView({ block: "nearest" }));
      return;
    }
    if (k === "Enter" && alvo?.closest?.("a, button, label")) return;
    if ((k === "o" || k === "Enter") && !id && vis[S.foco]) {
      e.preventDefault();
      ir("email/" + encodeURIComponent(vis[S.foco]!.id));
      return;
    }
    if (k === "u" && id) {
      e.preventDefault();
      ir("email");
      return;
    }
    if (k === "x" && !id && vis[S.foco]) {
      e.preventDefault();
      const x = vis[S.foco]!.id;
      if (S.sel.has(x)) S.sel.delete(x);
      else S.sel.add(x);
      redesenhar();
      return;
    }
    if (k === "r" && id && aberto) {
      e.preventDefault();
      leitura.current.responder();
      return;
    }
    const acao = ({ e: "arquivar", s: "estrela", b: "adiar", t: "tarefa", I: "lido", U: "naolido" } as Record<string, string>)[k];
    if (!acao) return;
    const ids = alvoIds();
    if (!ids.length) return;
    e.preventDefault();
    if (acao === "tarefa") {
      void fazer("tarefa", ids.slice(0, 1));
      return;
    }
    if (acao === "naolido") {
      void caixa.agir("lido", ids, { valor: false }).then((r) => r.ok && avisar("Marcado como não lido."));
      if (id) ir("email");
      return;
    }
    const opc = acao === "lido" ? { valor: true } : acao === "adiar" ? { ate: amanhaAs8() } : {};
    void (ids.length > 1 ? caixa.agir(acao as "arquivar", ids, opc) : fazer(acao, ids, opc)).then((r) => {
      if (ids.length > 1 && r?.ok) S.sel.clear();
      voltarSeSaiu();
      redesenhar();
    });
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => aoTecla.current(e);
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);

  // ---------------------------------------------------------------- a coluna da esquerda
  const n = (f: (m: EmailT) => boolean) => caixa.emails.filter((m) => f(m) && noDominio(m)).length;
  const naoLidos = caixa.emails.filter((m) => FILTRO.entrada(m) && !m.lido && noDominio(m)).length;
  const estrelas = !S.lente ? Math.max(caixa.totalDaPasta("estrela") ?? 0, n(FILTRO.estrela)) : n(FILTRO.estrela);
  const lado = (
    <aside className="gm-lado" id="gm-lado" data-tour="email.pastas">
      <button
        className="gm-escrever"
        id="gm-escrever"
        data-tour="email.escrever"
        onClick={() => {
          setGaveta(false);
          setJanela({ n: Date.now(), para: "", assunto: "", corpo: "" });
        }}
      >
        <Ic n="pencil" />
        Escrever
      </button>
      <nav className="gm-pastas" data-tour="email.caixas">
        {PASTAS.map(([p, nome, ic]) => {
          const k = p === "entrada" ? naoLidos : p === "estrela" ? estrelas : p === "enviados" || p === "todos" ? 0 : n(FILTRO[p]);
          return (
            <a
              key={p}
              className={!id && S.pasta === p ? "gm-pasta on" : "gm-pasta"}
              href="#/email"
              data-pasta={p}
              onClick={(e) => {
                e.preventDefault();
                irPasta(p);
              }}
            >
              <Ic n={ic} />
              <span>{nome}</span>
              {k ? <b>{k}</b> : null}
            </a>
          );
        })}
      </nav>
      <div className="gm-sec">
        Marcadores<small title="Os marcadores são os domínios da sua vida: os mesmos da lente do LifeOS">domínios</small>
      </div>
      <nav className="gm-pastas" data-tour="email.marcadores">
        {caixa.dominios.map((d) => {
          const k = caixa.emails.filter((m) => naCaixa(m) && m.dominio === d.id).length;
          return (
            <button key={d.id} className={S.lente === d.id ? "gm-pasta gm-marcador on" : "gm-pasta gm-marcador"} title={`Ver só os e-mails de ${d.nome}`} onClick={() => trocarLente(d.id)}>
              <i style={{ ["--dc" as string]: corSegura(d.cor) }} />
              <span>{d.nome}</span>
              {k ? <small>{k}</small> : null}
            </button>
          );
        })}
      </nav>
    </aside>
  );

  // ---------------------------------------------------------------- a folha: a lista ou a leitura
  let folha: ReactNode;
  if (id && !aberto) {
    folha = caixa.ausente(id) ? (
      <div className="vazio" data-tour="email.vazio">
        <Ic n="search" />
        <h3>Este e-mail não está mais na caixa</h3>
        <a className="btn" href="#/email">
          Voltar para a caixa
        </a>
      </div>
    ) : (
      <>
        <div className="gm-barra">
          <a className="btn-ic nu" href="#/email" data-tour="email.voltar" title="Voltar para a caixa">
            <Ic n="arrowleft" />
          </a>
        </div>
        <div className="gm-vazio">
          <Ic n="giro" className="gira" />
          <p>Abrindo o e-mail…</p>
        </div>
      </>
    );
  } else if (id && aberto) {
    folha = <Leitura m={aberto} lst={lstLeitura()} avisar={avisar} fazer={fazer} adiar={adiar} abrirMenu={abrirMenu} fecharMenu={() => setMenu(null)} voltarSeSaiu={voltarSeSaiu} escrever={(j) => setJanela({ n: Date.now(), ...j })} irPasta={irPasta} ref_={leitura} />;
  } else if (lista) {
    const [, pnome] = PASTAS.find((p) => p[0] === pid) ?? PASTAS[0]!;
    const enviados = pid === "enviados" ? (lista.itens as Enviado[]) : [];
    const todosSel = vis.length > 0 && vis.every((m) => S.sel.has(m.id));
    const ini = lista.total ? (S.pagina - 1) * POR_PAGINA + 1 : 0;
    const fim = Math.min(lista.total, ini + Math.max(vis.length, enviados.length) - 1);
    const np = caixa.nPendentes;
    const t = loja.execucoes
      .filter((r: any) => r.fluxo === "/triagem-email" && r.entrega)
      .sort((a: any, b: any) => (b.entrega?.quando ?? 0) - (a.entrega?.quando ?? 0))[0] as any;
    const aqui = base.filter((m) => m.grupo === "precisa").length;
    const semTriagem = caixa.emails.filter((m) => naCaixa(m) && m.triado === false).length;
    const espera = caixa.emails.some((m) => naCaixa(m) && estadoExec(m.exec) === "aguardando");
    folha = (
      <>
        <div className="gm-barra" data-tour="email.lista-barra">
          <label className="gm-chk" title="Selecionar">
            <input
              type="checkbox"
              id="gm-todos"
              checked={todosSel}
              onChange={(e) => {
                if (e.target.checked) vis.forEach((m) => S.sel.add(m.id));
                else S.sel.clear();
                redesenhar();
              }}
            />
          </label>
          {S.sel.size ? (
            <>
              <button className="btn-ic nu" data-lote="arquivar" title="Arquivar" onClick={() => lote("arquivar")}>
                <Ic n="box" />
              </button>
              <button className="btn-ic nu" data-lote="lido" title="Marcar como lido" onClick={() => lote("lido")}>
                <Ic n="okc" />
              </button>
              <button className="btn-ic nu" data-lote="feito" title="Feito: sai da caixa" onClick={() => lote("feito")}>
                <Ic n="check" />
              </button>
              <button className="btn-ic nu" id="gm-lote-adiar" data-lote="adiar" title="Adiar" onClick={(e) => lote("adiar", e.currentTarget)}>
                <Ic n="clock" />
              </button>
              <span className="gm-n">
                {S.sel.size} selecionado{S.sel.size === 1 ? "" : "s"}
              </span>
            </>
          ) : (
            <button className="btn-ic nu" id="gm-atualizar" data-tour="email.atualizar" title="Atualizar" onClick={() => void atualizarManual()}>
              <Ic n={caixa.atualizando ? "giro" : "refresh"} className={caixa.atualizando ? "gira" : undefined} />
            </button>
          )}
          {caixa.atualizando ? (
            <span className="gm-n">O Claude está lendo a caixa pelo Gmail…</span>
          ) : np ? (
            <span className="gm-n gm-sinc" title="As mudanças já valem aqui; o Claude aplica no Gmail em instantes">
              <Ic n="giro" className="gira" />
              {np} {np === 1 ? "mudança esperando" : "mudanças esperando"} o Gmail
            </span>
          ) : null}
          <span className="gm-pag" data-tour="email.pag">
            {lista.total ? `${ini}–${fim} de ${lista.total}` : ""}
            <button
              className="btn-ic nu"
              disabled={S.pagina <= 1}
              title="Mais novos"
              onClick={() => {
                S.pagina = Math.max(1, S.pagina - 1);
                S.sel.clear();
                S.foco = -1;
                redesenhar();
                document.querySelector(".gm-lista")?.scrollTo(0, 0);
              }}
            >
              <Ic n="arrowleft" />
            </button>
            <button
              className="btn-ic nu"
              disabled={S.pagina >= (lista.paginas || 1)}
              title="Mais antigos"
              onClick={() => {
                S.pagina++;
                S.sel.clear();
                S.foco = -1;
                redesenhar();
                document.querySelector(".gm-lista")?.scrollTo(0, 0);
              }}
            >
              <Ic n="chevright" />
            </button>
          </span>
        </div>
        {comAbas ? (
          <nav className="gm-abas" data-tour="email.grupos">
            {GRUPOS.map((g) => {
              const es = base.filter((m) => m.grupo === g.id);
              const nn = es.filter((m) => !m.lido).length;
              return (
                <button
                  key={g.id}
                  className={`gm-aba ${S.aba === g.id ? "on" : ""} ${g.cls}`}
                  data-aba={g.id}
                  onClick={() => {
                    S.aba = g.id;
                    S.sel.clear();
                    S.pagina = 1;
                    S.foco = -1;
                    redesenhar();
                  }}
                >
                  <Ic n={g.ic} />
                  <span>{g.nome}</span>
                  {nn ? (
                    <b className="gm-novos">
                      {nn} {nn === 1 ? "novo" : "novos"}
                    </b>
                  ) : (
                    <small>{es.length || ""}</small>
                  )}
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="gm-tit-pasta" data-tour="email.titulo-pasta">
            {S.q ? `Resultados para “${S.q}”` : pnome}
          </div>
        )}
        {comAbas && S.aba === "precisa" ? (
          <div className="gm-aviso" data-tour="email.aviso">
            <Ic n="sparkle" />
            <span>
              {t ? `A última triagem, ${ha(t.entrega.quando ?? Date.now())}: ${t.entrega.titulo}.` : "A triagem roda às 08:30 nos dias úteis (a rotina /triagem-email), ou quando você clica em Triar agora."}{" "}
              {aqui === 1 ? "1 e-mail precisa" : `${aqui} e-mails precisam`} de você.{semTriagem ? ` ${semTriagem} ainda sem triagem.` : ""}
              {espera ? " Um envio espera o seu ok." : ""}
            </span>
            {t ? <a href={`#/entregas/${encodeURIComponent(t.id)}`}>Ler a entrega</a> : null}
          </div>
        ) : null}
        <ListaDeEmails vis={vis} enviados={enviados} pid={pid} lista={lista} fazer={fazer} adiar={adiar} redesenhar={redesenhar} trocarLente={trocarLente} />
      </>
    );
  }

  const faixa =
    caixa.modo === "demonstracao" ? (
      <div className="gm-faixa" data-tour="email.conector" role="status">
        <Ic n="link" />
        <span>
          <b>Conecte o Gmail no Claude: claude.ai → Configurações → Conectores.</b>
          Até lá, esta é uma caixa de demonstração: o que você faz aqui vale só nela, e nada sai de verdade.
        </span>
        <a href="#/config/conectores">Ver os conectores</a>
      </div>
    ) : null;

  return (
    <div className={`gm-app ${S.lado ? "" : "sem-lado"} ${gaveta ? "gav" : ""}`} id="gm-app" ref={raiz}>
      {lado}
      <main className="gm-centro">
        <div className="gm-busca" data-tour="email.filtros">
          <button
            className="btn-ic nu"
            id="gm-menu"
            data-tour="email.menu"
            title="Mostrar ou esconder as pastas"
            onClick={() => {
              if (matchMedia("(max-width: 760px)").matches) setGaveta((g) => !g);
              else {
                S.lado = !S.lado;
                redesenhar();
              }
            }}
          >
            <Ic n="menu" />
          </button>
          <label className="gm-busca-campo" data-tour="email.busca">
            <Ic n="search" />
            <input
              id="gm-q"
              placeholder="Pesquisar e-mail"
              autoComplete="off"
              value={S.q}
              onChange={(e) => {
                S.q = e.target.value;
                S.pagina = 1;
                S.foco = -1;
                if (id && S.q.trim()) ir("email");
                redesenhar();
              }}
            />
          </label>
          <button className="btn-ic nu some-m" id="gm-atalhos" data-tour="email.atalhos" title="Atalhos do teclado" onClick={(e) => abrirMenu(e.currentTarget, <MenuAtalhos />)}>
            <Ic n="zap" />
          </button>
          <button className="btn p" id="gm-triar" data-tour="email.rodar" title="Rodar a triagem agora, fora do horário da rotina" onClick={() => void triar()}>
            <Ic n="sparkle" />
            <span className="some-m">Triar agora</span>
          </button>
        </div>
        {faixa}
        <div className="gm-folha" id="gm-folha">
          {folha}
        </div>
      </main>
      <div className="gm-veu" id="gm-veu" onClick={() => setGaveta(false)} />
      {menu ? <MenuFlutuante de={menu.de}>{menu.conteudo}</MenuFlutuante> : null}
      {janela ? <Escrever key={janela.n} inicial={janela} avisar={avisar} aoFechar={() => setJanela(null)} /> : null}
    </div>
  );
}

function MenuAtalhos() {
  return (
    <>
      <h4>Atalhos do teclado</h4>
      {ATALHOS.map(([k, o]) => (
        <div key={k} className="gm-atalho">
          <kbd>{k}</kbd>
          <span>{o}</span>
        </div>
      ))}
    </>
  );
}

/** Um menu (`.menu` da casca) junto do botão que o abriu. */
function MenuFlutuante({ de, children }: { de: HTMLElement; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const r = de.getBoundingClientRect();
    const w = ref.current?.offsetWidth ?? 240;
    const h = ref.current?.offsetHeight ?? 200;
    const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    const top = r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6;
    setPos({ top, left });
  }, [de]);
  return (
    <div className="menu" ref={ref} style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}>
      {children}
    </div>
  );
}

// ====================================================================================================== as linhas
function ListaDeEmails({
  vis,
  enviados,
  pid,
  lista,
  fazer,
  adiar,
  redesenhar,
  trocarLente,
}: {
  vis: EmailT[];
  enviados: Enviado[];
  pid: Pasta;
  lista: { carregando: boolean; erro?: string | null };
  fazer: (a: string, ids: string[]) => Promise<{ ok: boolean }>;
  adiar: (de: HTMLElement, ids: string[]) => void;
  redesenhar: () => void;
  trocarLente: (d: string) => void;
}) {
  const parar = (e: EventoDeMouse) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const vazio = (pid === "enviados" ? enviados.length : vis.length) ? null : lista.carregando ? (
    <div className="gm-vazio">
      <Ic n="giro" className="gira" />
      <p>Lendo a caixa…</p>
    </div>
  ) : lista.erro ? (
    <div className="gm-vazio">
      <Ic n="info" />
      <p>Não deu para ler esta pasta: {lista.erro}</p>
      <button className="btn" id="gm-de-novo" onClick={() => void caixa.atualizar("manual").then(redesenhar)}>
        Tentar de novo
      </button>
    </div>
  ) : (
    <div className="gm-vazio">
      <Ic n={S.q ? "search" : "okc"} />
      <p>{S.q ? "Nenhum e-mail com isso." : pid === "entrada" ? "Nada aqui. Bom trabalho!" : "Nada nesta pasta."}</p>
    </div>
  );
  return (
    <div className="gm-lista" data-tour="email.lista">
      {pid === "enviados"
        ? enviados.map((x, k) => (
            <div key={x.id ?? k} className="gm-linha lido">
              <span className="gm-chk" />
              <span className="gm-est" />
              <span className="gm-de">Para: {x.para}</span>
              <span className="gm-txt">
                <b>{x.assunto || "(sem assunto)"}</b>
                <span> — {x.trecho}</span>
              </span>
              <span className="gm-ets">{x.estado === "enviando" ? <span className="gm-et">enviando</span> : x.estado === "falhou" ? <span className="gm-et perigo">não saiu</span> : null}</span>
              <span className="gm-hora">{x.hora}</span>
            </div>
          ))
        : vis.map((m, k) => (
            <a key={m.id} className={`gm-linha ${m.lido ? "lido" : ""} ${S.sel.has(m.id) ? "sel" : ""} ${S.foco === k ? "foco" : ""}`} href={rotaDe(m.id)} data-m={m.id}>
              <label
                className="gm-chk"
                title="Selecionar"
                onClick={(e) => {
                  e.stopPropagation();
                  if ((e.target as HTMLElement).tagName !== "INPUT") e.preventDefault();
                }}
              >
                <input
                  type="checkbox"
                  data-sel={m.id}
                  checked={S.sel.has(m.id)}
                  onChange={(e) => {
                    if (e.target.checked) S.sel.add(m.id);
                    else S.sel.delete(m.id);
                    redesenhar();
                  }}
                />
              </label>
              <button
                className={m.estrela ? "gm-est on" : "gm-est"}
                data-estrela={m.id}
                title={m.estrela ? "Tirar a estrela" : "Marcar com estrela"}
                onClick={(e) => {
                  parar(e);
                  void fazer("estrela", [m.id]);
                }}
              >
                {m.estrela ? "★" : "☆"}
              </button>
              <span className="gm-de">{m.de}</span>
              <span className="gm-txt">
                <b>{m.assunto}</b>
                <span> — {m.trecho}</span>
              </span>
              <span className="gm-ets">
                <Etiquetas m={m} aoLente={trocarLente} />
                {m.anexos?.length ? (
                  <span className="gm-clip" title={`${m.anexos.length} anexo${m.anexos.length > 1 ? "s" : ""}`}>
                    <Ic n="file" />
                  </span>
                ) : null}
              </span>
              <span className="gm-hora">
                {m.adiado ? (
                  <span className="gm-adiado">
                    <Ic n="clock" />
                    {m.adiado}
                  </span>
                ) : (
                  m.hora
                )}
              </span>
              <span className="gm-rap">
                <button className="btn-ic nu" data-um="arquivar" title="Arquivar" onClick={(e) => (parar(e), void fazer("arquivar", [m.id]))}>
                  <Ic n="box" />
                </button>
                <button className="btn-ic nu" data-um="lido" title={m.lido ? "Marcar como não lido" : "Marcar como lido"} onClick={(e) => (parar(e), void fazer("lido", [m.id]))}>
                  <Ic n={m.lido ? "mail" : "okc"} />
                </button>
                <button className="btn-ic nu" id={`gm-adiar-${k}`} data-um="adiar" title="Adiar" onClick={(e) => (parar(e), adiar(e.currentTarget, [m.id]))}>
                  <Ic n="clock" />
                </button>
                <button className="btn-ic nu" data-um="tarefa" title="Virar tarefa na Agenda" onClick={(e) => (parar(e), void fazer("tarefa", [m.id]))}>
                  <Ic n="calcheck" />
                </button>
              </span>
            </a>
          ))}
      {vazio}
    </div>
  );
}

// ====================================================================================================== a leitura
const pedidoDeVariante = (m: EmailT, v: string, texto: string) =>
  `/rascunho ${v === "curto" ? "mais curta" : "mais formal"}: reescreva a minha resposta ao e-mail ${caixa.limpo(m.id)} (rota email/${caixa.limpo(m.id)}). ` +
  `${v === "curto" ? "Só as frases essenciais, no máximo três." : "A mesma mensagem, com saudação e despedida formais."} Não envie. No fim, ponha só o texto novo entre <rascunho> e </rascunho>.\n\nA resposta de agora:\n${texto}`;
const pedidoDeResposta = (m: EmailT, extra: string) =>
  `/rascunho a resposta ao e-mail ${caixa.limpo(m.id)} (rota email/${caixa.limpo(m.id)}), no meu tom. ${extra} Não envie. No fim, ponha só o texto do rascunho entre <rascunho> e </rascunho>.`;
const variantePronta = (m: EmailT, v: string) => (v === "curto" ? m.curto || VARIANTES.get(m.id)?.curto : m.formal || VARIANTES.get(m.id)?.formal);

function Leitura({
  m,
  lst,
  avisar,
  fazer,
  adiar,
  abrirMenu,
  fecharMenu,
  voltarSeSaiu,
  escrever,
  irPasta,
  ref_,
}: {
  m: EmailT;
  lst: EmailT[];
  avisar: Avisar;
  fazer: (a: string, ids: string[], o?: { valor?: boolean }) => Promise<{ ok: boolean }>;
  adiar: (de: HTMLElement, ids: string[], depois?: (r: { ok: boolean }) => void) => void;
  abrirMenu: (de: HTMLElement, c: ReactNode) => void;
  fecharMenu: () => void;
  voltarSeSaiu: () => void;
  escrever: (j: { para: string; assunto: string; corpo: string }) => void;
  irPasta: (p: Pasta) => void;
  ref_: { current: { responder: () => void } };
}) {
  const [variante, setVariante] = useState("original");
  const [respondendo, setRespondendo] = useState(false);
  const [girando, setGirando] = useState<{ id: string; v: string } | null>(null);
  const [rev, setRev] = useState(0); // muda quando o texto da resposta é trocado por fora (o Claude escreveu, uma decisão)
  const [enviando, setEnviando] = useState(false);
  const ed = useRef<HTMLDivElement>(null);
  const caixaResp = useRef<HTMLElement>(null);
  useEffect(() => {
    setVariante("original");
    setRespondendo(false);
    setEnviando(false);
  }, [m.id]);

  const responder = () => {
    setRespondendo(true);
    requestAnimationFrame(() => {
      ed.current?.focus();
      caixaResp.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };
  ref_.current = { responder };

  const g = grupoDe(m.grupo);
  const k = lst.indexOf(m);
  const { paragrafos, imagens } = corpoSeguro(m.corpo || [m.trecho]);

  async function pedirRascunho(v: string, pedido: string) {
    setGirando({ id: m.id, v });
    try {
      const t = await caixa.pedirTexto(pedido, { tela: `E-mail › ${caixa.limpo(m.end)}` });
      if (!t) throw new Error("o Claude não devolveu texto.");
      if (v === "novo") {
        m.rascunho = t;
        setVariante("original");
        avisar("Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.");
      } else {
        VARIANTES.set(m.id, { ...(VARIANTES.get(m.id) || {}), [v]: t });
        avisar(`Reescrito pelo Claude: ${v === "curto" ? "mais curta" : "mais formal"}`);
      }
      setRev((x) => x + 1);
    } catch (e: any) {
      avisar(`O Claude não escreveu: ${e?.message || "deu errado."}`, { erro: true, duracao: 6000 });
      if (v !== "novo") setVariante("original");
    } finally {
      setGirando(null);
    }
  }

  function ensinar(novo: { id: string; nome: string }) {
    fecharMenu();
    // o pedido leva só o endereço e o grupo: nada do conteúdo do e-mail. A regra só é gravada depois do seu sim no chat
    const end = caixa.limpo(m.end);
    chatUi.abrir(`/triagem-email Aprender: e-mails de ${end} são “${novo.nome}”`);
    avisar("Mande a mensagem no chat: o Claude escreve a linha da regra e só a grava em email/CLAUDE.md depois do seu sim.", { duracao: 6000 });
  }

  async function enviar() {
    const texto = ed.current?.innerText.trim() || "";
    if (!texto) {
      ed.current?.focus();
      avisar("Escreva a resposta antes de enviar.");
      return;
    }
    setEnviando(true);
    try {
      await caixa.enviar({ para: [m.end], assunto: /^re:/i.test(m.assunto) ? m.assunto : `Re: ${m.assunto}`, corpo: texto, em_resposta_a: m.id });
      setRespondendo(false);
      feitoPasso("pedir");
      avisar(caixa.modo === "demonstracao" ? "Enviado na caixa de demonstração (nada sai de verdade)." : "Enviando. O e-mail sai agora.");
    } catch (err: any) {
      avisar(err?.message || "Não deu para enviar.", { erro: true, duracao: 6000 });
    } finally {
      setEnviando(false);
    }
  }
  async function decidir(decisao: "aprovar" | "recusar") {
    if (!m.exec) return;
    try {
      await ponte.post(`/api/aprovacoes/${encodeURIComponent(m.exec)}`, { decisao });
      if (decisao === "aprovar") {
        feitoPasso("aprovar");
        avisar("Aprovado. O Claude está enviando.");
      } else avisar("Recusado. Nada foi enviado.");
    } catch (e: any) {
      avisar(`${decisao === "aprovar" ? "A aprovação" : "A recusa"} não foi registrada: ${e?.message || "a ponte recusou."}`, { erro: true });
    }
  }
  function acao(a: string, alvo: HTMLElement) {
    if (a === "adiar") adiar(alvo, [m.id], (r) => r?.ok && voltarSeSaiu());
    else if (a === "naolido") {
      void caixa.agir("lido", [m.id], { valor: false }).then((r) => r.ok && avisar("Marcado como não lido."));
      ir("email");
    } else
      void fazer(a, [m.id]).then((r) => {
        if (r?.ok && (a === "arquivar" || a === "feito")) voltarSeSaiu();
      });
  }

  // ---------------------------------------------------------------- a resposta
  const ex = estadoExec(m.exec);
  const r: any = m.exec ? loja.exec(m.exec) : null;
  const env = caixa.envio(m.id);
  const cab = (ic: ReactNode, t: ReactNode, extra?: ReactNode) => (
    <div className="gm-resp-cab">
      {ic}
      <span>{t}</span>
      {extra}
    </div>
  );
  let resposta: ReactNode;
  if (m.grupo === "news")
    resposta = (
      <div className="gm-caixa">
        {cab(<Ic n="file" />, "Newsletter")}
        <p className="suave">O Claude não responde newsletters: só resume em uma linha e guarda o que for útil.</p>
        <div className="gm-botoes">
          <button
            className="btn"
            data-a="guardar"
            data-tour="email.guardar"
            onClick={async () => {
              const x = await loja.criar(`Guardar na memória o resumo da newsletter do e-mail ${caixa.limpo(m.id)}`, { modelo: "haiku", origem: "voce", tela: "E-mail" });
              if (x)
                avisar(
                  <>
                    O Claude está guardando. <a href={`#/entregas/${encodeURIComponent(x.id)}`}>Acompanhar</a>
                  </>,
                );
            }}
          >
            <Ic n="book" />
            Guardar o resumo na memória
          </button>
          <button
            className="btn perigo"
            data-a="descadastrar"
            data-tour="email.descadastrar"
            onClick={async () => {
              const x = await loja.criar(`Cancelar a inscrição da newsletter de ${caixa.limpo(m.end)} (e-mail ${caixa.limpo(m.id)})`, { modelo: "haiku", origem: "voce", tela: "E-mail" });
              if (!x) return;
              avisar("Pedido enviado. Aviso quando estiver pronto.");
              ir("entregas/" + x.id);
            }}
          >
            Cancelar a inscrição
          </button>
        </div>
      </div>
    );
  else if (ex === "aguardando")
    resposta = (
      <div className="gm-caixa espera">
        {cab(<Ic n="relc" className="st feito" />, "Resposta pronta, esperando o seu ok")}
        <pre className="gm-rasc">{r?.rascunho || m.rascunho}</pre>
        <p className="p suave">Enviar é agir fora do LifeOS, então o Claude parou aqui. Nada saiu ainda.</p>
        <div className="gm-botoes">
          <a className="btn" href={`#/aprovacoes/${encodeURIComponent(String(r?.id ?? m.exec))}`} data-tour="email.revisar">
            <Ic n="inbox" />
            Revisar em Aprovações
          </a>
          <span className="direita">
            <button className="btn" data-a="recusar" data-tour="email.recusar" onClick={() => void decidir("recusar")}>
              Recusar
            </button>
            <button className="btn ok" data-a="aprovar" data-tour="email.aprovar" onClick={() => void decidir("aprovar")}>
              <Ic n="check" />
              Aprovar e enviar
            </button>
          </span>
        </div>
      </div>
    );
  else if (env?.estado === "enviando" || ex === "andando")
    resposta = (
      <div className="gm-caixa">
        {cab(<Ic n="giro" className="st atencao gira" />, "Enviando…", caixa.modo === "espelho" ? <span className="p suave direita">o Claude manda pelo Gmail em instantes</span> : null)}
        <pre className="gm-rasc">{env?.texto || r?.rascunho || m.rascunho}</pre>
      </div>
    );
  else if (env?.estado === "enviado")
    resposta = (
      <div className="gm-caixa">
        {cab(
          <Ic n="okc" className="st sucesso" />,
          "Enviado",
          <span className="p suave direita">
            {ha(env.quando)}
            {caixa.modo === "demonstracao" ? " · na caixa de demonstração, nada sai de verdade" : ""} ·{" "}
            <a
              href="#/email"
              onClick={(e) => {
                e.preventDefault();
                irPasta("enviados");
              }}
            >
              ver em Enviados
            </a>
          </span>,
        )}
        <pre className="gm-rasc">{env.texto}</pre>
      </div>
    );
  else if (ex === "feito")
    resposta = (
      <div className="gm-caixa">
        {cab(
          <Ic n="okc" className="st sucesso" />,
          "Enviado",
          <span className="p suave direita">
            {ha(r?.fim || Date.now())} · <a href={`#/entregas/${encodeURIComponent(String(r?.id))}`}>ver a entrega</a>
          </span>,
        )}
        <pre className="gm-rasc">{r?.rascunho || m.rascunho}</pre>
      </div>
    );
  else if (m.rascunho || respondendo || env?.estado === "falhou") {
    const rascunho = m.rascunho || env?.texto || "";
    const texto = variante === "original" ? rascunho : variantePronta(m, variante) || rascunho;
    const gira = !!girando && girando.id === m.id;
    resposta = (
      <div className={gira ? "gm-caixa gm-compor girando" : "gm-caixa gm-compor"}>
        {cab(
          <Ic n="arrowleft" />,
          `Responder para ${m.de}`,
          m.rascunho ? (
            <span className="gm-sug">
              <Ic n="sparkle" />o Claude escreveu no seu tom
            </span>
          ) : null,
        )}
        {env?.estado === "falhou" ? (
          <div className="aviso">
            <Ic n="info" />
            <span>
              O envio anterior não saiu{env.erro ? `: ${env.erro}` : ""}. O texto continua aqui.
            </span>
          </div>
        ) : ex === "recusado" ? (
          <div className="aviso">
            <Ic n="info" />
            <span>Você recusou o envio anterior. O rascunho continua aqui.</span>
          </div>
        ) : null}
        {gira ? (
          <p className="gm-girando">
            <Ic n="giro" className="gira" />O Claude está {girando!.v === "novo" ? "escrevendo o rascunho" : `reescrevendo: ${girando!.v === "curto" ? "mais curta" : "mais formal"}`}…
          </p>
        ) : null}
        <div
          key={`${m.id}|${variante}|${rev}`}
          className="gm-rasc-ed"
          id="cv-rasc"
          data-tour="email.rascunho"
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          data-ph="Escreva a resposta, ou peça ao Claude"
          ref={(el) => {
            (ed as { current: HTMLDivElement | null }).current = el;
            if (el && el.dataset.pronto !== "1") {
              el.innerText = texto;
              el.dataset.pronto = "1";
            }
          }}
        />
        <div className="gm-botoes">
          <button className="btn pri gm-enviar" data-a="enviar" data-tour="email.enviar" disabled={enviando} onClick={() => void enviar()}>
            <Ic n="send" />
            Enviar
          </button>
          {m.rascunho ? (
            <div className="seg" id="cv-var" data-tour="email.variantes">
              {(
                [
                  ["original", "Original"],
                  ["curto", "Mais curta"],
                  ["formal", "Mais formal"],
                ] as const
              ).map(([v, nome]) => (
                <button
                  key={v}
                  data-v={v}
                  className={variante === v ? "on" : undefined}
                  onClick={() => {
                    if (v !== "original" && !variantePronta(m, v)) {
                      const atual = ed.current?.innerText.trim() || m.rascunho || "";
                      setVariante(v);
                      void pedirRascunho(v, pedidoDeVariante(m, v, atual));
                      return;
                    }
                    setVariante(v);
                    if (v !== "original") avisar(`Reescrito pelo Claude: ${v === "curto" ? "mais curta" : "mais formal"}`);
                  }}
                >
                  {nome}
                </button>
              ))}
            </div>
          ) : (
            <button
              className="btn"
              data-a="redigir"
              data-tour="email.pedir"
              disabled={gira}
              onClick={() => {
                const ideia = ed.current?.innerText.trim();
                void pedirRascunho("novo", pedidoDeResposta(m, ideia ? `O que eu quero dizer: ${ideia}` : ""));
              }}
            >
              <Ic n="sparkle" />
              Pedir ao Claude
            </button>
          )}
          <span className="p suave direita gm-aviso-env">Enviar manda na hora</span>
        </div>
      </div>
    );
  } else
    resposta = (
      <div className="gm-botoes gm-resp-vazio">
        <button className="btn" data-a="responder" data-tour="email.resp-responder" onClick={responder}>
          <Ic n="arrowleft" />
          Responder
        </button>
        <button
          className="btn"
          data-a="encaminhar"
          data-tour="email.encaminhar"
          onClick={() =>
            escrever({
              para: "",
              assunto: `Enc: ${m.assunto}`,
              corpo: `\n\n---------- Mensagem encaminhada ----------\nDe: ${m.de} <${m.end}>\nAssunto: ${m.assunto}\n\n${paragrafos.join("\n\n")}`,
            })
          }
        >
          <Ic n="send" />
          Encaminhar
        </button>
        {(m.decisoes || []).map((d, i) => (
          <button
            key={i}
            className="btn"
            data-dec={i}
            data-tour="email.decisao"
            onClick={() => {
              if (d.rascunho) {
                m.rascunho = d.rascunho;
                setVariante("original");
                setRev((x) => x + 1);
                avisar("Rascunho escrito pelo Claude. Revise antes de enviar.");
                return;
              }
              setRespondendo(true);
              void pedirRascunho("novo", pedidoDeResposta(m, `Siga o caminho nº ${i + 1} das decisões sugeridas na triagem deste e-mail.`));
            }}
          >
            <Ic n="sparkle" />
            {d.txt}
          </button>
        ))}
        <span className="p suave">{m.semRascunho || "Este e-mail só informa: o Claude não escreveu resposta."}</span>
      </div>
    );

  const botao = (a: string, ic: string, title: string, tour: string, extra: Record<string, string> = {}) => (
    <button className="btn-ic nu" data-a={a} data-tour={tour} title={title} onClick={(e) => acao(a, e.currentTarget)} {...extra}>
      <Ic n={ic} />
    </button>
  );
  return (
    <>
      <div className="gm-barra">
        <a className="btn-ic nu" href="#/email" data-tour="email.voltar" title="Voltar para a caixa">
          <Ic n="arrowleft" />
        </a>
        {botao("arquivar", "box", "Arquivar", "email.arquivar")}
        {botao("feito", m.feito ? "inbox" : "check", m.feito ? "Voltar para a caixa" : "Feito: sai da caixa", "email.feito")}
        {botao("naolido", "mail", "Marcar como não lido", "email.naolido")}
        {botao("adiar", "clock", "Adiar", "email.adiar", { id: "gm-adiar-ler" })}
        {botao("tarefa", "calcheck", "Virar tarefa na Agenda", "email.tarefa")}
        <button
          className="btn-ic nu"
          id="cv-regra"
          data-tour="email.regra"
          title="Mudar o grupo deste remetente"
          onClick={(e) =>
            abrirMenu(
              e.currentTarget,
              <>
                <h4>E-mails de {m.de} vão para</h4>
                {GRUPOS.map((gg) => (
                  <button key={gg.id} type="button" data-novo={gg.id} onClick={() => gg.id !== m.grupo && ensinar(gg)}>
                    <Ic n={gg.id === m.grupo ? "check" : gg.ic} />
                    {gg.nome}
                  </button>
                ))}
              </>,
            )
          }
        >
          <Ic n="tag" />
        </button>
        <span className="gm-pag" data-tour="email.ler-pag">
          {k >= 0 ? `${k + 1} de ${lst.length}` : ""}
          {k > 0 ? (
            <a className="btn-ic nu" href={rotaDe(lst[k - 1]!.id)} title="Mais novo">
              <Ic n="arrowleft" />
            </a>
          ) : null}
          {k >= 0 && k < lst.length - 1 ? (
            <a className="btn-ic nu" href={rotaDe(lst[k + 1]!.id)} title="Mais antigo">
              <Ic n="chevright" />
            </a>
          ) : null}
        </span>
      </div>
      <article className="gm-ler">
        <h1 className="gm-assunto" data-tour="email.assunto">
          {m.assunto} <span className={`gm-et ${g.cls}`}>{g.nome}</span>
          <Etiquetas m={m} />
        </h1>
        <div className="gm-resumo" data-tour="email.resumo">
          <Ic n="sparkle" />
          <div>
            <b>Resumo do Claude</b>
            <span>{m.resumo || m.trecho}</span>
            {m.suspeito ? <span className="gm-suspeito">Este e-mail tenta dar ordens: o Claude o tratou só como dado.</span> : null}
          </div>
        </div>
        <section className="gm-msg" data-tour="email.mensagem">
          <div className="gm-rem" data-tour="email.remetente">
            <span className="gm-av" style={{ background: corAvatar(m.de) }}>
              {iniciais(m.de)}
            </span>
            <div className="gm-rem-txt">
              <div>
                <b>{m.de}</b> <span className="gm-end">&lt;{m.end}&gt;</span>
              </div>
              <small>para mim</small>
            </div>
            <span className="gm-quando">
              {m.dia === "hoje" ? "hoje, " : ""}
              {m.hora}
            </span>
            <button className={m.estrela ? "gm-est on" : "gm-est"} data-estrela={m.id} data-tour="email.estrela" title={m.estrela ? "Tirar a estrela" : "Marcar com estrela"} onClick={() => void fazer("estrela", [m.id])}>
              {m.estrela ? "★" : "☆"}
            </button>
            <button className="btn-ic nu" data-a="responder" data-tour="email.responder" title="Responder" onClick={responder}>
              <Ic n="arrowleft" />
            </button>
          </div>
          <div className="gm-corpo" data-tour="email.corpo">
            {caixa.carregandoCorpo(m.id) ? (
              <p className="gm-carregando">
                <Ic n="giro" className="gira" />
                Abrindo a mensagem…
              </p>
            ) : (
              paragrafos.map((p, i) => (
                <p key={i}>
                  {p.split("\n").map((l, j) => (
                    <span key={j}>
                      {j ? <br /> : null}
                      {l}
                    </span>
                  ))}
                </p>
              ))
            )}
            {imagens ? (
              <p className="gm-bloq">
                <Ic n="image" />
                <span>Imagens bloqueadas ({imagens}). O LifeOS mostra só o texto do e-mail: imagens de fora podem avisar ao remetente que você abriu.</span>
              </p>
            ) : null}
          </div>
          {m.anexos?.length ? (
            <div className="gm-anexos" data-tour="email.anexos">
              {m.anexos.map((a, i) => (
                <span key={i} className="gm-anexo">
                  <Ic n="file" />
                  <span>{a}</span>
                  <small>{(/\.([a-z0-9]{2,5})$/i.exec(a)?.[1] || "arquivo").toUpperCase()}</small>
                </span>
              ))}
            </div>
          ) : null}
          {m.liga?.length ? (
            <div className="gm-liga" data-tour="email.ligacoes">
              {m.liga.map((l, i) => (
                <a key={i} href={`#/${String(l.rota || "").replace(/^[#/]+/, "").replace(/[^\w\-/.%À-ÿ]/g, "")}`}>
                  <Ic n="link" />
                  {l.txt}
                </a>
              ))}
            </div>
          ) : null}
        </section>
        <section className="gm-resp" id="cv-resp" data-tour="email.resposta" ref={caixaResp}>
          {resposta}
        </section>
      </article>
    </>
  );
}

// ====================================================================================================== escrever
/** A janela "Nova mensagem" do canto. Nada sai sem o clique em Enviar (o clique é o ok). */
function Escrever({ inicial, avisar, aoFechar }: { inicial: Janela; avisar: Avisar; aoFechar: () => void }) {
  const [para, setPara] = useState(inicial.para);
  const [assunto, setAssunto] = useState(inicial.assunto);
  const [txt, setTxt] = useState(inicial.corpo);
  const [min, setMin] = useState(false);
  const [ocupado, setOcupado] = useState<"" | "claude" | "enviar">("");
  const rPara = useRef<HTMLInputElement>(null);
  const rTxt = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    (inicial.para ? rTxt.current : rPara.current)?.focus();
  }, [inicial.para]);

  async function pedir() {
    const a = assunto.trim();
    const p = para.trim();
    if (!txt.trim() && !a) {
      rTxt.current?.focus();
      avisar("Diga em poucas palavras o que você quer dizer.");
      return;
    }
    setOcupado("claude");
    try {
      const t = await caixa.pedirTexto(
        `/rascunho um e-mail novo${p ? ` para ${caixa.limpo(p)}` : ""}, no meu tom.${a ? ` Assunto: ${a}.` : ""}${txt.trim() ? ` O que eu quero dizer: ${txt.trim()}` : ""} Não envie. No fim, ponha só o texto do e-mail entre <rascunho> e </rascunho>.`,
      );
      if (t) {
        setTxt(t);
        avisar("Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar.");
      }
    } catch (err: any) {
      avisar(`O Claude não escreveu: ${err?.message || "deu errado."}`, { erro: true, duracao: 6000 });
    } finally {
      setOcupado("");
    }
  }
  async function enviar() {
    const p = para.trim();
    if (!p) {
      rPara.current?.focus();
      avisar("Para quem vai?");
      return;
    }
    setOcupado("enviar");
    try {
      await caixa.enviar({ para: p, assunto: assunto.trim() || "(sem assunto)", corpo: txt });
      feitoPasso("pedir");
      aoFechar();
      avisar(caixa.modo === "demonstracao" ? "Enviado na caixa de demonstração: está em Enviados (nada sai de verdade)." : "Enviando. O e-mail sai agora.");
    } catch (err: any) {
      avisar(err?.message || "Não deu para enviar.", { erro: true, duracao: 6000 });
      setOcupado("");
    }
  }
  return (
    <div className={min ? "gm-janela min" : "gm-janela"}>
      <div className="gm-j-cab">
        <span>Nova mensagem</span>
        <button className="btn-ic nu" data-j="min" title="Minimizar" onClick={() => setMin((x) => !x)}>
          <Ic n="minus" />
        </button>
        <button className="btn-ic nu" data-j="x" title="Fechar e descartar" onClick={aoFechar}>
          <Ic n="x" />
        </button>
      </div>
      <div className="gm-j-corpo">
        <label className="gm-j-campo">
          <span>Para</span>
          <input id="gm-j-para" ref={rPara} value={para} onChange={(e) => setPara(e.target.value)} autoComplete="off" />
        </label>
        <label className="gm-j-campo">
          <input id="gm-j-assunto" placeholder="Assunto" value={assunto} onChange={(e) => setAssunto(e.target.value)} autoComplete="off" />
        </label>
        <textarea id="gm-j-txt" ref={rTxt} placeholder="Escreva, ou diga ao Claude o que quer dizer e clique em Pedir ao Claude" value={txt} onChange={(e) => setTxt(e.target.value)} />
      </div>
      <div className="gm-j-pe">
        <button className="btn pri gm-enviar" data-j="enviar" disabled={!!ocupado} onClick={() => void enviar()}>
          <Ic n="send" />
          Enviar
        </button>
        <button className="btn" data-j="claude" disabled={!!ocupado} onClick={() => void pedir()}>
          <Ic n="sparkle" />
          Pedir ao Claude
        </button>
        <span className="p suave direita" id="gm-j-nota">
          {ocupado === "claude" ? "O Claude está escrevendo…" : "Enviar manda na hora"}
        </span>
      </div>
    </div>
  );
}
