// Memória: o Second Brain no molde do Obsidian, sobre o cofre de verdade (a ponte). Três colunas: o cofre (árvore,
// busca, tags, favoritos), a nota em abas (propriedades + corpo, leitura ⇄ edição) e os painéis (backlinks, links de
// saída, tags, sumário, grafo local, histórico). Uma pasta abre como TABELA das notas, com as propriedades em
// colunas. Vistas do cofre inteiro: grafo 3D (com ajustes) e histórico (commits por dia, você ou o Claude). O lado
// vivo (caixa de entrada, triagem, perguntar, para rever) fica em Vistas.tsx; os artefatos, em Artefatos.tsx.
// Rotas: `memoria`, `memoria/<nota ou pasta>`, `memoria/grafo[/<nota>]`, `memoria/historico[/<caminho>]`,
// `memoria/entrada`, `memoria/triagem`, `memoria/perguntar`, `memoria/artefatos[/<slug>/artefato.md]`.
import { useAvisos } from "@lifeos/ui";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { chatUi } from "../../chat/Chat.tsx";
import { loja } from "../../loja.ts";
import { ir, type PropsDaArea } from "../../rotas.ts";
import { Ic, ha } from "../entregas/comum.tsx";
import { BarraDoArtefato, DirDoArtefato, Galeria, PaginaDoArtefato, StatusDoArtefato } from "./Artefatos.tsx";
import * as K from "./cofre.ts";
import { APP_DA_PASTA, C, ESTAGIOS, FIXAS, GAVETAS, PASTAS, TIPOS_ART, TIPOS_PROP, arquivo, artefatoDaNota, assinar, conteudo, ehLivre, ehPasta, entradas, gavetaDe, ligarCofre, notaDoDia, saidas, tagsDe, type Arquivo, type Commit, type Prop } from "./cofre.ts";
import { GrafoCofre, GrafoLocal } from "./Grafo.tsx";
import { excluir, janelaLixeira, janelaMover, janelaNovaNota, janelaNovaNotaCom, janelaNovaPasta, janelaNovoArtefato, janelaRenomear, janelaTroca, mover, pedirArtefato } from "./Janelas.tsx";
import { chaveDia, csv, curto, dataBr, diaDe, icArq, legivel, marcas, md, num, pl } from "./md.ts";
import { daDe, donoDe, E, guardarGavetas, irMem, prepDe } from "./tela.ts";
import { Ctx, MenuFlutuante, Secao, useFerr, type Ferramentas, type Menu } from "./ui.tsx";
import { calendarioHtml, contadores, DirDaVista, Entrada, ehDia, NavDia, Perguntar, relacionadas, Rever, StatusDaVista, Triagem, verTambem, continuar } from "./Vistas.tsx";
import "./memoria.css";

const RAIZ = "~/lifeos";
const ESPECIAIS: Record<string, [string, string]> = { entrada: ["inbox", "Caixa de entrada"], triagem: ["sprout", "Triagem"], perguntar: ["sparkle", "Perguntar à memória"] };
const EXPLICA: Record<string, [string, string, string]> = {
  notas: ["Notas", "A sua parte do cofre, do seu jeito: crie pastas e subpastas e arraste as notas de uma para outra. O que você captura cai primeiro na caixa de entrada, sem escolher pasta. As ideias amadurecem com o tempo, rabisco → leitura → permanente, e a triagem do Claude liga umas às outras.", "pencil"],
  artefatos: ["Artefatos", "Objetos prontos feitos das notas: páginas, gráficos, calculadoras. Ficam entre a nota e o app, e são os únicos que podem sair do LifeOS, sempre com o seu ok.", "board"],
  registros: ["Registros", "O dado das telas: uma nota por dia, por gasto, por treino, por e-mail. A Agenda, o Diário, o E-mail e os apps leem e mudam estas notas; aqui elas são só para ler, buscar e ligar.", "list"],
};
const DOMINIOS: Array<[string, string, string]> = [
  ["trabalho", "Trabalho", "laptop"],
  ["saude", "Saúde", "heartpulse"],
  ["casa", "Casa", "home"],
  ["financas", "Finanças", "wallet"],
  ["pessoas", "Pessoas", "users"],
  ["estudos", "Estudos", "grad"],
  ["lazer", "Lazer", "plane"],
];
const nomeDom = (id: string) => DOMINIOS.find((d) => d[0] === id)?.[1];
const OCULTAS = ["app", "skill", "criada", "aliases", "tipo", "dominio"];
const icPasta = (c: string) => PASTAS[c]?.[0] || "pasta";
const estreito = () => matchMedia("(max-width: 760px)").matches;
const decodificar = (x: string) => {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
};
const st = (n: number): CSSProperties => ({ ["--n" as string]: n }) as CSSProperties;
/** O HTML montado aqui (o markdown das notas, já escapado). */
const Html = ({ html, ...resto }: { html: string } & Record<string, unknown>) => <div {...resto} dangerouslySetInnerHTML={{ __html: html }} />;
const mostra = (p: Prop) => (p.t === "lista" ? `[${(p.v || []).join(", ")}]` : p.t === "link" && !p.href ? `[[${p.v}]]` : String(p.v ?? ""));

