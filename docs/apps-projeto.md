# Apps de projeto (vibe coding)

Decisão de 11/12/2026, depois do app Criativos: o app de notas com vista (`docs/apps-vista.md`) não dá conta de um app
web de verdade (backend, banco, baixar vídeo, ffmpeg, transcrição, endpoint de API para uma automação). O usuário quer
que **o Claude do chat flutuante construa qualquer app web**, sem barreira, e o LifeOS mostre e mantenha esse app no ar.

Escolhas do usuário (11/12): **terminal livre em tudo** e **túnel pelo ngrok**.

Os apps de notas (com ou sem vista) continuam como estão. Um app de projeto é um app com o bloco `projeto:` no
manifesto.

## O que é um app de projeto

- **Uma pasta de código** fora do cofre: por padrão `~/lifeos-apps/<slug>/` (configurável por `LIFEOS_APPS_PASTA`;
  nos testes, uma pasta temporária). Pode também ser uma pasta que já existe (um projeto da pessoa, como
  `~/projects/content-modeling`): o app roda o projeto **no lugar**, sem copiar.
- **Processos** que a ponte liga, vigia e desliga (backend, front, worker), cada um com o seu comando.
- **A tela** é o próprio app web, num iframe, na página do app em Apps. O widget do Início pode ser uma rota do app.
- **Túnel** opcional pelo ngrok, para um processo receber pedidos da internet (a automação da pessoa).
- O Claude constrói e ajusta o app **com terminal** (Bash), lendo e escrevendo em qualquer pasta, e confere o resultado
  com o print (`mcp__lifeos__app_ver`) e os logs.

## O manifesto

`.lifeos/apps/<slug>/app.yaml`, como hoje (entra por `mcp__lifeos__app_registrar`), com o bloco novo:

```yaml
projeto:
  pasta: /home/dev/lifeos-apps/criativos   # absoluta; padrão: <LIFEOS_APPS_PASTA>/<slug>
  processos:                                # 1 a 6
    - nome: web                             # ^[a-z][a-z0-9-]{0,19}$, único no app
      comando: npm run dev -- --port $PORT --host 127.0.0.1
      porta: auto                           # auto (padrão) ou um número fixo (1024–65535)
      principal: true                       # o que a tela mostra (exatamente um; padrão: o primeiro)
      caminho: /                            # a rota que a tela abre (padrão /)
      saude: /                              # rota que responde quando o processo está pronto (opcional)
    - nome: api
      comando: uv run uvicorn app.main:app --host 127.0.0.1 --port $PORT
  ligar_sozinho: true                       # liga quando a ponte sobe (padrão true)
  widget: /widget                           # rota do principal para o widget do Início (opcional)
  tunel:                                    # opcional
    processo: api                           # qual processo vai para a internet
    dominio: meu-dominio.ngrok-free.app     # o domínio fixo do ngrok (opcional; sem ele, URL aleatória)
```

`tela:` (blocos) e `vista` podem faltar num app de projeto. `pasta:` (a pasta de notas do cofre) continua opcional e
existe se o app também guarda notas.

## Os processos (a ponte é o supervisor)

`ponte/src/apps/processos.ts`.

- Cada processo roda com `bash -lc "<comando>"` no diretório `projeto.pasta`, num grupo de processos próprio
  (`detached`), e é desligado matando o grupo (SIGTERM, depois de 5 s SIGKILL). Quando a ponte sai, desliga todos.
- **Portas**: `auto` pega uma livre na faixa **7740–7799** e guarda a escolha em
  `~/.local/share/lifeos/apps-portas.json` (a mesma porta depois de reiniciar, se estiver livre). Porta fixa é usada
  como está; se estiver ocupada por outro programa, o processo fica em `erro` com o motivo.
- **Ambiente** de cada processo: o da ponte, mais `PORT`, `HOST=127.0.0.1`, `LIFEOS_APP=<slug>`,
  `LIFEOS_COFRE=<raiz do cofre>` e `PORTA_<NOME>` de **todos** os processos do app (nome em maiúsculas, `-` → `_`),
  para o front achar a API.
- **Estados**: `desligado` → `ligando` → `ligado` (a porta aceita conexão, ou `saude` responde < 500) → `erro` (saiu,
  ou não ficou pronto em 120 s). Saiu sozinho depois de `ligado`: religa com espera crescente (2 s, 4 s, 8 s… até
  60 s); 5 quedas em 10 min → `erro` e para de tentar.
- **Logs**: as últimas 2000 linhas por processo em memória e em `~/.local/share/lifeos/apps-logs/<slug>/<nome>.log`
  (girando em 5 MB).
