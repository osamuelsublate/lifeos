# Agenda (calendário, tarefas, hábitos e foco)

> Fonte: `assets/paginas/agenda.js` (a tela inteira: as quatro vistas, os gestos, as janelas, os menus e o tour), `assets/paginas/agenda.css` (o desenho e o comportamento em tablet e celular), `assets/dados/agenda.js` (o modelo: tarefas, hábitos, eventos, agendas, repetição, conflitos, propostas, foco) e `assets/dados/dominios.js` (as listas, que são os domínios do LifeOS, e a paleta de cores). A casca (`assets/app.js`) fornece o menu suspenso, a janela, o aviso (toast) e o chat flutuante.

## 1. O que é e para que serve

A Agenda junta, numa tela só e na largura toda da janela, tudo o que acontece no tempo: o **Calendário** (no molde do Google Agenda), as **Tarefas** (no molde dos apps de tarefas), os **Hábitos** e o **Foco** (pomodoro e cronômetro). Um trilho de ícones à esquerda troca entre as quatro vistas.

Quase tudo aqui é do tipo **A** (só o front: você mexe direto, sem IA). É do tipo **B** (você pede, o Claude faz) o que sai dos botões "Pedir ao Claude", "Resolver com o Claude", "Propor outro horário" e "Mostrar no Google Agenda". É do tipo **C** (o Claude faz sozinho) o que uma rotina deixa aqui: as propostas tracejadas do calendário e as tarefas criadas por rotinas.

Três regras do modelo valem para a área toda:

- **Evento mora numa agenda; tarefa mora numa lista de tarefas.** São conjuntos separados. A cor do evento vem da agenda; a cor da tarefa vem da lista.
- **O que você muda vale na hora.** Arrastar, esticar, editar, criar e excluir no calendário não passam por Aprovações. Só espera o seu ok o que uma **rotina** do Claude (ou uma tarefa delegada a ele) quer fazer fora do LifeOS.
- **Uma sugestão acionada na tela vira conversa no chat flutuante** e se resolve ali, com botões.

No protótipo, "hoje" é sempre **quinta-feira, 26 de novembro de 2026** (o calendário de exemplo é fixo). Só a linha do "agora" e o relógio do Foco usam a hora real do computador.

## 2. Como chegar

### 2.1 Rotas

| Rota | O que abre | Título da página |
|---|---|---|
| `#/agenda` | redireciona para o Calendário, na **última visão usada** (mês, semana ou dia) | Calendário |
| `#/agenda/calendario` | Calendário, visão **Mês** | Calendário |
| `#/agenda/semana` | Calendário, visão **Semana** | Semana |
| `#/agenda/dia/:data` | Calendário, visão **Dia** na data dada (`AAAA-MM-DD`; data inválida cai em hoje) | a data |
| `#/agenda/dia` | redireciona para `agenda/dia/<hoje>` | Dia |
| `#/agenda/hoje` | Tarefas, lista **Hoje** | Hoje |
| `#/agenda/tarefas` | Tarefas, lista **Todas** | Todas |
| `#/agenda/lista/:id` | Tarefas, uma lista: `amanha`, `semana`, `entrada`, `feitas`, o id de uma lista sua (ex.: `trabalho`) ou `tag-<nome>` | o nome da lista |
| `#/agenda/item/:id` | Tarefas com o **detalhe** de um item aberto. Id numérico: a tarefa. Id `e-…`: o compromisso, resumido (ele se edita no calendário). Id `h-…`: abre a vista Hábitos com aquele hábito escolhido | o título do item |
| `#/agenda/habitos` | Hábitos | Hábitos |
| `#/agenda/habito/:id` | Hábitos com o hábito escolhido (no celular, o painel dele abre como folha) | Hábitos › nome |
| `#/agenda/foco` | Foco | Foco |

Endereços antigos continuam valendo: `#/hoje` vira `agenda/hoje`, `#/hoje/:id` vira `agenda/item/:id` e `#/apps/agenda` vira `agenda/semana`.

### 2.2 Menu, atalhos e links

| Caminho | Como |
|---|---|
| Aba | **Agenda**, no cabeçalho. O número ao lado é o total de tarefas não concluídas |
| Teclado | `g` e depois `h` (ou `g` e depois `g`), fora de campos de texto |
| Menu **+** do cabeçalho | "Nova tarefa" abre `agenda/tarefas` |
| Início | o widget "Hoje na Agenda" abre `agenda/hoje`, e cada item dele abre `agenda/item/:id`; o widget "Hábitos" abre `agenda/habitos` |
| E-mail | os links "Tarefa: …", "Conflito na agenda: …" e "… na agenda" de um e-mail abrem `agenda/tarefas`, `agenda/semana` ou `agenda` |
| Memória | as pastas `hoje`, `agenda` e `habitos` apontam para `agenda/tarefas`, `agenda/semana` e `agenda/habitos` |
| Chat flutuante | "Virar tarefa" responde com um link para `agenda/tarefas` |
| Tour | `?` abre o tour da vista aberta; `index.html?tour#/agenda/semana` abre direto |

Atalhos que valem dentro da Agenda:

| Tecla | Onde | O que faz |
|---|---|---|
| `Enter` | adição rápida | cria a tarefa |
| `Enter` | título da tarefa, texto de subtarefa | salva e sai do campo |
| `Enter` | "+ Adicionar subtarefa", campo de tag | adiciona |
| `Esc` | seletor de data aberto | fecha o seletor |
| `Enter` ou `Espaço` | cartão do calendário com o foco do teclado (chega-se com `Tab`) | abre a janela do cartão |
| `Enter` | janela do cartão (fora de área de texto, seletor e botão) | salva; no campo de pessoas, primeiro adiciona a pessoa |
| `Esc` | qualquer janela | fecha sem salvar |
| `/` ou `Ctrl/Cmd + K` | qualquer lugar fora de um campo | põe o cursor no chat flutuante |

## 3. Anatomia da tela

A página ocupa a largura toda e a altura que sobra abaixo do cabeçalho (mínimo de 460 px). Ela é uma grade de colunas, da esquerda para a direita:

| Coluna | Largura | Onde aparece |
|---|---|---|
| **Trilho** de ícones | 52 px | nas quatro vistas |
| **Lateral** | 248 px (220 px em telas de até 1280 px) | Tarefas e Calendário |
| **Centro** | o que sobra | nas quatro vistas |
| **Detalhe** | 400 px (360 px em telas de até 1280 px) | Tarefas, Hábitos e Foco. O Calendário não tem coluna de detalhe: o cartão abre numa janela |

O que cada vista põe em cada coluna:

| Vista | Lateral | Centro | Detalhe |
|---|---|---|---|
| Calendário | mês pequeno · Sem data · Agendas de eventos · Listas de tarefas (com "Hábitos com horário" e a legenda) · Conflitos | barra (recolher, título, Criar, ←, Hoje, →, Mês/Semana/Dia) e a grade do mês, da semana ou do dia | não tem |
| Tarefas | listas inteligentes · Listas · Tags · Concluídas | cabeçalho da lista (recolher, nome, contagem, ⋯) · adição rápida · os grupos de tarefas | a tarefa aberta, ou a dica "Clique numa tarefa…" |
| Hábitos | não tem | cabeçalho (contador de hoje, "Novo hábito") · a grade da semana | os números do hábito escolhido |
| Foco | não tem | cabeçalho (Pomo / Cronômetro) · a tarefa · o relógio · os botões · o lembrete | "Resumo": os números e o registro de hoje |

O chat flutuante fica embaixo, no centro, por cima de tudo, como em todas as telas.

## 4. O que as quatro vistas compartilham

### 4.1 O trilho de ícones (tipo A)

Quatro ícones, nesta ordem, cada um com o nome no `title`:

| Ícone | Leva para | Selo |
|---|---|---|
| **Calendário** | a última visão usada: `agenda/calendario`, `agenda/semana` ou `agenda/dia/<hoje>` | não tem |
| **Tarefas** | a lista em que você estava (na primeira vez, Hoje) | quantas tarefas estão abertas em **Hoje** (inclui as atrasadas) |
| **Hábitos** | `agenda/habitos` | quantos hábitos de hoje faltam marcar (os semanais não contam) |
| **Foco** | `agenda/foco` | um ponto (•) enquanto uma sessão está rodando |

O ícone da vista aberta fica destacado. A aba **Agenda** do cabeçalho abre sempre no primeiro item do trilho, o Calendário.

**A última visão do calendário.** Cada vez que você abre Mês, Semana ou Dia, a escolha é gravada. Ao voltar para a Agenda (ou recarregar a página), é essa visão que abre. Se a última foi Dia, abre no dia de hoje. Sem nada gravado, abre no Mês.

### 4.2 Recolher a lateral (tipo A)

O botão de três riscos, no começo do cabeçalho de Tarefas e da barra do Calendário (`title` "Mostrar ou esconder as listas" / "Mostrar ou esconder a lateral").

- **Computador e tablet:** esconde ou mostra a lateral. A escolha vale para Tarefas e Calendário ao mesmo tempo e dura enquanto a página estiver aberta (não fica gravada).
- **Celular (até 760 px):** abre a lateral como **gaveta** por cima da tela. Um toque no fundo escurecido, ou em qualquer link, fecha.

