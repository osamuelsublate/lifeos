# Apps: o app plugin, do Novo app à tela

> Fonte: `ponte/src/api/apps.ts` (a API `/api/apps`), `ponte/src/apps/` (`contrato.ts`, `apps-plugin.ts`, `docker.ts`,
> `infra.ts`, `dados-app.ts`, `novo-app.ts`, `pacote.ts`, `internet.ts`, `tunel.ts`, `portao.ts`, `segredo-app.ts`,
> `permissoes-app.ts`, `api-dos-apps.ts`, `memoria-app.ts`, `claude-app.ts`, `ver.ts`, `converter-notas.ts`), as
> skills `/spec-plan`, `/construir-app` e `/subir-app` do cofre (`cofre-modelo/.claude/skills/`), os modelos
> `modelos/app-react/`, `modelos/app-python/`, `modelos/app-exemplo/` e `modelos/app-guarda-chuva/`, e, na casca de
> hoje, `front/assets/paginas/apps.js` (o índice), `apps-novos.js` (a tela de um app), `_apps.js` (a lista e os
> fixados), `_apps-plugin.js` (a barra e o iframe do app plugin), `_apps-importar.js`, `_apps-segredo.js` e
> `_apps-permissoes.js`. A especificação completa está em `docs/reestruturacao/spec.md` §3 a §10.

## 1. O que é um app

App é para o que é **seu**: uma parte da sua vida que merece uma tela feita sob medida. O que todo mundo tem (Agenda,
Diário, E-mail, Memória) é nativo do LifeOS e tem aba própria.

Desde a onda 6.2, há **um jeito só** de fazer app: o **app plugin**. Um app plugin é um programa de verdade (uma tela,
um servidor e um banco só dele) que roda num container do Docker da máquina e aparece dentro do LifeOS. Os dois jeitos
de antes saíram: o app de notas (um manifesto `.lifeos/apps/<slug>/app.yaml` com blocos sobre uma pasta do cofre, ou
com uma vista desenhada) e o app de projeto (processos soltos ligados pela ponte). O que eram está nos documentos
históricos `docs/apps-vista.md` e `docs/apps-projeto.md`; um app de notas antigo vira app plugin pelo conversor (seção 9).

Notas e app se dividem assim (spec §5): o que é escrito por você ou para você (diário, ideias, pessoas, leituras,
entregas) fica em notas no cofre; o dado estruturado de um app (lançamentos, treinos, criativos) fica no banco do app.
Um app não vê o banco de outro nem o do LifeOS.

## 2. A pasta do app e o contrato

Cada app mora em `~/lifeos-apps/<slug>/` (fora do cofre; `LIFEOS_APPS_PASTA`), com git próprio:

```
<slug>/
  lifeos-app.json     o contrato
  spec/  plan/        a especificação e o plano (do /spec-plan)
  tela/               o front (React com o kit @lifeos/ui, por padrão)
  servidor/           o back (Node ou Python) e servidor/migracoes/NNN-nome.sql
  infra/              compose.yaml e Dockerfile(s), gerados pelo /subir-app (ou escritos à mão)
```

O contrato `lifeos-app.json` (versão 1, validado por `ponte/src/apps/contrato.ts`, o mesmo para instalar, importar e o
Claude conferir) tem `contrato`, `slug`, `nome`, `descricao`, `icone`, `versao`, `tela`, `servidor`, `dados` (`banco`:
`sqlite`, `tinydb`, `postgres` ou `nenhum`; `arquivos`), `servicos` (worker, redis, postgres…), `rotas.publicas`,
`widget`, `memoria`, `permissoes` e `segredos`. Nunca entra porta, comando de máquina nem caminho absoluto: o que não
segue isso é recusado com o motivo.

## 3. Onde o app roda

