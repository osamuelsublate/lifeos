# 09 · A aba Claude (a máquina): Visão geral, Skills, Rotinas, Atividade e Insights

Este documento cobre a aba **Claude** do LifeOS, que tem cinco partes:

- **Visão geral** (`#/claude`): o resumo de como o Claude está trabalhando.
- **Skills** (`#/skills` e `#/skills/:nome`): o que ele sabe fazer.
- **Rotinas** (`#/rotinas` e `#/rotinas/:id`): o que ele faz sozinho, na hora marcada.
- **Atividade** (`#/atividade` e `#/atividade/:id`): cada vez que ele trabalhou (uma execução).
- **Insights** (`#/insights`): quanto do plano foi usado e onde dá para usar menos.

Código de referência: `assets/paginas/claude.js`, `assets/paginas/skills.js`, `assets/paginas/skills.css`, `assets/paginas/rotinas.js`, `assets/paginas/atividade.js`, `assets/paginas/insights.js`, `assets/dados/skills.js`, `assets/loja.js` (execuções, skills, rotinas, `uso`, `plano`, `FLUXOS`), a função `pipeline` de `assets/tres.js` e a casca em `assets/app.js` (a faixa interna, o chat, os atalhos).

Os três tipos usados abaixo: **A** só o front (você mexe direto, sem IA); **B** você pede, o Claude faz; **C** o Claude faz sozinho (rotina agendada).

---

## 0. As regras que explicam a aba inteira

1. **A aba Claude é controle, não resultado.** Aqui você confere e ajusta *como* o Claude trabalha. O que ele produz (um plano, um resumo, um achado) chega em **Entregas**. Por isso quase toda ação que cria trabalho nesta aba (criar skill, editar skill, criar rotina, rodar agora) termina te levando para `#/entregas/<id>`.
2. **Skill não carrega modelo.** Uma skill diz **o que** fazer. Quem define o modelo é **quem roda**:
   - no pedido avulso, o **chat** (o botão de modelo na barra do chat);
   - na execução agendada, a **rotina** (o seletor "Modelo" na página da rotina).
   O `SKILL.md` mostrado no app não tem linha de modelo: o cabeçalho tem só `name` e `description`.
3. **"Rodar" abre o chat.** O botão **Rodar** de uma skill não dispara nada sozinho: ele abre o chat flutuante com `/nome-da-skill ` já escrito. Você completa (se quiser) e envia. A skill roda no modelo que estiver escolhido no chat.
4. **O uso é mostrado em % do plano, nunca em dinheiro.** O Claude roda no plano (sem cobrança por uso). Todo número de consumo nesta aba é uma **fração do limite semanal do plano**. Ver a seção 0.1.
5. **Só o que nasce de rotina vai para Aprovações.** Uma rotina que chega a um passo que age fora do LifeOS (enviar, criar, pagar) para e espera o seu ok; essa parada aparece em **Aprovações** (e na página da execução, em Atividade). Ação que você clica na tela vale na hora; sugestão acionada na tela abre o chat flutuante.

Como isso aparece no código (`loja.js`, função `passo`):

- Execução **de rotina** ou **de uma tarefa delegada**: ao chegar na etapa de aprovação, fica **Aguardando você** e vai para Aprovações.
- Execução que **você pediu** (pelo chat, por "Rodar" ou por um botão): **o pedido já é o ok**. A etapa de aprovação passa direto e os registros dela ganham a linha "o seu pedido já é o ok: seguiu sem passar por Aprovações".
- **Exceção**: o fluxo marcado com `revisar` (`/publicar-artefato`, que leva algo para fora do LifeOS) para em Aprovações mesmo quando é você que pede.

As divergências que ainda restam estão na seção 8.3.

### 0.1 Como o uso vira "% do plano"

- As execuções guardam o consumo numa **unidade interna** (`custo`). A semana inteira vale `LIMITE = 15` nessa unidade (`app.js`).
- Toda tela chama `app.usd(valor)`, que hoje devolve **uma porcentagem do limite da semana** (`valor / 15 × 100`). O nome antigo (`usd`) foi mantido só para não mexer nas páginas.
- Formato do texto (`pctTxt`): `0%` quando é zero; `<0,1%` abaixo de 0,1; uma casa decimal com vírgula abaixo de 10 (ex.: `1,9%`, e `2%` em vez de `2,0%`); número inteiro a partir de 10 (ex.: `45%`).
- Os **limites do plano** ficam em `loja.plano`:

| Limite | Campo | O que é |
|---|---|---|
| Sessão atual | `plano.sessao` (`pct`, `reinicia`) | A janela de **5 horas**. Reinicia sozinha. |
| Semana, todos os modelos | `plano.semana` (`pct`, `reinicia`) | `pct` é calculado: `uso.gastoSemana / uso.teto`, arredondado. |
| Semana do Opus | `plano.opus` (`pct`, `reinicia`) | O limite semanal só do Opus. |

- `loja.uso` guarda o consumo da semana (`gastoSemana`), o teto da semana (`teto`, o mesmo 15), a mistura de modelos por número de execuções (`mix`) e a parte das leituras que veio do cache (`cache`).
- **Onde cada limite aparece**: a **semana** aparece na Visão geral e em Insights; a **sessão de 5 h** aparece na Visão geral ("sessão atual em N%"); os **três juntos** (sessão, semana, semana do Opus, cada um com a hora em que reinicia) aparecem no widget "Uso do plano" do Início, que leva para Insights. A tela de Insights em si não desenha a sessão nem a semana do Opus (ver seção 8).

### 0.2 O que é simulado no protótipo

No produto real, o servidor local lê os arquivos do LifeOS e dispara `claude -p`. No protótipo isto é simulado:

- `loja.js` guarda as execuções em memória e avança cada uma **uma batida por segundo**: as etapas andam, os registros aparecem linha a linha, o uso e os tokens sobem em proporção.
- Rodam **no máximo duas execuções ao mesmo tempo**; as outras ficam "na fila".
- Skills, rotinas, permissões, aprendizados, históricos e números de uso são dados de exemplo (`dados/skills.js`, `dados/_volume.js`).
- **Nada desta aba fica gravado ao recarregar a página**, com uma exceção (seção 7). Mudanças de permissão, teto, horário, modelo, chave ligada/pausada e recomendações valem enquanto a página está aberta.

---

## 1. Navegação interna da aba Claude

### 1.1 Como chegar

| Caminho | Leva para |
|---|---|
| Aba **Claude** no cabeçalho | `#/claude` (Visão geral). A aba fica acesa em qualquer uma das cinco partes. |
| Faixa interna (abaixo das abas) | Visão geral, Skills, Rotinas, Atividade, Insights. |
| Teclado: `g` e depois `c` | `#/claude` |
| Teclado: `g` e depois `s` | `#/skills` |
| Teclado: `g` e depois `r` | `#/rotinas` |
| Teclado: `g` e depois `a` | `#/atividade` |
| Menu do perfil → **Uso do plano** | `#/insights` (Insights não tem atalho `g`). |
| Menu **+** do cabeçalho → Nova skill / Nova rotina | `#/skills` / `#/rotinas` (abre a lista; a janela de criar você abre lá). |

Os atalhos `g` + letra só valem fora de campos de texto, e a segunda tecla tem 1,2 segundo para chegar.

O número ao lado da aba **Claude** é quantas execuções estão **em andamento** (rodando ou na fila).

### 1.2 A faixa interna

É desenhada pela casca (`app.js`, `SUB_CLAUDE`) no topo das cinco partes, com cinco links: **Visão geral**, **Skills**, **Rotinas**, **Atividade**, **Insights**. O link da parte atual fica aceso, inclusive nas páginas de detalhe (dentro de uma skill, "Skills" fica aceso). Tipo **A**.

### 1.3 As rotas

| Rota | Tela | Trilha no cabeçalho |
|---|---|---|
| `claude` | Visão geral | LifeOS / Claude |
| `skills` | Lista de skills | LifeOS / Claude / Skills |
| `skills/:nome` | Página de uma skill (`:nome` é o nome sem a barra) | … / Skills / `/nome` |
| `rotinas` | Lista de rotinas (ou a semana) | LifeOS / Claude / Rotinas |
| `rotinas/:id` | Página de uma rotina | … / Rotinas / nome da rotina |
| `atividade` | Lista de execuções | LifeOS / Claude / Atividade |
| `atividade/:id` | Página de uma execução | … / Atividade / `#id` |
| `insights` | Insights | LifeOS / Claude / Insights |

Endereço que não existe (uma skill, rotina ou execução desconhecida) mostra uma caixa "não existe" com um botão para voltar à lista. As abas internas de uma skill, o filtro da Atividade e o período dos Insights **não** entram no endereço.

### 1.4 O tour de cada tela

A tecla `?` (ou o botão de ajuda do cabeçalho, ou `?tour` no endereço) abre o tour da tela atual. As oito rotas têm tour, e todas começam pela faixa interna.

---

## 2. Visão geral (`#/claude`)

### 2.1 O que é e para que serve

É o resumo da máquina: quantas skills existem, quantas rotinas estão ligadas, o que está rodando, quanto do plano foi usado na semana e as últimas execuções. Serve de porta de entrada para as outras quatro partes. Os números se atualizam sozinhos enquanto algo roda.

### 2.2 Anatomia da tela

De cima para baixo, da esquerda para a direita:

