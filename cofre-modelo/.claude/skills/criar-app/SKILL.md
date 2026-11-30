---
name: criar-app
description: 'Conduz a entrevista do "Novo app" (oito perguntas, uma por vez) e cria o app como um manifesto, sem código: a pasta de notas com o CLAUDE.md dela, a skill dona, as rotinas pausadas e o manifesto .lifeos/apps/<slug>/app.yaml registrado no LifeOS. Use quando a pessoa clicar em "Novo app", em "Promover a app" num artefato, ou pedir no chat "quero um app para as minhas leituras".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - mcp__lifeos__rotina_criar
  - mcp__lifeos__entregar
---

# /criar-app

Entrevista a pessoa e cria um app: uma pasta de notas, uma tela descrita por um manifesto e uma skill que a mantém em dia.

## Lê

- `CLAUDE.md`
- `.lifeos/apps/*/app.yaml` (os apps que já existem, para não repetir o slug)
- `.claude/skills/*/SKILL.md` (os nomes das skills que já existem)
- `.lifeos/rotinas/*.yaml` (os horários que já estão ocupados)
- a pasta do assunto, se ela já existir (ex.: `leituras/`), e o artefato de origem, se veio de "Promover a app"

## Escreve

- `.claude/skills/<slug>/SKILL.md` (a skill dona), por `mcp__lifeos__skill_gravar` (a ponte grava; o Claude não
  escreve em `.claude/`)
- a rotina, pausada, só se houver automação, por `mcp__lifeos__rotina_criar` (a ponte grava `.lifeos/rotinas/`)
- o manifesto e o `CLAUDE.md` da pasta do app, por `mcp__lifeos__app_registrar` (campos `manifesto` e `claude_md`; a
  ponte grava `.lifeos/apps/<slug>/app.yaml` e `<pasta>/CLAUDE.md`). Você não grava `CLAUDE.md` nem `.lifeos/` direto

## Passos

1. Leia o contexto. O pedido (`$ARGUMENTS`) pode já trazer o assunto; mesmo assim, faça a entrevista.
2. **A entrevista.** Pergunte **uma coisa por vez** com a ferramenta `AskUserQuestion`: a janela do "Novo app" mostra
   cada pergunta com as opções, aceita resposta escrita e tem os botões "Você decide" e "Voltar". **A pergunta 1 é da
   janela**: "Que parte da sua vida esse app vai cuidar?" vira o pedido (`/criar-app <a frase da pessoa>`). Com o
   assunto em `$ARGUMENTS`, comece pela pergunta 2; sem ele (pedido no chat), pergunte o assunto primeiro, com
   `header: Assunto`.

   O que a janela lê em cada pergunta (siga à risca):
   - o `header` diz qual é a pergunta: `Guarda`, `Fontes`, `Tela`, `Sozinho`, `Frequência`, `Ok`, `Nome`, `Resumo`;
   - a sua sugestão é a opção cuja `description` começa com **"Sugestão"** (ex.: `"Sugestão: é o que todo livro tem"`).
     Na múltipla escolha ela já vem marcada; "Você decide" responde com ela;
   - no máximo 4 opções por pergunta (o limite do `AskUserQuestion`): ponha as mais prováveis; a pessoa escreve o resto;
   - a resposta "Você decide" chega como a própria sugestão; uma resposta escrita chega como texto.

   As perguntas:
   2. `Guarda` (múltipla): "Certo, um app de **Nome**. Cada nota do app vai ser **um item** (um livro, uma viagem…).
      O que ela guarda?" As propriedades sugeridas, todas como sugestão.
   3. `Fontes` (múltipla): "De onde vêm essas informações?" As notas que já existem na pasta (se houver), as fontes do
      assunto, "Eu mesmo escrevo", "O que eu capturar na caixa de entrada", "Meus e-mails", "Minha agenda".
   4. `Tela` (única): "O que você quer ver primeiro ao abrir o app?" Lista com filtros · Quadro por status · Calendário
      · Galeria · Números e gráfico no topo.
   5. `Sozinho` (múltipla): "O que eu devo fazer sozinho por esse app?" As automações do assunto (as duas primeiras como
      sugestão) e **"Nada por enquanto: só guardar"**, que exclui as outras.
   6. `Frequência` (única): "E com que frequência isso roda?" Só quando eu pedir · Todo dia, às 08:00 · Toda semana,
      domingo às 18:00 · Quando chegar algo novo. **Pule esta pergunta** se a resposta da 5 foi só "Nada por enquanto".
   7. `Ok` (única): "O que precisa do seu ok antes de eu fazer?" "Só o que sair do LifeOS (e-mail, compra, mensagem)" ·
      "Também qualquer mudança nas minhas notas". Se uma fonte for a web e houver automação, diga já aqui que a
      busca na web de uma rotina sempre espera o ok (ela para em Aprovações): a ponte não deixa uma rotina buscar na
      web sozinha. Não descubra isso só na hora de criar.
   8. `Nome` (texto): "Última: como chamamos o app?" A primeira opção é o nome sugerido (até 28 caracteres): a janela
      põe ele na caixa.

   **Voltar.** Se a resposta chegar como `Voltar: <header>` (com o texto em `response`), a pessoa voltou e corrigiu
   aquela pergunta: use a resposta nova que vem no texto, esqueça as respostas que vieram depois dela e pergunte de novo
   a partir da seguinte.