- `ligar_sozinho: true` → liga quando a ponte sobe. Registrar o app de novo (um ajuste) reinicia os processos que
  mudaram.

## A API (ponte, origem do LifeOS)

- `GET /api/apps` e `GET /api/apps/<slug>`: o app ganha `projeto` (ou `null`):

  ```json
  {
    "pasta": "/home/dev/lifeos-apps/criativos",
    "url": "http://127.0.0.1:7741/",
    "widget_url": "http://127.0.0.1:7741/widget",
    "processos": [
      { "nome": "web", "porta": 7741, "principal": true, "estado": "ligado", "pid": 1234, "desde": "…", "erro": null, "url": "http://127.0.0.1:7741/" }
    ],
    "tunel": { "processo": "api", "estado": "desligado|ligando|ligado|erro", "url": null, "erro": null },
    "ngrok": { "instalado": true, "autenticado": true }
  }
  ```
- `POST /api/apps/<slug>/projeto/ligar` · `/desligar` · `/reiniciar` — corpo opcional `{ "processo": "api" }`; devolve
  o `projeto`.
- `GET /api/apps/<slug>/projeto/logs?processo=<nome>&linhas=200` → `{ "linhas": [{ "t", "processo", "fluxo": "out|err", "texto" }] }`.
- `POST /api/apps/<slug>/projeto/tunel` `{ "ligar": true|false }` → o `projeto`.
- SSE `app-projeto` `{ slug, projeto }` a cada mudança de estado (processo ou túnel).

## O túnel (ngrok)

`ponte/src/apps/tunel.ts`.

- Instalado = `ngrok` no PATH (ou `LIFEOS_NGROK`, o caminho do binário; nos testes, um ngrok de mentira).
  Autenticado = `ngrok config check` passa e o arquivo de configuração tem `authtoken`. A **pessoa** instala e cola o
  authtoken (`ngrok config add-authtoken …`); o LifeOS nunca pede nem guarda o token.
- Ligar: `ngrok http 127.0.0.1:<porta> --log stdout --log-format json` (com `--url https://<dominio>` se houver
  `dominio`), e a URL pública sai do log (`"url":"https://…"`). Erro do ngrok (por exemplo, o plano grátis só permite
  uma sessão) → `erro` com a mensagem dele. Desligar = matar o processo. O túnel **não** liga sozinho quando a ponte
  sobe: só por clique na tela ou pela ferramenta.
- A proteção do endpoint é do app (uma chave no cabeçalho, guardada no `.env` do projeto). A skill sempre cria essa
  chave quando expõe um endpoint.

## A tela (front)

- **Apps › <app de projeto>**: uma barra com o estado (um ponto por processo), **Ligar / Desligar / Reiniciar**,
  **Abrir em nova aba**, **Logs** (gaveta com as linhas ao vivo, por processo) e **Internet** (liga o túnel e mostra a
  URL pública com "copiar"; sem ngrok, explica como instalar e autenticar, com os comandos). Embaixo, o iframe com
  `projeto.url`, ocupando a altura toda:
  `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"`. A porta é outra,
  então a origem é outra: o app não vê o token nem os cookies do LifeOS. Desligado: um estado vazio com **Ligar**.
- **Ajustar com o Claude** continua: abre o chat com "Ajustar o app <nome>: …".
- **Início**: com `widget`, o widget é um iframe de `widget_url`; sem ele, um cartão com o estado e o botão de abrir.
- **Apps (lista)**: o app de projeto mostra o ponto de estado.
- A CSP do LifeOS passa a deixar `frame-src` também para as portas dos apps de projeto em `127.0.0.1` (a faixa das
  automáticas e as fixas dos manifestos; ver "Como a ponte fez").

## O Claude com terminal

Escolha do usuário: **livre em tudo**. Mudanças na regra de aprovação (`ponte/src/contrato/aprovacao.ts`,
`ponte/src/motor/claude/trava.ts`, `ponte/src/config/permissoes.ts`):

- `Bash`, `BashOutput` e `KillShell` saem de `SEMPRE_NEGADAS` e de `DENY_DE_SEGURANCA`. Num pedido seu
  (`origem: voce`), **liberam sem perguntar**. Numa sugestão, rotina ou tarefa, **param em Aprovações**.