Hábitos e Foco não têm lateral nem esse botão.

### 4.3 O que sobrevive à troca de vista

Enquanto a página não for recarregada, a Agenda lembra: a lista de tarefas aberta, o agrupamento, se as concluídas estão à mostra, os grupos recolhidos, a posição da rolagem da lista, se a lateral está recolhida, a data do calendário, as agendas e listas desmarcadas, o "Hábitos com horário", o hábito escolhido e a sessão de foco (que continua contando em qualquer tela).

### 4.4 Evento, tarefa, hábito e proposta

| Coisa | Onde mora | Cor | Quem cria | Como aparece no calendário |
|---|---|---|---|---|
| **Evento** | numa **agenda** de eventos | a da agenda | você (vale na hora) ou uma rotina do Claude (como proposta) | cartão com o fundo colorido |
| **Tarefa** | numa **lista** de tarefas (ou na Caixa de entrada, sem lista) | a da lista | você, ou uma rotina do Claude | com dia: na linha "dia todo" e no mês; com horário: cartão só com o contorno e a bolinha de concluir |
| **Hábito** | numa lista | a da lista | você | só se "Hábitos com horário" estiver marcado: cartão apagado, que não se arrasta nem se edita ali |
| **Proposta do Claude** | numa agenda | a da agenda | uma rotina (planejar a semana, agendar) | cartão **tracejado** até ser aprovada e criada; depois, um evento comum |

## 5. Calendário

Rotas `agenda/calendario` (Mês), `agenda/semana` (Semana) e `agenda/dia/:data` (Dia). Funciona no molde do Google Agenda.

### 5.1 A barra (tipo A)

Da esquerda para a direita:

| Controle | O que faz |
|---|---|
| Recolher a lateral | ver 4.2 |
| **Título** | o que está na tela. Mês: "Novembro de 2026". Semana: "23 – 29 nov". Dia: "Quinta, 26 de novembro" |
| **Criar** | abre a janela do cartão para um item novo de 1 hora, na próxima meia hora cheia depois de agora (no máximo 22:00). O dia é hoje; na visão Dia, é o dia aberto |
| **←** (Anterior) | volta um mês, uma semana ou um dia, conforme a visão |
| **Hoje** | volta para a data de hoje |
| **→** (Próximo) | avança um mês, uma semana ou um dia |
| **Mês / Semana / Dia** | troca a visão. Dia abre a data em que o calendário está |

No Mês, as setas levam ao dia 1 do mês vizinho. Na visão Dia, andar muda o endereço (`agenda/dia/<data>`).

### 5.2 A visão Mês (tipo A)

- Uma linha com os dias da semana (seg a dom) e uma grade com as semanas do mês (de 4 a 6 linhas). Os dias de outro mês ficam acinzentados; hoje tem o número num círculo.
- Cada dia mostra **até 4 cartões**: primeiro os eventos (por horário), depois as tarefas, depois os hábitos (se ligados). Havendo mais, aparece **"+N mais"**, que abre a visão Dia.
- **Cartão de evento:** a hora em negrito e o nome, com o fundo na cor da agenda. **Cartão de tarefa:** a bolinha de concluir, a hora (se tiver) e o texto, sem fundo. **Cartão de hábito:** a chama e o nome, apagado, sem clique.
- **Barrinha dos hábitos:** ao lado do número do dia, até hoje, uma barrinha mostra quanto dos hábitos daquele dia foi feito (o `title` diz "N de 6 hábitos").

Como fazer:

| Para | Faça |
|---|---|
| Criar um cartão num dia | clique no espaço vazio do dia. A janela abre das 09:00 às 10:00 daquele dia |
| Abrir um dia | clique no número do dia, ou em "+N mais" |
| Editar um cartão | clique nele: abre a janela do cartão |
| Mudar um cartão de dia | arraste-o e solte em outro dia. O evento mantém o horário; a tarefa ganha a data |
| Concluir uma tarefa | clique na bolinha dela |
| Dar data a uma tarefa | arraste-a de "Sem data" (na lateral) e solte num dia |

Enquanto você arrasta, o dia em que o cartão vai cair fica destacado.

### 5.3 As visões Semana e Dia: a grade de horas (tipo A)

De cima para baixo:

1. **O cabeçalho dos dias.** Semana: sete colunas, de segunda a domingo. Dia: uma coluna. Hoje fica num círculo. Clicar num dia abre a visão Dia dele.
2. **A linha "dia todo".** Guarda as tarefas que têm dia mas não têm horário. Eventos nunca ficam aqui.
3. **A grade de horas.** Vai das **07:00 às 23:00**, com 48 px por hora, e rola por dentro. Ao abrir, a rolagem para umas 2 horas antes da hora atual. Itens que ficam inteiramente fora dessa faixa não aparecem na grade.
4. **A linha do agora.** Uma linha vermelha com uma bolinha, só na coluna de hoje. Usa a hora real entre 07:30 e 21:30; fora disso, fica parada em 10:40.

Os cartões da grade:

- Mostram o título e, embaixo, "início–fim". Cartão de menos de 45 minutos fica numa linha só.
- Cartões que se sobrepõem dividem a largura da coluna, lado a lado.
- Ícones pequenos ao lado do horário: **repete**, **tem link**, **tem pessoas**, **tem anexo**.
- Evento: fundo na cor da agenda. Tarefa: fundo branco, contorno na cor da lista e a bolinha de concluir. Proposta do Claude: tracejada, com "· falta o seu ok" enquanto espera; depois de aprovada e criada, fica como um evento comum. Conflito: contorno vermelho por dentro. Tarefa concluída: título riscado. Hábito: apagado.
- O `title` do cartão diz o nome, o tipo (evento, tarefa, hábito, proposta do Claude) e, quando repete, a regra por extenso.

**Tudo encaixa de 15 em 15 minutos.**

| Gesto | Como fazer | Resultado e limites |
|---|---|---|
| **Abrir** | clique no cartão (ou `Tab` até ele e `Enter` / `Espaço`) | abre a janela do cartão |
| **Mover** | segure o cartão e arraste para outra hora ou outra coluna | muda dia e horário e mantém a duração. Não sai da faixa 07:00–23:00 |
| **Esticar** | passe o mouse no cartão: aparece uma alça na borda de baixo. Arraste a alça | muda o fim. Mínimo de 15 minutos; máximo até 23:00 |
| **Criar com um clique** | clique num espaço vazio da coluna | abre a janela com 1 hora, começando na meia hora em que você clicou |
| **Criar arrastando** | clique num espaço vazio e arraste para baixo (ou para cima) | desenha a duração (mínimo de 30 minutos) e, ao soltar, abre a janela |
| **Concluir** | clique na bolinha da tarefa | conclui ou reabre, sem abrir a janela |
| **Dar horário a uma tarefa** | arraste-a de "Sem data" ou da linha "dia todo" e solte na coluna | ela ganha o dia e um bloco de 1 hora (ou a duração que já tinha), encaixado de 30 em 30 minutos |
| **Dar só o dia** | arraste a tarefa e solte na linha "dia todo" | ela ganha a data, sem horário |

Durante o arrasto aparece um cartão "fantasma" com o novo horário, e o original fica apagado. Um movimento de menos de 5 px conta como clique. Ao soltar, um aviso confirma: "**Título**: amanhã, 10:00–11:00", com "(a série inteira)" quando o evento repete e "· sincronizado com o Google Agenda" quando é evento.

Com o dedo (tela de toque), os gestos de mover, esticar e criar na grade não funcionam: toque no cartão para abrir a janela e use o botão **Criar**.

Hábitos na grade não se movem, não se esticam e não abrem janela.

### 5.4 A janela do cartão (tipo A)

Abre ao clicar num cartão, ao criar (botão Criar, clique ou arrasto no vazio, clique num dia do mês) e ao clicar numa tarefa de "Sem data". Tem até 560 px de largura e rola por dentro.

**Cabeçalho.** O tipo e a origem: "Novo evento" ou "Evento" com o rótulo **Google Agenda** (ou **proposto pelo Claude**, numa proposta); "Nova tarefa" ou "Tarefa" com o rótulo **LifeOS**. À direita, o × de fechar.

**Tipo (só ao criar).** Dois botões: **Evento** e **Tarefa**. Trocar mostra os campos de um ou de outro. Num cartão que já existe, o tipo não muda.

**Campos comuns:**

| Campo | Como funciona |
|---|---|
| **Título** | "Adicionar título". Obrigatório: sem ele, o aviso é "Dê um título para salvar." |
| **Dia** | seletor de data |
| **Começa / Termina** | seletores de hora, de 15 em 15 minutos. O fim tem de ser depois do começo ("O fim precisa ser depois do começo."). Sem fim, o evento ganha 1 hora e a tarefa, 30 minutos. Num evento, mudar o começo empurra o fim junto, mantendo a duração (até 23:45) |
| **Anexos** | "Anexar arquivo" abre o seletor de arquivos (vários de uma vez). Cada anexo vira uma ficha com nome e tamanho, e um × para tirar. No protótipo isto é simulado: só o nome, o tamanho e o tipo ficam guardados; o arquivo não é enviado |

