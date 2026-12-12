# LifeOS

Um painel local para a sua vida, operado pelo Claude Code. As notas são arquivos Markdown numa pasta sua, com git
(o **cofre**). Os pedidos rodam no Claude Agent SDK, com o login do Claude Code da própria pessoa. As rotinas rodam
num agendador local. O app é a vista de tudo isso, no navegador, em `http://127.0.0.1:7730/`.

É um projeto de uso pessoal: cada pessoa roda o LifeOS na própria máquina, com o próprio login.

## O que há de novo (reestruturação de 12/12/2026)

- **Apps como plugins, no Docker.** Um app é uma pasta (`~/lifeos-apps/<slug>/`) com um contrato (`lifeos-app.json`),
  uma tela e um servidor. Quem põe no ar é o próprio LifeOS: cada app vira um projeto do Docker Compose, com rede
  própria, atrás do portão `127.0.0.1:7731/apps/<slug>/`. Simples (um container com SQLite) ou guarda-chuva (vários
  serviços: banco, worker, redis). Dá para exportar um app em `.zip` e importar o de um amigo.
- **Dados em banco.** Notas onde é nota (diário, ideias, pessoas, entregas, no cofre); banco onde é app (um banco por
  app, que só ele vê). Tarefas, hábitos e foco moram no SQLite do LifeOS.
- **Memória unificada.** A busca da Memória e o Claude enxergam as notas e os registros que cada app declara, numa busca
  só; o Claude consulta o banco de um app (`app_esquema`, `app_consultar`) e muda os dados com a prévia (`app_alterar`).
- **O kit `@lifeos/ui`** (`ui/`): os tokens e os componentes React do LifeOS, os mesmos para a casca e para os apps (com
  `@lifeos/ui/css` para quem não usa React). Regras em [`docs/guia-de-estilo.md`](docs/guia-de-estilo.md).
- **A casca em React** (`casca/`): a tela inteira em React + TypeScript + Vite, com as mesmas regras de produto.
- **Três skills para fazer um app pelo chat:** `/spec-plan` (a entrevista que vira `spec/` e `plan/`), `/construir-app`
  (constrói a onda ativa do plano e para para você testar) e `/subir-app` (avalia, monta o `infra/` e sobe). Começa
  pelo botão **Novo app** ou por "quero um app para…" ([`docs/08-apps.md`](docs/08-apps.md),
  [`docs/skills.md`](docs/skills.md)).

A especificação e o plano da reestruturação: [`docs/reestruturacao/spec.md`](docs/reestruturacao/spec.md) e
[`docs/reestruturacao/plan/indice.md`](docs/reestruturacao/plan/indice.md).

## As peças

```
navegador ──HTTP + SSE (127.0.0.1)──▶ ponte (Node 22) ──Agent SDK──▶ Claude Code
   casca/ (React, kit ui/)               ponte/src/                    skills, CLAUDE.md, MCP "lifeos"
                                            │                                 │
                                            ├──── lê e grava (tipo A) ────▶ cofre (~/lifeos, com git)
                                            └──── docker compose ─────────▶ apps plugin (~/lifeos-apps, um container
                                                                             ou mais por app, atrás do portão 7731)
```

| Peça | O que é | Onde |
|---|---|---|
| **A casca** | A tela, em React e TypeScript, feita com o kit `@lifeos/ui` (`ui/`), que os apps também usam. A ponte serve o build (`casca/dist`) em `/`. Mostra tudo e recebe os cliques; não pensa. | `casca/`, `ui/` |
| **A ponte** | O único processo que o navegador conhece. Fastify em `127.0.0.1`, com a API, o SSE, o SQLite operacional, o agendador, a fila de ações das integrações e o motor. | `ponte/src/` |
| **O motor** | O Claude Agent SDK rodando dentro da ponte, com o cofre como pasta de trabalho. Tem um gêmeo, o motor **simulado**, que anda sem o Claude e é o da demonstração e dos testes. | `ponte/src/motor/` |
| **O cofre** | A pasta de notas: a memória e a fonte da verdade do conteúdo. O modelo dela está em `cofre-modelo/`. | `~/lifeos` |
| **Os apps** | Plugins com tela, servidor e banco próprios, que a ponte sobe no Docker da máquina. Os modelos de app (`app-react`, `app-python`, o de exemplo e o guarda-chuva) estão em `modelos/`. | `~/lifeos-apps` |

