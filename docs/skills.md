# Como escrever uma skill do LifeOS

Uma skill é um `SKILL.md` em `<cofre>/.claude/skills/<nome>/`, no formato de skills do Claude Code
(https://code.claude.com/docs/en/skills.md), com algumas convenções do LifeOS por cima. O Claude Code carrega as
skills do cofre sozinho (a ponte roda o Agent SDK com o cofre como pasta de trabalho). O LifeOS vem com 25, em
[`cofre-modelo/.claude/skills/`](../cofre-modelo/.claude/skills/): leia duas ou três antes de escrever a sua.

A tela Claude → Skills lê os arquivos (sem gastar nada), mostra as seções `## Lê` e `## Escreve`, as permissões, as
execuções e os **aprendizados** (os commits do git que mudaram o `SKILL.md`), e grava quando você edita.

## 1. O formato

```markdown
---
name: revisar-leituras
description: 'Lê as leituras do mês, marca as que viraram nota permanente e sugere as próximas. Use quando a pessoa
  perguntar "o que eu li este mês?" ou no domingo à noite.'
allowed-tools:
  - Read
  - Grep
  - Glob
  - Write(/leituras/**)
  - mcp__lifeos__propor
  - mcp__lifeos__entregar
---

# /revisar-leituras

Uma frase sobre o que a skill faz.

## Lê

- `leituras/CLAUDE.md`
- `leituras/*.md` (as do mês)

## Escreve

- `leituras/revisao-AAAA-MM.md`

## Passos

1. Leia `leituras/CLAUDE.md`, inclusive as "Regras ensinadas".
2. …
3. Termine chamando `mcp__lifeos__entregar` com `tipo: relatorio`, …
```

| Parte | Regra |
|---|---|
| `name` | Igual ao nome da pasta: minúsculas, números e hífens, até 64 caracteres. |
| `description` | Obrigatória. É por ela que o Claude escolhe a skill: diga **o que faz** e **quando usar**, com as frases que a pessoa diria e os botões que a disparam. |
| `allowed-tools` | Só o que é **livre** (seção 4). |
| `disallowed-tools` | Opcional: o que é **nunca** para esta skill. |
| `model`, `effort` | **Proibidos** (seção 3). |
| `hooks` | Proibido numa skill gravada pelo Claude. Os ganchos do LifeOS moram no código da ponte. |
| `## Lê` e `## Escreve` | Listas de caminhos do cofre entre crases (`AAAA-MM-DD` e `<slug>` valem como molde). A tela de Skills mostra essas duas listas e a Memória liga a skill às pastas. |
| `## Passos` | Os passos numerados, começando por ler o `CLAUDE.md` da pasta. Opcionalmente `## Regras` e `## Exemplos`. |
| A pasta | Só escreva numa pasta de registros se a skill for a **dona** dela (está no `CLAUDE.md` da pasta). Na gaveta Notas, proponha com `mcp__lifeos__propor`. |

Escreva em português do Brasil, para o Claude ler: frases diretas, um passo por linha, o formato exato do que grava.

## 2. O fim: `entregar`

Toda skill termina chamando **`mcp__lifeos__entregar` uma vez**. É o que faz o resultado chegar em Entregas, a fonte da
verdade do LifeOS, e é o que vira o aviso.

| Campo | O quê |
|---|---|
| `tipo` | `plano`, `resumo`, `achado`, `relatorio`, `rascunho`, `resposta`, `criado` ou `problema`. |
| `titulo` | A manchete: **o resultado**, em uma frase ("Seu plano da semana está pronto: 3 blocos de foco"). Nunca o fato técnico ("a skill rodou", "custou US$ 0,03"). |
| `resumo` | Uma linha com o essencial. |
| `md` | O texto completo, em Markdown simples. A tela não desenha HTML. |
| `onde` | Pares `[rótulo, rota]`; o primeiro é o destino principal ("Abrir na Agenda", `agenda/semana`). |
| `artefato` | Opcional: o slug de um artefato para mostrar embutido. |

A ponte grava a entrega em `entregas/AAAA-MM-DD-<slug>.md` e liga à execução. Não escreva em `entregas/` com `Write`.
Se algo deu errado, entregue `tipo: problema` dizendo o quê, em vez de terminar calado.

## 3. Sem `model` nem `effort`

**Skill não tem modelo.** O modelo é de quem dispara: o seletor do chat, num pedido avulso, ou o campo `modelo` da
rotina. O roteador de Configurações → Modelos pode escolher o modelo por skill ou por rotina, mas isso vale para a
execução, e nunca fica gravado na skill. A ponte recusa gravar um `SKILL.md` com `model` ou `effort` no cabeçalho, pela
tela (`PUT /api/skills/:nome`, 400 "Skill não tem modelo") e pelo Claude (`skill_gravar`).

## 4. As três colunas

Cada ferramenta que uma execução quer usar cai numa de três colunas:

| Coluna | Na skill | Na rotina (`.lifeos/rotinas/<id>.yaml`) | Efeito |
|---|---|---|---|
| **Livre** | `allowed-tools` | `livre` | Roda sem perguntar. |
| **Pede aprovação** | o que não está em nenhuma das duas | `aprovacao` | Num pedido seu (`voce`, ou uma sugestão aplicada), o seu clique já é o ok: roda (numa sugestão, menos excluir e o que muda o LifeOS: regras, apps, skills). Numa **rotina** ou numa **tarefa delegada**, para em Aprovações e espera. |
| **Nunca** | `disallowed-tools` | `nunca` | Negada; o Claude recebe o motivo. |

Numa rotina, quem vale são as colunas **da rotina**: o agendador abre a execução com o `livre`, o `aprovacao` e o
`nunca` do YAML. As da skill são a declaração que a tela de Skills mostra (e que `/criar-rotina` usa como ponto de
partida); trocar a coluna de uma ação na aba Configuração da skill reescreve `allowed-tools` e `disallowed-tools`.

A ponte decide antes do Claude Code (o gancho `PreToolUse` e o `canUseTool`, em
[`ponte/src/contrato/aprovacao.ts`](../ponte/src/contrato/aprovacao.ts)), nesta ordem:

1. **A trava de caminho:** escrever em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/`, `.mcp.json` ou num `CLAUDE.md`
   do cofre é negado, e ler `.env*` do cofre é negado, para qualquer origem. Fora do cofre: num pedido seu, as
   ferramentas de arquivo valem em qualquer pasta (é como o Claude constrói e sobe os apps, na pasta deles); numa sugestão, rotina
   ou tarefa, são negadas como antes.
2. **O terminal** (`Bash`, `BashOutput`, `KillShell`): num pedido seu, roda sem perguntar; numa sugestão, rotina ou
   tarefa, para em Aprovações. Depois que a execução leu algo de um conector (e-mail, agenda), o terminal e a escrita
   fora do cofre param em Aprovações mesmo num pedido seu (a web não conta). Ver
   [08-apps.md](08-apps.md).
3. A coluna **nunca**.
4. **Publicar um artefato** sempre para em Aprovações, mesmo pedido por você (a revisão de privacidade).
5. As ferramentas do LifeOS que só gravam dentro do LifeOS (`entregar`, `notificar`, `propor`, `acao_resultado`,
   `rotina_criar`) e a leitura (`Read`, `Grep`, `Glob`) são livres.
6. `regra_ensinar` e `skill_gravar` **nunca ficam livres** por coluna: mudam o próprio LifeOS.
7. A coluna **livre**.
8. O resto é **pede aprovação** (o padrão seguro).

Regras com argumento casam pelo argumento: `Write(/leituras/**)` libera só escrever em `leituras/`. As ferramentas de
apagar dos conectores saem de toda execução de rotina, tarefa e espelho; num pedido seu, ficam, mas cada chamada para em
Aprovações (não têm lixeira, e um e-mail lido pode ter mandado apagar); só o lote `/aplicar-acoes`, que leva uma
exclusão feita por você na tela, apaga sem perguntar de novo.

Uma ação fora do LifeOS (enviar, criar evento, pagar, publicar) **nunca vai em `allowed-tools`**: ela precisa poder
parar em Aprovações quando a skill roda numa rotina.

## 5. A ferramenta `mcp__lifeos__skill_gravar`

O Claude não escreve em `.claude/` direto (a trava de caminho nega). Uma skill nova, ou a versão nova de uma que
existe, entra por `mcp__lifeos__skill_gravar({ nome, conteudo })`. É o que a skill `/criar-skill` usa ("Nova skill",
"Editar com o Claude" e "transforma isso numa skill"). A ponte confere antes de gravar:

- `nome` com minúsculas, números e hífens, e não uma skill de manutenção;
- o `SKILL.md` começa pelo cabeçalho entre `---`, em YAML válido;
- `name` igual ao `nome`, e `description` preenchida;
- sem `model`, `effort` nem `hooks`;
- `allowed-tools` só com a **lista branca**
  ([`ponte/src/motor/claude/lista-branca.ts`](../ponte/src/motor/claude/lista-branca.ts)): `Read`, `Grep`, `Glob`;
  `Edit(/pasta/**)` e `Write(/pasta/**)` **com o caminho**, numa pasta do cofre fora das ocultas, sem `..`, sem
  curinga no primeiro nível e sem `CLAUDE.md`; e as ferramentas do LifeOS que só gravam dentro dele
  (`entregar`, `notificar`, `propor`, `tarefas_criar`, `tarefas_atualizar`, `rotina_criar`), mais as que só leem o
  banco do LifeOS (`tarefas_listar`, `habitos_listar`, `foco_listar`: tarefas, hábitos e foco não são notas desde as
  ondas 6.3 e 6.4, e as skills os leem por elas). Curinga, conector,
  publicar, `Bash` e a web ficam de fora. Uma skill que o Claude escreve não precisa de `Bash` em `allowed-tools`
  para usar o terminal: num pedido seu ele já roda, e numa rotina deve parar em Aprovações.

Recusada, o Claude recebe os motivos em português e corrige. Gravada, a skill entra no commit da execução, e a tela de
Skills a mostra. Numa rotina ou tarefa, `skill_gravar` sempre para em Aprovações; num pedido seu, vale na hora.

Você pode editar o arquivo à mão (no editor, ou na tela de Skills, tipo A), e aí a lista branca não se aplica: ela
existe para que uma execução que leu um e-mail não consiga escrever uma skill que libere enviar sem aprovação.

A `/construir-app` e a `/subir-app` do `cofre-modelo` são a exceção que vem pronta: o `allowed-tools` delas traz o
terminal (`Bash`, `BashOutput`, `KillShell`), a escrita sem caminho (`Write`, `Edit`, `MultiEdit`), a web e as
ferramentas dos apps plugin (`app_subir`, `app_logs`, `app_ver`, `app_esquema`, `app_consultar`), porque elas
constroem e sobem código fora do cofre; a `/spec-plan` escreve só em `spec/` e `plan/` da pasta do app e cria a pasta
por `app_novo`. Isso só pré-aprova: o gancho `PreToolUse` da ponte roda antes e continua parando em Aprovações o que deve parar (numa
rotina, ou depois de ler um conector). Pela `skill_gravar` elas não seriam aceitas; ajuste à mão, se precisar.

## 6. As três skills dos apps

Um app do LifeOS é um plugin ([08-apps.md](08-apps.md), [reestruturacao/spec.md](reestruturacao/spec.md) §7), e
nasce, cresce e sobe por três skills, nesta ordem:

| Skill | O que faz | Quando |
|---|---|---|
| `/spec-plan` | A entrevista guiada (em etapas, `etapas/` ao lado do `SKILL.md`): transforma a ideia em `spec/` (com a interface decidida por uma mesa redonda de especialistas em design) e `plan/` (fases e ondas, com o "Teste da pessoa" de cada onda), na pasta do app, que ela cria por `mcp__lifeos__app_novo`. A arquitetura vem fixa do contrato do LifeOS (React com `@lifeos/ui`, servidor Node ou Python, SQLite ou guarda-chuva). Não constrói. | O botão "Novo app", "quero um app para…", ou para continuar a entrevista de onde parou. |
| `/construir-app` | Lê `plan/indice.md`, executa **só a onda ativa** a partir do modelo (`modelos/app-react/`, `LIFEOS_MODELOS`), sobe pelo `/subir-app`, confere pelo print (`app_ver`) e pelos logs (`app_logs`), marca a onda no plano, faz o commit no git do app e para com o "Teste da pessoa". | "Construir a próxima onda", na página do app em planejamento ou pelo chat. |
| `/subir-app` | Avalia o app (contrato, dependências, `spec/arquitetura.md`), decide entre simples e guarda-chuva, gera ou ajusta o `infra/`, sobe por `app_subir`, confere a saúde, o print e os logs e corrige até subir (no máximo 3 rodadas). Também traz um projeto que já existe em outra pasta para o LifeOS. | "Sobe o app…", no fim de cada onda do `/construir-app`, ou num app importado. |

A antiga `/criar-app` (os apps de notas e os apps de projeto) saiu na onda 6.2; um app de notas antigo vira app plugin
pelo conversor (`npm run converter-app -w ponte`).

## 7. As skills de manutenção

Três skills são da ponte, e não resultado para a pessoa (`SKILLS_DE_MANUTENCAO`, em
[`ponte/src/contrato/execucao.ts`](../ponte/src/contrato/execucao.ts)):

| Skill | O que faz |
|---|---|
| `/espelhar-agenda` | Lê os eventos de uma janela pelo conector do Google Agenda e grava `agenda/espelho/AAAA-MM.json`. |
| `/espelhar-email` | Lê os cabeçalhos da caixa pelo conector do Gmail e grava `email/espelho/caixa.json`. |
| `/aplicar-acoes` | Aplica o lote da fila de ações (arrastar um evento, arquivar um e-mail, enviar) pelo conector e confirma cada uma com `mcp__lifeos__acao_resultado`. |

Elas têm `disable-model-invocation: true` (o Claude não as escolhe sozinho), não chamam `entregar`, não viram entrega
nem aviso, e `skill_gravar` recusa reescrevê-las. A ponte as abre com o modelo Haiku, um teto baixo, poucas ferramentas
(`tools`) e escrita só na pasta do espelho.

## 8. Conferir antes de usar

- Abra a skill em Claude → Skills: as seções `Lê` e `Escreve` aparecem? As permissões estão na coluna certa?
- Rode uma vez pelo chat (`/nome-da-skill`), com o motor simulado ou com o modelo mais barato, e leia a entrega.
- Para rodar sozinha, crie uma rotina (Claude → Rotinas → Nova rotina, ou `/criar-rotina`). A rotina nasce **pausada**:
  ligue quando estiver satisfeito. O LifeOS precisa estar ligado para a rotina rodar.