**Campos de evento:**

| Campo | Como funciona |
|---|---|
| **Repetição** | ver 5.5 |
| **Agenda** | em qual agenda o evento mora (a cor vem dela; a bolinha ao lado mostra). Evento novo começa em "Pessoal" |
| **Pessoas** | escreva um nome ou e-mail e dê `Enter`. Vários de uma vez, separados por vírgula ou ponto e vírgula. Cada pessoa vira uma ficha com × para tirar. Nomes repetidos são ignorados. O que estiver escrito no campo entra ao salvar |
| **Link** | "Adicionar link (videochamada, documento)". Quando o texto começa com `http://` ou `https://`, aparece o botão **Abrir**, que abre o link em outra aba |
| **Local** | texto livre |
| **Descrição** | texto livre, em várias linhas |

Um evento precisa de dia e de horário ("Um evento precisa de dia e de horário.").

**Campos de tarefa:**

| Campo | Como funciona |
|---|---|
| **Lista** | "Caixa de entrada (sem lista)" ou uma das suas listas. A cor vem dela |
| **Prioridade** | Sem prioridade, Baixa, Média ou Alta |
| **Concluída** | caixa de marcar; só numa tarefa que já existe |
| **Abrir nas Tarefas** | link para `agenda/item/:id`, onde ficam subtarefas, descrição e "Pedir ao Claude"; só numa tarefa que já existe |

Numa tarefa, dia e horário são opcionais: sem dia, ela fica em "Sem data".

**Blocos que aparecem conforme o cartão:**

- A **nota do Claude** sobre o evento, quando existe.
- O **conflito** em que o evento está, com o botão "Resolver com o Claude" (ver 5.9).
- **Proposta do Claude**: o estado e, enquanto espera, "Revisar" e "Aprovar" (ver 5.10).
- A linha de rodapé. Evento: "Sincronizado com o Google Agenda: o que você muda aqui muda lá." (mais "Este evento se repete: a mudança vale para a série inteira." quando repete). Tarefa: "Tarefa do LifeOS: entra no calendário quando tem dia; com horário, vira um bloco na grade."

**Botões do rodapé:**

| Botão | O que faz |
|---|---|
| **Excluir** (só em cartão que já existe) | Evento: sai do calendário, e o aviso "Evento … excluído (a série inteira) do Google Agenda" traz **Desfazer** por 6 segundos. Tarefa: é **descartada**, não apagada; fica em Concluídas → Descartadas e volta por ⋯ → Restaurar no detalhe dela (o aviso "Tarefa … excluída." não tem Desfazer) |
| **Cancelar** | fecha sem salvar. O ×, `Esc` e um clique fora da janela fazem o mesmo |
| **Criar** / **Salvar** | grava, fecha e mostra o aviso com o novo dia e horário |

No protótipo isto é simulado: o evento criado ou editado fica só na memória da página, marcado como vindo do Google Agenda. No produto real, a gravação iria pelo conector do Google Agenda.

### 5.5 Repetição e séries (tipo A)

Só eventos têm esta repetição (a repetição de tarefa é outra, mais simples: ver 6.9).

**Opções prontas** (mudam conforme o dia escolhido):

- Não se repete
- Todo dia
- Dias úteis (segunda a sexta)
- Toda semana, *no dia da semana do evento*
- Todo mês, *no dia N*
- Todo ano, *em N de mês*
- **Personalizar…**

**Personalizar…** abre três linhas:

| Linha | Opções |
|---|---|
| **Repetir a cada** | um número de 1 a 99 e a unidade: dia(s), semana(s), mês(es), ano(s) |
| **Nos dias** (só com semana) | sete botões, S T Q Q S S D. Clique para ligar e desligar; pelo menos um fica ligado |
| **Termina** | nunca · em uma data (abre um seletor de data; padrão: 28 dias depois) · depois de N vezes (de 1 a 365; padrão: 10) |

Regras da série:

- Uma série é **um evento só**. **Mover uma ocorrência move a série inteira**: os dias da semana e a data de término andam junto. Esticar, editar e excluir também valem para todas as ocorrências.
- Ao abrir qualquer ocorrência, a janela mostra no campo Dia **o primeiro dia da série**, e não o dia em que você clicou.
- O ícone de repetição aparece no cartão, e a regra por extenso aparece no `title` (ex.: "toda semana, ter, qui, até 30 dez").

### 5.6 A lateral: o mês pequeno (tipo A)

- Mostra o mês da data em que o calendário está, com as letras dos dias da semana.
- **Clique num dia** para levar o calendário até ele. O dia escolhido fica marcado; hoje fica em destaque.
- **As setas** trocam o mês e levam o calendário para o dia 1 dele.
- **O ponto** embaixo de um número avisa que o dia tem um evento (no dia em que ele começa) ou uma tarefa aberta.

### 5.7 A lateral: "Sem data" (tipo A)

A lista das tarefas abertas que ainda não têm dia, com o total no título e a dica "Arraste para um dia ou um horário."

- **Arraste** uma tarefa para um dia do mês ou para a linha "dia todo": ela ganha a data. Arraste para a grade de horas: ganha a data e 1 hora.
- **Clique** numa tarefa: abre a janela dela.
- O quadradinho ao lado mostra a prioridade pela cor.

### 5.8 A lateral: agendas, listas, hábitos e a legenda (tipo A)

**Agendas de eventos.** Uma linha por agenda, com uma caixa de marcar e uma bolinha na cor dela.

- **Desmarque** uma agenda para esconder os eventos dela no calendário.
- **+** abre "Nova agenda de eventos": nome e cor (uma paleta de 9 cores; a janela já sugere uma que nenhuma agenda usa). `Enter` ou "Criar a agenda" salva. Nome repetido é recusado: "Já existe uma agenda chamada …".
- **A bolinha** abre a paleta: escolher uma cor muda a agenda e todos os eventos dela.
- Não há, na tela, como renomear ou apagar uma agenda.

**Listas de tarefas.** Uma linha por lista, igual às agendas.

- **Desmarque** uma lista para esconder as tarefas (e os hábitos) dela no calendário. Tarefas da Caixa de entrada, sem lista, aparecem sempre.
- **A bolinha** muda a cor da lista em todo o LifeOS.
- Criar, renomear e arquivar listas é na vista Tarefas (ver 6.3).

**Hábitos com horário.** Uma caixa de marcar, que começa desmarcada. Marcada, os hábitos que têm hora aparecem na grade (e no mês), apagados.

**A legenda.** Três amostras: **Evento** (fundo colorido), **Tarefa** (só o contorno) e **Proposta do Claude** (tracejada, enquanto não é aprovada).

### 5.9 Conflitos (tipos A e B)

A última seção da lateral lista onde dois compromissos se sobrepõem. O número no título é quantos faltam resolver. Cada conflito mostra quando acontece, os dois compromissos e a sugestão do Claude. No calendário, os dois cartões ganham um contorno vermelho.

**Resolver com o Claude (tipo B).**

1. Clique em **Resolver com o Claude** (na lateral ou dentro da janela de um dos cartões).
2. O **chat flutuante** abre com a pergunta "Resolver o conflito de …" e a resposta: os dois compromissos e a sugestão.
3. Clique em **Aplicar**: o evento muda de horário na hora, o contorno vermelho some, e o conflito passa a mostrar "Resolvido pelo chat."
4. Ou clique em **Pensar em outra saída**: o Claude pede que você diga, no chat, o que não funciona na sugestão.

Nada disso passa por Aprovações: foi você quem acionou a sugestão.

**Resolver sozinho (tipo A).** Mova, estique, edite ou exclua um dos dois cartões. Quando a sobreposição acaba, o conflito se resolve sozinho e passa a mostrar "Resolvido: você mudou o horário."

No protótipo isto é simulado: os conflitos e as sugestões são fixos nos dados, e "Aplicar" grava o horário previsto para cada um.

### 5.10 Propostas do Claude (tipo C)

São os blocos que uma **rotina** do Claude propõe (os blocos de foco de quando ela planeja a semana, um compromisso que ela quer marcar). Aparecem **tracejados** até serem aprovados e criados.

| Estado | O que se vê |
|---|---|
| A rotina ainda está montando | o bloco **não aparece** no calendário |
| Espera o seu ok | bloco tracejado com "· falta o seu ok". A janela diz "O bloco espera o seu ok para ir ao Google Agenda." e traz **Revisar** (abre `aprovacoes/:id`) e **Aprovar** |
| Aprovado, sendo criado | bloco tracejado, já sem "falta o seu ok" |
| Criado | o bloco **deixa de ser tracejado**, no mês e na grade: fica com o fundo colorido, como um evento comum. A janela diz "Aprovado: o bloco já está no Google Agenda." |
| Recusado | o bloco **some** do calendário |

Como aprovar: clique no bloco e, na janela, em **Aprovar**. O aviso é "Aprovado. Os blocos vão para o Google Agenda." Uma rotina que propôs vários blocos de uma vez tem uma aprovação só: aprovar um aprova todos.

A proposta também pode ser movida, esticada, editada e excluída, como qualquer evento.

A regra por trás: **só o que vem de rotina espera o seu ok**. Quando é você quem pede o plano da semana (pelo botão "Planejar a semana" do Início ou pelo chat), o pedido já é o ok e os blocos são criados direto.

