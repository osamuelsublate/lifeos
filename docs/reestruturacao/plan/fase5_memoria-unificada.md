# Fase 5: Memória unificada

Objetivo: perguntar ao Claude sobre os dados de qualquer app, achar registros de apps na busca da Memória junto com as
notas, e cada app só ver do LifeOS o que tem permissão.
Depende de: 4.

## Onda 5.1: o Claude dentro dos apps
Status: concluída (12/12/2026). Ficaram para depois: TinyDB e Postgres (as ferramentas respondem "ainda só SQLite") e
`app_logs` (onda 4.3). A lógica está em `ponte/src/apps/claude-app.ts`; a leitura livre vale para a pasta dos apps
(`LIFEOS_APPS_PASTA`), sem `.env*` nem `.git/`; a prévia entra na `entrada` mostrada em Aprovações (`previa`, `app`).
Objetivo: o Claude vê as tabelas, consulta e (com aprovação quando preciso) altera o banco de um app, e lê código, spec, plan e logs dele.
Depende de: 4.4.
Ler antes: spec §6.1; `docs/integracao-com-o-claude.md` (aprovações e a trava de conector); `ponte/src/motor/claude/aprovacao.ts`, `trava.ts`.
Escopo:
  Backend: `ponte/src/motor/claude/ferramentas.ts`, `ponte/src/apps/dados-app.ts`, `ponte/src/contrato/aprovacao.ts`
  Frontend: `front/assets/paginas/aprovacoes.js` (como mostrar uma alteração de banco)
  Dados: nenhum novo
  Não tocar: o índice de busca (é a 5.2)
Tarefas:
1. `app_esquema` (tabelas, colunas, quantidade de linhas) e `app_consultar` (só `SELECT`, banco aberto em modo leitura, até 500 linhas, tempo máximo) para SQLite; TinyDB e Postgres pelo mesmo contrato.
2. `app_alterar` (INSERT/UPDATE/DELETE numa transação): livre num pedido seu; em Aprovações nos outros casos e depois de ler conector, com a prévia das linhas afetadas.
3. Leitura livre da pasta do app pelas ferramentas de arquivo (já fora do cofre); `app_logs` da 4.3.
4. O `prompt.ts` lista os apps instalados (nome, slug, o que fazem, banco) para o Claude saber onde procurar.
5. Testes: `app_consultar` recusa escrita; `app_alterar` vai para Aprovações numa rotina; a prévia mostra as linhas.
Aceite técnico:
* Numa conversa (motor falso), "quantas plantas eu reguei essa semana?" vira `app_esquema` + `app_consultar` no app certo.
Entrega: o Claude respondendo e mexendo nos dados dos apps.
Teste da pessoa:
1. No chat, pergunte "quantos itens tem no app Exemplo?".
2. O Claude deve responder com o número certo.
3. Peça "apaga o item comprar pão": o item some do app.
4. Numa rotina que tenta apagar um item: deve aparecer o pedido em Aprovações com a prévia.

## Onda 5.2: busca unificada
Status: concluída (12/12/2026). A lógica está em `ponte/src/apps/memoria-app.ts` (tabelas `indice_apps` e
`indice_apps_fts`, migração 610); o banco do app é lido em modo leitura e só nas colunas declaradas. Reindexa ao
ligar, a cada 5 min, a cada `muda` de `apps` (instalar, ligar, desligar) e antes de cada busca, só nos apps cujo
banco mudou de data ou tamanho (o item novo aparece na hora); o gancho da 5.3 é
`ctx.servicos.get("memoriaApps").avisar(slug)`. `GET /api/busca` traz `apps: { total, resultados }` (só com texto
livre, sem filtro de nota). O `memoria` do contrato ficou `{ tabela, id?, titulo, texto[], link? }`, todos nomes de
coluna (o `titulo` é a coluna do título; `id` padrão `id`, senão `rowid`; `link` com `{id}`). Ficou para depois: o
`?id=` do `#/apps/<slug>?id=` ainda não chega à tela do app (o iframe é da 1.3), e TinyDB e Postgres.
Objetivo: a busca da Memória e o `/perguntar-memoria` acham notas e registros dos apps, com link para cada um.
Depende de: 5.1.
Ler antes: spec §6.2, §3.2 (`memoria`); `ponte/src/indice/` (o índice FTS de hoje); `docs/07-memoria.md`.
Escopo:
  Backend: `ponte/src/indice/`, `ponte/src/apps/` (novo `memoria-app.ts`)
  Frontend: `front/assets/paginas/memoria.js`, `front/assets/clientes/memoria.js`
  Dados: tabela nova no `lifeos.db` para os registros de app indexados (migração na faixa 600)
  Não tocar: o banco dos apps (só leitura)
