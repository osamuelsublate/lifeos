# Guia de estilo dos apps do LifeOS

As regras para toda tela de app do LifeOS (docs/reestruturacao/spec.md §8), escritas para o Claude seguir quando
constrói um app e para quem revisa. O kit (`ui/`, o pacote `@lifeos/ui`) é a fonte dos tokens e dos componentes; o
guia vivo, com cada token e cada componente nos dois temas, fica em `http://127.0.0.1:7731/apps/_kit/guia/`. A versão
curta, que vai junto com o modelo para o Claude ler ao construir, é `modelos/app-react/GUIA.md`.

A regra que vale por todas: **o app tem a cara do LifeOS nos dois temas sem escrever uma cor**. Use os componentes do
kit; quando precisar de CSS próprio, só as variáveis do kit.

## 1. Tokens

Os tokens moram em `ui/src/tokens.css` (as variáveis CSS, trocadas pelo `data-tema` do `<html>`) e em
`ui/src/tokens.ts` (o espelho tipado, para o que não lê CSS: um canvas, um gráfico). `import "@lifeos/ui/css"` traz
os dois temas e as classes.

| Grupo | Variáveis | Para quê |
| --- | --- | --- |
| Fundos | `--bg`, `--bg-sutil`, `--bg-inset`, `--bg-sobre`, `--bg-hover` | a página; cabeçalhos de caixa; o que fica embaixo; o que flutua (menus, janelas); o passar do mouse |
| Bordas | `--borda`, `--borda-sutil` | contornos de caixas, campos e botões; divisórias dentro da caixa |
| Texto | `--fg`, `--fg-suave`, `--fg-fraco` | o texto principal; o secundário (meta, legendas); o apagado (dicas) |
| Marca (brasa) | `--marca`, `--marca-fg`, `--marca-sutil`, `--marca-borda` | a ação principal e o que pede a pessoa; o texto sobre a marca; o item selecionado |
| Link | `--link` | links e o contorno do foco |
| Semânticas | `--sucesso`, `--atencao`, `--perigo`, `--feito`, `--neutro` (cada uma com `-sutil` para o fundo) | deu certo; precisa de olho; erro e ação destrutiva; esperando você ou concluído (roxo); sem estado |
| Sombras | `--sombra`, `--sombra-g` | menus e avisos; janelas |
| Mapa de calor | `--heat0` a `--heat4` | contagens por dia (nenhum a máximo) |
| Tipografia | `--f`, `--m`; `--t-p` 12, `--t` 14, `--t-sub` 16, `--t-tit` 20, `--t-pag` 24 | a fonte do sistema e a mono; os tamanhos |
| Espaço | `--e-1` 4 · `--e-2` 8 · `--e-3` 12 · `--e-4` 16 · `--e-5` 24 · `--e-6` 32 · `--e-7` 48 | toda margem, todo `gap`, todo `padding` |
| Raios | `--r` 6, `--r-g` 12 | caixas, botões e campos; janelas e cartões grandes |

Em TypeScript, `cor("marca")` devolve `var(--marca)`, para estilo em linha sem cor fixa. Os valores crus
(`tokensDosTemas.escuro.marca`) só para o que não lê CSS, e lendo o tema atual (`useTemaDoLifeOS()` devolve qual é).

## 2. Componentes

Todos de `@lifeos/ui`. Cada um monta as classes do kit, então quem não usa React chega ao mesmo resultado com
`@lifeos/ui/css` e as classes (`.btn`, `.caixa`, `.cartao`, `.vazio`…).

| Componente | Quando |
| --- | --- |
| `CabecalhoDePagina` | o topo de toda tela: o título, o número (quantos itens), uma frase do que é a tela e as ações |
| `Botao` | toda ação. `variante`: `principal` (uma por tela, a ação que importa), `padrao`, `ok`, `perigo` (apagar), `nu` (secundária dentro de listas); `tamanho`: `pequeno`, `normal`, `grande`; `icone` |
| `Campo`, `AreaDeTexto`, `Seletor`, `Caixa` | entrada de texto, texto longo, escolha numa lista, sim/não; sempre com `rotulo`; `dica` para o formato, `erro` para o que está errado |
| `Formulario` | campos numa caixa com Cancelar e a ação principal no pé (`rotuloDoEnviar` com verbo) |
| `Lista`, `ItemDaLista` | a lista de registros: título, meta em cinza, o começo (ícone) e o fim (ações) |
| `Tabela` | dados em colunas para comparar; com `legenda` e o texto de `vazio` |
| `Cartao`, `Painel` | resumos lado a lado (o painel é a grade de cartões) |
| `Abas` | seções da mesma tela; nunca para navegar entre telas diferentes |
| `Janela` | uma decisão ou um formulário curto por cima da tela; fecha no Esc, no × e clicando fora |
| `Faixa` | um aviso que fica na tela (atenção, erro de configuração), com a ação que resolve |
| `ProvedorDeAvisos`, `useAvisos()` | o resultado de uma ação que some sozinho ("Item adicionado"); `{ erro: true }` para falha |
| `Selo`, `Contador` | um estado curto (ligado, atrasado) e uma contagem |
| `Vazio`, `Carregando`, `Erro` | os estados obrigatórios (seção 5) |
| `Icone` | os ícones do kit (`NomeDoIcone`); sempre ao lado de um texto ou com `aria-label` no botão |

## 3. Padrões de tela

