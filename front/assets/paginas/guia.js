// Guia de estilo (#/guia, link em Configurações › Aparência): os tokens do kit @lifeos/ui (ui/src/tokens.css, que o
// ds.css importa) nos dois temas, a tipografia, os espaços, os raios e as sombras; e, embaixo, os componentes React
// vivos, pelo build de demonstração do kit (ui/dist/guia), servido pela ponte na origem isolada em /apps/_kit/guia/ e
// mostrado num iframe que recebe o tema por postMessage, como um app faria. Os valores saem das variáveis CSS na hora:
// nada de cor escrita aqui. O catálogo de nomes e usos espelha `gruposDeTokens` de ui/src/tokens.ts (um teste confere).
import { origemDosArtefatos } from '../dados/artefatos.js';

export const GRUPOS = [
  ['Fundos', [['bg', 'A página e o fundo das caixas.'], ['bg-sutil', 'Cabeçalhos de caixa e botões.'], ['bg-inset', 'O cabeçalho global e os registros.'], ['bg-sobre', 'O que flutua: menus, janelas, avisos, o chat.'], ['bg-hover', 'Ao passar o mouse.']]],
  ['Bordas', [['borda', 'Contornos de caixas, campos e botões.'], ['borda-sutil', 'Divisórias dentro de uma caixa.']]],
  ['Texto', [['fg', 'O texto principal.'], ['fg-suave', 'O texto secundário: meta, legendas.'], ['fg-fraco', 'O apagado: dicas, ícones de fundo.']]],
  ['Marca (brasa)', [['marca', 'A ação principal, a aba acesa, o que pede você.'], ['marca-fg', 'O texto sobre a marca.'], ['marca-sutil', 'O fundo de um item selecionado.'], ['marca-borda', 'A borda de um rótulo da marca.']]],
  ['Link', [['link', 'Links e o contorno do foco.']]],
  ['Semânticas', [['sucesso', 'Deu certo, confirmar.'], ['sucesso-sutil', 'O fundo de um sucesso.'], ['atencao', 'Precisa de olho, está perto do limite.'], ['atencao-sutil', 'O fundo de uma atenção.'], ['perigo', 'Erro e ação destrutiva.'], ['perigo-sutil', 'O fundo de um erro.'], ['feito', 'Esperando você, ou concluído com decisão (roxo).'], ['feito-sutil', 'O fundo do roxo.'], ['neutro', 'Sem estado: pausado, desligado.'], ['neutro-sutil', 'O fundo de contadores e do código.']]],
  ['Mapa de calor', [['heat0', 'Nenhum registro.'], ['heat1', 'Pouco.'], ['heat2', 'Médio.'], ['heat3', 'Muito.'], ['heat4', 'O máximo.']]],
];
const SOMBRAS = [['sombra', 'Menus e avisos.'], ['sombra-g', 'Janelas e o chat.']];
const TIPOS = [
  ['--t-pag', '24 px · 400', 'O título da página', 'font-size:var(--t-pag);font-weight:400;line-height:1.25'],
  ['--t-tit', '20 px · 600', 'O título de um estado vazio, de uma seção grande', 'font-size:var(--t-tit);font-weight:600'],
  ['--t-sub', '16 px · 600', 'O subtítulo, o título de um item da lista', 'font-size:var(--t-sub);font-weight:600'],
  ['--t', '14 px · 400 · 1.5', 'O texto de tudo (o corpo)', 'font-size:var(--t)'],
  ['--t-p', '12 px · 400', 'A meta, as legendas, os rótulos', 'font-size:var(--t-p);color:var(--fg-suave)'],
  ['--m', '12 px · monoespaçada', 'Código, horários em grade, atalhos', 'font-family:var(--m);font-size:12px'],
];
const ESPACOS = ['e-1', 'e-2', 'e-3', 'e-4', 'e-5', 'e-6', 'e-7'];
const RAIOS = [['r', 'Botões, campos, caixas, cartões.'], ['r-g', 'Janelas, menus, o chat.']];

const tema = () => document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro';
const valor = (nome) => getComputedStyle(document.documentElement).getPropertyValue(`--${nome}`).trim();

