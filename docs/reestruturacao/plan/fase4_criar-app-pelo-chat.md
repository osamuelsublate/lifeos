# Fase 4: Criar app pelo chat

Objetivo: pedir um app no chat e passar por entrevista, plano, construção onda a onda e subida, tudo pelo Claude do
LifeOS; e importar ou exportar um app.
Depende de: 3.

## Onda 4.1: `/spec-plan` dentro do LifeOS
Status: concluída
Objetivo: "Novo app" e "quero um app para..." abrem a entrevista do `/spec-plan`, que grava `spec/` e `plan/` na pasta do app novo.
Depende de: 3.4.
Ler antes: spec §7; a skill `spec-plan` (`~/.claude/skills/spec-plan/` e `github.com/osamuelsublate/spec-plan`), em especial `etapas/6-arquitetura.md` e `etapas/7-plano.md`.
Escopo:
  Backend: `ponte/src/apps/apps-plugin.ts` (criar a pasta e o git do app novo), `ponte/src/motor/claude/ferramentas.ts` (`app_novo`)
  Frontend: `front/assets/paginas/apps-novos.js` (o botão "Novo app")
  Dados: nenhum
  Não tocar: o resto das skills do cofre
Tarefas:
1. Copiar a `spec-plan` para `cofre-modelo/.claude/skills/spec-plan/` e para o cofre real, com a etapa 6 fixa no padrão do LifeOS (React + `@lifeos/ui`, servidor Node ou Python, SQLite/TinyDB ou guarda-chuva, `LIFEOS_BASE`, contrato) e a etapa 7 citando o template.
2. Ferramenta `app_novo` (nome, slug): cria `~/lifeos-apps/<slug>/` com `git init` e o `lifeos-app.json` inicial; a entrevista grava `spec/` e `plan/` ali (a ferramenta de arquivo pode escrever na pasta do app).
3. "Novo app" abre o chat com `/spec-plan` e o nome; a entrevista continua de onde parou se a pessoa voltar.
4. Em Apps, o app em planejamento aparece como "em planejamento", com o link para `plan/indice.md`.
5. Testes: `app_novo` cria a pasta com o git e o contrato válido; recusa slug repetido.
Aceite técnico:
* Uma entrevista simulada (motor falso) grava os 6 arquivos de `spec/` e o `plan/` na pasta do app.
Entrega: a porta de entrada de todo app novo.
Teste da pessoa:
1. Em Apps, clique em "Novo app" e diga "um app para controlar minhas plantas".
2. O Claude deve começar a entrevista ("O que o app faz").
3. Responda até o fim: em Apps aparece "Plantas · em planejamento" com o plano.
4. Tente criar outro app com o mesmo nome: deve aparecer "Já existe um app Plantas".
Feito (12/12/2026):
* A criação mora em `ponte/src/apps/novo-app.ts` (e não em `apps-plugin.ts`): pasta, `git init`, contrato inicial,
  `README.md`, `spec/`; "em planejamento" = contrato válido + `spec/` sem `infra/`. `app_novo` em `ferramentas.ts`
  (em `NUNCA_LIVRES`: livre num pedido seu, espera numa sugestão, rotina ou tarefa).
* A trava de caminho deixa `spec/` e `plan/` de um app em planejamento sem o terminal livre (uma sugestão), e o motor
  põe a pasta dos apps em `additionalDirectories` quando o terminal não é livre; depois de ler um conector, escrever
  ali espera o ok (o plano vira código no `/construir-app`). O `Stop` faz commit no git do app.
* Lista de Apps: `GET /api/apps` traz o app em planejamento (`estado: "planejamento"`, `planejamento: { etapa, plano }`)
  e o tira dos inválidos; `GET /api/apps/:slug/plano` devolve o `plan/indice.md`, mostrado na tela do app com
  "Continuar a entrevista".
* O botão "Novo app" fica em `front/assets/paginas/apps.js` (chama `novoAppPeloChat` de `apps-novos.js`); a janela
  antiga do `/criar-app` segue para "Promover a app" até a fase 6.
* Assumido: a skill não cria `CLAUDE.md` na pasta do app (o Claude do LifeOS roda no cofre); o `allowed-tools` cita
  `~/lifeos-apps` (com outro `LIFEOS_APPS_PASTA`, quem libera é a trava da ponte); o template `modelos/app-react/`
  ainda não existe (vem na 2.3).

