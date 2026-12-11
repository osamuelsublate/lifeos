# Apps: o índice, a entrevista do "Novo app" e as telas de Finanças, Treino e de um app novo

> Fonte: `assets/paginas/apps.js` (o índice, a ajuda "?" e a entrevista do "Novo app"), `assets/paginas/_apps.js` (a lista dos apps e os fixados no menu), `assets/paginas/apps-vida.js` (as telas de Finanças e Treino), `assets/paginas/apps-novos.js` (a tela de um app recém-criado), `assets/paginas/apps.css` e `assets/paginas/apps-vida.css` (estilos), `assets/dados/apps.js` e `assets/dados/apps-vida.js` (dados de exemplo), o trecho `registrarEntrega('/criar-app', …)` de `assets/paginas/_widgets.js` (o que acontece quando o app fica pronto) e `assets/tres-vida.js` / `assets/tres.js` (as cenas 3D do Treino).
>
> Os valores, nomes e datas que aparecem nas telas (gastos, contas, exercícios, cargas) são **dados de exemplo** e não estão descritos aqui. Este documento descreve só o comportamento.

## 0. No LifeOS real (o que mudou do protótipo)

- **Um app é um manifesto**, `.lifeos/apps/<slug>/app.yaml`, e não código: a tela é uma lista de blocos da biblioteca
  fixa (`ponte/src/apps/blocos.ts`: `tabela-notas`, `cartoes-numero`, `grafico-barras`, `grafico-linha`,
  `lista-pendencias`, `skyline-3d`, `aneis-3d`, `texto`, `botao-skill` e `importar`). Cada bloco tem uma consulta
  (dado, validado por zod) sobre as notas e os CSV da pasta do app, que a ponte resolve (`ponte/src/apps/resolver.ts`)
  sem nunca sair da pasta. O front tem um desenhista por bloco (`assets/paginas/apps-vida.js`) e desenha qualquer app
  pela mesma tela (`assets/paginas/apps-novos.js`), com o tour tirado dos blocos.
- **Finanças e Treino** são manifestos do cofre de demonstração (`semente/demo/.lifeos/apps/`), desenhados pela mesma
  biblioteca. O extrato de Finanças entra por importação de CSV ou OFX (tipo A, bloco `importar`), no lugar da faixa do
  conector do Banco; aceitar ou escolher a categoria e marcar um exercício gravam na hora (tipo A).
- **Rotas**: `GET /api/apps`, `GET /api/apps/:slug`, `PATCH /api/apps/:slug` (fixar no menu, `apps_fixados` nas
  preferências), `PATCH /api/apps/:slug/registros` e `POST /api/apps/:slug/importar`; a fatia `apps` do estado.
- **A entrevista do "Novo app"** é a execução real de `/criar-app`: a janela pergunta o assunto e abre a execução; as
  outras perguntas são as do Claude (`AskUserQuestion`, evento `pergunta`), respondidas por `/responder`, com as
  convenções da skill (o `header` de cada pergunta, a opção "Sugestão", o resumo em linhas, o "Voltar"). Não há mais
  roteiro fixo nem perfis no front. O app criado continua lá depois de recarregar.
- **A tela desenhada (vista)** ([`apps-vista.md`](apps-vista.md)): um app com `vista: true` mostra, no lugar dos blocos,
  a `vista.html` que o Claude desenhou com o **kit** (`front/assets/apps-kit/`: `kit.css`, `kit.js` e a vitrine
  `vitrine.html`; o catálogo é `cofre-modelo/.claude/skills/criar-app/kit.md`), num `<iframe sandbox="allow-scripts">`
  da origem isolada, em largura total e com a altura que a vista informa. Os botões do título ficam, com "Ajustar com
  o Claude", o ⓘ (as peças e o combinado, recolhidos) e o `…` (Excluir app). A vista só **pede** (`rodar` uma skill do
  app, `abrir` uma nota da pasta, `ajustar`); o app confere e age (`assets/paginas/_apps-vista.js`), manda o tema e
  recarrega quando uma nota da pasta muda. Com `widget_vista`, o widget do Início é o `widget.html`, no mesmo esquema.
  O `icone` do manifesto pode ser um ícone do kit: o `svg()` do app cai neles (`assets/icons.js` importa o `kit.js`).
- **Apps de projeto** (seção 14 e o contrato em [`apps-projeto.md`](apps-projeto.md)): um app com o bloco `projeto:` no
  manifesto é um app web de verdade, com código numa pasta fora do cofre (`~/lifeos-apps/<slug>/`, ou um projeto seu
  que já existe), processos que a ponte liga e vigia e, se você pedir, um túnel do ngrok. A tela é o próprio app, num
  iframe. O Claude constrói e ajusta com terminal, pela mesma `/criar-app`.
- **Excluir app** (o `…` do título): a confirmação lista o que vai para a lixeira (o manifesto, a pasta com N notas, a
  skill, as rotinas); confirmar chama `DELETE /api/apps/:slug`, e o app some da lista, do menu fixado e do Início.
- Sem a ponte, o índice e as telas de Finanças e Treino vêm do cofre de demonstração já resolvido
  (`assets/dados/apps-exemplo.js`, gerado por `npm run apps-exemplo -w semente`); a entrevista avisa que precisa da ponte.

As seções abaixo descrevem o protótipo; onde elas falam de simulação, valem os itens acima.

## 1. O que é e para que serve

**App** é o que é personalizado: uma tela feita sob medida para uma parte da *sua* vida (as suas finanças, o seu treino, as suas leituras). O que todo mundo tem (Agenda, Diário, E-mail, Memória) **não** é app: é nativo do LifeOS e tem aba própria.

Todo app é feito de três peças:

| Peça | O que é |
|---|---|
| **Uma pasta de notas** | Arquivos de texto seus, com propriedades (`financas/`, `treino/`…). É o dado: existe e serve mesmo sem a tela. |
| **Uma tela** | O que você abre em Apps. Mostra as notas daquele assunto do jeito mais útil: um gráfico, uma fila, um plano da semana. |
| **Uma ou mais skills** | O que o Claude roda, a pedido ou por rotina, para ler o mundo lá fora e manter as notas em dia. |

Um app é o último degrau de uma escada:

| Degrau | O que é |
|---|---|
| **Nota** | o dado, em texto |
| **Artefato** | uma tela pronta, de uso único |
| **App** | uma tela permanente, sempre em dia |

Regra de quando criar um (está na ajuda "?" da tela): um app nasce quando um conjunto de notas **se repete no mesmo formato** e você **olha para ele com frequência**. Antes disso, a nota basta.

A área tem quatro telas:

| Tela | Rota | Tipo predominante |
|---|---|---|
| Índice dos apps | `#/apps` | **A** (ver, fixar) e **B** (criar app) |
| Finanças | `#/apps/financas` | **C** (o Claude mantém) com ações **A** e **B** |
| Treino | `#/apps/treino` | **C** com ações **A** e **B** |
| Um app novo (qualquer outro id) | `#/apps/:id` | **A** (mostra o que o Claude criou) |

O protótipo já vem com dois apps: **Finanças** e **Treino**. Os demais nascem do "Novo app".

## 2. Como chegar

