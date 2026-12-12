# Exemplo com worker

Um app guarda-chuva mínimo do LifeOS (docs/reestruturacao/spec.md §4.2): três serviços, cada um no seu container, na
rede só do app. O `infra/` não vem pronto: o contrato pede `"infra": "gerada"` e o LifeOS gera o `compose.yaml` e o
`Dockerfile.node` a cada subida (`ponte/src/apps/infra.ts`).

- `app`: a API e a página (`servidor/api.mjs`). `POST /apps/exemplo-worker/api/tarefas` `{ "texto": "lavar a louça" }`
  grava a tarefa como pendente no banco e põe o número dela na fila.
- `worker`: o mesmo código, outra entrada (`servidor/worker.mjs`): espera na fila (`BRPOP`) e marca cada tarefa como
  feita, com quem fez e quando. Sem tarefa por 5 s, faz as pendentes que ficaram de fora da fila.
- `fila`: o redis padrão do LifeOS (`redis:7-alpine`), com os dados em `~/.local/share/lifeos/apps/exemplo-worker/redis/`.

O banco é um SQLite só deste app (`~/.local/share/lifeos/apps/exemplo-worker/dados/app.db`), montado em `/dados` na
API e no worker; as tabelas vêm de `servidor/migracoes/`, que o LifeOS aplica antes de subir. O cliente do redis é
`servidor/fila.mjs` (o protocolo, sem dependências).

Instale pela tela de Apps ("Instalar o Exemplo com worker"): ele aparece com três pontos (app, worker, fila). Derrubar
um serviço fora do LifeOS (`docker kill` do worker) não derruba os outros, e o LifeOS religa só ele.
