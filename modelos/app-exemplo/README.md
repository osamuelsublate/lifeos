# Exemplo

Um app mínimo no padrão novo do LifeOS (docs/reestruturacao/spec.md §3): o contrato `lifeos-app.json`, um servidor
Node sem dependências em `servidor/` e o `infra/` com o `Dockerfile` e o `compose.yaml`.

- `GET /apps/exemplo/` devolve a página (lista os itens e cria um novo); `GET /apps/exemplo/api/oi` devolve um JSON.
- `GET /apps/exemplo/api/itens` lista os itens; `POST /apps/exemplo/api/itens` `{ "texto": "comprar pão" }` cria um
  (texto obrigatório, até 200 caracteres; vazio dá 400 "Escreva alguma coisa").
- O banco é um SQLite só deste app: `~/.local/share/lifeos/apps/exemplo/dados/app.db`, montado no container em
  `/dados/app.db` (`LIFEOS_DB`). As tabelas vêm de `servidor/migracoes/NNN-nome.sql`, que o LifeOS aplica antes de
  subir, uma vez cada (registradas na tabela `_migracoes` do banco). Desligar, religar e reconstruir não apagam nada.
- Instale pela tela de Apps ("Instalar o app de exemplo"): o LifeOS copia esta pasta para `~/lifeos-apps/exemplo/`,
  sobe o projeto Compose `lifeos-exemplo` e mostra a página pelo portão (`http://127.0.0.1:7731/apps/exemplo/`).
