// O Docker ausente, parado ou sem permissão (onda 8.1, as mensagens da 8.2): a ponte diz o que houve (`mensagem`) e o
// que fazer (`como`); a casca mostra os dois, com o comando do "como" à parte para copiar e o "Conferir de novo".
import { useAvisos } from "@lifeos/ui";
import { useState } from "react";
import { Ic } from "../../icones.tsx";
import { listaDeApps, recarregarApps } from "./dados.ts";
import { comandoDoComo } from "./docker-como.ts";

const MENSAGEM = "O Docker não está respondendo.";
const COMO = "Abra o Docker Desktop, espere ele ficar pronto e recarregue esta tela.";

/** O "como" por extenso e, à parte, o comando com o botão de copiar. */
export function ComoDoDocker({ como }: { como: string }) {
  const avisar = useAvisos();
  const cmd = comandoDoComo(como);
  return (
    <div className="dk-como">
      <p className="p" data-docker-como="">
        {como}
      </p>
      {cmd ? (
        <div className="dk-cmd">
          <code>{cmd}</code>
          <button
            type="button"
            className="btn-ic nu"
            aria-label={`Copiar o comando ${cmd}`}
            title="Copiar o comando"
            onClick={() => {
              const nao = () => avisar("Não deu para copiar: selecione o comando e copie.", { erro: true, duracao: 4000 });
              if (navigator.clipboard?.writeText) navigator.clipboard.writeText(cmd).then(() => avisar("Comando copiado"), nao);
              else nao();
            }}
          >
            <Ic n="copy" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** O botão que pergunta ao Docker de novo (relê a lista dos apps e o estado do Docker). */
export function ConferirDeNovo({ principal = false }: { principal?: boolean }) {
  const [lendo, setLendo] = useState(false);
  return (
    <button
      type="button"
      className={principal ? "btn pri" : "btn"}
      data-pg="recarregar"
      disabled={lendo}
      aria-busy={lendo || undefined}
      onClick={async () => {
        setLendo(true);
        try {
          await recarregarApps();
        } finally {
          setLendo(false);
        }
      }}
    >
      <Ic n={lendo ? "giro" : "refresh"} className={lendo ? "st gira" : undefined} />
      {lendo ? "Conferindo…" : "Conferir de novo"}
    </button>
  );
}

/** A faixa de Apps quando o Docker não responde: o que houve, o que fazer e o "Conferir de novo". */
export function AvisoDoDocker() {
  const d = listaDeApps.docker;
  if (!d || d.ok) return null;
  return (
    <div className="aviso perigo dk-faixa" data-docker="parado" role="alert">
      <Ic n="info" className="st perigo" />
      <div className="dk-texto">
        <b data-docker-mensagem="">{d.mensagem || MENSAGEM}</b>
        <ComoDoDocker como={d.como || COMO} />
      </div>
      <div className="acoes">
        <ConferirDeNovo />
      </div>
    </div>
  );
}

/** A tela do app quando o Docker não responde (no lugar do iframe). */
export function TelaSemDocker() {
  const d = listaDeApps.docker;
  return (
    <div className="pj-vazio pj-erro" data-pg-vazio="docker" role="alert">
      <span className="pj-icone e-erro">
        <Ic n="xc" />
      </span>
      <h3>{d?.mensagem || MENSAGEM}</h3>
      <ComoDoDocker como={d?.como || COMO} />
      <div className="pj-vazio-acoes">
        <ConferirDeNovo principal />
      </div>
    </div>
  );
}