| Caminho | Como |
|---|---|
| Rota do índice | `#/apps` |
| Aba | **Apps**, no menu principal (entre Memória e Claude) |
| Aba de um app fixado | cada app fixado vira uma aba própria, logo antes da aba Apps (seção 4.4) |
| Um app | clicar no cartão dele no índice · `#/apps/financas` · `#/apps/treino` · `#/apps/<id>` |
| Widget do Início | cada app tem um widget no Início que leva à tela dele |
| Entrega "App novo pronto" | botão **Abrir o app** |
| Outras entregas | as entregas de `/check-financas` e `/pagar-contas` trazem **Abrir Finanças**; a de treino, **Abrir o Treino** |
| Artefato | no menu "⋯" de um artefato, **Promover a app** abre a entrevista já com a primeira resposta preenchida |
| Teclado | não há atalho `g` + letra para Apps |
| Endereço para conferir | `index.html?semtour#/apps` (sem boas-vindas) · `index.html?tour#/apps` (abre o tour) |

Endereços antigos continuam valendo: `#/apps/agenda` leva a `#/agenda/semana`, `#/apps/email…` a `#/email…` e `#/apps/diario…` a `#/diario…` (esses três deixaram de ser apps).

Ordem das rotas: `apps/financas` e `apps/treino` são registradas antes de `apps/:id`. Por isso Finanças e Treino abrem as telas próprias, e qualquer outro id cai na tela genérica de "app novo".

Todas as telas da área usam a classe `tela-cheia`: ocupam a largura toda, com 24 px de margem de cada lado (16 px em telas de até 760 px).

---

## 3. O índice (`#/apps`): anatomia

De cima para baixo, da esquerda para a direita:

1. **Cabeçalho global e abas** (da casca).
2. **Título da página**: "Apps" e a frase "App é para o que é **seu**: uma parte da sua vida que merece uma tela feita sob medida."
3. **Ações**, à direita do título:
   - o seletor de **formato da lista** (três botões só com ícone);
   - o botão **"?"** ("Do que um app é feito");
   - o botão **Novo app** (principal, laranja).
4. **Seção "Seus apps"**, com o contador de apps ao lado do título.
5. **A lista**: um item por app e, no fim, o item tracejado **Novo app**.

Não há estado vazio (o protótipo sempre tem pelo menos Finanças e Treino), nem estado de carregamento ou de erro.

Em telas de até 640 px o título e as ações quebram em duas linhas.

## 4. O índice: cada funcionalidade

### 4.1 Formato da lista (tipo A)

Três botões, cada um com um `title`:

| Botão | Chave | O que mostra |
|---|---|---|
| **Só ícone e nome** | `icones` | Uma grade de células de 116 px: o ícone grande (56 px) e o nome. A descrição aparece ao parar o mouse (atributo `title`). Não mostra categoria nem a etiqueta "novo". |
| **Lista** | `lista` | Uma linha por app, dentro de uma caixa: ícone, nome (e a etiqueta "novo"), descrição, o **número do momento** do app em negrito, as **skills** do app e a pílula da **categoria**. |
| **Cartões** | `cartoes` | Cartões pequenos e iguais (230 a 260 px): ícone, título (e "novo"), a pílula da categoria e a descrição em até duas linhas. **É o formato inicial.** |

Como fazer: clique no botão do formato. A lista é redesenhada na hora e o botão escolhido fica marcado (`aria-pressed`).

O que fica guardado: a chave **`lifeos-apps-vista`** do `localStorage`, com `icones`, `lista` ou `cartoes`. Um valor desconhecido ou ausente vale `cartoes`. Sem armazenamento (navegador bloqueado), a escolha vale só naquela visita.

No celular e no tablet (até 760 px), o formato Lista esconde a descrição, o número do momento e as skills: ficam o ícone, o nome e a categoria.

O Claude não participa.

### 4.2 O cartão de um app (tipo A)

Cada item é um link para `#/apps/<id>`: clicar em qualquer ponto abre o app.

| Parte | De onde vem |
|---|---|
| Ícone | o ícone do app |
| Título | o nome do app |
| Etiqueta **novo** | só nos apps criados nesta visita pelo "Novo app" |
| Categoria | a pílula do domínio do app (por exemplo Finanças, Saúde). Um app recém-criado não tem domínio: fica sem pílula. |
| Descrição | uma frase curta sobre o app |
| Número do momento e skills | só no formato Lista |

Ao passar o mouse, a borda do item escurece e o nome fica na cor de link.

### 4.3 O contador e a atualização sozinha (mostra C)

O número ao lado de "Seus apps" é a quantidade de apps. A lista se redesenha sozinha quando um app novo termina de ser criado (sem recarregar a página).

### 4.4 O alfinete "Fixar no menu principal" (tipo A)

Cada item tem um alfinete no canto de cima, à direita (no formato Lista, no meio da linha, à direita).

- **Quando aparece**: ao passar o mouse no item, quando o alfinete tem o foco do teclado, ou sempre que o app já está fixado. Em telas de toque (`hover: none`) ele fica sempre à vista.
- **Fixar**: clique no alfinete (dica: "Fixar no menu principal"). O alfinete fica laranja e permanente, e aparece o aviso "*Nome* agora fica no menu principal."
- **Tirar**: clique de novo (dica: "Tirar do menu principal"). Aviso: "Tirado do menu principal. O app continua aqui em Apps."
- O clique no alfinete não abre o app.

O que muda no menu principal:

- Cada app fixado vira uma **aba própria, logo antes da aba Apps**, com o ícone e o nome do app, na ordem em que foram fixados.
- **Dentro do app** (rota `apps/<id>` ou qualquer subrota dele), é a **aba do app** que fica acesa, e a aba Apps apaga.
- Se as abas não couberem na largura, as últimas vão para o menu "Mais" (regra geral da casca).

O que fica guardado: a chave **`lifeos-apps-fixados`** do `localStorage`, uma lista JSON com os ids (por exemplo `["treino","financas"]`). Ids que não correspondem a um app existente são ignorados na leitura. Sem armazenamento, vale só naquela visita.

O Claude não participa.

### 4.5 O botão "?" — "Do que um app é feito" (tipo A)

Abre uma janela de ajuda (seção 9.1) com as três peças, a escada nota → artefato → app e a regra de quando criar um app.

### 4.6 "Novo app" (tipo B)

Há dois lugares, que fazem a mesma coisa:

- o botão **Novo app** do topo;
- o item tracejado **Novo app** no fim da lista (no formato Lista ele traz a frase "O Claude faz uma entrevista rápida e cria a pasta, a tela e a skill.").

Os dois abrem a **entrevista**, descrita na seção 5.

---

## 5. A entrevista do "Novo app"

### 5.1 O que é

Antes de criar qualquer coisa, o Claude **pergunta uma coisa por vez**. São **8 perguntas** (7 quando não há automação, ver 5.5). Cada pergunta traz opções prontas, aceita resposta escrita e, quando há sugestão, tem o botão **Você decide**. No fim aparece um **resumo** do que será criado, para conferir, e o botão **Criar o app**.

**No protótipo isto é simulado: o roteiro é fixo.** As perguntas são sempre as mesmas, na mesma ordem; só as **sugestões** mudam conforme o assunto da primeira resposta (seção 5.6). No produto real, quem conduz a entrevista é o Claude.

### 5.2 Anatomia da janela

| Região | Conteúdo |
|---|---|
| Cabeçalho | ícone, "Novo app", o passo ("pergunta *N* de *T*" ou "resumo") e o **×** (Fechar) |
| Conversa | os balões: as perguntas do Claude à esquerda (com o avatar de faísca) e as suas respostas à direita. Rola sozinha para o fim a cada passo. |
| Área de resposta | as opções prontas da pergunta atual, a caixa de texto e o botão **Responder**. Some no resumo e enquanto o Claude "pensa". |
| Rodapé | **Voltar** (a partir da segunda pergunta), **Cancelar** e, no resumo, **Criar o app** |

