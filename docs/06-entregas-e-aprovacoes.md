# 06 · Entregas e Aprovações

Este documento cobre duas áreas do LifeOS e o que as liga:

- **Entregas** (`#/entregas` e `#/entregas/:id`): onde chega o resultado do que o Claude fez.
- **Aprovações** (`#/aprovacoes` e `#/aprovacoes/:id`): onde você revisa o que uma rotina automática (ou uma tarefa delegada) parou antes de agir fora do LifeOS.
- **O ciclo de vida de uma execução**, do pedido à entrega (seção 3).

Código de referência: `assets/paginas/entregas.js`, `assets/paginas/aprovacoes.js`, `assets/dados/entregas.js`, `assets/loja.js`, a casca em `assets/app.js`, os dados de Aprovações no fim de `assets/dados/agenda.js` e os estilos em `assets/ds.css`, `assets/paginas.css` e `assets/paginas/hoje.css`.

Os três tipos usados abaixo: **A** só o front (você mexe direto, sem IA); **B** você pede, o Claude faz; **C** o Claude faz sozinho (rotina agendada).

---

## 0. As duas regras que explicam tudo

1. **O LifeOS é a fonte da verdade.** O que o Claude produz (um plano, um resumo, um achado) chega em **Entregas**. O aviso fala do resultado, nunca de "a skill rodou".
2. **Aprovações é só para o que uma rotina automática parou para revisão humana.**
   - O que **você pede ou clica** vale **na hora**: o pedido já é o ok.
   - **Sugestão** acionada numa tela abre o **chat flutuante** e se resolve ali.
   - Só o que uma **rotina** (ou uma **tarefa delegada** ao Claude) quer fazer fora do LifeOS (enviar, agendar, pagar) fica parado em Aprovações.
   - **Exceção única**: publicar um artefato por link sempre para, mesmo pedido por você, por causa da revisão de privacidade.

Como isso aparece no código:

| Quem disparou a execução (`gatilho`) | O que acontece na etapa de aprovação |
|---|---|
| `rotina` | **Para** em "aguardando" e vai para Pendentes. |
| `tarefa` | **Para** em "aguardando" e vai para Pendentes. |
| `você` | **Passa direto.** A etapa é dada como concluída com o registro "o seu pedido já é o ok: seguiu sem passar por Aprovações". Não entra em Pendentes nem em Resolvidas, e não há aviso "Falta o seu ok". |
| `você`, num fluxo marcado com `revisar: true` (hoje só `/publicar-artefato`) | **Para**, como numa rotina. |

- A regra está em `passo`, em `assets/loja.js`.
- As telas que agem por um clique seu sobre algo já preparado (enviar um e-mail que você escreveu, mostrar uma tarefa no Google) criam a execução já na etapa de aprovação e chamam `loja.aprovar` na mesma hora. Essas ações **não ficam em Pendentes**, mas entram em **Resolvidas** como "você aprovou".
- As sugestões usam `app.discutir` (o chat flutuante). Nada disso cria aprovação.

---

# Parte 1 · Entregas

## 1.1 O que é e para que serve

Entregas é a caixa de entrada dos **resultados**. Cada entrega é o conteúdo que o Claude preparou (o plano, o resumo, o achado), escrito para você ler dentro do LifeOS. Uma entrega não é o registro de que uma skill rodou: como ele chegou lá (execução, modelo, uso do plano, registros) é dado de controle e fica num canto discreto, com link para Atividade.

Cada entrega tem cinco partes (`assets/dados/entregas.js`):

| Parte | O que é |
|---|---|
| `tipo` | A família do resultado (ver 1.2). |
| `titulo` | A manchete. É a mesma frase do aviso. |
| `resumo` | Uma linha. |
| `md` | O texto completo, em Markdown simples. |
| `onde` | Onde isso mora: pares `[nome do botão, rota]` para o app ou para a nota da memória. |
| `artefato` (opcional) | O identificador de um artefato para mostrar embutido. |

A loja acrescenta `quando` (a hora da publicação) e `lida` (verdadeiro ou falso).

## 1.2 Os tipos de entrega

Definidos em `TIPOS_ENTREGA`. O tipo "Artefatos" é acrescentado pelo módulo de artefatos (`assets/dados/artefatos.js`).

| Chave | Nome no menu | Ícone | Cor do ícone na lista | Quando aparece |
|---|---|---|---|---|
| `plano` | Planos | grade de calendário | azul | Uma skill de planejamento terminou. |
| `resumo` | Resumos | documento | roxo | Uma skill ou rotina que resume (a caixa de e-mail, o dia, o diário, a caixa de entrada da Memória). |
| `achado` | Achados | alvo | laranja | Uma skill ou rotina que procura e acha algo (um horário, um preço, um boleto). |
| `relatorio` | Relatórios | barras | verde | Um fechamento ou uma revisão com números. |
| `rascunho` | Rascunhos | lápis | cinza | Um texto escrito para você terminar. |
| `resposta` | Respostas | brilho | roxo | Um pedido livre, sem skill (o "pedido avulso"), ou uma pergunta à memória. |
| `criado` | Coisas novas | caixa | cinza | Algo novo ficou pronto: uma skill, uma rotina ou um app (`/criar-skill`, `/criar-rotina`, `/criar-app`). |
| `problema` | Problemas | círculo com × | vermelho | A execução falhou. O problema também é um resultado: o que não saiu, por quê e o que fazer. |
| `artefato` | Artefatos | quadro | cinza | Um artefato foi criado, ajustado ou está pronto para publicar. |

Regras:

- Depois de lida, o ícone de qualquer tipo fica cinza claro.
- Um tipo desconhecido usa o ícone e o nome de "Respostas".
- Quem decide o tipo é quem escreve a entrega: cada fluxo tem a sua função em `dados/entregas.js`; as telas com skills próprias registram a delas com `loja.registrarEntrega(fluxo, fn)`. Execução com erro sempre vira `problema`.

## 1.3 De onde vêm as entregas

Toda entrega nasce de uma execução. A origem fica no campo `gatilho` da execução e aparece na lista e no detalhe:

| `gatilho` | Texto na lista e em "Por quê" | Como nasce | Tipo |
|---|---|---|---|
| `você` | "você pediu" | Um pedido seu: pelo chat flutuante, ou por um botão de outra tela que pede algo ao Claude (Início, E-mail, Memória, Skills, Rotinas, Apps, Configurações, Insights). | B |
| `tarefa` | "a partir de uma tarefa" | Uma tarefa da Agenda foi delegada ao Claude. | B |
| `rotina` | "feito sozinho, numa rotina" | Uma rotina agendada rodou no horário. | C |

Pelo chat (`app.js`, `responder`):

1. Aperte `/` (ou `Ctrl`+`K`) e escreva.
2. Se a mensagem começa com um verbo de ação (marque, crie, resuma, planeje, responda, faça, mande, agende, organize, escreva, pague, compre, guarde, lembre, traduza, revise, prepare, monte, rode, liste, compare, procure) ou com `/`, ela vira uma execução.
3. O chat responde "Combinado…" com o cartão **Acompanhar o pedido**, que leva a `#/entregas/<id>`.
4. Quando a entrega é publicada, o próprio chat avisa "Pronto: …" com o cartão **Abrir o resultado**. Se o chat estiver minimizado, a bolinha ganha um ponto.

Uma mensagem que não começa com verbo de ação é respondida no próprio chat e **não** vira entrega.

A origem também decide se a execução para em Aprovações (ver a seção 0): as de `rotina` e de `tarefa` param; as de `você` seguem direto até a entrega, a não ser ao publicar um artefato.

## 1.4 Como chegar

| Caminho | Detalhe |
|---|---|
| Aba **Entregas** | No menu principal. Com entregas não lidas, mostra um contador laranja. |
| Atalho de teclado | `g` e depois `e` (em até 1,2 s, fora de um campo de texto). |
| Endereço | `#/entregas` (a lista) e `#/entregas/<id da execução>` (uma entrega). |
| Sino de notificações | Cada aviso leva à entrega; no pé do menu, **Ver todas as entregas**. |
| Aviso rápido (toast) | Ao publicar uma entrega, aparece por 6 s com **Abrir**. |
| Chat flutuante | Cartões **Acompanhar o pedido** e **Abrir o resultado**. |
| Início | Widget "O que o Claude deixou pronto" e o texto "N entregas novas". |
| Outras telas | Todo botão que pede algo ao Claude leva a `#/entregas/<id>` do pedido novo. Selos "o Claude está nisso" e "o Claude entregou" (Agenda), "ver a entrega" (E-mail, histórico da Memória), "Ver o resultado" (Atividade), "Ver como entrega" (Memória). |

## 1.5 A lista (`#/entregas`): anatomia

De cima para baixo, da esquerda para a direita:

1. **Título**: "Entregas" e a frase "O que o Claude deixou pronto para você. Os resultados moram aqui, no LifeOS."
2. **Ações do título** (à direita): **Marcar tudo como lido** e **Pedir algo**.
3. **Caixa "O Claude está preparando"**: só aparece quando há pedido rodando ou na fila.
4. **Coluna esquerda (256 px)**: o menu lateral com **Todas as entregas**, **Por tipo** e **Por domínio**.
5. **Coluna direita**:
   - a faixa de filtros: o campo **Buscar nas entregas** e o seletor **Novas · Esperam seu ok · Todas**;
   - a caixa com a **lista de entregas**.

A página é de largura total (`tela-cheia`).

## 1.6 A lista: cada funcionalidade

### Marcar tudo como lido · tipo A

- **O que faz**: marca como lidas **todas** as entregas (`loja.lerTodas`), e não só as do filtro ou do domínio à vista.
- **Como**: clique em **Marcar tudo como lido**.
- **Resultado**: aviso "Tudo marcado como lido"; o contador da aba some; a aba "Novas" passa a mostrar "Você já viu tudo".
- **Não há** como marcar uma entrega como não lida, nem desfazer.

### Pedir algo · tipo B

- **O que faz**: leva o cursor para o chat flutuante (`app.abrirPaleta`). Se o chat estava minimizado, ele abre.
- **Como**: clique em **Pedir algo**, escreva o pedido (ou `/` e o nome de uma skill) e aperte `Enter`.
- **O que o Claude faz**: recebe o pedido, trabalha e publica o resultado aqui (ver 1.3).

### O Claude está preparando · tipos B e C

- **O que mostra**: as execuções que ainda não têm entrega e estão **rodando** ou **na fila**, de todos os domínios.
- **Em cada linha**: o nome do pedido; embaixo, o passo que está rodando, "na fila" ou "começando"; à direita, uma barra de 120 px com a fração de passos concluídos.
- **Como usar**: clique na linha para abrir `#/entregas/<id>` e acompanhar os passos (1.8).
- **Estado vazio**: sem nada em preparo, a caixa não existe.
- Isto não gera aviso: o aviso só vem quando há resultado.

### Menu lateral: Todas as entregas e Por tipo · tipo A

