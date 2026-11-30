# Configurações

> Fonte: `assets/paginas/config.js` (a tela inteira: o menu, as nove seções, as janelas, os eventos e o tour), os estilos `cfg-` de `assets/paginas/memoria.css`, e de `assets/app.js` o menu do perfil, o tema (`definirTema`) e a conta do uso do plano (`LIMITE`, `usd`).
>
> Os conectores, contas, regras, exceções e números que aparecem nas telas são **dados de exemplo**. Este documento descreve só o comportamento.

## 1. O que é e para que serve

É onde você decide **o que o Claude pode fazer** (conectores e permissões), **com quais modelos** (roteamento), **até quanto do plano ele pode usar** (tetos) e **como ele te avisa** (notificações). Também guarda as preferências do painel (nome, idioma, fuso, tema) e mostra o estado do servidor local, a ponte entre o painel e o Claude Code.

A tela é um menu lateral de seções e, à direita, formulários simples. **Cada mudança vale na hora** e é confirmada num aviso (toast) no canto da tela.

Tipo predominante: **A** (só o front: você mexe direto, sem IA). O que você define aqui é o que o Claude **segue** nas execuções a pedido (**B**) e nas rotinas (**C**). Duas ações fazem um pedido ao Claude (**B**): adicionar um conector e reexecutar o que tinha falhado.

**No protótipo isto é simulado: quase tudo fica só em memória.** As mudanças valem enquanto a página estiver aberta (inclusive ao trocar de tela) e voltam ao padrão ao recarregar. A única exceção é o **tema**, que fica guardado no navegador (seção 12).

## 2. Como chegar

Configurações **não tem aba** no menu principal. Entra-se pelo **menu do perfil**: o avatar no canto de cima, à direita do cabeçalho.

| Item do menu do perfil | Para onde leva |
|---|---|
| **Uso do plano** | `#/insights` (os Insights; de lá, o link "ajustar" dos tetos leva a `#/config/tetos`) |
| **Configurações** | `#/config` (abre na seção Geral) |
| **Conectores** | `#/config/conectores` (direto na seção) |

Outros caminhos:

| De onde | Link | Para onde |
|---|---|---|
| Finanças | botão **Reconectar** da faixa do extrato | `#/config/conectores` |
| Entrega "O fechamento financeiro não saiu" | **Reconectar o Banco** | `#/config/conectores` |
| Insights | **ajustar**, no bloco dos tetos | `#/config/tetos` |
| Aprovações | **Mudar as permissões** e o link "Configurações" de uma aprovação aberta | `#/config` |
| Uma skill (aba de configuração) | o link **Configurações**, no texto sobre as regras gerais de cada conector | `#/config` |
| Tour completo | os capítulos "Configurações", "Conectores" e "Notificações" | `#/config`, `#/config/conectores`, `#/config/notificacoes` |

Rotas:

| Rota | Seção |
|---|---|
| `#/config` e `#/config/geral` | Geral |
| `#/config/aparencia` | Aparência |
| `#/config/notificacoes` | Notificações |
| `#/config/conectores` | Conectores |
| `#/config/permissoes` | Permissões |
| `#/config/modelos` | Modelos e roteamento |
| `#/config/tetos` | Tetos de uso |
| `#/config/servidor` | Servidor local |
| `#/config/perigo` | Zona de perigo |

Um endereço com uma seção que não existe (`#/config/qualquer`) mostra a seção Geral.

Teclado: não há atalho `g` + letra para Configurações. Endereço para conferir: `index.html?semtour#/config` (sem boas-vindas) · `index.html?tour#/config/tetos` (abre o tour daquela seção).

Dentro de Configurações nenhuma aba do menu principal fica acesa. A trilha do cabeçalho mostra "LifeOS / Configurações / *Seção*".

## 3. Anatomia da tela

A página usa a classe `tela-cheia` (largura toda, 24 px de margem; 16 px até 760 px) e tem duas colunas:

| Região | Conteúdo |
|---|---|
| **Menu lateral** (256 px, à esquerda) | as nove seções, em três grupos com título |
| **Título** (à direita, em cima) | o nome da seção aberta, com uma linha embaixo |
| **Corpo** | o formulário da seção |

O chat flutuante fica embaixo, no centro, como em todas as telas.

### 3.1 O menu de seções (tipo A)

| Grupo | Seções |
|---|---|
| **Você** | Geral · Aparência · Notificações |
| **O que o Claude pode** | Conectores · Permissões · Modelos e roteamento · Tetos de uso |
| **Sistema** | Servidor local · Zona de perigo |

- Cada item é um link para `#/config/<seção>`, com ícone e nome. O item aberto fica em negrito, com uma barra laranja à esquerda.
- **Zona de perigo** aparece em vermelho.
- **Conectores** mostra um **número vermelho ("1")** quando algum conector está com erro.
- **Tablet e celular (até 1012 px)**: as duas colunas viram uma, e o menu vira uma **faixa horizontal que rola para os lados**, sem os títulos dos grupos; o item aberto fica destacado e a faixa já abre rolada até ele.

### 3.2 Padrões dos formulários

| Controle | Como funciona |
|---|---|
| **Campo** | rótulo em negrito e uma explicação à esquerda; o controle à direita. Em telas de até 640 px o controle desce para baixo do texto. |
| **Chave** (liga/desliga) | clique para alternar. Verde quando ligada. Tem `role="switch"` e uma dica com o nome. |
| **Seletor de dois botões** | clique na opção; a escolhida fica marcada. |
| **Lista** (select) | escolha um item; vale ao escolher. |
| **Campo de número** | digite e saia do campo (ou aperte Enter): vale quando o valor muda. |
| **Aviso (toast)** | toda mudança mostra um aviso curto, por cerca de 3 segundos. |

