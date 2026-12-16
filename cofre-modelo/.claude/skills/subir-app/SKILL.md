---
name: subir-app
description: 'Sobe um app plugin do LifeOS: lê o contrato (lifeos-app.json), as dependências e o spec/arquitetura.md, decide se é simples (um container) ou guarda-chuva (worker, redis, postgres), ajusta o contrato, gera ou ajusta o infra/ pelo LifeOS, sobe, confere a saúde, o print e os logs e corrige até subir (no máximo 3 rodadas). Também traz um projeto que já existe em outra pasta para o LifeOS (copia para a pasta dos apps, escreve o contrato e adapta às variáveis do LifeOS, sem mexer no original). Use quando a pessoa digitar /subir-app <app>, pedir "sobe o app…", "sobe de novo", "põe este projeto no LifeOS", ao fim de cada onda do /construir-app, ou depois de importar um app.'
argument-hint: '<app> ou <pasta de um projeto que já existe>'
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

# /subir-app

Você põe um app no ar pelo LifeOS e entrega o endereço. O app mora em `<pasta dos apps>/<slug>/` (a pasta dos apps é
`$LIFEOS_APPS_PASTA`; sem ela, `~/lifeos-apps`), com o contrato `lifeos-app.json`. Quem fala com o Docker é o LifeOS:
você avalia o app, deixa o contrato certo, chama `mcp__lifeos__app_subir` e lê o que ela devolve. A pessoa não
instala nem inicia nada, e nunca vê porta: o app fica atrás do portão, em `http://127.0.0.1:7731/apps/<slug>/`.

## Lê

- `<pasta do app>/lifeos-app.json` (o contrato: `tela`, `servidor`, `dados`, `servicos`, `segredos`, `infra`)
- as dependências do app: `package.json` (e `package-lock.json`), `pyproject.toml` (e `uv.lock`) ou
  `requirements.txt`, na raiz, em `servidor/` e em `tela/`
- `<pasta do app>/spec/arquitetura.md`, se houver (simples ou guarda-chuva, o banco, o worker, as ferramentas)
- o `infra/` do app, se houver (`compose.yaml` e Dockerfiles; a primeira linha diz se foi "Gerado pelo LifeOS")
- o código do servidor (onde lê a porta, o prefixo, o banco e as pastas) e a configuração do build da tela
- os modelos de app do LifeOS, em `$LIFEOS_MODELOS` (`app-react/`, `app-python/`, `app-guarda-chuva/`, `_cliente/`),
  para comparar
- num projeto que já existe: a pasta de origem, só para ler (nunca escreva nela)
- os dados do app, só para conferir: `mcp__lifeos__app_esquema` e `mcp__lifeos__app_consultar`

## Escreve

- na pasta do app (fora do cofre): o `lifeos-app.json`, o `infra/` (pela ponte, com `mcp__lifeos__app_subir`; à mão
  só quando o gerado não serve), as adaptações no código para as variáveis do LifeOS e o `README.md`
- num projeto que já existe: a cópia em `<pasta do app>/` (o terminal), com git próprio; o original fica intocado
- o commit no git do app (o terminal, `git -C <pasta do app>`); nunca `git push`
- a subida do app no Docker: só por `mcp__lifeos__app_subir`, a ponte sobe
- a entrega: por `mcp__lifeos__entregar`, a ponte grava

Nada no cofre: nem nota, nem `CLAUDE.md`. `spec/` e `plan/` não mudam aqui.

## Ao iniciar

1. Ache o app. O pedido (`$ARGUMENTS`) traz o slug, o nome ("plantas", "Plantas") ou um caminho de pasta.
   - Um slug ou nome com pasta em `<pasta dos apps>/` e `lifeos-app.json`: é um app do LifeOS. Siga em "Passos".
   - Um caminho fora da pasta dos apps (ou "este projeto em ~/projetos/x"): é um **projeto que já existe**. Faça
     antes a seção "Projeto que já existe" e depois siga em "Passos".
   - Sem nada no pedido: liste as pastas de `<pasta dos apps>/` com `lifeos-app.json` e pergunte com opções
     (AskUserQuestion) qual subir.
2. Vindo do `/construir-app`, o app e a onda já estão claros: só suba e confira (passos 4 a 6) e devolva o resultado
   a ele, sem entregar à parte.
3. Crie a lista de tarefas da sessão (TodoWrite): avaliar, ajustar o contrato, gerar o `infra/`, subir, conferir.

