// O guia de demonstração do kit: cada componente vivo, com quando usar. Roda em 127.0.0.1:7731/apps/_kit/guia/, num
// iframe da página "Guia de estilo" do LifeOS, e segue o tema dela (?tema= e postMessage), como um app faria.
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "../tokens.css";
import "../kit.css";
import "./guia.css";
import {
  Abas,
  AreaDeTexto,
  Botao,
  CabecalhoDePagina,
  Caixa,
  Campo,
  Carregando,
  Cartao,
  Contador,
  Erro,
  Faixa,
  Formulario,
  Icone,
  ItemDaLista,
  Janela,
  Lista,
  ListaEDetalhe,
  Painel,
  ProvedorDeAvisos,
  Selo,
  Seletor,
  Tabela,
  Vazio,
  useAvisos,
  useTemaDoLifeOS,
} from "../index.ts";

const SECOES: [grupo: string, itens: [id: string, nome: string][]][] = [
  ["Ações", [["botao", "Botão"]]],
  ["Formulários", [["campo", "Campo"], ["area", "Área de texto"], ["seletor", "Seletor"], ["caixa", "Caixa"]]],
  ["Conteúdo", [["cartao", "Cartão"], ["lista", "Lista"], ["tabela", "Tabela"], ["abas", "Abas"], ["selo", "Selo"], ["cabecalho", "Cabeçalho de página"]]],
  ["Avisos", [["janela", "Janela"], ["aviso", "Aviso"], ["faixa", "Faixa"]]],
  ["Estados", [["vazio", "Vazio"], ["carregando", "Carregando"], ["erro", "Erro"]]],
  ["Padrões de tela", [["lista-e-detalhe", "Lista e detalhe"], ["formulario", "Formulário"], ["painel", "Painel"]]],
];

