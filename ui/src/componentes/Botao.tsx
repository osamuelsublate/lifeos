import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cls } from "./util.ts";

export type VarianteDoBotao = "padrao" | "principal" | "ok" | "perigo" | "nu";
export type TamanhoDoBotao = "pequeno" | "normal" | "grande";

export interface PropsDoBotao extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `principal` é a ação da tela (uma só); `ok` confirma; `perigo` apaga ou desfaz; `nu` é o botão sem moldura. */
  variante?: VarianteDoBotao;
  tamanho?: TamanhoDoBotao;
  icone?: ReactNode;
}

const VARIANTE: Record<VarianteDoBotao, string> = { padrao: "", principal: "pri", ok: "ok", perigo: "perigo", nu: "nu" };
const TAMANHO: Record<TamanhoDoBotao, string> = { pequeno: "p", normal: "", grande: "g" };

/** O botão do LifeOS (`.btn`): 32 px; pequeno 28, grande 40. O texto é um verbo ("Salvar", "Criar tarefa"). */
export function Botao({ variante = "padrao", tamanho = "normal", icone, className, type = "button", children, ...resto }: PropsDoBotao) {
  return (
    <button type={type} className={cls("btn", VARIANTE[variante], TAMANHO[tamanho], className)} {...resto}>
      {icone}
      {children}
    </button>
  );
}