Tarefas:
1. `memoria-app.ts`: para cada app com `memoria` no contrato, ler as tabelas e colunas declaradas e indexar no FTS com o tipo "app", o app, o id e o link para a tela do app (`#/apps/<slug>?id=`).
2. Reindexar quando o app muda (a cada 5 min ou por aviso do app pela API do LifeOS na 5.3) e ao instalar.
3. Busca da Memória: resultados de apps com o selo do app; `/perguntar-memoria` cita "registro do app X" com o link.
4. O app de exemplo declara `memoria` dos itens.
5. Testes: indexa só as colunas declaradas; registro apagado sai do índice; app desinstalado sai inteiro.
Aceite técnico:
* Buscar uma palavra que está numa nota e num item do Exemplo traz os dois, com os links certos.
Entrega: uma busca só para a vida inteira.
Teste da pessoa:
1. Adicione no app Exemplo o item "consulta no dentista".
2. Em Memória, busque "dentista".
3. Devem aparecer as notas e o item do app, com o selo "Exemplo"; clicar abre o app.

## Onda 5.3: permissões e a API do LifeOS para os apps
Status: concluída (12/12/2026). A API é um servidor à parte (`ponte/src/apps/api-dos-apps.ts`), que nunca passa pela
7730 nem pelo portão: escuta só no endereço do host na rede do Docker (o gateway da rede `bridge`, para onde
`host.docker.internal:host-gateway` aponta; `LIFEOS_APPS_API_HOST` troca), na porta `LIFEOS_APPS_API_PORTA` (7732),
e recusa `0.0.0.0` e `127.*`. Cada pedido: (1) o IP de origem tem de estar na rede `<prefixo><slug>-rede` de um app,
sem ser o gateway (é o que diz qual app pede; senão 403 `fora_da_rede`); (2) a chave desse app (`Authorization:
Bearer`; errada ou de outro app, 401); (3) a permissão pedida no contrato e concedida (senão 403 `sem_permissao` com
o motivo). As concessões e a chave (`chave-da-api`, 600) ficam em `<dados>/apps/<slug>/`, fora das pastas montadas
no container (`permissoes-app.ts`); `apps-plugin.ts` passa `LIFEOS_API` e `LIFEOS_CHAVE_APP` ao compose. Rotas:
`notas` e `notas/ler` (só as pastas concedidas, sem sair por link simbólico), `agenda`, `email` (ler, `email/:id` e
`email/rascunhos`; enviar não existe), `claude` (origem automática, sem ferramentas, gatilho "app X" em Atividade;
espera 90 s, depois `claude/:id`), `avisos` (o sino, até 20/min) e `memoria/avisar`. A tela: botão Permissões na
barra do app (`front/assets/paginas/_apps-permissoes.js`; `GET|PUT /api/apps/:slug/permissoes`). O contrato agora só
aceita `notas:<pasta>`, `agenda`, `email`, `claude` e `avisos`. Clientes prontos para copiar: `modelos/_cliente/
lifeos.ts` e `lifeos.py`. O compose do Exemplo ganhou `extra_hosts` e as duas variáveis; ficaram para a 2.3 o botão
"Me avisar" e o `"permissoes": ["avisos"]` no contrato do Exemplo, e para a 4.4 a tela de importação.
Objetivo: o app pede no contrato o que quer do LifeOS (notas, agenda, e-mail, Claude, avisos), a pessoa concede na tela, e o app usa uma API que só responde ao concedido.
Depende de: 5.2.
Ler antes: spec §6.3, §10 (API para os apps, segurança).
Escopo:
  Backend: `ponte/src/apps/` (novo `permissoes-app.ts`), nova rota `/_lifeos/v1/` só na rede do Docker
  Frontend: `front/assets/paginas/_apps-plugin.js` (menu › Permissões), tela de importação (4.4)
  Dados: concessões em `~/.local/share/lifeos/apps/<slug>/permissoes.json`
  Não tocar: o portão público
Tarefas:
1. A API dos apps escuta só para os containers (endereço do host na rede do Docker, `host.docker.internal`), com a chave do app (`LIFEOS_API`, `LIFEOS_CHAVE_APP`); fora disso, recusa.
2. Rotas v1: `notas` (ler as pastas concedidas), `agenda` (ler), `email` (ler e preparar rascunho, nunca enviar), `claude` (rodar um pedido curto, aparece em Atividade com a origem "app X"), `avisos` (notificação no sino).
3. Tela de permissões: o que o app pediu, liga/desliga cada uma; o pedido negado devolve 403 com o motivo.
4. Templates com um cliente pronto da API (`lifeos.notas.listar()` etc.).
5. Testes: sem permissão dá 403; chave de outro app dá 401; a rota não responde fora da rede do Docker.
Aceite técnico:
* O Exemplo pede `avisos`; concedido, o botão "Me avisar" do app gera um aviso no sino; negado, o app mostra "Sem permissão para avisar".
Entrega: apps que usam o LifeOS de forma segura.
Teste da pessoa:
1. Abra o app Exemplo › menu › Permissões: aparece "Mandar avisos: pedido".
2. Conceda e clique em "Me avisar" no app: chega um aviso no sino do LifeOS.
3. Tire a permissão e clique de novo: o app diz "Sem permissão para avisar".
