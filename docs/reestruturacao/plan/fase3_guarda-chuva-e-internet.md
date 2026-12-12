# Fase 3: Guarda-chuva e internet

Objetivo: ter um app com vários serviços (servidor, worker, banco) e mandar pedidos da internet para a rota pública
dele, com os segredos preenchidos pela tela.
Depende de: 2.

## Onda 3.1: o guarda-chuva de serviços
Status: pendente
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
Teste da pessoa:
1. Instale o "Exemplo com worker" em Apps.
2. Deve aparecer com 3 pontinhos (api, worker, fila) e ficar Ligado.
3. Crie uma tarefa no app: em alguns segundos ela aparece como "feita pelo worker".
4. Abra Logs e escolha "worker": aparecem as linhas dele.

## Onda 3.2: rotas por serviço no portão
Status: pendente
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

## Onda 3.3: internet pelo túnel único
Status: pendente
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

## Onda 3.4: segredos pela tela
Status: pendente
Objetivo: o app declara os segredos que precisa, e a pessoa preenche pela tela, sem nunca ir para o código.
Depende de: 3.3.
Ler antes: spec §3.2 (`segredos`), §4.3, §10 (API de segredos).
Escopo:
  Backend: `ponte/src/apps/` (novo `segredos-app.ts`), `ponte/src/api/apps.ts`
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
1. Abra o app Exemplo › menu › Segredos.
2. Deve aparecer "CHAVE_DO_TEMPO: falta".
3. Preencha e salve: vira "preenchido" e o app reinicia.
4. Tente ligar um app com segredo faltando: deve aparecer "Falta preencher CHAVE_DO_TEMPO".
