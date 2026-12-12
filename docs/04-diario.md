# Diário

## 1. O que é e para que serve

O Diário é a tela de escrever sobre o dia, e só isso. No meio fica uma folha em branco com uma pergunta aberta e cinco carinhas para dizer como foi o dia. Ao lado ficam o humor ao longo do tempo (um gráfico) e o histórico dos dias já escritos.

O que você escreve não fica "dentro do Diário": vai para a nota do dia, o arquivo `diario/AAAA-MM-DD.md` da memória. A aba Diário e a tela Memória mostram a mesma nota, cada uma do seu jeito.

Quase tudo na tela é do tipo **A** (só o front: você mexe direto, sem IA). O que o Claude faz é do tipo **C** (sozinho, numa rotina): às 22:30 a skill `/diario` lê o que você escreveu, resume e procura padrões.

Arquivos do protótipo: `assets/paginas/diario.js` (a tela), `assets/paginas/diario.css` (o visual), `assets/dados/diario.js` (as entradas de exemplo, a pergunta, as carinhas) e `assets/dados/cofre.js` (a nota do dia: `diaDe`, `salvarReflexao`, `responderHoje`, `marcarNoDia`).

## 2. Como chegar

| De onde | Como |
| --- | --- |
| Abas do cabeçalho | Clique em **Diário** (a aba não tem contador). |
| Teclado | `g` e, em até 1,2 segundo, `d` (fora de um campo de texto). |
| Endereço | `#/diario` (hoje) ou `#/diario/AAAA-MM-DD` (um dia do histórico). |
| Endereços antigos | `#/apps/diario` e `#/apps/diario/AAAA-MM-DD` são redirecionados para os de cima. |
| Início | O widget "Diário de hoje": o botão **Escrever** (ou **Continuar**, se já há texto) e as cinco carinhas levam para `#/diario`. As carinhas do widget só abrem a tela: quem marca o humor é a tela do Diário. |
| Memória | Na nota de um dia (`#/memoria/diario/AAAA-MM-DD.md`), o botão **Responder no Diário** (hoje, ainda sem texto) ou **Abrir no Diário** (os outros casos). Em qualquer nota da pasta `diario/`, o atalho "Abrir no Diário". |
| Apps | O cartão "Diário" da lista de apps nativos. |
| Tour | `?` no teclado, ou perfil → "Boas-vindas e tour" → "Só o tour desta página", abre o tour desta tela. |

Rotas:

- `diario`: a folha de hoje. No protótipo "hoje" é fixo: 26 de novembro de 2026.
- `diario/:data`: um dia do histórico, com a data no formato `AAAA-MM-DD`. Se a data for a de hoje, a tela é a mesma de `diario`. Se não existir entrada naquela data, aparece o estado vazio (seção 4.9).

Na trilha do cabeçalho aparece `LifeOS / Diário` e, num dia do histórico, mais a data curta (por exemplo `25 nov`).

## 3. Anatomia da tela

A tela ocupa a largura e a altura inteiras, sem margens. De cima para baixo e da esquerda para a direita:

**Barra lateral (à esquerda, 320 px; 260 px em telas de até 900 px)**

1. **Humor**
   - Título "Humor" e o seletor de período: **14 dias**, **30 dias**, **90 dias**.
   - O gráfico de linha, com as cinco carinhas no eixo vertical.
   - A contagem de dias por carinha (da ótima à difícil) e a linha da média.
2. **Histórico**
   - Título "Histórico" e, à direita, "N dias escritos".
   - O campo "Buscar no que você escreveu".
   - A lista dos dias, com rolagem própria. A primeira linha é sempre "Hoje".

**Zona central**

3. O botão de recolher a barra lateral (ícone de três traços, no canto de cima à esquerda da zona central).
4. **A folha** (coluna de até 720 px, centralizada):
   - A data ("Hoje, quinta, 26 de novembro" ou a data por extenso de um dia antigo) e, à direita, o aviso de salvo.
   - As cinco carinhas: Difícil, Cansado, Neutro, Bom, Ótimo.
   - Hoje: a pergunta em letra grande e a área de texto.
   - Um dia antigo: o título do dia e o texto para reler.