## Onda 4.2: `/construir-app`
Status: concluída
Objetivo: o Claude constrói a onda ativa do plano de um app, confere pelo print e pelos logs e para para a pessoa testar.
Depende de: 4.1.
Ler antes: spec §7; `docs/reestruturacao/plan/indice.md` (o formato de "Onde estamos"); `modelos/app-react/GUIA.md`.
Escopo:
  Backend: `ponte/src/motor/claude/ferramentas.ts` (`app_ver` para apps plugin)
  Frontend: `front/assets/paginas/_apps-plugin.js` (botão "Construir a próxima onda")
  Dados: nenhum
  Não tocar: o `/spec-plan`
Tarefas:
1. Skill `cofre-modelo/.claude/skills/construir-app/SKILL.md`: lê `plan/indice.md`, executa só a onda ativa a partir do template, sobe pelo LifeOS, confere com `app_ver` (print) e `app_logs`, atualiza o status no plano, faz commit no git do app e entrega o "Teste da pessoa" da onda.
2. `app_ver` passa a tirar print de apps plugin pelo portão (com `caminho`).
3. Botão "Construir a próxima onda" na tela do app em construção (abre o chat com `/construir-app <slug>`), com a onda ativa visível.
4. Copiar a skill para o cofre real.
5. Testes: a skill é válida (frontmatter, `allowed-tools`); `app_ver` monta a URL do portão.
Aceite técnico:
* Com o motor falso, a skill segue a sequência ler plano → construir → subir → print → atualizar plano.
Entrega: a construção onda a onda pelo chat.
Teste da pessoa:
1. No app Plantas, clique em "Construir a próxima onda".
2. O Claude trabalha e, no fim, mostra o print e o "Teste da pessoa" da onda 1.1.
3. Abra o app em Apps e faça o teste: deve funcionar como descrito.
Feito (12/12/2026):
* Skill `cofre-modelo/.claude/skills/construir-app/SKILL.md` (e no cofre real): lê o "Onde estamos", só a onda ativa,
  parte de `modelos/app-react/` (ou `app-python/`; sem eles, `app-exemplo/`, em `$LIFEOS_MODELOS`), sobe, confere com
  `app_ver` (`tela: plugin`) e os logs, marca a onda e o "Onde estamos", faz o commit no git do app e entrega o "Teste
  da pessoa". O motor passa `LIFEOS_MODELOS` ao Claude Code.
* `app_ver` com `tela: plugin`: print pelo portão (`http://127.0.0.1:<portaArtefatos>/apps/<slug>/<caminho>`,
  `urlDoPortao`/`verPlugin` em `apps/ver.ts`); recusa o app fora do ar, dizendo para subir.
* `app_instalar` (mínima, até o `app_subir` da 4.3): sobe ou reconstrói um app da pasta dos apps pelo serviço
  `apps-plugin` que já existia (`ligar`/`reconstruir`, sem mudar `apps-plugin.ts`), espera a saúde e devolve o estado,
  o endereço e as últimas linhas do log. Em `NUNCA_LIVRES` e `ESPERAM_DEPOIS_DE_CONECTOR` (roda o código do app).
* A onda ativa: `ondaDoPlano` em `apps/novo-app.ts`; `planejamento.onda` na lista; `GET /api/apps/:slug/plano` vale
  também para o app em construção (com `infra/` e `plan/`) e traz `fase`, `onda`, `ultima` e `construcao`.
* Tela (`apps-novos.js`): "Construir a próxima onda · N.M" no app em planejamento com o plano pronto e no título do
  app plugin com plano e onda ativa; abre o chat com `/construir-app <slug>`.
* Assumido: com `infra/` (vindo do modelo na primeira onda) o app sai de "em planejamento" e vira app no container; o
  commit da onda é da skill (o `Stop` só faz commit no app em planejamento); "registrar" não existe à parte (o app
  aparece em Apps pela pasta).

## Onda 4.3: `/subir-app`
Status: concluída
Objetivo: o Claude avalia o app, gera a infraestrutura certa (simples ou guarda-chuva), sobe e entrega o endereço.
Depende de: 4.2.
Ler antes: spec §4.2, §7; `ponte/src/apps/infra.ts`.
Escopo:
  Backend: `ponte/src/motor/claude/ferramentas.ts` (`app_subir`, `app_logs`)
  Frontend: nenhum
  Dados: nenhum
  Não tocar: o portão e o túnel
