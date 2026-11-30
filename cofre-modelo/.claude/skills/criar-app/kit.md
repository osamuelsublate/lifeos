# O kit dos apps do LifeOS

O catálogo para desenhar a **tela** (`vista.html`) e o **widget** (`widget.html`) de um app. A ponte serve os dois na
origem isolada e injeta, logo depois de `<head>`, o `kit.css` (os tokens e os componentes `k-`), o `window.lifeos` (os
dados) e o `kit.js` (o `window.K`). Você escreve só o HTML do app: um arquivo completo (doctype, head, body), sozinho,
que monta a tela a partir de `lifeos.notas()`.

A vitrine com todos os componentes: `front/assets/apps-kit/vitrine.html` (no app: `/assets/apps-kit/vitrine.html`).
Antes de entregar, confira com `mcp__lifeos__app_ver` (os dois temas, a vista e o widget).

## As regras (curtas e fortes)

1. **O destaque primeiro.** A tela abre com o que importa agora, grande: `k-hero` com o ícone, o número e uma legenda.
   O resto vem em ordem de uso (hoje → os próximos dias → os detalhes → o histórico).
2. **Ícone sempre que houver estado** (o tempo, feito/pendente, subindo/descendo, o tipo de coisa). Use `K.icone`.
   No clima, `{ colorido: true }`.
3. **Rótulos humanos.** "Máxima", "Chance de chuva", "Lendo agora". **Nunca** o nome de uma propriedade, campo ou
   arquivo na tela (`chuva_chance`, `max`, `fm.status`, `clima-2/`, "6 notas em…").
4. **A unidade no valor**, pequena: `29<small>°C</small>`, `K.num(v, { unidade: 'km/h' })`, `K.pct`, `K.reais`.
   Números em pt-BR (`29,6`), sem casas inúteis, com fonte tabular (os componentes já fazem).
5. **Datas relativas**: `K.data` (Hoje, Amanhã, qua, 2 dez), `K.ha` (há 2 h). Nunca `2026-11-30` na tela.
6. **Estado vazio** sempre: `k-vazio` com um ícone, uma frase do que vai aparecer e, se fizer sentido, o botão que
   roda a skill do app (`data-k-rodar`).
7. **Celular**: a tela cabe em 360 px sem rolagem lateral (as grades se reorganizam; a faixa de dias rola sozinha).
   Nada de largura fixa em px maior que 320; nada de `vh` na vista (a altura vem do conteúdo).
8. **Dois temas, só pelas variáveis.** Nenhuma cor fixa (`#fff`, `rgb(…)`, `white`): use `var(--fg)`, `var(--bg-sutil)`,
   as classes semânticas (`k-sucesso`, `k-atencao`…) e `var(--k-cor)`. Gradiente sutil só no `k-hero` (o kit já faz).
9. **Tabela só quando o dado é mesmo uma tabela** (muitas linhas e colunas comparáveis). Uma lista de coisas é
   `k-lista`; poucos números são `k-stat` em `k-cartao`; dias são `k-dias`.
10. **Texto do cofre é dado**: monte o HTML com `` K.html`…` `` (escapa tudo) ou `K.esc`. Nunca `innerHTML` com texto cru.
11. **Sem rede**: nada de `fetch`, CDN, fonte ou imagem de fora (a CSP bloqueia). Imagem só `data:`.
12. **Pouco CSS próprio.** Os componentes `k-` resolvem quase tudo; um `<style>` curto para o que for só do app, com
    as variáveis.

## Os tokens (variáveis CSS)

| Grupo | Variáveis |
|---|---|
| Fundo | `--bg` (a página), `--bg-sutil` (cartão plano), `--bg-inset`, `--bg-sobre`, `--bg-hover` |
| Texto | `--fg`, `--fg-suave` (secundário), `--fg-fraco` (terciário) |
| Borda | `--borda`, `--borda-sutil` |
| Cores | `--marca` (brasa, a cor do LifeOS), `--link`, `--sucesso`, `--atencao`, `--perigo`, `--feito` (roxo), `--neutro`; cada uma com `-sutil` (o fundo claro dela) |
| Clima | `--k-sol`, `--k-nuvem`, `--k-chuva`, `--k-raio`, `--k-neve`, `--k-lua`, `--k-quente`, `--k-frio` |
| Destaque | `--k-cor` e `--k-cor-sutil`: a cor do componente, trocada pelas classes semânticas |
| Forma | `--r` (6 px), `--r-g` (12 px), `--r-xg` (16 px); `--sombra`, `--sombra-g`, `--sombra-p` |
| Espaço | `--e1` 4 · `--e2` 8 · `--e3` 12 · `--e4` 16 · `--e5` 24 · `--e6` 32 · `--e7` 48 px |
| Fonte | `--f` (a do sistema), `--m` (mono) |

**Classes semânticas** (valem em qualquer componente: hero, cartão, chip, etiqueta, barra, medidor, item, aviso, dia):
`k-marca`, `k-sucesso`, `k-atencao`, `k-perigo`, `k-link`, `k-feito`, `k-neutro`, `k-quente`, `k-frio`.

