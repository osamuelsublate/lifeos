# Navegação e chat: a casca do LifeOS

> Código: `casca/src/Casca.tsx` (topo, abas, trilha, menus, atalhos, fora do ar), `casca/src/chat/` (o chat), `casca/src/Captura.tsx`, `casca/src/onboarding/`, `casca/src/casca.css`. Tudo o que está aqui aparece em **todas** as telas. (Os nomes de arquivo mais abaixo, `assets/…`, são os da casca antiga, sem build, que a onda 7.5 tirou; o comportamento é o mesmo.)

## 1. O que é e para que serve

A **casca** é a moldura do app: o **cabeçalho** (marca, trilha, arrumar os widgets — só no Início —, notificações, tema, perfil), o **menu principal** (as abas das áreas) e o **chat flutuante do Claude**, embaixo, no centro. Ela também cuida do que não pertence a nenhuma tela: a captura rápida, os avisos (toasts), as janelas, os menus, os atalhos de teclado, os endereços antigos e o onboarding.

A casca não tem dados próprios. Ela lê a `loja` (o "banco" simulado) para os contadores e as notificações, e entrega às páginas um objeto `app` com as funções comuns (ver [arquitetura.md](arquitetura.md)).

Pela regra do produto: o que você clica na casca vale na hora (tipo **A**); o que você pede no chat vira trabalho do Claude e o resultado chega em **Entregas** (tipo **B**); os avisos do sino vêm, na maioria, de rotinas (tipo **C**).

## 2. Como chegar

A casca está sempre na tela. Os pontos de entrada:

