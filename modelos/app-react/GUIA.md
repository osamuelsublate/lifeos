# Guia curto: como uma tela de app do LifeOS é feita

Leia antes de escrever qualquer tela. A versão completa é `docs/guia-de-estilo.md` no repositório do LifeOS; o guia
vivo dos componentes, nos dois temas, fica em `http://127.0.0.1:7731/apps/_kit/guia/`.

## Kit e tokens

- Só componentes de `@lifeos/ui`: `CabecalhoDePagina`, `Botao`, `Campo`, `AreaDeTexto`, `Seletor`, `Caixa`,
  `Formulario`, `Lista`/`ItemDaLista`, `Tabela`, `Cartao`/`Painel`, `Abas`, `Janela`, `Faixa`, `Selo`, `Contador`,
  `Vazio`, `Carregando`, `Erro`, `Icone`, `useAvisos()`. Padrões: `ListaEDetalhe`, `Formulario`, `Painel`.
- CSS próprio só para arranjo (grid, flex, larguras relativas), sempre com as variáveis do kit: `var(--fg)`,
  `var(--fg-suave)`, `var(--bg-sutil)`, `var(--borda)`, `var(--marca)`, `var(--sucesso)`, `var(--perigo)`,
  `var(--e-1)`…`var(--e-7)` (espaço), `var(--t-p)`…`var(--t-pag)` (letra), `var(--r)` (raio).
- **Nada de cor fixa**: nenhum `#hex`, `rgb()`, `hsl()` ou `white`/`black`. Nada de tema próprio: `useTemaDoLifeOS()`
  no `App` e no `Widget` segue o tema do LifeOS (`?tema=` e `postMessage`).
- Marca (brasa) só na ação principal (uma por tela: `<Botao variante="principal">`). Verde/amarelo/vermelho são estado.

## Telas

- `<main className="pagina">` com `CabecalhoDePagina` (título, `numero`, uma frase do que é a tela, ações).
- Lista + detalhe para registros; `Formulario` para criar e editar (erro no campo, não em alerta); `Painel` com
  `Cartao` para resumos.
- **Estados obrigatórios** em toda tela que busca dados: `Carregando` ("Carregando as plantas…"), `Vazio` (o que é e o
  primeiro passo), `Erro` (o que houve e o que fazer, com `aoTentarDeNovo`), e os dados. Ação: o botão desliga e diz
  "Salvando…"; o fim vai num aviso (`useAvisos()`: "Planta adicionada"; `{ erro: true }` na falha). Apagar pede
  confirmação (`Janela`).

## Widget (o cartão do Início)

- Rota `widget` no `lifeos-app.json` (`"widget": "/widget"`); a tela é `tela/src/Widget.tsx` (`main.tsx` já escolhe
  pela rota) com `tela/src/widget.css`.
- Uma informação de relance: um número com a unidade ("3 itens"), a próxima coisa, o estado. Sem formulário, sem
  rolagem, sem cabeçalho. Com `Carregando` e `Erro` compactos. Desligado, o LifeOS mostra o aviso sozinho.

## Textos (pt-BR)

- Direto, de você para a pessoa, sem jargão ("O app não respondeu", não "HTTP 502"), sem exclamação nem emoji.
- Botões com verbo: "Adicionar", "Salvar a conta", "Apagar o item". Nunca "OK", "Enviar" solto, "Clique aqui".
- Títulos em frase ("Nova planta"). Erro diz o que houve **e o que fazer** ("Escreva o nome da planta.",
  "Esse item não existe mais. Recarregue a lista."). Vazio diz o próximo passo. Reticências com `…`.
- Datas e números com `toLocaleString("pt-BR")`; plural certo ("1 item", "3 itens").

## Acessibilidade

- Todo campo com `rotulo`; botão só com ícone com `aria-label` ("Apagar \"comprar pão\"").
- Tudo pelo teclado (Tab, Enter, Esc); nunca `outline: none`.
- Cor nunca sozinha: o estado também em texto. `--fg-fraco` só para dica.
- `button` para ação, `a` para ir; títulos em ordem; `lang="pt-BR"` e `<title>` com o nome do app.