No protótipo isto é simulado: os blocos tracejados são os da execução de exemplo da rotina de planejar a semana. Nos primeiros segundos depois de carregar a página ela ainda está "montando", e por isso os blocos só aparecem depois de uns 10 segundos. Um pedido seu de planejar a semana não desenha cartões novos no calendário.

## 6. Tarefas

Rotas `agenda/hoje`, `agenda/tarefas`, `agenda/lista/:id` e `agenda/item/:id`.

### 6.1 Listas inteligentes (tipo A)

No alto da lateral. Cada uma mostra quantas tarefas tem abertas.

| Lista | O que mostra | Soltar uma tarefa nela |
|---|---|---|
| **Hoje** (o ícone traz o dia do mês) | as de hoje e as atrasadas | a data vira hoje |
| **Amanhã** | as de amanhã | a data vira amanhã |
| **Próximos 7 dias** | tudo com data até daqui a 7 dias, com as atrasadas. Agrupada por data, tem um grupo para cada dia | a data vira depois de amanhã |
| **Caixa de entrada** | as tarefas sem lista | a tarefa sai da lista em que estava |
| **Todas** | todas as abertas | nada muda, e nenhum aviso aparece |

### 6.2 Tags e Concluídas (tipo A)

- **Tags:** as tags mais usadas nas tarefas abertas (até 9), com a contagem. Clicar abre `agenda/lista/tag-<nome>`, só com as tarefas daquela tag. Soltar uma tarefa numa tag dá a tag a ela. Sem nenhuma tag, aparece "Nenhuma tag."
- **Concluídas:** abre `agenda/lista/feitas`, com dois grupos: **Concluídas** (as mais recentes primeiro) e **Descartadas**. Nessa lista não há adição rápida. Soltar uma tarefa em "Concluídas" conclui.

### 6.3 As suas listas (tipo A)

A seção **Listas** da lateral. Cada lista é um **domínio** do LifeOS (uma área da vida), com nome e cor; vale para o LifeOS inteiro.

| Para | Faça | Resultado |
|---|---|---|
| Ver uma lista | clique nela | abre `agenda/lista/<id>` |
| **Criar** | clique no **+** do título "Listas" | janela "Nova lista": nome (ex.: "Mudança, Viagem, Faculdade") e cor. `Enter` ou "Criar a lista". A lista abre, e o aviso lembra que dá para escrever `~nome` na adição rápida |
| **Renomear ou mudar a cor** | passe o mouse na lista, clique no **⋯** e em "Renomear ou mudar a cor" | janela "Editar a lista". "O nome e a cor mudam em todo o LifeOS." |
| **Arquivar** | **⋯** → "Arquivar a lista" (o item avisa quantas tarefas voltam para a Caixa de entrada, ou "está vazia") | a lista some, as tarefas dela ficam sem lista e nada é apagado. Se você estava nela, a tela vai para a Caixa de entrada |
| Mover uma tarefa | arraste a tarefa e solte na lista | a tarefa muda de lista |

Regras: o nome é obrigatório e não pode repetir o de outra lista (maiúsculas e minúsculas não contam): "Já existe uma lista chamada …". A paleta tem 9 cores: azul, verde, amarelo, roxo, laranja, vermelho, rosa, água e cinza. A janela de lista nova já sugere uma cor que nenhuma lista usa. Em tela de toque, o ⋯ fica sempre à mostra. Não há, na tela, como desarquivar uma lista.

### 6.4 O cabeçalho da lista e o menu "Agrupar e mostrar" (tipo A)

O cabeçalho mostra o botão de recolher a lateral, o ícone e o nome da lista, quantas tarefas estão abertas e um subtítulo (em Hoje, a data; na Caixa de entrada, "tarefas sem lista"). À direita fica o **⋯**.

O **⋯** ("Agrupar e mostrar") abre:

| Item | O que faz |
|---|---|
| **Agrupar por → Data** | grupos Atrasadas, Hoje, Amanhã, Próximos 7 dias, Depois e Sem data (é o padrão) |
| **Agrupar por → Lista** | um grupo por lista e um para a Caixa de entrada |
| **Agrupar por → Prioridade** | Alta, Média, Baixa e Sem prioridade |
| **Mostrar / Esconder as concluídas** | abre ou fecha o grupo "Concluídas" de todas as listas |
| **Recolher os grupos** | fecha todos os grupos da lista aberta |

**Ordenar.** Não há um menu de ordenação. Dentro de cada grupo, a ordem é: prioridade mais alta primeiro, depois o horário, depois a data. Quando você arrasta uma tarefa para reordenar, o grupo passa a seguir a sua ordem.

### 6.5 Adição rápida (tipo A)

O campo acima da lista: "Adicionar tarefa em … · Enter para salvar". Escreva e dê `Enter`.

O nome que aparece no campo diz onde a tarefa vai nascer: **Hoje** na lista Hoje, **Amanhã** na lista Amanhã, o **nome da lista** numa lista sua e **Caixa de entrada** nas demais (Caixa de entrada, Próximos 7 dias, Todas e as tags), onde a tarefa nasce sem data e sem lista.

O que o texto entende (cada pedaço entendido sai do título e vira uma **ficha** embaixo do campo, enquanto você digita):

| Você escreve | Vira |
|---|---|
| `hoje`, `amanhã` (ou `amanha`), `depois de amanhã` | a data |
| `segunda` … `domingo`, com ou sem `-feira`, com ou sem acento | a próxima vez que esse dia da semana cai (nunca hoje) |
| `9h`, `9h30`, `15:30`, `às 9h` | o horário de início. O fim fica 1 hora depois. Só a hora, sem dia, vale para hoje. Hora acima de 23 é ignorada |
| `!alta`, `!média` (ou `!media`), `!baixa` | a prioridade |
| `#tag` | uma tag (quantas quiser; ficam em minúsculas). Se o nome da tag é o id de uma lista (ex.: `#casa`) e não há `~lista`, a tarefa também entra nessa lista |
| `~lista` | a lista, pelo nome ou pelo id, sem ligar para acentos (ex.: `~financas`). Lista que não existe é ignorada |
| `/nome-da-skill` | o texto fica no título e a tarefa ganha a skill: o raio aparece na linha e o botão do detalhe vira "Rodar /nome-da-skill" |

O que a tarefa herda da lista aberta, quando o texto não diz:

- em **Hoje**, a data de hoje; em **Amanhã**, a de amanhã;
- numa lista sua, a lista;
- numa tag, a tag.

Depois de criar, o campo limpa e continua com o cursor. Se a tarefa não cabe na lista aberta, um aviso diz onde ela ficou ("Criada em **Casa**, amanhã.") com o link **Abrir**. Título vazio não cria nada.

No celular, a dica "amanhã 9h !alta #tag ~lista" à direita do campo some; o campo funciona igual.

### 6.6 Os grupos e a linha da tarefa (tipo A)

**Grupo.** Um título com a seta, o nome e a contagem. Clique para recolher ou abrir. "Atrasadas" vem em vermelho. Grupo vazio não aparece. "Concluídas" fica no fim e começa fechado; em Hoje, mostra só as concluídas hoje.

**Linha da tarefa**, da esquerda para a direita:

| Parte | O que é |
|---|---|
| **Quadrado** | clique para concluir ou reabrir. A cor é a prioridade: vermelho (alta), amarelo (média), azul (baixa), cinza (nenhuma) |
| **Título** | riscado quando concluída |
| **Ícones** | subtarefas feitas/total · tem descrição · repete · raio: o Claude pode fazer (a tarefa tem uma skill) · relógio roxo: algo dela espera o seu ok |
| **Tags** | até 2 |
| **Lista** | a bolinha e o nome (some quando você já está dentro de uma lista) |
| **Data** | "Hoje", "Amanhã", "Ontem", o dia da semana abreviado (até 6 dias à frente, ex.: "Sex") ou o dia e o mês (ex.: "24 nov"), mais a hora. Em vermelho se atrasou |

- **Concluir:** a linha desliza para fora e o aviso "Concluída: **…**" traz **Desfazer**. Reabrir não mostra aviso.
- **Abrir:** clique em qualquer ponto da linha (fora do quadrado). A rota vira `agenda/item/:id` e o detalhe abre.

**Estado vazio.** "Nada para hoje" (em Hoje) ou "Nenhuma tarefa aqui", com a dica "Escreva acima para adicionar. Dá para pôr data, hora e prioridade no próprio texto."

### 6.7 Arrastar (tipo A)

Toda linha de tarefa pode ser arrastada.

| Solte em | Resultado |
|---|---|
| Outra tarefa, na metade de cima ou de baixo (uma linha azul mostra onde entra) | **reordena** dentro do grupo |
| Uma tarefa de **outro grupo** | reordena e a tarefa **adota o grupo**: em Hoje, a data de hoje; Amanhã, amanhã; Próximos 7 dias, depois de amanhã; Depois, daqui a 8 dias; Sem data, perde data e horário; um grupo de dia (lista Próximos 7 dias), aquele dia; um grupo de lista, a lista; um grupo de prioridade, a prioridade |
| Uma **lista inteligente**, uma **lista sua**, uma **tag** ou **Concluídas**, na lateral | muda a data, a lista, dá a tag ou conclui (ver 6.1 a 6.3). O aviso confirma: "**tarefa** → lista" (menos em Todas, onde nada muda) |

