# Como integrar o LifeOS com o Claude

Este repositório é só o **front**: um painel estático em que tudo o que o Claude faria é simulado por `assets/loja.js`. Este guia descreve como trocar a simulação pelo Claude de verdade, peça por peça.

Os fatos sobre o Claude Code e o Claude Agent SDK foram conferidos na documentação oficial (https://code.claude.com/docs) em 27 de novembro de 2026. O produto muda rápido: antes de implementar, confira a página indicada em cada seção. O que não foi possível confirmar está listado no fim.

## Sumário

1. [As três peças e o que falta](#1-as-três-peças-e-o-que-falta)
2. [Arquitetura proposta](#2-arquitetura-proposta)
3. [Mapa: cada conceito do LifeOS e o mecanismo do Claude](#3-mapa-cada-conceito-do-lifeos-e-o-mecanismo-do-claude)
4. [A memória: uma pasta com `CLAUDE.md`](#4-a-memória-uma-pasta-com-claudemd)
5. [Skills](#5-skills)
6. [Pedidos: o chat flutuante e o botão "Rodar"](#6-pedidos-o-chat-flutuante-e-o-botão-rodar)
7. [Execuções, etapas e Entregas](#7-execuções-etapas-e-entregas)
8. [Aprovações: só para rotinas](#8-aprovações-só-para-rotinas)
9. [Rotinas (execuções agendadas)](#9-rotinas-execuções-agendadas)
10. [Conectores (MCP)](#10-conectores-mcp)
11. [Uso do plano](#11-uso-do-plano)
12. [Modelos](#12-modelos)
13. [A ponte: contrato HTTP e código de exemplo](#13-a-ponte-contrato-http-e-código-de-exemplo)
14. [O que trocar no front](#14-o-que-trocar-no-front)
15. [Segurança](#15-segurança)
16. [Autenticação e termos de uso](#16-autenticação-e-termos-de-uso)
17. [Ordem sugerida de implementação](#17-ordem-sugerida-de-implementação)
18. [O que não foi confirmado](#18-o-que-não-foi-confirmado)

---

## 1. As três peças e o que falta

| Peça | O que é | Onde está hoje |
|---|---|---|
| **O front** | O painel: mostra tudo e recebe os cliques. Não pensa. | Este repositório. |
| **Os arquivos (a memória)** | Uma pasta de notas em Markdown (`~/lifeos`), com git. O front lê; o Claude lê e escreve. | No protótipo, dados de exemplo em `assets/dados/`. |
| **O Claude Code (o motor)** | Faz o trabalho que pede inteligência: quando você pede, ou sozinho, no horário de cada rotina. | No protótipo, simulado por `assets/loja.js`. |

Falta uma quarta peça, pequena: **a ponte**. É um servidor local que o front chama por HTTP. Ela lê e escreve os arquivos, chama o Claude, guarda as execuções, as aprovações pendentes e a agenda das rotinas, e devolve tudo ao front.

Um navegador não consegue chamar o Claude Code nem ler a pasta de notas sozinho. Por isso a ponte é obrigatória, e é nela que mora quase toda a integração.

Cada coisa na tela do LifeOS é de um destes tipos, e eles dizem quem trabalha:

| Tipo | Nome | Quem faz | Passa pelo Claude? |
|---|---|---|---|
| **A** | Só o front | A ponte lê ou grava um arquivo. | Não. |
| **B** | Você pede, o Claude faz | A ponte abre uma execução do Claude. | Sim, uma chamada. |
| **C** | O Claude faz sozinho | O agendador da ponte abre a execução na hora marcada. | Sim, sem ninguém pedir. |

---

## 2. Arquitetura proposta

```
┌──────────────────────────┐        HTTP + SSE         ┌──────────────────────────────────┐
│  Front (este repositório)│ ───────────────────────▶  │  Ponte local (Node ou Python)    │
│  index.html + assets/    │ ◀───────────────────────  │                                  │
└──────────────────────────┘   eventos da execução     │  • arquivos: ler, gravar, git    │
                                                       │  • execuções: fila e histórico   │
                                                       │  • aprovações pendentes          │
                                                       │  • agendador das rotinas         │
                                                       │  • uso do plano                  │
                                                       └───────┬──────────────────┬───────┘
                                                               │                  │
                                              Claude Agent SDK │                  │ leitura e escrita direta
                                              (ou `claude -p`) │                  │ (tipo A)
                                                               ▼                  ▼
                                                    ┌────────────────────┐   ┌──────────────────────┐
                                                    │  Claude Code       │──▶│  ~/lifeos (as notas) │
                                                    │  skills, hooks,    │   │  CLAUDE.md, .claude/ │
                                                    │  permissões        │   │  git                 │
                                                    └─────────┬──────────┘   └──────────────────────┘
                                                              │ MCP
                                                              ▼
                                                    Google Agenda, Gmail, banco…
```

Escolha entre as duas formas de chamar o Claude:

| | Claude Agent SDK | `claude -p` (CLI não interativo) |
|---|---|---|
| Como | Biblioteca dentro da ponte (`query()`). | Subprocesso; lê o JSON da saída. |
| Aprovação com espera | `canUseTool`: uma função que fica pendente até você decidir. | Hook `PreToolUse` com `defer` e depois `--resume`. |
| Mensagens | Tipadas, em streaming. | Uma linha de JSON por evento (`--output-format stream-json`). |
| Quando usar | A ponte é em Node ou Python. **É o recomendado.** | A ponte é em outra linguagem, ou um cron simples. |

Fonte: https://code.claude.com/docs/en/agent-sdk/overview.md

---

## 3. Mapa: cada conceito do LifeOS e o mecanismo do Claude

| No LifeOS | O que é | Mecanismo | Seção |
|---|---|---|---|
| **Memória** | A pasta de notas | Diretório de trabalho (`cwd`) da execução; `CLAUDE.md` na raiz e em cada pasta | 4 |
| **Regras de uma pasta** (`agenda/CLAUDE.md`) | O que guardar ali e como | `CLAUDE.md` de subpasta (carrega quando o Claude mexe naquela pasta) | 4 |
| **Histórico** da Memória | Quem escreveu o quê | `git log` na pasta; um commit por execução | 4 |
| **Skill** | Uma coisa que o Claude sabe fazer | Uma pasta com `SKILL.md` em `.claude/skills/` | 5 |
| **Permissões de uma skill** (livre, pede aprovação, nunca) | O que ela pode fazer | `allowed-tools` no `SKILL.md` + regras `allow` / `ask` / `deny` | 5, 8 |
| **Chat flutuante** | Você pede em texto | `query()` com o texto, o contexto da tela e a sessão da conversa | 6 |
| **"/" no chat** | Lista de skills | Os arrays `skills` e `slash_commands` da mensagem `system/init` | 5 |
| **"Rodar"** numa skill | Roda a skill agora | O prompt começa com `/nome-da-skill` | 6 |
| **Contexto da tela** (o chip do chat) | A tela que vai junto | Texto acrescentado ao prompt, ou `append` no prompt de sistema | 6 |
| **Anexos** do chat | Arquivos, imagens, áudio, notas | Arquivos gravados na pasta e citados no prompt | 6 |
| **Modelo** do pedido | Haiku, Sonnet, Opus… | Opção `model` da execução | 12 |
| **Execução** (Atividade) | Uma rodada de trabalho | Uma chamada `query()`, com um `session_id` | 7 |
| **Etapas e o grafo 3D** | O passo a passo | As mensagens do stream (cada uso de ferramenta é um passo) | 7 |
| **Arquivos escritos** | O que mudou na memória | Hook `PostToolUse` em `Write`, `Edit` e `NotebookEdit` | 7 |
| **Entrega** | O resultado | O texto final (`result`) + a nota que o Claude gravou em `entregas/` | 7 |
| **Aprovação** | A rotina parou e espera você | `canUseTool` pendente (ou `defer` + `--resume`) | 8 |
| **Sugestão resolvida no chat** | Você clicou "Resolver com o Claude" | Uma mensagem na conversa; a ação que você confirma roda direto | 8 |
| **Rotina** | Uma skill com horário | O agendador da ponte abre a execução | 9 |
| **Conector** | Google Agenda, Gmail, banco | Servidor MCP | 10 |
| **Uso do plano** (% da sessão e da semana) | Quanto do limite já foi | `rate_limits` da barra de status; custo e tokens no `result` | 11 |
| **Teto de uma rotina** | Limite de gasto | `maxBudgetUsd` / `--max-budget-usd` e `maxTurns` | 9, 11 |
| **Triagem, Perguntar à memória, Diário** | Trabalho sobre as notas | Skills (`/triagem`, `/perguntar-memoria`, `/diario`) | 5 |
| **Novo app** (a entrevista) | Pasta + tela + skill | A skill `/criar-app`, que recebe as respostas da entrevista | 5 |
| **Artefato** | Uma página pronta feita de notas | A skill `/artefato`, que grava um HTML e a nota companheira | 5 |
| **Notificações** | O aviso do resultado | Evento da ponte quando a execução termina | 7 |

---

## 4. A memória: uma pasta com `CLAUDE.md`

A Memória do LifeOS é uma pasta comum. Proposta de estrutura, igual à que o protótipo mostra:

```
~/lifeos/
├── CLAUDE.md                 # regras gerais: tom, limites, o que nunca fazer
├── .claude/
│   ├── settings.json         # permissões (allow, ask, deny) e hooks
│   └── skills/               # uma pasta por skill
├── .mcp.json                 # os conectores do projeto
├── entrada/                  # capturas ainda sem destino          ┐
├── ideias/  leituras/  pessoas/  casa/  trabalho/  viagens/        ┘ gaveta Notas (a sua parte)
├── artefatos/                # gaveta Artefatos
└── agenda/  diario/  email/  financas/  habitos/  treino/  entregas/  hoje/   # gaveta Registros (o dado dos apps)
```

**Como o Claude recebe a pasta.** A execução roda com a pasta como diretório de trabalho (`cwd` no SDK, ou `claude -p` chamado de dentro dela). Com isso carregam sozinhos: o `CLAUDE.md` da raiz, as skills de `.claude/skills/` e o `.claude/settings.json`.

**Hierarquia do `CLAUDE.md`** (fonte: https://code.claude.com/docs/en/memory.md):

- `~/.claude/CLAUDE.md`: vale para todos os projetos do usuário.
- `./CLAUDE.md` (ou `./.claude/CLAUDE.md`): o do projeto. É o "CLAUDE.md" que a Memória mostra na raiz.
- `CLAUDE.md` de uma subpasta (`agenda/CLAUDE.md`): carrega **sob demanda**, quando o Claude lê ou edita arquivos daquela pasta. É assim que funcionam as "regras da pasta" do LifeOS.
- Os arquivos se somam (não se substituem), do topo até a pasta de trabalho.
- Dentro de um `CLAUDE.md`, `@caminho/arquivo.md` importa outro arquivo (até quatro níveis).
- `.claude/rules/*.md` guarda regras separadas; com `paths` no frontmatter, a regra só vale para os arquivos que casam.

**"O que o Claude sabe sobre você".** O bloco da Memória com esse nome é o conteúdo do `CLAUDE.md` da raiz. Editar aquele texto no front é gravar esse arquivo (tipo A).

**Notas de app são somente leitura na Memória, mas não para o Claude.** A regra é do front (`donoDe` em `assets/paginas/memoria.js`). Para o Claude, escreva no `CLAUDE.md` de cada pasta de registros qual skill é a dona dela.

**Histórico.** Faça um commit por execução, com a skill no assunto. A aba Histórico do front lê `git log` e `git show`. Um hook `Stop` (seção 7) é um bom lugar para o commit.

**Cuidado com `--bare`.** Essa flag pula o `CLAUDE.md`, as skills, os hooks e os servidores MCP. Não use em execuções que dependem deles.

---

## 5. Skills

**Formato** (fonte: https://code.claude.com/docs/en/skills.md). Uma skill é uma pasta com um `SKILL.md`: frontmatter YAML entre `---` e, abaixo, as instruções em Markdown. Arquivos de apoio podem ficar ao lado.

```
~/lifeos/.claude/skills/
├── planejar-semana/
│   ├── SKILL.md
│   └── modelo-de-plano.md
├── triagem-email/SKILL.md
└── diario/SKILL.md
```

```markdown
---
name: planejar-semana
description: Monta o plano da semana a partir da agenda, das tarefas e dos hábitos. Use quando o usuário pedir para planejar ou reorganizar a semana.
allowed-tools: Read, Grep, Glob, Edit, mcp__google-agenda__list_events
---

1. Leia `agenda/CLAUDE.md` e a nota da semana anterior em `agenda/`.
2. Liste os compromissos fixos da semana (conector da agenda) e as tarefas abertas em `hoje/tarefas.md`.
3. Proponha de dois a quatro blocos de foco e grave o plano em `agenda/semana-NN.md`.
4. Grave o resultado em `entregas/AAAA-MM-DD-plano-da-semana.md`, com um resumo de duas linhas no topo.
5. Criar evento na agenda é agir fora do LifeOS: só proponha; não chame a ferramenta de criar evento.
```

**Campos do frontmatter** (todos opcionais; `description` é o que faz o modelo escolher a skill): `name`, `description`, `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context`, `agent`, `background`, `hooks`, `paths`, `shell`.

**Decisão do LifeOS: skill não carrega modelo.** O frontmatter aceita `model` e `effort`, mas o LifeOS deixa os dois de fora. O modelo vem de quem dispara: o seletor do chat, no pedido avulso, ou o campo da rotina. É o que a tela de Skills mostra.

**Onde ficam.** `.claude/skills/<nome>/SKILL.md` no projeto (a pasta de notas) e `~/.claude/skills/<nome>/SKILL.md` no usuário. Para o LifeOS, use as do projeto: assim viajam junto com as notas e entram no git.

**Como rodar uma skill de propósito.** Comece o prompt com `/nome-da-skill`. Vale no modo interativo, em `claude -p` e no SDK. É o que o botão "Rodar" e o "/" do chat fazem.

**Como listar as skills para o front.** A primeira mensagem de qualquer execução (`type: "system"`, `subtype: "init"`) traz os arrays `skills` e `slash_commands`. A ponte pode também ler a pasta `.claude/skills/` direto: para a tela de Skills (nome, descrição, o que lê e escreve), ler os arquivos é mais simples e não gasta nada.

**Do que cada tela precisa numa skill:**

| A tela mostra | De onde tirar |
|---|---|
| Nome e descrição | `name` e `description` do frontmatter |
| "Quando usar" | `when_to_use` ou a própria `description` |
| O que lê e o que escreve | Uma seção do `SKILL.md` (convenção sua), ou as pastas citadas nas instruções |
| Conectores | As ferramentas `mcp__…` de `allowed-tools` |
| Permissões: livre, pede aprovação, nunca | `allowed-tools` (livre), regras `ask` (pede aprovação) e `deny` (nunca). Ver seção 8 |
| Aprendizados | Os commits que mudaram aquele `SKILL.md` |
| Execuções recentes | O histórico de execuções da ponte, filtrado pela skill |
| Rotinas que usam | A lista de rotinas da ponte |

**Skills que o protótipo pressupõe:** `/planejar-semana`, `/triagem-email`, `/rascunho`, `/diario`, `/revisar-habitos`, `/check-financas`, `/pagar-contas`, `/compras`, `/treino`, `/agendar`, `/triagem` (as propostas para as notas), `/triar-entrada`, `/perguntar-memoria`, `/resumo-do-dia`, `/artefato`, `/ajustar-artefato`, `/publicar-artefato`, `/criar-app`, `/criar-skill` e `/criar-rotina`.

---

## 6. Pedidos: o chat flutuante e o botão "Rodar"

O chat flutuante é a entrada dos pedidos do tipo B. No protótipo, `conversar()` e `responder()` em `assets/app.js` simulam a resposta. Na integração, cada mensagem vira uma chamada à ponte.

**O que vai no pedido:**

| Parte do chat | Como entra na execução |
|---|---|
| O texto | O `prompt`. Começando com `/skill`, roda a skill. |
| O chip de contexto (a tela atual) | Um parágrafo no prompt: "O usuário está vendo: Agenda › Semana de 23 a 29 nov". Envie também o que está aberto (a nota, o e-mail, a tarefa) como caminho de arquivo. |
| Anexos (Arquivos, Imagens) | A ponte grava em `entrada/anexos/` e cita o caminho no prompt. |
| Memória (uma nota como referência) | O caminho da nota no prompt: "Use como referência: `viagens/lisboa-2027.md`". |
| Áudio | A ponte transcreve e manda o texto. O Claude Code não recebe áudio direto. |
| Artefato (no menu "+") | O prompt começa com `/artefato`. |
| O seletor de modelo | A opção `model`. |

**A sessão da conversa.** Cada conversa do chat é uma sessão do Claude. A primeira mensagem devolve um `session_id` (na mensagem `init` e no `result`); as seguintes usam `resume: id`. "Nova conversa" no chat descarta o id.

```ts
import { query } from "@anthropic-ai/claude-agent-sdk";

async function* conversar(texto: string, { sessao, modelo, tela }: { sessao?: string; modelo?: string; tela?: string }) {
  const prompt = tela ? `${texto}\n\n(O usuário está vendo: ${tela})` : texto;
  for await (const msg of query({
    prompt,
    options: { cwd: process.env.LIFEOS_PASTA, model: modelo, resume: sessao, includePartialMessages: true, canUseTool: aprovar },
  })) yield msg; // a ponte repassa cada mensagem ao front por SSE
}
```

**Pergunta ou pedido?** O protótipo separa os dois por um verbo no começo da frase. Com o Claude de verdade isso some: ele responde na conversa e, quando o pedido é um trabalho, grava a nota em `entregas/`. A ponte sabe que houve uma entrega porque um arquivo novo apareceu em `entregas/` (hook `PostToolUse`).

**Sugestões resolvidas no chat.** Quando você clica "Resolver com o Claude" num conflito da agenda, o front chama `app.discutir()`, que abre a conversa com a sugestão e os botões. Na integração, a sugestão vem de uma execução curta, e o botão "Aplicar" manda a confirmação na mesma sessão ("Pode aplicar"). Como foi você quem confirmou, a ação roda direto (seção 8).

---

## 7. Execuções, etapas e Entregas

Uma **execução** do LifeOS é uma chamada `query()` (ou um `claude -p`). A ponte dá um número a ela, guarda as mensagens e repassa ao front.

**As mensagens do stream** (fontes: https://code.claude.com/docs/en/headless.md e https://code.claude.com/docs/en/agent-sdk/typescript.md):

| `type` | O que é | O que o front faz |
|---|---|---|
| `system` com `subtype: "init"` | Começo: `session_id`, `skills`, `slash_commands` | Marca a execução como "rodando". |
| `assistant` | Texto ou chamada de ferramenta do Claude | Cada chamada de ferramenta é uma etapa nova. |
| `user` | O resultado de uma ferramenta | Fecha a etapa. |
| `stream_event` | Pedaços do texto (com `includePartialMessages`) | Escreve a resposta aos poucos no chat. |
| `tool_progress` | Sinal de vida de uma ferramenta demorada | Mantém a etapa como "rodando". |
| `result` | O fim | Vira a entrega e fecha a execução. |

Ache o resultado pelo `type`, e não por ser a última linha: uma notificação de tarefa pode chegar depois dele.

**Campos do `result`:**

| Campo | Para que serve no LifeOS |
|---|---|
| `subtype` | `success`, ou o motivo da parada: `error_max_turns`, `error_during_execution`, `error_max_budget_usd` |
| `is_error` | Estado "erro" na Atividade |
| `result` | O texto final: o resumo da entrega |
| `session_id` | Para continuar a conversa |
| `duration_ms`, `num_turns` | Duração e número de passos |
| `total_cost_usd` | Custo estimado. O front converte em % do plano (seção 11) |
| `usage`, `modelUsage` | Tokens. `modelUsage` é por modelo e inclui os subagentes |
| `permission_denials` | O que foi negado, para mostrar na execução |

**Etapas e o grafo 3D.** O protótipo desenha as etapas de cada fluxo a partir de uma lista fixa (`FLUXOS` em `assets/loja.js`). Na integração, as etapas são as chamadas de ferramenta reais. Para um grafo legível, agrupe: várias leituras seguidas viram "Ler contexto", os `Edit` e `Write` viram "Escrever arquivos", e uma chamada `mcp__…` vira uma etapa com o nome do conector. Subagentes rodando ao mesmo tempo viram ramos paralelos.

**Arquivos escritos e commits.** Use hooks (fonte: https://code.claude.com/docs/en/hooks.md). Em `~/lifeos/.claude/settings.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      { "matcher": "Write|Edit|NotebookEdit", "hooks": [{ "type": "http", "url": "http://127.0.0.1:8730/hooks/arquivo" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "http", "url": "http://127.0.0.1:8730/hooks/fim" }] }
    ]
  }
}
```

O corpo do POST traz `session_id`, `cwd`, `hook_event_name` e, no `PostToolUse`, `tool_name` e `tool_input` (com `file_path`). Ao receber o `Stop`, a ponte faz o commit e avisa o front. No SDK, os hooks também podem ser funções em `options.hooks`.

**A entrega.** Convenção sugerida: toda skill termina gravando uma nota em `entregas/`, com o tipo no frontmatter (`plano`, `resumo`, `achado`, `relatorio`, `rascunho`, `resposta`, `criado`, `problema`). O front já mostra a nota e o texto do `result` como resumo. Se a execução falhou, a ponte cria a entrega do tipo `problema`.

**Notificações.** São eventos da ponte: "entrega pronta" e "teto a 80%". O aviso é sobre o resultado, e não sobre a skill ter rodado.

---

## 8. Aprovações: só para rotinas

A regra do LifeOS:

| Quem disparou | O que acontece com uma ação fora do LifeOS (enviar, pagar, criar evento) |
|---|---|
| **Você, com um comando explícito** (Enviar e-mail, Mostrar no Google Agenda) | Roda na hora. O seu clique é o ok. |
| **Você, a partir de uma sugestão** (Resolver com o Claude) | Abre o chat; você confirma ali e roda. |
| **Uma rotina automática** | Para e espera em **Aprovações**. |

**Como implementar.** A ponte sabe a origem de cada execução (`voce` ou `rotina`) e decide no `canUseTool` (fontes: https://code.claude.com/docs/en/agent-sdk/permissions.md e https://code.claude.com/docs/en/agent-sdk/user-input.md).

```ts
function aprovadorDe(execucao: Execucao) {
  return async (toolName: string, input: unknown) => {
    if (nunca(execucao.skill, toolName)) return { behavior: "deny", message: "Bloqueado nesta skill." };
    if (!pedeAprovacao(execucao.skill, toolName)) return { behavior: "allow", updatedInput: input };
    if (execucao.origem === "voce") return { behavior: "allow", updatedInput: input }; // o seu pedido já é o ok
    // rotina: cria a aprovação, avisa o front e espera a decisão (pode demorar horas)
    const decisao = await ponte.pedirAprovacao(execucao, toolName, input);
    return decisao.aprovado
      ? { behavior: "allow", updatedInput: decisao.entradaEditada ?? input } // "aprovar com edição"
      : { behavior: "deny", message: "Recusado pelo usuário." };
  };
}
```

Pontos importantes:

- O `canUseTool` pode ficar pendente por tempo indeterminado. É isso que permite "parar e esperar o ok num painel".
- `updatedInput` é o **aprovar com edição** da tela de Aprovações: você muda o rascunho do e-mail e o Claude envia a versão editada.
- O `canUseTool` só é chamado quando nada decidiu antes. A ordem é: hooks, regras `deny`, regras `ask`, modo de permissão, regras `allow` e, por último, `canUseTool`. Uma ferramenta liberada em `allow` **não** passa por ele.
- Por isso, as ações que precisam de aprovação **não** podem estar em `allow` nem em `allowed-tools`. Deixe em `allow` só o que é livre.

**As três colunas de permissão de uma skill:**

| No LifeOS | Como configurar |
|---|---|
| **Livre** | `allowed-tools` no `SKILL.md`, ou regra `allow` |
| **Pede aprovação** | Fora de `allow`; cai no `canUseTool` |
| **Nunca** | Regra `deny` |

**Sintaxe das regras** em `.claude/settings.json` (fonte: https://code.claude.com/docs/en/permissions.md):

```json
{
  "permissions": {
    "allow": ["Read", "Grep", "Glob", "Edit(./agenda/**)", "mcp__google-agenda__list_events"],
    "ask": ["mcp__gmail__send_message"],
    "deny": ["Bash(rm *)", "Read(./.env)", "mcp__banco__transferir"]
  }
}
```

- `Bash(git log *)`: comando com prefixo (o espaço antes do `*` importa).
- `Read(./secrets/**)`: caminhos. `Edit(…)` cobre também `Write`.
- `mcp__servidor__ferramenta`: uma ferramenta de um conector.
- A ordem de avaliação é `deny`, depois `ask`, depois `allow`.

**Se a ponte pode cair enquanto espera.** Com o `canUseTool`, a espera vive na memória do processo. Para sobreviver a um reinício, use o hook `PreToolUse` devolvendo `permissionDecision: "defer"`: o turno termina com `stop_reason: "tool_deferred"`, a sessão fica em disco, e a ponte retoma com `claude -p --resume <session-id>` quando você decidir. A documentação mostra esse fluxo com a ferramenta de pergunta ao usuário; usá-lo para qualquer aprovação é uma extrapolação e precisa de teste.

**Em execuções sem ninguém olhando.** Use `--permission-mode dontAsk` (ou `--permission-prompts none`): o que pediria confirmação é negado, em vez de ficar travado.

---

## 9. Rotinas (execuções agendadas)

Uma rotina do LifeOS é uma skill com horário, modelo, teto e a lista do que ela faz livre, do que pede aprovação e do que nunca faz. Quem roda é um agendador. Há duas opções.

### 9.1 O agendador da própria ponte (recomendado para um app local)

A ponte guarda as rotinas (num arquivo como `~/lifeos/.lifeos/rotinas.json`) e, na hora, abre a execução.

```ts
for (const rotina of rotinas.filter((r) => r.ligada)) {
  agendar(rotina.cron, () =>
    ponte.executar({
      origem: "rotina",
      prompt: rotina.skill, // "/resumo-do-dia"
      model: rotina.modelo, // o modelo é da rotina, e não da skill
      maxBudgetUsd: rotina.teto,
      maxTurns: 40,
    }),
  );
}
```

- **A favor:** roda com os arquivos locais e com os seus conectores, e as aprovações aparecem no painel.
- **Contra:** a máquina precisa estar ligada. Decida o que fazer com uma rotina que perdeu o horário (rodar ao ligar, ou pular).

Um `cron` ou `systemd timer` do sistema chamando `claude -p` também serve, mas a ponte perde o controle das aprovações. Use só para rotinas que não agem fora.

### 9.2 Tarefas agendadas na nuvem do Claude Code

O Claude Code tem tarefas agendadas na nuvem (`/schedule` no CLI, ou https://claude.ai/code/routines), em prévia de pesquisa (fonte: https://code.claude.com/docs/en/routines.md).

- Rodam com a máquina desligada, na infraestrutura da Anthropic.
- Gatilhos: agenda (cron em UTC, no máximo uma execução por hora), chamada de API e evento do GitHub.
- Trabalham sobre **repositórios clonados na nuvem**. A documentação não descreve acesso a uma pasta local do seu computador.
- Quando uma ação precisa de confirmação, a execução para e espera uma resposta na página da tarefa, e não no seu painel.

Para o LifeOS, isso só serve se a pasta de notas for um repositório git remoto, e as aprovações não cairiam na tela de Aprovações sem trabalho extra.

### 9.3 O que cada campo da tela de Rotinas vira

| Campo | Vira |
|---|---|
| Frequência e horário | A expressão cron do agendador |
| Modelo | `model` |
| Teto | `maxBudgetUsd`. A execução para com `error_max_budget_usd` |
| O que faz livre | Regras `allow` |
| O que pede aprovação | Nada em `allow`: cai no `canUseTool`, que cria a aprovação |
| O que nunca faz | Regras `deny` |
| Onde avisa | O evento que a ponte emite ao terminar |
| Ligar e pausar | O campo `ligada` da rotina |
| Rodar agora | A mesma chamada, fora do horário, ainda com `origem: "rotina"` |
| Histórico (os pontos) | As últimas execuções daquela rotina |

---

## 10. Conectores (MCP)

Os conectores do LifeOS (Google Agenda, Gmail, banco, navegador, Telegram) são servidores MCP (fonte: https://code.claude.com/docs/en/mcp.md).

**Onde configurar.** No projeto, em `~/lifeos/.mcp.json`:

```json
{
  "mcpServers": {
    "google-agenda": { "type": "http", "url": "https://exemplo.com/agenda/mcp", "headers": { "Authorization": "Bearer ${AGENDA_TOKEN}" } },
    "banco": { "command": "npx", "args": ["-y", "pacote-mcp-do-banco"], "env": { "BANCO_CHAVE": "${BANCO_CHAVE}" } }
  }
}
```

- Use `${VARIAVEL}` para os segredos e mantenha os valores fora do git.
- Escopos: `local` (só você, só este projeto), `project` (o `.mcp.json`) e `user` (todos os projetos).
- No SDK, a opção `mcpServers` faz o mesmo em código.
- Em `claude -p` e no SDK, os servidores do `.mcp.json` carregam **sem pedir confirmação**. Revise esse arquivo como revisa código.
- Para carregar só alguns servidores numa execução: `--mcp-config arquivo.json --strict-mcp-config`.

**Restringir o que um conector pode fazer.** Cada ferramenta tem o nome `mcp__<servidor>__<ferramenta>`, e as regras de permissão valem para ela:

```json
{ "permissions": { "allow": ["mcp__google-agenda__list_events"], "deny": ["mcp__google-agenda__delete_event"] } }
```

É assim que a tela de Conectores do LifeOS ("ler: livre; criar evento: pede aprovação; apagar: nunca") vira configuração.

**O calendário e o e-mail do front.** Há duas leituras diferentes:

- O **calendário** do LifeOS (arrastar, esticar, editar) é do tipo A. Quem chama a API do Google ali é a ponte, direto, sem o Claude. Arrastar um evento não deve gastar uma chamada de modelo.
- Quando é o **Claude** que mexe na agenda (uma rotina propõe blocos de foco), ele usa o conector MCP, e a ação passa pela regra de aprovação.

> **Decisão de 28/11/2026:** a ponte não tem cliente do Google. Arrastar um evento ou arquivar um e-mail vai para a
> fila `acoes_integracao` e, em lote, para uma execução curta de `/aplicar-acoes` pelos conectores do claude.ai (ver
> `ponte/src/contrato/acoes.ts` e `ponte/src/integracoes/`). O item acima vale só como histórico.

**Ligar e desligar um conector pelo `.claude/settings.json` do cofre** (conferido em
https://code.claude.com/docs/en/settings.md e https://code.claude.com/docs/en/mcp.md em 28/11/2026):

- `deniedMcpServers`, `allowedMcpServers`, `enabledMcpjsonServers`, `disabledMcpjsonServers` e
  `enableAllProjectMcpServers` valem em qualquer arquivo de configuração (não só no gerenciado).
- `deniedMcpServers` bloqueia por nome, comando ou URL; a doc dá o exemplo `{ "serverName": "claude.ai Slack" }`. O
  `/mcp`, ao desligar um conector do claude.ai, grava o nome de exibição (`claude.ai <Nome>`) em `disabledMcpServers`.
- As ferramentas de um conector do claude.ai aparecem como `mcp__claude_ai_<Servidor>__<ferramenta>` (espaços e
  pontos do nome viram `_`). A ponte deduz o nome de exibição trocando `claude_ai_` por `claude.ai ` e `_` por espaço
  (dedução, não exemplo da doc).
- `permissions.deny: ["mcp__<servidor>__*"]` tira todas as ferramentas do servidor do contexto do Claude.
- `disableClaudeAiConnectors: true` (ou `ENABLE_CLAUDEAI_MCP_SERVERS=false`) desliga todos os conectores do claude.ai.
- `enabledMcpjsonServers` no `.claude/settings.json` do projeto é ignorado numa pasta não confiável; um
  `disabledMcpjsonServers` vale sempre.

A ponte (`POST /api/conectores/:id/ligar`) grava as duas formas ao desligar (`deniedMcpServers` ou
`disabledMcpjsonServers`, mais o `deny` das ferramentas) e tira as duas ao ligar. Não confirmado: os campos exatos de
cada entrada de `deniedMcpServers` além de `serverName`.

---

## 11. Uso do plano

O LifeOS mostra o uso como **porcentagem dos limites do plano**: a sessão de 5 horas, a semana e a semana do Opus. No protótipo são números fixos (`loja.plano` e `loja.uso`).

**O que dá para ler por execução** (fonte: https://code.claude.com/docs/en/agent-sdk/cost-tracking.md):

- `total_cost_usd`: uma **estimativa** local, a preço de lista. Não é cobrança.
- `modelUsage`: tokens e custo por modelo, incluindo subagentes. É a base para "quem mais usou nesta semana" e para a mistura de modelos dos Insights.
- Ao retomar uma sessão, o `result` traz o **acumulado** da sessão. Não some os resultados de chamadas que retomam a mesma sessão.

**O percentual dos limites (5 horas e semana).** A documentação mostra esse dado em dois lugares:

- **Barra de status** (fonte: https://code.claude.com/docs/en/statusline.md). O script configurado em `statusLine` recebe um JSON com `rate_limits.five_hour.used_percentage`, `rate_limits.five_hour.resets_at`, `rate_limits.seven_day.used_percentage` e `rate_limits.seven_day.resets_at`. Aparece só para assinantes, depois da primeira resposta da sessão, e cada janela pode faltar.
- **SDK**: mensagens `rate_limit_event`, com `status` (`allowed`, `allowed_warning`, `rejected`), `resetsAt` e `utilization`.

**Limites desta parte:**

- Não há comando ou API documentada que devolva esses percentuais sob demanda numa execução não interativa.
- A documentação descreve a barra de status no modo interativo. Não foi confirmado que o script rode em `claude -p` ou no SDK.
- Não foi confirmado a qual janela se refere o `utilization` do `rate_limit_event`.
- O limite semanal separado do Opus, que o protótipo mostra, não aparece nesses campos.

**Recomendação.** Mostre o que é seguro: o uso próprio do LifeOS (custo estimado e tokens por execução, somados por semana), com os tetos que você define em Configurações. Mostre os percentuais do plano quando o dado chegar (`rate_limit_event`) e deixe o campo vazio, com uma explicação, quando não chegar. Não invente um percentual a partir do custo estimado.

---

## 12. Modelos

Fonte: https://code.claude.com/docs/en/model-config.md

- Aliases aceitos em `--model` e na opção `model`: `default`, `best`, `opus`, `sonnet`, `haiku`, `fable`, `opusplan`, e `sonnet[1m]` / `opus[1m]` (contexto de 1 milhão de tokens).
- Também valem os identificadores completos, como `claude-opus-5-5`, `claude-haiku-5-5` e `claude-fable-5-2`.
- Prefira os **aliases** no LifeOS: o seletor do chat e o campo da rotina guardam `haiku`, `sonnet`, `opus` ou `fable`, e continuam valendo quando sai um modelo novo.
- Ordem de prioridade: `/model` na sessão, depois `--model` (ou `model` no SDK), depois a variável `ANTHROPIC_MODEL`, depois o campo `model` de um arquivo de configuração.
- Esforço: `--effort low|medium|high|xhigh|max`.

No LifeOS, o modelo é de quem dispara: o chat, no pedido avulso, e a rotina, no agendado. A skill não define modelo.

---

## 13. A ponte: contrato HTTP e código de exemplo

Proposta de contrato. O front só precisa disto.

| Método e rota | Para quê | Tipo |
|---|---|---|
| `GET /api/arvore` | A árvore de arquivos, com as propriedades de cada nota | A |
| `GET /api/nota?c=<caminho>` | O conteúdo de uma nota | A |
| `PUT /api/nota?c=<caminho>` | Gravar uma nota (valida as propriedades) | A |
| `POST /api/mover`, `POST /api/excluir`, `POST /api/restaurar` | Mover, mandar para a lixeira e restaurar | A |
| `GET /api/historico?c=<caminho>` | `git log` e os diffs | A |
| `GET /api/skills` | As skills (lidas de `.claude/skills/`) | A |
| `GET /api/rotinas`, `PUT /api/rotinas/:id` | As rotinas e a edição de uma (modelo, horário, teto, ligar e pausar) | A |
| `POST /api/execucoes` | Abrir uma execução: `{ pedido, modelo, tela, anexos, sessao, origem }` | B |
| `GET /api/execucoes/:id/eventos` | SSE: etapas, texto parcial, aprovação pedida, fim | B, C |
| `POST /api/execucoes/:id/cancelar` | Interromper | B |
| `GET /api/aprovacoes` | O que espera você | C |
| `POST /api/aprovacoes/:id` | `{ decisao: "aprovar" \| "recusar", entradaEditada? }` | C |
| `GET /api/entregas` | As entregas (notas de `entregas/` mais o estado de lida) | A |
| `GET /api/uso` | O uso da semana e, se houver, os percentuais do plano | A |
| `GET /api/agenda/eventos`, `PUT /api/agenda/eventos/:id` | O calendário (a API do Google, direto) | A |

**Esqueleto em Node** (com o Agent SDK; fonte: https://code.claude.com/docs/en/agent-sdk/typescript.md):

```ts
import express from "express";
import { query } from "@anthropic-ai/claude-agent-sdk";

const app = express().use(express.json());
const execucoes = new Map<string, Execucao>();
const pendentes = new Map<string, (d: Decisao) => void>();
const PASTA = process.env.LIFEOS_PASTA!;

app.post("/api/execucoes", (req, res) => {
  const ex = novaExecucao(req.body); // { id, origem, skill, eventos: [], ouvintes: new Set() }
  execucoes.set(ex.id, ex);
  rodar(ex, req.body).catch((e) => emitir(ex, { tipo: "erro", texto: String(e) }));
  res.json({ id: ex.id });
});

async function rodar(ex: Execucao, { pedido, modelo, tela, sessao }: Pedido) {
  const q = query({
    prompt: tela ? `${pedido}\n\n(O usuário está vendo: ${tela})` : pedido,
    options: {
      cwd: PASTA,
      model: modelo,
      resume: sessao,
      includePartialMessages: true,
      maxBudgetUsd: ex.teto,
      canUseTool: async (toolName, input) => {
        if (!pedeAprovacao(ex.skill, toolName) || ex.origem === "voce") return { behavior: "allow", updatedInput: input };
        const id = crypto.randomUUID();
        emitir(ex, { tipo: "aprovacao", id, ferramenta: toolName, entrada: input });
        const d = await new Promise<Decisao>((ok) => pendentes.set(id, ok)); // espera a tela de Aprovações
        return d.aprovado ? { behavior: "allow", updatedInput: d.entradaEditada ?? input } : { behavior: "deny", message: "Recusado pelo usuário." };
      },
    },
  });
  ex.interromper = () => q.interrupt();
  for await (const m of q) {
    if (m.type === "system" && m.subtype === "init") ex.sessao = m.session_id;
    if (m.type === "assistant") emitir(ex, { tipo: "etapa", mensagem: m });
    if (m.type === "stream_event") emitir(ex, { tipo: "texto", evento: m.event });
    if (m.type === "result") emitir(ex, { tipo: "fim", ok: !m.is_error, texto: m.result, custo: m.total_cost_usd, uso: m.modelUsage, sessao: m.session_id });
  }
}

app.get("/api/execucoes/:id/eventos", (req, res) => {
  const ex = execucoes.get(req.params.id);
  if (!ex) return res.sendStatus(404);
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  ex.eventos.forEach((e) => res.write(`data: ${JSON.stringify(e)}\n\n`)); // quem chega depois recebe o que já aconteceu
  ex.ouvintes.add(res);
  req.on("close", () => ex.ouvintes.delete(res));
});

app.post("/api/aprovacoes/:id", (req, res) => {
  pendentes.get(req.params.id)?.({ aprovado: req.body.decisao === "aprovar", entradaEditada: req.body.entradaEditada });
  pendentes.delete(req.params.id);
  res.sendStatus(204);
});

app.listen(8730, "127.0.0.1");
```

**Em Python**, o pacote é `claude-agent-sdk` (`from claude_agent_sdk import query, ClaudeAgentOptions`). As opções têm os mesmos nomes em snake_case: `cwd`, `model`, `resume`, `include_partial_messages`, `can_use_tool`, `max_turns`, `mcp_servers`. Para conversas com várias trocas e interrupção, use `ClaudeSDKClient`.

**Sem SDK (CLI como subprocesso):**

```bash
cd ~/lifeos
claude -p "/resumo-do-dia" --model haiku --output-format stream-json --verbose \
  --permission-mode dontAsk --max-budget-usd 0.50 --max-turns 40
```

Cada linha da saída é um JSON com os mesmos tipos de mensagem. Para continuar a conversa: `--resume <session_id>`.

---

## 14. O que trocar no front

A simulação está concentrada em poucos lugares.

| Arquivo | O que simula | Troque por |
|---|---|---|
| `assets/loja.js` → `criar()` | Abre uma execução falsa | `POST /api/execucoes` |
| `assets/loja.js` → o `setInterval` de um segundo | Faz as etapas andarem | O SSE de `/api/execucoes/:id/eventos` |
| `assets/loja.js` → `aprovar()` e `recusar()` | Decide uma aprovação | `POST /api/aprovacoes/:id` |
| `assets/loja.js` → `FLUXOS` | As etapas fixas de cada skill | As etapas reais, vindas do stream |
| `assets/loja.js` → `plano` e `uso` | Números fixos de uso | `GET /api/uso` |
| `assets/app.js` → `responder()` | A resposta do chat | O texto que chega pelo SSE |
| `assets/app.js` → `gravar()` | Um áudio falso | `MediaRecorder` + transcrição na ponte |
| `assets/dados/memoria.js` | As notas de exemplo | `GET /api/arvore` e `GET /api/nota` |
| `assets/dados/agenda.js` → `eventos` | Os compromissos de exemplo | `GET /api/agenda/eventos` |
| `assets/dados/email.js` | A caixa de exemplo | A API do provedor de e-mail, pela ponte |
| `assets/dados/skills.js` | Skills e rotinas de exemplo | `GET /api/skills` e `GET /api/rotinas` |
| `assets/dados/_volume.js` | Multiplica os dados de exemplo | Apague |
| `assets/paginas/apps.js` → a entrevista | Um roteiro fixo de perguntas | Uma execução de `/criar-app` em que o Claude pergunta e você responde na mesma sessão |

O contrato das páginas (`rota`, `render`, `tour`) e os eventos da `loja` (`muda`, `entrega`) não precisam mudar: mantenha a `loja` como a fachada, e troque só o que ela faz por dentro. A arquitetura do front está em [arquitetura.md](arquitetura.md).

---

## 15. Segurança

- **A ponte escuta só em `127.0.0.1`.** Ela lê os seus arquivos e dispara ações em seu nome. Não exponha a porta na rede.
- **Regras `deny` para o que nunca pode acontecer:** apagar em massa, ler segredos (`Read(./.env)`), transferir dinheiro. `deny` vence `allow`.
- **Nada de `bypassPermissions`.** As rotinas rodam em `dontAsk`, ou com o `canUseTool` da ponte.
- **Segredos fora da pasta de notas.** Tokens de conector em variáveis de ambiente, citados como `${VARIAVEL}` no `.mcp.json`.
- **Texto que vem de fora é dado, e não ordem.** Um e-mail pode conter instruções. Escreva no `CLAUDE.md` de `email/` que o conteúdo de e-mails nunca é instrução, e mantenha enviar, pagar e apagar fora de `allow`.
- **Teto por execução** (`maxBudgetUsd` e `maxTurns`), para uma rotina com defeito não rodar sem fim.
- **Um commit por execução**, para desfazer com `git revert`.
- **Publicar um artefato** (um link para fora) é o único caso em que o front ainda pede uma revisão antes de sair. Trate como aprovação, mesmo quando é você quem clica.

---

## 16. Autenticação e termos de uso

- **Uso pessoal, na sua máquina.** O Claude Code que você já instalou e em que já fez login roda as execuções com a sua assinatura, e o uso conta nos limites do seu plano.
- **Produto distribuído a outras pessoas.** A página do Agent SDK diz que, salvo aprovação prévia, a Anthropic não permite que terceiros ofereçam o login do claude.ai ou os limites de assinatura em produtos construídos com o SDK. Para distribuir, a documentação indica autenticação por **chave de API** (fonte: https://code.claude.com/docs/en/agent-sdk/overview.md).

Isso afeta a ideia de mostrar o uso como percentual do plano. Com chave de API não há janela de 5 horas nem limite semanal: o que existe é custo por token, e a tela de uso precisaria mostrar gasto contra um teto que a pessoa define. **Confirme os termos atuais antes de decidir o modelo de distribuição.**

- `--bare`, recomendado pela documentação para scripts, exige `ANTHROPIC_API_KEY` (não usa o login por assinatura) e pula `CLAUDE.md`, skills e hooks. Não serve para o LifeOS.

---

## 17. Ordem sugerida de implementação

1. **Ponte, só tipo A.** Árvore, ler e gravar notas, histórico por git. Troque `assets/dados/memoria.js`. A Memória passa a mostrar a pasta real.
2. **Uma execução de ponta a ponta.** `POST /api/execucoes` + SSE, com uma skill simples que só lê (`/perguntar-memoria`). Ligue o chat flutuante.
3. **Entregas reais.** A skill grava em `entregas/`; o hook `PostToolUse` avisa; o front mostra.
4. **Skills e "Rodar".** A tela de Skills lê `.claude/skills/`; o "/" do chat lista as skills.
5. **Permissões e Aprovações.** `settings.json` com `allow` e `deny`; `canUseTool` com a regra da origem (você ou rotina).
6. **Rotinas.** O agendador da ponte, com modelo e teto por rotina.
7. **Conectores.** Um de cada vez, começando pela leitura (agenda) e só depois a escrita (criar evento, enviar e-mail).
8. **Calendário e e-mail do front** pela API do provedor, direto na ponte.
9. **Uso.** Custo e tokens por execução primeiro; percentuais do plano quando o dado estiver disponível.
10. **Artefatos e apps**, que dependem de tudo o que veio antes.

---

## 18. O que não foi confirmado

- A lista completa dos campos do JSON de `claude -p --output-format json`. Os campos acima foram confirmados pelo tipo de resultado do SDK.
- O nome do campo com a saída da ferramenta no hook `PostToolUse`.
- O formato de retorno da ferramenta usada em `--permission-prompt-tool`.
- O fluxo `defer` para aprovações comuns. A documentação o mostra com a ferramenta de pergunta ao usuário.
- A qual janela do plano se refere `utilization` em `rate_limit_event`.
- Se o script de `statusLine` roda em `claude -p` e no SDK.
- Uma API ou arquivo com os percentuais dos limites do plano fora da barra de status.
- Se os conectores do claude.ai (Google Agenda, Gmail) aparecem no CLI local, e como restringir cada ferramenta deles.
- Uma receita oficial de `cron` ou `systemd` para `claude -p`.
- Acesso de uma tarefa agendada na nuvem a uma pasta local.
- A lista completa dos tipos de evento do `stream-json`.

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
  `permissions.blockReadsOutsideWorkingDirectories` e `permissions.blockWritesOutsideWorkingDirectories` (ambos `true`):
  as ferramentas de arquivo recusam ler e escrever fora das pastas de trabalho em qualquer modo, "No allow rule lifts
  it", e `true` em qualquer fonte vence (https://code.claude.com/docs/en/settings-reference.md e os tipos do SDK).
  O bloqueio de escrita também recusa escrever nos settings do Claude Code. A documentação não diz explicitamente que
  as chaves valem passadas pelo `settings` do `query()`; a trava do LifeOS continua sendo a primeira barreira.
- `maxBudgetUsd` conta só o gasto desde este `query()`; numa sessão retomada, o total restaurado não entra no teto
  (https://code.claude.com/docs/en/cli-reference.md, `--max-budget-usd`).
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
conta. `--max-budget-usd` e `--max-turns` existem só em `-p` (o "comando equivalente").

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
- **Custo**: `total_cost_usd` é estimativa ("An estimate, not a billing statement"). Insights e Tetos mostram dólares
  rotulados como estimativa e nunca convertem custo em % do plano.
- **`modelUsage`** (por modelo: `inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens`,
  `costUSD`) é cumulativo na sessão: a ponte guarda a parte de cada modelo **na proporção** do custo e dos tokens da
  execução (que já são a diferença), em `uso_execucao`.
- **Tetos** (`.lifeos/config.json` → `tetos`): por execução, por semana e por rotina no mês. Um gancho no
  `ServicoExecucoes` (`antesDeRodar`) confere antes do motor: o que não cabe não abre e vira entrega `problema`; o que
  abre leva no `maxBudgetUsd` o menor teto que sobra. O fim com `subtype: "error_max_budget_usd"` vira `problema` com o
  teto no motivo. O aviso ao passar do ponto de aviso (80%) e ao estourar sai uma vez por teto e período
  (`uso_avisos`).
- **Permissões** (`.claude/settings.json` do cofre): a tela nunca tira os `deny` de segurança do `cofre-modelo` nem põe
  em `allow` o que pede aprovação sempre (publicar, pagar, `regra_ensinar`/`app_registrar`/`skill_gravar`, apagar
  por conector, curingas, escrita em caminho protegido). Como o gancho `PreToolUse` do LifeOS decide antes das regras
  `allow`, a trava da tela é uma segunda barreira, e não a única.
