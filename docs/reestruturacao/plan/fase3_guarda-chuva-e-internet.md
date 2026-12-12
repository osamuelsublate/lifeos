# Fase 3: Guarda-chuva e internet

Objetivo: ter um app com vários serviços (servidor, worker, banco) e mandar pedidos da internet para a rota pública
dele, com os segredos preenchidos pela tela.
Depende de: 2.

## Onda 3.1: o guarda-chuva de serviços
Status: concluída (12/12/2026)
Objetivo: um app com mais de um serviço sobe como um projeto só, na rede dele, e a tela mostra cada serviço.
Depende de: 2.4.
Ler antes: spec §4.2, §3.2 (`servicos`, `dados.banco`), §10.
Escopo:
  Backend: `ponte/src/apps/` (novo `infra.ts`, `apps-plugin.ts`, `docker.ts`, `contrato.ts`)
  Frontend: `front/assets/paginas/_apps-plugin.js`
  Dados: volume do Postgres do app, quando declarado
  Não tocar: o portão (rotas por serviço é a 3.2), o túnel
Tarefas:
1. `infra.ts`: gerar `infra/compose.yaml` a partir do contrato: tipo simples (um serviço) ou guarda-chuva (o principal + `servicos` extras: `worker`, `postgres`, `redis`), com as imagens base padrão do LifeOS (node 22, python 3.12 + uv, ffmpeg opcional), rede do app, volumes do app, `restart: unless-stopped`, limites de memória e CPU.
2. `modelos/app-python/`: template com servidor FastAPI (ASGI) e o mesmo `tela/` React, para apps de processamento.
3. Para `postgres`: passar `DATABASE_URL` aos serviços do app; dados em `~/.local/share/lifeos/apps/<slug>/postgres/`.
4. Estado e logs por serviço (a barra mostra um ponto por serviço, como os processos de hoje).
5. `modelos/app-guarda-chuva/` de teste: api + worker + redis (o worker pega tarefas da fila e grava no banco).
6. Testes: o compose gerado para cada combinação do contrato (snapshot) e a subida real do guarda-chuva de teste (`lifeos-teste-`).
Aceite técnico:
* O guarda-chuva de teste sobe com 3 serviços; derrubar o worker não derruba o resto, e ele volta sozinho.
Entrega: apps de qualquer tamanho subindo pelo LifeOS.
Feito (notas):
* Quando o LifeOS gera o `infra/`: `"infra": "gerada"` no contrato, a cada subida; `"infra": "manual"`, nunca; sem o
  campo, só quando falta o `infra/compose.yaml` ou ele ainda tem a marca "Gerado pelo LifeOS" na primeira linha
  (refeito a cada subida, acompanhando o contrato). Um compose escrito à mão (sem a marca) é respeitado; tirar a
  primeira linha de um gerado faz o mesmo. Um Dockerfile sem a marca fica, exceto com `"infra": "gerada"`.
* O contrato ganhou `servicos[].tipo` (`worker` | `redis` | `postgres`), `servicos[].entrada`/`runtime`/
  `ferramentas`/`limites`, `servidor.ferramentas` (`ffmpeg`), `limites` do principal e `infra`. O principal se chama
  `app` (o portão chama ele); só ele publica porta. Com `dados.banco: "postgres"`, o LifeOS põe o serviço `postgres`
  se o contrato não declarar.
* Gerados: `compose.yaml`, `Dockerfile.node` (node:22-slim, `npm ci` se houver `package.json`) e/ou
  `Dockerfile.python` (python:3.12-slim com `uv`: `pyproject.toml` ou `requirements.txt`), o `.dockerignore` de cada
  um, e o `estatico.mjs` (o servidor estático padrão) num app sem servidor. O ffmpeg entra pelo build arg
  `FERRAMENTAS`. Limites padrão: app e worker 512m/1 CPU, postgres 256m/0.5, redis 128m/0.25.
* Postgres: dados em `~/.local/share/lifeos/apps/<slug>/postgres/`, senha gerada uma vez em `postgres.senha` (600),
  `DATABASE_URL` para os serviços de código; as migrações do Postgres ficam com o app nesta onda. Redis: dados em
  `.../<slug>/redis/`, `REDIS_URL`.
* Estado por serviço: `servicos: [{ nome, estado, erro }]` em cada app (API e SSE `app`); a barra mostra um ponto
  por serviço quando há mais de um (clicar abre os logs dele) e "Ligado em parte" quando o principal está ligado e
  outro serviço não. Um serviço que não é o principal e parou fora do LifeOS volta com `compose start <serviço>`, até
  3 vezes em 10 min por serviço, sem mexer nos outros; o principal continua religando o app inteiro.
