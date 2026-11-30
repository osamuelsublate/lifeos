/* A vitrine do kit: desenha cada componente com dados falsos (vitrine-lifeos.js). Serve para conferir o kit de olho e
   para os testes (tests/e2e/apps-vista.spec.ts). */
(async function () {
  var el = document.getElementById('vitrine');
  var dias = (await lifeos.notas()).sort(function (a, b) { return a.fm.data.localeCompare(b.fm.data); });
  var h = dias[0].fm;
  var bloco = function (titulo, classes, corpo, id) {
    return K.html`<section class="vt-bloco" id="${id || ''}"><header><h2>${titulo}</h2>${classes.map(function (c) { return K.html`<code>${c}</code>`; })}</header>${corpo}</section>`;
  };
  var graus = function (v) { return K.num(v, { casas: 0, unidade: '°' }); };
  var menor = Math.min.apply(null, dias.map(function (n) { return n.fm.min; })), maior = Math.max.apply(null, dias.map(function (n) { return n.fm.max; }));
  var pos = function (v) { return Math.round(((v - menor) / (maior - menor)) * 100) + '%'; };

  var api = [
    ["K.num(29.63, { casas: 1, unidade: '°C' })", K.num(29.63, { casas: 1, unidade: '°C' })],
    ["K.num('1.234,5')", K.num('1.234,5')],
    ["K.num(-0.04, { casas: 1 })", K.num(-0.04, { casas: 1 })],
    ['K.pct(62)', K.pct(62)],
    ['K.pct(0.973, { fracao: true, casas: 1 })', K.pct(0.973, { fracao: true, casas: 1 })],
    ['K.reais(1234.5)', K.reais(1234.5)],
    ['K.reais(-742, { centavos: false })', K.reais(-742, { centavos: false })],
    ["K.plural(1, 'nota')", K.plural(1, 'nota')],
    ["K.plural(6, 'nota')", K.plural(6, 'nota')],
    ["K.data('" + lifeos.hoje + "')", K.data(lifeos.hoje)],
    ["K.data('" + dias[1].fm.data + "')", K.data(dias[1].fm.data)],
    ["K.data('" + dias[2].fm.data + "')", K.data(dias[2].fm.data)],
    ["K.data('" + dias[2].fm.data + "', { curta: true })", K.data(dias[2].fm.data, { curta: true })],
    ["K.data('" + dias[2].fm.data + "', { longa: true })", K.data(dias[2].fm.data, { longa: true })],
    ["K.diaMes('" + dias[2].fm.data + "')", K.diaMes(dias[2].fm.data)],
    ["K.hora('2026-11-30T14:30:00-03:00')", K.hora('2026-11-30T14:30:00-03:00')],
    ["K.ha('2026-11-30T07:00:00-03:00')", K.ha('2026-11-30T07:00:00-03:00')],
    ["K.iconeDoClima(63)", K.iconeDoClima(63)],
    ["K.iconeDoClima('Parcialmente nublado', { noite: true })", K.iconeDoClima('Parcialmente nublado', { noite: true })],
    ["K.html`<b>${'<script>'}</b>`", String(K.html`<b>${'<script>'}</b>`)],
  ];

  el.innerHTML = K.html`
    ${bloco('O destaque', ['k-hero', 'k-hero-ic', 'k-hero-valor', 'k-hero-legenda', 'k-hero-lado'], K.html`
      <section class="k-hero k-marca" id="vt-hero">
        <div class="k-hero-ic">${K.icone(K.iconeDoClima(h.codigo), { colorido: true })}</div>
        <div class="k-hero-corpo">
          <p class="k-hero-titulo">${K.icone('local')}São Paulo · ${K.data(h.data, { longa: true, relativa: false })}</p>
          <p class="k-hero-valor">${K.num(h.max, { casas: 0 })}<small>°C</small></p>
          <p class="k-hero-legenda">${h.condicao} <span class="k-suave">· máx ${graus(h.max)} · mín ${graus(h.min)}</span></p>
        </div>
        <div class="k-hero-lado"><span class="k-chip k-link">${K.icone('guarda-chuva')}${K.pct(h.chuva_chance)} de chuva</span><span class="k-chip">${K.icone('vento')}${K.num(h.vento_kmh, { casas: 0, unidade: 'km/h' })}</span></div>
      </section>
      <section class="k-hero k-sucesso k-compacto">
        <div class="k-hero-ic">${K.icone('carteira')}</div>
        <div class="k-hero-corpo"><p class="k-hero-titulo">Sobra do mês</p><p class="k-hero-valor">${K.reais(1840, { centavos: false })}</p><p class="k-hero-legenda">de ${K.reais(9000, { centavos: false })} de renda <span class="k-suave">· 20% guardado</span></p></div>
        <div class="k-hero-lado"><div class="k-medidor k-sucesso" style="--v:72"><b>72%</b><small>da meta</small></div></div>
      </section>`, 'vt-destaque')}

    ${bloco('Números', ['k-grade', 'k-cartao', 'k-stat', 'k-stat-valor', 'k-stat-nota'], K.html`
      <div class="k-grade">
        <div class="k-cartao"><div class="k-stat"><span class="k-stat-rotulo">${K.icone('termometro')}Sensação</span><span class="k-stat-valor">29<small>°C</small></span><span class="k-stat-nota">parece mais quente</span></div></div>
        <div class="k-cartao k-link"><div class="k-stat"><span class="k-stat-rotulo">${K.icone('umidade')}Umidade</span><span class="k-stat-valor">${K.num(64)}<small>%</small></span></div><div class="k-barra"><i style="--v:64%"></i></div></div>
        <div class="k-cartao k-plano"><div class="k-stat"><span class="k-stat-rotulo">Gasto no mês</span><span class="k-stat-valor">${K.reais(5704, { centavos: false })}</span><span class="k-stat-nota k-perigo">${K.icone('sobe')}12% acima de outubro</span></div></div>
        <div class="k-cartao k-destaque k-sucesso"><div class="k-stat k-g"><span class="k-stat-rotulo">Treinos na semana</span><span class="k-stat-valor">4<small>de 5</small></span></div></div>
      </div>`, 'vt-numeros')}

    ${bloco('A faixa de dias', ['k-dias', 'k-dia', 'k-hoje', 'k-faixa'], K.html`
      <div class="k-dias" id="vt-dias">${dias.slice(0, 5).map(function (n, k) { return K.html`
        <button class="k-dia ${k === 0 ? 'k-hoje' : ''}" data-k-abrir="${n.caminho}">
          <span class="k-dia-nome">${K.data(n.fm.data, { curta: true })}</span><span class="k-dia-data">${K.diaMes(n.fm.data)}</span>
          ${K.icone(K.iconeDoClima(n.fm.codigo), { colorido: true })}
          <span class="k-dia-valor">${graus(n.fm.max)}</span><span class="k-dia-sub">${graus(n.fm.min)}</span>
          <span class="k-faixa"><i style="--de:${pos(n.fm.min)};--ate:${pos(n.fm.max)}"></i></span>
        </button>`; })}</div>`, 'vt-faixa')}

    ${bloco('Listas, chips e etiquetas', ['k-lista', 'k-item', 'k-item-ic', 'k-chip', 'k-etiqueta', 'k-estrelas'], K.html`
      <div class="k-grade k-2">
        <div class="k-lista">
          <button class="k-item" data-k-abrir="leituras/torto-arado.md"><span class="k-item-ic k-sucesso">${K.icone('check')}</span><span class="k-item-corpo"><span class="k-item-tit">Torto Arado</span><span class="k-item-sub">Itamar Vieira Junior · terminou em 12 out</span></span><span class="k-item-fim">${K.estrelas(5)}</span></button>
          <div class="k-item"><span class="k-item-ic k-atencao">${K.icone('relogio')}</span><span class="k-item-corpo"><span class="k-item-tit">Condomínio</span><span class="k-item-sub">vence ${K.data(dias[3].fm.data)}</span></span><span class="k-item-fim"><span class="k-item-valor">${K.reais(742)}</span></span></div>
          <div class="k-item"><span class="k-item-ic">${K.icone('haltere')}</span><span class="k-item-corpo"><span class="k-item-tit">Treino B: costas e bíceps</span><span class="k-item-sub">6 exercícios · 50 min</span></span><span class="k-item-fim"><span class="k-etiqueta k-sucesso">feito</span></span></div>
        </div>
        <div class="k-pilha">
          <div class="k-linha"><span class="k-chip">neutro</span><span class="k-chip k-marca">marca</span><span class="k-chip k-sucesso">${K.icone('check')}sucesso</span><span class="k-chip k-atencao">atenção</span><span class="k-chip k-perigo">perigo</span><span class="k-chip k-link">link</span><span class="k-chip k-feito">feito</span></div>
          <div class="k-linha"><span class="k-etiqueta">neutro</span><span class="k-etiqueta k-marca">marca</span><span class="k-etiqueta k-sucesso">sucesso</span><span class="k-etiqueta k-atencao">atenção</span><span class="k-etiqueta k-perigo">perigo</span><span class="k-etiqueta k-link">link</span></div>
          <div class="k-aviso k-atencao">${K.icone('alerta')}<span>O condomínio vence em 3 dias e ainda não foi pago.</span><button class="k-botao k-p" data-k-rodar="/pagar-contas">Pagar</button></div>
        </div>
      </div>`, 'vt-listas')}

    ${bloco('Barras, medidores e curva', ['k-barra', 'k-barra-rotulos', 'k-medidor', 'K.curva'], K.html`
      <div class="k-grade k-3">
        <div class="k-cartao"><div class="k-barra-rotulos"><span>página <b>128</b> de 192</span><b>67%</b></div><div class="k-barra k-feito"><i style="--v:67%"></i></div>
          <div class="k-barra k-g k-perigo"><i style="--v:97%"></i></div><div class="k-barra k-p k-sucesso"><i style="--v:40%"></i></div></div>
        <div class="k-cartao"><div class="k-linha k-g"><div class="k-medidor" style="--v:62"><b>62%</b><small>meta</small></div><div class="k-medidor k-p k-sucesso" style="--v:90"><b>90</b></div><div class="k-medidor k-atencao" style="--v:35"><b>35%</b><small>água</small></div></div></div>
        <div class="k-cartao k-quente"><span class="k-stat-rotulo">Temperatura de hoje</span>${K.curva([19, 19.5, 21, 24, 27, 29.6, 28, 24], { altura: 72, area: true, pontos: true })}</div>
      </div>`, 'vt-barras')}

    ${bloco('Tabela (só quando é tabela)', ['k-tabela', 'k-num'], K.html`
      <div class="k-rolar"><table class="k-tabela"><thead><tr><th>Dia</th><th>Condição</th><th class="k-num">Máx</th><th class="k-num">Mín</th><th class="k-num">Chuva</th></tr></thead>
        <tbody>${dias.map(function (n) { return K.html`<tr data-k-abrir="${n.caminho}"><td>${K.data(n.fm.data)}</td><td><span class="k-linha">${K.icone(K.iconeDoClima(n.fm.codigo), { colorido: true })}${n.fm.condicao}</span></td><td class="k-num">${graus(n.fm.max)}</td><td class="k-num">${graus(n.fm.min)}</td><td class="k-num">${K.pct(n.fm.chuva_chance)}</td></tr>`; })}</tbody></table></div>`, 'vt-tabela')}

    ${bloco('Estado vazio e botões', ['k-vazio', 'k-botao', 'k-pri', 'k-discreto'], K.html`
      <div class="k-grade k-2">
        <div class="k-vazio">${K.icone('sol-nuvem')}<h3>Ainda não tenho a previsão</h3><p>Quando a skill do app buscar o tempo, o dia de hoje e os próximos aparecem aqui.</p><button class="k-botao k-pri" id="vt-rodar" data-k-rodar="/clima">${K.icone('atualizar')}Buscar a previsão agora</button></div>
        <div class="k-pilha k-g"><div class="k-linha"><button class="k-botao k-pri">${K.icone('mais')}Primário</button><button class="k-botao">Normal</button><button class="k-botao k-discreto" data-k-ajustar="">${K.icone('lapis')}Discreto</button></div>
          <div class="k-linha"><button class="k-botao k-p">Pequeno</button><button class="k-botao k-g">Grande</button><button class="k-botao" disabled>Desligado</button></div></div>
      </div>`, 'vt-vazio')}

    ${bloco('Widgets (o tamanho na grade do Início)', ['k-widget', 'k-widget-topo', 'k-widget-valor', 'k-widget-legenda', 'k-widget-pe'], K.html`
      <div class="vt-widgets">${[['3 × 3 (médio; o ícone e o número acompanham o tamanho do iframe)', 300, 215]].map(function (t) { return K.html`
        <div class="vt-widget" style="width:${t[1]}px"><p>${t[0]}</p><div class="k-widget" style="--h:${t[2]}px">
          <div class="k-widget-topo">${K.icone(K.iconeDoClima(h.codigo), { colorido: true })}<div class="k-pilha k-p"><span class="k-widget-valor">${K.num(h.max, { casas: 0 })}<small>°C</small></span><span class="k-widget-legenda">${h.condicao}</span></div></div>
          <div class="k-widget-pe"><span>máx <b class="k-forte">${graus(h.max)}</b> · mín <b class="k-forte">${graus(h.min)}</b></span><span class="k-chip k-link k-direita">${K.icone('guarda-chuva')}${K.pct(h.chuva_chance)}</span></div></div></div>`; })}</div>`, 'vt-widgets')}

    ${bloco('Os ícones', ['K.icone(nome, { tamanho, classe, colorido, titulo })'], K.html`
      <div class="vt-icones" id="vt-icones">${K.icones().map(function (n) { return K.html`<figure data-nome="${n}">${K.icone(n, { tamanho: 28, colorido: true })}<figcaption>${n}</figcaption></figure>`; })}</div>`, 'vt-ic')}

    ${bloco('A API K', ['window.K'], K.html`
      <table class="k-tabela vt-api" id="vt-api"><thead><tr><th>Chamada</th><th>Resultado</th></tr></thead>
        <tbody>${api.map(function (l) { return K.html`<tr><td><code>${l[0]}</code></td><td data-api="${l[0]}">${l[1]}</td></tr>`; })}</tbody></table>`, 'vt-k')}`;

  document.getElementById('vt-tema').addEventListener('click', function () {
    document.documentElement.setAttribute('data-tema', K.tema() === 'escuro' ? 'claro' : 'escuro');
  });
  document.documentElement.setAttribute('data-vitrine', 'pronta');
})();