---

## 4. Geral (`#/config/geral`) — tipo A

"Como o LifeOS se apresenta e em que ritmo ele trabalha."

| Campo | Controle | Opções / padrão | O que faz |
|---|---|---|---|
| **Nome do sistema** | texto | — | O nome que aparece no cabeçalho e nas mensagens. |
| **Como o Claude te chama** | texto | — | O tratamento usado nos resumos e nas entregas. |
| **Idioma** | lista | Português (Brasil) · Português (Portugal) · English · Español | O idioma em que o Claude escreve notas, rascunhos e avisos. |
| **Fuso horário** | lista | São Paulo (UTC−3) · Manaus (UTC−4) · Lisboa (UTC+0) | As rotinas rodam neste horário. |
| **A semana começa na** | dois botões | domingo · segunda | Vale para a Agenda, o `/planejar-semana` e os gráficos. |
| **Horário de silêncio** | dois campos de hora ("de" e "até") | — | Nesse intervalo o Claude trabalha, mas não manda notificação. Aprovações esperam até de manhã. |
| **Pasta do LifeOS** | só leitura, com um botão | — | Onde ficam a memória, as skills e as rotinas. Para mudar, mova a pasta e reinicie o servidor local. O botão ao lado ("Abrir a Memória") leva a `#/memoria`. |
| **Salvar** | botão | — | Mostra o aviso "Configurações gerais salvas". |

Como fazer:

- **Textos, listas e horas**: altere e saia do campo. O valor é registrado nesse momento, sem aviso.
- **A semana começa na**: clique no dia. Vale na hora, com o aviso "A semana começa na *dia*".
- **Salvar**: clique no fim. No protótipo o botão só mostra o aviso: os campos já valem ao serem alterados.

O horário de silêncio escolhido aqui aparece no texto da seção Notificações.

Onde fica guardado: em memória. **No protótipo isto é simulado:** no produto esses valores viram linhas no `CLAUDE.md` da raiz e no arquivo de configuração do servidor; aqui o nome do sistema fica guardado mas o cabeçalho não muda, e o dia de início da semana não é lido pelas outras telas.

## 5. Aparência (`#/config/aparencia`) — tipo A

### 5.1 Tema

Dois cartões, **Claro** e **Escuro**, cada um com uma miniatura do painel naquele tema. O que está em uso tem a borda laranja, o ponto marcado e a etiqueta **em uso**.

- **Como fazer**: clique no cartão do outro tema. A troca é na hora, na página inteira.
- Clicar no tema que já está em uso não faz nada.
- O tema também troca pelo **botão de sol e lua** do cabeçalho e pelo item **Tema claro / Tema escuro** do menu do perfil. Se você trocar por lá com esta seção aberta, os cartões se atualizam sozinhos.
- **Primeira visita**: o painel segue o tema do seu sistema operacional. Depois que você escolhe, vale a sua escolha.
- **Onde fica guardado**: chave **`lifeos-tema`** do `localStorage`, com `claro` ou `escuro`. É a única configuração desta tela que sobrevive a recarregar a página.
- Trocar o tema marca o passo "tema" dos primeiros passos do Início.

### 5.2 Cenas 3D: Movimento

Uma chave. **Ligada** (o padrão): as cenas 3D giram sozinhas. **Desligada**: ficam paradas, mas ainda dá para girar arrastando.

- **Como fazer**: clique na chave. Avisos: "Cenas 3D paradas" / "Cenas 3D em movimento".
- Vale para a esfera, o skyline, o pipeline, o grafo da memória e os anéis de recuperação do Treino (estes leem o valor quando a tela do Treino abre).
- Se o seu sistema operacional pede menos movimento, as cenas já ficam paradas, com a chave ligada ou não.
- **Onde fica guardado**: em memória (um atributo `data-movimento="parado"` na página). Volta a "ligado" ao recarregar.

O Claude não participa desta seção.

## 6. Notificações (`#/config/notificacoes`) — tipos A e C

"O que chega até você e por onde." A regra do produto: **o resultado sempre fica em Entregas** e o sino do cabeçalho avisa. Aqui você escolhe quais avisos aparecem no sino e quais são também **espelhados no celular** — só o título e o link; o conteúdo continua no LifeOS.

### 6.1 A tabela

Uma linha por tipo de aviso, com duas chaves:

| Coluna | O que é |
|---|---|
| **Quando** | o tipo de aviso e uma explicação |
| **No LifeOS** | se aparece no sino do cabeçalho |
| **Espelhar no celular** | se o título e o link também vão para o celular (pelo conector do Telegram) |

Os tipos de aviso: Aprovação esperando você · Execução falhou · Teto de uso a 80% · Rotina terminou · Recomendação nova · Resumo do dia.

- **Como fazer**: clique numa chave. Vale na hora, com um aviso do tipo "*Aviso*: no LifeOS ligado" ou "*Aviso*: espelho no celular desligado".
- Em telas estreitas a tabela rola para os lados.
- Guardado em memória.

### 6.2 Horário de silêncio e Telegram

Abaixo da tabela, uma linha mostra o **horário de silêncio em vigor**, com o link **mudar em Geral** (`#/config/geral`), e lembra que o espelho no celular usa o conector do Telegram, com o link **Telegram** (`#/config/conectores`).

### 6.3 Enviar uma notificação de teste (tipo A)

- **Como fazer**: clique no botão.
- **Resultado**: uma notificação de exemplo ("Teste: é assim que uma notificação chega") entra no **sino** do cabeçalho, que ganha o contador de não lidas, e aparece o aviso "Notificação de teste enviada: olhe o sino". Clicar nela no sino traz de volta a esta seção.

