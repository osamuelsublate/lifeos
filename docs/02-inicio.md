# Início (a tela de widgets) e os componentes 3D

> Fonte: `assets/paginas/inicio.js` (a tela, a grade, os gestos, o tour), `assets/paginas/_widgets.js` (o catálogo de widgets, o arranjo e a galáxia), `assets/paginas/inicio.css` (estilos), `assets/tres.js` (os componentes 3D `esfera`, `skyline`, `pipeline`, `galaxia`) e `assets/tres-vida.js` (os anéis do app Treino). Os números vêm de `assets/loja.js` e de `assets/dados/*.js`.

## 1. O que é e para que serve

O Início é a primeira tela do LifeOS: uma grade de **widgets**. Cada parte nativa do LifeOS (Entregas, Aprovações, Agenda, E-mail, Diário, Hábitos, Memória, Rotinas, Uso do plano), cada app seu (Finanças, Treino e os que você criar) e qualquer artefato pode ter um widget, que mostra o que importa agora e leva à tela completa.

O arranjo é seu: você arrasta cada widget para onde quiser, muda o tamanho pelas bordas e escolhe quais ficam. Nada disso passa pelo Claude. O arranjo fica guardado no navegador.

O widget da Memória é a **galáxia 3D**: o Claude no centro e, em volta, tudo que ele lê e pode mudar (skills, rotinas, apps, artefatos, notas).

Tipo predominante: **A** (só o front). Os widgets *mostram* o que o Claude fez por pedido (**B**) ou por rotina (**C**), e dois botões do cabeçalho fazem pedidos ao Claude (**B**).

## 2. Como chegar

| Caminho | Como |
|---|---|
| Rota | `#/` (rota vazia; a página se registra com `rota: ''`, `area: ''`) |
| Aba | **Início**, a primeira das abas do cabeçalho |
| Logo | o hexágono no canto de cima, à esquerda (`href="#/"`) |
| Trilha | o item **LifeOS** da trilha do cabeçalho |
| Teclado | `g` e depois `i` (fora de campos de texto; a segunda tecla vale por 1,2 s) |
| Página não encontrada | o botão **Voltar ao Início** |
| Entrega de um app novo | o link **Ver no Início** na entrega do `/criar-app` |
| Endereço para conferir | `index.html?semtour#/` (sem boas-vindas) · `index.html?tour#/` (abre o tour da página) |

A página usa a classe `tela-cheia`: ocupa a largura toda da janela, com 24 px de margem de cada lado (16 px em telas de até 760 px).

## 3. Anatomia da tela

De cima para baixo:

1. **Cabeçalho global e abas** (da casca, iguais em todas as telas).
2. **Cabeçalho do Início** (`.heroi`): à esquerda a saudação e a frase de estado; à direita três botões: **Widgets**, **Planejar a semana**, **Pedir ao Claude**. Uma linha fina separa o cabeçalho da grade.
3. **A grade de widgets** (`#wgrade`). No arranjo padrão, de cima para baixo e da esquerda para a direita:

| Linha (y) | Widgets (coluna inicial, largura × altura) |
|---|---|
| 0 | Entregas (0, 6 × 4) · Agenda (6, 3 × 4) · Aprovações (9, 3 × 2) e, embaixo dela, E-mail (9, 3 × 2, y = 2) |
| 4 | Memória, a galáxia (0, 12 × 5) |
| 9 | Primeiros passos (0, 6 × 3) · Finanças (6, 3 × 3) · Treino (9, 3 × 3) |
| 12 | Hábitos (0, 8 × 3) · Diário (8, 4 × 3) |
| 15 | Próximas rotinas (0, 4 × 2) e, embaixo, Uso do plano (0, 4 × 4, y = 17) · artefato "guardar-lisboa" (4, 8 × 6) |

4. **Chat flutuante** (da casca): embaixo, no centro, por cima da tela.

Cada widget (`<section class="wd">`) tem:

- **Topo** (40 px, fundo sutil), da esquerda para a direita:
  - **alça**: um ícone de grade que só aparece ao passar o cursor no widget ou ao receber o foco pelo teclado. Dica: "Arraste para mudar de lugar (ou use as setas; Shift + setas muda o tamanho)".
  - **ícone** do widget.
  - **nome**, que é um link para a área do widget (dica: "Abrir …").
  - marca **novo** (só num app recém-criado).
  - marca **app** (dica "Um app seu") ou **artefato** (dica "Um artefato: vivo, lê as notas").
  - **contagem** (uma pílula com um número; só em Entregas, Aprovações, Agenda e E-mail, e só quando o número é maior que zero).
  - botão **⋯** (dica: "Abrir e tirar do Início").
- **Corpo**: o conteúdo. Rola por dentro quando não cabe.
- **Cinco bordas invisíveis** para mudar o tamanho: direita, esquerda, de baixo e os dois cantos de baixo. Uma linha azul aparece na borda sob o cursor.

## 4. O cabeçalho da tela

### 4.1 Saudação

O título é **"Bom dia"**. No protótipo isto é simulado: o texto é fixo, não muda com a hora.

### 4.2 Frase de estado (tipo A)

Uma frase logo abaixo da saudação, montada assim:

`quinta, 26 de novembro · [vendo só <domínio> ·] <entregas> [e <aprovações>] [· o Claude está preparando mais N].`

| Trecho | Regra | Clique |
|---|---|---|
| Data | No protótipo isto é simulado: a data é fixa ("quinta, 26 de novembro"), o "hoje" dos dados de exemplo. | — |
| "vendo só …" | Só aparece com uma lente de domínio ativa. A pílula é clicável e desliga a lente. Na prática o Início não tem controle que ligue a lente, e ela é limpa ao trocar de área; o trecho existe no código, mas não aparece em uso normal. | desliga a lente |
| "N entrega(s) nova(s)" ou "nenhuma entrega nova" | Entregas não lidas (`loja.novas()`), filtradas pela lente. Singular e plural tratados. | abre `#/entregas` |
| "e N coisa(s) espera(m) o seu ok" | Execuções em estado `aguardando` (`loja.aguardando()`), filtradas pela lente. Some quando é zero. | abre `#/aprovacoes` |
| "· o Claude está preparando mais N" | Execuções rodando ou na fila (`loja.rodando()`). Some quando é zero. | — |

A frase se refaz sozinha a cada mudança da loja (evento `muda`) e a cada troca de lente (evento `lente`). No protótipo a loja simula as execuções com uma batida por segundo, então os números mudam enquanto você olha.

### 4.3 Botão **Widgets** (tipo A)

Abre a janela "Widgets do Início" (seção 7.2). Dica do botão: "Escolher os widgets do Início".

### 4.4 Botão **Planejar a semana** (tipo B)

- **O que faz:** pede a skill `/planejar-semana` ao Claude com um clique, sem digitar.
- **Passo a passo:** clique no botão → aparece o aviso "O Claude começou. Aviso quando o resultado estiver pronto." → você é levado a `#/entregas/<id>`, a entrega desse pedido.
- **Por trás:** `loja.criar('/planejar-semana', { modelo: 'Opus' })`. No produto real seria `claude -p "/planejar-semana"`. No protótipo isto é simulado: a loja anda as etapas do fluxo (ler contexto, Google Agenda, tarefas, hábitos, montar o plano, escrever arquivos, criar os eventos). Como o pedido é seu, **ele não passa por Aprovações**: a etapa "Aguardar você" é dada como feita na hora (o registro diz "o seu pedido já é o ok: seguiu sem passar por Aprovações") e o fluxo segue até o fim. O mesmo fluxo, quando roda por rotina, para nessa etapa e aparece em Aprovações.
- **Celular:** em telas de até 760 px o botão não aparece. Peça pelo chat.

