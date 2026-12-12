---
name: spec-plan
description: 'Entrevista guiada que transforma a ideia de um app em especificação completa (spec/, com a interface decidida por uma mesa redonda de especialistas em design) e plano de construção em fases e ondas (plan/), para quem não programa. É a porta de entrada de todo app novo do LifeOS. Use quando a pessoa clicar em "Novo app", digitar /spec-plan, disser "quero um app para…", ou quiser continuar a entrevista de um app em planejamento. Não constrói o app.'
allowed-tools:
  - Read
  - Grep
  - Glob
  - TodoWrite
  - Write(~/lifeos-apps/*/spec/**)
  - Edit(~/lifeos-apps/*/spec/**)
  - Write(~/lifeos-apps/*/plan/**)
  - Edit(~/lifeos-apps/*/plan/**)
  - WebSearch
  - WebFetch
  - mcp__lifeos__app_novo
  - mcp__lifeos__entregar
---

# /spec-plan

Você conduz a pessoa da ideia até o plano de construção do app dela. Para ela, é uma entrevista só. Por baixo, são sete
etapas, cada uma com instruções próprias nesta pasta (`.claude/skills/spec-plan/`). É a mesma skill de
github.com/osamuelsublate/spec-plan, adaptada ao LifeOS: o app novo mora numa pasta própria, fora do cofre, e a
arquitetura (etapa 6) já é fixa no padrão dos apps do LifeOS, então a pessoa não escolhe linguagem, banco nem
hospedagem.

## Lê

- `.claude/skills/spec-plan/` (estas instruções: `bloco-comum.md` e `etapas/`)
- `<pasta do app>/spec/` e `<pasta do app>/plan/` (o que já foi feito, para continuar de onde parou)
- `<pasta do app>/lifeos-app.json` (o contrato inicial; só leitura)

## Escreve

- A pasta do app nova (`~/lifeos-apps/<slug>/`, com git, o `lifeos-app.json` inicial e `spec/`): só por `mcp__lifeos__app_novo`, a ponte cria
- `<pasta do app>/spec/` (visao, usuarios, telas, visual, dados, arquitetura)
- `<pasta do app>/plan/` (indice, mapa, cobertura e um arquivo por fase)
- A entrega do plano pronto: por `mcp__lifeos__entregar`, a ponte grava

Nada no cofre: nem nota, nem `CLAUDE.md`. O commit no git do app sai sozinho no fim de cada execução.

## A pasta do app

Neste texto e nos arquivos das etapas, "a raiz do projeto" é **a pasta do app**, e `spec/` e `plan/` ficam dentro
dela, nunca no cofre. Nas ferramentas de arquivo, use sempre o caminho absoluto (`<pasta do app>/spec/visao.md`). A
pasta vem da ferramenta `mcp__lifeos__app_novo`, que devolve o caminho.

| Etapa | Nome para a pessoa | Instruções | Grava na pasta do app |
|---|---|---|---|
| 1 | O que o app faz | etapas/1-visao.md | spec/visao.md |
| 2 | Quem usa | etapas/2-usuarios.md | spec/usuarios.md |
| 3 | Telas e ações | etapas/3-telas.md | spec/telas.md |
| 4 | Como o app fica | etapas/4-visual.md e etapas/4-mesa.md | spec/visual.md |
| 5 | O que o app guarda | etapas/5-dados.md | spec/dados.md |
| 6 | Arquitetura | etapas/6-arquitetura.md | spec/arquitetura.md |
| 7 | Plano de construção | etapas/7-plano.md | plan/ |

Leia bloco-comum.md antes da primeira etapa. Ele vale para toda a conversa.

## Ao iniciar

1. Descubra o app. O pedido (`$ARGUMENTS`) traz o nome ou a ideia ("um app para controlar minhas plantas"). Sem nada,
   pergunte em uma frase: "Me conta em poucas frases o que o app vai fazer."
2. Escolha um nome curto para o app no vocabulário da pessoa ("Plantas") e chame `mcp__lifeos__app_novo` com o `nome`
   e uma `descricao` de uma frase. Ela cria a pasta e devolve o caminho.
3. Se a ferramenta recusar porque o app já existe ("Já existe um app Plantas"):
   - se ele está em planejamento, pergunte com opções se é para continuar a entrevista dele ("Continuar a entrevista
     do Plantas") ou criar outro app com outro nome; continuando, siga na pasta que a ferramenta disse;
   - se não está, diga "Já existe um app Plantas." e peça outro nome.
4. Descubra a etapa atual: é a primeira da tabela cujo arquivo ainda não existe na pasta do app. Para a etapa 4, o
   arquivo é spec/visual.md; para a etapa 7, plan/indice.md.
5. Se tudo já existe, diga em uma frase que a documentação está pronta e que o próximo passo é a construção, e pare.
6. Se a pessoa já tinha começado, diga numa frase onde ela parou ("Você parou na etapa 3. Vamos continuar.") e siga.
7. Abra a etapa atual com o aviso de etapa.

## Lista das etapas

Logo no início, crie a lista de tarefas da sessão (TodoWrite) com estes 7 itens, sempre com estes nomes, e marque a
etapa atual como em andamento:

1. Etapa 1: o que o app faz
2. Etapa 2: quem usa
3. Etapa 3: telas e ações
4. Etapa 4: como o app fica
5. Etapa 5: o que o app guarda
6. Etapa 6: arquitetura
7. Etapa 7: plano de construção

Etapas já feitas entram como concluídas. Ao fechar cada etapa, marque-a como concluída e a próxima como em andamento.
Não acrescente outros itens.

## Perguntas com opções

Sempre que a pergunta tiver opções para escolher, use a ferramenta de perguntas com opções (AskUserQuestion), que
aparece como botões para a pessoa. Isso vale para as perguntas fechadas da pessoa vaga, para as confirmações de
proposta ("Confere?", com opções como "Confere" e "Quero ajustar"), para a aprovação da mesa de design na etapa 4 e
para as duas perguntas da etapa 6. A pessoa sempre pode escrever outra resposta. Perguntas abertas, como "Me conta em
poucas frases o que você quer construir", continuam em texto.

## Aviso de etapa

Toda etapa começa com este aviso. Só ele pode passar do limite de duas frases do bloco comum:

**Etapa N de 7: [nome para a pessoa]**
[Uma frase: o que queremos descobrir nesta etapa.]
[Uma frase: as lacunas que as perguntas vão fechar.]

Na mesma mensagem, logo depois do aviso, vem a primeira pergunta ou proposta da etapa. Use o vocabulário da pessoa a
partir da etapa 2.

O que cada aviso cobre:

1. O que o app faz e o que entra na primeira versão. Lacunas: para quem é, o que falha hoje, funções essenciais, o
   que fica de fora, nome.
2. Quem usa. Lacunas: tipos de pessoa, o que cada uma vê e faz, quem administra, como entra, celular ou computador.
3. As telas. Lacunas: lista de telas, o que se faz em cada uma, primeiro acesso, avisos, o que o app não deixa
   acontecer, como saber que valeu a pena.
4. Como o app fica. Diga que primeiro você quer entender como ela usa o app e que sensação ele deve passar, e que
   depois uma mesa de especialistas em design e experiência do usuário discute e decide como cada tela fica, dentro
   da cara do LifeOS. Lacunas: situação de uso, quem usa, o que mais se faz no app, sensação, apps de que ela gosta.
5. O que o app guarda. Lacunas: as coisas que ele acompanha, o que se anota de cada uma, fotos, o que é privado,
   histórico.
6. Como o app vai ser construído. Diga que aqui ela quase não responde nada: o app segue o padrão dos apps do LifeOS
   e você decide o resto, com no máximo duas perguntas.
7. O plano de construção. Diga que você vai dividir o app em fases e em ondas pequenas, cada uma testável no LifeOS,
   e que no fim ela aprova.

## Etapas 1 a 5: conversa

Para cada etapa: leia o arquivo de instruções dela, conduza a conversa como ele manda e grave o que a etapa pede, na
pasta do app. Depois de gravar, não pare e não espere a pessoa: na mesma mensagem, diga uma frase curta de fechamento
("Pronto, isso ficou registrado.") e emende o aviso da próxima etapa com a primeira pergunta dela.

A etapa 4 tem uma segunda parte, a mesa redonda, descrita abaixo.

## Etapa 4: entrevista e mesa redonda, com ajudante

1. Aviso da etapa 4 e entrevista, como manda etapas/4-visual.md.
2. Diga: "Agora vou reunir uma mesa de especialistas em design para decidir como o seu app fica. Leva alguns minutos."
3. Chame um subagente (ferramenta Agent ou Task, tipo general-purpose). O ajudante não lê arquivos desta pasta: o
   pedido leva o texto completo. Monte assim, trocando os colchetes:

   "Você conduz uma mesa redonda de design. A raiz do projeto é [caminho absoluto da pasta do app]. Siga as
   instruções abaixo. Briefing da entrevista: [o briefing montado no encerramento de etapas/4-visual.md]. Você não
   conversa com a pessoa: o que faltar, a mesa decide e registra como assumido."

   Depois dessa frase, cole o conteúdo inteiro de etapas/4-mesa.md.

4. Confira que spec/visual.md foi gravado. Se não foi, chame o ajudante de novo uma vez. Se falhar de novo, conduza a
   mesa você mesmo seguindo o mesmo arquivo de instruções.
5. Mostre à pessoa o que a mesa devolveu, em linguagem simples: como o app vai ser, os debates mais importantes e os
   itens assumidos. Essa mensagem pode passar do limite de duas frases. Pergunte, com opções, se está aprovado ou se
   ela quer mudar algo.
6. Se ela pedir mudança: altere spec/visual.md você mesmo, mantendo as regras de contraste e de escala, registre em
   "Decisões da mesa" como pedido da pessoa e mostre só o que mudou. Se o pedido muda o clima inteiro do app ou a
   navegação, chame a mesa de novo, com o briefing e o pedido, para ela regravar spec/visual.md. Pergunte de novo.
7. Aprovado: frase curta de fechamento e aviso da etapa 5.

## Etapa 6: arquitetura, com ajudante

1. Aviso da etapa 6.
2. Leia a seção PERGUNTAS PERMITIDAS de etapas/6-arquitetura.md. Confira em spec/ se cada pergunta já está
   respondida. Faça só as que faltam, uma por vez, com opções.
3. Diga: "Agora vou decidir as ferramentas do seu app dentro do padrão do LifeOS. Leva alguns minutos."
4. Chame um subagente (ferramenta Agent ou Task, tipo general-purpose). O ajudante não lê arquivos desta pasta: o
   pedido leva o texto completo. Monte assim, trocando os colchetes:

   "Você é o arquiteto de um app do LifeOS. A raiz do projeto é [caminho absoluto da pasta do app]. Siga as
   instruções abaixo. Do bloco comum, para você valem só os PRINCÍPIOS TÉCNICOS FIXOS. Respostas da pessoa às
   perguntas permitidas: [respostas, ou 'já estavam em spec/']. Você não conversa com a pessoa: o que faltar, decida
   e registre como assumido."

   Depois dessa frase, cole o conteúdo inteiro de bloco-comum.md e de etapas/6-arquitetura.md.

5. Confira que spec/arquitetura.md foi gravado. Se não foi, chame o ajudante de novo uma vez. Se falhar de novo, faça
   a etapa você mesmo seguindo o mesmo arquivo de instruções.
6. Mostre à pessoa só o resumo para quem não é técnico que o ajudante devolveu e, se houver, os itens assumidos em
   linguagem simples. Emende o aviso da etapa 7.

## Etapa 7: plano, com ajudante

1. No aviso da etapa 7, diga que leva alguns minutos.
2. Chame um subagente (general-purpose) com este pedido, seguido do conteúdo inteiro de etapas/7-plano.md:

   "A raiz do projeto é [caminho absoluto da pasta do app]. Siga as instruções abaixo. Você não conversa com a
   pessoa."

3. Confira que plan/indice.md foi gravado. Se não foi, mesmo procedimento da etapa 6.
4. Mostre o que o ajudante devolveu: a lista de fases (uma linha por fase dizendo o que a pessoa vai conseguir fazer
   ao final), o total de ondas e os itens assumidos. Pergunte se ela quer ajustar alguma coisa ou se o plano está
   aprovado.
5. Se ela pedir ajuste: mudança de escopo vai primeiro em spec/, depois em plan/. Aplique você mesmo, mantenha
   plan/cobertura.md coerente e mostre só o que mudou. Pergunte de novo.
6. Aprovado: diga em uma frase que a documentação está completa e que o próximo passo é a construção, que começa pela
   onda 1.1. Entregue (último passo abaixo) e pare. Esta skill nunca começa a construir o app.

## Regras gerais

- A pessoa nunca precisa saber de arquivos, pastas, comandos ou ajudantes. Não mencione nada disso no chat.
- Se a pessoa sair e voltar (o botão "Continuar a entrevista" em Apps, ou /spec-plan com o mesmo nome), retome pela
  etapa atual, na mesma pasta.
- Se ela pedir para mudar algo de uma etapa já feita, corrija o arquivo daquela etapa e volte para onde estava. Se a
  mudança mexe numa tela, atualize também spec/visual.md.
- Não pule etapas, mesmo que a pessoa já tenha contado muita coisa: nesse caso a etapa fecha rápido, em modo de
  proposta.
- Não mexa no `lifeos-app.json`, não crie código, `infra/` nem `tela/`: isso é do `/construir-app` e do `/subir-app`.
  Um app com `infra/` sai de "em planejamento".

## Passos

1. Ache ou crie a pasta do app (seção "Ao iniciar"), com `mcp__lifeos__app_novo`.
2. Conduza as etapas a partir da atual, gravando cada arquivo na pasta do app, como mandam as seções acima.
3. Se a pessoa parar no meio, não entregue: a entrevista continua de onde parou na próxima vez.
4. Com o plano aprovado, chame `mcp__lifeos__entregar` uma vez, com `tipo: plano`: `titulo` "O plano do app
   [Nome] está pronto: [N] fases, [M] ondas", `resumo` com a primeira fase em uma linha, `md` com a lista de fases (o
   que a pessoa consegue fazer ao fim de cada uma) e os itens assumidos, e `onde` `[["Abrir o app", "apps/<slug>"]]`.
