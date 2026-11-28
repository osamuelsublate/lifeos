// Apps personalizados: Finanças (painel + lançamentos) e Treino (plano da semana, cargas, Skyline 3D do volume e os anéis
// de recuperação em 3D). O Diário saiu daqui: é parte nativa do LifeOS (assets/paginas/diario.js).
import * as D from '../dados/apps-vida.js';

const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const horas = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const pedir = (app, texto, modelo) => { const r = app.loja.criar(texto, { modelo }); app.toast(`Pedido enviado ao Claude. Aviso quando estiver pronto.`); app.ir('entregas/' + r.id); };

// ================================================================== FINANÇAS
function financas(el, app) {
  const { loja, svg, esc } = app;
  const f = D.fin, gasto = f.categorias.reduce((s, c) => s + c[1], 0);
  let filtro = { q: '', sem: false };
  const maxSem = Math.max(...f.semanas.flatMap((s) => [s[1], s[2]]));
  el.innerHTML = `
    <div class="titulo-pag"><h1>Finanças <span class="n">${f.mes}</span></h1>
      <div class="acoes"><button class="btn" data-a="rodar" data-tour="fin.rodar">${svg('zap')}<span class="some-m">Rodar </span>/check-financas</button>
        <button class="btn pri" data-a="perguntar" data-tour="fin.perguntar">${svg('sparkle')}<span class="some-m">Perguntar ao Claude</span></button></div></div>
    <div id="fi-aviso" data-tour="fin.aviso"></div>
    <section class="fi-cartoes" data-tour="fin.resumo">
      <div class="cartao"><span class="p suave">Gasto no mês</span><b class="fi-num">${D.brl0(gasto)}</b>
        <div class="barra"><i style="width:${Math.round(gasto / f.orcamento * 100)}%"></i></div><span class="p suave">${Math.round(gasto / f.orcamento * 100)}% do orçamento, com 83% do mês passado</span></div>
      <div class="cartao"><span class="p suave">Orçamento</span><b class="fi-num">${D.brl0(f.orcamento)}</b><span class="p suave">9 categorias · definido em <code>financas/CLAUDE.md</code></span></div>
      <div class="cartao"><span class="p suave">Ainda sobra</span><b class="fi-num" style="color:var(--sucesso)">${D.brl0(f.orcamento - gasto)}</b><span class="p suave">${D.brl0(f.orcamento - gasto - 742)} depois do condomínio · 4 dias para o fim do mês</span></div>
      <div class="cartao"><span class="p suave">Contra outubro, até o dia 25</span><b class="fi-num">−${Math.round((1 - gasto / f.gastoOutubro) * 100)}%</b><span class="p suave">${D.brl0(f.gastoOutubro - gasto)} a menos · Restaurantes foi o que mais caiu</span></div>
    </section>
    <div class="colunas" style="margin-top:24px">
      <div class="pilha g">
        <section class="caixa" data-tour="fin.categorias">
          <div class="caixa-cab">Gastos por categoria <span class="suave p direita" style="font-weight:400">gasto de orçamento</span></div>
          <div class="caixa-corpo fi-cats">${f.categorias.map(([n, g, o]) => { const p = g / o; return `
            <div class="fi-cat"><span class="fi-cat-n">${esc(n)}${p >= 0.9 ? ` <span class="rotulo atencao">${Math.round(p * 100)}%</span>` : ''}</span>
              <div class="barra ${p >= 0.9 ? 'fi-alerta' : ''}"><i style="width:${Math.min(100, p * 100)}%"></i></div>
              <span class="mono fi-cat-v">${D.brl0(g)} <span class="suave">de ${D.brl0(o)}</span></span></div>`; }).join('')}</div>
        </section>
        <section class="caixa" data-tour="fin.lancamentos">
          <div class="caixa-cab fi-cab"><span id="fi-n"></span>
            <div class="seg direita" id="fi-seg" data-tour="fin.filtro"><button class="on" data-s="">Todos</button><button data-s="1">Sem categoria <span class="contador" id="fi-pend"></span></button></div></div>
          <div class="fi-busca" data-tour="fin.busca"><label class="campo">${svg('search')}<input id="fi-q" placeholder="Filtrar lançamentos" autocomplete="off"></label></div>
          <div id="fi-lista"></div>
          <div class="fi-pe p suave" data-tour="fin.pe">Mostrando os lançamentos de 14 a 25 de novembro, ${D.lancamentos.length} de ${f.lancamentosMes} do mês. Última sincronização: ${f.ultimaSinc}.</div>
        </section>
      </div>
      <aside class="lateral">
        <section data-tour="fin.contas"><h3>Contas a pagar</h3><ul class="fi-contas" id="fi-contas"></ul></section>
        <section data-tour="fin.semanas"><h3>Gasto por semana</h3>
          <div class="fi-sem">${f.semanas.map(([r, n, o]) => `<div class="fi-sem-col" title="${r} nov: ${D.brl0(n)} · outubro: ${D.brl0(o)}">
            <div class="fi-sem-b"><i class="out" style="height:${o / maxSem * 100}%"></i><i style="height:${n / maxSem * 100}%"></i></div><span class="mono">${(n / 1000).toFixed(1).replace('.', ',')}k</span><small>${r}</small></div>`).join('')}</div>
          <div class="prop-leg"><span><i class="bolinha" style="width:8px;height:8px;background:var(--marca)"></i> novembro</span><span><i class="bolinha" style="width:8px;height:8px;background:var(--neutro)"></i> outubro</span></div>
          <p class="p suave" style="margin-top:8px">A primeira semana é a mais alta todo mês: é quando sai o aluguel.</p></section>
        <section data-tour="fin.meta"><h3>${svg('plane')}${esc(f.meta.nome)}</h3>
          <div class="barra sucesso"><i style="width:${f.meta.tem / f.meta.alvo * 100}%"></i></div>
          <p class="p" style="margin-top:8px"><b>${D.brl0(f.meta.tem)}</b> <span class="suave">de ${D.brl0(f.meta.alvo)} · ${Math.round(f.meta.tem / f.meta.alvo * 100)}%</span></p>
          <p class="p suave">Guardando ${D.brl0(f.meta.porMes)} por mês, fecha em ${f.meta.quando}. Passagem: teto de R$ 3.600; a <a href="#/atividade/1039">Vigia de passagens</a> achou por R$ 3.480.</p></section>
      </aside>
    </div>`;

  const ESTADO_CONTA = { aprovar: ['relc', 'feito'], aberta: ['pontoc', 'neutro'], agendada: ['clock', 'neutro'], paga: ['okc', 'sucesso'], pagando: ['giro', 'atencao gira'], recusada: ['xc', 'perigo'] };
  const desenhar = () => {
    // o aviso do banco some se uma execução do /check-financas terminar bem (depois de reconectar)
    const sincOk = loja.execucoes.some((r) => r.fluxo === '/check-financas' && r.estado === 'feito' && !r.gerada && Date.now() - r.inicio < 864e5); // só vale uma execução de hoje (o histórico antigo não conta)
    el.querySelector('#fi-aviso').innerHTML = sincOk
      ? `<div class="aviso fi-av">${svg('okc', 'st sucesso')}<div><b>Extrato sincronizado</b><div class="p suave">O conector do Banco voltou a responder. Fechamento da semana atualizado.</div></div></div>`
      : `<div class="aviso atencao fi-av">${svg('info', 'st atencao')}<div><b>O extrato não sincroniza desde ontem, 08:12</b>
          <div class="p suave">O token do conector do Banco expirou e o /check-financas falhou (<a href="#/atividade/1037">execução #1037</a>). Os números abaixo vão até 25 de novembro.</div></div>
          <div class="acoes"><a class="btn p" href="#/config/conectores">${svg('link')}Reconectar</a></div></div>`;
    // o boleto do condomínio acompanha a aprovação #1044
    const ap = loja.exec('1044');
    el.querySelector('#fi-contas').innerHTML = f.contas.map((c) => {
      let est = c.estado, nota = c.nota, acao = '';
      if (c.estado === 'aprovar') {
        if (!ap || ap.estado === 'aguardando') { nota = 'aguardando sua aprovação'; acao = `<a class="btn p" data-tour="fin.revisar" href="#/${c.rota}">Revisar</a>`; }
        else if (ap.estado === 'rodando') { est = 'pagando'; nota = 'aprovado: o Claude está pagando'; }
        else if (ap.estado === 'feito') { est = 'paga'; nota = 'paga com a sua aprovação'; }
        else { est = 'recusada'; nota = 'você recusou: nada foi pago'; acao = `<a class="btn p" data-tour="fin.revisar" href="#/${c.rota}">Ver</a>`; }
      }
      const [ic, cls] = ESTADO_CONTA[est];
      return `<li>${svg(ic, 'st ' + cls)}<div class="corpo"><b>${esc(c.nome)}</b><div class="p ${est === 'aprovar' ? '' : 'suave'}" ${est === 'aprovar' ? 'style="color:var(--feito)"' : ''}>${est === 'paga' || est === 'aprovar' || est === 'pagando' || est === 'recusada' ? '' : `vence ${c.vence} · `}${esc(nota)}${est === 'aprovar' ? ` · vence ${c.vence}` : ''}</div></div>
        <div class="fi-conta-f"><span class="mono">${D.brl(c.valor)}</span>${acao}</div></li>`;
    }).join('');
    const pend = D.lancamentos.filter((l) => !l.cat).length;
    el.querySelector('#fi-pend').textContent = pend; el.querySelector('#fi-pend').hidden = !pend;
    const vis = D.lancamentos.filter((l) => (!filtro.sem || !l.cat) && (!filtro.q || (l.desc + ' ' + (l.cat || '') + ' ' + l.conta).toLowerCase().includes(filtro.q)));
    el.querySelector('#fi-n').textContent = `${vis.length} ${vis.length === 1 ? 'lançamento' : 'lançamentos'}`;
    const semCat = vis.find((l) => !l.cat)?.id; // só para o tour: o primeiro lançamento e a primeira sugestão ganham a âncora
    el.querySelector('#fi-lista').innerHTML = vis.map((l, k) => `
      <div class="item compacto fi-lanc"${k === 0 ? ' data-tour="fin.lancamento"' : ''}><span class="fi-dia suave">${l.data}</span>
        <div class="corpo"><span class="tit">${esc(l.desc)}</span>
          <div class="meta">${l.cat ? `<span class="rotulo ${l.aceito ? 'marca' : ''}">${esc(l.cat)}</span>` : `<span class="rotulo atencao">sem categoria</span>`}<span>${esc(l.conta)}</span>
            ${l.cat ? '' : `<span class="fi-sug">${svg('sparkle')} Claude sugere <b>${esc(l.sug)}</b>: ${esc(l.porque)}</span>`}</div></div>
        <div class="fim">${l.cat ? '' : `<span class="fi-acoes"${l.id === semCat ? ' data-tour="fin.sugestao"' : ''}><button class="btn p" data-aceitar="${l.id}">${svg('check')}Aceitar</button><button class="btn-ic nu" id="fi-tr-${l.id}" data-trocar="${l.id}" title="Escolher outra categoria">${svg('chevdown')}</button></span>`}
          <span class="mono fi-val ${l.valor > 0 ? 'entra' : ''}">${D.brl(l.valor, true)}</span></div></div>`).join('')
      || `<div class="vazio">${svg('okc')}<h3>${filtro.sem ? 'Tudo categorizado' : 'Nenhum lançamento'}</h3><p>${filtro.sem ? 'O Claude usa as suas escolhas para categorizar os próximos sozinho.' : 'Nada bate com esse filtro.'}</p></div>`;
  };
  desenhar();
  const categorizar = (id, cat) => {
    const l = D.lancamentos.find((x) => x.id === id); if (!l) return;
    l.cat = cat; l.aceito = true; desenhar();
    app.toast(`<b>${esc(l.desc)}</b> → ${esc(cat)}. O Claude anotou a regra em <code>financas/CLAUDE.md</code>.`);
  };
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'rodar') pedir(app, '/check-financas', 'Sonnet');
    else if (a === 'perguntar') app.abrirPaleta('Sobre minhas finanças de novembro: ');
    const ac = e.target.closest('[data-aceitar]'); if (ac) { const l = D.lancamentos.find((x) => x.id === +ac.dataset.aceitar); categorizar(l.id, l.sug); return; }
    const tr = e.target.closest('[data-trocar]');
    if (tr) {
      const id = +tr.dataset.trocar;
      const m = app.menu(tr, `<h4>Categoria</h4>` + [...f.categorias.map((c) => c[0]), 'Reembolso'].map((c) => `<button data-cat="${esc(c)}">${esc(c)}</button>`).join(''));
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-cat]'); if (b) categorizar(id, b.dataset.cat); });
      return;
    }
    const s = e.target.closest('#fi-seg button');
    if (s) { filtro.sem = !!s.dataset.s; el.querySelectorAll('#fi-seg button').forEach((b) => b.classList.toggle('on', b === s)); desenhar(); }
  });
  el.querySelector('#fi-q').addEventListener('input', (e) => { filtro.q = e.target.value.trim().toLowerCase(); desenhar(); });
  return loja.em('muda', desenhar);
}