### 4.5 Botão **Pedir ao Claude** (tipo B)

- **O que faz:** põe o cursor no chat flutuante (`app.abrirPaleta()`); se o chat estiver minimizado, reabre. É o mesmo que apertar `/` ou `Ctrl`/`Cmd` + `K`.
- **Passo a passo:** clique → escreva o pedido na barra do chat → Enter. Um pedido que começa com um verbo de ação ou com `/` vira trabalho: o resultado chega em Entregas e o chat avisa.

## 5. A grade de widgets

### 5.1 Medidas

- **12 colunas** de larguras iguais (`COLS = 12`), com 12 px de vão.
- **Linhas de 76 px** de altura, com 12 px de vão (`LINHA = 76`, `VAO = 12`). A grade cresce para baixo sem limite de linhas.
- Cada widget ocupa um retângulo `x, y, w, h` (coluna inicial, linha inicial, largura em colunas, altura em linhas).
- **Sem buracos na vertical:** depois de cada mudança o arranjo é "assentado" (`arrumar`). Cada widget sobe até encostar em quem está acima dele, sem atravessar ninguém. Quem ficou em lugar ocupado desce até caber. Um vizinho não pula para outra linha só porque abriu um buraco lá em cima.
- Os vizinhos deslizam até o lugar novo (animação de 180 ms) em vez de pular.

### 5.2 Tamanhos: pequeno, médio, grande

Cada widget recebe um tamanho de conteúdo conforme as medidas dele (`tamDe`):

| Tamanho | Regra | Classe |
|---|---|---|
| **pequeno** (`p`) | altura de até 2 linhas **ou** largura de até 2 colunas | `.t-p` |
| **grande** (`g`) | largura de 6 colunas ou mais **e** altura de 4 linhas ou mais | `.t-g` |
| **médio** (`m`) | todo o resto | `.t-m` |

Alguns widgets também olham direto a altura (`h`) ou a largura (`w`) para decidir quantos itens mostrar (ver cada widget na seção 6). No celular todo widget é tratado como médio. No tablet a largura considerada é a equivalente em 12 colunas.

O corpo do widget é redesenhado na hora quando o tamanho muda, inclusive durante o gesto de redimensionar.

### 5.3 Arrastar pelo topo para mudar de lugar (tipo A)

**Passo a passo**

1. Ponha o cursor no topo do widget (a faixa do nome). O cursor vira uma mão.
2. Segure o botão esquerdo e mova. O gesto só começa depois de 5 px de movimento (um clique simples não move nada).
3. O widget se solta da grade e segue o cursor, com sombra. Um **retângulo tracejado** fica na grade e mostra onde ele vai assentar.
4. Solte. O widget assenta no retângulo tracejado, o arranjo é compactado e guardado.

**Onde não pega:** clicar no nome (é um link), no botão ⋯ ou num campo não inicia o arrasto. Só o botão esquerdo arrasta.

**A regra dos 70%**

- A posição alvo é a célula mais próxima do canto de cima, à esquerda, do widget arrastado.
- **Lugar livre:** o widget vai para lá.
- **Lugar ocupado:** o widget só toma o lugar do outro quando o **cobre em 70%**. A conta é: área sobreposta ÷ área do menor dos dois. Ou seja, 70% do outro ou, se o arrastado for o menor, 70% de si mesmo. Antes disso ninguém sai do lugar.
- Se o arrastado bate em vários, troca com o mais coberto (entre os que passaram de 70%).
- Quem acabou de trocar só troca de novo depois que o arrastado sair de cima dele (cobertura abaixo de 70%). Isso evita o vai e vem.

**Como fica a troca**

| Situação | Resultado |
|---|---|
| Mesma largura | Os dois trocam de coluna e de linha. |
| Arrastado mais estreito (ou igual) que o outro | O arrastado fica onde o cursor está, dentro da faixa de colunas do outro. O outro fica na coluna dele. |
| Arrastado mais largo | O arrastado fica na coluna do cursor (dentro da grade). O outro fica na coluna dele. |
| O outro está abaixo | O arrastado vai para logo abaixo do outro; o outro sobe para o buraco, se couber. |
| O outro está acima ou ao lado | O arrastado toma a linha do outro; o outro vai para a linha onde o arrastado estava. |

Os vizinhos de linha do arrastado não saem do lugar por causa da troca.

**Rolagem automática**

Enquanto você arrasta, a página rola sozinha quando o cursor chega a menos de **110 px** do fim da janela ou a menos de 110 px abaixo do cabeçalho fixo. Quanto mais perto da borda, mais rápido (de 4 a 24 px por quadro). O widget continua sob o cursor durante a rolagem. Vale só para mover; redimensionar não rola a página.

**Ao soltar**

- O arranjo é guardado (`localStorage`, seção 5.8).
- A marca **novo** do widget arrastado some.
- Enquanto dura o gesto, a seleção de texto fica desligada e os artefatos (iframes) não recebem o cursor.

### 5.4 Redimensionar pelas bordas e cantos (tipo A)

**Bordas**

| Borda | Onde fica | O que muda | Cursor |
|---|---|---|---|
| Direita | faixa de 8 px na borda direita | largura (o lado esquerdo fica parado) | ↔ |
| Esquerda | faixa de 8 px na borda esquerda | largura (o lado direito fica parado) | ↔ |
| De baixo | faixa de 8 px na borda de baixo | altura | ↕ |
| Canto de baixo, à direita | quadrado de 16 px | largura e altura | ⤡ |
| Canto de baixo, à esquerda | quadrado de 16 px | largura e altura | ⤢ |

Não há borda de cima nem cantos de cima: o topo é a área de arrastar.

**Passo a passo**

1. Passe o cursor na borda: aparece uma linha azul (nos cantos, um "L" azul).
2. Segure e puxe. O widget ganha contorno azul e segue o cursor em pixels. O retângulo tracejado mostra em quantas colunas e linhas ele vai assentar.
3. Uma **etiqueta** no canto de baixo, à direita, mostra o tamanho: `colunas × linhas` (sempre na escala de 12 colunas).
4. Os vizinhos abrem espaço enquanto você puxa e o conteúdo se redesenha quando o tamanho muda.
5. Solte: o widget encaixa na grade e o arranjo é guardado.

**Limites**

- **Mínimo de cada widget** (tabela abaixo). O widget não encolhe além dele.
- **Largura máxima:** até a borda da grade (12 colunas).
- **Altura máxima:** 12 linhas.