- **Todas as entregas**: tira o filtro de tipo. O contador é o total de entregas (dentro do domínio escolhido, se houver).
- **Por tipo**: um botão por tipo que tenha pelo menos uma entrega, com o ícone, o nome e a quantidade. Tipos sem entrega não aparecem.
- **Como**: clique num tipo para ver só ele; clique em **Todas as entregas** para voltar.
- O item escolhido fica destacado com uma barra laranja à esquerda.
- Só um tipo por vez.

### Menu lateral: Por domínio · tipo A

- **O que faz**: filtra pela área da vida (os domínios do LifeOS: trabalho, saúde, casa, finanças, pessoas, estudos, lazer e as listas que você criar). Só aparecem os domínios com entrega.
- **Como**: clique num domínio. Clique de novo no mesmo, ou em **Ver tudo** (na frase "Vendo só X."), para tirar.
- **De onde vem o domínio de uma entrega**: do campo `dominio` da execução; se não houver, da skill ou rotina que fez (`DOMINIO_DO_FLUXO`).
- **Regras**:
  - O filtro de domínio é a "lente" (`loja.lente`). Vale **só nesta área**: continua ao abrir uma entrega e some ao ir para outra área.
  - Não fica guardado: ao recarregar, some.
  - Os contadores de domínio contam todas as entregas, mesmo com outro domínio escolhido. Os de tipo e o de "Todas as entregas" respeitam o domínio escolhido.
  - Clicar na pílula de domínio de uma linha da lista faz o mesmo.

### Buscar · tipo A

- **O que faz**: filtra a lista enquanto você digita.
- **Onde procura**: na manchete, no resumo e no nome do fluxo (a skill ou rotina). Sem diferença entre maiúsculas e minúsculas. Não procura dentro do texto completo.
- **Como**: clique em **Buscar nas entregas** e digite. Apague para voltar.
- A busca soma com o tipo, o domínio e a aba (Novas, Esperam seu ok, Todas).

### Novas · Esperam seu ok · Todas · tipo A

| Aba | O que mostra | Cor do número |
|---|---|---|
| **Novas** | As entregas ainda não lidas. | laranja |
| **Esperam seu ok** | As entregas cuja execução está parada em "aguardando". | roxo |
| **Todas** | Tudo. | cinza |

- O número pequeno no alto de cada aba é a quantidade, já com tipo, domínio e busca aplicados. Zero fica apagado.
- **Ao abrir a tela**: começa em **Novas**. Se não houver nenhuma entrega nova, começa em **Todas**.
- A escolha não fica guardada: ao sair e voltar, a tela decide de novo.

### A lista de entregas · tipos B e C

Ordem: da publicação mais recente para a mais antiga. Não há paginação: "Todas" mostra todas.

Cada linha traz:

| Parte | O que é |
|---|---|
| Ícone | O do tipo, na cor do tipo (cinza claro se lida). |
| Manchete | Link para `#/entregas/<id>`. Em negrito enquanto não lida. |
| Resumo | Uma linha, em cinza. |
| Pílula de domínio | Clicável: filtra por aquele domínio. |
| Quem fez | O nome do fluxo, se for uma skill (`/nome`) ou uma rotina; senão, "pedido seu". |
| Por quê | "você pediu", "a partir de uma tarefa" ou "feito sozinho, numa rotina". |
| **falta o seu ok: …** | Etiqueta roxa, só quando a execução está parada. É um link para `#/aprovacoes/<id>`. |
| **você recusou** | Etiqueta, só quando você recusou a aprovação daquela execução. |
| Ponto laranja | À direita, só nas não lidas (dica "Nova"). |
| Tempo | "agora", "há N min", "há N h" ou "há N d". |

Estados vazios:

- Em **Novas**, sem nada: "Você já viu tudo. Não há entregas novas. As anteriores continuam em "Todas"."
- Nas outras abas: "Nada por aqui. Nenhuma entrega bate com esse filtro."

A lista se redesenha sozinha a cada mudança na loja (uma entrega nova, uma leitura, uma decisão).

## 1.7 Uma entrega (`#/entregas/:id`): anatomia

Quando a execução **já tem** entrega:

1. **Cabeçalho** (à esquerda): a etiqueta do tipo, a manchete, e a linha "resumo · há quanto tempo".
2. **Botões "onde isso mora"** (à direita do cabeçalho). Em entregas do tipo Problema, **Tentar de novo** vem antes.
3. **Faixa de aviso** (só quando há aprovação envolvida): "Falta o seu ok", "Você aprovou" ou "Você recusou".
4. **Coluna principal**:
   - o **artefato embutido**, quando a entrega tem um;
   - o **texto** da entrega.
5. **Coluna lateral (296 px)**:
   - **Não era bem isso?** (pedir ajuste);
   - **Como foi feito**;
   - **No cofre**.

A trilha do cabeçalho do app mostra `LifeOS / Entregas / <manchete>`: o nome do resultado, e não o número da execução.

Quando a execução **ainda não tem** entrega, a página mostra o estado de preparo (1.8). Quando o `id` não existe: "Essa entrega não existe" e o botão **Ver as entregas**.

## 1.8 Uma entrega: cada funcionalidade

### Em preparo · tipos B e C

- **Quando aparece**: a execução está na fila ou rodando e ainda não publicou a entrega.
- **O que mostra**: o nome do pedido como título; a frase "O Claude está preparando. O resultado aparece aqui e você recebe um aviso quando estiver pronto."; a caixa **Em preparo** com "N de M passos", uma barra de 160 px e a lista dos passos, cada um com o ícone do estado (na fila, rodando, concluído).
- **Link**: "Quer ver os registros? **Abrir a execução #id**" leva a `#/atividade/<id>`. É em Atividade que dá para cancelar.
- **Quando fica pronto**: a mesma página se transforma no resultado, sem recarregar.
- **Cancelado**: se o pedido foi cancelado antes de ter resultado, o texto vira "Você cancelou este pedido antes de ficar pronto." e a caixa diz **Cancelado**.

### Ler e marcar como lida · tipo A

- **Abrir a página já marca a entrega como lida** (`loja.lerEntrega`). Não há botão para isso.
- Efeito: o contador da aba desce; na lista, a manchete perde o negrito e o ponto laranja some.
- Para marcar tudo de uma vez, use **Marcar tudo como lido** na lista.
- Não há como voltar para "não lida".

### O cabeçalho · tipos B e C

- **Etiqueta do tipo**: o nome do tipo no singular (Plano, Resumo, Achado, Relatório, Rascunho, Resposta, Coisa nova, Artefato, Problema), com o ícone. Em Problema, a etiqueta é vermelha.
- **Manchete** e **resumo · há quanto tempo**: os mesmos textos do aviso e da lista.

### Onde isso mora · tipo A

- **O que é**: um botão para cada lugar onde o resultado vive, na ordem em que a entrega os declara em `onde`.
- **O primeiro** é o destino principal (botão laranja): em geral, a tela do app onde o resultado é usado (a Agenda, o E-mail, Finanças, o Diário, a nota do artefato).
- **Os outros** têm o ícone de arquivo: em geral, a nota da memória onde o resultado ficou.
- **Como**: clique. Cada botão é um link para a rota indicada.
- Entregas sem `onde` não têm botões aqui.
- O que o Claude faz por trás: guarda o resultado na memória e atualiza o app correspondente.

### Tentar de novo (só em Problemas) · tipo B

- **Quando aparece**: a entrega é do tipo Problema.
- **Como**: clique em **Tentar de novo**.
- **Resultado**: uma execução nova do mesmo fluxo (`loja.reexecutar`), com o mesmo título e modelo; aviso "Tentando de novo. Aviso quando estiver pronto."; você é levado a `#/entregas/<id novo>`. A entrega do problema continua guardada.
- No protótipo isto é simulado: a nova tentativa sempre passa (a falha é removida).
- A nova tentativa **mantém a origem** da primeira (`gatilho`): o que veio de uma rotina continua sendo de rotina e, se o fluxo tiver uma ação fora do LifeOS, para de novo em Aprovações.

### Falta o seu ok / Você aprovou / Você recusou · tipo C

A faixa logo abaixo do cabeçalho muda conforme a situação da execução:

| Situação | O que a faixa diz | Botões |
|---|---|---|
| Há uma etapa parada (execução de rotina ou de tarefa, ou publicação de artefato) | "**Falta o seu ok: <ação>**. O resultado acima já está pronto. Isto é o que o Claude quer fazer fora do LifeOS; nada foi feito ainda." | **Revisar** (abre `#/aprovacoes/<id>`) e **Aprovar** |
| Você aprovou e o Claude ainda trabalha | "Você aprovou: **<ação>**. O Claude está fazendo agora." | nenhum |
| Você aprovou e terminou | "Você aprovou: **<ação>**. Já foi feito." | nenhum |
| Você recusou | "Você recusou: **<ação>**. Nada foi feito fora do LifeOS." | nenhum |
| Não há aprovação, ou o pedido foi seu e a etapa passou direto | a faixa não existe | |

- **Aprovar aqui**: um clique libera a ação (`loja.aprovar`), sem abrir a revisão. Aviso: "Aprovado. O Claude segue de onde parou." Também marca o passo "aprovar algo" dos primeiros passos do Início.
- **Revisar**: abre a página completa, onde dá para editar o texto, pedir ajuste ou recusar (Parte 2).
- A faixa se atualiza sozinha enquanto a execução anda.

### O artefato embutido · tipos B e C

- **Quando aparece**: a entrega tem o campo `artefato`.
- **O que é**: o artefato rodando dentro da página (um `iframe`), acima do texto. Dá para usá-lo ali: trocar entre gráfico e tabela, por exemplo, conforme o artefato.
- Quem monta o `iframe` é o módulo de artefatos da Memória. Para abrir o artefato na casa dele, use os botões de "onde isso mora".

### O texto da entrega · tipos B e C

O texto é Markdown simples, desenhado com o mesmo estilo do leitor da Memória. O que é entendido:

| Marca | Como aparece |
|---|---|
| `## Título` e `### Título` | Títulos de segundo e terceiro nível. |
| Linhas que começam com `\|` | Tabela (a segunda linha de traços é o separador; com a primeira linha vazia, a tabela fica sem cabeçalho). Tabelas largas rolam para o lado. |
| `- item` | Lista. |
| `1. item` | Lista numerada. |
| `- [ ] item` e `- [x] item` | Caixa de marcar. |
| `**texto**` e `*texto*` | Negrito e itálico. |
| `` `texto` `` | Código. |
| `[[nota]]` ou `[[nota\|apelido]]` | Link para a nota em `#/memoria/<caminho>`. Se a nota não existe, vira texto em itálico. |
| Qualquer outra linha | Parágrafo. |

- As caixas de marcar podem ser clicadas, mas **a marca não fica guardada**.
- O texto não é redesenhado a cada segundo: só quando a entrega muda.
- Largura máxima do texto: 820 px.