## Projeto que já existe

Para trazer um projeto de outra pasta (ex.: um app em Python com FastAPI, uma tela em Vite e um worker com ffmpeg).
**O original nunca muda**: você só lê a pasta de origem; tudo acontece na cópia.

1. **Escolha o slug** (minúsculas, números e hífens, do nome do projeto) e confira que `<pasta dos apps>/<slug>/` não
   existe e que nenhum app da lista de Apps usa o slug (um app plugin com o slug de um app que já existe fica de fora
   da lista, como inválido). Se existe, pergunte outro nome (ou, se é a versão nova do mesmo app, suba como
   `<slug>-novo`, confira e só então a pessoa desliga e tira o antigo).
2. **Copie** para `<pasta dos apps>/<slug>/`, sem o que se refaz, é dado ou é segredo. Antes, veja o tamanho das
   pastas da origem (`du -sh <origem>/* <origem>/*/*`): banco, vídeos, uploads e logs não vêm na cópia (ficam para
   "Trazer os dados"), mesmo quando o nome da pasta não está na lista abaixo (ex.: `storage/`, `data/`, `media/`).
   O `.gitignore` do projeto já costuma listar essas pastas: o `--filter` o respeita.
   `rsync -a --filter=':- .gitignore' --include .env.example --exclude .git --exclude node_modules --exclude .venv --exclude venv --exclude __pycache__ --exclude dist --exclude build --exclude '.env*' --exclude '*.db' --exclude '*.sqlite*' [--exclude <pasta de dados>] <origem>/ <pasta do app>/`
   (sem `rsync`, `cp -a` e apague a mesma lista na cópia). Confira o tamanho da cópia (`du -sh`: o código costuma
   ter poucos MB). Depois `git -C <pasta do app> init -q` e um primeiro commit com a cópia como veio (fica fácil ver
   o que foi adaptado). Nunca `mv`, nunca `rm` na origem.
3. **Arrume nas pastas do LifeOS**, só se precisar e sem reescrever o app: o servidor em `servidor/` (a entrada é
   `servidor/main.py` com `app` ASGI, ou `servidor/index.mjs`), a tela em `tela/`, as dependências do servidor na
   raiz (`pyproject.toml` ou `requirements.txt`; `package.json`), que é onde a imagem gerada instala. Se o projeto já
   tem outra arrumação que funciona, prefira apontar o contrato para ela (`servidor.entrada`, `tela.pasta`) a mover
   arquivos: num projeto com `backend/` e `frontend/`, basta uma entrada fina em `servidor/main.py` que põe
   `backend/` no `sys.path` e importa o app de lá, e o `pyproject.toml` (com o `uv.lock` e o `.python-version`) indo
   para a raiz. Bibliotecas de GPU (`nvidia-*`, CUDA) saem das dependências: o container não tem GPU (a transcrição,
   por exemplo, roda na CPU); depois refaça o lock (`uv lock` na pasta do app).
4. **Escreva o `lifeos-app.json`** (contrato 1): `slug` igual ao nome da pasta, `nome`, `descricao`, `icone`,
   `versao`, `tela`, `servidor` (`runtime` e `entrada`), `dados`, `servicos`, `segredos` (as variáveis do `.env` do
   original que são chave, senha ou token, como `[{ "nome": "CHAVE_DO_TEMPO", "descricao": "A chave da API do
   tempo" }]`: só o nome e o que é, nunca o valor), `permissoes` (vazio, se o app não usa nada do
   LifeOS). Nada de porta, comando ou caminho absoluto: o validador recusa, com o motivo.
