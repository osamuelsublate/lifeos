// Início: a sua tela de widgets (paginas/inicio.js, da casca antiga em React). Cada parte do LifeOS e cada app tem um
// widget; você arrasta pelo topo, puxa as bordas (direita, esquerda, de baixo e os cantos) para mudar o tamanho e
// escolhe quais ficam (o ícone de grade do topo, "Arrumar os widgets", que manda `lifeos:widgets`). O arranjo é
// guardado neste navegador e nas preferências do cofre. Computador: 12 colunas · tablet: 6 · celular: uma coluna.
import { Janela, useAvisos } from "@lifeos/ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as KE, type PointerEvent as PE } from "react";
import { Ic } from "../../icones.tsx";
import { loja } from "../../loja.ts";
import type { PropsDaArea } from "../../rotas.ts";
import { listaDeApps } from "../apps/dados.ts";
import { COLS, arranjo, arrumar, colide, completar, gravarPassos, lerPassos, por, quandoFalharGuardar, restaurar, salvar, sincronizarArranjo, tirar, type Item } from "./arranjo.ts";
import { dados, ligarDados } from "./dados.ts";
import { catalogo, type Tam, type Widget } from "./widgets.tsx";

const LINHA = 76;
const VAO = 12;
const BORDAS: Array<[string, string]> = [
  ["e", "Arraste para alargar ou estreitar"],
  ["w", "Arraste para alargar ou estreitar"],
  ["s", "Arraste para mudar a altura"],
  ["se", "Arraste para mudar o tamanho"],
  ["sw", "Arraste para mudar o tamanho"],
];
const tamDe = (w: number, h: number): Tam => (h <= 2 || w <= 2 ? "p" : w >= 6 && h >= 4 ? "g" : "m");
type Vista = Item & { ref?: Item };

interface Gesto {
  tipo: "mover" | "tamanho";
  lado: string;
  fim: number;
  id: string;
  no: HTMLElement;
  it: Vista;
  vs: Vista[] | null;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  r: DOMRect;
  comecou: boolean;
  lugar: string;
  px?: number;
  py?: number;
  ox?: number;
  oy?: number;
  cx?: number;
  cy?: number;
  trocou?: Vista | null;
}