### Não era bem isso? Pedir ajuste · tipo B

- **Como**:
  1. Escreva o que mudar no campo ("Diga o que mudar: mais curto, outro dia, incluir…").
  2. Clique em **Pedir ajuste**.
- **Campo vazio**: nada é enviado; o cursor vai para o campo.
- **Resultado**: um pedido novo com o título "<skill ou nome do pedido> <o que você escreveu>", no mesmo modelo da execução original; aviso "Pedido de ajuste enviado. Aviso quando estiver pronto."; você é levado a `#/entregas/<id novo>`.
- A entrega original não muda e não é apagada.
- **Se a entrega veio de uma skill** (o fluxo começa com `/`): a loja reconhece a skill pela primeira palavra e **roda a mesma skill de novo**, com as etapas dela. A entrega nova tem o tipo daquela skill.
- **Se veio de uma rotina sem barra ou de um pedido livre**: o ajuste vira um **pedido avulso** (os quatro passos genéricos: ler contexto, planejar, executar, salvar na memória) e publica uma entrega do tipo Resposta.
- O ajuste **mantém a origem** da entrega (`gatilho`): o ajuste de uma entrega de rotina continua sendo de rotina e, se a skill tiver uma ação fora do LifeOS, para de novo em Aprovações; o ajuste de um pedido seu segue direto.
- No protótipo isto é simulado: o texto do ajuste não muda o conteúdo da entrega nova, que é o exemplo daquele fluxo.

### Como foi feito · tipo A

Uma lista de pares, atualizada enquanto a execução anda:

| Campo | O que mostra |
|---|---|
| **Domínio** | A pílula do domínio (clicável: filtra a área por ele). Só aparece se houver domínio. |
| **Quem fez** | O nome do fluxo. Se for uma skill (`/nome`), é um link para `#/skills/<nome>`. |
| **Por quê** | "você pediu", "a partir de uma tarefa" ou "feito sozinho, numa rotina". |
| **Modelo** | A bolinha da cor do modelo e o nome. |
| **Levou** | A duração ("N s" ou "M min S s"), ou "em andamento". |
| **Usou do plano** | A fração do limite da semana ("0%", "<0,1%", "2,1%"…). O uso é mostrado como parte do plano, e não em dinheiro. |

