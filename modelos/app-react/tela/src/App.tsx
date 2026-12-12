// A tela do app. Comece por aqui: troque o conteúdo, mantendo o cabeçalho, os estados (carregando, vazio, erro) e só
// os componentes e as variáveis do kit (@lifeos/ui), para o app ter a cara do LifeOS nos dois temas.
import { CabecalhoDePagina, Carregando, Cartao, Erro, ProvedorDeAvisos, useTemaDoLifeOS } from "@lifeos/ui";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";

interface Oi {
  mensagem: string;
  hora: string;
}

export function App() {
  useTemaDoLifeOS();
  const [oi, setOi] = useState<Oi | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setErro(null);
    setOi(null);
    api.get<Oi>("oi").then(setOi, (e: Error) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  return (
    <ProvedorDeAvisos>
      <main className="pagina">
        <CabecalhoDePagina titulo="Meu app" subtitulo="Feito com o modelo do LifeOS." />
        {erro ? (
          <Erro aoTentarDeNovo={carregar}>{erro}</Erro>
        ) : !oi ? (
          <Carregando>Perguntando ao servidor…</Carregando>
        ) : (
          <Cartao titulo="O servidor respondeu">
            <p>{oi.mensagem}</p>
            <p className="suave">{new Date(oi.hora).toLocaleString("pt-BR")}</p>
          </Cartao>
        )}
      </main>
    </ProvedorDeAvisos>
  );
}