| Widget | Mínimo (colunas × linhas) | Tamanho padrão no catálogo | No arranjo padrão |
|---|---|---|---|
| Entregas ("O que o Claude deixou pronto") | 3 × 2 | 6 × 4 | 6 × 4 |
| Aprovações ("Esperando o seu ok") | 3 × 2 | 3 × 2 | 3 × 2 |
| Agenda ("Hoje na Agenda") | 3 × 2 | 3 × 4 | 3 × 4 |
| E-mail | 3 × 2 | 3 × 2 | 3 × 2 |
| Diário de hoje | 3 × 2 | 4 × 3 | 4 × 3 |
| Hábitos | 3 × 2 | 8 × 3 | 8 × 3 |
| Memória | 4 × 3 | 12 × 5 | 12 × 5 |
| Próximas rotinas | 3 × 2 | 4 × 2 | 4 × 2 |
| Uso do plano | 3 × 2 | 4 × 3 | 4 × 4 |
| Primeiros passos | 4 × 3 | 6 × 3 | 6 × 3 |
| Widget de app | 3 × 2 | 3 × 3 | 3 × 3 |
| Widget de artefato | 4 × 3 | 6 × 5 | 8 × 6 (só o "guardar-lisboa") |

O "tamanho padrão no catálogo" é o que o widget recebe ao ser posto pela janela Widgets ou ao entrar sozinho.

### 5.5 Teclado (tipo A)

Vale só com a grade em 12 colunas (computador).

1. Use `Tab` até a **alça** do widget (ela aparece ao receber o foco, com contorno azul).
2. Com o foco na alça:

| Tecla | Efeito |
|---|---|
| `←` / `→` | move uma coluna para a esquerda ou para a direita (sem sair da grade) |
| `↑` | sobe uma linha |
| `↓` | passa para baixo do vizinho que está logo abaixo (na mesma faixa de colunas) |
| `Shift` + `←` / `→` | estreita ou alarga em uma coluna (respeita o mínimo e a borda da grade) |
| `Shift` + `↑` / `↓` | diminui ou aumenta a altura em uma linha (do mínimo até 12) |

Depois de cada tecla o arranjo é assentado e guardado, e o foco volta para a alça.

### 5.6 Tablet e celular

O número de colunas depende da **largura da janela** (para o celular) e da **largura da grade** (para o tablet):

| Condição | Colunas | Em geral |
|---|---|---|
| janela com mais de 760 px e grade com 1000 px ou mais | 12 | computador |
| janela com mais de 760 px e grade com menos de 1000 px | 6 | tablet |
| janela com até 760 px | 1 | celular |

A troca acontece sozinha ao redimensionar a janela.

**Tablet (6 colunas)**

- O arranjo de 12 colunas é desenhado pela metade: coluna = metade (para baixo), largura = metade (arredondada, no mínimo 2), e depois assentado.
- Dá para arrastar e redimensionar. O que você mexe é gravado de volta em 12 colunas (coluna × 2, largura × 2).
- O mínimo de largura é a metade do mínimo do widget (arredondada para cima). A etiqueta de tamanho continua na escala de 12.
- O teclado (setas) não funciona.

**Celular (1 coluna)**

- Os widgets ficam empilhados, na ordem do arranjo (por linha e depois por coluna).
- Não há arrastar nem redimensionar: a alça e as bordas somem.
- A altura deixa de seguir a grade: cada widget tem altura mínima de `linhas × 60 px` e cresce com o conteúdo.
- Todo widget é desenhado no tamanho **médio**.
- O menu ⋯ ganha **Subir** e **Descer** (seção 7.1) e fica sempre visível.
- O artefato tem 520 px de altura. O botão "Planejar a semana" some e os botões do cabeçalho quebram de linha.
- Na galáxia, em telas de até 640 px, a legenda vira uma faixa horizontal no pé e esconde as contagens.

A coluna única entra no mesmo ponto em que o estilo do celular tira as alças e as bordas: **janela com até 760 px**.

### 5.7 O que muda sozinho

- **Dados:** a cada mudança da loja os widgets que têm atualização (Entregas, Aprovações, Agenda, E-mail, Diário, Memória (os dois atalhos), Uso do plano, Primeiros passos, Finanças, Treino) refazem o conteúdo, e as contagens do topo são recalculadas. Hábitos, Rotinas, o widget genérico de app e o de artefato só são redesenhados quando mudam de tamanho ou quando a tela é aberta de novo.
- **Widgets novos:** tudo que existe no catálogo e você não tirou entra no Início sozinho (`completar`). Um **app novo** entra no topo (coluna 0, linha 0), com a marca **novo**, empurrando os outros para baixo. Um widget nativo que faltar entra no fim.
- **Artefatos não entram sozinhos:** só quando você marca na janela Widgets.
- **Widgets que deixaram de existir** (um artefato apagado, por exemplo) saem do arranjo.

### 5.8 Como o arranjo é guardado e migrado

- **Onde:** `localStorage`, chave **`lifeos-inicio-v2`**. Vale para este navegador. Sem armazenamento disponível, o arranjo vale só nesta visita.
- **Formato:** `{ itens: [{ id, x, y, w, h, novo? }], fora: [ids que você tirou], vistos: [] }`.
- **Quando grava:** ao soltar um arrasto ou um redimensionamento, a cada tecla, ao pôr ou tirar um widget, ao usar Subir/Descer, ao restaurar e quando um widget entra sozinho.
- **Primeira visita:** sem nada guardado, vale o arranjo padrão (seção 3).
- **Migração da versão anterior:** se não existe `lifeos-inicio-v2` mas existe **`lifeos-inicio-v1`** (o arranjo de antes da galáxia), o seu arranjo antigo é mantido e a Memória vira uma faixa de ponta a ponta (coluna 0, 12 de largura, 5 de altura); os outros se assentam em volta. A chave antiga não é apagada.
- **Outras chaves desta tela:** `lifeos-galaxia-ocultos` (tipos escondidos na galáxia) e `lifeos-passos` (progresso dos Primeiros passos e se o widget foi fechado).

## 6. Os widgets, um por um

### 6.1 Entregas — "O que o Claude deixou pronto" (mostra B e C)

- **Mostra:** as entregas mais recentes, da mais nova para a mais antiga. Cada linha tem o ícone do tipo de entrega (plano, resumo, achado, relatório, rascunho, resposta, coisa nova, problema), o título, uma linha de resumo, um **ponto laranja** se ainda não foi lida (dica "Nova") e há quanto tempo chegou ("agora", "há 5 min", "há 2 h", "há 3 d"). As lidas ficam esmaecidas.
- **De onde vem:** `loja.entregas()` (execuções que já têm entrega), filtradas pela lente de domínio.
- **Contagem no topo:** entregas não lidas (`loja.novas()`).
- **Conforme o tamanho:** mostra `altura × 2 − 1` entregas (no pequeno, `altura × 2 − 2`; sempre ao menos 1). No **pequeno** some a linha de resumo. Exemplos: 6 × 4 lista 7; 3 × 2 lista 2 títulos.
- **Vazio:** "Nenhuma entrega por enquanto." (com lente: "Nenhuma entrega de <domínio> por enquanto.").
- **Clique:** no título abre a entrega (`#/entregas/<id>`); no nome do widget abre `#/entregas`.
- **O Claude por trás:** todo resultado, pedido por você ou feito por rotina, chega em Entregas. O LifeOS é a fonte da verdade.

### 6.2 Aprovações — "Esperando o seu ok" (mostra C)