1. **Título e subtítulo**: "Claude" e uma frase, com o link **Entregas** (`#/entregas`).
2. **Botão "Pedir algo"** (à direita do título).
3. **Quatro cartões** (uma faixa): Skills, Rotinas, Atividade, Insights.
4. **Coluna principal**: a caixa **Agora e há pouco**.
5. **Coluna lateral**: **As três regras dele** e **Uso da semana**.

Até 1012 px de largura a lateral desce para baixo da coluna principal.

### 2.3 Pedir algo (tipo B)

- **O que faz**: leva o cursor ao chat flutuante (reabre o chat se ele estiver minimizado). É o mesmo que apertar `/` ou Ctrl+K (Cmd+K no Mac).
- **Como fazer**: clique em **Pedir algo**, escreva e aperte Enter. Para rodar uma skill, comece com `/`.
- **O que o Claude faz**: um pedido que começa com um verbo de ação ou com `/` vira uma execução, no modelo escolhido no chat. O resultado chega em Entregas e o chat avisa.

### 2.4 Os quatro cartões (tipo A)

Cada cartão é um link para a parte.

| Cartão | Número em destaque | Leva para |
|---|---|---|
| Skills | "N coisas que ele sabe fazer" (total de skills) | `#/skills` |
| Rotinas | "N rodando sozinhas" (rotinas ligadas) | `#/rotinas` |
| Atividade | "N em andamento" (rodando + na fila) e, se houver, "· N falhas" | `#/atividade` |
| Insights | "N% do limite semanal" (o uso da semana) | `#/insights` |

### 2.5 Agora e há pouco (tipos B e C)

Mostra as **6 execuções mais recentes**. Cada linha:

- o **ícone do estado** (concluída, rodando, na fila, falhou, aguardando você, cancelada);
- o **título**, que abre a execução em `#/atividade/<id>`;
- **quem disparou**: "rotina", "de uma tarefa" ou "você pediu";
- o **modelo** (bolinha colorida e nome);
- **ver o resultado**, quando a execução já tem entrega (abre `#/entregas/<id>`);
- à direita, o **uso** (% do limite da semana; some no celular) e **há quanto tempo** começou.

No cabeçalho da caixa, **Ver toda a atividade** abre `#/atividade`.

### 2.6 As três regras dele (tipo A)

Texto fixo: nunca age fora do LifeOS sem o seu ok; o resultado mora em Entregas; respeita o teto de uso de cada rotina.

### 2.7 Uso da semana (tipo A)

- Uma **barra** com a fração do limite semanal já usada.
- Uma linha: "N% do limite semanal · sessão atual em N% · N% das leituras vieram do cache".
- Não tem link próprio: o detalhe fica em Insights (o cartão ao lado leva até lá).

### 2.8 Resumo

| Ação | Como fazer | Resultado |
|---|---|---|
| Pedir algo ao Claude | "Pedir algo", ou `/`, ou Ctrl+K | O cursor vai para o chat flutuante. |
| Abrir uma das partes | Clique num cartão ou na faixa interna | Abre Skills, Rotinas, Atividade ou Insights. |
| Abrir uma execução recente | Clique no título em "Agora e há pouco" | `#/atividade/<id>` |
| Abrir o resultado de uma execução | "ver o resultado" na linha | `#/entregas/<id>` |
| Ver todas as execuções | "Ver toda a atividade" | `#/atividade` |

---

## 3. Skills

### 3.1 O que é uma skill

Uma skill é **um arquivo `SKILL.md`** que o Claude segue passo a passo. Fica em `.claude/skills/<nome>/SKILL.md`, dentro da pasta do LifeOS: é texto, dá para ler, editar e versionar. O nome da skill é o comando (`/nome`).

Uma skill descreve: quando usar, os passos, as regras, exemplos e os arquivos que lê e escreve. **Ela não diz com qual modelo rodar** (regra 2 da seção 0).

No protótipo, o `SKILL.md` exibido é **gerado a partir dos dados da skill** (`markdown()` em `skills.js`); não há um arquivo de verdade por trás.

### 3.2 A lista (`#/skills`)

#### Anatomia

1. **Título** "Skills", o subtítulo e o botão **Nova skill**.
2. **Coluna principal**: a faixa de **busca e ordem**; a **caixa da lista**.
3. **Coluna lateral**: **E o modelo?**, **Sugestões do Claude**, **Onde ficam**.

#### Busca (tipo A)

- Campo "Achar uma skill". Filtra enquanto você digita.
- Procura no **nome**, na **descrição** e nos **conectores** (sem diferenciar maiúsculas).
- O cabeçalho da lista mostra "N skills" (ou "1 skill") com o que sobrou.
- **Estado vazio**: "Nenhuma skill. Nada bate com esse filtro. Quer que o Claude crie uma?" e o botão **Criar “texto digitado”**, que pede a skill na hora com esse texto (sem abrir a janela).

Não há outros filtros além da busca: o botão ao lado só muda a ordem.

#### Ordem (tipo A)

O botão ao lado da busca mostra a ordem atual e abre o menu **Ordenar por**:

| Opção | Ordena por |
|---|---|
| Mais usadas (padrão) | número de usos, do maior para o menor |
| Usadas há pouco | data da última execução, da mais recente |
| Nome | ordem alfabética |

O ✓ marca a atual. Clicar de novo no botão fecha o menu. Busca e ordem voltam ao padrão quando você sai da tela.

#### O que cada linha mostra

Da esquerda para a direita:

- **Nome** (em letra de código): é o comando. Clicar abre `#/skills/<nome>`.
- Etiqueta **pede aprovação**: a skill tem uma etapa que age fora do LifeOS. Quando uma rotina ou uma tarefa a dispara, ela para ali e espera o seu ok; quando é você que roda, passa direto (o pedido já é o ok).
- Etiqueta **rotina** (com relógio): uma rotina dispara esta skill sozinha.
- **Descrição** (uma linha).
- **N usos**.
- **Conectores** que ela usa (ícone e nome) ou "só a memória".
- **Última execução**: ícone do estado, `#id` (abre em Atividade, quando é uma execução recente) e há quanto tempo.
- À direita: o **mini gráfico** dos usos por semana nas últimas 12 semanas (some no celular) e o botão **Rodar**.

#### Rodar (tipo B)

- **Como fazer**: clique em **Rodar** na linha (ou na página da skill).
- **O que acontece**: o chat flutuante abre (sai do minimizado, se estiver), recebe o texto `/nome ` com um espaço no fim, e o cursor fica depois dele. **Nada roda ainda.**
- Complete o pedido se quiser (ex.: `/planejar-semana sem reuniões na sexta`) e aperte **Enter**.
- **O que o Claude faz**: o envio cria uma execução com o **modelo escolhido no chat** (o botão de modelo na barra). O chat responde "Combinado…" com o cartão **Acompanhar o pedido** (abre a entrega) e avisa de novo quando fica pronto.
- A execução aparece na aba Execuções da skill e em Atividade, com "você pediu".
- **Skill com etapa de aprovação**: rodada por você, ela **não para em Aprovações**. A etapa passa direto e os registros dizem "o seu pedido já é o ok: seguiu sem passar por Aprovações".

#### Nova skill (tipo B)

- **Como fazer**: clique em **Nova skill**. Abre a janela "Nova skill":
  - campo **Descreva em uma frase o que ela deve fazer**;
  - três **ideias** prontas (clicar numa preenche o campo);
  - a nota: o Claude escreve o `SKILL.md`, testa sem agir fora do LifeOS e te mostra; a skill só entra em uso depois que você olhar;
  - **Cancelar** e **Criar com o Claude**.
- Com o campo vazio, "Criar com o Claude" só devolve o cursor ao campo.
- Fecham sem criar: **Esc**, o **×**, **Cancelar** ou um clique fora da janela.
- **O que acontece ao confirmar**: cria uma execução `/criar-skill <frase>` (modelo Opus), mostra o aviso "O Claude está escrevendo a skill. Aviso quando estiver pronto." e abre `#/entregas/<id>`.
- No protótipo isto é simulado: a execução roda as etapas genéricas e a skill nova **não entra na lista**.

#### E o modelo? (tipo A)

Explica a regra: a skill diz o que fazer; no chat vale o modelo da barra, e numa rotina, o modelo da rotina. Embaixo: o total de execuções de todas as skills e o **uso médio** por execução, em % do limite semanal.

#### Sugestões do Claude (tipos C e B)

Pedidos avulsos que se repetem viram sugestão de skill, com o motivo. **Criar** pede a skill na hora, com a frase da sugestão, **sem abrir a janela** (mesmo resultado de "Nova skill"). No protótipo as sugestões são fixas.

#### Onde ficam (tipo A)

Texto fixo com o caminho `.claude/skills/<nome>/SKILL.md`.

### 3.3 A página de uma skill (`#/skills/:nome`)

Segue o molde de um repositório: o arquivo como "README", as execuções, os aprendizados como "commits", a configuração.

Se o nome não existe: "A skill /nome não existe. Ela pode ter sido arquivada, ou o nome mudou." e o botão **Ver todas as skills**.

#### Anatomia

1. **Topo**: emblema, o **nome** (o comando), a descrição, e os botões **Editar com o Claude** e **Rodar**.
2. **Coluna principal**: as **quatro abas** e o conteúdo da aba.
3. **Coluna lateral** (sempre visível, em qualquer aba): **Sobre**, **Conectores**, **Quem dispara**, **Arquivos da memória**.

#### As abas

