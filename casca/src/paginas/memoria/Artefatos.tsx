// Os artefatos dentro da Memória: a galeria (a pasta artefatos/ vista como miniaturas), a página de um artefato (ele
// rodando numa caixa isolada, as versões, o painel do lado e as ações) e as janelas de ajustar e publicar.
// A caixa é `<iframe sandbox="allow-scripts" src="http://127.0.0.1:<portaArtefatos>/v/<slug>/<n>">`, na origem
// isolada (sem `allow-same-origin`: o artefato não alcança o app, a API nem as notas fora de `de`). Ver, ajustar e
// congelar é tipo A; publicar passa pela skill /publicar-artefato e para em Aprovações.
import { useEffect, useRef, useState } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";
import { ir } from "../../rotas.ts";
import { Ic, ha } from "../entregas/comum.tsx";
import * as K from "./cofre.ts";
import { C, MODOS, TIPOS_ART, arquivo, conteudo, ultima, type Arquivo, type Artefato } from "./cofre.ts";
import { janelaEscolherNota, janelaNovoArtefato } from "./Janelas.tsx";
import { curto, dataCurta, md, pl } from "./md.ts";
import { E } from "./tela.ts";
import { JanelaDaMemoria, Secao, useFerr, type Ferramentas } from "./ui.tsx";

const tema = () => document.documentElement.dataset.tema || "escuro";
const PASTA = "artefatos";
/** Os pedidos que esta tela fez (ajustar, publicar), até a ponte mostrar o resultado. */
const PEDIDOS = new Map<string, string>();
const pedidoVivo = (chave: string) => {
  const id = PEDIDOS.get(chave);
  const r = id ? loja.exec(id) : undefined;
  if (r && !["feito", "erro", "cancelado", "interrompida"].includes(String(r.estado))) return r;
  if (id && r) PEDIDOS.delete(chave);
  return undefined;
};
const publicando = (a: Artefato) => (a.esperando ? { id: a.esperando.execucao, com: a.esperando.com } : pedidoVivo(`publicar:${a.id}`) ? { id: PEDIDOS.get(`publicar:${a.id}`)!, com: "" } : null);
const ajustando = (a: Artefato) => !!pedidoVivo(`ajustar:${a.id}`);
const verDe = (a: Artefato) => {
  const v = E.art.ver[a.id];
  return v && v !== ultima(a).n && a.versoes.some((x) => x.n === v) ? v : null;
};

function Chips({ a, link = true }: { a: Artefato; link?: boolean }) {
  const p = publicando(a);
  return (
    <>
      <span className={`art-chip ${a.modo}`} title={MODOS[a.modo]?.[1]}>
        {a.modo === "vivo" ? <i className="art-ponto" /> : <Ic n="pausa" />}
        {MODOS[a.modo]?.[0]}
        {a.modo === "retrato" && a.retratoEm ? " de " + dataCurta(a.retratoEm) : ""}
      </span>
      <span className="art-chip" title="Versão atual">
        v{ultima(a).n}
      </span>
      {a.compartilhado ? (
        <span className="art-chip comp" title={`Link ativo: ${a.compartilhado.link}`}>
          <Ic n="globe" />
          com {a.compartilhado.com}
        </span>
      ) : null}
      {p ? (
        link ? (
          <a className="art-chip esp" href={`#/aprovacoes/${p.id}`} title="A publicação espera o seu ok">
            <Ic n="relc" />
            esperando o seu ok
          </a>
        ) : (
          <span className="art-chip esp">
            <Ic n="relc" />
            esperando o seu ok
          </span>
        )
      ) : null}
      {ajustando(a) ? (
        <span className="art-chip esp">
          <Ic n="giro" className="gira" />
          fazendo a v{ultima(a).n + 1}
        </span>
      ) : null}
    </>
  );
}
const Dominio = ({ d }: { d: string | null }) => (d ? <span className={`dom ${d}`}>{d}</span> : null);

/**
 * A caixa da miniatura na origem isolada. Ela nasce depois do desenho da Memória (quando o cartão chega perto da tela),
 * então não espera o efeito de lá, que monta os `iframe[data-art]` a cada desenho: monta aqui, do mesmo jeito.
 */
