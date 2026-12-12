// A tela de um app plugin (paginas/_apps-plugin.js, da casca antiga em React): a barra (o estado e um ponto por serviço,
// Ligar / Desligar / Reiniciar, Abrir em nova aba, Logs, Internet, Permissões, Exportar, Segredos), a tela (o iframe
// do portão com o tema, ou o estado vazio, ou o erro com as últimas linhas do log, ou o aviso do Docker) e a gaveta
// dos logs (por serviço, relida a cada 2 s enquanto aberta).
import { useAvisos } from "@lifeos/ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Ic } from "../../icones.tsx";
import { ESTADOS, SANDBOX, acaoNoPlugin, comTema, estadoDoPlugin, estadoGeralDoPlugin, listaDeApps, logsDoPlugin, recarregarApps, servicosDoPlugin, temaAgora, urlLocal, type App } from "./dados.ts";
import { JanelaInternet, JanelaPermissoes, JanelaSegredos, MenuExportar } from "./Janelas.tsx";

const POLL_LOGS = 2000;
const LINHAS_DA_GAVETA = 2000;
const LINHAS_DO_ERRO = 15;
const FALHOU: Record<string, string> = { ligar: "O app não ligou", desligar: "O app não desligou", reiniciar: "O app não reiniciou" };
const hora = (iso: string | null) => {
  const d = new Date(iso || "");
  return iso && Number.isFinite(+d) ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
};
/** Uma linha do `docker compose logs --timestamps` (`app-1  | 2026-…Z texto`) em `{ t, servico, texto }`. */
export function lerLinhaDoLog(l: string) {
  const m = /^(\S+?)(?:-\d+)?\s+\|\s?(?:(\d{4}-\d\d-\d\dT\S+)\s)?(.*)$/.exec(String(l ?? ""));
  return m ? { servico: m[1]!, t: m[2] || null, texto: m[3]! } : { servico: "", t: null, texto: String(l ?? "") };
}
function LinhaDoLog({ l }: { l: string }) {
  const x = lerLinhaDoLog(l);
  return (
    <div className="pj-l">
      <time>{hora(x.t)}</time>
      {x.servico ? <b>{x.servico}</b> : null}
      <span>{x.texto}</span>
    </div>
  );
}
const Ponto = ({ e }: { e: string }) => <i className={`pj-ponto e-${e}`} aria-hidden="true" />;
type Acao = "ligar" | "desligar" | "reiniciar";