3. **O resumo** (`header: Resumo`). Pergunte, ainda com `AskUserQuestion`, se pode criar, com as opções **"Criar o
   app"** e "Voltar e corrigir". A pergunta é o resumo, numa linha por item, no formato `Rótulo: texto` (a janela
   desenha o cartão a partir delas):

   ```
   Pronto, já tenho o que preciso. Confira o que eu vou criar:
   Pasta de notas: leituras-app/ — cada nota é um livro, com autor, status e nota
   De onde vem: Eu mesmo escrevo; Os livros que cito no diário
   Tela: Quadro por status, em Apps
   Skill: /leituras — sugere o próximo livro; resume os trechos
   Quando roda: Toda semana, domingo às 18:00
   Pede o seu ok: Só o que sair do LifeOS
   Início: O app ganha um widget.
   ```

   **Pasta que já tem notas da pessoa.** Um app não toma uma pasta da gaveta Notas que já tem notas dela (ex.:
   `leituras/` com 14 notas): a ponte recusa. Diga isso no resumo e use uma pasta nova (`leituras-app/`); a pessoa pode
   mover as notas para lá depois, pela Memória. Numa rotina, o `CLAUDE.md` também só entra numa pasta nova.
4. O **slug** sai do nome: minúsculas, sem acento, com hífens. Se já existe um app ou uma skill com ele, acrescente
   `-2`, `-3`… A `pasta` é a que ficou combinada no passo 3: uma pasta nova, ou uma que existe e não tem notas.
5. Escreva o texto do `CLAUDE.md` da pasta do app (ele vai no campo `claude_md` de `mcp__lifeos__app_registrar`, no
   passo 8): o que é uma nota do app, o frontmatter exato (`tipo: <slug-no-singular>` e as propriedades escolhidas,
   com o tipo de cada uma), as fontes, a **skill dona** (`/<slug>`) e a regra do ok (pergunta 7).
6. Crie a skill dona com `mcp__lifeos__skill_gravar` (`nome: <slug>` e o `conteudo` do `SKILL.md`), no formato das
   skills do LifeOS: `name` igual ao slug, `description` dizendo quando usar, `allowed-tools` **só com o que é livre**
   (`Read`, `Grep`, `Glob`, `Edit(/<pasta>/**)` e `Write(/<pasta>/**)` com o caminho da pasta do app, e as
   `mcp__lifeos__` livres; nunca conectores, curingas, publicar nem `Bash`), **sem `model`, `effort` nem `hooks`**, as
   seções `## Lê`, `## Escreve`, `## Passos`, e o fim chamando `mcp__lifeos__entregar`. Se a ponte recusar, corrija
   pelo motivo.
7. Se houver automação, crie a rotina com `mcp__lifeos__rotina_criar`, montando os campos, o horário e as colunas
   como nos passos 3 a 7 da `/criar-rotina` (`.claude/skills/criar-rotina/SKILL.md`), com `modelo: sonnet`,
   `teto_usd: 0.20`, `ligada: false` e `perdida: rodar`. O horário sai da pergunta 6:
   - "Só quando eu pedir" → a rotina sem agendamento, `quando: { frequencia: manual }`;
   - "Todo dia, às 08:00" → `{ frequencia: diaria, hora: "08:00" }`;
   - "Toda semana, domingo às 18:00" → `{ frequencia: semanal, dias: [dom], hora: "18:00" }`;
   - "Quando chegar algo novo" ainda não tem gatilho: crie `{ frequencia: diaria, hora: "08:00" }` e diga isso na
     entrega.

   Nas colunas: escrever só na pasta do app, com o caminho (`Edit(/<pasta>/**)`, `Write(/<pasta>/**)`); o que sai do
   LifeOS em `aprovacao`; `WebSearch` e `WebFetch` (busca na web) sempre em `aprovacao`, nunca em `livre` (a ponte
   recusa); se a pergunta 7 pediu, também as mudanças nas notas (aí `Edit` e `Write` da pasta vão para
   `aprovacao`).