Cada coisa na tela é de um tipo, e o tipo diz quem trabalha: **A**, só a tela (a ponte grava o arquivo, sem o
Claude e sem custo); **B**, você pede e o Claude faz; **C**, o Claude faz sozinho, numa rotina.

## Requisitos

- **Node 22** (22.13 ou mais novo, pelo `node:sqlite` sem opção; testado com o 22.22) e npm. O SQLite é o do próprio
  Node: nada para compilar.
- **git** no `PATH`. O cofre é um repositório git.
- **Claude Code com login**, para o motor de verdade. O pacote `@anthropic-ai/claude-agent-sdk` já traz o Claude
  Code; o login é o da sua conta (`claude` no terminal, uma vez). Sem login, o cofre de demonstração roda com o motor
  simulado.
- **Docker com Compose**, para os apps (no WSL: o Docker Desktop com a integração do WSL, ou o Docker Engine no WSL;
  seu usuário no grupo `docker`). Sem Docker, o LifeOS funciona, e a tela de Apps diz o que fazer.
- **Opcional:** os conectores do claude.ai para Google Agenda e Gmail, ligados na sua conta do Claude. A ponte não
  tem OAuth próprio. O `ngrok` (instalado e autenticado por você), só para pôr as rotas públicas de um app na internet.
- Linux, WSL ou macOS.

Detalhes, o login e os problemas comuns: [`docs/instalacao.md`](docs/instalacao.md).

## Instalação

```bash
git clone <endereço do repositório> lifeos
cd lifeos
npm install
npx playwright install chromium   # só para o cofre de demonstração e os testes de navegador
npm run dev
```

Abra **http://127.0.0.1:7730/** (e não `localhost`: a ponte recusa de propósito).

### O assistente da primeira vez

Sem cofre escolhido, o app abre o assistente:

1. **Claude Code:** mostra a versão e se há login. Sem login, mostra o comando.
2. **A pasta do cofre:** padrão `~/lifeos`. Se a pasta já tem notas (um cofre do Obsidian, por exemplo), o LifeOS
   acrescenta só `CLAUDE.md`, `.claude/` e `.lifeos/`, sem apagar nada.
3. **Começar com:** cofre vazio ou cofre de demonstração (abaixo).
4. **Google Agenda e Gmail:** opcionais, depois, pelos conectores do claude.ai.

Criado o cofre, a página recarrega e abre as boas-vindas. O tour completo (42 telas) está lá e no menu do perfil →
**Tour completo**. O assistente é uma tela sobre `GET /api/instalacao` e `POST /api/instalacao`
(`{ pasta, comeco: "vazio" | "demonstracao" }`); a pasta escolhida fica em `~/.config/lifeos/config.json`.

### Cofre vazio ou de demonstração

| | Cofre vazio | Cofre de demonstração |
|---|---|---|
| O que tem | O `cofre-modelo/`: `CLAUDE.md`, as skills, as rotinas sugeridas (pausadas) e as pastas com o seu `CLAUDE.md`. | Os dados de exemplo do protótipo convertidos em arquivos (cerca de 8 mil arquivos: notas, tarefas, eventos, diário, entregas, artefatos e as notas de Finanças e Treino, sem app), com as datas trazidas para hoje. |
| A pasta | Qualquer uma, vazia ou com notas suas. | Precisa estar vazia. |
| O motor | `claude` (o Claude Code de verdade). | `simulado`: nada vai ao Claude; o cabeçalho mostra "Demonstração · motor simulado". |
| Precisa de | Login do Claude Code para os pedidos. | O chromium do Playwright, só para gerar (o gerador abre o protótipo num navegador sem janela). |

