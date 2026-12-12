# E-mail

## 1. O que é e para que serve

O E-mail é a sua caixa de entrada dentro do LifeOS, no molde do Gmail: pastas e marcadores à esquerda, a lista no meio, e a leitura de um e-mail no lugar da lista. A diferença é que o Claude já passou por ela: cada e-mail vem classificado num grupo, com um domínio, um resumo de uma linha e, quando pede resposta, um rascunho pronto.

A regra de envio é esta:

- **Você clica em Enviar: o e-mail sai na hora.** O seu clique já é o ok. Não passa por Aprovações.
- **Uma rotina preparou o envio sozinha: ela para e espera.** A resposta aparece "esperando o seu ok", na tela do e-mail e em **Aprovações**.

Tipos na tela: navegar, selecionar, arquivar, adiar, marcar e virar tarefa são **A** (só o front). Pedir rascunho, pedir variante, enviar, triar agora e ensinar uma regra são **B** (você pede, o Claude faz). A triagem das 08:30, os resumos, os grupos, os domínios e os rascunhos prontos são **C** (o Claude faz sozinho).

Arquivos do protótipo: `assets/paginas/email.js` (a tela), `assets/paginas/email.css` (o visual) e `assets/dados/email.js` (os grupos da triagem e os e-mails de exemplo).

No protótipo isto é simulado: não há conector de e-mail de verdade. Os e-mails são dados de exemplo, e tudo o que você muda (lido, estrela, arquivado, adiado, feito, enviado) vive na memória da página e some ao recarregar.

## 2. Como chegar

| De onde | Como |
| --- | --- |
| Abas do cabeçalho | Clique em **E-mail**. O número na aba é quantos e-mails do grupo "Precisa de você" ainda estão na caixa. |
| Teclado | `g` e, em até 1,2 segundo, `l` (fora de um campo de texto). |
| Endereço | `#/email` (a caixa) ou `#/email/<id>` (um e-mail aberto). |
| Endereços antigos | `#/apps/email` e `#/apps/email/<id>` são redirecionados para os de cima. |
| Início | O widget "E-mail": mostra quantos precisam de você e as primeiras linhas (quantas couberem no tamanho do widget); clicar numa linha abre aquele e-mail. |
| Entregas | A entrega da triagem tem o atalho "Abrir o E-mail". |
| Memória | As notas da pasta `email/` têm o atalho "Abrir no E-mail". |
| Apps | O cartão do app nativo E-mail. |
| Tour | `?` no teclado, ou perfil → "Boas-vindas e tour" → "Só o tour desta página". |

Rotas:

- `email`: a caixa (lista).
- `email/:id`: um e-mail aberto. Se o `id` não existir, aparece "Este e-mail não existe" com o botão **Voltar para a caixa**.

Na trilha do cabeçalho aparece `LifeOS / E-mail` e, com um e-mail aberto, mais o nome do remetente.

## 3. Anatomia da tela

A tela ocupa a largura e a altura inteiras. De cima para baixo e da esquerda para a direita:

**Coluna da esquerda (248 px)**

1. O botão **Escrever**.
2. As pastas: Caixa de entrada, Com estrela, Adiados, Rascunhos do Claude, Enviados, Todos os e-mails.
3. O título "Marcadores" (com a palavra "domínios" ao lado) e um marcador para cada domínio da sua vida.

**Barra de cima (no meio)**

4. O botão de três traços (mostra ou esconde a coluna da esquerda).
5. O campo "Pesquisar e-mail".
6. O botão **Triar agora**, à direita.

**A folha (abaixo da barra, com cantos arredondados)**: mostra a lista ou a leitura.

Na lista (`#/email`):

7. A barra da lista: a caixinha de selecionar tudo, o botão Atualizar (ou as ações em lote, quando há seleção) e, à direita, a contagem ("1–3 de 3") com as setas de página.
8. As abas da triagem (só na Caixa de entrada, fora de busca). Nas outras pastas ou numa busca, o título da pasta ou "Resultados para …".
9. O aviso da triagem (só na aba "Precisa de você").
10. As linhas dos e-mails.

Na leitura (`#/email/<id>`):

7. A barra de ações: voltar, arquivar, feito, não lido, adiar, virar tarefa, mudar o grupo do remetente e, à direita, a posição ("1 de 40") com as setas.
8. O assunto, com as etiquetas.
9. O **Resumo do Claude**.
10. A mensagem: remetente, estrela, botão de responder, corpo, anexos e ligações.
11. A resposta (muda conforme o e-mail).

Por cima da tela podem aparecer: a janela flutuante **Nova mensagem** (canto de baixo, à direita), o menu do grupo do remetente, os avisos rápidos e o chat flutuante do LifeOS (embaixo, no centro).

## 4. A coluna da esquerda

### 4.1 Pastas (tipo A)

Clique numa pasta para ver os e-mails dela. A pasta aberta fica destacada.

| Pasta | O que mostra | Número ao lado |
| --- | --- | --- |
| **Caixa de entrada** | O que está na caixa (nem feito, nem arquivado) e não foi adiado. É a única pasta com as abas da triagem. | Os **não lidos** da caixa. |
| **Com estrela** | Todos os e-mails com estrela, inclusive os arquivados e os feitos. | Quantos há. |
| **Adiados** | Os e-mails adiados que ainda estão na caixa. | Quantos há. |
| **Rascunhos do Claude** | Os e-mails da caixa que têm uma resposta escrita. | Quantos há. |
| **Enviados** | As respostas enviadas. As linhas mostram "Para: …" e abrem a conversa. | Não tem. |
| **Todos os e-mails** | Tudo, inclusive os arquivados e os feitos. | Não tem. |

Regras:

- Os números respeitam o marcador (domínio) ligado.
- Trocar de pasta limpa a seleção e fecha a gaveta no celular.
- Com um e-mail aberto, clicar numa pasta volta para a lista, naquela pasta.
- A pasta escolhida é lembrada enquanto a página está aberta (ao voltar de outra tela, você cai na mesma pasta). Recarregar volta para a Caixa de entrada.
- No protótipo isto é simulado: "Enviados" é uma lista fixa de exemplo. O que você envia na tela não entra nela, e a busca não filtra essa pasta.

### 4.2 Marcadores por domínio (tipo A; o domínio de cada e-mail é tipo C)

Os marcadores são os domínios da sua vida. Cada e-mail tem um domínio, e a cor do marcador é a cor do domínio.