Soltar nos grupos Atrasadas e Concluídas só reordena.

### 6.8 O detalhe da tarefa

Abre na coluna da direita ao clicar numa tarefa. Sem tarefa aberta, mostra a dica "Clique numa tarefa para ver e mudar a data, a prioridade, as subtarefas e pedir ajuda ao Claude."

Se a tarefa aberta não pertence à lista em que você estava, a lista do meio troca para a lista dela (ou para Todas; se está concluída, para Concluídas).

**A barra de cima**, da esquerda para a direita:

| Controle | O que faz | Tipo |
|---|---|---|
| **Quadrado** | conclui ou reabre | A |
| **Data** | abre o seletor de data, horário, repetição e lembrete (ver 6.9). Mostra "Data e lembrete" quando vazio; a data fica em vermelho se atrasou; os ícones de repetição e de sino aparecem quando estão ligados | A |
| **Bandeira** | abre o menu **Prioridade**: Alta, Média, Baixa, Sem prioridade | A |
| **⋯** ("Mais") | abre o menu de ações (ver 6.11) | A e B |
| **×** | fecha o detalhe. Só aparece quando o detalhe é uma folha (telas de até 1100 px) | A |

**O corpo**, de cima para baixo:

| Parte | Como usar | Tipo |
|---|---|---|
| **Título** | clique e edite. `Enter` ou sair do campo salva. Título vazio não é aceito | A |
| **Descrição** | clique para editar; salva ao sair do campo. Formatação simples: `**negrito**`, `*itálico*`, `` `código` `` e linhas começando com `- ` para lista | A |
| **Subtarefas** | escreva em "+ Adicionar subtarefa" e dê `Enter`. Marque a caixinha para concluir; clique no texto para editar (`Enter` salva; vazio mantém o texto anterior); o × (ao passar o mouse) tira. O contador feitas/total aparece no título da seção e na linha da tarefa | A |
| **Lista** | mostra a lista da tarefa, ou "Caixa de entrada". Clique para abrir o menu **Mover para**: Caixa de entrada e cada uma das suas listas, com um ✓ na atual. Escolher move a tarefa na hora, com o aviso "Movida para **lista**." Arrastar a tarefa para uma lista da lateral faz o mesmo | A |
| **Tags** | escreva no campo e dê `Enter` (o campo sugere as tags que já existem; o `#` é opcional; fica em minúsculas; não repete). O × de uma tag tira | A |
| **Repete / Lembrete / Skill** | linhas que só aparecem quando a tarefa tem repetição, lembrete ou uma skill. São só leitura | A |
| **Claude** | o selo do pedido em andamento e o botão **Pedir ao Claude** (ver 6.10). Com uma sugestão pronta, ela aparece embaixo: "Sugestão: …" | B |
| **Atividade** | a linha do tempo: o que você pediu, o que o Claude fez e o que as rotinas acharam, cada linha com o tempo ("há 3 h"). Só aparece quando há algo registrado | A, B e C |

**O rodapé:** "Criada por … · há …" (você, ou o Claude por uma rotina) e, numa tarefa descartada, o rótulo "descartada".

### 6.9 O seletor de data, horário, repetição e lembrete (tipo A)

Abre embaixo do botão de data.

| Parte | O que faz |
|---|---|
| **Atalhos** | Hoje · Amanhã · Segunda (a próxima) · Sem data (tira data e horário). Escolher um fecha o seletor |
| **Mês pequeno** | clique num dia para dar a data. O seletor continua aberto |
| **Horário** | início e fim. Só o início reserva 1 hora. Horário sem data vale para hoje. Apagar o início tira o horário inteiro. **Com horário, a tarefa vira um bloco no calendário** |
| **Repetir** | Não repete · Todo dia · Dias úteis · Toda semana |
| **Lembrete** | Sem lembrete · Na hora · 5 min antes · 30 min antes · 1 dia antes |
| **Limpar** | tira data, horário, repetição e lembrete, e fecha |
| **OK** | fecha |

`Esc` e um clique fora também fecham. Cada mudança vale na hora, sem botão de salvar.

No protótipo, o lembrete fica só anotado na tarefa (o sino e a linha "Lembrete"): nenhum aviso é disparado.

### 6.10 Pedir ao Claude (tipo B)

O botão da seção **Claude** do detalhe. Quando a tarefa tem uma skill, ele se chama "Rodar /skill". Clicar abre o menu:

| Opção | Pedido enviado |
|---|---|
| **Rodar /skill** (só se a tarefa tem uma skill) | a skill da tarefa |
| **A sugestão pronta** (só quando existe uma para a tarefa) | o texto da sugestão |
| **Dividir em subtarefas** | "Dividir em subtarefas: *título*" |
| **Achar um horário na agenda** | "/agendar achar um horário para *título*" |
| **Fazer por mim** | "Fazer por mim: *título*" |
| **Outro pedido…** (`/`) | não envia nada: abre o **chat flutuante** já com "sobre *título*: " escrito, para você completar |

O que acontece ao escolher uma das cinco primeiras:

1. O pedido é criado na hora, ligado à tarefa e com a lista dela.
2. A Atividade ganha a linha "**Você** pediu ao Claude: …".
3. Aparece o aviso "Pedido enviado ao Claude. Aviso quando o resultado estiver pronto."
4. A tela vai para a entrega (`entregas/:id`), onde o resultado chega.

De volta à tarefa, o **selo** ao lado do botão mostra o estado e leva ao lugar certo:

| Selo | Significa | Leva para |
|---|---|---|
| **o Claude está nisso** (com o ícone girando) | na fila ou rodando | a entrega |
| **o Claude entregou** | pronto | a entrega |
| **falta o seu ok** | a tarefa delegada parou porque precisa agir fora do LifeOS (pagar, enviar, criar evento) | Aprovações |
| **não saiu** | deu erro | a entrega |
| **cancelada** | foi cancelada ou recusada | a entrega |

No protótipo isto é simulado: cada opção cria uma execução com o texto do pedido. "Dividir em subtarefas" e "Achar um horário" não mudam a tarefa sozinhos; o resultado é a entrega.

### 6.11 O menu "⋯" da tarefa

| Item | O que faz | Tipo |
|---|---|---|
| **Mostrar no Google Agenda** (só aparece quando a tarefa tem horário) | cria o evento da tarefa no Google Agenda **na hora**. Não passa por Aprovações, porque o seu clique já é o ok. Aviso: "**tarefa** vai aparecer no Google Agenda (dia, início–fim)." | B |
| **Duplicar** | cria "*título* (cópia)" com a mesma lista, data, hora, prioridade e tags, e abre a cópia. Subtarefas e descrição não são copiadas | A |
| **Ver no calendário** | abre a visão Dia no dia da tarefa (hoje, se ela não tem data) | A |
| **Descartar** | tira a tarefa das listas sem apagar: ela vai para Concluídas → Descartadas. Aviso: "Descartada. Ela continua em Concluídas → Descartadas; nada foi apagado." | A |
| **Restaurar** (no lugar de Descartar, numa tarefa descartada) | devolve a tarefa às listas | A |

No protótipo, "Mostrar no Google Agenda" é simulado: cria uma execução `/agendar` que já nasce aprovada.

### 6.12 Um compromisso aberto no detalhe

`agenda/item/e-…` (é para onde levam os itens do widget "Hoje na Agenda" do Início) mostra o compromisso na coluna de detalhe, **resumido e sem campos de edição**: o rótulo "Google Agenda" ou "proposto pelo Claude", o nome, quando, onde, com quem, a lista, a nota do Claude e o conflito, se houver.

- Em compromisso do Google, o painel avisa: "Este compromisso é do Google Agenda, sincronizado. Para mudar o horário ou editar, abra-o no calendário: lá você arrasta, estica e edita, e a mudança vai para o Google." Embaixo, o botão **Propor outro horário** (tipo B) abre o chat flutuante com uma sugestão de horário. **Mover** aplica na hora; **Outro horário** deixa você dizer qual. No protótipo isto é simulado: a sugestão é a hora cheia seguinte ao fim do compromisso.
- Em proposta do Claude, aparecem o estado e, enquanto ela espera, **Revisar** e **Aprovar**.
- **Ver o dia no calendário** abre a visão Dia; lá, clicar no cartão abre a janela, onde ele pode ser editado.

## 7. Hábitos

Rotas `agenda/habitos` e `agenda/habito/:id`.

### 7.1 O cabeçalho (tipo A)

"Hábitos", o contador **feitos/total de hoje**, a data de hoje e o botão **Novo hábito**.

### 7.2 A grade da semana (tipo A)

A primeira linha é o cabeçalho, que fica preso no alto ao rolar: "esta semana", os sete dias (de segunda a domingo, com hoje em destaque), a chama (a coluna da sequência) e "hoje" (a coluna do check-in).

Cada hábito é uma linha:

