// O onboarding (docs/onboarding.md): as boas-vindas da primeira visita, o tour de cada página (tecla `?`), o tour
// completo por todas as telas (com o mapa e o progresso guardado) e os "primeiros passos" do Início.
//
// O tour mede a região na hora (seletores `data-tour="…"` e ids, nunca coordenadas: o layout é fluido) e só mostra as
// que estão à vista. Quem abre: os eventos de documento `lifeos:ajuda` (o tour da página), `lifeos:boasvindas`,
// `lifeos:tour-completo` (`detail: "mapa"` abre o mapa) e `lifeos:feito` (um passo feito); `?tour` no endereço abre o
// tour da tela, e a primeira visita (sem `lifeos-visto`, sem `?semtour`) abre as boas-vindas.
import { useAvisos } from "@lifeos/ui";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Ic } from "../icones.tsx";
import { loja } from "../loja.ts";
import { caminhoAtual, ir } from "../rotas.ts";
import { TIPOS, tourDaCasca, tourDaRota, type Regiao, type Tipo, type Tour } from "./tours.ts";
import "./onboarding.css";

const guardar = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ok */
  }
};
const ler = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
/** O Markdown curto dos textos do tour (constantes do código): `código` e **negrito**, com o resto escapado. */
const md = (s = "") =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
const Md = ({ t, como = "span", className }: { t: string; como?: "span" | "dd" | "h2" | "h3" | "p"; className?: string }) => {
  const C = como;
  return <C className={className} dangerouslySetInnerHTML={{ __html: md(t) }} />;
};

/** Marca um passo dos "primeiros passos" do Início (`lifeos-passos`) e avisa quem desenha (`lifeos:passos`). */
export function marcarPasso(k: string) {
  try {
    const s = JSON.parse(ler("lifeos-passos") || "{}");
    if (s[k]) return;
    s[k] = 1;
    guardar("lifeos-passos", JSON.stringify(s));
    document.dispatchEvent(new CustomEvent("lifeos:passos"));
  } catch {
    /* ok */
  }
}

// ------------------------------------------------------------------ o roteiro do tour completo, na ordem do menu
const hoje = (d = 0) => {
  const [a, m, dia] = loja.hoje().split("-").map(Number);
  const x = new Date(Date.UTC(a!, m! - 1, dia! + d));
  return x.toISOString().slice(0, 10);
};
const notasDoCofre = (): string[] => (loja.estado?.notas?.arquivos || []).map((x: { c?: string }) => String(x?.c || "")).filter((c: string) => c.endsWith(".md"));
/** Com a ponte, o item preferido se existe no cofre; senão o primeiro que houver (o cofre é seu, não o de exemplo). */
const existeOu = (preferido: string, lista: string[]) => (!lista.length || lista.includes(preferido) ? preferido : lista[0]!);
const primeiraExec = (f: (r: any) => boolean, reserva: string) => String(loja.execucoes.find(f)?.id ?? reserva);

