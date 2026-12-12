# Fase 2: Guia de estilo e kit

Objetivo: ver o guia de estilo dentro do LifeOS e ter os apps novos com a mesma cara do LifeOS, no claro e no escuro,
feitos com o kit `@lifeos/ui`.
Depende de: 1.

## Onda 2.1: os tokens e a página do guia
Status: concluída (12/12/2026). Os tokens em `ui/src/tokens.css` (+ `--t-*` e `--e-*`, novos), espelho em `tokens.ts`;
`ds.css` importa por `../../ui/src/tokens.css` (rota na ponte); guia em `#/guia` (área Configurações, link em Aparência);
`ui/dist` em `127.0.0.1:7731/apps/_kit/` (`ponte/src/artefatos/kit.ts`), construído pelo `prestart` quando falta ou está velho.
Prints de Início, Apps e E-mail antes e depois, nos dois temas: iguais.
Objetivo: os tokens do LifeOS num pacote só e uma página "Guia de estilo" que mostra cores, tipografia, espaços, raios e sombras nos dois temas.
Depende de: 1.3.
Ler antes: spec §8; `docs/arquitetura.md` §12 (o design system de hoje); `front/assets/ds.css`.
Escopo:
  Backend: `ponte/src/servidor.ts` (servir `ui/dist` em `/apps/_kit/` na 7731 e o guia na 7730)
  Frontend: novo workspace `ui/` (`@lifeos/ui`: `src/tokens.css`, `src/tokens.ts`), `front/assets/ds.css` (passa a importar os tokens), nova página do guia
  Dados: nenhum
  Não tocar: as páginas do LifeOS além do `ds.css`
Tarefas:
1. Criar o workspace `ui/` (TypeScript + Vite em modo biblioteca) e registrar em `package.json`.
2. Extrair os tokens do `ds.css` (fundos, bordas, texto, marca, link, semânticas, sombras, calor, tipografia, raios) para `ui/src/tokens.css`, com `[data-tema="claro"]` e `[data-tema="escuro"]`, e o espelho tipado em `tokens.ts`.
3. `ds.css` passa a usar o `tokens.css` (mesmos nomes de variável: nada muda na tela de hoje).
4. Página "Guia de estilo" (rota `#/guia`, link em Configurações): amostras de cor com nome e uso, escala de tipografia, espaços, raios, sombras, troca de tema.
5. Servir o build de `ui/` em `127.0.0.1:7731/apps/_kit/`.
Aceite técnico:
* Print das páginas Início, Apps e E-mail antes e depois: iguais.
* O guia abre sem erro no console nos dois temas.
Entrega: os tokens num lugar só e o guia visível.
Teste da pessoa:
1. Abra Configurações e clique em "Guia de estilo".
2. Deve aparecer a paleta, as fontes e os exemplos.
3. Troque o tema no topo: o guia muda junto.

## Onda 2.2: os componentes React
Status: concluída (12/12/2026). Componentes em `ui/src/componentes/` (mais `Faixa`, `Contador`, `ItemDaLista`,
`ProvedorDeAvisos`/`useAvisos` e o `useTemaDoLifeOS`); `@lifeos/ui/css` = `dist/kit.css` (tokens + as classes do ds.css);
o guia de demonstração (`ui/dist/guia`, em `/apps/_kit/guia/`) entra num iframe na seção Componentes do `#/guia`, com o tema
por `postMessage`. Conferido: botões 32/28/40 px, raios 6/12 px, marca brasa, iguais ao ds.css, nos dois temas.
Objetivo: os componentes base em React, vivos no guia.
Depende de: 2.1.
Ler antes: spec §8; `docs/arquitetura.md` §12.4–12.5 (layout e componentes de hoje, para manter a cara).
Escopo:
  Backend: nenhum
  Frontend: `ui/src/componentes/`, página do guia
  Dados: nenhum
  Não tocar: a casca e as páginas do LifeOS