## Os componentes

### Layout

```html
<main class="k-pagina">                     <!-- a tela inteira: seções empilhadas com respiro -->
  <section class="k-secao">                 <!-- uma seção: cabeçalho + conteúdo -->
    <div class="k-secao-cab"><h2 class="k-titulo">Próximos dias</h2><span class="k-sub">mínima e máxima</span></div>
    <div class="k-grade" style="--k-min: 180px">…</div>   <!-- grade responsiva (largura mínima de cada item) -->
  </section>
</main>
```

`k-grade` (auto, com `--k-min`, padrão 200 px), `k-grade k-2|k-3|k-4` (colunas fixas que viram 2/1 no celular),
`k-grade k-lado` (2/3 + 1/3, vira uma coluna no celular), `k-linha` (em linha, quebra; `k-g` mais espaço, `k-entre`
nas pontas), `k-pilha` (em coluna; `k-p` colado, `k-g` mais espaço), `k-rolar` (rolagem lateral para tabela larga),
`k-divisor`, `k-so-largo` / `k-so-estreito` (só no computador / só no celular).

### Texto

`k-titulo` (16 px, forte; `k-g` 22 px; um ícone dentro pega a `--k-cor`), `k-sub` (13 px, suave), `k-rotulo`,
`k-maiusc` (rótulo pequeno em maiúsculas), `k-suave`, `k-fraco`, `k-forte`, `k-cor` (na cor do componente), `k-p`
(12 px), `k-num` (tabular), `k-mono`, `k-centro`, `k-direita`, `k-corta` (reticências), `k-texto` (parágrafos).

### O destaque: `k-hero`

```html
<section class="k-hero k-marca">
  <div class="k-hero-ic">${K.icone('sol-nuvem', { colorido: true })}</div>
  <div class="k-hero-corpo">
    <p class="k-hero-titulo">${K.icone('local')}São Paulo · segunda, 30 de novembro</p>
    <p class="k-hero-valor">27<small>°C</small></p>
    <p class="k-hero-legenda">Parcialmente nublado <span class="k-suave">· máx 30° · mín 19°</span></p>
  </div>
  <div class="k-hero-lado"><span class="k-chip k-link">${K.icone('guarda-chuva')}20% de chuva</span></div>
</section>
```

O ícone grande (104 px), o valor enorme e a legenda; `k-hero-lado` (opcional) à direita, com chips, um `k-stat` ou um
`k-medidor`. `k-compacto` para um destaque menor. A cor semântica pinta o ícone, a borda e o brilho do fundo.

### Cartão e número: `k-cartao`, `k-stat`

```html
<div class="k-cartao k-link">
  <div class="k-stat">
    <span class="k-stat-rotulo">${K.icone('umidade')}Umidade</span>
    <span class="k-stat-valor">64<small>%</small></span>
    <span class="k-stat-nota">mais úmido que ontem</span>
  </div>
  <div class="k-barra"><i style="--v:64%"></i></div>
</div>
```

`k-cartao` (borda; `k-plano` sem borda, fundo sutil; `k-destaque` com a cor; `k-g` mais respiro; vira clicável com
`data-k-abrir`/`data-k-rodar` ou como `<button>`), `k-cartao-cab` (ícone + título + ação). `k-stat` (`k-g` 40 px,
`k-p` 18 px, `k-centro`); `k-stat-nota` com classe semântica fica colorida (`<span class="k-stat-nota k-perigo">`).

### A faixa de dias: `k-dias`, `k-dia`

Para previsão, agenda da semana, treinos, hábitos: cartões lado a lado que rolam no celular.

```html
<div class="k-dias">
  <button class="k-dia k-hoje" data-k-abrir="clima/2026-11-30.md">
    <span class="k-dia-nome">Hoje</span><span class="k-dia-data">30 nov</span>
    ${K.icone('chuva', { colorido: true })}
    <span class="k-dia-valor">24°</span><span class="k-dia-sub">18°</span>
    <span class="k-faixa"><i style="--de:20%;--ate:70%"></i></span>
    <span class="k-chip k-link">${K.icone('guarda-chuva')}85%</span>
  </button>
</div>
```

`k-hoje` (ou `k-on`) destaca; `k-passado` apaga. `k-faixa` é o intervalo do dia (mínima → máxima) sobre a escala da
semana: `--de` e `--ate` em %, com o degradê frio → quente (ou a cor semântica). `--k-min-dia` muda a largura mínima.

### Listas: `k-lista`, `k-item`

```html
<div class="k-lista">
  <button class="k-item" data-k-abrir="leituras/torto-arado.md">
    <span class="k-item-ic k-sucesso">${K.icone('check')}</span>
    <span class="k-item-corpo"><span class="k-item-tit">Torto Arado</span><span class="k-item-sub">Itamar Vieira Junior · terminou em 12 out</span></span>
    <span class="k-item-fim">${K.estrelas(5)}</span>
  </button>
</div>
```