Como filtrar:

1. Clique num marcador. A lista passa a mostrar só os e-mails daquele domínio, e o marcador fica destacado.
2. Clique no mesmo marcador para tirar o filtro. Clicar em outro troca o filtro.

A etiqueta colorida de domínio que aparece em cada linha da lista e ao lado do assunto faz a mesma coisa.

Regras:

- **O filtro é só desta tela.** Ele vale na lista e com um e-mail aberto, e é limpo assim que você sai do E-mail para outra área.
- O filtro não fica guardado: recarregar a página também limpa.
- O filtro se soma à pasta, à aba e à busca. Os números das pastas e das abas passam a contar só o domínio escolhido.
- O número ao lado de cada marcador é quantos e-mails daquele domínio estão na caixa (não muda com o filtro).
- Com um e-mail aberto, clicar num marcador liga o filtro mas não fecha o e-mail.

## 5. A barra de cima

### 5.1 Mostrar ou esconder as pastas (tipo A)

- Clique no botão de três traços para recolher a coluna da esquerda; a lista ocupa a largura toda. Clique de novo para mostrar.
- A escolha vale enquanto a página está aberta. Não fica guardada no navegador.
- No celular o botão abre a coluna como gaveta (seção 12).

### 5.2 Busca (tipo A)

Como fazer:

1. Clique em "Pesquisar e-mail" e digite.
2. A lista filtra a cada tecla, sem apertar Enter.
3. Apague o texto para voltar à lista normal.

Regras:

- Procura no nome do remetente, no endereço, no assunto e no trecho, sem diferenciar maiúsculas de minúsculas.
- Procura dentro da pasta em que você está, respeitando o marcador ligado. Na Caixa de entrada, a busca junta todos os grupos: as abas somem e aparece o título "Resultados para "…"".
- Com um e-mail aberto, digitar na busca volta para a lista, já filtrada.
- O texto da busca é lembrado enquanto a página está aberta, mesmo trocando de tela.
- Sem resultado: "Nenhum e-mail com isso."
- É do front, sem IA.

### 5.3 Triar agora (tipo B)

- O que faz: roda a triagem fora do horário da rotina.
- Como fazer: clique em **Triar agora**. Aparece o aviso "O Claude está triando a caixa. Aviso quando estiver pronto." e o LifeOS abre a entrega desse pedido, em Entregas, para acompanhar.
- O que o Claude faz por trás: `claude -p "/triagem-email" --model haiku`. Etapas: ler contexto (`email/CLAUDE.md` e o seu tom), ler a caixa pelo conector, classificar, escrever rascunhos e enviar. Como o pedido é seu, a etapa de aprovação passa direto (o registro da execução diz "o seu pedido já é o ok: seguiu sem passar por Aprovações"). Só a triagem da rotina para e espera em Aprovações.
- No protótipo isto é simulado: a execução anda sozinha na tela de Entregas, mas a lista de e-mails não muda depois.
- Em telas de até 640 px o botão mostra só o ícone.

## 6. A lista

### 6.1 As abas por grupo (tipo A; a classificação é tipo C)

As abas separam a Caixa de entrada pelos grupos da triagem:

| Aba | Regra da triagem |
| --- | --- |
| **Precisa de você** | Pede uma resposta ou decisão sua com prazo. |
| **Pessoal** | Família, amigos e a sua vida fora do trabalho. |
| **Trabalho** | Remetentes do domínio da empresa e clientes. |
| **Finanças** | Boletos, faturas e comprovantes. |
| **Newsletters** | Envio em massa com link de descadastro. |

Como usar: clique numa aba. A aba aberta ganha um traço colorido embaixo.

Regras:

- Cada aba mostra um selo "N novos" (os não lidos do grupo) ou, sem não lidos, o total do grupo em cinza.
- As abas só existem na **Caixa de entrada** e somem durante uma busca.
- Trocar de aba limpa a seleção.
- Se a aba aberta ficar sem e-mails (por exemplo, depois de ligar um marcador), a tela pula para a primeira aba que tem e-mails.
- A aba aberta é lembrada enquanto a página está aberta. Ao abrir a tela pela primeira vez, é "Precisa de você".
- Quem decide o grupo é o Claude, pelas regras de `email/CLAUDE.md` e pelo que aprendeu com as suas correções (seção 8.7).

### 6.2 O aviso da triagem (tipo C)

- Onde aparece: uma faixa logo abaixo das abas, só na aba **Precisa de você** da Caixa de entrada, fora de busca.
- O que diz: quando o Claude triou a caixa, quantos e-mails leu, quantos rascunhos escreveu e quantos deixou nesta aba. Se o envio preparado pela rotina ainda espera aprovação, termina com "Um envio espera o seu ok."
- O link **Ler a entrega** abre o resultado da triagem em Entregas.
- A triagem é a rotina `/triagem-email`, que roda às 08:30 nos dias úteis, com o modelo Haiku.

### 6.3 As linhas (tipo A)

Cada linha, da esquerda para a direita:

| Parte | O que é |
| --- | --- |
| Caixinha | Seleciona o e-mail sem abrir. |
| Estrela | ☆ sem estrela, ★ com estrela. |
| Remetente | O nome de quem mandou. |
| Assunto e trecho | O assunto em destaque, um travessão e o começo do e-mail, cortados em uma linha. |
| Etiquetas | O estado da resposta, o domínio e um clipe quando há anexos (a dica diz quantos). |
| Hora | Quando chegou. Num e-mail adiado, um relógio e a data para quando ele volta. |

Como ler a lista:

- **Não lido**: fundo claro e texto em negrito. **Lido**: fundo cinza e texto normal.
- Linha selecionada: fundo azulado.
- Clique em qualquer ponto da linha (fora da caixinha, da estrela, da etiqueta de domínio e dos botões rápidos) para abrir o e-mail.

Etiquetas de estado:

| Etiqueta | Quando aparece |
| --- | --- |
| **rascunho pronto** | O e-mail tem uma resposta escrita e ainda não foi marcado como feito. |
| **envio espera o seu ok** | Uma rotina preparou o envio e parou para aprovação. |
| **enviando** | O envio está saindo. |
| **respondido** | O envio terminou. |

Estados vazios:

