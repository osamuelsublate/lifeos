---
name: construir-app
description: 'Constrói a próxima onda do plano de um app do LifeOS: lê o plan/indice.md da pasta do app, executa só a onda ativa a partir do modelo de app do LifeOS, sobe o app pelo LifeOS (com o /subir-app), confere pelo print e pelos logs, marca a onda como concluída no plano, faz o commit no git do app e para com o "Teste da pessoa" da onda. Use quando a pessoa clicar em "Construir a próxima onda" num app, digitar /construir-app <app>, ou pedir "constrói a próxima parte do app…". Uma onda por vez; nunca começa a seguinte.'
allowed-tools:
  - Bash
  - BashOutput
  - KillShell
  - Read
  - Write
  - Edit
  - MultiEdit
  - Grep
  - Glob
  - TodoWrite
  - WebFetch
  - WebSearch
  - mcp__lifeos__app_subir
  - mcp__lifeos__app_logs
  - mcp__lifeos__app_ver
  - mcp__lifeos__app_esquema
  - mcp__lifeos__app_consultar
  - mcp__lifeos__entregar
---

# /construir-app

O `/spec-plan` deixou na pasta do app a especificação (`spec/`) e o plano de construção em fases e ondas (`plan/`).
Você constrói **uma onda**: a ativa. Constrói, sobe pelo LifeOS, confere pelo print e pelos logs, atualiza o plano e
para, para a pessoa testar. Ela aprova antes da próxima: quem começa a próxima onda é um novo `/construir-app`.

## Lê

- `<pasta do app>/plan/indice.md` (o "Onde estamos": a fase e a onda ativas) e o `plan/faseN_<nome>.md` da onda ativa
- os arquivos e seções de `<pasta do app>/spec/` que a onda manda ler em "Ler antes" (sempre `spec/arquitetura.md`, e
  `spec/visual.md` de cada tela da onda)
- o modelo de app do LifeOS, na pasta `$LIFEOS_MODELOS`
- `$LIFEOS_MODELOS/app-react/GUIA.md`, o guia curto de estilo (kit, estados obrigatórios, textos, nada de cor fixa,
  acessibilidade): leia sempre, antes de escrever qualquer tela ou widget, e siga em tudo
- o código que o app já tem, na pasta do app
- os dados do app, só para conferir: `mcp__lifeos__app_esquema` e `mcp__lifeos__app_consultar`

## Escreve

- o código do app na pasta do app (`~/lifeos-apps/<slug>/`, fora do cofre): `tela/`, `servidor/`,
  `servidor/migracoes/`, `infra/`, o `lifeos-app.json` e o `README.md`, só no que a onda pede
- `<pasta do app>/plan/`: o status da onda, o "Onde estamos" do `plan/indice.md` e as notas do que foi feito
- o commit no git do app (o terminal, `git -C <pasta do app>`); nunca `git push`
- a subida do app no Docker: só por `mcp__lifeos__app_subir` (seguindo a skill `/subir-app`), a ponte sobe
- a entrega: por `mcp__lifeos__entregar`, a ponte grava

Nada no cofre: nem nota, nem `CLAUDE.md`. `spec/` só muda se a pessoa pedir.

## Ao iniciar

1. Ache o app. O pedido (`$ARGUMENTS`) traz o slug ou o nome ("plantas", "Plantas"). A pasta dos apps é
   `$LIFEOS_APPS_PASTA` (sem ela, `~/lifeos-apps`); a do app é `<pasta dos apps>/<slug>/`. Sem nada no pedido, liste
   as pastas que têm `plan/indice.md` e pergunte com opções (AskUserQuestion) qual app construir.
2. Sem `plan/indice.md`, o app ainda não tem plano: diga em uma frase que o primeiro passo é a entrevista
   (`/spec-plan <nome>`, o botão "Continuar a entrevista" em Apps) e pare, sem construir nada.
3. Leia o "Onde estamos". A onda ativa é a de "Onda ativa". Se ela é "nenhuma" (ou todas as fases estão concluídas),
   diga que o plano acabou e que o app está completo, e entregue isso (último passo).
4. Abra o arquivo da fase e leia **só a seção da onda ativa** ("## Onda N.M: …"). Confira que todas as ondas de
   "Depende de" estão concluídas. Se alguma não está, não construa: diga qual falta e pare (entregue como problema).
5. Crie a lista de tarefas da sessão (TodoWrite) com as tarefas da onda, na ordem do plano, mais "Subir e conferir" e
   "Atualizar o plano".

## Passos

1. **Leia o plano** (seção "Ao iniciar"): a onda ativa, as dependências, o escopo, as tarefas, o aceite técnico e o
   teste da pessoa. Leia o "Ler antes" da onda. Fique dentro do escopo: o que está em "Não tocar" não muda.
2. **Parta do modelo.** Se o app ainda não tem código (só `lifeos-app.json`, `README.md`, `spec/` e `plan/`; é a
   primeira onda), comece a partir de `modelos/app-react/` (ou `modelos/app-python/` para processamento, quando
   `spec/arquitetura.md` diz servidor em Python); se não existir, use `modelos/app-exemplo/`. A pasta de modelos é
   `$LIFEOS_MODELOS` (`echo $LIFEOS_MODELOS` no terminal). Leia o `GUIA.md` do modelo, se houver, e copie para a pasta
   do app tudo menos o `lifeos-app.json` e o `README.md` (`cp -rn`), sem apagar `spec/` nem `plan/`. Depois:
   - preencha o `lifeos-app.json` do app (ele já existe e vale: mantenha `slug`, `nome` e `descricao`) com `tela`,
     `servidor`, `dados`, `servicos`, `segredos` e o resto, do modelo e de `spec/arquitetura.md`;
   - troque no código e no `infra/` o slug do modelo pelo do app (o `LIFEOS_BASE` padrão, `/apps/<slug>/`);
   - acrescente ao `README.md` como o app roda (uma linha por pasta).
   Nunca monte o projeto do zero. Nas ondas seguintes, continue do código que já existe.