function montarMiniatura(fr: HTMLIFrameElement | null) {
  if (!fr || fr.dataset.montado) return;
  const a = K.artefato(fr.dataset.art || "");
  const url = a ? K.urlDaVersao(a, { versao: null, tema: document.documentElement.dataset.tema || "escuro" }) : null;
  if (!url) return;
  fr.dataset.montado = url;
  fr.setAttribute("sandbox", "allow-scripts");
  fr.setAttribute("referrerpolicy", "no-referrer");
  fr.src = url;
}

/** A miniatura de um cartão: o artefato desenhado em 1000×700 e reduzido ao tamanho do cartão (só quando chega perto). */
function Miniatura({ a }: { a: Artefato }) {
  const ref = useRef<HTMLDivElement>(null);
  const [perto, setPerto] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((es) => es.forEach((e) => el.style.setProperty("--k", (e.contentRect.width / 1000).toFixed(4))));
    ro.observe(el);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setPerto(true), io.disconnect()), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => (ro.disconnect(), io.disconnect());
  }, []);
  return (
    <div className="art-thumb" data-art-mini={a.id} ref={ref}>
      {perto ? <iframe data-art={a.id} title={a.titulo} tabIndex={-1} aria-hidden="true" ref={montarMiniatura} /> : null}
    </div>
  );
}

const FILTROS: Array<[string, string, (a: Artefato) => boolean]> = [
  ["tudo", "Tudo", () => true],
  ["fixados", "Fixados", (a) => a.fixado],
  ["vivos", "Vivos", (a) => a.modo === "vivo"],
  ["retratos", "Retratos", (a) => a.modo === "retrato"],
  ["comp", "Compartilhados", (a) => !!a.compartilhado || !!publicando(a)],
];
const NASCER: Array<[string, string, string]> = [
  ["sparkle", "Pelo chat flutuante", 'Aperte / e escreva o que quer ver. No + do chat, escolha "Artefato".'],
  ["file", "De uma nota", "Na nota, Pedir ao Claude → Transformar em artefato."],
  ["list", "De uma tabela", "Numa pasta, Virar gráfico: uma coluna das notas vira barras."],
  ["zap", "De uma skill", "Uma skill ou uma rotina (o /check-financas, por exemplo) mantém os seus vivos."],
];