* A tela de Apps ganhou "Instalar o Exemplo com worker" (`exemplo-worker`, de `modelos/app-guarda-chuva/`: api +
  worker + fila, com um cliente redis sem dependências). Os pontos são `app`, `worker` e `fila`.
* `modelos/app-python/`: FastAPI servindo `tela/dist/` (o `tela/` do `app-react`, que a onda 2.3 refaz, entra copiado);
  sem `tela/dist/`, uma página mínima. Subiu de verdade (uv instalou o `pyproject.toml`), e um app Python com worker
  (ffmpeg) e Postgres também.
* Aceite feito com o Docker real (`LIFEOS_TESTE_DOCKER=1 npm test`, arquivo
  `tests/ponte/apps-plugin-guarda-chuva-docker.test.ts`; projeto `lifeos-teste-exemplo-worker`, portas 9648–9659): 3
  serviços de pé, o worker fez a tarefa, `docker kill` do worker deixou app e fila rodando (sem reinício) e o LifeOS
  religou o worker, que fez a tarefa seguinte. Snapshots do compose por combinação em `tests/ponte/__snapshots__/infra/`.
Teste da pessoa:
1. Instale o "Exemplo com worker" em Apps.
2. Deve aparecer com 3 pontinhos (app, worker, fila) e ficar Ligado.
3. Crie uma tarefa no app: em alguns segundos ela aparece como "feita pelo worker".
4. Abra Logs e escolha "worker": aparecem as linhas dele.

## Onda 3.2: rotas por serviço no portão
Status: concluída (12/12/2026)
Objetivo: cada serviço com rota declarada fica no seu endereço, sob o prefixo do app.
Depende de: 3.1.
Ler antes: spec §3.3; `ponte/src/apps/portao.ts` (como encaminha hoje, incluindo WebSocket e o `Referer`).
Escopo:
  Backend: `ponte/src/apps/portao.ts`, `ponte/src/apps/apps-plugin.ts`
  Frontend: nenhum
  Dados: nenhum
  Não tocar: o túnel
Tarefas:
1. `/apps/<slug>/` → a tela; `/apps/<slug>/api/` → o servidor; `/apps/<slug>/<servico>/` → o serviço que declarou rota.
2. Serviços sem rota (banco, fila, worker) nunca recebem pedido de fora da rede do app.
3. WebSocket e streaming pelo portão para containers (reaproveitar o que já existe).
4. Testes: cada rota vai ao serviço certo; serviço sem rota dá 404.
Aceite técnico:
* `curl` em cada rota do guarda-chuva de teste responde do serviço certo; `/apps/<slug>/redis/` dá 404.
Entrega: o endereço de cada parte do app.
Teste da pessoa:
1. No app "Exemplo com worker", clique em "Abrir a API" (link de teste da tela).
2. Deve abrir a resposta da API numa aba nova, em `127.0.0.1:7731/apps/exemplo-worker/api/`.
Feito (notas):
* Endereços: `/apps/<slug>/` e `/apps/<slug>/api/` → o serviço `app` (a tela e o servidor, como antes);
  `/apps/<slug>/<servico>/` → o serviço que declarou `"rota": true`, com o prefixo repassado (ele recebe o caminho
  inteiro, `X-Forwarded-Prefix` e `LIFEOS_BASE=/apps/<slug>/<servico>/`). Sem a barra do fim, 308 para o endereço com
  a barra. Um serviço `api` com rota fica com `/apps/<slug>/api/` (sem ele, quem responde ali é o `app`).
* Como o portão alcança o serviço (o mais simples): ele publica porta em `127.0.0.1`, como o principal. O LifeOS
  escolhe a porta na mesma faixa interna (`LIFEOS_APPS_PORTAS_INTERNAS`), passa ao compose em `LIFEOS_PORTA_<NOME>`
  (`painel-web` → `LIFEOS_PORTA_PAINEL_WEB`) e reaproveita a que o container já publicou ao religar. O serviço com
  rota recebe `PORT=8080` e a verificação de saúde HTTP, como o principal.
* `rota` só vale no `worker` (um serviço de código que responde HTTP); o contrato recusa `rota` em `redis` e
  `postgres`. Banco, fila e worker sem rota não publicam porta: só a rede do app os alcança.
* `/apps/<slug>/<nome>/` com o nome de um serviço sem rota (`fila`, `worker`, `postgres`) dá **404** no portão (não
  cai na tela); um segmento que não é nome de serviço continua na tela (as rotas da tela). O serviço com rota parado
  dá 503 e o resto do app segue.