Tarefas:
1. Componentes: `Botao` (padrão, principal, ok, perigo, nu, pequeno, grande), `Campo`, `AreaDeTexto`, `Seletor`, `Caixa` (marcar), `Cartao`, `Lista`, `Tabela`, `Abas`, `Janela`, `Aviso` (toast), `Selo`, `CabecalhoDePagina`.
2. Estados obrigatórios: `Vazio`, `Carregando`, `Erro` (com "Tentar de novo").
3. Padrões de tela: `ListaEDetalhe`, `Formulario`, `Painel` (grade de cartões).
4. Guia: cada componente com exemplo vivo e quando usar; o guia que não é React carrega os componentes por um build de demonstração do `ui/`.
5. `@lifeos/ui/css`: as mesmas classes em CSS puro para quem não usa React.
6. Testes: render de cada componente (vitest + jsdom ou testing-library) e o contraste das cores de texto nos dois temas.
Aceite técnico:
* Print do guia com todos os componentes, claro e escuro, conferindo com o `ds.css` de hoje (botões 32 px, raios 6/12 px, marca brasa).
Entrega: o kit de componentes pronto e documentado no guia.
Teste da pessoa:
1. Abra o Guia de estilo, seção Componentes.
2. Clique nos botões, abra a janela de exemplo e troque de aba.
3. Veja o exemplo de "Vazio", "Carregando" e "Erro".

## Onda 2.3: o template de app com o kit
Status: concluída (12/12/2026). `modelos/app-react/`: `tela/` (Vite + React + TS, `base` = `LIFEOS_BASE` passado ao build
pelo compose, cliente `src/api.ts` relativo ao prefixo), `servidor/` (Fastify: `rewriteUrl` tira o prefixo, serve
`tela/dist` com volta ao `index.html`, rotas em `rotas.mjs`, SQLite em `banco.mjs`), `infra/Dockerfile` em três etapas e o
compose no padrão do exemplo. O kit chega ao build pela pasta `tela/vendor/lifeos-ui/` (o `package.json` e o `dist/` do
`ui/`, sem guia nem mapas; dependência `file:vendor/lifeos-ui` com `install-links=true`), que o LifeOS põe antes de cada
subida (`ponte/src/apps/kit-do-app.ts`, chamado no `apps-plugin.ts`); pasta e não `.tgz` porque o `integrity` do
`.tgz` no lock trava o `npm ci` quando o kit muda. O exemplo foi refeito com o modelo (lista, criar, apagar, vazio,
carregando, erro e avisos do kit; mesma migração e banco). A tela de Apps abre o app com `?tema=` e manda
`{ tipo: "tema", tema }` ao carregar e a cada troca. Conferido com Playwright por uma ponte de teste e o Docker de
verdade: a cara do LifeOS nos dois temas, o tema troca junto, sem erro no console do iframe. O build no Docker fica em
`tests/ponte/apps-modelo-react.test.ts` com `LIFEOS_TESTE_DOCKER=1`.
Objetivo: um template de app React que já nasce com a cara do LifeOS, e o app de exemplo refeito com ele.
Depende de: 2.2.
Ler antes: spec §3.1, §3.3 (`LIFEOS_BASE`), §8 (tema por `postMessage`).
Escopo:
  Backend: `ponte/src/apps/apps-plugin.ts` (build da tela no container), `modelos/`
  Frontend: `modelos/app-react/`, `modelos/app-exemplo/tela/`, `front/assets/paginas/_apps-plugin.js` (mandar o tema)
  Dados: nenhum
  Não tocar: `ui/` (só consumir)
