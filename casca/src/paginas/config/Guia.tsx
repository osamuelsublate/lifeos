// O Guia de estilo (#/guia, link em Configurações › Aparência): os tokens do kit @lifeos/ui nos dois temas, a
// tipografia, os espaços, os raios e as sombras; e, embaixo, os componentes React vivos, pelo build de demonstração do
// kit (ui/dist/guia), servido pela ponte na origem isolada em /apps/_kit/guia/ e mostrado num iframe que recebe o tema
// por postMessage, como um app faria. Os valores saem das variáveis CSS na hora.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { loja } from "../../loja.ts";
import type { PropsDaArea } from "../../rotas.ts";
import { Ic } from "../entregas/comum.tsx";
import "./config.css";
import { ESPACOS, GRUPOS, RAIOS, SOMBRAS, TIPOS } from "./guia-catalogo.ts";

const temaAtual = () => (document.documentElement.dataset.tema === "claro" ? "claro" : "escuro");
const valor = (nome: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${nome}`).trim();
const SECOES: Array<[string, string]> = [["cores", "Cores"], ["tipografia", "Tipografia"], ["espacos", "Espaços"], ["raios", "Raios"], ["sombras", "Sombras"], ["componentes", "Componentes"]];

function Sec({ id, titulo, sub, children }: { id: string; titulo: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <section className="guia-sec" id={`guia-${id}`} data-tour={`guia.${id}`}>
      <h2 className="sub">{titulo}</h2>
      {sub ? <p className="suave guia-intro">{sub}</p> : null}
      {children}
    </section>
  );
}

export function Guia({ aoTitulo }: PropsDaArea) {
  const [tema, setTema] = useState(temaAtual);
  const quadro = useRef<HTMLIFrameElement>(null);
  // a origem isolada vem do estado da ponte (a fatia `artefatos`); abrindo o guia direto, chega quando a loja hidrata
  const origem = useSyncExternalStore(
    (f) => loja.em("muda", f),
    () => (typeof loja.estado?.artefatos?.origem === "string" ? (loja.estado.artefatos.origem as string) : null),
  );
  // o endereço do kit é montado uma vez (o tema seguinte vai por postMessage, sem recarregar o iframe)
  const [urlKit, setUrlKit] = useState<string | null>(null);
  useEffect(() => {
    if (origem && !urlKit) setUrlKit(`${origem}/apps/_kit/guia/?tema=${temaAtual()}`);
  }, [origem, urlKit]);

  // a cada desenho: a casca volta o título a "LifeOS" quando a rota muda (depois do efeito da página)
  useEffect(() => aoTitulo("Guia de estilo · Configurações · LifeOS"));

  const mandarTema = () => {
    try {
      if (quadro.current?.contentWindow && origem) quadro.current.contentWindow.postMessage({ tipo: "tema", tema: temaAtual() }, origem);
    } catch {
      /* ainda carregando */
    }
  };
  // o tema mudou (aqui, no topo ou no menu): os valores e o seletor se atualizam, e o iframe do kit recebe o tema
  useEffect(() => {
    const mo = new MutationObserver(() => {
      setTema(temaAtual());
      mandarTema();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
    return () => mo.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origem]);
  const trocarTema = (k: string) => {
    if (temaAtual() !== k) document.getElementById("btn-tema")?.click();
  };

  return (
    <div className="pagina">
      <div className="titulo-pag">
        <div>
          <h1>Guia de estilo</h1>
          <p className="suave guia-intro">
            As cores, as fontes e os componentes do LifeOS, os mesmos que os apps usam pelo kit <code>@lifeos/ui</code>. Cada cor tem duas amostras: o tema escuro e o claro.
          </p>
        </div>
        <div className="acoes">
          <div className="seg" id="guia-tema" data-tour="guia.tema" role="group" aria-label="Tema">
            {(
              [
                ["escuro", "Escuro", "moon"],
                ["claro", "Claro", "sol"],
              ] as const
            ).map(([k, n, ic]) => (
              <button type="button" key={k} className={tema === k ? "on" : undefined} data-tema-k={k} aria-pressed={tema === k} onClick={() => trocarTema(k)}>
                <Ic n={ic} />
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
      <nav className="guia-indice" aria-label="Seções do guia">
        {SECOES.map(([id, n]) => (
          <a
            key={id}
            href="#/guia"
            data-ir={`guia-${id}`}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(`guia-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            {n}
          </a>
        ))}
      </nav>
      <div className="pilha g">
        <Sec
          id="cores"
          titulo="Cores"
          sub={
            <>
              Use sempre a variável (<code>var(--marca)</code>), nunca o valor: é o que faz o tema trocar sozinho. O valor mostrado é o do tema atual.
            </>
          }
        >
          {GRUPOS.map(([g, lista]) => (
            <div className="guia-grupo" key={g}>
              <h3 className="sec-tit">{g}</h3>
              <ul className="guia-cores">
                {lista.map(([nome, uso]) => (
                  <li className="guia-cor" key={nome}>
                    <span className="guia-chips" aria-hidden="true">
                      <i data-tema="escuro" style={{ background: `var(--${nome})` }} />
                      <i data-tema="claro" style={{ background: `var(--${nome})` }} />
                    </span>
                    <span className="guia-cor-txt">
                      <code>--{nome}</code>
                      <span className="guia-valor mono" data-valor={nome}>
                        {valor(nome)}
                      </span>
                      <span className="p suave">{uso}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Sec>
        <Sec
          id="tipografia"
          titulo="Tipografia"
          sub={
            <>
              A fonte do sistema (<code>--f</code>) em tudo, a monoespaçada (<code>--m</code>) só para código e números em grade. Base de 14 px com entrelinha 1.5.
            </>
          }
        >
          <ul className="caixa guia-tipos">
            {TIPOS.map(([v, medida, uso, estilo]) => (
              <li className="item" key={v}>
                <span className="corpo">
                  <span style={estilo}>A vida em ordem, sem pressa</span>
                  <span className="meta">
                    <code>{v}</code>
                    <span>{medida}</span>
                    <span>{uso}</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Sec>
        <Sec id="espacos" titulo="Espaços" sub="Uma escala só, de 4 em 4 até 16 e depois 24, 32, 48. Vão de 8 px entre controles, 16 px dentro das caixas, 24 px entre blocos.">
          <ul className="guia-espacos">
            {ESPACOS.map((e) => (
              <li key={e}>
                <code>--{e}</code>
                <span className="mono suave" data-valor={e}>
                  {valor(e)}
                </span>
                <i style={{ width: `var(--${e})` }} />
              </li>
            ))}
          </ul>
        </Sec>
        <Sec id="raios" titulo="Raios">
          <div className="guia-caixas">
            {RAIOS.map(([r, uso]) => (
              <div className="guia-raio" key={r} style={{ borderRadius: `var(--${r})` }}>
                <code>--{r}</code>
                <span className="mono suave" data-valor={r}>
                  {valor(r)}
                </span>
                <span className="p suave">{uso}</span>
              </div>
            ))}
          </div>
        </Sec>
        <Sec
          id="sombras"
          titulo="Sombras"
          sub={
            <>
              Só no que flutua sobre a página, sempre sobre <code>--bg-sobre</code>.
            </>
          }
        >
          <div className="guia-caixas">
            {SOMBRAS.map(([s, uso]) => (
              <div className="guia-sombra" key={s} style={{ boxShadow: `var(--${s})` }}>
                <code>--{s}</code>
                <span className="p suave">{uso}</span>
              </div>
            ))}
          </div>
        </Sec>
        <Sec id="componentes" titulo="Componentes" sub="Os componentes React do kit, vivos: clique nos botões, abra a janela, troque de aba. É o mesmo kit que os apps novos recebem.">
          {urlKit ? (
            <>
              <div className="guia-kit-moldura">
                <iframe ref={quadro} className="guia-kit-frame" sandbox="allow-scripts allow-same-origin" src={urlKit} title="Os componentes do kit @lifeos/ui" referrerPolicy="no-referrer" onLoad={mandarTema} />
              </div>
              <p className="p suave">
                Também em{" "}
                <a href={urlKit} target="_blank" rel="noopener">
                  {`${origem}/apps/_kit/guia/`}
                </a>
                .
              </p>
            </>
          ) : !loja.estaHidratada ? (
            <div className="caixa">
              <div className="vazio">
                <Ic n="giro" className="st gira" />
                <p>Abrindo os componentes do kit…</p>
              </div>
            </div>
          ) : (
            <div className="caixa">
              <div className="vazio">
                <Ic n="apps" />
                <h3>Os componentes aparecem com a ponte</h3>
                <p>
                  Eles vêm do kit servido pela ponte do LifeOS. Abra o LifeOS por <code>npm start</code> para vê-los aqui.
                </p>
              </div>
            </div>
          )}
        </Sec>
      </div>
    </div>
  );
}