- **Mostra:** cartões roxos com o que parou para a sua revisão. Em negrito, a ação que falta aprovar (o texto da etapa que pede o ok); embaixo, o título da entrega a que ela pertence.
- **De onde vem:** `loja.aguardando()` (execuções em estado `aguardando`), filtradas pela lente.
- **Contagem no topo:** quantas execuções aguardam.
- **Conforme o tamanho:** mostra `altura − 1` cartões (ao menos 1). Se houver mais, aparece o link **"e mais N"**. Não muda com pequeno, médio ou grande; só com a altura.
- **Vazio:** um ✓ verde e "Nada espera você."
- **Clique:** no cartão abre a aprovação (`#/aprovacoes/<id>`); em "e mais N" e no nome do widget abre `#/aprovacoes`.
- **O Claude por trás:** uma rotina parou antes de agir fora do LifeOS (enviar, pagar, agendar, publicar). Você decide em Aprovações; o widget só avisa. Um pedido que você mesmo fez (pelo chat ou por um botão, como "Planejar a semana") não entra aqui: o pedido já é o ok.

### 6.3 Agenda — "Hoje na Agenda" (tipo A)

- **Mostra, em cima:** os próximos compromissos de hoje, com hora, título e a marca **agora** (borda laranja) no que já começou.
- **Mostra, embaixo:** as tarefas abertas, cada uma com caixa de marcar. Tarefa ligada a uma skill mostra a etiqueta da skill ao lado.
- **De onde vem:** compromissos de `itensDoDia()` (`dados/agenda.js`): só o que tem horário, sem hábitos, na lente, em ordem de início, do "agora" em diante. No protótipo isto é simulado: o "agora" é fixo em 10:30. Tarefas de `loja.tarefas` (não feitas, não descartadas, na lente).
- **Contagem no topo:** tarefas abertas.
- **Conforme o tamanho:** no **pequeno**, só o próximo compromisso e uma linha "N tarefas abertas". Nos outros, até `altura − 2` compromissos e até `altura − 2` tarefas (ao menos 1 de cada).
- **Vazio:** "Nada mais com horário hoje." e "Tudo feito por hoje."
- **Clique:** no compromisso abre o item na Agenda (`#/agenda/item/<id>`); no nome do widget abre `#/agenda/hoje`.
- **Marcar tarefa:** marque a caixa. Depois de 250 ms a tarefa é concluída (`loja.marcarTarefa`) e sai da lista. Vale na hora, sem IA.

### 6.4 E-mail (mostra C)

- **Mostra:** um número grande e "precisa de você" / "precisam de você". Com altura suficiente, a lista desses e-mails: remetente, assunto e hora.
- **De onde vem:** `dados/email.js`, e-mails do grupo "Precisa de você" que ainda estão na caixa (não feitos, não arquivados).
- **Contagem no topo:** o mesmo número.
- **Conforme o tamanho:** lista `(altura − 2) × 2` e-mails. Com 2 linhas de altura (o padrão) mostra só o número; com 3, dois e-mails; com 4, quatro. Não muda com pequeno, médio ou grande; só com a altura.
- **Clique:** na linha abre o e-mail (`#/email/<id>`); no nome do widget abre `#/email`.
- **O Claude por trás:** a rotina de triagem classifica a caixa e separa o que pede resposta ou decisão sua.

### 6.5 Diário — "Diário de hoje" (tipo A)

- **Mostra:** a pergunta do dia; um trecho do que você já escreveu hoje (até 160 caracteres, entre aspas, no máximo 3 linhas), se houver; cinco **carinhas** de humor (Difícil, Cansado, Neutro, Bom, Ótimo), com a de hoje destacada; e um botão **Escrever** (laranja, se ainda não há texto) ou **Continuar** (se já há).
- **De onde vem:** `dados/diario.js` (`PERGUNTA`, `diarioHoje.respostas[0]`, `diarioHoje.humor`).
- **Conforme o tamanho:** no **pequeno** a pergunta some.
- **Clique:** as carinhas e o botão abrem `#/diario`. O widget não grava o humor: é no Diário que você escreve e marca. O nome do widget também abre `#/diario`.
- **O Claude por trás:** nada aqui. A rotina `/diario` lê o que você escreveu e procura padrões.

### 6.6 Hábitos, com o gráfico 3D "skyline" (tipo A)

- **Topo do corpo:** "**18 dias** de sequência · N dias com hábitos no ano". No protótipo isto é simulado: os "18 dias" são um texto fixo. N é a contagem de dias com algum hábito em `loja.habitos`.
- **Gráfico (modo padrão):** um mapa de calor. Cada coluna é uma semana, cada quadradinho um dia (de segunda, em cima, a domingo, embaixo). A cor tem 5 níveis: quanto mais forte, mais hábitos feitos no dia. Passar o cursor mostra "N de 6 hábitos · dia, há K semanas". Embaixo, a legenda "Menos … Mais".
- **De onde vem:** `loja.habitos`, 52 semanas × 7 dias, cada valor de 0 a 1 (a fração dos 6 hábitos feitos no dia). O valor de hoje é sincronizado com os hábitos marcados na Agenda (`sincHabitos`).
- **Conforme o tamanho:**
  - Semanas mostradas: 8 no **pequeno**; nos outros, de 12 a 52 conforme a largura (`largura × 5,5`, arredondado para baixo): 8 colunas mostram 44 semanas; 10 ou mais mostram as 52.
  - A legenda "Menos … Mais" some no pequeno.
  - O seletor **Gráfico | Skyline 3D** só aparece com 6 colunas de largura ou mais (ou no tamanho grande). No celular ele não aparece.
- **Skyline 3D:** clique em **Skyline 3D**. A cena carrega na primeira vez (three.js) e mostra as 52 semanas em barras: uma por dia, mais alta e mais laranja quanto mais hábitos. Arraste para os lados para girar; passe o cursor numa barra para ver "N de 6 hábitos · dia". Clique em **Gráfico** para voltar. Detalhes do componente na seção 9.2.
- **Estados:** sem WebGL (ou sem acesso ao three.js), a área mostra "3D indisponível neste navegador". Mudar o tamanho do widget volta para o modo Gráfico.
- **Clique:** o nome do widget abre `#/agenda/habitos`.
- **O Claude por trás:** nada. Marcar hábito é só gravar num arquivo; ele lê esse histórico quando planeja a semana.

### 6.7 Memória, a galáxia 3D (tipo A; mostra o que o Claude lê)

O corpo inteiro é a galáxia, sobre um fundo de espaço que é o mesmo nos dois temas. Por cima dela: dois atalhos (em cima, à esquerda), a legenda (embaixo, à esquerda) e três botões de zoom (em cima, à direita). O nome do widget abre `#/memoria`. Tudo sobre a galáxia está na seção 8.

- **Conforme o tamanho:** só a área da cena muda. O mínimo de 4 × 3 impede que o widget chegue ao tamanho pequeno.

### 6.8 Próximas rotinas (mostra C)

- **Mostra:** uma lista com um relógio, o nome da rotina e quando ela roda de novo.
- **De onde vem:** `loja.rotinas` (campos `nome` e `proxima`), na ordem da loja.
- **Conforme o tamanho:** mostra `altura × 2 − 1` rotinas (ao menos 2). Com 2 linhas de altura, 3 rotinas. Não muda com pequeno, médio ou grande; só com a altura.
- **Clique:** as linhas não são clicáveis. O nome do widget (ou "Abrir Rotinas" no ⋯) leva a `#/rotinas`.
- **O Claude por trás:** roda cada rotina sozinho, no horário dela.

### 6.9 Uso do plano (tipo A)