export function Inicio({ aoTitulo }: PropsDaArea) {
  useSyncExternalStore(dados.assinar, () => dados.versao);
  useSyncExternalStore(listaDeApps.assinar, () => listaDeApps.versao);
  useSyncExternalStore(
    (f) => loja.em("muda", f),
    () => loja.versao,
  );
  const avisar = useAvisos();
  const [, setV] = useState(0);
  const refazer = useCallback(() => setV((v) => v + 1), []);
  const grade = useRef<HTMLDivElement>(null);
  const nos = useRef(new Map<string, HTMLElement>());
  const gesto = useRef<Gesto | null>(null);
  const flip = useRef<Map<string, DOMRect> | null>(null);
  const [cols, setCols] = useState(COLS);
  const [sombra, setSombra] = useState<Item | null>(null);
  const [medida, setMedida] = useState("");
  const [janela, setJanela] = useState(false);
  const [menu, setMenu] = useState<{ id: string; topo: number; direita: number } | null>(null);

  useEffect(() => {
    ligarDados();
    aoTitulo("LifeOS");
    quandoFalharGuardar((m) => avisar(m, { erro: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cat = catalogo();
  const widget = (id: string): Widget | undefined => cat.find((x) => x.id === id);

  // ---------------------------------------------------------------- colunas conforme a largura
  const modo = useCallback(() => (matchMedia("(max-width: 760px)").matches ? 1 : (grade.current?.clientWidth ?? 1200) < 1000 ? 6 : COLS), []);
  useLayoutEffect(() => {
    const g = grade.current;
    if (!g) return;
    setCols(modo());
    const ro = new ResizeObserver(() => setCols(modo()));
    ro.observe(g);
    return () => ro.disconnect();
  }, [modo]);
  /** No tablet o arranjo de 12 colunas é desenhado pela metade; no celular, uma coluna, na ordem do arranjo. */
  const vista = (c = cols): Vista[] => {
    if (c === COLS) return arranjo.itens;
    if (c === 1) {
      let y = 0;
      return [...arranjo.itens]
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((it) => {
          const v = { ref: it, id: it.id, x: 0, y, w: 1, h: it.h };
          y += it.h;
          return v;
        });
    }
    const v = arranjo.itens.map((it) => ({ ref: it, id: it.id, x: Math.floor(it.x / 2), y: it.y, w: Math.max(2, Math.round(it.w / 2)), h: it.h }));
    arrumar(v, null, 6);
    return v;
  };

  // ---------------------------------------------------------------- o que muda sozinho (preferências, apps novos)
  const versoes = `${dados.versao}|${listaDeApps.versao}|${loja.versao}`;
  useEffect(() => {
    if (!loja.estado) return;
    let mudou = false;
    if (!gesto.current && sincronizarArranjo()) mudou = true;
    if (completar(cat)) {
      comAnimacao(() => {});
      mudou = true;
    }
    if (mudou) refazer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versoes]);

  // FLIP: os vizinhos deslizam até o lugar novo em vez de pular
  function comAnimacao(fn: () => void) {
    flip.current ??= new Map([...nos.current].map(([id, no]) => [id, no.getBoundingClientRect()]));
    fn();
    refazer();
  }
  useLayoutEffect(() => {
    const antes = flip.current;
    if (!antes) return;
    flip.current = null;
    for (const [id, no] of nos.current) {
      const a = antes.get(id);
      if (!a || no.classList.contains("arrastando")) continue;
      const d = no.getBoundingClientRect();
      const dx = a.left - d.left;
      const dy = a.top - d.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      no.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 180, easing: "cubic-bezier(.2,.7,.3,1)" });
    }
  });

  // ---------------------------------------------------------------- arrastar e redimensionar
  const medir = () => {
    const r = grade.current!.getBoundingClientRect();
    const c = modo();
    return { r, c, cw: (r.width - VAO * (c - 1)) / c };
  };
  const refDe = (id: string) => arranjo.itens.find((x) => x.id === id);
  const gravarVista = (vs: Vista[]) => {
    for (const v of vs) {
      if (!v.ref) continue;
      v.ref.x = v.x * 2;
      v.ref.w = Math.min(COLS, v.w * 2);
      v.ref.y = v.y;
      v.ref.h = v.h;
    }
    arrumar(arranjo.itens);
  };
  // "fixed" pode ser relativo a um ancestral com transform (a entrada da página): mede a diferença e compensa
  const corrigir = (g: Gesto) => {
    const r2 = g.no.getBoundingClientRect();
    g.ox = r2.left - g.r.left;
    g.oy = r2.top - g.r.top;
    g.no.style.left = g.r.left - g.ox + "px";
    g.no.style.top = g.r.top - g.oy + "px";
  };
  const aoApertar = (e: PE<HTMLDivElement>) => {
    if (e.button !== 0 || modo() === 1) return;
    const alvo = e.target as HTMLElement;
    const no = alvo.closest<HTMLElement>(".wd");
    if (!no) return;
    const borda = alvo.closest<HTMLElement>(".wd-borda");
    const cab = alvo.closest(".wd-cab");
    if (!borda && (!cab || alvo.closest("a, .wd-menu, input"))) return;
    const id = no.dataset.w!;
    const vs = modo() === COLS ? null : vista(modo());
    const it = vs ? vs.find((x) => x.id === id) : refDe(id);
    if (!it) return;
    const r = no.getBoundingClientRect();
    gesto.current = { tipo: borda ? "tamanho" : "mover", lado: borda?.dataset.lado || "", fim: it.x + it.w, id, no, it, vs, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, r, comecou: false, lugar: `${it.x},${it.y},${it.w},${it.h}` };
    grade.current!.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const rolo = useRef(0);
  const conteudo = () => document.getElementById("conteudo") || document.scrollingElement;
  const aoMover = (e: { clientX: number; clientY: number }) => {
    const g = gesto.current;
    if (!g) return;
    g.px = e.clientX;
    g.py = e.clientY;
    if (!g.comecou) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5) return;
      g.comecou = true;
      // o widget sai do fluxo da grade (fica preso ao ponteiro): sem isto a grade encolheria até a sombra entrar e o
      // #conteudo, rolado até o fim, pularia para cima no começo do arrasto
      if (grade.current) grade.current.style.minHeight = `${grade.current.offsetHeight}px`;
      document.body.classList.add("wd-mexendo");
      Object.assign(g.no.style, { width: g.r.width + "px", height: g.r.height + "px", left: g.r.left + "px", top: g.r.top + "px" });
      g.no.classList.add("arrastando");
      if (g.tipo === "tamanho") g.no.classList.add("redimensionando");
      corrigir(g);
      setSombra({ ...g.it });
      document.body.dataset.lado = g.lado;
      if (g.tipo === "mover") rolo.current = requestAnimationFrame(rolagem);
    }
    const { r, c, cw } = medir();
    const lista: Vista[] = g.vs || arranjo.itens;
    const min = widget(g.id)?.min ?? [3, 2];
    if (g.tipo === "mover") {
      const left = e.clientX - g.dx;
      const top = e.clientY - g.dy;
      // o widget fica sob o ponteiro mesmo quando a página rola no meio do arrasto: mede onde ele caiu e compensa
      g.cx ||= 0;
      g.cy ||= 0;
      g.no.style.transform = `translate(${left - g.r.left + g.cx}px, ${top - g.r.top + g.cy}px)`;
      const onde = g.no.getBoundingClientRect();
      const ex = left - onde.left;
      const ey = top - onde.top;
      if (Math.abs(ex) > 0.5 || Math.abs(ey) > 0.5) {
        g.cx += ex;
        g.cy += ey;
        g.no.style.transform = `translate(${left - g.r.left + g.cx}px, ${top - g.r.top + g.cy}px)`;
      }
      const x = Math.max(0, Math.min(c - g.it.w, Math.round((left - r.left) / (cw + VAO))));
      const y = Math.max(0, Math.round((top - r.top) / (LINHA + VAO)));
      // quanto do menor dos dois está coberto (0 a 1), com o arrastado onde o ponteiro o leva
      const coberto = (o: Item) => {
        const ql = r.left + o.x * (cw + VAO);
        const qt = r.top + o.y * (LINHA + VAO);
        const qw = o.w * (cw + VAO) - VAO;
        const qh = o.h * (LINHA + VAO) - VAO;
        const ow = Math.min(left + g.r.width, ql + qw) - Math.max(left, ql);
        const oh = Math.min(top + g.r.height, qt + qh) - Math.max(top, qt);
        return ow <= 0 || oh <= 0 ? 0 : (ow * oh) / Math.min(g.r.width * g.r.height, qw * qh);
      };
      if (g.trocou && coberto(g.trocou) < 0.7) g.trocou = null;
      if (x !== g.it.x || y !== g.it.y) {
        // lugar livre: vai. Ocupado: só toma o lugar do outro quando cobre 70% dele (ou de si mesmo, se for o menor)
        const batem = lista.filter((o) => o !== g.it && colide({ id: "", x, y, w: g.it.w, h: g.it.h }, o));
        let troca: Vista | null = null;
        let maior = 0;
        for (const o of batem) {
          if (o === g.trocou) continue;
          const f = coberto(o);
          if (f >= 0.7 && f > maior) {
            maior = f;
            troca = o;
          }
        }
        if (!batem.length || troca) {
          const ax = g.it.x;
          const ay = g.it.y;
          if (troca) {
            const igual = troca.w === g.it.w;
            const ty = troca.y;
            g.it.x = g.it.w <= troca.w ? Math.max(troca.x, Math.min(troca.x + troca.w - g.it.w, x)) : Math.max(0, Math.min(c - g.it.w, igual ? troca.x : x));
            if (igual) troca.x = ax;
            if (ty > ay) {
              g.it.y = ty + troca.h;
              arrumar(lista, null, c, g.it);
            } else {
              g.it.y = ty;
              troca.y = ay;
            }
            g.trocou = troca;
          } else {
            g.it.x = x;
            g.it.y = y;
          }
          const t = troca;
          comAnimacao(() => arrumar(lista, g.it, c, t));
          setSombra({ ...g.it });
        }
      }
    } else {
      const mw = c === COLS ? min[0] : Math.ceil(min[0] / 2);
      const passoX = cw + VAO;
      const passoY = LINHA + VAO;
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      const minW = mw * passoX - VAO;
      const minH = min[1] * passoY - VAO;
      let L = g.r.left;
      let R = g.r.right;
      let B = g.r.bottom;
      if (g.lado.includes("e")) R = Math.min(r.right, Math.max(L + minW, R + dx));
      if (g.lado.includes("w")) L = Math.max(r.left, Math.min(R - minW, L + dx));
      if (g.lado.includes("s")) B = Math.max(g.r.top + minH, Math.min(g.r.top + 12 * passoY - VAO, B + dy));
      Object.assign(g.no.style, { left: L - (g.ox ?? 0) + "px", width: R - L + "px", height: B - g.r.top + "px" });
      let { x, w, h } = g.it;
      if (g.lado.includes("e")) w = Math.max(mw, Math.min(c - x, Math.round((R - r.left + VAO) / passoX) - x));
      if (g.lado.includes("w")) {
        x = Math.max(0, Math.min(g.fim - mw, Math.round((L - r.left) / passoX)));
        w = g.fim - x;
      }
      if (g.lado.includes("s")) h = Math.max(min[1], Math.min(12, Math.round((B - g.r.top + VAO) / passoY)));
      setMedida(`${c === COLS ? w : w * 2} × ${h}`);
      if (x !== g.it.x || w !== g.it.w || h !== g.it.h) {
        Object.assign(g.it, { x, w, h });
        comAnimacao(() => arrumar(lista, g.it, c));
        setSombra({ ...g.it });
      }
    }
  };
  // perto do topo ou do fim da janela, a página rola sozinha enquanto você arrasta
  function rolagem() {
    const g = gesto.current;
    if (!g || !g.comecou || g.tipo !== "mover") {
      rolo.current = 0;
      return;
    }
    const M = 110;
    const teto = document.getElementById("topo")?.getBoundingClientRect().bottom || 0;
    const H = innerHeight;
    const py = g.py ?? 0;
    const v = py > H - M ? Math.min(1, (py - (H - M)) / M) : py < teto + M ? -Math.min(1, (teto + M - py) / M) : 0;
    const el = conteudo();
    if (v && el) {
      const y0 = el.scrollTop;
      el.scrollBy({ top: Math.sign(v) * (4 + Math.abs(v) * 20), behavior: "instant" as ScrollBehavior });
      if (el.scrollTop !== y0) aoMover({ clientX: g.px ?? 0, clientY: py });
    }
    rolo.current = requestAnimationFrame(rolagem);
  }
  const soltar = () => {
    const g = gesto.current;
    if (!g) return;
    gesto.current = null;
    cancelAnimationFrame(rolo.current);
    rolo.current = 0;
    document.body.classList.remove("wd-mexendo");
    delete document.body.dataset.lado;
    if (!g.comecou) return;
    if (grade.current) grade.current.style.minHeight = "";
    setSombra(null);
    setMedida("");
    g.no.classList.remove("arrastando", "redimensionando");
    Object.assign(g.no.style, { transform: "", width: "", height: "", left: "", top: "" });
    if (g.vs) gravarVista(g.vs);
    else arrumar(arranjo.itens);
    const ref = refDe(g.id);
    if (ref?.novo) delete ref.novo;
    comAnimacao(() => {});
    salvar();
    if (g.lugar !== `${g.it.x},${g.it.y},${g.it.w},${g.it.h}`) document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "widget" }));
  };
  // pelo teclado: setas movem, Shift + setas mudam o tamanho (com o foco na alça do widget)
  const aoTeclar = (e: KE<HTMLDivElement>) => {
    const al = (e.target as HTMLElement).closest(".wd-alca");
    if (!al || !/^Arrow/.test(e.key) || modo() !== COLS) return;
    e.preventDefault();
    const id = al.closest<HTMLElement>(".wd")!.dataset.w!;
    const it = refDe(id);
    const min = widget(id)?.min ?? [3, 2];
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!it || !d) return;
    if (e.shiftKey) {
      it.w = Math.max(min[0], Math.min(COLS - it.x, it.w + d[0]));
      it.h = Math.max(min[1], Math.min(12, it.h + d[1]));
    } else if (d[1] > 0) {
      const abaixo = arranjo.itens.filter((o) => o !== it && o.x < it.x + it.w && it.x < o.x + o.w && o.y >= it.y + it.h).sort((a, b) => a.y - b.y)[0];
      if (abaixo) it.y = abaixo.y + abaixo.h;
    } else {
      it.x = Math.max(0, Math.min(COLS - it.w, it.x + d[0]));
      it.y = Math.max(0, it.y + d[1]);
    }
    comAnimacao(() => {
      arrumar(arranjo.itens, it);
      arrumar(arranjo.itens);
    });
    salvar();
    requestAnimationFrame(() => nos.current.get(id)?.querySelector<HTMLElement>(".wd-alca")?.focus());
  };

  // ---------------------------------------------------------------- o menu ⋯ e a janela "Widgets"
  useEffect(() => {
    const abrir = () => setJanela(true);
    document.addEventListener("lifeos:widgets", abrir);
    return () => document.removeEventListener("lifeos:widgets", abrir);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".menu") && !t.closest(".wd-menu")) setMenu(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const abrirMenu = (id: string, botao: HTMLElement) => {
    if (menu?.id === id) return setMenu(null);
    const r = botao.getBoundingClientRect();
    setMenu({ id, topo: r.bottom + 6, direita: Math.max(8, innerWidth - r.right) });
  };
  const tirarDoInicio = (id: string) => {
    const w = widget(id);
    if (id === "passos") gravarPassos({ ...lerPassos(), fechado: 1 });
    comAnimacao(() => tirar(id));
    avisar(
      <>
        {w?.curto || w?.nome || id} saiu do Início. Para trazer de volta, use <b>Arrumar os widgets</b>, no ícone de grade do topo.
      </>,
    );
  };
  /** No celular: troca de lugar com o vizinho, sem achatar o arranjo do computador. */
  const subirDescer = (id: string, passo: number) => {
    const it = refDe(id);
    const ord = [...arranjo.itens].sort((a, c) => a.y - c.y || a.x - c.x);
    const o = it ? ord[ord.indexOf(it) + passo] : undefined;
    if (!it || !o) return;
    [it.x, it.y, o.x, o.y] = [o.x, o.y, it.x, it.y];
    comAnimacao(() => arrumar(arranjo.itens));
    salvar();
  };

  // ---------------------------------------------------------------- a grade
  const vs = gesto.current?.vs ?? vista();
  const largura = (it: Item) => it.w * (cols === COLS ? 1 : cols === 6 ? 2 : 4);
  const estilo = (it: Item): CSSProperties => ({ gridColumn: `${it.x + 1} / span ${it.w}`, gridRow: `${it.y + 1} / span ${it.h}`, order: it.y * 100 + it.x, ["--h" as string]: it.h });
  const ehArrastado = (id: string) => gesto.current?.comecou && gesto.current.id === id;
  const mw = menu ? widget(menu.id) : undefined;
  return (
    <div className="pagina tela-cheia">
      <div className="wgrade" id="wgrade" data-tour="inicio.grade" ref={grade} style={{ ["--cols" as string]: cols }} onPointerDown={aoApertar} onPointerMove={aoMover} onPointerUp={soltar} onPointerCancel={soltar} onKeyDown={aoTeclar}>
        {vs.map((it) => {
          const w = widget(it.id);
          if (!w) return null;
          const ww = largura(it);
          const t: Tam = cols === 1 ? "m" : tamDe(ww, it.h);
          const n = w.conta?.() || 0;
          const novo = !!(it.ref || it).novo;
          const g = gesto.current;
          const cls = ["wd", `t-${t}`, ehArrastado(it.id) && "arrastando", ehArrastado(it.id) && g?.tipo === "tamanho" && "redimensionando"].filter(Boolean).join(" ");
          const Corpo = w.Corpo;
          return (
            <section
              key={it.id}
              className={cls}
              data-w={it.id}
              data-tour={w.tour}
              style={estilo(it)}
              ref={(no) => {
                if (no) nos.current.set(it.id, no);
                else nos.current.delete(it.id);
              }}
            >
              <header className="wd-cab" data-tour="inicio.mover">
                <button className="wd-alca" title="Arraste para mudar de lugar (ou use as setas; Shift + setas muda o tamanho)" aria-label={`Mover ${w.nome}`}>
                  <Ic n="grid" />
                </button>
                <Ic n={w.ic} className="wd-ic" />
                <a className="wd-nome" data-tour="inicio.nome" href={`#/${w.rota}`} title={`Abrir ${w.curto || w.nome}`}>
                  {w.nome}
                </a>
                {novo ? <span className="rotulo marca">novo</span> : null}
                {w.de === "app" ? (
                  <span className="wd-de" title="Um app seu">
                    app
                  </span>
                ) : w.de === "artefato" ? (
                  <span className="wd-de" title="Um artefato: vivo, lê as notas">
                    artefato
                  </span>
                ) : null}
                <span className="wd-conta" hidden={!n}>
                  {n || ""}
                </span>
                <button className="btn-ic nu wd-menu" id={`wdm-${it.id.replace(/[^\w-]/g, "-")}`} data-tour="inicio.menu" title="Abrir e tirar do Início" onClick={(e) => abrirMenu(it.id, e.currentTarget)}>
                  <Ic n="dots" />
                </button>
              </header>
              <div className="wd-corpo">
                <Corpo id={it.id} w={ww} h={it.h} t={t} />
              </div>
              {BORDAS.map(([l, tt]) => (
                <span key={l} className={`wd-borda ${l}`} data-lado={l} data-tour={l === "se" ? "inicio.tamanho" : undefined} title={tt} aria-hidden="true" />
              ))}
              {ehArrastado(it.id) && medida ? <span className="wd-medida">{medida}</span> : null}
            </section>
          );
        })}
        {sombra ? <div className="wd-sombra" style={estilo(sombra)} /> : null}
      </div>
      {menu && mw ? (
        <div className="menu" style={{ position: "fixed", top: menu.topo, right: menu.direita }}>
          <h4>{mw.nome}</h4>
          {cols === 1 ? (
            <>
              <button onClick={() => (subirDescer(menu.id, -1), setMenu(null))}>
                <Ic n="arrowup" />
                Subir
              </button>
              <button onClick={() => (subirDescer(menu.id, 1), setMenu(null))}>
                <Ic n="chevdown" />
                Descer
              </button>
              <hr />
            </>
          ) : null}
          <a href={`#/${mw.rota}`} onClick={() => setMenu(null)}>
            <Ic n="external" />
            Abrir {mw.curto || mw.nome}
          </a>
          <button data-tira="1" onClick={() => (tirarDoInicio(menu.id), setMenu(null))}>
            <Ic n="x" />
            Tirar do Início
          </button>
        </div>
      ) : null}
      <JanelaDosWidgets
        aberta={janela}
        aoFechar={() => setJanela(false)}
        cat={cat}
        aoMudar={(id, sim) => {
          const w = widget(id);
          if (!w) return;
          comAnimacao(() => {
            if (sim) {
              if (id === "passos") {
                const s = lerPassos();
                delete s.fechado;
                gravarPassos(s);
              }
              por(w);
            } else tirar(id);
          });
        }}
        aoRestaurar={() => {
          restaurar(cat);
          refazer();
          avisar("O Início voltou ao arranjo original.");
        }}
      />
    </div>
  );
}