interface Capitulo {
  id: string;
  grupo: string;
  nome: string;
  rota: () => string;
  casca?: boolean;
}
export const ROTEIRO: Capitulo[] = [
  { id: "casca", grupo: "LifeOS", nome: "O que aparece em todas as telas", rota: () => "", casca: true },
  { id: "inicio", grupo: "Início", nome: "Os widgets do Início", rota: () => "" },
  { id: "cal-semana", grupo: "Agenda", nome: "Calendário: a semana", rota: () => "agenda/semana" },
  { id: "cal-mes", grupo: "Agenda", nome: "Calendário: o mês", rota: () => "agenda/calendario" },
  { id: "cal-dia", grupo: "Agenda", nome: "Calendário: um dia", rota: () => "agenda/dia/" + hoje() },
  { id: "tarefas", grupo: "Agenda", nome: "Tarefas: as listas", rota: () => "agenda/tarefas" },
  { id: "tarefa", grupo: "Agenda", nome: "Uma tarefa aberta", rota: () => "agenda/item/" + String((loja.estado?.tarefas || []).find((t: any) => !t?.feita)?.id ?? 1) },
  { id: "habitos", grupo: "Agenda", nome: "Hábitos", rota: () => "agenda/habitos" },
  { id: "foco", grupo: "Agenda", nome: "Foco", rota: () => "agenda/foco" },
  { id: "diario", grupo: "Diário", nome: "Escrever o dia", rota: () => "diario" },
  { id: "diario-dia", grupo: "Diário", nome: "Reler um dia", rota: () => "diario/" + hoje(-1) },
  { id: "email", grupo: "E-mail", nome: "A caixa de entrada", rota: () => "email" },
  { id: "email-um", grupo: "E-mail", nome: "Um e-mail aberto", rota: () => "email/imobiliaria-lar" },
  { id: "entregas", grupo: "Entregas", nome: "Os resultados do Claude", rota: () => "entregas" },
  { id: "entrega", grupo: "Entregas", nome: "Uma entrega aberta", rota: () => "entregas/" + primeiraExec((r) => !!loja.entrega(r.id), "1040") },
  { id: "aprovacoes", grupo: "Aprovações", nome: "O que espera o seu ok", rota: () => "aprovacoes" },
  { id: "aprovacao", grupo: "Aprovações", nome: "Uma aprovação aberta", rota: () => "aprovacoes/" + primeiraExec((r) => !!r.aprovacao && (r.estado === "aguardando" || r.estado === "interrompida"), "1044") },
  { id: "memoria", grupo: "Memória", nome: "O cofre", rota: () => "memoria" },
  { id: "nota", grupo: "Memória", nome: "Uma nota aberta", rota: () => "memoria/" + existeOu("viagens/lisboa-2027.md", notasDoCofre()) },
  { id: "pasta", grupo: "Memória", nome: "Uma pasta", rota: () => "memoria/ideias" },
  { id: "entrada", grupo: "Memória", nome: "Caixa de entrada", rota: () => "memoria/entrada" },
  { id: "triagem", grupo: "Memória", nome: "Triagem", rota: () => "memoria/triagem" },
  { id: "perguntar", grupo: "Memória", nome: "Perguntar à memória", rota: () => "memoria/perguntar" },
  { id: "galeria", grupo: "Memória", nome: "Galeria de artefatos", rota: () => "memoria/artefatos" },
  { id: "artefato", grupo: "Memória", nome: "Um artefato", rota: () => "memoria/artefatos/Lisboa em 14 dias.md" },
  { id: "nota-dia", grupo: "Memória", nome: "A nota do dia", rota: () => "memoria/diario/" + hoje(-1) + ".md" },
  { id: "grafo", grupo: "Memória", nome: "Grafo 3D", rota: () => "memoria/grafo" },
  { id: "historico", grupo: "Memória", nome: "Histórico", rota: () => "memoria/historico" },
  { id: "apps", grupo: "Apps", nome: "Os seus apps", rota: () => "apps" },
  { id: "claude", grupo: "Claude", nome: "Visão geral", rota: () => "claude" },
  { id: "skills", grupo: "Claude", nome: "Skills", rota: () => "skills" },
  { id: "skill", grupo: "Claude", nome: "Uma skill", rota: () => "skills/" + existeOu("planejar-semana", loja.skills.map((x: any) => String(x?.slug || "")).filter(Boolean)) },
  { id: "rotinas", grupo: "Claude", nome: "Rotinas", rota: () => "rotinas" },
  { id: "rotina", grupo: "Claude", nome: "Uma rotina", rota: () => "rotinas/" + existeOu("resumo-do-dia", (loja.estado?.rotinas || []).map((x: any) => String(x?.id || "")).filter(Boolean)) },
  { id: "atividade", grupo: "Claude", nome: "Atividade", rota: () => "atividade" },
  { id: "execucao", grupo: "Claude", nome: "Uma execução", rota: () => "atividade/" + primeiraExec((r) => r.estado === "feito" && !r.gerada, "1040") },
  { id: "insights", grupo: "Claude", nome: "Insights e uso do plano", rota: () => "insights" },
  { id: "config", grupo: "Configurações", nome: "Configurações", rota: () => "config" },
  { id: "conectores", grupo: "Configurações", nome: "Conectores", rota: () => "config/conectores" },
  { id: "notificacoes", grupo: "Configurações", nome: "Notificações", rota: () => "config/notificacoes" },
];