5. **Adapte às variáveis do LifeOS**, mexendo o mínimo:
   - a porta: o servidor escuta em `0.0.0.0` na porta de `PORT` (8080 no container);
   - o prefixo: tudo embaixo de `LIFEOS_BASE` (`/apps/<slug>/`): as rotas da API em `<base>api/…`, a tela servida em
     `<base>`, os arquivos estáticos e as chamadas da tela relativas a ele (no Vite, `base` = `LIFEOS_BASE` no build,
     ou `"./"`; chamadas com `import.meta.env.BASE_URL + "api/…"`), nunca `/api` cravado;
   - o banco: o SQLite em `LIFEOS_DB` (`/dados/app.db`), com as tabelas em `servidor/migracoes/001-inicial.sql` (o
     LifeOS aplica antes de subir, uma vez cada); um `create_all` ou `CREATE TABLE` do próprio app passa a
     `IF NOT EXISTS`. Postgres: `DATABASE_URL`, que o LifeOS dá;
   - os arquivos (uploads, vídeos gerados): em `LIFEOS_ARQUIVOS` (`/arquivos`), nunca numa pasta do código;
   - a fila: `REDIS_URL`, que o LifeOS dá quando há um serviço `redis`;
   - o prefixo num servidor que já tem as rotas em `/api` (FastAPI, Express): em vez de mudar as rotas, envolva o app
     num tratador que tira o `LIFEOS_BASE` do caminho (e o guarda em `root_path`) e sirva a tela pelo mesmo servidor,
     com o `index.html` para as rotas da tela (`BrowserRouter` com `basename` = `import.meta.env.BASE_URL`). Procure
     também caminhos que a API devolve com `/api/…` cravado (a imagem de um item, um vídeo) e que a tela usa como
     estão: eles precisam do prefixo;
   - a chave de escrita do próprio app (uma `API_KEY` que protege as rotas que gravam, e que o servidor da tela
     acrescentava): no LifeOS ela não é preciso, porque pela internet o portão só deixa passar as `rotas.publicas` e
     o resto só chega de `127.0.0.1`. Desligue a conferência quando `LIFEOS_APP` existe (fora do LifeOS o projeto
     continua igual) e não a declare em `segredos`. A rota que a automação da pessoa chamava de fora vira
     `rotas.publicas` e confere a chave do LifeOS: `X-API-Key` igual a `LIFEOS_CHAVE_PUBLICA`;
   - uma fila dentro do processo (uma thread que processa um item por vez): no guarda-chuva, o trabalho vai para o
     serviço `worker` (outra entrada do mesmo código), e a fila passa a ser o banco (o worker procura os itens
     pendentes) ou o `redis`. O que o app fazia ao ligar com o que ficou pela metade (marcar como interrompido)
     passa para o worker: o app que reinicia não pode marcar o trabalho que o worker está fazendo;
   - uma ferramenta que não está em `ferramentas` (ex.: o Node 22 que o yt-dlp usa no YouTube, numa imagem Python):
     `infra/Dockerfile.<runtime>` escrito à mão, copiando o binário de uma imagem oficial
     (`FROM node:22-slim AS node` e `COPY --from=node /usr/local/bin/node /usr/local/bin/node`), com o
     `ARG FERRAMENTAS`;
   - endereços: `127.0.0.1`, nunca `localhost`; nada de caminho da máquina (`/home/…`) no código;
   - segredos: lidos do ambiente pelo nome declarado em `segredos`. Quem preenche é a pessoa, em **Segredos** no menu
     do app (em Apps); o valor fica fora do código e do cofre e chega aos serviços como variável. Você nunca pede, lê,
     copia nem escreve o valor (nem do `.env` do original, nem no chat, nem num arquivo); o app com um segredo
     faltando não liga e diz qual falta ("Falta preencher CHAVE_DO_TEMPO"): diga à pessoa onde preencher.
6. **Os dados do original não vêm nesta passada**: o app sobe com o banco vazio. Trazer os dados é um passo à parte,
   que a pessoa pede (abaixo); diga isso na entrega.
7. Escreva no `README.md` da cópia de onde veio o projeto e o que foi adaptado. Siga em "Passos".

### Trazer os dados do original (quando a pessoa pede)

O banco e os arquivos do projeto vão para as pastas do app no LifeOS (`~/.local/share/lifeos/apps/<slug>/`): o banco
em `dados/app.db`, as mídias em `arquivos/` (com os mesmos caminhos relativos que o banco guarda). É a única vez em
que você escreve nessa pasta, e só nela vazia: se `dados/app.db` já existe, pare e pergunte.

1. Com o app desligado (ou antes da primeira subida), conte na origem, só lendo: as linhas de cada tabela (o SQLite
   aberto com `?mode=ro`) e os arquivos (quantos e o total de bytes).
2. Copie o banco pela cópia de segurança do SQLite (`sqlite3.connect("file:<origem>?mode=ro", uri=True).backup(destino)`
   em Python), que sai inteira mesmo com o app antigo ligado, e as mídias com `rsync -a <origem>/ <pasta>/arquivos/`.