| Aba | Número ao lado | Conteúdo |
|---|---|---|
| **SKILL.md** (padrão) | — | "Como ela trabalha" (o pipeline) e o arquivo |
| **Execuções** | execuções listadas | as vezes que ela rodou |
| **Aprendizados** | quantos há | as mudanças que o Claude fez na skill |
| **Configuração** | — | modelo (só informa), permissões, teto, zona de perigo |

A aba escolhida não fica no endereço: ao voltar para a página, ela abre em SKILL.md.

#### Aba SKILL.md · "Como ela trabalha" (tipo A)

- Mostra as **etapas** da skill e a ordem: o que roda em paralelo e a etapa que age fora do LifeOS (onde ela para e pede o seu ok quando uma rotina ou uma tarefa a dispara; num pedido seu, passa direto).
- A legenda diz de qual execução são as cores: "última execução #id · estado". Se a execução está rodando, o desenho anda junto, a cada segundo.
- Seletor **3D / Lista**:
  - **3D**: o grafo descrito na seção 5.4. Arraste para girar. **Clicar numa etapa** rola a página até o passo correspondente no arquivo e o destaca por 1,8 segundo (se o arquivo estiver em "Código", volta para "Leitura" antes).
  - **Lista**: a versão em texto. Cada etapa é uma linha com o estado, o nome, "início" ou "depois de X + Y", e a etiqueta "pede aprovação" quando for o caso. Clicar faz o mesmo que no 3D.
- **No celular** (menos de 640 px) abre em Lista.
- Se o 3D não carregar, fica só a Lista e o seletor some.

#### Aba SKILL.md · o arquivo (tipo A; o Claude lê, tipo B)

- Cabeçalho: o caminho `.claude/skills/<nome>/SKILL.md`, "N linhas · X KB" e o seletor **Leitura / Código**.
- **Leitura**: uma tabela com o cabeçalho do arquivo (`name` e `description`) e o texto formatado.
- **Código**: o arquivo cru, com números de linha.
- O arquivo é **só leitura** nesta tela. Para mudar, use "Editar com o Claude".
- Seções do arquivo:

| Seção | Conteúdo |
|---|---|
| Cabeçalho (frontmatter) | `name`, `description`. **Sem modelo.** |
| Título e descrição | o comando e a frase |
| **Quando usar** | em que situações a skill serve |
| **Passos** | um por etapa do pipeline, numerados: o que usa (conector, navegador), o que grava, o que roda ao mesmo tempo, onde **para e espera o seu ok** |
| **Regras** | o que ele aprendeu com as suas correções (ou "Seguir o CLAUDE.md da área.") |
| **Exemplos** | jeitos de pedir |
| **Arquivos** | o que lê e o que escreve na memória |

#### Aba Execuções (tipos B e C)

- Cabeçalho: "N execuções no total" e "as M mais recentes".
- **Execuções recentes** (as que a loja ainda tem): ícone do estado; título (abre `#/atividade/<id>`); `#id`; quem disparou ("rotina agendada", "de uma tarefa", "você pediu"); uma etiqueta conforme o estado ("aguarda você: …", "falhou em …", ou a etapa em andamento); à direita, o uso (% da semana), quando e a duração.
- **Execuções arquivadas**: sem link, com a etiqueta "arquivada" ("Os registros de execuções antigas são compactados").
- Rodapé: "Execuções com mais de 7 dias ficam só com o resumo." e o link **Ver toda a atividade**.
- Entram aqui as execuções da skill e as das rotinas que a usam.

#### Aba Aprendizados (tipos A e C)

- **O que é**: quando você corrige, edita ou recusa algo, o Claude propõe uma mudança no `SKILL.md`. Cada linha é uma dessas mudanças.
- Agrupados **por data**. Cada aprendizado mostra: o texto, a origem (de qual execução ou pedido veio), o código curto da mudança (some no celular), o botão **Desfazer** e uma seta.
- **Ver o que mudou**: clique no texto ou na seta. Abre o antes e o depois na seção Regras do arquivo (linhas com − e +). O primeiro já vem aberto.
- **Desfazer**: risca o aprendizado, marca "desfeito" e avisa "Desfeito: a regra saiu do SKILL.md". O botão vira **Refazer** ("Refeito: a regra voltou").
- **Estado vazio**: "Nada aprendido ainda. Use a skill algumas vezes. Quando você corrigir algo, a mudança aparece aqui."
- No protótipo isto é simulado: desfazer não altera o arquivo mostrado na aba SKILL.md, e o que foi desfeito é esquecido ao sair da página.

#### Aba Configuração (tipo A)

Quatro blocos:

1. **Modelo** — só informa: "Esta skill não tem modelo próprio. Quem roda escolhe: pelo chat, vale o modelo da barra; numa rotina, o modelo da rotina." Lista as rotinas que usam a skill, cada uma com o horário e **o seu modelo** (o nome abre a rotina). Sem rotinas: "Nenhuma rotina usa esta skill: ela só roda quando você pede." Não há nada para escolher aqui.
2. **Permissões** ("valem só para esta skill") — uma linha por ação que a skill pode fazer, com o conector e um seletor de regra:

| Regra | Significado |
|---|---|
| **Livre** | faz sem perguntar |
| **Pede aprovação** | para e espera o seu ok |
| **Nunca** | bloqueado nesta skill |

   - **Como fazer**: escolha no seletor. A descrição ao lado muda e um aviso confirma ("<ação>: livre / pede aprovação / nunca").
   - Nota fixa: agir fora do LifeOS (enviar, criar, pagar) nunca fica "livre" por padrão. As regras gerais de cada conector ficam em Configurações (`#/config`).
3. **Teto por execução** — "Parar se passar de": um campo numérico em **% da semana** (mínimo 0,1; passo 0,1). Uma barra mostra quanto do teto a skill usa em média, com a frase "Em média ela usa X do limite semanal por execução: N% do teto de Y." Ao mudar, um aviso confirma. Valor vazio ou zero é ignorado (fica o teto anterior).
4. **Zona de perigo** — **Pausar** (as rotinas que a usam param de disparar; nada é apagado) e **Arquivar** (sai da lista e vai para `.claude/skills/_arquivo/`). No protótipo isto é simulado: os dois só mostram o aviso "No protótipo a skill não é pausada/arquivada de verdade."

Permissões e teto valem enquanto a página está aberta (não são gravados).

#### Editar com o Claude (tipo B)

- **Como fazer**: clique em **Editar com o Claude**. Abre a janela "Editar /nome", com o campo **O que deve mudar nesta skill?** e a nota: o Claude muda o `SKILL.md` e a mudança aparece em Aprendizados, onde dá para desfazer.
- **Pedir ao Claude** cria uma execução avulsa "Editar /nome: <texto>" (modelo Sonnet), avisa "Pedido enviado. Aviso quando estiver pronto." e abre `#/entregas/<id>`.
- Fecham sem pedir: Esc, ×, Cancelar, clique fora. Campo vazio não envia.
- No protótipo isto é simulado: o arquivo e os aprendizados não mudam.

#### Rodar (tipo B)

Igual ao da lista (seção 3.2): abre o chat com `/nome `.

#### A coluna lateral

| Bloco | Mostra |
|---|---|
| **Sobre** | a descrição; "roda no modelo de quem chama: o do chat ou o da rotina"; N usos; uso médio por execução (% da semana); data de criação |
| **Conectores** | os conectores que a skill pode usar, ou "Nenhum. Esta skill só lê e escreve na memória." |
| **Quem dispara** | "Você, pelo chat flutuante"; e cada rotina que usa a skill, com link, o **modelo da rotina** e a próxima vez |
| **Arquivos da memória** | o que ela **lê** e o que ela **escreve**; cada caminho leva para `#/memoria` |

### 3.4 Resumo de Skills

| Ação | Como fazer | Resultado |
|---|---|---|
| Achar uma skill | Digitar em "Achar uma skill" | A lista filtra por nome, descrição e conector. |
| Mudar a ordem | Botão de ordem → escolher | Mais usadas, Usadas há pouco ou Nome. |
| Abrir uma skill | Clicar no nome | `#/skills/<nome>` |
| Rodar uma skill | **Rodar** → completar no chat → Enter | Execução no modelo do chat; resultado em Entregas. |
| Criar uma skill | **Nova skill** → frase → "Criar com o Claude" | Execução `/criar-skill`; abre a entrega. |
| Criar a partir de uma sugestão | **Criar** na sugestão | O mesmo, sem janela. |
| Criar a partir da busca vazia | **Criar “texto”** | O mesmo, com o texto buscado. |
| Ver como a skill trabalha | Aba SKILL.md → 3D ou Lista | O pipeline, com as cores da última execução. |
| Achar um passo no arquivo | Clicar numa etapa do pipeline | Rola até o passo e destaca. |
| Ver o arquivo cru | **Código** | Texto com números de linha. |
| Ver as execuções | Aba **Execuções** | Lista; as recentes abrem em Atividade. |
| Ver o que mudou num aprendizado | Clicar no texto ou na seta | Antes e depois no arquivo. |
| Desfazer um aprendizado | **Desfazer** (e **Refazer**) | A regra sai (ou volta). |
| Mudar uma permissão | Aba **Configuração** → seletor | Livre, Pede aprovação ou Nunca. |
| Mudar o teto por execução | Aba **Configuração** → campo em % | Novo teto. |
| Pedir uma mudança na skill | **Editar com o Claude** → texto → "Pedir ao Claude" | Execução avulsa; abre a entrega. |
| Ver quem define o modelo | Lateral "Quem dispara" ou aba Configuração | As rotinas e o modelo de cada uma. |