- **Arquivos fora do cofre**: num pedido seu, `Read`, `Write`, `Edit`, `Grep` e `Glob` funcionam em qualquer pasta
  (`blockReadsOutsideWorkingDirectories` e `blockWritesOutsideWorkingDirectories` desligados nessa execução). Dentro do
  cofre, os caminhos protegidos (`.lifeos/`, `.claude/`, `CLAUDE.md`…) continuam entrando só pelas ferramentas da
  ponte. Numa sugestão, rotina ou tarefa, a trava de caminho continua como antes.
- **A única trava que fica, contra a injeção**: depois que a execução leu algo de um **conector** (e-mail, agenda,
  qualquer MCP que não seja o `lifeos`), o `Bash`, a escrita **e a leitura** fora do cofre **param em Aprovações**,
  mesmo num pedido seu, nesta mensagem e nas seguintes da mesma conversa. A web (`WebFetch`, `WebSearch`) não conta,
  para o Claude poder ler documentação enquanto programa.
- Na migração, a ponte tira `"Bash"` do `deny` do `.claude/settings.json` do cofre (o `deny` do settings ganha do
  `canUseTool`).
- O texto que a ponte junta ao prompt do sistema deixa de dizer que não há terminal.

## As ferramentas da ponte

- `mcp__lifeos__app_registrar`: aceita o bloco `projeto` no manifesto (valida como acima; a pasta precisa existir).
  Registrar liga os processos se `ligar_sozinho` e reinicia os que mudaram.
- `mcp__lifeos__app_projeto` `{ slug, acao: "estado" | "ligar" | "desligar" | "reiniciar" | "logs", processo?, linhas? }`
  — livre (só mexe nos processos do app). `logs` devolve as últimas linhas (padrão 120).
- `mcp__lifeos__app_tunel` `{ slug, ligar: boolean }` — liga ou desliga o túnel; devolve a URL pública. Em
  `NUNCA_LIVRES` (num pedido seu, liberada; numa rotina, para em Aprovações).
- `mcp__lifeos__app_ver` `{ slug, tela: "vista" | "widget" | "projeto", caminho?, tema? }` — com `projeto`, o print do
  app no ar (1280 px de largura) e os erros do console, para o Claude conferir o que construiu.

## A skill

`/criar-app` decide o tipo: **notas** (só guardar e mostrar notas do cofre) ou **projeto** (qualquer coisa além disso:
backend, banco, processamento, endpoint, ou trazer um projeto que já existe). O app de projeto segue o ciclo do vibe
coding: entender o pedido, planejar, criar a pasta e o código, instalar, registrar, ligar, ver o print e os logs,
corrigir até funcionar, e entregar.

## Como a ponte fez (11/12/2026)

O que a ponte implementou e os pontos em que precisou fixar ou ajustar o contrato acima:

- **Manifesto** (`ponte/src/motor/claude/manifesto.ts`, `ProjetoDoManifesto`): num app de projeto, `pasta` (de notas),
  `skill` e `tela` podem faltar. O bloco `projeto` é estrito (chave desconhecida é recusada) e normalizado ao gravar:
  `porta: auto`, `caminho: /`, `ligar_sozinho: true` e `principal` em todos os processos. `projeto.pasta` aceita `~/`;
  sem ela, a pasta é `<LIFEOS_APPS_PASTA>/<slug>`, resolvida na hora (não é escrita no manifesto). O registro confere
  que a pasta existe, é uma pasta e fica **fora do cofre**, e que uma porta fixa não é a da ponte nem a dos artefatos.
- **Portas**: a faixa é configurável por `LIFEOS_APPS_PORTAS` (padrão `7740-7799`; os testes usam outra). A porta
  guardada de um processo que não está rodando pode ir para outro quando a faixa acaba; excluir o app (ou tirar um
  processo do manifesto) esquece as portas dele.
- **API**: `projeto.url`, `projeto.widget_url` e `processos[].url` só vêm quando o processo (o principal, nas duas
  primeiras) está `ligado`; `processos[].porta` vem sempre que é conhecida. Além do contrato, `projeto.ligar_sozinho` e
  `processos[].caminho`. `projeto.ngrok` vem sempre. `desde` muda a cada troca de estado (também a cada religar).
  Erros no formato da ponte (`{ erro: { codigo, mensagem } }`): processo que não existe → 400 `invalido`; app que não
  é de projeto → 409 `sem_projeto`; túnel num app sem `tunel` → 409 `sem_tunel`; app que não existe → 404.
  Ligar o túnel liga antes o processo do túnel, se ele está desligado. Desligar o processo do túnel desliga o túnel.
  A detecção do ngrok (instalado, autenticado) fica guardada por 30 s; `GET /api/apps/<slug>?conferir=1` detecta de
  novo na hora (é o que o **Conferir de novo** do painel Internet pede, depois que a pessoa instala ou autentica).
