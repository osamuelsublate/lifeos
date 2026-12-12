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
  /** Uma classe a mais na `.janela` (a largura ou o estilo de uma janela da página, como `.wd-janela`). */
  classe?: string;
}

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** O Tab e o Shift+Tab giram dentro da janela de cima (o foco não escapa para a página por baixo). */
function prenderOFoco(e: globalThis.KeyboardEvent, janela: HTMLElement | null) {
  if (!janela) return;
  const todas = document.querySelectorAll(".veu > .janela");
  if (todas[todas.length - 1] !== janela) return;
  const todos = Array.from(janela.querySelectorAll<HTMLElement>(FOCAVEIS)).filter((el) => !el.closest("[hidden]"));
  // os que têm caixa na tela (sem os escondidos pelo CSS); sem nenhuma caixa (fora do navegador), todos
  const comCaixa = todos.filter((el) => el.getClientRects().length > 0);
  const focaveis = comCaixa.length ? comCaixa : todos;
  const ativo = document.activeElement;
  if (!focaveis.length) {
    e.preventDefault();
    janela.focus();
    return;
  }
  const primeiro = focaveis[0]!;
  const ultimo = focaveis[focaveis.length - 1]!;
  const dentro = janela.contains(ativo) && ativo !== janela;
  if (e.shiftKey && (!dentro || ativo === primeiro)) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && (!dentro || ativo === ultimo)) {
    e.preventDefault();
    primeiro.focus();
  }
}

/** A janela sobre a página (`.veu > .janela`). Fecha no Esc, no × e clicando fora; o Tab fica dentro dela. */
export function Janela({ aberta, titulo, aoFechar, children, rodape, grande, classe }: PropsDaJanela) {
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
      else if (e.key === "Tab") prenderOFoco(e, ref.current);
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
      <div className={["janela", grande && "g", classe].filter(Boolean).join(" ")} role="dialog" aria-modal="true" aria-labelledby={`${id}-tit`} tabIndex={-1} ref={ref}>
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