3. **Construa a onda**: as tarefas, na ordem, cada uma no módulo que o plano diz. Normalmente dados (uma migração
   nova em `servidor/migracoes/NNN-nome.sql`, que o LifeOS aplica antes de subir; nunca apague nem recrie o banco, nunca
   mude uma migração que já rodou), servidor (a regra de negócio e a operação da API, com a verificação de permissão),
   tela (com `@lifeos/ui` e a arrumação, os componentes, os textos e o estilo de `spec/visual.md`, incluindo a tela
   vazia, o carregando e o erro). Caminhos sempre relativos a `LIFEOS_BASE` (o app mora em `/apps/<slug>/` no
   portão); `127.0.0.1`, nunca `localhost`; segredos só pelo contrato (`segredos`), nunca no código. Rode os testes do
   app no terminal, se houver.
4. **Suba pelo LifeOS, seguindo o `/subir-app`.** Leia `.claude/skills/subir-app/SKILL.md` e faça os passos dele
   (avaliar, ajustar o contrato, gerar o `infra/`, subir, conferir, corrigir até 3 rodadas), sem a entrega dele: quem
   entrega é esta skill, no fim. Com `infra/`, o app sai de "em planejamento" e aparece em Apps como app no container.
   A subida é por `mcp__lifeos__app_subir` com o `slug` (`reconstruir: true` se o `Dockerfile` ou as dependências
   mudaram): ela gera o `infra/` que falta, espera o app ficar no ar e devolve a avaliação, o estado, o erro do build
   (se houver) e as últimas linhas do log; com `mcp__lifeos__app_logs` (por `servico`), leia mais linhas. Se o app não
   ficou "ligado", corrija pelo log e suba de novo.
5. **Confira pelo print**: `mcp__lifeos__app_ver` com `tela: plugin` e o `caminho` da tela da onda (`/` é a
   inicial). Confira: carrega sem erro no console; a arrumação, a ação principal, as cores e as fontes batem com
   `spec/visual.md`; a operação da onda responde; os dados das ondas anteriores continuam lá
   (`mcp__lifeos__app_consultar`). Corrija e confira de novo, até 3 rodadas. Sem navegador na máquina, diga isso e
   confira pela resposta HTTP (`curl` no endereço que `app_subir` devolveu) e pelos logs.
6. **Confira o aceite técnico** da onda, item por item. O que não fechou depois das 3 rodadas não vira "concluída":
   diga o que faltou.
7. **Atualize o plano.** No arquivo da fase: `Status: concluída` na onda e, logo abaixo do "Teste da pessoa", um
   `Feito (DD/MM/AAAA):` com o que foi feito em poucas linhas e os itens assumidos. No `plan/indice.md`, como manda a
   seção "Como atualizar este arquivo" dele: "Onda ativa" passa para a próxima onda na ordem ("nenhuma" no fim),
   "Última onda concluída" para esta, "Atualizado em" para hoje; a fase vira "em andamento" ou, com todas as ondas
   concluídas, "concluída" (e a próxima, "em andamento", com "Fase ativa" atualizada).
8. **Commit no git do app**: `git -C <pasta do app> add -A` e
   `git -C <pasta do app> -c user.name=LifeOS -c user.email=lifeos@127.0.0.1 commit -m "Onda N.M: <nome da onda>"`.
   Nunca `git push`, nunca `--force`.
9. **Pare.** Não comece a próxima onda. No chat, em poucas linhas: o que ficou pronto e o "Teste da pessoa" da onda,
   com os passos numerados como no plano (onde entrar em Apps, o que fazer, o que deve acontecer, o caso de erro).
10. Termine chamando `mcp__lifeos__entregar` uma vez. Com a onda pronta, `tipo: criado`: `titulo` liderando pelo
    resultado ("Onda 1.1 do Plantas pronta: a lista de plantas no ar"), `resumo` com a entrega da onda em uma linha, `md`
    com **O que ficou pronto**, **Teste da pessoa** (os passos), **Próxima onda** (o número e o nome, ou "o plano
    acabou") e **Onde está o código** (a pasta do app), e `onde` `[["Abrir o app", "apps/<slug>"]]`. Se não deu (o app
    não subiu, uma dependência não está concluída, o aceite não fechou), `tipo: problema`: o que não saiu, por quê e o
    que fazer, sem marcar a onda como concluída. Com o plano já acabado, `tipo: resposta`.

## Regras gerais

- Uma onda por execução. Se a pessoa pedir mais no meio, anote para a próxima onda e siga só a ativa.
- Os dados da pessoa (o banco e os arquivos do app) nunca se apagam: toda mudança de banco é migração nova, que
  preserva o que existe.
- Não mexa em `spec/` nem no desenho do plano (as ondas seguintes); só no status, no "Onde estamos" e no "Feito". Se a
  onda não cabe ou está errada, diga na entrega e sugira ajustar o plano com o Claude.
- Não instale nada na máquina da pessoa: o app roda no container que o LifeOS sobe.
- Num pedido da pessoa, o terminal e a escrita na pasta do app rodam sem perguntar; numa rotina, numa tarefa ou depois
  de ler um conector, param em Aprovações: diga isso em uma linha e siga.