export function Memoria({ caminho, aoTitulo }: PropsDaArea) {
  useSyncExternalStore(assinar, () => C.versao);
  useSyncExternalStore(
    (f) => loja.em("muda", f),
    () => loja.versao,
  );
  const avisarUi = useAvisos();
  const [, setTick] = useState(0);
  const redesenhar = useCallback(() => setTick((t) => t + 1), []);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [janela, setJanela] = useState<{ f: (fechar: () => void) => ReactNode } | null>(null);
  const fecharMenu = useCallback(() => setMenu(null), []);
  const f: Ferramentas = useMemo(
    () => ({
      menu: (ancora, conteudo, { direita = true, largura } = {}) => {
        const r = ancora.getBoundingClientRect();
        setMenu((m) => (m && m.de === ancora ? null : { topo: r.bottom + 6, ...(direita ? { direita: Math.max(8, innerWidth - r.right) } : { esquerda: r.left }), largura, conteudo, de: ancora }));
      },
      fecharMenu: () => setMenu(null),
      janela: (fn) => {
        setMenu(null);
        setJanela({ f: fn });
      },
      avisar: (t, op) => avisarUi(t, op),
      redesenhar,
    }),
    [avisarUi, redesenhar],
  );

  useEffect(() => {
    ligarCofre();
    C.aoErro = (m) => avisarUi(m, { erro: true });
    C.aoClaude = () =>
      avisarUi(
        <>
          A memória mudou: o Claude escreveu arquivos · <a href="#/memoria/historico">ver no histórico</a>
        </>,
      );
    return () => {
      C.aoErro = (m) => console.warn("[memória]", m);
      C.aoClaude = null;
    };
  }, [avisarUi]);

  // ---------------------------------------------------------------- a rota
  const segs = caminho.split("/").slice(1).filter(Boolean).map(decodificar);
  const id = segs.join("/");
  const vista = segs[0] === "historico" ? "historico" : segs[0] === "grafo" ? "grafo" : segs.length === 1 && ESPECIAIS[segs[0]!] ? segs[0]! : "arquivos";
  const cam = (vista === "arquivos" ? segs : ESPECIAIS[vista] ? [] : segs.slice(1)).join("/");
  const arq = vista === "arquivos" ? arquivo(cam) : undefined;
  const pastaAtual = vista === "arquivos" && !arq && (ehPasta(cam) || (cam === "artefatos" && C.artefatos.length > 0));
  const art = arq ? artefatoDaNota(arq.c) : undefined;
  const naGaleria = vista === "arquivos" && cam === "artefatos";

  // os endereços antigos de um artefato (`memoria/artefatos/<Título>.md` e `memoria/artefatos/<slug>`) levam à nota companheira
  useEffect(() => {
    const m = /^(historico\/)?artefatos\/([^/]+?)(\.md)?\/?$/.exec(id);
    if (!m || !C.artefatos.length) return;
    const a = m[3] ? C.artefatos.find((x) => x.titulo === m[2]) : K.artefato(m[2]!);
    if (a) location.replace(`#/memoria/${m[1] || ""}${a.nota}`);
  }, [id, C.artefatos.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- abas: a rota é a aba ativa
  if (E.ultimo !== caminho) {
    E.ultimo = caminho;
    if (!E.iniciado) {
      E.iniciado = true;
      E.abas = id ? [id] : [];
      E.ativa = id ? 0 : -1;
    } else if (!id) E.ativa = -1;
    else if (E.abas.includes(id)) E.ativa = E.abas.indexOf(id);
    else if (E.nova || E.ativa < 0) {
      E.abas.push(id);
      E.ativa = E.abas.length - 1;
    } else E.abas[E.ativa] = id;
    E.nova = false;
    if (E.dir === null) E.dir = innerWidth >= 1180;
    if (E.grafo.aberto === null) E.grafo.aberto = innerWidth >= 1100;
    const abrirPastas = (c: string, ate: number) => {
      const p = c.split("/");
      for (let k = 1; k <= ate; k++) E.pastas.add(p.slice(0, k).join("/"));
    };
    if (vista === "arquivos" && cam) abrirPastas(cam, cam.split("/").length - (arq ? 1 : 0));
    if (arq) E.vistos = [arq.c, ...E.vistos.filter((c) => c !== arq.c)].slice(0, 6);
  }

  // ---------------------------------------------------------------- a nota aberta: o corpo e as ligações chegam sob demanda
  useEffect(() => {
    if (!arq) return;
    if (!arq.carregada)
      K.carregarNota(arq.c).then(
        (a) => {
          if (!a) {
            avisarUi(
              <>
                <b>{curto(arq.c)}</b> não está mais no cofre.
              </>,
            );
            irMem("");
          }
        },
        (e) => avisarUi(`Não deu para ler a nota: ${e.message}`, { erro: true }),
      );
    if (arq.c.endsWith(".md")) {
      K.carregarLigacoes(arq.c).catch(() => {});
      K.carregarMencoes(arq.c).catch(() => {});
    }
  }, [arq?.c, arq?.carregada]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- o título (a trilha e o contexto do chat)
  const titulo = vista === "grafo" ? "Grafo 3D" : vista === "historico" ? "Histórico" : ESPECIAIS[vista] ? ESPECIAIS[vista][1] : arq ? curto(arq.c) : naGaleria ? "Artefatos" : cam ? cam.split("/").pop()! : "";
  useEffect(() => aoTitulo([titulo, "Memória", "LifeOS"].filter(Boolean).join(" · ")), [titulo, aoTitulo]);

  // ---------------------------------------------------------------- edição (o arquivo inteiro, frontmatter em YAML + corpo)
  const [ed, setEd] = useState<{ c: string; texto: string | null; mtime?: number; mesmoAssim: boolean } | null>(null);
  const editando = !!arq && ed?.c === arq.c;
  const dono = arq ? donoDe(arq.c) : null;
  const entrarEdicao = useCallback(
    (c: string, mesmoAssim = false) => {
      setEd({ c, texto: null, mesmoAssim });
      K.lerFonte(c).then(
        (x) => setEd((e) => (e && e.c === c ? { ...e, texto: x.texto, mtime: x.mtime } : e)),
        (e) => {
          avisarUi(`Não deu para abrir o arquivo: ${e.message}`, { erro: true });
          setEd(null);
        },
      );
    },
    [avisarUi],
  );
  useEffect(() => {
    if (ed && ed.c !== arq?.c) setEd(null);
    if (E.editar && arq?.c.endsWith(".md")) {
      E.editar = false;
      entrarEdicao(arq.c);
    }
  }, [arq?.c]); // eslint-disable-line react-hooks/exhaustive-deps
  const editor = useRef<HTMLTextAreaElement>(null);
  const salvando = useRef(false);
  const salvar = useCallback(() => {
    const t = editor.current;
    if (!arq || !ed || !t || t.disabled || salvando.current) return;
    const texto = t.value.replace(/\r/g, "");
    if (ed.texto !== null && texto === ed.texto) return setEd(null);
    const antes = arq.props.map((p) => ({ ...p }));
    salvando.current = true;
    K.gravarFonte(arq.c, texto, { mtime: ed.mtime, mesmoAssim: !!dono || ed.mesmoAssim }).then(
      (n) => {
        salvando.current = false;
        setEd(null);
        const props = arquivo(arq.c)?.props || [];
        const sumiu = dono ? antes.filter((p) => !props.some((q) => q.k === p.k)).map((p) => p.k) : [];
        if (sumiu.length) avisarUi(`Atenção: ${sumiu.join(", ")} ${sumiu.length === 1 ? "sumiu" : "sumiram"}. ${dono!.nome} pode não mostrar esta nota direito.`, { duracao: 8000 });
        else if (n?.validacao && !n.validacao.ok) avisarUi(`Nota salva, mas as propriedades não batem com o tipo ${n.validacao.tipo}: ${(n.validacao.motivos || []).join("; ")}. Ela fica em Para rever.`, { duracao: 8000 });
        else
          avisarUi(
            <>
              Nota salva. Fica no <a href={`#/memoria/historico/${arq.c}`}>histórico</a> como sua.
            </>,
          );
      },
      (e) => {
        salvando.current = false;
        avisarUi(`Não salvei: ${e.message}`, { erro: true });
        editor.current?.focus();
      },
    );
  }, [arq, ed, dono, avisarUi]);

  // atalhos do cofre: Ctrl/⌘+O troca rápida · Ctrl/⌘+E leitura ⇄ edição · Ctrl/⌘+S salva
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "o") {
        e.preventDefault();
        janelaTroca(f, e.shiftKey);
      } else if (k === "s" && editando) {
        e.preventDefault();
        salvar();
      } else if (k === "e" && arq?.c.endsWith(".md") && !ehDia(arq.c)) {
        e.preventDefault();
        if (dono && !editando) avisarUi(`Esta nota é de ${dono.nome}: mude por lá, peça ao Claude ou use ⋯ → Editar o arquivo mesmo assim.`);
        else if (editando) salvar();
        else entrarEdicao(arq.c);
      }
    };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, [f, arq, editando, dono, salvar, entrarEdicao, avisarUi]);

  // ---------------------------------------------------------------- as caixas dos artefatos (`iframe[data-art]`): a origem isolada
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tema = document.documentElement.dataset.tema || "escuro";
    raiz.current?.querySelectorAll<HTMLIFrameElement>("iframe[data-art]").forEach((fr) => {
      const a = K.artefato(fr.dataset.art || "");
      if (!a) return;
      const url = K.urlDaVersao(a, { versao: fr.dataset.ver ? +fr.dataset.ver : null, tema });
      if (!url || fr.dataset.montado === url) return;
      fr.dataset.montado = url;
      fr.setAttribute("sandbox", "allow-scripts");
      fr.setAttribute("referrerpolicy", "no-referrer");
      fr.src = url;
    });
  });

  // ---------------------------------------------------------------- larguras das colunas (puxando a borda) e gavetas do celular
  const [gav, setGav] = useState<"" | "esq" | "dir">("");
  useEffect(() => setGav(""), [caminho]);
  const larguras = useRef<{ esq?: number; dir?: number }>(
    (() => {
      try {
        return JSON.parse(localStorage.getItem("lifeos-mem-larguras") || "{}");
      } catch {
        return {};
      }
    })(),
  );
  const estiloApp = { ...(larguras.current.esq ? { ["--esq-u"]: larguras.current.esq + "px" } : {}), ...(larguras.current.dir ? { ["--dir-u"]: larguras.current.dir + "px" } : {}) } as CSSProperties;
  const puxar = (e: React.PointerEvent) => {
    const d = (e.target as HTMLElement).closest<HTMLElement>("[data-divisor]");
    if (!d || e.button !== 0 || !raiz.current) return;
    e.preventDefault();
    const app = raiz.current;
    const lado = d.dataset.divisor as "esq" | "dir";
    const r = app.getBoundingClientRect();
    const [min, max] = lado === "esq" ? [180, 520] : [220, 600];
    d.classList.add("puxando");
    d.setPointerCapture(e.pointerId);
    const mover2 = (ev: PointerEvent) => {
      const w = Math.round(Math.max(min, Math.min(max, lado === "esq" ? ev.clientX - r.left : r.right - ev.clientX)));
      larguras.current[lado] = w;
      app.style.setProperty(`--${lado}-u`, w + "px");
    };
    const soltar = () => {
      d.classList.remove("puxando");
      d.removeEventListener("pointermove", mover2);
      d.removeEventListener("pointerup", soltar);
      try {
        localStorage.setItem("lifeos-mem-larguras", JSON.stringify(larguras.current));
      } catch {
        /* só nesta visita */
      }
    };
    d.addEventListener("pointermove", mover2);
    d.addEventListener("pointerup", soltar);
  };

  // ---------------------------------------------------------------- arrastar notas e pastas de Notas para outra pasta
  const arrastado = useRef<string | null>(null);
  const podeSoltar = (dest: string | undefined) => {
    const o = arrastado.current;
    if (o === null || dest === undefined) return false;
    return dest !== o.split("/").slice(0, -1).join("/") && dest !== o && !dest.startsWith(o + "/");
  };
  const aqui = arq ? arq.c : cam;

  // ---------------------------------------------------------------- a prévia de uma [[ligação]] ao passar o mouse
  const [previa, setPrevia] = useState<{ c: string; x: number; y: number; acima: boolean } | null>(null);
  const tPrevia = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sobre = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-nota]");
    if (!a || a.closest(".mem-previa") || estreito()) return;
    const n = arquivo(a.dataset.nota);
    if (!n || n === arq || !n.c.endsWith(".md")) return;
    clearTimeout(tPrevia.current);
    tPrevia.current = setTimeout(async () => {
      if (!a.isConnected) return;
      if (!n.carregada) await K.carregarNota(n.c).catch(() => null);
      if (!a.isConnected || !a.matches(":hover")) return;
      const r = a.getBoundingClientRect();
      setPrevia({ c: n.c, x: Math.max(8, Math.min(innerWidth - 420, r.left)), y: r.bottom + 330 > innerHeight ? r.top - 8 : r.bottom + 8, acima: r.bottom + 330 > innerHeight });
    }, 380);
  };
  const fora = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a[data-nota]")) {
      clearTimeout(tPrevia.current);
      setPrevia(null);
    }
  };
  useEffect(() => () => clearTimeout(tPrevia.current), []);
  useEffect(() => setPrevia(null), [caminho]);

  // ---------------------------------------------------------------- cliques delegados (o HTML do markdown e as tags)
  const clique = (e: React.MouseEvent) => {
    const alvo = e.target as HTMLElement;
    // Ctrl/⌘+clique ou botão do meio numa nota: abre em aba nova (a do cofre)
    const lk = alvo.closest<HTMLAnchorElement>('a[href^="#/memoria"]');
    if (lk && !alvo.closest("[data-fecha]") && (e.ctrlKey || e.metaKey || e.button === 1)) {
      e.preventDefault();
      E.nova = true;
      location.hash = lk.getAttribute("href")!;
      return;
    }
    setPrevia(null);
    const tag = alvo.closest<HTMLElement>(".mem-tag[data-tag], .mem-lista-tags [data-tag]");
    if (tag) {
      e.preventDefault();
      buscarTag(tag.dataset.tag!);
      return;
    }
    if (alvo.closest('a[href^="#/"]')) setGav("");
  };
  const buscarTag = (t: string) => {
    E.painel = "busca";
    E.q = "tag:" + t;
    if (estreito()) setGav("esq");
    else E.esq = true;
    redesenhar();
    setTimeout(() => document.getElementById("mem-q")?.focus(), 0);
  };

  const ctxNota = { arq, editando, ed, editor, dono, entrarEdicao, salvar, cancelar: () => setEd(null) };
  const carregandoCofre = !C.ligado && !C.arquivos.length;

  return (
    <Ctx.Provider value={f}>
      <div
        ref={raiz}
        className={`mem-app ${E.esq ? "" : "sem-esq"} ${E.dir ? "" : "sem-dir"} ${gav ? "gav-" + gav : ""}`}
        id="mem-app"
        data-tour-tela={estreito() ? "estreita" : "larga"}
        style={estiloApp}
        onPointerDown={puxar}
        onDoubleClick={(e) => {
          const d = (e.target as HTMLElement).closest<HTMLElement>("[data-divisor]");
          if (!d) return;
          const lado = d.dataset.divisor as "esq" | "dir";
          delete larguras.current[lado];
          raiz.current?.style.removeProperty(`--${lado}-u`);
          try {
            localStorage.setItem("lifeos-mem-larguras", JSON.stringify(larguras.current));
          } catch {
            /* ok */
          }
        }}
        onClick={clique}
        onAuxClick={(e) => {
          const ab = (e.target as HTMLElement).closest<HTMLElement>(".mem-aba");
          if (e.button === 1 && ab) {
            e.preventDefault();
            fecharAba(+ab.dataset.aba!);
            return;
          }
          clique(e);
        }}
        onMouseOver={sobre}
        onMouseOut={fora}
        onDragStart={(e) => {
          const x = (e.target as HTMLElement).closest<HTMLElement>("[data-mover]");
          if (!x) return;
          arrastado.current = x.dataset.mover!;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", arrastado.current);
          x.classList.add("arrastando");
        }}
        onDragEnd={() => {
          arrastado.current = null;
          raiz.current?.querySelectorAll(".arrastando, .solta-aqui").forEach((x) => x.classList.remove("arrastando", "solta-aqui"));
        }}
        onDragOver={(e) => {
          const t = (e.target as HTMLElement).closest<HTMLElement>("[data-solta]");
          if (!t || !podeSoltar(t.dataset.solta)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          raiz.current?.querySelectorAll(".solta-aqui").forEach((x) => x !== t && x.classList.remove("solta-aqui"));
          t.classList.add("solta-aqui");
        }}
        onDrop={(e) => {
          const t = (e.target as HTMLElement).closest<HTMLElement>("[data-solta]");
          if (!t || !podeSoltar(t.dataset.solta)) return;
          e.preventDefault();
          const o = arrastado.current!;
          arrastado.current = null;
          t.classList.remove("solta-aqui");
          mover(f, o, t.dataset.solta!, aqui);
        }}
      >
        <aside className="mem-esq" data-tour="mem.cofre" aria-label="Cofre">
          <Esquerda vista={vista} cam={cam} arq={arq} aqui={aqui} />
          <div className="mem-cofre-pe" data-tour="mem.cofre-pe">
            <span className="mem-cofre-nome" title="A pasta do LifeOS no seu computador">
              <Ic n="database" />
              <b>lifeos</b>
              <small className="mono">{RAIZ}</small>
            </span>
            <a className={`btn-ic nu ${vista === "grafo" ? "on" : ""}`} href="#/memoria/grafo" title="Grafo 3D do cofre">
              <Ic n="cubo3" />
            </a>
            <a className={`btn-ic nu ${vista === "historico" ? "on" : ""}`} href="#/memoria/historico" title="Histórico do cofre">
              <Ic n="clock" />
            </a>
          </div>
        </aside>
        <section className="mem-centro">
          <div className="mem-abas" data-tour="mem.abas">
            <button
              className="btn-ic nu"
              id="mem-alt-esq"
              data-tour="mem.alt-esq"
              title="Mostrar ou esconder o cofre"
              onClick={() => {
                if (estreito()) setGav((g) => (g === "esq" ? "" : "esq"));
                else {
                  E.esq = !E.esq;
                  redesenhar();
                }
              }}
            >
              <Ic n="menu" />
            </button>
            <div className="mem-abas-rolo" id="mem-abas">
              {E.abas.map((x, k) => {
                const [icone, nome] = rotuloAba(x);
                return (
                  <a key={x + k} className={`mem-aba ${k === E.ativa ? "on" : ""}`} href={`#/memoria${x ? "/" + x : ""}`} data-aba={k} title={x || RAIZ}>
                    <Ic n={icone} />
                    <span>{nome}</span>
                    <button
                      className="mem-aba-x"
                      data-fecha={k}
                      title="Fechar a aba"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        fecharAba(k);
                      }}
                    >
                      <Ic n="x" />
                    </button>
                  </a>
                );
              })}
            </div>
            <button className="btn-ic nu" id="mem-aba-mais" data-tour="mem.aba-mais" title="Abrir outra nota em uma aba nova (Ctrl+O)" onClick={() => janelaTroca(f, true)}>
              <Ic n="plus" />
            </button>
            <button
              className="btn-ic nu direita"
              id="mem-alt-dir"
              data-tour="mem.alt-dir"
              title="Mostrar ou esconder os painéis"
              onClick={() => {
                if (estreito()) setGav((g) => (g === "dir" ? "" : "dir"));
                else {
                  E.dir = !E.dir;
                  redesenhar();
                }
              }}
            >
              <Ic n="layers" />
            </button>
          </div>
          <Barra vista={vista} cam={cam} pastaAtual={pastaAtual} n={ctxNota} />
          <div className="mem-rolo" id="mem-rolo">
            <div id="mem-corpo" className={vista === "grafo" ? "mem-cheio" : undefined}>
              {carregandoCofre ? (
                <article className="mem-folha">
                  <p className="mem-dica mem-carregando">
                    <Ic n="giro" className="gira" />
                    Abrindo o cofre…
                  </p>
                </article>
              ) : vista === "entrada" ? (
                <Entrada />
              ) : vista === "triagem" ? (
                <Triagem />
              ) : vista === "perguntar" ? (
                <Perguntar />
              ) : vista === "historico" ? (
                <Historico cam={cam} />
              ) : vista === "grafo" ? (
                <GrafoCofre cam={cam} />
              ) : art && arq && !editando ? (
                <PaginaDoArtefato a={art} arq={arq} />
              ) : arq ? (
                <NotaAberta n={ctxNota} />
              ) : naGaleria ? (
                <Galeria />
              ) : pastaAtual ? (
                cam ? <Pasta cam={cam} /> : <Fundo />
              ) : (
                <NaoExiste cam={cam} />
              )}
            </div>
          </div>
          <div className="mem-status" id="mem-status" data-tour="mem.status">
            <Status vista={vista} cam={cam} arq={arq} editando={editando} pastaAtual={pastaAtual} />
          </div>
        </section>
        <aside className="mem-dir" id="mem-dir" data-tour={vista === "grafo" ? "mem.no-grafo" : ESPECIAIS[vista] ? "mem.sobre-vista" : naGaleria ? "mem.art-sobre" : art ? "mem.art-paineis" : arq?.c.endsWith(".md") ? "mem.paineis" : "mem.sobre"} aria-label="Painéis da nota">
          {ESPECIAIS[vista] ? <DirDaVista vista={vista} /> : naGaleria ? <DirDoArtefato a={null} /> : art ? <DirDoArtefato a={art} /> : vista === "grafo" ? null : <Direita vista={vista} cam={cam} arq={arq} pastaAtual={pastaAtual} />}
        </aside>
        <div className="mem-veu" id="mem-veu" onClick={() => setGav("")} />
        <div className="mem-divisor esq" data-divisor="esq" data-tour="mem.divisor" title="Arraste para mudar a largura (duplo clique: tamanho padrão)" />
        <div className="mem-divisor dir" data-divisor="dir" title="Arraste para mudar a largura (duplo clique: tamanho padrão)" />
      </div>
      {previa && arquivo(previa.c)
        ? createPortal(
            <div className="mem-previa" style={{ left: previa.x, ...(previa.acima ? { bottom: innerHeight - previa.y } : { top: previa.y }) }}>
              <div className="mem-previa-cab">
                <Ic n={icArq(previa.c)} />
                <b>{/^#\s+(.*)$/m.exec(conteudo(arquivo(previa.c)))?.[1] || curto(previa.c)}</b>
                <small>{previa.c}</small>
              </div>
              <Html className="mem-md" html={md(conteudo(arquivo(previa.c)).split("\n").slice(0, 16).join("\n"), { semH1: true, prof: 1 })} />
            </div>,
            document.body,
          )
        : null}
      {menu ? <MenuFlutuante m={menu} fechar={fecharMenu} /> : null}
      {janela ? janela.f(() => setJanela(null)) : null}
    </Ctx.Provider>
  );

  function rotuloAba(x: string): [string, string] {
    if (x === "") return ["database", "Cofre"];
    if (ESPECIAIS[x]) return [ESPECIAIS[x][0], x === "entrada" ? "Entrada" : ESPECIAIS[x][1].split(" ")[0]!];
    if (x === "grafo" || x.startsWith("grafo/")) return ["cubo3", "Grafo"];
    if (x === "historico" || x.startsWith("historico/")) return ["clock", "Histórico"];
    if (x === "artefatos") return ["board", "Artefatos"];
    const a = artefatoDaNota(x);
    if (a) return [TIPOS_ART[a.tipo]?.[1] || "board", a.titulo];
    return arquivo(x) ? [icArq(x), curto(x)] : ["pasta", x.split("/").pop()!];
  }
  // fechar uma aba do cofre (pelo × ou pelo botão do meio, como no navegador)
  function fecharAba(k: number) {
    if (!(k in E.abas)) return;
    E.abas.splice(k, 1);
    if (k < E.ativa) E.ativa--;
    else if (k === E.ativa) {
      E.ativa = E.abas.length ? Math.min(k, E.abas.length - 1) : -1;
      E.ultimo = null;
      irMem(E.ativa >= 0 ? E.abas[E.ativa] : "");
      return;
    }
    redesenhar();
  }
}