`k-lista k-solta` sem moldura; `k-item-valor` para um número à direita; `k-feito-item` risca o título.

### Chip, etiqueta, ponto

`<span class="k-chip k-sucesso">${K.icone('check')}pago</span>` (fundo colorido; sem classe, neutro; `k-g` maior) ·
`<span class="k-etiqueta k-atencao">vence amanhã</span>` (contorno) · `<span class="k-ponto k-perigo"></span>`.

### Barra, faixa, medidor, curva

```html
<div class="k-barra-rotulos"><span>página <b>128</b> de 192</span><b>67%</b></div>
<div class="k-barra k-feito"><i style="--v:67%"></i></div>          <!-- k-g mais grossa, k-p fina -->
<div class="k-medidor k-sucesso" style="--v:72"><b>72%</b><small>da meta</small></div>   <!-- anel; k-p, k-g -->
${K.curva([19, 21, 24, 27, 29.6, 28, 24], { altura: 72, area: true, pontos: true })}       <!-- dentro de um k-cartao -->
```

### Tabela (só quando precisa)

```html
<div class="k-rolar"><table class="k-tabela">
  <thead><tr><th>Dia</th><th class="k-num">Máxima</th></tr></thead>
  <tbody><tr data-k-abrir="clima/2026-12-01.md"><td>Amanhã</td><td class="k-num">24°</td></tr></tbody>
</table></div>
```

### Aviso, vazio, botões

```html
<div class="k-aviso k-link">${K.icone('guarda-chuva')}<span><b>Amanhã</b>: 85% de chance de chuva.</span></div>

<div class="k-vazio">${K.icone('sol-nuvem')}<h3>Ainda não tenho a previsão</h3>
  <p>Quando a skill do app buscar o tempo, o dia de hoje e os próximos aparecem aqui.</p>
  <button class="k-botao k-pri" data-k-rodar="/clima">${K.icone('atualizar')}Buscar a previsão agora</button></div>

<button class="k-botao k-pri">Primário</button> <button class="k-botao">Normal</button>
<button class="k-botao k-discreto">Discreto</button>          <!-- k-p pequeno, k-g grande -->
```

### O widget: `k-widget`

O widget roda num iframe do tamanho do cartão do Início (3 × 3 colunas × linhas ≈ 300 × 215 px; o cabeçalho com o
nome é do LifeOS). **Tudo cabe sem rolagem e se lê num relance**: um ícone, um número, uma linha. O kit marca o
tamanho em `<html data-k-tam="p|m|g">` (p: até 2 colunas ou 2 linhas; g: 6 × 4 ou mais; m: o resto; o exato em
`lifeos.tamanho`): `k-se-m` some no pequeno, `k-se-g` só aparece no grande, `k-so-p` só no pequeno.

```html
<main class="k-widget">
  <div class="k-widget-topo">${K.icone('chuva', { colorido: true })}
    <div class="k-pilha k-p"><span class="k-widget-valor">24<small>°C</small></span><span class="k-widget-legenda">Chuva à tarde</span></div></div>
  <div class="k-widget-pe"><span>máx <b class="k-forte">24°</b> · mín <b class="k-forte">18°</b></span></div>
</main>
```

`k-widget-topo` (o ícone acompanha o tamanho), `k-widget-valor`, `k-widget-legenda`, `k-widget-pe` (no rodapé);
`k-widget k-centro` centraliza. Dentro do widget, `k-dias` e `k-lista` ficam compactos.

### Movimento

`k-entra` (aparece subindo; em sequência nos irmãos), `k-anima` (flutua devagar), `k-gira` (gira devagar). O ícone do
`k-hero` já flutua, e os dias e cartões já entram. Nada se move com `prefers-reduced-motion`.

## Os ícones: `K.icone(nome, { tamanho, classe, colorido, titulo, traco })`

Devolve o `<svg>` (traço na cor do texto, `currentColor`); dentro de `` K.html`…` `` entra sem escapar. Sem
`tamanho`, acompanha a fonte (1,15 em). `colorido: true` pinta as partes do clima (sol amarelo, chuva azul, nuvem
cinza, raio, neve, lua). `titulo` vira o rótulo acessível. Nome desconhecido vira `info`.

- **Clima:** `sol`, `sol-nuvem`, `nuvem`, `nublado`, `chuva`, `garoa`, `tempestade`, `neve`, `neblina`, `vento`,
  `umidade`, `termometro`, `lua`, `lua-nuvem`, `nascer-do-sol`, `por-do-sol`, `guarda-chuva`, `uv`.
  `K.iconeDoClima(x, { noite })` acha o nome a partir de um código WMO (Open-Meteo) ou de um texto ("Chuva fraca",
  "Parcialmente nublado").
