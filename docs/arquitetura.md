# Arquitetura

> Para quem vai mexer no código. A **Parte 1** (seções 1 a 13) é a tela: a casca em React (`casca/`), feita com o kit
> `@lifeos/ui` (`ui/`), que a ponte serve em `127.0.0.1:7730/`. A **Parte 2** (seções 20 a 26) é a ponte: o servidor
> local, o SQLite, o motor, a fila de ações das integrações, os apps plugin no Docker, a segurança e a origem isolada dos
> artefatos e o portão dos apps.
>
> Documentos vizinhos: [01-navegacao-e-chat.md](01-navegacao-e-chat.md) (a casca vista por quem usa),
> [onboarding.md](onboarding.md), [guia-de-estilo.md](guia-de-estilo.md), [dados-de-exemplo.md](dados-de-exemplo.md),
> [integracao-com-o-claude.md](integracao-com-o-claude.md).
>
> História: até a fase 6 a tela era um front estático em JavaScript sem build (`front/`). A fase 7
> ([plano](reestruturacao/plan/fase7_casca-em-react.md)) a reescreveu em React, área por área, e a onda 7.5 tirou o
> `front/`. As regras de produto de cada área (docs 01 a 10) continuaram as mesmas; os ids, as classes e os
> `data-tour` das telas também (os tours e os testes dependem deles).

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Árvore de pastas](#2-árvore-de-pastas)
3. [Como rodar e construir](#3-como-rodar-e-construir)
4. [A carga](#4-a-carga)
5. [O roteador por hash](#5-o-roteador-por-hash)
6. [O contrato de uma página](#6-o-contrato-de-uma-página)
7. [A ponte e a `loja`](#7-a-ponte-e-a-loja)
8. [Eventos de documento (`lifeos:*`)](#8-eventos-de-documento-lifeos)
9. [O chat por dentro](#9-o-chat-por-dentro)
10. [O onboarding por dentro](#10-o-onboarding-por-dentro)
11. [O kit e o visual](#11-o-kit-e-o-visual)
12. [Componentes 3D](#12-componentes-3d)
13. [Chaves de `localStorage`](#13-chaves-de-localstorage)
14. [Receitas](#14-receitas)
15. [Testes da tela](#15-testes-da-tela)

Parte 2 · A ponte

20. [A ponte](#20-a-ponte)
21. [O SQLite](#21-o-sqlite)
22. [O motor](#22-o-motor)
23. [Execuções, aprovações e entregas](#23-execuções-aprovações-e-entregas)
24. [A fila de ações das integrações](#24-a-fila-de-ações-das-integrações)
25. [A segurança](#25-a-segurança)
26. [A origem isolada dos artefatos](#26-a-origem-isolada-dos-artefatos)
27. [Os apps plugin](#27-os-apps-plugin)

---

## 1. Visão geral

```
ponte (127.0.0.1:7730) ──serve──▶ casca/dist/index.html  (com o token e a origem da ponte injetados em <meta>)
                                     │
                                     └── main.tsx ──▶ Casca.tsx  (topo, abas, trilha, sino, perfil, roteador, atalhos)
                                            ├── rotas.ts          (as rotas: páginas por molde e áreas inteiras)
                                            ├── paginas/<área>/   (cada área em React; cuida dos próprios dados)
                                            ├── chat/             (o chat flutuante, a voz)
                                            ├── onboarding/       (boas-vindas, tours, tour completo, primeira vez)
                                            ├── ponte.ts, loja.ts (o cliente HTTP + SSE e o estado compartilhado)
                                            └── sob demanda ──▶ /assets/tres*.js  (cenas 3D, three.js pela CDN)
```

- **A casca** desenha o que é fixo (topo, abas, chat, captura, onboarding) e decide qual página mostrar pelo endereço
  depois do `#`.
- **Uma página** é um componente React. A casca passa o caminho (ou os `:params`) e uma função para dizer o nome do
  item aberto (a trilha, o título da aba do navegador e o contexto do chat).
- **Os dados** vêm sempre da ponte: `GET /api/estado` na carga e o SSE `/api/eventos` depois. A `loja` guarda o que o
  topo, as abas, o sino e o chat leem; cada área guarda o resto num módulo próprio (`dados.ts`, `modelo.ts`,
  `cofre.ts`), com escritas otimistas (a tela muda na hora; se a ponte recusar, volta e avisa).
- **Nada do Claude entra como HTML cru**: `texto.ts` (`esc`, `htmlRestrito`, `mdSeguro`) e o Markdown das entregas
  (`paginas/entregas/comum.tsx`) escapam tudo antes de aplicar o pouco de formatação que vale.

## 2. Árvore de pastas

```
casca/                        a tela (React + TypeScript + Vite), workspace @lifeos/casca
├── index.html                o HTML de partida (a ponte injeta as <meta> do token e da origem)
├── vite.config.ts            build em casca/dist, base "/", o kit direto da fonte (alias @lifeos/ui → ui/src)
├── construir-se-preciso.mjs  roda no prestart/predev da raiz: constrói quando a fonte é mais nova que o build
├── public/                   vai como está para a raiz do dist (fora do build)
│   ├── tema.js               o tema antes de pintar (script síncrono no <head>, sem script em linha)
│   ├── assets/tres.js        as cenas 3D (esfera, skyline, pipeline, galáxia)
│   ├── assets/tres-grafo.js  o grafo 3D da Memória
│   ├── assets/voz-worklet.js o processador de áudio da gravação (a CSP não deixa worklet de blob:)
│   ├── assets/icons.js, assets/tutorial.css   o que o tutorial em página usa
│   └── tutorial.html, tutorial/   o tutorial em página (prints de cada tela do tour completo, nos dois temas)
└── src/
    ├── main.tsx              monta <Casca/> dentro do <ProvedorDeAvisos/> do kit; importa tokens.css, kit.css, casca.css
    ├── Casca.tsx             topo, abas com contadores e "Mais", sino, perfil, tema, atalhos, fora do ar, o roteador
    ├── rotas.ts              AREAS, SUB_CLAUDE, MUDOU (endereços antigos), PAGINAS_NOVAS, AREAS_NOVAS, casar*
    ├── ponte.ts              o cliente da ponte: token, api(), o SSE global e o de cada execução, fora do ar
    ├── loja.ts               o estado compartilhado (execuções, entregas, notificações, skills, tarefas, e-mails…)
    ├── texto.ts              esc, htmlRestrito, textoDoAviso, mdSeguro, ha
    ├── icones.tsx, desenhos.ts   o <Ic n="…"/> e os desenhos dos ícones de linha
    ├── Captura.tsx           a captura rápida (tecla c → POST /api/captura)
    ├── casca.css             o CSS da casca (topo, abas, trilha, menus, chat, fora do ar)
    ├── chat/                 Chat.tsx (a tela), estado.ts (conversa, sessão, fila), voz.ts, gravador.ts, voz-wav.ts
    ├── onboarding/           Onboarding.tsx, Instalacao.tsx, tours.ts + tours.json, onboarding.css
    └── paginas/
        ├── inicio/           o Início: a grade de widgets (arranjo.ts, widgets.tsx, dados.ts)
        ├── agenda/           Calendário, Tarefas, Hábitos, Foco (modelo.ts com os endpoints)
        ├── diario/  email/  entregas/  aprovacoes/
        ├── memoria/          notas, busca unificada, grafo, artefatos, vistas (entrada, triagem, Perguntar…)
        ├── apps/             a lista, o app plugin, o app em planejamento, as janelas
        ├── claude/           Visão geral, Skills, Rotinas, Atividade (com o pipeline), Insights
        └── config/           Configurações (as seções) e o Guia de estilo
ui/                           o kit @lifeos/ui (fase 2): os mesmos tokens e componentes para a casca e para os apps
├── src/tokens.css, tokens.ts as variáveis de cor, fonte, raio, sombra (os dois temas) e o espelho tipado
├── src/kit.css               as classes em CSS puro (.btn, .caixa, .janela, .toast, .lista…) para quem não usa React
├── src/componentes/          Botao, Campo, Cartao, Lista, Tabela, Abas, Janela, Aviso (ProvedorDeAvisos, useAvisos),
│                             Selo, Faixa, CabecalhoDePagina, Estados (Vazio, Carregando, Erro), Padroes, Icone
└── src/guia/                 o build de demonstração do kit (ui/dist/guia), aberto pelo Guia de estilo
ponte/                        o servidor local (Parte 2); serve casca/dist em /
```

## 3. Como rodar e construir

```bash
npm install
npm run dev          # na raiz: constrói o kit e a casca se a fonte mudou (prestart/predev) e sobe a ponte
# abra http://127.0.0.1:7730/
```

- `npm run build -w casca` constrói `casca/dist`; `npm run dev -w casca` reconstrói a cada mudança (`vite build --watch`).
  A ponte lê o `index.html` a cada carga: recarregar a página pega o build novo.
- `npm run lint -w casca` é o `tsc --noEmit` (TypeScript estrito, `noUncheckedIndexedAccess`).
- `LIFEOS_CASCA=<pasta>` faz a ponte servir outro build (os testes usam).
- Sem o build, `/` responde 503 com o comando para construir.

## 4. A carga

1. A ponte manda o `index.html` com `<meta name="lifeos-token">` e `<meta name="lifeos-ponte">`, sem cache e com a CSP
   do app (§25). `tema.js` aplica o tema escolhido (ou o do sistema) antes de pintar.
2. `main.tsx` monta a casca. `Casca` chama `loja.carregar()` (`GET /api/estado`) e assina o SSE; enquanto isso as
   páginas já desenham o que têm e se completam quando a loja avisa (`loja.em("muda")`).
3. `Instalacao` pergunta `GET /api/instalacao`: sem cofre, abre o assistente da primeira vez.
4. `Onboarding` abre as boas-vindas na primeira visita (sem `lifeos-visto`; `?semtour` pula), ou o tour da tela com
   `?tour`.
5. Se a ponte para de responder (o SSE cai ou um pedido falha), a casca mostra "A ponte do LifeOS não está
   respondendo" depois de 1,5 s e tenta `GET /api/saude` a cada 3 s; quando volta, recarrega a loja e religa o chat.

## 5. O roteador por hash

A rota é o que vem depois de `#/`, sem o `?…` de dentro do hash (`caminhoAtual()`). A cada `hashchange`:

1. **Endereços antigos** (`MUDOU`): `hoje` → `agenda/hoje`, `apps/email` → `email`, `config/tetos` → `config/uso`…
   viram o novo com `location.replace`.
2. **Página por molde** (`casarPagina`): `PAGINAS_NOVAS` tem `{ rota: "entregas/:id", area, Componente }`; o molde
   casa segmento a segmento e os `:params` chegam decodificados. Entregas, Aprovações e as cinco partes do Claude.
3. **Área inteira** (`casarArea`): `AREAS_NOVAS` tem `{ area, casa(caminho), Pagina }`; a área cuida das próprias
   sub-rotas. Início (rota vazia), Agenda, Diário, E-mail, Memória, Apps, Configurações e o Guia de estilo.
4. Nada casou: "Página não encontrada".

A aba acesa é a área (o primeiro segmento; as partes do Claude acendem Claude; `guia` acende Configurações). Ao
trocar de rota a casca fecha os menus, rola o conteúdo para o topo, acerta `document.body.dataset.area` e dispara
`lifeos:pagina`. Para navegar de código: `ir("entregas/1051")` (`rotas.ts`).

## 6. O contrato de uma página

```ts
// por molde (rotas.ts → PAGINAS_NOVAS)
interface PropsDaPagina { params: Record<string, string>; trilha: (itens: string[]) => void }
// área inteira (rotas.ts → AREAS_NOVAS)
interface PropsDaArea { caminho: string; aoTitulo: (titulo: string) => void }
```

- `trilha(["Plano da semana"])` ou `aoTitulo("Plano da semana · Entregas · LifeOS")` diz o item aberto: vira a trilha
  (LifeOS / Entregas / Plano da semana), o título da aba e o contexto do chat ("Entregas › Plano da semana"). O título
  de uma área inclui o nome dela (`[...itens, área, "LifeOS"].join(" · ")`).
- A página de molde é remontada a cada rota (`key={caminho}`); a área inteira continua montada dentro dela e reage ao
  `caminho`.
- Dados: leia da `loja` (`useSyncExternalStore((f) => loja.em("muda", f), () => loja.versao)`) ou do módulo da área;
  escreva pela ponte (`ponte.post/put/api`) com a mudança otimista antes e o desfazer no erro.
- Avisos: `const avisar = useAvisos()` (do kit); erro com `{ erro: true }`.
- Pedir ao Claude: `chatUi.abrir("texto")` (`chat/Chat.tsx`) põe o texto na barra do chat e dá foco; quem envia é a
  pessoa.
- O que está aberto vai no `contexto` do pedido: `caminhosAbertos(rota)` (`chat/estado.ts`) tira da rota a nota da
  Memória, o dia do Diário, a entrega, a skill ou a rotina.
- Ids, classes e `data-tour`: são o endereço das regiões do tour (§10) e dos testes. Mantenha-os.
- Os "primeiros passos": `document.dispatchEvent(new CustomEvent("lifeos:feito", { detail: "aprovar" }))`.

## 7. A ponte e a `loja`

`ponte.ts`:

| | |
|---|---|
| `api(metodo, caminho, corpo?)` | manda o token em `X-LifeOS-Token`; o corpo é JSON, `FormData` ou binário (`Blob`); erro vira `ErroDaPonte` (`codigo`, `status`, a mensagem pronta para o aviso) |
| `get`, `post`, `put` | atalhos de `api` |
| `em(canal, fn)` | assina o SSE global (`muda`, `entrega`, `notif`, `execucao`, `aprovacao`): uma conexão só para a casca inteira |
| `execucao(id, fn)` | o SSE de uma execução (etapas, texto aos poucos, pergunta, aprovação, fim) |
| `aoMudarConexao(fn)`, `foraDoAr` | a ponte caiu ou voltou |

`loja.ts` hidrata de `GET /api/estado` e aplica os `muda` do SSE (`recurso`, `op`, `id`, `dado`). Guarda as execuções,
as entregas, as notificações, as skills, as tarefas e os e-mails (o que os contadores das abas e o chat leem), mais o
estado bruto (`loja.estado`: `config`, `preferencias`, `motor`, `fuso`…). Os contadores: `tarefasAbertas`,
`emailsPrecisam`, `entregasNovas`, `aguardando`, `entradaPendente`, `rodando`, `naoLidas`. Eventos: `muda` (agrupados a
cada 120 ms), `entrega` (uma entrega ficou pronta), `notif`, `erro` (uma escrita recusada).

## 8. Eventos de documento (`lifeos:*`)

`CustomEvent`s em `document`, para a casca, o onboarding e as páginas se falarem sem se importarem.

| Evento | `detail` | Quem dispara | Quem ouve |
|---|---|---|---|
| `lifeos:pagina` | `{ caminho, area }` | a casca, a cada rota | o tour completo (espera a tela montar) |
| `lifeos:ajuda` | — | a tecla `?`, o widget Primeiros passos | o onboarding: o tour da tela |
| `lifeos:boasvindas` | — | o menu do perfil | o onboarding |
| `lifeos:tour-completo` | `"mapa"` ou nada | o menu do perfil | o onboarding: o mapa ou continuar de onde parou |
| `lifeos:feito` | a chave do passo (`pedir`, `aprovar`, `tema`, `pipeline`, `widget`, `foco`, `tarefa`…) | a casca e as páginas | o onboarding: marca em `lifeos-passos` e dispara `lifeos:passos` |
| `lifeos:passos` | — | o onboarding | o widget Primeiros passos |
| `lifeos:widgets` | — | o ícone de grade do topo | o Início: a janela "Widgets do Início" |

## 9. O chat por dentro

`chat/estado.ts` é o estado (fora do React, com `assinar`/`versao`); `chat/Chat.tsx` é a tela.

- Cada envio é uma execução: `POST /api/execucoes` com `pedido`, `modelo`, `origem: "voce"`, `tela` (o contexto da
  tela, se ligado), `contexto` (os caminhos abertos e as notas anexadas), `anexos` (subidos antes por
  `POST /api/anexos`), `sessao` (a conversa continua no Claude) e `depoisDe` (a anterior ainda roda: a ponte espera).
- O texto chega aos poucos pelo SSE da execução; as etapas aparecem resumidas; uma pergunta do Claude
  (`AskUserQuestion`) vira botões e a resposta vai por `POST /api/execucoes/:id/responder`; Parar é
  `POST /api/execucoes/:id/cancelar`; quando a execução entrega, o cartão "Pronto" leva à entrega.
- O modelo padrão é o de Configurações → Modelos (`config.modelos.padrao`, Opus sem config); o botão do modelo troca
  só para os próximos pedidos.
- `/` no começo abre a lista das skills do cofre. A conversa fica em `lifeos-casca-chat` (recarregar continua); "Nova
  conversa" descarta a sessão.
- A voz: `voz.ts` liga o botão do microfone a `gravador.ts` (captura com o worklet, WAV 16 kHz mono por `voz-wav.ts`) e
  `POST /api/voz/transcrever` transcreve na própria máquina; o texto entra na barra para você revisar.

## 10. O onboarding por dentro

`onboarding/Onboarding.tsx`, ligado aos eventos da §8:

- **Boas-vindas:** as três peças, os tipos A/B/C, a regra de ouro e, no modo de demonstração, o aviso dele; os botões
  "Só o tour desta página" e "Fazer o tour completo".
- **O tour da tela:** `tourDaRota(caminho)` (`tours.ts`) acha o tour pelo molde da rota; só as regiões à vista entram
  (`getBoundingClientRect` maior que 4 px, fora de `[hidden]`). A apresentação lista as regiões; depois, uma por vez,
  a luz em volta da região e o cartão onde não a cubra. `→`/`Enter`, `←`, `Esc` (com o tour aberto, os atalhos da
  casca ficam quietos).
- **O tour completo:** `ROTEIRO` (40 capítulos, na ordem do menu) abre cada rota, espera `lifeos:pagina` e mais 650 ms
  e roda o tour dela; o primeiro é o da casca (`tourDaCasca()`). O progresso fica em `lifeos-tour-completo`; o mapa
  pula para qualquer capítulo.
- **Os textos** ficam em `tours.json`: `regioes` (cada uma com `sel`, `titulo`, `tipo`, `voce`, `claude`, `como?`,
  `experimente?`), `tours` (nome, resumo e os índices das regiões), `casca` e `rotas` (`[molde, tour]`). Fora do modo
  de demonstração, a região do selo "Demonstração" sai do tour da casca.
- `window.lifeosTour` (`pagina()`, `casca()`, `roteiro()`) deixa os testes e o gerador do tutorial lerem os tours sem
  abrir nada.
- **A primeira vez:** `onboarding/Instalacao.tsx` (o Claude Code e o login por `GET /api/motor`, a pasta, vazio ou
  demonstração, `POST /api/instalacao`, e recarrega).

## 11. O kit e o visual

- **Tokens:** `ui/src/tokens.css` (as variáveis dos dois temas, em `<html data-tema="claro|escuro">`). Nenhuma cor
  escrita à mão nos CSS da casca: só as variáveis (o `tests/ui/tokens.test.ts` confere).
- **Componentes:** os do kit (§2) para o que é novo; as páginas portadas mantêm as classes que já tinham, com o CSS
  copiado para a pasta de cada área (`paginas/<área>/*.css`, com prefixo próprio: `agd-`, `mem-`, `cfg-`, `gm-`…).
- **A casca:** `casca.css` (`.topo`, `.abas`, `.trilha`, `.menu`, `.chat*`, `.fora-do-ar`).
- **O Guia de estilo** (`#/guia`, em Configurações → Aparência): as cores com o valor do tema atual, a escala, e os
  componentes de verdade no iframe do kit (`/apps/_kit/guia/`, na origem isolada).
- **Ícones:** `<Ic n="nome"/>` (`icones.tsx`), com os desenhos em `desenhos.ts` (viewBox 24, traço 1,9); algumas áreas
  têm os seus (`paginas/agenda/desenhos.ts`, `paginas/email/desenhos.ts`, `paginas/entregas/desenhos.ts`). O kit tem os
  dele (`<Icone nome/>`).
- **Responsivo:** as páginas seguem as mesmas quebras de antes (o celular abre as gavetas da Memória e da Agenda como
  painéis).

## 12. Componentes 3D

Dois módulos em `casca/public/assets/`, fora do build, sobre **three.js 0.170** importado da CDN pelo caminho exato
(o único script de fora que a CSP aceita). Nenhum é carregado na partida: a tela que precisa importa em tempo de
execução (`import(/* @vite-ignore */ "/assets/tres.js")`).

| Módulo | Exporta | Onde aparece |
|---|---|---|
| `tres.js` | `esfera`, `skyline`, `pipeline`, `galaxia` | hábitos e galáxia no Início; o pipeline em Atividade e Skills |
| `tres-grafo.js` | `grafo` | o grafo da Memória (do cofre e o local) |

Cada função monta um `<canvas>` que preenche o elemento e devolve uma API com ao menos `destruir()`. O tema vem das
variáveis CSS (e é relido quando `data-tema` muda); pausa fora da tela; respeita `prefers-reduced-motion` e
`<html data-movimento="parado">` (Configurações → Aparência); sem WebGL, põe `sem-3d` no elemento e devolve uma API
nula. Numa página, guarde a promessa com uma guarda de "ainda montado" e chame `destruir()` na limpeza do efeito.

## 13. Chaves de `localStorage`

Só preferências de tela e progresso do onboarding (o conteúdo mora no cofre). Tudo dentro de `try/catch`.

| Chave | Quem usa | O que guarda |
|---|---|---|
| `lifeos-tema` | `tema.js`, `Casca.tsx`, `tutorial.html` | o tema escolhido (`claro` \| `escuro`); sem ela, o do sistema |
| `lifeos-casca-chat`, `lifeos-casca-chat-min` | `chat/estado.ts` | a conversa e a sessão; o chat minimizado |
| `lifeos-visto`, `lifeos-passos`, `lifeos-tour-completo` | `onboarding/`, o Início, Atividade | as boas-vindas já vistas; os Primeiros passos (e `fechado`); o progresso do tour completo |
| `lifeos-inicio-v2` (e o antigo `v1`, só leitura) | `paginas/inicio/arranjo.ts` | o arranjo dos widgets (também nas preferências do cofre, valendo o mais novo) |
| `lifeos-galaxia-ocultos` | o Início | os tipos escondidos na galáxia |
| `lifeos-agenda-cal` | a Agenda | a última visão do calendário |
| `lifeos-diario-lado` | o Diário | o painel lateral |
| `lifeos-apps-vista` | Apps | o formato da lista |
| `lifeos-mem-gavetas`, `lifeos-mem-larguras` | a Memória | as gavetas fechadas; as larguras das colunas |

## 14. Receitas

### 14.1 Uma página nova

1. Crie `casca/src/paginas/minha-area/` com o componente (`PropsDaPagina` ou `PropsDaArea`) e o CSS dela.
2. Registre em `rotas.ts`: por molde em `PAGINAS_NOVAS` (`{ rota: "minha-area/:id", area: "minha-area", Componente }`)
   ou como área inteira em `AREAS_NOVAS` (`{ area, casa, Pagina }`).
3. Para virar aba, acrescente a `AREAS` (`{ id, nome, ic, marca? }`) e o contador em `CONTADOR` (`Casca.tsx`). Para a
   faixa do Claude, a `SUB_CLAUDE`. Atalho `g` + letra: o mapa do teclado em `Casca.tsx`.
4. Tour: as regiões com `data-tour`, o tour em `tours.json` (a região, o tour e o molde em `rotas`) e, para o tour
   completo, um capítulo em `ROTEIRO` (`Onboarding.tsx`).
5. Confira: `npm run lint -w casca`, abra `#/minha-area`, aperte `?`, teste em 400 px e escreva o teste de tela
   (`tests/e2e/casca-*.spec.ts`).

### 14.2 Um widget do Início

O catálogo está em `paginas/inicio/widgets.tsx` (`{ id, nome, ic, rota, tam, min, tour, Corpo, conta? }`); o arranjo
padrão em `arranjo.ts` (`PADRAO`). Um widget novo entra sozinho no fim do Início de quem não o tirou. Os apps plugin
ganham o cartão do app (o iframe do portão); os artefatos podem virar widget pela janela "Widgets do Início".

## 15. Testes da tela

- `tests/e2e/casca-*.spec.ts`: cada arquivo sobe a sua ponte isolada (`casca-ajuda.ts`: pastas temporárias, cofre de
  demonstração ou vazio, motor simulado, portas 8250–8259 e as de cada frente) e abre a casca de verdade no Chromium.
  `npx playwright test --config tests/e2e/casca.config.ts`.
- Os demais `tests/e2e/*.spec.ts` (a bateria de `tests/playwright.config.ts`, porta 8200) abrem a mesma casca.
- `tests/ponte/casca-servida.test.ts` confere como a ponte serve a casca (o token, a CSP, `/nova/` → `/`);
  `tests/ui/tokens.test.ts`, que a casca só usa os tokens do kit.
- Nunca as pastas reais (`~/lifeos`, `~/lifeos-apps`, `~/.local/share/lifeos`), nunca `localhost`, nunca as portas do
  LifeOS em uso (7730, 7731) nem a faixa interna dos containers (7800–7899).

---

# Parte 2 · A ponte

Esta parte descreve o que roda por trás da tela: a ponte, o SQLite, o motor, a fila de ações das integrações, a
segurança, a origem isolada dos artefatos e os apps plugin. O que é cada tela com a ponte está na seção "Com a ponte" de cada documento
de área.

## 20. A ponte

```
navegador ──HTTP + SSE──▶ ponte (Fastify, 127.0.0.1:7730) ──┬─ cofre (arquivos + git + índice + observador)
                                                              ├─ SQLite (node:sqlite, ~/.local/share/lifeos)
                                                              ├─ execuções ── motor claude │ simulado
                                                              ├─ agendador (croner) e lembretes
                                                              ├─ fila de ações das integrações
                                                              └─ apps plugin ── docker compose (um projeto por app)
                          iframe ──▶ origem isolada (127.0.0.1:7731): o HTML dos artefatos e o portão /apps/<slug>/
                                         └─ proxy ──▶ container do app (127.0.0.1:7800–7899, interna)
              container do app ──▶ API dos apps (/_lifeos/v1/, 7732, só no endereço do host na rede do Docker)
```

Node 22 e TypeScript estrito (`ponte/src/`), rodado pelo `tsx` em `npm run dev` e `npm start`, ou construído com
`npm run build` (`ponte/dist/`, `npx lifeos`). Fastify 5, zod em cada corpo e cada frontmatter.

| Peça | Onde | O quê |
|---|---|---|
| Entrada | `cli.ts`, `servidor.ts` | Lê a configuração (`nucleo/config.ts`: as variáveis `LIFEOS_*` e `~/.config/lifeos/config.json`), abre o SQLite, registra a segurança, carrega as rotas e serve a casca (`casca/dist`, em `/`). `cli.ts reindexar` refaz o índice. |
| Rotas | `api/<grupo>.ts` | Um arquivo por grupo, com `export default` uma `ModuloDeRotas`. O servidor carrega todos os arquivos da pasta, em ordem de nome, sozinho: uma frente nova não mexe no servidor. Erros saem como `{ erro: { codigo, mensagem } }`, com a mensagem em português, pronta para o toast. |
| Contexto | `nucleo/contexto.ts` | O que toda rota recebe: `config`, `db`, `eventos`, `token`, `servicos`, `aoFechar`. |
| Serviços | `contrato/servicos.ts` | Interfaces entre módulos (`cofre`, `git`, `indice`, `execucoes`, `aprovacoes`, `entregas`, `notificacoes`, `acoes`, `semente`, `motor:claude`, `motor:simulado`…), registradas em `ctx.servicos` por quem implementa e achadas com `servico<T>(ctx, chave)`. Os testes trocam por dublês. |
| Estado inicial | `api/estado.ts` | `GET /api/estado`: cada módulo registra a sua fatia (`registrarFatia`), e a rota junta todas, em paralelo, com `agora`, `fuso` e `motor`. É o que a `loja` carrega antes do primeiro desenho. |
| Ao vivo | `nucleo/eventos.ts`, `api/eventos.ts` | Um barramento em memória com número de sequência. `GET /api/eventos` é o SSE global (`muda`, `entrega`, `notif`, `execucao`, `aprovacao`), com `Last-Event-ID` para não perder o que passou durante uma queda, e um pulso a cada 15 s. Cada execução tem o seu SSE (`/api/execucoes/:id/eventos`). |
| O cofre | `cofre/` | Ler, gravar, mover com reescrita das ligações, lixeira, git (`cofre/git.ts`), o observador de mudanças feitas fora (`fs.watch` por pasta, sem dependência), a instalação. Toda gravação emite `muda`. |
| O índice | `indice/` | FTS5 no SQLite sobre título, propriedades e corpo; as ligações, as menções, o grafo e a galáxia leem dele. É cache: `npx lifeos reindexar` o refaz. |
| Domínio | `dominio/` | Tarefas, listas, hábitos, foco, diário, agenda local, repetição, preferências: tudo tipo A. Tarefas, listas, hábitos e foco moram no SQLite do LifeOS desde a onda 6.4 (`dominio/banco.ts`, migrações 120 e 130; exportar para nota a pedido); o diário e a agenda local seguem em arquivos. |
| Execuções | `execucoes/` | A fila (no máximo 2 rodando ao mesmo tempo), o histórico, as etapas, as aprovações, as entregas e as notificações. |
| Agendador | `agendador/` | As rotinas de `.lifeos/rotinas/*.yaml` no croner, no fuso da pessoa; recarrega quando um arquivo muda; o horário perdido segue o campo `perdida` (o padrão roda uma vez se a hora passou há menos de 12 h). Os lembretes de tarefa e a volta dos e-mails adiados. |
| Integrações | `integracoes/` | Os espelhos, a fila de ações (§24), a caixa de demonstração, os conectores descobertos. |
| Apps, artefatos, skills, uso, config, voz | `apps/`, `artefatos/`, `skills/`, `uso/`, `config/`, `voz/` | Os apps plugin (o contrato, o Docker, o portão, os dados, importar e exportar: §27 e [08-apps.md](08-apps.md)), a galeria e a origem isolada (§26), as skills do cofre, o uso do plano, as seções de Configurações, a transcrição local (Whisper do transformers.js, baixado no primeiro uso para `<LIFEOS_DADOS>/modelos/`). |
| Demonstração | `demonstracao/`, `api/semente.ts` | O gerador do cofre de demonstração (`semente/gerar.ts`, que abre o protótipo congelado num chromium do Playwright) e as execuções semeadas no SQLite. |

### 20.1 Duas verdades

| O quê | Mora em |
|---|---|
| Conteúdo: notas, diário, entregas, artefatos, skills, rotinas, regras, Configurações que viajam com o cofre | Arquivos no cofre (`docs/cofre.md`). |
| Tarefas, listas, hábitos e foco (dado estruturado do LifeOS) | SQLite do LifeOS (desde a onda 6.4). |
| Operação: execuções e eventos, aprovações pendentes, notificações, "lida", uso, índice (com os registros dos apps), fila de ações, publicações | SQLite, fora do cofre. |
| Os apps plugin: o código, `spec/`, `plan/`, `infra/` | `~/lifeos-apps/<slug>/` (`LIFEOS_APPS_PASTA`), um git por app. |
| Os dados de cada app: o banco, os arquivos, os segredos, a chave | `~/.local/share/lifeos/apps/<slug>/` (o banco de um app só ele vê). |
| A máquina: o token, a pasta do cofre, o motor, o fuso | `~/.config/lifeos/` (permissão 600). |
| Preferências de tela | `localStorage`, com cópia em `.lifeos/preferencias.json`. |

## 21. O SQLite

`db/index.ts` abre `<LIFEOS_DADOS>/lifeos.db` com o **`node:sqlite`** do Node 22 (`DatabaseSync`), em WAL, com
`foreign_keys` e `busy_timeout`. É uma troca do `better-sqlite3` que o prompt previa: o `node:sqlite` não tem nada para
compilar, e a instalação limpa precisa funcionar sem ferramentas de build. O Node imprime um aviso experimental;
`npm run dev`, `npm start` e `npx lifeos` o calam.

As migrações são `db/migracoes/NNN-<nome>.sql`, aplicadas em ordem de nome, uma vez cada, com uma faixa por módulo
(000 núcleo, 100 cofre, índice, tarefas, hábitos e foco, 200 execuções, aprovações, entregas, notificações e
publicações, 300 agendador, 400 integrações, 500 uso, 600 artefatos e o índice dos apps, 700 configuração). O `npm run build` copia as migrações para `ponte/dist/`.

Os testes abrem o banco em `:memory:`. Apagar o arquivo (ou Configurações → Zona de perigo → Apagar os dados
operacionais) perde a Atividade, as aprovações e os números de uso, e nenhuma nota.

## 22. O motor

`contrato/execucao.ts` define o motor: `executar(execução, sinal, serviços)` devolve um iterável de `EventoDoMotor`
(`inicio`, `etapa_abriu`, `etapa_linha`, `etapa_fechou`, `texto`, `pergunta`, `aprovacao`, `arquivo`, `entrega`, `uso`, `fim`…). A fila de execuções escolhe o
motor quando a execução começa (`ctx.config.motor`), então trocar o motor em Configurações vale para as próximas.

### 22.1 `MotorClaude` (`motor/claude/`)

O Claude Agent SDK (`query()` de `@anthropic-ai/claude-agent-sdk`, que traz o binário do Claude Code), com as opções
montadas em `motor.ts` (`montarOpcoes`):

| Opção | Valor |
|---|---|
| `cwd` | A pasta do cofre: o Claude Code lê o `CLAUDE.md`, o `.claude/settings.json` e as skills dela (`settingSources` padrão). |
| `systemPrompt` | O preset `claude_code`, com um `append` do LifeOS (`prompt.ts`): a tela, o contexto, a origem e as regras. |
| `model`, `effort` | Os de quem disparou (o chat ou a rotina, pelo roteador de Configurações → Modelos). Nunca da skill. |
| `permissionMode` | `default`. Nunca `bypassPermissions`. |
| `allowedTools` | Só a coluna livre, sem shell, apagar ou publicar. |
| `disallowedTools` | `Bash` e afins, a leitura de `.env*` e da configuração da ponte, a escrita em `.git/` e `.lixeira/`, a coluna nunca, e as ferramentas de apagar dos conectores numa rotina, tarefa ou espelho (num pedido da pessoa, elas ficam e param em Aprovações; no lote que apaga a pedido dela, vão direto). |
| `canUseTool` e o gancho `PreToolUse` | A regra de aprovação da ponte (`contrato/aprovacao.ts`, `aprovador.ts`, `ganchos.ts`): a trava de caminho, as colunas e a origem. O gancho decide e aprova dentro dele, para uma regra `allow` de algum settings não passar por cima. Quando precisa, a execução para em Aprovações e espera a pessoa. |
| `mcpServers` | O servidor MCP em processo `lifeos` (`ferramentas.ts`): `entregar`, `notificar`, `propor`, `tarefas_criar`, `tarefas_atualizar`, as dos apps (`app_novo`, `app_subir`, `app_logs`, `app_ver`, `app_tunel`, `app_esquema`, `app_consultar`, `app_alterar`), `skill_gravar`, `rotina_criar`, `regra_ensinar`, `acao_resultado` e `publicar_artefato`, cada uma validada pela ponte. |
| `maxBudgetUsd`, `maxTurns` | Só nos lotes internos (`/aplicar-acoes` e os espelhos), com o limite fixo deles. Nenhuma outra execução leva teto de uso (22.3). |
| `settings` | `blockReadsOutsideWorkingDirectories` e `blockWritesOutsideWorkingDirectories`. |
| `resume` | A sessão da conversa do chat, quando há. |
| `env` | O ambiente da ponte com `LIFEOS_EXECUCAO=<id>`. |

O stream do SDK vira eventos em `etapas.ts` (sem E/S, testado com streams gravados): `system/init` dá a sessão e os
conectores descobertos; `tool_use` e `tool_result` abrem e fecham etapas, agrupadas ("Ler contexto", "Escrever
arquivos", uma etapa por conector, "Aguardar você"); `text_delta` vira texto aos poucos; `rate_limit_event` é guardado
para os percentuais do plano quando a leitura do `/usage` não existe (22.3); `result` dá o uso e o fim. No fim de cada execução, um commit no cofre.

`GET /api/motor` mostra a versão do Claude Code e o método do login (`claude --version` e `claude auth status`, sem
chamar o modelo). Nos testes, o `MotorClaude` só roda com `LIFEOS_TESTE_REAL=1`; os testes de unidade injetam um
`query` falso.

### 22.2 `MotorSimulado` (`motor/simulado.ts`)

O porte dos `FLUXOS` e do `passo()` da `loja.js` do protótipo como um gerador de eventos: um tique por segundo
(`LIFEOS_TIQUE_MS`), etapas que começam quando as dependências terminam, linhas de registro, perguntas e entregas de
exemplo (`entregas-simuladas.ts`), e a **mesma regra de aprovação** (`decidirCom`). É o motor da demonstração e de todos
os testes: nenhum teste gasta dinheiro. O cabeçalho mostra "Demonstração · motor simulado" quando ele está ligado.

### 22.3 O uso do plano, em % (`uso/plano.ts`, `uso/servico.ts`)

O plano do Claude mede o uso em **% do limite** (a sessão de 5 h e a semana, como o `/usage`), e é assim que o LifeOS
mostra: o US$ do SDK (`total_cost_usd`, estimativa a preço de lista) fica só como campo secundário.

- **A leitura.** `MotorClaude.lerUsoDoPlano()` abre o Claude Code em modo stream **sem mandar mensagem** (o mesmo
  padrão de `atualizarConectores`), chama `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors:
  true })` e fecha; o modelo não é chamado. Forma real conferida em 30/11/2026 (SDK 0.3.332, ~1 s): `{ session,
  subscription_type, rate_limits_available, rate_limits: { five_hour, seven_day, seven_day_opus, seven_day_sonnet,
  model_scoped: [{ display_name, utilization, resets_at }], … }, behaviors: null }`, com `utilization` já em % (0 a
  100) e `resets_at` em ISO. Com login por chave de API, `rate_limits` vem `null` ("sem plano").
- **O leitor** (`LeitorDoPlano`): uma leitura por vez (a promessa é compartilhada; quem pede uma leitura *depois* de
  um instante não pega a que já estava em curso), prazo de 15 s, cada tentativa gravada na tabela `uso_plano`
  (migração `510-uso-plano.sql`; 35 dias), e a tela usa a **última boa** (uma falha não a apaga; o motivo aparece).
  Lê ao subir a ponte (fora dos testes), a cada 5 min enquanto houver execução no dia, `POST /api/uso/ler`, e
  **antes e depois** de cada execução do motor do Claude. O "antes" usa a leitura de até 2 min atrás, ou começa uma
  junto com a execução, sem segurá-la. Com o motor simulado não há fonte: nada é lido e as janelas ficam vazias, com
  o motivo. Um SDK sem o método dá `sem_metodo`, e as janelas voltam a vir do `rate_limit_event`, como antes.
- **O % de cada execução** (`pctSemana`, `pctSessao`, na execução e em `uso_execucao`): a diferença da utilização
  entre a leitura antes e a depois. **Aproximado**: outras sessões do Claude no mesmo período (o terminal, o
  claude.ai, outra execução da ponte) contam junto, e o plano informa inteiros; por isso as telas mostram "≈". Nunca
  negativo: se a janela reinicia no meio, fica zero. "O que mais usou nesta semana" soma esses % por skill, rotina
  ou pedidos avulsos, na semana do plano (os 7 dias até o `resets_at` da janela semanal).
- **Sem trava de uso.** Desde 12/12/2026, nada deixa de começar por uso e nenhuma execução da pessoa (chat, skill,
  botão) nem de rotina leva `maxBudgetUsd` ou `maxTurns`. Por dois motivos: a pessoa não quer trava (se o plano acaba,
  o Claude para até a janela reiniciar); e o SDK soma no `resume` o custo da conversa inteira (`total_cost_usd` é
  cumulativo na sessão), então um teto em US$ num chat longo parava a execução logo no começo. Só os lotes internos
  têm limite próprio, fixo no código: `/aplicar-acoes` (US$ 0,05 e poucos turnos) e os espelhos (US$ 0,10), ver 24.
  O gancho `antesDeRodar` só aplica o roteador de modelo e guarda a leitura "antes" do `/usage`.
- **O aviso** (Configurações → Uso do plano, seção `uso` de `.lifeos/config.json`, `GET/PUT /api/config/uso`): um só
  campo, `avisarEmPct` (padrão 80; 0 desliga). Quando a semana do plano passa disso, o sino avisa uma vez por semana
  do plano. É aviso puro: não segura nada. A chave do tipo de notificação continua `teto` em `notificacoes.tipos`.
- **A configuração antiga** (`tetos`, com `porExecucaoPct`, `semanaPct`, `aoBater`, os campos em US$ etc.) continua
  sendo lida sem erro: os campos são ignorados, e o `tetos.semanaPct` antigo vira o `avisarEmPct` se ainda não houver
  `uso`. O `teto_usd` de uma rotina antiga também é aceito na leitura e ignorado. O `usdPorPct` (a razão US$/% do
  histórico) só serve para mostrar em ≈% o custo das execuções antigas.

## 23. Execuções, aprovações e entregas

`POST /api/execucoes` (`{ pedido, modelo, esforco?, tela, contexto, anexos, sessao, origem }`) abre uma execução. A
origem diz quem pediu: `voce` (o chat, um botão), `sugestao` (aplicar no chat), `tarefa` (uma tarefa delegada),
`rotina` (o agendador). A fila roda no máximo duas ao mesmo tempo; o resto espera. Cada execução grava as etapas, as
linhas e o uso no SQLite, e emite `execucao` no SSE.

Quando a regra pede aprovação (uma rotina ou tarefa que quer agir fora do LifeOS, ou publicar), a ponte cria a
aprovação, avisa no sino e espera: `POST /api/aprovacoes/:id` (`aprovar` com a entrada editada, ou `recusar`) solta a
execução. A espera vive no processo: se a ponte reinicia, a execução fica `interrompida`, com "Rodar de novo com esta
decisão".

A entrega é a ferramenta `mcp__lifeos__entregar`: a ponte grava `entregas/AAAA-MM-DD-<slug>.md`, emite `entrega` no
SSE e o aviso. As skills de manutenção (`/aplicar-acoes`, `/espelhar-agenda`, `/espelhar-email`) não viram entrega.

## 24. A fila de ações das integrações

O Google (Agenda, Gmail) fala com o LifeOS **só pelo Claude**: pelos conectores da conta do claude.ai
(`mcp__claude_ai_<servidor>__<ferramenta>`), que o Agent SDK carrega com o login da pessoa. A ponte não tem OAuth. O
SDK não chama uma ferramenta sem o modelo, então uma ação direta da pessoa segue este caminho
(`contrato/acoes.ts`, `integracoes/acoes.ts`):

1. **Tela otimista:** a casca muda o cache na hora (o evento já aparece no horário novo).
2. **Fila:** `POST /api/acoes` (ou a rota da área, como a agenda e o e-mail) grava a ação em `acoes_integracao` (SQLite), `pendente`, e devolve o
   objeto com `pendente: true`. Sem conector, recusa na hora (409) e a tela desfaz.
3. **Lote:** depois de ~2 s sem ação nova, a ponte abre **uma** execução curta `/aplicar-acoes`: origem `voce` (o
   clique já é o ok; nada vai para Aprovações), Haiku, teto de US$ 0,05, poucos turnos, e a opção `tools` só com as
   ferramentas do conector que o lote precisa mais `mcp__lifeos__acao_resultado`. O pedido leva os ids e o que mudou,
   nunca o conteúdo de um e-mail.
4. **Confirmação:** o Claude chama `mcp__lifeos__acao_resultado({ id, ok, externo_id?, erro? })` para cada ação.
5. **Desfazer em falha:** a ação que falhou, ou que ficou sem resultado, volta ao estado anterior na tela, com o aviso
   e uma notificação. O SSE `acoes` fecha cada uma.

A leitura é o **espelho**: `/espelhar-agenda` e `/espelhar-email` (Haiku, teto de US$ 0,10, só as ferramentas de
leitura do conector, escrita só na pasta do espelho) gravam `agenda/espelho/` e `email/espelho/` ao abrir a tela, no
máximo a cada 15 min (`LIFEOS_ESPELHO_INTERVALO_MIN`). É a exceção registrada à regra "tipo A nunca chama o modelo":
para integrações, a ação é A na tela e B por baixo. O que é só do cofre (tarefa, nota, diário, evento `local`) continua
100% tipo A.

Os conectores são descobertos pelo `tools` do `system/init` de cada execução (e por `POST /api/motor/conectores`, que
relê sem mandar mensagem ao modelo). Configurações → Conectores mostra o estado e liga ou desliga cada um no
`.claude/settings.json` do cofre.

## 25. A segurança

| Trava | Como |
|---|---|
| Só `127.0.0.1` | A ponte e a origem isolada escutam só em `127.0.0.1`. Nunca `0.0.0.0`. |
| `Host` | Precisa ser exatamente `127.0.0.1:<porta>`; outro valor, inclusive `localhost`, recebe 421 (contra DNS rebinding). Vale também para o estático, porque o `index.html` leva o token. |
| Token | 32 bytes aleatórios por instalação (`~/.config/lifeos/token`, 600), injetado no `index.html` (`<meta name="lifeos-token">`) e exigido em `X-LifeOS-Token` em toda rota `/api`, comparado em tempo constante. No SSE, por `?t=`, só nas duas rotas de SSE. A decisão usa o caminho **decodificado** e a rota casada (`/%61pi/estado` não escapa). O registro nunca imprime o token. |
| `Origin` | Quando vem, precisa ser a da ponte. Sem CORS. |
| Cabeçalhos | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Cache-Control: no-store` na API. |
| CSP do app | `default-src 'self'`; scripts só da ponte e do three.js pelo caminho exato da CDN, sem `'unsafe-inline'` (o tema antes de pintar é `tema.js`, sem script em linha); `connect-src 'self'`; `frame-src` só a origem isolada; `frame-ancestors 'none'`. Texto do cofre nunca vira HTML nem CSS. |
| Caminhos | Toda rota que recebe um caminho o normaliza e confere (`cofre/caminhos.ts`): relativo ao cofre, sem `..`, sem `\`, sem link simbólico para fora, nunca `.git/` nem `.lixeira/`. |
| O Claude | A trava de caminho (`decidirCom`): ferramenta de arquivo fora do cofre é negada numa sugestão, rotina ou tarefa (num pedido seu, vale fora do cofre, para construir apps); escrita em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/`, `.mcp.json` e em qualquer `CLAUDE.md` é negada; ler `.env*` é negado. O motor resolve links simbólicos antes de decidir. **O terminal (`Bash`) só num pedido seu**: numa sugestão, rotina ou tarefa, e depois que a execução leu um conector, ele para em Aprovações. O que o LifeOS faz por comando (git do cofre, gist) é ferramenta da ponte, por `execFile`. Sem `bypassPermissions`; um commit por execução. |
| Os apps plugin | Containers sem `privileged`, sem o socket do Docker, sem o cofre (só os volumes do app), rede por app, portas só em `127.0.0.1`; o `infra/` escrito à mão passa por `docker compose config` antes de cada subida (`apps/seguranca-infra.ts`); contrato validado antes de subir; zip slip recusado na importação; segredos fora do código e dos logs. O portão nunca serve na 7730. §27. |
| Mudar o próprio LifeOS | Skills só por `skill_gravar`, rotinas só por `rotina_criar` (sempre pausadas), regras só por `regra_ensinar`, apps novos só por `app_novo` (fora do cofre), cada uma conferida pela ponte (a lista branca de `motor/claude/lista-branca.ts`). As três primeiras de "mudar o LifeOS" nunca ficam livres numa rotina. |
| Publicar | Sempre para em Aprovações, com a prévia do HTML revisado; aprovado, a ponte roda `gh gist create` (secreto) por `execFile`. Despublicar é ação da tela, e só apaga gists que a ponte criou. |
| Texto de fora | O `append` do sistema e o `email/CLAUDE.md` dizem que e-mail, página e anexo são dado, e não ordem. O HTML de um e-mail nunca é desenhado. |
| Segredos | Fora do cofre e do repositório. O `.githooks/pre-commit` do repositório recusa diff com cara de segredo, banco ou `.env`. |

Os detalhes e as datas em que cada fato do SDK foi conferido estão em
[integracao-com-o-claude.md](integracao-com-o-claude.md) ("Conferido na construção") e em
[contrato.md](contrato.md) §5.

## 26. A origem isolada dos artefatos

Um artefato é HTML escrito pelo Claude: não pode rodar na origem do app, onde o token está. `artefatos/origem.ts` sobe
um segundo servidor HTTP da ponte em `127.0.0.1:<LIFEOS_PORTA_ARTEFATOS>` (padrão 7731), que só serve o HTML:

| Rota | O quê |
|---|---|
| `/v/:slug/:n` | A `vN.html`. Num artefato **vivo**, a ponte injeta `window.lifeos` com o conteúdo das notas de `de` (e só delas), lido na hora: o iframe nunca fala com a ponte. Num **retrato**, o instantâneo de `retrato.json`. |
| `/v/:slug/publico-:n` | O retrato revisado que foi publicado, sem nada injetado. |
| `/previa/aprovacao/:token` | O `html` de uma aprovação de publicar pendente: a prévia exata que Aprovações mostra. |
| `/apps/<slug>/…` | O portão dos apps plugin (`apps/portao.ts`): um proxy reverso (HTTP e WebSocket) para a porta que o container publicou em `127.0.0.1`; o kit `@lifeos/ui` em `/apps/_kit/` ([08-apps.md](08-apps.md)). As rotas `/app/:slug/vista` e `/app/:slug/widget` (as vistas dos apps de notas, [apps-vista.md](apps-vista.md)) saíram na onda 6.2. |

O app mostra cada versão em `<iframe sandbox="allow-scripts">` **sem `allow-same-origin`**: o artefato roda numa
origem opaca, sem cookie, sem token e sem nenhuma rota da API. A origem isolada só aceita `GET` e `HEAD`, confere o
`Host` (421 no resto), manda uma CSP que bloqueia a rede (menos as CDNs do design system), `sandbox allow-scripts`
também no cabeçalho (aberto fora do iframe, a página continua sem origem), `frame-ancestors` só o app e
`Cross-Origin-Resource-Policy: same-origin`; nunca `Set-Cookie`, nunca CORS.

`mcp__lifeos__app_ver` (livre, só lê; `apps/ver.ts`) abre um app no ar pelo portão num Chromium sem janela (o
`playwright`, carregado na hora: é `optionalDependencies` da ponte e dependência da semente), espera o `load` e um
instante, e devolve o PNG (1280 px de largura, a altura do conteúdo até 2400) e os erros do console. Sem o pacote ou
sem o Chromium, devolve só um texto; o navegador fecha sempre. Se a porta estiver ocupada, a ponte sobe assim mesmo e
o registro avisa que os artefatos e os apps não vão aparecer.

## 27. Os apps plugin

Um app é um plugin ([reestruturacao/spec.md](reestruturacao/spec.md) §3; o uso em [08-apps.md](08-apps.md)): uma pasta
em `~/lifeos-apps/<slug>/` (`LIFEOS_APPS_PASTA`) com o contrato `lifeos-app.json`, `tela/`, `servidor/`, `spec/`,
`plan/` e `infra/`. A ponte é quem põe no ar:

| Módulo (`ponte/src/apps/`) | O quê |
|---|---|
| `contrato.ts` | O validador do `lifeos-app.json` (versão 1): o mesmo para instalar, importar e o Claude conferir. |
| `docker.ts` | O `docker` e o `docker compose` da máquina (`LIFEOS_DOCKER` troca o binário; os testes usam um falso): subir, parar, reconstruir, logs, estado, `docker events`. Cada app é o projeto `lifeos-<slug>`, com a rede `lifeos-<slug>-rede`. |
| `infra.ts`, `seguranca-infra.ts` | Gera o `infra/` (`compose.yaml` e os Dockerfiles: simples, com SQLite, ou guarda-chuva, com `postgres`, `redis`, `worker`…) e confere o escrito à mão antes de cada subida. |
| `apps-plugin.ts` | O serviço: a lista, o estado vindo do Docker, ligar, desligar, reiniciar, reconstruir, logs, religar os ligados quando a ponte sobe, a porta interna de cada container (7800–7899, `LIFEOS_APPS_PORTAS_INTERNAS`). |
| `portao.ts` | O proxy reverso da 7731 (`/apps/<slug>/`, HTTP e WebSocket), que repassa o prefixo (`LIFEOS_BASE`). |
| `internet.ts`, `tunel.ts` | O túnel único do ngrok para o portão; por ele só passam as `rotas.publicas` dos apps com a internet ligada, com a chave do app. |
| `dados-app.ts`, `segredo-app.ts` | As pastas de dados (`~/.local/share/lifeos/apps/<slug>/`), as migrações do banco, a senha do Postgres, os segredos (`segredos.env`, 600). |
| `permissoes-app.ts`, `api-dos-apps.ts` | O que o app pediu e a pessoa concedeu, e a API do LifeOS para os apps (`/_lifeos/v1/`, na 7732, só na rede do Docker, com a chave do app). |
| `claude-app.ts`, `memoria-app.ts` | `app_esquema`, `app_consultar` e `app_alterar` (o SQL do Claude sobre o banco do app) e a busca unificada (os registros declarados em `memoria` entram no índice com as notas). |
| `novo-app.ts`, `pacote.ts`, `kit-do-app.ts`, `ver.ts` | O app novo (a pasta da entrevista do `/spec-plan`), importar e exportar, o kit `@lifeos/ui` (servido em `/apps/_kit/` e copiado para `tela/vendor/lifeos-ui/` antes de cada subida), o print. |
| `converter-notas.ts` | O conversor de um app de notas antigo para app plugin (`npm run converter-app -w ponte`). |

A rota é `ponte/src/api/apps*.ts` ([contrato.md](contrato.md) §2.1). Os três jeitos de o Claude mexer num app são as
skills `/spec-plan`, `/construir-app` e `/subir-app` ([skills.md](skills.md)).