| Situação | Mensagem |
| --- | --- |
| Caixa de entrada sem e-mails | "Nada aqui. Bom trabalho!" |
| Outra pasta sem e-mails | "Nada nesta pasta." |
| Busca sem resultado | "Nenhum e-mail com isso." |
| Endereço de um e-mail que não existe | "Este e-mail não existe", com o botão **Voltar para a caixa**. |

Não há estado de carregando nem de erro: a lista monta de uma vez.

A contagem à direita da barra ("1–N de N") mostra quantos e-mails a lista tem. As setas "Mais novos" e "Mais antigos" ficam apagadas: a lista vem inteira, numa página só.

### 6.4 Seleção (tipo A)

| Ação | Como fazer |
| --- | --- |
| Selecionar um | Marque a caixinha da linha. |
| Selecionar vários | Marque a caixinha de cada linha. |
| Selecionar todos da lista | Marque a caixinha da barra da lista. Vale para o que a lista mostra: a pasta, a aba, o marcador e a busca. |
| Limpar a seleção | Desmarque a caixinha da barra. |

- Com pelo menos um selecionado, a barra mostra as ações em lote e a contagem ("1 selecionado", "3 selecionados"). O botão Atualizar some enquanto houver seleção.
- A seleção é limpa ao trocar de pasta, ao trocar de aba e depois de uma ação em lote.

### 6.5 Estrela (tipo A)

- Clique na estrela da linha (ou na estrela ao lado do remetente, com o e-mail aberto) para marcar; clique de novo para tirar.
- A dica do botão muda: "Marcar com estrela" ou "Tirar a estrela".
- Clicar na estrela não abre o e-mail.
- E-mails com estrela aparecem na pasta **Com estrela**.

### 6.6 Ações ao passar o cursor (tipo A)

Ao passar o mouse numa linha, a hora dá lugar a quatro botões:

| Botão | O que faz | Aviso |
| --- | --- | --- |
| **Arquivar** | Tira da caixa; continua em Todos os e-mails. | "Arquivado. Continua em Todos os e-mails." |
| **Marcar como lido** | Marca o e-mail como lido. Numa linha já lida, o botão vira "Marcar como não lido" e desfaz. | Nenhum. |
| **Adiar** | Adia para amanhã, 08:00. | "Adiado para amanhã, 08:00. Está em Adiados." |
| **Virar tarefa na Agenda** | Cria a tarefa "Responder: (assunto)". | "Tarefa criada na Agenda." (com link) |

Nenhum deles abre o e-mail. No celular esses botões não existem (seção 12).

### 6.7 Ações em lote (tipo A)

Com e-mails selecionados, a barra mostra quatro botões:

| Botão | O que faz | Aviso |
| --- | --- | --- |
| **Arquivar** | Arquiva todos os selecionados. | "N e-mails: arquivados." |
| **Marcar como lido** | Marca todos os selecionados como lidos (os que já estavam lidos continuam lidos). | "N e-mails: marcados como lidos." |
| **Feito: sai da caixa** | Marca todos como feitos. | "N e-mails: marcados como feitos." |
| **Adiar para amanhã, 08:00** | Adia todos. | "N e-mails: adiados para amanhã." |

Depois da ação, a seleção é limpa. Não há "virar tarefa" em lote.

### 6.8 Atualizar (tipo A)

- Clique no botão de setas circulares, na barra da lista.
- No protótipo isto é simulado: só mostra o aviso "Caixa atualizada. Nada novo desde as 08:30."
- Atualizar não roda a triagem. Para isso existe o **Triar agora**.

## 7. A leitura de um e-mail

Clique numa linha. A lista dá lugar ao e-mail, e o endereço vira `#/email/<id>`. **Abrir um e-mail já o marca como lido.**

### 7.1 A barra de ações

Da esquerda para a direita:

| Botão | O que faz |
| --- | --- |
| **Voltar para a caixa** (seta) | Volta para a lista, na pasta e na aba em que você estava. |
| **Arquivar** | Seção 8.2. |
| **Feito: sai da caixa** | Seção 8.3. |
| **Marcar como não lido** | Marca como não lido e volta para a lista. Aviso: "Marcado como não lido." |
| **Adiar para amanhã, 08:00** | Seção 8.1. |
| **Virar tarefa na Agenda** | Seção 8.4. |
| **Mudar o grupo deste remetente** (etiqueta) | Seção 8.7. |
| Posição e setas (à direita) | "2 de 40": a posição deste e-mail na Caixa de entrada. **Mais novo** e **Mais antigo** abrem o vizinho sem voltar à lista. |

Sobre a posição: a conta é da Caixa de entrada inteira (o que está na caixa e não foi adiado), sem considerar a aba, o marcador nem a busca. Um e-mail que não está na caixa (feito, arquivado ou adiado) não mostra posição nem setas.

### 7.2 O assunto e as etiquetas

Ao lado do assunto aparecem: o grupo da triagem, a etiqueta de estado da resposta (as mesmas da seção 6.3) e o domínio. Clicar no domínio liga o filtro daquele marcador.

### 7.3 Resumo do Claude (tipo C)

- Uma faixa logo abaixo do assunto, com uma linha: o que o e-mail pede e o que mais importa.
- Foi escrito pelo Claude na triagem.
- Se o e-mail não tem resumo, a faixa mostra o trecho do e-mail.

### 7.4 A mensagem (tipo A)

- **Remetente**: um círculo com as iniciais (a cor sai do nome), o nome, o endereço entre `< >`, "para mim" e, à direita, quando chegou.
- **Estrela**: marca ou tira a estrela.
- **Responder** (seta ao lado da estrela): leva para a resposta, embaixo. Se o e-mail ainda não tem rascunho, abre uma resposta em branco com o cursor pronto.
- **Corpo**: o e-mail como chegou, sem alteração.
- **Anexos**: uma caixa por arquivo, com o nome e o tipo tirado da extensão (PDF, JPG…; sem extensão, "ARQUIVO"). No protótipo os anexos não abrem.
- **Ligações**: links para o que tem a ver com este e-mail em outras telas do LifeOS (uma entrega, um compromisso ou uma tarefa da Agenda, outro app). Clicar leva à tela.

## 8. O que dá para fazer com um e-mail

### 8.1 Adiar (tipo A)