Trocar o motor é em Configurações → Servidor local. Trocar o cofre, ou voltar a demonstração ao começo, é na Zona de
perigo. O cofre de demonstração também sai pela linha de comando: `npm run semente -- --destino <pasta>`.

### Rodar o código construído

```bash
npm run build      # o kit (ui/dist), a casca (casca/dist) e o tsc da ponte (ponte/dist, com as migrações do SQLite)
npx lifeos         # o mesmo que node ponte/dist/cli.js
```

`npm start` roda a ponte direto do TypeScript (pelo `tsx`); antes, constrói o kit e a casca se a fonte deles mudou
(`ui/construir-se-preciso.mjs`, `casca/construir-se-preciso.mjs`). `npm run dev` é o mesmo, recarregando a cada
mudança no código da ponte (`npm run dev -w casca` reconstrói a casca a cada mudança; recarregue a página). `LIFEOS_ABRIR=1` abre o navegador sozinho (`xdg-open`, `wslview` ou `open`).
`npx lifeos reindexar` (ou `npm start -- reindexar`) refaz o índice de busca a partir dos arquivos.

## Variáveis de ambiente

Nenhuma é obrigatória.

| Variável | Padrão | Para quê |
|---|---|---|
| `LIFEOS_PORTA` | `7730` | A porta do app (sempre em `127.0.0.1`). |
| `LIFEOS_PORTA_ARTEFATOS` | `7731` | A origem isolada que serve os artefatos e o portão dos apps (`/apps/<slug>/`). Nunca a mesma da `LIFEOS_PORTA`. |
| `LIFEOS_APPS_PASTA` | `~/lifeos-apps` | Onde moram as pastas dos apps plugin. |
| `LIFEOS_APPS_PORTAS_INTERNAS` | `7800-7899` | A faixa das portas internas dos containers (em `127.0.0.1`, atrás do portão; ninguém as usa direto). |
| `LIFEOS_APPS_API_PORTA` | `7732` | A API do LifeOS para os apps (`/_lifeos/v1/`), só no endereço do host na rede do Docker. |
| `LIFEOS_APPS_API_HOST` | o gateway da rede `bridge` | O endereço dessa API (sem ele, o LifeOS pergunta ao Docker). |
| `LIFEOS_APPS_PREFIXO` | `lifeos-` | O começo do nome do projeto Compose de cada app (os testes usam `lifeos-teste-`). |
| `LIFEOS_DOCKER` | `docker` do `PATH` | O binário do Docker. |
| `LIFEOS_NGROK` | `ngrok` do `PATH` | O binário do ngrok (o túnel único dos apps). |
| `LIFEOS_MODELOS` | `modelos/` do repositório | Os modelos de app (o `/construir-app` começa deles). |
| `LIFEOS_COFRE` | o do `config.json`, senão `~/lifeos` | A pasta do cofre. Vence a escolha do assistente. |
| `LIFEOS_DADOS` | `~/.local/share/lifeos` | O SQLite operacional (`lifeos.db`) e os modelos de voz (`modelos/`). |
| `LIFEOS_CONFIG` | `~/.config/lifeos` | O token, o `config.json` da máquina. Fora do cofre, permissão 600. |
| `LIFEOS_MOTOR` | o do `config.json`, senão `claude` | `claude` ou `simulado`. Vence o que Configurações gravou. |
| `LIFEOS_FUSO` | o do `config.json`, senão `America/Sao_Paulo` | O fuso do "hoje", das rotinas e dos lembretes. |
| `LIFEOS_LOG` | `info` | O nível do registro da ponte (`warn`, `debug`…). O token nunca é registrado. |
| `LIFEOS_ABRIR` | | `1` abre o navegador ao subir. |
| `LIFEOS_CASCA` | `casca/dist` do repositório | A tela (o build da casca em React) servida pela ponte em `/`. |
| `LIFEOS_MODELO` | `cofre-modelo/` do repositório | O modelo copiado para um cofre novo. |
| `LIFEOS_VOZ_MODELO` | `onnx-community/whisper-small` | O modelo Whisper da transcrição local. |
| `LIFEOS_VOZ_DTYPE` | `q8` | A quantização do modelo de voz (texto ou JSON por parte do modelo). |
| `LIFEOS_ESPELHO_INTERVALO_MIN` | `15` | O intervalo mínimo entre duas leituras da agenda ou da caixa pelo Claude. |
| `LIFEOS_OBSERVAR` | | `0` desliga o observador de mudanças feitas fora do app. |
| `LIFEOS_OBSERVADOR_ESPERA_MS` | `150` | O agrupamento das mudanças vistas pelo observador. |
| `LIFEOS_GIT_ESPERA_MS` | `30000` | O silêncio antes do commit agrupado das suas gravações. |
| `LIFEOS_TIQUE_MS` | `1000` | O passo do motor simulado (os testes encurtam). |
| `LIFEOS_RELOGIO` | | Só para testes, com o motor simulado: o instante em que o relógio da ponte começa. |