- **Mostra:** barras de medidor, como os limites do plano do Claude:
  - **Sessão atual:** percentual usado e "reinicia em X h Y min".
  - **Semana · todos os modelos:** percentual e quando reinicia.
  - **Semana · Opus:** percentual e quando reinicia.
  - **O que mais usou nesta semana:** os 3 fluxos (skills ou rotinas) que mais consumiram nos últimos 7 dias, cada um como fração do limite da semana.
  - Rodapé: "Plano <nome> · sem cobrança por uso: os limites reiniciam sozinhos".
- **Cores da barra:** azul até 59%; amarela de 60% a 84%; vermelha de 85% em diante.
- **De onde vem:** `loja.plano` e o consumo de `loja.execucoes`. No protótipo isto é simulado: os percentuais são dados de exemplo.
- **Conforme o tamanho:** no **pequeno**, só Sessão e Semana. No **médio** e no **grande**, também a barra do Opus e "O que mais usou".
- **Clique:** o nome do widget abre `#/insights`.

### 6.10 Primeiros passos (tipo A)

- **Mostra:** "N de 5", uma barra de progresso e cinco passos. Os que faltam vêm primeiro; os feitos ficam riscados, com um ✓ verde e sem botão. A lista rola dentro do widget.
- **De onde vem:** `localStorage`, chave `lifeos-passos`.

| Passo | Texto | O botão **Fazer** | Marca-se sozinho quando… |
|---|---|---|---|
| `pedir` | Faça um pedido ao Claude | põe o cursor no chat | você faz um pedido que vira trabalho (pelo chat ou por uma tela) |
| `pipeline` | Veja como um resultado foi feito | abre a execução que está rodando (ou a mais recente) em Atividade | você abre a página de uma execução |
| `aprovar` | Aprove algo que espera você | abre a primeira aprovação pendente (ou a lista) | você aprova algo |
| `tema` | Troque o tema | troca o tema na hora | você troca o tema pelo botão de sol/lua |
| `tour` | Faça o tour de uma página | abre o tour desta página | um tour é aberto |

- **Tirar:** pelo ⋯ → "Tirar do Início". O widget fica marcado como fechado e não volta sozinho. Para trazer de volta, marque-o na janela Widgets.
- **Conforme o tamanho:** o conteúdo é o mesmo; maior, cabem mais passos sem rolar.
- **Clique no nome:** leva a `#/` (o próprio Início).

### 6.11 Widgets de app (mostra C)

Todo app tem um widget, com a marca **app** no topo. O nome abre o app (`#/apps/<id>`).

**Finanças**

- **Mostra:** o gasto do mês em número grande, "de R$ <orçamento>"; uma barra do quanto do orçamento já foi; "X% do orçamento de <mês>"; as categorias mais perto do teto, cada uma com barra e percentual (a barra fica amarela acima de 90%); e um aviso no pé quando uma conta espera o seu ok (link para a aprovação) ou já foi paga.
- **De onde vem:** `dados/apps-vida.js` (`fin`) e o estado da execução que paga a conta, na loja.
- **Conforme o tamanho:** nenhuma categoria no **pequeno**, 2 no **médio**, 4 no **grande**.

**Treino**

- **Mostra:** o treino de hoje em destaque, com o horário; o detalhe e "N de M exercícios"; a semana em sete barras (verde = feito, laranja = hoje, tracejado = descanso), com a inicial do dia; "N de M sessões na semana"; e a primeira frase da nota do Claude sobre o treino.
- **De onde vem:** `dados/apps-vida.js` (`treino`).
- **Conforme o tamanho:** a nota some no **pequeno**.

**App novo (widget genérico)**

- **Mostra:** "N notas em <pasta>/" (arquivos da pasta do app, sem o `CLAUDE.md`), a descrição do app e as skills dele.
- **Como aparece:** quando o Claude termina um `/criar-app`, o app entra em Apps e o widget entra **sozinho no topo** do Início, com a marca **novo**. A marca some quando você arrasta ou redimensiona esse widget. No protótipo isto é simulado: o app é criado em memória a partir do pedido.
- **O Claude por trás (B):** cria a pasta, a tela e a skill do app. A entrega dele traz o link "Ver no Início".

### 6.12 Widgets de artefato (tipo A; o artefato foi feito por B)

- **Mostra:** o próprio artefato rodando dentro do widget, numa caixa isolada (um `iframe` sem acesso ao resto do app). Você usa ali mesmo: uma calculadora, um gráfico, uma página. O artefato acompanha o tema.
- **Marca no topo:** **artefato**.
- **Como pôr:** artefato não entra sozinho. Abra **Widgets**, grupo **Artefatos**, e marque. O arranjo padrão já traz um.
- **Conforme o tamanho:** o artefato ocupa o corpo inteiro e se adapta ao espaço. No celular tem 520 px de altura.
- **Clique:** o nome abre a nota do artefato na Memória (`#/memoria/<nota>`).
- **Durante um arrasto:** os artefatos não recebem o cursor (para o gesto não "cair" dentro deles).

## 7. Menus, janelas e opções

### 7.1 O menu "⋯" de cada widget (tipo A)

Clique no ⋯ do topo do widget. O menu abre abaixo do botão (ou acima, se não couber). Fecha ao clicar num item, fora dele, de novo no ⋯ ou com `Esc`.

| Item | Onde aparece | O que faz |
|---|---|---|
| (título) | sempre | o nome do widget |
| **Subir** | só no celular | troca o widget de lugar com o anterior na ordem (por linha e depois por coluna) |
| **Descer** | só no celular | troca com o seguinte |
| **Abrir <área>** | sempre | leva à tela do widget (a mesma do nome) |
| **Tirar do Início** | sempre | remove o widget da grade e avisa: "<nome> saiu do Início. Para trazer de volta, use **Widgets**." |

- Um widget tirado entra na lista `fora` do arranjo e **não volta sozinho**.
- Tirar os **Primeiros passos** também marca `fechado` em `lifeos-passos`.
- **Subir/Descer** trocam as posições dos dois widgets (coluna e linha de um pelo outro) e reassentam a grade. Os tamanhos e o resto do arranjo do computador ficam como estavam.

### 7.2 A janela "Widgets do Início" (tipo A)

Abre pelo botão **Widgets** do cabeçalho.

- **Topo:** o título "Widgets do Início" e um × para fechar.
- **Texto:** "No Início, arraste um widget pelo topo para mudar de lugar e puxe as bordas dele para mudar o tamanho, como numa janela."
- **Três grupos**, cada um com uma lista de caixas de marcar:

| Grupo | Legenda | O que lista |
|---|---|---|
| **Do LifeOS** | vêm com o LifeOS e entram no Início sozinhos | os dez widgets nativos |
| **Seus apps** | todo app que você cria ganha um | um widget por app |
| **Artefatos** | um artefato vivo também pode ficar aqui | um widget por artefato |

- **Cada linha:** caixa de marcar, ícone, nome e o tamanho padrão (`colunas × linhas`).
- **Pôr:** marque a caixa. O widget entra **no topo** (coluna 0, linha 0), no tamanho padrão, e empurra os outros para baixo. Vale na hora, com a janela aberta.
- **Tirar:** desmarque. O widget sai e os outros sobem.
- **Restaurar o arranjo original:** volta ao arranjo padrão, esvazia a lista do que você tirou e avisa "O Início voltou ao arranjo original.". Apps criados depois continuam no Início (entram no topo).
- **Fechar:** **Pronto**, o ×, um clique fora da janela, ou `Esc` (fecha a janela de cima, mesmo com o foco fora dela).
- **Rolagem:** a lista rola por dentro quando há muitos artefatos.

