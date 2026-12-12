# A tela desenhada de um app (vista)

> **Histórico.** O app de notas com vista (a tela e o widget desenhados em HTML com o kit das vistas, servidos em `/app/<slug>/vista` da 7731) saiu na onda 6.2, junto com a skill `/criar-app` e as ferramentas `mcp__lifeos__app_registrar` e `mcp__lifeos__app_projeto`. Hoje há um jeito só de fazer app, o app plugin: veja `docs/08-apps.md` (um app de notas antigo vira app plugin pelo conversor, seção 9). Este documento fica só como registro de como era; o código que ele descreve não existe mais.

Decisão de 30/11/2026, depois do primeiro app real (o Clima): com só a biblioteca fixa de blocos (tabela, cartões,
gráficos), todo app sai com cara de planilha, e o widget não se desenha. A partir daqui, **o Claude desenha a tela e o
widget de cada app em HTML**, e a pessoa só explica o que o app faz.

Os blocos (`tela:` do manifesto, `ponte/src/apps/blocos.ts`) continuam valendo para os apps que não têm vista (os do
cofre de demonstração). Um app com vista mostra a vista no lugar dos blocos.

## Segurança: a mesma dos artefatos

A vista roda na **origem isolada** (`127.0.0.1:<LIFEOS_PORTA_ARTEFATOS>`, padrão 7731), num
`<iframe sandbox="allow-scripts">` sem `allow-same-origin`: origem opaca, sem cookie, sem token, sem nenhuma rota da API.

- CSP das rotas de app, mais fechada que a dos artefatos: **nenhuma CDN**. `default-src 'none'; script-src
  'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src
  'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors http://127.0.0.1:<porta do app>;
  sandbox allow-scripts`.
- Os dados chegam **injetados pela ponte** no momento do pedido (como no artefato vivo): só as notas da `pasta` do app,
  em todos os níveis (até 200 arquivos `.md/.csv/.json/.jsonl/.txt`, os mais recentes se houver mais; sem ocultos e sem
  `CLAUDE.md`). Nada de `fetch`. `lifeos.notas('clima/2026/')` (uma subpasta, com a barra) devolve as de dentro.
- A vista **pede** ações por `postMessage` ao app; o app confere (a mensagem vem do `contentWindow` daquele iframe, a
  ação é da lista fechada, a skill é do app, a nota é da pasta do app) e só então age. A vista não age sozinha.

## Arquivos

| Arquivo | O que é |
|---|---|
| `.lifeos/apps/<slug>/app.yaml` | o manifesto (como hoje), com `vista: true` quando há `vista.html` |
| `.lifeos/apps/<slug>/vista.html` | a tela do app: um HTML completo (doctype, head, body), sozinho |
| `.lifeos/apps/<slug>/widget.html` | o widget do Início (opcional; sem ele, o widget de sempre) |

O Claude **não escreve em `.lifeos/`**: a vista e o widget entram pela ferramenta `mcp__lifeos__app_registrar`
(campos `vista_html` e `widget_html`, até 300 KB cada, documentos HTML completos: com `<!doctype` ou `<html`; senão a
ferramenta recusa e diz o motivo). Registrar de novo um app que já existe atualiza o manifesto, o `CLAUDE.md` da pasta
(as "Regras ensinadas" do antigo continuam, se o novo não trouxer a seção), a vista e o widget (é assim que um ajuste
vira versão nova: o git guarda as anteriores). Sem `vista_html`, a vista que já estava fica (e o `vista: true` também).

Num app com vista, a `tela:` de blocos do manifesto pode vir vazia (sem vista, continua exigindo ao menos um bloco).
`skills:` (opcional) lista as outras skills do app que a vista pode pedir com `lifeos.rodar`. `GET /api/apps` e
`GET /api/apps/<slug>` dizem `vista` e `widget_vista` (booleanos, pelo arquivo no disco), para o front saber se mostra
o iframe.

## As rotas na origem isolada