A janela tem até 720 px de largura e deixa livre o espaço do chat flutuante embaixo. No celular os balões ocupam a largura toda e o resumo vira uma coluna só.

### 5.3 Como responder

| Jeito | Como fazer | Vale para |
|---|---|---|
| **Opção pronta, escolha única** | clique na opção: ela já é a resposta e a entrevista avança | perguntas 4, 6 e 7 |
| **Opções prontas, múltipla escolha** | clique para marcar e desmarcar (as sugestões já vêm marcadas, com um ✓); depois clique em **Responder** | perguntas 2, 3 e 5 |
| **Resposta escrita** | escreva na caixa e clique em **Responder** ou aperte **Enter**. **Shift + Enter** quebra a linha. | todas |
| **Você decide** | clique: fica a sugestão do Claude. Na múltipla escolha vale o conjunto que veio marcado de início (e não o que você marcou depois). O seu balão mostra "Você decide: …". | perguntas 2 a 7 |
| **Ideias** | só na primeira pergunta: clique numa ideia para preencher a caixa com um pedido pronto. Ela **não envia**: dá para editar antes de responder. | pergunta 1 |

Regras:

- Na múltipla escolha, o que você escreve na caixa **se soma** ao que está marcado. Separe vários itens com vírgula, ponto e vírgula ou quebra de linha.
- Sem nada marcado nem escrito, a múltipla escolha avisa: "Marque uma opção ou escreva a resposta."
- Na escolha única, "Responder" com a caixa vazia avisa: "Escolha uma opção ou escreva a resposta."
- Nas perguntas de texto, a caixa vazia avisa: "Escreva a resposta para continuar."
- A caixa de texto recebe o foco a cada pergunta.
- Depois de cada resposta o Claude "pensa" por um instante (três pontinhos, cerca de 0,4 s; nada, se o sistema pede menos movimento) e faz a pergunta seguinte.

### 5.4 Voltar, cancelar e fechar

- **Voltar** (dica: "Refazer a última resposta") apaga a última resposta e mostra de novo a pergunta dela. Dá para voltar várias vezes, até a primeira. Voltando à primeira, o texto que você tinha escrito reaparece na caixa.
- **Cancelar**, o **×**, a tecla **Esc** ou um clique fora da janela fecham a entrevista. **As respostas não ficam guardadas**: ao abrir de novo, começa do zero.

### 5.5 As 8 perguntas

| # | Pergunta | Tipo | Opções prontas | Vem marcado / sugestão | Texto da caixa |
|---|---|---|---|---|---|
| 1 | "Que parte da sua vida esse app vai cuidar? Pode responder em uma frase." | texto | as **Ideias**: Leituras, Viagens, Casa, Estúdio | — | um exemplo de resposta |
| 2 | "Certo, um app de *Nome*. … Cada nota do app vai ser *um item*. O que ela guarda? Desmarque o que não serve e escreva o que faltar." | múltipla | as propriedades sugeridas para o assunto | **todas** | "Outras propriedades, separadas por vírgula" |
| 3 | "De onde vêm essas informações?" | múltipla | "As *N* notas que já estão em *pasta*/" (só se a pasta já tiver notas) · as fontes do assunto · "Eu mesmo escrevo" · "O que eu capturar na caixa de entrada" · "Meus e-mails" · "Minha agenda" | as notas que já existem, a primeira fonte do assunto e "Eu mesmo escrevo" | "Outra fonte" |
| 4 | "O que você quer ver primeiro ao abrir o app?" | única | Lista com filtros · Quadro por status · Calendário · Galeria · Números e gráfico no topo | a tela sugerida para o assunto | "Ou descreva a tela do seu jeito" |
| 5 | "O que eu devo fazer sozinho por esse app?" | múltipla | as automações do assunto · **"Nada por enquanto: só guardar"** | as duas primeiras automações | "Outra coisa que eu deva fazer" |
| 6 | "E com que frequência isso roda?" | única | Só quando eu pedir · Todo dia, às 08:00 · Toda semana, domingo às 18:00 · Quando chegar algo novo | "Toda semana, domingo às 18:00" | "Outro horário ou frequência" |
| 7 | "O que precisa do seu ok antes de eu fazer?" | única | "Só o que sair do LifeOS (e-mail, compra, mensagem)" · "Também qualquer mudança nas minhas notas" | a primeira | "Outra regra" |
| 8 | "Última: como chamamos o app?" | texto | — | a caixa já vem com o nome sugerido, selecionado | "O nome do app" |

Detalhes de cada uma:

- **Pergunta 1 (o assunto).** A resposta define o **perfil** do app (seção 5.6): o nome sugerido, o que é "uma nota", as propriedades, as fontes, a tela e as automações que as próximas perguntas vão sugerir.
- **Pergunta 5 ("Nada por enquanto").** A opção "Nada por enquanto: só guardar" é **exclusiva**: marcá-la desmarca as outras, e marcar qualquer outra a desmarca. Se você marcar "Nada" e ainda escrever algo na caixa, vale o que escreveu.
- **Pergunta 6 (a frequência) some quando não há automação.** Enquanto a pergunta 5 não foi respondida, a entrevista conta 8 perguntas. Se a resposta da 5 for só "Nada por enquanto", a pergunta 6 é pulada: o contador passa a "de 7" e o resumo mostra "Quando roda: Só quando você pedir". Com pelo menos uma automação, a pergunta 6 aparece.
- **Pergunta 7.** No assunto Estúdio a pergunta ganha um lembrete: "Gerar custa por peça: cada geração passa pelo seu ok."
- **Pergunta 8 (o nome).** O nome é cortado em 28 caracteres. O **id** do app (a pasta, a rota e o nome da skill) sai do nome: minúsculas, sem acentos, com hífens no lugar do que não é letra ou número. Enter aceita o nome sugerido.

### 5.6 Como as sugestões mudam conforme o assunto

O protótipo procura palavras na primeira resposta e escolhe um de quatro perfis; se nenhuma bater, usa o perfil genérico.

| Perfil | Palavras que o acionam | "Cada nota é…" | Propriedades sugeridas | Fontes próprias | Tela sugerida | Automações sugeridas |
|---|---|---|---|---|---|---|
| **Leituras** | leitur…, livro, ler | um livro | autor · status (fila, lendo, lido) · nota de 1 a 5 · quando terminei · trechos marcados | Os livros que cito no diário | Quadro por status | Sugerir o próximo livro · Resumir os trechos quando eu terminar um livro · Avisar se um livro ficar parado 2 semanas |
| **Viagens** | viage…, passag…, roteiro | uma viagem | destino · datas · orçamento · reservas · documentos | A Vigia de passagens · E-mails de reserva | Calendário | Acompanhar o preço das passagens · Montar o roteiro dia a dia · Lembrar documentos e prazos |
| **Casa** | casa, condom…, aluguel, manuten…, compras | uma conta, um conserto ou uma compra | tipo · valor · vencimento · status · quem resolve | E-mails do condomínio e da imobiliária · As contas fixas de Finanças | Lista com filtros | Avisar o que vence na semana · Montar a lista de compras do mês · Lembrar as manutenções periódicas |
| **Estúdio** | imag…, vídeo, estúdio, foto | uma criação (imagem ou vídeo) | pedido · tipo (imagem, vídeo) · variações · a escolhida · custo | Os pedidos que eu fizer no chat · Imagens que eu anexar | Galeria | Escrever o prompt a partir do meu pedido · Gerar variações lado a lado |
| **Genérico** | qualquer outra frase | um item | título · status · data · responsável · observações | nenhuma | Lista com filtros | Resumir o que mudou na semana · Avisar o que está parado · Organizar o que eu capturar sobre isso |