function Secao({ id, nome, componente, quando, children, coluna }: { id: string; nome: string; componente: string; quando: ReactNode; children: ReactNode; coluna?: boolean }) {
  return (
    <section className="guia-sec" id={id} aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`}>
        {nome} <code>{`<${componente}>`}</code>
      </h2>
      <p className="quando">{quando}</p>
      <div className={coluna ? "guia-exemplo coluna" : "guia-exemplo"}>{children}</div>
    </section>
  );
}

const TAREFAS = [
  { id: 1, titulo: "Revisar a proposta", meta: "hoje, 15:00", feita: false, valor: 1200 },
  { id: 2, titulo: "Comprar café", meta: "amanhã", feita: true, valor: 38.9 },
  { id: 3, titulo: "Marcar o dentista", meta: "sem prazo", feita: false, valor: 0 },
];
const real = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Guia() {
  useTemaDoLifeOS();
  const avisar = useAvisos();
  const [janela, setJanela] = useState(false);
  const [aba, setAba] = useState("abertas");
  const [escolhido, setEscolhido] = useState<number | null>(1);
  const [tentando, setTentando] = useState(false);
  const [nome, setNome] = useState("");
  const [erroNome, setErroNome] = useState<string | null>(null);
  const [marcada, setMarcada] = useState(true);
  useEffect(() => {
    if (!tentando) return;
    const t = setTimeout(() => setTentando(false), 1200);
    return () => clearTimeout(t);
  }, [tentando]);
  const clicou = (o: string) => () => avisar(`Você clicou em "${o}".`);
  const detalhe = TAREFAS.find((t) => t.id === escolhido);

  return (
    <div className="guia-kit">
      <nav className="guia-nav" aria-label="Componentes">
        {SECOES.map(([g, itens]) => (
          <div key={g} style={{ display: "contents" }}>
            <h4>{g}</h4>
            {itens.map(([id, n]) => (
              <a key={id} href={`#${id}`}>{n}</a>
            ))}
          </div>
        ))}
      </nav>
      <main className="guia-secoes">
        <Secao id="botao" nome="Botão" componente="Botao" quando={<>Para agir. O texto é um verbo ("Salvar", "Criar tarefa"). Uma só ação <b>principal</b> por tela; <b>ok</b> confirma, <b>perigo</b> apaga, <b>nu</b> é a ação discreta. Pequeno (28 px) em listas, grande (40 px) no vazio.</>}>
          <Botao onClick={clicou("Padrão")}>Padrão</Botao>
          <Botao variante="principal" onClick={clicou("Principal")}>Principal</Botao>
          <Botao variante="ok" onClick={clicou("Ok")}>Confirmar</Botao>
          <Botao variante="perigo" onClick={clicou("Perigo")}>Apagar</Botao>
          <Botao variante="nu" onClick={clicou("Nu")}>Nu</Botao>
          <Botao tamanho="pequeno" onClick={clicou("Pequeno")}>Pequeno</Botao>
          <Botao tamanho="grande" variante="principal" icone={<Icone nome="sparkle" />} onClick={clicou("Grande")}>Grande</Botao>
          <Botao disabled>Desligado</Botao>
        </Secao>

        <Secao id="campo" nome="Campo" componente="Campo" coluna quando="Para uma linha de texto. Sempre com rótulo visível; a dica explica, o erro diz o que fazer. Com ícone, vira a busca.">
          <Campo rotulo="Nome do item" placeholder="Ex.: Comprar café" dica="Aparece na lista e no widget." />
          <Campo rotulo="Com erro" defaultValue="" erro="Escreva um nome." />
          <Campo icone={<Icone nome="inbox" />} placeholder="Buscar nos itens" aria-label="Buscar nos itens" />
        </Secao>

        <Secao id="area" nome="Área de texto" componente="AreaDeTexto" coluna quando="Para texto de várias linhas: uma nota, uma descrição.">
          <AreaDeTexto rotulo="Descrição" placeholder="O que é, para quem, até quando" />
        </Secao>

        <Secao id="seletor" nome="Seletor" componente="Seletor" coluna quando="Para escolher uma entre poucas opções conhecidas (até umas dez). Com duas ou três, prefira botões.">
          <Seletor rotulo="Prioridade" defaultValue="media" opcoes={[{ valor: "alta", rotulo: "Alta" }, { valor: "media", rotulo: "Média" }, { valor: "baixa", rotulo: "Baixa" }]} />
        </Secao>

        <Secao id="caixa" nome="Caixa" componente="Caixa" quando="Para marcar e desmarcar (feito, incluir, lembrar). Vale na hora, sem botão de salvar.">
          <Caixa rotulo="Feita" checked={marcada} onChange={(e) => setMarcada(e.target.checked)} />
          <Caixa rotulo="Lembrar amanhã" />
          <Caixa rotulo="Desligada" disabled />
        </Secao>

        <Secao id="cartao" nome="Cartão" componente="Cartao" quando="Para um resumo que leva a algum lugar, numa grade (o Painel).">
          <div className="largo">
            <Painel>
              <Cartao titulo="Finanças" icone={<Icone nome="sparkle" />} meta={<span>atualizado hoje</span>}>R$ 5.704 de R$ 9.200 no mês.</Cartao>
              <Cartao titulo="Treino" meta={<Selo cor="sucesso">em dia</Selo>}>3 de 6 sessões na semana.</Cartao>
            </Painel>
          </div>
        </Secao>

        <Secao id="lista" nome="Lista" componente="Lista" quando="Para itens do mesmo tipo, um por linha: título, meta embaixo, o que importa à direita. O selecionado ganha a faixa da marca.">
          <div className="largo">
            <Lista titulo="Tarefas" acoes={<Contador valor={TAREFAS.length} />}>
              {TAREFAS.map((t) => (
                <ItemDaLista key={t.id} titulo={t.titulo} meta={t.meta} inicio={<Icone nome={t.feita ? "okc" : "inbox"} className={t.feita ? "st sucesso" : "st neutro"} />} fim={t.feita ? <Selo cor="sucesso">feita</Selo> : <Selo>aberta</Selo>} ativo={t.id === 1} />
              ))}
            </Lista>
          </div>
        </Secao>

        <Secao id="tabela" nome="Tabela" componente="Tabela" quando="Para comparar valores em colunas. Números à direita; sem linhas, o texto do vazio.">
          <div className="largo">
            <Tabela
              legenda="Tarefas com valor"
              colunas={[
                { chave: "titulo", titulo: "Tarefa" },
                { chave: "meta", titulo: "Quando" },
                { chave: "valor", titulo: "Valor", alinhar: "num", celula: (l) => real(l.valor) },
              ]}
              linhas={TAREFAS}
              chaveDaLinha={(l) => l.id}
            />
          </div>
        </Secao>

        <Secao id="abas" nome="Abas" componente="Abas" quando="Para partes da mesma tela que não precisam aparecer juntas. As setas do teclado trocam de aba.">
          <div className="largo">
            <Abas
              abas={[
                { id: "abertas", rotulo: "Abertas", contador: 2 },
                { id: "feitas", rotulo: "Feitas", contador: 1 },
                { id: "todas", rotulo: "Todas" },
              ]}
              ativa={aba}
              aoTrocar={setAba}
            >
              {(id) => <p className="suave">Mostrando as tarefas: {id}.</p>}
            </Abas>
          </div>
        </Secao>

        <Secao id="selo" nome="Selo" componente="Selo" quando="Para um estado curto ao lado de um título. A cor diz o tipo: marca pede você, verde deu certo, amarelo atenção, vermelho erro, roxo esperando você.">
          <Selo>neutro</Selo>
          <Selo cor="marca">em uso</Selo>
          <Selo cor="sucesso">pronto</Selo>
          <Selo cor="atencao">perto do limite</Selo>
          <Selo cor="perigo">falhou</Selo>
          <Selo cor="feito">esperando você</Selo>
          <Selo cor="link">novo</Selo>
          <Contador valor={3} />
          <Contador valor={7} marca />
        </Secao>

        <Secao id="cabecalho" nome="Cabeçalho de página" componente="CabecalhoDePagina" quando="O título de toda tela, com o número em cinza e as ações à direita (a principal por último).">
          <div className="largo">
            <CabecalhoDePagina titulo="Tarefas" numero={TAREFAS.length} subtitulo="O que está aberto e o que já foi." acoes={<><Botao>Exportar</Botao><Botao variante="principal">Nova tarefa</Botao></>} />
          </div>
        </Secao>

        <Secao id="janela" nome="Janela" componente="Janela" quando="Para uma decisão ou um formulário curto sem sair da tela. Fecha no Esc, no × e clicando fora.">
          <Botao variante="principal" onClick={() => setJanela(true)}>Abrir a janela de exemplo</Botao>
          <Janela
            aberta={janela}
            titulo="Apagar a tarefa?"
            aoFechar={() => setJanela(false)}
            rodape={
              <>
                <Botao variante="nu" onClick={() => setJanela(false)}>Cancelar</Botao>
                <Botao variante="perigo" onClick={() => { setJanela(false); avisar("Tarefa apagada.", { acao: <Botao tamanho="pequeno" variante="nu">Desfazer</Botao> }); }}>Apagar</Botao>
              </>
            }
          >
            <p>"Revisar a proposta" sai da lista. Dá para desfazer logo depois.</p>
          </Janela>
        </Secao>

        <Secao id="aviso" nome="Aviso" componente="Aviso / useAvisos" quando="O resultado de uma ação, no canto da tela, que some sozinho. Fale do resultado ('Tarefa criada'), não do processo.">
          <Botao onClick={() => avisar("Tarefa criada.")}>Mostrar um aviso</Botao>
          <Botao variante="perigo" onClick={() => avisar("Não deu para salvar: a conexão caiu. Tente de novo.", { erro: true })}>Mostrar um erro</Botao>
        </Secao>

        <Secao id="faixa" nome="Faixa" componente="Faixa" coluna quando="Um aviso que vale para a tela inteira e fica até resolver (um conector desligado, uma prévia).">
          <Faixa cor="atencao" acoes={<Botao tamanho="pequeno">Ligar</Botao>}>O app está desligado: os dados não atualizam.</Faixa>
          <Faixa cor="feito">Este rascunho espera o seu ok.</Faixa>
        </Secao>

        <Secao id="vazio" nome="Vazio" componente="Vazio" quando="Obrigatório em toda lista: diz o que a tela guarda e o primeiro passo.">
          <div className="largo caixa">
            <Vazio titulo="Nada por aqui ainda" acao={<Botao variante="principal" onClick={clicou("Criar o primeiro item")}>Criar o primeiro item</Botao>}>Os itens que você criar aparecem aqui.</Vazio>
          </div>
        </Secao>

        <Secao id="carregando" nome="Carregando" componente="Carregando" quando="Obrigatório enquanto os dados não chegam. Uma frase curta do que está vindo.">
          <div className="largo caixa">
            <Carregando>Carregando os itens…</Carregando>
          </div>
        </Secao>

        <Secao id="erro" nome="Erro" componente="Erro" quando="Obrigatório quando a leitura falha: o que houve, o que fazer e o botão Tentar de novo.">
          <div className="largo caixa">
            {tentando ? <Carregando>Tentando de novo…</Carregando> : <Erro aoTentarDeNovo={() => setTentando(true)}>O servidor do app não respondeu. Confira se ele está ligado em Apps.</Erro>}
          </div>
        </Secao>

        <Secao id="lista-e-detalhe" nome="Lista e detalhe" componente="ListaEDetalhe" quando="Para navegar por itens e ver um de cada vez. Vira uma coluna no celular.">
          <div className="largo">
            <ListaEDetalhe
              lista={
                <Lista titulo="Tarefas">
                  {TAREFAS.map((t) => (
                    <ItemDaLista key={t.id} compacto titulo={t.titulo} meta={t.meta} ativo={t.id === escolhido} aoClicar={() => setEscolhido(t.id)} />
                  ))}
                </Lista>
              }
              detalhe={
                <div className="caixa guia-detalhe">
                  {detalhe ? (
                    <>
                      <div className="caixa-cab">{detalhe.titulo}</div>
                      <div className="caixa-corpo pilha">
                        <p className="suave">{detalhe.meta}</p>
                        <p>Valor: {real(detalhe.valor)}</p>
                      </div>
                    </>
                  ) : (
                    <Vazio titulo="Escolha uma tarefa">O detalhe aparece aqui.</Vazio>
                  )}
                </div>
              }
            />
          </div>
        </Secao>

        <Secao id="formulario" nome="Formulário" componente="Formulario" quando="Para criar ou editar: os campos empilhados, Cancelar e a ação principal no pé. O erro aparece no campo.">
          <div className="largo">
            <Formulario
              titulo="Nova tarefa"
              rotuloDoEnviar="Criar tarefa"
              aoCancelar={() => { setNome(""); setErroNome(null); }}
              aoEnviar={() => {
                if (!nome.trim()) return setErroNome("Escreva o nome da tarefa.");
                setErroNome(null);
                setNome("");
                avisar(`Tarefa "${nome.trim()}" criada.`);
              }}
            >
              <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erroNome} placeholder="Ex.: Revisar a proposta" />
              <Seletor rotulo="Prioridade" opcoes={["Alta", "Média", "Baixa"]} defaultValue="Média" />
              <Caixa rotulo="Lembrar amanhã" />
            </Formulario>
          </div>
        </Secao>

        <Secao id="painel" nome="Painel" componente="Painel" quando="A grade de cartões de uma tela de resumo. Se ajusta à largura (mínimo de 280 px por cartão).">
          <div className="largo">
            <Painel>
              <Cartao titulo="Abertas" meta="hoje">2 tarefas</Cartao>
              <Cartao titulo="Feitas" meta="na semana">1 tarefa</Cartao>
              <Cartao titulo="Valor" meta="no mês">{real(1238.9)}</Cartao>
            </Painel>
          </div>
        </Secao>
      </main>
    </div>
  );
}

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <ProvedorDeAvisos>
      <Guia />
    </ProvedorDeAvisos>
  </StrictMode>,
);
