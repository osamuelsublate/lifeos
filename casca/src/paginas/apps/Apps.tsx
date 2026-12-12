// Apps (paginas/apps.js, da casca antiga em React): só o que é personalizado. A lista em três formatos (ícones, lista,
// cartões) com o estado de cada app, o alfinete do menu principal, Novo app (abre o `/spec-plan` no chat), Importar,
// a ajuda "?" e os apps de exemplo. A tela de cada app fica em App.tsx.
import { useAvisos } from "@lifeos/ui";
import { useState, useSyncExternalStore } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { Ic } from "../../icones.tsx";
import { loja } from "../../loja.ts";
import { ponte } from "../../ponte.ts";
import { ESTADOS, estadoGeralDoPlugin, fixados, fixar, instalarPlugin, listaDeApps, textoDoPlanejamento, type App, type EstadoGeral } from "./dados.ts";
import { AjudaDosApps, JanelaImportar } from "./Janelas.tsx";

const VISTAS: Array<[string, string, string]> = [
  ["icones", "grid", "Só ícone e nome"],
  ["lista", "list", "Lista"],
  ["cartoes", "dash", "Cartões"],
];
const lerVista = () => {
  try {
    const v = localStorage.getItem("lifeos-apps-vista");
    return VISTAS.some(([k]) => k === v) ? (v as string) : "cartoes";
  } catch {
    return "cartoes";
  }
};
const sem = (s: string) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
const DOMINIOS: Record<string, string> = { financas: "Finanças", saude: "Saúde", casa: "Casa", trabalho: "Trabalho", pessoas: "Pessoas", estudos: "Estudos", lazer: "Lazer" };

/** A porta de entrada de todo app novo (onda 4.1): o chat já com `/spec-plan`. */
export const novoAppPeloChat = (nome = "") => chatUi.abrir(`/spec-plan ${nome}`.trimEnd() + " ");

// o estado de um app de projeto (o Criativos), pelos processos
function estadoDoProjeto(p: any): EstadoGeral {
  const es = (Array.isArray(p?.processos) ? p.processos : []).filter((x: any) => x && typeof x.nome === "string").map((x: any) => (["ligado", "ligando", "desligado", "erro"].includes(x.estado) ? x.estado : "desligado"));
  if (!es.length) return "desligado";
  if (es.includes("erro")) return "erro";
  if (es.includes("ligando")) return "ligando";
  if (es.every((e: string) => e === "ligado")) return "ligado";
  if (es.every((e: string) => e === "desligado")) return "desligado";
  return "parcial";
}
export function PontoDaLista({ e, plugin }: { e: EstadoGeral; plugin?: boolean }) {
  const n = ESTADOS[e].nome;
  return (
    <span className={`pj-ponto-lista e-${e}`} title={n} {...(plugin ? { "data-plugin-estado": e } : { "data-pj-estado": e })}>
      <i className={`pj-ponto e-${e}`} aria-hidden="true" />
      <span className="so-leitor">{n}</span>
    </span>
  );
}
function Pilula({ a }: { a: App }) {
  if (!a.categoria) return null;
  const d = sem(a.categoria);
  return DOMINIOS[d] ? <span className={`dom ${d}`}>{DOMINIOS[d]}</span> : <span className="rotulo">{a.categoria}</span>;
}
export function AvisoDoDocker() {
  const d = listaDeApps.docker;
  if (!d || d.ok) return null;
  return (
    <div className="aviso perigo" data-docker="parado" role="status">
      <Ic n="info" className="st perigo" />
      <div>
        <b>{d.mensagem || "O Docker não está respondendo."}</b>
        <div className="p suave">{d.como || "Abra o Docker Desktop e recarregue esta tela."}</div>
      </div>
    </div>
  );
}

