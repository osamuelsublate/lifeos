// O que as partes da Memória dividem: o menu suspenso ancorado num botão, a janela por cima e o aviso.
import { Janela } from "@lifeos/ui";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Ic } from "../entregas/comum.tsx";
import { E } from "./tela.ts";

export interface Menu {
  topo: number;
  esquerda?: number;
  direita?: number;
  conteudo: ReactNode;
  largura?: number;
  /** O botão que abriu (clicar de novo fecha). */
  de?: Element;
}
export interface Ferramentas {
  /** Abre um menu sob `ancora` (o conteúdo fecha o menu ao clicar num item). */
  menu: (ancora: Element, conteudo: ReactNode, op?: { direita?: boolean; largura?: number }) => void;
  fecharMenu: () => void;
  /** Abre uma janela (o conteúdo recebe `fechar`). */
  janela: (f: (fechar: () => void) => ReactNode) => void;
  avisar: (texto: ReactNode, op?: { erro?: boolean; duracao?: number }) => void;
  /** Redesenha a página (o estado da tela mudou). */
  redesenhar: () => void;
}
export const Ctx = createContext<Ferramentas | null>(null);
export const useFerr = () => useContext(Ctx)!;

export function MenuFlutuante({ m, fechar }: { m: Menu; fechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) fechar();
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    // o mesmo clique que abriu não fecha
    const t = setTimeout(() => document.addEventListener("mousedown", fora), 0);
    document.addEventListener("keydown", tecla);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [fechar]);
  return createPortal(
    <div
      ref={ref}
      className="menu"
      style={{ top: m.topo, left: m.esquerda, right: m.direita, width: m.largura, maxHeight: `calc(100vh - ${m.topo + 12}px)`, overflow: "auto" }}
      onClick={(e) => {
        const alvo = e.target as HTMLElement;
        if (alvo.closest("a[href], button:not([data-fica])")) setTimeout(fechar, 0);
      }}
    >
      {m.conteudo}
    </div>,
    document.body,
  );
}

/** A janela do kit, com o título, o corpo e os botões do pé. */
export function JanelaDaMemoria({ titulo, fechar, children, rodape, grande }: { titulo: ReactNode; fechar: () => void; children?: ReactNode; rodape?: ReactNode; grande?: boolean }) {
  return (
    <Janela aberta titulo={titulo} aoFechar={fechar} rodape={rodape} grande={grande}>
      {children}
    </Janela>
  );
}

/** Uma seção dos painéis da direita (recolhe e abre; fica lembrado). */
export function Secao({ k, ic, nome, n = null, children, extra }: { k: string; ic: string; nome: string; n?: number | null; children: ReactNode; extra?: ReactNode }) {
  const [aberta, setAberta] = useState(!E.fechadas.has(k));
  return (
    <details
      className="mem-sec"
      data-sec={k}
      data-tour={`mem.sec-${k}`}
      open={aberta}
      onToggle={(e) => {
        const o = (e.currentTarget as HTMLDetailsElement).open;
        if (o) E.fechadas.delete(k);
        else E.fechadas.add(k);
        setAberta(o);
      }}
    >
      <summary>
        <Ic n="seta" className="seta" />
        <Ic n={ic} />
        <span>{nome}</span>
        {n === null ? null : <small className="contador">{n}</small>}
        {extra}
      </summary>
      <div className="mem-sec-corpo">{aberta ? children : null}</div>
    </details>
  );
}