Particularidades:

- O perfil **Estúdio** cria **duas skills** (`/gerar-imagem` e `/gerar-video`) em vez de uma com o nome do app.
- No perfil **genérico**, o nome sugerido é o que vem antes dos dois-pontos da sua frase; sem dois-pontos, as duas primeiras palavras. A primeira letra vira maiúscula e o limite é de 28 caracteres. Sem nada, "Novo app".
- O ícone do app também vem do perfil (livro, avião, casa, imagem; o genérico usa o ícone de apps).

### 5.7 O resumo final

Depois da última resposta o Claude diz "Pronto, já tenho o que preciso. Confira o que eu vou criar:" e mostra um cartão:

| Linha | Conteúdo |
|---|---|
| Cabeçalho | o ícone, o nome e a sua frase da pergunta 1 |
| **Pasta de notas** | `id/`: "cada nota é *um item*, com *as propriedades escolhidas*" (ou "título e texto", se a lista ficar vazia) |
| **De onde vem** | as fontes escolhidas (ou "Você escreve") |
| **Tela** | a tela escolhida, "em Apps" |
| **Skill** (ou **Skills**) | `/id` e o que ela faz sozinha; sem automação: "mantém as notas em dia quando você pedir" |
| **Quando roda** | a frequência; sem automação: "Só quando você pedir" |
| **Pede o seu ok** | a regra da pergunta 7 |
| **Início** | "O app ganha um widget." |

O passo do cabeçalho vira "resumo". No rodapé ficam **Voltar** (para corrigir a última resposta), **Cancelar** e **Criar o app**.

### 5.8 "Criar o app": o que acontece depois (tipo B)

Ao clicar em **Criar o app**:

1. A janela fecha e aparece o aviso "O Claude está criando o app. Aviso quando estiver pronto."
2. Nasce uma **execução** `/criar-app Nome: frase`, no modelo Sonnet, e você é levado à entrega dela (`#/entregas/<id>`), onde acompanha o andamento.
3. A execução tem cinco etapas. As três do meio rodam **em paralelo**:

| Etapa | Depende de | O que o registro mostra |
|---|---|---|
| Ler contexto | — | o comando `claude -p "/criar-app" --model sonnet`, o CLAUDE.md e os apps que já existem |
| Criar a pasta de notas | Ler contexto | o CLAUDE.md da pasta: o que cada nota é, as propriedades e as fontes |
| Desenhar a tela | Ler contexto | os componentes do design system e a tela escolhida |
| Escrever a skill | Ler contexto | o SKILL.md: o que faz, quando roda, o que pede o seu ok |
| Publicar o app | as três anteriores | os arquivos criados (`apps/<id>/index.html`, `<id>/CLAUDE.md`, `.claude/skills/<id>/SKILL.md`) e "app disponível em Apps" |

4. Quando termina, chega a entrega **"App novo pronto: *Nome*"**, com o resumo "a pasta, a tela e a skill · ganhou um widget no Início". O texto dela tem três partes:
   - **O que eu criei**: a pasta (com o CLAUDE.md dela), a tela em Apps e a skill (ou as skills);
   - **O que ficou combinado**: o que cada nota é e guarda, de onde vem, em que a tela abre, o que o Claude faz sozinho, quando roda e o que pede o seu ok — as respostas da entrevista;
   - **No Início**: o app ganhou um widget no topo do Início, que você arrasta e redimensiona.
   - Botões: **Abrir o app** (`#/apps/<id>`) e **Ver no Início** (`#/`).
5. O app **entra em Apps** com a etiqueta "novo" e passa a poder ser fixado no menu.
6. O app **ganha um widget no Início**, no topo, marcado como novo. O widget mostra quantas notas a pasta tem, a descrição do app e as skills dele (tamanho inicial de 3 × 3 colunas e linhas).
7. O sino do cabeçalho recebe a notificação da entrega.

Regras e limites:

- Se já existe um app com o mesmo id, o novo ganha um sufixo: `-2`, `-3`…
- A descrição do app é a sua frase da pergunta 1, **inteira**, com a primeira letra maiúscula. Se a frase começa com um prefixo curto seguido de dois-pontos ("Leituras: …"), o prefixo sai.
- O passo "pedir" dos primeiros passos do Início é marcado.
- O servidor simulado roda até duas execuções ao mesmo tempo: se já houver duas rodando, a criação espera na fila.

**No protótipo isto é simulado:** a execução leva alguns segundos e nenhum arquivo é criado. O app novo, o widget e a entrega existem **só em memória**: ao recarregar a página o app some da lista (e o endereço dele passa a mostrar "Esse app não existe").

---

## 6. A tela de um app novo (`#/apps/:id`)

É a tela genérica de qualquer app que não seja Finanças nem Treino: mostra as peças do app que o Claude acabou de criar.

### 6.1 Anatomia

| Região | Conteúdo |
|---|---|
| Título | o ícone, o nome, a etiqueta "novo" (se criado nesta visita) e a descrição |
| Ação do título | **Ver o widget no Início** (leva a `#/`) |
| Coluna principal: **as notas** | uma caixa com o cabeçalho `pasta/`, a contagem de notas e o link **Abrir na Memória**; dentro, a tabela das notas |
| Lateral: **Do que este app é feito** | a pasta, "esta tela", a skill (ou as skills) e "um widget no Início" |
| Lateral: **O que ficou combinado** | só nos apps criados pela entrevista: o que cada nota é e guarda, as fontes, a tela, cada automação, a frequência e o que pede o seu ok |
| Lateral: **O que o Claude faz aqui** | um texto: a skill lê o que chega (e-mails, capturas, a agenda) e escreve as notas da pasta; você pode pedir um ajuste na tela a qualquer momento, e ele vira uma versão nova, como num artefato |

Em telas de até 1012 px a lateral desce para baixo da coluna principal.

### 6.2 A tabela das notas (tipo A; o conteúdo é C)

- Lista as notas da Memória cujo caminho começa com a pasta do app (o `CLAUDE.md` da pasta fica de fora).
- Colunas: **Nota** (o nome do arquivo, sem `.md`) e até **três propriedades**. São as três primeiras propriedades que aparecem nas notas, sem contar `tipo`, `tags`, `criada`, `atualizada` e `dominio`. Uma nota sem aquela propriedade mostra "—"; uma propriedade com vários valores mostra todos, separados por vírgula.
- Clicar no nome de uma nota abre a nota na Memória (`#/memoria/<caminho>`).
- **Abrir na Memória** abre a pasta (`#/memoria/<pasta>`).
- Quando a tabela é mais larga que a caixa, ela rola para os lados.

### 6.3 Estados

| Estado | O que aparece |
|---|---|
| Pasta vazia | "A pasta está pronta e vazia" e "O que você capturar sobre isso, e o que a skill `/id` trouxer, cai aqui." |
| App que não existe | uma caixa com "Esse app não existe", "Ele pode ter sido tirado. Os seus apps estão em Apps." e o botão **Ver os apps** |

### 6.4 O que o Claude faz

A tela só lê. O Claude criou as peças na execução `/criar-app` e, pela skill do app, escreve as notas que a tabela mostra. **No protótipo isto é simulado:** a skill do app novo não roda; a tabela mostra as notas de exemplo que já existirem naquela pasta.

---

## 7. Finanças (`#/apps/financas`)

O mês em uma página: quanto saiu, em quê, o que falta pagar e o que o Claude não soube categorizar. O Claude lê e organiza; **pagar sempre passa por você**.

