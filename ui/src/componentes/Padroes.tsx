import type { FormEvent, ReactNode } from "react";
import { Botao } from "./Botao.tsx";
import { cls } from "./util.ts";

/** Lista à esquerda, o item escolhido à direita; vira uma coluna no celular. */
export function ListaEDetalhe({ lista, detalhe, className }: { lista: ReactNode; detalhe: ReactNode; className?: string }) {
  return (
    <div className={cls("lista-e-detalhe", className)}>
      <div>{lista}</div>
      <div>{detalhe}</div>
    </div>
  );
}

export interface PropsDoFormulario {
  titulo?: ReactNode;
  children: ReactNode;
  /** Chamado com o formulário já sem o envio padrão do navegador. */
  aoEnviar: (e: FormEvent<HTMLFormElement>) => void;
  /** O verbo do botão principal (padrão "Salvar"). */
  rotuloDoEnviar?: ReactNode;
  aoCancelar?: () => void;
  enviando?: boolean;
  className?: string;
}

/** Um formulário numa caixa: os campos empilhados e, no pé, Cancelar e a ação principal. */
export function Formulario({ titulo, children, aoEnviar, rotuloDoEnviar = "Salvar", aoCancelar, enviando, className }: PropsDoFormulario) {
  return (
    <form
      className={cls("caixa formulario", className)}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        aoEnviar(e);
      }}
    >
      {titulo ? <div className="caixa-cab">{titulo}</div> : null}
      <div className="caixa-corpo">{children}</div>
      <div className="caixa-pe">
        {aoCancelar ? (
          <Botao variante="nu" onClick={aoCancelar}>
            Cancelar
          </Botao>
        ) : null}
        <Botao type="submit" variante="principal" disabled={enviando}>
          {enviando ? "Salvando…" : rotuloDoEnviar}
        </Botao>
      </div>
    </form>
  );
}

/** A grade de cartões (`.cartoes`): se ajusta à largura, mínimo de 280 px por cartão. */
export function Painel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cls("cartoes", className)}>{children}</div>;
}