export function Galeria() {
  const f = useFerr();
  const base = [...C.artefatos].sort((x, y) => +y.fixado - +x.fixado);
  const fl = FILTROS.find((x) => x[0] === E.art.f) || FILTROS[0]!;
  const lista = base.filter(fl[2]).filter((a) => !E.art.tipo || a.tipo === E.art.tipo);
  const tipos = [...new Set(base.map((a) => a.tipo))];
  return (
    <article className="mem-folha larga art-galeria">
      <header className="mem-pasta-cab">
        <Ic n="board" />
        <div>
          <h1 className="mem-titulo">Artefatos</h1>
          <p className="suave">Objetos prontos feitos das suas notas: páginas, gráficos, calculadoras. Os vivos leem as notas toda vez que abrem; os retratos ficam congelados. São os únicos que podem sair do LifeOS, e só com o seu ok.</p>
        </div>
        <button className="btn pri" id="art-novo" data-tour="mem.art-novo" onClick={() => janelaNovoArtefato(f)}>
          <Ic n="plus" />
          Novo artefato
        </button>
      </header>
      <div className="art-filtros" data-tour="mem.art-filtros">
        <div className="seg" id="art-f" data-tour="mem.art-f">
          {FILTROS.map(([k, n, fn]) => {
            const q = base.filter(fn).length;
            return (
              <button key={k} className={E.art.f === k ? "on" : undefined} data-art-f={k} onClick={() => ((E.art.f = k), f.redesenhar())}>
                {n}
                <sup className={`pot ${q ? "" : "zero"}`}>{q}</sup>
              </button>
            );
          })}
        </div>
        <div className="seg direita" id="art-t" data-tour="mem.art-t">
          <button className={E.art.tipo ? undefined : "on"} data-art-t="" title="Todas as formas" onClick={() => ((E.art.tipo = ""), f.redesenhar())}>
            <Ic n="grid" />
          </button>
          {tipos.map((t) => (
            <button key={t} className={E.art.tipo === t ? "on" : undefined} data-art-t={t} title={TIPOS_ART[t]?.[0]} onClick={() => ((E.art.tipo = E.art.tipo === t ? "" : t), f.redesenhar())}>
              <Ic n={TIPOS_ART[t]?.[1] || "board"} />
            </button>
          ))}
        </div>
      </div>
      <div className="art-grade" data-tour="mem.art-galeria">
        {lista.length ? (
          lista.map((a) => (
            <a key={a.id} className="art-card" href={`#/memoria/${a.nota}`} data-nota={a.nota} data-tour="mem.art-card">
              <Miniatura a={a} />
              <div className="art-card-pe">
                <b>
                  <Ic n={TIPOS_ART[a.tipo]?.[1] || "board"} />
                  <span>{a.titulo}</span>
                </b>
                <div className="art-card-meta">
                  <Chips a={a} link={false} />
                  <span className="suave">{dataCurta(ultima(a).quando)}</span>
                </div>
              </div>
              <button
                className={`btn-ic nu art-fixa ${a.fixado ? "on" : ""}`}
                data-art-fixa={a.id}
                title={a.fixado ? "Tirar dos fixados" : "Fixar no topo da galeria"}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  K.fixarArtefato(a);
                  f.avisar(a.fixado ? "Fixado no topo da galeria." : "Saiu dos fixados.");
                }}
              >
                <Ic n="pin" />
              </button>
            </a>
          ))
        ) : (
          <div className="vazio">
            <Ic n="board" />
            <h3>Nenhum artefato aqui</h3>
            <p>{E.art.f === "comp" ? "Nada seu saiu do LifeOS." : "Mude o filtro ou faça um novo."}</p>
          </div>
        )}
      </div>
      <section className="art-nascer" data-tour="mem.art-nascer">
        <div className="mem-secao-cab">
          <Ic n="sprout" />
          <h2>Como nasce um artefato</h2>
          <span className="suave p">sempre a partir das notas</span>
        </div>
        <div className="art-nascer-g">
          {NASCER.map(([icone, t, d]) => (
            <div key={t}>
              <Ic n={icone} />
              <b>{t}</b>
              <span className="p suave">{d}</span>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}

export function PaginaDoArtefato({ a, arq }: { a: Artefato; arq: Arquivo }) {
  const f = useFerr();
  const ver = verDe(a);
  const vx = ver ? a.versoes.find((x) => x.n === ver) : null;
  useEffect(() => K.carregarDetalhe(a), [a, a.corpo]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && E.art.cheia) {
        E.art.cheia = false;
        f.redesenhar();
      }
    };
    addEventListener("keydown", tecla);
    return () => removeEventListener("keydown", tecla);
  }, [f]);
  const corpo = (typeof a.corpo === "string" ? a.corpo : conteudo(arq)).replace(/^#[^\n]*\n+/, "").replace(/^[^\n#][^\n]*\n+/, "");
  return (
    <article className="mem-folha larga art-pag">
      <header className="art-cab" data-tour="mem.art-cab">
        <span className="rotulo art-tipo">
          <Ic n={TIPOS_ART[a.tipo]?.[1] || "board"} />
          {TIPOS_ART[a.tipo]?.[0] || a.tipo}
        </span>
        <Chips a={a} />
        <Dominio d={a.dominio} />
        <h1 className="mem-titulo">{a.titulo}</h1>
        <p className="suave">{a.descricao}</p>
      </header>
      <div className={`art-palco ${E.art.cheia ? "cheia" : ""}`} id="art-palco" data-tour="mem.art-palco">
        <div className="art-palco-barra">
          <div className="seg art-versoes" id="art-vers" data-tour="mem.art-versoes" title="Versões">
            {a.versoes.slice(-5).map((x) => (
              <button key={x.n} className={(ver || ultima(a).n) === x.n ? "on" : undefined} data-art-ver={x.n} title={`v${x.n} · ${x.nota}`} onClick={() => ((E.art.ver[a.id] = x.n), f.redesenhar())}>
                v{x.n}
              </button>
            ))}
          </div>
          <span className="suave p art-palco-nota">{vx ? `vendo a v${vx.n}, de ${dataCurta(vx.quando)} · a atual é a v${ultima(a).n}` : `${ultima(a).nota} · ${dataCurta(ultima(a).quando)}`}</span>
          <button className="btn-ic nu direita" id="art-cheia" data-tour="mem.art-cheia" title={E.art.cheia ? "Sair da tela cheia (Esc)" : "Tela cheia"} onClick={() => ((E.art.cheia = !E.art.cheia), f.redesenhar())}>
            <Ic n={E.art.cheia ? "minus" : "monitor"} />
          </button>
        </div>
        <iframe className="art-frame" data-art={a.id} data-ver={ver ?? undefined} title={a.titulo} />
        {vx ? (
          <div className="art-velha" data-tour="mem.art-velha">
            <Ic n="clock" />
            Esta é uma versão antiga.{" "}
            <button className="btn p" data-art-ver={ultima(a).n} onClick={() => ((E.art.ver[a.id] = ultima(a).n), f.redesenhar())}>
              Voltar para a atual
            </button>
          </div>
        ) : null}
      </div>
      <div className="mem-md art-nota" id="mem-md" data-tour="mem.art-nota" dangerouslySetInnerHTML={{ __html: md(corpo, { semH1: true }) }} />
    </article>
  );
}

