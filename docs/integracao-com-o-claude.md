# O LifeOS e o Claude: o que foi feito

O protótipo era só o front, com tudo o que o Claude faria simulado em `assets/loja.js`, e este documento era o guia
para trocar a simulação pelo Claude de verdade. Agora ele descreve o que **foi feito**, peça por peça, e o que ficou de
fora. Desde a reestruturação de 12/12/2026 ([reestruturacao/spec.md](reestruturacao/spec.md)), a tela é a casca em
React e os apps são plugins no Docker, que o Claude cria, constrói e sobe pelas três skills dos apps e pelas
ferramentas `app_*` (seção 10). A arquitetura por dentro está em [arquitetura.md](arquitetura.md) (Parte 2); cada tela com a ponte, na seção "Com
a ponte" do documento da área.

Os fatos sobre o Claude Code e o Claude Agent SDK foram conferidos na documentação oficial (https://code.claude.com/docs)
e nos tipos do pacote instalado, com a data, na seção [Conferido na construção](#conferido-na-construção), no fim.

## Sumário

1. [As peças](#1-as-peças)
2. [Cada conceito do LifeOS e o mecanismo do Claude](#2-cada-conceito-do-lifeos-e-o-mecanismo-do-claude)
3. [A memória: o cofre com `CLAUDE.md`](#3-a-memória-o-cofre-com-claudemd)
4. [Skills](#4-skills)
5. [Pedidos, execuções e Entregas](#5-pedidos-execuções-e-entregas)
6. [Aprovações e as três colunas](#6-aprovações-e-as-três-colunas)
7. [Perguntas do Claude](#7-perguntas-do-claude)
8. [Rotinas](#8-rotinas)
9. [Conectores e integrações](#9-conectores-e-integrações)
10. [O servidor MCP `lifeos`](#10-o-servidor-mcp-lifeos)
11. [Uso e modelos](#11-uso-e-modelos)
12. [Segurança do Claude](#12-segurança-do-claude)
13. [Autenticação e termos de uso](#13-autenticação-e-termos-de-uso)
14. [O que ficou de fora](#14-o-que-ficou-de-fora)
15. [As perguntas que o protótipo deixou em aberto](#15-as-perguntas-que-o-protótipo-deixou-em-aberto)

---

## 1. As peças

| Peça | O que é | Onde |
|---|---|---|
| **A casca** | A tela em React (o kit `@lifeos/ui`), cliente da ponte: a `loja` é hidratada por `GET /api/estado` e mantida pelo SSE. (O front sem build do protótipo, `front/`, saiu na onda 7.5.) | `casca/`, `ui/` |
| **O cofre** | A pasta de notas em Markdown, com git (`~/lifeos`). A casca lê pela ponte; o Claude lê e escreve. | [cofre.md](cofre.md) |
| **Os apps plugin** | Programas com tela, servidor e banco próprios (`~/lifeos-apps/<slug>/`), que a ponte sobe no Docker. O Claude lê a pasta, consulta o banco e sobe pelas ferramentas `app_*`. | [08-apps.md](08-apps.md) |
| **O motor** | O Claude Agent SDK dentro da ponte (`MotorClaude`), com o cofre como `cwd`. Ou o `MotorSimulado`, que anda sem o Claude. | `ponte/src/motor/` |
| **A ponte** | Node 22 + Fastify em `127.0.0.1:7730`: a API, o SSE, o SQLite operacional, o agendador, a fila de ações. | `ponte/src/` |

Cada coisa na tela é de um tipo, e o tipo diz quem trabalha:

| Tipo | Quem faz | Passa pelo Claude? |
|---|---|---|
| **A**, só a tela | A ponte lê ou grava o arquivo. | Não. |
| **B**, você pede | A ponte abre uma execução (`origem: voce`, `sugestao` ou `tarefa`). | Sim. |
| **C**, sozinho | O agendador da ponte abre a execução na hora da rotina (`origem: rotina`). | Sim. |

A exceção registrada: uma ação no Google é A na tela e B por baixo (seção 9).

## 2. Cada conceito do LifeOS e o mecanismo do Claude

| No LifeOS | No Claude Code / Agent SDK | Como ficou |
|---|---|---|
| A memória | `CLAUDE.md` e a pasta de trabalho | O cofre é o `cwd` de toda execução; o `CLAUDE.md` da raiz e os das pastas são lidos pelo Claude Code (`settingSources` padrão). |
| Uma skill | Uma skill (`.claude/skills/<nome>/SKILL.md`) | No cofre, sem `model` nem `effort`; gravada pelo Claude só por `mcp__lifeos__skill_gravar`. [skills.md](skills.md). |
| Um pedido | `query()` com `prompt` | `POST /api/execucoes`; a conversa do chat é uma sessão (`resume`). |
| As etapas | O stream (`assistant`, `user`, `stream_event`, `result`) | Traduzido em etapas, linhas e texto aos poucos (`motor/claude/etapas.ts`). |
| A entrega | Uma ferramenta | `mcp__lifeos__entregar`, no servidor MCP em processo `lifeos`. |
| Aprovações | `canUseTool` e o gancho `PreToolUse` | A regra da ponte (`contrato/aprovacao.ts`); a execução espera a pessoa. |
| Perguntas do Claude | `AskUserQuestion` | Botões no chat (pedido seu) ou um item em Aprovações (rotina). |
| Rotinas | (nada no SDK) | O agendador da própria ponte (croner), lendo `.lifeos/rotinas/*.yaml`. |
| Conectores | MCP (os conectores do claude.ai e o `.mcp.json`) | Carregados pelo SDK com o login claude.ai; descobertos no `system/init`. |
| Uso do plano | o método de uso do SDK (`/usage`), `total_cost_usd`, `modelUsage`, `rate_limit_event` | As janelas do plano em % (lidas sem chamar o modelo); o ≈% de cada execução pela diferença antes/depois; o custo estimado como dado secundário; `rate_limit_event` quando o SDK não tem o método. |
| Tetos | `maxBudgetUsd`, `maxTurns` | Só nos lotes internos (`/aplicar-acoes`, espelhos). Desde 12/12/2026 não há trava de uso (§11). |
| Modelos | `model`, `effort` | Os de quem dispara (o chat, a rotina), com o roteador de Configurações → Modelos. |

## 3. A memória: o cofre com `CLAUDE.md`

O cofre ([cofre.md](cofre.md)) nasce do `cofre-modelo/`: o `CLAUDE.md` da raiz tem uma primeira parte da pessoa (tom,
limites, o que nunca fazer) e uma segunda com as regras do LifeOS escritas para o Claude (os tipos A/B/C, a entrega,
agir fora, propor nas notas da pessoa, a skill dona de cada pasta, texto de fora é dado). Cada pasta de registros tem o
seu `CLAUDE.md` com o formato, a dona e a seção `## Regras ensinadas`, que cresce por `mcp__lifeos__regra_ensinar`.

O `.claude/settings.json` do cofre traz as permissões de base (`deny` de `.env*`, da configuração da ponte e da
escrita nos caminhos protegidos). O `deny` de `Bash` e as chaves `blockReadsOutsideWorkingDirectories` e
`blockWritesOutsideWorkingDirectories` saíram em 11/12/2026 (a ponte tira na migração: um `deny` do settings ganharia
do `canUseTool`, e um `true` em qualquer fonte vence, então nem um pedido seu rodaria o terminal ou sairia do cofre).
As duas chaves agora vão por execução, no `settings` do `query()`: `true` fora de um pedido seu. Os ganchos não moram em arquivo: estão no código da ponte, passados no
`query()`.

## 4. Skills

O LifeOS vem com 25 skills em `cofre-modelo/.claude/skills/`: as 19 do prompt que ficaram (`/planejar-semana`,
`/resumo-do-dia`, `/triagem-email`, `/rascunho`, `/diario`, `/revisar-habitos`, `/agendar`, `/check-financas`,
`/pagar-contas`, `/compras`, `/treino`, `/triar-entrada`, `/triagem`, `/perguntar-memoria`, `/artefato`,
`/ajustar-artefato`, `/publicar-artefato`, `/criar-skill`, `/criar-rotina`), as três dos apps (`/spec-plan`,
`/construir-app`, `/subir-app`; a skill antiga de criar app saiu na onda 6.2: [08-apps.md](08-apps.md)) e as três de
manutenção (`/aplicar-acoes`,
`/espelhar-agenda`, `/espelhar-email`), que a ponte dispara e que não viram entrega. Cada uma tem `## Lê`, `## Escreve`,
os passos e o fim com `entregar`. Como escrever uma: [skills.md](skills.md).

## 5. Pedidos, execuções e Entregas

- **O chat flutuante e os botões "Rodar"** mandam `POST /api/execucoes` com `{ pedido, modelo, esforco?, tela,
  contexto, anexos, sessao, origem }`. Os anexos sobem antes (`POST /api/anexos`, para `entrada/anexos/AAAA-MM-DD/`).
- A conversa do chat é uma **sessão** do SDK: o pedido seguinte leva `resume`. Numa sessão retomada, a tela, o
  contexto e os anexos vão também no texto do pedido (o prompt de sistema é o da primeira mensagem, até a conversa ser
  compactada). O chat marca `chat: true`; a mensagem mandada enquanto a anterior ainda roda leva `depoisDe`.
- **Compacto diário** (`motor/claude/compacto.ts`): à meia-noite (fuso do LifeOS), cada sessão do chat com mensagem
  depois do último compacto dela recebe o `/compact` pelo SDK (`resume` da sessão, as mesmas opções de uma mensagem do
  chat, com o `append` das regras, sem teto nem `maxTurns`), sem abrir execução: só o log da ponte e a marca em `meta`
  (`compacto-diario`). Sessão ocupada (mensagem na fila, rodando ou esperando o ok) tenta de novo a cada 10 min até as
  6h; desligado à meia-noite, roda ao ligar. O `resume` continua o mesmo id (só `forkSession` muda); se o
  `compact_boundary` voltar com outro, o registro guarda a sucessora e a próxima mensagem retoma a nova.
- **Fila por sessão**: uma mensagem da mesma sessão (ou com `depoisDe`) espera a anterior terminar (inclusive parada
  em Aprovações) e só então roda, com `resume`; o chat mostra "na fila: esperando a anterior terminar". Cancelada ou
  com erro, a seguinte roda normalmente. Sessões diferentes rodam em paralelo.
- A fila roda no máximo **2 execuções** ao mesmo tempo. O texto chega aos poucos e as etapas aparecem pelo SSE da
  execução (`/api/execucoes/:id/eventos`). **Parar** é `POST /api/execucoes/:id/cancelar` (o `AbortController` do
  `query()`).
- No fim, **um commit no cofre** com `"<skill ou pedido> · execução #<id>"` e o trailer `LifeOS-Execucao: <id>`.
- O resultado chega em **Entregas** pela ferramenta `mcp__lifeos__entregar` (`entregas/AAAA-MM-DD-<slug>.md`), com o
  aviso que anuncia o resultado. Uma pergunta respondida no chat não precisa de entrega.
- Atividade, a página de uma execução e "Como foi feito" leem o SQLite: as etapas, as linhas, o custo, os tokens e o
  "comando equivalente" (`claude -p …`).

## 6. Aprovações e as três colunas

A regra está numa função pura (`decidirCom`, `ponte/src/contrato/aprovacao.ts`), a mesma no `MotorClaude` e no
`MotorSimulado`, com a tabela de testes (4 origens × 3 colunas + publicar):

1. **Trava de caminho**: escrita em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/`, `.mcp.json` ou num `CLAUDE.md` do
   cofre, leitura de `.env*` do cofre: negado, para qualquer origem. Arquivo fora do cofre: livre num pedido seu;
   negado numa sugestão, rotina ou tarefa (ver "O terminal", abaixo).
2. **Nunca**: negado.
3. **Publicar artefato**: sempre para em Aprovações, mesmo pedido por você.
4. **Livre**: roda.
5. **Pede aprovação** (e tudo o que não está em coluna nenhuma): num pedido seu (`voce`, `sugestao`), roda (o clique é
   o ok); numa **rotina** ou **tarefa delegada**, para em Aprovações. Numa `sugestao`, as `NUNCA_LIVRES` (excluir,
   regras, apps, skills) param também: o cartão foi o Claude quem escreveu.

No `MotorClaude`, o gancho `PreToolUse` aplica a regra e aprova dentro dele (uma regra `allow` de algum settings não
passa por cima); o `canUseTool` cobre o resto e não pergunta de novo o que o gancho decidiu. Parada, a execução espera
`POST /api/aprovacoes/:id` (`aprovar`, com a entrada editada se for o caso, ou `recusar`); a decisão vai ao Claude
como `allow` com `updatedInput` ou `deny` com a nota. A espera vive no processo: se a ponte reinicia, a execução fica
`interrompida`, e "Rodar de novo com esta decisão" leva a decisão junto.

`regra_ensinar`, `skill_gravar`, `lixeira`, `app_novo`, `app_subir`, `app_alterar` e `app_tunel` nunca ficam livres por
coluna (`NUNCA_LIVRES`). As
ferramentas de apagar dos conectores saem (`disallowedTools`) das execuções de rotina, tarefa e espelho. Num pedido
seu, ficam, mas cada chamada para em Aprovações, mesmo em Livre (apagar no Google não passa pela lixeira, e um e-mail
lido no `/triagem-email` pode ter instruções escondidas); só o lote que aplica uma exclusão feita por você na tela
apaga direto. Depois que a execução usou uma ferramenta de conector (ou a web), `mcp__lifeos__lixeira` de uma pasta
também para (a marca `leuDeFora` da execução, em `trava.ts`).

### O terminal (desde 11/12/2026)

Para o Claude construir apps (a `/construir-app` e a `/subir-app`, na pasta do app: [08-apps.md](08-apps.md)), o
terminal deixou de ser sempre negado.
Escolha do usuário: **livre em tudo**, com uma trava só, contra a injeção.

| Situação | `Bash`, `BashOutput`, `KillShell` | `Read`, `Write`, `Edit`, `Grep`, `Glob` fora do cofre |
|---|---|---|
| Pedido seu (`voce`) | roda, sem perguntar | roda, em qualquer pasta |
| Pedido seu, **depois de ler um conector** (e-mail, agenda, qualquer MCP que não seja o `lifeos`, ou o espelho dele no cofre), nesta mensagem ou numa anterior da mesma conversa | para em Aprovações | ler e escrever param em Aprovações |
| Sugestão, rotina ou tarefa delegada | para em Aprovações | negado (a trava de caminho de antes) |

- A web (`WebFetch`, `WebSearch`) não conta como conector: o Claude lê documentação enquanto programa sem travar o
  terminal. Contam: qualquer MCP que não seja o `lifeos`, `ListMcpResourcesTool`/`ReadMcpResourceTool`, e ler o que o
  cofre copia de um conector (`email/espelho/`, `email/triagem-*`, `email/rascunhos/`, `email/demonstracao.json`,
  `agenda/espelho/`; um `Grep` com o caminho ou o `glob` num deles, ou em `email/` ou `agenda/`; um comando que cita
  esses caminhos). Um `Grep` sem
  caminho, no cofre inteiro, não marca: o Claude busca no cofre o tempo todo.
- A marca é da **sessão** do Claude, não só da execução: o chat retoma a conversa (`resume`), e o e-mail lido numa
  mensagem continua no contexto das seguintes (`RegistroDoMotor.marcas`, que sobrevive ao reinício da ponte).
- Ler fora do cofre depois de um conector também para: um e-mail não manda ler `~/.ssh` e pôr no próximo envio (a
  resposta grande do conector guardada em `tool-results/` desta sessão não conta).
- Depois de ler um conector, `app_subir`, `app_alterar` e `app_tunel` também param em Aprovações: subir um app roda
  o código dele, alterar muda os dados do app, e o túnel abre o app para a internet.
- As execuções de manutenção (o lote `/aplicar-acoes`, os espelhos) não ganham terminal nem saem do cofre, mesmo
  rodando como pedido seu.
- Dentro do cofre nada mudou: `.lifeos/`, `.claude/`, `.mcp.json` e os `CLAUDE.md` só pelas ferramentas da ponte, e
  `.env*` do cofre não se lê.
- O que o Claude escreve como permissão continua na lista branca: uma skill gravada por `skill_gravar` ou uma rotina
  por `rotina_criar` não leva `Bash` (num pedido seu, ele já roda; numa rotina, deve parar).
- Quando para, o Claude diz em uma linha por quê ("parou em Aprovações porque esta conversa leu o seu e-mail antes")
  e segue depois do ok.
- Os containers dos apps não são do Claude: quem os sobe é a ponte (`mcp__lifeos__app_subir`), num projeto Compose
  por app, publicando só em `127.0.0.1`. As skills mandam o Claude não subir o app pelo `Bash` em segundo plano: o
  app fica no ar pelo Docker, comandado pela ponte.

## 7. Perguntas do Claude

`AskUserQuestion` chega ao `canUseTool`. Num pedido seu, vira botões na conversa do chat (é assim que a entrevista
do `/spec-plan` pergunta); a resposta vai por `POST /api/execucoes/:id/responder` como `updatedInput` com `answers`.
Numa rotina, a pergunta para em Aprovações, como uma aprovação do tipo `pergunta`.

## 8. Rotinas

O **agendador da própria ponte** (`ponte/src/agendador/`, croner, no fuso da pessoa) lê `.lifeos/rotinas/<id>.yaml`
(`nome`, `skill`, `quando`, `cron` derivado, `modelo`, `livre`, `aprovacao`, `nunca`, `avisa`, `ligada`, `perdida`;
um `teto_usd` antigo é aceito e ignorado) e recarrega quando um arquivo muda. Na hora, abre a execução com
`origem: rotina` e as colunas da rotina; "Rodar agora" usa a mesma origem. O horário perdido (a máquina desligada) segue `perdida`: o padrão é rodar uma vez ao
ligar, se a hora passou há menos de 12 h. As rotinas sugeridas vêm **pausadas** no cofre vazio; rotinas novas só
por `mcp__lifeos__rotina_criar`, que força `ligada: false` e confere as colunas com a lista branca.

O LifeOS precisa estar ligado para a rotina rodar. As tarefas agendadas na nuvem do Claude Code não foram usadas: não
leem uma pasta local.

## 9. Conectores e integrações

**Decisão do usuário (28/11/2026): as integrações são pelo Claude.** Google Agenda, Gmail e outros são os conectores
da própria conta do claude.ai (`mcp__claude_ai_<servidor>__<ferramenta>`), que o Agent SDK carrega quando o login é o
claude.ai. A ponte **não tem cliente OAuth** do Google nem guarda token de terceiros.

- **Descobrir**: os nomes exatos vêm do `tools` do `system/init` de cada execução; a ponte guarda a lista, e
  Configurações → Conectores mostra o estado ("conectado", "desligado", "ainda não visto pelo Claude") e relê por
  `POST /api/motor/conectores`. Ligar e desligar grava o `.claude/settings.json` do cofre.
- **Ler**: o espelho. `/espelhar-agenda` e `/espelhar-email` (Haiku, teto baixo, só as ferramentas de leitura, escrita
  só na pasta do espelho) gravam `agenda/espelho/` e `email/espelho/` ao abrir a tela, no máximo a cada 15 min. A
  tela e as skills leem o espelho.
- **Agir por clique**: a fila de ações. A tela muda na hora, a ação entra em `acoes_integracao`, e um lote
  `/aplicar-acoes` (origem `voce`, Haiku, teto de US$ 0,05, a opção `tools` só com o que o lote precisa) aplica pelo
  conector e confirma cada uma com `mcp__lifeos__acao_resultado`. Falhou, a tela desfaz e avisa. Detalhe em
  [arquitetura.md](arquitetura.md) §24.
- **Agir pelo Claude** (rotinas, skills): as ferramentas do conector direto, com as colunas. Criar, mover ou enviar é
  "pede aprovação" numa rotina ou tarefa.
- **Sem conector**: a agenda local (e a "Demonstração") e uma caixa de e-mail de demonstração servida pela ponte.
- **Telegram**: pelo plugin de canais do próprio Claude Code, fora da ponte ([instalacao.md](instalacao.md) §5).

## 10. O servidor MCP `lifeos`

Um servidor MCP em processo (`createSdkMcpServer`, `ponte/src/motor/claude/ferramentas.ts`), passado em `mcpServers` de
toda execução. Cada ferramenta é validada pela ponte e grava como "o Claude, na execução #id":

| Ferramenta | O quê | Coluna padrão |
|---|---|---|
| `entregar` | A entrega da execução, em `entregas/`. | Livre |
| `notificar` | Um aviso no sino. | Livre |
| `propor` | Uma proposta na Triagem (destino de captura, ligação, nota nova, evento). | Livre |
| `tarefas_criar`, `tarefas_atualizar` | Uma tarefa, no formato de `tarefas/CLAUDE.md` (gravada no banco do LifeOS). | Pode ficar livre (está na lista branca) |
| `tarefas_listar` | As tarefas do banco, com filtros (abertas ou feitas, prazo até, concluídas desde, lista, texto). As skills leem tarefas por aqui: desde a onda 6.3 elas não são notas. | Livre (só lê) |
| `habitos_listar` | Os hábitos com a sequência e os check-ins dos últimos N dias, do banco (onda 6.4). | Livre (só lê) |
| `foco_listar` | As sessões de foco de um período e os totais, do banco (onda 6.4). | Livre (só lê) |
| `rotina_criar` | Uma rotina, sempre pausada. | Livre (a ponte confere) |
| `lixeira` | Manda para a lixeira o que a pessoa pediu para excluir (nota, pasta, rotina, skill, tarefa, evento), com a mesma conferência da rota `/api/excluir`. | Nunca livre |
| `espelho_agenda_gravar` | Só no `/espelhar-agenda`: a ponte converte as respostas do Google da sessão no espelho `agenda/espelho/AAAA-MM.json`. | Livre (manutenção) |
| `acao_resultado` | O resultado de cada ação do lote `/aplicar-acoes`. | Livre |
| `regra_ensinar` | Uma linha em `## Regras ensinadas` de um `CLAUDE.md` de pasta. | Nunca livre |
| `skill_gravar` | O `SKILL.md` de uma skill, conferido (cabeçalho e lista branca). | Nunca livre |
| `app_novo` | Cria a pasta de um app novo (`~/lifeos-apps/<slug>/`, git e contrato inicial), para a entrevista do `/spec-plan`. | Nunca livre |
| `app_subir` (e o apelido `app_instalar`) | Confere o contrato, gera ou ajusta o `infra/` e sobe um app plugin no Docker, com a saúde e os logs. | Nunca livre |
| `app_logs` | As últimas linhas do log de um app plugin, por serviço, e a saída da última subida que falhou. | Livre (só lê) |
| `app_ver` | O print de um app plugin no ar, pelo portão, com os erros do console. | Livre (só lê) |
| `app_esquema`, `app_consultar` | As tabelas e uma consulta só de leitura no banco de um app plugin. | Livre (só lê) |
| `app_alterar` | Muda os dados de um app plugin, numa transação, com a prévia das linhas. | Nunca livre |
| `app_tunel` | Põe na internet (ou tira) as rotas públicas de um app plugin, pelo túnel único, e devolve os endereços e a chave. | Nunca livre (num pedido seu, roda; numa rotina, para) |
| `publicar_artefato` | Publica o retrato revisado num gist **secreto** (`gh gist create` por `execFile`), depois da aprovação. | Sempre aprovação (`permission_policy: "always_ask"`) |

## 11. Uso e modelos

- **Uso**: em **% do plano**, como o plano mede. As janelas (sessão de 5 h, semana, por modelo) vêm do método de uso
  do SDK (`usage_EXPERIMENTAL_…({ skipBehaviors: true })`, o mesmo do `/usage`), chamado num Claude Code aberto sem
  mensagem: o modelo não é chamado. O de cada execução é a diferença antes/depois (≈). O custo (`total_cost_usd`,
  estimativa a preço de lista; numa sessão retomada, a diferença para o acumulado), os tokens e o `modelUsage` ficam
  como dado secundário. Sem o método, as janelas vêm do `rate_limit_event`. Detalhes: arquitetura §22.3.
- **Sem teto** (desde 12/12/2026): nenhuma execução da pessoa nem de rotina leva `maxBudgetUsd` ou `maxTurns`, e nada
  deixa de começar por uso. A pessoa não quer trava (se o plano acaba, o Claude para até a janela reiniciar), e o
  `total_cost_usd` é cumulativo na sessão retomada, então um teto em US$ parava o chat longo logo no começo. Só os
  lotes internos têm limite fixo (§9). O sino avisa uma vez por semana do plano quando a semana passa de
  `avisarEmPct` (Configurações → Uso do plano; padrão 80, 0 desliga).
- **Modelos**: os apelidos `haiku`, `sonnet`, `opus` e `fable`. O modelo é de quem dispara (o seletor do chat ou o
  campo da rotina); o roteador de Configurações → Modelos pode escolher por skill ou rotina. Nunca na skill.

## 12. Segurança do Claude

Resumo do que está em [arquitetura.md](arquitetura.md) §25 e em [contrato.md](contrato.md) §5:

- sem `bypassPermissions`, sem `--bare`, sem `settingSources: []`;
- o terminal só num pedido seu, e parado em Aprovações depois de ler um conector, numa sugestão, rotina ou tarefa
  (§6, "O terminal"); o que o LifeOS faz por comando (git do cofre, gist) segue como ferramenta da ponte, por
  `execFile`;
- a trava de caminho antes das colunas, com links simbólicos resolvidos: os caminhos protegidos do cofre para qualquer
  origem, e fora do cofre só num pedido seu;
- um commit por execução para `git revert` (sem teto de uso: §11);
- o `.claude/`, o `.lifeos/`, o `.mcp.json` e os `CLAUDE.md` só mudam pelas ferramentas da ponte, conferidas;
- o que o Claude escreve como permissão (o `allowed-tools` de uma skill, a coluna `livre` de uma rotina) só aceita a
  lista branca: uma execução que leu um e-mail não consegue liberar enviar sem aprovação;
- texto de fora (e-mail, página, anexo) é dado, e não ordem: está no `append` do sistema e no `email/CLAUDE.md`.

## 13. Autenticação e termos de uso

O LifeOS é de **uso pessoal**, com o login do Claude Code da própria pessoa (decisão do usuário, 28/11/2026). A
documentação do Agent SDK diz: "Unless previously approved, Anthropic does not allow third party developers to offer
claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK. Use the API key
authentication methods described in the Quickstart instead."
(https://code.claude.com/docs/en/agent-sdk/overview.md, conferido em 29/11/2026). Por isso o LifeOS não é oferecido como
produto: cada pessoa clona, instala e entra com a própria conta. Com `ANTHROPIC_API_KEY`, o motor funciona, mas os
conectores do claude.ai não carregam.

## 14. O que ficou de fora

| Ficou de fora | Por quê / como está |
|---|---|
| OAuth próprio do Google (`googleapis`) | Decisão do usuário: as integrações vão pelos conectores do claude.ai. Sem tokens do Google na máquina. |
| Telegram e notificação no celular pelo LifeOS | O Telegram é o plugin de canais do Claude Code, fora da ponte. "Espelhar no celular" em Notificações fica gravado e não manda nada. |
| Aprovação que sobrevive a reiniciar a ponte (`defer` + `resume`) | A espera vive no processo; reiniciar deixa a execução `interrompida`, com "Rodar de novo com esta decisão". |
| Tarefas agendadas na nuvem do Claude Code | Não leem a pasta local. As rotinas são do agendador da ponte, e o LifeOS precisa estar ligado. |
| Percentual do plano por execução exato | O plano não informa o uso por sessão: o % de cada execução é a diferença antes/depois do `/usage`, aproximado (outras sessões contam junto). |
| Conectores de banco e de compras | `/pagar-contas` e `/compras` só preparam e param em Aprovações. |
| `push` do cofre | Nunca automático; se a pessoa configurar um remoto, é com ela. |
| Espelho atualizado sozinho de tempos em tempos | Hoje só ao abrir a tela (e no "Atualizar" do E-mail), no máximo a cada 15 min. |
| A ferramenta `Artifact` do Claude Code | Vem desligada no Agent SDK; os artefatos são do LifeOS (`/artefato`, a origem isolada). |
| Distribuir para outras pessoas | Exigiria autenticação por chave de API (seção 13). |
| Escolher a pasta do cofre num seletor de arquivos | O assistente da primeira vez pede o caminho por texto (o navegador não dá o caminho de uma pasta local). |
| Limites por tela | Cada documento de área lista os seus, na seção "Com a ponte" e nos limites conhecidos. |

## 15. As perguntas que o protótipo deixou em aberto

O guia do protótipo terminava com uma lista do que não foi possível confirmar. Como ficou:

| Pergunta | Hoje |
|---|---|
| Os campos do resultado | Conferidos nos tipos do SDK (`result`: `subtype`, `total_cost_usd`, `usage`, `modelUsage`, `num_turns`, `permission_denials`…). |
| A saída da ferramenta no `PostToolUse` | `tool_response`. |
| O fluxo `defer` para aprovações comuns | Não usado; a espera é no `canUseTool` e no gancho. |
| A janela de `utilization` no `rate_limit_event` | `rateLimitType` diz a janela; a escala de `utilization` continua sem documentação (a ponte lê até 1 como fração). |
| `statusLine` no SDK, percentuais fora da barra | Não usados; só `rate_limit_event`. |
| Os conectores do claude.ai no CLI local | Carregam no SDK com o login claude.ai, descobertos pelo `system/init`; restringidos por `disallowedTools`, pelas colunas e pelo `.claude/settings.json`. |
| `cron` ou `systemd` para `claude -p` | Não usados: o agendador é da ponte. |
| Tarefas agendadas na nuvem e a pasta local | Não usadas. |
| Os tipos de evento do stream | Conferidos nos tipos do SDK 0.3.332 (seção seguinte). |

Os detalhes, com as datas e as páginas, estão abaixo.

## Fontes

- Modo não interativo: https://code.claude.com/docs/en/headless.md
- Referência do CLI: https://code.claude.com/docs/en/cli-reference.md
- Agent SDK: https://code.claude.com/docs/en/agent-sdk/overview.md, https://code.claude.com/docs/en/agent-sdk/typescript.md e https://code.claude.com/docs/en/agent-sdk/python.md
- Permissões no SDK e entrada do usuário: https://code.claude.com/docs/en/agent-sdk/permissions.md e https://code.claude.com/docs/en/agent-sdk/user-input.md
- Custo e uso: https://code.claude.com/docs/en/agent-sdk/cost-tracking.md e https://code.claude.com/docs/en/costs.md
- Hooks: https://code.claude.com/docs/en/hooks.md e https://code.claude.com/docs/en/agent-sdk/hooks.md
- Skills: https://code.claude.com/docs/en/skills.md
- Memória (`CLAUDE.md`): https://code.claude.com/docs/en/memory.md
- Permissões: https://code.claude.com/docs/en/permissions.md e https://code.claude.com/docs/en/permission-modes.md
- MCP: https://code.claude.com/docs/en/mcp.md
- Tarefas agendadas: https://code.claude.com/docs/en/routines.md
- Barra de status: https://code.claude.com/docs/en/statusline.md
- Modelos: https://code.claude.com/docs/en/model-config.md
- Canais (Telegram): https://code.claude.com/docs/en/channels.md

## Conferido na construção

Conferido em **28 de novembro de 2026** pela frente motor-claude, na documentação oficial e nos tipos do pacote
instalado (`@anthropic-ai/claude-agent-sdk` 0.3.332, que traz o Claude Code 2.1.332). O código está em
`ponte/src/motor/claude/`.

**Opções do `query()`** (https://code.claude.com/docs/en/agent-sdk/typescript.md):

- `allowedTools` **aprova sem perguntar e não restringe** ("This does not restrict Claude to only these tools").
  Quem restringe é `disallowedTools`: um nome puro (`"Bash"`) tira a ferramenta do contexto; uma regra com argumento
  (`"Bash(rm *)"`) nega as chamadas que casam, em qualquer modo.
- `tools: [...]` restringe **só as ferramentas embutidas**; as MCP não são afetadas
  (https://code.claude.com/docs/en/agent-sdk/custom-tools.md, tabela "Configure allowed tools"). Por isso o lote
  `/aplicar-acoes` usa `tools` para as embutidas e põe em `disallowedTools` as MCP conhecidas fora da lista, e o
  `canUseTool` e o gancho negam as que não estavam na lista.
- `env`, quando passado, **substitui** o ambiente ("pass `{ ...process.env, YOUR_VAR: 'value' }`").
- Sem `systemPrompt` o prompt é mínimo; o preset é `{ type: "preset", preset: "claude_code", append }`.
- Sem `settingSources`, valem `["user", "project", "local"]` (CLAUDE.md, `.claude/settings.json`, skills, ganchos
  de arquivo). `[]` desliga tudo (https://code.claude.com/docs/en/agent-sdk/claude-code-features.md).
- `permissionMode: "default"`: o que precisa de aprovação e não casa com `allow` vai ao `canUseTool`. A ordem é
  ganchos → `deny` → `ask` → modo → `allow` → `canUseTool` (https://code.claude.com/docs/en/agent-sdk/permissions.md).
  Um `allowedTools` com nome puro gera o aviso `CLAUDE_SDK_CAN_USE_TOOL_SHADOWED` (só aviso).
- **O gancho `PreToolUse` e as regras `allow`** (revisão de 28/11, frente correções do motor): uma regra `allow` de
  qualquer settings (do usuário, do cofre) ou o `allowed-tools` de uma skill aprova **antes** do `canUseTool`, que só
  roda "If no earlier step resolves the request" (permissions.md). Um `deny` de gancho vence tudo, até
  `bypassPermissions`. **Não está documentado** se um `ask` de gancho vence uma regra `allow` (hooks.md só diz que,
  entre ganchos, "deny takes priority over defer, which takes priority over ask, which takes priority over allow").
  Por isso o gancho do LifeOS aplica as colunas (`decidirNaExecucao`) e **aprova dentro do próprio gancho**: devolve
  `allow` com a entrada aprovada, ou `deny`. A mesma decisão fica guardada por `tool_use_id`, e o `canUseTool` não
  pergunta de novo. O matcher tem `timeout` de 7 dias (a espera pela pessoa) e `onFailure: "block"` (tipos do SDK
  0.3.332: com o padrão `continue`, um gancho que falha ou estoura o prazo deixa a ação seguir).
- `settings` (o mesmo que `--settings`, `string | Settings`) leva
  `permissions.blockReadsOutsideWorkingDirectories` e `permissions.blockWritesOutsideWorkingDirectories` (`true` numa
  sugestão, rotina ou tarefa e nas execuções de manutenção; `false` num pedido seu, desde 11/12/2026):
  as ferramentas de arquivo recusam ler e escrever fora das pastas de trabalho em qualquer modo, "No allow rule lifts
  it", e `true` em qualquer fonte vence (https://code.claude.com/docs/en/settings-reference.md e os tipos do SDK).
  O bloqueio de escrita também recusa escrever nos settings do Claude Code. A documentação não diz explicitamente que
  as chaves valem passadas pelo `settings` do `query()`; a trava do LifeOS continua sendo a primeira barreira.
- `maxBudgetUsd` conta só o gasto desde este `query()`; numa sessão retomada, o total restaurado não entra no teto
  (https://code.claude.com/docs/en/cli-reference.md, `--max-budget-usd`). Na prática, com o `resume`, o teto parava o
  chat longo logo no começo (o `total_cost_usd` vem somado na sessão): um dos motivos de o LifeOS não usar mais teto
  fora dos lotes internos (§11).
- **O prompt de sistema é gravado no primeiro pedido da conversa** e reaproveitado ao retomar, até a conversa ser
  compactada (cli-reference.md, "System prompt flags in resumed conversations"). Por isso, numa sessão retomada, o
  chip da tela, os caminhos abertos e os anexos vão também no texto do pedido.
- A ferramenta `Artifact` vem **desligada por padrão no Agent SDK** e em `-p`
  (https://code.claude.com/docs/en/artifacts.md, "Availability").

**`canUseTool`** (https://code.claude.com/docs/en/agent-sdk/user-input.md e typescript.md):

- `(toolName, input, { signal, toolUseID, requestId, suggestions?, decisionReason?, … }) => Promise<PermissionResult>`.
- Liberar: `{ behavior: "allow", updatedInput }` ("aprovar com edição" = `updatedInput` editado). Negar:
  `{ behavior: "deny", message }`; o Claude lê a mensagem. Pode ficar pendente por tempo indeterminado.
- `AskUserQuestion` chega ao `canUseTool` mesmo com regra `allow`. Entrada: `{ questions: [{ question, header,
  options: [{ label, description }], multiSelect }] }` (1 a 4 perguntas, 2 a 4 opções). Resposta:
  `updatedInput: { questions, answers: { "<question>": "<label>" | ["<label>", …] } }`, ou `response` com uma resposta
  livre. Não funciona dentro de subagentes.

**Servidor MCP em processo** (custom-tools.md): `tool(nome, descrição, forma, handler, extras?)`, a forma é **um
objeto de campos zod** (não `z.object`); o handler devolve `{ content: [{ type: "text", text }], isError? }`; uma
exceção no handler vira resultado de erro e o laço continua. `createSdkMcpServer({ name, version, tools })` devolve
`{ type: "sdk", name, instance }`; nesse objeto, `tools: [{ name, permission_policy: "always_ask" }]` faz `allow`
deixar de aprovar a ferramenta (SDK ≥ 0.3.301): é o que garante que `publicar_artefato` sempre chega ao
`canUseTool`. Nomes: `mcp__<chave em mcpServers>__<ferramenta>`. Não precisa de prompt em streaming (o exemplo da
referência usa `prompt` texto). A busca de ferramentas (tool search) vem ligada e adia os esquemas das MCP; a
ferramenta `ToolSearch` aparece no stream e não vira etapa.

**Ganchos** (https://code.claude.com/docs/en/agent-sdk/hooks.md e https://code.claude.com/docs/en/hooks.md):

- `options.hooks: { PreToolUse: [{ matcher?, hooks: [callback], timeout? }] }`; callback
  `(input, toolUseID, { signal }) => Promise<HookJSONOutput>`; `{}` = sem decisão.
- Campos de entrada: comuns `session_id`, `transcript_path`, `cwd`, `agent_id?`; `PreToolUse` `tool_name`,
  `tool_input`, `tool_use_id`; `PostToolUse` também `tool_response` (a saída da ferramenta); `Stop`
  `stop_hook_active`.
- Bloquear no `PreToolUse`: `{ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
  permissionDecisionReason } }`; o motivo volta ao Claude. Os ganchos rodam **antes** das regras `allow` (um `deny`
  vale até em `bypassPermissions`), e os ganchos em código também disparam dentro de subagentes.
- `PostToolUse`: `{ decision: "block", reason }` mostra o motivo ao Claude (a ferramenta já rodou);
  `hookSpecificOutput.additionalContext` acrescenta texto ao resultado.
- Matcher só com letras, `|`, `,`, `-` e espaço é lista de nomes exatos (`Write|Edit`); outro caractere vira regex.

**Stream** (tipos do SDK e typescript.md):

- `system/init`: `session_id`, `claude_code_version`, `cwd`, `tools`, `mcp_servers [{ name, status, source? }]`,
  `skills`, `slash_commands`, `model`, `permissionMode`. Pode se repetir; o mais novo vale.
- `stream_event`: um evento da API de streaming (`content_block_delta` com `text_delta`); `parent_tool_use_id` é
  sempre `null` (só a sessão principal).
- `assistant`/`user` trazem `parent_tool_use_id` (não nulo = dentro de um subagente).
- `result`: `subtype` (`success`, `error_during_execution`, `error_max_turns`, `error_max_budget_usd`,
  `error_max_structured_output_retries`), `is_error`, `result` (só no sucesso), `total_cost_usd`, `usage`,
  `modelUsage` (por modelo, com subagentes), `num_turns`, `duration_ms`, `permission_denials`, `errors` (nos de
  erro). Um por turno; mensagens informativas (notificações de tarefa) podem vir **depois** dele. O `query()` de
  prompt único **lança depois** de entregar um `result` de erro.
- **Sessão retomada:** `total_cost_usd` e `modelUsage` já contam o que a sessão gastou antes ("a resumed or forked
  session continues from the total its transcript saved"). A ponte guarda o acumulado de cada sessão
  (na tabela `meta` do SQLite, chave `motor-claude`) e grava a diferença.
- `rate_limit_event`: `{ rate_limit_info: { status: "allowed" | "allowed_warning" | "rejected", rateLimitType?:
  "five_hour" | "seven_day" | "seven_day_opus" | "seven_day_sonnet" | …, utilization?, resetsAt?, … } }`. A ponte
  guarda o último de cada `rateLimitType`, inteiro, em `uso.limite`; sem ele, nenhum percentual.

**Conectores do claude.ai** (https://code.claude.com/docs/en/mcp.md, "Use MCP servers from claude.ai", e
claude-code-features.md):

- Carregam nas sessões do Agent SDK quando a autenticação ativa é o login claude.ai; não carregam com
  `ANTHROPIC_API_KEY`, `apiKeyHelper`, provedor de nuvem ou o token de `claude setup-token`. `mcpServers: {}` não os
  desliga; desligam `strictMcpConfig: true`, `disableClaudeAiConnectors: true` ou `ENABLE_CLAUDEAI_MCP_SERVERS=false`.
- Descobertos pelo `tools` do `system/init` (só os já conectados; os demais ficam `pending` em `mcp_servers`).
- Não há chamada direta de ferramenta sem o modelo (nem `callTool` na referência).
- Ferramenta de conector que a organização marcou como `ask` cai no `canUseTool` mesmo com `allow`, com o motivo
  `Your organization requires approval for this tool`.

**CLI** (cli-reference.md): `claude auth status` imprime JSON com `authMethod` (`none`, `claude.ai`, `oauth_token`,
`api_key`, `api_key_helper`, `third_party`) e sai com 1 sem login; `GET /api/motor` mostra só o método, nunca a
conta. `--max-budget-usd` e `--max-turns` existem só em `-p` (o "comando equivalente" só os mostra nos lotes internos).

**`gh`** (conferido no `gh` instalado): `gh gist create` já cria gist **secreto**; não há `--secret`, só
`--public`, que o LifeOS nunca usa. `gh gist delete <url> --yes` apaga sem perguntar.

**Não consegui confirmar:**

- O nome exato do servidor de cada conector do claude.ai na forma `claude_ai_<Nome>` para as ferramentas: a
  documentação mostra o prefixo `claude_ai_` para skills de conector (`claude_ai_Docs:pdf`) e o `mcp_servers` mostra
  `claude.ai <Nome>`; a ponte normaliza os dois (troca o que não é letra, número, `_` ou `-` por `_`).
- Se o `utilization` do `rate_limit_event` é fração (0–1) ou percentual: a ponte guarda como veio.
- Se `Stop` dispara uma vez por `query()` de prompt único também quando há subagentes (o commit da execução assume
  que sim; `commitDaExecucao` sem mudanças não faz nada).
- O formato exato do JSON de `claude auth status` além de `authMethod` (a ponte lê `loggedIn` se vier, senão usa
  o código de saída).
- O fluxo `defer` + `resume` para aprovações comuns (continua fora; a espera vive no processo).
- Se `Query.mcpServerStatus()` responde em modo de entrada por stream **antes de qualquer mensagem** (sem chamar o
  modelo) e já traz as `tools` dos conectores do claude.ai. É o que `atualizarConectores()` (`POST
  /api/motor/conectores`) usa; está nos tipos do SDK 0.3.332 (`McpServerStatus.tools`), mas não foi rodado ao vivo
  nesta frente. Sem ele, a lista vem do `system/init` da próxima execução.

### Uso, tetos e Configurações (frente uso, insights e configurações, 28/11/2026)

Conferido nos tipos do `@anthropic-ai/claude-agent-sdk` 0.3.332 (`sdk.d.ts`) e em
https://code.claude.com/docs/en/agent-sdk/cost-tracking.md. O código está em `ponte/src/uso/` e `ponte/src/config/`.

- **`SDKRateLimitEvent`** (`type: "rate_limit_event"`, `rate_limit_info: { status, resetsAt?, rateLimitType?,
  utilization? }`, com `rateLimitType` em `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`…). O motor
  passa o último de cada janela em `uso.limite`; a ponte guarda em `uso_limite` (migração 500) e só daí saem os
  percentuais de `plano` (sessão = `five_hour`, semana = `seven_day`, Opus = `seven_day_opus`). **Não está documentada a
  escala de `utilization`**: a ponte lê um valor até 1 como fração e acima de 1 como %. `resetsAt` abaixo de 10¹² é
  lido como segundos. Sem evento, os campos ficam `null` e a tela mostra um traço com a explicação.
- **Custo**: `total_cost_usd` é estimativa ("An estimate, not a billing statement"). As telas mostram % do plano; o
  custo aparece só como dado secundário. A única conversão de US$ para % é a razão do histórico (custo ÷ % medido),
  usada só para dar um ≈% às execuções sem medida.
- **`modelUsage`** (por modelo: `inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens`,
  `costUSD`) é cumulativo na sessão: a ponte guarda a parte de cada modelo **na proporção** do custo e dos tokens da
  execução (que já são a diferença), em `uso_execucao`.
- **Tetos**: saíram em 12/12/2026 (§11). O gancho do `ServicoExecucoes` (`antesDeRodar`) só aplica o roteador de
  modelo e guarda a leitura "antes" do `/usage`; nada deixa de abrir por uso. Um `tetos` antigo em `.lifeos/config.json`
  é lido sem erro e ignorado (o `semanaPct` vira o `avisarEmPct` da seção `uso`, se ela ainda não existir).
- **Permissões** (`.claude/settings.json` do cofre): a tela nunca tira os `deny` de segurança do `cofre-modelo` nem põe
  em `allow` o que pede aprovação sempre (publicar, pagar, `regra_ensinar`/`skill_gravar`, apagar
  por conector, curingas, escrita em caminho protegido). Como o gancho `PreToolUse` do LifeOS decide antes das regras
  `allow`, a trava da tela é uma segunda barreira, e não a única.

### Instalação e canais (frente acabamento, 29/11/2026)

- **Login de terceiros** (https://code.claude.com/docs/en/agent-sdk/overview.md): "Unless previously approved, Anthropic
  does not allow third party developers to offer claude.ai login or rate limits for their products, including agents
  built on the Claude Agent SDK. Use the API key authentication methods described in the Quickstart instead." O
  LifeOS fica no uso pessoal, com o login da própria pessoa.
- **O Claude Code que vem com o SDK**: o binário fica em `node_modules/@anthropic-ai/claude-agent-sdk-<sistema>-<arquitetura>/claude`
  (conferido no pacote 0.3.332 instalado), sem entrar no `PATH`. `claude auth login` e `claude auth status` existem
  nele (`claude auth --help`).
- **Canais** (https://code.claude.com/docs/en/channels.md): em research preview; pedem o Bun e a autenticação por
  claude.ai ou chave do Console. O Telegram é `/plugin install telegram@claude-plugins-official`,
  `/telegram:configure <token>` e `claude --channels plugin:telegram@claude-plugins-official`, com pareamento
  (`/telegram:access pair <código>`) e `/telegram:access policy allowlist`. As mensagens só chegam com a sessão aberta.
  É uma sessão do Claude Code, fora da ponte do LifeOS.
- **Node e TypeScript**: o Node 22.22 não carrega `.ts` sem opção (`ERR_UNKNOWN_FILE_EXTENSION`); por isso a ponte
  construída (`ponte/dist/`) carrega o gerador do cofre de demonstração, que é TypeScript, pelo `tsImport` do `tsx`.