---

## 4. Rotinas

### 4.1 O que é uma rotina

Uma rotina é **uma skill agendada**: o agendador do computador (cron) chama `claude -p` na hora marcada, sem você pedir. Cada disparo vira uma execução em Atividade, e o resultado chega em Entregas. Com o computador desligado, a rotina roda quando ele voltar.

Uma rotina guarda: o **horário**, a **skill** que chama, o **modelo** (é a rotina que define o modelo, não a skill), o **teto de uso**, as **permissões** (o que faz livre, o que pede aprovação, o que nunca faz) e **por onde avisa**.

Dois tipos: **ativa** (faz algo por você) e **passiva** (só vigia e avisa).

Tudo que roda por rotina é tipo **C**. **Só o que nasce de uma rotina e para num passo que age fora do LifeOS vai para Aprovações.**

### 4.2 A lista (`#/rotinas`)

#### Anatomia

1. **Título**, subtítulo, o seletor **Lista / Semana** e o botão **Nova rotina**.
2. **Coluna principal**: a lista ou a grade da semana.
3. **Coluna lateral**: **Hoje**, **Uso do plano pelas rotinas no mês**, **Como funcionam**.

#### Lista ou Semana (tipo A)

A escolha fica lembrada enquanto o app está aberto (volta para Lista ao recarregar).

**Lista** — cabeçalho "N ligadas · M pausadas". Cada linha:

- a **chave** liga/pausa;
- o **nome** (abre `#/rotinas/<id>`);
- etiquetas: o **tipo** (ativa ou passiva); **pausada**; **teto a N%** (quando o uso passa de 80% do teto); **pede aprovação** (passe o mouse para ver antes de quê ela para);
- a **descrição**;
- o **horário** em português ("todo dia às 07:00"), o **cron**, a **próxima** vez (ou "não vai rodar", se pausada) e o **modelo**;
- à direita: as **bolinhas das últimas 7 execuções** (a mais recente à direita; verde concluída, vermelha falhou, roxa aguardando você, âmbar rodando, vazada na fila ou cancelada) e o **uso no mês** contra o teto, com uma barra (âmbar a partir de 80%).

Rotina pausada aparece esmaecida.

**Semana** — uma grade com os dias (segunda a domingo, com o dia do mês) nas colunas e as horas em que há disparo nas linhas. Hoje vem destacado.

- Cada **ficha** é um disparo. Clicar abre a rotina.
- Estilos da ficha: **ativa**, **passiva**, **já rodou** (mais apagada) e **pausada** (riscada). A legenda fica no rodapé.
- O rodapé soma os **disparos por semana** das rotinas ligadas.
- **No celular** (até 640 px) a grade vira uma lista por dia, com a hora em cada ficha.

#### Ligar e pausar (tipo A)

- **Como fazer**: clique na chave da linha (ou em Pausar/Retomar na página da rotina).
- **Pausar**: a rotina deixa de disparar; nada é apagado. Aviso: "<nome> pausada. Ela não roda até você religar."
- **Retomar**: aviso "<nome> retomada · próxima: <quando>".
- A lista, a semana, "Hoje" e os contadores se atualizam na hora.

#### Nova rotina (tipo B)

- **Como fazer**: clique em **Nova rotina**. Abre a janela com o campo **O que deve acontecer, e quando?**, três ideias prontas (clicar preenche) e a nota: o Claude escolhe o horário (cron), escreve a definição e registra no agendador; **a rotina nasce pausada, com um teto de uso do plano**, e você liga quando quiser.
- **Criar com o Claude** cria uma execução `/criar-rotina <texto>` (modelo Sonnet), avisa "O Claude está montando a rotina. Aviso quando estiver pronto." e abre `#/entregas/<id>`.
- Fecham sem criar: Esc, ×, Cancelar, clique fora. Campo vazio não envia.
- No protótipo isto é simulado: a rotina nova **não entra na lista**.

#### Hoje (tipo C)

Os disparos de hoje das rotinas ligadas, em ordem de hora:

- o que **já passou** aparece apagado, com o ícone do resultado;
- o **próximo** vem em negrito, com "a próxima";
- o que ainda vem tem um ponto.

O nome abre a rotina. Sem nada: "Nada marcado para hoje."

#### Uso do plano pelas rotinas no mês (tipo A)

- O uso somado das **rotinas ligadas** contra a soma dos tetos delas, com uma barra: "X% de Y% em tetos das N rotinas ligadas". Rotina pausada não usa o plano e fica fora da conta.
- Qual rotina responde pela maior parte do uso (com link).
- Um aviso para cada rotina a **80% ou mais** do teto: "<nome> está a N% do teto. Se bater, ela pausa sozinha."

#### Como funcionam

Texto fixo com o mecanismo (cron → `claude -p`) e o link para Atividade.

### 4.3 A página de uma rotina (`#/rotinas/:id`)

Se o id não existe: "Essa rotina não existe. Ela pode ter sido apagada, ou o endereço mudou." e o botão **Ver todas as rotinas**.

#### Anatomia

1. **Topo**: o estado (**Ligada** ou **Pausada**), o nome, a descrição, e os botões **Pausar** (ou **Retomar**) e **Rodar agora**.
2. **Faixa de resumo**: Quando, Próxima, Última, Roda, **Modelo**, Tipo.
3. **Coluna principal**: **Horário**, **a definição** (o arquivo), **Histórico**.
4. **Coluna lateral**: **Teto de uso**, **Faz sem perguntar / Pede o seu ok / Nunca faz**, **Avisa por**.

#### A faixa de resumo

| Campo | Mostra |
|---|---|
| Quando | a frequência em português |
| Próxima | a próxima execução (ou "pausada") |
| Última | o estado, o `#id` (abre em Atividade) e há quanto tempo |
| Roda | a skill que a rotina chama (abre a skill) |
| **Modelo** | um seletor (ver abaixo) |
| Tipo | ativa ou passiva |

#### O modelo da rotina (tipo A)

- **O que é**: o modelo com que **esta rotina** roda a skill. A dica do campo diz: "O modelo é da rotina: a skill não tem modelo próprio".
- **Como fazer**: escolha no seletor **Modelo**: Haiku, Sonnet, Opus ou Fable.
- **Resultado**: aviso "<nome> passa a rodar com o <modelo>. A skill continua a mesma." O modelo novo aparece na hora na definição (`roda.modelo` e o `--model` do comando), e também na lista de rotinas e na lateral "Quem dispara" da skill. "Rodar agora" já usa o modelo novo.

#### Horário: frequência e hora (tipo A)

Você escolhe em português; o LifeOS escreve o cron.

1. Escolha a **frequência**: **Todo dia**, **Dias úteis**, **Uma vez por semana** ou **A cada N horas**.
2. Preencha o que aparece:
   - "Uma vez por semana": o **dia** (seg a dom);
   - "A cada N horas": o **intervalo** (1, 2, 3, 4, 6, 8 ou 12 h);
   - nos outros: a **hora**, de meia em meia hora.
3. Abaixo aparecem o **cron**, a frase "Roda <frequência>" e a **próxima** vez (ou "Está pausada").

Cada mudança mostra o aviso "Horário salvo: <frase> · <cron>" e atualiza o resumo e a definição. Ao trocar de frequência pela primeira vez, os campos que faltam recebem um padrão: 09:00, o dia de hoje, a cada 6 h.

Também dá para pedir no chat ("passa o resumo para as 6 e meia").

| Frequência | Exemplo de cron |
|---|---|
| Todo dia às 07:00 | `0 7 * * *` |
| Dias úteis às 08:30 | `30 8 * * 1-5` |
| Toda sexta às 18:00 | `0 18 * * 5` |
| A cada 6 h | `0 */6 * * *` |

#### A definição (tipo A)

O arquivo `rotinas/<id>.yml`, só leitura, com números de linha. **Copiar** leva o texto para a área de transferência ("Definição copiada"). Ele acompanha o que você muda na tela.

| Bloco | Chaves |
|---|---|
| identificação | `nome`, `tipo`, `ligada` |
| `quando` | `cron` (com a frase em comentário), `fuso`, `se_perder_a_hora: rodar ao ligar` |
| `roda` | `skill`, `modelo`, `comando` (o `claude -p "/<skill>" --model <modelo> --output-format stream-json` que o agendador executa) |
| `limites` | `teto_mes: N% do plano` (o teto como fração do limite do plano, calculada a partir de `loja.uso.teto`), `tempo_max: 5m`, `ao_bater_o_teto: pausar e avisar` |
| `permissoes` | `livre`, `aprovacao`, `nunca` |
| `avisar` | por onde ela avisa |

#### Histórico (tipo C)

- No cabeçalho, as bolinhas das últimas 7 execuções.
- **Execuções recentes** (as disparadas pela rotina): estado, título e `#id` (abre `#/atividade/<id>`), data e hora, etiquetas ("aguarda você: …", "falhou em …", ou uma nota do resultado), o uso (% da semana) e a duração.
- **Execuções arquivadas** (até 6): sem link, com "arquivada"; as canceladas mostram "cancelada: computador desligado".

#### Teto de uso (tipo A)

- Mostra quanto a rotina já usou no mês contra o teto, com uma barra (âmbar a partir de 80%) e a frase "Se bater no teto, ela pausa e te avisa."
- **Ajustar**: os botões **−** e **+**. O passo depende do tamanho do teto (cerca de 1,7, 3,3 ou 6,7 pontos percentuais do limite semanal). O teto não desce abaixo de um passo.
- A definição acompanha a mudança.

