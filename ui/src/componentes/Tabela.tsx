import type { ReactNode } from "react";
import { cls } from "./util.ts";

export interface ColunaDaTabela<L> {
  chave: string;
  titulo: ReactNode;
  /** `num` alinha à direita com algarismos de mesma largura (valores, quantidades). */
  alinhar?: "esquerda" | "centro" | "num";
  /** Como mostrar a célula; sem, `linha[chave]`. */
  celula?: (linha: L) => ReactNode;
}

export interface PropsDaTabela<L> {
  colunas: readonly ColunaDaTabela<L>[];
  linhas: readonly L[];
  /** A chave de cada linha (padrão: o índice). */
  chaveDaLinha?: (linha: L, i: number) => string | number;
  /** O texto quando não há linhas. */
  vazio?: ReactNode;
  /** Descreve a tabela para leitores de tela. */
  legenda?: ReactNode;
  className?: string;
}

const ALINHAR = { esquerda: undefined, centro: "centro", num: "num" } as const;

/** A tabela do LifeOS: cabeçalho cinza, linhas com divisória sutil, rola na horizontal quando não cabe. */
export function Tabela<L>({ colunas, linhas, chaveDaLinha, vazio = "Nada por aqui ainda.", legenda, className }: PropsDaTabela<L>) {
  return (
    <div className={cls("tabela-caixa", className)}>
      <table className="tabela">
        {legenda ? <caption className="so-leitor">{legenda}</caption> : null}
        <thead>
          <tr>
            {colunas.map((c) => (
              <th key={c.chave} scope="col" className={ALINHAR[c.alinhar ?? "esquerda"]}>{c.titulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.length === 0 ? (
            <tr>
              <td className="vazia" colSpan={colunas.length}>{vazio}</td>
            </tr>
          ) : (
            linhas.map((l, i) => (
              <tr key={chaveDaLinha ? chaveDaLinha(l, i) : i}>
                {colunas.map((c) => (
                  <td key={c.chave} className={ALINHAR[c.alinhar ?? "esquerda"]}>
                    {c.celula ? c.celula(l) : ((l as Record<string, ReactNode>)[c.chave] ?? null)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
