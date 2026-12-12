# Exemplo

Um app mínimo no padrão novo do LifeOS (docs/reestruturacao/spec.md §3), feito com o modelo `modelos/app-react/`: o
contrato `lifeos-app.json`, a tela em `tela/` (Vite + React + TypeScript com o kit `@lifeos/ui`), o servidor Node
(Fastify) em `servidor/` e o `infra/` com o `Dockerfile` (multietapa: constrói a tela, instala o servidor) e o
`compose.yaml`.

- `GET /apps/exemplo/` devolve a tela: a lista de itens, criar e apagar, com os estados do kit (carregando, vazio,
  erro) e o tema do LifeOS (claro ou escuro, trocando junto).
- `GET /apps/exemplo/widget` devolve o cartão do Início (`"widget": "/widget"` no contrato): "N itens" e o mais
  novo, com o tema do LifeOS; o Início mostra num iframe pequeno e, com o app desligado, o aviso "desligado".
- `GET /apps/exemplo/api/oi` devolve um JSON (a verificação de saúde usa).
- `GET /apps/exemplo/api/itens` lista os itens; `POST /apps/exemplo/api/itens` `{ "texto": "comprar pão" }` cria um
  (texto obrigatório, até 200 caracteres; vazio dá 400 "Escreva alguma coisa"); `DELETE /apps/exemplo/api/itens/<id>`
  apaga um.
- `GET|POST /apps/exemplo/api/publica` é a rota pública (`"rotas": { "publicas": ["api/publica"] }`): a única que sai
  pela internet quando a pessoa liga Internet na tela do app. Exige a chave pública do app no cabeçalho `X-API-Key`
  (`LIFEOS_CHAVE_PUBLICA`, que o LifeOS gera e mostra no painel Internet); sem ela, 401 "chave faltando". O `POST`
  `{ "texto": "..." }` cria um item, como uma automação de fora faria.
- O banco é um SQLite só deste app: `~/.local/share/lifeos/apps/exemplo/dados/app.db`, montado no container em
  `/dados/app.db` (`LIFEOS_DB`). As tabelas vêm de `servidor/migracoes/NNN-nome.sql`, que o LifeOS aplica antes de
  subir, uma vez cada (registradas na tabela `_migracoes` do banco). Desligar, religar e reconstruir não apagam nada.
- O kit fica em `tela/vendor/lifeos-ui/`: o LifeOS põe (e atualiza) antes de cada subida, e o build usa dali.
- Instale pela tela de Apps ("Instalar o app de exemplo"): o LifeOS copia esta pasta para `~/lifeos-apps/exemplo/`,
  sobe o projeto Compose `lifeos-exemplo` e mostra a tela pelo portão (`http://127.0.0.1:7731/apps/exemplo/`).