O que o Claude faz: manda os avisos pelos canais ligados, respeitando o horário de silêncio. **No protótipo isto é simulado:** as chaves não mudam o que o sino mostra.

## 7. Conectores (`#/config/conectores`) — tipos A e B

"As portas do LifeOS para fora: de onde o Claude lê e por onde ele age." O texto do topo traz o link **Permissões**: o que cada conector pode fazer é decidido lá.

No produto, cada conector é um servidor MCP ligado ao Claude Code.

### 7.1 Anatomia

1. A frase de abertura, com o link para Permissões.
2. (Só depois de reconectar) a **faixa verde** "Banco reconectado", com o botão **Reexecutar**.
3. **A caixa dos conectores**: o cabeçalho "*N* ligados de *T*" com o botão **Adicionar**, e uma linha por conector.
4. A **legenda dos tipos**.

### 7.2 Uma linha de conector

| Parte | Conteúdo |
|---|---|
| Ícone e nome | o serviço |
| Etiqueta do **tipo** | oficial · API · local · não oficial (esta em amarelo) |
| Etiqueta do **estado** | **conectado** (verde) · a **mensagem do erro** (vermelho, por exemplo token expirado) · **desligado** |
| Conta | a conta ou a sessão usada |
| Última sincronização | há quanto tempo |
| O que ele permite | uma lista com ✓: ler, criar rascunhos, enviar (com aprovação)… |
| Usado por | as skills e rotinas que dependem do conector (some se nenhuma usa) |
| Observação | um alerta em amarelo, quando há (por exemplo: conector opcional; ponte não oficial) |
| À direita | o botão **Reconectar** (só com erro) e a **chave** de ligar/desligar |

Em telas de até 640 px, o botão e a chave descem para baixo do texto.

Legenda dos tipos (no pé da caixa):

| Tipo | Significado |
|---|---|
| **oficial** | conector mantido pelo próprio serviço |
| **API** | usa a API pública com uma chave sua |
| **local** | roda no seu computador |
| **não oficial** | funciona, mas sem garantia |

### 7.3 Ligar e desligar um conector (tipo A)

- **Como fazer**: clique na chave da linha (a dica diz "Ligar *Nome*" ou "Desligar *Nome*").
- **Resultado**: o estado muda na hora, o contador "*N* ligados" se atualiza e aparece o aviso "*Nome* ligado" ou "*Nome* desligado" (ou "*Nome* ligado, mas ainda com erro: reconecte", quando o token continua vencido). Ao ligar, a última sincronização vira "agora".
- **Conector com o token vencido**: desligar e religar **não** resolve. Ao religar, ele volta ao estado de erro, com o botão "Reconectar" (seção 7.4).
- **O que isso muda para o Claude**: ele só enxerga e age por conectores ligados. Com o conector desligado, as skills e rotinas que dependem dele falham até você religar.
- Guardado em memória.

### 7.4 Reconectar um conector com erro (tipo A)

Quando o token de um conector expira, as execuções que dependem dele falham, a linha mostra o erro em vermelho, o menu lateral mostra o número vermelho e aparece o botão **Reconectar**.

1. Clique em **Reconectar**. O botão fica desativado, com "Reconectando…".
2. Cerca de 1 segundo depois: o conector volta a **conectado**, a última sincronização vira "agora", o número vermelho some do menu e aparece o aviso "Banco reconectado: token novo guardado".
3. No topo surge a **faixa verde**: "Banco reconectado. A execução #… (/check-financas) tinha falhado por causa do token.", com o botão **Reexecutar**.

A partir daí o `/check-financas` **volta a passar**: pelo "Reexecutar" da faixa verde (seção 7.5) ou pelo botão "Rodar /check-financas" da tela de Finanças.

**No protótipo isto é simulado:** não há autorização de verdade. No produto, este passo abre a autorização do serviço.

### 7.5 Reexecutar o que tinha falhado (tipo B)

- **Como fazer**: na faixa verde, clique em **Reexecutar**.
- **Resultado**: nasce uma execução nova do mesmo `/check-financas`, agora sem a falha; aparece o aviso "Tentando de novo. Aviso quando o resultado estiver pronto." e você é levado à entrega dela (`#/entregas/<id>`). A faixa verde some.
- **O que o Claude faz**: roda a skill de novo, lê o extrato, categoriza e fecha a semana. O resultado chega em Entregas. Depois disso, a tela de Finanças passa a mostrar "Extrato sincronizado".

A execução que falhou **não roda sozinha** depois de reconectar: a decisão é sua.

### 7.6 Adicionar um conector (tipo B)

- **Como fazer**: clique em **Adicionar**. Abre o menu **Conectores disponíveis** (seção 13.1).
- **Escolher um da lista**: vira um pedido ao Claude ("Instalar o conector *Nome*", no Sonnet). Aviso: "O Claude está preparando o conector. Aviso quando estiver pronto." Você é levado à entrega do pedido.
- **Outro: pedir ao Claude**: o **chat flutuante** recebe o foco com "conectar o LifeOS com " já escrito; complete e envie.
- **No protótipo isto é simulado:** o conector pedido não entra na lista depois.

## 8. Permissões (`#/config/permissoes`) — tipo A

### 8.1 A regra de ouro

Uma faixa no topo: **"Agir fora do LifeOS sempre passa por você."** Ler é livre. Enviar e criar pedem aprovação, a menos que você libere. **Pagar pede aprovação sempre e não pode ser liberado.**

### 8.2 A tabela de permissões

Uma linha para os **Arquivos do LifeOS** e uma para cada conector que tem permissões. Quatro colunas de ação: **Ler**, **Escrever e criar**, **Enviar**, **Pagar**.

Cada célula é uma destas:

| Célula | Significado |
|---|---|
| Lista com **Livre** (borda verde) | o Claude faz sem perguntar |
| Lista com **Pede aprovação** (borda roxa) | o Claude para e a execução aparece em Aprovações |
| Lista com **Bloqueado** (borda vermelha) | o Claude não faz |
| **—** | a ação não existe naquele conector |
| Etiqueta **sempre aprovação** (com escudo; dica "Não pode ser liberado") | travado: não há lista para mudar. É o caso de Pagar. |

- **Como fazer**: escolha o valor na lista da célula. Vale na hora, com um aviso do tipo "*Conector*: *ação* → **valor**". A cor da borda acompanha.
- **Regra**: as células travadas e as que não se aplicam não podem ser alteradas.
- Em telas estreitas a tabela rola para os lados (ela tem largura mínima de 720 px).
- Guardado em memória.

O que o Claude faz: antes de cada ação fora do LifeOS, confere esta tabela. No produto são as regras de permissão do Claude Code (allow / ask / deny) por ferramenta. **No protótipo isto é simulado:** mudar uma célula não altera o comportamento das execuções de exemplo.

### 8.3 Exceções

Os casos em que você já disse "pode fazer sem perguntar". O Claude **sugere** uma exceção quando você aprova a mesma coisa várias vezes seguidas.

- Cada exceção é uma linha com ✓ e uma **lixeira** (dica: "Remover a exceção").
- **Remover**: clique na lixeira. A linha some na hora (sem confirmação), com o aviso "Exceção removida: volta a pedir aprovação".
- **Estado vazio**: "Nenhuma exceção: tudo que sai do LifeOS pede aprovação."
- Não há botão para criar uma exceção nesta tela.

## 9. Modelos e roteamento (`#/config/modelos`) — tipos A e C

"Qual modelo o Claude usa em cada tipo de tarefa. Tarefas simples em modelos baratos; planejamento e reflexão nos mais capazes." No produto são as opções `--model` e `--effort` do `claude -p`.

### 9.1 Modelo padrão

Uma lista com os quatro modelos: **Haiku 5.5**, **Sonnet 5.5**, **Opus 5.5**, **Fable 5.2**. É o modelo usado quando nenhuma regra se aplica. Ao escolher: aviso "Modelo padrão: *modelo*".

### 9.2 Roteador automático

Uma chave. **Ligado**: nos pedidos avulsos, o Claude escolhe o modelo e o esforço pelo tamanho da tarefa. **Desligado**: tudo vai para o modelo padrão. Aviso: "Roteador automático ligado / desligado".

### 9.3 Regras de roteamento

Uma tabela, uma linha por regra:

| Coluna | Conteúdo |
|---|---|
| **Tipo de tarefa** | o nome da regra e, embaixo, exemplos de skills e rotinas que caem nela |
| **Modelo** | uma lista com os quatro modelos, com uma bolinha da cor do modelo |
| **Esforço** | uma lista: baixo · médio · alto |
| (sem título) | a **lixeira** (dica: "Remover a regra") |

- **Mudar o modelo ou o esforço**: escolha na lista. Aviso: "*Regra* agora usa **Modelo · esforço**".
- **Remover a regra**: clique na lixeira. Sem confirmação. Aviso: "Regra removida: *Regra* volta para o modelo padrão".
- Em telas estreitas a tabela rola para os lados.

### 9.4 Nova regra

- **Como fazer**: clique em **Nova regra**. Abre a janela "Nova regra de roteamento" (seção 13.2). Escreva o tipo de tarefa, escolha o modelo e o esforço e clique em **Criar regra**.
- **Regra**: o tipo de tarefa é obrigatório; com o campo vazio, o botão não faz nada.
- **Resultado**: a regra entra no fim da tabela com a marca "regra sua" no lugar dos exemplos, e aparece o aviso "Regra criada".

### 9.5 Ver o uso por modelo

Um link ao lado de "Nova regra": leva aos **Insights** (`#/insights`).

Tudo nesta seção fica em memória.

## 10. Tetos de uso (`#/config/tetos`) — tipos A e C

"Limites de uso do plano, em % do limite da semana. Ao bater num teto, o Claude para e avisa, em vez de continuar consumindo."

**A unidade é sempre a mesma: % do limite semanal do seu plano.** O uso do Claude vem do plano, e não de um cartão; por isso não há valores em dinheiro.

### 10.1 Uma linha de teto

| Parte | Conteúdo |
|---|---|
| Rótulo e explicação | o que o teto limita |
| Barra | quanto do teto já foi usado. **Muda para a cor de atenção quando o uso chega ao ponto de aviso** (seção 10.4). |
| Texto embaixo da barra | "*X*% usados (*Y*%)": **X** é o uso como fração do limite da semana; **Y** é quanto isso representa **deste teto** |
| Campo, à direita | o teto, em % do limite da semana |

- **Como fazer**: digite o novo valor no campo (as setas andam de 0,5 em 0,5; o mínimo é 0) e saia do campo ou aperte Enter.
- **Resultado**: a barra e o texto se recalculam e aparece o aviso "Teto atualizado para *N*% do limite semanal".
- Um valor vazio ou negativo vira 0.

### 10.2 Os tetos gerais

| Teto | O que limita |
|---|---|
| **Por execução** | o máximo de uma única execução. A explicação diz qual foi a maior da semana. |
| **Por dia** | a soma de tudo que roda no dia |
| **Por semana** | o teto geral da semana. **É o mesmo que aparece no Início e nos Insights**: mudar aqui muda lá, na hora. |

### 10.3 Por rotina (no mês)

Uma linha de teto para cada rotina listada, com o uso dela no mês. Rotinas passivas rodam muitas vezes: o teto por rotina evita surpresa.

