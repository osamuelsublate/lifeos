// A casca nova: o topo (marca, trilha, demonstração, widgets, sino, tema, perfil), as abas com os contadores, o
// roteador por hash (as mesmas rotas de hoje) e o chat flutuante. O conteúdo de cada rota é a página nova, quando já
// reescrita (`casarPagina`, a partir da onda 7.3), ou a página antiga pela compatibilidade (Compat.tsx).
import { useAvisos } from "@lifeos/ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { chat } from "./chat/estado.ts";
import { Chat, chatUi } from "./chat/Chat.tsx";
import { Compat, compat } from "./Compat.tsx";
import { Ic } from "./icones.tsx";
import { loja } from "./loja.ts";
import { ponte } from "./ponte.ts";
import { AREAS, SUB_CLAUDE, areaDe, caminhoAtual, casarArea, casarPagina, ir, naClaude, redirecionar, rotaSegura, temPaginaNova } from "./rotas.ts";
import { ha, htmlRestrito } from "./texto.ts";

type Tema = "claro" | "escuro";
const temaAtual = (): Tema => (document.documentElement.dataset.tema === "claro" ? "claro" : "escuro");

function definirTema(t: Tema, { guardar = true } = {}) {
  document.documentElement.dataset.tema = t;
  if (guardar) {
    try {
      localStorage.setItem("lifeos-tema", t); // a mesma escolha da casca de hoje
    } catch {
      /* ok */
    }
  }
  compat.tema(t);
}

/** Os contadores das abas (as mesmas regras da casca de hoje). */
const CONTADOR: Record<string, () => number> = {
  agenda: loja.tarefasAbertas,
  email: loja.emailsPrecisam,
  entregas: loja.entregasNovas,
  aprovacoes: loja.aguardando,
  memoria: loja.entradaPendente,
  claude: loja.rodando,
};

interface Menu {
  de: string;
  conteudo: ReactNode;
  topo: number;
  direita?: number;
  esquerda?: number;
  largura?: number;
}