function render(el, app) {
  const { esc, svg } = app;
  const origem = origemDosArtefatos();
  const urlKit = origem ? `${origem}/apps/_kit/guia/?tema=${tema()}` : null;

  const amostra = ([nome, uso]) => `<li class="guia-cor">
      <span class="guia-chips" aria-hidden="true"><i data-tema="escuro" style="background:var(--${nome})"></i><i data-tema="claro" style="background:var(--${nome})"></i></span>
      <span class="guia-cor-txt"><code>--${nome}</code><span class="guia-valor mono" data-valor="${nome}">${esc(valor(nome))}</span><span class="p suave">${esc(uso)}</span></span></li>`;
  const sec = (id, titulo, sub, corpo) => `<section class="guia-sec" id="guia-${id}" data-tour="guia.${id}"><h2 class="sub">${titulo}</h2>${sub ? `<p class="suave guia-intro">${sub}</p>` : ''}${corpo}</section>`;
  const temaSeg = () => `<div class="seg" id="guia-tema" data-tour="guia.tema" role="group" aria-label="Tema">${[['escuro', 'Escuro', 'moon'], ['claro', 'Claro', 'sol']].map(([k, n, ic]) => `<button class="${tema() === k ? 'on' : ''}" data-tema-k="${k}" aria-pressed="${tema() === k}">${svg(ic)}${n}</button>`).join('')}</div>`;

  el.innerHTML = `<div class="titulo-pag"><div><h1>Guia de estilo</h1><p class="suave guia-intro">As cores, as fontes e os componentes do LifeOS, os mesmos que os apps usam pelo kit <code>@lifeos/ui</code>. Cada cor tem duas amostras: o tema escuro e o claro.</p></div>
      <div class="acoes">${temaSeg()}</div></div>
    <nav class="guia-indice" aria-label="Seções do guia">${[['cores', 'Cores'], ['tipografia', 'Tipografia'], ['espacos', 'Espaços'], ['raios', 'Raios'], ['sombras', 'Sombras'], ['componentes', 'Componentes']].map(([id, n]) => `<a href="#/guia" data-ir="guia-${id}">${n}</a>`).join('')}</nav>
    <div class="pilha g">
    ${sec('cores', 'Cores', 'Use sempre a variável (<code>var(--marca)</code>), nunca o valor: é o que faz o tema trocar sozinho. O valor mostrado é o do tema atual.',
      GRUPOS.map(([g, lista]) => `<div class="guia-grupo"><h3 class="sec-tit">${g}</h3><ul class="guia-cores">${lista.map(amostra).join('')}</ul></div>`).join(''))}
    ${sec('tipografia', 'Tipografia', `A fonte do sistema (<code>--f</code>) em tudo, a monoespaçada (<code>--m</code>) só para código e números em grade. Base de 14 px com entrelinha 1.5.`,
      `<ul class="caixa guia-tipos">${TIPOS.map(([v, medida, uso, estilo]) => `<li class="item"><span class="corpo"><span style="${estilo}">A vida em ordem, sem pressa</span><span class="meta"><code>${v}</code><span>${medida}</span><span>${uso}</span></span></span></li>`).join('')}</ul>`)}
    ${sec('espacos', 'Espaços', 'Uma escala só, de 4 em 4 até 16 e depois 24, 32, 48. Vão de 8 px entre controles, 16 px dentro das caixas, 24 px entre blocos.',
      `<ul class="guia-espacos">${ESPACOS.map((e) => `<li><code>--${e}</code><span class="mono suave" data-valor="${e}">${esc(valor(e))}</span><i style="width:var(--${e})"></i></li>`).join('')}</ul>`)}
    ${sec('raios', 'Raios', '', `<div class="guia-caixas">${RAIOS.map(([r, uso]) => `<div class="guia-raio" style="border-radius:var(--${r})"><code>--${r}</code><span class="mono suave" data-valor="${r}">${esc(valor(r))}</span><span class="p suave">${uso}</span></div>`).join('')}</div>`)}
    ${sec('sombras', 'Sombras', 'Só no que flutua sobre a página, sempre sobre <code>--bg-sobre</code>.', `<div class="guia-caixas">${SOMBRAS.map(([s, uso]) => `<div class="guia-sombra" style="box-shadow:var(--${s})"><code>--${s}</code><span class="p suave">${uso}</span></div>`).join('')}</div>`)}
    ${sec('componentes', 'Componentes', 'Os componentes React do kit, vivos: clique nos botões, abra a janela, troque de aba. É o mesmo kit que os apps novos recebem.',
      urlKit ? `<div class="guia-kit-moldura"><iframe class="guia-kit-frame" sandbox="allow-scripts allow-same-origin" src="${esc(urlKit)}" title="Os componentes do kit @lifeos/ui" referrerpolicy="no-referrer"></iframe></div>
        <p class="p suave">Também em <a href="${esc(urlKit)}" target="_blank" rel="noopener">${esc(`${origem}/apps/_kit/guia/`)}</a>.</p>`
        : `<div class="caixa"><div class="vazio">${svg('apps')}<h3>Os componentes aparecem com a ponte</h3><p>Eles vêm do kit servido pela ponte do LifeOS. Abra o LifeOS por <code>npm start</code> para vê-los aqui.</p></div></div>`)}
    </div>`;

  // o tema mudou (aqui, no topo ou no menu): os valores e o seletor se atualizam, e o iframe do kit recebe o tema
  const atualizar = () => {
    el.querySelectorAll('[data-valor]').forEach((s) => { s.textContent = valor(s.dataset.valor); });
    const seg = el.querySelector('#guia-tema');
    if (seg) seg.outerHTML = temaSeg();
    const f = el.querySelector('.guia-kit-frame');
    try { if (f?.contentWindow && origem) f.contentWindow.postMessage({ tipo: 'tema', tema: tema() }, origem); } catch { /* ainda carregando */ }
  };
  const mo = new MutationObserver(atualizar);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
  el.querySelector('.guia-kit-frame')?.addEventListener('load', atualizar);

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tema-k]');
    if (b) { app.definirTema(b.dataset.temaK); return; }
    const ir = e.target.closest('[data-ir]');
    if (ir) { e.preventDefault(); document.getElementById(ir.dataset.ir)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  return () => mo.disconnect();
}