Peças do app: a pasta `financas/` (com as regras de categoria e o orçamento em `financas/CLAUDE.md`), esta tela e as skills `/check-financas` (categoriza e fecha a semana; roda por rotina na sexta, às 18:00) e `/pagar-contas`.

### 7.1 Anatomia

De cima para baixo:

1. **Título**: "Finanças" e o mês. À direita, os botões **Rodar /check-financas** e **Perguntar ao Claude**.
2. **Faixa do estado do extrato.**
3. **Quatro cartões de resumo**: Gasto no mês, Orçamento, Ainda sobra, Contra o mês passado.
4. **Duas colunas**:
   - à esquerda: **Gastos por categoria** e, embaixo, **Lançamentos**;
   - à direita (lateral): **Contas a pagar**, **Gasto por semana** e a **Meta**.

Em telas de até 1012 px a lateral desce para baixo. Em telas de até 640 px: os botões do título perdem o texto que não cabe ("Rodar" some e "Perguntar ao Claude" fica só com o ícone), os números dos cartões diminuem, a barra de cada categoria vai para a linha de baixo e, nos lançamentos, o valor fica acima do botão "Aceitar".

A tela se redesenha sozinha a cada mudança nas execuções (a faixa do extrato, as contas e a lista de lançamentos).

### 7.2 Rodar /check-financas (tipo B)

- **Como fazer**: clique no botão. Aparece o aviso "Pedido enviado ao Claude. Aviso quando estiver pronto." e você é levado à entrega do pedido (`#/entregas/<id>`).
- **O que o Claude faz**: roda a skill no Sonnet: lê o contexto, lê o extrato pelo conector do Banco, categoriza e faz o fechamento.
- **Enquanto o Banco está com o token vencido**, o pedido **para na etapa do extrato** e a entrega que chega é "O fechamento financeiro não saiu", com os botões "Reconectar o Banco" e "Abrir Finanças".
- **Depois de reconectar o Banco** em Configurações → Conectores (ver `10-configuracoes.md`), rodar de novo passa: por este botão ou pelo "Reexecutar" de lá. A entrega é o fechamento da semana e a faixa do extrato vira "Extrato sincronizado".
- **No protótipo isto é simulado:** nada é lido do banco; a execução anda sozinha por alguns segundos.

### 7.3 Perguntar ao Claude (tipo B)

- **Como fazer**: clique no botão. O **chat flutuante** recebe o foco, já com "Sobre minhas finanças de novembro: " escrito. Complete a pergunta e aperte Enter.
- **O que o Claude faz**: responde no chat, com esta tela como contexto. Se a mensagem for um pedido de trabalho, vira uma execução e o resultado chega em Entregas.
- Se o chat estiver minimizado, ele é aberto.

### 7.4 A faixa do estado do extrato (tipo A; o conteúdo é C)

| Estado | O que aparece |
|---|---|
| **Extrato sem sincronizar** (como a tela abre) | faixa amarela: desde quando não sincroniza, o motivo (o token do conector expirou e o `/check-financas` falhou), o link para a **execução que falhou** (`#/atividade/<id>`) e o botão **Reconectar**, que leva a `#/config/conectores` |
| **Extrato sincronizado** | faixa com ✓ verde: "O conector do Banco voltou a responder. Fechamento da semana atualizado." |

A regra do código: a faixa vira "sincronizado" quando existe uma execução de `/check-financas` **concluída nas últimas 24 horas**. As execuções antigas do histórico de exemplo não contam. A troca acontece sozinha, sem recarregar.

O caminho completo: **Reconectar** (aqui) → **Reconectar** na linha do Banco, em Conectores → **Reexecutar** (lá) ou **Rodar /check-financas** (aqui) → a faixa fica verde.

### 7.5 Os quatro cartões de resumo (tipo C)

| Cartão | O que mostra |
|---|---|
| **Gasto no mês** | a soma do gasto de todas as categorias, uma barra com a fração do orçamento já usada e a frase com essa porcentagem |
| **Orçamento** | o orçamento do mês e onde ele é definido (`financas/CLAUDE.md`) |
| **Ainda sobra** | orçamento menos gasto, em verde, e quanto sobra depois da próxima conta |
| **Contra o mês passado** | a diferença em % e em reais para o mesmo período do mês anterior |

Só leitura. O Claude atualiza esses números a cada sincronização e no fechamento da rotina.

### 7.6 Gastos por categoria (tipo A; o conteúdo é C)

Uma linha por categoria: o nome, uma barra e "R$ gasto de R$ orçamento".

- A barra enche até 100% (não passa disso).
- **A partir de 90% do orçamento da categoria**, a barra muda para a cor de atenção e aparece uma etiqueta com a porcentagem ao lado do nome.
- Só leitura. O Claude categoriza cada lançamento com as regras de `financas/CLAUDE.md`.

### 7.7 Lançamentos (tipos A e C)

A caixa tem: o **contador** ("*N* lançamentos", do que está na tela), o **filtro** Todos / Sem categoria, o campo **Filtrar lançamentos**, a **lista** e o **rodapé**.

**Uma linha de lançamento:**

| Parte | Conteúdo |
|---|---|
| Data | o dia do lançamento |
| Descrição | o texto do extrato |
| Categoria | a etiqueta da categoria. Em laranja quando foi você quem escolheu nesta visita; "sem categoria", em amarelo, quando o Claude não soube. |
| Conta | a conta ou o cartão |
| Sugestão | só nos sem categoria: "Claude sugere **Categoria**: o motivo" |
| Ações | só nos sem categoria: **Aceitar** e a setinha **Escolher outra categoria** |
| Valor | saída com o sinal de menos; entrada em verde, com o sinal de mais |

**Filtro Todos / Sem categoria (tipo A).** Clique para alternar. O número ao lado de "Sem categoria" é quantos faltam; ele some quando chega a zero.

**Campo "Filtrar lançamentos" (tipo A).** Digite um trecho: a lista filtra a cada tecla, procurando na descrição, na categoria e na conta, sem diferenciar maiúsculas. Vale junto com o filtro "Sem categoria". (A busca diferencia acentos.)

**Aceitar a sugestão (tipo A; a regra é C).** Clique em **Aceitar**: o lançamento ganha a categoria sugerida, a etiqueta fica laranja, o contador de "Sem categoria" diminui e aparece o aviso "*Descrição* → *Categoria*. O Claude anotou a regra em `financas/CLAUDE.md`." Vale na hora: não passa por Aprovações.

**Escolher outra categoria (tipo A).** Clique na setinha: abre o menu **Categoria** (seção 9.3). Escolher um item tem o mesmo efeito de Aceitar, com a categoria escolhida.

**Rodapé.** Diz de que período são os lançamentos mostrados, quantos são do total do mês e quando foi a última sincronização.

**Estados vazios:**

| Situação | O que aparece |
|---|---|
| Filtro "Sem categoria" sem nada pendente | "Tudo categorizado" — "O Claude usa as suas escolhas para categorizar os próximos sozinho." |
| Busca sem resultado | "Nenhum lançamento" — "Nada bate com esse filtro." |

**No protótipo isto é simulado:** a categoria escolhida vale até recarregar a página, nenhuma regra é escrita e os totais de "Gastos por categoria" e dos cartões **não** mudam quando você categoriza.

### 7.8 Contas a pagar (tipo A; o conteúdo é C)

Uma linha por conta: o ícone do estado, o nome, o vencimento com uma observação e, à direita, o valor.