const CH_GUIA = "lifeos-tour-completo";
interface Progresso {
  k: number;
  vistos: string[];
  fim: boolean;
}
const lerGuia = (): Progresso => {
  try {
    const g = JSON.parse(ler(CH_GUIA) || "null");
    return g && Array.isArray(g.vistos) ? g : { k: 0, vistos: [], fim: false };
  } catch {
    return { k: 0, vistos: [], fim: false };
  }
};
const salvarGuia = (g: Progresso) => guardar(CH_GUIA, JSON.stringify(g));

function visivel(el: Element | null): el is HTMLElement {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 4 && r.height > 4 && !el.closest("[hidden]") && getComputedStyle(el).visibility !== "hidden";
}
const achar = (sel: string): Element | null => {
  try {
    return document.querySelector(sel);
  } catch {
    return null;
  }
};

/** Para os testes e para o gerador do tutorial: o tour da tela, o da casca e o roteiro, sem abrir nada. */
declare global {
  interface Window {
    lifeosTour?: { pagina: () => Tour | null; casca: () => Tour; roteiro: () => Array<{ id: string; grupo: string; nome: string; rota: string }> };
  }
}
window.lifeosTour = {
  pagina: () => tourDaRota(caminhoAtual()),
  casca: tourDaCasca,
  roteiro: () => ROTEIRO.map((c) => ({ id: c.id, grupo: c.grupo, nome: c.nome, rota: c.rota() })),
};

// ------------------------------------------------------------------ o componente
type Janela = null | "boasvindas" | "mapa" | "fim";
interface EstadoDoTour {
  tour: Tour;
  regs: Regiao[];
  passo: number; // -1 = a apresentação da página
}