- **Docker.** Cada app é o projeto Compose `lifeos-<slug>`, com a rede `lifeos-<slug>-rede`. As portas são publicadas
  só em `127.0.0.1`, escolhidas pelo LifeOS na faixa interna 7800–7899 e nunca mostradas. O Docker religa o app se ele
  cair (`restart: unless-stopped`), e a ponte sobe os apps marcados como ligados quando liga. Sem Docker, a tela de
  Apps diz como resolver.
- **Simples ou guarda-chuva.** Simples é um container (o serviço `app`); guarda-chuva tem outros serviços (`worker`,
  `redis`, `postgres`), cada um com a sua imagem, na rede do app. Só o serviço `app` e os que declaram rota passam pelo
  portão.
- **O portão.** Todo app fica atrás do portão, na origem isolada `http://127.0.0.1:7731/apps/<slug>/` (nunca na 7730,
  onde está o token do LifeOS): `/apps/<slug>/` é a tela, `/apps/<slug>/api/` o servidor, `/apps/<slug>/<servico>/`
  um serviço com rota. O app recebe o prefixo em `LIFEOS_BASE`. O kit `@lifeos/ui` é servido em `/apps/_kit/` (o
  guia vivo em `/apps/_kit/guia/`).
- **Dados.** As pastas de cada app ficam em `~/.local/share/lifeos/apps/<slug>/` (`dados/app.db`, `arquivos/`). As
  migrações `servidor/migracoes/NNN-nome.sql` são aplicadas pelo LifeOS antes de subir, uma vez cada. O banco nunca é
  apagado nem recriado.

## 4. Apps, o índice

`#/apps` lista os apps plugin (`<pasta dos apps>/*/lifeos-app.json` com `infra/`) e os **em planejamento** (a pasta com
o contrato e `spec/`, ainda sem `infra/`). Não há mais app de notas nem app de projeto na lista.

- Três formatos (só ícone e nome, lista, cartões), guardados no navegador (`lifeos-apps-vista`).
- O cartão de um app plugin mostra o estado do container (ligado, ligando, desligado, erro); o de um app em
  planejamento, "em planejamento · etapa N de 7" ou "plano pronto".
- O alfinete fixa o app no menu principal (`PATCH /api/apps/:slug`, gravado em `apps_fixados` nas preferências).
- **Novo app** abre o chat com `/spec-plan` (seção 6). **Importar** traz um app de um `.zip`, de uma pasta ou de um
  repositório git (seção 7). Os botões "Instalar o app de exemplo" e "Exemplo com worker" instalam os modelos de
  `modelos/app-exemplo/` e `modelos/app-guarda-chuva/`.
- Um contrato inválido aparece embaixo da lista, com o motivo; o aviso do Docker parado, em cima.

## 5. A tela de um app

`#/apps/<slug>`:

- **App plugin:** o título e, embaixo, a barra do app (o estado, Ligar/Desligar, Reiniciar, abrir numa aba nova, os
  Logs por serviço, Internet, Exportar, Segredos e Permissões) e o próprio app num iframe do portão. O app recebe o tema
  por `?tema=` e por `postMessage`. Com plano e onda ativa, aparece "Construir a próxima onda".
- **App em planejamento:** onde a entrevista parou ("Continuar a entrevista") e o `plan/indice.md`, com "Construir a
  próxima onda" quando o plano está pronto.
- **No Início:** o widget do app é a rota `widget` do contrato, num iframe pequeno; sem ela (ou desligado), um cartão
  com o estado do container.

## 6. Criar, construir e subir: as três skills

1. **`/spec-plan`** (o botão Novo app, ou "quero um app para…" no chat): a entrevista em sete etapas (o que o app faz,
   quem usa, telas, como fica, o que guarda, arquitetura, plano). Cria a pasta por `mcp__lifeos__app_novo` (git
   próprio, contrato inicial) e grava `spec/` e `plan/`. O app aparece em Apps "em planejamento"; voltar com o mesmo
   nome continua de onde parou.