export function TelaDoPlugin({ app: a }: { app: App }) {
  const avisar = useAvisos();
  const slug = a.id;
  const nome = a.nome || slug;
  const [pedindo, setPedindo] = useState<Acao | null>(null);
  const [janela, setJanela] = useState<"internet" | "permissoes" | "segredos" | null>(null);
  const [exportar, setExportar] = useState<DOMRect | null>(null);
  const palco = useRef<HTMLDivElement>(null);
  const quadro = useRef<HTMLIFrameElement>(null);
  const [carregando, setCarregando] = useState(true);

  const e = estadoDoPlugin(a);
  const g = estadoGeralDoPlugin(a);
  const url = urlLocal(a.plugin?.url);
  const noAr = e === "ligado" && !!url;
  const ss = servicosDoPlugin(a);
  const docker = listaDeApps.docker;

  // ---------------------------------------------------------------- o palco vai até o fim da janela
  const ajustarAltura = useCallback(() => {
    const p = palco.current;
    if (!p?.isConnected) return;
    const topo = p.getBoundingClientRect().top;
    const celular = matchMedia("(max-width: 760px)").matches;
    p.style.height = Math.max(celular ? 420 : 380, innerHeight - topo - (celular ? 76 : 72)) + "px";
  }, []);
  useLayoutEffect(() => {
    ajustarAltura();
    addEventListener("resize", ajustarAltura);
    return () => removeEventListener("resize", ajustarAltura);
  }, [ajustarAltura]);

  // ---------------------------------------------------------------- a tela: o iframe fica enquanto o app segue ligado
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (noAr && url) {
      setSrc((antes) => (antes && new URL(antes).pathname === new URL(url).pathname ? antes : comTema(url)));
      setCarregando(true);
      const t = setTimeout(() => setCarregando(false), 8000);
      return () => clearTimeout(t);
    }
    setSrc(null);
    return undefined;
  }, [noAr, url]);
  const mandarTema = useCallback(() => {
    const f = quadro.current;
    try {
      if (f?.contentWindow && f.src) f.contentWindow.postMessage({ tipo: "tema", tema: temaAgora() }, new URL(f.src).origin);
    } catch {
      /* ainda carregando */
    }
  }, []);
  useEffect(() => {
    const mo = new MutationObserver(mandarTema);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
    return () => mo.disconnect();
  }, [mandarTema]);

  // ---------------------------------------------------------------- as últimas linhas do log no estado de erro
  const [erroLinhas, setErroLinhas] = useState<string[] | null>(null);
  const erroChave = e === "erro" ? String(a.plugin?.erro || "erro") : "";
  useEffect(() => {
    if (!erroChave) return;
    let vivo = true;
    setErroLinhas(null);
    logsDoPlugin(slug, { linhas: LINHAS_DO_ERRO }).then(
      (r) => vivo && setErroLinhas(r.linhas),
      (err) => vivo && setErroLinhas([`Não deu para ler os logs: ${err.message}`]),
    );
    return () => {
      vivo = false;
    };
  }, [erroChave, slug]);
  const erroLog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (erroLog.current) erroLog.current.scrollTop = erroLog.current.scrollHeight;
  }, [erroLinhas]);

  // ---------------------------------------------------------------- a gaveta dos logs
  const [logsAbertos, setLogsAbertos] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [servicos, setServicos] = useState<string[]>([]);
  const [linhas, setLinhas] = useState<string[] | null>(null);
  const [erroLogs, setErroLogs] = useState("");
  const [seguir, setSeguir] = useState(true);
  const corpoLogs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!logsAbertos) return;
    let vivo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let chave = "";
    setLinhas(null);
    setErroLogs("");
    const ler = async () => {
      try {
        const r = await logsDoPlugin(slug, { linhas: LINHAS_DA_GAVETA, servico: filtro || null });
        if (!vivo) return;
        setServicos((s) => (r.servicos.join() !== s.join() ? r.servicos : s));
        const k = `${r.linhas.length}|${r.linhas[r.linhas.length - 1] || ""}`;
        if (k !== chave) {
          chave = k;
          setLinhas(r.linhas);
        }
      } catch (err: any) {
        if (vivo) setErroLogs(err.message);
      } finally {
        if (vivo) timer = setTimeout(ler, document.hidden ? POLL_LOGS * 3 : POLL_LOGS);
      }
    };
    void ler();
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [logsAbertos, filtro, slug]);
  useLayoutEffect(() => {
    const c = corpoLogs.current;
    if (c && seguir) c.scrollTop = c.scrollHeight;
  }, [linhas, seguir]);
  const abrirLogs = (abrir: boolean) => {
    setLogsAbertos(abrir);
    setSeguir(true);
  };
  const logsDoServico = (s: string) => {
    setFiltro(s);
    if (!servicos.includes(s)) setServicos(ss.map((x) => x.nome).sort());
    setSeguir(true);
    setLogsAbertos(true);
  };
  const copiar = () => {
    const texto = (linhas || [])
      .map((l) => {
        const y = lerLinhaDoLog(l);
        return `${hora(y.t)} ${y.servico} ${y.texto}`;
      })
      .join("\n");
    const nao = () => avisar("Não deu para copiar: selecione o texto e copie.", { erro: true, duracao: 4000 });
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texto).then(() => avisar("Linhas copiadas."), nao);
    else nao();
  };

  // ---------------------------------------------------------------- as ações
  async function acao(x: Acao) {
    if (pedindo) return;
    setPedindo(x);
    try {
      await acaoNoPlugin(slug, x);
    } catch (err: any) {
      avisar(`${FALHOU[x]}: ${err.message}`, { erro: true, duracao: 7000 });
    } finally {
      setPedindo(null);
    }
  }
  const esp = (x: Acao) => ({ disabled: !!pedindo, "aria-busy": pedindo === x || undefined });
  const gira = (x: Acao, ic: string) => (pedindo === x ? <Ic n="giro" className="st gira" /> : <Ic n={ic} />);
  const bLigar = (
    <button key="ligar" type="button" className="btn pri" data-pg="ligar" {...esp("ligar")} onClick={() => void acao("ligar")}>
      {gira("ligar", "play")}Ligar
    </button>
  );
  const bDesligar = (
    <button key="desligar" type="button" className="btn" data-pg="desligar" {...esp("desligar")} onClick={() => void acao("desligar")}>
      {gira("desligar", "pausa")}Desligar
    </button>
  );
  const bReiniciar = (pri: boolean) => (
    <button key="reiniciar" type="button" className={`btn${pri ? " pri" : ""}`} data-pg="reiniciar" {...esp("reiniciar")} title="Parar e ligar o app de novo" onClick={() => void acao("reiniciar")}>
      {gira("reiniciar", "refresh")}Reiniciar
    </button>
  );
  const botoes = e === "desligado" ? [bLigar] : e === "erro" ? [bReiniciar(true), bDesligar] : [bDesligar, bReiniciar(false)];

  // ---------------------------------------------------------------- a área
  let area;
  if (src)
    area = (
      <div className="pj-moldura">
        <iframe
          ref={quadro}
          className="pj-tela"
          sandbox={SANDBOX}
          allow="clipboard-write"
          referrerPolicy="no-referrer"
          title={`A tela do app ${nome}`}
          src={src}
          onLoad={() => {
            setCarregando(false);
            mandarTema();
          }}
        />
        <div className="pj-carregando" hidden={!carregando}>
          <Ic n="giro" className="st gira" />
          <span>Abrindo o app…</span>
        </div>
      </div>
    );
  else if (docker && !docker.ok)
    area = (
      <div className="pj-vazio pj-erro" data-pg-vazio="docker">
        <span className="pj-icone e-erro">
          <Ic n="xc" />
        </span>
        <h3>{docker.mensagem || "O Docker não está respondendo."}</h3>
        <p>{docker.como || "Abra o Docker Desktop e recarregue esta tela."}</p>
        <div className="pj-vazio-acoes">
          <button type="button" className="btn pri" data-pg="recarregar" onClick={() => void recarregarApps()}>
            <Ic n="refresh" />
            Conferir de novo
          </button>
        </div>
      </div>
    );
  else if (e === "ligando")
    area = (
      <div className="pj-vazio" data-pg-vazio="ligando">
        <span className="pj-icone e-ligando">
          <Ic n="rocket" />
        </span>
        <h3>Ligando o {nome}…</h3>
        <p>Na primeira vez o Docker monta a imagem do app; pode levar um pouco. Se o app caiu, o Docker já está religando.</p>
        <button type="button" className="btn" data-pg="logs" onClick={() => abrirLogs(true)}>
          <Ic n="terminal" />
          Acompanhar nos logs
        </button>
      </div>
    );
  else if (e === "erro")
    area = (
      <div className="pj-vazio pj-erro" data-pg-vazio="erro">
        <span className="pj-icone e-erro">
          <Ic n="xc" />
        </span>
        <h3>O app parou com erro</h3>
        {a.plugin?.erro ? <p className="pj-erro-msg">{String(a.plugin.erro)}</p> : null}
        <div className="pj-erro-log" data-pg-erro-log="" aria-label="As últimas linhas do log" ref={erroLog}>
          {erroLinhas === null ? (
            <span className="suave p">
              <Ic n="giro" className="st gira" /> Lendo as últimas linhas do log…
            </span>
          ) : erroLinhas.length ? (
            erroLinhas.map((l, k) => <LinhaDoLog key={k} l={l} />)
          ) : (
            <span className="suave p">O log está vazio.</span>
          )}
        </div>
        <div className="pj-vazio-acoes">
          <button type="button" className="btn pri" data-pg="reiniciar" disabled={!!pedindo} onClick={() => void acao("reiniciar")}>
            <Ic n="refresh" />
            Reiniciar
          </button>
          <button type="button" className="btn" data-pg="logs" onClick={() => abrirLogs(true)}>
            <Ic n="terminal" />
            Ver todos os logs
          </button>
        </div>
      </div>
    );
  else
    area = (
      <div className="pj-vazio" data-pg-vazio="desligado">
        <span className="pj-icone">
          <Ic n="monitor" />
        </span>
        <h3>Desligado</h3>
        <p>O {nome} está desligado. Ligue para usar: ele roda num container aqui no seu computador.</p>
        <div className="pj-vazio-acoes">
          <button type="button" className="btn pri g" data-pg="ligar" disabled={!!pedindo} onClick={() => void acao("ligar")}>
            <Ic n="play" />
            Ligar
          </button>
        </div>
      </div>
    );

  return (
    <div className="pj" data-plugin={slug}>
      <div className="pj-barra" data-tour="app.plugin.barra">
        <div className="pj-estado" data-tour="app.plugin.estado">
          <span className={`pj-geral e-${g}`} data-pj-geral={g} title={a.plugin?.erro || ""}>
            <Ponto e={g} />
            <b>{ESTADOS[g].nome}</b>
          </span>
          {ss.length > 1 ? (
            <span className="pj-procs" data-pg-servicos="">
              {ss.map((x) => (
                <button
                  key={x.nome}
                  type="button"
                  className={`pj-proc e-${x.estado}`}
                  data-pg-servico={x.nome}
                  data-estado={x.estado}
                  title={`${x.nome}: ${ESTADOS[x.estado].nome}${x.erro ? ` · ${x.erro}` : ""}. Clique para ver os logs dele.`}
                  onClick={() => logsDoServico(x.nome)}
                >
                  <Ponto e={x.estado} />
                  <span>{x.nome}</span>
                  <span className="so-leitor">{ESTADOS[x.estado].nome}</span>
                </button>
              ))}
            </span>
          ) : (
            <span className="p suave">container</span>
          )}
        </div>
        <div className="pj-acoes">
          {botoes}
          <a
            className={`btn${noAr ? "" : " desligado"}`}
            data-pg="abrir"
            {...(noAr && url ? { href: url, target: "_blank", rel: "noopener noreferrer" } : { "aria-disabled": true, tabIndex: -1 })}
            title={noAr ? "Abrir o app numa aba nova" : "O app está desligado"}
          >
            <Ic n="external" />
            <span className="some-640">Abrir em nova aba</span>
          </a>
          <button type="button" className={`btn${logsAbertos ? " on" : ""}`} data-pg="logs" aria-expanded={logsAbertos} aria-controls="pg-logs" onClick={() => abrirLogs(!logsAbertos)}>
            <Ic n="terminal" />
            Logs
          </button>
          <button type="button" className="btn" data-pg="internet" title="Receber pedidos da internet nas rotas públicas do app" onClick={() => setJanela("internet")}>
            <Ic n="globe" />
            <span className="some-640">Internet</span>
          </button>
          <button type="button" className="btn" data-pg="permissoes" title="O que o app pode usar do LifeOS" onClick={() => setJanela("permissoes")}>
            <Ic n="shield" />
            <span className="some-640">Permissões</span>
          </button>
          <button type="button" className="btn" id={`pg-exportar-${slug}`} data-pg="exportar" title="Baixar o app num .zip, com ou sem os dados" aria-haspopup="menu" onClick={(ev) => setExportar(exportar ? null : ev.currentTarget.getBoundingClientRect())}>
            <Ic n="box" />
            <span className="some-640">Exportar</span>
          </button>
          <button type="button" className="btn" data-pg="segredos" title="As chaves de serviços de fora que o app usa" onClick={() => setJanela("segredos")}>
            <Ic n="hex" />
            <span className="some-640">Segredos</span>
          </button>
        </div>
      </div>
      <div className={`pj-palco${logsAbertos ? " com-logs" : ""}`} ref={palco}>
        <div className="pj-area" data-tour="app.plugin.tela">
          {area}
        </div>
        <aside className="pj-logs" id="pg-logs" hidden={!logsAbertos} aria-label="Logs do app">
          {logsAbertos ? (
            <>
              <div className="pj-logs-cab">
                <b>
                  <Ic n="terminal" />
                  Logs
                </b>
                <div className="seg pj-logs-filtro" role="group" aria-label="Serviço">
                  {servicos.length > 1
                    ? [["", "Todos"], ...servicos.map((s) => [s, s])].map(([k, n]) => (
                        <button
                          key={k}
                          type="button"
                          data-pg-filtro={k}
                          className={filtro === k ? "on" : ""}
                          aria-pressed={filtro === k}
                          onClick={() => {
                            setFiltro(k!);
                            setSeguir(true);
                          }}
                        >
                          {n}
                        </button>
                      ))
                    : null}
                </div>
                <button type="button" className="btn-ic nu" data-pg="logs-copiar" title="Copiar as linhas" onClick={copiar}>
                  <Ic n="copy" />
                </button>
                <button type="button" className="btn-ic nu" data-pg="logs-fechar" title="Fechar os logs" onClick={() => abrirLogs(false)}>
                  <Ic n="x" />
                </button>
              </div>
              <div
                className="pj-logs-corpo"
                tabIndex={0}
                ref={corpoLogs}
                onScroll={(ev) => {
                  const c = ev.currentTarget;
                  setSeguir(c.scrollHeight - c.scrollTop - c.clientHeight < 24);
                }}
              >
                <div className="pj-logs-linhas">
                  {linhas === null ? (
                    erroLogs ? (
                      <span className="pj-l err">
                        <span>Não deu para ler os logs: {erroLogs}</span>
                      </span>
                    ) : (
                      <span className="suave p">
                        <Ic n="giro" className="st gira" /> Lendo…
                      </span>
                    )
                  ) : linhas.length ? (
                    linhas.map((l, k) => <LinhaDoLog key={k} l={l} />)
                  ) : (
                    <span className="suave p">Nada por aqui ainda{filtro ? ` no serviço ${filtro}` : ""}.</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn p pj-logs-fim"
                data-pg="logs-fim"
                hidden={seguir}
                onClick={() => {
                  setSeguir(true);
                  const c = corpoLogs.current;
                  if (c) c.scrollTop = c.scrollHeight;
                }}
              >
                <Ic n="chevdown" />
                Ir para o fim
              </button>
            </>
          ) : null}
        </aside>
      </div>
      {janela === "internet" ? <JanelaInternet slug={slug} nome={nome} aoFechar={() => setJanela(null)} /> : null}
      {janela === "permissoes" ? <JanelaPermissoes slug={slug} nome={nome} aoFechar={() => setJanela(null)} /> : null}
      {janela === "segredos" ? <JanelaSegredos slug={slug} nome={nome} aoFechar={() => setJanela(null)} /> : null}
      {exportar ? <MenuExportar slug={slug} nome={nome} ancora={exportar} aoFechar={() => setExportar(null)} /> : null}
    </div>
  );
}