Tarefas:
1. `modelos/app-react/`: `tela/` com Vite + React + TypeScript + `@lifeos/ui`, `base` lendo `LIFEOS_BASE`, cliente de API relativo ao prefixo; `servidor/` Node (Fastify) servindo a tela buildada e `/api/`; `lifeos-app.json` e `infra/compose.yaml` padrão (build multi-etapa).
2. O tema: a tela do LifeOS manda `{tipo: "tema", tema}` ao iframe ao abrir e ao trocar; o template aplica `data-tema`.
3. Refazer o app de exemplo com o template (lista, criar, vazio, carregando, erro com os componentes do kit).
4. Testes: o template builda e o servidor responde `/api/` e a tela sob o prefixo (teste com Docker `lifeos-teste-`).
Aceite técnico:
* O exemplo em Apps fica com a mesma cara do LifeOS e troca de tema junto; sem erro no console do iframe.
Entrega: o padrão de tela para todo app novo.
Teste da pessoa:
1. Abra o app Exemplo: deve parecer parte do LifeOS (mesmas cores, fontes, botões).
2. Troque o tema do LifeOS: o app troca junto.
3. Apague todos os itens: deve aparecer a tela de "Nada por aqui ainda".

## Onda 2.4: o guia escrito e o widget
Status: concluída (12/12/2026). `docs/guia-de-estilo.md` (tokens, componentes, padrões de tela, textos em pt-BR,
estados obrigatórios, nada de cor fixa, acessibilidade) e a versão curta `modelos/app-react/GUIA.md`, que a skill
`construir-app` manda ler antes de qualquer tela ou widget (copiada para o cofre real com o commit do LifeOS). O contrato
aceita `widget: "/widget"` ou `"widget"` (a barra do começo é tirada; endereço, `//` e `..` são recusados) e a API dos
apps dá `widget` = `<url>widget`. O modelo e o exemplo apontam `"widget": "/widget"`: `main.tsx` desenha `Widget.tsx`
nessa rota (com `widget.css`, só variáveis do kit); o do exemplo mostra "N itens" e o mais novo, relendo a cada 30 s e
no foco. No Início (`_widgets.js`), o app plugin ligado com widget mostra o cartão num iframe pelo portão, com `?tema=` e
`{ tipo: "tema", tema }` a cada troca (sem recarregar); desligado, com erro ou ligando, o aviso do estado ("O Exemplo
está desligado. Ligue para ver o cartão.") com Abrir e Ligar/Reiniciar. Conferido com Playwright numa ponte de teste e
Docker real (`lifeos-teste-onda24-`): "3 itens" no tema escuro e no claro, aviso ao desligar, volta ao ligar pelo
cartão, sem erro na página. Assumidos: o exemplo foi para a versão 0.4.0; o widget de app plugin sem `widget` no
contrato continua mostrando o estado do container.
Objetivo: as regras do guia escritas para o Claude seguir, e o app podendo mostrar um cartão no Início.
Depende de: 2.3.
Ler antes: spec §3.2 (`widget`), §8.
Escopo:
  Backend: `ponte/src/apps/apps-plugin.ts` (rota do widget pelo portão)
  Frontend: `front/assets/paginas/_widgets.js`, `docs/guia-de-estilo.md`, `modelos/app-react/`
  Dados: nenhum
  Não tocar: as outras páginas do Início
Tarefas:
1. `docs/guia-de-estilo.md`: tokens, componentes, padrões de tela, textos em pt-BR (tom, botões com verbo, mensagens de erro que dizem o que fazer), estados obrigatórios, nada de cor fixa, acessibilidade básica.
2. Uma versão curta do guia dentro do template (`modelos/app-react/GUIA.md`) para o Claude ler ao construir.
3. Widget: o contrato aponta uma rota (`widget: "/widget"`); o Início mostra o cartão do app num iframe pequeno, com o tema.
4. O exemplo ganha um widget ("3 itens").
Aceite técnico:
* O widget aparece no Início em Widgets, com o tema certo, e some quando o app é desligado (com o aviso "desligado").
Entrega: o guia completo e o widget dos apps novos.
Teste da pessoa:
1. Abra o Início, entre em Widgets e adicione o do Exemplo.
2. Deve aparecer o cartão com a quantidade de itens.
3. Desligue o app: o cartão diz que o app está desligado.
