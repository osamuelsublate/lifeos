// A compatibilidade: uma rota ainda não reescrita abre a página antiga, que é a casca de hoje (front/) num iframe na
// rota equivalente (`/?embutida=1#/<rota>`). A ponte, vendo o `?embutida=1`, deixa a página ser embutida pela mesma
// origem e esconde o topo e o chat dela (casca/public/embutida.css): o topo e o chat são os da casca nova.
//
// O iframe é um só e fica montado: trocar de rota só troca o hash dele (sem recarregar). Os dois lados se seguem:
// - a casca nova navega → o hash do iframe é trocado com `location.replace` (sem entrada nova no histórico);
// - um link dentro da página antiga navega → o endereço da casca nova acompanha com `history.replaceState`.
// Da página antiga a casca nova também lê o título (a trilha e o contexto do chat), leva os atalhos "/" e Ctrl+K
// para o chat novo e traz para o chat novo o "peça ao Claude" (`abrirPaleta`) e as sugestões discutidas (`discutir`).
import { useEffect, useRef } from "react";

export interface Ganchos {
  /** O título da página antiga mudou (`[...item, área, 'LifeOS'].join(' · ')`). */
  aoTitulo: (titulo: string) => void;
  /** Um link dentro da página antiga levou a outra rota. */
  aoNavegar: (caminho: string) => void;
  /** "/" ou Ctrl+K dentro da página antiga, ou um `abrirPaleta(texto)` dela. */
  aoPedirChat: (texto?: string) => void;
  /** Uma sugestão discutida (`discutir`) na página antiga: o HTML da conversa dela, desde a pergunta. */
  aoDiscutir: (html: string) => void;
  /** A conversa da sugestão mudou na casca de hoje (a resposta de um botão chegou). */
  aoMudarDiscussao: (html: string) => void;
}

/** O que a casca nova manda para a página antiga (o tema, os eventos do topo, os cliques espelhados). */
export const compat = {
  quadro: null as HTMLIFrameElement | null,
  doc(): Document | null {
    try {
      return compat.quadro?.contentDocument ?? null;
    } catch {
      return null;
    }
  },
  tema(t: string) {
    const raiz = compat.doc()?.documentElement;
    if (raiz) raiz.dataset.tema = t;
  },
  /** Dispara um evento de documento (`lifeos:widgets`, `lifeos:boasvindas`…) na casca de hoje. */
  evento(nome: string, detalhe?: unknown) {
    const w = compat.quadro?.contentWindow as (Window & typeof globalThis) | null | undefined;
    const d = compat.doc();
    if (w && d?.documentElement) d.dispatchEvent(new w.CustomEvent(nome, { detail: detalhe }));
  },
  /** Clica, na casca de hoje, no botão que corresponde ao da sugestão espelhada no chat novo. */
  clicarEspelhado(b: HTMLElement): boolean {
    const d = compat.doc();
    if (!d) return false;
    const attrs = ["data-chat-acao", "data-chat-resp", "data-chat-resp-ok", "data-chat-parar", "data-chat-faz", "data-chat-tarefa"];
    for (const a of attrs) {
      const v = b.getAttribute(a);
      if (v === null) continue;
      const extra = a === "data-chat-resp" ? `[data-q="${CSS.escape(b.dataset.q || "")}"][data-o="${CSS.escape(b.dataset.o || "")}"]` : "";
      const alvo = d.querySelector<HTMLElement>(`#chat-msgs [${a}="${CSS.escape(v)}"]${extra}`);
      if (alvo) {
        alvo.click();
        return true;
      }
    }
    return false;
  },
};

