// As telas vivas do cofre: a Caixa de entrada, a Triagem, Perguntar à memória, "Para rever hoje" e os extras da nota
// do dia (a navegação entre os dias e o calendário). Tudo vem da ponte: as capturas de `entrada/` (com a sugestão do
// Claude, `GET /api/entrada`), as propostas da triagem (`GET /api/triagem`) e as perguntas, que são execuções de
// `/perguntar-memoria` (a resposta é a entrega delas). Nada muda nas notas sem o seu clique.
import { useEffect, useState } from "react";
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";
import { ir } from "../../rotas.ts";
import { Ic, St, ha } from "../entregas/comum.tsx";
import * as K from "./cofre.ts";
import { C, arquivo, conteudo, ehLivre, entradas, RE_DIA, saidas, tagsDe, type Valor } from "./cofre.ts";
import { janelaEscolherNota } from "./Janelas.tsx";
import { atr, curto, ic, icArq, legivel, md, pl, semLink } from "./md.ts";
import { E, irMem } from "./tela.ts";
import { JanelaDaMemoria, Secao, useFerr } from "./ui.tsx";

const IC_FORMATO: Record<string, string> = { texto: "pencil", link: "link", áudio: "wave", foto: "camera" };
const prop = (c: string, k: string) => arquivo(c)?.props?.find((p) => p.k === k)?.v;
/** É de Notas (sua), fora da caixa de entrada. */
const deNotas = (c: string) => !!c && c.includes("/") && ehLivre(c) && !c.startsWith("entrada/");
export const ehDia = (c: string) => RE_DIA.test(c || "");

