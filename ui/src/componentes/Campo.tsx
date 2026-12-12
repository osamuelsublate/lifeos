import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cls } from "./util.ts";

interface Rotulado {
  /** O nome do campo, sempre visível (nada de só placeholder). */
  rotulo?: ReactNode;
  /** Uma linha de ajuda embaixo. */
  dica?: ReactNode;
  /** A mensagem de erro, que diz o que fazer ("Escreva um nome."). */
  erro?: ReactNode;
}

function Grupo({ id, rotulo, dica, erro, className, children }: Rotulado & { id: string; className?: string | undefined; children: ReactNode }) {
  return (
    <div className={cls("grupo-campo", erro ? "com-erro" : null, className)}>
      {rotulo ? <label htmlFor={id}>{rotulo}</label> : null}
      {children}
      {dica && !erro ? <p className="dica" id={`${id}-dica`}>{dica}</p> : null}
      {erro ? <p className="erro-campo" id={`${id}-erro`} role="alert">{erro}</p> : null}
    </div>
  );
}

const descritoPor = (id: string, dica: unknown, erro: unknown) => (erro ? `${id}-erro` : dica ? `${id}-dica` : undefined);

export interface PropsDoCampo extends Rotulado, InputHTMLAttributes<HTMLInputElement> {
  /** Com ícone, vira o campo de busca do LifeOS (`.campo`); sem, a entrada de largura total (`.entrada`). */
  icone?: ReactNode;
}

export function Campo({ rotulo, dica, erro, icone, className, id, ...resto }: PropsDoCampo) {
  const gerado = useId();
  const i = id ?? gerado;
  const aria = { "aria-invalid": erro ? true : undefined, "aria-describedby": descritoPor(i, dica, erro) };
  return (
    <Grupo id={i} rotulo={rotulo} dica={dica} erro={erro} className={className}>
      {icone ? (
        <div className="campo">
          {icone}
          <input id={i} {...aria} {...resto} />
        </div>
      ) : (
        <input id={i} className="entrada" {...aria} {...resto} />
      )}
    </Grupo>
  );
}

export interface PropsDaAreaDeTexto extends Rotulado, TextareaHTMLAttributes<HTMLTextAreaElement> {}

export function AreaDeTexto({ rotulo, dica, erro, className, id, ...resto }: PropsDaAreaDeTexto) {
  const gerado = useId();
  const i = id ?? gerado;
  return (
    <Grupo id={i} rotulo={rotulo} dica={dica} erro={erro} className={className}>
      <textarea id={i} className="entrada" aria-invalid={erro ? true : undefined} aria-describedby={descritoPor(i, dica, erro)} {...resto} />
    </Grupo>
  );
}

export type OpcaoDoSeletor = string | { valor: string; rotulo: ReactNode; desligada?: boolean };

export interface PropsDoSeletor extends Rotulado, SelectHTMLAttributes<HTMLSelectElement> {
  opcoes: readonly OpcaoDoSeletor[];
}

export function Seletor({ rotulo, dica, erro, opcoes, className, id, ...resto }: PropsDoSeletor) {
  const gerado = useId();
  const i = id ?? gerado;
  return (
    <Grupo id={i} rotulo={rotulo} dica={dica} erro={erro} className={className}>
      <select id={i} className="entrada" aria-invalid={erro ? true : undefined} aria-describedby={descritoPor(i, dica, erro)} {...resto}>
        {opcoes.map((o) =>
          typeof o === "string" ? (
            <option key={o} value={o}>{o}</option>
          ) : (
            <option key={o.valor} value={o.valor} disabled={o.desligada}>{o.rotulo}</option>
          ),
        )}
      </select>
    </Grupo>
  );
}

export interface PropsDaCaixa extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  rotulo: ReactNode;
}

/** A caixa de marcar (checkbox), na cor da marca. */
export function Caixa({ rotulo, className, disabled, ...resto }: PropsDaCaixa) {
  return (
    <label className={cls("marcar", disabled ? "desligada" : null, className)}>
      <input type="checkbox" disabled={disabled} {...resto} />
      <span>{rotulo}</span>
    </label>
  );
}