### 10.4 Ao chegar perto

| Campo | Controle | O que faz |
|---|---|---|
| **Avisar em** | número, em %, **entre 50 e 100** (de 5 em 5; começa em 80). Um valor fora da faixa é ajustado: abaixo de 50 vira 50, acima de 100 vira 100. | Você recebe uma notificação quando um teto passar deste ponto. É também o ponto em que as barras mudam de cor. Aviso: "Aviso a partir de *N*%". |
| **Ao bater no teto** | dois botões: **Pausar e avisar** (o padrão) · **Só avisar** | Pausar: a rotina fica esperando você aumentar o teto ou o período virar. Só avisar: o Claude continua e te avisa. Aviso: "Ao bater no teto: pausar e avisar" / "…: só avisar". |

Onde fica guardado: em memória. O teto da semana é o único compartilhado com outras telas (o estado de uso que o Início e os Insights leem).

O que o Claude faz: acompanha o uso e para sozinho ao bater num teto. **No protótipo isto é simulado:** os tetos não interrompem as execuções de exemplo.

## 11. Servidor local e Zona de perigo

### 11.1 Servidor local (`#/config/servidor`) — tipos A e C

O servidor local é a **ponte** entre o painel e o Claude Code: lê os arquivos do LifeOS, dispara o `claude -p` e devolve o andamento ao painel. Roda no seu computador e só aceita conexões dele mesmo.

Um aviso no topo deixa claro: **"Neste protótipo a ponte é simulada."** O painel roda com dados de exemplo e nada é executado no seu computador.

| Região | Conteúdo |
|---|---|
| **Estado da ponte** | um ponto verde pulsando, "Ponte no ar" (ou "no ar · rotinas pausadas", se você pausou tudo na Zona de perigo), a etiqueta "simulada" e o botão **Reiniciar** |
| Os pares | Endereço · versão do Claude Code · Pasta do LifeOS · **Último batimento** (atualiza a cada segundo) · **Na fila agora** ("*N* rodando · *N* na fila · *N* esperando você", ao vivo) · Execuções ao mesmo tempo (até 2) · No ar desde |
| **Como ligar** | o comando que sobe o servidor (`lifeos servir --porta … --pasta …`) e o botão **Copiar** |
| **Últimas linhas** | um registro, com a hora, das 7 execuções mais recentes e, no fim, "batimento ok" |

Ações:

- **Reiniciar** (tipo A): mostra o aviso "Ponte reiniciada (simulada): nenhuma execução foi interrompida". No protótipo é só o aviso.
- **Copiar** (tipo A): copia o comando para a área de transferência e mostra "Comando copiado".

O registro mostra, para cada execução: "concluída", "falhou", "parada: aguardando aprovação", "na fila", "cancelada" ou, para a que está rodando, o comando `claude -p "…" --model …`. Ele e a linha "Na fila agora" se atualizam sozinhos a cada mudança nas execuções.

### 11.2 Zona de perigo (`#/config/perigo`) — tipo A

"Ações que mudam muita coisa de uma vez. As que param ou desligam algo pedem confirmação." A caixa tem a borda vermelha. Retomar as rotinas e exportar não pedem.

| Ação | Botão | Confirmação | Resultado |
|---|---|---|---|
| **Pausar todas as rotinas** | **Pausar tudo** (vermelho) | janela "Pausar todas as rotinas?", que diz quantas **rotinas ligadas** param | As rotinas param de rodar sozinhas; as execuções em andamento terminam. Você ainda pode pedir coisas e rodar skills à mão. Aviso: "Rotinas pausadas. Retome aqui quando quiser." A linha passa a "Retomar todas as rotinas". |
| **Retomar todas as rotinas** | **Retomar** | não pede | Aviso: "Rotinas retomadas". A linha volta a "Pausar todas as rotinas". |
| **Desligar todos os conectores** | **Desligar todos** (vermelho) | janela "Desligar todos os conectores?" | Todos os conectores ficam desligados e você é levado a `#/config/conectores`, onde religa um a um. Aviso: "Conectores desligados". |
| **Apagar o histórico de execuções** | **Apagar histórico** (vermelho) | janela "Apagar o histórico de execuções?", com "Isto não pode ser desfeito." | Remove os registros da Atividade e os números dos Insights; as notas não são tocadas. **No protótipo nada é apagado**: só aparece o aviso "Protótipo: nada foi apagado". |
| **Exportar tudo** | **Exportar** | não pede | Um .zip com a memória, as skills, as rotinas e estas configurações. **No protótipo nenhum arquivo é gerado**: aviso "Exportação pedida (protótipo: nenhum arquivo foi gerado)". |

O estado "rotinas pausadas" aparece também no cabeçalho da seção Servidor local. Fica em memória.

O que o Claude faz: com as rotinas pausadas, ele só trabalha quando você pede.

## 12. O que fica guardado e onde

| O quê | Onde | Sobrevive a recarregar? |
|---|---|---|
| Tema (claro ou escuro) | `localStorage`, chave **`lifeos-tema`** | **Sim** |
| Movimento das cenas 3D | atributo `data-movimento` da página, em memória | Não |
| Geral (nome, tratamento, idioma, fuso, semana, silêncio) | em memória | Não |
| Conectores (ligado, desligado, reconectado) | em memória | Não |
| Permissões e exceções | em memória | Não |
| Modelo padrão, roteador e regras | em memória | Não |
| Tetos por execução, por dia e por rotina; ponto de aviso; o que fazer ao bater | em memória | Não |
| Teto da semana | em memória, no estado de uso que o Início e os Insights leem | Não |
| Chaves das notificações | em memória | Não |
| Rotinas pausadas | em memória | Não |