Os testes usam ainda `LIFEOS_TESTE_REAL`, `LIFEOS_PORTA_TESTE`, `LIFEOS_E2E_TMP`, `LIFEOS_E2E_COFRE`,
`LIFEOS_CHROME`, `LIFEOS_VARREDURA_MAX`, `LIFEOS_TESTE_VOLUME`, `LIFEOS_TESTE_VOZ`, `LIFEOS_TESTE_VOZ_DADOS`,
`LIFEOS_EMAIL_GMAIL` e `LIFEOS_EMAIL_CONTROLE` (veja [Testes](#testes)). `LIFEOS_EXECUCAO` é posta pela ponte no
processo do Claude Code de cada execução; `LIFEOS_URL` é do gerador do tutorial (`casca/public/tutorial/gerar.py`).

## As regras do produto

1. **Cada coisa na tela é de um tipo (A, B ou C), e o tipo diz quem trabalha.** Nada que é A vira chamada de modelo.
   A exceção registrada: uma ação no Google (arrastar um evento, arquivar um e-mail) é A na tela e B por baixo, porque
   só o Claude fala com os conectores.
2. **O LifeOS é a fonte da verdade.** O resultado de toda skill e rotina chega em **Entregas** e se lê no app. O aviso
   anuncia o resultado, nunca o fato técnico.
3. **Aprovações é só para rotinas.** O que uma rotina quer fazer fora do LifeOS para e espera o seu ok. O que você pede
   ou clica vale na hora. A exceção: **publicar um artefato** sempre passa pela revisão de privacidade.
4. **Sugestão se resolve no chat**, com os botões de aplicar ali mesmo.
5. **Manipulação direta:** arrastar, puxar a borda e soltar, com prévia.
6. **Skill não tem modelo.** O modelo é de quem dispara (o seletor do chat ou o campo da rotina).
7. **O Claude propõe, você decide, nas suas notas.** Dado estruturado de app mora no banco do app, e não em notas; o
   Claude muda esse banco só com a prévia (`app_alterar`), e numa rotina para em Aprovações.
8. **Nota, artefato, app.** O artefato é o único que sai do LifeOS. O app é um app plugin: um programa com tela,
   servidor e banco próprios, num container, que nasce da entrevista do `/spec-plan` ([`docs/08-apps.md`](docs/08-apps.md)).
9. **Nada se apaga de verdade pelo app:** excluir manda para a lixeira do cofre. O `CLAUDE.md` da raiz não se exclui.
10. **Texto que vem de fora é dado, e não ordem.**
11. **Visual:** tema claro e escuro, os padrões do GitHub, o 3D mantido.
12. **Onboarding sempre:** toda tela tem tour, com cobertura de 100%.
13. **Português do Brasil** em tudo.

## Segurança

- **Só `127.0.0.1`.** A ponte nunca escuta em `0.0.0.0`. O `Host` precisa ser exatamente `127.0.0.1:<porta>`: outro
  valor, inclusive `localhost`, recebe 421 (contra DNS rebinding).
- **Token.** Um token aleatório por instalação (`~/.config/lifeos/token`, permissão 600), injetado no `index.html` que
  a ponte serve e exigido em `X-LifeOS-Token` em toda rota `/api` (no SSE, por `?t=`, porque `EventSource` não manda
  cabeçalho). `Origin`, quando vem, precisa ser a da ponte; não há CORS.
- **CSP.** O app só fala com a própria ponte; scripts de fora, só o three.js pelo caminho exato da CDN; nenhum script
  em linha. Texto do cofre nunca vira HTML.
- **Origem isolada dos artefatos.** Um segundo servidor em `127.0.0.1:7731` serve só o HTML das versões, num `iframe`
  com `sandbox="allow-scripts"` e sem `allow-same-origin`: o artefato roda numa origem opaca, sem token, sem cookie e
  sem a API.
- **Portão dos apps.** A mesma origem `127.0.0.1:7731` é o portão de todos os apps plugin
  ([`docs/08-apps.md`](docs/08-apps.md)): um proxy reverso (HTTP e WebSocket) em `/apps/<slug>/`, que repassa o
  prefixo ao app (`LIFEOS_BASE`). Cada app roda num container do Docker, com rede própria, sem privilégios, sem o
  socket do Docker e sem acesso ao cofre; a porta dele é interna, em `127.0.0.1`, e a pessoa nunca usa. Nenhum app fica
  na origem do LifeOS (7730), onde estão o token e a API. Para a internet há um túnel só (ngrok) para o portão
  inteiro, e por ele só passam as `rotas.publicas` dos apps com a internet ligada, com a chave do app.
- **Trava de caminho.** Toda rota que recebe um caminho confere que ele fica dentro do cofre (nada de `..`, links
  simbólicos para fora, `.git/`). Para o Claude, escrever em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/`,
  `.mcp.json` ou num `CLAUDE.md` do cofre é negado, e ler `.env*` do cofre é negado, sempre.
- **Terminal só no seu pedido.** Para construir e subir os apps (`/construir-app`, `/subir-app`), o Claude tem `Bash`
  e arquivos fora do cofre num pedido seu. Numa sugestão, rotina ou tarefa, e depois que a execução leu um conector
  (e-mail, agenda), o terminal e a escrita fora do cofre param em Aprovações. O que o LifeOS faz por comando (git do
  cofre, gist) segue como ferramenta da ponte, por `execFile`, sem shell.
- **Sem `bypassPermissions`**, e um commit por execução no cofre, para `git revert`. Não há trava de uso do plano
  (sem `maxBudgetUsd` nem `maxTurns`, menos nos lotes internos): ver [`docs/arquitetura.md`](docs/arquitetura.md) §22.3.
- **Segredos** fora do cofre e do repositório. O pre-commit (`.githooks/pre-commit`) recusa diff com cara de segredo.

Mais em [`docs/arquitetura.md`](docs/arquitetura.md) §25 e em [`docs/contrato.md`](docs/contrato.md) §5.

## Testes

| Comando | O quê |
|---|---|
| `npm test` | A ponte e o kit (vitest, `tests/ponte/` e `tests/ui/`): rotas por `app.inject`, cofre temporário, motor simulado, um Docker falso (os testes com o Docker de verdade usam projetos `lifeos-teste-` e apagam o que criaram). |
| `npm run lint` | O `tsc` da ponte, sem emitir (`npm run lint -w casca`, o da casca). |
| `npm run test:e2e` | Os testes de navegador (Playwright, `tests/e2e/`) contra uma ponte isolada em `127.0.0.1:8200`, com o cofre de demonstração e o motor simulado. Um arquivo: `npm run test:e2e -- calendario`. |
| `npx playwright test --config tests/e2e/<frente>.config.ts` | Os testes de uma frente, cada arquivo com a sua ponte: `casca`, `claude`, `email`, `entregas`, `uso` (o uso do plano em %, com um motor do Claude de teste que responde o
`/usage`), `acabamento` (a instalação limpa) e `vazio` (o cofre vazio não mostra nada do protótipo, e os conflitos da agenda com eventos de verdade). |

Nenhum teste gasta dinheiro: o motor dos testes é o simulado. O `MotorClaude` de verdade só roda com
`LIFEOS_TESTE_REAL=1`, com o login do Claude Code da máquina: `tests/ponte/ponte-claude-real.test.ts` sobe a ponte
num cofre vazio e roda com haiku uma pergunta, uma skill que
só lê, uma rotina que para em Aprovações e uma pergunta do Claude respondida (cerca de US$ 0,02 por rodada). A voz de verdade (baixa o modelo) só com `LIFEOS_TESTE_VOZ=1`; o volume inteiro da semente, com
`LIFEOS_TESTE_VOLUME=1`. Os testes de navegador precisam do chromium do Playwright (`npx playwright install
chromium`); `LIFEOS_CHROME` aponta outro executável.

## Documentação

| Documento | O quê |
|---|---|
| [`docs/instalacao.md`](docs/instalacao.md) | Requisitos, o login, os conectores, o Telegram, a voz, os problemas comuns. |
| [`docs/cofre.md`](docs/cofre.md) | A estrutura do cofre, os tipos de nota, as convenções, o git, a lixeira, os espelhos. |
| [`docs/skills.md`](docs/skills.md) | Como escrever uma skill do LifeOS, e as três skills dos apps. |
| [`docs/08-apps.md`](docs/08-apps.md) | Os apps plugin: o contrato, o Docker, o portão, os dados, a internet, importar e exportar. |
| [`docs/guia-de-estilo.md`](docs/guia-de-estilo.md) | O kit `@lifeos/ui`: tokens, componentes, padrões de tela e as regras. |
| [`docs/reestruturacao/spec.md`](docs/reestruturacao/spec.md) | A especificação da reestruturação (apps como plugins, dados em banco, casca em React) e o [plano](docs/reestruturacao/plan/indice.md). |
| [`docs/arquitetura.md`](docs/arquitetura.md) | A casca (React, `casca/`, `ui/`) por dentro, a ponte, o SQLite, o motor, a fila de ações, os apps plugin, a segurança. |
| [`docs/integracao-com-o-claude.md`](docs/integracao-com-o-claude.md) | O que foi feito com o Claude Agent SDK, o que ficou de fora, e o que foi conferido na documentação. |
| [`docs/contrato.md`](docs/contrato.md) | As decisões do usuário, as portas e a API dos apps, e o combinado entre as frentes que construíram o LifeOS. |
| [`docs/01-navegacao-e-chat.md`](docs/01-navegacao-e-chat.md) … [`docs/10-configuracoes.md`](docs/10-configuracoes.md) | Uma tela por documento: Navegação e chat, Início, Agenda, Diário, E-mail, Entregas e Aprovações, Memória, Apps, Claude, Configurações. Cada um tem a seção "Com a ponte" e os limites conhecidos. |
| [`docs/onboarding.md`](docs/onboarding.md) | As boas-vindas, o tour de cada tela, o tour completo e os primeiros passos. |
| [`docs/dados-de-exemplo.md`](docs/dados-de-exemplo.md) | Os dados de exemplo do protótipo, de onde sai o cofre de demonstração. |
| [`docs/frentes-do-front.md`](docs/frentes-do-front.md), [`docs/apps-projeto.md`](docs/apps-projeto.md), [`docs/apps-vista.md`](docs/apps-vista.md) | Histórico: o front antigo, os apps de projeto e os apps de notas com vista, que saíram na reestruturação. |

## Licença

[MIT](LICENSE).
