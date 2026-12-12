import type { HTMLAttributes, ReactNode } from "react";
import { cls } from "./util.ts";

export type CorDoSelo = "neutro" | "marca" | "sucesso" | "atencao" | "perigo" | "feito" | "link";

export interface PropsDoSelo extends HTMLAttributes<HTMLSpanElement> {
  cor?: CorDoSelo;
  icone?: ReactNode;
}

/** A pílula com borda (`.rotulo`): um estado curto ("pronto", "em uso", "desligado"). */
export function Selo({ cor = "neutro", icone, className, children, ...resto }: PropsDoSelo) {
  return (
    <span className={cls("rotulo", cor !== "neutro" && cor, className)} {...resto}>
      {icone}
      {children}
    </span>
  );
}

/** A pílula do número (`.contador`); `marca` é a laranja, para o que pede você. */
export function Contador({ valor, marca, className }: { valor: ReactNode; marca?: boolean; className?: string }) {
  return <span className={cls("contador", marca && "marca", className)}>{valor}</span>;
}
