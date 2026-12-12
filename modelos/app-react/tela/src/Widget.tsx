// O cartão do app no Início (a rota `widget` do lifeos-app.json). O LifeOS mostra num iframe pequeno, com o tema dele:
// um número ou uma frase que se lê de relance, com os mesmos estados da tela (carregando, erro). Troque o conteúdo.
import { Carregando, Erro, useTemaDoLifeOS } from "@lifeos/ui";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";
import "./widget.css";

interface Oi {
  mensagem: string;
  hora: string;
}

export function Widget() {
  useTemaDoLifeOS();
  const [oi, setOi] = useState<Oi | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setErro(null);
    api.get<Oi>("oi").then(setOi, (e: Error) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  return (
    <main className="widget">
      {erro ? (
        <Erro titulo="Não deu para ler" aoTentarDeNovo={carregar}>
          {erro}
        </Erro>
      ) : !oi ? (
        <Carregando>Lendo…</Carregando>
      ) : (
        <>
          <p className="widget-numero">No ar</p>
          <p className="suave p">{oi.mensagem}</p>
        </>
      )}
    </main>
  );
}