| Estado | Ícone | Texto | Botão |
|---|---|---|---|
| **Esperando o seu ok** | revisão (roxo) | "aguardando sua aprovação · vence *dia*" | **Revisar** → abre a aprovação (`#/aprovacoes/<id>`) |
| **Pagando** | girando | "aprovado: o Claude está pagando" | — |
| **Paga com a sua aprovação** | ✓ verde | "paga com a sua aprovação" | — |
| **Recusada** | × vermelho | "você recusou: nada foi pago" | **Ver** → abre a mesma aprovação |
| **Em aberto** | ponto | "vence *dia* · observação" | — |
| **Agendada** | relógio | "vence *dia* · observação" (por exemplo, débito automático) | — |
| **Paga** | ✓ verde | a observação (quando foi paga) | — |

A conta que espera o seu ok **acompanha a aprovação ao vivo**: quando você aprova ou recusa em Aprovações, a linha muda sozinha (aguardando → pagando → paga, ou recusada).

O que o Claude faz: a rotina `/pagar-contas` acha os boletos no e-mail, confere o valor e **para**. Pagar pede a sua aprovação sempre (a permissão "Pagar" do Banco é travada em "sempre aprovação"). É um caso legítimo de Aprovações: foi uma **rotina** que parou para revisão.

### 7.9 Gasto por semana (tipo A)

Um gráfico de colunas: para cada semana do mês, duas barras lado a lado (o mês atual, na cor da marca, e o mês anterior, em cinza), o valor do mês atual em milhares e o intervalo de dias. Parar o mouse numa coluna mostra os dois valores. Embaixo, a legenda e uma observação. Só leitura.

### 7.10 Meta (tipo C)

O nome da meta, uma barra verde de progresso, "quanto tem de quanto quer · %" e uma frase com o ritmo mensal, a previsão de quando fecha e o teto de preço. O link **Vigia de passagens** abre a execução da rotina que achou o preço (`#/atividade/<id>`). O Claude atualiza o valor no fechamento.

---

## 8. Treino (`#/apps/treino`)

O plano da semana, o treino de hoje e a evolução. O Claude ajusta o volume conforme o sono e a agenda; você treina e marca.

Peças do app: a pasta `treino/` (o plano em `treino/plano.md`, os recordes em `treino/recordes.md`, o registro do mês), esta tela e a skill `/treino`.

### 8.1 Anatomia

De cima para baixo:

1. **Título**: "Treino" e a semana. À direita, o botão **Ajustar o plano**.
2. **A semana**: sete cartões, um por dia.
3. **Duas colunas**:
   - à esquerda: **Hoje** (o treino do dia), **Evolução das cargas** e o **volume do último ano**;
   - à direita (lateral): **Recuperação** (os anéis 3D), **Sono × treino** e **Recordes recentes**.

Em telas de até 1012 px a semana passa a 4 cartões por linha e a lateral desce. Em telas de até 640 px a semana vira uma **lista** (um dia por linha, sem o ícone de estado).

### 8.2 Ajustar o plano (tipo B)

- **Como fazer**: clique em **Ajustar o plano**. Abre a janela "Ajustar o plano de treino" (seção 9.2). Clique numa das quatro sugestões (o texto dela vai para a caixa) ou escreva o que mudar; depois clique em **Pedir ao Claude**.
- Com a caixa vazia, nada é enviado e o foco volta para a caixa.
- Ao enviar: a janela fecha, aparece o aviso "Pedido enviado ao Claude. Aviso quando estiver pronto." e você é levado à entrega do pedido.
- **O que o Claude faz**: roda `/treino <o seu pedido>` no Sonnet e reescreve `treino/plano.md` levando em conta o sono, a agenda e as cargas atuais. O resultado chega em Entregas.
- **No protótipo isto é simulado:** a execução segue o fluxo genérico de um pedido avulso e a tela do Treino não muda depois.

### 8.3 A semana (tipo A; o plano é C)

Sete cartões, de segunda a domingo. Cada um mostra o dia e a data, o nome do treino, um detalhe e o estado:

| Estado | Aparência |
|---|---|
| **feito** | fundo discreto, ✓ verde |
| **hoje** | cartão destacado na cor da marca |
| **a fazer** | neutro |
| **descanso** | borda tracejada, ícone de cama |

O cartão de **hoje** vira **feito** quando todos os exercícios do dia estão marcados (e volta a "hoje" se você desmarcar algum). Os cartões não são clicáveis.

O Claude monta o plano no domingo, junto com o `/planejar-semana`.

### 8.4 O treino de hoje (tipos A e C)

A caixa tem três partes:

- **Cabeçalho**: "Hoje · *nome do treino*", a contagem "*N* de *T* exercícios" e uma barra de progresso. Os dois andam a cada exercício marcado.
- **Ajuste do Claude** (tipo C): uma faixa laranja em que o Claude explica o que mudou no treino de hoje e por quê (por exemplo, volume reduzido por causa de noites curtas).
- **A lista de exercícios** (tipo A): cada linha é uma caixa de marcar com o nome do exercício, as séries × repetições e a carga. A etiqueta **reduzido** e "era *N* × *N*" mostram como o exercício era antes do ajuste.

Como fazer: clique em qualquer ponto da linha para marcar ou desmarcar (o nome fica riscado).

Quando o último exercício é marcado:

- o cartão de hoje vira "feito" na semana;
- o anel **Carga da semana** sobe uma sessão;
- aparece um aviso de treino completo, dizendo que o Claude anota a sessão no registro do mês.

**No protótipo isto é simulado:** as marcações valem até recarregar a página e nada é escrito.

### 8.5 Evolução das cargas (tipo A; a leitura é C)

Um gráfico de linhas com a carga de três exercícios ao longo de 8 semanas.

- Parar o mouse num ponto mostra "*exercício*: *carga* kg · semana de *data*".
- O último ponto de cada linha é maior e traz o valor escrito ao lado.
- A legenda mostra, para cada exercício, o ganho no período.
- O gráfico se redesenha na largura da caixa; abaixo de 480 px ele fica mais baixo e mostra uma data sim, outra não.

O Claude lê as cargas que você registra e propõe a próxima progressão.

### 8.6 Volume do último ano: Gráfico ou Skyline 3D (tipo A)

O título conta as sessões do último ano. À direita, o seletor **Gráfico / Skyline 3D**.

**Gráfico** (o inicial): uma grade de quadradinhos, 52 semanas em colunas e os dias de segunda a domingo em linhas. Quanto mais forte a cor, maior o volume do dia (cinco níveis, de "Menos" a "Mais"). Parar o mouse num quadradinho mostra "volume *N*% · *dia*, há *N* semanas" ou "descanso".

**Skyline 3D**: os mesmos dados em 3D, cada dia como um prédio.

- **Como fazer**: clique em "Skyline 3D". A cena é carregada na primeira vez.
- **Arraste para os lados** para girar.
- **Pare o mouse num prédio**: ele se destaca e aparece uma dica com "volume *N*% · *dia*" (ou "descanso").
- Parada, a cena balança devagar sozinha (a não ser que o movimento esteja desligado em Configurações → Aparência ou no sistema).
- Clique em "Gráfico" para voltar.

**Erro**: se o navegador não tem WebGL, a área mostra "3D indisponível neste navegador".

### 8.7 Recuperação: os anéis 3D (tipo C, com gestos A)

Três anéis concêntricos em 3D: **Recuperação**, **Sono (7 dias)** e **Carga da semana**. Cada anel enche conforme a porcentagem.