- Onde: o relógio na linha (ao passar o mouse), na barra de um e-mail aberto, ou em lote.
- O que faz: adia para **amanhã, 08:00**. O horário é fixo: não há seletor de data.
- Resultado: o e-mail sai da Caixa de entrada e passa a aparecer na pasta **Adiados**, com um relógio e "amanhã, 08:00" no lugar da hora. Com o e-mail aberto, você volta para a lista.
- Limites: a tela não tem botão para tirar o adiamento. No protótipo o e-mail não volta sozinho para a caixa.

### 8.2 Arquivar (tipo A)

- Onde: a caixa na linha (ao passar o mouse), na barra de um e-mail aberto, ou em lote.
- Resultado: o e-mail sai da caixa e continua em **Todos os e-mails** (e em **Com estrela**, se tiver estrela). Com o e-mail aberto, você volta para a lista.
- Limites: a tela não tem botão para desarquivar. Nada é apagado: não existe "excluir".

### 8.3 Marcar como feito (tipo A)

- Onde: o ✓ na barra de um e-mail aberto, ou em lote.
- Resultado: o e-mail sai da caixa (fica em Todos os e-mails), a etiqueta "rascunho pronto" some e o número da aba E-mail no cabeçalho desce, se ele era do grupo "Precisa de você". Aviso: "Marcado como feito."
- Desfazer: abra o e-mail em **Todos os e-mails**. O mesmo botão vira **Voltar para a caixa**. Aviso: "De volta à caixa."
- Responder um e-mail não o marca como feito: ele continua na caixa, com a etiqueta "respondido", até você marcar como feito ou arquivar.

### 8.4 Virar tarefa (tipo A)

- Onde: o calendário com ✓ na linha (ao passar o mouse) ou na barra de um e-mail aberto.
- Resultado: cria na Agenda a tarefa "Responder: (assunto do e-mail)", sem data ("depois"), com o domínio do e-mail e a origem "email". O aviso traz o link para `#/agenda/tarefas`.
- Se a tarefa já existe: não cria outra e avisa "Essa tarefa já existe na Agenda."
- É do front: a tarefa é criada direto, sem o Claude.

### 8.5 Marcar como lido ou não lido (tipo A)

- Abrir um e-mail marca como lido.
- Na linha (ao passar o mouse) e em lote: **Marcar como lido**.
- Para marcar como não lido: use o mesmo botão na linha de um e-mail já lido, ou abra o e-mail e clique em **Marcar como não lido**, na barra de ações (você volta para a lista).
- O número da Caixa de entrada e os selos "N novos" das abas contam os não lidos.

### 8.6 Estrela (tipo A)

Seção 6.5.

### 8.7 Ensinar uma regra de triagem (tipo B)

Para que serve: corrigir o grupo em que os e-mails de um remetente caem, de uma vez por todas.

Como fazer:

1. Abra um e-mail do remetente.
2. Clique no botão de etiqueta, na barra de ações ("Mudar o grupo deste remetente").
3. No menu **"E-mails de (remetente) vão para"**, escolha um dos cinco grupos. O grupo atual vem marcado com ✓.

Resultado:

- Todos os e-mails daquele endereço mudam de grupo na hora.
- Aparece o aviso "O Claude vai lembrar disso na próxima triagem."
- Você volta para a lista, já na aba do grupo novo.
- O Claude recebe o pedido "Aprender: e-mails de (remetente) são "(grupo)"" (modelo Haiku). O resultado chega em Entregas.

Escolher o grupo que já está marcado, ou clicar fora do menu, fecha o menu sem mudar nada.

## 9. A resposta

A área de resposta fica no fim do e-mail aberto e muda conforme o caso.

| Caso | O que aparece |
| --- | --- |
| O e-mail tem rascunho do Claude | A caixa de resposta, com o texto pronto, as variantes e o Enviar. |
| O e-mail não tem rascunho | Os botões **Responder** e **Encaminhar**, as decisões sugeridas (quando há) e uma frase dizendo por que o Claude não escreveu. |
| Newsletter | A caixa "Newsletter", com **Guardar o resumo na memória** e **Cancelar a inscrição**. |
| Uma rotina preparou o envio | A caixa "Resposta pronta, esperando o seu ok". |
| O envio está saindo | A caixa "Enviando…". |
| O envio terminou | A caixa "Enviado", com há quanto tempo foi e o link "ver a entrega". |

### 9.1 A caixa de resposta: editar (tipo A)

- Título: "Responder para (remetente)". Quando o texto veio do Claude, aparece ao lado "o Claude escreveu no seu tom".
- O texto é editável: clique nele e mude o que quiser.
- Vazio, o campo mostra "Escreva a resposta, ou peça ao Claude".
- Atenção: **trocar de variante refaz o texto e descarta o que você editou.** Escolha a variante primeiro e edite depois.
- O que você editou só é guardado quando você clica em Enviar. Sair do e-mail sem enviar perde a edição (o rascunho original continua).

### 9.2 As variantes: original, mais curta, mais formal (tipo B)

Um seletor de três posições ao lado do Enviar:

| Opção | O que faz |
| --- | --- |
| **Original** | O rascunho como o Claude escreveu. |
| **Mais curta** | Troca o texto por uma versão curta. Aviso: "Reescrito pelo Claude: mais curta". |
| **Mais formal** | Troca o texto por uma versão formal. Aviso: "Reescrito pelo Claude: mais formal". |

- Dá para ir e voltar entre as três. O que é enviado é o texto que está na caixa na hora do clique.
- O seletor só aparece quando há um rascunho. Numa resposta em branco, o lugar dele é do botão **Pedir ao Claude**.
- No protótipo isto é simulado: alguns e-mails de exemplo trazem as duas versões prontas; nos outros, a curta fica com as duas primeiras frases e a formal troca a saudação e a despedida.

### 9.3 Responder do zero e pedir o rascunho (tipos A e B)

1. Num e-mail sem rascunho, clique em **Responder** (ou na seta ao lado da estrela).
2. Abre a caixa de resposta em branco, com o cursor nela.
3. Escreva você mesmo, ou clique em **Pedir ao Claude**: ele escreve um rascunho, e aparece o aviso "Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar." Depois disso o seletor de variantes entra no lugar do botão.

### 9.4 As decisões sugeridas (tipo B)

- Quando a resposta depende de uma escolha sua, o Claude não escreve sozinho. No lugar, aparecem botões com os caminhos possíveis, ao lado de Responder e Encaminhar, e uma frase explicando.
- Clique num caminho: o rascunho daquele caminho aparece na caixa de resposta, com o aviso "Rascunho escrito pelo Claude. Revise antes de enviar."
- A partir daí vale tudo da caixa de resposta: editar, variantes, Enviar.