#### O que faz livre, o que pede aprovação, o que nunca faz (tipos A e C)

Três listas, só leitura nesta tela:

| Lista | Significado |
|---|---|
| **Faz sem perguntar** | ações livres (ler, escrever na memória, publicar em Entregas) |
| **Pede o seu ok** | ações em que a rotina **para e espera**. Sem nenhuma: "Nada: esta rotina não age fora do LifeOS." |
| **Nunca faz** | ações bloqueadas (só aparece se houver alguma) |

Quando a rotina chega a uma ação de "Pede o seu ok", a execução fica **Aguardando você**: aparece em **Aprovações**, na lista da Atividade e na página da execução (seção 5.3), e a bolinha mais recente da rotina fica roxa. Nada sai do LifeOS até você aprovar.

#### Avisa por

Por onde a rotina avisa (por exemplo, "Entregas" ou "Só no LifeOS").

#### Pausar e retomar (tipo A)

O mesmo da chave da lista. O estado no topo, a faixa de resumo ("Próxima: pausada") e a linha `ligada` da definição acompanham.

#### Rodar agora (tipo B)

- **Como fazer**: clique em **Rodar agora**.
- **Resultado**: cria uma execução fora do horário, marcada como de rotina, com o nome da rotina e **o modelo da rotina**. Aviso: "<nome> rodando fora do horário. Aviso quando estiver pronto." Abre `#/entregas/<id>`.
- A agenda da rotina não muda.
- Continua sendo uma execução de rotina: se chegar a um passo de "Pede o seu ok", ela para e vai para Aprovações.

### 4.4 Resumo de Rotinas

| Ação | Como fazer | Resultado |
|---|---|---|
| Ver a semana | **Semana** | Grade com cada disparo no dia e na hora. |
| Pausar ou retomar | A chave da linha, ou Pausar/Retomar na página | A rotina deixa de (ou volta a) disparar. |
| Abrir uma rotina | Clicar no nome (lista, semana ou "Hoje") | `#/rotinas/<id>` |
| Criar uma rotina | **Nova rotina** → texto → "Criar com o Claude" | Execução `/criar-rotina`; abre a entrega. Nasce pausada. |
| Trocar o modelo | Seletor **Modelo** no resumo | A rotina passa a rodar com ele. |
| Mudar o horário | Bloco **Horário**: frequência, dia, hora ou intervalo | Cron reescrito; nova "próxima". |
| Copiar a definição | **Copiar** | O YAML vai para a área de transferência. |
| Ajustar o teto | **−** e **+** em "Teto de uso" | Novo teto. |
| Rodar fora do horário | **Rodar agora** | Execução nova, com o modelo da rotina; abre a entrega. |
| Ver uma execução | Clicar numa linha recente do Histórico | `#/atividade/<id>` |
| Abrir a skill da rotina | Clicar em "Roda" | `#/skills/<nome>` |

---

## 5. Atividade

### 5.1 O que é e para que serve

É o registro de controle: **cada vez que o Claude trabalhou é uma execução**. A lista mostra o que rodou, está rodando ou vai rodar; a página de uma execução mostra o passo a passo, os registros e o uso. Os resultados em si ficam em Entregas: venha aqui para achar uma falha ou conferir como algo foi feito.

#### Os estados de uma execução

| Estado | Nome na tela | Quando |
|---|---|---|
| `fila` | Na fila | Criada, esperando vaga (rodam no máximo duas por vez). |
| `rodando` | Rodando | As etapas estão andando. |
| `aguardando` | Aguardando você | Parou num passo que pede o seu ok. |
| `feito` | Concluída | Todas as etapas terminaram. |
| `erro` | Falhou | Uma etapa falhou (por exemplo, um conector sem acesso). |
| `cancelado` | Cancelada | Você cancelou, ou recusou a aprovação. |

#### Quem disparou

| Na tela | Significado | Tipo |
|---|---|---|
| rotina agendada | Uma rotina rodou (no horário ou por "Rodar agora"). | C |
| de uma tarefa | Uma tarefa com skill disparou (tarefa delegada). | B |
| você pediu | Você pediu pelo chat ou por um botão. | B |

A origem decide o que acontece na etapa de aprovação: as de **rotina** e **de uma tarefa** param e esperam você; as que **você pediu** passam direto (a exceção é `/publicar-artefato`). Ver a seção 0.

### 5.2 A lista (`#/atividade`)

#### Anatomia

1. **Coluna da esquerda**: o menu de skills e rotinas.
2. **Título** (o filtro atual, ou "Todas as execuções") e o botão **Novo pedido**.
3. **Filtros**: a busca e o seletor de estado.
4. **A lista**, com "N execuções" no cabeçalho.

Até 1012 px o menu sobe para cima da lista.

#### Filtrar por skill ou rotina (tipo A)

O menu tem **Todas as execuções**, o grupo **Skills** (os nomes com `/`) e o grupo **Rotinas e pedidos** (nomes de rotina e "pedido avulso"). Só aparece o que já rodou alguma vez. Clicar filtra a lista e troca o título da página.

#### Busca (tipo A)

Campo "Filtrar execuções". Procura no **título**, no **número** e no **modelo**.

#### Estado (tipo A)

Quatro botões: **Todas**, **Rodando** (inclui "na fila"), **Aguardando você** e **Falhas**. O número pequeno em cada um conta quantas há, já dentro da skill ou rotina e da busca escolhidas (colorido quando é maior que zero).

Os três filtros se somam e voltam ao padrão quando você sai da tela. Se nada bater: "Nenhuma execução. Nada bate com esse filtro."

#### O que cada linha mostra

- o **ícone do estado**;
- o **título** (abre `#/atividade/<id>`);
- a **skill ou rotina** em negrito e o `#id`;
- **quem disparou**;
- uma etiqueta conforme o estado: "aguarda você: <ação>", "falhou em <etapa>", ou a etapa em andamento ("iniciando" antes da primeira);
- uma **nota** do resultado, quando houver;
- à direita: o **modelo**, o **uso** (% do limite da semana), **há quanto tempo** começou e a **duração** ("—" enquanto está na fila). Modelo e uso somem no celular.

A lista se atualiza a cada segundo.

#### Novo pedido (tipo B)

Leva o cursor ao chat flutuante, vazio. O pedido enviado vira uma execução nova no topo da lista.

### 5.3 A página de uma execução (`#/atividade/:id`)

Se o número não existe: "Execução #id não existe" e o botão **Ver todas**.

#### Anatomia

1. **Topo**: o estado, o título com o `#id`, e os botões de ação.
2. **Faixa de resumo**: Origem, Fluxo, Modelo, Duração, Uso do plano.
3. **A parada de aprovação** (só quando ela está parada).
4. **Pipeline**: o grafo 3D ou a lista.
5. **Coluna principal**: **Registros por etapa**.
6. **Coluna lateral**: **Comando equivalente**, **Arquivos tocados**, **Uso**.

Tudo se atualiza a cada segundo enquanto a execução anda.

#### Os botões do topo

| Botão | Quando aparece | O que faz | Tipo |
|---|---|---|---|
| **Ver o resultado** | Quando a execução já tem entrega | Abre `#/entregas/<id>`. | A |
| **Cancelar** | Na fila, rodando ou aguardando você | Interrompe na hora: as etapas em andamento ficam como falha e a execução fica **Cancelada**. Aviso: "Execução cancelada". | A |
| **Reexecutar** | Concluída, com falha ou cancelada | Cria uma execução nova, com o mesmo título, fluxo e modelo, e **a mesma origem** da original: o que era de rotina continua de rotina e para de novo em Aprovações. Aviso "Nova execução #id" e abre a página dela. | B |

No protótipo, a reexecução de algo que falhou passa ("reconectado").

#### A faixa de resumo

| Campo | Mostra |
|---|---|
| Origem | quem disparou e há quanto tempo |
| Fluxo | a skill ou rotina, com link para a página dela. Num pedido avulso (ou num fluxo que não é skill nem rotina) é só o texto, sem link. |
| Modelo | o modelo e o esforço |
| Duração | o tempo decorrido ("—" na fila) |
| **Uso do plano** | o consumo até agora, em % do limite da semana |

#### A parada de aprovação (tipos B e C)

Aparece quando uma etapa está **aguardando você**. Isso acontece nas execuções de rotina e de tarefa delegada (e em `/publicar-artefato`); numa execução que você pediu, a etapa de aprovação passa direto e este bloco não aparece.

- Título: "O Claude parou e espera o seu ok: <ação>".
- "Agir fora do LifeOS (enviar, criar, pagar) sempre passa por você. Nada foi feito ainda."
- O **rascunho** do que ele quer fazer, quando houver.
- Três botões:

| Botão | Resultado |
|---|---|
| **Aprovar** | A etapa é concluída, os registros ganham "aprovado por você" e a execução **volta a rodar** de onde parou. Aviso: "Aprovado. O Claude segue de onde parou." |
| **Editar** (só com rascunho) | O rascunho vira um campo de texto. Clique fora para guardar ("Rascunho atualizado"). Depois aprove. |
| **Recusar** | A etapa fica como falha, os registros ganham "recusado por você: nada foi enviado" e a execução fica **Cancelada**. Aviso: "Recusado. Nada foi enviado." |

A mesma pendência aparece em **Aprovações** (`#/aprovacoes/<id>`): decidir num lugar resolve no outro.