// ====================================================================================================== esquerda
function Esquerda({ vista, cam, arq, aqui }: { vista: string; cam: string; arq?: Arquivo; aqui: string }) {
  const f = useFerr();
  const P: Array<[typeof E.painel, string, string]> = [
    ["arquivos", "pasta", "Arquivos"],
    ["busca", "search", "Buscar"],
    ["tags", "tag", "Tags"],
    ["favoritos", "flag", "Favoritos"],
  ];
  const cont = contadores();
  const hojeC = notaDoDia();
  const A: Array<[string, string, string, number, boolean]> = [
    ["calgrid", "Nota de hoje", "memoria/" + hojeC, 0, arq?.c === hojeC],
    ["inbox", "Caixa de entrada", "memoria/entrada", cont.entrada, vista === "entrada"],
    ["sprout", "Triagem: as propostas do Claude", "memoria/triagem", cont.jardim, vista === "triagem"],
    ["sparkle", "Perguntar à memória", "memoria/perguntar", 0, vista === "perguntar"],
    ["board", "Artefatos: o que já está pronto para ver e mostrar", "memoria/artefatos", 0, vista === "arquivos" && (cam === "artefatos" || !!(arq && artefatoDaNota(arq.c)))],
  ];
  return (
    <>
      <div className="mem-faixa" id="mem-faixa">
        <div className="mem-faixa-g" data-tour="mem.faixa">
          {P.map(([k, icone, n]) => (
            <button
              key={k}
              className={E.painel === k ? "on" : undefined}
              data-painel={k}
              title={n}
              onClick={() => {
                E.painel = k;
                f.redesenhar();
                if (k === "busca") setTimeout(() => document.getElementById("mem-q")?.focus(), 0);
              }}
            >
              <Ic n={icone} />
            </button>
          ))}
        </div>
        <div className="mem-faixa-g at" data-tour="mem.atalhos">
          {A.map(([icone, n, rota, k, on]) => (
            <a key={rota} className={on ? "on" : undefined} href={`#/${rota}`} title={`${n}${k ? ` (${k} esperando)` : ""}`}>
              <Ic n={icone} />
              {k ? <em>{k}</em> : null}
            </a>
          ))}
        </div>
      </div>
      <div className="mem-painel" id="mem-painel" data-tour={"mem.painel-" + E.painel}>
        {E.painel === "busca" ? <PainelBusca /> : E.painel === "tags" ? <PainelTags /> : E.painel === "favoritos" ? <PainelFav cam={cam} /> : <Arvore vista={vista} cam={cam} arq={arq} aqui={aqui} />}
      </div>
    </>
  );
}

