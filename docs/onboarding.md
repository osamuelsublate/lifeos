# Onboarding

Com a ponte, antes de tudo vem o **assistente da primeira vez**: sem cofre escolhido, uma janela pede a pasta e se o
cofre começa vazio ou com a demonstração (`casca/src/onboarding/Instalacao.tsx`, `POST /api/instalacao`; ver
[01-navegacao-e-chat.md](01-navegacao-e-chat.md) §17). As boas-vindas esperam por ele e abrem depois de a página
recarregar com o cofre criado. O assistente não tem tour: é uma janela só, que se explica, e aparece antes de haver o
que mostrar.

O onboarding do LifeOS tem quatro partes. Todas usam os dados de exemplo que já estão no app: nada é apagado nem reiniciado para o tour.

| Parte | O que é | Como abrir |
|---|---|---|
| **Boas-vindas** | Uma janela que explica as três peças, os tipos A/B/C e as duas regras de ouro | Sozinha, na primeira visita; depois, menu do perfil → "Boas-vindas e tour" |
| **Tour da tela** | Região por região da tela em que você está | A tecla `?`, ou menu do perfil → "Boas-vindas e tour" → "Só o tour desta página" |
| **Tour completo** | Um roteiro por todas as 42 telas, do Início às Configurações | Boas-vindas → "Fazer o tour completo"; ou menu do perfil → "Tour completo" |
| **Primeiros passos** | Um widget do Início com cinco tarefas para fazer de verdade | Fica no Início até você fechar |

Há ainda o **tutorial em página** (`tutorial.html`): os mesmos textos do tour, com um print de cada tela, para ler sem abrir o app.

O código está em `casca/src/onboarding/`: `Onboarding.tsx` (o motor, as boas-vindas, o tour completo e o mapa) e `tours.ts` com os textos em `tours.json` (as regiões, o tour de cada molde de rota e o da casca).

---

## 1. Boas-vindas

Abre sozinha 0,7 s depois da primeira carga, se o navegador ainda não tem a chave `lifeos-visto`.

A janela explica:

- as três peças: o front, os arquivos (a memória) e o Claude Code (o motor);
- os três tipos de coisa na tela: **A** só o front, **B** você pede e o Claude faz, **C** o Claude faz sozinho;
- que o LifeOS é a fonte da verdade (o resultado chega em Entregas);
- que o Claude nunca age fora do LifeOS sem o seu ok.

Botões, da esquerda para a direita:

| Botão | O que faz |
|---|---|
| **Explorar sozinho** | Fecha a janela. |
| **Só o tour desta página** | Abre o tour da tela atual. |
| **Fazer o tour completo (42 telas)** | Começa o roteiro (ou continua de onde você parou). |

Para não ver as boas-vindas: abra `index.html?semtour`. Para abrir direto o tour da tela: `index.html?tour`.

---

## 2. Tour da tela

Cada rota declara o seu tour: um nome, um resumo e as **regiões** da tela.

**Como funciona:**

1. Aperte a tecla **?** (ou, no menu do perfil, "Boas-vindas e tour" → "Só o tour desta página"). Abre um cartão no centro com o nome da tela, o resumo, o endereço e a lista das regiões, cada uma com o seu tipo.
2. **Começar →** destaca a primeira região: a tela escurece em volta dela e um cartão aparece ao lado.
3. O cartão de cada região mostra:
   - o título e o tipo (A, B ou C);
   - **Você faz**: tudo o que dá para fazer ali (clicar, arrastar, marcar, digitar, atalhos);
   - **O Claude faz**: o que ele faz naquela região, ou que ali é só o front;
   - **Como funciona por trás**, quando ajuda;
   - **Experimente**: uma ação concreta para testar.
4. **Próximo →** e **←** andam entre as regiões. No fim, **Pronto** fecha.

**Teclado:** seta para a direita ou Enter avançam; seta para a esquerda volta; Esc fecha.

**Detalhes de comportamento:**

- A região é medida na hora, pelo seletor. O tour acompanha a rolagem e o redimensionamento da janela.
- A tela rola sozinha para pôr a região no centro.
- O cartão procura um lugar ao lado da região (embaixo, em cima, à direita, à esquerda). Se a região é grande demais, ele vai para o canto que menos a cobre.
- Região cujo elemento não está na tela é pulada. Por isso o mesmo tour serve para variações da mesma tela.
- O que só aparece depois de um clique (uma janela, um menu) é explicado na região do botão que o abre.
- No cartão de apresentação há o botão **Tour completo**, que abre o mapa do roteiro.

---

## 3. Tour completo

É o tour de cada tela, encadeado: o roteiro abre a rota, espera a tela montar, percorre as regiões e segue para a próxima.

**O roteiro (42 telas):**

| Área | Telas |
|---|---|
| LifeOS | O que aparece em todas as telas (cabeçalho, menu principal e chat flutuante) |
| Início | Os widgets |
| Agenda | Calendário (semana, mês e um dia), Tarefas, uma tarefa aberta, Hábitos, Foco |
| Diário | Escrever o dia; reler um dia |
| E-mail | A caixa de entrada; um e-mail aberto |
| Entregas | A lista; uma entrega aberta |
| Aprovações | A fila; uma aprovação aberta |
| Memória | O cofre, uma nota, uma pasta, Caixa de entrada, Triagem, Perguntar à memória, Galeria de artefatos, um artefato, a nota do dia, Grafo 3D, Histórico |
| Apps | Os seus apps, Finanças, Treino |
| Claude | Visão geral, Skills, uma skill, Rotinas, uma rotina, Atividade, uma execução, Insights |
| Configurações | Configurações, Conectores, Notificações |

**Durante o tour:**