## 8. A galáxia 3D (widget da Memória)

Componente `galaxia` de `assets/tres.js`; os dados vêm de `corposDaGalaxia()` em `_widgets.js`.

### 8.1 O que cada coisa é

| Elemento | O que é | Cor | Onde fica | Clique abre |
|---|---|---|---|---|
| **Ponto central** | o **Claude**: um núcleo branco quente com dois halos laranja que "respiram". Fica fixo. | laranja `#ff6a2b` | centro | `#/claude` |
| **Skills** | uma por skill (`loja.skills`) | azul `#4f9bff` | 1ª órbita (raio 1,25; uma volta a cada 90 s) | a skill (`#/skills/<nome>`) |
| **Rotinas** | uma por rotina (`loja.rotinas`) | amarelo `#e6a817` | 2ª órbita (raio 1,95; 130 s) | a rotina, ou `#/rotinas` |
| **Apps** | as partes nativas com pasta de registros (Agenda, E-mail, Diário, Entregas) e os seus apps (Finanças, Treino, os criados). Pontos maiores. | verde `#1fc28a` | 3ª órbita (raio 2,85; 200 s) | o app ou a área |
| **Notas dos apps** | as notas da pasta de cada app, como **luas** numa nuvem em volta dele (as 600 mais recentes por app) | verde-claro `#7fe0bd` | em volta de cada app (uma volta a cada 40 a 90 s) | a nota na Memória |
| **Artefatos** | um por artefato | rosa `#ef6fa3` | 4ª órbita (raio 3,75; 260 s) | a nota do artefato na Memória |
| **Notas** | as suas notas (as pastas da gaveta Notas), em **braços** espirais, **um por pasta** | branco-azulado `#dfe4ff` | disco de fora (raio de 4,5 a 6,7; 380 s) | a nota na Memória |

- As quatro primeiras órbitas têm um **anel fino** na cor do tipo.
- A **poeira** (o bojo quente, os três braços de fundo, as estrelas) é decoração: não representa dados e não reage ao cursor.
- Cada coisa cai sempre no mesmo lugar (a posição é calculada a partir do nome).
- O que não entra: arquivos `CLAUDE.md`, arquivos soltos na raiz e, no disco de notas, as notas de registros (essas são luas dos apps) e as notas de artefatos (essas são os pontos rosa).

### 8.2 Legenda: ligar e desligar tipos (tipo A)

- **Onde:** embaixo, à esquerda. Seis linhas, nesta ordem: **Skills, Rotinas, Apps, Notas dos apps, Artefatos, Notas**. Cada uma tem a bolinha na cor do tipo, o nome e a contagem de pontos.
- **Como usar:** clique numa linha para esconder o tipo; clique de novo para mostrar. Dica: "Mostrar ou esconder <tipo>".
- **Escondido:** a linha fica esmaecida e a bolinha vira um aro vazio. Os pontos somem, não respondem ao cursor nem ao clique, não ganham rótulo, e o anel da órbita some junto.
- **Fica guardado:** `localStorage`, chave **`lifeos-galaxia-ocultos`** (a lista dos tipos escondidos). Na próxima visita a galáxia já abre assim.
- **Regras:** o Claude não pode ser escondido. "Apps" e "Notas dos apps" são independentes (esconder os apps não esconde as luas).

### 8.3 Zoom (tipo A)

- **Só depois de clicar dentro do widget.** Antes do clique, a roda do mouse **rola a página** e aparece por 1,4 s o aviso **"Clique aqui dentro para usar o zoom"**.
- **Ativar:** clique (ou arraste) em qualquer ponto da área da galáxia. A legenda e os botões contam como "dentro".
- **Desativar:** clique em qualquer lugar fora do widget. A roda volta a rolar a página.
- **Roda do mouse:** para a frente aproxima, para trás afasta. O zoom acontece **no ponto sob o cursor** (ele fica parado enquanto o resto cresce). O gesto de pinça do trackpad também funciona.
- **Limites:** de 0,07 (bem perto) a 1,6 (mais afastado que o inicial); 1 é o enquadramento do começo, com o disco de ponta a ponta. Já todo afastado, a roda para trás volta a rolar a página.
- **Botões** (em cima, à direita), que funcionam mesmo sem o clique prévio:

| Botão | Dica | Efeito |
|---|---|---|
| **+** | Aproximar | chega 30% mais perto, com transição suave |
| **−** | Afastar | afasta na mesma proporção |
| **alvo** | Recentrar | volta ao ângulo, à inclinação, ao zoom e ao centro do começo |

### 8.4 Girar, inclinar e deslocar (tipo A)

| Gesto | Efeito |
|---|---|
| Arrastar com o botão esquerdo, para os lados | gira a galáxia em volta do centro |
| Arrastar com o botão esquerdo, para cima ou para baixo | inclina a vista (de quase de lado, uns 7°, até quase de cima, uns 79°) |
| Arrastar com o **botão direito**, com o botão do meio ou com **`Shift`** + arrastar | desloca o plano (o ponto que fica no centro da vista), até 95% do raio do disco |

- O menu de contexto do navegador fica desligado sobre a galáxia.
- O cursor é uma mão aberta; fechada enquanto você arrasta; um dedo apontando sobre um ponto.
- No toque, o gesto vertical rola a página.

### 8.5 Dica ao passar o cursor e clique (tipo A)

- **Passar o cursor** num ponto: ele cresce e brilha, e aparece uma dica com:
  - o **nome** (o título da nota, o nome da skill, do app…);
  - uma bolinha na cor do tipo, o **tipo** ("Skill", "Rotina", "App", "Nota de <app>", "Artefato", "Nota", "O centro") e o **grupo** (a pasta da nota, ou a forma do artefato);
  - um **resumo** de uma linha, quando há (a descrição da skill, o horário da rotina, a primeira frase da nota, com até 120 caracteres);
  - "Clique para abrir".
- A dica segue o ponto e muda de lado para não sair do widget.
- Entre um app e as luas em volta dele, o app ganha.
- **Clique** (sem arrastar; menos de 5 px de movimento) num ponto: abre a referência (coluna "Clique abre" da tabela 8.1).

### 8.6 Rótulos conforme o zoom

Os nomes aparecem sob os pontos conforme você se aproxima:

| Tipo | Aparece quando o zoom é… |
|---|---|
| Claude, Apps | sempre |
| Skills, Rotinas | menor que 0,62 |
| Artefatos | menor que 0,55 |
| Notas | menor que 0,34 |
| Notas dos apps | menor que 0,30 |

- No máximo **70 rótulos** ao mesmo tempo.
- Prioridade: Claude, apps, skills, rotinas, artefatos, notas, notas dos apps; dentro do mesmo tipo, os mais perto do centro da vista.
- Rótulos não se sobrepõem (o que não cabe fica de fora) e o ponto sob o cursor não mostra rótulo (ele tem a dica).

### 8.7 Atalhos de Caixa de entrada e Triagem (A; mostram B)

Em cima, à esquerda:

| Atalho | Número | Clique |
|---|---|---|
| **Caixa de entrada** | capturas que ainda esperam destino (`entradaPendente()`) | `#/memoria/entrada` |
| **Triagem** | propostas abertas do Claude para as suas notas (`jardimPendente()`) | `#/memoria/triagem` |

Os números se atualizam a cada mudança da loja.