Tarefas:
1. Skill `subir-app`: lê contrato, dependências e `spec/arquitetura.md`; decide simples ou guarda-chuva; gera ou ajusta `infra/` (usando `infra.ts` pela ferramenta); sobe; confere saúde, print e logs; corrige até subir (no máximo 3 rodadas, depois explica o que falta).
2. Ferramentas `app_subir` (instalar ou reconstruir) e `app_logs` (por serviço).
3. `/construir-app` chama `/subir-app` ao fim de cada onda.
4. Copiar a skill para o cofre real; a `criar-app` antiga continua só até a fase 6.
5. Testes: `app_subir` com o `docker` falso; mensagens de erro de build chegam ao Claude.
Aceite técnico:
* Um app com Dockerfile quebrado: o Claude lê o erro pelo `app_logs`, corrige e sobe.
Entrega: qualquer app no padrão sobe pelo chat.
Teste da pessoa:
1. No chat, peça "sobe o app Plantas de novo".
2. O Claude deve dizer o que avaliou (simples, com SQLite), subir e mostrar o endereço.
Feito (12/12/2026):
* Skill `cofre-modelo/.claude/skills/subir-app/SKILL.md` (e no cofre real): avalia (contrato, dependências,
  `spec/arquitetura.md`, `infra/`), decide simples ou guarda-chuva e ajusta o contrato (`servicos`, `dados.banco`,
  `ferramentas: ["ffmpeg"]`), gera o `infra/` por `app_subir` com `apenas_infra`, sobe, confere (estado de cada
  serviço, `app_logs`, `app_ver`) e corrige até 3 rodadas; depois, `tipo: problema` com o que falta. A seção "Projeto
  que já existe" (para a 6.1, o Criativos): `rsync` sem `.git`, `node_modules`, `.venv`, `dist`, `.env*` e bancos para
  `<pasta dos apps>/<slug>/`, `git init`, contrato, adaptação a `PORT`, `LIFEOS_BASE`, `LIFEOS_DB`, `LIFEOS_ARQUIVOS`,
  `REDIS_URL`/`DATABASE_URL` e `segredos`, sem tocar no original.
* `/construir-app` sobe pelos passos do `/subir-app` (sem a entrega dele) e usa `app_subir`/`app_logs`.
* `app_subir` (em `ferramentas.ts`, `subirAppPlugin`): confere o contrato (os motivos), avalia e conta os serviços,
  roda `prepararInfra` (gerado, em dia ou mantido à mão), sobe ou reconstrói pelo `apps-plugin`, espera a saúde do app
  e de cada serviço e devolve estado, endereço, log e, se falhou, as últimas 60 linhas da saída do `docker compose`.
  `app_instalar` virou apelido (o mesmo handler). Regras: `NUNCA_LIVRES` e `ESPERAM_DEPOIS_DE_CONECTOR`.
* `app_logs` (por `servico`, até 2000 linhas): o `logs` do `apps-plugin`, com a lista dos serviços e a saída da última
  subida que falhou. Em `SEMPRE_LIVRES`.
* O erro do build chega ao Claude: `docker.ts` lança `ErroDoDocker` com a saída inteira (as últimas 400 linhas de
  stdout e stderr) no `subir`/`reconstruir`; o `apps-plugin` guarda a da última subida que falhou (limpa na próxima) e
  a devolve em `logs().subida` (mudança mínima, sem tocar em rotas nem portão).
* Aceite com o Docker real (projeto `lifeos-teste-subir`, pasta temporária, portas 9610–9621): Dockerfile à mão com
  `RUN comando-que-nao-existe` → `app_subir` e `app_logs` trazem o `not found` e o `failed to solve` → corrigido, sobe
  e responde em `/apps/subir/`; tudo apagado no fim.
* Assumido: a imagem gerada não roda o build da tela (a skill manda construir `tela/dist` antes ou escrever o
  `Dockerfile.<runtime>` à mão, que o LifeOS mantém junto do compose gerado); os dados do projeto original não vêm na
  conversão (passo à parte); `segredos` ainda não chegam ao container (a skill só declara os nomes).