export function Onboarding() {
  const avisar = useAvisos();
  const [janela, setJanela] = useState<Janela>(null);
  const [t, setT] = useState<EstadoDoTour | null>(null);
  /** O capítulo do tour completo em andamento (`null` fora dele). */
  const guia = useRef<number | null>(null);
  const [, setV] = useState(0);
  const redesenhar = () => setV((v) => v + 1);

  const fecharTour = ({ pausa = true } = {}) => {
    setT((atual) => {
      if (pausa && atual && guia.current !== null) {
        const k = guia.current;
        guia.current = null;
        avisar(`Tour completo pausado na tela ${k + 1} de ${ROTEIRO.length}. Para continuar: menu do perfil → Tour completo.`, { duracao: 5000 });
      }
      return null;
    });
  };

  const abrirTour = (explicito?: Tour | null) => {
    const tour = explicito || tourDaRota(caminhoAtual());
    if (!tour) {
      if (guia.current !== null) return capituloFeito(1);
      avisar("Esta página ainda não tem tour.");
      return;
    }
    const regs = tour.regioes.filter((r) => visivel(achar(r.sel)));
    if (guia.current !== null && !regs.length) return capituloFeito(1); // nada à vista nesta tela: segue
    setJanela(null);
    setT({ tour, regs, passo: -1 });
    marcarPasso("tour");
  };

  const iniciarGuia = (k0: number) => {
    const k = Math.max(0, Math.min(ROTEIRO.length - 1, k0 | 0));
    const g = lerGuia();
    salvarGuia({ ...g, k, fim: false });
    setT(null);
    setJanela(null);
    guia.current = k;
    const cap = ROTEIRO[k]!;
    const alvo = cap.rota();
    const abrir = () => {
      if (guia.current === k) abrirTour(cap.casca ? tourDaCasca() : null);
    };
    if (caminhoAtual() === alvo) {
      setTimeout(abrir, 60);
      return;
    }
    const quando = () => {
      document.removeEventListener("lifeos:pagina", quando);
      setTimeout(abrir, 650); // a página monta, o 3D e as listas assentam
    };
    document.addEventListener("lifeos:pagina", quando);
    ir(alvo);
  };

  const capituloFeito = (d = 1) => {
    const k0 = guia.current;
    if (k0 === null) return;
    const g = lerGuia();
    const cap = ROTEIRO[k0]!;
    if (d > 0 && !g.vistos.includes(cap.id)) g.vistos.push(cap.id);
    const k = k0 + d;
    if (k >= ROTEIRO.length) {
      salvarGuia({ ...g, fim: true, k: 0 });
      guia.current = null;
      setT(null);
      marcarPasso("tour-completo");
      setJanela("fim");
      return;
    }
    salvarGuia(g);
    if (k < 0) return;
    iniciarGuia(k);
  };

  const andar = (d: number) => {
    if (!t) return;
    if (t.passo + d >= t.regs.length) return guia.current !== null ? capituloFeito(1) : fecharTour();
    if (guia.current !== null && t.passo + d < -1) return guia.current > 0 ? capituloFeito(-1) : undefined;
    setT({ ...t, passo: Math.max(-1, t.passo + d) });
  };
  const andarRef = useRef(andar);
  andarRef.current = andar;
  const fecharRef = useRef(fecharTour);
  fecharRef.current = fecharTour;

  // os eventos que abrem o onboarding, o teclado do tour e a primeira visita
  useEffect(() => {
    const ajuda = () => abrirTour();
    const completo = (e: Event) => ((e as CustomEvent).detail === "mapa" ? setJanela("mapa") : iniciarGuia(lerGuia().fim ? 0 : lerGuia().k));
    const bv = () => {
      guardar("lifeos-visto", "1");
      setT(null);
      setJanela("boasvindas");
    };
    const feito = (e: Event) => marcarPasso(String((e as CustomEvent).detail || ""));
    document.addEventListener("lifeos:ajuda", ajuda);
    document.addEventListener("lifeos:tour-completo", completo);
    document.addEventListener("lifeos:boasvindas", bv);
    document.addEventListener("lifeos:feito", feito);
    const q = new URLSearchParams(location.search);
    let tm: ReturnType<typeof setTimeout> | undefined;
    if (q.has("tour")) tm = setTimeout(() => abrirTour(), 900);
    else if (!q.has("semtour") && !ler("lifeos-visto"))
      tm = setTimeout(() => {
        // com o assistente da primeira vez aberto, as boas-vindas ficam para depois de criar o cofre
        if (!document.querySelector(".instalacao")) bv();
      }, 700);
    return () => {
      clearTimeout(tm);
      document.removeEventListener("lifeos:ajuda", ajuda);
      document.removeEventListener("lifeos:tour-completo", completo);
      document.removeEventListener("lifeos:boasvindas", bv);
      document.removeEventListener("lifeos:feito", feito);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // antes de pintar (layout): o Esc logo depois de o tour aparecer já o fecha (com o efeito comum, ele podia chegar antes do ouvinte)
  useLayoutEffect(() => {
    if (!t) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        e.stopImmediatePropagation();
        andarRef.current(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopImmediatePropagation();
        andarRef.current(-1);
      } else if (e.key === "Escape") {
        e.stopImmediatePropagation();
        fecharRef.current();
      }
    };
    const mexeu = () => redesenhar();
    addEventListener("keydown", tecla, true);
    addEventListener("resize", mexeu);
    addEventListener("scroll", mexeu, true);
    return () => {
      removeEventListener("keydown", tecla, true);
      removeEventListener("resize", mexeu);
      removeEventListener("scroll", mexeu, true);
    };
  }, [t]);

  return (
    <>
      {t ? <CartaoDoTour t={t} guia={guia.current} andar={andar} fechar={() => fecharTour()} capituloFeito={capituloFeito} abrirMapa={() => (fecharTour({ pausa: false }), (guia.current = null), setJanela("mapa"))} /> : null}
      {janela === "boasvindas" ? (
        <Veu classe="g" aoFechar={() => setJanela(null)}>
          <BoasVindas />
          <div className="janela-pe">
            <button className="btn" onClick={() => setJanela(null)}>
              Explorar sozinho
            </button>
            <button className="btn" id="bv-tour" onClick={() => (setJanela(null), abrirTour())}>
              Só o tour desta página
            </button>
            <button className="btn pri" id="bv-completo" onClick={() => iniciarGuia(lerGuia().fim ? 0 : lerGuia().k)}>
              Fazer o tour completo ({ROTEIRO.length} telas)
            </button>
          </div>
        </Veu>
      ) : null}
      {janela === "mapa" ? <Mapa aoFechar={() => setJanela(null)} ir={iniciarGuia} /> : null}
      {janela === "fim" ? (
        <Veu aoFechar={() => setJanela(null)}>
          <div className="bv">
            <p className="bv-sobre">Tour completo</p>
            <h2>Você viu o LifeOS inteiro</h2>
            <p className="bv-lead">
              Foram {ROTEIRO.length} telas, do Início às Configurações. O tour de cada página continua na tecla <b>?</b> (ou no menu do perfil, em Boas-vindas e tour), e o mapa do tour completo também fica no menu do perfil.
            </p>
          </div>
          <div className="janela-pe">
            <button className="btn" id="guia-mapa" onClick={() => setJanela("mapa")}>
              Ver o mapa
            </button>
            <button className="btn pri" onClick={() => setJanela(null)}>
              Começar a usar
            </button>
          </div>
        </Veu>
      ) : null}
    </>
  );
}

/** A janela sobre a página (`.veu > .janela`), como a do kit, mas com o corpo livre (as boas-vindas não têm cabeçalho). */
function Veu({ children, aoFechar, classe }: { children: ReactNode; aoFechar: () => void; classe?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  useEffect(() => {
    ref.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fechar.current();
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);
  return createPortal(
    <div className="veu" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className={classe ? `janela ${classe}` : "janela"} role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function BoasVindas() {
  return (
    <div className="bv">
      <p className="bv-sobre">Bem-vindo ao</p>
      <h2>LifeOS</h2>
      <p className="bv-lead">Um painel para a sua vida, operado pelo Claude Code. São três peças:</p>
      <ol className="bv-pecas">
        <li>
          <b>O front (este painel)</b>
          <span>mostra tudo e recebe seus cliques. Ele não pensa: não escreve, não decide.</span>
        </li>
        <li>
          <b>Os arquivos (a memória)</b>
          <span>notas, diário, skills e rotinas em texto, numa pasta sua. O front lê; o Claude lê e escreve.</span>
        </li>
        <li>
          <b>O Claude Code (o motor)</b>
          <span>faz o trabalho que pede inteligência: quando você pede, ou sozinho, no horário de cada rotina.</span>
        </li>
      </ol>
      <p className="bv-lead">Por isso, cada coisa no app é de um destes tipos:</p>
      <div className="bv-tipos">
        {(Object.entries(TIPOS) as Array<[Tipo, [string, string]]>).map(([k, [n, d]]) => (
          <div key={k}>
            <span className={`tipo ${k}`}>
              <b>{k}</b>
            </span>
            <b>{n}</b>
            <small>{d}</small>
          </div>
        ))}
      </div>
      <p className="bv-ouro">
        <b>O LifeOS é a fonte da verdade:</b> o que o Claude produz (um plano, um resumo, um achado) chega em <b>Entregas</b>, e o aviso é sobre o resultado, e não sobre a skill ter rodado.
      </p>
      {loja.motor === "simulado" ? (
        <p className="bv-ouro">
          <b>Modo de demonstração:</b> este LifeOS está com um cofre de demonstração e o motor simulado. Dá para clicar em tudo: as etapas e as entregas são feitas pela própria ponte, e nada é enviado ao Claude.
        </p>
      ) : null}
      <p className="bv-ouro">
        <b>Regra de ouro:</b> quando o Claude trabalha sozinho, numa rotina, ele nunca age fora do LifeOS (enviar, pagar, marcar) sem o seu ok: para e espera em <b>Aprovações</b>. O que você mesmo pede ou clica vale na hora, e uma sugestão se resolve no chat.
      </p>
    </div>
  );
}

function Mapa({ aoFechar, ir: irPara }: { aoFechar: () => void; ir: (k: number) => void }) {
  const g = lerGuia();
  const grupos = [...new Set(ROTEIRO.map((c) => c.grupo))];
  return (
    <Veu classe="g" aoFechar={aoFechar}>
      <div className="janela-cab">
        <Ic n="ajuda" />
        Tour completo do LifeOS
        <span className="suave p" style={{ fontWeight: 400 }}>
          {g.vistos.length} de {ROTEIRO.length} telas vistas
        </span>
        <button className="btn-ic nu direita" title="Fechar" onClick={aoFechar}>
          <Ic n="x" />
        </button>
      </div>
      <div className="janela-corpo guia-mapa" id="guia-mapa-l">
        <div className="guia-barra">
          <i style={{ width: `${Math.round((g.vistos.length / ROTEIRO.length) * 100)}%` }} />
        </div>
        {grupos.map((gr) => (
          <section key={gr}>
            <h4>{gr}</h4>
            {ROTEIRO.map((c, k) =>
              c.grupo === gr ? (
                <button key={c.id} className={`guia-cap ${g.vistos.includes(c.id) ? "visto" : ""} ${k === g.k && !g.fim ? "aqui" : ""}`} data-cap={k} onClick={() => irPara(k)}>
                  <em>{g.vistos.includes(c.id) ? <Ic n="check" /> : k + 1}</em>
                  <span>{c.nome}</span>
                  {k === g.k && !g.fim && g.vistos.length ? <small>você parou aqui</small> : null}
                </button>
              ) : null,
            )}
          </section>
        ))}
      </div>
      <div className="janela-pe">
        <button className="btn" id="guia-zerar" onClick={() => (salvarGuia({ k: 0, vistos: [], fim: false }), irPara(0))}>
          Recomeçar do zero
        </button>
        <span style={{ marginLeft: "auto" }} />
        <button className="btn" onClick={aoFechar}>
          Fechar
        </button>
        <button className="btn pri" id="guia-ir" onClick={() => irPara(g.fim ? 0 : g.k)}>
          {g.vistos.length && !g.fim ? "Continuar de onde parei" : "Começar"}
        </button>
      </div>
    </Veu>
  );
}

interface PropsDoCartao {
  t: EstadoDoTour;
  guia: number | null;
  andar: (d: number) => void;
  fechar: () => void;
  capituloFeito: (d: number) => void;
  abrirMapa: () => void;
}

function CartaoDoTour({ t, guia, andar, fechar, capituloFeito, abrirMapa }: PropsDoCartao) {
  const luz = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const { tour, regs, passo } = t;
  const r = passo >= 0 ? regs[passo] : undefined;

  // a região some no meio do tour (a tela mudou de estado): segue para a próxima
  useEffect(() => {
    if (r && !achar(r.sel)) andar(1);
  });

  // centrar a região e pôr o cartão onde não a cubra
  useLayoutEffect(() => {
    if (!r) return;
    const alvo = achar(r.sel);
    if (!alvo || !luz.current || !card.current) return;
    alvo.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
  }, [r]);
  useLayoutEffect(() => {
    if (!r) return;
    const alvo = achar(r.sel);
    const l = luz.current;
    const c = card.current;
    if (!alvo || !l || !c) return;
    const b = alvo.getBoundingClientRect();
    const P = 6,
      M = 14,
      B = 10;
    const x = Math.max(4, b.left - P),
      y = Math.max(4, b.top - P),
      w = Math.min(innerWidth - x - 4, b.width + P * 2),
      h = Math.min(innerHeight - y - 4, b.height + P * 2);
    Object.assign(l.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    const cw = c.offsetWidth,
      ch = c.offsetHeight;
    const cabe = (cx: number, cy: number) => cx >= B && cy >= B && cx + cw <= innerWidth - B && cy + ch <= innerHeight - B;
    const xa = Math.max(B, Math.min(innerWidth - cw - B, x)),
      ya = Math.max(B, Math.min(innerHeight - ch - B, y));
    let pos = (
      [
        [xa, y + h + M],
        [xa, y - M - ch],
        [x + w + M, ya],
        [x - M - cw, ya],
      ] as Array<[number, number]>
    ).find(([a, bb]) => cabe(a, bb));
    if (!pos) {
      // região grande: o canto que menos a cobre
      const cantos: Array<[number, number]> = [
        [innerWidth - cw - B, innerHeight - ch - B],
        [B, innerHeight - ch - B],
        [innerWidth - cw - B, B],
        [B, B],
      ];
      const cobre = ([a, bb]: [number, number]) => Math.max(0, Math.min(a + cw, x + w) - Math.max(a, x)) * Math.max(0, Math.min(bb + ch, y + h) - Math.max(bb, y));
      pos = cantos.sort((p, q) => cobre(p) - cobre(q))[0]!;
    }
    c.style.left = `${pos[0]}px`;
    c.style.top = `${pos[1]}px`;
  });

  const faixa =
    guia !== null ? (
      <div className="guia-faixa">
        <span>
          <b>Tour completo</b> · tela {guia + 1} de {ROTEIRO.length} · {ROTEIRO[guia]!.grupo}
        </span>
        <button type="button" data-t="mapa" title="Ver todas as telas do tour e pular para qualquer uma" onClick={abrirMapa}>
          mapa
        </button>
        <div className="guia-barra">
          <i style={{ width: `${Math.round(((guia + (passo + 1) / (regs.length + 1)) / ROTEIRO.length) * 100)}%` }} />
        </div>
      </div>
    ) : null;
  const x = (
    <button className="tour-x" data-t="fechar" title={guia !== null ? "Pausar o tour (Esc)" : "Fechar (Esc)"} onClick={fechar}>
      ×
    </button>
  );

  return createPortal(
    <div className={passo === -1 ? "tour intro" : "tour"}>
      <div className="tour-luz" ref={luz} />
      {passo === -1 ? (
        <div className="tour-card centro" role="dialog" aria-live="polite" ref={card}>
          {x}
          {faixa}
          <p className="bv-sobre">{guia !== null ? ROTEIRO[guia]!.nome : "Agora vamos falar desta página"}</p>
          <Md t={tour.nome} como="h2" />
          <Md t={tour.resumo} como="p" className="bv-lead" />
          <p className="tour-url">
            <code>{location.hash || "#/"}</code> · {regs.length} regiões
          </p>
          <ol className="tour-lista">
            {regs.map((rg, k) => (
              <li key={k}>
                <em>{k + 1}</em>
                <Md t={rg.titulo} />
                {rg.tipo.map((tp) => (
                  <span key={tp} className={`tipo ${tp}`}>
                    <b>{tp}</b>
                  </span>
                ))}
              </li>
            ))}
          </ol>
          <div className="tour-acoes">
            {guia !== null ? (
              <>
                {guia > 0 ? (
                  <button className="btn" data-t="voltar" title="Tela anterior do tour" onClick={() => capituloFeito(-1)}>
                    ←
                  </button>
                ) : null}
                <button className="btn" data-t="pular" onClick={() => capituloFeito(1)}>
                  Pular esta tela
                </button>
              </>
            ) : (
              <>
                <button className="btn" data-t="fechar" onClick={fechar}>
                  Fechar
                </button>
                <button className="btn" data-t="completo" title={`Um roteiro por todas as ${ROTEIRO.length} telas do LifeOS`} onClick={abrirMapa}>
                  Tour completo
                </button>
              </>
            )}
            <button className="btn pri" data-t="prox" onClick={() => andar(1)}>
              Começar →
            </button>
          </div>
        </div>
      ) : r ? (
        <div className="tour-card" role="dialog" aria-live="polite" ref={card}>
          {x}
          {faixa}
          <p className="tour-passo">
            <Md t={tour.nome} /> · {passo + 1} de {regs.length}
          </p>
          <Md t={r.titulo} como="h3" />
          <div className="tour-tipos">
            {r.tipo.map((tp) => (
              <span key={tp} className={`tipo ${tp}`} title={TIPOS[tp]?.[1]}>
                <b>{tp}</b> {TIPOS[tp]?.[0]}
              </span>
            ))}
          </div>
          <dl>
            <dt>Você faz</dt>
            <Md t={r.voce} como="dd" />
            <dt>O Claude faz</dt>
            <Md t={r.claude} como="dd" />
            {r.como ? (
              <>
                <dt>Como funciona por trás</dt>
                <Md t={r.como} como="dd" className="mono" />
              </>
            ) : null}
          </dl>
          {r.experimente ? (
            <p className="tour-exp">
              <b>Experimente</b> <Md t={r.experimente} />
            </p>
          ) : null}
          <div className="tour-pontos">
            {regs.map((_, k) => (
              <i key={k} className={k === passo ? "on" : ""} />
            ))}
          </div>
          <div className="tour-acoes">
            <button className="btn" data-t="ant" onClick={() => andar(-1)}>
              ←
            </button>
            <button className="btn pri" data-t="prox" onClick={() => andar(1)}>
              {passo === regs.length - 1 ? (guia !== null ? (guia === ROTEIRO.length - 1 ? "Concluir o tour" : "Próxima tela →") : "Pronto") : "Próximo →"}
            </button>
          </div>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