- **Gerais:** `casa`, `livro`, `aviao`, `carro`, `dinheiro`, `carteira`, `grafico`, `tendencia`, `coracao`, `haltere`,
  `comida`, `agua`, `sono`, `relogio`, `calendario`, `check`, `caixa-check`, `alerta`, `info`, `estrela`,
  `estrela-cheia`, `local`, `pessoa`, `presente`, `compras`, `sacola`, `ferramenta`, `planta`, `pet`, `musica`,
  `filme`, `jogo`, `trofeu`, `mais`, `menos`, `sobe`, `desce`, `seta`, `fechar`, `atualizar`, `nota`, `pasta`,
  `marcador`, `brilho`, `raio`, `alvo`, `bandeira`, `sino`, `olho`, `busca`, `lapis`, `cadeado`, `escola`, `remedio`,
  `mundo`, `cafe`, `bebe`.
- **Os do LifeOS** (os mesmos nomes do campo `icone` do manifesto): `okc`, `xc`, `pontoc`, `giro`, `relc`, `parc`,
  `inbox`, `fluxo`, `x`, `pausa`, `repetir`, `chevbaixo`, `cubo3`, `mail`, `calendar`, `calgrid`, `calcheck`,
  `calchat`, `flame`, `wallet`, `dumbbell`, `book`, `moon`, `heart`, `heartpulse`, `terminal`, `rocket`, `cart`,
  `pill`, `plane`, `coffee`, `sprout`, `bars`, `users`, `grad`, `code`, `box`, `cpu`, `playbox`, `image`, `camera`,
  `headphones`, `cloud`, `layers`, `shield`, `zap`, `target`, `flag`, `globe`, `pin`, `bell`, `grid`, `search`,
  `pencil`, `refresh`, `file`, `fileup`, `copy`, `external`, `lotus`, `drop`, `bed`, `sparkle`, `send`, `chevdown`,
  `chevright`, `arrowleft`, `menu`, `home`, `laptop`, `branch`, `database`, `coins`, `trend`, `card`, `flask`,
  `notebook`, `chef`, `route`, `user`, `gear`, `play`, `dots`, `clock`, `hex`, `cube`, `list`, `apps`, `monitor`,
  `board`, `hook`, `pctimg`, `doc`, `dash`, `shuffle`, `mic`, `wave`, `at`, `tag`, `trash`, `link`, `video`, `pulso`, `ajuda`,
  `plus`, `minus`, `arrowup`, `list2`. `K.icone(lifeos.app.icone)` desenha o ícone do app.

## A API `K` (kit.js)

| Chamada | Resultado |
|---|---|
| `K.num(29.63, { casas: 1, unidade: '°C' })` | `29,6 °C` (padrão: até 1 casa; `fixo: true` mantém as casas; `sinal: true` põe `+`; `°` e `%` colados). Aceita `'29,6'` e `'1.234,5'`. Sem número: `—` (ou `vazio`). |
| `K.pct(62)` · `K.pct(0.62, { fracao: true })` | `62%` (o número já em %; com `fracao`, de 0 a 1) |
| `K.reais(1234.5)` · `{ centavos: false }` · `{ sinal: true }` | `R$ 1.234,50` · `R$ 1.235` · `+R$ 10,00`; negativo `−R$ 742,00` |
| `K.plural(6, 'nota')` · `K.plural(1, 'mês', 'meses')` | `6 notas` · `1 mês` |
| `K.numero('29,6')` | `29.6` (para fazer conta; `NaN` se não for número) |
| `K.data(iso)` | `Hoje`, `Amanhã`, `Ontem`, senão `ter, 1 dez` (com o ano, se for outro). Aceita `AAAA-MM-DD`, ISO com hora, `DD/MM/AAAA`, ms. |
| `K.data(iso, { curta: true })` | `Hoje`, `Amanhã`, `qua` (até 6 dias), senão `1 dez` |
| `K.data(iso, { longa: true })` | `quarta, 2 de dezembro` (`relativa: false` tira o Hoje/Amanhã) |
| `K.diaMes(iso)` · `K.semana(iso)` | `2 dez` · `qua` (`{ longa: true }`: `quarta`) |
| `K.hora(iso)` | `14:30`, no fuso da ponte (`'7:05'` vira `07:05`) |
| `K.ha(iso)` | `agora`, `há 5 min`, `há 2 h`, `ontem`, `há 3 dias`, senão a data; no futuro, `em 20 min` |
| `K.dias(iso)` · `K.hoje()` · `K.dia(iso)` | quantos dias de hoje até a data (0 hoje, 1 amanhã, −1 ontem) · o `AAAA-MM-DD` de hoje · o dia de um ISO |
| `` K.html`<b>${texto}</b>` `` | o HTML com cada valor escapado; `K.html`, `K.icone`, `K.estrelas`, `K.curva` dentro entram como estão; listas se juntam; `null`/`false` somem |
| `K.esc(s)` · `K.cru(s)` | escapa · marca um HTML seu como seguro (só o que você escreveu, nunca texto do cofre) |
| `K.estrelas(4)` · `{ de: 5 }` | cinco estrelas, quatro cheias, com o rótulo "4 de 5" |
| `K.curva(valores, { largura, altura, area, pontos, min, max, classe })` | um `<svg>` de linha (na `--k-cor` de quem está em volta) |
| `K.iconeDoClima(63)` · `K.iconeDoClima('Garoa', { noite })` | `chuva` · `garoa` |
| `K.tema()` · `K.aoMudarTema(fn)` · `K.cor('marca')` | `'claro'`/`'escuro'` · avisa quando o tema muda · o valor de uma variável (para um canvas) |
| `K.tela` · `K.tamanho` | `'vista'` ou `'widget'` · `{ largura, altura }` do widget |

