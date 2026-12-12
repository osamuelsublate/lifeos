import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icone } from "./icones.tsx";
import { cls } from "./util.ts";

export interface PropsDoAviso {
  children: ReactNode;
  erro?: boolean;
  /** Um botão dentro do aviso ("Desfazer"). */
  acao?: ReactNode;
  saindo?: boolean;
}

/** Um aviso que aparece e some (o toast, `.toast`): o resultado de uma ação ("Tarefa criada"). */
export function Aviso({ children, erro, acao, saindo }: PropsDoAviso) {
  return (
    <div className={cls("toast", erro && "erro", saindo && "sai")} role={erro ? "alert" : "status"}>
      <Icone nome={erro ? "xc" : "okc"} />
      <span>{children}</span>
      {acao}
    </div>
  );
}

export interface OpcoesDoAviso {
  erro?: boolean;
  /** Em ms (padrão 4000; erro, 8000). */
  duracao?: number;
  acao?: ReactNode;
}

type Avisar = (texto: ReactNode, opcoes?: OpcoesDoAviso) => void;
const ContextoDosAvisos = createContext<Avisar | null>(null);

interface AvisoNaFila extends OpcoesDoAviso {
  id: number;
  texto: ReactNode;
  saindo?: boolean;
}

/** Põe a fila de avisos (`.toasts`) no canto da tela; dentro dela, `useAvisos()` devolve o `avisar`. */
export function ProvedorDeAvisos({ children }: { children: ReactNode }) {
  const [fila, setFila] = useState<AvisoNaFila[]>([]);
  const prox = useRef(1);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const depois = (ms: number, f: () => void) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      f();
    }, ms);
    timers.current.add(t);
  };
  const avisar = useCallback<Avisar>((texto, op = {}) => {
    const id = prox.current++;
    setFila((f) => [...f, { id, texto, ...op }]);
    depois(op.duracao ?? (op.erro ? 8000 : 4000), () => {
      setFila((f) => f.map((a) => (a.id === id ? { ...a, saindo: true } : a)));
      depois(250, () => setFila((f) => f.filter((a) => a.id !== id)));
    });
  }, []);
  return (
    <ContextoDosAvisos.Provider value={avisar}>
      {children}
      <div className="toasts" aria-live="polite">
        {fila.map((a) => (
          <Aviso key={a.id} erro={a.erro} acao={a.acao} saindo={a.saindo}>
            {a.texto}
          </Aviso>
        ))}
      </div>
    </ContextoDosAvisos.Provider>
  );
}

export function useAvisos(): Avisar {
  const a = useContext(ContextoDosAvisos);
  if (!a) throw new Error("useAvisos() precisa de um <ProvedorDeAvisos> em volta.");
  return a;
}