| O quê | Onde | Teclado |
|---|---|---|
| Início | hexágono da marca, ou "LifeOS" na trilha | `g` `i` |
| Qualquer área | abas do menu principal | `g` + letra (ver [atalhos](#11-atalhos-de-teclado-globais)) |
| Chat com o Claude | barra embaixo, no centro (ou a bolinha, se minimizado) | `/` ou `Ctrl`+`K` (`⌘`+`K`) |
| Captura rápida | Memória → Caixa de entrada (o campo do topo) | `c` |
| Tour da página | perfil → "Boas-vindas e tour" → "Só o tour desta página" | `?` |
| Tour completo | perfil → "Tour completo" | — |
| Configurações | perfil → "Configurações" (não é aba) | — |

Parâmetros de endereço (antes do `#`): `index.html?semtour#/rota` pula as boas-vindas; `index.html?tour#/rota` abre o tour da página.

## 3. Anatomia

De cima para baixo, da esquerda para a direita:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ⬡  LifeOS / Área / item                         [▦] [🔔n] [☀/☾] (avatar)    │  cabeçalho (fixo no topo)
│ Início  Agenda n  Diário  E-mail n  Entregas n  Aprovações n  Memória n       │  menu principal
│ [apps fixados]  Apps  Claude n                                    [Mais ⌄]    │
├──────────────────────────────────────────────────────────────────────────────┤
│ (só na área Claude) Visão geral · Skills · Rotinas · Atividade · Insights     │  faixa interna
│                                                                              │
│                         conteúdo da página                                   │
│                                                                    [toasts]  │
│              ┌─ conversa (abre para cima) ─────────────────┐                 │
│              │ lista de skills / anexos                    │                 │
│              [+] [👁 tela ×] Pergunte ao Claude…  🎤 modelo / (➤) [−]         │  chat flutuante
└──────────────────────────────────────────────────────────────────────────────┘
                                                              (●) bolinha, se minimizado
```

- O cabeçalho (`<header id="topo">`) fica colado no topo ao rolar.
- O chat (`#chat`) é fixo, a 14 px do pé da janela, centralizado. Ele flutua por cima do conteúdo; as páginas deixam 96 px de respiro embaixo (as de altura cheia, como Memória, Agenda, Diário e E-mail, não).
- Os toasts aparecem no canto de baixo, à direita, acima da altura do chat.

---

## 4. O cabeçalho

### 4.1 A marca

O hexágono laranja à esquerda. É um link para `#/` (título "Início"). **Tipo A.**

### 4.2 A trilha (o caminho)

Mostra onde você está, no formato `LifeOS / área / item`.

| Parte | Leva para |
|---|---|
| `LifeOS` | `#/` (Início) |
| a área (ex.: `Entregas`) | a raiz da área (`#/entregas`) |
| nas sub-áreas do Claude: `Claude` e depois a sub-área (ex.: `Claude / Skills`) | `#/claude` e `#/skills` |
| o item aberto (o último, em negrito) | nada: é só texto |

Regras:

- O item vem do `titulo` da página (ex.: o nome da nota, da tarefa, do e-mail). Uma página pode redesenhar a trilha depois de montar (Entregas faz isso para mostrar o nome do resultado em vez do número).
- Um item com o mesmo nome da área não é repetido.
- O último item, se for longo, é cortado com reticências.
- No Início a trilha é só `LifeOS`. Em Configurações é `LifeOS / Configurações` (e nenhuma aba fica acesa, porque Configurações não é aba).
- Em endereço que não existe a trilha é só `LifeOS`.
- O título da aba do navegador segue a trilha, ao contrário: `item · Área · LifeOS`.
- **Tablet e celular (até 1012 px):** o `LifeOS` e a primeira barra somem quando há mais de um nível.
- O chat usa este mesmo caminho como "contexto da tela" (ver [6.2](#62-o-chip-de-contexto-da-tela)).

**Tipo A.**

### 4.3 O ícone de grade (Arrumar os widgets, só no Início)

Um botão-ícone igual aos outros do cabeçalho (`#btn-widgets`, dica "Arrumar os widgets"), à esquerda do sino. **Só aparece no Início** (`#/`); nas outras áreas e em endereço que não existe ele some. Clicar abre a janela "Widgets do Início", a mesma de sempre: marcar ou desmarcar os widgets e "Restaurar o arranjo original" (ver a documentação do Início, 7.2). Mudar de lugar e de tamanho continua sendo direto na grade. **Tipo A.**

O cabeçalho não tem mais o botão **+** (Criar) nem o **?**. Onde cada coisa ficou:

| Antes | Agora |
|---|---|
| **+** → Novo pedido ao Claude | o chat flutuante: `/` ou `Ctrl`+`K` |
| **+** → Capturar algo | tecla `c`, ou o campo de captura da Memória → Caixa de entrada |
| **+** → Nova skill / Nova rotina / Nova tarefa / Nova nota | a própria tela: Skills, Rotinas, Agenda (Tarefas), Memória |
| **+** → Novo artefato | Memória → Artefatos (o botão da galeria), ou o **+** do chat → Artefato |
| **+** → Novo app | Apps → "Novo app" (abre o chat com `/spec-plan`), ou pedir no chat |
| **?** (tour da página) | tecla `?`, ou perfil → "Boas-vindas e tour" → "Só o tour desta página" |

### 4.4 O sino (Notificações)

- O **número** sobre o sino conta as notificações não lidas. Sem nenhuma, o número some.
- Clicar abre o painel **Notificações** (340 px de largura) com as **6 mais recentes**. Cada linha tem: ícone (sino = não lida, ponto = já lida), o texto, há quanto tempo, e é um link.
- **Ao abrir o painel, todas ficam marcadas como lidas** (inclusive as que não couberam nas 6) e o número some. Não há botão "marcar como lida", nem "não lida", nem apagar.
- No pé: **Ver todas as entregas** → `#/entregas`. Não existe uma tela só de notificações.
- Sem notificações, o painel mostra só o título e o link do pé.

Para onde cada notificação leva:

| Quando aparece | Texto | Leva para |
|---|---|---|
| Um trabalho terminou | o título e o resumo do resultado | `#/entregas/<id>` |
| Um trabalho terminou depois do seu ok | "Feito: <o que foi aprovado>" e o título | `#/entregas/<id>` |
| Um trabalho de rotina (ou de revisão obrigatória) parou para aprovação | o título e "Falta o seu ok: …" | `#/aprovacoes/<id>` |
| Um trabalho falhou | o título e o resumo do problema | `#/entregas/<id>` |
| Avisos que já vêm nos dados de exemplo | texto livre | a rota gravada no aviso |

O aviso fala do **resultado**, e não de "a skill rodou". **Tipo A** (o painel) + **C/B** (quem gera os avisos é o trabalho do Claude). No protótipo isto é simulado: os avisos nascem da simulação da `loja`, uma vez por segundo.

Junto com a notificação, uma entrega nova também mostra um [toast](#8-toasts-avisos-rápidos).

### 4.5 O botão de tema (sol / lua)

- Troca entre **escuro** e **claro** na hora. No tema escuro o ícone é o sol ("Mudar para o tema claro"); no claro, a lua.
- A escolha fica em `localStorage`, na chave **`lifeos-tema`** (`claro` ou `escuro`).
- Antes de pintar a tela, o `index.html` lê essa chave; sem ela, usa o tema do sistema (`prefers-color-scheme`); se nem isso for possível, fica no escuro.
- A chave só é gravada **quando você escolhe** um tema. Enquanto não escolher, o app segue o tema do sistema a cada carga.
- Trocar o tema (por este botão, pelo menu do perfil ou em Configurações → Aparência) marca o passo "Troque o tema" dos Primeiros passos.

**Celular (até 640 px):** o botão some; use o item "Tema claro / Tema escuro" do menu do perfil. **Tipo A.**

### 4.6 O avatar e o menu do perfil

Clicar no avatar (o círculo laranja) abre o menu, com o título **você · plano Max**:

| Item | O que faz |
|---|---|
| **Uso do plano** | Vai para `#/insights`. |
| **Configurações** | Vai para `#/config`. É o único caminho pelo menu: Configurações não é aba. |
| **Conectores** | Vai para `#/config/conectores`. |
| **Tour completo** | Abre o mapa do [tour completo](#135-o-tour-completo). |
| — | (linha divisória) |
| **Tema claro** / **Tema escuro** | Troca o tema (o rótulo mostra o tema para o qual vai mudar), guarda a escolha e marca o passo "Troque o tema". |
| **Boas-vindas e tour** | Abre de novo a janela de [boas-vindas](#131-boas-vindas); o botão "Só o tour desta página" dela abre o tour da tela em que você está (o mesmo que a tecla `?`). |
| **Tutorial em página** | Abre `tutorial.html` em outra aba: os textos do tour com um print de cada tela. |

**Tipo A.**

---

## 5. O menu principal (abas)

### 5.1 As abas e os contadores

| Aba | Rota | O número conta | Cor do número |
|---|---|---|---|
| **Início** | `#/` | — | — |
| **Agenda** | `#/agenda` | tarefas ainda não feitas | cinza |
| **Diário** | `#/diario` | — | — |
| **E-mail** | `#/email` | e-mails do grupo "precisa de você" que ainda estão na caixa (não resolvidos nem arquivados) | cinza |
| **Entregas** | `#/entregas` | entregas não lidas | **laranja** |
| **Aprovações** | `#/aprovacoes` | execuções paradas esperando o seu ok | **laranja** |
| **Memória** | `#/memoria` | capturas da caixa de entrada ainda sem triagem | cinza |
| *(apps fixados)* | `#/apps/<id>` | — | — |
| **Apps** | `#/apps` | — | — |
| **Claude** | `#/claude` | execuções rodando ou na fila | cinza |

- Um contador em zero não aparece.
- Os contadores se atualizam sozinhos quando a `loja` muda (uma execução anda, uma tarefa é marcada), quando chega uma notificação, quando você captura algo e a cada troca de tela.
- A aba da área atual fica em negrito, com um traço laranja embaixo.
- **Configurações** não é aba: fica no menu do perfil. Dentro dela, nenhuma aba fica acesa.
- Ordem: primeiro o que é de uso diário, depois Apps (o que é só seu) e, por último, Claude (a máquina).

**Tipo A** (a navegação). Quem move os contadores é o trabalho do Claude (B e C).

### 5.2 A faixa interna da aba Claude

Nas rotas `claude`, `skills`, `rotinas`, `atividade` e `insights`, a casca desenha, acima da página, uma segunda linha de abas: **Visão geral · Skills · Rotinas · Atividade · Insights**. A aba **Claude** do menu principal fica acesa em todas elas. A trilha mostra `LifeOS / Claude / <sub-área>`.

### 5.3 Apps fixados

- Um app fixado ganha uma aba própria, **logo antes da aba Apps**, com o ícone e o nome dele.
- Quem fixa e desafixa é a tela **Apps** (ver a documentação de Apps). A casca só lê a lista.
- A lista fica em `localStorage`, chave **`lifeos-apps-fixados`** (lista de ids, ex.: `["financas"]`). Ids de apps que não existem mais são ignorados.
- Dentro de um app fixado (`#/apps/<id>` e o que vier abaixo), acende a **aba dele**, e não a aba Apps. Num app não fixado, acende Apps.
- As abas fixadas não têm contador.

### 5.4 O menu "Mais"

Quando as abas não cabem na largura:

1. A casca mostra o botão **Mais ⌄** no fim da linha.
2. Esconde as abas **de trás para a frente** (Claude, depois Apps, depois Memória…) até caber. A primeira aba (Início) nunca é escondida.
3. O **Mais** mostra um número: a **soma dos contadores** das abas escondidas (em cinza, mesmo que some contadores laranja). O número entra na conta da largura: se ele alargar o botão a ponto de não caber, mais uma aba é escondida.
4. O **Mais** fica **aceso** (negrito e traço laranja) quando a aba da área atual está entre as escondidas.
5. Clicar em **Mais** abre um menu, embaixo dele, com as abas escondidas: mesmo ícone, nome e contador; a da área atual em negrito. Clicar numa delas navega e fecha o menu.

A conta é refeita a cada mudança de largura. Larguras de referência (com os dados de exemplo): em 1440 px cabem todas; em 1012 px já saem Apps e Claude; em 400 px ficam Início e Agenda.

### 5.5 No celular e no tablet

| Largura | O que muda |
|---|---|
| até 1012 px | Margens menores; a trilha esconde o "LifeOS" inicial; o "Mais" costuma aparecer. |
| até 760 px | O chat encosta mais no pé (8 px); o seletor de modelo e a tecla `/` somem da barra; o chip de contexto mostra só o ícone e o ×. Na Agenda, o chat sobe para 64 px do pé, para não cobrir a barra de baixo dela. |
| até 640 px | Some o botão de tema do cabeçalho. Ficam: marca, trilha, o ícone de grade (só no Início), sino e avatar. |

---

## 6. O chat flutuante do Claude

### 6.1 O que é e onde fica

Uma barra arredondada, fixa embaixo e no centro, em todas as telas. É o único lugar para falar com o Claude: perguntar, pedir, rodar uma skill, mandar arquivo ou áudio. O Claude vê o LifeOS inteiro e, além disso, a tela em que você está.

- Largura: 520 px (ou a largura da janela menos 24 px). Com o cursor na barra ou com a conversa aberta, cresce para 720 px.
- Fica **por cima** do conteúdo e também por cima das janelas (modais). Só o tour e os toasts ficam acima dele.
- Partes da barra, da esquerda para a direita: **+** (anexar) · **chip de contexto** · **campo da mensagem** · **microfone** · **modelo** (só com o cursor na barra ou a conversa aberta) · **tecla `/`** (lembrete do atalho; some quando o cursor está na barra) · **Enviar** · **−** (minimizar).

Para pôr o cursor no chat: clique no campo, aperte `/` (fora de um campo de texto) ou `Ctrl`+`K` / `⌘`+`K` (em qualquer lugar). Atenção: `/` e `Ctrl`+`K` **limpam** o que estava escrito na barra.

### 6.2 O chip de contexto da tela

Diz o que vai junto com a mensagem.

| Estado | Aparência | Significa |
|---|---|---|
| **Ligado** (padrão) | olho + o nome da tela + × | O Claude vê esta tela **e** o LifeOS inteiro. |
| **Desligado** | globo + "LifeOS inteiro" | O Claude vê só o LifeOS inteiro, sem partir desta tela. |

- **Ligar e desligar:** clique no chip (em qualquer ponto dele, não só no ×).
- **De onde vem o texto:** da trilha. É `Área › item` (ex.: `Agenda › Hoje`, `Entregas › <nome do resultado>`). No Início é `Início`.
- **Volta a ligar sozinho** a cada troca de tela.
- Com a conversa aberta, o cabeçalho dela repete: "vendo <tela>" ou "vendo o LifeOS inteiro".
- Cada mensagem sua guarda o contexto do momento do envio: ele aparece em letras pequenas embaixo do balão, com um olho.
- No celular (até 760 px) o chip mostra só o olho e o ×.

O que o contexto muda na resposta (no protótipo):

- Num **pedido**, o Claude diz "olhando <tela>" e a execução ganha o título `<pedido> (sobre <tela>)`. Pedidos que começam com `/` (skills) não ganham esse sufixo.
- Numa **pergunta**, o Claude cita um trecho do que está aberto: os primeiros 220 caracteres do texto principal da tela, quando ela tem um (o documento de uma entrega, a nota de um artefato, a nota aberta na Memória, o texto do Diário, o detalhe de um item da Agenda, o resumo de um e-mail).

**Tipo A** (ligar/desligar) + **B** (o Claude usa).

### 6.3 O menu "+" (anexar)

Clicar no **+** abre um menu **para cima**:

| Item | O que faz |
|---|---|
| **Arquivos** | Abre o seletor de arquivos do sistema. Aceita `.pdf .txt .md .csv .doc .docx .xls .xlsx .ppt .pptx .json`. Pode escolher vários. |
| **Imagens** | Abre o seletor só para imagens (`image/*`). Pode escolher várias. |
| **Memória** | Abre a janela **Anexar uma nota da Memória**: digite o nome (o campo completa com as notas `.md` do cofre) e clique em **Anexar** ou aperte `Enter`. A nota vai para a faixa de anexos e a mensagem não é enviada: você ainda escreve o que quiser junto. Vale o caminho inteiro ou só o nome da nota. Nome que não existe: aviso "Escolha uma nota da lista." |
| **Artefato** | Abre a janela **Novo artefato** já com o texto que estava na barra (a barra é esvaziada). O pedido segue pela janela, e não pela conversa. |

Os anexos aparecem numa **faixa acima da barra**, um cartão por anexo: miniatura (imagem) ou ícone, nome, uma linha de informação (tamanho em KB/MB; o caminho da nota; "transcrito ao enviar" no áudio) e um **×** para tirar.

Regras:

- O tipo sai do arquivo: imagem (`image/*`), áudio (`audio/*`) ou arquivo (o resto).
- Não há limite de quantidade nem de tamanho no protótipo.
- Dá para enviar **só anexos**, sem texto: o balão mostra só os anexos.
- Ao enviar, o Claude mostra "lendo os anexos…" e a resposta começa dizendo o que fez com cada um ("li o arquivo…", "vi a imagem…", "li a nota…", "transcrevi o áudio…").

No protótipo isto é simulado: o arquivo não é lido nem enviado a lugar nenhum; só o nome, o tipo e o tamanho são usados.

### 6.4 Colar e arrastar arquivos

- **Colar** (`Ctrl`+`V`) com o cursor no campo: se a área de transferência tem arquivos (um print, uma imagem copiada, um arquivo), eles viram anexos. Texto colado continua sendo texto.
- **Arrastar** arquivos para **qualquer lugar da janela**: a barra do chat ganha uma borda tracejada laranja; ao soltar, os arquivos viram anexos. Se o chat estava minimizado, ele volta.

### 6.5 O microfone (áudio)

1. Clique no **microfone**. A barra troca o campo e o chip por: um ponto vermelho piscando, o tempo (`0:00`), uma onda e "gravando · envie quando terminar". O microfone vira um botão de pausa ("Parar sem enviar (para escrever algo junto)") e o foco vai para o **Enviar**.
2. Para **enviar durante a gravação**: aperte `Enter` (ou `Espaço`, ou clique em Enviar). A gravação para e o áudio vai junto na mesma mensagem.
3. Para **parar sem enviar**: clique de novo no microfone. O áudio vira um anexo ("Áudio m:ss · transcrito ao enviar") e o campo volta, para você escrever algo junto antes de enviar.
4. **Mensagem só de áudio:** o balão mostra só o anexo de áudio; o Claude responde começando por "transcrevi o áudio…".

No protótipo isto é simulado: o microfone do computador **não** é ligado, nada é gravado, e a "transcrição" é uma frase fixa. No produto, o Claude transcreve o áudio.

No celular a onda some (ficam o ponto, o tempo e o texto).

### 6.6 "/" lista as skills

Quando a mensagem **começa com `/`** e ainda não tem espaço, abre acima da barra a lista **Skills**, com a nota "rodam no <modelo>, o modelo escolhido aqui".

- **Filtro:** o que você digitar depois do `/` filtra pelo nome e pela descrição. Primeiro vêm as skills cujo nome começa com o que foi digitado; depois, as mais usadas.
- **Teclas:** `↑` `↓` escolhem · `Enter` ou `Tab` completam · `Esc` fecha a lista. Clicar numa skill também completa.
- **Completar** escreve o nome da skill e um espaço na barra. A mensagem **não é enviada**: você pode escrever mais (ex.: `/agendar dentista na terça`) e então apertar `Enter` de novo.
- Com a lista aberta, `Enter` sempre completa a skill em destaque (a primeira, se você não escolheu).
- Sem resultado: "Nenhuma skill com esse nome." Nesse caso `Enter` envia o texto como está, e ele é tratado como um pedido avulso.

É a única lista do chat: ele não navega entre páginas nem busca notas.

### 6.7 O seletor de modelo

O botão com o nome do modelo, ao lado do microfone. Cada clique passa para o próximo: **Sonnet 5.5 → Opus 5.5 → Haiku 5.5 → Fable 5.2 →** de volta ao Sonnet.

- Vale para o **próximo pedido** feito pelo chat. A execução criada guarda o modelo escolhido.
- Só aparece com o cursor na barra ou com a conversa aberta; no celular (até 760 px) não aparece.
- Não fica guardado: ao recarregar a página volta para o Sonnet 5.5.

### 6.8 Enviar

`Enter` no campo ou o botão laranja. Nada acontece se não houver texto, anexo nem gravação em curso.

O que acontece ao enviar:

1. O seu balão entra na conversa (texto, anexos e o contexto do momento).
2. O Claude mostra "pensando…" (0,7 s) ou "lendo os anexos…" (1,1 s).
3. A conversa abre acima da barra, a barra é limpa e os anexos saem da faixa.
4. Chega a resposta, de um dos dois tipos abaixo.

### 6.9 Como o Claude responde

O chat decide pelo **começo da mensagem**.

#### a) Pedido (começa com um verbo de ação, ou com `/`) → execução e entrega

Verbos reconhecidos como **primeira palavra** da mensagem (sem diferenciar maiúsculas): marque, marca, crie, cria, resuma, resume, planeje, planeja, responda, responde, faça, faz, mande, manda, agende, organize, organiza, escreva, escreve, pague, paga, compre, compra, guarde, lembre, traduza, revise, revisa, prepare, prepara, monte, monta, rode, roda, liste, lista, compare, compara, procure, procura, pesquise, pesquisa, aplique, aplica, mova, move, cancele, cancela. Ou qualquer mensagem que comece com `/` (é sempre uma skill).

O verbo tem que ser a **palavra inteira**, seguida de espaço, pontuação ou do fim da mensagem: "Crie uma lista" é pedido; "Criei uma nota ontem" é pergunta.

O que acontece:

1. Nasce uma **execução** na `loja` (aparece em Claude → Atividade; o contador da aba Claude sobe), com o modelo escolhido na barra.
2. O Claude responde: "Combinado. Estou fazendo **<pedido>**, olhando <tela>. Quando ficar pronto, o resultado chega em Entregas e eu aviso aqui."
3. Embaixo vem o cartão **Acompanhar o pedido** → `#/entregas/<id>` (a mesma página mostra "em preparo" e vira o resultado sozinha).
4. O passo "Faça um pedido ao Claude" dos Primeiros passos é marcado.

Se a primeira palavra é uma skill conhecida (ex.: `/planejar-semana`), a execução segue as etapas dela; senão, segue o fluxo genérico ("pedido avulso": ler contexto, planejar, executar, salvar na memória; 12 segundos simulados). No máximo duas execuções rodam ao mesmo tempo; as outras esperam na fila.

**Um pedido seu não para em Aprovações.** Se a skill tem uma etapa que pediria o seu ok (criar um evento, pagar, enviar), o pedido já é o ok: a etapa passa direto, e os registros dizem "o seu pedido já é o ok: seguiu sem passar por Aprovações". A exceção são os fluxos marcados para revisão obrigatória (hoje, publicar um artefato para fora do LifeOS), que param mesmo quando é você quem pede. A mesma skill, rodada por uma rotina, para e espera em Aprovações.

**Tipo B.** No protótipo isto é simulado: nada é enviado ao Claude; a `loja` anda uma etapa por segundo e publica uma entrega de exemplo.

#### b) Pergunta (qualquer outra mensagem) → resposta com dois botões

O Claude responde na conversa:

- "Olhando **<tela>**: “<trecho da tela>”" (ou "Olhando o LifeOS inteiro.", com o contexto desligado);
- "No geral: N entregas novas, N coisas esperam o seu ok e N tarefas abertas. Quer que eu faça algo com isso?";
- dois botões:

| Botão | O que faz |
|---|---|
| **Pesquisar e responder direito** | Envia, em seu nome, a mensagem "Pesquise e responda: <pergunta>". Como começa com um verbo, ela vira um **pedido**: nasce a execução, vem o "Combinado…" com o cartão "Acompanhar o pedido", e a resposta completa chega em Entregas (tipo B). |
| **Virar tarefa** | Cria uma tarefa com o texto da pergunta (para "depois", não feita), soma no contador da Agenda e responde "Virou tarefa na Agenda: **<texto>**." com link para `#/agenda/tarefas`. Vale na hora (tipo A). Clicar duas vezes cria duas tarefas. |

No protótipo isto é simulado: a resposta é montada no navegador com os contadores da `loja`; não há modelo por trás.

### 6.10 O aviso "Pronto"

Quando a entrega de um pedido **feito pelo chat** é publicada, o próprio chat avisa:

- entra na conversa: "**Pronto: <título do resultado>**. <resumo>" e o cartão **Abrir o resultado** → `#/entregas/<id>`;
- a conversa **abre sozinha**, em qualquer tela em que você esteja;
- se o chat está minimizado, a bolinha ganha um **ponto verde**.

A entrega é publicada quando o trabalho termina ou quando falha (o resultado é um "problema"). Nos fluxos de revisão obrigatória, também quando o trabalho para esperando o seu ok. Em paralelo, a casca mostra o toast do resultado e o sino ganha uma notificação (isso vale para qualquer entrega, não só as do chat).

### 6.11 Sugestões discutidas no chat (`app.discutir`)

Regra do produto: **Aprovações é só para o que uma rotina automática parou para revisão**. Uma sugestão que **você** aciona numa tela não vai para lá: ela vira conversa no chat e se resolve ali.

Como funciona:

1. Você clica, numa tela, num botão de sugestão (hoje, na Agenda: **Resolver com o Claude** num conflito, e remarcar um compromisso).
2. O chat abre (volta, se estava minimizado) com um balão seu dizendo o que foi pedido (ex.: "Resolver o conflito de hoje, 15:00") e a resposta do Claude: a explicação e a sugestão.
3. Embaixo da resposta vêm os **botões de ação** (ex.: **Aplicar** · **Pensar em outra saída**; **Mover** · **Outro horário**). O principal vem em laranja.
4. Ao clicar num botão: os botões daquela mensagem somem, entra um balão seu com o nome do botão, a ação roda na hora e o Claude confirma na conversa (ex.: "Pronto: … agora vai das 16:00 às 16:30.").
5. Em vez de clicar, você pode simplesmente responder escrevendo na barra.

Nada disso passa por Aprovações nem cria uma entrega. **Tipo B** na forma (o Claude propõe), **A** no efeito (o seu clique vale na hora). No protótipo isto é simulado: o texto e o efeito de cada botão são definidos pela página que chamou `app.discutir`.

### 6.12 O painel da conversa

Abre acima da barra quando há mensagens. Altura máxima: 56% da janela (até 520 px), com rolagem; rola sozinho para a última mensagem.

- **Cabeçalho:** ícone, "Claude", "vendo <tela>" e dois botões:
  - **Nova conversa** (+): apaga a conversa e fecha o painel. Pedidos em andamento continuam: quando ficarem prontos, o "Pronto" chega numa conversa nova.
  - **Recolher a conversa** (⌄): esconde o painel sem apagar nada.
- **Seus balões:** à direita; anexos em cima (miniaturas e etiquetas), o texto, e o contexto embaixo.
- **Balões do Claude:** à esquerda, com o avatar; podem ter cartões de link ("Acompanhar o pedido", "Abrir o resultado") e botões.
- **Reabrir depois de recolher:** clique no campo da mensagem, envie algo, ou clique na bolinha.
- **`Esc`** com o cursor no campo: fecha a lista de skills, se estiver aberta; senão, recolhe a conversa e tira o cursor do campo.

### 6.13 Minimizar para a bolinha e voltar

- **Minimizar:** o **−** no fim da barra. O chat some e aparece a **bolinha** do Claude (círculo laranja de 52 px) no canto de baixo, à direita.
- **Voltar:** clicar na bolinha (o chat volta, a conversa reabre se houver, e o cursor vai para o campo); ou `/` / `Ctrl`+`K`; ou qualquer coisa que precise do chat (um botão "Pedir algo" de uma tela, uma sugestão, arrastar um arquivo).
- **Ponto verde** na bolinha: chegou um "Pronto" com o chat minimizado. Some ao abrir.
- No celular a bolinha fica a 14 px da borda; na Agenda, mais alta (68 px).

### 6.14 O que fica guardado e a sessão da conversa

| O quê | Onde | Dura |
|---|---|---|
| Chat minimizado ou não | `localStorage`, chave **`lifeos-chat-min`** (`1` ou `0`) | entre visitas |
| A conversa (mensagens, botões) | memória da página | até recarregar ou clicar em "Nova conversa" |
| Anexos ainda não enviados | memória da página | até enviar, tirar ou recarregar |
| Modelo escolhido | memória da página | até recarregar (volta ao Sonnet 5.5) |
| Chip de contexto ligado/desligado | memória da página | até a próxima troca de tela (volta a ligado) |

A sessão: existe **uma conversa por vez**, a mesma em todas as telas. Trocar de tela não apaga nada; só muda o contexto das próximas mensagens. Recarregar a página apaga a conversa (as execuções criadas também, porque a `loja` renasce a cada carga). Não há histórico de conversas antigas.

### 6.15 Outras telas que usam o chat

Vários botões das páginas apenas põem um texto na barra do chat e o cursor nele (`app.abrirPaleta(texto)`): "Pedir algo" (Entregas, Claude, Atividade), "Rodar" numa skill (escreve `/nome `), perguntar sobre as finanças, "procure na memória: …", entre outros. Você completa e envia.

---

## 7. Captura rápida

Para guardar algo sem decidir onde vai.

**Como abrir:** tecla `c` (fora de um campo de texto). Só abre uma por vez. Sem teclado (no celular), capture pelo campo do topo de Memória → Caixa de entrada, que grava do mesmo jeito.

**A janela "Capturar":**

- subtítulo: "vai para a caixa de entrada; o Claude sugere o destino depois";
- um campo de texto de 4 linhas ("Uma ideia, um lembrete, um link, um gasto… escreva sem pensar onde guardar");
- no pé: a dica `Ctrl` `Enter` guarda · **Cancelar** · **Guardar**.

**Passo a passo:** aperte `c` → escreva → `Ctrl`+`Enter` (ou `⌘`+`Enter`, ou o botão Guardar).

**Resultado:**

- nasce uma nota em `entrada/` (o nome sai das seis primeiras palavras; se já existe, ganha um número), marcada como captura, ainda sem triagem; se o texto começa com `http`, o formato é "link";
- toast: "Guardado na caixa de entrada. **Abrir**" → `#/memoria/entrada`;
- o contador da aba **Memória** sobe.

Campo vazio: nada é guardado e o cursor volta ao campo. `Esc`, **Cancelar** ou um clique fora fecham sem guardar.

**Tipo A** (capturar) e depois **B/C** (o Claude sugere o destino; a triagem é na Memória). No protótipo a nota vive só na memória da página.

---

## 8. Toasts (avisos rápidos)

Pequenos cartões no canto de baixo, à direita (24 px da borda, 76 px do pé), com o ícone do Claude e um texto que pode ter links.

- Somem sozinhos: **3,2 segundos** por padrão; **6 segundos** no aviso de entrega pronta; 5 segundos no de tour pausado.
- Vários ao mesmo tempo se empilham. Não têm botão de fechar e não pausam ao passar o mouse.
- O toast da casca: quando uma entrega é publicada, "**<título do resultado>** **Abrir**" → `#/entregas/<id>` (não aparece se você já está nessa entrega).
- As páginas usam o mesmo componente (`app.toast`) para confirmar ações.

---

## 9. Janelas (modais)

Uma janela abre sobre um véu escuro, a 10% do topo, com 640 px de largura (760 px na variação grande, usada nas boas-vindas e no mapa do tour).

**Como fecham:**

| Jeito | Observação |
|---|---|
| Clicar no véu (fora da janela) | sempre |
| Um botão de fechar da janela (Cancelar, ×, "Explorar sozinho"…) | qualquer elemento marcado com `data-fechar` |
| `Esc` | sempre, mesmo com o foco fora da janela. Com mais de uma aberta, fecha **a de cima**; outro `Esc` fecha a seguinte. |

Outras regras: mais de uma janela pode ficar aberta ao mesmo tempo (uma sobre a outra); trocar de tela não fecha a janela; o chat continua visível e clicável por cima do véu; **com uma janela aberta os atalhos globais ficam quietos** (`/`, `Ctrl`+`K`, `?`, `c` e `g`+letra não fazem nada; só o `Esc` vale).

Janelas da casca: Capturar, Anexar uma nota da Memória, Novo artefato (vem da Memória), Boas-vindas, Mapa do tour completo, Fim do tour completo.

---

## 10. Menus suspensos

Um menu abre colado ao botão que o chamou (6 px abaixo; alinhado pela direita ou pela esquerda). Perto do pé da janela, abre para cima; se não couber de jeito nenhum, ocupa a altura da janela e rola.

**Como fecham:** clicar em qualquer item (link ou botão) · clicar fora · clicar de novo no mesmo botão · `Esc` · trocar de tela. Só existe **um menu aberto por vez**: abrir outro fecha o anterior.

Menus da casca: Notificações (sino), perfil (avatar), Mais (abas), anexar (**+** do chat). As páginas usam o mesmo componente (`app.menu`) para os menus "⋯".

---

## 11. Atalhos de teclado globais

Valem em qualquer tela. "Fora de um campo" = o foco não está num `input`, `textarea`, `select` nem num elemento editável.

**Com uma janela ou o tour aberto, nenhum destes atalhos age**, a não ser o `Esc`: ele fecha a janela de cima (ou o tour).

| Tecla | Onde vale | O que faz |
|---|---|---|
| `/` | fora de um campo | Põe o cursor no chat (traz de volta se minimizado; limpa a barra). |
| `Ctrl`+`K` / `⌘`+`K` | em qualquer lugar, inclusive dentro de um campo | O mesmo que `/`. |
| `?` | fora de um campo | Abre o tour da página. |
| `c` | fora de um campo, sem `Ctrl`/`⌘`/`Alt` | Abre a captura rápida. |
| `Esc` | em qualquer lugar | Fecha o menu aberto. (Também: fecha a janela com foco, o tour, a lista de skills, recolhe a conversa.) |
| `g` e depois uma letra (em até 1,2 s) | fora de um campo | Vai para uma área (tabela abaixo). |

`g` + letra:

| Teclas | Vai para | Teclas | Vai para |
|---|---|---|---|
| `g` `i` | Início | `g` `a` | Atividade |
| `g` `h` | Agenda | `g` `p` | Aprovações |
| `g` `g` | Agenda | `g` `s` | Skills |
| `g` `d` | Diário | `g` `r` | Rotinas |
| `g` `l` | E-mail | `g` `m` | Memória |
| `g` `e` | Entregas | `g` `c` | Claude |

Notas: `g` `c` vai para Claude (não abre a captura). Passado 1,2 s depois do `g`, a segunda tecla volta a valer sozinha. Não há atalho `g` para Apps, Insights nem Configurações.

Atalhos locais da casca:

| Onde | Teclas |
|---|---|
| Campo do chat | `Enter` envia (ou completa a skill em destaque) · `↑` `↓` percorrem as skills · `Tab` completa a skill · `Esc` fecha a lista ou recolhe a conversa |
| Gravando áudio | `Enter` ou `Espaço` (o foco está no Enviar) param e enviam |
| Captura | `Ctrl`+`Enter` / `⌘`+`Enter` guarda · `Esc` fecha |
| Anexar uma nota | `Enter` anexa |
| Tour | `→` ou `Enter` avança · `←` volta · `Esc` fecha (ou pausa o tour completo) |

---

## 12. Endereços: redirecionamentos e página não encontrada

O app usa o endereço depois do `#` (`index.html#/entregas/1040`). Endereços de versões anteriores continuam funcionando; a casca troca o endereço sem criar entrada no histórico do navegador:

| Endereço antigo | Vira |
|---|---|
| `#/hoje` | `#/agenda/hoje` |
| `#/hoje/<id>` | `#/agenda/item/<id>` |
| `#/apps/agenda` | `#/agenda/semana` |
| `#/apps/email` e `#/apps/email/<…>` | `#/email` e `#/email/<…>` |
| `#/apps/diario` e `#/apps/diario/<…>` | `#/diario` e `#/diario/<…>` |

Algumas páginas fazem os seus próprios redirecionamentos (ex.: `#/agenda` abre o calendário na última visão usada; `#/memoria/jardim` vai para `#/memoria/triagem`); eles estão na documentação de cada área.

**Página não encontrada:** um endereço que não casa com nenhuma rota mostra "Página não encontrada · Esse endereço não existe no LifeOS." e o botão **Voltar ao Início**. A trilha fica só com `LifeOS` e nenhuma aba acende.

A cada troca de tela: a página anterior é desmontada, o menu aberto fecha, a rolagem volta ao topo, o filtro de domínio (a "lente") é limpo se você mudou de área, e o chip de contexto do chat volta a ligar.

---

## 13. Onboarding

Resumo do que a casca oferece. O detalhe do roteiro está em [onboarding.md](onboarding.md).

### 13.1 Boas-vindas

- **Quando abre sozinha:** na primeira visita, 0,7 s depois de o app carregar, se o endereço não tiver `?semtour` nem `?tour`. "Primeira visita" = a chave **`lifeos-visto`** ainda não existe no `localStorage`; ela é gravada (`1`) quando a janela abre.
- **Abrir de novo:** perfil → "Boas-vindas e tour".
- **O que mostra:** as três peças (o front, os arquivos, o Claude Code), os três tipos A/B/C, e as duas regras: "O LifeOS é a fonte da verdade" (o resultado chega em Entregas) e a "Regra de ouro" (quando trabalha sozinho, numa rotina, o Claude nunca age fora do LifeOS sem o seu ok: para e espera em Aprovações; o que você mesmo pede ou clica vale na hora, e uma sugestão se resolve no chat).
- **Botões:** **Explorar sozinho** (fecha) · **Só o tour desta página** · **Fazer o tour completo (42 telas)** (continua de onde você parou, ou começa do início).

### 13.2 Os tipos A, B e C

Cada região do tour traz uma ou mais etiquetas:

| Tipo | Nome | Significa | Cor |
|---|---|---|---|
| **A** | Só o front | você mexe direto nos arquivos, sem IA e sem custo | cinza |
| **B** | Você pede, o Claude faz | um clique ou um pedido vira uma chamada ao Claude Code | laranja |
| **C** | O Claude faz sozinho | uma rotina agendada roda o Claude Code no horário | azul |

### 13.3 Primeiros passos

Um widget do Início com cinco passos que se marcam sozinhos quando você faz a coisa de verdade. O progresso fica na chave **`lifeos-passos`** (um objeto com um campo por passo feito).

| Passo | Marca quando | Botão "Fazer" |
|---|---|---|
| Faça um pedido ao Claude | um pedido é feito (pelo chat, por um artefato novo ou por um botão de pedir das telas) | põe o cursor no chat |
| Veja como um resultado foi feito | você abre uma execução em Atividade | abre uma execução |
| Aprove algo que espera você | você aprova algo | abre a primeira aprovação pendente |
| Troque o tema | você troca o tema (botão do cabeçalho, menu do perfil ou Configurações → Aparência) | troca o tema |
| Faça o tour de uma página | qualquer tour é aberto | abre o tour da página |

Tirar o widget do Início grava `fechado` na mesma chave. A anatomia do widget está na documentação do Início.

### 13.4 O tour de cada página

**Como abrir:** tecla `?` · `?tour` no endereço (abre 0,9 s depois da carga) · "Só o tour desta página" nas boas-vindas (perfil → Boas-vindas e tour) · "Fazer" no passo do tour.

**O que mostra:**

1. **Cartão de apresentação** (no centro, com a tela escurecida): "Agora vamos falar desta página", o nome e o resumo da tela, o endereço (`index.html#/rota`), o número de regiões e a lista numerada delas com as etiquetas de tipo. Botões: **Fechar** · **Tour completo** (abre o mapa) · **Começar →**.
2. **Uma região por vez:** a região fica iluminada, com uma moldura laranja, e o resto escurece. Ao lado, um cartão com: "Tela · n de N", o título, os tipos (com a explicação ao passar o mouse), **Você faz**, **O Claude faz**, **Como funciona por trás** (quando há) e **Experimente** (quando há), os pontos de progresso e os botões **←** e **Próximo →** (no último: **Pronto**).

**Teclas:** `→` ou `Enter` avança · `←` volta (da primeira região volta à apresentação) · `Esc` fecha. O **×** do cartão também fecha. Depois da última região o tour fecha sozinho.

**Regras:**

- Só entram as regiões que existem e estão visíveis **no momento em que o tour abre** (com tamanho, fora de um elemento escondido e sem `visibility: hidden`); as outras são puladas. Por isso o número de regiões muda com a largura e com o estado da tela.
- Se o elemento de uma região some no meio do tour (a tela mudou de estado), o tour segue para a próxima.
- A tela rola para pôr a região no centro. O cartão se posiciona embaixo, em cima, à direita ou à esquerda da região; se ela for grande demais, vai para o canto que menos a cobre. Tudo é recalculado ao rolar ou redimensionar.
- Enquanto o tour está aberto, a tela por baixo não recebe cliques e os atalhos globais ficam quietos.
- Abrir qualquer tour marca o passo "Faça o tour de uma página".

**Tipo A.** Os textos de cada tela vêm do campo `tour` da própria página.

### 13.5 O tour completo

Um roteiro por **42 telas**, na ordem do menu. A primeira é "O que aparece em todas as telas" (a casca: cabeçalho, menu principal e chat); depois vêm Início, Agenda, Diário, E-mail, Entregas, Aprovações, Memória, Apps, Claude e Configurações.

- **Como abrir:** boas-vindas → "Fazer o tour completo"; perfil → "Tour completo" (abre o mapa); ou o botão "Tour completo" na apresentação de qualquer tour.
- **O mapa:** uma janela com todas as telas por área, quantas já foram vistas, uma barra de progresso e a marca "você parou aqui". Clicar numa tela pula direto para ela. Pé: **Recomeçar do zero** · **Fechar** · **Continuar de onde parei** (ou **Começar**).
- **Durante o tour:** o cartão ganha uma faixa "Tour completo · tela k de 42 · <área>", um link **mapa** e uma barra. Na apresentação de cada tela: **←** (tela anterior) · **Pular esta tela** · **Começar →**. Na última região o botão vira **Próxima tela →** (na última tela: **Concluir o tour**). A casca troca de tela sozinha e abre o tour dela.
- **Pausar:** `Esc` ou o **×**. Aviso: "Tour completo pausado na tela k de 42. Para continuar: menu do perfil → Tour completo."
- **No fim:** a janela "Você viu o LifeOS inteiro", com **Ver o mapa** e **Começar a usar**.
- **O que fica guardado:** chave **`lifeos-tour-completo`**: a tela em que você parou, as telas já vistas e se chegou ao fim. Uma tela conta como vista quando você passa dela (terminando ou pulando).
- Uma tela sem tour, ou sem nenhuma região visível, é pulada sozinha.
- O primeiro capítulo, a casca, não pertence a nenhuma página: as regiões dele estão em `TOUR_CASCA`, no fim de `assets/app.js`, e são entregues ao motor por `definirTourDaCasca`. Ele roda no Início e tem **19 regiões**: 6 do cabeçalho (marca, trilha, arrumar os widgets, notificações, tema, perfil), 3 do menu principal (as abas, um app fixado, o "Mais") e 10 do chat (a barra, anexar, contexto, mensagem e skills, áudio, modelo, enviar, minimizar, a conversa, a bolinha). Quantas aparecem depende do estado: 15 numa tela larga com o chat em repouso; 16 com um app fixado; 14 em 400 px (somem criar e tema, entra o "Mais"); 9 com o chat minimizado (as do chat dão lugar à bolinha). O modelo e a conversa só entram com o chat em foco ou a conversa aberta.

### 13.6 Parâmetros e o que fica guardado

| Parâmetro | Efeito |
|---|---|
| `?semtour` | Não abre as boas-vindas (e não grava `lifeos-visto`). |
| `?tour` | Abre o tour da página 0,9 s depois da carga; também não abre as boas-vindas. |

| Chave | Guarda |
|---|---|
| `lifeos-visto` | `1` depois que as boas-vindas abriram uma vez |
| `lifeos-passos` | os Primeiros passos já feitos (e `fechado`, se o widget foi tirado) |
| `lifeos-tour-completo` | o progresso do tour completo |

---

## 14. Tabela-resumo

| Ação | Como fazer | Resultado |
|---|---|---|
| Voltar ao Início | clicar na marca ou em "LifeOS"; `g` `i` | abre `#/` |
| Subir um nível | clicar na área, na trilha | abre a raiz da área |
| Ir a uma área | clicar na aba; `g` + letra | abre a área |
| Ver abas que não couberam | clicar em **Mais** | menu com as abas escondidas |
| Escolher os widgets do Início | no Início, o ícone de grade do topo | janela Widgets do Início |
| Fazer um pedido | `/`, escrever começando por um verbo, `Enter` | execução criada; resultado em Entregas; "Pronto" no chat |
| Fazer uma pergunta | `/`, escrever, `Enter` | resposta na conversa, com "Pesquisar e responder direito" (vira pedido) e "Virar tarefa" |
| Rodar uma skill | `/`, escolher com `↑` `↓`, `Enter` para completar, `Enter` para enviar | execução da skill; resultado em Entregas |
| Trocar o modelo do pedido | clicar no nome do modelo, na barra | próximo modelo da lista |
| Tirar a tela do contexto | clicar no chip (olho) | chip vira "LifeOS inteiro" |
| Anexar arquivos ou imagens | **+** do chat → Arquivos / Imagens; colar; arrastar | cartões na faixa de anexos |
| Anexar uma nota | **+** do chat → Memória → nome → Anexar (ou `Enter`) | nota na faixa de anexos |
| Pedir um artefato | **+** do chat → Artefato (ou Memória → Artefatos → Novo artefato) | janela Novo artefato |
| Criar um app | Apps → Novo app | a entrevista do `/spec-plan`, no chat |
| Mandar um áudio | microfone → falar → `Enter` | mensagem com o áudio |
| Parar o áudio sem enviar | microfone de novo | áudio vira anexo; o campo volta |
| Resolver uma sugestão | botão da tela (ex.: "Resolver com o Claude") → botão no chat | ação aplicada na hora; confirmação na conversa |
| Recolher a conversa | **⌄** no cabeçalho dela; `Esc` no campo | painel some; a conversa fica |
| Começar outra conversa | **+** no cabeçalho da conversa | conversa apagada |
| Minimizar o chat | **−** | bolinha no canto |
| Trazer o chat de volta | bolinha; `/`; `Ctrl`+`K` | barra de volta |
| Capturar algo | `c` → escrever → `Ctrl`+`Enter` | nota em `entrada/`; contador da Memória sobe |
| Ver notificações | sino | painel; todas ficam lidas |
| Trocar o tema | sol/lua; perfil → Tema | tema trocado e guardado |
| Abrir Configurações | avatar → Configurações | `#/config` |
| Tour da página | tecla `?`; perfil → Boas-vindas e tour → Só o tour desta página | tour região por região |
| Tour completo | avatar → Tour completo | mapa das 42 telas |
| Rever as boas-vindas | avatar → Boas-vindas e tour | janela de boas-vindas |

## 15. Limites e incoerências conhecidas

Coisas que o código faz hoje e que podem surpreender:

- **`/` e `Ctrl`+`K` limpam a barra do chat.** Se havia um texto pela metade, ele se perde.
- **`Ctrl`+`K` vale dentro de qualquer campo** (uma nota, um e-mail em edição): o cursor sai de onde estava e vai para o chat.
- **Com a lista de skills aberta, `Enter` completa a skill em destaque**, que pode não ser a que você digitou por inteiro (a ordem é: nome que começa com o texto, depois as mais usadas). Para enviar, é preciso um segundo `Enter`.
- **"Virar tarefa" não some depois do clique:** clicar de novo cria outra tarefa igual.
- **O chip de contexto volta a ligar a cada troca de tela**, mesmo que você o tenha desligado.
- **O seletor de modelo fica invisível** com o chat em repouso e em telas de até 760 px; no celular não há como trocar o modelo.
- **Nada da conversa é guardado:** recarregar a página apaga as mensagens e as execuções criadas.
- **Sobras no código do chat:** o tipo de anexo "print" (com ícone e texto próprios) e um ramo que inicia a gravação pelo menu não têm item no menu **+**.
- **As janelas não prendem o foco:** com `Tab` dá para chegar aos controles da tela por baixo.

## 16. Ligações com outras telas e contexto no chat

**De onde se chega à casca:** de todas as telas. Os botões de "pedir" das páginas escrevem na barra do chat; as sugestões das páginas abrem a conversa.

**Para onde a casca leva:**

| De | Para |
|---|---|
| Marca, trilha, abas, `g` + letra | todas as áreas |
| Ícone de grade (só no Início) | janela Widgets do Início |
| Sino | uma entrega, uma aprovação, Insights; lista de Entregas |
| Avatar | Insights, Configurações, Conectores, tour completo, boas-vindas, `tutorial.html` |
| Chat (pedido) | `#/entregas/<id>` (acompanhar e abrir o resultado); a execução aparece em Atividade |
| Chat ("Virar tarefa") | `#/agenda/tarefas` |
| Captura | `#/memoria/entrada` |
| Toast de entrega | `#/entregas/<id>` |

**O que pode ser usado como contexto no chat flutuante:**

- **A tela atual** (o chip): o caminho `Área › item` e, nas telas com texto principal, um trecho dele.
- **O LifeOS inteiro** (sempre): as contagens de entregas novas, aprovações pendentes e tarefas abertas.
- **Anexos:** arquivos, imagens, notas da Memória e áudio.
- **Uma skill**, escolhida com `/`, e o **modelo** do pedido.
- **Uma sugestão de uma tela**, trazida por `app.discutir` com os seus botões.

## 17. Com a ponte ligada

Tudo acima descreve também o modo sem ponte (a página aberta por outro servidor), que segue igual ao protótipo. Com a
ponte (o `index.html` servido por ela, com a `meta lifeos-token`), muda o seguinte:

| Parte | Com a ponte |
|---|---|
| Abas e contadores | Vêm do cache da `loja`, hidratado por `GET /api/estado` e mantido pelo SSE `/api/eventos`. |
| Sino | Os avisos reais (`notificacoes`). Abrir marca como lidos (`POST /api/notificacoes/lidas`). O texto só aceita `<b>` e `<br>`; o resto é escapado. O pé oferece "Avisar também fora da aba" (Web Notifications). |
| Aviso do sistema | Com permissão, "entrega pronta" e "falta o seu ok" (tipos `entrega`, `problema`, `aprovacao`) aparecem fora da aba quando ela não está à vista, menos no horário de silêncio (`notificacoes.silencio` nas preferências: `{ inicio: "22:00", fim: "07:00" }`, `"22:00-07:00"` ou `["22:00", "07:00"]`; sem a chave, não há silêncio). |
| Captura | `POST /api/captura` (o aviso sai na hora; se a ponte recusar, um aviso de erro traz o texto de volta). |
| Apps fixados | Da chave `apps_fixados` de `.lifeos/preferencias.json`; quando a tela Apps fixa um app, a casca grava lá. |
| Primeira vez | Sem cofre escolhido (`GET /api/instalacao` com `configurado: false`), a casca abre o assistente da primeira vez (`assets/instalacao.js`) antes das boas-vindas: o Claude Code e o login (`GET /api/motor`), a pasta (padrão `~/lifeos`, ou a fixada por `LIFEOS_COFRE`), cofre vazio ou de demonstração, e os conectores para depois. **Criar o cofre** é `POST /api/instalacao` (tipo A); pronto, a página recarrega e as boas-vindas abrem. **Depois** fecha a janela e deixa o painel vazio. |
| Demonstração | Com o motor `simulado`, o cabeçalho mostra "Demonstração · motor simulado". |
| Fora do ar | Se a ponte não responde, um véu diz o comando (`npm run dev`) e tenta `GET /api/saude` a cada 3 s; quando ela volta, o cache é recarregado. |
| Chat | Cada envio é uma execução (`POST /api/execucoes`) com `tela`, `contexto` (os caminhos abertos), `anexos` (`POST /api/anexos`, em `entrada/anexos/AAAA-MM-DD/`, até 20 MB por arquivo) e `sessao`. O texto chega aos poucos pelo SSE da execução; as etapas aparecem resumidas; **Parar** cancela; o "Pronto" leva à entrega. A sessão é a da conversa: "Nova conversa" a descarta. A conversa fica em `localStorage` (`lifeos-chat-conversa`) e volta ao recarregar. Não há mais `VERBO` nem resposta montada no navegador. |
| Perguntas do Claude | O evento `pergunta` vira botões na conversa; a resposta vai por `POST /api/execucoes/:id/responder` (`{ pergunta: <id da pergunta>, respostas: { answers: { [pergunta]: rótulo } } }`). Escrever na barra e apertar Enter também responde. |
| Modelo | Os apelidos `sonnet`, `opus`, `haiku`, `fable` (o botão mostra Sonnet, Opus, Haiku, Fable). |
| Microfone | `assets/clientes/voz.js`: sem permissão (riscado), baixando o modelo (a % no botão e na faixa), gravando (o tempo e a onda com o nível), transcrevendo, erro. O texto transcrito entra na barra para revisar; nada é enviado sozinho. Esc descarta. |
| `app.discutir` | Cada ação é `{ rotulo, fn }` (tipo A: `fn` age direto e devolve o HTML da resposta, ou uma promessa dele) ou `{ rotulo, pedir: true \| 'texto' }` (tipo B: manda "Pode aplicar" ao Claude com `origem: 'sugestao'`, na sessão `sessao` da sugestão, ou com a sugestão junto no pedido). |
