---
name: criar-app
description: 'Conduz a entrevista do "Novo app" (oito perguntas, uma por vez) e cria o app como um manifesto, sem código: a pasta de notas com o CLAUDE.md dela, a skill dona, as rotinas pausadas e o manifesto .lifeos/apps/<slug>/app.yaml registrado no LifeOS. Use quando a pessoa clicar em "Novo app", em "Promover a app" num artefato, ou pedir no chat "quero um app para as minhas leituras".'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write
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

- `<slug>/CLAUDE.md` (a pasta de notas do app)
- `.claude/skills/<slug>/SKILL.md` (a skill dona)
- `.lifeos/rotinas/<slug>.yaml` (a rotina, pausada, só se houver automação)
- `.lifeos/apps/<slug>/app.yaml` (o manifesto, registrado por `mcp__lifeos__app_registrar`)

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
4. O **slug** sai do nome: minúsculas, sem acento, com hífens. Se já existe um app, uma pasta ou uma skill com ele,
   acrescente `-2`, `-3`…
5. Crie `<slug>/CLAUDE.md`: o que é uma nota do app, o frontmatter exato (`tipo: <slug-no-singular>` e as propriedades
   escolhidas, com o tipo de cada uma), as fontes, a **skill dona** (`/<slug>`) e a regra do ok (pergunta 7).
6. Crie `.claude/skills/<slug>/SKILL.md` no formato das skills do LifeOS: `name`, `description` dizendo quando usar,
   `allowed-tools` **só com o que é livre** (nunca enviar, pagar, criar evento, publicar, nem `Bash`), **sem `model` e
   sem `effort`**, as seções `## Lê`, `## Escreve`, `## Passos`, e o fim chamando `mcp__lifeos__entregar`.
7. Se houver automação, crie `.lifeos/rotinas/<slug>.yaml` com a frequência da pergunta 6, `ligada: false`,
   `modelo: sonnet`, `teto_usd: 0.20`, `perdida: rodar` e as colunas de permissão (o que sai do LifeOS em
   `aprovacao`; se a pergunta 7 pediu, também as mudanças nas notas). "Quando chegar algo novo" ainda não tem gatilho:
   crie a rotina diária às 08:00 e diga isso na entrega.
8. Escreva o manifesto `.lifeos/apps/<slug>/app.yaml` e registre-o com `mcp__lifeos__app_registrar`. O manifesto é
   **só YAML, nunca JavaScript, HTML ou CSS**:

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
- Gravar em `.claude/skills/` pede o ok da pessoa ao Claude Code (é uma pasta protegida); num pedido dela, a ponte já
  libera.