| Coluna | O que mostra |
|---|---|
| **Ícone** | num círculo, na cor da lista do hábito |
| **Nome e meta** | o nome, a meta e o horário, quando tem |
| **Sete bolinhas** | um dia cada. **Cheia verde:** feito. **Contorno vermelho:** não feito. **Pontilhada:** não era dia desse hábito. **Tracejada:** o dia ainda não chegou. O `title` diz o dia e o estado |
| **Sequência** | a chama e o número de dias seguidos, contando hoje |
| **Check-in** | o botão redondo de hoje |

Clicar numa linha escolhe o hábito e mostra os números dele à direita. No celular, abre `agenda/habito/:id` e o painel vem como folha.

### 7.3 O check-in (tipo A)

- Clique no botão redondo da linha para marcar o hábito como **feito hoje**. Ele fica verde, e o aviso diz "*Hábito*: feito hoje. Sequência de N dias."
- Clique de novo para desfazer.
- O botão fica **desligado** quando hoje não é dia desse hábito (`title` "Não é dia deste hábito").
- Marcar muda junto: o contador do cabeçalho, o selo do trilho, a bolinha de hoje, a sequência e o gráfico de hábitos do Início.

Só o dia de hoje pode ser marcado; os dias passados são leitura.

### 7.4 Novo hábito (tipo A)

O botão **Novo hábito** abre a janela:

| Campo | Opções |
|---|---|
| **Nome** | obrigatório (ex.: "Alongar") |
| **Repete** | Todo dia · Dias úteis · Toda semana |
| **Horário (opcional)** | a hora de início. O hábito reserva 30 minutos |
| **Lista** | uma das suas listas |

"Com horário, ele aparece no calendário. A sequência começa hoje." `Enter` no nome ou **Criar** salva. O hábito novo entra no fim da grade, já escolhido, com a sequência em zero. **Cancelar** ou `Esc` fecha.

Não há, na tela, como editar ou apagar um hábito.

### 7.5 Os números do hábito (tipo A)

O painel da direita, para o hábito escolhido:

1. **O topo:** o ícone e o nome (e o × de fechar, quando é folha no celular).
2. **A meta** e, quando existe, uma nota do Claude.
3. **Quatro números:** Sequência atual (dias, contando hoje) · Melhor sequência · Check-ins (no total) · Taxa de novembro (os dias feitos sobre os dias em que o hábito caía no mês).
4. **O mês:** um calendário pequeno com os dias feitos em verde e os não feitos riscados. É só leitura.
5. **As propriedades:** Repete (e em quais dias da semana), Horário (ou "qualquer hora") e Lista.
6. **O arquivo:** "Cada check-in fica em `habitos/2026-11.md`. O Claude lê esse histórico quando planeja a sua semana." (tipo C)

No protótipo isto é simulado: os check-ins ficam só na memória da página, o mês mostrado é sempre novembro de 2026 e o total de check-ins parte de um número de exemplo.

## 8. Foco

Rota `agenda/foco`.

### 8.1 Pomodoro e cronômetro (tipo A)

No cabeçalho, dois botões:

- **Pomo:** conta **25 minutos** para trás e encerra sozinho.
- **Cronômetro:** conta para frente, até você parar.

Só dá para trocar com o relógio parado. Com uma sessão rodando ou em pausa, o aviso é "Pare a sessão antes de trocar de modo."

### 8.2 Escolher a tarefa (tipo A)

O botão em forma de pílula, "Focando em: **tarefa**". Clicar abre o menu **Focar em**, com até 10 tarefas abertas de Hoje e dos Próximos 7 dias. Escolha uma: o nome dela vai para o registro quando a sessão terminar. Antes de você escolher, o botão já traz uma tarefa.

### 8.3 O relógio e os botões (tipo A)

O anel mostra o tempo: no Pomo, o que falta; no Cronômetro, o tempo corrido. O arco enche conforme a sessão anda (no Cronômetro, dá uma volta por hora) e muda de cor na pausa. Embaixo do tempo: "25 minutos" ou "cronômetro" (parado), "focando" ou "pausado".

| Botão | Quando aparece | O que faz |
|---|---|---|
| **Começar** | parado | inicia a contagem |
| **Pausar** | rodando | segura o tempo |
| **Continuar** | em pausa | retoma de onde parou |
| **Parar** | rodando ou em pausa | encerra. Se a sessão teve 1 minuto ou mais, entra no registro, e o aviso diz "N min de foco registrados." |

Quando o Pomo chega a zero, a sessão de 25 minutos entra no registro sozinha, e o aviso diz "Pomo concluído: 25 minutos de foco. Faça uma pausa de 5."

A contagem continua se você for para outra tela (o ponto no ícone do Foco, no trilho, avisa). O fim do Pomo, porém, só é registrado com a vista Foco aberta. Recarregar a página zera a sessão.

Embaixo dos botões há um lembrete: "Durante o foco, os avisos do LifeOS esperam. O que o Claude terminar chega em Entregas depois." No protótipo é só o texto: os avisos não são segurados de verdade.

### 8.4 O registro de foco (tipo A)

A coluna da direita, "Resumo":

- **Quatro números:** Pomos hoje · Foco hoje (em horas e minutos) · Total de pomos · Dias seguidos com foco.
- **Registro de hoje:** uma linha por sessão, da mais recente para a mais antiga: a hora em que começou, os minutos e a tarefa. O ícone de alvo marca um pomo; o de relógio, uma sessão de cronômetro.

No celular, o Resumo fica embaixo do relógio, na mesma página.

## 9. Menus, janelas e seletores (resumo)

| Onde | Abre | Itens |
|---|---|---|
| Lateral das Tarefas, **+** de "Listas" | janela **Nova lista** | Nome · Cor (9) · Cancelar · Criar a lista |
| Lateral das Tarefas, **⋯** de uma lista | menu | Renomear ou mudar a cor (abre **Editar a lista**) · Arquivar a lista |
| Cabeçalho da lista, **⋯** | menu **Agrupar por** | Data · Lista · Prioridade · Mostrar/Esconder as concluídas · Recolher os grupos |
| Detalhe da tarefa, botão de data | **seletor** | Hoje · Amanhã · Segunda · Sem data · mês pequeno · Horário · Repetir · Lembrete · Limpar · OK |
| Detalhe da tarefa, bandeira | menu **Prioridade** | Alta · Média · Baixa · Sem prioridade |
| Detalhe da tarefa, botão **Lista** | menu **Mover para** | Caixa de entrada · cada uma das suas listas (✓ na atual) |
| Detalhe da tarefa, **⋯** | menu | Mostrar no Google Agenda · Duplicar · Ver no calendário · Descartar / Restaurar |
| Detalhe da tarefa, **Pedir ao Claude** | menu | Rodar /skill · sugestão pronta · Dividir em subtarefas · Achar um horário na agenda · Fazer por mim · Outro pedido… |
| Calendário: **Criar**, cartão, vazio, dia do mês, "Sem data" | janela **do cartão** | ver 5.4 |
| Lateral do Calendário, **+** de "Agendas de eventos" | janela **Nova agenda de eventos** | Nome · Cor (9) · Cancelar · Criar a agenda |
| Lateral do Calendário, bolinha de uma agenda ou de uma lista | menu **Cor de …** | as 9 cores |
| Conflito, **Resolver com o Claude** | **chat flutuante** | Aplicar · Pensar em outra saída |
| Compromisso no detalhe, **Propor outro horário** | **chat flutuante** | Mover · Outro horário |
| Hábitos, **Novo hábito** | janela **Novo hábito** | Nome · Repete · Horário · Lista · Cancelar · Criar |
| Foco, a pílula da tarefa | menu **Focar em** | até 10 tarefas abertas |

Todo menu fecha com um clique fora, com `Esc` ou ao escolher um item. Clicar de novo no botão que abriu o menu também fecha. Toda janela fecha com o ×, "Cancelar", `Esc` ou um clique fora dela.

## 10. O que fica guardado

| O quê | Onde | Dura |
|---|---|---|
| A última visão do calendário (`mes`, `semana` ou `dia`) | `localStorage`, chave **`lifeos-agenda-cal`** | entre visitas |
| Os "primeiros passos" do Início que a Agenda marca: `tarefa` (criar pela adição rápida), `pedir` (Pedir ao Claude, Mostrar no Google Agenda, Aplicar num conflito), `aprovar` (Aprovar uma proposta) e `foco` (Começar uma sessão) | `localStorage`, chave **`lifeos-passos`** (gravada pelo onboarding) | entre visitas |
| Lista aberta, agrupamento, grupos recolhidos, lateral recolhida, data do calendário, filtros de agendas e listas, hábito escolhido, sessão de foco | memória da página | até recarregar |
| Tarefas, eventos, agendas, listas, hábitos, check-ins e registro de foco criados ou mudados por você | memória da página | até recarregar |

No protótipo, portanto, **recarregar a página devolve os dados de exemplo**. No produto real, tarefas e hábitos ficariam nos arquivos da memória e os eventos, no Google Agenda. Se o navegador bloquear o `localStorage`, a Agenda funciona igual e a visão do calendário vale só naquela visita.

## 11. Tablet e celular