- `GET /app/<slug>/vista?tema=claro|escuro` — o `vista.html`, com o **kit** e os **dados** injetados logo depois de
  `<head>`.
- `GET /app/<slug>/widget?tema=claro|escuro&largura=<cols>&altura=<linhas>` — o `widget.html`, idem.
- `<slug>`: `^[a-z0-9]+(?:-[a-z0-9]+)*$`. App sem o arquivo: 404 com a página de erro.

## O que a ponte injeta (o contrato com o HTML do Claude)

Na ordem, logo depois de `<head>`:

1. `<style>` com `front/assets/apps-kit/kit.css` (lido do disco no pedido).
2. `<script>` com os dados e a API `window.lifeos` (a mesma forma do artefato vivo, mais o que é de app):

   ```js
   await lifeos.notas()            // as notas da pasta do app: [{ caminho, fm, corpo }] (csv/json: { caminho, texto })
   await lifeos.notas('clima/2026-11-30.md')   // uma (ou null)
   lifeos.app      // { slug, nome, pasta, skill, skills: [...], icone, descricao }
   lifeos.agora    // ms, pelo relógio da ponte (no teste, o relógio de teste)
   lifeos.hoje     // 'AAAA-MM-DD' no fuso da ponte
   lifeos.fuso     // 'America/Sao_Paulo'
   lifeos.tela     // 'vista' | 'widget'
   lifeos.tamanho  // no widget: { largura, altura } em colunas/linhas da grade do Início
   lifeos.rodar('/clima')          // pede ao app para rodar uma skill do app (o app confere e mostra o andamento)
   lifeos.abrir('clima/2026-11-30.md')  // pede para abrir uma nota da pasta na Memória
   lifeos.ajustar('texto opcional')     // pede para abrir o chat com "Ajustar o app <nome>: …"
   ```
3. `<script>` com `front/assets/apps-kit/kit.js`: o `window.K` (ícones e formatadores; ver o catálogo
   `cofre-modelo/.claude/skills/criar-app/kit.md`) e o envio da altura ao app (`ResizeObserver` →
   `parent.postMessage({ lifeos: 'altura', px })`), para o iframe da vista crescer sem barra de rolagem própria.

O tema: `data-tema="claro|escuro"` no `<html>` (e muda por `postMessage({ tema })`, como no artefato). O kit pinta os
dois temas pelas variáveis; a vista usa as variáveis, nunca cores fixas.

## As mensagens (vista → app)

`parent.postMessage({ lifeos: <tipo>, ... }, '*')`, com `<tipo>`:

| tipo | campos | o que o app faz |
|---|---|---|
| `altura` | `px` (número) | ajusta a altura do iframe (entre 120 e 20000) |
| `rodar` | `skill` | só se `skill` é a `skill` do app ou está em `skills`: abre a execução (como o botão de skill) e avisa por toast |
| `abrir` | `caminho` | só se o caminho está dentro da `pasta` do app: vai para `#/memoria/<caminho>` |
| `ajustar` | `texto` (opcional, até 500) | abre o chat flutuante com "Ajustar o app <nome>: <texto>" |

Qualquer outra coisa é ignorada. O app reenvia `{ tema }` quando o tema muda e **recarrega o iframe** quando uma nota da
pasta do app muda (SSE `nota`, com espera de 1 s para juntar rajadas).

## A revisão por print (`mcp__lifeos__app_ver`)

`mcp__lifeos__app_ver({ slug, tela: 'vista' | 'widget', tema?: 'claro' | 'escuro' })` → um PNG da tela como a pessoa vai
ver (vista: 1280 px de largura, até 2400 px de altura; widget: o tamanho da grade, 3×3 = 360×270 px por padrão) e a
lista de erros do console. A ponte abre a origem isolada num Chromium sem janela (o `playwright` da semente). Sem
navegador instalado, devolve um texto dizendo isso (a skill segue sem a revisão). Ferramenta só de leitura (livre).