* HTTP em fluxo (SSE, upload) e WebSocket passam pelo mesmo caminho do portão (nada novo: muda só a porta de destino).
* O "Exemplo com worker" ganhou o link "Abrir a API" e `GET <base>api/` (o que a API responde), para o teste da pessoa.
* Testes: `tests/ponte/apps-portao-rotas.test.ts` (contrato, compose, as portas na faixa, cada rota no serviço certo,
  404 dos sem rota, SSE e WebSocket no serviço com rota, 503 do parado; Docker falso) e o aceite com o Docker real
  `tests/ponte/apps-portao-rotas-docker.test.ts` (`LIFEOS_TESTE_DOCKER=1`; o exemplo com worker mais um `painel` com
  rota, projeto `lifeos-teste-rotas-worker`, portão na 9721, faixa 9722–9729).

## Onda 3.3: internet pelo túnel único
Status: concluída (12/12/2026)
Objetivo: um painel Internet só, que abre para a internet apenas as rotas públicas dos apps que pediram, com chave gerada pelo LifeOS.
Depende de: 3.2.
Ler antes: spec §4.4, §3.2 (`rotas.publicas`); `ponte/src/apps/tunel.ts` (o túnel de hoje).
Escopo:
  Backend: `ponte/src/apps/tunel.ts` (vira túnel único), `ponte/src/apps/portao.ts`, `ponte/src/api/apps.ts`
  Frontend: `front/assets/paginas/_apps-plugin.js` (painel Internet), Configurações (domínio fixo)
  Dados: `~/.local/share/lifeos/apps/<slug>/segredos.env` (a chave)
  Não tocar: o motor do Claude além da ferramenta `app_tunel`
Tarefas:
1. Um ngrok só para a 7731, ligado enquanto algum app tem a internet ligada; o domínio fixo em Configurações (um campo).
2. Pela internet, o portão só deixa passar `rotas.publicas` dos apps com internet ligada; o resto dá 404.
3. O LifeOS gera a chave de API do app (`LIFEOS_CHAVE_PUBLICA`) e mostra no painel com "copiar"; o template já confere `X-API-Key` nas rotas públicas.
4. `POST /api/apps/internet` e a ferramenta `app_tunel` do Claude adaptada (para em Aprovações fora de um pedido seu).
5. Testes: Host do túnel com rota pública passa, rota não pública dá 404, outro Host dá 421; a chave confere.
Aceite técnico:
* Com o ngrok de verdade e o domínio fixo, `curl https://<dominio>/apps/exemplo/api/publica` com a chave responde; sem a chave, 401; `/apps/exemplo/` (a tela) dá 404 de fora.
Entrega: os apps recebendo pedidos de automações da internet.
Teste da pessoa:
1. Abra o app Exemplo e clique em Internet › Ligar.
2. Deve aparecer o endereço público e a chave, com botões de copiar.
3. Cole o endereço no celular, fora do Wi-Fi: deve aparecer "chave faltando" (a rota exige a chave).
4. Desligue a Internet: o endereço para de responder.
Feito (notas):
* Túnel único (`TunelUnico` em `ponte/src/apps/tunel.ts`; `tunelUnicoDe(ctx)` em `ponte/src/apps/internet.ts`, o
  serviço `tunel`): um ngrok só para a 7731, ligado enquanto algum dono o segura. Os donos são `plugin:<slug>` (apps
  plugin com a internet ligada) e `projeto:<slug>` (os apps de projeto antigos, que passaram a usar o mesmo objeto).
* Convivência com o túnel dos apps de projeto (Criativos, até a fase 6): é o **mesmo** processo do ngrok e o mesmo
  domínio (o grátis tem um domínio fixo e uma sessão só, então dois ngrok não dariam). Cada app fica no seu caminho
  (`/apps/<slug>/…`); tirar um não derruba o outro; o ngrok só desliga quando ninguém mais segura. O domínio: o de
  Configurações vence; sem ele, o `tunel.dominio` do manifesto de um app de projeto; sem nenhum, o que o ngrok der.
  `POST /api/apps/:slug/projeto/tunel` e o painel Internet dos apps de projeto seguem iguais.
* Domínio fixo: Configurações › Servidor local › "Domínio fixo do ngrok" (`POST /api/servidor/dominio` `{ dominio }`,
  `dominioDoTunel` em `GET /api/servidor`), guardado em `tunelDominio` no `config.json` da ponte (é da conta do ngrok
  desta máquina, não do cofre). Aceita colado com `https://`; trocar com o túnel no ar religa com o novo.