#### O pipeline (tipo A)

- O cabeçalho conta "N de M etapas" concluídas.
- Seletor **3D / Lista**. **No celular** (menos de 640 px) abre em Lista. Se o 3D não carregar, fica só a Lista.
- **Lista** (a versão em texto): uma linha por etapa, com o estado, o nome e "início" ou "depois de X + Y".
- **Clicar numa etapa** (no 3D ou na Lista) abre os registros dela e rola a página até lá.
- A altura do quadro 3D acompanha o grafo: quanto mais etapas em paralelo, mais alto.

#### 5.4 O grafo 3D "pipeline"

É o mesmo desenho em "Como ela trabalha" (página da skill) e em "Pipeline" (página da execução). Função `pipeline` em `assets/tres.js`.

- **Cada etapa é uma placa** com uma luz de estado, o nome e, embaixo, a duração ou o estado ("rodando…", "na fila", "aguardando você", "falhou").
- **As cores**:

| Estado | Cor | Detalhe |
|---|---|---|
| concluída | verde | — |
| rodando | âmbar | um anel gira em volta da luz e a placa pulsa |
| na fila | cinza | — |
| falhou | vermelho | — |
| aguardando você | roxo | — |

- **A ordem**: da esquerda para a direita. Etapas que dependem das mesmas anteriores ficam na **mesma coluna**, uma sobre a outra: são as que rodam em paralelo.
- **As ligações**: um tubo de cada etapa para as que dependem dela. Quando a etapa de origem já terminou, pontinhos correm pelo tubo.
- **Quando algo muda**: a placa dá um salto; ao concluir, um pulso corre pelas ligações de saída.
- **Gestos**:
  - **arrastar** gira e inclina o grafo, dentro de um limite;
  - **mover o mouse** dá uma leve paralaxe;
  - **passar o mouse** numa placa a levanta;
  - **clicar** numa placa (sem arrastar) chama a ação da tela: achar o passo no arquivo (skill) ou abrir os registros (execução).
  - Não há zoom. No toque, deslizar na vertical continua rolando a página.
- Segue o **tema** claro ou escuro e respeita a preferência de **movimento reduzido** (sem giro, pulso nem paralaxe).
- Sem WebGL, o quadro mostra "3D indisponível neste navegador"; use a Lista.

#### Registros por etapa (tipo A)

- Uma linha por etapa: seta, estado, nome e, à direita, a duração.
- **Clique para abrir ou fechar**. As etapas rodando, com falha ou aguardando você **já vêm abertas**.
- Dentro, as linhas numeradas do que aconteceu:
  - comandos e chamadas de ferramenta em **azul**;
  - arquivos gravados e aprovações em **verde**;
  - erros, paradas e recusas em **âmbar**.
- Etapa que ainda não começou: "ainda não começou".

#### Comando equivalente (tipo A)

O comando que o servidor local roda para esta execução: `claude -p "<título>" --model <modelo> --output-format stream-json`. O botão ao lado copia ("Comando copiado").

#### Arquivos tocados (tipo A)

Os arquivos da memória que a execução escreveu. Enquanto não há nenhum: "Nenhum arquivo escrito ainda."

#### Uso (tipo A)

| Linha | Mostra |
|---|---|
| Tokens | em milhares (ex.: 6,9K) |
| Uso do plano | "N% da semana" |
| Teto | o teto desta execução, em % da semana |

### 5.5 Resumo de Atividade

| Ação | Como fazer | Resultado |
|---|---|---|
| Ver só uma skill ou rotina | Clicar no menu da esquerda | A lista e o título filtram. |
| Buscar | Digitar em "Filtrar execuções" | Filtra por título, número e modelo. |
| Ver o que espera você | **Aguardando você** | Só as paradas. |
| Ver as falhas | **Falhas** | Só as que falharam. |
| Abrir uma execução | Clicar no título | `#/atividade/<id>` |
| Fazer um pedido | **Novo pedido** | O cursor vai para o chat. |
| Ver o resultado | **Ver o resultado** | `#/entregas/<id>` |
| Cancelar | **Cancelar** | A execução para e fica Cancelada. |
| Rodar de novo | **Reexecutar** | Execução nova; abre a página dela. |
| Aprovar, editar ou recusar | Os botões da parada de aprovação | Segue, muda o rascunho ou cancela. |
| Ver os registros de uma etapa | Clicar na etapa (3D, Lista ou Registros) | A etapa abre. |
| Trocar 3D por texto | **Lista** | A versão em texto do pipeline. |
| Copiar o comando | Botão de copiar | O comando vai para a área de transferência. |

---

## 6. Insights (`#/insights`)

### 6.1 O que é e para que serve

Mostra quanto o Claude trabalhou, **quanto do plano usou** e onde dá para usar menos. Todo consumo aparece em **% do limite semanal do plano** (seção 0.1), nunca em dinheiro. Abra uma vez por semana, ou quando um teto estiver perto de estourar.

Como chegar: a faixa interna, o cartão Insights da Visão geral, o menu do perfil → **Uso do plano**, o widget "Uso do plano" do Início, as notificações de teto e de sugestão, e "Ver o uso por modelo" em Configurações.

### 6.2 Anatomia da tela

1. **Título** e o seletor de **período**.
2. **O resumo em uma frase**.
3. **Cinco cartões** de números.
4. **Coluna principal**: **Uso do plano por dia**, **Recomendações do Claude**, **Execuções por skill e rotina**, **Execuções que mais usaram o plano**.
5. **Coluna lateral**: **Tetos**, **Modelos**, **Quando o Claude trabalha**, **Cache**.

### 6.3 Período (tipo A)

**7 dias** (padrão), **30 dias** ou **Mês** (do dia 1 até hoje). Mudam junto: o resumo, os cartões, o gráfico por dia, as execuções por skill e rotina e os modelos. A escolha fica lembrada enquanto o app está aberto.

Não mudam com o período: os tetos, "Quando o Claude trabalha", o cache, as recomendações e as execuções que mais usaram o plano.

### 6.4 O resumo em uma frase (tipos A e C)

"Em <período>, o Claude fez N execuções de N skills e rotinas, com N falhas. Parou N vezes para pedir o seu ok (N aprovadas, N recusadas) e alterou N arquivos da memória." O link **memória** abre `#/memoria/historico`.

### 6.5 Os cinco números (tipo A)

| Cartão | Valor | Linha de baixo |
|---|---|---|
| **Uso do plano** | % do limite da semana | em 7 dias: "do limite da semana"; nos outros: a média por dia |
| **Execuções** | total | média por dia |
| **Taxa de sucesso** | % | quantas falhas |
| **Tempo que você poupou** | horas e minutos | é uma estimativa: o tempo que cada tarefa levaria à mão |
| **Cache** | % das leituras | quanto do plano isso poupou |

Os três primeiros comparam com o **período anterior** de mesmo tamanho: uma seta com a variação, **verde** quando melhorou e **vermelha** quando piorou (usar menos é melhor; mais execuções e mais sucesso são melhores). Sem variação: "igual ao período anterior".

### 6.6 Uso do plano por dia (tipo A)

- Uma coluna por dia, **empilhada por modelo** (Haiku, Sonnet, Opus; a legenda fica no cabeçalho). O eixo está em % do limite da semana.
- **Ver um dia**: passe o mouse, toque ou chegue com o Tab numa coluna. A linha acima do gráfico mostra a data, o uso, o número de execuções e a parte de cada modelo.
- Fora de uma coluna, a linha mostra a **média por dia**.
- Em 30 dias e no mês, nem todo dia tem rótulo no eixo.

### 6.7 Mistura de modelos (tipo A)

Bloco **Modelos**, na lateral: uma barra dividida e a legenda com a **parte de cada modelo no uso do plano** no período (a fatia e a % do limite). Embaixo, a mistura **por número de execuções**, que costuma inverter a ordem (os modelos leves rodam mais vezes e usam menos).

### 6.8 Quem mais usa (tipo A)

- **Execuções por skill e rotina**: uma linha por skill, rotina ou "pedidos avulsos", ordenada por número de execuções. Mostra a barra, o número e, à direita, o **uso** em % (some no celular). O nome leva para a lista de Skills, de Rotinas ou para a Atividade. Rodar muito e usar pouco é normal; o contrário merece atenção.
- **Execuções que mais usaram o plano**: as **5 execuções** de maior uso, com o estado, o título (abre `#/atividade/<id>`), o `#id`, quando foi, os tokens, o modelo e o uso. **ver toda a atividade** abre a lista.

### 6.9 Tetos (tipos A e C)

Uma linha por teto, com "usado de teto" e uma barra:

- **Esta semana** (o limite semanal inteiro; acompanha o uso real da semana);
- **Hoje**;
- os tetos **mensais** de rotinas e skills.

A partir de **80%** a linha fica em destaque. **ajustar** abre `#/config/tetos`; cada nome leva para onde aquele teto é definido (Configurações, Rotinas ou Skills). Ao bater num teto, o Claude para e avisa em vez de continuar consumindo o plano.

### 6.10 Sugestões de economia: Recomendações do Claude (tipos B e C)

- **O que é**: o Claude revê o próprio uso e propõe mudanças para usar menos do plano.
- Duas abas: **N abertas** e **N fechadas**.
- Em "abertas", uma linha no topo soma o efeito: "Aplicando as N, o uso cai cerca de X do limite semanal (Y%)."
- Cada recomendação mostra: o título; o tamanho da economia (**alta**, **média** ou **baixa**); "−X por semana" (em % do limite); quem é afetado; a explicação; e o **de → para** (o que muda).