### 8.8 Movimento reduzido e outros estados

- **Movimento reduzido:** com o sistema pedindo menos movimento (`prefers-reduced-motion`) ou com **Movimento** desligado em Configurações, as órbitas e o disco param, os pontos param de cintilar, o Claude para de respirar e as transições de câmera ficam instantâneas. Girar, zoom, dica e clique continuam funcionando.
- **Fora da tela:** a cena para de desenhar quando o widget sai da área visível e volta quando ele reaparece.
- **Carregando:** a cena aparece quando o three.js termina de carregar (vem de uma CDN); até lá, só o fundo, a legenda e os botões.
- **Erro:** sem WebGL ou sem acesso ao three.js, aparece "3D indisponível neste navegador". A legenda e os botões continuam na tela: a legenda ainda marca e guarda a escolha, e os botões de zoom não fazem nada.
- **Tema:** a galáxia não muda com o tema claro ou escuro.

## 9. Os outros componentes 3D

Todos vêm de `assets/tres.js`, carregado sob demanda (`app.tres()`), e seguem o mesmo molde: um canvas que preenche o elemento, cores lidas do tema (trocam junto com ele), desenho pausado fora da tela, respeito ao movimento reduzido e a mensagem "3D indisponível neste navegador" quando o WebGL falha.

### 9.1 `esfera`

- **O que é:** uma esfera de partículas (casca, núcleo brilhante e um anel orbital), em duas paletas (laranja e branca). Representa o "Second Brain".
- **Onde aparece:** hoje em **nenhuma tela do app**: o widget da Memória, que a usava, passou a ser a galáxia. A função continua em `assets/tres.js`, disponível para quem quiser usá-la.
- **Como se interage (na demonstração):** arrastar gira e inclina; mover o cursor dá um leve balanço; passar o cursor a faz brilhar; `pulso()` dá um impulso no giro.

### 9.2 `skyline`

- **O que é:** um gráfico de contribuições em 3D, no estilo GitHub Skyline. Uma barra por dia sobre uma placa; as semanas no comprimento e os 7 dias na profundidade. A altura e a cor (do fundo até a cor da marca) crescem com o valor (0 a 1). Dia zerado é uma lajota baixa e cinza.
- **Onde aparece:**
  - **Início → Hábitos**, no seletor **Skyline 3D** (52 semanas de hábitos);
  - **Apps → Treino**, no seletor do gráfico de volume (52 semanas de volume de treino).
- **Como se interage:**
  - **Arrastar para os lados** gira a cena; ela se reenquadra para caber.
  - **Passar o cursor** numa barra a levanta e destaca, e mostra a dica (no Início: "N de 6 hábitos · dia").
  - Parada, a cena balança de leve. As barras "nascem" do chão ao abrir.
  - Não tem zoom nem clique.

### 9.3 `pipeline`

- **O que é:** o grafo de etapas de uma execução, como o do GitHub Actions, com profundidade. Cada etapa é uma laje com uma luz de estado, o nome e a duração; as dependências são tubos. As colunas vão da esquerda para a direita, na ordem das dependências; etapas paralelas ficam empilhadas.
- **Estados:** concluída (verde, ✓), rodando (amarelo, com anel girando e halo pulsando, "rodando…"), na fila (cinza, "na fila"), falhou (vermelho, ✕, "falhou"), aguardando você (roxo, pausa, "aguardando você"). Grãos de luz correm pelos tubos cuja etapa de origem terminou. Quando uma etapa muda de estado, a laje dá um salto; quando termina, um pulso corre pelos tubos de saída.
- **Onde aparece:**
  - **Claude → Atividade → uma execução** (`#/atividade/<id>`), na caixa "Pipeline", com o seletor **3D | Lista**;
  - **Claude → Skills → uma skill** (`#/skills/<nome>`), com o mesmo seletor.
- **Como se interage:**
  - **Arrastar** orbita o plano, dentro de limites.
  - **Passar o cursor** levanta a laje.
  - **Clicar** numa laje: na execução, abre o registro daquela etapa e rola até ele; na skill, rola até o passo correspondente do texto.
  - Em telas com menos de 640 px as duas páginas abrem em **Lista**. Se o 3D falhar, fica só a lista.

### 9.4 `aneis` (de `assets/tres-vida.js`)

- **O que é:** os anéis de recuperação do app Treino: três arcos concêntricos com volume, cada um preenchido conforme o seu valor (0 a 100%).
- **Onde aparece:** **Apps → Treino** (`#/apps/treino`).
- **Como se interage:** arrastar gira; solta e, depois de 2 s, a cena volta devagar à posição de repouso; passar o cursor num anel o destaca e acende o item correspondente da legenda ao lado.

### 9.5 Ligar e desligar o movimento

Em **Configurações**, o campo **Movimento** para as cenas 3D: elas deixam de girar sozinhas, mas ainda dá para girar arrastando. Se o sistema já pede menos movimento (`prefers-reduced-motion`), as cenas nascem paradas. As cenas de `tres.js` (galáxia, skyline, pipeline, esfera) acompanham a troca na hora, sem recarregar. Os anéis do Treino (`tres-vida.js`) também respeitam o campo, mas leem a escolha uma vez, ao abrir a tela do Treino.

## 10. Tabela-resumo

| Ação | Como fazer | Resultado |
|---|---|---|
| Ir ao Início | aba Início, logo, ou `g` `i` | abre `#/` |
| Ver entregas novas | clique no número da frase de estado | abre Entregas |
| Ver o que espera o seu ok | clique no trecho "esperam o seu ok" | abre Aprovações |
| Escolher os widgets | botão **Widgets** → marcar ou desmarcar | o widget entra no topo ou sai, na hora |
| Voltar ao arranjo padrão | **Widgets** → **Restaurar o arranjo original** | arranjo padrão; nada mais fica "tirado" |
| Pedir o plano da semana | botão **Planejar a semana** | o Claude começa; abre a entrega do pedido |
| Fazer um pedido livre | botão **Pedir ao Claude**, ou `/` | cursor no chat flutuante |
| Mover um widget | arrastar pelo topo | vai para o lugar livre, ou troca ao cobrir 70% do outro |
| Rolar enquanto arrasta | levar o cursor perto do alto ou do fim da janela | a página rola sozinha |
| Mudar a largura | puxar a borda direita ou a esquerda | largura nova, do mínimo até a borda da grade |
| Mudar a altura | puxar a borda de baixo | altura nova, do mínimo até 12 linhas |
| Mudar os dois | puxar um canto de baixo | largura e altura |
| Mover pelo teclado | `Tab` até a alça → setas | uma coluna ou linha por tecla |
| Redimensionar pelo teclado | alça em foco → `Shift` + setas | uma coluna ou linha por tecla |
| Abrir a área de um widget | clique no nome, ou ⋯ → **Abrir** | abre a tela correspondente |
| Tirar um widget | ⋯ → **Tirar do Início** | o widget sai e não volta sozinho |
| Reordenar no celular | ⋯ → **Subir** / **Descer** | troca de lugar com o vizinho, sem desfazer o arranjo do computador |
| Abrir uma entrega | clique no título, no widget Entregas | abre a entrega |
| Revisar uma aprovação | clique no cartão, no widget Aprovações | abre a aprovação |
| Concluir uma tarefa | marcar a caixa, no widget Agenda | a tarefa é concluída e sai da lista |
| Abrir um compromisso | clique no compromisso | abre o item na Agenda |
| Abrir um e-mail | clique na linha (widget com 3 linhas ou mais) | abre o e-mail |
| Escrever no diário | carinha, **Escrever** ou **Continuar** | abre o Diário |
| Ver hábitos em 3D | Hábitos → **Skyline 3D** | o ano em barras; arrastar gira |
| Seguir os primeiros passos | **Fazer** em cada passo | leva ao lugar do passo; marca-se ao concluir |
| Ativar o zoom da galáxia | clique dentro do widget da Memória | a roda passa a dar zoom |
| Aproximar ou afastar | roda do mouse, ou **+** / **−** | zoom no ponto sob o cursor |
| Recentrar a galáxia | botão do alvo | volta à vista do começo |
| Girar e inclinar a galáxia | arrastar | muda o ângulo |
| Deslocar a galáxia | botão direito ou `Shift` + arrastar | muda o centro da vista |
| Saber o que é um ponto | passar o cursor | dica com nome, tipo e resumo |
| Abrir um ponto | clique no ponto | abre a skill, a rotina, o app, o artefato ou a nota |
| Esconder um tipo na galáxia | clique na linha da legenda | o tipo some e a escolha fica guardada |
| Ver a caixa de entrada ou a triagem | atalhos em cima da galáxia | abre a tela na Memória |
| Fazer o tour desta tela | `?` no cabeçalho ou a tecla `?` | tour com 28 regiões (27 visíveis no arranjo padrão) |