* Portão: `FonteDoPortao.rota` recebe o caminho depois de `/apps/<slug>/`; o app plugin marca `naInternet` só para as
  `rotas.publicas` (o caminho igual à rota ou embaixo dela; `..`, `.`, barra codificada e contrabarra ficam de fora),
  com a internet do app ligada e o túnel no ar. O resto dá 404; outro `Host` dá 421; a rota pública com o app
  desligado dá 503.
* Chave pública: `chavePublicaDoApp` (`permissoes-app.ts`) em `<dados>/apps/<slug>/chave-publica` (600), outra que a
  `chave-da-api`. O compose recebe `LIFEOS_CHAVE_PUBLICA` e `LIFEOS_ROTAS_PUBLICAS` (as rotas, por vírgula), no
  `infra.ts` gerado e nos compose do modelo e do exemplo. O servidor do modelo (igual no exemplo) confere `X-API-Key`
  nas rotas públicas: sem ela, 401 "chave faltando"; errada, 401 "chave errada"; sem a variável, recusa tudo. O
  Exemplo ganhou a rota pública `api/publica` (GET: um "oi" com quantos itens há; POST `{ texto }`: cria um item).
* API, por app (cada app liga e desliga a sua): `GET /api/apps/:slug/internet` (`?conferir=1` detecta o ngrok de novo)
  e `POST /api/apps/:slug/internet` `{ ligar }` → `{ ligada, publicas, enderecos, chave, tunel, dominio, appLigado,
  ngrok }`. Ligar um app sem rotas públicas dá 409; o ngrok falhou, o app sai da internet com o motivo.
* Quem está na internet fica em `<dados>/apps/internet.json`; a ponte que escuta religa o túnel deles ao subir (uma
  automação não para porque o LifeOS reiniciou). Nunca liga sozinho um app que a pessoa não ligou.
* `app_tunel`: num app de projeto, como antes; senão, app plugin (devolve os endereços e a chave). As regras de
  aprovação já eram as pedidas (livre num pedido seu; Aprovações numa sugestão, rotina, tarefa e depois de ler um
  conector).
* Tela: botão Internet na barra do app plugin, com o painel (ligar/desligar, os endereços e a chave com Copiar, o
  passo a passo do ngrok quando falta).
* Testes: `tests/ponte/apps-internet.test.ts` (o túnel único com o ngrok de mentira, as rotas públicas, o domínio, o
  portão: rota pública passa, não pública 404, outro Host 421, a chave no compose; a ponte inteira: os dois tipos de
  app num ngrok só, a API e a `app_tunel`) e `apps-modelo-react.test.ts` (a chave confere no servidor do modelo).
* Aceite real: um ngrok efêmero para um portão de teste com o servidor do Exemplo (sem o Docker): com a chave 200,
  sem a chave 401, a tela e `api/itens` 404 de fora, desligado para de responder. A conta grátis do ngrok agora dá um
  domínio `*.ngrok-free.dev` automático, então até o túnel "sem domínio" usa o domínio da conta.

## Onda 3.4: segredos pela tela
Status: concluída (12/12/2026)
Objetivo: o app declara os segredos que precisa, e a pessoa preenche pela tela, sem nunca ir para o código.
Depende de: 3.3.
Ler antes: spec §3.2 (`segredos`), §4.3, §10 (API de segredos).
Escopo:
  Backend: `ponte/src/apps/` (novo `segredo-app.ts`), `ponte/src/api/apps.ts`
  Frontend: `front/assets/paginas/_apps-plugin.js` (menu do app › Segredos)
  Dados: `segredos.env` do app (permissão 600)
  Não tocar: o cofre, o banco do LifeOS
Tarefas:
1. `GET /api/apps/:slug/segredos` devolve só os nomes, a descrição e se estão preenchidos; `PUT` grava; nunca devolve o valor.
2. Os segredos entram como variáveis nos serviços do app ao subir; mudar um segredo reinicia o app.
3. Tela: lista dos segredos pedidos, campo de senha, "preenchido" ou "falta"; o app que precisa de segredo faltando não liga e diz qual falta.
4. Testes: o valor nunca sai pela API nem pelo log; arquivo com permissão 600.
Aceite técnico:
* O valor não aparece em `GET`, nos logs da ponte nem no `docker inspect` mostrado na tela.
Entrega: apps que usam chaves de serviços externos sem expor nada.
Teste da pessoa:
1. Abra um app que declara `CHAVE_DO_TEMPO` em `segredos` (peça ao Claude um app de teste que mostre o tamanho da
   chave) › botão Segredos.