| Botão | Resultado |
|---|---|
| **Aplicar** | Cria uma execução "Aplicar recomendação: …" (modelo Haiku). A recomendação vai para "fechadas" como **aplicada · #id** (o número abre a execução). Aviso: "O Claude está aplicando · acompanhar" (o link abre a entrega). |
| **Dispensar** | Vai para "fechadas" como **dispensada**. Aviso: "Recomendação dispensada. Ela não volta por 30 dias." |
| **Desfazer** (numa aplicada) ou **Reabrir** (numa dispensada) | Volta para "abertas". Aviso: "Recomendação reaberta". |

- **Estados vazios**: "Nada a recomendar. O Claude revê o uso toda segunda e avisa quando achar onde economizar." e "Nenhuma fechada ainda."
- No protótipo isto é simulado: as recomendações são fixas, aplicar não altera a rotina nem a skill, e o estado delas vale enquanto o app está aberto.

### 6.11 Quando o Claude trabalha (tipos A e C)

Um mapa de calor: 7 linhas (segunda a domingo) por 24 colunas (as horas). Quanto mais forte o quadradinho, mais execuções naquela hora. Passe o mouse para ver o dia e a hora. As colunas cheias são as rotinas; o miolo do dia são os seus pedidos.

### 6.12 Cache (tipo A)

A parte das leituras que veio do cache, com uma barra. O contexto que se repete (o `CLAUDE.md`, as regras das áreas) consome 10% do normal quando vem do cache.

### 6.13 Resumo de Insights

| Ação | Como fazer | Resultado |
|---|---|---|
| Mudar o período | **7 dias**, **30 dias** ou **Mês** | Números e gráficos mudam. |
| Ver um dia | Mouse, toque ou Tab numa coluna | A linha de detalhe do dia. |
| Aplicar uma economia | **Aplicar** | Execução que faz a mudança; a recomendação fecha. |
| Dispensar uma economia | **Dispensar** | A recomendação fecha. |
| Voltar atrás | Aba "fechadas" → **Desfazer** ou **Reabrir** | Volta para "abertas". |
| Ajustar os tetos | **ajustar** | `#/config/tetos` |
| Abrir uma das execuções que mais usaram o plano | Clicar no título | `#/atividade/<id>` |
| Ver quem mais usa | "Execuções por skill e rotina" | Lista ordenada, com o uso de cada um. |

---

## 7. O que fica guardado, celular e contexto do chat

### 7.1 O que fica guardado

| O quê | Onde | Dura |
|---|---|---|
| Primeiros passos "pipeline" (abrir uma execução) e "aprovar" (aprovar numa execução) | `localStorage`, chave `lifeos-passos` | Entre visitas |
| Lista ou Semana (Rotinas); período e estado das recomendações (Insights) | variáveis do módulo | Enquanto o app está aberto |
| Chave ligada/pausada, horário, modelo e teto de uma rotina; permissões e teto de uma skill | os objetos da loja, em memória | Enquanto o app está aberto |
| Busca, ordem, filtros, aba da skill, aprendizados desfeitos, etapas abertas | estado da tela | Até sair da tela |

A aba Claude **não grava mais nada** no navegador. O chat minimizado (`lifeos-chat-min`) é da casca.

### 7.2 Celular e tablet

| Largura | O que muda |
|---|---|
| até 1012 px | As colunas viram uma só: a lateral desce; na Atividade, o menu de skills e rotinas sobe. |
| até 640 px | Somem das linhas: o mini gráfico das skills, o uso e o modelo. Os botões do título quebram a linha. A semana das rotinas vira lista por dia. As linhas de skill e de rotina quebram em duas. No gráfico de Insights somem o dia da semana e a coluna de uso por skill. |
| menos de 640 px ao abrir | O pipeline (skill e execução) abre em **Lista** em vez de 3D. |

### 7.3 O que pode ser usado como contexto no chat flutuante

O chat leva a **tela atual** como contexto (a etiqueta à esquerda da barra; o × tira):

| Tela | Etiqueta |
|---|---|
| Visão geral | Claude |
| Skills / uma skill | Skills / Skills › /nome |
| Rotinas / uma rotina | Rotinas / Rotinas › nome da rotina |
| Atividade / uma execução | Atividade / Atividade › #id |
| Insights | Insights |

- Um pedido de ação feito com a tela no contexto ganha "(sobre <tela>)" no título da execução. Um pedido que começa com `/` (uma skill) fica com o título exatamente como você escreveu.
- Nesta aba o chat leva só o **nome da tela**: não copia um trecho do conteúdo (isso só acontece em telas de texto, como uma nota ou uma entrega).
- Dentro de uma skill, digitar `/` no chat lista as skills; **Rodar** já deixa o comando escrito.

---

## 8. Ligações com outras telas e divergências conhecidas

### 8.1 De onde se chega

| De | Para |
|---|---|
| Entregas, na página de uma entrega ("Abrir a execução #id", "Ver o passo a passo" e "Quem fez") | `#/atividade/<id>` e `#/skills/<nome>` |
| Aprovações (cada pendência e o histórico) | `#/atividade/<id>` |
| Início: widget "Próximas rotinas" | `#/rotinas` |
| Início: widget "Uso do plano" | `#/insights` |
| Início: primeiro passo "pipeline" | `#/atividade/<id>` da execução em andamento |
| Menu do perfil → Uso do plano | `#/insights` |
| Menu **+** → Nova skill / Nova rotina | `#/skills` / `#/rotinas` |
| Notificações de teto e de sugestão | `#/insights` |
| Configurações → Modelos ("Ver o uso por modelo") | `#/insights` |
| Memória (texto que cita "execução #id"; a tela da triagem cita a rotina e a skill) | `#/atividade/<id>`, `#/rotinas`, `#/skills/<nome>` |

### 8.2 Para onde leva

| De | Para |
|---|---|
| Criar skill, editar skill, criar rotina, rodar agora | `#/entregas/<id>` |
| "ver o resultado" / "Ver o resultado" | `#/entregas/<id>` |
| Rodar (skill), Pedir algo, Novo pedido | o chat flutuante |
| Arquivos da memória de uma skill | `#/memoria` |
| "memória" no resumo dos Insights | `#/memoria/historico` |
| Permissões gerais (aba Configuração da skill) | `#/config` |
| "ajustar" nos Tetos | `#/config/tetos` |
| Parada de aprovação | a mesma pendência em `#/aprovacoes` |

### 8.3 Divergências que ainda restam entre o código e as regras do produto

Já corrigidos no código (e descritos acima como estão hoje): a parada de aprovação só para execuções de rotina ou de tarefa delegada; "Rodar agora" usa o modelo da rotina; trocar o modelo redesenha a definição; a definição mostra `teto_mes: N% do plano`; o "Fluxo" de um pedido avulso não tem link; os textos "Você, pelo chat flutuante", "teto de uso de cada rotina", "etapas, registros e uso do plano" e "Execuções que mais usaram o plano".

O que continua no protótipo:

1. **Insights não mostra a sessão de 5 h nem a semana do Opus.** Esses limites só aparecem no widget "Uso do plano" do Início (a sessão, também na Visão geral).
2. **A soma dos tetos das rotinas ainda pode passar de 100%.** "Uso do plano pelas rotinas no mês" agora conta só as rotinas ligadas, mas continua somando tetos mensais e mostrando como % do limite do plano (com os dados de exemplo aparece "160% de 272%").
3. **"novembro" fixo** no teto da página da rotina (`rotinas.js`) e no nome do período "Mês" dos Insights (`insights.js`).
4. **Restos do modelo por skill.** `skills.js` ainda tem as listas `MODELOS` e `ESFORCOS` e os tratadores de `#sk-cmodelo` e `#sk-cesforco`, sem elemento na tela; `loja.skills` ainda guarda `modelo` e `esforco`.
5. **Os tetos dos Insights são fixos** e não acompanham o que você muda em Configurações → Tetos (só "Esta semana" é calculado).
6. **O gráfico e a mistura de modelos dos Insights não têm o Fable**, que o seletor de modelo da rotina oferece.
7. **O "Teto" da página de uma execução** é calculado da própria execução, sem ligação com o teto da skill ou da rotina.

Com a ponte, os itens 1, 5, 6 e 7 não valem (Insights mostra os três limites do plano, os tetos de Configurações → Tetos
e o Fable; o teto da execução é o que ela levou). O que é limite com a ponte: uma rotina só roda com a ponte ligada (o
horário perdido há mais de 12 h não roda); arquivar uma skill ainda não é pela tela; e o uso aparece em **custo
estimado (US$)**, não em % do plano, a não ser quando o Claude Code manda o aviso de limite (ver seção 9).

## 9. Com a ponte (o produto)

Tudo acima descreve também o modo sem ponte (a página aberta por outro servidor), que segue com os dados de exemplo e a
simulação de `loja.js`. Com a ponte, as skills e as rotinas vêm do cofre, as execuções são as da ponte e o uso é o que o
Claude Code informa. O cliente é `front/assets/clientes/claude.js` (skills, rotinas, atividade) e
`front/assets/clientes/uso.js` (o uso); as escritas tipo A são otimistas e voltam, com o aviso de erro, se a ponte
recusar.

### 9.1 O uso: em % do plano (o mesmo do /usage)

