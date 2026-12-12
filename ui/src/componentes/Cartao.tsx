import type { HTMLAttributes, ReactNode } from "react";
import { cls } from "./util.ts";

export interface PropsDoCartao extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  titulo?: ReactNode;
  icone?: ReactNode;
  /** A linha de baixo, em cinza (datas, contagens). */
  meta?: ReactNode;
}

/** O cartão de grade (`.cartao`): um título em azul, um texto curto e a meta. Vai dentro de um `Painel`. */
export function Cartao({ titulo, icone, meta, className, children, ...resto }: PropsDoCartao) {
  return (
    <article className={cls("cartao", className)} {...resto}>
      {titulo ? (
        <h3 className="tit">
          {icone}
          {titulo}
        </h3>
      ) : null}
      {typeof children === "string" ? <p>{children}</p> : children}
      {meta ? <div className="meta">{meta}</div> : null}
    </article>
  );
}