- **SSE** `app-projeto` `{ slug, projeto }`: várias mudanças no mesmo instante saem num evento só.
- **Logs**: as linhas vêm sem os códigos de cor (ANSI). O supervisor escreve linhas próprias no log, começando por
  `[lifeos]` (ligando, pronto, saiu, caiu).
- **Religar depois de uma queda** volta para a **mesma porta** (o `PORTA_<NOME>` que os outros processos receberam ao
  ligar continua valendo). O erro de quem saiu antes de ficar pronto traz a linha do stderr com cara de erro daquela
  tentativa (`Error: …`, `ModuleNotFoundError: …`), não o rodapé `Node.js v…` do node.
- **Ferramentas**: `app_projeto` com `ligar`/`reiniciar` espera até 45 s o processo sair de `ligando` e devolve o estado
  (com as últimas linhas de quem ficou em `erro`); `app_registrar` de um app de projeto faz o mesmo depois de ligar.
- **O terminal**: o "pedido seu" livre (`terminalLivre`, `ponte/src/motor/claude/trava.ts`) é `origem: voce` **fora**
  das execuções que a ponte abre como `voce` com a lista de ferramentas ou a escrita fechadas (o lote `/aplicar-acoes`,
  os espelhos) e das skills de manutenção: essas continuam sem terminal e dentro do cofre.
- **A trava contra a injeção** também segura, depois de ler um conector, `mcp__lifeos__app_registrar` e
  `mcp__lifeos__app_tunel` (registrar um app liga um comando; o túnel põe um processo na internet), além do `Bash` e
  da leitura e da escrita fora do cofre. Ler o espelho de um conector no cofre (`email/espelho/`, `email/triagem-*`,
  `email/rascunhos/`, `agenda/espelho/`; um `Read` ou `Grep` que aponta para eles, pelo caminho ou pelo `glob`, ou um
  `Grep` em `email/` ou `agenda/`) conta como ler o conector, e os recursos de MCP também; um `Grep` no cofre inteiro,
  não. A marca é da sessão
  do Claude: a mensagem seguinte da mesma conversa (`resume`) herda (revisão de 11/12).
- **CSP**: `frame-src` lista a origem dos artefatos e só as portas dos apps de projeto (a faixa `LIFEOS_APPS_PORTAS` e
  as portas fixas dos manifestos), calculadas a cada pedido do `index.html`; nunca `127.0.0.1:*`. Um app novo com
  porta fixa fora da faixa só entra no iframe depois de recarregar a página.
- **Supervisor** (revisão de 11/12): uma operação por app de cada vez (ligar, desligar, reiniciar, configurar,
  remover, religar), e desligar ou remover no meio de um ligar vale; religar fica na mesma porta; numa queda, o grupo
  inteiro morre antes de religar; os grupos vivos ficam em `<dados>/apps-pgids.json` e a subida mata os que uma ponte
  anterior deixou (só se o processo ainda é o mesmo); o fechar da ponte começa a desligar os processos já no
  `preClose`. Uma porta fixa de um app nunca vai para um `auto`. Quando a porta de um processo muda de verdade (a
  guardada foi tomada por outro programa), os irmãos que estão rodando reiniciam com o `PORTA_<NOME>` novo. O `pid` é
  o do `bash -lc`: se alguém mata só ele, o grupo inteiro morre antes de religar (o filho não fica segurando a porta). O manifesto relido do disco passa pela mesma
  conferência do registro (`projeto_invalido`, 409), e `GET /api/apps` não liga nem configura nada.
- **Túnel**: um `ligar` por app de cada vez; `desligar` no meio de um `ligar` vence (o ngrok aberto morre); trocar a
  porta ou o domínio mata o ngrok de antes.
- **Migração do settings**: além de tirar `"Bash"` do `deny`, a ponte tira `blockReadsOutsideWorkingDirectories` e
  `blockWritesOutsideWorkingDirectories` do `permissions` do `.claude/settings.json` do cofre (e o `cofre-modelo` não
  as traz mais): `true` em qualquer fonte vence, e com elas no cofre um pedido seu não leria nem escreveria fora dele.
  A ponte passa as duas por execução, no `settings` do `query()`: `true` em tudo que não é um pedido seu.
- O `Bash` continua fora de `allow` (Configurações → Permissões), do `allowed-tools` que o Claude grava numa skill e
  das colunas de uma rotina: quem decide é o gancho da ponte, que libera num pedido seu e para no resto.