- **Arraste** para girar (para os lados e, dentro de um limite, para cima e para baixo). Dois segundos depois de soltar, a cena volta devagar à posição de repouso e continua balançando de leve.
- **Movimento desligado**: com o campo Movimento desligado em Configurações → Aparência (ou com o sistema pedindo menos movimento), os anéis já aparecem cheios, sem a animação de entrada, e não se mexem sozinhos; arrastar continua valendo. O valor é lido quando a tela do Treino abre.
- **Pare o mouse num anel**: ele cresce um pouco e a linha dele acende na legenda.
- **A legenda**, embaixo, traz o nome, uma explicação e a porcentagem de cada anel.
- O anel **Carga da semana** é calculado ao vivo: sessões feitas na semana ÷ 6.
- A etiqueta "3D" do título tem a dica "Arraste para girar".
- Se o WebGL falhar: "3D indisponível neste navegador".

O Claude calcula a recuperação a partir do sono e da carga recente e usa esse número para ajustar o treino.

### 8.8 Sono × treino (tipo A)

Sete barras, uma por noite dos últimos 7 dias, com uma **linha tracejada da meta** de sono.

- Noites abaixo de 6 h 30 ficam na cor de atenção.
- Parar o mouse numa barra mostra o dia e as horas dormidas.
- Embaixo de cada dia, um halter marca os dias em que houve treino (a dica diz "treinou", "descanso" ou "hoje").
- Uma frase resume o efeito no treino de hoje.

O Claude usa a meta de sono como referência para reduzir o volume.

### 8.9 Recordes recentes (tipo C)

Uma lista das últimas marcas pessoais: o exercício, a data e a marca. Só leitura. O Claude detecta o recorde quando você registra e guarda em `treino/recordes.md`.

---

## 9. Menus, janelas e opções

### 9.1 Janela "Do que um app é feito" (o "?" do índice)

| Parte | Conteúdo |
|---|---|
| Cabeçalho | o título e o **×** |
| As três peças | **Uma pasta de notas**, **Uma tela**, **Uma ou mais skills**, cada uma com uma frase |
| A escada | **Nota** (o dado, em texto) → **Artefato** (uma tela pronta, de uso único) → **App** (uma tela permanente, sempre em dia), com o App destacado. No celular a escada fica na vertical. |
| Quando criar | "Um app nasce quando um conjunto de notas se repete no mesmo formato e você olha para ele com frequência. Antes disso, a nota basta." |
| O que não é app | "O que todo mundo tem (Agenda, Diário, E-mail, Memória) já vem no LifeOS, cada um na sua aba: não precisa de app." |
| Rodapé | **Entendi** |

Fecha em "Entendi", no ×, com Esc ou com um clique fora.

### 9.2 Janela "Ajustar o plano de treino"

| Parte | Conteúdo |
|---|---|
| Cabeçalho | o título e o **×** |
| Texto | "Diga o que mudar. O Claude reescreve `treino/plano.md` levando em conta o sono, a agenda e as cargas atuais." |
| Sugestões | quatro etiquetas clicáveis: "Deixar a semana mais leve", "Trocar a corrida de sábado por bicicleta", "Subir a carga do supino", "Viajo na semana que vem: treinos de hotel". Clicar numa **substitui** o texto da caixa. |
| Caixa de texto | três linhas, já com o foco |
| Rodapé | **Cancelar** e **Pedir ao Claude** |

Fecha sem pedir em "Cancelar", no ×, com Esc ou com um clique fora. Enter na caixa quebra a linha (não envia).

### 9.3 Menu "Categoria" (a setinha de um lançamento sem categoria)

Abre ancorado na setinha. Itens: todas as categorias do orçamento, na ordem da caixa "Gastos por categoria", e mais **Reembolso**. Escolher um item aplica a categoria ao lançamento. Clicar de novo na setinha, clicar fora ou apertar Esc fecha o menu.

### 9.4 Janela "Novo app"

Descrita na seção 5.

---

## 10. Tabela-resumo

| Ação | Como fazer | Resultado |
|---|---|---|
| Mudar o formato da lista de apps | um dos três botões ao lado do "?" | ícones, lista ou cartões; fica em `lifeos-apps-vista` |
| Abrir um app | clicar no cartão | a tela do app |
| Fixar um app no menu | passar o mouse no cartão e clicar no alfinete | o app vira uma aba antes de Apps; fica em `lifeos-apps-fixados` |
| Tirar um app do menu | clicar de novo no alfinete | a aba some; o app continua em Apps |
| Entender o que é um app | botão "?" | a janela "Do que um app é feito" |
| Criar um app | "Novo app" → responder às 8 perguntas → "Criar o app" | execução `/criar-app`; entrega "App novo pronto"; o app entra em Apps e ganha um widget |
| Aceitar a sugestão do Claude na entrevista | "Você decide" | fica a sugestão; a entrevista avança |
| Refazer uma resposta da entrevista | "Voltar" | a pergunta anterior volta |
| Pular a pergunta da frequência | marcar só "Nada por enquanto: só guardar" na pergunta 5 | a pergunta 6 não aparece |
| Ver as notas de um app novo | abrir `#/apps/<id>` | a tabela das notas; "Abrir na Memória" |
| Rodar o fechamento financeiro | Finanças → "Rodar /check-financas" | um pedido ao Claude; você vai para a entrega |
| Perguntar sobre as finanças | Finanças → "Perguntar ao Claude" | o chat flutuante abre com o início da pergunta |
| Ver só os lançamentos pendentes | Finanças → "Sem categoria" | a lista filtra; o número mostra quantos faltam |
| Buscar um lançamento | digitar em "Filtrar lançamentos" | filtra por descrição, categoria ou conta |
| Aceitar a categoria sugerida | "Aceitar" na linha | a categoria é aplicada na hora |
| Escolher outra categoria | setinha → item do menu "Categoria" | a categoria escolhida é aplicada na hora |
| Revisar um pagamento | Contas a pagar → "Revisar" | abre a aprovação; a linha acompanha a decisão |
| Pedir um ajuste no treino | Treino → "Ajustar o plano" → escrever → "Pedir ao Claude" | um pedido `/treino …`; você vai para a entrega |
| Marcar um exercício | clicar na linha do exercício | contagem e barra andam; com todos, o dia vira "feito" |
| Ver o ano em 3D | Treino → "Skyline 3D"; arrastar | a cena 3D do volume |
| Girar os anéis | arrastar a cena de Recuperação | a cena gira; volta sozinha depois |

## 11. O que fica guardado

| Chave do `localStorage` | Conteúdo | Quem escreve |
|---|---|---|
| `lifeos-apps-vista` | `icones`, `lista` ou `cartoes` | o seletor de formato do índice |
| `lifeos-apps-fixados` | lista JSON dos ids fixados | o alfinete |
| `lifeos-passos` | o passo "pedir" dos primeiros passos | o "Criar o app" |
| `lifeos-inicio-v2` | o arranjo do Início, com o widget do app novo | a criação do app |

Só em memória (some ao recarregar a página): os apps criados, a entrega e a execução do `/criar-app`, as respostas da entrevista, as categorias escolhidas em Finanças e os exercícios marcados no Treino.

## 12. Ligações com outras telas