function Arvore({ vista, cam, arq, aqui }: { vista: string; cam: string; arq?: Arquivo; aqui: string }) {
  const f = useFerr();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (nav.current) nav.current.scrollTop = E.rolagem;
  }, []);
  const filhos = (pre: string) => {
    const m = new Map<string, { nome: string; dir: boolean; n: number; quando: number }>();
    for (const a of C.arquivos) {
      if (!a.c.startsWith(pre)) continue;
      const resto = a.c.slice(pre.length);
      const nome = resto.split("/")[0]!;
      const dir = resto.includes("/");
      const x = m.get(nome) || { nome, dir, n: 0, quando: 0 };
      x.n++;
      x.quando = Math.max(x.quando, a.quando);
      m.set(nome, x);
    }
    return [...m.values()].sort(
      (a, b) => +b.dir - +a.dir || (E.ordem === "recente" ? b.quando - a.quando : +(b.nome === "CLAUDE.md") - +(a.nome === "CLAUDE.md") || a.nome.localeCompare(b.nome)),
    );
  };
  const alternar = (e: React.MouseEvent, c: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (E.pastas.has(c)) E.pastas.delete(c);
    else E.pastas.add(c);
    f.redesenhar();
  };
  const no = (pre: string, x: { nome: string; dir: boolean; n: number }, n: number): ReactNode => {
    const c = pre + x.nome;
    const on = (c === cam && vista === "arquivos") || (!pre && vista === x.nome);
    const livre = ehLivre(c);
    const fixa = FIXAS.includes(c);
    if (x.dir) {
      const ab = E.pastas.has(c);
      return (
        <span key={c} style={{ display: "contents" }}>
          <a className={`mem-no ${on ? "on" : ""}`} href={`#/memoria/${c}`} style={st(n)} title={PASTAS[c]?.[1] || c} data-solta={livre ? c : undefined} draggable={livre && !fixa ? true : undefined} data-mover={livre && !fixa ? c : undefined}>
            <button className={`mem-chev ${ab ? "ab" : ""}`} data-pasta={c} title={ab ? "Recolher" : "Abrir"} onClick={(e) => alternar(e, c)}>
              <Ic n="seta" />
            </button>
            <Ic n={icPasta(c)} className="mem-ic-pasta" />
            <span>{x.nome}</span>
            {livre ? (
              <button
                className="mem-sub"
                data-subpasta={c}
                title={`Nova subpasta em ${x.nome}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  janelaNovaPasta(f, c);
                }}
              >
                <Ic n="plus" />
              </button>
            ) : null}
            <small>{x.n}</small>
          </a>
          {ab ? nivel(c + "/", n + 1) : null}
        </span>
      );
    }
    const a = arquivo(c);
    const inval = a?.valida === false;
    return (
      <a key={c} className={`mem-no arq ${on ? "on" : ""}`} href={`#/memoria/${c}`} style={st(n)} draggable={livre && !c.endsWith("CLAUDE.md") ? true : undefined} data-mover={livre && !c.endsWith("CLAUDE.md") ? c : undefined}>
        <Ic n={icArq(c)} />
        <span>{x.nome.replace(/\.md$/, "")}</span>
        {x.nome.endsWith(".csv") ? <small className="mem-ext">CSV</small> : null}
        {inval ? (
          <i className="mem-no-aviso" title={"Propriedades inválidas: " + (a!.motivos || []).join("; ")}>
            <Ic n="info" />
          </i>
        ) : null}
      </a>
    );
  };
  const nivel = (pre: string, n: number): ReactNode => filhos(pre).map((x) => no(pre, x, n));
  const topo = filhos("");
  const cab = (k: string, nome: string, dica: string, n: number, extra: ReactNode = null) => {
    const fechada = E.gavFechadas.has(k);
    return (
      <div key={"g-" + k} className={`mem-gaveta ${fechada ? "fechada" : ""}`} data-tour={`mem.gaveta-${k}`} title={dica} data-solta={k === "notas" ? "" : undefined}>
        <button
          className="mem-gav-alt"
          data-gaveta={k}
          aria-expanded={!fechada}
          title={`${fechada ? "Abrir" : "Recolher"} ${nome}`}
          onClick={() => {
            if (fechada) E.gavFechadas.delete(k);
            else E.gavFechadas.add(k);
            guardarGavetas();
            f.redesenhar();
          }}
        >
          <Ic n="seta" className="mem-gav-seta" />
          <span>{nome}</span>
        </button>
        <small>{n}</small>
        {extra}
      </div>
    );
  };
  const gavetas = GAVETAS.map(([k, nome, dica]) => {
    if (k === "artefatos") {
      const arts = C.artefatos;
      if (!arts.length) return null;
      const ab = E.pastas.has("artefatos");
      return (
        <span key={k} style={{ display: "contents" }}>
          {cab(k, nome, dica, arts.length)}
          {E.gavFechadas.has(k) ? null : (
            <>
              <a className={`mem-no ${vista === "arquivos" && cam === "artefatos" ? "on" : ""}`} href="#/memoria/artefatos" style={st(0)} title="A galeria dos artefatos">
                <button className={`mem-chev ${ab ? "ab" : ""}`} data-pasta="artefatos" title={ab ? "Recolher" : "Abrir"} onClick={(e) => alternar(e, "artefatos")}>
                  <Ic n="seta" />
                </button>
                <Ic n="board" className="mem-ic-pasta" />
                <span>Galeria</span>
                <small>{arts.length}</small>
              </a>
              {ab
                ? arts.map((a) => (
                    <a key={a.id} className={`mem-no arq ${arq?.c === a.nota ? "on" : ""}`} href={`#/memoria/${a.nota}`} style={st(1)} data-nota={a.nota}>
                      <Ic n={TIPOS_ART[a.tipo]?.[1] || "board"} />
                      <span>{a.titulo}</span>
                    </a>
                  ))
                : null}
            </>
          )}
        </span>
      );
    }
    const ps = topo.filter((x) => x.dir && gavetaDe(x.nome) === k && x.nome !== "artefatos").sort((x, y) => (k === "notas" ? +FIXAS.includes(y.nome) - +FIXAS.includes(x.nome) || FIXAS.indexOf(x.nome) - FIXAS.indexOf(y.nome) : 0));
    if (!ps.length) return null;
    const total = ps.reduce((s, x) => s + x.n, 0);
    return (
      <span key={k} style={{ display: "contents" }}>
        {cab(
          k,
          nome,
          dica,
          total,
          k === "notas" ? (
            <button className="mem-sub" data-subpasta="" title="Nova pasta em Notas" onClick={() => janelaNovaPasta(f, "")}>
              <Ic n="plus" />
            </button>
          ) : null,
        )}
        {E.gavFechadas.has(k) ? null : (
          <>
            {ps.map((x) => no("", x, 0))}
            {k === "notas" && C.lixeira.length ? (
              <button className="mem-no mem-lixeira" id="mem-lixeira" data-tour="mem.lixeira" style={st(0)} onClick={() => janelaLixeira(f)}>
                <Ic n="trash" />
                <span>Lixeira</span>
                <small>{C.lixeira.length}</small>
              </button>
            ) : null}
          </>
        )}
      </span>
    );
  });
  // o botão direito: renomear, mover, nova subpasta, excluir (só o que é seu)
  const menuDeContexto = (e: React.MouseEvent) => {
    const x = (e.target as HTMLElement).closest<HTMLElement>("a.mem-no:not(.raiz), .mem-gaveta[data-solta]");
    if (!x) return;
    const c = x.classList.contains("mem-gaveta") ? "" : (x.getAttribute("href") || "").replace(/^#\/memoria\/?/, "");
    if (c && (!ehLivre(c) || c.endsWith("CLAUDE.md"))) return;
    e.preventDefault();
    const ehP = !c || !arquivo(c);
    const fixa = FIXAS.includes(c);
    const raiz = !c;
    f.menu(
      x,
      <>
        {!raiz && !fixa ? (
          <>
            <button data-cm="renomear" onClick={() => janelaRenomear(f, c, aqui)}>
              <Ic n="pencil" />
              Renomear
            </button>
            <button data-cm="mover" onClick={() => janelaMover(f, c, aqui)}>
              <Ic n="pasta" />
              Mover para…
            </button>
          </>
        ) : null}
        {ehP ? (
          <button data-cm="sub" onClick={() => janelaNovaPasta(f, c)}>
            <Ic n="plus" />
            {raiz ? "Nova pasta" : "Nova subpasta"}
          </button>
        ) : null}
        {!raiz && !fixa ? (
          <>
            <hr />
            <button data-cm="excluir" className="perigo" onClick={() => void excluir(f, c, aqui)}>
              <Ic n="trash" />
              Excluir{ehP ? " a pasta" : ""}
            </button>
          </>
        ) : null}
        {fixa ? (
          <p className="p suave" style={{ padding: "4px 12px 8px", maxWidth: 220 }}>
            {c === "entrada" ? "A caixa de entrada" : "A pasta ideias"} é do sistema: não sai do lugar nem pode ser excluída. As notas dentro dela podem.
          </p>
        ) : null}
      </>,
      { direita: false },
    );
  };
  return (
    <>
      <div className="mem-painel-cab" data-tour="mem.arvore-acoes">
        <span>Arquivos</span>
        <button className="btn-ic nu" id="mem-nova" title="Nova nota" onClick={() => janelaNovaNota(f, arq ? arq.c.split("/").slice(0, -1).join("/") : cam)}>
          <Ic n="pencil" />
        </button>
        <button className="btn-ic nu" id="mem-nova-pasta" title="Nova pasta" onClick={() => janelaNovaPasta(f, cam && ehLivre(cam) && !arq ? cam : arq && ehLivre(arq.c) ? arq.c.split("/").slice(0, -1).join("/") : "")}>
          <Ic n="pasta" />
        </button>
        <button
          className="btn-ic nu"
          id="mem-ordem"
          title={`Ordenar: ${E.ordem === "nome" ? "por nome (clique para ver as mais recentes primeiro)" : "mais recentes primeiro (clique para ordenar por nome)"}`}
          onClick={() => {
            E.ordem = E.ordem === "nome" ? "recente" : "nome";
            f.redesenhar();
          }}
        >
          <Ic n={E.ordem === "nome" ? "list" : "clock"} />
        </button>
        <button
          className="btn-ic nu"
          id="mem-recolher"
          title="Recolher todas as pastas"
          onClick={() => {
            E.pastas.clear();
            f.redesenhar();
          }}
        >
          <Ic n="minus" />
        </button>
      </div>
      <nav className="mem-arvore" id="mem-arvore" data-tour="mem.arvore" ref={nav} onScroll={(e) => (E.rolagem = (e.target as HTMLElement).scrollTop)} onContextMenu={menuDeContexto}>
        <a className={`mem-no raiz ${!cam && vista === "arquivos" ? "on" : ""}`} href="#/memoria" style={st(0)}>
          <Ic n="database" />
          <span>lifeos</span>
          <small>{C.arquivos.length}</small>
        </a>
        {gavetas}
        {topo.filter((x) => !x.dir).map((x) => no("", x, 0))}
      </nav>
    </>
  );
}

/** A busca (com a ponte: o índice, com `tag:` e `path:`), com os registros dos apps plugin. */
const busca = { k: "", r: null as K.ResultadoDaBusca | null, erro: "" };
function useBusca(q: string, limite = 50) {
  const [, setV] = useState(0);
  const k = q + "|" + limite;
  useEffect(() => {
    if (!q.trim() || busca.k === k) return;
    let vivo = true;
    const t = setTimeout(
      () =>
        K.buscar(q.trim(), limite).then(
          (r) => {
            busca.k = k;
            busca.r = r;
            busca.erro = "";
            if (vivo) setV((v) => v + 1);
          },
          (e) => {
            busca.k = k;
            busca.r = { notas: [], total: 0, apps: [] };
            busca.erro = e.message;
            if (vivo) setV((v) => v + 1);
          },
        ),
      180,
    );
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return q.trim() && busca.k === k ? busca.r : null;
}
const SeloDoApp = ({ x }: { x: K.RegistroDeApp }) => (
  <em className="rotulo" data-selo-app={x.app} style={{ fontStyle: "normal" }}>
    {x.nome}
  </em>
);
function PainelBusca() {
  const f = useFerr();
  const r = useBusca(E.q);
  const nNotas = r ? r.total : 0;
  return (
    <>
      <div className="mem-painel-cab">
        <span>Buscar</span>
      </div>
      <div className="mem-painel-corpo">
        <label className="campo">
          <Ic n="search" />
          <input
            id="mem-q"
            placeholder="Buscar nas notas"
            autoComplete="off"
            value={E.q}
            onChange={(e) => {
              E.q = e.target.value;
              f.redesenhar();
            }}
          />
        </label>
        <p className="mem-dica">
          Use{" "}
          <button data-op="tag:" onClick={() => ((E.q = (E.q.trim() + " tag:").trim()), f.redesenhar(), document.getElementById("mem-q")?.focus())}>
            tag:
          </button>{" "}
          e{" "}
          <button data-op="path:" onClick={() => ((E.q = (E.q.trim() + " path:").trim()), f.redesenhar(), document.getElementById("mem-q")?.focus())}>
            path:
          </button>{" "}
          para filtrar. Ex.: <code>tag:diario treino</code>
        </p>
      </div>
      <div className="mem-resultados" id="mem-resultados">
        {!E.q.trim() ? null : r === null ? (
          <p className="mem-res-n">Buscando…</p>
        ) : r.notas.length || r.apps.length ? (
          <>
            <p className="mem-res-n">
              {nNotas} {nNotas === 1 ? "nota" : "notas"}
              {r.apps.length ? ` · ${r.apps.length} ${r.apps.length === 1 ? "registro de app" : "registros de apps"}` : ""}
            </p>
            {r.notas.map(({ c, linhas }) => (
              <a key={c} className="mem-res" href={`#/memoria/${c}`}>
                <b>
                  <Ic n={icArq(c)} />
                  {curto(c)}
                </b>
                <small>{c}</small>
                {linhas.map((l, i) => (
                  <span key={i} dangerouslySetInnerHTML={{ __html: marcas(l) }} />
                ))}
              </a>
            ))}
            {r.apps.map((x) => (
              <a key={x.app + x.id} className="mem-res" data-res-app={x.app} href={x.href}>
                <b>
                  <Ic n="apps" />
                  {x.titulo || "Registro " + x.id} <SeloDoApp x={x} />
                </b>
                <small>registro do app {x.nome}</small>
                {x.trecho ? <span dangerouslySetInnerHTML={{ __html: marcas(x.trecho) }} /> : null}
              </a>
            ))}
          </>
        ) : (
          <div className="mem-res-vazio">
            <p>Nenhuma nota com isso.</p>
            <button className="btn p" id="mem-perg" onClick={() => chatUi.abrir(`procure na memória: ${E.q}`)}>
              <Ic n="sparkle" />
              Perguntar ao Claude
            </button>
          </div>
        )}
      </div>
    </>
  );
}
function todasTags() {
  const n: Record<string, number> = {};
  for (const a of C.arquivos) for (const t of tagsDe(a)) n[t] = (n[t] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
function PainelTags() {
  return (
    <>
      <div className="mem-painel-cab">
        <span>Tags</span>
      </div>
      <nav className="mem-lista-tags">
        {todasTags().map(([t, n]) => (
          <button key={t} data-tag={t}>
            <span>#{t}</span>
            <small>{n}</small>
          </button>
        ))}
      </nav>
    </>
  );
}
function PainelFav({ cam }: { cam: string }) {
  const fs = [...C.favoritos].filter((c) => arquivo(c) || ehPasta(c));
  return (
    <>
      <div className="mem-painel-cab">
        <span>Favoritos</span>
      </div>
      <nav className="mem-arvore">
        {fs.length ? (
          fs.map((c) => (
            <a key={c} className={`mem-no arq ${c === cam ? "on" : ""}`} href={`#/memoria/${c}`} style={st(0)}>
              <Ic n="flag" className="mem-ic-fav" />
              <span>{curto(c)}</span>
              <small className="mem-ext">{c.includes("/") ? c.split("/")[0] : ""}</small>
            </a>
          ))
        ) : (
          <p className="mem-dica" style={{ padding: "8px 12px" }}>
            Nenhuma nota favorita. Abra uma nota e clique na bandeira.
          </p>
        )}
      </nav>
    </>
  );
}

// ====================================================================================================== barra da nota
interface CtxNota {
  arq?: Arquivo;
  editando: boolean;
  ed: { c: string; texto: string | null; mtime?: number; mesmoAssim: boolean } | null;
  editor: React.RefObject<HTMLTextAreaElement | null>;
  dono: ReturnType<typeof donoDe>;
  entrarEdicao: (c: string, mesmoAssim?: boolean) => void;
  salvar: () => void;
  cancelar: () => void;
}
const Trilha = ({ c, base = "memoria" }: { c: string; base?: string }) => {
  const p = c ? c.split("/") : [];
  return (
    <nav className="mem-caminho" aria-label="Caminho">
      <a href={`#/${base}`}>lifeos</a>
      {p.map((s, k) => (
        <span key={k} style={{ display: "contents" }}>
          <span className="sep">/</span>
          <a href={`#/${base}/${p.slice(0, k + 1).join("/")}`} className={k === p.length - 1 ? "on" : undefined}>
            {k === p.length - 1 ? s.replace(/\.md$/, "") : s}
          </a>
        </span>
      ))}
    </nav>
  );
};
function Barra({ vista, cam, pastaAtual, n }: { vista: string; cam: string; pastaAtual: boolean; n: CtxNota }) {
  const f = useFerr();
  const { arq, editando, dono } = n;
  const art = arq ? artefatoDaNota(arq.c) : undefined;
  let tour = vista === "historico" ? "mem.filtro" : arq ? "mem.barra" : ESPECIAIS[vista] ? "mem.barra-vista" : "mem.barra-pasta";
  let corpo: ReactNode;
  if (vista === "grafo")
    corpo = (
      <>
        <nav className="mem-caminho">
          <a href="#/memoria">lifeos</a>
          <span className="sep">/</span>
          <a className="on">Grafo 3D</a>
        </nav>
        <span className="direita suave p">arraste para girar · clique numa nota para abrir</span>
      </>
    );
  else if (vista === "historico")
    corpo = (
      <>
        {cam ? (
          <>
            <Trilha c={cam} base="memoria/historico" />
            <a className="btn p nu" data-tour="mem.tirar-filtro" href="#/memoria/historico">
              <Ic n="x" />
              tirar filtro
            </a>
          </>
        ) : (
          <nav className="mem-caminho">
            <a href="#/memoria">lifeos</a>
            <span className="sep">/</span>
            <a className="on">Histórico</a>
          </nav>
        )}
        <div className="seg direita" id="mem-quem" data-tour="mem.quem">
          {(
            [
              ["", "Tudo"],
              ["c", "Claude"],
              ["v", "Você"],
            ] as const
          ).map(([k, nome]) => (
            <button key={k} className={E.quemHist === k ? "on" : undefined} data-q={k} onClick={() => ((E.quemHist = k), f.redesenhar())}>
              {nome}
            </button>
          ))}
        </div>
      </>
    );
  else if (ESPECIAIS[vista])
    corpo = (
      <nav className="mem-caminho">
        <a href="#/memoria">lifeos</a>
        <span className="sep">/</span>
        <a className="on">{ESPECIAIS[vista][1]}</a>
      </nav>
    );
  else if (arq && art && !editando) {
    tour = "mem.art-barra";
    corpo = (
      <>
        <Trilha c={arq.c} />
        <BarraDoArtefato a={art} aoEditar={() => n.entrarEdicao(arq.c)} />
      </>
    );
  } else if (arq) {
    const fav = C.favoritos.has(arq.c);
    const ehMd = arq.c.endsWith(".md") && !ehDia(arq.c);
    corpo = (
      <>
        <Trilha c={arq.c} />
        <div className="mem-barra-acoes">
          {editando ? (
            <>
              <span className="suave p mem-so-g">Ctrl+S salva</span>
              <button className="btn p" id="mem-cancelar" onClick={n.cancelar}>
                Cancelar
              </button>
              <button className="btn p ok" id="mem-salvar" data-tour="mem.salvar" onClick={n.salvar}>
                <Ic n="check" />
                Salvar
              </button>
            </>
          ) : (
            <>
              {dono ? (
                <a className="btn p pri" data-tour="mem.abrir-no" href={`#/${dono.rota}`} title={`Esta nota é ${daDe(dono.nome)} ${dono.nome}: você muda por lá`}>
                  <Ic n="external" />
                  <span className="mem-so-g">{dono.abrir}</span>
                </a>
              ) : ehMd ? (
                <div className="seg" id="mem-modo" data-tour="mem.modo" title="Leitura ⇄ Edição (Ctrl+E)">
                  <button className="on" data-m="ler" title="Leitura">
                    <Ic n="book" />
                  </button>
                  <button data-m="editar" title="Edição: o markdown e o frontmatter" onClick={() => n.entrarEdicao(arq.c)}>
                    <Ic n="pencil" />
                  </button>
                </div>
              ) : null}
              <button
                className={`btn-ic nu ${fav ? "mem-fav" : ""}`}
                id="mem-fav"
                data-tour="mem.fav"
                title={fav ? "Tirar dos favoritos" : "Pôr nos favoritos"}
                onClick={() => {
                  void K.favoritar(arq.c, !fav);
                  f.avisar(!fav ? "Nos favoritos" : "Saiu dos favoritos");
                }}
              >
                <Ic n="flag" />
              </button>
              <button className={`btn p ${dono ? "" : "pri"}`} id="mem-pedir" data-tour="mem.pedir" title={dono ? "O Claude pode mudar esta nota por você" : "Pedir algo ao Claude sobre esta nota"} onClick={(e) => menuPedir(f, e.currentTarget, arq.c)}>
                <Ic n="sparkle" />
                <span className="mem-so-g">Pedir ao Claude</span>
              </button>
              <button
                className="btn-ic nu"
                id="mem-mais"
                data-tour="mem.mais"
                title="Mais"
                onClick={(e) =>
                  f.menu(
                    e.currentTarget,
                    <>
                      <h4>{arq.c}</h4>
                      <button
                        data-m="copiar"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${RAIZ}/${arq.c}`).catch(() => {});
                          f.avisar(
                            <>
                              Caminho copiado: <code>{`${RAIZ}/${arq.c}`}</code>
                            </>,
                          );
                        }}
                      >
                        <Ic n="copy" />
                        Copiar o caminho
                      </button>
                      <a href={`#/memoria/historico/${arq.c}`}>
                        <Ic n="clock" />
                        Histórico da nota
                      </a>
                      <a href={`#/memoria/grafo/${arq.c}`}>
                        <Ic n="cubo3" />
                        Ver no grafo
                      </a>
                      <button data-m="aba" onClick={() => janelaTroca(f, true)}>
                        <Ic n="plus" />
                        Abrir outra nota em aba nova<kbd>Ctrl O</kbd>
                      </button>
                      {dono && arq.c.endsWith(".md") ? (
                        <>
                          <hr />
                          <button
                            data-m="forcar"
                            onClick={() => {
                              n.entrarEdicao(arq.c, true);
                              f.avisar(`Cuidado: esta nota é ${daDe(dono.nome)} ${dono.nome}. Mantenha as propriedades e o formato; ao salvar, eu confiro.`, { duracao: 7000 });
                            }}
                          >
                            <Ic n="pencil" />
                            Editar o arquivo mesmo assim
                          </button>
                        </>
                      ) : null}
                    </>,
                  )
                }
              >
                <Ic n="dots" />
              </button>
            </>
          )}
        </div>
      </>
    );
  } else if (pastaAtual && (cam === "artefatos" || !cam)) corpo = <Trilha c={cam} />;
  else if (pastaAtual) {
    const ap = APP_DA_PASTA[cam.split("/")[0]!];
    corpo = (
      <>
        <Trilha c={cam} />
        <div className="mem-barra-acoes">
          {ap ? (
            <a className="btn p" data-tour="mem.abrir-app" href={`#/${ap[1]}`}>
              <Ic n="apps" />
              <span className="mem-so-g">Abrir {ap[0]}</span>
            </a>
          ) : null}
          <button className="btn p" id="mem-nova-aqui" data-tour="mem.nova-aqui" onClick={() => janelaNovaNota(f, cam)}>
            <Ic n="plus" />
            <span className="mem-so-g">Nova nota aqui</span>
          </button>
        </div>
      </>
    );
  } else corpo = <Trilha c={cam} />;
  return (
    <div className="mem-barra" id="mem-barra" data-tour={tour}>
      {corpo}
    </div>
  );
}
function menuPedir(f: Ferramentas, ancora: Element, c: string) {
  const pedir = async (t: string) => {
    const r = await loja.criar(`${t}: ${c}`, { contexto: [c], tela: `Memória › ${c}`, origem: "voce", modelo: "sonnet" });
    if (!r) return;
    f.avisar("Pedido enviado ao Claude. Aviso quando estiver pronto.");
    ir("entregas/" + r.id);
  };
  f.menu(
    ancora,
    <>
      <h4>Sobre {curto(c)}</h4>
      {(
        [
          ["Resumir a nota", "list", "Resumir"],
          ["Atualizar com o que mudou desde a última alteração", "refresh", "Atualizar"],
          ["Preencher as propriedades que faltam", "tag", "Preencher propriedades"],
          ["Achar notas relacionadas e ligar", "link", "Ligar com outras notas"],
        ] as const
      ).map(([p, icone, nome]) => (
        <button key={p} data-p={p} onClick={() => void pedir(p)}>
          <Ic n={icone} />
          {nome}
        </button>
      ))}
      <button data-art="1" onClick={() => janelaNovoArtefato(f, { nota: c })}>
        <Ic n="board" />
        Transformar em artefato
      </button>
      <hr />
      <button data-p="" onClick={() => chatUi.abrir(`sobre ${c}: `)}>
        <Ic n="sparkle" />
        Outro pedido…<kbd>/</kbd>
      </button>
    </>,
  );
}

// ====================================================================================================== a nota
function NotaAberta({ n }: { n: CtxNota }) {
  const arq = n.arq!;
  const txt = conteudo(arq);
  if (arq.c.endsWith(".csv"))
    return (
      <article className="mem-folha larga">
        <h1 className="mem-titulo">{arq.c.split("/").pop()}</h1>
        <p className="suave" style={{ marginBottom: 16 }}>
          Tabela de dados. Uma skill acrescenta linhas; os apps e o Claude leem daqui.
        </p>
        <Html className="caixa mem-csv-corpo" data-tour="mem.csv" html={arq.carregada ? csv(txt) : ""} />
      </article>
    );
  if (n.editando) {
    const texto = n.ed?.texto ?? null;
    return (
      <article className="mem-folha">
        <p className="mem-edit-dica">
          <Ic n="pencil" />
          Edição: o que fica entre <code>---</code> são as propriedades (o frontmatter). Embaixo, o markdown da nota.
        </p>
        <textarea
          key={texto === null ? "abrindo" : "aberto"}
          ref={n.editor}
          className="mem-editor"
          id="mem-editor"
          data-tour="mem.editor"
          spellCheck={false}
          aria-label="Fonte da nota"
          disabled={texto === null}
          placeholder={texto === null ? "Abrindo o arquivo…" : undefined}
          defaultValue={texto ?? ""}
          style={{ height: Math.max(420, (texto || "").split("\n").length * 22 + 40) }}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              e.currentTarget.setRangeText("  ", e.currentTarget.selectionStart, e.currentTarget.selectionEnd, "end");
            }
          }}
        />
      </article>
    );
  }
  if (!arq.carregada)
    return (
      <article className="mem-folha">
        <h1 className="mem-titulo">{arq.titulo || curto(arq.c)}</h1>
        <section className="mem-props" id="mem-props" data-tour="mem.props" />
        <div className="mem-md" id="mem-md" data-tour="mem.corpo">
          <p className="mem-dica mem-carregando">
            <Ic n="giro" className="gira" />
            Abrindo a nota…
          </p>
        </div>
      </article>
    );
  const h1 = /^#\s+(.*)$/m.exec(txt)?.[1];
  const dia = ehDia(arq.c);
  const dono = n.dono;
  const lig = C.ligacoes.get(arq.c);
  const res = lig ? new Map(lig.saidas.filter((x) => x.para).map((x) => [x.alvo, x.para!])) : null;
  const marcavel = !dia && !dono;
  // a caixa marca de verdade: muda a linha da nota e grava
  const marcar = (e: React.MouseEvent) => {
    const t = e.target as HTMLInputElement;
    if (!t.matches?.("input[type=checkbox][data-l]")) return;
    const ls = conteudo(arq).split("\n");
    const i = +t.dataset.l!;
    const copia = K.copiaDaNota(arq);
    ls[i] = (ls[i] ?? "").replace(/^- \[( |x)\]/, t.checked ? "- [x]" : "- [ ]");
    arq.txt = ls.join("\n");
    void K.gravarNota(arq, copia, { erro: "A caixa não foi marcada no arquivo" });
  };
  return (
    <article className="mem-folha">
      {dia ? <NavDia c={arq.c} /> : null}
      <h1 className="mem-titulo">{h1 || curto(arq.c)}</h1>
      {arq.valida === false ? (
        <div className="aviso mem-invalida" data-tour="mem.invalida">
          <Ic n="info" className="st atencao" />
          <div>
            <b>As propriedades não batem com o tipo {arq.tipo || "nota"}.</b> {(arq.motivos || []).join("; ") || "Confira o frontmatter."} A nota está em <a href="#/memoria">Para rever</a>; corrija no modo Edição.
          </div>
        </div>
      ) : null}
      {dono && !dia ? (
        <div className="mem-dono" data-tour="mem.dono">
          <Ic n="shield" />
          <span>
            Esta nota é {daDe(dono.nome)} <b>{dono.nome}</b>: você muda por lá. O Claude também pode mudar, se você pedir no chat ou em <b>Pedir ao Claude</b>.
          </span>
          <a className="btn p" href={`#/${dono.rota}`}>
            {dono.abrir}
          </a>
        </div>
      ) : null}
      <Propriedades arq={arq} soLeitura={!!dono} />
      <Html className="mem-md" id="mem-md" data-tour={dia ? "mem.corpo-dia" : "mem.corpo"} html={md(txt, { marcavel, semH1: !!h1, res })} onClick={marcar} />
      {dia ? <Anotar c={arq.c} /> : null}
    </article>
  );
}

/** As anotações do dia (o espaço livre da nota do dia): o texto entra na seção "## Anotações". */
function Anotar({ c }: { c: string }) {
  const f = useFerr();
  const [t, setT] = useState("");
  return (
    <form
      className="mem-anotar"
      id="mem-anotar"
      data-tour="mem.anotar"
      onSubmit={(e) => {
        e.preventDefault();
        const v = t.trim();
        if (!v) return;
        const linhas = v
          .split("\n")
          .filter((l) => l.trim())
          .map((l) => (l.startsWith("- ") ? l : "- " + l));
        void K.mudarNota(
          c,
          (a) => {
            const ls = a.txt.split("\n");
            const k = ls.findIndex((l) => /^##\s+Anotações/i.test(l));
            if (k < 0) a.txt = a.txt.replace(/\s*$/, "\n") + `\n## Anotações\n${linhas.join("\n")}\n`;
            else {
              let fim = ls.findIndex((l, i) => i > k && /^##\s/.test(l));
              if (fim < 0) fim = ls.length;
              while (fim > k + 1 && !ls[fim - 1]!.trim()) fim--;
              ls.splice(fim, 0, ...linhas);
              a.txt = ls.join("\n");
            }
          },
          { erro: "A anotação não foi guardada", mesmoAssim: true },
        ).then((r) => r && f.avisar("Guardado nas anotações do dia."));
        setT("");
      }}
    >
      <label htmlFor="mem-anotar-in">
        <Ic n="pencil" />
        Anotações do dia
      </label>
      <textarea className="entrada" id="mem-anotar-in" rows={2} placeholder="Escreva o que quiser sobre o dia. Fica em Anotações, nesta nota e na aba Diário." value={t} onChange={(e) => setT(e.target.value)} />
      <button className="btn p">Guardar na nota</button>
    </form>
  );
}

// ---------------------------------------------------------------- propriedades (o frontmatter da nota)
const svgp = (d: string) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC_PROP: Record<string, string> = {
  texto: svgp('<path d="M5 7h14M5 12h14M5 17h9"/>'),
  lista: svgp('<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01" stroke-width="2.4"/>'),
  numero: svgp('<path d="M9.5 4 8 20M16 4l-1.5 16M4.5 9h15M4 15h15"/>'),
  caixa: svgp('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>'),
  data: svgp('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  link: svgp('<path d="M10 13.5a4 4 0 0 0 5.7.3l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6"/><path d="M14 10.5a4 4 0 0 0-5.7-.3l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6"/>'),
  objeto: svgp('<path d="M8 4c-2 0-3 1-3 3v2c0 1.5-1 3-2 3 1 0 2 1.5 2 3v2c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2c0 1.5 1 3 2 3-1 0-2 1.5-2 3v2c0 2-1 3-3 3"/>'),
};
const EstagioHtml = ({ v }: { v: string }) => <span className={`mem-est ${v}`}>{ESTAGIOS[v]?.[0] || v}</span>;

function Propriedades({ arq, soLeitura }: { arq: Arquivo; soLeitura: boolean }) {
  const f = useFerr();
  const [nova, setNova] = useState(false);
  const [trocando, setTrocando] = useState<string | null>(null);
  const nome = useRef<HTMLInputElement>(null);
  const tipo = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (nova) nome.current?.focus();
  }, [nova]);
  const gravar = (copia: ReturnType<typeof K.copiaDaNota>, erro: string) => void K.gravarNota(arq, copia, { erro, mesmoAssim: soLeitura });
  const mudarProp = (k: string, fn: (p: Prop) => void) => {
    const p = arq.props.find((x) => x.k === k);
    if (!p) return;
    const copia = K.copiaDaNota(arq);
    const antes = mostra(p);
    fn(p);
    if (antes === mostra(p)) return;
    gravar(copia, "A propriedade não foi gravada");
  };
  const valor = (p: Prop): ReactNode => {
    if (p.k === "estagio")
      return (
        <>
          <button
            className="mem-est-b"
            id="mem-est"
            title="Mudar o estágio"
            onClick={(e) =>
              f.menu(
                e.currentTarget,
                <>
                  <h4>Estágio da nota</h4>
                  {Object.entries(ESTAGIOS).map(([k, [, d]]) => (
                    <button key={k} data-e={k} onClick={() => mudarProp("estagio", (x) => (x.v = k))}>
                      <EstagioHtml v={k} />
                      <small className="suave">{d}</small>
                    </button>
                  ))}
                </>,
              )
            }
          >
            <EstagioHtml v={String(p.v)} />
            <Ic n="chevbaixo" />
          </button>
          <span className="mem-est-d">{ESTAGIOS[p.v]?.[1] || ""}</span>
        </>
      );
    if (p.k === "dominio")
      return (
        <>
          {nomeDom(p.v) ? <span className={`dom ${p.v}`}>{nomeDom(p.v)}</span> : <span className="suave">{p.v || "sem domínio"}</span>}
          <button
            className="mem-prop-ed"
            id="mem-dom"
            title="Trocar o domínio"
            onClick={(e) =>
              f.menu(
                e.currentTarget,
                <>
                  <h4>Domínio da nota</h4>
                  {DOMINIOS.map(([d, nomeD, icone]) => (
                    <button key={d} data-d={d} onClick={() => mudarProp("dominio", (x) => (x.v = d))}>
                      <Ic n={icone} />
                      {nomeD}
                    </button>
                  ))}
                </>,
              )
            }
          >
            <Ic n="pencil" />
          </button>
          <span className="mem-est-d">a área da vida</span>
        </>
      );
    if (p.t === "caixa") return <input type="checkbox" className="mem-in-caixa" data-p={p.k} checked={!!p.v} aria-label={p.k} onChange={(e) => mudarProp(p.k, (x) => (x.v = e.target.checked))} />;
    if (p.t === "lista")
      return (
        <span className="mem-pilulas">
          {(p.v || []).map((v: unknown, k: number) => (
            <span key={k} className={`mem-pil ${p.k === "tags" ? "tag" : ""}`}>
              {p.k === "tags" ? (
                <a className="mem-tag" data-tag={String(v)} href="#/memoria">
                  #{String(v)}
                </a>
              ) : (
                String(v)
              )}
              <button data-tira={p.k} data-i={k} title="Tirar" onClick={() => mudarProp(p.k, (x) => (x.v = x.v.filter((_: unknown, i: number) => i !== k)))}>
                <Ic n="x" />
              </button>
            </span>
          ))}
          <input
            className="mem-in mem-in-lista"
            data-junta={p.k}
            placeholder={(p.v || []).length ? "+" : "vazio"}
            aria-label={`Acrescentar em ${p.k}`}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const v = e.currentTarget.value.trim().replace(/^#/, "");
              if (!v) return;
              e.currentTarget.value = "";
              mudarProp(p.k, (x) => {
                if (!x.v.includes(v)) x.v = [...x.v, v];
              });
            }}
          />
        </span>
      );
    if (p.t === "link" && trocando !== p.k) {
      if (p.href)
        return (
          <a className="mem-wl lugar" href={`#/${p.href}`}>
            <Ic n="zap" />
            {p.v}
          </a>
        );
      const a = arquivo(p.v);
      return p.v ? (
        <>
          <a className={`mem-wl ${a ? "" : "falta"}`} href={`#/memoria/${p.v}`} data-nota={p.v}>
            {curto(p.v)}
          </a>
          <button className="mem-prop-ed" data-troca={p.k} title="Trocar a nota" onClick={() => setTrocando(p.k)}>
            <Ic n="pencil" />
          </button>
        </>
      ) : (
        <CampoProp p={p} lista="mem-notas" aoMudar={(v) => mudarProp(p.k, (x) => (x.v = v))} />
      );
    }
    if (p.t === "link") return <CampoProp p={p} lista="mem-notas" focar aoMudar={(v) => (setTrocando(null), mudarProp(p.k, (x) => (x.v = v)))} />;
    if (p.t === "objeto")
      return (
        <code className="mem-in mem-obj" title="Um valor composto: mude no modo Edição">
          {JSON.stringify(p.v)}
        </code>
      );
    if (p.t === "data" && soLeitura) return <span className="mem-data-txt">{dataBr(p.v)}</span>;
    return <CampoProp p={p} aoMudar={(v) => mudarProp(p.k, (x) => (x.v = p.t === "numero" ? (v === "" ? "" : +v) : v))} />;
  };
  const adicionar = (e: React.FormEvent) => {
    e.preventDefault();
    const k = (nome.current?.value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^\wà-ú-]/g, "");
    const t = (tipo.current?.value || "texto") as Prop["t"];
    if (!k) return nome.current?.focus();
    if (arq.props.some((p) => p.k === k)) return f.avisar(`Já existe a propriedade ${k}.`);
    const p: Prop = { k, t, v: t === "lista" ? [] : t === "caixa" ? false : t === "data" ? loja.hoje() : "" };
    const fim = arq.props.findIndex((x) => ["app", "skill", "criada", "atualizada"].includes(x.k));
    const copia = K.copiaDaNota(arq);
    arq.props.splice(fim < 0 ? arq.props.length : fim, 0, p);
    gravar(copia, "A propriedade não foi criada");
    setNova(false);
  };
  return (
    <section className={`mem-props ${soLeitura ? "so-leitura" : ""} ${E.propsFechadas ? "fechada" : ""}`} id="mem-props" data-tour="mem.props">
      <button className="mem-props-cab" id="mem-props-alt" aria-expanded={!E.propsFechadas} onClick={() => ((E.propsFechadas = !E.propsFechadas), f.redesenhar())}>
        <Ic n="seta" className="seta" />
        Propriedades<span className="contador">{arq.props.length}</span>
      </button>
      <fieldset disabled={soLeitura} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div className="mem-props-linhas">
          {arq.props.map((p) => (
            <div className="mem-prop" data-k={p.k} key={p.k}>
              <span className="mem-prop-k" title={TIPOS_PROP[p.t]}>
                <span dangerouslySetInnerHTML={{ __html: IC_PROP[p.t] || IC_PROP.texto! }} style={{ display: "contents" }} />
                <span>{p.k}</span>
              </span>
              <div className="mem-prop-v">{valor(p)}</div>
              <button
                className="mem-prop-x"
                data-rm={p.k}
                title="Remover a propriedade"
                onClick={() => {
                  const copia = K.copiaDaNota(arq);
                  arq.props = arq.props.filter((y) => y.k !== p.k);
                  gravar(copia, "A propriedade não foi tirada");
                }}
              >
                <Ic n="x" />
              </button>
            </div>
          ))}
          {nova ? (
            <form className="mem-prop nova" id="mem-prop-form" onSubmit={adicionar}>
              <input className="mem-in" id="mem-prop-nome" ref={nome} placeholder="nome" autoComplete="off" aria-label="Nome da propriedade" />
              <select className="mem-in" id="mem-prop-tipo" ref={tipo} aria-label="Tipo">
                {Object.entries(TIPOS_PROP).map(([k, nomeT]) => (
                  <option key={k} value={k}>
                    {nomeT}
                  </option>
                ))}
              </select>
              <button className="btn p ok" type="submit">
                Adicionar
              </button>
              <button className="btn p nu" type="button" id="mem-prop-desiste" onClick={() => setNova(false)}>
                Cancelar
              </button>
            </form>
          ) : (
            <button className="mem-prop-mais" id="mem-prop-mais" onClick={() => setNova(true)}>
              <Ic n="plus" />
              Adicionar propriedade
            </button>
          )}
          <datalist id="mem-notas">
            {C.arquivos
              .filter((a) => a.c.endsWith(".md") && gavetaDe(a.c.split("/")[0]!) === "notas")
              .slice(0, 3000)
              .map((a) => (
                <option key={a.c} value={a.c} />
              ))}
          </datalist>
        </div>
      </fieldset>
    </section>
  );
}
/** Um campo de propriedade: grava ao sair (ou no Enter), como o "change" de um campo de texto. */
function CampoProp({ p, aoMudar, lista, focar }: { p: Prop; aoMudar: (v: string) => void; lista?: string; focar?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focar) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [focar]);
  const tipo = p.t === "numero" ? "number" : p.t === "data" ? "date" : "text";
  return (
    <input
      key={String(p.v)}
      ref={ref}
      className={`mem-in ${p.t === "numero" ? "mono" : ""}`}
      type={tipo}
      step={p.t === "numero" ? "any" : undefined}
      data-p={p.k}
      list={lista}
      defaultValue={String(p.v ?? "")}
      placeholder={p.t === "link" ? "pasta/nota.md" : "vazio"}
      onBlur={(e) => e.currentTarget.value.trim() !== String(p.v ?? "") && aoMudar(e.currentTarget.value.trim())}
      onChange={(e) => {
        // a data e a nota escolhida na lista gravam na hora; o texto e o número, ao sair do campo
        if (p.t === "data" && e.target.value !== String(p.v ?? "")) aoMudar(e.target.value);
        else if (p.t === "link" && arquivo(e.target.value.trim()) && e.target.value.trim() !== p.v) aoMudar(e.target.value.trim());
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

// ====================================================================================================== uma pasta
function Pasta({ cam }: { cam: string }) {
  const f = useFerr();
  const pre = cam + "/";
  const notas = C.arquivos.filter((a) => a.c.startsWith(pre) && !a.c.slice(pre.length).includes("/"));
  const subs = [...new Set(C.arquivos.filter((a) => a.c.startsWith(pre) && a.c.slice(pre.length).includes("/")).map((a) => a.c.slice(pre.length).split("/")[0]!))].sort();
  const leia = arquivo(pre + "CLAUDE.md");
  useEffect(() => {
    if (leia && !leia.carregada) K.garantir([leia.c]);
  }, [leia?.c]); // eslint-disable-line react-hooks/exhaustive-deps
  const ap = APP_DA_PASTA[cam.split("/")[0]!];
  const s = (E.base[cam] ||= { ord: null, dir: 1, f: "", fora: null });
  const freq: Record<string, number> = {};
  for (const a of notas) if (!a.c.endsWith("CLAUDE.md")) for (const p of a.props) freq[p.k] = (freq[p.k] || 0) + 1;
  const chaves = Object.keys(freq).sort((a, b) => freq[b]! - freq[a]!);
  if (s.fora === null) {
    const vis = chaves.filter((k) => !OCULTAS.includes(k) && k !== "tags" && k !== "atualizada").slice(0, 5);
    s.fora = new Set(chaves.filter((k) => !vis.includes(k) && k !== "atualizada"));
    if (vis.length > 4) s.fora.add("atualizada");
  }
  const cols = chaves.filter((k) => !s.fora!.has(k));
  if (s.ord === null) {
    s.ord = cols.includes("data") ? "data" : cols.includes("semana") ? "semana" : "_nome";
    s.dir = s.ord === "_nome" ? 1 : -1;
  }
  const val = (a: Arquivo, k: string) => (k === "_nome" ? curto(a.c) : a.props.find((p) => p.k === k)?.v);
  const linhas = notas
    .filter((a) => !a.c.endsWith("CLAUDE.md"))
    .filter((a) => !s.f || (curto(a.c) + " " + a.props.map(mostra).join(" ")).toLowerCase().includes(s.f.toLowerCase()))
    .sort((a, b) => {
      const x = val(a, s.ord!);
      const y = val(b, s.ord!);
      return +(x === undefined) - +(y === undefined) || (typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), "pt", { numeric: true })) * s.dir;
    });
  const tipoDe = (k: string) => notas.map((a) => a.props.find((p) => p.k === k)).find(Boolean)?.t;
  const ordenar = (k: string) => {
    if (s.ord === k) s.dir *= -1;
    else {
      s.ord = k;
      s.dir = 1;
    }
    f.redesenhar();
  };
  const th = (k: string, nome: string, cls = "") => (
    <th key={k} className={cls}>
      <button data-ord={k} title={`Ordenar por ${nome}`} onClick={() => ordenar(k)}>
        {nome}
        {s.ord === k ? <Ic n="arrowup" className={"mem-ord " + (s.dir < 0 ? "desc" : "")} /> : null}
      </button>
    </th>
  );
  const celula = (p: Prop | undefined, k: string): ReactNode => {
    if (!p)
      return (
        <td key={k} className="vazia">
          —
        </td>
      );
    if (p.k === "estagio")
      return (
        <td key={k}>
          <EstagioHtml v={String(p.v)} />
        </td>
      );
    if (p.t === "caixa")
      return (
        <td key={k} className="c">
          {p.v ? <Ic n="check" className="mem-sim" /> : <span className="mem-nao">—</span>}
        </td>
      );
    if (p.t === "numero")
      return (
        <td key={k} className="num">
          {num(p.v)}
        </td>
      );
    if (p.t === "data")
      return (
        <td key={k} className="data">
          {dataBr(p.v)}
        </td>
      );
    if (p.t === "lista")
      return (
        <td key={k}>
          <span className="mem-pilulas">
            {(p.v || []).map((v: unknown, i: number) => (
              <span key={i} className={`mem-pil ${p.k === "tags" ? "tag" : ""}`}>
                {p.k === "tags" ? "#" : ""}
                {String(v)}
              </span>
            ))}
          </span>
        </td>
      );
    if (p.t === "link")
      return (
        <td key={k}>
          {p.href ? (
            <a href={`#/${p.href}`}>{p.v}</a>
          ) : (
            <a className={`mem-wl ${arquivo(p.v) ? "" : "falta"}`} href={`#/memoria/${p.v}`} data-nota={p.v}>
              {curto(p.v)}
            </a>
          )}
        </td>
      );
    return <td key={k}>{typeof p.v === "object" ? JSON.stringify(p.v) : String(p.v ?? "")}</td>;
  };
  const numericas = chaves.filter((k) => tipoDe(k) === "numero");
  return (
    <article className="mem-folha larga">
      <header className="mem-pasta-cab" data-tour="mem.pasta-cab">
        <Ic n={icPasta(cam)} />
        <div>
          <h1 className="mem-titulo">{cam.split("/").pop()}</h1>
          <p className="suave">
            {PASTAS[cam]?.[1] || "Pasta"} · {pl(notas.length, "arquivo", "arquivos")}
            {subs.length ? ` · ${pl(subs.length, "subpasta", "subpastas")}` : ""}
          </p>
        </div>
      </header>
      {ap ? (
        <div className="aviso mem-app-dica" data-tour="mem.app-dica">
          <Ic n="apps" className="st marca" />
          <div>
            A aba{" "}
            <a href={`#/${ap[1]}`}>
              <b>{ap[0]}</b>
            </a>{" "}
            é uma tela sobre estas notas: cada linha abaixo é uma nota, cada coluna é uma propriedade dela.
          </div>
        </div>
      ) : null}
      <div className="mem-base" data-tour="mem.tabela">
        <div className="mem-base-barra">
          <span className="mem-base-vista">
            <Ic n="list" />
            Tabela
          </span>
          <label className="campo mem-base-filtro" data-tour="mem.tabela-filtro">
            <Ic n="search" />
            <input id="mem-base-f" placeholder="Filtrar" autoComplete="off" value={s.f} onChange={(e) => ((s.f = e.target.value), f.redesenhar())} />
          </label>
          {numericas.length ? (
            <button
              className="btn p"
              id="mem-virar-graf"
              data-tour="mem.virar-graf"
              title="Uma coluna de número destas notas vira um gráfico (um artefato)"
              onClick={(e) =>
                f.menu(
                  e.currentTarget,
                  <>
                    <h4>Qual coluna vira gráfico?</h4>
                    {numericas.map((k) => (
                      <button
                        key={k}
                        data-col={k}
                        onClick={() =>
                          void pedirArtefato(f, {
                            titulo: `${k.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase())} em ${cam.split("/").pop()}`,
                            tipo: "grafico",
                            fontes: notas.filter((a) => !a.c.endsWith("CLAUDE.md")).map((a) => a.c),
                            descricao: "",
                            tabela: { pasta: cam, coluna: k },
                          })
                        }
                      >
                        <Ic n="bars" />
                        {k}
                      </button>
                    ))}
                  </>,
                )
              }
            >
              <Ic n="bars" />
              <span className="mem-so-g">Virar gráfico</span>
            </button>
          ) : null}
          <button
            className="btn p"
            id="mem-base-cols"
            data-tour="mem.tabela-cols"
            onClick={(e) =>
              f.menu(
                e.currentTarget,
                <ColunasDaTabela chaves={chaves} fora={s.fora!} aoMudar={f.redesenhar} />,
              )
            }
          >
            <Ic n="gear" />
            Propriedades<span className="contador">{cols.length}</span>
          </button>
        </div>
        <div className="mem-rolagem">
          <table className="mem-base-t">
            <thead>
              <tr>
                {th("_nome", "Nota")}
                {cols.map((k) => th(k, k, tipoDe(k) === "numero" ? "num" : ""))}
              </tr>
            </thead>
            <tbody id="mem-base-corpo">
              {subs.map((x) => (
                <tr className="sub" key={"s-" + x}>
                  <td className="nome" colSpan={cols.length + 1}>
                    <a href={`#/memoria/${pre + x}`}>
                      <Ic n="pasta" className="mem-ic-pasta" />
                      {x}
                      <small>{C.arquivos.filter((a) => a.c.startsWith(pre + x + "/")).length} notas</small>
                    </a>
                  </td>
                </tr>
              ))}
              {linhas.length ? (
                linhas.map((a) => (
                  <tr key={a.c}>
                    <td className="nome">
                      <a href={`#/memoria/${a.c}`} data-nota={a.c}>
                        <Ic n={icArq(a.c)} />
                        {curto(a.c).split("/").pop()}
                      </a>
                    </td>
                    {cols.map((k) => celula(a.props.find((p) => p.k === k), k))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={cols.length + 1} className="vazia" style={{ textAlign: "center", padding: 24 }}>
                    Nenhuma nota com esse filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {leia ? (
        <section className="caixa mem-regras" data-tour="mem.readme">
          <div className="caixa-cab">
            <Ic n="book" />
            <a href={`#/memoria/${leia.c}`} style={{ color: "inherit" }}>
              CLAUDE.md
            </a>
            <span className="suave p" style={{ fontWeight: 400 }}>
              as regras desta pasta: o Claude lê antes de trabalhar aqui
            </span>
          </div>
          <Html className="mem-md" html={md(conteudo(leia), { semH1: true, prof: 1 })} />
        </section>
      ) : null}
    </article>
  );
}
function ColunasDaTabela({ chaves, fora, aoMudar }: { chaves: string[]; fora: Set<string>; aoMudar: () => void }) {
  const [, setV] = useState(0);
  return (
    <>
      <h4>Propriedades na tabela</h4>
      {chaves.map((k) => (
        <button
          key={k}
          data-col={k}
          data-fica=""
          onClick={() => {
            if (fora.has(k)) fora.delete(k);
            else fora.add(k);
            setV((v) => v + 1);
            aoMudar();
          }}
        >
          <Ic n={fora.has(k) ? "pontoc" : "okc"} className={fora.has(k) ? "" : "st sucesso"} />
          {k}
        </button>
      ))}
    </>
  );
}

// ====================================================================================================== o fundo do cofre
function Fundo() {
  const f = useFerr();
  const [q, setQ] = useState("");
  const r = useBusca(q, 7);
  const cs = C.historico.get("") || [];
  useEffect(() => {
    void K.carregarHistorico("").catch(() => {});
  }, []);
  const leia = arquivo("CLAUDE.md");
  const cont = contadores();
  const daNota = (c: string) => c.endsWith(".md") && !c.endsWith("CLAUDE.md") && c.includes("/") && ehLivre(c) && !c.startsWith("entrada/");
  const vistos = E.vistos.filter((c) => arquivo(c) && daNota(c));
  const escolhas = continuar();
  const motivo = Object.fromEntries(escolhas.map((x) => [x.caminho, x.motivo]));
  const recentes = [...vistos.slice(0, 1), ...escolhas.map((x) => x.caminho)].filter((c, k, l) => arquivo(c) && l.indexOf(c) === k).slice(0, 6);
  useEffect(() => K.garantir([...recentes, ...(leia ? [leia.c] : [])]), [recentes.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const trechoDe = (c: string) =>
    conteudo(arquivo(c))
      .split("\n")
      .map((l) => l.replace(/^[-*>#\s|]+/, "").replace(/\*\*|`|\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, (_m, x?: string) => (x ? curto(x) : "")).trim())
      .find((l) => l.length > 12 && !/^-+$/.test(l)) || "";
  const nPasta = (pp: string) => C.arquivos.filter((a) => a.c.startsWith(pp + "/")).length;
  const topo = [...new Set(C.arquivos.filter((a) => a.c.includes("/")).map((a) => a.c.split("/")[0]!))];
  const semana = cs.filter((k) => k.quando > Date.now() - 7 * 864e5);
  const bytes = C.arquivos.reduce((s, a) => s + (a.bytes || 0), 0);
  // a busca do fundo: o nome primeiro, depois o texto do índice e os registros dos apps (onda 5.2)
  const ql = q.trim().toLowerCase();
  const porNome = ql ? C.arquivos.filter((a) => curto(a.c).toLowerCase().includes(ql)).slice(0, 7) : [];
  const porTexto = (r?.notas || []).map((x) => x.c).filter((c) => !porNome.some((a) => a.c === c));
  const doApp = (r?.apps || []).slice(0, 3);
  const res = [...porNome.map((a) => a.c), ...porTexto].slice(0, 7 - doApp.length);
  return (
    <article className="mem-folha larga mem-casa">
      <form
        className="mem-casa-busca"
        id="mem-casa-busca"
        data-tour="mem.casa-busca"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (res[0]) irMem(res[0]);
          else if (doApp[0]) location.hash = doApp[0].href;
          else if (q.trim()) janelaNovaNotaCom(f, q.trim());
        }}
      >
        <Ic n="search" />
        <input id="mem-casa-q" placeholder="Abrir ou buscar uma nota…" aria-label="Abrir ou buscar uma nota" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="btn p" id="mem-casa-nova" onClick={() => janelaNovaNota(f, "")}>
          <Ic n="pencil" />
          <span className="mem-so-g">Nova nota</span>
        </button>
        <div className="mem-casa-res" id="mem-casa-res" hidden={!q.trim()}>
          {res.map((c, k) => (
            <a key={c} href={`#/memoria/${c}`} className={k ? undefined : "foco"}>
              <Ic n={icArq(c)} />
              <span>{curto(c)}</span>
              <small>{c}</small>
            </a>
          ))}
          {doApp.map((x, k) => (
            <a key={x.app + x.id} href={x.href} data-res-app={x.app} className={res.length || k ? undefined : "foco"}>
              <Ic n="apps" />
              <span>{x.titulo || "Registro " + x.id}</span>
              <SeloDoApp x={x} />
            </a>
          ))}
          <button type="button" data-criar-nota={q.trim()} onClick={() => janelaNovaNotaCom(f, q.trim())}>
            <Ic n="plus" />
            <span>Criar a nota “{q.trim()}”</span>
          </button>
        </div>
      </form>
      {cont.entrada || cont.jardim ? (
        <p className="mem-casa-espera" data-tour="mem.casa-espera">
          {cont.entrada ? (
            <a href="#/memoria/entrada">
              <Ic n="inbox" />
              <b>{cont.entrada}</b> na caixa de entrada
            </a>
          ) : null}
          {cont.jardim ? (
            <a href="#/memoria/triagem">
              <Ic n="sprout" />
              <b>{cont.jardim}</b> propostas da triagem
            </a>
          ) : null}
        </p>
      ) : null}
      <section className="mem-continuar" data-tour="mem.continuar">
        <div className="mem-secao-cab">
          <Ic n="clock" />
          <h2>Continuar de onde parou</h2>
          <span className="suave p">
            o que a <a href="#/memoria/triagem">triagem</a> viu que ficou pela metade
          </span>
        </div>
        <div className="mem-cont-g">
          {recentes.length ? (
            recentes.map((c) => (
              <a key={c} className="mem-cont" href={`#/memoria/${c}`} data-nota={c}>
                <b>
                  <Ic n={icArq(c)} />
                  <span>{legivel(c)}</span>
                </b>
                <p>
                  {motivo[c] ? (
                    <>
                      <Ic n="sprout" className="mem-cont-ic" />
                      {motivo[c]}
                    </>
                  ) : (
                    trechoDe(c).slice(0, 110)
                  )}
                </p>
                <small>
                  {c.includes("/") ? c.split("/").slice(0, -1).join("/") + "/" : "raiz"} · {vistos[0] === c ? "você abriu há pouco" : `mudou ${ha(arquivo(c)!.quando)}`}
                </small>
              </a>
            ))
          ) : (
            <p className="mem-dica">Nada pela metade. A triagem olha de novo no domingo, às 18:00.</p>
          )}
        </div>
      </section>
      <Rever />
      <section className="mem-gavetas" data-tour="mem.gavetas">
        <div className="mem-secao-cab">
          <Ic n="database" />
          <h2>As três gavetas</h2>
        </div>
        <p className="mem-gav-intro">Notas é a sua parte, organizada do seu jeito. Artefatos são o que já está pronto para mostrar. Registros são o dado das telas, e mudam por lá.</p>
        <div className="mem-gav-g">
          {GAVETAS.map(([g, nome, , pastas]) => {
            const ex = EXPLICA[g] || [nome, "", "pasta"];
            const ps = g === "notas" ? [...FIXAS.filter((x) => topo.includes(x)), ...topo.filter((x) => gavetaDe(x) === "notas" && !FIXAS.includes(x)).sort()] : g === "artefatos" ? (C.artefatos.length ? ["artefatos"] : []) : pastas.filter((pp) => nPasta(pp));
            const ult = cs.find((k) => k.arqs.some((a) => ps.some((pp) => a.c.startsWith(pp + "/"))));
            return (
              <section key={g} className={`mem-gav ${g}`}>
                <div className="mem-gav-cab">
                  <Ic n={ex[2]} />
                  <h3>{nome}</h3>
                  <small>{g === "artefatos" ? pl(C.artefatos.length, "artefato", "artefatos") : `${ps.reduce((s, pp) => s + nPasta(pp), 0)} notas`}</small>
                </div>
                <p>{ex[1]}</p>
                <div className="mem-gav-pastas">
                  {ps.map((pp) => (
                    <a key={pp} href={`#/memoria/${pp}`}>
                      <Ic n={icPasta(pp)} />
                      <span>{pp}</span>
                      <small>{pp === "artefatos" ? C.artefatos.length : nPasta(pp)}</small>
                    </a>
                  ))}
                </div>
                {ult ? (
                  <div className="mem-gav-ult">
                    {ult.autor === "c" ? <Ic n="sparkle" className="mem-ic-claude" /> : null}
                    <span>{ult.msg}</span>
                    <small>{ha(ult.quando)}</small>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </section>
      {leia ? (
        <details className="mem-sabe" data-tour="mem.readme">
          <summary>
            <Ic n="book" />O que o Claude sabe sobre você<small>as regras gerais, no CLAUDE.md da raiz</small>
            <a className="p direita" href="#/memoria/CLAUDE.md">
              editar
            </a>
          </summary>
          <Html className="mem-md" html={md(conteudo(leia), { semH1: true, prof: 1 })} />
        </details>
      ) : null}
      <p className="mem-casa-pe" data-tour="mem.casa-pe">
        {C.arquivos.length} notas · {topo.length} pastas · {(bytes / 1024).toFixed(0)} KB de texto no seu computador · {semana.length} alterações em 7 dias
      </p>
    </article>
  );
}

function NaoExiste({ cam }: { cam: string }) {
  const f = useFerr();
  const criar = () => {
    const c = cam.endsWith(".md") ? cam : cam + ".md";
    const nome = curto(c).split("/").pop()!;
    const pasta = c.includes("/") ? c.split("/")[0]! : "";
    const hoje = loja.hoje();
    K.criarNota({ caminho: c, fm: { tipo: "nota", titulo: nome, tags: [pasta || "notas"], criada: hoje, atualizada: hoje }, corpo: `# ${nome}\n\n` }).then(
      (a) => {
        E.editar = true;
        if (a.c === cam) f.redesenhar();
        else irMem(a.c);
      },
      (e) => f.avisar(e.message, { erro: true }),
    );
  };
  return (
    <article className="mem-folha">
      <div className="vazio" data-tour="mem.nao-existe">
        <Ic n="file" />
        <h3>{curto(cam)} ainda não existe</h3>
        <p>
          Nenhuma nota em <code>{cam}</code>. No Obsidian, um link para uma nota que não existe a cria quando você clica.
        </p>
        <div className="linha-flex" style={{ justifyContent: "center" }}>
          <button className="btn pri" id="mem-criar-esta" onClick={criar}>
            <Ic n="plus" />
            Criar esta nota
          </button>
          <a className="btn" href="#/memoria">
            Voltar ao cofre
          </a>
        </div>
      </div>
    </article>
  );
}

// ====================================================================================================== histórico
const Quem = ({ k, comVia = true }: { k: Commit; comVia?: boolean }) =>
  k.autor === "l" ? (
    <span className="mem-quem">
      <span className="avatar p">
        <Ic n="database" />
      </span>
      <b>{k.nome || "LifeOS"}</b>
    </span>
  ) : k.autor === "c" ? (
    <span className="mem-quem">
      <span className="avatar p claude">
        <Ic n="sparkle" />
      </span>
      <b>Claude</b>
      {k.via && comVia ? (
        <>
          {" "}
          <span className="suave">via</span> {K.rotaDaSkill(k.via) ? <a href={`#/${K.rotaDaSkill(k.via)}`}>{k.via}</a> : k.via}
        </>
      ) : null}
    </span>
  ) : (
    <span className="mem-quem">
      <span className="avatar p">
        <Ic n="user" />
      </span>
      <b>você</b>
    </span>
  );
const LinhasDoDiff = ({ d }: { d: string[] }) => (
  <>
    {d.map((l, i) => (
      <div key={i} className={l[0] === "+" ? "mais" : l[0] === "-" ? "menos" : undefined}>
        {l[0] === " " ? "  " + l.slice(1) : l[0] + " " + l.slice(1)}
      </div>
    ))}
  </>
);
function Historico({ cam }: { cam: string }) {
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  useEffect(() => {
    void K.carregarHistorico(cam).catch(() => {});
  }, [cam]);
  const lista = C.historico.get(cam);
  const titulo = `Histórico${cam ? ` de ${curto(cam)}` : ""}`;
  if (!lista)
    return (
      <article className="mem-folha larga" data-tour="mem.historico">
        <h1 className="mem-titulo">{titulo}</h1>
        <p className="mem-dica mem-carregando">
          <Ic n="giro" className="gira" />
          Lendo o git do cofre…
        </p>
      </article>
    );
  const todos = lista.filter((k) => !E.quemHist || k.autor === E.quemHist);
  const grupos: Array<{ d: string; t: number; ks: Commit[] }> = [];
  for (const k of todos) {
    const d = chaveDia(k.quando);
    if (grupos[grupos.length - 1]?.d !== d) grupos.push({ d, t: k.quando, ks: [] });
    grupos[grupos.length - 1]!.ks.push(k);
  }
  const abrir = (k: Commit) => {
    const s = new Set(abertos);
    if (s.has(k.h)) s.delete(k.h);
    else {
      s.add(k.h);
      void K.carregarDiff(k.hash).catch(() => {});
    }
    setAbertos(s);
  };
  return (
    <article className="mem-folha larga" data-tour="mem.historico">
      <h1 className="mem-titulo">{titulo}</h1>
      <p className="suave" style={{ marginBottom: 20 }}>
        O que mudou na memória, quem mudou e por quê. Clique numa alteração para ver o que entrou e o que saiu.
      </p>
      {grupos.length ? (
        grupos.map((g) => (
          <div key={g.d}>
            <div className="mem-dia">
              <Ic n="branch" />
              Alterações de {diaDe(g.t)}
            </div>
            <div className="caixa mem-commits">
              {g.ks.map((k) => {
                const ab = abertos.has(k.h);
                const arqs = C.diffs.get(k.hash);
                const mais = arqs ? arqs.reduce((s, a) => s + a.mais, 0) : 0;
                const menos = arqs ? arqs.reduce((s, a) => s + a.menos, 0) : 0;
                return (
                  <div key={k.hash} className={`mem-commit ${ab ? "aberto" : ""}`} data-h={k.h} data-tour="mem.commit">
                    <div className="item">
                      <div className="corpo">
                        <button className="tit mem-commit-tit" data-abre={k.h} onClick={() => abrir(k)}>
                          {k.msg}
                        </button>
                        <div className="meta">
                          <Quem k={k} />
                          {k.exec ? <a href={`#/entregas/${k.exec}`}>ver a entrega</a> : null}
                          <span>{ha(k.quando)}</span>
                          {k.novo ? <span className="rotulo marca">agora há pouco</span> : null}
                        </div>
                      </div>
                      <div className="fim">
                        {arqs ? (
                          <span className="mem-pm">
                            <b className="mais">+{mais}</b> <b className="menos">−{menos}</b>
                          </span>
                        ) : (
                          <span className="mem-pm suave">{pl(k.arqs.length, "arquivo", "arquivos")}</span>
                        )}
                        <code className="some-p">{k.h}</code>
                        <button className="btn-ic nu" data-abre={k.h} title={ab ? "Fechar" : "Ver o que mudou"} onClick={() => abrir(k)}>
                          <Ic n="seta" className="seta" />
                        </button>
                      </div>
                    </div>
                    {ab ? (
                      <div className="mem-diffs">
                        {!arqs ? (
                          <p className="mem-dica mem-carregando">
                            <Ic n="giro" className="gira" />
                            Lendo o que mudou…
                          </p>
                        ) : (
                          <>
                            {arqs.slice(0, 40).map((a) => (
                              <div className="diff" key={a.c}>
                                <div className="cab">
                                  <Ic n="file" /> <a href={`#/memoria/${a.c}`}>{a.c}</a>{" "}
                                  <span className="mem-pm">
                                    <b className="mais">+{a.mais}</b> <b className="menos">−{a.menos}</b>
                                  </span>
                                </div>
                                <LinhasDoDiff d={a.d} />
                              </div>
                            ))}
                            {arqs.length > 40 ? <p className="mem-dica">e mais {arqs.length - 40} arquivos</p> : null}
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))
      ) : (
        <div className="caixa">
          <div className="vazio">
            <Ic n="clock" />
            <h3>Nenhuma alteração</h3>
            <p>Nada mudou aqui com esse filtro.</p>
          </div>
        </div>
      )}
    </article>
  );
}

// ====================================================================================================== direita: os painéis


const limpa = (l: string) => l.replace(/^[-*>\s]+/, "").replace(/^\[.\]\s*/, "").replace(/\*\*|`/g, "");
function contexto(l: string, c: string) {
  const esc2 = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc2(limpa(l))
    .replace(new RegExp(`\\[\\[${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\|[^\\]]*)?\\]\\]`, "g"), `<mark>${esc2(curto(c))}</mark>`)
    .replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, (_, x: string) => esc2(curto(x)));
}

function Direita({ vista, cam, arq, pastaAtual }: { vista: string; cam: string; arq?: Arquivo; pastaAtual: boolean }) {
  const f = useFerr();
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  useEffect(() => {
    void K.carregarHistorico(arq && arq.c.endsWith(".md") ? arq.c : "").catch(() => {});
  }, [arq?.c]);
  if (!arq || !arq.c.endsWith(".md")) return <Sobre vista={vista} cam={cam} arq={arq} pastaAtual={pastaAtual} />;
  const txt = conteudo(arq);
  const lendoLig = !C.ligacoes.has(arq.c);
  const ent = entradas(arq.c);
  const men = C.mencoes.get(arq.c) || [];
  const sai = saidas(arq);
  const tags = tagsDe(arq);
  const hs = [...txt.matchAll(/^(#{2,3})\s+(.*)$/gm)].map((m) => [m[1]!.length, m[2]!] as const);
  const hist = (C.historico.get(arq.c) || []).slice(0, 5);
  const dono = donoDe(arq.c);
  const rel = relacionadas(arq.c);
  const lendo = <p className="mem-dica">Lendo as ligações…</p>;
  const ligarMencao = (bc: string, nome: string) => {
    const re = new RegExp(`(^|[^\\wà-ú\\[])(${nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?![\\wà-ú\\]])`);
    void K.mudarNota(
      bc,
      (b) => {
        const novo = b.txt.replace(re, `$1[[${arq.c}|$2]]`);
        if (novo === b.txt) return false;
        b.txt = novo;
      },
      { erro: "A ligação não foi escrita" },
    ).then((r) => {
      if (!r) return;
      C.mencoes.delete(arq.c);
      C.ligacoes.delete(arq.c);
      f.avisar(
        <>
          Ligado: <b>{curto(bc)}</b> agora aponta para <b>{curto(arq.c)}</b>.
        </>,
      );
    });
  };
  const abrir = (k: Commit) => {
    const s = new Set(abertos);
    if (s.has(k.h)) s.delete(k.h);
    else {
      s.add(k.h);
      void K.carregarDiff(k.hash).catch(() => {});
    }
    setAbertos(s);
  };
  return (
    <>
      <div className="mem-dir-cab">
        <Ic n={icArq(arq.c)} />
        <span>{curto(arq.c)}</span>
      </div>
      {ehDia(arq.c) ? (
        <Secao k="cal" ic="calgrid" nome="Calendário">
          <Html html={calendarioHtml(arq.c)} />
        </Secao>
      ) : null}
      <Secao k="local" ic="cubo3" nome="Grafo local">
        <GrafoLocal c={arq.c} />
        <a className="p" href={`#/memoria/grafo/${arq.c}`}>
          ver no grafo do cofre
        </a>
      </Secao>
      <Secao k="backlinks" ic="link" nome="Backlinks" n={lendoLig ? null : ent.length}>
        {lendoLig
          ? lendo
          : ent.length
            ? ent.map(({ c, linhas }) => (
                <div className="mem-bl" key={c}>
                  <a href={`#/memoria/${c}`} data-nota={c}>
                    <Ic n={icArq(c)} />
                    {curto(c)}
                  </a>
                  {linhas.map((l, i) => (
                    <p key={i} dangerouslySetInnerHTML={{ __html: contexto(l, arq.c) }} />
                  ))}
                </div>
              ))
            : <p className="mem-dica">Nenhuma nota aponta para esta ainda.</p>}
      </Secao>
      {men.length ? (
        <Secao k="mencoes" ic="at" nome="Menções não ligadas" n={men.length}>
          {men.map((m) => (
            <div className="mem-bl" key={m.c}>
              <a href={`#/memoria/${m.c}`} data-nota={m.c}>
                <Ic n={icArq(m.c)} />
                {curto(m.c)}
              </a>
              <p dangerouslySetInnerHTML={{ __html: marcas(m.linha) }} />
              {dono ? null : (
                <button className="btn p" data-ligar={m.c} data-nome={m.nome} onClick={() => ligarMencao(m.c, m.nome)}>
                  <Ic n="link" />
                  Ligar
                </button>
              )}
            </div>
          ))}
        </Secao>
      ) : null}
      {rel.length ? (
        <Secao k="relacionadas" ic="refresh" nome="Relacionadas sem ligação" n={rel.length}>
          {rel.map((r) => (
            <div className="mem-bl" key={r.c}>
              <a href={`#/memoria/${r.c}`} data-nota={r.c}>
                <Ic n={icArq(r.c)} />
                {legivel(r.c)}
              </a>
              <p>dividem {r.tags.map((t) => `#${t}`).join(" ")}</p>
              {dono ? null : (
                <button
                  className="btn p"
                  data-rel={r.c}
                  onClick={() =>
                    void K.mudarNota(
                      arq.c,
                      (a) => {
                        if (saidas(a).includes(r.c)) return false;
                        a.txt = verTambem(a.txt, r.c);
                      },
                      { erro: "A ligação não foi escrita" },
                    ).then((x) => x && f.avisar(<>Ligada: <b>{curto(arq.c)}</b> agora aponta para <b>{curto(r.c)}</b>.</>))
                  }
                >
                  <Ic n="link" />
                  Ligar
                </button>
              )}
            </div>
          ))}
        </Secao>
      ) : null}
      <Secao k="saida" ic="external" nome="Links de saída" n={lendoLig ? null : sai.length}>
        {lendoLig ? (
          lendo
        ) : (
          <div className="mem-lista-p">
            {sai.length ? (
              sai.map((c) => (
                <a key={c} className={arquivo(c) ? undefined : "falta"} href={`#/memoria/${c}`} data-nota={c}>
                  <Ic n={arquivo(c) ? icArq(c) : "plus"} />
                  <span>{curto(c)}</span>
                  {arquivo(c) ? null : <small>não existe</small>}
                </a>
              ))
            ) : (
              <p className="mem-dica">Esta nota não aponta para nenhuma outra.</p>
            )}
          </div>
        )}
      </Secao>
      <Secao k="tags" ic="tag" nome="Tags" n={tags.length}>
        <div className="mem-pilulas">
          {tags.length ? (
            tags.map((t) => (
              <a key={t} className="mem-pil tag mem-tag" data-tag={t} href="#/memoria">
                #{t}
              </a>
            ))
          ) : (
            <span className="mem-dica">Sem tags.</span>
          )}
        </div>
      </Secao>
      <Secao k="sumario" ic="list" nome="Sumário" n={hs.length}>
        <nav className="mem-sumario">
          {hs.length ? (
            hs.map(([nv, t], k) => (
              <button key={k} data-h={k} className={"n" + nv} onClick={() => document.getElementById(`mem-h-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                {t.replace(/\*\*|`/g, "")}
              </button>
            ))
          ) : (
            <p className="mem-dica">A nota não tem seções.</p>
          )}
        </nav>
      </Secao>
      <Secao k="hist" ic="clock" nome="Histórico desta nota">
        <div className="mem-hist">
          {hist.length ? (
            hist.map((k) => {
              const d = abertos.has(k.h) ? C.diffs.get(k.hash) : undefined;
              return (
                <div key={k.hash} className={`mem-hist-i ${abertos.has(k.h) ? "aberto" : ""}`}>
                  <button data-abre={k.h} onClick={() => abrir(k)}>
                    <span>{k.msg}</span>
                    <small>
                      {k.autor === "c" ? `Claude${k.via ? " · " + k.via : ""}` : k.autor === "l" ? k.nome || "LifeOS" : "você"} · {ha(k.quando)}
                    </small>
                  </button>
                  {abertos.has(k.h) ? (
                    !d ? (
                      <p className="mem-dica">Lendo o que mudou…</p>
                    ) : (
                      <>
                        <div className="diff">
                          <LinhasDoDiff d={d.find((a) => a.c === arq.c)?.d || []} />
                        </div>
                        {k.exec ? (
                          <a className="p" href={`#/entregas/${k.exec}`}>
                            ver a entrega que escreveu isto
                          </a>
                        ) : null}
                      </>
                    )
                  ) : null}
                </div>
              );
            })
          ) : (
            <p className="mem-dica">{C.historico.has(arq.c) ? `Nenhuma alteração no git do cofre ainda (mudou ${ha(arq.quando)}; as suas entram num commit depois de 30 s sem mexer).` : "Lendo o histórico…"}</p>
          )}
        </div>
        <a className="p" href={`#/memoria/historico/${arq.c}`}>
          ver todo o histórico
        </a>
      </Secao>
    </>
  );
}
function Sobre({ vista, cam, arq, pastaAtual }: { vista: string; cam: string; arq?: Arquivo; pastaAtual: boolean }) {
  const naPasta = pastaAtual && !!cam;
  const cs = C.historico.get("") || [];
  useEffect(() => {
    void K.carregarHistorico("").catch(() => {});
  }, []);
  const dentro = (c: string) => !naPasta || c === cam || c.startsWith(cam + "/");
  const semana = cs.filter((k) => k.quando > Date.now() - 7 * 864e5 && k.arqs.some((a) => dentro(a.c)));
  const doisLados = semana.filter((k) => k.autor === "c" || k.autor === "v");
  const pc = doisLados.length ? Math.round((doisLados.filter((k) => k.autor === "c").length / doisLados.length) * 100) : 0;
  const pv = doisLados.length ? 100 - pc : 0;
  const ativas = Object.entries(semana.flatMap((k) => k.arqs.map((a) => (a.c.includes("/") ? a.c.split("/")[0]! : "raiz"))).reduce<Record<string, number>>((o, p) => ((o[p] = (o[p] || 0) + 1), o), {}))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const ap = naPasta ? APP_DA_PASTA[cam.split("/")[0]!] : null;
  return (
    <>
      <div className="mem-dir-cab">{vista === "historico" ? "Histórico" : arq ? "Tabela" : "Pasta"}</div>
      <Secao k="sobre" ic="info" nome={naPasta ? "Sobre a pasta" : "Sobre o cofre"}>
        <p className="suave">
          {naPasta ? (
            <>
              {PASTAS[cam]?.[1] || "Uma pasta do cofre"}.
              {ap ? (
                <>
                  {" "}
                  A tela <a href={`#/${ap[1]}`}>{ap[0]}</a> mostra estas notas.
                </>
              ) : null}
            </>
          ) : (
            "Tudo o que o LifeOS sabe sobre a sua vida, em arquivos de texto no seu computador. O Claude lê daqui o contexto e guarda aqui o que faz."
          )}
        </p>
        <h4>Quem escreveu (7 dias)</h4>
        <div className="prop">
          <i style={{ width: `${pc}%`, background: "var(--marca)" }} />
          <i style={{ width: `${pv}%`, background: "var(--link)" }} />
        </div>
        <div className="prop-leg">
          <span>
            <i className="mem-pt" style={{ background: "var(--marca)" }} /> <b>Claude</b> {pc}%
          </span>
          <span>
            <i className="mem-pt" style={{ background: "var(--link)" }} /> <b>você</b> {pv}%
          </span>
        </div>
      </Secao>
      {naPasta ? null : (
        <Secao k="ativas" ic="pulso" nome="Pastas mais ativas">
          <div className="mem-lista-p">
            {ativas.map(([p, n]) => (
              <a key={p} href={`#/memoria${p === "raiz" ? "" : "/" + p}`}>
                <Ic n={icPasta(p)} />
                <span>{p}</span>
                <small>{n}</small>
              </a>
            ))}
          </div>
        </Secao>
      )}
      <Secao k="recentes" ic="clock" nome="Últimas alterações">
        <div className="mem-hist">
          {semana.length ? (
            semana.slice(0, 6).map((k) => (
              <a key={k.hash} href={`#/memoria/${k.arqs[0]?.c || ""}`}>
                <span>{k.msg}</span>
                <small>
                  {k.autor === "c" ? "Claude" : k.autor === "l" ? k.nome || "LifeOS" : "você"} · {ha(k.quando)}
                </small>
              </a>
            ))
          ) : (
            <p className="mem-dica">Nada mudou nesta semana.</p>
          )}
        </div>
      </Secao>
    </>
  );
}

// ====================================================================================================== status
function Status({ vista, cam, arq, editando, pastaAtual }: { vista: string; cam: string; arq?: Arquivo; editando: boolean; pastaAtual: boolean }) {
  if (ESPECIAIS[vista]) return <StatusDaVista vista={vista} />;
  if (vista === "arquivos" && cam === "artefatos") return <StatusDoArtefato a={null} />;
  const art = arq ? artefatoDaNota(arq.c) : undefined;
  if (art && !editando) return <StatusDoArtefato a={art} />;
  if (vista === "grafo") {
    const g = C.grafo.get(E.grafo.estrutura ? "1" : "0");
    return g ? (
      <>
        <span>{g.nos.length} notas</span>
        <span>{g.elos.length} ligações</span>
      </>
    ) : null;
  }
  if (vista === "historico") {
    const ks = C.historico.get(cam) || [];
    return (
      <>
        <span>{ks.length} alterações</span>
        <span>{ks.filter((k) => k.autor === "c").length} do Claude</span>
      </>
    );
  }
  if (arq) {
    const txt = conteudo(arq);
    const pal = arq.c.endsWith(".csv") ? null : (txt.replace(/[#*`>|[\]-]/g, " ").match(/\S+/g) || []).length;
    const k = C.historico.get(arq.c)?.[0];
    const quem = k ? (k.autor === "c" ? `por Claude${k.via ? ` (${k.via})` : ""} ` : k.autor === "v" ? "por você " : `por ${k.nome || "LifeOS"} `) : "";
    return (
      <>
        {arq.c.endsWith(".md") ? <span>{entradas(arq.c).length} backlinks</span> : <span>{txt.trim().split("\n").length - 1} linhas</span>}
        {pal === null ? null : <span>{pal} palavras</span>}
        <span className="some-p">{txt.length} caracteres</span>
        <span className="direita mem-status-quem">{editando ? "editando" : `alterada ${quem}${ha(arq.quando)}`}</span>
      </>
    );
  }
  if (pastaAtual) {
    const pre = cam ? cam + "/" : "";
    return (
      <>
        <span>{C.arquivos.filter((a) => a.c.startsWith(pre)).length} notas</span>
        <span>
          {RAIZ}
          {cam ? "/" + cam : ""}
        </span>
      </>
    );
  }
  return null;
}
