import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icone } from "./icones.tsx";

export interface PropsDaJanela {
  aberta: boolean;
  titulo: ReactNode;
  aoFechar: () => void;
  children?: ReactNode;
  /** Os botões do pé (`.janela-pe`): Cancelar à esquerda, a ação à direita. */
  rodape?: ReactNode;
  /** 760 px em vez de 640. */
  grande?: boolean;
}

/** A janela sobre a página (`.veu > .janela`). Fecha no Esc, no × e clicando fora. */
export function Janela({ aberta, titulo, aoFechar, children, rodape, grande }: PropsDaJanela) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  useEffect(() => {
    if (!aberta) return;
    const antes = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") fechar.current();
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      antes?.focus?.();
    };
  }, [aberta]);
  if (!aberta) return null;
  return createPortal(
    <div className="veu" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className={grande ? "janela g" : "janela"} role="dialog" aria-modal="true" aria-labelledby={`${id}-tit`} tabIndex={-1} ref={ref}>
        <div className="janela-cab">
          <span id={`${id}-tit`}>{titulo}</span>
          <button type="button" className="btn-ic nu" aria-label="Fechar" title="Fechar" onClick={aoFechar}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="janela-corpo">{children}</div>
        {rodape ? <div className="janela-pe">{rodape}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
