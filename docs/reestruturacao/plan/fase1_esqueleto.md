# Fase 1: Esqueleto

Objetivo: abrir em Apps um app de exemplo no padrão novo, rodando num container que o LifeOS subiu sozinho, guardando
dados num banco só dele, e ligá-lo, desligá-lo e ver os logs pela tela.
Depende de: nada.

## Onda 1.1: o primeiro app em container, atrás do portão
Status: concluída (12/12/2026)
Objetivo: o LifeOS lê um contrato, sobe o app num container pelo Docker da máquina e mostra a tela dele em Apps.
Depende de: nenhuma.
Ler antes: spec §3.1, §3.2, §3.3, §4.1, §10; `docs/apps-projeto.md` ("O portão"); `ponte/src/apps/portao.ts`.
Escopo:
  Backend: `ponte/src/apps/` (novos `contrato.ts`, `docker.ts`, `apps-plugin.ts`), `ponte/src/api/apps.ts`, `ponte/src/nucleo/config.ts`
  Frontend: `front/assets/paginas/_apps.js`, `front/assets/paginas/apps.js`, novo `front/assets/paginas/_apps-plugin.js`
  Dados: nenhuma tabela nova; o estado vem do Docker
  Não tocar: o motor do Claude, os apps de notas, os apps de projeto atuais (`processos.ts`, `projetos.ts`, `tunel.ts`)
Tarefas:
1. `contrato.ts`: o tipo e o validador (zod) do `lifeos-app.json` v1 (spec §3.2), com mensagens em pt-BR; recusa caminho absoluto, porta e comando.
2. `docker.ts`: falar com o Docker da máquina pelo `docker compose` (projeto `lifeos-<slug>`, rede `lifeos-<slug>-rede`): `subir`, `parar`, `estado` (via `docker compose ps --format json`), `logs`; conferir se o Docker existe e responde, com a mensagem de como resolver.
3. `modelos/app-exemplo/`: um app mínimo no padrão (servidor Node com `GET /` devolvendo uma página e `GET /api/oi`), com `lifeos-app.json` e um `infra/compose.yaml` escrito à mão (um serviço, porta só em `127.0.0.1`, porta escolhida pelo LifeOS por variável).
4. `apps-plugin.ts`: listar `~/lifeos-apps/*/lifeos-app.json` (`LIFEOS_APPS_PASTA`), validar, escolher a porta interna (faixa nova `LIFEOS_APPS_PORTAS_INTERNAS`), subir pelo `docker.ts` e informar ao portão o destino de `/apps/<slug>/`.
5. Portão: o destino passa a aceitar "porta publicada de container" além do processo de hoje (`portao.ts`, `FonteDoPortao`).
6. API: `GET /api/apps` traz os apps plugin com `tipo: "plugin"` e o estado; `POST /api/apps/:slug/instalar` copia `modelos/app-exemplo` para a pasta de apps (só para o exemplo, nesta onda) e sobe.
7. Front: em Apps, o app plugin aparece na lista com o estado, e a tela dele é o iframe de `127.0.0.1:7731/apps/<slug>/` (reaproveitar o que der de `_apps-projeto.js` em `_apps-plugin.js`).
8. Testes de unidade: validador do contrato (válido, inválido, caminho absoluto) e `docker.ts` com o `docker` falso injetado.
Aceite técnico:
* `npm run lint -w ponte` e `npm test` verdes.
* Com o Docker real e um projeto `lifeos-teste-exemplo`, o container sobe, `curl http://127.0.0.1:7731/apps/exemplo/api/oi` responde, e o projeto de teste é apagado ao fim.
* A tela de Apps carrega sem erro no console e mostra o iframe com a página do exemplo; os apps antigos continuam abrindo.
Entrega: um app de exemplo no padrão novo, rodando em container e aberto pela aba Apps.
Teste da pessoa:
1. Abra Apps no LifeOS.
2. Clique em "Instalar o app de exemplo".
3. Deve aparecer "Exemplo" na lista, ficar "Ligado" em alguns segundos e mostrar a página dele.
4. Pare o Docker (ou feche o Docker Desktop) e recarregue: deve aparecer "O Docker não está respondendo" com o que fazer.

## Onda 1.2: o banco do app
Status: concluída (12/12/2026)
Objetivo: o app de exemplo guarda e lista itens num SQLite só dele, que sobrevive a desligar, religar e reconstruir.
Depende de: 1.1.
Ler antes: spec §3.1 (`servidor/migracoes/`), §4.3, §5.
Escopo:
  Backend: `ponte/src/apps/` (novo `dados-app.ts`, `apps-plugin.ts`)
  Frontend: `modelos/app-exemplo/` (só a página do exemplo)
  Dados: volume `~/.local/share/lifeos/apps/<slug>/dados/`; tabela `itens` no banco do exemplo
  Não tocar: o banco do LifeOS (`lifeos.db`), o front do LifeOS