| O quê | Como |
|---|---|
| O uso de cada execução | Em ≈% da semana do plano: a diferença do `/usage` antes e depois dela (aproximado: outras sessões do Claude no mesmo período contam junto). Uma execução sem medida (o motor simulado, as antigas) mostra o custo convertido pela média do histórico, também com "≈", ou "—". O custo (`total_cost_usd`, estimativa a preço de lista, não cobrança) fica só no `title`, nunca como número principal. |
| As janelas do plano | A sessão de 5 h, a semana e as semanas por modelo (Opus, Sonnet e as que o servidor manda, como a Fable), com quando reiniciam: a leitura do `/usage` que a ponte faz no Claude Code sem chamar o modelo (arquitetura §22.3). Sem leitura, "sem leitura ainda" com o motivo; um SDK sem o método volta ao `rate_limit_event`. |
| Os tetos | Em `.lifeos/config.json` (Configurações → Tetos), em % da semana do plano: por execução (padrão 3%), a semana (80%, pausar ou só avisar) e por rotina (10%). Com `pausar`, a execução que começaria com a semana (ou a rotina) no teto não abre e vira uma entrega **Problema**; a que abre leva o teto por execução convertido em US$ (`maxBudgetUsd`) pela média do histórico, e a que estoura vira Problema com o motivo. O aviso sai uma vez por semana do plano, pelo sino. |
| O roteador de modelos | As regras de Configurações → Modelos (por rotina ou por skill) trocam o modelo na hora de rodar; o modelo vai para a execução, nunca para a skill. |
| A fatia e a rota | A fatia `uso` de `GET /api/estado` (e o SSE `muda` com `recurso: "uso"`) vai para `loja.uso` e `loja.plano`; `GET /api/uso?periodo=7\|30\|mes` traz os agregados de Insights. |

### 9.2 Visão geral (`#/claude`)

| O quê | Como |
|---|---|
| Agora e há pouco | As execuções da loja, sem as de manutenção, com o custo estimado de cada uma. |
| Uso da semana | "US$ … estimados em N execuções nesta semana" (a soma das execuções do cache desde segunda-feira, 00:00, no relógio do navegador) e "sessão atual em N%" só com o aviso de limite; sem ele, "sessão atual: —" e a barra some. |
| Pedir algo | O chat flutuante, como no protótipo. |

### 9.3 Skills

| O quê | Como |
|---|---|
| Onde ficam | `<cofre>/.claude/skills/<nome>/SKILL.md`. A ponte só lê e grava os arquivos (tipo A: não chama o modelo). |
| A lista | A fatia `skills` de `GET /api/estado` e `GET /api/skills`. Cada linha conta as execuções de verdade (as do fluxo `/<nome>` e as das rotinas que usam a skill): usos, as 12 semanas, a última execução, o custo médio e as rotinas. `modelo` e `esforco` vêm sempre nulos. |
| A página | `GET /api/skills/:nome` (com ou sem a barra): o `SKILL.md` inteiro, as execuções, as rotinas que a usam e os **aprendizados**, que são os commits do git que mudaram o `SKILL.md` (de uma execução, "execução #id", ou seus). |
| Editar o arquivo | `PUT /api/skills/:nome` `{ texto }`. A ponte recusa (400) um cabeçalho com `model` ou `effort` ("Skill não tem modelo"), um `name` diferente da pasta, sem `description` ou com YAML inválido; o arquivo fica como estava. Grava como você (entra no commit agrupado). |
| Permissões (aba Configuração) | Trocar a coluna de uma ação reescreve `allowed-tools` (as livres) e `disallowed-tools` (as de "nunca") no cabeçalho e grava o arquivo pela mesma rota. |
| Desfazer um aprendizado | Lê o diff do commit (`GET /api/historico/:commit`) e aplica de volta no `SKILL.md`; se o trecho mudou depois, não arrisca e avisa. |
| Pausar | Pausa todas as rotinas ligadas que usam a skill (`POST /api/rotinas/:id/pausar`). Arquivar ainda não é pela tela: o aviso diz para mover a pasta para `.claude/skills/_arquivo/`. |
| Nova skill / Editar com o Claude (tipo B) | `/criar-skill <frase>` (Opus) e `/criar-skill ajustar /<nome>: <pedido>` (Sonnet, com o `SKILL.md` no contexto). O Claude não escreve em `.claude/` direto (a trava de caminho nega): grava por `mcp__lifeos__skill_gravar`, que confere o cabeçalho (`name`, `description`, sem `model`, `effort` nem `hooks`) e só aceita em `allowed-tools` a **lista branca** (`motor/claude/lista-branca.ts`: `Read`, `Grep`, `Glob`, `Edit(/pasta/**)` e `Write(/pasta/**)` numa pasta do cofre fora das ocultas e sem `CLAUDE.md`, e as ferramentas do LifeOS que só gravam dentro dele). Curinga, conector, publicar e `Bash` ficam de fora. Numa rotina ou tarefa, `skill_gravar` sempre para em Aprovações. |

### 9.4 Rotinas

| O quê | Como |
|---|---|
| Onde ficam | `<cofre>/.lifeos/rotinas/<id>.yaml` (o arquivo é a fonte da verdade): `nome`, `skill` (o prompt), `quando` (`frequencia`: diaria, dias_uteis, semanal, mensal, horas ou manual, com `hora`, `dias`…), `modelo`, `teto_usd` (por execução), `livre`, `aprovacao`, `nunca`, `avisa`, `ligada`, `perdida` (`rodar` ou `pular`). O `cron` é derivado de `quando`; `manual` ("Só quando eu pedir") não tem horário. |
| Ler | A fatia `rotinas` e `GET /api/rotinas` (com o aviso "O LifeOS precisa estar ligado para a rotina rodar."); `GET /api/rotinas/:id` traz o histórico (as 20 últimas passagens). |
| O agendador | Da própria ponte: agenda cada rotina ligada no fuso do usuário e, na hora, abre a execução com `origem: "rotina"`, o modelo e o teto da rotina, 40 turnos no máximo e as colunas dela. Relê sozinho quando um arquivo de rotina muda. Com a ponte desligada, nada roda: na volta, o horário perdido roda uma vez se a rotina diz `perdida: rodar` e ele foi há menos de 12 h. Se a execução não abre, o sino avisa "<rotina> não rodou: …". |
| Mudar (tipo A) | `PUT /api/rotinas/:id` com os campos da tela (`ag` vira `quando`, `teto`, `modelo`, `livre`, `aprovacao`, `nunca`) e `POST /api/rotinas/:id/ligar` ou `/pausar`. O arquivo muda, e a próxima vez é recalculada. |
| Teto de uso | O `teto_usd` por execução do arquivo da rotina, mostrado em ≈% da semana pela média do histórico (o US$ ao lado, que é o que o Claude Code aceita); a rotina fica em destaque quando a última execução passou de 80% dele. O teto da rotina na semana do plano (em %) é o de Configurações → Tetos. |
| Rodar agora | `POST /api/rotinas/:id/rodar`: uma execução com `origem: rotina` (tipo C, e não B): o que ela quiser fazer fora do LifeOS **para em Aprovações**, como no horário. |
| Nova rotina (tipo B) | `/criar-rotina <frase>` (Sonnet). O Claude cria por `mcp__lifeos__rotina_criar`, que grava a rotina **sempre pausada** (`ligada: false`), recusa `Bash` em qualquer coluna, aceita em `livre` só a lista branca e um `teto_usd` até US$ 2. Você liga quando quiser. |

### 9.5 Atividade

| O quê | Como |
|---|---|
| A lista | As execuções da loja (as 100 mais recentes), com quem disparou e o ≈% da semana que cada uma usou; os filtros também perguntam à ponte (`GET /api/execucoes?skill=&rotina=&estado=&q=`) pelas mais antigas. As de manutenção (`/aplicar-acoes`, `/espelhar-*`) ficam recolhidas num filtro à parte. |
| Uma execução | As etapas andam ao vivo pelo SSE; a parada de aprovação, o cancelar e o rodar de novo são os da Parte 7 do documento 06. |
| Comando equivalente | `GET /api/execucoes/:id/comando`: o `claude -p "…" --model … --max-budget-usd … --max-turns …` com o teto e o limite de turnos que valeram para esta execução. A ponte roda isto pelo Agent SDK, não pelo terminal. |
| Uso | Os tokens, o ≈% da semana e da sessão de 5 h que ela usou, o custo estimado (secundário) e o teto (o que a execução levou como `--max-budget-usd`, em ≈%). |

### 9.6 Insights (`#/insights`)

| O quê | Como |
|---|---|
| Os dados | `GET /api/uso?periodo=7\|30\|mes`, somado por dia no fuso do usuário, das tabelas `execucoes` e `aprovacoes` do SQLite. |
| O que muda do protótipo | Tudo em % do plano (≈ % da semana, com o custo estimado só no `title`). O uso do plano por dia empilhado por modelo (Haiku, Sonnet, Opus e Fable, pelo `modelUsage`, que inclui os subagentes); a comparação com o período anterior; os tetos reais (a semana, a maior execução da semana e o mês de cada rotina); os **Limites do plano** (sessão, semana, semana do Opus) só com o aviso de limite; o cache pelo `cache_read_input_tokens` e `cache_creation_input_tokens`. |
| Recomendações (tipo B) | "Pedir recomendações" é um pedido avulso no Haiku com os agregados do período no texto; o resultado chega em Entregas e nada muda sozinho. |
