import type { HTMLAttributes, ReactNode } from "react";
import { cls } from "./util.ts";
import { Icone } from "./icones.tsx";

export interface PropsDaFaixa extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  cor?: "neutro" | "marca" | "atencao" | "perigo" | "feito";
  icone?: ReactNode;
  /** Botões à direita. */
  acoes?: ReactNode;
}

/** A faixa de aviso dentro da página (`.aviso`): algo que vale para a tela inteira e fica até resolver. */
export function Faixa({ cor = "neutro", icone, acoes, className, children, ...resto }: PropsDaFaixa) {
  return (
    <div className={cls("aviso", cor !== "neutro" && cor, className)} role={cor === "perigo" ? "alert" : "status"} {...resto}>
      {icone ?? <Icone nome="info" />}
      <div>{children}</div>
      {acoes ? <div className="acoes">{acoes}</div> : null}
    </div>
  );
}