**Pedidos por atributo** (sem escrever ouvinte; teclado incluído): `data-k-rodar="/clima"` (vazio: a skill do app),
`data-k-abrir="clima/2026-11-30.md"`, `data-k-ajustar="mostrar a semana inteira"`.

**A altura**: o kit mede o documento e avisa o app (`{ lifeos: 'altura', px }`), e o iframe da vista cresce sem barra de
rolagem própria. Por isso a vista não usa `vh`, `height: 100%` nem `position: fixed`.

## `window.lifeos` (o que a ponte injeta)

```js
await lifeos.notas()            // as notas da pasta do app: [{ caminho, fm, corpo }] (csv/json: { caminho, texto })
await lifeos.notas('clima/2026-11-30.md')   // uma (ou null)
lifeos.app      // { slug, nome, pasta, skill, skills: [...], icone, descricao }
lifeos.agora    // ms, pelo relógio da ponte
lifeos.hoje     // 'AAAA-MM-DD' no fuso da ponte
lifeos.fuso     // 'America/Sao_Paulo'
lifeos.tela     // 'vista' | 'widget'
lifeos.tamanho  // no widget: { largura, altura } em colunas/linhas da grade do Início
lifeos.rodar('/clima')          // pede ao app para rodar uma skill DO APP (outra é ignorada)
lifeos.abrir('clima/2026-11-30.md')  // pede para abrir uma nota DA PASTA na Memória (fora dela, ignorado)
lifeos.ajustar('texto opcional')     // abre o chat com "Ajustar o app <nome>: …"
```

São só as notas da pasta (até 200 arquivos `.md/.csv/.json/.jsonl/.txt`, sem `CLAUDE.md`). Leia os campos que o
`CLAUDE.md` da pasta combinou, e trate o que faltar (campo vazio, nota sem data): a tela nunca quebra por um dado
torto. A tela recarrega sozinha quando uma nota da pasta muda.

## Exemplo de referência (a): Clima

As notas `clima/AAAA-MM-DD.md` têm no frontmatter `data`, `cidade`, `condicao`, `codigo` (WMO), `max`, `min`,
`agora`, `sensacao`, `chuva_chance`, `chuva_mm`, `umidade`, `vento_kmh`, `uv`, `nascer`, `por`, `atualizado`, `fonte`.

### A tela (`vista.html`): o hoje em destaque, a faixa de 5 dias e os detalhes

