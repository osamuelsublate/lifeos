// A área Apps na casca nova (onda 7.2): `apps` é a lista (Apps.tsx) e `apps/<slug>` a tela de um app. Nesta onda a
// tela nova é a do app plugin (o container, Plugin.tsx) e a do app em planejamento ou construção (o plano e
// "Construir a próxima onda"); os apps de notas e de projeto (o Criativos) continuam abrindo pela compatibilidade:
// `casaApps` devolve `false` para eles e a casca abre a página antiga.
import { useEffect, useState, useSyncExternalStore } from "react";
import { chatUi } from "../../chat/Chat.tsx";
import { Ic } from "../../icones.tsx";
import { ponte } from "../../ponte.ts";
import type { PropsDaArea } from "../../rotas.ts";
import { markdownDaEntrega } from "../entregas/comum.tsx";
import { Apps, novoAppPeloChat } from "./Apps.tsx";
import { listaDeApps, type App } from "./dados.ts";
import { TelaDoPlugin } from "./Plugin.tsx";

const slugDe = (caminho: string) => {
  const m = /^apps\/([^/]+)$/.exec(caminho);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]!);
  } catch {
    return m[1]!;
  }
};
/** A área nova cuida da lista, dos apps plugin, dos em planejamento e do endereço que não é de app nenhum. */
export function casaApps(caminho: string): boolean {
  if (caminho === "apps") return true;
  const slug = slugDe(caminho);
  if (!slug) return false;
  if (!listaDeApps.lido) return true; // a lista ainda não chegou: a tela nova espera (e devolve à antiga, se for o caso)
  const a = listaDeApps.app(slug);
  return !a || !!a.plugin || !!a.planejamento;
}

/** A construção onda a onda (onda 4.2): o chat com `/construir-app <slug>`. */
const construirPeloChat = (slug: string) => chatUi.abrir(`/construir-app ${slug}`);
function BotaoConstruir({ onda, pri = true, slug }: { onda: string; pri?: boolean; slug: string }) {
  return (
    <button className={`btn${pri ? " pri" : ""}`} type="button" data-construir="" data-tour="app.construir" onClick={() => construirPeloChat(slug)}>
      <Ic n="sparkle" />
      Construir a próxima onda{" "}
      <span className="n" data-onda="">
        · {onda}
      </span>
    </button>
  );
}
const NOMES_DAS_ETAPAS = ["O que o app faz", "Quem usa", "Telas e ações", "Como o app fica", "O que o app guarda", "Arquitetura", "Plano de construção"];

function Planejamento({ a }: { a: App }) {
  const { etapa, plano, onda } = a.planejamento!;
  const [corpo, setCorpo] = useState<{ html?: string; texto?: string }>({ texto: plano ? "Carregando o plano…" : "O plano aparece aqui quando a entrevista chegar na etapa 7." });
  useEffect(() => {
    if (!plano || !ponte.ligada) return;
    let vivo = true;
    ponte.get(`/api/apps/${encodeURIComponent(a.id)}/plano`).then(
      (r) => vivo && setCorpo(r?.indice ? { html: markdownDaEntrega(r.indice) } : { texto: "O plano ainda não foi escrito." }),
      (e) => vivo && setCorpo({ texto: `Não deu para ler o plano: ${e.message}` }),
    );
    return () => {
      vivo = false;
    };
  }, [a.id, plano]);
  const onde = plano
    ? onda
      ? `O plano está pronto: o próximo passo é construir, começando pela onda ${onda}.`
      : "O plano está pronto, mas não diz a onda ativa: peça ao Claude para ajustar o plano."
    : `A entrevista parou na etapa ${etapa} de 7: ${NOMES_DAS_ETAPAS[etapa - 1] || ""}.`;
  return (
    <>
      <div className="titulo-pag">
        <div data-tour="app.titulo">
          <h1>
            <Ic n={a.ic || "apps"} /> {a.nome}{" "}
            <span className="rotulo" data-planejamento="">
              em planejamento
            </span>
          </h1>
          <p className="suave">{a.desc}</p>
        </div>
      </div>
      <div className="pilha g">
        <section className="caixa" data-tour="app.planejamento">
          <div className="caixa-corpo pilha">
            <p>{onde}</p>
            <div className="acoes">
              {plano && onda ? <BotaoConstruir onda={onda} slug={a.id} /> : null}
              <button className={`btn${plano ? "" : " pri"}`} type="button" data-continuar="" onClick={() => novoAppPeloChat(a.nome)}>
                <Ic n="sparkle" />
                {plano ? "Ajustar o plano com o Claude" : "Continuar a entrevista"}
              </button>
            </div>
          </div>
        </section>
        <section className="caixa" data-tour="app.plano" id="ap-plano">
          <div className="caixa-cab">Plano de construção</div>
          {corpo.html ? (
            <div className="caixa-corpo mem-md" id="ap-plano-corpo" dangerouslySetInnerHTML={{ __html: corpo.html }} />
          ) : (
            <div className="caixa-corpo mem-md" id="ap-plano-corpo">
              <p className="suave">{corpo.texto}</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/** O app plugin: o título (com "Construir a próxima onda", se o plano tem onda ativa) e a barra com o app. */
function Plugin({ a }: { a: App }) {
  const [onda, setOnda] = useState<string | null>(null);
  useEffect(() => {
    if (!ponte.ligada) return;
    let vivo = true;
    ponte.get(`/api/apps/${encodeURIComponent(a.id)}/plano`).then(
      (r) => vivo && setOnda(r?.onda || null),
      () => {}, // sem plano: um app pronto (o de exemplo dá 404)
    );
    return () => {
      vivo = false;
    };
  }, [a.id]);
  return (
    <>
      <div className="titulo-pag ap-vista-titulo pj-titulo">
        <div data-tour="app.titulo">
          <h1>
            <Ic n={a.ic || "apps"} /> {a.nome}
          </h1>
          <p className="suave">{a.desc}</p>
        </div>
        {onda ? (
          <div className="acoes">
            <BotaoConstruir onda={onda} pri={false} slug={a.id} />
          </div>
        ) : null}
      </div>
      <div className="pj-raiz">
        <TelaDoPlugin app={a} />
      </div>
    </>
  );
}

export function AreaApps({ caminho, aoTitulo }: PropsDaArea) {
  useSyncExternalStore(listaDeApps.assinar, () => listaDeApps.versao);
  const slug = slugDe(caminho);
  const a = slug ? listaDeApps.app(slug) : null;
  useEffect(() => aoTitulo([...(slug ? [a?.nome || slug] : []), "Apps", "LifeOS"].join(" · ")), [slug, a?.nome, aoTitulo]);
  if (!slug) return <Apps />;
  if (!listaDeApps.lido)
    return (
      <div className="pagina tela-cheia">
        <div className="caixa">
          <div className="vazio">
            <p>Carregando o app…</p>
          </div>
        </div>
      </div>
    );
  if (!a)
    return (
      <div className="pagina tela-cheia">
        <div className="caixa" data-tour="app.naoexiste">
          <div className="vazio">
            <Ic n="apps" />
            <h3>Esse app não existe</h3>
            <p>Ele pode ter sido tirado. Os seus apps estão em Apps.</p>
            <a className="btn" href="#/apps">
              Ver os apps
            </a>
          </div>
        </div>
      </div>
    );
  return (
    <div className={`pagina tela-cheia${a.plugin ? " pj-pagina" : ""}`} key={a.id}>
      {a.planejamento ? <Planejamento a={a} /> : a.plugin ? <Plugin a={a} /> : null}
    </div>
  );
}
