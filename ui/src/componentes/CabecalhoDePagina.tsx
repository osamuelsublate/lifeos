import type { ReactNode } from "react";

export interface PropsDoCabecalho {
  titulo: ReactNode;
  /** O número em cinza ao lado do título (quantos itens). */
  numero?: ReactNode;
  subtitulo?: ReactNode;
  /** Os botões à direita; a ação principal por último. */
  acoes?: ReactNode;
}

/** O título da página (`.titulo-pag`): 24 px, leve, com as ações à direita. */
export function CabecalhoDePagina({ titulo, numero, subtitulo, acoes }: PropsDoCabecalho) {
  return (
    <header className="titulo-pag">
      <div>
        <h1>
          {titulo}
          {numero !== undefined && numero !== null ? <span className="n"> {numero}</span> : null}
        </h1>
        {subtitulo ? <p className="sub-pag">{subtitulo}</p> : null}
      </div>
      {acoes ? <div className="acoes">{acoes}</div> : null}
    </header>
  );
}
