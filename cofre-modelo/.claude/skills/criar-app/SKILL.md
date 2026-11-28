---
name: criar-app
description: 'Conduz a entrevista do "Novo app" (oito perguntas, uma por vez) e cria o app como um manifesto, sem código: a pasta de notas com o CLAUDE.md dela, a skill dona, as rotinas pausadas e o manifesto .lifeos/apps/<slug>/app.yaml registrado no LifeOS. Use quando a pessoa clicar em "Novo app", em "Promover a app" num artefato, ou pedir no chat "quero um app para as minhas leituras".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - mcp__lifeos__rotina_criar
  - mcp__lifeos__app_registrar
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
2. **A entrevista.** Pergunte **uma coisa por vez** com a ferramenta `AskUserQuestion` (a ponte mostra cada pergunta na
   janela do "Novo app", com as opções e o botão "Você decide"). Cada pergunta traz opções prontas sugeridas para o
   assunto e aceita resposta escrita. "Você decide" vale a sua sugestão. As oito perguntas:
   1. "Que parte da sua vida esse app vai cuidar? Pode responder em uma frase." (texto; ideias: Leituras, Viagens,
      Casa, Estúdio). A resposta define o assunto, o que é "uma nota" e as sugestões das próximas.
   2. "Certo, um app de *Nome*. Cada nota do app vai ser *um item*. O que ela guarda?" (múltipla escolha; as
      propriedades sugeridas vêm todas marcadas; a pessoa desmarca e acrescenta).
   3. "De onde vêm essas informações?" (múltipla: as notas que já existem na pasta, se houver; as fontes do assunto;
      "Eu mesmo escrevo"; "O que eu capturar na caixa de entrada"; "Meus e-mails"; "Minha agenda").
   4. "O que você quer ver primeiro ao abrir o app?" (única: Lista com filtros · Quadro por status · Calendário ·
      Galeria · Números e gráfico no topo).
   5. "O que eu devo fazer sozinho por esse app?" (múltipla: as automações do assunto, as duas primeiras marcadas, e
      "Nada por enquanto: só guardar", que exclui as outras).
   6. "E com que frequência isso roda?" (única: Só quando eu pedir · Todo dia, às 08:00 · Toda semana, domingo às
      18:00 · Quando chegar algo novo). **Pule esta pergunta** se a resposta da 5 foi só "Nada por enquanto".
   7. "O que precisa do seu ok antes de eu fazer?" (única: "Só o que sair do LifeOS (e-mail, compra, mensagem)" ·
      "Também qualquer mudança nas minhas notas").
   8. "Última: como chamamos o app?" (texto; sugira o nome, até 28 caracteres).
3. **O resumo.** Mostre o que será criado e pergunte, ainda com `AskUserQuestion`, se pode criar (Criar o app ·
   Voltar e corrigir): a pasta (`<slug>/`, o que cada nota é e as propriedades), de onde vem, a tela, a skill e o que
   ela faz sozinha, quando roda, o que pede o ok, e "o app ganha um widget no Início". Se a pessoa corrigir, refaça só
   a pergunta dela.

   **Pasta que já tem notas da pessoa.** Se a pasta do app já existe e tem notas dela (ex.: `leituras/` na gaveta
   Notas), diga isso no resumo, com todas as letras: "a pasta `leituras/` já tem 14 notas suas. Com o app, ela passa
   para a gaveta Registros e ganha uma dona, a `/leituras`: daí em diante, só a `/leituras` e a tela do app escrevem
   ali, e as suas notas abrem só para leitura na Memória". Ofereça a alternativa de uma pasta nova (`leituras-app/`).
   Só use a pasta existente com o ok explícito dela nessa pergunta; sem o ok, use a pasta nova.
4. O **slug** sai do nome: minúsculas, sem acento, com hífens. Se já existe um app ou uma skill com ele, acrescente
   `-2`, `-3`… A `pasta` é a que ficou combinada no passo 3 (a existente, com o ok, ou uma nova sem notas).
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
   LifeOS em `aprovacao`; se a pergunta 7 pediu, também as mudanças nas notas (aí `Edit` e `Write` da pasta vão para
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
   combinado:                  # as respostas da entrevista, para a lateral "O que ficou combinado"
     nota: um livro
     guarda: [autor, status, nota, terminei]
     fontes: [Eu mesmo escrevo]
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
   `lista-pendencias`, `skyline-3d`, `aneis-3d`, `texto`, `botao-skill`. Cada consulta lê as propriedades das notas da
   `pasta`. Se a tela pedida precisa de um bloco que não existe, use o mais próximo e diga na entrega o que faltou.
   Se `mcp__lifeos__app_registrar` recusar o manifesto, corrija pelo motivo que ela devolver.
9. Termine chamando `mcp__lifeos__entregar` com `tipo: criado`, `titulo` liderando pelo resultado ("App novo pronto:
   Leituras"), `resumo` "a pasta, a tela e a skill · ganhou um widget no Início", no `md` as três partes (**O que eu
   criei**, **O que ficou combinado**, **No Início**) e `onde` com "Abrir o app" (rota `apps/<slug>`) e "Ver no Início"
   (rota `inicio`).

## Regras

- As rotinas do app nascem pausadas. A pessoa liga quando quiser.
- Nunca ponha um `CLAUDE.md` com dona numa pasta que já tem notas da pessoa sem dizer isso na entrevista e ter o ok
  dela (passo 3).
- A skill dona entra só por `mcp__lifeos__skill_gravar` (o `.claude/` é protegido). Num pedido da pessoa, o clique
  dela já é o ok.
