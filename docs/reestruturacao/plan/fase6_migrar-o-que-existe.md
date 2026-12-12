# Fase 6: Migrar o que existe

Objetivo: ter o Criativos e os apps de notas no padrão novo, e tarefas, hábitos e foco guardados no banco, sem perder
nada; e tirar o jeito antigo de fazer app.
Depende de: 5.

## Onda 6.1: o Criativos no padrão novo
Status: concluída
Objetivo: o Criativos (hoje app de projeto com 3 processos soltos) roda como app plugin em guarda-chuva, com os dados e o endpoint de antes.
Depende de: 5.3.
Ler antes: spec §3, §4.2, §4.4; o manifesto atual do Criativos (`~/lifeos/.lifeos/apps/criativos/`) e `docs/apps-projeto.md`.
Escopo:
  Backend: `ponte/src/apps/` (só se a conversão revelar algo que falta no padrão)
  Frontend: nenhum
  Dados: os dados atuais do Criativos (banco e arquivos do projeto), copiados para o volume do app
  Não tocar: o código do projeto original (`~/projects/content-modeling`); a conversão é feita numa cópia em `~/lifeos-apps/criativos/`
Tarefas:
1. A conversão é feita pelo Claude do LifeOS com o `/subir-app` (a pessoa pede no chat); esta onda prepara e confere: o passo a passo de conversão de projeto existente na skill `subir-app` (copiar o código, escrever o contrato, `LIFEOS_BASE`, guarda-chuva backend Python + worker + tela React, ffmpeg).
2. Migração dos dados: copiar o banco e as mídias do projeto para o volume do app, com conferência de contagem antes e depois.
3. O endpoint público vira rota pública (`/apps/criativos/api/criativos`) com a chave nova; a tela mostra o endereço novo para atualizar a automação.
4. Quando o novo estiver no ar e conferido, o app de projeto antigo é desligado (não apagado) e some da lista.
Aceite técnico:
* Mesma quantidade de criativos antes e depois; um link novo enviado pelo endpoint público é baixado, transcrito e aparece na tela.
Entrega: o Criativos no padrão, sem perder nada.
Teste da pessoa:
1. No chat, peça "converte o Criativos para o padrão novo".
2. No fim, abra o Criativos em Apps: os criativos de antes estão lá.
3. Mande um link novo pela sua automação, com o endereço novo: ele aparece no app.
Feito (12/12/2026): convertido seguindo o `/subir-app` ("Projeto que já existe"), que ganhou o que faltou no teste
real: a cópia respeita o `.gitignore` do projeto e deixa de fora as pastas de dados (o `storage/` tinha 4,6 GB), as
dependências vão para a raiz sem as bibliotecas de GPU, a chave de escrita do próprio app sai no LifeOS, a fila dentro
do processo vira o serviço `worker` (a fila é o banco), o prefixo por um tratador em volta do app, o Node 22 por um
Dockerfile à mão, e duas seções novas: "Trazer os dados do original" e "Trocar um app antigo pelo novo, com o mesmo
slug". O app (`~/lifeos-apps/criativos`, git próprio) é guarda-chuva: `app` (o FastAPI do projeto embaixo de
`/apps/criativos/api/` e a tela React construída) e `worker` (yt-dlp, ffmpeg e Whisper na CPU), sem segredos, com a
rota pública `api/criativos` (`X-API-Key` = a chave do LifeOS). Troca: subiu como `criativos-novo` com uma cópia dos
dados e um link de teste processado; depois o antigo foi desligado e o manifesto foi para um backup, o novo virou
`criativos` e os dados foram copiados de novo do original parado (20 criativos, 21.658 frames, 21.678 arquivos,
4,8 GB, iguais antes e depois). Nada mudou no código da ponte: a conversão não revelou falta no padrão. Fica para a
6.2: o manifesto movido à mão não some do portão até a ponte reler (a exclusão pela lixeira faz isso).

## Onda 6.2: apps de notas no padrão novo e o fim do jeito antigo
Status: concluída
Objetivo: os apps de notas (manifestos com blocos) viram apps plugin, e o código do jeito antigo sai.
Depende de: 6.1.
Ler antes: spec §5, §10 (módulos que saem); `docs/08-apps.md`; `ponte/src/apps/blocos.ts`, `resolver.ts`.
Escopo:
  Backend: `ponte/src/apps/` (remover `processos.ts`, `projetos.ts`, `blocos.ts`, `resolver.ts`, `consulta.ts`, `vista*.ts`, a parte de projeto do `manifesto.ts`), `ponte/src/motor/claude/ferramentas.ts` (`app_registrar`, `app_projeto`)
  Frontend: `front/assets/paginas/apps-vida.js`, `_apps-vista.js`, `_apps-projeto.js` (remover), `_apps.js`
  Dados: as notas de cada app de notas viram linhas no banco do app novo; as notas originais ficam no cofre, marcadas como migradas
  Não tocar: as notas que são nota de verdade (diário, ideias, pessoas, leituras)
