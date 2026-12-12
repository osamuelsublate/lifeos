# Exemplo em Python

O modelo de app do LifeOS com servidor em Python, para apps de processamento (docs/reestruturacao/spec.md §3.1, §4.2):
o contrato `lifeos-app.json`, um servidor ASGI (FastAPI) em `servidor/main.py` e as dependências no `pyproject.toml`.

- O `infra/` não vem pronto: o LifeOS gera (`ponte/src/apps/infra.ts`) o `compose.yaml` e o `Dockerfile.python` (Python
  3.12 com `uv`, que instala o `pyproject.toml`) na primeira subida. Para escrever à mão, tire a primeira linha
  ("Gerado pelo LifeOS") dos arquivos ou ponha `"infra": "manual"` no contrato.
- `GET /apps/<slug>/api/oi`, `GET|POST /apps/<slug>/api/itens`: o mesmo par do app de exemplo, em FastAPI.
- A tela é o `tela/` React do modelo `app-react` (copie a pasta `tela/` de lá); o build vai para `tela/dist/`, que o
  servidor serve no prefixo do app. Sem `tela/dist/`, aparece uma página mínima.
- O banco é um SQLite só deste app (`LIFEOS_DB`, `/dados/app.db`), com as tabelas de `servidor/migracoes/`, que o
  LifeOS aplica antes de subir; os arquivos ficam em `LIFEOS_ARQUIVOS` (`/arquivos`).
- Um worker (processamento demorado, ffmpeg) entra como serviço extra no contrato:
  `"servicos": [{ "nome": "worker", "tipo": "worker", "entrada": "servidor/worker.py", "ferramentas": ["ffmpeg"] }]`,
  com uma fila (`{ "nome": "fila", "tipo": "redis" }`, `REDIS_URL`) ou o Postgres (`"dados": { "banco": "postgres" }`,
  `DATABASE_URL`).
