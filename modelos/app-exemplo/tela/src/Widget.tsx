// O cartão do exemplo no Início (a rota `widget` do lifeos-app.json): quantos itens há e o mais novo. O LifeOS mostra
// num iframe pequeno, com o tema dele; o número se atualiza a cada 30 segundos e quando a janela volta ao foco.
import { Carregando, Erro, useTemaDoLifeOS } from "@lifeos/ui";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";
import "./widget.css";

interface Item {
  id: number;
  texto: string;
}

const A_CADA = 30_000;

export function Widget() {
  useTemaDoLifeOS();
  const [itens, setItens] = useState<Item[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setItens((await api.get<{ itens: Item[] }>("itens")).itens);
      setErro(null);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void carregar();
    const t = setInterval(() => document.visibilityState === "visible" && void carregar(), A_CADA);
    const aoVoltar = () => void carregar();
    window.addEventListener("focus", aoVoltar);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", aoVoltar);
    };
  }, [carregar]);

  return (
    <main className="widget">
      {erro ? (
        <Erro titulo="Não deu para ler os itens" aoTentarDeNovo={() => void carregar()}>
          {erro}
        </Erro>
      ) : itens === null ? (
        <Carregando>Contando os itens…</Carregando>
      ) : (
        <>
          <p className="widget-numero" data-itens={itens.length}>
            {itens.length} <small>{itens.length === 1 ? "item" : "itens"}</small>
          </p>
          <p className="suave p">{itens.length ? `O mais novo: ${itens[0]!.texto}` : "Nada anotado ainda. Abra o app para adicionar."}</p>
        </>
      )}
    </main>
  );
}