| Largura | O que muda |
|---|---|
| Até **1280 px** | a lateral estreita para 220 px e o detalhe, para 360 px |
| De **761 a 1100 px** (tablet) | **Tarefas:** a coluna de detalhe some; ao abrir uma tarefa, o detalhe vem como **folha** presa à direita (até 420 px), por cima da lista, com o × para fechar. **Hábitos:** a grade aperta as colunas |
| Até **760 px** (celular) | uma coluna só. **O trilho vira a barra de baixo** (56 px), com os quatro ícones e os nomes. **A lateral vira gaveta**, aberta pelo botão de três riscos e fechada tocando fora. **O detalhe vira folha** de tela cheia (tarefa aberta, hábito escolhido), com o × para fechar. O chat flutuante sobe para ficar acima da barra |

No celular, além disso:

- **Tarefas:** a linha quebra em duas (tags e lista vão para baixo), e a dica da adição rápida some.
- **Calendário:** a barra quebra em duas linhas; os cartões do mês ficam menores e sem a hora; os cartões da grade mostram só o título.
- **Hábitos:** as bolinhas encolhem, a coluna da sequência some e os nomes dos dias da semana somem do cabeçalho.
- **Foco:** o Resumo fica embaixo do relógio, e a página rola inteira.
- **Toque:** arrastar, esticar e criar na grade de horas não respondem ao dedo. O ⋯ das listas fica sempre visível.

## 12. Tabela-resumo

| Ação | Como fazer | Resultado |
|---|---|---|
| Trocar de vista | ícone no trilho | Calendário, Tarefas, Hábitos ou Foco |
| Recolher a lateral | botão de três riscos | mais espaço; no celular, abre a gaveta |
| Criar evento ou tarefa | **Criar**; clique ou arrasto no vazio da grade; clique num dia do mês | janela do cartão |
| Editar um cartão | clique nele | janela do cartão |
| Mover um cartão | arraste | novo dia e horário (a série inteira, se repete) |
| Mudar a duração | arraste a borda de baixo | novo fim, de 15 em 15 minutos |
| Excluir um evento | janela → Excluir | sai do calendário; "Desfazer" no aviso |
| Repetir um evento | janela → Repetição | série; "Personalizar…" para a cada N, dias e término |
| Esconder uma agenda ou lista | desmarque na lateral | os itens somem do calendário |
| Mudar a cor | bolinha da agenda ou da lista | a cor muda em todos os itens dela |
| Criar uma agenda | **+** em "Agendas de eventos" | agenda nova |
| Dar data a uma tarefa sem data | arraste de "Sem data" para um dia ou horário | tarefa no calendário |
| Resolver um conflito | "Resolver com o Claude" → Aplicar, no chat; ou mova um dos cartões | o conflito some |
| Aprovar uma proposta | clique no cartão tracejado → Aprovar | o bloco vai para o Google Agenda |
| Adicionar uma tarefa | adição rápida + `Enter` | tarefa com data, hora, prioridade, tags e lista tiradas do texto |
| Concluir uma tarefa | quadrado (ou a bolinha, no calendário) | vai para Concluídas; "Desfazer" no aviso |
| Abrir o detalhe | clique na linha | coluna (ou folha) de detalhe |
| Agrupar | ⋯ do cabeçalho | por Data, Lista ou Prioridade |
| Reordenar | arraste a tarefa | nova ordem no grupo |
| Mudar de lista | arraste a tarefa para a lista; ou, no detalhe, Lista → Mover para | tarefa na outra lista |
| Criar uma lista | **+** em "Listas" | lista nova (um domínio) |
| Renomear, recolorir, arquivar uma lista | ⋯ da lista | lista mudada ou arquivada |
| Dar data, hora, repetição, lembrete | botão de data do detalhe | valem na hora |
| Mudar a prioridade | bandeira do detalhe | cor e ordem mudam |
| Quebrar em passos | "+ Adicionar subtarefa" + `Enter` | subtarefa nova |
| Pedir ajuda | **Pedir ao Claude** → uma opção | pedido enviado; a tela vai para a entrega |
| Pôr a tarefa no Google Agenda | ⋯ → Mostrar no Google Agenda | evento criado na hora |
| Descartar uma tarefa | ⋯ → Descartar | vai para Concluídas → Descartadas |
| Marcar um hábito | botão redondo da linha | feito hoje; a sequência sobe |
| Criar um hábito | **Novo hábito** | hábito novo na grade |
| Focar | **Começar** | relógio rodando |
| Encerrar o foco | **Parar** | minutos no registro |

## 13. Ligações com outras telas e o chat flutuante

**De onde se chega:** a aba Agenda; o widget "Hoje na Agenda" e o widget "Hábitos" do Início; os links de tarefa, conflito e compromisso de um e-mail; as pastas `hoje`, `agenda` e `habitos` da Memória; "Nova tarefa" no menu + do cabeçalho; "Virar tarefa" no chat.

**Para onde leva:**

| De | Para |
|---|---|
| "Pedir ao Claude" e os selos "o Claude está nisso / entregou / não saiu / cancelada" | **Entregas** (`entregas/:id`) |
| O selo "falta o seu ok" e o "Revisar" de uma proposta | **Aprovações** (`aprovacoes/:id`) |
| "Resolver com o Claude", "Propor outro horário", "Outro pedido…" | o **chat flutuante** |
| O check-in de um hábito | muda o gráfico de hábitos do **Início** |
| Criar uma tarefa, pedir, aprovar, começar um foco | marcam os "primeiros passos" do **Início** |
| Criar, renomear, recolorir ou arquivar uma lista | muda o domínio em **todo o LifeOS** |

**O que o chat flutuante usa como contexto.** O chat mostra a tela em que você está, pelo título da página: "Agenda › Semana", "Agenda › Hoje", "Agenda › *nome da lista*", "Agenda › *título da tarefa*", "Agenda › Hábitos", "Agenda › Foco". Com um painel de detalhe aberto (a tarefa, o hábito ou o resumo do foco), o começo do texto dele (até 220 caracteres) entra como trecho da tela na resposta. O × do contexto tira a tela, e o Claude passa a ver só o LifeOS inteiro. As conversas abertas pela Agenda ("Resolver o conflito de …", "Outro horário para …") entram com esse contexto.

## 14. O tour desta área

O `?` do cabeçalho abre o tour da vista aberta. Cada vista tem o seu, e as regiões seguem a tela, de cima para baixo e da esquerda para a direita.

| Tour | Rotas | Regiões |
|---|---|---|
| **Agenda: calendário** | `agenda/calendario`, `agenda/semana`, `agenda/dia/:data` | trilho · mês pequeno · Sem data · Agendas de eventos · Listas de tarefas · Hábitos com horário · legenda · Conflitos · recolher a lateral · a barra · Criar · Anterior/Hoje/Próximo · Mês/Semana/Dia · o calendário · os dias · a linha "dia todo" · a grade de horas · criar no vazio · um dia do mês · um cartão · uma proposta do Claude |
| **Agenda: tarefas** | `agenda/hoje`, `agenda/tarefas`, `agenda/lista/:id` | trilho · recolher a lateral · listas inteligentes · as suas listas · Tags · Concluídas · a lista aberta · agrupar e mostrar · adição rápida · as tarefas · os grupos · uma tarefa · o detalhe |
| **Uma tarefa** | `agenda/item/:id` | o detalhe · concluir · data, horário, repetição e lembrete · prioridade · mais ações · título · descrição · subtarefas · lista, tags e propriedades · Pedir ao Claude · atividade · quem criou (e, num compromisso: o compromisso aberto · outro horário ou aprovar), seguidas das regiões das Tarefas |
| **Agenda: hábitos** | `agenda/habitos`, `agenda/habito/:id` | trilho · hábitos de hoje · Novo hábito · a semana · os hábitos · uma linha de hábito · o check-in de hoje · o painel do hábito · os números · o mês · repetição, horário e lista · onde os check-ins ficam |
| **Agenda: foco** | `agenda/foco` | trilho · Pomo ou cronômetro · a tarefa · o relógio · os botões · avisos em espera · os números · o registro de hoje |

As regiões que não existem na tela são puladas: as da grade de horas, no Mês; "um dia do mês", na Semana e no Dia; "uma proposta do Claude", quando não há bloco tracejado à vista. No celular, o tour só passa pelo que está de fato à vista: as regiões da lateral entram quando a gaveta está aberta e, com uma folha de detalhe aberta, ficam só as regiões da folha.

O que só aparece depois de um clique (a janela do cartão, o seletor de data, os menus) é explicado na região do botão que abre.

## 15. Limites e comportamentos conhecidos do protótipo

- **Tarefa com "Repetir" ligado e com horário** aparece na grade de horas em **todos os dias** (como um hábito), mas não entra na vista Hábitos, e no Mês aparece só no dia dela.
- **Hábito criado com "Toda semana"** cai todos os dias: a janela não pergunta em quais dias da semana.
- **A janela de uma ocorrência** de série mostra o primeiro dia da série.
- **O aviso "vendo só *lista*"**, com o botão "ver tudo", existe no alto das laterais, mas nenhum controle da Agenda liga esse filtro, e ele é zerado ao trocar de área.
- **Agendas** não podem ser renomeadas nem apagadas; **hábitos** não podem ser editados nem apagados; **listas arquivadas** não podem ser desarquivadas pela tela.
- **Com a ponte**, continuam valendo: hábitos sem editar nem arquivar pela tela (a API tem `PATCH /api/habitos/:id`, a tela não usa) e "Toda semana" sem dias caindo todo dia. Concluir uma tarefa que repete só a marca como feita: a ponte não cria a próxima. O lembrete "Durante o foco, os avisos do LifeOS esperam" segue sendo só texto. O espelho do Google só é pedido ao abrir o Calendário: não há rodada sozinha de tempos em tempos (ver 16).