A folha termina no texto: não há rodapé.

O chat flutuante do LifeOS fica embaixo, no centro, por cima da tela (seção 9).

## 4. Funcionalidades

### 4.1 A pergunta aberta (tipo A)

- O que é: uma pergunta só, sempre a mesma, em letra grande no topo da folha de hoje: "Me conta: como tem sido o seu dia até agora?".
- Para que serve: é só um ponto de partida. Você responde como quiser ou escreve sobre outra coisa.
- O Claude não dirige a escrita e a pergunta não muda de um dia para o outro.
- A pergunta só aparece na folha de hoje. Num dia antigo, o lugar dela é do título daquele dia.

### 4.2 A folha em branco: escrever (tipo A)

Como fazer:

1. Abra `#/diario`. No computador o cursor já vem na área de texto.
2. Escreva. O texto de ajuda "Escreva à vontade. Uma frase já vale." some quando você digita.
3. Pare de digitar. Não existe botão Salvar.

Regras e limites:

- Não há campos, mínimo, máximo nem formatação: é texto puro.
- A área cresce com o texto. A altura mínima é 260 px (200 px no celular).
- Só existe uma área de texto por dia. Voltar à tela no mesmo dia mostra o que já estava escrito, para continuar.
- Só a folha de hoje aceita texto. Dias antigos são só leitura.

### 4.3 Como o texto é salvo

O salvamento tem duas etapas.

**Enquanto você digita.** A cada tecla, o texto é guardado na memória da página (`responderHoje`) e o aviso à direita da data mostra "escrevendo…" (enquanto houver texto).

**Quando você para.** O texto é gravado na nota do dia (`salvarReflexao`) em três momentos:

| Momento | Detalhe |
| --- | --- |
| 1,2 segundo depois da última tecla | Um registro por pausa, não por tecla. |
| Ao clicar fora da área de texto | Só se houver texto. |
| Ao sair da tela | Só se houver texto. |

O mesmo texto não é gravado duas vezes: se nada mudou desde a última gravação, clicar fora ou sair da tela não cria outro registro.

O que a gravação faz:

- Marca o dia de hoje como escrito e põe a propriedade `respondido` da nota em verdadeiro.
- Cria um registro no histórico da nota, com a mensagem "escrevi no diário de hoje" e o texto escrito. A Memória mostra esse registro.
- O aviso vira "✓ salvo na nota de hoje".
- A linha "Hoje" do histórico passa a mostrar o começo do texto, e a contagem "N dias escritos" sobe um.

Estados do aviso de salvo:

| Aviso | Quando |
| --- | --- |
| (vazio) | Ao abrir a tela, e quando você apaga todo o texto. |
| escrevendo… | Logo depois de uma tecla, enquanto houver texto. |
| ✓ salvo na nota de hoje | Depois da gravação. |
| ✓ bom, anotado (ou o nome de outra carinha) | Depois de marcar o humor. |

Limites:

- Texto vazio não é gravado. Se você apagar tudo, o aviso some, a linha "Hoje" volta para "ainda em branco" e a contagem desce.
- No protótipo isto é simulado: o texto vive só na memória da página. Recarregar o navegador apaga o que foi escrito. No produto, quem guarda é o arquivo `diario/AAAA-MM-DD.md`.
- Nada do texto vai para o `localStorage`.

### 4.4 As carinhas de humor (tipo A)

São cinco botões, da esquerda para a direita:

| Carinha | Valor na nota | Cor |
| --- | --- | --- |
| Difícil | 1 | vermelho |
| Cansado | 2 | amarelo |
| Neutro | 3 | cinza |
| Bom | 4 | azul |
| Ótimo | 5 | verde |

Como marcar:

1. Clique numa carinha. Pelo teclado: `Tab` até a carinha e `Enter` ou espaço.
2. A carinha escolhida fica com fundo e borda; as outras ficam cinza. Ao passar o mouse, cada uma mostra o nome.
3. O aviso à direita da data mostra "✓ bom, anotado" (com o nome da que você marcou).
4. O gráfico, a contagem e a lista do histórico se atualizam na hora.

