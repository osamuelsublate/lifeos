import type { HTMLAttributes, MouseEventHandler, ReactNode } from "react";
import { cls } from "./util.ts";

export interface PropsDaLista extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** O cabeçalho cinza da caixa (`.caixa-cab`). */
  titulo?: ReactNode;
  /** O que fica à direita do cabeçalho (um contador, um botão). */
  acoes?: ReactNode;
}

/** A lista do LifeOS: uma caixa com borda (`.caixa`) e um `ItemDaLista` por linha. */
export function Lista({ titulo, acoes, className, children, ...resto }: PropsDaLista) {
  return (
    <div className={cls("caixa", className)} {...resto}>
      {titulo || acoes ? (
        <div className="caixa-cab">
          <span className="tit">{titulo}</span>
          {acoes ? <span className="direita linha-flex">{acoes}</span> : null}
        </div>
      ) : null}
      <ul role="list" className="lista-itens">{children}</ul>
    </div>
  );
}

export interface PropsDoItem {
  titulo: ReactNode;
  meta?: ReactNode;
  /** O ícone à esquerda. */
  inicio?: ReactNode;
  /** O que fica à direita (hora, rótulo, botão). */
  fim?: ReactNode;
  /** Selecionado: a faixa da marca. */
  ativo?: boolean;
  compacto?: boolean;
  aoClicar?: MouseEventHandler<HTMLButtonElement>;
  className?: string;
}

export function ItemDaLista({ titulo, meta, inicio, fim, ativo, compacto, aoClicar, className }: PropsDoItem) {
  const classe = cls("item", compacto && "compacto", ativo && "on", className);
  const dentro = (
    <>
      {inicio ? <span className="lead">{inicio}</span> : null}
      <span className="corpo">
        <span className="tit">{titulo}</span>
        {meta ? <span className="meta">{meta}</span> : null}
      </span>
      {fim ? <span className="fim">{fim}</span> : null}
    </>
  );
  return (
    <li>
      {aoClicar ? (
        <button type="button" className={classe} aria-current={ativo ? "true" : undefined} onClick={aoClicar}>
          {dentro}
        </button>
      ) : (
        <div className={classe}>{dentro}</div>
      )}
    </li>
  );
}