### 9.5 Enviar (tipo B): sai na hora

Como fazer:

1. Confira o texto na caixa de resposta.
2. Clique em **Enviar**.

O que acontece:

- **O clique é o ok.** O e-mail sai na hora, sem passar por Aprovações. Aviso: "Enviando. O e-mail sai agora."
- A área de resposta vira "Enviando…" e, alguns segundos depois, "Enviado", com a resposta enviada, há quanto tempo foi e o link **ver a entrega**.
- Na lista, a etiqueta do e-mail vira "enviando" e depois "respondido".
- O texto enviado passa a ser o rascunho guardado do e-mail.
- O envio é uma execução do Claude Code (skill `/triagem-email`, modelo Haiku) que chama o conector de e-mail. O resultado chega em **Entregas**.
- O passo "pedir" dos primeiros passos do Início é marcado como feito (chave `lifeos-passos` do `localStorage`).

Regras:

- Com o texto vazio, nada é enviado: o cursor vai para o campo e aparece "Escreva a resposta antes de enviar."
- Enviar não tira o e-mail da caixa nem o marca como feito.
- O rodapé da caixa lembra a regra: "Enviar manda na hora".
- No protótipo isto é simulado: nenhum e-mail sai de verdade.

### 9.6 Quando uma rotina preparou o envio e espera aprovação (tipo C)

É o caso em que o Claude, rodando sozinho na triagem, quis enviar uma resposta. Enviar é agir fora do LifeOS, então ele para.

Como aparece:

- Na lista: a etiqueta **envio espera o seu ok**. No aviso da triagem: "Um envio espera o seu ok."
- No e-mail aberto: a caixa "Resposta pronta, esperando o seu ok", com borda destacada, o texto da resposta (só leitura) e a frase "Enviar é agir fora do LifeOS, então o Claude parou aqui. Nada saiu ainda."
- Na aba **Aprovações** do cabeçalho: o mesmo pedido entra na contagem.

Os três botões:

| Botão | O que faz |
| --- | --- |
| **Revisar em Aprovações** | Abre este pedido em `#/aprovacoes/<id>`, com os detalhes do que a rotina fez. |
| **Recusar** | Nada é enviado. Aviso: "Recusado. Nada foi enviado." A área volta a ser a caixa de resposta editável, com o aviso "Você recusou o envio anterior. O rascunho continua aqui." Dali você pode editar e enviar por conta própria. |
| **Aprovar e enviar** | Libera o envio. Aviso: "Aprovado. O Claude está enviando." A área vira "Enviando…" e depois a resposta enviada. Marca o passo "aprovar" dos primeiros passos do Início. |

Aprovar ou recusar aqui é o mesmo que fazer isso na tela de Aprovações: a área de resposta se atualiza sozinha quando o estado muda, onde quer que você tenha decidido.

Neste estado o texto não é editável. Para mudar a resposta antes de enviar, recuse e envie você mesmo.

### 9.7 Newsletters (tipo B)

O Claude não responde newsletters: só resume em uma linha. A área de resposta mostra dois botões:

| Botão | O que faz |
| --- | --- |
| **Guardar o resumo na memória** | Cria o pedido "Guardar na memória o resumo de "(assunto)"" (Haiku). O aviso traz o link **Acompanhar**, para a entrega. |
| **Cancelar a inscrição** | Cria o pedido "Cancelar a inscrição da newsletter (remetente)" (Haiku), avisa "Pedido enviado. Aviso quando estiver pronto." e abre a entrega do pedido. |

### 9.8 Encaminhar (tipo A, e B ao enviar)

- Onde: o botão **Encaminhar**, num e-mail sem rascunho.
- O que faz: abre a janela **Nova mensagem** com o assunto "Enc: (assunto)" e, no texto, o e-mail original citado (remetente, endereço, assunto e corpo). O cursor vai para o campo "Para".
- Dali em diante vale a seção 10.

## 10. A janela flutuante "Escrever"

Clique em **Escrever**, no topo da coluna da esquerda. Abre a janela **Nova mensagem**, fixa no canto de baixo, à direita, por cima da tela (520 px de largura e de altura, ou menos se a tela for menor).

Partes da janela:

| Parte | O que é |
| --- | --- |
| Barra do título | "Nova mensagem", o botão **Minimizar** (`−`) e o botão **Fechar e descartar** (`×`). |
| **Para** | O destinatário. O cursor começa aqui. |
| **Assunto** | O assunto. |
| Texto | O corpo. A dica do campo: "Escreva, ou diga ao Claude o que quer dizer e clique em Pedir ao Claude". |
| Rodapé | **Enviar**, **Pedir ao Claude** e a frase "Enviar manda na hora". |

### 10.1 Minimizar e fechar (tipo A)

- **Minimizar**: a janela encolhe e fica só a barra do título, no pé da tela. Clique no `−` de novo para abrir. O que estava escrito continua lá.
- **Fechar e descartar**: fecha a janela e joga fora o que estava escrito, sem perguntar.
- Só existe uma janela por vez. Clicar em **Escrever** (ou em **Encaminhar**) com uma janela aberta descarta a anterior e abre uma nova.
- A janela continua aberta enquanto você está no E-mail: ao trocar de pasta, de aba ou de marcador, ao abrir um e-mail e ao voltar dele para a lista. Ela é fechada, e o que estava escrito é descartado sem aviso, quando você vai para outra tela do LifeOS.

### 10.2 Pedir um rascunho ao Claude (tipo B)

1. Escreva no texto, em poucas palavras, o que você quer dizer. Ou preencha só o assunto.
2. Clique em **Pedir ao Claude**.
3. O texto é trocado por um rascunho: uma saudação (com o nome tirado do campo "Para", se houver), o que você escreveu virado em frase (ou "Escrevo sobre (assunto)."), "Qualquer coisa, me avise." e uma despedida.
4. Aparece o aviso "Rascunho escrito pelo Claude, no seu tom. Revise antes de enviar."

- Com o texto e o assunto vazios, nada é escrito: o cursor vai para o texto e aparece "Diga em poucas palavras o que você quer dizer."
- Dá para editar o rascunho à vontade antes de enviar.
- No protótipo isto é simulado: o rascunho é montado na tela, sem chamar o Claude.

