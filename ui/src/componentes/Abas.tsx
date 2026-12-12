import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { Contador } from "./Selo.tsx";

export interface Aba {
  id: string;
  rotulo: ReactNode;
  contador?: number;
}

export interface PropsDasAbas {
  abas: readonly Aba[];
  /** A aba aberta (controlada); sem, as abas guardam sozinhas, começando pela primeira. */
  ativa?: string;
  aoTrocar?: (id: string) => void;
  /** O conteúdo de cada aba; sem, só a linha de abas. */
  children?: (id: string) => ReactNode;
  rotulo?: string;
}

/** As abas dentro de uma página (`.abas.internas`): o traço da marca embaixo da aberta; setas trocam pelo teclado. */
export function Abas({ abas, ativa, aoTrocar, children, rotulo = "Seções" }: PropsDasAbas) {
  const [interna, setInterna] = useState(abas[0]?.id ?? "");
  const atual = ativa ?? interna;
  const base = useId();
  const trocar = (id: string) => {
    if (ativa === undefined) setInterna(id);
    aoTrocar?.(id);
  };
  const teclado = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const prox = abas[(i + passo + abas.length) % abas.length];
    if (!prox) return;
    trocar(prox.id);
    // sem CSS.escape (o jsdom não tem): procura pelo atributo, comparando o valor
    const irmaos = e.currentTarget.parentElement?.querySelectorAll<HTMLElement>("[data-aba]") ?? [];
    Array.from(irmaos).find((b) => b.dataset.aba === prox.id)?.focus();
  };
  return (
    <div>
      <div className="abas internas" role="tablist" aria-label={rotulo}>
        {abas.map((a, i) => {
          const on = a.id === atual;
          return (
            <button
              key={a.id}
              type="button"
              role="tab"
              id={`${base}-${a.id}`}
              data-aba={a.id}
              aria-selected={on}
              aria-controls={children ? `${base}-${a.id}-painel` : undefined}
              tabIndex={on ? 0 : -1}
              className={on ? "on" : undefined}
              onClick={() => trocar(a.id)}
              onKeyDown={(e) => teclado(e, i)}
            >
              {a.rotulo}
              {a.contador !== undefined ? <Contador valor={a.contador} /> : null}
            </button>
          );
        })}
      </div>
      {children ? (
        <div role="tabpanel" id={`${base}-${atual}-painel`} aria-labelledby={`${base}-${atual}`}>
          {children(atual)}
        </div>
      ) : null}
    </div>
  );
}