## Onda 4.4: importar e exportar
Status: concluída
Objetivo: mandar um app para um amigo e trazer o app de um amigo, com o ok da pessoa antes de subir.
Depende de: 4.3.
Ler antes: spec §3.4, §3.2 (`permissoes`, `segredos`, `rotas.publicas`).
Escopo:
  Backend: `ponte/src/apps/` (novo `pacote.ts`), `ponte/src/api/apps.ts`
  Frontend: `front/assets/paginas/apps-novos.js` (Importar), menu do app (Exportar)
  Dados: nenhum
  Não tocar: o motor do Claude
Tarefas:
1. `GET /api/apps/:slug/exportar` (zip sem `node_modules`, `.venv`, dados; `?dados=1` junta banco e arquivos).
2. `POST /api/apps/importar` (zip, pasta local ou endereço git): extrai numa pasta temporária, valida o contrato, recusa caminho absoluto e arquivos fora da pasta (zip slip), mostra o resumo (o que faz, permissões, internet, segredos).
3. Tela de importação: o resumo e "Instalar"; só então copia para `~/lifeos-apps/<slug>/` e chama o `/subir-app`.
4. Testes: zip com `../` recusado; contrato inválido recusado com o motivo; exportar e importar de volta dá o mesmo app.
Aceite técnico:
* Exportar o Plantas, apagar, importar o zip: sobe igual; com `?dados=1`, os dados voltam.
Entrega: apps portáteis entre LifeOS.
Teste da pessoa:
1. No app Plantas, menu › Exportar: baixa `plantas.zip`.
2. Em Apps › Importar, escolha o zip: aparece o resumo do que o app pede.
3. Clique em Instalar: o app sobe com outro nome se já existir ("Plantas 2").
4. Importe um zip qualquer que não é app: deve aparecer "Este arquivo não é um app do LifeOS (falta o lifeos-app.json)".
Feito (12/12/2026):
* `ponte/src/apps/pacote.ts`: o zip é lido e escrito ali mesmo, com o `zlib` do Node (a máquina não tem `zip`/`unzip`
  e nenhuma dependência nova entrou; só o formato clássico, sem ZIP64).
* Exportar (`GET /api/apps/:slug/exportar`, `?dados=1`): os arquivos na raiz do zip, sem `node_modules`, `.venv`,
  `__pycache__`, `dist` (a não ser a pasta de uma tela `estatico`), `tela/vendor`, `.git`, `.env` e links. Com dados,
  `.lifeos-dados/dados/` (o SQLite copiado por `VACUUM INTO`, com o WAL) e `.lifeos-dados/arquivos/`; nunca a chave da
  API, a chave pública, os segredos, as permissões nem a senha do Postgres (moram na raiz da pasta de dados).
* Importar (`POST /api/apps/importar`: o zip cru, `{ pasta }` ou `{ git }` só `https://`, clone raso): numa pasta
  temporária, recusa caminho absoluto, `..`, arquivo fora da pasta, link simbólico (zip e pasta), senha, compressão
  desconhecida, arquivos demais, o total acima de 500 MB (zip até 200 MB) e o arquivo que descompacta mais do que diz;
  aceita o app na raiz ou numa pasta só (o "Download ZIP" do GitHub); valida o contrato (os motivos) e o `infra/`.
  O resumo: o que faz, simples ou guarda-chuva (os serviços), banco, permissões, internet (`rotas.publicas`),
  segredos, dados, tamanho e o aviso do `infra/` escrito à mão.
* `POST /api/apps/importar/:id/instalar`: confere o Docker, copia para `<pasta dos apps>/<slug>/` ("-2"/" 2" se o slug
  já existe na pasta ou no cofre), `git init` com o commit "Importado", os dados para a pasta de dados (o que já
  estava lá vai para `antes-da-importacao-<data>/`), as permissões gravadas vazias e sobe pelo `ligar` do
  `apps-plugin` (o mesmo do `app_subir`). `DELETE /api/apps/importar/:id` desiste; a importação vence em 1 h.
* Tela: botão Importar em Apps (`_apps-importar.js`: .zip, pasta ou git → o resumo → Instalar) e o botão Exportar na
  barra do app (menu: Exportar / Exportar com dados).
* Testes: `tests/ponte/apps-pacote.test.ts`. Aceite com o Docker real (projetos `lifeos-teste-`, portas 9680–9691):
  o exemplo exportado, apagado e importado sobe vazio; importado de novo entra como "Exemplo 2" e sobe; com dados, o
  item volta. Tudo de teste apagado.