const GRUPOS: Array<[Widget["de"], string, string]> = [
  ["lifeos", "Do LifeOS", "vêm com o LifeOS e entram no Início sozinhos"],
  ["app", "Seus apps", "todo app que você cria ganha um"],
  ["artefato", "Artefatos", "um artefato vivo também pode ficar aqui"],
];
function JanelaDosWidgets({ aberta, aoFechar, cat, aoMudar, aoRestaurar }: { aberta: boolean; aoFechar: () => void; cat: Widget[]; aoMudar: (id: string, sim: boolean) => void; aoRestaurar: () => void }) {
  const tem = new Set(arranjo.itens.map((x) => x.id));
  return (
    <Janela
      aberta={aberta}
      aoFechar={aoFechar}
      classe="wd-janela"
      titulo={
        <span className="linha-flex">
          <Ic n="dash" />
          Widgets do Início
        </span>
      }
      rodape={
        <>
          <button className="btn" id="wd-rest" onClick={aoRestaurar}>
            <Ic n="refresh" />
            Restaurar o arranjo original
          </button>
          <button className="btn pri" data-fechar="" onClick={aoFechar}>
            Pronto
          </button>
        </>
      }
    >
      <div className="wd-cat" id="wd-cat">
        <p className="p suave">No Início, arraste um widget pelo topo para mudar de lugar e puxe as bordas dele para mudar o tamanho, como numa janela.</p>
        {GRUPOS.map(([g, n, d]) => (
          <section key={g}>
            <h4>
              {n}
              <small className="suave">{d}</small>
            </h4>
            {cat
              .filter((w) => w.de === g)
              .map((w) => (
                <label key={w.id} className="wd-cat-i">
                  <input type="checkbox" data-wid={w.id} checked={tem.has(w.id)} onChange={(e) => aoMudar(w.id, e.currentTarget.checked)} />
                  <Ic n={w.ic} />
                  <span>{w.nome}</span>
                  <small>
                    {w.tam[0]} × {w.tam[1]}
                  </small>
                </label>
              ))}
          </section>
        ))}
      </div>
    </Janela>
  );
}