3. Conte de novo no destino: cada tabela e os arquivos têm de bater. Não bateu: pare e diga o que faltou.
4. Suba (o LifeOS aplica as migrações do app por cima, uma vez cada: escreva-as com `IF NOT EXISTS`) e confira na
   tela e com `mcp__lifeos__app_consultar` que os registros estão lá.

### Um app de notas antigo (o jeito de antes da onda 6.2)

O LifeOS não abre mais app de notas (`.lifeos/apps/<slug>/app.yaml` com blocos sobre uma pasta do cofre) nem app de
projeto (processos soltos). Se a pessoa tem um app de notas antigo, ele vira app plugin pelo conversor, que roda no
repositório do LifeOS (não é ferramenta sua): `npm run converter-app -w ponte -- <slug>`. Ele gera
`~/lifeos-apps/<slug>/` a partir do modelo React, com uma tabela no banco do app (as colunas saem das propriedades das
notas) e uma linha por nota; as notas ficam no cofre como estão, e o manifesto antigo vai para `~/lifeos-backups/`.
Depois disso o app é um app plugin como qualquer outro: suba por esta skill (siga os passos abaixo) e confira com
`mcp__lifeos__app_consultar` que a contagem de linhas bate com a de notas.

## Passos

1. **Avalie o app.** Leia o contrato, as dependências, o `spec/arquitetura.md` e o `infra/` (seção "Lê"). Diga a si
   mesmo, em uma frase, o que o app precisa: servidor Node ou Python, tela pronta ou com build, banco, pasta de
   arquivos, trabalho demorado em segundo plano, ferramentas de sistema (ffmpeg).
2. **Decida simples ou guarda-chuva** e ajuste o contrato:
   - **Simples** (o padrão; na dúvida, simples): um container, o serviço `app`, com o servidor do app (ou, sem
     servidor, o servidor estático do LifeOS com a tela pronta: `servidor.runtime: "nenhum"` e `tela.modo:
     "estatico"` ou `"build"` com `tela.pasta`), SQLite ou TinyDB (`dados.banco`) no volume do app.
   - **Guarda-chuva**: só quando o app tem trabalho que um container sozinho não aguenta (um worker de vídeo, uma
     fila, muitos acessos ao banco). Declare em `servicos`: `{ "nome": "worker", "tipo": "worker", "entrada":
     "servidor/worker.py" }` (o mesmo código, outra entrada), `{ "nome": "fila", "tipo": "redis" }`; o Postgres é
     `dados.banco: "postgres"` (o LifeOS põe o serviço). Só o serviço `app` passa pelo portão.
   - **Ferramentas**: o ffmpeg entra por `"ferramentas": ["ffmpeg"]` em `servidor` e no worker que usa.
   - **Placa de vídeo**: trabalho pesado de IA (Whisper, modelos locais) pede `"gpu": true` no worker (ou em
     `servidor`). O LifeOS gera o `infra/compose.gpu.yaml` e só o junta quando a máquina tem NVIDIA; sem placa, o
     app sobe igual, na CPU. Na imagem Python gerada entram o CUDA 12 e o cuDNN 9; num Dockerfile escrito à mão,
     ponha o bloco `ARG GPU` do gerado. O código do app escolhe a placa sozinho quando ela existe (nada de forçar CPU).
     Modelos baixados vão para `/cache` (`HF_HOME` e `XDG_CACHE_HOME` já apontam para lá), que sobrevive a recriar.
   - `"infra"`: deixe sem o campo (o LifeOS gera o que falta e respeita o que foi escrito à mão), ou `"gerada"` para
     ele refazer o `infra/` a cada subida (o contrato manda em tudo).
3. **Gere ou ajuste o `infra/`** com `mcp__lifeos__app_subir` e `apenas_infra: true`: ela confere o contrato (recusa
   com os motivos, que você corrige), avalia, escreve o `infra/` e diz o que escreveu. Leia o `infra/compose.yaml` que
   saiu. A imagem gerada é `node:22-slim` (`npm ci` na raiz) ou `python:3.12-slim` com `uv` (`pyproject.toml` ou
   `requirements.txt` na raiz) e roda o comando do compose (`uvicorn --app-dir servidor main:app`, ou `node
   <entrada>`). Ela não roda o build da tela: construa a tela antes (`npm ci && LIFEOS_BASE=/apps/<slug>/ npm run
   build` em `tela/`, saindo em `tela/dist/`) ou, se o app precisa de um build em etapas, escreva o
   `infra/Dockerfile.<runtime>` à mão, sem a primeira linha "Gerado pelo LifeOS" e com `ARG FERRAMENTAS` (o LifeOS
   mantém o Dockerfile escrito à mão e segue gerando o compose). Um app que já tem `infra/compose.yaml` escrito à mão
   (como o do modelo `app-react`) fica como está.