Tarefas:
1. `dados-app.ts`: criar as pastas `dados/` e `arquivos/` do app, montá-las no container (`/dados`, `/arquivos`) e passar `LIFEOS_DB=/dados/app.db` e `LIFEOS_ARQUIVOS=/arquivos`.
2. Aplicar as migrações de `servidor/migracoes/NNN-*.sql` antes de subir, registrando as aplicadas numa tabela `_migracoes` dentro do banco do app; nunca apagar nem recriar o banco.
3. Exemplo: migração `001-itens.sql`; `GET /api/itens` e `POST /api/itens` (texto obrigatório, até 200 caracteres); a página lista, cria e mostra o erro de texto vazio.
4. `POST /api/apps/:slug/reconstruir` (rebuild da imagem) mantendo o volume.
5. Testes: migrações aplicadas uma vez só, nova migração aplicada por cima sem perder linhas.
Aceite técnico:
* Criar 2 itens, desligar, religar e reconstruir: os 2 itens continuam lá.
* O arquivo `app.db` fica em `~/.local/share/lifeos/apps/exemplo/dados/` (no teste, numa pasta temporária).
Entrega: o primeiro app com banco próprio.
Teste da pessoa:
1. Abra o app Exemplo em Apps.
2. Escreva "comprar pão" e clique em Adicionar: o item aparece na lista.
3. Clique em Reiniciar no topo do app e espere ligar: o item continua lá.
4. Tente adicionar com o campo vazio: deve aparecer "Escreva alguma coisa".

## Onda 1.3: o ciclo de vida na tela
Status: concluída (12/12/2026)
Objetivo: ligar, desligar, reiniciar e ver os logs do app pela tela, com o app voltando sozinho se cair e ao ligar o LifeOS.
Depende de: 1.2.
Ler antes: spec §4.1, §10 (API); `docs/apps-projeto.md` (estados e logs de hoje, para reaproveitar os textos).
Escopo:
  Backend: `ponte/src/apps/apps-plugin.ts`, `ponte/src/apps/docker.ts`, `ponte/src/api/apps.ts`, `ponte/src/nucleo/eventos.ts`
  Frontend: `front/assets/paginas/_apps-plugin.js`, `front/assets/clientes/apps.js`
  Dados: nenhum
  Não tocar: o portão, os apps antigos
Tarefas:
1. API: `POST /api/apps/:slug/ligar|desligar|reiniciar` e `GET /api/apps/:slug/logs` (últimas 2000 linhas, por serviço); evento SSE `app` a cada mudança de estado (via `docker events` filtrado pelo projeto, ou consulta a cada 5 s).
2. `restart: unless-stopped` no compose gerado; ao ligar a ponte, subir os apps marcados como ligados (guardar a marca em `~/.local/share/lifeos/apps/estado.json`); ao desligar a ponte, não derrubar os containers.
3. Front: barra do app com o estado (ligado, ligando, desligado, erro), Ligar, Desligar, Reiniciar, Abrir em nova aba e a gaveta de Logs (reaproveitar a de `_apps-projeto.js`).
4. Estado de erro claro: o container saiu com erro → "O app parou com erro" + as últimas linhas do log + Reiniciar.
5. Testes: as rotas com o `docker` falso; a subida dos apps ligados ao ligar a ponte.
Aceite técnico:
* Matar o container à mão (`docker kill`): ele volta sozinho e a tela mostra "ligando" e depois "ligado".
* Reiniciar o serviço `lifeos` (sem execuções rodando): o app continua no ar e a tela reconecta.
Entrega: o app de exemplo controlado pela tela, como os apps de projeto de hoje, mas em container.
Feito (notas):
* O `docker kill` conta para o Docker como parada à mão: o `restart: unless-stopped` não religa. Quem religa é o
  LifeOS: um app marcado como ligado cujo container parou fora dele sobe de novo (até 3 vezes em 10 min; depois fica
  em "O app parou com erro" com as últimas linhas do log e o Reiniciar). As quedas do próprio app o Docker religa.
* O estado chega à tela pelo SSE `app` `{ slug, app }`, que nasce do `docker events` dos projetos `lifeos-*` (com
  uma conferência de segurança a cada 30 s); o container religando (`restarting`) aparece como "ligando" e vira erro
  se passar de 60 s sem ficar de pé.
* Reiniciar é o `compose restart` (o mesmo container, a mesma porta); sem container, ou depois de um erro ao subir,
  sobe de novo. Desligar desmarca no `estado.json` antes de parar, para a saída do container não virar erro.
* Os logs aceitam `servico` e `linhas` até 2000 e devolvem `servicos`; a gaveta mostra o filtro quando há mais de um.
* Aceite feito com o Docker real numa ponte de teste (projeto `lifeos-teste-ciclo`, portas 9650/9651/9660): o
  `docker kill` mostrou "ligando" e depois "ligado" na tela; a ponte desligada deixou o container de pé, e ao voltar
  o app seguiu no ar; com o container parado e a marca de ligado, a ponte nova subiu o app.
Teste da pessoa:
1. Abra o app Exemplo e clique em Desligar: a tela mostra "Desligado" e um botão Ligar.
2. Clique em Ligar: em alguns segundos volta a página com os itens.
3. Clique em Logs: aparecem as linhas do servidor do app.
4. Desligue e tente abrir `127.0.0.1:7731/apps/exemplo/` numa aba: deve aparecer "Exemplo está desligado. Ligue em Apps".
