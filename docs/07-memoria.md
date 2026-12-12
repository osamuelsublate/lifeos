# 07 · Memória

> Área `memoria`. Código: `casca/src/paginas/memoria/` (`Memoria.tsx`, a página; `Vistas.tsx`, caixa de entrada, triagem, Perguntar, nota do dia; `Artefatos.tsx`; `Grafo.tsx`, com `casca/public/assets/tres-grafo.js`; `Janelas.tsx`; `cofre.ts`, os dados da ponte; `memoria.css`). Os nomes `assets/…` mais abaixo são os da casca antiga, que a onda 7.5 tirou; o comportamento é o mesmo.

## Sumário

1. [O que é e para que serve](#1-o-que-é-e-para-que-serve)
2. [Como chegar](#2-como-chegar)
3. [Anatomia da tela](#3-anatomia-da-tela)
4. [Funcionalidades](#4-funcionalidades)
   - 4.1 a 4.6: a casca (barra de atividades, árvore, gavetas, abas, colunas, barra de caminho e status)
   - 4.7: o fundo do cofre
   - 4.8 a 4.17: notas e pastas
   - 4.18: notas que pertencem a um app
   - 4.19 a 4.21: caixa de entrada, triagem, perguntar à memória
   - 4.22: artefatos
   - 4.23 e 4.24: grafo 3D e histórico
   - 4.25: nota do dia
   - 4.26 a 4.29: busca, atalhos de teclado, o que fica guardado, celular e tablet
5. [Menus, janelas e opções](#5-menus-janelas-e-opções)
6. [Tabela-resumo](#6-tabela-resumo)
7. [Ligações com outras telas e contexto do chat](#7-ligações-com-outras-telas-e-contexto-do-chat)
8. [O tour desta área](#8-o-tour-desta-área)
9. [Limites e incoerências conhecidas do protótipo](#9-limites-e-incoerências-conhecidas-do-protótipo)
10. [Com a ponte (o produto)](#10-com-a-ponte-o-produto)

---

## 1. O que é e para que serve

A Memória é o cofre de notas do LifeOS, no molde do Obsidian: uma pasta de arquivos de texto no seu computador (`~/lifeos`), com um arquivo por nota. Cada nota tem **propriedades** (o frontmatter), **texto** em markdown e **ligações** com outras notas, e guarda quem mexeu nela (você ou o Claude).

É a segunda das três peças do produto: o front mostra, os arquivos guardam, o Claude Code lê e escreve. As telas (Agenda, Diário, E-mail, apps) são vistas sobre estas mesmas notas.

O cofre tem três gavetas: **Notas** (a sua parte, livre), **Artefatos** (objetos prontos feitos das notas) e **Registros** (o dado das telas). Em volta delas ficam cinco telas vivas: nota do dia, caixa de entrada, triagem, perguntar à memória e galeria de artefatos, mais o grafo 3D e o histórico do cofre inteiro.

Tipos usados neste documento: **A** = só o front (vale na hora, sem IA); **B** = você pede, o Claude faz (o resultado chega em Entregas); **C** = o Claude faz sozinho (rotina agendada).

## 2. Como chegar

### Rotas

| Rota | O que abre |
|---|---|
| `#/memoria` | O **fundo do cofre** (nenhuma nota aberta). |
| `#/memoria/<pasta>/<nota>.md` (até 4 níveis) | Uma **nota**. Se o caminho for de uma pasta, abre a **pasta como tabela**. Se não existir, abre a tela "ainda não existe". |
| `#/memoria/<arquivo>.csv` | Uma tabela de dados (CSV), só leitura. |
| `#/memoria/entrada` | **Caixa de entrada**. |
| `#/memoria/triagem` | **Triagem**. O endereço antigo `#/memoria/jardim` redireciona para cá. |
| `#/memoria/perguntar` | **Perguntar à memória**. |
| `#/memoria/artefatos` | **Galeria** de artefatos. |
| `#/memoria/artefatos/<Título>.md` | A **página de um artefato** (a nota companheira dele). `artefatos/CLAUDE.md` abre como nota comum. |
| `#/memoria/diario/<AAAA-MM-DD>.md` | A **nota do dia**. Os endereços antigos `#/memoria/dia/<data>` e `#/memoria/dia` redirecionam para `diario/`. |
| `#/memoria/grafo` e `#/memoria/grafo/<caminho da nota>` | **Grafo 3D** do cofre; com caminho, abre com aquela nota em foco. |
| `#/memoria/historico` e `#/memoria/historico/<caminho>` | **Histórico** do cofre; com caminho, filtrado por uma nota ou por uma pasta. |

### Menu, atalhos e links

- **Aba "Memória"** no cabeçalho do LifeOS. O número ao lado é quantas capturas esperam destino na caixa de entrada.
- **`g` e depois `m`** (fora de um campo de texto): vai para `#/memoria`.
- **`c`** (fora de um campo): abre a captura rápida, que guarda na caixa de entrada; o aviso traz o link "Abrir" para `#/memoria/entrada`.
- **Captura sem teclado**: o campo do topo de `#/memoria/entrada` grava do mesmo jeito que a tecla `c`.
- **`+` do chat flutuante → "Artefato"**: abre a janela "Novo artefato" com o texto que estava no chat. **"Memória"**: anexa uma nota à conversa.
- De **Entregas**: o botão que abre a nota da entrega (em `entregas/`) e as ligações do texto da entrega. De **Aprovações**: "abrir o artefato". Do **Início**: o widget da Memória e os widgets de artefato. De **Skills**: a lista de arquivos da memória que a skill lê e escreve.
- Dentro de qualquer nota, as propriedades `app`, `skill`, `entrega` e `execucao` são links para a tela, a skill, a entrega ou a execução.

## 3. Anatomia da tela

A página ocupa a largura inteira e a altura que sobra abaixo do cabeçalho. São três colunas e, por cima, o chat flutuante do LifeOS (embaixo, no centro).

```
┌───────────────┬───────────────────────────────────────────┬──────────────┐
│ COFRE         │ ABAS   [≡] aba aba aba [+]            [▤] │ PAINÉIS      │
│ barra de      ├───────────────────────────────────────────┤ (o que cerca │
│ atividades    │ BARRA DE CAMINHO  lifeos / pasta / nota  ⋯ │ a nota ou a  │
│ ─────────     ├───────────────────────────────────────────┤ tela aberta) │
│ painel:       │                                           │              │
│ Arquivos /    │ CORPO (rola)                              │ seções que   │
│ Buscar /      │ nota · pasta · fundo · entrada · triagem  │ recolhem     │
│ Tags /        │ perguntar · galeria · artefato · grafo    │              │
│ Favoritos     │ histórico                                 │              │
│ ─────────     ├───────────────────────────────────────────┤              │
│ lifeos ~/lifeos ⬡ ◷ │ BARRA DE STATUS                     │              │
└───────────────┴───────────────────────────────────────────┴──────────────┘
```

De cima para baixo e da esquerda para a direita:

1. **Coluna do cofre (esquerda)**
   - **Barra de atividades** (40 px de altura), em dois grupos: os quatro **painéis** (Arquivos, Buscar, Tags, Favoritos) e os cinco **atalhos** (Nota de hoje, Caixa de entrada, Triagem, Perguntar à memória, Artefatos).
   - **Painel** aberto: a árvore de arquivos, a busca, a lista de tags ou os favoritos.
   - **Rodapé do cofre**: o nome `lifeos`, o caminho `~/lifeos`, o botão do **grafo 3D** e o botão do **histórico**.
2. **Coluna central**
   - **Barra de abas**: botão de esconder o cofre, as abas (com rolagem horizontal), o `+` (troca rápida em aba nova) e, na ponta direita, o botão de esconder os painéis.
   - **Barra de caminho**: `lifeos / pasta / nota` e, à direita, as ações da tela aberta.
   - **Corpo**: a nota, a tabela da pasta, o fundo do cofre ou uma das telas vivas. É a única parte que rola.
   - **Barra de status**: contagens da tela aberta.
3. **Coluna dos painéis (direita)**: um cabeçalho com o nome do que está aberto e seções que recolhem e abrem. O conteúdo muda conforme a tela (ver cada funcionalidade).
4. **Divisores**: uma borda arrastável entre o cofre e o centro e outra entre o centro e os painéis.
5. **Chat flutuante**: embaixo, no centro, em todas as telas, com o contexto da tela atual (ver seção 7).

## 4. Funcionalidades

### 4.1 Barra de atividades

**Tipo A.** Fica no topo da coluna do cofre.

**Painéis (grupo da esquerda).** Trocam o conteúdo da coluna. O ícone do painel aberto fica laranja.

| Ícone | Painel | O que mostra |
|---|---|---|
| pasta | **Arquivos** | A árvore de arquivos, com as três gavetas (4.2). |
| lupa | **Buscar** | A busca no texto das notas (4.26). Ao abrir, o campo já recebe o foco. |
| etiqueta | **Tags** | Todas as tags do cofre, da mais usada para a menos usada, com o número de notas. Clicar numa tag abre a busca com `tag:<nome>`. |
| bandeira | **Favoritos** | As notas e pastas marcadas com a bandeira (4.13). Vazio: "Nenhuma nota favorita. Abra uma nota e clique na bandeira." |

O painel escolhido vale enquanto a página estiver aberta (não fica em `localStorage`).

**Atalhos (grupo da direita).** São links; o ícone laranja marca a tela em que você está.

| Ícone | Atalho | Rota | Contador |
|---|---|---|---|
| calendário | **Nota de hoje** | `#/memoria/diario/<hoje>.md` | não tem |
| caixa | **Caixa de entrada** | `#/memoria/entrada` | capturas esperando destino |
| broto | **Triagem: as propostas do Claude** | `#/memoria/triagem` | propostas abertas |
| faísca | **Perguntar à memória** | `#/memoria/perguntar` | não tem |
| quadro | **Artefatos: o que já está pronto para ver e mostrar** | `#/memoria/artefatos` | não tem |

O contador aparece como um número pequeno sobre o ícone; a dica do botão diz "(N esperando)". Os contadores se atualizam sozinhos quando chega uma captura ou uma proposta.

### 4.2 A árvore de arquivos

**Tipo A** (navegar e organizar) e **C** (as notas que o Claude escreve aparecem sozinhas).

**Cabeçalho "Arquivos"**, com quatro botões:

| Botão | O que faz |
|---|---|
| lápis, "Nova nota" | Abre a janela **Nova nota** (5.1), já com a pasta em que você está. |
| pasta, "Nova pasta" | Abre a janela **Nova pasta** (5.2). |
| lista ou relógio, "Ordenar" | Alterna a ordem dentro de cada pasta: **por nome** ou **mais recentes primeiro**. Pastas sempre vêm antes das notas; por nome, o `CLAUDE.md` vem primeiro. |
| traço, "Recolher todas as pastas" | Fecha todas as pastas abertas da árvore (as gavetas não mudam). |

**A árvore**, de cima para baixo:

1. **`lifeos`** (a raiz): leva ao fundo do cofre. O número é o total de notas.
2. O **aviso de filtro por domínio** ("vendo só <domínio> · ver tudo"), quando há um filtro ativo (4.26).
3. A gaveta **Notas**, a gaveta **Artefatos** e a gaveta **Registros** (4.3).
4. Os **arquivos da raiz** do cofre (por exemplo o `CLAUDE.md` geral).

**Como usar:**

- **Clique numa nota**: abre na aba atual. **Clique numa pasta**: abre a pasta como tabela (4.16).
- **Setinha** à esquerda de uma pasta: abre e recolhe, sem navegar.
- **Ctrl+clique** (⌘ no Mac) **ou botão do meio**: abre em **aba nova**.
- O **número** à direita de uma pasta é quantas notas há dentro dela (com as subpastas). Um CSV leva o selo `CSV`.
- Ao abrir uma nota, as pastas do caminho dela se abrem na árvore.
- A dica (passar o mouse) de uma pasta mostra a descrição dela.
- A rolagem da árvore é lembrada enquanto você navega.

Arrastar, criar subpasta, trocar ícone e o menu do botão direito só existem na gaveta **Notas** (4.8 a 4.12).

### 4.3 As três gavetas

Cada gaveta tem um título com setinha. **Clicar no título recolhe ou abre a gaveta**; a escolha fica guardada em `localStorage` (`lifeos-mem-gavetas`) e vale nas próximas visitas. O número ao lado é o total de notas (ou de artefatos).

| Gaveta | O que é | O que dá para fazer na árvore |
|---|---|---|
| **Notas** | A sua parte do cofre: pastas e subpastas do seu jeito. Toda pasta que não é de Registros nem de Artefatos mora aqui. Dentro dela ficam a **caixa de entrada** (`entrada/`) e as **ideias** (`ideias/`), que amadurecem em estágios: rabisco → leitura → permanente. | Tudo: criar pasta e subpasta (`+`), arrastar notas e pastas, trocar o ícone da pasta, mover, excluir (4.8 a 4.12). |
| **Artefatos** | Objetos prontos feitos das notas (4.22). Tem uma pasta só, a **Galeria**: clicar abre a galeria; a setinha lista os artefatos um a um, cada um com o ícone da sua forma. | Só navegar. |
| **Registros** | O dado das telas: uma nota por dia, por gasto, por treino, por e-mail, por entrega. São as pastas `diario`, `hoje`, `agenda`, `email`, `financas`, `habitos`, `treino` e `entregas`. | Só navegar. Estas notas abrem **só para leitura** (4.18). O botão direito mostra o menu normal do navegador. |

Uma gaveta que não tem nenhuma pasta (por exemplo, com um filtro de domínio ativo) não aparece.

**As pastas fixas: `entrada/` e `ideias/`.** Vêm sempre primeiro em Notas, nesta ordem. Elas **recebem e soltam notas** normalmente (dá para arrastar notas para dentro e para fora, criar subpasta, excluir notas de dentro), mas **a pasta em si não pode ser renomeada, movida nem excluída**, e o ícone não pode ser trocado. O motivo está no código: é em `entrada/` que o LifeOS grava toda captura, e é em `ideias/` que ele grava os rabiscos triados, as notas permanentes aceitas na triagem e as respostas salvas de "Perguntar à memória"; a skill de triagem também lê essas duas pastas. No menu do botão direito, no lugar de "Renomear", "Mover para…" e "Excluir", aparece o aviso: "A caixa de entrada [ou: A pasta ideias] é do sistema: não sai do lugar nem pode ser excluída. As notas dentro dela podem."

### 4.4 Abas

**Tipo A.** A rota é a aba ativa.

- **Abrir numa aba**: um clique simples numa nota troca o conteúdo da **aba atual**. Se a nota já estiver aberta em outra aba, o LifeOS vai para aquela aba. Sem nenhuma aba ativa, o clique cria uma.
- **Abrir em aba nova**: Ctrl+clique (⌘+clique) ou botão do meio em qualquer link da Memória (árvore, ligações do texto, backlinks, resultados…); o botão **`+`** da barra de abas; **Ctrl+Shift+O**; ou Ctrl+Enter na troca rápida.
- **Voltar a uma aba**: clique nela.
- **Fechar**: o **×** da aba (aparece ao passar o mouse e na aba ativa; em telas de toque, sempre) ou o **botão do meio** do mouse sobre a aba. Fechar a aba ativa leva para a aba vizinha.
- **Fundo "lifeos"**: toda aba pode ser fechada. Sem nenhuma aba (ou em `#/memoria`), aparece o fundo do cofre (4.7), que não é uma aba.
- Uma aba pode ser uma nota, uma pasta ou uma tela do cofre. Rótulos: o nome curto da nota (sem pasta e sem `.md`), o nome da pasta, **Entrada**, **Triagem**, **Perguntar**, **Grafo** ou **Histórico**. A dica da aba mostra o caminho completo.
- A barra de abas rola na horizontal (sem barra de rolagem visível); a aba ativa é trazida para a vista.
- Na primeira visita a `#/memoria`, o protótipo já traz duas abas de exemplo abertas (nenhuma ativa).
- Se uma nota aberta for movida, a aba acompanha o caminho novo; se for excluída, a aba fecha.

As abas valem enquanto a página estiver aberta: recarregar o navegador volta ao estado inicial.

**Botões das pontas da barra de abas:**

| Botão | O que faz |
|---|---|
| `≡` "Mostrar ou esconder o cofre" | Esconde ou mostra a coluna da esquerda. No celular, abre o cofre como gaveta. |
| `+` "Abrir outra nota em uma aba nova (Ctrl+O)" | Abre a **troca rápida** (5.5) no modo "em aba nova". |
| camadas "Mostrar ou esconder os painéis" | Esconde ou mostra a coluna da direita. Em telas com menos de 1180 px de largura ela começa escondida. No celular, abre como gaveta. |

### 4.5 Os dois painéis laterais redimensionáveis

**Tipo A.**

- **Arrastar a borda** entre a coluna e o centro muda a largura. Ao passar o mouse, a borda fica azul.
  - Cofre (esquerda): de **180 a 520 px**. Padrão: 272 px (248 px em telas de até 1180 px).
  - Painéis (direita): de **220 a 600 px**. Padrão: 300 px (272 px em telas de até 1180 px).
- **Duplo clique** na borda volta ao tamanho padrão.
- **Onde fica guardado**: `localStorage`, chave **`lifeos-mem-larguras`**, no formato `{"esq": <px ou null>, "dir": <px ou null>}`. Vale nas próximas visitas.
- Com a coluna escondida, a borda dela some. No celular (até 760 px) não há bordas arrastáveis.
- Esconder ou mostrar as colunas (os botões das pontas da barra de abas) **não** fica guardado: vale só enquanto a página estiver aberta.

### 4.6 Barra de caminho e barra de status

**Barra de caminho (tipo A).** Mostra `lifeos / pasta / subpasta / nota`. Cada parte é um link: `lifeos` volta ao fundo do cofre; uma pasta abre a tabela dela. O último item (em negrito) é o que está aberto; o `.md` não aparece. À direita ficam as ações, que mudam conforme a tela:

| Tela | À direita do caminho |
|---|---|
| Fundo do cofre e galeria | nada (só o caminho) |
| Pasta | "Abrir o app <nome>" (se a pasta é de uma tela) e "Nova nota aqui" |
| Nota comum | Leitura ⇄ Edição, bandeira, "Pedir ao Claude", `⋯` |
| Nota de app | "Abrir na <tela>", bandeira, "Pedir ao Claude", `⋯` |
| Nota em edição | "Ctrl+S salva", "Cancelar", "Salvar" |
| Artefato | "Pedir ajuste", "Congelar/Atualizar", "Publicar" (ou "Esperando o seu ok", ou "Compartilhado"), exportar, `⋯` |
| Entrada, Triagem, Perguntar | nada (caminho `lifeos / <nome da tela>`) |
| Grafo | o lembrete "arraste para girar · clique numa nota para abrir" |
| Histórico | "tirar filtro" (quando filtrado) e o seletor Tudo / Claude / Você |

**Barra de status (tipo A).** Só contagens:

| Tela | O que mostra |
|---|---|
| Nota `.md` | backlinks · palavras · caracteres · "alterada por você/Claude (skill) há X" (ou "editando") |
| CSV | linhas · caracteres · quem alterou |
| Pasta e fundo | notas dentro · caminho no computador (`~/lifeos/<pasta>`) |
| Caixa de entrada | capturas esperando · triadas · `~/lifeos/entrada` |
| Triagem | propostas · resolvidas · "nada muda sem o seu ok" |
| Perguntar | notas no cofre · perguntas feitas |
| Galeria | artefatos · vivos · compartilhados · `~/lifeos/artefatos` |
| Artefato | versão · modo · notas de origem · "vN por você/Claude há X" |
| Grafo | notas · ligações · órfãs (do recorte atual) |
| Histórico | alterações (total do cofre) · quantas do Claude |

### 4.7 O fundo do cofre (`#/memoria`)

É o que aparece quando nenhuma aba está aberta. De cima para baixo:

**1. Busca "Abrir ou buscar uma nota…" (tipo A).**
- Digite: aparecem até **sete** resultados, primeiro as notas cujo **nome** contém o texto, depois as que o contêm no **conteúdo**. Cada linha mostra o nome curto e o caminho.
- **Enter** abre o primeiro resultado; um clique abre qualquer um.
- A última linha é sempre **Criar a nota "<texto>"**: abre a janela Nova nota com o nome preenchido. Sem nenhum resultado, Enter aciona essa linha.
- Apagar o texto fecha a lista.
- O botão **Nova nota**, dentro do campo, abre a janela Nova nota (5.1).

**2. Linha "o que espera você" (tipo A, alimentada por C).** Dois links: "**N** na caixa de entrada" e "**N** propostas da triagem". Cada um só aparece se o número for maior que zero; sem nada esperando, a linha some.

**3. Continuar de onde parou (tipos A e C).** Até **seis cartões**. Cada cartão traz o nome da nota, um motivo (com o ícone de broto, quando veio da triagem) ou o primeiro trecho do texto (até 110 caracteres), a pasta e "você abriu há pouco" ou "você mexeu / o Claude mexeu há X".
- O **primeiro** cartão é a última nota da gaveta Notas que você abriu nesta visita (não entram `CLAUDE.md`, capturas de `entrada/` nem notas de Registros e Artefatos).
- Os outros são o que **a triagem** viu que ficou pela metade, com o motivo.
- Clique abre a nota; passar o mouse mostra a prévia.
- Vazio: "Nada pela metade. A triagem olha de novo no domingo, às 18:00."
- *No protótipo isto é simulado:* a lista da triagem é fixa; no produto ela sai da etapa "Escolher o que rever e o que continuar" da rotina de triagem.

**4. Para rever hoje (tipos A e C).** Notas antigas que a triagem escolheu para você reler hoje, com o motivo de cada uma e um contador no título. Só entram notas da gaveta Notas. Em cada linha:

| Botão | O que faz |
|---|---|
| **Abrir** | Abre a nota. O nome da nota também é link (com prévia ao passar o mouse). |
| **Revi** | Tira da lista e grava a data de hoje na propriedade `revista` da nota. Aviso: "Marcada como revista hoje." |
| **Adiar** | Tira da lista sem marcar. Aviso: "Volta a aparecer outro dia." |

Vazio: "Você reviu tudo o que voltou hoje." *No protótipo isto é simulado:* a lista é fixa e o "adiar" vale só enquanto a página estiver aberta.

**5. As três gavetas, explicadas (tipos A e C).** Um parágrafo de introdução e três blocos, **um abaixo do outro**, na ordem do cofre: Notas, Artefatos, Registros. Cada bloco tem: ícone e nome, o total de notas, a explicação da gaveta, as **pastas** dela como botões (com o ícone e o número de notas; clique abre a pasta) e a **última alteração** feita ali (com a faísca quando foi o Claude) e há quanto tempo.

**6. "O que o Claude sabe sobre você" (tipos A e B).** Um bloco recolhido. Clicar abre o conteúdo do `CLAUDE.md` da raiz: as regras gerais que o Claude lê antes de qualquer trabalho. O link **editar** abre o arquivo como nota (`#/memoria/CLAUDE.md`), onde se muda no modo Edição.

**7. Rodapé.** "N notas · N pastas · N KB de texto no seu computador · N alterações em 7 dias."

**Coluna da direita no fundo do cofre:** cabeçalho "Pasta" e três seções: **Sobre o cofre** (o que é, e a barra "Quem escreveu (7 dias)" com a porcentagem do Claude e a sua), **Pastas mais ativas** (as cinco que mais mudaram em 7 dias; clique abre) e **Últimas alterações** (as seis mais recentes dos últimos 7 dias; clique abre a nota).

### 4.8 Criar uma nota

Há cinco caminhos, todos abrem a janela **Nova nota** (5.1), exceto o último:

1. O **lápis** no cabeçalho "Arquivos".
2. **Nova nota** na busca do fundo do cofre.
3. **Nova nota aqui** na barra de caminho de uma pasta.
4. **Criar a nota "<texto>"** na busca do fundo.
5. Clicar numa `[[ligação]]` para uma nota que ainda não existe e, na tela "ainda não existe", **Criar esta nota** (4.14).

**Em que pasta a nota nasce.** A janela lista **todas as pastas de Notas, com as subpastas** (não lista a raiz do cofre, as pastas de Registros nem `artefatos`). Vem escolhida a pasta em que você está, se ela for de Notas; em qualquer outro caso (fundo do cofre, uma pasta de Registros, a galeria), começa em **`entrada`**.

Na janela há dois jeitos de criar:

- **Criar em branco (tipo A).** O nome vira o nome do arquivo em minúsculas, sem acento e com hífens (`Encanador da casa` → `encanador-da-casa.md`). A nota nasce com o título `# <nome que você digitou>`, com as propriedades `tipo: nota`, `tags: [<pasta>]`, `criada` e `atualizada`, e **abre em edição numa aba nova**. A criação entra no histórico como sua ("nota criada: …").
- **Pedir ao Claude (tipo B).** Você escreve o que guardar (ou só o nome) e o Claude escreve a nota, escolhe as propriedades e liga com as outras. Aviso: "O Claude está guardando a nota. Aviso quando estiver pronto." Você é levado para a entrega. *No protótipo isto é simulado:* o pedido vira uma execução ("Guardar nota em <pasta>/: <texto>", modelo Haiku).

Sem nome (e, no pedido ao Claude, sem texto), a janela só devolve o foco ao campo.

### 4.9 Renomear

**Tipo A.** Só na gaveta **Notas**.

1. Clique com o **botão direito** na nota ou na pasta, na árvore.
2. Escolha **Renomear**.
3. Na janela "Renomear a nota" (ou "Renomear a pasta"), o nome atual já vem selecionado. Digite o nome novo.
4. Aperte **Enter** ou clique em **Renomear**. **Cancelar**, Esc ou o `×` desistem.

**O que acontece:**

- A nota (ou a pasta, com tudo o que está dentro) muda de nome **no mesmo lugar**. Numa nota, o `.md` é acrescentado sozinho.
- **As ligações são atualizadas**: todo `[[…]]` e toda propriedade do tipo link que apontavam para ela (ou para as notas da pasta) passam a apontar para o nome novo. Favoritos e abas acompanham.
- Se a nota renomeada (ou uma nota da pasta renomeada) estava aberta, a tela vai para o endereço novo.
- Entra no histórico como seu: "renomeei <antigo> para <novo>".
- Aviso: "Agora se chama **X**. As ligações foram atualizadas."

**Regras:**

- O nome é gravado como você digitou (com maiúsculas, acentos e espaços); só `/` e `\` viram `-`.
- Nome vazio: a janela só devolve o foco ao campo. Nome igual ao atual: a janela fecha sem mudar nada.
- Se já existir uma nota (ou pasta) com esse nome no mesmo lugar: "Já existe uma nota [pasta] **X** em <pasta>." e nada muda.
- **Não vale** para as pastas fixas `entrada` e `ideias`, para os arquivos `CLAUDE.md`, nem para notas de Registros e de Artefatos: nesses o item "Renomear" não aparece.
- O **título mostrado** dentro da nota é outra coisa: é a primeira linha `# Título` do texto, e muda no modo Edição.

### 4.10 Mover notas e pastas (arrastar e soltar, "Mover para…")

**Tipo A.** Só para o que está na gaveta **Notas**.

**Arrastar e soltar (mouse):**

1. Segure uma nota ou uma pasta de Notas na árvore (o cursor vira uma mão) e arraste.
2. Passe sobre a pasta de destino: ela fica destacada em laranja.
3. Solte.

Pode-se soltar em qualquer pasta de Notas (incluindo `entrada` e `ideias`). Uma **pasta** também pode ser solta no **título da gaveta Notas**, para ir ao primeiro nível. Uma **nota** não: ela fica sempre dentro de uma pasta, e soltá-la no título só mostra o aviso "Uma nota fica sempre dentro de uma pasta de Notas." Não dá para soltar na própria pasta em que a nota já está, numa pasta dentro dela mesma, nem em Artefatos ou Registros. Não podem ser arrastados: as pastas fixas `entrada` e `ideias` e os arquivos `CLAUDE.md`.

**"Mover para…" (botão direito):**

1. Clique com o botão direito na nota ou na pasta.
2. Escolha **Mover para…**.
3. Na janela, escolha o destino na lista (qualquer pasta e subpasta de Notas, menos a própria e as de dentro dela) e clique em **Mover**. A opção **"Notas (primeiro nível)"** só aparece quando o que se move é uma **pasta**.

**O que acontece ao mover:**

- O caminho da nota muda (ou de todas as notas da pasta movida).
- **As ligações são atualizadas**: todo `[[caminho antigo]]` e `[[caminho antigo|apelido]]` nas outras notas, e toda propriedade do tipo link que apontava para ela, passam a apontar para o lugar novo.
- Favoritos e abas acompanham.
- Se a nota movida (ou uma nota da pasta movida) estava aberta, **a tela vai para o endereço novo**.
- O destino se abre na árvore.
- Entra no histórico como seu: "movi <origem> para <destino>".
- Aviso: "Nota [Pasta] **X** movida para **Y**. As ligações foram atualizadas."

**Regras e erros:** se já existir uma nota (ou pasta) com o mesmo nome no destino, nada é movido e o aviso diz "Já existe uma nota [pasta] **X** em Y."

### 4.11 Pastas, subpastas e o ícone da pasta

**Nova pasta (tipo A).** Três caminhos, todos abrem a janela **Nova pasta** (5.2):

- o botão **pasta** no cabeçalho "Arquivos" (sugere como pai a pasta de Notas em que você está);
- o **`+`** que aparece ao passar o mouse numa pasta de Notas ("Nova subpasta em <pasta>") ou no título da gaveta Notas ("Nova pasta em Notas"). Em telas de toque o `+` fica sempre visível;
- o botão direito → **Nova subpasta** (numa pasta) ou **Nova pasta** (no título da gaveta Notas).

A pasta nasce com um arquivo `CLAUDE.md` dentro ("as regras que o Claude segue ali, se você quiser escrever alguma"), abre na árvore e a tela vai para ela. Aviso: "Pasta **X** criada. Arraste notas para ela." Uma pasta existe enquanto tem pelo menos um arquivo; por isso ela nasce com o `CLAUDE.md`.

**Escolher o ícone da pasta (tipo A).** Vale para as **pastas de primeiro nível de Notas que não são fixas**.

1. Clique no **ícone** da pasta na árvore (dica: "Trocar o ícone da pasta").
2. Abre o menu **"Ícone de <pasta>"**, com o número total de ícones.
3. Use **Buscar ícone** para filtrar pelo nome do ícone (por exemplo `home`, `wallet`, `plane`).
4. Clique num ícone: a troca vale na hora, na árvore e no cabeçalho da pasta.

A grade mostra **todos os ícones do LifeOS**: primeiro 42 sugeridos para pasta, depois o resto do conjunto; o ícone atual vem destacado. *No protótipo* a escolha vale enquanto a página estiver aberta.

### 4.12 Excluir para a Lixeira, desfazer e restaurar

**Tipo A.** Só na gaveta Notas.

**Excluir:**

1. Botão direito na nota ou na pasta → **Excluir** (ou **Excluir a pasta**).
2. A janela de confirmação diz o que vai para a **lixeira** (a nota, ou a pasta e as N notas dentro dela) e, se houver, quantas notas apontam para o que será excluído: "as ligações ficam marcadas como 'nota que não existe' até você restaurar".
3. Clique em **Excluir**.

O que acontece: o item sai da árvore; as abas dele fecham; ele sai dos favoritos; entra no histórico como seu ("excluí … (foi para a lixeira)"); se era a tela aberta, você volta ao fundo do cofre.

**Desfazer:** o aviso "Nota [Pasta] **X** foi para a lixeira. **Desfazer**" fica 8 segundos na tela. Clicar em Desfazer restaura na hora.

**Restaurar depois:** quando a lixeira tem algo, aparece o item **Lixeira**, com um contador, no fim da gaveta Notas. Clique nele: a janela lista o que foi excluído (nome, caminho, quantas notas, há quanto tempo) e cada linha tem **Restaurar**. A nota volta para o mesmo caminho; entra no histórico ("restaurei … da lixeira"); aviso: "**X** voltou para <pasta>." Lixeira vazia: "A lixeira está vazia."

**Regras:**

- As pastas fixas `entrada` e `ideias` não podem ser excluídas (as notas de dentro delas podem).
- Um `CLAUDE.md` não pode ser excluído: o item "Excluir" não aparece para ele.
- Notas de Registros e de Artefatos não têm este menu.
- Os favoritos não voltam com a restauração.
- *No protótipo* a lixeira vive só enquanto a página estiver aberta.

### 4.13 Favoritos

**Tipo A.** Com a nota aberta, clique na **bandeira** da barra de caminho ("Pôr nos favoritos" / "Tirar dos favoritos"). Aviso: "Nos favoritos" ou "Saiu dos favoritos". A bandeira fica colorida quando a nota é favorita. As favoritas aparecem no painel **Favoritos** da barra de atividades, com a pasta ao lado do nome. *No protótipo* os favoritos valem enquanto a página estiver aberta (já vêm alguns de exemplo).

### 4.14 Ler uma nota: modo leitura

A nota abre em leitura. De cima para baixo: o **título** (a primeira linha `# …` do arquivo ou, sem ela, o nome da nota), a faixa "dono" (só em notas de app, 4.18), as **propriedades** (4.15) e o **corpo**.

**O que o corpo entende (markdown com as marcações do Obsidian):**

| Você escreve | O que aparece |
|---|---|
| `# `, `## `, `### ` | Títulos de nível 1 a 3. Os de nível 2 e 3 entram no Sumário. |
| `**texto**`, `*texto*`, `` `código` `` | Negrito, itálico e código em linha. |
| `- item`, `1. item` | Listas com marcador e numeradas. |
| `- [ ] tarefa`, `- [x] feita` | **Caixa de marcar**. |
| `> citação` | Citação. |
| `> [!note] Título` (também `tip`, `warning`, `info`, `important`) | Caixa de destaque (callout), com ícone e título. |
| `\| a \| b \|` | Tabela. |
| `[[pasta/nota.md]]`, `[[pasta/nota.md\|apelido]]` | **Ligação** para outra nota. |
| `![[pasta/nota.md]]` sozinho numa linha | **Incorporação**: a outra nota (ou um artefato) aparece dentro desta. |
| `#tag` | **Tag** clicável. |
| `execução #1234` | Link para a execução na Atividade. |

**Ligações `[[…]]` (tipo A):**

- **Clique** abre a nota na aba atual; **Ctrl+clique** ou botão do meio, em aba nova.
- **Passar o mouse** (cerca de 0,4 s) mostra uma **prévia**: título, caminho e as 16 primeiras linhas. Só para notas `.md` que existem; não aparece em telas de até 760 px.
- Uma ligação para uma nota que **ainda não existe** fica cinza, com sublinhado tracejado e a dica "Esta nota ainda não existe: clique para criar". O clique leva à tela **"<nome> ainda não existe"**, com dois botões: **Criar esta nota** (cria o arquivo com `# <nome>` e abre em edição) e **Voltar ao cofre**.
- As ligações também contam quando estão em propriedades do tipo link.

**Incorporar `![[…]]` (tipo A):** a linha precisa conter só a incorporação.

- De uma **nota**: aparece uma caixa com o nome da nota (link) e o conteúdo dela, sem o título. Vale um nível: uma incorporação dentro de uma nota incorporada vira só uma ligação.
- De um **artefato** (`![[artefatos/<Título>.md]]`): aparece o artefato **rodando**, com o nome, o selo vivo/retrato e o link para a página dele.

**Tags (tipo A):** clicar numa `#tag` do texto, numa tag das propriedades ou na seção Tags abre o painel **Buscar** com `tag:<nome>`.

**Caixas de marcar (tipo A):** marcar ou desmarcar muda a linha do arquivo de verdade (`- [ ]` ⇄ `- [x]`) e entra no histórico como seu ("marquei '…'"). Em notas de app e na nota do dia as caixas ficam desabilitadas.

**CSV:** um arquivo `.csv` abre como tabela, com as linhas numeradas e o aviso "Tabela de dados. Uma skill acrescenta linhas; os apps e o Claude leem daqui." Não tem propriedades nem modo de edição.

### 4.15 Editar uma nota: modo edição e propriedades

**Modo edição (tipo A).** Para notas `.md` comuns.

1. Clique no **lápis** do seletor Leitura ⇄ Edição, ou aperte **Ctrl+E** (⌘+E).
2. Aparece o arquivo inteiro num campo de texto: no topo, entre duas linhas `---`, as **propriedades** (o frontmatter); embaixo, o markdown. Uma dica acima do campo explica isso.
3. Edite. **Tab** insere dois espaços.
4. **Salvar** (botão), **Ctrl+S** ou **Ctrl+E** de novo gravam. **Cancelar** volta à leitura sem gravar.

Ao salvar, se algo mudou: entra no histórico como seu ("editei <nota>", com até 14 linhas de diff) e aparece o aviso "Nota salva. Ficou no histórico como sua." (com link para o histórico da nota).

**Como o frontmatter é lido ao salvar** (uma linha `nome: valor` por propriedade):

| Valor escrito | Tipo que vira |
|---|---|
| `[a, b, c]` | Lista |
| `"[[pasta/nota.md]]"` | Link para nota |
| `true` ou `false` | Caixa de marcar |
| um número (`12`, `3,5`, `-4.2`) | Número (a não ser que a propriedade já fosse Texto) |
| `AAAA-MM-DD` | Data |
| qualquer outra coisa | Texto |

Atenção: se você apagar o bloco `---` inteiro, a nota fica **sem propriedades**. Se o bloco ficar malformado (começa com `---` mas não fecha), as propriedades antigas são mantidas.

**Propriedades no modo leitura (tipo A; quem preenche de início é o Claude, tipo C).** A seção **Propriedades** fica entre o título e o corpo.

- **Recolher**: clique no título "Propriedades" (o número ao lado é quantas há). Vale enquanto a página estiver aberta, para todas as notas.
- Cada linha tem o **ícone do tipo** (a dica diz o tipo), o **nome** e o **valor**.

| Tipo | Como aparece | Como editar |
|---|---|---|
| **Texto** | campo de texto | Digite e saia do campo ou aperte Enter. |
| **Lista** | pílulas (as de `tags` com `#`, clicáveis) e um campo `+` | Digite no `+` e aperte Enter para acrescentar (um `#` na frente é ignorado; item repetido não entra). O `×` da pílula tira. |
| **Número** | campo numérico | Digite e saia do campo ou aperte Enter. |
| **Caixa de marcar** | caixa | Clique. |
| **Data** | seletor de data | Escolha a data. |
| **Link para nota** | o nome da nota, clicável (cinza tracejado se não existe) | O **lápis** ("Trocar a nota") troca por um campo com a lista de notas do cofre. Vazio, o campo já aparece (`pasta/nota.md`). |
| **Link para um lugar do app** (`app`, `skill`, `entrega`, `execucao`) | link com ícone | Não se edita aqui. |

Duas propriedades têm tratamento próprio:

- **`estagio`**: um botão com o estágio atual e a explicação. Clicar abre o menu **Estágio da nota**: **Rabisco** (anotado na hora, ainda cru), **Leitura** (o que tirei de um livro, artigo ou vídeo), **Permanente** (a ideia lapidada, com as minhas palavras).
- **`dominio`**: a pílula do domínio ("a área da vida"). Clicar na pílula filtra o cofre por aquele domínio; o **lápis** abre o menu **Domínio da nota**, com os domínios do LifeOS.

Outras ações:

- **Remover**: o `×` no fim da linha (aparece ao passar o mouse). Histórico: "tirei a propriedade <nome>".
- **Adicionar propriedade**: abre uma linha com **nome**, **tipo** (Texto, Lista, Número, Caixa de marcar, Data, Link para nota) e os botões **Adicionar** e **Cancelar**. O nome vira minúsculas, com `_` no lugar dos espaços. Se já existir: "Já existe a propriedade **x**." A propriedade nova entra antes de `app`, `skill`, `criada` e `atualizada`; uma data nasce com o dia de hoje, uma caixa nasce desmarcada, uma lista nasce vazia.

**Cada mudança de propriedade entra no histórico como sua** ("<nome>: antes → depois") e atualiza a propriedade `atualizada`.

### 4.16 Uma pasta: as notas como tabela

Abrir uma pasta mostra as notas dela como tabela, com as propriedades em colunas. É o que um app mostra de outro jeito.

**Cabeçalho:** o ícone e o nome da pasta, a descrição e "N arquivos · N subpastas". Se a pasta é o dado de uma tela, um aviso diz "A aba [O app] **<nome>** é uma tela sobre estas notas: cada linha abaixo é uma nota, cada coluna é uma propriedade dela." (o nome é link para a tela).

**A tabela (tipo A):**

- Primeiro vêm as **subpastas** (uma linha cada, com o número de notas; clique abre).
- Depois, uma linha por nota (o `CLAUDE.md` da pasta não entra na tabela). A primeira coluna, **Nota**, é o link para abrir (com prévia ao passar o mouse).
- **Colunas de início**: até cinco propriedades, as mais comuns na pasta. Ficam escondidas de início `app`, `skill`, `criada`, `aliases`, `tipo`, `dominio` e `tags`; `atualizada` aparece se houver até quatro outras colunas.
- **Ordenar**: clique no título da coluna; outro clique inverte. Uma seta mostra a direção. De início a tabela vem pela coluna `data` (mais nova primeiro), senão por `semana`, senão pelo nome.
- **Filtrar**: digite no campo **Filtrar**; ficam as notas que têm o texto no nome ou em qualquer propriedade. Sem resultado: "Nenhuma nota com esse filtro."
- **Propriedades** (botão com o número de colunas à mostra): abre o menu "Propriedades na tabela", com todas as propriedades das notas da pasta; clique para mostrar ou esconder cada uma.
- **Virar gráfico (tipo B)**: aparece quando alguma propriedade é numérica. Abre o menu "Qual coluna vira gráfico?", com as colunas de número (marcadas "escondida na tabela" quando não estão à mostra). Escolher uma pede ao Claude um **artefato** do tipo gráfico, chamado "<Coluna> em <pasta>", feito das notas da pasta. Aviso: "O Claude está fazendo o gráfico. Aviso quando estiver pronto." Você é levado para a entrega.
- Como cada tipo aparece na célula: estágio e domínio como pílulas (clicar na de domínio filtra o cofre), caixa como ✓ ou —, número no formato brasileiro, data como "3 dez 2026", lista como pílulas, link como link.

A ordem, o filtro e as colunas de cada pasta valem enquanto a página estiver aberta.

**Embaixo da tabela: `CLAUDE.md`, as regras da pasta (tipos A e B).** Se a pasta tem um `CLAUDE.md`, ele aparece numa caixa, com "as regras desta pasta: o Claude lê antes de trabalhar aqui". O nome é link para abrir o arquivo e editar.

**Barra de caminho da pasta:** **Abrir o app <nome>** (quando é de uma tela) e **Nova nota aqui**.

**Coluna da direita de uma pasta:** cabeçalho "Pasta"; **Sobre a pasta** (a descrição, "O app X mostra estas notas." e a barra "Quem escreveu (7 dias)") e **Últimas alterações** (só as da pasta).

### 4.17 O painel da direita de uma nota

Com uma nota `.md` aberta, a coluna da direita traz o nome da nota e estas seções, nesta ordem. Cada uma **recolhe e abre** com um clique no título (vale enquanto a página estiver aberta); o número ao lado do título é a contagem.

| Seção | O que mostra e o que dá para fazer | Tipo |
|---|---|---|
| **Calendário** | Só na nota do dia (4.25). | A |
| **Grafo local** | Um grafo 3D pequeno: esta nota no centro e as vizinhas em volta, cada uma com o nome. Arraste para girar; clique numa vizinha para abrir. Embaixo, **ver no grafo do cofre** abre o grafo inteiro com esta nota em foco. | A |
| **Backlinks** (ligações que chegam) | As notas que apontam para esta, com até três linhas onde a ligação aparece (o nome desta nota vem marcado). Clique abre; passar o mouse mostra a prévia. Vazio: "Nenhuma nota aponta para esta ainda." | A, C |
| **Menções não ligadas** | Só aparece quando há alguma; começa **recolhida**. Lista as notas que citam um apelido desta nota (a propriedade `aliases`, com mais de 2 letras) sem `[[ ]]`, com a linha da citação. **Ligar** transforma a citação em `[[esta nota|apelido]]` **na outra nota**; entra no histórico ("liguei 'x' a <nota>") e avisa "Ligado: **A** agora aponta para **B**." | A |
| **Relacionadas sem ligação** | Só aparece quando há alguma. Até três notas que dividem tags com esta e ainda não estão ligadas (nem de ida, nem de volta), com as tags em comum. **Ligar** escreve em **nesta nota** uma linha `**Ver também:** [[outra]]`. | A |
| **Links de saída** (ligações que saem) | Para onde esta nota aponta (texto e propriedades do tipo link). As que não existem vêm com `+` e "não existe". Vazio: "Esta nota não aponta para nenhuma outra." | A |
| **Tags** | As tags da nota (propriedade `tags` e `#tags` do texto). Clique busca por ela. Vazio: "Sem tags." | A |
| **Sumário** | Os títulos de nível 2 e 3. Clique rola até a seção. Vazio: "A nota não tem seções." | A |
| **Histórico desta nota** | As cinco últimas alterações: a mensagem, quem fez ("Claude · <skill>" ou "você") e há quanto tempo. Clique abre o diff (verde = entrou, vermelho = saiu) e, se foi uma execução, o link "ver a entrega que escreveu isto". Embaixo, **ver todo o histórico**. Sem alterações registradas: "Escrita pelo Claude [por você]: <mensagem>, há X." | A, C |

Para um CSV, a coluna mostra o cabeçalho "Tabela" e as seções "Sobre o cofre", "Pastas mais ativas" e "Últimas alterações".

### 4.18 Notas que pertencem a um app

As notas das pastas de **Registros** são o dado de uma tela. Na Memória elas abrem **só para leitura**: você muda pela tela dona, ou pede ao Claude.

| Pasta | Tela dona | Botão |
|---|---|---|
| `agenda/`, `hoje/`, `habitos/` | Agenda | **Abrir na Agenda** |
| `email/` | E-mail | **Abrir no E-mail** |
| `diario/` | Diário | **Abrir no Diário** (no dia daquela nota) |
| `financas/` | Finanças | **Abrir em Finanças** |
| `treino/` | Treino | **Abrir no Treino** |
| `entregas/` | Entregas | **Abrir em Entregas** (na entrega daquela nota) |

O `CLAUDE.md` dessas pastas **não** é de app: abre como nota comum, editável.

**O que muda numa nota de app:**

- **A faixa "dono"**, abaixo do título: "Esta nota é da **Agenda** [do Diário, de Finanças…]: você muda por lá. O Claude também pode mudar, se você pedir no chat ou em **Pedir ao Claude**.", com o botão **Abrir na …**. (A nota do dia não mostra a faixa: mostra a navegação do dia, 4.25.)
- Na barra de caminho, o seletor Leitura ⇄ Edição dá lugar ao botão destacado **Abrir na …**.
- **Propriedades travadas**: os campos aparecem como texto; somem o `×`, o lápis, o campo de acrescentar em listas e "Adicionar propriedade". As datas aparecem por extenso ("29 nov 2026").
- **Caixas de marcar do corpo** ficam desabilitadas.
- **Ctrl+E** não abre a edição: avisa "Esta nota é de <tela>: mude por lá, peça ao Claude ou use ⋯ → Editar o arquivo mesmo assim."
- Continua valendo: ler, buscar, favoritar, ver backlinks, grafo e histórico.

**Pedir ao Claude (tipo B):** o mesmo menu das notas comuns (5.6). A dica do botão diz "O Claude pode mudar esta nota por você".

**A saída: `⋯` → "Editar o arquivo mesmo assim" (tipo A), com validação:**

1. Clique em `⋯` → **Editar o arquivo mesmo assim** (só aparece em notas de app `.md`).
2. A nota abre em edição, com o aviso (7 s): "Cuidado: esta nota é da Agenda [de <tela>]. Mantenha as propriedades e o formato; ao salvar, eu confiro."
3. Edite e **salve**.
4. **A validação**: o LifeOS compara as propriedades de antes e de depois. Se alguma **sumiu** ou **mudou de tipo**, aparece o aviso (8 s): "Atenção: **x** sumiu [e **y** mudou de tipo]. <Tela> pode não mostrar esta nota direito." A nota é salva de qualquer forma: é um aviso, não um bloqueio.

### 4.19 Caixa de entrada (`#/memoria/entrada`)

O lugar único para jogar qualquer coisa sem pensar onde vai. O Claude sugere o destino; quem decide é você.

**Capturar (tipo A).**

1. Escreva no campo "Escreva qualquer coisa: uma frase, um link, um lembrete…".
2. Aperte **Enter** ou clique em **Capturar**.

Aviso: "Capturado. O Claude já sugeriu um destino." A captura aparece no topo de "Esperando destino" e o foco volta ao campo. Também dá para capturar de qualquer tela com a tecla **`c`** (Ctrl+Enter guarda). A dica abaixo do campo lembra as outras portas de entrada: o celular, o navegador e esse atalho de captura.

**Formatos.** Cada captura mostra um ícone e o nome do formato: **texto**, **link**, **áudio** ou **foto**. Um texto que começa com `http://` ou `https://` entra como **link**. *No protótipo isto é simulado:* pelo front só se capturam texto e link; áudio (transcrito) e foto (descrita), e as origens "celular" e "navegador", aparecem só nas capturas de exemplo. No produto, o Claude transcreve o áudio e descreve a foto.

**O que é gravado.** Cada captura vira uma nota em `entrada/`, com o nome tirado das seis primeiras palavras, e as propriedades `tipo: captura`, `tags: [captura]`, `estagio: rabisco`, `formato`, `origem` e `triada: false`. A captura **continua guardada em `entrada/` mesmo depois de triada**.

**A lista.** Um seletor alterna entre **Esperando destino** e **Triadas**, cada um com o número de itens. Cada captura mostra: o texto (link para a nota dela, com prévia), o formato, "pelo <origem>", há quanto tempo e, embaixo, a **sugestão do Claude**: o destino, a nota alvo (quando há) e o porquê.

**A sugestão (tipo C no produto).** *No protótipo isto é simulado* com regras simples: tem um valor em reais → registro de gasto; é um link → rabisco em ideias; começa com um verbo de ação (ligar, comprar, pagar, marcar…) → tarefa; cita o apelido de uma nota → juntar àquela nota; senão → rabisco em ideias. No produto é o Claude que decide.

**Triar uma a uma (tipo A: vale na hora, sem passar pelo Claude).**

| Botão | O que faz |
|---|---|
| **Aceitar** | Aplica a sugestão. |
| **Mudar destino** | Abre o menu "Para onde vai" (5.8). |
| lixeira, **Descartar** | Descarta direto. |

O que cada destino faz:

| Destino | Resultado | Aviso |
|---|---|---|
| **Virar tarefa** | Cria uma tarefa na Agenda (para "depois"). | "Virou tarefa na Agenda: **texto**" |
| **Virar registro** | Acrescenta uma linha no registro alvo: numa nota, sob o título "Da caixa de entrada" (`- dia/mês · texto`); num CSV, uma linha `data,texto`. | "Registrado em <nota>" |
| **Virar rabisco em ideias** | Cria uma nota em `ideias/`, com `estagio: rabisco` e `nasceu_de` apontando para a captura. | "Virou rabisco em ideias, para lapidar" |
| **Juntar a uma nota** | Acrescenta o texto no fim da nota escolhida ("*(anotado em dia/mês)*"). | "Juntada à nota <nota>" |
| **Descartar** | Nada é escrito fora da caixa. | "Descartada. Continua no histórico, se você precisar." |

Depois de triada, a captura ganha `triada: true` e `destino: <o que virou>`, sai de "Esperando destino" e aparece em **Triadas**, com um ✓ e o destino. Em Triadas não há botões.

**"Triar tudo com as sugestões" (tipo B).** Aparece em "Esperando destino" quando há capturas. Um clique pede ao Claude que aplique a sugestão dele em todas. Aviso: "O Claude está triando a caixa. Aviso quando estiver pronto." Você é levado para a entrega. Por trás: a skill `/triar-entrada` (modelo Haiku), em três etapas: ler a caixa de entrada, decidir o destino de cada uma, guardar no lugar certo. A entrega "Sua caixa de entrada foi triada: N itens" traz a tabela captura → destino.

**Estados vazios:** "Caixa vazia · Tudo o que você capturou já tem destino." e "Nada triado ainda · O que você aceitar ou descartar aparece aqui."

**Coluna da direita:** **Para onde o Claude sugere** (quantas capturas pendentes têm cada destino: tarefa, registro, rabisco, juntar, descartar) e **Como funciona**.

### 4.20 Triagem (`#/memoria/triagem`)

As propostas do Claude para as suas notas. **Nenhuma nota muda sem você aceitar**, e as notas de Registros ficam de fora: a triagem cuida de todas as pastas de Notas.

**De onde vêm as propostas (tipo C).** De uma rotina que roda a skill `/triagem` **todo domingo às 18:00** (modelo Sonnet). Etapas: ler as regras do cofre; reler os rabiscos; procurar ligações; achar duplicatas e soltas; **escolher o que rever e o que continuar**; escrever as propostas. É dessa quinta etapa que saem o **"Continuar de onde parou"** e o **"Para rever hoje"** do fundo do cofre (4.7).

**Rodar de novo (tipo B).** O botão **Rodar a triagem agora**, no cabeçalho, roda a mesma skill na hora. Aviso: "O Claude está relendo o cofre. As propostas novas aparecem aqui." Enquanto roda, o botão fica travado, com "Relendo o cofre…". Ao terminar, chega em Entregas o relatório "Triagem da semana: N ligações e N notas novas sugeridas" e as propostas novas entram na tela. *No protótipo isto é simulado:* a primeira rodada acrescenta duas ligações de reserva.

**O resumo.** Quatro botões com a contagem de cada grupo (**Ligações**, **Notas novas**, **Duplicatas**, **Soltas**); clicar rola até o grupo. À direita: "N propostas esperam você · N resolvidas" ou "triagem em dia".

**Os quatro tipos de proposta** (aceitar e dispensar são **tipo A**: valem na hora):

| Grupo | O que o Claude propõe | Aceitar | Dispensar |
|---|---|---|---|
| **Ligações sugeridas** ("ligar") | Duas notas que falam da mesma coisa e não se citam, com o motivo. | **Aceitar**: escreve na primeira nota uma linha `**Ver também:** [[segunda]]` (ou acrescenta à linha que já existe). A ligação é sempre escrita na nota de Notas; um registro só é apontado. | **Dispensar** |
| **Notas permanentes propostas** ("nota nova") | Uma nota escrita pelo Claude a partir dos seus rabiscos: título (uma afirmação), texto, de onde saiu e com o que liga. | **Criar a nota**: cria em `ideias/`, com `estagio: permanente`, `nasceu_de` e as linhas "O que sustenta" e "Liga com". A captura de origem, se ainda estava na caixa de entrada, sai de lá como "virou nota permanente". **Ajustar**: abre a janela para mudar o título e o texto antes de criar (5.9). | **Descartar** |
| **Duplicatas para juntar** ("duplicada") | Duas notas que dizem o mesmo, lado a lado: a da esquerda **fica**; a da direita **entra na outra e sai**. | **Juntar**: o texto da segunda entra na primeira ("**Também anotei:** …"), as ligações que apontavam para a segunda passam a apontar para a primeira, e a segunda sai do cofre (não vai para a lixeira). | **Manter as duas** |
| **Notas soltas** ("solta") | Notas de Notas sem nenhuma ligação, nem de ida nem de volta, com a nota que mais parece ter a ver. No máximo cinco por vez. | **Ligar**: liga à nota sugerida (quando há sugestão). **Ligar a outra…**: abre a janela para escolher a nota pelo nome. | **Deixar solta** |

Avisos: "Ligação escrita em <nota>.", "Nota permanente criada: <título>", "Juntadas em <nota>. A outra nota saiu do cofre.", "Ligada: **A** agora aponta para **B**.", "Dispensada. Nada mudou nas notas."

Tudo o que você aceita entra no histórico. Um grupo sem propostas mostra "Nada esperando aqui."

**Coluna da direita:** **Como funciona** (com os links para a rotina "domingo, 18:00", a skill `/triagem` e as "regras do Zettelkasten", que são o `ideias/CLAUDE.md`) e **Já resolvidas** (as propostas de ligar, nota nova e duplicada que você aceitou ou dispensou, com "aceita" ou "dispensada").

### 4.21 Perguntar à memória (`#/memoria/perguntar`)

**Tipo B.** Você pergunta; a resposta é montada das suas notas, com cada afirmação apontando para a nota de onde saiu. Nada é inventado e nada é alterado.

1. Escreva a pergunta no campo "O que eu já concluí sobre…" e aperte **Enter** (ou **Perguntar**). Ou clique numa das **perguntas de exemplo** abaixo do campo.
2. **Carregando**: aparece a caixa "Lendo N notas…" (ou "Na fila: o Claude está terminando outra coisa"), com uma barra de progresso e as etapas: entender a pergunta, procurar nas notas, ler as notas que servem, montar a resposta com as citações. Por trás: a skill `/perguntar-memoria` (modelo Sonnet).
3. **A resposta** aparece sozinha, com a pergunta como título e as seções "Resposta curta", "O que as suas notas dizem" e, quando falta algo, "O que ainda não está escrito". Cada afirmação termina com a ligação para a nota (prévia ao passar o mouse; clique abre).
4. À direita da resposta, **Notas usadas**: a lista das fontes, com a pasta de cada uma. Sem fontes: "Nenhuma nota falou disso."

Embaixo da resposta:

- **Salvar como nota (tipo A)**: guarda a resposta em `ideias/`, com o nome da pergunta, `estagio: rabisco`, `tipo: resposta` e `notas_usadas`. Aviso: "Guardada em ideias como rabisco, com as ligações." A nota abre. Depois disso o botão vira **Abrir a nota salva**.
- **Ver como entrega**: abre a mesma resposta em Entregas (aparece quando a pergunta foi feita agora).
- À direita: "Montada de N notas suas · há X".

**Quando as notas não falam do assunto:** a resposta diz "As suas notas ainda não falam disso." e sugere capturar o que você sabe ou pedir ao Claude para pesquisar fora.

*No protótipo isto é simulado:* há respostas prontas para os exemplos; para outra pergunta, o front procura as palavras nas notas e lista até cinco notas que falam do assunto, dizendo que "não há uma conclusão pronta".

**Antes da primeira pergunta:** "Escolha uma pergunta acima ou escreva a sua. O Claude lê as N notas do cofre e responde só com o que está nelas." (A tela abre na última pergunta feita.)

**Coluna da direita:** **Perguntas anteriores** (clique volta à pergunta e à resposta; "virou nota" marca as salvas) e **Como funciona**.

### 4.22 Artefatos

**O que são.** Objetos prontos feitos das notas: uma página, um gráfico, uma calculadora, uma linha do tempo, um 3D. Ficam **entre a nota e o app**: a nota é o dado; o artefato é uma tela pronta, de uso pontual; o app é a tela de todo dia. Um artefato nunca é a fonte de nada: o dado continua na nota. São os **únicos que podem sair do LifeOS**, e só com o seu ok.

#### A Galeria (`#/memoria/artefatos`)

- **Cabeçalho**: a explicação e o botão **Novo artefato** (5.10).
- **Filtros por estado**: **Tudo**, **Fixados**, **Vivos**, **Retratos**, **Compartilhados** (os que têm link ativo ou esperam o seu ok). Cada um com o número de artefatos.
- **Filtros pela forma** (à direita): a grade (todas) e um botão por tipo existente. Clicar de novo no tipo tira o filtro.
- **A grade**: um cartão por artefato, com a **miniatura rodando de verdade**, o ícone do tipo, o título, os selos e a data da última versão. Ordem: fixados primeiro, depois os de versão mais recente.
- **Clique no cartão**: abre a página do artefato (Ctrl+clique: aba nova).
- **Fixar**: o **alfinete** no canto do cartão (aparece ao passar o mouse; sempre visível quando fixado ou em telas de toque). Aviso: "Fixado no topo da galeria." ou "Saiu dos fixados."
- **Vazio**: "Nenhum artefato aqui", com "Nada seu saiu do LifeOS." (no filtro Compartilhados) ou "Mude o filtro ou faça um novo."
- **Como nasce um artefato**: um bloco, no fim, com os quatro caminhos (ver abaixo): "Pelo chat flutuante" (no `+` do chat, escolha "Artefato"), "De uma nota", "De uma tabela" e "De uma skill".
- **Coluna da direita**: **Por forma** (contagem por tipo; clique filtra a galeria), **Fora do LifeOS** (os que têm link ativo e com quem), **A regra** e **Quando vira app**.

#### Tipos

| Tipo | Na janela "Novo artefato" |
|---|---|
| **Página** | sim |
| **Gráfico** | sim |
| **Calculadora** | sim |
| **Linha do tempo** | sim |
| **3D** | sim |
| **Imagem** | não (o tipo existe, mas não é oferecido na janela) |

#### Vivo × retrato

| Modo | O que significa | Selo |
|---|---|---|
| **Vivo** | Lê as notas toda vez que abre: quando uma nota de origem muda, o artefato muda junto. Todo artefato nasce vivo. | ponto + "Vivo" |
| **Retrato** | Congelado numa data: as notas podem mudar, ele não. | pausa + "Retrato de <data>" |

O botão **Congelar** (num vivo) ou **Atualizar** (num retrato), na barra de caminho, troca o modo **na hora (tipo A)**:

- **Congelar**: aviso "Congelado como retrato de <data>. Não muda mais quando as notas mudarem."
- **Atualizar**: o retrato volta a ser vivo e ganha uma **versão nova**, sua, "voltou a ser vivo, com as notas de hoje". Aviso: "Atualizado com as notas de hoje: virou a vN, viva."

As duas trocas entram no histórico da nota companheira como suas.

#### A página de um artefato

De cima para baixo:

1. **Cabeçalho**: o tipo, os selos (modo, `vN`, "com <quem>" se compartilhado, "esperando o seu ok" com link para Aprovações, "fazendo a vN" durante um ajuste), o domínio (clicável: filtra o cofre), o título e a descrição.
2. **O palco**: o artefato rodando, numa caixa isolada do navegador (`iframe` com `sandbox`): ele não lê nem muda nada fora dele, e acompanha o tema claro ou escuro. Dá para usar ali mesmo: passar o mouse nos gráficos, trocar "Gráfico" por "Tabela", mexer numa calculadora, girar um 3D. Na barra do palco: o **seletor de versões**, a nota e a data da versão à mostra, e o botão **Tela cheia** (Esc ou o mesmo botão volta).
3. **Propriedades** da nota companheira.
4. **A nota companheira** (o corpo).

Se o artefato não puder ser montado, o palco mostra "Não deu para montar este artefato."

#### Versões

- Cada **ajuste** e cada **Atualizar** cria uma versão nova; as anteriores **continuam guardadas**.
- No palco, o seletor mostra as **cinco últimas** (`v1 … vN`); a dica de cada uma traz a nota da versão. Clicar mostra aquela versão no palco.
- Numa versão antiga aparece a faixa "Esta é uma versão antiga. **Voltar para a atual**".
- Na coluna da direita, a seção **Versões** lista **todas**, com quem fez (você ou o Claude), a data e "atual".

#### Pedir ajuste (tipo B)

1. **Pedir ajuste** na barra de caminho.
2. Na janela, diga o que mudar ("mostrar outubro também, letras maiores, tirar a tabela…"). A janela avisa: "Vira a vN+1. A vN continua guardada e você pode voltar a ela quando quiser."
3. **Pedir ao Claude**.

Aviso: "O Claude está fazendo a vN. Aviso quando estiver pronta." Enquanto ele trabalha, o botão fica travado e aparece o selo "fazendo a vN". Por trás: a skill `/ajustar-artefato` (modelo Sonnet): ler a versão atual, aplicar o ajuste, conferir nos dois temas. Ao terminar, a versão nova entra na lista, assinada pelo Claude, e a entrega "Ajustado: <título> (vN)" chega em Entregas. *No protótipo isto é simulado:* a versão nova é registrada, mas o desenho do artefato não muda.

#### Publicar por link (tipo B) e por que passa por aprovação

1. **Publicar** na barra de caminho.
2. Na janela: **Para quem** (texto livre; vazio vira "quem tiver o link") e **Por quanto tempo** (7 dias, 30 dias ou sem prazo; padrão 30 dias). A janela lista os três passos.
3. **Preparar para publicar**. Aviso: "O Claude está revisando a privacidade. A prévia chega em Aprovações." Você é levado para a entrega.
4. O Claude roda a skill `/publicar-artefato`: ler o artefato; **revisão de privacidade** (tira caminhos de notas, preços e nomes de terceiros que não são o assunto); **gerar o retrato** (o link não lê mais as suas notas); **aguardar você**.
5. A publicação para em **Aprovações**, com a prévia exata do que quem tiver o link vai ver. Enquanto isso, na página do artefato, o botão vira **Esperando o seu ok** (link para a aprovação) e aparece o selo "esperando o seu ok".
6. **Aprovada**: o link `lifeos.link/a/…` passa a existir; o botão vira **Compartilhado**; o histórico registra "publicado por link para <quem> (aprovado por você)". **Recusada**: "publicação recusada por você: nada saiu".

**Por que isso passa por aprovação.** No LifeOS, o que você clica na tela vale na hora, e Aprovações é para o que precisa de revisão humana antes de agir. Publicar é a exceção entre as ações desta área: é a única que **age fora do LifeOS**. O clique em "Publicar" não publica: ele pede ao Claude a revisão de privacidade e o retrato; o que sai é o resultado desse trabalho, e é esse resultado que você confere antes de liberar. A regra é fixa no produto: "Compartilhar um artefato: sempre requer aprovação". Ver, ajustar, congelar e exportar são livres.

**Depois de publicado:**

- O que saiu é sempre um **retrato** da versão daquele momento, só de leitura, sem os caminhos das notas.
- O botão **Compartilhado** abre o menu: **Copiar o link**, **Ver como sai**, **Revogar o link**.
- A seção **Compartilhamento**, na coluna da direita, mostra o link (com o botão de copiar), **com** quem, **desde** quando, **saiu como** (retrato da vN), **visitas**, **validade**, os botões **Ver como sai** e **Revogar o link**, e o histórico das publicações.
- **Revogar o link (tipo A)**: vale na hora. Aviso: "Link revogado. Quem tinha o link não vê mais nada."
- **Ver como sai / Ver como sairia**: abre uma janela com a versão pública, mesmo antes de publicar.

#### Exportar (tipo A)

O botão de exportar abre o menu **Exportar**:

- **Baixar o retrato revisado**: um `.html` sem as fontes (`<id>-vN.html`).
- **Baixar como está**: com os caminhos das notas, para você (`<id>-vN-completo.html`).

O arquivo é seu e abre em qualquer navegador.

#### Mais (`⋯`)

| Item | O que faz | Tipo |
|---|---|---|
| **Incorporar numa nota** | Abre a janela "Incorporar em qual nota?". Escolhida a nota, o LifeOS escreve `![[artefatos/<Título>.md]]` no fim dela: o artefato passa a aparecer rodando dentro da nota. Se já estava lá: "Essa nota já mostra este artefato." | A |
| **Promover a app** ("virar app") | Abre o chat com `/spec-plan` e o artefato como ponto de partida: a entrevista do app novo começa do que o artefato já mostra (docs/08-apps.md). | B |
| **Fixar na galeria** / **Tirar dos fixados** | O mesmo alfinete da galeria. | A |
| **Editar a nota companheira** (Ctrl+E) | Abre a nota companheira em edição. | A |
| **Histórico** | O histórico filtrado pela nota companheira. | A |
| **A galeria** | Volta para `#/memoria/artefatos`. | A |

#### A nota companheira

Cada artefato tem uma nota em `artefatos/<Título>.md`. É uma nota comum (aparece na busca, no grafo e no histórico), mas abre como a página do artefato.

- **Propriedades**: `tipo: artefato`, `tags`, `formato`, `modo`, `versao`, `feito_por` (link para a skill ou a rotina, ou "pedido seu"), `fontes` (quantas), `compartilhado`, `dominio`, `criada`, `atualizada`. O LifeOS mantém `modo`, `versao`, `compartilhado` e `atualizada` em dia; você pode editar e acrescentar as suas.
- **Corpo, escrito sozinho** (tipo C): **Feito de** (as notas de origem, como ligações), **Versões**, **Compartilhado** (o link, ou "Esperando o seu ok…", ou "Não sai do LifeOS…") e **Anotações**.
- **Anotações** é o seu espaço. Para escrever: `⋯` → Editar a nota companheira (ou Ctrl+E), escreva sob `## Anotações` e salve. O que você escrever ali, e a primeira linha de descrição, passam a valer para o artefato; o resto do corpo continua sendo escrito sozinho.

#### Coluna da direita de um artefato

**Feito de** (as notas de origem, clicáveis, e a regra do modo), **Versões**, **Compartilhamento** e **Aparece em** (as notas que incorporam o artefato; vazio: "Nenhuma nota incorpora este artefato. Em Mais → Incorporar numa nota.").

#### Como nasce um artefato (tipo B)

1. **Pela janela "Novo artefato"** (5.10): o botão da galeria (Memória → Artefatos) ou o `+` do chat → Artefato.
2. **De uma nota**: Pedir ao Claude → **Transformar em artefato** (a janela abre com a nota como fonte e a forma "Página").
3. **De uma tabela**: numa pasta, **Virar gráfico** (4.16).
4. **De uma skill** (tipo C): skills que rodam sempre mantêm os artefatos delas vivos, com uma versão nova a cada rodada.

Em todos, por trás, roda a skill `/artefato` (modelo Sonnet): ler as notas, escolher a forma, montar o artefato (um arquivo HTML, sem nada de fora), conferir nos dois temas, guardar em `artefatos/`. A entrega "Pronto: <título>" chega em Entregas, com o artefato dentro. *No protótipo isto é simulado:* um artefato novo mostra a nota de origem como página (ou o texto do pedido seguido das notas escolhidas), e o de tabela mostra barras com maior, soma e média.

#### Virar widget no Início

Um artefato pode ficar no Início como widget. Isso se faz **no Início**, não na Memória: Início → o ícone de grade **Arrumar os widgets**, no topo → seção **Artefatos** ("um artefato vivo também pode ficar aqui") → marque o artefato. O widget mostra o artefato rodando e o título leva para a página dele. O arranjo do Início fica em `localStorage` (`lifeos-inicio-v2`). Ver a documentação do Início.

#### Na ponte (o LifeOS real)

- **A galeria** é `artefatos/<slug>/artefato.md` + `vN.html` do cofre: `GET /api/artefatos` (a fatia `artefatos` do
  `/api/estado`, `{ origem, itens }`) e `GET /api/artefatos/:slug` (com o corpo da nota companheira e `urls`). Cada
  arquivo que muda em `artefatos/<slug>/` (pela ponte, pelo Claude ou fora do app) vira um `muda` com
  `recurso: "artefatos"`, `id: <slug>`.
- **A origem isolada**: um segundo servidor da ponte em `http://127.0.0.1:<LIFEOS_PORTA_ARTEFATOS>` (padrão 7731),
  só leitura, sem cookie, sem token, sem nenhuma rota da API, `Host` exato. O palco, as miniaturas, o widget e a nota
  que incorpora usam `<iframe sandbox="allow-scripts" src="http://127.0.0.1:7731/v/<slug>/<n>?tema=escuro">`, sem
  `allow-same-origin`. A CSP dela bloqueia a rede (só as CDNs do design system: jsdelivr, unpkg, cdnjs), tem
  `sandbox allow-scripts` e `frame-ancestors` só o app; a do app tem `frame-src` só essa origem.
- **Vivo**: a ponte põe no HTML servido a API `window.lifeos.notas(...)` com o conteúdo das notas de `de` (e só delas),
  lido na hora do pedido; o iframe nunca fala com a ponte. **Congelar** grava `retrato.json` (as notas daquele dia),
  que o retrato passa a ler; **Atualizar** grava a `vN+1` (cópia da atual, sua) e volta a ser vivo.
- **Ações tipo A**: `POST /api/artefatos/:slug/fixar` `{ fixado }`, `…/modo` `{ vivo }`, `…/incorporar` `{ nota }`,
  `…/exportar` `{ revisado? }` (`{ nome, html }`: o retrato com as notas embutidas, ou o `publico-vN.html` revisado) e
  `…/despublicar` (Revogar o link). **Virar widget no Início** (Mais) grava a lista `inicio_artefatos` em
  `PUT /api/preferencias`; o Início lê.
- **Tipo B**: Novo artefato, Pedir ajuste e Publicar abrem execuções `/artefato …`, `/ajustar-artefato <slug>: …` e
  `/publicar-artefato <slug> · para: … · validade: …`. Publicar para em Aprovações (`mcp__lifeos__publicar_artefato`);
  a página mostra "esperando o seu ok" pela aprovação pendente.
- **A prévia em Aprovações** (para a tela de Aprovações): `GET /api/artefatos/previa/:id` (`:id` é o da aprovação,
  `ap-N`, ou o da execução) devolve `{ url }`, `http://127.0.0.1:7731/previa/aprovacao/<token>`: o `html` exato da
  entrada da aprovação pendente. O token é aleatório, um por aprovação (SQLite, migração 600), e a URL só responde
  enquanto a aprovação está pendente. No front, basta `<iframe class="art-frame publico" data-art-previa="<id>">`
  (montado por `paginas/_memoria-artefatos.js`) ou `data-art="<slug>" data-publico="1"` quando o artefato espera.

### 4.23 Grafo 3D (`#/memoria/grafo`)

**Tipo A.** As notas do cofre como um grafo.

**O que é nó e o que é elo:**

- **Nó** (ponto): cada arquivo do cofre (notas e CSVs). A **cor** é a da pasta de primeiro nível (os arquivos da raiz formam o grupo "raiz"). O **tamanho** cresce com o número de ligações. Os nós de uma pasta ficam juntos, em volta do `CLAUDE.md` dela, e o nome da pasta aparece ao lado do grupo.
- **Elo** (linha): uma `[[ligação]]` (ou `![[incorporação]]`) no texto de uma nota, ou uma propriedade do tipo link. Com **Ligações de pasta** marcado, entram também as ligações de estrutura: cada nota ao `CLAUDE.md` da pasta dela, e cada `CLAUDE.md` de pasta ao da raiz. Duas notas têm no máximo um elo.
- **Órfã**: uma nota sem nenhum elo no recorte atual.

**Como navegar:**

- **Arrastar** gira o grafo (na horizontal e na vertical). Parado, ele gira devagar sozinho; não gira sozinho se o sistema pede menos movimento ou se o movimento foi desligado em Configurações → Aparência.
- **Passar o mouse** num ponto: ele e as vizinhas ficam em destaque, o resto esmaece, uma etiqueta mostra o nome e "N ligações", e a coluna da direita mostra a nota.
- **Clicar** num ponto abre a nota.
- Não há zoom: a câmera se afasta sozinha para o grafo caber.
- Abrir por **Ver no grafo** (no `⋯` de uma nota) ou por "ver no grafo do cofre" (Grafo local) traz aquela nota **em foco**: o grafo gira até ela e a mantém destacada.

**Ajustes do grafo** (o painel flutuante no canto; o título recolhe e abre; começa aberto em telas de 1100 px ou mais):

| Grupo | Controle | O que faz |
|---|---|---|
| **Filtros** | Filtrar notas pelo nome | Fica só com as notas cujo caminho contém o texto. |
| | Tag | Só as notas com aquela tag ("todas" tira o filtro). |
| | Ligações de pasta | Liga ou desliga os elos de estrutura. Desmarcado, sobram só as ligações escritas. |
| | Notas órfãs | Mostra ou esconde as notas sem nenhuma ligação. Ao lado, quantas são. |
| **Cores** | Colorir por | **pasta** ou **estágio** (permanente em verde, leitura em azul, rabisco em amarelo, sem estágio em cinza). |
| | Legenda | Um botão por pasta (ou por estágio), com a cor. Clicar esconde ou mostra aquele grupo (o nome fica riscado). |
| **Exibição** | Tamanho dos nós | De 0,6 a 1,8. |
| | (linha de contagem) | "N de T notas · L ligações". |

Os ajustes valem enquanto a página estiver aberta.

**Coluna da direita, "Nota no grafo":** sem nota em foco, a instrução. Com uma nota sob o ponteiro (ou fixada): o nome (link para abrir), o caminho, a última alteração, "**N** ligações" e as primeiras **sete** notas ligadas ("e mais N" quando há mais). Clicar numa delas **gira o grafo até ela e fixa o foco**.

**Erro:** se o navegador não tiver WebGL, a área mostra "3D indisponível neste navegador".

### 4.24 Histórico (`#/memoria/historico`)

O que mudou na memória, quem mudou e por quê. No produto é o `git log` e o `git diff` da pasta do LifeOS: cada execução do Claude vira um commit.

**A lista (tipos A e C).** As alterações (commits) vêm agrupadas por dia ("Alterações de hoje / ontem / <dia da semana>, D mês"), da mais nova para a mais antiga. Em cada uma:

- a **mensagem** (clique abre e fecha o diff);
- **quem escreveu**: "**Claude** via <skill ou rotina>" (o nome leva à skill ou à rotina) ou "**você**";
- **ver a entrega**, quando a alteração veio de uma execução;
- há quanto tempo e, nas feitas nesta visita, o selo "agora há pouco";
- `+N −N` (linhas que entraram e saíram), o **código** do commit e a seta que abre o diff.

**O diff.** Aberta a alteração, aparece um bloco por arquivo: o caminho (link para a nota), `+N −N` e as linhas, em **verde** (entrou) e **vermelho** (saiu), com linhas de contexto.

**Filtros:**

- **Quem escreveu**: o seletor **Tudo / Claude / Você**, na barra de caminho.
- **Por nota ou pasta**: abra `#/memoria/historico/<caminho>`. Chega-se lá por `⋯` → Histórico da nota, por "ver todo o histórico" (painel da nota), pelo aviso de "Nota salva" ou clicando numa parte do caminho na barra do histórico filtrado. O título vira "Histórico de <nome>" e a barra ganha **tirar filtro**.
- Sem resultado: "Nenhuma alteração · Nada mudou aqui com esse filtro."

**O que entra como "você".** Tudo o que você muda pelo app: editar e salvar uma nota, mudar, adicionar ou remover uma propriedade, marcar uma caixa, criar nota ou pasta, mover, excluir, restaurar, ligar uma menção, aceitar uma proposta da triagem, triar uma captura, congelar ou atualizar um artefato, revogar um link.

**O que entra como "Claude".** O que as execuções escrevem. Quando uma execução grava arquivos enquanto a Memória está aberta, aparece o aviso "A memória mudou: o Claude escreveu arquivos · ver no histórico" e a tela se atualiza sem perder o que você estava digitando nem a rolagem (a não ser que você esteja editando ou no grafo).

**Coluna da direita:** cabeçalho "Histórico", **Sobre o cofre**, **Pastas mais ativas** e **Últimas alterações**.

### 4.25 A nota do dia (`#/memoria/diario/<data>.md`)

Uma nota por dia, e só uma: ela é **a entrada do Diário** e o ponto de encontro do dia. A Memória e a aba Diário mostram a mesma nota.

**Como chegar:** o atalho **Nota de hoje** da barra de atividades; a pasta `diario` em Registros; o calendário; o link "Hoje".

**De cima para baixo:**

1. **Navegação do dia**: o botão do **dia anterior** e o do **dia seguinte** (com o dia da semana e o número; apagados quando não há nota naquele dia); no meio, o selo **hoje** (na nota de hoje) ou o botão **Hoje**; à direita, **Abrir no Diário**, que vira **Responder no Diário** (destacado) quando é hoje e a reflexão ainda não foi respondida.
2. A regra: "Esta é a nota do dia e a entrada do diário, numa só: a reflexão é sua, 'O dia' o Claude mantém, e as anotações são o seu espaço livre."
3. O **título** (a data por extenso).
4. As **propriedades** (humor, sono, treino, contagens do dia…), travadas: a nota é do Diário.
5. O **corpo**, montado na hora:
   - **Reflexão**: a pergunta do dia e o que você escreveu (ou o aviso "Ainda em branco", ou "Sem reflexão neste dia"); quando há, o "Resumo do Claude".
   - **O dia**: **Capturas** (ligações para as capturas daquele dia, com o formato e o destino, ou "esperando destino"), **Entregas que chegaram** (ligações para as notas das entregas; "falta o seu ok" quando esperam aprovação) e **Feito**.
   - **Anotações**: o seu espaço livre.

**Quem escreve o quê:** a reflexão e as anotações são suas (tipo A, escritas na aba Diário); "O dia" o Claude mantém sozinho (tipo C): uma entrega nova aparece na hora.

**O que é diferente de uma nota comum:** é uma nota de app (4.18): não tem o seletor Leitura ⇄ Edição, as propriedades e as caixas ficam travadas, e Ctrl+E não faz nada. A barra de caminho tem **Abrir no Diário**, a bandeira, **Pedir ao Claude** e `⋯`.

**Coluna da direita:** a seção **Calendário** vem primeiro: o mês da nota aberta, com os dias que têm nota clicáveis, o dia aberto preenchido e hoje contornado ("Os dias em destaque têm nota."). Depois, as seções normais de uma nota (4.17).

### 4.26 Busca

Há quatro buscas na Memória:

| Onde | O que procura | Como abrir |
|---|---|---|
| **Painel Buscar** | Nome e **texto** das notas | A lupa da barra de atividades; clicar numa tag |
| **Busca do fundo do cofre** | Nome primeiro, depois texto; até 7 resultados; cria nota | `#/memoria` |
| **Troca rápida** | Só o caminho e o nome; até 9 resultados | Ctrl+O, Ctrl+Shift+O, o `+` das abas |
| **Filtrar** (tabela da pasta) | Nome e propriedades das notas daquela pasta | Numa pasta |

**Painel Buscar (tipo A):**

- Os resultados aparecem enquanto você digita: "N notas" e, para cada uma, o nome, o caminho e até **três linhas** onde o texto aparece, com o trecho marcado.
- Não diferencia maiúsculas de minúsculas.
- **Operadores**: `tag:<nome>` (notas com a tag, na propriedade `tags` ou como `#tag` no texto) e `path:<texto>` (o caminho contém o texto). Os botões **tag:** e **path:** da dica escrevem o operador no campo. Dá para combinar com texto livre: `tag:diario treino`.
- **Registros dos apps** (onda 5.2): a busca também acha os registros dos apps plugin que declaram `memoria` no `lifeos-app.json` (a tabela, a coluna do título e as colunas de texto). Eles vêm depois das notas ("N notas · M registros de apps"), com o **selo do app** e o trecho marcado; clicar abre a tela do app (`#/apps/<slug>?id=<id>`). Na busca do fundo do cofre, entram até três, depois das notas. Com `tag:`, `path:` ou o filtro de domínio, só notas. O LifeOS lê o banco do app só em modo leitura e refaz esse índice a cada 5 minutos, quando o app é instalado ou muda de estado, quando o app avisa (a API do LifeOS para os apps, onda 5.3) e antes de cada busca, nos apps cujo banco mudou: um item recém-criado já aparece.
- **Sem resultado**: "Nenhuma nota com isso." e o botão **Perguntar ao Claude** (tipo B), que escreve `procure na memória: <busca>` no chat flutuante.
- A busca fica lembrada enquanto a página estiver aberta.

**Filtro por domínio (a lente).** Clicar numa **pílula de domínio** (na propriedade `dominio` de uma nota, numa célula da tabela, no cabeçalho de um artefato) filtra a Memória por aquela área da vida: a árvore, o painel Buscar e a galeria mostram só as notas daquele domínio, e aparece o aviso "vendo só <domínio> · **ver tudo**". O filtro vale só enquanto você está na Memória e não fica guardado.

### 4.27 Atalhos de teclado

**Da Memória** (valem em qualquer tela dela; ⌘ no lugar de Ctrl no Mac):

| Tecla | O que faz |
|---|---|
| **Ctrl+O** | Troca rápida: abre uma nota pelo nome na aba atual. |
| **Ctrl+Shift+O** | Troca rápida em aba nova. |
| **Ctrl+E** | Numa nota comum: entra na edição; se já estiver editando, **salva**. Num artefato: edita a nota companheira. Numa nota de app: só avisa. Na nota do dia e em CSV: nada. |
| **Ctrl+S** | Salva (em edição). |
| **Tab** (no editor) | Insere dois espaços. |
| **Enter** (num campo de propriedade) | Confirma o valor; numa lista, acrescenta o item. |
| **Esc** | Sai da tela cheia do artefato; fecha a janela ou o menu aberto. |
| **Ctrl+clique** / botão do meio num link | Abre em aba nova. |
| Botão do meio numa aba | Fecha a aba. |

**Na troca rápida:** ↑ ↓ escolhem; Enter abre; Ctrl+Enter abre em aba nova.

**Do LifeOS, úteis aqui** (fora de um campo de texto): `/` ou Ctrl+K (foca o chat), `c` (captura rápida), `?` (o tour desta página), `g` + `m` (ir para a Memória).

### 4.28 O que fica guardado, e onde

**Em `localStorage`:**

| Chave | O que guarda | Formato |
|---|---|---|
| `lifeos-mem-gavetas` | Quais gavetas da árvore estão **recolhidas**. | lista, por exemplo `["registros"]` |
| `lifeos-mem-larguras` | A largura das colunas do cofre e dos painéis. | `{"esq": 300, "dir": null}` (px; `null` = padrão) |

Chaves de outras áreas que aparecem aqui: `lifeos-inicio-v2` (o arranjo do Início, onde entra o widget de um artefato), `lifeos-tema` (o tema, que os artefatos acompanham), `lifeos-chat-min` (chat minimizado), `lifeos-visto` e `lifeos-passos` (boas-vindas e tour).

**Só enquanto a página estiver aberta** (recarregar volta ao estado de exemplo): as abas; o painel aberto; as pastas abertas na árvore, a ordem e a rolagem; colunas escondidas; a busca; os favoritos; a lixeira; as seções recolhidas da direita; a ordem, o filtro e as colunas de cada tabela; os ajustes do grafo; o filtro do histórico; o filtro da galeria e a versão à mostra de cada artefato; as perguntas feitas; e **todo o conteúdo**: notas criadas, editadas, movidas e excluídas, propriedades, capturas, propostas aceitas, artefatos e versões. *No protótipo isto é simulado:* o cofre vive na memória do navegador; no produto são arquivos em `~/lifeos`, com git.

### 4.29 Celular e tablet

| Largura | O que muda |
|---|---|
| **menos de 1180 px** | A coluna dos painéis começa **escondida** (o botão de camadas mostra). |
| **até 1180 px** | Colunas mais estreitas por padrão (248 px e 272 px) e menos margem na folha. |
| **menos de 1100 px** | Os Ajustes do grafo começam recolhidos. |
| **até 760 px (celular)** | A nota ocupa a tela toda. O **cofre** e os **painéis** viram **gavetas** que abrem por cima da nota (até 86% da largura, no máximo 320 px), pelos mesmos botões das pontas da barra de abas. A gaveta dos painéis abre mesmo que a coluna estivesse recolhida. Abrir uma fecha a outra; tocar no véu escuro fecha; **navegar fecha as gavetas**. Não há bordas arrastáveis. Os botões da barra de caminho ficam **só com o ícone** (somem "Pedir ao Claude", "Abrir na …", "Nova nota", "Pedir ajuste", "Publicar"…). **Não há prévia** de ligação. Tocar num item do Sumário fecha a gaveta dos painéis. As listas de captura e de propostas empilham os botões abaixo do texto; as duplicatas e a resposta com as notas usadas ficam em uma coluna; as gavetas explicadas e os cartões de "Continuar" ficam em uma coluna. A galeria fica em **duas colunas**; os filtros por estado rolam na horizontal; na janela "Novo artefato" as formas ficam só com o ícone; o palco do artefato ocupa 72% da altura. |
| **até 480 px** | A galeria fica em **uma coluna**. |
| **telas de toque** (sem ponteiro) | Ficam sempre visíveis: o `×` das abas, o lápis e o `×` das propriedades, o alfinete dos cartões e o `+` de subpasta. |

**Arrastar no toque:** mover notas usa o arrastar e soltar do navegador, feito para mouse. Em telas de toque, use o menu de contexto (toque longo, onde o navegador o oferece) → **Mover para…**. O grafo gira com o dedo; a rolagem vertical da página continua funcionando sobre ele.

## 5. Menus, janelas e opções

### 5.1 Janela "Nova nota"

| Campo ou botão | O que é |
|---|---|
| **Nome** | O nome da nota. Vira o nome do arquivo em minúsculas, sem acento, com hífens. |
| **Pasta** | Qualquer pasta ou subpasta de **Notas**, em ordem alfabética. Vem escolhida a pasta em que você estava, se for de Notas; senão, `entrada`. |
| **Para o Claude (opcional)** | O que guardar, em uma frase. |
| **Cancelar** | Fecha. |
| **Pedir ao Claude** (B) | Usa o texto (ou o nome) como pedido; leva para a entrega. |
| **Criar em branco** (A) | Cria e abre em edição, numa aba nova. |

### 5.2 Janela "Nova pasta"

| Campo ou botão | O que é |
|---|---|
| **Nome** | Vira minúsculas, sem acento, com hífens. Enter confirma. |
| **Dentro de** | "Notas (primeiro nível)" ou qualquer pasta ou subpasta de Notas. |
| **Criar a pasta** | Cria a pasta com um `CLAUDE.md`. Se já existe: "Já existe a pasta **x**." |

### 5.3 Menu do botão direito na árvore (só em Notas)

| Item | Aparece em | O que faz |
|---|---|---|
| **Renomear** | notas e pastas, menos as fixas e os `CLAUDE.md` | Abre a janela "Renomear a nota [a pasta]" (4.9): o nome, **Cancelar** e **Renomear**; Enter grava. |
| **Mover para…** | notas e pastas, menos as fixas e os `CLAUDE.md` | Abre a janela "Mover <nome>": escolha o destino e **Mover**. "Notas (primeiro nível)" só aparece para pastas. |
| **Nova subpasta** / **Nova pasta** | pastas / título da gaveta Notas | Abre "Nova pasta" com o pai escolhido. |
| **Excluir** / **Excluir a pasta** | notas e pastas, menos as fixas e os `CLAUDE.md` | Abre a confirmação (5.4). |
| (aviso) | `entrada` e `ideias` | "…é do sistema: não sai do lugar nem pode ser excluída. As notas dentro dela podem." |

### 5.4 Janelas "Excluir …?" e "Lixeira"

- **Excluir a nota [a pasta] X?**: o texto explica o que vai para a lixeira e quantas notas apontam para o que sai. Botões: **Cancelar** e **Excluir**.
- **Lixeira**: uma linha por item excluído, com **Restaurar**; o `×` fecha.

### 5.5 Troca rápida

Um campo "Abrir nota pelo nome…" e uma lista de até nove notas (sem texto: as alteradas mais recentemente). Filtra pelo caminho; ordena por onde o texto aparece no nome. O selo "em aba nova" aparece quando foi aberta pelo `+` ou por Ctrl+Shift+O. Rodapé: ↑ ↓ escolher · Enter abrir · Ctrl+Enter em aba nova. Sem resultado: "Nenhuma nota com esse nome."

### 5.6 Menu "Pedir ao Claude" (numa nota) — tipo B

Título "Sobre <nota>".

| Item | O pedido que vira execução |
|---|---|
| **Resumir** | "Resumir a nota: <caminho>" |
| **Atualizar** | "Atualizar com o que mudou desde a última alteração: <caminho>" |
| **Preencher propriedades** | "Preencher as propriedades que faltam: <caminho>" |
| **Ligar com outras notas** | "Achar notas relacionadas e ligar: <caminho>" |
| **Transformar em artefato** | Abre a janela "Novo artefato" com a nota como fonte. |
| **Outro pedido…** (`/`) | Escreve `sobre <caminho>: ` no chat flutuante, para você completar. |

Nos quatro primeiros: aviso "Pedido enviado ao Claude. Aviso quando estiver pronto." e você é levado para a entrega.

### 5.7 Menu "Mais" (`⋯`) de uma nota

Título: o caminho da nota.

| Item | O que faz |
|---|---|
| **Copiar o caminho** | Copia `~/lifeos/<caminho>`. Aviso: "Caminho copiado: …" |
| **Histórico da nota** | `#/memoria/historico/<caminho>` |
| **Ver no grafo** | `#/memoria/grafo/<caminho>` |
| **Abrir outra nota em aba nova** (Ctrl O) | A troca rápida, em aba nova. |
| **Editar o arquivo mesmo assim** | Só em notas de app `.md` (4.18). |

### 5.8 Menu "Mudar destino" (caixa de entrada)

Título "Para onde vai": **Virar tarefa na Agenda** · **Virar gasto em Finanças** · **Virar carga em Treino** · **Virar rabisco em ideias** · **Juntar a uma nota…** (abre a janela "Juntar a qual nota?": digite o nome, escolha na lista, **Escolher**; fora da lista: "Escolha uma nota da lista.") · **Descartar**.

### 5.9 Janelas da triagem

- **Ajustar antes de criar**: **Título (uma afirmação)** e **A ideia, com as suas palavras**; **Criar a nota** (os dois campos são obrigatórios).
- **Ligar a qual nota?**: o mesmo seletor de nota pelo nome.

### 5.10 Janela "Novo artefato"

| Campo ou botão | O que é |
|---|---|
| **O que você quer ver?** | O pedido, em uma frase. Obrigatório, a não ser quando a janela veio de uma nota. |
| **Ideias** | Três exemplos que preenchem o campo (não aparecem quando veio de uma nota). |
| **Forma** | **O Claude escolhe** (padrão) ou Página, Gráfico, Calculadora, Linha do tempo, 3D. Com "O Claude escolhe", a forma sai das palavras do pedido (gráfico, calcular, roteiro, 3D…); sem pista, é Página. |
| **Feito de** | As notas de origem, como pílulas (o `×` tira). O campo abaixo acrescenta uma nota pelo nome (Enter). Vazio: "nenhuma ainda: o Claude procura as que servem". |
| **Pedir ao Claude** | Cria a execução e leva para a entrega. Aviso: "O Claude está montando o artefato. Aviso quando estiver pronto." |

O título do artefato sai das sete primeiras palavras do pedido (ou do nome da nota); o domínio, da primeira nota de origem.

### 5.11 Janelas e menus do artefato

- **Pedir ajuste em <título>**: um campo e **Pedir ao Claude**.
- **Publicar <título>**: **Para quem**, **Por quanto tempo** (7 dias, 30 dias, sem prazo), os três passos e **Preparar para publicar**.
- **Como <título> sai do LifeOS**: a versão pública, numa janela.
- Menu **Compartilhado**: Copiar o link · Ver como sai · Revogar o link.
- Menu **Exportar**: Baixar o retrato revisado · Baixar como está.
- Menu **Mais** (`⋯`): ver 4.22.
- **Incorporar em qual nota?**: o seletor de nota pelo nome (não lista outras notas de artefato nem os `CLAUDE.md`).

### 5.12 Outros menus

| Menu | Onde | Opções |
|---|---|---|
| **Ícone de <pasta>** | ícone de uma pasta sua de primeiro nível | Buscar ícone + a grade com todos os ícones. |
| **Estágio da nota** | propriedade `estagio` | Rabisco · Leitura · Permanente. |
| **Domínio da nota** | lápis da propriedade `dominio` | Os domínios do LifeOS. |
| **Propriedades na tabela** | botão "Propriedades" de uma pasta | Uma linha por propriedade; clique mostra ou esconde. |
| **Qual coluna vira gráfico?** | botão "Virar gráfico" de uma pasta | As colunas de número. |

Todo menu fecha ao escolher um item, ao clicar fora, com Esc ou ao clicar de novo no botão que o abriu. Toda janela fecha com Esc, com Cancelar ou clicando fora dela.

## 6. Tabela-resumo

| Ação | Como fazer | Resultado | Tipo |
|---|---|---|---|
| Abrir a Memória | Aba Memória, ou `g` `m` | Fundo do cofre | A |
| Trocar o painel do cofre | Ícones da barra de atividades | Arquivos, Buscar, Tags ou Favoritos | A |
| Recolher uma gaveta | Clique no título (Notas, Artefatos, Registros) | Fica lembrado (`lifeos-mem-gavetas`) | A |
| Abrir uma nota | Clique na árvore, numa ligação, num resultado | Abre na aba atual | A |
| Abrir em aba nova | Ctrl+clique, botão do meio, `+`, Ctrl+Shift+O | Aba nova | A |
| Fechar uma aba | `×` ou botão do meio na aba | Vai para a vizinha; sem abas, o fundo | A |
| Trocar de nota pelo nome | Ctrl+O | Troca rápida | A |
| Mudar a largura das colunas | Arrastar a borda; duplo clique volta | Fica lembrado (`lifeos-mem-larguras`) | A |
| Esconder cofre ou painéis | Botões das pontas da barra de abas | Mais espaço para a nota | A |
| Criar nota em branco | Lápis → nome → Criar em branco | Nota em edição, aba nova | A |
| Pedir uma nota ao Claude | Lápis → texto → Pedir ao Claude | Entrega | B |
| Criar pasta ou subpasta | Botão pasta, `+`, ou botão direito | Pasta com `CLAUDE.md` | A |
| Trocar o ícone da pasta | Clique no ícone (pasta sua, primeiro nível) | Ícone novo | A |
| Renomear nota ou pasta | Botão direito → Renomear → nome → Enter | Nome novo; ligações atualizadas | A |
| Mover nota ou pasta | Arrastar, ou botão direito → Mover para… | Caminho novo; ligações atualizadas | A |
| Excluir | Botão direito → Excluir → confirmar | Vai para a Lixeira | A |
| Desfazer a exclusão | "Desfazer" no aviso (8 s) | Volta ao lugar | A |
| Restaurar | Lixeira → Restaurar | Volta ao lugar | A |
| Favoritar | Bandeira na barra de caminho | Aparece em Favoritos | A |
| Editar a nota | Lápis ou Ctrl+E; Ctrl+S salva | Histórico: "editei …" | A |
| Editar uma propriedade | Mude o campo; Enter | Histórico: "x: antes → depois" | A |
| Adicionar propriedade | Adicionar propriedade → nome, tipo | Linha nova | A |
| Marcar uma caixa do texto | Clique na caixa | A linha muda no arquivo | A |
| Ver a prévia de uma ligação | Passar o mouse | Cartão com as 16 primeiras linhas | A |
| Criar a nota de uma ligação vazia | Clique na ligação → Criar esta nota | Nota em edição | A |
| Buscar por tag | Clique na tag, ou `tag:nome` | Painel Buscar | A |
| Ligar uma menção | Menções não ligadas → Ligar | A outra nota ganha a ligação | A |
| Pedir algo sobre a nota | Pedir ao Claude → item | Entrega | B |
| Editar uma nota de app | `⋯` → Editar o arquivo mesmo assim | Edição, com conferência ao salvar | A |
| Ordenar a tabela da pasta | Clique no título da coluna | Ordem crescente ou decrescente | A |
| Escolher colunas | Propriedades → marcar | Colunas à mostra | A |
| Virar gráfico | Virar gráfico → coluna | Artefato, em Entregas | B |
| Capturar | Campo da caixa de entrada + Enter, ou `c` | Nota em `entrada/` com sugestão | A |
| Triar uma captura | Aceitar, Mudar destino ou Descartar | Vale na hora | A |
| Triar tudo | Triar tudo com as sugestões | `/triar-entrada`; entrega | B |
| Aceitar uma proposta | Aceitar, Criar a nota, Juntar ou Ligar | Nota alterada; histórico | A |
| Dispensar uma proposta | Dispensar, Descartar, Manter as duas, Deixar solta | Nada muda | A |
| Rodar a triagem | Rodar a triagem agora | `/triagem`; propostas novas | B |
| Rever uma nota | Fundo do cofre → Revi ou Adiar | Sai da lista | A |
| Perguntar à memória | Pergunta + Enter | Resposta com citações | B |
| Salvar a resposta | Salvar como nota | Rabisco em `ideias/` | A |
| Criar artefato | Novo artefato → pedido → Pedir ao Claude | Artefato vivo; entrega | B |
| Fixar artefato | Alfinete, ou `⋯` → Fixar | Topo da galeria | A |
| Ver outra versão | Seletor `vN` no palco, ou seção Versões | Palco mostra a versão | A |
| Pedir ajuste | Pedir ajuste → texto | Versão nova | B |
| Congelar / Atualizar | Botão na barra | Retrato / vivo com versão nova | A |
| Publicar | Publicar → para quem, prazo | Revisão + Aprovações → link | B |
| Revogar o link | Compartilhado → Revogar o link | Link fora do ar na hora | A |
| Exportar | Botão exportar → opção | Arquivo `.html` | A |
| Incorporar numa nota | `⋯` → Incorporar numa nota | `![[…]]` no fim da nota | A |
| Virar app | `⋯` → Promover a app | O chat com `/spec-plan`, a partir do artefato | B |
| Virar widget | Início → Arrumar os widgets (ícone de grade do topo) → Artefatos | Artefato no Início | A |
| Girar o grafo | Arrastar | Gira | A |
| Filtrar o grafo | Ajustes do grafo; legenda | Recorte novo | A |
| Ver o diff de uma alteração | Clique na alteração | Linhas verdes e vermelhas | A |
| Filtrar o histórico | Tudo / Claude / Você; ou `historico/<caminho>` | Lista filtrada | A |
| Ir para outro dia | Setas da nota do dia, ou Calendário | Nota daquele dia | A |

## 7. Ligações com outras telas e contexto do chat

### De onde vem

| De | Como |
|---|---|
| Cabeçalho | Aba Memória; `+` → Nova nota / Novo artefato; captura rápida (`c`). |
| Entregas | A nota de cada entrega (pasta `entregas/`); as ligações do texto; o artefato dentro da entrega. |
| Aprovações | "abrir o artefato", na aprovação de uma publicação. |
| Início | O widget da Memória e os widgets de artefato. |
| Diário | A mesma nota do dia. |
| Skills e Rotinas | Os arquivos que uma skill lê e escreve. |
| Chat flutuante | `+` → Memória (anexa uma nota), `+` → Artefato. |

### Para onde leva

| Para | Como |
|---|---|
| **Entregas** | Todo pedido ao Claude (nota nova, pedidos sobre a nota, triar tudo, artefato, ajuste, publicar, virar gráfico) leva para `#/entregas/<id>`; "ver a entrega" no histórico; "Ver como entrega" numa resposta. |
| **Aprovações** | O selo e o botão "Esperando o seu ok" de um artefato; "Revisar em Aprovações". |
| **Agenda, Diário, E-mail, Finanças, Treino** | "Abrir na …" das notas de app; "Abrir o app" das pastas; a tarefa criada por uma captura. |
| **Skills e Rotinas** | "via <skill>" no histórico; a propriedade `skill`; os links de "Como funciona" da triagem. |
| **Atividade** | A propriedade `execucao` e o texto "execução #N". |
| **Apps** | `⋯` → Promover a app. |
| **Início** | O artefato como widget. |

### O que pode ser usado como contexto no chat flutuante

- O chat fica embaixo, no centro, em toda tela da Memória. A pílula de contexto mostra **a tela em que você está**: "Memória" (o fundo do cofre), "Memória › pasta/nota", "Memória › Caixa de entrada", "Memória › Triagem", "Memória › Perguntar à memória", "Memória › artefatos" (a galeria), "Memória › artefatos/<título>", "Memória › Grafo 3D" e "Memória › Histórico". O texto sai da trilha do cabeçalho.
- Com a tela no contexto, o chat também lê **um trecho do que está aberto**: o começo do corpo da nota, ou da nota companheira do artefato.
- O `×` da pílula tira a tela do contexto ("LifeOS inteiro"); um clique põe de volta. Trocar de tela põe de volta sozinho.
- **Anexar uma nota**: `+` do chat → **Memória** → escolha a nota pelo nome.
- **Atalhos que escrevem no chat**: "Outro pedido…" (escreve `sobre <caminho>: `) e "Perguntar ao Claude" na busca vazia (escreve `procure na memória: <busca>`).
- **Novo artefato pelo chat**: `+` → **Artefato**, usando o texto já digitado como pedido.

## 8. O tour desta área

Cada rota tem o seu tour (tecla `?` ou o botão de ajuda). As regiões apontam para `data-tour="mem.…"`; o que não está na tela é pulado. Por isso todos os tours levam três listas comuns: a **casca** (coluna do cofre e abas), as regiões de **nota** e as de **pasta**.

| Rota | Tour | Regiões definidas | Visíveis na tela (1440 px) |
|---|---|---|---|
| `memoria` | Memória | 31 | 26 |
| `memoria/:a…` (nota, pasta, CSV, nota que não existe) | Notas e pastas | 59 | 30 (nota) · 23 a 26 (pasta) · 23 (CSV) · 19 (não existe) |
| `memoria/entrada` | Caixa de entrada | 27 | 22 |
| `memoria/triagem` | Triagem | 28 | 23 |
| `memoria/perguntar` | Perguntar à memória | 29 | 22 |
| `memoria/artefatos` | Artefatos | 31 | 25 |
| `memoria/artefatos/:b` | Um artefato | 62 | 30 |
| `memoria/grafo…` | Grafo 3D | 24 | 19 |
| `memoria/historico…` | Histórico | 27 | 21 ou 22 |
| `memoria/diario/:b` | Nota do dia | 59 | 31 ou 32 |

Regiões que só aparecem em certos estados: Lixeira (depois de excluir algo), filtro por domínio, painéis Buscar, Tags e Favoritos (o que estiver aberto), "Salvar ou cancelar" e "A fonte da nota" (em edição), "O Claude está lendo" (pergunta em andamento), "Versão antiga" (artefato numa versão anterior), "Tirar filtro" (histórico filtrado), Menções não ligadas e Relacionadas (quando existem).

No celular, as regiões da coluna do cofre e da coluna dos painéis só entram no tour quando a gaveta correspondente está aberta.

## 9. Limites e incoerências conhecidas do protótipo

Registradas para quem for evoluir o código.

Corrigidos com a ponte (onda 3, frente memória):

1. **"Ligar"** em "Relacionadas sem ligação" não aparece mais numa nota de app (só leitura): a seção só mostra as relacionadas.
2. **Nota do dia**: o texto de hoje diz "Escreva na aba Diário" (a Memória não tem a caixa de anotações).
3. **Juntar duplicatas** manda a segunda nota para a Lixeira (`.lixeira/` do cofre), de onde dá para restaurar.
4. **A nota do dia** é um arquivo de verdade (`diario/AAAA-MM-DD.md`): editar à mão grava o arquivo, como qualquer nota.

Com a ponte, o que era "só enquanto a página estiver aberta" passa a ser do cofre: notas, propriedades, pastas, lixeira
(`.lixeira/`), favoritos (`.lifeos/preferencias.json`), capturas, propostas aceitas e o histórico (o git). Continuam só
na página: as abas, o painel aberto, as pastas abertas, a ordem, a busca, os ajustes do grafo e o ícone escolhido para
uma pasta.

Já corrigidos no código (e descritos acima como funcionam hoje): renomear nota e pasta; mover a nota aberta leva ao endereço novo; uma nota não vai mais para a raiz do cofre; "Nova nota" lista as pastas e subpastas de Notas; o `CLAUDE.md` não pode ser excluído; o itálico é interpretado; a gaveta dos painéis abre no celular; os textos da galeria e da caixa de entrada.

Limites com a ponte: as notas de app (as da gaveta Registros) são só leitura pela Memória por decisão da tela, a não
ser por "Editar o arquivo mesmo assim" (a ponte não recusa mais: a trava por manifesto, dos apps de notas, saiu na onda
8.3); a lixeira não se esvazia pela tela (é a pasta `.lixeira/` do cofre, fora do git); e
numa pasta do Windows aberta pelo WSL (`/mnt/c/…`) o observador não vê o que muda fora do app, então essas mudanças só
aparecem quando a nota é lida de novo.

## 10. Com a ponte (o produto)

Tudo acima descreve também o modo sem ponte (a página aberta por outro servidor), que segue com os dados de exemplo.
Com a ponte, a Memória é o cofre de verdade (`~/lifeos`, ou a pasta escolhida na instalação): o cliente
`casca/src/paginas/memoria/cofre.ts` troca os dados de exemplo pelo que a ponte lê do disco (`ponte/src/cofre/`) e pelo
índice dela no SQLite (`ponte/src/indice/`). As escritas tipo A são otimistas: a tela muda na hora e, se a ponte
recusar, volta ao que era e aparece o aviso de erro.

| O quê | Como |
|---|---|
| A árvore | A fatia `notas` de `GET /api/estado` (o mesmo que `GET /api/arvore`): cada nota `.md` e `.csv` fora das pastas ocultas, com título, tipo, gaveta, propriedades, tags, tamanho e se é válida, sem o corpo; e as gavetas com as pastas. Com o cofre recém-instalado e o índice ainda sendo feito, a tela relê a árvore até o total parar de mudar e só então passa ao cofre. |
| O índice | É cache: ao ligar, a ponte o refaz se está vazio ou é de outra versão, e o mantém em dia a cada `muda` de `nota` (de quem grava ou do observador). |
| Ler uma nota | O corpo chega quando a nota abre: `GET /api/nota?c=<caminho>` (o frontmatter, o corpo, o `mtime` e a validação pelo tipo). Um CSV vem como texto. |
| Editar | As propriedades e as caixas `- [ ]` gravam na hora por `PUT /api/nota?c=` `{ fm, corpo, mtime }`. O modo Edição é o arquivo inteiro: `GET /api/nota/fonte?c=` e `PUT /api/nota/fonte?c=` `{ texto, mtime }`; um bloco de propriedades que não se lê como YAML é recusado e nada muda. Uma nota que não passa no schema do tipo é gravada mesmo assim, com o aviso e o motivo, e entra em "Para rever" (`GET /api/para-rever`). A propriedade `atualizada`, se existe, ganha a data de hoje. |
| Conflito | Se a nota mudou fora do app depois que a tela a leu (o `mtime` não bate), a gravação é recusada (409) em vez de sobrescrever; com a nota aberta em edição, a tela avisa assim que a mudança de fora chega. |
| Notas de app e pastas fixas | Uma nota de app (gaveta Registros) é só leitura na tela, a não ser por "Editar o arquivo mesmo assim"; a ponte não recusa (a trava por manifesto `.lifeos/apps/<slug>/app.yaml`, com o 403 e o `mesmoAssim`, saiu na onda 8.3, com os apps de notas). `entrada/` e `ideias/` não saem do lugar nem vão para a lixeira; nenhum `CLAUDE.md` sai do lugar, e o da raiz também não pode ser excluído. |
| Nova nota | `POST /api/nota` `{ pasta, nome }`: a ponte faz `<pasta>/<nome-em-slug>.md` com `tipo: nota`, `titulo`, `tags` (o nome da pasta), `criada` e `atualizada`, e o corpo `# <nome>`. "Criar esta nota" (um link para uma nota que não existe) manda `{ caminho, fm, corpo }`. Nome que já existe: 409. "Pedir ao Claude" na janela é um pedido `Guardar nota em <pasta>/: …` (Haiku). |
| Nova pasta | `POST /api/pasta` `{ pai, nome }`: a pasta nasce com um `CLAUDE.md` dentro (uma pasta existe enquanto tem um arquivo). |
| Mover e renomear | `POST /api/mover` `{ de, para }` (ou `{ de, pasta }`) e `POST /api/renomear` `{ c, nome }`. A ponte move no disco e **reescreve as `[[ligações]]` das outras notas** que apontavam para o que mudou de lugar (no texto, nas propriedades e no `de:` dos artefatos), com a mesma resolução do índice; devolve as notas reescritas, que a tela lê de novo. Movida para uma pasta (`{ de, pasta }`), uma nota não vai para a raiz do cofre. Os favoritos acompanham. Tudo entra num commit só, feito na hora. |
| Excluir e restaurar | `POST /api/excluir` `{ c }`: a nota (ou a pasta inteira) vai para `.lixeira/<id>/`, com um `indice.json` (o caminho, o tipo, quantas notas, quando); nada se apaga de verdade. O toast traz **Desfazer**. `GET /api/lixeira` lista; `POST /api/restaurar` `{ id }` devolve ao mesmo caminho (ou a um ao lado, `-2`, se ele foi ocupado). Os favoritos de quem saiu saem junto. |
| Favoritos | `POST /api/favoritos` `{ c, favorito }`, na chave `favoritos` de `.lifeos/preferencias.json` (a fatia `favoritos`): valem em qualquer navegador. |
| Ligações e menções | `GET /api/ligacoes?c=`: as de saída, as de volta e as quebradas, do texto e das propriedades do tipo link. As menções não ligadas são a busca pelos apelidos (`aliases`) da nota; **Ligar** grava a outra nota (`PUT /api/nota`), como sua. |
| Busca | `GET /api/busca?q=&tipo=&tag=&pasta=&de=&ate=&dominio=&gaveta=&limite=` (50 por padrão, até 500): FTS5 do SQLite no título, nas propriedades e no texto (o título pesa mais), sem acento, sem maiúscula e por prefixo, com `tag:` e `path:` no texto da busca e o filtro de domínio. Volta com o trecho e as linhas que casaram. Sem IA. |
| Histórico | `GET /api/historico?c=&limite=` é o `git log` do cofre (ou de uma nota) e `GET /api/historico/:commit` o diff. Um commit por execução do Claude (`"<skill> · execução #<id>"`, trailer `LifeOS-Execucao`), que a tela mostra como "Claude" e liga à execução; as suas mudanças vão agrupadas num commit `você: …` depois de 30 s sem mexer. O git é o do sistema, sem shell e nunca com `push`. Cada commit novo chega pelo SSE (`muda` com `recurso: "historico"`). |
| Mudanças de fora | O observador do cofre (`fs.watch`, pasta por pasta, ignorando `.git/`, `.lixeira/` e `node_modules/`) vê o que muda num editor, num `git pull` ou pelo Claude no terminal e emite `muda` `{ recurso: "nota", id, op, dado: { deFora: true } }`; a tela relê a nota e redesenha, sem recarregar. As escritas da própria ponte não voltam como "de fora". |
| Caixa de entrada | `GET /api/entrada` (as capturas, com a sugestão de destino de cada uma) e `POST /api/captura` `{ texto, origem?, formato?, anexos[] }`, que grava `entrada/AAAA-MM-DD-HHMMSS-<slug>.md` (`tipo: captura`). Aplicar um destino é tipo A, sem o Claude: `POST /api/entrada/:id/destino` `{ destino, alvo? }`. **tarefa** cria `tarefas/caixa-de-entrada/t-….md`; **registro** acrescenta `- DD/MM · texto` sob "Da caixa de entrada" na nota (ou uma linha `data,texto` num CSV); **rabisco** cria `ideias/<slug>.md` com `estagio: rabisco` e `nasceu_de`; **juntar** acrescenta o texto ao fim da nota, "(anotado em DD/MM)"; **descartar** só marca; uma **pasta** move a captura para lá. A captura fica em `entrada/` com `triada: true` e `destino` (menos quando vai para uma pasta). Já triada: 409. Destino na pasta de um app ou num caminho protegido é recusado. |
| Triar com o Claude (tipo B) | **Triar agora** é `/triar-entrada` (Haiku): as sugestões chegam como propostas `destino` (`mcp__lifeos__propor`) e nada muda sem você aceitar. **Triar tudo com as sugestões** pede `/triar-entrada` para aplicar todas e leva à entrega. |
| Triagem | `GET /api/triagem?estado=&tipo=` e `POST /api/triagem/:id` `{ acao: "aceitar" \| "recusar" \| "editar", dados? }` (editar guarda o seu ajuste e a proposta continua esperando). As propostas nascem de `mcp__lifeos__propor` (a skill `/triagem`, Sonnet, pelo botão ou pela rotina) e chegam pelo SSE (`recurso: "propostas"`). Aceitar escreve nas notas como você: **ligar** e **solta** escrevem a ligação na nota de Notas (um registro de app só é apontado); **nota_nova** cria `ideias/<slug>.md` com `estagio: permanente` (e marca a captura de origem como "virou nota permanente"); **duplicada** junta o texto da segunda na primeira ("Também anotei:"), passa as ligações para ela e manda a segunda para a Lixeira; **continuar** e **rever** não mudam nada (só abrem a nota); **evento** cria `agenda/eventos/<id>.md` na agenda local ou vira uma ação no conector. Já resolvida: 409. |
| Perguntar à memória (tipo B) | A pergunta é uma execução `/perguntar-memoria <pergunta>` (Sonnet); a resposta é a entrega dela, e as notas usadas são as `[[ligações]]` que ela cita. As perguntas ficam na ponte e voltam depois de recarregar. **Salvar como nota** é `POST /api/nota` em `ideias/`, com `tipo: resposta`, `estagio: rabisco` e `notas_usadas`. |
| Pedir ao Claude (numa nota) | Um pedido `"<o que pediu>: <caminho>"` com a nota no `contexto`; o resultado chega em Entregas. |
| Grafo 3D | `GET /api/grafo?estrutura=1\|0`: os nós e as ligações do índice (as `[[ligações]]` do texto e as propriedades do tipo link); com `estrutura`, cada nota também liga ao `CLAUDE.md` da pasta. A galáxia do Início é `GET /api/galaxia`. |
| A nota do dia | O arquivo `diario/AAAA-MM-DD.md`, o mesmo do Diário: editar à mão grava como qualquer nota. |
| Artefatos | A galeria, a página, as versões, vivo × retrato, a origem isolada, as ações tipo A e a prévia de Aprovações estão em §4.22, "Na ponte (o LifeOS real)". |
| A origem isolada | O HTML de cada artefato é servido por um segundo servidor da ponte, `http://127.0.0.1:7731` (`LIFEOS_PORTA_ARTEFATOS`), só leitura, sem cookie, token nem API, num `<iframe sandbox="allow-scripts">` sem `allow-same-origin`. A CSP dele só deixa sair para as CDNs do design system, e a do app só emoldura essa origem: o artefato não alcança a página, o cookie, a API nem outras notas. |

Sem a ponte, a Memória roda com os dados de exemplo e nada disto é chamado.