"Em memória" quer dizer: vale enquanto a página estiver aberta, mesmo saindo de Configurações e voltando; volta ao padrão ao recarregar.

Não há estados de carregamento. O único estado de erro da tela é o do conector (seção 7.4).

## 13. Menus e janelas

### 13.1 Menu "Conectores disponíveis" (botão Adicionar)

| Item | O que faz |
|---|---|
| Google Drive · Slack · Strava · Spotify | pede ao Claude para instalar aquele conector (seção 7.6) |
| **Outro: pedir ao Claude** | abre o chat flutuante com "conectar o LifeOS com " já escrito |

Fecha ao escolher um item, ao clicar fora, ao clicar de novo em "Adicionar" ou com Esc.

### 13.2 Janela "Nova regra de roteamento"

| Campo | Controle | Padrão |
|---|---|---|
| **Tipo de tarefa** | texto (com o foco ao abrir) | vazio; obrigatório |
| **Modelo** | lista com os quatro modelos | Sonnet 5.5 |
| **Esforço** | lista: baixo · médio · alto | médio |

O cabeçalho tem o **×** de fechar. Botões: **Cancelar** e **Criar regra**. Fecha sem criar no ×, em "Cancelar", com Esc ou com um clique fora. Enter no campo não cria a regra: é preciso clicar em "Criar regra".

### 13.3 Janela de confirmação (Zona de perigo)

Um título com a pergunta, um texto com a consequência e dois botões: **Cancelar** e o botão vermelho da ação (**Pausar tudo**, **Desligar todos** ou **Apagar histórico**). Fecha sem fazer nada em "Cancelar", com Esc ou com um clique fora.

## 14. Tabela-resumo

| Ação | Como fazer | Resultado |
|---|---|---|
| Abrir Configurações | avatar do cabeçalho → Configurações | `#/config`, na seção Geral |
| Ir direto aos conectores | avatar → Conectores | `#/config/conectores` |
| Trocar de seção | clicar no item do menu lateral | a seção abre, com endereço próprio |
| Mudar nome, idioma, fuso ou silêncio | Geral → alterar o campo | registrado ao sair do campo |
| Mudar o primeiro dia da semana | Geral → "domingo" ou "segunda" | vale na hora |
| Trocar o tema | Aparência → clicar no cartão do tema | troca na hora; fica em `lifeos-tema` |
| Parar o giro das cenas 3D | Aparência → chave Movimento | cenas paradas até recarregar |
| Escolher o que avisa e por onde | Notificações → chaves da tabela | vale na hora |
| Testar uma notificação | Notificações → "Enviar uma notificação de teste" | aparece no sino |
| Ligar ou desligar um conector | Conectores → chave da linha | o Claude deixa de (ou volta a) usar o conector |
| Reconectar um conector com erro | Conectores → "Reconectar" | volta a "conectado"; surge "Reexecutar" |
| Reexecutar o que falhou | Conectores → "Reexecutar", na faixa verde | execução nova; você vai para a entrega |
| Adicionar um conector | Conectores → "Adicionar" → escolher | um pedido ao Claude; você vai para a entrega |
| Mudar uma permissão | Permissões → lista da célula | Livre, Pede aprovação ou Bloqueado |
| Remover uma exceção | Permissões → lixeira | a ação volta a pedir aprovação |
| Mudar o modelo padrão | Modelos → lista | vale na hora |
| Ligar ou desligar o roteador | Modelos → chave | vale na hora |
| Mudar modelo ou esforço de uma regra | Modelos → listas da linha | vale na hora |
| Criar uma regra | Modelos → "Nova regra" → preencher → "Criar regra" | regra no fim da tabela |
| Remover uma regra | Modelos → lixeira | o tipo de tarefa volta ao modelo padrão |
| Mudar um teto | Tetos → digitar a % no campo | barra e texto recalculados |
| Mudar o ponto de aviso | Tetos → "Avisar em" | as barras mudam de cor a partir dele |
| Escolher o que acontece no teto | Tetos → "Pausar e avisar" ou "Só avisar" | vale na hora |
| Copiar o comando do servidor | Servidor local → botão de copiar | comando na área de transferência |
| Pausar ou retomar as rotinas | Zona de perigo → "Pausar tudo" (confirma) / "Retomar" | o Claude para de (ou volta a) rodar sozinho |
| Desligar todos os conectores | Zona de perigo → "Desligar todos" → confirmar | todos desligados; vai para Conectores |

## 15. Ligações com outras telas

| Tela | Ligação |
|---|---|
| **Cabeçalho** | o menu do perfil é a entrada; o botão de sol e lua troca o mesmo tema; o sino recebe a notificação de teste |
| **Insights** | "Ver o uso por modelo" (Modelos) leva para lá; o teto da semana é o mesmo; o link "ajustar" de lá traz a Tetos |
| **Início** | o widget de uso do plano usa o mesmo teto da semana |
| **Entregas** | "Adicionar" um conector e "Reexecutar" levam à entrega do pedido |
| **Aprovações** | o que está como "Pede aprovação" em Permissões é o que faz uma execução parar lá; Aprovações traz links para cá |
| **Finanças** | o botão "Reconectar" da faixa do extrato traz a Conectores; depois de reexecutar, a faixa de lá passa a "Extrato sincronizado" |
| **Memória** | o botão ao lado da Pasta do LifeOS (Geral) abre a Memória |
| **Rotinas e Skills** | os conectores listam as skills e rotinas que os usam; pausar tudo, na Zona de perigo, vale para todas as rotinas |
| **Chat flutuante** | "Outro: pedir ao Claude", no menu Adicionar, escreve o início do pedido no chat |

### O que pode ser usado como contexto no chat flutuante

