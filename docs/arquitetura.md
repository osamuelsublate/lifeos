# Arquitetura

> Para quem vai mexer no código. A **Parte 1** (seções 1 a 19) é o front: o protótipo, um front estático de HTML, CSS e módulos JavaScript (ES modules), sem build e sem framework. Ela descreve o código como o protótipo o deixou; o que mudou com a ponte está marcado (§8.2.1) e na seção "Com a ponte" de cada documento de área. A **Parte 2** (seções 20 a 26) é a ponte: o servidor local, o SQLite, o motor, a fila de ações das integrações, a segurança e a origem isolada dos artefatos.
>
> Documentos vizinhos: [01-navegacao-e-chat.md](01-navegacao-e-chat.md) (a casca vista por quem usa), [onboarding.md](onboarding.md), [dados-de-exemplo.md](dados-de-exemplo.md), [integracao-com-o-claude.md](integracao-com-o-claude.md).
>
> Este documento é a referência do **contrato de uma página** (seção 6) e do objeto `app` (seção 7).

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Árvore de pastas](#2-árvore-de-pastas)
3. [Como rodar](#3-como-rodar)
4. [A carga do app](#4-a-carga-do-app)
5. [O roteador por hash](#5-o-roteador-por-hash)
6. [O contrato de uma página](#6-o-contrato-de-uma-página)
7. [O objeto `app`](#7-o-objeto-app)
8. [A `loja`](#8-a-loja)
9. [Eventos de documento (`lifeos:*`)](#9-eventos-de-documento-lifeos)
10. [O chat por dentro](#10-o-chat-por-dentro)
11. [O onboarding por dentro](#11-o-onboarding-por-dentro)
12. [O design system (`ds.css`)](#12-o-design-system-dscss)
13. [Ícones](#13-ícones)
14. [Componentes 3D](#14-componentes-3d)
15. [Chaves de `localStorage`](#15-chaves-de-localstorage)
16. [Dados de exemplo](#16-dados-de-exemplo)
17. [Receitas](#17-receitas)
18. [Limites do protótipo](#18-limites-do-protótipo)
19. [Sobras no código](#19-sobras-no-código)

Parte 2 · A ponte

20. [A ponte](#20-a-ponte)
21. [O SQLite](#21-o-sqlite)
22. [O motor](#22-o-motor)
23. [Execuções, aprovações e entregas](#23-execuções-aprovações-e-entregas)
24. [A fila de ações das integrações](#24-a-fila-de-ações-das-integrações)
25. [A segurança](#25-a-segurança)
26. [A origem isolada dos artefatos](#26-a-origem-isolada-dos-artefatos)

---

## 1. Visão geral

Três camadas, todas no navegador:

```
index.html ──carrega──▶ assets/app.js  (a casca: cabeçalho, abas, roteador, chat, menus, janelas, toasts, atalhos)
                            │
                            ├── importa ──▶ assets/loja.js         (o estado: execuções, tarefas, skills, rotinas… + a simulação)
                            │                   └── assets/dados/*  (dados de exemplo e regras de cada área)
                            ├── importa, um a um ──▶ assets/paginas/<area>.js   (cada um exporta `paginas`)
                            ├── importa ──▶ assets/onboarding.js   (boas-vindas, tour da página, tour completo)
                            └── sob demanda ──▶ assets/tres*.js    (cenas 3D, three.js pela CDN)
```

- **A casca** desenha o que é fixo e decide qual página mostrar pelo endereço depois do `#`.
- **Uma página** é uma função `render(el, ctx)` que escreve HTML num `<div class="pagina">` e devolve uma função de limpeza.
- **A `loja`** é o único estado compartilhado. As páginas a leem, pedem mudanças por métodos (`criar`, `aprovar`…) e se redesenham quando ela avisa (`loja.em('muda', …)`).
- **Não há estado persistido** além de preferências de interface no `localStorage`. Recarregar a página devolve os dados de exemplo ao estado inicial.

O HTML é montado com *template strings* e `innerHTML`; os eventos são delegados (um `addEventListener('click')` na raiz da página, que procura o alvo com `closest`). Texto que vem de dados passa por `esc()`.

## 2. Árvore de pastas

```
.
├── index.html              a única página do app: o cabeçalho estático, <main id="conteudo">, <div id="toasts">, os <link> de CSS e o <script type="module">
├── README.md               visão geral, como rodar, o mapa da documentação e as regras do produto
├── docs/                   a documentação (uma por área, mais arquitetura, onboarding, dados de exemplo e integração com o Claude)
├── tests/                  os testes de navegador (Playwright); ver tests/README.md
├── tutorial.html           o tutorial em página: prints de cada tela + os textos do tour, nos dois temas
├── tutorial/
│   ├── gerar.py            gera tutorial/dados.json e os prints a partir do próprio app (Playwright)
│   ├── dados.json          os textos e as caixas de cada região, por tela
│   └── claro/, escuro/     os prints de cada tela em cada tema
└── assets/
    ├── app.js              A CASCA: utilidades, toast, menu, janela, tema, AREAS, roteador, trilha, abas e "Mais", captura,
    │                       chat flutuante, menus do cabeçalho, atalhos, o objeto `app`, a lista MODULOS e o TOUR_CASCA
    ├── loja.js             o estado e a simulação: FLUXOS, execuções, notificações, tarefas, hábitos, skills, rotinas, uso, plano
    ├── onboarding.js       boas-vindas, motor do tour, tour completo (ROTEIRO, mapa, progresso)
    ├── onboarding.css      estilos das boas-vindas, do tour e do tour completo
    ├── icons.js            os ícones (um objeto de trechos SVG), `svg()` e `hidratar()`
    ├── ds.css              o design system: tokens, temas, componentes e os estilos da casca (cabeçalho, abas, chat)
    ├── paginas.css         estilos de páginas que não são componente genérico (Início antigo, Atividade, Insights…)
    ├── tres.js             3D: esfera, skyline, pipeline e galáxia
    ├── tres-grafo.js       3D: o grafo da Memória
    ├── tres-vida.js        3D: os anéis do app Treino
    ├── paginas/            uma área por arquivo; cada módulo exporta `paginas`
    │   ├── inicio.js           Início (a grade de widgets)
    │   ├── _widgets.js         o catálogo de widgets, o arranjo e os Primeiros passos (módulo de apoio)
    │   ├── agenda.js           Agenda (calendário, tarefas, listas, hábitos, foco)
    │   ├── diario.js           Diário
    │   ├── email.js            E-mail
    │   ├── entregas.js         Entregas
    │   ├── aprovacoes.js       Aprovações
    │   ├── memoria.js          Memória (o cofre)
    │   ├── _memoria-vistas.js  vistas da Memória (apoio)
    │   ├── _memoria-artefatos.js  galeria e página de artefato, janela "Novo artefato" (apoio)
    │   ├── apps.js             Apps (o índice)
    │   ├── _apps.js            a lista APPS e os apps fixados (apoio; a casca também importa)
    │   ├── apps-vida.js        os apps Finanças e Treino
    │   ├── apps-novos.js       a tela genérica de um app criado pelo "Novo app"
    │   ├── claude.js           Claude (visão geral)
    │   ├── skills.js, rotinas.js, atividade.js, insights.js   as sub-áreas do Claude
    │   ├── config.js           Configurações
    │   └── *.css               estilos por grupo: hoje, inicio, agenda, diario, email, skills, memoria, apps, apps-vida
    └── dados/              dados de exemplo e as regras de cada área (seção 16)
```

Convenções de nome: arquivo que começa com `_` é **módulo de apoio** (não exporta `paginas` e não entra em `MODULOS`). Classes CSS de página levam o prefixo da área (`agd-`, `mem-`, `gm-`, `en-`, `wd-`…).

## 3. Como rodar

> Com a ponte, o jeito de rodar é o do [README](../README.md): `npm install`, `npm run dev` e `http://127.0.0.1:7730/`. O que segue é o modo sem ponte, que continua funcionando com os dados de exemplo (útil para mexer só no visual).

Qualquer servidor de arquivos estáticos serve. Não abra por `file://`: os módulos ES e os `import()` dinâmicos exigem HTTP.

```bash
python3 -m http.server 8765        # na raiz do repositório; ou: npx serve .
# abra http://localhost:8765/index.html
```

- Não há `package.json`, dependências nem etapa de build. Editou, recarregou.
- A única dependência externa é o **three.js 0.170**, carregado pela CDN (`cdn.jsdelivr.net`) só quando uma cena 3D aparece. Sem rede, o app funciona e as cenas 3D não montam.
- Parâmetros úteis: `?semtour` (sem boas-vindas) e `?tour` (abre o tour da página), sempre **antes** do `#`: `index.html?semtour#/agenda/hoje`.
- Conferir a sintaxe de um módulo sem navegador: `node --input-type=module --check < assets/app.js`.
- Regenerar o tutorial: `uv run --with playwright python tutorial/gerar.py` (com o app no ar; a URL pode vir como argumento ou em `LIFEOS_URL`).
- Rodar os testes: `uv run --with playwright python tests/todos.py` (com o app no ar na porta 8765). `tests/tours.py` confere que toda região de tour existe e que todo controle visível está dentro de alguma região; `tests/varredura.py` visita todas as telas nos dois temas e no celular.

## 4. A carga do app

Ordem do que acontece, do `index.html` ao primeiro desenho:

1. **Script em linha no `<head>`:** lê `lifeos-tema` e define `<html data-tema>` antes de pintar (sem a chave, o tema do sistema; sem `localStorage`, escuro).
2. **CSS:** `ds.css`, `paginas.css`, os CSS de grupo e `onboarding.css`, todos por `<link>`.
3. **`assets/app.js`** (módulo). No corpo do módulo, de cima para baixo:
   - importa `icons.js`, `loja.js` (que já cria os dados e **liga a simulação**, um `setInterval` de 1 s), `dados/cofre.js`, `dados/dominios.js`, `dados/email.js` e `paginas/_apps.js`;
   - define as utilidades, `toast`, `menu`, `janela`, o tema, `AREAS` e o roteador;
   - **injeta o HTML do chat** no fim do `<body>` (`#chat` e `#chat-bolinha`) e liga os ouvintes dele;
   - liga os menus do cabeçalho e os atalhos de teclado;
   - monta o objeto `app`, hidrata os ícones do cabeçalho e aplica o tema **sem gravar** (`definirTema(temaAtual(), { guardar: false })`: só acerta o ícone e o título do botão);
   - **importa as páginas** uma a uma, na ordem de `MODULOS`, com `await import()` (um módulo que falha é registrado no console e pulado; os outros seguem);
   - define o `TOUR_CASCA` (as 20 regiões da casca), importa `onboarding.js`, entrega-o com `definirTourDaCasca` e chama `ligar(app)`;
   - passa a ouvir `hashchange` e a `loja`, e chama `renderizar()` pela primeira vez.

Como as páginas são importadas antes do primeiro desenho, tudo o que um módulo faz ao carregar (por exemplo `dados/skills.js` enriquecer `loja.skills`, ou `registrarEntrega`) já aconteceu quando a primeira tela aparece.

## 5. O roteador por hash

A rota é o que vem depois de `#/`. Tudo depois de um `?` **dentro do hash** é descartado.

```js
const MODULOS = ['inicio', 'agenda', 'diario', 'email', 'entregas', 'aprovacoes', 'memoria', 'apps',
                 'apps-vida', 'apps-novos', 'claude', 'skills', 'rotinas', 'atividade', 'insights', 'config'];
```

### 5.1 `renderizar()`, passo a passo

Roda a cada `hashchange` (e uma vez na carga):

1. Lê o caminho.
2. **Endereços antigos** (`MUDOU`): se casar, troca o endereço com `location.replace` e para (o novo `hashchange` desenha).
   `hoje` → `agenda/hoje` · `hoje/<x>` → `agenda/item/<x>` · `apps/agenda` → `agenda/semana` · `apps/email[/…]` → `email[/…]` · `apps/diario[/…]` → `diario[/…]`.
3. **Lente:** se o primeiro segmento mudou, `loja.lente = null` (o filtro de domínio vale só na área em que foi escolhido).
4. Chama a **função de limpeza** da página anterior (dentro de `try`), fecha o menu aberto e esvazia `#conteudo`.
5. **Casa a rota** (`casar`, abaixo). Guarda o `tour` da página em `tourAtual`.
6. Se a área é uma das cinco do Claude, desenha antes a **faixa interna** (`.sub-nav`, com `data-tour="claude.nav"`).
7. Cria `<div class="pagina <classe>">`, monta o `ctx` e chama `render(pag, ctx)`. O que ela devolve vira a limpeza.
8. Calcula a trilha a partir de `titulo` e **hidrata os ícones** da página (`<i data-i>` → SVG).
9. Sem rota: desenha "Página não encontrada".
10. Religa o chip de contexto do chat (`CH.comTela = true`), grava `document.body.dataset.area` (`inicio` quando vazia), desenha a trilha (que também define `document.title` e o texto do chip) e as abas, rola ao topo.
11. Dispara `lifeos:pagina` com `{ caminho, area }`.

### 5.2 A ordem de casamento

```js
function casar(caminho) {
  const partes = caminho.split('/').filter(Boolean);
  for (const p of paginas) {                    // na ordem de registro
    const mol = p.rota.split('/').filter(Boolean);
    if (mol.length !== partes.length) continue; // o número de segmentos tem que ser igual
    // cada segmento: ':nome' casa com qualquer coisa (e vira params.nome, decodificado); o resto tem que ser idêntico
  }
}
```

Consequências práticas:

- **Ganha a primeira rota registrada que casar.** A ordem é a de `MODULOS` e, dentro de cada módulo, a do array `paginas`.
- Rota fixa que concorre com uma rota com parâmetro tem que vir **antes**. Exemplos no código: `apps-vida` (`apps/financas`, `apps/treino`) vem antes de `apps-novos` (`apps/:id`); na Memória, `memoria/entrada`, `memoria/artefatos/:b` etc. vêm antes de `memoria/:a`, `memoria/:a/:b`…
- **Não existe curinga de profundidade.** Para aceitar caminhos de 1 a 4 níveis, a Memória registra quatro rotas (`memoria/:a` até `memoria/:a/:b/:c/:d`).
- A rota vazia `''` é o Início.
- Os parâmetros passam por `decodeURIComponent` (nomes de nota com espaço e acento funcionam).

### 5.3 Redirecionar de dentro de uma página

Uma rota pode só redirecionar: o `render` chama `location.replace('#/…')` e devolve `null` (é assim que `agenda` abre a última visão do calendário, e que `memoria/jardim` leva a `memoria/triagem`).

### 5.4 Navegar

- Links comuns: `<a href="#/entregas/1040">`.
- Por código: `app.ir('entregas/1040')` (aceita com ou sem `#/`).

## 6. O contrato de uma página

Cada módulo de `assets/paginas/` exporta um array:

```js
export const paginas = [
  { rota: 'skills',       area: 'skills', titulo: null,            render: lista,   tour: tourLista, classe: 'tela-cheia' },
  { rota: 'skills/:nome', area: 'skills', titulo: (p) => ['/' + p.nome], render: detalhe, tour: tourDetalhe, classe: 'tela-cheia' },
];
```

| Campo | Obrigatório | O que é |
|---|---|---|
| `rota` | sim | O caminho depois de `#/`, sem barra inicial. `:nome` vira `ctx.params.nome`. |
| `area` | sim | O id da área. Decide a aba acesa, a trilha e `body[data-area]`. Para acender uma aba, tem que ser um `id` de `AREAS`; as cinco sub-áreas do Claude (`claude`, `skills`, `rotinas`, `atividade`, `insights`) acendem a aba Claude e ganham a faixa interna. |
| `titulo` | não | O que entra na trilha depois da área: `null` (nada), um texto, ou uma função `(params) => [itens…]`. Também compõe `document.title` e o contexto do chat. |
| `render(el, ctx)` | sim | Escreve em `el`. Devolve a **função de limpeza** (ou nada). |
| `tour` | não | `{ nome, resumo, regioes: [...] }` (seção 11). Sem ele, a tecla `?` mostra "ainda não tem tour". |
| `classe` | não | Classes extras do `<div class="pagina">`: `tela-cheia` (largura toda), `larga` (1440 px), ou as de altura cheia de cada área (`mem-larga`, `agd-larga`, `dia-larga`, `gm-larga`). |

### 6.1 `render(el, ctx)`

- `el` é um `<div class="pagina …">` recém-criado e vazio, já dentro de `#conteudo`.
- `ctx` é o objeto `app` inteiro mais dois campos: `params` (os parâmetros da rota) e `trilha(itens)` (redesenha a trilha depois, quando o título só é conhecido mais tarde).
- Depois do `render`, a casca troca todo `<i data-i="nome">` de `el` pelo SVG. No que a página desenhar **depois** (ao reagir a um clique ou à `loja`), use `ctx.svg('nome')` direto, ou chame `ctx.hidratar(el)`.

### 6.2 A função de limpeza

A casca a chama logo antes de desenhar a próxima rota (inclusive quando só o parâmetro muda: a página é sempre desmontada e remontada). Ela deve desfazer tudo o que vive fora de `el`:

- ouvintes da `loja` (`const parar = loja.em('muda', desenhar)` → devolva `parar`);
- ouvintes em `document`/`window`, `ResizeObserver`, `setInterval`;
- cenas 3D (`cena.destruir()`).

Padrão mais comum:

```js
function render(el, app) {
  const { loja, svg, esc } = app;
  const desenhar = () => { el.innerHTML = `…`; };
  desenhar();
  el.addEventListener('click', (e) => { /* delegação com e.target.closest('[data-…]') */ });
  return loja.em('muda', desenhar);          // a limpeza é o "parar de ouvir"
}
```

### 6.3 Regras de produto que o código das páginas segue

- Tudo o que o Claude "faz" vira uma execução: `loja.criar('/skill ou texto', { modelo })`. Depois de pedir, leve a pessoa ao **resultado** (`app.ir('entregas/' + r.id)`), nunca à execução.
- Agir fora do LifeOS passa por uma etapa com `aprova` no fluxo; **Aprovações** é só para o que uma rotina parou.
- Uma sugestão acionada na tela não vai para Aprovações: use `app.discutir(…)` e resolva no chat.
- Marque cada região com `data-tour="<area>.<regiao>"` e descreva-a no `tour`. Toda funcionalidade visível precisa estar dentro de alguma região (é o que `tests/tours.py` confere).
- Textos e avisos falam do **resultado** ("seu plano está pronto"), nunca de "a skill rodou".

### 6.4 Regras de visual e de dados

- Use os componentes do `ds.css` (seção 12) e as variáveis de cor. **Nenhuma cor fixa:** os dois temas saem das variáveis.
- Layout fluido (`.colunas`, `.pilha`, `.cartoes`), sem largura em px para o conteúdo. Confira em 400 px.
- Estilos próprios da página vão no CSS do grupo (`assets/paginas/<grupo>.css`, ligado por `<link>` no `index.html`), com o prefixo da área nas classes.
- Dados de exemplo que só a página usa ficam em `assets/dados/<grupo>.js`. O que é de todos (execuções, tarefas, skills, rotinas, uso) fica na `loja`.
- Redesenhe quando a loja mudar (`loja.em('muda', desenhar)`) e devolva o cancelamento na limpeza.
- Cena 3D nova: arquivo próprio `assets/tres-<nome>.js` (seção 14).
- Todo acesso a `localStorage` vai dentro de `try/catch`, com chave começando por `lifeos-` (seção 15).
- Não importe `app.js` de dentro de uma página: tudo o que a casca oferece chega pelo `ctx`. Os módulos de dados e os de apoio (`_*.js`) podem ser importados à vontade.

### 6.5 O que a casca garante à página

- `render` é chamado uma vez por navegação, com `el` vazio e já no documento.
- A limpeza anterior roda **antes** do novo `render`; um erro nela é registrado no console e não impede a troca de tela.
- Um erro dentro do `render` não é capturado: a tela fica pela metade e o erro aparece no console (os testes de varredura acusam).
- Depois do `render`: ícones hidratados, trilha, título do documento, contexto do chat, abas, `body[data-area]`, rolagem no topo e o evento `lifeos:pagina`.
- O menu aberto é fechado na troca; janelas abertas, não.

## 7. O objeto `app`

Montado no fim de `app.js` e passado a toda página (dentro do `ctx`) e ao onboarding.

```js
const app = { loja, svg, hidratar, esc, ha, dur, usd, LIMITE, pctTxt, st, ESTADOS, ir, toast, menu, janela,
  abrirPaleta, discutir, abrirCaptura, temaAtual, definirTema, AREAS, TOURS,
  rota: () => rotaAtual, tourAtual: () => tourAtual, tres: () => import('./tres.js') };
```

### 7.1 Dados e navegação

| Membro | Assinatura | O que faz |
|---|---|---|
| `loja` | objeto | O estado e a simulação (seção 8). |
| `ir` | `ir(caminho)` | Navega: define `location.hash`. Aceita `'entregas/1'`, `'/entregas/1'` ou `'#/entregas/1'`. |
| `rota` | `rota() → string` | O caminho atual, sem `#/`. |
| `AREAS` | array | As áreas: `{ id, nome, ic, n?, marca?, oculta? }`. `n()` devolve o contador da aba; `marca` pinta o contador de laranja; `oculta` tira da linha de abas (Configurações). |
| `TOURS` | objeto | `rota → tour` de todas as páginas registradas. |
| `tourAtual` | `tourAtual() → tour \| null` | O tour da rota aberta. |
| `params` | objeto | **Só no `ctx`**: os parâmetros da rota. |
| `trilha` | `trilha(itens)` | **Só no `ctx`**: redesenha a trilha (e o título e o contexto do chat) com outros itens. |

### 7.2 HTML e formatação

| Membro | Assinatura | O que faz |
|---|---|---|
| `svg` | `svg(nome, classes = '') → string` | O SVG de um ícone (seção 13). |
| `hidratar` | `hidratar(raiz = document)` | Troca os `<i data-i="nome">` de `raiz` por SVG (as classes do `<i>` passam para o SVG). |
| `esc` | `esc(texto) → string` | Escapa `&` e `<` para pôr texto em HTML. **Não escapa aspas:** não use em valor de atributo que possa ter `"` (as páginas que precisam têm um escape próprio). |
| `ha` | `ha(timestamp) → string` | Tempo relativo: "agora", "há 5 min", "há 3 h", "há 2 d". |
| `dur` | `dur(execucao) → string` | Duração de uma execução (`inicio` até `fim` ou agora): "42 s", "3 min 5 s". |
| `LIMITE` | `15` | O limite semanal do plano, na unidade interna em que as execuções guardam o consumo. |
| `pctTxt` | `pctTxt(pct) → string` | Formata um percentual: `0%`, `<0,1%`, `4,5%` (vírgula; uma casa abaixo de 10), `45%`. |
| `usd` | `usd(valor) → string` | **Nome antigo.** Não é dólar: converte o consumo de uma execução em fração do limite semanal (`pctTxt(valor / LIMITE * 100)`). O uso do Claude vem do plano, não de cobrança por uso. |
| `ESTADOS` | objeto | `estado → [ícone, classes, nome]` para `feito`, `rodando`, `fila`, `erro`, `aguardando`, `cancelado`. |
| `st` | `st(estado) → string` | O ícone de estado de uma execução, com `title` (estado desconhecido cai em "Na fila"). |

### 7.3 Componentes de interface

| Membro | Assinatura | O que faz |
|---|---|---|
| `toast` | `toast(html, ms = 3200)` | Aviso rápido no canto de baixo, à direita. Aceita HTML (links). Some sozinho. |
| `menu` | `menu(ancora, html, { direita = true }) → elemento \| null` | Menu suspenso preso ao elemento `ancora`. Só um por vez. Devolve o elemento do menu (para ligar ouvintes) ou `null` se o clique **fechou** o menu que esse mesmo botão tinha aberto. Para esse abre-e-fecha funcionar, **a âncora precisa de `id`**. Fecha ao clicar num `a`/`button` de dentro, ao clicar fora, com `Esc` e ao trocar de rota. Conteúdo: `<h4>` (título), `<a>`/`<button>` (itens), `<hr>`, `<kbd>`. |
| `janela` | `janela(html, { classe = '' }) → { el, fechar }` | Diálogo modal sobre um véu. `el` é o `<div class="janela">`. Fecha com clique no véu, com qualquer elemento `[data-fechar]`, com `Esc` (fecha a janela **de cima**, mesmo com o foco fora dela; o ouvinte fica na janela do navegador, em captura, e é removido ao fechar) ou chamando `fechar()`. Enquanto houver uma janela aberta, os atalhos globais ficam quietos. Estrutura sugerida: `.janela-cab`, `.janela-corpo`, `.janela-pe`. Classe `g` = 760 px. A janela **não** fecha sozinha ao trocar de rota e **não** recebe foco sozinha: dê foco a um campo. |
| `abrirCaptura` | `abrirCaptura()` | Abre a janela de captura rápida (uma por vez). |
| `temaAtual` | `temaAtual() → 'claro' \| 'escuro'` | O tema em uso. |
| `definirTema` | `definirTema(t, { guardar = true })` | Aplica o tema, atualiza o botão do cabeçalho e grava em `lifeos-tema`. Com `guardar: false` não grava (é como a casca aplica o tema na carga, para o app continuar seguindo o sistema enquanto não houver escolha). |

### 7.4 Claude

| Membro | Assinatura | O que faz |
|---|---|---|
| `abrirPaleta` | `abrirPaleta(inicial = '')` | **Nome antigo** (a paleta de comando não existe mais). Hoje: traz o chat de volta se estiver minimizado, escreve `inicial` na barra (substituindo o que havia) e põe o cursor no fim. É o jeito de uma página dizer "peça isto ao Claude" sem enviar por ela. |
| `discutir` | `discutir({ pergunta, html, acoes = [] })` | Abre uma conversa no chat a partir de uma sugestão da tela. `pergunta`: o texto do balão do usuário. `html`: a resposta do Claude. `acoes`: `[{ rotulo, ic?, pri?, fn }]`; cada uma vira um botão embaixo da resposta. Ao clicar, os botões daquela mensagem somem, entra um balão com o `rotulo`, `fn()` roda e o texto (HTML) que ela devolver vira a resposta do Claude (sem retorno, não há resposta). |
| `tres` | `tres() → Promise<módulo>` | Importa `assets/tres.js` sob demanda (`esfera`, `skyline`, `pipeline`, `galaxia`). |

Exemplo de `discutir`:

```js
app.discutir({
  pergunta: 'Resolver o conflito de quinta, 15:00',
  html: '<b>A</b> bate com <b>B</b>.<br>Minha sugestão: passar B para as 16:00.',
  acoes: [
    { rotulo: 'Aplicar', ic: 'check', pri: true, fn: () => { resolver(); return 'Pronto: B agora vai das 16:00 às 16:30.'; } },
    { rotulo: 'Pensar em outra saída', fn: () => 'Me conta o que não funciona nessa sugestão.' },
  ],
});
```

## 8. A `loja`

`assets/loja.js` exporta um objeto único. No produto real ele seria o servidor local (a ponte que lê os arquivos e dispara `claude -p`).

### 8.1 Estado

| Campo | Forma | Observação |
|---|---|---|
| `execucoes` | array de execuções | Da mais nova para a mais antiga. As escritas à mão têm id de `1037` para cima; as geradas pelo volume, de `100` a `549`. |
| `notificacoes` | `[{ txt (HTML), quando, lida, rota }]` | A mais nova primeiro. |
| `tarefas` | `[{ id, txt, quando, feita, skill?, … }]` | A Agenda acrescenta outros campos. |
| `habitos` | 52 semanas × 7 dias, valores de 0 a 1 | Determinístico. |
| `skills` | `[{ nome, desc, modelo, esforco, usos, … }]` | `dados/skills.js` acrescenta o resto (`slug`, `regras`, `perms`, `aprendizados`…) e o volume. |
| `rotinas` | `[{ nome, quando, proxima, tipo, … }]` | Idem. |
| `uso` | `{ semana, gastoSemana, limiteSemana, mix, cache }` | O uso da semana. Com a ponte, a fatia `uso`, em % do plano: `semanaPct`, `sessaoPct`, `avisoPct` (o aviso de Configurações → Uso do plano), `maisUsou`, `usdPorPct`, e o custo `gastoSemana` como secundário (22.3). |
| `plano` | `{ nome, sessao, semana, opus }` | Os limites do plano; no protótipo, `plano.semana.pct` é calculado de `uso`. Com a ponte, a leitura do `/usage`: mais `sonnet`, `modelos`, `origem`, `quando` e `motivo`. |
| `FLUXOS` | `nome → { modelo, esforco, custo, etapas }` | As etapas de cada skill ou rotina (8.4). |
| `lente` | id de domínio ou `null` | O filtro de domínio da área atual. Não é persistido. |

Uma **execução**:

```js
{ id: '1051', titulo, fluxo, gatilho: 'você' | 'rotina' | 'tarefa', modelo, esforco,
  estado: 'fila' | 'rodando' | 'aguardando' | 'feito' | 'erro' | 'cancelado',
  inicio, fim, custo, custoAlvo, tokens, arquivos: [],
  etapas: [{ id, nome, dur, deps, log, aprova?, falha?, estado, t, linhas }],
  entrega: { tipo, titulo, resumo, md, onde, quando, lida } | undefined,
  decisao: { tipo: 'aprovado' | 'recusado', quando, editado? } | undefined }
```

### 8.2 Métodos

| Método | O que faz |
|---|---|
| `em(tipo, fn) → parar` | Ouve um evento da loja. Devolve a função que cancela a escuta. |
| `avisar(tipo = 'muda', detalhe)` | Dispara um evento. Chame `loja.avisar()` depois de mudar algo direto num array da loja. |
| `exec(id)` | A execução com esse id (aceita número ou texto). |
| `criar(titulo, { modelo, gatilho = 'você' }) → execução` | Cria uma execução na fila. O fluxo é `FLUXOS[primeira palavra]`, senão `FLUXOS[titulo inteiro]`, senão o genérico (o `fluxo` fica `'pedido avulso'`). O título é cortado em 60 caracteres. |
| `aprovar(id)` | Só para execução `aguardando`: a etapa parada vira `feito`, grava `decisao` e a execução volta a rodar. |
| `recusar(id)` | Só para `aguardando`: a etapa vira `erro`, a execução vira `cancelado`. |
| `cancelar(id)` | Para `rodando`, `fila` ou `aguardando`: vira `cancelado`. |
| `reexecutar(id) → execução` | Cria outra execução igual (mesmo título, fluxo, modelo e **mesmo gatilho**), sem as falhas programadas ("reconectado: desta vez passa"). Como o gatilho é mantido, o que era de rotina para de novo em Aprovações. |
| `entregas()` | As execuções que têm entrega, da mais nova para a mais antiga. |
| `novas()` | As com entrega não lida (o contador da aba Entregas). |
| `lerEntrega(id)` / `lerTodas()` | Marcam como lidas. |
| `aguardando()` | As execuções paradas esperando o ok (o contador de Aprovações). |
| `rodando()` | As `rodando` ou na `fila` (o contador da aba Claude). |
| `marcarTarefa(id)` | Alterna `feita`. |
| `verPor(id)` | Define a lente (ou `null`) e dispara `muda` e `lente`. |
| `naLente(dominio)` | Verdadeiro se não há lente ou se o domínio é o da lente. |
| `dominioDe(execucao)` | O domínio de uma execução: o dela, ou o do fluxo (`DOMINIO_DO_FLUXO`). |
| `registrarEntrega(fluxo, fn)` | Registra quem escreve a entrega de um fluxo (8.5). |

### 8.2.1 Com a ponte

- `loja.carregar()` hidrata pelo `GET /api/estado` e liga o SSE. Os recursos centrais (`execucoes`, `entregas`,
  `aprovacoes`, `notificacoes`, `skills`, `rotinas`, `uso`) são registrados pela própria `loja`; uma área que registra
  um recurso com o mesmo nome (`loja.recurso`) substitui o central. As mudanças centrais chegam em lote: um `muda` por
  recurso a cada 120 ms.
- `criar(titulo, { modelo, gatilho, origem, tela, contexto, anexos, sessao, esforco })` devolve na hora uma execução
  provisória (id `novo-<n>`, com as etapas do fluxo na fila) e faz `POST /api/execucoes`; `r.pronto` resolve com ela já
  com o id da ponte (o endereço aberto com o id provisório é corrigido). Antes da primeira hidratação, `criar` é local
  (é um módulo semeando exemplos ao carregar) e o que ele cria some na hidratação.
- `aprovar(id, { entradaEditada, nota })`, `recusar(id, { nota })`, `cancelar`, `reexecutar(id, { decisao, … })`,
  `lerEntrega`, `lerTodas` e `lerNotificacoes` são otimistas: se a ponte recusar, voltam só os campos que a escrita
  tocou e que ninguém mudou depois (o SSE que chegou no meio fica), disparam `erro` (`{ mensagem }`, a casca mostra o
  toast) e leem de novo da ponte o que mudou (a execução, as aprovações, as entregas ou as notificações).
- Novos: `loja.aprovacoes` (a forma da ponte), `loja.estadoDaPonte` (o último `GET /api/estado`), `loja.motor`,
  `loja.hoje(deslocamento)` (a data de hoje no fuso da ponte; sem ela, a dos dados de exemplo), `loja.hidratada()`,
  `loja.atualizar(id)`. `aguardando()` inclui a execução `interrompida` com aprovação pendente.
- No `app`: `app.aberto(caminhos)` (a página diz o que está aberto; vai no `contexto` do próximo pedido do chat),
  `app.hoje()` e `app.ponte`.

### 8.3 Eventos da loja

São eventos de um `EventTarget` interno, ouvidos com `loja.em`. Não confundir com os eventos de documento (seção 9).

| Evento | Quando | `e.detail` |
|---|---|---|
| `muda` | Qualquer mudança de estado: a simulação andou, algo foi criado, aprovado, marcado, capturado; a lente mudou. | — |
| `entrega` | Uma entrega acabou de ser publicada. | a execução |
| `notif` | Entrou uma notificação. | — |
| `lente` | A lente mudou (`verPor`). | — |
| `erro` | Uma escrita otimista foi recusada pela ponte (e já desfeita). | `{ mensagem, erro }` |

Quem ouve na casca: `muda` e `notif` redesenham as abas e o número do sino; `entrega` mostra o toast do resultado e, se o pedido veio do chat, o "Pronto" na conversa.

### 8.4 O ciclo de uma execução e a simulação por segundo

Um `setInterval` de **1 segundo** percorre todas as execuções (da mais antiga para a mais nova) e chama `passo(execucao)`:

```
fila ──(menos de 2 rodando)──▶ rodando ──┬─(etapa com `aprova`, de rotina ou de fluxo `revisar`)──▶ aguardando ──aprovar──▶ rodando
                                         │                                                    └─recusar──▶ cancelado
                                         ├─(etapa com `falha` termina)──▶ erro
                                         └─(todas as etapas feitas)──▶ feito
```

A cada batida, para uma execução `rodando`:

1. **Etapas:** uma etapa na `fila` cujas dependências (`deps`) estão todas `feito` começa a rodar. Etapas sem dependência entre si rodam **em paralelo**.
2. Uma etapa rodando soma 1 em `t`; as linhas do `log` vão aparecendo em `linhas`, na proporção de `t / dur`.
3. Quando `t >= dur`, a etapa vira `feito`. Se o id dela é `escreve`, as linhas do log que começam com `+ ` viram `execucao.arquivos`.
4. **Etapa com `aprova`** (texto do que vai ser feito fora do LifeOS), quando chega a vez dela:
   - **pedido seu** (`gatilho === 'você'`): **passa direto**. A etapa vira `feito` com a linha "o seu pedido já é o ok: seguiu sem passar por Aprovações" e a execução continua;
   - **rotina ou tarefa delegada** (qualquer outro gatilho), ou **fluxo de revisão obrigatória** (`revisar: true` no fluxo ou na execução, mesmo com gatilho `você`): a etapa vira `aguardando`, a execução também, a entrega é publicada e entra a notificação "Falta o seu ok: …" → `aprovacoes/<id>`.
5. **Falha:** uma etapa com `falha: true`, ao terminar, vira `erro`; a execução também; a entrega publicada é um "problema".
6. **Custo e tokens** sobem na proporção do tempo andado (`custoAlvo × andado / total`).
7. **Fim:** com todas as etapas `feito`, a execução vira `feito`, a entrega é publicada (se ainda não foi) e entra a notificação do resultado → `entregas/<id>`.

Limite de concorrência: **no máximo 2 execuções `rodando`**; as outras esperam na `fila`. Se algo mudou na batida, a loja dispara `muda`.

Rede de segurança: toda batida, uma execução que está `aguardando`, `feito` ou `erro` e ainda não tem entrega ganha uma (isso cobre páginas que põem uma execução direto nesses estados).

### 8.5 `FLUXOS` e as entregas

```js
FLUXOS['/planejar-semana'] = { modelo: 'Opus', esforco: 'alto', custo: 0.31, etapas: [
  { id: 'ctx',   nome: 'Ler contexto', dur: 3, deps: [],      log: ['$ claude -p "/planejar-semana" …', '…'] },
  { id: 'plano', nome: 'Montar o plano', dur: 6, deps: ['ctx'], log: ['…'] },
  { id: 'aprova', nome: 'Aguardar você', dur: 0, deps: ['plano'], aprova: 'Criar 3 eventos na agenda', log: ['…'] },
  { id: 'eventos', nome: 'Criar eventos', dur: 3, deps: ['aprova'], log: ['…'] },
] };
```

- `dur`: segundos simulados. `deps`: ids das etapas que precisam terminar antes (é isso que desenha o grafo do pipeline). `log`: as linhas dos registros.
- `aprova`: a etapa para e espera o ok, quando a execução vem de uma rotina (num pedido seu, passa direto). `falha: true`: a etapa dá erro.
- `revisar: true`, **no fluxo** (ao lado de `modelo` e `etapas`): a etapa com `aprova` para sempre, até num pedido seu. Hoje só `/publicar-artefato` usa (sair do LifeOS passa pela revisão de privacidade). A tela de Aprovações usa a mesma regra para decidir o que mostrar.
- `FLUXOS.generico` é o fluxo de um pedido avulso (4 etapas, 12 s).
- `dados/skills.js` acrescenta fluxos e apelidos ao carregar (por exemplo `/resumo-do-dia` aponta para `Resumo do dia`).

**Quem escreve a entrega** (o resultado em texto) de uma execução, em ordem:

1. A função registrada com `loja.registrarEntrega(fluxo, (execucao) => entrega)`, se a execução não deu erro. É como um módulo dá resultado próprio a uma skill sua. Já registram: `/perguntar-memoria`, `/triagem`, `/triar-entrada` (`dados/cofre.js`), `/artefato`, `/ajustar-artefato`, `/publicar-artefato` (`dados/artefatos.js`) e `/criar-app` (`paginas/_widgets.js`, que também cria o app e o widget).
2. Senão, `entregaDe(execucao)` de `dados/entregas.js`: o texto de exemplo do fluxo, o de "problema" (erro), o de "criado" ou o de pedido avulso.

Forma de uma entrega: `{ tipo, titulo, resumo, md, onde: [[rótulo, rota], …] }`. Os tipos estão em `TIPOS_ENTREGA` (`plano`, `resumo`, `achado`, `relatorio`, `rascunho`, `resposta`, `criado`, `problema`). A loja acrescenta `quando` e `lida` e dispara `entrega`.

## 9. Eventos de documento (`lifeos:*`)

`CustomEvent`s disparados em `document`. Servem para a casca, o onboarding e as páginas se falarem sem se importarem.

| Evento | `detail` | Quem dispara | Quem ouve | Para quê |
|---|---|---|---|---|
| `lifeos:pagina` | `{ caminho, area }` | a casca, no fim de cada `renderizar()` | o tour completo | Saber que a tela nova já montou. |
| `lifeos:ajuda` | — | tecla `?`, "Só o tour desta página" das boas-vindas, "Fazer" do passo do tour (Início) | onboarding | Abrir o tour da página. |
| `lifeos:boasvindas` | — | perfil → "Boas-vindas e tour" | onboarding | Abrir as boas-vindas. |
| `lifeos:tour-completo` | `'mapa'` ou nada | perfil → "Tour completo" (`'mapa'`) | onboarding | Com `'mapa'`, abre o mapa; sem, começa ou continua o tour completo. |
| `lifeos:feito` | a chave do passo (`'pedir'`, `'aprovar'`, `'tema'`, `'pipeline'`, `'widget'`, `'foco'`, `'tarefa'`…) | a casca (pedido pelo chat; troca de tema pelo botão do cabeçalho ou pelo menu do perfil) e as páginas | onboarding (`marcar`) | Marcar um dos Primeiros passos em `lifeos-passos`. |
| `lifeos:passos` | — | onboarding, quando um passo novo é marcado (e a Atividade, que grava direto) | o widget Primeiros passos, no Início | Redesenhar a lista de passos. |
| `lifeos:widgets` | — | o ícone de grade do topo (`#btn-widgets`, só no Início) | a página do Início | Abrir a janela "Widgets do Início". |
| `lifeos:apps-fixados` | — | `fixar()` em `paginas/_apps.js` | a casca | Redesenhar as abas. |

Para marcar um passo a partir de uma página: `document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'pedir' }))`.

## 10. O chat por dentro

Tudo em `app.js`, na seção "o chat com o Claude". O comportamento visto por quem usa está em [01-navegacao-e-chat.md](01-navegacao-e-chat.md#6-o-chat-flutuante-do-claude).

**Estado** (objeto `CH`, só em memória):

| Campo | O que guarda |
|---|---|
| `comTela` | o chip de contexto está ligado (volta a `true` a cada rota) |
| `conversa` | as mensagens: `{ quem: 'v', txt, ctx, anexos }` (você) e `{ quem: 'c', html }` (Claude) |
| `aberto` | o painel da conversa está aberto |
| `itens`, `foco` | as skills listadas pelo `/` e a que está em destaque |
| `runs` | `Map` das execuções criadas pelo chat que ainda não avisaram "Pronto" |
| `anexos` | os anexos ainda não enviados: `{ tipo, nome, info, url }` |
| `min` | minimizado (o único campo persistido, em `lifeos-chat-min`) |

Fora de `CH`: `modeloPedido` (índice em `MODELOS`), `gravacao` (a gravação em curso) e `ACOES_CHAT` (os botões vivos de `discutir`).

**Funções principais:**

| Função | Papel |
|---|---|
| `contexto()` | O texto do chip, tirado de `document.title` (sem "LifeOS", na ordem área › item). |
| `trechoDaTela()` | Os primeiros 220 caracteres do texto principal da tela. Procura, nesta ordem: `.gm-resumo span`, `.en-doc`, `.art-nota`, `#mem-md`, `.dia-texto`, `.dia-lido`, `.agd-det-corpo`. **Uma página nova com texto principal precisa entrar nessa lista** para ser citada. |
| `sugestoes()` | A lista de skills quando a mensagem começa com `/`. |
| `conversar(q)` | Envia: para a gravação, recolhe os anexos, empilha as duas mensagens e agenda a resposta (0,7 s; 1,1 s com anexos). |
| `responder(q, ctx)` | Decide entre pedido e pergunta pelo regex `VERBO` e monta o HTML da resposta. No pedido, chama `loja.criar` e registra a execução em `CH.runs`. |
| `VERBO` | O regex que reconhece um pedido: um dos verbos da lista como **palavra inteira** no começo da mensagem (seguido de espaço, pontuação ou fim), ou uma mensagem que começa com `/`. Para o chat entender um verbo novo, acrescente-o aqui. |
| `discutir(…)` | A entrada pública para sugestões das telas. |
| `anexar`, `anexarArquivos`, `gravar` | Os anexos e o áudio simulado. |
| `minimizar(sim)` | Alterna a barra e a bolinha e grava a preferência. |

**Dados nos botões da conversa:** `data-chat-faz` ("Pesquisar e responder direito"), `data-chat-tarefa` ("Virar tarefa") e `data-chat-acao` (botões de `discutir`). Um único ouvinte de clique em `#chat-msgs` trata os três.

**Camadas (`z-index`):** cabeçalho 30 · menu 40 (o do **+** do chat, 90) · véu das janelas 60 · chat e bolinha 65 · tour 70 · toasts 80.

## 11. O onboarding por dentro

`assets/onboarding.js` exporta:

| Exporta | O que é |
|---|---|
| `TIPOS` | `{ A, B, C }`, cada um com `[nome, explicação]`. |
| `ligar(app)` | Liga o módulo: ouve `lifeos:ajuda`, `lifeos:tour-completo`, `lifeos:boasvindas` e `lifeos:feito`, as teclas do tour, e decide entre abrir o tour (`?tour`) ou as boas-vindas. |
| `marcar(chave)` | Marca um passo em `lifeos-passos` e dispara `lifeos:passos`. |
| `definirTourDaCasca(tour)` | Recebe da casca o tour do que aparece em todas as telas. |
| `tourDaCasca()` | Devolve esse tour. |
| `tourDaPagina()` | O tour da rota aberta (ou `null`). |
| `roteiro()` | Os capítulos do tour completo, já com a rota resolvida: `[{ id, grupo, nome, rota }]`. |
| `progressoDoTour()` | `{ feitos, total, k, fim }`. |

As quatro últimas existem para os testes de cobertura (`tests/tours.py`) e para quem quiser mostrar o progresso em outra tela.

### 11.1 A forma de um tour

```js
tour: { nome: 'Skills', resumo: 'Para que serve a página e quando abrir.', regioes: [
  { sel: '[data-tour="skills.lista"]', titulo: 'As skills', tipo: ['A', 'B'],
    voce: 'o que a pessoa faz ali', claude: 'o que o Claude faz ali (ou "Nada: é só o front.")',
    como: 'mecanismo (opcional)', experimente: 'uma ação concreta (opcional)' },
] }
```

- `sel`: um seletor CSS. A região entra no tour se o elemento existe, tem mais de 4 × 4 px, não está dentro de algo `hidden` e não tem `visibility: hidden`, **no momento em que o tour abre**. Se o elemento sumir depois, com o tour andando, a região é pulada.
- `tipo`: uma lista com `'A'`, `'B'` e/ou `'C'`.
- Nos textos valem `` `código` `` e `**negrito**`; o resto é escapado.

### 11.2 O motor

- `abrirTour(tour?)`: usa o tour dado ou o da rota (`app.tourAtual()`), filtra as regiões visíveis, cria o véu `.tour` com a luz (`.tour-luz`) e o cartão (`.tour-card`), marca o passo `tour` e desenha a apresentação (`passo = -1`).
- `desenhar()`: a apresentação ou a região `passo`; `posicionar()` mede a região e escolhe o lugar do cartão (embaixo, em cima, direita, esquerda; senão, o canto que menos cobre). É refeito em `resize` e `scroll`.
- Teclas, ouvidas na fase de captura só com o tour aberto: `→`/`Enter`, `←`, `Esc` (com `stopImmediatePropagation`). As outras teclas não fazem nada: com o tour aberto, os atalhos globais da casca ficam quietos.

### 11.3 O tour completo

- `ROTEIRO`: a lista de capítulos `{ id, grupo, nome, rota(), tour?() }`. `rota` é uma função porque alguns endereços dependem dos dados (a primeira tarefa aberta, a primeira entrega…).
- O primeiro capítulo (`casca`) tem `tour: () => TOUR_CASCA`: é o único que não usa o tour de uma página. O `TOUR_CASCA` é definido no fim de `app.js` (20 regiões: 7 do cabeçalho, 3 do menu principal, 10 do chat) e entregue por `definirTourDaCasca`. Como várias dependem do estado (app fixado, "Mais" visível, chat em foco, conversa aberta, chat minimizado), aparecem de 9 a 16 por vez. Os outros capítulos abrem a rota e usam o tour dela.
- **Ao mexer no cabeçalho, nas abas ou no chat**, atualize a região correspondente do `TOUR_CASCA`; um controle novo precisa de região própria ou de estar dentro de uma existente.
- `iniciarGuia(k)`: grava o progresso, navega para a rota do capítulo e, quando chega `lifeos:pagina`, espera 650 ms e abre o tour (60 ms se já estava na rota).
- `capituloFeito(±1)`: marca o capítulo como visto e segue para o próximo (ou volta). No último: grava `fim`, marca o passo `tour-completo` e abre a janela final.
- `mapaDoTour()`: a janela com todos os capítulos.
- Progresso em `lifeos-tour-completo`: `{ k, vistos: [ids], fim }`.

**Ao criar uma página nova**, para ela entrar no tour completo é preciso acrescentar um capítulo ao `ROTEIRO`; ele não é montado a partir das rotas.

## 12. O design system (`ds.css`)

Regra: **nenhuma cor fixa** nas páginas. Tudo sai das variáveis, e os dois temas saem delas.

### 12.1 Temas

O tema é o atributo `data-tema` em `<html>`: `escuro` (padrão do arquivo) ou `claro`. Cada tema define o mesmo conjunto de variáveis e `color-scheme`. As cenas 3D releem as variáveis quando o atributo muda.

### 12.2 Tokens

Os tokens moram no kit `@lifeos/ui`, em `ui/src/tokens.css` (espelho tipado em `ui/src/tokens.ts`), e o `ds.css` os importa (`@import url("../../ui/src/tokens.css")`, servido pela ponte em `/ui/src/tokens.css`): mudou uma cor, muda lá. Além dos da tabela, o kit tem a escala de texto (`--t-p` 12, `--t` 14, `--t-sub` 16, `--t-tit` 20, `--t-pag` 24) e a de espaços (`--e-1` 4 a `--e-7` 48). A página **Guia de estilo** (`#/guia`, em Configurações › Aparência) mostra tudo nos dois temas.

| Grupo | Variáveis | Uso |
|---|---|---|
| Fundos | `--bg` (página), `--bg-sutil` (cabeçalhos de caixa, botões), `--bg-inset` (cabeçalho global, registros), `--bg-sobre` (menus, janelas, toasts, chat), `--bg-hover` | superfícies |
| Bordas | `--borda`, `--borda-sutil` | contornos e divisórias |
| Texto | `--fg`, `--fg-suave`, `--fg-fraco` | principal, secundário, apagado |
| Marca (brasa) | `--marca`, `--marca-fg` (texto sobre a marca), `--marca-sutil`, `--marca-borda` | ação principal, aba acesa, contadores que pedem você |
| Link | `--link` | links e foco |
| Semânticas | `--sucesso`, `--atencao`, `--perigo`, `--feito` (roxo: esperando você / concluído com decisão), `--neutro`, cada uma com a sua `-sutil` | estados |
| Sombras | `--sombra`, `--sombra-g` | menus e toasts; janelas e chat |
| Mapa de calor | `--heat0` a `--heat4` | o gráfico de hábitos |
| Tipografia | `--f` (fonte do sistema), `--m` (monoespaçada) | texto base 14 px / 1.5 |
| Raios | `--r` (6 px), `--r-g` (12 px) | cantos |

### 12.3 Classes utilitárias

`.ic` (ícone 16 px) · `.suave`, `.fraco` (cor do texto) · `.p` (12 px) · `.neg` (peso 600) · `.mono` · `.direita` (`margin-left: auto`) · `.linha-flex` (linha com vão de 8 px) · `.quebra` (permite quebrar) · `[hidden]` sempre esconde (`display: none !important`).

### 12.4 Layout de página

| Classe | O que é |
|---|---|
| `.pagina` | O contêiner da rota: até 1280 px, centrado, com respiro; anima ao entrar. `.larga` = 1440 px; `.tela-cheia` = largura toda. |
| `.colunas` | Conteúdo + lateral de 296 px. `.colunas.esq` = lateral de 256 px à esquerda. Vira uma coluna até 1012 px. |
| `.pilha` | Uma coluna com vão de 16 px (`.g` = 24 px). |
| `.cartoes` | Grade de cartões que se ajusta (mínimo 280 px). |
| `.titulo-pag` | Título da página com `.acoes` à direita. `h1 .n` = o número em cinza. |
| `.sub`, `.sec-tit` | Subtítulo; título de seção com link à direita. |
| `.lateral` | Coluna lateral com seções separadas por linha. |
| `.sub-nav` | A faixa interna da aba Claude. |

### 12.5 Componentes

**Botões**

| Classe | Uso |
|---|---|
| `.btn` | Botão padrão (32 px de altura). |
| `.btn.pri` | Ação principal (fundo da marca). |
| `.btn.ok` | Confirmação positiva (verde). |
| `.btn.perigo` | Ação destrutiva (texto vermelho; fundo vermelho ao passar). |
| `.btn.nu` | Sem fundo nem borda. |
| `.btn.p` / `.btn.g` | Pequeno (28 px) / grande (40 px). |
| `.btn[disabled]` | Apagado e sem clique. |
| `.btn-ic` | Botão quadrado só com ícone (32 px); `.nu` sem borda. Aceita `.ponto` (o número sobre o sino). |
| `.seg` | Controle segmentado: `<div class="seg"><button class="on">…`. |

**Abas:** `.abas` (a linha do menu principal: itens com ícone, `.on` com traço da marca, `.aba-mais` para o "Mais") e `.abas.internas` (abas dentro de uma página, com linha embaixo). `.contador` é a pílula do número; `.contador.marca` é a laranja. `.pot` é a contagem pequena "em potência" ao lado de um filtro.

**Caixas, listas e cartões**

| Classe | Uso |
|---|---|
| `.caixa` | Contêiner com borda. Partes: `.caixa-cab` (cabeçalho cinza), `.caixa-corpo` (com respiro). |
| `.item` | Linha de lista dentro de uma caixa: `.lead` (ícone), `.corpo` > `.tit` + `.meta`, `.fim` (o que fica à direita). Variações: `.compacto`, `.on` (selecionado, com faixa da marca). |
| `.cartao` | Cartão de grade: `.tit`, `p`, `.meta`. |
| `.vazio` | Estado vazio: ícone grande, `h3`, `p` e um botão. |
| `.bolinha` | Ponto colorido do modelo: `.haiku`, `.sonnet`, `.opus`, `.fable`. |

**Rótulos e estados**

| Classe | Uso |
|---|---|
| `.rotulo` | Pílula com borda. Cores: `.marca`, `.sucesso`, `.atencao`, `.perigo`, `.feito`, `.link`. |
| `.estado` | Pílula cheia e grande (o estado no topo de uma página): `.sucesso`, `.atencao`, `.perigo`, `.feito`. |
| `.st` | Ícone de estado colorido (`app.st`): `.sucesso`, `.atencao`, `.perigo`, `.feito`, `.neutro`; `.gira` anima. |
| `.tipo` | Etiqueta A/B/C do tour: `.tipo.A`, `.tipo.B` (marca), `.tipo.C` (link). |
| `.dom` | Pílula de domínio (`.dom.trabalho`, `.dom.saude`…); a cor vem de `--dc`. Com `data-lente`, é clicável e filtra a tela. |

**Formulários e filtros:** `.filtros` (a barra acima de uma lista) · `.campo` (campo de busca com ícone) · `.entrada` (input, select ou textarea de largura total).

**Navegação lateral:** `.menu-lat` (lista de links com `h4` de grupo, `.on` com barra da marca, `.contador` à direita).

**Linha do tempo:** `.tempo` > `li` > `.marca-t` (o círculo; `.sucesso`, `.feito`, `.perigo`, `.marca`) + `.txt`.

**Avisos:** `.aviso` (faixa com ícone, texto e `.acoes`): `.feito`, `.atencao`, `.marca`, `.perigo`.

**Gráficos simples:** `.heat` (grade de 7 linhas; `i[data-n="0…4"]`) e `.heat-leg` · `.prop` (barra de proporção) e `.prop-leg` · `.barra` (progresso; `.sucesso`).

**Registros e diff:** `.log` > `.log-passo` (botão que abre o `pre`; `.aberto`; linhas `.cmd`, `.ok`, `.av`) · `.diff` (`.cab`, `.mais`, `.menos`).

**Sobreposições (criadas por `app.*`, não à mão)**

| Componente | Classes | Notas |
|---|---|---|
| Menu | `.menu` (`h4`, `a`, `button`, `hr`, `kbd`, `.foco`, `a.on`) | mínimo 220 px; criado por `app.menu` |
| Janela | `.veu` > `.janela` (`.g` = 760 px) com `.janela-cab`, `.janela-corpo`, `.janela-pe` | criada por `app.janela` |
| Toast | `.toasts` > `.toast` (`.sai` ao sumir) | criado por `app.toast` |

**3D:** `.cena` (o contêiner de uma cena; `.sem-3d` mostra "3D indisponível neste navegador").

**A casca:** `.topo`, `.topo-barra`, `.topo-marca`, `.trilha`, `.topo-acoes`, `.avatar` (`.p` pequeno, `.claude` o do Claude nas conversas) e todo o bloco `.chat*`.

### 12.6 Responsivo e movimento

| Quebra | O que muda |
|---|---|
| até 1012 px | `.colunas` vira uma coluna; margens da página e do cabeçalho caem para 16 px; a trilha esconde o primeiro nível. |
| até 760 px | Ajustes do chat (ver o documento de navegação). |
| até 640 px | `.titulo-pag` quebra; `#btn-tema` some; `.rotulo` pode quebrar linha. |

`prefers-reduced-motion: reduce` zera animações e transições. Layout sempre fluido: não fixe largura em px no conteúdo; confira em 400 px.

## 13. Ícones

`assets/icons.js`:

- `I`: um objeto `nome → trecho SVG` (só o miolo: `path`, `circle`, `rect`), desenhado em `viewBox 0 0 24 24`, traço sem preenchimento.
- `svg(nome, classes = '')`: devolve `<svg class="ic …" …>` com traço `currentColor` (a cor vem do texto), largura de traço 1.9 e cantos redondos. **Nome desconhecido não quebra:** cai no hexágono (`hex`).
- `hidratar(raiz = document)`: troca cada `<i data-i="nome" class="…">` pelo SVG.

Dois jeitos de usar:

```html
<i data-i="bell"></i>                  <!-- em HTML que será hidratado (o render inicial de uma página) -->
```
```js
`${svg('bell')} Notificações`          // direto na string, em qualquer momento
```

Para **acrescentar um ícone**, inclua uma entrada em `I` com o miolo do SVG no mesmo estilo (24 × 24, só traço). O tamanho padrão é 16 px (`.ic`); mude por CSS no contexto.

## 14. Componentes 3D

Três módulos, todos sobre **three.js 0.170** importado da CDN dentro do próprio módulo. Nenhum é carregado na partida: só quando uma tela pede.

| Módulo | Exporta | Como é carregado | Onde aparece |
|---|---|---|---|
| `tres.js` | `esfera`, `skyline`, `pipeline`, `galaxia` (e `GX_ANEIS`) | `app.tres()` | hábitos e galáxia no Início; pipeline em Atividade e Skills; skyline no Treino |
| `tres-grafo.js` | `grafo` | `import('../tres-grafo.js')` | o grafo da Memória (do cofre e local) |
| `tres-vida.js` | `aneis` | `import('../tres-vida.js')` | os anéis de recuperação do Treino |

Assinaturas:

| Função | Opções | API devolvida |
|---|---|---|
| `esfera(el, { paleta, anel, tamanho })` | `paleta`: `'laranja'` ou `'branca'` | `{ destruir(), pulso() }` |
| `skyline(el, { semanas, aoPassar })` | `semanas`: `[[v0…v6], …]`, valores 0–1 | `{ destruir(), atualizar(semanas) }` |
| `pipeline(el, { etapas, aoClicar })` | `etapas`: `[{ id, nome, estado, dur?, deps }]` | `{ destruir(), atualizar(etapas), focar(id) }` |
| `galaxia(el, { corpos, cores, ocultos, aoPassar, aoClicar })` | `corpos`: `[{ id, tipo, nome, pai?, grupo? }]` | `{ destruir(), filtrar(tipo, ligado), zoom(fator), recentrar(), corpos }` |
| `grafo(el, { nos, elos, aoClicar, aoPassar, aoCores, centro, grupos, tamanho, coresFixas })` | `nos`: `[{ id, nome, grupo, peso }]`; `elos`: `[[a, b]]` | `{ destruir(), focar(id \| null) }` |
| `aneis(el, { aneis, aoPassar })` | os três arcos | `{ destruir(), atualizar() }` |

O molde comum (função `base` de `tres.js`, repetida nos outros dois):

- monta um `<canvas>` que preenche `el` (que ganha `position: relative` se for estático);
- **tema:** lê as variáveis CSS (`--bg`, `--fg`, `--marca`…) e relê quando `data-tema` muda;
- `ResizeObserver` para o tamanho; `IntersectionObserver` para **pausar fora da tela**;
- respeita `prefers-reduced-motion` (e `<html data-movimento="parado">`);
- **se o WebGL falhar**, põe a classe `sem-3d` em `el` e devolve uma API nula (os mesmos métodos, sem efeito): a página não precisa testar;
- `destruir()` cancela o laço, desliga os observadores, libera o contexto e remove o canvas.

Uso típico numa página (repare na guarda `vivo`: a promessa pode resolver depois de a página ter sido desmontada):

```js
let vivo = true, pipe = null;
app.tres().then((t) => { if (vivo) pipe = t.pipeline(el.querySelector('#ex-pipe'), { etapas: etapas3d(), aoClicar }); });
const parar = loja.em('muda', () => pipe?.atualizar(etapas3d()));
return () => { vivo = false; parar(); pipe?.destruir(); };
```

Cena nova: arquivo próprio `assets/tres-<nome>.js`, no mesmo molde (tema lido das variáveis CSS), devolvendo ao menos `{ destruir }`.

## 15. Chaves de `localStorage`

Todas as leituras e escritas ficam dentro de `try/catch`: sem `localStorage` (navegação privada restrita, por exemplo) o app funciona e a preferência vale só naquela visita. Nenhuma chave guarda dados de conteúdo; são só preferências de interface e progresso do onboarding.

| Chave | Quem usa | O que guarda | Valores |
|---|---|---|---|
| `lifeos-tema` | `index.html`, `app.js`, `tutorial.html` | o tema **escolhido** (só é gravada quando você troca; sem ela, vale o tema do sistema) | `claro` \| `escuro` |
| `lifeos-chat-min` | `app.js` | o chat está minimizado (gravada já na primeira carga, com `0`) | `1` \| `0` |
| `lifeos-apps-fixados` | `paginas/_apps.js` (lida pela casca) | os apps fixados no menu principal | JSON: lista de ids |
| `lifeos-visto` | `onboarding.js` | as boas-vindas já abriram | `1` |
| `lifeos-passos` | `onboarding.js`, `paginas/_widgets.js`, `paginas/inicio.js`, `paginas/atividade.js` | os Primeiros passos feitos; `fechado` se o widget foi tirado | JSON: `{ pedir: 1, tema: 1, …, fechado: 1 }` |
| `lifeos-tour-completo` | `onboarding.js` | o progresso do tour completo | JSON: `{ k, vistos: [ids], fim }` |
| `lifeos-inicio-v2` | `paginas/_widgets.js` | o arranjo dos widgets do Início | JSON: `{ itens: [{ id, x, y, w, h, novo? }], fora: [ids], vistos: [] }` |
| `lifeos-inicio-v1` | `paginas/_widgets.js` | **só leitura:** o arranjo do formato anterior, migrado para o v2 na primeira carga | JSON |
| `lifeos-galaxia-ocultos` | `paginas/_widgets.js` | os tipos de corpo escondidos na galáxia do Início | JSON: lista de tipos |
| `lifeos-agenda-cal` | `paginas/agenda.js` | a última visão do calendário | `mes` \| `semana` \| `dia` |
| `lifeos-diario-lado` | `paginas/diario.js` | o painel lateral do Diário | `0` (fechado) \| `1` (aberto) |
| `lifeos-apps-vista` | `paginas/apps.js` | o formato da lista de apps | `icones` \| `lista` \| `cartoes` (padrão) |
| `lifeos-mem-gavetas` | `paginas/memoria.js` | as gavetas fechadas na árvore da Memória | JSON: lista |
| `lifeos-mem-larguras` | `paginas/memoria.js` | as larguras das colunas da Memória | JSON: `{ esq, dir }` em px |
| `lifeos-lente` | `loja.js` | **legado:** a lente já foi persistida; hoje a loja só **apaga** esta chave ao carregar | — |

Para voltar ao estado de primeira visita: apague as chaves que começam com `lifeos-` (ou os dados do site).

Para conferir a lista: `grep -rn "localStorage" assets index.html tutorial.html` (três chaves aparecem por constante: `CH_FIX`, `CHAVE` e `CH_GUIA`).

## 16. Dados de exemplo

Detalhe em [dados-de-exemplo.md](dados-de-exemplo.md). O essencial para quem mexe no código:

| Arquivo | O que mora nele |
|---|---|
| `loja.js` | O que é de todos: execuções, notificações, tarefas, hábitos, skills, rotinas, uso, plano e os `FLUXOS` de base. |
| `dados/dominios.js` | Os domínios (áreas da vida) e as listas criadas pelo usuário: `DOMINIOS`, `dominio`, `CORES`, `criarDominio`, `editarDominio`, `arquivarDominio`, `pilulaDominio`, `DOMINIO_DO_FLUXO`, `DOMINIO_DA_PASTA`. |
| `dados/entregas.js` | `TIPOS_ENTREGA` e `entregaDe`: o texto do resultado de cada fluxo. |
| `dados/skills.js` | O que a loja não tem sobre skills e rotinas (o manual, regras, permissões, aprendizados, horários) e mais fluxos. **Enriquece a loja ao ser importado**, uma vez só. |
| `dados/agenda.js` | O modelo único da Agenda (tarefa, hábito e compromisso), eventos, calendários, conflitos, foco. |
| `dados/diario.js` | As entradas do Diário, humor, padrões. |
| `dados/email.js` | A caixa de e-mail triada e `precisamDeVoce` (o contador da aba). |
| `dados/memoria.js` | O cofre: `ARQUIVOS` (as notas com propriedades), pastas, ligações, histórico. |
| `dados/cofre.js` | O lado vivo do cofre: `capturar`, caixa de entrada, triagem, perguntar à memória, nota do dia. |
| `dados/artefatos.js`, `dados/artefatos-docs.js` | Os artefatos e os documentos HTML de cada um. |
| `dados/apps.js`, `dados/apps-vida.js` | Os apps instalados e sugeridos; os dados de Finanças e Treino. |
| `dados/_volume.js` | **O multiplicador de volume.** |

**`dados/_volume.js`** simula um LifeOS com cerca de dois anos de uso. O que está escrito à mão nos outros arquivos é a parte "viva" (as últimas semanas, com histórias que batem entre as telas); este módulo multiplica o resto (`FATOR = 50`):

- gera notas, entradas de diário, skills, rotinas, artefatos, tarefas, eventos, e-mails e execuções (`notasGeradas`, `diarioGerado`, `skillsGeradas`, `rotinasGeradas`, `artefatosGerados`, `tarefasGeradas`, `eventosGerados`, `emailsGerados`, `execucoesGeradas`);
- usa um gerador pseudoaleatório com **semente fixa** (`sorte(semente)`): a cada carga saem os mesmos dados, o que mantém prints e testes estáveis;
- **não importa nenhum outro módulo**: os outros é que o chamam e juntam o resultado ao que escreveram à mão (por exemplo `loja.js` pede 450 execuções e 1350 tarefas; `dados/skills.js` pede 720 skills e 431 rotinas);
- o que é gerado leva `gerada: true`.

Atenção: "hoje" nos dados é **26 de novembro de 2026** (data fixa), mas os tempos relativos da loja ("há 4 h") partem da hora real da carga.

## 17. Receitas

### 17.1 Adicionar uma página

1. Crie `assets/paginas/minha-area.js`:

   ```js
   function render(el, app) {
     const { loja, svg, esc } = app;
     const desenhar = () => {
       el.innerHTML = `<div class="titulo-pag"><h1>Minha área</h1></div>
         <section class="caixa" data-tour="minha.lista">…</section>`;
     };
     desenhar();
     return loja.em('muda', desenhar);
   }
   export const paginas = [{
     rota: 'minha-area', area: 'minha-area', titulo: null, render, classe: 'tela-cheia',
     tour: { nome: 'Minha área', resumo: 'Para que serve.', regioes: [
       { sel: '[data-tour="minha.lista"]', titulo: 'A lista', tipo: ['A'], voce: '…', claude: 'Nada: é só o front.' },
     ] },
   }];
   ```
2. Acrescente `'minha-area'` a **`MODULOS`**, no fim de `app.js`. A posição importa se as rotas concorrem com outras (seção 5.2).
3. Para virar **aba**, acrescente a **`AREAS`**: `{ id: 'minha-area', nome: 'Minha área', ic: 'box', n: () => contador, marca: true }` (`n` e `marca` são opcionais). O `id` tem que ser igual ao `area` da página. Sem isso a página funciona, mas nenhuma aba acende e a trilha não mostra a área.
4. Para entrar na **faixa do Claude**, acrescente a `SUB_CLAUDE` em vez de `AREAS`.
5. Atalho `g` + letra: acrescente ao mapa dentro do ouvinte de teclado de `app.js`.
6. Estilos: um CSS do grupo em `assets/paginas/`, com prefixo próprio, ligado por `<link>` no `index.html`.
7. Texto principal citável pelo chat: acrescente o seletor a `trechoDaTela()` em `app.js`.
8. Tour completo: um capítulo em `ROTEIRO` (`onboarding.js`). Tutorial: uma linha em `TELAS` (`tutorial/gerar.py`).
9. Confira: `node --input-type=module --check < assets/paginas/minha-area.js`, abra `#/minha-area`, aperte `?`, teste em 400 px e rode `tests/tours.py` e `tests/varredura.py`.

### 17.2 Adicionar um widget ao Início

O catálogo está em `assets/paginas/_widgets.js`. Um widget:

```js
{ id: 'meu', nome: 'Meu widget', curto: 'Meu', ic: 'box', rota: 'minha-area',
  tam: [4, 3], min: [3, 2],            // tamanho padrão e mínimo, em [colunas, linhas] (12 colunas; linha de 76 px)
  tour: 'inicio.meu',                  // vira o data-tour do widget
  html: (ctx) => '<div id="meu"></div>',           // o esqueleto do corpo
  atualizar(el, ctx) { /* preenche; é chamado de novo a cada mudança da loja */ },
  ligar(el, ctx) { /* opcional: liga ouvintes ou uma cena; devolve a função de limpeza */ },
  conta: () => 3 }                     // opcional: o número ao lado do título
```

`ctx = { app, w, h, t }`, onde `t` é `'p'`, `'m'` ou `'g'` (pequeno, médio, grande): o widget mostra mais quando cresce.

1. **Widget nativo:** acrescente o objeto a `NATIVOS`. Ele entra sozinho no Início de quem não o tirou (`completar()` põe no fim tudo o que existe no catálogo e não está em `fora`). Para ter lugar fixo no arranjo inicial, acrescente também a `PADRAO`.
2. **Widget de app:** todo app de `APPS` (`paginas/_apps.js`) já ganha um widget genérico (`widgetDeApp`). Para um corpo próprio, acrescente `{ html, atualizar }` em `WAPP[<id do app>]`.
3. **Widget de artefato:** todo artefato pode virar widget (escolhido na janela "Widgets do Início", pelo ícone de grade do topo); nada a fazer.
4. Descreva a região no `tour` do Início (`paginas/inicio.js`) com o mesmo `data-tour`.

O arranjo de quem já usou o app está em `lifeos-inicio-v2`; para ver o padrão de novo, use "Arrumar os widgets (ícone de grade do topo, no Início) → Restaurar o arranjo original" ou apague a chave.

### 17.3 Adicionar uma skill de exemplo

Uma skill aparece na lista de Skills, no `/` do chat e na galáxia do Início. Tudo em `assets/dados/skills.js` (ou em `loja.js`, para as de base):

1. **A skill:** acrescente a `SKILLS_NOVAS`:

   ```js
   { nome: '/minha-skill', desc: 'O que ela faz, em uma linha', modelo: 'Sonnet', esforco: 'médio', usos: 12,
     conectores: [], le: ['pasta/'], escreve: ['pasta/saida.md'], quando: 'Quando usar.',
     regras: ['…'], exemplos: ['/minha-skill'], perms: [P('Memória', 'Escrever em pasta/', 'livre')], aprendizados: [] }
   ```
   Os campos que faltarem ganham um padrão; `slug` e `fluxo` (= o nome) são calculados.
2. **As etapas** (o pipeline): acrescente a `FLUXOS_NOVOS` uma entrada com a **mesma chave** do nome, usando o ajudante `e(id, nome, dur, deps, log, extra)`. Sem fluxo próprio, a execução usa o genérico. Para a etapa pedir aprovação quando a skill rodar por uma rotina, ponha `{ aprova: 'O que vai ser feito' }` no `extra` dela; para ela parar **sempre**, inclusive num pedido direto, ponha também `revisar: true` no fluxo.
3. **O resultado:** acrescente o texto em `dados/entregas.js` (objeto `E`, chave = o fluxo), ou registre de onde fizer sentido: `loja.registrarEntrega('/minha-skill', (r) => ({ tipo: 'resumo', titulo: '…', resumo: '…', md: '…', onde: [['Abrir', 'minha-area']] }))`. Sem nenhum dos dois, sai a entrega de pedido avulso.
4. **O domínio** (opcional): `DOMINIO_DO_FLUXO['/minha-skill'] = 'trabalho'` em `dados/dominios.js`.
5. **Rotina** (opcional): uma entrada em `ROTINAS_NOVAS` com `skill: '/minha-skill'`.

Para rodá-la: `/minha-skill` no chat, ou `loja.criar('/minha-skill', { modelo: 'Sonnet' })`.

### 17.4 Pedir algo ao Claude a partir de uma página

```js
const r = loja.criar('/minha-skill argumento', { modelo: 'Sonnet' });   // cria a execução
document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'pedir' }));
app.toast('O Claude começou. Aviso quando o resultado estiver pronto.');
app.ir('entregas/' + r.id);                                             // leve ao resultado, não à execução
```

Ou, para a pessoa completar o pedido: `app.abrirPaleta('/minha-skill ')`. Para uma sugestão com botões: `app.discutir(…)`.

## 18. Limites do protótipo

O que é **simulado** e o que não existe **sem a ponte** (com ela, cada linha tem a contrapartida real na Parte 2 e na seção "Com a ponte" dos documentos de área):

| Assunto | No protótipo |
|---|---|
| Claude | Não há chamada a modelo nenhum. As respostas do chat são montadas por regra (um regex de verbos e as contagens da loja); as entregas são textos de exemplo por fluxo. |
| Execuções | Uma simulação de 1 passo por segundo, com durações e registros escritos nos `FLUXOS`. Custo e tokens são interpolados. |
| Conectores (agenda, e-mail, banco, navegador) | Não existem: só aparecem como linhas de registro e como etapas com `aprova`. |
| Rotinas agendadas | Nada roda em horário; as execuções "de rotina" são dados de exemplo (é o `gatilho` delas que as faz parar em Aprovações). |
| Memória (os arquivos) | Vive na memória da página. Nada é lido nem escrito em disco; não há git. |
| Persistência | Só preferências no `localStorage` (seção 15). **Recarregar apaga** tarefas criadas, capturas, aprovações dadas, conversas e execuções. |
| Anexos do chat | Só nome, tipo e tamanho são usados; o conteúdo não é lido. Imagens ganham miniatura local. |
| Áudio | O microfone não é ligado; a "transcrição" é uma frase fixa. |
| Notificações | Só dentro do app (sino e toast). Sem notificação do sistema, e-mail ou push. |
| Contas e plano | Um usuário só, "plano Max" fixo; os percentuais de uso são exemplo. |
| Busca | O chat não busca nem navega; só lista skills com `/`. |
| Datas | "Hoje" é fixo em 26 de novembro de 2026 nos dados; os tempos relativos da loja usam o relógio real. |
| Rede | Só o three.js vem de fora (CDN). Sem ele, as cenas 3D não montam. |
| Acessibilidade | Há `aria-label`, `role="dialog"`, foco visível e `Esc` para fechar, mas as janelas não prendem o foco nem o recebem sozinhas. |
| Segurança | `esc()` não escapa aspas, e vários textos entram por `innerHTML`. Suficiente para dados de exemplo; insuficiente para dados reais. |

O caminho para trocar a simulação pelo Claude de verdade está em [integracao-com-o-claude.md](integracao-com-o-claude.md).

## 19. Sobras no código

Para não confundir quem lê o código:

- **Nomes antigos em uso:** `app.abrirPaleta` (não há mais paleta de comando; ele foca o chat) e `app.usd` (devolve percentual do plano, não dólar).
- **CSS sem uso na casca:** em `ds.css`, `.comando` (a antiga barra de comando do cabeçalho), `.lente` (a lente saiu do cabeçalho; ficou a pílula `.dom[data-lente]` nas páginas), `.abas-sep` e `.aba-direita`. (O bloco `.paleta*` de `paginas.css` não é sobra: a Memória ainda usa essas classes.)
- **Ramos sem caminho no chat (`app.js`):** o anexo do tipo `print` e o `else gravar()` do menu **+** não têm item que os acione; `TIPO_IC.print` e o texto "vi o print de…" sobram.
- **Variável sem uso:** `ap` em `desenharAbas()`.
- **`icons.js`:** o comentário do topo diz traço 1.6; o `svg()` usa 1.9. Há ícones repetidos com dois nomes (`chevbaixo`/`chevdown`, `seta`/`chevright`).
- **Passos sem lugar:** as chaves `widget`, `foco`, `tarefa` e `tour-completo` são gravadas em `lifeos-passos`, mas o widget Primeiros passos só mostra `pedir`, `pipeline`, `aprovar`, `tema` e `tour`.
- **`lifeos-lente` e `lifeos-inicio-v1`:** chaves de versões anteriores, a primeira só é apagada na carga; a segunda só é lida, para migrar o arranjo antigo.

---

# Parte 2 · A ponte

As seções 1 a 19 descrevem o front, que é o protótipo sem build e continua igual por fora. Desde a Fase 2, o
`index.html` é servido pela ponte, e a `loja` é hidratada por ela (§8.2.1). Esta parte descreve o que roda por trás:
a ponte, o SQLite, o motor, a fila de ações das integrações, a segurança e a origem isolada dos artefatos. O que é
cada tela com a ponte está na seção "Com a ponte" de cada documento de área.

## 20. A ponte

```
navegador ──HTTP + SSE──▶ ponte (Fastify, 127.0.0.1:7730) ──┬─ cofre (arquivos + git + índice + observador)
                                                              ├─ SQLite (node:sqlite, ~/.local/share/lifeos)
                                                              ├─ execuções ── motor claude │ simulado
                                                              ├─ agendador (croner) e lembretes
                                                              ├─ fila de ações das integrações
                          iframe ──▶ origem isolada (127.0.0.1:7731), só o HTML dos artefatos
```

Node 22 e TypeScript estrito (`ponte/src/`), rodado pelo `tsx` em `npm run dev` e `npm start`, ou construído com
`npm run build` (`ponte/dist/`, `npx lifeos`). Fastify 5, zod em cada corpo e cada frontmatter.

| Peça | Onde | O quê |
|---|---|---|
| Entrada | `cli.ts`, `servidor.ts` | Lê a configuração (`nucleo/config.ts`: as variáveis `LIFEOS_*` e `~/.config/lifeos/config.json`), abre o SQLite, registra a segurança, carrega as rotas e serve o front. `cli.ts reindexar` refaz o índice. |
| Rotas | `api/<grupo>.ts` | Um arquivo por grupo, com `export default` uma `ModuloDeRotas`. O servidor carrega todos os arquivos da pasta, em ordem de nome, sozinho: uma frente nova não mexe no servidor. Erros saem como `{ erro: { codigo, mensagem } }`, com a mensagem em português, pronta para o toast. |
| Contexto | `nucleo/contexto.ts` | O que toda rota recebe: `config`, `db`, `eventos`, `token`, `servicos`, `aoFechar`. |
| Serviços | `contrato/servicos.ts` | Interfaces entre módulos (`cofre`, `git`, `indice`, `execucoes`, `aprovacoes`, `entregas`, `notificacoes`, `acoes`, `semente`, `motor:claude`, `motor:simulado`…), registradas em `ctx.servicos` por quem implementa e achadas com `servico<T>(ctx, chave)`. Os testes trocam por dublês. |
| Estado inicial | `api/estado.ts` | `GET /api/estado`: cada módulo registra a sua fatia (`registrarFatia`), e a rota junta todas, em paralelo, com `agora`, `fuso` e `motor`. É o que a `loja` carrega antes do primeiro desenho. |
| Ao vivo | `nucleo/eventos.ts`, `api/eventos.ts` | Um barramento em memória com número de sequência. `GET /api/eventos` é o SSE global (`muda`, `entrega`, `notif`, `execucao`, `aprovacao`), com `Last-Event-ID` para não perder o que passou durante uma queda, e um pulso a cada 15 s. Cada execução tem o seu SSE (`/api/execucoes/:id/eventos`). |
| O cofre | `cofre/` | Ler, gravar, mover com reescrita das ligações, lixeira, git (`cofre/git.ts`), o observador de mudanças feitas fora (`fs.watch` por pasta, sem dependência), a instalação. Toda gravação emite `muda`. |
| O índice | `indice/` | FTS5 no SQLite sobre título, propriedades e corpo; as ligações, as menções, o grafo e a galáxia leem dele. É cache: `npx lifeos reindexar` o refaz. |
| Domínio | `dominio/` | Tarefas, listas, hábitos, foco, diário, agenda local, repetição, preferências: tudo tipo A, direto nos arquivos. |
| Execuções | `execucoes/` | A fila (no máximo 2 rodando ao mesmo tempo), o histórico, as etapas, as aprovações, as entregas e as notificações. |
| Agendador | `agendador/` | As rotinas de `.lifeos/rotinas/*.yaml` no croner, no fuso da pessoa; recarrega quando um arquivo muda; o horário perdido segue o campo `perdida` (o padrão roda uma vez se a hora passou há menos de 12 h). Os lembretes de tarefa e a volta dos e-mails adiados. |
| Integrações | `integracoes/` | Os espelhos, a fila de ações (§24), a caixa de demonstração, os conectores descobertos. |
| Apps, artefatos, skills, uso, config, voz | `apps/`, `artefatos/`, `skills/`, `uso/`, `config/`, `voz/` | Os apps como manifestos, a galeria e a origem isolada (§26), as skills do cofre, o uso do plano, as seções de Configurações, a transcrição local (Whisper do transformers.js, baixado no primeiro uso para `<LIFEOS_DADOS>/modelos/`). |
| Demonstração | `demonstracao/`, `api/semente.ts` | O gerador do cofre de demonstração (`semente/gerar.ts`, que abre o protótipo congelado num chromium do Playwright) e as execuções semeadas no SQLite. |

### 20.1 Duas verdades

| O quê | Mora em |
|---|---|
| Conteúdo: notas, tarefas, diário, hábitos, foco, entregas, artefatos, apps, skills, rotinas, regras, Configurações que viajam com o cofre | Arquivos no cofre (`docs/cofre.md`). |
| Operação: execuções e eventos, aprovações pendentes, notificações, "lida", uso, índice, fila de ações, publicações | SQLite, fora do cofre. |
| A máquina: o token, a pasta do cofre, o motor, o fuso | `~/.config/lifeos/` (permissão 600). |
| Preferências de tela | `localStorage`, com cópia em `.lifeos/preferencias.json`. |

## 21. O SQLite

`db/index.ts` abre `<LIFEOS_DADOS>/lifeos.db` com o **`node:sqlite`** do Node 22 (`DatabaseSync`), em WAL, com
`foreign_keys` e `busy_timeout`. É uma troca do `better-sqlite3` que o prompt previa: o `node:sqlite` não tem nada para
compilar, e a instalação limpa precisa funcionar sem ferramentas de build. O Node imprime um aviso experimental;
`npm run dev`, `npm start` e `npx lifeos` o calam.

As migrações são `db/migracoes/NNN-<nome>.sql`, aplicadas em ordem de nome, uma vez cada, com uma faixa por módulo
(000 núcleo, 100 cofre e índice, 200 execuções, aprovações, entregas, notificações e publicações, 300 agendador, 400
integrações, 500 uso, 600 artefatos, 700 configuração). O `npm run build` copia as migrações para `ponte/dist/`.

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
| `mcpServers` | O servidor MCP em processo `lifeos` (`ferramentas.ts`): `entregar`, `notificar`, `propor`, `tarefas_criar`, `tarefas_atualizar`, `app_registrar`, `skill_gravar`, `rotina_criar`, `regra_ensinar`, `acao_resultado` e `publicar_artefato`, cada uma validada pela ponte. |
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

1. **Tela otimista:** o front muda o cache na hora (o evento já aparece no horário novo).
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
| CSP do app | `default-src 'self'`; scripts só da ponte e do three.js pelo caminho exato da CDN, sem `'unsafe-inline'` (o tema antes de pintar é `assets/tema.js`, sem script em linha nem `onclick="…"`); `connect-src 'self'`; `frame-src` só a origem isolada; `frame-ancestors 'none'`. Texto do cofre nunca vira HTML nem CSS. |
| Caminhos | Toda rota que recebe um caminho o normaliza e confere (`cofre/caminhos.ts`): relativo ao cofre, sem `..`, sem `\`, sem link simbólico para fora, nunca `.git/` nem `.lixeira/`. |
| O Claude | A trava de caminho (`decidirCom`): ferramenta de arquivo fora do cofre é negada para qualquer origem; escrita em `.git/`, `.lixeira/`, `.lifeos/`, `.claude/`, `.mcp.json` e em qualquer `CLAUDE.md` é negada; ler `.env*` é negado. O motor resolve links simbólicos antes de decidir. **Sem `Bash`**: o que precisa de comando (git, gist) é ferramenta da ponte, por `execFile`. Sem `bypassPermissions`; um commit por execução. |
| Mudar o próprio LifeOS | Skills só por `skill_gravar`, rotinas só por `rotina_criar` (sempre pausadas), regras só por `regra_ensinar`, apps só por `app_registrar`, cada uma conferida pela ponte (a lista branca de `motor/claude/lista-branca.ts`). As três primeiras de "mudar o LifeOS" nunca ficam livres numa rotina. |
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
| `/app/:slug/vista`, `/app/:slug/widget` | A tela e o widget desenhados de um app (`.lifeos/apps/<slug>/vista.html` e `widget.html`, [apps-vista.md](apps-vista.md)), com o kit (`front/assets/apps-kit/kit.css` e `kit.js`, lidos do disco no pedido; vazios se faltarem) e `window.lifeos` injetados logo depois de `<head>`, antes de qualquer script do app. Os dados são só as notas da `pasta` do app, em todos os níveis (até 200, as mais recentes; sem ocultos e sem `CLAUDE.md`), lidas como as de um artefato vivo. `agora` e `hoje` pelo relógio da ponte, no fuso dela. No widget, `?largura=<cols>&altura=<linhas>` (senão o `widget` do manifesto, senão 3×3). Código em `apps/vista-origem.ts`. |

O app mostra cada versão em `<iframe sandbox="allow-scripts">` **sem `allow-same-origin`**: o artefato roda numa
origem opaca, sem cookie, sem token e sem nenhuma rota da API. A origem isolada só aceita `GET` e `HEAD`, confere o
`Host` (421 no resto), manda uma CSP que bloqueia a rede (menos as CDNs do design system), `sandbox allow-scripts`
também no cabeçalho (aberto fora do iframe, a página continua sem origem), `frame-ancestors` só o app e
`Cross-Origin-Resource-Policy: same-origin`; nunca `Set-Cookie`, nunca CORS. As rotas `/app/` têm uma CSP mais fechada, **sem
CDN nenhuma** (`connect-src 'none'`, scripts e estilos só em linha): a vista de um app não carrega nada de fora.

`mcp__lifeos__app_ver` (livre, só lê; `apps/ver.ts`) abre essas rotas num Chromium sem janela (o `playwright`, carregado
na hora: é `optionalDependencies` da ponte e dependência da semente), espera a rede ociosa e devolve o PNG (vista:
1280 px de largura, a altura do conteúdo até 2400; widget: 120 px por coluna e 90 por linha da grade) e os erros do
console. Sem o pacote ou sem o Chromium, devolve só um texto; o navegador fecha sempre, com 30 s no total. Se a porta estiver ocupada, a ponte sobe
assim mesmo e o registro avisa que os artefatos não vão aparecer.