// ---------------------------------------------------------------- as ações (a barra da nota companheira)
async function pedir(f: Ferramentas, pedido: string, contexto: string[], chave: string, msg: string, levar: boolean) {
  const r = await loja.criar(pedido, { modelo: "sonnet", origem: "voce", contexto, tela: "Memória › Artefatos" });
  if (!r) return;
  PEDIDOS.set(chave, String(r.id));
  f.avisar(msg);
  if (levar) ir("entregas/" + r.id);
  f.redesenhar();
}
function janelaAjuste(f: Ferramentas, a: Artefato) {
  f.janela((fechar) => <Ajuste f={f} a={a} fechar={fechar} />);
}
function Ajuste({ f, a, fechar }: { f: Ferramentas; a: Artefato; fechar: () => void }) {
  const [t, setT] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const n = ultima(a).n;
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="pencil" />
          Pedir ajuste em {a.titulo}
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
            id="aj-ok"
            onClick={() => {
              if (!t.trim()) return ref.current?.focus();
              fechar();
              void pedir(f, `/ajustar-artefato ${a.id}: ${t.trim()}`, [a.nota, `${PASTA}/${a.id}/v${n}.html`], `ajustar:${a.id}`, `O Claude está fazendo a v${n + 1}. Aviso quando estiver pronta.`, false);
            }}
          >
            <Ic n="sparkle" />
            Pedir ao Claude
          </button>
        </>
      }
    >
      <div className="pilha">
        <textarea className="entrada" id="aj-t" ref={ref} rows={3} placeholder="Diga o que mudar: mostrar outubro também, letras maiores, tirar a tabela…" value={t} onChange={(e) => setT(e.target.value)} />
        <p className="p suave">
          Vira a v{n + 1}. A v{n} continua guardada e você pode voltar a ela quando quiser.
        </p>
      </div>
    </JanelaDaMemoria>
  );
}
function janelaPublicar(f: Ferramentas, a: Artefato) {
  f.janela((fechar) => <Publicar f={f} a={a} fechar={fechar} />);
}
function Publicar({ f, a, fechar }: { f: Ferramentas; a: Artefato; fechar: () => void }) {
  const [com, setCom] = useState("");
  const [ate, setAte] = useState("30 dias");
  return (
    <JanelaDaMemoria
      titulo={
        <>
          <Ic n="globe" />
          Publicar {a.titulo}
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
            id="pb-ok"
            onClick={() => {
              fechar();
              const para = com.trim() || "quem tiver o link";
              void pedir(f, `/publicar-artefato ${a.id} · para: ${para} · validade: ${ate || "sem prazo"}`, [a.nota, `${PASTA}/${a.id}/v${ultima(a).n}.html`], `publicar:${a.id}`, "O Claude está revisando a privacidade. A prévia chega em Aprovações.", true);
            }}
          >
            <Ic n="shield" />
            Preparar para publicar
          </button>
        </>
      }
    >
      <div className="pilha">
        <label className="pilha">
          <span className="neg">Para quem</span>
          <input className="entrada" id="pb-com" placeholder="Ex.: Ana, a família, o cliente" value={com} onChange={(e) => setCom(e.target.value)} />
        </label>
        <label className="pilha">
          <span className="neg">Por quanto tempo</span>
          <select className="entrada" id="pb-ate" value={ate} onChange={(e) => setAte(e.target.value)}>
            <option value="7 dias">7 dias</option>
            <option value="30 dias">30 dias</option>
            <option value="">sem prazo</option>
          </select>
        </label>
        <ol className="art-passos">
          <li>
            O Claude faz a <b>revisão de privacidade</b>: tira caminhos de notas, preços e nomes que não são o assunto.
          </li>
          <li>
            Gera um <b>retrato</b>: o link não lê mais as suas notas.
          </li>
          <li>
            Para em <b>Aprovações</b> com a prévia exata do que vai sair. Nada sai sem o seu ok.
          </li>
        </ol>
      </div>
    </JanelaDaMemoria>
  );
}
function baixar(nome: string, html: string) {
  const u = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const el = Object.assign(document.createElement("a"), { href: u, download: nome });
  document.body.append(el);
  el.click();
  el.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
/** "Virar widget no Início": a lista `inicio_artefatos` das preferências (o Início lê). */
const ehWidget = (a: Artefato) => ((loja.estado?.preferencias?.inicio_artefatos as string[] | undefined) || []).includes(a.id);
async function alternarWidget(f: Ferramentas, a: Artefato) {
  const antes: string[] = Array.isArray(loja.estado?.preferencias?.inicio_artefatos) ? loja.estado.preferencias.inicio_artefatos : [];
  const fica = !antes.includes(a.id);
  const novas = fica ? [...antes, a.id] : antes.filter((x) => x !== a.id);
  try {
    await ponte.put("/api/preferencias", { inicio_artefatos: novas });
    if (loja.estado) loja.estado.preferencias = { ...(loja.estado.preferencias || {}), inicio_artefatos: novas };
    f.avisar(fica ? "Virou widget no Início: ele aparece rodando lá." : "Saiu do Início.");
  } catch (e: any) {
    f.avisar(`Não deu para mudar o Início: ${e?.message || "a ponte recusou."}`, { erro: true });
  }
}

export function BarraDoArtefato({ a, aoEditar }: { a: Artefato; aoEditar: () => void }) {
  const f = useFerr();
  const p = publicando(a);
  return (
    <div className="mem-barra-acoes" data-tour="mem.art-acoes">
      <button className="btn p" id="art-ajuste" data-tour="mem.art-ajuste" disabled={ajustando(a)} onClick={() => janelaAjuste(f, a)}>
        <Ic n="pencil" />
        <span className="mem-so-g">Pedir ajuste</span>
      </button>
      <button
        className="btn p"
        id="art-modo"
        data-tour="mem.art-modo"
        title={a.modo === "vivo" ? "Congelar como retrato: não muda mais quando as notas mudarem" : "Voltar a ser vivo: relê as notas e vira uma versão nova"}
        onClick={() => {
          const vivo = K.alternarModo(a);
          delete E.art.ver[a.id];
          f.avisar(vivo ? "Atualizado com as notas de hoje: vira uma versão nova, viva." : "Congelado como retrato. Não muda mais quando as notas mudarem.");
        }}
      >
        <Ic n={a.modo === "vivo" ? "pausa" : "refresh"} />
        <span className="mem-so-g">{a.modo === "vivo" ? "Congelar" : "Atualizar"}</span>
      </button>
      {a.compartilhado ? (
        <button
          className="btn p ok"
          id="art-comp"
          data-tour="mem.art-publicar"
          onClick={(e) =>
            f.menu(
              e.currentTarget,
              <>
                <h4>{a.compartilhado!.link}</h4>
                <button data-m="copia" onClick={() => (navigator.clipboard?.writeText(a.compartilhado!.url || "https://" + a.compartilhado!.link).catch(() => {}), f.avisar("Link copiado."))}>
                  <Ic n="copy" />
                  Copiar o link
                </button>
                <hr />
                <button data-m="revoga" onClick={() => revogar(f, a)}>
                  <Ic n="x" />
                  Revogar o link
                </button>
              </>,
            )
          }
        >
          <Ic n="globe" />
          <span className="mem-so-g">Compartilhado</span>
        </button>
      ) : p ? (
        <a className="btn p" data-tour="mem.art-publicar" href={`#/aprovacoes/${p.id}`}>
          <Ic n="relc" />
          <span className="mem-so-g">Esperando o seu ok</span>
        </a>
      ) : (
        <button className="btn p pri" id="art-publicar" data-tour="mem.art-publicar" onClick={() => janelaPublicar(f, a)}>
          <Ic n="globe" />
          <span className="mem-so-g">Publicar</span>
        </button>
      )}
      <button
        className="btn-ic nu"
        id="art-exportar"
        data-tour="mem.art-exportar"
        title="Exportar"
        onClick={(e) => {
          const exportar = (revisado: boolean) =>
            K.exportarArtefato(a, { revisado }).then(
              (r) => {
                baixar(r.nome, r.html);
                f.avisar(
                  <>
                    Baixado: <code>{r.nome}</code>. O arquivo é seu: abre em qualquer navegador.
                  </>,
                );
              },
              (err) => f.avisar(err.message, { erro: true }),
            );
          f.menu(
            e.currentTarget,
            <>
              <h4>Exportar</h4>
              <button data-m="pub" onClick={() => void exportar(true)}>
                <Ic n="shield" />
                Baixar o retrato revisado<small className="suave">um .html, sem as fontes</small>
              </button>
              <button data-m="priv" onClick={() => void exportar(false)}>
                <Ic n="fileup" />
                Baixar como está<small className="suave">com os caminhos das notas, para você</small>
              </button>
            </>,
          );
        }}
      >
        <Ic n="fileup" />
      </button>
      <button
        className="btn-ic nu"
        id="art-mais"
        data-tour="mem.art-mais"
        title="Mais"
        onClick={(e) =>
          f.menu(
            e.currentTarget,
            <>
              <h4>{a.titulo}</h4>
              <button
                data-m="incorporar"
                onClick={() =>
                  janelaEscolherNota(
                    f,
                    "Incorporar em qual nota?",
                    (c) =>
                      void ponte.post(`/api/artefatos/${encodeURIComponent(a.id)}/incorporar`, { nota: c }).then(
                        () =>
                          f.avisar(
                            <>
                              Incorporado em <a href={`#/memoria/${c}`}>{curto(c)}</a>: o artefato aparece dentro da nota.
                            </>,
                          ),
                        (err) => f.avisar(`Não deu para incorporar o artefato: ${err.message}`, { erro: true }),
                      ),
                    (c) => !c.startsWith("artefatos/") && !c.endsWith("CLAUDE.md"),
                  )
                }
              >
                <Ic n="link" />
                Incorporar numa nota
              </button>
              <button data-m="app" onClick={() => chatUi.abrir(`/spec-plan ${a.titulo}: um app a partir do artefato "${a.titulo}" (artefatos/${a.id}/) `)}>
                <Ic n="apps" />
                Promover a app
              </button>
              <button data-m="fixar" onClick={() => (K.fixarArtefato(a), f.avisar(a.fixado ? "Fixado no topo da galeria." : "Saiu dos fixados."))}>
                <Ic n="pin" />
                {a.fixado ? "Tirar dos fixados" : "Fixar na galeria"}
              </button>
              <button data-m="widget" onClick={() => void alternarWidget(f, a)}>
                <Ic n="grid" />
                {ehWidget(a) ? "Tirar do Início" : "Virar widget no Início"}
              </button>
              <hr />
              <button data-m="editar" onClick={aoEditar}>
                <Ic n="pencil" />
                Editar a nota companheira<kbd>Ctrl E</kbd>
              </button>
              <a href={`#/memoria/historico/${a.nota}`}>
                <Ic n="clock" />
                Histórico
              </a>
              <a href="#/memoria/artefatos">
                <Ic n="board" />A galeria
              </a>
            </>,
          )
        }
      >
        <Ic n="dots" />
      </button>
    </div>
  );
}
function revogar(f: Ferramentas, a: Artefato) {
  K.despublicar(a).then(
    () => f.avisar("Link revogado. Quem tinha o link não vê mais nada."),
    (e) => f.avisar(`Não deu para revogar: ${e.message}`, { erro: true }),
  );
}

// ---------------------------------------------------------------- painéis da direita e status
export function DirDoArtefato({ a }: { a: Artefato | null }) {
  const f = useFerr();
  if (!a) {
    const por: Record<string, number> = {};
    C.artefatos.forEach((x) => (por[x.tipo] = (por[x.tipo] || 0) + 1));
    const comp = C.artefatos.filter((x) => x.compartilhado);
    return (
      <>
        <div className="mem-dir-cab">
          <Ic n="board" />
          <span>Artefatos</span>
        </div>
        <Secao k="art-g-tipos" ic="grid" nome="Por forma" n={C.artefatos.length}>
          <div className="mem-lista-p">
            {Object.entries(por).map(([t, n]) => (
              <button key={t} data-art-t={t} onClick={() => ((E.art.tipo = E.art.tipo === t ? "" : t), f.redesenhar())}>
                <Ic n={TIPOS_ART[t]?.[1] || "board"} />
                <span>{TIPOS_ART[t]?.[0] || t}</span>
                <small>{n}</small>
              </button>
            ))}
          </div>
        </Secao>
        <Secao k="art-g-comp" ic="globe" nome="Fora do LifeOS" n={comp.length}>
          {comp.length ? (
            <div className="mem-lista-p">
              {comp.map((x) => (
                <a key={x.id} href={`#/memoria/${x.nota}`}>
                  <Ic n="globe" />
                  <span>{x.titulo}</span>
                  <small>{x.compartilhado!.com}</small>
                </a>
              ))}
            </div>
          ) : (
            <p className="mem-dica">Nenhum artefato saiu do LifeOS.</p>
          )}
        </Secao>
        <Secao k="art-g-regra" ic="shield" nome="A regra">
          <p className="suave">
            Ver, ajustar e congelar é livre. <b>Publicar</b> é agir fora do LifeOS: o Claude faz a revisão de privacidade e para em <a href="#/aprovacoes">Aprovações</a>. O que sai é sempre um retrato, e você pode revogar o link.
          </p>
        </Secao>
        <Secao k="art-g-app" ic="apps" nome="Quando vira app">
          <p className="suave">Um artefato que você abre toda semana, feito de notas que se repetem no mesmo formato, pode virar app: uma tela permanente, com uma skill que mantém as notas em dia.</p>
        </Secao>
      </>
    );
  }
  const c = a.compartilhado;
  const p = publicando(a);
  const onde = C.arquivos.filter((x) => x.c !== a.nota && x.carregada && x.txt.includes(`![[${a.nota}`)).map((x) => x.c);
  return (
    <>
      <div className="mem-dir-cab">
        <Ic n={TIPOS_ART[a.tipo]?.[1] || "board"} />
        <span>{a.titulo}</span>
      </div>
      <Secao k="art-fontes" ic="link" nome="Feito de" n={a.fontes.length}>
        <div className="mem-lista-p">
          {a.fontes.length ? (
            a.fontes.map((x) => (
              <a key={x} className={arquivo(x) ? undefined : "falta"} href={`#/memoria/${x.replace(/\/$/, "")}`} data-nota={x}>
                <Ic n={x.endsWith("/") ? "pasta" : x.endsWith(".csv") ? "list" : "file"} />
                <span>{/^\d{4}-/.test(curto(x)) ? x.replace(/\.md$/, "") : curto(x)}</span>
              </a>
            ))
          ) : (
            <p className="mem-dica">Do seu pedido, sem nota de origem.</p>
          )}
        </div>
        <p className="mem-dica">{a.modo === "vivo" ? "Vivo: quando uma destas notas muda, o artefato muda junto." : `Retrato de ${dataCurta(a.retratoEm || Date.now())}: as notas podem mudar, ele não.`}</p>
      </Secao>
      <Secao k="art-versoes" ic="branch" nome="Versões" n={a.versoes.length}>
        <div className="mem-hist">
          {[...a.versoes].reverse().map((x) => (
            <button key={x.n} data-art-ver={x.n} className={(verDe(a) || ultima(a).n) === x.n ? "on" : undefined} onClick={() => ((E.art.ver[a.id] = x.n), f.redesenhar())}>
              <span>
                v{x.n} · {x.nota}
              </span>
              <small>
                {x.autor === "c" ? "Claude" : "você"} · {dataCurta(x.quando)}
                {x === ultima(a) ? " · atual" : ""}
              </small>
            </button>
          ))}
        </div>
      </Secao>
      <Secao k="art-comp" ic="globe" nome="Compartilhamento">
        {c ? (
          <>
            <div className="art-link">
              <code>{c.link}</code>
              <button className="btn-ic nu" data-art-copia="" title="Copiar o link" onClick={() => (navigator.clipboard?.writeText(c.url || "https://" + c.link).catch(() => {}), f.avisar("Link copiado."))}>
                <Ic n="copy" />
              </button>
            </div>
            <dl className="pares">
              <dt>com</dt>
              <dd>{c.com}</dd>
              <dt>desde</dt>
              <dd>{dataCurta(c.desde)}</dd>
              <dt>saiu como</dt>
              <dd>retrato da v{c.versao}</dd>
              <dt>visitas</dt>
              <dd>{c.vistas}</dd>
              <dt>validade</dt>
              <dd>{c.expira || "sem prazo"}</dd>
            </dl>
            <div className="linha-flex">
              <button className="btn p perigo" data-art-revoga="" onClick={() => revogar(f, a)}>
                <Ic n="x" />
                Revogar o link
              </button>
            </div>
          </>
        ) : p ? (
          <>
            <p className="suave">A publicação{p.com ? ` para ${p.com}` : ""} espera o seu ok.</p>
            <a className="btn p pri" href={`#/aprovacoes/${p.id}`}>
              <Ic n="inbox" />
              Revisar em Aprovações
            </a>
          </>
        ) : (
          <p className="suave">Fica só no LifeOS. Publicar cria um link só de leitura, depois do seu ok em Aprovações.</p>
        )}
        {a.historico.length ? (
          <div className="mem-hist" style={{ marginTop: 8 }}>
            {[...a.historico].reverse().map((h, i) => (
              <div className="mem-hist-i" key={i}>
                <button>
                  <span>{h.txt}</span>
                  <small>{dataCurta(h.quando)}</small>
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </Secao>
      <Secao k="art-onde" ic="at" nome="Aparece em" n={onde.length}>
        <div className="mem-lista-p">
          {onde.length ? (
            onde.map((x) => (
              <a key={x} href={`#/memoria/${x}`} data-nota={x}>
                <Ic n="file" />
                <span>{curto(x)}</span>
              </a>
            ))
          ) : (
            <p className="mem-dica">Nenhuma nota aberta incorpora este artefato. Em Mais → Incorporar numa nota.</p>
          )}
        </div>
      </Secao>
    </>
  );
}
export function StatusDoArtefato({ a }: { a: Artefato | null }) {
  if (!a) {
    const t = C.artefatos;
    return (
      <>
        <span>{pl(t.length, "artefato", "artefatos")}</span>
        <span>{t.filter((x) => x.modo === "vivo").length} vivos</span>
        <span>{pl(t.filter((x) => x.compartilhado).length, "compartilhado", "compartilhados")}</span>
        <span className="direita mem-status-quem">~/lifeos/artefatos</span>
      </>
    );
  }
  const u = ultima(a);
  return (
    <>
      <span>v{u.n}</span>
      <span>{MODOS[a.modo]?.[0]?.toLowerCase()}</span>
      <span>{pl(a.fontes.length, "nota de origem", "notas de origem")}</span>
      <span className="direita mem-status-quem">
        v{u.n} por {u.autor === "c" ? "Claude" : "você"} {ha(u.quando)}
      </span>
    </>
  );
}
export { tema };