Tarefas:
1. Conversor: para cada app de notas instalado, gerar um app plugin (template React) com as entidades a partir das propriedades das notas e importar as notas como linhas; a tela nova segue o guia.
2. A skill `criar-app` antiga sai do cofre-modelo e do cofre real; "Promover a app" num artefato passa a abrir o `/spec-plan` com o artefato como ponto de partida.
3. Remover o código do jeito antigo e os testes dele; a lista de Apps mostra só apps plugin.
4. Atualizar `docs/08-apps.md`, `docs/apps-projeto.md` (vira histórico) e o README.
5. Testes: o conversor gera um app válido e a contagem de linhas bate com a de notas.
Aceite técnico:
* `npm test` verde sem os módulos antigos; nenhum import sobrando; os apps convertidos abrem com os dados.
Entrega: um jeito só de fazer app.
Teste da pessoa:
1. Abra Apps: os apps de antes estão lá, agora com a cara nova.
2. Abra um deles: os dados de antes aparecem.
3. Crie um registro novo: ele fica salvo depois de reiniciar o app.
Feito (12/12/2026): um jeito só de fazer app.
- Conversor: `ponte/src/apps/converter-notas.ts` (`npm run converter-app -w ponte -- <slug> [--cofre] [--apps]
  [--backup]`). Gera o app plugin a partir de `modelos/app-react/`: uma entidade por `tipo` das notas (sem `tipo`,
  `registros`), campos das propriedades com o tipo inferido (texto, número, data, sim/não, lista), `001-entidades.sql` e
  `002-notas.sql` (uma linha por nota, com a coluna `nota` = o caminho de origem), `servidor/entidades.json`, tela
  genérica (aba por entidade, lista e registro novo), widget com a contagem, `memoria` no contrato e git próprio. As
  notas ficam como estão (o usuário pediu assim, no lugar de "marcadas como migradas"); o manifesto vai para
  `~/lifeos-backups/apps-de-notas/<slug>-<data>/`. Teste: `tests/ponte/apps-converter-notas.test.ts` (contrato válido,
  banco migrado com `migrarBancoDoApp`, linhas = notas, a API gerada abre com os dados e um registro novo fica depois
  de reabrir; também com o app Finanças do `tests/cofre-teste`). O cofre real não tinha app de notas: nada a converter.
- Finanças e Treino (apps de notas da demonstração, em `semente/demo/.lifeos/apps/`) saíram: as notas e as skills
  ficam como notas e skills comuns, e quem quiser um app delas usa o conversor (um app plugin de exemplo pediria Docker
  na demonstração).
- Saiu a skill `criar-app` (do cofre-modelo e do cofre real, para `~/lifeos-backups/`); "Promover a app" num artefato
  abre o `/spec-plan` com o artefato como ponto de partida; o simulado pergunta pelo `/spec-plan`.
- Saiu o código do jeito antigo: `processos.ts`, `projetos.ts`, `blocos.ts`, `resolver.ts`, `consulta.ts`, `vista.ts`,
  `vista-origem.ts`, `servico.ts`, `importar.ts`, `csv.ts`, `motor/claude/manifesto.ts`; `ver.ts` ficou só com o
  print do app plugin; as ferramentas `app_registrar` e `app_projeto`, o tipo `app` da lixeira e o "dono da pasta do
  app" do gancho; as rotas `DELETE /api/apps/:slug`, `/registros`, `/importar` (extrato), `/projeto/*`, o SSE
  `app-projeto`, `/app/<slug>/vista|widget` da 7731 e a faixa 7740–7799 (`LIFEOS_APPS_PORTAS`). No `portao.ts` só
  saiu a rota de processo (o tipo `EstadoDoProcesso` passou a morar nele); no `tunel.ts`, só os comentários. Front:
  saíram `_apps-projeto.js`, `_apps-vista.js`, `apps-vida.js`, os dados de exemplo dos apps, `tres-vida.js`, o kit das
  vistas e a janela do `/criar-app`; Apps lista só apps plugin e em planejamento, e fixar no menu vale para eles.
- Ficaram, inofensivos sem manifestos: a leitura de `.lifeos/apps/*/app.yaml` no cofre (`donoApp`) e no índice, e a
  migração de cofre do terminal livre.


## Onda 6.3: tarefas no banco
Status: concluída
Objetivo: as tarefas saem das notas e vão para o banco do LifeOS, com a tela de tarefas igual.
Depende de: 6.2.
Ler antes: spec §5 (assumido); `ponte/src/dominio/tarefas.ts`, `repeticao.ts`; `docs/cofre.md` (formato das tarefas).
Escopo:
  Backend: `ponte/src/dominio/tarefas.ts`, migração nova no `lifeos.db` (faixa 100)
  Frontend: nenhum (a API continua igual)
  Dados: tabela `tarefas` no `lifeos.db`; as notas de tarefas ficam no cofre como arquivo, marcadas como migradas
  Não tocar: a API pública de tarefas (mesmas rotas e formato)