2. Deve aparecer "CHAVE_DO_TEMPO: falta".
3. Clique em Ligar com o segredo faltando: deve aparecer "Falta preencher CHAVE_DO_TEMPO".
4. Preencha e salve: vira "preenchido". Ligue o app; troque o valor e salve: o app reinicia.
Feito (notas):
* Contrato: `segredos: [{ nome, descricao }]` (só o nome da variável e o que é; um nome solto, `"CHAVE"`, vale como
  `{ nome: "CHAVE", descricao: "" }`). Recusa nome repetido, com cara de valor e nome que o LifeOS já dá (`LIFEOS_*`,
  `PORT`, `DATABASE_URL`, `REDIS_URL`, `NODE_ENV`, `PATH`, `HOME`).
* Arquivo: `<dados>/apps/<slug>/segredos.env`, permissão 600 (refeita a cada gravação e subida), na raiz da pasta do
  app, fora de `dados/` e `arquivos/` (as montadas no container). Só os nomes declarados ficam nele. Valores entre
  aspas duplas com `\`, `"` e `$` escapados: o Compose não interpreta nada (`${OUTRA}`, `\n`, `#`).
* Como chega ao container sem vazar: o compose traz `env_file` com `${LIFEOS_SEGREDOS}`, e a ponte passa ao `docker
  compose` só o caminho do arquivo. O valor nunca entra no ambiente da ponte, no `compose.yaml` (que fica na pasta do
  app, no git e na exportação), no comando nem na saída da subida; a ponte nunca roda `compose config` (que mostraria
  o valor). O compose gerado só traz o `env_file` (com `required: true`) quando o app declara segredos; o do modelo
  (`app-react`, igual ao `app-exemplo`) sempre traz, com `${LIFEOS_SEGREDOS:-/dev/null}` e `required: false`. O
  `docker inspect` mostra o ambiente do container (como toda variável), mas a tela não mostra o `inspect`.
* API (`ponte/src/api/apps-segredo.ts`): `GET /api/apps/:slug/segredos` → `{ slug, nome, segredos: [{ nome,
  descricao, preenchido }], faltam }`; `PUT` `{ valores: { NOME: "valor" } }` (vazio apaga) → o mesmo, mais
  `mudaram`, `reiniciado` e `aviso`. Recusa nome que o app não pediu, valor com quebra de linha ou caractere de
  controle e acima de 8192 letras, sem repetir o valor na mensagem. O logger da ponte só registra método e URL.
* Ligar, reiniciar e reconstruir com segredo faltando dão 409 `falta_segredo` "Falta preencher CHAVE_DO_TEMPO (no
  menu do app › Segredos).", sem marcar o app como ligado. O app marcado como ligado que a ponte tenta subir ao ligar
  fica no erro com a mesma frase (e o religar sozinho para).
* Mudar um segredo de um app ligado (ou com containers) sobe de novo (`compose up -d`, que recria o container com o
  ambiente novo; o `compose restart` não relê o `env_file`). O mesmo valor não reinicia; desligado, não liga; com
  algum segredo ainda faltando, não mexe e avisa.
* Tela: botão Segredos na barra do app (`front/assets/paginas/_apps-segredo.js`), com a lista, campo de senha,
  "preenchido" ou "falta", Apagar e Salvar; o campo volta vazio (o valor nunca volta da ponte).
* A skill `subir-app` declara os segredos pelo nome e diz que a pessoa preenche em Segredos; o Claude nunca pede nem
  escreve o valor, e "Falta preencher" não conta como rodada de correção.
* O Exemplo não ganhou `CHAVE_DO_TEMPO`: com um segredo obrigatório, ele não ligaria ao instalar. O teste da pessoa
  usa um app que declara o segredo.
* Testes: `tests/ponte/apps-segredo.test.ts` (contrato, compose gerado, o arquivo 600 só com os declarados, a API
  que nunca devolve o valor, nada impresso com o valor, o app que não liga, o reinício ao mudar; Docker falso) e o
  aceite com o Docker real em `tests/ponte/apps-segredo-docker.test.ts` (`LIFEOS_TESTE_DOCKER=1`: o app lê o
  segredo e responde só tamanho e sha256; trocado, o container é recriado e vê o novo). Aceite à parte com uma ponte
  de teste de verdade (log em `trace`): o valor não aparece no log, na API nem nas pastas do app.
* Os arquivos se chamam `segredo-app.ts`, `apps-segredo.ts` e `_apps-segredo.js` (no singular): o `.gitignore` (`segredos*`) e o pre-commit recusam todo caminho com "segredos".