Regras:

- Vale na hora, sem confirmação.
- Dá para trocar quantas vezes quiser. Não dá para desmarcar: só trocar por outra.
- Hoje começa sem nenhuma carinha marcada.
- Num dia do histórico, a carinha daquele dia vem marcada e também pode ser trocada.
- O que fica guardado: a propriedade `humor` da nota do dia, de 1 a 5 (`marcarNoDia`). Cada troca vira um registro no histórico da nota, no formato `humor: 3 → 4`.
- No protótipo isto é simulado: a marcação vive na memória da página e some ao recarregar.

O Claude não marca humor. A rotina `/diario` só lê o que você marcou.

### 4.5 O gráfico de humor (tipo A)

O que mostra:

- Uma linha com um ponto por dia que tem humor, do mais antigo (à esquerda) até hoje (à direita).
- No eixo vertical, as cinco carinhas: a difícil embaixo, a ótima em cima.
- No eixo horizontal, três rótulos: a primeira data do período, a do meio e "hoje".
- Dia sem humor fica sem ponto, e a linha quebra ali.
- O ponto do dia que está aberto na folha fica maior e na cor da marca.
- O ponto de hoje só aparece depois que você marca uma carinha.

Como usar:

| Ação | Como | Resultado |
| --- | --- | --- |
| Mudar o período | Clique em **14 dias**, **30 dias** ou **90 dias**. | O gráfico, a contagem e a média mudam. Em 90 dias os pontos ficam menores. |
| Ver um dia | Passe o mouse num ponto. | Aparece uma dica com a carinha, o nome do humor e o dia ("hoje" ou "qui, 19/11"). Se o dia tem texto, a dica termina com "clique para reler". |
| Reler um dia | Clique num ponto de um dia com entrada. | Abre `#/diario/AAAA-MM-DD`. O ponto de hoje abre `#/diario`. |

Embaixo do gráfico:

- **A contagem**: uma carinha e um número para cada humor, na ordem ótimo, bom, neutro, cansado, difícil. Passar o mouse mostra, por exemplo, "Bom: 10 dias".
- **A média**: "média bom em 29 dias" (a média arredondada dos dias com humor e quantos dias entraram na conta). Sem nenhum dia marcado no período: "sem registro".

Regras:

- O período escolhido não fica guardado: toda vez que a tela abre, começa em **30 dias**.
- De onde vem o humor de cada dia: hoje, o que você marcou; num dia com entrada, a propriedade `humor` da nota.
- No protótipo, os dias sem entrada usam um mapa de exemplo das semanas anteriores.
- O Claude não faz nada aqui: é um desenho das carinhas que estão nas notas.

### 4.6 O histórico: a lista dos dias (tipo A)

Cada linha da lista mostra:

- O dia do mês (grande) e o dia da semana abreviado (seg, ter, qua…).
- O título do dia, em negrito, e o começo do que foi escrito, numa linha só.
- A carinha daquele dia. Sem humor marcado, um círculo tracejado.

Como usar:

1. Role a lista para ver os dias mais antigos (ela tem rolagem própria).
2. Clique num dia. A folha troca para aquele dia e o endereço vira `#/diario/AAAA-MM-DD`.
3. A linha do dia aberto fica destacada.
4. Para voltar a escrever, clique na primeira linha, **Hoje**.

Detalhes:

- A primeira linha é sempre "Hoje". O texto dela é o começo do que você escreveu ou "ainda em branco".
- O contador no título, "N dias escritos", soma as entradas antigas e mais um quando hoje tem texto.

### 4.7 A busca no histórico (tipo A)

Como fazer:

1. Clique em "Buscar no que você escreveu".
2. Digite. A lista filtra a cada tecla, sem apertar Enter.
3. Apague o campo para ver todos os dias de novo.

Regras:

- Procura no título e em todas as respostas de cada dia, sem diferenciar maiúsculas de minúsculas. Em "Hoje", procura no texto da folha.
- Sem resultado: "Nada com essa palavra."
- A busca não muda o gráfico nem a contagem "N dias escritos".
- A busca não fica guardada: sair da tela ou abrir um dia limpa o campo.
- É do front, sem IA.

### 4.8 Abrir um dia: a rota `diario/:data` (tipo A)

A tela é a mesma, com estas diferenças na folha:

| Parte | Hoje (`diario`) | Um dia antigo (`diario/:data`) |
| --- | --- | --- |
| Data | "Hoje, quinta, 26 de novembro" | "Quarta, 25 de novembro" |
| Carinhas | Nenhuma marcada, até você marcar | A daquele dia marcada; dá para trocar |
| Título grande | A pergunta aberta | O título daquele dia |
| Corpo | Área de texto, editável | Texto só para ler |

O texto de um dia antigo traz, nesta ordem:

1. Cada pergunta daquele dia, em itálico e letra pequena, seguida da sua resposta.
2. As anotações livres da nota do dia (o espaço "Anotações" da Memória), uma por parágrafo.

O que não aparece nesta tela: o resumo do Claude, as capturas, as entregas e o "Feito" daquele dia. Tudo isso está na nota do dia, na Memória.

A barra lateral continua igual: o ponto do dia aberto fica destacado no gráfico e a linha dele fica destacada na lista.

### 4.9 Estado vazio: um dia sem entrada

Se o endereço for de uma data sem entrada (por exemplo `#/diario/2020-01-01`):

- A tela mostra só o aviso "Não há nada escrito neste dia" e o botão **Escrever hoje**, que leva para `#/diario`.
- A barra lateral não aparece neste estado.
- Na trilha do cabeçalho aparece a data como veio no endereço.

Não há estado de carregando nem de erro: a tela monta de uma vez.

### 4.10 Recolher a barra lateral (tipo A)

Como fazer:

1. Clique no botão de três traços, no canto de cima à esquerda da folha.
2. A barra lateral some e a folha fica sozinha.
3. Clique de novo para mostrar.

Detalhes:

- A dica do botão muda: "Recolher o humor e o histórico" ou "Mostrar o humor e o histórico".
- A escolha fica guardada no navegador, na chave **`lifeos-diario-lado`** do `localStorage`: `"0"` é recolhida, `"1"` é aberta. Sem a chave, a barra vem aberta.
- A escolha vale para `diario` e para `diario/:data`.
- Se o navegador bloquear o `localStorage`, a escolha vale só até recarregar.

### 4.11 No celular e no tablet

| Largura | O que muda |
| --- | --- |
| Até 900 px | A barra lateral fica com 260 px. |
| Até 760 px | A tela vira uma coluna: a folha em cima, depois o humor e o histórico embaixo. A página inteira rola (a lista não tem mais rolagem própria). A pergunta e o texto ficam menores. As carinhas ocupam a largura toda. O cursor não vai sozinho para a área de texto (para o teclado não abrir sem você pedir). O botão de recolher esconde o humor e o histórico por inteiro. |

## 5. Menus, janelas e opções

O Diário não tem menu "⋯" nem janela (modal). Os únicos seletores são:

| Controle | Opções | O que faz |
| --- | --- | --- |
| Período do gráfico | 14 dias, 30 dias, 90 dias | Muda o intervalo do gráfico, da contagem e da média. Começa em 30 dias. |
| Carinhas | Difícil, Cansado, Neutro, Bom, Ótimo | Marca o humor do dia aberto. |
| Dica do gráfico | (aparece ao passar o mouse num ponto) | Mostra a carinha, o nome do humor, o dia e, se houver texto, "clique para reler". |

## 6. Tabela-resumo