export function Apps() {
  useSyncExternalStore(listaDeApps.assinar, () => listaDeApps.versao);
  useSyncExternalStore(
    (f) => loja.em("muda", f),
    () => loja.versao,
  );
  const avisar = useAvisos();
  const [vista, setVista] = useState(lerVista);
  const [ajuda, setAjuda] = useState(false);
  const [importar, setImportar] = useState(false);
  const [instalando, setInstalando] = useState<string | null>(null);

  const apps = listaDeApps.apps;
  const fx = fixados();
  const trocarVista = (v: string) => {
    setVista(v);
    try {
      localStorage.setItem("lifeos-apps-vista", v);
    } catch {
      /* vale só nesta visita */
    }
  };
  const alfinete = (a: App, k: number) => {
    const on = fx.includes(a.id);
    return (
      <button
        className={`btn-ic nu apps-fixar ${on ? "on" : ""}`}
        data-tour={k === 0 ? "apps.fixar" : undefined}
        data-fixar={a.id}
        aria-pressed={on}
        title={on ? "Tirar do menu principal" : "Fixar no menu principal"}
        onClick={() => {
          void fixar(a.id, !on, (err) => avisar(`Não deu para guardar os apps fixados: ${err.message}`, { erro: true, duracao: 5000 }));
          avisar(on ? "Tirado do menu principal. O app continua aqui em Apps." : `${a.nome} agora fica no menu principal.`);
        }}
      >
        <Ic n="pin" />
      </button>
    );
  };
  const item = (a: App, k: number) => {
    const href = `#/apps/${encodeURIComponent(a.id)}`;
    const novo = a.novo ? <span className="rotulo marca">novo</span> : null;
    const tr = k === 0 ? "apps.cartao" : undefined;
    const ponto = a.plugin ? <PontoDaLista e={estadoGeralDoPlugin(a)} plugin /> : a.projeto ? <PontoDaLista e={estadoDoProjeto(a.projeto)} /> : null;
    const principal = a.projeto ? (a.projeto.processos || []).find((x: any) => x?.principal) || (a.projeto.processos || [])[0] : null;
    const vivo = a.planejamento
      ? textoDoPlanejamento(a)
      : a.plugin
        ? `${ESTADOS[estadoGeralDoPlugin(a)].nome} · container`
        : a.projeto
          ? `${ESTADOS[estadoDoProjeto(a.projeto)].nome}${principal?.porta ? ` · porta ${principal.porta}` : ""}`
          : a.notas !== null && a.notas !== undefined
            ? `${a.notas} ${a.notas === 1 ? "nota" : "notas"} em ${a.pasta || a.id + "/"}`
            : "";
    if (vista === "icones")
      return (
        <div key={a.id} className="apps-item" data-tour={tr}>
          <a className="apps-abrir" href={href} title={a.desc}>
            <span className="apps-ic g">
              <Ic n={a.ic} />
              {ponto}
            </span>
            <b>{a.nome}</b>
          </a>
          {alfinete(a, k)}
        </div>
      );
    if (vista === "lista")
      return (
        <div key={a.id} className="apps-item" data-tour={tr}>
          <a className="apps-abrir" href={href}>
            <span className="apps-ic">
              <Ic n={a.ic} />
            </span>
            <span className="apps-n">
              <b>{a.nome}</b>
              {ponto}
              {novo}
            </span>
            <span className="apps-d suave">{a.desc}</span>
            <span className="apps-v">{vivo}</span>
            <span className="apps-s p fraco">
              {a.projeto
                ? null
                : a.skills.map((x) => (
                    <code key={x} style={{ marginRight: 4 }}>
                      {x}
                    </code>
                  ))}
            </span>
            <Pilula a={a} />
          </a>
          {alfinete(a, k)}
        </div>
      );
    return (
      <div key={a.id} className="apps-item" data-tour={tr} data-plugin-app={a.plugin ? a.id : undefined}>
        <a className="apps-abrir" href={href}>
          <span className="apps-topo">
            <span className="apps-ic">
              <Ic n={a.ic} />
            </span>
            <b>{a.nome}</b>
            {ponto}
            {novo}
          </span>
          <span className="apps-cat">
            {a.planejamento ? (
              <span className="rotulo" data-planejamento="">
                {textoDoPlanejamento(a)}
              </span>
            ) : a.plugin ? (
              <span className="rotulo">{ESTADOS[estadoGeralDoPlugin(a)].nome}</span>
            ) : (
              <Pilula a={a} />
            )}
          </span>
          <span className="apps-desc suave">{a.desc}</span>
        </a>
        {alfinete(a, k)}
      </div>
    );
  };
  const instalar = async (slug: string) => {
    const nome = slug === "exemplo" ? "o app de exemplo" : 'o "Exemplo com worker"';
    setInstalando(slug);
    try {
      await instalarPlugin(slug);
      avisar(
        <>
          Instalando {nome}: ele fica <b>Ligado</b> em alguns segundos.
        </>,
      );
    } catch (err: any) {
      avisar(`${nome[0]!.toUpperCase()}${nome.slice(1)} não foi instalado: ${err?.message}`, { erro: true, duracao: 8000 });
    } finally {
      setInstalando(null);
    }
  };
  const inv = listaDeApps.invalidos;
  return (
    <div className="pagina tela-cheia">
      <div className="titulo-pag">
        <div data-tour="apps.titulo">
          <h1>Apps</h1>
          <p className="suave apps-intro">
            App é para o que é <b>seu</b>: uma parte da sua vida que merece uma tela feita sob medida.
          </p>
        </div>
        <div className="acoes">
          <div className="seg" id="ap-vista" role="group" aria-label="Formato da lista" data-tour="apps.vista">
            {VISTAS.map(([k, ic, t]) => (
              <button key={k} data-v={k} title={t} className={vista === k ? "on" : undefined} aria-pressed={vista === k} onClick={() => trocarVista(k)}>
                <Ic n={ic} />
              </button>
            ))}
          </div>
          <button className="btn-ic" id="ap-ajuda" data-tour="apps.anatomia" title="Do que um app é feito" onClick={() => setAjuda(true)}>
            <Ic n="ajuda" />
          </button>
          {ponte.ligada ? (
            <button className="btn" id="ap-importar" data-tour="apps.importar" title="Instalar um app de um .zip, de uma pasta ou de um repositório git" onClick={() => setImportar(true)}>
              <Ic n="fileup" />
              <span className="some-640">Importar</span>
            </button>
          ) : null}
          <button className="btn pri" id="ap-novo" data-tour="apps.novo" onClick={() => novoAppPeloChat()}>
            <Ic n="plus" />
            Novo app
          </button>
        </div>
      </div>
      <div className="pilha g">
        <section data-tour="apps.instalados">
          <div className="sec-tit">
            Seus apps <span className="contador" id="ap-conta">{apps.length}</span>
          </div>
          <div id="ap-docker" style={{ marginBottom: 12 }}>
            <AvisoDoDocker />
          </div>
          <div id="ap-grade" className={`apps-lista v-${vista}`}>
            {apps.map(item)}
            {vista === "icones" ? (
              <button className="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo="" title="Novo app" onClick={() => novoAppPeloChat()}>
                <span className="apps-ic g">
                  <Ic n="plus" />
                </span>
                <b>Novo app</b>
              </button>
            ) : (
              <button className="apps-item apps-novo" data-tour="apps.novo-cartao" data-novo="" onClick={() => novoAppPeloChat()}>
                <Ic n="plus" />
                <b>Novo app</b>
                {vista === "lista" ? <span className="p suave">O Claude faz a entrevista no chat e escreve a especificação e o plano do app.</span> : null}
              </button>
            )}
          </div>
          <div id="ap-invalidos">
            {inv.length ? (
              <div className="aviso atencao" style={{ marginTop: 12 }}>
                <Ic n="info" className="st atencao" />
                <div>
                  <b>{inv.length === 1 ? "Um manifesto não abriu" : `${inv.length} manifestos não abriram`}</b>
                  {inv.map((x) => (
                    <div key={x.slug} className="p suave">
                      <code>{x.tipo === "plugin" ? `~/lifeos-apps/${x.slug}/lifeos-app.json` : `.lifeos/apps/${x.slug}/app.yaml`}</code>: {(x.motivos || []).slice(0, 3).join("; ")}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <div style={{ marginTop: 12 }}>
            {ponte.ligada && listaDeApps.lido && !apps.some((a) => a.id === "exemplo") ? (
              <button className="btn" id="ap-exemplo" data-tour="apps.exemplo" disabled={instalando === "exemplo"} title="Instala um app mínimo no padrão novo: uma página e uma API, num container do Docker" onClick={() => void instalar("exemplo")}>
                <Ic n="plus" />
                Instalar o app de exemplo
              </button>
            ) : null}{" "}
            {ponte.ligada && listaDeApps.lido && !apps.some((a) => a.id === "exemplo-worker") ? (
              <button className="btn" id="ap-exemplo-worker" disabled={instalando === "exemplo-worker"} title="Instala o exemplo de guarda-chuva: uma API, um worker e uma fila, cada um num container" onClick={() => void instalar("exemplo-worker")}>
                <Ic n="plus" />
                Instalar o "Exemplo com worker"
              </button>
            ) : null}
          </div>
        </section>
      </div>
      <AjudaDosApps aberta={ajuda} aoFechar={() => setAjuda(false)} />
      {importar ? <JanelaImportar aoFechar={() => setImportar(false)} /> : null}
    </div>
  );
}