const caminhoDoHash = (h: string) => h.replace(/^#\/?/, "").split("?")[0] ?? "";

export function Compat({ caminho, ganchos }: { caminho: string; ganchos: Ganchos }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const g = useRef(ganchos);
  g.current = ganchos;
  // o endereço do iframe só é montado uma vez; depois, só o hash muda
  const src = useRef(`/?embutida=1${new URLSearchParams(location.search).has("semtour") ? "&semtour" : ""}#/${caminho}`);

  // a casca nova navegou: troca o hash do iframe sem criar entrada no histórico
  useEffect(() => {
    const w = ref.current?.contentWindow;
    try {
      if (w && w.location.href !== "about:blank" && caminhoDoHash(w.location.hash) !== caminho) w.location.replace(`${w.location.pathname}${w.location.search}#/${caminho}`);
    } catch {
      /* ainda carregando: o src já tem a rota */
    }
  }, [caminho]);

  useEffect(() => {
    compat.quadro = ref.current;
    return () => {
      compat.quadro = null;
    };
  }, []);

  const aoCarregar = () => {
    const quadro = ref.current;
    const w = quadro?.contentWindow as (Window & typeof globalThis) | null | undefined;
    const d = quadro?.contentDocument;
    if (!w || !d?.documentElement || !d.head || w.location.href === "about:blank") return;
    d.documentElement.dataset.tema = document.documentElement.dataset.tema || "escuro";

    // a rota: um link dentro da página antiga
    w.addEventListener("hashchange", () => g.current.aoNavegar(caminhoDoHash(w.location.hash)));

    // o título (trilha e contexto do chat)
    const titulo = () => g.current.aoTitulo(d.title);
    titulo();
    new w.MutationObserver(titulo).observe(d.head, { subtree: true, childList: true, characterData: true });

    // "/" e Ctrl+K vão para o chat novo (antes da casca de hoje, que levaria ao chat dela, escondido)
    w.addEventListener(
      "keydown",
      (e) => {
        const alvo = e.target as HTMLElement | null;
        const digitando = !!alvo?.matches?.("input, textarea, select, [contenteditable]");
        if (d.querySelector(".veu, .tour")) return;
        if ((e.key === "/" && !digitando) || (e.key === "k" && (e.metaKey || e.ctrlKey))) {
          e.preventDefault();
          e.stopImmediatePropagation();
          g.current.aoPedirChat();
        }
      },
      true,
    );

    // o chat da casca de hoje está fora da tela; quando uma página antiga o usa, o pedido vem para o chat novo:
    // - `abrirPaleta(texto)` escreve na barra dele e dá foco: o texto vem para a barra nova;
    // - `discutir(...)` acrescenta a conversa e dá foco: a conversa dela vem para o chat novo (os botões ficam lá e
    //   são clicados por `compat.clicarEspelhado`).
    const msgsAntigas = () => d.querySelector("#chat-msgs");
    const contar = () => msgsAntigas()?.querySelectorAll(":scope > .chat-m").length ?? 0;
    let visto = contar();
    let inicioDaDiscussao = -1;
    const htmlDesde = (k: number) =>
      [...(msgsAntigas()?.querySelectorAll(":scope > .chat-m") ?? [])]
        .slice(k)
        .map((x) => x.outerHTML)
        .join("");
    d.addEventListener("focusin", (e) => {
      const alvo = e.target as HTMLInputElement | null;
      if (alvo?.id !== "chat-in") return;
      const texto = alvo.value;
      alvo.value = "";
      alvo.blur();
      const agora = contar();
      if (agora > visto) {
        inicioDaDiscussao = Math.max(visto, agora - 2);
        g.current.aoDiscutir(htmlDesde(inicioDaDiscussao));
      } else g.current.aoPedirChat(texto);
      visto = agora;
    });
    const espiar = () => {
      const m = msgsAntigas();
      if (!m) return;
      new w.MutationObserver(() => {
        if (inicioDaDiscussao >= 0) g.current.aoMudarDiscussao(htmlDesde(inicioDaDiscussao));
      }).observe(m, { childList: true, subtree: true, characterData: true });
    };
    if (msgsAntigas()) espiar();
    else setTimeout(espiar, 1000);
  };

  return <iframe ref={ref} className="compat-quadro" src={src.current} title="Página do LifeOS" onLoad={aoCarregar} />;
}