## 16. Com a ponte (o produto)

O que o protótipo simulava e agora é real (`front/assets/clientes/agenda.js`; as rotas em `ponte/src/api/agenda.ts`, `tarefas.ts` e `habitos.ts`; o formato de cada arquivo no `CLAUDE.md` de `agenda/`, `tarefas/`, `habitos/` e `foco/` do cofre). Tudo é tipo A, menos o que fala com o Google: lá a ação é A na tela e B por baixo (a fila de ações, `ponte/src/contrato/acoes.ts`).

| O quê | Como |
| --- | --- |
| Ler | As fatias `tarefas`, `listas`, `agendas`, `eventos` (de 35 dias atrás a 70 dias à frente, com as séries sem expandir), `habitos`, `grade_habitos` e `foco` de `GET /api/estado`, mantidas pelo SSE. Outro mês chega sob demanda (`GET /api/agenda/eventos?de=…&ate=…&expandir=false`). |
| Hoje | A data do relógio da ponte, no fuso dela (o `agora` de `GET /api/estado`), e não mais 26 de novembro fixo. |
| Tarefas | Uma nota por tarefa em `tarefas/<lista>/<id>.md` (sem lista: `tarefas/caixa-de-entrada/`). Qualquer mudança em `loja.tarefas`, desta tela, do Início, do chat ou do E-mail, vira `POST /api/tarefas` ou `PATCH /api/tarefas/:id` só com o que mudou. A descrição, o "Pedido ao Claude" e a Atividade moram no corpo da nota (a Atividade na seção `## Linha do tempo`). Excluir ou Descartar grava `descartada: true`: nada se apaga. Horário sem data vale para hoje. |
| Listas | `tarefas/<id>/_lista.md`, por `POST /api/listas` e `PATCH /api/listas/:id`. Arquivar grava `arquivada: true`, e a ponte leva as tarefas da lista para a Caixa de entrada (move os arquivos). Nome repetido é recusado. |
| Agendas | `agenda/agendas.yaml` (nome, cor, visível e o tipo: `local`, `google` ou `demonstracao`). As do Google chegam pelo espelho. A cor e o "visível" ficam só no LifeOS; renomear uma agenda do Google vai pela fila (`agenda.editar`). Sem agenda nenhuma, o primeiro evento cria a "Pessoal", local. |
| Evento de agenda local | `agenda/eventos/<id>.md`, gravado direto por `POST`, `PATCH` e `DELETE /api/agenda/eventos`. Excluir manda o arquivo para `.lixeira/`, e o **Desfazer** do aviso o restaura (`POST /api/restaurar`). As agendas do cofre de demonstração são locais. |
| Evento do Google | Nunca vira arquivo no cofre. Criar, mover, editar e excluir entram na fila (`acoes_integracao`), e a ponte devolve o cartão otimista com `pendente: true`. Depois de cerca de 2 s sem ação nova, abre um lote `/aplicar-acoes` (Haiku, origem você, teto de US$ 0,05, só as ferramentas de escrita do conector que o lote precisa; a de apagar só entra quando há uma exclusão), que aplica pelo conector e confirma cada ação com `mcp__lifeos__acao_resultado`. O SSE `acoes` fecha a ação: aplicada, o cartão deixa de ser pendente; falhou, ou o Claude não confirmou, o cartão volta ao que era, com o aviso "O Google Agenda não aceitou a mudança…" e uma notificação no sino. Sem conector, a ponte responde 409 e a tela desfaz na hora. Levar um evento de uma agenda local para uma do Google (ou o contrário) é recusado. |
| O espelho do Google | Ao abrir o Calendário (esta tela pede no máximo a cada 2 min; a ponte abre no máximo a cada 15 min), `POST /api/espelho/agenda/atualizar` abre `/espelhar-agenda` (Haiku, origem você, teto de US$ 0,10, só as ferramentas de leitura do conector, escrita só em `agenda/espelho/**`), que grava `agenda/espelho/AAAA-MM.json`. Quando ela termina, o SSE `espelho-agenda` faz a tela reler os eventos e as agendas. Não vira entrega. Sem conector, nada roda. |
| Séries | Mudar ou excluir uma ocorrência leva o alcance (`escopo`: `este`, `seguintes` ou `todos`, com a `ocorrencia`). Num evento local, "só este" tira o dia da série (`excecoes`) e cria um evento solto ligado a ela (`serie_de`); "este e os seguintes" termina a série na véspera e abre outra a partir dali; "todos", arrastando uma ocorrência, desloca a série inteira (os dias da semana, o término e as exceções andam junto). Uma regra do Google que o LifeOS não sabe expandir (`BYDAY=1MO`, `BYMONTHDAY`…) aparece só como uma ocorrência. |
| Anexos | O arquivo sobe de verdade (multipart): `POST /api/agenda/eventos/:id/anexos` grava em `agenda/anexos/`, `POST /api/tarefas/:id/anexos` em `tarefas/anexos/`, e o caminho entra no `anexos` da nota. Tirar um anexo na janela grava a lista sem ele. Se a ponte recusar, o anexo sai da janela com o aviso. |
| Conflitos | `GET /api/conflitos`, do começo desta semana até 21 dias à frente: a ponte acha as sobreposições de eventos com hora e de tarefas abertas com hora, sem o Claude, e a lista é relida depois de cada gravação. A sugestão é do LifeOS: passar o segundo para depois do primeiro, com 15 min de respiro, arredondado para a meia hora; não cabendo, encurtar o primeiro. **Aplicar** grava o horário novo direto (tipo A; num evento que se repete, só aquela ocorrência). **Pensar em outra saída** vira pedido ao Claude. |
| Propostas do Claude | Os cartões tracejados são as propostas `tipo: evento` pendentes (`mcp__lifeos__propor`, `GET /api/triagem?estado=pendente&tipo=evento`) e os eventos do cofre com `proposto: true`. **Aprovar** é `POST /api/triagem/:id` com `acao: aceitar` e o horário da tela; mover ou editar o cartão é `acao: editar`; Excluir é `acao: recusar`. Aceita numa agenda do cofre (a `local`, ou uma de `agendas.yaml` com `tipo: local`, como a Pessoal), a proposta vira `agenda/eventos/<id>.md`; numa do Google, vai pela fila (`evento.criar`). **Revisar** leva a Memória › Triagem. No evento com `proposto: true`, aprovar grava `proposto: false`. Se a ponte recusar, o cartão volta a tracejado, com o aviso. |
| Mostrar no Google Agenda | Cria o evento da tarefa numa agenda do Google (pela fila) ou, sem ela, na agenda de demonstração. Sem nenhuma das duas, o aviso "Conecte o Google Agenda no Claude: claude.ai → Configurações → Conectores." |
| Pedir ao Claude (tipo B) | `POST /api/execucoes` com `origem: tarefa` e a nota da tarefa no contexto: o que a execução quiser fazer fora do LifeOS para em Aprovações. A linha "Você pediu ao Claude" fica na Linha do tempo da nota. |
| Lembretes | O agendador da ponte confere a cada 30 s: em `data` + `hora` − `lembrete` (sem hora, 09:00), a tarefa vira uma notificação no sino (tipo `lembrete`, que abre `agenda/item/:id`), uma vez só. Um lembrete que passou há mais de 1 hora, com a ponte desligada, não avisa mais. |
| Hábitos | `habitos/<id>.md`; o check-in é `POST /api/habitos/:id/checkin` com `{ feito }`, que acrescenta uma linha em `habitos/registro.jsonl` (desfazer grava outra com `valor: 0`). Só até hoje e só em dia do hábito (fora dele, 409 "Não é dia deste hábito."). A sequência, a melhor sequência, o total, a taxa e o mês do painel vêm da ponte, com o mês de verdade. **Novo hábito** é `POST /api/habitos` (com horário, reserva 30 min). Se a ponte recusar, o check-in volta, o hábito novo sai da grade e aparece o aviso. |
| Foco | Ao terminar uma sessão, `POST /api/foco` com `{ min, tipo, tarefa }` (a tarefa pelo caminho da nota) acrescenta uma linha em `foco/registro.jsonl`; menos de 1 minuto é recusado. Os totais (pomos, minutos, dias seguidos) vêm da ponte. Se ela recusar, a sessão sai do registro, com o aviso. |
| A última visão | Além do `localStorage`, vai para `.lifeos/preferencias.json` (chave `agenda-cal`, `PUT /api/preferencias`) e vale em outro navegador. |

Quando a ponte recusa qualquer escrita, a tela volta ao que era e mostra o motivo no aviso de erro. Sem a ponte (a página aberta por um servidor de arquivos), a Agenda segue com os dados de exemplo, como no protótipo.