| Ação | Como fazer | Resultado |
| --- | --- | --- |
| Abrir o Diário | Aba **Diário**, ou `g` e `d` | A folha de hoje. |
| Escrever | Digitar na área de texto | "escrevendo…" e, 1,2 s depois de parar, "salvo na nota de hoje". |
| Salvar na hora | Clicar fora do texto, ou sair da tela | O texto é gravado na nota do dia. |
| Marcar o humor | Clicar numa carinha | A propriedade `humor` da nota muda; gráfico e lista se atualizam. |
| Trocar o humor | Clicar em outra carinha | Substitui a anterior. |
| Mudar o período | 14, 30 ou 90 dias | O gráfico, a contagem e a média mudam. |
| Ver um ponto | Passar o mouse num ponto | Dica com o dia e o humor. |
| Reler pelo gráfico | Clicar num ponto com entrada | Abre aquele dia. |
| Reler pela lista | Clicar numa linha do histórico | Abre aquele dia. |
| Buscar | Digitar em "Buscar no que você escreveu" | A lista filtra a cada tecla. |
| Voltar para hoje | Linha **Hoje** da lista, ou a aba **Diário** | A folha de escrever. |
| Recolher a barra | Botão de três traços | Só a folha na tela; fica lembrado em `lifeos-diario-lado`. |
| Mudar o humor de um dia antigo | Abrir o dia e clicar em outra carinha | A nota daquele dia muda. |

## 7. A relação com a nota do dia na Memória

Não existem duas notas do dia. O Diário e a Memória leem e escrevem no mesmo lugar: `diario/AAAA-MM-DD.md`.

A nota do dia, vista na Memória (`#/memoria/diario/AAAA-MM-DD.md`), tem três partes:

| Parte da nota | De onde vem | Aparece na aba Diário? |
| --- | --- | --- |
| **Reflexão**: a pergunta e o que você escreveu. Hoje, sem texto, mostra o aviso "Ainda em branco". | A folha do Diário | Sim (é a folha). |
| **Resumo do Claude** (um destaque depois da reflexão) | A rotina `/diario` | Não. |
| **O dia**: Capturas, Entregas que chegaram, Feito | Mantido pelo LifeOS e pelo Claude | Não. |
| **Anotações**: o seu espaço livre | Escrito na Memória | Sim, num dia antigo, abaixo das respostas. |

As propriedades da nota que o Diário usa:

| Propriedade | Tipo | Quem muda |
| --- | --- | --- |
| `humor` | número de 1 a 5 | As carinhas do Diário. |
| `respondido` | caixa (sim ou não) | Fica "sim" quando o texto de hoje é gravado. |

A nota tem outras propriedades (`data`, `sono`, `treinou`, `capturas`, `entregas`, `padroes`) que a aba Diário não mostra nem altera.

O caminho de volta: na nota do dia, na Memória, o botão **Responder no Diário** ou **Abrir no Diário** leva para esta tela.

## 8. O que é a skill `/diario` (tipo C) e o que é só o front

**Só o front (tipo A).** Tudo o que você faz na tela: escrever, marcar a carinha, mudar o período, passar o mouse e clicar no gráfico, buscar, abrir um dia, recolher a barra. Nada disso chama o Claude nem tem custo.

**A rotina `/diario` (tipo C).** O Claude Code roda sozinho, todo dia às 22:30 (`cron 30 22 * * *` → `claude -p "/diario"`), com o modelo Opus. O que ela faz, pelas etapas da execução:

1. **Ler contexto**: `diario/CLAUDE.md` e as últimas 7 entradas.
2. **Ler o que você escreveu**: a nota de hoje e o humor marcado.
3. **Achar padrões** nas últimas entradas.
4. **Escrever a entrada**: grava em `diario/AAAA-MM-DD.md` (o resumo, sem reescrever as suas palavras) e em `diario/padroes.md`.

Regras da rotina:

- Uma pergunta aberta por dia (é a regra da skill; a tela mostra essa pergunta única).
- Lê e escreve só na pasta `diario/` da memória.
- Não usa nenhum conector: o diário não sai do computador.
- Não tem etapa de aprovação: nada vai para Aprovações.
- O resultado chega em **Entregas**, com aviso às 22:30.