// ------------------------------------------------------------------ a caixa de entrada
export const DESTINOS: Record<string, [string, string, string]> = {
  tarefa: ["Virar tarefa", "calcheck", "entra na lista de tarefas da Agenda"],
  registro: ["Virar registro", "list", "uma linha num registro: gasto, treino"],
  ideia: ["Virar rabisco em ideias", "sprout", "uma nota crua no Zettelkasten, para lapidar"],
  juntar: ["Juntar a uma nota", "link", "entra numa nota que já existe"],
  descartar: ["Descartar", "trash", "some da caixa; a nota fica no histórico"],
};
const DA_PONTE: Record<string, string> = { tarefa: "tarefa", registro: "registro", rabisco: "ideia", ideia: "ideia", juntar: "juntar", descartar: "descartar" };
const PARA_PONTE: Record<string, string> = { tarefa: "tarefa", registro: "registro", ideia: "rabisco", juntar: "juntar", descartar: "descartar" };
const ORIGENS: Record<string, string> = { captura: "atalho de captura", chat: "chat", email: "e-mail", outro: "app", app: "app" };
interface Captura {
  c: string;
  texto: string;
  formato: string;
  origem: string;
  quando: number;
  triada: boolean;
  foi: string;
  sugestao: { destino: string | null; porque: string; alvo: string };
}
const capturas = () => C.arquivos.filter((a) => a.c.startsWith("entrada/") && a.c.endsWith(".md") && !a.c.endsWith("CLAUDE.md"));
function itens(triadas: boolean): Captura[] {
  const api = new Map<string, Valor>([...(C.entrada?.esperando || []), ...(C.entrada?.triadas || [])].map((i: Valor) => [i.caminho, i]));
  return capturas()
    .filter((a) => !!prop(a.c, "triada") === triadas)
    .map((a) => {
      const i = api.get(a.c);
      const sug = i?.sugestao || null;
      const destinoFm = prop(a.c, "destino_sugerido");
      const texto = String(i?.texto ?? (a.carregada ? a.txt : "") ?? "").replace(/^#[^\n]*\n+/, "").trim() || a.titulo || curto(a.c);
      const destino = DA_PONTE[String(sug?.destino || destinoFm || "")] || null;
      const origem = String(prop(a.c, "origem") || "app");
      return {
        c: a.c,
        texto,
        formato: String(prop(a.c, "formato") || "texto"),
        origem: String(prop(a.c, "dispositivo") || ORIGENS[origem] || origem),
        quando: Date.parse(String(prop(a.c, "criada") || "")) || a.quando,
        triada: triadas,
        foi: a.foi || String(prop(a.c, "destino") || ""),
        sugestao: destino
          ? { destino, porque: sug?.motivo || String(prop(a.c, "porque") || "Sugestão do Claude."), alvo: semLink(sug?.alvo || prop(a.c, "alvo_sugerido") || "") }
          : { destino: null, porque: "Ainda sem sugestão: o Claude sugere quando a caixa é triada.", alvo: "" },
      };
    })
    .sort((x, y) => y.quando - x.quando);
}
export const entradaPendente = () => itens(false);

// ------------------------------------------------------------------ a triagem (as propostas do Claude)
const GRUPO_DA_PONTE: Record<string, string> = { ligar: "liga", nota_nova: "nota", duplicada: "dup", solta: "solta" };
interface Proposta {
  id: string;
  grupo: string;
  estado: string;
  porque: string;
  a: string;
  b: string;
  titulo: string;
  txt: string;
  de: string[];
  liga: string[];
}
const lista = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map(semLink).filter(Boolean);
function daProposta(p: Valor): Proposta {
  const d = p.dados || {};
  const par = Array.isArray(d.notas) && d.notas.length >= 2 ? d.notas : [p.alvo ?? d.de ?? d.fica, d.para ?? d.sai ?? d.sugerida];
  return { id: p.id, grupo: GRUPO_DA_PONTE[p.tipo] || "", estado: p.estado === "pendente" ? "aberta" : p.estado === "aceita" ? "aceita" : "dispensada", porque: p.motivo || "", a: semLink(par[0]), b: semLink(par[1]), titulo: String(d.titulo || ""), txt: String(d.texto || ""), de: lista(d.nasceu_de), liga: lista(d.liga_com) };
}
const propostas = (aberta: boolean) => C.propostas.filter((p) => GRUPO_DA_PONTE[p.tipo] && (aberta ? p.estado === "pendente" : p.estado !== "pendente")).map(daProposta);
function jardim() {
  const ab = propostas(true);
  return { liga: ab.filter((p) => p.grupo === "liga"), nota: ab.filter((p) => p.grupo === "nota"), dup: ab.filter((p) => p.grupo === "dup"), solta: ab.filter((p) => p.grupo === "solta").slice(0, 5) };
}
const jardimPendente = () => Object.values(jardim()).reduce((s, l) => s + l.length, 0);
export const contadores = () => ({ entrada: entradaPendente().length, jardim: jardimPendente() });
const proposDe = (tipo: string) => C.propostas.filter((p) => p.tipo === tipo && p.estado === "pendente" && p.alvo && arquivo(semLink(p.alvo)));
/** O que continuar (a triagem viu que ficou pela metade nas suas notas). */
export const continuar = () => proposDe("continuar").map((p) => ({ caminho: semLink(p.alvo), motivo: String(p.motivo || ""), id: p.id })).filter((x) => deNotas(x.caminho));
/** "Para rever": as propostas `rever` da triagem e as notas cujas propriedades não batem com o tipo. */
function rever() {
  const da = proposDe("rever").map((p) => ({ caminho: semLink(p.alvo), motivo: String(p.motivo || ""), id: p.id as string, invalida: false }));
  const invalidas = C.arquivos
    .filter((a) => a.valida === false && !da.some((x) => x.caminho === a.c))
    .map((a) => ({ caminho: a.c, id: "", invalida: true, motivo: `As propriedades não batem com o tipo ${a.tipo || "nota"}: ${(a.motivos || []).join("; ") || "confira o frontmatter"}.` }));
  return [...invalidas, ...da].filter((r) => r.invalida || deNotas(r.caminho));
}
/** Acrescenta `**Ver também:** [[para]]` ao corpo (ou à linha que já existe). */
export const verTambem = (txt: string, para: string) => (/\*\*Ver também:\*\*/.test(txt || "") ? txt.replace(/(\*\*Ver também:\*\*[^\n]*)/, `$1 · [[${para}]]`) : String(txt || "").replace(/\s*$/, "\n") + `\n**Ver também:** [[${para}]]\n`);
/** Notas que têm a ver com esta (dividem tags) e que ainda não estão ligadas, nem de ida nem de volta. */
export function relacionadas(c: string, max = 3) {
  const a = arquivo(c);
  if (!a || !a.c.endsWith(".md")) return [];
  const GEN = new Set(["ideia", "captura", "entrega", "diario", "regras", "lista", a.c.split("/")[0]!]);
  const tags = tagsDe(a).filter((t) => !GEN.has(t));
  if (!tags.length) return [];
  const ja = new Set([...saidas(a), ...entradas(c).map((x) => x.c)]);
  return C.arquivos
    .filter((b) => b !== a && b.c.endsWith(".md") && !ja.has(b.c) && !/^(entregas|entrada)\//.test(b.c) && !ehDia(b.c) && !b.c.endsWith("CLAUDE.md"))
    .map((b) => ({ c: b.c, tags: tagsDe(b).filter((t) => tags.includes(t)) }))
    .filter((x) => x.tags.length)
    .sort((x, y) => y.tags.length - x.tags.length)
    .slice(0, max);
}
const rodando = (fluxo: string) => loja.execucoes.some((r) => (r.fluxo === fluxo || String(r.titulo || "").startsWith(fluxo)) && ["rodando", "fila"].includes(String(r.estado)));

const Nota = ({ c, rot }: { c: string; rot?: string }) => (
  <a className={`mem-wl ${arquivo(c) ? "" : "falta"}`} href={`#/memoria/${c}`} data-nota={c}>
    {rot || legivel(c)}
  </a>
);

export function Rever() {
  const f = useFerr();
  const lista2 = rever();
  const marcar = (c: string, como: "revi" | "adiar") => {
    const p = proposDe("rever").find((x) => semLink(x.alvo) === c);
    if (p) void K.resolverProposta(p.id, como === "revi" ? "aceitar" : "recusar");
    if (como === "revi")
      void K.mudarNota(
        c,
        (a) => {
          const r = a.props.find((x) => x.k === "revista");
          if (r) {
            r.v = loja.hoje();
            r.t = "data";
          } else a.props.push({ k: "revista", t: "data", v: loja.hoje() });
        },
        { erro: "A revisão não foi marcada" },
      );
    f.avisar(como === "revi" ? "Marcada como revista hoje." : "Volta a aparecer outro dia.");
  };
  return (
    <section className="mem-rever" data-tour="mem.rever">
      <div className="mem-secao-cab">
        <Ic n="refresh" />
        <h2>Para rever hoje</h2>
        <span className="contador">{lista2.length}</span>
        <span className="suave p">
          o que a <a href="#/memoria/triagem">triagem</a> escolheu, entre todas as suas notas, para ver hoje
        </span>
      </div>
      {lista2.length ? (
        <div className="mem-base">
          {lista2.map((r) => (
            <div className="mem-rever-i" data-tour="mem.rever-item" key={r.caminho}>
              <div className="mem-rever-t">
                <Nota c={r.caminho} />
                <p>{r.motivo}</p>
              </div>
              <div className="mem-rever-a">
                <a className="btn p" href={`#/memoria/${r.caminho}`}>
                  Abrir
                </a>
                {r.invalida ? (
                  <span className="rotulo atencao" title="Corrija as propriedades no modo Edição: a nota sai daqui sozinha">
                    <Ic n="info" />
                    propriedades
                  </span>
                ) : (
                  <>
                    <button className="btn p" data-revi={r.caminho} title="Marcar como revista hoje" onClick={() => marcar(r.caminho, "revi")}>
                      <Ic n="check" />
                      Revi
                    </button>
                    <button className="btn p nu" data-adiar={r.caminho} title="Mostrar outro dia" onClick={() => marcar(r.caminho, "adiar")}>
                      Outro dia
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mem-dica mem-rever-vazio">
          <Ic n="okc" className="st sucesso" />
          Você reviu tudo o que voltou hoje.
        </p>
      )}
    </section>
  );
}

export function Entrada() {
  const f = useFerr();
  const [txt, setTxt] = useState("");
  const pend = itens(false);
  const tri = itens(true);
  const ver = E.entradaVer;
  const lista2 = ver === "pend" ? pend : tri;
  const triando = rodando("/triar-entrada");
  const aplicar = (c: string, destino?: string, alvoEscolhido?: string) => {
    const it = pend.find((x) => x.c === c);
    const d = destino || it?.sugestao.destino;
    if (!d) return;
    const alvo = semLink(alvoEscolhido || (d === it?.sugestao.destino ? it?.sugestao.alvo : "") || "");
    if ((d === "registro" || d === "juntar") && !alvo) return f.avisar(d === "registro" ? "Diga em qual registro guardar: use Mudar destino." : "Escolha a nota: use Mudar destino → Juntar a uma nota…", { erro: true });
    const FOI: Record<string, string> = { tarefa: "tarefa na Agenda", registro: `registro em ${alvo}`, ideia: "rabisco em ideias/", juntar: `juntada a ${curto(alvo)}`, descartar: "descartada" };
    void K.triarCaptura(c, PARA_PONTE[d]!, alvo, FOI[d]!).then((r) => {
      if (!r) return;
      if (d === "tarefa")
        f.avisar(
          <>
            Virou tarefa na <a href="#/agenda/tarefas">Agenda</a>: <b>{it?.texto || curto(c)}</b>
          </>,
        );
      else if (d === "registro" || d === "juntar")
        f.avisar(
          <>
            {d === "registro" ? "Registrado em" : "Juntada à nota"} <a href={`#/memoria/${alvo}`}>{curto(alvo)}</a>
          </>,
        );
      else if (d === "ideia")
        f.avisar(
          <>
            Virou rabisco em <a href="#/memoria/ideias">ideias</a>, para lapidar
          </>,
        );
      else f.avisar("Descartada. Continua no histórico, se você precisar.");
    });
  };
  const mudarDestino = (ancora: Element, c: string) =>
    f.menu(
      ancora,
      <>
        <h4>Para onde vai</h4>
        <button data-d="tarefa" onClick={() => aplicar(c, "tarefa")}>
          <Ic n="calcheck" />
          Virar tarefa na Agenda
        </button>
        <button data-d="registro" onClick={() => janelaEscolherNota(f, "Em qual registro guardar?", (alvo) => aplicar(c, "registro", alvo), (x) => !ehLivre(x))}>
          <Ic n="list" />
          Virar registro…
        </button>
        <button data-d="ideia" onClick={() => aplicar(c, "ideia")}>
          <Ic n="sprout" />
          Virar rabisco em ideias
        </button>
        <button data-d="juntar" onClick={() => janelaEscolherNota(f, "Juntar a qual nota?", (alvo) => aplicar(c, "juntar", alvo), (x) => !/^(entregas|entrada|diario)\//.test(x))}>
          <Ic n="link" />
          Juntar a uma nota…
        </button>
        <hr />
        <button data-d="descartar" onClick={() => aplicar(c, "descartar")}>
          <Ic n="trash" />
          Descartar
        </button>
      </>,
    );
  const pedir = async (pedido: string, msg: string, levar: boolean) => {
    const r = await loja.criar(pedido, { modelo: "haiku", origem: "voce", tela: "Memória › Caixa de entrada" });
    if (!r) return;
    f.avisar(msg);
    if (levar) ir("entregas/" + r.id);
  };
  return (
    <article className="mem-folha larga">
      <header className="mem-pasta-cab">
        <Ic n="inbox" />
        <div>
          <h1 className="mem-titulo">Caixa de entrada</h1>
          <p className="suave">Jogue aqui qualquer coisa, sem pensar onde vai. O Claude sugere o destino de cada uma; quem decide é você.</p>
        </div>
      </header>
      <form
        className="mem-captura"
        id="mem-cap-form"
        data-tour="mem.captura"
        onSubmit={(e) => {
          e.preventDefault();
          const t = txt.trim();
          if (!t) return;
          setTxt("");
          E.entradaVer = "pend";
          K.criarCaptura(t, "outro").then(
            () => f.avisar("Capturado. O Claude sugere o destino quando a caixa for triada."),
            (err) => f.avisar(`A captura não foi guardada: ${err.message}`, { erro: true }),
          );
        }}
      >
        <Ic n="plus" />
        <input id="mem-cap-in" placeholder="Escreva qualquer coisa: uma frase, um link, um lembrete…" autoComplete="off" aria-label="Capturar" value={txt} onChange={(e) => setTxt(e.target.value)} />
        <button className="btn pri">Capturar</button>
      </form>
      <p className="mem-dica mem-captura-dica">Também chega pelo celular (texto, áudio e foto), pelo navegador (links) e pelo atalho de captura do LifeOS (tecla c). Áudio vem transcrito e foto vem descrita.</p>
      <div className="mem-base" data-tour="mem.entrada">
        <div className="mem-base-barra">
          <div className="seg" id="mem-ent-ver" data-tour="mem.ent-ver">
            <button className={ver === "pend" ? "on" : undefined} data-v="pend" onClick={() => ((E.entradaVer = "pend"), f.redesenhar())}>
              Esperando destino<sup className={`pot ${pend.length ? "marca" : "zero"}`}>{pend.length}</sup>
            </button>
            <button className={ver === "triadas" ? "on" : undefined} data-v="triadas" onClick={() => ((E.entradaVer = "triadas"), f.redesenhar())}>
              Triadas<sup className={`pot ${tri.length ? "" : "zero"}`}>{tri.length}</sup>
            </button>
          </div>
          {ver === "pend" && pend.length ? (
            <span className="direita mem-triar" data-tour="mem.triar-tudo">
              {pend.some((i) => !i.sugestao.destino) ? (
                <button className="btn p" id="mem-triar-agora" disabled={triando} title="O Claude lê a caixa e sugere um destino para cada captura; nada muda sem você aceitar" onClick={() => void pedir("/triar-entrada", "O Claude está lendo a caixa. As sugestões aparecem aqui; nada muda sem você aceitar.", false)}>
                  <Ic n={triando ? "giro" : "sparkle"} className={triando ? "gira" : undefined} />
                  {triando ? "Lendo a caixa…" : "Sugerir destinos"}
                </button>
              ) : null}
              <button className="btn p" id="mem-triar-tudo" onClick={() => void pedir("/triar-entrada Triar tudo com as sugestões", "O Claude está triando a caixa. Aviso quando estiver pronto.", true)}>
                <Ic n="sparkle" />
                Triar tudo com as sugestões
              </button>
            </span>
          ) : null}
        </div>
        {lista2.length ? (
          lista2.map((i) => {
            const s = i.sugestao;
            const d = DESTINOS[s.destino || "ideia"]!;
            const sem = !s.destino;
            return (
              <div className={`mem-cap ${i.triada ? "feita" : ""}`} data-cap={i.c} data-tour="mem.cap" key={i.c}>
                <Ic n={IC_FORMATO[i.formato.split(" ")[0]!] || "pencil"} className="mem-cap-ic" />
                <div className="mem-cap-corpo">
                  <a className="mem-cap-txt" href={`#/memoria/${i.c}`} data-nota={i.c}>
                    {i.texto}
                  </a>
                  <div className="meta">
                    <span>{i.formato}</span>
                    <span>pelo {i.origem}</span>
                    <span>{ha(i.quando)}</span>
                  </div>
                  {i.triada ? (
                    <div className="mem-cap-sug feita">
                      <Ic n="okc" className="st sucesso" />
                      <span>
                        <b>{i.foi}</b>
                      </span>
                    </div>
                  ) : sem ? (
                    <div className="mem-cap-sug sem">
                      <Ic n="sparkle" />
                      <span>{s.porque}</span>
                    </div>
                  ) : (
                    <div className="mem-cap-sug">
                      <Ic n="sparkle" />
                      <span>
                        <b>{d[0]}</b>
                        {s.alvo && arquivo(s.alvo) ? (
                          <>
                            {" "}
                            em <Nota c={s.alvo} />
                          </>
                        ) : null}{" "}
                        · {s.porque}
                      </span>
                    </div>
                  )}
                </div>
                {i.triada ? null : (
                  <div className="mem-cap-acoes">
                    {sem ? null : (
                      <button className="btn p ok" data-aceita={i.c} onClick={() => aplicar(i.c)}>
                        <Ic n="check" />
                        Aceitar
                      </button>
                    )}
                    <button className="btn p" data-muda={i.c} onClick={(e) => mudarDestino(e.currentTarget, i.c)}>
                      Mudar destino
                    </button>
                    <button className="btn-ic nu" data-descarta={i.c} title="Descartar" onClick={() => aplicar(i.c, "descartar")}>
                      <Ic n="trash" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="vazio">
            <Ic n={ver === "pend" ? "okc" : "inbox"} />
            <h3>{ver === "pend" ? "Caixa vazia" : "Nada triado ainda"}</h3>
            <p>{ver === "pend" ? "Tudo o que você capturou já tem destino." : "O que você aceitar ou descartar aparece aqui."}</p>
          </div>
        )}
      </div>
    </article>
  );
}

export function Triagem() {
  const f = useFerr();
  const j = jardim();
  const n = jardimPendente();
  const feitas = propostas(false).filter((p) => p.grupo !== "solta");
  const roda = rodando("/triagem");
  const trecho = (c: string) => {
    const a = arquivo(c);
    if (a && !a.carregada) K.garantir([c]);
    return a
      ? conteudo(a)
          .replace(/^#.*\n+/, "")
          .split("\n")
          .filter((l) => l.trim() && !/^\*\*(O que sustenta|Liga com|Ver também)/.test(l))
          .slice(0, 2)
          .join(" ")
          .replace(/\*\*|`|\[\[[^\]]*\]\]/g, "")
          .slice(0, 220)
      : "";
  };
  const aceitar = (p: Proposta, alvo?: string, dados?: Valor) => {
    const d = dados || (p.grupo === "nota" ? { titulo: p.titulo, texto: p.txt } : alvo ? { notas: [p.a, semLink(alvo)] } : undefined);
    void K.resolverProposta(p.id, "aceitar", d).then((r) => {
      if (!r) return;
      const b = semLink(alvo || p.b);
      f.avisar(
        p.grupo === "liga" ? (
          <>
            Ligação escrita em <a href={`#/memoria/${p.a}`}>{curto(p.a)}</a>.
          </>
        ) : p.grupo === "solta" ? (
          <>
            Ligada: <b>{curto(p.a)}</b> agora aponta para <b>{curto(b)}</b>.
          </>
        ) : p.grupo === "nota" ? (
          <>
            Nota permanente criada: <b>{d?.titulo || p.titulo}</b>
          </>
        ) : (
          <>
            Juntadas em <a href={`#/memoria/${p.a}`}>{curto(p.a)}</a>. A outra nota foi para a lixeira.
          </>
        ),
      );
    });
  };
  const dispensar = (p: Proposta) => {
    void K.resolverProposta(p.id, "recusar");
    f.avisar("Dispensada. Nada mudou nas notas.");
  };
  const acoes = (p: Proposta, sim: string, nao = "Dispensar", extra: React.ReactNode = null) => (
    <div className="mem-jd-a">
      <button className="btn p ok" data-jd-ok={p.id} onClick={() => aceitar(p)}>
        <Ic n="check" />
        {sim}
      </button>
      {extra}
      <button className="btn p nu" data-jd-nao={p.id} onClick={() => dispensar(p)}>
        {nao}
      </button>
    </div>
  );
  const grupo = (k: string, icone: string, nome: string, dica: string, itens2: React.ReactNode[]) => (
    <section className="mem-jd" data-tour={`mem.jardim-${k}`}>
      <div className="mem-secao-cab">
        <Ic n={icone} />
        <h2>{nome}</h2>
        <span className="contador">{itens2.length}</span>
        <span className="suave p">{dica}</span>
      </div>
      {itens2.length ? (
        <div className="mem-base">{itens2}</div>
      ) : (
        <p className="mem-dica mem-rever-vazio">
          <Ic n="okc" className="st sucesso" />
          Nada esperando aqui.
        </p>
      )}
    </section>
  );
  const ajustar = (p: Proposta) =>
    f.janela((fechar) => <AjustarNota p={p} fechar={fechar} aoCriar={(titulo, texto) => aceitar(p, undefined, { titulo, texto })} />);
  return (
    <article className="mem-folha larga">
      <header className="mem-pasta-cab">
        <Ic n="sprout" />
        <div>
          <h1 className="mem-titulo">Triagem</h1>
          <p className="suave">O Claude relê todas as pastas de Notas e propõe: ligar, lapidar, juntar. Também escolhe o que voltar a ver hoje e o que continuar. Nenhuma nota muda sem você aceitar, e Registros ficam de fora.</p>
        </div>
        <button
          className="btn"
          id="mem-jd-rodar"
          data-tour="mem.jardim-rodar"
          disabled={roda}
          onClick={async () => {
            if (await loja.criar("/triagem", { modelo: "sonnet", origem: "voce", tela: "Memória › Triagem" })) f.avisar("O Claude está relendo o cofre. As propostas novas aparecem aqui.");
          }}
        >
          <Ic n={roda ? "giro" : "sparkle"} className={roda ? "gira" : undefined} />
          {roda ? "Relendo o cofre…" : "Rodar a triagem agora"}
        </button>
      </header>
      <div className="mem-jd-resumo" data-tour="mem.jardim">
        {(
          [
            ["liga", "link", "Ligações", j.liga.length],
            ["nota", "file", "Notas novas", j.nota.length],
            ["dup", "copy", "Duplicatas", j.dup.length],
            ["solta", "pontoc", "Soltas", j.solta.length],
          ] as const
        ).map(([k, icone, nm, q]) => (
          <button key={k} data-jd-ir={k} onClick={() => document.querySelector(`[data-tour="mem.jardim-${k}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
            <Ic n={icone} />
            <b>{q}</b>
            <span>{nm}</span>
          </button>
        ))}
        <span className="mem-jd-total">
          {n ? `${pl(n, "proposta espera", "propostas esperam")} você` : "triagem em dia"}
          {feitas.length ? ` · ${pl(feitas.length, "resolvida", "resolvidas")}` : ""}
        </span>
      </div>
      {grupo(
        "liga",
        "link",
        "Ligações sugeridas",
        "duas notas que falam da mesma coisa e não se citam",
        j.liga.map((p) => (
          <div className="mem-jd-i" key={p.id}>
            <div className="mem-jd-par">
              <Nota c={p.a} />
              <Ic n="shuffle" className="mem-jd-seta" />
              <Nota c={p.b} />
            </div>
            <p className="mem-jd-porque">
              <Ic n="sparkle" />
              {p.porque}
            </p>
            {acoes(p, "Aceitar")}
          </div>
        )),
      )}
      {grupo(
        "nota",
        "file",
        "Notas permanentes propostas",
        "escritas pelo Claude a partir dos seus rabiscos",
        j.nota.map((p) => (
          <div className="mem-jd-i" key={p.id}>
            <div className="mem-jd-nota">
              <b>{p.titulo}</b>
              <p>{p.txt}</p>
              <div className="meta">
                <span>
                  a partir de{" "}
                  {p.de.map((c, i) => (
                    <span key={c}>
                      {i ? ", " : ""}
                      <Nota c={c} />
                    </span>
                  ))}
                </span>
                {p.liga.length ? (
                  <span>
                    liga com{" "}
                    {p.liga.map((c, i) => (
                      <span key={c}>
                        {i ? ", " : ""}
                        <Nota c={c} />
                      </span>
                    ))}
                  </span>
                ) : null}
              </div>
            </div>
            <p className="mem-jd-porque">
              <Ic n="sparkle" />
              {p.porque}
            </p>
            {acoes(
              p,
              "Criar a nota",
              "Descartar",
              <button className="btn p" data-jd-ajusta={p.id} onClick={() => ajustar(p)}>
                <Ic n="pencil" />
                Ajustar
              </button>,
            )}
          </div>
        )),
      )}
      {grupo(
        "dup",
        "copy",
        "Duplicatas para juntar",
        "duas notas que dizem o mesmo",
        j.dup.map((p) => (
          <div className="mem-jd-i" key={p.id}>
            <div className="mem-jd-lado">
              <div>
                <small>fica</small>
                <Nota c={p.a} />
                <p>{trecho(p.a)}</p>
              </div>
              <div>
                <small>entra na outra e sai</small>
                <Nota c={p.b} />
                <p>{trecho(p.b)}</p>
              </div>
            </div>
            <p className="mem-jd-porque">
              <Ic n="sparkle" />
              {p.porque}
            </p>
            {acoes(p, "Juntar", "Manter as duas")}
          </div>
        )),
      )}
      {grupo(
        "solta",
        "pontoc",
        "Notas soltas",
        "sem nenhuma ligação, nem de ida nem de volta",
        j.solta.map((p) => (
          <div className="mem-jd-i" key={p.id}>
            <div className="mem-jd-par">
              <Nota c={p.a} />
              {p.b ? (
                <>
                  <Ic n="seta" className="mem-jd-seta" />
                  <Nota c={p.b} />
                </>
              ) : null}
            </div>
            <p className="mem-jd-porque">
              <Ic n="sparkle" />
              {p.porque}
            </p>
            <div className="mem-jd-a">
              {p.b ? (
                <button className="btn p ok" data-jd-ok={p.id} onClick={() => aceitar(p)}>
                  <Ic n="link" />
                  Ligar
                </button>
              ) : null}
              <button className="btn p" data-jd-outra={p.id} onClick={() => janelaEscolherNota(f, "Ligar a qual nota?", (c) => aceitar(p, c))}>
                Ligar a outra…
              </button>
              <button className="btn p nu" data-jd-nao={p.id} onClick={() => dispensar(p)}>
                Deixar solta
              </button>
            </div>
          </div>
        )),
      )}
    </article>
  );
}
function AjustarNota({ p, fechar, aoCriar }: { p: Proposta; fechar: () => void; aoCriar: (titulo: string, texto: string) => void }) {
  const [t, setT] = useState(p.titulo);
  const [x, setX] = useState(p.txt);
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="pencil" />
          Ajustar antes de criar
        </>
      }
      fechar={fechar}
      rodape={
        <>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button
            className="btn pri"
            id="mem-aj-ok"
            onClick={() => {
              if (!t.trim() || !x.trim()) return;
              fechar();
              aoCriar(t.trim(), x.trim());
            }}
          >
            Criar a nota
          </button>
        </>
      }
    >
      <label className="p suave" htmlFor="mem-aj-t">
        Título (uma afirmação)
      </label>
      <input className="entrada" id="mem-aj-t" value={t} onChange={(e) => setT(e.target.value)} />
      <label className="p suave" style={{ display: "block", marginTop: 12 }} htmlFor="mem-aj-x">
        A ideia, com as suas palavras
      </label>
      <textarea className="entrada" id="mem-aj-x" rows={5} value={x} onChange={(e) => setX(e.target.value)} />
    </JanelaDaMemoria>
  );
}

// ------------------------------------------------------------------ perguntar à memória
const EXEMPLOS = ["O que eu já concluí sobre dormir cedo?", "O que sei sobre a viagem a Lisboa?", "O que a Ana gosta?", "Por que minhas quintas rendem menos?", "O que eu aprendi sobre fazer propostas?"];
const PERG_DE = new Map<string, string>(); // id da execução → a pergunta inteira (o título da execução é cortado)
const tituloPergunta = (r: Valor) => String(r.titulo || "").replace(/^\/perguntar-memoria\s*/, "").trim();
const perguntaDe = (r: Valor) => PERG_DE.get(String(r.id)) || r.pergunta || tituloPergunta(r);
const salvaDe = (q: string) => C.arquivos.find((a) => a.c.startsWith("ideias/") && a.props.find((p) => p.k === "pergunta")?.v === q)?.c || null;
function perguntas() {
  const vistas = new Set<string>();
  return loja.execucoes
    .filter((r) => r.fluxo === "/perguntar-memoria" || /^\/perguntar-memoria\b/.test(String(r.titulo || "")))
    .sort((a, b) => Number(b.inicio || 0) - Number(a.inicio || 0))
    .map((r) => ({ q: String(perguntaDe(r)), quando: Number(r.inicio) || Date.now(), id: String(r.id), salva: salvaDe(String(perguntaDe(r))) }))
    .filter((p) => p.q && !vistas.has(p.q) && (vistas.add(p.q), true));
}
const RESPOSTAS = new Map<string, { md: string; resumo: string } | null>();
function useResposta(id: string | undefined, pronta: boolean) {
  const [, setV] = useState(0);
  useEffect(() => {
    if (!id || !pronta || RESPOSTAS.has(id)) return;
    RESPOSTAS.set(id, null);
    ponte
      .get(`/api/entregas?execucao=${encodeURIComponent(id)}&limite=1`)
      .then((l) => {
        const e = Array.isArray(l) ? l[0] : null;
        RESPOSTAS.set(id, e ? { md: String(e.md || ""), resumo: String(e.resumo || "") } : { md: "", resumo: "" });
        setV((v) => v + 1);
      })
      .catch(() => RESPOSTAS.delete(id));
  }, [id, pronta]);
  return id ? RESPOSTAS.get(id) : undefined;
}
async function perguntar(q: string) {
  const t = q.trim();
  E.perg.q = t;
  E.perg.rascunho = "";
  const r = await loja.criar("/perguntar-memoria " + t, { modelo: "sonnet", origem: "voce", tela: "Memória › Perguntar à memória" });
  if (r) {
    PERG_DE.set(String(r.id), t);
    (r as Valor).pergunta = t;
  }
  return r;
}
export function Perguntar() {
  const f = useFerr();
  const [q, setQ] = useState(E.perg.rascunho);
  const ps = perguntas();
  if (E.perg.q === null && ps[0]) E.perg.q = ps[0].q;
  const p = E.perg.q ? ps.find((x) => x.q === E.perg.q) || { q: E.perg.q, quando: Date.now(), id: undefined as string | undefined, salva: null } : null;
  const run: Valor = p?.id ? loja.exec(p.id) : null;
  const fim = !!run && ["feito", "erro", "cancelado", "interrompida"].includes(String(run.estado));
  const resp = useResposta(p?.id, !!run && run.estado === "feito");
  const esperando = !!p && (!run ? !!p.id || !ps.some((x) => x.q === p.q) : !fim || (run.estado === "feito" && !resp));
  const nNotas = C.arquivos.filter((a) => a.c.endsWith(".md")).length;
  const citadas = resp ? [...new Set([...resp.md.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1]!.trim()))].map((c) => (arquivo(c) ? c : c + ".md")).filter((c) => arquivo(c)) : [];
  const fazer = (t: string) => {
    if (!t.trim()) return;
    setQ("");
    void perguntar(t).then(() => f.redesenhar());
    f.redesenhar();
  };
  const salvar = () => {
    if (!p) return;
    if (p.salva && arquivo(p.salva)) return irMem(p.salva);
    const hoje = loja.hoje();
    const base = `ideias/${p.q.replace(/[/\\[\]|#^:?*"<>%]/g, " ").replace(/\s+/g, " ").trim().slice(0, 64) || "resposta"}`;
    const pedido = (c: string) => K.criarNota({ caminho: c, fm: { tipo: "resposta", titulo: p.q, pergunta: p.q, estagio: "rabisco", tags: ["ideia", "resposta"], notas_usadas: citadas.length, criada: hoje, atualizada: hoje }, corpo: `# ${p.q}\n\n${resp?.md || ""}\n` });
    pedido(base + ".md")
      .catch((e) => (e?.status === 409 ? pedido(`${base} ${Date.now() % 1000}.md`) : Promise.reject(e)))
      .then(
        (a) => {
          f.avisar(
            <>
              Guardada em <a href={`#/memoria/${a.c}`}>ideias</a> como rabisco, com as ligações.
            </>,
          );
          irMem(a.c);
        },
        (e) => f.avisar(`A resposta não foi salva: ${e.message}`, { erro: true }),
      );
  };
  return (
    <article className="mem-folha larga">
      <header className="mem-pasta-cab">
        <Ic n="sparkle" />
        <div>
          <h1 className="mem-titulo">Perguntar à memória</h1>
          <p className="suave">A resposta é montada das suas notas, e cada afirmação aponta para a nota de onde saiu. Nada é inventado e nada é alterado.</p>
        </div>
      </header>
      <form className="mem-captura" id="mem-perg-form" data-tour="mem.pergunta" onSubmit={(e) => (e.preventDefault(), fazer(q))}>
        <Ic n="search" />
        <input id="mem-perg-in" placeholder="O que eu já concluí sobre…" autoComplete="off" aria-label="Pergunta" value={q} onChange={(e) => ((E.perg.rascunho = e.target.value), setQ(e.target.value))} />
        <button className="btn pri">Perguntar</button>
      </form>
      <div className="mem-exemplos" data-tour="mem.exemplos">
        {EXEMPLOS.map((x) => (
          <button key={x} className="rotulo" data-perg={x} onClick={() => fazer(x)}>
            {x}
          </button>
        ))}
      </div>
      {!p ? (
        <div className="mem-perg-vazio" data-tour="mem.perg-vazio">
          <Ic n="book" />
          <p>Escolha uma pergunta acima ou escreva a sua. O Claude lê as {nNotas} notas do cofre e responde só com o que está nelas.</p>
        </div>
      ) : (
        <section className="mem-resposta" data-tour="mem.resposta">
          <h2 className="mem-resposta-q">{p.q}</h2>
          {esperando ? (
            <div className="mem-base mem-lendo" data-tour="mem.lendo">
              <div className="mem-base-barra">
                <Ic n="giro" className="st atencao gira" />
                <b>{run?.estado === "fila" ? "Na fila: o Claude está terminando outra coisa" : `Lendo ${nNotas} notas…`}</b>
              </div>
              {(Array.isArray(run?.etapas) ? run.etapas : []).map((e: Valor, i: number) => (
                <div className="item compacto" key={i}>
                  <St e={String(e.estado)} />
                  <div className="corpo">
                    <span className="tit">{e.nome}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mem-resposta-g">
              <div className="mem-base">
                <div
                  className="mem-md mem-resposta-md"
                  dangerouslySetInnerHTML={{
                    __html: md(
                      resp?.md ||
                        (run && run.estado !== "feito" ? `## Resposta curta\nO Claude não chegou a responder (${run.estado === "cancelado" ? "a pergunta foi cancelada" : "deu erro"}). Pergunte de novo.` : "## Resposta curta\nEsta pergunta não tem resposta guardada. Pergunte de novo."),
                    ),
                  }}
                />
                <div className="mem-resposta-pe" data-tour="mem.resposta-pe">
                  <button className={`btn p ${p.salva && arquivo(p.salva) ? "" : "pri"}`} id="mem-perg-salvar" onClick={salvar} disabled={!resp?.md && !(p.salva && arquivo(p.salva))}>
                    <Ic n={p.salva && arquivo(p.salva) ? "okc" : "file"} />
                    {p.salva && arquivo(p.salva) ? "Abrir a nota salva" : "Salvar como nota"}
                  </button>
                  {run?.entrega ? (
                    <a className="btn p" href={`#/entregas/${run.id}`}>
                      <Ic n="box" />
                      Ver como entrega
                    </a>
                  ) : null}
                  <span className="suave p direita">
                    {resp?.resumo || `Montada de ${citadas.length} notas suas`} · {ha(p.quando)}
                  </span>
                </div>
              </div>
              <aside className="mem-usadas" data-tour="mem.usadas">
                <h3>
                  <Ic n="link" />
                  Notas usadas<span className="contador">{citadas.length}</span>
                </h3>
                {citadas.length ? (
                  citadas.map((c) => (
                    <a key={c} href={`#/memoria/${c}`} data-nota={c}>
                      <Ic n={icArq(c)} />
                      <span>{curto(c)}</span>
                      <small>{c.split("/")[0]}</small>
                    </a>
                  ))
                ) : (
                  <p className="mem-dica">Nenhuma nota falou disso.</p>
                )}
              </aside>
            </div>
          )}
        </section>
      )}
    </article>
  );
}

// ------------------------------------------------------------------ a nota do dia: navegação e calendário
const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const somaDia = (d: string, n: number) => {
  const [a, m, dd] = d.split("-").map(Number);
  const x = new Date(a!, m! - 1, dd! + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const diaCurto = (d: string) => {
  const [a, m, dd] = d.split("-").map(Number);
  return `${SEM[new Date(a!, m! - 1, dd!).getDay()]} ${dd}`;
};
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA_LONGA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const porExtenso = (d: string) => {
  const [a, m, dd] = d.split("-").map(Number);
  return `${SEMANA_LONGA[new Date(a!, m! - 1, dd!).getDay()]}, ${dd} de ${MESES_LONGOS[m! - 1]}`;
};
const diasComNota = () => new Set(C.arquivos.filter((a) => RE_DIA.test(a.c)).map((a) => curto(a.c)));
export function NavDia({ c }: { c: string }) {
  const d = curto(c);
  const hoje = loja.hoje();
  const tem = diasComNota();
  const ant = somaDia(d, -1);
  const prox = somaDia(d, 1);
  const b = (x: string, rot: string, lado: number) =>
    tem.has(x) ? (
      <a className="btn p" href={`#/memoria/diario/${x}.md`}>
        {lado < 0 ? <Ic n="arrowleft" /> : null}
        {rot}
        {lado > 0 ? <Ic n="seta" /> : null}
      </a>
    ) : (
      <span className="btn p" aria-disabled="true">
        {lado < 0 ? <Ic n="arrowleft" /> : null}
        {rot}
        {lado > 0 ? <Ic n="seta" /> : null}
      </span>
    );
  return (
    <>
      <nav className="mem-dia-nav" data-tour="mem.dia-nav">
        {b(ant, diaCurto(ant), -1)}
        {d === hoje ? (
          <span className="rotulo marca">hoje</span>
        ) : (
          <a className="btn p" href={`#/memoria/diario/${hoje}.md`}>
            <Ic n="calgrid" />
            Hoje
          </a>
        )}
        {b(prox, diaCurto(prox), 1)}
        <a className="btn p direita" href={`#/${d === hoje ? "diario" : "diario/" + d}`} title="A mesma nota, na tela de escrever e reler">
          <Ic n="notebook" />
          Abrir no Diário
        </a>
      </nav>
      <p className="mem-dia-dica" data-tour="mem.dia-dica">
        <Ic n="sparkle" />
        Esta é a nota do dia e a entrada do diário, numa só: a reflexão é sua, "O dia" o Claude mantém, e as anotações são o seu espaço livre.
      </p>
    </>
  );
}
/** O calendário do mês da nota do dia (os dias com nota levam a ela). HTML montado com valores do código. */
export function calendarioHtml(c: string) {
  const d = curto(c);
  const hoje = loja.hoje();
  const [ano, mes] = d.split("-").map(Number) as [number, number];
  const tem = diasComNota();
  const ini = new Date(ano, mes - 1, 1).getDay();
  const ult = new Date(ano, mes, 0).getDate();
  const cel: string[] = [];
  for (let k = 0; k < (ini + 6) % 7; k++) cel.push("<i></i>");
  for (let k = 1; k <= ult; k++) {
    const x = `${ano}-${String(mes).padStart(2, "0")}-${String(k).padStart(2, "0")}`;
    cel.push(tem.has(x) ? `<a href="#/memoria/diario/${x}.md" class="${x === d ? "on" : ""} ${x === hoje ? "hoje" : ""}" title="${atr(porExtenso(x))}">${k}</a>` : `<span class="${x === hoje ? "hoje" : ""}">${k}</span>`);
  }
  return `<div class="mem-cal"><div class="mem-cal-mes">${MESES_LONGOS[mes - 1]} de ${ano}</div><div class="mem-cal-g">${["s", "t", "q", "q", "s", "s", "d"].map((x) => `<b>${x}</b>`).join("")}${cel.join("")}</div><p class="mem-dica">${ic("calgrid")} Os dias em destaque têm nota.</p></div>`;
}

// ------------------------------------------------------------------ os painéis da direita e a barra de status destas telas
export function DirDaVista({ vista }: { vista: string }) {
  if (vista === "entrada") {
    const pend = entradaPendente();
    const por: Record<string, number> = {};
    pend.forEach((i) => {
      const k = i.sugestao.destino || "";
      por[k] = (por[k] || 0) + 1;
    });
    return (
      <>
        <div className="mem-dir-cab">
          <Ic n="inbox" />
          <span>Caixa de entrada</span>
        </div>
        <Secao k="ent-destinos" ic="shuffle" nome="Para onde o Claude sugere" n={pend.length}>
          <div className="mem-lista-p">
            {Object.entries(DESTINOS).map(([k, [nome, icone, dica]]) => (
              <span key={k} className="mem-linha" title={dica}>
                <Ic n={icone} />
                <span>{nome}</span>
                <small>{por[k] || 0}</small>
              </span>
            ))}
          </div>
        </Secao>
        <Secao k="ent-como" ic="info" nome="Como funciona">
          <p className="suave">
            Capturar é rápido de propósito: você não escolhe pasta nem formato. Depois, cada captura vira <b>tarefa</b>, <b>registro</b>, <b>rabisco</b> ou entra numa nota que já existe.
          </p>
          <p className="suave">
            A captura fica guardada na pasta <code>entrada/</code>, com <code>estagio: rabisco</code>, mesmo depois de triada.
          </p>
        </Secao>
      </>
    );
  }
  if (vista === "triagem") {
    const f2 = propostas(false).filter((p) => p.grupo !== "solta");
    return (
      <>
        <div className="mem-dir-cab">
          <Ic n="sprout" />
          <span>Triagem</span>
        </div>
        <Secao k="jd-como" ic="info" nome="Como funciona">
          <p className="suave">
            Toda semana o Claude relê os rabiscos e as notas e escreve <b>propostas</b>. Ele não mexe em nada: você aceita, ajusta ou descarta, uma por uma.
          </p>
          <div className="mem-lista-p">
            <a href="#/rotinas">
              <Ic n="clock" />
              <span>domingo, 18:00</span>
              <small>rotina</small>
            </a>
            <a href="#/skills/triagem">
              <Ic n="zap" />
              <span>/triagem</span>
              <small>skill</small>
            </a>
            <a href="#/memoria/ideias/CLAUDE.md">
              <Ic n="book" />
              <span>regras do Zettelkasten</span>
            </a>
          </div>
        </Secao>
        <Secao k="jd-feitas" ic="okc" nome="Já resolvidas" n={f2.length}>
          {f2.length ? (
            <div className="mem-hist">
              {f2.map((p) => (
                <a key={p.id} href={`#/memoria/${p.grupo === "nota" ? "ideias" : p.a}`}>
                  <span>{p.grupo === "nota" ? p.titulo : `${curto(p.a)} ↔ ${curto(p.b)}`}</span>
                  <small>{p.estado === "aceita" ? "aceita" : "dispensada"}</small>
                </a>
              ))}
            </div>
          ) : (
            <p className="mem-dica">O que você aceitar ou dispensar aparece aqui.</p>
          )}
        </Secao>
      </>
    );
  }
  const ps = perguntas();
  return (
    <>
      <div className="mem-dir-cab">
        <Ic n="sparkle" />
        <span>Perguntar à memória</span>
      </div>
      <Secao k="pg-hist" ic="clock" nome="Perguntas anteriores" n={ps.length}>
        <div className="mem-hist">
          {ps.map((p) => (
            <PerguntaAnterior key={p.q} p={p} />
          ))}
        </div>
      </Secao>
      <Secao k="pg-como" ic="info" nome="Como funciona">
        <p className="suave">O Claude procura nas notas, lê as que servem e escreve a resposta citando cada uma. Se as notas não falam do assunto, ele diz isso em vez de completar por conta própria.</p>
        <p className="suave">
          Uma boa resposta pode virar nota: ela entra em <a href="#/memoria/ideias">ideias/</a> como rabisco, já com as ligações.
        </p>
      </Secao>
    </>
  );
}
function PerguntaAnterior({ p }: { p: { q: string; quando: number; salva: string | null } }) {
  const f = useFerr();
  return (
    <button data-perg-ver={p.q} className={p.q === E.perg.q ? "on" : undefined} onClick={() => ((E.perg.q = p.q), f.redesenhar())}>
      <span>{p.q}</span>
      <small>
        {ha(p.quando)}
        {p.salva && arquivo(p.salva) ? " · virou nota" : ""}
      </small>
    </button>
  );
}
export function StatusDaVista({ vista }: { vista: string }) {
  if (vista === "entrada")
    return (
      <>
        <span>{pl(itens(false).length, "captura esperando", "capturas esperando")}</span>
        <span>{pl(itens(true).length, "triada", "triadas")}</span>
        <span className="direita mem-status-quem">~/lifeos/entrada</span>
      </>
    );
  if (vista === "triagem")
    return (
      <>
        <span>{pl(jardimPendente(), "proposta", "propostas")}</span>
        <span>{pl(propostas(false).filter((p) => p.grupo !== "solta").length, "resolvida", "resolvidas")}</span>
        <span className="direita mem-status-quem">nada muda sem o seu ok</span>
      </>
    );
  return (
    <>
      <span>{C.arquivos.filter((a) => a.c.endsWith(".md")).length} notas no cofre</span>
      <span>{pl(perguntas().length, "pergunta feita", "perguntas feitas")}</span>
    </>
  );
}