2. **`/construir-app <slug>`** ("Construir a próxima onda"): constrói só a onda ativa do plano, a partir do modelo
   `modelos/app-react/` (ou `app-python/`), sobe pelo `/subir-app`, confere pelo print (`mcp__lifeos__app_ver`, tela
   `plugin`) e pelos logs (`mcp__lifeos__app_logs`), marca a onda no plano, faz o commit no git do app e para com o
   "Teste da pessoa".
3. **`/subir-app <slug>`**: avalia o app (simples ou guarda-chuva), gera ou ajusta o `infra/`, sobe
   (`mcp__lifeos__app_subir`) e espera a saúde. Também traz um projeto que já existe em outra pasta.

**Promover a app** um artefato (Memória › Artefatos) abre o chat com `/spec-plan`, tendo o artefato como ponto de
partida da entrevista.

O Claude lê e altera o banco de um app por `mcp__lifeos__app_esquema`, `app_consultar` (só leitura) e `app_alterar`
(numa transação; fora de um pedido seu, para em Aprovações).

## 7. Importar e exportar

- **Exportar** (`GET /api/apps/:slug/exportar`): o `<slug>.zip` sem `node_modules`, `.venv`, `dist`, `.git` nem o kit
  copiado; com `?dados=1`, o `<slug>-com-dados.zip`, com o banco e os arquivos em `.lifeos-dados/` (nunca as chaves, os
  segredos nem as permissões).
- **Importar** (`POST /api/apps/importar`: o zip cru, `{ pasta }` ou `{ git }`): abre o pacote numa pasta temporária,
  valida o contrato e devolve o resumo (o que o app faz, simples ou guarda-chuva, permissões, internet, segredos,
  dados). Nada é instalado até `POST /api/apps/importar/:id/instalar`, que copia para a pasta dos apps (com " 2" no
  nome se já existe um igual), deixa as permissões desligadas e sobe. `DELETE /api/apps/importar/:id` desiste.

## 8. Internet, segredos e permissões

- **Internet:** um túnel só do ngrok, para o portão (spec §4.4). Pela internet passam só as `rotas.publicas` dos apps
  com a internet ligada (o resto dá 404), em `https://<dominio>/apps/<slug>/<rota>`, com a chave pública do app no
  cabeçalho `X-API-Key` (`LIFEOS_CHAVE_PUBLICA`). O domínio fixo vem de Configurações › Servidor local. Os apps com a
  internet ligada ficam em `<dados>/apps/internet.json` e voltam ao ar quando a ponte reinicia. Pelo Claude:
  `mcp__lifeos__app_tunel`.
- **Segredos:** os nomes vêm de `segredos` no contrato; a pessoa preenche na tela (menu › Segredos). O valor fica em
  `~/.local/share/lifeos/apps/<slug>/segredos.env` (permissão 600) e chega ao app como variável de ambiente; a API só
  diz o nome e se está preenchido.
- **Permissões:** o que o app pede em `permissoes` (`notas:<pasta>`, `agenda`, `email`, `claude`, `avisos`) começa
  desligado; a pessoa liga na tela (menu › Permissões). O app usa pela API do LifeOS para os apps, `/_lifeos/v1/`, que
  só escuta na rede do Docker (porta 7732) e confere a rede do app, a chave do app e a permissão.
- **Memória:** as tabelas e colunas que o app declara em `memoria` aparecem na Memória ao lado das notas.

## 9. O conversor de apps de notas

Para quem ainda tem um app de notas do jeito antigo (`.lifeos/apps/<slug>/app.yaml` com `pasta:`), o conversor
(`ponte/src/apps/converter-notas.ts`) gera o app plugin equivalente:

```
npm run converter-app -w ponte -- <slug> [--cofre <pasta do cofre>] [--apps <pasta dos apps>] [--backup <pasta>]
```