### 10.3 Enviar (tipo B): sai na hora

1. Preencha **Para**.
2. Clique em **Enviar**.

- **O clique é o ok**: o e-mail sai na hora, sem passar por Aprovações. A janela fecha e aparece "Enviando. O e-mail sai agora."
- Sem "Para", nada é enviado: o cursor vai para o campo e aparece "Para quem vai?".
- O assunto e o texto não são obrigatórios. Sem assunto, o envio leva "(sem assunto)".
- O envio é uma execução do Claude Code (skill `/triagem-email`, Haiku), com o título "Enviar: (assunto ou destinatário)". O resultado chega em **Entregas**.
- O rodapé da janela lembra a regra: "Enviar manda na hora".
- No protótipo isto é simulado: nenhum e-mail sai de verdade, e a mensagem não aparece na pasta Enviados.

## 11. Contadores

| Onde | O que conta |
| --- | --- |
| Aba **E-mail** do cabeçalho | Os e-mails do grupo "Precisa de você" que estão na caixa (nem feitos, nem arquivados). Inclui os adiados. Não muda com o marcador. |
| Widget E-mail do Início | O mesmo número, "N precisam de você". |
| Pasta **Caixa de entrada** | Os não lidos da caixa, sem os adiados. |
| Pastas **Com estrela**, **Adiados**, **Rascunhos do Claude** | Quantos e-mails há em cada uma. |
| Pastas **Enviados** e **Todos os e-mails** | Sem número. |
| Cada **marcador** | Os e-mails daquele domínio que estão na caixa. |
| Cada **aba** | "N novos" (não lidos do grupo) ou, sem não lidos, o total do grupo. |
| Barra da lista | "1–N de N" (o tamanho da lista) e, com seleção, "N selecionados". |
| Barra de um e-mail aberto | "K de N": a posição na Caixa de entrada. |
| Aba **Aprovações** do cabeçalho | Inclui o envio que uma rotina preparou e espera o seu ok. |

Os números das pastas e das abas respeitam o marcador ligado. Os números da coluna se atualizam sozinhos quando algo muda.

## 12. No celular e no tablet

| Largura | O que muda |
| --- | --- |
| Até 1100 px | As colunas do remetente e da hora ficam mais estreitas. As abas encolhem para caber. |
| Até 760 px | Ver a lista abaixo. |
| Até 640 px | **Triar agora** mostra só o ícone. |

Até 760 px (celular):

- **A coluna da esquerda vira gaveta.** Ela fica escondida. Toque no botão de três traços para abrir por cima da lista (272 px de largura), com Escrever, as pastas e os marcadores. Toque na parte escura para fechar. Escolher uma pasta ou tocar em Escrever fecha a gaveta sozinho.
- **Cada linha vira três**: a estrela à esquerda; em cima o remetente e a hora; no meio o assunto e o trecho (até duas linhas); embaixo as etiquetas.
- **A caixinha de cada linha some.** A caixinha da barra continua: ela seleciona todos os e-mails da lista, e as ações em lote aparecem.
- **Os botões rápidos da linha somem** (não há cursor). Para arquivar, adiar ou virar tarefa, abra o e-mail e use a barra de ações.
- **A contagem e as setas somem**, na lista e no e-mail aberto.
- A folha perde os cantos arredondados e as margens laterais. A leitura fica com margens menores, e o círculo do remetente entra na coluna do texto.
- A janela **Nova mensagem** ocupa quase a largura toda.

## 13. Menus, janelas e opções

| Elemento | Como abre | Itens |
| --- | --- | --- |
| Menu **"E-mails de (remetente) vão para"** | Botão de etiqueta, na barra de um e-mail aberto. | Precisa de você · Pessoal · Trabalho · Finanças · Newsletters. O atual tem ✓. Escolher outro ensina a regra (seção 8.7). Fecha ao escolher, ao clicar fora ou com `Esc`. |
| Janela **Nova mensagem** | Botão Escrever, ou Encaminhar. | Para · Assunto · texto · Enviar · Pedir ao Claude · Minimizar · Fechar e descartar (seção 10). |
| Seletor de **variantes** | Na caixa de resposta, quando há rascunho. | Original · Mais curta · Mais formal (seção 9.2). |
| Gaveta das pastas | Botão de três traços, no celular. | Escrever, pastas e marcadores (seção 12). |

A tela não tem menu "⋯" nem janela modal.

## 14. Tabela-resumo

| Ação | Como fazer | Resultado |
| --- | --- | --- |
| Abrir o E-mail | Aba **E-mail**, ou `g` e `l` | A caixa, na pasta e na aba em que você estava. |
| Trocar de pasta | Clicar na pasta | A lista muda; a seleção é limpa. |
| Filtrar por domínio | Clicar no marcador, ou na etiqueta de domínio de uma linha | Só os e-mails do domínio; vale só nesta tela. |
| Tirar o filtro | Clicar no mesmo marcador | A lista volta. |
| Trocar de grupo | Clicar na aba | Só os e-mails do grupo. |
| Buscar | Digitar em "Pesquisar e-mail" | A lista filtra a cada tecla. |
| Rodar a triagem | **Triar agora** | Um pedido ao Claude; abre a entrega. |
| Abrir um e-mail | Clicar na linha | A leitura; o e-mail vira lido. |
| Selecionar | Caixinha da linha, ou a da barra (todos) | Aparecem as ações em lote. |
| Marcar estrela | Clicar em ☆ | Vai para "Com estrela". |
| Arquivar | Botão da caixa (linha, barra ou lote) | Sai da caixa; fica em Todos. |
| Marcar como feito | ✓ (barra do e-mail ou lote) | Sai da caixa; o contador da aba desce. |
| Adiar | Relógio (linha, barra ou lote) | Vai para Adiados: amanhã, 08:00. |
| Virar tarefa | Calendário com ✓ (linha ou barra) | Tarefa "Responder: …" na Agenda. |
| Marcar como lido | Botão da linha (ao passar o mouse) ou em lote | Deixa de contar como não lido. |
| Marcar como não lido | Envelope, na barra de um e-mail aberto | Volta a contar como não lido. |
| Ensinar uma regra | Etiqueta na barra do e-mail, escolher o grupo | Os e-mails do remetente mudam de grupo; o Claude aprende. |
| Ler o resumo | Faixa "Resumo do Claude" | Uma linha com o essencial. |
| Editar a resposta | Clicar no texto da resposta | O texto muda; vale ao enviar. |
| Pedir variante | **Mais curta** ou **Mais formal** | O texto é trocado. |
| Responder do zero | **Responder**, depois escrever ou **Pedir ao Claude** | Uma resposta em branco ou um rascunho. |
| Escolher uma decisão | Botão do caminho sugerido | O rascunho daquele caminho. |
| Enviar uma resposta | **Enviar** | Sai na hora; "Enviando…", depois enviado. |
| Aprovar o envio de uma rotina | **Aprovar e enviar** | O envio preparado sai. |
| Recusar o envio de uma rotina | **Recusar** | Nada sai; o rascunho fica editável. |
| Guardar uma newsletter | **Guardar o resumo na memória** | Um pedido ao Claude. |
| Sair de uma newsletter | **Cancelar a inscrição** | Um pedido ao Claude; abre a entrega. |
| Escrever um e-mail novo | **Escrever**, preencher e **Enviar** | Sai na hora; a janela fecha. |
| Pedir um rascunho novo | Na janela, escrever a ideia e **Pedir ao Claude** | O texto vira rascunho. |
| Minimizar a janela | `−` | Fica só a barra do título. |
| Encaminhar | **Encaminhar** | A janela abre com "Enc: …" e o original citado. |
| Esconder as pastas | Botão de três traços | A lista ocupa a largura toda. |