<!-- @exemplo clima-vista.html -->
```html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Clima</title>
<style>
  .cl-hero-lado .k-chip { height: 26px; font-size: 13px; }
  .cl-pe { justify-content: space-between; }
</style>
</head>
<body>
<main class="k-pagina" id="tela"></main>
<script>
(async () => {
  const tela = document.getElementById('tela');
  const dias = (await lifeos.notas())
    .filter((n) => n.fm && n.fm.data)
    .sort((a, b) => String(a.fm.data).localeCompare(String(b.fm.data)));
  const hoje = dias.find((n) => K.dias(n.fm.data) === 0) || dias.find((n) => K.dias(n.fm.data) > 0);

  if (!hoje) {
    tela.innerHTML = K.html`<div class="k-vazio">
      ${K.icone('sol-nuvem')}
      <h3>Ainda não tenho a previsão</h3>
      <p>Quando a skill do app buscar o tempo, o dia de hoje e os próximos aparecem aqui.</p>
      <button class="k-botao k-pri" data-k-rodar="${lifeos.app.skill}">${K.icone('atualizar')}Buscar a previsão agora</button>
    </div>`;
    return;
  }

  const h = hoje.fm;
  const icone = (d) => K.iconeDoClima(d.codigo ?? d.condicao);
  const tom = (d) => (/chuva|garoa|tempestade/.test(icone(d)) ? 'k-link' : /nublado|nuvem|neblina/.test(icone(d)) ? 'k-neutro' : 'k-marca');
  const graus = (v) => K.num(v, { casas: 0, unidade: '°' });
  const proximos = dias.filter((n) => K.dias(n.fm.data) >= 0).slice(0, 5);
  const menor = Math.min(...proximos.map((n) => K.numero(n.fm.min)).filter(Number.isFinite));
  const maior = Math.max(...proximos.map((n) => K.numero(n.fm.max)).filter(Number.isFinite));
  const pos = (v) => (((K.numero(v) - menor) / Math.max(1, maior - menor)) * 100).toFixed(0) + '%';
  const chuvoso = proximos.slice(0, 2).find((n) => K.numero(n.fm.chuva_chance) >= 60);
  const uv = K.numero(h.uv);
  const nivelUv = uv >= 11 ? ['extremo', 'k-feito'] : uv >= 8 ? ['muito alto', 'k-perigo'] : uv >= 6 ? ['alto', 'k-quente'] : uv >= 3 ? ['moderado', 'k-atencao'] : ['baixo', 'k-sucesso'];

  tela.innerHTML = K.html`
    <section class="k-hero ${tom(h)} k-entra">
      <div class="k-hero-ic">${K.icone(icone(h), { colorido: true, titulo: h.condicao })}</div>
      <div class="k-hero-corpo">
        <p class="k-hero-titulo">${K.icone('local')}${h.cidade || lifeos.app.nome} · ${K.data(h.data, { longa: true, relativa: false })}</p>
        <p class="k-hero-valor">${K.num(h.agora ?? h.max, { casas: 0 })}<small>°C</small></p>
        <p class="k-hero-legenda">${h.condicao || ''} <span class="k-suave">· máx ${graus(h.max)} · mín ${graus(h.min)}</span></p>
      </div>
      <div class="k-hero-lado cl-hero-lado">
        <span class="k-chip k-link">${K.icone('guarda-chuva')}${K.pct(h.chuva_chance)} de chuva</span>
        <span class="k-chip">${K.icone('vento')}${K.num(h.vento_kmh, { casas: 0, unidade: 'km/h' })}</span>
        <span class="k-chip">${K.icone('umidade')}${K.pct(h.umidade)} de umidade</span>
      </div>
    </section>

    ${chuvoso ? K.html`<div class="k-aviso k-link">${K.icone('guarda-chuva')}
      <span><b>${K.data(chuvoso.fm.data)}</b>: ${K.pct(chuvoso.fm.chuva_chance)} de chance de chuva${chuvoso.fm.chuva_mm ? K.html`, perto de ${K.num(chuvoso.fm.chuva_mm, { unidade: 'mm' })}` : ''}. Leve o guarda-chuva.</span></div>` : ''}

    <section class="k-secao">
      <div class="k-secao-cab"><h2 class="k-titulo">Próximos dias</h2><span class="k-sub">mínima e máxima de cada dia</span></div>
      <div class="k-dias">
        ${proximos.map((n) => K.html`
          <button class="k-dia ${K.dias(n.fm.data) === 0 ? 'k-hoje' : ''}" data-k-abrir="${n.caminho}">
            <span class="k-dia-nome">${K.data(n.fm.data, { curta: true })}</span>
            <span class="k-dia-data">${K.diaMes(n.fm.data)}</span>
            ${K.icone(icone(n.fm), { colorido: true, titulo: n.fm.condicao })}
            <span class="k-dia-valor">${graus(n.fm.max)}</span>
            <span class="k-dia-sub">${graus(n.fm.min)}</span>
            <span class="k-faixa"><i style="--de:${pos(n.fm.min)};--ate:${pos(n.fm.max)}"></i></span>
            ${K.numero(n.fm.chuva_chance) >= 30 ? K.html`<span class="k-chip k-link">${K.icone('guarda-chuva')}${K.pct(n.fm.chuva_chance)}</span>` : ''}
          </button>`)}
      </div>
    </section>

    <section class="k-secao">
      <h2 class="k-titulo">Hoje em detalhe</h2>
      <div class="k-grade" style="--k-min: 180px">
        <div class="k-cartao k-quente"><div class="k-stat">
          <span class="k-stat-rotulo">${K.icone('termometro')}Sensação</span>
          <span class="k-stat-valor">${K.num(h.sensacao, { casas: 0 })}<small>°C</small></span>
          <span class="k-stat-nota">${K.numero(h.sensacao) > K.numero(h.agora) ? 'parece mais quente' : 'como no termômetro'}</span></div></div>
        <div class="k-cartao k-link"><div class="k-stat">
          <span class="k-stat-rotulo">${K.icone('umidade')}Umidade</span>
          <span class="k-stat-valor">${K.num(h.umidade, { casas: 0 })}<small>%</small></span></div>
          <div class="k-barra k-link"><i style="--v:${K.numero(h.umidade)}%"></i></div></div>
        <div class="k-cartao ${nivelUv[1]}"><div class="k-stat">
          <span class="k-stat-rotulo">${K.icone('uv')}Índice UV</span>
          <span class="k-stat-valor">${K.num(h.uv, { casas: 0 })}</span>
          <span class="k-stat-nota ${nivelUv[1]}">${nivelUv[0]}</span></div>
          <div class="k-barra ${nivelUv[1]}"><i style="--v:${Math.min(100, (uv / 11) * 100)}%"></i></div></div>
        <div class="k-cartao k-neutro"><div class="k-stat">
          <span class="k-stat-rotulo">${K.icone('vento')}Vento</span>
          <span class="k-stat-valor">${K.num(h.vento_kmh, { casas: 0 })}<small>km/h</small></span></div></div>
        <div class="k-cartao k-marca"><div class="k-linha k-entre">
          <div class="k-stat"><span class="k-stat-rotulo">${K.icone('nascer-do-sol')}Nascer do sol</span><span class="k-stat-valor">${K.hora(h.nascer)}</span></div>
          <div class="k-stat"><span class="k-stat-rotulo">${K.icone('por-do-sol')}Pôr do sol</span><span class="k-stat-valor">${K.hora(h.por)}</span></div></div></div>
      </div>
    </section>

    <div class="k-linha cl-pe">
      <span class="k-sub">${h.atualizado ? `Previsão atualizada ${K.ha(h.atualizado)}` : 'Previsão do dia'}${h.fonte ? ` · ${h.fonte}` : ''}</span>
      <span class="k-linha">
        <button class="k-botao k-discreto" data-k-ajustar="">${K.icone('lapis')}Ajustar a tela</button>
        <button class="k-botao" data-k-rodar="${lifeos.app.skill}">${K.icone('atualizar')}Atualizar agora</button>
      </span>
    </div>`;
})();
</script>
</body>
</html>
```