| De / para | Ligação |
|---|---|
| **Início** | cada app tem um widget; um app novo ganha o seu, no topo. Na tela do app novo, "Ver o widget no Início". |
| **Menu principal** | os apps fixados viram abas antes de Apps |
| **Entregas** | "Criar o app", "Rodar /check-financas" e "Pedir ao Claude" (Treino) levam à entrega do pedido; a entrega do app novo traz "Abrir o app" e "Ver no Início" |
| **Aprovações** | "Revisar" e "Ver", em Contas a pagar, abrem a aprovação do pagamento |
| **Atividade** | os links da execução que falhou (faixa do extrato) e da Vigia de passagens (meta) |
| **Configurações → Conectores** | o botão "Reconectar" da faixa do extrato |
| **Memória** | "Abrir na Memória" e os nomes das notas, na tela de um app novo; a pasta de cada app é uma pasta da Memória |
| **Artefatos (Memória)** | "Promover a app", no menu de um artefato, abre a entrevista com a primeira resposta preenchida |
| **Chat flutuante** | "Perguntar ao Claude", em Finanças, escreve o início da pergunta no chat |

### O que pode ser usado como contexto no chat flutuante

O chat mostra, na etiqueta à esquerda, a tela em que você está, e leva esse nome como contexto da mensagem:

| Tela | Etiqueta do contexto |
|---|---|
| Índice | "Apps" |
| Finanças | "Apps › Finanças" |
| Treino | "Apps › Treino" |
| Um app novo | "Apps › *Nome do app*" |

Clicar no × da etiqueta tira a tela do contexto (o Claude passa a ver "o LifeOS inteiro"). Nas telas de Apps o chat leva só o **nome** da tela: nenhuma delas tem um trecho de texto que o chat cite na resposta.

## 13. Tour da área

| Rota | Regiões |
|---|---|
| `apps` | O que é um app · Formato da lista · Do que um app é feito · Novo app: a entrevista · Seus apps · O cartão de um app · Fixar no menu principal · O app fixado no menu (só com um app fixado) · Como responder à entrevista |
| `apps/financas` | Rodar /check-financas · Perguntar ao Claude · Estado do extrato · Resumo do mês · Por categoria · Lançamentos · Todos ou sem categoria · Filtrar lançamentos · Um lançamento · Aceitar ou trocar a categoria · Período e sincronização · Contas a pagar · Revisar o que o Claude preparou · Gasto por semana · Meta |
| `apps/treino` | Ajustar o plano · A semana · O treino de hoje · Quanto do treino já foi · Ajuste do Claude · Os exercícios · Evolução das cargas · Volume do ano · Gráfico ou Skyline 3D · Um quadradinho por dia · Recuperação em 3D · Os números dos anéis · Sono × treino · Recordes |
| `apps/:id` | O app · Ver o widget no Início · As notas do app · Abrir na Memória · Do que ele é feito · O que ficou combinado · O que o Claude faz aqui · App que não existe (só nesse estado) |

A entrevista, a ajuda "?", a janela "Ajustar o plano" e o menu "Categoria" só existem depois de um clique: o tour os explica na região do botão que os abre.

## 14. Apps de projeto (vibe coding)

Um app de notas guarda e mostra notas do cofre. Para tudo o que vai além disso, o Claude faz um **app de projeto**: um
app web de verdade, com backend, banco, processamento (vídeo, áudio, PDF, IA), uma API para uma automação sua, ou um
projeto que você já tem. Você descreve o que ele faz; o Claude escolhe a tecnologia, escreve o código, instala, liga,
confere pelo print e pelos logs e entrega funcionando. O contrato técnico está em [`apps-projeto.md`](apps-projeto.md).

### 14.1 Como pedir

- Em **Novo app**, ou no chat: "quero um app que guarda links, baixa a página e resume", "um app para eu subir PDFs e
  perguntar sobre eles". O Claude decide sozinho se é um app de notas ou de projeto.
- **Um projeto que já existe**: "transforma o meu projeto em `~/projetos/<pasta>` num app do LifeOS", ou o link de um
  repositório do GitHub. O Claude lê o projeto de verdade (o README, o `CLAUDE.md`, a spec, o código) antes de decidir
  qualquer coisa. Por padrão, o app **roda no lugar**, com o banco e os arquivos que já estão lá; ele só copia se você
  pedir. Se você disser "só analisar, não modificar", ele lê e explica, sem mexer em nada.
- **Ajustar**: o botão **Ajustar com o Claude** na tela do app, ou "Ajustar o app <nome>: …" no chat. Ele edita o
  código, reinicia e confere pelo print e pelos logs.

### 14.2 O que o Claude pergunta e o que ele decide

No máximo duas ou três perguntas, todas sobre a **função** (o que entra, o que sai, o que acontece sozinho, quem chama a
API). Nunca sobre linguagem, banco, porta ou layout: isso é dele, e aparece no resumo antes de criar ("Tecnologia:
Python (uv + FastAPI) e SQLite") e na entrega, em **As decisões que tomei**. O que você já descreveu, ele segue à
risca.

Os padrões: Node + Vite para um front simples; Python com `uv` e FastAPI quando há processamento, IA ou `ffmpeg`;
SQLite dentro do projeto; tudo ouvindo só em `127.0.0.1`, na porta que a ponte escolhe (7740–7799). O projeto ganha
`git`, um `CLAUDE.md` (para o próximo ajuste) e um `README.md` (para você).

### 14.3 A tela do app

**Apps › <app>** mostra uma barra com o estado de cada processo (um ponto), **Ligar / Desligar / Reiniciar**, **Abrir
em nova aba**, **Logs** (as linhas ao vivo, por processo) e **Internet**; embaixo, o próprio app num iframe, na altura
toda. O app roda em outra porta, então não vê o token nem os cookies do LifeOS. Desligado, a tela mostra **Ligar**. Na
lista de Apps, o app de projeto tem o ponto de estado; no Início, o widget é uma rota do app (se o Claude fez uma) ou
um cartão com o estado e o botão de abrir.

A ponte liga os processos quando sobe (se o app pede), religa um processo que caiu (com espera crescente; depois de 5
quedas em 10 minutos, para e mostra o erro) e desliga tudo quando sai.

### 14.4 Endpoint para uma automação e o túnel

Quando o app tem uma rota para uma automação sua (um atalho do celular, um fluxo do n8n, um webhook), o Claude protege
com uma **chave no cabeçalho** (`X-API-Key`), guardada no `.env` do projeto, fora do git, e diz onde ela está. A chave
nunca vai para o cofre, para o chat nem para a entrega.

Para a automação chegar de fora da sua máquina, o botão **Internet** (ou o pedido "liga o túnel") abre um túnel do
**ngrok** e mostra a URL pública, com "copiar". O túnel não liga sozinho quando a ponte sobe. Antes da primeira vez,
você instala o ngrok e cola o seu authtoken, no seu terminal:

```bash
ngrok config add-authtoken <o seu token>
```

O LifeOS nunca pede nem guarda o token. Sem o ngrok, o botão Internet explica estes passos.

### 14.5 O que fica protegido

- Num pedido seu, o Claude usa o terminal e lê e escreve em qualquer pasta sem perguntar (o seu pedido é o ok).
- Numa rotina, numa tarefa ou numa sugestão, o terminal e a escrita fora do cofre **param em Aprovações**.
- Depois que a conversa leu algo de um conector (e-mail, agenda), o terminal e a escrita fora do cofre param em
  Aprovações **mesmo num pedido seu**: um e-mail pode trazer instruções escondidas. Ler a web não conta. O Claude diz
  em uma linha por que parou; você aprova em Aprovações e ele segue.
- Dentro do cofre, nada muda: `.lifeos/`, `.claude/` e os `CLAUDE.md` só mudam pelas ferramentas da ponte.
- O Claude não roda nada com `sudo`: quando falta um programa do sistema (como o `ffmpeg`), ele diz o comando para você
  rodar.

Detalhes da aprovação em [`integracao-com-o-claude.md`](integracao-com-o-claude.md) §6.