## 15. O que fica guardado e onde

- A tela do E-mail **não usa `localStorage`**.
- Enquanto a página está aberta, são lembrados: a pasta, a aba, o texto da busca, a seleção e se a coluna está recolhida. Recarregar a página volta tudo ao começo.
- O filtro de domínio é limpo ao sair do E-mail.
- Os primeiros passos do Início guardam "pedir" (ao enviar) e "aprovar" (ao aprovar) na chave `lifeos-passos`, que é da casca do LifeOS.
- No produto, o estado dos e-mails (lido, estrela, arquivado) é do provedor de e-mail, pelo conector. As regras da triagem ficam em `email/CLAUDE.md`, o tom em `email/tom-pessoal.md`, e cada triagem escreve `email/triagem-AAAA-MM-DD.md` na memória.

## 16. O que é de cada tipo

| Tipo | O que |
| --- | --- |
| **A** (só o front) | Pastas, marcadores, abas, busca, seleção, estrela, lido e não lido, arquivar, feito, adiar, virar tarefa, navegar entre e-mails, editar o texto da resposta, minimizar e fechar a janela, atualizar. |
| **B** (você pede, o Claude faz) | Triar agora, Pedir ao Claude (rascunho), Mais curta e Mais formal, as decisões sugeridas, Enviar (resposta ou e-mail novo), ensinar uma regra, guardar o resumo de uma newsletter, cancelar a inscrição. |
| **C** (o Claude faz sozinho) | A rotina `/triagem-email` (08:30, dias úteis, Haiku): ler a caixa pelo conector, classificar em grupos, dar um domínio a cada e-mail, escrever o resumo e os rascunhos. Quando quer enviar por conta própria, para e espera a sua aprovação. |

Permissões da skill `/triagem-email` no conector: ler e buscar, livre; criar rascunho, livre; enviar, com aprovação; apagar, nunca.

## 17. Ligações com outras telas e contexto do chat

**De onde vem**

- Início: o widget E-mail (cada linha abre um e-mail).
- Entregas: o atalho "Abrir o E-mail" na entrega da triagem.
- Memória: o atalho "Abrir no E-mail" nas notas da pasta `email/`.
- Cabeçalho: a aba E-mail e o atalho `g` `l`.

**Para onde leva**

| Daqui | Para |
| --- | --- |
| "Ler a entrega", no aviso da triagem | A entrega da triagem, em Entregas. |
| "ver a entrega", depois de um envio | A entrega daquele envio. |
| Triar agora, Cancelar a inscrição | A entrega do pedido recém-criado. |
| "Acompanhar", no aviso de guardar o resumo | A entrega do pedido. |
| "Revisar em Aprovações" | `#/aprovacoes/<id>`. |
| Virar tarefa (link do aviso) | `#/agenda/tarefas`. |
| As ligações de um e-mail | Entregas, Agenda ou um app, conforme o e-mail. |

**Contexto no chat flutuante**

- O chat fica embaixo, no centro, e sabe em que tela você está. A etiqueta de contexto mostra "E-mail" na lista e "E-mail › (remetente)" com um e-mail aberto. Clique no `×` da etiqueta para tirar a tela do contexto.
- Com um e-mail aberto e a tela no contexto, ao responder uma pergunta o chat cita o **Resumo do Claude** daquele e-mail (até 220 caracteres).
- Um pedido feito no chat (começando com um verbo, como "responda…" ou "resuma…", ou com `/triagem-email`) vira uma execução do Claude sobre esta tela, e o resultado chega em Entregas.
- Nenhum botão da tela do E-mail abre o chat: os pedidos da tela (rascunho, variantes, decisões) se resolvem na própria tela.

## 18. Com a ponte (o produto)

O que o protótipo simulava e agora é real (no front antigo, `front/assets/clientes/email.js`; desde a fase 7, `casca/src/paginas/email/caixa.ts`; as rotas em `ponte/src/api/integracoes.ts`, a caixa em `ponte/src/integracoes/email.ts`; o formato no `email/CLAUDE.md` do cofre). O LifeOS não tem acesso próprio ao Google: o Gmail é o conector da conta do Claude (claude.ai → Configurações → Conectores), e a ponte só lê o espelho e põe as ações numa fila que o Claude aplica (`ponte/src/contrato/acoes.ts`).

