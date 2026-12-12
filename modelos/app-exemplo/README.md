# Exemplo

Um app mínimo no padrão novo do LifeOS (docs/reestruturacao/spec.md §3): o contrato `lifeos-app.json`, um servidor
Node sem dependências em `servidor/` e o `infra/` com o `Dockerfile` e o `compose.yaml`.

- `GET /apps/exemplo/` devolve a página; `GET /apps/exemplo/api/oi` devolve um JSON.
- Instale pela tela de Apps ("Instalar o app de exemplo"): o LifeOS copia esta pasta para `~/lifeos-apps/exemplo/`,
  sobe o projeto Compose `lifeos-exemplo` e mostra a página pelo portão (`http://127.0.0.1:7731/apps/exemplo/`).