A etiqueta do chat mostra a seção aberta ("Configurações", em `#/config`; "Configurações › *Seção*" nas subrotas) e a mensagem leva esse nome como contexto. Clicar no × da etiqueta tira a tela do contexto. Nenhuma seção tem um trecho de texto que o chat cite na resposta: vai só o nome da tela.

## 16. Tour da área

As duas rotas (`config` e `config/:sec`) compartilham um tour só. O motor pula as regiões que não estão na tela, então cada seção mostra **o menu, o resumo da seção e as regiões dela**:

| Seção | Regiões (além de "As seções") |
|---|---|
| Geral | Geral · Nome do sistema · Como o Claude te chama · Idioma · Fuso horário · A semana começa na · Horário de silêncio · Pasta do LifeOS · Salvar |
| Aparência | Aparência · Tema claro ou escuro · Movimento das cenas 3D |
| Notificações | Notificações · O que avisa e por onde · Silêncio e Telegram · Notificação de teste |
| Conectores | Conectores · Reexecutar o que tinha falhado (só depois de reconectar) · Ligados e Adicionar · Um conector · Ligar e desligar · Reconectar (só com um conector em erro) · Os tipos de conector |
| Permissões | Permissões · A regra de ouro · A tabela de permissões · Exceções |
| Modelos e roteamento | Modelos e roteamento · Modelo padrão · Roteador automático · Regras de roteamento · Nova regra · Ver o uso por modelo |
| Tetos de uso | Tetos de uso · Teto por execução · Teto por dia · Teto por semana · Teto por rotina · Avisar em · Ao bater no teto |
| Servidor local | Servidor local · A ponte é simulada · Estado da ponte · Reiniciar · Como ligar · Últimas linhas |
| Zona de perigo | Zona de perigo · Pausar todas as rotinas · Desligar todos os conectores · Apagar o histórico de execuções · Exportar tudo |

O menu "Conectores disponíveis", a janela "Nova regra de roteamento" e as janelas de confirmação só existem depois de um clique: o tour os explica na região do botão que os abre.

## 17. Com a ponte (o produto)

Tudo acima descreve o protótipo, em que a ponte é simulada (o aviso do §11.1). Com a ponte de verdade (o `index.html` servido por ela), a tela é `front/assets/paginas/config-real.js`: as mesmas nove seções e o mesmo desenho, agora lendo e gravando de verdade (`front/assets/clientes/config.js`; as rotas em `ponte/src/api/config.ts`, `integracoes.ts` e `notificacoes.ts`). Cada seção lê `GET /api/config/<seção>` (ou `GET /api/conectores`, `GET /api/servidor`) e grava com `PUT`, otimista: a tela muda na hora e, se a ponte recusar, volta ao que era e mostra o motivo no aviso.