| O quê | Como |
| --- | --- |
| Os dois modos | **Demonstração** (a ponte sem o Gmail): a caixa é `email/demonstracao.json` do cofre, uma faixa diz "Conecte o Gmail no Claude: claude.ai → Configurações → Conectores.", e arquivar, adiar, marcar e enviar valem só nesse arquivo, sem o Claude (o envio entra em Enviados, e "nada sai de verdade"). **Espelho** (o conector do Gmail ligado em Configurações → Conectores): a caixa é o espelho que o Claude grava, mais o que a tela mudou e o Gmail ainda não confirmou. |
| Ler | A fatia `email` de `GET /api/estado` traz os cabeçalhos do que está na caixa (até 300) e os contadores. As outras pastas, a busca (sem acento, no remetente, no endereço, no assunto e no trecho) e as páginas vêm de `GET /api/email?pasta=…&grupo=…&dominio=…&q=…&pagina=…`, 50 por página: as setas "Mais novos" e "Mais antigos" passam a funcionar. Os números das pastas e das abas vêm de `GET /api/email/caixas`. O corpo, de `GET /api/email/:id` ("Abrindo a mensagem…" enquanto chega). O HTML de um e-mail nunca é desenhado: vira texto, sem script e sem buscar nada de fora. |
| O espelho | `email/espelho/caixa.json`, gravado por `/espelhar-email` (Haiku, origem você, teto de US$ 0,10, só as ferramentas de leitura do conector, escrita só em `email/espelho/**`): só os cabeçalhos e o trecho que o Gmail dá, com o grupo e o resumo da última triagem. Abre ao entrar na tela (a ponte: no máximo a cada 15 min) e no **Atualizar** (de novo depois de 1 min). Enquanto ela roda, a barra diz "O Claude está lendo a caixa pelo Gmail…"; ao terminar, a caixa é relida. Não vira entrega. Atualizar não roda a triagem. |
| O grupo antes da triagem | Um palpite pelos marcadores do Gmail (promoções e fóruns: Newsletters; o resto: Pessoal), até a triagem passar. |
| Arquivar, lido, estrela, feito, adiar | `POST /api/email/acoes` com `{ acao, ids }` (e `valor` ou `ate`), otimista: a tela muda na hora. Com o Gmail, cada e-mail vira uma ação na fila (arquivar tira o `INBOX`; feito põe o marcador `LifeOS/Feito`), a linha ganha a etiqueta **pendente** e a barra diz "N mudanças esperando o Gmail". Depois de cerca de 2 s sem ação nova, o lote `/aplicar-acoes` (Haiku, origem você, teto de US$ 0,05) aplica pelo conector e confirma cada uma com `mcp__lifeos__acao_resultado`. Duas mudanças no mesmo e-mail antes do lote viram uma; estrela ligada e desligada não manda nada. O pedido do lote leva só os ids e o que você mudou, nunca o conteúdo do e-mail. |
| Quando o Gmail recusa | A ação que falha (ou que o Claude não confirmou) desfaz a mudança na tela, com o aviso "Não deu para … no Gmail: … A mudança foi desfeita." e uma notificação no sino. Sem conector, a ponte recusa na hora (409) e a tela volta. |
| Adiar | O menu **Adiar até**: mais tarde hoje (18:00, até as 17 h), amanhã às 08:00, sábado (de segunda a quinta), a próxima semana ou uma data e hora; no máximo um ano, e no futuro. O Gmail não tem "adiar": a ponte tira o e-mail da caixa e guarda a volta; na hora, devolve ao `INBOX` com o marcador `LifeOS/Adiado` e avisa no sino "Voltou para a caixa: …". O que venceu com a ponte desligada volta quando ela sobe. Arquivar, dar como feito ou mover um adiado cancela a volta. Se devolver falhar, ela tenta de novo a cada 5 min. |
| Virar tarefa | `POST /api/email/:id/tarefa` cria pela Agenda a tarefa "Responder: (assunto)", sem data, na lista do domínio do e-mail quando ela existe (senão, na Caixa de entrada), ligada ao e-mail. Na segunda vez, 409: "Essa tarefa já existe na Agenda." |
| Enviar (resposta ou e-mail novo) | `POST /api/email/enviar` com `{ para, assunto, corpo, em_resposta_a }`. O clique é o ok: não passa por Aprovações. Com o Gmail, o envio entra na fila e sai no lote (só o lote que leva um envio recebe a ferramenta de enviar): "Enviando…" ("o Claude manda pelo Gmail em instantes") e depois "Enviado", com o link para Enviados. Se não sair, a caixa de resposta volta com "O envio anterior não saiu: …" e o texto continua lá. Sem destinatário, com endereço inválido ou sem texto, a ponte recusa. Não é mais uma execução de `/triagem-email`. |
| Pedir ao Claude, variantes, decisões (tipo B) | Uma execução curta de `/rascunho` (Haiku, origem você) com o id do e-mail, sem o conteúdo dele no pedido. O texto volta entre `<rascunho>` e `</rascunho>` e entra na caixa de resposta, enquanto a tela diz "O Claude está escrevendo o rascunho…" (ou "reescrevendo: mais curta"). Uma variante que a triagem já deixou pronta não chama o Claude. Uma decisão sem rascunho pronto pede o caminho escolhido. A janela **Escrever** usa o mesmo pedido. Se não der, o aviso "O Claude não escreveu: …". |
| Ensinar uma regra (tipo B) | Escolher o grupo abre o chat flutuante com **Ensinar ao Claude**, que pede `/triagem-email Aprender: e-mails de <endereço> são "<grupo>"` (só o endereço e o grupo). O Claude mostra a linha e só a grava em `email/CLAUDE.md`, por `mcp__lifeos__regra_ensinar`, depois do seu sim. Os e-mails desse remetente mudam de aba na próxima triagem, e não na hora. |
| Triar agora (tipo B) | `POST /api/execucoes` com `/triagem-email` (Haiku, origem você), e a tela vai para a entrega. A skill nunca envia; numa rotina, lê só o espelho. |
| Newsletters | **Guardar o resumo na memória** e **Cancelar a inscrição** são execuções Haiku, origem você, com o id do e-mail e o endereço do remetente. |
| Um envio esperando o seu ok (9.6) | Aparece quando o e-mail traz a execução (`exec`) que parou em Aprovações; **Aprovar e enviar** e **Recusar** decidem essa execução. |
| Ao vivo | O SSE `email` atualiza a linha (e o estado de um envio), o `acoes` fecha o "pendente" e o `espelho` mostra quando o Claude está lendo a caixa. |

**Limites com a ponte.** Com o Gmail, a leitura mostra o trecho do espelho, e não o corpo inteiro: `/espelhar-email` grava só os cabeçalhos. Pelo mesmo motivo, os anexos e as ligações só aparecem quando vêm no espelho. O que você edita na resposta continua sem ser guardado até **Enviar** (a ponte tem `POST /api/email/rascunhos`, que guarda o rascunho no Gmail, mas a tela não usa). Sem a ponte (a página aberta por um servidor de arquivos), a tela segue com os dados de exemplo, como no protótipo.
