import type { ReactNode } from "react";
import { Botao } from "./Botao.tsx";
import { Icone } from "./icones.tsx";

export interface PropsDoVazio {
  titulo?: ReactNode;
  children?: ReactNode;
  icone?: ReactNode;
  /** O próximo passo ("Criar o primeiro item"). */
  acao?: ReactNode;
}

/** Não há nada ainda: diz o que é a tela e qual o primeiro passo. */
export function Vazio({ titulo = "Nada por aqui ainda", children, icone, acao }: PropsDoVazio) {
  return (
    <div className="vazio">
      {icone ?? <Icone nome="inbox" />}
      <h3>{titulo}</h3>
      {children ? <p>{children}</p> : null}
      {acao ? <div className="acoes">{acao}</div> : null}
    </div>
  );
}

/** Esperando os dados: o giro na cor da marca e uma frase curta. */
export function Carregando({ children = "Carregando…" }: { children?: ReactNode }) {
  return (
    <div className="vazio carregando" role="status" aria-live="polite">
      <Icone nome="giro" className="st gira" />
      <p>{children}</p>
    </div>
  );
}

export interface PropsDoErro {
  titulo?: ReactNode;
  /** O que deu errado e o que fazer, em pt-BR simples. */
  children?: ReactNode;
  /** Mostra o botão "Tentar de novo". */
  aoTentarDeNovo?: () => void;
}

/** Deu errado: o que houve e o botão "Tentar de novo". */
export function Erro({ titulo = "Não deu para carregar", children, aoTentarDeNovo }: PropsDoErro) {
  return (
    <div className="vazio erro" role="alert">
      <Icone nome="xc" />
      <h3>{titulo}</h3>
      {children ? <p>{children}</p> : null}
      {aoTentarDeNovo ? (
        <div className="acoes">
          <Botao icone={<Icone nome="refresh" />} onClick={aoTentarDeNovo}>
            Tentar de novo
          </Botao>
        </div>
      ) : null}
    </div>
  );
}