const tour = {
  nome: 'Guia de estilo',
  resumo: 'As cores, as fontes, os espaços, os raios, as sombras e os componentes do LifeOS, nos dois temas. É o mesmo kit (@lifeos/ui) que os apps novos usam: o que aparece aqui é o que eles herdam.',
  regioes: [
    { sel: '[data-tour="guia.tema"]', titulo: 'Trocar o tema', tipo: ['A'], voce: 'Clica em Escuro ou Claro: o guia inteiro troca, inclusive os componentes do fim. É o mesmo tema do botão de sol e lua do cabeçalho.', claude: 'Nada: é só o front.' },
    { sel: '[data-tour="guia.cores"]', titulo: 'Cores', tipo: ['A'], voce: 'Vê cada cor com o nome da variável, o valor no tema atual e para que serve. As duas amostras de cada cor são o tema escuro e o claro.', claude: 'Usa só estas variáveis nos apps que constrói: nunca uma cor escrita à mão.', como: '`ui/src/tokens.css`, importado pelo `ds.css`' },
    { sel: '[data-tour="guia.tipografia"]', titulo: 'Tipografia', tipo: ['A'], voce: 'Vê a escala de tamanhos e onde cada um entra.', claude: 'Segue a escala nos apps.' },
    { sel: '[data-tour="guia.espacos"]', titulo: 'Espaços', tipo: ['A'], voce: 'Vê a escala de espaços (de 4 a 48 px).', claude: 'Segue a escala nos apps.' },
    { sel: '[data-tour="guia.raios"]', titulo: 'Raios', tipo: ['A'], voce: 'Vê os dois raios de canto: 6 px e 12 px.', claude: 'Segue os raios nos apps.' },
    { sel: '[data-tour="guia.sombras"]', titulo: 'Sombras', tipo: ['A'], voce: 'Vê as duas sombras do que flutua (menus, avisos, janelas).', claude: 'Segue as sombras nos apps.' },
    { sel: '[data-tour="guia.componentes"]', titulo: 'Componentes', tipo: ['A'], voce: 'Usa os componentes de verdade: botões, campos, lista, tabela, abas, a janela, os avisos e os estados Vazio, Carregando e Erro, cada um com quando usar.', claude: 'Monta as telas dos apps com estes componentes.', como: 'o build de demonstração do kit (`ui/dist/guia`), servido pela ponte em `/apps/_kit/guia/` na origem isolada' },
  ],
};

export const paginas = [
  { rota: 'guia', area: 'config', titulo: 'Guia de estilo', render, tour },
];