| O quê | Como |
| --- | --- |
| Onde fica | `.lifeos/config.json` do cofre (vai junto com o cofre, no git): Geral (nome, tratamento, idioma, semana), Aparência (movimento), a tabela de Notificações, Modelos e Tetos. O fuso e o motor são da máquina: `config.json` da pasta de configuração da ponte (fora do cofre); as variáveis `LIFEOS_FUSO` e `LIFEOS_MOTOR` vencem o arquivo quando a ponte reinicia. O horário de silêncio fica em `.lifeos/preferencias.json`, chave `notificacoes.silencio`. As permissões e os conectores, em `.claude/settings.json` do cofre. O tema continua em `lifeos-tema`, no navegador. |
| Arquivo quebrado | Um `.lifeos/config.json` que não dá para ler: as seções mostram os padrões, com um aviso, e gravar dá 409, sem tocar no arquivo. O mesmo para um `.claude/settings.json` quebrado, em Permissões e Conectores. |
| Geral | Cada campo grava ao sair dele; **Salvar** grava os textos de uma vez. Fuso: São Paulo, Manaus, Recife, Rio Branco ou Lisboa (a API aceita qualquer nome IANA); vale na hora, o "hoje" do LifeOS passa a ser o dele e as rotinas são reagendadas. A semana vale para o teto da semana. Silêncio: os dois campos, ou nenhum (sem silêncio); a casca segura os avisos fora da aba nesse intervalo. A pasta é só leitura: trocar é na Zona de perigo. |
| Aparência | O Movimento vale ao abrir o LifeOS (a fatia `config` de `GET /api/estado`), em qualquer navegador. |
| Notificações | A tabela (`aprovacao`, `problema`, `teto`, `rotina`, `recomendacao`, `resumo`, cada um com "No LifeOS" e "Espelhar no celular") é gravada. **Enviar uma notificação de teste** é `POST /api/notificacoes/teste`: o "Aviso de teste" entra no sino (e abre Entregas). |
| Conectores | `GET /api/conectores`: os servidores que o Claude viu no último `system/init` (as ferramentas `mcp__<servidor>__…`, menos as do próprio LifeOS) e os do `.mcp.json` do cofre. Cada linha: o nome, o tipo (oficial para os da conta do Claude; local ou API para os do `.mcp.json`), o estado (**conectado**, **desligado** ou **ainda não visto pelo Claude**), a origem, quantas ferramentas e o que ele permite (deduzido dos nomes das ferramentas). Não há OAuth do LifeOS, então **Adicionar** e **Reconectar** não existem: a faixa do topo manda ligar no claude.ai → Configurações → Conectores, e **Reler os conectores** (`POST /api/motor/conectores`) relê a lista sem mandar mensagem ao modelo. |
| Ligar e desligar um conector | `POST /api/conectores/:id/ligar` com `{ ligado }` grava o `.claude/settings.json`: desligar um da conta põe o servidor em `deniedMcpServers` e `mcp__<id>__*` em `permissions.deny`; um do `.mcp.json` vai para `disabledMcpjsonServers` (ligar, para `enabledMcpjsonServers`). Ligar tira só o que o LifeOS pôs: um `deny` escrito à mão dá 409, com a linha a tirar. Desligado conta como sem conector: o E-mail volta à caixa de demonstração, o espelho não é atualizado e a fila de ações recusa as mudanças no Google. |
| Telegram | Pelo plugin de canais do próprio Claude Code: o LifeOS não tem integração com o Telegram. |
| Permissões | A tabela é a lista de regras de `permissions` do `.claude/settings.json`: `allow` é **Livre**, `ask` é **Pede aprovação**, `deny` é **Bloqueado**, com a lixeira para tirar e **Uma regra nova** (o nome de uma ferramenta, como `mcp__claude_ai_Gmail__create_draft`, ou uma regra com caminho, como `Edit(/leituras/**)`). As proteções do LifeOS (`Bash`, a leitura de `.env*` e da configuração da ponte, a escrita em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/`, `.mcp.json` e nos `CLAUDE.md`) aparecem como **sempre bloqueado** e não saem do `deny`. A ponte recusa (422, com o motivo) pôr em Livre o que pede aprovação sempre: publicar, pagar, as ferramentas que mudam o próprio LifeOS (regras, apps, skills), apagar por um conector, um curinga `mcp__…*`, um caminho protegido ou o shell. Uma regra fica numa lista só. |
| Modelos | **Modelo padrão do chat** (Haiku, Sonnet, Opus, Fable; começa em Sonnet), o **Roteador** e as regras, cada uma com o alvo (uma skill, `/nome`, ou o id de uma rotina), o modelo e o esforço (o de quem disparou, baixo, médio, alto ou máximo). Com o roteador ligado, antes de cada execução vale a regra da rotina e, sem ela, a da skill; o modelo vai para a execução, nunca para a skill. Desligado, ou sem regra, vale o modelo de quem disparou. |
| Tetos | Em **% do limite semanal do plano do Claude** (o mesmo número do `/usage`, que a ponte lê no Claude Code sem chamar o modelo): **Por execução** (padrão 3% da semana; a barra é a execução que mais usou na semana, ≈), **A semana inteira** (80%), **Ao chegar no teto** (**Pausar e avisar** ou **Só avisar**, o padrão), o **padrão de cada rotina** e o de cada rotina (10%, a soma do que ela usou na semana do plano) e, em "Enquanto não há histórico", o **limite de custo por execução** em US$ (padrão 1). Em cima, a semana do plano agora e quando reinicia (sem leitura, o motivo). Com **pausar**, a execução que começaria com a semana (ou a rotina) no teto não começa e vira entrega `problema` ("Não comecei: o teto de uso já foi usado"). O teto por execução vira o `maxBudgetUsd` pela média do histórico (soma do custo ÷ soma dos % medidos; a tela diz quanto vale 1%); sem histórico, vale o limite em US$; a que passa dele no meio vira `problema`. Chegar ao teto avisa uma vez por semana do plano, se "Teto de uso" estiver ligado no LifeOS em Notificações. Uma configuração antiga em US$ é migrada (os tetos em % vão para os padrões; pausar/avisar fica). Detalhes: arquitetura §22.3. |
| Servidor local | `GET /api/servidor`, relido a cada 5 s: "Ponte no ar", o endereço (`http://127.0.0.1:<porta>`), o Claude Code (a versão e se há login, de `GET /api/motor`), a pasta, o **Motor**, a fila ("N rodando · N na fila · N esperando você"), até 2 execuções ao mesmo tempo, no ar desde e a versão. **Reindexar** (`POST /api/servidor/reindexar`) refaz o índice do cofre no lugar do Reiniciar. Trocar o motor (Claude Code ou simulado) pede confirmação, é `POST /api/servidor/motor`, vale para as próximas execuções e a página recarrega. Com o motor simulado, um aviso diz que é o modo de demonstração. **Como ligar** mostra `LIFEOS_PORTA=… LIFEOS_COFRE=… npm start`. As **Últimas linhas** são os pedidos recentes à API (método, caminho sem a query, status e tempo), nunca o token. |
| Zona de perigo | **Pausar todas as rotinas** pausa cada rotina ligada (`POST /api/rotinas/:id/pausar`); religar é em Rotinas. **Desligar todos os conectores** desliga um a um e leva a Conectores. **Apagar os dados operacionais** (digite "apagar") apaga do banco da ponte as execuções, a Atividade, as aprovações, o índice das entregas, o sino e os números dos Insights; as notas, inclusive `entregas/`, ficam. **Voltar o cofre de demonstração ao início** (digite "recomeçar"). **Trocar o cofre** (digite "trocar"): outra pasta, vazia, com as suas notas ou com um cofre de demonstração novo; o de agora não é tocado. Essas três são `POST /api/servidor/perigo`, recusam (409) enquanto há execução rodando, na fila ou esperando você, e recarregam a página. **Levar tudo** copia o caminho da pasta: o cofre é uma pasta com git, e não há .zip. |

**Limites com a ponte.** Da tabela de Notificações, só "No LifeOS" de "Teto de uso" muda o que acontece hoje: as outras chaves ficam gravadas, o sino recebe os avisos do mesmo jeito, e "Espelhar no celular" não manda nada, porque o LifeOS não tem conector de mensagens. O nome do sistema, o tratamento, o idioma e o modelo padrão do chat ficam gravados em `.lifeos/config.json`, mas nenhuma outra parte do LifeOS os lê ainda. Não existem, com a ponte, o teto por dia, as Exceções de Permissões, o número vermelho de conector com erro no menu nem o "Retomar" da Zona de perigo.
