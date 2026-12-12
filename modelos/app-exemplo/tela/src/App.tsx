// A tela do app de exemplo (feito com o modelo modelos/app-react): a lista de itens, criar e apagar, com os estados
// do kit (carregando, vazio, erro) e os avisos. Só componentes e variáveis do @lifeos/ui: a cara e o tema do LifeOS.
import { Botao, CabecalhoDePagina, Campo, Carregando, Erro, Formulario, Icone, ItemDaLista, Lista, ProvedorDeAvisos, Vazio, useAvisos, useTemaDoLifeOS } from "@lifeos/ui";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";
import "./estilo.css";

interface Item {
  id: number;
  texto: string;
  criado_em: string;
}

const MAXIMO = 200;
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function App() {
  useTemaDoLifeOS();
  return (
    <ProvedorDeAvisos>
      <Itens />
    </ProvedorDeAvisos>
  );
}

function Itens() {
  const avisar = useAvisos();
  const [itens, setItens] = useState<Item[] | null>(null);
  const [erroDaLista, setErroDaLista] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [erroDoCampo, setErroDoCampo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [apagando, setApagando] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    setErroDaLista(null);
    setItens(null);
    try {
      setItens((await api.get<{ itens: Item[] }>("itens")).itens);
    } catch (e) {
      setErroDaLista((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar() {
    if (!texto.trim()) {
      setErroDoCampo("Escreva alguma coisa.");
      return;
    }
    setEnviando(true);
    setErroDoCampo(null);
    try {
      const { item } = await api.post<{ item: Item }>("itens", { texto });
      setItens((l) => [item, ...(l ?? [])]);
      setTexto("");
      avisar("Item adicionado");
    } catch (e) {
      setErroDoCampo((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function apagar(item: Item) {
    setApagando(item.id);
    try {
      await api.delete(`itens/${item.id}`);
      setItens((l) => l?.filter((i) => i.id !== item.id) ?? null);
      avisar("Item apagado");
    } catch (e) {
      avisar((e as Error).message, { erro: true });
    } finally {
      setApagando(null);
    }
  }

  return (
    <main className="pagina exemplo">
      <CabecalhoDePagina titulo="Exemplo" numero={itens?.length} subtitulo="Um app de verdade num container, com a cara do LifeOS. Os itens ficam num banco só dele." />
      <Formulario titulo="Novo item" aoEnviar={() => void criar()} rotuloDoEnviar="Adicionar" enviando={enviando}>
        <Campo
          rotulo="O que anotar"
          placeholder="Por exemplo: comprar pão"
          value={texto}
          maxLength={MAXIMO}
          erro={erroDoCampo}
          dica={`Até ${MAXIMO} caracteres.`}
          onChange={(e) => {
            setTexto(e.target.value);
            if (erroDoCampo) setErroDoCampo(null);
          }}
        />
      </Formulario>
      {erroDaLista ? (
        <Erro titulo="Não deu para carregar os itens" aoTentarDeNovo={() => void carregar()}>
          {erroDaLista}
        </Erro>
      ) : itens === null ? (
        <Carregando>Carregando os itens…</Carregando>
      ) : itens.length === 0 ? (
        <div className="caixa">
          <Vazio titulo="Nada por aqui ainda">Escreva um item acima e clique em Adicionar.</Vazio>
        </div>
      ) : (
        <Lista titulo="Itens" acoes={<span className="suave p">do mais novo para o mais velho</span>}>
          {itens.map((i) => (
            <ItemDaLista
              key={i.id}
              titulo={i.texto}
              meta={quando(i.criado_em)}
              fim={
                <Botao variante="nu" tamanho="pequeno" icone={<Icone nome="x" />} aria-label={`Apagar "${i.texto}"`} disabled={apagando === i.id} onClick={() => void apagar(i)}>
                  Apagar
                </Botao>
              }
            />
          ))}
        </Lista>
      )}
    </main>
  );
}