8. Monte o manifesto e registre-o com `mcp__lifeos__app_registrar`, com o manifesto (`manifesto`) e o texto do passo 5
   (`claude_md`). A ponte grava `.lifeos/apps/<slug>/app.yaml` e `<pasta>/CLAUDE.md`. O manifesto é **só YAML, nunca
   JavaScript, HTML ou CSS**:

   ```yaml
   nome: Leituras
   slug: leituras
   icone: book                 # livro, avião, casa, imagem; o genérico usa apps
   categoria: Estudos
   descricao: "A frase da pergunta 1, inteira, com a primeira letra maiúscula."
   pasta: leituras/
   skill: /leituras
   rotinas: [leituras]
   widget: { largura: 3, altura: 3 }
   combinado:                  # as respostas da entrevista, para a lateral "O que ficou combinado" da tela
     nota: um livro
     guarda: [autor, status, nota, terminei]
     fontes: [Eu mesmo escrevo]
     tela: Quadro por status
     sozinho: [Sugerir o próximo livro]
     quando: "Toda semana, domingo às 18:00"
     ok: "Só o que sair do LifeOS"
   tela:
     - bloco: cartoes-numero
       cartoes:
         - { rotulo: "Lendo", consulta: { contar: true, onde: { status: lendo } } }
     - bloco: tabela-notas
       colunas: [autor, status, nota]
       consulta: { ordenar: "-terminei" }
     - bloco: botao-skill
       rotulo: "Sugerir o próximo livro"
       skill: /leituras
   ```

   Os blocos são **só** os da biblioteca fixa: `tabela-notas`, `cartoes-numero`, `grafico-barras`, `grafico-linha`,
   `lista-pendencias`, `skyline-3d`, `aneis-3d`, `texto`, `botao-skill`, `importar`. Cada consulta lê as propriedades
   das notas da `pasta` (e nada fora dela): `fonte` (padrão: as notas da pasta; `*.csv` para planilhas), `onde`,
   `desdobrar` (um campo lista), `agrupar` (com `por: dia|semana|mes`), `somar`, `contar` ou `maximo`, `ordenar`
   (`-campo` para decrescente) e `limite`. Datas aceitam `@hoje`, `@semana`, `@mes` e deslocamentos (`@hoje-7d`).
   Monte os blocos pelos exemplos acima; se o cofre tiver outros apps, os `.lifeos/apps/*/app.yaml` deles também
   servem de exemplo. Quem confere os campos é a `mcp__lifeos__app_registrar`: ela diz qual campo não vale e por quê.
   Não procure o código do LifeOS: ele não está no cofre. Se a tela pedida precisa de um bloco que não existe, use o mais próximo e diga na entrega o que faltou.
   Se `mcp__lifeos__app_registrar` recusar o manifesto, corrija pelo motivo que ela devolver.
9. Termine chamando `mcp__lifeos__entregar` com `tipo: criado`, `titulo` liderando pelo resultado ("App novo pronto:
   Leituras"), `resumo` "a pasta, a tela e a skill · ganhou um widget no Início", no `md` as três partes (**O que eu
   criei**, **O que ficou combinado**, **No Início**) e `onde` com "Abrir o app" (rota `apps/<slug>`) e "Ver no Início"
   (rota `inicio`).

## Regras

- As rotinas do app nascem pausadas. A pessoa liga quando quiser.
- Nunca use como pasta do app uma pasta que já tem notas da pessoa (passo 3): a ponte recusa. Nem uma pasta do sistema
  (`entrada/`, `ideias/`, `artefatos/`, `tarefas/`, `diario/`, `habitos/`, `agenda/`, `email/`, `entregas/`, `foco/`,
  `hoje/`), nem uma skill de manutenção (`/aplicar-acoes`, `/espelhar-…`) como skill do app: a ponte recusa também.
- A skill dona entra só por `mcp__lifeos__skill_gravar` (o `.claude/` é protegido). Num pedido da pessoa, o clique
  dela já é o ok.