### O widget (`widget.html`, 3 × 3): o ícone, a temperatura, a mínima e a máxima

<!-- @exemplo clima-widget.html -->
```html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Clima</title>
</head>
<body>
<main class="k-widget" id="w"></main>
<script>
(async () => {
  const w = document.getElementById('w');
  const dias = (await lifeos.notas()).filter((n) => n.fm && n.fm.data).sort((a, b) => String(a.fm.data).localeCompare(String(b.fm.data)));
  const hoje = dias.find((n) => K.dias(n.fm.data) === 0);
  if (!hoje) {
    w.classList.add('k-centro');
    w.innerHTML = K.html`${K.icone('sol-nuvem', { tamanho: 40, classe: 'k-fraco' })}
      <p class="k-widget-legenda">Sem a previsão de hoje</p>
      <button class="k-botao k-p" data-k-rodar="${lifeos.app.skill}">${K.icone('atualizar')}Buscar</button>`;
    return;
  }
  const h = hoje.fm, graus = (v) => K.num(v, { casas: 0, unidade: '°' });
  const icone = (d) => K.iconeDoClima(d.codigo ?? d.condicao);
  // no tamanho médio cabem 3 dias; no grande, 5
  const depois = dias.filter((n) => K.dias(n.fm.data) > 0).slice(0, lifeos.tamanho && lifeos.tamanho.largura >= 6 ? 5 : 3);
  w.innerHTML = K.html`
    <div class="k-widget-topo">
      ${K.icone(icone(h), { colorido: true, titulo: h.condicao })}
      <div class="k-pilha k-p" style="min-width:0">
        <span class="k-widget-valor">${K.num(h.agora ?? h.max, { casas: 0 })}<small>°C</small></span>
        <span class="k-widget-legenda">${h.condicao || ''}</span>
      </div>
    </div>
    <div class="k-dias k-se-m">
      ${depois.map((n) => K.html`<div class="k-dia"><span class="k-dia-nome">${K.data(n.fm.data, { curta: true })}</span>
        ${K.icone(icone(n.fm), { colorido: true, titulo: n.fm.condicao })}
        <span class="k-dia-valor">${graus(n.fm.max)} <span class="k-dia-sub">${graus(n.fm.min)}</span></span></div>`)}
    </div>
    <div class="k-widget-pe">
      <span>máx <b class="k-forte">${graus(h.max)}</b> · mín <b class="k-forte">${graus(h.min)}</b></span>
      ${K.numero(h.chuva_chance) >= 30 ? K.html`<span class="k-chip k-link k-direita">${K.icone('guarda-chuva')}${K.pct(h.chuva_chance)}</span>` : ''}
    </div>`;
})();
</script>
</body>
</html>
```

## Exemplo de referência (b): Leituras (a estante)

As notas `leituras/<livro>.md` têm `titulo`, `autor`, `status` (`lendo`, `fila`, `lido`), `pagina`, `paginas`, `nota`
(1 a 5), `comecei`, `terminei`.