// ================================================================== TREINO
function graficoCargas(W = 640) {
  const { semanas, series } = D.treino.cargas;
  const estreito = W < 480, H = estreito ? 200 : 240, E = 30, Dr = 62, T = 12, B = 26, min = 35, max = 85;
  const x = (k) => E + (k / (semanas.length - 1)) * (W - E - Dr), y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const kg = (v) => String(v).replace('.', ',');
  const grade = [40, 50, 60, 70, 80].map((v) => `<line x1="${E}" x2="${W - Dr}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${E - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const eixo = semanas.map((s, k) => (estreito && k % 2 ? '' : `<text x="${x(k)}" y="${H - 6}" text-anchor="middle">${s}</text>`)).join('');
  const linhas = series.map((s) => `
    <polyline points="${s.v.map((v, k) => `${x(k).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" style="stroke:var(--${s.cor})"/>
    ${s.v.map((v, k) => `<circle cx="${x(k).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${k === s.v.length - 1 ? 4.5 : 3}" style="fill:var(--${s.cor})"><title>${s.nome}: ${kg(v)} kg · semana de ${semanas[k]}</title></circle>`).join('')}
    <text x="${x(s.v.length - 1) + 10}" y="${y(s.v.at(-1)) + 4}" class="fim" style="fill:var(--${s.cor})">${kg(s.v.at(-1))} kg</text>`).join('');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="tr-graf" role="img" aria-label="Evolução das cargas em 8 semanas">${grade}${eixo}${linhas}</svg>`;
}

function treinoPag(el, app) {
  const { svg, esc } = app;
  const T = D.treino;
  const nivel = (v) => (v <= 0.02 ? 0 : v < 0.3 ? 1 : v < 0.5 ? 2 : v < 0.7 ? 3 : 4);
  const sessoes = D.volume.flat().filter((v) => v > 0.02).length;
  el.innerHTML = `
    <div class="titulo-pag"><h1>Treino <span class="n">semana de 23 a 29 de novembro</span></h1>
      <div class="acoes"><button class="btn pri" data-a="ajustar" data-tour="treino.ajustar">${svg('sparkle')}Ajustar o plano</button></div></div>
    <section class="tr-semana" id="tr-semana" data-tour="treino.semana"></section>
    <div class="colunas" style="margin-top:24px">
      <div class="pilha g">
        <section class="caixa" data-tour="treino.hoje">
          <div class="caixa-cab tr-cab" data-tour="treino.progresso">${svg('dumbbell')}Hoje · Força C <span class="suave" style="font-weight:400" id="tr-prog"></span>
            <div class="barra direita" style="width:120px"><i id="tr-barra"></i></div></div>
          <div class="aviso marca tr-nota" data-tour="treino.nota">${svg('sparkle', 'st')}<div><b>Ajuste do Claude</b><div class="p">${esc(T.nota)}</div></div></div>
          <div id="tr-lista" data-tour="treino.exercicios"></div>
        </section>
        <section class="caixa" data-tour="treino.cargas">
          <div class="caixa-cab">Evolução das cargas <span class="suave p direita" style="font-weight:400">kg · 8 semanas</span></div>
          <div class="caixa-corpo"><div id="tr-cargas" class="tr-cargas"></div>
            <div class="prop-leg">${T.cargas.series.map((s) => `<span><i class="bolinha" style="width:8px;height:8px;background:var(--${s.cor})"></i> <b>${s.nome}</b> <span class="suave">+${String(s.v.at(-1) - s.v[0]).replace('.', ',')} kg</span></span>`).join('')}</div></div>
        </section>
        <section class="caixa" data-tour="treino.volume">
          <div class="caixa-cab tr-cab"><span>${sessoes} sessões no último ano</span>
            <div class="seg direita" id="tr-modo" data-tour="treino.modo"><button class="on" data-m="grafico">Gráfico</button><button data-m="skyline">${svg('cubo3')}Skyline 3D</button></div></div>
          <div class="caixa-corpo">
            <div id="tr-grafico" data-tour="treino.heat">
              <div class="heat">${D.volume.map((sem, s) => sem.map((v, d) => `<i data-n="${nivel(v)}" title="${v > 0.02 ? `volume ${Math.round(v * 100)}%` : 'descanso'} · ${DIAS[d]}, há ${51 - s} ${51 - s === 1 ? 'semana' : 'semanas'}"></i>`).join('')).join('')}</div>
              <div class="linha-flex quebra" style="margin-top:12px"><span class="p suave">Volume por dia (séries × carga, e quilômetros na corrida). Duas pausas no ano: férias em março e a gripe de julho.</span>
                <span class="heat-leg direita">Menos ${[0, 1, 2, 3, 4].map((n) => `<i style="background:var(--heat${n})"></i>`).join('')} Mais</span></div>
            </div>
            <div class="cena skyline" id="tr-skyline" hidden></div>
            <div class="dica-3d" id="tr-dica" hidden></div>
          </div>
        </section>
      </div>
      <aside class="lateral">
        <section data-tour="treino.aneis"><h3>Recuperação <span class="rotulo direita" title="Arraste para girar">${svg('cubo3')}3D</span></h3>
          <div class="cena tr-aneis" id="tr-aneis" title="Arraste para girar"></div>
          <ul class="tr-aneis-leg" id="tr-aneis-leg" data-tour="treino.aneis-leg"></ul></section>
        <section data-tour="treino.sono"><h3>Sono × treino</h3>
          <div class="tr-sono"><span class="tr-meta" style="bottom:${T.metaSono / 9 * 100}%"><em>meta 7 h 30</em></span>
            ${T.sono.map(([d, h]) => `<i class="${h < 6.5 ? 'baixo' : ''}" style="height:${h / 9 * 100}%" title="${d}: ${horas(h)}"></i>`).join('')}</div>
          <div class="tr-sono-leg">${T.sono.map(([d, , tr]) => `<span title="${tr ? 'treinou' : tr === false ? 'descanso' : 'hoje'}">${d}${tr ? svg('dumbbell') : '<i class="ic"></i>'}</span>`).join('')}</div>
          <p class="p suave" style="margin-top:8px">Duas noites abaixo de 6 h 30 esta semana. É por isso que o treino de hoje veio menor.</p></section>
        <section data-tour="treino.recordes"><h3>Recordes recentes</h3>
          <ul class="tr-rec">${T.recordes.map((r) => `<li>${svg(r.ic)}<div><b>${esc(r.nome)}</b><div class="p suave">${r.quando}</div></div><span class="mono">${esc(r.val)}</span></li>`).join('')}</ul></section>
      </aside>
    </div>`;

  const ESTADO = { feito: ['okc', 'sucesso', 'feito'], hoje: ['pontoc', 'atencao', 'hoje'], pendente: ['pontoc', 'neutro', 'a fazer'], descanso: ['bed', 'neutro', 'descanso'] };
  let cenaAneis = null, sky = null, vivo = true;
  const aneisAgora = () => { const feitas = T.semana.filter((d) => d.estado === 'feito').length; return T.aneis.map((a) => (a.id === 'carga' ? { ...a, valor: feitas / 6, txt: `${feitas} de 6 sessões` } : a)); };
  const desenhar = () => {
    const n = T.hoje.filter((x) => x.feito).length, tudo = n === T.hoje.length;
    T.semana[3].estado = tudo ? 'feito' : 'hoje';
    el.querySelector('#tr-semana').innerHTML = T.semana.map((d) => { const [ic, cls, nome] = ESTADO[d.estado]; return `
      <div class="tr-dia ${d.estado}"><div class="tr-dia-cab"><span>${d.d} <b>${d.n}</b></span>${svg(ic, 'st ' + cls)}</div>
        <div class="tr-dia-corpo"><b>${esc(d.nome)}</b><div class="p suave">${esc(d.det || '—')}</div></div><span class="p tr-dia-est">${nome}</span></div>`; }).join('');
    el.querySelector('#tr-prog').textContent = `${n} de ${T.hoje.length} exercícios`;
    el.querySelector('#tr-barra').style.width = (n / T.hoje.length) * 100 + '%';
    el.querySelector('#tr-lista').innerHTML = T.hoje.map((x) => `
      <label class="item compacto tr-ex ${x.feito ? 'feito' : ''}"><input type="checkbox" data-ex="${x.id}" ${x.feito ? 'checked' : ''}>
        <div class="corpo"><span class="tit">${esc(x.nome)}</span>${x.antes ? `<div class="meta"><span class="rotulo marca">reduzido</span><span>era ${x.antes}</span></div>` : ''}</div>
        <div class="fim"><span class="mono">${x.serie}</span><span class="mono tr-carga">${x.carga}</span></div></label>`).join('');
    const an = aneisAgora();
    el.querySelector('#tr-aneis-leg').innerHTML = an.map((a) => `<li data-anel="${a.id}"><i class="bolinha" style="background:var(--${a.cor})"></i><div><b>${esc(a.nome)}</b><div class="p suave">${esc(a.txt)}</div></div><span class="mono">${Math.round(a.valor * 100)}%</span></li>`).join('');
    cenaAneis?.atualizar(an);
  };
  desenhar();
  const cx = el.querySelector('#tr-cargas');
  let largura = 0;
  const ro = new ResizeObserver(() => { const w = Math.floor(cx.clientWidth); if (w && w !== largura) { largura = w; cx.innerHTML = graficoCargas(w); } });
  ro.observe(cx);

  import('../tres-vida.js').then((t) => {
    if (!vivo) return;
    cenaAneis = t.aneis(el.querySelector('#tr-aneis'), { aneis: aneisAgora(), aoPassar(id) { el.querySelectorAll('[data-anel]').forEach((li) => li.classList.toggle('on', li.dataset.anel === id)); } });
  }).catch(() => el.querySelector('#tr-aneis').classList.add('sem-3d'));

  function alternar(modo) {
    el.querySelectorAll('#tr-modo button').forEach((b) => b.classList.toggle('on', b.dataset.m === modo));
    el.querySelector('#tr-grafico').hidden = modo !== 'grafico';
    const cena = el.querySelector('#tr-skyline'), dica = el.querySelector('#tr-dica');
    cena.hidden = modo !== 'skyline'; dica.hidden = true;
    if (modo === 'skyline' && !sky) {
      app.tres().then((t) => {
        if (!vivo) return;
        sky = t.skyline(cena, { semanas: D.volume, aoPassar(p) {
          dica.hidden = !p;
          if (p) { dica.textContent = `${p.valor > 0.02 ? 'volume ' + Math.round(p.valor * 100) + '%' : 'descanso'} · ${DIAS[p.dia]}`; dica.style.left = cena.offsetLeft + p.x + 'px'; dica.style.top = cena.offsetTop + p.y + 'px'; }
        } });
      }).catch(() => cena.classList.add('sem-3d'));
    }
  }
  el.addEventListener('change', (e) => {
    const c = e.target.closest('[data-ex]'); if (!c) return;
    const x = T.hoje.find((y) => y.id === c.dataset.ex); x.feito = c.checked; desenhar();
    if (T.hoje.every((y) => y.feito)) app.toast('Treino de hoje completo. <b>4 de 6</b> sessões na semana; o Claude anota em <code>treino/2026-11.md</code>.');
  });
  el.addEventListener('click', (e) => {
    const m = e.target.closest('#tr-modo button'); if (m) { alternar(m.dataset.m); return; }
    if (e.target.closest('[data-a="ajustar"]')) {
      const j = app.janela(`
        <div class="janela-cab">${svg('sparkle')}Ajustar o plano de treino<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
        <div class="janela-corpo pilha"><p class="suave">Diga o que mudar. O Claude reescreve <code>treino/plano.md</code> levando em conta o sono, a agenda e as cargas atuais.</p>
          <div class="di-temas">${['Deixar a semana mais leve', 'Trocar a corrida de sábado por bicicleta', 'Subir a carga do supino', 'Viajo na semana que vem: treinos de hotel'].map((s) => `<button class="rotulo" data-sug>${s}</button>`).join('')}</div>
          <textarea class="entrada" id="tr-pedido" rows="3" placeholder="Ex.: tirar o treino de sexta e compensar no domingo"></textarea></div>
        <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="tr-enviar">${svg('sparkle')}Pedir ao Claude</button></div>`);
      const txt = j.el.querySelector('#tr-pedido'); txt.focus();
      j.el.addEventListener('click', (ev) => {
        const s = ev.target.closest('[data-sug]'); if (s) { txt.value = s.textContent; txt.focus(); }
        if (ev.target.closest('#tr-enviar')) { const v = txt.value.trim(); if (!v) { txt.focus(); return; } j.fechar(); pedir(app, '/treino ' + v, 'Sonnet'); }
      });
    }
  });
  return () => { vivo = false; ro.disconnect(); cenaAneis?.destruir(); sky?.destruir(); };
}

// ================================================================== rotas e tours
export const paginas = [
  { classe: 'tela-cheia', rota: 'apps/financas', area: 'apps', titulo: 'Finanças', render: financas,
    tour: { nome: 'Finanças', resumo: 'O mês em uma página: quanto saiu, em quê, o que falta pagar e o que o Claude não soube categorizar. Ele lê e organiza; pagar sempre passa por você.', regioes: [
      { sel: '[data-tour="fin.rodar"]', titulo: 'Rodar /check-financas', tipo: ['B'], voce: 'Clica para pedir o fechamento agora, sem esperar a rotina de sexta. Um aviso confirma o pedido e você é levado à entrega dele para acompanhar.', claude: 'Lê o extrato pelo conector do Banco, categoriza o que chegou e atualiza o fechamento. O resultado chega em Entregas.', como: '`claude -p "/check-financas" --model sonnet`. Enquanto o Banco está com o token vencido, o pedido para na etapa do extrato e a entrega explica o problema; depois de reconectar o Banco em Configurações → Conectores, rodar de novo passa.' },
      { sel: '[data-tour="fin.perguntar"]', titulo: 'Perguntar ao Claude', tipo: ['B'], voce: 'Clica para abrir o chat flutuante já com "Sobre minhas finanças de novembro: " escrito. Completa a pergunta e envia com Enter. No celular o botão mostra só o ícone.', claude: 'Responde no chat, vendo esta tela. Se a mensagem for um pedido de trabalho, o resultado chega em Entregas e o chat avisa.', experimente: 'Clique e pergunte quanto falta para estourar Restaurantes.' },
      { sel: '[data-tour="fin.aviso"]', titulo: 'Estado do extrato', tipo: ['A', 'C'], voce: 'Vê se os números estão em dia. Quando o conector do Banco cai, a faixa fica amarela: diz desde quando o extrato não sincroniza, aponta a execução que falhou e traz o botão "Reconectar", que leva a Configurações → Conectores. Com o extrato em dia, a faixa só confirma: "Extrato sincronizado".', claude: 'Avisa quando não consegue ler o extrato e mostra em qual execução falhou. Quando um /check-financas termina bem hoje, troca o aviso por "Extrato sincronizado", sem recarregar.', experimente: 'Clique em "Reconectar", reconecte o Banco em Conectores e rode o /check-financas de novo.' },
      { sel: '[data-tour="fin.resumo"]', titulo: 'Resumo do mês', tipo: ['C'], voce: 'Lê quatro cartões: o gasto no mês (com a barra do quanto do orçamento já foi), o orçamento, quanto ainda sobra e a comparação com o mês passado até o mesmo dia.', claude: 'Soma os lançamentos a cada sincronização e no fechamento de sexta.', como: 'rotina `/check-financas`, sex 18:00; o orçamento fica em `financas/CLAUDE.md`' },
      { sel: '[data-tour="fin.categorias"]', titulo: 'Por categoria', tipo: ['A', 'C'], voce: 'Vê, por categoria, o gasto e o orçamento. A partir de 90% a barra muda de cor e aparece a etiqueta com a porcentagem.', claude: 'Categoriza cada lançamento com as regras de `financas/CLAUDE.md`.' },
      { sel: '[data-tour="fin.lancamentos"]', titulo: 'Lançamentos', tipo: ['A', 'C'], voce: 'Vê os lançamentos do período, filtra, busca e resolve os "sem categoria". O título conta quantos estão na tela.', claude: 'Sugere a categoria e diz por quê. Cada escolha sua vira uma regra para os próximos.', experimente: 'Clique em "Sem categoria" e aceite uma sugestão.' },
      { sel: '[data-tour="fin.filtro"]', titulo: 'Todos ou sem categoria', tipo: ['A'], voce: 'Alterna entre todos os lançamentos e só os que estão sem categoria. O número ao lado mostra quantos faltam e some quando chega a zero; aí o filtro mostra "Tudo categorizado".', claude: 'Nada: é um filtro.' },
      { sel: '[data-tour="fin.busca"]', titulo: 'Filtrar lançamentos', tipo: ['A'], voce: 'Digita um trecho e a lista filtra na hora pela descrição, pela categoria ou pela conta. Vale junto com o filtro "Sem categoria". Sem resultado, a lista mostra "Nenhum lançamento".', claude: 'Nada: a busca é no front.', experimente: 'Digite "mercado".' },
      { sel: '[data-tour="fin.lancamento"]', titulo: 'Um lançamento', tipo: ['A', 'C'], voce: 'Lê a data, a descrição, a categoria (ou "sem categoria", em amarelo), a conta ou o cartão e o valor: saída com sinal de menos, entrada em verde com sinal de mais. A categoria que você mesmo escolheu fica em laranja.', claude: 'Traz os lançamentos do banco e categoriza os que as regras cobrem.' },
      { sel: '[data-tour="fin.sugestao"]', titulo: 'Aceitar ou trocar a categoria', tipo: ['A', 'C'], voce: 'Clica em "Aceitar" para ficar com a categoria que o Claude sugeriu (ela e o motivo aparecem na linha). Para outra, clica na setinha e escolhe na lista "Categoria": as categorias do orçamento e "Reembolso". Vale na hora, sem passar por Aprovações.', claude: 'Sugeriu a categoria e o motivo. A sua escolha vira uma regra em `financas/CLAUDE.md` para os próximos lançamentos parecidos.', como: 'no protótipo a regra é simulada: a escolha vale até recarregar a página' },
      { sel: '[data-tour="fin.pe"]', titulo: 'Período e sincronização', tipo: ['C'], voce: 'Confere de que dias são os lançamentos mostrados, quantos são do total do mês e quando foi a última sincronização.', claude: 'Atualiza esta linha a cada leitura do extrato.' },
      { sel: '[data-tour="fin.contas"]', titulo: 'Contas a pagar', tipo: ['A', 'C'], voce: 'Vê cada conta com o estado (esperando o seu ok, em aberto, agendada, paga, pagando ou recusada), o vencimento e o valor.', claude: 'Acha os boletos no e-mail, confere o valor e para: pagar exige a sua aprovação, sempre. A linha acompanha a decisão em Aprovações.', como: 'rotina `/pagar-contas`; a permissão "Pagar" do conector do Banco é "sempre aprovação"' },
      { sel: '[data-tour="fin.revisar"]', titulo: 'Revisar o que o Claude preparou', tipo: ['A'], voce: 'Clica em "Revisar" para abrir a aprovação do boleto: é lá que você decide. Aprovada, a linha vira "o Claude está pagando" e depois "paga com a sua aprovação"; recusada, "nada foi pago", com o botão "Ver".', claude: 'Só paga depois do seu ok, dado em Aprovações.', experimente: 'Clique em "Revisar" no condomínio.' },
      { sel: '[data-tour="fin.semanas"]', titulo: 'Gasto por semana', tipo: ['A'], voce: 'Compara cada semana do mês com a mesma semana do mês passado. Pare o mouse numa coluna para ver os dois valores.', claude: 'Nada: é um gráfico dos lançamentos.' },
      { sel: '[data-tour="fin.meta"]', titulo: 'Meta', tipo: ['C'], voce: 'Acompanha quanto já guardou, quanto falta e quando a meta fecha. O link "Vigia de passagens" abre a execução da rotina que achou o preço.', claude: 'Atualiza o valor no fechamento e a Vigia de passagens procura preço abaixo do teto.' },
    ] } },
  { classe: 'tela-cheia', rota: 'apps/treino', area: 'apps', titulo: 'Treino', render: treinoPag,
    tour: { nome: 'Treino', resumo: 'O plano da semana, o treino de hoje e a sua evolução. O Claude ajusta o volume conforme o sono e a agenda; você treina e marca.', regioes: [
      { sel: '[data-tour="treino.ajustar"]', titulo: 'Ajustar o plano', tipo: ['B'], voce: 'Clica para abrir a janela "Ajustar o plano de treino". Escolhe uma das quatro sugestões (ela vai para a caixa de texto) ou escreve o que mudar, e clica em "Pedir ao Claude". Com a caixa vazia nada é enviado. "Cancelar", ×, Esc ou um clique fora fecham sem pedir.', claude: 'Reescreve `treino/plano.md` levando em conta o sono, a agenda e as cargas atuais. O plano ajustado chega em Entregas.', como: '`claude -p "/treino …" --model sonnet`', experimente: 'Clique e escolha "Deixar a semana mais leve".' },
      { sel: '[data-tour="treino.semana"]', titulo: 'A semana', tipo: ['A', 'C'], voce: 'Vê os sete dias: o treino de cada um, um detalhe e o estado (feito, hoje, a fazer ou descanso). O dia de hoje vem destacado e vira "feito" quando você marca todos os exercícios. No celular os dias viram uma lista.', claude: 'Monta o plano no domingo, junto com o /planejar-semana.', como: 'arquivo `treino/plano.md`' },
      { sel: '[data-tour="treino.hoje"]', titulo: 'O treino de hoje', tipo: ['A', 'C'], voce: 'Vê a lista de exercícios do dia, o ajuste que o Claude fez e marca cada exercício conforme faz.', claude: 'Reduz ou aumenta o volume antes de você acordar e explica o motivo na faixa laranja.', experimente: 'Marque um exercício e veja a barra andar.' },
      { sel: '[data-tour="treino.progresso"]', titulo: 'Quanto do treino já foi', tipo: ['A'], voce: 'Acompanha a contagem "N de 6 exercícios" e a barra, que andam a cada exercício marcado.', claude: 'Nada: é a conta das suas marcações.' },
      { sel: '[data-tour="treino.nota"]', titulo: 'Ajuste do Claude', tipo: ['C'], voce: 'Lê o que mudou no treino de hoje e por quê.', claude: 'Compara o sono das últimas noites com a meta e mexe no volume (séries), sem mexer nas cargas.' },
      { sel: '[data-tour="treino.exercicios"]', titulo: 'Os exercícios', tipo: ['A'], voce: 'Clica em qualquer ponto da linha para marcar ou desmarcar. Cada linha traz o exercício, as séries e repetições e a carga; "reduzido" mostra como era antes do ajuste. Com todos marcados, o dia vira "feito" na semana e o anel "Carga da semana" sobe.', claude: 'Anota a sessão completa em `treino/2026-11.md`.', como: 'no protótipo a marcação vale até recarregar a página' },
      { sel: '[data-tour="treino.cargas"]', titulo: 'Evolução das cargas', tipo: ['A', 'C'], voce: 'Acompanha a carga dos três exercícios principais em 8 semanas. Pare o mouse num ponto para ver o valor daquela semana; a legenda mostra o ganho no período.', claude: 'Lê as cargas que você registra e propõe a próxima progressão.' },
      { sel: '[data-tour="treino.volume"]', titulo: 'Volume do ano', tipo: ['A'], voce: 'Vê a constância no último ano, com o total de sessões no título, como gráfico ou em 3D.', claude: 'Nada: é um desenho dos seus registros.' },
      { sel: '[data-tour="treino.modo"]', titulo: 'Gráfico ou Skyline 3D', tipo: ['A'], voce: 'Troca entre o gráfico de quadradinhos e o Skyline 3D, em que cada dia é um prédio. No Skyline, arraste para os lados para girar e pare o mouse num prédio para ver o volume e o dia.', claude: 'Nada: é só o jeito de ver.', experimente: 'Clique em "Skyline 3D" e arraste.' },
      { sel: '[data-tour="treino.heat"]', titulo: 'Um quadradinho por dia', tipo: ['A'], voce: 'Lê 52 semanas em colunas, de segunda a domingo: quanto mais escuro, maior o volume do dia. Pare o mouse num quadradinho para ver o volume, o dia e há quantas semanas foi.', claude: 'Nada: é um desenho dos seus registros.' },
      { sel: '[data-tour="treino.aneis"]', titulo: 'Recuperação em 3D', tipo: ['C'], voce: 'Vê três anéis: recuperação, sono dos últimos 7 dias e quanto da semana já foi feito. Arraste para girar; ao parar o mouse num anel, a linha dele acende na legenda.', claude: 'Calcula a recuperação a partir do sono e da carga recente e usa esse número para ajustar o treino.', como: 'com o Movimento desligado em Configurações → Aparência, os anéis não se mexem sozinhos (arrastar continua valendo)' },
      { sel: '[data-tour="treino.aneis-leg"]', titulo: 'Os números dos anéis', tipo: ['A', 'C'], voce: 'Lê o nome, a explicação e a porcentagem de cada anel. "Carga da semana" sobe quando você completa o treino de hoje.', claude: 'Calcula a recuperação e a média de sono a partir dos seus registros.' },
      { sel: '[data-tour="treino.sono"]', titulo: 'Sono × treino', tipo: ['A'], voce: 'Compara as horas de sono dos últimos 7 dias com a linha da meta. As noites curtas vêm em outra cor e o halter embaixo marca os dias em que você treinou. Pare o mouse numa barra para ver as horas.', claude: 'Usa a meta de 7 h 30 como referência para reduzir o volume.' },
      { sel: '[data-tour="treino.recordes"]', titulo: 'Recordes', tipo: ['C'], voce: 'Confere as últimas marcas pessoais, com a data.', claude: 'Detecta o recorde quando você registra e guarda em `treino/recordes.md`.' },
    ] } },
];