4. **Suba** com `mcp__lifeos__app_subir` e o `slug` (`reconstruir: true` se o Dockerfile ou as dependências
   mudaram). Ela prepara o banco, roda o `docker compose up --build`, espera a saúde e devolve a avaliação, o estado
   de cada serviço, o endereço e as últimas linhas do log; se o app não subiu, o erro do build (a saída do docker
   compose) e o log.
5. **Confira**: o estado `ligado` (todos os serviços); o log sem erro (`mcp__lifeos__app_logs`, de todos ou por
   `servico`: `app`, `worker`…); o print com `mcp__lifeos__app_ver` (`tela: plugin`, `caminho: /`): carrega, sem erro
   no console; os dados, se o app já tinha (`mcp__lifeos__app_consultar`). Sem navegador na máquina, confira pela
   resposta HTTP (`curl` no endereço que a `app_subir` devolveu).
6. **Corrija até subir, no máximo 3 rodadas.** Em cada rodada: leia o erro (a resposta da `app_subir` e o
   `mcp__lifeos__app_logs`), ache a causa (dependência que falta, entrada errada, porta ou prefixo cravados, migração
   com erro, comando que não existe na imagem), corrija na pasta do app e suba de novo. Depois da terceira rodada sem
   subir, pare: não tente outro caminho (nada de rodar o app fora do Docker nem de mexer no Docker à mão).
   "Falta preencher <NOME>" não é rodada nem erro seu: pare, e diga à pessoa para preencher em Segredos no menu do
   app; depois de salvar, ela clica em Ligar (ou pede, e você sobe de novo). Um app que já estava ligado reinicia
   sozinho quando ela muda um segredo.
7. **Commit no git do app**: `git -C <pasta do app> add -A` e
   `git -C <pasta do app> -c user.name=LifeOS -c user.email=lifeos@127.0.0.1 commit -m "Subir: <o que mudou>"`
   (se não mudou nada, sem commit). Nunca `git push`, nunca `--force`.
8. No chat, em poucas linhas: o que você avaliou ("simples, com SQLite", ou "guarda-chuva: app, worker com ffmpeg e
   fila"), o que ajustou e o endereço (`http://127.0.0.1:7731/apps/<slug>/`, que a pessoa também abre em Apps). Se
   não subiu: o que falta, em palavras simples, e o que a pessoa pode fazer.
9. Termine chamando `mcp__lifeos__entregar` uma vez (menos vindo do `/construir-app`, que entrega a onda). No ar,
   `tipo: criado`: `titulo` liderando pelo resultado ("Plantas no ar: simples, com SQLite"), `resumo` em uma linha,
   `md` com **O que avaliei**, **O que mudou** (contrato, `infra/`, código), **Onde está** (o endereço e a pasta do
   app) e, num projeto que já existe, **O que ficou de fora** (os dados do original, os segredos a preencher em
   Segredos no menu do app, só pelos nomes), e
   `onde` `[["Abrir o app", "apps/<slug>"]]`. Se não subiu depois das 3 rodadas, `tipo: problema`: o que não saiu, o
   erro (as linhas que importam do log), o que já foi tentado e o que falta.

## Regras gerais

- Os dados da pessoa (o banco e os arquivos do app, em `~/.local/share/lifeos/apps/<slug>/`) nunca se apagam nem se
  recriam: o LifeOS só migra. Não mexa nessa pasta (a exceção é trazer os dados de um projeto que já existe, a
  pedido da pessoa, numa pasta ainda vazia: ver acima).
- Num projeto que já existe, a pasta de origem só é lida. Nada de `mv`, `rm` ou escrita nela.
- Não instale nada na máquina da pessoa (o app roda no container que o LifeOS sobe); o build da tela na pasta do app
  é a exceção.
- Num pedido da pessoa, o terminal, a escrita na pasta do app e a subida rodam sem perguntar; numa rotina, numa tarefa,
  numa sugestão ou depois de ler um conector, param em Aprovações: diga isso em uma linha e siga.