- **Lista + detalhe** (`ListaEDetalhe`): a lista à esquerda, o registro escolhido à direita; no celular vira uma
  coluna. Para apps de registros (plantas, livros, contas).
- **Formulário** (`Formulario`): um assunto por formulário, campos na ordem em que a pessoa pensa, a ação principal no
  pé à direita. Valida ao enviar e mostra o erro no campo, não num alerta.
- **Painel** (`Painel` + `Cartao`): números e resumos de relance, cada cartão com o título, o valor e a meta.
- **A página**: `<main className="pagina">`, o `CabecalhoDePagina` no topo, o conteúdo em caixas. Largura máxima já vem
  do kit; o app não fixa larguras em px fora disso.
- **O widget** (o cartão do Início, a rota `widget` do `lifeos-app.json`): uma informação que se lê de relance (um
  número com a unidade, a próxima coisa, o estado). Sem formulário, sem rolagem, sem cabeçalho (o LifeOS já põe o nome
  do app em cima). Mesmos estados (carregando, erro), compactos. O LifeOS abre num iframe pequeno com o tema dele e,
  com o app desligado, mostra o aviso "desligado" no lugar do cartão.

## 4. Textos em pt-BR

- **Tom**: direto, de você para a pessoa, frases curtas, sem jargão técnico ("o app não respondeu", não "HTTP 502";
  "container" só onde a pessoa vê o Docker). Sem ponto de exclamação, sem emoji, sem "Oops".
- **Botões com verbo** no infinitivo, dizendo o que acontece: "Adicionar", "Salvar a conta", "Apagar o item", "Ligar".
  Nunca "OK", "Sim", "Enviar" solto, "Clique aqui".
- **Títulos** em frase, com só a primeira letra maiúscula: "Novo item", não "Novo Item".
- **Mensagens de erro dizem o que houve e o que fazer**: "O app não respondeu. Confira se ele está ligado.";
  "Escreva alguma coisa."; "No máximo 200 caracteres (tem 230)."; "Esse item não existe mais. Recarregue a lista."
  Nunca só "Erro" ou "Algo deu errado".
- **Vazio diz o próximo passo**: "Nada por aqui ainda. Escreva um item acima e clique em Adicionar."
- **Carregando diz o que está vindo**: "Carregando os itens…", com reticências (o caractere `…`).
- **Avisos de sucesso** no particípio, curtos: "Item adicionado", "Conta paga".
- **Datas e números** no jeito do Brasil: `toLocaleString("pt-BR")`, `R$ 1.234,56`, "12/12", "há 3 dias".
- Plural certo: "1 item", "3 itens", "Nenhum item".

## 5. Estados obrigatórios

Toda tela (e todo widget) que busca dados mostra os quatro:

1. **Carregando** (`Carregando`): enquanto espera, sem a tela piscar vazia antes.
2. **Vazio** (`Vazio`): não há nada ainda; diz o que é a tela e qual o primeiro passo (com a ação, se couber).
3. **Erro** (`Erro`): o que deu errado e o que fazer, com "Tentar de novo" (`aoTentarDeNovo`).
4. **Com dados**: o conteúdo.

Toda ação mostra que está acontecendo (o botão fica desligado e diz "Salvando…") e termina num aviso (`useAvisos()`)
ou no erro do campo. Ação destrutiva pede confirmação numa `Janela` ou dá para desfazer.

## 6. Nada de cor fixa

- Nenhum `#hex`, `rgb()`, `hsl()` ou nome de cor (`white`, `black`) no CSS ou no estilo em linha do app. Cor, fonte,
  tamanho de letra, espaço, raio e sombra vêm das variáveis do kit.
- Nada de tema próprio: o app não decide claro ou escuro. Abre com `?tema=claro|escuro` e segue o `postMessage`
  `{ tipo: "tema", tema }` do LifeOS; `useTemaDoLifeOS()` faz isso (no `App` e no `Widget`).
- Gráficos e canvas leem a cor das variáveis (`getComputedStyle(document.documentElement).getPropertyValue("--marca")`)
  ou de `tokensDosTemas[tema]`, e redesenham quando o tema troca.
- A marca (brasa) é para a ação principal e o que pede a pessoa, não para decorar. Verde, amarelo e vermelho são
  estados (sucesso, atenção, perigo), não enfeite.

## 7. Acessibilidade básica

- Todo campo tem rótulo visível (`rotulo`); o erro do campo é ligado a ele (o kit já põe `aria-invalid` e
  `aria-describedby`).
- Botão só com ícone leva `aria-label` com o verbo e o objeto ("Apagar \"comprar pão\"").
- Tudo funciona pelo teclado: Tab chega em toda ação, Enter envia, Esc fecha a janela; o contorno do foco (`--link`) não
  some (nada de `outline: none`).
- Cor nunca é a única informação: o estado vem também em texto ("Ligado", "Atrasado").
- Contraste: texto em `--fg` ou `--fg-suave` sobre os fundos do kit; `--fg-fraco` só para dica, nunca para o que a
  pessoa precisa ler.
- Elementos certos: `button` para ação, `a` para ir a outro lugar, títulos em ordem (`h1` da página, `h2`/`h3` das
  seções), listas em `ul`/`ol`, tabelas com cabeçalho.
- Animação curta e respeitando `prefers-reduced-motion` (o kit já respeita).
- `lang="pt-BR"` no `<html>` e um `<title>` com o nome do app.