export function Casca() {
  useSyncExternalStore(
    (f) => loja.em("muda", f),
    () => loja.versao,
  );
  const avisar = useAvisos();
  const [caminho, setCaminho] = useState(() => caminhoAtual());
  const [titulo, setTitulo] = useState("LifeOS");
  const [tema, setTema] = useState<Tema>(temaAtual);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [foraDoAr, setForaDoAr] = useState(false);
  const abas = useRef<HTMLElement>(null);

  // ── o roteador por hash
  useEffect(() => {
    const ler = () => {
      const c = caminhoAtual();
      const novo = redirecionar(c);
      if (novo !== null) {
        location.replace("#/" + novo);
        return;
      }
      setCaminho(c);
      setMenu(null);
      // a página nova diz o nome do item aberto (`trilha`); a antiga, pelo título do iframe
      if (temPaginaNova(c)) setTitulo("LifeOS");
    };
    ler();
    addEventListener("hashchange", ler);
    return () => removeEventListener("hashchange", ler);
  }, []);
  const area = areaDe(caminho);
  const achada = casarPagina(caminho);
  const nova = achada?.pagina;
  const areaNova = achada ? undefined : casarArea(caminho);
  useEffect(() => {
    chat.caminho = caminho;
    document.body.dataset.area = area || "inicio";
  }, [caminho, area]);

  // ── a trilha e o título: a área (com as partes do Claude) e o que a página disser do item aberto
  const a = AREAS.find((x) => x.id === area);
  const sub = naClaude(area) && area !== "claude" ? SUB_CLAUDE.find(([id]) => id === area) : undefined;
  const nome = sub ? sub[1] : naClaude(area) ? "Claude" : a?.nome;
  const partes = titulo.split(" · ").filter((x) => x && x !== "LifeOS");
  const k = nome ? partes.lastIndexOf(nome) : -1;
  const extra = (k >= 0 ? partes.slice(0, k) : nome ? [] : partes).filter((t) => t !== nome);
  useEffect(() => {
    document.title = [...extra, nome, "LifeOS"].filter(Boolean).join(" · ");
  });
  /** O nome da tela para o chat (área › item), como na casca de hoje. */
  const contexto = [nome, ...[...extra].reverse()].filter(Boolean).join(" › ") || "Início";

  // ── o tema
  const trocarTema = useCallback(() => {
    const t: Tema = temaAtual() === "escuro" ? "claro" : "escuro";
    definirTema(t);
    setTema(t);
    compat.evento("lifeos:feito", "tema");
  }, []);
  useEffect(() => definirTema(temaAtual(), { guardar: false }), []);

  // ── a ponte: hidratar, avisos de erro, entrega pronta, fora do ar
  useEffect(() => {
    loja.carregar().catch((err) => avisar(`Não deu para ler o LifeOS da ponte: ${err?.message}`, { erro: true, duracao: 8000 }));
    const pararErro = loja.em("erro", (e) => avisar(String((e.detail as { mensagem?: string })?.mensagem || "A ponte recusou."), { erro: true }));
    // o pedido feito pelo chat avisa no próprio chat; os outros, num aviso (a página antiga já avisa por conta própria)
    const pararEntrega = loja.em("entrega", (e) => {
      const d = e.detail as { id: string; entrega: { titulo: string } };
      const c = caminhoAtual();
      if (!temPaginaNova(c) || c === `entregas/${d.id}`) return;
      avisar(
        <>
          <b>{d.entrega.titulo}</b> <a href={`#/entregas/${encodeURIComponent(d.id)}`}>Abrir</a>
        </>,
        { duracao: 6000 },
      );
    });
    let mostrarT: ReturnType<typeof setTimeout> | undefined;
    let tentarT: ReturnType<typeof setTimeout> | undefined;
    const tentar = async () => {
      try {
        await ponte.get("/api/saude");
      } catch {
        tentarT = setTimeout(tentar, 3000);
      }
    };
    const pararConexao = ponte.aoMudarConexao(async (fora) => {
      clearTimeout(mostrarT);
      clearTimeout(tentarT);
      if (fora) {
        mostrarT = setTimeout(() => setForaDoAr(ponte.foraDoAr), 1500); // um soluço do SSE não pisca a tela
        tentarT = setTimeout(tentar, 3000);
        return;
      }
      setForaDoAr(false);
      try {
        await loja.carregar();
      } catch {
        /* o SSE corrige */
      }
      chat.religar();
      avisar("A ponte voltou. Tudo em dia de novo.");
    });
    // os "passos" do onboarding (pedir pelo chat, trocar o tema) são da casca de hoje: o evento vai para ela
    const passo = (e: Event) => compat.evento("lifeos:feito", (e as CustomEvent).detail);
    document.addEventListener("lifeos:feito", passo);
    return () => {
      pararErro();
      pararEntrega();
      pararConexao();
      document.removeEventListener("lifeos:feito", passo);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── os atalhos de teclado (com o foco na casca nova; com o foco na página antiga, quem trata é ela ou Compat.tsx)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      const digitando = !!alvo?.matches?.("input, textarea, select, [contenteditable]");
      if (document.querySelector(".veu") && e.key !== "Escape") return;
      if ((e.key === "/" && !digitando) || (e.key === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        chatUi.abrir();
      } else if (e.key === "Escape") setMenu(null);
      else if ((e.key === "?" || e.key === "c") && !digitando && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // a ajuda (o tour da página) e a captura rápida são da casca de hoje: a tecla vai para ela
        const w = compat.quadro?.contentWindow as (Window & typeof globalThis) | null | undefined;
        const d = compat.doc();
        if (w && d) {
          e.preventDefault();
          d.body.dispatchEvent(new w.KeyboardEvent("keydown", { key: e.key, bubbles: true }));
        }
      } else if (e.key === "g" && !digitando) {
        // "g" + letra, como no GitHub
        const prox = (ev: KeyboardEvent) => {
          const destino = ({ i: "", h: "agenda", g: "agenda", d: "diario", l: "email", e: "entregas", a: "atividade", p: "aprovacoes", s: "skills", r: "rotinas", m: "memoria", c: "claude" } as Record<string, string>)[ev.key];
          if (destino !== undefined) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            ir(destino);
          }
          removeEventListener("keydown", prox, true);
        };
        addEventListener("keydown", prox, true);
        setTimeout(() => removeEventListener("keydown", prox, true), 1200);
      }
    };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, []);

  // ── os menus do topo: fecham ao clicar fora, com Esc, ao trocar de rota e quando o foco vai para a página antiga
  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".menu") && !document.getElementById(menu.de)?.contains(t)) setMenu(null);
    };
    const saiu = () => setMenu(null);
    document.addEventListener("mousedown", fora);
    addEventListener("blur", saiu);
    return () => {
      document.removeEventListener("mousedown", fora);
      removeEventListener("blur", saiu);
    };
  }, [menu]);
  const abrirMenu = (de: string, conteudo: ReactNode, { direita = true, largura }: { direita?: boolean; largura?: number } = {}) => {
    if (menu?.de === de) {
      setMenu(null);
      return;
    }
    const r = document.getElementById(de)?.getBoundingClientRect();
    if (!r) return;
    setMenu({ de, conteudo, topo: r.bottom + 6, ...(direita ? { direita: Math.max(8, innerWidth - r.right) } : { esquerda: r.left }), largura });
  };

  // ── as abas: os apps fixados antes de Apps; as que não cabem vão para o "Mais"
  const prefs = loja.estado?.preferencias || {};
  const fixados: string[] = Array.isArray(prefs.apps_fixados) ? prefs.apps_fixados.filter((x: unknown) => typeof x === "string") : [];
  const listaDeApps: any[] = Array.isArray(loja.estado?.apps?.apps) ? loja.estado.apps.apps : [];
  const apps = fixados.map((id) => {
    const x = listaDeApps.find((y) => y?.slug === id || y?.id === id);
    return { id, nome: String(x?.nome ?? id), ic: String(x?.icone ?? x?.ic ?? "apps") };
  });
  const areaAcesa = naClaude(area) ? "claude" : area;
  const noApp = area === "apps" ? apps.find((x) => caminho === `apps/${x.id}` || caminho.startsWith(`apps/${x.id}/`)) : undefined;
  const linha: Array<{ id: string; nome: string; ic: string; on: boolean; n: number; marca?: boolean; fixado?: boolean }> = [];
  for (const x of AREAS.filter((y) => !y.oculta)) {
    if (x.id === "apps") for (const f of apps) linha.push({ id: `apps/${f.id}`, nome: f.nome, ic: f.ic, on: f === noApp, n: 0, fixado: true });
    linha.push({ id: x.id, nome: x.nome, ic: x.ic, on: x.id === areaAcesa && !noApp, n: CONTADOR[x.id]?.() ?? 0, marca: x.marca });
  }
  useLayoutEffect(() => ajustarAbas(abas.current));
  useEffect(() => {
    const nav = abas.current;
    if (!nav) return;
    const ro = new ResizeObserver(() => ajustarAbas(nav));
    ro.observe(nav);
    return () => ro.disconnect();
  }, []);

  const naoLidas = loja.naoLidas();
  const abrirSino = () => {
    const lista = loja.notificacoes.slice(0, 6);
    abrirMenu(
      "btn-notif",
      <>
        <h4>Notificações</h4>
        {lista.map((n, i) => (
          <a key={n.id ?? i} href={`#/${rotaSegura(n.rota)}`} style={{ alignItems: "flex-start" }}>
            <Ic n={n.lida ? "pontoc" : "bell"} />
            <span style={{ flex: 1 }}>
              {n.titulo || n.texto ? (
                <>
                  <b>{n.titulo || ""}</b>
                  {n.texto ? (
                    <>
                      <br />
                      {n.texto}
                    </>
                  ) : null}
                </>
              ) : (
                <span dangerouslySetInnerHTML={{ __html: htmlRestrito(n.txt) }} />
              )}
              <br />
              <small className="suave">{ha(n.quando)}</small>
            </span>
          </a>
        ))}
        {lista.length ? null : <p className="p suave" style={{ padding: "6px 8px" }}>Nenhum aviso por enquanto.</p>}
        <hr />
        <a href="#/entregas">
          <Ic n="box" />
          Ver todas as entregas
        </a>
      </>,
      { largura: 340 },
    );
    void loja.lerNotificacoes();
  };
  const abrirPerfil = () =>
    abrirMenu(
      "btn-eu",
      <>
        <h4>você</h4>
        <a href="#/insights">
          <Ic n="bars" />
          Uso do plano
        </a>
        <a href="#/config">
          <Ic n="gear" />
          Configurações
        </a>
        <a href="#/config/conectores">
          <Ic n="link" />
          Conectores
        </a>
        <button onClick={() => (setMenu(null), compat.evento("lifeos:tour-completo", "mapa"))}>
          <Ic n="route" />
          Tour completo
        </button>
        <hr />
        <button id="m-tema" onClick={() => (setMenu(null), trocarTema())}>
          <Ic n={temaAtual() === "escuro" ? "sol" : "moon"} />
          Tema {temaAtual() === "escuro" ? "claro" : "escuro"}
        </button>
        <button onClick={() => (setMenu(null), compat.evento("lifeos:boasvindas"))}>
          <Ic n="ajuda" />
          Boas-vindas e tour
        </button>
        <a href="/tutorial.html" target="_blank" rel="noopener">
          <Ic n="book" />
          Tutorial em página
        </a>
        <a href="/">
          <Ic n="refresh" />
          Voltar para a casca de hoje
        </a>
      </>,
    );
  const abrirMais = () => {
    const fora = [...(abas.current?.querySelectorAll<HTMLAnchorElement>("a[hidden]") ?? [])];
    abrirMenu(
      "abas-mais",
      <>
        {fora.map((x) => (
          <a key={x.getAttribute("href")} href={x.getAttribute("href") ?? "#/"} className={x.classList.contains("on") ? "on" : undefined} dangerouslySetInnerHTML={{ __html: x.innerHTML }} />
        ))}
      </>,
    );
  };

  return (
    <>
      <header className="topo" id="topo">
        <div className="topo-barra">
          <a className="topo-marca" href="#/" title="Início">
            <svg className="logo" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" aria-hidden="true">
              <path d="M16 3.5 27 9.8v12.4L16 28.5 5 22.2V9.8Z" />
              <circle cx="16" cy="16" r="3.4" fill="currentColor" stroke="none" />
            </svg>
          </a>
          <nav className="trilha" id="trilha" aria-label="Onde você está">
            <a href="#/">LifeOS</a>
            {sub ? (
              <>
                <span className="sep">/</span>
                <a href="#/claude">Claude</a>
                <span className="sep">/</span>
                <a href={`#/${sub[0]}`}>{sub[1]}</a>
              </>
            ) : a && a.id ? (
              <>
                <span className="sep">/</span>
                <a href={`#/${a.id}`}>{a.nome}</a>
              </>
            ) : null}
            {extra.map((t, i) => (
              <span key={i} style={{ display: "contents" }}>
                <span className="sep">/</span>
                <a>{t}</a>
              </span>
            ))}
          </nav>
          <div className="topo-acoes">
            <span className="topo-nova" title="A casca nova do LifeOS, em React (fase 7). A de sempre continua em 127.0.0.1:7730/.">
              casca nova · prévia
            </span>
            <span className="topo-demo" id="topo-demo" hidden={loja.motor !== "simulado"} title="O cofre é de demonstração e nada é enviado ao Claude: as etapas e as entregas são feitas pela própria ponte.">
              <Ic n="flask" />
              Demonstração · motor simulado
            </span>
            <button className="btn-ic" id="btn-widgets" title="Arrumar os widgets" hidden={caminho !== ""} onClick={() => (areaNova ? document.dispatchEvent(new CustomEvent("lifeos:widgets")) : compat.evento("lifeos:widgets"))}>
              <Ic n="dash" />
            </button>
            <button className="btn-ic" id="btn-notif" title="Notificações" onClick={abrirSino}>
              <Ic n="bell" />
              <em className="ponto" id="n-notif" hidden={!naoLidas}>
                {naoLidas}
              </em>
            </button>
            <button className="btn-ic nu" id="btn-tema" title={tema === "escuro" ? "Mudar para o tema claro" : "Mudar para o tema escuro"} onClick={trocarTema}>
              <Ic n={tema === "escuro" ? "sol" : "moon"} />
            </button>
            <button className="avatar" id="btn-eu" title="Você" onClick={abrirPerfil}>
              <Ic n="user" />
            </button>
          </div>
        </div>
        <nav className="abas" id="abas" aria-label="Áreas do LifeOS" ref={abas}>
          {linha.map((x) => (
            <a key={x.id} href={`#/${x.id}`} className={x.on ? "on" : undefined} data-area={x.id} data-fixado={x.fixado ? "" : undefined}>
              <Ic n={x.ic} />
              {x.nome}
              {x.n ? <span className={x.marca ? "contador marca" : "contador"}>{x.n}</span> : null}
            </a>
          ))}
          <button className="aba-mais" id="abas-mais" aria-haspopup="menu" onClick={abrirMais}>
            Mais
            <Ic n="chevdown" />
          </button>
        </nav>
      </header>
      <main className={nova || areaNova ? "conteudo" : "conteudo compat"} id="conteudo">
        {nova && achada ? (
          <>
            {naClaude(area) ? (
              <div className="sub-nav">
                <nav className="abas internas" data-tour="claude.nav">
                  {SUB_CLAUDE.map(([id, nomeSub, ic]) => (
                    <a key={id} href={`#/${id}`} className={id === area ? "on" : undefined}>
                      <Ic n={ic} />
                      {nomeSub}
                    </a>
                  ))}
                </nav>
              </div>
            ) : null}
            <div className="pagina tela-cheia" key={caminho}>
              <nova.Componente params={achada.params} trilha={(itens) => setTitulo([...itens, nome].filter(Boolean).join(" · "))} />
            </div>
          </>
        ) : areaNova ? (
          <areaNova.Pagina caminho={caminho} aoTitulo={setTitulo} />
        ) : (
          <Compat
            caminho={caminho}
            ganchos={{
              aoTitulo: setTitulo,
              aoNavegar: (c) => {
                if (c === caminhoAtual()) return;
                history.replaceState(null, "", "#/" + c);
                setCaminho(c);
                setMenu(null);
              },
              aoPedirChat: (t) => chatUi.abrir(t || undefined),
              aoDiscutir: (html) => chat.espelhar(html),
              aoMudarDiscussao: (html) => chat.atualizarEspelho(html),
            }}
          />
        )}
      </main>
      <Chat contexto={contexto} aoClicarNoEspelho={(b) => compat.clicarEspelhado(b)} />
      {menu ? (
        <div className="menu" style={{ top: menu.topo, right: menu.direita, left: menu.esquerda, width: menu.largura }} onClick={(e) => (e.target as HTMLElement).closest("a") && setMenu(null)}>
          {menu.conteudo}
        </div>
      ) : null}
      {foraDoAr ? (
        <div className="fora-do-ar" id="fora-do-ar" role="alert">
          <div className="caixa fora-caixa">
            <div className="vazio">
              <Ic n="pulso" />
              <h3>A ponte do LifeOS não está respondendo</h3>
              <p>Este painel precisa do servidor local para ler o cofre e falar com o Claude. Num terminal, na pasta do LifeOS, rode:</p>
              <div className="fora-cmd">
                <code>npm run dev</code>
              </div>
              <p className="suave p">Tentando de novo sozinho a cada 3 s…</p>
              <button type="button" className="btn pri" onClick={() => void ponte.get("/api/saude").catch(() => {})}>
                <Ic n="refresh" />
                Tentar agora
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Quando as abas não cabem na largura, as últimas vão para o "Mais" (como na casca de hoje). */
function ajustarAbas(nav: HTMLElement | null) {
  const mais = nav?.querySelector<HTMLButtonElement>("#abas-mais");
  if (!nav || !mais) return;
  const itens = [...nav.querySelectorAll<HTMLAnchorElement>("a")];
  itens.forEach((x) => (x.hidden = false));
  mais.hidden = true;
  mais.querySelector(".contador")?.remove();
  if (nav.scrollWidth <= nav.clientWidth + 1) return;
  mais.hidden = false;
  for (let i = itens.length - 1; i > 0 && nav.scrollWidth > nav.clientWidth + 1; i--) itens[i]!.hidden = true;
  const fora = itens.filter((x) => x.hidden);
  mais.classList.toggle("on", fora.some((x) => x.classList.contains("on")));
  const n = fora.reduce((t, x) => t + (parseInt(x.querySelector(".contador")?.textContent ?? "", 10) || 0), 0);
  if (n) mais.insertAdjacentHTML("beforeend", `<span class="contador">${n}</span>`);
  for (let i = itens.length - 1; i > 0 && nav.scrollWidth > nav.clientWidth + 1; i--) if (!itens[i]!.hidden) itens[i]!.hidden = true;
}