- Uma faixa no topo do cartão mostra "Tour completo · tela 7 de 42 · Agenda" e uma barra de progresso.
- **Próximo →** na última região vira **Próxima tela →**; na última tela, **Concluir o tour**.
- No cartão de apresentação de cada tela: **←** volta à tela anterior e **Pular esta tela** segue sem ver as regiões.
- **mapa**, na faixa, abre o mapa do roteiro.
- **×** ou Esc **pausam** o tour. Um aviso diz em que tela você parou.

**O mapa.** Uma janela com as 42 telas agrupadas por área:

- as telas já vistas têm um ✓ verde;
- a tela em que você parou fica destacada, com "você parou aqui";
- clicar em qualquer tela pula direto para ela;
- **Continuar de onde parei** (ou **Começar**) retoma o roteiro;
- **Recomeçar do zero** apaga o progresso.

**O progresso fica guardado** no navegador (chave `lifeos-tour-completo`): a tela atual, as telas vistas e se o tour terminou. Fechar a aba ou recarregar não perde nada.

**No fim**, uma janela confirma que você viu o LifeOS inteiro, com um atalho para o mapa.

**Os dados de exemplo ficam como estão.** O tour não reinicia nem limpa nada: as telas são mostradas com os dados que estiverem lá, inclusive o que você mudou.

---

## 4. Primeiros passos

Um widget do Início com cinco tarefas. Cada uma se marca sozinha quando você faz:

| Passo | Marca quando você… |
|---|---|
| Faça um pedido ao Claude | envia um pedido pelo chat ou roda uma skill |
| Veja como um resultado foi feito | abre o passo a passo de uma execução |
| Aprove algo que espera você | aprova uma pendência |
| Troque o tema | usa o botão de tema |
| Faça o tour de uma página | abre um tour |

O progresso fica em `lifeos-passos`. Fechar o widget o tira do Início; ele volta pela janela "Widgets do Início" (o ícone de grade do topo, que só aparece no Início).

---

## 5. O que fica guardado

| Chave do `localStorage` | Guarda |
|---|---|
| `lifeos-visto` | Que as boas-vindas já foram mostradas |
| `lifeos-passos` | Os primeiros passos já feitos, e se o widget foi fechado |
| `lifeos-tour-completo` | `{ k, vistos, fim }`: a tela atual do roteiro, as telas vistas e se terminou |

---

## 6. Para quem mexe no código

### Declarar o tour de uma tela

```js
export const paginas = [{
  rota: 'skills', area: 'skills', render,
  tour: {
    nome: 'Skills',
    resumo: 'O que o Claude sabe fazer: uma skill é um arquivo SKILL.md.',
    regioes: [
      { sel: '[data-tour="skills.busca"]', titulo: 'Buscar', tipo: ['A'],
        voce: 'Digita para filtrar a lista pelo nome ou pela descrição.',
        claude: 'Nada: é só o front.',
        como: 'filtro no navegador, sem chamada',   // opcional
        experimente: 'Digite "email".' },           // opcional
    ],
  },
}];
```

- `sel`: seletor CSS. A convenção é `data-tour="<área>.<região>"` no HTML que a tela gera.
- `tipo`: uma lista com `'A'`, `'B'` e/ou `'C'`.
- Nos textos, `` `código` `` e `**negrito**` são interpretados.

### Pôr uma tela no tour completo

Acrescente uma linha ao `ROTEIRO`, em `casca/src/onboarding/Onboarding.tsx`:

```js
{ id: 'minha-tela', grupo: 'Apps', nome: 'A minha tela', rota: () => 'apps/minha-tela' },
```

`rota` é uma função, para poder apontar para um item que existe naquele momento (a primeira entrega, a primeira tarefa aberta). Uma tela sem tour, ou sem nenhuma região visível, é pulada.

### O tour da casca

O cabeçalho, o menu principal e o chat não pertencem a nenhuma rota. O tour deles é o `TOUR_CASCA`, em `assets/app.js`, entregue ao motor por `definirTourDaCasca()`. É o primeiro capítulo do roteiro.

### O que o motor exporta

| Função | Para quê |
|---|---|
| `ligar(app)` | Liga o onboarding (chamada pela casca) |
| `marcar(passo)` | Marca um dos primeiros passos |
| `definirTourDaCasca(tour)` | Recebe o tour do cabeçalho, do menu e do chat |
| `roteiro()` | A lista das telas do tour completo, com a rota de cada uma |
| `tourDaCasca()`, `tourDaPagina()` | O tour da casca e o da rota aberta (usados pelos testes) |
| `progressoDoTour()` | `{ feitos, total, k, fim }` |

Eventos de documento: `lifeos:ajuda` (abre o tour da tela), `lifeos:boasvindas` (abre as boas-vindas), `lifeos:tour-completo` (continua o roteiro; com `detail: 'mapa'`, abre o mapa) e `lifeos:feito` (marca um primeiro passo).

### Manter a cobertura em 100%

O teste `tests/tours.py` confere, em cada tela do roteiro:

1. que toda região declarada existe na tela;
2. que **todo controle visível** (botão, link, campo, seletor, item arrastável, gráfico) está dentro de alguma região do tour daquela tela ou do tour da casca;
3. que o tour completo anda da primeira à última tela, com o cartão e o destaque dentro da janela em cada passo.

Ao criar um botão ou uma seção, ponha-o dentro de uma região que já existe (e atualize o texto dela) ou crie uma região nova. Se o teste acusar um controle "fora do tour", é isso que falta.

### Regenerar o tutorial em página

```bash
uv run --with playwright python casca/public/tutorial/gerar.py http://127.0.0.1:<porta>/index.html   # uma ponte com o cofre de demonstração
```

O script abre cada tela do roteiro, tira o print nos dois temas e grava as caixas de cada região em `tutorial/dados.json`.