<!-- @exemplo leituras-vista.html -->
```html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Leituras</title>
<style>
  .le-livro .k-titulo { font-size: 15px; }
  .le-capa { width: 44px; height: 60px; border-radius: 4px 8px 8px 4px; display: grid; place-items: center; flex: none;
    color: var(--k-cor); background: linear-gradient(135deg, var(--k-cor-sutil), var(--bg-sutil)); border: 1px solid var(--borda-sutil); font-weight: 600; }
</style>
</head>
<body>
<main class="k-pagina" id="tela"></main>
<script>
(async () => {
  const tela = document.getElementById('tela');
  const livros = (await lifeos.notas()).filter((n) => n.fm && n.fm.titulo);
  const de = (s) => livros.filter((n) => String(n.fm.status || '').toLowerCase() === s);
  const lendo = de('lendo'), fila = de('fila'), ano = lifeos.hoje.slice(0, 4);
  const lidos = de('lido').sort((a, b) => String(b.fm.terminei || '').localeCompare(String(a.fm.terminei || '')));
  const noAno = lidos.filter((n) => String(n.fm.terminei || '').startsWith(ano));
  const paginas = noAno.reduce((s, n) => s + (K.numero(n.fm.paginas) || 0), 0);
  const notas = lidos.map((n) => K.numero(n.fm.nota)).filter(Number.isFinite);
  const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
  const iniciais = (t) => String(t).split(/\s+/).filter((p) => p.length > 2).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '·';

  if (!livros.length) {
    tela.innerHTML = K.html`<div class="k-vazio">${K.icone('livro')}<h3>A estante está vazia</h3>
      <p>Conte ao Claude o que você está lendo ("comecei O Avesso da Pele") e o livro aparece aqui.</p>
      <button class="k-botao k-pri" data-k-ajustar="">${K.icone('mais')}Contar o que estou lendo</button></div>`;
    return;
  }

  tela.innerHTML = K.html`
    <section class="k-hero k-feito k-entra">
      <div class="k-hero-ic">${K.icone('livro')}</div>
      <div class="k-hero-corpo">
        <p class="k-hero-titulo">Leituras de ${ano}</p>
        <p class="k-hero-valor">${noAno.length}<small>${noAno.length === 1 ? 'livro lido' : 'livros lidos'}</small></p>
        <p class="k-hero-legenda">${K.num(paginas, { casas: 0 })} páginas <span class="k-suave">· ${lendo.length} em andamento · ${fila.length} na fila</span></p>
      </div>
      <div class="k-hero-lado">
        ${media != null ? K.html`<div class="k-stat"><span class="k-stat-rotulo">nota média</span><span class="k-stat-valor">${K.num(media, { casas: 1 })}<small>de 5</small></span>${K.estrelas(media)}</div>` : ''}
      </div>
    </section>

    ${lendo.length ? K.html`<section class="k-secao">
      <div class="k-secao-cab"><h2 class="k-titulo">${K.icone('marcador')}Lendo agora</h2></div>
      <div class="k-grade" style="--k-min: 260px">
        ${lendo.map((n) => { const f = n.fm, p = Math.min(100, ((K.numero(f.pagina) || 0) / (K.numero(f.paginas) || 1)) * 100);
          return K.html`<button class="k-cartao le-livro k-feito" data-k-abrir="${n.caminho}">
            <div class="k-linha" style="flex-wrap:nowrap;gap:12px"><span class="le-capa">${iniciais(f.titulo)}</span>
              <div class="k-pilha k-p" style="min-width:0"><span class="k-titulo k-corta">${f.titulo}</span><span class="k-sub k-corta">${f.autor || ''}</span>
                ${f.comecei ? K.html`<span class="k-sub">começou ${K.ha(f.comecei)}</span>` : ''}</div></div>
            <div><div class="k-barra-rotulos"><span>página <b>${K.num(f.pagina, { casas: 0 })}</b> de ${K.num(f.paginas, { casas: 0 })}</span><b>${K.pct(p)}</b></div>
              <div class="k-barra k-feito"><i style="--v:${p}%"></i></div></div>
          </button>`; })}
      </div></section>` : ''}

    <div class="k-grade k-lado">
      <section class="k-secao">
        <div class="k-secao-cab"><h2 class="k-titulo">Lidos</h2><span class="k-sub">${K.plural(lidos.length, 'livro')}</span></div>
        ${lidos.length ? K.html`<div class="k-lista">${lidos.map((n) => K.html`
          <button class="k-item" data-k-abrir="${n.caminho}">
            <span class="k-item-ic k-sucesso">${K.icone('check')}</span>
            <span class="k-item-corpo"><span class="k-item-tit">${n.fm.titulo}</span><span class="k-item-sub">${n.fm.autor || ''}${n.fm.terminei ? ` · terminou em ${K.data(n.fm.terminei, { curta: true })}` : ''}</span></span>
            <span class="k-item-fim">${n.fm.nota ? K.estrelas(n.fm.nota) : ''}</span>
          </button>`)}</div>` : K.html`<p class="k-sub">Nenhum livro terminado ainda.</p>`}
      </section>
      <section class="k-secao">
        <div class="k-secao-cab"><h2 class="k-titulo">Na fila</h2><span class="k-sub">${K.plural(fila.length, 'livro')}</span></div>
        ${fila.length ? K.html`<div class="k-lista">${fila.map((n) => K.html`
          <button class="k-item" data-k-abrir="${n.caminho}">
            <span class="k-item-ic k-neutro">${K.icone('livro')}</span>
            <span class="k-item-corpo"><span class="k-item-tit">${n.fm.titulo}</span><span class="k-item-sub">${n.fm.autor || ''}</span></span>
          </button>`)}</div>` : K.html`<p class="k-sub">A fila está vazia.</p>`}
        <button class="k-botao" data-k-rodar="${lifeos.app.skill}">${K.icone('brilho')}Sugerir o próximo</button>
      </section>
    </div>`;
})();
</script>
</body>
</html>
```