Tarefas:
1. Migração: tabela `tarefas` com todos os campos de hoje (título, prazo, repetição, contexto, feita, links).
2. Importar as tarefas das notas na primeira subida, com conferência de contagem e um relatório em Entregas.
3. `dominio/tarefas.ts` passa a ler e gravar no banco; "Exportar para nota" quando a pessoa pedir.
4. O Claude usa as ferramentas de tarefa de sempre (`tarefas_criar`, `tarefas_atualizar`), agora no banco.
5. Testes: os testes atuais de tarefas passam com o banco; a importação não duplica ao rodar duas vezes.
Aceite técnico:
* Mesma quantidade de tarefas abertas e feitas antes e depois; a tela de tarefas igual no print.
Entrega: tarefas guardadas no banco, sem diferença para a pessoa.
Teste da pessoa:
1. Abra as tarefas: estão todas lá.
2. Crie uma tarefa com prazo amanhã e marque outra como feita.
3. Reinicie o LifeOS: tudo continua igual.
Feito (12/12/2026): tabela `tarefas` (migração `120-tarefas.sql`, com `importacao_origens` e `importacoes_cofre`);
`dominio/tarefas.ts` lê e grava no banco; as listas continuam notas. A importação roda sozinha na primeira leitura,
**só lê** o cofre (as notas ficam como estavam, sem marca: nada a commitar nem a desfazer), confere total, abertas e
feitas, grava o relatório em `importacoes_cofre` e numa entrega ("Tarefas no banco do LifeOS"); nota que não dá
para ler fica de fora e entra no relatório. Depois disso, cada leitura importa só caminhos novos (a triagem da caixa
de entrada ainda escreve tarefa como nota); nota já importada não é relida. Excluir guarda a tarefa no banco
(`excluida`), sem lixeira. "Exportar para nota": `POST /api/tarefas/exportar` grava `tarefas/exportadas/<data-hora>.md`.
O serviço `tarefas` ganhou `listar` e `listas` (os lembretes e o e-mail leem do banco).

## Onda 6.4: hábitos e foco no banco
Status: concluída
Objetivo: hábitos e foco saem das notas e vão para o banco do LifeOS, com as telas iguais.
Depende de: 6.3.
Ler antes: spec §5 (assumido); `ponte/src/dominio/habitos.ts`, `foco.ts`.
Escopo:
  Backend: `ponte/src/dominio/habitos.ts`, `foco.ts`, migração no `lifeos.db`
  Frontend: nenhum
  Dados: tabelas `habitos`, `habitos_registros`, `foco_sessoes`
  Não tocar: o diário (continua nota)
Tarefas:
1. Migrações e importação das notas, como na 6.3 (contagem, relatório, sem duplicar).
2. Os domínios passam a ler e gravar no banco; o mapa de calor e as sequências continuam iguais.
3. Testes: os atuais passam com o banco; sequências iguais antes e depois.
Aceite técnico:
* As sequências e o mapa de calor dos hábitos iguais no print antes e depois.
Entrega: os dados estruturados nativos fora das notas.
Teste da pessoa:
1. Abra os hábitos: as sequências estão iguais.
2. Marque um hábito de hoje e faça uma sessão de foco de 1 minuto.
3. Reinicie o LifeOS: tudo continua lá.
Feito (12/12/2026): tabelas `habitos`, `habitos_registros` e `foco_sessoes` (migração `130-habitos-foco.sql`);
`dominio/habitos.ts` e `foco.ts` leem e gravam no banco. A importação é a da 6.3: só lê `habitos/<slug>.md`,
`habitos/registro.jsonl` e `foco/registro.jsonl` (ficam como estavam), cada linha do `.jsonl` tem a sua chave (hash
da linha e a vez em que aparece), e na primeira vez confere, além das contagens, as sequências, os números e o mapa de
calor (calculados das notas e do banco) e os totais do foco; relatório em `importacoes_cofre` e em duas entregas.
"Exportar para nota": `POST /api/habitos/exportar` e `POST /api/foco/exportar` (`habitos/exportados/`, `foco/exportados/`).
Fica para depois (fora do escopo desta onda): as skills que liam `tarefas/`, `habitos/registro.jsonl` e
`foco/registro.jsonl` direto do cofre (`/resumo-do-dia`, `/planejar-semana`, `/diario`, `/revisar-habitos`) passam a ver
só o que havia até a migração; precisam de uma ferramenta de leitura (`tarefas_listar`, `habitos_listar`, `foco_listar`)
ou de ler pela API. A triagem da caixa de entrada ainda grava tarefa como nota (a importação a traz para o banco).