Embaixo, o link **Ver o passo a passo (execução #id)** leva a `#/atividade/<id>`.

### No cofre · tipo A

- **O que é**: cada entrega também é uma nota da Memória, na pasta `entregas/`, ligada às notas que ela cita.
- **Como**: clique em **Abrir como nota** para ir a `#/memoria/entregas/<data> <manchete>.md`.
- A nota guarda o status da entrega (nova, lida, esperando ok, recusada, feito).

## 1.9 O contador da aba e as notificações

### O contador da aba Entregas

- Mostra o número de entregas **não lidas** (`loja.novas().length`), em laranja.
- Conta todos os domínios, mesmo com um domínio escolhido na tela.
- Com zero, o contador não aparece.
- Sobe quando uma entrega é publicada; desce quando você abre uma entrega ou marca tudo como lido.
- Em telas estreitas, as abas que não cabem vão para **Mais**; o contador de **Mais** soma os das abas escondidas.

### O aviso rápido (toast)

- Ao publicar uma entrega, aparece no canto, por 6 s: a manchete em negrito e o link **Abrir**.
- Não aparece se você já está na página daquela entrega.
- Só é disparado na publicação da entrega (uma vez por entrega).

### O sino

- O ponto no sino mostra quantas notificações não foram lidas.
- **Abrir o sino** lista as 6 mais recentes e **marca todas como lidas**.
- Cada notificação é um link. No pé, **Ver todas as entregas**.

O que a simulação notifica:

| Momento | Texto | Leva a |
|---|---|---|
| A execução parou para aprovação | "**<manchete da entrega>** / Falta o seu ok: <ação>" | `#/aprovacoes/<id>` |
| A execução terminou, sem aprovação no caminho | "**<manchete>** / <resumo>" | `#/entregas/<id>` |
| A execução terminou depois do seu ok | "**Feito: <ação>** / <manchete>" | `#/entregas/<id>` |
| A execução falhou | "**<manchete do problema>** / <resumo>" | `#/entregas/<id>` |

O aviso fala sempre do resultado (ou do que foi feito depois do seu ok), nunca de "a skill rodou".

## 1.10 Menus, janelas e opções (Entregas)

Entregas não tem menu "⋯" nem janela (modal). O que existe:

- **O seletor Novas · Esperam seu ok · Todas** (1.6).
- **O menu lateral** de tipo e domínio (1.6).
- **O menu do sino**, da casca do app (1.9).
- **O chat flutuante**, aberto por **Pedir algo**.

## 1.11 Tabela-resumo (Entregas)

| Ação | Como fazer | Resultado |
|---|---|---|
| Abrir Entregas | Aba Entregas, ou `g` e depois `e` | A lista abre em Novas (ou em Todas, se não há novas). |
| Ver só um tipo | Clique no tipo, no menu lateral | A lista e os números das abas se ajustam. |
| Tirar o filtro de tipo | Clique em **Todas as entregas** | Volta a mostrar todos os tipos. |
| Ver só um domínio | Clique no domínio, no menu lateral ou numa pílula | Lista só daquele domínio; aparece "Vendo só X. Ver tudo". |
| Tirar o filtro de domínio | Clique de novo no domínio ou em **Ver tudo** | Volta a mostrar tudo. |
| Buscar | Digite em **Buscar nas entregas** | Filtra por manchete, resumo e fluxo. |
| Ver as não lidas | Aba **Novas** | Só as não lidas. |
| Ver o que depende de você | Aba **Esperam seu ok** | Só as de execução parada. |
| Abrir uma entrega | Clique na manchete | Abre o resultado e marca como lida. |
| Marcar tudo como lido | **Marcar tudo como lido** | Todas lidas; o contador da aba some. |
| Pedir algo novo | **Pedir algo**, ou `/` | O cursor vai para o chat. |
| Acompanhar um pedido | Clique na linha em "O Claude está preparando" | Página do pedido, com os passos. |
| Ir direto à aprovação | Clique em **falta o seu ok: …** | Abre `#/aprovacoes/<id>`. |
| Ir aonde o resultado mora | Botões do alto do detalhe | Abre o app ou a nota. |
| Aprovar sem sair | **Aprovar**, na faixa "Falta o seu ok" | O Claude segue de onde parou. |
| Revisar antes | **Revisar**, na mesma faixa | Abre a revisão em Aprovações. |
| Pedir ajuste | Escreva em "Não era bem isso?" e clique em **Pedir ajuste** | Pedido novo (a mesma skill, se houver); você vai para a página dele. |
| Tentar de novo | **Tentar de novo** (só em Problemas) | Execução nova, com a mesma origem; você vai para a página dela. |
| Ver como foi feito | Link **Ver o passo a passo** | Abre a execução em Atividade. |
| Abrir a skill que fez | Clique no nome em "Quem fez" | Abre `#/skills/<nome>`. |
| Abrir como nota | **Abrir como nota** | Abre a nota da entrega na Memória. |

## 1.12 Ligações com outras telas e contexto do chat (Entregas)

**De onde se chega**: ver 1.4.

**Para onde leva**:

| Destino | Por onde |
|---|---|
| `#/aprovacoes/<id>` | Etiqueta "falta o seu ok" (lista) e botão **Revisar** (detalhe). |
| `#/atividade/<id>` | "Abrir a execução" (em preparo) e "Ver o passo a passo" (Como foi feito). |
| `#/skills/<nome>` | O nome da skill em "Quem fez". |
| `#/memoria/…` | **Abrir como nota**, os links `[[nota]]` do texto e os botões de "onde isso mora" que apontam para notas. |
| Telas do app | Os botões de "onde isso mora" (Agenda, E-mail, Diário, Apps, Configurações…). |
| Chat flutuante | **Pedir algo**. |

**Contexto no chat flutuante**:

- Na lista, a etiqueta do chat mostra **Entregas**.
- Numa entrega, mostra **Entregas › <manchete>**.
- Com a tela no contexto, uma pergunta solta recebe de volta o começo do texto da entrega (até 220 caracteres do elemento `.en-doc`).
- Um pedido feito com a tela no contexto leva "(sobre Entregas › <manchete>)" no título.
- O **×** na etiqueta tira a tela do contexto; clicar de novo põe de volta.

---

# Parte 2 · Aprovações

## 2.1 O que é e para que serve

Aprovações é a fila do que **uma rotina automática (ou uma tarefa delegada) preparou e parou** antes de agir fora do LifeOS: enviar, agendar, pagar. O Claude prepara tudo, publica o resultado em Entregas e espera; nada sai antes do seu ok. A tela segue o molde de uma revisão de código: uma lista de **Pendentes** e **Resolvidas**, e uma página de revisão para cada uma, com a história, a prévia exata do que vai acontecer e a sua decisão.

O que **não** cai em Pendentes:

- **Pedidos seus** (pelo chat, por um botão que roda uma skill): o pedido já é o ok. A execução passa pela etapa de aprovação sem parar e vai até a entrega. Não fica registro em Resolvidas.
- **Ações que você clica** sobre algo já preparado (enviar um e-mail que você escreveu, mostrar uma tarefa no Google): valem na hora. Elas entram direto em **Resolvidas**, como "você aprovou".
- **Sugestões** que você aciona numa tela (remarcar, resolver um conflito): viram conversa no chat flutuante e se resolvem ali.

A **exceção**: publicar um artefato por link. Mesmo pedido por você, sempre para aqui, com a revisão de privacidade (2.6).

O texto da tela diz a regra em três lugares: no subtítulo ("O que uma rotina automática preparou e parou para você revisar. O que você mesmo pede ou clica vale na hora."), na regra de ouro e no estado vazio de Pendentes.

## 2.2 Como chegar

| Caminho | Detalhe |
|---|---|
| Aba **Aprovações** | No menu principal. Com algo parado, mostra um contador laranja. |
| Atalho de teclado | `g` e depois `p`. |
| Endereço | `#/aprovacoes` (a lista) e `#/aprovacoes/<id da execução>` (a revisão). |
| Sino | O aviso "Falta o seu ok: …" leva direto à revisão. |
| Entregas | A etiqueta "falta o seu ok" (lista) e o botão **Revisar** (detalhe). |
| Início | O widget "Esperando o seu ok" e o passo "aprovar algo" dos primeiros passos. |
| Outras telas | O selo "falta o seu ok" e o botão **Revisar** (Agenda), **Revisar em Aprovações** (E-mail, Artefatos), o chip "esperando o seu ok" (Artefatos). |

## 2.3 A lista (`#/aprovacoes`): anatomia

1. **Título**: "Aprovações" e o subtítulo com a regra.
2. **Coluna principal**:
   - a faixa de filtros: o campo **Filtrar aprovações** e o seletor de tipo **Tudo · Enviar · Pagar · Agendar · Publicar**;
   - a caixa da lista, com as abas **N Pendentes** e **N Resolvidas** no cabeçalho.
3. **Coluna lateral (296 px)**:
   - **A regra de ouro**, com a lista de permissões e o link **Mudar as permissões**;
   - **A caminho**;
   - **Nos últimos 7 dias**.

## 2.4 A lista: cada funcionalidade

### Filtrar pelo texto · tipo A

- **Onde procura**: na frase da ação, no nome do fluxo, no número da execução e no nome do conector.
- **Como**: digite em **Filtrar aprovações**. Vale para a aba aberta (Pendentes ou Resolvidas).

### Filtrar por tipo de ação · tipo A

| Botão | O que mostra |
|---|---|
| **Tudo** | Sem filtro. |
| **Enviar** | Envio de e-mail ou mensagem. |
| **Pagar** | Pagamentos e compras. |
| **Agendar** | Criação de eventos. |
| **Publicar** | Publicação de um artefato por link. |

- O tipo de cada aprovação vem do fluxo da execução (`ACOES`). Um fluxo desconhecido tem o tipo "outro" (ação "Agir fora do LifeOS") e só aparece em **Tudo**.
- O filtro vale para Pendentes e Resolvidas, e soma com a busca.
- No celular, a faixa de tipos rola para o lado.

### Pendentes e Resolvidas · tipo A

- **Pendentes**: as execuções em estado "aguardando" que têm etapa de aprovação.
- **Resolvidas**: as execuções com uma decisão sua (aprovada ou recusada), da decisão mais recente para a mais antiga. É o **histórico de decisões**.
- O número em cada aba é o total, **sem** os filtros de texto e de tipo.
- A tela abre sempre em **Pendentes**.

### Uma linha da fila · tipo A

| Parte | O que é |
|---|---|
| Ícone do estado | Relógio roxo (aguardando você), círculo verde com ✓ (aprovada), círculo vermelho com × (recusada). |
| Título | A frase da ação (o que o Claude quer fazer). Link para `#/aprovacoes/<id>`. |
| Etiqueta da ação | O ícone e o nome (Enviar e-mail, Pagar, Comprar, Criar evento, Criar eventos, Publicar por link), na cor do tipo. |
| `#id · fluxo preparou há …` | O número da execução, o fluxo e há quanto tempo começou. |
| Origem | "rotina agendada", "de uma tarefa" ou "você pediu". |
| Conector | Por onde a ação sai. |
| **você editou antes** | Só em Resolvidas, quando você mudou o texto antes de aprovar. |
| À direita, em Pendentes | Os botões **Recusar** e **Aprovar**. |
| À direita, em Resolvidas | "você aprovou há …" ou "você recusou há …". |

### Aprovar ou recusar na própria linha · tipo C

- **Aprovar**: clique em **Aprovar**. Aviso: "Aprovado: <ação>. O Claude segue em #id" (o número é um link para a execução). A linha sai de Pendentes e entra em Resolvidas.
- **Recusar**: clique em **Recusar**. Aviso: "Recusado: <ação>. Nada foi feito." A linha sai de Pendentes e entra em Resolvidas.
- Não há confirmação nem desfazer.
- Para editar o texto ou pedir ajuste antes, abra a revisão pelo título.

### Estados vazios

| Situação | O que aparece |
|---|---|
| Pendentes vazia, sem filtro | "Nada esperando você. O Claude não tem nenhuma ação parada. Quando uma rotina automática (ou uma tarefa que você delegou) precisar enviar, agendar ou pagar algo fora do LifeOS, ela para e avisa aqui. O que você mesmo pede ou clica vale na hora." e o botão **Ver as resolvidas**. |
| Resolvidas vazia, sem filtro | "Nenhuma decisão ainda. O que você aprovar ou recusar fica guardado aqui." |
| Com busca ou tipo e nada bate | "Nenhuma aprovação. Nada bate com esse filtro." |

### A regra de ouro e as permissões listadas · tipo A

O texto: "O Claude nunca age fora do LifeOS sem você. Ler e anotar é livre. Quando uma rotina automática quer enviar, agendar ou pagar, ela para aqui; o que você mesmo pede ou clica já é o seu ok."

A lista (`REGRAS`, mais a linha que o módulo de artefatos acrescenta):

| Ação | Regra | Cor |
|---|---|---|
| Ler e-mail, agenda e extrato | livre | verde |
| Escrever na memória | livre | verde |
| Enviar e-mail ou mensagem | requer aprovação | roxo |
| Criar ou mudar eventos | requer aprovação | roxo |
| Pagar ou comprar | sempre requer | vermelho |
| Compartilhar um artefato | sempre requer | vermelho |

- A lista é só leitura nesta tela.
- **Mudar as permissões** leva a `#/config`.

### A caminho · tipos B e C

- **O que mostra**: as execuções rodando ou na fila que **vão parar** para pedir o seu ok: as de rotina, as de tarefa e a publicação de um artefato.
- Um pedido seu em andamento **não** entra nesta lista, mesmo que o fluxo tenha etapa de aprovação: nele o pedido já é o ok.
- **Em cada linha**: o ícone do estado, a frase da ação (link para `#/atividade/<id>`) e o número da execução.
- **Vazio**: "Nenhuma execução em andamento vai pedir aprovação."
- Uma execução já aprovada que está terminando não aparece aqui.

### Nos últimos 7 dias · tipo A

Quatro números: **Aprovadas**, **Editadas antes de aprovar**, **Recusadas** e **Tempo médio até decidir**.

No protótipo isto é simulado: os números são de exemplo (uma base fixa somada às decisões em Resolvidas, sem olhar a data) e o tempo médio é fixo.

## 2.5 A revisão (`#/aprovacoes/:id`): anatomia

1. **Título**: a frase da ação e o número da execução (`#id`). À direita, o botão **Todas** (volta para a lista).
2. **Linha de estado**: a pílula do estado e a frase "**Claude** quer <ação> pelo **<conector>** · preparado por <fluxo> há …". O nome do fluxo abre a execução.
3. **Abas**: **Conversa**, **O que vai acontecer** e o link **Pipeline e registros**.
4. **Coluna principal**, na aba Conversa, de cima para baixo:
   - a linha do tempo de **antes**: o que disparou e as etapas concluídas;
   - a caixa **O Claude preparou**: o rascunho ou os dados da ação;
   - a caixa **O que quem tiver o link vai ver** (só ao publicar um artefato);
   - a linha do tempo de **depois**: onde ele parou e o que veio em seguida;
   - a caixa **Sua decisão** (ou o aviso do que você decidiu).
5. **Coluna lateral (296 px)**: **Execução**, **Conector e permissão**, **Depois do seu ok** e **Por que ele parou**.

A trilha do app mostra `LifeOS / Aprovações / #id`.

Se a execução não existe ou não tem etapa de aprovação, a página mostra "Não há aprovação na execução #id" com a razão ("Essa execução não existe." ou "Esta execução não precisa agir fora do LifeOS, então não para para pedir o seu ok.") e o botão **Ver as aprovações**.

## 2.6 A revisão: cada funcionalidade

### O estado · tipo A

| Estado | Pílula | Quando |
|---|---|---|
| Aguardando você | roxa, relógio | A etapa de aprovação está parada. |
| Aprovada | verde, ✓ | Você aprovou. |
| Recusada | vermelha, × | Você recusou. |
| Cancelada | cinza | A execução foi cancelada (em Atividade) antes da sua decisão. |
| A caminho | amarela, girando | A execução ainda não chegou na etapa de aprovação. |

A página se atualiza sozinha enquanto a execução anda.

Um pedido seu cuja etapa passa direto não tem nenhum destes estados: não é pendência nem decisão (ver a Parte 6 sobre o que a página mostra nesse caso).

### As abas · tipo A

- **Conversa**: a história e a decisão. É a aba aberta por padrão.
- **O que vai acontecer**: o efeito exato da ação (ver abaixo).
- **Pipeline e registros**: não é uma aba, é um link para `#/atividade/<id>`.
- A aba escolhida não fica guardada.

### Como ele chegou até aqui (linha do tempo de antes) · tipos B e C

- **Primeira linha**: quem disparou. "**Rotina agendada** disparou …", "**Uma tarefa** disparou …" ou "**Você** pediu …", com o nome da execução (link para Atividade) e há quanto tempo.
- **Depois**: uma linha por etapa concluída antes da parada: "**Claude** · <nome da etapa>: <o que ela registrou>".
- As linhas técnicas do registro (comandos, chamadas de conector, cron) não aparecem aqui. Uma linha que começa com "+ " vira "gravou …".

### O que o Claude preparou (o rascunho) · tipo C

A caixa tem a etiqueta do tipo de ação no canto. O corpo muda conforme o conteúdo:

| Conteúdo | Como aparece |
|---|---|
| Ação de **enviar** | **Para** e **Assunto** em cima; embaixo, o texto do e-mail. |
| Texto em que **todas** as linhas são "chave: valor" (pagamento, evento, compra) | Uma lista de pares (Boleto, Valor, Vencimento…). |
| Qualquer outro texto | O texto corrido. |

De onde vem o texto, nesta ordem: o rascunho da própria execução; uma prévia de exemplo por execução ou por fluxo; por último, a própria frase da ação.

Se você editou o texto, aparece embaixo: "Você editou este texto. A diferença está em "O que vai acontecer"."

### A revisão de privacidade (só ao publicar um artefato) · tipo B

- **Quando aparece**: a execução é a publicação de um artefato por link.
- **O que o rascunho diz**: qual artefato e versão, para quem, a validade, o que vai, **o que o Claude tirou** e o que nunca sai.
- **A caixa "O que quem tiver o link vai ver"**: o artefato na versão pública (um retrato), embutido na página. O link **abrir o artefato** leva à nota dele na Memória.
- **O que o Claude fez antes de parar**: a etapa "Revisão de privacidade" (tira caminhos de notas, preços e nomes de terceiros) e a etapa "Gerar o retrato" (congela os dados de hoje; o link não lê mais as notas). As duas aparecem na linha do tempo.
- Aprovada, o link passa a existir e a entrega muda para "Publicado: …". Recusada, nada sai.

### Onde ele parou e o que veio depois (linha do tempo de depois) · tipo C

| Situação | O que aparece |
|---|---|
| Pendente | "**Claude** parou aqui. **<permissão>.** Nada foi feito ainda." |
| Você pediu ajuste | Uma linha por pedido: "**você** pediu um ajuste: "…" · o Claude está refazendo em #id", com o link da execução nova. |
| Aprovada | "**você** aprovou" (ou "aprovou depois de editar o texto"), e uma linha por etapa seguinte, com o que ela registrou. Ao terminar: "**Execução concluída** · <uso> do limite semanal · ver os registros". |
| Recusada | "**você** recusou. Nada saiu do LifeOS e a execução foi encerrada". |
| Cancelada | "A execução foi cancelada antes da sua decisão. Nada foi feito." |
| A caminho | "O Claude ainda está preparando. Quando chegar nesta etapa, ele para e avisa." |

### Sua decisão · tipo C

A caixa só existe enquanto a aprovação está pendente. Tem um campo de texto e até quatro botões:

| Botão | O que faz |
|---|---|
| **Recusar** (vermelho) | Encerra a execução sem fazer nada. Aviso: "Recusado. Nada foi feito fora do LifeOS." |
| **Pedir ajuste** | Manda ao Claude o que está escrito no campo (ver abaixo). |
| **Editar o texto** | Deixa você mudar o rascunho antes de aprovar (ver abaixo). Não aparece quando a prévia é uma lista de pares. |
| **Aprovar e <verbo>** (verde) | Libera a ação. O verbo muda com o tipo: enviar, pagar, criar o evento, criar os eventos, fechar o pedido, publicar. Aviso: "Aprovado. O Claude segue de onde parou." |

Embaixo: "Aprovar faz o Claude seguir de onde parou. Recusar encerra a execução sem fazer nada."

Não há confirmação nem desfazer.

Depois da decisão, a caixa vira um aviso:

- **Aprovada por você.** "O Claude está terminando o que faltava." ou "O Claude já terminou o que faltava." Botão **Ver a execução** (`#/atividade/<id>`).
- **Recusada por você.** "Nada foi feito fora do LifeOS." Botão **Pedir de novo**: cria uma execução nova do mesmo fluxo, com a **mesma origem**, e leva você a `#/entregas/<id novo>`. O que veio de uma rotina para de novo em Aprovações quando chegar na etapa; nada é feito sem outro ok seu.

### Aprovar com edição · tipo A (a edição) + C (a aprovação)

1. Clique em **Editar o texto**. A página volta para a aba Conversa e o rascunho ganha um contorno azul.
2. Mude o texto ali mesmo.
3. Clique fora do texto para guardar. Aviso: "Texto atualizado. É esta versão que vale se você aprovar."
4. Clique em **Aprovar e …**.

Regras:

- Só vale se o texto mudou e não ficou vazio.
- O texto original fica guardado para a comparação.
- Na aba **O que vai acontecer** aparece o bloco "sua edição no texto": as linhas que saíram (em vermelho, com "-") e as que entraram (em verde, com "+").
- A decisão fica marcada como editada: a linha do tempo diz "aprovou depois de editar o texto" e a lista de Resolvidas mostra "você editou antes".
- O destinatário e o assunto de um e-mail não são editáveis aqui.

### Pedir ajuste · tipo B

1. Escreva no campo o que o Claude deve mudar ("Quer mudar algo? Diga ao Claude o que ajustar (só para "Pedir ajuste")").
2. Clique em **Pedir ajuste**.

- **Campo vazio**: aviso "Escreva o que o Claude deve ajustar." e o cursor vai para o campo.
- **Resultado**: uma execução nova com o título "Ajustar "<ação>": <seu texto>"; uma linha nova na linha do tempo; aviso "Ajuste pedido ao Claude · acompanhar" (o link leva a `#/entregas/<id novo>`); o campo é limpo.
- **A aprovação continua pendente**: pedir ajuste não aprova nem recusa.
- O campo só é lido por este botão. O que estiver escrito nele é ignorado por Aprovar e por Recusar.
- No protótipo isto é simulado: o ajuste vira um pedido avulso que publica uma entrega do tipo Resposta; o rascunho desta aprovação não é trocado.

### A aba "O que vai acontecer" · tipo A

De cima para baixo:

1. **<Ação>: a prévia**: o mesmo conteúdo do rascunho, sem edição.
2. **sua edição no texto** (só se você editou): o que saiu e o que entrou.
3. Um bloco em três partes:
   - **fora do LifeOS · <conector>**: o que as etapas seguintes vão fazer no mundo de fora;
   - **na memória**: os arquivos que serão gravados;
   - **não muda**: "nenhum outro e-mail, evento ou pagamento" e "nada é apagado".
4. Uma frase final: "É isto, e só isto, que acontece se você aprovar." (pendente), "Foi isto que aconteceu depois da sua aprovação." (aprovada) ou "Nada disto aconteceu." (nos outros casos).

### A lateral · tipo A

| Seção | O que mostra |
|---|---|
| **Execução** | O estado, o nome e o número (link para Atividade), a origem; o modelo e o esforço; o uso do plano até agora; "N de M" etapas. |
| **Conector e permissão** | O conector, a permissão que fez o Claude parar (por exemplo, "Enviar: requer aprovação") e o link para **Configurações**. |
| **Depois do seu ok** | As etapas que ainda faltam, cada uma com o estado. Sem nenhuma: "Nada: a execução termina." |
| **Por que ele parou** | "Ler, pensar e escrever na memória o Claude faz sozinho. <Ação> mexe no mundo fora do LifeOS e não tem volta fácil, então a decisão é sua." |

## 2.7 O que acontece depois de aprovar ou recusar

Isto vale para as execuções que param (rotina, tarefa e publicação de artefato). A entrega **já existe** desde o momento em que a execução parou: ela é publicada na parada, antes do aviso "Falta o seu ok". Aprovar ou recusar muda a execução; a entrega continua em Entregas.

**Ao aprovar** (`loja.aprovar`):

1. A etapa parada passa a "concluída" e ganha o registro "aprovado por você".
2. A decisão é guardada: `{ tipo: 'aprovado', quando }` (e `editado`, se você mudou o texto na revisão).
3. A execução volta a **rodando** e faz as etapas que faltam.
4. Ao terminar, fica **concluída** e o sino recebe "**Feito: <ação>** / <manchete>", que leva à entrega.
5. Em Entregas, a faixa do detalhe passa de "Falta o seu ok" para "Você aprovou … O Claude está fazendo agora." e depois "… Já foi feito."
6. Em Aprovações, a linha vai para **Resolvidas**; o contador da aba desce.

**Ao recusar** (`loja.recusar`):

1. A etapa parada passa a "falhou" e ganha o registro "recusado por você: nada foi enviado".
2. A decisão é guardada: `{ tipo: 'recusado', quando }`.
3. A execução é encerrada como **cancelada**. As etapas seguintes nunca rodam.
4. Em Entregas, a linha ganha a etiqueta "você recusou" e a faixa do detalhe diz "Você recusou … Nada foi feito fora do LifeOS."
5. Em Aprovações, a linha vai para **Resolvidas**; o contador da aba desce.
6. Não há notificação de recusa.

Onde mais dá para aprovar ou recusar a mesma execução: no detalhe da entrega (só aprovar), em Atividade, na Agenda e no E-mail. Todos chamam a mesma loja, então o resultado é o mesmo.

## 2.8 O contador da aba Aprovações

- Mostra quantas execuções estão em "aguardando" (`loja.aguardando().length`), em laranja.
- Com zero, não aparece.
- Sobe quando uma execução para; desce a cada aprovação, recusa ou cancelamento.
- Em telas estreitas, entra na soma de **Mais**.

## 2.9 Menus, janelas e opções (Aprovações)

Aprovações não tem menu "⋯" nem janela (modal). O que existe:

- **O seletor de tipo** Tudo · Enviar · Pagar · Agendar · Publicar (2.4).
- **As abas** Pendentes · Resolvidas (2.4).
- **As abas da revisão** Conversa · O que vai acontecer (2.6).
- **O rascunho editável**: não abre janela; a edição é no próprio texto (2.6).

## 2.10 Tabela-resumo (Aprovações)

| Ação | Como fazer | Resultado |
|---|---|---|
| Abrir Aprovações | Aba Aprovações, ou `g` e depois `p` | A lista abre em Pendentes. |
| Filtrar pelo texto | Digite em **Filtrar aprovações** | Filtra por ação, fluxo, número e conector. |
| Filtrar por tipo | Clique em Enviar, Pagar, Agendar ou Publicar | Só aquele tipo; **Tudo** tira o filtro. |
| Ver o histórico | Clique em **Resolvidas** | As decisões, da mais recente para a mais antiga. |
| Aprovar na lista | **Aprovar**, na linha | O Claude segue; a linha vai para Resolvidas. |
| Recusar na lista | **Recusar**, na linha | A execução é encerrada; nada sai do LifeOS. |
| Abrir a revisão | Clique no título da linha | Abre `#/aprovacoes/<id>`. |
| Ver o efeito exato | Aba **O que vai acontecer** | A prévia, a sua edição, o que sai, o que é gravado, o que não muda. |
| Ver os registros | **Pipeline e registros** | Abre a execução em Atividade. |
| Aprovar | **Aprovar e …** | O Claude termina as etapas que faltam. |
| Aprovar com edição | **Editar o texto**, mude, clique fora, **Aprovar e …** | Vale a sua versão; a decisão fica marcada como editada. |
| Pedir ajuste | Escreva no campo e clique em **Pedir ajuste** | Execução nova; a aprovação continua pendente. |
| Recusar | **Recusar** | Execução encerrada; nada sai do LifeOS. |
| Pedir de novo (depois de recusar) | **Pedir de novo** | Execução nova, com a mesma origem: para de novo aqui se veio de rotina; você vai para a página dela em Entregas. |
| Ver as permissões | Seção "A regra de ouro" | A lista do que é livre e do que requer aprovação. |
| Mudar as permissões | **Mudar as permissões** ou o link em "Conector e permissão" | Abre Configurações. |
| Ver o que ainda vai parar | Seção "A caminho" | As execuções de rotina, de tarefa e de publicação que ainda vão pedir o seu ok. |
| Voltar para a fila | **Todas** | Abre `#/aprovacoes`. |

## 2.11 Ligações com outras telas e contexto do chat (Aprovações)

**De onde se chega**: ver 2.2.

**Para onde leva**:

| Destino | Por onde |
|---|---|
| `#/atividade/<id>` | O número no aviso de aprovação, "A caminho", **Pipeline e registros**, o nome do fluxo na linha de estado, os links da linha do tempo, **Ver a execução**. |
| `#/config` | **Mudar as permissões** e o link em "Conector e permissão". |
| `#/entregas/<id>` | O link "acompanhar" do pedido de ajuste e **Pedir de novo**. |
| `#/memoria/<nota do artefato>` | **abrir o artefato**, na revisão de uma publicação. |

**Contexto no chat flutuante**:

- Na lista, a etiqueta do chat mostra **Aprovações**.
- Na revisão, mostra **Aprovações › #id**.
- O chat não lê o rascunho desta tela: o contexto é o nome da tela.
- É no chat que se resolvem as sugestões acionadas nas outras telas; nada do que você aplica ali passa por esta fila.

---

# Parte 3 · O ciclo de vida de uma execução

Tudo o que aparece em Entregas e em Aprovações é uma **execução** da loja (`assets/loja.js`). No produto real, a loja é o servidor local (a ponte): lê os arquivos do LifeOS e dispara `claude -p`. No protótipo isto é simulado: os dados são fictícios e as execuções andam uma batida por segundo.

## 3.1 O que é uma execução

| Campo | O que guarda |
|---|---|
| `id` | O número. É ele que aparece nas rotas `entregas/:id`, `aprovacoes/:id` e `atividade/:id`. |
| `titulo`, `fluxo` | O nome mostrado e o fluxo (a skill, a rotina ou "pedido avulso"). |
| `gatilho` | `você`, `tarefa` ou `rotina`. |
| `modelo`, `esforco` | O modelo e o esforço do fluxo. |
| `estado` | Um dos seis estados abaixo. |
| `inicio`, `fim` | Os horários. |
| `custo`, `tokens` | O uso até agora (cresce com o avanço das etapas). |
| `etapas` | O pipeline: cada etapa tem nome, duração, dependências, registro (`log`) e, se for o caso, `aprova` (a frase da ação que exige o seu ok). |
| `entrega` | O resultado, quando já foi publicado. |
| `decisao` | `{ tipo: 'aprovado' \| 'recusado', quando, editado? }`, depois que você decide. |
| `rascunho`, `rascunhoOriginal`, `editado`, `ajustes` | O texto preparado, o original antes da sua edição, se foi editado e os ajustes pedidos. |
| `dominio`, `artId` | O domínio e o artefato ligado, quando há. |

## 3.2 Os estados

| Estado | Nome na tela | Ícone |
|---|---|---|
| `fila` | Na fila | círculo com ponto, cinza |
| `rodando` | Rodando | círculo girando, amarelo |
| `aguardando` | Aguardando você | relógio, roxo |
| `feito` | Concluída | círculo com ✓, verde |
| `erro` | Falhou | círculo com ×, vermelho |
| `cancelado` | Cancelada | círculo cortado, cinza |

## 3.3 O diagrama

```
  de onde vem                                    loja.criar(titulo, { modelo, gatilho })
 ─────────────                                   (a skill do início do texto define o fluxo;
  você, pelo chat ou por um botão ──┐             sem skill conhecida: "pedido avulso")
  uma tarefa delegada ──────────────┼──────────────────────┐
  uma rotina, no horário ───────────┘                      │
                                                           ▼
                                                     ┌───────────┐
                                                     │   FILA    │  espera uma vaga:
                                                     └─────┬─────┘  no máximo 2 rodando
                                                           │
                                                           ▼
                        ┌───────────────────────────►┌───────────┐
                        │                            │  RODANDO  │  uma batida por segundo;
                        │                            └─────┬─────┘  cada etapa começa quando
                        │                                  │        as dependências terminam
                        │         ┌────────────────────────┼─────────────────────────┐
                        │         │                        │                         │
                        │   a próxima etapa          uma etapa falhou          todas as etapas
                        │   tem "aprova"                   │                     concluídas
                        │         │                        │                         │
                        │   quem disparou?                 │                         │
                        │   ├─ você, e o fluxo não         │                         │
                        │   │  é "revisar": a etapa        │                         │
                        │   │  PASSA DIRETO ("o seu        │                         │
                        │   │  pedido já é o ok") e a      │                         │
                        │   │  execução continua           │                         │
                        │   │  RODANDO                     │                         │
                        │   │                              │                         │
                        │   └─ rotina, tarefa, ou          │                         │
                        │      fluxo "revisar"             │                         │
                        │      (publicar artefato)         ▼                         ▼
                        │         ▼                  ┌───────────┐             ┌───────────┐
                        │  ┌──────────────┐          │   ERRO    │             │   FEITO   │
                        │  │  AGUARDANDO  │          └─────┬─────┘             └─────┬─────┘
                        │  └──────┬───────┘                │                         │
                        │         │                  publica a ENTREGA         publica a ENTREGA
                        │   publica a ENTREGA        do tipo Problema          (se ainda não havia)
                        │   (o resultado já          + aviso                   + aviso
                        │   pronto) + aviso          → entregas/:id            → entregas/:id
                        │   "Falta o seu ok"               │                   ("Feito: <ação>" se
                        │   → aprovacoes/:id         "Tentar de novo"          veio de uma aprovação)
                        │         │                  cria OUTRA execução,
                        │   ┌─────┴──────┐           com a mesma origem
                        │   │            │           (volta para FILA)
                        │ aprovar     recusar
                        │   │            │
                        └───┘            ▼
        decisao = aprovado        ┌───────────┐
        a etapa vira concluída    │ CANCELADO │  decisao = recusado; a etapa vira "falhou";
        e a execução segue        └───────────┘  as etapas seguintes nunca rodam;
                                        ▲        a entrega continua, com "você recusou"
                                        │
                     cancelar (em Atividade), a partir de FILA, RODANDO ou AGUARDANDO
```

## 3.4 Passo a passo

1. **O pedido**. `loja.criar(titulo, { modelo, gatilho })` monta a execução.
   - A primeira palavra do título escolhe o fluxo (por exemplo, `/planejar-semana`). Se não for um fluxo conhecido, usa o fluxo genérico de quatro etapas (ler contexto, planejar, executar, salvar na memória) e o nome "pedido avulso".
   - O título é cortado em 60 caracteres.
   - A execução nasce **na fila** e entra no topo da lista.
2. **A fila**. A cada segundo, a simulação tenta pôr em andamento as execuções da fila, da mais antiga para a mais nova. Só **duas** rodam ao mesmo tempo.
3. **Rodando**. A cada batida:
   - uma etapa da fila começa quando todas as dependências dela estão concluídas (etapas sem dependência entre si rodam em paralelo);
   - a etapa rodando avança um segundo e revela as linhas do registro aos poucos;
   - ao atingir a duração, a etapa fica concluída;
   - o uso (custo e tokens) cresce na proporção do que já andou.
4. **A etapa de aprovação**. Quando a próxima etapa tem `aprova`, a loja olha quem disparou a execução:
   - **Pedido seu** (`gatilho` "você") e o fluxo não é marcado com `revisar`: a etapa **passa direto**. Ela fica concluída na mesma batida, com o registro "o seu pedido já é o ok: seguiu sem passar por Aprovações". A execução continua rodando, não há aviso "Falta o seu ok", nenhuma decisão é guardada e a entrega só é publicada no fim.
   - **Rotina, tarefa, ou fluxo com `revisar: true`** (hoje só `/publicar-artefato`): a execução **para**:
     - a etapa e a execução passam a **aguardando**;
     - **a entrega é publicada** (o resultado já está pronto para ler);
     - o sino recebe "**<manchete>** / Falta o seu ok: <ação>", que leva a `#/aprovacoes/<id>`;
     - o contador da aba Aprovações sobe.
5. **A decisão**. Ver 2.7. Aprovar devolve a execução para **rodando**; recusar a encerra como **cancelada**.
6. **O fim**. Quando todas as etapas estão concluídas:
   - a execução fica **concluída** e ganha a hora do fim;
   - a entrega é publicada, se ainda não havia;
   - o sino recebe a manchete e o resumo (ou "Feito: <ação>", se a execução tinha parado para aprovação).
7. **A falha**. Se uma etapa marcada para falhar termina:
   - a etapa e a execução passam a **falhou**;
   - a entrega (se havia) é trocada por uma do tipo **Problema**: o que não saiu, por quê e o que fazer;
   - o sino recebe a manchete e o resumo do problema.
8. **De novo**. `loja.reexecutar(id)` cria uma execução nova do mesmo fluxo, com o mesmo título e modelo e o **mesmo `gatilho`** da original. É o que fazem **Tentar de novo** (Entregas) e **Pedir de novo** (Aprovações). Como a origem é mantida, o que veio de uma rotina para de novo na etapa de aprovação.
9. **Cancelar**. `loja.cancelar(id)` (em Atividade) encerra uma execução na fila, rodando ou aguardando. Sem entrega, a página `entregas/:id` mostra "Cancelado".

## 3.5 A publicação da entrega

`publicar(run)` é chamada na parada, no fim e na falha. Ela:

- só escreve a entrega **uma vez** por execução (a não ser na falha, que troca a entrega por um Problema);
- escolhe o texto: a função registrada pela tela dona da skill (`loja.registrarEntrega`), ou a função do fluxo em `dados/entregas.js`, ou a resposta genérica do pedido avulso;
- guarda `quando` (agora) e `lida: false`;
- dispara o evento `entrega`, que acende o aviso rápido de 6 s e, se o pedido saiu do chat, a mensagem "Pronto: …" no chat.

Uma execução que outra tela pôs direto em "aguardando", "concluída" ou "falhou" também ganha a entrega na batida seguinte.

## 3.6 Os eventos da loja

| Evento | Quando | Quem ouve |
|---|---|---|
| `muda` | Qualquer mudança (batida que andou, leitura, decisão, pedido novo). | As páginas (redesenham) e as abas (contadores). |
| `entrega` | Uma entrega foi publicada. | O aviso rápido e o chat. |
| `notif` | Uma notificação nova. | O sino. |
| `lente` | O filtro de domínio mudou. | As telas que filtram por domínio. |

---

# Parte 4 · O que fica guardado, celular e o que é simulado

## 4.1 O que fica guardado

**Nada destas duas áreas é gravado no navegador.** Execuções, entregas, o lido/não lido, as decisões, os rascunhos editados e os filtros vivem só na memória da página. Recarregar a página volta aos dados de exemplo.

Chaves de `localStorage` que estas telas tocam, direta ou indiretamente:

| Chave | Quem escreve | Relação com esta área |
|---|---|---|
| `lifeos-passos` | o onboarding | Aprovar (no detalhe da entrega, na lista ou na revisão) marca o passo `aprovar` dos primeiros passos do Início. Pedir pelo chat marca `pedir`. |
| `lifeos-lente` | a loja | É **apagada** ao carregar: o filtro de domínio não fica guardado. |
| `lifeos-chat-min` | a casca | Se o chat está minimizado. **Pedir algo** abre o chat de novo. |

No produto real: cada entrega é um arquivo de texto na memória (a pasta `entregas/`), e o servidor local segura o `claude -p` na etapa marcada como "requer aprovação".

## 4.2 No celular e no tablet

| Largura | O que muda |
|---|---|
| até 1012 px | As duas colunas viram uma. Em Entregas, o menu de tipo e domínio vai para cima da lista; a lateral do detalhe vai para baixo do texto. Em Aprovações, a lateral (regra, a caminho, números) vai para baixo da lista; na revisão, para baixo da decisão. A margem da página diminui. |
| até 760 px | A margem lateral da página cai para 16 px. Na etiqueta de contexto do chat, some o texto e fica só o ícone. |
| até 640 px | Os botões do título quebram de linha. Em Aprovações, os botões **Recusar** e **Aprovar** de cada linha descem para uma linha própria; na decisão, **Aprovar e …** ocupa a largura; a faixa de tipos rola para o lado. |
| abas que não cabem | Vão para **Mais**, com a soma dos contadores. |

Não há gesto de arrastar nestas telas.

## 4.3 O que é simulado no protótipo

- O andamento das execuções (uma batida por segundo, no máximo duas rodando).
- O texto de cada entrega (um exemplo por fluxo; no produto real, o Claude escreve).
- O pedido de ajuste: em Aprovações vira sempre um pedido avulso; em Entregas roda a skill de novo, mas o texto do ajuste não muda o conteúdo de exemplo.
- **Tentar de novo** e **Pedir de novo** (a nova tentativa nunca falha).
- Os números de "Nos últimos 7 dias".
- O destinatário e o assunto dos e-mails na revisão (vêm de uma tabela de exemplo).
- O bloco "fora do LifeOS / na memória" de "O que vai acontecer" (vem do registro de exemplo das etapas).

Com a ponte, nada disto é simulado: a contrapartida real de cada item está na Parte 7.

---

# Parte 5 · O tour destas telas

O tour de cada rota abre pela tecla `?` (ou pelo perfil → "Boas-vindas e tour" → "Só o tour desta página"). Regiões cujo elemento não está na tela são puladas sozinhas.

## `entregas` (12 regiões)

| # | Região | Seletor | Tipo |
|---|---|---|---|
| 1 | A aba e o contador | `#abas a[data-area="entregas"]` | A |
| 2 | O aviso de cada resultado | `#btn-notif` | A, B, C |
| 3 | Marcar tudo como lido | `[data-tour="entregas.lidas"]` | A |
| 4 | Pedir algo | `[data-tour="entregas.pedir"]` | B |
| 5 | O que está a caminho | `[data-tour="entregas.preparo"]` | B, C |
| 6 | Por tipo e por domínio | `[data-tour="entregas.tipos"]` | A |
| 7 | Buscar | `[data-tour="entregas.busca"]` | A |
| 8 | Novas, esperando seu ok e todas | `[data-tour="entregas.ver"]` | A |
| 9 | Os resultados | `[data-tour="entregas.lista"]` | B, C |
| 10 | Uma entrega na lista | `#en-lista .en-item` | A |
| 11 | Falta o seu ok | `#en-lista .en-item a.rotulo.feito` | C |
| 12 | O chat conhece esta tela | `[data-tour="topo.comando"]` | B |

## `entregas/:id` (12 regiões)

| # | Região | Seletor | Tipo | Aparece quando |
|---|---|---|---|---|
| 1 | Ainda em preparo | `[data-tour="entrega.preparo"]` | B, C | ainda não há resultado |
| 2 | Abrir a execução | `[data-tour="entrega.registros"]` | A | ainda não há resultado |
| 3 | O que é esta entrega | `[data-tour="entrega.cabecalho"]` | B, C | há resultado |
| 4 | Tentar de novo | `#en-denovo` | B | a entrega é um Problema |
| 5 | Onde isto mora | `[data-tour="entrega.onde"]` | A | a entrega declara onde mora |
| 6 | Falta o seu ok | `[data-tour="entrega.ok"]` | C | há (ou houve) aprovação |
| 7 | O artefato, rodando aqui | `[data-tour="entrega.artefato"]` | B, C | a entrega tem artefato |
| 8 | O resultado | `[data-tour="entrega.doc"]` | B, C | há resultado |
| 9 | Pedir ajuste | `[data-tour="entrega.ajuste"]` | B | há resultado |
| 10 | Como foi feito | `[data-tour="entrega.como"]` | A | há resultado |
| 11 | No cofre | `[data-tour="entrega.nota"]` | A | há resultado |
| 12 | Perguntar sobre esta entrega | `[data-tour="topo.comando"]` | B | sempre |

## `aprovacoes` (13 regiões)

| # | Região | Seletor | Tipo |
|---|---|---|---|
| 1 | A aba e o contador | `#abas a[data-area="aprovacoes"]` | A |
| 2 | O aviso de que algo parou | `#btn-notif` | C |
| 3 | O que cai aqui | `[data-tour="aprov.titulo"]` | C |
| 4 | Filtrar pelo texto | `[data-tour="aprov.busca"]` | A |
| 5 | Tipo de ação | `[data-tour="aprov.tipo"]` | A |
| 6 | Pendentes e Resolvidas | `[data-tour="aprov.abas"]` | A |
| 7 | A fila e o histórico | `[data-tour="aprov.lista"]` | B, C |
| 8 | Uma aprovação | `#ap-lista .aprov-item` | A |
| 9 | Decidir na própria linha | `#ap-lista .aprov-item .fim` | C |
| 10 | A regra de ouro | `[data-tour="aprov.regra"]` | A |
| 11 | A caminho | `[data-tour="aprov.caminho"]` | B, C |
| 12 | Nos últimos 7 dias | `[data-tour="aprov.numeros"]` | A |
| 13 | O chat conhece esta tela | `[data-tour="topo.comando"]` | B |

## `aprovacoes/:id` (15 regiões)

| # | Região | Seletor | Tipo | Aparece quando |
|---|---|---|---|---|
| 1 | O que o Claude quer fazer | `[data-tour="rev.titulo"]` | C | sempre |
| 2 | Estado | `[data-tour="rev.estado"]` | A | sempre |
| 3 | Conversa · O que vai acontecer | `[data-tour="rev.abas"]` | A | sempre |
| 4 | Como ele chegou até aqui | `[data-tour="rev.conversa"]` | B, C | sempre |
| 5 | O que o Claude preparou | `[data-tour="rev.rascunho"]` | C | sempre |
| 6 | A revisão de privacidade | `[data-tour="rev.artefato"]` | B | publicação de artefato |
| 7 | Onde ele parou e o que veio depois | `[data-tour="rev.depois"]` | C | sempre |
| 8 | Sua decisão | `[data-tour="rev.decisao"]` | C | sempre |
| 9 | Pedir ajuste | `#ap-coment` | B | pendente |
| 10 | Aprovar com edição | `#ap-decisao [data-a="editar"]` | A | pendente e a prévia é texto |
| 11 | A execução | `[data-tour="rev.exec"]` | A | sempre |
| 12 | Conector e permissão | `[data-tour="rev.permissao"]` | A | sempre |
| 13 | Depois do seu ok | `[data-tour="rev.resto"]` | C | sempre |
| 14 | Por que ele parou | `[data-tour="rev.porque"]` | A | sempre |
| 15 | Perguntar sobre esta aprovação | `[data-tour="topo.comando"]` | B | sempre |

A aba "O que vai acontecer" começa escondida, então não tem região própria: está explicada na região 3 (as abas) e na 10 (a edição).

---

# Parte 6 · Divergências e defeitos conhecidos

Estão no código hoje. Ficam registrados para quem for continuar. A regra em si (pedido seu passa direto; rotina, tarefa e publicação de artefato param; rodar de novo mantém a origem) já está na loja.

## Contra a regra de Aprovações

| Onde | O que acontece | O que se esperaria |
|---|---|---|
| `assets/app.js`, contador da aba | Conta todas as execuções "aguardando". A lista de Pendentes conta só as que têm etapa de aprovação. | Os dois números sempre iguais. |
| `assets/paginas/aprovacoes.js`, aprovar pela lista | Aprovar pela linha (ou pelo detalhe da entrega) não marca a decisão como "editada", mesmo que o texto tenha sido editado antes na revisão. | "você editou antes" nos três caminhos. |
| `assets/loja.js`, fim da execução | Depois de aprovar, a entrega não é reescrita: o texto continua dizendo que a ação "passa pelo seu ok". Só a publicação de artefato atualiza a própria entrega. | A entrega contar o que foi feito. |
| Textos da tela de Aprovações | O subtítulo e a regra de ouro falam só em "rotina automática"; a tarefa delegada, que também para, só é citada no estado vazio de Pendentes. | Os três textos iguais. |

## Defeitos vistos na tela

| Onde | O que acontece |
|---|---|
| `assets/paginas/aprovacoes.js`, pedir ajuste | O título do ajuste é "Ajustar "<ação>": <texto>", que não começa com o nome de uma skill: vira sempre pedido avulso. |
| `assets/paginas/aprovacoes.js`, envelope do e-mail | Uma aprovação de envio sem destinatário e assunto próprios mostra os de outra execução de exemplo. |
| `assets/paginas/aprovacoes.js`, "Nos últimos 7 dias" | Os números somam uma base fixa e não olham a data das decisões. |

## Com a ponte

| Onde | O que acontece |
|---|---|
| A espera de uma aprovação | Vive na memória da ponte: se ela reinicia, a execução vira **interrompida** (a aprovação continua pendente, com o rascunho) e a decisão só vale num "Rodar de novo com esta decisão", que abre uma execução nova. |
| Pedir ajuste em Aprovações | Abre uma execução nova, com a mesma skill e a mesma origem; a aprovação original continua pendente até você decidir sobre ela também. |
| Depois de aprovar | A decisão vai para o frontmatter da nota da entrega (`decisao`), mas o texto (`md`) não é reescrito; quem conta "Feito: <ação>" é o aviso do sino. |
| Pedido avulso que termina sem `mcp__lifeos__entregar` | Não vira entrega nem aviso: a resposta fica só no chat (a entrega `resposta` automática é só para skill ou rotina). |

---

# Parte 7 · Com a ponte (o produto)

Tudo acima descreve também o modo sem ponte (a página aberta por outro servidor), que segue igual ao protótipo. Com a
ponte, as execuções, as entregas, as aprovações e os avisos são dela (`ponte/src/execucoes/`); o front lê o cache da
`loja` (`front/assets/loja.js`) e os clientes `front/assets/clientes/entregas.js` e `aprovacoes.js`.

## 7.1 A execução

| O quê | Como |
|---|---|
| Abrir | `POST /api/execucoes` com `{ pedido, modelo, esforco?, tela?, contexto[], anexos[], sessao?, origem }` (origem `voce`, `sugestao`, `rotina` ou `tarefa`; o `gatilho` da tela sai dela: "você", "sugestão", "rotina", "tarefa"). A primeira palavra com `/` é o `fluxo`; sem ela, o nome da rotina ou "pedido avulso". O título é cortado em 60 caracteres. Os números continuam depois do maior que está no SQLite (começam em 1037). |
| Ler | A fatia `execucoes` de `GET /api/estado` (as 100 mais recentes); `GET /api/execucoes?skill=&estado=&q=&rotina=&limite=` e `GET /api/execucoes/:id` para as outras. Uma entrega ou aprovação de uma execução fora do cache é buscada na hora ("Abrindo a entrega…"). |
| A fila | No máximo **duas** rodando (`MAXIMO_RODANDO`); uma execução parada numa aprovação ou numa pergunta libera a vaga. |
| O motor | `LIFEOS_MOTOR=claude`: o Agent SDK, com o cofre como pasta de trabalho e sempre com teto (`maxBudgetUsd`) e limite de turnos. `LIFEOS_MOTOR=simulado` (a demonstração e os testes): o porte de `FLUXOS`/`passo()`, um tique por `LIFEOS_TIQUE_MS` (1 s); ao rodar de novo, a etapa marcada para falhar passa. Sem o motor real carregado, a execução vira erro com a mensagem pronta. |
| Os estados | Os seis do protótipo e mais **interrompida**: a ponte reiniciou com a execução rodando ou aguardando (o que estava na fila volta para a fila). |
| O passo a passo | Cada evento (do motor e da ponte: estado, decisão, resposta) vai para a tabela `eventos_execucao` e para dois SSE: o da execução (`GET /api/execucoes/:id/eventos`, sem nome de evento, com `id:` = `seq`; quem chega depois recebe tudo desde o começo e retoma com `Last-Event-ID`) e o global (`/api/eventos`: `execucao`, `muda`, `entrega`, `notif`, `aprovacao`). |
| O uso | `custo` e `tokens` vêm do motor (`total_cost_usd` do Claude Code: estimativa, não cobrança). Antes de rodar, os tetos de Configurações → Tetos conferem se a execução cabe: se não cabe, ela não abre e vira um **Problema** "Não comecei: o teto de uso já foi usado", com "Ajustar os tetos" e "Ver o uso". |
| Cancelar | `POST /api/execucoes/:id/cancelar` (em Atividade): aborta o motor, e a aprovação pendente vira **cancelada**; 409 se a execução já terminou. |
| Rodar de novo | `POST /api/execucoes/:id/reexecutar`: o mesmo pedido, a mesma origem (o que era de rotina para de novo em Aprovações), sem a sessão do chat; a nova guarda `de` (a original). É o **Tentar de novo** (Entregas) e o **Pedir de novo** (Aprovações). |
| No histórico | Ao terminar (feita, falhou ou cancelada), o que a execução escreveu no cofre vira **um commit** `"<skill ou pedido> · execução #<id>"` com o trailer `LifeOS-Execucao: <id>` (e "(cancelada)" no assunto, quando é o caso). |
| Manutenção | `/aplicar-acoes`, `/espelhar-agenda` e `/espelhar-email` (`SKILLS_DE_MANUTENCAO`) não viram entrega nem aviso, nem na falha. |

## 7.2 Quem para em Aprovações

A regra é uma função só (`decidirCom`, em `ponte/src/contrato/aprovacao.ts`), usada pelo motor real (o `canUseTool`) e
pelo simulado. Para cada ferramenta que o Claude quer usar:

| Ordem | Regra |
|---|---|
| 1. Trava de caminho | Escrever em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/` (inteiro), `.mcp.json` ou em qualquer `CLAUDE.md` do cofre é negado, e ler `.env*` do cofre é negado, para qualquer origem. Ferramenta de arquivo fora do cofre: segue num pedido seu (a escrita para em Aprovações depois que a execução leu um conector); negada numa sugestão, rotina ou tarefa. |
| 2. Escrita da execução | Se a execução diz onde pode escrever (`colunas.escrita`: os espelhos e o lote de ações), escrever fora disso é negado. |
| 3. Nunca | O que está na coluna Nunca: negado, com o motivo para o Claude. O terminal (`Bash`) não é mais sempre negado: segue num pedido seu e para em Aprovações numa sugestão, rotina ou tarefa, ou depois que a execução leu um conector ([`apps-projeto.md`](apps-projeto.md)). |
| 4. Publicar | `mcp__lifeos__publicar_artefato` **sempre para**, mesmo pedido por você (a revisão de privacidade). |
| 5. Livres | As ferramentas internas `entregar`, `notificar`, `propor`, `acao_resultado` e `rotina_criar`, as de leitura (`Read`, `Grep`, `Glob`, `TodoWrite`) e o que está na coluna Livre: seguem. `regra_ensinar`, `app_registrar` e `skill_gravar` nunca ficam livres por coluna (`NUNCA_LIVRES`). |
| 6. O resto | Pede aprovação: num pedido seu ou numa sugestão, **o seu clique já é o ok** e segue (numa sugestão, menos excluir e o que muda o LifeOS: regras, apps, skills); numa rotina ou tarefa, **para**. Ferramenta fora de qualquer coluna conta como "pede aprovação". |

Regras com argumento (`Edit(/diario/**)`) casam pelo argumento. As ferramentas de apagar dos conectores não chegam ao
Claude numa rotina, tarefa ou espelho (vão em `disallowedTools`). Num pedido seu, **param em Aprovações** (apagar no
Google não tem lixeira: você vê o que vai sair e aprova num clique), menos no lote `/aplicar-acoes` que leva uma
exclusão feita por você na tela. Depois que a execução leu de um conector, excluir uma pasta ou um app inteiro também
para.

## 7.3 Entregas

| O quê | Como |
|---|---|
| De onde vem | O Claude chama `mcp__lifeos__entregar` (`tipo`, `titulo`, `resumo`, `md`, `onde?`, `artefato?`, `dominio?`); tipo desconhecido vira `resposta`. Uma skill ou rotina que termina sem entregar vira uma entrega `resposta` "Pronto: <título>" com o texto final. Uma falha vira um **Problema** (o do motor ou, sem ele, o da ponte: "Não consegui terminar: …", com o motivo, a etapa em que parou e "Ver a execução"). |
| No cofre | Cada entrega é uma nota `entregas/AAAA-MM-DD-<slug>.md` (data no fuso da ponte; `-2`, `-3` se o nome já existe), `tipo: entrega`, com `tipo_entrega`, `titulo`, `resumo`, `execucao`, `onde`, `dominio`, `criada` e, quando há, `artefato` e `decisao`. É gravada em nome da execução. O SQLite guarda o índice e o "lida". |
| Os números | A entrega principal tem o número da execução (`#/entregas/<id>`); outra entrega da mesma execução ganha `<id>-2`. Na falha, o Problema passa a ser a principal e a anterior continua guardada com sufixo. |
| Ler | A fatia `entregas` (as 200 mais recentes), `GET /api/entregas?tipo=&dominio=&q=&lida=&execucao=&limite=` e `GET /api/entregas/:id` (o id da entrega ou o da execução). |
| Marcar como lida | Abrir a entrega é `POST /api/entregas/:id/lida`; **Marcar tudo como lido** é `POST /api/entregas/lidas`. Otimistas: se a ponte recusar, voltam e sai o aviso. O lido continua depois de recarregar. |
| O texto | O Markdown simples do leitor da Memória (`##`, tabelas, listas, `- [ ]`, `**`, `*`, `` ` ``, `[[nota]]`), **sem HTML cru**: cada linha é escapada antes das marcas, e os links só levam a `#/memoria/…`. |
| Onde isso mora / No cofre | O `caminho` da nota da entrega, de verdade. |
| O artefato embutido | Vem da origem isolada (`http://127.0.0.1:7731/v/<slug>/<n>`), como na Memória. |
| Pedir ajuste (tipo B) | `POST /api/entregas/:id/ajuste` `{ texto }`: uma execução nova com `"<skill ou pedido> <texto>"`, no mesmo modelo e com a mesma origem. Vazio, a ponte recusa ("Diga o que mudar"). Em Aprovações, sem entrega ainda, o ajuste é um pedido com a mesma skill e a mesma origem. |
| O aviso | No fim (feita ou falhou), o sino recebe `<b>manchete</b><br>resumo` (ou `<b>Feito: <ação></b>` quando você tinha aprovado), com o que veio de fora escapado, e o SSE `entrega` acende o toast. |

## 7.4 Aprovações

| O quê | Como |
|---|---|
| Quando para | A ferramenta caiu no passo 4 ou 6 da regra acima: a ponte grava a aprovação (`ap-<n>`, tipo `acao` ou `publicar`), abre a etapa "Aguardar você" com a frase da ação, põe a execução em **aguardando** e manda ao sino "<b>manchete</b> / Falta o seu ok: <ação>" → `#/aprovacoes/<id>`. |
| Perguntas numa rotina | Uma pergunta do Claude (`AskUserQuestion`) numa rotina ou tarefa, onde ninguém está no chat, vira uma aprovação do tipo **pergunta** ("Falta a sua resposta"), respondida em Aprovações. Num pedido seu, a pergunta vai ao chat e não passa por aqui. |
| Ler | A fatia `aprovacoes` (as pendentes e as 50 últimas resolvidas), `GET /api/aprovacoes?estado=pendente\|resolvidas\|aprovada\|recusada\|cancelada&execucao=` e `GET /api/aprovacoes/:id` (o `ap-<n>` ou o número da execução). Os estados: pendente, aprovada, recusada e cancelada (a execução terminou ou foi cancelada antes). |
| O rascunho | Sai da entrada da ferramenta: o corpo do e-mail (`texto`, `corpo`, `body`, `mensagem`…) ou os pares `chave: valor` do evento ou do pagamento; numa publicação, **o HTML exato** que vai sair. A tela mostra os campos (Para, Assunto, Início, Valor…) a partir da entrada. |
| Decidir | `POST /api/aprovacoes/:id` `{ decisao: "aprovar" \| "recusar", entradaEditada?, nota?, resposta? }`, otimista (volta, com aviso, se a ponte recusar). Decidir de novo dá 409. A decisão entra no passo a passo da execução e na nota da entrega. |
| Aprovar com edição | A `entradaEditada` é a que roda de verdade (o Claude recebe a versão editada); só conta como "você editou" se ficou diferente da original. A edição fica guardada por execução no front, então aprovar pela lista, pela revisão ou pela faixa da entrega manda a mesma. |
| Recusar | O Claude recebe "Recusado pela pessoa" (com a sua nota, se houver) e a execução termina como **cancelada**: as etapas seguintes nunca rodam e a entrega continua lá, com "você recusou". |
| Interrompida | A aprovação pendente de uma execução que a ponte interrompeu aparece como "Interrompida: espera você", com "a ponte reiniciou". O botão vira **Rodar de novo com esta decisão** (`POST /api/execucoes/:id/reexecutar` com `{ decisao, entradaEditada?, nota? }`): a execução nova, ao chegar à mesma parada com a **mesma ferramenta e a mesma entrada**, usa a decisão sem perguntar de novo. Nunca para publicar: essa sempre pede a revisão outra vez. |
| A revisão de privacidade | A prévia é o `html` da aprovação pendente, servido pela origem isolada (`GET /api/artefatos/previa/:id` → `/previa/aprovacao/<token>`); o token só vale enquanto a aprovação espera. Depois da decisão, a tela mostra o HTML como texto. Aprovado, só sai aquele HTML (a licença é do hash dele, com o slug). |
| Os números | "Nos últimos 7 dias" conta as decisões de verdade (aprovadas, editadas, recusadas e o tempo médio até decidir). |
| O contador da aba | Só as execuções com aprovação pendente (aguardando ou interrompida); uma pergunta do chat não entra. |

Sem a ponte, as duas áreas seguem com as execuções simuladas da loja e as prévias de exemplo de `dados/agenda.js`, como
no protótipo.