Onde ver e mexer na skill e na rotina: nas telas **Skills** e **Rotinas** (aba Claude). A aba Diário não tem nenhum botão que rode a skill.

Tipo **B** (você pede, o Claude faz): não há nenhum na tela. Para pedir algo sobre o diário, use o chat flutuante.

## 9. Ligações com outras telas e contexto do chat

**De onde vem**

- Início: widget "Diário de hoje".
- Memória: botões "Responder no Diário" e "Abrir no Diário" na nota de um dia; atalho "Abrir no Diário" nas notas da pasta `diario/`.
- Apps: cartão do app nativo Diário.
- Cabeçalho: aba Diário e o atalho `g` `d`.

**Para onde leva**

- A tela não tem links para outras telas. A navegação é interna: `#/diario` e `#/diario/AAAA-MM-DD`.
- Para ver a nota completa do dia (resumo do Claude, capturas, entregas, feito), abra a Memória em `#/memoria/diario/AAAA-MM-DD.md`.

**Contexto no chat flutuante**

- O chat fica embaixo, no centro, e sabe em que tela você está. A etiqueta de contexto mostra "Diário" na folha de hoje e "Diário › 25 nov" num dia do histórico. Clique no `×` da etiqueta para tirar a tela do contexto.
- Quando a tela está no contexto e você faz uma pergunta, o chat cita o começo do que está na folha (até 220 caracteres): o texto que você escreveu hoje ou o texto do dia aberto. Para isso o texto precisa ter mais de 20 caracteres.
- Um pedido feito no chat (por exemplo, começando com um verbo ou com `/diario`) vira uma execução do Claude, e o resultado chega em Entregas.

## 10. Com a ponte (o produto)

O que o protótipo simulava e agora é real (no front antigo, `front/assets/clientes/diario.js`; desde a fase 7, `casca/src/paginas/diario/dados.ts`):

| O quê | Como |
| --- | --- |
| Ler | A fatia `diario` de `GET /api/estado` (os últimos 60 dias, leves: humor, título, o começo do texto). Ao abrir a tela, o histórico inteiro (`GET /api/diario?de=…`); ao abrir um dia, o texto inteiro (`GET /api/diario/:data`, com "Carregando…" enquanto chega). |
| Escrever | `PUT /api/diario/:data` com `{ texto }` (1,2 s depois da última tecla, ao clicar fora e ao sair da tela; ao fechar a aba, o pedido sai com `keepalive`). A ponte troca só a seção **Reflexão** do arquivo: o Resumo do Claude, O dia e as Anotações ficam como estão. Uma linha da pessoa que começa com `## ` é guardada escapada (`\## `) e não vira seção. |
| "salvo na nota de hoje" | Só depois que a ponte confirmou. Se ela recusar, o texto **continua na folha**, aparece o aviso de erro e o indicador diz "não salvou: tento de novo na próxima pausa". |
| Apagar tudo | Também grava: a Reflexão fica vazia no arquivo (no protótipo, o texto vazio não era gravado e o antigo voltaria ao recarregar). |
| Humor | `PUT /api/diario/:data` com `{ humor }`, otimista: se a ponte recusar, a carinha volta e aparece o aviso. |
| Hoje | A data do relógio da ponte, no fuso dela (o `agora` de `GET /api/estado`). |
| Busca | Filtra na hora pelo título e pelo começo de cada dia e, para o texto inteiro, pergunta ao índice do cofre (`GET /api/busca?pasta=diario`). Sem IA. |
| Mudança fora do app | O arquivo editado no editor, pelo git ou pela skill `/diario` chega pelo SSE (`nota` com `deFora`) e a tela relê aquele dia. A folha que está sendo digitada não é atropelada. |
| Fechar o dia (tipo B) | Botão abaixo da folha de hoje: grava o que está escrito e pede `/diario` agora (`POST /api/execucoes`, origem você, Opus), com a nota de hoje no contexto. O resultado chega em Entregas. A skill nunca reescreve o texto da pessoa. |

Sem a ponte (a página aberta por um servidor de arquivos), a tela segue com os dados de exemplo, como no protótipo.
