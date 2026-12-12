# O modelo de app do LifeOS (React + kit)

O ponto de partida de todo app novo (docs/reestruturacao/spec.md §3, §8). Copie a pasta para `~/lifeos-apps/<slug>/`,
troque o `slug`, o `nome` e a `descricao` no `lifeos-app.json` e o `<title>` de `tela/index.html`, e escreva o app em
`tela/src/` e `servidor/rotas.mjs`, seguindo o `GUIA.md` (o guia curto de estilo). O app de exemplo (`modelos/app-exemplo/`) é este modelo com uma lista de itens.

```
lifeos-app.json        o contrato (§3.2): nada de porta, comando ou caminho absoluto
GUIA.md                o guia curto de estilo: kit, estados, textos, acessibilidade (leia antes de escrever a tela)
tela/                  Vite + React + TypeScript com o kit @lifeos/ui
  src/main.tsx         o CSS do kit, o tema certo antes do primeiro desenho e a rota (App ou Widget)
  src/App.tsx          a tela: comece por aqui
  src/Widget.tsx       o cartão do Início (a rota widget do contrato), com src/widget.css
  src/api.ts           o cliente da API, sempre relativo ao prefixo do portão
  vendor/lifeos-ui/    o kit, que o LifeOS põe antes de cada subida (não edite)
servidor/              Node 22 + Fastify
  index.mjs            serve a tela construída e a API, embaixo do prefixo (LIFEOS_BASE)
  rotas.mjs            as rotas da API (<base>api/…): escreva aqui
  banco.mjs            o SQLite em LIFEOS_DB (/dados/app.db)
  migracoes/           NNN-nome.sql: o LifeOS aplica antes de subir, uma vez cada
infra/                 Dockerfile (tela → servidor → final) e compose.yaml (o serviço "app")
```

## O que já vem resolvido

- **O endereço.** O app fica atrás do portão em `http://127.0.0.1:7731/apps/<slug>/` e recebe o prefixo em
  `LIFEOS_BASE`. A tela é construída com `base` = `LIFEOS_BASE` (o compose passa como argumento do build) e chama a API
  por `import.meta.env.BASE_URL + "api/…"` (`src/api.ts`). O servidor tira o prefixo antes das rotas (e também
  responde sem ele, direto na porta, para depurar). Um caminho da tela que não é arquivo devolve o `index.html`.
- **A cara do LifeOS.** `import "@lifeos/ui/css"` traz os tokens e as classes; os componentes (`Botao`, `Campo`,
  `Lista`, `Cartao`, `Formulario`, `Vazio`, `Carregando`, `Erro`, `CabecalhoDePagina`…) montam essas classes. Nada de
  cor, fonte ou espaço escritos à mão: use as variáveis do kit (`var(--fg)`, `var(--e-4)`…). O guia vivo dos
  componentes está em `http://127.0.0.1:7731/apps/_kit/guia/`.
- **O tema.** O LifeOS abre a tela com `?tema=claro|escuro` e manda `{ tipo: "tema", tema }` por `postMessage` a cada
  troca; `useTemaDoLifeOS()` (no `App`) põe o `data-tema` no `<html>`.
- **O widget.** O contrato aponta `"widget": "/widget"`: o Início do LifeOS mostra `<base>widget` num iframe pequeno,
  com o tema, e o aviso "desligado" quando o app está desligado. `main.tsx` desenha o `Widget` nessa rota; troque o
  conteúdo (uma informação de relance) ou ponha `"widget": null` para ficar só com o estado do container.
- **Os estados.** Toda tela que busca dados mostra carregando (`Carregando`), vazio (`Vazio`, com o próximo passo) e
  erro (`Erro`, com o que fazer e "Tentar de novo"); o resultado de uma ação vai num aviso (`useAvisos()`).
- **O kit no build.** A tela depende de `"@lifeos/ui": "file:vendor/lifeos-ui"` (com `install-links=true` no
  `tela/.npmrc`). Antes de cada subida, o LifeOS copia o kit que ele serve para `tela/vendor/lifeos-ui/`; o
  Dockerfile instala dali, sem rede para o kit e sem depender da pasta do LifeOS. O app exportado leva o kit junto.
- **A internet.** Só sai pela internet o que está em `"rotas": { "publicas": ["api/webhook"] }` no contrato (o resto do
  app dá 404 de fora), e só quando a pessoa liga Internet na tela do app. O servidor exige nessas rotas a chave pública
  do app no cabeçalho `X-API-Key` (`LIFEOS_CHAVE_PUBLICA`, gerada pelo LifeOS; as rotas chegam em
  `LIFEOS_ROTAS_PUBLICAS`): sem ela, 401 "chave faltando". A pessoa copia o endereço e a chave no painel Internet.
- **Docker.** O compose segue o padrão do LifeOS: a porta em `127.0.0.1:${LIFEOS_PORTA}`, a rede `${LIFEOS_REDE}`,
  `/dados` e `/arquivos` montados das pastas do app, o usuário `${LIFEOS_UID}:${LIFEOS_GID}`, `restart:
  unless-stopped`, a verificação de saúde em `<base>api/oi`, sem privilégios novos, 256 MB e meia CPU.

## Rodar fora do Docker (para depurar)

```
cd servidor && npm install && LIFEOS_DB=./app.db npm start     # a API em 127.0.0.1:8080
cd tela && npm install && npm run dev                           # a tela, com a API pelo proxy
```

A pasta `tela/vendor/lifeos-ui/` precisa existir (ligue o app uma vez pelo LifeOS, ou rode `npm run build -w ui` no
LifeOS e copie `ui/package.json` e `ui/dist/` para lá).
