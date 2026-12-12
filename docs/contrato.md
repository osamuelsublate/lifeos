# Contrato de construção

Este documento é o combinado entre as frentes que constroem o LifeOS em paralelo. Quem pega uma frente lê isto
antes, e a especificação vem de [`prompt-projeto-real.md`](https://github.com/osamuelsublate/lifeos-prototype/blob/main/prompt-projeto-real.md)
do protótipo (lido pelo `gh api`, nunca clonado), com as decisões abaixo valendo por cima dele.

## 1. Decisões do usuário (28/11/2026)

| Tema | Decisão |
|---|---|
| Front | O código do protótipo, sem build e sem framework. **Trocado em 12/12/2026** (reestruturação, fase 7): a casca é React + TypeScript + Vite (`casca/`), com o kit `@lifeos/ui` (`ui/`). O `front/` saiu na onda 7.5. |
| Uso | Pessoal, com o login do Claude Code do próprio usuário. |
| Cofre | `~/lifeos`, novo. Sem adotar Obsidian. |
| Endereço | **Só `127.0.0.1`**. A ponte recusa `Host: localhost` (421). Links, OAuth, testes e o navegador usam `http://127.0.0.1:<porta>`. |
| Integrações | **Pelo Claude.** Google Agenda, Gmail, Telegram e outros são conectores do próprio Claude (`mcp__claude_ai_<servidor>__<ferramenta>`, carregados pelo Agent SDK com o login claude.ai). A ponte não tem cliente OAuth do Google. Ver §4. |
| Publicar artefato | Pelo Claude: a skill `/publicar-artefato` prepara o retrato e a revisão de privacidade e chama `mcp__lifeos__publicar_artefato`, que **sempre** para em Aprovações; aprovado, o handler da ponte roda `gh gist create` (secreto por padrão; nunca `--public`), por `execFile`, nunca pelo `Bash` do Claude. (A ferramenta `Artifact` do Claude Code vem desligada no Agent SDK.) |
| Telegram | Pelo plugin de canais do próprio Claude Code. O app não constrói integração própria. |
| Áudio do chat | Obrigatório na primeira versão. Transcrição local com Whisper (transformers.js na ponte). |
| Anexos | Arquivos no cofre, ligados ao objeto. |
| Pagamentos e compras | Só preparar e parar em Aprovações. |
| Licença | MIT. |
| Revisão | O usuário não revisa PRs. Agentes de teste e revisão rodam em loop até passar. |
| Apps (12/12/2026) | **Apps como plugins** ([`reestruturacao/spec.md`](reestruturacao/spec.md)): cada app é uma pasta em `~/lifeos-apps/<slug>/` com o contrato `lifeos-app.json`, tela e servidor, que o LifeOS sobe como um projeto do Docker Compose, com rede e banco próprios. Os apps de notas e de projeto saíram na onda 6.2. |
| Dados (12/12/2026) | Notas onde é nota (o cofre), banco onde é app (um por app); tarefas, hábitos e foco no SQLite do LifeOS. |

## 2. Peças e portas

- Ponte: `ponte/src/`. Fastify em `127.0.0.1:7730` (`LIFEOS_PORTA`); artefatos isolados em `127.0.0.1:7731`
  (`LIFEOS_PORTA_ARTEFATOS`), que é também o **portão dos apps plugin** (`/apps/<slug>/`, proxy reverso HTTP e
  WebSocket; [08-apps.md](08-apps.md)) e o alvo do túnel único do ngrok.
- Apps plugin: cada container publica a porta em `127.0.0.1`, numa porta **interna** da faixa 7800–7899
  (`LIFEOS_APPS_PORTAS_INTERNAS`), escolhida pelo LifeOS. Ninguém usa essas portas direto: a tela, o widget, "Abrir em
  nova aba", o `app_ver` e o túnel passam pelo portão. A API do LifeOS para os apps (`/_lifeos/v1/`) escuta na 7732
  (`LIFEOS_APPS_API_PORTA`), só no endereço do host na rede do Docker. A faixa 7740–7799 (`LIFEOS_APPS_PORTAS`, dos
  processos dos apps de projeto) saiu na onda 6.2.

| Porta | O quê |
|---|---|
| 7730 | a ponte (o app, a API, o SSE) |
| 7731 | os artefatos e o portão dos apps plugin (`/apps/<slug>/…`, e o kit em `/apps/_kit/`) |
| 7732 | a API do LifeOS para os apps (`/_lifeos/v1/`), só na rede do Docker |
| 7800–7899 | internas: a porta publicada de cada container de app plugin (atrás do portão) |

- **Portas de teste por frente** (nunca 7730, 7731 e 7732, que são as do usuário; 8730, 8765 e 8791 são de outros
  serviços; a faixa 7740–7799, dos apps de projeto que saíram na onda 6.2, continua fora dos testes; um teste que sobe
  container passa a sua própria `LIFEOS_APPS_PORTAS_INTERNAS`, fora de 7800–7899, a faixa dos containers da ponte de
  verdade):

| Frente | Portas |
|---|---|
| testes (e2e) | 8200–8209 (a ponte e os artefatos) |
| cofre | 9350–9359 |
| índice | 9360–9369 |
| execuções | 9370–9379 |
| motor-claude | 9380–9389 |
| agendador | 7800–7809 |
| domínio | 7810–7819 |
| semente | 7820–7829 |
| integrações | 7830–7839 |
| voz | 7840–7849 |
| front por área | 7850–7899 (10 por área, na ordem: casca, memória, agenda, diário/início, e-mail, entregas, claude, apps/config) |

- Ponte isolada para testar, sem tocar nas pastas do usuário:

```bash
LIFEOS_PORTA=77x0 LIFEOS_CONFIG=$(mktemp -d) LIFEOS_DADOS=$(mktemp -d) LIFEOS_COFRE=$(mktemp -d) LIFEOS_MOTOR=simulado LIFEOS_LOG=warn npm start
```

### 2.1 A API dos apps plugin

Na 7730, com o token (`ponte/src/api/apps*.ts`; detalhe em [08-apps.md](08-apps.md)):

| Rota | O quê |
|---|---|
| `GET /api/apps` | `{ apps, invalidos, docker }`: os apps de `<LIFEOS_APPS_PASTA>/*/lifeos-app.json`, com o estado vindo do Docker, e os em planejamento. |
| `GET /api/apps/:slug` · `PATCH /api/apps/:slug` | Um app; fixar no menu e mudar a ordem (`{ fixado?, posicao? }`). |
| `POST /api/apps/:slug/instalar` · `/ligar` · `/desligar` · `/reiniciar` · `/reconstruir` | O ciclo de vida (ligar, reiniciar e reconstruir voltam "ligando"). |
| `GET /api/apps/:slug/logs?linhas=&servico=` | `{ linhas, servicos }`, até 2000 linhas. |
| `GET\|PUT /api/apps/:slug/segredos` | Só os nomes e se estão preenchidos; o valor nunca volta. |
| `GET\|PUT /api/apps/:slug/permissoes` | O que o app pediu no contrato e o que a pessoa concedeu. |
| `GET\|POST /api/apps/:slug/internet` | As rotas públicas do app pelo túnel único (`{ ligar }`). |
| `GET /api/apps/:slug/plano` | O `plan/indice.md` de um app em planejamento. |
| `GET /api/apps/:slug/exportar?dados=1` | O `.zip` do app (com `dados=1`, o banco e os arquivos). |
| `POST /api/apps/importar` · `POST /api/apps/importar/:id/instalar` · `DELETE /api/apps/importar/:id` | Importar um `.zip`, uma pasta ou um endereço git: o resumo primeiro, instalar depois do ok. |

A mudança de estado chega pelo SSE `app` `{ slug, app }`. Na 7732, só para os containers, com a chave do app e
conforme as permissões (`ponte/src/apps/api-dos-apps.ts`): `GET /_lifeos/v1/`, `notas`, `notas/ler`, `agenda`,
`email`, `POST email/rascunhos`, `POST claude`, `POST avisos` e `POST memoria/avisar`.

## 3. Como uma frente se encaixa sem mexer no arquivo das outras

| Ponto | Como |
|---|---|
| Rotas | Um arquivo por grupo em `ponte/src/api/<grupo>.ts`, com `export default` uma `ModuloDeRotas`. O servidor carrega sozinho. Não edite `servidor.ts`. |
| Serviços entre módulos | Interfaces em `ponte/src/contrato/servicos.ts`. Registre a sua implementação em `ctx.servicos.set("<chave>", impl)` dentro do seu `api/<grupo>.ts`. Pegue a das outras com `servico<T>(ctx, "<chave>")`. Nos testes, use um dublê da interface. |
| Estado inicial | Contribua com a sua fatia de `GET /api/estado` com `registrarFatia(ctx, "<recurso>", f)` (`ponte/src/api/estado.ts`). |
| Mudanças ao vivo | `ctx.eventos.mudou({ recurso, id, op, dado })`. Na casca, a loja (`casca/src/loja.ts`) ouve o SSE e cada página se inscreve no recurso dela. |
| Banco | Migrações `ponte/src/db/migracoes/NNN-<nome>.sql`, na faixa da frente: 100 cofre/índice · 200 execuções · 300 agendador · 400 integrações · 500 uso/notificações · 600 apps/artefatos · 700 config/instalação. |
| Tipos e schemas | `ponte/src/contrato/` (notas, execução, aprovação, ações, serviços). Precisou mudar um contrato? Mude o mínimo e diga no relatório. |
| Formato de nota | `ponte/src/cofre/formato.ts` (`analisarNota`, `escreverNota`, `acharLigacoes`, `reescreverLigacoes`). |
| Casca | Cada área mexe só nas próprias páginas (`casca/src/paginas/<area>/`). `Casca.tsx`, `loja.ts`, `ponte.ts`, `rotas.ts`, o chat e o onboarding são da base; os componentes e os tokens vêm de `@lifeos/ui` (`ui/`, [guia-de-estilo.md](guia-de-estilo.md)). |
| Testes | Unidade e integração da ponte em `tests/ponte/<frente>-*.test.ts` (vitest, `app.inject`). Navegador em `tests/e2e/*.spec.ts`. Rode só os da sua frente durante o trabalho, e `npm test` inteiro antes de entregar. |

**A forma dos dados que a API devolve nasceu da que o protótipo já usava** (ex.: uma execução tem `id, titulo, fluxo,
gatilho, modelo, esforco, estado, inicio, fim, custo, tokens, arquivos, etapas[]`, como `montar()` em
`semente/fonte/loja.js`), e a casca em React segue a mesma. O evento SSE `entrega` leva a execução com o campo
`entrega` preenchido (`{ titulo, resumo, … }`).

## 4. Integrações pelo Claude

Detalhe em `ponte/src/contrato/acoes.ts`. Em resumo:

- **Ler** (agenda, caixa): uma rotina leve (`/espelhar-agenda`, `/espelhar-email`, modelo haiku) que o Claude roda ao
  abrir a tela e de tempos em tempos, e grava o espelho no cofre (`agenda/`, `email/`). O app mostra o espelho.
- **Agir** (arrastar evento, arquivar e-mail, enviar por clique): tela otimista → `POST /api/acoes` → fila no SQLite →
  lote depois de 2 s → uma execução curta `/aplicar-acoes` (origem `voce`, haiku, teto baixo) que usa as ferramentas do
  conector e confirma cada ação com `mcp__lifeos__acao_resultado` → falha desfaz na tela.
- **Agir pelo Claude** (rotinas, skills): ferramentas do conector direto, com as colunas de permissão. Criar, mover ou
  enviar é "pede aprovação" para rotina e tarefa.
- Os nomes exatos das ferramentas do conector vêm do `system/init` (`tools`). A ponte guarda a lista descoberta e
  Configurações → Conectores mostra o estado.
- **Demonstração**: sem conector, a agenda `local` "Demonstração" e uma caixa falsa servida pela ponte.
- Esta é a exceção registrada à regra "tipo A nunca chama o modelo": para integrações, a ação é A na tela e B por baixo.

## 5. Segurança do Claude (revisão de 28/11)

- **Trava de caminho** em `contrato/aprovacao.ts` (`decidirCom`): ferramenta de arquivo fora do cofre é negada numa
  sugestão, rotina ou tarefa (num pedido seu, vale em qualquer pasta desde 11/12/2026, para construir apps); escrita em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/settings*.json`, `.mcp.json` e em qualquer
  `CLAUDE.md` é negada; leitura de `.env*` é negada. O motor passa `entrada` e `{ raizDoCofre }`, e resolve links
  simbólicos (`realpath`) antes de chamar.
- **O terminal** (desde 11/12/2026; é com ele que o `/construir-app` e o `/subir-app` trabalham na pasta do app): `Bash` roda sem perguntar num pedido seu e para
  em Aprovações numa sugestão, rotina ou tarefa; depois de a conversa ler um conector (a web não conta; o espelho dele
  no cofre conta), o `Bash`, a leitura e a escrita fora do cofre, `app_subir`, `app_alterar` e `app_tunel` param em Aprovações
  mesmo num pedido seu (`leuDeConector`, guardada por sessão). O
  que o próprio LifeOS faz por comando (git do cofre, gist) continua ferramenta da ponte, por `execFile`.
- Regras com argumento (`Edit(/diario/**)`) casam pelo argumento.
- Rotinas novas só por `mcp__lifeos__rotina_criar` (a ponte força `ligada: false` e confere as colunas). Regras
  ensinadas (`email/CLAUDE.md` e afins) só por `mcp__lifeos__regra_ensinar` (pede aprovação numa rotina). Um app
  novo nasce fora do cofre, por `mcp__lifeos__app_novo` (a entrevista do `/spec-plan`). Skills (o `.claude/` é protegido inteiro)
  só por `mcp__lifeos__skill_gravar`, que confere o cabeçalho (`name`, `description`, sem `model`/`effort`/`hooks`) e
  aceita em `allowed-tools` só a lista branca (`motor/claude/lista-branca.ts`). `regra_ensinar` e
  `skill_gravar` nunca ficam livres por coluna (`NUNCA_LIVRES`): numa rotina ou tarefa, param em Aprovações.
- Ferramentas de apagar dos conectores (`ehFerramentaDeApagar`) vão em `disallowedTools` das execuções de rotina,
  tarefa e espelho. Num pedido da pessoa (`voce`), ficam, e `decidirNaExecucao` as manda para Aprovações (veredito
  `esperar`, mesmo em Livre); só o lote `/aplicar-acoes` que leva uma ação de apagar da pessoa libera.
- `mcp__lifeos__lixeira` com `tipo: pasta` espera aprovação depois que a execução usou uma ferramenta que traz
  conteúdo de fora (`trazConteudoDeFora`: um MCP que não é o `lifeos`, `WebFetch`, `WebSearch`; o gancho `PreToolUse`
  marca `ExecucaoEmCurso.leuDeFora`). Numa `sugestao`, as `NUNCA_LIVRES` esperam.
- A ferramenta `lixeira` (nota, pasta) passa pela mesma conferência da rota `/api/excluir` (`conferirMexer`, em
  `cofre/cofre.ts`): `entrada/`, `ideias/` e todo `CLAUDE.md` não saem.
- O lote `/aplicar-acoes` restringe com `extra.ferramentas` (a opção `tools`), e não com `allowedTools`.
- Skills de manutenção (`SKILLS_DE_MANUTENCAO`) não viram entrega.
- Publicar exige o `html` revisado na entrada; a licença é do hash dele (com o slug). Despublicar não é do Claude: é
  ação tipo A da tela, `POST /api/artefatos/:slug/despublicar`, e apaga só os gists que a ponte criou (tabela
  `publicacoes`, migração 210).

## 6. Regras de trabalho de toda frente

- Português do Brasil em tudo: interface, skills, commits, docs. Identificadores seguem o protótipo.
- Commits pequenos, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. O pre-commit de segredos
  (`.githooks/pre-commit`) não pode ser pulado. O repositório é **público**: nada de dado pessoal.
- Teste que falha é corrigido ou relatado com a saída. Nunca desligado para passar.
- Nenhum teste gasta dinheiro: o motor dos testes é o `simulado`. O `MotorClaude` real só roda com `LIFEOS_TESTE_REAL=1`.
- Fato do Agent SDK se confere na documentação (https://code.claude.com/docs/en/agent-sdk/), com a data, em
  `docs/integracao-com-o-claude.md`.
- Relatório final da frente: o que funciona, os testes (quantos passaram, a saída do que falhou), o que ficou de fora,
  os contratos que mudou, a branch e o último commit.