## 11. Ligações com outras telas e contexto do chat

### De onde se chega

Aba Início, logo, trilha "LifeOS", `g` `i`, "Voltar ao Início" da página não encontrada, e o link "Ver no Início" da entrega de um app novo.

### Para onde leva

| De | Para |
|---|---|
| Frase de estado | `#/entregas`, `#/aprovacoes` |
| Planejar a semana | `#/entregas/<id>` (o pedido recém-criado) |
| Widget Entregas | `#/entregas`, `#/entregas/<id>` |
| Widget Aprovações | `#/aprovacoes`, `#/aprovacoes/<id>` |
| Widget Agenda | `#/agenda/hoje`, `#/agenda/item/<id>` |
| Widget E-mail | `#/email`, `#/email/<id>` |
| Widget Diário | `#/diario` |
| Widget Hábitos | `#/agenda/habitos` |
| Widget Memória | `#/memoria`, `#/memoria/entrada`, `#/memoria/triagem` |
| Galáxia (clique num ponto) | `#/claude`, `#/skills/<nome>`, `#/rotinas[/<id>]`, `#/agenda`, `#/email`, `#/diario`, `#/entregas`, `#/apps/<id>`, `#/memoria/<caminho da nota>` |
| Widget Rotinas | `#/rotinas` |
| Widget Uso do plano | `#/insights` |
| Primeiros passos | o chat, `#/atividade/<id>`, `#/aprovacoes[/<id>]`, o botão de tema, o tour |
| Widget de app | `#/apps/<id>` (e, em Finanças, a aprovação da conta) |
| Widget de artefato | `#/memoria/<nota do artefato>` |

### Contexto no chat flutuante

- No Início, a etiqueta de contexto do chat mostra **"Início"**. Um pedido feito ali vai com "(sobre Início)".
- O Início não tem um trecho de texto que o chat cite: a resposta fala do estado geral (entregas novas, coisas esperando o seu ok, tarefas abertas).
- Nenhum widget abre uma conversa pronta no chat. O botão **Pedir ao Claude** e o passo "Faça um pedido ao Claude" só põem o cursor na barra.
- Para falar de algo específico (uma entrega, uma nota, um e-mail), abra a tela dele pelo widget: lá o chat passa a ver aquele item.

## 12. O tour desta tela

A rota `''` tem um tour com 28 regiões (em `inicio.js`): a saudação e o estado, os três botões do cabeçalho, a grade, o topo do widget (arrastar), o nome e a contagem, as bordas (redimensionar), o menu ⋯, cada widget padrão, as quatro partes da galáxia (a cena, a legenda, o zoom, os atalhos), o seletor Gráfico/Skyline 3D e o widget genérico de app. As abas e o chat flutuante não fazem parte dele: estão no capítulo "O que aparece em todas as telas" do tour completo. Regiões cujo elemento não está na tela são puladas: no arranjo padrão do computador aparecem 27 (não há app novo); no celular, 24 (somem Planejar a semana, as bordas e o seletor do Skyline).

## 13. Com a ponte (o produto)

O que o protótipo simulava e agora é real (`front/assets/clientes/inicio.js`):

| Widget ou parte | De onde vem |
|---|---|
| Saudação e data | O relógio da ponte, no fuso dela: "Bom dia" (5 h–12 h), "Boa tarde" (12 h–18 h), "Boa noite". |
| Frase de estado, Entregas, Aprovações | As execuções, entregas e aprovações da loja (fatias do estado e SSE). |
| Hoje na Agenda | Os eventos de hoje com horário (fatia `eventos`) e as tarefas abertas (fatia `tarefas`: as de hoje, depois as atrasadas, as sem data e as próximas). O "agora" é a hora da ponte. Marcar a caixa é `PATCH /api/tarefas/:id` otimista (volta, com aviso, se a ponte recusar). |
| E-mail | Os cabeçalhos da fatia `email`, grupo "Precisa de você", ainda na caixa. |
| Diário de hoje | A nota de hoje, pelo cliente do Diário. |
| Hábitos | `grade_habitos` (52 semanas, da ponte); a sequência é a conta real dos dias seguidos com algum hábito; a dica diz "N de M hábitos" com os hábitos diários que valem. |
| Memória (galáxia) | `GET /api/galaxia` (o índice do cofre), carregada ao abrir o Início; os atalhos contam `GET /api/entrada` e `GET /api/triagem?estado=pendente`. |
| Próximas rotinas | As rotinas ligadas da loja, em ordem da próxima a rodar (`proxima`). |
| Uso do plano | Só a fatia `uso` da frente de uso (e o SSE `muda` com `recurso: "uso"`; sem o dado junto, relê `GET /api/uso`). As janelas são as do plano do Claude (o mesmo que o `/usage`: sessão de 5 h, semana e as semanas por modelo, com quando reiniciam), lidas pela ponte sem chamar o modelo; sem leitura, cada medidor fica vazio ("sem leitura ainda") com o motivo; nunca um percentual estimado do custo. "O que mais usou nesta semana" soma o ≈% da semana de cada execução (a diferença antes/depois, aproximada), da fatia `maisUsou`. |
| Widgets de artefato | Os de `ARTEFATOS` e os das chaves `inicio_artefatos` (a lista que o "Virar widget no Início" da Memória grava) e `widgets_extra` (a antiga) das preferências (`"slug"`, `"artefato:slug"` ou `{ id, titulo, tipo, nota }`), que entram no topo uma vez. |
| O arranjo | `localStorage` (`lifeos-inicio-v2`) e `.lifeos/preferencias.json`, na mesma chave, com `quando`: vale o mais novo. Um navegador sem arranjo seu abre o das preferências; a mudança feita em outro navegador chega pelo SSE (fora do meio de um gesto). A cópia para o cofre sai 0,5 s depois do último gesto. |
| Planejar a semana | `POST /api/execucoes` com `/planejar-semana` (origem você, Opus). |