- Copia `modelos/app-react/` para `<pasta dos apps>/<slug>/` e escreve o contrato com o nome, a descrição e o ícone do
  manifesto antigo.
- As entidades saem das notas da pasta: uma por `tipo` do frontmatter (sem `tipo`, `registros`), com os campos tirados
  das propriedades e o tipo inferido (texto, número, data, sim/não, lista). `servidor/migracoes/001-entidades.sql` cria
  as tabelas e `002-notas.sql` insere uma linha por nota (com `titulo`, `corpo` e a coluna `nota`, o caminho da nota de
  origem); `servidor/entidades.json` guarda o esquema. A tela gerada é genérica (uma aba por entidade, a lista dos
  registros e um registro novo), o widget conta os registros, e a busca da Memória acha os registros pelo título e pelo
  texto (`memoria` no contrato). O app nasce com git próprio.
- As notas originais ficam no cofre como estão. O manifesto antigo vai para
  `~/lifeos-backups/apps-de-notas/<slug>-<AAAAMMDD-HHMMSS>/manifesto/` (nunca é apagado). Se algo falha no meio, a pasta
  gerada sai e o manifesto fica.
- Depois, suba o app pela tela de Apps ou pelo `/subir-app`, e confira que a contagem de linhas bate com a de notas.

Finanças e Treino, os apps de notas da demonstração, saíram na mesma onda: as notas `financas/` e `treino/` e as
skills `/check-financas`, `/pagar-contas` e `/treino` continuam como notas e skills comuns.

## 10. A API `/api/apps`

| Rota | O que faz |
|---|---|
| `GET /api/apps` | `{ apps, invalidos, docker }`: os apps plugin (com o estado vindo do Docker) e os em planejamento (`estado: "planejamento"`, `planejamento: { etapa, plano }`); também a fatia `apps` do estado |
| `GET /api/apps/:slug` | o app plugin ou em planejamento (404 se não existe); `?conferir=1` detecta o ngrok de novo |
| `PATCH /api/apps/:slug` | `{ fixado?, posicao? }`: fixa no menu principal e muda a ordem |
| `POST /api/apps/:slug/instalar` | instala um modelo de exemplo (`exemplo`, `exemplo-worker`) e sobe |
| `POST /api/apps/:slug/ligar` · `desligar` · `reiniciar` · `reconstruir` | o app plugin, com o estado |
| `GET /api/apps/:slug/logs?linhas=&servico=` | `{ linhas, servicos }` (até 2000 linhas) |
| `GET` · `POST /api/apps/:slug/internet` | a internet do app (`{ ligar }`) |
| `GET` · `PUT /api/apps/:slug/segredos` | os nomes e se estão preenchidos; gravar os valores |
| `GET` · `PUT /api/apps/:slug/permissoes` | as permissões pedidas e concedidas |
| `GET /api/apps/:slug/plano` | `{ slug, nome, etapa, indice }` (o `plan/indice.md`) |
| `GET /api/apps/:slug/exportar?dados=1` | o zip |
| `POST /api/apps/importar`, `POST /api/apps/importar/:id/instalar`, `DELETE /api/apps/importar/:id` | importar |

Cada mudança de estado vai pelo SSE `app` (`{ slug, app }`); instalar avisa também o `muda` `{ recurso: "apps" }`.

Saíram na onda 6.2, com o jeito antigo: `DELETE /api/apps/:slug`, `PATCH /api/apps/:slug/registros`,
`POST /api/apps/:slug/importar` (o extrato), `/api/apps/:slug/projeto/*`, o SSE `app-projeto`, as rotas
`/app/<slug>/vista` e `/app/<slug>/widget` da 7731, as ferramentas `mcp__lifeos__app_registrar` e
`mcp__lifeos__app_projeto`, a faixa de portas 7740–7799 (`LIFEOS_APPS_PORTAS`) e o kit das vistas
(`front/assets/apps-kit/`).
